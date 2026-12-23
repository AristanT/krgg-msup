// Banc de test de l'annonce du mot du jour (worker/src/salon-mot.js) : le Worker dans Node (base D1 simulée), API Discord simulée, et le vrai
// script Google (apps-script/Code.gs, action motVeille) joué par gas.mjs avec ses onglets « Mots » et « MotsScores ».
// Midi à Paris (hiver, été, changements d'heure), une seule annonce par jour et par salon, français et anglais, classement comparé à celui
// que voit un membre sur le site, personne n'a joué, ancien script, Google muet, salon interdit puis rouvert, Discord en panne ou qui
// freine, arrêt à 18 h, deux passages en même temps, tuiles créées à l'avance, droits du bot, beaucoup de joueurs, limites de Discord.
// Lancer : node worker/test/salon-mot.mjs
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { d1 } from './d1.mjs';
import { clock } from './gas.mjs';
import { flat, nComp } from './volets.mjs';
import { USERS, ROOT, MOTS, KEY, makeGoogle, freshen, codeNew, sess } from './common.mjs';

const worker = (await import('../src/index.js')).default;
const { schema } = await import('../src/db.js');
const { motCron, build, paris, peutEcrire } = await import('../src/salon-mot.js');
const API = 'http://discord.test/api/v10', APP = '1580670637133795526', GUILD = '815567975603109909', SCRIPT_URL = 'http://script.test/exec';
const FR = '1447588400797323427', EN = '1447588504791154782', JOUR = 864e5, H = 36e5;
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };

/* ---------- horloge : la même pour le Worker (Date.now) et le script ---------- */
const at = t => { const v = typeof t === 'number' ? t : Date.parse(t); clock.set(v); return v; };
Date.now = () => clock.get();

/* ---------- Discord simulé ---------- */
const DS = { calls: [], msgs: [], emo: [], next: 5000, deny: {}, down: 0, slow: 0, site: true, perm: '3072', ow: { [FR]: [], [EN]: [] }, nonces: new Map() };
const GS = { on: true, html: false, calls: 0, G: null };
const res = (body, status = 200, h = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url === SCRIPT_URL) {
    GS.calls++; assert.equal(m, 'POST');
    if (!GS.on) throw new TypeError('réseau coupé'); if (GS.html) return new Response('<html>erreur</html>', { status: 200 });
    return res(GS.G.call(body, 7000 + GS.calls));
  }
  if (url.startsWith('https://aristant.github.io/krgg-msup/img/bot/')) { DS.calls.push('IMG'); return DS.site ? new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 }) : new Response('', { status: 404 }); }
  assert.ok(url.startsWith(API), 'adresse inattendue : ' + url);
  const p = url.slice(API.length); DS.calls.push(m + ' ' + p);
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (DS.down) { DS.down--; return res({ message: 'panne' }, 500); }
  if (p === `/applications/${APP}/emojis`) { if (m === 'GET') return res({ items: DS.emo }); const e = { name: body.name, id: String(DS.next++), animated: false }; assert.ok(/^\w{2,32}$/.test(e.name) && body.image.startsWith('data:image/png;base64,')); DS.emo.push(e); return res(e, 201); }
  if (p === `/guilds/${GUILD}/members/${APP}`) return res({ user: { id: APP }, roles: ['11'] });
  if (p === `/guilds/${GUILD}/roles`) return res([{ id: GUILD, permissions: DS.perm }, { id: '11', permissions: '0' }, { id: '12', permissions: '8' }]);
  const c = /^\/channels\/(\d+)(\/messages)?$/.exec(p); assert.ok(c, 'route inattendue : ' + p);
  if (DS.deny[c[1]]) return res({ message: 'Missing Access', code: 50001 }, 403);
  if (!c[2]) return res({ id: c[1], permission_overwrites: DS.ow[c[1]] });
  assert.equal(m, 'POST');
  if (DS.slow) { DS.slow--; return res({ retry_after: 0.05 }, 429); }
  assert.equal(body.enforce_nonce, true); assert.ok(typeof body.nonce === 'string' && body.nonce.length <= 25);
  if (DS.nonces.has(body.nonce)) return res({ id: DS.nonces.get(body.nonce) });   // même message déjà créé il y a peu
  const id = String(DS.next++); DS.nonces.set(body.nonce, id); DS.msgs.push({ id, ch: c[1], body, at: clock.get() }); return res({ id });
};

/* ---------- Worker ---------- */
const RAW = d1(), Q = { n: 0 };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)), all: () => (Q.n++, st.all()), run: () => (Q.n++, st.run()), first: c => (Q.n++, st.first(c)), raw: () => (Q.n++, st.raw()) });
const DB = { prepare: q => wrapSt(RAW.prepare(q)), batch: l => { Q.n += l.length; return RAW.batch(l.map(s => s._st || s)); }, exec: q => RAW.exec(q) };
const env = { DB, LOGI_KEY: KEY, DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_API: API, SCRIPT_URL, MOT_CHANNEL_FR: FR, MOT_CHANNEL_EN: EN };
await schema(env);
const net = () => DS.calls.length;
// un passage du Cron, comme Cloudflare le lance ; limites de l'offre gratuite vérifiées à chaque fois
async function cron(t, e = env) {
  if (t !== undefined) at(t);
  DS.calls = []; Q.n = 0; const g = GS.calls, w = [];
  await worker.scheduled({}, e, { waitUntil: p => w.push(p) }); await Promise.all(w);
  assert.ok(net() + 2 * (GS.calls - g) <= 40, `appels réseau : ${net()}`); assert.ok(Q.n <= 45, `requêtes D1 : ${Q.n}`);
  return { net: net(), google: GS.calls - g };
}
const ping = async (e = env) => (await (await worker.fetch(new Request('http://krgg-api.test/ping'), e)).json()).data;
const last = async () => (await ping()).salon.mot.last;
const oublier = async () => { await RAW.prepare("DELETE FROM meta WHERE k = 'mot:last'").run(); DS.msgs = []; DS.nonces.clear(); };
const textes = b => b.components[0].components.filter(c => c.type === 10).map(c => c.content);
const nu = s => s.replace(/<:k_mot(\w?):\d+>/g, (m, c) => (c ? `[${c}]` : '[jeu]'));

/* ---------- script Google : 4 membres, une partie finie = une ligne de MotsScores ---------- */
const G = GS.G = makeGoogle(codeNew(), 'G', true); G.main.auto = true;
const DEBUT = Date.parse(MOTS.debut);
const sessions = () => { Object.values(USERS).forEach(([s, k]) => { if (!k.includes('@')) G.S.props.set('s_' + s, JSON.stringify({ e: k, x: clock.get() + 30 * JOUR })); }); freshen(G); };
const jour = j => Math.round(DEBUT / JOUR) + j;
let seed = 100;
const joue = (u, m, d, n, trouve = true, lg = 'fr') => { const r = G.call({ action: 'motFin', session: USERS[u][0], mode: m, day: jour(d), lg, g: Array.from({ length: n }, (_, i) => 'abcd' + 'efghij'[i]), ok: trouve }, ++seed); assert.ok(r.ok, r.error); return r.data; };
const mots = d => G.main.getSheetByName('Mots').rows[d + 1];

/* ---------- 1) heure de Paris ---------- */
for (const [t, h, v] of [['2026-12-23T10:59:59Z', 11, '2026-12-22'], ['2026-12-23T11:00:00Z', 12, '2026-12-22'], ['2026-12-23T23:30:00Z', 0, '2026-12-23'], ['2027-07-01T09:59:00Z', 11, '2027-06-30'], ['2027-07-01T10:00:00Z', 12, '2027-06-30'],
  ['2027-03-28T10:00:00Z', 12, '2027-03-27'], ['2027-10-31T11:00:00Z', 12, '2027-10-30'], ['2027-01-01T11:00:00Z', 12, '2026-12-31'], ['2028-03-01T11:00:00Z', 12, '2028-02-29']]) assert.deepEqual(paris(Date.parse(t)), { h, veille: v }, t);
step('heure de Paris et veille : hiver, été, changements d’heure, nouvel an, 29 février');

/* ---------- 2) préparation : tuiles et droits, rien d'envoyé ---------- */
at('2026-12-22T03:00:00Z'); sessions();
let r = await cron(); assert.equal(GS.calls, 0); assert.equal(DS.msgs.length, 0);
let p = await ping(); assert.equal(p.rev, 11); assert.deepEqual(p.salon.mot.droits, { fr: true, en: true }); assert.equal(p.salon.mot.ready, true); assert.equal(p.salon.mot.last, null);
let n = 1; while (DS.emo.length < 34 && n < 10) { await cron(clock.get() + 3e5); n++; }
assert.ok(n <= 4, 'tuiles créées en ' + n + ' passages'); assert.equal(new Set(DS.emo.map(e => e.name)).size, 34); assert.equal((await ping()).salon.mot.tuiles, '34/34');
r = await cron(clock.get() + 3e5); assert.equal(r.net, 0); assert.equal(DS.msgs.length, 0);
assert.ok(!JSON.stringify(await ping()).includes('jeton') && !JSON.stringify(await ping()).includes(KEY));
step(`34 tuiles créées en ${n} passages, droits vérifiés, puis plus aucun appel ; rien d’envoyé, rien de secret dans /ping`);

/* ---------- 3) une journée : quatre joueurs, deux modes ---------- */
at('2026-12-22T12:00:00Z'); sessions();
joue('mira', 'foxhole', 0, 4); at('2026-12-22T13:00:00Z'); joue('vosk', 'foxhole', 0, 2, true, 'en'); joue('kae', 'foxhole', 0, 2); joue('ari', 'foxhole', 0, 6, false);
joue('ari', 'normal', 0, 1); joue('mira', 'normal', 0, 5);
at('2026-12-22T23:30:00Z'); sessions(); joue('vosk', 'normal', 1, 3);   // le 23 à 0 h 30 : mot du nouveau jour, pas annoncé à midi
await cron('2026-12-23T10:55:00Z'); assert.equal(GS.calls, 0); assert.equal(DS.msgs.length, 0);
r = await cron('2026-12-23T11:00:00Z'); assert.equal(r.google, 1); assert.deepEqual(DS.calls, [`POST /channels/${FR}/messages`, `POST /channels/${EN}/messages`]);
assert.deepEqual(DS.msgs.map(m => m.ch), [FR, EN]);
const T = (w, s) => [...w.toLowerCase().normalize('NFD').replace(/œ/g, 'oe').replace(/[^a-z]/g, '')].map(c => `[${c}]`).join('') + (s || '');
const L0 = mots(0);
assert.deepEqual(textes(DS.msgs[0].body).map(nu), ['## [jeu] Mot du jour : le classement d’hier\n-# mardi 22 décembre · 4 joueurs, classés par nombre d’essais', `### Foxhole\n${T(L0[1])}`, '[2] **Vosk**, **Kaelen** 👑\n[4] Mira\n[0] Ari', `### Normal\n${T(L0[5])}`, '[1] **Ari** 👑\n[5] Mira']);
assert.deepEqual(textes(DS.msgs[1].body).map(nu), ['## [jeu] Word of the day: yesterday’s ranking\n-# Tuesday 22 December · 4 players, ranked by number of guesses', `### Foxhole\n${T(L0[2])}`, '[2] **Vosk**, **Kaelen** 👑\n[4] Mira\n[0] Ari', `### Normal\n${T(L0[6])}`, '[1] **Ari** 👑\n[5] Mira']);
for (const { body: b } of DS.msgs) {
  assert.deepEqual(b.allowed_mentions, { parse: [] }); assert.equal(b.flags, 1 << 15); assert.ok(!('accent_color' in b.components[0])); assert.ok(!JSON.stringify(b).includes('d:100'), 'pas d’identifiant de compte');
  const bt = flat(b.components).filter(c => c.type === 2); assert.deepEqual(bt.map(x => [x.style, x.url]), [[5, 'https://aristant.github.io/krgg-msup/#/accueil']]);
}
let l = await last(); assert.equal(l.day, '2026-12-22'); assert.equal(l.n, 4); assert.equal(l.err, ''); assert.deepEqual(Object.keys(l.sent), ['fr', 'en']);
step('midi pile : un message en français, un en anglais, bon mot, égalité, couronne, raté à la fin, partie du jour même pas comptée');
// même ordre que ce que voit un membre sur le site
{ sessions(); const v = G.call({ action: 'motVoir', session: USERS.mira[0], mode: 'foxhole', day: jour(0) }, ++seed).data.d.map(x => x[0]); assert.deepEqual(textes(DS.msgs[0].body)[2].replace(/<[^>]+>|\*|👑/g, '').split(/[,\n]/).map(x => x.trim()), v); }
step('même ordre que le classement du site');
for (let t = Date.parse('2026-12-23T11:05:00Z'); t < Date.parse('2026-12-24T10:59:00Z'); t += 3e5) { r = await cron(t); assert.equal(r.google, 0); }
assert.equal(DS.msgs.length, 2); step('plus rien jusqu’au lendemain midi (287 passages)');

/* ---------- 4) jours sans joueur, un seul mode ---------- */
at('2026-12-23T20:00:00Z'); sessions(); G.main.getSheetByName('MotsScores').rows.splice(-1, 1); G.run('viderCache');
r = await cron('2026-12-24T11:00:00Z'); assert.equal(r.google, 1); assert.equal(DS.msgs.length, 2); assert.equal((await last()).n, 0);
r = await cron('2026-12-24T11:05:00Z'); assert.equal(r.google, 0); step('personne n’a joué la veille : pas de message, une seule question à Google');
at('2026-12-24T18:00:00Z'); sessions(); joue('mira', 'normal', 2, 3); DS.msgs = [];
await cron('2026-12-25T11:01:00Z'); assert.equal(DS.msgs.length, 2);
assert.deepEqual(textes(DS.msgs[0].body).map(nu).slice(0, 3), ['## [jeu] Mot du jour : le classement d’hier\n-# jeudi 24 décembre · 1 joueur', `### Foxhole\n${T(mots(2)[1])}`, '-# Personne n’a joué ce mode hier.']);
assert.ok(textes(DS.msgs[1].body)[0].endsWith('Thursday 24 December · 1 player') && textes(DS.msgs[1].body)[2] === '-# Nobody played this mode yesterday.');
step('un seul mode joué, un seul joueur');

/* ---------- 5) pannes ---------- */
at('2026-12-25T18:00:00Z'); sessions(); joue('ari', 'foxhole', 3, 3); joue('vosk', 'foxhole', 3, 3); DS.msgs = []; DS.nonces.clear();
const ancien = makeGoogle(execSync('git show 2429a8a:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }), 'A', true);
GS.G = ancien; await cron('2026-12-26T11:00:00Z'); assert.equal(DS.msgs.length, 0); assert.match((await last()).err, /script Google : auth/); step('Code.gs pas recollé : rien d’envoyé, noté dans /ping');
GS.G = G; GS.on = false; await cron('2026-12-26T11:05:00Z'); assert.match((await last()).err, /pas de réponse/); GS.on = true; GS.html = true; await cron('2026-12-26T11:10:00Z'); assert.match((await last()).err, /pas de réponse/); GS.html = false; assert.equal(DS.msgs.length, 0);
step('Google muet ou en erreur : nouvel essai 5 min après');
DS.deny[EN] = 1; await cron('2026-12-26T11:15:00Z'); assert.deepEqual(DS.msgs.map(m => m.ch), [FR]); assert.match((await last()).err, /salon en : 403/);
await cron('2026-12-26T11:20:00Z'); assert.equal(DS.msgs.length, 1); DS.deny = {}; DS.down = 1; await cron('2026-12-26T11:25:00Z'); assert.match((await last()).err, /salon en : 500/); assert.equal(DS.msgs.length, 1);
DS.slow = 1; at('2026-12-26T11:30:00Z'); const vraie = Date.now; Date.now = (() => { let k = 0; return () => clock.get() + 400 * k++; })(); await cron(); Date.now = vraie;
assert.deepEqual(DS.msgs.map(m => m.ch), [FR, EN]); assert.equal((await last()).err, ''); await cron('2026-12-26T11:35:00Z'); assert.equal(DS.msgs.length, 2);
step('salon interdit, Discord en panne puis qui freine : l’autre salon est servi une seule fois, le deuxième dès que possible');
await oublier(); GS.on = false; for (let t = Date.parse('2026-12-26T11:00:00Z'); t < Date.parse('2026-12-26T17:00:00Z'); t += 18e5) await cron(t); GS.on = true;
r = await cron('2026-12-26T17:00:00Z'); assert.equal(r.google, 0); assert.equal(DS.msgs.length, 0); r = await cron('2026-12-26T16:59:00Z'); assert.equal(DS.msgs.length, 2); step('arrêt des essais à 18 h, dernier essai juste avant');
await oublier(); at('2026-12-26T11:00:00Z'); { const a = await Promise.all([motCron(env, clock.get()), motCron(env, clock.get()), motCron(env, clock.get())]); assert.equal(a.filter(x => x.envoi === 2).length, 1); assert.equal(DS.msgs.length, 2); }
step('trois passages en même temps : une seule annonce');
await oublier(); { const casse = { ...env, DB: { ...DB, prepare: q => { const s = wrapSt(RAW.prepare(q)); return /INSERT INTO meta/.test(q) ? { ...s, bind: (...a) => (a[0] === 'mot:last' ? { run: async () => { throw new Error('D1 en panne'); } } : s.bind(...a)) } : s; } } }; await motCron(casse, clock.get()); await motCron(env, clock.get() + 1000); assert.equal(DS.msgs.length, 2); }
step('envoi pas noté (base en panne) : Discord ne crée pas un deuxième message (nonce)');

/* ---------- 6) les autres salons attendent le passage suivant ---------- */
{ await oublier(); const e = { ...env, TODO_CHANNEL: '1447588913366437980' }, avant = async () => (await ping(e)).salon.todo.last; const x = await avant();
  await cron('2026-12-26T11:00:00Z', e); assert.deepEqual(DS.calls.map(c => c.split(' ')[1].split('/')[2]), [FR, EN]); assert.deepEqual(await avant(), x);
  const f = globalThis.fetch; let todo = 0; globalThis.fetch = async (u, i) => { if (String(u).includes('/channels/1447588913366437980/')) { todo++; return res(i && i.method === 'POST' ? { id: '1' } : []); } return f(u, i); };
  await cron('2026-12-26T11:05:00Z', e); globalThis.fetch = f; assert.ok(todo > 0); step('le jour J à midi, l’annonce d’abord, les autres salons au passage suivant'); }

/* ---------- 7) réglages ---------- */
for (const e of [{ ...env, MOT_CHANNEL_FR: '', MOT_CHANNEL_EN: '' }, { ...env, DISCORD_BOT_TOKEN: '' }, { ...env, LOGI_KEY: '' }]) { await oublier(); r = await cron('2026-12-26T11:00:00Z', e); assert.equal(r.net + r.google, 0); }
await oublier(); await cron('2026-12-26T11:00:00Z', { ...env, MOT_CHANNEL_EN: '' }); assert.deepEqual(DS.msgs.map(m => m.ch), [FR]); step('sans réglage : rien ; un seul salon réglé : un seul message');
{ const role = (id, a, d) => ({ id, type: 0, allow: String(a), deny: String(d) }), bot = { roles: ['11'] }, R = (e, b) => [{ id: GUILD, permissions: String(e) }, { id: '11', permissions: String(b) }, { id: '12', permissions: '8' }], c = (...o) => ({ permission_overwrites: o });
  for (const [ch, roles, w] of [[c(), R(3072, 0), true], [c(), R(1024, 0), false], [c(), R(1024, 2048), true], [c(), R(0, 8), true], [c(role(GUILD, 0, 2048)), R(3072, 0), false], [c(role(GUILD, 0, 2048), role('11', 2048, 0)), R(3072, 0), true],
    [c(role('12', 0, 2048)), R(3072, 0), true], [c(role('11', 0, 1024)), R(3072, 0), false], [c(role('11', 0, 2048), role(APP, 2048, 0)), R(3072, 0), true], [c(role(GUILD, 0, 1024)), R(0, 8), true], [{}, R(3072, 0), true]]) assert.equal(peutEcrire(ch, bot, roles), w, JSON.stringify(ch)); }
DS.ow[EN] = [{ id: GUILD, type: 0, allow: '0', deny: '2048' }]; await RAW.prepare("DELETE FROM meta WHERE k = 'mot:droits'").run(); await cron('2026-12-26T20:00:00Z'); assert.deepEqual((await ping()).salon.mot.droits, { fr: true, en: false });
r = await cron('2026-12-26T20:30:00Z'); assert.equal(DS.calls.filter(x => x.includes('/roles')).length, 0); DS.ow[EN] = []; await cron('2026-12-26T21:05:00Z'); assert.deepEqual((await ping()).salon.mot.droits, { fr: true, en: true });
step('droits du bot : rôles, exceptions du salon, administrateur ; droit manquant revérifié au bout d’une heure');

/* ---------- 8) limites de Discord : beaucoup de joueurs, noms longs, caractères spéciaux, mot changé à la main ---------- */
const emo = Object.fromEntries(DS.emo.map(e => [e.name, `<:${e.name}:14530000000000000${e.id.slice(-2)}>`]));
const verifie = b => { const t = textes(b); assert.ok(t.join('').length <= 4000, 'texte : ' + t.join('').length); assert.ok(nComp(b.components) <= 40); assert.ok(t.every(x => x.length > 0)); assert.ok(flat(b.components).filter(c => c.type === 2).every(x => x.label.length <= 80)); return t; };
const jeu = (k, w, nom = i => 'Joueur ' + i) => ({ day: '2027-08-01', m: Object.fromEntries(['foxhole', 'normal'].map(m => [m, { w, d: Array.from({ length: k }, (_, i) => [nom(i), 'fr', i % 7 === 6 ? 0 : i % 7 + 1, 'd:' + i]).sort((a, b) => (a[2] || 9) - (b[2] || 9)) }])) });
for (const k of [1, 7, 30, 100, 300]) for (const L of ['fr', 'en']) for (const nom of [i => 'Joueur ' + i, i => '**_Très~long*pseudo_' + i + '`|>[x](y)@everyone']) { const t = verifie(build(jeu(k, ['ravitaillements', 'reinforcements!', '', ''], nom), L, emo)); assert.ok(!/(^|[^\\])@everyone/.test(t.join(''))); if (k > 60) assert.match(t.join(''), L === 'fr' ? / et \d+ autres/ : / and \d+ more/); }
assert.ok(textes(build(jeu(1, ['x', 'y']), 'fr', emo))[0].includes('dimanche 1er août · 1 joueur'));
for (const [w, L, a] of [[['cœur', 'heart'], 'fr', '[c][o][e][u][r]'], [['Tranchée', ''], 'en', '[t][r][a][n][c][h][e][e]'], [['', 'trench'], 'fr', '[t][r][e][n][c][h]'], [['sac de sable', 'sandbag'], 'fr', '[s][a][c][d][e][s][a][b][l][e]'], [null, 'fr', '']]) assert.equal(nu(textes(build(jeu(3, w), L, emo))[1]), ('### Foxhole\n' + a).trim());
assert.equal(textes(build(jeu(8, ['tranchée', 'trench']), 'fr', {}))[1], '### Foxhole\n**TRANCHÉE**'); assert.ok(textes(build(jeu(8, ['tranchée', 'trench']), 'fr', {}))[2].startsWith('1/6 **Joueur 0**, **Joueur 7** 👑\n2/6 Joueur 1'));
{ const { k_motr, ...sans } = emo; assert.equal(nu(textes(build(jeu(2, ['tranchée', 'trench']), 'fr', sans))[1]), '### Foxhole\n**TRANCHÉE**'); }
assert.ok(!textes(build({ day: '2027-08-01', m: { foxhole: { w: ['a', 'b'], d: [['Bob', 'fr', 0, 'd:1']] }, normal: { w: ['a', 'b'], d: [] } } }, 'fr', emo)).join('').includes('👑'));
step('jusqu’à 300 joueurs par mode dans un message, pseudos affichés tels quels, mots à la main, tuiles absentes : texte');

console.log(`${ok} étapes bonnes`);
