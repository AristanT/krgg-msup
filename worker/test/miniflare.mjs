// Banc de test : le Worker exécuté dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale (wrangler, unstable_startWorker).
// Une petite entrée de test enveloppe le Worker pour fixer l'horloge et le hasard de chaque appel (en-têtes x-test-now, x-test-seed)
// et lire la base (adresse /__sql) ; le code du Worker n'est pas modifié. Réseau du Worker (script Google, API Foxhole) : petit serveur
// local du banc (variables SCRIPT_URL et WAR_API du Worker).
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = `
import worker from '${path.join(HERE, '../src/index.js').replace(/\\\\/g, '/')}';
function prng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const realNow = Date.now, realRand = Math.random;
export default {
  async fetch(req, env, ctx) {
    if (new URL(req.url).pathname === '/__sql') return Response.json((await env.DB.prepare(await req.text()).all()).results);
    if (new URL(req.url).pathname === '/__cron') {   // Cron du Worker (salon Discord), attendu jusqu'au bout
      const ps = [], t = Number(req.headers.get('x-test-now'));
      if (t) Date.now = () => t;
      try {
        await worker.scheduled({ cron: '*/5 * * * *', scheduledTime: Date.now() }, env, { waitUntil: p => ps.push(p), passThroughOnException() {} });
        await Promise.all(ps);
      } finally { Date.now = realNow; }
      return new Response('ok');
    }
    const now = Number(req.headers.get('x-test-now')), seed = Number(req.headers.get('x-test-seed'));
    if (now) Date.now = () => now;
    if (seed) Math.random = prng(seed);
    try { return await worker.fetch(req, env, ctx); } finally { Date.now = realNow; Math.random = realRand; }
  }
};`;

export async function start({ KEY, outbound, script, war, vars = {} }) {
  // réseau simulé : http://127.0.0.1:<port>/exec (script Google) et /api/... (API Foxhole) ; ou adresses données (script, war)
  const srv = script ? null : http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      const url = req.url.startsWith('/api') ? 'https://war-service-live.foxholeservices.com' + req.url : 'http://google.test/exec';
      const r = await outbound(url, body);
      if (r === null) { res.writeHead(502); res.end('down'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(r);
    });
  });
  if (srv) {
    await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
    script = `http://127.0.0.1:${srv.address().port}/exec`;
    war = `http://127.0.0.1:${srv.address().port}/api`;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krgg-api-'));
  fs.writeFileSync(path.join(dir, 'entry.mjs'), ENTRY);
  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), JSON.stringify({
    name: 'krgg-api-test', main: 'entry.mjs', compatibility_date: '2026-12-01',
    d1_databases: [{ binding: 'DB', database_name: 'krgg-test', database_id: '00000000-0000-4000-8000-000000000000' }],
    vars: { LOGI_KEY: KEY, SCRIPT_URL: script, WAR_API: war, ...vars }
  }));
  const { unstable_startWorker } = await import('wrangler');
  const w = await unstable_startWorker({ config: path.join(dir, 'wrangler.jsonc'), dev: { inspector: false, server: { port: 0 }, persist: path.join(dir, 'state'), logLevel: 'error' } });
  await w.ready;
  return {
    url: String(await w.url).replace(/\/$/, ''),
    async call(req, seed, p, now) {
      const r = await w.fetch('http://krgg-api.test' + p, { method: 'POST', body: JSON.stringify(req), headers: { 'x-test-now': String(now), 'x-test-seed': String(seed) } });
      return await r.json();
    },
    async raw(p, method, body, seed, now) {
      const r = await w.fetch('http://krgg-api.test' + p, { method, ...(method === 'GET' ? {} : { body }), headers: { 'x-test-now': String(now), 'x-test-seed': String(seed || 0) } });
      return await r.text();
    },
    query: async sql => (await w.fetch('http://krgg-api.test/__sql', { method: 'POST', body: sql })).json(),
    stop: async () => { await w.dispose(); if (srv) srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  };
}
