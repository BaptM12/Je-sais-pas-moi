// Devizo — rendu A4 partagé (Devis & Factures, conforme BTP France 2026) utilisé par app.html et sign.html.
(function (root) {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = n => (Math.round((+n || 0) * 100) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const pct = n => (+n || 0).toLocaleString("fr-FR") + " %";
  const fmtDate = d => {
    const dt = d ? new Date(d) : new Date();
    return Number.isNaN(dt.getTime()) ? "—" : dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  };

  function computeTotals(doc) {
    const byVat = {};
    let ht = 0;
    const isAutoliq = doc.siteType === "autoliq";
    for (const l of doc.lines || []) {
      const t = (+l.qty || 0) * (+l.price || 0);
      ht += t;
      const rate = isAutoliq ? 0 : (+l.vat || 0);
      byVat[rate] = (byVat[rate] || 0) + t;
    }
    const vatLines = Object.entries(byVat).filter(([r]) => +r > 0).map(([r, base]) => ({ rate: +r, base, amount: base * r / 100 }));
    const vat = vatLines.reduce((s, v) => s + v.amount, 0);
    const ttc = ht + vat;
    const deposit = doc.kind === "facture" ? (+doc.depositPaid || 0) : ttc * (+doc.deposit || 0) / 100;
    const netDue = Math.max(0, ttc - (doc.kind === "facture" ? deposit : 0));
    return { ht, vatLines, vat, ttc, deposit, netDue };
  }

  function renderPaper(doc, company = {}) {
    const isInvoice = doc.kind === "facture";
    const isFranchise = doc.siteType === "0";
    const isAutoliq = doc.siteType === "autoliq";
    const hideVatCol = isFranchise || isAutoliq;
    const t = computeTotals(doc);
    const validUntil = new Date(new Date(doc.date).getTime() + (+doc.validity || 30) * 864e5);
    const dueDays = +doc.dueDays || 30;
    const dueDate = new Date(new Date(doc.date).getTime() + dueDays * 864e5);
    const accent = /^#[0-9a-f]{6}$/i.test(company.color || "") ? company.color : "#f26a1b";
    const c = company;
    const isB2B = doc.client?.type === "pro";

    const coIdentity = [
      [c.form, c.capital ? `au capital de ${c.capital}` : ""].filter(Boolean).join(" "),
      c.address,
      [c.phone, c.email].filter(Boolean).join(" · "),
      [c.siret && "SIRET " + c.siret, c.rcs, c.vat && !isFranchise && "TVA " + c.vat].filter(Boolean).join(" · "),
    ].filter(Boolean).map(esc).join("<br>");

    const hasReducedVat = !isFranchise && !isAutoliq && (doc.lines || []).some(l => +l.vat === 10 || +l.vat === 5.5);

    return `
      <div class="paper-top" style="--paper-accent:${accent}">
        <div class="paper-company">
          <b>${esc(c.name) || '<span class="paper-muted">Votre entreprise</span>'}</b>
          ${coIdentity}
        </div>
        <div class="paper-title">
          <h3 style="color:${accent}">${isInvoice ? "FACTURE" : "DEVIS"}</h3>
          <div>N° ${esc(doc.number)}</div>
          <div class="paper-muted">Émis le ${fmtDate(doc.date)}</div>
          ${isInvoice
            ? `${doc.fromQuote ? `<div class="paper-muted">Réf. devis ${esc(doc.fromQuote)}</div>` : ""}
               ${doc.workDate ? `<div class="paper-muted">Travaux le ${fmtDate(doc.workDate)}</div>` : ""}
               <div class="paper-muted">Échéance : ${fmtDate(dueDate)}</div>`
            : `<div class="paper-muted">Valable jusqu'au ${fmtDate(validUntil)}</div>`}
        </div>
      </div>

      <div class="paper-client">
        <div class="lbl">${isB2B ? "Client professionnel" : "Client"}</div>
        <b>${esc(doc.client?.name) || '<span class="paper-muted">Nom du client</span>'}</b><br>
        ${esc(doc.client?.address)}${doc.client?.siren ? "<br>SIREN : " + esc(doc.client.siren) : ""}${doc.client?.email ? "<br>" + esc(doc.client.email) : ""}
      </div>

      ${doc.object ? `<div class="paper-object"><b>Objet :</b> ${esc(doc.object)}</div>` : ""}

      <table>
        <thead><tr><th>Désignation</th><th class="r">Qté</th><th class="r">PU HT</th>${hideVatCol ? "" : '<th class="r">TVA</th>'}<th class="r">Total HT</th></tr></thead>
        <tbody>
          ${(doc.lines || []).length ? doc.lines.map(l => `
            <tr>
              <td>${esc(l.label) || "—"}</td>
              <td class="r">${(+l.qty || 0).toLocaleString("fr-FR")} ${esc(l.unit)}</td>
              <td class="r">${eur(+l.price || 0)}</td>
              ${hideVatCol ? "" : `<td class="r">${pct(+l.vat)}</td>`}
              <td class="r">${eur((+l.qty || 0) * (+l.price || 0))}</td>
            </tr>`).join("")
            : `<tr class="paper-empty"><td colspan="${hideVatCol ? 4 : 5}">Les lignes du document apparaîtront ici</td></tr>`}
        </tbody>
      </table>

      <div class="paper-totals">
        <div><span>Total HT</span><span>${eur(t.ht)}</span></div>
        ${t.vatLines.map(v => `<div><span>TVA ${pct(v.rate)} sur ${eur(v.base)}</span><span>${eur(v.amount)}</span></div>`).join("")}
        <div class="grand" style="background:${accent}"><span>Total ${hideVatCol ? "net" : "TTC"}</span><span>${eur(t.ttc)}</span></div>
        ${isInvoice && t.deposit > 0 ? `<div><span>Acompte déjà versé</span><span>− ${eur(t.deposit)}</span></div><div class="net-due"><span>Net à payer</span><b>${eur(t.netDue)}</b></div>` : ""}
        ${!isInvoice && +doc.deposit ? `<div><span>Acompte à la signature (${pct(+doc.deposit)})</span><span>${eur(t.deposit)}</span></div>` : ""}
      </div>

      <div class="paper-legal">
        ${isFranchise ? "<p><b>TVA non applicable, art. 293 B du CGI.</b></p>" : ""}
        ${isAutoliq ? "<p><b>Autoliquidation de la TVA par le preneur — art. 283-2 nonies du CGI (sous-traitance BTP).</b></p>" : ""}
        ${!isInvoice && (doc.start || doc.duration) ? `<p>${doc.start ? "Début des travaux : " + esc(doc.start) : ""}${doc.start && doc.duration ? " · " : ""}${doc.duration ? "Durée estimée : " + esc(doc.duration) : ""}</p>` : ""}
        <p>Conditions de paiement : ${esc(c.payment) || (isInvoice ? "à réception, par virement" : "solde à réception de facture")}.${c.iban ? " IBAN : " + esc(c.iban) + (c.bic ? " · BIC : " + esc(c.bic) : "") + "." : ""}</p>
        <p>${isInvoice ? "Aucun escompte accordé pour paiement anticipé. " : ""}En cas de retard de paiement : pénalités au taux d'intérêt légal majoré (3× le taux légal, ou BCE + 10 pts entre professionnels)${isB2B ? " et indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 C. com.)" : ""}.</p>
        ${c.insurer ? `<p>Assurance décennale : ${esc(c.insurer)}${c.policy ? ", contrat n° " + esc(c.policy) : ""}${c.zone ? ", couverture : " + esc(c.zone) : ""}.</p>` : ""}
        ${!isInvoice && !isB2B && hasReducedVat ? `<p>TVA à taux réduit (10 % ou 5,5 %) applicable sous réserve de l'attestation client certifiant que les locaux sont achevés depuis plus de 2 ans et affectés à l'habitation.</p>` : ""}
        ${!isInvoice ? "<p>Devis gratuit. Toute prestation supplémentaire fera l'objet d'un avenant.</p>" : ""}
      </div>

      ${isInvoice ? "" : `
      <div class="paper-sign">
        <div>L'entreprise${c.name ? "<br><b>" + esc(c.name) + "</b>" : ""}</div>
        <div>
          ${doc.signature?.signatureData
            ? `Signé électroniquement par <b>${esc(doc.signature.signerName)}</b><br>le ${fmtDate(doc.signature.signedAt)}<br><img src="${esc(doc.signature.signatureData)}" alt="Signature client" style="max-height:56px;margin-top:4px">`
            : `Le client — date, signature et mention manuscrite<br>« Devis reçu avant l'exécution des travaux, bon pour accord »`}
        </div>
      </div>`}
    `;
  }

  const api = { computeTotals, renderPaper, esc, eur, pct, fmtDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DevizoRender = api;
})(typeof window !== "undefined" ? window : globalThis);
