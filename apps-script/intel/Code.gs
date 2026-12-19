/* KRGG HOME · Intel (alpha) : API Apps Script à part, sur son propre Google Sheet.
   Groupes d'intel posés sur la carte : zones (pentagones regroupés) et icônes du menu « Renseignements » du jeu.
   Pas de compte ici : la session du site est vérifiée auprès du script principal (action « me »), réponse gardée 10 min.
   Auteur d'un groupe (19 décembre 2026) : reconnu par l'identifiant stable de son compte (colonne auteur_id, donné par « me »),
   plus par son pseudo, qu'un autre membre peut prendre sur Discord. Groupe d'avant (sans identifiant) : géré par les admins.
   Textes écrits dans le Sheet (nom, auteur, données) : toujours comme du texte (apostrophe devant, invisible), jamais pris pour une
   formule, un nombre ou une date.
   Mise à jour d'un script déjà installé : coller ce fichier, puis Déployer > Gérer les déploiements > crayon > Nouvelle version
   (la colonne auteur_id s'ajoute toute seule ; mettre à jour le script principal en premier).

   Installation :
   1. Créer un Google Sheet « KRGG HOME - Intel », puis Extensions > Apps Script, coller ce fichier, enregistrer.
   2. Lancer la fonction setup une fois (autoriser l'accès).
   3. Déployer > Nouveau déploiement > Application Web : exécuter en tant que « Moi », accès « Tout le monde ».
   4. Donner l'URL du déploiement (…/exec) : elle va dans js/config.js (INTEL_URL). */

const MAIN_API = 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec';
const ROLES = ['admin', 'member'];       // membres validés (alpha ouverte à tous)
const KINDS = ['bunker', 'diamond', 'penta', 'chevron', 'slope', 'cross', 'flag'];
const HEAD = ['id', 'nom', 'auteur', 'cree_le', 'modifie_le', 'guerre', 'captures', 'zones', 'icones', 'data1', 'data2', 'data3', 'data4', 'data5', 'data6', 'auteur_id'];
const DATA_COL = 10;                     // première colonne de données (data1)
const ID_COL = 16;                       // auteur_id : identifiant stable du compte de l'auteur (vide : groupe d'avant le 19 décembre 2026)
const SID_RE = /^[0-9a-f]{64}$/;         // session du site : 64 chiffres hexadécimaux ; autre chose : refusée sans appeler le script principal
const PART = 45000;                      // caractères par cellule (limite Google : 50 000)
const MAX_DATA = PART * 6;
const MAX_ZONES = 400, MAX_PTS = 600, MAX_ICONS = 3000;
const USER_TTL = 600;                    // 10 min : session vérifiée auprès du script principal
const CACHE_TTL = 600, CACHE_PART = 30000, CACHE_MAX = 80;
const SHEET = 'Groupes';

function setup() {
  sheet_();
  return 'OK';
}

// sec : niveau des corrections de sécurité (1 : auteur par identifiant du compte, textes du Sheet, 19 décembre 2026), pour vérifier
// d'un simple GET que la version publiée est la bonne
function doGet() {
  return json_({ ok: true, data: 'KRGG HOME Intel API', sec: 1 });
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
  const u = user_(req.session);
  if (ROLES.indexOf(u.role) < 0) throw new Error('forbidden');
  switch (req.action) {
    case 'intelList': return list_(u, req);
    case 'intelSave': return save_(u, req);
    case 'intelRename': return rename_(u, req);
    case 'intelMerge': return merge_(u, req);
    case 'intelDelete': return del_(u, req);
  }
  throw new Error('unknown_action');
}

/* ---------- membre : session vérifiée par le script principal ---------- */
function user_(sid) {
  if (typeof sid !== 'string' || !SID_RE.test(sid)) throw new Error('auth');
  const k = 'u_' + digest_(sid), c = CacheService.getScriptCache();
  const hit = c.get(k);
  if (hit) return JSON.parse(hit);
  let r;
  try {
    r = UrlFetchApp.fetch(MAIN_API, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ action: 'me', session: sid }), muteHttpExceptions: true });
  } catch (e) { throw new Error('network'); }
  let j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('network'); }
  if (!j.ok) throw new Error(j.error || 'auth');
  // id : identifiant opaque et stable du compte (vide tant que le script principal n'est pas à jour)
  const u = { pseudo: String(j.data.pseudo || ''), role: String(j.data.role || ''), id: String(j.data.id || '') };
  if (!u.pseudo) throw new Error('auth');
  c.put(k, JSON.stringify(u), USER_TTL);
  return u;
}
function digest_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))).slice(0, 32);
}

/* ---------- Sheet ---------- */
let SH_ = null;
function sheet_() {
  if (SH_) return SH_;
  const id = PropertiesService.getScriptProperties().getProperty('INTEL_SHEET_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('intel_setup');
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight('bold');
  } else {
    // colonne ajoutée par une mise à jour (auteur_id) : la feuille est élargie si besoin, l'en-tête complété, rien d'autre n'est touché
    const mc = sh.getMaxColumns(), lc = sh.getLastColumn();
    if (mc < HEAD.length) sh.insertColumnsAfter(mc, HEAD.length - mc);
    if (lc < HEAD.length) sh.getRange(1, lc + 1, 1, HEAD.length - lc).setValues([HEAD.slice(lc)]).setFontWeight('bold');
  }
  SH_ = sh;
  return sh;
}
function rows_() {
  const sh = sheet_(), lr = sh.getLastRow();
  if (lr < 2) return [];
  return sh.getRange(2, 1, lr - 1, HEAD.length).getValues().map(function (r, i) { return obj_(r, i + 2); }).filter(function (g) { return g.id; });
}
function ms_(v) { return v instanceof Date ? v.getTime() : Number(v) || 0; }
function obj_(r, row) {
  let data = { z: [], i: [] };
  const txt = r.slice(DATA_COL - 1, DATA_COL + 5).join('');
  if (txt) { try { data = JSON.parse(txt); } catch (e) { data = { z: [], i: [] }; } }
  return { row: row, id: String(r[0]), name: String(r[1]), by: String(r[2]), at: ms_(r[3]), upd: ms_(r[4]), war: Number(r[5]) || 0, caps: Number(r[6]) || 1, z: data.z || [], i: data.i || [],
    byId: String(r[ID_COL - 1] || '') };
}
function line_(g) {
  const txt = JSON.stringify({ z: g.z, i: g.i });
  if (txt.length > MAX_DATA) throw new Error('too_big');
  const parts = [];
  for (let k = 0; k < 6; k++) parts.push(tx_(txt.slice(k * PART, (k + 1) * PART)));
  return [g.id, tx_(g.name), tx_(g.by), new Date(g.at), new Date(g.upd), g.war, g.caps, g.z.length, g.i.length].concat(parts, [tx_(g.byId)]);
}
// texte : toujours enregistré comme du texte (apostrophe devant, invisible dans la cellule et à la relecture), jamais pris pour une
// formule, un nombre ou une date (comme evTx_ du script principal)
function tx_(s) {
  s = String(s === undefined || s === null ? '' : s);
  return s ? "'" + s : '';
}
// auteur : identifiant stable du compte. Groupe sans identifiant : reconnu par le pseudo tant que le script principal n'en donne
// pas (ancien script), sinon réservé aux admins (un pseudo se copie sur Discord, pas un identifiant)
function own_(u, g) {
  if (g.byId) return !!u.id && g.byId === u.id;
  return !u.id && g.by === u.pseudo;
}
// jamais l'identifiant de l'auteur : son pseudo, et mine pour celui qui demande
function pub_(g, u) {
  return { id: g.id, name: g.name, by: g.by, at: g.at, upd: g.upd, war: g.war, caps: g.caps, z: g.z, i: g.i, mine: own_(u, g) };
}
function can_(u, g) {
  if (u.role !== 'admin' && !own_(u, g)) throw new Error('forbidden');
  return g;
}
function find_(id) {
  const g = rows_().filter(function (x) { return x.id === String(id); })[0];
  if (!g) throw new Error('not_found');
  return g;
}

/* ---------- liste, en cache ; « same » si le site a déjà cette version ---------- */
function list_(u, req) {
  let L = cacheGet_('L');
  if (!L) {
    const all = rows_().map(function (g) { return { id: g.id, name: g.name, by: g.by, at: g.at, upd: g.upd, war: g.war, caps: g.caps, z: g.z, i: g.i, byId: g.byId }; });
    L = { v: hash_(JSON.stringify(all)), groups: all };
    cachePut_('L', L);
  }
  if (req.v && req.v === L.v) return { now: Date.now(), v: L.v, same: true };
  return { now: Date.now(), v: L.v, groups: L.groups.map(function (g) { return pub_(g, u); }) };
}
function hash_(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36);
}

/* ---------- contenu envoyé par le site : nettoyé et borné ---------- */
function clean_(req) {
  const zs = Array.isArray(req.z) ? req.z : [], is = Array.isArray(req.i) ? req.i : [];
  if (zs.length > MAX_ZONES || is.length > MAX_ICONS) throw new Error('too_big');
  const z = zs.map(function (o) {
    const p = Array.isArray(o && o.p) ? o.p : [];
    if (p.length < 6 || p.length > 2 * MAX_PTS || p.length % 2) throw new Error('invalid');
    return { n: Math.max(1, Math.min(9999, Math.round(Number(o.n) || 1))), p: p.map(num_) };
  });
  const i = is.map(function (o) {
    if (!Array.isArray(o) || KINDS.indexOf(o[0]) < 0) throw new Error('invalid');
    return [o[0], num_(o[1]), num_(o[2])];
  });
  if (!z.length && !i.length) throw new Error('empty');
  return { z: z, i: i };
}
function num_(v) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || n < -100000 || n > 100000) throw new Error('invalid');
  return n;
}
function name_(v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!s) throw new Error('invalid_name');
  return s;
}

/* ---------- écritures, une à la fois ---------- */
function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('busy');
  try { const out = fn(); cacheDrop_('L'); return out; } finally { lock.releaseLock(); }
}

// nouveau groupe, ou ajout à un groupe existant (into)
function save_(u, req) {
  const d = clean_(req);
  return locked_(function () {
    const now = Date.now();
    if (req.into) {
      const g = can_(u, find_(req.into));
      g.z = g.z.concat(d.z); g.i = g.i.concat(d.i); g.upd = now; g.caps += Math.max(1, Number(req.caps) || 1);
      sheet_().getRange(g.row, 1, 1, HEAD.length).setValues([line_(g)]);
      return pub_(g, u);
    }
    const g = { id: 'G' + now.toString(36) + Math.floor(Math.random() * 1296).toString(36), name: name_(req.name), by: u.pseudo, byId: u.id || '', at: now, upd: now,
      war: Math.max(0, Math.round(Number(req.war) || 0)), caps: Math.max(1, Math.round(Number(req.caps) || 1)), z: d.z, i: d.i };
    sheet_().appendRow(line_(g));
    return pub_(g, u);
  });
}

function rename_(u, req) {
  const name = name_(req.name);
  return locked_(function () {
    const g = can_(u, find_(req.id));
    g.name = name; g.upd = Date.now();
    sheet_().getRange(g.row, 2).setValue(tx_(name));
    sheet_().getRange(g.row, 5).setValue(new Date(g.upd));
    return pub_(g, u);
  });
}

// fusion : le premier groupe garde tout, les autres sont supprimés ; il faut avoir les droits sur chacun
function merge_(u, req) {
  const ids = Array.isArray(req.ids) ? req.ids.map(String) : [];
  if (ids.length < 2) throw new Error('invalid');
  return locked_(function () {
    const all = rows_();
    const gs = ids.map(function (id) { const g = all.filter(function (x) { return x.id === id; })[0]; if (!g) throw new Error('not_found'); return can_(u, g); });
    const keep = gs[0];
    gs.slice(1).forEach(function (g) { keep.z = keep.z.concat(g.z); keep.i = keep.i.concat(g.i); keep.caps += g.caps; });
    if (req.name) keep.name = name_(req.name);
    keep.upd = Date.now();
    const sh = sheet_();
    sh.getRange(keep.row, 1, 1, HEAD.length).setValues([line_(keep)]);
    gs.slice(1).map(function (g) { return g.row; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    return pub_(keep, u);
  });
}

function del_(u, req) {
  return locked_(function () {
    const g = can_(u, find_(req.id));
    sheet_().deleteRow(g.row);
    return true;
  });
}

/* ---------- cache (en morceaux : 100 Ko par clé) ---------- */
function cacheGet_(k) {
  const c = CacheService.getScriptCache(), n = Number(c.get(k + '_n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(k + '_' + i);
  const got = c.getAll(keys), parts = [];
  for (let i = 0; i < n; i++) { if (got[k + '_' + i] === undefined || got[k + '_' + i] === null) return null; parts.push(got[k + '_' + i]); }
  try { return JSON.parse(parts.join('')); } catch (e) { return null; }
}
function cachePut_(k, o) {
  const txt = JSON.stringify(o), n = Math.ceil(txt.length / CACHE_PART);
  if (n > CACHE_MAX) return;
  const all = {};
  for (let i = 0; i < n; i++) all[k + '_' + i] = txt.slice(i * CACHE_PART, (i + 1) * CACHE_PART);
  all[k + '_n'] = String(n);
  try { CacheService.getScriptCache().putAll(all, CACHE_TTL); } catch (e) { /* relu dans le Sheet la prochaine fois */ }
}
function cacheDrop_(k) {
  try { CacheService.getScriptCache().remove(k + '_n'); } catch (e) { /* expire tout seul */ }
}
// à lancer depuis l'éditeur après une modification faite à la main dans le Sheet
function viderCache() { cacheDrop_('L'); }
function onEdit() { try { cacheDrop_('L'); } catch (e) { /* expire tout seul */ } }
