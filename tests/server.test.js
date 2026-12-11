// Tests d'intégration du serveur : `npm test`
process.env.DATABASE_PATH = ":memory:";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
delete process.env.GEMINI_API_KEY;
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const server = require("../server/server.js");
const db = require("../server/db.js");

let base, cookie = "";
const req = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, {
    method, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), cookie, ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, body: (res.headers.get("content-type") || "").includes("json") ? await res.json() : await res.text() };
};

test.before(() => new Promise(r => server.listen(0, () => { base = `http://localhost:${server.address().port}/`; r(); })));
test.after(() => server.close());

test("fichiers statiques : liste blanche", async () => {
  assert.equal((await req("GET", "app.html")).status, 200);
  assert.equal((await req("GET", "server/server.js")).status, 404);
  assert.equal((await req("GET", "data/devizo.db")).status, 404);
});

test("parcours compte complet", async () => {
  assert.equal((await req("GET", "api/me")).status, 401);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "court" })).status, 400);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "motdepasse1" })).status, 200);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "motdepasse1" })).status, 409);
  const me = await req("GET", "api/me");
  assert.equal(me.body.email, "a@b.fr");
  assert.equal(me.body.hasAccess, true);

  await req("POST", "api/logout", {});
  assert.equal((await req("POST", "api/login", { email: "a@b.fr", password: "mauvais!!" })).status, 401);
  assert.equal((await req("POST", "api/login", { email: "a@b.fr", password: "motdepasse1" })).status, 200);

  // Profil + prix personnalisés utilisés par l'analyse
  await req("PUT", "api/profile", { profile: { company: { name: "Dupont" }, prices: { prise: 120 } } });
  const parsed = await req("POST", "api/parse", { text: "3 prises et un radiateur" });
  assert.equal(parsed.body.engine, "keywords");
  assert.deepEqual(parsed.body.lines.map(l => [l.catalogId, l.qty, l.price]), [["prise", 3, 120], ["radiat", 1, 520]]);

  // Devis
  await req("PUT", "api/quotes/D-2026-0001", { lines: [], client: { name: "X" } });
  assert.equal((await req("GET", "api/quotes")).body[0].number, "D-2026-0001");

  // CSRF : écriture non-JSON refusée
  assert.equal((await req("PUT", "api/profile", "a=b", { "Content-Type": "application/x-www-form-urlencoded" })).status, 415);

  // Essai expiré → 402
  db.prepare("UPDATE users SET trial_ends_at = 0").run();
  assert.equal((await req("POST", "api/parse", { text: "wc" })).status, 402);
});

test("webhook Stripe : signature vérifiée, abonnement activé", async () => {
  const event = JSON.stringify({ type: "checkout.session.completed", data: { object: { client_reference_id: "1", customer: "cus_1", metadata: { plan: "pro" } } } });
  assert.equal((await req("POST", "api/stripe/webhook", event, { "stripe-signature": "t=1,v1=bad" })).status, 400);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", "whsec_test").update(`${t}.${event}`).digest("hex");
  assert.equal((await req("POST", "api/stripe/webhook", event, { "stripe-signature": `t=${t},v1=${sig}` })).status, 200);
  const me = await req("GET", "api/me");
  assert.equal(me.body.plan, "pro");
  assert.equal(me.body.hasAccess, true);
});
