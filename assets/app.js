// Devizo — éditeur de devis (100 % navigateur, données stockées en localStorage).
(() => {
  const CATALOG = window.DEVIZO_CATALOG;
  const { parseQuote, normalize } = window.DevizoParser;
  const $ = id => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  };

  const eur = n => (Math.round(n * 100) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const pct = n => n.toLocaleString("fr-FR") + " %";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = d => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  const uid = () => Math.random().toString(36).slice(2, 9);
  const UNITS = ["u", "m²", "ml", "h", "forfait", "jour", "lot"];
  const VATS = [20, 10, 5.5, 0];

  // State ------------------------------------------------------------------
  // cloud = connecté au serveur (comptes + IA) ; sinon mode démo, tout en localStorage.
  let cloud = false, quotesCache = {}, profileTimer;
  let company = LS.get("devizo_company", {});
  let prices = LS.get("devizo_prices", {});
  let state;

  function persistProfile() {
    if (!cloud) { LS.set("devizo_company", company); LS.set("devizo_prices", prices); return; }
    clearTimeout(profileTimer);
    profileTimer = setTimeout(() => window.DevizoAPI.call("PUT", "profile", { profile: { company, prices } })
      .catch(() => toast("Échec de la sauvegarde du profil")), 600);
  }

  function nextNumber() {
    const year = new Date().getFullYear();
    const max = Object.keys(quotesCache).filter(n => n.startsWith(`D-${year}-`)).reduce((m, n) => Math.max(m, +n.split("-")[2] || 0), 0);
    return `D-${year}-${String(max + 1).padStart(4, "0")}`;
  }

  function freshState() {
    const number = nextNumber();
    return {
      number, date: new Date().toISOString(), lines: [], siteType: "10",
      client: { name: "", email: "", address: "" }, object: "", validity: 30, deposit: 30, start: "", duration: "",
    };
  }

  const defaultVat = () => parseFloat(state.siteType);
  const priceFor = item => (prices[item.id] ?? item.price);

  function addLine(l) {
    state.lines.push({ id: uid(), vat: defaultVat(), ...l });
  }

  // Totals -----------------------------------------------------------------
  function totals() {
    const byVat = {};
    let ht = 0;
    for (const l of state.lines) {
      const t = (+l.qty || 0) * (+l.price || 0);
      ht += t;
      byVat[l.vat] = (byVat[l.vat] || 0) + t;
    }
    const vatLines = Object.entries(byVat).filter(([r]) => +r > 0).map(([r, base]) => ({ rate: +r, base, amount: base * r / 100 }));
    const vat = vatLines.reduce((s, v) => s + v.amount, 0);
    const ttc = ht + vat;
    return { ht, vatLines, vat, ttc, deposit: ttc * (+state.deposit || 0) / 100 };
  }

  // Lines editor -------------------------------------------------------------
  function renderLines() {
    const body = $("lines-body");
    $("lines-empty").style.display = state.lines.length ? "none" : "";
    $("lines-table").style.display = state.lines.length ? "" : "none";
    body.innerHTML = state.lines.map(l => `
      <tr class="line${l.todo && !(+l.price) ? " todo" : ""}" data-id="${l.id}">
        <td class="c-label"><input data-f="label" value="${esc(l.label)}" aria-label="Désignation"></td>
        <td class="c-qty"><input class="num" data-f="qty" type="number" min="0" step="any" value="${l.qty}" aria-label="Quantité"></td>
        <td class="c-unit"><select data-f="unit" aria-label="Unité">${UNITS.map(u => `<option${u === l.unit ? " selected" : ""}>${u}</option>`).join("")}</select></td>
        <td class="c-price"><input class="num" data-f="price" type="number" min="0" step="any" value="${l.price}" aria-label="Prix unitaire HT"></td>
        <td class="c-vat"><select data-f="vat" aria-label="TVA">${VATS.map(v => `<option value="${v}"${v === +l.vat ? " selected" : ""}>${pct(v)}</option>`).join("")}</select></td>
        <td class="c-total">${eur((+l.qty || 0) * (+l.price || 0))}</td>
        <td class="c-del"><button class="del-btn" type="button" data-del aria-label="Supprimer la ligne">×</button></td>
      </tr>`).join("");
  }

  $("lines-body").addEventListener("input", e => {
    const tr = e.target.closest("tr"); const f = e.target.dataset.f;
    if (!tr || !f) return;
    const line = state.lines.find(l => l.id === tr.dataset.id);
    line[f] = ["qty", "price", "vat"].includes(f) ? parseFloat(e.target.value) || 0 : e.target.value;
    if (f === "price") {
      tr.classList.toggle("todo", !!line.todo && !line.price);
      if (line.catalogId) { prices[line.catalogId] = line.price; persistProfile(); }
    }
    tr.querySelector(".c-total").textContent = eur((+line.qty || 0) * (+line.price || 0));
    renderPreview();
  });
  $("lines-body").addEventListener("click", e => {
    if (!e.target.closest("[data-del]")) return;
    const id = e.target.closest("tr").dataset.id;
    state.lines = state.lines.filter(l => l.id !== id);
    renderLines(); renderPreview();
  });

  // Dictation -> lines ---------------------------------------------------------
  $("btn-generate").addEventListener("click", async () => {
    const text = $("dictation").value.trim();
    if (!text) { toast("Décrivez d'abord le chantier."); $("dictation").focus(); return; }
    let parsed;
    if (cloud) {
      const btn = $("btn-generate"); btn.disabled = true; btn.textContent = "Analyse en cours…";
      try { parsed = (await window.DevizoAPI.call("POST", "parse", { text })).lines; }
      catch (e) {
        toast(e.message);
        if (e.status === 402) setTimeout(() => (location.href = "account.html"), 1500);
        return;
      } finally { btn.disabled = false; btn.textContent = "Générer les lignes"; }
    } else {
      parsed = parseQuote(text, CATALOG).map(p => {
        const item = p.catalogId && CATALOG.find(c => c.id === p.catalogId);
        return { ...p, price: item ? priceFor(item) : 0 };
      });
    }
    if ($("replace-lines").checked) state.lines = [];
    parsed.forEach(p => addLine(p));
    if (!state.object) { state.object = guessObject(parsed); $("q-object").value = state.object; }
    renderLines(); renderPreview();
    const todo = parsed.filter(p => p.todo).length;
    toast(`${parsed.length} ligne${parsed.length > 1 ? "s" : ""} ajoutée${parsed.length > 1 ? "s" : ""}` + (todo ? ` · ${todo} à chiffrer` : ""));
  });

  function guessObject(parsed) {
    const trades = [...new Set(parsed.map(p => CATALOG.find(c => c.id === p.catalogId)?.trade).filter(t => t && t !== "Divers"))];
    return trades.length ? "Travaux : " + trades.slice(0, 3).join(", ").toLowerCase() : "";
  }

  document.querySelectorAll("#examples .chip").forEach(chip => chip.addEventListener("click", () => {
    $("dictation").value = chip.dataset.ex; $("dictation").focus();
  }));

  // Voice (Web Speech API) -----------------------------------------------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    const mic = $("mic-btn"); mic.hidden = false;
    const rec = new SR(); rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true;
    let listening = false, base = "";
    rec.onresult = e => {
      let finalT = "", interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        (e.results[i].isFinal ? (finalT += e.results[i][0].transcript) : (interim += e.results[i][0].transcript));
      }
      if (finalT) base = (base + " " + finalT).trim();
      $("dictation").value = (base + " " + interim).trim();
    };
    rec.onend = () => { listening = false; mic.classList.remove("listening"); mic.setAttribute("aria-label", "Dicter"); };
    rec.onerror = e => { if (e.error === "not-allowed") toast("Autorisez le micro pour utiliser la dictée."); };
    mic.addEventListener("click", () => {
      if (listening) { rec.stop(); return; }
      base = $("dictation").value.trim();
      try { rec.start(); listening = true; mic.classList.add("listening"); mic.setAttribute("aria-label", "Arrêter la dictée"); toast("Je vous écoute…"); }
      catch { /* déjà démarré */ }
    });
  }

  // Catalog search -------------------------------------------------------------
  const search = $("catalog-search"), suggest = $("suggest");
  let results = [], active = -1;
  function showSuggest() {
    const q = normalize(search.value);
    results = q ? CATALOG.filter(c => normalize(c.label + " " + c.trade + " " + c.kw.join(" ")).includes(q)).slice(0, 8) : [];
    active = -1;
    suggest.innerHTML = results.map((c, i) => `<button type="button" role="option" data-i="${i}">${esc(c.label)}<small>${eur(priceFor(c))} / ${c.unit}</small></button>`).join("")
      || (q ? `<button type="button" data-free>Créer « ${esc(search.value)} » en ligne libre</button>` : "");
    suggest.classList.toggle("open", !!q);
  }
  function pick(i) {
    const c = results[i];
    addLine({ catalogId: c.id, label: c.label, qty: 1, unit: c.unit, price: priceFor(c), todo: false });
    search.value = ""; suggest.classList.remove("open"); renderLines(); renderPreview();
  }
  search.addEventListener("input", showSuggest);
  search.addEventListener("keydown", e => {
    const btns = [...suggest.querySelectorAll("button")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); active = (active + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length;
      btns.forEach((b, i) => b.classList.toggle("active", i === active));
    } else if (e.key === "Enter") { e.preventDefault(); (btns[active] || btns[0])?.click(); }
    else if (e.key === "Escape") suggest.classList.remove("open");
  });
  suggest.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.free !== undefined) { freeLine(search.value); search.value = ""; suggest.classList.remove("open"); }
    else pick(+b.dataset.i);
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) suggest.classList.remove("open"); });

  function freeLine(label = "") {
    addLine({ catalogId: null, label, qty: 1, unit: "u", price: 0, todo: true });
    renderLines(); renderPreview();
    const inputs = $("lines-body").querySelectorAll('input[data-f="label"]');
    inputs[inputs.length - 1]?.focus();
  }
  $("btn-free-line").addEventListener("click", () => freeLine());

  // Site type (TVA) ------------------------------------------------------------
  $("site-type").addEventListener("change", e => {
    state.siteType = e.target.value;
    state.lines.forEach(l => (l.vat = defaultVat()));
    renderLines(); renderPreview();
  });

  // Client / quote fields -------------------------------------------------------
  document.querySelectorAll("[data-bind]").forEach(el => el.addEventListener("input", () => {
    const path = el.dataset.bind.split(".");
    if (path.length === 2) state[path[0]][path[1]] = el.value; else state[path[0]] = el.value;
    renderPreview();
  }));
  function fillForm() {
    document.querySelectorAll("[data-bind]").forEach(el => {
      const path = el.dataset.bind.split(".");
      el.value = path.length === 2 ? state[path[0]][path[1]] : state[path[0]];
    });
    $("site-type").value = state.siteType;
  }

  // Company profile -------------------------------------------------------------
  document.querySelectorAll("[data-co]").forEach(el => el.addEventListener("input", () => {
    company[el.dataset.co] = el.value; persistProfile(); updateProfileStatus(); renderPreview();
  }));
  const fillCompany = () => document.querySelectorAll("[data-co]").forEach(el => { if (company[el.dataset.co]) el.value = company[el.dataset.co]; });
  function updateProfileStatus() {
    const ok = company.name && company.siret && company.address;
    const s = $("profile-status");
    s.textContent = ok ? "Complet" : "À compléter"; s.classList.toggle("ok", !!ok);
    return ok;
  }

  // Preview -----------------------------------------------------------------------
  function renderPreview() {
    const t = totals();
    const isFranchise = state.siteType === "0";
    const validUntil = new Date(new Date(state.date).getTime() + (+state.validity || 30) * 864e5);
    const c = company;
    $("preview-total").textContent = state.lines.length ? `${eur(t.ttc)} ${isFranchise ? "net" : "TTC"}` : "";
    $("paper").innerHTML = `
      <div class="paper-top">
        <div class="paper-company">
          <b>${esc(c.name) || '<span class="paper-muted">Votre entreprise</span>'}</b>
          ${[esc(c.form), esc(c.address), [c.phone, c.email].filter(Boolean).map(esc).join(" · "),
             [c.siret && "SIRET " + esc(c.siret), c.vat && !isFranchise && "TVA " + esc(c.vat)].filter(Boolean).join(" · ")]
            .filter(Boolean).join("<br>")}
        </div>
        <div class="paper-title">
          <h3>DEVIS</h3>
          <div>N° ${esc(state.number)}</div>
          <div class="paper-muted">Émis le ${fmtDate(state.date)}</div>
          <div class="paper-muted">Valable jusqu'au ${fmtDate(validUntil)}</div>
        </div>
      </div>
      <div class="paper-client">
        <div class="lbl">Client</div>
        <b>${esc(state.client.name) || '<span class="paper-muted">Nom du client</span>'}</b><br>
        ${esc(state.client.address)}${state.client.email ? "<br>" + esc(state.client.email) : ""}
      </div>
      ${state.object ? `<div class="paper-object"><b>Objet :</b> ${esc(state.object)}</div>` : ""}
      <table>
        <thead><tr><th>Désignation</th><th class="r">Qté</th><th class="r">PU HT</th>${isFranchise ? "" : '<th class="r">TVA</th>'}<th class="r">Total HT</th></tr></thead>
        <tbody>
          ${state.lines.length ? state.lines.map(l => `
            <tr><td>${esc(l.label) || "—"}</td><td class="r">${(+l.qty || 0).toLocaleString("fr-FR")} ${esc(l.unit)}</td><td class="r">${eur(+l.price || 0)}</td>
            ${isFranchise ? "" : `<td class="r">${pct(+l.vat)}</td>`}<td class="r">${eur((+l.qty || 0) * (+l.price || 0))}</td></tr>`).join("")
            : `<tr class="paper-empty"><td colspan="5">Les lignes du devis apparaîtront ici</td></tr>`}
        </tbody>
      </table>
      <div class="paper-totals">
        <div><span>Total HT</span><span>${eur(t.ht)}</span></div>
        ${t.vatLines.map(v => `<div><span>TVA ${pct(v.rate)} sur ${eur(v.base)}</span><span>${eur(v.amount)}</span></div>`).join("")}
        <div class="grand"><span>Total ${isFranchise ? "net" : "TTC"}</span><span>${eur(t.ttc)}</span></div>
        ${+state.deposit ? `<div><span>Acompte à la signature (${pct(+state.deposit)})</span><span>${eur(t.deposit)}</span></div>` : ""}
      </div>
      <div class="paper-legal">
        ${isFranchise ? "<p><b>TVA non applicable, art. 293 B du CGI.</b></p>" : ""}
        ${state.start ? `<p>Début des travaux : ${esc(state.start)}${state.duration ? " · Durée estimée : " + esc(state.duration) : ""}</p>` : state.duration ? `<p>Durée estimée : ${esc(state.duration)}</p>` : ""}
        <p>Conditions de paiement : ${esc(c.payment) || "solde à réception de facture"}. En cas de retard, pénalités au taux légal en vigueur et indemnité forfaitaire de 40 € pour frais de recouvrement (clients professionnels).</p>
        ${c.insurer ? `<p>Assurance décennale : ${esc(c.insurer)}${c.policy ? ", police n° " + esc(c.policy) : ""}${c.zone ? ", couverture : " + esc(c.zone) : ""}.</p>` : ""}
        <p>Devis gratuit. Toute modification fera l'objet d'un avenant.</p>
      </div>
      <div class="paper-sign">
        <div>L'entreprise</div>
        <div>Le client — date, signature et mention manuscrite<br>« Devis reçu avant l'exécution des travaux, bon pour accord »</div>
      </div>`;
  }

  // Save / load / new / print -------------------------------------------------------
  function refreshSaved() {
    const sel = $("saved-select");
    const entries = Object.values(quotesCache).sort((a, b) => b.number.localeCompare(a.number));
    sel.innerHTML = `<option value="">Mes devis (${entries.length})</option>` +
      entries.map(q => `<option value="${esc(q.number)}">${esc(q.number)} · ${esc(q.client.name || "Sans nom")}</option>`).join("");
  }
  function save(silent) {
    quotesCache[state.number] = JSON.parse(JSON.stringify(state));
    refreshSaved();
    const done = () => { if (!silent) toast(`Devis ${state.number} enregistré`); };
    if (!cloud) { LS.set("devizo_quotes", quotesCache); return done(); }
    window.DevizoAPI.call("PUT", "quotes/" + state.number, state).then(done).catch(e => toast("Échec de l'enregistrement : " + e.message));
  }
  $("btn-save").addEventListener("click", () => save(false));
  $("btn-new").addEventListener("click", () => {
    if (state.lines.length) save(true);
    state = freshState(); $("dictation").value = ""; fillForm(); renderLines(); renderPreview();
    toast("Nouveau devis " + state.number);
  });
  $("saved-select").addEventListener("change", e => {
    const q = quotesCache[e.target.value] && JSON.parse(JSON.stringify(quotesCache[e.target.value]));
    if (!q) return;
    state = q; fillForm(); renderLines(); renderPreview(); toast(`Devis ${q.number} ouvert`);
  });
  $("btn-print").addEventListener("click", () => {
    if (!state.lines.length) { toast("Ajoutez au moins une ligne avant d'exporter."); return; }
    if (!updateProfileStatus()) toast("Astuce : complétez votre entreprise (SIRET, adresse) pour un devis conforme.");
    save(true);
    const prev = document.title;
    document.title = `Devis ${state.number}${state.client.name ? " - " + state.client.name : ""}`;
    window.print();
    document.title = prev;
  });

  // Toast -----------------------------------------------------------------------------
  let toastTimer;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  // Init ------------------------------------------------------------------------------
  (async () => {
    const me = await window.DevizoAPI.session();
    if (me === "anonymous") { location.href = "account.html?next=app.html"; return; }
    if (me !== "offline") {
      cloud = true;
      company = me.profile.company || {}; prices = me.profile.prices || {};
      (await window.DevizoAPI.call("GET", "quotes")).forEach(q => (quotesCache[q.number] = q));
      $("account-link").textContent = me.hasAccess ? "Mon compte" : "Essai terminé";
    } else {
      quotesCache = LS.get("devizo_quotes", {});
      $("account-link").textContent = "Mode démo";
    }
    fillCompany();
    if (!updateProfileStatus()) $("company-panel").open = true;
    state = freshState();
    fillForm(); renderLines(); renderPreview(); refreshSaved();
  })();
})();
