// Devizo — analyse d'une description de chantier en lignes de devis.
// Fonctionne sans IA : reconnaissance par mots-clés + extraction des quantités.
// Conçu pour être remplacé / complété plus tard par un appel LLM côté serveur.
(function (root) {
  const NUM_WORDS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20 };
  const NUM = "(\\d+(?:[.,]\\d+)?|" + Object.keys(NUM_WORDS).join("|") + ")";

  function normalize(s) {
    return String(s)
      .replace(/m²/gi, "m2").replace(/[’`]/g, "'")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  }
  const toNumber = t => (t in NUM_WORDS ? NUM_WORDS[t] : parseFloat(t.replace(",", ".")));
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function kwRegex(kw) {
    // Frontières de mot + pluriel optionnel ("prise" → "prises", mais pas "comprise").
    // Chaque mot accepte son pluriel ("points lumineux", "prises rj45").
    const body = kw.split(" ").map(escapeRe).join("[sx]?\\s+");
    return new RegExp("(^|[^a-z0-9])" + body + "[sx]?(?=$|[^a-z0-9])");
  }

  function splitSegments(text) {
    return normalize(text)
      .split(/,(?!\d)|;|\.(?!\d)|\n|\s+et\s+|\s+plus\s+|\s*\+\s*|\s+puis\s+|\s+ainsi que\s+/)
      .map(s => s.trim()).filter(Boolean);
  }

  function bestMatch(segment, catalog) {
    let best = null;
    for (const item of catalog) {
      for (const kw of item.kw) {
        const m = kwRegex(kw).exec(segment);
        if (m && (!best || kw.length > best.kw.length)) best = { item, kw, index: m.index + m[1].length };
      }
    }
    return best;
  }

  function extractQty(segment, match) {
    const unit = match.item.unit;
    let re = null;
    if (unit === "m²") re = new RegExp(NUM + "\\s*(?:m2|metres? carres?)(?![a-z])");
    else if (unit === "ml") re = new RegExp(NUM + "\\s*(?:ml|metres? lineaires?|m)(?![a-z0-9])");
    else if (unit === "h") re = new RegExp(NUM + "\\s*(?:h|heures?)(?![a-z])");
    if (re) {
      const m = re.exec(segment);
      return m ? toNumber(m[1]) : 1;
    }
    if (unit === "forfait") return 1;
    // Unités : nombre placé juste avant le mot-clé ("3 prises", "deux radiateurs neufs").
    const before = segment.slice(0, match.index);
    const m = new RegExp(NUM + "\\s+(?:[a-z']+\\s+){0,2}$").exec(before);
    return m ? toNumber(m[1]) : 1;
  }

  const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

  /**
   * @param {string} text description libre du chantier
   * @param {Array} catalog bibliothèque de prestations
   * @returns {Array<{catalogId:string|null,label:string,qty:number,unit:string,price:number,todo:boolean}>}
   */
  function parseQuote(text, catalog) {
    return splitSegments(text).map(seg => {
      const match = bestMatch(seg, catalog);
      if (!match) return { catalogId: null, label: capitalize(seg), qty: 1, unit: "u", price: 0, todo: true };
      return {
        catalogId: match.item.id, label: match.item.label, qty: extractQty(seg, match),
        unit: match.item.unit, price: match.item.price, todo: false,
      };
    });
  }

  const api = { parseQuote, normalize, splitSegments };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DevizoParser = api;
})(typeof window !== "undefined" ? window : globalThis);
