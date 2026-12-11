// Tests d'intégration du serveur : `npm test`
process.env.DATABASE_PATH = ":memory:";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
process.env.ADMIN_TOKEN = "adm_secret_test";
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
  return { status: res.status, headers: res.headers, body: (res.headers.get("content-type") || "").includes("json") ? await res.json() : await res.text() };
};

test.before(() => new Promise(r => server.listen(0, () => { base = `http://localhost:${server.address().port}/`; r(); })));
test.after(() => server.close());

test("fichiers statiques : liste blanche et en-têtes sécurité", async () => {
  const ok = await req("GET", "app.html");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await req("GET", "legal.html")).status, 200);
  assert.equal((await req("GET", "sign.html")).status, 200);
  assert.equal((await req("GET", "server/server.js")).status, 404);
  assert.equal((await req("GET", "data/devizo.db")).status, 404);
});

test("liste d'attente et métriques admin", async () => {
  assert.equal((await req("POST", "api/waitlist", { email: "bad" })).status, 400);
  assert.equal((await req("POST", "api/waitlist", { email: "jean@artisan.fr", trade: "Plombier" })).status, 200);
  assert.equal((await req("GET", "api/admin/stats")).status, 401);
  const adm = await req("GET", "api/admin/stats", undefined, { Authorization: "Bearer adm_secret_test" });
  assert.equal(adm.status, 200);
  assert.equal(adm.body.waitlistCount, 1);
  assert.equal(adm.body.waitlist[0].email, "jean@artisan.fr");
});

test("parcours compte, devis, signature en ligne et suppression", async () => {
  assert.equal((await req("GET", "api/me")).status, 401);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "court" })).status, 400);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "motdepasse1" })).status, 200);
  assert.equal((await req("POST", "api/signup", { email: "a@b.fr", password: "motdepasse1" })).status, 409);

  await req("POST", "api/logout", {});
  assert.equal((await req("POST", "api/login", { email: "a@b.fr", password: "mauvais!!" })).status, 401);
  assert.equal((await req("POST", "api/login", { email: "a@b.fr", password: "motdepasse1" })).status, 200);

  // Profil + prix personnalisés utilisés par l'analyse
  await req("PUT", "api/profile", { profile: { company: { name: "Dupont" }, prices: { prise: 120 } } });
  const parsed = await req("POST", "api/parse", { text: "3 prises et un radiateur" });
  assert.equal(parsed.body.engine, "keywords");
  assert.deepEqual(parsed.body.lines.map(l => [l.catalogId, l.qty, l.price]), [["prise", 3, 120], ["radiat", 1, 520]]);

  // Devis + lien de signature + signature publique
  await req("PUT", "api/quotes/D-2026-0001", { kind: "devis", status: "brouillon", lines: [{ label: "Prise", qty: 1, unit: "u", price: 120, vat: 10 }], client: { name: "Mme Martin" } });
  const share = await req("POST", "api/quotes/D-2026-0001/share", {});
  assert.equal(share.status, 200);
  const pub = await req("GET", "api/public/quote?t=" + share.body.token);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.quote.client.name, "Mme Martin");

  const fakePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const sign = await req("POST", "api/public/quote/sign", { token: share.body.token, signerName: "Claire Martin", signatureData: fakePng });
  assert.equal(sign.status, 200);
  assert.equal((await req("POST", "api/public/quote/sign", { token: share.body.token, signerName: "Claire Martin", signatureData: fakePng })).status, 409);

  const quotes = await req("GET", "api/quotes");
  assert.equal(quotes.body[0].status, "signé");
  assert.equal(quotes.body[0].signature.signerName, "Claire Martin");

  // Suppression
  assert.equal((await req("DELETE", "api/quotes/D-2026-0001")).status, 200);
  assert.equal((await req("GET", "api/quotes")).body.length, 0);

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
