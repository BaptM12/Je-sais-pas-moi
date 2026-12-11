// Devizo — serveur HTTP (Node 22, zéro dépendance) : fichiers statiques + API.
// Lancement : node --disable-warning=ExperimentalWarning server/server.js
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
// Charge .env (si présent) avant les modules qui lisent la configuration.
try { if (!process.env.DATABASE_PATH || process.env.DATABASE_PATH !== ":memory:") process.loadEnvFile(path.join(__dirname, "..", ".env")); } catch {}
const db = require("./db");
const stripe = require("./stripe");
const ai = require("./ai");

const PORT = +process.env.PORT || 3000;
const ROOT = path.join(__dirname, "..");
const TRIAL_DAYS = 14;
const SESSION_DAYS = 30;
const AI_QUOTA_TRIAL = 60;
const AI_QUOTA_PAID = 300;
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

// Helpers ------------------------------------------------------------------
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...SEC_HEADERS, ...headers });
  res.end(JSON.stringify(body));
};
const readBody = (req, limit = 1e6) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on("data", c => { size += c.length; if (size > limit) { reject(new Error("Payload trop volumineux")); req.destroy(); } else chunks.push(c); });
  req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  req.on("error", reject);
});
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(([k]) => k));
const baseUrl = req => process.env.APP_URL || `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`;
const safeJson = (s, fallback = {}) => { try { return JSON.parse(s); } catch { return fallback; } };
const clientIp = req => (req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress || "").trim();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
function checkPassword(pw, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2 || !/^[0-9a-f]+$/i.test(parts[1])) return false;
  const expected = Buffer.from(parts[1], "hex");
  const test = crypto.scryptSync(pw, parts[0], 64);
  return test.length === expected.length && crypto.timingSafeEqual(test, expected);
}

function createSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, now + SESSION_DAYS * 864e5);
  const secure = baseUrl(req).startsWith("https") ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
function currentUser(req) {
  const sid = cookies(req).sid;
  if (!sid) return null;
  return db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?").get(sid, Date.now()) || null;
}
const isPaid = u => ["active", "trialing"].includes(u.sub_status);
const hasAccess = u => isPaid(u) || u.trial_ends_at > Date.now();
const publicUser = u => ({
  email: u.email, plan: u.plan, subStatus: u.sub_status, trialEndsAt: u.trial_ends_at,
  hasAccess: hasAccess(u), hasBilling: !!u.stripe_customer_id, profile: safeJson(u.profile, {}),
});

// Limitation simple des tentatives de connexion / waitlist (10 / minute / IP, bornée en mémoire).
const attempts = new Map();
function rateLimited(req, max = 10) {
  const ip = clientIp(req);
  const now = Date.now();
  if (attempts.size > 5000) {
    for (const [k, list] of attempts) if (list.every(t => now - t >= 60000)) attempts.delete(k);
  }
  const a = (attempts.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); attempts.set(ip, a);
  return a.length > max;
}

function checkAiQuota(user) {
  const day = new Date().toISOString().slice(0, 10);
  const limit = isPaid(user) ? AI_QUOTA_PAID : AI_QUOTA_TRIAL;
  const row = db.prepare("SELECT count FROM ai_usage WHERE user_id = ? AND day = ?").get(user.id, day);
  if (row && row.count >= limit) return false;
  db.prepare("INSERT INTO ai_usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1")
    .run(user.id, day);
  return true;
}

// API ------------------------------------------------------------------------
async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  // Webhook Stripe : corps brut, pas de session.
  if (route === "POST /api/stripe/webhook") {
    const raw = await readBody(req);
    if (!stripe.verifyWebhook(raw, req.headers["stripe-signature"])) return send(res, 400, { error: "Signature invalide" });
    let evt;
    try { evt = JSON.parse(raw); } catch { return send(res, 400, { error: "JSON invalide" }); }
    stripe.applyEvent(db, evt);
    return send(res, 200, { received: true });
  }

  // Consultation et signature électronique publique (client final, via jeton unique).
  if (route === "GET /api/public/quote") {
    const token = String(url.searchParams.get("t") || "");
    if (!/^[0-9a-f]{24,64}$/.test(token)) return send(res, 404, { error: "Lien invalide" });
    const row = db.prepare(`
      SELECT s.signed_at, s.signer_name, s.signature_data, q.data, u.profile
      FROM quote_shares s
      JOIN quotes q ON q.user_id = s.user_id AND q.number = s.quote_number
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `).get(token);
    if (!row) return send(res, 404, { error: "Document introuvable ou supprimé." });
    const quote = safeJson(row.data, null);
    const company = safeJson(row.profile, {}).company || {};
    return send(res, 200, {
      quote,
      company,
      signature: row.signed_at ? { signedAt: row.signed_at, signerName: row.signer_name, signatureData: row.signature_data } : null,
    });
  }

  // Protection CSRF : toutes les écritures avec corps (hors webhook) doivent être en JSON.
  let body = {};
  if (req.method === "POST" || req.method === "PUT") {
    if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { error: "JSON attendu" });
    try { body = JSON.parse((await readBody(req)) || "{}"); } catch { return send(res, 400, { error: "JSON invalide" }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "Objet JSON attendu" });
  }

  if (route === "GET /api/config") return send(res, 200, { stripe: stripe.enabled(), ai: !!process.env.GEMINI_API_KEY });

  if (route === "POST /api/waitlist") {
    if (rateLimited(req, 15)) return send(res, 429, { error: "Trop de requêtes." });
    const email = String(body.email || "").trim().toLowerCase();
    const trade = String(body.trade || "").trim().slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Cette adresse email ne semble pas valide." });
    db.prepare("INSERT INTO waitlist (email, trade, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET trade = COALESCE(NULLIF(excluded.trade, ''), waitlist.trade)")
      .run(email, trade, Date.now());
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/public/quote/sign") {
    if (rateLimited(req, 20)) return send(res, 429, { error: "Trop de tentatives." });
    const token = String(body.token || "");
    const signerName = String(body.signerName || "").trim().slice(0, 120);
    const sigData = String(body.signatureData || "");
    if (!/^[0-9a-f]{24,64}$/.test(token)) return send(res, 404, { error: "Lien invalide" });
    if (signerName.length < 2) return send(res, 400, { error: "Indiquez votre nom complet." });
    if (!sigData.startsWith("data:image/png;base64,") || sigData.length > 250000) return send(res, 400, { error: "Signature manquante ou invalide." });
    const share = db.prepare("SELECT * FROM quote_shares WHERE token = ?").get(token);
    if (!share) return send(res, 404, { error: "Document introuvable." });
    if (share.signed_at) return send(res, 409, { error: "Ce document a déjà été signé." });

    const now = Date.now();
    const ip = clientIp(req);
    const ua = String(req.headers["user-agent"] || "").slice(0, 200);
    db.prepare("UPDATE quote_shares SET signed_at = ?, signer_name = ?, signature_data = ?, signer_ip = ?, user_agent = ? WHERE token = ?")
      .run(now, signerName, sigData, ip, ua, token);
    const qRow = db.prepare("SELECT data FROM quotes WHERE user_id = ? AND number = ?").get(share.user_id, share.quote_number);
    if (qRow) {
      const q = safeJson(qRow.data, {});
      q.status = "signé";
      q.signature = { signedAt: now, signerName, signatureData: sigData };
      db.prepare("UPDATE quotes SET data = ?, updated_at = ? WHERE user_id = ? AND number = ?")
        .run(JSON.stringify(q), now, share.user_id, share.quote_number);
    }
    return send(res, 200, { ok: true, signedAt: now, signerName });
  }

  // Métriques propriétaire (protégées par ADMIN_TOKEN dans Authorization: Bearer <token>).
  if (route === "GET /api/admin/stats") {
    const expected = process.env.ADMIN_TOKEN;
    const got = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!expected || got.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
      return send(res, 401, { error: "Non autorisé" });
    }
    const now = Date.now();
    const usersTotal = db.prepare("SELECT COUNT(*) c FROM users").get().c;
    const trialsActive = db.prepare("SELECT COUNT(*) c FROM users WHERE trial_ends_at > ? AND COALESCE(sub_status,'') NOT IN ('active','trialing')").get(now).c;
    const paidRows = db.prepare("SELECT plan, COUNT(*) c FROM users WHERE sub_status IN ('active','trialing') GROUP BY plan").all();
    const prices = { solo: 29, pro: 49, team: 99 };
    const mrr = paidRows.reduce((s, r) => s + (prices[r.plan] || 0) * r.c, 0);
    const quotesCount = db.prepare("SELECT COUNT(*) c FROM quotes").get().c;
    const signedCount = db.prepare("SELECT COUNT(*) c FROM quote_shares WHERE signed_at IS NOT NULL").get().c;
    const waitlist = db.prepare("SELECT email, trade, created_at FROM waitlist ORDER BY created_at DESC LIMIT 200").all();
    return send(res, 200, { usersTotal, trialsActive, paidByPlan: paidRows, estimatedMrrEur: mrr, quotesCount, signedCount, waitlistCount: waitlist.length, waitlist });
  }

  if (route === "POST /api/signup" || route === "POST /api/login") {
    if (rateLimited(req, 10)) return send(res, 429, { error: "Trop de tentatives, réessayez dans une minute." });
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Adresse email invalide." });
    if (route === "POST /api/signup") {
      if (password.length < 8) return send(res, 400, { error: "Le mot de passe doit faire au moins 8 caractères." });
      if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) return send(res, 409, { error: "Un compte existe déjà avec cet email." });
      const now = Date.now();
      const { lastInsertRowid } = db.prepare("INSERT INTO users (email, pass_hash, trial_ends_at, created_at) VALUES (?, ?, ?, ?)")
        .run(email, hashPassword(password), now + TRIAL_DAYS * 864e5, now);
      createSession(res, req, Number(lastInsertRowid));
    } else {
      const u = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (!u || !checkPassword(password, u.pass_hash)) return send(res, 401, { error: "Email ou mot de passe incorrect." });
      createSession(res, req, u.id);
    }
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/logout") {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(cookies(req).sid || "");
    return send(res, 200, { ok: true }, { "Set-Cookie": "sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
  }

  const user = currentUser(req);
  if (!user) return send(res, 401, { error: "Non connecté" });

  if (route === "GET /api/me") return send(res, 200, publicUser(user));

  if (route === "PUT /api/profile") {
    const profile = JSON.stringify(body.profile || {});
    if (profile.length > 200000) return send(res, 413, { error: "Profil trop volumineux" });
    db.prepare("UPDATE users SET profile = ? WHERE id = ?").run(profile, user.id);
    return send(res, 200, { ok: true });
  }

  if (route === "GET /api/quotes") {
    const rows = db.prepare("SELECT data FROM quotes WHERE user_id = ? ORDER BY updated_at DESC").all(user.id);
    return send(res, 200, rows.map(r => safeJson(r.data, null)).filter(Boolean));
  }

  const qm = url.pathname.match(/^\/api\/quotes\/([A-Za-z0-9-]{1,40})$/);
  if (qm && req.method === "PUT") {
    const serialized = JSON.stringify({ ...body, number: qm[1] });
    if (serialized.length > 400000) return send(res, 413, { error: "Document trop volumineux" });
    db.prepare("INSERT INTO quotes (user_id, number, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, number) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(user.id, qm[1], serialized, Date.now());
    return send(res, 200, { ok: true });
  }
  if (qm && req.method === "DELETE") {
    db.prepare("DELETE FROM quote_shares WHERE user_id = ? AND quote_number = ?").run(user.id, qm[1]);
    const info = db.prepare("DELETE FROM quotes WHERE user_id = ? AND number = ?").run(user.id, qm[1]);
    return send(res, info.changes ? 200 : 404, info.changes ? { ok: true } : { error: "Document introuvable" });
  }

  const sm = url.pathname.match(/^\/api\/quotes\/([A-Za-z0-9-]{1,40})\/share$/);
  if (sm && req.method === "POST") {
    if (!hasAccess(user)) return send(res, 402, { error: "Votre essai est terminé. Choisissez une formule pour partager." });
    const exists = db.prepare("SELECT 1 FROM quotes WHERE user_id = ? AND number = ?").get(user.id, sm[1]);
    if (!exists) return send(res, 404, { error: "Enregistrez d'abord le document." });
    let share = db.prepare("SELECT token FROM quote_shares WHERE user_id = ? AND quote_number = ?").get(user.id, sm[1]);
    if (!share) {
      const token = crypto.randomBytes(16).toString("hex");
      db.prepare("INSERT INTO quote_shares (token, user_id, quote_number, created_at) VALUES (?, ?, ?, ?)").run(token, user.id, sm[1], Date.now());
      share = { token };
    }
    return send(res, 200, { token: share.token, url: `${baseUrl(req)}/sign.html?t=${share.token}` });
  }

  if (route === "POST /api/parse") {
    if (!hasAccess(user)) return send(res, 402, { error: "Votre essai est terminé. Choisissez une formule pour continuer." });
    const text = String(body.text || "").trim();
    if (!text) return send(res, 400, { error: "Description vide." });
    if (process.env.GEMINI_API_KEY && !checkAiQuota(user)) {
      return send(res, 429, { error: "Limite quotidienne d'analyses IA atteinte." });
    }
    return send(res, 200, await ai.parse(text, safeJson(user.profile, {}).prices || {}));
  }

  if (route === "POST /api/billing/checkout") {
    if (!stripe.enabled()) return send(res, 503, { error: "Paiement non configuré sur ce serveur." });
    if (!stripe.PLANS.includes(body.plan)) return send(res, 400, { error: "Formule invalide." });
    const session = await stripe.checkoutSession(user, body.plan, baseUrl(req), body.interval === "year" ? "year" : "month");
    return send(res, 200, { url: session.url });
  }

  if (route === "POST /api/billing/portal") {
    if (!user.stripe_customer_id) return send(res, 400, { error: "Aucun abonnement." });
    const session = await stripe.portalSession(user, baseUrl(req));
    return send(res, 200, { url: session.url });
  }

  return send(res, 404, { error: "Route inconnue" });
}

// Fichiers statiques (liste blanche : pages HTML à la racine + dossier assets/).
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === "/") p = "/index.html";
  const ok = /^\/[a-z-]+\.html$/.test(p) || /^\/assets\/[\w.-]+$/.test(p);
  const file = path.join(ROOT, p);
  if (!ok || !fs.existsSync(file)) { res.writeHead(404, { "Content-Type": "text/plain", ...SEC_HEADERS }); return res.end("404"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", ...SEC_HEADERS });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: e.message || "Erreur serveur" });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Devizo sur http://localhost:${PORT}  (IA: ${process.env.GEMINI_API_KEY ? "Gemini" : "mots-clés"}, Stripe: ${stripe.enabled() ? "oui" : "non"})`));
}
module.exports = server;
