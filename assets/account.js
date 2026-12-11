// Devizo — page compte : inscription, connexion, abonnement Stripe.
(async () => {
  const $ = id => document.getElementById(id);
  const { call, session } = window.DevizoAPI;
  const fmt = ts => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const PLAN = { solo: "Solo", pro: "Pro", team: "Équipe" };

  const me = await session();
  if (me === "offline") { $("offline").hidden = false; return; }
  if (me === "anonymous") return showAuth();
  showAccount(me);

  function showAuth() {
    $("auth").hidden = false;
    let mode = new URLSearchParams(location.search).get("mode") === "login" ? "login" : "signup";
    const setMode = m => {
      mode = m;
      $("tab-signup").setAttribute("aria-selected", m === "signup");
      $("tab-login").setAttribute("aria-selected", m === "login");
      $("auth-title").textContent = m === "signup" ? "Créez votre compte" : "Content de vous revoir";
      $("auth-submit").textContent = m === "signup" ? "Démarrer mes 14 jours gratuits" : "Se connecter";
      $("password").autocomplete = m === "signup" ? "new-password" : "current-password";
      $("auth-err").textContent = "";
    };
    setMode(mode);
    $("tab-signup").onclick = () => setMode("signup");
    $("tab-login").onclick = () => setMode("login");
    $("auth-form").onsubmit = async e => {
      e.preventDefault();
      $("auth-submit").disabled = true;
      try {
        await call("POST", mode, { email: $("email").value, password: $("password").value });
        location.href = new URLSearchParams(location.search).get("next") || "app.html";
      } catch (err) { $("auth-err").textContent = err.message; }
      finally { $("auth-submit").disabled = false; }
    };
  }

  function showAccount(u) {
    $("account").hidden = false;
    $("acc-email").textContent = u.email;
    const active = ["active", "trialing"].includes(u.subStatus);
    const q = new URLSearchParams(location.search).get("checkout");
    $("acc-status").innerHTML = active
      ? `<b>Formule ${PLAN[u.plan] || ""} active</b>Merci ! Votre abonnement est en cours.`
      : q === "success" ? "<b>Paiement reçu</b>Votre abonnement s'active dans quelques secondes. Rechargez la page si besoin."
      : u.hasAccess ? `<b>Essai gratuit jusqu'au ${fmt(u.trialEndsAt)}</b>Toutes les fonctionnalités sont débloquées. Choisissez une formule quand vous voulez.`
      : "<b>Essai terminé</b>Choisissez une formule pour continuer à générer vos devis avec l'IA.";
    $("plans").hidden = active;
    $("acc-billing").hidden = active;
    $("btn-portal").hidden = !u.hasBilling;
    let interval = new URLSearchParams(location.search).get("billing") === "year" ? "year" : "month";
    const setBill = yr => {
      interval = yr ? "year" : "month";
      $("acc-month").setAttribute("aria-pressed", !yr);
      $("acc-year").setAttribute("aria-pressed", !!yr);
      document.querySelectorAll("[data-price]").forEach(el => {
        const [m, y] = el.dataset.price.split("|"); el.textContent = yr ? y : m;
      });
    };
    setBill(interval === "year");
    $("acc-month").onclick = () => setBill(false);
    $("acc-year").onclick = () => setBill(true);

    document.querySelectorAll("[data-plan]").forEach(b => b.onclick = async () => {
      b.disabled = true; $("acc-err").textContent = "";
      try { location.href = (await call("POST", "billing/checkout", { plan: b.dataset.plan, interval })).url; }
      catch (err) { $("acc-err").textContent = err.message; b.disabled = false; }
    });
    $("btn-portal").onclick = async () => {
      try { location.href = (await call("POST", "billing/portal", {})).url; }
      catch (err) { $("acc-err").textContent = err.message; }
    };
    $("btn-logout").onclick = async () => { await call("POST", "logout", {}); location.href = "index.html"; };
  }
})();
