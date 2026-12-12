// Adjudic — serveur HTTP Node 22 (zéro dépendance) : fichiers statiques + API BOAMP / IA / Comptes / Stripe.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

try {
  if (!process.env.DATABASE_PATH || process.env.DATABASE_PATH !== ":memory:") {
    process.loadEnvFile(path.join(__dirname, "..", ".env"));
  }
} catch {}

const db = require("./db");
const boamp = require("./boamp");
const ai = require("./ai");
const stripe = require("./stripe");

const PORT = +process.env.PORT || 3000;
const ROOT = path.join(__dirname, "..");
const TRIAL_DAYS = 14;
const SESSION_DAYS = 30;
const AI_QUOTA_TRIAL = 40;
const AI_QUOTA_PAID = 250;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};
const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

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
  authenticated: true,
  email: u.email,
  plan: u.plan,
  subStatus: u.sub_status,
  trialEndsAt: u.trial_ends_at,
  hasAccess: hasAccess(u),
  hasBilling: !!u.stripe_customer_id,
  profile: safeJson(u.profile, {}),
});

const attempts = new Map();
function rateLimited(req, max = 12) {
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

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  // Webhook Stripe
  if (route === "POST /api/stripe/webhook") {
    const raw = await readBody(req);
    if (!stripe.verifyWebhook(raw, req.headers["stripe-signature"])) return send(res, 400, { error: "Signature invalide" });
    let evt;
    try { evt = JSON.parse(raw); } catch { return send(res, 400, { error: "JSON invalide" }); }
    stripe.applyEvent(db, evt);
    return send(res, 200, { received: true });
  }

  // Routes publiques en lecture (BOAMP live + session)
  if (route === "GET /api/config") {
    return send(res, 200, { stripe: stripe.enabled(), ai: !!process.env.GEMINI_API_KEY });
  }
  if (route === "GET /api/session") {
    const u = currentUser(req);
    return send(res, 200, u ? publicUser(u) : { authenticated: false });
  }
  if (route === "GET /api/boamp/search") {
    const data = await boamp.searchTenders({
      q: url.searchParams.get("q") || "",
      dept: url.searchParams.get("dept") || "",
      marketType: url.searchParams.get("type") || "",
      onlyMapa: url.searchParams.get("mapa") === "1",
      limit: url.searchParams.get("limit") || 25,
    });
    return send(res, 200, data);
  }
  if (route === "GET /api/boamp/buyer") {
    const data = await boamp.getBuyerIntel(url.searchParams.get("name") || "");
    return send(res, 200, data);
  }

  // Protection CSRF sur écritures JSON
  let body = {};
  if (req.method === "POST" || req.method === "PUT") {
    if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { error: "JSON attendu" });
    try { body = JSON.parse((await readBody(req)) || "{}"); } catch { return send(res, 400, { error: "JSON invalide" }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { error: "Objet JSON attendu" });
  }

  if (route === "POST /api/waitlist") {
    if (rateLimited(req, 15)) return send(res, 429, { error: "Trop de requêtes." });
    const email = String(body.email || "").trim().toLowerCase();
    const sector = String(body.sector || "").trim().slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Adresse email invalide." });
    db.prepare("INSERT INTO waitlist (email, sector, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET sector = COALESCE(NULLIF(excluded.sector, ''), waitlist.sector)")
      .run(email, sector, Date.now());
    return send(res, 200, { ok: true });
  }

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
    const prices = { veille: 49, croissance: 99, cabinet: 199 };
    const mrr = paidRows.reduce((s, r) => s + (prices[r.plan] || 0) * r.c, 0);
    const pipelineCount = db.prepare("SELECT COUNT(*) c FROM pipeline").get().c;
    const radarsCount = db.prepare("SELECT COUNT(*) c FROM radars").get().c;
    const waitlist = db.prepare("SELECT email, sector, created_at FROM waitlist ORDER BY created_at DESC LIMIT 200").all();
    return send(res, 200, { usersTotal, trialsActive, paidByPlan: paidRows, estimatedMrrEur: mrr, pipelineCount, radarsCount, waitlistCount: waitlist.length, waitlist });
  }

  if (route === "POST /api/signup" || route === "POST /api/login") {
    if (rateLimited(req, 10)) return send(res, 429, { error: "Trop de tentatives, réessayez dans une minute." });
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Adresse email invalide." });
    if (route === "POST /api/signup") {
      if (password.length < 8) return send(res, 400, { error: "Le mot de passe doit contenir au moins 8 caractères." });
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

  // Routes authentifiées
  const user = currentUser(req);
  if (!user) return send(res, 401, { error: "Non connecté" });

  if (route === "GET /api/me") return send(res, 200, publicUser(user));

  if (route === "PUT /api/profile") {
    const serialized = JSON.stringify(body.profile || {});
    if (serialized.length > 200000) return send(res, 413, { error: "Profil trop volumineux" });
    db.prepare("UPDATE users SET profile = ? WHERE id = ?").run(serialized, user.id);
    return send(res, 200, { ok: true });
  }

  if (route === "GET /api/pipeline") {
    const rows = db.prepare("SELECT idweb, status, notes, tender_snapshot, dossier_md, updated_at FROM pipeline WHERE user_id = ? ORDER BY updated_at DESC").all(user.id);
    return send(res, 200, rows.map(r => ({
      idweb: r.idweb,
      status: r.status,
      notes: r.notes,
      tender: safeJson(r.tender_snapshot, {}),
      dossierMd: r.dossier_md,
      updatedAt: r.updated_at,
    })));
  }

  const pm = url.pathname.match(/^\/api\/pipeline\/([A-Za-z0-9_-]{1,40})$/);
  if (pm && req.method === "PUT") {
    const VALID = ["repere", "redaction", "depose", "gagne", "perdu"];
    const status = VALID.includes(body.status) ? body.status : "repere";
    const notes = String(body.notes || "").slice(0, 4000);
    const dossierMd = String(body.dossierMd || "").slice(0, 150000);
    const snap = JSON.stringify(body.tender || {});
    if (snap.length > 250000) return send(res, 413, { error: "Données marché trop volumineuses" });
    db.prepare(`
      INSERT INTO pipeline (user_id, idweb, status, notes, tender_snapshot, dossier_md, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, idweb) DO UPDATE SET
        status = excluded.status, notes = excluded.notes, tender_snapshot = excluded.tender_snapshot,
        dossier_md = CASE WHEN excluded.dossier_md != '' THEN excluded.dossier_md ELSE pipeline.dossier_md END,
        updated_at = excluded.updated_at
    `).run(user.id, pm[1], status, notes, snap, dossierMd, Date.now());
    return send(res, 200, { ok: true });
  }
  if (pm && req.method === "DELETE") {
    const info = db.prepare("DELETE FROM pipeline WHERE user_id = ? AND idweb = ?").run(user.id, pm[1]);
    return send(res, info.changes ? 200 : 404, info.changes ? { ok: true } : { error: "Introuvable" });
  }

  if (route === "GET /api/radars") {
    const rows = db.prepare("SELECT id, name, query, dept, market_type AS marketType, only_mapa AS onlyMapa FROM radars WHERE user_id = ? ORDER BY created_at DESC").all(user.id);
    return send(res, 200, rows.map(r => ({ ...r, onlyMapa: !!r.onlyMapa })));
  }
  if (route === "POST /api/radars") {
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) return send(res, 400, { error: "Nom de l'alerte requis." });
    const count = db.prepare("SELECT COUNT(*) c FROM radars WHERE user_id = ?").get(user.id).c;
    if (count >= 25) return send(res, 400, { error: "Maximum 25 radars atteints." });
    const info = db.prepare("INSERT INTO radars (user_id, name, query, dept, market_type, only_mapa, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(user.id, name, String(body.query || "").slice(0, 160), String(body.dept || "").slice(0, 10), String(body.marketType || "").slice(0, 30), body.onlyMapa ? 1 : 0, Date.now());
    return send(res, 200, { id: Number(info.lastInsertRowid), name });
  }
  const rm = url.pathname.match(/^\/api\/radars\/(\d+)$/);
  if (rm && req.method === "DELETE") {
    db.prepare("DELETE FROM radars WHERE user_id = ? AND id = ?").run(user.id, +rm[1]);
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/dossier/generate") {
    if (!hasAccess(user)) return send(res, 402, { error: "Votre essai gratuit est terminé. Activez une formule pour générer vos mémoires techniques." });
    if (!body.tender || !body.tender.title) return send(res, 400, { error: "Marché manquant." });
    if (process.env.GEMINI_API_KEY && !checkAiQuota(user)) {
      return send(res, 429, { error: "Quota quotidien de générations IA atteint." });
    }
    const profile = safeJson(user.profile, {});
    const out = await ai.generateDossier(body.tender, profile, body.buyerIntel || null);
    return send(res, 200, out);
  }

  if (route === "POST /api/billing/checkout") {
    if (!stripe.enabled()) return send(res, 503, { error: "Paiement Stripe non configuré sur ce serveur." });
    if (!stripe.PLANS.includes(body.plan)) return send(res, 400, { error: "Formule invalide." });
    const session = await stripe.checkoutSession(user, body.plan, baseUrl(req), body.interval === "year" ? "year" : "month");
    return send(res, 200, { url: session.url });
  }
  if (route === "POST /api/billing/portal") {
    if (!user.stripe_customer_id) return send(res, 400, { error: "Aucun abonnement actif." });
    const session = await stripe.portalSession(user, baseUrl(req));
    return send(res, 200, { url: session.url });
  }

  return send(res, 404, { error: "Route inconnue" });
}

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
  server.listen(PORT, () => console.log(`Adjudic sur http://localhost:${PORT}  (IA: ${process.env.GEMINI_API_KEY ? "Gemini" : "structuré"}, Stripe: ${stripe.enabled() ? "oui" : "non"})`));
}
module.exports = server;
