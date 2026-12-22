/* KRGG HOME - API (Google Apps Script)
   A coller dans le Sheet : Extensions > Apps Script > Code.gs (remplacer tout le contenu).
   Connexion par Discord : propriete du script DISCORD_CLIENT_SECRET (et DISCORD_BOT_TOKEN, facultatif : noms et couleurs des roles,
   evenements du serveur), jamais dans le repo.
   Commandes Discord /stock et /tech : partie « Bot Discord » plus bas (relais Cloudflare outils/discord-relay.js, cle DISCORD_RELAY_KEY).
   Logistique sur Cloudflare (migration en cours) : partie « Logistique (Cloudflare) » plus bas (Worker krgg-api, cle LOGI_KEY). */

/* ---------- Discord : application « KRGG HOME ». Connexion avec identify + guilds.members.read : la fiche de membre du serveur KRGG
   (nom, photo, roles, arrivee) est lue avec le jeton de la personne, car Discord bloque le bot quand il appelle depuis Apps Script (code 40333).
   Le bot, facultatif, sert aux noms et couleurs des roles et aux evenements du serveur (page Evenements). S'il est bloque, il passe par
   le relais facultatif DISCORD_RELAY (Cloudflare Worker, outils/discord-relay.js). ---------- */
const DC_CLIENT_ID = '1580670637133795526';
const DC_GUILD = '815567975603109909';                      // serveur Discord KRGG
const DC_OWNER = '882630896421863524';                      // proprietaire de l'appli : toujours admin
const DC_REDIRECT = 'https://aristant.github.io/krgg-msup/';
const DC_API = 'https://discord.com/api/v10';
// grades Foxhole, du plus haut au plus bas : il en faut un pour demander l'acces (nom de secours si Discord ne repond pas)
const DC_RANKS = [
  ['1447590671874658365', 'Foxhole GM ⁂'], ['816614320217260072', 'Officer FOX ✬'], ['880522838237384744', 'Adjudant-chef ≣'],
  ['880533926651789362', 'Adjudant ∷'], ['880533926538510366', 'Sergent-chef ≡'], ['815568617718415412', 'Sergent ⊟'],
  ['880533927314456607', 'Caporal-chef ◉'], ['880541370920620112', 'Caporal ◎'], ['844969020418687017', '1er classe ⊙']
];
// admins de l'appli d'office : admin, modo, Foxhole GM, Officer FOX
const DC_ADMINS = ['1063679626884436050', '1447590668083003493', '1447590671874658365', '816614320217260072'];
const DC_NAMES = { '1063679626884436050': 'Admin', '1447590668083003493': 'Modo' }; // noms de secours (le reste : DC_RANKS)
const DC_SYNC = 30 * 6e4;                                   // profil Discord relu au plus toutes les 30 min (action me, appelee en arriere-plan par le site)
const DC_SYNC_MAX = 2 * 36e5;                               // autres actions : profil relu seulement s'il date de plus de 2 h (le site n'attend pas Discord)
const SESSION_DAYS = 30;
const SESSION_MAX = 6;                                      // sessions gardees par compte (appareils connectes) : a la connexion suivante, les plus anciennes sont fermees
const SID_RE = /^[0-9a-f]{64}$/;                            // session : 64 chiffres hexadecimaux (login_) ; autre chose : refusee sans rien lire
const SEC_V = 1;                                            // 1 : corrections de l'audit du 19 decembre 2026 (sessions, identifiant du compte dans me) ; rendu par doGet
const MSUP_V = 1;                                           // message Discord des MSUP, 1 : volet « Stock suffisant » et mise a jour juste apres une saisie du site (19 decembre 2026) ; rendu par doGet
const API_V = 2;                                            // 2 : cache, boot, list avec version, move groupe
const MOT_V = 2;                                            // mot du jour, 1 : mots et classement dans le Sheet (22 decembre 2026) ; 2 : classement de la veille pour l'annonce Discord (motVeille) ; rendu par doGet
/* Cache (CacheService) : session, Utilisateurs, Config, liste des structures, stockpiles, todolists, releves tech, tiers de l'arbre tech, mot du jour.
   Toute ecriture vide la partie du cache qu'elle touche. Modification faite a la main dans le Sheet principal : cache vide tout seul (onEdit) ;
   dans le Sheet des stockpiles : visible au plus tard apres CACHE_TTL, ou tout de suite en lancant viderCache() depuis l'editeur. */
const CACHE_TTL = 600;                                      // 10 min
const CACHE_PART = 30000;                                   // caracteres par morceau (CacheService : 100 Ko par cle)
const CACHE_MAX = 40;                                       // morceaux au plus par donnee
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
const LINKS = ['townhall', 'relic', 'safehouse']; // batiments de la carte de guerre suivis par les membres
const MAKE = ['tunnel', 'bunker', 'encampment']; // structures qu'un membre pose a la main sur la carte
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
    'cree_le', 'cree_par', 'createur', 'maj_le', 'maj_par'],
  Mots: ['jour', 'Foxhole FR', 'Foxhole EN', 'Foxhole 中文', 'Foxhole pinyin', 'Normal FR', 'Normal EN', 'Normal 中文', 'Normal pinyin'],
  MotsScores: ['date', 'compte', 'pseudo', 'mode', 'jour', 'langue', 'essais', 'points', 'mots']
};

/* ---------- Installation : lancer une fois depuis l'éditeur ---------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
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
  // logi : version de ce script pour la logistique et date de la bascule vers Cloudflare (0 = pas faite), verifiees par exportLogistique()
  // sec : niveau des corrections de securite (SEC_V), msup : version du message Discord des MSUP (MSUP_V), mot : version du mot du jour (MOT_V),
  // pour verifier d'un simple GET que la version publiee est la bonne
  const out = { ok: true, data: 'KRGG HOME API', logi: { v: LOGI_V, on: Number(PropertiesService.getScriptProperties().getProperty('LOGI_ON')) || 0 }, sec: SEC_V, msup: MSUP_V, mot: MOT_V };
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

// a lancer depuis l'editeur apres une modification faite a la main dans le Sheet des stockpiles
function viderCache() {
  const all = [];
  ['U', 'C', 'L', 'SK', 'TD', 'TK', 'TT', 'FO', 'EV', 'MT', 'MO'].forEach(function (k) { cacheKeys_(k).forEach(function (x) { all.push(x); }); });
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
  // apres la bascule : logistique sur Cloudflare (appel de l'ancien site transmis). Session verifiee ici d'abord (19 decembre 2026) :
  // session inventee ou compte pas encore valide : refuse ici, sans appel au Worker (memes erreurs que lui : auth, blocked, forbidden...)
  if (LOGI_RE.test(String(a)) && logiOn_()) {
    prefetch_(req.session, 'logi');
    const w = auth_(req.session, DC_SYNC_MAX);
    if (w.role !== 'member' && w.role !== 'admin') throw new Error('forbidden');
    return logiForward_(req);
  }
  prefetch_(req.session, a);
  // me : appele par le site en arriere-plan (demarrage puis toutes les 30 min) : profil Discord relu, « vu le » mis a jour ;
  // id : identifiant opaque et stable du compte (meme que la vue admin), pour l'outil Intel (auteur d'un groupe)
  const u = auth_(req.session, a === 'me' ? DC_SYNC : DC_SYNC_MAX);
  if (a === 'me') { touch_(u); const me = pub_(u); me.id = uid_(u.email); return me; }
  // boot : demarrage du site, utilisateur et liste en un seul appel
  if (a === 'boot') return { user: pub_(u), list: u.role === 'member' || u.role === 'admin' ? list_(u, req) : null, api: API_V };
  if (a === 'logout') { dropSession_(req.session); return true; }
  if (u.role !== 'member' && u.role !== 'admin') throw new Error('forbidden');
  if (a === 'list') return list_(u, req);
  if (a === 'update') return update_(u, req);
  if (a === 'link') return link_(u, req);
  if (a === 'history') return { now: Date.now(), war: war_(), rows: history_() };
  // structures posees a la main : chaque membre en pose et gere les siennes, un admin les gere toutes (own_)
  if (a === 'create') return create_(u, req);
  if (a === 'edit') return edit_(u, req);
  if (a === 'move') return move_(u, req);
  if (a === 'delete') return delete_(u, req);
  if (String(a).indexOf('stock') === 0) return logiOr_(req, function () { return stock_(u, a, req); }); // stockpiles : roles verifies dans stock_
  if (String(a).indexOf('todo') === 0) return logiOr_(req, function () { return todo_(u, a, req); });   // todolists : tout membre voit et valide, les admins gerent
  if (String(a).indexOf('order') === 0) return logiOr_(req, function () { return order_(u, a, req); }); // commandes Facilities : tout membre commande, les admins traitent
  if (String(a).indexOf('tech') === 0) return tech_(u, a, req);   // scanner tech : releves partages et arbre de la guerre, tout membre enregistre
  if (String(a).indexOf('event') === 0) return event_(u, a, req); // evenements : Discord (bot) et site, tout membre en ajoute
  if (String(a).indexOf('mot') === 0) return mot_(u, a, req);     // mot du jour : mots, parties finies et classement, tout membre joue
  if (a === 'botFocus') return botFocusGet_();                     // objets mis en avant : lus par tout membre (statistiques des stockpiles), modifies par les admins
  if (u.role !== 'admin') throw new Error('forbidden');
  switch (a) {
    case 'users': return rows_('Utilisateurs').map(function (r, i) { return userObj_(r, i + 2); }).filter(function (x) { return x.email; }).map(function (x) { return adminUser_(x, u); });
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
// le site renvoie le code donne par Discord : jeton de la personne -> compte Discord -> fiche de membre du serveur KRGG
function login_(req) {
  const code = str_(req.code, 6, 200);
  const secret = dcSecret_();
  if (!secret) throw new Error('discord_props');
  const tk = dcFetch_('https://discord.com/api/oauth2/token', { method: 'post', basic: DC_CLIENT_ID + ':' + secret, form: { grant_type: 'authorization_code', code: code, redirect_uri: DC_REDIRECT } });
  if (!tk.code || tk.code >= 500 || tk.code === 429) throw new Error('discord_down');
  if (tk.code !== 200 || !tk.json || !tk.json.access_token) throw new Error('auth');
  const rd = dcRead_(tk.json.access_token);
  const id = String(rd.me.id), own = id === DC_OWNER;
  let pr = rd.m ? dcProfile_(id, rd.me, rd.m) : null;
  if (!pr && !own) throw new Error('not_member');
  if (!own && !dcAllowed_(pr.roles)) throw new Error('no_role');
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
    PropertiesService.getScriptProperties().setProperty('s_' + sid, raw);
    try { cache_().put('s_' + sid, raw, 21600); } catch (e) { /* relue dans les proprietes */ }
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
    raw = PropertiesService.getScriptProperties().getProperty(k);
    if (raw) { try { cache_().put(k, raw, 21600); } catch (e) { /* relue la prochaine fois */ } }
  }
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function dropSession_(sid) {
  PropertiesService.getScriptProperties().deleteProperty('s_' + sid);
  try { cache_().remove('s_' + sid); } catch (e) { /* expire tout seul */ }
}

// a chaque connexion : sessions expirees effacees ; email : compte qui se connecte, ses sessions les plus anciennes sont fermees
// pour qu'il n'en garde pas plus de SESSION_MAX avec la nouvelle (les proprietes du script ont une taille limitee)
function purgeSessions_(email) {
  const p = PropertiesService.getScriptProperties();
  const all = p.getProperties();
  const now = Date.now(), gone = [], mine = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('s_') !== 0) return;
    let s = null;
    try { s = JSON.parse(all[k]); } catch (e) { s = null; }
    if (!s || s.x < now) { p.deleteProperty(k); gone.push(k); return; }
    if (email && s.e === email) mine.push([k, Number(s.x) || 0]);
  });
  mine.sort(function (a, b) { return b[1] - a[1]; }).slice(SESSION_MAX - 1).forEach(function (m) { p.deleteProperty(m[0]); gone.push(m[0]); });
  if (gone.length) { try { cache_().removeAll(gone); } catch (e) { /* expire tout seul */ } }
}

function killSessions_(email) {
  const p = PropertiesService.getScriptProperties();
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
  // role de l'appli : proprietaire toujours admin ; bloque ; admin d'office par un role Discord (admin, modo, GM, officier) ;
  // sinon le role choisi dans Admin (admin a la main, membre, en attente)
  const stored = ROLES.indexOf(r[2]) >= 0 ? r[2] : 'pending';
  const role = email && email === owner_() ? 'admin' : stored === 'blocked' ? 'blocked' : dcAdmin_(roles.map(String)) ? 'admin' : stored;
  return {
    row: row, email: email, pseudo: String(r[1] || ''), role: role, createdAt: ms_(r[3]), lastSeen: ms_(r[4]),
    username: String(r[5] || ''), avatar: String(r[6] || ''), roles: roles.map(String),
    joined: ms_(r[9]), dcreated: ms_(r[10]), sync: ms_(r[11])
  };
}

function pub_(u) {
  return { pseudo: u.pseudo, role: u.role, avatar: u.avatar, rank: dcRank_(u.roles), createdAt: u.createdAt, lastSeen: u.lastSeen };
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
    id: uid_(t.email), pseudo: t.pseudo, role: t.role, createdAt: t.createdAt, lastSeen: t.lastSeen, self: t.email === me.email, owner: t.email === owner_(),
    discord: t.email.indexOf('d:') === 0, username: t.username, avatar: t.avatar, rank: dcRank_(t.roles), roles: roles,
    joined: t.joined, dcreated: t.dcreated, auto: dcAdmin_(t.roles)
  };
}

function owner_() {
  return 'd:' + DC_OWNER;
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
  if (o.bot) h.Authorization = 'Bot ' + String(PropertiesService.getScriptProperties().getProperty('DISCORD_BOT_TOKEN') || '').trim();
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
  const all = PropertiesService.getScriptProperties().getProperties();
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
  CacheService.getScriptCache().remove('dc_roles');
  Logger.log('Fin du test : si tout est OK, reconnecte-toi sur le site.');
}

const dcSecret_ = () => String(PropertiesService.getScriptProperties().getProperty('DISCORD_CLIENT_SECRET') || '').trim();
const dcBot_ = () => String(PropertiesService.getScriptProperties().getProperty('DISCORD_BOT_TOKEN') || '').trim();
const dcRelayUrl_ = () => String(PropertiesService.getScriptProperties().getProperty('DISCORD_RELAY') || '').trim().replace(/\/+$/, '');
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
  const relay = dcRelayUrl_(), key = String(PropertiesService.getScriptProperties().getProperty('DISCORD_RELAY_KEY') || '').trim();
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
  PropertiesService.getScriptProperties().setProperty('dt_' + id, JSON.stringify({ a: j.access_token, r: j.refresh_token || '', x: Date.now() + (Number(j.expires_in) || 604800) * 1000 }));
}
function dcTok_(id) {
  const P = PropertiesService.getScriptProperties(), raw = P.getProperty('dt_' + id);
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

// roles du serveur (nom, couleur, position), gardes 6 h
let DC_ROLES_ = null;
function dcRoles_() {
  if (DC_ROLES_) return DC_ROLES_;
  const c = CacheService.getScriptCache(), hit = cacheGet1_('dc_roles');
  if (hit) { try { DC_ROLES_ = JSON.parse(hit); return DC_ROLES_; } catch (e) { DC_ROLES_ = null; } }
  const m = {};
  const r = dcBotOn_() ? dcBotGet_('/guilds/' + DC_GUILD + '/roles') : { code: 0 };
  if (r.code === 200 && Array.isArray(r.json)) {
    r.json.forEach(function (x) {
      const col = Number((x.colors && x.colors.primary_color) || x.color || 0);
      m[String(x.id)] = { n: String(x.name), c: col ? '#' + ('00000' + col.toString(16)).slice(-6) : '', p: Number(x.position) || 0 };
    });
  }
  // sans bot (ou bot bloque) : noms par defaut, nouvel essai dans 1 h
  c.put('dc_roles', JSON.stringify(m), Object.keys(m).length ? 21600 : 3600);
  DC_ROLES_ = m;
  return m;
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

// enregistre le profil Discord ; role de l'appli : admin d'office avec un role admin / modo / GM / officier, sinon membre une fois valide
function dcApply_(u, pr) {
  dirty_('U');
  const sh = sheet_('Utilisateurs'), raw = String(sh.getRange(u.row, 3).getValue());
  // le role choisi dans Admin est garde (admin a la main compris) ; un admin d'office par Discord est inscrit membre :
  // s'il perd ce role Discord, il reste membre sans repasser par la validation
  let role = ROLES.indexOf(raw) >= 0 ? raw : 'pending';
  if (role === 'pending' && dcAdmin_(pr.roles)) role = 'member';
  if (u.email === owner_()) role = 'admin';
  const rk = dcRank_(pr.roles);
  sh.getRange(u.row, 2, 1, 2).setValues([[safe_(pr.name || pr.username || '?'), role]]);
  sh.getRange(u.row, 6, 1, 7).setValues([[safe_(pr.username), pr.avatar, rk ? rk.n : '', JSON.stringify(pr.roles), pr.joined ? new Date(pr.joined) : '', pr.created ? new Date(pr.created) : '', new Date()]]);
  NAMES_ = null;
  return getUser_(u.email);
}

// profil relu au plus toutes les 30 min (max : DC_SYNC pour me, DC_SYNC_MAX pour le reste) : grade et photo a jour ;
// acces retire si la personne quitte le serveur ou perd son grade
function dcFresh_(u, max) {
  if (Date.now() - u.sync < max) return u;
  const id = u.email.slice(2), own = u.email === owner_(), P = PropertiesService.getScriptProperties();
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
  if (!own && (!pr || !dcAllowed_(pr.roles))) {
    locked_(function () {
      dirty_('U');
      const f = getUser_(u.email);
      const sh = sheet_('Utilisateurs');
      if (f) {
        if (f.role !== 'blocked') sh.getRange(f.row, 3).setValue('pending'); // un admin devra le revalider
        if (pr) sh.getRange(f.row, 9).setValue(JSON.stringify(pr.roles));
        sh.getRange(f.row, 12).setValue(new Date());
      }
      killSessions_(u.email);
      P.deleteProperty('dt_' + id);
    });
    throw new Error(pr ? 'no_role' : 'not_member');
  }
  return locked_(function () {
    dirty_('U');
    const f = getUser_(u.email);
    if (!f) throw new Error('auth');
    return dcApply_(f, pr || dcBasic_(rd.me));
  });
}

let SALT_ = null;
function uid_(email) {
  if (SALT_ === null) {
    const p = PropertiesService.getScriptProperties();
    SALT_ = p.getProperty('UID_SALT');
    if (!SALT_) { SALT_ = Utilities.getUuid(); p.setProperty('UID_SALT', SALT_); }
  }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, SALT_ + '|' + email, Utilities.Charset.UTF_8)
    .slice(0, 10).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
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

// valider (membre ou admin), changer le role ou bloquer ; les admins d'office par un role Discord se gerent sur Discord
function setRole_(u, req) {
  if (['member', 'admin', 'blocked'].indexOf(req.role) < 0) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('U');
    const t = target_(req);
    if (!t) throw new Error('not_found');
    if (t.email === u.email) throw new Error('self');
    if (t.email === owner_()) throw new Error('owner');
    if (dcAdmin_(t.roles)) throw new Error('auto_admin');
    sheet_('Utilisateurs').getRange(t.row, 3).setValue(req.role);
    if (req.role === 'blocked') killSessions_(t.email);
    t.role = req.role;
    return adminUser_(t, u);
  });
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
    dirty_('L', 'TK', 'TT', 'SK', 'TD');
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
    stockWarEnd_(w.n);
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
   Le lendemain a midi, le bot annonce le classement de la veille sur Discord (Worker krgg-api, qui le demande par motVeille).
   Cache : MT (mots d'hier, d'aujourd'hui et de demain), MO (parties des 2 dernieres semaines et statistiques de chaque joueur). */
const MOT_MODES = ['foxhole', 'normal'];
const MOT_ESSAIS = 6;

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
    const M = JSON.parse(UrlFetchApp.fetch(DISCORD_SITE + 'data/mots.json').getContentText());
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

// mots du jour, et dans chaque mode la partie deja finie du membre (sur un autre appareil) avec ses statistiques
function motJour_(u) {
  const d = motAuj_(), D = motScores_(), out = { day: d, w: motsJours_()[d], mine: {}, s: {} };
  MOT_MODES.forEach(function (m) { out.mine[m] = motMien_(D, u, m, d); out.s[m] = motStats_(D, u, m); });
  return out;
}

// partie finie, aujourd'hui ou hier (finie juste apres minuit, ou envoyee plus tard) ; renvoie le classement
function motFin_(u, req) {
  const m = motMode_(req), d = motJourOk_(req), l = String(req.lg || ''), g = req.g, ok = req.ok === true;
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
  const m = motMode_(req), d = motJourOk_(req), D = motScores_(), out = { mine: motMien_(D, u, m, d), s: motStats_(D, u, m) };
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
  // noms actuels des membres : qui a quitte l'appli n'est plus classe
  const nom = {};
  usersRows_().forEach(function (r, i) { const x = userObj_(r, i + 2); if (x.role === 'member' || x.role === 'admin') nom[x.email] = x.pseudo || '?'; });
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
function motMode_(req) {
  const m = String(req.mode || '');
  if (MOT_MODES.indexOf(m) < 0) throw new Error('invalid_text');
  return m;
}
function motJourOk_(req) {
  const auj = motAuj_();
  return Math.round(num_(req.day, auj - 1, auj));
}

/* ---------- Stockpiles (beta, ouverte a tous les membres valides ; suppression et objectifs : admins) ----------
   Sheet a part « KRGG HOME - Stockpiles », cree par stockSetup() (lancer une fois depuis l'editeur ;
   son identifiant va dans la propriete du script STOCK_SHEET_ID). Onglets :
     Stockpiles : un stockpile par ligne, contenu actuel en JSON (lu par l'app)
     Journal    : une ligne par saisie, avec les objets qui ont change (avant, apres)
     Objectifs  : minimum de caisses voulu par objet : partout, dans un hexagone (H:nom) ou une ville (V:hexagone|ville)
     Todolists, Validations : todolists des admins (craft, farm, deplacement) et ce que les joueurs disent avoir fait
     Hexagones  : type de chaque hexagone (Front, Midline, Backline, farm), applique a tous ses stockpiles
     puis un onglet par stockpile : une ligne par objet deja vu, une colonne par saisie (la plus recente a gauche).
   Une saisie = l'export du jeu colle dans l'app : il remplace tout le contenu du stockpile. */
const STOCK_ROLES = ['admin', 'member']; // tous les membres valides depuis le 12/12/2026 (toujours en beta)
const STOCK_HEAD = {
  Stockpiles: ['id', 'cle', 'hexagone', 'ville', 'batiment', 'nom', 'code', 'note', 'x', 'y', 'maj_jeu', 'maj_le', 'maj_par', 'cree_le', 'cree_par', 'onglet', 'contenu', 'saisies', 'type', 'lieu',
    'createur', 'refresh_le', 'refresh_par', 'refresh_avant'],
  Journal: ['date', 'date_jeu', 'stockpile_id', 'stockpile', 'email', 'pseudo', 'action', 'objets', 'caisses', 'changements', 'guerre'],
  Objectifs: ['cle', 'objectif', 'maj_le', 'maj_par', 'portee'],
  Todolists: ['id', 'type', 'titre', 'note', 'etat', 'depart', 'arrivee', 'lieu', 'lignes', 'cree_le', 'cree_par', 'maj_le', 'maj_par', 'envoyee_le', 'terminee_le', 'guerre'],
  Validations: ['id', 'todolist', 'ligne', 'quantite', 'date', 'email', 'pseudo'],
  Hexagones: ['hexagone', 'type', 'maj_le', 'maj_par'],
  Commandes: ['id', 'etat', 'objets', 'pour_le', 'livraison', 'stockpile_id', 'commentaire', 'cree_le', 'cree_par', 'demandeur', 'maj_le', 'maj_par',
    'acceptee_le', 'acceptee_par', 'production_le', 'production_par', 'livree_le', 'livree_par', 'annulee_le', 'annulee_par', 'motif', 'guerre']
};
const STOCK_ROLE = ['', 'front', 'mid', 'back', 'farm']; // type d'hexagone (avant le 12/12/2026 : de stockpile) : Front, Midline, Backline, zone de farm
const STOCK_EXPIRE_H = 50; // stockpile reserve supprime apres 50 h sans refresh en jeu, contenu passe en public (wiki Foxhole) ; site et bot Discord
const STOCK_FIXED = 4; // colonnes fixes d'un onglet de stockpile : ordre, cle, objet, categorie
const STOCK_KEEP = 200; // saisies gardees en colonnes dans l'onglet d'un stockpile (le journal garde tout)
const STOCK_BAT = { StorageFacility: 'Dépôt', Seaport: 'Port', AircraftDepot: 'Entrepôt à Avions' };

function stockSetup() {
  const p = PropertiesService.getScriptProperties();
  let ss = null;
  const id = p.getProperty('STOCK_SHEET_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('KRGG HOME - Stockpiles');
    p.setProperty('STOCK_SHEET_ID', ss.getId());
  }
  STOCK_SS_ = ss;
  Object.keys(STOCK_HEAD).forEach(function (n) { stockSheet_(n); });
  ss.getSheets().forEach(function (sh) {
    if (!STOCK_HEAD[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(sh);
  });
  viderCache();
  Logger.log('OK - Sheet des stockpiles : ' + ss.getUrl());
}

let STOCK_SS_ = null;
function stockSs_() {
  if (!STOCK_SS_) {
    const id = PropertiesService.getScriptProperties().getProperty('STOCK_SHEET_ID');
    if (!id) throw new Error('stock_setup');
    STOCK_SS_ = SpreadsheetApp.openById(id);
  }
  return STOCK_SS_;
}

const STOCK_CHECKED_ = {};
function stockSheet_(n) {
  const ss = stockSs_();
  let sh = ss.getSheetByName(n);
  if (!sh) {
    sh = ss.insertSheet(n);
    sh.appendRow(STOCK_HEAD[n]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, STOCK_HEAD[n].length).setFontWeight('bold');
  } else if (!STOCK_CHECKED_[n] && sh.getLastColumn() < STOCK_HEAD[n].length) {
    // colonnes ajoutees par une mise a jour : on complete la ligne d'en-tete, sans toucher aux donnees
    sh.getRange(1, 1, 1, STOCK_HEAD[n].length).setValues([STOCK_HEAD[n]]).setFontWeight('bold');
  }
  STOCK_CHECKED_[n] = true;
  return sh;
}

function stockRows_(n) {
  const sh = stockSheet_(n);
  const lr = sh.getLastRow();
  if (lr < 2) return [];
  return sh.getRange(2, 1, lr - 1, STOCK_HEAD[n].length).getValues();
}

function stock_(u, a, req) {
  if (STOCK_ROLES.indexOf(u.role) < 0) throw new Error('forbidden');
  const admin = u.role === 'admin';
  if (a === 'stockList') return stockList_(u);
  if (a === 'stockSave') return stockSave_(u, req);
  if (a === 'stockEdit') return stockEdit_(u, req);
  if (a === 'stockHistory') return stockHistory_(req);
  if (a === 'stockRefresh') return stockRefresh_(u, req);
  if (a === 'stockHex') return stockHex_(u, req);
  if (!admin) throw new Error('forbidden');
  if (a === 'stockDelete') return stockDelete_(u, req);
  if (a === 'stockGoal') return stockGoal_(u, req);
  throw new Error('unknown_action');
}

function stockPiles_() {
  return stockRows_('Stockpiles').map(function (r, i) {
    let items = {};
    try { items = JSON.parse(r[16] || '{}') || {}; } catch (e) { items = {}; }
    return {
      row: i + 2, id: String(r[0]), key: String(r[1]), hex: String(r[2]), town: String(r[3]), type: String(r[4]), name: String(r[5]),
      code: String(r[6]), note: String(r[7]), x: Number(r[8]) || 0, y: Number(r[9]) || 0, at: ms_(r[10]), savedAt: ms_(r[11]),
      by: String(r[12] || ''), createdAt: ms_(r[13]), createdBy: String(r[14] || ''), tab: String(r[15]), items: items, saves: Number(r[17]) || 0,
      role: STOCK_ROLE.indexOf(String(r[18] || '')) > 0 ? String(r[18]) : '', place: String(r[19] || ''),
      creator: String(r[20] || ''), refreshAt: ms_(r[21]), refreshBy: String(r[22] || ''), refreshPrev: String(r[23] || '')
    };
  }).filter(function (p) { return p.id; });
}

function stockRow_(p) {
  return [p.id, p.key, safe_(p.hex), safe_(p.town), safe_(p.type), safe_(p.name), safe_(p.code), safe_(p.note), p.x, p.y,
    p.at ? new Date(p.at) : '', p.savedAt ? new Date(p.savedAt) : '', safe_(p.by), p.createdAt ? new Date(p.createdAt) : '',
    safe_(p.createdBy), p.tab, JSON.stringify(p.items), p.saves, p.role || '', safe_(p.place || ''),
    safe_(p.creator || ''), p.refreshAt ? new Date(p.refreshAt) : '', safe_(p.refreshBy || ''), p.refreshPrev || ''];
}

function stockPub_(p) {
  return { id: p.id, hex: p.hex, town: p.town, type: p.type, name: p.name, code: p.code, note: p.note, x: p.x, y: p.y,
    at: p.at, savedAt: p.savedAt, by: who_(p.by), createdAt: p.createdAt, items: p.items, saves: p.saves, role: p.role || '', place: p.place || '',
    creator: p.creator || '', refreshAt: p.refreshAt || 0, refreshBy: p.refreshBy ? who_(p.refreshBy) : '' };
}

// objectifs : [{ key, scope, n }] ; scope vide = tous les stockpiles, H:hexagone, V:hexagone|ville
function stockGoals_() {
  return stockRows_('Objectifs').filter(function (r) { return r[0] && Number(r[1]) > 0; })
    .map(function (r) { return { key: String(r[0]), scope: String(r[4] || ''), n: Number(r[1]) }; });
}

// stockpiles, objectifs et types d'hexagone en cache (cle SK) ; noms et membres relus a chaque appel
// apres la bascule : lus dans Cloudflare (bot Discord /stock ; le site, lui, n'appelle plus ce script pour la logistique)
function stockData_() {
  if (logiOn_()) return logiPost_({ key: logiKey_(), read: 'stock' });
  return cached_('SK', function () {
    let piles = stockPiles_();
    if (piles.some(function (p) { return !p.place; })) piles = stockMigrate_();
    return { piles: piles, goals: stockGoals_(), hexes: stockHexes_() };
  });
}
function stockList_(u) {
  const d = stockData_();
  return { now: Date.now(), war: war_(), piles: d.piles.map(stockPub_), goals: d.goals, hexes: d.hexes, members: stockMembers_(),
    expire: STOCK_EXPIRE_H, admin: u.role === 'admin' };
}

// type de chaque hexagone, applique a tous ses stockpiles : [{ hex, role }] (role vide = aucun, choisi expres)
function stockHexes_() {
  return stockRows_('Hexagones').filter(function (r) { return r[0]; })
    .map(function (r) { return { hex: String(r[0]), role: STOCK_ROLE.indexOf(String(r[1] || '')) > 0 ? String(r[1]) : '' }; });
}

// pseudos des membres valides : autocompletion du createur d'un stockpile
function stockMembers_() {
  const seen = {};
  return usersRows_().map(function (r, i) { return userObj_(r, i + 2); })
    .filter(function (x) { return x.email && x.pseudo && (x.role === 'admin' || x.role === 'member'); })
    .map(function (x) { return x.pseudo; })
    .filter(function (n) { const k = n.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; })
    .sort(function (a, b) { return a.localeCompare(b); });
}

/* Ville d'un stockpile : lieu « Major » le plus proche (API Foxhole, comme les messages Discord).
   L'export du jeu donne le lieu le plus proche, parfois un lieu-dit : il est garde dans la colonne lieu. */
function stockRegion_(meta, hex) {
  if (!meta) return null;
  if (meta.byName[hex]) return meta.byName[hex];
  const n = stockNorm_(hex);
  const k = Object.keys(meta.byName).filter(function (name) { return stockNorm_(name) === n; })[0];
  return k ? meta.byName[k] : null;
}
function stockTown_(hex, x, y) {
  try {
    const meta = discordMeta_();
    const reg = stockRegion_(meta, hex);
    if (!reg) return '';
    const majors = discordMajors_(reg, meta);
    if (!majors.length) return '';
    return discordSub_({ x: reg.cx - meta.hexW / 2 + x * meta.hexW, y: reg.cy - meta.hexH / 2 + y * meta.hexH }, majors);
  } catch (err) {
    console.warn('Stockpiles, ville : ' + err);
    return '';
  }
}

// stockpiles enregistres avant la colonne lieu : ville recalculee une fois (nouvel essai plus tard si l'API ne repond pas)
function stockMigrate_() {
  return locked_(function () {
    dirty_('SK');
    const all = stockPiles_();
    const sh = stockSheet_('Stockpiles');
    const ss = stockSs_();
    all.forEach(function (p) {
      if (p.place) return;
      const t = stockTown_(p.hex, p.x, p.y);
      const meta = t ? null : discordMeta_();
      if (!t && !(meta && !stockRegion_(meta, p.hex))) return; // API Foxhole muette : nouvel essai plus tard
      p.place = p.town || t || p.hex;
      p.town = t || p.town || p.hex;
      stockRetab_(ss, p);
      sh.getRange(p.row, 1, 1, STOCK_HEAD.Stockpiles.length).setValues([stockRow_(p)]);
    });
    return all;
  });
}

function stockNorm_(s) {
  return String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

// un stockpile = un batiment (hexagone + position exacte donnee par l'export) + le nom du stockpile (Public ou reserve)
function stockKey_(hex, x, y, name) {
  return stockNorm_(hex) + '|' + Number(x).toFixed(4) + '|' + Number(y).toFixed(4) + '|' + stockNorm_(name);
}

function stockItems_(o) {
  const out = {};
  if (!o || typeof o !== 'object') throw new Error('invalid_text');
  const keys = Object.keys(o);
  if (keys.length > 800) throw new Error('invalid_text');
  keys.forEach(function (k) {
    if (k.length < 1 || k.length > 80) throw new Error('invalid_text');
    const n = Math.round(num_(o[k], 0, 1e7));
    if (n > 0) out[k] = n;
  });
  return out;
}

function stockTabBase_(p) {
  return [p.town || p.hex, STOCK_BAT[p.type] || p.type, p.name].join(' · ').replace(/[\[\]\*\?\/\\:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
}
function stockTabName_(ss, p) {
  const base = stockTabBase_(p);
  let name = base, k = 2;
  while (ss.getSheetByName(name) || STOCK_HEAD[name]) name = base + ' (' + (k++) + ')';
  return name;
}

/* req.piles : [{ hex, town, type, name, x, y, at, items: {cle: caisses}, meta: {cle: [ordre, objet, categorie]} }]
   Chaque stockpile est traite a part : le resultat dit, pour chacun, s'il est enregistre ou pourquoi il ne l'est pas. */
// onglet renomme quand la ville du stockpile change (ville « Major » au lieu du lieu-dit de l'export)
function stockRetab_(ss, p) {
  const sh = p.tab ? ss.getSheetByName(p.tab) : null;
  if (!sh || p.tab.indexOf(stockTabBase_(p)) === 0) return;
  p.tab = stockTabName_(ss, p);
  sh.setName(p.tab);
}

function stockSave_(u, req) {
  const list = Array.isArray(req.piles) ? req.piles : [];
  if (!list.length || list.length > 20) throw new Error('invalid_text');
  // ville (API Foxhole) cherchee avant de prendre le verrou : les autres saisies n'attendent pas l'API
  const towns = list.map(function (q) {
    try { return stockTown_(str_(q.hex, 1, 60), num_(q.x, 0, 1), num_(q.y, 0, 1)); } catch (e) { return ''; }
  });
  return locked_(function () {
    dirty_('SK');
    const ss = stockSs_();
    const all = stockPiles_();
    const now = Date.now();
    const w = war_().n;
    return list.map(function (q, qi) {
      try {
        const v = {
          hex: str_(q.hex, 1, 60), town: str_(q.town, 0, 60), place: str_(q.place || q.town, 0, 60), type: str_(q.type, 1, 60), name: str_(q.name, 1, 60),
          x: num_(q.x, 0, 1), y: num_(q.y, 0, 1), at: Math.round(num_(q.at, 0, 1e14)), items: stockItems_(q.items)
        };
        const town = towns[qi];
        if (v.at > now + 6e5 || v.at < now - 30 * 864e5) v.at = now; // heure de l'export illisible : heure de la saisie
        const key = stockKey_(v.hex, v.x, v.y, v.name);
        let p = all.filter(function (o) { return o.key === key; })[0];
        if (p && v.at < p.at - 6e4) return { ok: false, error: 'stock_old', id: p.id };
        const fresh = !p;
        if (fresh) {
          p = { id: 'K' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), key: key, hex: v.hex, town: town || v.town || v.place, type: v.type,
            name: v.name, code: '', note: '', x: v.x, y: v.y, at: 0, savedAt: 0, by: '', createdAt: now, createdBy: u.email, tab: '', items: {}, saves: 0, role: '', place: v.place || town || v.hex,
            creator: '', refreshAt: 0, refreshBy: '', refreshPrev: '' };
          p.tab = stockTabName_(ss, p);
        } else {
          p.town = town || p.town; // API Foxhole muette : la ville deja connue reste
          p.place = v.place || p.place || p.town;
          stockRetab_(ss, p);
        }
        const changes = {};
        Object.keys(p.items).concat(Object.keys(v.items)).forEach(function (k) {
          const a = p.items[k] || 0, b = v.items[k] || 0;
          if (a !== b) changes[k] = [a, b];
        });
        p.items = v.items;
        p.at = v.at;
        p.savedAt = now;
        p.by = u.email;
        p.saves++;
        if (fresh) {
          const sh = stockSheet_('Stockpiles');
          sh.appendRow(stockRow_(p));
          p.row = sh.getLastRow();
          all.push(p);
        } else {
          stockSheet_('Stockpiles').getRange(p.row, 1, 1, STOCK_HEAD.Stockpiles.length).setValues([stockRow_(p)]);
        }
        stockTab_(ss, p, q.meta || {}, now, u);
        let crates = 0;
        Object.keys(v.items).forEach(function (k) { crates += v.items[k]; });
        stockSheet_('Journal').appendRow([new Date(now), new Date(v.at), p.id, safe_(p.tab), u.email, safe_(u.pseudo), fresh ? 'creation' : 'saisie',
          Object.keys(v.items).length, crates, JSON.stringify(changes), w]);
        return { ok: true, fresh: fresh, pile: stockPub_(p), changes: changes };
      } catch (err) {
        return { ok: false, error: String((err && err.message) || err) };
      }
    });
  });
}

// onglet du stockpile : nouvelle colonne a gauche des saisies precedentes, lignes ajoutees pour les objets jamais vus
function stockTab_(ss, p, meta, now, u) {
  let sh = ss.getSheetByName(p.tab);
  if (!sh) {
    sh = ss.insertSheet(p.tab);
    sh.getRange(1, 1, 1, STOCK_FIXED).setValues([['ordre', 'cle', 'objet', 'categorie']]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(STOCK_FIXED);
  }
  const lr = sh.getLastRow();
  const keys = lr > 1 ? sh.getRange(2, 2, lr - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const add = Object.keys(p.items).filter(function (k) { return keys.indexOf(k) < 0; });
  if (add.length) {
    sh.getRange(lr + 1, 1, add.length, STOCK_FIXED).setValues(add.map(function (k) {
      const m = Array.isArray(meta[k]) ? meta[k] : [];
      return [Number(m[0]) >= 0 && m[0] !== '' && m[0] !== undefined ? Number(m[0]) : 9999, k, safe_(String(m[1] || k).slice(0, 80)), safe_(String(m[2] || '').slice(0, 30))];
    }));
    sh.getRange(2, 1, keys.length + add.length, Math.max(sh.getLastColumn(), STOCK_FIXED)).sort(1);
  }
  const n = sh.getLastRow() - 1;
  sh.insertColumnBefore(STOCK_FIXED + 1);
  const head = Utilities.formatDate(new Date(p.at || now), 'Etc/UTC', 'yyyy-MM-dd HH:mm') + ' UTC · ' + (u.pseudo || '?');
  sh.getRange(1, STOCK_FIXED + 1).setValue(safe_(head)).setFontWeight('bold');
  if (n > 0) {
    const rows = sh.getRange(2, 2, n, 1).getValues();
    sh.getRange(2, STOCK_FIXED + 1, n, 1).setValues(rows.map(function (r) { return [p.items[String(r[0])] || 0]; }));
  }
  const max = STOCK_FIXED + STOCK_KEEP;
  if (sh.getLastColumn() > max) sh.deleteColumns(max + 1, sh.getLastColumn() - max);
}

function stockFind_(id) {
  const all = stockPiles_();
  for (let i = 0; i < all.length; i++) if (all[i].id === String(id)) return all[i];
  throw new Error('not_found');
}

// createur en jeu, code d'acces (stockpile reserve) et note : toute personne qui a acces aux stockpiles
// (le type se regle par hexagone depuis le 12/12/2026 ; role n'est change que s'il est envoye)
function stockEdit_(u, req) {
  const code = str_(req.code, 0, 20);
  const note = str_(req.note, 0, 200);
  const creator = req.creator === undefined ? null : str_(req.creator, 0, 40);
  const role = req.role === undefined ? null : String(req.role || '');
  if (role !== null && STOCK_ROLE.indexOf(role) < 0) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('SK');
    const p = stockFind_(req.id);
    p.code = code;
    p.note = note;
    if (creator !== null) p.creator = creator;
    if (role !== null) p.role = role;
    stockSheet_('Stockpiles').getRange(p.row, 1, 1, STOCK_HEAD.Stockpiles.length).setValues([stockRow_(p)]);
    return stockPub_(p);
  });
}

// refresh d'un stockpile reserve, fait en jeu et note ici ; undo : annule son propre refresh des 10 dernieres minutes
function stockRefresh_(u, req) {
  return locked_(function () {
    dirty_('SK');
    const p = stockFind_(req.id);
    if (req.undo) {
      if (p.refreshBy !== u.email || Date.now() - p.refreshAt > 10 * 6e4) throw new Error('forbidden');
      let prev = {};
      try { prev = JSON.parse(p.refreshPrev || '{}') || {}; } catch (e) { prev = {}; }
      p.refreshAt = Number(prev.at) || 0;
      p.refreshBy = String(prev.by || '');
      p.refreshPrev = '';
    } else {
      p.refreshPrev = JSON.stringify({ at: p.refreshAt || 0, by: p.refreshBy || '' });
      p.refreshAt = Date.now();
      p.refreshBy = u.email;
    }
    stockSheet_('Stockpiles').getRange(p.row, 1, 1, STOCK_HEAD.Stockpiles.length).setValues([stockRow_(p)]);
    return stockPub_(p);
  });
}

// type d'un hexagone (vide = aucun) : { hex, role } -> liste des types
function stockHex_(u, req) {
  const hex = str_(req.hex, 1, 60);
  const role = String(req.role || '');
  if (STOCK_ROLE.indexOf(role) < 0) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('SK');
    const sh = stockSheet_('Hexagones');
    const rows = stockRows_('Hexagones');
    const n = stockNorm_(hex);
    let i = -1;
    for (let j = 0; j < rows.length; j++) if (stockNorm_(rows[j][0]) === n) { i = j; break; }
    const v = [safe_(hex), role, new Date(), safe_(u.pseudo)];
    if (i >= 0) sh.getRange(i + 2, 1, 1, 4).setValues([v]); else sh.appendRow(v);
    return stockHexes_();
  });
}

function stockDelete_(u, req) {
  return locked_(function () {
    dirty_('SK');
    const p = stockFind_(req.id);
    const ss = stockSs_();
    stockSheet_('Stockpiles').deleteRow(p.row);
    const sh = ss.getSheetByName(p.tab);
    if (sh && ss.getSheets().length > 1) ss.deleteSheet(sh);
    stockSheet_('Journal').appendRow([new Date(), '', p.id, safe_(p.tab), u.email, safe_(u.pseudo), 'suppression', 0, 0, '{}', war_().n]);
    return true;
  });
}

// portee d'un objectif : vide (tous les stockpiles), H:hexagone ou V:hexagone|ville
function stockScope_(s) {
  s = String(s === undefined || s === null ? '' : s).trim();
  if (s && !/^H:[^|]{1,60}$/.test(s) && !/^V:[^|]{1,60}\|[^|]{1,60}$/.test(s)) throw new Error('invalid_text');
  return s;
}

// objectifs : { key, scope, n } (n = 0 retire l'objectif) ou { goals: [{ key, scope, n }] }
function stockGoal_(u, req) {
  const list = Array.isArray(req.goals) ? req.goals : [{ key: req.key, scope: req.scope, n: req.n }];
  if (!list.length || list.length > 500) throw new Error('invalid_text');
  const set = list.map(function (g) { return { key: str_(g.key, 1, 80), scope: stockScope_(g.scope), n: Math.round(num_(g.n, 0, 1e6)) }; });
  return locked_(function () {
    dirty_('SK');
    const sh = stockSheet_('Objectifs');
    const rows = stockRows_('Objectifs');
    const del = {};
    set.forEach(function (g) {
      let i = -1;
      for (let j = 0; j < rows.length; j++) if (String(rows[j][0]) === g.key && String(rows[j][4] || '') === g.scope && !del[j + 2]) { i = j; break; }
      if (i >= 0 && !g.n) del[i + 2] = true;
      else if (i >= 0) sh.getRange(i + 2, 2, 1, 4).setValues([[g.n, new Date(), safe_(u.pseudo), g.scope]]);
      else if (g.n) { sh.appendRow([safe_(g.key), g.n, new Date(), safe_(u.pseudo), g.scope]); rows.push([g.key, g.n, '', '', g.scope]); }
    });
    Object.keys(del).map(Number).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    return stockGoals_();
  });
}

// saisies d'un stockpile (id) ou de tous (sans id), de la plus recente a la plus ancienne
function stockHistory_(req) {
  const id = String(req.id || '');
  const lim = Math.min(5000, Math.max(1, Number(req.limit) || 30));
  const out = [];
  const rows = stockRows_('Journal');
  for (let i = rows.length - 1; i >= 0 && out.length < lim; i--) {
    const r = rows[i];
    if (id && String(r[2]) !== id) continue;
    let ch = {};
    try { ch = JSON.parse(r[9] || '{}') || {}; } catch (e) { ch = {}; }
    out.push([ms_(r[0]), ms_(r[1]), String(r[2]), String(r[3]), names_()[String(r[4]).toLowerCase()] || who_(r[5]) || '?', String(r[6]),
      Number(r[7]) || 0, Number(r[8]) || 0, ch, Number(r[10]) || 0]);
  }
  return { now: Date.now(), rows: out };
}

/* Fin de guerre : copie du Sheet des stockpiles (« ... - Guerre N »), puis remise a zero (les objectifs restent ; types d'hexagone remis a zero).
   Si la copie echoue, rien n'est efface. */
function stockWarEnd_(n) {
  if (!PropertiesService.getScriptProperties().getProperty('STOCK_SHEET_ID')) return;
  dirty_('SK', 'TD', 'FO');
  try {
    const ss = stockSs_();
    ss.copy('KRGG HOME - Stockpiles - Guerre ' + n);
    stockPiles_().forEach(function (p) {
      const sh = ss.getSheetByName(p.tab);
      if (sh && ss.getSheets().length > 1) ss.deleteSheet(sh);
    });
    ['Stockpiles', 'Journal', 'Todolists', 'Validations', 'Hexagones', 'Commandes'].forEach(function (name) {
      const sh = stockSheet_(name);
      if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    });
  } catch (err) {
    console.error('Stockpiles, fin de guerre : ' + err);
  }
}

/* ---------- Todolists ----------
   Creees par les admins, visibles et validees par tous les membres. Trois types :
     craft : objets a produire (caisses), en MPF et/ou en Factory, urgent ou non
     farm  : bmat, emat, hemat ou rmat a obtenir ; les joueurs declarent la ressource ramenee (salvage, soufre, composants)
     move  : objets a deplacer d'une ville a une autre (villes des stockpiles)
   Une ligne = un objet (cle du catalogue des stockpiles). Brouillon (admins) -> envoyee -> terminee quand tout est fait :
   une todolist terminee reste 30 min a l'ecran puis n'est plus affichee (elle reste dans le Sheet). */
const TODO_TYPES = ['craft', 'farm', 'move'];
const TODO_FARM = ['Cloth:c', 'Explosive:c', 'HeavyExplosive:c', 'Wood:c'];
const TODO_SHOW_DONE = 30 * 6e4;

function todo_(u, a, req) {
  switch (a) {
    case 'todoList': return todoList_(u, req);
    case 'todoStats': return todoStats_(u, req);
    case 'todoValidate': return todoValidate_(u, req);
    case 'todoUndo': return todoUndo_(u, req);
  }
  if (u.role !== 'admin') throw new Error('forbidden');
  switch (a) {
    case 'todoSave': return todoSave_(u, req);
    case 'todoDelete': return todoDelete_(u, req);
  }
  throw new Error('unknown_action');
}

function todoLists_() {
  return stockRows_('Todolists').map(function (r, i) {
    let lines = [];
    try { lines = JSON.parse(r[8] || '[]'); } catch (e) { lines = []; }
    return {
      row: i + 2, id: String(r[0]), type: String(r[1]), title: String(r[2] || ''), note: String(r[3] || ''), state: String(r[4] || 'draft'),
      from: String(r[5] || ''), to: String(r[6] || ''), place: String(r[7] || ''), lines: Array.isArray(lines) ? lines : [],
      createdAt: ms_(r[9]), createdBy: String(r[10] || ''), updatedAt: ms_(r[11]), updatedBy: String(r[12] || ''),
      sentAt: ms_(r[13]), doneAt: ms_(r[14]), war: Number(r[15]) || 0
    };
  }).filter(function (x) { return x.id; });
}

function todoRow_(x) {
  return [x.id, x.type, safe_(x.title), safe_(x.note), x.state, safe_(x.from), safe_(x.to), safe_(x.place), JSON.stringify(x.lines),
    x.createdAt ? new Date(x.createdAt) : '', safe_(x.createdBy), x.updatedAt ? new Date(x.updatedAt) : '', safe_(x.updatedBy),
    x.sentAt ? new Date(x.sentAt) : '', x.doneAt ? new Date(x.doneAt) : '', x.war];
}

function todoVals_() {
  return stockRows_('Validations').map(function (r, i) {
    return { row: i + 2, id: String(r[0]), list: String(r[1]), line: String(r[2]), q: Number(r[3]) || 0, at: ms_(r[4]), email: String(r[5] || ''), pseudo: String(r[6] || '') };
  }).filter(function (v) { return v.id; });
}

function todoFind_(id) {
  const x = todoLists_().filter(function (t) { return t.id === String(id || ''); })[0];
  if (!x) throw new Error('not_found');
  return x;
}

// quantite a atteindre : caisses (craft, move), ressource a ramener (farm, calculee par le site a la creation)
function todoTarget_(x, l) { return x.type === 'farm' ? Number(l.raw) || 0 : Number(l.n) || 0; }

function todoDone_(x, vals) {
  const done = {};
  vals.forEach(function (v) { if (v.list === x.id) done[v.line] = (done[v.line] || 0) + v.q; });
  return done;
}

// envoyee <-> terminee selon ce qui a ete valide ; ecrit la ligne si l'etat change
function todoState_(x, vals, now) {
  if (x.state === 'draft') return false;
  const done = todoDone_(x, vals);
  const full = x.lines.length > 0 && x.lines.every(function (l) { return (done[l.key] || 0) >= todoTarget_(x, l); });
  const was = x.state;
  if (full && x.state !== 'done') { x.state = 'done'; x.doneAt = now; }
  if (!full && x.state === 'done') { x.state = 'open'; x.doneAt = 0; }
  return was !== x.state;
}

function todoPub_(x, vals, u) {
  const mine = vals.filter(function (v) { return v.list === x.id; });
  return {
    id: x.id, type: x.type, title: x.title, note: x.note, state: x.state, from: x.from, to: x.to, place: x.place, lines: x.lines,
    createdAt: x.createdAt, by: who_(x.createdBy), updatedAt: x.updatedAt, sentAt: x.sentAt, doneAt: x.doneAt, done: todoDone_(x, vals),
    vals: mine.map(function (v) { return { id: v.id, line: v.line, q: v.q, at: v.at, who: v.pseudo || who_(v.email), mine: v.email === u.email }; })
  };
}

// brouillons pour les admins, todolists envoyees, terminees depuis moins de 30 min ; all : toutes (export des admins)
// todolists et validations en cache (cle TD) ; filtre et noms a chaque appel
function todoList_(u, req) {
  const d = cached_('TD', function () { return { lists: todoLists_(), vals: todoVals_() }; });
  const admin = u.role === 'admin', all = admin && !!req.all, now = Date.now(), vals = d.vals;
  const lists = d.lists.filter(function (x) {
    if (x.state === 'draft') return admin;
    if (x.state === 'done') return all || now - x.doneAt < TODO_SHOW_DONE;
    return true;
  });
  return { now: now, war: war_(), admin: admin, lists: lists.map(function (x) { return todoPub_(x, vals, u); }) };
}

// statistiques des stockpiles (tout membre) : validations des todolists envoyees, terminees comprises (todoList ne les montre que 30 min)
// rows : [date, pseudo, type de la todolist, objet, quantite] ; from : seulement les validations depuis cette date (ms)
function todoStats_(u, req) {
  const d = cached_('TD', function () { return { lists: todoLists_(), vals: todoVals_() }; });
  const from = Math.max(0, Number(req.from) || 0), type = {};
  d.lists.forEach(function (x) { if (x.state !== 'draft') type[x.id] = x.type; });
  return { now: Date.now(), rows: d.vals.filter(function (v) { return type[v.list] && v.at >= from; }).map(function (v) {
    return [v.at, v.pseudo || who_(v.email), type[v.list], v.line, v.q];
  }) };
}

// lieu d'une todolist : ville d'un stockpile, au format des objectifs (V:hexagone|ville)
function todoPlace_(v) {
  const s = stockScope_(v);
  if (s.indexOf('V:') !== 0) throw new Error('invalid_text');
  return s;
}

function todoSave_(u, req) {
  const type = String(req.type || '');
  if (TODO_TYPES.indexOf(type) < 0) throw new Error('invalid_text');
  const raw = Array.isArray(req.lines) ? req.lines : [];
  if (!raw.length || raw.length > 80) throw new Error('invalid_text');
  const seen = {};
  const lines = raw.map(function (l) {
    const key = str_(l && l.key, 1, 80);
    if (seen[key] || (type === 'farm' && TODO_FARM.indexOf(key) < 0)) throw new Error('invalid_text');
    seen[key] = true;
    const o = { key: key, n: Math.round(num_(l.n, 1, 1e7)) };
    if (type === 'craft') {
      o.urgent = !!l.urgent; o.mpf = !!l.mpf; o.fac = !!l.fac;
      if (!o.mpf && !o.fac) throw new Error('invalid_text');
      if (l.mode === 'b') { if (o.mpf === o.fac) throw new Error('invalid_text'); o.mode = 'b'; } // mode batiment : nombre de commandes, une seule usine
    }
    if (type === 'farm') o.raw = Math.round(num_(l.raw, 1, 1e9));
    return o;
  });
  const v = {
    title: str_(req.title, 0, 80), note: str_(req.note, 0, 300),
    from: type === 'move' ? todoPlace_(req.from) : '', to: type === 'move' ? todoPlace_(req.to) : '', place: type === 'farm' && req.place ? todoPlace_(req.place) : ''
  };
  if (type === 'move' && v.from === v.to) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('TD');
    const now = Date.now();
    let x = null;
    if (req.id) { x = todoFind_(req.id); if (x.type !== type) throw new Error('invalid_text'); }
    else x = { id: 'T' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), type: type, state: 'draft', createdAt: now, createdBy: u.email, sentAt: 0, doneAt: 0, war: war_().n };
    x.title = v.title; x.note = v.note; x.from = v.from; x.to = v.to; x.place = v.place; x.lines = lines;
    x.updatedAt = now; x.updatedBy = u.email;
    if (req.send && x.state === 'draft') { x.state = 'open'; x.sentAt = now; }
    const vals = todoVals_();
    todoState_(x, vals, now);
    const sh = stockSheet_('Todolists');
    if (x.row) sh.getRange(x.row, 1, 1, STOCK_HEAD.Todolists.length).setValues([todoRow_(x)]);
    else sh.appendRow(todoRow_(x));
    return todoPub_(x, vals, u);
  });
}

function todoDelete_(u, req) {
  return locked_(function () {
    dirty_('TD');
    const x = todoFind_(req.id);
    const sv = stockSheet_('Validations');
    todoVals_().filter(function (v) { return v.list === x.id; }).map(function (v) { return v.row; })
      .sort(function (a, b) { return b - a; }).forEach(function (r) { sv.deleteRow(r); });
    stockSheet_('Todolists').deleteRow(x.row);
    return true;
  });
}

// un joueur declare ce qu'il a fait : caisses lancees (craft), deplacees (move), ressource ramenee (farm)
function todoValidate_(u, req) {
  const q = Math.round(num_(req.q, 1, 1e9));
  const line = str_(req.line, 1, 80);
  return locked_(function () {
    dirty_('TD');
    const x = todoFind_(req.id);
    if (x.state === 'draft') throw new Error('not_found');
    if (!x.lines.some(function (l) { return l.key === line; })) throw new Error('not_found');
    const now = Date.now();
    stockSheet_('Validations').appendRow(['V' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), x.id, line, q, new Date(now), u.email, safe_(u.pseudo)]);
    const vals = todoVals_();
    if (todoState_(x, vals, now)) stockSheet_('Todolists').getRange(x.row, 1, 1, STOCK_HEAD.Todolists.length).setValues([todoRow_(x)]);
    return todoPub_(x, vals, u);
  });
}

// annuler une validation : la sienne, ou n'importe laquelle pour un admin
function todoUndo_(u, req) {
  return locked_(function () {
    dirty_('TD');
    const all = todoVals_();
    const v = all.filter(function (a) { return a.id === String(req.id || ''); })[0];
    if (!v) throw new Error('not_found');
    if (v.email !== u.email && u.role !== 'admin') throw new Error('forbidden');
    stockSheet_('Validations').deleteRow(v.row);
    const rest = all.filter(function (a) { return a.id !== v.id; });
    const x = todoLists_().filter(function (t) { return t.id === v.list; })[0];
    if (!x) return true;
    if (todoState_(x, rest, Date.now())) stockSheet_('Todolists').getRange(x.row, 1, 1, STOCK_HEAD.Todolists.length).setValues([todoRow_(x)]);
    return todoPub_(x, rest, u);
  });
}

/* ---------- Commandes Facilities ----------
   Tout membre valide passe des commandes pour lui : objets fabriques en installations (materiaux, munitions, vehicules, trains, navires...),
   plusieurs objets avec leur quantite (cle du catalogue des stockpiles, ou code du jeu pour ce que les stockpiles ne gardent pas),
   une date souhaitee (au moins 20 h apres la commande), un lieu de livraison (stockpile, facultatif) et un commentaire (facultatif).
   Les admins les traitent : en attente -> acceptee -> en production -> livree (retour en arriere possible), ou annulee (motif facultatif).
   Le demandeur modifie ou annule sa commande tant qu'elle est en attente ; un admin modifie une commande pas encore livree.
   Onglet Commandes du Sheet des stockpiles (cache FO). Livree ou annulee : affichee 7 jours, puis seulement dans le Sheet.
   Fin de guerre : copiee avec le Sheet des stockpiles, puis videe. */
const ORDER_STEPS = ['pending', 'accepted', 'production', 'delivered']; // + cancelled (annulee)
const ORDER_MIN_H = 20;            // delai minimum entre la commande et la date souhaitee
const ORDER_MAX_D = 60;            // date souhaitee au plus 60 jours apres la commande
const ORDER_LINES = 40;            // objets au plus par commande
const ORDER_SHOW_DONE = 7 * 864e5; // livree ou annulee : affichee 7 jours

function order_(u, a, req) {
  switch (a) {
    case 'orderList': return orderList_(u, req);
    case 'orderSave': return orderSave_(u, req);     // nouvelle commande ; modifier : le demandeur (en attente) ou un admin
    case 'orderCancel': return orderCancel_(u, req); // le demandeur (en attente) ou un admin
  }
  if (u.role !== 'admin') throw new Error('forbidden');
  switch (a) {
    case 'orderStep': return orderStep_(u, req);
    case 'orderDelete': return orderDelete_(u, req);
  }
  throw new Error('unknown_action');
}

function orders_() {
  return stockRows_('Commandes').map(function (r, i) {
    let lines = [];
    try { lines = JSON.parse(r[2] || '[]'); } catch (e) { lines = []; }
    return {
      row: i + 2, id: String(r[0]), state: String(r[1] || 'pending'), lines: Array.isArray(lines) ? lines : [], due: ms_(r[3]),
      place: String(r[4] || ''), placeId: String(r[5] || ''), note: String(r[6] || ''),
      createdAt: ms_(r[7]), createdBy: String(r[8] || ''), pseudo: String(r[9] || ''), updatedAt: ms_(r[10]), updatedBy: String(r[11] || ''),
      steps: { accepted: [ms_(r[12]), String(r[13] || '')], production: [ms_(r[14]), String(r[15] || '')], delivered: [ms_(r[16]), String(r[17] || '')], cancelled: [ms_(r[18]), String(r[19] || '')] },
      reason: String(r[20] || ''), war: Number(r[21]) || 0
    };
  }).filter(function (x) { return x.id; });
}

function orderRow_(x) {
  const S = x.steps, d = function (v) { return v ? new Date(v) : ''; };
  return [x.id, x.state, JSON.stringify(x.lines), d(x.due), safe_(x.place), safe_(x.placeId), safe_(x.note), d(x.createdAt), safe_(x.createdBy), safe_(x.pseudo),
    d(x.updatedAt), safe_(x.updatedBy), d(S.accepted[0]), safe_(S.accepted[1]), d(S.production[0]), safe_(S.production[1]),
    d(S.delivered[0]), safe_(S.delivered[1]), d(S.cancelled[0]), safe_(S.cancelled[1]), safe_(x.reason), x.war];
}

// jamais d'adresse ni d'identifiant Discord : le nom sur le serveur (celui de la commande si le compte n'existe plus)
function orderPub_(x, u) {
  const st = {};
  ['accepted', 'production', 'delivered', 'cancelled'].forEach(function (k) { const s = x.steps[k]; if (s[0]) st[k] = { at: s[0], by: who_(s[1]) }; });
  const by = who_(x.createdBy);
  return { id: x.id, state: x.state, lines: x.lines, due: x.due, place: x.place, placeId: x.placeId, note: x.note, createdAt: x.createdAt,
    by: by === '?' ? (x.pseudo || '?') : by, mine: x.createdBy === u.email, updatedAt: x.updatedAt, steps: st, reason: x.reason };
}

function orderFind_(id) {
  const x = orders_().filter(function (o) { return o.id === String(id || ''); })[0];
  if (!x) throw new Error('not_found');
  return x;
}

const orderClosed_ = function (x) { return x.state === 'delivered' || x.state === 'cancelled'; };

function orderWrite_(x) {
  const sh = stockSheet_('Commandes');
  if (x.row) sh.getRange(x.row, 1, 1, STOCK_HEAD.Commandes.length).setValues([orderRow_(x)]);
  else sh.appendRow(orderRow_(x));
}

// en cours, puis livrees ou annulees depuis moins de 7 jours ; all : toutes (admins)
function orderList_(u, req) {
  const list = cached_('FO', orders_);
  const now = Date.now(), admin = u.role === 'admin', all = admin && !!req.all;
  return {
    now: now, war: war_(), admin: admin, min: ORDER_MIN_H,
    orders: list.filter(function (x) {
      if (!orderClosed_(x)) return true;
      return all || now - (x.state === 'delivered' ? x.steps.delivered[0] : x.steps.cancelled[0]) < ORDER_SHOW_DONE;
    }).map(function (x) { return orderPub_(x, u); })
  };
}

function orderLines_(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > ORDER_LINES) throw new Error('invalid_text');
  const seen = {};
  return raw.map(function (l) {
    const key = str_(l && l.key, 1, 80);
    if (seen[key]) throw new Error('invalid_text');
    seen[key] = true;
    return { key: key, n: Math.round(num_(l && l.n, 1, 1e6)) };
  });
}

function orderSave_(u, req) {
  const lines = orderLines_(req.lines);
  const v = { place: str_(req.place, 0, 120), placeId: str_(req.placeId, 0, 60), note: str_(req.note, 0, 500), due: Math.round(num_(req.due, 1, 1e15)) };
  return locked_(function () {
    dirty_('FO');
    const now = Date.now();
    let x;
    if (req.id) {
      x = orderFind_(req.id);
      if (orderClosed_(x)) throw new Error('order_closed');
      if (u.role !== 'admin' && (x.createdBy !== u.email || x.state !== 'pending')) throw new Error('forbidden');
    } else {
      x = { id: 'O' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), state: 'pending', createdAt: now, createdBy: u.email, pseudo: u.pseudo,
        steps: { accepted: [0, ''], production: [0, ''], delivered: [0, ''], cancelled: [0, ''] }, reason: '', war: war_().n };
    }
    // date souhaitee : au moins 20 h apres la commande (2 min de marge pour l'horloge du navigateur), au plus 60 jours
    if (v.due < x.createdAt + ORDER_MIN_H * 36e5 - 12e4 || v.due > x.createdAt + ORDER_MAX_D * 864e5) throw new Error('order_due');
    x.lines = lines; x.due = v.due; x.place = v.place; x.placeId = v.place ? v.placeId : ''; x.note = v.note;
    x.updatedAt = now; x.updatedBy = u.email;
    orderWrite_(x);
    return orderPub_(x, u);
  });
}

function orderCancel_(u, req) {
  const reason = str_(req.reason, 0, 200);
  return locked_(function () {
    dirty_('FO');
    const x = orderFind_(req.id);
    if (orderClosed_(x)) throw new Error('order_closed');
    if (u.role !== 'admin' && (x.createdBy !== u.email || x.state !== 'pending')) throw new Error('forbidden');
    const now = Date.now();
    x.state = 'cancelled'; x.steps.cancelled = [now, u.email]; x.reason = reason; x.updatedAt = now; x.updatedBy = u.email;
    orderWrite_(x);
    return orderPub_(x, u);
  });
}

// etape choisie par un admin, en avant ou en arriere (une commande annulee repart a cette etape) :
// date et auteur gardes pour les etapes atteintes, effaces pour celles d'apres
function orderStep_(u, req) {
  const to = String(req.to || ''), k = ORDER_STEPS.indexOf(to);
  if (k < 0) throw new Error('invalid_text');
  return locked_(function () {
    dirty_('FO');
    const x = orderFind_(req.id);
    if (x.state === to) return orderPub_(x, u);
    const now = Date.now();
    ORDER_STEPS.slice(1).forEach(function (s, i) {
      if (i < k) { if (!x.steps[s][0]) x.steps[s] = [now, u.email]; }
      else x.steps[s] = [0, ''];
    });
    x.steps.cancelled = [0, '']; x.reason = '';
    x.state = to; x.updatedAt = now; x.updatedBy = u.email;
    orderWrite_(x);
    return orderPub_(x, u);
  });
}

function orderDelete_(u, req) {
  return locked_(function () {
    dirty_('FO');
    const x = orderFind_(req.id);
    stockSheet_('Commandes').deleteRow(x.row);
    return true;
  });
}

/* ---------- Logistique (Cloudflare) ----------
   Migration en cours (page Obsidian « Migration Cloudflare ») : Stockpile all, Todolist et Commande Facilities passent sur le Worker
   Cloudflare krgg-api (dossier worker du repo, base D1 krgg). Le site lui envoie les actions stock*, todo* et order* quand LOGI_API
   est rempli dans js/config.js ; vide : ce script, comme avant (parties Stockpiles, Todolists et Commandes ci-dessus, inchangees).
   Le Worker fait verifier la session des membres ici (action logiWho) et recoit la guerre et les comptes (cle, pseudo, role) :
   dans la reponse de logiWho, et envoyes par logiPush_ apres un changement (debut ou fin de guerre, faction, role d'un membre).
   Cle partagee : propriete du script LOGI_KEY = secret LOGI_KEY du Worker (logiCle() la cree et l'affiche dans le journal).
   Etape 2, bascule : exportLogistique() copie le Sheet des stockpiles dans la base D1 sous le verrou, puis regle la propriete LOGI_ON.
   Ensuite rien n'est plus ecrit dans le Sheet des stockpiles (garde intact en secours) : les actions stock*, todo* et order* qui arrivent
   encore ici (ancien site garde par un onglet ouvert) sont transmises au Worker (logiForward_), et le bot Discord lit les stockpiles
   dans le Worker (stockData_). logiRetour() annule la bascule (gros probleme seulement, voir sa note). */
const LOGI_URL = 'https://krgg-api.corentin210698c.workers.dev';
const LOGI_V = 2;                      // logistique de ce script : 2 = bascule possible (transmission au Worker), lu par exportLogistique() dans doGet
const LOGI_RE = /^(stock|todo|order)/;  // actions de la logistique
const LOGI_SELF = 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec'; // ce script publie (API_URL de js/config.js)
const LOGI_PART = 200000;              // caracteres de lignes par envoi au Worker (D1 : 2 Mo au plus par valeur)
let LOGI_ON_ = null;                   // bascule faite (propriete LOGI_ON), lue une fois par appel
let LOGI_W_ = false;                   // action de la logistique en cours : locked_ verifie la bascule une fois le verrou obtenu

function logiKey_() { return String(PropertiesService.getScriptProperties().getProperty('LOGI_KEY') || '').trim(); }

// a lancer depuis l'editeur : cree la cle partagee si besoin et l'affiche (a coller dans Cloudflare : krgg-api > Variables et secrets > LOGI_KEY)
function logiCle() {
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty('LOGI_KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); p.setProperty('LOGI_KEY', k); }
  Logger.log(k);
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
  if (!key || !LOGI_URL) return;
  try {
    const r = UrlFetchApp.fetch(LOGI_URL + '/google', { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ key: key, war: war_(), users: logiUsers_() }), muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) console.warn('Logistique (Cloudflare) : HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  } catch (e) { console.warn('Logistique (Cloudflare) : ' + e); }
}
function logiAfter_(out) { logiPush_(); return out; }

function logiOn_(fresh) {
  if (fresh || LOGI_ON_ === null) LOGI_ON_ = !!PropertiesService.getScriptProperties().getProperty('LOGI_ON');
  return LOGI_ON_;
}

// action stock*, todo* ou order* : faite ici tant que la bascule n'est pas faite ; faite pendant l'attente du verrou : transmise au Worker
function logiOr_(req, fn) {
  LOGI_W_ = true;
  try { return fn(); } catch (e) {
    if (e && e.message === 'logi_moved') return logiForward_(req);
    throw e;
  } finally { LOGI_W_ = false; }
}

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

/* ETAPE 2 - a lancer UNE fois depuis l'editeur, APRES avoir publie la nouvelle version du deploiement (Deployer > Gerer les deploiements).
   Sous le verrou du script (aucune saisie ne passe pendant la copie) : les 7 onglets du Sheet des stockpiles sont envoyes au Worker,
   qui vide d'abord ses tables ; totaux compares ; s'ils sont identiques, bascule (propriete LOGI_ON). Le Sheet n'est pas modifie. */
function exportLogistique() {
  const p = PropertiesService.getScriptProperties(), key = logiKey_();
  if (!key) { Logger.log('PROBLEME - cle LOGI_KEY absente : lancer logiCle() (page Migration Cloudflare, etape 0)'); return; }
  const on = Number(p.getProperty('LOGI_ON')) || 0;
  if (on) { Logger.log('RIEN A FAIRE - bascule deja faite le ' + new Date(on) + ' : rien n\'est recopie (les saisies faites depuis sont dans Cloudflare).'); return; }
  // Worker a jour (route d'import) et nouvelle version de ce script publiee (sinon l'ancien site ecrirait encore dans le Sheet apres la bascule)
  let ping = null, self = null, why = '';
  try { ping = JSON.parse(UrlFetchApp.fetch(LOGI_URL + '/ping', { muteHttpExceptions: true }).getContentText()).data; } catch (e) { ping = null; }
  if (!ping || ping.v !== 'etape-2' || !ping.db || !ping.key) { Logger.log('PROBLEME - Worker krgg-api pas pret : ' + JSON.stringify(ping) + ' (attendu : v etape-2, db et key a true). Attendre 3 min et relancer.'); return; }
  try {
    const s = UrlFetchApp.fetch(LOGI_SELF, { muteHttpExceptions: true });
    why = 'HTTP ' + s.getResponseCode() + ' ' + s.getContentText().slice(0, 150);
    self = JSON.parse(s.getContentText()).logi;
  } catch (e) { why = why || String(e); self = null; }
  if (!self || self.v !== LOGI_V) { Logger.log('PROBLEME - nouvelle version du script pas encore publiee : Deployer > Gerer les deploiements > crayon > Version : Nouvelle version > Deployer, puis relancer exportLogistique(). (Reponse du script publie : ' + why + ')'); return; }
  try {
    locked_(function () {
      if (logiOn_(true)) throw new Error('bascule deja faite');
      const D = logiDump_();
      logiPost_({ key: key, import: { step: 'start' } });
      Object.keys(D.rows).forEach(function (t) { logiSendRows_(key, t, D.rows[t]); });
      const ck = logiCheck_(D, logiPost_({ key: key, import: { step: 'end' } }));
      D.notes.forEach(function (n) { ck.lines.push('Note : ' + n); });
      if (!ck.ok) { Logger.log(ck.lines.join('\n') + '\n\nPROBLEME - totaux differents : bascule annulee, la logistique reste sur le Sheet. Envoyer ce journal a Claude.'); return; }
      p.setProperty('LOGI_ON', String(Date.now()));
      LOGI_ON_ = true;
      Logger.log(ck.lines.join('\n') + '\n\nOK - bascule faite : la logistique est sur Cloudflare (le Sheet des stockpiles n\'est plus ecrit, il reste intact en secours).');
    });
  } catch (e) {
    Logger.log('PROBLEME - ' + ((e && e.message) || e) + ' : bascule annulee, la logistique reste sur le Sheet. Envoyer ce journal a Claude.');
  }
}

// les 7 onglets lus comme le script les lit (memes fonctions), colonnes dans l'ordre de la base D1 (IMPORT de worker/src/import.js) ;
// dates en millisecondes ; contenus et lignes en objets ou tableaux (illisibles : {} ou []). Doublons : comme le script, le premier compte.
function logiDump_() {
  const notes = [], R = {};
  const obj = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const once = function () { const s = {}; return function (k) { if (Object.prototype.hasOwnProperty.call(s, k)) return false; s[k] = true; return true; }; };
  let fresh = once();
  const keys = {};
  R.piles = [];
  stockPiles_().forEach(function (p) {
    if (!fresh(p.id)) { notes.push('stockpile ' + p.id + ' en double (ligne ' + p.row + ') : ignore'); return; }
    // meme batiment et meme nom qu'un stockpile plus haut : garde a part (les saisies vont au premier, comme dans le script)
    let k = p.key;
    if (keys[k]) { let i = 2; while (keys[k + '#' + i]) i++; k = k + '#' + i; notes.push('stockpile ' + p.tab + ' : meme batiment et meme nom qu\'un autre, garde a part'); }
    keys[k] = true;
    R.piles.push([p.id, k, p.hex, p.town, p.type, p.name, p.code, p.note, p.x, p.y, p.at, p.savedAt, p.by, p.createdAt, p.createdBy, p.tab,
      obj(p.items), p.saves, p.role, p.place, p.creator, p.refreshAt, p.refreshBy, p.refreshPrev]);
  });
  R.journal = [];
  stockRows_('Journal').forEach(function (r) {
    if (!r.some(function (v) { return v !== '' && v !== null; })) return; // ligne videe a la main
    let ch = {};
    try { ch = JSON.parse(r[9] || '{}'); } catch (e) { ch = {}; }
    R.journal.push([R.journal.length + 1, ms_(r[0]), ms_(r[1]), String(r[2]), String(r[3]), String(r[4]), String(r[5]), String(r[6]),
      Number(r[7]) || 0, Number(r[8]) || 0, obj(ch), Number(r[10]) || 0]);
  });
  // objectifs a 0 gardes (caches, comme dans le script) ; en double : celui qui s'affiche (le premier > 0), a la place du premier
  const gi = {};
  R.goals = [];
  stockRows_('Objectifs').forEach(function (r) {
    const k = String(r[0] || ''), sc = String(r[4] || ''), n = Number(r[1]) || 0, id = k + '|' + sc;
    if (!k) return; // sans objet : jamais lu par le script
    const row = [k, sc, n, ms_(r[2]), String(r[3] || '')];
    if (!Object.prototype.hasOwnProperty.call(gi, id)) { gi[id] = R.goals.length; R.goals.push(row); return; }
    if (!(R.goals[gi[id]][2] > 0) && n > 0) R.goals[gi[id]] = row;
    notes.push('objectif ' + k + (sc ? ' ' + sc : '') + ' en double : un seul garde');
  });
  fresh = once();
  R.hexes = [];
  stockRows_('Hexagones').forEach(function (r) {
    if (!r[0]) return;
    const n = stockNorm_(r[0]);
    if (!fresh(n)) { notes.push('hexagone ' + r[0] + ' en double : le premier est garde'); return; }
    R.hexes.push([n, String(r[0]), String(r[1] || ''), ms_(r[2]), String(r[3] || '')]);
  });
  fresh = once();
  R.todos = [];
  todoLists_().forEach(function (x) {
    if (!fresh(x.id)) { notes.push('todolist ' + x.id + ' en double : la premiere est gardee'); return; }
    R.todos.push([x.id, x.type, x.title, x.note, x.state, x.from, x.to, x.place, x.lines, x.createdAt, x.createdBy, x.updatedAt, x.updatedBy, x.sentAt, x.doneAt, x.war]);
  });
  fresh = once();
  R.vals = [];
  todoVals_().forEach(function (v) {
    if (!fresh(v.id)) { notes.push('validation ' + v.id + ' en double : la premiere est gardee'); return; }
    R.vals.push([v.id, v.list, v.line, v.q, v.at, v.email, v.pseudo]);
  });
  fresh = once();
  R.orders = [];
  orders_().forEach(function (x) {
    if (!fresh(x.id)) { notes.push('commande ' + x.id + ' en double : la premiere est gardee'); return; }
    const S = x.steps;
    R.orders.push([x.id, x.state, x.lines, x.due, x.place, x.placeId, x.note, x.createdAt, x.createdBy, x.pseudo, x.updatedAt, x.updatedBy,
      S.accepted[0], S.accepted[1], S.production[0], S.production[1], S.delivered[0], S.delivered[1], S.cancelled[0], S.cancelled[1], x.reason, x.war]);
  });
  return { rows: R, notes: notes };
}

// lignes d'un onglet envoyees par paquets (texte JSON lu par D1 elle-meme)
function logiSendRows_(key, t, rows) {
  let part = [], size = 0, n = 0;
  const send = function () {
    if (!part.length) return;
    n += Number(logiPost_({ key: key, import: { step: 'rows', table: t, rows: JSON.stringify(part) } }).n) || 0;
    part = []; size = 0;
  };
  rows.forEach(function (r) {
    const s = JSON.stringify(r).length + 1;
    if (part.length && size + s > LOGI_PART) send();
    part.push(r); size += s;
  });
  send();
  if (n !== rows.length) throw new Error(t + ' : ' + n + ' lignes ecrites dans Cloudflare sur ' + rows.length);
}

// totaux du Sheet (lignes envoyees) et de la base D1 (reponse de la fin de l'import) : lignes par table, caisses par objet, journal, validations
function logiCheck_(D, end) {
  const R = D.rows, lines = [];
  const NAMES = { piles: 'Stockpiles', journal: 'Journal', goals: 'Objectifs', hexes: 'Hexagones', todos: 'Todolists', vals: 'Validations', orders: 'Commandes' };
  let ok = true;
  const line = function (good, txt) { if (!good) ok = false; lines.push((good ? 'OK     ' : 'ECART  ') + txt); };
  Object.keys(NAMES).forEach(function (t) {
    const a = R[t].length, b = Number(end.n && end.n[t]);
    line(a === b, NAMES[t] + ' : ' + a + ' dans le Sheet, ' + b + ' dans Cloudflare');
  });
  const crates = {}, got = end.crates || {}, all = {};
  R.piles.forEach(function (r) { Object.keys(r[16]).forEach(function (k) { const v = Number(r[16][k]); if (isFinite(v)) crates[k] = (crates[k] || 0) + v; }); });
  Object.keys(crates).concat(Object.keys(got)).forEach(function (k) { all[k] = true; });
  const bad = Object.keys(all).filter(function (k) { return (crates[k] || 0) !== (Number(got[k]) || 0); });
  let total = 0, jc = 0, q = 0;
  Object.keys(crates).forEach(function (k) { total += crates[k]; });
  R.journal.forEach(function (r) { jc += r[9]; });
  R.vals.forEach(function (r) { q += r[3]; });
  line(!bad.length, 'Caisses par objet : ' + Object.keys(all).length + ' objets, ' + total + ' caisses' + (bad.length ? ' ; ecarts : ' + bad.slice(0, 10).join(', ') : ''));
  line(jc === Number(end.journalCrates), 'Journal : ' + jc + ' caisses dans le Sheet, ' + end.journalCrates + ' dans Cloudflare');
  line(q === Number(end.valsQ), 'Validations : ' + q + ' dans le Sheet, ' + end.valsQ + ' dans Cloudflare');
  return { ok: ok, lines: lines };
}

// retour au Sheet, seulement en cas de gros probleme, avec LOGI_API vide dans js/config.js. Les saisies faites dans Cloudflare
// depuis la bascule ne sont pas dans le Sheet (elles restent dans la base D1).
function logiRetour() {
  const p = PropertiesService.getScriptProperties(), on = Number(p.getProperty('LOGI_ON')) || 0;
  if (!on) { Logger.log('RIEN A FAIRE - la logistique est deja sur le Sheet'); return; }
  p.deleteProperty('LOGI_ON');
  viderCache();
  Logger.log('OK - logistique revenue sur le Sheet (bascule du ' + new Date(on) + ' annulee). Vider aussi LOGI_API dans js/config.js. Les saisies faites dans Cloudflare depuis la bascule ne sont pas dans le Sheet.');
}

/* ---------- Evenements ----------
   Calendrier de la guilde (page Evenements du site) :
   - Discord : evenements de l'onglet Evenements du serveur KRGG, lus par le bot (ou par son relais, voir dcBotGet_). Relus toutes les
     EV_EVERY_MIN minutes par le declencheur evenementsSync (lancer evenementsSetup() une fois depuis l'editeur ; evenementsStop() l'arrete),
     et sans declencheur a l'ouverture de la page quand la derniere lecture date de plus de 15 min. Un evenement qui disparait de Discord
     avant son debut est annule, apres : termine. Lecture seule sur le site (il se modifie sur Discord) ; type devine d'apres le titre.
   - Site : tout membre valide en ajoute ; chacun modifie ou supprime les siens, un admin tous.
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
    case 'eventSave': return eventSave_(u, req);     // nouvel evenement du site ; modifier : son auteur ou un admin
    case 'eventDelete': return eventDelete_(u, req); // son auteur ou un admin
  }
  if (u.role !== 'admin') throw new Error('forbidden');
  if (a === 'eventSync') { eventsSync_(false); return eventList_(u); } // admins : relire Discord tout de suite
  throw new Error('unknown_action');
}

function evRows_() {
  return rows_('Evenements').map(function (r, i) {
    return {
      row: i + 2, id: String(r[0]), src: String(r[1]) === 'discord' ? 'discord' : 'site', title: String(r[2] || ''), desc: String(r[3] || ''),
      kind: EV_KINDS.indexOf(String(r[4])) >= 0 ? String(r[4]) : 'other', start: ms_(r[5]), end: ms_(r[6]), place: String(r[7] || ''), chan: String(r[8] || ''),
      status: String(r[9] || 'scheduled'), count: Number(r[10]) || 0, img: String(r[11] || ''), link: String(r[12] || ''), rec: String(r[13] || ''),
      createdAt: ms_(r[14]), createdBy: String(r[15] || ''), creator: String(r[16] || ''), updatedAt: ms_(r[17]), updatedBy: String(r[18] || '')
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
    evTx_(x.img), evTx_(x.link), evTx_(x.rec), d(x.createdAt), evTx_(x.createdBy), evTx_(x.creator), d(x.updatedAt), evTx_(x.updatedBy)];
}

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
    by: !by || by === '?' ? x.creator : by, mine: !disc && x.createdBy === u.email, createdAt: x.createdAt, updatedAt: x.updatedAt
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
  try { st = JSON.parse(PropertiesService.getScriptProperties().getProperty('EV_SYNC') || 'null'); } catch (e) { st = null; }
  return st && typeof st === 'object' ? st : {};
}
function evSave_(st) {
  try { PropertiesService.getScriptProperties().setProperty('EV_SYNC', JSON.stringify(st)); } catch (e) { /* garde pour cet appel */ }
  return st;
}

// evenements des 40 derniers jours, a venir et repetes ; sans declencheur, Discord relu ici si la derniere lecture date de plus de 15 min
function eventList_(u) {
  let st = evState_();
  const now = Date.now();
  if (dcBotOn_() && now - (Number(st.at) || 0) > EV_LAZY && now - (Number(st.try) || 0) > EV_RETRY) {
    try { st = eventsSync_(false); } catch (e) { console.warn('Evenements Discord : ' + e); }
  }
  const from = now - EV_PAST;
  const list = cached_('EV', evRows_).filter(function (x) { return x.rec || Math.max(x.start, x.end) >= from; });
  return {
    now: Date.now(), admin: u.role === 'admin',
    sync: { on: dcBotOn_(), ok: !!st.ok, at: Number(st.at) || 0, err: String(st.err || ''), n: Number(st.n) || 0, auto: now - (Number(st.trig) || 0) < 3 * EV_EVERY_MIN * 6e4 },
    events: list.map(function (x) { return evPub_(x, u); })
  };
}

function eventSave_(u, req) {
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
      if (u.role !== 'admin' && x.createdBy !== u.email) throw new Error('forbidden');
      // date changee : pas dans le passe (1 h de marge), au plus 1 an ; date gardee : un evenement passe se corrige quand meme
      if (v.start !== x.start && (v.start < now - 36e5 || v.start > now + EV_AHEAD)) throw new Error('event_date');
    } else {
      if (v.start < now - 36e5 || v.start > now + EV_AHEAD) throw new Error('event_date');
      x = {
        row: 0, id: 'E' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), src: 'site', status: 'scheduled', count: 0, img: '', rec: '', chan: '',
        createdAt: now, createdBy: u.email, creator: u.pseudo
      };
    }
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
    if (u.role !== 'admin' && x.createdBy !== u.email) throw new Error('forbidden');
    sheet_('Evenements').deleteRow(x.row);
    return true;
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
  const chans = evChans_(list);
  const roles = list.some(function (e) { return /<@&\d+>/.test(e.description || ''); }) ? dcRoles_() : {};
  locked_(function () {
    dirty_('EV');
    const rows = evRows_(), by = {}, seen = {}, add = [], sh = sheet_('Evenements'), W = HEAD.Evenements.length;
    rows.forEach(function (x) { by[x.id] = x; });
    list.forEach(function (e) {
      const v = evDiscord_(e, chans, roles), old = by[v.id];
      seen[v.id] = true;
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
  const place = Number(e.entity_type) === 3 ? String(meta.location || '') : ch ? String(chans[ch] || '') : '';
  return {
    id: 'D' + String(e.id), src: 'discord', title: title, desc: desc, kind: evGuess_(title + ' ' + desc),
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
  return ['title', 'desc', 'kind', 'place', 'chan', 'status', 'img', 'rec', 'createdBy', 'creator'].every(function (k) { return String(a[k] || '') === String(b[k] || ''); })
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
    .replace(/<#(\d+)>/g, function (m, id) { return '#' + (chans[id] || 'salon'); })
    .replace(/<a?:(\w+):\d+>/g, ':$1:');
}

function evGuess_(s) {
  let f = String(s || '').toLowerCase();
  try { f = f.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* sans accents retires */ }
  for (let i = 0; i < EV_GUESS.length; i++) if (EV_GUESS[i][1].test(f)) return EV_GUESS[i][0];
  return 'other';
}

// noms des salons (lieu des evenements vocaux, mentions #salon) : lus par le bot au plus une fois par heure, gardes 6 h
function evChans_(list) {
  const want = {};
  list.forEach(function (e) {
    if (e.channel_id) want[String(e.channel_id)] = true;
    String(e.description || '').replace(/<#(\d+)>/g, function (m, id) { want[id] = true; return m; });
  });
  let c = null;
  try { c = JSON.parse(cacheGet1_('dc_chans') || 'null'); } catch (e) { c = null; }
  if (!c || typeof c !== 'object' || !c.m) c = { m: {}, at: 0 };
  const miss = Object.keys(want).some(function (id) { return !c.m[id]; });
  if (!miss || Date.now() - c.at < 36e5) return c.m;
  const r = dcBotGet_('/guilds/' + DC_GUILD + '/channels');
  c.at = Date.now();
  if (r.code === 200 && Array.isArray(r.json)) {
    c.m = {};
    r.json.forEach(function (x) { if (x && x.id) c.m[String(x.id)] = String(x.name || ''); });
  }
  try { cache_().put('dc_chans', JSON.stringify(c), 21600); } catch (e) { /* trop gros ou cache en panne : relus la prochaine fois */ }
  return c.m;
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
const DISCORD_SITE = 'https://aristant.github.io/krgg-msup/';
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
  const hook = discordHook_();
  const p = PropertiesService.getScriptProperties();
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(quick ? 500 : 10000)) {
    if (quick) p.setProperty('DISCORD_AGAIN', String(Date.now())); // passage en cours : il repasse a la fin
    return;
  }
  let st = null;
  try { st = JSON.parse(p.getProperty('DISCORD_STATE') || 'null'); } catch (x) { st = null; }
  if (!st || st.w !== hook.id) st = { w: hook.id };
  try {
    if (st.v !== DISCORD_V) { if (quick) return; discordReset_(hook, st); }
    for (let pass = 0; pass < 2; pass++) {
      const t0 = Date.now();
      discordPass_(hook, st, force && !pass, quick, p);
      const again = Number(p.getProperty('DISCORD_AGAIN')) || 0;
      if (again) p.deleteProperty('DISCORD_AGAIN');
      if (again < t0) break; // saisie arrivee pendant ce passage : un passage de plus
    }
  } finally {
    p.setProperty('DISCORD_STATE', JSON.stringify(st));
    lock.releaseLock();
  }
}

// un passage ; Discord refuse le volet « Stock suffisant » (erreur 400) : ancienne mise en page pendant 24 h, puis nouvel essai
function discordPass_(hook, st, force, quick, p) {
  const legacy = Date.now() - (Number(p.getProperty('DISCORD_NOCOL')) || 0) < 864e5;
  try {
    discordSend_(hook, discordBuild_(Date.now(), legacy), st, force, quick);
  } catch (err) {
    if (legacy || !/^Discord 400\b/.test(String((err && err.message) || err))) throw err;
    console.warn('Discord : volet refuse (' + String(err.message).slice(0, 160) + '), ancienne mise en page pendant 24 h');
    p.setProperty('DISCORD_NOCOL', String(Date.now()));
    discordSend_(hook, discordBuild_(Date.now(), true), st, force, quick);
  }
}

// saisie sur le site (structures modifiees pendant l'appel) : messages a jour tout de suite, si le salon est installe et en marche
function discordQuick_() {
  try {
    const p = PropertiesService.getScriptProperties();
    if (!p.getProperty('DISCORD_WEBHOOK') || !p.getProperty('DISCORD_STATE')) return;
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
  const raw = String(PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK') || '').trim();
  const m = raw.match(/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)/);
  if (!m) throw new Error('DISCORD_WEBHOOK absent ou invalide : Parametres du projet > Proprietes du script');
  return { id: m[1], url: 'https://discord.com/api/v10/webhooks/' + m[1] + '/' + m[2] };
}

// codes colles depuis Discord : <:krgg_tunnel:123> -> { tunnel: '<:krgg_tunnel:123>' }
// emojis : codes notes a la main (DISCORD_EMOJIS, anciens krgg_*), puis emojis du serveur msup_* lus par le relais (gardes 6 h ; 15 min s'il en manque)
function discordEmojis_() {
  const out = {};
  const raw = String(PropertiesService.getScriptProperties().getProperty('DISCORD_EMOJIS') || '');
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
  const head = [{ type: 12, items: [{ media: { url: DISCORD_SITE + DISCORD_BANNER }, description: DISCORD_TXT.title }] }, { type: 10, content:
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
      pins: list.map(function (x) { return { t: x.s.type, n: x.s.name, c: x.st, x: Math.round(x.s.x), y: Math.round(x.s.y) }; })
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
    m.sig = m.map ? discordHash_(JSON.stringify([m.map.id, m.map.majors, m.map.pins])) : '';
    if (m.map) m.map.sig = m.sig;
    m.h = discordHash_(JSON.stringify([m.key, m.parts, m.sig]));
  });
  return out;
}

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
  return { type: 1, components: [{ type: 2, style: 5, label: String(label).slice(0, 80), url: DISCORD_SITE + '#/carte' + (focus ? '?focus=' + encodeURIComponent(focus) : '') }] };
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
    try { DISCORD_C_ = JSON.parse(PropertiesService.getScriptProperties().getProperty('DISCORD_CACHE') || 'null'); } catch (x) { DISCORD_C_ = null; }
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
  PropertiesService.getScriptProperties().setProperty('DISCORD_CACHE', s);
}

function discordMeta_() {
  const c = discordCache_();
  if (!c.map || Date.now() - (c.mapAt || 0) > 7 * 864e5) {
    try {
      const m = JSON.parse(UrlFetchApp.fetch(DISCORD_SITE + 'data/map.json').getContentText());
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
  if (!id) { body.flags = 32768; body.username = 'KRGG HOME'; body.avatar_url = DISCORD_SITE + 'img/icon-192.png'; }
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
  const label = function (text, cx, cy, size, fg, bg, alpha) {
    const w = text.length * size * 0.6 + size * 1.6, h = size * 2;
    paint(shape('ROUND_RECTANGLE', w, h, cx - w / 2, cy - h / 2), bg, alpha);
    const o = shape('TEXT_BOX', 400 * k, h, cx - 200 * k, cy - h / 2);
    R.push({ insertText: { objectId: o, text: text } });
    R.push({ updateTextStyle: { objectId: o, textRange: { type: 'ALL' }, style: { fontFamily: 'Onest', bold: true, fontSize: { magnitude: size, unit: 'PT' }, foregroundColor: { opaqueColor: { rgbColor: rgb(fg) } } }, fields: 'fontFamily,bold,fontSize,foregroundColor' } });
    R.push({ updateParagraphStyle: { objectId: o, textRange: { type: 'ALL' }, style: { alignment: 'CENTER' }, fields: 'alignment' } });
    R.push({ updateShapeProperties: { objectId: o, shapeProperties: { contentAlignment: 'MIDDLE' }, fields: 'contentAlignment' } });
  };
  R.push({ createSlide: { objectId: sid, slideLayoutReference: { predefinedLayout: 'BLANK' } } });
  R.push({ updatePageProperties: { objectId: sid, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb(0x1c1a18) } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
  const bh = map.hexH * 1.1, bw = bh * 16 / 9; // fond img/discord/hex : meme cadrage que outils/images_hex_discord.py
  R.push({ createImage: { objectId: oid(), url: DISCORD_SITE + 'img/discord/hex/' + map.id + '.jpg', elementProperties: el(bw * s, bh * s, X(map.cx - bw / 2), Y(map.cy - bh / 2)) } });
  map.majors.forEach(function (m) { label(m.t, X(m.x), Y(m.y), 8 * k, 0xfd8c26, 0x121110, 0.75); });
  map.pins.forEach(function (p) {
    const x = X(p.x), y = Y(p.y), r = 13 * k, ri = 10 * k, ic = 15 * k;
    paint(shape('ELLIPSE', 2 * r, 2 * r, x - r, y - r), DISCORD_COLOR[p.c], 1, 0x1c1512, 1.4 * k);
    paint(shape('ELLIPSE', 2 * ri, 2 * ri, x - ri, y - ri), 0xf3eee8, 1);
    R.push({ createImage: { objectId: oid(), url: DISCORD_SITE + 'img/discord/krgg_' + p.t + '.png', elementProperties: el(ic, ic, x - ic / 2, y - ic / 2) } });
    label(p.n.length > 26 ? p.n.slice(0, 25) + '…' : p.n, x, y + r + 10 * k, 9 * k, 0xffffff, 0x1c1512, 0.9);
  });
  return R;
}

/* ---------- Bot Discord : commandes /stock et /tech (officiers, 2 salons du serveur KRGG) ----------
   Discord envoie les commandes au relais Cloudflare (outils/discord-relay.js) : il verifie la signature de Discord, le salon et le rang,
   puis demande ici les donnees (action bot, cle DISCORD_RELAY_KEY, sans session, lecture seule).
   Objets mis en avant sous /stock : choisis par les admins sur le site (page Admin), gardes dans Config (cle bot_focus ; vide = liste par defaut).
   Installation : coller le nouveau relais dans le Worker, puis lancer botSetup() depuis l'editeur (enregistre les commandes sur le serveur). */
const BOT_FOCUS_MAX = 10;
const BOT_ROLES = ['front', 'mid', 'back', 'farm'];
const BOT_TECH_FULL = 99; // carre de tech plein = 99 % (js/tech.js)

function bot_(req) {
  const key = String(PropertiesService.getScriptProperties().getProperty('DISCORD_RELAY_KEY') || '').trim();
  if (!key || String(req.key || '').trim() !== key) throw new Error('forbidden');
  const q = String(req.q || '');
  prefetch_(null, q === 'tech' ? 'techList' : 'stockList');
  if (q === 'places') return botPlaces_();
  if (q === 'stock') return botStock_(String(req.place || 'G'));
  if (q === 'tech') return botTech_();
  if (q === 'ping') return { war: war_().n };
  throw new Error('unknown_action');
}

// relance a la main depuis l'editeur, apres avoir colle le nouveau relais : enregistre /stock et /tech sur le serveur et verifie les reglages du Worker
function botSetup() {
  const url = dcRelayUrl_(), key = String(PropertiesService.getScriptProperties().getProperty('DISCORD_RELAY_KEY') || '').trim();
  if (!url || !key) { Logger.log('PROBLEME - proprietes DISCORD_RELAY et DISCORD_RELAY_KEY a remplir (voir la page Bot Discord)'); return; }
  const r = UrlFetchApp.fetch(url + '/setup', { method: 'post', headers: { 'X-KRGG-Key': key }, muteHttpExceptions: true });
  Logger.log('Relais : HTTP ' + r.getResponseCode() + '\n' + r.getContentText().slice(0, 3000));
  // message MSUP : relire tout de suite les emojis msup_* du serveur et mettre les messages a jour
  try { cache_().remove('dc_msup_emo'); } catch (e) { /* relus dans 15 min au plus */ }
  if (PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK')) {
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
let SS_ = null;
function ss_() {
  if (!SS_) SS_ = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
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
    if (LOGI_W_ && logiOn_(true)) throw new Error('logi_moved'); // bascule faite pendant l'attente du verrou : plus rien n'est ecrit dans le Sheet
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
  const fam = ['U', 'C'];
  if (a === 'list' || a === 'boot') fam.push('L');
  else if (a === 'stockList') fam.push('SK');
  else if (a === 'todoList' || a === 'todoStats') fam.push('TD');
  else if (a === 'orderList') fam.push('FO');
  else if (a === 'techList') fam.push('TK', 'TT');
  else if (a === 'eventList') fam.push('EV');
  else if (a === 'motJour' || a === 'motVeille') fam.push('MT', 'MO');
  else if (a === 'motVoir') fam.push('MO');
  const keys = ['dc_roles'];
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
