// Jalon — application principale : Veille BOAMP live, Scoring Go/No-Go, Radar Acheteur,
// Génération de Mémoire Technique + DC1/DC2 (export Markdown / Word .doc / PDF A4) et Pipeline CRM.
(() => {
  const core = window.JalonCore;
  const api = window.JalonAPI;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  };

  let cloud = false;
  let profile = { ...core.DEFAULT_PROFILE, ...LS.get("jalon_profile", {}) };
  let tenders = [];
  let selectedId = null;
  let activeSubtab = "intel"; // intel | dossier
  let editRawMd = false;
  let buyerCache = {};
  let dossierCache = {};
  let pipeline = {}; // idweb -> { idweb, status, notes, tender, dossierMd, updatedAt }
  let radars = [];

  const STATUS_LABELS = {
    repere: "Repéré",
    redaction: "En rédaction",
    depose: "Déposé",
    gagne: "Gagné",
    perdu: "Perdu",
  };

  // Convertit le Markdown généré en HTML propre pour l'aperçu A4 et l'export Word/PDF.
  function mdToHtml(md) {
    const lines = String(md || "").split("\n");
    let html = "", inList = false, inTable = false;
    const inline = s => esc(s)
      .replace(/\[À COMPLÉTER[^\]]*\]/g, m => `<span class="todo-tag">${m}</span>`)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code class='mono'>$1</code>");

    const closeBlocks = () => {
      if (inList) { html += "</ul>"; inList = false; }
      if (inTable) { html += "</tbody></table>"; inTable = false; }
    };

    for (const raw of lines) {
      const l = raw.trimEnd();
      if (!l.trim()) { closeBlocks(); continue; }
      if (/^---+$/.test(l.trim())) { closeBlocks(); html += "<hr style='border:0;border-top:1px solid #d8dee9;margin:16px 0'>"; continue; }
      if (l.startsWith("# ")) { closeBlocks(); html += `<h1>${inline(l.slice(2))}</h1>`; continue; }
      if (l.startsWith("## ")) { closeBlocks(); html += `<h2>${inline(l.slice(3))}</h2>`; continue; }
      if (l.startsWith("### ")) { closeBlocks(); html += `<h3>${inline(l.slice(4))}</h3>`; continue; }
      if (l.startsWith("> ")) { closeBlocks(); html += `<blockquote>${inline(l.slice(2))}</blockquote>`; continue; }
      if (l.startsWith("|") && l.endsWith("|")) {
        const cells = l.slice(1, -1).split("|").map(c => c.trim());
        if (cells.every(c => /^[-:]+$/.test(c))) continue;
        if (!inTable) {
          closeBlocks();
          inTable = true;
          html += `<table><thead><tr>${cells.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`;
        } else {
          html += `<tr>${cells.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`;
        }
        continue;
      }
      if (/^(\s*[-*]|\s*\d+\.)\s+/.test(l)) {
        if (inTable) { html += "</tbody></table>"; inTable = false; }
        if (!inList) { html += "<ul>"; inList = true; }
        const item = l.replace(/^(\s*[-*]|\s*\d+\.)\s+/, "").replace(/^\[ \]\s*/, "☐ ").replace(/^\[x\]\s*/i, "☑ ");
        html += `<li>${inline(item)}</li>`;
        continue;
      }
      closeBlocks();
      html += `<p>${inline(l)}</p>`;
    }
    closeBlocks();
    return html;
  }

  // Navigation entre les 3 vues ---------------------------------------------
  function switchView(view) {
    ["feed", "pipeline", "profile"].forEach(v => {
      $("view-" + v).hidden = v !== view;
      $("tab-" + v).setAttribute("aria-selected", String(v === view));
    });
    if (view === "pipeline") renderPipeline();
    if (view === "profile") fillProfileForm();
  }
  $("tab-feed").onclick = () => switchView("feed");
  $("tab-pipeline").onclick = () => switchView("pipeline");
  $("tab-profile").onclick = () => switchView("profile");

  // Recherche BOAMP (serveur -> direct CORS BOAMP -> fallback local) ---------
  async function runSearch() {
    const q = $("q-input").value.trim();
    const dept = $("dept-input").value.trim();
    const marketType = $("type-input").value;
    const onlyMapa = $("mapa-only").checked;

    $("source-label").textContent = "Interrogation du BOAMP…";
    $("btn-search").disabled = true;
    let res;
    try {
      if (cloud || location.protocol.startsWith("http")) {
        try {
          const p = new URLSearchParams({ q, dept, type: marketType, mapa: onlyMapa ? "1" : "0", limit: "25" });
          res = await api.call("GET", "boamp/search?" + p.toString());
        } catch {
          res = await core.queryBoampDirect({ q, dept, marketType, onlyMapa, limit: 25 });
        }
      } else {
        res = await core.queryBoampDirect({ q, dept, marketType, onlyMapa, limit: 25 });
      }
    } catch {
      res = core.filterFallback({ q, dept, marketType, onlyMapa });
    } finally {
      $("btn-search").disabled = false;
    }

    tenders = (res.items || []).map(t => ({ ...t, eval: core.scoreTender(t, profile) }));
    sortTenders();
    $("source-label").textContent = res.source === "boamp-live"
      ? "Flux officiel BOAMP / DILA en direct"
      : "Catalogue BOAMP de démonstration (hors-ligne)";
    $("results-count").textContent = `${tenders.length} marché${tenders.length > 1 ? "s" : ""} affiché${tenders.length > 1 ? "s" : ""}`;

    if (tenders.length && (!selectedId || !tenders.some(t => t.idweb === selectedId))) {
      selectedId = tenders[0].idweb;
    }
    renderList();
    renderDetail();
  }

  function sortTenders() {
    const mode = $("sort-input").value;
    tenders.sort((a, b) => {
      if (mode === "deadline") return (a.daysLeft ?? 999) - (b.daysLeft ?? 999);
      if (mode === "recent") return String(b.publishedAt).localeCompare(String(a.publishedAt));
      return b.eval.score - a.eval.score;
    });
  }

  $("search-form").onsubmit = e => { e.preventDefault(); runSearch(); };
  $("sort-input").onchange = () => { sortTenders(); renderList(); };
  $("mapa-only").onchange = () => runSearch();

  document.querySelectorAll("#sector-presets .chip").forEach(btn => {
    btn.onclick = () => {
      $("q-input").value = btn.dataset.q || "";
      $("type-input").value = btn.dataset.type || "";
      runSearch();
    };
  });

  // Radars sauvegardés -------------------------------------------------------
  function renderRadars() {
    const wrap = $("saved-radars");
    if (!radars.length) { wrap.hidden = true; wrap.innerHTML = ""; return; }
    wrap.hidden = false;
    wrap.innerHTML = `<span style="font-size:.78rem;color:var(--ink-600);font-weight:600">Mes radars :</span>` +
      radars.map(r => `
        <span class="chip chip--radar" data-rid="${r.id}">
          <span data-apply-radar="${r.id}">${esc(r.name)}</span>
          <button type="button" class="chip-del" data-del-radar="${r.id}" aria-label="Supprimer le radar ${esc(r.name)}">×</button>
        </span>`).join("");
  }

  $("btn-save-radar").onclick = async () => {
    const q = $("q-input").value.trim();
    const dept = $("dept-input").value.trim();
    const marketType = $("type-input").value;
    const onlyMapa = $("mapa-only").checked;
    const autoName = [q ? q.split(/\s+/).slice(0, 2).join(" ") : "Tous marchés", dept && `(${dept})`, onlyMapa && "MAPA"].filter(Boolean).join(" ");
    const item = { id: Date.now(), name: autoName.slice(0, 50), query: q, dept, marketType, onlyMapa };
    if (cloud) {
      try {
        const saved = await api.call("POST", "radars", item);
        item.id = saved.id;
      } catch (e) { toast(e.message); return; }
    }
    radars.unshift(item);
    if (!cloud) LS.set("jalon_radars", radars);
    renderRadars();
    toast(`Radar « ${item.name} » sauvegardé`);
  };

  $("saved-radars").onclick = async e => {
    const delId = e.target.dataset.delRadar;
    if (delId) {
      radars = radars.filter(r => String(r.id) !== String(delId));
      if (cloud) await api.call("DELETE", "radars/" + delId).catch(() => {});
      else LS.set("jalon_radars", radars);
      renderRadars();
      return;
    }
    const applyId = e.target.dataset.applyRadar || e.target.closest("[data-rid]")?.dataset.rid;
    const r = radars.find(x => String(x.id) === String(applyId));
    if (r) {
      $("q-input").value = r.query || "";
      $("dept-input").value = r.dept || "";
      $("type-input").value = r.marketType || "";
      $("mapa-only").checked = !!r.onlyMapa;
      runSearch();
    }
  };

  // Liste des marchés --------------------------------------------------------
  function verdictClass(v) {
    return v === "GO" ? "verdict--go" : v === "ÉTUDIER" ? "verdict--mid" : "verdict--nogo";
  }

  function renderList() {
    const list = $("tender-list");
    if (!tenders.length) {
      list.innerHTML = `<div class="panel" style="color:var(--ink-600)">Aucun appel d'offres ouvert ne correspond à ces filtres. Élargissez vos mots-clés ou décochez le filtre département.</div>`;
      return;
    }
    list.innerHTML = tenders.map(t => {
      const tracked = pipeline[t.idweb];
      const dl = t.daysLeft != null
        ? `<span class="mono ${t.daysLeft <= 7 ? "urgent" : ""}">${t.daysLeft < 0 ? "Clos" : `J-${t.daysLeft}`}</span>`
        : "";
      return `
        <button type="button" class="t-card${t.idweb === selectedId ? " selected" : ""}" data-tid="${esc(t.idweb)}">
          <div class="t-card-top">
            <div class="t-card-tags">
              <span class="verdict ${verdictClass(t.eval.verdict)}">${t.eval.score}/100 · ${t.eval.verdict}</span>
              ${t.isMapa ? `<span class="tag tag--mapa">MAPA</span>` : ""}
              <span class="tag">${esc(t.marketType)}</span>
              ${tracked ? `<span class="tag" style="background:var(--go-bg);color:var(--go-fg)">Suivi · ${esc(STATUS_LABELS[tracked.status] || tracked.status)}</span>` : ""}
            </div>
            ${dl}
          </div>
          <h3>${esc(t.title)}</h3>
          <div class="t-card-sub">
            <span><strong>${esc(t.buyer)}</strong></span>
            ${t.departments.length ? `<span>Dépt ${esc(t.departments.join(", "))}</span>` : ""}
            ${t.estimatedAmount ? `<span class="mono">${esc(core.fmtEur(t.estimatedAmount))}</span>` : ""}
          </div>
          ${t.eval.reasons[0] ? `<div class="t-card-reason">✓ ${esc(t.eval.reasons[0])}</div>` : ""}
        </button>`;
    }).join("");
  }

  $("tender-list").onclick = e => {
    const card = e.target.closest("[data-tid]");
    if (!card) return;
    selectedId = card.dataset.tid;
    activeSubtab = "intel";
    editRawMd = false;
    renderList();
    renderDetail();
  };

  // Intelligence acheteur & détail d'un marché ------------------------------
  async function loadBuyerIntel(buyerName) {
    if (!buyerName) return null;
    if (buyerCache[buyerName]) return buyerCache[buyerName];
    let data;
    try {
      data = await api.call("GET", "boamp/buyer?name=" + encodeURIComponent(buyerName));
    } catch {
      try { data = await core.queryBuyerDirect(buyerName); }
      catch { data = { source: "fallback", ...core.summarizeAwards(core.FALLBACK_AWARDS) }; }
    }
    buyerCache[buyerName] = data;
    return data;
  }

  async function ensureDossier(tender, forceRegen = false) {
    if (!forceRegen && pipeline[tender.idweb]?.dossierMd) {
      dossierCache[tender.idweb] = pipeline[tender.idweb].dossierMd;
      return dossierCache[tender.idweb];
    }
    if (!forceRegen && dossierCache[tender.idweb]) return dossierCache[tender.idweb];

    const intel = await loadBuyerIntel(tender.buyer);
    if (cloud) {
      try {
        const res = await api.call("POST", "dossier/generate", { tender, buyerIntel: intel });
        dossierCache[tender.idweb] = res.markdown;
        return res.markdown;
      } catch (e) {
        toast(e.message);
        if (e.status === 402) { setTimeout(() => (location.href = "account.html"), 1400); }
      }
    }
    const md = core.buildDossier(tender, profile, intel);
    dossierCache[tender.idweb] = md;
    return md;
  }

  function renderDetail() {
    const box = $("tender-detail");
    const t = tenders.find(x => x.idweb === selectedId) || pipeline[selectedId]?.tender;
    if (!t) {
      box.innerHTML = `<p style="color:var(--ink-600);margin:0">Sélectionnez un appel d'offres dans la liste.</p>`;
      return;
    }
    const ev = t.eval || core.scoreTender(t, profile);
    const tracked = pipeline[t.idweb];

    box.innerHTML = `
      <div class="detail-head">
        <div class="detail-top-grid">
          <div style="min-width:0">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <span class="verdict ${verdictClass(ev.verdict)}">${ev.verdict}</span>
              ${t.isMapa ? `<span class="tag tag--mapa">MAPA / Cible PME</span>` : `<span class="tag">${esc(t.familleLabel)}</span>`}
              <span class="mono" style="font-size:.76rem;color:var(--ink-600)">BOAMP ${esc(t.idweb)}</span>
            </div>
            <h2>${esc(t.title)}</h2>
            <div style="font-size:.88rem;color:var(--ink-600)">
              <strong>${esc(t.buyer)}</strong>${t.buyerCity ? ` · ${esc(t.buyerCity)}` : ""}${t.buyerSiret ? ` · <span class="mono">SIRET ${esc(t.buyerSiret)}</span>` : ""}
            </div>
          </div>
          <div class="detail-ring" title="Score Go / No-Go sur 100">
            <svg viewBox="0 0 54 54"><circle class="r-bg" cx="27" cy="27" r="22"/><circle class="r-fg ${ev.verdict === "ÉTUDIER" ? "r-fg--mid" : ev.verdict === "NO-GO" ? "r-fg--nogo" : ""}" cx="27" cy="27" r="22" stroke-dasharray="138.2" stroke-dashoffset="${(138.2 * (1 - ev.score / 100)).toFixed(1)}"/></svg>
            <span class="r-val">${ev.score}</span>
          </div>
        </div>
        <div class="detail-actions">
          <button type="button" class="btn btn--primary btn--sm" id="btn-gen-dossier">Générer Mémoire Technique + DC1/DC2</button>
          <button type="button" class="btn btn--ghost btn--sm" id="btn-track">${tracked ? `✓ Dans le pipeline (${STATUS_LABELS[tracked.status]})` : "+ Suivre dans mon pipeline"}</button>
          <a href="${esc(t.dceUrl)}" target="_blank" rel="noopener" class="btn btn--ghost btn--sm" id="btn-open-dce">Profil acheteur / DCE ↗</a>
        </div>
      </div>

      <div class="subtabs" role="tablist">
        <button type="button" class="subtab${activeSubtab === "intel" ? " active" : ""}" id="dtab-intel">1. Diagnostic &amp; Radar Acheteur</button>
        <button type="button" class="subtab${activeSubtab === "dossier" ? " active" : ""}" id="dtab-dossier">2. Mémoire Technique &amp; DC1/DC2</button>
      </div>

      <div id="panel-intel" ${activeSubtab === "intel" ? "" : "hidden"}>
        <div class="meta-grid">
          <div class="meta-box"><span>Budget estimé</span><strong class="mono">${esc(core.fmtEur(t.estimatedAmount))}</strong></div>
          <div class="meta-box"><span>Date limite</span><strong>${esc(core.fmtDate(t.deadline))}${t.daysLeft != null ? ` (J-${t.daysLeft})` : ""}</strong></div>
          <div class="meta-box"><span>Durée / Procédure</span><strong>${t.durationMonths ? `${t.durationMonths} mois · ` : ""}${esc(t.procedure)}</strong></div>
          <div class="meta-box"><span>Département(s)</span><strong class="mono">${esc(t.departments.join(", ") || "National")}</strong></div>
          <div class="meta-box"><span>Code CPV</span><strong class="mono">${esc(t.cpv || "Non précisé")}</strong></div>
          <div class="meta-box"><span>Contact acheteur</span><strong>${esc(t.buyerEmail || t.buyerPhone || "Via profil acheteur")}</strong></div>
        </div>

        <h3 style="font-size:.96rem;margin:0 0 8px">Pondération des critères d'attribution${t.criteria[0]?.estimated ? " (barème type estimé — vérifier le RC)" : " extraite de l'avis"}</h3>
        <div class="crit-bars">
          ${t.criteria.map(c => `
            <div>
              <div class="crit-row"><span>${esc(c.label)}</span><span class="mono">${c.weight} %</span></div>
              <div class="bar-track"><div class="bar-fill ${c.kind === "rse" ? "bar-fill--rse" : c.kind === "price" ? "bar-fill--price" : ""}" style="width:${Math.min(100, c.weight)}%"></div></div>
            </div>`).join("")}
        </div>

        <div class="diag-grid">
          <div class="diag-box diag-box--pros">
            <h4>Forces pour votre PME</h4>
            <ul>${(ev.reasons.length ? ev.reasons : ["Marché ouvert à la concurrence PME"]).map(r => `<li>${esc(r)}</li>`).join("")}</ul>
          </div>
          <div class="diag-box diag-box--cons">
            <h4>Points de vigilance</h4>
            <ul>${(ev.risks.length ? ev.risks : ["Aucun drapeau rouge détecté sur l'avis"]).map(r => `<li>${esc(r)}</li>`).join("")}</ul>
          </div>
        </div>

        ${t.description && t.description !== t.title ? `
          <div style="font-size:.88rem;color:var(--ink-800);margin-top:12px">
            <strong>Objet détaillé :</strong> ${esc(t.description.slice(0, 700))}${t.description.length > 700 ? "…" : ""}
          </div>` : ""}

        ${t.lots?.length ? `
          <div style="margin-top:12px;font-size:.85rem">
            <strong>Allotissement (${t.lots.length} lots) :</strong>
            <div class="chips" style="margin-top:6px">${t.lots.slice(0, 8).map(l => `<span class="tag">Lot ${esc(l.number)} · ${esc(l.title.slice(0, 55))}</span>`).join("")}</div>
          </div>` : ""}

        <div class="intel-card" id="buyer-intel-box">
          <h4>Radar Acheteur — Qui remporte les marchés de « ${esc(t.buyer)} » ?</h4>
          <div style="font-size:.84rem;color:var(--ink-600)">Analyse des avis d'attribution BOAMP en cours…</div>
        </div>
      </div>

      <div id="panel-dossier" ${activeSubtab === "dossier" ? "" : "hidden"}>
        <div class="dossier-toolbar">
          <button type="button" class="btn btn--ghost btn--sm" id="btn-toggle-edit">${editRawMd ? "Voir l'aperçu mis en page" : "Modifier le texte"}</button>
          <button type="button" class="btn btn--ghost btn--sm" id="btn-regen">Régénérer</button>
          <button type="button" class="btn btn--ghost btn--sm" id="btn-copy-md">Copier Markdown</button>
          <button type="button" class="btn btn--ghost btn--sm" id="btn-export-doc">Télécharger Word (.doc)</button>
          <button type="button" class="btn btn--primary btn--sm" id="btn-print-dossier">Exporter PDF A4</button>
          <span class="todo-pill" id="todo-count"></span>
        </div>
        <div id="dossier-body"><p style="color:var(--ink-600)">Génération du dossier en cours…</p></div>
      </div>
    `;

    // Wire detail buttons
    $("dtab-intel").onclick = () => { activeSubtab = "intel"; renderDetail(); };
    $("dtab-dossier").onclick = () => openDossierTab(t, false);
    $("btn-gen-dossier").onclick = () => openDossierTab(t, false);
    $("btn-track").onclick = () => saveToPipeline(t, tracked?.status || "repere");

    if (activeSubtab === "intel") {
      loadBuyerIntel(t.buyer).then(intel => {
        const el = $("buyer-intel-box");
        if (!el || selectedId !== t.idweb) return;
        if (!intel || !intel.totalAwards) {
          el.innerHTML = `<h4>Radar Acheteur — ${esc(t.buyer)}</h4><p style="font-size:.84rem;color:var(--ink-600);margin:0">Aucun avis d'attribution récent verrouillé au BOAMP pour cet intitulé exact : bon signal d'ouverture aux nouveaux entrants.</p>`;
          return;
        }
        el.innerHTML = `
          <h4>Radar Acheteur — ${intel.totalAwards} attribution(s) BOAMP identifiée(s) chez ${esc(t.buyer)}</h4>
          <div style="font-size:.83rem;color:var(--ink-600)">
            ${intel.averageAmount ? `Montant moyen attribué observé : <strong class="mono">${esc(core.fmtEur(intel.averageAmount))}</strong>` : "Titulaires récemment retenus par cet acheteur :"}
          </div>
          ${intel.topWinners.length ? `<div class="winner-list">${intel.topWinners.map(w => `<span class="tag">${esc(w.name)} (${w.count}×)</span>`).join("")}</div>` : ""}
          <div class="award-rows">
            ${intel.recentAwards.slice(0, 3).map(a => `
              <div class="award-row">
                <span>${esc(a.title.slice(0, 75))}${a.winners.length ? ` — <strong>${esc(a.winners[0])}</strong>` : ""}</span>
                <span class="mono">${a.amount ? esc(core.fmtEur(a.amount)) : esc(a.date)}</span>
              </div>`).join("")}
          </div>`;
      });
    } else {
      populateDossierBody(t, false);
    }
  }

  async function openDossierTab(t, forceRegen) {
    activeSubtab = "dossier";
    renderDetail();
    await populateDossierBody(t, forceRegen);
  }

  async function populateDossierBody(t, forceRegen) {
    const bodyEl = $("dossier-body");
    if (!bodyEl) return;
    bodyEl.innerHTML = `<p style="color:var(--ink-600)">Structuration du mémoire technique sur les critères de « ${esc(t.buyer)} »…</p>`;
    const md = await ensureDossier(t, forceRegen);
    if (selectedId !== t.idweb || !$("dossier-body")) return;

    const updateTodoPill = txt => {
      const n = (txt.match(/\[À COMPLÉTER/g) || []).length;
      const pill = $("todo-count");
      if (!pill) return;
      pill.textContent = n ? `${n} champ${n > 1 ? "s" : ""} à compléter` : "Prêt pour relecture";
      pill.classList.toggle("done", n === 0);
    };
    const renderCurrent = () => {
      const currentMd = dossierCache[t.idweb] || md;
      updateTodoPill(currentMd);
      if (editRawMd) {
        $("dossier-body").innerHTML = `<textarea class="dossier-textarea" id="dossier-editor" aria-label="Éditeur Markdown du mémoire technique"></textarea>`;
        const ta = $("dossier-editor");
        ta.value = currentMd;
        ta.oninput = () => {
          dossierCache[t.idweb] = ta.value;
          updateTodoPill(ta.value);
          if (pipeline[t.idweb]) { pipeline[t.idweb].dossierMd = ta.value; persistPipelineItem(pipeline[t.idweb], true); }
        };
      } else {
        $("dossier-body").innerHTML = `<div class="dossier-paper" id="dossier-preview">${mdToHtml(currentMd)}</div>`;
      }
    };
    renderCurrent();

    $("btn-toggle-edit").onclick = () => {
      editRawMd = !editRawMd;
      $("btn-toggle-edit").textContent = editRawMd ? "Voir l'aperçu mis en page" : "Modifier le texte";
      renderCurrent();
    };
    $("btn-regen").onclick = () => populateDossierBody(t, true);
    $("btn-copy-md").onclick = async () => {
      const text = dossierCache[t.idweb] || md;
      await navigator.clipboard?.writeText(text).catch(() => {});
      toast("Mémoire technique & DC1/DC2 copiés dans le presse-papiers");
    };
    $("btn-export-doc").onclick = () => {
      const htmlDoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Memoire-${esc(t.idweb)}</title>
        <style>body{font-family:Calibri,Arial,sans-serif;line-height:1.5;color:#111;max-width:760px;margin:24px auto}h1{font-size:18pt;border-bottom:2px solid #1554c0}h2{font-size:14pt;color:#1554c0;margin-top:18pt}h3{font-size:12pt}table{width:100%;border-collapse:collapse;margin:10pt 0}th,td{border:1px solid #bbb;padding:6pt;text-align:left}th{background:#f1f5f9}blockquote{border-left:3pt solid #1554c0;padding-left:10pt;color:#334155}</style>
        </head><body>${mdToHtml(dossierCache[t.idweb] || md)}</body></html>`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([htmlDoc], { type: "application/msword;charset=utf-8" }));
      a.download = `Memoire-Technique-${t.idweb}.doc`;
      a.click();
      saveToPipeline(t, pipeline[t.idweb]?.status || "redaction", true);
      toast("Dossier Word (.doc) téléchargé");
    };
    $("btn-print-dossier").onclick = () => {
      if (editRawMd) { editRawMd = false; renderCurrent(); }
      saveToPipeline(t, pipeline[t.idweb]?.status || "redaction", true);
      const prev = document.title;
      document.title = `Memoire-Technique-${t.idweb}`;
      window.print();
      document.title = prev;
    };
  }

  // Pipeline CRM -------------------------------------------------------------
  function updatePipeBadge() {
    $("pipe-count").textContent = String(Object.keys(pipeline).length);
  }

  async function persistPipelineItem(item, silent = false) {
    pipeline[item.idweb] = item;
    updatePipeBadge();
    if (!cloud) {
      LS.set("jalon_pipeline", pipeline);
      if (!silent) toast("Dossier enregistré dans votre pipeline");
      return;
    }
    try {
      await api.call("PUT", "pipeline/" + encodeURIComponent(item.idweb), {
        status: item.status,
        notes: item.notes,
        tender: item.tender,
        dossierMd: item.dossierMd || "",
      });
      if (!silent) toast("Dossier synchronisé dans votre pipeline");
    } catch (e) {
      if (!silent) toast("Erreur sauvegarde : " + e.message);
    }
  }

  function saveToPipeline(tender, status = "repere", silent = false) {
    const existing = pipeline[tender.idweb];
    const item = {
      idweb: tender.idweb,
      status: existing?.status && silent ? existing.status : status,
      notes: existing?.notes || "",
      tender,
      dossierMd: dossierCache[tender.idweb] || existing?.dossierMd || "",
      updatedAt: Date.now(),
    };
    persistPipelineItem(item, silent);
    renderList();
    if ($("btn-track")) $("btn-track").textContent = `✓ Dans le pipeline (${STATUS_LABELS[item.status]})`;
  }

  function renderPipeline() {
    const items = Object.values(pipeline).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const active = items.filter(i => ["repere", "redaction", "depose"].includes(i.status));
    const totalVol = active.reduce((s, i) => s + (+i.tender?.estimatedAmount || 0), 0);
    const urgent = active.filter(i => i.tender?.daysLeft != null && i.tender.daysLeft >= 0 && i.tender.daysLeft <= 7).length;
    const wonVol = items.filter(i => i.status === "gagne").reduce((s, i) => s + (+i.tender?.estimatedAmount || 0), 0);

    $("pipe-kpis").innerHTML = `
      <div class="kpi-card"><span>Candidatures suivies</span><strong>${items.length}</strong></div>
      <div class="kpi-card"><span>Volume actif ciblé</span><strong class="mono">${esc(totalVol ? core.fmtEur(totalVol) : "0 € HT")}</strong></div>
      <div class="kpi-card"><span>Échéances &lt; 7 jours</span><strong style="color:${urgent ? "var(--nogo-fg)" : "inherit"}">${urgent}</strong></div>
      <div class="kpi-card"><span>Marchés gagnés</span><strong class="mono" style="color:var(--go-fg)">${esc(wonVol ? core.fmtEur(wonVol) : String(items.filter(i => i.status === "gagne").length))}</strong></div>
    `;

    const listEl = $("pipe-list");
    if (!items.length) {
      listEl.innerHTML = `<div class="panel" style="color:var(--ink-600)">Aucun marché dans votre pipeline. Depuis l'onglet <strong>Opportunités BOAMP</strong>, cliquez sur « + Suivre dans mon pipeline » ou générez un mémoire technique.</div>`;
      return;
    }

    listEl.innerHTML = items.map(item => {
      const t = item.tender || {};
      return `
        <div class="pipe-item" data-pid="${esc(item.idweb)}">
          <div>
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px;flex-wrap:wrap">
              <span class="mono" style="font-size:.78rem;color:var(--ink-600)">BOAMP ${esc(item.idweb)}</span>
              ${t.daysLeft != null ? `<span class="tag mono">${t.daysLeft < 0 ? "Clos" : `J-${t.daysLeft}`}</span>` : ""}
              ${t.estimatedAmount ? `<span class="tag mono">${esc(core.fmtEur(t.estimatedAmount))}</span>` : ""}
            </div>
            <strong style="display:block;margin-bottom:3px">${esc(t.title || item.idweb)}</strong>
            <span style="font-size:.84rem;color:var(--ink-600)">${esc(t.buyer || "")}</span>
          </div>
          <div style="display:grid;gap:6px">
            <select class="input" data-pipe-status="${esc(item.idweb)}" aria-label="Statut candidature">
              ${Object.entries(STATUS_LABELS).map(([k, lbl]) => `<option value="${k}"${item.status === k ? " selected" : ""}>${lbl}</option>`).join("")}
            </select>
            <input class="input" data-pipe-notes="${esc(item.idweb)}" value="${esc(item.notes || "")}" placeholder="Note interne (lot visé, co-traitant, tarif…)" aria-label="Notes internes">
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn--primary btn--sm" data-pipe-open="${esc(item.idweb)}">Mémoire &amp; Détail</button>
            <button type="button" class="btn btn--ghost btn--sm" data-pipe-del="${esc(item.idweb)}">Retirer</button>
          </div>
        </div>`;
    }).join("");
  }

  $("pipe-list").onchange = e => {
    const sid = e.target.dataset.pipeStatus;
    if (sid && pipeline[sid]) {
      pipeline[sid].status = e.target.value;
      pipeline[sid].updatedAt = Date.now();
      persistPipelineItem(pipeline[sid], false);
      renderPipeline();
      return;
    }
    const nid = e.target.dataset.pipeNotes;
    if (nid && pipeline[nid]) {
      pipeline[nid].notes = e.target.value;
      persistPipelineItem(pipeline[nid], true);
    }
  };

  $("pipe-list").onclick = async e => {
    const openId = e.target.dataset.pipeOpen;
    if (openId && pipeline[openId]) {
      const t = pipeline[openId].tender;
      if (t && !tenders.some(x => x.idweb === openId)) {
        tenders.unshift({ ...t, eval: core.scoreTender(t, profile) });
      }
      selectedId = openId;
      activeSubtab = "dossier";
      switchView("feed");
      renderList();
      renderDetail();
      return;
    }
    const delId = e.target.dataset.pipeDel;
    if (delId && pipeline[delId]) {
      delete pipeline[delId];
      updatePipeBadge();
      if (cloud) await api.call("DELETE", "pipeline/" + encodeURIComponent(delId)).catch(() => {});
      else LS.set("jalon_pipeline", pipeline);
      renderPipeline();
      renderList();
      toast("Candidature retirée du pipeline");
    }
  };

  $("btn-export-csv").onclick = () => {
    const rows = [["Ref_BOAMP", "Statut", "Acheteur", "Objet", "Montant_Estime_HT", "Date_Limite", "Notes"]];
    for (const i of Object.values(pipeline)) {
      const t = i.tender || {};
      rows.push([i.idweb, STATUS_LABELS[i.status] || i.status, t.buyer || "", t.title || "", t.estimatedAmount || "", (t.deadline || "").slice(0, 10), i.notes || ""]);
    }
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `jalon-pipeline-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  // Profil PME (ADN Candidat) ------------------------------------------------
  function fillProfileForm() {
    $("pf-name").value = profile.companyName || "";
    $("pf-siret").value = profile.siret || "";
    $("pf-city").value = profile.city || "";
    $("pf-turnover").value = profile.turnover ?? "";
    $("pf-headcount").value = profile.headcount ?? "";
    $("pf-depts").value = profile.departments || "";
    $("pf-keywords").value = profile.keywords || "";
    $("pf-certs").value = (profile.certifications || []).join(", ");
    $("pf-strengths").value = profile.strengths || "";
    const refs = profile.references || [];
    for (let i = 0; i < 3; i++) {
      $(`ref-${i}-client`).value = refs[i]?.client || "";
      $(`ref-${i}-title`).value = refs[i]?.title || "";
      $(`ref-${i}-amount`).value = refs[i]?.amount || "";
      $(`ref-${i}-year`).value = refs[i]?.year || "";
    }
  }

  $("btn-save-profile").onclick = async () => {
    const refs = [];
    for (let i = 0; i < 3; i++) {
      const client = $(`ref-${i}-client`).value.trim();
      const title = $(`ref-${i}-title`).value.trim();
      const amount = $(`ref-${i}-amount`).value.trim();
      const year = $(`ref-${i}-year`).value.trim();
      if (client || title) refs.push({ client, title, amount, year });
    }
    profile = {
      ...profile,
      companyName: $("pf-name").value.trim() || "Mon Entreprise",
      siret: $("pf-siret").value.trim(),
      city: $("pf-city").value.trim(),
      turnover: +$("pf-turnover").value || 0,
      headcount: +$("pf-headcount").value || 1,
      departments: $("pf-depts").value.trim(),
      keywords: $("pf-keywords").value.trim(),
      certifications: $("pf-certs").value.split(",").map(s => s.trim()).filter(Boolean),
      strengths: $("pf-strengths").value.trim(),
      references: refs,
    };
    dossierCache = {}; // régénérer les mémoires avec le nouvel ADN
    if (cloud) {
      try { await api.call("PUT", "profile", { profile }); }
      catch (e) { toast(e.message); return; }
    } else {
      LS.set("jalon_profile", profile);
    }
    tenders = tenders.map(t => ({ ...t, eval: core.scoreTender(t, profile) }));
    sortTenders();
    renderList();
    renderDetail();
    toast("Profil PME enregistré · Scores Go/No-Go recalculés !");
    switchView("feed");
  };

  let toastTimer;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // Initialisation & synchronisation local -> cloud à la connexion -----------
  (async () => {
    const me = await api.session();
    const localPipe = LS.get("jalon_pipeline", {});
    const localRadars = LS.get("jalon_radars", []);

    if (me !== "offline" && me !== "anonymous") {
      cloud = true;
      $("guest-banner").hidden = true;
      $("account-link").textContent = me.hasAccess ? "Mon compte" : "Essai terminé";
      if (me.profile && Object.keys(me.profile).length) {
        profile = { ...core.DEFAULT_PROFILE, ...me.profile };
      } else if (localStorage.getItem("jalon_profile")) {
        await api.call("PUT", "profile", { profile }).catch(() => {});
      }

      const remotePipe = await api.call("GET", "pipeline").catch(() => []);
      remotePipe.forEach(p => (pipeline[p.idweb] = p));
      for (const [idweb, lp] of Object.entries(localPipe)) {
        if (!pipeline[idweb]) {
          pipeline[idweb] = lp;
          await api.call("PUT", "pipeline/" + encodeURIComponent(idweb), lp).catch(() => {});
        }
      }
      localStorage.removeItem("jalon_pipeline");

      radars = await api.call("GET", "radars").catch(() => []);
      if (!radars.length && localRadars.length) {
        for (const lr of localRadars) {
          const saved = await api.call("POST", "radars", lr).catch(() => null);
          if (saved) radars.push({ ...lr, id: saved.id });
        }
        localStorage.removeItem("jalon_radars");
      }
    } else {
      pipeline = localPipe;
      radars = localRadars;
      $("guest-banner").hidden = me !== "anonymous";
      $("account-link").textContent = me === "anonymous" ? "Connexion" : "Mode démo";
      if (me === "anonymous") $("account-link").href = "account.html?next=app.html";
    }

    const urlQ = new URLSearchParams(location.search).get("q");
    if (urlQ) $("q-input").value = urlQ;
    updatePipeBadge();
    renderRadars();
    await runSearch();
  })();
})();
