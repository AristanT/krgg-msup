// Banc de la page Admin (28 décembre 2026) : plusieurs propriétaires et étiquette GAME MASTER (apps-script/Code.gs, action users).
//   - propriétaires : DC_OWNER et les comptes de DC_OWNERS_SHA (empreinte SHA-256 de « d:<identifiant Discord> ») ont les mêmes droits :
//     toujours admins, rôle protégé, entrent même sans fiche sur le serveur ; un autre compte n'en a aucun ;
//   - gm : vrai pour chaque compte qui a le rôle Discord Foxhole GM, suivi quand le profil Discord est relu ;
//   - script d'avant (56238f4) et nouveau : mêmes réponses pour les autres comptes, champ gm en plus.
// Le compte du dépôt (AristanT_) n'est connu ici que par son empreinte : le banc met celle d'un compte de test à la place.
// Lancer : node worker/test/admin.mjs   (aucun accès au réseau)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { clock } from './gas.mjs';
import { USERS, OWNER, ROOT, diff, sansGm, fetchSync, makeGoogle, codeNew } from './common.mjs';

const GM = '1447590671874658365', OFFICIER = '816614320217260072', CAPORAL = '880541370920620112';
const DC = 'https://discord.com/api', MIRA = USERS.mira[1], NEUF = 'd:2001';
const empreinte = k => createHash('sha256').update(k).digest('hex');
let BAD = 0, OKS = 0, SEED = 1;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (cond) OKS++; else BAD++; };

// Discord simulé : rôles de chaque membre du serveur (absent : pas sur le serveur)
const ROLES = { [OWNER.slice(2)]: [GM, OFFICIER, CAPORAL], 1001: [OFFICIER], 1002: [CAPORAL], 1003: [CAPORAL], 1004: [CAPORAL], 2001: [GM, OFFICIER] };
function discord(url, o, S) {
  const id = (/^Bearer at-(\d+)/.exec(String((o.headers || {}).Authorization || '')) || [])[1];
  if (url === DC + '/oauth2/token') {
    const n = (/(?:code|rt)-(\d+)/.exec(String(o.payload)) || [])[1];
    return n ? { code: 200, body: { access_token: 'at-' + n, refresh_token: 'rt-' + n, expires_in: 604800 } } : { code: 400, body: {} };
  }
  if (url === DC + '/v10/users/@me') return { code: 200, body: { id, username: 'u' + id, global_name: 'Nom ' + id } };
  if (url.startsWith(DC + '/v10/users/@me/guilds/')) return ROLES[id] ? { code: 200, body: { nick: 'Nom ' + id, roles: ROLES[id], joined_at: '2025-01-02T03:04:05Z', user: { id, username: 'u' + id } } } : { code: 404, body: {} };
  return url.startsWith(DC) ? { code: 403, body: { code: 40333 } } : fetchSync(url, o, S);
}
function monde(code, label) {
  const G = makeGoogle(code, label, true, { fetch: discord });
  G.S.props.set('DISCORD_CLIENT_SECRET', 'secret-de-test');
  Object.values(USERS).forEach(([, key]) => { const id = key.slice(2); if (key.startsWith('d:')) G.S.props.set('dt_' + id, JSON.stringify({ a: 'at-' + id, r: 'rt-' + id, x: clock.get() + 60 * 864e5 })); });
  const us = G.main.getSheetByName('Utilisateurs');
  us.rows.slice(1).forEach(r => { r[8] = JSON.stringify(ROLES[r[0].slice(2)] || []); });
  G.S.cache.clear();
  return G;
}
const LISTE = /(const DC_OWNERS_SHA = \[)([^\]]*)\]/;
const G = monde(codeNew().replace(LISTE, `$1'${empreinte(MIRA)}']`), 'X');   // 2e propriétaire du banc : Mira, simple membre dans le Sheet
const appel = (X, user, action, p = {}) => X.call({ action, session: (USERS[user] || [user])[0], ...p }, SEED);
const par = r => Object.fromEntries(r.data.map(u => [u.pseudo, u]));

/* ---------- le dépôt : une seule empreinte, celle du compte d'Ari lu aussi par le Worker (membres.js) ---------- */
const mises = (LISTE.exec(codeNew())[2].match(/'([^']*)'/g) || []).map(x => x.slice(1, -1));
const lecteur = /const READER = '([0-9a-f]{64})'/.exec(fs.readFileSync(path.join(ROOT, 'worker/src/membres.js'), 'utf8'))[1];
ok(mises.length === 1 && mises[0] === lecteur, 'Code.gs : un propriétaire de plus, même empreinte que le compte d’Ari dans le Worker');
ok(G.get().adm === 1, 'GET de l’adresse du script : repère « adm » 1 (version publiée vérifiable)');

/* ---------- étiquettes de la vue Admin ---------- */
let r = appel(G, 'ari', 'users'), U = par(r);
ok(r.ok && r.data.filter(u => u.owner).map(u => u.pseudo).join() === 'Ari,Mira', 'propriétaires : les deux comptes, et eux seuls');
ok(U.Mira.role === 'admin' && !U.Mira.auto && U.Vosk.role === 'member', '2e propriétaire : admin, alors que le Sheet dit membre et qu’aucun rôle Discord ne le donne');
ok(r.data.every(u => typeof u.gm === 'boolean') && r.data.filter(u => u.gm).map(u => u.pseudo).join() === 'Ari', 'gm : le compte qui a le rôle Foxhole GM (et propriétaire à la fois), pas l’officier');
ok(!/d:\d|[0-9a-f]{64}/.test(JSON.stringify(r)) && !JSON.stringify(r).includes(OWNER.slice(2)), 'ni identifiant Discord ni empreinte dans la réponse');

/* ---------- mêmes droits et même protection pour les deux ---------- */
ok(appel(G, 'mira', 'me').data.role === 'admin' && appel(G, 'mira', 'users').ok && appel(G, 'mira', 'setFaction', { faction: 'C' }).ok, '2e propriétaire : actions d’admin acceptées');
ok(appel(G, 'vosk', 'users').error === 'forbidden', 'membre : toujours refusé');
ok(['ari', 'kae'].every(u => ['member', 'blocked'].every(role => appel(G, u, 'setRole', { id: U.Mira.id, role }).error === 'owner')), 'rôle du 2e propriétaire : personne ne le change ni ne le bloque');
ok(appel(G, 'mira', 'setRole', { id: U.Ari.id, role: 'member' }).error === 'owner' && appel(G, 'mira', 'setRole', { id: U.Mira.id, role: 'member' }).error === 'self', 'rôle du 1er propriétaire : protégé aussi contre le 2e');
r = appel(G, 'mira', 'setRole', { id: U.Vosk.id, role: 'admin' });
ok(r.ok && r.data.role === 'admin' && r.data.owner === false && r.data.gm === false, 'autre compte : son rôle change, étiquettes comprises dans la réponse');
appel(G, 'mira', 'setRole', { id: U.Vosk.id, role: 'member' });

/* ---------- connexion et profil relu ---------- */
const login = n => { clock.add(6e4); return appel(G, '', 'login', { code: 'code-' + n }); };
clock.add(3 * 36e5);
delete ROLES[1003]; delete ROLES[1002];
ok(login(1003).ok && login(1002).error === 'not_member', 'pas sur le serveur : le 2e propriétaire se connecte, un membre non');
ok(appel(G, 'mira', 'me').data.role === 'admin' && appel(G, 'vosk', 'me').error === 'not_member', 'profil relu hors du serveur : le 2e propriétaire garde l’accès, un membre le perd');
G.main.getSheetByName('Utilisateurs').rows.find(x => x[0] === MIRA)[2] = 'blocked'; G.S.cache.clear();
ok(appel(G, 'mira', 'me').data.role === 'admin', 'bloqué à la main dans le Sheet : le 2e propriétaire reste admin, comme le 1er');
const s = login(NEUF.slice(2)).data.session;
ok(par(appel(G, 'ari', 'users'))['Nom 2001'].gm === true, 'nouveau compte avec le rôle Foxhole GM : étiquette dès la connexion');
ROLES[2001] = [OFFICIER]; clock.add(36e5); G.call({ action: 'me', session: s }, SEED);
ok(par(appel(G, 'ari', 'users'))['Nom 2001'].gm === false, 'rôle Foxhole GM retiré sur Discord : étiquette partie dès que le profil est relu');

/* ---------- script d'avant et nouveau, tels qu'ils sont dans le dépôt ---------- */
Object.assign(ROLES, { 1002: [CAPORAL], 1003: [CAPORAL] });
const avant = execSync('git show 56238f4:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
const A = monde(avant, 'X'), B = monde(codeNew(), 'X');
let n = 0, ecarts = [];
for (const u of Object.keys(USERS)) for (const [a, p] of [['boot'], ['me'], ['list'], ['users'], ['setRole', { id: U.Vosk.id, role: 'admin' }], ['setRole', { id: U.Vosk.id, role: 'member' }], ['setRole', { id: U.Ari.id, role: 'member' }], ['history'], ['logout']]) {
  SEED++; n++;
  const [x, y] = [A, B].map(X => appel(X, u, a, p));
  if (a === 'users' && u === 'kae') x.data = x.data.filter(t => t.role !== 'blocked');   // comptes bloqués : admins du site seulement, depuis le 30/12/2026
  ecarts.push(...diff(x, sansGm(y)).map(d => `${u} ${a} ${d}`));
}
ok(!ecarts.length, `${n} appels des comptes sur le script d’avant et le nouveau : mêmes réponses, champ gm en plus` + (ecarts.length ? '\n   ' + ecarts.slice(0, 6).join('\n   ') : ''));

console.log(`\n${OKS + BAD} vérifications, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
