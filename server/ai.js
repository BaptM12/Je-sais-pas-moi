// Devizo — analyse de la dictée par IA (Gemini), avec repli sur le parseur par mots-clés.
require("../assets/catalog.js");
const { parseQuote } = require("../assets/parser.js");
const CATALOG = globalThis.DEVIZO_CATALOG;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const SCHEMA = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          catalogId: { type: "STRING", nullable: true },
          label: { type: "STRING" },
          qty: { type: "NUMBER" },
          unit: { type: "STRING", enum: ["u", "m²", "ml", "h", "forfait", "jour", "lot"] },
          price: { type: "NUMBER" },
          todo: { type: "BOOLEAN" },
        },
        required: ["label", "qty", "unit", "price", "todo"],
      },
    },
  },
  required: ["lines"],
};

function keywordParse(text, prices = {}) {
  return parseQuote(text, CATALOG).map(l => (l.catalogId && prices[l.catalogId] != null ? { ...l, price: prices[l.catalogId] } : l));
}

async function aiParse(text, prices = {}) {
  const catalog = CATALOG.map(c => `${c.id}|${c.label}|${c.unit}|${prices[c.id] ?? c.price}`).join("\n");
  const prompt = `Tu es l'assistant de devis d'un artisan du bâtiment français.
Transforme la description du chantier en lignes de devis.
Règles :
- Utilise en priorité la bibliothèque (format id|libellé|unité|prix HT). Si une prestation correspond, reprends son id, son libellé, son unité et son prix EXACTS.
- Sinon catalogId = null, rédige un libellé professionnel, estime un prix HT réaliste du marché français et mets todo = true.
- Extrais les quantités (m², ml, heures, nombre d'unités). "chauffe-eau 200 litres" = 1 unité. Par défaut qty = 1.
- N'invente pas de prestations non mentionnées.

Bibliothèque :
${catalog}

Description du chantier :
"""${text.slice(0, 4000)}"""`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("Gemini HTTP " + res.status);
  const json = await res.json();
  const lines = JSON.parse(json.candidates[0].content.parts[0].text).lines;
  const ids = new Set(CATALOG.map(c => c.id));
  return lines.map(l => ({
    catalogId: ids.has(l.catalogId) ? l.catalogId : null,
    label: String(l.label).slice(0, 200),
    qty: Math.max(0, +l.qty || 1),
    unit: l.unit,
    price: Math.max(0, +l.price || 0),
    todo: !!l.todo || !ids.has(l.catalogId),
  }));
}

async function parse(text, prices) {
  if (process.env.GEMINI_API_KEY) {
    try { return { engine: "ai", lines: await aiParse(text, prices) }; }
    catch (e) { console.error("[ai] repli mots-clés :", e.message); }
  }
  return { engine: "keywords", lines: keywordParse(text, prices) };
}

module.exports = { parse };
