// Tests du rendu A4 et des calculs Devis / Facture : `npm test`
const test = require("node:test");
const assert = require("node:assert/strict");
const { computeTotals, renderPaper } = require("../assets/render.js");

test("facture avec acompte déduit le net à payer", () => {
  const t = computeTotals({
    kind: "facture",
    siteType: "10",
    depositPaid: 330,
    lines: [{ qty: 1, price: 1000, vat: 10 }],
  });
  assert.equal(t.ht, 1000);
  assert.equal(t.vat, 100);
  assert.equal(t.ttc, 1100);
  assert.equal(t.netDue, 770);
});

test("autoliquidation BTP met la TVA à 0 et affiche l'article 283-2 nonies", () => {
  const html = renderPaper({
    kind: "facture",
    number: "F-2026-0001",
    date: "2026-12-11",
    siteType: "autoliq",
    client: { type: "pro", name: "Eiffage", siren: "123456789" },
    lines: [{ label: "Maçonnerie", qty: 1, unit: "forfait", price: 2000, vat: 20 }],
  }, { name: "Dupont", siret: "999" });
  assert.match(html, /283-2 nonies du CGI/);
  assert.match(html, /SIREN : 123456789/);
  assert.match(html, /40 €/);
});

test("devis particulier avec TVA 10 % inclut l'attestation simplifiée", () => {
  const html = renderPaper({
    kind: "devis",
    number: "D-2026-0001",
    date: "2026-12-11",
    siteType: "10",
    client: { type: "particulier", name: "Mme Martin" },
    lines: [{ label: "Carrelage", qty: 10, unit: "m²", price: 50, vat: 10 }],
  }, { name: "Dupont" });
  assert.match(html, /plus de 2 ans/);
  assert.doesNotMatch(html, /40 € pour frais de recouvrement/);
});
