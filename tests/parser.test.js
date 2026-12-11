// Tests du parseur de dictée : `node --test tests/`
const test = require("node:test");
const assert = require("node:assert/strict");
require("../assets/catalog.js");
const { parseQuote } = require("../assets/parser.js");
const CAT = globalThis.DEVIZO_CATALOG;

const ids = lines => lines.map(l => l.catalogId);
const qtys = lines => lines.map(l => l.qty);

test("chauffe-eau : 200 litres n'est pas une quantité", () => {
  const r = parseQuote("Remplacement chauffe-eau 200 litres, dépose de l'ancien, groupe de sécurité neuf, déplacement", CAT);
  assert.deepEqual(ids(r), ["ce200", "depce", "gsec", "depl"]);
  assert.deepEqual(qtys(r), [1, 1, 1, 1]);
});

test("salle de bain : surfaces en m2 et m²", () => {
  const r = parseQuote("Dépose carrelage 6 m2, ragréage 6 m², pose carrelage 6 m2, faïence 18 m2, WC suspendu, vasque et évacuation gravats", CAT);
  assert.deepEqual(ids(r), ["depcarr", "ragr", "carrel", "faience", "wcsusp", "lavabo", "gravats"]);
  assert.deepEqual(qtys(r), [6, 6, 6, 18, 1, 1, 1]);
});

test("électricité : quantités en chiffres et en lettres, pluriels", () => {
  const r = parseQuote("Remplacement tableau électrique, 6 prises, trois points lumineux, 2 prises RJ45 et VMC", CAT);
  assert.deepEqual(ids(r), ["tableau", "prise", "inter", "rj45", "vmc"]);
  assert.deepEqual(qtys(r), [1, 6, 3, 2, 1]);
});

test("peinture : plafond l'emporte sur peinture générique, décimales", () => {
  const r = parseQuote("peinture murs 45,5 m2 et peinture plafond 14 m2", CAT);
  assert.deepEqual(ids(r), ["peintmur", "peintplaf"]);
  assert.deepEqual(qtys(r), [45.5, 14]);
});

test("frontières de mot : 'comprise' ne déclenche pas 'prise', 'porteur' pas 'porte'", () => {
  const r = parseQuote("ouverture mur porteur, main d'oeuvre comprise", CAT);
  assert.equal(r[0].catalogId, "ouvert");
  assert.notEqual(r[1].catalogId, "prise");
});

test("prestation inconnue → ligne libre à chiffrer", () => {
  const r = parseQuote("installation d'un sauna", CAT);
  assert.equal(r.length, 1);
  assert.equal(r[0].catalogId, null);
  assert.equal(r[0].todo, true);
  assert.equal(r[0].label, "Installation d'un sauna");
});

test("main d'oeuvre en heures", () => {
  const r = parseQuote("8 heures de main d'oeuvre", CAT);
  assert.equal(r[0].catalogId, "mo");
  assert.equal(r[0].qty, 8);
});
