// Stockpiles (tous les membres validés ; suppression, objectifs et export : admins) : exports du jeu collés, inventaire façon jeu, objectifs par lieu, statistiques,
// refresh des stockpiles réservés (minuteur avant expiration) et type de chaque hexagone.
// Catalogue : data/stock.json, img/stock.png et img/stock-cat/, extraits des fichiers du jeu par outils/extraire_stock.py.
import { t, lang, locale, dur } from './i18n.js';
import { call, snap } from './api.js';
import { majorName } from './warapi.js';

const STALE_H = 12, OLD_H = 24;   // saisie périmée (orange) après 12 h, rouge après 24 h
const EXPIRE_H = 50;               // stockpile réservé supprimé après 50 h sans refresh en jeu (contenu passé en public) ; le script peut donner une autre valeur
const RF_SOON = 24, RF_URG = 6;    // minuteur : orange sous 24 h, rouge sous 6 h
const UNDO_MS = 6e4;               // « Annuler » visible 1 min après son propre refresh (le script accepte 10 min)
const PREF_KEY = 'krgg.stock';     // catégorie, objets à 0, tri de la fenêtre d'un objet, matériau et période des statistiques, gardés dans le navigateur
const CRIT = 0.05;                 // case rouge vif : moins de 5 % d'un objectif
const CATS = ['SmallArms', 'HeavyArms', 'HeavyAmmo', 'Utility', 'Medical', 'Supplies', 'Uniforms', 'Parts', 'Vehicles', 'Structures'];
const BAT_IMG = { StorageFacility: 'StorageFacility', Seaport: 'Seaport', AircraftDepot: 'AircraftDepot' };
const MAX_PUB = 1000, MAX_RES = 100;   // caisses d'un même objet dans un stockpile public / réservé, si data/stock.json n'a pas les limites du jeu (« max »)
const ROLES = ['front', 'mid', 'back', 'farm'];   // type de stockpile ; couleurs dans app.css : rouge, orange, bleu, vert
const PERIODS = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5, war: 0 };
// en-tête de l'export : « Hexagone - Ville - Bâtiment - Nom - X: 0.47 Y: 0.34,AAAA.MM.JJ-HH.MM.SS » (heure UTC)
const HEAD = /^(.*?)\s*-\s*X:\s*(-?\d+(?:[.,]\d+)?)\s*Y:\s*(-?\d+(?:[.,]\d+)?)\s*,\s*(\d{4})\.(\d{1,2})\.(\d{1,2})-(\d{1,2})\.(\d{1,2})\.(\d{1,2})\s*$/;
const SV = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  crate: '<svg viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  hex: '<svg viewBox="0 0 24 24"><path d="M8 4.5h8l4 7.5-4 7.5H8L4 12z"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/></svg>',
  none: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5" stroke-dasharray="2.6 2.6"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 5v4h4M4 13a8 8 0 0 0 14.6 4.5M20 19v-4h-4"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  sort: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h5"/></svg>',
  go: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  // types de todolist (statistiques) : marteau, pioche, camion, comme dans js/todo.js
  tdcraft: '<svg viewBox="0 0 24 24"><path d="m4 20 9.5-9.5"/><path d="M12 6.5 15.5 3 21 8.5 17.5 12z"/></svg>',
  tdfarm: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5 16.7 7.3"/><path d="M10 4.3Q18.3 5.7 19.7 14"/></svg>',
  tdmove: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5H14V16H2.5zM14 10h4l3.5 3.5V16H14"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
  // « Tout » : neuf carrés en 3 x 3
  all: `<svg class="fill" viewBox="0 0 24 24">${[3.5, 9.75, 16].map(y => [3.5, 9.75, 16].map(x => `<rect x="${x}" y="${y}" width="4.5" height="4.5" rx="1"/>`).join('')).join('')}</svg>`
};
// icônes des types de stockpile : épées croisées, bouclier coupé au milieu, donjon, pioche
const RI = {
  front: '<svg viewBox="0 0 24 24"><path d="M14 17 3.5 6.5v-3h3L17 14M12.5 18.5l6-6M15.5 15.5l4 4M19 21l2-2M10 17 20.5 6.5v-3h-3L7 14M11.5 18.5l-6-6M8.5 15.5l-4 4M5 21l-2-2"/></svg>',
  mid: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6z"/><path d="M5.3 12h13.4"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M5 21V10h2.5V7H10v3h4V7h2.5v3H19v11z"/><path d="M10 21v-3.5a2 2 0 0 1 4 0V21"/></svg>',
  farm: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5 16.7 7.3"/><path d="M10 4.3Q18.3 5.7 19.7 14"/></svg>'
};

let CAT = null, CP = null;   // catalogue, chargement en cours
let DATA = null, DP = null;  // stockpiles et objectifs, chargement en cours
let ctx = null;              // fonctions de l'app : toast, ask, bindTips, demoBar, meta, onData
let ui = null;               // page affichée : { el, route }
let JR = null, JP = null;    // journal des saisies pour les statistiques, chargement en cours
let FOC = null, FOCP = null; // objets suivis des statistiques (objets mis en avant, page Admin), chargement en cours
let TS = null, TSP = null;   // validations des todolists pour les statistiques, chargement en cours
let PV = null;               // aperçu de la fenêtre « Ajouter au stock » à redessiner
const HIST = new Map();      // dernières saisies par stockpile : id -> { at, rows }
const UNDO = new Map();      // refresh faits dans cette page : id -> heure limite pour « Annuler »
const PEND = new Map();      // refresh groupés pas encore confirmés par le script : id -> { refreshAt, refreshBy } (affichés tout de suite)
const HUNDO = new Map();     // « Tout refresh » d'un hexagone : slug -> { until, ids, prev: Map(id -> [refreshAt, refreshBy]) }
const BUSY = new Map();      // envoi groupé en cours : slug -> [envoyés, total]
const HEXW = new Map();      // type d'hexagone envoyé, pas encore confirmé : hexagone -> envoi
const RPREV = new Map();     // refresh fait dans cette page : id -> [refreshAt, refreshBy] d'avant (pour « Annuler » affiché tout de suite)
const QUEUE = new Map();     // envois d'un même stockpile, l'un après l'autre (un « Annuler » ne double jamais son refresh)
let WG = 0, PW = 0;          // saisies affichées avant la réponse du script : un rechargement parti avant est ignoré
const queue = (id, fn) => { const pr = (QUEUE.get(id) || Promise.resolve()).catch(() => {}).then(fn); QUEUE.set(id, pr); pr.finally(() => { if (QUEUE.get(id) === pr) QUEUE.delete(id); }).catch(() => {}); return pr; };
const begin = () => { WG++; PW++; }, end = () => { PW = Math.max(0, PW - 1); };
const HOPEN = new Set();     // page Liste : hexagones dont le choix du type est déplié (fermé par défaut)
const PANELS = new Map();    // grilles affichées : id -> { items, goals, cats, all, where, q, only, sug, act, fresh }
let NW = null;               // arbre tech (js/arbre.js, par l'app) : { cur : tier en cours de recherche de chaque arbre, fresh : tiers débloqués depuis moins de 30 h }
const FRESH = new Map();     // objets débloqués à crafter : clé -> { tree, tier, at, until }
const PROTO = new Map();     // objets du proto (P.KIT) des tiers en cours de recherche, craftables avec un kit prototype : clé -> { tree, tier, … }
// P.KIT : pastille violette qui clignote, la même que celle du bot Discord (outils/pastilles_bot.py : #a879ff, onde et respiration de 1,6 s),
// refaite en CSS (.pk-dot) pour rester nette à toutes les tailles ; pkPill : pastille + « P.KIT » (même texte dans les 3 langues)
export const PK = 'P.KIT';
export const pkDot = (cls = '') => `<i class="pk-dot${cls ? ' ' + cls : ''}" aria-hidden="true"></i>`;
export const pkPill = (cls = '') => `<i class="pkp${cls ? ' ' + cls : ''}">${pkDot()}${PK}</i>`;
const CHARTS = new Map();    // courbes affichées : id -> { pts, from, to, max, o, i }
const TOWN = new Map();      // aperçu : stockpile collé -> ville la plus proche (API Foxhole)
const PREF = Object.assign({ cat: '', empty: false, sort: 'n', mat: 'Cloth', per: '7d' }, readPref());   // sort : n (nombre) ou role (type de stockpile) ; mat : code de l'objet suivi choisi

function readPref() { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; } }
function savePref() { try { localStorage.setItem(PREF_KEY, JSON.stringify(PREF)); } catch (e) { /* stockage refusé */ } }

/* ---------- outils ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + nf(Math.abs(n));
const li = () => ({ en: 0, fr: 1, zh: 2 })[lang()] ?? 0;
const norm = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const now = () => Date.now() + (DATA ? DATA.off : 0);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function ago(ms) {
  const sec = Math.round((ms - now()) / 1000), a = Math.abs(sec), r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (a < 45) return r.format(0, 'second');
  if (a < 3600) return r.format(Math.round(sec / 60), 'minute');
  if (a < 86400) return r.format(Math.round(sec / 3600), 'hour');
  return r.format(Math.round(sec / 86400), 'day');
}
const fdate = ms => new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
function errText(x) {
  const code = (x && x.code) || (x && x.message) || 'other', k = 'err.' + code, m = t(k);
  return m === k ? t('err.other', { e: code }) : m;
}
// fraîcheur d'une saisie : ok, stale (plus de 12 h), old (plus de 24 h)
function fresh(p) { const h = (now() - p.at) / 36e5; return h >= OLD_H ? 'old' : h >= STALE_H ? 'stale' : 'ok'; }
const FCLS = { ok: 's-green', stale: 's-orange', old: 's-red' };
const FRANK = { ok: 0, stale: 1, old: 2 };

/* ---------- catalogue ---------- */
export function catalog() {
  if (!CP) CP = fetch('data/stock.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => { CAT = build(d); return CAT; })
    .catch(e => { CP = null; throw e; });
  return CP;
}
function build(d) {
  const list = d.objets.map(([c, cr, g, fac, q, i], ord) => ({ key: cr ? c + ':c' : c, code: c, crate: !!cr, cat: g, fac, q, i, ord, n: d.noms[c] || [c, c, c] }));
  const byKey = new Map(list.map(o => [o.key, o]));
  const index = new Map();
  const add = (name, code) => { const k = norm(name); if (!k) return; const a = index.get(k) || []; if (!a.includes(code)) a.push(code); index.set(k, a); };
  for (const [c, n] of Object.entries(d.noms)) n.forEach(v => add(v, c));
  for (const [c, a] of Object.entries(d.alias || {})) a.forEach(v => add(v, c));
  const bats = new Map();
  for (const [c, n] of Object.entries(d.batiments || {})) n.forEach(v => bats.set(norm(v), c));
  // limites du jeu : public (BPStorageFacility) ; réservé : « * » par défaut, puis les objets à part (300 pour les matériaux raffinés)
  const mx = d.max || {}, lim = { pub: Number(mx.public) > 0 ? Number(mx.public) : MAX_PUB, res: mx.reserve && typeof mx.reserve === 'object' ? mx.reserve : {} };
  return { list, byKey, index, cols: d.colonnes || 16, words: (d.caisse || []).map(w => w.toLowerCase()), bats, batNames: d.batiments || {}, jeu: d.jeu, lim };
}
// objet du catalogue ; une variante absente (ex. véhicule hors caisse) est déduite de l'autre
function entry(key) {
  let o = CAT.byKey.get(key);
  if (o) return o;
  if (key.startsWith('?')) {
    o = { key, code: key, crate: false, cat: '', fac: '', q: 0, i: -1, ord: 1e6, n: [key.slice(1), key.slice(1), key.slice(1)], unknown: true };
  } else {
    const crate = key.endsWith(':c'), code = crate ? key.slice(0, -2) : key;
    const base = CAT.list.find(x => x.code === code);
    o = base ? { ...base, key, crate, ord: base.ord + 0.5 } : { key, code, crate, cat: '', fac: '', q: 0, i: -1, ord: 1e6, n: [code, code, code], unknown: true };
  }
  CAT.byKey.set(key, o);
  return o;
}
const nm = o => o.n[li()] || o.n[0];
const catLabel = g => t('sk.cat.' + g);
const big = o => o.cat === 'Vehicles' || o.cat === 'Structures';
const qty = (o, n) => o.crate ? t(n === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(n) }) : '×' + nf(n);
const units = n => t(n === 1 ? 'sk.unit1' : 'sk.units', { n: nf(n) });
// objets de la faction du régiment et objets communs (ceux d'en face ne sont montrés que s'il y en a en stock)
const ours = o => !o.fac || o.fac === (DATA.war && DATA.war.faction === 'C' ? 'C' : 'W');
function icon(o, cls = '') {
  if (!o || o.i < 0) return `<span class="sk-i none ${cls}" aria-hidden="true"></span>`;
  return `<span class="sk-i ${cls}" style="--c:${o.i % CAT.cols};--r:${Math.floor(o.i / CAT.cols)};--n:${CAT.cols}" aria-hidden="true"></span>`;
}
const catIcon = g => g ? `<i class="sk-ci c-${g}" aria-hidden="true"></i>` : '';
const batName = code => { const n = CAT.batNames[code]; return n ? (n[li()] || n[0]) : code; };
const batImg = code => BAT_IMG[code] ? `<img src="img/api/${BAT_IMG[code]}.png" alt="">` : `<span class="sk-bat0">${SV.crate}</span>`;
// classement pour l'autocomplétion : début du nom, début d'un mot, puis n'importe où (dans les trois langues)
function rank(o, f) {
  const n = fold(nm(o));
  return n.startsWith(f) ? 0 : n.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : n.includes(f) ? 2 : o.n.some(x => fold(x).includes(f)) ? 3 : -1;
}
// met en gras la partie tapée
function mark(name, q) {
  const f = fold(q).trim(), n = fold(name), i = f && n.length === name.length ? n.indexOf(f) : -1;
  return i < 0 ? esc(name) : esc(name.slice(0, i)) + '<mark>' + esc(name.slice(i, i + f.length)) + '</mark>' + esc(name.slice(i + f.length));
}

/* ---------- pour js/todo.js : catalogue, villes des stockpiles, stock et objectifs ---------- */
export { CATS, entry as item, icon as itemIcon, nm as itemName, catLabel, catIcon, rank as itemRank, mark as itemMark, scopeName };
// villes des stockpiles, au format des objectifs (V:hexagone|ville)
export function towns() {
  if (!DATA) return [];
  const m = new Map();
  for (const p of sortPiles(DATA.piles)) { const s = townScope(p); if (!m.has(s)) m.set(s, { scope: s, town: p.townName, hex: p.hexName }); }
  return [...m.values()];
}
export const stockAt = (scope, key) => DATA ? stockIn(scope, key) : 0;
// calculateur de coûts : objet connu des stockpiles, stockpiles où il est (les plus fournis d'abord), nombre de stockpiles
export const inCatalog = key => { const o = CAT && CAT.byKey.get(key); return !!o && !o.unknown; };
export function whereIs(keys, max = 3) {
  if (!DATA) return [];
  return DATA.piles.map(p => ({ town: p.townName, name: p.name, n: keys.reduce((a, k) => a + (p.items.get(k) || 0), 0) }))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, max);
}
export const pileCount = () => DATA ? DATA.piles.length : 0;
// commandes Facilities : stockpiles proposés pour la livraison (hexagone, puis ville, puis 01, 02…)
export function piles() {
  if (!DATA) return [];
  return sortPiles(DATA.piles).map(p => ({ id: p.id, label: p.townName + ' · ' + p.name, town: p.townName, name: p.name, hex: p.hexName, bat: batName(p.type), img: batImg(p.type), role: p.role }));
}
// objectifs pas atteints d'un objet ; scope (ville) : seulement ceux qui la couvrent (partout, son hexagone, la ville)
export function goalGaps(key, scope) {
  if (!DATA) return [];
  const x = scope ? sc(scope) : null;
  return DATA.goals.filter(g => g.key === key && (!x || !g.scope || (sc(g.scope).t === 'H' ? norm(sc(g.scope).hex) === norm(x.hex) : g.scope === scope)))
    .map(g => ({ scope: g.scope, n: g.n, have: stockIn(g.scope, g.key) })).filter(g => g.have < g.n).map(g => ({ ...g, miss: g.n - g.have }));
}

/* ---------- pour js/convoi.js : flatbed et train vers un hexagone Front ---------- */
// page d'un hexagone Front (l'hexagone ou une de ses villes) : { hex, hexName, town } (town vide sur la page de l'hexagone), sinon null
export function frontHere(r) {
  if (!DATA || !r || r.view || !r.hex) return null;
  const p = DATA.piles.find(x => x.hs === r.hex && (!r.town || x.ts === r.town));
  return p && p.role === 'front' ? { hex: p.hex, hexName: p.hexName, town: r.town ? p.town : '' } : null;
}
// stockpiles et objectifs, en lecture seule ; fenêtre, en-tête de fenêtre et icône de bâtiment de cette page
export const convoyData = () => DATA ? { piles: DATA.piles, goals: DATA.goals, off: DATA.off } : null;
// place d'un objet (en caisses) dans un stockpile, valeurs du jeu : le public en prend 1 000 par objet, un réservé 100 (300 pour les matériaux raffinés)
const resMax = () => Number(CAT.lim.res['*']) > 0 ? Number(CAT.lim.res['*']) : MAX_RES;
export function pileMax(o, p) {
  if (norm(p.name) === 'public') return CAT.lim.pub;
  const v = Number(CAT.lim.res[o.code]);
  return v > 0 ? v : resMax();
}
// limites pour l'explication du flatbed et du train : public, réservé, réservé des matériaux
export function pileLimits() {
  const d = resMax();
  return { pub: CAT.lim.pub, res: d, mat: Math.max(d, ...Object.values(CAT.lim.res).map(Number).filter(v => v > 0)) };
}
export { modal, mhead, batImg };

/* ---------- types de stockpile ---------- */
const roleOk = r => ROLES.includes(r);
const roleRank = p => roleOk(p.role) ? ROLES.indexOf(p.role) : ROLES.length;   // front, midline, backline (craft), farm, puis sans type
// petite icône colorée (menu, listes)
export const roleIcon = r => roleOk(r) ? `<i class="sk-rl r-${r}" role="img" aria-label="${te('sk.role.' + r)}" title="${te('sk.role.' + r)}">${RI[r]}</i>` : '';
// icône seule (menu : à la place de l'hexagone)
export const roleSvg = r => roleOk(r) ? RI[r] : '';
const roleTag = r => roleOk(r) ? `<span class="sk-role r-${r}">${RI[r]}<b>${te('sk.role.' + r)}</b></span>` : '';

/* ---------- objectifs : partout, dans un hexagone ou dans une ville ---------- */
// portée : '' = tous les stockpiles, 'H:hexagone', 'V:hexagone|ville' (noms tels qu'enregistrés)
function sc(s) {
  s = String(s || '');
  if (!s) return { t: 'G' };
  const v = s.slice(2), i = v.indexOf('|');
  return s[0] === 'H' ? { t: 'H', hex: v } : { t: 'V', hex: v.slice(0, i), town: v.slice(i + 1) };
}
function inScope(p, s) { const x = sc(s); return x.t === 'G' || (norm(p.hex) === norm(x.hex) && (x.t === 'H' || norm(p.town) === norm(x.town))); }
const hexScope = p => 'H:' + p.hex, townScope = p => 'V:' + p.hex + '|' + p.town;
function stockIn(s, key) { let n = 0; for (const p of DATA.piles) if (inScope(p, s)) n += p.items.get(key) || 0; return n; }
const goalsAt = s => new Map(DATA.goals.filter(g => g.scope === s).map(g => [g.key, g.n]));
// objets dont le stock (items) est sous 5 % d'un des objectifs donnés : case rouge vif
const critOf = (goals, items) => new Set(goals.filter(g => (items.get(g.key) || 0) < CRIT * g.n).map(g => g.key));
function scopeName(s, short) {
  const x = sc(s);
  if (x.t === 'G') return t(short ? 'sk.scopeAll' : 'sk.scope.all');
  const r = regionOf(x.hex), h = r ? r.name : x.hex;
  if (x.t === 'H') return short ? h : t('sk.scope.hex', { h });
  return short ? x.town : `${x.town} · ${h}`;
}
const scopeChip = s => { const x = sc(s); return `<span class="sk-sc">${x.t === 'G' ? SV.globe : x.t === 'H' ? SV.hex : SV.pin}${esc(scopeName(s, true))}</span>`; };
// portée de la page affichée : tout, l'hexagone ou la ville
function routeScope() {
  const r = ui ? ui.route : {};
  if (!r.hex || !DATA) return '';
  const p = DATA.piles.find(x => x.hs === r.hex && (!r.town || x.ts === r.town));
  return p ? (r.town ? townScope(p) : hexScope(p)) : '';
}
function setGoals(g) {
  const list = Array.isArray(g) ? g : Object.entries(g || {}).map(([key, n]) => ({ key, scope: '', n }));   // ancien script : objectifs globaux
  DATA.goals = list.map(x => ({ key: String(x.key), scope: String(x.scope || ''), n: Number(x.n) || 0 })).filter(x => x.n > 0);
}

/* ---------- lecture de l'export collé ---------- */
// texte collé -> un bloc par stockpile : { head, items: Map(clé -> nombre), unknown, neg, rows }
export function parse(text) {
  const blocks = [];
  let b = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const l = raw.trim();
    const h = HEAD.exec(l);
    if (h) { b = { head: head(h), rows: [] }; blocks.push(b); continue; }
    if (!l) continue;
    const i = l.lastIndexOf(',');
    if (i <= 0) continue;
    const name = l.slice(0, i).trim(), n = Number(l.slice(i + 1).trim());
    if (!name || !Number.isFinite(n)) continue;
    if (!b) { b = { head: null, rows: [] }; blocks.push(b); }
    b.rows.push([name, n]);
  }
  return blocks.map(resolve);
}
function head(h) {
  const parts = h[1].split(/\s+-\s+/).map(s => s.trim()).filter(Boolean);
  let j = parts.findIndex((p, k) => k > 0 && CAT.bats.has(norm(p)));
  if (j < 0) j = Math.min(2, parts.length - 1);
  const type = parts[j] || '';
  const num = v => Number(String(v).replace(',', '.'));
  return {
    hex: parts[0] || '', town: parts.slice(1, j).join(' - '), type: CAT.bats.get(norm(type)) || type, rawType: type,
    name: parts.slice(j + 1).join(' - ') || 'Public', x: num(h[2]), y: num(h[3]),
    at: Date.UTC(+h[4], +h[5] - 1, +h[6], +h[7], +h[8], +h[9])
  };
}
function resolve(b) {
  const out = { head: b.head, items: new Map(), unknown: [], neg: false, rows: b.rows.length };
  let last = -1;
  for (const [name, n] of b.rows) {
    if (n < 0) out.neg = true;
    const o = match(name, last);
    if (!o) { out.unknown.push([name, n]); if (n > 0) add(out.items, '?' + name.slice(0, 60), n); continue; }
    last = o.ord;
    add(out.items, o.key, n);
  }
  return out;
}
const add = (m, k, n) => { if (n > 0) m.set(k, (m.get(k) || 0) + Math.round(n)); };
function match(name, last) {
  const m = /^(.*\S)\s*\(([^()]*)\)\s*$/.exec(name);
  let base = name, crate = false;
  if (m && CAT.words.includes(m[2].trim().toLowerCase())) { base = m[1]; crate = true; }
  let codes = CAT.index.get(norm(base));
  if (!codes && m && !crate) { const c2 = CAT.index.get(norm(m[1])); if (c2) { codes = c2; crate = true; } }
  if (!codes) return null;
  // plusieurs objets du même nom (ex. en chinois) : le premier qui suit le précédent dans l'ordre du jeu
  const cands = codes.map(c => entry(crate ? c + ':c' : c)).sort((a, b) => a.ord - b.ord);
  return cands.find(o => o.ord > last) || cands[0];
}

/* ---------- données ---------- */
export function init(c) { ctx = c; }
export function load(force = false) {
  if (DATA && !force && Date.now() - DATA.t < 20000) return Promise.resolve(DATA);
  if (DP) return DP;
  const g = WG;
  DP = Promise.all([catalog(), call('stockList', DATA && DATA.v ? { v: DATA.v } : {})]).then(([, d]) => {
    DP = null;
    if (DATA && (g !== WG || PW)) return DATA;   // une saisie est partie entre-temps : ce qu'on affiche est plus récent
    if (d.same && DATA) { DATA.t = Date.now(); DATA.off = d.now - Date.now(); return DATA; }   // rien n'a changé depuis la version v
    shape(d); snap.set('sk', d, { off: DATA.off });
    return DATA;
  }).catch(e => { DP = null; throw e; });
  return DP;
}
// ouverture : derniers stockpiles gardés dans le navigateur, affichés en attendant le script (DATA.t = 0 : rechargés tout de suite)
export function prime() {
  const o = snap.get('sk');
  if (!o || DATA) return Promise.resolve(false);
  return catalog().then(() => { if (DATA) return false; shape(o.d); DATA.off = o.off || 0; DATA.t = 0; return true; }).catch(() => false);
}
export const loaded = () => !!DATA;
export function reset() { DATA = null; DP = null; JR = null; JP = null; FOC = null; FOCP = null; TS = null; TSP = null; HIST.clear(); RPREV.clear(); }
function regionOf(name) {
  const f = fold(name);
  return ctx && ctx.meta ? ctx.meta.regions.find(r => fold(r.name) === f) : null;
}
function pileOf(p) {
  const r = regionOf(p.hex), pd = PEND.get(p.id);
  if (pd) p = { ...p, ...pd };
  // legacy : type choisi par stockpile avant le 12/12/2026 ; role : celui de l'hexagone (hexRoles)
  return { ...p, legacy: roleOk(p.role) ? p.role : '', role: roleOk(p.role) ? p.role : '', creator: String(p.creator || ''), refreshAt: Number(p.refreshAt) || 0, refreshBy: String(p.refreshBy || ''),
    items: new Map(Object.entries(p.items || {}).map(([k, v]) => [k, Number(v) || 0])),
    hs: r ? r.id.replace(/Hex$/, '').toLowerCase() : norm(p.hex) || 'x', hexName: r ? r.name : p.hex, ts: norm(p.town) || norm(p.hex) || 'x', townName: p.town || p.hex };
}
function shape(d) {
  // old : script Google pas encore mis à jour (objectifs globaux seulement, pas de type de stockpile)
  // noHex : script Google d'avant le 12/12/2026 (ni type par hexagone, ni refresh, ni créateur)
  const D = { t: Date.now(), off: d.now - Date.now(), v: String(d.v || ''), piles: d.piles.map(pileOf), goals: [], admin: !!d.admin, war: d.war || {}, old: !Array.isArray(d.goals),
    noHex: !Array.isArray(d.hexes), hexes: hexMap(d.hexes), members: Array.isArray(d.members) ? d.members.map(String).filter(Boolean) : [], expire: Number(d.expire) || EXPIRE_H };
  DATA = D; setGoals(d.goals); hexRoles();
  return D;
}
function upsertPile(p) {
  const q = pileOf(p), i = DATA.piles.findIndex(x => x.id === q.id);
  if (i >= 0) DATA.piles[i] = q; else DATA.piles.push(q);
  HIST.delete(q.id);
  hexRoles();
}
const hexMap = list => new Map((Array.isArray(list) ? list : []).map(x => [norm(x.hex), roleOk(x.role) ? x.role : '']));
// type d'un stockpile = celui de son hexagone ; hexagone jamais réglé : ancien type de ses stockpiles le plus fréquent
function hexRoles() {
  const old = new Map();
  for (const p of DATA.piles) if (p.legacy) { const k = norm(p.hex), m = old.get(k) || {}; m[p.legacy] = (m[p.legacy] || 0) + 1; old.set(k, m); }
  for (const p of DATA.piles) {
    const k = norm(p.hex), m = old.get(k);
    p.role = DATA.hexes.has(k) ? DATA.hexes.get(k) : m ? ROLES.filter(r => m[r]).sort((a, b) => m[b] - m[a])[0] : '';
  }
}
function sum(piles) {
  const m = new Map();
  for (const p of piles) for (const [k, v] of p.items) m.set(k, (m.get(k) || 0) + v);
  return m;
}
function crates(items) { let n = 0; for (const [k, v] of items) if (entry(k).crate) n += v; return n; }
const byName = (a, b) => a.localeCompare(b, locale(), { numeric: true, sensitivity: 'base' });   // 01, 02… 10 dans l'ordre
const sortPiles = a => [...a].sort((x, y) => x.hexName.localeCompare(y.hexName, locale()) || x.townName.localeCompare(y.townName, locale()) ||
  (x.type || '').localeCompare(y.type || '') || (x.name === 'Public' ? -1 : y.name === 'Public' ? 1 : byName(x.name, y.name)));

// menu : hexagones puis villes, avec la pire fraîcheur et les types de leurs stockpiles
export function tree() {
  if (!DATA) return [];
  const hx = new Map();
  for (const p of sortPiles(DATA.piles)) {
    const h = hx.get(p.hs) || { slug: p.hs, name: p.hexName, hex: p.hex, role: p.role, towns: new Map(), n: 0, f: 0 };
    const tw = h.towns.get(p.ts) || { slug: p.ts, name: p.townName, town: p.town, n: 0, f: 0 };
    tw.n++; h.n++;
    tw.f = Math.max(tw.f, FRANK[fresh(p)]); h.f = Math.max(h.f, tw.f);
    h.towns.set(p.ts, tw); hx.set(p.hs, h);
  }
  return [...hx.values()].map(h => ({ ...h, towns: [...h.towns.values()] }));
}
export function title(r) {
  if (r.view === 'stats') return t('sk.statsT');
  if (r.view === 'liste') return t('sk.rf.nav');
  if (!DATA || !r.hex) return t('nav.stock');
  const p = DATA.piles.find(x => x.hs === r.hex && (!r.town || x.ts === r.town));
  return p ? (r.town ? p.townName : p.hexName) : t('nav.stock');
}

/* ---------- page ---------- */
export function mount(el, route) {
  ui = { el, route };
  PANELS.clear(); CHARTS.clear();
  el.innerHTML = `<div class="wrap sk" id="sk">${DATA ? '' : '<p class="loading">…</p>'}</div>`;
  if (!el.dataset.skb) {
    el.dataset.skb = '1';
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('keydown', onKey);
    el.addEventListener('pointerdown', onDown); el.addEventListener('focusout', onOut);
  }
  if (ctx.bindTips) ctx.bindTips($('#sk', el));
  if (DATA) render();
  refresh();
}
export function unmount() { ui = null; PANELS.clear(); CHARTS.clear(); }
// arbre tech changé (relevés, tiers renseignés, temps qui passe) : 6e case du haut et objets à crafter
export function redraw() { if (ui && DATA) render(); }
export function refresh(force = true) {
  return load(force).then(() => { if (ui) render(); if (ctx.onData) ctx.onData(); })
    .catch(x => { if (ui && !DATA) { const box = $('#sk', ui.el); if (box) box.innerHTML = `${ctx.demoBar()}<section class="box"><h3>${te('nav.stock')}</h3><p class="note">${esc(errText(x))}</p></section>`; } else if (ui) ctx.toast(errText(x), 'err'); });
}
// toutes les 30 s : âges et pastilles de fraîcheur
export function tick() {
  if (!ui || !DATA) return;
  $$('[data-ago]', ui.el).forEach(el => { el.textContent = ago(+el.dataset.ago); });
  $$('[data-fr]', ui.el).forEach(el => { const p = DATA.piles.find(x => x.id === el.dataset.fr); if (p) el.className = el.className.replace(/s-(green|orange|red)/, FCLS[fresh(p)]); });
  $$('[data-hundo]', ui.el).forEach(el => { if (+el.dataset.hundo < Date.now()) el.remove(); });
  $$('[data-eta]', ui.el).forEach(el => { el.textContent = etaText(+el.dataset.eta); });
  // minuteurs des stockpiles réservés : page Refresh (ligne entière) et en-tête d'un stockpile (pastille)
  $$('[data-exp]', ui.el).forEach(el => {
    const p = DATA.piles.find(x => x.id === el.dataset.exp); if (!p) return;
    const k = rfState(p).k;
    if (el.classList.contains('sk-exc')) { el.innerHTML = expShort(p); el.className = 'sk-exc ' + k; return; }
    el.innerHTML = timerHTML(p);
    const row = el.closest('.sk-rfr'); if (row) row.className = 'sk-rfr ' + k;
  });
}
function render() {
  if (!ui) return;
  const box = $('#sk', ui.el); if (!box) return;
  const focus = document.activeElement && box.contains(document.activeElement) && document.activeElement.dataset.q;
  const keep = new Map([...PANELS].map(([id, P]) => [id, [P.q, P.only]]));
  PANELS.clear(); CHARTS.clear();
  NW = ctx.techNews ? ctx.techNews() : null;
  FRESH.clear(); PROTO.clear();
  if (NW) NW.fresh.forEach(x => x.keys.forEach(k => { if (!FRESH.has(k)) FRESH.set(k, x); }));
  if (NW) NW.cur.forEach(x => x.pkeys.forEach(k => { if (!FRESH.has(k) && !PROTO.has(k)) PROTO.set(k, x); }));   // déjà débloqué : plus un proto
  const r = ui.route;
  if (r.view === 'stats') { box.innerHTML = pageStats(); bindCharts(box); statsData(); return; }
  if (r.view === 'liste') { box.innerHTML = pageRefresh(); return; }
  const piles = DATA.piles.filter(p => (!r.hex || p.hs === r.hex) && (!r.town || p.ts === r.town));
  if (r.hex && !piles.length) {
    box.innerHTML = `${ctx.demoBar()}<section class="box"><h3>${te('sk.noneHere')}</h3><p class="note">${te('sk.noneHereT')}</p><a class="btn ghost" href="#/stock">${te('sk.back')}</a></section>`;
    return;
  }
  if (r.town) box.innerHTML = pageTown(piles);
  else if (r.hex) box.innerHTML = pageHex(piles);
  else box.innerHTML = pageAll(piles);
  PANELS.forEach((P, id) => {
    const k = keep.get(id), inp = k && k[0] && $(`[data-q="${CSS.escape(id)}"]`, box);
    if (inp) { [P.q, P.only] = k; inp.value = P.q; }
    grid(id);
  });
  if (r.town) { piles.forEach(p => history(p)); aim(); }
  if (focus) { const inp = $(`[data-q="${CSS.escape(focus)}"]`, box); if (inp) inp.focus(); }
}
// page ouverte sur un stockpile précis (« À mettre à jour ») : amené en haut et encadré 3 s, ou jusqu'au premier geste
function aim() {
  const me = ui, el = me && me.route.pile && $('#pile-' + CSS.escape(me.route.pile), me.el);
  if (!el) return;
  el.classList.add('sk-hit');
  el.scrollIntoView({ block: 'start' });
  if (me.aimT) return;
  const ev = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const end = () => { clearTimeout(me.aimT); me.route.pile = ''; ev.forEach(n => me.el.removeEventListener(n, end)); $$('.sk-hit', me.el).forEach(x => x.classList.remove('sk-hit')); };
  me.aimT = setTimeout(end, 3000);
  ev.forEach(n => me.el.addEventListener(n, end, { passive: true }));
}
const kp = (label, val, sub, cls = '') => `<div class="kp ${cls}"><span>${label}</span><b>${val}</b><em>${sub}</em></div>`;

function kpis(piles, goals) {
  const items = sum(piles), last = Math.max(0, ...piles.map(p => p.at));
  const late = piles.filter(p => fresh(p) !== 'ok').sort((a, b) => a.at - b.at || roleRank(a) - roleRank(b));
  const out = [
    kp(te('sk.kPiles'), nf(piles.length), te('sk.kPilesSub', { h: nf(new Set(piles.map(p => p.hs)).size), v: nf(new Set(piles.map(p => p.hs + '/' + p.ts)).size) })),
    kp(te('sk.kCrates'), nf(crates(items)), te('sk.kCratesSub', { n: nf([...items.values()].filter(v => v > 0).length) })),
    kp(te('sk.kLast'), last ? `<span data-ago="${last}">${esc(ago(last))}</span>` : '-', last ? esc(fdate(last)) : te('sk.never'), 'txt'),
    late.length ? lateBox(late) : kp(te('sk.kStale'), nf(0), te('sk.kStaleSub'))
  ];
  if (goals) {
    const ok = goals.filter(g => stockIn(g.scope, g.key) >= g.n).length;
    out.push(kp(te('sk.kGoals'), goals.length ? `${nf(ok)}<small>/ ${nf(goals.length)}</small>` : '-', goals.length ? te('sk.kGoalsSub', { n: nf(goals.length - ok) }) : te('sk.kGoalsNone'), goals.length && ok < goals.length ? 'warn' : ''));
  }
  if (NW && NW.cur.length) out.push(curBox(NW.cur));
  return `<div class="kpis sk-kpis">${out.join('')}</div>`;
}
// « À mettre à jour » : clic, page du stockpile le plus urgent (la plus ancienne saisie)
function lateBox(late) {
  const p = late[0];
  return `<a class="kp warn sk-klate" href="#/stock/${esc(p.hs)}/${esc(p.ts)}?p=${encodeURIComponent(p.id)}" title="${esc(p.townName + ' · ' + p.name + ' · ' + t('sk.rf.cont', { ago: ago(p.at) }))}"><span>${te('sk.kStale')}</span><b>${nf(late.length)}</b><em>${te('sk.kStaleSub')}</em><em class="sk-kgo">${te('sk.kStaleGo')}${SV.go}</em></a>`;
}
// 6e case, toujours affichée : tier en cours de recherche de chaque arbre, ses objets (proto en tête, en violet, suivi de « P.KIT »),
// avancement et fin estimée ; clic : Scanner tech
const etaText = eta => { const h = (eta - now()) / 36e5; return h <= 0 ? t('ar.kPast') : dur(h); };
function curBox(L) {
  const ok = o => !o.unknown && ours(o);
  const pk = [...new Set(L.flatMap(x => x.pkeys))].map(entry).filter(ok);
  const rest = [...new Set(L.flatMap(x => x.keys))].filter(k => !pk.some(o => o.key === k)).map(entry).filter(ok);
  // une seule ligne : objets du proto et « P.KIT », puis les autres (« +N » au-delà)
  const room = pk.length ? Math.max(0, 2 - pk.length) : 4;   // « P.KIT » prend la place d'environ 2 icônes
  const shown = rest.length > room ? rest.slice(0, Math.max(0, room - 1)) : rest, more = rest.length - shown.length;
  const cell = (o, p) => `<span${p ? ' class="pk"' : ''} data-tv="${esc((p ? PK + ' · ' : '') + nm(o))}" data-tip="${te(p ? 'ar.kPk' : 'ar.kItem')}" tabindex="0">${icon(o)}</span>`;
  const none = L.some(x => !x.defined) ? 'ar.kNone' : 'ar.kNoCraft';
  return `<a class="kp tk-kp" href="#/tech" title="${te('ar.kCurT')}"><span>${te('ar.kCur')}</span>
    <b class="tk-kv">${L.map(x => `<i><img src="${esc(x.img)}" alt="">T${esc(x.tier)}</i>`).join('')}</b>
    <div class="tk-ki">${pk.length || rest.length ? pk.map(o => cell(o, true)).join('') + (pk.length ? pkPill('tk-kpk') : '') + shown.map(o => cell(o, false)).join('') + (more ? `<i>+${more}</i>` : '')
      : `<em>${te(none)}</em>`}</div>
    <em>${L.map(x => `<span class="tk-kl">${esc(t('tech.tr.' + x.tree))} ${x.read ? `${esc(nf(x.pct))} %${x.eta ? ` · <span data-eta="${x.eta}">${esc(etaText(x.eta))}</span>` : ''}` : `· ${te('ar.kNoRead')}`}</span>`).join('')}</em></a>`;
}

function pageAll(piles) {
  const items = sum(piles), hexes = tree();
  return `${ctx.demoBar()}${kpis(piles, DATA.goals)}
    ${inv('all', items, { title: te('sk.total'), sub: te('sk.totalT', { n: nf(piles.length) }), goals: goalsAt(''), crit: critOf(DATA.goals, items), all: PREF.empty, where: true, fresh: true })}
    ${goalsBox(DATA.goals, '', te('sk.goals'), te('sk.goalsT'))}
    <section class="box sk-list"><h3>${te('sk.piles')}<small>${te('sk.pilesT')}</small></h3>
      ${hexes.length ? hexes.map(h => `<div class="sk-hex"><h4><a href="#/stock/${esc(h.slug)}">${esc(h.name)}</a><small>${te(h.n > 1 ? 'sk.nPiles' : 'sk.nPile', { n: h.n })}</small></h4>
        <div class="sk-cards">${sortPiles(piles.filter(p => p.hs === h.slug)).map(card).join('')}</div></div>`).join('') : empty()}
    </section>
    ${DATA.admin ? `<section class="box sk-exp"><h3>${te('sk.export')}</h3><p class="note">${te('sk.exportT')}</p><button class="btn brass" data-act="export">${SV.down}<span>${te('sk.exportGo')}</span></button></section>` : ''}`;
}
const empty = () => `<div class="sk-empty"><p>${te('sk.empty')}</p><button class="btn brass" data-act="add">${SV.plus}<span>${te('sk.add')}</span></button></div>`;

function pageHex(piles) {
  const p0 = piles[0], items = sum(piles), towns = tree().find(h => h.slug === ui.route.hex);
  const gl = DATA.goals.filter(g => { const x = sc(g.scope); return x.t !== 'G' && norm(x.hex) === norm(p0.hex); });
  return `${ctx.demoBar()}${crumbs()}${kpis(piles, gl)}
    ${inv('hex', items, { title: roleTag(p0.role) + te('sk.hexTotal', { h: p0.hexName }), sub: te('sk.totalT', { n: nf(piles.length) }), goals: goalsAt(hexScope(p0)), crit: critOf(gl, items), all: PREF.empty, fresh: true })}
    ${goalsBox(gl, hexScope(p0), te('sk.goalsHex'), te('sk.goalsHexT'))}
    <section class="box sk-list"><h3>${te('sk.towns')}</h3>
      ${(towns ? towns.towns : []).map(tw => `<div class="sk-hex"><h4><a href="#/stock/${esc(ui.route.hex)}/${esc(tw.slug)}">${esc(tw.name)}</a><small>${te(tw.n > 1 ? 'sk.nPiles' : 'sk.nPile', { n: tw.n })}</small></h4>
        <div class="sk-cards">${sortPiles(piles.filter(p => p.ts === tw.slug)).map(card).join('')}</div></div>`).join('')}
    </section>`;
}

function pageTown(piles) {
  const p0 = piles[0], gl = DATA.goals.filter(g => sc(g.scope).t === 'V' && inScope(p0, g.scope)), crit = critOf(gl, sum(piles));
  return `${ctx.demoBar()}${crumbs()}
    ${gl.length || DATA.admin ? goalsBox(gl, townScope(p0), te('sk.goalsTown', { t: p0.townName }), te('sk.goalsTownT'), true) : ''}
    ${sortPiles(piles).map(p => `<section class="sk-pile" id="pile-${esc(p.id)}">
      ${inv('p' + p.id, p.items, { pile: p, crit, all: PREF.empty })}
      <div class="box sk-hist"><h3>${te('sk.history')}<small>${te('sk.saves', { n: nf(p.saves || 1) })}</small></h3><div id="hist-${esc(p.id)}"><p class="empty">…</p></div></div>
    </section>`).join('')}`;
}
/* ---------- page Liste : refresh des stockpiles réservés, type de chaque hexagone ---------- */
// Un stockpile réservé disparaît après DATA.expire heures sans refresh en jeu (bouton Refresh du dépôt, caisse déposée) : son contenu passe en public.
// Un stockpile public n'expire pas. Le minuteur part du dernier refresh noté ici ; heures affichées dans le fuseau horaire de chacun.
const reserved = p => norm(p.name) !== 'public';
function rfState(p) {
  if (!p.refreshAt) return { k: 'none', left: 0, until: 0 };
  const until = p.refreshAt + (DATA ? DATA.expire : EXPIRE_H) * 36e5, left = until - now(), h = left / 36e5;
  return { k: left <= 0 ? 'over' : h < RF_URG ? 'urg' : h < RF_SOON ? 'soon' : 'ok', left, until };
}
const expShort = p => { const s = rfState(p); return esc(s.k === 'none' ? t('sk.rf.never') : s.k === 'over' ? t('sk.rf.over', { t: dur(-s.left / 36e5) }) : t('sk.rf.left', { t: dur(s.left / 36e5) })); };
// stockpiles réservés à rafraîchir d'urgence (moins de 6 h ou expirés) : pastille du menu
export function refreshCount() { return DATA ? DATA.piles.filter(p => reserved(p) && ['urg', 'over'].includes(rfState(p).k)).length : 0; }
export const age = () => DATA ? Date.now() - DATA.t : Infinity;
// accueil : stockpiles réservés du plus pressé au moins pressé (expirés en premier) ; jamais rafraîchis comptés à part
export function refreshWatch() {
  if (!DATA) return null;
  const all = DATA.piles.filter(reserved).map(p => ({ id: p.id, hex: p.hexName, hs: p.hs, ts: p.ts, town: p.townName, name: p.name, role: p.role, by: p.refreshBy, ...rfState(p) }));
  return { n: all.length, expire: DATA.expire, list: all.filter(x => x.k !== 'none').sort((a, b) => a.left - b.left), never: all.filter(x => x.k === 'none').length };
}
// date du contenu (dernière saisie de l'export du jeu) sous le minuteur : caisse à la couleur de la fraîcheur (comme « Contenu » du salon Discord) ;
// date exacte et auteur de la saisie au survol. Redessinée avec le minuteur toutes les 30 s (tick).
function contHTML(p) {
  if (!p.at) return `<small class="sk-rfc none">${SV.crate}<span>${te('sk.rf.noCont')}</span></small>`;
  return `<small class="sk-rfc ${FCLS[fresh(p)]}" title="${te('sk.rf.contT', { d: fdate(p.at), who: p.by || '?' })}">${SV.crate}<span>${te('sk.rf.cont', { ago: ago(p.at) })}</span></small>`;
}
function timerHTML(p) {
  const s = rfState(p), mine = UNDO.get(p.id) > Date.now(), c = contHTML(p);
  const undo = mine ? ` <button type="button" class="link" data-act="unrefresh" data-id="${esc(p.id)}">${te('sk.rf.undo')}</button>` : '';
  if (s.k === 'none') return `<b class="sk-ex none"><i></i>${te('sk.rf.never')}</b><small>${te('sk.rf.neverT')}</small>${c}`;
  const by = te('sk.rf.by', { who: p.refreshBy || '?', ago: ago(p.refreshAt) });
  if (s.k === 'over') return `<b class="sk-ex over"><i></i>${te('sk.rf.over', { t: dur(-s.left / 36e5) })}</b><small>${te('sk.rf.overT', { d: fdate(s.until) })} · ${by}${undo}</small>${c}`;
  return `<b class="sk-ex ${s.k}"><i></i>${te('sk.rf.left', { t: dur(s.left / 36e5) })}</b><small>${te('sk.rf.until', { d: fdate(s.until) })} · ${by}${undo}</small>${c}`;
}
function rfRow(p) {
  const s = rfState(p);
  return `<div class="sk-rfr ${s.k}" id="rf-${esc(p.id)}">
    <span class="sk-bat">${batImg(p.type)}</span>
    <div class="sk-rfn"><b><span class="sk-name">${esc(p.name)}</span></b><small>${esc(batName(p.type))}${p.place && norm(p.place) !== norm(p.townName) ? ' · ' + esc(p.place) : ''}</small></div>
    <div class="sk-rfi">${p.code ? `<button type="button" class="sk-code" data-act="copy" data-v="${esc(p.code)}" title="${te('sk.copyCode')}">${te('sk.code')} <b>${esc(p.code)}</b>${SV.copy}</button>` : `<span class="sk-nocode">${te('sk.code')} <em>${te('sk.rf.noCode')}</em></span>`}
      <span class="sk-cre${p.creator ? '' : ' none'}" title="${te('sk.creatorL')}">${SV.user}${p.creator ? esc(p.creator) : te('sk.rf.noCreator')}</span></div>
    <div class="sk-rft" data-exp="${esc(p.id)}">${timerHTML(p)}</div>
    <div class="sk-rfa"><button type="button" class="btn sm ${s.k === 'ok' ? 'ghost' : 'brass'}" data-act="refresh" data-id="${esc(p.id)}" title="${te('sk.rf.goT')}">${SV.refresh}<span>${te('sk.rf.go')}</span></button>
      <button type="button" class="icon-btn" data-act="edit" data-id="${esc(p.id)}" title="${te('sk.edit')}" aria-label="${te('sk.editT', { s: p.townName + ' · ' + p.name })}">${SV.pencil}</button></div>
  </div>`;
}
function pageRefresh() {
  const all = DATA.piles.filter(reserved), st = all.map(rfState);
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })();
  const cnt = k => st.filter(s => k.includes(s.k)).length;
  // un bloc par hexagone (ordre alphabétique) : type de l'hexagone, puis ses stockpiles réservés par ville
  const hexes = tree().map(h => {
    const ps = all.filter(p => p.hs === h.slug), p0 = DATA.piles.find(p => p.hs === h.slug), cur = p0 ? p0.role : '';
    const towns = [...new Set(ps.map(p => p.ts))].map(ts => ps.filter(p => p.ts === ts).sort((x, y) => byName(x.name, y.name) || (x.type || '').localeCompare(y.type || '')))
      .sort((a, b) => a[0].townName.localeCompare(b[0].townName, locale()));
    // « Tout refresh » (2 réservés ou plus) et choix du type, replié derrière « Type de l'hexagone »
    const bz = BUSY.get(h.slug), hu = HUNDO.get(h.slug), open = HOPEN.has(h.slug), late = ps.some(p => rfState(p).k !== 'ok');
    const rfAll = ps.length > 1 ? `<div class="sk-rfall"><button type="button" class="btn sm ${late ? 'brass' : 'ghost'}" data-act="refreshhex" data-s="${esc(h.slug)}" title="${te('sk.rf.allT', { n: nf(ps.length), h: h.name })}"${bz ? ' disabled' : ''}>${SV.refresh}<span>${bz ? te('sk.rf.sending', { i: nf(bz[0]), n: nf(bz[1]) }) : te('sk.rf.all')}</span></button>${hu && !bz && hu.until > Date.now() ? `<button type="button" class="link" data-act="unrefreshhex" data-s="${esc(h.slug)}" data-hundo="${hu.until}">${te('sk.rf.undo')}</button>` : ''}</div>` : '';
    return `<section class="box sk-rfx${cur ? ' r-' + cur : ''}">
      <header class="sk-rfxh"><div class="sk-rfxt"><h3><span class="sk-rti${cur ? ' r-' + cur : ''}" role="img" aria-label="${te('sk.role.' + cur)}" title="${te('sk.role.' + cur)}">${cur ? RI[cur] : SV.hex}</span><a href="#/stock/${esc(h.slug)}">${esc(h.name)}</a><small>${te(ps.length === 1 ? 'sk.rf.n1' : 'sk.rf.n', { n: nf(ps.length) })}</small></h3>${rfAll}</div>
        <div class="sk-hr${open ? ' open' : ''}" role="group" aria-label="${te('sk.rf.hexType', { h: h.name })}"><button type="button" class="sk-hrt" data-act="hextoggle" data-s="${esc(h.slug)}" aria-expanded="${open}" aria-controls="hr-${esc(h.slug)}">${SV.chev}<span>${te('sk.rf.hexTypeL')}</span></button>
          <div class="sk-hro" id="hr-${esc(h.slug)}"${open ? '' : ' hidden'}>${['', ...ROLES].map(r =>
          `<button type="button" data-act="hexrole" data-h="${esc(p0 ? p0.hex : h.name)}" data-r="${r}" class="${r ? 'r-' + r : ''}${cur === r ? ' on' : ''}" aria-pressed="${cur === r}">${r ? RI[r] : SV.none}<b>${te('sk.role.' + r)}</b></button>`).join('')}</div></div></header>
      ${ps.length ? towns.map(tp => `<div class="sk-rfv"><h4><a href="#/stock/${esc(h.slug)}/${esc(tp[0].ts)}">${SV.pin}<span>${esc(tp[0].townName)}</span></a><small>${te(tp.length === 1 ? 'sk.rf.n1' : 'sk.rf.n', { n: nf(tp.length) })}</small></h4>
        <div class="sk-rfl">${tp.map(rfRow).join('')}</div></div>`).join('') : `<p class="empty">${te('sk.rf.none')}</p>`}</section>`;
  }).join('');
  return `${ctx.demoBar()}<section class="box sk-rfh"><div class="sk-rfti"><h3>${te('sk.rf.title')}</h3>
      <p class="note">${te('sk.rf.intro', { h: nf(DATA.expire) })}</p><p class="note sk-tz">${SV.clock}<span>${te('sk.rf.tz', { z: tz || '?' })}</span></p>
      ${DATA.noHex ? `<p class="sk-warn">${te('err.unknown_action')}</p>` : ''}</div>
    <div class="kpis sk-kpis">${kp(te('sk.rf.kRes'), nf(all.length), te('sk.rf.kResSub'))}${kp(te('sk.rf.kSoon'), nf(cnt(['soon'])), te('sk.rf.kSoonSub'), cnt(['soon']) ? 'warn' : '')}
      ${kp(te('sk.rf.kUrg'), nf(cnt(['urg', 'over'])), te('sk.rf.kUrgSub', { h: RF_URG }), cnt(['urg', 'over']) ? 'bad' : '')}${kp(te('sk.rf.kNever'), nf(cnt(['none'])), te('sk.rf.kNeverSub'))}</div></section>
    ${hexes || `<section class="box">${empty()}</section>`}`;
}
// refresh (ou Annuler) affiché tout de suite, envoyé ensuite ; remis comme avant si le script refuse
// quiet : pas de message (plusieurs refresh d'un coup, un seul message affiché par l'appelant)
async function doRefresh(id, undo, btn, quiet = false) {
  const p = DATA.piles.find(x => x.id === id); if (!p) return;
  if (DATA.noHex) { ctx.toast(t('err.unknown_action'), 'err'); return; }
  const was = [p.refreshAt, p.refreshBy], focus = btn && btn === document.activeElement;
  if (undo) { const [a, b] = RPREV.get(id) || [0, '']; PEND.set(id, { refreshAt: a, refreshBy: b }); UNDO.delete(id); }
  else { RPREV.set(id, was); PEND.set(id, { refreshAt: now(), refreshBy: (ctx.me && ctx.me()) || '?' }); UNDO.set(id, Date.now() + UNDO_MS); }
  const mine = PEND.get(id);
  Object.assign(p, mine); begin();
  if (!quiet) ctx.toast(t(undo ? 'sk.rf.undone' : 'sk.rf.done', { s: p.townName + ' · ' + p.name }));
  render(); if (ctx.onData) ctx.onData();
  const b = ui && $(`#rf-${CSS.escape(id)} [data-act="refresh"]`, ui.el); if (b && focus) b.focus();
  try {
    const r = await queue(id, () => call('stockRefresh', undo ? { id, undo: true } : { id }));
    if (PEND.get(id) === mine) { PEND.delete(id); if (DATA.piles.some(x => x.id === id)) upsertPile(r); }
    if (undo) RPREV.delete(id);
  } catch (x) {
    if (PEND.get(id) === mine) {
      PEND.delete(id);
      const q = DATA.piles.find(o => o.id === id); if (q) { q.refreshAt = was[0]; q.refreshBy = was[1]; }
      if (undo) UNDO.set(id, Date.now() + UNDO_MS); else { UNDO.delete(id); RPREV.delete(id); }
    }
    ctx.toast(errText(x), 'err');
  } finally { end(); render(); if (ctx.onData) ctx.onData(); }
}
// « Tout refresh » : tous les stockpiles réservés d'un hexagone d'un coup. Affiché tout de suite, puis envoyé au script un par un
// (stockRefresh ne prend qu'un stockpile : pas de Code.gs à recoller). « Annuler » de l'hexagone visible 1 min.
async function refreshHex(slug) {
  if (DATA.noHex) { ctx.toast(t('err.unknown_action'), 'err'); return; }
  const ps = DATA.piles.filter(p => p.hs === slug && reserved(p));
  if (!ps.length || BUSY.has(slug)) return;
  const h = ps[0].hexName;
  if (!await ctx.ask({ title: t('sk.rf.allQ', { n: nf(ps.length), h }), text: t('sk.rf.allQT', { e: nf(DATA.expire) }), ok: t('sk.rf.all') })) return;
  const at = now(), by = (ctx.me && ctx.me()) || '?', prev = new Map(ps.map(p => [p.id, [p.refreshAt, p.refreshBy]]));
  ps.forEach(p => { UNDO.delete(p.id); PEND.set(p.id, { refreshAt: at, refreshBy: by }); Object.assign(p, PEND.get(p.id)); });
  HUNDO.delete(slug);
  const ok = await sendAll(slug, ps.map(p => p.id), false);
  if (!ok.length) return;
  HUNDO.set(slug, { until: Date.now() + UNDO_MS, ids: ok, prev });
  ctx.toast(t('sk.rf.allDone', { n: nf(ok.length), h }));
  render();
}
async function undoHex(slug) {
  const u = HUNDO.get(slug);
  if (!u || BUSY.has(slug)) return;
  HUNDO.delete(slug);
  const ps = DATA.piles.filter(p => u.ids.includes(p.id)), h = ps.length ? ps[0].hexName : '';
  ps.forEach(p => { const [a, b] = u.prev.get(p.id) || [0, '']; PEND.set(p.id, { refreshAt: a, refreshBy: b }); Object.assign(p, PEND.get(p.id)); });
  if ((await sendAll(slug, ps.map(p => p.id), true)).length) ctx.toast(t('sk.rf.allUndone', { h }));
}
// envoi un par un ; un refus remet l'état du script (rechargement)
async function sendAll(slug, ids, undo) {
  const ok = [], step = () => {
    BUSY.set(slug, [ok.length + fail, ids.length]);
    const b = ui && $(`[data-act="refreshhex"][data-s="${CSS.escape(slug)}"] span`, ui.el);
    if (b) b.textContent = t('sk.rf.sending', { i: nf(ok.length + fail), n: nf(ids.length) });
  };
  let fail = 0, err = null;
  BUSY.set(slug, [0, ids.length]); render(); if (ctx.onData) ctx.onData();
  for (const id of ids) {
    try {
      const r = await call('stockRefresh', undo ? { id, undo: true } : { id });
      PEND.delete(id);
      if (DATA.piles.some(p => p.id === id)) upsertPile(r);
      ok.push(id);
    } catch (x) { PEND.delete(id); fail++; err = err || x; }
    step();
  }
  BUSY.delete(slug);
  if (fail) { ctx.toast(t('sk.rf.allFail', { n: nf(fail), e: errText(err) }), 'err'); refresh(true); }
  render(); if (ctx.onData) ctx.onData();
  return ok;
}
function toggleHex(slug) {
  if (HOPEN.has(slug)) HOPEN.delete(slug); else HOPEN.add(slug);
  render();
  const b = ui && $(`[data-act="hextoggle"][data-s="${CSS.escape(slug)}"]`, ui.el);
  if (!b) return;
  b.focus();
  if (HOPEN.has(slug)) b.nextElementSibling.classList.add('skin');
}
async function setHexRole(hex, role, btn) {
  if (DATA.noHex) { ctx.toast(t('err.unknown_action'), 'err'); return; }
  // affiché tout de suite ; remis comme avant si le script refuse
  const k = norm(hex), had = DATA.hexes.has(k), old = DATA.hexes.get(k), tag = {};
  DATA.hexes.set(k, role); hexRoles(); begin(); HEXW.set(k, tag);
  ctx.toast(t('sk.rf.hexSaved', { h: hex, r: t('sk.role.' + role) }));
  render(); if (ctx.onData) ctx.onData();
  try {
    const m = hexMap(await queue('hex:' + k, () => call('stockHex', { hex, role })));
    if (HEXW.get(k) === tag) { HEXW.delete(k); for (const [h, r] of m) if (!HEXW.has(h)) DATA.hexes.set(h, r); }
  } catch (x) {
    if (HEXW.get(k) === tag) { HEXW.delete(k); if (had) DATA.hexes.set(k, old); else DATA.hexes.delete(k); }
    ctx.toast(errText(x), 'err');
  } finally { end(); hexRoles(); render(); if (ctx.onData) ctx.onData(); }
}

function crumbs() {
  const r = ui.route, p = DATA.piles.find(x => x.hs === r.hex);
  return `<nav class="sk-crumbs" aria-label="${te('sk.crumbs')}"><a href="#/stock">${te('nav.stock')}</a><span>›</span>${r.town ? `<a href="#/stock/${esc(r.hex)}">${esc(p.hexName)}</a><span>›</span><b>${esc(DATA.piles.find(x => x.hs === r.hex && x.ts === r.town).townName)}</b>` : `<b>${esc(p.hexName)}</b>`}</nav>`;
}

// carte d'un stockpile dans les listes : bâtiment, type, nom, fraîcheur, code, gros objets
function card(p) {
  const f = fresh(p), top = [...p.items.entries()].filter(([k]) => !k.startsWith('?')).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `<a class="sk-card${p.role ? ' r-' + p.role : ''}" href="#/stock/${esc(p.hs)}/${esc(p.ts)}">
    <span class="sk-bat">${batImg(p.type)}${p.role ? `<i class="sk-rb">${RI[p.role]}</i>` : ''}</span>
    <span class="sk-ct"><b>${esc(p.townName)}</b><small>${p.role ? te('sk.role.' + p.role) + ' · ' : ''}${esc(batName(p.type))} · ${esc(p.name)}</small></span>
    <span class="sk-fr ${FCLS[f]}" data-fr="${esc(p.id)}"><i></i><span data-ago="${p.at}">${esc(ago(p.at))}</span></span>
    <span class="sk-top">${top.map(([k, v]) => `<span title="${esc(nm(entry(k)))}">${icon(entry(k))}<b>${nf(v)}</b></span>`).join('') || `<em>${te('sk.emptyPile')}</em>`}</span>
    <span class="sk-cm">${te('sk.cratesN', { n: nf(crates(p.items)) })}${p.code ? ` · ${te('sk.code')} <b>${esc(p.code)}</b>` : ''}</span></a>`;
}

/* ---------- inventaire façon jeu ---------- */
// opts : { title, sub, pile, goals (Map clé -> objectif), crit (objets sous 5 % d'un objectif, voir critOf), all (objets à 0 de notre faction et communs), where (tooltips : où est l'objet),
//          fresh (objets débloqués par l'arbre tech depuis moins de 30 h, et proto P.KIT des tiers en cours : mis en avant, même à 0) } ; grille remplie par grid(id)
function inv(id, items, opts) {
  const goals = opts.goals && opts.goals.size ? opts.goals : null, p = opts.pile;
  // fmap, pas « fresh » : fresh(p) (fraîcheur du stockpile) sert plus bas dans l'en-tête
  const fmap = opts.fresh && FRESH.size ? FRESH : null, pk = opts.fresh && PROTO.size ? PROTO : null;
  const P = { items, goals, crit: opts.crit, one: !!p, all: !!opts.all, where: !!opts.where, q: '', only: '', sug: [], act: -1, fresh: fmap, pk };
  const shown = panelKeys(P).map(entry), nb = g => g ? shown.filter(o => o.cat === g).length : shown.length;
  const cats = P.cats = CATS.filter(nb);
  PANELS.set(id, P);
  const cur = cats.includes(PREF.cat) ? PREF.cat : '';
  const headHTML = p ? `<header class="sk-ph">
      <span class="sk-bat big">${batImg(p.type)}${p.role ? `<i class="sk-rb">${RI[p.role]}</i>` : ''}</span>
      <div class="sk-pt"><p>${roleTag(p.role)}<span>${esc(p.hexName)} · ${esc(batName(p.type))}</span></p><h3>${esc(p.townName)} <span class="sk-name">${esc(p.name)}</span></h3>
        <div class="sk-meta"><span class="sk-fr ${FCLS[fresh(p)]}" data-fr="${esc(p.id)}"><i></i>${te('sk.updated')} <span data-ago="${p.at}">${esc(ago(p.at))}</span></span>
        <span>${te('sk.by', { who: p.by || '?' })}</span><span>${esc(fdate(p.at))}</span>
        ${p.code ? `<button class="sk-code" data-act="copy" data-v="${esc(p.code)}" title="${te('sk.copyCode')}">${te('sk.code')} <b>${esc(p.code)}</b>${SV.copy}</button>` : ''}
        ${p.creator ? `<span class="sk-cre">${SV.user}${te('sk.rf.createdBy', { who: p.creator })}</span>` : ''}
        ${reserved(p) ? `<a class="sk-exc ${rfState(p).k}" href="#/stock/liste" data-exp="${esc(p.id)}" title="${te('sk.rf.title')}">${expShort(p)}</a>` : ''}
        ${p.note ? `<span class="sk-note">${esc(p.note)}</span>` : ''}</div></div>
      <div class="sk-pa"><button class="btn ghost" data-act="edit" data-id="${esc(p.id)}">${SV.pencil}<span>${te('sk.edit')}</span></button>
        ${DATA.admin ? `<button class="btn danger" data-act="del" data-id="${esc(p.id)}" title="${te('sk.delete')}">${SV.trash}</button>` : ''}</div>
    </header>` : `<header class="sk-ph plain"><div class="sk-pt"><h3>${opts.title}</h3><p class="note">${opts.sub}</p>${pk ? pkNote(pk) : ''}${fmap ? freshNote(fmap) : ''}</div></header>`;
  const cb = (g, inner) => { const label = g ? catLabel(g) : t('sk.cat.all'), on = g === cur;
    return `<button type="button" data-cat="${g}" class="${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${esc(label)}" data-tv="${esc(label)}" data-tip="${te('sk.nItems', { n: nf(nb(g)) })}">${inner}</button>`; };
  return `<section class="sk-inv${p && p.role ? ' r-' + p.role : ''}" data-panel="${esc(id)}">${headHTML}
    <div class="sk-tools"><div class="sk-find">${SV.search}<input type="search" data-q="${esc(id)}" placeholder="${te('sk.find')}" aria-label="${te('sk.find')}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug-${esc(id)}" autocomplete="off" spellcheck="false">
        <div class="sk-sug" id="sug-${esc(id)}" role="listbox" aria-label="${te('sk.sug')}" hidden></div></div>
      <label class="sk-tog"><input type="checkbox" data-empty${PREF.empty ? ' checked' : ''}><span>${te('sk.showEmpty')}</span></label></div>
    <div class="sk-cats" role="group" aria-label="${te('sk.cats')}">${cb('', SV.all)}${cats.map(g => cb(g, catIcon(g))).join('')}<span class="sk-catn">${esc(cur ? catLabel(cur) : t('sk.cat.all'))}</span></div>
    <div class="sk-grid" id="grid-${esc(id)}"></div></section>`;
}
function panelKeys(P) {
  const keys = new Set(P.all ? CAT.list.filter(ours).map(o => o.key) : []);
  for (const [k, v] of P.items) if (v > 0) keys.add(k);
  if (P.goals) for (const k of P.goals.keys()) keys.add(k);
  if (!P.one) for (const k of P.crit) keys.add(k);   // pas dans le contenu d'un seul stockpile : la boîte Objectifs de la ville les montre
  if (P.fresh) for (const k of P.fresh.keys()) keys.add(k);
  if (P.pk) for (const k of P.pk.keys()) keys.add(k);
  return [...keys];
}
// au-dessus de la grille : objets du proto (P.KIT) des tiers en cours, craftables avec un kit prototype pendant la recherche
function pkNote(M) {
  const L = [...new Map([...M.values()].map(x => [x.tree + x.tier, x])).values()];
  return `<p class="tk-note pk">${pkPill()}<span>${te(M.size > 1 ? 'ar.pkNoteN' : 'ar.pkNote1', { n: nf(M.size), t: L.map(x => tierLabel(x)).join(', ') })}</span></p>`;
}
// au-dessus de la grille : techs débloquées, objets à crafter et jusqu'à quand ils restent mis en avant
function freshNote(F) {
  const L = [...new Map([...F.values()].map(x => [x.tree + x.tier, x])).values()];
  return `<p class="tk-note"><i class="tk-nb">${esc(L.map(x => 'T' + x.tier).join(' · '))}</i><span>${te(F.size > 1 ? 'ar.newNoteN' : 'ar.newNote1', { n: nf(F.size), t: L.map(x => tierLabel(x)).join(', '), d: fdate(Math.max(...L.map(x => x.until))) })}</span></p>`;
}
const tierLabel = x => `T${x.tier} · ${t('tech.tr.' + x.tree)}`;
function grid(id) {
  const P = PANELS.get(id), el = ui && $('#grid-' + CSS.escape(id), ui.el);
  if (!P || !el) return;
  const q = fold(P.q).trim(), cat = P.cats.includes(PREF.cat) ? PREF.cat : '';
  const nw = o => !!(P.fresh && P.fresh.has(o.key)), pkOf = o => (P.pk && P.pk.get(o.key)) || null;
  const keys = panelKeys(P).map(entry).filter(o => P.only ? o.key === P.only : (!cat || o.cat === cat) && (!q || o.n.some(n => fold(n).includes(q))))
    .sort((a, b) => !!pkOf(b) - !!pkOf(a) || nw(b) - nw(a) || a.ord - b.ord);   // proto (P.KIT) puis nouvelles techs en tête
  const where = P.where ? byPile() : null;
  el.innerHTML = keys.length ? keys.map(o => {
    const v = P.items.get(o.key) || 0, goal = P.goals ? P.goals.get(o.key) || 0 : 0;
    const r = goal ? v / goal : 0, gc = goal ? (r >= 1 ? 'g-ok' : r >= 0.5 ? 'g-mid' : 'g-low') : '';
    const unit = o.crate ? te(v === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(v) }) + (o.q ? ' · ' + esc(units(v * o.q)) : '') : nf(v);
    const crit = P.crit.has(o.key), tip = unit + (goal ? ' · ' + te('sk.goalOf', { n: nf(goal) }) : '') + (crit ? ' · ' + te('sk.crit') : '');
    const w = where && where.get(o.key), fr = P.fresh && P.fresh.get(o.key), px = pkOf(o);
    const det = w ? w.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => `${p.townName} ${p.name} : ${nf(n)}`).join(' · ') : '';
    const nt = px ? t('ar.pkTip', { t: tierLabel(px) }) : fr ? t('ar.newTip', { t: tierLabel(fr), ago: ago(fr.at) }) : '';
    // fond : rouge vif sous 5 % d'un objectif, violet (P.KIT), orange (nouvelle tech), rouge sombre à 0 sans objectif
    const bg = crit ? ' crit' : px ? ' tpk' : fr ? ' tnew' : v ? '' : ' nil';
    return `<button type="button" class="sk-s ${gc}${bg}" data-k="${esc(o.key)}" data-tip="${esc(nm(o) + (det ? ' — ' + det : '') + (nt ? '\n' + nt : ''))}" data-tv="${esc(tip)}" aria-label="${esc((px ? PK + ' · ' : '') + nm(o) + ', ' + tip + (nt ? ', ' + nt : ''))}">
      ${icon(o)}${o.crate && big(o) && !px ? `<i class="sk-cr">${SV.crate}</i>` : ''}${fr && !px ? `<i class="tk-nb">T${esc(fr.tier)}</i>` : ''}<b>${v ? nf(v) : '0'}</b>${goal ? `<em class="sk-g"><i style="width:${Math.min(100, r * 100).toFixed(1)}%"></i></em>` : ''}${px ? pkPill() : ''}</button>`;
  }).join('') : `<p class="empty">${te(q ? 'sk.noMatch' : 'sk.emptyPile')}</p>`;
}
function byPile() {
  const m = new Map();
  for (const p of DATA.piles) for (const [k, v] of p.items) if (v > 0) { const a = m.get(k) || []; a.push([p, v]); m.set(k, a); }
  return m;
}
// catégorie choisie : boutons et grilles de tous les inventaires de la page
function catSync() {
  PANELS.forEach((P, id) => {
    const sec = $(`[data-panel="${CSS.escape(id)}"]`, ui.el); if (!sec) return;
    const cat = P.cats.includes(PREF.cat) ? PREF.cat : '';
    $$('[data-cat]', sec).forEach(b => { const on = b.dataset.cat === cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const n = $('.sk-catn', sec); if (n) n.textContent = cat ? catLabel(cat) : t('sk.cat.all');
    grid(id);
  });
}

/* ---------- autocomplétion de la recherche d'objet ---------- */
function sugCalc(id) {
  const P = PANELS.get(id), f = fold(P.q).trim();
  P.sug = f ? panelKeys(P).map(k => { const o = entry(k); return { o, s: rank(o, f), v: P.items.get(k) || 0 }; }).filter(x => x.s >= 0)
    .sort((a, b) => a.s - b.s || (b.v > 0) - (a.v > 0) || nm(a.o).length - nm(b.o).length || a.o.ord - b.o.ord).slice(0, 8) : [];
  P.act = -1;
}
function sugDraw(id) {
  const P = PANELS.get(id), box = ui && $('#sug-' + CSS.escape(id), ui.el), inp = ui && $(`[data-q="${CSS.escape(id)}"]`, ui.el);
  if (!P || !box || !inp) return;
  const n = P.sug.length;
  box.hidden = !n;
  inp.setAttribute('aria-expanded', String(!!n));
  box.innerHTML = P.sug.map((x, i) => `<div class="sk-so${i === P.act ? ' on' : ''}" role="option" id="so-${esc(id)}-${i}" aria-selected="${i === P.act}" data-so="${i}">${icon(x.o)}
    <span><b>${mark(nm(x.o), P.q)}</b><small>${catIcon(x.o.cat)}${esc(catLabel(x.o.cat))}${x.o.crate && big(x.o) ? ' · ' + te('sk.inCrate') : ''}</small></span><em>${nf(x.v)}</em></div>`).join('');
  if (P.act >= 0) { inp.setAttribute('aria-activedescendant', `so-${id}-${P.act}`); const o = $('.sk-so.on', box); if (o) o.scrollIntoView({ block: 'nearest' }); }
  else inp.removeAttribute('aria-activedescendant');
}
function sugPick(id, i) {
  const P = PANELS.get(id); if (!P || !P.sug[i]) return;
  const o = P.sug[i].o, inp = $(`[data-q="${CSS.escape(id)}"]`, ui.el);
  P.q = nm(o); P.only = o.key; P.sug = []; P.act = -1;
  if (inp) inp.value = P.q;
  sugDraw(id);
  if (PREF.cat && o.cat !== PREF.cat) { PREF.cat = ''; savePref(); catSync(); } else grid(id);
}

/* ---------- objectifs ---------- */
// list : objectifs affichés ; here : portée proposée pour en ajouter un
function goalsBox(list, here, title, note, compact) {
  const rows = list.map(g => ({ g, o: entry(g.key), v: stockIn(g.scope, g.key) })).sort((a, b) => a.v / a.g.n - b.v / b.g.n || a.o.ord - b.o.ord);
  return `<section class="box sk-goals${compact ? ' compact' : ''}"><h3>${title}${DATA.admin ? `<button class="btn ghost sm" data-act="goal" data-s="${esc(here)}">${SV.plus}<span>${te('sk.goalAdd')}</span></button>` : ''}</h3>
    <p class="note">${note}</p>
    ${rows.length ? `<div class="sk-gl">${rows.map(x => {
      const r = x.v / x.g.n, cls = r >= 1 ? 'g-ok' : r >= 0.5 ? 'g-mid' : 'g-low', miss = Math.max(0, x.g.n - x.v);
      return `<div class="sk-gr ${cls}">${icon(x.o)}<span class="sk-gn"><b>${esc(nm(x.o))}</b><small>${scopeChip(x.g.scope)}</small></span>
        <span class="sk-gb"><i><b style="width:${Math.min(100, r * 100).toFixed(1)}%"></b></i><small>${te('sk.goalLine', { v: nf(x.v), n: nf(x.g.n) })}</small></span>
        <span class="sk-gm">${miss ? te('sk.missing', { n: nf(miss) }) : te('sk.reached')}</span>
        ${DATA.admin ? `<button class="icon-btn" data-act="goal" data-k="${esc(x.o.key)}" data-s="${esc(x.g.scope)}" aria-label="${te('sk.goalEdit')}" title="${te('sk.goalEdit')}">${SV.pencil}</button>` : ''}</div>`;
    }).join('')}</div>` : `<p class="empty">${te(DATA.admin ? (here ? 'sk.goalsNoneHereA' : 'sk.goalsNoneA') : 'sk.goalsNone')}</p>`}</section>`;
}

/* ---------- statistiques : objets suivis (objets mis en avant, page Admin), vue d'ensemble, todolists ---------- */
const tt = r => Number(r[1]) || Number(r[0]) || 0;   // heure de l'export du jeu, sinon de la saisie
function journal() {
  const key = DATA.piles.reduce((a, p) => Math.max(a, p.savedAt || 0), 0) + ':' + DATA.piles.length;
  if (JR && JR.key === key && Date.now() - JR.at < 5 * 6e4) return Promise.resolve(JR);
  if (!JP) JP = call('stockHistory', { limit: 5000 }).then(d => { JR = { key, at: Date.now(), rows: (d.rows || []).slice().sort((a, b) => tt(a) - tt(b)) }; JP = null; return JR; })
    .catch(e => { JP = null; throw e; });
  return JP;
}
const onStats = () => !!ui && ui.route.view === 'stats';
function statsData() {
  const before = JR;
  journal().then(j => { if (j !== before && onStats()) render(); })
    .catch(x => { if (onStats() && !JR) { $$('.sk-wait', ui.el).forEach(el => { el.textContent = errText(x); }); } });
  focusLoad();
  todoStats();
}
// objets suivis : liste des objets mis en avant, choisie par les admins sur la page Admin (la même que sous /stock sur Discord).
// Gardée dans le navigateur (affichage tout de suite) ; script pas encore à jour pour un membre : liste par défaut du script.
const focusDef = () => [
  { c: 'Cloth', n: ['Bmat', 'Bmat', '基础材料'], big: false },
  { c: 'LightArtilleryAmmo', n: ['120mm shells', 'Obus 120 mm', '120mm 炮弹'], big: false },
  { c: 'HeavyArtilleryAmmo', n: ['150mm shells', 'Obus 150 mm', '150mm 炮弹'], big: false },
  { c: 'SoldierSupplies', n: ['Soldier Supplies', 'Fournitures de Soldat', '士兵补给'], big: false },
  { c: DATA && DATA.war && DATA.war.faction === 'C' ? 'TruckC' : 'TruckW', n: ['Trucks', 'Camions', '卡车'], big: true },
  { c: 'FlatbedTruck', n: ['Flatbeds', 'Flatbeds', '平板卡车'], big: true }
];
// page Admin (chargement ou enregistrement de la liste) : statistiques mises à jour tout de suite
export function setFocus(d) {
  if (!d || !Array.isArray(d.list)) return;
  const same = FOC && JSON.stringify(FOC.list) === JSON.stringify(d.list);
  FOC = { list: d.list, def: !!d.def, at: Date.now() };
  snap.set('bf', FOC);
  if (!same && onStats()) render();
}
function focusLoad() {
  if (!FOC) { const o = snap.get('bf'); if (o && o.d && Array.isArray(o.d.list)) FOC = { ...o.d, at: 0 }; }
  if (FOCP || (FOC && Date.now() - FOC.at < 2 * 6e4)) return;
  FOCP = call('botFocus').then(d => { FOCP = null; setFocus(d); })
    .catch(() => { FOCP = null; if (!FOC) { FOC = { list: focusDef(), def: true, at: Date.now() }; if (onStats()) render(); } });
}
// objets suivis prêts à afficher : clés du stockpile (caisse ; véhicules et structures : en caisse et hors caisse), icône, nom
function focusItems() {
  const src = FOC && FOC.list.length ? FOC.list : focusDef();
  return src.map(f => {
    const keys = [f.c + ':c', f.c].filter(k => { const o = CAT.byKey.get(k); return o && !o.unknown; });
    if (!keys.length) return null;
    const o = CAT.byKey.get(keys[0]);
    return { c: f.c, keys: f.big ? keys : keys.slice(0, 1), o, big: !!f.big, name: (Array.isArray(f.n) && (f.n[li()] || f.n[0])) || nm(o) };
  }).filter(Boolean);
}
// validations des todolists de la guerre (terminées comprises) : [date, pseudo, type, objet, caisses], par js/todo.js
function todoStats() {
  if (!ctx.todoStats || TSP || (TS && Date.now() - TS.at < 2 * 6e4)) return;
  TSP = ctx.todoStats().then(rows => { TS = { at: Date.now(), rows }; TSP = null; if (onStats()) render(); })
    .catch(x => {
      TSP = null;
      // script Google pas encore à jour : action inconnue (admins) ou refusée (membres, l'ancien script réserve le reste aux admins)
      const old = ['unknown_action', 'forbidden'].includes((x && (x.code || x.message)) || '');
      if (!TS || TS.err) { TS = { at: Date.now(), rows: null, err: old ? t('sk.sTdOld') : errText(x) }; if (onStats()) render(); }
    });
}
// stock d'un ou plusieurs objets (keys : liste de clés, ou fonction clé -> vrai/faux) rejoué saisie par saisie :
// points { t, v, d, r, a, b } (a, b : le stockpile avant et après la saisie), valeur de chaque stockpile au début de la période
function series(keys, from) {
  const has = typeof keys === 'function' ? keys : (K => k => K.has(k))(new Set([].concat(keys)));
  const rows = JR ? JR.rows : [], by = new Map(), live = new Map(DATA.piles.map(p => [p.id, p]));
  const pick = p => { const m = new Map(); if (p) for (const [k, n] of p.items) if (n && has(k)) m.set(k, n); return m; };
  const tot = m => { let n = 0; for (const x of m.values()) n += x; return n; };
  for (const r of rows) { if (!by.has(r[2])) by.set(r[2], []); by.get(r[2]).push(r); }
  // valeur de départ : 0 si le stockpile est créé dans le journal, sinon celle d'avant le 1er changement de chaque objet (ou l'actuelle)
  const val = new Map();
  for (const p of DATA.piles) if (!by.has(p.id)) val.set(p.id, pick(p));
  for (const [id, list] of by) {
    const fresh0 = list[0][5] === 'creation', m = fresh0 ? new Map() : pick(live.get(id));
    if (!fresh0) { const seen = new Set(); for (const r of list) for (const k in (r[8] || {})) if (has(k) && !seen.has(k)) { seen.add(k); m.set(k, Number(r[8][k][0]) || 0); } }
    val.set(id, m);
  }
  let v = 0;
  for (const m of val.values()) v += tot(m);
  const pts = [{ t: Math.min(rows.length ? tt(rows[0]) : from, from) - 1, v }];
  const snapAt = () => new Map([...val].map(([id, m]) => [id, tot(m)]));
  let at = null;
  for (const r of rows) {
    const ti = tt(r);
    if (!at && ti > from) at = snapAt();
    const id = r[2], m = val.get(id) || new Map(), old = tot(m);
    if (r[5] === 'suppression') m.clear();
    else for (const k in (r[8] || {})) if (has(k)) m.set(k, Number(r[8][k][1]) || 0);
    val.set(id, m);
    const nv = tot(m);
    if (nv === old) continue;
    v += nv - old;
    pts.push({ t: ti, v, d: nv - old, r, a: old, b: nv });
  }
  if (!at) at = snapAt();
  let total = 0;
  for (const p of DATA.piles) total += tot(pick(p));
  if (total !== v) pts.push({ t: now() - 1000, v: total, d: total - v });   // journal incomplet : écart rattrapé à la fin
  return { pts, at, total };
}
const valueAt = (pts, t0) => { let v = pts[0].v; for (const p of pts) { if (p.t > t0) break; v = p.v; } return v; };
const clip = (pts, from, to) => [{ t: from, v: valueAt(pts, from) }, ...pts.filter(p => p.t > from && p.t < to), { t: to, v: valueAt(pts, to) }];
function niceStep(max) { const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p); }
const compact = v => new Intl.NumberFormat(locale(), v >= 10000 ? { notation: 'compact', maximumFractionDigits: 1 } : {}).format(v);
export function timeTicks(from, to) {
  const span = to - from, out = [];
  if (span <= 2 * 864e5) {
    const h = span <= 864e5 ? 4 : 6, f = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }), d = new Date(from);
    d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
    while (d.getHours() % h) d.setHours(d.getHours() + 1);
    for (; d.getTime() <= to; d.setHours(d.getHours() + h)) out.push([d.getTime(), f.format(d)]);
  } else {
    const days = span / 864e5, every = days <= 10 ? 1 : days <= 21 ? 3 : days <= 45 ? 5 : 10, f = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }), d = new Date(from);
    d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
    for (let i = 0; d.getTime() <= to; d.setDate(d.getDate() + 1), i++) if (i % every === 0) out.push([d.getTime(), f.format(d)]);
  }
  return out.filter(([x]) => (x - from) / span > 0.04 && (x - from) / span < 0.96);
}
// courbe en escalier : le stock reste le même jusqu'à la saisie suivante ; tracé SVG étiré, textes en HTML
function chartHTML(id, pts, from, to, o, label) {
  const max0 = Math.max(1, ...pts.map(p => p.v)), step = niceStep(max0), max = Math.ceil(max0 / step) * step;
  const W = 1000, H = 300, X = x => (x - from) / (to - from || 1) * W, Y = v => H - v / max * H;
  let d = `M0 ${Y(pts[0].v).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += `H${X(pts[i].t).toFixed(1)}V${Y(pts[i].v).toFixed(1)}`;
  d += `H${W}`;
  const ticks = []; for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v);
  const last = pts[pts.length - 1];
  CHARTS.set(id, { pts, from, to, max, o });
  return `<div class="skc" id="${id}" tabindex="0" role="img" aria-label="${esc(label)}">
    <div class="skc-y" aria-hidden="true">${ticks.map(v => `<span style="bottom:${(v / max * 100).toFixed(2)}%">${esc(compact(v))}</span>`).join('')}</div>
    <div class="skc-p"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="skc-g" d="${ticks.map(v => `M0 ${Y(v).toFixed(1)}H${W}`).join('')}"/><path class="skc-a" d="${d}V${H}H0Z"/><path class="skc-l" d="${d}"/></svg>
      <i class="skc-x" hidden></i><i class="skc-d" hidden></i></div>
    <div class="skc-e" aria-hidden="true"><b style="bottom:${(last.v / max * 100).toFixed(2)}%">${esc(nf(last.v))}</b></div>
    <div class="skc-t" aria-hidden="true">${timeTicks(from, to).map(([x, l]) => `<span style="left:${(X(x) / W * 100).toFixed(2)}%">${esc(l)}</span>`).join('')}</div></div>`;
}
function spark(pts, from, to) {
  if (pts.length < 2) return '<span class="sk-sp"></span>';
  const vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
  const X = x => (x - from) / (to - from || 1) * 100, Y = v => hi === lo ? 15 : 27 - (v - lo) / (hi - lo) * 24;
  let d = `M0 ${Y(pts[0].v).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += `H${X(pts[i].t).toFixed(1)}V${Y(pts[i].v).toFixed(1)}`;
  return `<span class="sk-sp" aria-hidden="true"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${d}H100"/></svg><i style="top:${(Y(pts[pts.length - 1].v) / 30 * 100).toFixed(1)}%"></i></span>`;
}
function tip(x, y, b, s) {
  const el = document.getElementById('vtip'); if (!el) return;
  const B = document.createElement('b'), S = document.createElement('span');
  B.textContent = b; S.textContent = s;
  el.replaceChildren(B, S); el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; el.style.top = Math.max(8, y - r.height - 12) + 'px';
}
const untip = () => { const el = document.getElementById('vtip'); if (el) el.hidden = true; };
// stockpile d'une ligne du journal : nom actuel (ville, nom) s'il existe encore, sinon le libellé enregistré
const rowLabel = r => { const p = DATA.piles.find(x => x.id === r[2]); return p ? `${p.townName} · ${p.name}` : String(r[3] || ''); };
const ptText = p => fdate(p.t) + (p.r ? ` · ${rowLabel(p.r)} · ${p.r[4]} (${sign(p.d)})` : '');
// réticule : suit la souris ou les flèches du clavier, s'arrête sur la saisie la plus proche
function bindCharts(root) {
  $$('.skc', root).forEach(el => {
    const C = CHARTS.get(el.id); if (!C) return;
    const plot = $('.skc-p', el), vx = $('.skc-x', el), dot = $('.skc-d', el);
    const show = (i, cx, cy) => {
      const p = C.pts[i], x = (p.t - C.from) / (C.to - C.from || 1) * 100, y = p.v / C.max * 100, r = plot.getBoundingClientRect();
      C.i = i; vx.hidden = dot.hidden = false;
      vx.style.left = dot.style.left = x + '%'; dot.style.bottom = y + '%';
      tip(cx ?? r.left + r.width * x / 100, cy ?? r.bottom - r.height * y / 100, qty(C.o, p.v), ptText(p));
    };
    const hide = () => { vx.hidden = dot.hidden = true; untip(); };
    plot.addEventListener('pointermove', e => {
      const r = plot.getBoundingClientRect(), x = C.from + (e.clientX - r.left) / r.width * (C.to - C.from);
      let i = 0, best = Infinity;
      C.pts.forEach((p, j) => { const d = Math.abs(p.t - x); if (d < best) { best = d; i = j; } });
      show(i, e.clientX, e.clientY);
    });
    plot.addEventListener('pointerleave', hide);
    el.addEventListener('focus', () => show(C.i ?? C.pts.length - 1));
    el.addEventListener('blur', hide);
    el.addEventListener('keydown', e => {
      const n = C.pts.length, k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (k) { e.preventDefault(); show(Math.max(0, Math.min(n - 1, (C.i ?? n - 1) + k))); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); show(e.key === 'Home' ? 0 : n - 1); }
    });
  });
}
function pageStats() {
  const T = now(), per = PERIODS[PREF.per] === undefined ? '7d' : PREF.per, rows = JR ? JR.rows : null;
  const from = per === 'war' ? Math.min(T - 36e5, DATA.war.start || (rows && rows.length ? tt(rows[0]) : T - 7 * 864e5)) : T - PERIODS[per];
  const wait = `<p class="empty sk-wait">…</p>`, F = focusItems();
  const code = String(PREF.mat || '').replace(/:c$/, ''), f = F.find(x => x.c === code) || F[0];
  const sumOf = keys => DATA.piles.reduce((a, p) => a + keys.reduce((b, k) => b + (p.items.get(k) || 0), 0), 0);
  const S = rows && f ? series(f.keys, from) : null;
  // objets suivis : une tuile par objet (nombre, variation et petite courbe sur la période)
  const tiles = F.map(x => {
    const cur = sumOf(x.keys), inCr = x.big ? sumOf(x.keys.filter(k => k.endsWith(':c'))) : 0;
    let delta = '', sp = '<span class="sk-sp"></span>';
    if (rows) {
      const pts = clip((x === f ? S : series(x.keys, from)).pts, from, T), dv = cur - pts[0].v;
      delta = `<span class="sk-mdv ${dv > 0 ? 'up' : dv < 0 ? 'dn' : ''}">${dv > 0 ? '▲' : dv < 0 ? '▼' : '='} ${esc(sign(dv))}</span>`;
      sp = spark(pts, from, T);
    }
    const sub = x.big ? (inCr ? te('sk.inCrateN', { n: nf(inCr) }) : '') : x.o.q ? te('sk.units', { n: nf(cur * x.o.q) }) : '';
    return `<button type="button" class="sk-mt${x === f ? ' on' : ''}" data-mat="${esc(x.c)}" aria-pressed="${x === f}">
      <span class="sk-mth">${icon(x.o)}<span><b>${esc(x.name)}</b><small>${esc(catLabel(x.o.cat))}</small></span></span>
      <span class="sk-mv"><b>${nf(cur)}</b><small>${te(x.big ? 'sk.unitsU' : 'sk.cratesU')}</small></span>${sp}
      <span class="sk-mu">${sub}</span>
      <span class="sk-mf">${delta}<small>${te('sk.p.' + per)}</small></span></button>`;
  }).join('');
  const cols = F.length <= 4 ? Math.max(1, F.length) : F.length <= 6 ? 3 : F.length <= 8 ? 4 : 5;
  const perBar = `<div class="sk-fbar" role="group" aria-label="${te('sk.period')}"><span>${te('sk.period')}</span>${Object.keys(PERIODS).map(p => `<button type="button" data-per="${p}" class="${p === per ? 'on' : ''}" aria-pressed="${p === per}">${te('sk.p.' + p)}</button>`).join('')}</div>`;
  const head = `<div class="sk-fh"><h3>${te('sk.sFocus')}</h3><p class="note">${te('sk.sFocusT')}</p>${DATA.admin ? `<a class="btn ghost sm" href="#/admin/foxhole?bf=1">${SV.pencil}<span>${te('sk.sFocusEdit')}</span></a>` : ''}</div>`;
  if (!f) return `${ctx.demoBar()}<p class="note sk-intro">${te('sk.sT')}</p>${head}<p class="empty">${te('sk.sFocusNone')}</p>`;
  const o = f.big && f.keys.length > 1 ? entry(f.keys[1]) : f.o, name = f.name;
  let evo = wait, where = '', pilesT = wait, act = wait, who = wait, moves = wait, tot = wait, ud = wait;
  // où est l'objet maintenant : barres par ville
  const tw = new Map();
  for (const p of DATA.piles) { const v = f.keys.reduce((a, k) => a + (p.items.get(k) || 0), 0); if (!v) continue; const id = p.hs + '/' + p.ts, x = tw.get(id) || { name: p.townName, hex: p.hexName, v: 0 }; x.v += v; tw.set(id, x); }
  const L = [...tw.values()].sort((a, b) => b.v - a.v), tsum = L.reduce((a, x) => a + x.v, 0) || 1;
  where = L.length ? `<div class="bars">${L.slice(0, 12).map(x => `<div class="bar" tabindex="0" data-tv="${esc(qty(o, x.v))}" data-tip="${esc(`${x.name} · ${x.hex} · ${Math.round(x.v / tsum * 100)} %`)}"><span class="bl">${esc(x.name)}<small>${esc(x.hex)}</small></span><span class="bt"><i style="width:${(x.v / L[0].v * 100).toFixed(1)}%"></i></span><b>${nf(x.v)}</b></div>`).join('')}</div>` : `<p class="empty">${te('sk.nowhere')}</p>`;
  if (rows) {
    const pts = clip(S.pts, from, T), ev = S.pts.filter(p => p.r && p.t > from && p.t <= T);
    evo = chartHTML('skc-evo', pts, from, T, o, t('sk.sEvo', { m: name }) + ' : ' + qty(o, S.total)) + (ev.length ? `<details class="sk-tv"><summary>${te('sk.sTable')}</summary><div class="tblw"><table class="tbl"><thead><tr><th>${te('sk.sWhen')}</th><th>${te('sk.xPile')}</th><th>${te('sk.xBy')}</th><th>${te('sk.sDeltaCol')}</th><th>${te('sk.xCrates')}</th></tr></thead><tbody>
      ${ev.slice(-150).reverse().map(p => `<tr><td>${esc(fdate(p.t))}</td><td>${esc(rowLabel(p.r))}</td><td>${esc(p.r[4])}</td><td>${esc(sign(p.d))}</td><td>${nf(p.v)}</td></tr>`).join('')}</tbody></table></div></details>` : `<p class="note sk-flat">${te('sk.sFlat')}</p>`);
    // par stockpile : stock actuel et variation sur la période
    const pv = p => f.keys.reduce((a, k) => a + (p.items.get(k) || 0), 0);
    const pr = DATA.piles.map(p => ({ p, v: pv(p), d: pv(p) - (S.at.has(p.id) ? S.at.get(p.id) : 0) })).filter(x => x.v || x.d).sort((a, b) => b.v - a.v || b.d - a.d);
    pilesT = pr.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>${te('sk.xPile')}</th><th>${te('sk.xHex')}</th><th>${te(f.big ? 'sk.xUnits' : 'sk.xCrates')}</th><th>${te('sk.sDeltaCol')}</th><th>${te('sk.cLast')}</th></tr></thead><tbody>
      ${pr.map(x => `<tr><td><a class="sk-pl2" href="#/stock/${esc(x.p.hs)}/${esc(x.p.ts)}">${roleIcon(x.p.role)}<span>${esc(x.p.townName)} · ${esc(x.p.name)}</span></a></td><td>${esc(x.p.hexName)}</td><td>${nf(x.v)}</td>
        <td><span class="sk-mdv ${x.d > 0 ? 'up' : x.d < 0 ? 'dn' : ''}">${esc(sign(x.d))}</span></td><td><span class="sk-fr ${FCLS[fresh(x.p)]}" data-fr="${esc(x.p.id)}"><i></i><span data-ago="${x.p.at}">${esc(ago(x.p.at))}</span></span></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${te('sk.nowhere')}</p>`;
    // derniers mouvements de l'objet
    moves = ev.length ? `<ol class="sk-mvl">${ev.slice(-12).reverse().map(p => { const ch = p.r[8] && f.keys.some(k => p.r[8][k]);
      return `<li><span class="sk-mvd ${p.d > 0 ? 'up' : 'dn'}">${p.d > 0 ? '▲' : '▼'} ${esc(sign(p.d))}</span><span><b>${esc(rowLabel(p.r))}</b><small>${esc(p.r[4])} · ${esc(fdate(p.t))}</small></span><span class="sk-mva">${ch ? `${nf(p.a)} → ${nf(p.b)}` : te('sk.act.' + p.r[5])}</span></li>`; }).join('')}</ol>` : `<p class="empty">${te('sk.sNoData')}</p>`;
    // saisies sur la période : par heure (24 h) ou par jour
    const saves = rows.filter(r => (r[5] === 'creation' || r[5] === 'saisie') && Number(r[0]) > from);
    const hourly = per === '24h', B = hourly ? 24 : Math.min(60, Math.max(1, Math.ceil((T - from) / 864e5))), d0 = new Date(T);
    if (hourly) d0.setMinutes(0, 0, 0); else d0.setHours(0, 0, 0, 0);
    const size = hourly ? 36e5 : 864e5, start = d0.getTime() - (B - 1) * size, cnt = Array(B).fill(0);
    saves.forEach(r => { const i = Math.floor((Number(r[0]) - start) / size); if (i >= 0 && i < B) cnt[i]++; });
    const mx = Math.max(1, ...cnt), imax = cnt.indexOf(Math.max(...cnt));
    const fl = new Intl.DateTimeFormat(locale(), hourly ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' });
    const fs = new Intl.DateTimeFormat(locale(), hourly ? { hour: '2-digit' } : { day: 'numeric' }), ev2 = B > 14 ? Math.ceil(B / 10) : 1;
    act = saves.length ? `<div class="colchart">${cnt.map((n, i) => `<div tabindex="0" data-tip="${esc(fl.format(start + i * size))}" data-tv="${te('sk.saves', { n: nf(n) })}">${(i === imax || i === B - 1) && n ? `<b>${nf(n)}</b>` : ''}<i class="${n ? '' : 'zero'}" style="height:${n ? Math.max(3, n / mx * 100).toFixed(1) : 1}%"></i></div>`).join('')}</div>
      <div class="colx">${cnt.map((_, i) => `<span>${(B - 1 - i) % (hourly ? 4 : ev2) ? '' : esc(fs.format(start + i * size))}</span>`).join('')}</div>` : `<p class="empty">${te('sk.sNoData')}</p>`;
    // qui met à jour
    const W = new Map();
    saves.forEach(r => { const w = W.get(r[4]) || { n: 0, piles: new Set(), last: 0 }; w.n++; w.piles.add(r[2]); w.last = Math.max(w.last, Number(r[0])); W.set(r[4], w); });
    who = W.size ? `<table class="stbl"><thead><tr><th>${te('sk.cWho')}</th><th>${te('sk.cSaves')}</th><th>${te('sk.piles')}</th><th>${te('sk.cLast')}</th></tr></thead><tbody>
      ${[...W].sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([n, w]) => `<tr><td>${esc(n)}</td><td>${nf(w.n)}</td><td>${nf(w.piles.size)}</td><td>${esc(ago(w.last))}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${te('sk.sNoData')}</p>`;
    tot = totalHTML(from, T, per);
    ud = udHTML(from, T);
  }
  return `${ctx.demoBar()}<p class="note sk-intro">${te('sk.sT')}</p>${head}
    <div class="sk-mats${cols > 4 ? ' many' : ''}" role="group" aria-label="${te('sk.sFocus')}" style="--cols:${cols}">${tiles}</div>${perBar}
    <div class="stats sk-stats">
      <section class="box span8"><h3>${te('sk.sEvo', { m: name })}</h3><p class="note">${te('sk.sEvoT', { m: name })}</p>${evo}</section>
      <section class="box span4"><h3>${te('sk.sWhere', { m: name })}</h3><p class="note">${te('sk.sWhereT')}</p>${where}</section>
      <section class="box"><h3>${te('sk.sPiles')}</h3><p class="note">${te('sk.sPilesT')}</p>${pilesT}</section>
      <section class="box"><h3>${te('sk.sMoves', { m: name })}</h3><p class="note">${te('sk.sMovesT', { m: name })}</p>${moves}</section>
      <h3 class="sk-sh">${te('sk.sAll')}</h3>
      <section class="box span7"><h3>${te('sk.sTot')}</h3><p class="note">${te('sk.sTotT')}</p>${tot}</section>
      <section class="box span5"><h3>${te('sk.sGoals')}</h3><p class="note">${te('sk.sGoalsT')}</p>${goalsStatHTML()}</section>
      <section class="box"><h3>${te('sk.sUD')}</h3><p class="note">${te('sk.sUDT')}</p>${ud}</section>
      <section class="box span7"><h3>${te('sk.sAct')}</h3><p class="note">${te('sk.sActT')}</p>${act}</section>
      <section class="box span5"><h3>${te('sk.sWho')}</h3><p class="note">${te('sk.sWhoT')}</p>${who}</section>
      <section class="box"><h3>${te('sk.sTd')}</h3><p class="note">${te('sk.sTdT')}</p>${todoHTML(from)}</section>
    </div>`;
}
// stock total : caisses de tous les objets (comme les chiffres clés), courbe sur la période et répartition par type d'hexagone
function totalHTML(from, T, per) {
  const S = series(k => entry(k).crate, from), pts = clip(S.pts, from, T), dv = S.total - pts[0].v;
  const R = new Map();
  for (const p of DATA.piles) { const r = roleOk(p.role) ? p.role : ''; R.set(r, (R.get(r) || 0) + crates(p.items)); }
  const rs = [...ROLES, ''].filter(r => R.get(r)), mx = Math.max(1, ...rs.map(r => R.get(r))), all = rs.reduce((a, r) => a + R.get(r), 0) || 1;
  return `<div class="sk-big"><b>${nf(S.total)}</b><span>${te('sk.cratesU')}</span><span class="sk-mdv ${dv > 0 ? 'up' : dv < 0 ? 'dn' : ''}">${dv > 0 ? '▲' : dv < 0 ? '▼' : '='} ${esc(sign(dv))}</span><small>${te('sk.p.' + per)}</small></div>
    ${chartHTML('skc-tot', pts, from, T, { crate: true }, t('sk.sTot') + ' : ' + t('sk.crates', { n: nf(S.total) }))}
    <h4 class="sk-h4">${te('sk.sRoles')}</h4>
    ${rs.length ? `<div class="bars">${rs.map(r => `<div class="bar" tabindex="0" data-tv="${te('sk.crates', { n: nf(R.get(r)) })}" data-tip="${esc(t('sk.role.' + r) + ' · ' + Math.round(R.get(r) / all * 100) + ' %')}"><span class="bl sk-blr">${r ? roleIcon(r) : `<i class="sk-rl r-none" aria-hidden="true">${SV.hex}</i>`}<span>${te('sk.role.' + r)}<small>${Math.round(R.get(r) / all * 100)} %</small></span></span><span class="bt"><i style="width:${(R.get(r) / mx * 100).toFixed(1)}%"></i></span><b>${nf(R.get(r))}</b></div>`).join('')}</div>` : `<p class="empty">${te('sk.empty')}</p>`}`;
}
// objectifs : stock enregistré face aux objectifs des admins, maintenant (même calcul que /stock : les gros objectifs pèsent plus)
function goalsStatHTML() {
  if (!DATA.goals.length) return `<p class="empty">${te('sk.goalsNone')}</p>`;
  const G = DATA.goals.map(g => { const have = stockIn(g.scope, g.key); return { g, o: entry(g.key), have, r: Math.min(1, have / g.n) }; });
  const pc = list => { const w = list.reduce((a, x) => a + x.g.n, 0); return w ? list.reduce((a, x) => a + Math.min(x.have, x.g.n), 0) / w : 1; };
  const okN = G.filter(x => x.have >= x.g.n).length, cls = r => r >= 1 ? 'g-ok' : r >= 0.5 ? 'g-mid' : 'g-low';
  const by = ['G', 'H', 'V'].map(k => [k, G.filter(x => sc(x.g.scope).t === k)]).filter(([, l]) => l.length);
  const late = G.filter(x => x.have < x.g.n).sort((a, b) => a.r - b.r || (b.g.n - b.have) - (a.g.n - a.have)).slice(0, 5);
  return `<div class="sk-big"><b>${Math.floor(pc(G) * 100)} %</b><span>${te('sk.sGoalsOk', { a: nf(okN), n: nf(G.length) })}</span></div>
    <div class="bars">${by.map(([k, l]) => `<div class="bar"><span class="bl">${te('sk.sGoalsBy.' + k)}<small>${te(l.length === 1 ? 'sk.sGoalsN1' : 'sk.sGoalsN', { n: nf(l.length) })}</small></span><span class="bt"><i style="width:${(pc(l) * 100).toFixed(1)}%"></i></span><b>${Math.floor(pc(l) * 100)} %</b></div>`).join('')}</div>
    <h4 class="sk-h4">${te('sk.sLate')}</h4>
    ${late.length ? `<div class="sk-gl sk-gl1">${late.map(x => `<div class="sk-gr ${cls(x.r)}">${icon(x.o)}<span class="sk-gn"><b>${esc(nm(x.o))}</b><small>${scopeChip(x.g.scope)}</small></span>
      <span class="sk-gb"><i><b style="width:${(x.r * 100).toFixed(1)}%"></b></i><small>${te('sk.goalLine', { v: nf(x.have), n: nf(x.g.n) })}</small></span>
      <span class="sk-gm">${te('sk.missing', { n: nf(x.g.n - x.have) })}</span></div>`).join('')}</div>` : `<p class="empty">${te('sk.sGoalsAll')}</p>`}`;
}
// ce qui monte, ce qui descend : variation nette de chaque objet sur la période, tous stockpiles réunis
// (un déplacement entre nos stockpiles s'annule ; un stockpile ajouté au site ne compte pas)
function udHTML(from, T) {
  const D = new Map();
  for (const r of JR.rows) {
    const ti = tt(r);
    if (ti <= from || ti > T || r[5] !== 'saisie') continue;
    for (const k in (r[8] || {})) { const [a, b] = r[8][k]; D.set(k, (D.get(k) || 0) + (Number(b) || 0) - (Number(a) || 0)); }
  }
  const all = [...D].filter(([, d]) => d).map(([k, d]) => ({ o: entry(k), d }));
  const up = all.filter(x => x.d > 0).sort((a, b) => b.d - a.d || a.o.ord - b.o.ord).slice(0, 6), dn = all.filter(x => x.d < 0).sort((a, b) => a.d - b.d || a.o.ord - b.o.ord).slice(0, 6);
  const nowOf = o => DATA.piles.reduce((a, p) => a + (p.items.get(o.key) || 0), 0);
  const row = x => `<li>${icon(x.o)}<span><b>${esc(nm(x.o))}</b><small>${te('sk.sNow', { n: qty(x.o, nowOf(x.o)) })}</small></span><span class="sk-mvd ${x.d > 0 ? 'up' : 'dn'}">${x.d > 0 ? '▲' : '▼'} ${esc(sign(x.d))}</span></li>`;
  const col = (k, list) => `<div><h4 class="sk-h4">${te(k)}</h4>${list.length ? `<ol class="sk-udl">${list.map(row).join('')}</ol>` : `<p class="empty">${te('sk.sNoData')}</p>`}</div>`;
  return all.length ? `<div class="sk-ud">${col('sk.sUp', up)}${col('sk.sDn', dn)}</div>` : `<p class="empty">${te('sk.sNoData')}</p>`;
}
// todolists : caisses validées sur la période par type, et qui contribue (terminées comprises)
function todoHTML(from) {
  if (!TS) return `<p class="empty sk-wait">…</p>`;
  if (!TS.rows) return `<p class="empty">${esc(TS.err || '')}</p>`;
  const R = TS.rows.filter(r => r[0] > from), K = ['craft', 'move', 'farm'], by = { craft: 0, move: 0, farm: 0 }, P = new Map();
  for (const [, who, type, , c] of R) {
    if (!K.includes(type)) continue;
    by[type] += c;
    const x = P.get(who) || { n: 0, craft: 0, move: 0, farm: 0 };
    x.n++; x[type] += c; P.set(who, x);
  }
  const tot = x => x.craft + x.move + x.farm, ic = { craft: SV.tdcraft, move: SV.tdmove, farm: SV.tdfarm };
  const kpis = `<div class="sk-tdk">${K.map(k => `<div class="t-${k}"><span class="htd-i">${ic[k]}</span><span><b>${nf(by[k])}</b><small>${te('td.type.' + k)} · ${te('sk.cratesU')}</small></span></div>`).join('')}</div>`;
  if (!P.size) return kpis + `<p class="empty">${te('sk.sTdNone')}</p>`;
  return kpis + `<table class="stbl"><thead><tr><th>${te('sk.sTdWho')}</th><th>${te('sk.sTdVal')}</th>${K.map(k => `<th>${te('td.type.' + k)}</th>`).join('')}</tr></thead><tbody>
    ${[...P].sort((a, b) => tot(b[1]) - tot(a[1]) || b[1].n - a[1].n).slice(0, 10).map(([n, x]) => `<tr><td>${esc(n)}</td><td>${nf(x.n)}</td>${K.map(k => `<td>${x[k] ? nf(x[k]) : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/* ---------- historique d'un stockpile ---------- */
function history(p) {
  const el = () => ui && $('#hist-' + CSS.escape(p.id), ui.el);
  const c = HIST.get(p.id);
  if (c && c.at === p.savedAt) { if (el()) el().innerHTML = histHTML(c.rows); return; }
  call('stockHistory', { id: p.id, limit: 12 }).then(d => { HIST.set(p.id, { at: p.savedAt, rows: d.rows }); if (el()) { el().innerHTML = histHTML(d.rows); aim(); } })
    .catch(x => { if (el()) el().innerHTML = `<p class="empty">${esc(errText(x))}</p>`; });
}
function histHTML(rows) {
  if (!rows.length) return `<p class="empty">${te('sk.noHistory')}</p>`;
  return `<ol class="sk-hl">${rows.map(r => {
    const ch = Object.entries(r[8] || {}).map(([k, [a, b]]) => ({ o: entry(k), d: b - a })).filter(x => x.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const up = ch.filter(x => x.d > 0).length, down = ch.length - up;
    return `<li><div class="sk-hh"><b>${esc(r[4])}</b><span>${esc(t('sk.act.' + r[5]) || r[5])}</span><span class="mute">${esc(fdate(r[1] || r[0]))}</span>
      <span class="sk-hd">${up ? `<em class="up">+${nf(up)}</em>` : ''}${down ? `<em class="dn">−${nf(down)}</em>` : ''}</span></div>
      ${ch.length ? `<div class="sk-hc">${ch.slice(0, 8).map(x => `<span class="${x.d > 0 ? 'up' : 'dn'}" title="${esc(nm(x.o))}">${icon(x.o)}${x.d > 0 ? '+' : '−'}${nf(Math.abs(x.d))}</span>`).join('')}${ch.length > 8 ? `<small>${te('sk.more', { n: nf(ch.length - 8) })}</small>` : ''}</div>` : `<p class="note">${te(r[5] === 'creation' ? 'sk.created' : 'sk.noChange')}</p>`}</li>`;
  }).join('')}</ol>`;
}

/* ---------- interactions ---------- */
function onInput(e) {
  if (!ui) return;
  const q = e.target.closest('[data-q]');
  if (q) { const id = q.dataset.q, P = PANELS.get(id); if (P) { P.q = q.value; P.only = ''; grid(id); sugCalc(id); sugDraw(id); } return; }
  if (e.target.matches('[data-empty]')) {
    const id = e.target.closest('[data-panel]').dataset.panel;
    PREF.empty = e.target.checked; savePref(); render();
    const c = $(`[data-panel="${CSS.escape(id)}"] [data-empty]`, ui.el); if (c) c.focus({ preventScroll: true });
  }
}
function onKey(e) {
  if (!ui) return;
  const q = e.target.closest('[data-q]'); if (!q) return;
  const id = q.dataset.q, P = PANELS.get(id); if (!P) return;
  const n = P.sug.length;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); P.act = e.key === 'ArrowDown' ? (P.act + 1) % n : (P.act <= 0 ? n - 1 : P.act - 1); sugDraw(id); }
  else if (e.key === 'Enter' && n) { e.preventDefault(); sugPick(id, P.act >= 0 ? P.act : 0); }
  else if (e.key === 'Escape' && n) { e.preventDefault(); P.sug = []; sugDraw(id); }
}
function onDown(e) {
  if (!ui) return;
  const so = e.target.closest('[data-so]');
  if (so) { e.preventDefault(); sugPick(so.closest('.sk-sug').id.slice(4), +so.dataset.so); }
}
function onOut(e) {
  if (!ui) return;
  const q = e.target.closest && e.target.closest('[data-q]');
  if (q) { const P = PANELS.get(q.dataset.q); if (P && P.sug.length) { P.sug = []; sugDraw(q.dataset.q); } }
}
function onClick(e) {
  if (!ui) return;
  const c = e.target.closest('[data-cat]');
  if (c) { PREF.cat = c.dataset.cat; savePref(); PANELS.forEach(P => { P.only = ''; }); catSync(); return; }
  const m = e.target.closest('[data-mat]');
  if (m) { PREF.mat = m.dataset.mat; savePref(); render(); return; }
  const pe = e.target.closest('[data-per]');
  if (pe) { PREF.per = pe.dataset.per; savePref(); render(); return; }
  const f = e.target.closest('.sk-find');
  if (f && !e.target.closest('input,.sk-sug')) { $('input', f).focus(); return; }
  const a = e.target.closest('[data-act]');
  if (a) {
    const act = a.dataset.act;
    if (act === 'add') openAdd();
    else if (act === 'export') exportXlsx(a);
    else if (act === 'goal') goalDialog(a.dataset.k || '', a.dataset.s ?? routeScope());
    else if (act === 'edit') editDialog(a.dataset.id);
    else if (act === 'refresh') doRefresh(a.dataset.id, false, a);
    else if (act === 'unrefresh') doRefresh(a.dataset.id, true, a);
    else if (act === 'refreshhex') refreshHex(a.dataset.s);
    else if (act === 'unrefreshhex') undoHex(a.dataset.s);
    else if (act === 'hextoggle') toggleHex(a.dataset.s);
    else if (act === 'hexrole') { if (!a.classList.contains('on')) setHexRole(a.dataset.h, a.dataset.r, a); }
    else if (act === 'del') removePile(a.dataset.id);
    else if (act === 'copy') copy(a.dataset.v);
    return;
  }
  const s = e.target.closest('[data-k]');
  if (s && s.classList.contains('sk-s')) itemDialog(s.dataset.k);
}
function copy(v) {
  const done = () => ctx.toast(t('sk.copied', { v }));
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, () => ctx.toast(v));
  else ctx.toast(v);
}

// fenêtre simple ; retourne { w, close }
function modal(html, cls = '') {
  untip();
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox sk-m ${cls}" role="dialog" aria-modal="true"><div class="in">${html}</div></div>`;
  document.body.appendChild(w);
  const close = () => { w.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-close]')) close(); });
  return { w, close };
}
// extra : boutons placés juste avant la croix (ex. « i » du flatbed et du train)
const mhead = (title, extra = '') => {
  const x = `<button class="icon-btn" data-close aria-label="${te('sk.close')}">${SV.close}</button>`;
  return `<div class="sk-mh"><h3>${title}</h3>${extra ? `<div class="sk-mhb">${extra}${x}</div>` : x}</div>`;
};

// où se trouve un objet (trié par nombre ou par type de stockpile), et ses objectifs
function itemDialog(key) {
  const o = entry(key), where = byPile().get(key) || [], total = where.reduce((s, x) => s + x[1], 0), gl = DATA.goals.filter(g => g.key === key);
  const per = o.crate ? o.q : 0;   // unités par caisse
  const m = modal(`${mhead(esc(nm(o)))}
    <div class="sk-it">${icon(o, 'big')}<div><p>${esc(catLabel(o.cat))}${per ? ' · ' + te('sk.perCrate', { n: nf(per) }) : ''}</p>
      <b class="sk-tot">${o.crate ? esc(qty(o, total)) : nf(total)}</b>${per ? `<span class="sk-un">${te(total * per === 1 ? 'sk.unitsTot1' : 'sk.unitsTot', { n: nf(total * per) })}</span>` : ''}</div></div>
    ${gl.length ? `<div class="sk-ig">${gl.map(g => `<p>${scopeChip(g.scope)}<span>${te('sk.goalLine', { v: nf(stockIn(g.scope, key)), n: nf(g.n) })}</span></p>`).join('')}</div>` : ''}
    ${where.length > 1 ? `<div class="sk-sort" role="group" aria-label="${te('sk.sortBy')}"><span>${SV.sort}${te('sk.sortBy')}</span><div class="co-seg">${['n', 'role'].map(k => `<button type="button" data-sort="${k}">${te('sk.sort.' + k)}</button>`).join('')}</div></div>` : ''}
    ${where.length ? '<ul class="sk-wl"></ul>' : `<p class="empty">${te('sk.nowhere')}</p>`}
    ${DATA.admin ? `<div class="macts"><button class="btn ghost" data-act2="goal">${SV.target}<span>${te('sk.goalSet')}</span></button></div>` : ''}`);
  const draw = () => {
    const role = PREF.sort === 'role', L = [...where].sort((a, b) => (role ? roleRank(a[0]) - roleRank(b[0]) : 0) || b[1] - a[1] || roleRank(a[0]) - roleRank(b[0]));
    const row = ([p, n]) => `<li><a href="#/stock/${esc(p.hs)}/${esc(p.ts)}" data-close><span>${role ? '' : roleIcon(p.role)}${esc(p.hexName)} › <b>${esc(p.townName)}</b>&nbsp;·&nbsp;${esc(p.name)}</span><span class="sk-wn"><b>${nf(n)}</b>${per ? `<small>${esc(units(n * per))}</small>` : ''}</span></a></li>`;
    // par type : un titre par type, avec son total
    const head = r => { const n = L.reduce((s, x) => s + (x[0].role === r ? x[1] : 0), 0); return `<li class="sk-wh">${roleIcon(r)}<b>${te(r ? 'sk.role.' + r : 'sk.noRole')}</b><span>${esc(qty(o, n) + (per ? ' · ' + units(n * per) : ''))}</span></li>`; };
    $$('[data-sort]', m.w).forEach(b => { const on = (b.dataset.sort === 'role') === role; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const ul = $('.sk-wl', m.w);
    if (ul) ul.innerHTML = L.map((x, i) => (role && (!i || L[i - 1][0].role !== x[0].role) ? head(x[0].role) : '') + row(x)).join('');
  };
  draw();
  $$('[data-sort]', m.w).forEach(b => b.addEventListener('click', () => {
    // la fenêtre garde sa place : le bouton ne bouge pas sous le doigt quand la liste change de hauteur
    const box = m.w.firstElementChild, y = box.getBoundingClientRect().top;
    Object.assign(box.style, { alignSelf: 'start', marginTop: `calc(${y}px - 20px)` }); box.firstElementChild.style.maxHeight = `calc(100dvh - ${y + 20}px)`;
    PREF.sort = b.dataset.sort; savePref(); draw();
  }));
  const g = $('[data-act2="goal"]', m.w);
  if (g) g.addEventListener('click', () => { m.close(); goalDialog(key, routeScope()); });
}

// objectif : objet (choisi si besoin), lieu, minimum ; 0 ou « Retirer » supprime l'objectif
function goalDialog(key, scope) {
  scope = scope || '';
  let sel = key ? entry(key) : null;
  const editing = () => !!sel && DATA.goals.some(g => g.key === sel.key && g.scope === scope);
  const opts = (() => {
    const seen = new Set();
    let h = `<option value="">${te('sk.scope.all')}</option>`;
    for (const x of tree()) {
      const hv = 'H:' + x.hex; seen.add(hv);
      h += `<optgroup label="${esc(x.name)}"><option value="${esc(hv)}">${te('sk.scope.hex', { h: x.name })}</option>`;
      for (const tw of x.towns) { const v = 'V:' + x.hex + '|' + tw.town; seen.add(v); h += `<option value="${esc(v)}">${esc(tw.name)}</option>`; }
      h += '</optgroup>';
    }
    if (scope && !seen.has(scope)) h = `<option value="${esc(scope)}">${esc(scopeName(scope))}</option>` + h;
    return h;
  })();
  const m = modal(`${mhead(te(key && DATA.goals.some(g => g.key === key && g.scope === scope) ? 'sk.goalEdit' : 'sk.goalAdd'))}
    <div class="sk-pick"${sel ? ' hidden' : ''}><label class="sk-find">${SV.search}<input type="search" id="gq" placeholder="${te('sk.find')}" aria-label="${te('sk.find')}" autocomplete="off"></label><div class="sk-pl" id="gl"></div></div>
    <form id="gf"${sel ? '' : ' hidden'}><div class="sk-it" id="gsel"></div>
      <label class="field"><span>${te('sk.goalWhere')}</span><select name="s">${opts}</select></label>
      <label class="field"><span>${te('sk.goalN')}</span><input name="n" inputmode="numeric" required></label>
      <p class="note" id="ghere"></p>
      <div class="macts"><button type="button" class="btn danger" id="gdel" hidden>${te('sk.goalDel')}</button><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass">${te('sk.save')}</button></div></form>`, 'wide');
  const F = $('#gf', m.w);
  F.s.value = scope;
  const here = () => {
    const s = F.s.value, v = stockIn(s, sel.key), g = DATA.goals.find(x => x.key === sel.key && x.scope === s);
    $('#ghere', m.w).textContent = t('sk.goalHere', { n: qty(sel, v) });
    if (g) F.n.value = g.n;
    $('#gdel', m.w).hidden = !editing();
  };
  const list = () => {
    const f = fold($('#gq', m.w).value).trim();
    const items = CAT.list.filter(o => o.crate || big(o)).map(o => ({ o, s: f ? rank(o, f) : 0 })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s || a.o.ord - b.o.ord).slice(0, 60);
    $('#gl', m.w).innerHTML = items.map(({ o }) => { const n = DATA.goals.filter(g => g.key === o.key).length;
      return `<button type="button" class="sk-po" data-pk="${esc(o.key)}">${icon(o)}<span><b>${f ? mark(nm(o), f) : esc(nm(o))}</b><small>${esc(catLabel(o.cat))}${o.crate && big(o) ? ' · ' + te('sk.inCrate') : ''}</small></span>${n ? `<em>${te(n > 1 ? 'sk.nGoals' : 'sk.nGoal', { n })}</em>` : ''}</button>`; }).join('') || `<p class="empty">${te('sk.noMatch')}</p>`;
  };
  const pick = o => {
    sel = o;
    $('.sk-pick', m.w).hidden = true; F.hidden = false;
    $('#gsel', m.w).innerHTML = `${icon(o, 'big')}<div><b>${esc(nm(o))}</b><p>${esc(catLabel(o.cat))}</p></div>`;
    F.n.value = ''; here(); F.n.focus();
  };
  if (sel) pick(sel); else { list(); $('#gq', m.w).addEventListener('input', list); $('#gq', m.w).focus(); }
  $('#gl', m.w).addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) pick(entry(b.dataset.pk)); });
  F.s.addEventListener('change', here);
  const send = async n => {
    const s = F.s.value, goals = editing() && s !== scope ? [{ key: sel.key, scope, n: 0 }, { key: sel.key, scope: s, n }] : [{ key: sel.key, scope: s, n }];
    if (DATA.old && s) { ctx.toast(t('err.unknown_action'), 'err'); return; }
    try { setGoals(await call('stockGoal', goals.length > 1 ? { goals } : goals[0])); m.close(); ctx.toast(t('sk.goalSaved')); render(); if (ctx.onData) ctx.onData(); }
    catch (x) { ctx.toast(errText(x), 'err'); }
  };
  F.addEventListener('submit', e => {
    e.preventDefault();
    const n = Math.round(Number(String(F.n.value).replace(/[\s  ]/g, '').replace(',', '.')));
    if (!Number.isFinite(n) || n < 0) { ctx.toast(t('err.invalid_number'), 'err'); return; }
    send(n);
  });
  $('#gdel', m.w).addEventListener('click', () => { F.s.value = scope; send(0); });
}

// paramètres d'un stockpile : créateur en jeu (autocomplétion), code d'accès, note ; nom, emplacement et type de l'hexagone affichés
function editDialog(id) {
  const p = DATA.piles.find(x => x.id === id); if (!p) return;
  const m = modal(`${mhead(te('sk.editT', { s: p.townName + ' · ' + p.name }))}
    <div class="sk-eh"><span class="sk-bat">${batImg(p.type)}${p.role ? `<i class="sk-rb">${RI[p.role]}</i>` : ''}</span>
      <div><b>${esc(p.name)}</b><small>${esc(p.hexName)} › ${esc(p.townName)} · ${esc(batName(p.type))}${p.place && norm(p.place) !== norm(p.townName) ? ' · ' + esc(p.place) : ''}</small>
      <small>${p.role ? roleTag(p.role) : ''}${te('sk.hexRoleT')}</small></div></div>
    <form id="ef" autocomplete="off">
      ${reserved(p) ? `<label class="field"><span>${te('sk.creatorL')}</span><div class="sk-find sk-ac"><span class="sk-aci">${SV.user}</span><input name="creator" maxlength="40" value="${esc(p.creator)}" placeholder="${te('sk.creatorP')}"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="acl" autocomplete="off" spellcheck="false"><div class="sk-sug" id="acl" role="listbox" aria-label="${te('sk.creatorL')}" hidden></div></div></label>
      <p class="note">${te('sk.creatorT')}</p>` : ''}
      <label class="field"><span>${te('sk.codeL')}</span><input name="code" maxlength="20" value="${esc(p.code)}" inputmode="numeric" autocomplete="off"></label>
      <label class="field"><span>${te('sk.noteL')}</span><input name="note" maxlength="200" value="${esc(p.note)}"></label>
      <p class="note">${te('sk.codeT')}</p>
      <div class="macts"><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass">${te('sk.save')}</button></div></form>`, 'wide');
  const F = $('#ef', m.w);
  if (F.creator) autoName(F.creator, $('#acl', m.w));
  (F.creator || F.code).focus();
  F.addEventListener('submit', async e => {
    e.preventDefault();
    const v = { id, code: F.code.value.trim(), note: F.note.value.trim() };
    if (F.creator) v.creator = F.creator.value.trim();
    // ancien script Google : pas de créateur, et le type du stockpile doit être renvoyé tel quel (sinon il l'efface)
    if (DATA.noHex && F.creator && v.creator !== p.creator) { ctx.toast(t('err.unknown_action'), 'err'); return; }
    if (DATA.noHex) { delete v.creator; v.role = p.legacy; }
    // affiché tout de suite ; remis comme avant si le script refuse
    const q = DATA.piles.find(o => o.id === id); if (!q) return;
    const was = { code: q.code, note: q.note, creator: q.creator }, mine = { code: v.code, note: v.note, ...(v.creator !== undefined ? { creator: v.creator } : {}) };
    Object.assign(q, mine); q.edit = mine; begin();
    m.close(); ctx.toast(t('sk.saved')); render(); if (ctx.onData) ctx.onData();
    try {
      const r = await queue(id, () => call('stockEdit', v));
      const c = DATA.piles.find(o => o.id === id);
      if (c && c.edit === mine) upsertPile(r);
    } catch (x) {
      const c = DATA.piles.find(o => o.id === id);
      if (c && c.edit === mine) { Object.assign(c, was); delete c.edit; }
      ctx.toast(errText(x), 'err');
    } finally { end(); render(); if (ctx.onData) ctx.onData(); }
  });
}
// autocomplétion d'un pseudo : membres validés du site et créateurs déjà saisis (flèches, Entrée, Échap, clic)
function autoName(inp, box) {
  const pool = [...new Set([...DATA.members, ...DATA.piles.map(p => p.creator)].filter(Boolean))].sort((a, b) => a.localeCompare(b, locale()));
  let list = [], act = -1;
  const draw = () => {
    box.hidden = !list.length; inp.setAttribute('aria-expanded', String(!!list.length));
    box.innerHTML = list.map((n, i) => `<div class="sk-so${i === act ? ' on' : ''}" role="option" id="ac-${i}" aria-selected="${i === act}" data-ac="${i}">${SV.user}<span><b>${mark(n, inp.value)}</b></span></div>`).join('');
    if (act >= 0) inp.setAttribute('aria-activedescendant', 'ac-' + act); else inp.removeAttribute('aria-activedescendant');
  };
  const calc = () => {
    const f = fold(inp.value).trim();
    const sc = n => { const x = fold(n); return !f ? 0 : x.startsWith(f) ? 0 : x.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : x.includes(f) ? 2 : -1; };
    list = pool.filter(n => sc(n) >= 0 && fold(n) !== f).sort((a, b) => sc(a) - sc(b) || a.localeCompare(b, locale())).slice(0, 8);
    act = -1; draw();
  };
  const pick = i => { if (!list[i]) return; inp.value = list[i]; list = []; act = -1; draw(); };
  inp.addEventListener('input', calc);
  inp.addEventListener('focus', calc);
  inp.addEventListener('blur', () => { list = []; draw(); });
  inp.addEventListener('keydown', e => {
    const n = list.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); act = e.key === 'ArrowDown' ? (act + 1) % n : (act <= 0 ? n - 1 : act - 1); draw(); }
    else if (e.key === 'Enter' && n && act >= 0) { e.preventDefault(); pick(act); }
    else if (e.key === 'Escape' && n) { e.preventDefault(); e.stopPropagation(); list = []; draw(); }
  });
  box.addEventListener('pointerdown', e => { const o = e.target.closest('[data-ac]'); if (o) { e.preventDefault(); pick(+o.dataset.ac); } });
}

async function removePile(id) {
  const p = DATA.piles.find(x => x.id === id); if (!p) return;
  if (!await ctx.ask({ title: t('sk.deleteQ', { s: p.townName + ' · ' + p.name }), text: t('sk.deleteT'), ok: t('sk.delete'), danger: true })) return;
  // retiré tout de suite ; remis si le script refuse
  DATA.piles = DATA.piles.filter(x => x.id !== id); begin();
  ctx.toast(t('sk.deleted'));
  if (ctx.onData) ctx.onData();
  if (ui && !DATA.piles.some(x => x.hs === ui.route.hex && x.ts === ui.route.town)) location.hash = '#/stock'; else render();
  try { await queue(id, () => call('stockDelete', { id })); }
  catch (x) { if (!DATA.piles.some(o => o.id === id)) DATA.piles.push(p); ctx.toast(errText(x), 'err'); render(); if (ctx.onData) ctx.onData(); }
  finally { end(); }
}

/* ---------- ajouter au stock : coller un ou plusieurs exports ---------- */
// cv : « Mettre à jour les stockpiles » de la fenêtre flatbed / train (js/convoi.js) : { from, to (portées du départ et de l'arrivée),
// picks (ids de « Prendre dans »), fromName, toName }. Une zone pour le départ, une pour l'arrivée ; après l'enregistrement on reste
// sur la page affichée et on propose de remettre à zéro le compteur de decay du départ et de l'arrivée (refreshAsk).
export async function openAdd(cv = null) {
  try { await load(); } catch (x) { ctx.toast(errText(x), 'err'); return; }
  const rm = `<button type="button" class="icon-btn" data-rm title="${te('sk.addDel')}" aria-label="${te('sk.addDel')}">${SV.close}</button>`;
  const ph = (k, s) => esc(t('cv.ph', { s: t(k) + (s ? ' · ' + s : '') }));
  const zones = cv
    ? `<div class="sk-tax" data-fixed><textarea class="sk-ta" rows="7" spellcheck="false" placeholder="${ph('td.from', cv.fromName)}" aria-label="${ph('td.from', cv.fromName)}"></textarea></div>
      <div class="sk-tax x" data-fixed><textarea class="sk-ta" rows="5" spellcheck="false" placeholder="${ph('td.to', cv.toName)}" aria-label="${ph('td.to', cv.toName)}"></textarea>${rm}</div>`
    : `<div class="sk-tax"><textarea class="sk-ta" rows="7" spellcheck="false" placeholder="${te('sk.addPh')}" aria-label="${te('sk.add')}"></textarea></div>`;
  const m = modal(`${mhead(te(cv ? 'cv.upd' : 'sk.add'))}
    <p class="note">${te(cv ? 'cv.updT' : 'sk.addT')}</p>
    <div id="skts" class="sk-tas">${zones}</div>
    <button type="button" class="btn ghost sm sk-more" id="skm">${SV.plus}<span>${te('sk.addMore')}</span></button>
    <div id="skp" class="sk-prev" aria-live="polite"></div>
    <div class="macts"><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass" id="sks" disabled>${te('sk.save')}</button></div>`, 'wide sk-add');
  const tas = $('#skts', m.w);
  let blocks = [], timer = 0;
  // zones en plus (« + Autre stockpile ») : numérotées à partir de 2, chacune lue à part ; celles du départ et de l'arrivée gardent leur texte
  const renum = () => $$('.sk-tax', tas).forEach((w, i) => { if (!i || w.hasAttribute('data-fixed')) return; const x = $('textarea', w); x.placeholder = t('sk.addPh2', { n: i + 1 }); x.setAttribute('aria-label', t('sk.addN', { n: i + 1 })); });
  const show = () => {
    blocks = $$('.sk-ta', tas).flatMap(x => parse(x.value));
    const good = blocks.filter(okBlock);
    $('#skp', m.w).innerHTML = blocks.length ? blocks.map(preview).join('') : '';
    const b = $('#sks', m.w);
    b.disabled = !good.length;
    b.textContent = good.length > 1 ? t('sk.saveN', { n: good.length }) : t('sk.save');
  };
  PV = () => { if (m.w.isConnected) $('#skp', m.w).innerHTML = blocks.map(preview).join(''); };
  tas.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(show, 150); });
  tas.addEventListener('paste', () => setTimeout(show, 0));
  tas.addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]'); if (!rm) return;
    const w = rm.closest('.sk-tax'), prev = w.previousElementSibling;
    w.remove(); renum(); show();
    if (prev) $('textarea', prev).focus();
  });
  $('#skm', m.w).addEventListener('click', () => {
    tas.insertAdjacentHTML('beforeend', `<div class="sk-tax x"><textarea class="sk-ta" rows="5" spellcheck="false"></textarea><button type="button" class="icon-btn" data-rm title="${te('sk.addDel')}" aria-label="${te('sk.addDel')}">${SV.close}</button></div>`);
    renum();
    const x = $('.sk-tax:last-child textarea', tas);
    x.focus(); x.scrollIntoView({ block: 'nearest' });
  });
  $('.sk-ta', tas).focus();
  $('#sks', m.w).addEventListener('click', async e => {
    const good = blocks.filter(okBlock), btn = e.currentTarget;   // currentTarget est vide après l'attente de la réponse
    if (!good.length) return;
    btn.disabled = true;
    try {
      const res = await call('stockSave', { piles: good.map(payload) });
      const ok = res.filter(r => r.ok), bad = res.filter(r => !r.ok);
      ok.forEach(r => upsertPile(r.pile));
      if (ok.length) ctx.toast(ok.length > 1 ? t('sk.savedN', { n: ok.length }) : t('sk.saved1'));
      bad.forEach(r => ctx.toast(errText({ code: r.error }), 'err'));
      if (ctx.onData) ctx.onData();
      if (ok.length) {
        m.close();
        if (cv) { render(); refreshAsk(cv, ok.map(r => r.pile.id)); return; }
        const p = DATA.piles.find(x => x.id === ok[0].pile.id), target = `#/stock/${p.hs}/${p.ts}`;
        if (location.hash === target) render(); else location.hash = target;
      } else btn.disabled = false;
    } catch (x) { ctx.toast(errText(x), 'err'); btn.disabled = false; }
  });
}

/* ---------- après un flatbed ou un train : compteur de decay du départ et de l'arrivée ---------- */
// Proposés : le stockpile réservé collé au départ (sinon un autre collé hors de l'arrivée, sinon le 1er de « Prendre dans », sinon le 1er du départ)
// et celui collé à l'arrivée (sinon le 1er de la ville d'arrivée) ; chacun peut être changé pour n'importe quel réservé, ou « Aucun ».
// Pas de question sans réservé au trajet.
// Oui : refresh noté comme sur la page Liste (minuteur reparti de zéro, « Annuler » 1 min sur la Liste).
function refreshAsk(cv, saved) {
  if (!DATA || DATA.noHex) return;
  const res = sortPiles(DATA.piles.filter(reserved)), byId = new Map(res.map(p => [p.id, p]));
  const isTo = p => inScope(p, cv.to), isFrom = p => !!cv.from && inScope(p, cv.from) && !isTo(p);
  const got = saved.map(id => byId.get(id)).filter(Boolean);
  const dep = (got.find(isFrom) || got.find(p => !isTo(p)) || cv.picks.map(id => byId.get(id)).find(Boolean) || res.find(isFrom) || {}).id || '';
  const arr = (got.find(isTo) || res.find(isTo) || {}).id || '';
  if (!dep && !arr) return;
  // même ville et même nom (ex. 01 au dépôt et 01 au port) : bâtiment ajouté au nom
  const twin = p => res.some(q => q !== p && q.ts === p.ts && q.hs === p.hs && norm(q.name) === norm(p.name));
  const label = p => p.townName + ' · ' + p.name + (twin(p) ? ' · ' + batName(p.type) : '');
  // villes du trajet d'abord (départ ou arrivée), puis les autres, rangées hexagone > ville
  const opts = (sel, top) => {
    const g = new Map();
    for (const p of res) { const k = p.hs + '/' + p.ts, x = g.get(k) || { name: p.hexName + ' › ' + p.townName, piles: [], top: false }; x.piles.push(p); x.top = x.top || top(p) || p.id === sel; g.set(k, x); }
    const all = [...g.values()];
    return `<option value="">${te('cv.rfNone')}</option>` + [...all.filter(x => x.top), ...all.filter(x => !x.top)].map(x => `<optgroup label="${esc(x.name)}">${x.piles.map(p =>
      `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(label(p))}</option>`).join('')}</optgroup>`).join('');
  };
  // minuteur actuel du stockpile choisi
  const state = id => {
    const p = byId.get(id); if (!p) return '';
    return `<span class="sk-exc ${rfState(p).k}">${expShort(p)}</span>${p.refreshAt ? `<small>${te('sk.rf.by', { who: p.refreshBy || '?', ago: ago(p.refreshAt) })}</small>` : ''}`;
  };
  const m = modal(`${mhead(te('cv.rfQ'))}
    <p class="note">${te('cv.rfT')}</p>
    <div class="cv-rf">
      <label class="field"><span>${te('td.from')}</span><select id="rfa">${opts(dep, isFrom)}</select></label><div class="cv-rfs" id="rfas" aria-live="polite">${state(dep)}</div>
      <label class="field"><span>${te('td.to')}</span><select id="rfb">${opts(arr, isTo)}</select></label><div class="cv-rfs" id="rfbs" aria-live="polite">${state(arr)}</div>
    </div>
    <div class="macts"><button type="button" class="btn ghost" data-close>${te('cv.rfNo')}</button><button type="button" class="btn brass" id="rfok">${SV.refresh}<span>${te('cv.rfYes')}</span></button></div>`, 'cv-rfm');
  const a = $('#rfa', m.w), b = $('#rfb', m.w), ok = $('#rfok', m.w);
  const upd = () => { $('#rfas', m.w).innerHTML = state(a.value); $('#rfbs', m.w).innerHTML = state(b.value); ok.disabled = !a.value && !b.value; };
  a.addEventListener('change', upd); b.addEventListener('change', upd);
  ok.focus();
  ok.addEventListener('click', () => {
    const ps = [...new Set([a.value, b.value].filter(Boolean))].map(id => DATA.piles.find(p => p.id === id)).filter(Boolean);
    m.close();
    if (!ps.length) return;
    ctx.toast(t('cv.rfDone', { s: ps.map(p => p.townName + ' · ' + p.name).join(', ') }));
    ps.forEach(p => doRefresh(p.id, false, null, true));
  });
}
const keyOf = h => `${norm(h.hex)}|${h.x.toFixed(4)}|${h.y.toFixed(4)}|${norm(h.name)}`;
const okBlock = b => b.head && !b.neg && b.rows > 0 && !tooOld(b);
function tooOld(b) { const p = samePile(b); return !!p && b.head.at < p.at - 6e4; }
function samePile(b) { return b.head && DATA.piles.find(p => keyOf(p) === keyOf(b.head)); }
// ville du stockpile : lieu « Major » le plus proche (l'export donne le lieu le plus proche, parfois un lieu-dit)
function townFor(h) {
  const k = keyOf(h), p = DATA.piles.find(x => keyOf(x) === k);
  if (p) return p.town;
  if (!TOWN.has(k)) {
    TOWN.set(k, '');
    const r = regionOf(h.hex);
    if (r && ctx.meta) majorName(r.id, h.x, h.y, ctx.meta).then(n => { if (n) { TOWN.set(k, n); if (PV) PV(); } }).catch(() => {});
  }
  return TOWN.get(k) || h.town;
}
function preview(b) {
  if (!b.head) return `<div class="sk-pv bad"><b>${te('sk.pvNoHead')}</b><p>${te('sk.pvNoHeadT')}</p></div>`;
  const h = b.head, p = samePile(b), r = regionOf(h.hex);
  const n = [...b.items.values()].filter(v => v > 0).length;
  let diff = '';
  if (p) {
    let up = 0, down = 0;
    new Set([...p.items.keys(), ...b.items.keys()]).forEach(k => { const d = (b.items.get(k) || 0) - (p.items.get(k) || 0); if (d > 0) up++; else if (d < 0) down++; });
    diff = up || down ? te('sk.pvDiff', { up: nf(up), down: nf(down) }) : te('sk.pvSame');
  }
  const warn = [];
  if (b.neg) warn.push(te('sk.pvNeg'));
  if (tooOld(b)) warn.push(te('sk.pvOld', { d: fdate(p.at) }));
  if (!r) warn.push(te('sk.pvHex', { h: h.hex }));
  if (now() - h.at > OLD_H * 36e5) warn.push(te('sk.pvLate', { d: ago(h.at) }));
  if (b.unknown.length) warn.push(te('sk.pvUnknown', { n: nf(b.unknown.length), list: b.unknown.slice(0, 4).map(x => x[0]).join(', ') + (b.unknown.length > 4 ? '…' : '') }));
  const bad = b.neg || tooOld(b);
  return `<div class="sk-pv${bad ? ' bad' : ''}"><span class="sk-bat">${batImg(h.type)}${p && p.role ? `<i class="sk-rb">${RI[p.role]}</i>` : ''}</span>
    <div><p>${esc(h.hex)} › <b>${esc(townFor(h) || '?')}</b> · ${esc(CAT.batNames[h.type] ? batName(h.type) : h.rawType)} · <b>${esc(h.name)}</b></p>
      <small>${te('sk.pvAt', { d: fdate(h.at), a: ago(h.at) })} · ${te('sk.pvItems', { n: nf(n), c: nf(crates(b.items)) })}</small>
      <small class="sk-pvs">${p ? diff : `<em class="new">${te('sk.pvNew')}</em>`}</small>
      ${warn.map(w => `<small class="sk-pvw">${w}</small>`).join('')}</div></div>`;
}
function payload(b) {
  const items = Object.fromEntries(b.items), meta = {};
  for (const k of b.items.keys()) { const o = entry(k); meta[k] = [o.ord < 1e6 ? Math.floor(o.ord) : 9999, o.n[1] || o.n[0], o.cat]; }
  const h = b.head;
  return { hex: h.hex, town: townFor(h), place: h.town, type: h.type, name: h.name, x: h.x, y: h.y, at: h.at, items, meta };
}

/* ---------- export Excel (admins) ---------- */
async function exportXlsx(btn) {
  btn.disabled = true;
  try {
    const [, hist] = await Promise.all([load(true), call('stockHistory', { limit: 5000 })]);
    const piles = sortPiles(DATA.piles), total = sum(piles), L = o => nm(o);
    const sheets = [];
    const keys = [...total.keys()].filter(k => total.get(k) > 0).map(entry).sort((a, b) => a.ord - b.ord);
    sheets.push({ name: t('sk.xTotal'), rows: [[t('sk.xItem'), t('sk.xCat'), t('sk.xCrates')], ...keys.map(o => [L(o), catLabel(o.cat), total.get(o.key)])] });
    sheets.push({ name: t('sk.goals'), rows: [[t('sk.xItem'), t('sk.goalWhere'), t('sk.xGoal'), t('sk.xHave'), t('sk.xMissing')],
      ...DATA.goals.map(g => { const o = entry(g.key), v = stockIn(g.scope, g.key); return [L(o), scopeName(g.scope), g.n, v, Math.max(0, g.n - v)]; })] });
    if (ctx.todoRows) { try { sheets.push({ name: t('nav.todo'), rows: await ctx.todoRows() }); } catch (x) { /* todolists indisponibles : export sans elles */ } }
    sheets.push({ name: t('sk.xPiles'), rows: [[t('sk.xHex'), t('sk.xTown'), t('sk.xPlace'), t('sk.xBat'), t('sk.xName'), t('sk.role'), t('sk.code'), t('sk.creatorL'), t('sk.noteL'), t('sk.xAt'), t('sk.xBy'),
      t('sk.xRefresh'), t('sk.xRefreshBy'), t('sk.xExpire'), t('sk.xCrates'), t('sk.xTypes')],
      ...piles.map(p => [p.hexName, p.townName, p.place || '', batName(p.type), p.name, p.role ? t('sk.role.' + p.role) : '', p.code, p.creator, p.note, new Date(p.at), p.by,
        p.refreshAt ? new Date(p.refreshAt) : '', p.refreshBy, p.refreshAt && reserved(p) ? new Date(rfState(p).until) : '', crates(p.items), [...p.items.values()].filter(v => v > 0).length])] });
    for (const p of piles) {
      sheets.push({ name: `${p.townName} ${p.name}`, rows: [[t('sk.xItem'), t('sk.xCat'), t('sk.xCrates')],
        ...[...p.items.entries()].filter(([, v]) => v > 0).map(([k, v]) => [entry(k), v]).sort((a, b) => a[0].ord - b[0].ord).map(([o, v]) => [L(o), catLabel(o.cat), v])] });
    }
    sheets.push({ name: t('sk.xSaves'), rows: [[t('sk.xDate'), t('sk.xAt'), t('sk.xPile'), t('sk.xBy'), t('sk.xAction'), t('sk.xTypes'), t('sk.xCrates'), t('sk.xChanges')],
      ...hist.rows.map(r => [new Date(r[0]), r[1] ? new Date(r[1]) : '', r[3], r[4], t('sk.act.' + r[5]), r[6], r[7],
        Object.entries(r[8] || {}).map(([k, [a, b]]) => `${L(entry(k))} ${a} → ${b}`).join(' ; ')])] });
    const blob = xlsx(sheets);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `krgg-stockpiles-${DATA.war.n ? 'guerre-' + DATA.war.n + '-' : ''}${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (x) { ctx.toast(errText(x), 'err'); }
  btn.disabled = false;
}

// classeur .xlsx minimal (texte, nombres, dates), sans bibliothèque : XML dans une archive zip non compressée
export function xlsx(sheets) {
  const enc = new TextEncoder(), xe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const used = new Set();
  const names = sheets.map(s => {
    let base = String(s.name).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 28) || 'Feuille', n = base, k = 2;
    while (used.has(n.toLowerCase())) n = base.slice(0, 26) + ' ' + k++;
    used.add(n.toLowerCase()); return n;
  });
  const sheetXml = rows => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="12" width="16" customWidth="1"/></cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => {
    const ref = col(j) + (i + 1), s = i === 0 ? ' s="1"' : '';
    if (v === '' || v === null || v === undefined) return '';
    if (v instanceof Date) return `<c r="${ref}" s="2"><v>${(v.getTime() - v.getTimezoneOffset() * 6e4) / 864e5 + 25569}</v></c>`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xe(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)])
  ];
  return new Blob([zip(files.map(([n, s]) => [n, enc.encode(s)]))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
let CRC = null;
function crc32(b) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [], d = new Date();
  const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5);
  let off = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    dir.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)]);
}
