// Adjudic — client API hybride (serveur Node complet OU hébergement statique GitHub Pages avec appel BOAMP direct).
window.AdjudicAPI = (() => {
  async function call(method, url, body) {
    const res = await fetch("api/" + url, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJson ? await res.json() : null;
    if (!isJson) { const e = new Error("offline"); e.offline = true; throw e; }
    if (!res.ok) { const e = new Error(data.error || "Erreur"); e.status = res.status; throw e; }
    return data;
  }

  // Renvoie "offline" (GitHub Pages sans backend), "anonymous" (serveur actif, visiteur), ou l'objet utilisateur.
  async function session() {
    try {
      const s = await call("GET", "session");
      return s.authenticated ? s : "anonymous";
    } catch {
      return "offline";
    }
  }

  return { call, session };
})();
