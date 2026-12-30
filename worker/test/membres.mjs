// Banc de test de la lecture des membres du serveur Discord (worker/src/membres.js, action guildRead) : le Worker dans Node (base D1
// simulée), sessions vérifiées par le vrai script Google (gas.mjs), API Discord simulée.
// Compte d'Ari seulement (propriétaire de l'appli, autre admin, membre, session inventée : refusés sans appeler Discord), 4 lectures et rien d'autre,
// réponse rendue telle quelle, paramètres contrôlés, Discord qui refuse, en panne ou qui freine, jeton du bot absent.
// Lectures du script Google pour le site (scriptRead, adresse /google, { read: 'discord', path }) : clé, membres et messages d'un salon seulement.
// Lancer : node worker/test/membres.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { d1 } from './d1.mjs';
import { clock } from './gas.mjs';
import { USERS, OWNER, KEY, makeGoogle, freshen, codeNew } from './common.mjs';

const worker = (await import('../src/index.js')).default;
const API = 'http://discord.test/api/v10', G = '/guilds/815567975603109909', SCRIPT_URL = 'http://script.test/exec';
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
Date.now = () => clock.get();

// Discord simulé : 2 300 membres, pseudos qui commencent par le symbole du grade ; un nom avec guillemets, accents et caractères chinois
const SYM = ['⁂', '✬', '≣', '∷', '◎', '⊙', ''];
const MEMBERS = Array.from({ length: 2300 }, (_, i) => ({ nick: (SYM[i % 7] + ' Membre "' + i + '" é 阿').trim(), roles: ['816614320217260072'], user: { id: String(100000000000000000n + BigInt(i)), username: 'membre' + i } }));
const DS = { calls: [], status: 0, slow: 0 };
const GS = makeGoogle(codeNew(), 'G');
freshen(GS);
const res = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === SCRIPT_URL) return res(GS.call(JSON.parse(init.body), 7000));
  if (url === API + '/channels/1447590668083003493/messages?limit=12') return DS.status ? res({}, DS.status) : res([{ id: '1', content: 'Bonjour "tous" é 阿' }]);
  assert.ok(url.startsWith(API + G + '/'), 'adresse inattendue : ' + url);
  assert.equal(init.method, 'GET', 'lecture seule');
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  assert.equal(init.body, undefined);
  const u = new URL(url), p = u.pathname.slice(new URL(API).pathname.length + G.length);
  DS.calls.push(p + u.search);
  if (DS.slow) { DS.slow--; return res({ retry_after: 0.01 }, 429); }
  if (DS.status) return res({ message: 'non', code: 50001 }, DS.status);
  if (p === '/roles') return res([{ id: '816614320217260072', name: 'Officer FOX ✬', position: 9 }]);
  if (p === '/roles/member-counts') return res({ '816614320217260072': 19 });
  if (p === '/members/search') return res(MEMBERS.filter(m => m.nick.startsWith(u.searchParams.get('query'))).slice(0, Number(u.searchParams.get('limit'))));
  if (p === '/members') return res(MEMBERS.filter(m => BigInt(m.user.id) > BigInt(u.searchParams.get('after'))).slice(0, Number(u.searchParams.get('limit'))));
  return res({ message: '404' }, 404);
};
const env = { DB: d1(), LOGI_KEY: KEY, SCRIPT_URL, DISCORD_API: API, DISCORD_BOT_TOKEN: 'jeton-du-bot' };
const W = async (session, p) => (await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ action: 'guildRead', session, ...p }) }), env, { waitUntil() {} })).json();
const ari = p => W(USERS.ari[0], p);
const empreinte = k => createHash('sha256').update(k).digest('hex');

for (const [who, code] of [['kae', 'forbidden'], ['vosk', 'forbidden'], ['mira', 'forbidden'], ['rec', 'forbidden'], ['ban', 'blocked'], ['old', 'auth']]) {
  const r = await W(USERS[who][0], { what: 'roles' });
  assert.deepEqual([r.ok, r.error], [false, code], who);
}
assert.equal((await W('f'.repeat(64), { what: 'roles' })).error, 'auth');
assert.equal((await W(undefined, { what: 'roles' })).error, 'auth');
assert.equal((await ari({ what: 'roles' })).error, 'forbidden');        // compte du banc : propriétaire de l'appli, mais pas AristanT_
env.GUILD_READER = empreinte(OWNER);                                     // puis le compte du banc à la place d'AristanT_
assert.equal((await W(USERS.kae[0], { what: 'roles' })).error, 'forbidden');
assert.equal(DS.calls.length, 0);
step('compte propriétaire, autre admin, membres, compte en attente, bloqué, session inventée ou absente : refusés, Discord jamais appelé');

let r = await ari({ what: 'roles' });
assert.deepEqual(r, { ok: true, data: [{ id: '816614320217260072', name: 'Officer FOX ✬', position: 9 }] });
r = await ari({ what: 'counts' });
assert.deepEqual(r, { ok: true, data: { '816614320217260072': 19 } });
assert.deepEqual(DS.calls.splice(0), ['/roles', '/roles/member-counts']);
step('compte accepté : rôles et nombre de membres par rôle');

r = await ari({ what: 'search', q: '✬' });
assert.ok(r.ok);
assert.deepEqual(r.data, MEMBERS.filter(m => m.nick.startsWith('✬')));
assert.deepEqual(DS.calls.splice(0), ['/members/search?limit=1000&query=%E2%9C%AC']);
step('membres dont le pseudo commence par ✬ : ' + r.data.length + ', rendus tels quels (guillemets, accents, chinois)');

const all = [];
for (let after; ;) { r = await ari({ what: 'members', after }); assert.ok(r.ok); all.push(...r.data); if (r.data.length < 1000) break; after = r.data[999].user.id; }
assert.deepEqual(all, MEMBERS);
assert.equal(DS.calls.splice(0).length, 3);
step('tous les membres, page par page : 2 300 en 3 appels');

for (const p of [{}, { what: '' }, { what: 'bans' }, { what: 'toString' }, { what: '__proto__' }, { what: ['roles', 1] }, { what: '../roles' }]) assert.equal((await ari(p)).error, 'unknown_action', JSON.stringify(p));
for (const p of [{ what: 'search' }, { what: 'search', q: '' }, { what: 'search', q: 'x'.repeat(33) }, { what: 'members', after: '1&limit=1' }, { what: 'members', after: '../roles' }, { what: 'members', after: '' }]) assert.equal((await ari(p)).error, 'invalid_text', JSON.stringify(p));
assert.equal(DS.calls.length, 0);
r = await ari({ what: 'search', q: 'a&limit=1/../../bans' });
assert.ok(r.ok);
assert.deepEqual(DS.calls.splice(0), ['/members/search?limit=1000&query=a%26limit%3D1%2F..%2F..%2Fbans']);
step('autre lecture ou paramètre bizarre : refusé sans appeler Discord ; texte cherché toujours échappé');

DS.status = 403;
assert.deepEqual(await ari({ what: 'members' }), { ok: false, error: 'discord_denied' });
DS.status = 500;
assert.deepEqual(await ari({ what: 'roles' }), { ok: false, error: 'discord_down' });
DS.status = 0; DS.calls.length = 0; DS.slow = 1;
r = await ari({ what: 'roles' });
assert.ok(r.ok && DS.calls.length === 2);
step('option du bot pas activée : discord_denied ; panne : discord_down ; Discord qui freine : nouvel essai');

const tok = env.DISCORD_BOT_TOKEN; env.DISCORD_BOT_TOKEN = ''; DS.calls.length = 0;
assert.equal((await ari({ what: 'roles' })).error, 'discord_down');
assert.equal(DS.calls.length, 0);
env.DISCORD_BOT_TOKEN = tok;
step('jeton du bot absent : erreur, Discord pas appelé');

/* ---------- lectures du script Google (accueil et pages des jeux) ---------- */
const script = async p => (await worker.fetch(new Request('http://krgg-api.test/google', { method: 'POST', body: JSON.stringify({ key: KEY, read: 'discord', ...p }) }), env, { waitUntil() {} })).json();
const SALON = '/channels/1447590668083003493/messages?limit=12';
r = await script({ path: G + '/members?limit=1000&after=0' });
assert.deepEqual(r, { ok: true, data: MEMBERS.slice(0, 1000) });
assert.deepEqual(await script({ path: SALON }), { ok: true, data: [{ id: '1', content: 'Bonjour "tous" é 阿' }] });
DS.calls.length = 0;
for (const p of [{ key: 'faux' }, { key: '' }, { key: undefined }]) assert.equal((await script({ path: SALON, ...p })).error, 'forbidden');
for (const path of [undefined, '', '/', G, G + '/bans', G + '/members?limit=1000', G + '/members?limit=1000&after=0&x=1', G + '/members?limit=1000&after=0/../../bans', '/guilds/42/members?limit=1000&after=0', '/channels/1/../2/messages?limit=5',
  '/channels/1447590668083003493', '/channels/1447590668083003493/messages', '/channels/1447590668083003493/messages?limit=100', '/users/@me', 'https://pirate.example/', SALON + '\n']) assert.equal((await script({ path })).error, 'unknown_action', String(path));
assert.equal(DS.calls.length, 0);
DS.status = 403;
assert.equal((await script({ path: SALON })).error, 'discord_denied');
DS.status = 502;
assert.equal((await script({ path: SALON })).error, 'discord_down');
DS.status = 0;
step('script Google (clé LOGI_KEY) : membres et derniers messages d’un salon, rendus tels quels ; mauvaise clé ou autre chemin : refusés sans appeler Discord');
console.log(`\nMembres Discord : ${ok} étapes, tout est bon.`);
