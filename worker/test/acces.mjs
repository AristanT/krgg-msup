// Banc du site ouvert à toute la guilde (30 décembre 2026, apps-script/Code.gs) : accès à chaque jeu, demandes de rôle, admins du site et des
// jeux, annonces, membres d'un jeu, évènements visibles seulement par ceux qui voient leur salon, mot du jour, changement d'adresse ; type, état et
// phrase de chaque jeu, états créés par les admins du site.
// Discord est simulé : rôles et salons avec leurs droits, membres du serveur, messages d'un salon.
// Lancer : node worker/test/acces.mjs   (aucun accès au réseau)
import { clock } from './gas.mjs';
import { USERS, OWNER, KEY, LOGI_URL, fetchSync, makeGoogle, codeNew, diff, sess } from './common.mjs';

const DC = 'https://discord.com/api', G0 = '815567975603109909', GM = '1447590671874658365', OFFICIER = '816614320217260072', CAPORAL = '880541370920620112';
const ADMIN = '1063679626884436050', MODO = '1447590668083003493', MC = '9001', WOW = '9002', WOW2 = '9003', WOFFI = '9004', ELITE = '9005', DUNE = '9006', ECO = '9007', FR = '9008';
const VOIR = '1024', GROS = '2251799813685248';   // voir un salon ; un droit plus grand que ce que garde un nombre
let BAD = 0, OKS = 0, SEED = 40000;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (cond) OKS++; else BAD++; };
const eq = (a, b, msg) => { const d = diff(a, b); ok(!d.length, msg + (d.length ? ' : ' + d.slice(0, 4).join(' | ') : '')); };
const titre = t => console.log('\n' + t);

/* ---------- Discord simulé ---------- */
const plus = (a, b) => String(BigInt(a) + BigInt(b));
const D = {
  bot: true, worker: true, contenu: true,
  roles: [[G0, '@everyone', plus(VOIR, GROS)], [ADMIN, 'Admin', plus('8', GROS)], [MODO, 'Modo', '0'], [GM, 'Foxhole GM ⁂', '0'], [OFFICIER, 'Officer FOX ✬', '0'], [CAPORAL, 'Caporal ◎', '0'], [MC, 'Minecraft', '0'],
    [WOW, 'WoW Member', '0'], [WOW2, '✕KRGG WOW', '0'], [WOFFI, 'WoW Offi', '0'], [ELITE, 'Elite Dangerous', '0'], [DUNE, 'Dune Awekening', '0'], [ECO, 'Eco', '0'], [FR, 'FR', '0']],
  membres: { [OWNER.slice(2)]: [], 1001: [OFFICIER], 1002: [CAPORAL], 1003: [CAPORAL, MC], 1004: [CAPORAL], 1005: [CAPORAL], 3001: [], 3002: [MC, FR], 3003: [WOFFI, WOW], 3004: [MODO], 3005: [ECO], 3006: [ADMIN] },
  // salons : 50 catégorie Foxhole, 51 vocal ouvert à tous, 52 vocal réservé aux grades, 53 wow réservé, 54 annonces, 55 annonces privées, 56 texte Minecraft, 57 vocal fermé à FR
  salons: [
    { id: '50', name: 'FOXHOLE', type: 4 }, { id: '51', name: '🔊 Taverne', type: 2 },
    { id: '52', name: 'ops-1', type: 2, parent_id: '50', permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: plus(VOIR, GROS) }, { id: CAPORAL, type: 0, allow: plus(VOIR, GROS), deny: '0' }, { id: OFFICIER, type: 0, allow: VOIR, deny: '0' }] },
    { id: '53', name: 'wow_raid', type: 2, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: VOIR }, { id: WOW, type: 0, allow: VOIR, deny: '0' }, { id: '3005', type: 1, allow: VOIR, deny: '0' }] },
    { id: '54', name: 'annonces', type: 5, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: '2048' }] }, { id: '55', name: 'annonces-staff', type: 0, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: VOIR }] },
    { id: '56', name: 'minecraft-news', type: 0, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: VOIR }, { id: MC, type: 0, allow: VOIR, deny: '0' }] },
    { id: '57', name: 'english-corner', type: 2, permission_overwrites: [{ id: FR, type: 0, allow: '0', deny: VOIR }, { id: '3001', type: 1, allow: '0', deny: VOIR }] }
  ],
  events: [], messages: {}, vus: [], foule: 0
};
function guilde(p) {
  if (p === `/guilds/${G0}/roles`) return D.roles.map(([id, name, permissions], i) => ({ id, name, permissions, color: 0, position: i }));
  if (p === `/guilds/${G0}/channels`) return D.salons;
  if (p.startsWith(`/guilds/${G0}/scheduled-events`)) return D.events;
  return null;
}
const compte = id => (id === OWNER.slice(2) ? 'ari' : 'u' + id);
const nomDe = id => (Object.values(USERS).find(u => u[1] === 'd:' + id) || [0, 0, 'Nom ' + id])[2];
function parWorker(q) {   // adresse /google du Worker, { read: 'discord', path }
  D.vus.push(q.path);
  if (!D.worker) return null;
  const m = /members\?limit=1000&after=(\d+)$/.exec(q.path), c = /channels\/(\d+)\/messages/.exec(q.path);
  if (m) {
    const tous = Object.entries(D.membres).filter(([, r]) => r).map(([id, roles]) => ({ nick: null, roles, user: { id, username: compte(id), global_name: nomDe(id) } }))
      .concat([{ roles: [MC], user: { id: '4000', username: 'mee6', bot: true } }], Array.from({ length: D.foule }, (_, i) => ({ nick: 'Foule ' + i, roles: i % 2 ? [] : [ECO], user: { id: String(5000 + i), username: 'f' + i } })))
      .sort((a, b) => Number(a.user.id) - Number(b.user.id)).filter(x => Number(x.user.id) > Number(m[1]));
    return { code: 200, body: { ok: true, data: tous.slice(0, 1000) } };
  }
  return D.messages[c[1]] ? { code: 200, body: { ok: true, data: D.messages[c[1]].map(x => ({ ...x, content: D.contenu ? x.content : '' })) } } : { code: 200, body: { ok: false, error: 'discord_denied' } };
}
function reseau(url, o, S) {
  if (url === LOGI_URL + '/google' && JSON.parse(o.payload).read === 'discord') return parWorker(JSON.parse(o.payload));
  if (url === DC + '/oauth2/token') {
    const p = new URLSearchParams(o.payload), n = (/^(?:code|rt)-(\d+)$/.exec(p.get('code') || p.get('refresh_token') || '') || [])[1];
    D.uri = p.get('redirect_uri');
    return n ? { code: 200, body: { access_token: 'at-' + n, refresh_token: 'rt-' + n, expires_in: 60 * 86400 } } : { code: 400, body: {} };
  }
  const auth = String((o.headers || {}).Authorization || ''), id = (/^Bearer at-(\d+)/.exec(auth) || [])[1];
  if (url === DC + '/v10/users/@me') return { code: 200, body: { id, username: compte(id), global_name: nomDe(id) } };
  if (url.startsWith(DC + '/v10/users/@me/guilds/')) return D.membres[id] ? { code: 200, body: { nick: '', roles: D.membres[id], joined_at: '2025-01-02T03:04:05Z', user: { id, username: compte(id), global_name: nomDe(id) } } } : { code: 404, body: {} };
  if (url.startsWith(DC + '/v10/')) { const r = D.bot && guilde(url.slice((DC + '/v10').length)); return r ? { code: 200, body: r } : { code: 503, body: '' }; }
  return fetchSync(url, o, S);
}

/* ---------- le script, et des raccourcis ---------- */
const G = makeGoogle(codeNew(), 'X', true, { fetch: reseau });
G.S.props.set('DISCORD_CLIENT_SECRET', 'secret'); G.S.props.set('DISCORD_BOT_TOKEN', 'jeton');
Object.values(USERS).forEach(([, k]) => { if (k.startsWith('d:')) G.S.props.set('dt_' + k.slice(2), JSON.stringify({ a: 'at-' + k.slice(2), r: 'rt-' + k.slice(2), x: clock.get() + 300 * 864e5 })); });
const feuille = n => G.main.getSheetByName(n), config = k => (feuille('Config').rows.find(r => r[0] === k) || [])[1];
{ const us = feuille('Utilisateurs'); us.rows.slice(1).forEach(r => { r[8] = JSON.stringify(D.membres[r[0].slice(2)] || []); }); }
const SID = Object.fromEntries(Object.entries(USERS).map(([k, v]) => [k, v[0]]));
const A = (u, action, p = {}) => { const r = G.call({ action, session: SID[u] || u, ...p }, ++SEED); return r.ok ? r.data : r.error; };
const entre = (n, p = {}) => { clock.add(6e4); const r = G.call({ action: 'login', code: 'code-' + n, ...p }, ++SEED); if (r.ok) SID[n] = r.data.session; return r.ok ? r.data.user : r.error; };
const relu = u => A(u, 'me', { now: 1 });                      // bouton « J'ai reçu le rôle »
const min = n => clock.add(n * 6e4), jours = n => clock.add(n * 864e5);
const idDe = p => A('ari', 'siteAdmin').users.find(x => x.pseudo === p).id;
const TOUS = ['foxhole', 'minecraft', 'wow', 'elite', 'dune', 'eco', 'arma', 'sc', 'gw', 'dofus', 'pz'], jeux = (o = {}) => ({ ...Object.fromEntries(TOUS.map((g, i) => [g, i < 6 ? 'no' : 'soon'])), ...o });

titre('1. Connexion et accès');
eq(G.get().gui, 2, 'GET de l’adresse du script : repère « gui » 2');
D.bot = false;
eq(entre(3002).games, jeux(), 'rôles du serveur illisibles : aucun jeu ouvert, rien n’est gardé');
eq(config('jeux'), undefined, 'aucun réglage écrit sans la liste des rôles');
D.bot = true; min(61);
eq(relu(3002).games, jeux({ minecraft: 'member' }), 'liste des rôles revenue : le rôle Minecraft ouvre Minecraft, et rien d’autre');
eq(Object.fromEntries(Object.entries(JSON.parse(config('jeux'))).map(([g, x]) => [g, [x.r, x.a]])), { minecraft: [[MC], undefined], wow: [[WOW, WOW2], [WOFFI]], elite: [[ELITE], undefined], dune: [[DUNE], undefined], eco: [[ECO], undefined] }, 'rôles de chaque jeu retrouvés par leur nom, gardés une fois');
let u = entre(3001);
eq([u.role, u.site, u.games], ['pending', false, jeux()], 'membre du Discord sans aucun rôle : il entre, tous les jeux fermés');
eq(['list', 'update', 'history', 'techList', 'botFocus', 'users', 'setRole', 'stockList', 'siteAdmin', 'siteBlock', 'eventSync', 'eventGame'].map(a => A(3001, a)), Array(12).fill('forbidden'), 'sans rôle : carte, outils Foxhole, admin et logistique refusés');
eq(A(3001, 'boot'), { user: { ...u, lastSeen: A(3001, 'boot').user.lastSeen }, list: null, api: 2 }, 'démarrage du site : compte et accès, sans la carte Foxhole');
eq(entre(9999), 'not_member', 'pas sur le serveur : refusé');
u = entre(3003); eq([u.site, u.games], [false, jeux({ wow: 'admin' })], 'WoW Offi : admin de WoW seulement');
u = entre(3004); eq([u.role, u.site, u.games], ['admin', true, jeux(Object.fromEntries(TOUS.map(g => [g, 'admin'])))], 'Modo : admin du site et de tous les jeux, pages pas encore ouvertes comprises');
u = A('kae', 'me'); eq([u.role, u.site, u.games], ['admin', false, jeux({ foxhole: 'admin' })], 'Officer FOX : admin de Foxhole, pas du site');
eq([A('ari', 'me').site, A('vosk', 'me').games, A('rec', 'me').games], [true, jeux({ foxhole: 'member' }), jeux({ foxhole: 'wait' })], 'propriétaire : admin du site ; membre validé ; grade en attente de validation');
D.roles.find(r => r[0] === MC)[1] = 'Mineurs'; G.S.cache.clear();
eq(A(3002, 'me').games.minecraft, 'member', 'rôle renommé sur Discord : il ouvre toujours le jeu');

titre('2. Demandes de rôle');
eq(A(3001, 'roleAsk', { game: 'minecraft' }).games, jeux({ minecraft: 'asked' }), 'demande envoyée');
A(3001, 'roleAsk', { game: 'minecraft' }); A(3001, 'roleAsk', { game: 'arma' }); A(3002, 'roleAsk', { game: 'minecraft' });
eq(feuille('Demandes').rows.slice(1).map(r => [r[1], r[2], r[3], r[4]]), [['d:3001', 'Nom 3001', 'minecraft', 'attente']], 'une seule ligne : pas de doublon, rien pour une page fermée ni pour un rôle déjà là');
eq([A(3001, 'roleAsk', { game: 'pong' }), A(3001, 'jeuAdmin', { game: 'minecraft' }), A(3003, 'jeuAdmin', { game: 'minecraft' }), A('kae', 'jeuAdmin', { game: 'minecraft' })], ['invalid_text', 'forbidden', 'forbidden', 'forbidden'], 'jeu inconnu, et admins d’un autre jeu : refusés');
eq([A(3004, 'guilde').ask.minecraft, A(3003, 'guilde').ask, A(3001, 'guilde').ask, A('kae', 'guilde').ask], [1, { wow: 0 }, {}, { foxhole: 1 }], 'pastille de l’admin : ses jeux seulement (Foxhole : le grade en attente compte)');
let q = A(3004, 'jeuAdmin', { game: 'minecraft' });
eq([q.asks.length, q.asks[0].pseudo, q.asks[0].username, q.roles[0].n], [1, 'Nom 3001', 'u3001', 'Mineurs'], 'fiche de la demande et rôle à donner');
eq(A(3004, 'roleDone', { game: 'minecraft', id: q.asks[0].id, ok: true }), 'role_missing', '« Rôle donné » alors que Discord ne le montre pas : refusé');
eq(A('kae', 'roleDone', { game: 'minecraft', id: q.asks[0].id, ok: false }), 'forbidden', 'admin d’un autre jeu : ne la traite pas');
D.membres[3001] = [MC];
eq(A(3004, 'roleDone', { game: 'minecraft', id: q.asks[0].id, ok: true }).asks, [], 'rôle donné sur Discord : demande faite');
eq([A(3001, 'boot').user.games.minecraft, feuille('Demandes').rows[1][4], feuille('Demandes').rows[1][6]], ['member', 'fait', 'd:3001' && ''], 'page ouverte tout de suite pour la personne, demande fermée dans le Sheet');
A(3001, 'roleAsk', { game: 'elite' }); A(3001, 'roleAsk', { game: 'wow' }); min(2);
eq(A(3001, 'roleCancel', { game: 'elite' }).games.elite, 'no', 'demande annulée par la personne');
for (let i = 0; i < 4; i++) { A(3001, 'roleAsk', { game: 'elite' }); A(3001, 'roleCancel', { game: 'elite' }); }
eq(feuille('Demandes').rows.filter(r => r[1] === 'd:3001' && r[3] === 'elite').map(r => r[4]), ['annule'], 'demander et annuler en boucle : une seule ligne dans le Sheet');
eq([A(3001, 'roleAsk', { game: 'elite' }).games.elite, A(3001, 'roleCancel', { game: 'elite' }).games.elite], ['asked', 'no'], 'redemandé après une annulation, puis annulé');
eq(A(3003, 'roleDone', { game: 'wow', id: idDe('Nom 3001'), ok: false }).asks, [], 'demande refusée par l’admin du jeu');
eq(relu(3001).games.wow, 'refused', 'refus visible'); eq(A(3001, 'roleAsk', { game: 'wow' }).games.wow, 'refused', 'pas de nouvelle demande pendant 7 jours');
jours(8); eq(relu(3001).games.wow, 'no', '8 jours après : il peut redemander');
A(3001, 'roleAsk', { game: 'eco' }); D.membres[3001] = [MC, ECO]; min(2);
eq([relu(3001).games.eco, feuille('Demandes').rows.slice(-1)[0][4]], ['member', 'fait'], '« J’ai reçu le rôle » : profil relu, demande fermée toute seule');
D.membres[3001] = [];
eq([A(3001, 'me').games.eco, relu(3001).games.eco], ['member', 'member'], 'moins d’une minute après : profil pas relu');
min(2); eq(relu(3001).games, jeux(), 'rôles retirés sur Discord : pages fermées');

titre('3. Foxhole : grade, puis clic d’un admin');
D.membres[3002] = [MC, FR, CAPORAL]; min(2);
eq(relu(3002).games, jeux({ minecraft: 'member', foxhole: 'wait' }), 'grade reçu : en attente, le reste marche toujours');
let L = A('kae', 'users'); const id3002 = L.find(x => x.pseudo === 'Nom 3002').id;
eq(L.map(x => x.pseudo).sort(), ['Ancien', 'Ari', 'Kaelen', 'Mira', 'Nom 3002', 'Nom 3004', 'Recrue_42', 'Vosk'], 'page Admin de Foxhole : membres et grades en attente, sans les comptes sans grade ni les bloqués');
ok(A('ari', 'users').some(x => x.role === 'blocked'), 'les comptes bloqués restent visibles pour un admin du site');
eq(A(3002, 'list'), 'forbidden', 'grade pas encore validé : carte refusée');
eq([A('kae', 'setRole', { id: id3002, role: 'member' }).role, A(3002, 'boot').user.games.foxhole, typeof A(3002, 'list')], ['member', 'member', 'object'], 'validé par un officier : partie Foxhole ouverte');
D.membres[3002] = [MC, FR]; min(2);
eq([relu(3002).games, A(3002, 'list')], [jeux({ minecraft: 'member' }), 'forbidden'], 'grade perdu : Foxhole fermé, la session et Minecraft restent');
D.membres[3002] = [MC, FR, CAPORAL]; min(2); eq(relu(3002).games.foxhole, 'wait', 'grade revenu : un admin doit revalider');
eq([A('kae', 'setRole', { id: id3002, role: 'refused' }).refused, relu(3002).games.foxhole, entre(3002).games.foxhole], [true, 'refused', 'refused'], 'refusé : gardé à la connexion suivante');
A('kae', 'setRole', { id: id3002, role: 'member' });
eq([A('kae', 'setRole', { id: id3002, role: 'blocked' }).role, A(3002, 'me').games.foxhole, A(3002, 'me').games.minecraft], ['pending', 'refused', 'member'], '« Bloquer » demandé par un officier (ancien site) : ferme Foxhole seulement');
eq([A(3004, 'siteBlock', { id: id3002, on: true }).users.find(x => x.id === id3002).role, A(3002, 'me'), entre(3002)], ['blocked', 'auth', 'blocked'], 'bloqué par un admin du site : plus aucune page');
eq([A('kae', 'setRole', { id: id3002, role: 'member' }), A('kae', 'siteBlock', { id: id3002, on: false })], ['forbidden', 'forbidden'], 'un officier ne peut pas le rouvrir');
A(3004, 'siteBlock', { id: id3002, on: false }); eq(entre(3002).games, jeux({ minecraft: 'member', foxhole: 'wait' }), 'rouvert : il repasse par la validation');
eq([A(3004, 'siteBlock', { id: idDe('Ari'), on: true }), A(3004, 'siteBlock', { id: idDe('Kaelen'), on: true }), A(3004, 'siteBlock', { id: idDe('Nom 3004'), on: true })], ['owner', 'auto_admin', 'self'], 'propriétaire, officier et soi-même : jamais bloqués');
delete D.membres[3002]; min(2);
eq([relu(3002), A(3002, 'boot'), feuille('Utilisateurs').rows.find(r => r[0] === 'd:3002')[2]], ['not_member', 'auth', 'left'], 'parti du serveur : sessions fermées');
ok(!A('kae', 'users').some(x => x.id === id3002), 'parti du serveur : plus dans la page Admin');
D.membres[3002] = [MC, FR, CAPORAL]; eq(entre(3002).games.foxhole, 'wait', 'revenu : un admin doit revalider');

titre('4. Admin du site et des jeux');
q = A(3004, 'siteAdmin');
eq([q.games.map(g => [g.id, g.s, g.r.map(r => r.n).join('/'), g.a.map(r => r.n).join('/')]).slice(1, 4), q.chans.map(c => c.n)], [[['minecraft', 1, 'Mineurs', ''], ['wow', 1, 'WoW Member/✕KRGG WOW', 'WoW Offi'], ['elite', 1, 'Elite Dangerous', '']], ['annonces']], 'jeux avec leurs rôles ; salons visibles de tout le serveur seulement');
ok(!q.roles.some(r => r.n === '@everyone') && q.users.length === feuille('Utilisateurs').rows.length - 1, 'rôles à choisir sans @everyone, tous les comptes');
eq(['kae', 'vosk', 3001, 3003].map(x => A(x, 'siteSave', { game: 'eco' })), Array(4).fill('forbidden'), 'réglages d’un jeu : admins du site seulement');
eq([A(3004, 'siteSave', { game: 'eco', s: 1, r: ['1'], a: [], p: [] }), A(3004, 'siteSave', { game: 'eco', s: 1, r: [G0], a: [], p: [] }), A(3004, 'siteSave', { game: 'foxhole', s: 1, r: [CAPORAL], a: [], p: [] })], Array(3).fill('invalid_text'), 'rôle inconnu, @everyone et Foxhole : refusés');
A(3004, 'siteSave', { game: 'eco', s: 1, r: [ECO, FR], a: [], p: [idDe('Nom 3001')] });
eq([A(3001, 'me').games.eco, A(3002, 'me').games.eco, A(3001, 'jeuAdmin', { game: 'eco' }).asks, A(3001, 'jeuAdmin', { game: 'dune' })], ['admin', 'member', [], 'forbidden'], 'compte nommé admin d’ECO, deuxième rôle d’accès : effet immédiat');
A(3004, 'siteSave', { game: 'eco', s: 0, r: [ECO], a: [], p: [idDe('Nom 3001')] });
eq([A(3002, 'me').games.eco, A(3002, 'jeu', { game: 'eco' }), A(3001, 'me').games.eco, A(3004, 'me').games.eco, typeof A(3001, 'jeu', { game: 'eco' })], ['soon', 'forbidden', 'admin', 'admin', 'object'], 'page fermée : « Bientôt » pour les joueurs, ses admins peuvent la préparer');
A(3004, 'siteSave', { game: 'eco', s: 1, r: [ECO], a: [], p: [] });
eq(A(3003, 'jeuSave', { game: 'wow', t: 'Raid le mardi', l: [['Warcraft Logs', 'https://www.warcraftlogs.com']], ann: '' }).l, [['Warcraft Logs', 'https://www.warcraftlogs.com']], 'texte et liens par l’admin du jeu');
eq([A(3003, 'jeuSave', { game: 'wow', t: '', l: [['x', 'javascript:alert(1)']] }), A(3003, 'jeuSave', { game: 'minecraft', t: '', l: [] }), A(3003, 'jeuSave', { game: 'wow', t: '', l: [], ann: '55' })], ['event_link', 'forbidden', 'invalid_text'], 'lien dangereux, autre jeu, salon que ses membres ne voient pas : refusés');
eq(A(3003, 'jeu', { game: 'wow' }).t, 'Raid le mardi', 'un refus ne change rien');

titre('5. Annonces et membres, lus sur Discord');
D.messages[54] = [{ id: '1', type: 0, timestamp: '2026-12-30T10:00:00Z', author: { username: 'bob', global_name: 'BOB' }, content: '@everyone\n# Soirée Minecraft\n**Samedi** dans <#51>, avec <@1002> et <@&' + MC + '>.\n- pioche' },
  { id: '2', type: 7, timestamp: '2026-12-30T09:00:00Z', author: { username: 'x' }, content: '' }, ...[3, 4, 5].map(i => ({ id: String(i), type: 0, timestamp: '2026-12-29T09:00:00Z', author: { username: 'x' }, content: 'Annonce ' + i }))];
eq([A('ari', 'guilde').ann, A(3003, 'siteAnn', { chan: '54' }), A(3004, 'siteAnn', { chan: '55' })], [null, 'forbidden', 'invalid_text'], 'pas de salon choisi : rien ; salon privé refusé');
q = A(3004, 'siteAnn', { chan: '54' }).now;
eq([q.l.length, q.l[0], q.err], [3, { at: Date.parse('2026-12-30T10:00:00Z'), by: 'BOB', t: 'Soirée Minecraft', x: 'Samedi dans #🔊 Taverne, avec @Vosk et . pioche', g: 'minecraft', url: `https://discord.com/channels/${G0}/54/1` }, ''], '3 dernières annonces : titre, texte sans mise en forme ni mention de groupe, jeu deviné');
eq(typeof config('annonces'), 'string', 'identifiant du salon gardé en texte');
const n0 = D.vus.length; A(3001, 'guilde'); A('ari', 'guilde'); eq(D.vus.length, n0, 'gardées 10 min : Discord pas rappelé');
D.salons[4].permission_overwrites[0].deny = VOIR; min(61); eq([A(3001, 'guilde').ann.l, A(3001, 'guilde').ann.err, A(3004, 'guilde').ann.err], [[], '', 'prive'], 'salon devenu privé : plus rien, et l’admin sait pourquoi');
D.salons[4].permission_overwrites[0].deny = '0'; D.contenu = false; min(61); eq(A(3004, 'guilde').ann.err, 'vide', 'Discord ne donne pas le texte : l’admin sait pourquoi');
D.contenu = true; D.worker = false; min(11); eq([A(3004, 'guilde').ann.err, A(3001, 'guilde').ann.l], ['down', []], 'Worker muet : accueil sans annonces, sans erreur'); D.worker = true;
D.messages[56] = [{ id: '9', type: 0, timestamp: '2026-12-30T10:00:00Z', author: { username: 'mc' }, content: 'Nouveau spawn' }];
eq([A(3004, 'jeuAdmin', { game: 'minecraft' }).chans.map(c => c.id), A(3004, 'jeuAdmin', { game: 'wow' }).chans.map(c => c.id)], [['54', '56'], ['54']], 'salon des annonces d’un jeu : ceux que voient ses membres');
A(3004, 'jeuSave', { game: 'minecraft', t: '', l: [], ann: '56' });
q = A(3002, 'jeu', { game: 'minecraft' });
eq([q.ann.l.map(x => [x.t, x.g]), q.members.l], [[['Nouveau spawn', 'minecraft']], [['Mira', 0], ['Nom 3002', 0]]], 'accueil de Minecraft : son annonce, ses membres (sans les bots)');
// même salon pour l'accueil de la guilde et pour Minecraft, puis fermé à ceux qui n'ont pas Minecraft
A(3004, 'jeuSave', { game: 'minecraft', t: '', l: [], ann: '54' }); D.salons[4].permission_overwrites = D.salons.find(c => c.id === '56').permission_overwrites; min(61);
eq([A(3002, 'jeu', { game: 'minecraft' }).ann.l.length, A(3001, 'guilde').ann.l], [3, []], 'salon commun devenu privé à Minecraft : ses membres le lisent, l’accueil de la guilde non');
D.salons[4].permission_overwrites = [{ id: G0, type: 0, allow: '0', deny: '2048' }]; min(61); A(3002, 'jeu', { game: 'minecraft' });
eq(A(3001, 'guilde').ann.l.map(x => x.g), ['minecraft', 'guilde', 'guilde'], 'salon commun : l’étiquette du jeu reste devinée sur l’accueil');
A(3004, 'jeuSave', { game: 'minecraft', t: '', l: [], ann: '56' });
eq(A(3003, 'jeu', { game: 'wow' }).members.l, [['Nom 3003', 1]], 'admin du jeu marqué'); eq(A(3001, 'jeu', { game: 'wow' }), 'forbidden', 'sans le rôle : page refusée');
D.foule = 2300; const n1 = D.vus.length; jours(1);
eq([A(3005 in SID ? 3005 : (entre(3005), 3005), 'jeu', { game: 'eco' }).members.l.length, D.vus.length - n1], [1151, 3], '2 300 personnes de plus : 3 lectures de 1 000 pour tous les jeux');
A(3002, 'jeu', { game: 'minecraft' }); eq(D.vus.length - n1, 4, 'autre jeu ensuite : membres déjà lus (seule l’annonce est relue)');
D.foule = 0; D.worker = false; jours(1); eq(A(3005, 'jeu', { game: 'eco' }).members, null, 'Worker muet : page sans la liste des membres'); D.worker = true;

titre('6. Évènements : chacun ce qu’il a le droit de voir');
const quand = h => new Date(clock.get() + h * 36e5).toISOString(), ev = (id, name, channel_id, o = {}) => ({ id, name, description: '', status: 1, entity_type: channel_id ? 2 : 3, channel_id: channel_id || null, entity_metadata: channel_id ? null : { location: 'Discord' }, creator_id: '1001', scheduled_start_time: quand(24), ...o });
D.events = [ev('70', 'Soirée film', '51'), ev('71', 'Convoi', '52'), ev('72', 'Raid du mardi', '53'), ev('73', 'Chasse à l’épice sur Dune', null), ev('74', 'Quiz', '57'), ev('75', 'Op du soir', null), ev('76', 'Chantier', '99')];
min(20); A('ari', 'eventSync');
const vus = x => A(x, 'eventList').events.map(e => e.id).sort().join(' '), parId = x => Object.fromEntries(A(x, 'eventList').events.map(e => [e.id, e]));
eq(Object.entries(parId('ari')).map(([k, e]) => k + ' ' + e.game).sort(), ['D70 guilde', 'D71 foxhole', 'D72 wow', 'D73 dune', 'D74 guilde', 'D75 foxhole', 'D76 foxhole'], 'jeu deviné : catégorie et nom du salon, titre, puis type');
eq({ ari: vus('ari'), vosk: vus('vosk'), kae: vus('kae'), 3001: vus(3001), 3002: vus(3002), 3003: vus(3003), 3005: vus(3005) },
  { ari: 'D70 D71 D72 D73 D74 D75 D76', vosk: 'D70 D71 D73 D74 D75 D76', kae: 'D70 D71 D73 D74 D75 D76', 3001: 'D70 D73 D75', 3002: 'D70 D71 D73 D75', 3003: 'D70 D72 D73 D74 D75', 3005: 'D70 D72 D73 D74 D75' }, 'salon privé caché à ceux qui ne le voient pas (rôle autorisé, rôle refusé, membre autorisé, membre refusé)');
entre(3006); eq(vus(3006), 'D70 D71 D72 D73 D74 D75 D76', 'administrateur du serveur : tout');
D.bot = false; min(30); A('ari', 'eventSync'); D.bot = true; min(70); D.salons.find(c => c.id === '53').permission_overwrites = []; A('ari', 'eventSync');
ok(vus(3001).includes('D72'), 'salon rendu public : visible à la lecture suivante');
eq(A(3004, 'eventGame', { id: 'D70', game: 'minecraft' }).game, 'minecraft', 'jeu changé à la main par un admin du site'); min(20); A('ari', 'eventSync'); eq(parId('vosk').D70.game, 'minecraft', 'et gardé quand Discord est relu');
eq([A('kae', 'eventGame', { id: 'D70', game: 'wow' }), A(3004, 'eventGame', { id: 'D70', game: 'pong' })], ['forbidden', 'invalid_text'], 'autre compte, jeu inconnu : refusés');
A(3004, 'eventGame', { id: 'D70', game: '' }); A('ari', 'eventSync'); eq(parId('vosk').D70.game, 'guilde', 'remis en automatique');
const neuf = (x, o = {}) => A(x, 'eventSave', { title: 'Sortie', desc: '', kind: 'op', start: clock.get() + 36e5, end: 0, place: '', link: '', ...o });
eq([A('vosk', 'eventList').can, A(3003, 'eventList').can, A(3004, 'eventList').can.length, A(3001, 'eventList').can], [['foxhole'], ['wow'], 12, []], 'jeux où chacun peut ajouter un évènement');
const E1 = neuf('vosk'), E2 = neuf(3003, { game: 'wow' }), E3 = neuf(3004, { game: 'guilde' });
eq([E1.game, E1.edit, E2.game, E3.game], ['foxhole', true, 'wow', 'guilde'], 'ajoutés : ancien site sans jeu, donc Foxhole');
eq([neuf('vosk', { game: 'wow' }), neuf('vosk', { game: 'guilde' }), neuf(3001), neuf(3002, { game: 'wow' })], Array(4).fill('forbidden'), 'jeu que l’on n’a pas, toute la guilde sans être admin du site : refusés');
eq([E1, E2, E3].map(e => ['vosk', 'kae', 3003, 3001].map(x => (parId(x)[e.id] ? (parId(x)[e.id].edit ? 'modifie' : 'voit') : '-')).join(' ')), ['modifie modifie - -', '- - modifie -', 'voit voit voit voit'], 'un évènement du site : ceux qui ont le jeu, modifié par son auteur ou un admin du jeu');
eq([A(3003, 'eventDelete', { id: E1.id }), A('kae', 'eventSave', { id: E1.id, title: 'Sortie 2', kind: 'op', start: E1.start, game: 'wow' }), A('kae', 'eventSave', { id: E1.id, title: 'Sortie 2', kind: 'op', start: E1.start }).game, A('kae', 'eventDelete', { id: E1.id })], ['forbidden', 'forbidden', 'foxhole', true], 'modifier et supprimer : admin du jeu, sans le donner à un jeu qu’il n’a pas');

titre('7. Mot du jour, adresse du site, propriétés');
const J = A(3003, 'motJour');
eq([Object.keys(J.w), Object.keys(J.mine), Object.keys(A('vosk', 'motJour').w)], [['normal'], ['normal'], ['foxhole', 'normal']], 'mode Foxhole : seulement ceux qui ont Foxhole');
for (const x of [3003, 'vosk']) A(x, 'motFin', { mode: 'normal', day: J.day, lg: 'fr', g: ['abri', 'tente'].slice(0, 1), ok: true });
eq([A('vosk', 'motVoir', { mode: 'normal', day: J.day }).d.map(x => x[0]), A(3003, 'motFin', { mode: 'foxhole', day: J.day, lg: 'fr', g: ['abri'], ok: true })], [['Nom 3003', 'Vosk'], 'forbidden'], 'classement Normal : tout le serveur ; Foxhole refusé sans accès');
delete D.membres[3003]; min(2); relu(3003); eq(A('vosk', 'motVoir', { mode: 'normal', day: J.day }).d.map(x => x[0]), ['Vosk'], 'parti du serveur : plus classé');
entre(3001); eq([D.uri, config('site')], ['https://aristant.github.io/krgg-msup/', undefined], 'connexion depuis l’adresse d’aujourd’hui');
entre(3001, { uri: 'https://pirate.example/' }); eq(D.uri, 'https://aristant.github.io/krgg-msup/', 'adresse inconnue : jamais envoyée à Discord');
entre(3001, { uri: 'https://home.krgg.wiki/' }); eq([D.uri, config('site')], ['https://home.krgg.wiki/', 'https://home.krgg.wiki/'], 'première connexion depuis la nouvelle adresse : elle devient celle des liens Discord');
for (let i = 0; i < 4700; i++) G.S.props.set('s_' + sess(9000).slice(0, 58) + String(i).padStart(6, '0'), JSON.stringify({ e: 'd:7' + i, x: clock.get() + (i + 1) * 6e4 }));
const taille = () => [...G.S.props].reduce((n, [k, v]) => n + k.length + v.length, 0), t0 = taille();
eq(typeof entre(3001), 'object', 'propriétés presque pleines : la connexion passe');
ok(t0 > 430000 && taille() <= 381000 && A('ari', 'me').site === true, `sessions les plus anciennes fermées (${Math.round(t0 / 1000)} Ko, puis ${Math.round(taille() / 1000)} Ko), les autres intactes`);

titre('8. Type, état et phrase de chaque jeu ; états créés par les admins du site');
D.membres[3001] = [ELITE]; D.membres[3003] = [WOFFI, WOW]; min(2); entre(3001); entre(3003); entre(3004);
const pub = (x, g) => A(x, 'me').jeux[g], acc = (x, g) => A(x, 'me').games[g], site = () => A(3004, 'siteAdmin'), leJeu = g => site().games.find(x => x.id === g);
const regle = (g, o) => { const x = leJeu(g); return A(3004, 'siteSave', { game: g, k: x.k, e: x.e, d: x.d, r: x.r.map(y => y.id), a: x.a.map(y => y.id), p: x.p, ...o }); };
eq(site().etats, [{ id: 'on', n: null, c: 'violet', a: 'on' }, { id: 'soon', n: null, c: 'gris', a: 'ferme' }, { id: 'pause', n: null, c: 'jaune', a: 'pause' }, { id: 'off', n: null, c: 'rouge', a: 'ferme' }, { id: 'hid', n: null, c: 'gris', a: 'cache' }], 'cinq états de départ');
eq(Object.fromEntries(TOUS.map(g => [g, pub(3001, g).k[0] + ' ' + pub(3001, g).e])), { foxhole: 'g on', minecraft: 's on', wow: 'g on', elite: 'g on', dune: 'g on', eco: 's on', arma: 'g soon', sc: 'g soon', gw: 'g soon', dofus: 'g soon', pz: 's soon' }, 'au départ : guilde ou serveur, ouvert ou bientôt');
eq(pub(3001, 'sc'), { k: 'guilde', d: null, e: 'soon', n: null, c: 'gris', a: 'ferme', o: 1 }, 'ce que l’accueil reçoit pour un jeu');
D.roles.push(['9010', 'Dofus', '0'], ['9011', 'Guild Wars', '0']); min(2);
eq([leJeu('dofus').r.map(x => x.n), leJeu('gw').r.map(x => x.n), leJeu('pz').r], [['Dofus'], ['Guild Wars'], []], 'rôle créé à l’instant sur Discord : là dès l’ouverture de l’admin, et retrouvé tout seul par son nom');
D.bot = false; min(2); eq([site().roles.length, leJeu('dofus').r.length], [15, 1], 'Discord muet : la liste des rôles déjà lue reste'); D.bot = true;
eq(['kae', 'vosk', 3001, 3003].map(x => A(x, 'siteEtat', { n: 'Test', c: 'bleu', a: 'on' })), Array(4).fill('forbidden'), 'états : admins du site seulement');
eq([{ n: '', c: 'bleu', a: 'on' }, { n: 'x'.repeat(21), c: 'bleu', a: 'on' }, { n: 'Test', c: 'vert', a: 'on' }, { n: 'Test', c: 'bleu', a: 'tous' }, { n: null, c: 'bleu', a: 'on' }].map(o => A(3004, 'siteEtat', o)), Array(5).fill('invalid_text'), 'état sans nom, nom trop long, couleur ou accès inconnus : refusés');
eq([A(3004, 'siteEtat', { id: 'zzz', n: 'Test', c: 'bleu', a: 'on' }), A(3004, 'siteEtat', { id: 'zzz', del: 1 }), A(3004, 'siteEtat', { del: 1 })], Array(3).fill('not_found'), 'état qui n’existe pas : rien à changer ni à supprimer');
q = A(3004, 'siteEtat', { n: 'Recrutement', c: 'bleu', a: 'on' });
const RE = q.etat; eq([q.etats.length, q.etats[5]], [6, { id: RE, n: 'Recrutement', c: 'bleu', a: 'on' }], 'état créé : nom, couleur et qui entre');
eq(A(3001, 'roleAsk', { game: 'dofus' }).games.dofus, 'soon', 'page « Bientôt » : pas de demande de rôle');
regle('dofus', { k: 'serveur', e: RE, d: 'Serveur Imagiro' });
eq([pub(3001, 'dofus'), acc(3001, 'dofus')], [{ k: 'serveur', d: 'Serveur Imagiro', e: RE, n: 'Recrutement', c: 'bleu', a: 'on', o: 5 }, 'no'], 'jeu réglé : type, état créé et phrase, visibles tout de suite ; le rôle peut être demandé');
eq(A(3001, 'roleAsk', { game: 'dofus' }).games.dofus, 'asked', 'rôle demandé');
A(3004, 'siteEtat', { id: RE, n: 'Complet', c: 'rose', a: 'pause' });
eq([pub(3001, 'dofus').n, pub(3001, 'dofus').c, acc(3001, 'dofus'), A(3004, 'guilde').ask.dofus], ['Complet', 'rose', 'asked', 1], 'état changé : tous ses jeux suivent ; une demande déjà envoyée reste à traiter');
eq([A(3005, 'me').games.dofus, A(3005, 'roleAsk', { game: 'dofus' }).games.dofus], ['soon', 'soon'], 'accès « personne ne peut le demander » : pas de nouvelle demande');
D.membres[3001] = [ELITE, '9010']; min(2); eq([relu(3001).games.dofus, typeof A(3001, 'jeu', { game: 'dofus' }), A(3004, 'guilde').ask.dofus], ['member', 'object', 0], 'et ceux qui ont le rôle entrent');
eq(A(3004, 'siteEtat', { id: RE, del: 1 }), 'state_used', 'état utilisé par un jeu : pas supprimé');
regle('dofus', { e: 'hid', d: null });
eq([pub(3001, 'dofus').a, pub(3001, 'dofus').d, acc(3001, 'dofus'), A(3001, 'jeu', { game: 'dofus' }), acc(3004, 'dofus'), A(3004, 'jeu', { game: 'dofus' }).members.l.map(x => x[0])], ['cache', null, 'soon', 'forbidden', 'admin', ['Nom 3001']], 'jeu masqué : fermé aux joueurs, ses admins le voient avec ses membres ; phrase de départ remise');
eq([A(3004, 'siteEtat', { id: RE, del: 1 }).etats.length, A(3004, 'siteEtat', { id: RE, del: 1 })], [5, 'not_found'], 'plus utilisé : supprimé');
q = A(3004, 'siteEtat', { id: 'soon', n: null, c: 'orange', a: 'ferme' }); eq([q.etats[1], pub(3001, 'sc').c], [{ id: 'soon', n: null, c: 'orange', a: 'ferme' }, 'orange'], 'état de départ : couleur changée, son nom reste traduit');
eq(A(3004, 'siteEtat', { id: 'soon', n: 'En 2027', c: 'gris', a: 'ferme' }).etats[1].n, 'En 2027', 'ou renommé');
eq([regle('sc', { k: 'autre' }), regle('sc', { e: 'zzz' }), regle('sc', { d: 'x'.repeat(41) })], Array(3).fill('invalid_text'), 'type ou état inconnus, phrase trop longue : refusés');
eq([regle('foxhole', { e: 'soon' }), regle('foxhole', { e: 'hid' }), A(3004, 'siteEtat', { id: 'on', n: null, c: 'violet', a: 'ferme' })], ['invalid_text', 'invalid_text', 'state_fox'], 'Foxhole : seulement un état qui laisse entrer le régiment, et cet état ne peut pas se fermer');
regle('foxhole', { e: 'pause', d: 'Régiment KRGG' });
eq([pub('vosk', 'foxhole').e, pub('vosk', 'foxhole').d, acc('vosk', 'foxhole'), typeof A('vosk', 'list'), acc('rec', 'foxhole'), acc(3003, 'foxhole')], ['pause', 'Régiment KRGG', 'member', 'object', 'wait', 'soon'], 'Foxhole en pause : le régiment entre, les grades sont encore validés, personne d’autre ne demande');
eq([leJeu('foxhole').r.length > 3, leJeu('foxhole').fixe, JSON.parse(config('jeux')).foxhole], [true, 1, { k: 'guilde', e: 'pause', s: 1, d: 'Régiment KRGG' }], 'ses grades restent fixes');
regle('foxhole', { e: 'on', d: null });
// ancienne version du site : seulement s (page ouverte ou non), sans e
const vieux = (g, s) => { const x = leJeu(g); return A(3004, 'siteSave', { game: g, s, r: x.r.map(y => y.id), a: [], p: [] }).games.find(y => y.id === g).e; };
regle('eco', { e: 'pause' });
eq([vieux('eco', 1), vieux('eco', 0), vieux('eco', 0), vieux('eco', 1)], ['pause', 'soon', 'soon', 'on'], 'ancien site : page ouverte ou fermée seulement, l’état choisi est gardé tant qu’elle ne change pas');
for (let i = site().etats.length; i < 20; i++) { clock.add(1000); A(3004, 'siteEtat', { n: 'État ' + i, c: 'blanc', a: 'ferme' }); }
eq([site().etats.length, new Set(site().etats.map(x => x.id)).size, A(3004, 'siteEtat', { n: 'De trop', c: 'blanc', a: 'ferme' })], [20, 20, 'state_max'], 'vingt états au plus');
feuille('Config').rows.find(x => x[0] === 'etats')[1] = 'abîmé'; G.S.cache.clear();
eq([site().etats.length, acc(3001, 'elite'), pub(3001, 'dofus').e], [5, 'member', 'hid'], 'liste des états illisible dans le Sheet : celle de départ, le site marche toujours');
{
  const s = JSON.stringify([A('ari', 'siteAdmin'), A('ari', 'users'), A(3001, 'guilde'), A(3002, 'jeu', { game: 'minecraft' }), A('ari', 'eventList'), A(3001, 'me')]);
  const vu = [...s.matchAll(/.{60}(d:\d{3,}|"(1001|1002|3001|3002)").{20}/g)].map(m => m[0]);
  ok(!vu.length && !s.includes(OWNER.slice(2)), 'aucun identifiant Discord de membre dans les réponses' + (vu.length ? ' : ' + vu.slice(0, 3).join(' | ') : ''));
}
console.log(`\n${OKS + BAD} vérifications, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
