// Banc de test : le Worker à tester, dans Node (base D1 simulée par node:sqlite) ou dans workerd (TARGET=workerd, vraie D1 locale).
// outbound(url, body) : réseau du Worker (script Google simulé, API Foxhole simulée) ; null = injoignable.
import { clock, prng } from './gas.mjs';
import { d1 } from './d1.mjs';
import { KEY } from './common.mjs';

export const SCRIPT_URL = 'http://google.test/exec';

export async function makeTarget(outbound) {
  if (process.env.TARGET === 'workerd') {
    const mf = await (await import('./miniflare.mjs')).start({ KEY, outbound });
    return { label: 'workerd (moteur de Cloudflare, D1 locale)', W: (req, seed, path = '/') => mf.call(req, seed, path, clock.get()),
      raw: (path, method, body, seed) => mf.raw(path, method, body, seed, clock.get()), query: mf.query, stop: mf.stop };
  }
  const worker = (await import('../src/index.js')).default;
  const DB = d1();
  const env = { DB, LOGI_KEY: KEY, SCRIPT_URL };
  globalThis.fetch = async (url, init = {}) => {
    const r = await outbound(String(url), init.body);
    if (r === null) throw new TypeError('fetch failed');
    return new Response(r, { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const W = async (req, seed, path = '/') => {
    const realNow = Date.now, realRand = Math.random;
    Date.now = () => clock.get();
    if (seed) Math.random = prng(seed);
    try {
      const res = await worker.fetch(new Request('http://krgg-api.test' + path, { method: 'POST', body: JSON.stringify(req) }), env);
      return await res.json();
    } finally { Date.now = realNow; Math.random = realRand; }
  };
  // appel brut (GET /ping, POST /google…) : texte de la réponse
  const raw = async (path, method = 'POST', body, seed) => {
    const realNow = Date.now, realRand = Math.random;
    Date.now = () => clock.get();
    if (seed) Math.random = prng(seed);
    try {
      const res = await worker.fetch(new Request('http://krgg-api.test' + path, method === 'GET' ? { method } : { method, body }), env);
      return await res.text();
    } finally { Date.now = realNow; Math.random = realRand; }
  };
  return { label: 'Node (D1 simulée)', W, raw, query: async sql => DB._db.prepare(sql).all().map(r => ({ ...r })), stop: async () => {} };
}
