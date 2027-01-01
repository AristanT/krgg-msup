// Médailles Foxhole dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : reprise du wiki signée, proposer, réunion, annonce,
// membres du serveur au Cron, présents d'un salon vocal par une vraie connexion WebSocket, commande /médailles signée, image, /ping.
// Discord (API et gateway), site et script Google : petits serveurs locaux.
// Lancer : node worker/test/medailles-workerd.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { start } from './miniflare.mjs';
import { USERS, ROOT } from './common.mjs';

const { WebSocketServer } = createRequire(createRequire(path.join(ROOT, 'worker/package.json')).resolve('miniflare'))('ws');
const APP = '1580670637133795526', GUILD = '815567975603109909', J = 864e5, RANG = '844969020418687017', did = n => '90000' + String(n).padStart(4, '0');
const D = { vus: [], msgs: [], hooks: [], ident: null };
const mb = (id, nick, roles, o = {}) => ({ user: { id, username: 'u' + id, global_name: null, ...o }, nick, roles, joined_at: '2024-05-01T10:00:00.123000+00:00', avatar: null, flags: 0 });
const MEMBRES = [...Array.from({ length: 450 }, (_, k) => mb(String(1e6 + k), 'Foule é"\\ ' + k, [k % 9 ? '5' : RANG])), mb(did(1), '⊙ Mira | 米拉', [RANG])].sort((a, b) => Number(a.user.id) - Number(b.user.id));
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/site/')) { res.writeHead(200); return res.end(fs.readFileSync(path.join(ROOT, req.url.slice(6).replace(/\?.*$/, '')))); }
    const p = req.url.replace(/^\/api\/v10/, ''); D.vus.push(req.method + ' ' + p);
    if (p.startsWith('/webhooks/')) { D.hooks.push(JSON.parse(b)); return send({ id: '1' }); }
    if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
    if (p === `/applications/${APP}/emojis`) return send({ items: [] });
    if (p === `/guilds/${GUILD}/members/${APP}`) return send({ roles: [] });
    if (p === `/guilds/${GUILD}/roles`) return send([{ id: GUILD, permissions: '3072' }, { id: RANG, name: '1er classe ⊙', color: 9807270 }]);
    if (p === `/guilds/${GUILD}/channels`) return send([{ id: '90', name: 'annonces', type: 0, position: 1, permission_overwrites: [] }]);
    if (p.startsWith(`/guilds/${GUILD}/members?`)) { const q = new URL('http://x' + p).searchParams; return send(MEMBRES.filter(m => Number(m.user.id) > Number(q.get('after'))).slice(0, Number(q.get('limit')))); }
    if (p === '/channels/501') return send({ id: '501', name: 'Op 1', type: 2 });
    if (/^\/channels\/90\/messages/.test(p)) { D.msgs.push([req.method, JSON.parse(b)]); return send({ id: '77' }); }
    send({ message: 'inattendu ' + p }, 400);
  });
});
const wss = new WebSocketServer({ server: srv });
wss.on('connection', ws => {
  ws.on('message', x => { D.ident = JSON.parse(x); ws.send(JSON.stringify({ t: 'READY', s: 1, op: 0, d: { guilds: [{ id: GUILD, unavailable: true }] } }));
    ws.send(JSON.stringify({ t: 'GUILD_CREATE', s: 2, op: 0, d: { id: GUILD, name: 'x'.repeat(4e5), members: [mb(did(1), '⊙ Mira', [RANG]), mb('881', 'Musique', [], { bot: true })], voice_states: [{ user_id: did(1), channel_id: '501' }, { user_id: '881', channel_id: '501' }] } })); });
  ws.on('close', c => { D.ferme = c; });
  ws.send(JSON.stringify({ t: null, s: null, op: 10, d: { heartbeat_interval: 41250 } }));
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}`, now = Date.now(), users = Object.values(USERS).map(([, k, n, r]) => [k, n, r]);
const google = async (url, b) => { const q = JSON.parse(b), u = Object.values(USERS).find(x => x[0] === q.session);
  return JSON.stringify(q.action === 'logiWho' && u ? { ok: true, data: { key: u[1], war: { n: 143, active: true, start: now - 9 * J, faction: 'W' }, users } } : { ok: false, error: 'auth' }); };
const cle = () => crypto.generateKeyPairSync('ed25519'), pub = k => k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), WK = cle(), DK = cle();
const mf = await start({ KEY: 'cle', outbound: google, vars: { DISCORD_BOT_TOKEN: 'jeton', DISCORD_PUBLIC_KEY: pub(DK), DISCORD_API: base + '/api/v10', DISCORD_GATEWAY: base + '/gw', SITE_URL: base + '/site/', MEDAILLES: 'oui', MED_KEY: pub(WK) } });
let ok = 0, T = now;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const brut = async (qui, action, o = {}) => { T += 1000; return mf.raw('/', 'POST', JSON.stringify({ session: USERS[qui][0], action, ...o }), 0, T); };
const va = async (...a) => { const x = await brut(...a); assert.ok(!/\d\.0[,\]}]/.test(x), 'nombre à virgule : ' + x.slice(0, 200)); assert.ok(!x.includes('90000'), 'identifiant Discord'); const r = JSON.parse(x); assert.ok(r.ok, a[1] + ' ' + r.error); return r.data; };
const ping = async () => JSON.parse(await mf.raw('/ping', 'GET')).data;
try {
  const data = JSON.stringify({ by: [USERS.ari[1].slice(2), 'Ari'], l: [[did(1), 'Mira', now - 800 * J, ['combattant', 'medic']], ...Array.from({ length: 480 }, (_, k) => ['8' + String(k).padStart(17, '0'), 'Ancien ' + k, 0, ['combattant', 'marin', 'tankiste', 'builder', 'medic']])] });
  const wiki = s => mf.raw('/medailles', 'POST', JSON.stringify({ data, sig: s }), 0, T).then(JSON.parse), sig = crypto.sign(null, Buffer.from(crypto.createHash('sha256').update(data).digest('hex')), WK.privateKey).toString('hex');
  assert.equal((await wiki('00'.repeat(64))).error, 'forbidden'); assert.deepEqual((await wiki(sig)).data, { people: 481, given: 2402 }); assert.equal((await wiki(sig)).error, 'med_done'); step('reprise du wiki : 481 joueurs et 2 402 médailles en un appel');
  let l = await va('ari', 'medList'); const mira = l.people.find(p => p[1] === 'Mira')[0], autre = l.people.find(p => p[1] === 'Ancien 7')[0]; assert.equal(l.people.length, 482); assert.ok((await va('ari', 'medList', { v: l.v })).same);
  await va('ari', 'medProp', { to: [mira, autre], m: ['combattant', 'espion'], reason: 'Op' }); await va('kae', 'medProp', { to: [mira], m: ['combattant'], reason: 'Oui' }); await va('kae', 'medEdit', { pid: mira, m: 'espion', war: 143, reason: 'Aussi' });
  let r = await va('ari', 'medProp', { to: [autre], m: ['marin'] }); assert.equal((await va('ari', 'medUndo', { lot: r.lot })).n, 1); assert.equal((await va('ari', 'medRedo', { lot: r.lot })).n, 1); l = await va('ari', 'medList'); await va('ari', 'medOff', { ids: l.props.filter(p => p[2] === 'marin').map(p => p[0]) });
  assert.equal((await va('ari', 'medVote', { list: [[mira, 'combattant']], v: 'no', war: 143 })).n, 2); assert.equal((await va('ari', 'medVote', { list: [[mira, 'combattant']], v: 'yes', war: 143 })).n, 2); await va('kae', 'medVote', { list: [[mira, 'espion'], [autre, 'espion'], [autre, 'combattant']], v: 'yes', war: 143 });
  r = (await va('ari', 'medLog')).l; assert.deepEqual(r.map(x => x[3]), ['yes', 'yes', 'off', 'prop', 'prop', 'prop', 'prop', 'prop', 'wiki']); assert.deepEqual(r[1][4], [mira]); step('proposer, modifier, retirer, annuler, réunion, journal : nombres entiers partout');
  const s = await va('ari', 'medSalons'); assert.deepEqual(s, { l: [['90', 'annonces', '']], ch: '90' }); l = await va('ari', 'medList');
  r = await va('ari', 'medAnn', { war: 143, ch: '90', lang: 'both', by: 'm', msg: { fr: 'Merci', en: 'Thanks' }, ping: true, v: l.v }); assert.deepEqual([r.n, r.p], [4, 2]); assert.deepEqual(D.msgs.map(m => m[0]), ['POST', 'PATCH']); assert.ok(D.msgs[0][1].content.includes('War 143 medals')); assert.equal(D.msgs[1][1].flags, 32768);
  l = await va('kae', 'medList'); assert.deepEqual(l.props, []); assert.equal(l.people.find(p => p[0] === mira)[5].split(' ').length, 4); assert.equal(l.ann.n, 4); r = (await va('ari', 'medFiche', { pid: mira })).g; assert.equal(r.length, 4); assert.equal(r[0][6], 'reunion'); step('annonce : message puis boîte, fiches et propositions à jour');
  for (let k = 0; k < 14; k++) { T += 3e5; await mf.raw('/__cron', 'POST', '', 0, T); } l = await va('ari', 'medList'); assert.equal(l.ranks[8][0], '1er classe ⊙'); assert.equal(l.people.filter(p => p[1].startsWith('Foule')).length, 50); assert.deepEqual(l.people.find(p => p[0] === mira).slice(1, 5), ['⊙ Mira | 米拉', 8, Date.parse('2024-05-01T10:00:00Z'), 1]);
  let p = (await ping()); assert.equal(p.rev, 19); p = p.salon.med; assert.deepEqual([p.members, p.err, p.voix.ok, p.voix.presents, p.wiki, p.job], [MEMBRES.length, 0, true, 1, true, false]); step('Cron : gateway essayée, grades, 451 membres en deux pages');
  D.ident = null; r = await va('ari', 'medVoix'); assert.deepEqual(r.l, [['Op 1', [mira]]]); assert.equal(D.ident.d.token, 'jeton'); assert.equal(D.ident.d.intents, 129); await new Promise(f => setTimeout(f, 100)); assert.equal(D.ferme, 1000); step('salon vocal : vraie connexion WebSocket, message de 400 Ko, robots ignorés, connexion fermée');
  const body = JSON.stringify({ type: 2, application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { name: 'médailles' }, member: { user: { id: did(1), username: 'mira' }, nick: '⊙ Mira', roles: [RANG], joined_at: '2024-05-01T10:00:00Z' } }), st = String(Math.floor(T / 1000));
  const u = await fetch(mf.url + '/discord', { method: 'POST', body, headers: { 'x-test-now': String(T), 'X-Signature-Ed25519': crypto.sign(null, Buffer.from(st + body), DK.privateKey).toString('hex'), 'X-Signature-Timestamp': st } }); assert.equal(await u.text(), 'ok');
  const m = JSON.stringify(D.hooks.pop()); assert.match(m, /5 médailles/); assert.match(m, /Combattant ×2/); const im = new Uint8Array(await (await fetch(mf.url + /\/med\/[^"]+/.exec(m)[0])).arrayBuffer()); assert.deepEqual([im[0], im[1], im.at(-1)], [255, 216, 217]); assert.ok(im.length > 5000); if (process.env.OUT) fs.writeFileSync(process.env.OUT, im); step('/médailles signée : réponse et image (' + Math.round(im.length / 1024) + ' Ko)');
  console.log(`${ok} étapes, 0 échec`);
} finally { await mf.stop(); wss.close(); srv.close(); }
process.exit(0);
