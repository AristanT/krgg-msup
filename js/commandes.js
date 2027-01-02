// Commande Facilities : chaque membre commande pour lui ce que font les installations (matériaux, munitions, véhicules, trains, navires…),
// avec une date souhaitée (au moins 20 h à l'avance), un stockpile de livraison (facultatif) et un commentaire (facultatif).
// Les admins traitent : en attente → acceptée → en production → livrée (retour en arrière possible), ou annulée.
// Le demandeur modifie ou annule sa commande tant qu'elle est en attente. Données : onglet Commandes du Sheet des stockpiles.
import { t, locale, dur } from './i18n.js';
import { call, snap } from './api.js';
import * as SK from './stock.js';
import { facOutputs } from './couts.js';

const STEPS = ['pending', 'accepted', 'production', 'delivered'];   // + cancelled
const MIN_H = 20;                  // délai minimum (le script renvoie le sien : min)
const SOON_H = 24, URG_H = 6;      // date souhaitée : orange sous 24 h, rouge sous 6 h ou dépassée
const KEY = 'krgg.fo';             // filtre choisi, gardé dans le navigateur
const FILTERS = ['open', 'mine', 'done'];
const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H9l-5 4z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  ban: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  all: `<svg class="fill" viewBox="0 0 24 24">${[3.5, 9.75, 16].map(y => [3.5, 9.75, 16].map(x => `<rect x="${x}" y="${y}" width="4.5" height="4.5" rx="1"/>`).join('')).join('')}</svg>`
};
// icône de chaque étape : sablier, coche, engrenage, camion ; annulée : sens interdit
const STI = {
  pending: '<svg viewBox="0 0 24 24"><path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 4 5 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 5-4 8.5s4 4.5 4 8.5"/></svg>',
  accepted: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/></svg>',
  production: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/></svg>',
  delivered: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5H14V16H2.5zM14 9.5h3.8l3.2 3.6V16H14"/><circle cx="6.5" cy="17.6" r="1.9"/><circle cx="17" cy="17.6" r="1.9"/></svg>',
  cancelled: SV.ban
};

let ctx = null;              // fonctions de l'app : toast, ask, bindTips, demoBar, onData, me
let ui = null;               // page affichée : { el }
let DATA = null, DP = null;  // commandes, chargement en cours
let FX = null, CAT = null, CP = null;   // ce que font les installations (couts.json) ; catalogue des commandes ; chargement en cours
let WG = 0, PW = 0;          // saisies affichées avant la réponse du script : un rechargement parti avant est ignoré
const begin = () => { WG++; PW++; }, end = () => { PW = Math.max(0, PW - 1); };
const isTmp = id => String(id).startsWith('tmp');

/* ---------- outils ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const num = v => Math.round(Number(String(v ?? '').replace(/[\s  ]/g, '').replace(',', '.')));
const now = () => Date.now() + (DATA ? DATA.off : 0);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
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
// champ date et heure du navigateur : heure locale de la personne
const toLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = v => { const x = v ? new Date(v).getTime() : NaN; return Number.isFinite(x) ? x : NaN; };
const up15 = ms => Math.ceil(ms / 9e5) * 9e5;
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };

/* ---------- catalogue : ce que font les installations ---------- */
// clé : celle du catalogue des stockpiles (caisse Code:c, ou véhicule hors caisse), sinon le code du jeu (trains, navires, ressources) ;
// unité : caisses (c), litres (L), ou nombre (u : véhicules, structures et ce que les stockpiles ne gardent pas)
function catalog() {
  if (CAT) return Promise.resolve(CAT);
  if (CP) return CP;
  CP = Promise.all([SK.catalog(), facOutputs()]).then(([cat, fx]) => {
    FX = fx;
    const list = fx.list.map((o, i) => {
      const own = cat.list.filter(x => x.code === o.code), loose = own.find(x => !x.crate), box = own.find(x => x.crate), s = loose || box;
      const g = (s && s.cat) || o.cat || 'Vehicles', big = g === 'Vehicles' || g === 'Structures';
      const unit = o.liq ? 'L' : big ? 'u' : box ? 'c' : 'u';
      const key = o.liq ? o.code : big ? (loose || box || { key: o.code }).key : box ? box.key : o.code;
      return { key, code: o.code, unit, q: unit === 'c' ? box.q || 1 : 1, cat: SK.CATS.includes(g) ? g : 'Supplies', fac: (s && s.fac) || o.fac || '', where: o.where, ord: s ? s.ord : 5000 + i };
    });
    CAT = { list, byKey: new Map(list.map(o => [o.key, o])) };
    return CAT;
  }).catch(e => { CP = null; throw e; });
  return CP;
}
// objet d'une commande ; clé inconnue (objet retiré du jeu) : affiché avec son code
const item = key => (CAT && CAT.byKey.get(key)) || { key, code: String(key).replace(/:c$/, ''), unit: String(key).endsWith(':c') ? 'c' : 'u', q: 1, cat: '', fac: '', where: [], ord: 1e6 };
const nameOf = o => (FX ? FX.name(o.code) : o.code);
const whereOf = o => (FX && o.where && o.where.length ? FX.place(o.where[0]) : '');
function icon(o, cls = '') {
  const i = FX ? FX.icon(o.code) : undefined;
  return i === undefined || i === null ? `<i class="ci none ${cls}" aria-hidden="true"></i>` : `<i class="ci ${cls}" style="--c:${i % FX.cols};--r:${Math.floor(i / FX.cols)}" aria-hidden="true"></i>`;
}
// « 20 caisses · 100 unités », « 5 000 L », « ×2 »
function qtyText(o, n) {
  if (o.unit === 'L') return nf(n) + ' L';
  if (o.unit === 'u') return '×' + nf(n);
  return t(n === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(n) }) + (o.q > 1 ? ' · ' + t('sk.units', { n: nf(n * o.q) }) : '');
}
const qtyShort = (o, n) => o.unit === 'L' ? (n >= 10000 ? new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n) : nf(n)) + ' L' : nf(n);
const unitLabel = o => o.unit === 'L' ? t('fo.qtyL') : o.unit === 'u' ? t('fo.qtyU') : o.q > 1 ? t('fo.qtyC', { q: nf(o.q) }) : t('fo.qtyC1');
// recherche : début du nom, début d'un mot, n'importe où, puis dans les autres langues
function rank(o, f) {
  const n = fold(nameOf(o));
  return n.startsWith(f) ? 0 : n.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : n.includes(f) ? 2 : (FX ? FX.names(o.code) : []).some(x => fold(x).includes(f)) ? 3 : -1;
}
// objets proposés : ceux de la faction du régiment et les communs
function pickable() {
  const fac = (DATA && DATA.war && DATA.war.faction) || 'W';
  return CAT.list.filter(o => !o.fac || o.fac === fac);
}

/* ---------- données ---------- */
export function init(c) { ctx = c; }
const shape = (d, off) => ({ t: Date.now(), off: off ?? (Number(d.now) || Date.now()) - Date.now(), v: String(d.v || ''), admin: !!d.admin, war: d.war || {}, min: Number(d.min) || MIN_H, orders: Array.isArray(d.orders) ? d.orders : [] });
export function load(force = false) {
  if (DATA && !force && Date.now() - DATA.t < 20000) return Promise.resolve(DATA);
  if (DP) return DP;
  const g = WG;
  DP = Promise.all([catalog(), call('orderList', DATA && DATA.v ? { v: DATA.v } : {})]).then(([, d]) => {
    DP = null;
    if (DATA && (g !== WG || PW)) return DATA;   // une saisie est partie entre-temps : ce qu'on affiche est plus récent
    if (d.same && DATA) { DATA.t = Date.now(); DATA.off = d.now - Date.now(); return DATA; }   // rien n'a changé depuis la version v
    DATA = shape(d);
    snap.set('fo', d, { off: DATA.off });
    return DATA;
  }).catch(e => { DP = null; throw e; });
  return DP;
}
// ouverture : dernières commandes gardées dans le navigateur, affichées en attendant le script (t = 0 : rechargées tout de suite)
export function prime() {
  const o = snap.get('fo');
  if (!o || DATA) return Promise.resolve(false);
  return catalog().then(() => { if (DATA) return false; DATA = { ...shape(o.d, o.off || 0), t: 0 }; return true; }).catch(() => false);
}
export const age = () => DATA ? Date.now() - DATA.t : Infinity;
export function reset() { DATA = null; DP = null; }
const active = x => x.state !== 'delivered' && x.state !== 'cancelled';
const hoursTo = x => (x.due - now()) / 36e5;
const closedAt = x => (x.steps && x.steps[x.state] && x.steps[x.state].at) || x.updatedAt || x.createdAt;
// menu (admins) : commandes à traiter, en rouge si une date souhaitée est à moins de 6 h ou dépassée
export const count = () => DATA && DATA.admin ? DATA.orders.filter(active).length : 0;
export const urgent = () => !!DATA && DATA.admin && DATA.orders.some(x => active(x) && hoursTo(x) < URG_H);
const find = id => DATA.orders.find(x => x.id === id);
function upsert(x) {
  if (!x || !x.id) return;
  const i = DATA.orders.findIndex(a => a.id === x.id);
  if (i >= 0) DATA.orders[i] = x; else DATA.orders.push(x);
}
const changed = () => { render(); if (ctx.onData) ctx.onData(); };

/* ---------- page ---------- */
export function mount(el) {
  ui = { el };
  el.innerHTML = `<div class="wrap td fo" id="fo">${DATA ? '' : '<p class="loading">…</p>'}</div>`;
  if (!el.dataset.fob) { el.dataset.fob = '1'; el.addEventListener('click', onClick); }
  if (ctx.bindTips) ctx.bindTips($('#fo', el));
  if (DATA) render();
  refresh();
}
export function unmount() { ui = null; }
export function refresh(force = true) {
  return load(force).then(() => { if (ui) render(); if (ctx.onData) ctx.onData(); })
    .catch(x => { if (ui && !DATA) { const box = $('#fo', ui.el); if (box) box.innerHTML = `${ctx.demoBar()}<section class="box"><h3>${te('nav.facOrders')}</h3><p class="note">${esc(errText(x))}</p></section>`; } else if (ui) ctx.toast(errText(x), 'err'); });
}
// toutes les 30 s : temps restant et « il y a … »
export function tick() {
  if (!ui || !DATA) return;
  $$('[data-ago]', ui.el).forEach(el => { el.textContent = ago(+el.dataset.ago); });
  $$('[data-due]', ui.el).forEach(el => {
    const x = find(el.dataset.due); if (!x) return;
    const h = hoursTo(x), p = el.closest('.fo-due');
    el.textContent = h < 0 ? t('fo.late', { t: dur(-h) }) : t('fo.in', { t: dur(h) });
    if (p) { p.classList.toggle('late', h < 0); p.classList.toggle('urg', h >= 0 && h < URG_H); p.classList.toggle('soon', h >= URG_H && h < SOON_H); }
  });
}
function filt() {
  let f = '';
  try { f = localStorage.getItem(KEY) || ''; } catch (e) { f = ''; }
  return FILTERS.includes(f) ? f : 'open';
}
function render() {
  if (!ui || !DATA) return;
  const box = $('#fo', ui.el); if (!box) return;
  // le script les masquait en les retirant de sa réponse ; avec { same }, la réponse ne bouge plus : masquées ici, même règle (7 jours)
  const L = DATA.orders.filter(x => active(x) || now() - closedAt(x) < 7 * 864e5), f = filt();
  const byDue = (a, b) => a.due - b.due || a.createdAt - b.createdAt;
  const lists = {
    open: L.filter(active).sort(byDue),
    mine: [...L.filter(x => x.mine && active(x)).sort(byDue), ...L.filter(x => x.mine && !active(x)).sort((a, b) => closedAt(b) - closedAt(a))],
    done: L.filter(x => !active(x)).sort((a, b) => closedAt(b) - closedAt(a))
  };
  const shown = lists[f];
  const tabs = FILTERS.map(k => `<button type="button" data-ff="${k}" class="${k === f ? 'on' : ''}" aria-pressed="${k === f}">${te('fo.f.' + k)}<b>${nf(lists[k].length)}</b></button>`).join('');
  box.innerHTML = `${ctx.demoBar()}
    <section class="td-rule"><span class="td-rule-tag">${SV.info}${te('fo.howT')}</span><p>${te(DATA.admin ? 'fo.howA' : 'fo.howM', { h: DATA.min })}</p></section>
    <div class="fo-top"><div class="co-seg fo-seg" role="group" aria-label="${te('fo.filter')}">${tabs}</div></div>
    ${shown.length ? `<div class="td-grid">${shown.map(card).join('')}</div>`
      : `<section class="box td-empty"><h3>${te('fo.none.' + f)}</h3>${f === 'done' ? '' : `<p class="note">${te('fo.noneT')}</p><button type="button" class="btn brass fo-cta" data-fnew>${SV.plus}<span>${te('fo.new')}</span></button>`}</section>`}`;
}

// lieu de livraison : stockpile encore connu (ville · nom, hexagone, bâtiment), sinon le texte enregistré
function placeHTML(x) {
  if (!x.place) return '';
  const p = x.placeId ? SK.piles().find(s => s.id === x.placeId) : null;
  return p ? `<p class="fo-pl">${SV.pin}<span><b>${esc(p.label)}</b><small>${esc(p.hex)} · ${esc(p.bat)}</small></span></p>`
    : `<p class="fo-pl">${SV.pin}<span><b>${esc(x.place)}</b></span></p>`;
}
function lineHTML(l) {
  const o = item(l.key), w = whereOf(o);
  return `<li class="fo-l"><span class="sk-s co-s fo-ic" data-tv="${esc(nameOf(o))}" data-tip="${esc([qtyText(o, l.n), w ? t('fo.madeAt', { w }) : ''].filter(Boolean).join('\n'))}">${icon(o)}<b>${esc(qtyShort(o, l.n))}</b></span>
    <span class="fo-ln"><b>${esc(nameOf(o))}</b><small>${esc(qtyText(o, l.n))}</small>${w ? `<small class="fo-w">${esc(w)}</small>` : ''}</span></li>`;
}
// étapes : en attente (passée par le demandeur), acceptée, en production, livrée ; qui et quand sous chaque étape atteinte
function stepsHTML(x) {
  if (x.state === 'cancelled') {
    const c = (x.steps && x.steps.cancelled) || {};
    return `<div class="fo-cx">${SV.ban}<p>${te('fo.cancelledBy', { who: c.by || '?' })}${c.at ? ` · <span data-ago="${c.at}">${esc(ago(c.at))}</span>` : ''}${x.reason ? `<b>${esc(x.reason)}</b>` : ''}</p></div>`;
  }
  const k = STEPS.indexOf(x.state);
  return `<ol class="fo-steps" aria-label="${te('fo.progress')}">${STEPS.map((s, i) => {
    const st = i === 0 ? { at: x.createdAt, by: x.by } : (x.steps || {})[s], on = i <= k && st;
    const cls = i < k ? 'ok' : i === k ? 'on' : '';
    return `<li class="${cls}"${on ? ` title="${esc(t('fo.stepBy', { who: st.by || '?', d: fdate(st.at) }))}"` : ''}${i === k ? ' aria-current="step"' : ''}><i>${i < k || (i === k && i === STEPS.length - 1) ? SV.check : i + 1}</i><span>${te('fo.st.' + s)}</span>${on ? `<small>${esc(st.by || '?')}</small>` : ''}</li>`;
  }).join('')}</ol>`;
}
function card(x) {
  const act = active(x), adm = DATA.admin, tmp = isTmp(x.id), h = hoursTo(x), k = STEPS.indexOf(x.state);
  const due = act ? `<p class="fo-due${h < 0 ? ' late' : h < URG_H ? ' urg' : h < SOON_H ? ' soon' : ''}">${SV.clock}<span>${te('fo.for', { d: fdate(x.due) })} · <em data-due="${esc(x.id)}">${esc(h < 0 ? t('fo.late', { t: dur(-h) }) : t('fo.in', { t: dur(h) }))}</em></span></p>`
    : `<p class="fo-due">${SV.clock}<span>${te('fo.for', { d: fdate(x.due) })}</span></p>`;
  const acts = [];
  if (tmp) acts.push(`<span class="fo-wait">${te('sync.saving')}</span>`);
  else {
    if (adm && act) {
      const nx = STEPS[k + 1];
      if (k > 0) acts.push(`<button type="button" class="btn sm" data-fs="${STEPS[k - 1]}" data-id="${esc(x.id)}" title="${te('fo.back', { s: t('fo.st.' + STEPS[k - 1]) })}" aria-label="${te('fo.back', { s: t('fo.st.' + STEPS[k - 1]) })}">${SV.undo}</button>`);
      acts.push(`<button type="button" class="btn sm fo-next" data-fs="${nx}" data-id="${esc(x.id)}">${STI[nx]}<span>${te('fo.do.' + nx)}</span></button>`);
    }
    if (act && (adm || (x.mine && x.state === 'pending'))) {
      acts.unshift(`<button type="button" class="btn sm" data-fc="${esc(x.id)}" title="${te('fo.cancel')}" aria-label="${te('fo.cancel')}">${SV.ban}</button>`);
      acts.unshift(`<button type="button" class="btn sm" data-fe="${esc(x.id)}">${SV.pencil}<span>${te('fo.edit')}</span></button>`);
    }
    if (adm && x.state === 'delivered') acts.push(`<button type="button" class="btn sm" data-fs="production" data-id="${esc(x.id)}" title="${te('fo.back', { s: t('fo.st.production') })}" aria-label="${te('fo.back', { s: t('fo.st.production') })}">${SV.undo}</button>`);
    if (adm && x.state === 'cancelled') acts.push(`<button type="button" class="btn sm" data-fs="pending" data-id="${esc(x.id)}">${SV.undo}<span>${te('fo.reopen')}</span></button>`);
    if (adm && !act) acts.push(`<button type="button" class="btn sm" data-fd="${esc(x.id)}" title="${te('fo.del')}" aria-label="${te('fo.del')}">${SV.trash}</button>`);
  }
  return `<article class="fo-card st-${x.state}${tmp ? ' tmp' : ''}" id="fo-${esc(x.id)}">
    <header class="fo-ch"><div class="td-cb"><span class="td-ty">${STI[x.state]}${te('fo.st.' + x.state)}</span>${x.lines.length > 1 ? `<span class="td-ty fo-n">${te('fo.nItems', { n: x.lines.length })}</span>` : ''}</div>
      <h3>${x.mine ? te('fo.yours') : te('fo.of', { who: x.by || '?' })}</h3>
      ${due}${placeHTML(x)}
      ${x.note ? `<p class="fo-note">${SV.note}<span>${esc(x.note)}</span></p>` : ''}
      <p class="td-meta">${te('fo.placed')} <span data-ago="${x.createdAt}">${esc(ago(x.createdAt))}</span></p></header>
    <ul class="fo-ls">${x.lines.map(lineHTML).join('')}</ul>
    ${stepsHTML(x)}
    ${acts.length ? `<footer class="td-cf fo-cf">${acts.join('')}</footer>` : ''}</article>`;
}

/* ---------- interactions ---------- */
function onClick(e) {
  if (!ui) return;
  const b = e.target.closest('button'); if (!b || !$('#fo', ui.el) || !$('#fo', ui.el).contains(b)) return;
  const d = b.dataset;
  if (d.ff) { try { localStorage.setItem(KEY, d.ff); } catch (err) { /* réglage non gardé */ } render(); }
  else if ('fnew' in d) create();
  else if (d.fs) step(d.id, d.fs);
  else if (d.fe) edit(d.fe);
  else if (d.fc) cancel(d.fc);
  else if (d.fd) remove(d.fd);
}
// étapes atteintes jusqu'à « to » : date et auteur gardés, ceux d'après effacés (comme le script)
function stepsTo(x, to, at, by) {
  const k = STEPS.indexOf(to), st = {};
  STEPS.slice(1).forEach((s, i) => { if (i < k) st[s] = (x.steps && x.steps[s]) || { at, by }; });
  return st;
}
async function step(id, to) {
  const cur = find(id); if (!cur || cur.state === to) return;
  const at = now(), next = { ...cur, state: to, steps: stepsTo(cur, to, at, (ctx.me && ctx.me()) || '?'), reason: '', updatedAt: at };
  upsert(next); begin();
  ctx.toast(t('fo.ok.' + to));
  changed();
  try {
    const r = await call('orderStep', { id, to });
    if (find(id) === next) upsert(r);
  } catch (e) {
    if (find(id) === next) upsert(cur); else load(true).catch(() => {});
    ctx.toast(errText(e), 'err');
  } finally { end(); changed(); }
}
async function cancel(id) {
  const x = find(id); if (!x) return;
  const reason = await reasonBox(x);
  if (reason === null) return;
  const cur = find(id); if (!cur) return;
  const at = now(), next = { ...cur, state: 'cancelled', steps: { ...(cur.steps || {}), cancelled: { at, by: (ctx.me && ctx.me()) || '?' } }, reason, updatedAt: at };
  upsert(next); begin(); ctx.toast(t('fo.ok.cancelled')); changed();
  try {
    const r = await call('orderCancel', { id, reason });
    if (find(id) === next) upsert(r);
  } catch (e) {
    if (find(id) === next) upsert(cur); else load(true).catch(() => {});
    ctx.toast(errText(e), 'err');
  } finally { end(); changed(); }
}
// confirmation d'annulation ; un admin peut donner un motif (affiché sur la commande)
function reasonBox(x) {
  return new Promise(res => {
    const adm = DATA.admin;
    const m = modal(`${mhead(te('fo.cancelQ'))}<p class="note">${te('fo.cancelT')}</p>
      <form id="fox">${adm ? `<label class="field"><span>${te('fo.reasonL')}</span><input name="r" maxlength="200" placeholder="${te('fo.reasonP')}" autocomplete="off"></label>` : ''}
      <div class="macts"><button type="button" class="btn ghost" data-close>${te('fo.keep')}</button><button class="btn danger solid">${te('fo.cancel')}</button></div></form>`);
    let done = false;
    const F = $('#fox', m.w);
    (F.r || $('button.danger', m.w)).focus();
    F.addEventListener('submit', e => { e.preventDefault(); done = true; const v = F.r ? F.r.value.trim() : ''; m.close(); res(v); });
    m.onClose = () => { if (!done) res(null); };
  });
}
async function remove(id) {
  const x = find(id); if (!x) return;
  if (!await ctx.ask({ title: t('fo.delQ'), text: t('fo.delT'), ok: t('fo.del'), danger: true })) return;
  DATA.orders = DATA.orders.filter(a => a.id !== id); begin(); ctx.toast(t('fo.ok.deleted')); changed();
  try { await call('orderDelete', { id }); }
  catch (e) { if (!find(id)) DATA.orders.push(x); ctx.toast(errText(e), 'err'); }
  finally { end(); changed(); }
}

/* ---------- fenêtres ---------- */
// sticky : ne se ferme ni en cliquant à côté ni avec Échap ; Échap ne ferme que la fenêtre du dessus
function modal(html, cls = 'wide', sticky = false) {
  const tip = document.getElementById('vtip'); if (tip) tip.hidden = true;
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox sk-m ${cls}" role="dialog" aria-modal="true"><div class="in">${html}</div></div>`;
  document.body.appendChild(w);
  const api = { w, onClose: null };
  const top = () => { const all = document.querySelectorAll('.modal'); return all[all.length - 1] === w; };
  const key = e => { if (e.key === 'Escape' && top() && !sticky) { e.stopImmediatePropagation(); api.close(); } };
  api.close = () => { if (!w.isConnected) return; w.remove(); document.removeEventListener('keydown', key); if (api.onClose) api.onClose(); };
  document.addEventListener('keydown', key);
  w.addEventListener('click', e => { if ((e.target === w && !sticky) || e.target.closest('[data-close]')) api.close(); });
  return api;
}
const mhead = (title, attr = 'data-close') => `<div class="sk-mh"><h3>${title}</h3><button type="button" class="icon-btn" ${attr} aria-label="${te('sk.close')}">${SV.close}</button></div>`;

/* ---------- passer ou modifier une commande ---------- */
export async function create() { builder(null); }
function edit(id) { const x = find(id); if (x) builder(x); }

async function builder(x) {
  try { await Promise.all([load(), catalog()]); } catch (e) { ctx.toast(errText(e), 'err'); return; }
  await SK.load().catch(() => null);   // stockpiles pour l'autocomplétion du lieu (pas bloquant)
  const st = x ? { id: x.id, lines: x.lines.map(l => ({ ...l })), due: x.due, place: x.place || '', placeId: x.placeId || '', note: x.note || '', createdAt: x.createdAt }
    : { id: '', lines: [], due: up15(now() + 24 * 36e5), place: '', placeId: '', note: '', createdAt: 0 };
  openBuilder(st);
}
function openBuilder(st) {
  const items = pickable(), B = { cat: '', q: '', dirty: false };
  const base = () => st.createdAt || now(), minDue = () => up15(base() + DATA.min * 36e5 - 6e4);
  const z = zone();
  const m = modal(`${mhead(te(st.id ? 'fo.editT' : 'fo.newT'), 'data-bx')}
    <form class="td-bf fo-bf" id="fof" autocomplete="off">
      <div class="field fo-when"><span>${te('fo.dueL')}</span><input type="datetime-local" name="due" required step="900">
        <div class="fo-qd" role="group" aria-label="${te('fo.quick')}">${[DATA.min, 24, 48, 72].filter((v, i, a) => a.indexOf(v) === i).map(h => `<button type="button" data-qh="${h}">+${h} h</button>`).join('')}</div>
        <small class="fo-hint" id="fodh" aria-live="polite"></small></div>
      <div class="field"><span>${te('fo.placeL')}</span><div class="sk-find sk-ac fo-ac"><span class="sk-aci">${SV.pin}</span><input name="place" maxlength="120" value="${esc(st.place)}" placeholder="${te('fo.placeP')}"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="fopl" autocomplete="off" spellcheck="false"><div class="sk-sug" id="fopl" role="listbox" aria-label="${te('fo.placeL')}" hidden></div></div>
        <small class="fo-hint">${te('fo.placeT')}</small></div>
      <label class="field fo-wide"><span>${te('fo.noteL')}</span><textarea name="note" maxlength="500" rows="2" placeholder="${te('fo.noteP')}">${esc(st.note)}</textarea></label>
    </form>
    <section class="td-sel"><h4>${te('fo.lines')} <small id="fon"></small></h4><div id="fol"></div></section>
    <section class="td-pick"><p class="note">${te('fo.pickT')}</p>
      <div class="td-pt"><div class="sk-cats" id="foc" role="group" aria-label="${te('sk.cats')}"></div><div class="sk-find">${SV.search}<input type="search" id="foq" placeholder="${te('sk.find')}" aria-label="${te('sk.find')}" autocomplete="off" spellcheck="false"></div></div>
      <div class="sk-grid td-g2" id="fog"></div></section>
    <div class="macts td-bx"><button type="button" class="btn ghost" data-bx>${te('confirm.cancel')}</button><button type="button" class="btn brass" id="fosave">${SV.send}<span>${te(st.id ? 'fo.save' : 'fo.send')}</span></button></div>`, 'td-b fo-b', true);
  if (ctx.bindTips) ctx.bindTips(m.w);
  const F = $('#fof', m.w);
  F.due.min = toLocal(minDue());
  F.due.value = toLocal(Math.max(st.due, minDue()));
  // date choisie : « dans 1 j 4 h », fuseau de la personne, délai minimum
  const dueHint = () => {
    const v = fromLocal(F.due.value), el = $('#fodh', m.w);
    const tz = z ? t('fo.tz', { z }) : '';
    if (!Number.isFinite(v)) { el.textContent = [tz, t('fo.minT', { h: DATA.min })].filter(Boolean).join(' · '); el.classList.remove('bad'); return; }
    const bad = v < minDue();
    el.textContent = bad ? t('err.order_due') : [t('fo.inCap', { t: dur((v - now()) / 36e5) }), tz].filter(Boolean).join(' · ');
    el.classList.toggle('bad', bad);
  };
  dueHint();
  F.due.addEventListener('input', () => { B.dirty = true; dueHint(); });
  m.w.querySelector('.fo-qd').addEventListener('click', e => { const b = e.target.closest('[data-qh]'); if (!b) return; F.due.value = toLocal(Math.max(minDue(), up15(now() + +b.dataset.qh * 36e5))); B.dirty = true; dueHint(); });
  autoPlace(F.place, $('#fopl', m.w), st, () => { B.dirty = true; });
  const lines = () => {
    $('#fon', m.w).textContent = st.lines.length ? `(${st.lines.length})` : '';
    $('#fol', m.w).innerHTML = st.lines.length ? `<ul class="td-ll">${st.lines.map(l => { const o = item(l.key);
      return `<li><button type="button" class="td-lc" data-ek="${esc(l.key)}">${icon(o)}<span><b>${esc(nameOf(o))}</b><small>${esc(qtyText(o, l.n))}</small></span></button><button type="button" class="icon-btn" data-rk="${esc(l.key)}" aria-label="${te('fo.remove')}" title="${te('fo.remove')}">${SV.close}</button></li>`; }).join('')}</ul>` : `<p class="empty">${te('fo.noLines')}</p>`;
  };
  const draw = () => {
    const f = fold(B.q).trim(), cats = SK.CATS.filter(g => items.some(o => o.cat === g)), cat = cats.includes(B.cat) ? B.cat : '';
    $('#foc', m.w).innerHTML = [['', SV.all, t('sk.cat.all')], ...cats.map(g => [g, SK.catIcon(g), SK.catLabel(g)])].map(([g, ic, label]) =>
      `<button type="button" data-cat="${g}" class="${g === cat ? 'on' : ''}" aria-pressed="${g === cat}" aria-label="${esc(label)}" title="${esc(label)}">${ic}</button>`).join('') + `<span class="sk-catn">${esc(cat ? SK.catLabel(cat) : t('sk.cat.all'))}</span>`;
    const list = items.filter(o => (!cat || o.cat === cat) && (!f || rank(o, f) >= 0))
      .sort((a, b) => f ? rank(a, f) - rank(b, f) || a.ord - b.ord : SK.CATS.indexOf(a.cat) - SK.CATS.indexOf(b.cat) || a.ord - b.ord);
    $('#fog', m.w).innerHTML = list.map(o => {
      const n = SK.stockAt('', o.key), line = st.lines.find(l => l.key === o.key), w = whereOf(o);
      const tip = [n ? t('fo.inStock', { n: nf(n) }) : '', w ? t('fo.madeAt', { w }) : '', line ? t('fo.inOrder', { q: qtyText(o, line.n) }) : ''].filter(Boolean).join('\n');
      return `<button type="button" class="sk-s co-s td-it${line ? ' in' : ''}" data-pk="${esc(o.key)}" data-tv="${esc(nameOf(o))}" data-tip="${esc(tip)}" aria-label="${esc(nameOf(o) + (tip ? ', ' + tip.split('\n').join(' · ') : ''))}">
        ${icon(o)}${n ? `<b>${nf(n)}</b>` : ''}${line ? `<i class="td-ck">${SV.check}</i>` : ''}</button>`;
    }).join('') || `<p class="empty">${te('sk.noMatch')}</p>`;
  };
  const after = () => { B.dirty = true; lines(); draw(); };
  lines(); draw();
  m.w.addEventListener('click', async e => {
    const c = e.target.closest('[data-cat]'); if (c) { B.cat = c.dataset.cat; draw(); return; }
    const p = e.target.closest('[data-pk]'); if (p) { itemWindow(st, p.dataset.pk, after); return; }
    const ek = e.target.closest('[data-ek]'); if (ek) { itemWindow(st, ek.dataset.ek, after); return; }
    const rk = e.target.closest('[data-rk]'); if (rk) { st.lines = st.lines.filter(l => l.key !== rk.dataset.rk); after(); return; }
    if (e.target.closest('[data-bx]')) {
      if (B.dirty && !await ctx.ask({ title: t('fo.discardQ'), text: t('td.discardT'), ok: t('td.discard'), danger: true })) return;
      m.close();
    }
  });
  const q = $('#foq', m.w);
  q.addEventListener('input', () => { B.q = q.value; draw(); });
  F.addEventListener('input', () => { B.dirty = true; });
  F.addEventListener('submit', e => e.preventDefault());
  $('#fosave', m.w).addEventListener('click', () => {
    st.note = F.note.value.trim(); st.place = F.place.value.trim();
    if (!st.place) st.placeId = '';
    const due = fromLocal(F.due.value);
    if (!st.lines.length) { ctx.toast(t('fo.needLines'), 'err'); return; }
    if (!Number.isFinite(due)) { ctx.toast(t('fo.needDue'), 'err'); F.due.focus(); return; }
    if (due < minDue()) { ctx.toast(t('err.order_due'), 'err'); F.due.focus(); return; }
    st.due = due;
    m.close();
    send(st);
  });
}
// envoi : la commande s'affiche tout de suite (identifiant provisoire « tmp… »), puis la réponse du script la remplace ;
// s'il refuse, elle est retirée (ou remise comme avant) et la fenêtre se rouvre avec ce qui avait été saisi
async function send(st) {
  const payload = { id: st.id || undefined, lines: st.lines.map(l => ({ key: l.key, n: l.n })), due: st.due, place: st.place, placeId: st.placeId, note: st.note };
  const at = now(), cur = st.id ? find(st.id) : null;
  const next = cur ? { ...cur, lines: payload.lines, due: st.due, place: st.place, placeId: st.place ? st.placeId : '', note: st.note, updatedAt: at }
    : { id: 'tmp' + at.toString(36), state: 'pending', lines: payload.lines, due: st.due, place: st.place, placeId: st.place ? st.placeId : '', note: st.note, createdAt: at, updatedAt: at, by: (ctx.me && ctx.me()) || '?', mine: true, steps: {}, reason: '' };
  upsert(next); begin();
  if (!cur && filt() === 'done') { try { localStorage.setItem(KEY, 'mine'); } catch (e) { /* réglage non gardé */ } }
  ctx.toast(t(cur ? 'fo.ok.saved' : 'fo.ok.sent'));
  if (ui) changed(); else { if (ctx.onData) ctx.onData(); location.hash = '#/commandes'; }
  try {
    const r = await call('orderSave', payload);
    if (find(next.id) === next) { if (!cur) DATA.orders = DATA.orders.filter(a => a.id !== next.id); upsert(r); }
  } catch (e) {
    if (find(next.id) === next) { if (cur) upsert(cur); else DATA.orders = DATA.orders.filter(a => a.id !== next.id); }
    ctx.toast(errText(e), 'err');
    openBuilder(st);
  } finally { end(); changed(); }
}
// une ligne : la quantité (caisses, litres ou nombre), avec le bâtiment qui fabrique l'objet et ce qui est déjà en stock
function itemWindow(st, key, after) {
  const o = item(key), line = st.lines.find(l => l.key === key), w = whereOf(o), n = SK.stockAt('', key);
  const m = modal(`${mhead(esc(nameOf(o)))}
    <div class="sk-it fo-it">${icon(o)}<div><b>${esc(nameOf(o))}</b><p>${esc(SK.catLabel(o.cat))}${o.unit === 'c' && o.q > 1 ? ' · ' + te('sk.perCrate', { n: nf(o.q) }) : ''}</p>${w ? `<p>${te('fo.madeAt', { w })}</p>` : ''}${n ? `<p>${te('fo.inStock', { n: nf(n) })}</p>` : ''}</div></div>
    <form id="foi"><label class="field"><span>${esc(unitLabel(o))}</span><input name="n" inputmode="numeric" required value="${esc(line ? line.n : '')}" autocomplete="off"></label><p class="note td-prev" id="foip" aria-live="polite"></p>
      <div class="macts">${line ? `<button type="button" class="btn danger" id="form">${te('fo.remove')}</button>` : ''}<button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass">${te(line ? 'fo.okBtn' : 'fo.add')}</button></div></form>`);
  const F = $('#foi', m.w);
  const prev = () => { const v = num(F.n.value); $('#foip', m.w).textContent = Number.isFinite(v) && v > 0 ? qtyText(o, v) : ''; };
  F.addEventListener('input', prev); prev();
  F.n.focus(); F.n.select();
  F.addEventListener('submit', e => {
    e.preventDefault();
    const v = num(F.n.value);
    if (!Number.isFinite(v) || v < 1 || v > 1e6) { ctx.toast(t('err.invalid_number'), 'err'); return; }
    if (line) line.n = v; else st.lines.push({ key, n: v });
    m.close(); after();
  });
  const rm = $('#form', m.w);
  if (rm) rm.addEventListener('click', () => { st.lines = st.lines.filter(l => l.key !== key); m.close(); after(); });
}
// autocomplétion du lieu : nos stockpiles (ville · nom, hexagone, bâtiment) ; un autre texte reste possible (flèches, Entrée, Échap, clic)
function autoPlace(inp, box, st, dirty) {
  const pool = SK.piles();
  let list = [], act = -1;
  const label = p => `${p.label} (${p.hex})`;
  const draw = () => {
    box.hidden = !list.length; inp.setAttribute('aria-expanded', String(!!list.length));
    box.innerHTML = list.map((p, i) => `<div class="sk-so${i === act ? ' on' : ''}" role="option" id="fopo-${i}" aria-selected="${i === act}" data-po="${i}"><span class="fo-pb">${p.img}</span><span><b>${SK.itemMark(p.label, inp.value)}</b><small>${esc(p.hex)} · ${esc(p.bat)}</small></span></div>`).join('');
    if (act >= 0) inp.setAttribute('aria-activedescendant', 'fopo-' + act); else inp.removeAttribute('aria-activedescendant');
  };
  const calc = () => {
    const f = fold(inp.value).trim();
    const sc = p => { const a = fold(p.label), b = fold(p.hex); return !f ? 0 : a.startsWith(f) ? 0 : a.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : a.includes(f) ? 2 : b.includes(f) ? 3 : -1; };
    list = pool.filter(p => sc(p) >= 0 && fold(label(p)) !== f).sort((a, b) => sc(a) - sc(b)).slice(0, 8);
    act = -1; draw();
  };
  const pick = i => { const p = list[i]; if (!p) return; inp.value = label(p); st.placeId = p.id; list = []; act = -1; draw(); dirty(); };
  inp.addEventListener('input', () => { const p = pool.find(x => fold(label(x)) === fold(inp.value).trim()); st.placeId = p ? p.id : ''; calc(); });
  inp.addEventListener('focus', calc);
  inp.addEventListener('blur', () => { list = []; draw(); });
  inp.addEventListener('keydown', e => {
    const n = list.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); act = e.key === 'ArrowDown' ? (act + 1) % n : (act <= 0 ? n - 1 : act - 1); draw(); }
    else if (e.key === 'Enter' && n && act >= 0) { e.preventDefault(); pick(act); }
    else if (e.key === 'Escape' && n) { e.preventDefault(); e.stopPropagation(); list = []; draw(); }
  });
  box.addEventListener('pointerdown', e => { const o = e.target.closest('[data-po]'); if (o) { e.preventDefault(); pick(+o.dataset.po); } });
}
