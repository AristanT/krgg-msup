// Salon Discord des Engine Rooms dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : requêtes du plein (lot avec
// journal gardé par la version, INSERT … SELECT … WHERE EXISTS) et d'Annuler, signature Ed25519, Cron des deux salons, réponse puis
// mise à jour du salon en arrière-plan. API Discord simulée par un petit serveur local. Lancer : node worker/test/salon-er-workerd.mjs
import assert from 'node:assert/strict';
import { flat } from './volets.mjs';
import http from 'node:http';
import { start } from './miniflare.mjs';

const APP = '1580670637133795526', GUILD = '815567975603109909', CE = '1460000000000000001', CS = '1460000000000000009';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);

/* ---------- Discord simulé (deux salons) ---------- */
const D = { msgs: new Map(), order: { [CE]: [], [CS]: [] }, calls: [], eph: [], next: 9000 };
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const p = req.url.replace(/^\/api\/v10/, '').replace(/\?.*$/, ''), m = req.method, body = b ? JSON.parse(b) : null;
    D.calls.push(m + ' ' + p);
    const send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(o === null ? '' : JSON.stringify(o)); };
    if (p.startsWith('/webhooks/')) { D.eph.push({ m, p, body }); return send({ id: 'e1' }); }
    if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
    const mm = p.match(/^\/channels\/(\d+)\/messages(?:\/(\w+))?$/);
    if (!mm) return send({ message: 'inattendu ' + p }, 400);
    const o = D.order[mm[1]];
    if (m === 'GET') return send(o.slice().reverse().map(id => ({ id, author: { id: APP }, components: D.msgs.get(id).components })));
    if (m === 'POST') { const id = String(D.next++); D.msgs.set(id, body); o.push(id); return send({ id }); }
    if (!D.msgs.has(mm[2])) return send({ message: 'Unknown Message' }, 404);
    if (m === 'PATCH') { D.msgs.set(mm[2], body); return send({ id: mm[2] }); }
    if (m === 'DELETE') { D.msgs.delete(mm[2]); D.order[mm[1]] = o.filter(x => x !== mm[2]); return send(null, 204); }
    send({ message: '?' }, 400);
  });
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const vars = { DISCORD_BOT_TOKEN: 'jeton', DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), STOCK_CHANNEL: CS, ENGINE_CHANNEL: CE,
  DISCORD_API: `http://127.0.0.1:${srv.address().port}/api/v10` };
const mf = await start({ KEY: 'cle', outbound: async () => null, vars });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const cron = () => mf.raw('/__cron', 'POST', '', 0, 0);
const texts = id => flat(D.msgs.get(id).components[0].components).filter(c => c.type === 10).map(c => c.content).join('\n');   // volets compris
const heads = ch => D.order[ch].map(id => texts(id).split('\n')[0]);
const waitFor = async (f, what) => { for (let k = 0; k < 100; k++) { if (f()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('attendu : ' + what); };
const q = s => mf.query(s);

try {
  /* 1. premier Cron, base vide : un message d'attente dans chaque salon */
  await cron();
  assert.equal(D.order[CE].length, 1); assert.match(texts(D.order[CE][0]), /Aucune Engine Room sur la carte/);
  assert.equal(D.order[CS].length, 1); assert.match(texts(D.order[CS][0]), /Aucun stockpile réservé/);
  step('Cron dans workerd : tables créées, un message d’attente dans chacun des deux salons');

  /* 2. Engine Rooms : un message par hexagone puis les priorités en bas */
  const now = Date.now(), H = 36e5;
  const emo = Object.fromEntries(['k_pulse_violet', 'k_pulse_orange', 'k_pulse_rouge', 'k_point_gris', 'k_point_bleu', 'k_sablier', 'k_er', 'k_point_or', 'k_eclair',
    'k_fuel_diesel', 'k_fuel_petrol', 'k_fuel_coal'].map((nm, k) => [nm, `<${nm.startsWith('k_pulse') ? 'a' : ''}:${nm}:${100 + k}>`]));
  await q(`INSERT INTO engines (id, name, note, region, x, y, fuel, level, load, manual, updated_at, updated_by, created_at, created_by, ver) VALUES
    ('E1', 'ER pattern nord', '', 'Deadlands', 1, 1, 'diesel', 100, '{"obs":1,"gar":4}', -1, ${now - 2 * H}, 'd:1003', ${now - 48 * H}, 'd:1001', 0),
    ('E2', 'ER pattern sud', '', 'Deadlands', 2, 2, 'diesel', 2, '{"obs":1,"gar":4}', -1, ${now - 2 * H}, 'd:1003', ${now - 48 * H}, 'd:1001', 0),
    ('E3', 'ER de la gare', '', 'Callahan''s Passage', 3, 3, 'coal', 10, '{"s":{"storm":[4,0]}}', -1, ${now - 3 * H}, 'd:1003', ${now - 48 * H}, 'd:1001', 0)`);
  await q(`INSERT INTO meta (k, v, at) VALUES ('users', '${JSON.stringify([['d:1001', 'Kaelen', 'member'], ['d:1002', 'Recrue', 'pending'], ['d:1003', 'Ari', 'admin']])}', 0),
    ('war', '${JSON.stringify({ n: 120, active: true })}', 0), ('dcs:emo', '${JSON.stringify({ map: emo, miss: {} })}', ${now})`);
  const first = D.order[CE][0];
  D.calls = [];
  await cron();
  assert.equal(D.order[CE][0], first, 'message d’attente réutilisé');
  assert.deepEqual(heads(CE), ["## <:k_er:106> Callahan's Passage", '## <:k_er:106> Deadlands', '## <a:k_pulse_rouge:102> À remplir en priorité']);
  assert.match(texts(D.order[CE][1]), /<:k_point_or:107> \*\*ER pattern nord\*\* · <:k_fuel_diesel:109> Diesel · 0,36 L\/h/);
  assert.match(texts(D.order[CE][0]), /<a:k_pulse_rouge:102> \*\*ER de la gare\*\* · <:k_fuel_coal:111> Charbon · 8,3 charbon\/h\n-# <:k_sablier:105> Vide depuis <t:\d+:R> · 10 charbon saisis <t:\d+:R> par Ari/);
  assert.equal(D.calls.filter(c => /^(POST|PATCH) \/channels\/1460000000000000001/.test(c)).length, 3);
  step('Cron : message réutilisé pour le premier hexagone, 2 ajoutés en bas, priorités en bas');

  /* 3. clic signé : plein de deux Engine Rooms dans la vraie D1, réponse, puis salon mis à jour en arrière-plan */
  async function click(uid, cid, values) {
    const i = { type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: cid, component_type: values ? 3 : 2, values }, member: { user: { id: uid }, roles: [] } };
    const b = JSON.stringify(i), stamp = String(Math.floor(Date.now() / 1000));
    const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(stamp + b)));
    const r = await fetch(mf.url + '/discord', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } });
    return r.status;
  }
  const prev = await q("SELECT id, level, updated_at, updated_by, ver FROM engines WHERE id IN ('E2', 'E3') ORDER BY id");
  D.calls = []; D.eph = [];
  const t0 = Date.now();
  assert.equal(await click('1001', 'skr:er:prio:0', ['E3', 'E2']), 200);
  const rows = await q("SELECT id, level, updated_at, updated_by, ver, typeof(updated_at) AS t FROM engines WHERE id IN ('E2', 'E3') ORDER BY id");
  assert.deepEqual(rows.map(r => [r.level, r.updated_by, r.ver, r.t]), [[100, 'd:1001', 1, 'integer'], [200, 'd:1001', 1, 'integer']]);
  assert.ok(rows[0].updated_at >= t0 - 1000);
  const logs = await q("SELECT eid, ukey, pseudo, act, before, level, added, war FROM englog ORDER BY eid");
  assert.equal(logs.length, 2); assert.deepEqual(logs.map(l => [l.eid, l.ukey, l.pseudo, l.act, l.level, l.war]), [['E2', 'd:1001', 'Kaelen', 'full', 100, 120], ['E3', 'd:1001', 'Kaelen', 'full', 200, 120]]);
  assert.equal(logs[1].before, 0); assert.equal(logs[1].added, 200);
  assert.match(JSON.stringify(D.eph[0].body), /Plein noté · ER de la gare, ER pattern sud/);
  await waitFor(() => D.calls.some(c => c.startsWith('PATCH /channels/1460000000000000001')), 'salon mis à jour');
  assert.match(texts(D.order[CE][1]), /<:k_point_or:107> \*\*ER pattern sud\*\*/);
  step('clic dans workerd : signature Ed25519, plein de 2 Engine Rooms en un lot (journal gardé par la version), salon mis à jour après la réponse');

  /* 4. Annuler : niveaux, saisies et types remis, journal retiré */
  const undo = D.eph[0].body.components[0].components.find(c => c.type === 1).components[0].custom_id;
  D.calls = []; D.eph = [];
  assert.equal(await click('1001', undo), 200);
  const back = await q("SELECT id, level, updated_at, updated_by, typeof(updated_at) AS t FROM engines WHERE id IN ('E2', 'E3') ORDER BY id");
  assert.deepEqual(back.map(r => [r.level, r.updated_at, r.updated_by, r.t]), prev.map(r => [r.level, r.updated_at, r.updated_by, 'integer']));
  assert.equal((await q('SELECT COUNT(*) AS n FROM englog'))[0].n, 0);
  assert.match(JSON.stringify(D.eph[0].body), /Plein annulé · ER de la gare, ER pattern sud/);
  await waitFor(() => D.calls.some(c => c.startsWith('PATCH /channels/1460000000000000001')), 'salon remis');
  step('Annuler dans workerd : niveaux et saisies remis à l’identique (entiers), journal retiré, salon remis');

  /* 5. compte pas validé ; /ping */
  D.eph = [];
  assert.equal(await click('1002', 'skr:er:deadlands:0', ['E1']), 200);
  assert.match(JSON.stringify(D.eph[0].body), /réservé aux membres validés/);
  const ping = JSON.parse(await mf.raw('/ping', 'GET'));
  assert.equal(ping.data.rev, 10); assert.equal(ping.data.salon.engine.ready, true); assert.equal(ping.data.salon.engine.last.err, '');
  step('compte en attente refusé ; /ping : salon des Engine Rooms prêt, dernier passage sans erreur');
} finally {
  await mf.stop();
  srv.close();
}
console.log(`\n${ok} étapes, 0 échec (workerd)`);
