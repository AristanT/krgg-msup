// Évènements : calendrier de la guilde. Évènements de l'onglet Événements du Discord KRGG (lus par le bot du script Google, toutes les 10 min)
// et évènements ajoutés sur le site (chacun pour les jeux dont il a le rôle ; il modifie ou supprime les siens, un admin du jeu tous ceux du jeu ;
// ceux de Discord se modifient sur Discord). Chaque évènement a son jeu, ou toute la guilde (couleur), et son type (icône). Le script ne donne à
// chacun que ceux qu'il peut voir sur Discord. Données : onglet Evenements du Sheet principal. Accueil de la guilde : le mois (homeCal) et les
// prochains (homeNext) ; accueil d'un jeu : les siens (gameRows, homeStrip pour Foxhole) ; barre violette en haut du site : ceux de Discord en
// cours ou dans les 24 h (bar).
import { t, locale, dur } from './i18n.js';
import { call, snap } from './api.js';
import { GAMES, GI, ghref, gid, gname, gshort } from './jeux.js';

export const KINDS = ['op', 'logi', 'build', 'train', 'meet', 'other'];
const LEN0 = 2 * 36e5;           // sans heure de fin : affiché « en cours » pendant 2 h
const AHEAD = 60 * 864e5;        // liste « À venir » : 60 jours
const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  voice: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.8" cy="9.5" r="2.4"/><path d="M15.6 14.6c2.6-.3 4.4 1.3 5 4.4"/></svg>',
  rep: '<svg viewBox="0 0 24 24"><path d="M4 11a7 7 0 0 1 12.5-4.3M20 4v4h-4M20 13a7 7 0 0 1-12.5 4.3M4 20v-4h4"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H9l-5 4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 14v3M10.5 15.5h3"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-4 3.8-6.2 7.5-6.2s6.7 2.2 7.5 6.2"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/></svg>',
  rfr: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 5v4h4M4 13a8 8 0 0 0 14.6 4.5M20 19v-4h-4"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/></svg>'
};
// icône de chaque type : viseur (opération), camion (logistique), marteau (build), chevrons de grade (entraînement), bulle (réunion), drapeau (autre)
export const KI = {
  op: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22"/></svg>',
  logi: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5H14V16H2.5zM14 9.5h3.8l3.2 3.6V16H14"/><circle cx="6.5" cy="17.6" r="1.9"/><circle cx="17" cy="17.6" r="1.9"/></svg>',
  build: '<svg viewBox="0 0 24 24"><g transform="rotate(45 12 12)"><rect x="6.5" y="3" width="11" height="4.5" rx="1"/><path d="M12 7.5V21"/></g></svg>',
  train: '<svg viewBox="0 0 24 24"><path d="m5 9.5 7-4.5 7 4.5M5 14.5 12 10l7 4.5M5 19.5l7-4.5 7 4.5"/></svg>',
  meet: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H9l-5 4z"/></svg>',
  other: '<svg viewBox="0 0 24 24"><path d="M5.5 21V4M5.5 4.5h11l-2.2 4 2.2 4h-11"/></svg>'
};

let ctx = null;              // fonctions de l'app : toast, ask, bindTips, demoBar, onData, me, isAdmin, ouvert (page d'un jeu ouverte)
let ui = null;               // page affichée : { el, q }
let DATA = null, DP = null;  // évènements, chargement en cours
let WG = 0, PW = 0;          // saisies affichées avant la réponse du script : un rechargement parti avant est ignoré
const V = { m: null, sel: '', g: '' };   // page : mois affiché (1er du mois, heure locale), jour choisi (AAAA-MM-JJ), jeu choisi ('' : tous)
const H = { m: null, sel: '', g: '' };   // accueil de la guilde : son mois à lui
const begin = () => { WG++; PW++; }, end = () => { PW = Math.max(0, PW - 1); };
const isTmp = id => String(id).startsWith('tmp');

/* ---------- outils ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const now = () => Date.now() + (DATA ? DATA.off : 0);
const pad = n => String(n).padStart(2, '0');
const dkey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayStart = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
const F = o => new Intl.DateTimeFormat(locale(), o);
const fTime = ms => F({ hour: '2-digit', minute: '2-digit' }).format(ms);
const fDay = ms => F({ weekday: 'long', day: 'numeric', month: 'long' }).format(ms);
const fDayShort = ms => F({ weekday: 'short', day: 'numeric', month: 'short' }).format(ms);
const fMonth = ms => F({ month: 'long', year: 'numeric' }).format(ms);
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
const toLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = v => { const x = v ? new Date(v).getTime() : NaN; return Number.isFinite(x) ? x : NaN; };
function errText(x) {
  const code = (x && x.code) || (x && x.message) || 'other', k = 'err.' + code, m = t(k);
  return m === k ? t('err.other', { e: code }) : m;
}
// « Aujourd'hui », « Demain », sinon le jour en toutes lettres
function relDay(ms, long = true) {
  const d = Math.round((dayStart(ms) - dayStart(now())) / 864e5);
  if (d === 0) return t('ev.today');
  if (d === 1) return t('ev.tomorrow');
  return long ? fDay(ms) : fDayShort(ms);
}
const kindOf = e => (KINDS.includes(e.kind) ? e.kind : 'other');
// jeu d'un évènement : sa couleur (classe g-…) partout ; script d'avant le 30/12/2026, sans jeu : Foxhole
const gameOf = e => gid(e.game === undefined ? 'foxhole' : e.game);
const month1 = ms => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
const finish = o => (o.x > o.s ? o.x : o.s + LEN0);
// état d'une date d'évènement : à venir, en cours, terminé, annulé
function stateOf(o) {
  if (o.e.status === 'cancelled') return 'cancelled';
  if (o.e.status === 'active' && !o.rep) return 'live';
  if (o.e.status === 'completed' && !o.rep) return 'done';
  const n = now();
  return n < o.s ? 'soon' : n < finish(o) ? 'live' : 'done';
}
function cdText(o) {
  const st = stateOf(o);
  if (st === 'soon') return t('ev.in', { t: dur((o.s - now()) / 36e5) });
  return t('ev.st.' + st);
}
const cdPill = (o, cls = '') => `<span class="ev-cd ${stateOf(o)} ${cls}" data-cd="${esc(o.e.id)}" data-s="${o.s}">${esc(cdText(o))}</span>`;
const timeRange = o => (o.x > o.s ? (dkey(o.x) === dkey(o.s) ? `${fTime(o.s)} – ${fTime(o.x)}` : `${fTime(o.s)} – ${fDayShort(o.x)} ${fTime(o.x)}`) : fTime(o.s));
const countText = n => t(n === 1 ? 'ev.interested1' : 'ev.interested', { n });

/* ---------- répétitions Discord : dates entre a et b ----------
   À partir de la prochaine date connue (Discord la met à jour après chaque séance), pas à pas dans le fuseau de la personne
   (même heure locale d'une semaine à l'autre). f : 0 annuelle, 1 mensuelle, 2 hebdomadaire, 3 quotidienne ; jours Discord : 0 = lundi. */
export function occ(e, a, b) {
  const len = e.end > e.start ? e.end - e.start : 0;
  const mk = s => ({ e, s, x: len ? s + len : 0, rep: s !== e.start });
  const R = e.rec;
  if (!R || e.status === 'cancelled' || e.status === 'completed') return e.start <= b && (len ? e.start + len : e.start + LEN0) >= a ? [mk(e.start)] : [];
  const out = [], f = Number(R.f), iv = Math.max(1, Number(R.i) || 1), d0 = new Date(e.start), stop = Number(R.e) || 0;
  const wd = Array.isArray(R.d) && R.d.length ? R.d.map(x => (Number(x) + 1) % 7) : null;
  const add = s => { if ((!stop || s <= stop) && s <= b && (len ? s + len : s + LEN0) >= a) out.push(mk(s)); };
  const days0 = Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate());
  if (f === 2 || f === 3) {
    const d = new Date(e.start);
    for (let i = 0; i < 800; i++) {
      const s = d.getTime();
      if (s > b || (stop && s > stop)) break;
      const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - days0) / 864e5);
      const on = f === 3 ? (wd ? wd.includes(d.getDay()) : days % iv === 0) : (wd ? wd.includes(d.getDay()) : d.getDay() === d0.getDay()) && Math.floor(days / 7) % iv === 0;
      if (on) add(s);
      d.setDate(d.getDate() + 1);
    }
  } else if (f === 1 || f === 0) {
    const nw = Array.isArray(R.n) && R.n[0] ? R.n[0] : null;
    for (let i = 0; i < 120; i++) {
      const m = f === 1 ? new Date(d0.getFullYear(), d0.getMonth() + i * iv, 1, d0.getHours(), d0.getMinutes()) : new Date(d0.getFullYear() + i * iv, d0.getMonth(), 1, d0.getHours(), d0.getMinutes());
      if (m.getTime() > b) break;
      const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      let day = d0.getDate();
      if (f === 1 && nw) { const js = (Number(nw.day) + 1) % 7, first = ((js - m.getDay() + 7) % 7) + 1; day = first + (Math.max(1, Number(nw.n) || 1) - 1) * 7; }
      if (day > last) continue;
      const s = new Date(m.getFullYear(), m.getMonth(), day, d0.getHours(), d0.getMinutes()).getTime();
      if (s >= e.start) add(s);
    }
  } else add(e.start);
  return out;
}
// toutes les dates d'évènements entre a et b, dans l'ordre ; g : un seul jeu
function occs(a, b, g = '') {
  if (!DATA) return [];
  return DATA.events.filter(e => !g || gameOf(e) === g).flatMap(e => occ(e, a, b)).sort((x, y) => x.s - y.s || String(x.e.title).localeCompare(String(y.e.title)));
}

/* ---------- données ---------- */
export function init(c) { ctx = c; }
// can : jeux où la personne peut ajouter un évènement ; site : admin du site (change le jeu d'un évènement Discord) ; resync : peut relire Discord
const shape = (d, off) => ({ t: Date.now(), off: off ?? (Number(d.now) || Date.now()) - Date.now(), can: Array.isArray(d.can) ? d.can : ['foxhole'], site: !!d.site, resync: !!(d.resync ?? d.admin),
  sync: d.sync || {}, events: Array.isArray(d.events) ? d.events : [], err: '' });
export function load(force = false) {
  if (DATA && !DATA.err && !force && Date.now() - DATA.t < 20000) return Promise.resolve(DATA);
  if (DP) return DP;
  const g = WG;
  DP = call('eventList').then(d => {
    DP = null;
    if (DATA && !DATA.err && (g !== WG || PW)) return DATA;   // une saisie est partie entre-temps : ce qu'on affiche est plus récent
    DATA = shape(d);
    snap.set('ev', d, { off: DATA.off });
    return DATA;
  }).catch(e => {
    DP = null;
    // script Google pas encore à jour (action inconnue, refusée par l'ancien script) : la page le dit, l'accueil n'affiche rien
    if (e && (e.code === 'unknown_action' || e.code === 'forbidden')) DATA = { ...shape({ events: [] }), err: 'unknown_action' };
    throw e;
  });
  return DP;
}
// ouverture : derniers évènements gardés dans le navigateur, affichés en attendant le script (t = 0 : rechargés tout de suite)
export function prime() {
  const o = snap.get('ev');
  if (!o || DATA) return Promise.resolve(false);
  DATA = { ...shape(o.d, o.off || 0), t: 0 };
  return Promise.resolve(true);
}
export const age = () => DATA ? Date.now() - DATA.t : Infinity;
export function reset() { DATA = null; DP = null; V.m = H.m = null; V.sel = V.g = ''; }
// bouton « Ajouter » : la personne a le jeu g, ou au moins un
export const canAdd = g => !!DATA && (g ? DATA.can.includes(g) : DATA.can.length > 0);
const find = id => DATA && DATA.events.find(e => e.id === id);
function upsert(e) {
  if (!e || !e.id) return;
  const i = DATA.events.findIndex(a => a.id === e.id);
  if (i >= 0) DATA.events[i] = e; else DATA.events.push(e);
}
const changed = () => { render(); if (ctx.onData) ctx.onData(); };
// évènements en cours ou qui commencent dans les h prochaines heures (pas les annulés) ; g : un seul jeu
export function soon(h = 48, g = '') {
  if (!DATA || DATA.err) return null;
  const n = now();
  return occs(n - 7 * 864e5, n + h * 36e5, g).filter(o => ['soon', 'live'].includes(stateOf(o)));
}
/* ---------- accueils ---------- */
// accueil de la guilde : le mois, avec la couleur de chaque jeu ; un clic sur un évènement ouvre sa fiche, sur un jour chargé la page Évènements
export function homeCal() {
  if (!H.m) H.m = month1(now());
  if (!DATA || DATA.err) return `<section class="box ev-cal"><h3>${te('nav.events')}</h3><p class="empty">${DATA ? esc(errText({ code: DATA.err })) : '…'}</p></section>`;
  return calBox(H, true);
}
// les n prochains, une ligne chacun : icône et nom du jeu
export function homeNext(n = 3) {
  const L = soon(AHEAD / 36e5);
  return `<section class="box hbox"><div class="shead"><h2>${te('ev.upcoming')}</h2><a class="link" href="#/evenements">${te('ev.homeAll')}</a></div>${!L ? '<p class="empty">…</p>' : L.length ? L.slice(0, n).map(o => nextRow(o, true)).join('') : `<p class="empty">${te('ev.noneUp')}</p>`}</section>`;
}
function nextRow(o, game) {
  const e = o.e, g = gameOf(e), live = stateOf(o) === 'live';
  return `<button type="button" class="mq-r g-${g}" data-ev="${esc(e.id)}" data-s="${o.s}"><span class="mq-ri">${game ? GI[g] : KI[kindOf(e)]}</span><span class="mq-rn"><b>${esc(e.title)}</b><small>${esc([live ? t('ev.st.live') : relDay(o.s, false), fTime(o.s), game ? '' : e.place].filter(Boolean).join(' · '))}</small></span>${game ? `<em>${esc(gshort(g))}</em>` : cdPill(o)}</button>`;
}
// accueil d'un jeu : ses prochains évènements ; null : pas encore reçus
export function gameRows(g, n = 6) {
  const L = soon(AHEAD / 36e5, g);
  return L && L.map(o => nextRow(o, false)).slice(0, n);
}
// clics d'un accueil (évènement, mois, jour) ; redraw : redessine l'accueil
export function homeBind(root, redraw) {
  root.addEventListener('click', c => {
    const ev = c.target.closest('[data-ev]'), mv = c.target.closest('[data-mv]'), day = c.target.closest('[data-day]');
    if (ev) return detail(ev.dataset.ev, +ev.dataset.s);
    if (mv) { const d = new Date(H.m || now()); H.m = mv.dataset.mv === '0' ? month1(now()) : new Date(d.getFullYear(), d.getMonth() + Number(mv.dataset.mv), 1).getTime(); return redraw(); }
    if (day && day.classList.contains('has')) location.hash = '#/evenements?jour=' + day.dataset.day;
  });
  root.addEventListener('keydown', k => { const d = k.target.closest && k.target.closest('.ev-d.has[data-day]'); if (d && k.target === d && (k.key === 'Enter' || k.key === ' ')) { k.preventDefault(); d.click(); } });
}
// accueil de Foxhole : ses évènements en cours ou des 48 prochaines heures, couleur du type (rien s'il n'y en a pas : cet accueil ne montre que l'urgent)
export function homeStrip(g = '') {
  const L = soon(48, g);
  if (!L || !L.length) return '';
  return `<section class="box hbox hev"><div class="shead hev-h"><div><p>${te('ev.h48Sub')}</p><h2>${te('ev.h48')}</h2></div><a class="link" href="#/evenements${g ? '?jeu=' + g : ''}">${te('ev.homeAll')}</a></div>
    <div class="hev-g">${L.slice(0, 3).map(o => {
      const e = o.e, k = kindOf(e);
      return `<a class="hev-t k-${k}" href="#/evenements?ev=${encodeURIComponent(e.id)}&s=${o.s}${g ? '&jeu=' + g : ''}"><span class="ev-ct"><span class="td-ty">${KI[k]}${te('ev.k.' + k)}</span>${cdPill(o, 'on-card')}</span>
        <b>${esc(e.title)}</b><small>${SV.clock}<span>${esc(relDay(o.s) + ' · ' + timeRange(o))}</span></small>${e.place ? `<small>${e.voice ? SV.voice : SV.pin}<span>${esc(e.place)}</span></small>` : ''}${e.count ? `<small>${SV.people}<span>${esc(countText(e.count))}</span></small>` : ''}</a>`;
    }).join('')}</div>${L.length > 3 ? `<p class="hnote">${te('ev.h48More', { n: L.length - 3 })}</p>` : ''}</section>`;
}

/* ---------- barre violette en haut du site (toutes les pages) ----------
   Évènement Discord en cours, sinon le prochain s'il commence dans les 24 h (BAR_H) ; s'il y en a d'autres dans ces 24 h : le suivant à droite
   (écran large) et « +N ». Un clic ouvre la fiche, avec les autres en bas. Rien à annoncer : barre cachée. */
const BAR_H = 24;
const barList = () => (soon(BAR_H) || []).filter(o => o.e.src === 'discord');
const dayTime = ms => (dkey(ms) === dkey(now()) ? fTime(ms) : `${relDay(ms, false)} ${fTime(ms)}`);
function barHTML(L) {
  const [o, n] = L, e = o.e, live = stateOf(o) === 'live', t0 = now();
  const when = !live ? relDay(o.s, false) + ' · ' + timeRange(o) : o.x > t0 ? t('ev.bar.until', { t: dayTime(o.x) }) : o.s <= t0 ? t('ev.bar.since', { t: dayTime(o.s) }) : '';
  return `<em class="evb-st${live ? ' live' : ''}">${live ? '<i class="pk-dot"></i>' + te('ev.st.live') : te('ev.inCap', { t: dur((o.s - t0) / 36e5) })}</em>
    <span class="evb-t">${GI[gameOf(e)]}<b>${esc(e.title)}</b></span>${when ? `<span class="evb-w">${SV.clock}${esc(when)}</span>` : ''}${e.place ? `<span class="evb-p">${e.voice ? SV.voice : SV.pin}<span>${esc(e.place)}</span></span>` : ''}
    <span class="evb-r">${n ? `<span class="evb-nx"><small>${stateOf(n) === 'live' ? te('ev.st.live') : esc(t('ev.bar.next') + ' · ' + dayTime(n.s))}</small><b>${esc(n.e.title)}</b></span><em class="evb-n${L.length > 2 ? '' : ' one'}"><i>+${L.length - 1}</i><i>+${L.length - 2}</i></em>` : ''}<span class="evb-go"><span>${te('ev.bar.more')}</span>${SV.next}</span></span>`;
}
export function bar() {
  const el = $('#evb'); if (!el) return;
  const L = barList(), h = L.length ? barHTML(L) : '', was = el.hidden;
  if (el.h !== h) el.innerHTML = el.h = h;
  el.hidden = !h;
  el.onclick = c => { const o = barList()[c.target.closest('.evb-nx') ? 1 : 0]; if (o) detail(o.e.id, o.s, true); };
  if (el.hidden !== was) window.dispatchEvent(new Event('resize'));   // la page change de hauteur : les cartes se recalent
}

/* ---------- page ---------- */
// #/evenements?jeu=ID : un seul jeu (et son menu, js/app.js) ; ?jour=AAAA-MM-JJ : jour choisi ; ?ev=ID&s=DATE : fiche ouverte
export function mount(el, q = {}) {
  ui = { el, q };
  if (!V.m) V.m = month1(now());
  V.g = q.jeu && gid(q.jeu) === q.jeu ? q.jeu : '';
  if (/^\d{4}-\d\d-\d\d$/.test(q.jour || '')) { V.sel = q.jour; V.m = month1(new Date(q.jour + 'T12:00').getTime()); }
  el.innerHTML = `<div class="wrap ev" id="ev">${DATA ? '' : '<p class="loading">…</p>'}</div>`;
  if (!el.dataset.evb) { el.dataset.evb = '1'; el.addEventListener('click', onClick); el.addEventListener('keydown', onKey); }
  if (DATA) { render(); openFromQuery(); }
  refresh().then(() => openFromQuery());
}
export function unmount() { ui = null; }
export function refresh(force = true) {
  return load(force).then(() => { if (ui) render(); if (ctx.onData) ctx.onData(); })
    .catch(x => { if (ui) { if (!DATA || DATA.err || !DATA.events.length) render(x); else ctx.toast(errText(x), 'err'); } if (ctx.onData) ctx.onData(); });
}
// lien depuis l'accueil : #/evenements?ev=ID&s=DATE ouvre la fiche (une seule fois)
function openFromQuery() {
  if (!ui || !ui.q || !ui.q.ev || ui.opened || !DATA || DATA.err) return;
  const e = find(ui.q.ev); if (!e) return;
  ui.opened = true;
  const s = Number(ui.q.s) || e.start;
  V.m = month1(s); V.sel = dkey(s);
  render();
  detail(e.id, s);
}
// toutes les 30 s : comptes à rebours
export function tick() {
  if (!ui || !DATA) return;
  $$('[data-cd]', ui.el).forEach(el => {
    const e = find(el.dataset.cd); if (!e) return;
    const o = { e, s: +el.dataset.s, x: e.end > e.start ? +el.dataset.s + (e.end - e.start) : 0, rep: +el.dataset.s !== e.start };
    el.textContent = cdText(o);
    el.className = el.className.replace(/\b(soon|live|done|cancelled)\b/, stateOf(o));
  });
}

function render(err) {
  if (!ui) return;
  const box = $('#ev', ui.el); if (!box) return;
  if (!DATA || DATA.err) {
    const x = DATA && DATA.err ? { code: DATA.err } : err;   // ancien script : « pas à jour » (refus d'un membre compris)
    box.innerHTML = `${ctx.demoBar()}<section class="box"><h3>${te('nav.events')}</h3><p class="note">${x ? esc(errText(x)) : '…'}</p></section>`;
    return;
  }
  const n = now();
  const up = occs(n - 7 * 864e5, n + AHEAD, V.g).filter(o => ['soon', 'live'].includes(stateOf(o)) || (o.e.status === 'cancelled' && o.s > n));
  // le mois (heure et titre dans chaque case ; téléphone : des points), les prochains évènements à côté (ou ceux du jour choisi), les jeux et les types dessous
  box.innerHTML = `${ctx.demoBar()}${syncNote()}<div class="ev-cols">
    <div class="ev-main">${calBox(V)}</div>
    <aside class="ev-side"><section class="box ev-list">${listHead()}${dayList(up)}</section>${legend()}</aside></div>`;
  if (ctx.bindTips) ctx.bindTips(box);
}

// état de la lecture de Discord : admins (problème à régler, bouton pour relire), membres (une ligne grise)
function syncNote() {
  const s = DATA.sync || {}, adm = DATA.resync;
  const when = s.at ? t('ev.sync.ok', { t: agoText(s.at) }) : t('ev.sync.never');
  if (adm && s.on === false) return `<section class="ev-warn"><i>${SV.info}</i><p>${te('ev.sync.no_bot')}</p></section>`;
  if (adm && s.on && !s.ok && s.err) return `<section class="ev-warn bad"><i>${SV.warn}</i><p><b>${te('ev.sync.err.' + (['blocked', 'auth', 'down', 'relay_key'].includes(s.err) ? s.err : 'down'))}</b><span>${esc(when)}</span></p><button type="button" class="btn sm" data-sync>${SV.rfr}<span>${te('ev.sync.btn')}</span></button></section>`;
  if (!s.on) return '';
  return `<p class="ev-sync">${SV.chat}<span>${esc(when)}${s.auto ? '' : ' · ' + te('ev.sync.lazy')}</span>${adm ? `<button type="button" class="link" data-sync>${te('ev.sync.btn')}</button>` : ''}</p>`;
}
function agoText(ms) {
  const sec = Math.round((ms - now()) / 1000), a = Math.abs(sec), r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (a < 45) return r.format(0, 'second');
  if (a < 3600) return r.format(Math.round(sec / 60), 'minute');
  if (a < 86400) return r.format(Math.round(sec / 3600), 'hour');
  return r.format(Math.round(sec / 86400), 'day');
}
// jeux à montrer : toute la guilde, ceux de la personne dont la page est ouverte, ceux qui ont un évènement, et le jeu choisi (g)
const shown = g0 => { const L = new Set([...DATA.can.filter(ctx.ouvert), g0]); DATA.events.forEach(e => L.add(gameOf(e))); return ['guilde', ...GAMES.filter(g => L.has(g))]; };
// couleurs : un clic garde un seul jeu ; types : leurs icônes
const legend = () => `<section class="box ev-leg"><h3>${te('ev.legend')}</h3><div class="ev-gl" role="group" aria-label="${te('ev.legend')}">${shown(V.g).map(g => `<button type="button" class="g-${g}${V.g === g ? ' on' : ''}" data-g="${g}" aria-pressed="${V.g === g}"><i></i>${esc(gname(g))}</button>`).join('')}</div>
  <p class="note">${te(V.g ? 'ev.legendOn' : 'ev.legendT')}</p>
  <h3 class="ev-lk">${te('ev.legendK')}</h3><ul>${KINDS.map(k => `<li><span class="ev-ic">${KI[k]}</span>${te('ev.k.' + k)}</li>`).join('')}</ul></section>`;

// mois : grille du lundi au dimanche ; dans chaque case l'heure puis le titre (2 au plus, sinon 1 et « +N ») ;
// téléphone : des points de la couleur du jeu sous le numéro du jour. st : V (page, 6 semaines) ou H (accueil, home : les semaines du mois, jeux dessous)
function calBox(st, home = false) {
  const m = new Date(st.m), first = new Date(m.getFullYear(), m.getMonth(), 1), off = (first.getDay() + 6) % 7;
  const nb = home ? Math.ceil((off + new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()) / 7) * 7 : 42;
  const a = addDays(first.getTime(), -off), b = addDays(a, nb) - 1, today = dkey(now()), mon = m.getMonth();
  const all = occs(a, b, st.g), by = {};
  all.forEach(o => { const k = dkey(o.s); (by[k] = by[k] || []).push(o); });
  const wd = [...Array(7)].map((_, i) => F({ weekday: 'short' }).format(addDays(a, i)));
  const cells = [...Array(nb)].map((_, i) => {
    const ms = addDays(a, i), k = dkey(ms), d = new Date(ms), list = by[k] || [];
    const cls = [d.getMonth() !== mon ? 'out' : '', k === today ? 'today' : '', k < today ? 'past' : '', k === st.sel ? 'sel' : '', list.length ? 'has' : ''].filter(Boolean).join(' ');
    const max = 2, chips = list.slice(0, list.length > max ? max - 1 : max).map(o => `<button type="button" class="ev-chip g-${gameOf(o.e)}${o.e.status === 'cancelled' ? ' cx' : ''}${stateOf(o) === 'done' ? ' dn' : ''}" data-ev="${esc(o.e.id)}" data-s="${o.s}" title="${esc(fTime(o.s) + ' · ' + o.e.title + ' · ' + gname(gameOf(o.e)))}"><i></i><time>${esc(fTime(o.s))}</time><span>${esc(o.e.title)}</span></button>`).join('')
      + (list.length > max ? `<button type="button" class="ev-more" data-day="${k}">${te('ev.more', { n: list.length - max + 1 })}</button>` : '');
    const dots = list.length ? `<span class="ev-dots">${list.slice(0, 4).map(o => `<i class="g-${gameOf(o.e)}${o.e.status === 'cancelled' ? ' cx' : ''}"></i>`).join('')}</span>` : '';
    const lbl = F({ weekday: 'long', day: 'numeric', month: 'long' }).format(ms) + (list.length ? ', ' + t('ev.nDay', { n: list.length }) : '');
    return `<div class="ev-d ${cls}" data-day="${k}" role="gridcell"${home && !list.length ? '' : ' tabindex="0"'} aria-label="${esc(lbl)}"${k === st.sel ? ' aria-selected="true"' : ''}><b>${d.getDate()}</b><div class="ev-cs">${chips}</div>${dots}</div>`;
  }).join('');
  return `<section class="box ev-cal"><div class="ev-mnav">
      <button type="button" class="icon-btn" data-mv="-1" aria-label="${te('ev.prev')}" title="${te('ev.prev')}">${SV.prev}</button>
      <h2><span class="ml">${esc(fMonth(st.m))}</span><span class="ms">${esc(F({ month: 'short', year: 'numeric' }).format(st.m))}</span></h2>
      <button type="button" class="icon-btn" data-mv="1" aria-label="${te('ev.next')}" title="${te('ev.next')}">${SV.next}</button>
      <button type="button" class="btn sm ghost" data-mv="0">${te('ev.today')}</button></div>
    <div class="ev-grid" role="grid" aria-label="${esc(fMonth(st.m))}">${wd.map(x => `<span class="ev-wd" aria-hidden="true">${esc(x)}</span>`).join('')}${cells}</div>${home ? `<p class="mq-leg">${shown(st.g).map(g => `<span class="g-${g}"><i></i>${esc(gname(g))}</span>`).join('')}</p>` : ''}</section>`;
}

// liste à côté du mois : le jour choisi, sinon les prochains évènements
function listHead() {
  if (!V.sel) return `<div class="shead ev-lh"><h2>${te('ev.upcoming')}</h2></div>`;
  return `<div class="shead ev-lh"><div><p>${te('ev.dayOf')}</p><h2>${esc(relDay(new Date(V.sel + 'T12:00').getTime()))}</h2></div><button type="button" class="link" data-unsel>${te('ev.seeAll')}</button></div>`;
}
function dayList(up) {
  let list = up;
  if (V.sel) { const a = new Date(V.sel + 'T00:00').getTime(); list = occs(a, addDays(a, 1) - 1, V.g).filter(o => dkey(o.s) === V.sel); }
  else list = up.slice(0, 8);
  if (!list.length) return `<p class="empty">${te(V.sel ? 'ev.noneDay' : 'ev.noneUp')}</p>${V.sel || !canAdd(V.g) ? '' : addCta()}`;
  return `<div class="ev-rows">${list.map(o => row(o)).join('')}</div>`;
}
const addCta = () => `<button type="button" class="btn brass ev-cta" data-new>${SV.plus}<span>${te('ev.new')}</span></button>`;
// une ligne : type dans une case à la couleur du jeu, titre, jour et heure, lieu, jeu, intéressés ; compte à rebours à droite
function row(o, day = !V.sel) {
  const e = o.e, k = kindOf(e), g = gameOf(e), sub = [day ? relDay(o.s, false) + ' · ' + fTime(o.s) : timeRange(o), e.place].filter(Boolean).join(' · ');
  return `<button type="button" class="ev-row g-${g}${e.status === 'cancelled' ? ' cx' : ''}${isTmp(e.id) ? ' tmp' : ''}" data-ev="${esc(e.id)}" data-s="${o.s}">
    <span class="ev-ic">${KI[k]}</span><span class="ev-rn"><b>${esc(e.title)}</b><small>${esc(sub)}</small>
    <small class="ev-rm"><em class="ev-gm"><i></i>${esc(gshort(g))}</em>${e.src === 'discord' ? `<em class="ev-src">${SV.chat}Discord</em>` : `<em class="ev-src site">${te('ev.src.site')}</em>`}${e.count ? `<em>${SV.people}${esc(String(e.count))}</em>` : ''}${o.rep || e.rec ? `<em>${SV.rep}${te('ev.repShort')}</em>` : ''}</small></span>
    ${cdPill(o)}</button>`;
}

/* ---------- interactions ---------- */
function onClick(e) {
  if (!ui || !$('#ev', ui.el)) return;
  const t0 = e.target;
  const ev = t0.closest('[data-ev]');
  if (ev && $('#ev', ui.el).contains(ev)) { detail(ev.dataset.ev, +ev.dataset.s); return; }
  const mv = t0.closest('[data-mv]');
  if (mv) {
    const d = new Date(V.m);
    if (mv.dataset.mv === '0') { const n = new Date(now()); V.m = new Date(n.getFullYear(), n.getMonth(), 1).getTime(); V.sel = ''; }
    else V.m = new Date(d.getFullYear(), d.getMonth() + Number(mv.dataset.mv), 1).getTime();
    render(); return;
  }
  if (t0.closest('[data-unsel]')) { V.sel = ''; render(); return; }
  const gb = t0.closest('[data-g]');
  if (gb) { V.g = V.g === gb.dataset.g ? '' : gb.dataset.g; render(); const x = $(`[data-g="${gb.dataset.g}"]`, ui.el); if (x) x.focus({ preventScroll: true }); return; }
  if (t0.closest('[data-new]')) { create(); return; }
  if (t0.closest('[data-sync]')) { syncNow(); return; }
  const day = t0.closest('[data-day]');
  if (day) pickDay(day.dataset.day);
}
function onKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest('.ev-d[data-day]');
  if (!el) return;
  e.preventDefault();
  pickDay(el.dataset.day);
}
function pickDay(k) {
  V.sel = V.sel === k ? '' : k;
  const d = new Date(k + 'T12:00');
  if (d.getMonth() !== new Date(V.m).getMonth()) V.m = month1(d.getTime());
  render();
  const L = $('.ev-list', ui.el);
  if (L && window.innerWidth <= 1100) L.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function syncNow() {
  const b = $$('[data-sync]', ui.el); b.forEach(x => { x.disabled = true; });
  ctx.toast(t('ev.syncing'));
  try {
    const d = await call('eventSync');
    DATA = shape(d); snap.set('ev', d, { off: DATA.off });
    ctx.toast(DATA.sync.ok ? t('ev.synced') : t('ev.sync.err.' + (DATA.sync.err || 'down')), DATA.sync.ok ? 'ok' : 'err');
  } catch (x) { ctx.toast(errText(x), 'err'); }
  changed();
}

/* ---------- fenêtres ---------- */
export function modal(html, cls = '', sticky = false) {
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
export const mhead = (title, attr = 'data-close') => `<div class="sk-mh"><h3>${title}</h3><button type="button" class="icon-btn" ${attr} aria-label="${te('sk.close')}">${SV.close}</button></div>`;
// description : texte, liens https cliquables, **gras**, dates Discord <t:…> dans le fuseau de la personne
export function richText(s) {
  return esc(s).replace(/&lt;t:(\d+)(?::(\w))?&gt;/g, (m, n, f) => { const ms = +n * 1000; return `<time>${esc(f === 'R' ? agoText(ms) : f === 't' || f === 'T' ? fTime(ms) : fDay(ms) + ' · ' + fTime(ms))}</time>`; })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/https:\/\/[^\s<>"']+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
}
// description en texte simple (fichier .ics) : dates Discord lisibles, sans **
const plain = s => String(s || '').replace(/<t:(\d+)(?::\w)?>/g, (m, n) => fDayShort(+n * 1000) + ' ' + fTime(+n * 1000)).replace(/\*\*([^*]+)\*\*/g, '$1');
const canEdit = e => e.src === 'site' && !isTmp(e.id) && (e.edit ?? (e.mine || ctx.isAdmin()));   // edit : calculé par le script (auteur, admin du jeu ou du site)
const repText = R => { const f = Number(R.f), i = Math.max(1, Number(R.i) || 1); return f === 2 && i > 1 ? t('ev.rep.w2', { n: i }) : t('ev.rep.' + (['y', 'm', 'w', 'd'][f] || 'w')); };

// fiche d'un évènement (une de ses dates s'il se répète)
function detail(id, s, fromBar = false) {
  const e = find(id); if (!e) { ctx.toast(t('ev.notFound'), 'err'); return; }
  const o = { e, s: s || e.start, x: e.end > e.start ? (s || e.start) + (e.end - e.start) : 0, rep: !!s && s !== e.start }, k = kindOf(e), g = gameOf(e);
  const z = zone(), st = stateOf(o), pick = e.src === 'discord' && DATA.site;
  const by = e.src === 'discord' ? (e.by ? t('ev.byDiscord', { who: e.by }) : t('ev.byDiscord0')) : t('ev.bySite', { who: e.by || '?' });
  const also = fromBar ? barList().filter(a => a.e.id !== id || a.s !== o.s) : [];
  const acts = [];
  if (st !== 'cancelled') acts.push(`<button type="button" class="btn ghost" data-ics>${SV.cal}<span>${te('ev.ics')}</span></button>`);
  if (e.url) acts.push(`<a class="btn ${e.src === 'discord' ? 'dsc' : 'ghost'}" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${SV.ext}<span>${te(e.src === 'discord' ? 'ev.openDiscord' : 'ev.openLink')}</span></a>`);
  if (canEdit(e)) { acts.push(`<button type="button" class="btn ghost" data-del>${SV.trash}<span>${te('ev.del')}</span></button>`); acts.push(`<button type="button" class="btn brass" data-edit>${SV.pencil}<span>${te('ev.edit')}</span></button>`); }
  const m = modal(`<div class="ev-mh g-${g}${e.status === 'cancelled' ? ' cx' : ''}">
      <div class="ev-ct"><span class="td-ty">${GI[g]}${esc(gname(g))}</span><span class="td-ty">${KI[k]}${te('ev.k.' + k)}</span><span class="td-ty ev-dsc">${e.src === 'discord' ? SV.chat + 'Discord' : te('ev.src.site')}</span>${cdPill(o, 'on-card')}
        <button type="button" class="icon-btn ev-x" data-close aria-label="${te('sk.close')}">${SV.close}</button></div>
      <h3>${esc(e.title)}</h3>
      <p class="ev-cl">${SV.clock}<span><b>${esc(relDay(o.s))}</b> · ${esc(timeRange(o))}${z ? ` <small>· ${esc(t('ev.tz', { z }))}</small>` : ''}</span></p></div>
    ${e.img ? `<img class="ev-img" src="${esc(e.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <ul class="ev-facts">
      ${e.place ? `<li>${e.voice ? SV.voice : SV.pin}<span>${e.voice && e.chanUrl ? `<a href="${esc(e.chanUrl)}" target="_blank" rel="noopener noreferrer">${esc(e.place)}</a> <small>${te('ev.voice')}</small>` : esc(e.place)}</span></li>` : ''}
      ${e.src === 'discord' ? `<li title="${te('ev.interestedT')}">${SV.people}<span>${esc(countText(e.count || 0))} <small>${te('ev.onDiscord')}</small></span></li>` : ''}
      ${e.rec ? `<li>${SV.rep}<span>${esc(repText(e.rec))} <small>${te('ev.repT')}</small></span></li>` : ''}
      <li>${SV.user}<span>${esc(by)}</span></li>
      ${pick ? `<li class="ev-pg">${GI[g]}<label><span>${te('ev.gamePick')}</span><select data-game>${gameOpts(g)}</select></label></li>` : ''}</ul>
    ${e.desc ? `<div class="ev-desc">${richText(e.desc)}</div>` : ''}
    ${acts.length ? `<div class="macts ev-acts">${acts.join('')}</div>` : ''}
    ${also.length ? `<div class="ev-also"><h4>${te('ev.also')}</h4><div class="ev-rows">${also.map(a => row(a, true)).join('')}</div></div>` : ''}`, 'ev-m');
  m.w.addEventListener('click', ev => {
    const r = ev.target.closest('.ev-row');
    if (r) { m.close(); detail(r.dataset.ev, +r.dataset.s, true); }
    else if (ev.target.closest('[data-ics]')) ics(o);
    else if (ev.target.closest('[data-edit]')) { m.close(); form(e); }
    else if (ev.target.closest('[data-del]')) { m.close(); remove(e.id); }
  });
  if (pick) $('[data-game]', m.w).addEventListener('change', async c => {
    const v = c.target.value; c.target.disabled = true;
    try { upsert(await call('eventGame', { id: e.id, game: v })); m.close(); ctx.toast(t('ev.ok.game', { g: gname(v) })); changed(); detail(e.id, o.s, fromBar); }
    catch (x) { c.target.disabled = false; c.target.value = g; ctx.toast(errText(x), 'err'); }
  });
}
// choix du jeu : toute la guilde, puis les jeux (L : seulement ceux-là)
const gameOpts = (g, L = ['guilde', ...GAMES]) => L.map(x => `<option value="${x}"${x === g ? ' selected' : ''}>${esc(gname(x))}</option>`).join('');

// fichier .ics : Google Agenda, Outlook, calendrier du téléphone
function ics(o) {
  const e = o.e, z = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const tx = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = l => { const out = []; let s = l; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
  const desc = [plain(e.desc), e.url].filter(Boolean).join('\n\n');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KRGG HOME//Evenements//FR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:' + e.id + '-' + o.s + '@krgg-home', 'DTSTAMP:' + z(Date.now()), 'DTSTART:' + z(o.s), 'DTEND:' + z(finish(o)), 'SUMMARY:' + tx(e.title)];
  if (e.place) L.push('LOCATION:' + tx(e.place));
  if (desc) L.push('DESCRIPTION:' + tx(desc));
  if (e.url) L.push('URL:' + e.url);
  L.push('END:VEVENT', 'END:VCALENDAR');
  const blob = new Blob([L.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'krgg-' + (String(e.title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'evenement') + '.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- ajouter ou modifier un évènement du site ---------- */
export function create(day, game) {
  const base = day ? new Date(day + 'T21:00').getTime() : 0;
  const n = now(), d = new Date(n); d.setHours(21, 0, 0, 0);
  let s = base || d.getTime();
  if (s < n + 30 * 6e4) s = addDays(s, 1);
  form(null, s, game || V.g);
}
function form(e, s0, g0) {
  if (!DATA) return;
  // jeux proposés : ceux où la personne peut ajouter (toute la guilde : admins du site) ; un évènement garde toujours le sien
  const can = ['guilde', ...GAMES].filter(g => DATA.can.includes(g) || (e && gameOf(e) === g));
  if (!can.length) return;
  const st = e ? { id: e.id, title: e.title, kind: kindOf(e), game: gameOf(e), start: e.start, end: e.end, place: e.place, link: e.url || '', desc: e.desc }
    : { id: '', title: '', kind: g0 && g0 !== 'foxhole' ? 'other' : 'op', game: can.includes(g0) ? g0 : can.includes('foxhole') ? 'foxhole' : can[0], start: s0, end: 0, place: '', link: '', desc: '' };
  let dirty = false;
  const z = zone();
  const m = modal(`${mhead(te(st.id ? 'ev.editT' : 'ev.newT'), 'data-fx')}
    <form class="ev-f" id="evf" autocomplete="off" novalidate>
      <label class="field${can.length > 1 ? '' : ' ev-wide'}"><span>${te('ev.titleL')}</span><input name="title" maxlength="100" required value="${esc(st.title)}" placeholder="${te('ev.titleP')}"></label>
      ${can.length > 1 ? `<label class="field"><span>${te('ev.gameL')}</span><select name="game">${gameOpts(st.game, can)}</select></label>` : ''}
      <div class="field ev-wide"><span>${te('ev.kindL')}</span><div class="ev-kinds" role="radiogroup" aria-label="${te('ev.kindL')}">${KINDS.map(k => `<button type="button" role="radio" class="k-${k}${k === st.kind ? ' on' : ''}" aria-checked="${k === st.kind}" data-k="${k}"><span class="ev-ic">${KI[k]}</span>${te('ev.k.' + k)}</button>`).join('')}</div></div>
      <label class="field"><span>${te('ev.startL')}</span><input type="datetime-local" name="start" required step="300"><small class="fo-hint" id="evsh" aria-live="polite"></small></label>
      <label class="field"><span>${te('ev.endL')}</span><input type="datetime-local" name="end" step="300"><small class="fo-hint">${te('ev.endT')}</small></label>
      <label class="field"><span>${te('ev.placeL')}</span><input name="place" maxlength="120" value="${esc(st.place)}" placeholder="${te('ev.placeP')}"></label>
      <label class="field"><span>${te('ev.linkL')}</span><input name="link" maxlength="300" inputmode="url" value="${esc(st.link)}" placeholder="https://discord.com/channels/…"></label>
      <label class="field ev-wide"><span>${te('ev.descL')}</span><textarea name="desc" maxlength="1500" rows="3" placeholder="${te('ev.descP')}">${esc(st.desc)}</textarea></label>
    </form>
    <div class="macts"><button type="button" class="btn ghost" data-fx>${te('confirm.cancel')}</button><button type="button" class="btn brass" id="evsave">${st.id ? SV.pencil : SV.plus}<span>${te(st.id ? 'ev.save' : 'ev.add')}</span></button></div>`, 'wide ev-fm', true);
  const f = $('#evf', m.w);
  f.start.value = toLocal(st.start);
  if (st.end) f.end.value = toLocal(st.end);
  const hint = () => {
    const v = fromLocal(f.start.value), el = $('#evsh', m.w), tz = z ? t('ev.tz', { z }) : '';
    if (!Number.isFinite(v)) { el.textContent = tz; el.classList.remove('bad'); return; }
    const past = v < now() - 36e5 && !(st.id && v === st.start);
    el.textContent = past ? t('err.event_date') : [v > now() ? t('ev.inCap', { t: dur((v - now()) / 36e5) }) : t('ev.past'), tz].filter(Boolean).join(' · ');
    el.classList.toggle('bad', past);
  };
  hint();
  f.title.focus();
  f.addEventListener('input', ev => { dirty = true; if (ev.target === f.start) hint(); });
  f.addEventListener('submit', ev => ev.preventDefault());
  m.w.addEventListener('click', async ev => {
    const kb = ev.target.closest('[data-k]');
    if (kb) { st.kind = kb.dataset.k; dirty = true; $$('[data-k]', m.w).forEach(b => { const on = b === kb; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); return; }
    if (ev.target.closest('[data-fx]')) {
      if (dirty && !await ctx.ask({ title: t('ev.discardQ'), text: t('td.discardT'), ok: t('td.discard'), danger: true })) return;
      m.close();
    }
  });
  $('#evsave', m.w).addEventListener('click', () => {
    const v = { id: st.id, title: f.title.value.trim(), kind: st.kind, game: f.game ? f.game.value : st.game, start: fromLocal(f.start.value), end: f.end.value ? fromLocal(f.end.value) : 0, place: f.place.value.trim(), link: f.link.value.trim(), desc: f.desc.value.trim() };
    const bad = (msg, el) => { ctx.toast(msg, 'err'); if (el) el.focus(); };
    if (v.title.length < 2) return bad(t('ev.needTitle'), f.title);
    if (!Number.isFinite(v.start)) return bad(t('ev.needStart'), f.start);
    if ((!st.id || v.start !== st.start) && v.start < now() - 36e5) return bad(t('err.event_date'), f.start);
    if (v.end && (!Number.isFinite(v.end) || v.end <= v.start || v.end - v.start > 7 * 864e5)) return bad(t('err.event_end'), f.end);
    if (v.link && !/^https:\/\/[^\s<>"']+$/i.test(v.link)) return bad(t('err.event_link'), f.link);
    m.close();
    send(v);
  });
}
// envoi : l'évènement s'affiche tout de suite (identifiant provisoire « tmp… »), puis la réponse du script le remplace ;
// s'il refuse, il est retiré (ou remis comme avant) et la fenêtre se rouvre avec ce qui avait été saisi
async function send(v) {
  const payload = { id: v.id || undefined, title: v.title, kind: v.kind, game: v.game, start: v.start, end: v.end, place: v.place, link: v.link, desc: v.desc };
  const at = now(), cur = v.id ? find(v.id) : null;
  const next = cur ? { ...cur, title: v.title, kind: v.kind, game: v.game, start: v.start, end: v.end, place: v.place, url: v.link, desc: v.desc, updatedAt: at }
    : { id: 'tmp' + at.toString(36), src: 'site', title: v.title, desc: v.desc, kind: v.kind, game: v.game, start: v.start, end: v.end, place: v.place, voice: false, status: 'scheduled', count: null, img: '', rec: null, url: v.link, chanUrl: '', by: (ctx.me && ctx.me()) || '?', mine: true, createdAt: at, updatedAt: at };
  upsert(next); begin();
  V.m = month1(v.start); if (V.g && V.g !== v.game) V.g = '';
  ctx.toast(t(cur ? 'ev.ok.saved' : 'ev.ok.added'));
  if (ui || cur || location.hash === ghref(v.game)) changed(); else { if (ctx.onData) ctx.onData(); location.hash = '#/evenements'; }   // modifié depuis un accueil, ou ajouté depuis celui de son jeu : on y reste
  try {
    const r = await call('eventSave', payload);
    if (find(next.id) === next) { if (!cur) DATA.events = DATA.events.filter(a => a.id !== next.id); upsert(r); }
  } catch (x) {
    if (find(next.id) === next) { if (cur) upsert(cur); else DATA.events = DATA.events.filter(a => a.id !== next.id); }
    ctx.toast(errText(x), 'err');
    form(cur || null, v.start, v.game);
    const f = $('#evf'); if (f) { if (f.game) f.game.value = v.game; f.title.value = v.title; f.place.value = v.place; f.link.value = v.link; f.desc.value = v.desc; if (v.end) f.end.value = toLocal(v.end); f.start.value = toLocal(v.start); }
  } finally { end(); changed(); }
}
async function remove(id) {
  const e = find(id); if (!e) return;
  if (!await ctx.ask({ title: t('ev.delQ', { t: e.title }), text: t('ev.delT'), ok: t('ev.del'), danger: true })) return;
  DATA.events = DATA.events.filter(a => a.id !== id); begin(); ctx.toast(t('ev.ok.deleted')); changed();
  try { await call('eventDelete', { id }); }
  catch (x) { if (!find(id)) DATA.events.push(e); ctx.toast(errText(x), 'err'); }
  finally { end(); changed(); }
}
