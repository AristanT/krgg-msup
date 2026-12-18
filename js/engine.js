// Carte Engine Room (groupe Build, demande d'Ari du 18 décembre 2026) : comme la carte de consommation (MSUP), mais pour le
// carburant des Engine Rooms des bunkers. Une icône par Engine Room (fusionnables), état selon les heures restantes (seuils plus
// courts que les MSUP : js/engcalc.js), fiche avec le niveau du réservoir (ou « Plein »), le carburant (diesel, essence, charbon,
// ligne électrique), la conso calculée d'après ce qu'elle alimente (valeurs du jeu, data/engine.json) et corrigeable à la main,
// les tirs par jour des superstructures. Dépôts de carburant posés par les admins. Or et confettis au-delà de 5 jours.
// Données : Worker Cloudflare krgg-api (actions er*, worker/src/engine.js) ; démo : js/engine-demo.js.
import { t, lang, dur, locale } from './i18n.js';
import { call, isMock, snap } from './api.js';
import * as W from './warapi.js';
import * as EC from './engcalc.js';
import { mock as demoCall } from './engine-demo.js';
import { burst, shower } from './confetti.js';

const STATUSES = ['gold', 'dark', 'green', 'orange', 'red', 'empty'];
const SC = { gold: '#e3ae35', dark: '#5b37b0', green: '#a879ff', orange: '#f5c518', red: '#f0463a', empty: '#9aa1aa' };
const CAT_ICON = { bases: 'TownBaseTier1', indus: 'Factory', logi: 'StorageFacility', res: 'Salvage', def: 'Fort' };
const HIDEK = 'krgg.er.hide', GOLDK = 'krgg.er.gold', SNAPK = 'er';
const SYNC_PAGE = 30e3, SYNC_HOME = 60e3;
const ICON = 'img/types/engineroom.png', DEPOT = 'img/fuel.png';
// éclair de la ligne électrique (même trait que les icônes du site)
const BOLT = '<svg viewBox="0 0 24 24"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/></svg>';

let ctx = null;   // fonctions de l'app (js/app.js) : toast, ask, errText, meta, tiles, regionAt, phone, now, I, cardHead, okBtn, closeBtn…
let D = null, DP = null;
const E = {
  list: [], pts: [], recent: [], v: '', war: null, loaded: false, at: 0, hist: null,
  hide: Object.assign({ fuels: [], statuses: [], api: [] }, load(HIDEK, {})),
  map: null, mlayer: null, plyr: null, apiLayer: null, markers: new Map(), pmarkers: new Map(), tip: null,
  card: null, sel: new Set(), mode: null, moveIds: null, ghost: null, view: null, el: null, statsEl: null,
  pend: 0, gen: 0, syncing: null, again: false, gold: null
};

/* ---------- outils ---------- */
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const now = () => ctx.now();
const nf = v => ctx.nf(v), nf1 = v => ctx.nf1(v);
// petites consos (garnisons : quelques centièmes de litre par heure) : 2 chiffres significatifs sous 1
const nfr = v => { const a = Math.abs(v); return new Intl.NumberFormat(locale(), a > 0 && a < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 1 }).format(v); };
const isTmp = id => String(id).startsWith('tmp');
const byId = id => E.list.find(e => e.id === id);
const canManage = e => ctx.isAdmin() || !!(e && e.mine);
const hoursLeft = e => D ? EC.hoursLeft(D, e, now()) : 0;
const statusOf = e => D ? EC.statusOf(D, e, now()) : 'empty';
const isLong = e => D ? EC.isLong(D, e, now()) : false;
const est = e => D ? EC.estLevel(D, e, now()) : 0;
const posKey = e => e.x + ',' + e.y;
const urgent = (a, b) => (hoursLeft(a) - hoursLeft(b)) || a.name.localeCompare(b.name);
const visible = (e, st) => !E.hide.fuels.includes(e.fuel) && !E.hide.statuses.includes(st);
const apiVisible = it => !E.hide.api.includes(W.catOf(it.t));
const ll = (x, y) => E.map.unproject([x, y], ctx.meta().maxZoom);
const xy = p => E.map.project(p, ctx.meta().maxZoom);
const L10 = v => (Array.isArray(v) ? v[{ fr: 1, zh: 2 }[lang()] || 0] || v[0] : '');
// nom affiché : « Engine Room » (choix d'Ari pour l'onglet ; le jeu dit « Générateur » en français), 发电机室 en chinois
export const erName = () => t('er.addShort');
// niveau ou quantité avec son unité (L, charbon)
const qty = (v, fuel) => fuel === 'coal' ? t('er.u.coal', { n: nf(v) }) : t('er.u.L', { n: nf(v) });
const perH = (v, fuel) => fuel === 'coal' ? t('er.u.coalH', { n: nfr(v) }) : t('er.u.LH', { n: nfr(v) });
const fuelName = f => f === 'grid' ? t('er.f.grid') : D && D.items[f] ? L10(D.items[f].nom) : f;
// case d'une icône du jeu (img/engine.png, cases de 64 px, 8 par ligne) affichée à la taille s
function sprite(i, s = 24) {
  if (i === undefined || i === null) return '';
  const rows = Math.ceil((maxIcon() + 1) / 8);
  return `background-image:url(img/engine.png);background-position:${-(i % 8) * s}px ${-Math.floor(i / 8) * s}px;background-size:${8 * s}px ${rows * s}px;background-repeat:no-repeat`;
}
let MAXI = -1;
function maxIcon() {
  if (MAXI >= 0 || !D) return Math.max(MAXI, 0);
  const all = [D.er.i, ...D.conso.map(g => g.i), ...D.super.map(s => s.i), ...Object.values(D.items).map(x => x.i)].filter(x => typeof x === 'number');
  MAXI = Math.max(0, ...all);
  return MAXI;
}
const fuelIco = (f, s = 24) => f === 'grid' ? `<span class="eico bolt" style="width:${s}px;height:${s}px">${BOLT}</span>` : `<span class="eico" style="width:${s}px;height:${s}px;${sprite(D && D.items[f] ? D.items[f].i : null, s)}"></span>`;
const iconOf = (k, s = 24) => {
  const o = D ? [...D.conso, ...D.super].find(x => x.k === k) : null;
  return `<span class="eico" style="width:${s}px;height:${s}px;${sprite(o ? o.i : null, s)}"></span>`;
};
function leftText(e) {
  if (!e.updatedAt) return t('left.never');
  const h = hoursLeft(e);
  return h === Infinity ? (e.fuel === 'grid' ? t('er.left.grid') : t('left.inf')) : h <= 0 ? t('left.empty') : dur(h);
}
function whenText(e) {
  const h = hoursLeft(e);
  if (!e.updatedAt || h === Infinity) return '';
  const at = now() + h * 36e5;
  return h > 0 ? t('card.emptyAt', { d: ctx.fdate(at) }) : t('card.emptySince', { d: ctx.fdate(at) });
}
// jauge : part du réservoir encore pleine (100 L, 200 charbon)
function gauge(e) {
  const cap = EC.capOf(D, e.fuel), p = !e.updatedAt ? 0 : e.fuel === 'grid' ? 100 : cap ? Math.max(0, Math.min(100, est(e) / cap * 100)) : 0;
  return `<span class="gauge" data-g="${esc(e.id)}" aria-hidden="true"><i style="width:${p.toFixed(1)}%"></i></span>`;
}

/* ---------- données ---------- */
export function init(c) { ctx = c; }
export function loadData() {
  if (!DP) DP = fetch('data/engine.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('data'); return r.json(); }).then(d => (D = d)).catch(e => { DP = null; throw e; });
  return DP;
}
const ecall = (a, p = {}) => isMock() ? demoCall(a, p, { meta: ctx.meta(), user: ctx.user() }) : call(a, p);
async function write(a, p) {
  E.gen++; E.pend++; ctx.pend(1);
  try { return await ecall(a, p); } finally { E.pend--; ctx.pend(-1); }
}
// données gardées dans le navigateur : affichées tout de suite à l'ouverture
export function prime() {
  const o = snap.get(SNAPK);
  if (o && !E.loaded) { got(o.d, true); }
  loadData().then(() => { if (E.loaded) redraw(); }).catch(() => {});
  return sync();
}
function got(d, cached) {
  if (!cached) E.at = Date.now();
  E.war = d.war || E.war;
  if (d.same) return;
  E.v = d.v || '';
  E.list = d.eng || []; E.pts = d.pts || []; E.recent = d.recent || [];
  E.loaded = true;
  if (!cached) snap.set(SNAPK, { now: d.now, war: E.war, v: E.v, eng: E.list.filter(e => !isTmp(e.id)), pts: E.pts, recent: E.recent });
  goldCheck();
}
export function sync() {
  if (E.syncing) { E.again = true; return E.syncing; }
  const gen = E.gen;
  E.syncing = ecall('erList', E.v ? { v: E.v } : {}).then(d => {
    if (E.pend || gen !== E.gen) { E.again = true; return; }   // une saisie est partie pendant la synchro : la refaire après
    got(d, false); redraw();
  }).catch(() => {}).finally(() => {
    E.syncing = null;
    if (E.again && !E.pend) { E.again = false; sync(); }
  });
  return E.syncing;
}
function upsert(e) { const i = E.list.findIndex(x => x.id === e.id); if (i >= 0) E.list[i] = e; else E.list.push(e); goldCheck(); }
function drop(id) { E.list = E.list.filter(x => x.id !== id); }
// tout ce qui dépend des données : carte, fiche, statistiques, accueil
function redraw() {
  if (!D) return;
  const pg = ctx.page();
  if (pg === 'engine' && E.map) {
    updateMarkers(); updatePoints(); renderDepotList();
    // lien direct (?focus=) ouvert avant l'arrivée des données
    if (E.want) { const id = E.want; E.want = null; if (byId(id)) { focus(id, false); return; } }
    if (E.card && E.card.k === 'er') {
      const ids = E.card.ids.filter(byId), live = !E.mode && $('#cardin .cmem') && cardIdle();
      if (!ids.length) closeCard();
      else if (live && (ids.length < E.card.ids.length || E.card.sig !== cardSig(ids.map(byId)))) openCard(ids, false);
      else refreshCard();
    }
  } else if (pg === 'estats' && E.statsEl) renderStats();
  else if (pg === 'home') ctx.homeRefresh();
}
// toutes les 30 s (app.js) : comptes à rebours, synchro sur la carte, les statistiques et l'accueil
export function tick() {
  const pg = ctx.page(), age = Date.now() - E.at, seen = document.visibilityState === 'visible' && (!ctx.idle() || age > 2 * 60e3 - 5e3);
  if (seen && (pg === 'engine' || pg === 'estats') && age > SYNC_PAGE - 2e3) sync();
  else if (seen && pg === 'home' && age > SYNC_HOME - 2e3) sync();
  if (pg === 'engine' && E.map) { updateMarkers(); refreshCard(); }
  goldCheck();
}

/* ---------- or : plus de 5 jours, fêté une fois par navigateur (comme la carte MSUP) ---------- */
function goldCheck() {
  if (!D || !E.loaded) return;
  const key = isMock() ? GOLDK + '.demo' : GOLDK;
  const cur = E.list.filter(e => !isTmp(e.id) && statusOf(e) === 'gold').map(e => e.id);
  const was = load(key, null);
  try { localStorage.setItem(key, JSON.stringify(cur)); } catch (e) { /* stockage plein */ }
  if (!was) return;
  const fresh = cur.filter(id => !was.includes(id));
  if (fresh.length) celebrate(fresh.map(byId).filter(Boolean));
}
function celebrate(list) {
  if (!list.length) return;
  ctx.toast(list.length > 1 ? t('er.goldN', { n: list.length }) : t('er.gold1', { s: list[0].name }), 'gold');
  const calm = document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) return;
  if (ctx.page() === 'engine' && E.map && list.length === 1) {
    const mk = markerOf(list[0].id);
    if (mk && E.map.getBounds().contains(mk.getLatLng())) {
      const el = mk.getElement(), m = el && $('.mk', el);
      if (m) { m.classList.remove('gnew'); void m.offsetWidth; m.classList.add('gnew'); }
      const r = el ? el.getBoundingClientRect() : null;
      if (r) { burst(r.left + 19, r.top + 19); return; }
    }
  }
  shower();
}

/* ---------- page de la carte ---------- */
export function mount(el, query = {}) {
  E.el = el;
  el.innerHTML = `<div class="mapview" id="mapview"><div id="map"></div>
    <div class="mapbar" id="mapbar" role="toolbar" aria-label="${te('map.filters')}"></div>
    <div class="pop" id="pop" hidden></div>
    <div class="hint" id="hint" hidden></div>
    <aside class="card" id="card" hidden><div class="in" id="cardin"></div></aside></div>`;
  if (query.status && STATUSES.includes(query.status)) E.hide.statuses = STATUSES.filter(k => k !== query.status);
  loadData().then(() => {
    if (E.el !== el) return;
    initMap(); renderTools(); updateMarkers(); updatePoints();
    ctx.loadApi().then(() => { if (E.apiLayer) E.apiLayer.redraw(); counts(); }).catch(() => {});
    if (query.focus) { if (byId(query.focus)) focus(query.focus, false); else E.want = query.focus; }
    if (E.go) { const g = E.go; E.go = null; goTo(g); }
  }).catch(() => { el.innerHTML = `<div class="wrap"><p class="empty">${te('er.dataErr')}</p></div>`; });
  if (!E.loaded || Date.now() - E.at > 5e3) sync();
}
export function unmount() {
  if (E.map) {
    E.view = { c: E.map.getCenter(), z: E.map.getZoom() };
    E.map.remove();
  }
  E.map = null; E.mlayer = null; E.plyr = null; E.apiLayer = null; E.tip = null; E.markers.clear(); E.pmarkers.clear();
  E.card = null; E.sel = new Set(); E.mode = null; E.moveIds = null; E.ghost = null; E.el = null; E.statsEl = null; E.want = null;
}
// Échap : menu des filtres, puis mode en cours (pose, déplacement), puis fiche
export function escape() {
  const pop = $('#pop');
  if (pop && !pop.hidden) closePop(); else if (E.mode) cancelMode(); else if (E.card) closeCard();
}
export function resize() { if (E.map) setTimeout(() => E.map && E.map.invalidateSize(), 220); }

// zoom : 3 niveaux de plus que la carte MSUP (tuiles du niveau 7 agrandies) pour séparer les Engine Rooms d'un même bunker ;
// à partir du niveau NEAR, icônes compactes (classe near sur #map, conso dans l'info-bulle)
const ZOOM_MORE = 3, NEAR = 8;
function initMap() {
  const m = ctx.meta(), tiles = ctx.tiles(), zmax = m.maxZoom + ZOOM_MORE;
  const map = E.map = L.map('map', { crs: L.CRS.Simple, minZoom: 2, maxZoom: zmax, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 120, attributionControl: false, zoomControl: false });
  const b = L.latLngBounds(map.unproject([0, m.height], m.maxZoom), map.unproject([m.width, 0], m.maxZoom));
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const Tiles = L.TileLayer.extend({ getTileUrl(c) { const z = this._getZoomForUrl(), col = tiles && tiles[z] && tiles[z][c.x]; return col && col.includes(c.y) ? L.TileLayer.prototype.getTileUrl.call(this, c) : BLANK; } });
  new Tiles('tiles/{z}/{x}/{y}.webp', { tileSize: m.tileSize, noWrap: true, bounds: b, maxNativeZoom: m.maxZoom, maxZoom: zmax, errorTileUrl: BLANK, keepBuffer: 3 }).addTo(map);
  map.setMaxBounds(b.pad(.12));
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  const pad = !ctx.phone() ? { paddingTopLeft: [ctx.rail() ? 24 : 110, 96], paddingBottomRight: [24, 24] } : { paddingTopLeft: [10, 60] };
  const pts = E.list.map(e => ll(e.x, e.y));
  if (E.view) map.setView(E.view.c, E.view.z);
  else if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(.3), { ...pad, maxZoom: 5 });
  else map.fitBounds(b, pad);
  L.layerGroup(m.regions.map(r => L.marker(ll(r.cx, r.cy), { icon: L.divIcon({ className: 'rl', html: `<span>${esc(r.name)}</span>`, iconSize: null }), interactive: false, keyboard: false }))).addTo(map);
  E.apiLayer = W.makeLayer(m.maxZoom, { items: ctx.apiItems, visible: apiVisible, mark: () => null }).addTo(map);
  E.mlayer = L.layerGroup().addTo(map);
  E.plyr = L.layerGroup().addTo(map);
  const far = () => { const z = map.getZoom(), el = $('#map'); if (el) { el.classList.toggle('far', z <= 3); el.classList.toggle('labels', z >= 4); el.classList.toggle('names', z >= 5); el.classList.toggle('near', z >= NEAR); el.dataset.z = z; } };
  map.on('zoomend', far); far();
  map.on('click', onMapClick);
  map.on('mousemove', onHover);
  map.on('mouseout', () => hover(null));
}
let hoverRaf = 0;
function pickApi(latlng) {
  const items = ctx.apiItems();
  if (!items.length || !E.map) return null;
  const p = xy(latlng), z = E.map.getZoom(), k = Math.pow(2, ctx.meta().maxZoom - z);
  return W.hitTest(items, apiVisible, p.x, p.y, (W.iconSize(z) / 2 + 3) * k);
}
function onHover(e) { if (hoverRaf) return; hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; hover(E.mode ? null : pickApi(e.latlng)); }); }
function hover(it) {
  const el = $('#map'); if (!el || !E.map) return;
  el.classList.toggle('pick', false);
  if (!it) { if (E.tip) { E.tip.remove(); E.tip = null; } return; }
  if (!E.tip) E.tip = L.tooltip({ direction: 'top', offset: [0, -10], className: 'tip api' });
  E.tip.setLatLng(ll(it.x, it.y)).setContent(`<b>${esc(W.nameOf(it.t, lang()))}</b><span>${esc(ctx.teamName(it.team))}</span>`);
  if (!E.map.hasLayer(E.tip)) E.tip.addTo(E.map);
}

/* ---------- icônes ---------- */
// structures affichées, regroupées par position ; celles qu'on déplace forment leur propre icône
function mapGroups() {
  const g = new Map();
  for (const e of E.list) {
    if (!visible(e, statusOf(e)) && !E.sel.has(e.id)) continue;
    const k = E.moveIds && E.moveIds.includes(e.id) ? 'mv' : posKey(e);
    if (g.has(k)) g.get(k).push(e); else g.set(k, [e]);
  }
  return [...g.values()].map(a => a.sort(urgent));
}
function together(id) {
  const e = byId(id); if (!e) return [];
  return E.list.filter(x => posKey(x) === posKey(e) && (x.id === id || E.sel.has(x.id) || visible(x, statusOf(x)))).map(x => x.id);
}
const markerOf = id => [...E.markers.values()].find(m => m._ids && m._ids.includes(id));
// conso affichée sur l'icône : carburant par heure (additionné s'ils brûlent tous le même), éclair pour la ligne électrique
function pinText(g) {
  if (g.every(e => e.fuel === 'grid')) return BOLT;
  const units = new Set(g.filter(e => e.fuel !== 'grid').map(e => EC.unitOf(e.fuel)));
  if (units.size > 1) return '–';
  const r = g.reduce((a, e) => a + EC.fuelRate(D, e), 0), f = g.find(e => e.fuel !== 'grid').fuel;
  return r ? esc(nfr(r) + (f === 'coal' ? '/h' : ' L/h')) : '–';
}
function icon(g, sel) {
  const e = g[0], st = statusOf(e), n = g.length;
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19],
    html: `<div class="mk er s-${st}${e.updatedAt ? ' known' : ''}${isLong(e) ? ' long' : ''}${sel ? ' sel' : ''}"><span class="pin"><span class="pic"><img src="${ICON}" alt="">${fuelIco(e.fuel, 14).replace('class="eico', 'class="eico fu')}</span><span class="erate">${pinText(g)}</span></span>${n > 1 ? `<span class="cnt">${n}</span>` : ''}<span class="lab">${esc(g.map(x => x.name).join(' · '))}</span></div>` });
}
const tipHTML = g => g.map(e => `<div class="ti"><b>${esc(e.name)}</b><span>${esc(leftText(e))}${e.fuel !== 'grid' && EC.fuelRate(D, e) ? ', ' + esc(perH(EC.fuelRate(D, e), e.fuel)) : ''}</span></div>`).join('');
function updateMarkers() {
  if (!E.map || !D) return;
  const seen = new Set();
  for (const g of mapGroups()) {
    const e = g[0], st = statusOf(e), ids = g.map(x => x.id), mid = [...ids].sort().join('+'), sel = ids.some(id => E.sel.has(id));
    const key = [st, e.fuel, sel, !!e.updatedAt, isLong(e), g.map(x => x.name + ':' + x.fuel + ':' + EC.fuelRate(D, x).toFixed(3)).join('|')].join('|');
    seen.add(mid);
    let mk = E.markers.get(mid);
    if (!mk) {
      mk = L.marker(ll(e.x, e.y), { icon: icon(g, sel), riseOnHover: true, alt: e.name });
      mk.bindTooltip('', { direction: 'top', offset: [0, -20], className: 'tip' });
      mk.on('click', ev => markerClick(mk, ev));
      mk.on('contextmenu', () => markerPick(mk));
      mk.on('dragend', () => moved(mk));
      mk._k = key; mk.addTo(E.mlayer); E.markers.set(mid, mk);
    } else {
      if (mk._k !== key) { mk.setIcon(icon(g, sel)); mk._k = key; }
      if (!mk._mv) mk.setLatLng(ll(e.x, e.y));
    }
    mk._ids = ids;
    mk.setZIndexOffset(sel ? 1000 : st === 'red' ? 400 : st === 'empty' ? 300 : 0);
    mk.setTooltipContent(tipHTML(g));
  }
  for (const [k, mk] of E.markers) if (!seen.has(k)) { mk.remove(); E.markers.delete(k); }
  if ($('#mapbar')) counts();
}
const justPicked = mk => Date.now() - (mk._pickT || 0) < 400;
function markerPick(mk) { if (E.mode || justPicked(mk)) return; mk._pickT = Date.now(); pickMore(mk._ids); }
function markerClick(mk, ev) {
  if (E.mode || justPicked(mk)) return;
  const o = ev && ev.originalEvent;
  if (o && (o.ctrlKey || o.metaKey)) markerPick(mk); else openCard(mk._ids);
}
function pickMore(ids) {
  const cur = E.card && E.card.k === 'er' ? E.card.ids : [];
  const next = ids.every(id => cur.includes(id)) ? cur.filter(id => !ids.includes(id)) : [...cur, ...ids.filter(id => !cur.includes(id))];
  if (next.length) openCard(next, false); else closeCard();
}
// dépôts de carburant (admins)
function pIcon(p, sel) {
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19], html: `<div class="rk fd${sel ? ' sel' : ''}"><img src="${DEPOT}" alt=""><span class="lab">${esc(p.name)}</span></div>` });
}
function updatePoints() {
  if (!E.map) return;
  const seen = new Set();
  for (const p of E.pts) {
    seen.add(p.id);
    const sel = !!(E.card && E.card.k === 'depot' && E.card.id === p.id), key = [p.name, sel, p.x, p.y].join('|');
    let mk = E.pmarkers.get(p.id);
    if (!mk) {
      mk = L.marker(ll(p.x, p.y), { icon: pIcon(p, sel), riseOnHover: true, alt: p.name, zIndexOffset: 200 });
      mk.on('click', () => { if (!E.mode) openDepotCard(p.id); });
      mk.on('dragend', () => movedDepot(p.id));
      mk._k = key; mk.addTo(E.plyr); E.pmarkers.set(p.id, mk);
    } else if (mk._k !== key) {
      mk.setIcon(pIcon(p, sel)); mk._k = key;
      if (E.mode !== 'moveDepot') mk.setLatLng(ll(p.x, p.y));
    }
  }
  for (const [id, mk] of E.pmarkers) if (!seen.has(id)) { mk.remove(); E.pmarkers.delete(id); }
}

/* ---------- filtres ---------- */
function renderTools() {
  const box = $('#mapbar'); if (!box) return;
  box.innerHTML = `<button class="mchip" id="fall">${te('map.all')}</button>
    ${STATUSES.map(k => `<button class="mchip s-${k}" data-st="${k}"><span class="mini"></span>${te('er.st.' + k)}<b></b></button>`).join('')}
    <button class="mchip" data-pop="fuels" aria-haspopup="true" aria-expanded="false">${ctx.I.filter}${te('er.fuels')}</button>
    <button class="mchip" data-pop="api" aria-haspopup="true" aria-expanded="false"><img src="img/api/TownBaseTier1.png" alt="">${te('map.apiShort')}</button>
    <button class="mchip" data-pop="dep" aria-haspopup="true" aria-expanded="false"><img src="${DEPOT}" alt="">${te('er.depots')}</button>`;
  $('#fall').addEventListener('click', () => { E.hide = { fuels: [], statuses: [], api: [] }; saveHide(); });
  $$('[data-st]', box).forEach(b => b.addEventListener('click', () => toggleHide('statuses', b.dataset.st)));
  $$('[data-pop]', box).forEach(b => b.addEventListener('click', () => openPop(b.dataset.pop, b)));
  counts();
}
function openPop(kind, btn) {
  const pop = $('#pop'), view = $('#mapview'), bar = $('#mapbar'); if (!pop) return;
  const again = !pop.hidden && pop.dataset.kind === kind;
  closePop();
  if (again) return;
  pop.dataset.kind = kind;
  pop.innerHTML = kind === 'fuels' ? `<h4>${te('er.fuels')}</h4>${EC.FUELS.map(k => `<button class="chip" data-fu="${k}">${fuelIco(k)}<span>${esc(fuelName(k))}</span><b></b></button>`).join('')}`
    : kind === 'api' ? `<h4>${te('map.api')}</h4>${W.CATS.map(k => `<button class="chip" data-api="${k}"><img src="img/api/${CAT_ICON[k]}.png" alt=""><span>${te('cat.' + k)}</span><b></b></button>`).join('')}`
    : `<h4>${te('er.depots')}</h4><div class="rlist" id="dlist"></div>`;
  $$('[data-fu]', pop).forEach(b => b.addEventListener('click', () => toggleHide('fuels', b.dataset.fu)));
  $$('[data-api]', pop).forEach(b => b.addEventListener('click', () => toggleHide('api', b.dataset.api)));
  pop.hidden = false;
  const card = $('#card'), lim = (card && !card.hidden && !ctx.phone() ? card.offsetLeft : view.clientWidth) - 8;
  pop.style.left = Math.max(8, Math.min(bar.offsetLeft + btn.offsetLeft, lim - pop.offsetWidth)) + 'px';
  pop.style.top = (bar.offsetTop + btn.offsetTop + btn.offsetHeight + 8) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  counts(); renderDepotList();
}
function closePop() {
  const pop = $('#pop'); if (!pop || pop.hidden) return;
  pop.hidden = true; pop.dataset.kind = '';
  $$('[data-pop]').forEach(b => b.setAttribute('aria-expanded', 'false'));
}
function renderDepotList() {
  const box = $('#dlist'); if (!box) return;
  const list = [...E.pts].sort((a, b) => a.name.localeCompare(b.name));
  box.innerHTML = list.length ? list.map(p => `<button class="ritem fd" data-pid="${esc(p.id)}"><img src="${DEPOT}" alt=""><span><b>${esc(p.name)}</b><small>${esc(p.region)}</small></span></button>`).join('')
    : `<p class="empty">${te('er.dep.none')}</p>`;
  $$('[data-pid]', box).forEach(b => b.addEventListener('click', () => { const p = E.pts.find(x => x.id === b.dataset.pid); closePop(); if (p) focusDepot(p); }));
}
function toggleHide(kind, k) { const a = E.hide[kind]; E.hide[kind] = a.includes(k) ? a.filter(x => x !== k) : [...a, k]; saveHide(); }
function saveHide() { try { localStorage.setItem(HIDEK, JSON.stringify(E.hide)); } catch (e) { /* rien */ } updateMarkers(); if (E.apiLayer) E.apiLayer.redraw(); counts(); }
function counts() {
  const c = {};
  E.list.forEach(e => { const st = statusOf(e); c[st] = (c[st] || 0) + 1; c['f_' + e.fuel] = (c['f_' + e.fuel] || 0) + 1; });
  ctx.apiItems().forEach(it => { const k = 'api_' + W.catOf(it.t); c[k] = (c[k] || 0) + 1; });
  const set = (sel, kind, pre, cp) => $$(sel).forEach(b => { const k = b.dataset[kind], off = E.hide[pre].includes(k); b.classList.toggle('off', off); b.setAttribute('aria-pressed', !off); const n = $('b', b); if (n) n.textContent = c[cp + k] || 0; });
  set('[data-st]', 'st', 'statuses', ''); set('[data-fu]', 'fu', 'fuels', 'f_'); set('[data-api]', 'api', 'api', 'api_');
  const all = $('#fall'); if (all) all.classList.toggle('on', !E.hide.fuels.length && !E.hide.statuses.length && !E.hide.api.length);
  $$('[data-pop]').forEach(b => b.classList.toggle('filtered', b.dataset.pop === 'fuels' ? E.hide.fuels.length > 0 : b.dataset.pop === 'api' ? E.hide.api.length > 0 : false));
}
// anim false : ouverture de la page par un lien direct (pas d'animation de zoom, que Leaflet finirait après un changement de page)
export function focus(id, anim = true) {
  const e = byId(id); if (!e || !E.map) return;
  E.map.setView(ll(e.x, e.y), Math.max(E.map.getZoom(), 5), { animate: anim });
  openCard(id);
}
function focusDepot(p) {
  if (!E.map) return;
  E.map.setView(ll(p.x, p.y), Math.max(E.map.getZoom(), 5));
  openDepotCard(p.id);
}
function onMapClick(ev) {
  closePop();
  if (E.mode === 'add' || E.mode === 'addDepot') {
    const p = xy(ev.latlng), region = ctx.regionAt(p.x, p.y);
    if (!region) { ctx.toast(t('map.outside'), 'err'); return; }
    if (E.mode === 'add') openCreate(Math.round(p.x), Math.round(p.y), region);
    else openCreateDepot(Math.round(p.x), Math.round(p.y), region);
    return;
  }
  if (E.mode) return;
  if (E.card) closeCard();
}
function hint(text) {
  const h = $('#hint'); if (!h) return;
  if (!text) { h.hidden = true; return; }
  h.innerHTML = `<span>${esc(text)}</span><button class="btn" id="hcancel">${te('map.cancel')}</button>`;
  h.hidden = false;
  $('#hcancel').addEventListener('click', cancelMode);
}
// boutons de la barre du haut (app.js, renderActs) : Engine Room pour tous, dépôt pour les admins
export function startAdd() { if (!E.map) return; startMode('add', t('er.addHint')); }
export function startAddDepot() { if (!E.map) return; startMode('addDepot', t('er.dep.addHint')); }
function startMode(mode, text) { closeCard(); E.mode = mode; $('#map').classList.add('adding'); hint(text); }
function cancelMode() {
  const wasMove = E.mode === 'move';
  if (wasMove) { const mk = E.moveIds && markerOf(E.moveIds[0]); if (mk) { mk.dragging.disable(); mk._mv = false; } }
  if (E.mode === 'moveDepot' && E.card) { const mk = E.pmarkers.get(E.card.id), p = E.pts.find(x => x.id === E.card.id); if (mk) { mk.dragging.disable(); if (p) mk.setLatLng(ll(p.x, p.y)); } }
  if (E.ghost) { E.ghost.remove(); E.ghost = null; }
  const wasCreate = E.mode === 'create' || E.mode === 'createDepot';
  E.mode = null; E.moveIds = null; hint(); if ($('#map')) $('#map').classList.remove('adding');
  if (wasMove) updateMarkers();
  if (wasCreate) closeCard();
}
function ghost(x, y) {
  if (E.ghost) E.ghost.remove();
  E.ghost = L.marker(ll(x, y), { icon: L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 18], html: '<div class="mk ghost"></div>' }), interactive: false }).addTo(E.map);
}

/* ---------- fiches ---------- */
function setCard(c) {
  E.card = c; E.sel = new Set(c && c.k === 'er' ? c.ids : []);
  const card = $('#card');
  if (card) card.hidden = !c;
  closePop();
  const v = $('#mapview'); if (v) v.classList.toggle('carded', !!c);
  updateMarkers(); updatePoints();
}
function keepVisible(p) {
  const card = $('#card');
  if (!ctx.phone() || !E.map || !card || card.hidden) return;
  const top = E.map.getSize().y - card.offsetHeight - 8, y = E.map.latLngToContainerPoint(p).y;
  if (y > top - 40 || y < 40) E.map.panBy([0, y - top / 2], { animate: true });
}
function closeCard() {
  if (E.mode === 'move' || E.mode === 'moveDepot') cancelMode();
  setCard(null);
}
const cardSig = list => list.map(e => [e.id, e.x, e.y, e.name, e.note, e.region, e.mine, e.fuel, e.level, JSON.stringify(e.load), e.manual, e.updatedAt, e.updatedBy, together(e.id).length].join('|')).join('#');
const cardIdle = () => !$$('#cardin input, #cardin textarea').some(i => (i.type !== 'button' && i.value && !i.readOnly && i.dataset.keep !== '1') || i === document.activeElement);
function openCard(ids, pan = true) {
  const list = (Array.isArray(ids) ? ids : together(ids)).map(byId).filter(Boolean);
  if (!list.length || !D) return;
  if (E.mode === 'create' || E.mode === 'createDepot') cancelMode();
  const many = list.length > 1, merged = many && list.every(e => posKey(e) === posKey(list[0]));
  if (merged) list.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  setCard({ k: 'er', ids: list.map(e => e.id) });
  E.card.sig = cardSig(list);
  const p = ll(list[0].x, list[0].y);
  if (pan && E.map && !ctx.phone()) E.map.panInside(p, { paddingTopLeft: [ctx.rail() ? 40 : 130, 110], paddingBottomRight: [440, 60] });
  $('#cardin').innerHTML = (many ? grpHTML(list, merged) : '') + list.map(e => cardHTML(e, many)).join('');
  if (pan) keepVisible(p);
  $('#cclose').addEventListener('click', closeCard);
  if ($('#gmerge')) $('#gmerge').addEventListener('click', () => doMerge(list.map(e => e.id)));
  if ($('#gmove')) $('#gmove').addEventListener('click', () => startMove(E.list.filter(x => posKey(x) === posKey(list[0])).map(x => x.id)));
  $$('#cardin .cmem').forEach(sec => bindCard(sec, sec.dataset.id));
}
function grpHTML(list, merged) {
  const n = list.length, plan = merged ? null : mergePlan(list);
  const all = merged ? E.list.filter(x => posKey(x) === posKey(list[0])) : [];
  const act = merged ? (all.every(canManage) ? `<button class="btn ghost" type="button" id="gmove">${te('er.grp.move')}</button>` : '')
    : plan.err ? `<p class="ferr">${esc(plan.err)}</p>`
    : `<p class="gtxt">${te('er.grp.mergeT', { s: plan.to.name })}</p><button class="btn brass full" type="button" id="gmerge">${te('grp.merge')}<span class="ok">${ctx.I.merge}</span></button>`;
  return `<div class="cgrp"><div class="ctop"><span class="ctype">${ctx.I.merge}${te(merged ? 'er.grp.merged' : 'er.grp.selected', { n })}</span>${ctx.closeBtn()}</div>${act}</div>`;
}
// fusion : une Engine Room qu'on ne peut pas déplacer reste en place et les autres la rejoignent ; sinon l'endroit qui en réunit le plus
function mergePlan(list) {
  const fixed = list.filter(e => !canManage(e)), spots = [...new Set(fixed.map(posKey))];
  if (spots.length > 1) return { err: t('er.grp.fixed', { a: fixed.find(e => posKey(e) === spots[0]).name, b: fixed.find(e => posKey(e) === spots[1]).name }) };
  let to = fixed[0];
  if (!to) {
    const n = {}; list.forEach(e => { n[posKey(e)] = (n[posKey(e)] || 0) + 1; });
    const best = Math.max(...Object.values(n)); to = list.find(e => n[posKey(e)] === best);
  }
  return { to, go: list.filter(e => posKey(e) !== posKey(to)) };
}
async function doMerge(ids) {
  if (ids.some(isTmp)) { ctx.toast(t('sync.saving')); return; }
  const plan = mergePlan(ids.map(byId).filter(Boolean));
  if (plan.err) { ctx.toast(plan.err, 'err'); return; }
  const b = $('#gmerge'); if (b) b.disabled = true;
  const run = moveAll(plan.go.map(e => e.id), plan.to.x, plan.to.y, plan.to.region);
  openCard(plan.to.id, false);
  try { await run; ctx.toast(t('er.grp.done')); } catch (x) { ctx.toast(ctx.errText(x), 'err'); sync(); openCard(plan.to.id, false); }
}
async function moveAll(ids, x, y, region) {
  const prev = ids.map(byId).filter(Boolean);
  prev.forEach(e => upsert({ ...e, x, y, region }));
  updateMarkers();
  try {
    const r = await write('erMove', ids.length > 1 ? { ids, x, y, region } : { id: ids[0], x, y, region });
    (Array.isArray(r) ? r : [r]).forEach(upsert);
    sync();
  } catch (e) { prev.forEach(upsert); throw e; }
  finally { updateMarkers(); refreshCard(); }
}
// conso : texte (carburant par heure et RP par heure), calculée ou corrigée
function consoLine(e) {
  if (e.fuel === 'grid') return t('er.c.grid', { mw: nf1(D.er.fuels.grid ? D.er.fuels.grid.mw : 0.1) });
  const r = EC.fuelRate(D, e), rp = EC.rpRate(D, e);
  return r ? t(e.manual !== null && e.manual !== undefined ? 'er.c.manual' : 'er.c.calc', { v: perH(r, e.fuel), rp: nfr(rp) }) : t('er.c.none');
}
// détail du calcul : une ligne par type de bunker ou superstructure
function consoRows(e) {
  const c = EC.calc(D, e.load), name = k => { const o = [...D.conso, ...D.super].find(x => x.k === k); return o ? te('er.k.' + k) : k; };
  if (!c.rows.length) return `<p class="cmeta">${te('er.c.nothing')}</p>`;
  return `<ul class="erows">${c.rows.map(r => `<li>${iconOf(r.k, 20)}<span>${r.n ? `${r.n} × ` : ''}${name(r.k)}${r.t !== undefined ? ` <small>${te('er.c.shots', { t: r.t, d: r.d })}</small>` : ''}</span><b>${r.k === 'fire' ? te('er.c.fire') : te('er.c.rp', { v: nfr(r.rp) })}</b></li>`).join('')}</ul>`;
}
function cardHTML(e, many = false) {
  const st = statusOf(e), id = esc(e.id), cap = EC.capOf(D, e.fuel), grid = e.fuel === 'grid';
  const fuelLine = `<p class="cmeta efuel">${fuelIco(e.fuel, 18)}<span>${esc(fuelName(e.fuel))}${grid ? '' : ' · ' + te('er.cap', { v: qty(cap, e.fuel) })}</span></p>`;
  return `<section class="cmem er" data-id="${id}">${ctx.cardHead(esc(erName()), esc(e.name), esc(e.region), `<img class="cpic" src="${ICON}" alt="">`,
      fuelLine + (e.note ? `<p class="cnote">${esc(e.note)}</p>` : '') + (e.createdAt ? `<p class="cmeta">${te('res.by', { who: e.createdBy || '?', d: ctx.fday(e.createdAt) })}</p>` : ''), !many)}
    <div class="cblock s-${st}" data-sc="${id}"><p class="lbl">${te('card.left')}</p>
      <p class="cleft" data-left="${id}">${esc(leftText(e))}</p>${gauge(e)}
      <p class="cwhen" data-when="${id}">${esc(whenText(e))}</p></div>
    ${e.updatedAt && !grid ? `<div class="cboxes"><div class="cbox"><span>${te('card.lastShort')}</span><b>${esc(qty(e.level, e.fuel))}</b><span>${esc(ctx.ago(e.updatedAt))}, ${esc(e.updatedBy || '?')}</span></div>
      <div class="cbox est"><span>${te('card.estShort')}</span><b data-est="${id}">${esc(qty(est(e), e.fuel))}</b><span>${te('er.ofCap', { p: cap ? Math.round(est(e) / cap * 100) : 0 })}</span></div></div>`
      : !e.updatedAt ? `<p class="cmeta">${te('card.never')}</p>` : ''}
    <form class="cform" novalidate autocomplete="off">
      <div class="field"><span>${te('er.fuel')}</span>${fuelPicker(e.fuel)}</div>
      <div class="csec lvsec"${grid ? ' hidden' : ''}><label class="field"><span data-cap>${te('er.level', { u: e.fuel === 'coal' ? t('er.u.coalShort') : t('er.u.LShort'), max: nf(cap) })}</span>
        <div class="lvrow"><input name="level" inputmode="decimal" placeholder="${e.updatedAt && !grid ? esc(nf(est(e))) : '0'}"><button type="button" class="btn ghost full-btn" data-full>${ctx.I.check}<span>${te('er.full')}</span></button></div></label></div>
      <p class="ferr" role="alert"></p>
      ${ctx.okBtn(te('card.save'))}
    </form>
    <div class="csec econso"><p class="lbl">${te('er.conso')}</p><p class="cval${e.manual !== null && e.manual !== undefined ? ' est' : ''}">${esc(consoLine(e))}</p>
      ${grid ? '' : consoRows(e)}${EC.over(D, e) ? `<p class="ferr">${te('er.c.over', { n: nf(EC.prodMax(D)) })}</p>` : ''}
      <button class="btn ghost" type="button" data-a="conso">${ctx.I.pencil}<span>${te('er.c.edit')}</span></button></div>
    ${canManage(e) ? `<div class="cadmin"><button class="btn ghost" type="button" data-a="edit">${te('card.edit')}</button><button class="btn ghost" type="button" data-a="move">${te(together(e.id).length > 1 ? 'grp.split' : 'card.move')}</button><button class="btn danger" type="button" data-a="del">${te('card.delete')}</button></div>` : ''}
    ${many ? '' : `<p class="ctip">${ctx.I.merge}<span class="k">${te('er.grp.tip')}</span><span class="t">${te('er.grp.tipTouch')}</span></p>`}</section>`;
}
function fuelPicker(cur) {
  return `<div class="types fuels" role="radiogroup">${EC.FUELS.map(k => `<button type="button" class="tpick${k === cur ? ' on' : ''}" data-f="${k}" role="radio" aria-checked="${k === cur}">${fuelIco(k)}${esc(fuelName(k))}</button>`).join('')}</div>`;
}
function bindFuel(form, cur, onPick) {
  form.dataset.fuel = cur;
  $$('[data-f]', form).forEach(b => b.addEventListener('click', () => {
    $$('[data-f]', form).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    form.dataset.fuel = b.dataset.f;
    if (onPick) onPick(b.dataset.f);
  }));
}
function bindCard(sec, id) {
  const f = $('form', sec), e = byId(id); if (!e) return;
  bindFuel(f, e.fuel, k => {
    const s = $('.lvsec', f); if (s) s.hidden = k === 'grid';
    const c = $('[data-cap]', f); if (c) c.textContent = t('er.level', { u: k === 'coal' ? t('er.u.coalShort') : t('er.u.LShort'), max: nf(EC.capOf(D, k)) });
    if (k !== e.fuel) { f.level.placeholder = '0'; f.level.dataset.keep = ''; }
  });
  $('[data-full]', f).addEventListener('click', () => saveLevel(f, id, true));
  f.addEventListener('submit', ev => { ev.preventDefault(); saveLevel(f, id, false); });
  $$('[data-a]', sec).forEach(b => b.addEventListener('click', () => {
    if (isTmp(id)) { ctx.toast(t('sync.saving')); return; }
    const a = b.dataset.a;
    if (a === 'edit') editCard(id); else if (a === 'conso') consoCard(id); else if (a === 'move') startMove([id]); else removeEr(id);
  }));
}
function refreshCard() {
  if (!E.card || E.card.k !== 'er' || !$('#card') || $('#card').hidden || !$('#cardin .cmem')) return;
  for (const id of E.card.ids) {
    const e = byId(id); if (!e) continue;
    const st = statusOf(e), q = a => $(`#cardin [${a}="${CSS.escape(id)}"]`);
    $$(`#cardin [data-sc="${CSS.escape(id)}"]`).forEach(el => { STATUSES.forEach(k => el.classList.remove('s-' + k)); el.classList.add('s-' + st); });
    const l = q('data-left'); if (l) l.textContent = leftText(e);
    const w = q('data-when'); if (w) w.textContent = whenText(e);
    const x = q('data-est'); if (x) x.textContent = qty(est(e), e.fuel);
    const g = q('data-g'); if (g) g.outerHTML = gauge(e);
  }
}
function reopen(except) {
  if (!E.card || E.card.k !== 'er') return;
  const vals = {};
  $$('#cardin .cmem').forEach(sec => { if (sec.dataset.id !== except) vals[sec.dataset.id] = [$('[name=level]', sec).value, $('form', sec).dataset.fuel]; });
  openCard(E.card.ids, false);
  $$('#cardin .cmem').forEach(sec => { const v = vals[sec.dataset.id]; if (v) { $('[name=level]', sec).value = v[0]; const b = $(`[data-f="${v[1]}"]`, sec); if (b && v[1] !== byId(sec.dataset.id).fuel) b.click(); } });
}
const clean = v => String(v).replace(/[\s  ']/g, '').replace(',', '.');
// niveau saisi ou « Plein », avec le carburant choisi : affiché tout de suite, remis comme avant si le Worker refuse
async function saveLevel(f, id, full) {
  const err = $('.ferr', f), prev = byId(id); if (!prev) return;
  err.textContent = '';
  const fuel = f.dataset.fuel || prev.fuel, changed = fuel !== prev.fuel, v = clean(f.level.value), cap = EC.capOf(D, fuel);
  if (isTmp(id)) { err.textContent = t('sync.saving'); return; }
  if (fuel !== 'grid' && !full && !v) { err.textContent = t(changed ? 'er.needLevel' : 'card.noChange'); return; }
  if (fuel === 'grid' && !changed) { err.textContent = t('card.noChange'); return; }
  if (fuel !== 'grid' && !full && !(Number(v) >= 0 && Number(v) <= cap)) { err.textContent = t('er.tooMuch', { v: qty(cap, fuel) }); return; }
  const level = fuel === 'grid' ? 0 : full ? cap : Math.round(Number(v) * 100) / 100;
  const next = { ...prev, fuel, level, updatedAt: now(), updatedBy: ctx.user().pseudo };
  upsert(next); ctx.toast(t(full ? 'er.fullDone' : 'card.saved')); reopen(id); updateMarkers();
  try {
    const p = { id, ...(changed ? { fuel } : {}), ...(full ? { full: true } : fuel === 'grid' ? {} : { level: v }) };
    const r = await write('erLevel', p);
    if (byId(id) === next) upsert(r);
    updateMarkers(); refreshCard(); sync();
  } catch (x) {
    if (byId(id) === next) upsert(prev);
    updateMarkers();
    const sec = E.card && E.card.k === 'er' && E.card.ids.includes(id) ? (reopen(id), $(`#cardin .cmem[data-id="${CSS.escape(id)}"]`)) : null;
    if (sec) { $('[name=level]', sec).value = v; $('.ferr', sec).textContent = ctx.errText(x); }
    else ctx.toast(ctx.errText(x), 'err');
  }
}
// pas à pas d'un nombre (bunkers alimentés)
const stepper = (k, v, max = EC.MAX_COUNT) => `<div class="estep" data-k="${k}"><button type="button" class="icon-btn" data-d="-1" aria-label="−">${ctx.I.minus}</button><input name="n_${k}" inputmode="numeric" value="${v || 0}" data-max="${max}" aria-label="${te('er.k.' + k)}"><button type="button" class="icon-btn" data-d="1" aria-label="+">${ctx.I.plus}</button></div>`;
// ce que l'Engine Room alimente : bunkers (nombre), superstructures (tirs et degrés de rotation par jour)
function loadForm(l = {}) {
  const sv = k => (l.s && l.s[k]) || [0, 0];
  return `<div class="eload">${D.conso.map(g => `<div class="erow">${iconOf(g.k, 28)}<span class="en"><b>${te('er.k.' + g.k)}</b><small>${g.evt ? te('er.k.fireT', { v: nf1(g.pm * 60) }) : te(g.nuit ? 'er.k.nightT' : 'er.k.minT', { v: String(g.pm).replace('.', t('er.dec')) })}</small></span>${stepper(g.k, l[g.k])}</div>`).join('')}</div>
    <details class="esup"${l.s ? ' open' : ''}><summary>${te('er.sup')}</summary><p class="cmeta">${te('er.supT')}</p>
      ${D.super.map(s => `<div class="erow sup">${iconOf(s.k, 28)}<span class="en"><b>${te('er.k.' + s.k)}</b><small>${te('er.k.supT', { t: nf(s.tir), d: nf1(s.deg) })}${s.src === 'wiki' ? ' ' + te('er.k.wiki') : ''}</small></span>
        <label class="mini"><span>${te('er.shots')}</span><input name="t_${s.k}" inputmode="numeric" value="${sv(s.k)[0] || ''}" placeholder="0"></label>
        <label class="mini"><span>${te('er.deg')}</span><input name="d_${s.k}" inputmode="numeric" value="${sv(s.k)[1] || ''}" placeholder="0"></label></div>`).join('')}</details>`;
}
function readLoad(f) {
  const o = {}, num = v => Math.max(0, Math.round(Number(clean(v || '0')) || 0));
  D.conso.forEach(g => { const v = num(f['n_' + g.k] && f['n_' + g.k].value); if (v) o[g.k] = v; });
  const s = {};
  D.super.forEach(x => { const a = num(f['t_' + x.k] && f['t_' + x.k].value), b = num(f['d_' + x.k] && f['d_' + x.k].value); if (a || b) s[x.k] = [a, b]; });
  if (Object.keys(s).length) o.s = s;
  return EC.cleanLoad(o);
}
function bindLoad(f, onChange) {
  $$('.estep', f).forEach(st => {
    const inp = $('input', st);
    $$('[data-d]', st).forEach(b => b.addEventListener('click', () => { inp.value = Math.max(0, Math.min(+inp.dataset.max, (Math.round(Number(inp.value)) || 0) + +b.dataset.d)); onChange(); }));
  });
  $$('input', f).forEach(i => i.addEventListener('input', onChange));
}
// fiche « Ce qu'elle alimente » : tout membre, comme la conso des MSUP
function consoCard(id) {
  const e = byId(id); if (!e) return;
  const back = E.card && E.card.k === 'er' ? E.card.ids : [id];
  const manualV = e.manual !== null && e.manual !== undefined && e.fuel !== 'grid' ? Math.round(e.manual * EC.perRp(D, e.fuel) * 100) / 100 : '';
  $('#cardin').innerHTML = `${ctx.cardHead(te('er.c.edit'), esc(e.name), esc(e.region), `<img class="cpic" src="${ICON}" alt="">`)}
    <form class="cform" id="cform" novalidate autocomplete="off">
      <p class="cmeta">${te('er.c.lead')}</p>
      ${loadForm(e.load)}
      <div class="csum" id="csum"></div>
      ${e.fuel === 'grid' ? '' : `<label class="field"><span>${te('er.c.manualL', { u: e.fuel === 'coal' ? t('er.u.coalShort') : t('er.u.LShort') })}</span><input name="manual" inputmode="decimal" value="${manualV === '' ? '' : esc(String(manualV).replace('.', t('er.dec')))}" placeholder="${te('er.c.auto')}"></label>
      <p class="cmeta">${te('er.c.manualT')}</p>`}
      <p class="ferr" id="ferr" role="alert"></p>
      ${ctx.okBtn(te('card.editSave'))}
    </form>`;
  const f = $('#cform');
  const sum = () => {
    const l = readLoad(f), x = { ...e, load: l, manual: null }, r = EC.fuelRate(D, x), rp = EC.rpRate(D, x);
    $('#csum').innerHTML = `<p class="cval">${te('er.c.calcIs', { v: e.fuel === 'grid' ? '–' : perH(r, e.fuel), rp: nfr(rp) })}</p>${EC.over(D, x) ? `<p class="ferr">${te('er.c.over', { n: nf(EC.prodMax(D)) })}</p>` : ''}`;
  };
  bindLoad(f, sum); sum();
  $('#cclose').addEventListener('click', () => openCard(back, false));
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const prev = byId(id); if (!prev) return;
    const load = readLoad(f), mv = f.manual ? clean(f.manual.value) : '';
    if (mv && !(Number(mv) >= 0)) { $('#ferr').textContent = t('err.invalid_number'); return; }
    const manual = mv === '' || prev.fuel === 'grid' ? null : Math.round(Number(mv) / EC.perRp(D, prev.fuel) * 1000) / 1000;
    const next = { ...prev, load, manual, ...(prev.updatedAt && prev.fuel !== 'grid' ? { level: Math.round(est(prev) * 100) / 100, updatedAt: now() } : {}) };
    upsert(next); ctx.toast(t('admin.saved')); openCard(back, false); updateMarkers();
    try {
      const r = await write('erConso', { id, load, manual: manual === null ? '' : manual });
      if (byId(id) === next) upsert(r);
      updateMarkers(); refreshCard(); sync();
    } catch (x) {
      if (byId(id) === next) upsert(prev);
      updateMarkers();
      if (E.card && E.card.k === 'er' && E.card.ids.includes(id) && cardIdle()) openCard(E.card.ids, false);
      ctx.toast(ctx.errText(x), 'err');
    }
  });
}
// nom et note : celui qui l'a posée ou un admin
function editCard(id) {
  const e = byId(id); if (!e) return;
  const back = E.card && E.card.k === 'er' ? E.card.ids : [id];
  $('#cardin').innerHTML = `${ctx.cardHead(te('card.edit'), esc(e.name), esc(e.region), `<img class="cpic" src="${ICON}" alt="">`)}
    <form class="cform" id="eform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(e.name)}" maxlength="60" required></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(e.note)}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      ${ctx.okBtn(te('card.editSave'))}
    </form>`;
  const f = $('#eform');
  $('#cclose').addEventListener('click', () => openCard(back, false));
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const prev = byId(id); if (!prev) return;
    const next = { ...prev, name: f.name.value.trim(), note: f.note.value.trim() };
    upsert(next); ctx.toast(t('admin.saved')); openCard(back, false); updateMarkers();
    try {
      const r = await write('erEdit', { id, name: f.name.value, note: f.note.value });
      if (byId(id) === next) upsert(r);
      updateMarkers(); refreshCard(); sync();
    } catch (x) {
      if (byId(id) === next) upsert(prev);
      updateMarkers();
      if (E.card && E.card.k === 'er' && E.card.ids.includes(id) && cardIdle()) openCard(E.card.ids, false);
      ctx.toast(ctx.errText(x), 'err');
    }
  });
  f.name.focus();
}
function startMove(ids) {
  const e = byId(ids[0]); if (!e) return;
  const txt = ids.length > 1 ? t('er.grp.moveHint') : together(e.id).length > 1 ? t('grp.splitHint', { s: e.name }) : t('map.moveHint');
  E.mode = 'move'; E.moveIds = ids;
  updateMarkers();
  const mk = markerOf(ids[0]);
  if (!mk) { cancelMode(); return; }
  mk._mv = true; mk.dragging.enable(); hint(txt);
}
async function moved(mk) {
  if (E.mode !== 'move' || !mk._mv) return;
  const ids = E.moveIds || [], p = xy(mk.getLatLng()), region = ctx.regionAt(p.x, p.y);
  if (!region) { ctx.toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); E.mode = null; hint();
  const x = Math.round(p.x), y = Math.round(p.y);
  mk._mv = false; E.moveIds = null;
  const run = moveAll(ids, x, y, region);
  openCard(ids[0], false);
  try { await run; ctx.toast(t('card.moved')); }
  catch (er) { ctx.toast(ctx.errText(er), 'err'); sync(); openCard(ids[0], false); }
}
async function removeEr(id) {
  const e = byId(id); if (!e) return;
  if (!await ctx.ask({ title: t('er.deleteQ', { s: e.name }), text: t('er.deleteT'), ok: t('card.delete'), danger: true })) return;
  drop(id);
  const rest = E.card && E.card.k === 'er' ? E.card.ids.filter(x => x !== id && byId(x)) : [];
  if (rest.length) openCard(rest, false); else closeCard();
  updateMarkers();
  ctx.toast(t('er.deleted'));
  try { await write('erDelete', { id }); sync(); }
  catch (x) { if (!byId(id)) upsert(e); updateMarkers(); ctx.toast(ctx.errText(x), 'err'); }
}
// nouvelle Engine Room : nom, carburant, niveau (ou Plein), ce qu'elle alimente, note
function openCreate(x, y, region) {
  setCard({ k: 'create' }); E.mode = 'create'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  $('#cardin').innerHTML = `${ctx.cardHead(esc(erName()), te('er.new'), esc(region), `<img class="cpic" src="${ICON}" alt="">`)}
    <form class="cform" id="nform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" maxlength="60" required placeholder="${te('er.namePh')}"></label>
      <div class="field"><span>${te('er.fuel')}</span>${fuelPicker('diesel')}</div>
      <div class="csec lvsec"><label class="field"><span data-cap>${te('er.level', { u: t('er.u.LShort'), max: nf(EC.capOf(D, 'diesel')) })}</span>
        <div class="lvrow"><input name="level" inputmode="decimal" placeholder="${te('er.levelPh')}"><label class="chk fullchk"><input type="checkbox" name="full"><span>${te('er.full')}</span></label></div></label></div>
      <p class="lbl">${te('er.c.lead')}</p>
      ${loadForm({})}
      <div class="csum" id="nsum"></div>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500"></textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      ${ctx.okBtn(te('er.create'))}
    </form>`;
  const f = $('#nform');
  const sum = () => {
    const x0 = { fuel: f.dataset.fuel, load: readLoad(f), manual: null };
    $('#nsum').innerHTML = x0.fuel === 'grid' ? '' : `<p class="cval">${te('er.c.calcIs', { v: perH(EC.fuelRate(D, x0), x0.fuel), rp: nfr(EC.rpRate(D, x0)) })}</p>`;
  };
  bindFuel(f, 'diesel', k => {
    $('.lvsec', f).hidden = k === 'grid';
    $('[data-cap]', f).textContent = t('er.level', { u: k === 'coal' ? t('er.u.coalShort') : t('er.u.LShort'), max: nf(EC.capOf(D, k)) });
    sum();
  });
  f.full.addEventListener('change', () => { f.level.disabled = f.full.checked; if (f.full.checked) f.level.value = ''; });
  bindLoad(f, sum); sum();
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = $('#ferr'); err.textContent = '';
    if (!f.name.value.trim()) { err.textContent = t('err.invalid_text'); return; }
    const fuel = f.dataset.fuel, cap = EC.capOf(D, fuel), v = clean(f.level.value), full = fuel !== 'grid' && f.full.checked;
    if (fuel !== 'grid' && !full && v && !(Number(v) >= 0 && Number(v) <= cap)) { err.textContent = t('er.tooMuch', { v: qty(cap, fuel) }); return; }
    const load = readLoad(f), lv = fuel !== 'grid' && (full || v !== '');
    const p = { name: f.name.value, note: f.note.value, region, x, y, fuel, load, ...(full ? { full: true } : lv ? { level: v } : {}) };
    const tmp = { id: 'tmp' + Date.now().toString(36), name: p.name.trim(), note: p.note.trim(), region, x, y, fuel, load, manual: null,
      level: full ? cap : lv ? Number(v) : 0, updatedAt: fuel === 'grid' || lv ? now() : 0, updatedBy: fuel === 'grid' || lv ? ctx.user().pseudo : '',
      createdAt: now(), createdBy: ctx.user().pseudo, mine: true };
    upsert(tmp); if (E.ghost) { E.ghost.remove(); E.ghost = null; } E.mode = null; ctx.toast(t('er.created'));
    updateMarkers(); openCard(tmp.id);
    try {
      const r = await write('erCreate', p);
      drop(tmp.id); upsert(r); updateMarkers();
      if (E.card && E.card.k === 'er' && E.card.ids.includes(tmp.id)) openCard(E.card.ids.map(i => (i === tmp.id ? r.id : i)), false);
      sync();
    } catch (x) {
      drop(tmp.id); updateMarkers();
      if (E.card && E.card.k === 'er' && E.card.ids.includes(tmp.id)) closeCard();
      ctx.toast(ctx.errText(x), 'err');
    }
  });
  f.name.focus();
}

/* ---------- dépôts de carburant (admins) ---------- */
function openDepotCard(id) {
  const p = E.pts.find(x => x.id === id); if (!p) return;
  setCard({ k: 'depot', id });
  $('#cardin').innerHTML = `${ctx.cardHead(te('er.dep.title'), esc(p.name), esc(p.region), `<img class="cpic team team-NONE" src="${DEPOT}" alt="">`,
    (p.note ? `<p class="cnote">${esc(p.note)}</p>` : '') + `<p class="cmeta">${te('res.by', { who: p.createdBy || '?', d: p.createdAt ? ctx.fday(p.createdAt) : '?' })}</p>`)}
    ${ctx.isAdmin() ? `<div class="cadmin"><button class="btn ghost" id="dedit">${te('card.edit')}</button><button class="btn ghost" id="dmove">${te('card.move')}</button><button class="btn danger" id="ddel">${te('card.delete')}</button></div>` : ''}`;
  keepVisible(ll(p.x, p.y));
  $('#cclose').addEventListener('click', closeCard);
  if (!ctx.isAdmin()) return;
  $('#dedit').addEventListener('click', () => editDepot(id));
  $('#dmove').addEventListener('click', () => { const mk = E.pmarkers.get(id); if (!mk) return; E.mode = 'moveDepot'; mk.dragging.enable(); hint(t('map.moveHint')); });
  $('#ddel').addEventListener('click', async () => {
    if (!await ctx.ask({ title: t('er.dep.deleteQ', { s: p.name }), ok: t('card.delete'), danger: true })) return;
    try { await write('erPtDelete', { id }); E.pts = E.pts.filter(x => x.id !== id); closeCard(); updatePoints(); renderDepotList(); ctx.toast(t('er.dep.deleted')); sync(); }
    catch (x) { ctx.toast(ctx.errText(x), 'err'); }
  });
}
const upsertPt = p => { const i = E.pts.findIndex(x => x.id === p.id); if (i >= 0) E.pts[i] = p; else E.pts.push(p); };
function depotForm(id, p, label) {
  return `<form class="cform" id="${id}" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(p ? p.name : '')}" maxlength="60" required placeholder="${te('er.dep.namePh')}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(p ? p.note : '')}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>${ctx.okBtn(label)}</form>`;
}
function editDepot(id) {
  const p = E.pts.find(x => x.id === id); if (!p) return;
  $('#cardin').innerHTML = `${ctx.cardHead(te('card.edit'), esc(p.name), esc(p.region), `<img class="cpic team team-NONE" src="${DEPOT}" alt="">`)}${depotForm('dform', p, te('card.editSave'))}`;
  const f = $('#dform');
  $('#cclose').addEventListener('click', () => openDepotCard(id));
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    try { upsertPt(await write('erPtEdit', { id, name: f.name.value, note: f.note.value })); ctx.toast(t('admin.saved')); updatePoints(); renderDepotList(); openDepotCard(id); sync(); }
    catch (x) { $('#ferr').textContent = ctx.errText(x); }
  });
  f.name.focus();
}
async function movedDepot(id) {
  if (E.mode !== 'moveDepot') return;
  const mk = E.pmarkers.get(id), p = xy(mk.getLatLng()), region = ctx.regionAt(p.x, p.y);
  if (!region) { ctx.toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); E.mode = null; hint();
  try { upsertPt(await write('erPtEdit', { id, x: Math.round(p.x), y: Math.round(p.y), region })); ctx.toast(t('card.moved')); updatePoints(); renderDepotList(); openDepotCard(id); sync(); }
  catch (x) { ctx.toast(ctx.errText(x), 'err'); const q = E.pts.find(z => z.id === id); if (q) mk.setLatLng(ll(q.x, q.y)); }
}
function openCreateDepot(x, y, region) {
  setCard({ k: 'create' }); E.mode = 'createDepot'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  $('#cardin').innerHTML = `${ctx.cardHead(te('er.dep.title'), te('er.dep.new'), esc(region), `<img class="cpic team team-NONE" src="${DEPOT}" alt="">`)}${depotForm('ndform', null, te('er.dep.add'))}`;
  const f = $('#ndform');
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const p = await write('erPtCreate', { name: f.name.value, note: f.note.value, region, x, y });
      upsertPt(p); if (E.ghost) { E.ghost.remove(); E.ghost = null; } E.mode = null;
      ctx.toast(t('er.dep.created')); updatePoints(); renderDepotList(); openDepotCard(p.id); sync();
    } catch (x) { $('#ferr').textContent = ctx.errText(x); b.disabled = false; }
  });
  f.name.focus();
}

/* ---------- recherche (barre du haut) ---------- */
export function searchItems() {
  return {
    er: E.list.map(e => ({ k: 'e', id: e.id, n: e.name, sub: erName() + t('sep') + e.region, img: ICON })),
    dep: E.pts.map(p => ({ k: 'd', id: p.id, n: p.name, sub: t('er.dep.title') + t('sep') + p.region, img: DEPOT }))
  };
}
export function goTo(o) {
  if (ctx.page() !== 'engine' || !E.map) { E.go = o; if (ctx.page() !== 'engine') location.hash = '#/engine-room'; return; }
  if (o.k === 'e') focus(o.id);
  else if (o.k === 'd') { const p = E.pts.find(x => x.id === o.id); if (p) focusDepot(p); }
  else { E.map.setView(ll(o.x, o.y), o.k === 'r' ? 4 : 6); }
}

/* ---------- accueil : Engine Rooms à ravitailler en premier ---------- */
const pct = h => (h === Infinity ? 100 : Math.max(0, Math.min(100, h / (EC.TH.green * 2) * 100))).toFixed(1);
export function homeHTML() {
  if (!D || !E.loaded || !E.list.length) return '';
  const list = E.list.map(e => ({ e, h: hoursLeft(e), st: statusOf(e) })).sort((a, b) => a.h - b.h);
  const urg = list.filter(x => x.st === 'red' || x.st === 'empty').length, ok = list.filter(x => ['gold', 'dark', 'green'].includes(x.st)).length;
  const row = x => `<div class="prow s-${x.st}" data-ego="${esc(x.e.id)}" tabindex="0" role="link"><span class="tic s-${x.st}"><img src="${ICON}" alt=""></span><span class="srow"><span><span class="sname">${esc(x.e.name)}</span><span class="sreg">${esc(x.e.region)} · ${esc(fuelName(x.e.fuel))}</span></span></span><span class="pbar"><i><b style="width:${pct(x.h)}%"></b></i><b data-eleft="${esc(x.e.id)}">${esc(leftText(x.e))}</b></span></div>`;
  return `<section class="box hbox"><div class="shead"><div><p>${esc(urg ? t(urg > 1 ? 'er.home.urgN' : 'er.home.urg1', { n: urg }) : t('er.home.ok', { a: ok, b: list.length }))}</p><h2>${te('er.home.title')}</h2></div><a class="link" href="#/engine-room">${te('er.home.all')}</a></div>${list.slice(0, 5).map(row).join('')}</section>`;
}
export function homeBind(root) {
  $$('[data-ego]', root).forEach(el => {
    const go = () => { location.hash = '#/engine-room?focus=' + encodeURIComponent(el.dataset.ego); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
  });
}

/* ---------- statistiques (sous-menu de la carte Engine Room) ---------- */
export async function mountStats(el) {
  E.statsEl = el;
  el.innerHTML = `<div class="wrap stats" id="estats">${E.hist ? '' : '<p class="loading">…</p>'}</div>`;
  ctx.bindTips($('#estats'));
  try { await loadData(); } catch (x) { el.innerHTML = `<div class="wrap"><p class="empty">${te('er.dataErr')}</p></div>`; return; }
  if (!E.loaded) await sync();
  if (E.hist) renderStats();
  try { E.hist = (await ecall('erHistory')).rows; if (E.statsEl === el) renderStats(); }
  catch (x) { ctx.toast(ctx.errText(x), 'err'); }
}
// apports : la 1re saisie d'une Engine Room compte en entier ; ensuite ajouté = saisie − estimation (au-dessus de 2 unités et 2 %) ;
// saisies d'une même personne à moins de 30 min l'une de l'autre : un seul apport (comme les MSUP apportés)
export function supplies(rows) {
  const out = [], seen = new Set(), last = new Map();
  for (const r of rows) {
    const [at, who, id, name, act, before, level, , added, , fuel] = r;
    if (act !== 'level' && act !== 'full') continue;
    let v = added;
    if (!seen.has(id)) { seen.add(id); v = before === null ? level : added; }
    if (v === null || v === undefined) v = 0;
    const k = id + '|' + who, prev = last.get(k);
    if (prev && at - prev.at < 30 * 6e4 && prev.fuel === fuel) { prev.v += v; prev.at = at; continue; }
    if (v > 0) { const o = { at, who, id, name, v, fuel }; out.push(o); last.set(k, o); }
  }
  return out;
}
const rpOf = (v, fuel) => fuel === 'grid' ? 0 : v / (EC.perRp(D, fuel) || 1);
// statistiques : même présentation que celles de la carte MSUP ; les totaux mélangeant les carburants sont en Reserve Power (RP)
function renderStats() {
  const box = $('#estats'); if (!box || !D) return;
  const rows = E.hist || [], T = now(), list = E.list;
  const Lx = list.map(e => { const h = hoursLeft(e), grid = e.fuel === 'grid'; return { e, h, st: statusOf(e), lv: grid ? 0 : est(e), rp: grid ? 0 : rpOf(est(e), e.fuel), c: h > 0 && !grid ? EC.rpRate(D, e) : 0, f: h > 0 && !grid ? EC.fuelRate(D, e) : 0 }; });
  const n = Lx.length, stockRp = Lx.reduce((a, x) => a + x.rp, 0), burn = Lx.reduce((a, x) => a + Math.min(x.c, EC.prodMax(D)), 0), day = burn * 24;
  const sup = supplies(rows), addedRp = sup.reduce((a, s) => a + rpOf(s.v, s.fuel), 0);
  const liq = f => sup.filter(s => s.fuel === f).reduce((a, s) => a + s.v, 0), addL = liq('diesel') + liq('petrol'), addC = liq('coal');
  const tankL = Lx.filter(x => x.e.fuel === 'diesel' || x.e.fuel === 'petrol').reduce((a, x) => a + x.lv, 0), tankC = Lx.filter(x => x.e.fuel === 'coal').reduce((a, x) => a + x.lv, 0);
  const entries = rows.filter(r => r[4] === 'level' || r[4] === 'full' || r[4] === 'conso'), people = new Set(entries.map(r => r[1])).size;
  const cnt = Object.fromEntries(STATUSES.map(k => [k, Lx.filter(x => x.st === k).length]));
  const autoH = burn ? stockRp / burn : Infinity, durI = h => h === Infinity ? '∞' : dur(h);
  const share = v => burn ? Math.round(v / burn * 100) : 0;
  const empty = `<p class="empty">${te('er.s.empty')}</p>`;
  const kp = (label, val, unit, sub) => `<div class="kp"><span>${label}</span><b>${val}${unit ? `<small>${unit}</small>` : ''}</b><em>${sub}</em></div>`;
  const hero = `<section class="sthero"><div><p>${te('stats.heroKicker', { w: ctx.warLabel(), d: ctx.warDay() })}</p>
      <h2>${burn ? te('er.s.heroLine', { rp: nf(day), l: nf(day * EC.perRp(D, 'diesel')) }) : te('er.s.heroIdle')}</h2></div>
    <div class="side"><div><b>${esc(durI(autoH))}</b><span>${te('stats.autonomy')}</span></div><div><b>${te('er.u.L', { n: nf(addL) })}</b><span>${te('er.s.supplied')}</span></div></div></section>`;
  const kpis = `<div class="kpis">
    ${kp(te('er.s.kCount'), nf(n), '', te('er.s.kCountSub', { g: Lx.filter(x => x.e.fuel === 'grid').length }))}
    ${kp(te('er.s.kBurn'), nfr(burn), 'RP/h', te('er.s.kBurnSub', { l: nfr(burn * EC.perRp(D, 'diesel')) }))}
    ${kp(te('er.s.kTank'), nf(tankL), t('er.u.LShort'), te('er.s.kTankSub', { c: nf(tankC) }))}
    ${kp(te('er.s.kSupplied'), nf(addL), t('er.u.LShort'), te('er.s.kSuppliedSub', { c: nf(addC) }))}
    ${kp(te('stats.kUrgent'), nf(cnt.red + cnt.empty), '', te('er.s.kUrgentSub', { n }))}
    ${kp(te('stats.kPeople'), nf(people), '', te('stats.kPeopleSub', { n: nf(entries.length) }))}</div>`;
  const seg = n ? `<div class="seg" role="img" aria-label="${esc(STATUSES.map(k => t('er.st.' + k) + ' ' + cnt[k]).join(', '))}">${STATUSES.filter(k => cnt[k]).map(k => {
      const p = cnt[k] / n * 100;
      return `<i class="s-${k}" style="flex:${cnt[k]} 1 0" tabindex="0" data-tip="${te('er.st.' + k)}" data-tv="${esc(cnt[k] + ' (' + Math.round(p) + ' %)')}">${p >= 12 ? Math.round(p) + ' %' : ''}</i>`;
    }).join('')}</div>
    <table class="stbl"><thead><tr><th>${te('col.state')}</th><th>${te('er.s.colCount')}</th><th>${te('er.s.colBurn')}</th><th>${te('col.share')}</th></tr></thead><tbody>
    ${STATUSES.map(k => { const v = Lx.filter(x => x.st === k).reduce((a, x) => a + x.c, 0); return `<tr><td><span class="lg s-${k}"><i></i>${te('er.st.' + k)}</span></td><td>${cnt[k]}</td><td>${nfr(v)}</td><td>${share(v)} %</td></tr>`; }).join('')}</tbody></table>` : empty;
  // carburants : une case par carburant (comme les types de structure)
  const tiles = EC.FUELS.map(k => {
    const xs = Lx.filter(x => x.e.fuel === k), rp = xs.reduce((a, x) => a + x.c, 0), fh = xs.reduce((a, x) => a + x.f, 0), lv = xs.reduce((a, x) => a + x.lv, 0);
    return `<div class="tt${xs.length ? '' : ' zero'}"><header>${fuelIco(k, 28)}<div><b>${xs.length}</b><span>${esc(fuelName(k))}</span></div></header>
      <dl>${k === 'grid' ? `<dt>${te('er.s.tGrid')}</dt><dd>${te('er.s.tGridV', { mw: nf1(xs.reduce((a, x) => a + Math.min(EC.rpRate(D, x.e), EC.prodMax(D)), 0) * (D.er.fuels.grid ? D.er.fuels.grid.mw : 0.1)) })}</dd>`
        : `<dt>${te('stats.tBurn')}</dt><dd>${esc(perH(fh, k))}</dd><dt>${te('stats.tDay')}</dt><dd>${esc(qty(fh * 24, k))}</dd><dt>${te('stats.tStock')}</dt><dd>${esc(qty(lv, k))}</dd>`}</dl>
      <div class="meter" role="img" aria-label="${te('stats.tShare', { p: share(rp) })}"><b style="width:${share(rp)}%"></b></div><span class="note">${te('stats.tShare', { p: share(rp) })}</span></div>`;
  }).join('');
  const reg = {};
  Lx.forEach(x => {
    const r = reg[x.e.region || '?'] = reg[x.e.region || '?'] || { n: 0, rp: 0, burn: 0, st: Object.fromEntries(STATUSES.map(k => [k, 0])) };
    r.n++; r.rp += x.rp; r.burn += x.c; r.st[x.st]++;
  });
  const regs = Object.entries(reg).sort((a, b) => b[1].burn - a[1].burn || b[1].n - a[1].n);
  const regTable = regs.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>${te('col.region')}</th><th>${te('er.s.colCount')}</th><th>${te('col.state')}</th><th>${te('er.s.colStock')}</th><th>${te('er.s.colBurn')}</th><th>${te('er.s.colDay')}</th><th>${te('col.auto')}</th><th>${te('col.share')}</th></tr></thead><tbody>
    ${regs.map(([name, r]) => `<tr><td>${esc(name)}</td><td>${r.n}</td>
      <td><span class="minis" role="img" aria-label="${esc(STATUSES.filter(k => r.st[k]).map(k => t('er.st.' + k) + ' ' + r.st[k]).join(', '))}">${STATUSES.filter(k => r.st[k]).map(k => `<i class="s-${k}" style="flex:${r.st[k]} 1 0"></i>`).join('')}</span></td>
      <td>${nf(r.rp)}</td><td>${nfr(r.burn)}</td><td>${nf(r.burn * 24)}</td><td>${esc(durI(r.burn ? r.rp / r.burn : Infinity))}</td>
      <td><span class="ibar"><i><b style="width:${share(r.burn)}%"></b></i>${share(r.burn)} %</span></td></tr>`).join('')}</tbody></table></div>` : empty;
  // autonomie : repères aux seuils des Engine Rooms (8, 12, 24 h) et à 48 h ; les 14 plus urgentes, puis celles en or (6 au plus)
  const MAX = EC.TH.gold, byH = [...Lx].filter(x => x.e.updatedAt).sort((a, b) => a.h - b.h), G = [...byH.slice(0, 14), ...byH.slice(14).filter(x => x.st === 'gold').slice(0, 6)];
  const tk = [EC.TH.red, EC.TH.orange, EC.TH.green, 48].map(v => { const p = (v / MAX * 100).toFixed(2); return `linear-gradient(90deg,transparent ${p}%,var(--line) ${p}%,var(--line) calc(${p}% + 1px),transparent calc(${p}% + 1px))`; }).join(',');
  const gantt = G.length ? `<div class="gantt" style="--tk:${tk}">${G.map(x => {
      const w = x.h === Infinity ? 100 : Math.max(0, Math.min(100, x.h / MAX * 100));
      return `<div class="grow2 s-${x.st}"><span class="gl" title="${esc(x.e.name)}"><a href="#/engine-room?focus=${encodeURIComponent(x.e.id)}">${esc(x.e.name)}</a></span><span class="gt"><i style="width:${w.toFixed(1)}%" tabindex="0" data-tip="${esc(x.e.name + t('sep') + x.e.region)}" data-tv="${esc(x.h === Infinity ? t('stats.inf') : leftText(x.e))}"></i></span><span class="gv">${esc(x.h === Infinity ? '∞' : leftText(x.e))}</span></div>`;
    }).join('')}
    <div class="gaxis"><span></span><div>${[0, 24, 48, 72, 96, 120].map(v => `<span style="left:${v / MAX * 100}%;${v === 0 ? 'transform:none' : v === MAX ? 'transform:translateX(-100%)' : ''}">${v ? v + ' h' : '0'}</span>`).join('')}</div><span></span></div></div>` : empty;
  const H = Lx.filter(x => x.c > 0).sort((a, b) => b.c - a.c).slice(0, 8);
  const hungry = H.length ? `<div class="bars">${H.map(x => `<div class="bar${x.st === 'gold' ? ' s-gold' : ''}"><span class="bl">${esc(x.e.name)}<small>${esc(x.e.region)}</small></span><span class="bt"><i style="width:${(x.c / H[0].c * 100).toFixed(1)}%"></i></span><b>${esc(perH(x.f, x.e.fuel))}</b></div>`).join('')}</div>` : empty;
  // carburant apporté par jour (en RP : 1 RP = 0,5 L ou 1 charbon)
  const d0 = new Date(T); d0.setHours(0, 0, 0, 0);
  const war = E.war || {}, ws = war.start ? new Date(war.start) : null; if (ws) ws.setHours(0, 0, 0, 0);
  const nd = Math.max(1, Math.min(21, ws ? Math.round((d0 - ws) / 864e5) + 1 : 14));
  const dayStart = i => { const d = new Date(d0); d.setDate(d.getDate() - (nd - 1 - i)); return d.getTime(); };
  const days = Array.from({ length: nd }, (_, i) => { const a = dayStart(i), b = a + 864e5, s2 = sup.filter(e => e.at >= a && e.at < b); return { a, m: Math.round(s2.reduce((v, e) => v + rpOf(e.v, e.fuel), 0)), l: s2.filter(e => e.fuel !== 'coal').reduce((v, e) => v + e.v, 0), c: s2.filter(e => e.fuel === 'coal').reduce((v, e) => v + e.v, 0), n: entries.filter(r => r[0] >= a && r[0] < b).length }; });
  const dm = Math.max(1, ...days.map(d => d.m)), imax = days.findIndex(d => d.m === dm);
  const dLong = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' }), dNum = new Intl.DateTimeFormat(locale(), { day: 'numeric' });
  const daily = sup.length || entries.length ? `<div class="colchart">${days.map((d, i) => `<div tabindex="0" data-tip="${esc(dLong.format(d.a))}" data-tv="${esc(t('er.s.tipDay', { l: nf(d.l), c: nf(d.c), n: d.n }))}">${(i === imax && d.m) || (i === nd - 1 && d.m) ? `<b>${nf(d.m)}</b>` : ''}<i class="${d.m ? '' : 'zero'}" style="height:${d.m ? Math.max(3, d.m / dm * 100).toFixed(1) : 1}%"></i></div>`).join('')}</div>
    <div class="colx">${days.map((d, i) => `<span>${nd > 14 && i % 2 && i !== nd - 1 ? '' : dNum.format(d.a)}</span>`).join('')}</div>` : empty;
  // quand ravitaille-t-on : jour de la semaine x heure
  const HM = Array.from({ length: 7 }, () => Array(24).fill(0)), fills = rows.filter(r => r[4] === 'level' || r[4] === 'full');
  fills.forEach(r => { const d = new Date(r[0]); HM[(d.getDay() + 6) % 7][d.getHours()]++; });
  const hm = Math.max(1, ...HM.flat()), wdf = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
  const wd = Array.from({ length: 7 }, (_, i) => wdf.format(new Date(2024, 0, 1 + i)));
  const heat = fills.length ? `<div class="heat" role="img" aria-label="${te('stats.heat')}"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="hx">${h % 6 ? '' : h}</span>`).join('')}
    ${HM.map((row, d) => `<span>${esc(wd[d])}</span>${row.map((v, h) => `<i style="--a:${v ? (0.22 + 0.78 * v / hm).toFixed(2) : 0.06}"${v ? ` tabindex="0" data-tip="${esc(wd[d] + ' ' + h + ' h')}" data-tv="${esc(t('er.s.tipHeat', { n: v }))}"` : ''}></i>`).join('')}`).join('')}</div>
    <div class="hscale"><span>${te('stats.less')}</span>${[0.06, 0.35, 0.6, 0.8, 1].map(a => `<i style="--a:${a}"></i>`).join('')}<span>${te('stats.more')}</span></div>` : empty;
  // qui ravitaille le plus (en RP, puis litres et charbon)
  const by = {};
  sup.forEach(s => { const o = by[s.who] = by[s.who] || { rp: 0, l: 0, c: 0, k: 0, last: 0 }; o.rp += rpOf(s.v, s.fuel); o[s.fuel === 'coal' ? 'c' : 'l'] += s.v; o.k++; o.last = Math.max(o.last, s.at); });
  const top = Object.entries(by).sort((a, b) => b[1].rp - a[1].rp), tot = Math.max(1, top.reduce((a, x) => a + x[1].rp, 0));
  const board = top.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>${te('col.member')}</th><th>${te('er.s.colRp')}</th><th>${te('er.s.colL')}</th><th>${te('er.s.colC')}</th><th>${te('col.runs')}</th><th>${te('col.last')}</th><th>${te('col.part')}</th></tr></thead><tbody>
    ${top.slice(0, 10).map(([who, o], i) => `<tr><td><span class="who2"><span class="rk2${i < 3 ? ' top' : ''}">${i + 1}</span>${esc(who)}</span></td><td>${nf(o.rp)}</td><td>${nf(o.l)}</td><td>${nf(o.c)}</td><td>${o.k}</td><td>${esc(ctx.ago(o.last))}</td>
      <td><span class="ibar"><i><b style="width:${(o.rp / tot * 100).toFixed(1)}%"></b></i>${Math.round(o.rp / tot * 100)} %</span></td></tr>`).join('')}</tbody></table></div>` : empty;
  box.innerHTML = `${ctx.demoBar()}${hero}${kpis}
    <section class="box span5"><h3>${te('er.s.state')}</h3><p class="note">${te('er.s.stateNote', { n, a: EC.TH.red, b: EC.TH.orange, c: EC.TH.green, d: EC.TH.gold / 24 })}</p>${seg}</section>
    <section class="box span7"><h3>${te('er.s.byFuel')}</h3><p class="note">${te('er.s.byFuelNote')}</p><div class="ttiles">${tiles}</div></section>
    <section class="box"><h3>${te('stats.byRegion')}</h3><p class="note">${te('er.s.byRegionNote')}</p>${regTable}</section>
    <section class="box span7"><h3>${te('stats.gantt')}</h3><p class="note">${te('er.s.ganttNote', { a: EC.TH.red, b: EC.TH.orange, c: EC.TH.green })}</p>${gantt}</section>
    <section class="box span5"><h3>${te('stats.hungry')}</h3><p class="note">${te('er.s.hungryNote')}</p>${hungry}</section>
    <section class="box span7"><h3>${te('er.s.daily')}</h3><p class="note">${te('er.s.dailyNote')}</p>${daily}</section>
    <section class="box span5"><h3>${te('stats.heat')}</h3><p class="note">${te('er.s.heatNote')}</p>${heat}</section>
    <section class="box"><h3>${te('stats.top')}</h3><p class="note">${te('er.s.topNote')}</p>${board}</section>
    <p class="note snote">${te('er.s.note', { v: D.jeu })}</p>`;
}
export function statsLeave() { E.statsEl = null; }
// heures restantes de la plus urgente : bouton de l'accueil
export const urgentFirst = () => E.list.length ? [...E.list].sort(urgent)[0] : null;
export const loaded = () => E.loaded;
