// Adjudic — gestion du compte utilisateur et de l'abonnement Stripe.
(async () => {
  const $ = id => document.getElementById(id);
  const { call, session } = window.AdjudicAPI;
  const fmt = ts => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const PLAN_NAMES = { veille: "Veille & Go/No-Go", croissance: "Croissance PME", cabinet: "Cabinet & Multi-entités" };

  const me = await session();
  if (me === "offline") { $("offline").hidden = false; return; }
  if (me === "anonymous") { showAuth(); return; }
  showAccount(me);

  function showAuth() {
    $("auth").hidden = false;
    const params = new URLSearchParams(location.search);
    let mode = params.get("mode") === "login" ? "login" : "signup";
    const setMode = m => {
      mode = m;
      $("tab-signup").setAttribute("aria-selected", String(m === "signup"));
      $("tab-login").setAttribute("aria-selected", String(m === "login"));
      $("auth-title").textContent = m === "signup" ? "Créez votre compte PME" : "Connexion à Adjudic";
      $("auth-submit").textContent = m === "signup" ? "Activer mes 14 jours gratuits" : "Se connecter";
      $("password").autocomplete = m === "signup" ? "new-password" : "current-password";
      $("auth-err").textContent = "";
    };
    setMode(mode);
    $("tab-signup").onclick = () => setMode("signup");
    $("tab-login").onclick = () => setMode("login");

    $("auth-form").onsubmit = async e => {
      e.preventDefault();
      $("auth-submit").disabled = true;
      $("auth-err").textContent = "";
      try {
        await call("POST", mode, { email: $("email").value, password: $("password").value });
        location.href = params.get("next") || (params.get("plan") ? `account.html?plan=${params.get("plan")}&billing=${params.get("billing") || "month"}` : "app.html");
      } catch (err) {
        $("auth-err").textContent = err.message;
      } finally {
        $("auth-submit").disabled = false;
      }
    };
  }

  function showAccount(u) {
    $("account").hidden = false;
    $("acc-email").textContent = u.email;
    const active = ["active", "trialing"].includes(u.subStatus);
    const params = new URLSearchParams(location.search);
    const checkout = params.get("checkout");

    $("acc-status").innerHTML = active
      ? `<b>Abonnement ${PLAN_NAMES[u.plan] || "Adjudic"} actif</b>Accès illimité au radar BOAMP, au scoring Go/No-Go et au générateur de mémoires techniques.`
      : checkout === "success"
        ? `<b>Paiement confirmé</b>Votre abonnement est en cours d'activation par Stripe.`
        : u.hasAccess
          ? `<b>Essai gratuit actif jusqu'au ${fmt(u.trialEndsAt)}</b>Toutes les fonctionnalités Croissance PME sont débloquées. Choisissez votre formule ci-dessous à tout moment.`
          : `<b>Essai gratuit terminé</b>Choisissez une formule ci-dessous pour réactiver la génération de mémoires techniques.`;

    $("plans-wrap").hidden = active;
    $("btn-portal").hidden = !u.hasBilling;

    let interval = params.get("billing") === "year" ? "year" : "month";
    const setBill = yr => {
      interval = yr ? "year" : "month";
      $("acc-month").setAttribute("aria-pressed", String(!yr));
      $("acc-year").setAttribute("aria-pressed", String(!!yr));
      document.querySelectorAll("[data-price]").forEach(el => {
        const [m, y] = el.dataset.price.split("|");
        el.textContent = yr ? y : m;
      });
    };
    setBill(interval === "year");
    $("acc-month").onclick = () => setBill(false);
    $("acc-year").onclick = () => setBill(true);

    document.querySelectorAll("[data-plan]").forEach(b => {
      b.onclick = async () => {
        b.disabled = true;
        $("acc-err").textContent = "";
        try {
          const out = await call("POST", "billing/checkout", { plan: b.dataset.plan, interval });
          location.href = out.url;
        } catch (err) {
          $("acc-err").textContent = err.message;
          b.disabled = false;
        }
      };
    });

    $("btn-portal").onclick = async () => {
      try { location.href = (await call("POST", "billing/portal", {})).url; }
      catch (err) { $("acc-err").textContent = err.message; }
    };
    $("btn-logout").onclick = async () => {
      await call("POST", "logout", {});
      location.href = "index.html";
    };
  }
})();
