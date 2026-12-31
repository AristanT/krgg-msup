/* KRGG HOME - API (Google Apps Script)
   A coller dans le Sheet : Extensions > Apps Script > Code.gs (remplacer tout le contenu).
   Connexion par Discord : propriete du script DISCORD_CLIENT_SECRET (et DISCORD_BOT_TOKEN, facultatif : noms et couleurs des roles,
   evenements du serveur), jamais dans le repo.
   Commandes Discord /stock et /tech : partie « Bot Discord » plus bas (relais Cloudflare outils/discord-relay.js, cle DISCORD_RELAY_KEY).
   Stockpiles, todolists et commandes Facilities : sur Cloudflare (Worker krgg-api), partie « Logistique (Cloudflare) » plus bas (cle LOGI_KEY). */

/* ---------- Discord : application « KRGG HOME ». Connexion avec identify + guilds.members.read, ouverte a tout le serveur KRGG depuis le
   30 decembre 2026 (acces a chaque jeu : partie « Jeux de la guilde ») : la fiche de membre du serveur
   (nom, photo, roles, arrivee) est lue avec le jeton de la personne, car Discord bloque le bot quand il appelle depuis Apps Script (code 40333).
   Le bot, facultatif, sert aux noms et couleurs des roles et aux evenements du serveur (page Evenements). S'il est bloque, il passe par
   le relais facultatif DISCORD_RELAY (Cloudflare Worker, outils/discord-relay.js). ---------- */
const DC_CLIENT_ID = '1580670637133795526';
const DC_GUILD = '815567975603109909';                      // serveur Discord KRGG
const DC_OWNER = '882630896421863524';                      // proprietaire de l'appli : toujours admin
// autres proprietaires, memes droits (AristanT_) : empreinte SHA-256 de leur cle « d:<identifiant Discord> », pour ne pas ecrire l'identifiant
// dans ce depot public ; en ajouter un : une empreinte de plus dans la liste
const DC_OWNERS_SHA = ['cf17ad6c4657d8fa2376b30a9517de7324bae69ea2db280762f8675a6f090563'];
const DC_GM = '1447590671874658365';                        // role Discord Foxhole GM : etiquette GAME MASTER a cote du nom, page Admin
// adresses du site acceptees a la connexion (les memes que dans le portail Discord > OAuth2 > Redirects) ; la premiere connexion depuis une autre
// adresse que la premiere devient l'adresse du site (site_ : liens et images des messages Discord), rien a recoller ici
const DC_REDIRECTS = ['https://aristant.github.io/krgg-msup/', 'https://home.krgg.wiki/'];
const DC_API = 'https://discord.com/api/v10';
// grades Foxhole, du plus haut au plus bas : il en faut un pour entrer sur la partie Foxhole (nom de secours si Discord ne repond pas)
const DC_RANKS = [
  ['1447590671874658365', 'Foxhole GM ⁂'], ['816614320217260072', 'Officer FOX ✬'], ['880522838237384744', 'Adjudant-chef ≣'],
  ['880533926651789362', 'Adjudant ∷'], ['880533926538510366', 'Sergent-chef ≡'], ['815568617718415412', 'Sergent ⊟'],
  ['880533927314456607', 'Caporal-chef ◉'], ['880541370920620112', 'Caporal ◎'], ['844969020418687017', '1er classe ⊙']
];
// admins de Foxhole d'office : admin, modo, Foxhole GM, Officer FOX
const DC_ADMINS = ['1063679626884436050', '1447590668083003493', '1447590671874658365', '816614320217260072'];
// admins de tout le site (page Admin du site, tous les jeux, comptes bloques) : admin et modo, avec les proprietaires
const DC_SITE = ['1063679626884436050', '1447590668083003493'];
const DC_NAMES = { '1063679626884436050': 'Admin', '1447590668083003493': 'Modo' }; // noms de secours (le reste : DC_RANKS)
const DC_SYNC = 30 * 6e4;                                   // profil Discord relu au plus toutes les 30 min (action me, appelee en arriere-plan par le site)
const DC_SYNC_MAX = 2 * 36e5;                               // autres actions : profil relu seulement s'il date de plus de 2 h (le site n'attend pas Discord)
const DC_SYNC_NOW = 6e4;                                    // bouton « J'ai recu le role » (me avec now) : profil relu s'il date de plus d'une minute
const SESSION_DAYS = 30;
const SESSION_MAX = 6;                                      // sessions gardees par compte (appareils connectes) : a la connexion suivante, les plus anciennes sont fermees
const PROPS_MAX = 430000, PROPS_KEEP = 380000;              // taille des proprietes du script (Google : 500 Ko) : au-dela, les sessions les plus anciennes sont fermees a la connexion suivante
const SID_RE = /^[0-9a-f]{64}$/;                            // session : 64 chiffres hexadecimaux (login_) ; autre chose : refusee sans rien lire
const SEC_V = 1;                                            // 1 : corrections de l'audit du 19 decembre 2026 (sessions, identifiant du compte dans me) ; rendu par doGet
const MSUP_V = 2;                                           // message Discord des MSUP, 1 : volet « Stock suffisant » et mise a jour juste apres une saisie du site (19 decembre 2026) ; 2 : noms de la carte places sans se chevaucher (22 decembre 2026) ; rendu par doGet, et changer ce nombre fait redessiner toutes les cartes
const API_V = 2;                                            // 2 : cache, boot, list avec version, move groupe
const ADM_V = 1;                                            // page Admin, 1 : plusieurs proprietaires et etiquette GAME MASTER (28 decembre 2026) ; rendu par doGet
const GUILDE_V = 2;                                         // site de toute la guilde, 1 : acces par jeu, demandes de role, admin du site (30 decembre 2026) ; 2 : guilde ou serveur, etat (cree par les admins) et phrase de chaque jeu, Guild Wars 3, Dofus et Project Zomboid (31 decembre 2026) ; rendu par doGet (gui)
const MOT_V = 2;                                            // mot du jour, 1 : mots et classement dans le Sheet (22 decembre 2026) ; 2 : classement de la veille pour l'annonce Discord (motVeille) ; rendu par doGet
/* Cache (CacheService) : session, Utilisateurs, Config, demandes de role, liste des structures, releves tech, tiers de l'arbre tech, evenements,
   mot du jour ; a part, sans passer par le Sheet : roles, salons, membres et annonces du serveur Discord (dc_...).
   Toute ecriture vide la partie du cache qu'elle touche. Modification faite a la main dans le Sheet : cache vide tout seul (onEdit). */
const CACHE_TTL = 600;                                      // 10 min
const CACHE_PART = 30000;                                   // caracteres par morceau (CacheService : 100 Ko par cle)
const CACHE_MAX = 40;                                       // morceaux au plus par donnee
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
const LINKS = ['townhall', 'relic', 'safehouse']; // batiments de la carte de guerre suivis par les membres
const MAKE = ['tunnel', 'bunker', 'encampment']; // structures qu'un membre pose a la main sur la carte
// statut sur Foxhole (colonne role) ; refused (demande refusee) et left (a quitte le serveur) comptent comme pending ; blocked : ferme sur tout le site
const ROLES = ['admin', 'member', 'pending', 'blocked'];
const HEAD = {
  Structures: ['id', 'type', 'nom', 'note', 'region', 'x', 'y', 'msup', 'conso', 'maj_le', 'maj_par', 'cree_le', 'cree_par', 'portee', 'cle_api'],
  Utilisateurs: ['compte', 'pseudo', 'role', 'cree_le', 'vu_le', 'discord', 'photo', 'grade', 'roles', 'arrive_le', 'compte_discord_le', 'discord_lu_le'],
  Historique: ['date', 'email', 'pseudo', 'structure_id', 'structure', 'action', 'msup_estime_avant', 'msup', 'conso', 'ajout_estime', 'guerre'],
  Config: ['cle', 'valeur'],
  Points: ['id', 'type', 'nom', 'note', 'region', 'x', 'y', 'couleur', 'cle_api', 'reserve', 'cree_le', 'cree_par'],
  Tech: ['id', 'date', 'compte', 'pseudo', 'arbre', 'tier', 'pct', 'px_avances', 'px_carre', 'guerre'],
  TechTiers: ['guerre', 'arbre', 'tier', 'techs', 'compte', 'pseudo', 'date', 'proto'],
  Evenements: ['id', 'source', 'titre', 'description', 'type', 'debut', 'fin', 'lieu', 'salon', 'statut', 'interesses', 'image', 'lien', 'repetition',
    'cree_le', 'cree_par', 'createur', 'maj_le', 'maj_par', 'jeu', 'vue'],
  Demandes: ['date', 'compte', 'pseudo', 'jeu', 'etat', 'traite_le', 'traite_par'],
  Mots: ['jour', 'Foxhole FR', 'Foxhole EN', 'Foxhole 中文', 'Foxhole pinyin', 'Normal FR', 'Normal EN', 'Normal 中文', 'Normal pinyin'],
  MotsScores: ['date', 'compte', 'pseudo', 'mode', 'jour', 'langue', 'essais', 'points', 'mots']
};

/* ---------- Installation : lancer une fois depuis l'éditeur ---------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  propSet_('SHEET_ID', ss.getId());
  Object.keys(HEAD).forEach(function (n) {
    const sh = ss.getSheetByName(n) || ss.insertSheet(n);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEAD[n]);
      sh.setFrozenRows(1);
    } else {
      sh.getRange(1, 1, 1, HEAD[n].length).setValues([HEAD[n]]);
    }
    sh.getRange(1, 1, 1, HEAD[n].length).setFontWeight('bold');
  });
  ss.getSheets().forEach(function (sh) {
    if (!HEAD[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  const owner = owner_();
  if (!getUser_(owner)) sheet_('Utilisateurs').appendRow([owner, 'Admin', 'admin', new Date(), '']);
  if (getConfig_('guerre') === null) {
    setConfig_('guerre', 0);
    setConfig_('guerre_active', false);
    setConfig_('guerre_debut', '');
  }
  viderCache();
  Logger.log('OK - onglets prets, proprietaire (Discord) : ' + DC_OWNER);
}

/* ---------- Points d'entree ---------- */
function doGet(e) {
  // logi : version de la partie logistique (LOGI_V), sec : niveau des corrections de securite (SEC_V), msup : version du message Discord des MSUP
  // (MSUP_V), mot : version du mot du jour (MOT_V), adm : version de la page Admin (ADM_V), gui : version du site de la guilde (GUILDE_V), pour
  // verifier d'un simple GET que la version publiee est la bonne
  const out = { ok: true, data: 'KRGG HOME API', logi: { v: LOGI_V }, sec: SEC_V, msup: MSUP_V, mot: MOT_V, adm: ADM_V, gui: GUILDE_V };
  if (e && e.parameter && e.parameter.mots) out.mots = motsRemplir_().length; // ?mots=1 : onglet Mots rempli s'il est vide, et son nombre de lignes
  return json_(out);
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    out = { ok: true, data: route_(req) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  try { flushDirty_(); } catch (err) { console.warn('Cache : ' + err); }
  if (out.ok && TOUCHED_.L) discordQuick_(); // structure modifiee : salon Discord des MSUP a jour tout de suite (19 decembre 2026)
  return json_(out);
}

// modification faite a la main dans le Sheet principal : le site la voit tout de suite
function onEdit() {
  try { viderCache(); } catch (err) { /* le cache expire tout seul apres CACHE_TTL */ }
}

// tout le cache vide (peut aussi etre lance a la main depuis l'editeur)
function viderCache() {
  const all = [];
  ['U', 'C', 'DM', 'L', 'TK', 'TT', 'EV', 'ES', 'MT', 'MO'].forEach(function (k) { cacheKeys_(k).forEach(function (x) { all.push(x); }); });
  cache_().removeAll(all);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  const a = req.action;
  if (a === 'login') return login_(req);
  if (a === 'bot') return bot_(req); // commandes Discord /stock et /tech : appelees par le relais Cloudflare (cle DISCORD_RELAY_KEY), sans session
  if (a === 'logiWho') return logiWho_(req); // Worker de la logistique (Cloudflare krgg-api) : session d'un membre, cle LOGI_KEY
  if (a === 'motVeille') return motVeille_(req); // annonce Discord du mot du jour (meme Worker, meme cle, sans session)
  prefetch_(req.session, a);
  // me : appele par le site en arriere-plan (demarrage puis toutes les 30 min) : profil Discord relu, « vu le » mis a jour ;
  // now : bouton « J'ai recu le role », profil relu tout de suite ;
  // id : identifiant opaque et stable du compte (meme que la vue admin), pour l'outil Intel (auteur d'un groupe)
  const u = auth_(req.session, a === 'me' ? (req.now ? DC_SYNC_NOW : DC_SYNC) : DC_SYNC_MAX);
  if (a === 'me') { touch_(u); const me = pub_(u); me.id = uid_(u.email); return me; }
  // boot : demarrage du site, utilisateur et liste (carte Foxhole) en un seul appel
  if (a === 'boot') return { user: pub_(u), list: fox_(u) ? list_(u, req) : null, api: API_V };
  if (a === 'logout') { dropSession_(req.session); return true; }
  // ouvert a tout compte du serveur Discord ; chaque fonction regarde les jeux du compte
  if (GUILDE_RE.test(String(a))) return guildeRoute_(u, a, req);
  if (String(a).indexOf('event') === 0) return event_(u, a, req); // evenements : Discord (bot) et site
  if (String(a).indexOf('mot') === 0) return mot_(u, a, req);     // mot du jour : mots, parties finies et classement
  // la suite : partie Foxhole, membres valides
  if (!fox_(u)) throw new Error('forbidden');
  if (LOGI_RE.test(String(a))) return logiForward_(req); // logistique : sur Cloudflare ; appel d'un ancien site garde par un navigateur, transmis
  if (a === 'list') return list_(u, req);
  if (a === 'update') return update_(u, req);
  if (a === 'link') return link_(u, req);
  if (a === 'history') return { now: Date.now(), war: war_(), rows: history_() };
  // structures posees a la main : chaque membre en pose et gere les siennes, un admin les gere toutes (own_)
  if (a === 'create') return create_(u, req);
  if (a === 'edit') return edit_(u, req);
  if (a === 'move') return move_(u, req);
  if (a === 'delete') return delete_(u, req);
  if (String(a).indexOf('tech') === 0) return tech_(u, a, req);   // scanner tech : releves partages et arbre de la guerre, tout membre enregistre
  if (a === 'botFocus') return botFocusGet_();                     // objets mis en avant : lus par tout membre (statistiques des stockpiles), modifies par les admins
  if (u.role !== 'admin') throw new Error('forbidden');
  switch (a) {
    case 'users': return users_(u);
    case 'setRole': return logiAfter_(setRole_(u, req));
    case 'pointCreate': return pointCreate_(u, req);
    case 'pointEdit': return pointEdit_(u, req);
    case 'pointDelete': return pointDelete_(u, req);
    case 'warStart': return logiAfter_(warStart_(req));
    case 'warEnd': return logiAfter_(warEnd_());
    case 'setFaction': return logiAfter_(setFaction_(req));
    case 'botFocusSave': return botFocusSave_(req);
  }
  throw new Error('unknown_action');
}

/* ---------- Connexion / sessions ---------- */
// le site renvoie le code donne par Discord : jeton de la personne -> compte Discord -> fiche de membre du serveur KRGG (elle suffit pour entrer) ;
// uri : adresse du site d'ou vient la personne (DC_REDIRECTS)
function login_(req) {
  const code = str_(req.code, 6, 200), uri = DC_REDIRECTS[Math.max(0, DC_REDIRECTS.indexOf(String(req.uri || '')))];
  const secret = dcSecret_();
  if (!secret) throw new Error('discord_props');
  const tk = dcFetch_('https://discord.com/api/oauth2/token', { method: 'post', basic: DC_CLIENT_ID + ':' + secret, form: { grant_type: 'authorization_code', code: code, redirect_uri: uri } });
  if (!tk.code || tk.code >= 500 || tk.code === 429) throw new Error('discord_down');
  if (tk.code !== 200 || !tk.json || !tk.json.access_token) throw new Error('auth');
  const rd = dcRead_(tk.json.access_token);
  const id = String(rd.me.id), own = isOwner_('d:' + id);
  let pr = rd.m ? dcProfile_(id, rd.me, rd.m) : null;
  if (!pr && !own) throw new Error('not_member');
  if (!pr) pr = dcBasic_(rd.me);
  dcTokSave_(id, tk.json);
  return locked_(function () {
    const key = 'd:' + id;
    dirty_('U'); // lecture a jour du Sheet (numeros de ligne), cache vide a la fin
    let u = getUser_(key);
    if (!u) {
      usersHead_();
      sheet_('Utilisateurs').appendRow([key, '', 'pending', new Date(), new Date()]);
      u = getUser_(key);
    }
    u = dcApply_(u, pr);
    if (u.role === 'blocked') throw new Error('blocked');
    purgeSessions_(key);
    const sid = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    const raw = JSON.stringify({ e: key, x: Date.now() + SESSION_DAYS * 864e5 });
    props_().setProperty('s_' + sid, raw);
    try { cache_().put('s_' + sid, raw, 21600); } catch (e) { /* relue dans les proprietes */ }
    if (uri !== DC_REDIRECTS[0] && getConfig_('site') !== uri) setConfig_('site', uri); // le site a change d'adresse
    return { session: sid, user: pub_(u) };
  });
}

// max : age au-dela duquel le profil Discord est relu (DC_SYNC pour me, DC_SYNC_MAX pour le reste)
function auth_(sid, max) {
  if (typeof sid !== 'string' || !SID_RE.test(sid)) throw new Error('auth'); // mal formee : aucune lecture du cache ni des proprietes
  const s = session_(sid);
  if (!s) throw new Error('auth');
  if (s.x < Date.now()) { dropSession_(sid); throw new Error('auth'); }
  const u = getUser_(s.e);
  // anciennes sessions Google : fermees, il faut se reconnecter avec Discord
  if (!u || String(s.e).indexOf('d:') !== 0) { dropSession_(sid); throw new Error('auth'); }
  if (u.role === 'blocked') throw new Error('blocked');
  return dcFresh_(u, max || DC_SYNC_MAX);
}

// session : dans le cache (6 h), sinon dans les proprietes du script
function session_(sid) {
  const k = 's_' + sid;
  let raw = cacheGet1_(k);
  if (!raw) {
    raw = props_().getProperty(k);
    if (raw) { try { cache_().put(k, raw, 21600); } catch (e) { /* relue la prochaine fois */ } }
  }
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function dropSession_(sid) {
  props_().deleteProperty('s_' + sid);
  try { cache_().remove('s_' + sid); } catch (e) { /* expire tout seul */ }
}

// a chaque connexion : sessions expirees effacees ; email : compte qui se connecte, ses sessions les plus anciennes sont fermees
// pour qu'il n'en garde pas plus de SESSION_MAX avec la nouvelle ; proprietes du script presque pleines (PROPS_MAX) : les sessions les plus
// anciennes de tout le monde sont fermees jusqu'a PROPS_KEEP (se reconnecter prend un clic)
function purgeSessions_(email) {
  const p = props_();
  const all = p.getProperties();
  const now = Date.now(), gone = [], mine = [], rest = [];
  let size = 0;
  const drop = function (k) { p.deleteProperty(k); gone.push(k); size -= k.length + String(all[k]).length; };
  Object.keys(all).forEach(function (k) {
    size += k.length + String(all[k]).length;
    if (k.indexOf('s_') !== 0) return;
    let s = null;
    try { s = JSON.parse(all[k]); } catch (e) { s = null; }
    if (!s || s.x < now) { drop(k); return; }
    (email && s.e === email ? mine : rest).push([k, Number(s.x) || 0]);
  });
  mine.sort(function (a, b) { return b[1] - a[1]; }).slice(SESSION_MAX - 1).forEach(function (m) { drop(m[0]); });
  if (size > PROPS_MAX) rest.sort(function (a, b) { return a[1] - b[1]; }).some(function (m) { drop(m[0]); return size <= PROPS_KEEP; });
  if (gone.length) { try { cache_().removeAll(gone); } catch (e) { /* expire tout seul */ } }
}

function killSessions_(email) {
  const p = props_();
  const all = p.getProperties(), gone = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('s_') !== 0) return;
    let kill = true;
    try { kill = JSON.parse(all[k]).e === email; } catch (e) { kill = true; }
    if (kill) { p.deleteProperty(k); gone.push(k); }
  });
  if (gone.length) { try { cache_().removeAll(gone); } catch (e) { /* expire tout seul */ } }
}

// « vu le » : au plus toutes les 10 min, seulement si la ligne est toujours celle de la personne (lignes supprimees a la main)
function touch_(u) {
  if (Date.now() - u.lastSeen <= 6e5) return;
  const sh = sheet_('Utilisateurs');
  if (String(sh.getRange(u.row, 1).getValue()).toLowerCase() !== u.email) return;
  sh.getRange(u.row, 5).setValue(new Date());
}

/* ---------- Utilisateurs ---------- */
// onglet Utilisateurs : en cache ; une ecriture appelle dirty_('U') avant de lire, pour avoir les bons numeros de ligne
let USERS_ = null;
function usersRows_() {
  if (TOUCHED_.U) return rows_('Utilisateurs'); // modifie pendant cet appel : toujours relu
  if (USERS_ === null) USERS_ = cached_('U', function () { return rows_('Utilisateurs'); });
  return USERS_;
}

function getUser_(email) {
  email = String(email || '').toLowerCase();
  const r = usersRows_();
  for (let i = 0; i < r.length; i++) if (String(r[i][0]).toLowerCase() === email) return userObj_(r[i], i + 2);
  return null;
}

// email : cle du compte, d:<identifiant Discord> (anciens comptes Google : adresse e-mail, a supprimer a la main)
function userObj_(r, row) {
  const email = String(r[0]).toLowerCase();
  let roles = [];
  try { roles = JSON.parse(String(r[8] || '[]')); } catch (e) { roles = []; }
  if (!Array.isArray(roles)) roles = [];
  // role : statut sur Foxhole ; proprietaire toujours admin ; bloque (tout le site) ; admin d'office par un role Discord (admin, modo, GM, officier) ;
  // sinon le role choisi dans Admin (admin a la main, membre, en attente) ; refused : demande refusee, left : a quitte le serveur
  const stored = ROLES.indexOf(r[2]) >= 0 ? r[2] : 'pending';
  const role = email && isOwner_(email) ? 'admin' : stored === 'blocked' ? 'blocked' : dcAdmin_(roles.map(String)) ? 'admin' : stored;
  return {
    row: row, email: email, pseudo: String(r[1] || ''), role: role, createdAt: ms_(r[3]), lastSeen: ms_(r[4]),
    username: String(r[5] || ''), avatar: String(r[6] || ''), roles: roles.map(String),
    joined: ms_(r[9]), dcreated: ms_(r[10]), sync: ms_(r[11]), refused: r[2] === 'refused', left: r[2] === 'left'
  };
}

// compte tel que le site le recoit ; site : admin de tout le site, games : acces a chaque jeu (games_), jeux : ce que l'accueil affiche de chacun (jeuxPub_)
function pub_(u) {
  return { pseudo: u.pseudo, role: u.role, avatar: u.avatar, rank: dcRank_(u.roles), createdAt: u.createdAt, lastSeen: u.lastSeen, site: isSite_(u), games: games_(u), jeux: jeuxPub_() };
}

// comptes de la page Admin de Foxhole : membres, admins, et ceux qui ont un grade (en attente ou refuses) ; comptes bloques : admins du site seulement
function users_(u) {
  const site = isSite_(u);
  return rows_('Utilisateurs').map(function (r, i) { return userObj_(r, i + 2); })
    .filter(function (x) { return x.email && (x.role === 'blocked' ? site : x.role !== 'pending' || (!x.left && dcAllowed_(x.roles))); })
    .map(function (x) { return adminUser_(x, u); });
}

/* Vue admin d'un utilisateur : jamais d'adresse e-mail ni d'identifiant Discord, un identifiant opaque a la place.
   Fiche de demande : photo, nom sur le serveur, nom Discord, grade, roles, arrivee sur le serveur, age du compte Discord. */
function adminUser_(t, me) {
  const R = dcRoles_();
  const roles = t.roles.map(function (id) {
    const g = R[id], k = DC_RANKS.filter(function (x) { return x[0] === id; })[0];
    return g ? { n: g.n, c: g.c, p: g.p } : k ? { n: k[1], c: '', p: 50 - DC_RANKS.indexOf(k) } : DC_NAMES[id] ? { n: DC_NAMES[id], c: '', p: 60 } : null;
  }).filter(Boolean).sort(function (a, b) { return b.p - a.p; }).map(function (x) { return { n: x.n, c: x.c }; });
  return {
    id: uid_(t.email), pseudo: t.pseudo, role: t.role, createdAt: t.createdAt, lastSeen: t.lastSeen, self: t.email === me.email,
    owner: isOwner_(t.email), gm: t.roles.indexOf(DC_GM) >= 0, // etiquettes a cote du nom : Proprietaire, GAME MASTER
    discord: t.email.indexOf('d:') === 0, username: t.username, avatar: t.avatar, rank: dcRank_(t.roles), roles: roles,
    joined: t.joined, dcreated: t.dcreated, auto: dcAdmin_(t.roles), refused: t.refused, site: isSite_(t)
  };
}

function owner_() {
  return 'd:' + DC_OWNER;
}

// proprietaire : DC_OWNER ou un compte de DC_OWNERS_SHA ; empreinte calculee une fois par compte et par appel
const OWN_ = {};
function isOwner_(email) {
  if (OWN_[email] === undefined) OWN_[email] = email === owner_() || DC_OWNERS_SHA.indexOf(sha_(email)) >= 0;
  return OWN_[email];
}

// en-tete de l'onglet Utilisateurs complete apres une mise a jour (colonnes Discord)
function usersHead_() {
  const sh = sheet_('Utilisateurs');
  if (sh.getLastColumn() < HEAD.Utilisateurs.length || String(sh.getRange(1, 1).getValue()) !== HEAD.Utilisateurs[0]) {
    sh.getRange(1, 1, 1, HEAD.Utilisateurs.length).setValues([HEAD.Utilisateurs]).setFontWeight('bold');
  }
}

/* ---------- Discord : appels a l'API, fiche de membre, jetons ---------- */
function dcFetch_(url, o) {
  const h = { 'User-Agent': 'DiscordBot (https://aristant.github.io/krgg-msup, 1.0)' };
  if (o.bot) h.Authorization = 'Bot ' + dcBot_();
  if (o.bearer) h.Authorization = 'Bearer ' + o.bearer;
  if (o.basic) h.Authorization = 'Basic ' + Utilities.base64Encode(o.basic);
  const opt = { method: o.method || 'get', headers: h, muteHttpExceptions: true };
  if (o.form) {
    opt.contentType = 'application/x-www-form-urlencoded';
    opt.payload = Object.keys(o.form).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o.form[k]); }).join('&');
  }
  let r;
  try { r = UrlFetchApp.fetch(url, opt); } catch (e) { return { code: 0, json: null }; }
  let j = null;
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = null; }
  return { code: r.getResponseCode(), json: j, text: String(r.getContentText() || '').slice(0, 200) };
}

/* Test de la connexion Discord : editeur Apps Script > choisir discordTest dans la liste des fonctions > Executer,
   puis lire le journal d'execution (chaque ligne dit OK ou PROBLEME et quoi faire). */
function discordTest() {
  const all = props_().getProperties();
  const sec = String(all.DISCORD_CLIENT_SECRET || '').trim(), tok = String(all.DISCORD_BOT_TOKEN || '').trim();
  const say = function (ok, txt) { Logger.log((ok ? 'OK - ' : 'PROBLEME - ') + txt); return ok; };
  Logger.log('Proprietes du script (hors sessions et jetons) : ' + Object.keys(all).filter(function (k) { return k.indexOf('s_') !== 0 && k.indexOf('dt_') !== 0; }).sort().join(', '));
  if (!say(!!sec, 'DISCORD_CLIENT_SECRET ' + (sec ? 'present' : 'absent : ajoute-le avec ce nom exact (portail Discord > OAuth2 > Reset Secret)'))) return;
  // jeton du proprietaire de l'application : meme lecture de la fiche que pendant la connexion
  let c = dcFetch_('https://discord.com/api/oauth2/token', { method: 'post', basic: DC_CLIENT_ID + ':' + sec, form: { grant_type: 'client_credentials', scope: 'identify guilds.members.read' } });
  let full = true;
  if (c.code === 400) { full = false; c = dcFetch_('https://discord.com/api/oauth2/token', { method: 'post', basic: DC_CLIENT_ID + ':' + sec, form: { grant_type: 'client_credentials', scope: 'identify' } }); }
  if (!say(c.code === 200, 'Client Secret ' + (c.code === 200 ? 'accepte par Discord' : c.code === 401 ? 'refuse : refais Reset Secret (OAuth2) et recolle-le dans DISCORD_CLIENT_SECRET' : 'reponse ' + c.code + ' ' + c.text))) return;
  if (full) {
    let rd = null, err = '';
    try { rd = dcRead_(c.json.access_token); } catch (e) { err = e.message; }
    if (err) say(false, 'Lecture de ta fiche sur le serveur : ' + err + (err === 'discord_blocked' ? ' (Discord bloque les appels du script Google)' : ''));
    else if (say(!!rd.m, 'Ta fiche sur le serveur KRGG ' + (rd.m ? 'lue : ' + (rd.m.nick || rd.me.global_name || rd.me.username) + ', ' + (rd.m.roles || []).length + ' roles' : 'introuvable : le compte proprietaire de l\'application n\'est pas sur le serveur'))) {
      const rk = dcRank_((rd.m.roles || []).map(String));
      Logger.log('Grade affiche : ' + (rk ? rk.n : 'aucun (admin d\'office quand meme)'));
    }
  } else Logger.log('Info - lecture de la fiche non testable ici : essaie la connexion sur le site');
  const relay = String(all.DISCORD_RELAY || '').trim();
  if (relay) Logger.log('Info - relais Discord : ' + relay + (String(all.DISCORD_RELAY_KEY || '').trim() ? '' : ' (PROBLEME : DISCORD_RELAY_KEY absent)'));
  CacheService.getScriptCache().remove('dc_direct_ko');
  if (!tok && !relay) Logger.log('Info - pas de bot (facultatif) : noms des grades par defaut, sans couleur ; page Evenements sans les evenements Discord');
  else {
    const r = dcBotGet_('/guilds/' + DC_GUILD + '/roles');
    Logger.log((r.code === 200 ? 'OK - ' : 'Info - ') + 'Noms et couleurs des roles par le bot' + dcVia_(r) + ' : ' + (r.code === 200 ? r.json.length + ' roles' : 'indisponibles (' + dcWhy_(r) + '), noms par defaut utilises'));
    // evenements du serveur (onglet Evenements de Discord) : page Evenements du site
    const ev = dcBotGet_('/guilds/' + DC_GUILD + '/scheduled-events?with_user_count=true');
    if (ev.code === 200 && Array.isArray(ev.json)) say(true, 'Evenements Discord lus par le bot' + dcVia_(ev) + ' : ' + ev.json.length + ' a venir');
    else say(false, 'Evenements Discord : ' + dcWhy_(ev) + (dcBlocked_(ev) && !relay ? ' : installer le relais (DISCORD_RELAY, voir outils/discord-relay.js)' : ''));
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'evenementsSync'; })) {
      Logger.log('Info - evenements Discord relus a l\'ouverture de la page (toutes les 15 min au plus) : lancer evenementsSetup() pour les relire toutes les ' + EV_EVERY_MIN + ' min');
    }
  }
  CacheService.getScriptCache().remove('dc_roles2');
  Logger.log('Fin du test : si tout est OK, reconnecte-toi sur le site.');
}

const dcSecret_ = () => prop_('DISCORD_CLIENT_SECRET');
const dcBot_ = () => prop_('DISCORD_BOT_TOKEN');
const dcRelayUrl_ = () => prop_('DISCORD_RELAY').replace(/\/+$/, '');
const dcBotOn_ = () => !!(dcBot_() || dcRelayUrl_());
const dcBlocked_ = r => !!r && r.code === 403 && !!r.json && r.json.code === 40333;
const dcVia_ = r => (r && r.via === 'relay' ? ' (par le relais)' : '');
const dcRelayKo_ = r => !!r && r.via === 'relay' && !!r.json && r.json.message === 'relay_key';
const dcWhy_ = r => (dcBlocked_(r) ? 'Discord bloque le bot appele depuis le script Google (40333)' : dcRelayKo_(r) ? 'cle du relais refusee (DISCORD_RELAY_KEY differente de RELAY_KEY du Worker)'
  : !r || !r.code ? 'Discord ne repond pas' : 'reponse ' + r.code + (r.text ? ' ' + r.text : ''));

/* Lecture par le bot (GET, chemin de l'API Discord) : appel direct, sinon par le relais quand Discord bloque le script Google (40333).
   Relais facultatif : Cloudflare Worker (outils/discord-relay.js) qui garde le token du bot ; proprietes DISCORD_RELAY (adresse du Worker)
   et DISCORD_RELAY_KEY (cle partagee avec le Worker). Appel direct bloque : relais seul pendant 6 h. */
function dcBotGet_(path) {
  const relay = dcRelayUrl_(), key = prop_('DISCORD_RELAY_KEY');
  let r = null;
  if (dcBot_() && !(relay && cacheGet1_('dc_direct_ko'))) {
    r = dcFetch_(DC_API + path, { bot: true });
    r.via = 'direct';
    if (!relay || !(dcBlocked_(r) || !r.code)) return r;
    if (dcBlocked_(r)) { try { cache_().put('dc_direct_ko', '1', 21600); } catch (e) { /* nouvel essai direct la prochaine fois */ } }
  }
  if (!relay) return r || { code: 0, json: null, text: '', via: '' };
  let x;
  try { x = UrlFetchApp.fetch(relay + '/?p=' + encodeURIComponent(path), { headers: { 'X-KRGG-Key': key }, muteHttpExceptions: true }); }
  catch (e) { return { code: 0, json: null, text: '', via: 'relay' }; }
  let j = null;
  try { j = JSON.parse(x.getContentText()); } catch (e) { j = null; }
  return { code: x.getResponseCode(), json: j, text: String(x.getContentText() || '').slice(0, 200), via: 'relay' };
}

// reponse de Discord : Discord absent, jeton refuse (se reconnecter), ou bloque (40333)
function dcCheck_(r) {
  if (!r.code || r.code >= 500 || r.code === 429) throw new Error('discord_down');
  if (r.code === 403 && r.json && r.json.code === 40333) throw new Error('discord_blocked');
  if (r.code === 401 || r.code === 403) throw new Error('auth');
  if (r.code !== 200 || !r.json) throw new Error('discord_down');
}

// compte Discord et fiche de membre du serveur KRGG (m : null si la personne n'y est pas, ou plus)
function dcRead_(token) {
  const me = dcFetch_(DC_API + '/users/@me', { bearer: token });
  dcCheck_(me);
  const m = dcFetch_(DC_API + '/users/@me/guilds/' + DC_GUILD + '/member', { bearer: token });
  if (m.code === 404) return { me: me.json, m: null };
  dcCheck_(m);
  return { me: me.json, m: m.json };
}

function dcProfile_(id, user, m) {
  const us = m.user || user || {};
  return {
    name: String(m.nick || us.global_name || us.username || '').slice(0, 32), username: String(us.username || ''),
    avatar: dcAvatar_(id, us, m), roles: (m.roles || []).map(String), joined: m.joined_at ? Date.parse(m.joined_at) || 0 : 0, created: dcSnow_(id)
  };
}

// jeton Discord de la personne, garde dans les proprietes du script (dt_<id>) pour relire sa fiche ; renouvele avant expiration
function dcTokSave_(id, j) {
  props_().setProperty('dt_' + id, JSON.stringify({ a: j.access_token, r: j.refresh_token || '', x: Date.now() + (Number(j.expires_in) || 604800) * 1000 }));
}
function dcTok_(id) {
  const P = props_(), raw = P.getProperty('dt_' + id);
  let t = null;
  try { t = JSON.parse(raw || 'null'); } catch (e) { t = null; }
  if (!t) return null;
  if (t.x - Date.now() > 36e5) return t.a;
  if (!t.r) return null;
  const r = dcFetch_('https://discord.com/api/oauth2/token', { method: 'post', basic: DC_CLIENT_ID + ':' + dcSecret_(), form: { grant_type: 'refresh_token', refresh_token: t.r } });
  if (!r.code || r.code >= 500 || r.code === 429) throw new Error('discord_down');
  if (r.code !== 200 || !r.json || !r.json.access_token) { P.deleteProperty('dt_' + id); return null; }
  dcTokSave_(id, r.json);
  return r.json.access_token;
}

function dcBasic_(us) {
  const id = String(us.id);
  return { name: String(us.global_name || us.username || '').slice(0, 32), username: String(us.username || ''), avatar: dcAvatar_(id, us, null), roles: [], joined: 0, created: dcSnow_(id) };
}

// photo : celle du serveur KRGG si la personne en a mis une, sinon celle du compte
function dcAvatar_(id, us, m) {
  if (m && m.avatar) return 'https://cdn.discordapp.com/guilds/' + DC_GUILD + '/users/' + id + '/avatars/' + m.avatar + '.png?size=128';
  if (us && us.avatar) return 'https://cdn.discordapp.com/avatars/' + id + '/' + us.avatar + '.png?size=128';
  return '';
}

// date de creation d'un compte Discord, lue dans son identifiant
function dcSnow_(id) {
  return Math.floor(Number(id) / 4194304) + 1420070400000;
}

// un droit Discord (bit : puissance de 2, 1024 au plus) dans un nombre de droits, qui arrive en texte parce qu'il est trop grand pour un nombre
function dcBit_(v, bit) {
  let r = 0;
  String(v || '0').replace(/\d/g, function (d) { r = (r * 10 + Number(d)) % 2048; return d; });
  return (r & bit) !== 0;
}
const DC_VOIR = 1024, DC_TOUT = 8; // voir un salon, administrateur

// roles du serveur (n nom, c couleur, p position, v droits : 1 voit les salons, 2 administrateur), gardes 6 h
let DC_ROLES_ = null;
function dcRoles_() {
  if (DC_ROLES_) return DC_ROLES_;
  const hit = cacheGet1_('dc_roles2');
  if (hit) { try { DC_ROLES_ = JSON.parse(hit); return DC_ROLES_; } catch (e) { DC_ROLES_ = null; } }
  const m = dcRolesLire_() || {};
  // sans bot (ou bot bloque) : noms par defaut, nouvel essai dans 1 h
  CacheService.getScriptCache().put('dc_roles2', JSON.stringify(m), Object.keys(m).length ? 21600 : 3600);
  DC_ROLES_ = m;
  return m;
}
function dcRolesLire_() {
  const r = dcBotOn_() ? dcBotGet_('/guilds/' + DC_GUILD + '/roles') : { code: 0 }, m = {};
  if (r.code !== 200 || !Array.isArray(r.json)) return null;
  r.json.forEach(function (x) {
    const col = Number((x.colors && x.colors.primary_color) || x.color || 0);
    m[String(x.id)] = { n: String(x.name), c: col ? '#' + ('00000' + col.toString(16)).slice(-6) : '', p: Number(x.position) || 0,
      v: (dcBit_(x.permissions, DC_VOIR) ? 1 : 0) + (dcBit_(x.permissions, DC_TOUT) ? 2 : 0) };
  });
  return m;
}
// page admin du site ouverte : roles relus, une fois par minute au plus, pour y trouver un role cree a l'instant ; Discord muet : la liste deja lue reste
function dcRolesFrais_() {
  try {
    const c = cache_();
    if (c.get('dc_roles_at')) return;
    c.put('dc_roles_at', '1', 60);
    const m = dcRolesLire_();
    if (!m) return;
    c.put('dc_roles2', JSON.stringify(m), 21600);
    DC_ROLES_ = m;
    JEUX_ = null; // roles des jeux cherches aussi dans cette liste
  } catch (e) { console.warn('Roles : ' + e); }
}

// grade affiche sous le nom : le plus haut des grades Foxhole de la personne
function dcRank_(roles) {
  for (let i = 0; i < DC_RANKS.length; i++) {
    if (roles.indexOf(DC_RANKS[i][0]) >= 0) {
      const g = dcRoles_()[DC_RANKS[i][0]] || {};
      return { n: g.n || DC_RANKS[i][1], c: g.c || '' };
    }
  }
  return null;
}
function dcAllowed_(roles) {
  return roles.some(function (r) { return DC_ADMINS.indexOf(r) >= 0 || DC_RANKS.some(function (k) { return k[0] === r; }); });
}
function dcAdmin_(roles) {
  return roles.some(function (r) { return DC_ADMINS.indexOf(r) >= 0; });
}

// enregistre le profil Discord ; statut sur Foxhole : admin d'office avec un role admin / modo / GM / officier, sinon membre une fois valide ;
// sans grade : plus d'acces a Foxhole (un admin devra revalider), le reste du site marche toujours
function dcApply_(u, pr) {
  dirty_('U');
  const sh = sheet_('Utilisateurs'), raw = String(sh.getRange(u.row, 3).getValue());
  // le role choisi dans Admin est garde (admin a la main compris) ; un admin d'office par Discord est inscrit membre :
  // s'il perd ce role Discord, il reste membre sans repasser par la validation
  let role = ROLES.indexOf(raw) >= 0 || raw === 'refused' ? raw : 'pending';
  if (role !== 'blocked' && !dcAllowed_(pr.roles)) role = 'pending';
  if ((role === 'pending' || role === 'refused') && dcAdmin_(pr.roles)) role = 'member';
  if (isOwner_(u.email)) role = 'admin';
  const rk = dcRank_(pr.roles);
  sh.getRange(u.row, 2, 1, 2).setValues([[safe_(pr.name || pr.username || '?'), role]]);
  sh.getRange(u.row, 6, 1, 7).setValues([[safe_(pr.username), pr.avatar, rk ? rk.n : '', JSON.stringify(pr.roles), pr.joined ? new Date(pr.joined) : '', pr.created ? new Date(pr.created) : '', new Date()]]);
  NAMES_ = null;
  const out = getUser_(u.email);
  demandesFaites_(out);
  return out;
}

// profil relu au plus toutes les 30 min (max : DC_SYNC pour me, DC_SYNC_MAX pour le reste) : roles et photo a jour ;
// acces retire si la personne quitte le serveur ; un role de jeu perdu ferme seulement la page de ce jeu
function dcFresh_(u, max) {
  if (Date.now() - u.sync < max) return u;
  const id = u.email.slice(2), own = isOwner_(u.email), P = props_();
  let rd;
  try {
    const tok = dcTok_(id);
    if (!tok) throw new Error('auth');
    rd = dcRead_(tok);
  } catch (e) {
    if (e.message === 'auth') {
      // plus de jeton valable : il faut se reconnecter avec Discord (un clic)
      P.deleteProperty('dt_' + id);
      killSessions_(u.email);
      throw e;
    }
    // Discord ne repond pas ou bloque : on garde l'acces, nouvel essai dans 5 min
    locked_(function () {
      dirty_('U');
      const f = getUser_(u.email);
      if (f) sheet_('Utilisateurs').getRange(f.row, 12).setValue(new Date(Date.now() - DC_SYNC + 5 * 6e4));
    });
    return u;
  }
  const pr = rd.m ? dcProfile_(id, rd.me, rd.m) : null;
  if (!own && !pr) {
    locked_(function () {
      dirty_('U');
      const f = getUser_(u.email);
      const sh = sheet_('Utilisateurs');
      if (f) {
        if (f.role !== 'blocked') sh.getRange(f.row, 3).setValue('left'); // s'il revient, un admin devra le revalider sur Foxhole
        sh.getRange(f.row, 9).setValue('[]');
        sh.getRange(f.row, 12).setValue(new Date());
      }
      killSessions_(u.email);
      P.deleteProperty('dt_' + id);
    });
    throw new Error('not_member');
  }
  return locked_(function () {
    dirty_('U');
    const f = getUser_(u.email);
    if (!f) throw new Error('auth');
    return dcApply_(f, pr || dcBasic_(rd.me));
  });
}

// empreinte SHA-256 d'un texte, en hexadecimal
function sha_(txt) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, txt, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function uid_(email) {
  if (!prop_('UID_SALT')) propSet_('UID_SALT', Utilities.getUuid());
  return sha_(prop_('UID_SALT') + '|' + email).slice(0, 20);
}

// utilisateur vise par une action admin : identifiant opaque (ou e-mail pour les anciennes versions de l'appli)
function target_(req) {
  const id = String(req.id || '');
  if (/^[0-9a-f]{20}$/.test(id)) {
    const r = usersRows_();
    for (let i = 0; i < r.length; i++) if (r[i][0] && uid_(String(r[i][0]).toLowerCase()) === id) return userObj_(r[i], i + 2);
  }
  if (req.email) return getUser_(req.email);
  return null;
}

// Foxhole : valider (membre ou admin), changer le role, refuser ou retirer l'acces (refused) ; les admins d'office par un role Discord se gerent sur
// Discord. blocked ferme tout le site : admins du site ; demande par un admin de Foxhole (ancienne version du site) : refused
function setRole_(u, req) {
  if (['member', 'admin', 'refused', 'blocked'].indexOf(req.role) < 0) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('U');
    const t = target_(req);
    if (!t) throw new Error('not_found');
    if (t.email === u.email) throw new Error('self');
    if (isOwner_(t.email)) throw new Error('owner');
    if (dcAdmin_(t.roles)) throw new Error('auto_admin');
    const site = isSite_(u), role = req.role === 'blocked' && !site ? 'refused' : req.role;
    if (t.role === 'blocked' && !site) throw new Error('forbidden');
    sheet_('Utilisateurs').getRange(t.row, 3).setValue(role);
    if (role === 'blocked') killSessions_(t.email);
    t.role = role === 'refused' ? 'pending' : role;
    t.refused = role === 'refused';
    return adminUser_(t, u);
  });
}

/* ---------- Jeux de la guilde : acces, demandes de role, admins, annonces (30 decembre 2026) ----------
   KRGG HOME est ouvert a tout le serveur Discord (accueil, evenements, mot du jour) ; la page de chaque jeu, a ceux qui en ont le role.
   - Foxhole : un grade (DC_RANKS), puis la validation d'un admin de Foxhole : le role du compte (onglet Utilisateurs), comme avant.
   - Autres jeux : roles Discord d'acces (r), roles et comptes admins du jeu (a, p), choisis dans l'admin du site ; texte, liens et salon des annonces
     de la page d'accueil du jeu (t, l, n), choisis dans l'admin du jeu ; gardes dans l'onglet Config (cle « jeux », JSON). Au depart, les roles sont
     retrouves par leur nom (JEUX_NOMS) des que le bot donne la liste des roles du serveur, puis gardes : un role renomme sur Discord marche toujours.
   - Etiquettes de l'accueil, choisies dans l'admin du site : guilde ou serveur de jeu (k), phrase sous le nom (d ; absente : celle du site) et etat (e),
     pris dans la liste que les admins du site creent (etats_). Foxhole : un etat qui laisse entrer le regiment, ses outils ne se ferment pas.
     s : page ouverte ou non, garde pour l'ancienne version du site.
   - Admins : du site (isSite_ : proprietaires, roles Admin et Modo), de tous les jeux et des comptes ; d'un jeu, de sa page et de ses demandes.
   Demandes de role (onglet Demandes) : bouton « Demander le role » du site. Un admin du jeu donne le role sur Discord puis le confirme ici : le profil
   de la personne est relu tout de suite. Une demande se ferme aussi toute seule quand la personne a le role.
   Membres d'un jeu et annonces : lus sur Discord par le bot, a travers le Worker krgg-api (logiPost_, read « discord », cle LOGI_KEY). */
const GUILDE_RE = /^(guilde|jeu|role|site)([A-Z]|$)/;
const JEUX = ['foxhole', 'minecraft', 'wow', 'elite', 'dune', 'eco', 'arma', 'sc', 'gw', 'dofus', 'pz'];
const JEUX_TYPES = ['guilde', 'serveur'];
const JEUX_SERVEURS = ['minecraft', 'eco', 'pz'];           // au depart, tant qu'un admin du site n'a rien choisi : serveurs de jeu (les autres : guildes)
const JEUX_BIENTOT = ['arma', 'sc', 'gw', 'dofus', 'pz'];   // et « Bientot » (les autres : « Ouvert »)
/* Etats d'un jeu, crees par les admins du site : id, n nom (null : nom de depart, traduit par le site), c couleur, a qui entre : on (ceux qui ont le role ;
   les autres le demandent), pause (ceux qui ont le role ; personne ne le demande), ferme (les admins seulement, pour preparer la page), cache (pareil, et le
   jeu n'est plus sur l'accueil). ETATS_0 : liste de depart ; des le premier changement, la liste entiere est gardee dans Config (cle « etats », JSON). */
const ETATS_0 = [
  { id: 'on', n: null, c: 'violet', a: 'on' }, { id: 'soon', n: null, c: 'gris', a: 'ferme' }, { id: 'pause', n: null, c: 'jaune', a: 'pause' },
  { id: 'off', n: null, c: 'rouge', a: 'ferme' }, { id: 'hid', n: null, c: 'gris', a: 'cache' }
];
const ETATS_ACCES = ['on', 'pause', 'ferme', 'cache'], ETATS_MAX = 20;
const ETATS_COULEURS = ['violet', 'bleu', 'rose', 'rouge', 'orange', 'jaune', 'gris', 'blanc'];
// noms des roles sur le serveur, en minuscules, sans accents ni signes (nomNu_) : acces, puis admins du jeu
const JEUX_NOMS = {
  minecraft: [['minecraft']], wow: [['wowmember', 'krggwow'], ['wowoffi']], elite: [['elitedangerous']], dune: [['dune', 'duneawakening', 'duneawekening']],
  eco: [['eco']], arma: [['arma', 'arma3', 'armaiii']], sc: [['starcitizen']], gw: [['guildwars', 'guildwars2', 'guildwars3', 'gw', 'gw2', 'gw3']],
  dofus: [['dofus']], pz: [['projectzomboid', 'zomboid', 'pz']]
};
const DEMANDE_REFUS = 7 * 864e5;                            // demande refusee : la personne peut redemander apres 7 jours
const MEMBRES_TTL = 21600;                                  // membres d'un jeu relus sur Discord toutes les 6 h
const ANN_N = 3;                                            // annonces Discord montrees sur l'accueil et sur la page d'un jeu
// jeu dont parle un evenement ou une annonce : mots cherches dans le nom du salon et de sa categorie, puis dans le texte (sans accents)
const JEUX_MOTS = [
  ['foxhole', /\b(foxhole|fox|wardens?|colonials?)\b/, /\b(foxhole|wardens?)\b/], ['minecraft', /\b(minecraft|mc)\b/, /\bminecraft\b/],
  ['wow', /\b(wow|warcraft|azeroth)\b/, /\b(wow|warcraft|azeroth)\b/], ['elite', /\belite\b/, /\belite dangerous\b/],
  ['dune', /\b(dune|arrakis)\b/, /\b(dune|arrakis)\b/], ['eco', /\beco\b/, /\beco\b/], ['arma', /\barma ?(3|iii)?\b/, /\barma ?(3|iii)?\b/],
  ['sc', /\bstar ?citizen\b/, /\bstar ?citizen\b/], ['gw', /\b(guild ?wars|gw) ?[123]?\b/, /\bguild ?wars\b/], ['dofus', /\bdofus\b/, /\bdofus\b/],
  ['pz', /\b((project ?)?zomboid|pz)\b/, /\bzomboid\b/]
];

function guildeRoute_(u, a, req) {
  switch (a) {
    case 'guilde': return guilde_(u);           // accueil : annonces et demandes en attente
    case 'jeu': return jeu_(u, req);            // accueil d'un jeu : texte, liens, annonces, membres
    case 'jeuAdmin': return jeuAdmin_(u, req);  // admin d'un jeu : demandes de role, texte, liens, salon des annonces
    case 'jeuSave': return jeuSave_(u, req);
    case 'roleAsk': return roleAsk_(u, req);
    case 'roleCancel': return roleCancel_(u, req);
    case 'roleDone': return roleDone_(u, req);
  }
  if (!isSite_(u)) throw new Error('forbidden');
  switch (a) {
    case 'siteAdmin': dcRolesFrais_(); return siteAdmin_(u);
    case 'siteSave': return siteSave_(u, req);   // un jeu : guilde ou serveur, etat, phrase, roles et admins
    case 'siteEtat': return siteEtat_(u, req);   // un etat : cree, change ou supprime
    case 'siteAnn': return siteAnn_(u, req);     // salon des annonces
    case 'siteBlock': return siteBlock_(u, req); // compte ferme ou rouvert sur tout le site
  }
  throw new Error('unknown_action');
}

// membre valide de la partie Foxhole
function fox_(u) { return u.role === 'member' || u.role === 'admin'; }
// admin de tout le site
function isSite_(u) { return u.role !== 'blocked' && (isOwner_(u.email) || aRole_(u, DC_SITE)); }
function aRole_(u, L) { return u.roles.some(function (r) { return L.indexOf(r) >= 0; }); }
function sansAccents_(s) {
  s = String(s || '').toLowerCase();
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* sans accents retires */ }
  return s;
}
function nomNu_(s) { return sansAccents_(s).replace(/[^a-z0-9]/g, ''); }
// lieu : noms du salon et de sa categorie ; texte : titre ou description ; '' : rien ne le dit
function jeuDuTexte_(lieu, texte) {
  const a = sansAccents_(lieu).replace(/_/g, ' '), b = sansAccents_(texte).replace(/_/g, ' ');
  const x = JEUX_MOTS.filter(function (m) { return a && m[1].test(a); })[0] || JEUX_MOTS.filter(function (m) { return b && m[2].test(b); })[0];
  return x ? x[0] : '';
}

let ETATS_ = null;
function etats_() {
  if (ETATS_) return ETATS_;
  let L = null;
  try { L = JSON.parse(String(getConfig_('etats') || 'null')); } catch (e) { L = null; }
  ETATS_ = Array.isArray(L) && L.length ? L : ETATS_0;
  return ETATS_;
}
// un etat de la liste ; plus dans la liste : celui de depart
function etatDe_(id) {
  const un = function (L) { return L.filter(function (x) { return x.id === id; })[0]; };
  return un(etats_()) || un(ETATS_0) || ETATS_0[1];
}
// la partie Foxhole reste ouverte au regiment
function etatFox_(x) { return x.a === 'on' || x.a === 'pause'; }

// reglages de chaque jeu ; roles jamais choisis : retrouves par leur nom, puis gardes dans Config
let JEUX_ = null;
function jeux_() {
  if (JEUX_) return JEUX_;
  const lu = function () {
    let c = null;
    try { c = JSON.parse(String(getConfig_('jeux') || '{}')); } catch (e) { c = null; }
    return c && typeof c === 'object' ? c : {};
  };
  const devine = function (c) {
    const R = dcRoles_(), ids = Object.keys(R);
    let n = 0;
    JEUX.forEach(function (g) {
      const N = JEUX_NOMS[g], x = c[g] || {};
      if (!N) return;
      ['r', 'a'].forEach(function (k, i) {
        if (x[k] || !N[i]) return;
        const L = ids.filter(function (id) { return N[i].indexOf(nomNu_(R[id].n)) >= 0; });
        if (L.length) { x[k] = L; c[g] = x; n++; }
      });
    });
    return n;
  };
  let c = lu();
  if (devine(c)) {
    try { locked_(function () { dirty_('C'); c = lu(); devine(c); setConfig_('jeux', JSON.stringify(c)); }); }
    catch (e) { console.warn('Jeux : ' + e); } // verrou occupe : roles trouves quand meme pour cet appel, gardes au suivant
  }
  JEUX_ = {};
  JEUX.forEach(function (g) {
    const x = c[g] || {}, L = function (v) { return Array.isArray(v) ? v : []; };
    let e = etatDe_(x.e !== undefined ? x.e : (x.s === undefined ? JEUX_BIENTOT.indexOf(g) < 0 : !!x.s) ? 'on' : 'soon');
    if (g === 'foxhole' && !etatFox_(e)) e = ETATS_0[0];
    JEUX_[g] = { // e : etat, w : qui entre (a de l'etat), s : page ouverte
      k: JEUX_TYPES.indexOf(x.k) >= 0 ? x.k : JEUX_SERVEURS.indexOf(g) >= 0 ? 'serveur' : 'guilde', e: e.id, w: e.a, s: e.a === 'on' || e.a === 'pause',
      d: x.d === undefined || x.d === null ? null : String(x.d),
      r: L(x.r).map(String), a: L(x.a).map(String), p: L(x.p).map(String), t: String(x.t || ''), l: L(x.l), n: String(x.n || '')
    };
  });
  return JEUX_;
}
// ce que l'accueil du site affiche de chaque jeu : k, d, et son etat (e, n, c, a ; o : son rang dans la liste)
function jeuxPub_() {
  const J = jeux_(), L = etats_().map(function (x) { return x.id; }), out = {};
  JEUX.forEach(function (g) { const x = etatDe_(J[g].e); out[g] = { k: J[g].k, d: J[g].d, e: x.id, n: x.n, c: x.c, a: x.a, o: L.indexOf(x.id) }; });
  return out;
}
// change les reglages d'un jeu (sous le verrou)
function jeuxSet_(g, fn) {
  dirty_('C');
  JEUX_ = null;
  jeux_(); // roles retrouves par leur nom gardes avant le changement
  let c = {};
  try { c = JSON.parse(String(getConfig_('jeux') || '{}')) || {}; } catch (e) { c = {}; }
  c[g] = c[g] || {};
  fn(c[g]);
  const s = JSON.stringify(c);
  if (s.length > 45000) throw new Error('invalid_text'); // une cellule du Sheet : 50 000 caracteres
  setConfig_('jeux', s);
  JEUX_ = null;
}
function jeuId_(v) {
  const g = String(v || '');
  if (JEUX.indexOf(g) < 0) throw new Error('invalid_text');
  return g;
}

// acces d'un compte a chaque jeu : admin, member, wait (Foxhole : grade, attend la validation), asked (role demande), refused (demande refusee),
// no (n'a pas le role), soon (page fermee a ce compte, rien a demander : l'etat du jeu dit pourquoi)
function games_(u) {
  if (u.games) return u.games;
  const J = jeux_(), site = isSite_(u), D = demandes_().filter(function (d) { return d.c === u.email; }), out = {};
  JEUX.forEach(function (g) {
    // en pause : une demande deja envoyee reste a traiter, plus de nouvelle
    const c = J[g], d = D.filter(function (x) { return x.g === g; })[0], sans = d && d.s === 'attente' ? 'asked' : c.w !== 'on' ? 'soon' : d ? 'refused' : 'no';
    if (g === 'foxhole') out[g] = fox_(u) ? u.role : u.refused ? 'refused' : dcAllowed_(u.roles) ? 'wait' : sans;
    else out[g] = site || aRole_(u, c.a) || c.p.indexOf(u.email) >= 0 ? 'admin' : !c.s ? 'soon' : aRole_(u, c.r) ? 'member' : sans;
  });
  u.games = out;
  return out;
}
// a le jeu (page ouverte pour ce compte) ; en est admin
function aJeu_(u, g) { const x = games_(u)[g]; return x === 'member' || x === 'admin'; }
function adminJeu_(u, g) { return games_(u)[g] === 'admin'; }
function mesJeux_(u, admin) { return JEUX.filter(function (g) { return admin ? adminJeu_(u, g) : aJeu_(u, g); }); }

/* ---------- demandes de role ---------- */
// en attente, ou refusees depuis moins de 7 jours : ligne, date, compte, pseudo, jeu, etat (attente, refuse ; fait et annule ne sont plus lus)
function demandes_() {
  return cached_('DM', function () {
    const min = Date.now() - DEMANDE_REFUS;
    return rows_('Demandes').map(function (r, i) {
      return { row: i + 2, at: ms_(r[0]), c: String(r[1]).toLowerCase(), g: String(r[3]), s: String(r[4]), d: ms_(r[5]) };
    }).filter(function (x) { return x.c && (x.s === 'attente' || (x.s === 'refuse' && x.d > min)); });
  });
}
function demandeFin_(L, etat, par) {
  const sh = sheet_('Demandes');
  L.forEach(function (d) { sh.getRange(d.row, 5, 1, 3).setValues([[etat, new Date(), par || '']]); });
}
// profil relu : les demandes en attente dont la personne a maintenant le role sont faites (Foxhole : le grade, puis la validation)
function demandesFaites_(u) {
  if (!u || !demandes_().some(function (d) { return d.c === u.email && d.s === 'attente'; })) return;
  locked_(function () {
    dirty_('DM');
    delete u.games;
    const G = games_(u);
    demandeFin_(demandes_().filter(function (d) { return d.c === u.email && d.s === 'attente' && ['wait', 'member', 'admin'].indexOf(G[d.g]) >= 0; }), 'fait');
    delete u.games;
  });
}

function roleAsk_(u, req) {
  const g = jeuId_(req.game);
  return locked_(function () {
    dirty_('DM');
    delete u.games;
    if (games_(u)[g] === 'no') {
      const sh = sheet_('Demandes'), v = [new Date(), u.email, safe_(u.pseudo), g, 'attente', '', ''];
      let row = 0; // demande annulee par la personne : sa ligne ressert, demander et annuler en boucle ne remplit pas l'onglet
      rows_('Demandes').forEach(function (r, i) { if (r[4] === 'annule' && r[3] === g && String(r[1]).toLowerCase() === u.email) row = i + 2; });
      if (row) sh.getRange(row, 1, 1, v.length).setValues([v]);
      else sh.appendRow(v);
    }
    delete u.games;
    return pub_(u);
  });
}
function roleCancel_(u, req) {
  const g = jeuId_(req.game);
  return locked_(function () {
    dirty_('DM');
    demandeFin_(demandes_().filter(function (d) { return d.c === u.email && d.g === g && d.s === 'attente'; }), 'annule', u.email);
    delete u.games;
    return pub_(u);
  });
}
// admin du jeu : role donne sur Discord (ok : le profil de la personne est relu, le role doit y etre) ou demande refusee
function roleDone_(u, req) {
  const g = jeuId_(req.game), ok = req.ok === true;
  if (!adminJeu_(u, g)) throw new Error('forbidden');
  const t = target_(req);
  if (!t) throw new Error('not_found');
  if (ok) {
    let x = t;
    try { x = dcFresh_(t, 0); } catch (e) { x = t; } // jeton de la personne perime ou Discord muet : on garde le profil deja lu
    if (['wait', 'member', 'admin'].indexOf(games_(x)[g]) < 0) throw new Error('role_missing');
  }
  locked_(function () {
    dirty_('DM');
    demandeFin_(demandes_().filter(function (d) { return d.c === t.email && d.g === g && d.s === 'attente'; }), ok ? 'fait' : 'refuse', u.email);
  });
  return jeuAdmin_(u, req);
}
// demandes en attente d'un jeu, de la plus ancienne a la plus recente, avec la fiche de chaque personne
function demandesDe_(u, g) {
  return demandes_().filter(function (d) { return d.g === g && d.s === 'attente'; }).map(function (d) {
    const t = getUser_(d.c);
    if (!t || t.role === 'blocked' || t.left || games_(t)[g] !== 'asked') return null;
    const x = adminUser_(t, u);
    return { id: x.id, pseudo: x.pseudo, username: x.username, avatar: x.avatar, roles: x.roles, joined: x.joined, at: d.at };
  }).filter(Boolean);
}
// nombre de demandes a traiter dans chaque jeu dont ce compte est admin (Foxhole : grades a valider compris)
function aTraiter_(u) {
  const out = {}, A = mesJeux_(u, true);
  if (!A.length) return out;
  A.forEach(function (g) { out[g] = 0; });
  usersRows_().forEach(function (r, i) {
    const x = userObj_(r, i + 2);
    if (!x.email || x.role === 'blocked' || x.left) return;
    const G = games_(x);
    A.forEach(function (g) { if (G[g] === 'asked' || G[g] === 'wait') out[g]++; });
  });
  return out;
}

/* ---------- accueil, page et admin d'un jeu ---------- */
function guilde_(u) {
  return { now: Date.now(), ask: aTraiter_(u), ann: annPub_(annonces_(annId_(), null), isSite_(u)) };
}

function jeu_(u, req) {
  const g = jeuId_(req.game);
  if (!aJeu_(u, g)) throw new Error('forbidden');
  const c = jeux_()[g];
  return { game: g, t: c.t, l: c.l, ann: annPub_(annonces_(c.n, g), adminJeu_(u, g)), members: g === 'foxhole' ? null : membres_(g) };
}

function jeuAdmin_(u, req) {
  const g = jeuId_(req.game);
  if (!adminJeu_(u, g)) throw new Error('forbidden');
  const c = jeux_()[g], R = dcRoles_(), F = DC_RANKS.map(function (x) { return x[0]; });
  return {
    game: g, t: c.t, l: c.l, ann: c.n, chans: salonsPour_(g), asks: demandesDe_(u, g),
    roles: (g === 'foxhole' ? F : c.r).map(function (id) { const x = R[id] || {}, k = DC_RANKS[F.indexOf(id)]; return { n: x.n || (k && k[1]) || '?', c: x.c || '' }; })
  };
}

// accueil d'un jeu : texte, liens ([nom, adresse https], 8 au plus) et salon des annonces, par un admin du jeu
function jeuSave_(u, req) {
  const g = jeuId_(req.game), t = str_(req.t, 0, 1500), l = Array.isArray(req.l) ? req.l : [], n = String(req.ann || '');
  if (!adminJeu_(u, g)) throw new Error('forbidden');
  if (l.length > 8 || (n && !salonsPour_(g).some(function (x) { return x.id === n; }))) throw new Error('invalid_text');
  const L = l.map(function (x) {
    const n = str_(x && x[0], 1, 40), h = str_(x && x[1], 9, 300);
    if (!/^https:\/\/[^\s<>"']+$/i.test(h)) throw new Error('event_link');
    return [n, h];
  });
  locked_(function () { jeuxSet_(g, function (c) { c.t = t; c.l = L; c.n = n; }); });
  return jeuAdmin_(u, req);
}

// lecture Discord par le bot du Worker krgg-api (chemins autorises la-bas : membres du serveur, messages d'un salon)
function dcWorker_(path) { return logiPost_({ key: logiKey_(), read: 'discord', path: path }); }

/* Membres d'un jeu : ceux qui ont un de ses roles sur le serveur Discord, meme sans compte ici : { at, l: [[nom, 1 si admin du jeu], ...] }.
   Le serveur entier est lu une fois (1 000 personnes par appel) pour tous les jeux, puis garde 6 h ; null si Discord ne repond pas. */
function membres_(g) {
  const k = 'dc_mb_' + g;
  let hit = null;
  try { hit = JSON.parse(cacheGet1_(k) || 'null'); } catch (e) { hit = null; }
  if (hit) return hit.l ? hit : null;
  const J = jeux_(), par = {}, c = cache_(), put = function (x, v, ttl) { try { c.put('dc_mb_' + x, JSON.stringify(v), ttl); } catch (e) { /* relu la prochaine fois */ } };
  JEUX.forEach(function (x) { if (x !== 'foxhole') par[x] = []; }); // pages pas ouvertes comprises : leurs admins les voient
  try {
    let after = '0';
    for (let n = 0; n < 6; n++) {
      const M = dcWorker_('/guilds/' + DC_GUILD + '/members?limit=1000&after=' + after);
      if (!Array.isArray(M)) throw new Error('membres');
      M.forEach(function (m) {
        const us = m.user || {}, r = (m.roles || []).map(String);
        if (us.bot) return;
        const nom = String(m.nick || us.global_name || us.username || '?').slice(0, 32), qui = { roles: r };
        Object.keys(par).forEach(function (x) {
          const adm = aRole_(qui, J[x].a) || J[x].p.indexOf('d:' + us.id) >= 0;
          if (adm || aRole_(qui, J[x].r)) par[x].push([nom, adm ? 1 : 0]);
        });
      });
      if (M.length < 1000) break;
      after = String(M[M.length - 1].user.id);
    }
  } catch (e) {
    console.warn('Membres Discord : ' + e);
    put(g, { at: Date.now(), l: null }, 300);
    return null;
  }
  const tri = function (a, b) { return b[1] - a[1] || nomNu_(a[0]).localeCompare(nomNu_(b[0])); };
  Object.keys(par).forEach(function (x) { par[x] = { at: Date.now(), l: par[x].sort(tri) }; put(x, par[x], MEMBRES_TTL); });
  return par[g] || null;
}

/* Annonces : derniers messages d'un salon Discord, gardes 10 min : { id, l: [{ at, by, t titre, x texte, g jeu, url }], err }. Accueil de la guilde : salon
   choisi par un admin du site (Config « annonces »), visible de tout le serveur ; accueil d'un jeu (g) : salon choisi par un admin du jeu, visible de
   tous ceux qui ont son role. err, montre aux admins : prive (salon ferme a une partie d'entre eux), refus (le bot ne peut pas lire ce salon), vide
   (Discord ne donne pas le texte : option « Message Content Intent » du bot a activer dans le portail Discord), down. */
function annId_() { return String(getConfig_('annonces') || '').replace(/\D/g, ''); }
function annonces_(id, g) {
  if (!id) return null;
  const k = 'dc_ann_' + (g || 'guilde') + '_' + id; // un salon choisi pour deux pages : droits verifies pour chacune
  let hit = null;
  try { hit = JSON.parse(cacheGet1_(k) || 'null'); } catch (e) { hit = null; }
  if (hit) return hit;
  const out = { id: id, l: [], err: '' };
  try {
    const C = salons_([id]), ch = C[id];
    if (!ch || ch.v === '?') out.err = 'down';
    else if (!salonPour_(ch, g)) out.err = 'prive';
    else {
      const M = dcWorker_('/channels/' + id + '/messages?limit=12');
      if (!Array.isArray(M)) throw new Error('annonces');
      out.l = M.filter(function (m) { return m && (m.type === 0 || m.type === 19); }).map(function (m) { return annonce_(m, id, C, g); }).filter(function (x) { return x.t || x.x; }).slice(0, ANN_N);
      if (M.length && !out.l.length) out.err = 'vide';
    }
  } catch (e) { console.warn('Annonces Discord : ' + e); out.err = /discord_denied/.test(e) ? 'refus' : 'down'; }
  try { cache_().put(k, JSON.stringify(out), out.err ? 180 : 600); } catch (e) { /* relues la prochaine fois */ }
  return out;
}
function annPub_(a, admin) {
  return a ? { l: a.l, url: 'https://discord.com/channels/' + DC_GUILD + '/' + a.id, err: admin ? a.err : '' } : null;
}
// salon visible de tout le serveur (g vide), ou de ceux qui ont un role du jeu
function salonPour_(ch, g) {
  if (!ch.v || !g) return !ch.v;
  const R = g === 'foxhole' ? DC_RANKS.map(function (x) { return x[0]; }) : jeux_()[g].r;
  return R.length > 0 && R.every(function (r) { return vueOk_(ch.v, { email: '', roles: [r] }); });
}
// salons de texte et d'annonces (en premier) ou lire les annonces de la guilde (g vide) ou d'un jeu
function salonsPour_(g) {
  const C = salons_([], 6e5);
  return Object.keys(C).filter(function (id) { return (C[id].t === 0 || C[id].t === 5) && salonPour_(C[id], g); })
    .map(function (id) { return { id: id, n: C[id].n, c: (C[C[id].p] || {}).n || '', a: C[id].t === 5 ? 1 : 0 }; })
    .sort(function (a, b) { return b.a - a.a || (a.c + a.n < b.c + b.n ? -1 : 1); });
}

// message Discord : premiere ligne en titre, la suite en texte, sans les signes de mise en forme ni les mentions de groupe
function annonce_(m, id, C, g) {
  const em = (m.embeds || [])[0] || {}, a = m.author || {};
  const brut = String(m.content || '').trim() || [em.title, em.description].filter(Boolean).join('\n');
  const L = evMentions_(brut.replace(/@everyone|@here|<@&\d+>/g, ' '), C, {}).split('\n')
    .map(function (x) { return x.replace(/^\s*(#{1,3}|-#|>{1,3}|[-*•])\s+/, '').replace(/\*\*|__|~~|`|\|\|/g, '').replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  const titre = L.length && L[0].length <= 90 ? L.shift() : '';
  return {
    at: Date.parse(m.timestamp) || 0, by: String(a.global_name || a.username || '').slice(0, 32), t: titre, x: L.join(' ').slice(0, 300),
    g: g || jeuDuTexte_('', brut) || 'guilde', url: 'https://discord.com/channels/' + DC_GUILD + '/' + id + '/' + String(m.id)
  };
}

/* ---------- admin du site ---------- */
function siteAdmin_(u) {
  const J = jeux_(), R = dcRoles_(), all = usersRows_().map(function (r, i) { return userObj_(r, i + 2); }).filter(function (x) { return x.email; });
  const mail = {};
  all.forEach(function (x) { mail[x.email] = uid_(x.email); });
  const nomsDe = function (L) { return L.map(function (id) { return { id: id, n: (R[id] || {}).n || '?', c: (R[id] || {}).c || '' }; }); };
  return {
    now: Date.now(), ask: aTraiter_(u), etats: etats_(),
    games: JEUX.map(function (g) {
      const c = J[g], x = { id: g, s: c.s ? 1 : 0, k: c.k, e: c.e, d: c.d }; // fixe : roles et admins pas choisis ici
      if (g === 'foxhole') { x.fixe = 1; x.r = nomsDe(DC_RANKS.map(function (k) { return k[0]; })); x.a = nomsDe(DC_ADMINS); x.p = []; }
      else { x.r = nomsDe(c.r); x.a = nomsDe(c.a); x.p = c.p.map(function (e) { return mail[e]; }).filter(Boolean); }
      return x;
    }),
    roles: Object.keys(R).filter(function (id) { return id !== DC_GUILD; }).sort(function (a, b) { return R[b].p - R[a].p; }).map(function (id) { return { id: id, n: R[id].n, c: R[id].c }; }),
    ann: annId_(), chans: salonsPour_(''),
    users: all.map(function (x) {
      const G = games_(x);
      return { id: mail[x.email], pseudo: x.pseudo, username: x.username, avatar: x.avatar, rank: dcRank_(x.roles), role: x.role, self: x.email === u.email, owner: isOwner_(x.email), site: isSite_(x),
        auto: dcAdmin_(x.roles), left: x.left, lastSeen: x.lastSeen, games: mesJeux_(x).filter(function (g) { return G[g]; }) };
    })
  };
}

/* Un jeu : guilde ou serveur (k), etat (e), phrase sous le nom (d ; null : celle du site), roles d'acces (r), roles admins (a), comptes admins (p :
   identifiants opaques). Foxhole : grades fixes. Ancienne version du site : seulement s (page ouverte ou non), sans e. */
function siteSave_(u, req) {
  const g = jeuId_(req.game), fox = g === 'foxhole', R = dcRoles_(), J = jeux_()[g];
  const k = req.k === undefined ? J.k : String(req.k), d = req.d === undefined ? J.d : req.d === null ? null : str_(req.d, 0, 40);
  const e = req.e !== undefined ? String(req.e) : !!req.s === J.s ? J.e : req.s ? 'on' : 'soon';
  if (JEUX_TYPES.indexOf(k) < 0 || (req.e !== undefined && !etats_().some(function (x) { return x.id === e; })) || (fox && (req.e === undefined || !etatFox_(etatDe_(e))))) throw new Error('invalid_text');
  const ids = function (L) {
    if (!Array.isArray(L) || L.length > 10 || L.some(function (id) { return id === DC_GUILD || !R[String(id)]; })) throw new Error('invalid_text');
    return L.map(String);
  };
  const r = fox ? [] : ids(req.r), a = fox ? [] : ids(req.a), P = !fox && Array.isArray(req.p) ? req.p.slice(0, 30) : [];
  const p = P.map(function (id) { const t = target_({ id: id }); if (!t) throw new Error('not_found'); return t.email; });
  locked_(function () {
    jeuxSet_(g, function (c) {
      c.k = k; c.e = e; c.s = etatFox_(etatDe_(e)) ? 1 : 0;
      if (d === null) delete c.d; else c.d = d;
      if (!fox) { c.r = r; c.a = a; c.p = p; }
    });
  });
  try { cache_().removeAll(JEUX.map(function (x) { return 'dc_mb_' + x; })); } catch (e) { /* relus apres 6 h */ }
  delete u.games;
  return siteAdmin_(u);
}

/* Un etat : cree (sans id), change, ou supprime (del) si aucun jeu ne l'a. n null : nom de depart garde. Rend l'admin du site, avec l'id (etat). */
function siteEtat_(u, req) {
  let id = String(req.id || '');
  const v = req.del ? null : { n: req.n === null && ETATS_0.some(function (x) { return x.id === id; }) ? null : str_(req.n, 1, 20), c: String(req.c), a: String(req.a) };
  if (v && (ETATS_COULEURS.indexOf(v.c) < 0 || ETATS_ACCES.indexOf(v.a) < 0)) throw new Error('invalid_text');
  locked_(function () {
    dirty_('C');
    ETATS_ = JEUX_ = null;
    const L = etats_().map(function (x) { return { id: x.id, n: x.n, c: x.c, a: x.a }; }), J = jeux_(), x = L.filter(function (y) { return y.id === id; })[0];
    if (!x && (id || !v)) throw new Error('not_found');
    if (!v) {
      if (JEUX.some(function (g) { return J[g].e === id; })) throw new Error('state_used');
      L.splice(L.indexOf(x), 1);
    } else if (x) {
      if (J.foxhole.e === id && !etatFox_(v)) throw new Error('state_fox');
      x.n = v.n; x.c = v.c; x.a = v.a;
    } else {
      if (L.length >= ETATS_MAX) throw new Error('state_max');
      id = 'e' + Date.now().toString(36);
      L.push({ id: id, n: v.n, c: v.c, a: v.a });
    }
    setConfig_('etats', JSON.stringify(L));
    ETATS_ = JEUX_ = null;
  });
  delete u.games;
  const out = siteAdmin_(u);
  out.etat = id;
  return out;
}

function siteAnn_(u, req) {
  const id = String(req.chan || '');
  if (id && !salonsPour_('').some(function (x) { return x.id === id; })) throw new Error('invalid_text');
  locked_(function () { setConfig_('annonces', id ? "'" + id : ''); }); // texte : trop long pour un nombre du Sheet
  return { ann: id, now: annPub_(annonces_(id, null), true) };
}

// compte ferme sur tout le site, ou rouvert (il repasse alors par la validation sur Foxhole)
function siteBlock_(u, req) {
  const t0 = target_(req);
  if (!t0) throw new Error('not_found');
  setRole_(u, { id: req.id, role: 'blocked' });
  if (!req.on) locked_(function () { dirty_('U'); const t = target_(req); sheet_('Utilisateurs').getRange(t.row, 3).setValue('pending'); });
  logiPush_();
  return siteAdmin_(u);
}

/* Les fiches et l'historique affichent le pseudo actuel de la personne, jamais son e-mail. */
let NAMES_ = null;
function names_() {
  if (NAMES_ === null) {
    NAMES_ = {};
    usersRows_().forEach(function (r) { if (r[0]) NAMES_[String(r[0]).toLowerCase()] = String(r[1] || ''); });
  }
  return NAMES_;
}
function who_(v) {
  v = String(v || '');
  if (v.indexOf('@') < 0 && v.indexOf('d:') !== 0) return v;
  return names_()[v.toLowerCase()] || '?';
}

/* ---------- Structures ---------- */
/* Liste de la carte : structures, points et 15 dernieres saisies, en cache (cle L), refaite apres chaque ecriture.
   v : version de la liste ; le site renvoie celle qu'il a, et si rien n'a change la reponse ne contient que same. */
function listData_() {
  return cached_('L', function () {
    const sh = sheet_('Historique'), lr = sh.getLastRow(), k = Math.min(15, Math.max(0, lr - 1));
    return {
      v: Utilities.getUuid().replace(/-/g, '').slice(0, 10), structures: structures_(), points: points_(),
      recent: k ? sh.getRange(lr - k + 1, 1, k, 11).getValues().reverse() : []
    };
  });
}

function list_(u, req) {
  const d = listData_();
  const out = { now: Date.now(), war: war_(), v: d.v, api: API_V };
  if (req && req.v && String(req.v) === d.v) { out.same = true; return out; }
  out.structures = d.structures.map(function (s) { return strPub_(s, u); });
  out.recent = d.recent.map(histPub_);
  out.points = d.points.map(function (p) { return strPub_(p); });
  return out;
}

function structures_() {
  return rows_('Structures').map(function (r, i) { return strObj_(r, i + 2); }).filter(function (s) { return s.id; });
}

function strObj_(r, row) {
  return {
    row: row, id: String(r[0]), type: String(r[1]), name: String(r[2]), note: String(r[3]), region: String(r[4]),
    x: Number(r[5]) || 0, y: Number(r[6]) || 0, msup: Number(r[7]) || 0, conso: Number(r[8]) || 0,
    updatedAt: ms_(r[9]), updatedBy: String(r[10] || ''), createdAt: ms_(r[11]), createdBy: String(r[12] || ''),
    range: r[13] === '' || r[13] === undefined ? null : Number(r[13]), apiKey: String(r[14] || '')
  };
}

// u : compte qui demande, ajoute mine (structure qu'il peut modifier, deplacer et supprimer sans etre admin)
function strPub_(s, u) {
  const o = {};
  Object.keys(s).forEach(function (k) { if (k !== 'row') o[k] = k === 'updatedBy' || k === 'createdBy' ? who_(s[k]) : s[k]; });
  if (u) o.mine = mine_(u, s);
  return o;
}

/* Structure posee a la main par ce compte : cree_par garde son e-mail (affiche avec son pseudo actuel). */
function mine_(u, s) {
  return !s.apiKey && String(s.createdBy).toLowerCase() === u.email;
}

function own_(u, s) {
  if (u.role !== 'admin' && !mine_(u, s)) throw new Error('forbidden');
  return s;
}

function findStr_(id) {
  const all = structures_();
  for (let i = 0; i < all.length; i++) if (all[i].id === String(id)) return all[i];
  throw new Error('not_found');
}

function writeStr_(s) {
  dirty_('L');
  sheet_('Structures').getRange(s.row, 1, 1, HEAD.Structures.length).setValues([strRow_(s)]);
}

function strRow_(s) {
  return [s.id, s.type, safe_(s.name), safe_(s.note), safe_(s.region), s.x, s.y, s.msup, s.conso,
    s.updatedAt ? new Date(s.updatedAt) : '', safe_(s.updatedBy), s.createdAt ? new Date(s.createdAt) : '', safe_(s.createdBy),
    s.range === null || s.range === undefined ? '' : s.range, safe_(s.apiKey || '')];
}

function est_(s, now) {
  if (!s.updatedAt || !s.conso) return s.msup;
  return Math.max(0, s.msup - s.conso * (now - s.updatedAt) / 36e5);
}

function update_(u, req) {
  const v = vals_(req);
  return locked_(function () { return apply_(u, findStr_(req.id), v); });
}

function vals_(req) {
  const hasM = req.msup !== undefined && req.msup !== null && req.msup !== '';
  const hasC = req.conso !== undefined && req.conso !== null && req.conso !== '';
  if (!hasM && !hasC) throw new Error('no_change');
  return { hasM: hasM, hasC: hasC, m: hasM ? num_(req.msup, 0, 1e6) : 0, c: hasC ? num_(req.conso, 0, 1e5) : 0 };
}

function apply_(u, s, v) {
  const now = Date.now();
  const known = s.updatedAt > 0;
  const before = est_(s, now);
  let added = '';
  if (v.hasM) {
    const diff = v.m - before;
    if (known) added = diff > Math.max(5, before * 0.02) ? diff : 0;
    s.msup = Math.round(v.m);
  } else {
    s.msup = Math.round(before);
  }
  if (v.hasC) s.conso = Math.round(v.c * 10) / 10;
  s.updatedAt = now;
  s.updatedBy = u.pseudo || u.email;
  writeStr_(s);
  log_(u, s, v.hasM ? 'stock' : 'conso', known ? before : '', added);
  return strPub_(s, u);
}

/* Premiere saisie d'un membre sur un hotel de ville, une relique ou une safe house de la carte de guerre :
   cree la structure liee a l'icone (cle_api), puis enregistre le stock et la conso. */
function link_(u, req) {
  if (LINKS.indexOf(req.type) < 0) throw new Error('invalid_type');
  const key = str_(req.apiKey, 3, 120);
  const v = vals_(req);
  if (!v.hasM || !v.hasC) throw new Error('no_change');
  const name = str_(req.name, 1, 60);
  const region = str_(req.region, 0, 60);
  const x = Math.round(num_(req.x, 0, 1e6));
  const y = Math.round(num_(req.y, 0, 1e6));
  return locked_(function () {
    dirty_('L');
    let s = structures_().filter(function (o) { return o.apiKey === key; })[0];
    if (!s) {
      const now = Date.now();
      s = {
        id: 'S' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), type: req.type, name: name, note: '',
        region: region, x: x, y: y, msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: u.pseudo || u.email,
        range: null, apiKey: key
      };
      const sh = sheet_('Structures');
      sh.appendRow(strRow_(s));
      s.row = sh.getLastRow();
      log_(u, s, 'create', '', '');
    }
    return apply_(u, s, v);
  });
}

function create_(u, req) {
  if ((u.role === 'admin' ? TYPES : MAKE).indexOf(req.type) < 0) throw new Error('invalid_type');
  const name = str_(req.name, 1, 60);
  const note = str_(req.note, 0, 500);
  const region = str_(req.region, 0, 60);
  const x = Math.round(num_(req.x, 0, 1e6));
  const y = Math.round(num_(req.y, 0, 1e6));
  return locked_(function () {
    dirty_('L');
    const now = Date.now();
    const s = {
      id: 'S' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), type: req.type, name: name, note: note,
      region: region, x: x, y: y, msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: u.email,
      range: req.type === 'tunnel' ? range_(req.range) : null, apiKey: ''
    };
    sheet_('Structures').appendRow(strRow_(s));
    log_(u, s, 'create', '', '');
    return strPub_(s, u);
  });
}

function edit_(u, req) {
  const name = str_(req.name, 1, 60);
  const note = str_(req.note, 0, 500);
  const type = req.type && (u.role === 'admin' ? TYPES : MAKE).indexOf(req.type) >= 0 ? req.type : null;
  return locked_(function () {
    const s = own_(u, findStr_(req.id));
    s.name = name;
    s.note = note;
    if (type && !s.apiKey) s.type = type;
    if (s.type === 'tunnel' && req.range !== undefined) s.range = range_(req.range);
    if (s.type !== 'tunnel') s.range = null;
    writeStr_(s);
    log_(u, s, 'edit', '', '');
    return strPub_(s, u);
  });
}

// une structure (id) ou plusieurs au meme endroit (ids : fusion, deplacement d'un groupe) en un seul appel ; tout ou rien
function move_(u, req) {
  const x = Math.round(num_(req.x, 0, 1e6));
  const y = Math.round(num_(req.y, 0, 1e6));
  const region = str_(req.region, 0, 60);
  const many = Array.isArray(req.ids);
  const ids = many ? req.ids.map(String).filter(function (id, i, a) { return a.indexOf(id) === i; }) : [String(req.id)];
  if (!ids.length || ids.length > 50) throw new Error('invalid_text');
  return locked_(function () {
    const all = structures_();
    const list = ids.map(function (id) {
      const s = all.filter(function (o) { return o.id === id; })[0];
      if (!s) throw new Error('not_found');
      own_(u, s);
      if (s.apiKey) throw new Error('forbidden');
      return s;
    });
    const out = list.map(function (s) {
      s.x = x;
      s.y = y;
      s.region = region;
      writeStr_(s);
      log_(u, s, 'move', '', '');
      return strPub_(s, u);
    });
    return many ? out : out[0];
  });
}

function delete_(u, req) {
  return locked_(function () {
    dirty_('L');
    const s = own_(u, findStr_(req.id));
    sheet_('Structures').deleteRow(s.row);
    log_(u, s, 'delete', '', '');
    return true;
  });
}

function range_(v) {
  if (v === undefined || v === null || v === '') return 100;
  return Math.round(num_(v, 0, 100));
}

/* ---------- Points : réserves MSUP et marquages de la carte ---------- */
function points_() {
  return rows_('Points').map(function (r, i) {
    return {
      row: i + 2, id: String(r[0]), kind: String(r[1]), name: String(r[2]), note: String(r[3]), region: String(r[4]),
      x: Number(r[5]) || 0, y: Number(r[6]) || 0, color: String(r[7] || ''), apiKey: String(r[8] || ''),
      reserve: r[9] === true || String(r[9]).toUpperCase() === 'TRUE', createdAt: ms_(r[10]), createdBy: String(r[11] || '')
    };
  }).filter(function (p) { return p.id; });
}

function pointRow_(p) {
  return [p.id, p.kind, safe_(p.name), safe_(p.note), safe_(p.region), p.x, p.y, p.color, safe_(p.apiKey), p.reserve,
    p.createdAt ? new Date(p.createdAt) : '', safe_(p.createdBy)];
}

function color_(v) {
  const c = String(v || '').trim();
  if (c && !/^#[0-9a-fA-F]{6}$/.test(c)) throw new Error('invalid_text');
  return c.toLowerCase();
}

function findPoint_(id) {
  const all = points_();
  for (let i = 0; i < all.length; i++) if (all[i].id === String(id)) return all[i];
  throw new Error('not_found');
}

function pointCreate_(u, req) {
  if (req.kind !== 'reserve' && req.kind !== 'api') throw new Error('invalid_type');
  const p = {
    kind: req.kind, name: str_(req.name, req.kind === 'reserve' ? 1 : 0, 60), note: str_(req.note, 0, 500), region: str_(req.region, 0, 60),
    x: Math.round(num_(req.x, 0, 1e6)), y: Math.round(num_(req.y, 0, 1e6)), color: color_(req.color),
    apiKey: req.kind === 'api' ? str_(req.apiKey, 3, 120) : '', reserve: req.kind === 'reserve' ? true : req.reserve === true
  };
  return locked_(function () {
    if (p.kind === 'api') {
      const dup = points_().filter(function (x) { return x.apiKey === p.apiKey; })[0];
      if (dup) throw new Error('duplicate');
    }
    const now = Date.now();
    p.id = 'P' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36);
    p.createdAt = now;
    p.createdBy = u.pseudo || u.email;
    dirty_('L');
    sheet_('Points').appendRow(pointRow_(p));
    return strPub_(p);
  });
}

function pointEdit_(u, req) {
  return locked_(function () {
    const p = findPoint_(req.id);
    if (req.name !== undefined) p.name = str_(req.name, p.kind === 'reserve' ? 1 : 0, 60);
    if (req.note !== undefined) p.note = str_(req.note, 0, 500);
    if (req.color !== undefined) p.color = color_(req.color);
    if (req.reserve !== undefined && p.kind === 'api') p.reserve = req.reserve === true;
    if (req.x !== undefined && req.y !== undefined) {
      p.x = Math.round(num_(req.x, 0, 1e6));
      p.y = Math.round(num_(req.y, 0, 1e6));
      p.region = str_(req.region, 0, 60);
    }
    dirty_('L');
    sheet_('Points').getRange(p.row, 1, 1, 12).setValues([pointRow_(p)]);
    return strPub_(p);
  });
}

function pointDelete_(u, req) {
  return locked_(function () {
    const p = findPoint_(req.id);
    dirty_('L');
    sheet_('Points').deleteRow(p.row);
    return true;
  });
}

/* ---------- Historique ---------- */
function log_(u, s, action, before, added) {
  dirty_('L');
  sheet_('Historique').appendRow([new Date(), u.email, safe_(u.pseudo), s.id, safe_(s.name), action,
    before === '' ? '' : Math.round(before), s.msup, s.conso, added === '' ? '' : Math.round(added), war_().n]);
}

function histPub_(r) {
  const who = names_()[String(r[1]).toLowerCase()] || who_(r[2]) || '?';
  return [ms_(r[0]), who, String(r[3]), String(r[4]), String(r[5]), r[6] === '' ? null : Number(r[6]),
    Number(r[7]) || 0, Number(r[8]) || 0, r[9] === '' ? null : Number(r[9]), Number(r[10]) || 0];
}

function history_() {
  const w = war_().n;
  return rows_('Historique').filter(function (r) { return Number(r[10]) === w; }).map(histPub_);
}

/* ---------- Guerre ---------- */
function war_() {
  return { n: Number(getConfig_('guerre') || 0), active: String(getConfig_('guerre_active')) === 'true', start: ms_(getConfig_('guerre_debut')),
    faction: String(getConfig_('faction') || 'W') === 'C' ? 'C' : 'W' };
}

// faction du regiment (W = Warden, C = Colonial) : les todolists ne proposent que ses objets
function setFaction_(req) {
  const f = String(req.faction || '');
  if (f !== 'W' && f !== 'C') throw new Error('invalid_text');
  return locked_(function () { setConfig_('faction', f); return war_(); });
}

function warStart_(req) {
  const n = Math.round(num_(req.n, 1, 1e6));
  const f = String(req.faction || '');
  if (f && f !== 'W' && f !== 'C') throw new Error('invalid_text');
  return locked_(function () {
    if (war_().active) throw new Error('war_active');
    if (f) setConfig_('faction', f);
    setConfig_('guerre', n);
    setConfig_('guerre_active', true);
    setConfig_('guerre_debut', new Date());
    return war_();
  });
}

function warEnd_() {
  return locked_(function () {
    const w = war_();
    if (!w.active) throw new Error('war_inactive');
    dirty_('L', 'TK', 'TT');
    const ss = ss_();
    ['Structures', 'Historique', 'Points', 'Tech', 'TechTiers'].forEach(function (n) {
      let name = 'Guerre ' + w.n + ' - ' + n;
      let k = 2;
      while (ss.getSheetByName(name)) name = 'Guerre ' + w.n + ' - ' + n + ' (' + (k++) + ')';
      sheet_(n).copyTo(ss).setName(name);
      const sh = sheet_(n);
      if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    });
    setConfig_('guerre_active', false);
    return war_();
  });
}

/* ---------- Scanner tech : releves partages ----------
   Onglet Tech : un releve par ligne (avancement d'une tech mesure sur une capture par le site), visible par tous les membres.
   arbre : armes (armes et structures) ou vehicules ; tier : ligne de l'arbre en jeu (1 = T1) ; pct : avancement, carre plein = 99.
   Chaque membre supprime ses releves, un admin les supprime tous. Fin de guerre : copie dans « Guerre N - Tech », puis vide. */
const TECH_TREES = ['armes', 'vehicules'];
const TECH_TIERS = 30; // tier le plus haut accepte (le site en propose moins)

function tech_(u, a, req) {
  switch (a) {
    case 'techList': return techList_(u);
    case 'techSave': return techSave_(u, req);
    case 'techDelete': return techDelete_(u, req);
    case 'techTier': return techTier_(u, req);
  }
  throw new Error('unknown_action');
}

function techRows_() {
  return rows_('Tech').map(function (r, i) {
    return {
      row: i + 2, id: String(r[0]), at: ms_(r[1]), email: String(r[2] || '').toLowerCase(), pseudo: String(r[3] || ''),
      tree: String(r[4] || ''), tier: Number(r[5]) || 0, pct: Number(r[6]) || 0, done: Number(r[7]) || 0, total: Number(r[8]) || 0, war: Number(r[9]) || 0
    };
  }).filter(function (x) { return x.id; });
}

// qui : nom actuel sur le serveur (celui du releve s'il a quitte l'appli) ; mine : le membre peut le supprimer
function techPub_(x, u) {
  return {
    id: x.id, at: x.at, who: names_()[x.email] || x.pseudo || '?', tree: x.tree, tier: x.tier, pct: x.pct, done: x.done, total: x.total,
    mine: x.email === u.email
  };
}

// releves de la guerre en cours (onglet Tech en cache, cle TK) et techs de chaque tier (onglet TechTiers, cle TT)
function techList_(u) {
  const w = war_();
  const rows = cached_('TK', techRows_);
  return { now: Date.now(), war: w, rows: rows.filter(function (x) { return x.war === w.n; }).map(function (x) { return techPub_(x, u); }),
    tiers: techTiers_(u, cached_('TT', techTierRows_)), pk: true };
}

function techSave_(u, req) {
  const tree = String(req.tree || '');
  if (TECH_TREES.indexOf(tree) < 0) throw new Error('invalid_text');
  const tier = Math.round(num_(req.tier, 1, TECH_TIERS));
  const pct = Math.round(num_(req.pct, 0, 100) * 1000) / 1000;
  const total = Math.round(num_(req.total, 1, 1e5));
  const done = Math.round(num_(req.done, 0, total) * 10) / 10;
  return locked_(function () {
    const now = Date.now();
    const x = {
      id: 'K' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), at: now, email: u.email, pseudo: u.pseudo,
      tree: tree, tier: tier, pct: pct, done: done, total: total, war: war_().n
    };
    dirty_('TK');
    sheet_('Tech').appendRow([x.id, new Date(now), x.email, safe_(x.pseudo), x.tree, x.tier, x.pct, x.done, x.total, x.war]);
    return techPub_(x, u);
  });
}

// supprimer un releve : le sien, ou n'importe lequel pour un admin
function techDelete_(u, req) {
  return locked_(function () {
    const x = techRows_().filter(function (r) { return r.id === String(req.id || ''); })[0];
    if (!x) throw new Error('not_found');
    if (x.email !== u.email && u.role !== 'admin') throw new Error('forbidden');
    dirty_('TK');
    sheet_('Tech').deleteRow(x.row);
    return true;
  });
}

/* ---------- Scanner tech : arbre de la guerre (ce que debloque chaque tier) ----------
   Onglet TechTiers : une ligne par tier renseigne : guerre, arbre, tier, techs (identifiants ETechID du jeu separes par des virgules,
   ex. UnlockATRPG ; noms et icones dans data/tech.json du site), qui et quand, proto (P.KIT : la tech a gauche du trait dans le jeu,
   craftable avec un kit prototype pendant la recherche ; une des techs du tier, ou vide). L'ordre des techs dans l'arbre change a chaque guerre :
   un membre renseigne un tier encore vide (le site le lui demande quand il enregistre un releve du tier en cours), un admin modifie tous
   les tiers. Une tech n'est que dans un tier : celle qu'un admin place quitte les autres tiers ; un membre ne prend pas une tech deja placee.
   Proto : choisi par un admin (page Admin du site) ; garde tant qu'il reste dans le tier quand il n'est pas envoye (ancien site, membre).
   Fin de guerre : copie dans « Guerre N - TechTiers », puis vide. Cache : cle TT. */
const TECH_IDS = 40; // techs au plus par tier
const TECH_ID_RE = /^Unlock[A-Za-z0-9_]{1,60}$/;

function techTierRows_() {
  return rows_('TechTiers').map(function (r, i) {
    return {
      row: i + 2, war: Number(r[0]) || 0, tree: String(r[1] || ''), tier: Number(r[2]) || 0,
      techs: String(r[3] || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return TECH_ID_RE.test(x); }),
      email: String(r[4] || '').toLowerCase(), pseudo: String(r[5] || ''), at: ms_(r[6]), proto: String(r[7] || '').trim()
    };
  }).filter(function (x) { return x.war && x.tier; }).map(function (x) {
    if (x.techs.indexOf(x.proto) < 0) x.proto = ''; // proto : une des techs du tier
    return x;
  });
}

// tiers renseignes de la guerre en cours ; mine : renseigne par ce membre
function techTiers_(u, rows) {
  const w = war_().n;
  return rows.filter(function (x) { return x.war === w && x.techs.length; }).map(function (x) {
    return { tree: x.tree, tier: x.tier, techs: x.techs, proto: x.proto, who: names_()[x.email] || x.pseudo || '?', at: x.at, mine: x.email === u.email };
  });
}

// techs d'un tier : un membre renseigne un tier vide, un admin modifie tous les tiers (liste vide : tier vide) ; renvoie tous les tiers de la guerre
// proto (facultatif) : une des techs envoyees, ou '' pour aucun ; absent : celui du tier est garde s'il y reste
function techTier_(u, req) {
  const tree = String(req.tree || '');
  if (TECH_TREES.indexOf(tree) < 0) throw new Error('invalid_text');
  const tier = Math.round(num_(req.tier, 1, TECH_TIERS));
  if (!Array.isArray(req.techs) || req.techs.length > TECH_IDS) throw new Error('invalid_text');
  const ids = [];
  req.techs.forEach(function (x) {
    x = String(x || '');
    if (!TECH_ID_RE.test(x)) throw new Error('invalid_text');
    if (ids.indexOf(x) < 0) ids.push(x);
  });
  const admin = u.role === 'admin';
  if (!admin && !ids.length) throw new Error('invalid_text');
  const sent = req.proto !== undefined && req.proto !== null;
  const proto = sent ? String(req.proto) : '';
  if (proto && (!TECH_ID_RE.test(proto) || ids.indexOf(proto) < 0)) throw new Error('invalid_text');
  return locked_(function () {
    const w = war_().n;
    const all = techTierRows_().filter(function (x) { return x.war === w; });
    const cur = all.filter(function (x) { return x.tree === tree && x.tier === tier; });
    const others = all.filter(function (x) { return !(x.tree === tree && x.tier === tier); });
    if (!admin && cur.some(function (x) { return x.techs.length; })) throw new Error('tier_taken');
    let keep = ids;
    if (!admin) {
      const used = {};
      others.forEach(function (x) { x.techs.forEach(function (id) { used[id] = true; }); });
      keep = ids.filter(function (id) { return !used[id]; });
      if (!keep.length) throw new Error('tech_taken');
    }
    const pk = sent ? (keep.indexOf(proto) < 0 ? '' : proto) : (cur.length && keep.indexOf(cur[0].proto) >= 0 ? cur[0].proto : '');
    dirty_('TT');
    const sh = sheet_('TechTiers'), del = [];
    if (admin) others.forEach(function (x) {
      const rest = x.techs.filter(function (id) { return keep.indexOf(id) < 0; });
      if (rest.length === x.techs.length) return;
      if (rest.length) {
        sh.getRange(x.row, 4).setValue(rest.join(','));
        if (x.proto && rest.indexOf(x.proto) < 0) sh.getRange(x.row, 8).setValue(''); // son proto est parti avec la tech
      } else del.push(x.row);
    });
    if (cur.length) {
      cur.slice(1).forEach(function (x) { del.push(x.row); }); // doublon (ligne ajoutee a la main) : la premiere garde le tier
      if (keep.length) sh.getRange(cur[0].row, 4, 1, 5).setValues([[keep.join(','), u.email, safe_(u.pseudo), new Date(), pk]]);
      else del.push(cur[0].row);
    } else if (keep.length) {
      sh.appendRow([w, tree, tier, keep.join(','), u.email, safe_(u.pseudo), new Date(), pk]);
    }
    del.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    return { tiers: techTiers_(u, techTierRows_()), pk: true };
  });
}

/* ---------- Mot du jour : mots et classement (mini-jeu de l'accueil, js/mot.js du site) ----------
   Onglet Mots : une ligne par jour (date de Paris), le mot du mode Foxhole puis celui du mode Normal, en francais, anglais, chinois et pinyin.
   Rempli tout seul une seule fois avec la liste du site (data/mots.json) : les jours deja joues gardent leur mot, la suite est tiree au hasard.
   Ensuite seul cet onglet compte : un mot se change a la main, a tout moment (celui du jour : qui l'a deja joue recommence). Case vide : pas de mot
   dans cette langue. Jour sans ligne ou sans mot : un mot de la liste, a tour de role, le jeu ne s'arrete jamais.
   Onglet MotsScores : une ligne par partie finie. Une partie par compte, par mode et par jour : la premiere recue compte. Points : 6 pour un mot
   trouve au premier essai, un de moins par essai en plus, 0 si le mot n'est pas trouve. Garde d'une guerre a l'autre ; une ligne supprimee a la main
   retire la partie du classement. Un membre ne recoit le classement d'un jour qu'apres avoir fini sa partie de ce jour, dans le meme mode.
   Mode Normal : tout le serveur Discord ; mode Foxhole : ceux qui ont acces a la partie Foxhole (30 decembre 2026).
   Le lendemain a midi, le bot annonce le classement de la veille sur Discord (Worker krgg-api, qui le demande par motVeille).
   Cache : MT (mots d'hier, d'aujourd'hui et de demain), MO (parties des 2 dernieres semaines et statistiques de chaque joueur). */
const MOT_MODES = ['foxhole', 'normal'];
const MOT_ESSAIS = 6;
function motModes_(u) { return MOT_MODES.filter(function (m) { return m === 'normal' || aJeu_(u, m); }); }

function mot_(u, a, req) {
  switch (a) {
    case 'motJour': return motJour_(u);
    case 'motFin': return motFin_(u, req);
    case 'motVoir': return motVoir_(u, req);
  }
  throw new Error('unknown_action');
}

// jours comptes depuis le 1er janvier 1970 ; aujourd'hui : a Paris
function motAuj_() { return Date.parse(Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd')) / 864e5; }
function motTexte_(j) { return new Date(j * 864e5).toISOString().slice(0, 10); }
// jour d'une cellule : date (minuit dans le fuseau du Sheet) ou texte AAAA-MM-JJ, JJ/MM/AAAA
function motDate_(v) {
  if (v instanceof Date) return Math.floor((v.getTime() + 432e5) / 864e5);
  const a = /^(\d{4})-(\d\d?)-(\d\d?)/.exec(String(v)), b = /^(\d\d?)\/(\d\d?)\/(\d{4})/.exec(String(v));
  return a ? Date.UTC(a[1], a[2] - 1, a[3]) / 864e5 : b ? Date.UTC(b[3], b[2] - 1, b[1]) / 864e5 : 0;
}

// onglet Mots vide : rempli avec la liste du site, une ligne par jour depuis le premier jour du jeu ; renvoie ses lignes
function motsRemplir_() {
  const deja = rows_('Mots');
  return deja.length ? deja : locked_(function () {
    const vu = rows_('Mots'); // rempli par un autre appel pendant l'attente du verrou
    if (vu.length) return vu;
    const M = JSON.parse(UrlFetchApp.fetch(site_() + 'data/mots.json').getContentText());
    const debut = Date.parse(M.debut) / 864e5, faits = Math.max(0, motAuj_() - debut + 1), n = Math.max(M.foxhole.length, M.normal.length);
    const F = motsOrdre_(M.foxhole, faits, n), N = motsOrdre_(M.normal, faits, n);
    const out = F.map(function (w, i) { return [motTexte_(debut + i)].concat(w, N[i]); });
    const sh = sheet_('Mots');
    dirty_('MT');
    sh.getRange(1, 1, 1, HEAD.Mots.length).setFontWeight('bold');
    sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy');
    sh.getRange(2, 2, sh.getMaxRows() - 1, HEAD.Mots.length - 1).setNumberFormat('@'); // texte : « vrai » reste un mot
    sh.getRange(2, 1, n, HEAD.Mots.length).setValues(out);
    return out;
  });
}
// n mots de la liste L : les k premiers (jours deja joues) dans l'ordre, les autres au hasard, puis d'autres tours (un mot ne revient pas avant la moitie d'un tour)
function motsOrdre_(L, k, n) {
  const hasard = function (a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  };
  let out = L.slice(0, k).concat(hasard(L.slice(k)));
  while (out.length < n) {
    const tour = out.slice(-L.length), m = L.length >> 1;
    out = out.concat(hasard(tour.slice(0, m)), hasard(tour.slice(m)));
  }
  return out.slice(0, n);
}

// { jour: { foxhole: [francais, anglais, chinois, pinyin], normal: [...] } } pour hier, aujourd'hui et demain
function motsJours_() {
  return cached_('MT', function () {
    const auj = motAuj_(), par = {}, tous = {}, out = {};
    MOT_MODES.forEach(function (m) { par[m] = {}; tous[m] = []; });
    motsRemplir_().forEach(function (r) {
      const j = motDate_(r[0]);
      MOT_MODES.forEach(function (m, i) {
        const w = r.slice(1 + i * 4, 5 + i * 4).map(function (v) { return String(v).trim(); });
        if (w[0].length < 2 && w[1].length < 2) return;
        tous[m].push(w);
        if (!par[m][j]) par[m][j] = w;
      });
    });
    [auj - 1, auj, auj + 1].forEach(function (j) {
      out[j] = {};
      MOT_MODES.forEach(function (m) { out[j][m] = par[m][j] || tous[m][j % tous[m].length] || null; });
    });
    return out;
  });
}

// j : parties des 2 dernieres semaines ; s : par mode et par compte, parties, trouvees, serie en cours, record, trouvees par nombre d'essais,
// jour de la derniere trouvee, points
function motScores_() {
  return cached_('MO', function () {
    const min = motAuj_() - 14, out = { j: [], s: { foxhole: {}, normal: {} } }, vu = {};
    rows_('MotsScores').map(function (r) {
      return { at: ms_(r[0]), c: String(r[1]).toLowerCase(), m: String(r[3]), d: motDate_(r[4]), l: String(r[5]), n: Number(r[6]), pt: Number(r[7]) || 0, g: String(r[8]) };
    }).filter(function (x) {
      return x.c && out.s[x.m] && x.d && x.n >= 1 && x.n <= MOT_ESSAIS;
    }).sort(function (a, b) { return a.d - b.d || a.at - b.at; }).forEach(function (x) {
      const k = [x.c, x.m, x.d].join('|'), S = out.s[x.m];
      if (vu[k]) return; // deux lignes pour le meme jour : la premiere compte
      vu[k] = true;
      const s = S[x.c] = S[x.c] || { p: 0, g: 0, s: 0, r: 0, h: [0, 0, 0, 0, 0, 0], v: 0, pt: 0 };
      s.p++;
      s.pt += x.pt;
      if (x.pt) { s.g++; s.h[x.n - 1]++; s.s = s.v === x.d - 1 ? s.s + 1 : 1; s.v = x.d; s.r = Math.max(s.r, s.s); } else s.s = 0;
      if (x.d >= min) out.j.push(x);
    });
    return out;
  });
}

// partie finie par ce membre ce jour-la (l : langue, g : essais, f : 1 trouve, 2 rate), ou null ; statistiques du membre dans un mode, ou null
function motMien_(D, u, m, d) {
  const x = D.j.filter(function (y) { return y.c === u.email && y.m === m && y.d === d; })[0];
  return x ? { l: x.l, g: x.g.split(' '), f: x.pt ? 1 : 2 } : null;
}
function motStats_(D, u, m) {
  const s = D.s[m][u.email];
  return s ? { p: s.p, g: s.g, s: s.s, r: s.r, h: s.h, v: s.v } : null;
}

// mots du jour, et dans chaque mode ouvert au compte la partie deja finie (sur un autre appareil) avec ses statistiques
function motJour_(u) {
  const d = motAuj_(), D = motScores_(), W = motsJours_()[d], out = { day: d, w: {}, mine: {}, s: {} };
  motModes_(u).forEach(function (m) { out.w[m] = W[m]; out.mine[m] = motMien_(D, u, m, d); out.s[m] = motStats_(D, u, m); });
  return out;
}

// partie finie, aujourd'hui ou hier (finie juste apres minuit, ou envoyee plus tard) ; renvoie le classement
function motFin_(u, req) {
  const m = motMode_(req, u), d = motJourOk_(req), l = String(req.lg || ''), g = req.g, ok = req.ok === true;
  if (['fr', 'en', 'zh'].indexOf(l) < 0 || !Array.isArray(g) || g.length < (ok ? 1 : MOT_ESSAIS) || g.length > MOT_ESSAIS) throw new Error('invalid_text');
  if (g.some(function (x) { return typeof x !== 'string' || !/^[a-z]{2,20}$/.test(x) || x.length !== g[0].length; })) throw new Error('invalid_text');
  locked_(function () {
    // relu dans le Sheet : les parties d'hier et d'aujourd'hui sont dans les dernieres lignes
    const sh = sheet_('MotsScores'), n = Math.min(500, sh.getLastRow() - 1);
    if (n > 0 && sh.getRange(sh.getLastRow() - n + 1, 1, n, 5).getValues().some(function (r) {
      return String(r[1]).toLowerCase() === u.email && String(r[3]) === m && motDate_(r[4]) === d;
    })) return;
    dirty_('MO');
    sh.appendRow([new Date(), u.email, safe_(u.pseudo), m, "'" + motTexte_(d), l, g.length, ok ? MOT_ESSAIS + 1 - g.length : 0, "'" + g.join(' ')]);
  });
  return motVoir_(u, { mode: m, day: d });
}

// partie du membre, ses statistiques et, s'il a fini, le classement (4e valeur de chaque ligne : 1 pour lui)
function motVoir_(u, req) {
  const m = motMode_(req, u), d = motJourOk_(req), D = motScores_(), out = { mine: motMien_(D, u, m, d), s: motStats_(D, u, m) };
  if (!out.mine) return out;
  const r = motRangs_(D, m, d, function (c) { return c === u.email ? 1 : 0; });
  out.d = r.d; out.w = r.w; out.t = r.t;
  return out;
}

// annonce Discord de midi (Worker krgg-api, cle LOGI_KEY, sans session) : la veille, dans chaque mode, le mot (w), le classement du jour (d) et les
// 10 premiers de la semaine et du total (s, t) ; 4e valeur de chaque ligne : cle du compte (d:<id Discord>)
function motVeille_(req) {
  const key = logiKey_();
  if (!key || String(req.key || '').trim() !== key) throw new Error('forbidden');
  prefetch_('', 'motVeille');
  const d = motAuj_() - 1, D = motScores_(), w = motsJours_()[d], out = { day: motTexte_(d), m: {} };
  MOT_MODES.forEach(function (m) {
    const r = motRangs_(D, m, d, function (c) { return c; });
    out.m[m] = { w: w[m], d: r.d, s: r.w.slice(0, 10), t: r.t.slice(0, 10) };
  });
  return out;
}

// classement d'un jour (d : [nom, langue, essais ou 0 si rate, qui(compte)]), de sa semaine et de toutes les parties (w, t : [nom, points, mots trouves, qui(compte)])
function motRangs_(D, m, d, qui) {
  // noms actuels des comptes : qui a quitte le serveur, est bloque, ou n'a plus acces a Foxhole (mode Foxhole) n'est plus classe
  const nom = {};
  usersRows_().forEach(function (r, i) { const x = userObj_(r, i + 2); if (m === 'normal' ? x.role !== 'blocked' && !x.left : fox_(x)) nom[x.email] = x.pseudo || '?'; });
  const lundi = d - (d + 3) % 7, sem = {}, J = D.j.filter(function (x) { return x.m === m && nom[x.c]; }); // le jour 0 etait un jeudi
  J.forEach(function (x) {
    if (x.d < lundi || x.d > lundi + 6) return;
    const s = sem[x.c] = sem[x.c] || { pt: 0, g: 0 };
    s.pt += x.pt;
    if (x.pt) s.g++;
  });
  const points = function (S) {
    return Object.keys(S).filter(function (c) { return nom[c]; }).map(function (c) { return [nom[c], S[c].pt, S[c].g, qui(c)]; })
      .sort(function (a, b) { return b[1] - a[1] || b[2] - a[2] || (a[0].toLowerCase() < b[0].toLowerCase() ? -1 : 1); });
  };
  const jour = J.filter(function (x) { return x.d === d; }).sort(function (a, b) { return (a.pt ? a.n : 9) - (b.pt ? b.n : 9) || a.at - b.at; })
    .map(function (x) { return [nom[x.c], x.l, x.pt ? x.n : 0, qui(x.c)]; });
  return { d: jour, w: points(sem), t: points(D.s[m]) };
}
function motMode_(req, u) {
  const m = String(req.mode || '');
  if (MOT_MODES.indexOf(m) < 0) throw new Error('invalid_text');
  if (motModes_(u).indexOf(m) < 0) throw new Error('forbidden');
  return m;
}
function motJourOk_(req) {
  const auj = motAuj_();
  return Math.round(num_(req.day, auj - 1, auj));
}

/* ---------- Logistique (Cloudflare) ----------
   Stockpile all, Todolist et Commande Facilities sont sur le Worker Cloudflare krgg-api (dossier worker du repo, base D1 krgg) depuis le
   16 decembre 2026 (page Obsidian « Migration Cloudflare ») : le site lui envoie directement les actions stock*, todo* et order*
   (LOGI_API dans js/config.js). Une de ces actions qui arrive encore ici (ancien site garde par un navigateur) lui est transmise (logiForward_).
   Le Worker fait verifier la session des membres ici (action logiWho) et recoit la guerre et les comptes (cle, pseudo, role) :
   dans la reponse de logiWho, et envoyes par logiPush_ apres un changement (debut ou fin de guerre, faction, role d'un membre).
   Le bot Discord (/stock) lit les stockpiles dans le Worker (stockData_, partie « Bot Discord »).
   Cle partagee : propriete du script LOGI_KEY = secret LOGI_KEY du Worker (logiCle() la cree et l'affiche dans le journal).
   Ancien Sheet « KRGG HOME - Stockpiles » : plus lu ni ecrit, garde intact. */
const LOGI_URL = 'https://krgg-api.corentin210698c.workers.dev';
const LOGI_V = 3;                       // 2 : bascule possible (transmission au Worker) ; 3 : ancienne logistique retiree de ce script ; rendu par doGet
const LOGI_RE = /^(stock|todo|order)/;  // actions de la logistique

function logiKey_() { return prop_('LOGI_KEY'); }

// a lancer depuis l'editeur : cree la cle partagee si besoin et l'affiche (a coller dans Cloudflare : krgg-api > Variables et secrets > LOGI_KEY)
function logiCle() {
  if (!logiKey_()) propSet_('LOGI_KEY', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  Logger.log(logiKey_());
}

// session d'un membre, demandee par le Worker : cle du compte, pseudo, role (memes erreurs que les autres actions : auth, blocked...),
// guerre et comptes (noms du journal, autocompletion des pseudos)
function logiWho_(req) {
  const key = logiKey_();
  if (!key || String(req.key || '').trim() !== key) throw new Error('forbidden');
  prefetch_(req.session, 'logiWho');
  const u = auth_(req.session, DC_SYNC_MAX);
  return { key: u.email, pseudo: u.pseudo, role: u.role, war: war_(), users: logiUsers_() };
}

// comptes : [cle, pseudo, role] (role de l'appli : admin d'office par Discord, membre, en attente, bloque)
function logiUsers_() {
  return usersRows_().map(function (r, i) { return userObj_(r, i + 2); }).filter(function (x) { return x.email; })
    .map(function (x) { return [x.email, x.pseudo, x.role]; });
}

// guerre et comptes envoyes au Worker apres un changement ; Worker injoignable : il les relit au plus tard 10 min apres (logiWho)
function logiPush_() {
  const key = logiKey_();
  if (!key) return;
  try {
    const r = UrlFetchApp.fetch(LOGI_URL + '/google', { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ key: key, war: war_(), users: logiUsers_() }), muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) console.warn('Logistique (Cloudflare) : HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  } catch (e) { console.warn('Logistique (Cloudflare) : ' + e); }
}
function logiAfter_(out) { logiPush_(); return out; }

// appel de l'ancien site transmis au Worker tel quel (session comprise) : meme reponse que si le site l'avait appele lui-meme
function logiForward_(req) {
  let r;
  try { r = UrlFetchApp.fetch(LOGI_URL + '/', { method: 'post', contentType: 'text/plain', payload: JSON.stringify(req), muteHttpExceptions: true }); } catch (e) { throw new Error('network'); }
  let j = null;
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = null; }
  if (!j || typeof j !== 'object') throw new Error('network');
  if (!j.ok) throw new Error(String(j.error || 'network'));
  return j.data;
}

// appel du Worker par ce script (adresse /google, cle LOGI_KEY dans body) : donnees, ou erreur avec le message du Worker
function logiPost_(body) {
  const r = UrlFetchApp.fetch(LOGI_URL + '/google', { method: 'post', contentType: 'text/plain', payload: JSON.stringify(body), muteHttpExceptions: true });
  let j = null;
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = null; }
  if (!j || typeof j !== 'object') throw new Error('Worker : HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  if (!j.ok) throw new Error('Worker : ' + j.error);
  return j.data;
}

/* ---------- Evenements ----------
   Calendrier de la guilde (page Evenements du site) :
   - Discord : evenements de l'onglet Evenements du serveur KRGG, lus par le bot (ou par son relais, voir dcBotGet_). Relus toutes les
     EV_EVERY_MIN minutes par le declencheur evenementsSync (lancer evenementsSetup() une fois depuis l'editeur ; evenementsStop() l'arrete),
     et sans declencheur a l'ouverture de la page quand la derniere lecture date de plus de 15 min. Un evenement qui disparait de Discord
     avant son debut est annule, apres : termine. Lecture seule sur le site (il se modifie sur Discord) ; type devine d'apres le titre.
   - Site : chacun en ajoute pour ses jeux, un admin du site pour toute la guilde ; chacun modifie ou supprime les siens, un admin du jeu tous.
   - Chacun ne recoit que ce qu'il a le droit de voir (30 decembre 2026) : un evenement Discord, s'il voit son salon sur le serveur (colonne vue) ; un
     evenement du site, s'il a le jeu (colonne jeu ; « guilde » : tout le monde). Jeu d'un evenement Discord devine d'apres son salon, son titre puis
     sa description ; un admin du site peut le changer (eventGame) : le « ! » a la fin dit qu'il est choisi a la main, plus jamais redevine.
   Onglet Evenements du Sheet principal (cache EV), textes enregistres comme du texte (apostrophe invisible devant). Pas vide en fin de
   guerre : la guilde continue entre deux guerres. Le site recoit les evenements des 40 derniers jours, ceux a venir et les repetitions. */
const EV_KINDS = ['op', 'logi', 'build', 'train', 'meet', 'other'];
const EV_EVERY_MIN = 10;          // declencheur evenementsSync (1, 5, 10, 15 ou 30)
const EV_LAZY = 15 * 6e4;         // sans declencheur : relu a l'ouverture de la page si la derniere lecture date de plus de 15 min...
const EV_RETRY = 5 * 6e4;         // ... et pas plus d'un essai toutes les 5 min
const EV_PAST = 40 * 864e5;       // evenements passes envoyes au site
const EV_MAX_LEN = 7 * 864e5;     // duree maximale d'un evenement du site
const EV_AHEAD = 366 * 864e5;     // debut au plus 1 an a l'avance
const EV_STATUS = { 1: 'scheduled', 2: 'active', 3: 'completed', 4: 'cancelled' };
// type d'un evenement Discord devine d'apres son titre et sa description (francais et anglais, sans accents), dans cet ordre
const EV_GUESS = [
  ['train', /\b(entrainements?|trainings?|formations?|tutos?|tutoriels?|tutorials?|exercices?|drills?|academie|academy)\b/],
  ['meet', /\b(reunions?|meetings?|briefings?|debriefings?|debrief|ag|assemblees?|conseils?|votes?|recap|bilan)\b/],
  ['build', /\b(builds?|building|constructions?|chantiers?|bunkers?|tunnels?|fortifications?|fortif|bb)\b/],
  ['logi', /\b(logi|logis|logistique|logistics?|convois?|convoys?|ravitaillements?|ravito|supply|supplies|farm|farming|salvage|scrap|raffinerie|refinery|msup|stockpiles?)\b/],
  ['op', /\b(op|ops|ope|opes|operations?|attaques?|assauts?|offensives?|defense|defence|push|raids?|front|qrf|partisans?|combat)\b/]
];

function event_(u, a, req) {
  switch (a) {
    case 'eventList': return eventList_(u);
    case 'eventSave': return eventSave_(u, req);     // nouvel evenement du site ; modifier : son auteur ou un admin du jeu
    case 'eventDelete': return eventDelete_(u, req); // son auteur ou un admin du jeu
    case 'eventGame': return eventGame_(u, req);     // jeu d'un evenement Discord : admin du site
  }
  if (!mesJeux_(u, true).length) throw new Error('forbidden');
  if (a === 'eventSync') { eventsSync_(false); return eventList_(u); } // admins d'un jeu ou du site : relire Discord tout de suite
  throw new Error('unknown_action');
}

function evRows_() {
  return rows_('Evenements').map(function (r, i) {
    return {
      row: i + 2, id: String(r[0]), src: String(r[1]) === 'discord' ? 'discord' : 'site', title: String(r[2] || ''), desc: String(r[3] || ''),
      kind: EV_KINDS.indexOf(String(r[4])) >= 0 ? String(r[4]) : 'other', start: ms_(r[5]), end: ms_(r[6]), place: String(r[7] || ''), chan: String(r[8] || ''),
      status: String(r[9] || 'scheduled'), count: Number(r[10]) || 0, img: String(r[11] || ''), link: String(r[12] || ''), rec: String(r[13] || ''),
      createdAt: ms_(r[14]), createdBy: String(r[15] || ''), creator: String(r[16] || ''), updatedAt: ms_(r[17]), updatedBy: String(r[18] || ''),
      jeu: String(r[19] || ''), vue: String(r[20] || '')
    };
  }).filter(function (x) { return x.id; });
}

// texte : toujours enregistre comme du texte (apostrophe devant, invisible), jamais pris pour un nombre, une date ou une formule
function evTx_(s) {
  s = String(s === undefined || s === null ? '' : s);
  return s ? "'" + s : '';
}
function evRow_(x) {
  const d = function (v) { return v ? new Date(v) : ''; };
  return [x.id, x.src, evTx_(x.title), evTx_(x.desc), x.kind, d(x.start), d(x.end), evTx_(x.place), evTx_(x.chan), x.status, Number(x.count) || 0,
    evTx_(x.img), evTx_(x.link), evTx_(x.rec), d(x.createdAt), evTx_(x.createdBy), evTx_(x.creator), d(x.updatedAt), evTx_(x.updatedBy), evTx_(x.jeu), evTx_(x.vue)];
}

// jeu d'un evenement (guilde : toute la guilde) ; ligne d'avant le 30 decembre 2026, sans jeu : Foxhole
function evJeu_(x) { return x.jeu.replace('!', '') || 'foxhole'; }
// evenement visible par ce compte
function evVoit_(x, u) {
  const g = evJeu_(x);
  if (isSite_(u) || (x.src === 'site' && x.createdBy === u.email)) return true;
  if (x.src === 'discord' && x.jeu && x.vue !== '?') return vueOk_(x.vue, u);
  return g === 'guilde' ? x.src === 'site' : aJeu_(u, g); // salon Discord inconnu : ceux qui ont le jeu
}
// evenement du site modifiable par ce compte
function evEdit_(x, u) { return x.src === 'site' && (x.createdBy === u.email || isSite_(u) || adminJeu_(u, evJeu_(x))); }

// jamais d'adresse ni d'identifiant Discord : nom sur le serveur (celui enregistre si la personne n'utilise pas KRGG HOME)
function evPub_(x, u) {
  const disc = x.src === 'discord';
  let rec = null;
  if (x.rec) { try { rec = JSON.parse(x.rec); } catch (e) { rec = null; } }
  const by = who_(x.createdBy);
  return {
    id: x.id, src: x.src, title: x.title, desc: x.desc, kind: x.kind, start: x.start, end: x.end, place: x.place, voice: !!x.chan, status: x.status,
    count: disc ? x.count : null, img: x.img, rec: rec,
    url: disc ? 'https://discord.com/events/' + DC_GUILD + '/' + x.id.slice(1) : x.link,
    chanUrl: x.chan ? 'https://discord.com/channels/' + DC_GUILD + '/' + x.chan : '',
    by: !by || by === '?' ? x.creator : by, mine: !disc && x.createdBy === u.email, createdAt: x.createdAt, updatedAt: x.updatedAt,
    game: evJeu_(x), edit: evEdit_(x, u)
  };
}

function evFind_(id) {
  const x = evRows_().filter(function (o) { return o.id === String(id || ''); })[0];
  if (!x) throw new Error('not_found');
  return x;
}

function evWrite_(x) {
  const sh = sheet_('Evenements');
  if (x.row) sh.getRange(x.row, 1, 1, HEAD.Evenements.length).setValues([evRow_(x)]);
  else sh.appendRow(evRow_(x));
}

// etat de la derniere lecture de Discord (propriete EV_SYNC) : at (reussie), try (essai), ok, err, n (evenements lus), trig (par le declencheur)
function evState_() {
  let st = null;
  try { st = JSON.parse(prop_('EV_SYNC') || 'null'); } catch (e) { st = null; }
  return st && typeof st === 'object' ? st : {};
}
function evSave_(st) {
  try { propSet_('EV_SYNC', JSON.stringify(st)); } catch (e) { /* garde pour cet appel */ }
  cachePut_('ES', { st: st, on: dcBotOn_() });
  return st;
}
// le meme etat et « bot ou relais installe » (on), en cache (cle ES) : chaque page ouverte appelle eventList toutes les 4 min
function evSync_() {
  return cached_('ES', function () { return { st: evState_(), on: dcBotOn_() }; });
}

// evenements des 40 derniers jours, a venir et repetes ; sans declencheur, Discord relu ici si la derniere lecture date de plus de 15 min
function eventList_(u) {
  const now = Date.now(), sy = evSync_();
  let st = sy.st;
  if (sy.on && now - (Number(st.at) || 0) > EV_LAZY && now - (Number(st.try) || 0) > EV_RETRY) {
    try { st = eventsSync_(false); } catch (e) { console.warn('Evenements Discord : ' + e); }
  }
  const from = now - EV_PAST;
  const list = cached_('EV', evRows_).filter(function (x) { return (x.rec || Math.max(x.start, x.end) >= from) && evVoit_(x, u); });
  // can : jeux ou ce compte peut ajouter un evenement ; site : il peut changer le jeu d'un evenement Discord ; resync : relire Discord
  return {
    now: Date.now(), admin: u.role === 'admin', can: evJeux_(u), site: isSite_(u), resync: mesJeux_(u, true).length > 0,
    sync: { on: sy.on, ok: !!st.ok, at: Number(st.at) || 0, err: String(st.err || ''), n: Number(st.n) || 0, auto: now - (Number(st.trig) || 0) < 3 * EV_EVERY_MIN * 6e4 },
    events: list.map(function (x) { return evPub_(x, u); })
  };
}

// jeux pour lesquels ce compte peut ajouter un evenement
function evJeux_(u) { return mesJeux_(u).concat(isSite_(u) ? ['guilde'] : []); }

function eventSave_(u, req) {
  const g = req.game === undefined ? '' : String(req.game); // ancienne version du site : sans jeu, donc Foxhole
  const v = {
    title: str_(req.title, 2, 100), desc: str_(req.desc, 0, 1500), kind: EV_KINDS.indexOf(String(req.kind || '')) >= 0 ? String(req.kind) : 'other',
    start: Math.round(num_(req.start, 1, 1e15) / 6e4) * 6e4, end: req.end ? Math.round(num_(req.end, 1, 1e15) / 6e4) * 6e4 : 0,
    place: str_(req.place, 0, 120), link: str_(req.link, 0, 300)
  };
  if (v.link && !/^https:\/\/[^\s<>"']+$/i.test(v.link)) throw new Error('event_link');
  if (v.end && (v.end <= v.start || v.end - v.start > EV_MAX_LEN)) throw new Error('event_end');
  return locked_(function () {
    dirty_('EV');
    const now = Date.now();
    let x;
    if (req.id) {
      x = evFind_(req.id);
      if (x.src !== 'site') throw new Error('event_discord');
      if (!evEdit_(x, u) || (g && g !== evJeu_(x) && evJeux_(u).indexOf(g) < 0)) throw new Error('forbidden');
      // date changee : pas dans le passe (1 h de marge), au plus 1 an ; date gardee : un evenement passe se corrige quand meme
      if (v.start !== x.start && (v.start < now - 36e5 || v.start > now + EV_AHEAD)) throw new Error('event_date');
    } else {
      if (evJeux_(u).indexOf(g || 'foxhole') < 0) throw new Error('forbidden');
      if (v.start < now - 36e5 || v.start > now + EV_AHEAD) throw new Error('event_date');
      x = {
        row: 0, id: 'E' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), src: 'site', status: 'scheduled', count: 0, img: '', rec: '', chan: '',
        createdAt: now, createdBy: u.email, creator: u.pseudo, jeu: 'foxhole', vue: ''
      };
    }
    if (g) x.jeu = g;
    x.title = v.title; x.desc = v.desc; x.kind = v.kind; x.start = v.start; x.end = v.end; x.place = v.place; x.link = v.link;
    x.updatedAt = now; x.updatedBy = u.email;
    evWrite_(x);
    return evPub_(x, u);
  });
}

function eventDelete_(u, req) {
  return locked_(function () {
    dirty_('EV');
    const x = evFind_(req.id);
    if (x.src !== 'site') throw new Error('event_discord');
    if (!evEdit_(x, u)) throw new Error('forbidden');
    sheet_('Evenements').deleteRow(x.row);
    return true;
  });
}

// jeu d'un evenement Discord choisi a la main ; vide : redevine a la prochaine lecture
function eventGame_(u, req) {
  const g = String(req.game || '');
  if (!isSite_(u)) throw new Error('forbidden');
  if (g && g !== 'guilde') jeuId_(g);
  return locked_(function () {
    dirty_('EV');
    const x = evFind_(req.id);
    if (x.src !== 'discord') throw new Error('invalid_text');
    x.jeu = g ? g + '!' : '';
    evWrite_(x);
    return evPub_(x, u);
  });
}

/* Lecture des evenements du serveur Discord par le bot : nouveaux ajoutes, modifies mis a jour, disparus annules (avant leur debut)
   ou termines (apres). trig : appel du declencheur. Renvoie l'etat de la lecture (EV_SYNC). */
function eventsSync_(trig) {
  const st = evState_(), now = Date.now();
  st.try = now;
  if (trig) st.trig = now;
  evSave_(st);
  if (!dcBotOn_()) { st.ok = false; st.err = 'no_bot'; return evSave_(st); }
  const r = dcBotGet_('/guilds/' + DC_GUILD + '/scheduled-events?with_user_count=true');
  if (r.code !== 200 || !Array.isArray(r.json)) {
    st.ok = false; st.err = dcBlocked_(r) ? 'blocked' : dcRelayKo_(r) ? 'relay_key' : r.code === 401 || r.code === 403 ? 'auth' : 'down';
    return evSave_(st);
  }
  const list = r.json.filter(function (e) { return e && e.id; });
  const chans = salons_(evSalons_(list));
  const roles = list.some(function (e) { return /<@&\d+>/.test(e.description || ''); }) ? dcRoles_() : {};
  locked_(function () {
    dirty_('EV');
    const rows = evRows_(), by = {}, seen = {}, add = [], sh = sheet_('Evenements'), W = HEAD.Evenements.length;
    rows.forEach(function (x) { by[x.id] = x; });
    list.forEach(function (e) {
      const v = evDiscord_(e, chans, roles), old = by[v.id];
      seen[v.id] = true;
      if (old && old.jeu.indexOf('!') > 0) v.jeu = old.jeu;                          // choisi a la main par un admin du site
      if (old && old.jeu && v.vue === '?') v.vue = old.vue;                          // salons illisibles cette fois : qui voit celui-ci ne change pas
      if (!old) { v.createdAt = now; v.updatedAt = now; v.updatedBy = ''; add.push(evRow_(v)); return; }
      if (evSame_(old, v)) return;
      v.row = old.row; v.createdAt = old.createdAt; v.updatedAt = now; v.updatedBy = '';
      sh.getRange(old.row, 1, 1, W).setValues([evRow_(v)]);
    });
    rows.forEach(function (x) {
      if (x.src !== 'discord' || seen[x.id] || (x.status !== 'scheduled' && x.status !== 'active')) return;
      x.status = now < x.start ? 'cancelled' : 'completed';
      x.updatedAt = now;
      sh.getRange(x.row, 1, 1, W).setValues([evRow_(x)]);
    });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, W).setValues(add);
  });
  st.ok = true; st.err = ''; st.at = Date.now(); st.n = list.length;
  return evSave_(st);
}

// evenement Discord -> donnees de l'onglet
function evDiscord_(e, chans, roles) {
  const ch = e.channel_id ? String(e.channel_id) : '', meta = e.entity_metadata || {}, cr = e.creator || {};
  const title = String(e.name || '').slice(0, 100), desc = evMentions_(String(e.description || ''), chans, roles).slice(0, 1500);
  const sal = chans[ch] || {}, kind = evGuess_(title + ' ' + desc);
  const place = Number(e.entity_type) === 3 ? String(meta.location || '') : ch ? String(sal.n || '') : '';
  return {
    id: 'D' + String(e.id), src: 'discord', title: title, desc: desc, kind: kind,
    jeu: jeuDuTexte_(ch ? sal.n + ' ' + ((chans[sal.p] || {}).n || '') : '', title) || jeuDuTexte_('', desc) || (['op', 'logi', 'build'].indexOf(kind) >= 0 ? 'foxhole' : 'guilde'),
    vue: !ch ? '' : sal.v === undefined ? '?' : sal.v,
    start: evMs_(e.scheduled_start_time), end: evMs_(e.scheduled_end_time), place: place.slice(0, 120), chan: ch,
    status: EV_STATUS[Number(e.status)] || 'scheduled', count: Number(e.user_count) || 0,
    img: e.image ? 'https://cdn.discordapp.com/guild-events/' + String(e.id) + '/' + String(e.image) + '.png?size=600' : '',
    link: '', rec: e.recurrence_rule ? JSON.stringify(evRec_(e.recurrence_rule)) : '',
    createdBy: e.creator_id ? 'd:' + String(e.creator_id) : '', creator: String(cr.global_name || cr.username || '').slice(0, 32)
  };
}

function evMs_(v) {
  const n = v ? Date.parse(v) : 0;
  return isFinite(n) && n > 0 ? Math.round(n / 1000) * 1000 : 0;
}

// repetition Discord (recurrence_rule) : f frequence (0 annuelle, 1 mensuelle, 2 hebdomadaire, 3 quotidienne), i intervalle,
// d jours de la semaine (0 = lundi), n n-ieme jour du mois ({ n, day }), m mois, md jours du mois, e fin, c nombre de fois
function evRec_(rr) {
  return {
    f: Number(rr.frequency), i: Math.max(1, Number(rr.interval) || 1), d: Array.isArray(rr.by_weekday) ? rr.by_weekday : null,
    n: Array.isArray(rr.by_n_weekday) ? rr.by_n_weekday : null, m: Array.isArray(rr.by_month) ? rr.by_month : null,
    md: Array.isArray(rr.by_month_day) ? rr.by_month_day : null, e: evMs_(rr.end), c: Number(rr.count) || 0
  };
}

// meme contenu (dates a la seconde pres) : pas de reecriture inutile
function evSame_(a, b) {
  const s = function (v) { return Math.round((Number(v) || 0) / 1000); };
  return ['title', 'desc', 'kind', 'place', 'chan', 'status', 'img', 'rec', 'createdBy', 'creator', 'jeu', 'vue'].every(function (k) { return String(a[k] || '') === String(b[k] || ''); })
    && s(a.start) === s(b.start) && s(a.end) === s(b.end) && (Number(a.count) || 0) === (Number(b.count) || 0);
}

// mentions Discord lisibles : <@id> -> @nom (membre de KRGG HOME), <@&id> -> @role, <#id> -> #salon, emojis du serveur -> :nom: ;
// les dates <t:...> restent : le site les affiche dans le fuseau horaire de chacun
function evMentions_(s, chans, roles) {
  const N = names_();
  return s.replace(/<@!?(\d+)>/g, function (m, id) { return '@' + (N['d:' + id] || 'membre'); })
    .replace(/<@&(\d+)>/g, function (m, id) {
      const k = DC_RANKS.filter(function (x) { return x[0] === id; })[0];
      return '@' + ((roles[id] && roles[id].n) || (k && k[1]) || DC_NAMES[id] || 'role');
    })
    .replace(/<#(\d+)>/g, function (m, id) { return '#' + ((chans[id] || {}).n || 'salon'); })
    .replace(/<a?:(\w+):\d+>/g, ':$1:');
}

function evGuess_(s) {
  const f = sansAccents_(s);
  for (let i = 0; i < EV_GUESS.length; i++) if (EV_GUESS[i][1].test(f)) return EV_GUESS[i][0];
  return 'other';
}

// salons dont on a besoin : lieu des evenements vocaux, mentions #salon
function evSalons_(list) {
  const want = {};
  list.forEach(function (e) {
    if (e.channel_id) want[String(e.channel_id)] = true;
    String(e.description || '').replace(/<#(\d+)>/g, function (m, id) { want[id] = true; return m; });
  });
  return Object.keys(want);
}

/* Salons du serveur Discord, lus par le bot, gardes 6 h et relus au plus une fois par heure (max : age accepte ; un salon demande qui manque : 5 min) :
   identifiant -> n nom, p categorie, t type, v qui le voit (vueSalon_). want : salons dont on a besoin ; vide et sans max : ce qui est deja lu. */
function salons_(want, max) {
  let c = null;
  try { c = JSON.parse(cacheGet1_('dc_chans2') || 'null'); } catch (e) { c = null; }
  if (!c || typeof c !== 'object' || !c.m) c = { m: {}, at: 0 };
  if (!want.length && !max) return c.m;
  const age = Date.now() - c.at, miss = !Object.keys(c.m).length || want.some(function (id) { return !c.m[id]; });
  if (age < (miss ? 3e5 : max || 36e5)) return c.m;
  const r = dcBotGet_('/guilds/' + DC_GUILD + '/channels');
  c.at = Date.now();
  if (r.code === 200 && Array.isArray(r.json)) {
    const R = dcRoles_();
    c.m = {};
    r.json.forEach(function (x) { if (x && x.id) c.m[String(x.id)] = { n: String(x.name || ''), p: String(x.parent_id || ''), t: Number(x.type), v: vueSalon_(x, R) }; });
  }
  try { cache_().put('dc_chans2', JSON.stringify(c), 21600); } catch (e) { /* trop gros ou cache en panne : relus la prochaine fois */ }
  return c.m;
}

/* Qui voit un salon, d'apres les droits du serveur et du salon (droit « Voir le salon », comme les calcule Discord) : '' tout le serveur, '?' roles
   illisibles, sinon JSON { e 1 : tout le monde sauf d, a roles autorises, d roles refuses, b roles du serveur qui voient les salons, ma et md membres
   autorises ou refuses }. vueOk_ : ce compte le voit. */
function vueSalon_(x, R) {
  if (!R[DC_GUILD]) return '?';
  const V = {}, ex = Array.isArray(x.permission_overwrites) ? x.permission_overwrites : [];
  const add = function (k, id) { (V[k] = V[k] || []).push(id); };
  const tous = ex.filter(function (o) { return String(o.id) === DC_GUILD; })[0] || {};
  if (dcBit_(tous.allow, DC_VOIR)) V.e = 1;
  else if (!dcBit_(tous.deny, DC_VOIR)) {
    if (R[DC_GUILD].v & 1) V.e = 1;
    else Object.keys(R).forEach(function (id) { if (R[id].v & 1) add('b', id); });
  }
  ex.forEach(function (o) {
    const id = String(o.id), oui = dcBit_(o.allow, DC_VOIR), non = !oui && dcBit_(o.deny, DC_VOIR), membre = Number(o.type) === 1;
    if (id === DC_GUILD || (!oui && !non)) return;
    add(membre ? (oui ? 'ma' : 'md') : oui ? 'a' : 'd', id);
  });
  return V.e && !V.d && !V.md ? '' : JSON.stringify(V);
}
function vueOk_(v, u) {
  if (!v) return true;
  let V = null;
  try { V = JSON.parse(v); } catch (e) { return false; }
  const R = dcRoles_(), a = function (k) { return aRole_(u, V[k] || []); }, moi = function (k) { return (V[k] || []).indexOf(u.email.slice(2)) >= 0; };
  if (moi('ma') || u.roles.some(function (r) { return R[r] && R[r].v & 2; })) return true; // nomme dans le salon, ou administrateur du serveur
  return !moi('md') && (a('a') || (!a('d') && (!!V.e || a('b'))));
}

/* Declencheur : evenements Discord relus toutes les EV_EVERY_MIN minutes. Lancer evenementsSetup() une fois depuis l'editeur Apps Script
   (et apres chaque changement de EV_EVERY_MIN) ; evenementsStop() l'arrete (la page relit alors Discord a l'ouverture, 15 min au plus). */
function evenementsSetup() {
  evenementsStop();
  ScriptApp.newTrigger('evenementsSync').timeBased().everyMinutes(EV_EVERY_MIN).create();
  const st = eventsSync_(true);
  Logger.log(st.ok ? 'OK - ' + st.n + ' evenements Discord lus, puis toutes les ' + EV_EVERY_MIN + ' min'
    : 'PROBLEME - evenements Discord : ' + evErr_(st.err) + ' (le declencheur est en place et reessaiera)');
}

function evenementsStop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'evenementsSync') ScriptApp.deleteTrigger(t);
  });
}

function evenementsSync() {
  const st = eventsSync_(true);
  if (!st.ok) console.warn('Evenements Discord : ' + evErr_(st.err));
}

function evErr_(k) {
  return ({
    no_bot: 'pas de bot (DISCORD_BOT_TOKEN) ni de relais (DISCORD_RELAY)',
    blocked: 'Discord bloque le bot appele depuis le script Google (40333) : installer le relais (outils/discord-relay.js)',
    auth: 'token du bot refuse : refais Reset Token (portail Discord > Bot) et recolle-le dans DISCORD_BOT_TOKEN (ou dans le relais)',
    relay_key: 'cle du relais refusee : DISCORD_RELAY_KEY doit etre la meme phrase que RELAY_KEY dans le Worker',
    down: 'Discord ne repond pas, nouvel essai plus tard'
  })[k] || String(k || '?');
}

/* ---------- Discord : un message par hexagone (carte + liste par sous-region), mis a jour par un webhook ----------
   Installation (une fois) :
   1. Apps Script > Services (+) > Google Slides API > Ajouter : dessine les cartes. Sans ce service, les messages partent sans carte.
   2. Parametres du projet > Proprietes du script :
      DISCORD_WEBHOOK = adresse du webhook du salon (secrete : jamais sur GitHub)
      DISCORD_EMOJIS  = codes d'anciens emojis du serveur, <:krgg_tunnel:123...> etc. (facultatif)
   3. Lancer discordSetup() depuis l'editeur. discordStop() arrete les mises a jour.
   Emojis : le webhook ne peut pas utiliser ceux du bot. botSetup() fait creer par le relais les emojis du serveur msup_*
   (pastilles, dont 3 animees, et icones pixel art des structures : img/discord/msup, outils/emojis_msup.py) ; ce script les lit par le relais.
   Message (variante B choisie par Ari le 15/12/2026) : en-tete avec banniere, compteurs et « Les plus urgentes » ;
   puis par hexagone : carte, compteurs, « A ravitailler » (rouge, orange, vide, sans saisie), « Stock suffisant » par sous-region.
   Volet (demande d'Ari du 19/12/2026, composant Collapsible de Discord du 17/12/2026) : « Stock suffisant » replie dans un volet ;
   Discord le refuse (erreur 400) : ancienne mise en page (texte en petit) pendant 24 h, puis nouvel essai (propriete DISCORD_NOCOL).
   Saisie sur le site (doPost, structures modifiees) : passage rapide tout de suite (discordQuick_), cartes gardees telles quelles
   (piece jointe deja envoyee), une carte qui change est refaite par le declencheur au plus 5 min apres. Passage deja en cours :
   propriete DISCORD_AGAIN, il repasse a la fin.
   Cartes : dessinees dans la presentation Google Slides DISCORD_SLIDES (creee automatiquement en 16:9 si elle manque),
   sur les fonds img/discord/hex (outils/images_hex_discord.py). Sous-regions : lieu « Major » le plus proche (API Foxhole). */
const DISCORD_EVERY_MIN = 5; // 1, 5, 10, 15 ou 30
// adresse du site (images et liens des messages Discord, listes de mots et de lieux) : la premiere de DC_REDIRECTS, ou celle d'ou les gens se
// connectent maintenant (Config « site », ecrite par login_ au changement d'adresse)
function site_() {
  const s = String(getConfig_('site') || '');
  return DC_REDIRECTS.indexOf(s) >= 0 ? s : DC_REDIRECTS[0];
}
const DISCORD_WAR_API = 'https://war-service-live.foxholeservices.com/api';
const DISCORD_SLIDES = '1M-hrxARlM4N8aiByBsZzs7O1F5QokemsXfVVn666Y3w'; // « KRGG HOME - cartes Discord », au format des hexagones (Drive d'Ari)
const DISCORD_V = 2; // format des messages : changer ce nombre fait tout reposter
const DISCORD_BANNER = 'img/bannieres/plan-de-travail-01.jpg'; // banniere du message d'en-tete (illustration d'Ari)
const DISCORD_TXT = { title: 'MSUP', war: 'Guerre', none: 'Aucune structure suivie.', never: 'non renseigné', empty: 'vide', inf: 'illimité', last: 'Dernière saisie', more: 'suite',
  noHex: 'Hors hexagone', noSub: 'Autres', map: 'Ouvrir la carte', every: 'mis à jour toutes les {n} min', top: 'Les plus urgentes', todo: 'À ravitailler', calm: 'Stock suffisant', calmSub: 'rien d’urgent',
  see: 'Voir {hex} sur la carte' };
// etats : moins de 15 h, de 24 h, de 48 h, stock suffisant (2 a 10 jours), plus de 10 jours (or, comme sur la carte du site), vide, sans saisie
const DISCORD_ST = ['red', 'orange', 'green', 'dark', 'gold', 'empty', 'never'];
const DISCORD_LBL = { red: ['moins de 15 h'], orange: ['moins de 24 h'], green: ['moins de 48 h'], dark: ['stock suffisant'], gold: ['plus de 10 jours'], empty: ['vide', 'vides'], never: ['sans saisie'] };
const DISCORD_DOT = { red: '🔴', orange: '🟠', green: '🟣', dark: '🟣', gold: '🟡', empty: '⚫', never: '⚫' }; // sans les emojis msup_* du serveur
const DISCORD_COLOR = { red: 0xf0463a, orange: 0xf5c518, green: 0xa879ff, dark: 0x5b37b0, gold: 0xe3ae35, empty: 0x6b6560 }; // points de la carte
const DISCORD_TOP = ['gold', 'dark', 'green', 'empty', 'orange', 'red']; // points qui se touchent : le dernier par-dessus

function discordSetup() {
  discordHook_();
  discordStop();
  ScriptApp.newTrigger('discordSync').timeBased().everyMinutes(DISCORD_EVERY_MIN).create();
  discordSync(true);
  Logger.log('OK - messages Discord a jour, puis toutes les ' + DISCORD_EVERY_MIN + ' min' + (typeof Slides === 'undefined' ? ' (sans carte : ajouter le service Google Slides API)' : ''));
}

function discordStop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'discordSync') ScriptApp.deleteTrigger(t);
  });
}

/* Appelee par le declencheur (toutes les DISCORD_EVERY_MIN min), ou juste apres une saisie sur le site (discordQuick_, passage
   rapide : cartes gardees, refaites par le declencheur) : ne touche a Discord que pour les messages qui changent. */
function discordSync(e) {
  const force = e === true, quick = !!(e && e.quick === true);
  const hook = discordHook_(), p = props_();
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(quick ? 500 : 10000)) {
    if (quick) p.setProperty('DISCORD_AGAIN', String(Date.now())); // passage en cours : il repasse a la fin
    return;
  }
  const raw = p.getProperty('DISCORD_STATE') || ''; // relu une fois le verrou obtenu, comme DISCORD_AGAIN apres chaque passage
  let st = null;
  try { st = JSON.parse(raw || 'null'); } catch (x) { st = null; }
  if (!st || st.w !== hook.id) st = { w: hook.id };
  try {
    if (st.v !== DISCORD_V) { if (quick) return; discordReset_(hook, st); }
    for (let pass = 0; pass < 2; pass++) {
      const t0 = Date.now();
      discordPass_(hook, st, force && !pass, quick);
      const again = Number(p.getProperty('DISCORD_AGAIN')) || 0;
      if (again) p.deleteProperty('DISCORD_AGAIN');
      if (again < t0) break; // saisie arrivee pendant ce passage : un passage de plus
    }
  } finally {
    const s = JSON.stringify(st);
    if (st.v && s !== raw) p.setProperty('DISCORD_STATE', s); // rien n'a change, ou salon pas encore installe : rien a ecrire
    lock.releaseLock();
  }
}

// un passage ; Discord refuse le volet « Stock suffisant » (erreur 400) : ancienne mise en page pendant 24 h, puis nouvel essai
function discordPass_(hook, st, force, quick) {
  const legacy = Date.now() - (Number(prop_('DISCORD_NOCOL')) || 0) < 864e5;
  try {
    discordSend_(hook, discordBuild_(Date.now(), legacy), st, force, quick);
  } catch (err) {
    if (legacy || !/^Discord 400\b/.test(String((err && err.message) || err))) throw err;
    console.warn('Discord : volet refuse (' + String(err.message).slice(0, 160) + '), ancienne mise en page pendant 24 h');
    propSet_('DISCORD_NOCOL', String(Date.now()));
    discordSend_(hook, discordBuild_(Date.now(), true), st, force, quick);
  }
}

// saisie sur le site (structures modifiees pendant l'appel) : messages a jour tout de suite, si le salon est installe et en marche
function discordQuick_() {
  try {
    if (!prop_('DISCORD_WEBHOOK')) return;
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'discordSync'; })) return; // discordStop()
    discordSync({ quick: true });
  } catch (err) { console.warn('Discord (saisie du site) : ' + err); }
}

// ancien format (ou version changee) : on supprime les anciens messages avant de reposter
function discordReset_(hook, st) {
  (st.ids || []).concat((st.msgs || []).map(function (m) { return m.id; })).forEach(function (id) {
    discordCall_('delete', hook.url + '/messages/' + id);
  });
  delete st.ids;
  delete st.h;
  st.v = DISCORD_V;
  st.msgs = [];
  st.maps = st.maps || {};
}

function discordHook_() {
  const m = prop_('DISCORD_WEBHOOK').match(/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)/);
  if (!m) throw new Error('DISCORD_WEBHOOK absent ou invalide : Parametres du projet > Proprietes du script');
  return { id: m[1], url: 'https://discord.com/api/v10/webhooks/' + m[1] + '/' + m[2] };
}

// codes colles depuis Discord : <:krgg_tunnel:123> -> { tunnel: '<:krgg_tunnel:123>' }
// emojis : codes notes a la main (DISCORD_EMOJIS, anciens krgg_*), puis emojis du serveur msup_* lus par le relais (gardes 6 h ; 15 min s'il en manque)
function discordEmojis_() {
  const out = {};
  const raw = prop_('DISCORD_EMOJIS');
  const re = /<a?:(\w+):(\d+)>/g;
  let m;
  while ((m = re.exec(raw))) out[m[1].toLowerCase().replace(/^krgg_/, '')] = m[0];
  let list = null;
  try { list = JSON.parse(cacheGet1_('dc_msup_emo') || 'null'); } catch (e) { list = null; }
  if (!Array.isArray(list)) {
    list = [];
    try {
      const r = dcBotGet_('/guilds/' + DC_GUILD + '/emojis');
      if (r.code === 200 && Array.isArray(r.json)) r.json.forEach(function (e) { if (/^msup_\w+$/i.test(e.name || '')) list.push([String(e.name), String(e.id), e.animated ? 1 : 0]); });
      else console.warn('emojis du serveur : HTTP ' + r.code);
    } catch (err) { console.warn('emojis du serveur : ' + err); }
    try { cache_().put('dc_msup_emo', JSON.stringify(list), list.length >= 12 ? 21600 : 900); } catch (e) { /* relu au prochain passage */ }
  }
  list.forEach(function (e) { out[e[0].toLowerCase().replace(/^msup_/, '')] = '<' + (e[2] ? 'a' : '') + ':' + e[0] + ':' + e[1] + '>'; });
  return out;
}

// meme calcul que l'app (hoursLeft)
function discordHours_(s, now) {
  if (!s.updatedAt) return 0;
  if (!s.conso) return s.msup > 0 ? Infinity : 0;
  return s.msup / s.conso - (now - s.updatedAt) / 36e5;
}

/* Messages voulus, dans l'ordre : un en-tete, puis un par hexagone (ordre alphabetique, « Hors hexagone » a la fin).
   En-tete : banniere, compteurs par etat, les 5 plus urgentes du regiment, bouton vers la carte.
   Hexagone : carte, compteurs, « A ravitailler » (rouge, orange, vide, sans saisie), « Stock suffisant » (le reste, par sous-region,
   dans un volet ferme ; legacy : en petit), bouton.
   Limite Discord : 4000 caracteres de texte par message, au-dela l'hexagone continue dans un message « suite ». */
// legacy : sans volet (« Stock suffisant » en texte, en petit, comme avant le 19/12/2026)
function discordBuild_(now, legacy) {
  const em = discordEmojis_();
  const w = war_();
  const meta = discordMeta_();
  const slides = typeof Slides !== 'undefined';
  const items = structures_().map(function (s) {
    const h = discordHours_(s, now);
    const st = h <= 0 ? 'empty' : h < 15 ? 'red' : h < 24 ? 'orange' : h < 48 ? 'green' : h > 240 && h !== Infinity ? 'gold' : 'dark';
    return { s: s, h: h, st: st, k: s.updatedAt ? st : 'never' }; // st : point de la carte ; k : pastille et compteurs
  });
  let last = 0;
  items.forEach(function (x) { if (x.s.updatedAt > last) last = x.s.updatedAt; });
  const groups = {};
  items.forEach(function (x) { const r = x.s.region || DISCORD_TXT.noHex; (groups[r] = groups[r] || []).push(x); });
  const names = Object.keys(groups).sort(function (a, b) {
    return (a === DISCORD_TXT.noHex) - (b === DISCORD_TXT.noHex) || a.localeCompare(b, 'fr');
  });
  const majorsOf = {};
  names.forEach(function (name) {
    const reg = meta && meta.byName[name];
    majorsOf[name] = reg ? discordMajors_(reg, meta) : [];
    groups[name].forEach(function (x) { x.hex = name; x.sub = discordSub_(x.s, majorsOf[name]); });
  });

  const n = discordTally_(items);
  const head = [{ type: 12, items: [{ media: { url: site_() + DISCORD_BANNER }, description: DISCORD_TXT.title }] }, { type: 10, content:
    '## ' + DISCORD_TXT.title + (w.active && w.n ? ' · ' + DISCORD_TXT.war + ' ' + w.n : '') + '\n' +
    (items.length ? [discordCounts_(n, em, ['red', 'orange', 'green'], true), discordCounts_(n, em, ['dark', 'gold', 'empty', 'never'], true)].filter(String).join('\n') : DISCORD_TXT.none) +
    '\n-# ' + [last ? DISCORD_TXT.last + ' <t:' + Math.round(last / 1000) + ':R>' : '', DISCORD_TXT.every.replace('{n}', DISCORD_EVERY_MIN)].filter(String).join(' · ') }];
  const top = discordUrgent_(items, true).slice(0, 5);
  if (top.length) head.push(discordSep_(true), { type: 10, content: '**' + DISCORD_TXT.top + '**\n' + top.map(function (x) {
    return discordDot_(x.k, em) + ' ' + discordIcon_(x, em) + '**' + discordEsc_(x.s.name) + '** · ' + discordEsc_(x.hex) + ' · ' + discordWhen_(x, false);
  }).join('\n') });
  head.push(discordButton_(DISCORD_TXT.map, top[0] ? top[0].s.id : ''));
  const out = [{ key: 'head', parts: head, map: null }];

  names.forEach(function (name) {
    const list = groups[name];
    const reg = meta && meta.byName[name];
    const majors = majorsOf[name];
    const urgent = discordUrgent_(list, false);
    const calm = list.filter(function (x) { return urgent.indexOf(x) < 0; });
    const blocks = [];
    if (urgent.length) blocks.push({ head: '**' + DISCORD_TXT.todo + '**', lines: urgent.map(function (x) {
      return discordDot_(x.k, em) + ' ' + discordIcon_(x, em) + '**' + discordEsc_(x.s.name) + '** · ' +
        (majors.length && x.sub ? '*' + discordEsc_(x.sub) + '* · ' : '') + discordWhen_(x, true);
    }) });
    if (calm.length) {
      const subs = {};
      calm.forEach(function (x) { (subs[x.sub] = subs[x.sub] || []).push(x); });
      blocks.push({ calm: true, head: '**' + DISCORD_TXT.calm + '**', lines: Object.keys(subs).sort(function (a, b) {
        return (a === '') - (b === '') || a.localeCompare(b, 'fr');
      }).map(function (sub) {
        const xs = subs[sub].sort(function (a, b) { return a.h - b.h || a.s.name.localeCompare(b.s.name, 'fr'); });
        return { n: xs.length, t: (legacy ? '-# ' : '') + (majors.length ? '**' + discordEsc_(sub || DISCORD_TXT.noSub) + '** · ' : '') +
          xs.map(function (x) { return discordDot_(x.k, em) + ' ' + discordEsc_(x.s.name) + ' ' + discordWhen_(x, false); }).join(' · ') };
      }) });
    }
    const map = reg && slides ? {
      id: reg.id, cx: reg.cx, cy: reg.cy, hexW: meta.hexW, hexH: meta.hexH, majors: majors,
      pins: discordPins_(list)
    } : null;
    const counts = discordCounts_(discordTally_(list), em, DISCORD_ST, false);
    const focus = (urgent[0] || list[0]).s.id;
    const title = function (part) { return '## ' + discordEsc_(name) + (part ? ' (' + DISCORD_TXT.more + ')' : '') + '\n-# ' + counts; };
    discordPack_(title(1).length, blocks).forEach(function (chunks, part) {
      const parts = [{ type: 10, content: title(part) }, discordSep_(true)];
      chunks.forEach(function (c, i) {
        const more = c.cont ? ' (' + DISCORD_TXT.more + ')' : '';
        if (i) parts.push(discordSep_(false));
        if (c.b.calm && !legacy) parts.push({ type: 24, items: [{ label: DISCORD_TXT.calm + more, description: discordCalmSub_(c, majors.length > 0),
          expanded: false, components: [{ type: 10, content: c.lines.join('\n') }] }] });
        else parts.push({ type: 10, content: c.b.head + more + '\n' + c.lines.join('\n') });
      });
      parts.push(discordSep_(true), discordButton_(name === DISCORD_TXT.noHex ? DISCORD_TXT.map : DISCORD_TXT.see.replace('{hex}', name), focus));
      out.push({ key: name + ':' + part, parts: parts, map: part ? null : map, alt: name });
    });
  });
  out.forEach(function (m) {
    m.sig = m.map ? discordHash_(JSON.stringify([MSUP_V, m.map.id, m.map.majors, m.map.pins])) : '';
    if (m.map) m.map.sig = m.sig;
    m.h = discordHash_(JSON.stringify([m.key, m.parts, m.sig]));
  });
  return out;
}

// points de la carte. Structures fusionnees (meme position) : un seul point, comme sur le site, avec l'icone et la couleur de la plus urgente,
// leur nombre (k) et leurs noms, la plus urgente d'abord : debut commun ecrit une seule fois (« Tunnel Nord 1 · 2 · 3 »), 32 caracteres
// au plus, puis « +3 » pour les autres
function discordPins_(list) {
  const by = {}, out = [];
  list.forEach(function (x) {
    const k = Math.round(x.s.x) + ',' + Math.round(x.s.y);
    if (!by[k]) out.push(by[k] = []);
    by[k].push(x);
  });
  return out.map(function (g) {
    g.sort(function (a, b) { return a.h - b.h || a.s.name.localeCompare(b.s.name, 'fr'); });
    const a = g[0], p = { t: a.s.type, n: a.s.name, c: a.st, x: Math.round(a.s.x), y: Math.round(a.s.y) };
    if (g.length < 2) return p;
    const words = g.map(function (x) { return x.s.name.split(' '); });
    let start = '', n = 0, i = 1;
    while (words.every(function (w) { return w.length > n + 1 && w[n] === words[0][n]; }) && start.length + words[0][n].length < 18) start += words[0][n++] + ' ';
    const rest = words.map(function (w) { return discordCut_(w.slice(n).join(' '), 26 - start.length); });
    p.n = start + rest[0];
    while (i < rest.length && p.n.length + rest[i].length <= 29) p.n += ' · ' + rest[i++];
    if (i < rest.length) p.n += ' +' + (rest.length - i);
    p.k = rest.length;
    return p;
  });
}
function discordCut_(name, max) { return name.length > max ? name.slice(0, max - 1) + '…' : name; }

// a ravitailler : rouges et oranges (la plus proche de la fin d'abord), vides (la derniere videe d'abord), puis sans saisie ;
// en-tete (top) : rouges, oranges, vides, puis moins de 48 h, sans les structures jamais saisies
function discordUrgent_(list, top) {
  const by = function (k) { return list.filter(function (x) { return x.k === k; }); };
  const soon = by('red').concat(by('orange')).sort(function (a, b) { return a.h - b.h; });
  const empty = by('empty').sort(function (a, b) { return discordEnd_(b.s) - discordEnd_(a.s); });
  const tail = top ? by('green').sort(function (a, b) { return a.h - b.h; }) : by('never').sort(function (a, b) { return a.s.name.localeCompare(b.s.name, 'fr'); });
  return soon.concat(empty, tail);
}

function discordTally_(list) {
  const n = {};
  list.forEach(function (x) { n[x.k] = (n[x.k] || 0) + 1; });
  return n;
}

// « 🔴 2 moins de 15 h · 🟠 1 moins de 24 h » (en-tete, avec libelles) ou « 🔴 1 · 🟠 1 » (hexagone)
function discordCounts_(n, em, keys, labels) {
  return keys.filter(function (k) { return n[k]; }).map(function (k) {
    const L = DISCORD_LBL[k];
    return discordDot_(k, em) + ' ' + (labels ? '**' + n[k] + '** ' + (n[k] > 1 && L[1] ? L[1] : L[0]) : n[k]);
  }).join(' · ');
}

function discordDot_(k, em) { return em[k] || (k === 'never' ? em.empty : '') || DISCORD_DOT[k]; }
function discordIcon_(x, em) { return em[x.s.type] ? em[x.s.type] + ' ' : ''; }
function discordEnd_(s) { return s.updatedAt + (s.conso ? s.msup / s.conso * 36e5 : 0); }

// fin des MSUP : compte a rebours Discord <t:...:R> (heure locale et langue de chaque joueur) ; full : avec l'heure exacte
function discordWhen_(x, full) {
  const s = x.s;
  if (!s.updatedAt) return DISCORD_TXT.never;
  if (x.h === Infinity) return DISCORD_TXT.inf;
  if (!s.conso) return DISCORD_TXT.empty;
  const end = Math.round(discordEnd_(s) / 1000);
  if (x.h <= 0 || !full) return DISCORD_TXT.empty + ' <t:' + end + ':R>';
  return DISCORD_TXT.empty + ' <t:' + end + ':R> · <t:' + end + (x.h < 24 ? ':t>' : ':f>');
}

function discordSep_(line) { return { type: 14, divider: !!line, spacing: 1 }; }
function discordButton_(label, focus) {
  return { type: 1, components: [{ type: 2, style: 5, label: String(label).slice(0, 80), url: site_() + '#/carte' + (focus ? '?focus=' + encodeURIComponent(focus) : '') }] };
}

// blocs de lignes rangés en messages de 3800 caracteres au plus ; un bloc coupe reprend son titre avec « (suite) ».
// Ligne : texte, ou { t: texte, n: structures } ; rendu par message : [{ b: bloc, cont: suite, lines: textes, n: structures }]
function discordPack_(titleLen, blocks) {
  const LIM = 3800, msgs = [[]];
  let used = titleLen;
  blocks.forEach(function (b) {
    let cur = null, cont = false;
    b.lines.forEach(function (l) {
      const t = typeof l === 'string' ? l : l.t;
      const need = (cur === null ? b.head.length + 12 : 0) + t.length + 2;
      if (used + need > LIM && (cur !== null || msgs[msgs.length - 1].length)) {
        if (cur !== null) { msgs[msgs.length - 1].push(cur); cont = true; }
        msgs.push([]);
        used = titleLen;
        cur = null;
      }
      if (cur === null) { cur = { b: b, cont: cont, lines: [], n: 0 }; used += b.head.length + (cont ? DISCORD_TXT.more.length + 3 : 0) + 1; }
      cur.lines.push(t);
      cur.n += typeof l === 'string' ? 1 : l.n;
      used += t.length + 1;
    });
    if (cur !== null) msgs[msgs.length - 1].push(cur);
  });
  return msgs;
}

// resume du volet « Stock suffisant » : « 12 structures · 3 sous-régions · rien d’urgent » (100 caracteres au plus)
function discordCalmSub_(c, subs) {
  const m = c.lines.length;
  return [c.n + ' structure' + (c.n > 1 ? 's' : ''), subs ? m + ' sous-région' + (m > 1 ? 's' : '') : '', DISCORD_TXT.calmSub].filter(String).join(' · ').slice(0, 100);
}

function discordEsc_(v) {
  return String(v).replace(/\s+/g, ' ').trim().replace(/[\\*_~`|<>\[\]#]/g, '\\$&');
}

function discordHash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8));
}

/* ---- Donnees de carte : data/map.json du site et noms de lieux de l'API Foxhole, gardes une semaine ---- */
let DISCORD_C_ = null;
function discordCache_() {
  if (!DISCORD_C_) {
    try { DISCORD_C_ = JSON.parse(prop_('DISCORD_CACHE') || 'null'); } catch (x) { DISCORD_C_ = null; }
    if (!DISCORD_C_ || typeof DISCORD_C_ !== 'object') DISCORD_C_ = {};
    DISCORD_C_.subs = DISCORD_C_.subs || {};
  }
  return DISCORD_C_;
}

function discordCacheSave_() {
  const c = discordCache_();
  const old = Object.keys(c.subs).sort(function (a, b) { return c.subs[a].at - c.subs[b].at; });
  let s = JSON.stringify(c);
  while (s.length > 8500 && old.length) { delete c.subs[old.shift()]; s = JSON.stringify(c); }
  propSet_('DISCORD_CACHE', s);
}

function discordMeta_() {
  const c = discordCache_();
  if (!c.map || Date.now() - (c.mapAt || 0) > 7 * 864e5) {
    try {
      const m = JSON.parse(UrlFetchApp.fetch(site_() + 'data/map.json').getContentText());
      const api = {};
      try {
        JSON.parse(UrlFetchApp.fetch(DISCORD_WAR_API + '/worldconquest/maps').getContentText()).forEach(function (n) {
          api[String(n).toLowerCase().replace(/hex$/, '')] = n;
        });
      } catch (err) { console.warn('API Foxhole (liste des cartes) : ' + err); }
      c.map = { w: m.hexW, h: m.hexH, r: m.regions.map(function (r) {
        return [r.id, r.name, r.cx, r.cy, api[r.id.toLowerCase().replace(/hex$/, '')] || r.id];
      }) };
      c.mapAt = Date.now();
      discordCacheSave_();
    } catch (err) {
      console.warn('data/map.json : ' + err);
      if (!c.map) return null;
    }
  }
  const by = {};
  c.map.r.forEach(function (r) { by[r[1]] = { id: r[0], name: r[1], cx: r[2], cy: r[3], api: r[4] }; });
  return { hexW: c.map.w, hexH: c.map.h, byName: by };
}

// lieux « Major » de l'hexagone, en coordonnees de la carte (zoom 7)
function discordMajors_(reg, meta) {
  const c = discordCache_();
  const e = c.subs[reg.id];
  if (!e || Date.now() - e.at > 7 * 864e5) {
    try {
      const d = JSON.parse(UrlFetchApp.fetch(DISCORD_WAR_API + '/worldconquest/maps/' + reg.api + '/static').getContentText());
      c.subs[reg.id] = { at: Date.now(), m: (d.mapTextItems || []).filter(function (x) { return x.mapMarkerType === 'Major' && x.text; }).map(function (x) {
        return [String(x.text).trim().slice(0, 40), Math.round(reg.cx - meta.hexW / 2 + x.x * meta.hexW), Math.round(reg.cy - meta.hexH / 2 + x.y * meta.hexH)];
      }) };
    } catch (err) {
      console.warn('API Foxhole ' + reg.api + ' : ' + err);
      if (e) e.at = Date.now() - 6 * 864e5; // nouvel essai dans un jour
      else c.subs[reg.id] = { at: Date.now() - 7 * 864e5 + 18e5, m: [] }; // nouvel essai dans 30 min
    }
    discordCacheSave_();
  }
  return c.subs[reg.id].m.map(function (a) { return { t: a[0], x: a[1], y: a[2] }; });
}

function discordSub_(s, majors) {
  let best = '', bd = Infinity;
  majors.forEach(function (m) {
    const d = (m.x - s.x) * (m.x - s.x) + (m.y - s.y) * (m.y - s.y);
    if (d < bd) { bd = d; best = m.t; }
  });
  return best;
}

/* ---- Envoi : messages modifies sur place ; un message supprime a la main fait tout reposter pour garder l'ordre ---- */
// quick : passage rapide (saisie du site), cartes gardees telles quelles
function discordSend_(hook, msgs, st, force, quick) {
  let lost = false;
  for (let i = 0; i < msgs.length && i < st.msgs.length; i++) {
    if (!force && st.msgs[i].h === msgs[i].h) continue;
    if (!discordPut_(hook, msgs[i], st, st.msgs[i].id, quick)) { lost = true; break; }
    st.msgs[i].h = msgs[i].sent;
  }
  if (lost) {
    while (st.msgs.length) { discordCall_('delete', hook.url + '/messages/' + st.msgs[st.msgs.length - 1].id); st.msgs.pop(); }
  }
  while (st.msgs.length > msgs.length) { discordCall_('delete', hook.url + '/messages/' + st.msgs[st.msgs.length - 1].id); st.msgs.pop(); }
  for (let i = st.msgs.length; i < msgs.length; i++) {
    const r = discordPut_(hook, msgs[i], st, null, quick);
    if (!r || !r.id) throw new Error('Webhook Discord introuvable : verifier DISCORD_WEBHOOK');
    st.msgs.push({ id: r.id, h: msgs[i].sent });
  }
  const live = {};
  st.msgs.forEach(function (x) { live[x.id] = 1; });
  Object.keys(st.att || {}).forEach(function (k) { if (!live[k]) delete st.att[k]; });
}

// un message = un cadre (container) : carte en haut, puis le texte. Carte deja dans le message et inchangee, ou passage rapide :
// piece jointe gardee (st.att[message] = [id, nom, empreinte de la carte]), sans Slides ni nouvel envoi d'image ; passage rapide
// avec une carte qui a change : ancienne carte gardee, refaite au passage suivant du declencheur. Discord ne garde pas la piece
// jointe : image renvoyee, et plus d'essai pendant 7 jours (st.noKeep).
function discordPut_(hook, m, st, id, quick) {
  st.att = st.att || {};
  if (m.map && id && !(st.noKeep && Date.now() - st.noKeep < 7 * 864e5)) {
    let a = st.att[id] || null;
    if (!a && quick) a = discordAttOf_(hook, id); // message envoye avant le 19/12/2026 : piece jointe lue une fois
    if (a && (quick || a[2] === m.sig)) {
      let r;
      try { r = discordWrite_(hook, m, id, null, a); } catch (err) { r = undefined; console.warn('Carte ' + m.map.id + ' gardee : ' + String(err).slice(0, 200)); }
      if (r === null) return null; // message supprime a la main
      if (r && discordKept_(r, a[0])) { st.att[id] = a; m.sent = a[2] === m.sig ? m.h : m.h + ':carte'; return r; }
      if (r) { st.noKeep = Date.now(); console.warn('Carte ' + m.map.id + ' : piece jointe pas gardee par Discord, image renvoyee'); }
    }
  }
  let img = null;
  if (m.map) {
    try { img = discordImage_(m.map, st); } catch (err) { console.error('Carte ' + m.map.id + ' : ' + err); }
  }
  const r = discordWrite_(hook, m, id, img, null);
  m.sent = !m.map || img ? m.h : m.h + ':sans-carte'; // carte ratee : nouvel essai au passage suivant
  const at = r && img ? (r.attachments || [])[0] : null;
  if (at && at.id) st.att[String(r.id || id)] = [String(at.id), String(at.filename || img.getName()), m.sig];
  else if (r && id) delete st.att[id];
  return r;
}

// envoi : img, nouvelle image en piece jointe ; keep, piece jointe deja dans le message ([id, nom, empreinte]) ; ni l'un ni l'autre : sans carte
function discordWrite_(hook, m, id, img, keep) {
  const name = img ? img.getName() : keep ? keep[1] : '';
  const kids = name ? [{ type: 12, items: [{ media: { url: 'attachment://' + name }, description: m.alt }] }] : [];
  const body = { components: [{ type: 17, components: kids.concat(m.parts) }], allowed_mentions: { parse: [] } }; // sans barre de couleur
  if (img) body.attachments = [{ id: 0, filename: name }];
  else if (keep) body.attachments = [{ id: keep[0] }];
  else if (id) body.attachments = [];
  if (!id) { body.flags = 32768; body.username = 'KRGG HOME'; body.avatar_url = site_() + 'img/icon-192.png'; }
  const url = hook.url + (id ? '/messages/' + id + '?with_components=true' : '?wait=true&with_components=true');
  return img ? discordCall_(id ? 'patch' : 'post', url, { payload_json: JSON.stringify(body), 'files[0]': img }, true)
    : discordCall_(id ? 'patch' : 'post', url, body);
}

// piece jointe d'un message deja envoye (lu une fois) : [id, nom, ''] (empreinte inconnue : carte refaite par le declencheur)
function discordAttOf_(hook, id) {
  try {
    const r = discordCall_('get', hook.url + '/messages/' + id);
    const at = r && (r.attachments || [])[0];
    return at && at.id ? [String(at.id), String(at.filename || ''), ''] : null;
  } catch (err) { console.warn('Message ' + id + ' : ' + String(err).slice(0, 200)); return null; }
}

// reponse de Discord : piece jointe gardee (dans la liste du message, et dans la galerie de la carte si Discord l'y indique)
function discordKept_(r, aid) {
  if (!(r.attachments || []).some(function (x) { return String(x.id) === String(aid); })) return false;
  const g = (((r.components || [])[0] || {}).components || []).filter(function (x) { return x.type === 12; })[0];
  const md = g && g.items && g.items[0] ? g.items[0].media || {} : {};
  return !md.attachment_id || String(md.attachment_id) === String(aid);
}

function discordCall_(method, url, body, multipart) {
  const opt = { method: method, muteHttpExceptions: true };
  if (body && multipart) opt.payload = body;
  else if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  for (let k = 0; k < 3; k++) {
    const r = UrlFetchApp.fetch(url, opt);
    const c = r.getResponseCode();
    if (c === 429) {
      let wait = 1;
      try { wait = Number(JSON.parse(r.getContentText()).retry_after) || 1; } catch (x) { wait = 1; }
      Utilities.sleep(Math.min(15000, Math.ceil(wait * 1000) + 250));
      continue;
    }
    if (c === 404) return null;
    if (c >= 300) throw new Error('Discord ' + c + ' : ' + r.getContentText().slice(0, 300));
    return c === 204 ? {} : JSON.parse(r.getContentText() || '{}');
  }
  throw new Error('Discord : trop de requetes, reessayer plus tard');
}

/* ---- Cartes : une diapositive par hexagone, redessinee seulement si les points changent, exportee en JPEG ---- */
let DISCORD_P_ = null;
function discordPres_(st) {
  if (DISCORD_P_) return DISCORD_P_;
  let p = null;
  [DISCORD_SLIDES, st.pres].filter(function (v) { return v && v.indexOf('__') !== 0; }).forEach(function (pid) {
    if (p) return;
    try { p = Slides.Presentations.get(pid, { fields: 'presentationId,pageSize,slides.objectId' }); } catch (err) { console.warn('Slides ' + pid + ' : ' + err); }
  });
  if (!p) p = Slides.Presentations.create({ title: 'KRGG HOME - cartes Discord' });
  if (st.pres !== p.presentationId) { st.pres = p.presentationId; st.maps = {}; }
  const pt = function (d) { return d.unit === 'EMU' ? d.magnitude / 12700 : d.magnitude; };
  DISCORD_P_ = { id: p.presentationId, w: pt(p.pageSize.width), h: pt(p.pageSize.height), slides: (p.slides || []).map(function (s) { return s.objectId; }) };
  return DISCORD_P_;
}

function discordImage_(map, st) {
  const P = discordPres_(st);
  st.maps = st.maps || {};
  let slot = st.maps[map.id];
  if (!slot || slot.sig !== map.sig || P.slides.indexOf(slot.slide) < 0) {
    const sid = 'hex' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const reqs = slot && P.slides.indexOf(slot.slide) >= 0 ? [{ deleteObject: { objectId: slot.slide } }] : [];
    Slides.Presentations.batchUpdate({ requests: reqs.concat(discordSlide_(sid, map, P)) }, P.id);
    if (slot) P.slides = P.slides.filter(function (s) { return s !== slot.slide; });
    P.slides.push(sid);
    slot = st.maps[map.id] = { sig: map.sig, slide: sid };
  }
  const t = Slides.Presentations.Pages.getThumbnail(P.id, slot.slide, { 'thumbnailProperties.thumbnailSize': 'LARGE' });
  return UrlFetchApp.fetch(t.contentUrl).getBlob().getAs('image/jpeg').setName('carte-' + map.id + '.jpg');
}

// cadrage : l'hexagone entier + 6 %, au format de la page ; tailles prevues pour une page de 720 pt de large
function discordSlide_(sid, map, P) {
  const R = [];
  let n = 0;
  const oid = function () { return sid + '_' + (n++); };
  const a = P.w / P.h;
  const winH = map.hexH * Math.max(1.06, map.hexW * 1.06 / (map.hexH * a)), winW = winH * a;
  const s = P.w / winW, k = P.w / 720;
  const X = function (x) { return (x - map.cx + winW / 2) * s; }, Y = function (y) { return (y - map.cy + winH / 2) * s; };
  const rgb = function (c) { return { red: (c >> 16 & 255) / 255, green: (c >> 8 & 255) / 255, blue: (c & 255) / 255 }; };
  const el = function (w, h, x, y) {
    return { pageObjectId: sid, size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } }, transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' } };
  };
  const shape = function (type, w, h, x, y) { const o = oid(); R.push({ createShape: { objectId: o, shapeType: type, elementProperties: el(w, h, x, y) } }); return o; };
  const paint = function (o, color, alpha, line, weight) {
    const sp = { shapeBackgroundFill: { solidFill: { color: { rgbColor: rgb(color) }, alpha: alpha } } };
    const f = ['shapeBackgroundFill.solidFill.color', 'shapeBackgroundFill.solidFill.alpha'];
    if (line === undefined) { sp.outline = { propertyState: 'NOT_RENDERED' }; f.push('outline.propertyState'); }
    else { sp.outline = { outlineFill: { solidFill: { color: { rgbColor: rgb(line) } } }, weight: { magnitude: weight, unit: 'PT' } }; f.push('outline.outlineFill.solidFill.color', 'outline.weight'); }
    R.push({ updateShapeProperties: { objectId: o, shapeProperties: sp, fields: f.join(',') } });
  };
  const write = function (text, cx, cy, size, fg) {
    const o = shape('TEXT_BOX', 400 * k, size * 2, cx - 200 * k, cy - size);
    R.push({ insertText: { objectId: o, text: text } });
    R.push({ updateTextStyle: { objectId: o, textRange: { type: 'ALL' }, style: { fontFamily: 'Onest', bold: true, fontSize: { magnitude: size, unit: 'PT' }, foregroundColor: { opaqueColor: { rgbColor: rgb(fg) } } }, fields: 'fontFamily,bold,fontSize,foregroundColor' } });
    R.push({ updateParagraphStyle: { objectId: o, textRange: { type: 'ALL' }, style: { alignment: 'CENTER' }, fields: 'alignment' } });
    R.push({ updateShapeProperties: { objectId: o, shapeProperties: { contentAlignment: 'MIDDLE' }, fields: 'contentAlignment' } });
  };
  // etiquettes : largeur, puis dessin (x, y : leur milieu), pour une page de 720 pt de large
  const wide = function (text, size) { return discordWide_(text) * size + 11; };
  const label = function (text, x, y, size, fg, bg, alpha) {
    const w = wide(text, size);
    paint(shape('ROUND_RECTANGLE', w * k, 2 * size * k, (x - w / 2) * k, (y - size) * k), bg, alpha);
    write(text, x * k, y * k, size * k, fg);
  };
  R.push({ createSlide: { objectId: sid, slideLayoutReference: { predefinedLayout: 'BLANK' } } });
  R.push({ updatePageProperties: { objectId: sid, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb(0x1c1a18) } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
  const bh = map.hexH * 1.1, bw = bh * 16 / 9; // fond img/discord/hex : meme cadrage que outils/images_hex_discord.py
  R.push({ createImage: { objectId: oid(), url: site_() + 'img/discord/hex/' + map.id + '.jpg', elementProperties: el(bw * s, bh * s, X(map.cx - bw / 2), Y(map.cy - bh / 2)) } });
  const towns = map.majors.map(function (m) {
    const x = X(m.x) / k, y = Y(m.y) / k, w = wide(m.t, 8);
    label(m.t, x, y, 8, 0xfd8c26, 0x121110, 0.75);
    return [x - w / 2, y - 8, x + w / 2, y + 8];
  });
  // noms, puis points par-dessus, le plus urgent en dernier : aucun point n'est cache
  const pins = map.pins.map(function (p) {
    const n = p.k ? p.n : discordCut_(p.n, 26);
    return { t: p.t, n: n, c: p.c, k: p.k, x: X(p.x) / k, y: Y(p.y) / k, w: wide(n, 9) };
  }).sort(function (a, b) { return DISCORD_TOP.indexOf(a.c) - DISCORD_TOP.indexOf(b.c); });
  discordSpread_(pins);
  const spots = discordPlace_(pins, towns, 720, P.h / k);
  spots.forEach(function (q) {
    q.line.forEach(function (t) { paint(shape('ELLIPSE', 2.8 * k, 2.8 * k, (t[0] - 1.4) * k, (t[1] - 1.4) * k), 0xffffff, 1, 0x1c1512, 0.8 * k); });
  });
  spots.forEach(function (q, i) { label(pins[i].n, q.x, q.y, 9, 0xffffff, 0x1c1512, 0.9); });
  pins.forEach(function (p) {
    const x = p.x * k, y = p.y * k, r = 13 * k, ri = 10 * k, ic = 15 * k;
    paint(shape('ELLIPSE', 2 * r, 2 * r, x - r, y - r), DISCORD_COLOR[p.c], 1, 0x1c1512, 1.4 * k);
    paint(shape('ELLIPSE', 2 * ri, 2 * ri, x - ri, y - ri), 0xf3eee8, 1);
    R.push({ createImage: { objectId: oid(), url: site_() + 'img/discord/krgg_' + p.t + '.png', elementProperties: el(ic, ic, x - ic / 2, y - ic / 2) } });
    if (!p.k) return;
    const c = 7.5 * k, cx = x - 10.5 * k, cy = y - 10.5 * k; // structures fusionnees : leur nombre, en haut a gauche
    paint(shape('ELLIPSE', 2 * c, 2 * c, cx - c, cy - c), 0x1c1512, 1, 0xf3eee8, 1.4 * k);
    write(String(p.k), cx, cy, 8.5 * k, 0xffffff);
  });
  return R;
}

// largeur d'un texte (police Onest, gras) pour une taille de 1
function discordWide_(text) {
  return Array.from(text).reduce(function (n, c) {
    return n + (/[ .,:;!'’|·Iijl]/.test(c) ? 0.3 : /[()"tfr1*_-]/.test(c) ? 0.42 : /[mwMW@%]/.test(c) ? 0.9 : /[A-Z&#…]/.test(c) ? 0.7 : c > '\u2e80' ? 1 : 0.59);
  }, 0);
}

// points qui se touchent : ecartes juste assez pour tous se voir (22 pt entre deux centres, 14 pt au plus de la vraie position)
function discordSpread_(pins) {
  const from = pins.map(function (p) { return { x: p.x, y: p.y }; });
  for (let t = 0; t < 40; t++) {
    pins.forEach(function (a, i) {
      pins.slice(0, i).forEach(function (b) {
        const dx = a.x - b.x || 0.01, dy = a.y - b.y, d = Math.hypot(dx, dy), m = (22 - d) / d / 2;
        if (m > 0) { a.x += dx * m; a.y += dy * m; b.x -= dx * m; b.y -= dy * m; }
      });
      const f = from[i], d = Math.hypot(a.x - f.x, a.y - f.y);
      if (d > 14) { a.x = f.x + (a.x - f.x) * 14 / d; a.y = f.y + (a.y - f.y) * 14 / d; }
    });
  }
}

// place des noms : sous le point si rien n'est cache, sinon autour, sinon plus loin, relie par des pointilles (line : leurs points).
// pins : { x, y, w } (point, largeur du nom), k : pastille du nombre en haut a gauche ; towns : rectangles des villes. Une place coute
// ce qu'elle cache (noms, points, villes) et son eloignement. 25 tours : chaque nom prend la moins chere, avec une part de hasard de
// plus en plus faible (le meme tirage a chaque fois), pour sortir des mauvais arrangements ; aucune au dernier tour
function discordPlace_(pins, towns, W, H) {
  const hit = function (a, b) { // surface commune (1 : un carre de 18 pt)
    const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    return w > 0 && h > 0 ? w * h / 324 : 0;
  };
  const cross = function (line, b) { return line.filter(function (t) { return t[0] > b[0] && t[0] < b[2] && t[1] > b[1] && t[1] < b[3]; }).length / 2; };
  const dots = pins.map(function (p) { const m = p.k ? 19 : 14; return [p.x - m, p.y - m, p.x + 14, p.y + 14]; });
  const all = pins.map(function (p, i) {
    const a = p.w / 2, side = Math.max(0, a - 13), out = [];
    const add = function (x, y, cost, line) {
      const box = [x - a, y - 9, x + a, y + 9];
      cost += Math.max(0, 5 - box[0]) + Math.max(0, box[2] - W + 5) + Math.max(0, 5 - box[1]) + Math.max(0, box[3] - H + 5);
      dots.forEach(function (d, j) { if (j !== i) cost += 6 * hit(box, d) + cross(line, d); });
      towns.forEach(function (t) { cost += 1.5 * hit(box, t); });
      out.push({ x: x, y: y, box: box, line: line, cost: cost });
    };
    [0, side, -side].forEach(function (dx) {
      add(p.x + dx, p.y + 24, dx ? 0.2 : 0, []);
      add(p.x + dx, p.y - (p.k ? 29 : 24), dx ? 0.35 : 0.15, []);
    });
    add(p.x + 17 + a, p.y, 0.25, []);
    add(p.x - (p.k ? 22 : 17) - a, p.y, 0.3, []);
    for (let d = 0; d < 16; d++) {
      const c = Math.cos(d * Math.PI / 8), s = Math.sin(d * Math.PI / 8), edge = function (v) { return Math.max(-1, Math.min(1, 1.6 * v)); };
      [32, 48, 64, 84, 104].forEach(function (r) {
        const line = [];
        for (let e = 16; e < r; e += 5) line.push([p.x + c * e, p.y + s * e]);
        add(p.x + c * r + edge(c) * a, p.y + s * r + edge(s) * 9, 0.2 + 0.012 * r, line);
      });
    }
    return out;
  });
  const now = all.map(function (list) { return list[0]; });
  let seed = 1;
  for (let t = 24, T = 3; t >= 0; t--, T *= 0.8) all.forEach(function (list, i) {
    let low = Infinity;
    list.forEach(function (q) {
      let c = q.cost;
      if (t) { seed = seed * 48271 % 2147483647; c += T * seed / 2147483647; }
      now.forEach(function (o, j) { if (j !== i && c < low) c += 8 * hit(q.box, o.box) + cross(q.line, o.box) + cross(o.line, q.box); });
      if (c < low) { low = c; now[i] = q; }
    });
  });
  return now;
}

/* ---------- Bot Discord : commandes /stock et /tech (officiers, 2 salons du serveur KRGG) ----------
   Discord envoie les commandes au relais Cloudflare (outils/discord-relay.js) : il verifie la signature de Discord, le salon et le rang,
   puis demande ici les donnees (action bot, cle DISCORD_RELAY_KEY, sans session, lecture seule).
   Objets mis en avant sous /stock : choisis par les admins sur le site (page Admin), gardes dans Config (cle bot_focus ; vide = liste par defaut).
   Installation : coller le nouveau relais dans le Worker, puis lancer botSetup() depuis l'editeur (enregistre les commandes sur le serveur). */
const BOT_FOCUS_MAX = 10;
const BOT_ROLES = ['front', 'mid', 'back', 'farm'];
const BOT_TECH_FULL = 99; // carre de tech plein = 99 % (js/tech.js)
const STOCK_EXPIRE_H = 50; // stockpile reserve supprime apres 50 h sans refresh en jeu, contenu passe en public (wiki Foxhole)

function bot_(req) {
  const key = prop_('DISCORD_RELAY_KEY');
  if (!key || String(req.key || '').trim() !== key) throw new Error('forbidden');
  const q = String(req.q || '');
  prefetch_(null, q === 'tech' ? 'techList' : '');
  if (q === 'places') return botPlaces_();
  if (q === 'stock') return botStock_(String(req.place || 'G'));
  if (q === 'tech') return botTech_();
  if (q === 'ping') return { war: war_().n };
  throw new Error('unknown_action');
}

// relance a la main depuis l'editeur, apres avoir colle le nouveau relais : enregistre /stock et /tech sur le serveur et verifie les reglages du Worker
function botSetup() {
  const url = dcRelayUrl_(), key = prop_('DISCORD_RELAY_KEY');
  if (!url || !key) { Logger.log('PROBLEME - proprietes DISCORD_RELAY et DISCORD_RELAY_KEY a remplir (voir la page Bot Discord)'); return; }
  const r = UrlFetchApp.fetch(url + '/setup', { method: 'post', headers: { 'X-KRGG-Key': key }, muteHttpExceptions: true });
  Logger.log('Relais : HTTP ' + r.getResponseCode() + '\n' + r.getContentText().slice(0, 3000));
  // message MSUP : relire tout de suite les emojis msup_* du serveur et mettre les messages a jour
  try { cache_().remove('dc_msup_emo'); } catch (e) { /* relus dans 15 min au plus */ }
  if (prop_('DISCORD_WEBHOOK')) {
    try { discordSync(); Logger.log('OK - message MSUP mis a jour'); } catch (e) { Logger.log('PROBLEME - message MSUP : ' + e); }
  }
}

/* ---- objets mis en avant (page Admin du site) ---- */
// liste par defaut : bmat, obus de 120 et 150 mm, fournitures de soldat, camions de la faction du regiment, flatbeds
function botFocusDef_() {
  return [
    { c: 'Cloth', n: ['Bmat', 'Bmat', '基础材料'], big: false },
    { c: 'LightArtilleryAmmo', n: ['120mm shells', 'Obus 120 mm', '120mm 炮弹'], big: false },
    { c: 'HeavyArtilleryAmmo', n: ['150mm shells', 'Obus 150 mm', '150mm 炮弹'], big: false },
    { c: 'SoldierSupplies', n: ['Soldier Supplies', 'Fournitures de Soldat', '士兵补给'], big: false },
    { c: war_().faction === 'C' ? 'TruckC' : 'TruckW', n: ['Trucks', 'Camions', '卡车'], big: true },
    { c: 'FlatbedTruck', n: ['Flatbeds', 'Flatbeds', '平板卡车'], big: true }
  ];
}
// liste choisie par les admins, ou null (jamais choisie ou remise par defaut)
function botFocusRaw_() {
  const v = getConfig_('bot_focus');
  if (v === null || v === '') return null;
  try { const l = JSON.parse(String(v)); return Array.isArray(l) ? l : null; } catch (e) { return null; }
}
function botFocusList_() { const l = botFocusRaw_(); return l === null ? botFocusDef_() : l; }
function botFocusGet_() { const l = botFocusRaw_(); return { list: l === null ? botFocusDef_() : l, def: l === null, max: BOT_FOCUS_MAX }; }
// list : [{ c: code du jeu, n: [nom EN, FR, 中文], big: vehicule ou structure }] ; reset : revenir a la liste par defaut
function botFocusSave_(req) {
  let list = null;
  if (!req.reset) {
    if (!Array.isArray(req.list) || req.list.length > BOT_FOCUS_MAX) throw new Error('invalid_text');
    const seen = {};
    list = req.list.map(function (x) {
      const c = String((x && x.c) || '');
      if (!/^[A-Za-z0-9_]{1,60}$/.test(c) || seen[c]) throw new Error('invalid_text');
      seen[c] = true;
      const n = Array.isArray(x.n) ? x.n : [];
      return { c: c, n: [0, 1, 2].map(function (i) { return str_(n[i] === undefined || n[i] === null || String(n[i]).trim() === '' ? c : n[i], 1, 80); }), big: !!x.big };
    });
  }
  return locked_(function () {
    setConfig_('bot_focus', list === null ? '' : JSON.stringify(list));
    return botFocusGet_();
  });
}

/* ---- donnees des commandes ---- */
// stockpiles, objectifs et types d'hexagone, lus dans Cloudflare
function stockData_() { return logiPost_({ key: logiKey_(), read: 'stock' }); }
// nom sans accents, majuscules ni ponctuation, pour comparer les hexagones et les villes
function stockNorm_(s) {
  return String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
function stockRegion_(meta, hex) {
  if (!meta) return null;
  if (meta.byName[hex]) return meta.byName[hex];
  const n = stockNorm_(hex);
  const k = Object.keys(meta.byName).filter(function (name) { return stockNorm_(name) === n; })[0];
  return k ? meta.byName[k] : null;
}
function botMeta_() { try { return discordMeta_(); } catch (e) { return null; } }
// hexagone des stockpiles : nom de la carte et identifiant de la page du site (#/stock/<hexagone>)
function botHex_(meta, hex) {
  const r = meta ? stockRegion_(meta, hex) : null;
  return r ? { name: r.name, slug: String(r.id).replace(/Hex$/, '').toLowerCase() } : { name: hex, slug: stockNorm_(hex) || 'x' };
}
// type de chaque hexagone, comme le site : choisi sur la page Liste, sinon ancien type de ses stockpiles le plus frequent
function botRoleOf_(d) {
  const set = {}, old = {};
  d.hexes.forEach(function (x) { set[stockNorm_(x.hex)] = BOT_ROLES.indexOf(x.role) >= 0 ? x.role : ''; });
  d.piles.forEach(function (p) {
    if (BOT_ROLES.indexOf(p.role) < 0) return;
    const k = stockNorm_(p.hex);
    old[k] = old[k] || {};
    old[k][p.role] = (old[k][p.role] || 0) + 1;
  });
  return function (hex) {
    const k = stockNorm_(hex);
    if (Object.prototype.hasOwnProperty.call(set, k)) return set[k];
    const m = old[k];
    return m ? BOT_ROLES.filter(function (r) { return m[r]; }).sort(function (a, b) { return m[b] - m[a]; })[0] : '';
  };
}
// portee d'un objectif : { t: 'G' | 'H' | 'V', h: hexagone, v: ville } (noms normalises)
function botScope_(s) {
  s = String(s || '');
  if (!s) return { t: 'G' };
  const x = s.slice(2), i = x.indexOf('|');
  return s.charAt(0) === 'H' ? { t: 'H', h: stockNorm_(x) } : { t: 'V', h: stockNorm_(x.slice(0, i)), v: stockNorm_(x.slice(i + 1)) };
}

// lieux proposes par l'autocompletion de /stock : hexagones (avec leur type) et leurs villes
function botPlaces_() {
  const d = stockData_(), roleOf = botRoleOf_(d), meta = botMeta_(), hx = {};
  d.piles.forEach(function (p) {
    const hk = stockNorm_(p.hex) || 'x';
    if (!hx[hk]) hx[hk] = { v: 'H:' + p.hex, n: botHex_(meta, p.hex).name, r: roleOf(p.hex) || '', c: 0, t: {} };
    const H = hx[hk], tk = stockNorm_(p.town) || hk;
    if (!H.t[tk]) H.t[tk] = { v: 'V:' + p.hex + '|' + p.town, n: p.town || p.hex, c: 0 };
    H.c++;
    H.t[tk].c++;
  });
  const by = function (a, b) { return a.n.localeCompare(b.n, 'fr', { numeric: true, sensitivity: 'base' }); };
  return { war: war_().n, piles: d.piles.length, hexes: Object.keys(hx).map(function (k) {
    const H = hx[k];
    return { v: H.v, n: H.n, r: H.r, c: H.c, t: Object.keys(H.t).map(function (j) { return H.t[j]; }).sort(by) };
  }).sort(by) };
}

/* Stock d'un lieu : place = G (tout), T:<type d'hexagone>, H:<hexagone> ou V:<hexagone>|<ville> (portees des objectifs).
   Objectifs comptes dans le % (comme les chiffres cles du site) : tous (G), ceux des hexagones du type et de leurs villes (T),
   de l'hexagone et de ses villes (H), de la ville (V) ; chacun mesure sur sa propre portee. % = caisses presentes (au plus l'objectif) / caisses voulues.
   Ligne d'objectif sur les cases de l'image : objectifs partout (G), des hexagones (T, additionnes ; H), de la ville (V). */
function botStock_(place) {
  const d = stockData_(), roleOf = botRoleOf_(d), meta = botMeta_();
  const k = place.slice(0, 2), arg = place.slice(2);
  const out = { war: war_().n, place: place, kind: '', name: '', hex: '', role: '', link: '#/stock', hexes: 0 };
  const P = d.piles.map(function (p) { return { p: p, h: stockNorm_(p.hex), v: stockNorm_(p.town) }; });
  let piles, counted;
  if (place === 'G') {
    out.kind = 'G';
    piles = P;
    counted = d.goals;
  } else if (k === 'T:' && BOT_ROLES.indexOf(arg) >= 0) {
    out.kind = 'T';
    out.role = arg;
    piles = P.filter(function (x) { return roleOf(x.p.hex) === arg; });
    const hexes = {};
    piles.forEach(function (x) { hexes[x.h] = true; });
    counted = d.goals.filter(function (g) { const s = botScope_(g.scope); return s.t !== 'G' && hexes[s.h]; });
  } else if (k === 'H:' && arg) {
    const h = stockNorm_(arg);
    piles = P.filter(function (x) { return x.h === h; });
    if (!piles.length) throw new Error('not_found');
    const r = botHex_(meta, piles[0].p.hex);
    out.kind = 'H';
    out.name = r.name;
    out.role = roleOf(arg) || '';
    out.link = '#/stock/' + r.slug;
    counted = d.goals.filter(function (g) { const s = botScope_(g.scope); return s.t !== 'G' && s.h === h; });
  } else if (k === 'V:' && arg.indexOf('|') > 0) {
    const s0 = botScope_(place);
    piles = P.filter(function (x) { return x.h === s0.h && x.v === s0.v; });
    if (!piles.length) throw new Error('not_found');
    const p0 = piles[0].p, r = botHex_(meta, p0.hex);
    out.kind = 'V';
    out.name = p0.town || p0.hex;
    out.hex = r.name;
    out.role = roleOf(p0.hex) || '';
    out.link = '#/stock/' + r.slug + '/' + (stockNorm_(p0.town) || stockNorm_(p0.hex) || 'x');
    counted = d.goals.filter(function (g) { const s = botScope_(g.scope); return s.t === 'V' && s.h === s0.h && s.v === s0.v; });
  } else {
    throw new Error('invalid_text');
  }
  // stock d'une portee (tous les stockpiles du regiment), pour mesurer chaque objectif
  const have = function (scope, key) {
    const s = botScope_(scope);
    let n = 0;
    P.forEach(function (x) {
      if (s.t !== 'G' && (x.h !== s.h || (s.t === 'V' && x.v !== s.v))) return;
      n += Number(x.p.items[key]) || 0;
    });
    return n;
  };
  let want = 0, got = 0, ok = 0;
  counted.forEach(function (g) {
    const v = have(g.scope, g.key);
    want += g.n;
    got += Math.min(v, g.n);
    if (v >= g.n) ok++;
  });
  out.goals = { n: counted.length, ok: ok, pct: want ? got / want : null };
  // objectif affiche sur chaque case de l'image
  const lines = {};
  counted.forEach(function (g) {
    const t = String(g.scope || '').charAt(0) || 'G';
    if ((out.kind === 'G' && t === 'G') || ((out.kind === 'T' || out.kind === 'H') && t === 'H') || (out.kind === 'V' && t === 'V')) lines[g.key] = (lines[g.key] || 0) + g.n;
  });
  const items = {};
  let oldest = 0, newest = 0;
  const hexes = {};
  piles.forEach(function (x) {
    hexes[x.h] = true;
    Object.keys(x.p.items).forEach(function (key) { items[key] = (items[key] || 0) + (Number(x.p.items[key]) || 0); });
    const t = x.p.at || x.p.savedAt;
    if (t && (!oldest || t < oldest)) oldest = t;
    if (t > newest) newest = t;
  });
  out.hexes = Object.keys(hexes).length;
  out.piles = piles.length;
  out.oldest = oldest;
  out.newest = newest;
  const keys = {};
  Object.keys(items).forEach(function (key) { if (items[key] > 0) keys[key] = true; });
  Object.keys(lines).forEach(function (key) { keys[key] = true; });
  out.grid = Object.keys(keys).map(function (key) { return lines[key] ? [key, items[key] || 0, lines[key]] : [key, items[key] || 0]; });
  out.focus = botFocusList_().map(function (f) {
    return { c: f.c, n: f.n, big: !!f.big, crates: items[f.c + ':c'] || 0, loose: items[f.c] || 0, goal: (lines[f.c + ':c'] || 0) + (lines[f.c] || 0) };
  });
  // detail des stockpiles du lieu, comme la page Liste du site : hexagone > ville > stockpile, dernier refresh (minuteur avant expiration)
  out.expire = STOCK_EXPIRE_H;
  out.list = piles.map(function (x) {
    const p = x.p;
    return { h: botHex_(meta, p.hex).name, r: roleOf(p.hex) || '', t: p.town || p.place || '', n: p.name || '', k: p.type || '', rf: p.refreshAt || 0 };
  }).sort(function (a, b) {
    return botCmp_(a.h, b.h) || botCmp_(a.t, b.t) || botCmp_(a.n, b.n);
  });
  return out;
}
// ordre des noms : nombres dans l'ordre (01, 02, 10), Public apres les stockpiles reserves, sans tenir compte des accents ni des majuscules
function botCmp_(a, b) {
  const x = stockNorm_(a), y = stockNorm_(b), px = x === 'public', py = y === 'public';
  if (px !== py) return px ? 1 : -1;
  const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
  if (nx && ny) return Number(x) - Number(y);
  return x < y ? -1 : x > y ? 1 : 0;
}

// vitesse et fin estimee : meme calcul que le Scanner tech (speed, margin et treeState de js/arbre.js, 18/12/2026) : changer les deux ensemble.
// Vitesse = moyenne ponderee de la pente des releves du tier en cours (48 dernieres heures, au moins 2 releves sur 30 min, poids = heures couvertes)
// et de la vitesse moyenne du tier d'avant (pente de tous ses releves s'ils couvrent au moins 3 h, poids 12 h) ; premier releve d'un tier :
// vitesse du tier d'avant seule (src 'prev'). Fourchette pm (ms) : 1 h + 15 % des heures restantes au dernier releve, doublee avec 'prev'.
const TECH_WIN_H = 48, TECH_MIX_H = 12, TECH_PREV_SPAN = 3, TECH_PM_A = 1, TECH_PM_B = 0.15;
function techSlope_(P) {   // pente (moindres carres) en %/h, jamais negative
  const xs = P.map(function (x) { return (x.at - P[0].at) / 36e5; });
  const mx = xs.reduce(function (s, v) { return s + v; }, 0) / xs.length;
  const my = P.reduce(function (s, x) { return s + x.pct; }, 0) / P.length;
  let nu = 0, de = 0;
  P.forEach(function (x, i) { nu += (xs[i] - mx) * (x.pct - my); de += (xs[i] - mx) * (xs[i] - mx); });
  return de ? Math.max(0, nu / de) : 0;
}
// C : releves du tier en cours, B : releves du tier d'avant (tries par heure) ; { rate (null : pas assez de releves), src ('mix', 'cur', 'prev') }
function techSpeed_(C, B) {
  const last = C[C.length - 1];
  const P = C.filter(function (x) { return x.at >= last.at - TECH_WIN_H * 36e5; }), span = (last.at - P[0].at) / 36e5;
  const obs = P.length >= 2 && span >= 0.5 ? techSlope_(P) : null;
  const bs = B.length >= 2 && (B[B.length - 1].at - B[0].at) / 36e5 >= TECH_PREV_SPAN ? techSlope_(B) : 0, prev = bs > 0.1 ? bs : null;
  if (obs !== null && prev) return { rate: (obs * span + prev * TECH_MIX_H) / (span + TECH_MIX_H), src: 'mix' };
  if (obs !== null) return { rate: obs, src: 'cur' };
  if (prev) return { rate: prev, src: 'prev' };
  return { rate: null, src: '' };
}

// avancement de la tech, comme le Scanner tech : tier en cours (le plus haut releve), dernier releve, vitesse, fin estimee et fourchette, tiers
function botTech_() {
  const w = war_(), nm = names_();
  const rows = cached_('TK', techRows_).filter(function (x) { return x.war === w.n; });
  return { war: w.n, full: BOT_TECH_FULL, trees: TECH_TREES.map(function (tree) {
    const R = rows.filter(function (x) { return x.tree === tree; }).sort(function (a, b) { return a.at - b.at; });
    if (!R.length) return { tree: tree, cur: 0 };
    const cur = Math.max.apply(null, R.map(function (x) { return x.tier; }));
    const C = R.filter(function (x) { return x.tier === cur; }), last = C[C.length - 1];
    const sp = techSpeed_(C, R.filter(function (x) { return x.tier === cur - 1; })), rate = sp.rate;
    const eta = rate > 0.01 && last.pct < BOT_TECH_FULL ? last.at + (BOT_TECH_FULL - last.pct) / rate * 36e5 : 0;
    const pm = eta ? Math.max(1, TECH_PM_A + TECH_PM_B * (eta - last.at) / 36e5) * (sp.src === 'prev' ? 2 : 1) * 36e5 : 0;
    const tiers = [];
    for (let t = 1; t <= cur; t++) {
      const L = R.filter(function (x) { return x.tier === t; });
      tiers.push({ k: t, pct: L.length ? L[L.length - 1].pct : null, done: t < cur });
    }
    return { tree: tree, cur: cur, pct: last.pct, at: last.at, who: nm[last.email] || last.pseudo || '?', n: R.length, rate: rate, src: sp.src, eta: eta, pm: pm, tiers: tiers };
  }) };
}

/* ---------- Outils ---------- */
/* Reglages du script (proprietes) : prop_ lit chacun une seule fois par appel, puis le garde en memoire (Google : 50 000 lectures et ecritures de
   proprietes par jour). Lu directement (props_) : ce qu'un autre appel peut changer entre-temps, c'est-a-dire les sessions (s_...), les jetons
   Discord (dt_...), DISCORD_STATE et DISCORD_AGAIN. */
const PROPS_ = {};
function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) {
  if (PROPS_[k] === undefined) PROPS_[k] = String(props_().getProperty(k) || '').trim();
  return PROPS_[k];
}
function propSet_(k, v) {
  props_().setProperty(k, v);
  PROPS_[k] = v;
}

let SS_ = null;
function ss_() {
  if (!SS_) SS_ = SpreadsheetApp.openById(prop_('SHEET_ID'));
  return SS_;
}

const CHECKED_ = {};
function sheet_(n) {
  const ss = ss_();
  let sh = ss.getSheetByName(n);
  if (!sh && HEAD[n]) {
    sh = ss.insertSheet(n);
    sh.appendRow(HEAD[n]);
    sh.setFrozenRows(1);
  } else if (sh && HEAD[n] && !CHECKED_[n]) {
    // colonnes ajoutees par une mise a jour : on complete la ligne d'en-tete, sans toucher aux donnees
    if (sh.getLastColumn() < HEAD[n].length) sh.getRange(1, 1, 1, HEAD[n].length).setValues([HEAD[n]]).setFontWeight('bold');
  }
  CHECKED_[n] = true;
  return sh;
}

function rows_(n) {
  const sh = sheet_(n);
  const lr = sh.getLastRow();
  if (lr < 2) return [];
  return sh.getRange(2, 1, lr - 1, HEAD[n].length).getValues();
}

// onglet Config : lu une fois par appel, en cache (cle C)
let CONFIG_ = null;
function configRows_() {
  if (TOUCHED_.C) return rows_('Config'); // modifie pendant cet appel : toujours relu
  if (CONFIG_ === null) CONFIG_ = cached_('C', function () { return rows_('Config'); });
  return CONFIG_;
}

function getConfig_(k) {
  const r = configRows_();
  for (let i = 0; i < r.length; i++) if (r[i][0] === k) return r[i][1];
  return null;
}

function setConfig_(k, v) {
  dirty_('C');
  const sh = sheet_('Config');
  const r = rows_('Config');
  for (let i = 0; i < r.length; i++) {
    if (r[i][0] === k) { sh.getRange(i + 2, 2).setValue(v); return; }
  }
  sh.appendRow([k, v]);
}

/* Verrou du script : une ecriture a la fois. Avant de le rendre : ecritures envoyees au Sheet (flush),
   puis parties du cache touchees videes, pour que la lecture suivante voie la modification. */
let LOCKED_ = false;
function locked_(fn) {
  if (LOCKED_) return fn();
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  LOCKED_ = true;
  try {
    return fn();
  } finally {
    try { SpreadsheetApp.flush(); flushDirty_(); } catch (e) { console.warn('Cache : ' + e); }
    LOCKED_ = false;
    l.releaseLock();
  }
}

/* ---------- Cache ----------
   Une donnee = une cle, ou plusieurs morceaux si elle depasse CACHE_PART : « n|jeton|debut », puis « jeton|suite » dans cle.1, cle.2...
   cached_ : lit le cache, sinon relit le Sheet sous le verrou (une ecriture ne peut pas passer entre la lecture et la mise en cache). */
const TOUCHED_ = {}, PENDING_ = {};
let PRE_ = null;
const PRE_HAS_ = {};

function cache_() { return CacheService.getScriptCache(); }

function cacheKeys_(k) {
  const a = [k];
  for (let i = 1; i < CACHE_MAX; i++) a.push(k + '.' + i);
  return a;
}

// debut de chaque appel : session, Utilisateurs, Config et la donnee de l'action, lus en une fois
function prefetch_(sid, a) {
  const fam = ['U', 'C', 'DM'];
  if (a === 'list' || a === 'boot') fam.push('L');
  else if (a === 'techList') fam.push('TK', 'TT');
  else if (a === 'eventList') fam.push('EV', 'ES');
  else if (a === 'motJour' || a === 'motVeille') fam.push('MT', 'MO');
  else if (a === 'motVoir') fam.push('MO');
  const keys = ['dc_roles2'];
  if (typeof sid === 'string' && SID_RE.test(sid)) keys.push('s_' + sid);
  fam.forEach(function (k) { cacheKeys_(k).forEach(function (x) { keys.push(x); }); });
  try {
    PRE_ = cache_().getAll(keys) || {};
    keys.forEach(function (k) { PRE_HAS_[k] = true; });
  } catch (e) { PRE_ = null; }
}

// une seule cle (session, roles Discord)
function cacheGet1_(k) {
  if (PRE_ && PRE_HAS_[k]) return PRE_[k] || null;
  try { return cache_().get(k); } catch (e) { return null; }
}

// fresh : relire le cache (pas la lecture du debut d'appel)
function cacheGet_(k, fresh) {
  let got;
  if (!fresh && PRE_ && PRE_HAS_[k]) got = PRE_;
  else { try { got = cache_().getAll(cacheKeys_(k)) || {}; } catch (e) { return null; } }
  const head = got[k];
  if (!head) return null;
  const a = head.indexOf('|'), b = head.indexOf('|', a + 1);
  if (a < 1 || b < 0) return null;
  const n = Number(head.slice(0, a)), tok = head.slice(a + 1, b);
  let s = head.slice(b + 1);
  for (let i = 1; i < n; i++) {
    const c = got[k + '.' + i];
    if (!c || c.slice(0, tok.length + 1) !== tok + '|') return null;
    s += c.slice(tok.length + 1);
  }
  try { return JSON.parse(s); } catch (e) { return null; }
}

function cachePut_(k, v) {
  const s = JSON.stringify(v), parts = [];
  let i = 0;
  while (i < s.length) {
    let j = Math.min(s.length, i + CACHE_PART);
    const c = s.charCodeAt(j - 1);
    if (j < s.length && c >= 0xD800 && c <= 0xDBFF) j--; // ne pas couper un emoji en deux
    parts.push(s.slice(i, j));
    i = j;
  }
  if (!parts.length) parts.push('');
  if (parts.length > CACHE_MAX) return;
  const tok = Utilities.getUuid().replace(/-/g, '').slice(0, 8), o = {};
  parts.forEach(function (p, n) { o[n ? k + '.' + n : k] = n ? tok + '|' + p : parts.length + '|' + tok + '|' + p; });
  try { cache_().putAll(o, CACHE_TTL); } catch (e) { console.warn('Cache ' + k + ' : ' + e); }
}

function cached_(k, build) {
  if (TOUCHED_[k]) return build(); // modifiee pendant cet appel : lue dans le Sheet
  const hit = cacheGet_(k);
  if (hit !== null) return hit;
  if (LOCKED_) { const v = build(); if (!TOUCHED_[k]) cachePut_(k, v); return v; }
  const l = LockService.getScriptLock();
  if (!l.tryLock(1500)) return build(); // ecriture longue en cours : lu dans le Sheet, sans mise en cache
  LOCKED_ = true;
  try {
    const again = cacheGet_(k, true); // refaite par un autre appel pendant l'attente du verrou
    if (again !== null) return again;
    const v = build();
    if (!TOUCHED_[k]) cachePut_(k, v);
    return v;
  } finally {
    try { flushDirty_(); } catch (e) { console.warn('Cache : ' + e); }
    LOCKED_ = false;
    l.releaseLock();
  }
}

// a appeler avant d'ecrire : les lectures suivantes de cet appel passent par le Sheet, et le cache est vide en rendant le verrou
function dirty_() {
  for (let i = 0; i < arguments.length; i++) {
    const k = arguments[i];
    TOUCHED_[k] = PENDING_[k] = true;
    if (k === 'U') { USERS_ = null; NAMES_ = null; }
    if (k === 'C') CONFIG_ = null;
  }
}

// ecritures envoyees au Sheet, puis parties du cache touchees videes
function flushDirty_() {
  const ks = Object.keys(PENDING_);
  if (!ks.length) return;
  SpreadsheetApp.flush();
  const all = [];
  ks.forEach(function (k) { cacheKeys_(k).forEach(function (x) { all.push(x); }); });
  cache_().removeAll(all);
  ks.forEach(function (k) { delete PENDING_[k]; }); // garde les cles si le cache n'a pas repondu : nouvel essai en fin d'appel
}

function ms_(v) {
  if (v instanceof Date) return v.getTime();
  if (!v) return 0;
  const n = Number(new Date(v));
  return isFinite(n) ? n : 0;
}

function num_(v, min, max) {
  const n = Number(String(v).replace(',', '.'));
  if (!isFinite(n) || n < min || n > max) throw new Error('invalid_number');
  return n;
}

function str_(v, min, max) {
  const s = String(v === undefined || v === null ? '' : v).trim();
  if (s.length < min || s.length > max) throw new Error('invalid_text');
  return s;
}

function safe_(s) {
  s = String(s === undefined || s === null ? '' : s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
