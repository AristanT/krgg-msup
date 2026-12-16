// Banc de test : appels synchrones vers le Worker de host.mjs (fil à part). Le fil principal envoie la demande puis attend
// la réponse avec Atomics.wait : UrlFetchApp du script Google simulé (gas.mjs) peut ainsi joindre le vrai Worker sans await.
import { Worker } from 'node:worker_threads';

export function hostWorker() {
  const sab = new SharedArrayBuffer(8 + 64 * 1024 * 1024);
  const flag = new Int32Array(sab, 0, 2), data = new Uint8Array(sab, 8), dec = new TextDecoder();
  const th = new Worker(new URL('./host.mjs', import.meta.url), { workerData: { sab } });
  th.on('error', e => console.error('Fil du Worker : ' + ((e && e.stack) || e)));
  function rpc(m) {
    Atomics.store(flag, 0, 0);
    th.postMessage(m);
    if (Atomics.wait(flag, 0, 0, 300000) === 'timed-out') throw new Error('Worker : pas de réponse (' + m.kind + ')');
    const out = JSON.parse(dec.decode(data.slice(0, Atomics.load(flag, 1))));
    if (out.err) throw new Error(out.err);
    return out.v;
  }
  return {
    rpc,
    stop: async () => { try { rpc({ kind: 'stop' }); } finally { await th.terminate(); } }
  };
}
