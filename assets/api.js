// Devizo — client API partagé (mode "cloud" si le serveur répond, sinon mode démo local).
window.DevizoAPI = (() => {
  async function call(method, url, body) {
    const res = await fetch("api/" + url, {
      method, credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJson ? await res.json() : null;
    if (!isJson) { const e = new Error("offline"); e.offline = true; throw e; }
    if (!res.ok) { const e = new Error(data.error || "Erreur"); e.status = res.status; throw e; }
    return data;
  }
  // Renvoie "offline" (hébergement statique), "anonymous" ou l'utilisateur connecté.
  async function session() {
    try { return await call("GET", "me"); }
    catch (e) { return e.offline || !e.status ? "offline" : "anonymous"; }
  }
  return { call, session };
})();
