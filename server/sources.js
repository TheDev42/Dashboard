// Fetches /api/v1/dashboard from every app. A failed fetch keeps that app's last good figures (marked stale),
// so a brief network blip does not blank the wall screen.
const TIMEOUT_MS = 8000;
const last = new Map(); // source id -> last successful result
let inflight = null;
let cached = null; // { at, key, data }

async function fetchOne(src) {
  const started = Date.now();
  try {
    const res = await fetch(`${src.url}/api/v1/dashboard`, {
      headers: { Accept: 'application/json', ...(src.apiKey ? { 'X-API-Key': src.apiKey } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual', // a login page redirect means "not allowed", not data
    });
    if (res.status === 401 || (res.status >= 300 && res.status < 400)) throw new Error('Not allowed in: set the same API_KEY here and in that app');
    if (res.status === 404) throw new Error('This app has no /api/v1/dashboard yet: rebuild it with the latest version');
    if (!res.ok) throw new Error(`The app answered ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body?.metrics)) throw new Error('The app sent something that is not dashboard data');
    const out = { ok: true, stale: false, name: body.name, metrics: body.metrics, fetchedAt: new Date().toISOString(), ms: Date.now() - started };
    last.set(src.id, out);
    return out;
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? `No answer within ${TIMEOUT_MS / 1000}s`
      : err.cause?.code === 'ECONNREFUSED' ? 'Connection refused (is the app running?)'
      : err.cause?.code === 'EHOSTUNREACH' || err.cause?.code === 'ENETUNREACH' ? 'Cannot reach that address'
      : err.message;
    const prev = last.get(src.id);
    return { ok: false, stale: !!prev, error: reason, name: prev?.name, metrics: prev?.metrics || [], fetchedAt: prev?.fetchedAt || null, failedAt: new Date().toISOString() };
  }
}

export async function fetchAll(cfg, { fresh = false } = {}) {
  // Several screens asking within a few seconds of each other share one round of fetches
  const key = JSON.stringify(cfg.sources);
  const maxAge = Math.min(15, cfg.refreshSeconds / 2) * 1000;
  if (!fresh && cached && cached.key === key && Date.now() - cached.at < maxAge) return cached.data;
  if (inflight) return inflight;
  inflight = (async () => {
    const results = await Promise.all(cfg.sources.map(fetchOne));
    const sources = {};
    cfg.sources.forEach((s, i) => { sources[s.id] = { id: s.id, label: s.name, url: s.url, ...results[i] }; });
    const data = { at: new Date().toISOString(), sources };
    cached = { at: Date.now(), key, data };
    return data;
  })().finally(() => { inflight = null; });
  return inflight;
}
