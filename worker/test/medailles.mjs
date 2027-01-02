// Banc de test des médailles Foxhole (worker/src/medailles.js, salon-med.js, med-image.js) : le Worker dans Node (base D1 simulée), API et
// gateway Discord simulées. Reprise du wiki (signature, une seule fois) ; droits ; proposer, donner, modifier, retirer, annuler, remettre ;
// réunion ; journal ; annonce (préparation, envoi, pannes, longue annonce finie par le Cron) ; membres du serveur relus par le Cron ;
// commandes /médailles et /setmédailles avec leurs clics ; image ; rien de secret ni d'identifiant Discord envoyé au site.
// Lancer : node worker/test/medailles.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { d1 } from './d1.mjs';
import { USERS, ROOT, KEY, SITE, commandesDiscord } from './common.mjs';

const worker = (await import('../src/index.js')).default;
const { schema } = await import('../src/db.js');
const { sha256 } = await import('../src/util.js');
const { RANK_IDS } = await import('../src/medailles.js');
const { parties, tableau } = await import('../src/salon-med.js');
const C = await import('../../js/medcalc.js');
const MED = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/medailles.json'), 'utf8'));
const API = 'http://discord.test/api/v10', GW = 'http://gateway.test/', CDN = 'http://photos.test', APP = '1580670637133795526', GUILD = '815567975603109909', MIN = 6e4, H = 36e5, J = 864e5;
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
let T = Date.parse('2026-12-31T20:00:00Z');
Date.now = () => T;
const muet = console.error; console.error = () => {}; console.warn = () => {};   // pannes voulues

/* ---------- Discord simulé ---------- */
const DS = { calls: [], msgs: new Map(), emo: [], next: 7000, down: {}, membres: [], roles: [], voix: null, hooks: [], corps: [], cmd: commandesDiscord() };
const res = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const G9 = ['Foxhole GM ⁂', 'Officer FOX ✬', 'Adjudant-chef ≣', 'Adjudant ∷', 'Sergent-chef ≡', 'Sergent ⊟', 'Caporal-chef ◉', 'Caporal ◎', '1er classe ⊙'];
DS.roles = [{ id: GUILD, name: '@everyone', color: 0, permissions: '3072' }, { id: '11', name: 'bot', color: 0, permissions: '0' }, ...RANK_IDS.map((id, k) => ({ id, name: G9[k], color: 1000 + k, permissions: '0' }))];
const chan = (id, name, o = {}) => ({ id, name, type: 0, position: 1, parent_id: null, permission_overwrites: [], ...o });
DS.salons = [chan('9', 'FOXHOLE', { type: 4, position: 3 }), chan('90', 'annonces', { type: 5, position: 0 }), chan('91', 'annonces-fox', { parent_id: '9', position: 0 }), chan('92', 'général', { parent_id: '9', position: 1 }),
  chan('93', 'secret', { permission_overwrites: [{ id: GUILD, allow: '0', deny: '1024' }] }), chan('94', 'forum', { type: 15 }), chan('501', 'Op 1', { type: 2 }), chan('502', 'Détente', { type: 2 })];
const down = k => { if (DS.down[k] > 0) { DS.down[k]--; return true; } return false; };
class FauxWs {
  constructor() { this.h = {}; this.sent = []; }
  addEventListener(k, f) { this.h[k] = f; }
  dit(o) { queueMicrotask(() => this.h.message && this.h.message({ data: JSON.stringify(o) })); }
  accept() { this.dit({ t: null, s: null, op: 10, d: { heartbeat_interval: 41250 } }); }
  send(x) {
    const o = JSON.parse(x); DS.identify = o;
    if (down('gateway')) return this.h.close({ code: 4004 });
    this.dit({ t: 'READY', s: 1, op: 0, d: { v: 10, user: { id: APP }, guilds: [{ id: GUILD, unavailable: true }], x: 'y'.repeat(2500) } });
    this.dit({ t: 'GUILD_CREATE', s: 2, op: 0, d: { id: GUILD, name: 'KRGG "[test]', threads: [{ member: { user_id: 'z' } }], channels: DS.salons, ...DS.voix } });
  }
  close(c) { DS.ferme = c; }
}
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url === GW) { assert.equal(init.headers.Upgrade, 'websocket'); DS.calls.push('WS'); return { status: 101, webSocket: new FauxWs() }; }
  if (url.startsWith(SITE)) { DS.calls.push('SITE ' + m + ' ' + url.slice(SITE.length)); if (DS.pas) return new Response('', { status: 404 }); const f = path.join(ROOT, url.slice(SITE.length).replace(/\?.*$/, '')); return fs.existsSync(f) ? new Response(new Uint8Array(fs.readFileSync(f))) : new Response('', { status: 404 }); }
  if (url.startsWith(CDN)) { DS.calls.push('CDN ' + url.slice(CDN.length)); return DS.cdn ? DS.cdn() : new Response('RIFF', { headers: { 'Content-Type': 'image/webp' } }); }
  assert.ok(url.startsWith(API), 'adresse inattendue : ' + url);
  const full = url.slice(API.length), p = full.replace(/\?.*$/, ''); DS.calls.push(m + ' ' + full);
  if (p.startsWith('/webhooks/')) { DS.hooks.push([m, p.endsWith('@original') ? 'original' : 'suite', body]); return res({ id: '1' }); }
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (p === `/applications/${APP}/emojis`) { if (m === 'GET') return res({ items: DS.emo }); const e = { name: body.name, id: String(DS.next++), animated: false }; DS.emo.push(e); return res(e, 201); }
  if (p.startsWith(`/applications/${APP}/guilds/${GUILD}/commands`)) { const [c, x] = DS.cmd.rep(m, full, body); return res(x, c); }
  if (p === `/guilds/${GUILD}/members/${APP}`) return res({ roles: ['11'] });
  if (p === `/guilds/${GUILD}/roles`) return res(DS.roles);
  if (p === `/guilds/${GUILD}/channels`) return res(DS.salons);
  if (p === `/guilds/${GUILD}/members`) { if (down('membres')) return res({ message: 'Missing Access' }, 403); const q = new URLSearchParams(full.split('?')[1]), a = BigInt(q.get('after')), l = Number(q.get('limit')); return res(DS.membres.filter(x => BigInt(x.user.id) > a).slice(0, l)); }
  const g = new RegExp(`^/guilds/${GUILD}/members/(\\d+)$`).exec(p); if (g) { const x = DS.membres.find(y => y.user.id === g[1]); return x ? res(x) : res({ message: 'Unknown Member' }, 404); }
  const c = /^\/channels\/(\d+)(?:\/messages(?:\/(\d+))?)?$/.exec(p); assert.ok(c, 'route inattendue : ' + p);
  if (m === 'GET') return res(DS.salons.find(x => x.id === c[1]) || {});
  DS.corps.push([m, body]);
  if (m === 'POST') { if (down('post')) return res({ message: 'panne' }, DS.code || 500); if (down('frein')) return res({ retry_after: 30 }, 429); const id = String(DS.next++); DS.msgs.set(id, { ch: c[1], ...body }); assert.ok(body.content.length <= 2000 && body.nonce.length <= 25 && body.enforce_nonce); return res({ id }); }
  if (m === 'PATCH') { if (down('patch')) return res({ message: 'panne' }, DS.code || 500); if (down('frein2')) return res({ retry_after: 30 }, 429); DS.msgs.set(c[2], { ch: c[1], ...body }); return res({ id: c[2] }); }
  if (m === 'DELETE') { DS.msgs.delete(c[2]); return new Response(null, { status: 204 }); }
};

/* ---------- Worker ---------- */
const RAW = d1(), Q = { n: 0, casse: '' };
const vu = sql => { if (Q.casse && sql.includes(Q.casse)) throw new Error('D1 en panne'); };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)), all: async () => (Q.n++, vu(st.sql), st.all()), run: async () => (Q.n++, vu(st.sql), st.run()), first: async c => (Q.n++, vu(st.sql), st.first(c)) });
const DB = { prepare: q => wrapSt(RAW.prepare(q)), batch: async l => { Q.n++; l.forEach(s => vu(s.sql)); return RAW.batch(l.map(s => s._st)); } };
const paire = () => crypto.generateKeyPairSync('ed25519'), pub = k => k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
const WK = paire(), DK = paire();
const env = { DB, LOGI_KEY: KEY, DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_PUBLIC_KEY: pub(DK), DISCORD_API: API, DISCORD_GATEWAY: GW, DISCORD_CDN: CDN, MEDAILLES: 'oui', MED_KEY: pub(WK) };
await schema(env);
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
await sql("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)", JSON.stringify(Object.values(USERS).map(([, k, n, r]) => [k, n, r])));
await sql("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0)", JSON.stringify({ n: 143, active: true, start: T - 20 * J, faction: 'W' }));
const net = () => { DS.calls = []; DS.hooks = []; DS.corps = []; Q.n = 0; };
const limites = () => { assert.ok(DS.calls.length <= 50, `appels réseau : ${DS.calls.length}`); assert.ok(Q.n <= 45, `requêtes D1 : ${Q.n}`); };
const post = async (p, body, h = {}) => { net(); const r = await worker.fetch(new Request('http://krgg-api.test' + p, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: h }), env); limites(); return r; };
async function api(qui, action, body = {}) {
  const [sid, cle] = USERS[qui];
  await sql('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?) ON CONFLICT (h) DO UPDATE SET at = excluded.at', await sha256(sid), cle, T);
  T += 1000;
  const x = await (await post('/', { session: sid, action, ...body })).text();
  assert.ok(!/90000\d{4}|"d:|882630896421863524/.test(x), 'identifiant Discord envoyé au site : ' + action);
  return JSON.parse(x);
}
const va = async (qui, a, b) => { const r = await api(qui, a, b); assert.ok(r.ok, a + ' ' + r.error); return r.data; };
const non = async (qui, a, b, err) => { const r = await api(qui, a, b); assert.equal(r.error, err, a); };
async function cron(min = 5) { T += min * MIN; const w = []; net(); await worker.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w); limites(); return DS.calls; }
const ping = async () => (await (await worker.fetch(new Request('http://krgg-api.test/ping'), env)).json()).data;

/* ---------- 1) reprise du wiki ---------- */
const did = n => '90000' + String(n).padStart(4, '0');
const WIKI = { by: [USERS.ari[1].slice(2), 'Ari'], l: [[did(1), 'Mira', T - 3 * 365.25 * J - J, ['combattant', 'tankiste', 'an3'].slice(0, 2)], [did(2), 'Dunmore', T - 100 * J, ['combattant']], [did(3), 'Parti', 0, ['medic', 'marin']], [USERS.mira[1].slice(2), 'Mira', T - 900 * J, ['medic', 'builder']]] };
const data = JSON.stringify(WIKI), signe = (d, k = WK) => crypto.sign(null, Buffer.from(crypto.createHash('sha256').update(d).digest('hex')), k.privateKey).toString('hex');
const wiki = async (d, s) => (await post('/medailles', { data: d, sig: s })).json();
for (const [d, s] of [[data, signe(data, DK)], [data, crypto.sign(null, Buffer.from(data), WK.privateKey).toString('hex')], [data + ' ', signe(data)], [data, ''], [data, 'zz']]) assert.equal((await wiki(d, s)).error, 'forbidden');
let r = await wiki(data, signe(data)); assert.deepEqual(r, { ok: true, data: { people: 4, given: 7 } });
assert.equal((await wiki(data, signe(data))).error, 'med_done'); assert.equal((await sql('SELECT COUNT(*) AS n FROM med_given'))[0].n, 7);
step('reprise du wiki : signature obligatoire, une seule fois, 4 joueurs et 7 médailles');

/* ---------- 2) droits et lecture ---------- */
for (const a of ['medList', 'medLog', 'medFiche', 'medProp', 'medEdit', 'medOff', 'medUndo', 'medRedo', 'medTake', 'medVote', 'medNote', 'medSalons', 'medVoix', 'medAnn']) { await non('vosk', a, { pid: 1, to: [1], m: ['medic'] }, 'forbidden'); assert.ok(!(await api('rec', a)).ok); }
await non('ari', 'medTruc', {}, 'unknown_action');
let l = await va('ari', 'medList'); const N = Object.fromEntries(l.people.map(p => [p[1] + (p[5].includes('builder') ? '2' : ''), p[0]]));
assert.equal(l.people.length, 5); assert.equal(l.me, N.Ari); assert.deepEqual(l.props, []); assert.equal(l.ann, null); assert.equal(l.people.find(p => p[0] === N.Mira)[5], 'combattant tankiste');
assert.deepEqual(await va('ari', 'medList', { v: l.v }), { same: true, v: l.v }); assert.ok((await va('kae', 'medList', { v: l.v })).same); assert.ok((await va('kae', 'medList')).people.some(p => p[1] === 'Kaelen'));
r = await va('mira', 'medMine'); assert.deepEqual(r.g.map(x => x[0]), ['medic', 'builder']); assert.equal(r.p[1], 'Mira'); assert.equal((await va('vosk', 'medMine')).p, null);
r = await va('ari', 'medFiche', { pid: N.Mira }); assert.deepEqual(r.g.map(x => [x[1], x[6]]), [['tankiste', 'wiki'], ['combattant', 'wiki']]);
r = await va('ari', 'medLog'); assert.deepEqual(r.l.map(x => [x[2], x[3], x[6]]), [[N.Ari, 'wiki', '4 7']]);
step('officiers seulement ; un membre ne voit que sa fiche ; liste rendue seulement si elle a changé');

/* ---------- 3) proposer ---------- */
const P = async () => (await va('ari', 'medList')).props, liste = async () => (await P()).map(p => [p[1], p[2], p[3], p[4], p[7]]);
const kae = (await sql("SELECT pid FROM med_people WHERE name = 'Kaelen'"))[0].pid; N.Kaelen = kae;
r = await va('ari', 'medProp', { to: [N.Mira, N.Dunmore, N.Dunmore], m: ['combattant'], reason: '  Op du 28 ' }); assert.equal(r.n, 2); assert.equal(r.again, 0); const lot1 = r.lot;
assert.deepEqual(await liste(), [[N.Mira, 'combattant', 'Op du 28', N.Ari, 'wait'], [N.Dunmore, 'combattant', 'Op du 28', N.Ari, 'wait']]);
{ // déjà proposée par lui : rien de neuf au journal ; raison changée : une ligne à part, qui reste quand l'action est annulée ; en partie neuve : seulement les nouveaux joueurs
  const J = async () => (await va('ari', 'medLog')).l, j0 = (await J()).length;
  r = await va('ari', 'medProp', { to: [N.Mira], m: ['combattant'], reason: '' }); assert.deepEqual([r.n, r.again], [1, 1]); assert.equal((await liste())[0][2], 'Op du 28'); assert.equal((await J()).length, j0);
  await va('ari', 'medProp', { to: [N.Mira], m: ['combattant'], reason: 'Op du 28' }); assert.equal((await J()).length, j0);
  r = await va('ari', 'medProp', { to: [N.Mira, N.Dunmore], m: ['combattant', 'pirate'], reason: 'Op du 29' }); assert.deepEqual([r.n, r.again], [4, 2]); let l = await J(); assert.deepEqual(l.slice(0, 2).map(x => [x[3], x[4].length, x[5]]).sort(), [['edit', 2, 'combattant'], ['prop', 2, 'pirate']]);
  await va('ari', 'medUndo', { lot: r.lot }); l = await J(); assert.deepEqual([l.length, l[0][3], l[0][5]], [j0 + 1, 'edit', 'combattant']); await va('ari', 'medProp', { to: [N.Mira, N.Dunmore], m: ['combattant'], reason: 'Op du 28' });
}
await va('ari', 'medProp', { to: [N.Mira], m: ['combattant'], reason: 'Mieux' }); assert.equal((await liste())[0][2], 'Mieux'); assert.equal((await P()).length, 2);
await va('kae', 'medProp', { to: [N.Mira], m: ['combattant', 'medic'], reason: 'Aussi' }); assert.equal((await P()).length, 4); assert.ok((await P()).every(p => p[8] === 143 && p[6] === 'site'));
for (const b of [{ to: [N.Mira], m: ['an3'] }, { to: [N.Mira], m: ['truc'] }, { to: [N.Mira], m: [] }, { to: [N.Mira] }]) await non('ari', 'medProp', b, 'med_medal');
for (const to of [[], ['x'], [0], [1.5], Array.from({ length: C.MAX_TO + 1 }, (_, i) => i + 1), null]) await non('ari', 'medProp', { to, m: ['medic'] }, 'invalid_number');
const j0 = (await va('ari', 'medLog')).l.length; await non('ari', 'medProp', { to: [999], m: ['medic'] }, 'med_nobody'); await non('ari', 'medProp', { to: [N.Mira], m: ['medic'], reason: 'x'.repeat(201) }, 'invalid_text'); assert.equal((await va('ari', 'medLog')).l.length, j0);
step('proposer : plusieurs joueurs, plusieurs médailles, deux officiers ; la reproposer ne change que la raison ; refus sans trace');
await va('ari', 'medEdit', { pid: N.Mira, m: 'medic', war: 143, reason: 'Vue en action' }); assert.deepEqual((await liste()).filter(p => p[1] === 'medic').map(p => [p[2], p[3]]), [['Aussi', kae], ['Vue en action', N.Ari]]);
await va('kae', 'medEdit', { pid: N.Mira, m: 'medic', war: 143, reason: '' }); assert.deepEqual((await liste()).filter(p => p[1] === 'medic').map(p => p[2]), ['', 'Vue en action']); await non('ari', 'medEdit', { pid: N.Dunmore, m: 'medic', war: 143, reason: 'x' }, 'med_gone');
assert.deepEqual((await va('ari', 'medLog')).l.slice(0, 2).map(x => [x[2], x[3], x[4], x[5]]), [[kae, 'edit', [N.Mira], 'medic'], [N.Ari, 'prop', [N.Mira], 'medic']]); step('modifier : sa raison seulement ; sur celle d’un autre, la sienne s’ajoute');

/* ---------- 4) retirer, annuler, remettre, donner ---------- */
const ids = async m => (await P()).filter(p => p[2] === m).map(p => p[0]);
r = await va('ari', 'medOff', { ids: await ids('medic') }); assert.equal((await ids('medic')).length, 0); assert.deepEqual((await va('ari', 'medLog')).l[0].slice(2, 6), [N.Ari, 'off', [N.Mira], 'medic']);
await va('ari', 'medNote', { lot: r.lot, reason: 'Mauvais joueur' }); assert.equal((await va('ari', 'medLog')).l[0][6], 'Mauvais joueur');
assert.equal((await va('ari', 'medUndo', { lot: r.lot })).n, 2); assert.equal((await ids('medic')).length, 2); assert.notEqual((await va('ari', 'medLog')).l[0][3], 'off'); assert.equal((await va('ari', 'medUndo', { lot: r.lot })).n, 0);
await non('ari', 'medOff', { ids: [9999] }, 'med_gone'); await non('ari', 'medUndo', { lot: "x' OR 1" }, 'invalid_text');
r = await va('ari', 'medProp', { to: [N.Dunmore], m: ['marin', 'espion'] }); let a = (await va('ari', 'medLog')).l.length; assert.equal((await va('ari', 'medUndo', { lot: r.lot })).n, 2); assert.equal((await va('ari', 'medLog')).l.length, a - 2); assert.equal((await va('ari', 'medRedo', { lot: r.lot })).n, 2); assert.equal((await ids('marin')).length, 1); await va('ari', 'medUndo', { lot: r.lot });
step('retirer (avec commentaire), annuler, remettre : propositions et journal suivent');
r = await va('ari', 'medProp', { to: [N.Dunmore], m: ['war114'], reason: 'Oubliée', now: 1 }); let f = (await va('ari', 'medFiche', { pid: N.Dunmore })).g; assert.deepEqual(f[0].slice(1).filter((x, k) => k !== 1), ['war114', 143, N.Ari, 'Oubliée', 'direct']); assert.equal((await va('ari', 'medLog')).l[0][3], 'give');
let t = await va('kae', 'medTake', { gid: f[0][0] }); assert.equal((await va('ari', 'medFiche', { pid: N.Dunmore })).g.length, 1); await non('kae', 'medTake', { gid: f[0][0] }, 'med_gone'); await va('kae', 'medUndo', { lot: t.lot }); assert.equal((await va('ari', 'medFiche', { pid: N.Dunmore })).g.length, 2);
assert.equal((await va('ari', 'medUndo', { lot: r.lot })).n, 1); assert.equal((await va('ari', 'medFiche', { pid: N.Dunmore })).g.length, 1); assert.equal((await va('ari', 'medRedo', { lot: r.lot })).n, 1); step('donner sans réunion, retirer une médaille donnée, annuler les deux');

/* ---------- 5) réunion ---------- */
await va('ari', 'medProp', { to: [N.Dunmore], m: ['medic', 'tankiste'], reason: 'T' });
const vote = (list, v, qui = 'ari') => va(qui, 'medVote', { list, v, war: 143 }), etat = async () => Object.fromEntries((await P()).map(p => [p[1] + p[2] + p[4], p[7]]));
assert.equal((await vote([[N.Mira, 'combattant']], 'yes')).n, 2); assert.equal((await vote([[N.Mira, 'combattant']], 'yes', 'kae')).n, 0); await vote([[N.Mira, 'combattant']], 'no'); await vote([[N.Mira, 'combattant']], 'wait'); await vote([[N.Mira, 'combattant']], 'yes');
let e = await etat(); assert.equal(e[N.Mira + 'combattant' + N.Ari], 'yes'); assert.equal(e[N.Mira + 'combattant' + kae], 'yes'); assert.equal((await va('ari', 'medLog')).l.filter(x => ['yes', 'no'].includes(x[3])).length, 1);
await vote([[N.Dunmore, 'medic']], 'no'); await vote([[N.Mira, 'medic'], [N.Dunmore, 'combattant'], [N.Dunmore, 'tankiste']], 'yes', 'kae'); assert.ok((await P()).every(p => p[7] !== 'wait'));
r = (await va('ari', 'medLog')).l[0]; assert.deepEqual([r[3], r[4], r[5], r[8]], ['yes', [[N.Mira, 'medic'], [N.Dunmore, 'combattant'], [N.Dunmore, 'tankiste']], '', 143]);
for (const b of [{ list: [], v: 'yes' }, { list: [[N.Mira, 'medic']], v: 'peut-être' }, { list: [[N.Mira, 'an2']], v: 'yes' }]) await non('ari', 'medVote', b, 'invalid_text'); await non('ari', 'medVote', { list: [[N.Mira, 'espion']], v: 'yes', war: 143 }, 'med_gone'); await non('ari', 'medVote', { list: [[N.Mira, 'medic']], v: 'no', war: 142 }, 'med_gone'); await non('ari', 'medVote', { list: [[N.Mira, 'medic']], v: 'no' }, 'invalid_number');
await va('ari', 'medEdit', { pid: N.Dunmore, m: 'tankiste', war: 143, reason: 'Équipage' }); await va('kae', 'medEdit', { pid: N.Dunmore, m: 'tankiste', war: 143, reason: 'Oui' }); e = await etat(); assert.equal(e[N.Dunmore + 'tankiste' + kae], 'yes');
step('réunion : une décision pour tous les officiers d’une même proposition, changée ou annulée ; le journal garde la dernière ; un lot, une ligne');

/* ---------- 6) annonce ---------- */
r = await va('ari', 'medSalons'); assert.deepEqual(r.l.map(x => x[1]), ['annonces', 'annonces-fox', 'général']); assert.equal(r.ch, '91'); assert.equal(DS.calls.length, 3); await va('ari', 'medSalons'); assert.equal(DS.calls.length, 0);
const ann = async (o = {}) => ({ war: 143, ch: '91', lang: 'fr', by: 'j', msg: { fr: 'Merci à tous !', en: 'Thanks' }, ping: true, v: (await va('ari', 'medList')).v, ...o });
await non('ari', 'medAnn', await ann({ ch: '93' }), 'med_channel'); await non('ari', 'medAnn', await ann({ war: 142 }), 'med_nothing'); await non('ari', 'medAnn', await ann({ v: '1' }), 'med_changed'); await non('ari', 'medAnn', await ann({ msg: { fr: 'x'.repeat(C.MAX_MSG + 1) } }), 'invalid_text');
const avant = JSON.stringify(await sql('SELECT * FROM med_given')) + JSON.stringify(await sql('SELECT * FROM med_props')); const intact = async () => assert.equal(JSON.stringify(await sql('SELECT * FROM med_given')) + JSON.stringify(await sql('SELECT * FROM med_props')), avant);
DS.down.post = 1; await non('ari', 'medAnn', await ann(), 'discord_down'); await intact(); DS.down.post = 1; DS.code = 403; await non('ari', 'medAnn', await ann(), 'discord_denied'); DS.code = 0; await intact(); assert.equal(DS.msgs.size, 0);
Q.casse = 'INSERT INTO med_given'; await non('ari', 'medAnn', await ann(), 'server'); Q.casse = ''; await intact(); assert.equal(DS.msgs.size, 0); assert.ok(DS.calls.some(c => c.startsWith('DELETE')));
step('annonce refusée (salon, version, message), Discord ou base en panne : rien sur les fiches, aucun message laissé');
await sql('UPDATE med_people SET here = 1 WHERE pid = ?', N.Mira);
await va('kae', 'medProp', { to: [N.Dunmore], m: ['combattant'], reason: 'Trop tard' }); r = await va('ari', 'medAnn', await ann()); assert.deepEqual([r.n, r.p], [4, 2]); assert.equal(DS.msgs.size, 1); assert.match(r.url, /channels\/815567975603109909\/91\/\d+$/);
const [envoi, boite] = DS.corps; assert.equal(envoi[0], 'POST'); assert.equal(envoi[1].content, `## Médailles de la guerre 143\n-# 4 médailles remises à 2 joueurs\nMerci à tous !\n**Dunmore** : Combattant, Tankiste\n<@${did(1)}> : Combattant, Médic`); assert.deepEqual(envoi[1].allowed_mentions, { parse: [], users: [did(1)] });
assert.deepEqual([boite[0], boite[1].content, boite[1].embeds, boite[1].flags], ['PATCH', null, [], 1 << 15]); const kids = boite[1].components[0].components; assert.deepEqual(kids.map(k => k.type), [12, 10, 14, 10, 14, 1]); assert.equal(kids[5].components[0].url, SITE + '#/medailles/moi');
l = await va('ari', 'medList'); assert.deepEqual(l.props, []); assert.equal(l.people.find(p => p[0] === N.Mira)[5].split(' ').sort().join(), 'combattant,combattant,medic,tankiste'); assert.equal(l.ann.n, 4); assert.equal(l.ann.name, 'annonces-fox');
f = (await va('ari', 'medFiche', { pid: N.Mira })).g; assert.deepEqual(f.slice(0, 2).map(x => [x[1], x[3], x[4], x[5], x[6]]), [['medic', 143, kae, 'Vue en action', 'reunion'], ['combattant', 143, N.Ari, 'Mieux', 'reunion']]);
assert.deepEqual((await sql('SELECT state, COUNT(*) AS n FROM med_props GROUP BY state ORDER BY state')).map(x => [x.state, x.n]), [['given', 8], ['off', 4], ['ref', 1]]);
r = (await va('kae', 'medLog')).l[0]; assert.deepEqual([r[2], r[3], r[4].length, r[6]], [N.Ari, 'ann', 4, '#annonces-fox']); await non('ari', 'medAnn', await ann(), 'med_nothing'); assert.equal((await va('ari', 'medSalons')).ch, '91'); assert.equal((await va('mira', 'medMine')).g.length, 2);
step('annonce envoyée : message simple avec mentions, puis boîte ; fiches, propositions et journal à jour ; premier officier, première raison donnée');

// guerre suivante lancée avant la réunion de la précédente : la même médaille se propose encore, et chaque guerre décide la sienne
const guerre = n => sql("UPDATE meta SET v = ? WHERE k = 'war'", JSON.stringify({ n, active: true, start: T - 20 * J, faction: 'W' })), deux = async () => (await va('ari', 'medList')).props.map(x => [x[8], x[3], x[7]]).sort((x, y) => x[0] - y[0]);
await va('ari', 'medProp', { to: [N.Dunmore], m: ['medic'], reason: 'Avant' }); await guerre(144); r = await va('ari', 'medProp', { to: [N.Dunmore], m: ['medic'], reason: 'Après' }); assert.equal(r.again, 0); assert.equal((await vote([[N.Dunmore, 'medic']], 'yes')).n, 1);
await va('ari', 'medEdit', { pid: N.Dunmore, m: 'medic', war: 144, reason: 'Encore' }); assert.deepEqual(await deux(), [[143, 'Avant', 'yes'], [144, 'Encore', 'wait']]);
await va('ari', 'medOff', { ids: (await va('ari', 'medList')).props.map(x => x[0]) }); await guerre(143); step('deux guerres à la fois : la même médaille proposée dans chacune, décidée et modifiée à part');

/* ---------- 7) longue annonce, Discord qui freine ---------- */
await sql("INSERT INTO med_people (did, name, rank, here) SELECT '7000' || value, 'Joueur_' || value, 7, 1 FROM json_each(?)", JSON.stringify(Array.from({ length: 95 }, (_, k) => k + 100)));
const tous = (await sql("SELECT pid FROM med_people WHERE name LIKE 'Joueur_%'")).map(x => x.pid); await va('ari', 'medProp', { to: tous, m: ['combattant', 'tankiste', 'artilleur'], reason: 'Op' });
await vote(tous.flatMap(p => ['combattant', 'tankiste', 'artilleur'].map(m => [p, m])), 'yes'); DS.msgs.clear(); DS.down.frein2 = 3;
r = await va('kae', 'medAnn', await ann({ lang: 'both', by: 'j' })); assert.equal(r.n, 285); assert.equal(DS.msgs.size, 1); assert.ok([...DS.msgs.values()][0].content.includes('War 143 medals')); assert.equal((await ping()).salon.med.job, true); await non('kae', 'medAnn', await ann(), 'busy');
DS.down = {}; await cron(); const M = [...DS.msgs.values()]; assert.ok(M.length > 3); assert.ok(M.every(m => m.flags === 1 << 15 && m.content === null)); assert.equal((await ping()).salon.med.job, false);
const txt = M.map(m => m.components[0].components.filter(k => k.type === 10).map(k => k.content).join('')); assert.ok(txt.every(x => x.length <= 4000)); for (let k = 100; k < 195; k++) assert.equal(txt.filter(x => x.includes(`<@7000${k}>`)).length, 1, 'joueur ' + k);
assert.ok(M.every(m => m.components[0].components.length < 40 && m.allowed_mentions.users.length <= 100)); step(`95 joueurs, 285 médailles : ${M.length} messages, chacun annoncé une fois ; Discord qui freine : fini par le Cron`);
{ const Pm = new Map(tous.map((p, k) => [p, { did: '7000' + (100 + k), name: '⊙ Joueur_' + k + ' | 名字', here: 1 }])), K = { e: () => '<:k_med_combattant:1234567890123456789> ' };
  for (const by of ['j', 'm']) for (const lang of ['fr', 'en', 'both']) for (const ping of [true, false]) { const L = parties({ war: 143, lang, by, msg: { fr: 'é'.repeat(C.MAX_MSG), en: 'e'.repeat(C.MAX_MSG) }, ping }, tous.flatMap(p => MED.m.filter(m => m.b < 3).map(m => [p, m.id])), Pm, K);
    for (const x of L) { assert.ok(x.court.length <= 2000, by + lang + x.court.length); assert.ok(x.kids.filter(k => k.type === 10).reduce((n, k) => n + k.content.length, 0) <= 4000, by + lang + ping); assert.ok(x.users.length <= 100 && x.kids.length < 38); } assert.equal(new Set(L.flatMap(x => x.users)).size, ping ? tous.length : 0); } step('pire cas, classé par joueur ou par médaille, trois langues : dans les limites de Discord'); }

/* ---------- 8) membres du serveur ---------- */
const mb = (n, nom, roles, o = {}) => ({ user: { id: did(n), username: 'u' + n, global_name: null, ...o.user }, nick: nom, roles, joined_at: '2024-05-01T10:00:00.123000+00:00', ...o, user: { id: o.id || did(n), username: 'u' + n, ...(o.user || {}) } });
DS.membres = [mb(1, '◎ Mira | 米拉', ['5', RANK_IDS[7]], { joined_at: '2025-01-01T00:00:00+00:00' }), mb(2, null, [RANK_IDS[8], RANK_IDS[5]], { user: { global_name: 'Dunmore' } }), mb(4, 'Bob "le bot"', [RANK_IDS[0]], { user: { bot: true } }), mb(5, 'Autre jeu', ['5']), mb(6, "⊙ O'Neil", [RANK_IDS[8]]),
  ...Array.from({ length: 700 }, (_, k) => mb(1000 + k, 'Foule ' + k, k % 10 ? ['5'] : [RANK_IDS[8]])), mb(0, '⁂ Ari', [RANK_IDS[0]], { id: USERS.ari[1].slice(2) })].sort((x, y) => (BigInt(x.user.id) < BigInt(y.user.id) ? -1 : 1));
await sql("DELETE FROM meta WHERE k = 'med:sync'"); await sql("UPDATE med_people SET here = 1 WHERE name = 'Parti'"); const v0 = (await va('ari', 'medList')).v; let vus = [];
for (let k = 0; k < 14; k++) vus.push(...(await cron()).filter(c => c.includes('/members?') || c.endsWith('/roles') || c === 'WS'));
assert.deepEqual(vus.filter(c => c !== 'WS').map(c => c.replace(/after=\d+/, m => (m === 'after=0' ? m : 'after=…'))), [`GET /guilds/${GUILD}/roles`, `GET /guilds/${GUILD}/members?limit=300&after=0`, `GET /guilds/${GUILD}/members?limit=300&after=…`, `GET /guilds/${GUILD}/members?limit=300&after=…`]); assert.equal(vus.filter(c => c === 'WS').length, 1);
l = await va('ari', 'medList'); assert.notEqual(l.v, v0); const Pp = n => l.people.find(p => p[1].includes(n)); assert.deepEqual(l.ranks[7], ['Caporal ◎', 1007]); assert.equal(l.ranks.length, 9);
assert.deepEqual(Pp('◎ Mira').slice(1, 5), ['◎ Mira | 米拉', 7, WIKI.l[0][2], 1]); assert.deepEqual(Pp('Dunmore').slice(1, 3), ['Dunmore', 5]); assert.equal(Pp('Parti')[4], 0); assert.equal(Pp('Bob'), undefined); assert.equal(Pp('Autre jeu'), undefined); assert.equal(Pp("O'Neil")[3], Date.parse('2024-05-01T10:00:00Z')); assert.equal(Pp('⁂ Ari')[2], 0);
assert.equal(l.people.filter(p => p[1].startsWith('Foule')).length, 70); assert.equal(l.people.filter(p => p[1].startsWith('Joueur_') && p[4]).length, 0); assert.equal((await sql("SELECT COUNT(*) AS n FROM meta WHERE k = 'med:page'"))[0].n, 0);
let p = (await ping()).salon.med; assert.equal(p.members, DS.membres.length); assert.equal(p.err, 0); assert.deepEqual([p.voix.ok, p.voix.salons], [true, 0]); assert.equal(DS.identify.d.intents, 129); assert.equal(DS.identify.d.presence.status, 'invisible'); assert.equal(DS.ferme, 1000);
const v1 = l.v; for (let k = 0; k < 4; k++) await cron(); assert.equal((await va('ari', 'medList')).v, v1); await cron(360); for (let k = 0; k < 9; k++) await cron(); assert.equal((await va('ari', 'medList')).v, v1, 'relecture sans changement : même version');
step('membres du serveur : grades, pseudos, arrivée la plus ancienne, partis ; robots et autres jeux ignorés ; relus toutes les 6 h, version changée seulement si besoin');
await cron(400); DS.down.membres = 1; for (let k = 0; k < 6; k++) await cron(); p = (await ping()).salon.med; assert.equal(p.err, 403); assert.ok(p.at); await cron(70); for (let k = 0; k < 8; k++) await cron(); assert.equal((await ping()).salon.med.err, 0); step('option du bot coupée : signalé dans /ping, nouvel essai une heure après');

/* ---------- 8 bis) photos de profil ---------- */
// base déjà en ligne (tables version 2, sans photo) : colonne ajoutée, serveur relu tout de suite, les officiers qui ont fait quelque chose d'abord ;
// une ancienne instance qui remet la version 2 ne casse rien
{ const neuf = async () => (await import('../src/db.js?v=' + Math.random())).schemaMed(env), meta = async k => ((await sql('SELECT v FROM meta WHERE k = ?', k))[0] || {}).v, av = async n => ((await sql('SELECT av FROM med_people WHERE did = ?', n))[0] || {}).av;
  const ari = USERS.ari[1].slice(2), h = c => c.repeat(16), pose = (n, o) => { const x = DS.membres.find(y => y.user.id === n); x.avatar = o.g || null; x.user.avatar = o.u || null; };
  pose(ari, { u: h('d4') }); pose(did(1), { u: h('a1') }); pose(did(2), { g: 'a_' + h('b2'), u: h('c3') });
  await sql('ALTER TABLE med_people DROP COLUMN av'); await sql("UPDATE meta SET v = '2' WHERE k = 'med:tables'"); await neuf(); assert.deepEqual([await meta('med:tables'), await meta('med:sync')], ['3', '{"at":1,"officiers":1}']); assert.equal(await av(ari), '');
  await sql("UPDATE meta SET v = '2' WHERE k = 'med:tables'"); await neuf(); assert.equal(await meta('med:tables'), '3');
  await cron(); if (!DS.calls.some(c => c.endsWith('/roles'))) await cron(); assert.ok(DS.calls.includes(`GET /guilds/${GUILD}/members/${ari}`)); assert.ok(DS.calls.includes(`CDN /avatars/${ari}/${h('d4')}.webp?size=128`)); assert.deepEqual([await av(ari), await av(did(1))], ['u' + h('d4'), '']);
  for (let k = 0; k < 9; k++) await cron(); assert.deepEqual([await av(did(1)), await av(did(2)), await av(did(6))], ['u' + h('a1'), 'ga_' + h('b2'), '']); p = (await ping()).salon.med; assert.deepEqual([p.photos, p.cdn, p.members], [3, 200, DS.membres.length]);
  // le site : une clé, jamais l'identifiant ; image rendue telle quelle ; mauvaise clé, autre personne, sans photo, Discord en panne : 404
  l = await va('ari', 'medList'); const Q = n => l.people.find(x => x[1].includes(n)), voir = async (pid, c) => { DS.calls = []; return worker.fetch(new Request(`http://krgg-api.test/photo/${pid}-${c}.webp`), env); };
  assert.deepEqual([Q('◎ Mira')[6], Q('Dunmore')[6], Q("O'Neil")[6], (await va('ari', 'medMine')).p[6]], ['a1a1a1a1a1', 'b2b2b2b2b2', '', 'd4d4d4d4d4']);
  let im = await voir(N.Dunmore, 'b2b2b2b2b2'); assert.equal(im.status, 200); assert.deepEqual(['content-type', 'cache-control'].map(k => im.headers.get(k)), ['image/webp', 'public, max-age=31536000, immutable']); assert.equal(await im.text(), 'RIFF'); assert.deepEqual(DS.calls, [`CDN /guilds/${GUILD}/users/${did(2)}/avatars/a_${h('b2')}.webp?size=128`]);
  for (const [a, c] of [[N.Dunmore, 'a1a1a1a1a1'], [N.Mira, 'b2b2b2b2b2'], [99999, 'a1a1a1a1a1'], [Q("O'Neil")[0], ''], [N.Mira, '1a1a1a1a1a1']]) { assert.equal((await voir(a, c)).status, 404); assert.deepEqual(DS.calls, []); }
  for (const f of [() => new Response('non', { status: 404 }), () => new Response('<p>', { headers: { 'Content-Type': 'text/html' } }), () => { throw new Error('coupé'); }]) { DS.cdn = f; assert.equal((await voir(N.Mira, 'a1a1a1a1a1')).status, 404); } DS.cdn = null;
  step('photos de profil : colonne ajoutée à la base en ligne, officiers d’abord, photo du serveur avant celle du compte ; image par une clé, jamais un identifiant Discord'); }

/* ---------- 8 ter) commandes du serveur ---------- */
// celles du relais 6 (noms anglais seulement traduits) : corrigées sur place ; les anglaises ajoutées, avec le droit des officiers ; celles du relais jamais touchées
{ const { COMMANDES } = await import('../src/commandes.js'), tr = (en, zh) => ({ 'en-US': en, 'en-GB': en, 'zh-CN': zh }), L = DS.cmd.L, de = n => L.find(x => x.name === n), noms = l => l.map(x => x.name), cmdCalls = () => DS.calls.filter(c => c.includes('/commands')).map(c => c.replace(/^(\w+) .*\/commands/, '$1 ')), refaire = async () => { await sql("UPDATE meta SET v = json_set(v, '$.next', 0) WHERE k = 'med:cmd'"); let c = []; for (let k = 0; k < 2; k++) { await cron(); c.push(...cmdCalls()); } return c; };
  assert.deepEqual(noms(L), noms(COMMANDES)); assert.equal(de('setmedals').default_member_permissions, '0'); assert.equal((await ping()).salon.med.cmd.cachee, true);   // serveur vide : toutes ajoutées, personne ne voit celles des officiers
  const vieille = (id, name, en, zh, o = {}) => ({ id, type: 1, name, name_localizations: tr(en, zh), description: 'x', default_member_permissions: '8192', ...o }), stock = { id: 'r1', type: 1, name: 'stock', description: 'État', default_member_permissions: '0' };
  L.splice(0, 99, stock, vieille('v1', 'médailles', 'medals', '勋章', { default_member_permissions: null }), vieille('v2', 'setmédailles', 'setmedals', '提名勋章', { options: [{ type: 1, name: 'joueur', name_localizations: tr('player', '玩家'), description: 'x' }] }), vieille('v3', 'setpromotion', 'setpromotion', '提名晋升')); const avant = JSON.stringify(stock);
  let c = await refaire(); assert.deepEqual(c, ['GET ?with_localizations=true', 'PATCH /v1', 'POST ', 'PATCH /v2', 'POST ', 'PATCH /v3']); assert.deepEqual(noms(L), ['stock', 'médailles', 'setmédailles', 'setpromotion', 'medals', 'setmedals']); assert.equal(JSON.stringify(L[0]), avant);
  assert.deepEqual(['setmédailles', 'setpromotion', 'setmedals', 'medals', 'médailles'].map(n => de(n).default_member_permissions), ['8192', '8192', '8192', null, null]); assert.deepEqual(noms(de('setpromotion').options), ['joueur', 'vocal', 'player', 'voice']); assert.deepEqual(noms(de('setmedals').options.find(o => o.name === 'player').options), ['player', 'medal', 'reason']); assert.deepEqual(de('setmédailles').name_localizations, { 'zh-CN': '提名勋章' });
  assert.deepEqual(await refaire(), ['GET ?with_localizations=true']); let p = (await ping()).salon.med.cmd; assert.deepEqual([p.ok, p.err, p.cachee], [true, '', false]);   // rien à changer : une seule lecture
  L.splice(0, 99, ...L.filter(x => !/medals/.test(x.name))); assert.deepEqual(await refaire(), ['GET ?with_localizations=true', 'POST ', 'POST ']);   // botSetup() relancé : elles reviennent
  const rep = DS.cmd.rep; DS.cmd.rep = (m, u, b) => m === 'GET' ? rep(m, u, b) : [400, { code: 50035, message: 'refusée' }]; L.pop(); await refaire(); p = (await ping()).salon.med.cmd; assert.equal(p.ok, false); assert.match(p.err, /^\/setmedals 400/); DS.cmd.rep = rep; await cron(60); await cron(); assert.ok((await ping()).salon.med.cmd.ok); assert.equal(L.length, 6);
  DS.cmd.rep = () => [403, { message: 'Missing Access' }]; await refaire(); assert.equal((await ping()).salon.med.cmd.err, 'liste 403'); DS.cmd.rep = rep; await refaire();
  step('commandes du serveur : ajoutées et corrigées par le bot, droit des officiers repris, noms acceptés par Discord, celles du relais jamais touchées ; refus visible dans /ping, nouvel essai une heure après'); }
DS.emo = []; DS.pas = true; await sql("DELETE FROM meta WHERE k = 'dcs:emo'"); for (let k = 0; k < 3; k++) await cron(); assert.equal(DS.emo.length, 0); DS.pas = false; for (let k = 0; k < 12; k++) await cron(); assert.equal(DS.emo.filter(x => x.name.startsWith('k_med_')).length, 45); assert.equal((await ping()).salon.med.emojis, '45/45'); assert.ok(DS.emo.every(x => /^k_(med|gr)_[a-z0-9]{2,26}$/.test(x.name)));
for (const m of MED.m) assert.ok(fs.existsSync(path.join(ROOT, `img/medailles/${m.id}.webp`)), m.id); step('45 icônes créées sur le bot, seulement une fois le site publié');

/* ---------- 9) commandes Discord ---------- */
let msg = null;
async function dc(i, qui = {}) {
  const u = { id: did(1), username: 'mira', global_name: 'Mira', ...qui.user }, member = { user: u, nick: '◎ Mira', roles: [RANK_IDS[7]], joined_at: '2025-01-01T00:00:00+00:00', ...qui, user: u };
  const body = JSON.stringify({ application_id: APP, guild_id: GUILD, channel_id: '1', locale: 'fr', token: 'tok', member, ...i }), stamp = String(Math.floor(T / 1000));
  T += 1000; const q = await post('/discord', body, { 'X-Signature-Ed25519': crypto.sign(null, Buffer.from(stamp + body), DK.privateKey).toString('hex'), 'X-Signature-Timestamp': stamp }); const x = await q.text();
  msg = DS.hooks.filter(h => h[1] === 'original').map(h => h[2]).pop(); return { status: q.status, x, t: msg ? JSON.stringify(msg) : '' };
}
const OFF = { user: { id: '1001', username: 'kae', global_name: 'Kaelen', avatar: 'e5'.repeat(16) }, nick: '✬ Kaelen', roles: ['816614320217260072'] };
const cmd = (name, options) => ({ type: 2, data: { name, options, resolved: { users: { [did(2)]: { id: did(2), username: 'dun', global_name: 'Dunmore' }, [did(4)]: { id: did(4), username: 'bob', bot: true } }, members: { [did(2)]: { nick: '⊙ Dunmore', roles: [RANK_IDS[8]], joined_at: '2024-05-01T10:00:00Z' }, [did(4)]: { roles: [] } } } } });
const clic = (custom_id, data = {}) => ({ type: 3, data: { custom_id, component_type: 2, ...data }, message: { flags: 64 } }), bout = k => msg.components[0].components.flatMap(c => c.components || []).find(b => (b.custom_id || '').startsWith(k));
let d = await dc(cmd('médailles')); assert.equal(d.status, 200); assert.match(d.t, /Tes médailles/); assert.match(d.t, /-# 5 médailles · dans le régiment depuis le <t:\d+:D>/); assert.match(d.t, /Combattant ×2/); assert.match(d.t, /3 ans|Service/); assert.match(d.t, /\/med\/1-[0-9a-f]+\.jpg/); assert.ok(bout('sku:md:pub'));
const img = /\/med\/[^"]+/.exec(d.t)[0]; let im = await worker.fetch(new Request('http://krgg-api.test' + img), env); assert.equal(im.status, 200); assert.equal(im.headers.get('content-type'), 'image/jpeg'); im = new Uint8Array(await im.arrayBuffer()); assert.deepEqual([im[0], im[1], im.at(-2), im.at(-1)], [255, 216, 255, 217]); for (const x of ['/med/1-0.jpg', '/med/2-1.jpg', '/med/x']) assert.equal((await worker.fetch(new Request('http://krgg-api.test' + x), env)).status, 404);
d = await dc(clic('sku:md:pub')); assert.deepEqual(DS.hooks.map(h => h[1]), ['suite', 'original']); assert.match(JSON.stringify(DS.hooks[0][2]), /Médailles de Mira/); assert.equal(DS.hooks[0][2].flags, 1 << 15); assert.ok(bout('sku:md:pub').disabled);
d = await dc(cmd('médailles'), { user: { id: '4242', username: 'inconnu' }, nick: null, roles: [], joined_at: '2020-01-01T00:00:00Z' }); assert.match(d.t, /0 médaille/); assert.match(d.t, /Aucune médaille/); assert.equal((await sql("SELECT COUNT(*) AS n FROM med_people WHERE did = '4242'"))[0].n, 0);
d = await dc(cmd('médailles'), { roles: ['884815999273164840'] }); assert.match(d.t, /Your medals/); d = await dc({ ...cmd('médailles'), locale: 'zh-CN' }); assert.match(d.t, /你的勋章/); step('/médailles : image, noms par branche, montrer dans le salon, trois langues, personne hors du régiment');

const sug = async (v, qui = OFF, o = {}) => JSON.parse((await dc({ type: 4, ...o, data: { name: 'setmédailles', options: [{ name: 'joueur', type: 1, options: [{ name: 'médaille', type: 3, value: v, focused: true }] }] } }, qui)).x);
let c = await sug(''); assert.equal(c.type, 8); assert.equal(c.data.choices.length, 25); assert.ok(c.data.choices.slice(0, 10).every(x => x.name.endsWith(' · Militaire'))); assert.ok(c.data.choices.every(x => C.canGive(MED, x.value) && x.name.length <= 100));
assert.deepEqual((await sug('tank')).data.choices.map(x => x.value), ['tankiste']); assert.ok((await sug('médic')).data.choices.some(x => x.value === 'medic')); assert.ok((await sug('MEDIC')).data.choices.some(x => x.value === 'medic')); assert.equal((await sug('a', { roles: [RANK_IDS[4]] })).data.choices.length, 0); assert.equal((await sug('fighter', OFF, { locale: 'en-US' })).data.choices[0].value, 'combattant');
const jou = (m, uid = did(2), why) => cmd('setmédailles', [{ name: 'joueur', type: 1, options: [{ name: 'joueur', type: 6, value: uid }, { name: 'médaille', type: 3, value: m }, ...(why ? [{ name: 'raison', type: 3, value: why }] : [])] }]);
d = await dc(jou('fieldcanon')); assert.match(d.t, /réservée aux officiers/); assert.equal((await P()).length, 0);
d = await dc(jou('fieldcanon', did(2), 'Au canon à chaque défense'), OFF); assert.match(d.t, /Proposition ajoutée/); assert.match(d.t, new RegExp(`pour <@${did(2)}>`)); assert.match(d.t, /« Au canon à chaque défense »/); l = await P(); assert.deepEqual(l.map(x => [x[1], x[2], x[4], x[6]]), [[N.Dunmore, 'fieldcanon', kae, 'discord']]); assert.equal((await va('ari', 'medList')).people.find(x => x[0] === kae)[6], 'e5e5e5e5e5');
const an = bout('sku:md:off').custom_id; d = await dc(clic(an), OFF); assert.match(d.t, /Proposition annulée/); assert.equal((await P()).length, 0); d = await dc(clic(bout('sku:md:on').custom_id), OFF); assert.match(d.t, /Proposition ajoutée/); assert.equal((await P()).length, 1); d = await dc(clic(an)); assert.match(d.t, /réservée aux officiers/); assert.equal((await P()).length, 1);
d = await dc(jou('Field Canon'), OFF); assert.match(d.t, /déjà proposée/); assert.ok(!bout('sku:md:off')); d = await dc(jou('combattant'), OFF); assert.match(d.t, /Déjà obtenue par Dunmore/); d = await dc(jou('xyz'), OFF); assert.match(d.t, /introuvable/); d = await dc(jou('medic', did(4)), OFF); assert.match(d.t, /bot ne reçoit pas/);
await vote([[N.Dunmore, 'fieldcanon']], 'yes'); d = await dc(clic(an), OFF); assert.match(d.t, /Trop tard/); assert.equal((await P()).length, 2); step('/setmédailles joueur : suggestions, proposition, déjà obtenue, annuler, remettre, trop tard après la réunion, officiers seulement');

/* ---------- 10) salon vocal ---------- */
const vm = (n, nom, roles, o = {}) => ({ user: { id: n, username: nom, ...o }, nick: nom, roles, joined_at: '2024-01-01T00:00:00Z' }), vs = (u, ch) => ({ user_id: u, channel_id: ch, session_id: 'a]"[', suppress: false });
const gens = [vm('1001', '✬ Kaelen', ['816614320217260072']), vm(did(1), '◎ Mira', [RANK_IDS[7]]), vm(did(2), '⊙ Dunmore', [RANK_IDS[8]]), vm('880', 'Zoé \\"[x]', ['5']), vm('881', 'Musique', [], { bot: true }), vm('882', 'Seul', ['5'])];
DS.voix = { voice_states: [vs('1001', '501'), vs(did(1), '501'), vs(did(2), '501'), vs('880', '501'), vs('881', '501'), vs('882', '502')], members: gens };
T += 30e3; r = await va('ari', 'medVoix'); assert.deepEqual(r.l.map(x => [x[0], x[1].length]), [['Op 1', 4]]); assert.ok(DS.calls.includes('WS')); assert.ok(r.l[0][1].includes(N.Mira)); await va('ari', 'medVoix'); assert.ok(!DS.calls.includes('WS')); DS.down.gateway = 1; T += 30e3; await non('ari', 'medVoix', {}, 'discord_down'); assert.match((await ping()).salon.med.voix.err, /4004/);
const voc = (m, why) => cmd('setmédailles', [{ name: 'vocal', type: 1, options: [{ name: 'médaille', type: 3, value: m }, ...(why ? [{ name: 'raison', type: 3, value: why }] : [])] }]);
const n0 = (await P()).length; T += 30e3; d = await dc(voc('combattant', 'Op du 28'), OFF); assert.match(d.t, /Combattant pour 3 joueurs/); assert.match(d.t, /<#501>, le salon où tu es · « Op du 28 »/); assert.match(d.t, /2 l’ont déjà : Dunmore et Mira/); assert.equal((await P()).length, n0);
let me = bout('sku:md:s0'); assert.deepEqual(me.default_values.map(x => x.id).sort(), ['880', did(1), did(2)].sort()); assert.deepEqual([me.type, me.min_values, me.max_values], [5, 0, 25]);
d = await dc(clic(me.custom_id, { component_type: 5, values: ['880', did(2), did(4), '4300'], resolved: { users: { [did(4)]: { id: did(4), bot: true }, 4300: { id: '4300', username: 'autre' } }, members: { 4300: { roles: [], joined_at: '2024-01-01T00:00:00Z' } } } }), OFF); assert.match(d.t, /pour 3 joueurs/); assert.match(d.t, /Déjà obtenue par Dunmore/);
d = await dc(clic(bout('sku:md:s0').custom_id, { component_type: 5, values: [] }), OFF); assert.ok(bout('sku:md:go').disabled); d = await dc(clic(bout('sku:md:all').custom_id), OFF); assert.match(d.t, /pour 3 joueurs/); const go = bout('sku:md:go').custom_id;
d = await dc(clic(go), { ...OFF, user: { id: '1002', username: 'autre' } }); assert.match(d.t, /expiré/); d = await dc(clic(go)); assert.match(d.t, /réservée/); await dc(voc('combattant', 'Op du 28'), OFF); d = await dc(clic(bout('sku:md:go').custom_id), OFF); assert.match(d.t, /2 propositions ajoutées/); assert.match(d.t, /1 autre était déjà proposée par toi/); assert.match(d.t, /Combattant\*\* pour Dunmore, Mira et Zoé/);
assert.equal((await P()).length, n0 + 2); r = (await va('ari', 'medLog')).l[0]; assert.deepEqual([r[3], r[4].length, r[6], r[7]], ['prop', 2, 'Op du 28', 'discord']); d = await dc(clic(bout('sku:md:off').custom_id), OFF); assert.match(d.t, /2 propositions annulées/); assert.equal((await P()).length, n0);
DS.voix.voice_states = [vs('1001', '501')]; T += 30e3; d = await dc(voc('medic'), OFF); assert.match(d.t, /personne d’autre dans <#501>/); DS.voix.voice_states = []; T += 30e3; d = await dc(voc('medic'), OFF); assert.match(d.t, /aucun salon vocal/); DS.down.gateway = 1; T += 30e3; d = await dc(voc('medic'), OFF); assert.match(d.t, /ne donne pas la liste/);
const foule = Array.from({ length: 70 }, (_, k) => vm(String(20000 + k), 'F' + k, [RANK_IDS[8]])); DS.voix = { voice_states: [vs('1001', '501'), ...foule.map(m => vs(m.user.id, '501'))], members: [gens[0], ...foule] }; T += 30e3; d = await dc(voc('medic'), OFF); assert.match(d.t, /pour 70 joueurs/); assert.deepEqual(['s0', 's1', 's2', 's3'].map(k => (bout('sku:md:' + k) || { default_values: [] }).default_values.length), [25, 25, 20, 0]);
d = await dc(clic(bout('sku:md:go').custom_id), OFF); assert.match(d.t, /70 propositions ajoutées/); assert.ok(msg.components[0].components.length < 38);
d = await dc(voc('medic'), OFF); const reste = async () => (await sql("SELECT k FROM meta WHERE k = 'med:voix' OR k LIKE 'med:v:%'")).map(x => x.k); assert.ok((await reste()).includes('med:voix')); const nv = (await reste()).length; await cron(); assert.ok(!(await reste()).includes('med:voix'), 'présents effacés par le Cron'); assert.equal((await reste()).length, nv - 1); await cron(40); assert.deepEqual(await reste(), []);
d = await dc(clic(go), OFF); assert.match(d.t, /expiré/); step('/setmédailles vocal : présents sans robots ni l’officier, retirer, ajouter, tout remettre, proposer, annuler ; seul, hors salon, panne, 70 joueurs');

/* ---------- 10 bis) même médaille proposée par plusieurs officiers ; commandes en anglais ---------- */
{ const ZEST = { user: { id: '1002', username: 'zest', global_name: 'Zest' }, nick: '✬ Zest', roles: ['816614320217260072'] }, salon = (...ids) => { DS.voix = { voice_states: ids.map(x => vs(x, '501')), members: [...gens, vm('1002', '✬ Zest', ZEST.roles)] }; T += 30e3; };
  await va('ari', 'medOff', { ids: (await P()).map(x => x[0]) }); assert.equal((await P()).length, 0);
  salon('1002', did(1), did(2)); d = await dc(voc('marin'), ZEST); assert.ok(!/déjà proposé/.test(d.t)); d = await dc(clic(bout('sku:md:go').custom_id), ZEST); assert.match(d.t, /2 propositions ajoutées/); assert.ok(!/fois/.test(d.t));
  salon('1001', did(1), did(2)); d = await dc(voc('marin'), OFF); assert.match(d.t, /\*\*Zest\*\* a déjà proposé ces 2 joueurs\.\\nTa proposition s’ajoute\./); d = await dc(voc('medic'), OFF); assert.ok(!/déjà proposé/.test(d.t));   // autre médaille : rien
  await va('ari', 'medProp', { to: [N.Mira], m: ['marin'], reason: '' }); salon('1001', did(1), did(2), '880'); d = await dc(voc('marin', 'Débarquement'), OFF); assert.match(d.t, /\*\*Zest et Ari\*\* ont déjà proposé Mira\.\\n\*\*Zest\*\* a déjà proposé Dunmore\.\\nTa proposition s’ajoute\./);
  d = await dc(clic(bout('sku:md:go').custom_id), OFF); assert.match(d.t, /3 propositions ajoutées/); assert.match(d.t, /\*\*Proposé 3 fois\*\*, avec Zest et Ari : Mira\\n\*\*Proposé 2 fois\*\*, avec Zest : Dunmore/); l = (await P()).filter(x => x[2] === 'marin'); assert.deepEqual([N.Mira, N.Dunmore].map(n => l.filter(x => x[1] === n).length), [3, 2]);
  d = await dc(clic(bout('sku:md:off').custom_id), OFF); assert.match(d.t, /3 propositions annulées/); d = await dc(clic(bout('sku:md:on').custom_id), OFF); assert.match(d.t, /\*\*Proposé 3 fois\*\*, avec Zest et Ari : Mira/);
  d = await dc(jou('marin'), ZEST); assert.match(d.t, /Tu l’as déjà proposée/); assert.match(d.t, /\*\*Proposé 2 fois\*\*, avec Kaelen"/); await guerre(144); d = await dc(jou('marin'), ZEST); assert.match(d.t, /Proposition ajoutée/); assert.ok(!/fois/.test(d.t)); await guerre(143);   // une autre guerre ne compte pas
  step('même médaille déjà proposée par d’autres officiers : dit au lancement de la commande et sur la réponse, par joueur ; annuler, remettre ; une autre médaille ou une autre guerre ne compte pas');

  d = await dc(cmd('medals')); assert.match(d.t, /Your medals/); assert.match(d.t, /in the regiment since/); assert.equal(bout('sku:md:pub').custom_id, 'sku:md:pub::en'); d = await dc(clic('sku:md:pub::en')); assert.match(JSON.stringify(DS.hooks[0][2]), /Mira’s medals/); assert.match(d.t, /Visible in the channel/);
  const sugE = async v => JSON.parse((await dc({ type: 4, data: { name: 'setmedals', options: [{ name: 'player', type: 1, options: [{ name: 'medal', type: 3, value: v, focused: true }] }] } }, OFF)).x).data.choices; assert.equal((await sugE('fighter'))[0].value, 'combattant'); assert.ok((await sugE('')).every(x => C.canGive(MED, x.value) && !x.name.endsWith(' · Militaire')));
  const jouE = (m, why) => cmd('setmedals', [{ name: 'player', type: 1, options: [{ name: 'player', type: 6, value: did(2) }, { name: 'medal', type: 3, value: m }, ...(why ? [{ name: 'reason', type: 3, value: why }] : [])] }]); d = await dc(jouE('marin')); assert.match(d.t, /for officers only/);
  d = await dc(jouE('marin', 'Landing'), OFF); assert.match(d.t, /You already proposed it/); assert.match(d.t, /\*\*Proposed 2 times\*\*, with Zest/); assert.match(d.t, /“Landing”/); d = await dc(jouE('pirate'), OFF); assert.match(d.t, /Proposal added/); const off = bout('sku:md:off').custom_id; assert.match(off, /^sku:md:off:m[a-z0-9]+:en$/);
  d = await dc(clic(off), OFF); assert.match(d.t, /Proposal undone/); d = await dc(clic(bout('sku:md:on').custom_id), OFF); assert.match(d.t, /Proposal added/); assert.match(bout('sku:md:off').custom_id, /:en$/);
  const vocE = m => cmd('setmedals', [{ name: 'voice', type: 1, options: [{ name: 'medal', type: 3, value: m }] }]); salon('1001', did(1), did(2)); d = await dc(vocE('marin'), OFF); assert.match(d.t, /for 2 players/); assert.match(d.t, /\*\*Zest and Ari\*\* already proposed Mira\./); assert.match(d.t, /Your proposal is added\./);
  d = await dc(clic(bout('sku:md:s0').custom_id, { component_type: 5, values: [did(2)], resolved: { users: {}, members: {} } }), OFF); assert.match(d.t, /for 1 player\b/); d = await dc(clic(bout('sku:md:all').custom_id), OFF); assert.match(d.t, /Remove those who should not get it/); d = await dc(vocE('tankiste'), OFF); d = await dc(clic(bout('sku:md:go').custom_id), OFF); assert.match(d.t, /2 proposals added/);
  assert.equal((await va('ari', 'medLog')).l[0][7], 'discord'); step('/medals, /setmedals player et voice : réponses et boutons en anglais, suggestions en anglais, mêmes règles'); }
assert.deepEqual(tableau('{"a":{"members":[1]},"members":[{"user":{"id":"1"},"n":"]\\"["}]}', 'members', x => !!x[0].user), [{ user: { id: '1' }, n: ']"[' }]); assert.deepEqual(tableau('{}', 'members', () => true), []);

/* ---------- 11) refus et secrets ---------- */
{ const body = JSON.stringify({ type: 2, application_id: APP, guild_id: GUILD, data: { name: 'médailles' } }); assert.equal((await post('/discord', body, { 'X-Signature-Ed25519': '00'.repeat(64), 'X-Signature-Timestamp': String(Math.floor(T / 1000)) })).status, 401); }
assert.equal((await dc({ type: 2, data: { name: 'stock' } })).status, 400); assert.equal((await dc({ ...cmd('médailles'), guild_id: '1' })).status, 400); const tout = JSON.stringify(await ping()); assert.ok(!tout.includes('jeton') && !tout.includes(KEY) && !/90000\d{4}/.test(tout)); assert.equal((await ping()).rev, 22);
step('signature, autre serveur, autre commande : refusés ; rien de secret dans /ping');
console.error = muet; console.log(`${ok} étapes bonnes`);
