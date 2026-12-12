// Adjudic — interactions de la page d'accueil : onglets démo hero, toggle annuel, inscription digest.
(() => {
  const SNIPPETS = {
    go: `<strong>Pourquoi y aller :</strong> Montant annuel (61 k€/an sur 36 mois) &lt; 15 % de votre CA · La technique + RSE pèsent 70 % de la note finale · 2 lots séparés permettant de candidater seul sur le Lot 1.`,
    mem: `<strong>§ 2.1 Valeur technique (55 %) :</strong> Reprise réversible sous 15 jours, architecture modulaire conforme RGAA 4.1, comité de pilotage bimensuel avec la DSI de la Métropole de Lyon et garantie de temps de rétablissement &lt; 4h.`,
    dc: `<strong>DC1 / DC2 pré-rempli :</strong> Acheteur SIRET 20004697700019 · Candidature Lot 1 · CA global vérifié conforme au plafond R2142-7 CCP · Certifications ISO 27001 &amp; RGAA annexées.`,
  };

  const snippetEl = document.getElementById("demo-snippet");
  document.querySelectorAll("[data-demo-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-demo-tab]").forEach(b => b.classList.toggle("active", b === btn));
      snippetEl.innerHTML = SNIPPETS[btn.dataset.demoTab] || "";
    });
  });

  // Périodicité mensuel / annuel (-20 %)
  const bMonth = document.getElementById("bill-month");
  const bYear = document.getElementById("bill-year");
  function setBilling(annual) {
    bMonth?.setAttribute("aria-pressed", !annual);
    bYear?.setAttribute("aria-pressed", !!annual);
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

  // Inscription digest hebdomadaire (serveur SQLite ou repli localStorage sur GitHub Pages)
  const form = document.getElementById("waitlist-form");
  const email = document.getElementById("waitlist-email");
  const sector = document.getElementById("waitlist-sector");
  const msg = document.getElementById("waitlist-msg");
  form?.addEventListener("submit", async e => {
    e.preventDefault();
    const v = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      msg.style.color = "hsl(355 85% 78%)";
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
        msg.style.color = "hsl(355 85% 78%)";
        msg.textContent = err.message;
        return;
      }
      const list = JSON.parse(localStorage.getItem("adjudic_waitlist") || "[]");
      list.push({ email: v, sector: sector.value, at: new Date().toISOString() });
      localStorage.setItem("adjudic_waitlist", JSON.stringify(list));
    }
    msg.style.color = "";
    msg.textContent = "Inscription enregistrée ! Votre sélection hebdomadaire MAPA est activée.";
    form.reset();
  });
})();
