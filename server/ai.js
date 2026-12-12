// Adjudic — génération IA de Mémoire Technique & dossier de pré-réponse (Gemini + repli déterministe).
const core = require("../assets/boamp-core");
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

async function aiGenerate(tender, profile, buyerIntel) {
  const p = { ...core.DEFAULT_PROFILE, ...profile };
  const ev = core.scoreTender(tender, p);
  const prompt = `Tu es un consultant senior français en marchés publics (Code de la commande publique).
Rédige en Markdown un DOSSIER DE PRÉ-RÉPONSE complet, précis, professionnel et directement exploitable pour cette PME candidate.

Règles impératives :
- Structure le Mémoire Technique EXACTEMENT selon les critères et pondérations de l'acheteur ci-dessous.
- Utilise uniquement les chiffres, certifications et références réels du profil PME fourni ; là où une donnée spécifique au CCTP manque (CV nominatif, chiffrage BPU, planning exact), insère une balise claire [À COMPLÉTER : ...]. N'invente jamais de fausses certifications ni de fausses références.
- Inclus obligatoirement 4 sections numérotées :
  1. Synthèse Décisionnelle Go / No-Go (Score ${ev.score}/100 - ${ev.verdict}, forces, vigilances, analyse des précédents attributaires de cet acheteur)
  2. Mémoire Technique structuré critère par critère avec méthodologie opérationnelle, moyens humains, livrables et références
  3. Fiche Candidature pré-remplie (DC1 / DC2) sous forme de tableau + checklist de vérification avant dépôt
  4. Question stratégique pertinente à poser à l'acheteur via le profil acheteur avant la date limite.

Marché public ciblé :
- Réf BOAMP : ${tender.idweb}
- Objet : ${tender.title}
- Acheteur : ${tender.buyer} (${tender.buyerCity || "France"}) - SIRET : ${tender.buyerSiret || "N.C."}
- Procédure : ${tender.procedure} (${tender.familleLabel})
- Montant estimé : ${core.fmtEur(tender.estimatedAmount)} / Durée : ${tender.durationMonths || "N.C."} mois
- Date limite : ${core.fmtDate(tender.deadline)}
- Critères de notation : ${tender.criteria.map(c => `${c.label} (${c.weight}%)`).join(", ")}
- Lots : ${tender.lots?.map(l => `Lot ${l.number}: ${l.title}`).join(" | ") || "Lot unique"}
- Description : ${String(tender.description || "").slice(0, 2500)}
- Profil acheteur DCE : ${tender.dceUrl}

Historique d'attributions BOAMP de cet acheteur :
${buyerIntel?.topWinners?.length ? buyerIntel.topWinners.map(w => `${w.name} (${w.count} marché(s))`).join(", ") : "Pas de monopole titulaire détecté"}

Profil PME candidate :
- Raison sociale : ${p.companyName} (SIRET ${p.siret}) — ${p.city}
- CA annuel : ${core.fmtEur(p.turnover)} — Effectif : ${p.headcount} personnes
- Certifications : ${(p.certifications || []).join(", ") || "Aucune"}
- Atouts & méthodologie : ${p.strengths}
- Références vérifiables : ${(p.references || []).map(r => `${r.client} (${r.year}) : ${r.title} - ${r.amount}`).join(" ; ")}`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25 },
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error("Gemini HTTP " + res.status);
  const json = await res.json();
  const md = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!md || md.length < 200) throw new Error("Réponse Gemini incomplète");
  return md;
}

async function generateDossier(tender, profile, buyerIntel) {
  if (process.env.GEMINI_API_KEY) {
    try {
      return { engine: "gemini", markdown: await aiGenerate(tender, profile, buyerIntel) };
    } catch (e) {
      console.warn("[ai] repli générateur structuré :", e.message);
    }
  }
  return { engine: "structured", markdown: core.buildDossier(tender, profile, buyerIntel) };
}

module.exports = { generateDossier };
