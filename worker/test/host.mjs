// Banc de test : le Worker dans un fil à part (worker_threads), avec son propre script Google simulé pour vérifier les sessions (logiWho).
// Le fil principal (script Google qui exporte ou transmet : UrlFetchApp attend la réponse, sans await) l'appelle par sync.mjs.
// TARGET=workerd : Worker dans le moteur de Cloudflare (vraie D1 locale), sinon dans Node (D1 simulée).
import { parentPort, workerData } from 'node:worker_threads';
import { clock } from './gas.mjs';
import { makeTarget, SCRIPT_URL } from './target.mjs';
import { WAR, warApi, makeGoogle, freshen, codeNew } from './common.mjs';

const flag = new Int32Array(workerData.sab, 0, 2), data = new Uint8Array(workerData.sab, 8), enc = new TextEncoder();
const C = makeGoogle(codeNew(), 'C');
const ready = makeTarget(async (url, body) => {
  if (url === SCRIPT_URL) return JSON.stringify(C.call(JSON.parse(body), 999));
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? JSON.stringify(r) : null; }
  return null;
});

parentPort.on('message', async m => {
  let out;
  try {
    const T = await ready;
    if (m.now) clock.set(m.now);
    if (m.kind === 'raw') out = { v: await T.raw(m.path, m.method, m.body, m.seed) };
    else if (m.kind === 'query') out = { v: await T.query(m.sql) };
    else if (m.kind === 'label') out = { v: T.label };
    else if (m.kind === 'freshen') { freshen(C); out = { v: true }; }
    else if (m.kind === 'stop') { await T.stop(); out = { v: true }; }
    else throw new Error('appel inconnu : ' + m.kind);
  } catch (e) { out = { err: String((e && e.stack) || e) }; }
  let b = enc.encode(JSON.stringify(out));
  if (b.length > data.length) b = enc.encode(JSON.stringify({ err: 'réponse trop longue : ' + b.length }));
  data.set(b);
  Atomics.store(flag, 1, b.length);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
});
