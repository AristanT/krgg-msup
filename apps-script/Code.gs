/* KRGG HOME - API (Google Apps Script)
   A coller dans le Sheet : Extensions > Apps Script > Code.gs (remplacer tout le contenu). */

const CLIENT_ID = '561176652663-381m3emr36a8so4usunrovid3suel5jm.apps.googleusercontent.com';
const SESSION_DAYS = 30;
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
const LINKS = ['townhall', 'relic', 'safehouse']; // batiments de la carte de guerre suivis par les membres
const ROLES = ['admin', 'member', 'pending', 'blocked'];
const HEAD = {
  Structures: ['id', 'type', 'nom', 'note', 'region', 'x', 'y', 'msup', 'conso', 'maj_le', 'maj_par', 'cree_le', 'cree_par', 'portee', 'cle_api'],
  Utilisateurs: ['email', 'pseudo', 'role', 'cree_le', 'vu_le'],
  Historique: ['date', 'email', 'pseudo', 'structure_id', 'structure', 'action', 'msup_estime_avant', 'msup', 'conso', 'ajout_estime', 'guerre'],
  Config: ['cle', 'valeur'],
  Points: ['id', 'type', 'nom', 'note', 'region', 'x', 'y', 'couleur', 'cle_api', 'reserve', 'cree_le', 'cree_par']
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
  const owner = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  if (!getUser_(owner)) sheet_('Utilisateurs').appendRow([owner, 'Admin', 'admin', new Date(), '']);
  if (getConfig_('guerre') === null) {
    setConfig_('guerre', 0);
    setConfig_('guerre_active', false);
    setConfig_('guerre_debut', '');
  }
  Logger.log('OK - onglets prets, admin : ' + owner);
}

/* ---------- Points d'entree ---------- */
function doGet() {
  return json_({ ok: true, data: 'KRGG HOME API' });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    out = { ok: true, data: route_(req) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function route_(req) {
  const a = req.action;
  if (a === 'login') return login_(req.idToken);
  const u = auth_(req.session);
  touch_(u);
  if (a === 'me') return pub_(u);
  if (a === 'logout') { PropertiesService.getScriptProperties().deleteProperty('s_' + req.session); return true; }
  if (a === 'setPseudo' && !req.email && !req.id) return setPseudo_(u, u, req.pseudo);
  if (u.role !== 'member' && u.role !== 'admin') throw new Error('forbidden');
  if (a === 'list') return list_();
  if (a === 'update') return update_(u, req);
  if (a === 'link') return link_(u, req);
  if (a === 'history') return { now: Date.now(), war: war_(), rows: history_() };
  if (u.role !== 'admin') throw new Error('forbidden');
  switch (a) {
    case 'create': return create_(u, req);
    case 'edit': return edit_(u, req);
    case 'move': return move_(u, req);
    case 'delete': return delete_(u, req);
    case 'users': return rows_('Utilisateurs').map(function (r, i) { return userObj_(r, i + 2); }).filter(function (x) { return x.email; }).map(function (x) { return adminUser_(x, u); });
    case 'setRole': return setRole_(u, req);
    case 'setPseudo': return adminUser_(setPseudo_(u, target_(req), req.pseudo, true), u);
    case 'pointCreate': return pointCreate_(u, req);
    case 'pointEdit': return pointEdit_(u, req);
    case 'pointDelete': return pointDelete_(u, req);
    case 'warStart': return warStart_(req);
    case 'warEnd': return warEnd_();
  }
  throw new Error('unknown_action');
}

/* ---------- Connexion / sessions ---------- */
function login_(idToken) {
  if (!idToken) throw new Error('auth');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('auth');
  const t = JSON.parse(r.getContentText());
  const issOk = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
  if (t.aud !== CLIENT_ID || !issOk || String(t.email_verified) !== 'true' || Number(t.exp) * 1000 < Date.now()) throw new Error('auth');
  const email = String(t.email).toLowerCase();
  return locked_(function () {
    let u = getUser_(email);
    if (!u) {
      sheet_('Utilisateurs').appendRow([email, '', 'pending', new Date(), new Date()]);
      u = getUser_(email);
    }
    if (u.role === 'blocked') throw new Error('blocked');
    purgeSessions_();
    const sid = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    PropertiesService.getScriptProperties().setProperty('s_' + sid, JSON.stringify({ e: email, x: Date.now() + SESSION_DAYS * 864e5 }));
    return { session: sid, user: pub_(u) };
  });
}

function auth_(sid) {
  if (!sid) throw new Error('auth');
  const p = PropertiesService.getScriptProperties();
  const raw = p.getProperty('s_' + sid);
  if (!raw) throw new Error('auth');
  const s = JSON.parse(raw);
  if (s.x < Date.now()) { p.deleteProperty('s_' + sid); throw new Error('auth'); }
  const u = getUser_(s.e);
  if (!u) throw new Error('auth');
  if (u.role === 'blocked') throw new Error('blocked');
  return u;
}

function purgeSessions_() {
  const p = PropertiesService.getScriptProperties();
  const all = p.getProperties();
  const now = Date.now();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('s_') !== 0) return;
    try { if (JSON.parse(all[k]).x < now) p.deleteProperty(k); } catch (e) { p.deleteProperty(k); }
  });
}

function killSessions_(email) {
  const p = PropertiesService.getScriptProperties();
  const all = p.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('s_') !== 0) return;
    try { if (JSON.parse(all[k]).e === email) p.deleteProperty(k); } catch (e) { p.deleteProperty(k); }
  });
}

function touch_(u) {
  if (Date.now() - u.lastSeen > 6e5) sheet_('Utilisateurs').getRange(u.row, 5).setValue(new Date());
}

/* ---------- Utilisateurs ---------- */
function getUser_(email) {
  email = String(email || '').toLowerCase();
  const r = rows_('Utilisateurs');
  for (let i = 0; i < r.length; i++) if (String(r[i][0]).toLowerCase() === email) return userObj_(r[i], i + 2);
  return null;
}

function userObj_(r, row) {
  const email = String(r[0]).toLowerCase();
  // le proprietaire du script reste toujours admin
  const role = email && email === owner_() ? 'admin' : ROLES.indexOf(r[2]) >= 0 ? r[2] : 'pending';
  return { row: row, email: email, pseudo: String(r[1] || ''), role: role, createdAt: ms_(r[3]), lastSeen: ms_(r[4]) };
}

function pub_(u) {
  return { email: u.email, pseudo: u.pseudo, role: u.role, createdAt: u.createdAt, lastSeen: u.lastSeen };
}

/* Vue admin d'un utilisateur : jamais d'adresse e-mail, un identifiant opaque a la place. */
function adminUser_(t, me) {
  return { id: uid_(t.email), pseudo: t.pseudo, role: t.role, createdAt: t.createdAt, lastSeen: t.lastSeen, self: t.email === me.email, owner: t.email === owner_() };
}

let OWNER_ = null;
function owner_() {
  if (OWNER_ === null) OWNER_ = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  return OWNER_;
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
    const r = rows_('Utilisateurs');
    for (let i = 0; i < r.length; i++) if (r[i][0] && uid_(String(r[i][0]).toLowerCase()) === id) return userObj_(r[i], i + 2);
  }
  if (req.email) return getUser_(req.email);
  return null;
}

function setPseudo_(u, t, pseudo, asAdmin) {
  const p = str_(pseudo, 2, 32);
  return locked_(function () {
    if (!t) throw new Error('not_found');
    sheet_('Utilisateurs').getRange(t.row, 2).setValue(safe_(p));
    t.pseudo = p;
    return asAdmin ? t : pub_(t);
  });
}

function setRole_(u, req) {
  if (ROLES.indexOf(req.role) < 0) throw new Error('invalid_text');
  return locked_(function () {
    const t = target_(req);
    if (!t) throw new Error('not_found');
    if (t.email === u.email) throw new Error('self');
    if (t.email === owner_()) throw new Error('owner');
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
    rows_('Utilisateurs').forEach(function (r) { if (r[0]) NAMES_[String(r[0]).toLowerCase()] = String(r[1] || ''); });
  }
  return NAMES_;
}
function who_(v) {
  v = String(v || '');
  if (v.indexOf('@') < 0) return v;
  return names_()[v.toLowerCase()] || '?';
}

/* ---------- Structures ---------- */
function list_() {
  return { now: Date.now(), war: war_(), structures: structures_().map(strPub_), recent: recent_(15), points: points_().map(strPub_) };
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

function strPub_(s) {
  const o = {};
  Object.keys(s).forEach(function (k) { if (k !== 'row') o[k] = k === 'updatedBy' || k === 'createdBy' ? who_(s[k]) : s[k]; });
  return o;
}

function findStr_(id) {
  const all = structures_();
  for (let i = 0; i < all.length; i++) if (all[i].id === String(id)) return all[i];
  throw new Error('not_found');
}

function writeStr_(s) {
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
  return strPub_(s);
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
  if (TYPES.indexOf(req.type) < 0) throw new Error('invalid_type');
  const name = str_(req.name, 1, 60);
  const note = str_(req.note, 0, 500);
  const region = str_(req.region, 0, 60);
  const x = Math.round(num_(req.x, 0, 1e6));
  const y = Math.round(num_(req.y, 0, 1e6));
  return locked_(function () {
    const now = Date.now();
    const s = {
      id: 'S' + now.toString(36) + Math.floor(Math.random() * 46656).toString(36), type: req.type, name: name, note: note,
      region: region, x: x, y: y, msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: u.pseudo || u.email,
      range: req.type === 'tunnel' ? range_(req.range) : null, apiKey: ''
    };
    sheet_('Structures').appendRow(strRow_(s));
    log_(u, s, 'create', '', '');
    return strPub_(s);
  });
}

function edit_(u, req) {
  const name = str_(req.name, 1, 60);
  const note = str_(req.note, 0, 500);
  const type = req.type && TYPES.indexOf(req.type) >= 0 ? req.type : null;
  return locked_(function () {
    const s = findStr_(req.id);
    s.name = name;
    s.note = note;
    if (type && !s.apiKey) s.type = type;
    if (s.type === 'tunnel' && req.range !== undefined) s.range = range_(req.range);
    if (s.type !== 'tunnel') s.range = null;
    writeStr_(s);
    log_(u, s, 'edit', '', '');
    return strPub_(s);
  });
}

function move_(u, req) {
  const x = Math.round(num_(req.x, 0, 1e6));
  const y = Math.round(num_(req.y, 0, 1e6));
  const region = str_(req.region, 0, 60);
  return locked_(function () {
    const s = findStr_(req.id);
    if (s.apiKey) throw new Error('forbidden');
    s.x = x;
    s.y = y;
    s.region = region;
    writeStr_(s);
    log_(u, s, 'move', '', '');
    return strPub_(s);
  });
}

function delete_(u, req) {
  return locked_(function () {
    const s = findStr_(req.id);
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
    sheet_('Points').getRange(p.row, 1, 1, 12).setValues([pointRow_(p)]);
    return strPub_(p);
  });
}

function pointDelete_(u, req) {
  return locked_(function () {
    const p = findPoint_(req.id);
    sheet_('Points').deleteRow(p.row);
    return true;
  });
}

/* ---------- Historique ---------- */
function log_(u, s, action, before, added) {
  sheet_('Historique').appendRow([new Date(), u.email, safe_(u.pseudo), s.id, safe_(s.name), action,
    before === '' ? '' : Math.round(before), s.msup, s.conso, added === '' ? '' : Math.round(added), war_().n]);
}

function histPub_(r) {
  const who = names_()[String(r[1]).toLowerCase()] || who_(r[2]) || '?';
  return [ms_(r[0]), who, String(r[3]), String(r[4]), String(r[5]), r[6] === '' ? null : Number(r[6]),
    Number(r[7]) || 0, Number(r[8]) || 0, r[9] === '' ? null : Number(r[9]), Number(r[10]) || 0];
}

function recent_(n) {
  const sh = sheet_('Historique');
  const lr = sh.getLastRow();
  if (lr < 2) return [];
  const k = Math.min(n, lr - 1);
  return sh.getRange(lr - k + 1, 1, k, 11).getValues().reverse().map(histPub_);
}

function history_() {
  const w = war_().n;
  return rows_('Historique').filter(function (r) { return Number(r[10]) === w; }).map(histPub_);
}

/* ---------- Guerre ---------- */
function war_() {
  return { n: Number(getConfig_('guerre') || 0), active: String(getConfig_('guerre_active')) === 'true', start: ms_(getConfig_('guerre_debut')) };
}

function warStart_(req) {
  const n = Math.round(num_(req.n, 1, 1e6));
  return locked_(function () {
    if (war_().active) throw new Error('war_active');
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
    const ss = ss_();
    ['Structures', 'Historique', 'Points'].forEach(function (n) {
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

/* ---------- Discord : message des MSUP, mis a jour par un webhook ----------
   1. Apps Script > Parametres du projet > Proprietes du script :
      DISCORD_WEBHOOK = adresse du webhook du salon (secrete : jamais sur GitHub)
      DISCORD_EMOJIS  = codes des emojis du serveur, <:krgg_tunnel:123...> etc. (facultatif)
   2. Lancer discordSetup() une fois depuis l'editeur. discordStop() arrete les mises a jour. */
const DISCORD_EVERY_MIN = 5; // 1, 5, 10, 15 ou 30
const DISCORD_SITE = 'https://aristant.github.io/krgg-msup/';
const DISCORD_TXT = { title: 'MSUP', war: 'Guerre', none: 'Aucune structure suivie.', never: 'non renseigné', empty: 'vide', inf: 'illimité', last: 'Dernière saisie', more: 'suite', noHex: 'Hors hexagone' };
const DISCORD_DOT = { red: '🔴', orange: '🟡', green: '🟢', dark: '🟢', empty: '⚫' }; // remplaces par les emojis krgg_red, krgg_orange... s'ils existent
const DISCORD_COLOR = { red: 0xf0463a, orange: 0xf5c518, green: 0x45e07f, dark: 0x1f7a43, empty: 0x6b6560 };

function discordSetup() {
  discordHook_();
  discordStop();
  ScriptApp.newTrigger('discordSync').timeBased().everyMinutes(DISCORD_EVERY_MIN).create();
  discordSync(true);
  Logger.log('OK - message Discord a jour, puis toutes les ' + DISCORD_EVERY_MIN + ' min');
}

function discordStop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'discordSync') ScriptApp.deleteTrigger(t);
  });
}

/* Appelee par le declencheur : ne touche a Discord que si le message change (saisie, changement d'etat). */
function discordSync(e) {
  const force = e === true;
  const hook = discordHook_();
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const p = PropertiesService.getScriptProperties();
    const msgs = discordBuild_(Date.now());
    const sig = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(msgs), Utilities.Charset.UTF_8));
    let st = null;
    try { st = JSON.parse(p.getProperty('DISCORD_STATE') || 'null'); } catch (x) { st = null; }
    if (!st || st.w !== hook.id || !Array.isArray(st.ids)) st = { w: hook.id, ids: [], h: '' };
    if (!force && st.h === sig && st.ids.length === msgs.length) return;
    try {
      discordSend_(hook, msgs, st);
      st.h = sig;
    } finally {
      p.setProperty('DISCORD_STATE', JSON.stringify(st));
    }
  } finally {
    lock.releaseLock();
  }
}

function discordHook_() {
  const raw = String(PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK') || '').trim();
  const m = raw.match(/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)/);
  if (!m) throw new Error('DISCORD_WEBHOOK absent ou invalide : Parametres du projet > Proprietes du script');
  return { id: m[1], url: 'https://discord.com/api/v10/webhooks/' + m[1] + '/' + m[2] };
}

// codes colles depuis Discord : <:krgg_tunnel:123> -> { tunnel: '<:krgg_tunnel:123>' }
function discordEmojis_() {
  const out = {};
  const raw = String(PropertiesService.getScriptProperties().getProperty('DISCORD_EMOJIS') || '');
  const re = /<a?:(\w+):(\d+)>/g;
  let m;
  while ((m = re.exec(raw))) out[m[1].toLowerCase().replace(/^krgg_/, '')] = m[0];
  return out;
}

// meme calcul que l'app (hoursLeft)
function discordHours_(s, now) {
  if (!s.updatedAt) return 0;
  if (!s.conso) return s.msup > 0 ? Infinity : 0;
  return s.msup / s.conso - (now - s.updatedAt) / 36e5;
}

/* Un champ par hexagone (ordre alphabetique), structures de la plus urgente a la moins urgente.
   Limites Discord : 1024 caracteres par champ, 25 champs et 6000 caracteres par message. */
function discordBuild_(now) {
  const em = discordEmojis_();
  const dot = function (k) { return em[k] || DISCORD_DOT[k]; };
  const w = war_();
  const title = DISCORD_TXT.title + (w.active && w.n ? ' · ' + DISCORD_TXT.war + ' ' + w.n : '');
  const url = DISCORD_SITE + '#/carte';
  const items = structures_().map(function (s) {
    const h = discordHours_(s, now);
    return { s: s, h: h, st: h <= 0 ? 'empty' : h < 15 ? 'red' : h < 24 ? 'orange' : h < 48 ? 'green' : 'dark' };
  });
  if (!items.length) return [{ embeds: [{ title: title, url: url, color: 0xfd8c26, description: DISCORD_TXT.none }] }];

  const n = { red: 0, orange: 0, green: 0, dark: 0, empty: 0 };
  let last = 0;
  items.forEach(function (x) { n[x.st]++; if (x.s.updatedAt > last) last = x.s.updatedAt; });
  const decayed = items.some(function (x) { return x.st === 'empty' && x.s.updatedAt; });
  const worst = ['red', 'orange', 'green', 'dark'].filter(function (k) { return n[k]; })[0];
  const color = DISCORD_COLOR[decayed ? 'red' : worst || 'empty'];
  const parts = [];
  ['red', 'orange', 'green', 'dark', 'empty'].forEach(function (k) {
    if (!n[k]) return;
    const d = dot(k), prev = parts[parts.length - 1];
    if (prev && prev.d === d) prev.c += n[k]; else parts.push({ d: d, c: n[k] });
  });
  const desc = parts.map(function (o) { return o.d + ' ' + o.c; }).join('   ');

  const groups = {};
  items.forEach(function (x) { const r = x.s.region || DISCORD_TXT.noHex; (groups[r] = groups[r] || []).push(x); });
  const rank = function (x) { return !x.s.updatedAt ? 3 : x.h === Infinity ? 2 : x.h <= 0 ? 0 : 1; };
  const hexes = Object.keys(groups).sort(function (a, b) {
    return (a === DISCORD_TXT.noHex) - (b === DISCORD_TXT.noHex) || a.localeCompare(b, 'fr');
  });
  const fields = [];
  hexes.forEach(function (r) {
    groups[r].sort(function (a, b) {
      return rank(a) - rank(b) || (rank(a) <= 1 ? a.h - b.h : 0) || a.s.name.localeCompare(b.s.name, 'fr');
    });
    let val = '', part = 0;
    groups[r].forEach(function (x) {
      const line = discordLine_(x, em);
      if (val && val.length + 1 + line.length > 1024) { fields.push({ name: part++ ? r + ' (' + DISCORD_TXT.more + ')' : r, value: val }); val = ''; }
      val += (val ? '\n' : '') + line;
    });
    if (val) fields.push({ name: part ? r + ' (' + DISCORD_TXT.more + ')' : r, value: val });
  });

  const msgs = [];
  let cur = null, size = 0;
  const open = function () {
    cur = { color: color, fields: [] };
    size = 0;
    if (!msgs.length) { cur.title = title; cur.url = url; cur.description = desc; size = title.length + desc.length; }
    msgs.push({ embeds: [cur] });
  };
  open();
  fields.forEach(function (f) {
    const k = f.name.length + f.value.length;
    if (cur.fields.length >= 25 || size + k > 5500) open();
    cur.fields.push(f);
    size += k;
  });
  if (last) { cur.footer = { text: DISCORD_TXT.last }; cur.timestamp = new Date(last).toISOString(); }
  return msgs;
}

// pastille, icone, nom, puis le compte a rebours Discord <t:...:R> (heure locale et langue de chaque joueur)
function discordLine_(x, em) {
  const s = x.s;
  const ic = em[s.type] ? em[s.type] + ' ' : '';
  let t;
  if (!s.updatedAt) t = DISCORD_TXT.never;
  else if (x.h === Infinity) t = DISCORD_TXT.inf;
  else if (!s.conso) t = DISCORD_TXT.empty;
  else {
    const end = Math.round((s.updatedAt + s.msup / s.conso * 36e5) / 1000);
    t = x.h <= 0 ? DISCORD_TXT.empty + ' <t:' + end + ':R>' : '<t:' + end + ':R> · <t:' + end + (x.h < 24 ? ':t>' : ':f>');
  }
  return (em[x.st] || DISCORD_DOT[x.st]) + ' ' + ic + '**' + discordEsc_(s.name) + '** · ' + t;
}

function discordEsc_(v) {
  return String(v).replace(/\s+/g, ' ').trim().replace(/[\\*_~`|<>\[\]]/g, '\\$&');
}

/* Modifie les messages deja postes ; un message supprime a la main : tout est reposte pour garder l'ordre. */
function discordSend_(hook, msgs, st) {
  const body = function (m, post) {
    const b = { embeds: m.embeds, allowed_mentions: { parse: [] } };
    if (post) { b.username = 'KRGG HOME'; b.avatar_url = DISCORD_SITE + 'img/icon-192.png'; }
    return b;
  };
  let lost = false;
  for (let i = 0; i < st.ids.length && i < msgs.length; i++) {
    if (!discordCall_('patch', hook.url + '/messages/' + st.ids[i], body(msgs[i]))) { lost = true; break; }
  }
  if (lost) {
    while (st.ids.length) { discordCall_('delete', hook.url + '/messages/' + st.ids[st.ids.length - 1]); st.ids.pop(); }
  }
  while (st.ids.length > msgs.length) { discordCall_('delete', hook.url + '/messages/' + st.ids[st.ids.length - 1]); st.ids.pop(); }
  for (let i = st.ids.length; i < msgs.length; i++) {
    const r = discordCall_('post', hook.url + '?wait=true', body(msgs[i], true));
    if (!r || !r.id) throw new Error('Webhook Discord introuvable : verifier DISCORD_WEBHOOK');
    st.ids.push(r.id);
  }
}

function discordCall_(method, url, body) {
  const opt = { method: method, muteHttpExceptions: true };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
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

function getConfig_(k) {
  const r = rows_('Config');
  for (let i = 0; i < r.length; i++) if (r[i][0] === k) return r[i][1];
  return null;
}

function setConfig_(k, v) {
  const sh = sheet_('Config');
  const r = rows_('Config');
  for (let i = 0; i < r.length; i++) {
    if (r[i][0] === k) { sh.getRange(i + 2, 2).setValue(v); return; }
  }
  sh.appendRow([k, v]);
}

function locked_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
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
