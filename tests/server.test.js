// Tests d'intégration du serveur Adjudic : `npm test`
process.env.DATABASE_PATH = ":memory:";
process.env.BOAMP_OFFLINE = "1";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_adjudic_test";
process.env.ADMIN_TOKEN = "adm_adjudic_secret";
delete process.env.GEMINI_API_KEY;

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const server = require("../server/server.js");
const db = require("../server/db.js");

let base, cookie = "";
const req = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), cookie, ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const sc = res.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const isJson = (res.headers.get("content-type") || "").includes("json");
  return { status: res.status, headers: res.headers, body: isJson ? await res.json() : await res.text() };
};

test.before(() => new Promise(r => server.listen(0, () => { base = `http://localhost:${server.address().port}/`; r(); })));
test.after(() => server.close());

test("fichiers statiques : liste blanche stricte et en-têtes de sécurité", async () => {
  const home = await req("GET", "");
  assert.equal(home.status, 200);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await req("GET", "app.html")).status, 200);
  assert.equal((await req("GET", "account.html")).status, 200);
  assert.equal((await req("GET", "legal.html")).status, 200);
  assert.equal((await req("GET", "server/server.js")).status, 404);
  assert.equal((await req("GET", "data/adjudic.db")).status, 404);
});

test("endpoints publics BOAMP (recherche + radar acheteur) et session visiteur sans erreur 401", async () => {
  const sess = await req("GET", "api/session");
  assert.equal(sess.status, 200);
  assert.equal(sess.body.authenticated, false);

  const search = await req("GET", "api/boamp/search?q=logiciel&mapa=1");
  assert.equal(search.status, 200);
  assert.ok(search.body.items.length >= 1);
  assert.equal(search.body.items[0].isMapa, true);

  const buyer = await req("GET", "api/boamp/buyer?name=" + encodeURIComponent("Métropole de Lyon"));
  assert.equal(buyer.status, 200);
  assert.equal(buyer.body.totalAwards, 3);
});

test("digest hebdomadaire (waitlist) et statistiques propriétaire protégées", async () => {
  assert.equal((await req("POST", "api/waitlist", { email: "invalide" })).status, 400);
  assert.equal((await req("POST", "api/waitlist", { email: "contact@pme-it.fr", sector: "Informatique" })).status, 200);
  assert.equal((await req("GET", "api/admin/stats")).status, 401);
  const adm = await req("GET", "api/admin/stats", undefined, { Authorization: "Bearer adm_adjudic_secret" });
  assert.equal(adm.status, 200);
  assert.equal(adm.body.waitlistCount, 1);
});

test("parcours PME complet : compte, ADN, radar, pipeline, mémoire technique et paywall fin d'essai", async () => {
  assert.equal((await req("GET", "api/me")).status, 401);
  assert.equal((await req("POST", "api/signup", { email: "dirigeant@pme.fr", password: "123" })).status, 400);
  assert.equal((await req("POST", "api/signup", { email: "dirigeant@pme.fr", password: "motdepasse123" })).status, 200);
  assert.equal((await req("POST", "api/signup", { email: "dirigeant@pme.fr", password: "motdepasse123" })).status, 409);

  // Profil PME
  await req("PUT", "api/profile", { profile: { companyName: "CyberPME SAS", siret: "55566677700011", turnover: 900000 } });
  const me = await req("GET", "api/session");
  assert.equal(me.body.authenticated, true);
  assert.equal(me.body.profile.companyName, "CyberPME SAS");

  // Radars sauvegardés
  const rCreated = await req("POST", "api/radars", { name: "Cyber MAPA", query: "cybersecurite", dept: "44", onlyMapa: true });
  assert.equal(rCreated.status, 200);
  assert.equal((await req("GET", "api/radars")).body.length, 1);

  // Génération du dossier de pré-réponse
  const search = await req("GET", "api/boamp/search?q=cybersecurite");
  const tender = search.body.items[0];
  const gen = await req("POST", "api/dossier/generate", { tender });
  assert.equal(gen.status, 200);
  assert.match(gen.body.markdown, /CyberPME SAS/);
  assert.match(gen.body.markdown, /55566677700011/);

  // Pipeline CRM
  assert.equal((await req("PUT", "api/pipeline/" + tender.idweb, { status: "redaction", notes: "Lot unique", tender, dossierMd: gen.body.markdown })).status, 200);
  const pipe = await req("GET", "api/pipeline");
  assert.equal(pipe.body.length, 1);
  assert.equal(pipe.body[0].status, "redaction");
  assert.equal((await req("DELETE", "api/pipeline/" + tender.idweb)).status, 200);

  // Protection CSRF
  assert.equal((await req("PUT", "api/profile", "x=1", { "Content-Type": "application/x-www-form-urlencoded" })).status, 415);

  // Expiration de l'essai -> 402
  db.prepare("UPDATE users SET trial_ends_at = 0").run();
  assert.equal((await req("POST", "api/dossier/generate", { tender })).status, 402);
});

test("webhook Stripe vérifie la signature HMAC et active la formule Croissance PME", async () => {
  const payload = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: { client_reference_id: "1", customer: "cus_pme_1", metadata: { plan: "croissance" } } },
  });
  assert.equal((await req("POST", "api/stripe/webhook", payload, { "stripe-signature": "t=1,v1=faux" })).status, 400);

  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", "whsec_adjudic_test").update(`${t}.${payload}`).digest("hex");
  assert.equal((await req("POST", "api/stripe/webhook", payload, { "stripe-signature": `t=${t},v1=${sig}` })).status, 200);

  const me = await req("GET", "api/me");
  assert.equal(me.body.plan, "croissance");
  assert.equal(me.body.hasAccess, true);

  const adm = await req("GET", "api/admin/stats", undefined, { Authorization: "Bearer adm_adjudic_secret" });
  assert.equal(adm.body.estimatedMrrEur, 99);
});
