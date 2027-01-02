// Todolists : craft (Factory, MPF), farm (bmat, emat, hemat, rmat) et déplacements entre les villes des stockpiles.
// Tout membre les voit et les valide ; les admins les créent, les modifient et les suppriment. Tout membre peut aussi créer celle de son
// train (« Déplacer ») depuis la fenêtre du train (js/convoi.js : fromTrain). « Tout valider » : un déplacement entier d'un clic (demande
// d'Ari du 2 janvier 2027), sur la carte et en haut de la todolist ouverte ; sa fenêtre demande qui a aidé (facultatif : un nom, ou tout son
// salon vocal), affiché ensuite avec la todolist et dans les statistiques ; une fois finie, le même bouton annule tout.
import { t, locale } from './i18n.js';
import { call, snap } from './api.js';
import * as SK from './stock.js';
import { makers, orderFor, split } from './couts.js';
import { clean } from './medcalc.js';

const TYPES = ['craft', 'farm', 'move'];
const FARM = ['Cloth:c', 'Explosive:c', 'HeavyExplosive:c', 'Wood:c'];
const TAG = { 'Cloth:c': 'bmat', 'Explosive:c': 'emat', 'HeavyExplosive:c': 'hemat', 'Wood:c': 'rmat' };
const FLATBED = 5000;   // un flatbed (conteneur de ressources) : 5000 de salvage, de soufre ou de composants
const CONTAINER = 60;   // caisses par conteneur de transport
const FAC = 4;          // caisses par commande en Factory
const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  checks: '<svg viewBox="0 0 24 24"><path d="m2.5 12.5 4.5 4.5L16.5 7"/><path d="m11.5 16 1 1L22 7"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M8 5 3.5 9.5 8 14"/><path d="M3.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  voice: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c.4-3.7 3-5.5 6.5-5.5s6.1 1.8 6.5 5.5M16 5.3a3.5 3.5 0 0 1 0 6.4M18.5 14.6c1.8.8 2.8 2.4 3 4.9"/></svg>',
  crate: '<svg viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  calc: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.6 11.5h.01M12 11.5h.01M15.4 11.5h.01M8.6 15h.01M12 15h.01M15.4 15h.01M8.6 18h.01M12 18h3.4"/></svg>',
  all: `<svg class="fill" viewBox="0 0 24 24">${[3.5, 9.75, 16].map(y => [3.5, 9.75, 16].map(x => `<rect x="${x}" y="${y}" width="4.5" height="4.5" rx="1"/>`).join('')).join('')}</svg>`
};
// icônes des types : marteau (craft), pioche (farm), camion (déplacer)
const TI = {
  craft: '<svg viewBox="0 0 24 24"><path d="m4 20 9.5-9.5"/><path d="M12 6.5 15.5 3 21 8.5 17.5 12z"/></svg>',
  farm: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5 16.7 7.3"/><path d="M10 4.3Q18.3 5.7 19.7 14"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5H14V16H2.5zM14 10h4l3.5 3.5V16H14"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>'
};

let ctx = null;              // fonctions de l'app : toast, ask, bindTips, demoBar, onData
let ui = null;               // page affichée : { el }
let DATA = null, DP = null;  // todolists, chargement en cours
let MK = null, CL = null;    // Factory, MPF et raffinerie (couts.json) ; catalogue des objets (stock.json)
const OPEN = new Set();      // objets dépliés (todolist|objet) : gardés quand la page est redessinée
// filtre du haut (all, craft, farm, move, urg), todolist ouverte en grand, filtre de ses objets (all, todo, urg, ok), recherche d'un objet
let FT = (() => { try { return localStorage.getItem('krgg.tdf') || 'all'; } catch (e) { return 'all'; } })(), OL = null, CH = 'all', FQ = '';
// icônes des usines, les mêmes que sur la carte
const FI = { mpf: 'MassProductionFactory', fac: 'Factory' };
const fimg = k => `<img class="td-fi" src="img/api/${FI[k]}.png" alt="" aria-hidden="true">`;

/* ---------- outils ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const nf1 = v => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(v);
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const now = () => Date.now() + (DATA ? DATA.off : 0);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const big = o => o.cat === 'Vehicles' || o.cat === 'Structures';
// véhicule ou structure en crate : la petite boîte orange, sur les cases, les lignes et l'objet ouvert
const crateTag = o => o.crate && big(o) ? `<i class="sk-cr">${SV.crate}</i>` : '';
// objet urgent : étiquette « URGENT » accrochée sous sa case (choix d'Ari, 1er janvier 2027), rien de posé sur l'icône ni sur la boîte
const URG = () => `<i class="td-uw">${te('td.urgent')}</i>`;
const num = v => Math.round(Number(String(v ?? '').replace(/[\s  ]/g, '').replace(',', '.')));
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
// caisses (ou nombre pour un véhicule hors caisse)
const qty = (o, n) => o.crate ? t(n === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(n) }) : '×' + nf(n);
const town = s => s ? SK.scopeName(s) : '?';
// commandes : 9 + 9 -> « 2 × 9 », 4 + 4 + 2 -> « 2 × 4 + 2 »
function orders(list) {
  const out = [];
  for (let i = 0; i < list.length;) { let j = i; while (j < list.length && list[j] === list[i]) j++; out.push(j - i > 1 ? `${j - i} × ${list[i]}` : String(list[i])); i = j; }
  return out.join(' + ');
}
const chunks = (n, size) => Array.from({ length: Math.ceil(n / size) }, (_, i) => Math.min(size, n - i * size));
const mpfMax = o => big(o) ? MK.rules.vehicules : MK.rules.objets;
// ressource de la raffinerie pour un matériau (salvage, soufre, composants) : [code, quantité par unité]
const refOf = o => (MK && MK.ref.get(o.code)) || ['Metal', 1];
const resName = c => MK ? MK.name(c) : c;
function resIcon(c) {
  const i = MK && MK.icon(c);
  return i === undefined || i === null ? '' : `<i class="ci" style="--c:${i % MK.cols};--r:${Math.floor(i / MK.cols)}" aria-hidden="true"></i>`;
}
// farm : caisses entières du matériau, puis ressource à ramener
const farmCrates = (o, n) => Math.ceil(n / (o.q || 1));
const farmRaw = (o, n) => Math.ceil(farmCrates(o, n) * (o.q || 1) * refOf(o)[1]);

/* ---------- données ---------- */
export function init(c) { ctx = c; }
let WG = 0, PW = 0;   // validations affichées avant la réponse du script : un rechargement parti avant est ignoré
const begin = () => { WG++; PW++; }, end = () => { PW = Math.max(0, PW - 1); };
const isTmp = id => String(id).startsWith('tmp');
export function load(force = false) {
  if (DATA && !force && Date.now() - DATA.t < 20000) return Promise.resolve(DATA);
  if (DP) return DP;
  const g = WG;
  DP = Promise.all([SK.catalog(), makers(), call('todoList', DATA && DATA.v ? { v: DATA.v } : {})]).then(([cat, mk, d]) => {
    CL = cat.list; MK = mk; DP = null;
    if (DATA && (g !== WG || PW)) return DATA;   // une saisie est partie entre-temps : ce qu'on affiche est plus récent
    if (d.same && DATA) { DATA.t = Date.now(); DATA.off = d.now - Date.now(); return DATA; }   // rien n'a changé depuis la version v
    DATA = { t: Date.now(), off: d.now - Date.now(), v: String(d.v || ''), admin: !!d.admin, war: d.war || {}, lists: d.lists || [] };
    snap.set('td', d, { off: DATA.off });
    return DATA;
  }).catch(e => { DP = null; throw e; });
  return DP;
}
// ouverture : dernières todolists gardées dans le navigateur, affichées en attendant le script (t = 0 : rechargées tout de suite)
export function prime() {
  const o = snap.get('td');
  if (!o || DATA) return Promise.resolve(false);
  return Promise.all([SK.catalog(), makers()]).then(([cat, mk]) => {
    if (DATA) return false;
    CL = cat.list; MK = mk;
    DATA = { t: 0, off: o.off || 0, v: String(o.d.v || ''), admin: !!o.d.admin, war: o.d.war || {}, lists: o.d.lists || [] };
    return true;
  }).catch(() => false);
}
export const age = () => DATA ? Date.now() - DATA.t : Infinity;
// statistiques des stockpiles : validations des todolists envoyées (terminées comprises), guerre en cours
// [date, pseudo, type, objet, caisses] ; farm : caisses de la ressource obtenue (bmat, emat, hemat, rmat) ; véhicules hors caisse : 0 ;
// déplacement fait à plusieurs : une ligne par personne, à parts égales
export async function statRows() {
  const [cat, mk, d] = await Promise.all([SK.catalog(), makers(), call('todoStats')]);
  if (!MK) MK = mk;
  if (!CL) CL = cat.list;
  return (d.rows || []).flatMap(([at, who, type, key, q, avec]) => {
    const o = SK.item(String(key)), n = Number(q) || 0, l = [who, ...(avec || [])];
    const c = type === 'farm' ? n / ((o.q || 1) * refOf(o)[1]) : o.crate ? n : 0;
    return l.map(p => [Number(at) || 0, clean(p), String(type), String(key), c / l.length]);
  });
}
export function reset() { DATA = null; DP = null; OPEN.clear(); }
const target = (x, l) => x.type === 'farm' ? Number(l.raw) || 0 : Number(l.n) || 0;
const done = (x, l) => (x.done && x.done[l.key]) || 0;
const left = (x, l) => Math.max(0, target(x, l) - done(x, l));
// avancement : chaque ligne pèse sa quantité (caisses, ou ressource à ramener)
function pct(x) {
  let T = 0, D = 0;
  for (const l of x.lines) { const tg = target(x, l); T += tg; D += Math.min(tg, done(x, l)); }
  return T ? D / T : 0;
}
const urgentOf = x => x.state !== 'done' && x.lines.some(l => l.urgent && left(x, l) > 0);
// menu : todolists en cours, et s'il y a de l'urgent
export const count = () => DATA ? DATA.lists.filter(x => x.state === 'open').length : 0;
export const urgent = () => !!DATA && DATA.lists.some(x => x.state === 'open' && urgentOf(x));
// accueil : todolists en cours, urgentes d'abord, avec les objets urgents qui restent à faire
export function watch() {
  if (!DATA) return null;
  return DATA.lists.filter(x => x.state === 'open').map(x => ({ id: x.id, type: x.type, icon: TI[x.type], title: x.title || t('td.type.' + x.type), pct: pct(x), urgent: urgentOf(x), at: x.sentAt || x.createdAt || 0,
    hot: urgentOf(x) ? x.lines.filter(l => l.urgent && left(x, l) > 0).map(l => SK.itemName(SK.item(l.key))) : [] }))
    .sort((a, b) => b.urgent - a.urgent || b.at - a.at);
}
function upsert(x) {
  if (!x || !x.id) return;
  const i = DATA.lists.findIndex(a => a.id === x.id);
  if (i >= 0) DATA.lists[i] = x; else DATA.lists.push(x);
}

/* ---------- page ---------- */
export function mount(el, open) {
  OL = open || null; CH = 'all'; FQ = '';
  ui = { el };
  el.innerHTML = `<div class="wrap td" id="td">${DATA ? '' : '<p class="loading">…</p>'}</div>`;
  if (!el.dataset.tdb) { el.dataset.tdb = '1'; el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit); el.addEventListener('input', onFind); }
  if (ctx.bindTips) ctx.bindTips($('#td', el));
  if (DATA) render();
  refresh();
}
export function unmount() { ui = null; }
export function refresh(force = true) {
  return load(force).then(() => { if (ui) render(); if (ctx.onData) ctx.onData(); })
    .catch(x => { if (ui && !DATA) { const box = $('#td', ui.el); if (box) box.innerHTML = `${ctx.demoBar()}<section class="box"><h3>${te('nav.todo')}</h3><p class="note">${esc(errText(x))}</p></section>`; } else if (ui) ctx.toast(errText(x), 'err'); });
}
export function tick() {
  if (!ui || !DATA) return;
  $$('[data-ago]', ui.el).forEach(el => { el.textContent = ago(+el.dataset.ago); });
}
function render() {
  if (!ui) return;
  const box = $('#td', ui.el); if (!box) return;
  // ne pas effacer un nombre en cours de saisie (la page est redessinée toutes les minutes)
  const typing = document.activeElement && box.contains(document.activeElement) && document.activeElement.matches('.td-f input, .td-qa input, .td-find input') && document.activeElement.value;
  if (typing) return;
  // le script les masquait en les retirant de sa réponse ; avec { same }, la réponse ne bouge plus : masquées ici, même règle (30 min)
  const L = DATA.lists.filter(x => x.state !== 'done' || Date.now() + (DATA.off || 0) - x.doneAt < 30 * 6e4), admin = DATA.admin;
  const seen = L.filter(x => x.state !== 'draft' || admin);
  const top = `${ctx.demoBar()}
    <section class="td-rule"><span class="td-rule-tag">${SV.warn}${te('td.rule')}</span><p>${te('td.ruleT')}</p></section>
    ${tabs(seen)}
    ${admin ? `<div class="td-top"><span class="note">${te('td.faction', { f: t('fac.' + (DATA.war.faction || 'W')) })}</span></div>` : ''}`;
  const one = OL && seen.find(x => x.id === OL);
  if (one) { box.innerHTML = top + full(one); return; }
  OL = null;
  const drafts = admin ? fl(L.filter(x => x.state === 'draft')).sort((a, b) => b.updatedAt - a.updatedAt) : [];
  const open = fl(L.filter(x => x.state !== 'draft')).sort((a, b) => (a.state === 'done') - (b.state === 'done') || urgentOf(b) - urgentOf(a) || (b.sentAt || 0) - (a.sentAt || 0));
  const none = FT === 'all' ? `<section class="box td-empty"><h3>${te('td.none')}</h3><p class="note">${te(admin ? 'td.noneA' : 'td.noneM')}</p></section>` : `<section class="box td-empty"><p class="note">${te('td.fNone')}</p></section>`;
  box.innerHTML = `${top}
    ${drafts.length ? `<h2 class="td-h2">${te('td.drafts')}</h2><div class="td-grid">${drafts.map(sum).join('')}</div>${open.length ? `<h2 class="td-h2">${te('td.current')}</h2>` : ''}` : ''}
    ${open.length ? `<div class="td-grid">${open.map(sum).join('')}</div>` : drafts.length ? '' : none}`;
}

// filtre du haut : par type, ou les urgentes quel que soit leur type
const fl = ls => ls.filter(x => FT === 'all' ? true : FT === 'urg' ? urgentOf(x) : x.type === FT);
function tabs(L) {
  const n = k => k === 'all' ? L.length : k === 'urg' ? L.filter(urgentOf).length : L.filter(x => x.type === k).length;
  const b = (k, ic, lbl) => `<button type="button" class="td-tab k-${k}${FT === k ? ' on' : ''}" data-tf="${k}" aria-pressed="${FT === k}" title="${esc(lbl)}">${ic}<span>${esc(lbl)}</span><b>${n(k)}</b></button>`;
  return `<nav class="td-tabs" aria-label="${te('td.fAria')}">${b('all', SV.all, t('td.fAll'))}${b('craft', TI.craft, t('td.type.craft'))}${b('farm', TI.farm, t('td.type.farm'))}${b('move', TI.move, t('td.type.move'))}<span class="td-sep"></span>${b('urg', SV.warn, t('td.fUrg'))}</nav>`;
}
// état d'un objet : pas commencé, commencé, terminé ; urgent tant qu'il en reste (craft et farm)
const lst = (x, l) => { const tg = target(x, l), d = Math.min(done(x, l), tg); return d >= tg ? 'ok' : d > 0 ? 'go' : 'todo'; };
const urg = (x, l) => !!l.urgent && left(x, l) > 0;
function counts(x) {
  const c = { todo: 0, go: 0, ok: 0, urg: 0 };
  x.lines.forEach(l => { c[lst(x, l)]++; if (urg(x, l)) c.urg++; });
  return c;
}
// validation : qui l'a notée, puis ceux qui ont aidé ; « A et B », « A et 3 autres »
const crew = v => [v.who, ...(v.avec || [])].map(clean);
const liste = l => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(l);
const signed = v => { const l = crew(v); return l.length < 3 ? liste(l) : t('td.andN', { who: l[0], n: nf(l.length - 1) }); };
// tous ceux qui ont fait un déplacement, la plus grosse part d'abord (validation à plusieurs : parts égales)
function team(x) {
  const m = new Map();
  for (const v of x.vals || []) { const l = crew(v); l.forEach(n => m.set(n, (m.get(n) || 0) + v.q / l.length)); }
  return [...m].sort((a, b) => b[1] - a[1]).map(a => a[0]);
}
// en-tête commun : type, badges, titre, trajet ou lieu, note, auteur, avancement, compteurs
function chead(x) {
  const P = pct(x), c = counts(x), w = (n, one, many) => `<span><b>${nf(n)}</b>${te(n === 1 ? one : many)}</span>`;
  let sub = '';
  if (x.type === 'move') {
    const cr = x.lines.filter(l => SK.item(l.key).crate).reduce((a, l) => a + l.n, 0), un = x.lines.filter(l => !SK.item(l.key).crate).reduce((a, l) => a + l.n, 0), k = Math.ceil(cr / CONTAINER);
    sub = `<p class="td-rt">${SV.pin}<b>${esc(town(x.from))}</b>${SV.arrow}<b>${esc(town(x.to))}</b></p>
      <p class="td-ct">${cr ? te(k === 1 ? 'td.cont1' : 'td.contN', { n: nf(cr), c: nf(k) }) : ''}${un ? (cr ? ' · ' : '') + te(un === 1 ? 'td.vehicle1' : 'td.vehicles', { n: nf(un) }) : ''}</p>`;
  }
  if (x.type === 'farm' && x.place) sub = `<p class="td-rt">${SV.pin}<span>${te('td.place', { p: town(x.place) })}</span></p>`;
  return `<header class="td-ch"><div class="td-cb"><span class="td-ty">${TI[x.type]}${te('td.type.' + x.type)}</span>${urgentOf(x) ? `<span class="td-urg">${SV.warn}${te('td.urgent')}</span>` : ''}${x.state === 'draft' ? `<span class="td-dr">${te('td.draft')}</span>` : ''}${x.state === 'done' ? `<span class="td-fin">${SV.check}${te('td.done')}</span>` : ''}</div>
      <h3>${esc(x.title || t('td.type.' + x.type))}</h3>${sub}
      ${x.note ? `<p class="td-note">${esc(x.note)}</p>` : ''}
      <p class="td-meta">${te('td.by', { who: x.by || '?' })} · <span data-ago="${x.sentAt || x.createdAt}">${esc(ago(x.sentAt || x.createdAt))}</span></p>
      ${x.type === 'move' && x.state === 'done' && (x.vals || []).length ? `<p class="td-crew">${SV.people}<span>${te('td.crew', { who: liste(team(x)) })}</span></p>` : ''}
      <div class="td-pg"><span class="td-pb" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(P * 100)}" aria-label="${te('td.progress')}"><i style="width:${(P * 100).toFixed(1)}%"></i></span><b>${Math.round(P * 100)} %</b></div>
      <p class="td-cnt">${w(c.todo + c.go, 'td.cTodo', 'td.cTodo')}${c.urg ? `<span class="u"><b>${nf(c.urg)}</b>${te(c.urg === 1 ? 'td.cUrg1' : 'td.cUrgN')}</span>` : ''}${w(c.ok, 'td.cOk1', 'td.cOkN')}<span class="mu">${te(x.lines.length === 1 ? 'td.cObj1' : 'td.cObjN', { n: nf(x.lines.length) })}</span></p>
    </header>`;
}
function acts(x) {
  const a = [];
  if (x.type === 'craft' && x.state === 'open') a.push(`<button class="btn sm" data-tc="${esc(x.id)}" title="${te('td.costsT')}">${SV.calc}<span>${te('td.costs')}</span></button>`);
  if (DATA.admin) {
    a.push(`<button class="btn sm" data-te="${esc(x.id)}">${SV.pencil}<span>${te('td.edit')}</span></button>`);
    a.push(`<button class="btn sm" data-td="${esc(x.id)}" title="${te('td.del')}" aria-label="${te('td.del')}">${SV.trash}</button>`);
    if (x.state === 'draft') a.push(`<button class="btn sm send" data-ts="${esc(x.id)}">${SV.send}<span>${te('td.send')}</span></button>`);
  }
  return a.length ? `<footer class="td-cf">${a.join('')}</footer>` : '';
}
// déplacement : « Tout valider » tant qu'il en reste ; fini d'un clic, « Annuler la validation » à la même place (la sienne, ou un admin)
const lotOf = x => { const v = (x.vals || []).filter(a => /\.\d+$/.test(a.id) && (a.mine || DATA.admin)).sort((a, b) => b.at - a.at)[0]; return v ? v.id.slice(0, v.id.lastIndexOf('.')) : ''; };
function allBtn(x) {
  if (x.type === 'move' && x.state === 'open') return `<button type="button" class="btn td-va" data-va="${esc(x.id)}">${SV.checks}<span>${te('td.all')}</span></button>`;
  const lot = x.type === 'move' && x.state === 'done' ? lotOf(x) : '';
  return lot ? `<button type="button" class="btn td-va un" data-u="${esc(lot)}">${SV.undo}<span>${te('td.allUndo')}</span></button>` : '';
}
// ce qui reste d'un déplacement : « 72 caisses et 2 véhicules ou structures »
function restOf(x) {
  const n = crate => x.lines.reduce((a, l) => a + (!!SK.item(l.key).crate === crate ? left(x, l) : 0), 0), c = n(true), u = n(false);
  const a = c ? t(c === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(c) }) : '', b = u ? t(u === 1 ? 'td.vehicle1' : 'td.vehicles', { n: nf(u) }) : '';
  return a && b ? t('td.and', { a, b }) : a || b;
}
// grille : une todolist résumée (prochains objets en cases, urgents d'abord) ; « Ouvrir » l'affiche en grand
function sum(x) {
  const nx = x.lines.filter(l => left(x, l) > 0).sort((a, b) => urg(x, b) - urg(x, a)).slice(0, 9);
  const cell = l => { const o = SK.item(l.key), tg = target(x, l), d = Math.min(done(x, l), tg), u = urg(x, l);
    return `<span class="sk-s td-sc${u ? ' urg' : ''}" title="${esc(SK.itemName(o))} · ${nf(d)} / ${nf(tg)}${u ? ' · ' + te('td.urgent') : ''}"><span class="sk-g"><i style="width:${(tg ? d / tg * 100 : 0).toFixed(1)}%"></i></span>${SK.itemIcon(o)}${crateTag(o)}<b>${nf(tg - d)}</b>${u ? URG() : ''}</span>`; };
  return `<article class="td-card t-${x.type}${x.state === 'done' ? ' fin' : ''}" id="tl-${esc(x.id)}">${chead(x)}
    ${nx.length ? `<div class="td-next"><small>${te('td.next')}</small><div>${nx.map(cell).join('')}</div></div>` : `<p class="td-alld">${SV.check}${te('td.allDone')}</p>`}
    <div class="td-bts"><button type="button" class="btn td-open" data-to="${esc(x.id)}">${te('td.open')}<b>${te(x.lines.length === 1 ? 'td.cObj1' : 'td.cObjN', { n: nf(x.lines.length) })}</b>${SV.arrow}</button>${allBtn(x)}</div></article>`;
}
// todolist ouverte en grand : filtres et recherche, colonnes À faire / Commencé / Terminé
function full(x) {
  const c = counts(x);
  const chip = (k, lbl, n) => `<button type="button" class="td-chip${CH === k ? ' on' : ''}${k === 'urg' ? ' u' : ''}" data-tch="${k}" aria-pressed="${CH === k}">${esc(lbl)}<b>${nf(n)}</b></button>`;
  const ks = CH === 'ok' ? ['ok'] : CH === 'all' ? ['todo', 'go', 'ok'] : ['todo', 'go'];
  const pick = l => (CH !== 'urg' || urg(x, l)) && (!FQ || SK.itemName(SK.item(l.key)).toLowerCase().includes(FQ));
  const col = k => { const ls = x.lines.filter(l => lst(x, l) === k && pick(l)).sort((a, b) => urg(x, b) - urg(x, a));
    return `<section class="td-col c-${k}"><h4>${te(k === 'todo' ? 'td.colTodo' : k === 'go' ? 'td.colGo' : 'td.colOk')}<b>${nf(ls.length)}</b></h4>${ls.length ? `<ul class="td-ls td-rows">${ls.map(l => row(x, l)).join('')}</ul>` : `<p class="td-cn">${te('td.colNone')}</p>`}</section>`; };
  return `<article class="td-card td-full t-${x.type}${x.state === 'done' ? ' fin' : ''}" id="tl-${esc(x.id)}">
    <div class="td-tp"><button type="button" class="td-back" data-tb="1">${SV.arrow}<span>${te('td.back')}</span></button>${allBtn(x)}</div>${chead(x)}
    <div class="td-chips">${chip('todo', t('td.chTodo'), c.todo + c.go)}${c.urg ? chip('urg', t('td.chUrg'), c.urg) : ''}${chip('ok', t('td.chOk'), c.ok)}${chip('all', t('td.chAll'), x.lines.length)}
      <label class="td-find">${SV.search}<input value="${esc(FQ)}" placeholder="${te('td.find')}" aria-label="${te('td.find')}" autocomplete="off"></label></div>
    <div class="td-cols n${ks.length}">${ks.map(col).join('')}</div>${acts(x)}</article>`;
}
// un objet en une ligne fine (nom, avancement, validation rapide d'une commande) ; un clic l'ouvre avec tout son détail
function row(x, l) {
  const k = x.id + '|' + l.key, o = SK.item(l.key), nm = SK.itemName(o);
  if (OPEN.has(k)) return (x.type === 'craft' ? lineCraft(x, l) : x.type === 'move' ? lineMove(x, l) : lineFarm(x, l)).replace('<li class="td-l', `<li data-n="${esc(nm.toLowerCase())}" class="td-l`);
  const tg = target(x, l), d = Math.min(done(x, l), tg), s = lst(x, l), rest = left(x, l);
  let q = '';
  if (s === 'ok') q = `<em class="td-rok">${SV.check}</em>`;
  else if (x.type === 'craft' && can(x)) { const w = l.mpf ? 'm' : 'f', n = nextOrder(x, l, w), tip = t('td.quickT', { w: w === 'm' ? 'MPF' : t('td.facShort'), n: qty(o, n) });
    q = `<button type="button" class="td-rv" data-v="${esc(x.id)}" data-l="${esc(l.key)}" data-q="${n}" title="${esc(tip)}" aria-label="${esc(tip)}">${fimg(w === 'm' ? 'mpf' : 'fac')}+${nf(n)}</button>`; }
  return `<li class="td-row s-${s}${urg(x, l) ? ' urg' : ''}" data-n="${esc(nm.toLowerCase())}"><button type="button" class="td-rb" data-tx="${esc(k)}" aria-expanded="false">${SK.itemIcon(o)}${crateTag(o)}<span class="td-rn">${esc(nm)}</span><span class="td-rq">${nf(d)}<small>/ ${nf(tg)}</small></span></button>${q}<button type="button" class="td-rc" data-tx="${esc(k)}" tabindex="-1" aria-hidden="true">${SV.chev}</button></li>`;
}
const can = x => x.state !== 'draft';
// en-tête d'un objet : un clic déplie ses lignes ; replié, un craft garde sa validation rapide (une commande, ou le nombre écrit)
function head(x, l, o, tags, body, quick = '') {
  const tg = target(x, l), d = done(x, l), k = x.id + '|' + l.key, on = OPEN.has(k), id = `tdx-${x.id}-${x.lines.indexOf(l)}`, q = `${nf(Math.min(d, tg))}<small>/ ${nf(tg)}</small>`;
  return `<div class="td-lh"><button type="button" class="td-lt" data-tx="${esc(k)}" aria-expanded="${on}" aria-controls="${esc(id)}">${SK.itemIcon(o)}<span class="td-ln"><b>${crateTag(o)}${esc(SK.itemName(o))}</b>${tags ? `<small>${tags}</small>` : ''}<span class="vh">${nf(Math.min(d, tg))} / ${nf(tg)}</span></span></button>
    ${quick}<button type="button" class="td-le" data-tx="${esc(k)}" tabindex="-1" aria-hidden="true"><span class="td-lq">${q}</span>${SV.chev}</button></div>
    <div class="td-lb"><i style="width:${(tg ? Math.min(1, d / tg) * 100 : 0).toFixed(1)}%"></i></div>
    <div class="td-lx" id="${esc(id)}"${on ? '' : ' hidden'}>${body}</div>`;
}
// prochaine commande à lancer : celle de la liste (une seule usine), sinon une commande pleine de l'usine choisie
function nextOrder(x, l, w) {
  const o = SK.item(l.key), d = done(x, l), rest = left(x, l);
  if (!rest) return 0;
  if (l.mpf !== l.fac) {
    let start = 0;
    for (const n of l.mpf ? split(l.n, mpfMax(o), MK.rules.min) : chunks(l.n, FAC)) { const got = Math.max(0, Math.min(n, d - start)); start += n; if (got < n) return n - got; }
    return rest;
  }
  return w === 'f' ? Math.min(FAC, rest) : split(rest, mpfMax(o), MK.rules.min)[0] || rest;
}
function quickForm(x, l, o) {
  const btn = w => { const n = nextOrder(x, l, w), nm = w === 'm' ? 'MPF' : t('td.facShort'), tip = t('td.quickT', { w: nm, n: qty(o, n) });
    return `<button class="td-v td-vq" data-w="${w}" data-qd="${n}" title="${esc(tip)}" aria-label="${esc(tip)}">${fimg(w === 'm' ? 'mpf' : 'fac')}<span>${esc(nm)}</span></button>`; };
  return `<form class="td-qa" data-v="${esc(x.id)}" data-l="${esc(l.key)}"><input inputmode="numeric" placeholder="${nextOrder(x, l, l.mpf ? 'm' : 'f')}" aria-label="${te('td.quickN')}" autocomplete="off">${l.mpf ? btn('m') : ''}${l.fac ? btn('f') : ''}</form>`;
}
// formulaire de validation : un nombre (caisses lancées, déplacées, ressource ramenée)
const form = (x, l, ph) => `<form class="td-f" data-v="${esc(x.id)}" data-l="${esc(l.key)}"><input inputmode="numeric" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off"><button class="td-v">${te('td.validate')}</button></form>`;
// qui a validé quoi ; chacun peut annuler les siennes, un admin toutes
function vals(x, l, unit = '') {
  const v = (x.vals || []).filter(a => a.line === l.key).sort((a, b) => b.at - a.at);
  if (!v.length) return '';
  return `<div class="td-vs">${v.slice(0, 8).map(a => `<span class="td-vc" title="${esc((a.avec ? liste(crew(a)) + ' · ' : '') + fdate(a.at))}"><b>${esc(signed(a))}</b>+${nf(a.q)}${unit}${a.mine || DATA.admin ? `<button type="button" class="td-x" data-u="${esc(a.id)}" aria-label="${te('td.undo')}" title="${te('td.undo')}">${SV.close}</button>` : ''}</span>`).join('')}${v.length > 8 ? `<small>+${v.length - 8}</small>` : ''}</div>`;
}
function lineCraft(x, l) {
  const o = SK.item(l.key), d = done(x, l), rest = left(x, l);
  const tags = `${l.urgent ? `<span class="td-tag u">${te('td.urgent')}</span>` : ''}${l.mpf ? `<span class="td-tag">${fimg('mpf')}MPF</span>` : ''}${l.fac ? `<span class="td-tag">${fimg('fac')}Factory</span>` : ''}${l.mpf && big(o) ? `<span class="td-tag lt">${te('td.perCrate', { n: MK.per(o.code) })}</span>` : ''}`;
  let body = '';
  if (l.mpf !== l.fac) {
    // une seule usine : une ligne par commande (9 caisses en MPF, 4 en Factory), à valider quand elle est lancée
    const q = l.mpf ? split(l.n, mpfMax(o), MK.rules.min) : chunks(l.n, FAC);
    let start = 0;
    body = `<ol class="td-qs">${q.map((n, i) => {
      const got = Math.max(0, Math.min(n, d - start)); start += n;
      const ok = got >= n;
      const lbl = `${t('td.validate')} · ${t(l.mpf ? 'td.qMpf' : 'td.qFac', { i: i + 1 })}${got ? ' · ' + qty(o, n - got) : ''}`;
      return `<li class="td-qi${ok ? ' ok' : ''}"><span>${te(l.mpf ? 'td.qMpf' : 'td.qFac', { i: i + 1 })}</span><b>${esc(qty(o, n))}</b>${ok ? `<em>${SV.check}</em>` : can(x) ? `<button type="button" class="td-v td-vi" data-v="${esc(x.id)}" data-l="${esc(l.key)}" data-q="${n - got}" title="${esc(lbl)}" aria-label="${esc(lbl)}">${fimg(l.mpf ? 'mpf' : 'fac')}${got ? `<span>${nf(n - got)}</span>` : ''}</button>` : ''}</li>`;
    }).join('')}</ol>`;
  } else body = `<p class="td-both">${te('td.bothT', { m: orders(split(l.n, mpfMax(o), MK.rules.min)), f: orders(chunks(l.n, FAC)) })}</p>`;
  return `<li class="td-l${l.urgent && rest ? ' urg' : ''}${rest ? '' : ' full'}${OPEN.has(x.id + '|' + l.key) ? ' open' : ''}">${head(x, l, o, tags, `${body}${can(x) && rest ? form(x, l, t(l.mpf !== l.fac ? 'td.otherN' : 'td.cratesStarted')) : ''}${vals(x, l)}`, can(x) && rest ? quickForm(x, l, o) : '')}</li>`;
}
function lineMove(x, l) {
  const o = SK.item(l.key), rest = left(x, l);
  const tags = o.crate ? `<span class="td-tag lt">${te('td.contOf', { n: nf1(l.n / CONTAINER) })}</span>` : '';
  return `<li class="td-l${rest ? '' : ' full'}${OPEN.has(x.id + '|' + l.key) ? ' open' : ''}">${head(x, l, o, tags, `${can(x) && rest ? form(x, l, t(o.crate ? 'td.movedN' : 'td.movedU')) : ''}${vals(x, l)}`)}</li>`;
}
function lineFarm(x, l) {
  const o = SK.item(l.key), [res] = refOf(o), raw = target(x, l), rest = left(x, l), fb = raw / FLATBED;
  const tags = `${l.urgent ? `<span class="td-tag u">${te('td.urgent')}</span>` : ''}<span class="td-tag">${esc(TAG[l.key] || '')}</span><span class="td-tag lt">${te('td.farmLine', { n: nf(l.n), tag: TAG[l.key] || '', c: nf(farmCrates(o, l.n)) })}</span>`;
  return `<li class="td-l${l.urgent && rest ? ' urg' : ''}${rest ? '' : ' full'}${OPEN.has(x.id + '|' + l.key) ? ' open' : ''}">${head(x, l, o, tags, `<p class="td-fr">${resIcon(res)}<span>${te(fb === 1 ? 'td.flat1' : 'td.flatN', { n: nf(raw), r: resName(res), f: nf1(fb) })}</span></p>
    ${can(x) && rest ? `${form(x, l, t('td.broughtN', { r: resName(res) }))}<button type="button" class="td-v td-fb" data-fb="${esc(x.id)}" data-l="${esc(l.key)}">${te('td.flatbed', { n: nf(FLATBED) })}</button>` : ''}${vals(x, l)}`)}</li>`;
}

/* ---------- interactions ---------- */
function onClick(e) {
  if (!ui) return;
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tf) { FT = d.tf; OL = null; try { localStorage.setItem('krgg.tdf', FT); } catch (x) { /* stockage bloqué */ } render(); }
  else if (d.to) { OL = d.to; CH = 'all'; FQ = ''; render(); const c = document.getElementById('tl-' + OL); if (c) c.scrollIntoView({ block: 'start' }); }
  else if (d.tb) { const id = OL; OL = null; render(); const c = id && document.getElementById('tl-' + id); if (c) c.scrollIntoView({ block: 'center' }); }
  else if (d.tch) { CH = d.tch; render(); }
  else if (d.tx) toggle(b);
  else if (d.u) undo(d.u, b);
  else if (d.fb) validate(d.fb, d.l, FLATBED, b);
  else if (d.v && d.q) validate(d.v, d.l, +d.q, b);
  else if (d.va) validateAll(d.va);
  else if (d.te) edit(d.te);
  else if (d.td) remove(d.td);
  else if (d.ts) send(d.ts, b);
  else if (d.tc) costs(d.tc, b);
}
// déplier ou replier un objet sans redessiner la page
function toggle(b) {
  if (b.closest('.td-cols')) { const k = b.dataset.tx; if (OPEN.has(k)) OPEN.delete(k); else OPEN.add(k); render(); return; }
  const k = b.dataset.tx, on = !OPEN.has(k), li = b.closest('.td-l'), main = li && $('.td-lt', li), body = main && document.getElementById(main.getAttribute('aria-controls'));
  if (on) OPEN.add(k); else OPEN.delete(k);
  if (li) li.classList.toggle('open', on);
  if (main) main.setAttribute('aria-expanded', String(on));
  if (body) body.hidden = !on;
}
// recherche d'un objet dans la todolist ouverte, sans redessiner la page
function onFind(e) {
  const i = e.target.closest('.td-find input'); if (!i || !ui) return;
  FQ = i.value.trim().toLowerCase();
  $$('.td-cols [data-n]', ui.el).forEach(li => { li.hidden = !!FQ && !li.dataset.n.includes(FQ); });
  $$('.td-col', ui.el).forEach(c => { const h = $('h4 b', c); if (h) h.textContent = nf($$('[data-n]', c).filter(li => !li.hidden).length); });
}
function onSubmit(e) {
  const qa = e.target.closest('.td-qa');
  if (qa && ui) {
    // validation rapide : le nombre écrit, sinon une commande pleine de l'usine cliquée
    e.preventDefault();
    const b = e.submitter && qa.contains(e.submitter) ? e.submitter : $('button', qa), v = $('input', qa).value.trim();
    const q = v ? num(v) : +b.dataset.qd;
    if (!Number.isFinite(q) || q < 1) { ctx.toast(t('err.invalid_number'), 'err'); return; }
    validate(qa.dataset.v, qa.dataset.l, q, b);
    return;
  }
  const f = e.target.closest('.td-f'); if (!f || !ui) return;
  e.preventDefault();
  const q = num($('input', f).value);
  if (!Number.isFinite(q) || q < 1) { ctx.toast(t('err.invalid_number'), 'err'); return; }
  validate(f.dataset.v, f.dataset.l, q, $('button', f));
}
async function validate(id, line, q, btn) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  // farm : on confirme ce qui a été ramené
  if (x.type === 'farm') {
    const [res] = refOf(SK.item(line));
    const txt = x.place ? t('td.confirmT', { q: nf(q), r: resName(res), p: town(x.place) }) : t('td.confirmT2', { q: nf(q), r: resName(res) });
    if (!await ctx.ask({ title: t('td.confirmQ'), text: txt, ok: t('td.confirmOk') })) return;
  }
  const cur = DATA.lists.find(a => a.id === id); if (!cur) return;
  await put(cur, [[line, q]], t('td.validated', { n: nf(q) }), { id, line, q });
}
// déplacement : tout ce qui reste d'un coup, après confirmation (le Worker recalcule les restes au moment d'écrire), avec ceux qui ont aidé
async function validateAll(id) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  const S = await askAll(x); if (!S) return;
  const cur = DATA.lists.find(a => a.id === id), add = cur ? cur.lines.map(l => [l.key, left(cur, l)]).filter(a => a[1] > 0) : [];
  if (add.length) await put(cur, add, t('td.allOk', { q: restOf(cur) }), { id, all: true, ...(S.size ? { avec: [...S.keys()] } : {}) }, [...S.values()]);
}
const MAX_AVEC = 25;      // personnes choisies au plus, comme worker/src/aides.js
const AIDE = new Map();   // dernier choix pour chaque todolist (Map numéro -> nom), repris si on recommence
let GENS = null;          // joueurs du régiment, relus au plus toutes les 10 min : { t, p (lecture) -> [[numéro, nom], …] }
function gens() {
  if (GENS && Date.now() - GENS.t < 6e5) return GENS.p;
  const ordre = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  const g = GENS = { t: Date.now(), p: call('todoGens').then(r => r.l.map(([id, n]) => [id, clean(n)]).sort((a, b) => ordre.compare(a[1], b[1]))) };
  g.p.catch(() => { if (GENS === g) GENS = null; });
  return g.p;
}
// fenêtre de « Tout valider » : ce qui reste, et qui a aidé (facultatif : par son nom, ou tout son salon vocal). Rend les personnes choisies
// (Map numéro -> nom), ou null (annulé). Le bouton a le curseur : Entrée valide tout de suite, sans nom
function askAll(x) {
  return new Promise(res => {
    const S = new Map(AIDE.get(x.id));
    let L = null, hits = [], on = 0, ok = false;
    const m = modal(`${mhead(te('td.allQ'))}<p>${te('td.allT', { q: restOf(x), p: town(x.to) })}</p>
      <section class="td-hb"><h4 id="tahh">${te('td.help')}<small>${te('td.helpO')}</small></h4>
        <div class="md-tags" id="tahs"></div>
        <div class="td-hf"><label class="sk-find">${SV.search}<input id="tahq" placeholder="${te('td.helpF')}" aria-label="${te('td.helpF')}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="tahl" autocomplete="off" spellcheck="false"></label>
          <button type="button" class="btn sm" id="tahv">${SV.voice}<span>${te('td.helpV')}</span></button>
          <div class="sk-sug" id="tahl" role="listbox" aria-labelledby="tahh" hidden></div></div>
        <p class="note" id="tahx" role="status"></p></section>
      <div class="macts"><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button type="button" class="btn brass" id="tahok">${te('td.all')}</button></div>`, 'td-h', false, () => { AIDE.set(x.id, S); res(ok ? S : null); });
    const q = $('#tahq', m.w), sug = $('#tahl', m.w), box = $('#tahs', m.w), say = s => { $('#tahx', m.w).textContent = s; };
    const chips = () => { box.hidden = !S.size; box.innerHTML = [...S].map(([id, n]) => `<span class="md-tag">${esc(n)}<button type="button" data-ote="${id}" aria-label="${te('td.helpR', { n })}" title="${te('td.helpR', { n })}">${SV.close}</button></span>`).join(''); };
    const draw = () => {
      const v = q.value.trim();
      sug.hidden = !v || !L; q.setAttribute('aria-expanded', String(!sug.hidden));
      sug.innerHTML = sug.hidden ? '' : hits.length ? hits.map((a, i) => `<div class="sk-so${i === on ? ' on' : ''}" role="option" id="taho${i}" aria-selected="${i === on}" data-o="${i}"><b>${esc(a[1])}</b></div>`).join('') : `<p class="note">${te('td.helpNone')}</p>`;
      if (!sug.hidden && hits.length) q.setAttribute('aria-activedescendant', 'taho' + on); else q.removeAttribute('aria-activedescendant');
    };
    // le début du nom d'abord, 6 noms au plus, sans ceux déjà choisis
    const find = () => { const v = fold(q.value.trim()), d = a => fold(a[1]).startsWith(v); on = 0; hits = v && L ? L.filter(a => !S.has(a[0]) && fold(a[1]).includes(v)).sort((a, b) => d(b) - d(a)).slice(0, 6) : []; draw(); };
    const add = ([id, n]) => { if (S.size >= MAX_AVEC && !S.has(id)) { ctx.toast(t('td.helpMax', { n: MAX_AVEC }), 'err'); return false; } S.set(id, n); chips(); box.scrollTop = box.scrollHeight; return true; };
    const pick = i => { if (!hits[i]) return; add(hits[i]); q.value = ''; find(); q.focus(); };
    q.addEventListener('input', () => { if (L) say(''); find(); });
    q.addEventListener('blur', () => { sug.hidden = true; });
    q.addEventListener('focus', find);
    q.addEventListener('keydown', e => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(on); }
      else if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; find(); }
      else if (e.key === 'Backspace' && !q.value && S.size) { S.delete([...S.keys()].pop()); chips(); }
    });
    sug.addEventListener('mousedown', e => e.preventDefault());   // le champ garde le curseur
    sug.addEventListener('click', e => { const o = e.target.closest('[data-o]'); if (o) pick(+o.dataset.o); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-ote]'); if (b) { S.delete(+b.dataset.ote); chips(); find(); $('#tahok', m.w).focus(); } });
    $('#tahv', m.w).addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true;
      try {
        const r = await call('todoVoix');
        if (r.l && r.l.length) r.l.every(([id, n]) => add([id, clean(n)])); else ctx.toast(t(r.l ? 'td.helpAl' : 'td.helpNo'), 'err');
      } catch (err) { ctx.toast(errText(err), 'err'); }
      b.disabled = false; find();
    });
    chips(); $('#tahok', m.w).focus();
    const lu = gens().then(l => { L = l; if (document.activeElement === q) find(); }, () => say(t('td.helpX')));
    $('#tahok', m.w).addEventListener('click', async () => {
      const v = fold(q.value.trim());
      if (v) {                       // nom tapé sans l'avoir pris dans la liste : pris s'il n'y a pas de doute, sinon demandé (jamais oublié sans le dire)
        await lu; find();
        const a = hits.length === 1 ? hits[0] : hits.find(h => fold(h[1]) === v);
        if (a) add(a); else if (L && ![...S.values()].some(n => fold(n) === v)) { say(t('td.helpPick')); q.focus(); return; }
      }
      ok = true; m.close();
    });
  });
}
// validations (add : [[objet, quantité]…], avec : noms de ceux qui ont aidé) affichées tout de suite (avancement, état), remplacées par la
// réponse du Worker ; retirées s'il refuse
async function put(cur, add, msg, req, avec = []) {
  const id = cur.id, at = now(), who = (ctx.me && ctx.me()) || '?';
  const next = { ...cur, done: { ...(cur.done || {}) }, vals: [...(cur.vals || [])] };
  add.forEach(([line, q], i) => {
    next.done[line] = done(cur, { key: line }) + q;
    next.vals.push({ id: 'tmp' + at.toString(36) + (req.all ? '.' + i : ''), line, q, at, who, mine: true, ...(avec.length ? { avec } : {}) });
  });
  const full = next.lines.length > 0 && next.lines.every(l => done(next, l) >= target(next, l));
  if (full && next.state === 'open') { next.state = 'done'; next.doneAt = at; }
  upsert(next); begin();
  ctx.toast(msg);
  const a = document.activeElement; if (a && a.blur) a.blur();
  render(); if (ctx.onData) ctx.onData();
  try {
    const r = await call('todoValidate', req);
    if (DATA.lists.find(o => o.id === id) === next) upsert(r);
  } catch (e) {
    if (DATA.lists.find(o => o.id === id) === next) upsert(cur); else load(true).catch(() => {});
    ctx.toast(errText(e), 'err');
  } finally { end(); render(); if (ctx.onData) ctx.onData(); }
}
async function undo(id, btn) {
  if (isTmp(id)) { ctx.toast(t('sync.saving')); return; }   // validation pas encore confirmée par le script
  btn.disabled = true;
  try {
    const r = await call('todoUndo', { id });
    if (r && r.id) upsert(r); else await load(true);
    ctx.toast(t('td.undone')); render(); if (ctx.onData) ctx.onData();
  } catch (x) { ctx.toast(errText(x), 'err'); btn.disabled = false; }
}
async function remove(id) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  if (!await ctx.ask({ title: t('td.delQ', { t: x.title || t('td.type.' + x.type) }), text: t('td.delT'), ok: t('td.del'), danger: true })) return;
  // retirée tout de suite ; remise si le script refuse
  DATA.lists = DATA.lists.filter(a => a.id !== id); begin(); ctx.toast(t('td.deleted')); render(); if (ctx.onData) ctx.onData();
  try { await call('todoDelete', { id }); }
  catch (e) { if (!DATA.lists.some(a => a.id === id)) DATA.lists.push(x); ctx.toast(errText(e), 'err'); render(); if (ctx.onData) ctx.onData(); }
  finally { end(); }
}
const payload = (x, send) => ({ id: x.id, type: x.type, title: x.title || '', note: x.note || '', from: x.from || '', to: x.to || '', place: x.place || '', lines: x.lines, send: !!send });
async function send(id, btn) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  btn.disabled = true;
  try { upsert(await call('todoSave', payload(x, true))); ctx.toast(t('td.sent')); render(); if (ctx.onData) ctx.onData(); }
  catch (e) { ctx.toast(errText(e), 'err'); btn.disabled = false; }
}
// calculateur de coûts rempli avec ce qu'il reste à produire (recette MPF si la ligne le demande)
async function costs(id, btn) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  btn.disabled = true;
  const m = new Map();
  for (const l of x.lines) {
    const n = nextOrder(x, l, l.mpf ? 'm' : 'f'); if (!n) continue;
    const r = await orderFor(l.key, n, SK.item(l.key).q, l.mpf).catch(() => null);
    if (r) m.set(r[0], (m.get(r[0]) || 0) + r[1]);
  }
  btn.disabled = false;
  if (!m.size) { ctx.toast(t('td.noCalc'), 'err'); return; }
  location.hash = '#/couts?o=' + b64(JSON.stringify([...m]));
}

/* ---------- fenêtres ---------- */
// sticky : ne se ferme ni en cliquant à côté ni avec Échap ; Échap ne ferme que la fenêtre du dessus ; fin : appelé quand elle se ferme
function modal(html, cls = '', sticky = false, fin = null) {
  const tip = document.getElementById('vtip'); if (tip) tip.hidden = true;
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox sk-m ${cls}" role="dialog" aria-modal="true"><div class="in">${html}</div></div>`;
  document.body.appendChild(w);
  const top = () => { const all = document.querySelectorAll('.modal'); return all[all.length - 1] === w; };
  const close = () => { w.remove(); document.removeEventListener('keydown', key); if (fin) fin(); };
  const key = e => { if (e.key === 'Escape' && top() && !sticky) { e.stopImmediatePropagation(); close(); } };
  document.addEventListener('keydown', key);
  w.addEventListener('click', e => { if ((e.target === w && !sticky) || e.target.closest('[data-close]')) close(); });
  return { w, close };
}
const mhead = (title, attr = 'data-close') => `<div class="sk-mh"><h3>${title}</h3><button type="button" class="icon-btn" ${attr} aria-label="${te('sk.close')}">${SV.close}</button></div>`;

/* ---------- train (js/convoi.js), tout membre ---------- */
// lists : [{ from, to, title, note, lines }], créées et envoyées d'un coup. Déjà un déplacement en cours sur le même trajet : on demande
// avant d'en ajouter un (liste relue d'abord, un premier essai coupé par le réseau a pu passer). Rend les todolists créées, ou null
export async function fromTrain(lists) {
  await load(true);
  const twin = DATA.lists.find(x => x.type === 'move' && x.state === 'open' && lists.some(l => l.from === x.from && l.to === x.to));
  if (twin && !await ctx.ask({ title: t('cv.todoDupQ'), text: t('cv.todoDupT', { t: twin.title || t('td.type.move'), a: town(twin.from), b: town(twin.to), p: Math.round(pct(twin) * 100) }), ok: t('cv.todoDupOk') })) return null;
  const made = await call('todoTrain', { lists });
  made.forEach(upsert);
  if (FT !== 'move') FT = 'all';   // filtre d'un autre type choisi avant : la page les montre quand même
  if (ui) render();
  if (ctx.onData) ctx.onData();
  return made;
}

/* ---------- créer ou modifier (admins) ---------- */
export async function create() {
  try { await Promise.all([load(), SK.load()]); } catch (x) { ctx.toast(errText(x), 'err'); return; }
  const m = modal(`${mhead(te('td.new'))}<p class="note">${te('td.chooseT')}</p>
    <div class="td-types">${TYPES.map(k => `<button type="button" class="td-tt t-${k}" data-k="${k}">${TI[k]}<b>${te('td.type.' + k)}</b><small>${te('td.typeT.' + k)}</small></button>`).join('')}</div>`, 'wide');
  m.w.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    m.close();
    builder({ type: b.dataset.k, state: 'draft', title: '', note: '', from: '', to: '', place: '', lines: [] });
  });
}
async function edit(id) {
  const x = DATA.lists.find(a => a.id === id); if (!x) return;
  try { await SK.load(); } catch (e) { ctx.toast(errText(e), 'err'); return; }
  builder({ id: x.id, type: x.type, state: x.state, title: x.title, note: x.note, from: x.from, to: x.to, place: x.place, lines: x.lines.map(l => ({ ...l })) });
}
// objets proposés : ceux de la faction du régiment (et les communs) ; craft : fabriqués en Factory ou en MPF
function pickable(type) {
  const fac = DATA.war.faction || 'W', ok = o => !o.unknown && (!o.fac || o.fac === fac);
  if (type === 'farm') return FARM.map(SK.item);
  if (type === 'move') return CL.filter(ok);
  return CL.filter(o => ok(o) && o.crate && (MK.fac.has(o.code) || MK.mpf.has(o.code)));
}
// objectifs pas atteints : surlignés à la création (déplacement : ceux qui couvrent la ville d'arrivée, farm : le lieu de dépôt)
const gapsOf = (st, key) => SK.goalGaps(key, st.type === 'move' ? st.to : st.type === 'farm' ? st.place : '');
// stock affiché sur les cases : total (craft), au départ (déplacer), au lieu de dépôt (farm)
const stockOf = (st, key) => SK.stockAt(st.type === 'move' ? st.from : st.type === 'farm' ? st.place : '', key);
function summary(st, l) {
  const o = SK.item(l.key);
  if (st.type === 'craft' && l.mode === 'b') { const sz = l.mpf ? mpfMax(o) : FAC, k = Math.round(l.n / sz), w = l.mpf ? 'MPF' : 'Factory';
    return [t(k === 1 ? 'td.orders1' : 'td.ordersN', { n: nf(k), w }), qty(o, l.n), l.urgent ? t('td.urgent') : ''].filter(Boolean).join(' · '); }
  if (st.type === 'craft') return [qty(o, l.n), l.mpf ? 'MPF' : '', l.fac ? 'Factory' : '', l.urgent ? t('td.urgent') : ''].filter(Boolean).join(' · ');
  if (st.type === 'farm') return [`${nf(l.n)} ${TAG[l.key] || ''}`, t('sk.crates', { n: nf(farmCrates(o, l.n)) }), l.urgent ? t('td.urgent') : ''].filter(Boolean).join(' · ');
  return qty(o, l.n);
}

function builder(st) {
  const T = SK.towns(), sent = !!st.id && st.state !== 'draft';
  if (st.type === 'move') { if (!st.from) st.from = (T[0] || {}).scope || ''; if (!st.to) st.to = (T.find(x => x.scope !== st.from) || {}).scope || ''; }
  // déplacer : objets à 0 dans la ville de départ cachés, sauf si l'interrupteur est sur on (réglage gardé)
  let z0 = false;
  try { z0 = localStorage.getItem('krgg.tdZero') === '1'; } catch (e) { z0 = false; }
  const items = pickable(st.type), B = { cat: '', q: '', dirty: false, zero: z0 };
  const opts = v => T.map(x => `<option value="${esc(x.scope)}"${x.scope === v ? ' selected' : ''}>${esc(x.town)} (${esc(x.hex)})</option>`).join('');
  const short = st.type === 'move' && T.length < 2;
  const m = modal(`${mhead(te(st.id ? 'td.editT' : 'td.newT', { t: t('td.type.' + st.type) }), 'data-bx')}
    <div class="td-bt t-${st.type}">${TI[st.type]}<span>${te('td.typeT.' + st.type)}</span></div>
    ${short ? `<p class="td-gap">${SV.warn}<span>${te('td.noTowns')}</span></p>` : ''}
    <form class="td-bf" id="tdf">
      <label class="field"><span>${te('td.title')}</span><input name="title" maxlength="80" value="${esc(st.title)}" placeholder="${te('td.titlePh')}"></label>
      <label class="field"><span>${te('td.note')}</span><input name="note" maxlength="300" value="${esc(st.note)}"></label>
      ${st.type === 'move' ? `<div class="td-route"><label class="field"><span>${te('td.from')}</span><select name="from">${opts(st.from)}</select></label><span class="td-ar">${SV.arrow}</span><label class="field"><span>${te('td.to')}</span><select name="to">${opts(st.to)}</select></label></div>` : ''}
      ${st.type === 'farm' ? `<label class="field"><span>${te('td.placeL')}</span><select name="place"><option value="">${te('td.noPlace')}</option>${opts(st.place)}</select></label>` : ''}
    </form>
    <section class="td-sel"><h4>${te('td.lines')} <small id="tdn"></small></h4><div id="tdl"></div></section>
    <section class="td-pick"><p class="note">${te(st.type === 'farm' ? 'td.pickFarm' : 'td.pickT')}</p>
      <p class="note td-shh">${te(st.type === 'move' ? 'td.shiftMove' : 'td.shift100').replace('{k}', '<kbd>Shift</kbd>')}</p>
      ${st.type === 'farm' ? '' : `<div class="td-pt"><div class="sk-cats" id="tdc" role="group" aria-label="${te('sk.cats')}"></div><div class="sk-find">${SV.search}<input type="search" id="tdq" placeholder="${te('sk.find')}" aria-label="${te('sk.find')}" autocomplete="off" spellcheck="false"></div>${st.type === 'move' ? `<label class="td-sw td-zsw" title="${te('td.zeroT')}"><span><b>${te('td.zero')}</b><small id="tdz"></small></span><input type="checkbox" role="switch" id="tdzero"${B.zero ? ' checked' : ''}></label>` : ''}</div>`}
      <div class="sk-grid td-g2" id="tdg"></div></section>
    <div class="macts td-bx"><button type="button" class="btn ghost" data-bx>${te('confirm.cancel')}</button>
      ${sent ? `<button type="button" class="btn brass" id="tdsave">${te('td.save')}</button>` : `<button type="button" class="btn ghost" id="tdsave">${te('td.saveDraft')}</button><button type="button" class="btn brass" id="tdsend">${SV.send}<span>${te('td.send')}</span></button>`}</div>`, 'td-b', true);
  if (ctx.bindTips) ctx.bindTips(m.w);
  const F = $('#tdf', m.w);
  const lines = () => {
    $('#tdn', m.w).textContent = st.lines.length ? `(${st.lines.length})` : '';
    $('#tdl', m.w).innerHTML = st.lines.length ? `<ul class="td-ll">${st.lines.map(l => { const o = SK.item(l.key);
      return `<li><button type="button" class="td-lc" data-ek="${esc(l.key)}">${SK.itemIcon(o)}<span><b>${esc(SK.itemName(o))}</b><small>${esc(summary(st, l))}</small></span></button><button type="button" class="icon-btn" data-rk="${esc(l.key)}" aria-label="${te('td.remove')}" title="${te('td.remove')}">${SV.close}</button></li>`; }).join('')}</ul>` : `<p class="empty">${te('td.noLines')}</p>`;
  };
  const draw = () => {
    // déplacer : sans l'interrupteur, seulement les objets en stock au départ (et ceux déjà dans la liste)
    const zeros = st.type === 'move' ? items.filter(o => !stockOf(st, o.key) && !st.lines.some(l => l.key === o.key)) : [];
    const shown = st.type === 'move' && !B.zero ? items.filter(o => !zeros.includes(o)) : items;
    const zc = $('#tdz', m.w); if (zc) zc.textContent = `(${nf(zeros.length)})`;
    const f = fold(B.q).trim(), cats = SK.CATS.filter(g => shown.some(o => o.cat === g)), cat = cats.includes(B.cat) ? B.cat : '';
    const tabs = $('#tdc', m.w);
    if (tabs) tabs.innerHTML = [['', SV.all, t('sk.cat.all')], ...cats.map(g => [g, SK.catIcon(g), SK.catLabel(g)])].map(([g, ic, label]) =>
      `<button type="button" data-cat="${g}" class="${g === cat ? 'on' : ''}" aria-pressed="${g === cat}" aria-label="${esc(label)}" title="${esc(label)}">${ic}</button>`).join('') + `<span class="sk-catn">${esc(cat ? SK.catLabel(cat) : t('sk.cat.all'))}</span>`;
    const list = shown.filter(o => (!cat || o.cat === cat) && (!f || SK.itemRank(o, f) >= 0)).sort((a, b) => f ? SK.itemRank(a, f) - SK.itemRank(b, f) || a.ord - b.ord : a.ord - b.ord);
    $('#tdg', m.w).innerHTML = list.map(o => {
      const n = stockOf(st, o.key), gaps = gapsOf(st, o.key), ln = st.lines.find(l => l.key === o.key), hot = !!ln && !!ln.urgent;
      const tip = [hot ? t('td.urgent') : '', st.type === 'move' ? t('td.atStart', { n: nf(n) }) : t('td.inStock', { n: nf(n) }), ...gaps.map(g => t('td.gapL', { w: SK.scopeName(g.scope, true), n: nf(g.n), v: nf(g.have), m: nf(g.miss) }))].filter(Boolean).join(' · ');
      return `<button type="button" class="sk-s td-it${ln ? ' in' : ''}${hot ? ' urg' : ''}${gaps.length ? ' gap' : ''}${st.type === 'move' && !n ? ' zero' : ''}" data-pk="${esc(o.key)}" data-tv="${esc(SK.itemName(o))}" data-tip="${esc(tip)}" aria-label="${esc(SK.itemName(o) + ', ' + tip)}">
        ${SK.itemIcon(o)}${crateTag(o)}${n ? `<b>${nf(n)}</b>` : ''}${gaps.length ? '<i class="td-gi">!</i>' : ''}${ln ? `<i class="td-ck">${SV.check}</i>` : ''}${hot ? URG() : ''}</button>`;
    }).join('') || `<p class="empty">${te('sk.noMatch')}</p>`;
  };
  const after = () => { B.dirty = true; lines(); draw(); };
  lines(); draw();
  m.w.addEventListener('click', async e => {
    const c = e.target.closest('[data-cat]'); if (c) { B.cat = c.dataset.cat; draw(); return; }
    // Shift + clic : le maximum d'un coup, sans la fenêtre de l'objet
    const p = e.target.closest('[data-pk]'); if (p) { if (e.shiftKey) quickMax(st, p.dataset.pk, after); else itemWindow(st, p.dataset.pk, after); return; }
    const ek = e.target.closest('[data-ek]'); if (ek) { if (e.shiftKey) quickMax(st, ek.dataset.ek, after); else itemWindow(st, ek.dataset.ek, after); return; }
    const rk = e.target.closest('[data-rk]'); if (rk) { st.lines = st.lines.filter(l => l.key !== rk.dataset.rk); after(); return; }
    if (e.target.closest('[data-bx]')) {
      if (B.dirty && st.lines.length && !await ctx.ask({ title: t('td.discardQ'), text: t('td.discardT'), ok: t('td.discard'), danger: true })) return;
      m.close();
    }
  });
  // Shift + clic : pas de texte sélectionné dans la grille
  m.w.addEventListener('mousedown', e => { if (e.shiftKey && e.target.closest('[data-pk],[data-ek]')) e.preventDefault(); });
  const q = $('#tdq', m.w); if (q) q.addEventListener('input', () => { B.q = q.value; draw(); });
  const zs = $('#tdzero', m.w);
  if (zs) zs.addEventListener('change', () => { B.zero = zs.checked; try { localStorage.setItem('krgg.tdZero', B.zero ? '1' : '0'); } catch (e) { /* réglage non gardé */ } draw(); });
  F.addEventListener('input', () => { B.dirty = true; });
  F.addEventListener('submit', e => e.preventDefault());
  F.addEventListener('change', e => { if (e.target.name in { from: 1, to: 1, place: 1 }) { st[e.target.name] = e.target.value; draw(); } });
  const save = async (sendIt, btn) => {
    st.title = F.title.value.trim(); st.note = F.note.value.trim();
    if (F.from) { st.from = F.from.value; st.to = F.to.value; }
    if (F.place) st.place = F.place.value;
    if (!st.lines.length) { ctx.toast(t('td.needLines'), 'err'); return; }
    if (st.type === 'move' && (!st.from || st.from === st.to)) { ctx.toast(t('td.sameTown'), 'err'); return; }
    btn.disabled = true;
    try {
      const x = await call('todoSave', payload(st, sendIt));
      if (DATA) upsert(x);
      m.close();
      ctx.toast(t(sendIt ? 'td.sent' : sent ? 'td.saved2' : 'td.saved'));
      if (ui) render(); else location.hash = '#/todo';
      if (ctx.onData) ctx.onData();
    } catch (x) { ctx.toast(errText(x), 'err'); btn.disabled = false; }
  };
  $('#tdsave', m.w).addEventListener('click', e => save(false, e.currentTarget));
  const s = $('#tdsend', m.w); if (s) s.addEventListener('click', e => save(true, e.currentTarget));
}

// Shift + clic sur un objet : le maximum d'un coup. Déplacer : tout le stock de la ville de départ ;
// craft et farm : 100 caisses (urgent, et pour un craft MPF et Factory, gardés si l'objet est déjà dans la liste, compté en caisses)
const MAXC = 100;
function quickMax(st, key, after) {
  const o = SK.item(key), old = st.lines.find(l => l.key === key);
  let l;
  if (st.type === 'move') {
    const have = SK.stockAt(st.from, key);
    if (!have) { ctx.toast(t('td.maxNone', { t: town(st.from) }), 'err'); return; }
    l = { key, n: have };
  } else if (st.type === 'craft') {
    const cm = MK.mpf.has(o.code), cf = MK.fac.has(o.code);
    l = { key, n: MAXC, urgent: !!(old && old.urgent), mpf: old ? !!old.mpf && cm : cm && !cf, fac: old ? !!old.fac && cf : cf };
    if (!l.mpf && !l.fac) { l.mpf = cm && !cf; l.fac = cf; }
  } else {
    const n = MAXC * (o.q || 1);
    l = { key, n, urgent: !!(old && old.urgent), raw: farmRaw(o, n) };
  }
  const i = st.lines.findIndex(x => x.key === key);
  if (i >= 0) st.lines[i] = l; else st.lines.push(l);
  after();
  ctx.toast(t('td.maxOk', { i: SK.itemName(o), q: summary(st, l) }));
}

// une ligne : quantité ; craft et farm : urgent ; craft : MPF et/ou Factory ; les objectifs pas atteints sont rappelés
function itemWindow(st, key, after) {
  const o = SK.item(key), line = st.lines.find(l => l.key === key), gaps = gapsOf(st, key), miss = gaps.length ? Math.max(...gaps.map(g => g.miss)) : '';
  let body = '';
  if (st.type === 'craft') {
    const cm = MK.mpf.has(o.code), cf = MK.fac.has(o.code), v = line || { n: miss, urgent: false, mpf: cm && !cf, fac: cf }, b = v.mode === 'b';
    const shown = b ? Math.round(v.n / (v.mpf ? mpfMax(o) : FAC)) : v.n;
    body = `<div class="td-mode" role="radiogroup" aria-label="${te('td.modeL')}"><span>${te('td.modeL')}</span>
        <label><input type="radio" name="mode" value="c"${b ? '' : ' checked'}><span>${te('td.modeC')}</span></label><label><input type="radio" name="mode" value="b"${b ? ' checked' : ''}><span>${te('td.modeB')}</span></label></div>
      <label class="field"><span id="tinl">${te(b ? 'td.ordersToMake' : 'td.cratesToMake')}</span><input name="n" inputmode="numeric" required value="${esc(shown)}"></label>
      <div class="td-sws">
        <label class="td-sw urg"><span>${SV.warn}<b>${te('td.urgentL')}</b></span><input type="checkbox" role="switch" name="urgent"${v.urgent ? ' checked' : ''}></label>
        <label class="td-sw${cm ? '' : ' off'}"><span><b>MPF</b><small>${cm ? te('td.perOrder', { n: mpfMax(o) }) : te('td.noMpf')}</small></span><input type="checkbox" role="switch" name="mpf"${v.mpf && cm ? ' checked' : ''}${cm ? '' : ' disabled'}></label>
        <label class="td-sw${cf ? '' : ' off'}"><span><b>Factory</b><small>${cf ? te('td.perOrder', { n: FAC }) : te('td.noFac')}</small></span><input type="checkbox" role="switch" name="fac"${v.fac && cf ? ' checked' : ''}${cf ? '' : ' disabled'}></label>
      </div>${cm && big(o) ? `<p class="note">${te('td.perCrate', { n: MK.per(o.code) })}</p>` : ''}`;
  } else if (st.type === 'move') {
    const have = SK.stockAt(st.from, key), v = line ? line.n : (have && miss ? Math.min(have, miss) : '');
    body = `<p class="note">${te('td.atStart', { n: nf(have) })} (${esc(town(st.from))})</p><label class="field"><span>${te(o.crate ? 'td.qtyMove' : 'td.qtyMoveU')}</span><input name="n" inputmode="numeric" required value="${esc(v)}"></label>`;
  } else {
    body = `<label class="field"><span>${te('td.qtyFarm', { tag: TAG[key] || '' })}</span><input name="n" inputmode="numeric" required value="${esc(line ? line.n : '')}"></label>
      <div class="td-sws"><label class="td-sw urg"><span>${SV.warn}<b>${te('td.urgentF')}</b></span><input type="checkbox" role="switch" name="urgent"${line && line.urgent ? ' checked' : ''}></label></div>`;
  }
  const m = modal(`${mhead(esc(SK.itemName(o)))}
    <div class="sk-it">${SK.itemIcon(o, 'big')}<div><b>${esc(SK.itemName(o))}</b><p>${esc(SK.catLabel(o.cat))}${o.q && o.crate ? ' · ' + te('sk.perCrate', { n: nf(o.q) }) : ''}</p></div></div>
    ${gaps.length ? `<div class="td-gap">${SV.warn}<div>${gaps.map(g => `<p>${te('td.gapL', { w: SK.scopeName(g.scope, true), n: nf(g.n), v: nf(g.have), m: nf(g.miss) })}</p>`).join('')}</div></div>` : ''}
    <form id="tif">${body}<p class="note td-prev" id="tip" aria-live="polite"></p>
      <div class="macts">${line ? `<button type="button" class="btn danger" id="tirm">${te('td.remove')}</button>` : ''}<button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass">${te(line ? 'td.ok' : 'td.add')}</button></div></form>`, 'wide');
  const F = $('#tif', m.w);
  const bmode = () => st.type === 'craft' && F.mode.value === 'b';
  const size = () => (F.mpf.checked ? mpfMax(o) : FAC);
  // nombre de caisses : en mode bâtiment, commandes × taille d'une commande (9 ou 5 en MPF, 4 en Factory)
  const crates = () => { const n = num(F.n.value); return bmode() ? n * size() : n; };
  const prev = () => {
    const n = crates(), ok = Number.isFinite(n) && n > 0;
    let s = '';
    if (ok && bmode()) { const k = num(F.n.value), w = F.mpf.checked ? 'MPF' : 'Factory';
      s = (F.mpf.checked || F.fac.checked) ? `${t(k === 1 ? 'td.orders1' : 'td.ordersN', { n: nf(k), w })} = ${qty(o, n)} · ${t('td.perOrder', { n: size() })}` : t('td.pickOne'); }
    else if (ok && st.type === 'craft') s = [F.mpf.checked ? `MPF : ${orders(split(n, mpfMax(o), MK.rules.min))}` : '', F.fac.checked ? `Factory : ${orders(chunks(n, FAC))}` : ''].filter(Boolean).join(' · ') + (F.mpf.checked && F.fac.checked ? ' · ' + t('td.both') : '');
    if (ok && st.type === 'move' && o.crate) s = t('td.contOf', { n: nf1(n / CONTAINER) });
    if (ok && st.type === 'farm') { const [res] = refOf(o), raw = farmRaw(o, n); s = `= ${t('sk.crates', { n: nf(farmCrates(o, n)) })} · ${t(raw / FLATBED === 1 ? 'td.flat1' : 'td.flatN', { n: nf(raw), r: resName(res), f: nf1(raw / FLATBED) })}`; }
    $('#tip', m.w).textContent = s;
  };
  F.addEventListener('input', prev); F.addEventListener('change', prev);
  if (st.type === 'craft') {
    // mode bâtiment : une seule usine ; changer de mode convertit le nombre affiché
    F.addEventListener('change', e => {
      const nm = e.target.name;
      if (nm === 'mode') {
        const n = num(F.n.value), b = bmode();
        if (b && F.mpf.checked && F.fac.checked) F.fac.checked = false;
        if (Number.isFinite(n) && n > 0) F.n.value = b ? Math.max(1, Math.ceil(n / size())) : n * (F.mpf.checked ? mpfMax(o) : FAC);
        $('#tinl', m.w).textContent = t(b ? 'td.ordersToMake' : 'td.cratesToMake');
      }
      if ((nm === 'mpf' || nm === 'fac') && bmode() && e.target.checked) F[nm === 'mpf' ? 'fac' : 'mpf'].checked = false;
      prev();
    });
  }
  prev();
  F.n.focus(); F.n.select();
  F.addEventListener('submit', e => {
    e.preventDefault();
    const n = st.type === 'craft' ? crates() : num(F.n.value);
    if (!Number.isFinite(n) || n < 1) { ctx.toast(t('err.invalid_number'), 'err'); return; }
    const l = { key, n };
    if (st.type === 'craft') {
      Object.assign(l, { urgent: F.urgent.checked, mpf: F.mpf.checked, fac: F.fac.checked });
      if (!l.mpf && !l.fac) { ctx.toast(t('td.needWhere'), 'err'); return; }
      if (bmode()) { if (l.mpf === l.fac) { ctx.toast(t('td.pickOne'), 'err'); return; } l.mode = 'b'; }
    }
    if (st.type === 'farm') Object.assign(l, { urgent: F.urgent.checked, raw: farmRaw(o, n) });
    const i = st.lines.findIndex(x => x.key === key);
    if (i >= 0) st.lines[i] = l; else st.lines.push(l);
    m.close(); after();
  });
  const rm = $('#tirm', m.w);
  if (rm) rm.addEventListener('click', () => { st.lines = st.lines.filter(x => x.key !== key); m.close(); after(); });
}

/* ---------- export Excel (avec les stockpiles) ---------- */
export async function xlsxRows() {
  await load();
  const d = await call('todoList', { all: true });
  const rows = [[t('nav.todo'), t('td.xType'), t('td.xState'), t('sk.xItem'), t('td.xAsked'), t('td.xDone'), t('td.xUnit'), t('sk.xDetail'), t('td.xSent'), t('td.xWho')]];
  // qui a fait quoi : « A et B (80) · C (20) », dans l'unité de la ligne
  const by = (x, l) => { const m = new Map(); (x.vals || []).filter(v => v.line === l.key).forEach(v => { const k = liste(crew(v)); m.set(k, (m.get(k) || 0) + v.q); }); return [...m].map(([k, q]) => `${k} (${nf(q)})`).join(' · '); };
  for (const x of d.lists) {
    const name = x.title || t('td.type.' + x.type), where = x.type === 'move' ? `${town(x.from)} → ${town(x.to)}` : x.type === 'farm' && x.place ? town(x.place) : '';
    for (const l of x.lines) {
      const o = SK.item(l.key), unit = x.type === 'farm' ? resName(refOf(o)[0]) : o.crate ? t('sk.cratesU') : '';
      const det = x.type === 'craft' ? [l.mpf ? 'MPF' : '', l.fac ? 'Factory' : '', l.urgent ? t('td.urgent') : ''].filter(Boolean).join(' · ') : x.type === 'farm' ? [`${nf(l.n)} ${TAG[l.key] || ''}`, where, l.urgent ? t('td.urgent') : ''].filter(Boolean).join(' · ') : where;
      rows.push([name, t('td.type.' + x.type), t('td.state.' + x.state), SK.itemName(o), target(x, l), done(x, l), unit, det, x.sentAt ? new Date(x.sentAt) : '', by(x, l)]);
    }
  }
  return rows;
}
