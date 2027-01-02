// Banc de sécurité (19 décembre 2026) : corrections de l'audit de sécurité, rejouées sans réseau.
//   1. Worker krgg-api : session mal formée refusée sans rien lire ; frein sur les sessions inconnues (par adresse, en tout, rafale,
//      IPv6, remise à zéro, Google muet) ; session déjà vérifiée jamais freinée ; /ping rev 11
//   2. Script principal : session mal formée refusée sans lire propriétés ni cache ; « me » donne l'identifiant stable du compte ;
//      au plus 6 sessions par compte ; appel de l'ancien site vérifié avant d'être transmis au Worker
//   3. Script Intel : auteur reconnu par l'identifiant du compte (pseudo copié : refusé), groupe d'avant réservé aux admins,
//      textes écrits comme du texte, colonne auteur_id ajoutée à un Sheet déjà en service
//   4. Relais krgg-relais : requête signée vieille de plus de 5 min refusée
//   5. Site : numéro de guerre de l'API Foxhole (entier seulement) ; politique CSP des 3 pages, rien dans les pages qu'elle bloquerait
// Quand c'est possible, le même essai est rejoué sur le code d'avant (commit BASE) pour vérifier qu'il voit bien la différence.
// Lancer : node worker/test/securite.mjs   (Node 22 ; aucun accès au réseau)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { gas, clock, FakeDate } from './gas.mjs';
import { d1 } from './d1.mjs';
import { USERS, ROOT, KEY, OWNER, LOGI_URL, SELF, fetchSync, makeGoogle, freshen, diff, codeNew } from './common.mjs';

const BASE = 'd52286d';   // dernier commit avant les corrections
const before = f => execSync(`git show ${BASE}:${f}`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
let BAD = 0, N = 0, SEED = 9000;
const ok = (cond, msg) => { N++; console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; return cond; };
const title = s => console.log('\n' + s);
const FAKE = n => 'f'.repeat(60) + String(n).padStart(4, '0');   // session inventée, bien formée
// sessions mal formées : jamais lues, jamais transmises
const BADS = [undefined, null, '', 'abc', 'sess-ari-0001', 'F'.repeat(64), 'f'.repeat(63), 'f'.repeat(65), 'g'.repeat(64), ' ' + 'f'.repeat(63), 'f'.repeat(64) + '\n',
  12345, true, {}, ['f'.repeat(64)], { $ne: '' }, "' OR '1'='1", '../../etc/passwd', '<script>alert(1)</script>', '=1+1'];

/* ---------------- 1. Worker krgg-api ---------------- */
title('1. Worker krgg-api');
const worker = (await import('../src/index.js')).default;
const G = makeGoogle(codeNew(), 'G');
const DB = d1();
let dbOps = 0, google = 0, down = false;
const env = { DB: { ...DB, prepare: (...a) => { dbOps++; return DB.prepare(...a); }, batch: (...a) => { dbOps++; return DB.batch(...a); } }, LOGI_KEY: KEY, SCRIPT_URL: 'http://google.test/exec' };
const realFetch = globalThis.fetch, realNow = Date.now, realWarn = console.warn;
globalThis.fetch = async (url, init = {}) => {
  if (String(url) !== env.SCRIPT_URL) throw new TypeError('fetch failed : ' + url);
  google++;
  if (down) throw new TypeError('fetch failed');
  return new Response(JSON.stringify(G.call(JSON.parse(init.body), 999)), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
Date.now = () => clock.get();
async function W(session, ip, action = 'stockList') {
  const res = await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ action, session }), headers: ip ? { 'CF-Connecting-IP': ip } : {} }), env, { waitUntil() {} });
  return res.json();
}
const many = async (n, from, ip) => { const out = []; for (let i = 0; i < n; i++) out.push(await W(FAKE(from + i), typeof ip === 'function' ? ip(i) : ip)); return out; };
const all = (list, code) => list.every(x => !x.ok && x.error === code);

let r = await (await worker.fetch(new Request('http://krgg-api.test/ping'), env)).json();
ok(r.ok && r.data.rev === 24, '/ping : rev 24');
r = await W(USERS.vosk[0], '198.51.100.1');
ok(r.ok && google === 1, 'membre : session vérifiée par Google au premier appel');
google = 0;
r = await W(USERS.vosk[0], '198.51.100.1');
ok(r.ok && google === 0, 'puis gardée 10 min : Google pas rappelé');

let leaks = [];
for (const s of BADS) {
  dbOps = 0; google = 0;
  r = await W(s, '198.51.100.2');
  if (r.ok || r.error !== 'auth' || dbOps || google) leaks.push(JSON.stringify(s) + ' -> ' + JSON.stringify(r).slice(0, 60) + ` (base ${dbOps}, Google ${google})`);
}
ok(!leaks.length, `${BADS.length} sessions mal formées : auth, sans lire la base ni appeler Google` + (leaks.length ? '\n   ' + leaks.join('\n   ') : ''));

clock.add(61000);
const A = '203.0.113.7';
google = 0;
let res = await many(20, 0, A);
ok(all(res, 'auth') && google === 20, '20 sessions inventées depuis une adresse : refusées par Google, une à une');
google = 0;
r = await W(FAKE(20), A);
ok(r.error === 'busy' && google === 0, 'la 21e dans la minute : busy, Google pas appelé');
r = await W(FAKE(21), '203.0.113.8');
ok(r.error === 'auth' && google === 1, 'autre adresse : pas freinée');
google = 0;
r = await W(USERS.vosk[0], A);
ok(r.ok && google === 0, 'session déjà vérifiée, depuis l\'adresse freinée : acceptée');
r = await W(USERS.mira[0], A);
ok(r.error === 'busy', 'session valide pas encore connue du Worker, adresse freinée : busy (pas auth : le site garde la session)');
r = await W(USERS.mira[0], '203.0.113.9');
ok(r.ok, 'la même depuis une autre adresse : acceptée');
google = 0;
res = await many(21, 100, '203.0.113.9');
ok(all(res.slice(0, 20), 'auth') && res[20].error === 'busy' && google === 20, 'place rendue quand Google reconnaît la session : encore 20 essais pour cette adresse');

clock.add(60000);
google = 0;
r = await W(FAKE(200), A);
ok(r.error === 'auth' && google === 1, 'une minute plus tard : compteur remis à zéro');

clock.add(60000);
google = 0;
res = await Promise.all(Array.from({ length: 50 }, (_, i) => W(FAKE(300 + i), '192.0.2.50')));
ok(res.filter(x => x.error === 'auth').length === 20 && res.filter(x => x.error === 'busy').length === 30 && google === 20, 'rafale de 50 appels en même temps : 20 arrivent à Google, 30 busy');

clock.add(60000);
google = 0;
res = await many(20, 400, i => '2001:db8:aa:bb:' + (i + 1).toString(16) + '::1');
r = await W(FAKE(420), '2001:db8:aa:bb:ffff:1:2:3');
const r6 = await W(FAKE(421), '2001:db8:aa:cc::1');
ok(all(res, 'auth') && r.error === 'busy' && r6.error === 'auth', 'IPv6 : compté par préfixe /64 (changer la fin de l\'adresse ne suffit pas)');

clock.add(60000);
google = 0;
res = await many(120, 500, i => '10.0.' + Math.floor(i / 10) + '.' + (i % 10));
r = await W(FAKE(700), '10.9.9.9');
ok(all(res, 'auth') && google === 120 && r.error === 'busy', '120 adresses différentes : 120 refus en tout dans la minute, puis busy pour toute session inconnue');
r = await W(USERS.vosk[0], '10.9.9.9');
ok(r.ok, 'frein serré pour tous : session déjà vérifiée toujours acceptée');

clock.add(11 * 60000);
await many(120, 800, i => '10.1.' + Math.floor(i / 10) + '.' + (i % 10));
google = 0;
r = await W(USERS.vosk[0], '10.9.9.9');
ok(r.ok && google === 1, 'frein serré : une session connue est quand même revérifiée par Google après 10 min');

clock.add(60000);
res = [];
for (let i = 0; i < 25; i++) res.push(await W(USERS.ban[0], '192.0.2.88'));
ok(all(res, 'blocked'), 'compte bloqué (vraie session) : erreur exacte 25 fois, sa place est rendue');
res = [];
for (let i = 0; i < 25; i++) res.push(await W(USERS.rec[0], '192.0.2.89'));
ok(all(res, 'forbidden'), 'compte en attente (vraie session) : forbidden 25 fois, pas de frein');

clock.add(60000);
down = true; google = 0; console.warn = () => {};
res = await many(21, 1000, '192.0.2.77');
ok(all(res.slice(0, 20), 'network') && res[20].error === 'busy' && google === 20, 'Google muet : 20 essais par adresse, puis busy');
r = await W(USERS.vosk[0], '192.0.2.77');
ok(r.ok, 'Google muet : session déjà vérifiée toujours acceptée');
down = false; console.warn = realWarn;
Date.now = realNow;

/* ---------------- 2. Script principal (apps-script/Code.gs) ---------------- */
title('2. Script principal');
const M = makeGoogle(codeNew(), 'M');
const reads = [];
{
  const has0 = M.S.props.has.bind(M.S.props), get0 = M.S.cache.get.bind(M.S.cache);
  M.S.props.has = k => { if (String(k).indexOf('s_') === 0) reads.push('propriété ' + k); return has0(k); };
  M.S.cache.get = k => { if (String(k).indexOf('s_') === 0) reads.push('cache ' + k); return get0(k); };
}
leaks = [];
for (const a of ['list', 'me', 'boot', 'users', 'logout', 'stockList', 'techList']) {
  for (const s of BADS) {
    reads.length = 0;
    r = M.call({ action: a, session: s }, ++SEED);
    if (r.ok || r.error !== 'auth' || reads.length) leaks.push(a + ' ' + JSON.stringify(s) + ' -> ' + JSON.stringify(r).slice(0, 60) + ' ' + reads.join(', '));
  }
}
ok(!leaks.length, `${BADS.length} sessions mal formées x 7 actions : auth, sans lire les propriétés ni le cache` + (leaks.length ? '\n   ' + leaks.slice(0, 6).join('\n   ') : ''));
reads.length = 0;
r = M.call({ action: 'list', session: FAKE(1) }, ++SEED);
ok(r.error === 'auth' && reads.length > 0, 'session inventée bien formée : cherchée, puis auth');
r = M.call({ action: 'list', session: USERS.vosk[0] }, ++SEED);
ok(r.ok, 'vraie session : acceptée');

const me = M.call({ action: 'me', session: USERS.vosk[0] }, ++SEED), me2 = M.call({ action: 'me', session: USERS.mira[0] }, ++SEED);
const adm = M.call({ action: 'users', session: USERS.ari[0] }, ++SEED);
const row = adm.ok ? adm.data.find(x => x.pseudo === 'Vosk') : null;
ok(me.ok && /^[0-9a-f]{20}$/.test(me.data.id) && row && row.id === me.data.id, '« me » : identifiant stable du compte (le même que dans la vue admin)');
ok(me2.ok && me2.data.id !== me.data.id && !('email' in me.data), 'un identifiant par compte ; toujours pas d\'identifiant Discord dans la réponse');
const VOSK_ID = me.data.id;
ok(M.get().sec === 1 && M.get().logi.v === 4 && !('sec' in makeGoogle(before('apps-script/Code.gs'), 'R').get()), 'GET de l\'adresse du script : repère « sec » 1 (absent du code d\'avant), pour vérifier la version publiée');

// connexion : Discord simulé (propriétaire de l'appli : pas besoin de fiche de membre)
const DC = 'https://discord.com/api';
function fetchLogin(url, o, S) {
  if (url === DC + '/oauth2/token') return /code=code-ok/.test(String(o.payload)) ? { code: 200, body: { access_token: 'jeton-de-test', refresh_token: 'r', expires_in: 604800 } } : { code: 400, body: { error: 'invalid_grant' } };
  if (url === DC + '/v10/users/@me') return { code: 200, body: { id: OWNER.slice(2), username: 'ari', global_name: 'Ari' } };
  if (url.indexOf(DC + '/v10/users/@me/guilds/') === 0) return { code: 404, body: { message: 'Unknown Guild' } };
  return fetchSync(url, o, S);
}
const sessionsOf = (X, key) => [...X.S.props].filter(([k, v]) => { if (k.indexOf('s_') !== 0) return false; try { return JSON.parse(v).e === key; } catch (e) { return false; } }).map(([k]) => k.slice(2));
function logins(code, label) {
  const L = makeGoogle(code, label, true, { fetch: fetchLogin });
  L.S.props.set('DISCORD_CLIENT_SECRET', 'secret-de-test');
  const sids = [];
  const login = () => { clock.add(60000); const x = L.call({ action: 'login', code: 'code-ok-' + sids.length }, ++SEED); if (x.ok) sids.push(x.data.session); return x; };
  return { L, sids, login };
}
{
  const { L, sids, login } = logins(codeNew(), 'L');
  r = L.call({ action: 'login', code: 'mauvais-code' }, ++SEED);
  ok(r.error === 'auth' && sessionsOf(L, OWNER).length === 1, 'connexion refusée par Discord : pas de session');
  const first = [1, 2, 3, 4, 5].map(login);
  ok(first.every(x => x.ok && /^[0-9a-f]{64}$/.test(x.data.session)) && sessionsOf(L, OWNER).length === 6, '5 connexions de plus : 6 sessions pour le compte (64 chiffres hexadécimaux chacune)');
  ok(L.call({ action: 'me', session: USERS.ari[0] }, ++SEED).ok, 'la plus ancienne marche encore (et passe dans le cache)');
  // session expirée d'un autre compte et valeur illisible : nettoyées à la connexion suivante, comme avant
  L.S.props.set('s_' + FAKE(1), JSON.stringify({ e: USERS.vosk[1], x: clock.get() - 1000 }));
  L.S.props.set('s_' + FAKE(2), 'pas du json');
  ok(login().ok && sessionsOf(L, OWNER).length === 6, '7e session : toujours 6, la plus ancienne est fermée');
  ok(L.call({ action: 'me', session: USERS.ari[0] }, ++SEED).error === 'auth', 'session fermée : refusée tout de suite (cache vidé aussi)');
  ok(sids.every(s => L.call({ action: 'me', session: s }, ++SEED).ok), 'les 6 plus récentes marchent');
  ok(login().ok && sessionsOf(L, OWNER).length === 6 && L.call({ action: 'me', session: sids[0] }, ++SEED).error === 'auth' && L.call({ action: 'me', session: sids[6] }, ++SEED).ok, '8e session : la plus ancienne restante est fermée à son tour');
  ok(L.call({ action: 'list', session: USERS.vosk[0] }, ++SEED).ok && sessionsOf(L, USERS.mira[1]).length === 1, 'sessions des autres comptes : intactes');
  ok(!L.S.props.has('s_' + FAKE(1)) && !L.S.props.has('s_' + FAKE(2)), 'session expirée et valeur illisible : effacées');
  const O = logins(before('apps-script/Code.gs'), 'O');
  for (let i = 0; i < 8; i++) O.login();
  ok(sessionsOf(O.L, OWNER).length === 9, 'code d\'avant : 9 sessions après 8 connexions (pas de plafond)');
}

// appel de l'ancien site (logistique) : transmission (logiForward_) retirée le 2 janvier 2027 ; la session reste vérifiée d'abord,
// et plus rien ne part vers le Worker, quel que soit le compte
function forwarder(code, label) {
  const sent = [];
  const F = makeGoogle(code, label, true, { fetch: (url, o, S) => { if (url === LOGI_URL + '/') { sent.push(JSON.parse(o.payload)); return { code: 200, body: { ok: true, data: { via: 'worker' } } }; } return fetchSync(url, o, S); } });
  F.S.props.set('LOGI_ON', String(clock.get())); // date de la bascule, lue par le code d'avant
  return { F, sent };
}
{
  const { F, sent } = forwarder(codeNew(), 'F');
  leaks = [];
  for (const a of ['stockList', 'todoList', 'orderList', 'stockSave']) {
    for (const [s, want] of [[FAKE(5), 'auth'], ['abc', 'auth'], [undefined, 'auth'], [USERS.rec[0], 'forbidden'], [USERS.ban[0], 'blocked'], [USERS.old[0], 'auth']]) {
      r = F.call({ action: a, session: s }, ++SEED);
      if (r.ok || r.error !== want) leaks.push(a + ' ' + JSON.stringify(s) + ' -> ' + JSON.stringify(r).slice(0, 60) + ' (attendu ' + want + ')');
    }
  }
  ok(!leaks.length && sent.length === 0, 'session inventée, mal formée, en attente, bloquée, ancien compte : refusées ici, rien transmis au Worker' + (leaks.length ? '\n   ' + leaks.join('\n   ') : '') + (sent.length ? `\n   ${sent.length} appel(s) transmis` : ''));
  const req = { action: 'stockList', session: USERS.vosk[0], v: 'abc' };
  r = F.call(req, ++SEED);
  ok(!r.ok && r.error === 'forbidden' && sent.length === 0, 'membre validé : plus de transmission (logiForward_ retiré), refusé et rien d\'envoyé');
  ok(F.call({ action: 'todoList', session: USERS.ari[0] }, ++SEED).error === 'unknown_action' && sent.length === 0, 'admin : action inconnue, rien transmis non plus');
  const O = forwarder(before('apps-script/Code.gs'), 'P');
  O.F.call({ action: 'stockList', session: FAKE(5) }, ++SEED);
  ok(O.sent.length === 1, 'code d\'avant : la session inventée était transmise au Worker');
}

/* ---------------- 3. Script Intel (apps-script/intel/Code.gs) ---------------- */
title('3. Script Intel');
const INTEL = fs.readFileSync(path.join(ROOT, 'apps-script/intel/Code.gs'), 'utf8');
const STUB = '\nfunction viderCache() {}\n';   // fonction que gas.mjs attend d'un script
const HEAD15 = ['id', 'nom', 'auteur', 'cree_le', 'modifie_le', 'guerre', 'captures', 'zones', 'icones', 'data1', 'data2', 'data3', 'data4', 'data5', 'data6'];
const ZONE = { n: 1, p: [0, 0, 10, 0, 10, 10] };
// Sheet comme en production avant la mise à jour : 15 colonnes, un groupe sans identifiant d'auteur (auteur : Vosk)
function makeIntel(code, main, label) {
  const X = { calls: 0, raw: [] };
  X.I = gas(code + STUB, { label, fetchSync: (url, o) => { if (url !== SELF) return null; X.calls++; return { code: 200, body: main.call(JSON.parse(o.payload), 77) }; } });
  const sh = X.sh = X.I.main.insertSheet('Groupes');
  sh.rows = [HEAD15.slice(), ['Gancien1', 'Umbral Wildwood', 'Vosk', new FakeDate(clock.get() - 864e5), new FakeDate(clock.get() - 864e5), 143, 1, 1, 0, JSON.stringify({ z: [ZONE], i: [] }), '', '', '', '', '']];
  // tout ce que le script écrit dans la feuille, tel qu'il l'envoie (avant que Sheets retire l'apostrophe)
  const ar = sh.appendRow.bind(sh), gr = sh.getRange.bind(sh);
  sh.appendRow = a => { X.raw.push(...a); return ar(a); };
  sh.getRange = (...a) => { const R = gr(...a), sv = R.setValues.bind(R); R.setValues = v => { v.forEach(l => X.raw.push(...l)); return sv(v); }; return R; };
  X.call = (user, action, body = {}) => X.I.call({ action, session: USERS[user] ? USERS[user][0] : user, ...body }, ++SEED);
  X.list = user => X.call(user, 'intelList').data.groups;
  X.fresh = () => { main.S.cache.clear(); X.I.S.cache.clear(); };
  return X;
}
const pseudo = (main, user, name) => { main.main.getSheetByName('Utilisateurs').rows.find(x => x[0] === USERS[user][1])[1] = name; };
const NEW = { name: 'Front nord', war: 143, caps: 1, z: [ZONE], i: [['flag', 5, 5]] };

const MI = makeGoogle(codeNew(), 'N');
const X = makeIntel(INTEL, MI, 'I');
leaks = [];
for (const s of BADS) { X.calls = 0; r = X.call(s, 'intelList'); if (r.ok || r.error !== 'auth' || X.calls) leaks.push(JSON.stringify(s) + ' -> ' + JSON.stringify(r).slice(0, 60) + ` (${X.calls} appel)`); }
ok(!leaks.length, `${BADS.length} sessions mal formées : auth, sans appeler le script principal` + (leaks.length ? '\n   ' + leaks.join('\n   ') : ''));
X.calls = 0;
ok(X.call(FAKE(9), 'intelList').error === 'auth' && X.calls === 1, 'session inventée bien formée : refusée par le script principal');
ok(X.I.get().sec === 1, 'GET de l\'adresse du script Intel : repère « sec » 1');
ok(X.call('rec', 'intelList').error === 'forbidden', 'compte en attente : forbidden');

let gs = X.list('vosk');
ok(gs.length === 1 && gs[0].mine === false && X.sh.rows[0].length === 16 && X.sh.rows[0][15] === 'auteur_id' && !diff(X.sh.rows[0].slice(0, 15), HEAD15).length, 'Sheet déjà en service : colonne auteur_id ajoutée à l\'en-tête, le reste intact');
ok(X.call('vosk', 'intelRename', { id: 'Gancien1', name: 'x' }).error === 'forbidden' && X.call('mira', 'intelDelete', { id: 'Gancien1' }).error === 'forbidden', 'groupe d\'avant (sans identifiant d\'auteur) : refusé aux membres, même au pseudo de l\'auteur');
r = X.call('kae', 'intelRename', { id: 'Gancien1', name: 'Umbral Wildwood 2' });
ok(r.ok && X.sh.rows[1][1] === 'Umbral Wildwood 2' && X.sh.rows[1][9] === JSON.stringify({ z: [ZONE], i: [] }), 'groupe d\'avant : un admin le gère, ses données ne bougent pas');

r = X.call('vosk', 'intelSave', NEW);
const gid = r.ok ? r.data.id : '';
ok(r.ok && r.data.mine === true && X.sh.rows[2][15] === VOSK_ID && X.sh.rows[2][2] === 'Vosk', 'nouveau groupe : identifiant du compte de l\'auteur enregistré (colonne auteur_id)');
ok(!JSON.stringify(r).includes(VOSK_ID) && !JSON.stringify(X.call('mira', 'intelList')).includes(VOSK_ID), 'identifiant de l\'auteur jamais envoyé au site');
ok(X.list('mira').find(g => g.id === gid).mine === false && X.list('vosk').find(g => g.id === gid).mine === true, '« mine » : vrai pour l\'auteur seulement');

// pseudo copié : Mira prend le pseudo « Vosk » sur Discord
pseudo(MI, 'mira', 'Vosk'); X.fresh();
const tries = [['intelRename', { id: gid, name: 'pris' }], ['intelDelete', { id: gid }], ['intelSave', { ...NEW, into: gid }], ['intelMerge', { ids: [gid, 'Gancien1'] }], ['intelRename', { id: 'Gancien1', name: 'pris' }]];
ok(tries.every(([a, b]) => X.call('mira', a, b).error === 'forbidden') && X.list('mira').every(g => g.mine === false) && X.sh.rows.length === 3 && X.sh.rows[2][1] === 'Front nord', 'pseudo copié : renommer, supprimer, ajouter, fusionner refusés ; rien n\'a changé');
{
  const O = makeIntel(before('apps-script/intel/Code.gs'), MI, 'J');
  ok(O.call('mira', 'intelRename', { id: 'Gancien1', name: 'pris' }).ok, 'code d\'avant : le pseudo copié suffisait pour renommer le groupe d\'un autre');
}
// l'auteur change de pseudo : il garde son groupe
pseudo(MI, 'mira', 'Mira'); pseudo(MI, 'vosk', 'Vosk2'); X.fresh();
r = X.call('vosk', 'intelRename', { id: gid, name: 'Front nord 2' });
ok(r.ok && r.data.mine === true && X.sh.rows[2][2] === 'Vosk', 'l\'auteur change de pseudo : toujours auteur de son groupe');
r = X.call('vosk', 'intelSave', { ...NEW, into: gid, caps: 2 });
ok(r.ok && r.data.z.length === 2 && X.sh.rows[2][15] === VOSK_ID, 'ajout dans son groupe : identifiant de l\'auteur gardé');
const g2 = X.call('vosk', 'intelSave', { ...NEW, name: 'Front sud' }).data.id;
r = X.call('vosk', 'intelMerge', { ids: [gid, g2], name: 'Fronts' });
ok(r.ok && X.sh.rows.length === 3 && X.sh.rows[2][15] === VOSK_ID && r.data.z.length === 3, 'fusion de ses deux groupes : faite, identifiant gardé');
ok(X.call('vosk', 'intelMerge', { ids: [gid, 'Gancien1'] }).error === 'forbidden' && X.call('kae', 'intelMerge', { ids: ['Gancien1', gid] }).ok && X.sh.rows.length === 2, 'fusion avec le groupe d\'avant : refusée au membre, faite par un admin');

// textes : toujours écrits comme du texte
const NAMES = ['=HYPERLINK("http://exemple.test";"clic")', '+33612345678', '-Front-', '@home', '12/05', '1e5', 'TRUE', "'apostrophe", '2026-12-19'];
pseudo(MI, 'mira', '=1+1'); X.fresh(); X.raw.length = 0;
ok(NAMES.every(n => X.call('mira', 'intelSave', { ...NEW, name: n }).ok), 'groupes aux noms piégés (formule, numéro, date, booléen) : enregistrés');
const texts = X.raw.filter(v => typeof v === 'string' && v !== '' && !/^G[0-9a-z]+$/.test(v));
ok(texts.length >= NAMES.length * 4 && texts.every(v => v.charAt(0) === "'"), `${texts.length} textes écrits dans le Sheet (noms, auteur, données, identifiant) : tous précédés de l'apostrophe`);
gs = X.list('mira');
ok(NAMES.every(n => gs.some(g => g.name === n && g.by === '=1+1' && g.mine)), 'relus tels quels par le site (apostrophe invisible)');
X.raw.length = 0;
r = X.call('mira', 'intelRename', { id: gs.find(g => g.name === '12/05').id, name: '=SUM(1;2)' });
ok(r.ok && X.raw.includes("'=SUM(1;2)") && !X.raw.includes('=SUM(1;2)'), 'renommer : texte aussi');
{
  const O = makeIntel(before('apps-script/intel/Code.gs'), MI, 'K');
  O.raw.length = 0;
  O.call('mira', 'intelSave', { ...NEW, name: NAMES[0] });
  ok(O.raw.includes(NAMES[0]) && O.raw.includes('=1+1'), 'code d\'avant : nom et pseudo écrits tels quels (formule possible dans le Sheet)');
}
// gros groupe : données sur plusieurs cellules, coordonnées négatives (une cellule peut commencer par « - »)
const BIG = Array.from({ length: 3000 }, (_, k) => ['flag', -10000 - k, -20000 - k]);
X.raw.length = 0;
r = X.call('mira', 'intelSave', { name: 'Gros', war: 143, caps: 1, z: [], i: BIG });
const parts = X.raw.filter(v => typeof v === 'string' && v.length > 1000);
ok(r.ok && parts.length >= 2 && parts.every(v => v.charAt(0) === "'") && !diff(X.list('mira').find(g => g.name === 'Gros').i, BIG).length, `gros groupe (${parts.length} cellules de données) : écrit comme du texte, relu à l'identique`);

// feuille réduite à 15 colonnes à la main : élargie avant d'écrire la 16e
{
  const Y = makeIntel(INTEL, MI, 'L2');
  Y.sh.maxCols = 15;
  ok(Y.call('kae', 'intelList').ok && Y.sh.maxCols === 16 && Y.call('kae', 'intelSave', NEW).ok && Y.sh.rows[2][15] !== '', 'feuille de 15 colonnes : colonne ajoutée, écriture possible');
}
// script principal pas encore mis à jour (pas d'identifiant dans « me ») : comme avant, par le pseudo
{
  pseudo(MI, 'vosk', 'Vosk'); pseudo(MI, 'mira', 'Mira');
  const MO = makeGoogle(before('apps-script/Code.gs'), 'Q');
  const Y = makeIntel(INTEL, MO, 'T');
  r = Y.call('vosk', 'intelSave', NEW);
  ok(Y.call('vosk', 'intelRename', { id: 'Gancien1', name: 'Umbral' }).ok && Y.call('mira', 'intelRename', { id: 'Gancien1', name: 'x' }).error === 'forbidden' && r.ok && r.data.mine && Y.sh.rows[2][15] === '',
    'ancien script principal (sans identifiant) : auteur reconnu par son pseudo, comme avant');
}

/* ---------------- 4. Relais krgg-relais (outils/discord-relay.js) ---------------- */
title('4. Relais krgg-relais');
globalThis.fetch = async () => new Response('{}', { status: 200 });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const envR = { DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), DISCORD_BOT_TOKEN: 'x', RELAY_KEY: 'k' };
async function ping(mod, dt, { badSig, ts } = {}) {
  const b = JSON.stringify({ type: 1 }), stamp = ts !== undefined ? ts : String(Math.floor(Date.now() / 1000) + dt);
  let sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(stamp + b)));
  if (badSig) sig = (sig.charAt(0) === '0' ? '1' : '0') + sig.slice(1);
  const x = await mod.fetch(new Request('https://krgg-relais.test/interactions', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } }), envR, { waitUntil() {} });
  return x.status + ' ' + (await x.text());
}
const relay = (await import('../../outils/discord-relay.js')).default;
ok(await ping(relay, 0) === '200 {"type":1}' && await ping(relay, -240) === '200 {"type":1}', 'requête signée par Discord, à l\'instant ou vieille de 4 min : acceptée');
ok(await ping(relay, -360) === '401 stale' && await ping(relay, 360) === '401 stale', 'signée mais vieille de 6 min (ou datée de 6 min dans le futur) : refusée');
ok(await ping(relay, 0, { ts: 'abc' }) === '401 stale', 'signée avec une date illisible : refusée');
ok(await ping(relay, 0, { badSig: true }) === '401 invalid request signature', 'mauvaise signature : refusée');
ok((await (await relay.fetch(new Request('https://krgg-relais.test/interactions'), envR, { waitUntil() {} })).text()).startsWith('KRGG HOME (relais 6)'), 'GET de /interactions : numéro du relais (6)');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'krgg-relais-'));
  fs.writeFileSync(path.join(tmp, 'avant.mjs'), before('outils/discord-relay.js'));
  const old = (await import(pathToFileURL(path.join(tmp, 'avant.mjs')).href)).default;
  ok(await ping(old, -360) === '200 {"type":1}', 'code d\'avant : une requête vieille de 6 min passait');
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* ---------------- 5. Site ---------------- */
title('5. Site');
const war = await import('../../js/warapi.js');
const api = v => { globalThis.fetch = async () => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
const warN = async v => { api(v); try { return await war.warNumber(); } catch (e) { return 'erreur ' + e.message; } };
ok(await warN({ warNumber: 143 }) === 143 && await warN({ warNumber: '144' }) === 144, 'numéro de guerre de l\'API Foxhole : entier accepté');
leaks = [];
for (const v of ['"><img src=x onerror=alert(1)>', '143<script>', 0, -3, 1.5, 1e7, null, 'abc', [], {}]) { const x = await warN({ warNumber: v }); if (x !== 'erreur war_api') leaks.push(JSON.stringify(v) + ' -> ' + x); }
if (await warN({}) !== 'erreur war_api') leaks.push('absent');
ok(!leaks.length, 'autre chose (texte, balise, 0, négatif, décimal, énorme, absent) : refusé, rien n\'arrive dans la page' + (leaks.length ? '\n   ' + leaks.join('\n   ') : ''));
globalThis.fetch = realFetch;

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const policy = h => { const m = h.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/); return m ? Object.fromEntries(m[1].split(';').map(x => x.trim().split(/\s+/)).map(a => [a[0], a.slice(1)])) : null; };
const PAGES = ['index.html', 'bot.html', 'confidentialite.html'];
for (const f of PAGES) {
  const h = read(f), c = policy(h), body = h.replace(/<!--[\s\S]*?-->/g, '');
  const scripts = c ? c['script-src'] || c['default-src'] : [];
  ok(c && c['default-src'].join(' ') === "'self'" && scripts.join(' ') === "'self'" && c['object-src'].join(' ') === "'none'" && c['base-uri'].join(' ') === "'self'" && h.indexOf('Content-Security-Policy') < h.search(/<(script|link)\b/i),
    f + ' : politique CSP en tête de page, scripts du site seulement, pas d\'objet, pas de <base> étranger');
  ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(body) && !/<[^>]+\son[a-z]+\s*=/i.test(body) && !/javascript:/i.test(body) && !/<script[^>]+src=["'](?:https?:)?\/\//i.test(body),
    f + ' : aucun script en ligne, aucun gestionnaire onclick, aucun script d\'un autre site');
}
{
  const c = policy(read('index.html')), cfg = read('js/config.js');
  const hosts = new Set([...cfg.matchAll(/https:\/\/[A-Za-z0-9.-]+/g)].map(x => x[0]));
  hosts.delete('https://aristant.github.io'); hosts.add(new URL(war.WAR_API).origin); hosts.add('https://script.googleusercontent.com');
  const miss = [...hosts].filter(h => !c['connect-src'].includes(h));
  ok(hosts.size === 4 && !miss.length, 'index.html : toutes les adresses appelées par le site (script Google et sa redirection, Worker, API Foxhole) sont dans connect-src' + (miss.length ? '\n   manque : ' + miss.join(', ') : ''));
  ok(!c['connect-src'].some(x => x === '*' || x === 'https:' || x === 'data:') && c['img-src'].includes('https://cdn.discordapp.com') && !c['img-src'].includes('*'), 'pas de joker : images du site et de Discord, appels vers les adresses listées seulement');
  const b = policy(read('bot.html'));
  ok(!b['connect-src'] && b['form-action'].join(' ') === "'none'", 'bot.html (image de /stock) et confidentialite.html : aucun appel vers l\'extérieur autorisé');
}
{
  // le site ne doit rien contenir que la politique bloquerait à l'exécution : pas de code fabriqué à partir de texte
  const dirs = ['js', 'vendor'].filter(d => fs.existsSync(path.join(ROOT, d)));
  const files = dirs.flatMap(d => fs.readdirSync(path.join(ROOT, d), { recursive: true }).filter(f => /\.js$/.test(String(f))).map(f => path.join(d, String(f)))).concat(['sw.js']);
  const hit = files.filter(f => /\beval\s*\(|new\s+Function\s*\(|set(?:Timeout|Interval)\s*\(\s*['"`]/.test(read(f)));
  ok(files.length > 15 && !hit.length, `${files.length} fichiers JavaScript du site : ni eval ni new Function` + (hit.length ? '\n   ' + hit.join(', ') : ''));
  ok(/esc\(S\.apiWar/.test(read('js/app.js')), 'page Admin : numéro de guerre échappé avant d\'être écrit dans la page');
}

console.log(`\n${N} vérifications, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
