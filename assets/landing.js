// Jalon — interactions de la page d'accueil :
// 1. Lanceur BOAMP direct dans le hero (redirige vers app.html?q=...)
// 2. Workbench interactif (switch profil PME + 3 vues + anneau SVG animé)
// 3. Calculateur de rentabilité ROI en direct
// 4. Toggle mensuel/annuel, révélations au scroll et inscription digest
(() => {
  // 1. Hero live BOAMP launcher
  const launcher = document.getElementById("hero-search-form");
  launcher?.addEventListener("submit", e => {
    e.preventDefault();
    const q = document.getElementById("hero-q").value.trim();
    location.href = q ? `app.html?q=${encodeURIComponent(q)}` : "app.html";
  });

  // 2. Interactive Obsidian Workbench
  const PERSONAS = {
    it: {
      badge: "MAPA · Services numériques",
      title: "Refonte & TMA du portail citoyen — Métropole de Lyon (69)",
      meta: "BOAMP 26-119840 · Budget : 185 000 € HT · Échéance J-24",
      score: 91,
      verdict: "GO",
      bars: [
        { label: "Valeur technique & méthodologie", w: 55, cls: "" },
        { label: "Prix des prestations", w: 30, cls: "sbar-fill--slate" },
        { label: "Numérique responsable & RGAA", w: 15, cls: "sbar-fill--amber" },
      ],
      goNote: "Budget annualisé (61 k€/an) < 15 % du CA · 70 % de notation hors-prix · 2 lots indépendants.",
      buyer: "<strong>3 attributions PME analysées :</strong> Atelier Logiciel AURA (2×, 89 k€–118 k€), AccessWeb Conseil (42,5 k€). Aucun monopole grand groupe détecté.",
      mem: "<strong>§ 2.1 Valeur technique (55 %) :</strong> Reprise réversible sous 15 jours, architecture conforme RGAA 4.1, comité de pilotage bimensuel et garantie d'intervention &lt; 4h. <em>[DC1/DC2 pré-rempli]</em>",
    },
    btp: {
      badge: "MAPA · Travaux alloti",
      title: "Rénovation énergétique groupe scolaire Jean Moulin — Saint-Étienne (42)",
      meta: "BOAMP 26-119655 · 3 lots · Budget : 310 000 € HT · Échéance J-28",
      score: 86,
      verdict: "GO",
      bars: [
        { label: "Prix des travaux", w: 45, cls: "sbar-fill--slate" },
        { label: "Valeur technique & planning occupé", w: 40, cls: "" },
        { label: "Performance environnementale & réemploi", w: 15, cls: "sbar-fill--amber" },
      ],
      goNote: "Allotissement en 3 lots (~103 k€/lot) compatible avec votre CA · Qualifications RGE valorisées à 55 % sur qualité + environnement.",
      buyer: "<strong>5 marchés travaux attribués :</strong> 4 PME régionales de la Loire (42) retenues sur les 12 derniers mois, ticket moyen 112 000 € HT.",
      mem: "<strong>§ 2.2 Chantier en site scolaire occupé (40 %) :</strong> Phasage pendant vacances scolaires, confinement poussière/bruit, tri des déchets à 85 % valorisés. <em>[Attestation RGE jointe]</em>",
    },
    conseil: {
      badge: "MAPA · Accord-cadre",
      title: "Formation cybersécurité & IA pour agents — Dépt de la Gironde (33)",
      meta: "BOAMP 26-119712 · Durée 24 mois · Budget : 140 000 € HT · Échéance J-19",
      score: 88,
      verdict: "GO",
      bars: [
        { label: "Qualité pédagogique & CV formateurs", w: 60, cls: "" },
        { label: "Prix journalier", w: 30, cls: "sbar-fill--slate" },
        { label: "RSE & supports dématérialisés", w: 10, cls: "sbar-fill--amber" },
      ],
      goNote: "60 % sur la pédagogie (avantage cabinet expert vs grosses structures) · Certification Qualiopi détectée sur votre profil PME.",
      buyer: "<strong>Historique acheteur :</strong> Accord-cadre multi-attributaires (3 titulaires précédents), fort renouvellement sur les lots distanciels.",
      mem: "<strong>§ 2.1 Ingénierie pédagogique (60 %) :</strong> Parcours en 3 niveaux avec cas pratiques métiers territoriaux, évaluation à chaud + à J+90 et bilan Qualiopi mensuel.",
    },
  };

  let curPersona = "it";
  let curTab = "go";
  const ring = document.getElementById("st-ring");
  const CIRC = 2 * Math.PI * 30;

  function renderStage() {
    const p = PERSONAS[curPersona];
    document.getElementById("st-badge").textContent = p.badge;
    document.getElementById("st-title").textContent = p.title;
    document.getElementById("st-meta").textContent = p.meta;
    document.getElementById("st-score").textContent = p.score;
    document.getElementById("st-verdict").textContent = p.verdict;
    if (ring) ring.style.strokeDashoffset = String(CIRC * (1 - p.score / 100));

    const body = document.getElementById("demo-snippet");
    if (curTab === "go") {
      body.innerHTML = `<div class="stage-bars">${p.bars.map(b => `
        <div>
          <div class="sbar-row"><span>${b.label}</span><span class="mono">${b.w} %</span></div>
          <div class="sbar-track"><div class="sbar-fill ${b.cls}" style="width:${b.w}%"></div></div>
        </div>`).join("")}</div>
        <p style="margin:11px 0 0;font-size:.8rem;color:#A7F3D0">✓ ${p.goNote}</p>`;
    } else if (curTab === "buyer") {
      body.innerHTML = `<p style="margin:0 0 8px">${p.buyer}</p><p style="margin:0;font-size:.78rem;color:rgba(246,244,239,.65)">Données issues des avis d'attribution BOAMP (nature = ATTRIBUTION) sur les 18 derniers mois.</p>`;
    } else {
      body.innerHTML = `<p style="margin:0">${p.mem}</p>`;
    }
  }

  document.querySelectorAll("[data-persona]").forEach(btn => {
    btn.addEventListener("click", () => {
      curPersona = btn.dataset.persona;
      document.querySelectorAll("[data-persona]").forEach(b => b.classList.toggle("active", b === btn));
      renderStage();
    });
  });
  document.querySelectorAll("[data-demo-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      curTab = btn.dataset.demoTab;
      document.querySelectorAll("[data-demo-tab]").forEach(b => b.classList.toggle("active", b === btn));
      renderStage();
    });
  });
  renderStage();

  // 3. ROI Simulator
  const slTicket = document.getElementById("roi-ticket");
  const slBids = document.getElementById("roi-bids");
  function updateRoi() {
    if (!slTicket || !slBids) return;
    const ticket = +slTicket.value;
    const bids = +slBids.value;
    const ca = Math.round(ticket * bids * 0.2);
    const hours = bids * 8;
    const mult = Math.round(ca / 1188);
    document.getElementById("roi-ticket-val").textContent = ticket.toLocaleString("fr-FR") + " € HT";
    document.getElementById("roi-bids-val").textContent = bids + " dossiers / an";
    document.getElementById("roi-ca").textContent = ca.toLocaleString("fr-FR") + " €";
    document.getElementById("roi-hours").textContent = hours + " h / an";
    document.getElementById("roi-mult").textContent = mult + "×";
  }
  slTicket?.addEventListener("input", updateRoi);
  slBids?.addEventListener("input", updateRoi);
  updateRoi();

  // 4. Billing Toggle
  const bMonth = document.getElementById("bill-month");
  const bYear = document.getElementById("bill-year");
  function setBilling(annual) {
    bMonth?.setAttribute("aria-pressed", String(!annual));
    bYear?.setAttribute("aria-pressed", String(!!annual));
    document.querySelectorAll("[data-price]").forEach(el => {
      const [m, y] = el.dataset.price.split("|");
      el.textContent = annual ? y : m;
    });
    document.querySelectorAll(".plan-cta").forEach(a => {
      a.href = `account.html?plan=${a.dataset.plan}&billing=${annual ? "year" : "month"}`;
    });
  }
  bMonth?.addEventListener("click", () => setBilling(false));
  bYear?.addEventListener("click", () => setBilling(true));

  // 5. Scroll Reveal
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  // 6. Digest Form
  const form = document.getElementById("waitlist-form");
  const email = document.getElementById("waitlist-email");
  const sector = document.getElementById("waitlist-sector");
  const msg = document.getElementById("waitlist-msg");
  form?.addEventListener("submit", async e => {
    e.preventDefault();
    const v = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      msg.style.color = "#FCA5A5";
      msg.textContent = "Veuillez saisir une adresse email professionnelle valide.";
      email.focus();
      return;
    }
    try {
      const res = await fetch("api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: v, sector: sector.value }),
      });
      if (!res.ok && (res.headers.get("content-type") || "").includes("json")) {
        throw new Error((await res.json()).error || "Erreur");
      }
      if (!res.ok) throw new Error("offline");
    } catch (err) {
      if (err.message !== "offline" && !String(err).includes("Failed to fetch")) {
        msg.style.color = "#FCA5A5";
        msg.textContent = err.message;
        return;
      }
      const list = JSON.parse(localStorage.getItem("jalon_waitlist") || "[]");
      list.push({ email: v, sector: sector.value, at: new Date().toISOString() });
      localStorage.setItem("jalon_waitlist", JSON.stringify(list));
    }
    msg.style.color = "";
    msg.textContent = "Inscription enregistrée ! Votre sélection hebdomadaire MAPA est activée.";
    form.reset();
  });
})();
