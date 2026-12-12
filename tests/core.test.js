// Tests unitaires du moteur métier Adjudic : `npm test`
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../assets/boamp-core.js");

test("parseNotice extrait critères, budget, SIRET et lots d'un avis MAPA FNSimple", () => {
  const t = core.parseNotice(core.FALLBACK_TENDERS[0]);
  assert.equal(t.idweb, "26-119840");
  assert.equal(t.isMapa, true);
  assert.equal(t.buyerSiret, "20004697700019");
  assert.equal(t.estimatedAmount, 185000);
  assert.equal(t.durationMonths, 36);
  assert.equal(t.lots.length, 2);
  assert.deepEqual(t.criteria.map(c => [c.kind, c.weight]), [["tech", 55], ["price", 30], ["rse", 15]]);
});

test("parseNotice extrait critères pondérés et durée d'un avis européen EFORMS", () => {
  const eformsRec = {
    idweb: "26-900001",
    objet: "MOE réhabilitation bâtiment public",
    nomacheteur: "ENEAL",
    code_departement: ["33"],
    type_marche: ["SERVICES"],
    famille: "JOUE",
    procedure_libelle: "Procédure Ouverte",
    datelimitereponse: new Date(Date.now() + 20 * 864e5).toISOString(),
    donnees: JSON.stringify({
      EFORMS: {
        ContractNotice: {
          "ext:UBLExtensions": {
            "ext:UBLExtension": {
              "ext:ExtensionContent": {
                "efext:EformsExtension": {
                  "efac:Organizations": {
                    "efac:Organization": {
                      "efac:Company": {
                        "cbc:EndpointID": "www.achatpublic.com",
                        "cac:PartyLegalEntity": { "cbc:CompanyID": "46120133700031" },
                        "cac:Contact": { "cbc:ElectronicMail": "achats@eneal.fr" },
                      },
                    },
                  },
                },
              },
            },
          },
          "cac:ProcurementProject": {
            "cbc:Description": { "#text": "Mission complète de maîtrise d'oeuvre" },
            "cac:MainCommodityClassification": { "cbc:ItemClassificationCode": { "#text": "71000000" } },
          },
          "cac:ProcurementProjectLot": {
            "cbc:ID": "LOT-1",
            "cac:ProcurementProject": {
              "cbc:Name": { "#text": "Lot unique MOE" },
              "cac:PlannedPeriod": { "cbc:DurationMeasure": { "@unitCode": "MONTH", "#text": "18" } },
            },
            "cac:TenderingTerms": {
              "cac:AwardingTerms": {
                "cac:AwardingCriterion": {
                  "cac:SubordinateAwardingCriterion": [
                    {
                      "cbc:AwardingCriterionTypeCode": { "#text": "quality" },
                      "cbc:Description": { "#text": "Valeur technique" },
                      "ext:UBLExtensions": { "ext:UBLExtension": { "ext:ExtensionContent": { "efext:EformsExtension": { "efac:AwardCriterionParameter": { "efbc:ParameterNumeric": "60" } } } } },
                    },
                    {
                      "cbc:AwardingCriterionTypeCode": { "#text": "price" },
                      "cbc:Description": { "#text": "Prix" },
                      "ext:UBLExtensions": { "ext:UBLExtension": { "ext:ExtensionContent": { "efext:EformsExtension": { "efac:AwardCriterionParameter": { "efbc:ParameterNumeric": "40" } } } } },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    }),
  };
  const t = core.parseNotice(eformsRec);
  assert.equal(t.buyerSiret, "46120133700031");
  assert.equal(t.dceUrl, "https://www.achatpublic.com");
  assert.equal(t.durationMonths, 18);
  assert.deepEqual(t.criteria.map(c => [c.label, c.weight]), [["Valeur technique", 60], ["Prix", 40]]);
});

test("scoreTender recommande GO sur un MAPA aligné et pénalise un marché surdimensionné urgent", () => {
  const good = core.parseNotice(core.FALLBACK_TENDERS[0]); // 185 k€ sur 36 mois, IT, Lyon (69)
  const bad = core.parseNotice(core.FALLBACK_TENDERS[5]);  // 8,4 M€, J-3, JOUE

  const evGood = core.scoreTender(good, core.DEFAULT_PROFILE);
  const evBad = core.scoreTender(bad, core.DEFAULT_PROFILE);

  assert.equal(evGood.verdict, "GO");
  assert.ok(evGood.score >= 75, `score attendu >= 75, reçu ${evGood.score}`);
  assert.ok(evBad.score < evGood.score - 25);
  assert.ok(evBad.risks.some(r => /surdimensionné/i.test(r)));
});

test("summarizeAwards agrège les titulaires récurrents et le ticket moyen", () => {
  const intel = core.summarizeAwards(core.FALLBACK_AWARDS);
  assert.equal(intel.totalAwards, 3);
  assert.equal(intel.topWinners[0].name, "ATELIER LOGICIEL AURA");
  assert.equal(intel.topWinners[0].count, 2);
  assert.ok(intel.averageAmount > 70000);
});

test("buildDossier structure le mémoire technique sur les critères réels et pré-remplit DC1/DC2", () => {
  const t = core.parseNotice(core.FALLBACK_TENDERS[0]);
  const intel = core.summarizeAwards(core.FALLBACK_AWARDS);
  const md = core.buildDossier(t, core.DEFAULT_PROFILE, intel);

  assert.match(md, /Pondération : 55 %/);
  assert.match(md, /Pondération : 15 %/);
  assert.match(md, /892 415 308 00024/);
  assert.match(md, /ATELIER LOGICIEL AURA/);
  assert.match(md, /DC1 \/ DC2/);
});
