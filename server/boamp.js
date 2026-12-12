// Adjudic — connecteur serveur BOAMP Open Data avec cache SQLite (10 min) et repli hors-ligne.
const db = require("./db");
const core = require("../assets/boamp-core");

const TTL_MS = 10 * 60 * 1000;

function readCache(key) {
  const row = db.prepare("SELECT payload FROM boamp_cache WHERE cache_key = ? AND expires_at > ?").get(key, Date.now());
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch { return null; }
}

function writeCache(key, value) {
  const now = Date.now();
  db.prepare("DELETE FROM boamp_cache WHERE expires_at <= ?").run(now);
  db.prepare("INSERT INTO boamp_cache (cache_key, payload, expires_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at")
    .run(key, JSON.stringify(value), now + TTL_MS);
}

async function searchTenders(opts = {}) {
  if (process.env.BOAMP_OFFLINE === "1") return core.filterFallback(opts);
  const key = "search:" + JSON.stringify({ q: opts.q || "", dept: opts.dept || "", marketType: opts.marketType || "", onlyMapa: !!opts.onlyMapa });
  const cached = readCache(key);
  if (cached) return { ...cached, cached: true };
  try {
    const live = await core.queryBoampDirect(opts);
    writeCache(key, live);
    return live;
  } catch (e) {
    console.warn("[boamp] repli local :", e.message);
    return core.filterFallback(opts);
  }
}

async function getBuyerIntel(buyerName) {
  const clean = String(buyerName || "").trim();
  if (!clean) return core.summarizeAwards([]);
  if (process.env.BOAMP_OFFLINE === "1") {
    const matching = core.FALLBACK_AWARDS.filter(a => core.norm(a.nomacheteur).includes(core.norm(clean)));
    return { source: "fallback", ...core.summarizeAwards(matching.length ? matching : core.FALLBACK_AWARDS) };
  }
  const key = "buyer:" + core.norm(clean);
  const cached = readCache(key);
  if (cached) return { ...cached, cached: true };
  try {
    const live = await core.queryBuyerDirect(clean);
    writeCache(key, live);
    return live;
  } catch (e) {
    console.warn("[boamp-buyer] repli local :", e.message);
    return { source: "fallback", ...core.summarizeAwards(core.FALLBACK_AWARDS) };
  }
}

module.exports = { searchTenders, getBuyerIntel };
