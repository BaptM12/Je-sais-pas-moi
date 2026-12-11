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
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

// Helpers ------------------------------------------------------------------
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
};
const readBody = req => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on("data", c => { size += c.length; if (size > 1e6) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
  req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  req.on("error", reject);
});
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(([k]) => k));
const baseUrl = req => process.env.APP_URL || `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(":");
  const test = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, "hex"));
}

function createSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, Date.now() + SESSION_DAYS * 864e5);
  const secure = baseUrl(req).startsWith("https") ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
function currentUser(req) {
  const sid = cookies(req).sid;
  if (!sid) return null;
  return db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?").get(sid, Date.now()) || null;
}
const hasAccess = u => ["active", "trialing"].includes(u.sub_status) || u.trial_ends_at > Date.now();
const publicUser = u => ({
  email: u.email, plan: u.plan, subStatus: u.sub_status, trialEndsAt: u.trial_ends_at,
  hasAccess: hasAccess(u), hasBilling: !!u.stripe_customer_id, profile: JSON.parse(u.profile),
});

// Limitation simple des tentatives de connexion (10 / minute / IP).
const attempts = new Map();
function rateLimited(req) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress;
  const now = Date.now(), a = (attempts.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); attempts.set(ip, a);
  return a.length > 10;
}

// API ------------------------------------------------------------------------
async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  // Webhook Stripe : corps brut, pas de session.
  if (route === "POST /api/stripe/webhook") {
    const raw = await readBody(req);
    if (!stripe.verifyWebhook(raw, req.headers["stripe-signature"])) return send(res, 400, { error: "Signature invalide" });
    stripe.applyEvent(db, JSON.parse(raw));
    return send(res, 200, { received: true });
  }

  // Protection CSRF : toutes les écritures doivent être en JSON (impossible via un simple formulaire).
  let body = {};
  if (req.method !== "GET") {
    if (!(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { error: "JSON attendu" });
    try { body = JSON.parse((await readBody(req)) || "{}"); } catch { return send(res, 400, { error: "JSON invalide" }); }
  }

  if (route === "GET /api/config") return send(res, 200, { stripe: stripe.enabled(), ai: !!process.env.GEMINI_API_KEY });

  if (route === "POST /api/signup" || route === "POST /api/login") {
    if (rateLimited(req)) return send(res, 429, { error: "Trop de tentatives, réessayez dans une minute." });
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
    return send(res, 200, { ok: true }, { "Set-Cookie": "sid=; Path=/; Max-Age=0" });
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
    const rows = db.prepare("SELECT data FROM quotes WHERE user_id = ? ORDER BY number DESC").all(user.id);
    return send(res, 200, rows.map(r => JSON.parse(r.data)));
  }

  const qm = url.pathname.match(/^\/api\/quotes\/([A-Za-z0-9-]{1,40})$/);
  if (qm && req.method === "PUT") {
    db.prepare("INSERT INTO quotes (user_id, number, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, number) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(user.id, qm[1], JSON.stringify({ ...body, number: qm[1] }), Date.now());
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/parse") {
    if (!hasAccess(user)) return send(res, 402, { error: "Votre essai est terminé. Choisissez une formule pour continuer." });
    const text = String(body.text || "").trim();
    if (!text) return send(res, 400, { error: "Description vide." });
    return send(res, 200, await ai.parse(text, JSON.parse(user.profile).prices || {}));
  }

  if (route === "POST /api/billing/checkout") {
    if (!stripe.enabled()) return send(res, 503, { error: "Paiement non configuré sur ce serveur." });
    const session = await stripe.checkoutSession(user, body.plan, baseUrl(req));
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
  if (!ok || !fs.existsSync(file)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("404"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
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
