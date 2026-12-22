// Salon Discord des stockpiles dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : requêtes SQL du refresh et
// d'Annuler (json_object, json_extract, RETURNING), signature Ed25519, Cron, réponse puis mise à jour du salon en arrière-plan.
// API Discord simulée par un petit serveur local. Lancer : node worker/test/salon-workerd.mjs
import assert from 'node:assert/strict';
import { flat } from './volets.mjs';
import http from 'node:http';
import { start } from './miniflare.mjs';

const APP = '1580670637133795526', GUILD = '815567975603109909', CH = '1450000000000000001';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);

/* ---------- Discord simulé ---------- */
const D = { msgs: new Map(), order: [], calls: [], eph: [], next: 9000 };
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
    if (m === 'GET') return send(D.order.slice().reverse().map(id => ({ id, author: { id: APP }, components: D.msgs.get(id).components })));
    if (m === 'POST') { const id = String(D.next++); D.msgs.set(id, body); D.order.push(id); return send({ id }); }
    if (!D.msgs.has(mm[2])) return send({ message: 'Unknown Message' }, 404);
    if (m === 'PATCH') { D.msgs.set(mm[2], body); return send({ id: mm[2] }); }
    if (m === 'DELETE') { D.msgs.delete(mm[2]); D.order = D.order.filter(x => x !== mm[2]); return send(null, 204); }
    send({ message: '?' }, 400);
  });
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const vars = { DISCORD_BOT_TOKEN: 'jeton', DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), STOCK_CHANNEL: CH,
  DISCORD_API: `http://127.0.0.1:${srv.address().port}/api/v10` };
const mf = await start({ KEY: 'cle', outbound: async () => null, vars });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const cron = () => mf.raw('/__cron', 'POST', '', 0, 0);
const texts = id => flat(D.msgs.get(id).components[0].components).filter(c => c.type === 10).map(c => c.content).join('\n');   // volets compris
const waitFor = async (f, what) => { for (let k = 0; k < 100; k++) { if (f()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('attendu : ' + what); };

try {
  /* 1. premier Cron, base vide : tables créées, message d'attente */
  await cron();
  assert.equal(D.order.length, 1); assert.match(texts(D.order[0]), /Aucun stockpile réservé/);
  step('Cron dans workerd : tables créées, message d’attente envoyé');

  /* 2. stockpiles réservés : le message d'attente devient le premier hexagone, les autres ajoutés en bas */
  const now = Date.now(), H = 36e5;
  const emo = Object.fromEntries(['k_pulse_violet', 'k_pulse_orange', 'k_pulse_rouge', 'k_point_gris', 'k_point_bleu', 'k_role_front', 'k_role_mid', 'k_role_back', 'k_role_farm',
    'k_bat_depot', 'k_bat_port', 'k_bat_avion', 'k_ville', 'k_sablier', 'k_caisse'].map((nm, k) => [nm, `<${nm.startsWith('k_pulse') ? 'a' : ''}:${nm}:${100 + k}>`]));
  const q = (s) => mf.query(s);
  await q(`INSERT INTO piles (id, pkey, hex, town, btype, name, code, at, role, creator, refresh_at, refresh_by) VALUES
    ('A1', 'a1', 'Deadlands', 'Abandoned Ward', 'StorageFacility', '01', '123456', ${now - 3 * H}, '', 'Vosk', ${now - 53 * H}, 'd:1003'),
    ('A2', 'a2', 'Deadlands', 'Abandoned Ward', 'StorageFacility', '02', '654321', ${now - 3 * H}, '', 'Mira', 0, ''),
    ('A3', 'a3', 'Deadlands', 'Abandoned Ward', 'Seaport', 'Public', '', ${now - 3 * H}, '', '', 0, ''),
    ('L1', 'l1', 'Callahan''s Passage', 'Lochan', 'Seaport', '01', '111111', ${now - 3 * H}, 'mid', 'Vosk', ${now - 20 * H}, 'd:1003'),
    ('R1', 'r1', 'Reaching Trail', 'Brodytown', 'AircraftDepot', '01', '222222', ${now - 30 * H}, 'back', '', ${now - 46 * H}, 'd:1003')`);
  await q("INSERT INTO hexes (norm, hex, role, at, upd_by) VALUES ('deadlands', 'Deadlands', 'front', 0, '')");
  await q(`INSERT INTO meta (k, v, at) VALUES ('users', '${JSON.stringify([['d:1001', 'Kaelen', 'member'], ['d:1002', 'Recrue', 'pending']])}', 0),
    ('dcs:emo', '${JSON.stringify({ map: emo, miss: {} })}', ${now})`);
  const first = D.order[0];
  D.calls = [];
  await cron();
  assert.equal(D.order[0], first, 'message d’attente réutilisé');
  assert.deepEqual(D.order.map(id => texts(id).split('\n')[0]), ['## <:k_role_back:107> Reaching Trail', "## <:k_role_mid:106> Callahan's Passage", '## <:k_role_front:105> Deadlands']);
  assert.match(texts(D.order[2]), /<a:k_pulse_rouge:102> \*\*01\*\* · <:k_bat_depot:109> Dépôt · `123456` · créé par Vosk/);
  assert.match(texts(D.order[0]), /<:k_bat_avion:111> Entrepôt à avions · `222222` · créateur inconnu/);
  assert.deepEqual(D.calls.filter(c => !c.startsWith('GET')), [`PATCH /channels/${CH}/messages/${first}`, `POST /channels/${CH}/messages`, `POST /channels/${CH}/messages`]);
  step('Cron : message réutilisé pour Reaching Trail, 2 messages ajoutés en bas, Deadlands (Front) en bas');

  /* 3. clic signé : refresh noté dans la vraie D1, réponse, puis salon mis à jour en arrière-plan */
  async function click(uid, cid, values) {
    const i = { type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: cid, component_type: values ? 3 : 2, values }, member: { user: { id: uid }, roles: [] } };
    const b = JSON.stringify(i), stamp = String(Math.floor(Date.now() / 1000));
    const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(stamp + b)));
    const r = await fetch(mf.url + '/discord', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } });
    return r.status;
  }
  const prev = (await q("SELECT id, refresh_at, refresh_by FROM piles WHERE id IN ('A1', 'A2') ORDER BY id"));
  D.calls = []; D.eph = [];
  const t0 = Date.now();
  assert.equal(await click('1001', 'skr:deadlands:0', ['A1', 'A2', 'A3']), 200);
  const rows = await q("SELECT id, refresh_at, refresh_by, refresh_prev, ver FROM piles WHERE id IN ('A1', 'A2', 'A3') ORDER BY id");
  assert.equal(rows[0].refresh_by, 'd:1001'); assert.equal(rows[1].refresh_by, 'd:1001'); assert.ok(rows[0].refresh_at >= t0 - 1000);
  assert.equal(rows[2].refresh_by, '', 'Public jamais noté');
  assert.equal(rows[0].refresh_prev, JSON.stringify({ at: prev[0].refresh_at, by: prev[0].refresh_by }));
  assert.equal(rows[1].refresh_prev, '{"at":0,"by":""}');
  assert.equal(rows[0].ver, 1);
  assert.match(JSON.stringify(D.eph[0].body), /Refresh noté · Abandoned Ward 01, Abandoned Ward 02/);
  await waitFor(() => D.calls.some(c => c.startsWith('PATCH /channels/')), 'salon mis à jour');
  assert.match(texts(D.order[2]), /<a:k_pulse_violet:100> \*\*01\*\*/);
  step('clic dans workerd : signature Ed25519, refresh en une requête (json_object, RETURNING), Public ignoré, salon mis à jour après la réponse');

  /* 4. Annuler : minuteurs remis exactement (json_extract), même type de nombre */
  const undo = D.eph[0].body.components[0].components.find(c => c.type === 1).components[0].custom_id;
  D.calls = []; D.eph = [];
  assert.equal(await click('1001', undo), 200);
  const back = await q("SELECT id, refresh_at, refresh_by, refresh_prev, typeof(refresh_at) AS t FROM piles WHERE id IN ('A1', 'A2') ORDER BY id");
  assert.deepEqual(back.map(r => [r.refresh_at, r.refresh_by, r.refresh_prev, r.t]), prev.map(r => [r.refresh_at, r.refresh_by, '', 'integer']));
  assert.match(JSON.stringify(D.eph[0].body), /Refresh annulé · Abandoned Ward 01, Abandoned Ward 02/);
  await waitFor(() => D.calls.some(c => c.startsWith('PATCH /channels/')), 'salon remis');
  step('Annuler dans workerd : minuteurs remis à l’identique (entiers), salon remis');

  /* 5. compte pas validé ; /ping */
  D.eph = [];
  assert.equal(await click('1002', 'skr:deadlands:0', ['A1']), 200);
  assert.match(JSON.stringify(D.eph[0].body), /réservé aux membres validés/);
  const ping = JSON.parse(await mf.raw('/ping', 'GET'));
  assert.equal(ping.data.rev, 10); assert.equal(ping.data.salon.ready, true); assert.equal(ping.data.salon.last.err, '');
  step('compte en attente refusé ; /ping : salon prêt, dernier passage sans erreur');
} finally {
  await mf.stop();
  srv.close();
}
console.log(`\n${ok} étapes, 0 échec (workerd)`);
