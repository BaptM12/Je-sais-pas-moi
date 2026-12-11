// Landing page interactions: hero typing demo, scroll reveal, waitlist.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Hero demo ------------------------------------------------------------
  const phrase = "Remplacement chauffe-eau 200 litres, dépose de l'ancien, groupe de sécurité neuf.";
  const textEl = document.getElementById("demo-text");
  const rows = [...document.querySelectorAll("#demo-lines tr")];
  const outro = [document.querySelector(".demo-total"), document.querySelector(".demo-badge")];

  function runDemo() {
    textEl.textContent = "";
    [...rows, ...outro].forEach(r => r.classList.remove("in"));
    if (reduce) { textEl.textContent = phrase; [...rows, ...outro].forEach(r => r.classList.add("in")); return; }
    let i = 0;
    const type = setInterval(() => {
      textEl.textContent = phrase.slice(0, ++i);
      if (i >= phrase.length) {
        clearInterval(type);
        rows.forEach((r, k) => setTimeout(() => r.classList.add("in"), 250 + k * 220));
        setTimeout(() => outro.forEach(el => el.classList.add("in")), 250 + rows.length * 220);
        setTimeout(runDemo, 7000);
      }
    }, 32);
  }
  runDemo();

  // Reveal on scroll -----------------------------------------------------
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  // Billing toggle -------------------------------------------------------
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

  // Waitlist (API serveur avec repli localStorage en mode statique) ------
  const form = document.getElementById("waitlist-form");
  const email = document.getElementById("waitlist-email");
  const trade = document.getElementById("waitlist-trade");
  const msg = document.getElementById("waitlist-msg");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const v = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      msg.style.color = "hsl(8 90% 75%)";
      msg.textContent = "Cette adresse email ne semble pas valide.";
      email.focus();
      return;
    }
    try {
      const res = await fetch("api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: v, trade: trade.value }),
      });
      if (!res.ok && (res.headers.get("content-type") || "").includes("json")) {
        throw new Error((await res.json()).error || "Erreur");
      }
      if (!res.ok) throw new Error("offline");
    } catch (err) {
      if (err.message !== "offline" && !String(err).includes("Failed to fetch")) {
        msg.style.color = "hsl(8 90% 75%)";
        msg.textContent = err.message;
        return;
      }
      const list = JSON.parse(localStorage.getItem("devizo_waitlist") || "[]");
      list.push({ email: v, trade: trade.value, at: new Date().toISOString() });
      localStorage.setItem("devizo_waitlist", JSON.stringify(list));
    }
    msg.style.color = "";
    msg.textContent = "C'est noté ! On vous écrit très vite pour votre accès anticipé.";
    form.reset();
  });
})();
