// Devizo — éditeur de devis & factures (mode cloud connecté ou mode essai/démo localStorage).
(() => {
  const CATALOG = window.DEVIZO_CATALOG;
  const { parseQuote, normalize } = window.DevizoParser;
  const { computeTotals, renderPaper, eur, pct, esc } = window.DevizoRender;
  const $ = id => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const UNITS = ["u", "m²", "ml", "h", "forfait", "jour", "lot"];
  const VATS = [20, 10, 5.5, 0];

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

  function nextNumber(kind = "devis") {
    const year = new Date().getFullYear();
    const prefix = `${kind === "facture" ? "F" : "D"}-${year}-`;
    const max = Object.keys(quotesCache).filter(n => n.startsWith(prefix)).reduce((m, n) => Math.max(m, +n.split("-")[2] || 0), 0);
    return `${prefix}${String(max + 1).padStart(4, "0")}`;
  }

  function freshState(kind = "devis") {
    return {
      kind, status: "brouillon", number: nextNumber(kind), date: new Date().toISOString(), lines: [], siteType: "10",
      client: { type: "particulier", siren: "", name: "", email: "", address: "" },
      object: "", validity: 30, deposit: 30, start: "", duration: "",
      workDate: new Date().toISOString().slice(0, 10), dueDays: 30, depositPaid: 0, fromQuote: "",
    };
  }

  const defaultVat = () => (state.siteType === "0" || state.siteType === "autoliq" ? 0 : parseFloat(state.siteType));
  const priceFor = item => (prices[item.id] ?? item.price);
  const addLine = l => state.lines.push({ id: uid(), vat: defaultVat(), ...l });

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

  // Dictation -> lines -------------------------------------------------------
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

  // Voice (Web Speech API) ---------------------------------------------------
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

  // Catalog search -----------------------------------------------------------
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

  // Site type (TVA) ----------------------------------------------------------
  $("site-type").addEventListener("change", e => {
    state.siteType = e.target.value;
    state.lines.forEach(l => (l.vat = defaultVat()));
    renderLines(); renderPreview();
  });

  // Client / quote fields ----------------------------------------------------
  function syncVisibility() {
    const isInv = state.kind === "facture";
    const isPro = state.client.type === "pro";
    $("doc-kind").textContent = isInv ? "FACTURE" : "DEVIS";
    $("doc-kind").classList.toggle("invoice", isInv);
    $("doc-num-label").textContent = state.number;
    $("doc-status").value = state.status || "brouillon";
    $("btn-invoice").hidden = isInv;
    $("btn-share").hidden = isInv;
    $("c-siren-wrap").hidden = !isPro;
    document.querySelectorAll(".quote-only").forEach(el => (el.hidden = isInv));
    document.querySelectorAll(".invoice-only").forEach(el => (el.hidden = !isInv));
  }

  document.querySelectorAll("[data-bind]").forEach(el => el.addEventListener("input", () => {
    const path = el.dataset.bind.split(".");
    if (path.length === 2) state[path[0]][path[1]] = el.value; else state[path[0]] = el.value;
    syncVisibility(); renderPreview();
  }));
  $("doc-status").addEventListener("change", e => { state.status = e.target.value; save(true); });

  function fillForm() {
    if (!state.client.type) state.client.type = "particulier";
    document.querySelectorAll("[data-bind]").forEach(el => {
      const path = el.dataset.bind.split(".");
      el.value = (path.length === 2 ? state[path[0]][path[1]] : state[path[0]]) ?? "";
    });
    $("site-type").value = state.siteType;
    syncVisibility();
  }

  // Company profile ----------------------------------------------------------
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

  // Preview ------------------------------------------------------------------
  function renderPreview() {
    const t = computeTotals(state);
    const noVat = state.siteType === "0" || state.siteType === "autoliq";
    $("preview-total").textContent = state.lines.length ? `${eur(t.ttc)} ${noVat ? "net" : "TTC"}` : "";
    $("paper").innerHTML = renderPaper(state, company);
  }

  // Save / load / toolbar actions --------------------------------------------
  function refreshSaved() {
    const sel = $("saved-select");
    const entries = Object.values(quotesCache).sort((a, b) => b.number.localeCompare(a.number));
    sel.innerHTML = `<option value="">Mes documents (${entries.length})</option>` +
      entries.map(q => `<option value="${esc(q.number)}">${esc(q.number)} · ${esc(q.client?.name || "Sans nom")} (${esc(q.status || "brouillon")})</option>`).join("");
    let signed = 0, pending = 0, paid = 0;
    for (const q of entries) {
      const tot = computeTotals(q).ttc;
      if (q.kind === "facture") { const t = computeTotals(q); if (q.status === "payé") paid += t.ttc; else pending += t.netDue; }
      else if (q.status === "signé") signed += tot;
    }
    $("kpi-strip").innerHTML = `<span>Signés : <b>${eur(signed)}</b></span><span>Factures en attente : <b>${eur(pending)}</b></span><span>Encaissé : <b>${eur(paid)}</b></span>`;
  }

  function save(silent) {
    quotesCache[state.number] = JSON.parse(JSON.stringify(state));
    refreshSaved();
    const done = () => { if (!silent) toast(`${state.kind === "facture" ? "Facture" : "Devis"} ${state.number} enregistré`); };
    if (!cloud) { LS.set("devizo_quotes", quotesCache); return done(); }
    return window.DevizoAPI.call("PUT", "quotes/" + state.number, state).then(done).catch(e => toast("Échec de l'enregistrement : " + e.message));
  }

  $("btn-save").addEventListener("click", () => save(false));
  $("btn-new").addEventListener("click", () => {
    if (state.lines.length) save(true);
    state = freshState("devis"); $("dictation").value = ""; fillForm(); renderLines(); renderPreview();
    toast("Nouveau devis " + state.number);
  });
  $("saved-select").addEventListener("change", e => {
    const q = quotesCache[e.target.value] && JSON.parse(JSON.stringify(quotesCache[e.target.value]));
    if (!q) return;
    state = { ...freshState(q.kind || "devis"), ...q };
    fillForm(); renderLines(); renderPreview(); toast(`Document ${q.number} ouvert`);
  });

  $("btn-dup").addEventListener("click", () => {
    const copy = JSON.parse(JSON.stringify(state));
    copy.kind = "devis"; copy.status = "brouillon"; copy.signature = null;
    copy.number = nextNumber("devis"); copy.date = new Date().toISOString(); copy.fromQuote = "";
    state = copy; fillForm(); renderLines(); renderPreview(); toast("Copie créée : " + state.number);
  });

  $("btn-invoice").addEventListener("click", () => {
    if (!state.lines.length) { toast("Ajoutez des lignes avant de facturer."); return; }
    const quoteNum = state.number;
    const quoteTotals = computeTotals(state);
    state.status = "facturé"; save(true);
    const inv = JSON.parse(JSON.stringify(state));
    inv.kind = "facture"; inv.status = "envoyé"; inv.fromQuote = quoteNum;
    inv.number = nextNumber("facture"); inv.date = new Date().toISOString();
    inv.workDate = new Date().toISOString().slice(0, 10); inv.dueDays = 30;
    inv.depositPaid = state.status === "signé" || +state.deposit ? Math.round(quoteTotals.deposit * 100) / 100 : 0;
    inv.signature = null;
    state = inv; fillForm(); renderLines(); renderPreview(); save(true);
    toast(`Facture ${state.number} créée depuis ${quoteNum}`);
  });

  $("btn-share").addEventListener("click", async () => {
    if (!state.lines.length) { toast("Ajoutez des lignes avant de faire signer."); return; }
    if (!cloud) { toast("Créez un compte gratuit pour envoyer un lien de signature en ligne."); return; }
    await save(true);
    try {
      const { url } = await window.DevizoAPI.call("POST", `quotes/${state.number}/share`, {});
      if (state.status === "brouillon") { state.status = "envoyé"; await save(true); fillForm(); }
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast("Lien de signature copié ! Collez-le par SMS, WhatsApp ou email.");
      prompt("Lien de signature à envoyer au client :", url);
    } catch (e) { toast(e.message); }
  });

  $("btn-del-doc").addEventListener("click", async () => {
    if (!quotesCache[state.number]) { state = freshState(); fillForm(); renderLines(); renderPreview(); return; }
    if (!confirm(`Supprimer ${state.number} ?`)) return;
    const num = state.number;
    delete quotesCache[num];
    if (cloud) await window.DevizoAPI.call("DELETE", "quotes/" + num).catch(() => {});
    else LS.set("devizo_quotes", quotesCache);
    state = freshState(); fillForm(); renderLines(); renderPreview(); refreshSaved();
    toast(`${num} supprimé`);
  });

  $("btn-csv").addEventListener("click", () => {
    const rows = [["Numero", "Type", "Date", "Client", "SIREN", "Statut", "Total_HT", "TVA", "Total_TTC"]];
    for (const q of Object.values(quotesCache)) {
      const t = computeTotals(q);
      rows.push([q.number, q.kind || "devis", (q.date || "").slice(0, 10), q.client?.name || "", q.client?.siren || "", q.status || "brouillon", t.ht.toFixed(2), t.vat.toFixed(2), t.ttc.toFixed(2)]);
    }
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `devizo-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  $("btn-print").addEventListener("click", () => {
    if (!state.lines.length) { toast("Ajoutez au moins une ligne avant d'exporter."); return; }
    if (!updateProfileStatus()) toast("Astuce : complétez votre entreprise (SIRET, adresse) pour un document conforme.");
    save(true);
    const prev = document.title;
    document.title = `${state.kind === "facture" ? "Facture" : "Devis"} ${state.number}${state.client.name ? " - " + state.client.name : ""}`;
    window.print();
    document.title = prev;
  });

  let toastTimer;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  // Init (permet d'essayer immédiatement + synchronisation des brouillons locaux dès connexion)
  (async () => {
    const me = await window.DevizoAPI.session();
    if (me !== "offline" && me !== "anonymous") {
      cloud = true;
      const localQuotes = LS.get("devizo_quotes", {});
      const localCo = LS.get("devizo_company", {});
      const localPrices = LS.get("devizo_prices", {});
      company = Object.keys(me.profile.company || {}).length ? me.profile.company : localCo;
      prices = Object.keys(me.profile.prices || {}).length ? me.profile.prices : localPrices;
      if (Object.keys(company).length && !Object.keys(me.profile.company || {}).length) persistProfile();
      (await window.DevizoAPI.call("GET", "quotes")).forEach(q => (quotesCache[q.number] = q));
      for (const [num, lq] of Object.entries(localQuotes)) {
        if (!quotesCache[num]) {
          quotesCache[num] = lq;
          await window.DevizoAPI.call("PUT", "quotes/" + num, lq).catch(() => {});
        }
      }
      localStorage.removeItem("devizo_quotes");
      $("account-link").textContent = me.hasAccess ? "Mon compte" : "Essai terminé";
    } else {
      quotesCache = LS.get("devizo_quotes", {});
      if (me === "anonymous") $("guest-banner").hidden = false;
      $("account-link").textContent = me === "anonymous" ? "Connexion" : "Mode démo";
      if (me === "anonymous") $("account-link").href = "account.html?next=app.html";
    }
    fillCompany();
    if (!updateProfileStatus()) $("company-panel").open = true;
    state = freshState();
    fillForm(); renderLines(); renderPreview(); refreshSaved();
  })();
})();
