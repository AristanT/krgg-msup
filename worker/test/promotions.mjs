// Banc de test des promotions (worker/src/promotions.js, salon-prom.js, js/promcalc.js) : le Worker dans Node (base D1 simulée), API et gateway
// Discord simulées, avec la hiérarchie des rôles de Discord (un bot ne touche que ce qui est sous son rôle). Droits ; proposer, modifier,
// retirer, annuler, remettre ; réunion ; droits du bot ; promouvoir tout de suite, rôle et symbole, pseudo refusé, joueur parti, pannes, longue
// file finie par le site ou le Cron ; annuler ; grade changé à la main ; annonce et ses pannes ; /setpromotion et ses clics ; rien de secret ni
// d'identifiant Discord envoyé au site.
// Lancer : node worker/test/promotions.mjs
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
const { parties } = await import('../src/salon-prom.js');
const C = await import('../../js/promcalc.js');
const { MAX_MSG, MAX_TO } = await import('../../js/medcalc.js');
const API = 'http://discord.test/api/v10', GW = 'http://gateway.test/', APP = '1580670637133795526', GUILD = '815567975603109909', MIN = 6e4, J = 864e5;
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
let T = Date.parse('2027-01-01T20:00:00Z');
Date.now = () => T;
const muet = console.error; console.error = (...a) => { if (process.env.BRUIT) muet(...a); }; console.warn = () => {};   // pannes voulues

/* ---------- Discord simulé ---------- */
const DS = { calls: [], msgs: new Map(), emo: [], next: 7000, down: {}, gens: new Map(), roles: [], voix: null, hooks: [], raisons: [], bot: ['11'], strict: false, tard: null, cmd: commandesDiscord() };
const res = (body, status = 200, h = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
DS.roles = [{ id: GUILD, name: '@everyone', position: 0, permissions: '3072' }, { id: '5', name: 'Autre jeu', position: 2, permissions: '0' }, { id: '11', name: 'bot', position: 4, permissions: '0' },
  { id: '77', name: 'KRGG HOME', position: 20, permissions: String((1 << 28) + (1 << 27)) }, { id: '55', name: 'Colonel', position: 24, permissions: '0' },
  ...RANK_IDS.map((id, k) => ({ id, name: C.nomL(k), position: k < 2 ? 31 - k : 18 - k, permissions: '0' }))];
DS.salons = [{ id: '9', name: 'FOXHOLE', type: 4, position: 3 }, { id: '90', name: 'annonces', type: 5, position: 0 }, { id: '91', name: 'annonces-fox', type: 0, parent_id: '9', position: 0 }, { id: '501', name: 'Op 1', type: 2 }].map(c => ({ parent_id: null, permission_overwrites: [], position: 1, ...c }));
const pos = id => (DS.roles.find(r => r.id === id) || {}).position || 0, botPos = () => Math.max(0, ...DS.bot.map(pos));
const perm = n => !!(DS.roles.filter(r => DS.bot.includes(r.id)).reduce((a, r) => a | BigInt(r.permissions), 0n) & (1n << BigInt(n)));
const down = k => { if (DS.down[k] > 0) { DS.down[k]--; return true; } return false; };
const non403 = () => res({ message: 'Missing Permissions', code: 50013 }, 403);
function membre(m, did, role, body, init) {
  const g = DS.gens.get(did);
  if (m === 'GET') { if (down('lire')) return res({ message: 'panne' }, 500); return g ? res(g) : res({ message: 'Unknown Member' }, 404); }
  if (down('change')) return res({ message: 'panne' }, 500);
  if (down('frein')) return res({ retry_after: 30 }, 429);
  if (!g) return res({ message: 'Unknown Member' }, 404);
  DS.raisons.push(decodeURIComponent(init.headers['X-Audit-Log-Reason']));
  assert.ok(/^[\x20-\x7e]+$/.test(init.headers['X-Audit-Log-Reason']) && init.headers['X-Audit-Log-Reason'].length <= 512);
  if (role) { if (!perm(28) || pos(role) >= botPos()) return non403(); g.roles = m === 'PUT' ? [...new Set([...g.roles, role])] : g.roles.filter(r => r !== role); return new Response(null, { status: 204 }); }
  assert.equal(m, 'PATCH');
  if (body.roles) { const d = DS.strict ? body.roles : [...body.roles.filter(r => !g.roles.includes(r)), ...g.roles.filter(r => !body.roles.includes(r))]; if (!perm(28) || d.some(r => pos(r) >= botPos())) return non403(); assert.equal(new Set(body.roles).size, body.roles.length); }
  if ('nick' in body) { if (!perm(27) || Math.max(0, ...g.roles.map(pos)) >= botPos()) return non403(); if ([...body.nick].length > 32) return res({ code: 50035 }, 400); }
  if (body.roles) g.roles = body.roles;
  if ('nick' in body) g.nick = body.nick;
  return res(g);
}
class FauxWs {
  constructor() { this.h = {}; }
  addEventListener(k, f) { this.h[k] = f; }
  dit(o) { queueMicrotask(() => this.h.message && this.h.message({ data: JSON.stringify(o) })); }
  accept() { this.dit({ t: null, s: null, op: 10, d: { heartbeat_interval: 41250 } }); }
  send() { if (down('gateway')) return this.h.close({ code: 4004 }); this.dit({ t: 'READY', s: 1, op: 0, d: { v: 10, user: { id: APP }, guilds: [{ id: GUILD, unavailable: true }] } }); this.dit({ t: 'GUILD_CREATE', s: 2, op: 0, d: { id: GUILD, channels: DS.salons, ...DS.voix } }); }
  close() {}
}
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url === GW) { DS.calls.push('WS'); return { status: 101, webSocket: new FauxWs() }; }
  if (url.startsWith(SITE)) { DS.calls.push('SITE ' + m + ' ' + url.slice(SITE.length)); const f = path.join(ROOT, url.slice(SITE.length).replace(/\?.*$/, '')); return fs.existsSync(f) ? new Response(new Uint8Array(fs.readFileSync(f))) : new Response('', { status: 404 }); }
  if (url.startsWith('http://photos.test/')) { DS.calls.push('CDN'); return new Response('RIFF', { headers: { 'Content-Type': 'image/webp' } }); }
  assert.ok(url.startsWith(API), 'adresse inattendue : ' + url);
  const full = url.slice(API.length), p = full.replace(/\?.*$/, ''); DS.calls.push(m + ' ' + full);
  if (p.startsWith('/webhooks/')) { DS.hooks.push([m, p.endsWith('@original') ? 'original' : 'suite', body]); return res({ id: '1' }); }
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (p === `/applications/${APP}/emojis`) { if (m === 'GET') return res({ items: DS.emo }); const e = { name: body.name, id: String(DS.next++), animated: false }; DS.emo.push(e); return res(e, 201); }
  if (p.startsWith(`/applications/${APP}/guilds/${GUILD}/commands`)) { const [c, x] = DS.cmd.rep(m, full, body); return res(x, c); }
  if (p === `/guilds/${GUILD}/members/${APP}`) return res({ roles: DS.bot });
  if (p === `/guilds/${GUILD}/roles`) return down('roles') ? res({ message: 'panne' }, 500) : res(DS.roles);
  if (p === `/guilds/${GUILD}/channels`) return res(DS.salons);
  if (p === `/guilds/${GUILD}/members`) { const q = new URLSearchParams(full.split('?')[1]), a = BigInt(q.get('after')); return res([...DS.gens.values()].sort((x, y) => (BigInt(x.user.id) < BigInt(y.user.id) ? -1 : 1)).filter(x => BigInt(x.user.id) > a).slice(0, Number(q.get('limit')))); }
  let c = /^\/guilds\/(\d+)\/members\/(\d+)(?:\/roles\/(\d+))?$/.exec(p);
  if (c) { if (DS.tard && m !== 'GET') { const f = DS.tard; DS.tard = null; f(); } return membre(m, c[2], c[3], body, init); }
  c = /^\/channels\/(\d+)(?:\/messages(?:\/(\d+))?)?$/.exec(p); assert.ok(c, 'route inattendue : ' + p);
  if (m === 'GET') return res(DS.salons.find(x => x.id === c[1]) || {});
  if (m === 'POST') { if (down('post')) return res({ message: 'panne' }, DS.code || 500); const id = String(DS.next++); DS.msgs.set(id, { ch: c[1], ...body, court: body.content }); assert.ok(body.content.length <= 2000 && body.nonce.length <= 25 && body.enforce_nonce); return res({ id }); }
  if (m === 'PATCH') { if (down('patch')) return res({ message: 'panne' }, 500); DS.msgs.set(c[2], { court: (DS.msgs.get(c[2]) || {}).court, ch: c[1], ...body }); return res({ id: c[2] }); }
  if (m === 'DELETE') { DS.msgs.delete(c[2]); return new Response(null, { status: 204 }); }
};

/* ---------- Worker ---------- */
const RAW = d1(), Q = { n: 0, casse: '' };
const vu = sql => { if (Q.casse && sql.includes(Q.casse)) throw new Error('D1 en panne'); };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)), all: async () => (Q.n++, vu(st.sql), st.all()), run: async () => (Q.n++, vu(st.sql), st.run()), first: async c => (Q.n++, vu(st.sql), st.first(c)) });
const DB = { prepare: q => wrapSt(RAW.prepare(q)), batch: async l => { Q.n++; l.forEach(s => vu(s.sql)); return RAW.batch(l.map(s => s._st)); } };
const paire = () => crypto.generateKeyPairSync('ed25519'), pub = k => k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
const DK = paire(), env = { DB, LOGI_KEY: KEY, DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_PUBLIC_KEY: pub(DK), DISCORD_API: API, DISCORD_GATEWAY: GW, DISCORD_CDN: 'http://photos.test', MEDAILLES: 'oui' };
await schema(env);
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
await sql("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)", JSON.stringify(Object.values(USERS).map(([, k, n, r]) => [k, n, r])));
await sql("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0)", JSON.stringify({ n: 143, active: true, start: T - 20 * J, faction: 'W' }));
const net = () => { DS.calls = []; DS.hooks = []; DS.raisons = []; Q.n = 0; }, maxi = { net: 0, d1: 0 };
const limites = () => { maxi.net = Math.max(maxi.net, DS.calls.length); maxi.d1 = Math.max(maxi.d1, Q.n); assert.ok(DS.calls.length <= 50, `appels réseau : ${DS.calls.length}`); assert.ok(Q.n <= 45, `requêtes D1 : ${Q.n}`); };
const post = async (p, body, h = {}) => { net(); const r = await worker.fetch(new Request('http://krgg-api.test' + p, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: h }), env); limites(); return r; };
async function api(qui, action, body = {}) {
  const [sid, cle] = USERS[qui];
  await sql('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?) ON CONFLICT (h) DO UPDATE SET at = excluded.at', await sha256(sid), cle, T);
  T += 1000;
  const x = await (await post('/', { session: sid, action, ...body })).text();
  assert.ok(!/90000\d{4}|"d:|882630896421863524|81663\d{13}|88053\d{13}/.test(x), 'identifiant Discord envoyé au site : ' + action);
  return JSON.parse(x);
}
const va = async (qui, a, b) => { const r = await api(qui, a, b); assert.ok(r.ok, a + ' ' + r.error); return r.data; };
const non = async (qui, a, b, err) => { const r = await api(qui, a, b); assert.equal(r.error, err, a); };
async function cron(min = 5) { T += min * MIN; const w = []; net(); await worker.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w); limites(); return DS.calls; }
const ping = async () => (await (await worker.fetch(new Request('http://krgg-api.test/ping'), env)).json()).data;

/* ---------- 1) règles communes ---------- */
for (const [n, r, x] of [['⊙ Kun', 7, '◎ Kun'], ['◎ Mira | 米拉', 6, '◉ Mira | 米拉'], ['Dunmore', 7, '◎ Dunmore'], ['[KRGG] ⊙Zoé', 7, '[KRGG] ◎Zoé'], ['a ⊙ b', 7, 'a ◎ b'], ['Zoé ✪', 7, '◎ Zoé ✪'], ['◯ Vieux', 5, '⊟ Vieux'], ['x'.repeat(32), 7, '◎ ' + 'x'.repeat(30)], ['😀'.repeat(32), 7, '◎ ' + '😀'.repeat(30)], ['', 7, '◎']]) assert.equal(C.pseudoG(n, r), x);
assert.deepEqual([C.peut(8, 7), C.peut(8, 2), C.peut(7, 7), C.peut(7, 8), C.peut(2, 1), C.peut(1, 0), C.peut(9, 7), C.peut(8, 1), C.peut(8, '7')], [true, true, false, false, false, false, false, false, false]);
{ const L = C.annLines([[1, 6], [2, 2], [3, 7], [4, 6]], [5, 3, 1], p => ({ 1: 'é', 2: 'b', 3: 'c', 4: 'a', 5: 'B2' })[p]); assert.deepEqual(L, [{ r: 2, ps: [2] }, { r: 6, ps: [4, 1] }, { r: 7, ps: [5, 3] }]); assert.deepEqual(C.annCount(L), [3, 2]); }
for (const g of C.GR) assert.ok(fs.existsSync(path.join(ROOT, `img/grades/${g[0]}.svg`)) && fs.existsSync(path.join(ROOT, `img/bot/grade-${g[0]}.png`)), 'dessin ' + g[0]);
step('symbole du pseudo, montées permises, lignes de l’annonce, dessins des grades');

/* ---------- 2) membres du serveur, droits d'accès, lecture ---------- */
const did = n => '90000' + String(n).padStart(4, '0'), cle = q => USERS[q][1].slice(2);
const gens = (id, nom, roles, o = {}) => DS.gens.set(id, { user: { id, username: 'u' + id.slice(-4), global_name: null, ...o.user }, nick: nom, roles, joined_at: o.j || '2026-05-01T10:00:00.123000+00:00' });
const R = RANK_IDS;
gens(cle('ari'), '⁂ Ari', [R[0]]); gens('1001', '✬ Kaelen', [R[1]]); gens('1002', '⊟ Vosk', [R[5], '5']); gens('1003', '◎ Mira', [R[7]]);
gens(did(1), '◉ Rourke', [R[6], '5'], { user: { avatar: 'a1'.repeat(16) } }); gens(did(2), '⊙ Dunmore', ['5', R[8]]); gens(did(3), '⊙ Kun', [R[8]]); gens(did(4), '◎ Haut', [R[7], '55']); gens(did(5), '≣ Sommet', [R[2]]); gens(did(6), 'Autre jeu', ['5']); gens(did(7), '⊙ Sans | 名', [R[8]]); gens(did(8), '◎ Double', [R[7], R[8]]);
for (let k = 0; k < 30; k++) gens(did(100 + k), '⊙ Recrue_' + k, [R[8]]);
for (let k = 0; k < 4; k++) await cron();
let l = await va('ari', 'promList'); const N = Object.fromEntries(l.people.map(p => [p[1].replace(/^[^\p{L}]+/u, '').split(' ')[0], p[0]])), P = n => l.people.find(p => p[0] === N[n]);
assert.equal(l.me, N.Ari); assert.equal(l.people.length, 41); assert.equal(N.Autre, undefined); assert.deepEqual(P('Rourke').slice(1), ['◉ Rourke', 6, Date.parse('2026-05-01T10:00:00Z'), 1, '', 0, 'a1a1a1a1a1']); assert.equal(P('Double')[2], 7);
assert.deepEqual([l.props, l.news, l.jobs, l.ann, l.bot], [[], [], [], null, null]); assert.equal(typeof l.t0, 'number');
for (const a of ['promList', 'promLog', 'promFiche', 'promProp', 'promNow', 'promOff', 'promNote', 'promUndo', 'promRedo', 'promVote', 'promSuite', 'promDroits', 'promVerif', 'promSalons', 'promVoix', 'promAnn']) { await non('vosk', a, { pid: 1, to: [[1, 7]], lot: 'pabcdefgh' }, 'forbidden'); assert.ok(!(await api('rec', a)).ok); }
await non('ari', 'promTruc', {}, 'unknown_action');
let r = await va('ari', 'promList', { v: l.v }); assert.deepEqual(r, { same: true, v: l.v, bot: null });
r = await va('mira', 'promMine'); assert.deepEqual([r.p[1], r.p[2], r.p.length, r.p[7], r.h], ['◎ Mira', 7, 8, '', []]); assert.ok(!(await api('rec', 'promMine')).ok);
const J_ = async () => (await va('ari', 'promLog')).l, journal = async (n = 1) => (await J_()).slice(0, n).map(x => [x[3], x[4], x[5], x[6], x[7], x[8]]);
r = await J_(); assert.deepEqual(r.map(x => [x[3], x[7]]), [['imp', '0']]);
step('officiers seulement ; un membre ne voit que sa fiche ; liste rendue seulement si elle a changé');

/* ---------- 3) proposer ---------- */
const V = async () => { l = await va('ari', 'promList'); return l; }, props = async () => (await V()).props.map(p => [p[1], p[2], p[3], p[4], p[7]]);
r = await va('ari', 'promProp', { to: [[N.Rourke, 4], [N.Dunmore, 7], [N.Kun, 7]], reason: '  Op du 28 ' }); assert.deepEqual([r.n, r.again], [3, 0]); const lot1 = r.lot;
assert.deepEqual(await props(), [[N.Rourke, 4, 'Op du 28', N.Ari, 'wait'], [N.Dunmore, 7, 'Op du 28', N.Ari, 'wait'], [N.Kun, 7, 'Op du 28', N.Ari, 'wait']]);
assert.ok(l.props.every(p => p[8] === 143 && p[6] === 'site' && p[9] === 0));
r = await J_(); assert.deepEqual(r.slice(0, 2).map(x => [x[2], x[3], x[4].length, x[5], x[6], x[7], x[8], x[9]]).sort(), [[N.Ari, 'prop', 1, 6, 4, 'Op du 28', 'site', 143], [N.Ari, 'prop', 2, 8, 7, 'Op du 28', 'site', 143]].sort());
{ let j0 = (await J_()).length;                                                 // déjà proposé par lui
  r = await va('ari', 'promProp', { to: [[N.Kun, 7]], reason: '' }); assert.deepEqual([r.n, r.again], [1, 1]); assert.equal((await props())[2][2], 'Op du 28'); assert.equal((await J_()).length, j0);
  await va('ari', 'promProp', { to: [[N.Kun, 6]], reason: '' }); assert.deepEqual((await props())[2].slice(0, 3), [N.Kun, 6, 'Op du 28']); assert.deepEqual((await journal())[0].slice(0, 4), ['edit', [N.Kun], 8, 6]);
  await va('ari', 'promProp', { to: [[N.Kun, 6]], reason: '', edit: 1 }); assert.deepEqual((await props())[2].slice(0, 3), [N.Kun, 6, '']); assert.equal((await J_()).length, j0 + 2);
  await va('ari', 'promProp', { to: [[N.Kun, 7]], reason: 'Bravo' }); assert.deepEqual((await props())[2].slice(0, 3), [N.Kun, 7, 'Bravo']); }
await va('kae', 'promProp', { to: [[N.Kun, 7], [N.Rourke, 5]], reason: 'Aussi' }); assert.equal((await props()).length, 5);
for (const g of [1, 0, 8, 9, '', 'x', 2.5, null]) await non('ari', 'promProp', { to: [[N.Kun, g]] }, 'prom_grade');
for (const to of [[], null, [['x', 7]], [[0, 7]], [[1.5, 7]], [null], Array.from({ length: MAX_TO + 1 }, (_, i) => [i + 1, 7])]) await non('ari', 'promProp', { to }, 'invalid_number');
for (const to of [[[999, 7]], [[N.Sommet, 2]], [[N.Mira, 7]], [[N.Vosk, 6]], [[N.Kaelen, 2]], [[N.Ari, 3]]]) await non('ari', 'promProp', { to }, 'prom_nobody');
await non('ari', 'promProp', { to: [[N.Kun, 7]], reason: 'x'.repeat(201) }, 'invalid_text'); assert.equal((await props()).length, 5);
r = await va('ari', 'promProp', { to: [[N.Mira, 7], [N.Vosk, 4], [N.Sommet, 2]] }); assert.equal(r.n, 1); const lot2 = r.lot;     // seulement ceux qui peuvent monter
step('proposer : un ou plusieurs joueurs, chacun son grade ; refaire change le grade et la raison ; grades impossibles refusés');

/* ---------- 4) retirer, annuler, remettre, commentaire ---------- */
await non('ari', 'promOff', { ids: [] }, 'invalid_number'); await non('ari', 'promOff', { ids: [99999] }, 'prom_gone');
const idDe = (pid, who) => l.props.find(p => p[1] === pid && p[4] === who)[0];
await V(); r = await va('kae', 'promOff', { ids: [idDe(N.Vosk, N.Ari)] }); const lotOff = r.lot; assert.equal((await props()).length, 5); assert.deepEqual((await journal())[0], ['off', [N.Vosk], 5, 4, '', 'site']);
await va('kae', 'promNote', { lot: lotOff, reason: 'Trop tôt' }); assert.equal((await journal())[0][4], 'Trop tôt');
r = await va('kae', 'promUndo', { lot: lotOff }); assert.deepEqual(r, { n: 1 }); assert.equal((await props()).length, 6); assert.notEqual((await journal())[0][0], 'off'); assert.deepEqual(await va('kae', 'promUndo', { lot: lotOff }), { n: 0 });
r = await va('ari', 'promUndo', { lot: lot2 }); assert.equal(r.n, 1); assert.equal((await props()).length, 5); r = await va('ari', 'promRedo', { lot: lot2 }); assert.equal(r.n, 1); assert.equal((await props()).length, 6); assert.deepEqual((await journal())[0].slice(0, 2), ['prop', [N.Vosk]]);
await va('ari', 'promUndo', { lot: lot2 }); for (const lot of ['', 'x', 'pABC', "p'; DROP"]) await non('ari', 'promUndo', { lot }, 'invalid_text');
step('retirer avec commentaire, annuler un retrait ou une proposition, remettre');

/* ---------- 5) réunion ---------- */
const vote = (list, v, war = 143) => va('ari', 'promVote', { list, v, war }), etats = async pid => (await V()).props.filter(p => p[1] === pid).map(p => [p[2], p[7], p[9]]).sort();
r = await vote([[N.Kun, 7]], 'yes'); assert.equal(r.n, 2); assert.deepEqual(await etats(N.Kun), [[7, 'yes', N.Ari], [7, 'yes', N.Ari]]); assert.deepEqual((await journal())[0].slice(0, 4), ['yes', [N.Kun], 8, 7]);
r = await vote([[N.Rourke, 5]], 'yes'); assert.deepEqual(await etats(N.Rourke), [[4, 'no', 0], [5, 'yes', N.Ari]]); assert.deepEqual(await etats(N.Kun), [[7, 'yes', N.Ari], [7, 'yes', N.Ari]]);
r = await vote([[N.Rourke, 4]], 'yes'); assert.deepEqual(await etats(N.Rourke), [[4, 'yes', N.Ari], [5, 'no', 0]]);      // on change d'avis : l'autre est refusé à son tour
r = await vote([[N.Rourke, 4]], 'wait'); assert.deepEqual(await etats(N.Rourke), [[4, 'wait', N.Ari], [5, 'wait', 0]]); assert.ok(!(await J_()).some(x => ['yes', 'no'].includes(x[3]) && x[4][0] === N.Rourke && x[6] === 4));
r = await vote([[N.Rourke, 4]], 'no'); assert.deepEqual(await etats(N.Rourke), [[4, 'no', N.Ari], [5, 'wait', 0]]);
r = await vote([[N.Rourke, 5], [N.Dunmore, 7]], 'yes'); assert.equal(r.n, 2); assert.deepEqual(await etats(N.Rourke), [[4, 'no', N.Ari], [5, 'yes', N.Ari]]); r = await J_(); assert.deepEqual([r[0][3], r[0][4].sort((a, b) => a[0] - b[0]), r[0][5], r[0][6]], ['yes', [[N.Rourke, 6, 5], [N.Dunmore, 8, 7]].sort((a, b) => a[0] - b[0]), 0, 0]);
r = await vote([[N.Rourke, 5]], 'wait'); assert.deepEqual(await etats(N.Rourke), [[4, 'no', N.Ari], [5, 'wait', N.Ari]]);           // refus voulu : il reste
await non('ari', 'promVote', { list: [[N.Rourke, 5], [N.Rourke, 4]], v: 'yes', war: 143 }, 'invalid_text'); await non('ari', 'promVote', { list: [[N.Rourke, 5]], v: 'yes', war: 142 }, 'prom_gone'); await non('ari', 'promVote', { list: [[N.Rourke, 6]], v: 'yes', war: 143 }, 'prom_gone');
for (const b of [{ v: 'given' }, { list: [] }, { list: [[N.Rourke, 9]] }, { list: [[N.Rourke, '5); DROP']] }]) await non('ari', 'promVote', { list: [[N.Rourke, 5]], v: 'yes', war: 143, ...b }, 'invalid_text'); await non('ari', 'promVote', { list: [['x', 5]], v: 'yes', war: 143 }, 'invalid_number');
await vote([[N.Rourke, 5]], 'yes');
step('réunion : accepter, refuser, à décider, plusieurs à la fois ; un seul grade accepté par joueur, les autres refusés d’office');

/* ---------- 6) droits du bot ---------- */
const qui = n => DS.gens.get(n), rolesDe = n => qui(n).roles;
r = await va('ari', 'promDroits', { force: 1 }); assert.deepEqual(r, { ok: false, roles: false, noms: false, haut: false, role: 'bot' }); await V(); assert.deepEqual(l.bot, r);
const pid = async n => (await sql('SELECT pid FROM med_people WHERE did = ?', did(n)))[0].pid, H = async p => (await va('ari', 'promFiche', { pid: p })).h.map(x => [x[1], x[2], x[5], x[6], x[7]]);
const r0 = await pid(100); await non('ari', 'promNow', { to: [[r0, 7]] }, 'prom_rights'); assert.deepEqual(rolesDe(did(100)), [R[8]]); assert.deepEqual(await sql('SELECT * FROM prom_jobs'), []); await non('ari', 'promAnn', { war: 143, ch: '90', lang: 'fr', v: l.v }, 'prom_rights'); assert.equal(DS.msgs.size, 0);
DS.bot = ['11', '77']; DS.roles.find(x => x.id === '77').position = 14; r = await va('ari', 'promDroits', { force: 1 }); assert.deepEqual(r, { ok: false, roles: true, noms: true, haut: false, role: 'KRGG HOME' });      // rôle créé, mais trop bas
DS.roles.find(x => x.id === '77').position = 20; assert.equal((await va('ari', 'promDroits')).ok, false); assert.equal((await va('ari', 'promDroits', { force: 1 })).ok, true); DS.down.roles = 1; await non('ari', 'promDroits', { force: 1 }, 'discord_down');
r = await va('ari', 'promList', { v: l.v }); assert.ok(r.same && r.bot.ok);
step('droits du bot : sans rôle, rôle trop bas, puis bons ; sans eux, rien n’est promu et rien n’est noté');

/* ---------- 7) promouvoir tout de suite ---------- */
r = await va('ari', 'promNow', { to: [[r0, 7]], reason: 'Présent tous les soirs' }); assert.deepEqual({ ...r, lot: 0 }, { lot: 0, n: 1, ok: 1, left: 0, hand: [], no: [] }); const motif = DS.raisons;
assert.deepEqual([qui(did(100)).nick, rolesDe(did(100))], ['◎ Recrue_0', [R[7]]]); assert.deepEqual(motif, ['KRGG HOME : promotion, 1er classe ⊙ > Caporal ◎, par Ari']);
await V(); assert.deepEqual(l.people.find(p => p[0] === r0).slice(1, 3), ['◎ Recrue_0', 7]); assert.ok(l.people.find(p => p[0] === r0)[6] > T - 5000); assert.deepEqual(l.news, [[r0, 143]]); assert.deepEqual(await H(r0), [[8, 7, N.Ari, 'Présent tous les soirs', 'direct']]); assert.deepEqual((await journal())[0], ['give', [r0], 8, 7, 'Présent tous les soirs', 'site']);
await non('ari', 'promNow', { to: [[r0, 7]] }, 'prom_nobody');
r = await va('ari', 'promNow', { to: [[N.Kun, 7]] }); assert.equal(r.ok, 1); assert.deepEqual(await etats(N.Kun), [], 'propositions sans objet retirées');   // il était accepté en réunion
r = await va('ari', 'promUndo', { lot: r.lot }); assert.deepEqual([r.n, r.ok, r.left], [1, 1, 0]); assert.match(DS.raisons[0], /^KRGG HOME : promotion annulée, Caporal ◎ > 1er classe ⊙, par/); assert.deepEqual([qui(did(3)).nick, rolesDe(did(3))], ['⊙ Kun', [R[8]]]); assert.deepEqual(await etats(N.Kun), [[7, 'wait', N.Ari], [7, 'wait', N.Ari]]); assert.deepEqual(await H(N.Kun), []); assert.notEqual((await journal())[0][1][0], N.Kun); await vote([[N.Kun, 7]], 'yes');
r = await va('ari', 'promUndo', { lot: r.lot }).catch(() => ({ n: 0 })); assert.equal(r.n, 0);
assert.deepEqual(rolesDe(did(1)), [R[6], '5']); r = await va('ari', 'promNow', { to: [[await pid(8), 6]] }); assert.deepEqual(rolesDe(did(8)), [R[6]]); assert.equal(qui(did(8)).nick, '◉ Double');     // deux grades : les deux remplacés
r = await va('ari', 'promNow', { to: [[N.Haut, 6]] }); assert.deepEqual([r.ok, r.hand], [1, [N.Haut]]); assert.deepEqual([qui(did(4)).nick, rolesDe(did(4)).sort()], ['◎ Haut', ['55', R[6]].sort()]); await V(); assert.deepEqual(l.jobs.map(x => x.slice(1)), [[6, 'hand']]); assert.deepEqual(P('Haut').slice(1, 3), ['◎ Haut', 6]);
DS.strict = true; r = await va('ari', 'promNow', { to: [[N.Haut, 5]] }); assert.deepEqual([r.ok, r.hand], [1, [N.Haut]]); assert.deepEqual(rolesDe(did(4)).sort(), ['55', R[5]].sort()); assert.ok(DS.calls.some(c => c.startsWith('PUT')) && DS.calls.some(c => c.startsWith('DELETE'))); DS.strict = false;
step('promouvoir : rôle remplacé, autres rôles gardés, symbole changé, historique, journal ; annuler remet tout ; pseudo refusé par Discord : rôle seul');

{ const a = await pid(101), b = await pid(102), c = await pid(103); qui(did(102)).roles = [R[6]]; DS.gens.delete(did(101));          // parti, et déjà plus haut, pas encore relus
  r = await va('ari', 'promNow', { to: [[a, 7], [b, 7], [c, 7]] }); assert.deepEqual([r.n, r.ok, r.no.sort((x, y) => x[0] - y[0])], [3, 1, [[a, 'gone'], [b, 'haut']]]); assert.deepEqual((await journal())[0].slice(0, 2), ['give', [c]]); assert.deepEqual(await H(a), []); assert.deepEqual(rolesDe(did(102)), [R[6]]);
  const d = await pid(104); qui(did(104)).roles = []; const j0 = (await J_()).length; r = await va('ari', 'promNow', { to: [[d, 7]] }); assert.deepEqual([r.ok, r.no], [0, [[d, 'gone']]]); assert.equal((await J_()).length, j0, 'rien de fait : pas de ligne au journal'); qui(did(104)).roles = [R[8]];
  const e = await pid(105); DS.down.change = 1; r = await va('ari', 'promNow', { to: [[e, 7]] }); assert.deepEqual([r.ok, r.left], [0, 1]); await V(); assert.deepEqual(l.jobs.filter(x => x[2] === 'wait'), [[e, 7, 'wait']]); await non('ari', 'promNow', { to: [[e, 7]] }, 'prom_nobody'); r = await va('ari', 'promSuite', { lot: r.lot }); assert.deepEqual([r.ok, r.left, r.stop], [1, 0, '']);
  const f = await pid(106); DS.down.change = 99; r = await va('ari', 'promNow', { to: [[f, 7]] }); const lot = r.lot; for (let k = 0; k < 4; k++) r = await va('ari', 'promSuite', { lot }); assert.deepEqual([r.left, r.no], [0, [[f, 'err']]]); DS.down.change = 0; assert.deepEqual((await sql('SELECT state, n, err FROM prom_jobs WHERE lot = ?', lot))[0].n, 5); assert.ok((await ping()).salon.prom.failed === 1);
  const g = await pid(107); DS.down.frein = 1; r = await va('ari', 'promNow', { to: [[g, 7]] }); assert.equal(r.left, 1); const w = await cron(); assert.ok(w.some(x => x.startsWith('PATCH /guilds'))); assert.deepEqual(rolesDe(did(107)), [R[7]]);                       // Discord freine : fini par le Cron
  DS.bot = ['11']; await cron(11); const h = await pid(108); await non('ari', 'promNow', { to: [[h, 7]] }, 'prom_rights'); DS.bot = ['11', '77']; r = await va('ari', 'promDroits', { force: 1 }); assert.ok(r.ok);
  const k = await pid(109); DS.tard = () => { DS.bot = ['11']; }; await non('ari', 'promNow', { to: [[k, 7]] }, 'prom_rights'); assert.equal((await sql('SELECT COUNT(*) AS n FROM prom_jobs WHERE pid = ?', k))[0].n, 0); assert.ok(!(await J_()).some(x => x[3] === 'give' && x[4].includes(k))); DS.bot = ['11', '77']; await va('ari', 'promDroits', { force: 1 }); }
step('joueur parti, déjà plus haut, Discord en panne puis fini par le site ou le Cron, abandon après 5 essais, droits retirés en cours de route');

{ const tous = []; for (let k = 110; k < 130; k++) tous.push([await pid(k), 7]); r = await va('kae', 'promNow', { to: tous, reason: 'Formation du 30' }); assert.equal(r.n, 20); assert.ok(r.left > 0 && r.ok >= 10, 'une douzaine par appel : ' + r.ok); let n = 0; while (r.left && n++ < 5) r = await va('kae', 'promSuite', { lot: r.lot }); assert.deepEqual([r.ok, r.left], [20, 0]); assert.ok(tous.every(([p]) => l && p)); for (let k = 110; k < 130; k++) assert.deepEqual([qui(did(k)).nick, rolesDe(did(k))], ['◎ Recrue_' + (k - 100), [R[7]]]);
  const lot = r.lot; qui(did(115)).roles = [R[6]]; await sql('UPDATE med_people SET rank = 6 WHERE did = ?', did(115)); r = await va('kae', 'promUndo', { lot }); assert.equal(r.n, 19, 'celui qui est monté depuis garde son grade'); n = 0; while (r.left && n++ < 5) r = await va('kae', 'promSuite', { lot: r.lot }); assert.deepEqual([r.ok, r.left], [19, 0]); assert.deepEqual(rolesDe(did(112)), [R[8]]); assert.deepEqual(rolesDe(did(115)), [R[6]]); assert.deepEqual((await J_()).find(x => x[3] === 'give' && x[7] === 'Formation du 30')[4], [await pid(115)]); }
step('20 nouveaux d’un coup, puis annulés : par paquets, sans dépasser les limites');

/* ---------- 8) grade changé à la main sur Discord ---------- */
const relire = async () => { await sql("UPDATE meta SET at = 0 WHERE k = 'med:sync'"); await sql("DELETE FROM meta WHERE k = 'med:sync'"); for (let k = 0; k < 4; k++) await cron(); };
await va('ari', 'promProp', { to: [[N.Mira, 6], [N.Vosk, 3]] }); await relire(); { const j0 = (await J_()).length, v = (await V()).v; await relire(); assert.equal((await V()).v, v, 'relecture sans changement'); assert.equal((await J_()).length, j0);
  Object.assign(qui('1003'), { roles: [R[6]], nick: '◉ Mira' }); Object.assign(qui(did(3)), { roles: [R[8], R[7]] }); await relire(); const jj = (await J_()).slice(0, (await J_()).length - j0); assert.deepEqual(jj.map(x => [x[2], x[3], x[4], x[5], x[6], x[8]]).sort((a, b) => a[3] - b[3]), [[0, 'main', [N.Mira], 7, 6, 'discord'], [0, 'main', [N.Kun], 8, 7, 'discord']]); assert.deepEqual(await H(N.Mira), [[7, 6, 0, '', 'main']]); await V(); assert.equal(P('Mira')[2], 6); assert.ok(!l.props.some(p => [N.Mira, N.Kun].includes(p[1])), 'propositions sans objet retirées'); assert.ok(l.props.some(p => p[1] === N.Vosk)); }
r = await va('mira', 'promMine'); assert.deepEqual([r.p[2], r.h.map(x => x.slice(0, 2))], [6, [[7, 6]]]); assert.ok(r.h.every(x => x.length === 4), 'ni officier ni raison pour un membre');
step('grade changé à la main sur Discord : noté au journal et dans l’historique, propositions sans objet retirées');

/* ---------- 9) annonce ---------- */
r = await va('ari', 'promSalons'); assert.ok(r.l.some(c => c[0] === '90')); 
for (const p of (await V()).props) await vote([[p[1], p[2]]], p[1] === N.Rourke && p[2] === 4 || p[1] === N.Dunmore ? 'yes' : 'no');
await vote([[N.Vosk, 3]], 'yes'); await V(); assert.deepEqual(l.props.filter(p => p[7] === 'yes').map(p => [p[1], p[2]]).sort(), [[N.Rourke, 4], [N.Dunmore, 7], [N.Vosk, 3]].sort()); await sql("UPDATE med_people SET here = 1");
r = await va('ari', 'promVerif', { war: 143 }); assert.deepEqual([r.main, r.vu], [[], 3]); qui('1002').roles.push('55'); r = await va('ari', 'promVerif', { war: 143 }); assert.deepEqual(r.main, [N.Vosk]); qui('1002').roles = [R[5], '5'];
const ann = o => ({ war: 143, ch: '91', lang: 'both', msg: { fr: 'Merci à tous !', en: 'Thank you!' }, ping: true, nv: true, v: l.v, ...o });
await non('ari', 'promAnn', ann({ ch: '501' }), 'med_channel'); await non('ari', 'promAnn', ann({ v: '0' }), 'med_changed'); await non('ari', 'promAnn', ann({ war: 150, nv: false }), 'prom_nothing'); await non('ari', 'promAnn', ann({ msg: { fr: 'x'.repeat(MAX_MSG + 1) } }), 'invalid_text');
DS.down.post = 9; await non('ari', 'promAnn', ann(), 'discord_down'); DS.down.post = 0; Q.casse = 'INSERT INTO prom_jobs'; await non('ari', 'promAnn', ann(), 'server'); Q.casse = ''; assert.equal(DS.msgs.size, 0, 'message retiré si rien n’est enregistré'); assert.deepEqual(rolesDe(did(1)), [R[6], '5']); await V(); assert.equal(l.props.filter(p => p[7] === 'yes').length, 3);
const nouveaux = l.news.map(x => x[0]); r = await va('ari', 'promAnn', ann()); const M = [...DS.msgs.values()], t = JSON.stringify(M);
assert.equal(M.length, 1); assert.deepEqual([r.n, r.c], [2, nouveaux.length + 1]); assert.match(r.url, /\/91\/\d+$/); assert.ok(M[0].court.includes('Promotions de la guerre 143') && M[0].court.includes('War 143 promotions') && M[0].court.includes(`**Adjudant ∷** : <@1002>`)); assert.ok(M[0].flags & (1 << 15)); assert.ok(t.includes('Nouveaux membres / New members') && t.includes('Merci à tous !') && t.includes('/img/grades/annonce.jpg') && t.includes('#/promotions/moi'));
assert.ok(t.indexOf('Adjudant ∷') < t.indexOf('Sergent-chef ≡') && t.indexOf('Sergent-chef ≡') < t.indexOf('Caporal ◎')); assert.equal(M[0].allowed_mentions.users.length, new Set(M[0].allowed_mentions.users).size); assert.ok(M[0].allowed_mentions.users.includes(did(1)) && !M[0].allowed_mentions.parse.length);
let f = r.file; let n9 = 0; while (f.left && n9++ < 4) f = await va('ari', 'promSuite', { lot: f.lot }); assert.deepEqual([f.n, f.ok, f.left], [3, 3, 0]); assert.deepEqual([qui(did(1)).nick, rolesDe(did(1)).sort()], ['≡ Rourke', ['5', R[4]].sort()]); assert.deepEqual([qui(did(2)).nick, rolesDe(did(2)).sort()], ['◎ Dunmore', ['5', R[7]].sort()]); assert.equal(qui('1002').nick, '∷ Vosk');
await V(); assert.deepEqual([l.props, l.news], [[], []]); assert.deepEqual([l.ann.war, l.ann.n, l.ann.c, l.ann.name, l.ann.who], [143, 2, nouveaux.length + 1, 'annonces-fox', N.Ari]); r = await J_(); assert.equal(r[0][3], 'ann'); assert.equal(r[0][7], '#annonces-fox'); assert.ok(r[0][4].every(x => x.length === 3)); assert.deepEqual(r[0][4].find(x => x[0] === N.Rourke), [N.Rourke, 6, 4]); assert.deepEqual(await H(N.Rourke), [[6, 4, N.Ari, 'Op du 28', 'reunion']]);
assert.equal((await va('ari', 'promSalons')).last ?? '91', '91'); await non('ari', 'promAnn', ann({ v: l.v }), 'prom_nothing');
assert.deepEqual((await sql("SELECT state, COUNT(*) AS n FROM prom_props WHERE state IN ('given', 'ref', 'yes', 'no') GROUP BY state")).map(x => x.state).sort(), ['given', 'ref']);
step('annonce : version vérifiée, deux langues, mentions, rôles changés ensuite, nouveaux Caporaux ajoutés une seule fois ; pannes : rien de perdu');

{ const gr = [], Pm = new Map(); let id = 50000; for (let k = 0; k < 260; k++) { gr.push([id, k < 200 ? 2 + k % 5 : 7]); Pm.set(id, { did: '7000000000000' + id, name: '⊙ Joueur_' + k + ' | 名字', here: 1 }); id++; }
  const L = C.annLines(gr, [], p => Pm.get(p).name), K = { e: () => '<:k_gr_adc:1234567890123456789> ' };
  for (const lang of ['fr', 'en', 'both']) for (const pg of [true, false]) { const X = parties({ war: 143, lang, msg: { fr: 'é'.repeat(MAX_MSG), en: 'e'.repeat(MAX_MSG) }, ping: pg }, L, Pm, K); for (const x of X) { assert.ok(x.court.length <= 2000, lang + x.court.length); assert.ok(x.kids.filter(k => k.type === 10).reduce((n, k) => n + k.content.length, 0) <= 4000, lang); assert.ok(x.users.length <= 100 && x.kids.length < 38); } assert.equal(new Set(X.flatMap(x => x.users)).size, pg ? 260 : 0); [...Pm.values()].forEach((p, k) => assert.equal(X.filter(x => pg ? x.court.includes(`<@${p.did}>`) : new RegExp(`Joueur\\\\_${k}(?!\\d)`).test(x.court)).length, 1, lang + k)); } }
{ // longue annonce : 60 promus, messages et rôles finis par le Cron si la page est fermée
  for (let k = 0; k < 60; k++) gens(did(300 + k), '◎ Long_' + k, [R[7]]); await relire(); await V(); const x = l.people.filter(p => p[1].includes('Long_')).map(p => [p[0], 6]); assert.equal(x.length, 60); await va('ari', 'promProp', { to: x }); await vote(x, 'yes'); await V(); DS.msgs.clear(); const r = await va('ari', 'promAnn', ann({ v: l.v, lang: 'fr', msg: { fr: 'é'.repeat(MAX_MSG) } })); assert.equal(r.n, 60); let n = 0; while ((await sql("SELECT COUNT(*) AS n FROM prom_jobs WHERE state = 'wait'"))[0].n && n++ < 12) await cron(); assert.ok(n <= 8, 'passages du Cron : ' + n); assert.ok(x.every((_, k) => qui(did(300 + k)).nick === '◉ Long_' + k)); assert.ok([...DS.msgs.values()].every(m => m.flags & (1 << 15))); }
step('pire cas dans les limites de Discord ; longue annonce : rôles finis par le Cron, page fermée');

/* ---------- 10) /setpromotion ---------- */
let msg = null;
const OFF = { user: { id: '1001', username: 'kae', global_name: 'Kaelen' }, nick: '✬ Kaelen', roles: [R[1]] };
async function dc(i, q = {}) {
  const u = { id: '1003', username: 'mira', global_name: 'Mira', ...q.user }, member = { user: u, nick: '◉ Mira', roles: [R[6]], joined_at: '2025-01-01T00:00:00+00:00', ...q, user: u };
  const body = JSON.stringify({ application_id: APP, guild_id: GUILD, channel_id: '1', locale: 'fr', token: 'tok', member, ...i }), stamp = String(Math.floor(T / 1000));
  T += 1000; const w = await post('/discord', body, { 'X-Signature-Ed25519': crypto.sign(null, Buffer.from(stamp + body), DK.privateKey).toString('hex'), 'X-Signature-Timestamp': stamp }), x = await w.text();
  msg = DS.hooks.filter(h => h[1] === 'original').map(h => h[2]).pop(); if (msg) assert.ok(msg.components[0].components.length < 38); return { status: w.status, x, t: msg ? JSON.stringify(msg) : '' };
}
const resolu = ids => ({ users: Object.fromEntries(ids.map(n => [n, { ...(qui(n) || { user: { id: n, username: 'parti' } }).user, ...(n === did(99) ? { bot: true } : {}) }])), members: Object.fromEntries(ids.filter(qui).map(n => [n, { nick: qui(n).nick, roles: qui(n).roles, joined_at: qui(n).joined_at }])) });
const cmd = (sous, options, ids = []) => ({ type: 2, data: { name: 'setpromotion', options: [{ name: sous, type: 1, options: Object.entries(options).map(([name, value]) => ({ name, type: 3, value })) }], resolved: resolu(ids) } });
const jou = (n, grade, o = {}) => cmd('joueur', { joueur: n, grade, ...o }, [n]), clic = (custom_id, data = {}) => ({ type: 3, data: { custom_id, component_type: 2, ...data }, message: { flags: 64 } });
const bout = k => msg.components[0].components.flatMap(c => c.components || []).find(b => (b.custom_id || '').startsWith(k));
const sug = async (joueur, v = '', q = OFF, o = {}) => JSON.parse((await dc({ type: 4, ...o, data: { name: 'setpromotion', options: [{ name: 'joueur', type: 1, options: [...(joueur ? [{ name: 'joueur', type: 6, value: joueur }] : []), { name: 'grade', type: 3, value: v, focused: true }] }] } }, q)).x).data.choices;
gens(did(400), '⊙ Neuf', [R[8]]); gens(did(401), '⊟ Mac', [R[5], '5']); gens(did(402), '⊙ Lou', [R[8]]); await relire();
assert.deepEqual((await sug(did(401))).map(x => [x.name, x.value]), [['≡ Sergent-chef · grade suivant', '4'], ['∷ Adjudant · saute 1 grade', '3'], ['≣ Adjudant-chef · saute 2 grades', '2']]); assert.deepEqual((await sug(did(401), 'adj')).map(x => x.value), ['3', '2']); assert.equal((await sug('')).length, 6); assert.equal((await sug('424242')).length, 6);
assert.deepEqual((await sug(did(5))).map(x => x.value), ['0']); assert.match((await sug('1001'))[0].name, /vote des officiers/); assert.equal((await sug(did(401), '', {})).length, 0); assert.match((await sug(did(401), '', OFF, { locale: 'en-US' }))[0].name, /next rank/); assert.match((await sug(did(401), '', OFF, { locale: 'zh-CN' }))[0].name, /下一军衔/);
let d = await dc(jou(did(401), '4')); assert.match(d.t, /réservée aux officiers/);
d = await dc(jou(did(401), '4', { raison: 'Chef de char' }), OFF); assert.match(d.t, /Proposition ajoutée/); assert.match(d.t, /réunion de fin de guerre/); assert.match(d.t, /\*\*Sergent-chef ≡\*\* pour <@900000401>/); assert.match(d.t, /« Chef de char »/); await V(); assert.deepEqual(l.props.map(p => [p[1], p[2], p[4], p[6]]), [[await pid(401), 4, N.Kaelen, 'discord']]); assert.deepEqual(rolesDe(did(401)), [R[5], '5']);
const an = bout('sku:pr:off').custom_id; d = await dc(clic(an)); assert.match(d.t, /réservée/); d = await dc(clic(an), OFF); assert.match(d.t, /Proposition annulée/); assert.equal((await V()).props.length, 0); d = await dc(clic(bout('sku:pr:on').custom_id), OFF); assert.match(d.t, /Proposition ajoutée/); assert.match(d.t, /Chef de char/); assert.equal((await V()).props.length, 1);
d = await dc(jou(did(401), 'Adjudant'), OFF); assert.match(d.t, /Proposition à jour/); assert.ok(!bout('sku:pr:off')); await V(); assert.deepEqual(l.props.map(p => [p[2], p[3]]), [[3, 'Chef de char']]);
for (const [x, m] of [[jou(did(401), '5'), /déjà Sergent/], [jou(did(401), '6'), /déjà Sergent/], [jou(did(401), 'truc'), /introuvable/], [jou(did(5), '2'), /plus haut grade/], [jou('1001', '2'), /vote des officiers/], [jou(did(6), '7'), /pas de grade Foxhole/], [jou(did(101), '7'), /plus sur le serveur/]]) { d = await dc(x, OFF); assert.match(d.t, m); }
gens(did(99), 'Robot', []); d = await dc(jou(did(99), '7'), OFF); assert.match(d.t, /bot n’a pas/); DS.gens.delete(did(99));
d = await dc(jou(did(400), '7', { raison: 'Bienvenue' }), OFF); assert.match(d.t, /Promotion faite : Caporal ◎/); assert.match(d.t, /Rôle et symbole changés/); assert.deepEqual([qui(did(400)).nick, rolesDe(did(400))], ['◎ Neuf', [R[7]]]); assert.deepEqual((await journal())[0], ['give', [await pid(400)], 8, 7, 'Bienvenue', 'discord']);
const and = bout('sku:pr:off').custom_id; d = await dc(clic(and), OFF); assert.match(d.t, /Promotion annulée/); assert.match(d.t, /de nouveau 1er classe ⊙/); assert.deepEqual([qui(did(400)).nick, rolesDe(did(400))], ['⊙ Neuf', [R[8]]]); d = await dc(clic(and), OFF); assert.match(d.t, /Trop tard/);
d = await dc(jou(did(400), '7', { quand: 'reunion' }), OFF); assert.match(d.t, /Proposition ajoutée/); assert.deepEqual(rolesDe(did(400)), [R[8]]); d = await dc(jou(did(401), '4', { quand: 'now' }), OFF); assert.match(d.t, /Promotion faite/); assert.deepEqual(rolesDe(did(401)).sort(), ['5', R[4]].sort());
DS.bot = ['11']; await va('ari', 'promDroits', { force: 1 }); d = await dc(jou(did(402), '7'), OFF); assert.match(d.t, /Gérer les rôles/); assert.deepEqual(rolesDe(did(402)), [R[8]]); DS.bot = ['11', '77']; await va('ari', 'promDroits', { force: 1 });
d = await dc({ ...jou(did(402), '7'), locale: 'en-US' }, { ...OFF, roles: [...OFF.roles, '884815999273164840'] }); assert.match(d.t, /Promoted: Caporal/); DS.down.change = 1; gens(did(403), '⊙ Tard', [R[8]]); d = await dc(jou(did(403), '7'), OFF); assert.match(d.t, /pas encore changé/); d = await dc(clic(bout('sku:pr:suite').custom_id), OFF); assert.match(d.t, /Promotion faite/); assert.deepEqual(rolesDe(did(403)), [R[7]]);
step('/setpromotion joueur : grades proposés pendant la frappe, réunion ou tout de suite, annuler, remettre, continuer, refus clairs, trois langues');

/* ---------- 10 bis) même grade proposé par plusieurs officiers ; commandes en anglais ---------- */
{ gens('1005', '✬ Zest', [R[1]]); gens(did(404), '⊟ Nyx', [R[5]]); const ZEST = { user: { id: '1005', username: 'zest', global_name: 'Zest' }, nick: '✬ Zest', roles: [R[1]] }, guerre = n => sql("UPDATE meta SET v = ? WHERE k = 'war'", JSON.stringify({ n, active: true, start: T - 20 * J, faction: 'W' }));
  d = await dc(jou(did(404), '4'), OFF); assert.match(d.t, /Proposition ajoutée/); assert.ok(!/fois/.test(d.t)); await va('ari', 'promProp', { to: [[await pid(404), 4]], reason: '' }); d = await dc(jou(did(404), '4', { raison: 'Trois fronts' }), ZEST); assert.match(d.t, /« Trois fronts »\\n\*\*Proposé 3 fois\*\*, avec Kaelen et Ari"/);
  d = await dc(clic(bout('sku:pr:off').custom_id), ZEST); d = await dc(clic(bout('sku:pr:on').custom_id), ZEST); assert.match(d.t, /\*\*Proposé 3 fois\*\*/); d = await dc(jou(did(404), '3'), ZEST); assert.match(d.t, /Proposition à jour/); assert.ok(!/fois/.test(d.t));   // un autre grade ne compte pas
  await guerre(144); d = await dc(jou(did(404), '4'), ZEST); assert.ok(!/fois/.test(d.t)); await guerre(143); step('même grade déjà proposé par d’autres officiers : dit sur la réponse, aussi après Remettre ; un autre grade ou une autre guerre ne compte pas');

  const en = (n, rank, o = {}) => cmd('player', { player: n, rank, ...o }, [n]), choix = async v => JSON.parse((await dc({ type: 4, data: { name: 'setpromotion', options: [{ name: 'player', type: 1, options: [{ name: 'player', type: 6, value: did(404) }, { name: 'rank', type: 3, value: v, focused: true }] }] } }, OFF)).x).data.choices;
  assert.deepEqual((await choix('')).map(x => x.name), ['≡ Sergent-chef · next rank', '∷ Adjudant · skips 1 rank', '≣ Adjudant-chef · skips 2 ranks']); d = await dc(en(did(404), '4')); assert.match(d.t, /for officers only/);
  d = await dc(en(did(404), '4', { reason: 'Three fronts' }), ZEST); assert.match(d.t, /Proposal updated/); assert.match(d.t, /“Three fronts”\\n\*\*Proposed 3 times\*\*, with Kaelen and Ari"/); await va('ari', 'promOff', { ids: (await V()).props.filter(x => x[2] === 4).map(x => x[0]) });
  d = await dc(en(did(404), '4'), OFF); assert.match(d.t, /Proposal added/); assert.match(bout('sku:pr:off').custom_id, /^sku:pr:off:p[a-z0-9]+:en$/); d = await dc(clic(bout('sku:pr:off').custom_id), OFF); assert.match(d.t, /Proposal undone/); d = await dc(clic(bout('sku:pr:on').custom_id), OFF); assert.match(d.t, /Proposal added/);
  DS.down.change = 1; d = await dc(en(did(404), '4', { when: 'now' }), OFF); assert.match(d.t, /not changed yet/); d = await dc(clic(bout('sku:pr:suite').custom_id), OFF); assert.match(d.t, /Promoted: Sergent-chef/); assert.deepEqual(rolesDe(did(404)), [R[4]]); d = await dc(clic(bout('sku:pr:off').custom_id), OFF); assert.match(d.t, /Promotion undone/); assert.deepEqual(rolesDe(did(404)), [R[5]]);
  step('/setpromotion player : suggestions, réponses et boutons en anglais, mêmes règles'); }

/* ---------- 11) /setpromotion vocal ---------- */
const vs = (u, ch) => ({ user_id: u, channel_id: ch, session_id: 'a' }); for (let k = 0; k < 6; k++) gens(did(500 + k), '⊙ Voix' + k, [R[8]]);
const salle = ids => { DS.voix = { voice_states: ids.map(n => vs(n, '501')), members: ids.map(n => qui(n)) }; T += 30e3; };
salle(['1001', '1003', did(401), ...[0, 1, 2, 3].map(k => did(500 + k)), did(6)]); d = await dc(cmd('vocal', {})); assert.match(d.t, /réservée/); d = await dc(cmd('vocal', { raison: 'Op du 1er' }), OFF); assert.match(d.t, /Passer 4 nouveaux Caporal ◎/); assert.match(d.t, /<#501>, ton salon · « Op du 1er »/); assert.match(d.t, /Les 2 membres du salon gardent leur grade/);
let me = bout('sku:pr:s0'); assert.deepEqual(me.default_values.map(x => x.id), [0, 1, 2, 3].map(k => did(500 + k))); d = await dc(clic(me.custom_id, { component_type: 5, values: [did(500), did(504), did(401)], resolved: resolu([did(500), did(504), did(401)]) }), OFF); assert.match(d.t, /Passer 2 nouveaux/); assert.match(d.t, /Pas ajouté : Mac/);
d = await dc(clic(bout('sku:pr:s0').custom_id, { component_type: 5, values: [] }), OFF); assert.ok(bout('sku:pr:go').disabled); d = await dc(clic(bout('sku:pr:all').custom_id), OFF); assert.match(d.t, /Passer 4 nouveaux/); const go = bout('sku:pr:go').custom_id; d = await dc(clic(go), { ...OFF, user: { id: '1009', username: 'x' } }); assert.match(d.t, /expiré/);
d = await dc(clic(go), OFF); assert.match(d.t, /4 nouveaux membres/); assert.match(d.t, /\*\*Voix0, Voix1, Voix2 et Voix3\*\* sont Caporal ◎/); assert.ok([0, 1, 2, 3].every(k => qui(did(500 + k)).nick === '◎ Voix' + k)); assert.deepEqual((await journal())[0].slice(2), [8, 7, 'Op du 1er', 'discord']); d = await dc(clic(go), OFF); assert.match(d.t, /expiré/);
d = await dc(cmd('vocal', {}), OFF); d = await dc(cmd('vocal', {}), OFF); salle(['1001', '1003']); d = await dc(cmd('vocal', {}), OFF); assert.match(d.t, /Aucun nouveau/); salle([did(500)]); d = await dc(cmd('vocal', {}), OFF); assert.match(d.t, /aucun salon vocal/); DS.down.gateway = 1; T += 30e3; d = await dc(cmd('vocal', {}), OFF); assert.match(d.t, /ne donne pas la liste/);
for (let k = 0; k < 30; k++) gens(did(600 + k), '⊙ Foule' + k, [R[8]]); salle(['1001', ...Array.from({ length: 30 }, (_, k) => did(600 + k))]); d = await dc(cmd('vocal', {}), OFF); assert.match(d.t, /Passer 30 nouveaux/); assert.deepEqual(['s0', 's1', 's2'].map(k => (bout('sku:pr:' + k) || { default_values: [] }).default_values.length), [25, 5, 0]); d = await dc(clic(bout('sku:pr:go').custom_id), OFF); assert.match(d.t, /pas encore changés/); const su = bout('sku:pr:suite').custom_id; d = await dc(clic(su), OFF); let nn = 0; while (bout('sku:pr:suite') && nn++ < 4) d = await dc(clic(su), OFF); assert.match(d.t, /30 nouveaux membres/); assert.ok(Array.from({ length: 30 }, (_, k) => qui(did(600 + k))).every(x => x.roles[0] === R[7]));
d = await dc(clic(bout('sku:pr:off').custom_id), OFF); assert.match(d.t, /Promotion annulée/); let n11 = 0; while ((await sql("SELECT COUNT(*) AS n FROM prom_jobs WHERE state = 'wait'"))[0].n && n11++ < 6) await cron(); assert.ok(Array.from({ length: 30 }, (_, k) => qui(did(600 + k))).every(x => x.roles[0] === R[8] && x.nick.startsWith('⊙')));
gens(did(700), '⊙ Newbie', [R[8]]); salle(['1001', did(700)]); d = await dc(cmd('voice', { reason: 'Welcome' }), OFF); assert.match(d.t, /Make 1 newcomer Caporal ◎/); assert.match(d.t, /your channel · “Welcome”/); d = await dc(clic(bout('sku:pr:all').custom_id), OFF); assert.match(d.t, /Make Caporal \(1\)/); d = await dc(clic(bout('sku:pr:go').custom_id), OFF); assert.match(d.t, /1 new member\b/); assert.deepEqual(rolesDe(did(700)), [R[7]]);
step('/setpromotion vocal (en anglais : voice) : nouveaux du salon, retirer, ajouter, tout remettre, passer, annuler ; 30 nouveaux par paquets ; salon vide, panne');

/* ---------- 12) reprise de l'ancienne liste (Google Doc) ---------- */
const LK = paire(); env.PROM_KEY = pub(LK);
const reprise = async (o, k = LK) => { const data = JSON.stringify(o); return JSON.parse(await (await post('/promotions', { data, sig: crypto.sign(null, Buffer.from(crypto.createHash('sha256').update(data).digest('hex')), k.privateKey).toString('hex') })).text()); };
assert.equal((await reprise({ at: T }, DK)).error, 'forbidden'); assert.equal((await reprise({ at: T - 11 * MIN })).error, 'forbidden'); assert.equal(JSON.parse(await (await post('/promotions', { data: '{}' })).text()).error, 'forbidden');
const tous = (await reprise({ at: T })).data, lui = (await va('ari', 'promList')).me, chef = tous.find(x => x[2] < 2 && x[0] !== lui && x[3])[0], [f1, f2] = ['⊙ Foule1', '⊙ Foule2'].map(n => tous.find(x => x[1] === n)[0]);
assert.ok(tous.length > 40 && tous.every(x => x.length === 4) && !/90000\d{4}/.test(JSON.stringify(tous)));
const rep = (await reprise({ at: T, by: chef, to: [[f1, 7], [f2, 6], [chef, 4]] })).data; assert.equal(rep.n, 2); assert.deepEqual(DS.calls, []);   // proposés seulement : Discord n'est même pas appelé
const gd = (await va('ari', 'promList')).props.filter(x => x[6] === 'gdoc'); assert.deepEqual(gd.map(x => [x[1], x[2], x[3], x[4], x[7], x[8]]), [[f1, 7, '', chef, 'wait', 143], [f2, 6, '', chef, 'wait', 143]]);
assert.deepEqual((await sql("SELECT act, who, src, a, b FROM prom_log WHERE src = 'gdoc' ORDER BY b")).map(x => [x.act, x.who, x.src, x.a, x.b]), [['prop', chef, 'gdoc', 8, 6], ['prop', chef, 'gdoc', 8, 7]]);
assert.equal((await reprise({ at: T })).error, 'med_done'); assert.equal((await reprise({ at: T, by: chef, to: [[f1, 5]] })).error, 'med_done');
assert.equal((await va('ari', 'promUndo', { lot: rep.lot })).n, 2); assert.equal((await va('ari', 'promList')).props.filter(x => x[6] === 'gdoc').length, 0);
step('ancienne liste : signature, une seule fois, au nom de l’officier, propositions seulement, annulable d’un coup');

/* ---------- 13) emojis, ping, journal par pages, secrets ---------- */
for (let k = 0; k < 20; k++) await cron(); assert.equal(DS.emo.filter(x => x.name.startsWith('k_gr_')).length, 9); assert.ok(DS.emo.every(x => /^[a-z0-9_]{2,32}$/.test(x.name)));
let p = await ping(); assert.equal(p.rev, 19); p = p.salon.prom; assert.deepEqual([p.jobs, p.failed, p.job, p.bot.ok], [0, 1, false, true]); const tout = JSON.stringify(await ping()); assert.ok(!tout.includes('jeton') && !tout.includes(KEY) && !/90000\d{4}|88053\d{13}/.test(tout));
r = await va('ari', 'promLog'); assert.equal(r.n, 300); r = await va('ari', 'promLog', { avant: r.l[2][0] }); assert.ok(r.l.length); await non('ari', 'promLog', { avant: 'x' }, 'invalid_number');
assert.deepEqual(await sql("SELECT k FROM meta WHERE k LIKE 'prom:v:%' OR k IN ('prom:lock', 'prom:ann', 'prom:job')"), []);
step('drapeaux ajoutés aux emojis du bot ; /ping ; journal par pages ; rien de secret, rien qui traîne');
console.error = muet; console.log(`${ok} étapes bonnes (au plus ${maxi.net} appels réseau et ${maxi.d1} requêtes par passage)`);
