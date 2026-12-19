// Intel (alpha) : renseignements sur les défenses ennemies, partagés sur une carte.
// Un membre importe une capture de la carte du jeu, la cale sur la carte du site, lance la détection (js/intel-detect.js),
// vérifie, puis partage : un groupe (zones hachurées de pentagones + icônes seules) visible par tous les membres validés.
// Groupes : renommés, fusionnés, supprimés par leur auteur ou un admin. Données : script et Google Sheet à part (apps-script/intel/Code.gs).
import { t, locale } from './i18n.js';
import { CONFIG } from './config.js';
import { session, ApiError } from './api.js';
import * as D from './intel-detect.js';

const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M4 4l16 16M9.9 6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.7 3.4M6.4 7.6C4 9.4 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5.5 4 4L16 14l4 4"/></svg>',
  pick: '<svg viewBox="0 0 24 24"><path d="m14.5 5.5 4 4M4 20l1-4 9.5-9.5 3 3L8 19z"/><path d="m16.5 3.5 4 4"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  merge: '<svg viewBox="0 0 24 24"><path d="M6 4v5a5 5 0 0 0 5 5h7M14 10l4 4-4 4M6 20v-2"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  erase: '<svg viewBox="0 0 24 24"><path d="m15 4 6 6-9 9H7l-4-4z"/><path d="M9 21h12M10 9l6 6"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/></svg>'
};
// les 7 icônes du menu « Renseignements » du jeu, redessinées (rouge ennemi, contour sombre)
const IP = {
  bunker: '<path fill-rule="evenodd" d="M3 3h18v18H3zM9 9v6h6V9z"/>',
  diamond: '<path fill-rule="evenodd" d="M12 1.8 22.2 12 12 22.2 1.8 12zM12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 1 0 0-4.8z"/>',
  penta: '<path d="M4 3.5h16l2 10.5-10 8.5L2 14z"/>',
  chevron: '<path d="M1.5 18 12 6l10.5 12h-6.2L12 13l-4.3 5z"/>',
  slope: '<path d="M2 20 17 4.5l3.5 3.5-5.5 5.5H22V20z"/>',
  cross: '<path d="M8.5 2.5h7v6h6v7h-6v6h-7v-6h-6v-7h6z"/>',
  flag: '<path d="M2.5 4 8.5 6v5.5H21.5V20H2.5z"/>'
};
export const KINDS = D.KINDS;
const iconSvg = (k, cls = '') => `<svg class="it-svg ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IP[k] || ''}</svg>`;

let ctx = null;         // fonctions de l'app : toast, ask, meta, tiles, war, user, isAdmin, regionAt, errText, phone, demoBar
let ui = null;          // page affichée : { el, map, glayer, dlayer, … }
let DATA = null;        // { groups, v, at, off }
let LOADING = null;
let DRAFT = null;       // import en cours : { step, cur, zones, icons, n, mode, addKind, show, saving }
let SEL = new Set();    // groupes cochés (fusion)
let FOCUS = '';         // groupe mis en avant
let OLD = false;        // afficher les guerres précédentes
const HIDE = new Set(load('krgg.intel.hide', []));
const NOTE_KEY = 'krgg.intel.note';

/* ---------- outils ---------- */
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const now = () => Date.now() + (DATA ? DATA.off : 0);
function ago(ms) {
  const sec = Math.round((ms - now()) / 1000), a = Math.abs(sec), r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (a < 45) return r.format(0, 'second');
  if (a < 3600) return r.format(Math.round(sec / 60), 'minute');
  if (a < 86400) return r.format(Math.round(sec / 3600), 'hour');
  return r.format(Math.round(sec / 86400), 'day');
}
const isAdmin = () => ctx.isAdmin();
const me = () => (ctx.user() || {}).pseudo || '';
// auteur d'un groupe : décidé par le script (mine, d'après l'identifiant stable du compte) ; sans mine (démo) : le pseudo
const canEdit = g => isAdmin() || (typeof g.mine === 'boolean' ? g.mine : g.by === me());
const warN = () => (ctx.war() || {}).n || 0;
const shown = () => (DATA ? DATA.groups : []).filter(g => OLD || !warN() || g.war === warN() || !g.war);
const older = () => (DATA ? DATA.groups : []).filter(g => warN() && g.war && g.war !== warN()).length;
const ll = (x, y) => ui.map.unproject([x, y], ctx.meta.maxZoom);
const xy = p => ui.map.project(p, ctx.meta.maxZoom);
const flat = p => p.flatMap(q => [Math.round(q[0]), Math.round(q[1])]);
const pairs = a => { const o = []; for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
const sumN = g => g.z.reduce((a, z) => a + z.n, 0);

/* ---------- API (script à part) ---------- */
async function call(action, p = {}) {
  if (CONFIG.MOCK) return mock(action, p);
  if (!CONFIG.INTEL_URL) throw new ApiError('intel_setup');
  let r;
  try { r = await fetch(CONFIG.INTEL_URL, { method: 'POST', body: JSON.stringify({ action, session: session.get(), ...p }) }); } catch (e) { throw new ApiError('network'); }
  if (!r.ok) throw new ApiError('network');
  let j;
  try { j = await r.json(); } catch (e) { throw new ApiError('network'); }
  if (!j.ok) throw new ApiError(j.error || 'other');
  return j.data;
}
export const on = () => CONFIG.MOCK || !!CONFIG.INTEL_URL;

/* ---------- démo : mêmes règles que le script ---------- */
const MK = 'krgg.demo.intel.v1';
let M = null;
function mockInit() {
  M = load(MK, null);
  if (M && M.v === 1) return;
  const r = ctx.meta.regions.find(x => x.name === 'Deadlands') || ctx.meta.regions[0], cx = r.cx + 260, cy = r.cy - 180, H = 36e5;
  const ring = (ox, oy, rx, ry, k = 18) => Array.from({ length: k }, (_, i) => { const a = i / k * Math.PI * 2; return [Math.round(ox + rx * Math.cos(a) * (1 + .12 * Math.sin(3 * a))), Math.round(oy + ry * Math.sin(a))]; }).flat();
  const g1 = { id: 'GD1', name: 'Deadlands · ligne nord', by: 'Kaelen', at: Date.now() - 5 * H, upd: Date.now() - 5 * H, war: 0, caps: 2,
    z: [{ n: 60, p: ring(cx, cy, 120, 60) }, { n: 25, p: ring(cx + 230, cy + 70, 60, 45) }],
    i: [['bunker', cx - 40, cy + 110], ['bunker', cx + 150, cy - 60], ['penta', cx - 180, cy + 30], ['penta', cx - 170, cy + 60], ['chevron', cx + 60, cy + 120], ['flag', cx + 320, cy + 20], ['cross', cx + 10, cy - 100], ['diamond', cx + 300, cy + 140]] };
  const r2 = ctx.meta.regions.find(x => x.name === "Callahan's Passage") || ctx.meta.regions[1];
  const g2 = { id: 'GD2', name: "Callahan's Passage · pont", by: 'Ari', at: Date.now() - 26 * H, upd: Date.now() - 26 * H, war: 0, caps: 1,
    z: [{ n: 35, p: ring(r2.cx - 100, r2.cy + 150, 90, 50) }], i: [['bunker', r2.cx - 20, r2.cy + 230], ['slope', r2.cx - 220, r2.cy + 120], ['penta', r2.cx + 30, r2.cy + 80]] };
  M = { v: 1, groups: [g1, g2] };
  mockSave();
}
function mockSave() { try { localStorage.setItem(MK, JSON.stringify(M)); } catch (e) { /* stockage plein */ } }
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 140));
function mock(a, p) {
  if (!M) mockInit();
  const pub = g => ({ ...g, war: g.war || warN(), mine: g.by === me() });
  const find = id => { const g = M.groups.find(x => x.id === id); if (!g) throw new ApiError('not_found'); return g; };
  const can = g => { if (!canEdit(g)) throw new ApiError('forbidden'); return g; };
  const name = v => { const s = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!s) throw new ApiError('invalid_name'); return s; };
  const n = Date.now();
  let out;
  switch (a) {
    case 'intelList': out = { now: n, v: String(M.groups.length) + ':' + M.groups.map(g => g.upd).join(','), groups: M.groups.map(pub) }; break;
    case 'intelSave': {
      if (!(p.z || []).length && !(p.i || []).length) throw new ApiError('empty');
      if (p.into) { const g = can(find(p.into)); g.z = g.z.concat(p.z); g.i = g.i.concat(p.i); g.caps += p.caps || 1; g.upd = n; out = pub(g); break; }
      const g = { id: 'GD' + n.toString(36), name: name(p.name), by: me(), at: n, upd: n, war: p.war || 0, caps: p.caps || 1, z: p.z, i: p.i };
      M.groups.push(g); out = pub(g); break;
    }
    case 'intelRename': { const g = can(find(p.id)); g.name = name(p.name); g.upd = n; out = pub(g); break; }
    case 'intelMerge': {
      const gs = p.ids.map(id => can(find(id))), k = gs[0];
      gs.slice(1).forEach(g => { k.z = k.z.concat(g.z); k.i = k.i.concat(g.i); k.caps += g.caps; });
      if (p.name) k.name = name(p.name);
      k.upd = n; M.groups = M.groups.filter(g => !gs.slice(1).includes(g)); out = pub(k); break;
    }
    case 'intelDelete': { const g = can(find(p.id)); M.groups = M.groups.filter(x => x !== g); out = true; break; }
    default: throw new ApiError('unknown_action');
  }
  mockSave();
  return wait(out);
}

/* ---------- données ---------- */
export function init(c) { ctx = c; }
export function reset() { DATA = null; LOADING = null; DRAFT = null; SEL.clear(); FOCUS = ''; }
export function load_(force = false) {
  if (LOADING) return LOADING;
  if (!force && DATA && Date.now() - DATA.at < 60e3) return Promise.resolve(DATA);
  const gen = WG;
  LOADING = call('intelList', { v: DATA ? DATA.v : '' }).then(d => {
    LOADING = null;
    if (gen !== WG) return DATA;   // une écriture est partie entre-temps : sa réponse est plus récente
    const off = d.now - Date.now();
    if (d.same && DATA) { DATA.at = Date.now(); DATA.off = off; return DATA; }
    DATA = { groups: d.groups || [], v: d.v, at: Date.now(), off };
    for (const id of [...SEL]) if (!DATA.groups.some(g => g.id === id)) SEL.delete(id);
    if (ui) { drawGroups(); renderCard(); }
    return DATA;
  }).catch(e => { LOADING = null; if (ui && !DATA) { DATA = { groups: [], v: '', at: 0, off: 0, err: e }; renderCard(); } throw e; });
  return LOADING;
}
let WG = 0;   // compteur d'écritures : une liste partie avant une écriture est ignorée

/* ---------- page ---------- */
export function mount(el) {
  el.innerHTML = `<div class="mapview it-view" id="mapview"><div id="map" class="it-map"></div>
    <div class="mapbar" id="itbar" role="toolbar" aria-label="${te('it.title')}"></div>
    <div class="hint" id="ithint" hidden></div>
    <div class="it-drop" id="itdrop" hidden><div>${SV.image}<b>${te('it.dropHere')}</b></div></div>
    <aside class="card it-card" id="itcard"><div class="in" id="itcin"></div></aside>
    <input type="file" id="itfile" accept="image/*" hidden></div>`;
  ui = { el, map: null, glayer: null, dlayer: null, ov: null, corner: null, timer: 0 };
  initMap();
  $('#itfile', el).addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; if (!DRAFT) startImportQuiet(); loadFile(f); });
  document.addEventListener('paste', onPaste);
  document.addEventListener('keydown', onKey);
  ['dragover', 'dragleave', 'drop'].forEach(k => el.addEventListener(k, onDrag));
  drawGroups(); drawDraft(); renderBar(); renderCard();
  load_(true).catch(() => {});
  ui.timer = setInterval(() => { if (document.visibilityState === 'visible' && !DRAFT) load_().catch(() => {}); renderAges(); }, 60e3);
  if (!load(NOTE_KEY, false)) setTimeout(() => { if (ui) showNote(); }, 250);
}
export function unmount() {
  if (!ui) return;
  clearInterval(ui.timer);
  document.removeEventListener('paste', onPaste);
  document.removeEventListener('keydown', onKey);
  if (ui.map) ui.map.remove();
  ui = null;
}

function initMap() {
  const m = ctx.meta, BLANK = ctx.blank;
  const map = ui.map = L.map('map', { crs: L.CRS.Simple, minZoom: 2, maxZoom: m.maxZoom + 1, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 120, attributionControl: false, zoomControl: false, renderer: L.svg({ padding: 0.5 }) });
  const b = L.latLngBounds(map.unproject([0, m.height], m.maxZoom), map.unproject([m.width, 0], m.maxZoom));
  const Tiles = L.TileLayer.extend({ getTileUrl(c) { const z = this._getZoomForUrl(), col = ctx.tiles && ctx.tiles[z] && ctx.tiles[z][c.x]; return col && col.includes(c.y) ? L.TileLayer.prototype.getTileUrl.call(this, c) : BLANK; } });
  new Tiles('tiles/{z}/{x}/{y}.webp', { tileSize: m.tileSize, noWrap: true, bounds: b, maxNativeZoom: m.maxZoom, maxZoom: m.maxZoom + 1, errorTileUrl: BLANK, keepBuffer: 3 }).addTo(map);
  map.setMaxBounds(b.pad(.12));
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  const pts = shown().flatMap(g => g.i.map(i => ll(i[1], i[2])));
  if (ctx.view && ctx.view()) map.setView(ctx.view().c, ctx.view().z);
  else if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(.3), { maxZoom: 5 });
  else map.fitBounds(b);
  L.layerGroup(m.regions.map(r => L.marker(map.unproject([r.cx, r.cy], m.maxZoom), { icon: L.divIcon({ className: 'rl', html: `<span>${esc(r.name)}</span>`, iconSize: null }), interactive: false, keyboard: false }))).addTo(map);
  ui.glayer = L.layerGroup().addTo(map);
  ui.dlayer = L.layerGroup().addTo(map);
  const far = () => { const z = map.getZoom(), el = $('#map'); if (el) { el.classList.toggle('far', z <= 3); el.classList.toggle('labels', z >= 4); el.dataset.z = z; } };
  map.on('zoomend', far); far();
  map.on('click', onMapClick);
  hatchDefs();
}
// motif hachuré des zones (une seule fois dans la page)
function hatchDefs() {
  if (document.getElementById('it-defs')) return;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.id = 'it-defs'; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.setAttribute('aria-hidden', 'true'); s.style.position = 'absolute';
  const pat = (id, bg, fg) => `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${bg}"/><path d="M-2.5 2.5l5-5M0 10 10 0M7.5 12.5l5-5" stroke="${fg}" stroke-width="2.6" stroke-linecap="square"/></pattern>`;
  s.innerHTML = '<defs>' + pat('it-hatch', 'rgba(227,38,43,.14)', 'rgba(240,60,58,.92)') + pat('it-hatch-d', 'rgba(253,140,38,.12)', 'rgba(253,150,60,.95)') + '</defs>';
  document.body.appendChild(s);
}

/* ---------- groupes sur la carte ---------- */
function icMarker(k, x, y, cls = '', tip = '') {
  const mk = L.marker(ll(x, y), { icon: L.divIcon({ className: 'it-ic ' + cls, html: iconSvg(k), iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false });
  if (tip) mk.bindTooltip(tip, { direction: 'top', offset: [0, -8], className: 'tip' });
  return mk;
}
function zonePoly(p, cls, tip) {
  const pg = L.polygon(pairs(p).map(([x, y]) => ll(x, y)), { className: cls, weight: 2, smoothFactor: 0.5, bubblingMouseEvents: false });
  if (tip) pg.bindTooltip(tip, { sticky: true, className: 'tip' });
  return pg;
}
function drawGroups() {
  if (!ui || !ui.glayer) return;
  ui.glayer.clearLayers();
  for (const g of shown()) {
    if (HIDE.has(g.id)) continue;
    const foc = FOCUS === g.id ? ' on' : '', meta = `<span>${esc(t('it.by', { who: g.by }))} · ${esc(ago(g.upd || g.at))}</span>`;
    for (const z of g.z) {
      const pg = zonePoly(z.p, 'it-zone' + foc, `<b>${esc(g.name)}</b><span>${te('it.zoneN', { n: nf(z.n) })}</span>${meta}`);
      pg.on('click', e => { if (DRAFT) onMapClick(e); else focusGroup(g.id, false); });
      pg.addTo(ui.glayer);
    }
    for (const [k, x, y] of g.i) {
      const mk = icMarker(k, x, y, foc, `<b>${te('it.k.' + k)}</b><span>${esc(g.name)}</span>${meta}`);
      mk.on('click', () => { if (!DRAFT) focusGroup(g.id, false); });
      mk.addTo(ui.glayer);
    }
  }
  if (ui.glayer) ui.el.querySelector('.it-view').classList.toggle('drafting', !!DRAFT);
}
function boundsOf(g) {
  const pts = [...g.z.flatMap(z => pairs(z.p)), ...g.i.map(i => [i[1], i[2]])].map(([x, y]) => ll(x, y));
  return pts.length ? L.latLngBounds(pts) : null;
}
function focusGroup(id, pan = true) {
  FOCUS = FOCUS === id && !pan ? '' : id;
  if (HIDE.has(id)) { HIDE.delete(id); saveHide(); }
  drawGroups(); renderCard();
  const g = DATA && DATA.groups.find(x => x.id === id), b = g && boundsOf(g);
  if (pan && b) ui.map.fitBounds(b.pad(.4), { maxZoom: 6, paddingBottomRight: ctx.phone() ? [0, 0] : [400, 0] });
  const row = $(`[data-g="${CSS.escape(id)}"]`); if (row) row.scrollIntoView({ block: 'nearest' });
}
function saveHide() { try { localStorage.setItem('krgg.intel.hide', JSON.stringify([...HIDE])); } catch (e) { /* rien */ } }

/* ---------- barre du haut de la carte ---------- */
function renderBar() {
  const bar = $('#itbar'); if (!bar) return;
  const n = older();
  bar.innerHTML = DRAFT ? '' : `<span class="mchip it-legend"><i class="it-hz"></i>${te('it.legendZone')}</span>${n || OLD ? `<button class="mchip${OLD ? ' on' : ''}" id="itold">${te('it.old', { n })}</button>` : ''}`;
  if ($('#itold')) $('#itold').addEventListener('click', () => { OLD = !OLD; FOCUS = ''; drawGroups(); renderBar(); renderCard(); });
}

/* ---------- fiche : liste des groupes ---------- */
function renderCard() {
  const box = $('#itcin'); if (!box) return;
  if (DRAFT) return renderDraft(box);
  const list = shown().sort((a, b) => (b.upd || b.at) - (a.upd || a.at));
  const err = DATA && DATA.err;
  const sel = [...SEL].filter(id => list.some(g => g.id === id));
  const mergeOk = sel.length >= 2 && sel.every(id => canEdit(DATA.groups.find(g => g.id === id)));
  box.innerHTML = `${ctx.demoBar()}<div class="card-h"><div class="ctop"><span class="ctype">${te('it.kicker')} <span class="it-alpha">${te('it.alpha')}</span></span></div>
    <div class="chead"><div><h2 class="cname">${te('it.groups')}</h2><p class="creg">${esc(warN() ? t('it.warN', { n: warN() }) : t('it.noWar'))} · ${te(list.length === 1 ? 'it.nGroup' : 'it.nGroups', { n: list.length })}</p></div></div></div>
    <button class="btn brass full" id="itimp">${te('it.import')}<span class="ok">${SV.image}</span></button>
    ${err ? `<p class="it-err">${esc(ctx.errText(err))}</p>` : !DATA ? `<p class="it-muted">${te('it.loading')}</p>` : !list.length ? `<p class="it-muted">${te('it.none')}</p>` : ''}
    <div class="it-list">${list.map(g => groupRow(g)).join('')}</div>
    ${sel.length ? `<div class="it-mbar"><span>${te('it.nSel', { n: sel.length })}</span><button class="link" id="itunsel">${te('it.unsel')}</button>
      ${sel.length >= 2 ? `<button class="btn brass" id="itmerge" ${mergeOk ? '' : 'disabled'}>${SV.merge}<span>${te('it.merge')}</span></button>` : ''}</div>
      ${sel.length >= 2 && !mergeOk ? `<p class="it-muted">${te('it.mergeNo')}</p>` : ''}` : ''}
    <button class="link it-notelink" id="itnote2">${SV.info}<span>${te('it.noteBtn')}</span></button>`;
  $('#itimp', box).addEventListener('click', startImport);
  $('#itnote2', box).addEventListener('click', showNote);
  if ($('#itunsel', box)) $('#itunsel', box).addEventListener('click', () => { SEL.clear(); renderCard(); });
  if ($('#itmerge', box)) $('#itmerge', box).addEventListener('click', doMerge);
  $$('[data-g]', box).forEach(row => {
    const id = row.dataset.g, g = DATA.groups.find(x => x.id === id);
    $('.it-gm', row).addEventListener('click', () => focusGroup(id));
    const ck = $('input', row); if (ck) ck.addEventListener('change', () => { if (ck.checked) SEL.add(id); else SEL.delete(id); renderCard(); });
    $('[data-a="eye"]', row).addEventListener('click', () => { if (HIDE.has(id)) HIDE.delete(id); else HIDE.add(id); saveHide(); drawGroups(); renderCard(); });
    if ($('[data-a="ren"]', row)) $('[data-a="ren"]', row).addEventListener('click', () => doRename(g));
    if ($('[data-a="del"]', row)) $('[data-a="del"]', row).addEventListener('click', () => doDelete(g));
  });
}
function groupRow(g) {
  const kinds = {}; g.i.forEach(i => { kinds[i[0]] = (kinds[i[0]] || 0) + 1; });
  const tmp = String(g.id).startsWith('tmp');
  return `<div class="it-g${FOCUS === g.id ? ' on' : ''}${HIDE.has(g.id) ? ' off' : ''}" data-g="${esc(g.id)}">
    <label class="it-ck" title="${te('it.select')}"><input type="checkbox" ${SEL.has(g.id) ? 'checked' : ''} ${tmp ? 'disabled' : ''} aria-label="${te('it.select')}"></label>
    <button class="it-gm"><b>${esc(g.name)}</b><small>${esc(t('it.by', { who: g.by }))} · <span data-ago="${g.upd || g.at}">${esc(ago(g.upd || g.at))}</span>${g.war && g.war !== warN() ? ' · ' + esc(t('it.warN', { n: g.war })) : ''}</small>
      <span class="it-gk">${g.z.length ? `<span class="it-gz"><i class="it-hz"></i>${te('it.zonesN', { n: g.z.length, d: nf(sumN(g)) })}</span>` : ''}${KINDS.filter(k => kinds[k]).map(k => `<span title="${te('it.k.' + k)}">${iconSvg(k)}${kinds[k]}</span>`).join('')}</span>
      ${tmp ? `<em class="it-saving">${te('it.saving')}</em>` : ''}</button>
    <span class="it-ga">
      <button class="icon-btn" data-a="eye" title="${te(HIDE.has(g.id) ? 'it.show' : 'it.hide')}" aria-label="${te(HIDE.has(g.id) ? 'it.show' : 'it.hide')}">${HIDE.has(g.id) ? SV.eyeOff : SV.eye}</button>
      ${canEdit(g) && !tmp ? `<button class="icon-btn" data-a="ren" title="${te('it.rename')}" aria-label="${te('it.rename')}">${SV.pencil}</button><button class="icon-btn" data-a="del" title="${te('it.delete')}" aria-label="${te('it.delete')}">${SV.trash}</button>` : ''}
    </span></div>`;
}
function renderAges() { $$('[data-ago]').forEach(s => { s.textContent = ago(+s.dataset.ago); }); }

// écritures : affichées tout de suite, remises comme avant si le script refuse
async function write(action, p, apply) {
  const before = DATA ? JSON.parse(JSON.stringify(DATA.groups)) : [];
  WG++;
  apply();
  drawGroups(); renderCard();
  try {
    const out = await call(action, p);
    return out;
  } catch (e) {
    if (DATA) DATA.groups = before;
    drawGroups(); renderCard();
    ctx.toast(ctx.errText(e), 'err');
    throw e;
  } finally {
    WG++;
    setTimeout(() => load_(true).catch(() => {}), 50);
  }
}
async function doRename(g) {
  const name = await ctx.ask({ title: t('it.renameQ'), input: g.name, ok: t('it.rename') });
  if (!name || name === g.name) return;
  await write('intelRename', { id: g.id, name }, () => { g.name = name.slice(0, 60); }).then(() => ctx.toast(t('it.renamed'))).catch(() => {});
}
async function doDelete(g) {
  const ok = await ctx.ask({ title: t('it.deleteQ', { n: g.name }), text: t('it.deleteT'), ok: t('it.delete'), danger: true });
  if (!ok) return;
  await write('intelDelete', { id: g.id }, () => { DATA.groups = DATA.groups.filter(x => x.id !== g.id); SEL.delete(g.id); if (FOCUS === g.id) FOCUS = ''; })
    .then(() => ctx.toast(t('it.deleted'))).catch(() => {});
}
async function doMerge() {
  const ids = [...SEL].filter(id => DATA.groups.some(g => g.id === id));
  const gs = ids.map(id => DATA.groups.find(g => g.id === id)).sort((a, b) => a.at - b.at);
  const name = await ctx.ask({ title: t('it.mergeQ', { n: gs.length }), text: t('it.mergeT'), input: gs[0].name, ok: t('it.merge') });
  if (!name) return;
  const keep = gs[0];
  await write('intelMerge', { ids: gs.map(g => g.id), name }, () => {
    gs.slice(1).forEach(g => { keep.z = keep.z.concat(g.z); keep.i = keep.i.concat(g.i); keep.caps += g.caps; });
    keep.name = name.slice(0, 60);
    DATA.groups = DATA.groups.filter(g => !gs.slice(1).includes(g));
    SEL.clear(); FOCUS = keep.id;
  }).then(() => ctx.toast(t('it.merged'))).catch(() => {});
}

/* ---------- note : quoi désactiver dans le jeu avant la capture ---------- */
export function showNote() {
  if ($('.modal.it-note')) return;
  const w = document.createElement('div');
  w.className = 'modal it-note';
  w.innerHTML = `<div class="plate mbox it-nbox" role="dialog" aria-modal="true" aria-labelledby="itnt"><div class="in">
    <div class="hmaj-h"><span class="hmaj-tag">${te('it.noteTag')}</span><span class="it-alpha">${te('it.alpha')}</span></div>
    <h3 id="itnt">${te('it.noteT')}</h3>
    <p class="it-nlead">${te('it.noteLead')}</p>
    <ol class="it-nsteps">
      <li><b>${te('it.note1')}</b><span class="it-nkeep">${KINDS.map(k => `<span title="${te('it.k.' + k)}">${iconSvg(k)}</span>`).join('')}</span></li>
      <li><b>${te('it.note2')}</b><span class="it-nhint">${te('it.note2b')}</span></li>
      <li><b>${te('it.note3')}</b></li>
      <li><b>${te('it.note4')}</b></li>
      <li><b>${te('it.note5')}</b></li>
    </ol>
    <p class="it-nfoot">${te('it.noteFoot')}</p>
    <label class="it-nmute"><input type="checkbox" id="itmute" ${load(NOTE_KEY, false) ? 'checked' : ''}> ${te('it.noteMute')}</label>
    <div class="macts"><button class="btn brass" data-a="1">${te('it.noteOk')}</button></div></div></div>`;
  document.body.appendChild(w);
  const done = () => { try { localStorage.setItem(NOTE_KEY, JSON.stringify(!!$('#itmute', w).checked)); } catch (e) { /* rien */ } w.remove(); };
  $('[data-a="1"]', w).focus();
  w.addEventListener('click', e => { if (e.target.closest('[data-a]') || e.target === w) done(); });
  w.addEventListener('keydown', e => { if (e.key === 'Escape') done(); });
}

/* ---------- import : placer, détecter, vérifier, partager ---------- */
export function startImport() {
  if (!ui) return;
  if (!DRAFT) DRAFT = { step: 'pick', cur: null, zones: [], icons: [], n: 0, mode: '', addKind: 'bunker', show: true, saving: false, color: 'green', tol: 1, pick: null };
  else { DRAFT.step = 'pick'; DRAFT.mode = ''; }
  FOCUS = '';
  renderBar(); drawGroups(); renderCard();
  $('#itfile').click();
}
function onPaste(e) {
  if (!ui || $('.modal')) return;
  const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => i.kind === 'file' && i.type.startsWith('image/'));
  if (!it) return;
  e.preventDefault();
  if (!DRAFT || DRAFT.step === 'pick' || DRAFT.step === 'check') { if (!DRAFT) startImportQuiet(); loadFile(it.getAsFile()); }
}
function startImportQuiet() { DRAFT = { step: 'pick', cur: null, zones: [], icons: [], n: 0, mode: '', addKind: 'bunker', show: true, saving: false, color: 'green', tol: 1, pick: null }; FOCUS = ''; renderBar(); }
function onDrag(e) {
  const files = e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  if (!files || (DRAFT && !['pick', 'check'].includes(DRAFT.step))) return;
  e.preventDefault();
  const d = $('#itdrop');
  if (e.type === 'dragover') d.hidden = false;
  else if (e.type === 'dragleave') { if (!e.relatedTarget || !ui.el.contains(e.relatedTarget)) d.hidden = true; }
  else { d.hidden = true; const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) { if (!DRAFT) startImportQuiet(); loadFile(f); } }
}
const MAX_PX = 8e6;
async function loadFile(file) {
  if (!ui || !DRAFT) return;
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { ctx.toast(t('it.badImg'), 'err'); return; }
  const k = Math.min(1, Math.sqrt(MAX_PX / (bmp.width * bmp.height)));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const url = await new Promise(r => cv.toBlob(b => r(URL.createObjectURL(b)), 'image/jpeg', 0.85));
  if (!ui || !DRAFT) return;
  if (DRAFT.cur && DRAFT.cur.url) URL.revokeObjectURL(DRAFT.cur.url);
  // posée au centre de la vue, sur 70 % de sa largeur
  const map = ui.map, sz = map.getSize(), card = $('#itcard'), cw = card && !ctx.phone() ? card.offsetWidth + 32 : 0, ch = card && ctx.phone() ? card.offsetHeight + 16 : 0;
  const a = xy(map.containerPointToLatLng([0, 0])), b = xy(map.containerPointToLatLng([sz.x - cw, sz.y - ch]));
  const vw = b.x - a.x, vh = b.y - a.y, s = Math.min(vw * 0.75 / w, vh * 0.8 / h), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  DRAFT.cur = { url, img, w, h, s, x0: c.x - w * s / 2, y0: c.y - h * s / 2, op: 0.7, cap: null };
  DRAFT.step = 'place'; DRAFT.mode = ''; DRAFT.show = true;
  drawOverlay(); drawDraft(); renderCard();
}

// capture posée sur la carte : glisser pour déplacer, coin pour agrandir (proportions gardées)
function drawOverlay() {
  if (!ui) return;
  const c = DRAFT && DRAFT.cur;
  if (!c || !DRAFT.show) {
    if (ui.ov) { ui.ov.remove(); ui.ov = null; }
    if (ui.corner) { ui.corner.remove(); ui.corner = null; }
    return;
  }
  const bnd = L.latLngBounds(ll(c.x0, c.y0 + c.h * c.s), ll(c.x0 + c.w * c.s, c.y0));
  if (!ui.ov || ui.ov._url !== c.url) {
    if (ui.ov) ui.ov.remove();
    ui.ov = L.imageOverlay(c.url, bnd, { opacity: c.op, interactive: true, className: 'it-ov', zIndex: 5 }).addTo(ui.map);
    bindOverlay();
  } else ui.ov.setBounds(bnd);
  ui.ov.setOpacity(c.op);
  const el = ui.ov.getElement();
  if (el) { el.classList.toggle('movable', DRAFT.step === 'place'); el.classList.toggle('picking', DRAFT.mode === 'pick'); }
  if (DRAFT.step === 'place') {
    const at = ll(c.x0 + c.w * c.s, c.y0 + c.h * c.s);
    if (!ui.corner) {
      ui.corner = L.marker(at, { draggable: true, icon: L.divIcon({ className: 'it-corner', html: '<i></i>', iconSize: [28, 28], iconAnchor: [14, 14] }), title: t('it.resize'), zIndexOffset: 2000 }).addTo(ui.map);
      ui.corner.on('drag', e => {
        const p = xy(e.target.getLatLng()), cc = DRAFT && DRAFT.cur; if (!cc) return;
        cc.s = Math.max(0.05, ((p.x - cc.x0) / cc.w + (p.y - cc.y0) / cc.h) / 2);
        drawOverlay(false);
      });
      ui.corner.on('dragend', () => { if (ui.corner && DRAFT && DRAFT.cur) ui.corner.setLatLng(ll(DRAFT.cur.x0 + DRAFT.cur.w * DRAFT.cur.s, DRAFT.cur.y0 + DRAFT.cur.h * DRAFT.cur.s)); renderScale(); });
    } else if (!ui.corner.dragging || !ui.corner.dragging._draggable || !ui.corner.dragging._draggable._moving) ui.corner.setLatLng(at);
  } else if (ui.corner) { ui.corner.remove(); ui.corner = null; }
}
function bindOverlay() {
  const el = ui.ov.getElement(); if (!el) return;
  el.addEventListener('pointerdown', e => {
    if (!DRAFT || !DRAFT.cur) return;
    if (DRAFT.mode === 'pick') return;   // pipette : géré au clic
    if (DRAFT.step !== 'place' || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    ui.map.dragging.disable();
    const c = DRAFT.cur, p0 = xy(ui.map.mouseEventToLatLng(e)), o = [c.x0, c.y0];
    el.setPointerCapture(e.pointerId);
    const mv = ev => { const p = xy(ui.map.mouseEventToLatLng(ev)); c.x0 = o[0] + p.x - p0.x; c.y0 = o[1] + p.y - p0.y; drawOverlay(); };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (ui) ui.map.dragging.enable(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  el.addEventListener('click', e => {
    if (!DRAFT || DRAFT.mode !== 'pick' || !DRAFT.cur) return;
    e.stopPropagation();
    const c = DRAFT.cur, p = xy(ui.map.mouseEventToLatLng(e)), ix = (p.x - c.x0) / c.s, iy = (p.y - c.y0) / c.s;
    if (ix < 0 || iy < 0 || ix >= c.w || iy >= c.h) return;
    DRAFT.pick = D.sample(c.img, ix, iy); DRAFT.color = 'pick'; DRAFT.mode = '';
    hint(''); drawOverlay(); renderCard();
  });
}
function scaleBy(f) {
  const c = DRAFT && DRAFT.cur; if (!c) return;
  const cx = c.x0 + c.w * c.s / 2, cy = c.y0 + c.h * c.s / 2;
  c.s *= f; c.x0 = cx - c.w * c.s / 2; c.y0 = cy - c.h * c.s / 2;
  drawOverlay(); renderScale();
}
function renderScale() { /* taille : pas de chiffre affiché, la capture parle d'elle-même */ }
function hint(text) {
  const h = $('#ithint'); if (!h) return;
  h.hidden = !text;
  h.innerHTML = text ? `<span>${esc(text)}</span><button class="btn" id="ithintx">${te('it.cancel')}</button>` : '';
  if (text) $('#ithintx').addEventListener('click', () => { if (DRAFT) DRAFT.mode = ''; hint(''); drawOverlay(); renderCard(); ui.map.getContainer().classList.remove('adding'); });
}

function colorOf() {
  if (DRAFT.color === 'pick' && DRAFT.pick) return DRAFT.pick;
  return D.PRESETS[DRAFT.color] || D.PRESETS.green;
}
const swatch = c => { const v = c.v, s = c.s, h = c.h / 60, i = Math.floor(h) % 6, f = h - Math.floor(h), p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][i]; return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`; };

async function runDetect() {
  const c = DRAFT && DRAFT.cur; if (!c) return;
  DRAFT.step = 'busy'; renderCard();
  await new Promise(r => setTimeout(r, 30));
  let res;
  try { res = D.detect(c.img, colorOf(), DRAFT.tol); } catch (e) { DRAFT.step = 'detect'; renderCard(); ctx.toast(t('it.detectErr'), 'err'); return; }
  if (!DRAFT) return;
  // résultats d'une capture déjà détectée : remplacés
  if (c.cap !== null) { DRAFT.zones = DRAFT.zones.filter(z => z.cap !== c.cap); DRAFT.icons = DRAFT.icons.filter(i => i[3] !== c.cap); }
  else c.cap = DRAFT.n++;
  const T = (x, y) => [Math.round(c.x0 + x * c.s), Math.round(c.y0 + y * c.s)];
  res.zones.forEach(z => DRAFT.zones.push({ n: z.n, p: z.p.map(([x, y]) => T(x, y)), cap: c.cap }));
  const near = res.B * c.s;
  res.icons.forEach(([k, x, y]) => {
    const [mx, my] = T(x, y);
    // même icône déjà vue sur une autre capture, au même endroit : gardée une fois
    if (DRAFT.icons.some(i => i[0] === k && i[3] !== c.cap && Math.hypot(i[1] - mx, i[2] - my) < near)) return;
    DRAFT.icons.push([k, mx, my, c.cap]);
  });
  DRAFT.step = 'check'; DRAFT.stepPx = Math.max(1, Math.min(DRAFT.stepPx || Infinity, c.s));
  DRAFT.last = { zones: res.zones.length, icons: res.icons.length };
  unionDraft();
  drawOverlay(); drawDraft(); renderCard();
}
// zones de toutes les captures réunies (affichage et envoi)
function unionDraft() {
  DRAFT.view = D.unionZones(DRAFT.zones.map(z => ({ n: z.n, p: z.p, cap: z.cap })), Math.max(1, DRAFT.stepPx || 2));
}
function drawDraft() {
  if (!ui || !ui.dlayer) return;
  ui.dlayer.clearLayers();
  if (!DRAFT || !DRAFT.view && !DRAFT.icons.length) return;
  (DRAFT.view || []).forEach((z, zi) => {
    const pg = zonePoly(flat(z.p), 'it-zone draft', `<b>${te('it.zoneN', { n: nf(z.n) })}</b>${DRAFT.mode === 'del' ? `<span>${te('it.clickDel')}</span>` : ''}`);
    pg.on('click', e => { if (DRAFT && DRAFT.mode === 'del') removeZone(zi); else onMapClick(e); });
    pg.addTo(ui.dlayer);
  });
  DRAFT.icons.forEach((ic, ii) => {
    const mk = icMarker(ic[0], ic[1], ic[2], 'draft', `<b>${te('it.k.' + ic[0])}</b>${DRAFT.mode === 'del' ? `<span>${te('it.clickDel')}</span>` : ''}`);
    mk.on('click', () => { if (DRAFT && DRAFT.mode === 'del') { DRAFT.icons.splice(ii, 1); drawDraft(); renderCard(); } });
    mk.addTo(ui.dlayer);
  });
}
function removeZone(zi) {
  const z = DRAFT.view[zi]; if (!z) return;
  DRAFT.zones = DRAFT.zones.filter(s => { const [cx, cy] = D.centroid(s.p); return !D.inPoly(cx, cy, z.p); });
  DRAFT.view.splice(zi, 1);
  drawDraft(); renderCard();
}
function onMapClick(e) {
  if (!DRAFT || DRAFT.mode !== 'add') return;
  const p = xy(e.latlng);
  DRAFT.icons.push([DRAFT.addKind, Math.round(p.x), Math.round(p.y), -1]);
  drawDraft(); renderCard();
}
function setMode(m) {
  DRAFT.mode = DRAFT.mode === m ? '' : m;
  ui.map.getContainer().classList.toggle('adding', DRAFT.mode === 'add' || DRAFT.mode === 'pick');
  ui.el.querySelector('.it-view').classList.toggle('deleting', DRAFT.mode === 'del');
  hint(DRAFT.mode === 'add' ? t('it.addHint', { k: t('it.k.' + DRAFT.addKind) }) : DRAFT.mode === 'del' ? t('it.delHint') : DRAFT.mode === 'pick' ? t('it.pickHint') : '');
  drawOverlay(); drawDraft(); renderCard();
}
async function cancelImport() {
  if (DRAFT && (DRAFT.icons.length || (DRAFT.view || []).length)) {
    const ok = await ctx.ask({ title: t('it.cancelQ'), text: t('it.cancelT'), ok: t('it.cancelOk'), danger: true });
    if (!ok) return;
  }
  endDraft();
}
function endDraft() {
  if (DRAFT && DRAFT.cur && DRAFT.cur.url) URL.revokeObjectURL(DRAFT.cur.url);
  DRAFT = null;
  if (!ui) return;
  hint('');
  ui.map.getContainer().classList.remove('adding');
  ui.el.querySelector('.it-view').classList.remove('deleting');
  drawOverlay(); drawDraft(); drawGroups(); renderBar(); renderCard();
}
function draftCounts() {
  const k = {}; DRAFT.icons.forEach(i => { k[i[0]] = (k[i[0]] || 0) + 1; });
  const zs = DRAFT.view || [];
  return { k, zones: zs.length, def: zs.reduce((a, z) => a + z.n, 0) };
}
// nom proposé : région au centre de ce qui a été trouvé, puis date et heure
function defaultName() {
  const pts = [...(DRAFT.view || []).flatMap(z => z.p), ...DRAFT.icons.map(i => [i[1], i[2]])];
  const [cx, cy] = pts.length ? D.centroid(pts) : [0, 0];
  const reg = ctx.regionAt(cx, cy) || t('it.title');
  const d = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(Date.now());
  return `${reg} · ${d}`;
}
async function share() {
  const C = draftCounts();
  if (!C.zones && !DRAFT.icons.length) { ctx.toast(t('it.nothing'), 'err'); return; }
  const mine = shown().filter(g => canEdit(g) && !String(g.id).startsWith('tmp'));
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox it-share" role="dialog" aria-modal="true" aria-labelledby="itst"><div class="in">
    <h3 id="itst">${te('it.shareQ')}</h3>
    <p>${te('it.shareT')}</p>
    <p class="it-sum">${C.zones ? `<span><i class="it-hz"></i>${te('it.zonesN', { n: C.zones, d: nf(C.def) })}</span>` : ''}${KINDS.filter(k => C.k[k]).map(k => `<span>${iconSvg(k)}${C.k[k]}</span>`).join('')}</p>
    <label class="field"><span>${te('it.dest')}</span><select id="itdest"><option value="">${te('it.destNew')}</option>${mine.map(g => `<option value="${esc(g.id)}">${esc(t('it.destAdd', { n: g.name }))}</option>`).join('')}</select></label>
    <label class="field" id="itnamef"><span>${te('it.name')}</span><input class="minput" id="itname" maxlength="60" value="${esc(defaultName())}"></label>
    <div class="macts"><button class="btn ghost" data-a="0">${te('it.notYet')}</button><button class="btn brass" data-a="1">${te('it.shareOk')}</button></div></div></div>`;
  document.body.appendChild(w);
  const dest = $('#itdest', w), nm = $('#itname', w);
  dest.addEventListener('change', () => { $('#itnamef', w).hidden = !!dest.value; });
  nm.focus(); nm.select();
  const res = await new Promise(r => {
    const done = v => { w.remove(); r(v); };
    w.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a === '1' ? { into: dest.value, name: nm.value.trim() } : null); else if (e.target === w) done(null); });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter' && e.target === nm) done({ into: dest.value, name: nm.value.trim() }); });
  });
  if (!res) return;
  if (!res.into && !res.name) res.name = defaultName();
  const body = { z: (DRAFT.view || []).map(z => ({ n: z.n, p: flat(z.p) })), i: DRAFT.icons.map(i => [i[0], Math.round(i[1]), Math.round(i[2])]), caps: Math.max(1, DRAFT.n), war: warN() };
  // affiché tout de suite : groupe provisoire dans la liste, brouillon fermé ; remis si le script refuse
  const saved = DRAFT, tmpId = 'tmp' + Date.now().toString(36);
  const before = DATA ? JSON.parse(JSON.stringify(DATA.groups)) : [];
  if (!DATA) DATA = { groups: [], v: '', at: 0, off: 0 };
  if (res.into) { const g = DATA.groups.find(x => x.id === res.into); if (g) { g.z = g.z.concat(body.z); g.i = g.i.concat(body.i); g.caps += body.caps; g.upd = now(); } }
  else DATA.groups.push({ id: tmpId, name: res.name.slice(0, 60), by: me(), at: now(), upd: now(), war: warN(), caps: body.caps, z: body.z, i: body.i, mine: true });
  DRAFT = null; WG++;
  hint(''); ui.map.getContainer().classList.remove('adding'); ui.el.querySelector('.it-view').classList.remove('deleting');
  drawOverlay(); drawDraft(); drawGroups(); renderBar(); renderCard();
  try {
    const g = await call('intelSave', { ...body, into: res.into || '', name: res.name });
    if (DATA) { DATA.groups = DATA.groups.filter(x => x.id !== tmpId && x.id !== g.id); DATA.groups.push(g); }
    FOCUS = g.id;
    if (saved.cur && saved.cur.url) URL.revokeObjectURL(saved.cur.url);
    ctx.toast(t(res.into ? 'it.added' : 'it.shared'));
  } catch (e) {
    if (DATA) DATA.groups = before;
    DRAFT = saved; DRAFT.mode = '';
    ctx.toast(ctx.errText(e), 'err');
  } finally {
    WG++;
    if (ui) { drawOverlay(); drawDraft(); drawGroups(); renderBar(); renderCard(); }
    setTimeout(() => load_(true).catch(() => {}), 50);
  }
}

/* ---------- fiche : import en cours ---------- */
function stepper(k) {
  const S = ['place', 'detect', 'check'], i = S.indexOf(k === 'busy' ? 'detect' : k);
  return `<ol class="it-steps">${S.map((s, j) => `<li class="${j < i ? 'done' : j === i ? 'on' : ''}"><i>${j < i ? SV.check : j + 1}</i><span>${te('it.step.' + s)}</span></li>`).join('')}</ol>`;
}
function renderDraft(box) {
  const st = DRAFT.step, c = DRAFT.cur;
  const head = `<div class="card-h"><div class="ctop"><span class="ctype">${te('it.kicker')} <span class="it-alpha">${te('it.alpha')}</span></span><button class="icon-btn close" id="itx" aria-label="${te('it.cancel')}" title="${te('it.cancel')}">${SV.close}</button></div>
    <div class="chead"><div><h2 class="cname">${te(st === 'check' ? 'it.checkTitle' : DRAFT.n ? 'it.importMore' : 'it.importT')}</h2>${DRAFT.n ? `<p class="creg">${te('it.nCaps', { n: DRAFT.n })}</p>` : ''}</div></div></div>`;
  let body = '';
  if (st === 'pick') {
    body = `${stepper('place')}<div class="it-pickbox"><p>${te('it.pickT')}</p>
      <button class="btn brass full" id="itchoose">${te('it.choose')}<span class="ok">${SV.image}</span></button>
      <p class="it-muted">${te('it.pasteT')}</p></div>
      <button class="link it-notelink" id="itnote2">${SV.info}<span>${te('it.noteBtn')}</span></button>
      ${DRAFT.n ? `<button class="btn ghost full" id="itback">${SV.back}<span>${te('it.backCheck')}</span></button>` : ''}`;
  } else if (st === 'place') {
    body = `${stepper('place')}<p class="it-lead">${te('it.placeT')}</p>
      <div class="cblock it-tools">
        <p class="lbl">${te('it.opacity')}</p><input type="range" id="itop" min="0.15" max="1" step="0.05" value="${c.op}" aria-label="${te('it.opacity')}">
        <p class="lbl">${te('it.size')}</p>
        <div class="it-row"><button class="btn ghost" id="itsm" aria-label="${te('it.smaller')}">${SV.minus}</button><button class="btn ghost" id="itbg" aria-label="${te('it.bigger')}">${SV.plus}</button>
          <button class="btn ghost" id="itsm2">−1 %</button><button class="btn ghost" id="itbg2">+1 %</button></div>
      </div>
      <p class="it-muted">${te('it.placeTip')}</p>
      <button class="btn brass full" id="itnext">${te('it.next')}<span class="ok">${SV.check}</span></button>
      <button class="link" id="itother">${te('it.otherImg')}</button>`;
  } else if (st === 'detect' || st === 'busy') {
    const col = colorOf();
    body = `${stepper('detect')}<p class="it-lead">${te('it.detectT')}</p>
      <div class="it-cols" role="radiogroup" aria-label="${te('it.color')}">
        ${['green', 'red'].map(k => `<button class="it-col${DRAFT.color === k ? ' on' : ''}" data-col="${k}" role="radio" aria-checked="${DRAFT.color === k}"><i style="background:${swatch(D.PRESETS[k])}"></i>${te('it.col.' + k)}</button>`).join('')}
        <button class="it-col${DRAFT.color === 'pick' ? ' on' : ''}${DRAFT.mode === 'pick' ? ' armed' : ''}" data-col="pick" role="radio" aria-checked="${DRAFT.color === 'pick'}">${DRAFT.pick ? `<i style="background:${swatch(DRAFT.pick)}"></i>` : SV.pick}${te('it.col.pick')}</button>
      </div>
      <p class="it-muted">${te('it.colorT')}</p>
      <label class="field it-tol"><span>${te('it.tol')}</span><input type="range" id="ittol" min="0.6" max="1.5" step="0.05" value="${DRAFT.tol}"><span class="it-tolk"><small>${te('it.tolLo')}</small><small>${te('it.tolHi')}</small></span></label>
      <button class="btn brass full" id="itrun" ${st === 'busy' ? 'disabled' : ''}>${te(st === 'busy' ? 'it.running' : 'it.run')}<span class="ok">${SV.check}</span></button>
      <button class="btn ghost full" id="itreplace">${SV.back}<span>${te('it.replace')}</span></button>`;
    void col;
  } else if (st === 'check') {
    const C = draftCounts();
    body = `${stepper('check')}
      <div class="cblock it-found"><p class="lbl">${te('it.found')}</p>
        <div class="it-fz"><i class="it-hz"></i><b>${te('it.zonesN', { n: C.zones, d: nf(C.def) })}</b></div>
        <div class="it-fk">${KINDS.map(k => `<span class="${C.k[k] ? '' : 'zero'}" title="${te('it.k.' + k)}">${iconSvg(k)}<b>${C.k[k] || 0}</b><small>${te('it.k.' + k)}</small></span>`).join('')}</div>
      </div>
      <p class="it-lead">${te('it.checkT')}</p>
      <div class="it-row it-modes">
        <button class="btn ghost${DRAFT.mode === 'del' ? ' on' : ''}" id="itdel" aria-pressed="${DRAFT.mode === 'del'}">${SV.erase}<span>${te('it.del')}</span></button>
        <button class="btn ghost${DRAFT.mode === 'add' ? ' on' : ''}" id="itadd" aria-pressed="${DRAFT.mode === 'add'}">${SV.plus}<span>${te('it.add')}</span></button>
      </div>
      ${DRAFT.mode === 'add' ? `<div class="it-pal" role="radiogroup" aria-label="${te('it.add')}">${KINDS.map(k => `<button class="${DRAFT.addKind === k ? 'on' : ''}" data-k="${k}" role="radio" aria-checked="${DRAFT.addKind === k}" title="${te('it.k.' + k)}">${iconSvg(k)}<small>${te('it.k.' + k)}</small></button>`).join('')}</div>` : ''}
      <label class="it-sw"><input type="checkbox" id="itshow" ${DRAFT.show ? 'checked' : ''}> ${te('it.showImg')}</label>
      ${DRAFT.show && c ? `<input type="range" id="itop" min="0.15" max="1" step="0.05" value="${c.op}" aria-label="${te('it.opacity')}">` : ''}
      <button class="btn brass full" id="itshare">${te('it.share')}<span class="ok">${SV.check}</span></button>
      <div class="it-row"><button class="btn ghost" id="itredo">${SV.redo}<span>${te('it.redo')}</span></button><button class="btn ghost" id="itmore">${SV.image}<span>${te('it.more')}</span></button></div>`;
  }
  box.innerHTML = ctx.demoBar() + head + body + `<button class="link it-cancel" id="itcancel">${te('it.cancelImport')}</button>`;
  const on_ = (id, f, ev = 'click') => { const el = $('#' + id, box); if (el) el.addEventListener(ev, f); };
  on_('itx', cancelImport); on_('itcancel', cancelImport);
  on_('itchoose', () => $('#itfile').click());
  on_('itother', () => $('#itfile').click());
  on_('itreplace', () => { DRAFT.step = 'place'; DRAFT.mode = ''; hint(''); drawOverlay(); renderCard(); });
  on_('itnote2', showNote);
  on_('itback', () => { DRAFT.step = 'check'; DRAFT.show = !!DRAFT.cur; drawOverlay(); renderCard(); });
  on_('itop', e => { if (DRAFT.cur) { DRAFT.cur.op = +e.target.value; if (ui.ov) ui.ov.setOpacity(DRAFT.cur.op); } }, 'input');
  on_('itsm', () => scaleBy(1 / 1.05)); on_('itbg', () => scaleBy(1.05)); on_('itsm2', () => scaleBy(1 / 1.01)); on_('itbg2', () => scaleBy(1.01));
  on_('itnext', () => { DRAFT.step = 'detect'; drawOverlay(); renderCard(); });
  $$('[data-col]', box).forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.col;
    if (k === 'pick') { setMode('pick'); return; }
    DRAFT.color = k; if (DRAFT.mode === 'pick') setMode('pick'); else renderCard();
  }));
  on_('ittol', e => { DRAFT.tol = +e.target.value; }, 'input');
  on_('itrun', runDetect);
  on_('itdel', () => setMode('del'));
  on_('itadd', () => setMode('add'));
  $$('[data-k]', box).forEach(b => b.addEventListener('click', () => { DRAFT.addKind = b.dataset.k; hint(t('it.addHint', { k: t('it.k.' + DRAFT.addKind) })); renderCard(); }));
  on_('itshow', e => { DRAFT.show = e.target.checked; drawOverlay(); renderCard(); }, 'change');
  on_('itshare', () => { if (DRAFT.mode) setMode(DRAFT.mode); share(); });
  on_('itredo', () => { DRAFT.step = 'detect'; DRAFT.show = true; if (DRAFT.mode) setMode(DRAFT.mode); drawOverlay(); renderCard(); });
  on_('itmore', () => { if (DRAFT.mode) setMode(DRAFT.mode); DRAFT.step = 'pick'; renderCard(); $('#itfile').click(); });
}

function onKey(e) {
  if (!ui || $('.modal') || (e.target.closest && e.target.closest('input,textarea,select'))) return;
  if (e.key === 'Escape') {
    if (DRAFT && DRAFT.mode) { setMode(DRAFT.mode); return; }
    if (FOCUS) { FOCUS = ''; drawGroups(); renderCard(); }
    return;
  }
  if (!DRAFT || DRAFT.step !== 'place' || !DRAFT.cur) return;
  const c = DRAFT.cur, st = e.shiftKey ? 10 : 1, px = st * Math.pow(2, ctx.meta.maxZoom - ui.map.getZoom());
  const mv = { ArrowLeft: [-px, 0], ArrowRight: [px, 0], ArrowUp: [0, -px], ArrowDown: [0, px] }[e.key];
  if (mv) { e.preventDefault(); c.x0 += mv[0]; c.y0 += mv[1]; drawOverlay(); return; }
  if (e.key === '+' || e.key === '=') { e.preventDefault(); scaleBy(e.shiftKey ? 1.05 : 1.01); }
  if (e.key === '-') { e.preventDefault(); scaleBy(e.shiftKey ? 1 / 1.05 : 1 / 1.01); }
}
