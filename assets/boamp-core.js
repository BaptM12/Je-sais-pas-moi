// Jalon — moteur métier partagé (navigateur & Node.js) :
// 1. Extraction profonde des avis BOAMP Open Data v2.1 (FNSimple / MAPA, EFORMS, Attributions)
// 2. Scoring Go / No-Go explicable (0–100) selon le profil PME
// 3. Génération structurée du dossier de pré-réponse (Mémoire technique + DC1/DC2 + Question acheteur)
(function (root) {
  const BOAMP_ENDPOINT = "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records";

  const norm = s => String(s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const asArr = v => (Array.isArray(v) ? v : v != null ? [v] : []);
  const txt = v => {
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v).trim();
    if (Array.isArray(v)) return v.map(txt).filter(Boolean).join(" ");
    if (typeof v === "object") return txt(v["#text"] ?? v.valeur ?? v.libelle ?? "");
    return "";
  };

  function safeJson(raw) {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch { return null; }
  }

  function classifyCriterion(label, code = "") {
    const l = norm(label + " " + code);
    if (/\bprix\b|\bcout\b|\bfinancier|\bmontant|\btarif|\bprice\b|\bcost\b/.test(l)) return "price";
    if (/rse|responsable|environnement|carbone|social|durable|ecolog|insertion|biodiversite|reemploi/.test(l)) return "rse";
    return "tech";
  }

  function parseCriteriaText(rawText) {
    if (!rawText) return [];
    const lines = String(rawText).split(/[\n;|]+/).map(s => s.trim()).filter(Boolean);
    const out = [];
    for (const line of lines) {
      const m = line.match(/(.+?)[\s:–-]+(\d{1,3}(?:[.,]\d+)?)\s*(?:%|pts|points)?$/i)
        || line.match(/^(\d{1,3}(?:[.,]\d+)?)\s*(?:%|pts|points)[\s:–-]+(.+)/i);
      if (m) {
        const firstIsNum = /^\d/.test(m[1]);
        const label = (firstIsNum ? m[2] : m[1]).replace(/^[-•*\s]+/, "").trim();
        const weight = parseFloat((firstIsNum ? m[1] : m[2]).replace(",", "."));
        if (label && weight > 0 && weight <= 100) {
          out.push({ label, weight, kind: classifyCriterion(label) });
        }
      }
    }
    return out;
  }

  // Normalise un enregistrement d'appel d'offres BOAMP (FNSimple ou EFORMS).
  function parseNotice(rec) {
    const d = safeJson(rec.donnees) || {};
    const fns = d.FNSimple || d.FNS || null;
    const cn = d.EFORMS?.ContractNotice || d.EFORMS?.PriorInformationNotice || null;

    let buyerSiret = "", buyerCity = "", buyerEmail = "", buyerPhone = "", dceUrl = "";
    let description = "", cpv = "", estimatedAmount = null, durationMonths = null;
    let criteria = [], lots = [], requiredDocs = ["Lettre de candidature (DC1)", "Déclaration du candidat (DC2)"];

    if (fns) {
      const org = fns.organisme || {};
      const comm = fns.initial?.communication || {};
      const proc = fns.initial?.procedure || {};
      const nat = fns.initial?.natureMarche || {};
      buyerSiret = txt(org.codeIdentificationNational);
      buyerCity = [txt(org.cp), txt(org.ville)].filter(Boolean).join(" ");
      buyerEmail = txt(comm.adresseMailContact);
      buyerPhone = txt(comm.telContact);
      const rawDce = txt(comm.urlProfilAch);
      if (rawDce) dceUrl = /^https?:\/\//i.test(rawDce) ? rawDce : "https://" + rawDce;
      description = txt(nat.description);
      cpv = txt(nat.codeCPV?.objetPrincipal?.classPrincipale);
      const val = parseFloat(txt(nat.valeurEstimee?.valeur ?? nat.valeurEstimee));
      if (val > 0) estimatedAmount = val;
      const dur = parseInt(txt(nat.dureeMois), 10);
      if (dur > 0) durationMonths = dur;
      criteria = parseCriteriaText(txt(proc.criteresAttrib));
      if (proc.capaciteTech) requiredDocs.push("Références & moyens techniques (3 dernières années)");
      const rawLots = asArr(nat.lotsMarche?.lot);
      lots = rawLots.map((l, i) => ({
        number: txt(l.numero) || String(i + 1),
        title: txt(l.intitule || l.description) || `Lot ${i + 1}`,
      })).filter(l => l.title);
    } else if (cn) {
      const orgs = asArr(cn["ext:UBLExtensions"]?.["ext:UBLExtension"]?.["ext:ExtensionContent"]?.["efext:EformsExtension"]?.["efac:Organizations"]?.["efac:Organization"]);
      const firstCo = orgs[0]?.["efac:Company"] || {};
      buyerSiret = txt(firstCo["cac:PartyLegalEntity"]?.["cbc:CompanyID"]);
      buyerCity = [txt(firstCo["cac:PostalAddress"]?.["cbc:PostalZone"]), txt(firstCo["cac:PostalAddress"]?.["cbc:CityName"])].filter(Boolean).join(" ");
      buyerEmail = txt(firstCo["cac:Contact"]?.["cbc:ElectronicMail"]);
      buyerPhone = txt(firstCo["cac:Contact"]?.["cbc:Telephone"]);
      const endp = txt(firstCo["cbc:EndpointID"]);
      if (endp) dceUrl = endp.startsWith("http") ? endp : "https://" + endp;

      const proj = cn["cac:ProcurementProject"] || {};
      description = txt(proj["cbc:Description"]);
      cpv = txt(proj["cac:MainCommodityClassification"]?.["cbc:ItemClassificationCode"]);
      const est = parseFloat(txt(proj["cac:RequestedTenderTotal"]?.["cbc:EstimatedOverallContractAmount"]));
      if (est > 0) estimatedAmount = est;

      const rawLots = asArr(cn["cac:ProcurementProjectLot"]);
      lots = rawLots.map((l, i) => {
        const lp = l["cac:ProcurementProject"] || {};
        if (!estimatedAmount) {
          const la = parseFloat(txt(lp["cac:RequestedTenderTotal"]?.["cbc:EstimatedOverallContractAmount"]));
          if (la > 0) estimatedAmount = la;
        }
        if (!durationMonths) {
          const dm = lp["cac:PlannedPeriod"]?.["cbc:DurationMeasure"];
          const n = parseInt(txt(dm), 10);
          if (n > 0) durationMonths = dm?.["@unitCode"] === "YEAR" ? n * 12 : n;
        }
        if (!dceUrl) {
          const docRef = asArr(l["cac:TenderingTerms"]?.["cac:CallForTendersDocumentReference"])[0];
          const uri = txt(docRef?.["cac:Attachment"]?.["cac:ExternalReference"]?.["cbc:URI"]);
          if (uri) dceUrl = uri;
        }
        if (!criteria.length) {
          const subs = asArr(l["cac:TenderingTerms"]?.["cac:AwardingTerms"]?.["cac:AwardingCriterion"]?.["cac:SubordinateAwardingCriterion"]
            || asArr(l["cac:TenderingTerms"]?.["cac:AwardingTerms"]?.["cac:AwardingCriterion"])[0]?.["cac:SubordinateAwardingCriterion"]);
          for (const sc of subs) {
            const label = txt(sc["cbc:Description"]) || txt(sc["cbc:AwardingCriterionTypeCode"]);
            const param = sc["ext:UBLExtensions"]?.["ext:UBLExtension"]?.["ext:ExtensionContent"]?.["efext:EformsExtension"]?.["efac:AwardCriterionParameter"];
            const w = parseFloat(txt(asArr(param)[0]?.["efbc:ParameterNumeric"]));
            if (label && w > 0) criteria.push({ label, weight: w, kind: classifyCriterion(label, txt(sc["cbc:AwardingCriterionTypeCode"])) });
          }
        }
        return { number: txt(l["cbc:ID"]) || String(i + 1), title: txt(lp["cbc:Name"]) || txt(lp["cbc:Description"]).slice(0, 110) };
      }).filter(l => l.title);
    }

    const rseTags = asArr(rec.criteres);
    if (!criteria.length) {
      const hasRse = rseTags.some(c => /environ|social/i.test(c));
      criteria = hasRse
        ? [
            { label: "Valeur technique & méthodologie (pondération standard RC)", weight: 45, kind: "tech", estimated: true },
            { label: "Prix des prestations", weight: 40, kind: "price", estimated: true },
            { label: "Engagements RSE & environnementaux", weight: 15, kind: "rse", estimated: true },
          ]
        : [
            { label: "Valeur technique & méthodologie (pondération standard RC)", weight: 50, kind: "tech", estimated: true },
            { label: "Prix des prestations", weight: 50, kind: "price", estimated: true },
          ];
    }
    if (rseTags.includes("environnementaux")) requiredDocs.push("Volet environnemental / démarche RSE");
    if (rseTags.includes("sociaux")) requiredDocs.push("Engagement d'insertion / clause sociale");

    const procLabel = rec.procedure_libelle || "Procédure ouverte";
    const fam = rec.famille || "";
    const isMapa = /adaptee|mapa/i.test(procLabel) || fam === "FNS" || fam === "MAPA" || (estimatedAmount != null && estimatedAmount < 221000);
    const deadline = rec.datelimitereponse || null;
    const daysLeft = deadline ? Math.ceil((new Date(deadline).getTime() - Date.now()) / 864e5) : null;
    const depts = asArr(rec.code_departement).map(c => String(c).padStart(2, "0"));
    const mType = asArr(rec.type_marche)[0] || "SERVICES";
    const idweb = rec.idweb || rec.id || "BOAMP";

    return {
      idweb,
      title: rec.objet || "Marché public",
      buyer: rec.nomacheteur || "Acheteur public",
      buyerSiret,
      buyerCity,
      buyerEmail,
      buyerPhone,
      dceUrl: dceUrl || rec.url_avis || `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(idweb)}`,
      boampUrl: rec.url_avis || `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(idweb)}`,
      publishedAt: rec.dateparution || new Date().toISOString().slice(0, 10),
      deadline,
      daysLeft,
      marketType: mType,
      procedure: procLabel,
      familleLabel: rec.famille_libelle || (isMapa ? "MAPA / Procédure adaptée PME" : "Appel d'offres formalisé"),
      isMapa,
      departments: depts,
      descriptors: asArr(rec.descripteur_libelle),
      cpv,
      estimatedAmount,
      durationMonths,
      criteria,
      rseTags,
      lots,
      requiredDocs: [...new Set(requiredDocs)],
      description: description || rec.objet || "",
    };
  }

  // Normalise un avis d'attribution BOAMP ("Résultat de marché") pour l'intelligence acheteur.
  function parseAward(rec) {
    const raw = typeof rec.donnees === "string" ? rec.donnees : JSON.stringify(rec.donnees || "");
    let amount = null;
    const m = raw.match(/"(?:cbc:TotalAmount|efbc:OverallMaximumFrameworkContractsAmount)"\s*:\s*\{[^}]*"#text"\s*:\s*"(\d+(?:\.\d+)?)"/)
      || raw.match(/"valeur(?:Totale)?"\s*:\s*"(\d+(?:\.\d+)?)"/);
    if (m) amount = parseFloat(m[1]);
    const winners = [...new Set(asArr(rec.titulaire).map(w => String(w).trim()).filter(Boolean))];
    return {
      idweb: rec.idweb || "",
      title: rec.objet || "Marché attribué",
      buyer: rec.nomacheteur || "",
      date: rec.dateparution || "",
      winners,
      amount,
      boampUrl: rec.url_avis || `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(rec.idweb || "")}`,
    };
  }

  // Profil PME par défaut (éditable dans l'application).
  const DEFAULT_PROFILE = {
    companyName: "Atelier Numérique & Conseil SAS",
    siret: "892 415 308 00024",
    city: "Lyon (69)",
    turnover: 650000,
    headcount: 8,
    keywords: "logiciel, web, application, maintenance, informatique, formation, conseil, cybersecurite",
    departments: "69, 38, 42, 75, 92, 33, 44",
    marketTypes: ["SERVICES", "FOURNITURES"],
    certifications: ["ISO 27001", "Qualiopi", "Démarche RSE"],
    strengths: "Équipe senior basée en France, réactivité sous 4h, hébergement souverain SecNumCloud/HDS, méthodologie agile avec jalons hebdomadaires.",
    references: [
      { client: "Métropole de Lyon", title: "Refonte et TMA d'un portail citoyen (45 000 usagers)", amount: "94 000 € HT", year: "2025" },
      { client: "CHU de Grenoble", title: "Audit applicatif et formation des équipes SI", amount: "48 000 € HT", year: "2025" },
      { client: "Région Nouvelle-Aquitaine", title: "Développement d'un tableau de bord Open Data", amount: "72 000 € HT", year: "2026" },
    ],
  };

  // Calcule un score Go / No-Go explicable sur 100.
  function scoreTender(tender, userProfile = {}) {
    const p = { ...DEFAULT_PROFILE, ...userProfile };
    let score = 20;
    const reasons = [];
    const risks = [];

    // 1. Adéquation métier / mots-clés (0..38 pts)
    const kws = String(p.keywords || "").split(/[,;\n]+/).map(norm).filter(k => k.length >= 2);
    const hay = norm([tender.title, tender.description, ...(tender.descriptors || [])].join(" "));
    const matchedKws = kws.filter(k => hay.includes(k));
    if (matchedKws.length >= 3) { score += 38; reasons.push(`Forte correspondance métier (${matchedKws.slice(0, 3).join(", ")})`); }
    else if (matchedKws.length === 2) { score += 30; reasons.push(`Correspondance métier (${matchedKws.join(", ")})`); }
    else if (matchedKws.length === 1) { score += 20; reasons.push(`Mot-clé détecté : « ${matchedKws[0]} »`); }
    else { risks.push("Aucun de vos mots-clés métier principaux n'apparaît explicitement"); }

    // Type de marché
    const wantedTypes = asArr(p.marketTypes);
    if (!wantedTypes.length || wantedTypes.includes(tender.marketType)) {
      score += 7;
    } else {
      score -= 10;
      risks.push(`Type ${tender.marketType} hors de votre cible habituelle`);
    }

    // 2. Zone géographique (0..15 pts)
    const wantedDepts = String(p.departments || "").split(/[,;\s]+/).map(d => d.trim().padStart(2, "0")).filter(d => d.length >= 2 && d !== "00");
    if (!wantedDepts.length || !tender.departments.length) {
      score += 10;
    } else if (tender.departments.some(d => wantedDepts.includes(d))) {
      score += 15;
      reasons.push(`Département cible (${tender.departments.join(", ")})`);
    } else if (tender.marketType === "SERVICES") {
      score += 6;
      reasons.push(`Hors département cible (${tender.departments.join(", ")}), mais réalisable à distance`);
    } else {
      score -= 8;
      risks.push(`Chantier hors zone (${tender.departments.join(", ")})`);
    }

    // 3. Capacité financière & format PME / MAPA (0..18 pts)
    if (tender.isMapa) {
      score += 10;
      reasons.push("Format MAPA / adapté aux PME (concurrence grands groupes réduite)");
    }
    const ca = +p.turnover || 0;
    if (tender.estimatedAmount && ca > 0) {
      const annualEst = tender.durationMonths && tender.durationMonths > 12
        ? tender.estimatedAmount / (tender.durationMonths / 12)
        : tender.estimatedAmount;
      if (annualEst <= ca * 0.5) {
        score += 8;
        reasons.push(`Montant estimé (${fmtEur(tender.estimatedAmount)}) bien proportionné à votre CA`);
      } else if (annualEst <= ca) {
        score += 2;
        risks.push(`Montant annuel proche de 50–100 % de votre CA : vérifiez le plafond exigé au RC`);
      } else {
        score -= 18;
        risks.push(`Marché surdimensionné (${fmtEur(tender.estimatedAmount)}) face à votre CA déclaré (${fmtEur(ca)}) : co-traitance/GME conseillée`);
      }
    } else {
      score += 5;
    }

    // 4. Pondération technique / RSE & certifications (0..12 pts)
    const techWeight = tender.criteria.filter(c => c.kind === "tech").reduce((s, c) => s + c.weight, 0);
    const rseWeight = tender.criteria.filter(c => c.kind === "rse").reduce((s, c) => s + c.weight, 0);
    const certs = asArr(p.certifications).filter(Boolean);
    if (techWeight >= 45) {
      score += 6;
      reasons.push(`La valeur technique pèse ${techWeight} % (avantage PME experte vs guerre des prix)`);
    }
    if ((rseWeight > 0 || tender.rseTags.length) && certs.length) {
      score += 6;
      reasons.push(`Critères qualité/RSE valorisables avec vos atouts (${certs.slice(0, 2).join(", ")})`);
    }

    // 5. Délai restant (-15..+10 pts)
    if (tender.daysLeft != null) {
      if (tender.daysLeft < 0) { score = Math.min(score, 15); risks.push("Date limite dépassée"); }
      else if (tender.daysLeft <= 4) { score -= 12; risks.push(`Délai très court (J-${tender.daysLeft}) : Go uniquement si dossier type prêt`); }
      else if (tender.daysLeft >= 10) { score += 8; }
      else { score += 3; }
    } else {
      score += 5;
    }

    if (tender.lots.length > 1) {
      reasons.push(`Marché alloti (${tender.lots.length} lots) : possibilité de cibler un seul lot`);
    }

    score = Math.max(5, Math.min(99, Math.round(score)));
    const verdict = score >= 70 ? "GO" : score >= 45 ? "ÉTUDIER" : "NO-GO";
    return { score, verdict, reasons, risks, matchedKws };
  }

  const fmtEur = n => (n == null || Number.isNaN(+n) ? "Non communiqué" : Math.round(+n).toLocaleString("fr-FR") + " € HT");
  const fmtDate = d => {
    if (!d) return "Non précisée";
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  };

  // Génère un dossier complet de pré-réponse structuré sur les vrais critères de l'acheteur.
  function buildDossier(tender, userProfile = {}, buyerIntel = null) {
    const p = { ...DEFAULT_PROFILE, ...userProfile };
    const ev = scoreTender(tender, p);
    const certs = asArr(p.certifications).filter(Boolean);
    const refs = asArr(p.references).filter(r => r && (r.client || r.title));
    const techCrits = tender.criteria.filter(c => c.kind !== "price");
    const priceCrit = tender.criteria.find(c => c.kind === "price");

    const winnersNote = buyerIntel?.topWinners?.length
      ? `Historique acheteur détecté (${buyerIntel.totalAwards} attribution(s) BOAMP récentes) : titulaires fréquents — ${buyerIntel.topWinners.slice(0, 3).map(w => `${w.name} (${w.count}x)`).join(", ")}.`
      : "Aucun titulaire dominant verrouillé détecté sur les dernières attributions BOAMP de cet acheteur.";

    const critSections = (techCrits.length ? techCrits : [{ label: "Valeur technique et méthodologie d'exécution", weight: 60, kind: "tech" }])
      .map((c, idx) => {
        if (c.kind === "rse") {
          return `### 2.${idx + 1}. ${c.label} (Pondération : ${c.weight} %)
- **Engagements environnementaux appliqués au marché :** sobriété des déplacements et livrables numériques, gestion responsable des ressources, conformité aux exigences ${tender.rseTags.join(" & ") || "RSE de l'acheteur"}.
- **Ancrage territorial & social :** mobilisation d'une équipe de ${p.headcount || "plusieurs"} collaborateurs basée à ${p.city || "proximité"}, politique d'achats responsables${certs.length ? ` et démarches certifiées (${certs.join(", ")})` : ""}.
- **Indicateur de suivi proposé à ${tender.buyer} :** bilan RSE annuel remis lors des comités de suivi, avec indicateurs mesurables.`;
        }
        return `### 2.${idx + 1}. ${c.label} (Pondération : ${c.weight} %)
- **Compréhension opérationnelle des enjeux de ${tender.buyer} :** prise en compte immédiate du périmètre « *${tender.title}* »${tender.durationMonths ? ` sur une durée prévisionnelle de ${tender.durationMonths} mois` : ""}${tender.lots.length ? ` (${tender.lots.length} lots identifiés — préciser le(s) lot(s) candidaté(s) : [À COMPLÉTER])` : ""}.
- **Méthodologie en 4 phases sécurisées :**
  1. *Cadrage & reprise (S1–S2)* : réunion de lancement avec l'interlocuteur désigné, validation du planning détaillé et des livrables attendus au CCTP.
  2. *Exécution & pilotage* : ${p.strengths || "mobilisation d'intervenants expérimentés, points d'avancement réguliers et contrôle qualité systématique."}
  3. *Contrôle qualité & conformité* : vérification contradictoire sur chaque jalon${certs.length ? `, adossée à nos standards (${certs.join(", ")})` : ""}.
  4. *Réception, transfert & garantie* : remise des livrables finaux, documentation complète et continuité de service.
- **Moyens humains dédiés :** pilote de marché unique + équipe opérationnelle (${p.headcount || "N"} personnes) — *[À COMPLÉTER : insérer les CV nominatifs des intervenants affectés]*.`;
      }).join("\n\n");

    const refsBlock = refs.length
      ? refs.map((r, i) => `${i + 1}. **${r.client}** (${r.year || "récent"}) — *${r.title}* · Montant : ${r.amount || "N.C."}`).join("\n")
      : "1. *[À COMPLÉTER : Client public ou privé 1 — Objet — Montant — Année]*\n2. *[À COMPLÉTER : Client 2 — Objet — Montant — Année]*";

    return `# DOSSIER DE PRÉ-RÉPONSE — MARCHÉ PUBLIC
**Consultation :** ${tender.title}  
**Acheteur :** ${tender.buyer}${tender.buyerCity ? ` (${tender.buyerCity})` : ""} · **Réf. BOAMP :** ${tender.idweb}  
**Date limite de remise des plis :** ${fmtDate(tender.deadline)}${tender.daysLeft != null ? ` (J-${tender.daysLeft})` : ""}  
**Candidat :** ${p.companyName} (SIRET : ${p.siret || "[À COMPLÉTER]"})

---

## 1. Synthèse Décisionnelle Go / No-Go — Score ${ev.score}/100 (${ev.verdict})

- **Procédure & enveloppe :** ${tender.procedure} (${tender.familleLabel}) · Budget estimé : **${fmtEur(tender.estimatedAmount)}**${tender.durationMonths ? ` · Durée : ${tender.durationMonths} mois` : ""}.
- **Forces de votre candidature :** ${ev.reasons.length ? ev.reasons.join(" ; ") : "À valider à la lecture du RC/CCTP"}.
- **Points de vigilance avant dépôt :** ${ev.risks.length ? ev.risks.join(" ; ") : "Aucun blocage majeur détecté sur l'avis"}.
- **Intelligence concurrentielle :** ${winnersNote}
- **Stratégie de notation recommandée :** ${priceCrit ? `Le critère Prix pèse **${priceCrit.weight} %** contre **${100 - priceCrit.weight} %** pour la valeur hors-prix.` : "Pondération à confirmer dans le Règlement de la Consultation (RC)."} Soignez particulièrement les preuves concrètes (références chiffrées, planning réaliste, interlocuteur dédié) plutôt que les présentations génériques.

---

## 2. Trame de Mémoire Technique (alignée sur les critères de l'acheteur)

### 2.0. Présentation synthétique du candidat & atouts différenciants
La société **${p.companyName}**, implantée à ${p.city || "[Ville]"}, réalise un chiffre d'affaires annuel de **${fmtEur(p.turnover)}** avec un effectif de **${p.headcount || "[N]"} collaborateurs**.  
**Valeur ajoutée directe pour ${tender.buyer} :** ${p.strengths || "[À COMPLÉTER : vos 3 engagements clés]"}

${critSections}

### Références similaires vérifiables (3 dernières années)
${refsBlock}

---

## 3. Fiche Candidature Pré-remplie (DC1 / DC2) & Checklist de dépôt

| Rubrique DC1 / DC2 | Données pré-remplies à reporter |
|---|---|
| **Acheteur (DC1 - A)** | ${tender.buyer}${tender.buyerSiret ? ` — SIRET ${tender.buyerSiret}` : ""} |
| **Objet de la consultation (DC1 - B)** | ${tender.title} (Avis BOAMP n° ${tender.idweb}) |
| **Candidat (DC1 - D)** | ${p.companyName} — SIRET ${p.siret || "[À COMPLÉTER]"} — ${p.city || ""} — Candidature seule *(ou co-traitance GME à cocher)* |
| **Capacité financière (DC2)** | Chiffre d'affaires global annuel : ${fmtEur(p.turnover)} *(joindre bilans ou attestation expert-comptable si exigé)* |
| **Capacités techniques & certificats (DC2)** | Effectif moyen : ${p.headcount || "[N]"} personnes · Certifications : ${certs.join(", ") || "Aucune déclarée"} |

**Checklist de contrôle avant dépôt sur ${tender.dceUrl} :**
- [ ] Télécharger le DCE complet (RC, CCAP, CCTP, BPU/DQE, Acte d'Engagement) sur le profil acheteur
- [ ] Vérifier le plafond de pages éventuel imposé au Mémoire Technique dans le RC
- [ ] Remplacer toutes les balises \`[À COMPLÉTER]\` et joindre les attestations fiscales/sociales à jour
- [ ] Déposer le pli au moins **24 h avant** l'échéance (${fmtDate(tender.deadline)}) pour éviter tout incident technique de signature ou d'horodatage

---

## 4. Question stratégique à poser sur le profil acheteur (recommandé à J-10)

> *Objet : Demande de précision technique — Consultation « ${tender.title} » (Réf. ${tender.idweb})*  
> Madame, Monsieur,  
> Dans le cadre de l'élaboration de notre offre pour la consultation citée en objet, pourriez-vous nous préciser le volume prévisionnel annuel attendu ainsi que les modalités exactes de reprise de l'existant au démarrage du marché, afin de calibrer au plus juste notre engagement méthodologique et financier ?  
> En vous remerciant par avance pour votre retour via le profil acheteur.
`;
  }

  // Jeu de données réaliste de secours (si hors-ligne ou API DILA momentanément indisponible).
  const FALLBACK_TENDERS = [
    {
      idweb: "26-119840",
      objet: "Conception, développement agile, hébergement souverain et tierce maintenance applicative (TMA) du portail numérique des démarches citoyennes",
      nomacheteur: "Métropole de Lyon",
      dateparution: "2026-12-11",
      datelimitereponse: new Date(Date.now() + 24 * 864e5).toISOString(),
      code_departement: ["69"],
      type_marche: ["SERVICES"],
      procedure_libelle: "Procédure adaptée ouverte (MAPA)",
      famille: "FNS",
      famille_libelle: "Marchés entre 90 k€ et seuils européens",
      descripteur_libelle: ["Informatique (prestations de services)", "Logiciel"],
      criteres: ["environnementaux"],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119840",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "Métropole de Lyon", codeIdentificationNational: "20004697700019", ville: "Lyon", cp: "69003" },
          initial: {
            communication: { urlProfilAch: "https://marchespublics.grandlyon.com", adresseMailContact: "commandepublique@grandlyon.com" },
            procedure: { capaciteTech: "Références sur 3 ans", criteresAttrib: "Valeur technique: 55%\nPrix: 30%\nNumérique responsable & accessibilité RGAA: 15%" },
            natureMarche: {
              codeCPV: { objetPrincipal: { classPrincipale: "72200000" } },
              description: "Refonte ergonomique, développement web full-stack, conformité RGAA 4.1, hébergement SecNumCloud et maintenance évolutive sur 36 mois.",
              dureeMois: "36",
              valeurEstimee: { valeur: "185000" },
              lotsMarche: { lot: [{ numero: "1", intitule: "Développement & TMA applicative" }, { numero: "2", intitule: "Audit RGAA & écoconception" }] },
            },
          },
        },
      }),
    },
    {
      idweb: "26-119712",
      objet: "Prestations de formation professionnelle continue en cybersécurité, IA générative et bureautique pour les agents territoriaux",
      nomacheteur: "Conseil Départemental de la Gironde",
      dateparution: "2026-12-10",
      datelimitereponse: new Date(Date.now() + 19 * 864e5).toISOString(),
      code_departement: ["33"],
      type_marche: ["SERVICES"],
      procedure_libelle: "Procédure adaptée (MAPA)",
      famille: "FNS",
      descripteur_libelle: ["Formation", "Informatique"],
      criteres: ["sociaux", "environnementaux"],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119712",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "Conseil Départemental de la Gironde", codeIdentificationNational: "22330001300016", ville: "Bordeaux", cp: "33000" },
          initial: {
            communication: { urlProfilAch: "https://marches-publics.gironde.fr", adresseMailContact: "dcp@gironde.fr" },
            procedure: { criteresAttrib: "Qualité pédagogique & CV formateurs: 60%\nPrix journalier: 30%\nRSE & supports dématérialisés: 10%" },
            natureMarche: {
              codeCPV: { objetPrincipal: { classPrincipale: "80533100" } },
              description: "Accord-cadre à bons de commande pour l'animation de sessions présentielles et distancielles. Certification Qualiopi exigée.",
              dureeMois: "24",
              valeurEstimee: { valeur: "140000" },
            },
          },
        },
      }),
    },
    {
      idweb: "26-119655",
      objet: "Travaux de rénovation énergétique, isolation thermique et remplacement des menuiseries extérieures du groupe scolaire Jean Moulin",
      nomacheteur: "Ville de Saint-Étienne",
      dateparution: "2026-12-10",
      datelimitereponse: new Date(Date.now() + 28 * 864e5).toISOString(),
      code_departement: ["42"],
      type_marche: ["TRAVAUX"],
      procedure_libelle: "Procédure adaptée ouverte",
      famille: "FNS",
      descripteur_libelle: ["Menuiserie", "Isolation", "Bâtiment"],
      criteres: ["environnementaux", "sociaux"],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119655",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "Ville de Saint-Étienne", codeIdentificationNational: "21420218600011", ville: "Saint-Étienne", cp: "42000" },
          initial: {
            communication: { urlProfilAch: "https://www.achatpublic.com" },
            procedure: { criteresAttrib: "Prix des travaux: 45%\nValeur technique & planning chantier occupé: 40%\nPerformances environnementales & réemploi: 15%" },
            natureMarche: {
              codeCPV: { objetPrincipal: { classPrincipale: "45421000" } },
              description: "Marché alloti de travaux de rénovation thermique en site scolaire. Qualifications RGE souhaitées.",
              dureeMois: "8",
              valeurEstimee: { valeur: "310000" },
              lotsMarche: { lot: [{ numero: "1", intitule: "Isolation thermique par l'extérieur" }, { numero: "2", intitule: "Menuiseries aluminium & occultations" }, { numero: "3", intitule: "Ventilation double flux" }] },
            },
          },
        },
      }),
    },
    {
      idweb: "26-119590",
      objet: "Audit de cybersécurité, tests d'intrusion (pentest) et accompagnement à la mise en conformité NIS 2",
      nomacheteur: "Centre Hospitalier Universitaire de Nantes",
      dateparution: "2026-12-09",
      datelimitereponse: new Date(Date.now() + 16 * 864e5).toISOString(),
      code_departement: ["44"],
      type_marche: ["SERVICES"],
      procedure_libelle: "Procédure adaptée (MAPA)",
      famille: "FNS",
      descripteur_libelle: ["Informatique (prestations de services)", "Conseil"],
      criteres: [],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119590",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "CHU de Nantes", codeIdentificationNational: "26440013600471", ville: "Nantes", cp: "44093" },
          initial: {
            communication: { urlProfilAch: "https://www.marches-publics.gouv.fr" },
            procedure: { criteresAttrib: "Valeur technique & méthodologie d'audit: 60%\nPrix: 40%" },
            natureMarche: {
              codeCPV: { objetPrincipal: { classPrincipale: "72800000" } },
              description: "Tests d'intrusion externes/internes, revue Active Directory, plan de remédiation NIS 2 et sensibilisation CODIR.",
              dureeMois: "12",
              valeurEstimee: { valeur: "92000" },
            },
          },
        },
      }),
    },
    {
      idweb: "26-119510",
      objet: "Entretien des espaces verts, fauchage raisonné et gestion écologique des parcs intercommunaux",
      nomacheteur: "Grenoble-Alpes Métropole",
      dateparution: "2026-12-09",
      datelimitereponse: new Date(Date.now() + 21 * 864e5).toISOString(),
      code_departement: ["38"],
      type_marche: ["SERVICES"],
      procedure_libelle: "Procédure Ouverte",
      famille: "FNS",
      descripteur_libelle: ["Espaces verts", "Entretien"],
      criteres: ["environnementaux", "sociaux"],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119510",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "Grenoble-Alpes Métropole", ville: "Grenoble", cp: "38000" },
          initial: {
            communication: { urlProfilAch: "https://www.marches-publics.info" },
            procedure: { criteresAttrib: "Valeur technique & matériel zéro émission: 45%\nPrix: 40%\nInsertion sociale & biodiversité: 15%" },
            natureMarche: { description: "Entretien différencié sans produits phytosanitaires sur 42 hectares.", dureeMois: "24", valeurEstimee: { valeur: "160000" } },
          },
        },
      }),
    },
    {
      idweb: "26-119440",
      objet: "Infogérance globale du système d'information national et exploitation de centres de données haute disponibilité",
      nomacheteur: "Ministère de l'Économie et des Finances",
      dateparution: "2026-12-08",
      datelimitereponse: new Date(Date.now() + 3 * 864e5).toISOString(),
      code_departement: ["75"],
      type_marche: ["SERVICES"],
      procedure_libelle: "Appel d'offres ouvert européen",
      famille: "JOUE",
      famille_libelle: "Marchés européens JOUE",
      descripteur_libelle: ["Informatique (prestations de services)"],
      criteres: ["environnementaux"],
      url_avis: "https://www.boamp.fr/pages/avis/?q=idweb:26-119440",
      donnees: JSON.stringify({
        FNSimple: {
          organisme: { nomOfficiel: "Ministère de l'Économie et des Finances", ville: "Paris", cp: "75012" },
          initial: {
            communication: { urlProfilAch: "https://www.marches-publics.gouv.fr" },
            procedure: { criteresAttrib: "Valeur technique: 50%\nPrix: 40%\nRSE: 10%" },
            natureMarche: { description: "Exploitation 24/7 critique multi-sites.", dureeMois: "48", valeurEstimee: { valeur: "8400000" } },
          },
        },
      }),
    },
  ];

  const FALLBACK_AWARDS = [
    { idweb: "26-104210", objet: "Refonte d'applications métiers open-source", nomacheteur: "Métropole de Lyon", dateparution: "2026-10-18", titulaire: ["ATELIER LOGICIEL AURA"], donnees: '{"cbc:TotalAmount":{"#text":"118000"}}' },
    { idweb: "26-089112", objet: "Audit accessibilité numérique RGAA", nomacheteur: "Métropole de Lyon", dateparution: "2026-09-04", titulaire: ["ACCESSWEB CONSEIL"], donnees: '{"cbc:TotalAmount":{"#text":"42500"}}' },
    { idweb: "26-071004", objet: "Maintenance évolutive portail culturel", nomacheteur: "Métropole de Lyon", dateparution: "2026-07-19", titulaire: ["ATELIER LOGICIEL AURA"], donnees: '{"cbc:TotalAmount":{"#text":"89000"}}' },
  ];

  function summarizeAwards(rawRecords) {
    const awards = rawRecords.map(parseAward);
    const counts = new Map();
    let sum = 0, withAmt = 0;
    for (const a of awards) {
      if (a.amount > 0) { sum += a.amount; withAmt++; }
      for (const w of a.winners) counts.set(w, (counts.get(w) || 0) + 1);
    }
    const topWinners = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));
    return {
      totalAwards: awards.length,
      averageAmount: withAmt ? Math.round(sum / withAmt) : null,
      topWinners,
      recentAwards: awards.slice(0, 6),
    };
  }

  // Requête directe vers l'API officielle BOAMP (fonctionne dans le navigateur grâce à CORS * ET dans Node 22).
  async function queryBoampDirect({ q = "", dept = "", marketType = "", onlyMapa = false, limit = 25 } = {}) {
    const clauses = ["nature='APPEL_OFFRE'", "datelimitereponse >= now()"];
    if (q) {
      const words = q.split(/[\s,;]+/).map(w => w.replace(/["'\\]/g, "").trim()).filter(w => w.length >= 2).slice(0, 5);
      if (words.length) clauses.push("(" + words.map(w => `search(objet, "${w}") OR search(descripteur_libelle, "${w}")`).join(" OR ") + ")");
    }
    if (dept) clauses.push(`code_departement="${dept.replace(/[^0-9A-Ba-b]/g, "")}"`);
    if (marketType) clauses.push(`type_marche="${marketType.replace(/[^A-Z]/g, "")}"`);
    if (onlyMapa) clauses.push(`(famille='FNS' OR famille='MAPA')`);

    const params = new URLSearchParams({
      where: clauses.join(" AND "),
      order_by: "dateparution DESC",
      limit: String(Math.min(40, Math.max(5, +limit || 25))),
    });
    const res = await fetch(`${BOAMP_ENDPOINT}?${params}`, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error("BOAMP HTTP " + res.status);
    const json = await res.json();
    return { source: "boamp-live", total: json.total_count || 0, items: (json.results || []).map(parseNotice) };
  }

  async function queryBuyerDirect(buyerName) {
    const clean = String(buyerName || "").replace(/["'\\]/g, " ").trim();
    if (!clean) return summarizeAwards([]);
    const params = new URLSearchParams({
      where: `nature='ATTRIBUTION' AND search(nomacheteur, "${clean}")`,
      order_by: "dateparution DESC",
      limit: "15",
    });
    const res = await fetch(`${BOAMP_ENDPOINT}?${params}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("BOAMP HTTP " + res.status);
    const json = await res.json();
    return { source: "boamp-live", ...summarizeAwards(json.results || []) };
  }

  function filterFallback({ q = "", dept = "", marketType = "", onlyMapa = false } = {}) {
    let items = FALLBACK_TENDERS.map(parseNotice);
    if (q) {
      const words = q.split(/[\s,;]+/).map(norm).filter(w => w.length >= 2);
      if (words.length) items = items.filter(t => {
        const h = norm(t.title + " " + t.description + " " + t.descriptors.join(" "));
        return words.some(w => h.includes(w));
      });
    }
    if (dept) items = items.filter(t => t.departments.includes(dept.padStart(2, "0")));
    if (marketType) items = items.filter(t => t.marketType === marketType);
    if (onlyMapa) items = items.filter(t => t.isMapa);
    return { source: "fallback", total: items.length, items };
  }

  const api = {
    BOAMP_ENDPOINT,
    DEFAULT_PROFILE,
    FALLBACK_TENDERS,
    FALLBACK_AWARDS,
    norm,
    fmtEur,
    fmtDate,
    parseCriteriaText,
    parseNotice,
    parseAward,
    summarizeAwards,
    scoreTender,
    buildDossier,
    queryBoampDirect,
    queryBuyerDirect,
    filterFallback,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.JalonCore = api;
})(typeof window !== "undefined" ? window : globalThis);
