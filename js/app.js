import { CONFIG } from './config.js';
import { t, setLang, lang, LANGS, locale, dur } from './i18n.js';
import { call, isMock, session, initMock } from './api.js';
import * as W from './warapi.js';

const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
// posées à la main ; hôtels de ville, reliques et safe houses viennent de l'API Foxhole
const MAKE = ['tunnel', 'bunker', 'encampment'];
const STATUSES = ['dark', 'green', 'orange', 'red', 'empty'];
const ROUTES = { accueil: 'home', carte: 'map', statistiques: 'stats', admin: 'admin' };
const SLUG = { home: 'accueil', map: 'carte', stats: 'statistiques', admin: 'admin' };
const TITLE = { home: 'nav.home', map: 'nav.map', stats: 'nav.stats', admin: 'nav.admin' };
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const S = {
  meta: null, user: null, war: { n: 0, active: false, start: 0 }, structures: [], recent: [], hist: null, users: null,
  offset: 0, lastSync: 0, sync: 'busy', page: 'home', query: {}, rail: localStorage.getItem('krgg.rail') !== '0',
  hide: load('krgg.hide', { types: [], statuses: [] }), view: null, sel: null, mode: null, map: null, mlayer: null,
  markers: new Map(), ghost: null, timers: [], tiles: null,
  points: [], marks: new Map(), marksSig: '', rmarkers: new Map(), card: null, circle: null, tip: null, rlayer: null, apiLayer: null,
  api: { items: [], at: 0, err: false, loading: null, icons: false }, links: new Map(), linkSig: ''
};
S.hide = Object.assign({ types: [], statuses: [], api: [] }, S.hide);

const I = {
  burger: '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h12M3 18h18"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3.5 11 12 4.5l8.5 6.5V20h-17z"/><path d="M9.5 20v-6h5v6"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M3.5 8 5.8 4h4.4l2.3 4-2.3 4H5.8zM12.5 13l2.3-4h4.4l2.3 4-2.3 4h-4.4zM3.5 16l2.3-4h4.4l2.3 4-2.3 4H5.8z"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M5 20v-8M10 20V5M15 20v-5M20 20V9M2.5 20h19"/></svg>',
  admin: '<svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 7.9 7.5 9.5 4.3-1.6 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/></svg>',
  logout: '<svg viewBox="0 0 24 24"><path d="M10 4H4.5v16H10M15 8l4 4-4 4M19 12H9"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>'
};
const LOGO = '<svg viewBox="0 0 32 28"><path d="M8.5 1.5h15L31 14l-7.5 12.5h-15L1 14z"/><path d="M11.5 7h9l4.3 7-4.3 7h-9L7.2 14z" stroke-width="1.2"/></svg>';
const EMBLEM = '<svg class="emblem" viewBox="0 0 120 104"><path class="o" d="M31 2h58l29 50-29 50H31L2 52z"/><path class="i" d="M40 18h40l20 34-20 34H40L20 52z"/><path class="c" d="M50 36h20l10 16-10 16H50L40 52z"/></svg>';

/* ---------- outils ---------- */
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const now = () => Date.now() + S.offset;
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const nf1 = v => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(v);
const isAdmin = () => S.user && S.user.role === 'admin';
const byId = id => S.structures.find(s => s.id === id);
const fdate = ms => new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
const fday = ms => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(ms);
function ago(ms) {
  const sec = Math.round((ms - now()) / 1000), a = Math.abs(sec), r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (a < 45) return r.format(0, 'second');
  if (a < 3600) return r.format(Math.round(sec / 60), 'minute');
  if (a < 86400) return r.format(Math.round(sec / 3600), 'hour');
  return r.format(Math.round(sec / 86400), 'day');
}
function hoursLeft(s) {
  if (!s.updatedAt) return 0;
  if (!s.conso) return s.msup > 0 ? Infinity : 0;
  return s.msup / s.conso - (now() - s.updatedAt) / 36e5;
}
const est = s => (!s.updatedAt || !s.conso) ? s.msup : Math.max(0, s.msup - s.conso * (now() - s.updatedAt) / 36e5);
function statusOf(s) { const h = hoursLeft(s); return h <= 0 ? 'empty' : h < 15 ? 'red' : h < 24 ? 'orange' : h < 48 ? 'green' : 'dark'; }
function leftText(s) {
  if (!s.updatedAt) return t('left.never');
  const h = hoursLeft(s);
  return h === Infinity ? t('left.inf') : h <= 0 ? t('left.empty') : dur(h);
}
function whenText(s) {
  const h = hoursLeft(s);
  if (!s.updatedAt || h === Infinity) return '';
  const at = now() + h * 36e5;
  return h > 0 ? t('card.emptyAt', { d: fdate(at) }) : t('card.emptySince', { d: fdate(at) });
}
function gauge(s, n = 12, per = 6) {
  const h = hoursLeft(s), on = !s.updatedAt ? 0 : h === Infinity ? n : Math.max(0, Math.min(n, Math.ceil(h / per)));
  return `<span class="gauge" data-g="${esc(s.id)}" data-n="${n}" data-p="${per}" aria-hidden="true">${'<i class="on"></i>'.repeat(on)}${'<i></i>'.repeat(n - on)}</span>`;
}
function errText(x) {
  const code = (x && x.code) || 'other', k = 'err.' + code, m = t(k);
  return m === k ? t('err.other', { e: code }) : m;
}
const warLabel = () => S.war.active || S.war.n ? t('war.n', { n: S.war.n }) : t('war.none');
function regionAt(x, y) {
  let best = null, bd = Infinity;
  for (const r of S.meta.regions) { const d = (r.cx - x) ** 2 + (r.cy - y) ** 2; if (d < bd) { bd = d; best = r; } }
  return best && Math.sqrt(bd) <= S.meta.hexW / 2 ? best.name : '';
}
function toast(msg, kind = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = msg; box.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}
function ask({ title, text = '', input = null, ok = t('confirm.ok'), danger = false }) {
  return new Promise(res => {
    const w = document.createElement('div');
    w.className = 'modal';
    w.innerHTML = `<div class="plate mbox" role="dialog" aria-modal="true" aria-labelledby="mt"><div class="in"><h3 id="mt">${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${input !== null ? `<input class="minput" value="${esc(input)}" maxlength="32">` : ''}<div class="macts"><button class="btn ghost" data-a="0">${te('confirm.cancel')}</button><button class="btn ${danger ? 'danger solid' : 'brass'}" data-a="1">${esc(ok)}</button></div></div></div>`;
    document.body.appendChild(w);
    const inp = $('.minput', w);
    (inp || $('[data-a="1"]', w)).focus();
    const done = v => { w.remove(); res(v); };
    w.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a === '1' ? (inp ? inp.value.trim() : true) : null); else if (e.target === w) done(null); });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter' && inp) done(inp.value.trim()); });
  });
}
const langsHTML = () => `<div class="langs" role="group" aria-label="Langue">${LANGS.map(([k, l]) => `<button data-l="${k}" class="${k === lang() ? 'on' : ''}" aria-pressed="${k === lang()}">${l}</button>`).join('')}</div>`;
function bindLangs(root, after) {
  $$('[data-l]', root).forEach(b => b.addEventListener('click', () => { if (b.dataset.l === lang()) return; leaveMap(); setLang(b.dataset.l); after(); }));
}
function upsert(s) { const i = S.structures.findIndex(x => x.id === s.id); if (i >= 0) S.structures[i] = s; else S.structures.push(s); relink(); }
// structures liées à une icône de l'API (clé API -> structure)
function relink() { S.links = new Map(S.structures.filter(s => s.apiKey).map(s => [s.apiKey, s])); }
function dropStructure(id) { S.structures = S.structures.filter(x => x.id !== id); relink(); }

/* ---------- démarrage et accès ---------- */
async function boot() {
  try { [S.meta, S.tiles] = await Promise.all(['data/map.json', 'data/tiles.json'].map(u => fetch(u).then(r => r.json()))); }
  catch (e) { document.body.textContent = 'KRGG HOME : data/map.json'; return; }
  if (isMock()) initMock(S.meta);
  window.addEventListener('hashchange', () => { if ($('.shell')) route(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.page === 'map' && !$('.modal')) { if (S.mode) cancelMode(); else if (S.card) closeCard(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user && Date.now() - S.lastSync > 30000) sync(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (isMock()) { window.__krgg = S; S.user = await call('me'); return enter(); }
  if (!session.get()) return gate();
  try { S.user = await call('me'); enter(); } catch (x) {
    if (x.code === 'blocked') return blocked();
    if (x.code === 'auth') session.clear();
    gate(x.code === 'auth' ? '' : errText(x));
  }
}

function enter() {
  stopTimers();
  if (S.user.role === 'pending') return pending();
  if (S.user.role === 'blocked') return blocked();
  shell();
  $('#view').innerHTML = '<p class="loading">…</p>';
  sync().then(route);
  S.timers.push(setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000), setInterval(tick, 30000),
    setInterval(() => { if (S.page === 'map' && document.visibilityState === 'visible') loadApi(true); }, 600000));
}
function stopTimers() { S.timers.forEach(clearInterval); S.timers = []; }

function loadGis() {
  return new Promise((ok, ko) => {
    if (window.google && google.accounts && google.accounts.id) return ok();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = ko;
    document.head.appendChild(s);
  });
}

async function gate(msg = '') {
  stopTimers();
  document.getElementById('app').innerHTML = `<div class="gate"><div class="gate-in">${EMBLEM}
    <h1 class="gate-title">KRGG HOME</h1>
    <p class="gate-lead">${te('login.lead')}</p>
    <p class="gate-cta">${te('login.cta')}</p>
    <div id="gbtn" class="gbtn">${isMock() ? `<button class="btn brass" id="demo">${te('login.demo')}</button>` : ''}</div>
    <p class="gate-err" id="gerr" role="alert">${esc(msg)}</p>
    ${langsHTML()}<a class="link gate-privacy" href="confidentialite.html">${te('privacy')}</a></div></div>`;
  bindLangs(document, () => gate());
  if (isMock()) { $('#demo').addEventListener('click', async () => { S.user = await call('me'); enter(); }); return; }
  try {
    await loadGis();
    google.accounts.id.initialize({ client_id: CONFIG.CLIENT_ID, callback: onCredential, cancel_on_tap_outside: true });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'signin_with', width: 280, locale: lang() === 'zh' ? 'zh_CN' : lang() });
  } catch (e) { $('#gerr').textContent = t('login.gis'); }
}

async function onCredential(resp) {
  try {
    const d = await call('login', { idToken: resp.credential });
    session.set(d.session); S.user = d.user; enter();
  } catch (x) { const el = $('#gerr'); if (el) el.textContent = x.code === 'blocked' ? t('err.blocked') : x.code === 'auth' ? t('login.fail') : errText(x); }
}

function pending(saved = false) {
  stopTimers();
  document.getElementById('app').innerHTML = `<div class="gate"><div class="gate-in">${EMBLEM}
    <h1 class="gate-title sm">${te('pending.title')}</h1>
    <p class="gate-lead">${te('pending.text')}</p>
    <form class="pform" id="pform"><label class="field"><span>${te('pending.pseudo')}</span><input name="p" value="${esc(S.user.pseudo)}" minlength="2" maxlength="32" required autocomplete="nickname"></label><button class="btn brass">${te('pending.save')}</button></form>
    <p class="${saved ? 'gate-ok' : 'gate-err'}" id="pmsg" role="status">${saved ? te('pending.saved') : ''}</p>
    <div class="gate-row">${langsHTML()}<button class="link" id="out">${te('logout')}</button></div></div></div>`;
  bindLangs(document, () => pending(saved));
  $('#out').addEventListener('click', logout);
  $('#pform').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('#pform button'); b.disabled = true;
    try { S.user = await call('setPseudo', { pseudo: e.target.p.value }); pending(true); }
    catch (x) { $('#pmsg').className = 'gate-err'; $('#pmsg').textContent = errText(x); b.disabled = false; }
  });
  S.timers.push(setInterval(async () => {
    try { const u = await call('me'); if (u.role !== 'pending') { S.user = u; enter(); } }
    catch (x) { if (x.code === 'blocked') blocked(); if (x.code === 'auth') { session.clear(); gate(); } }
  }, 30000));
}

function blocked() {
  stopTimers();
  document.getElementById('app').innerHTML = `<div class="gate"><div class="gate-in">${EMBLEM}
    <h1 class="gate-title sm">${te('blocked.title')}</h1><p class="gate-lead">${te('blocked.text')}</p>
    <div class="gate-row">${langsHTML()}<button class="link" id="out">${te('logout')}</button></div></div></div>`;
  bindLangs(document, blocked);
  $('#out').addEventListener('click', logout);
}

async function logout() {
  stopTimers(); leaveMap();
  if (!isMock()) { try { await call('logout'); } catch (e) { /* session déjà fermée */ } }
  session.clear(); S.user = null;
  try { if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); } catch (e) { /* rien */ }
  gate();
}

/* ---------- coque et navigation ---------- */
function shell() {
  const nav = [['home', 'nav.home'], ['map', 'nav.map'], ['stats', 'nav.stats']];
  if (isAdmin()) nav.push(['admin', 'nav.admin']);
  const name = S.user.pseudo || S.user.email;
  document.getElementById('app').innerHTML = `<div class="shell${S.rail ? ' open' : ''}">
    <aside class="rail">
      <button class="burger" id="burger" aria-expanded="${S.rail}" aria-label="${te(S.rail ? 'menu.close' : 'menu.open')}" title="${te(S.rail ? 'menu.close' : 'menu.open')}">${I.burger}</button>
      <div class="brand">${LOGO}<span>KRGG HOME</span></div>
      <nav class="nav">${nav.map(([p, k]) => `<a href="#/${SLUG[p]}" data-p="${p}" title="${te(k)}">${I[p]}<span>${te(k)}</span></a>`).join('')}</nav>
      <div class="rail-foot">
        <div class="who"><span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span><span><b>${esc(name)}</b><small>${te('role.' + S.user.role)}</small></span></div>
        <button class="navbtn" id="out" title="${te('logout')}">${I.logout}<span>${te('logout')}</span></button>
        <div class="rail-langs">${langsHTML()}</div>
      </div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <main class="main">
      <header class="topbar">
        <button class="icon-btn tb-burger" id="burger2" aria-label="${te('menu.open')}">${I.burger}</button>
        <h1 id="ptitle"></h1><span class="war-chip" id="warchip"></span><span class="grow"></span>
        <span class="sync" id="sync"></span>${langsHTML()}
      </header>
      <div class="view" id="view"></div>
    </main></div>`;
  $('#burger').addEventListener('click', () => toggleRail());
  $('#burger2').addEventListener('click', () => toggleRail(true));
  $('#scrim').addEventListener('click', () => toggleRail(false));
  $('#out').addEventListener('click', logout);
  bindLangs(document, () => { shell(); route(); });
  warChip(); syncLabel();
}
function toggleRail(v) {
  S.rail = v === undefined ? !S.rail : v;
  if (window.innerWidth >= 900) localStorage.setItem('krgg.rail', S.rail ? '1' : '0');
  const sh = $('.shell'); if (!sh) return;
  sh.classList.toggle('open', S.rail);
  $('#burger').setAttribute('aria-expanded', S.rail);
  $('#burger').setAttribute('aria-label', t(S.rail ? 'menu.close' : 'menu.open'));
  $('#burger').title = t(S.rail ? 'menu.close' : 'menu.open');
  if (S.map) setTimeout(() => S.map && S.map.invalidateSize(), 220);
}
function warChip() { const c = $('#warchip'); if (c) { c.textContent = warLabel(); c.classList.toggle('off', !S.war.active); } }
function syncLabel() {
  const el = $('#sync'); if (!el) return;
  el.className = 'sync ' + S.sync;
  el.textContent = S.sync === 'err' ? t('sync.err') : S.sync === 'busy' && !S.lastSync ? t('sync.busy') : t('sync.ok', { t: ago(S.lastSync + S.offset) });
}
function route() {
  if (!$('.shell')) return;
  const [path, q] = location.hash.replace(/^#\/?/, '').split('?');
  const page = ROUTES[path] || 'home';
  if (page === 'admin' && !isAdmin()) { location.hash = '#/accueil'; return; }
  leaveMap();
  S.page = page; S.query = Object.fromEntries(new URLSearchParams(q || ''));
  $$('.nav a').forEach(a => { a.classList.toggle('on', a.dataset.p === page); a.toggleAttribute('aria-current', a.dataset.p === page); });
  $('#ptitle').textContent = t(TITLE[page]);
  document.title = t(TITLE[page]) + ' · KRGG HOME';
  const v = $('#view'); v.className = 'view v-' + page; v.scrollTop = 0;
  ({ home: pageHome, map: pageMap, stats: pageStats, admin: pageAdmin })[page]();
  if (window.innerWidth < 900 && S.rail) toggleRail(false);
}
const demoBar = () => isMock() ? `<p class="demo">${te('demo')}</p>` : '';

/* ---------- synchronisation ---------- */
let syncing = null;
function sync() {
  if (syncing) return syncing;
  S.sync = 'busy'; syncLabel();
  syncing = call('list').then(d => {
    S.offset = d.now - Date.now(); S.war = d.war; S.structures = d.structures; relink(); S.recent = d.recent; S.points = d.points || []; markIndex();
    S.lastSync = Date.now(); S.sync = 'ok'; onData();
  }).catch(x => {
    if (x.code === 'auth') { session.clear(); gate(t('err.auth')); return; }
    if (x.code === 'blocked') { blocked(); return; }
    if (x.code === 'forbidden') { call('me').then(u => { S.user = u; enter(); }).catch(() => {}); return; }
    S.sync = 'err';
  }).finally(() => { syncing = null; syncLabel(); });
  return syncing;
}
function onData() {
  warChip();
  if (!$('#view') || !$('#view').firstElementChild || $('#view .loading')) return;
  if (S.page === 'home') pageHome();
  else if (S.page === 'map') {
    updateMarkers(); updateReserves(); renderReserveList();
    const sig = S.points.filter(p => p.kind === 'api').map(p => p.apiKey + p.color + p.reserve).sort().join();
    if (sig !== S.marksSig) { S.marksSig = sig; if (S.apiLayer) S.apiLayer.redraw(); }
    if (S.card && S.card.k === 'structure' && !byId(S.card.id)) closeCard(); else refreshCard();
  }
  else if (S.page === 'stats' && S.hist) renderStats();
  else if (S.page === 'admin' && !S.exporting && !(document.activeElement && document.activeElement.closest('#adm'))) renderAdmin();
}
function tick() {
  syncLabel();
  if (S.page === 'home') pageHome();
  else if (S.page === 'map') { updateMarkers(); refreshCard(); apiState(); }
  else $$('[data-left]').forEach(el => { const s = byId(el.dataset.left); if (s) el.textContent = leftText(s); });
}

/* ---------- accueil ---------- */
function feedText(r) {
  const v = { who: r[1] || '?', s: r[3] };
  if (r[4] === 'stock') v.v = nf(r[6]);
  if (r[4] === 'conso') v.v = nf1(r[7]);
  return t('feed.' + r[4], v);
}
function pageHome() {
  const list = S.structures.map(s => ({ s, h: hoursLeft(s), st: statusOf(s) }));
  const counts = Object.fromEntries(STATUSES.map(k => [k, 0]));
  list.forEach(x => counts[x.st]++);
  const next = list.filter(x => x.s.updatedAt && x.h > 0 && x.h !== Infinity).sort((a, b) => a.h - b.h)[0];
  const prio = [...list].sort((a, b) => a.h - b.h).slice(0, 8);
  const name = S.user.pseudo || S.user.email;
  $('#view').innerHTML = `<div class="wrap home">${demoBar()}<div class="col">
    <section class="hero frame ${next ? 's-' + next.st : ''}">
      <div class="hero-top"><span>${te('home.hello', { name })}</span></div>
      ${next ? `<p class="hero-label">${te('home.next')}</p>
        <h2 class="hero-name">${esc(next.s.name)}</h2>
        <p class="hero-meta"><img src="img/types/${esc(next.s.type)}.png" alt="">${te('type.' + next.s.type)}${next.s.region ? te('sep') + esc(next.s.region) : ''}</p>
        <div class="count"><b data-left="${esc(next.s.id)}">${esc(leftText(next.s))}</b><span>${te('home.left')}</span></div>
        ${gauge(next.s, 24, 3)}
        <a class="btn brass" href="#/carte?focus=${encodeURIComponent(next.s.id)}">${te('home.open')}</a>`
      : `<h2 class="hero-name calm">${te(S.structures.length ? 'home.calm' : 'home.none')}</h2>`}
      ${counts.empty ? `<p class="hero-alert s-empty"><span class="mini"></span>${te(counts.empty > 1 ? 'home.emptyHeroN' : 'home.emptyHero1', { n: counts.empty })}</p>` : ''}
    </section>
    <section class="plate"><div class="in"><div class="ph"><h3>${te('home.priority')}</h3><a class="link" href="#/carte">${te('home.all')}</a></div>
      ${prio.length ? `<table class="ledger"><thead><tr><th>${te('col.structure')}</th><th>${te('col.gauge')}</th><th class="r">${te('col.left')}</th></tr></thead><tbody>
      ${prio.map(({ s, st }) => `<tr class="s-${st}" data-go="${esc(s.id)}" tabindex="0"><td><div class="srow"><span class="tic"><img src="img/types/${esc(s.type)}.png" alt=""></span><span><span class="sname">${esc(s.name)}</span><span class="sreg">${esc(s.region)}</span></span></div></td><td>${gauge(s)}</td><td class="r left" data-left="${esc(s.id)}">${esc(leftText(s))}</td></tr>`).join('')}
      </tbody></table>` : `<p class="empty">${te('home.none')}</p>`}
    </div></section></div><div class="col">
    <section class="plate"><div class="in combwrap"><h3>${te('home.status')}</h3>
      <div class="comb">${STATUSES.map((k, i) => `<a class="hx s-${k}" style="--i:${i}" href="#/carte?status=${k}"><b>${counts[k]}</b><span>${te('status.' + k)}</span></a>`).join('')}</div>
    </div></section>
    <section class="plate feed"><div class="in"><h3>${te('home.recent')}</h3>
      ${S.recent.length ? `<ol>${S.recent.slice(0, 10).map(r => `<li><span>${esc(feedText(r))}</span><time datetime="${new Date(r[0]).toISOString()}">${esc(ago(r[0]))}</time></li>`).join('')}</ol>` : `<p class="empty">${te('home.noRecent')}</p>`}
    </div></section></div></div>`;
  $$('tr[data-go]').forEach(tr => {
    const go = () => { location.hash = '#/carte?focus=' + encodeURIComponent(tr.dataset.go); };
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
}

/* ---------- carte ---------- */
const ll = (x, y) => S.map.unproject([x, y], S.meta.maxZoom);
const xy = p => S.map.project(p, S.meta.maxZoom);
const visible = (s, st) => !S.hide.types.includes(s.type) && !S.hide.statuses.includes(st);
// une icône API suivie en MSUP est remplacée par le marqueur de la structure (tant que celui-ci est affiché)
const shownLink = it => { const s = S.links.get(it.key); return !!s && visible(s, statusOf(s)); };
const apiVisible = it => !S.hide.api.includes(W.catOf(it.t)) && !shownLink(it);
const SC = { dark: '#1f7a43', green: '#45e07f', orange: '#f5c518', red: '#f0463a', empty: '#9aa1aa' };
const PRESETS = ['#fd8c26', '#ffd447', '#45e07f', '#3fa7ff', '#c05cff', '#ff4fa3'];
const CAT_ICON = { bases: 'TownBaseTier1', indus: 'Factory', logi: 'StorageFacility', res: 'Salvage', def: 'Fort' };
const rgbaHex = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
function colorField(on, col, label) {
  return `<label class="chk"><input type="checkbox" name="used"${on ? ' checked' : ''}><span>${label}</span></label>
    <div class="colors"${on ? '' : ' hidden'}>${PRESETS.map(c => `<button type="button" class="sw${c === col ? ' on' : ''}" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
      <input type="color" name="color" value="${esc(col)}" aria-label="${te('api.color')}"></div>`;
}
function bindColor(f) {
  f.used.addEventListener('change', () => { $('.colors', f).hidden = !f.used.checked; });
  $$('.sw', f).forEach(b => b.addEventListener('click', () => { f.color.value = b.dataset.c; $$('.sw', f).forEach(x => x.classList.toggle('on', x === b)); }));
  f.color.addEventListener('input', () => $$('.sw', f).forEach(x => x.classList.toggle('on', x.dataset.c === f.color.value)));
}
const rangeOf = s => s.type === 'tunnel' ? (s.range === null || s.range === undefined || s.range === '' ? 100 : Number(s.range)) : 80;
const teamName = tm => t('team.' + (tm || 'NONE'));
function markIndex() { S.marks = new Map(S.points.filter(p => p.kind === 'api').map(p => [p.apiKey, p])); }
const markOf = it => S.marks.get(it.key);
const apiByKey = k => S.api.items.find(it => it.key === k);
function pointName(p) {
  if (p.name) return p.name;
  const it = p.apiKey && apiByKey(p.apiKey);
  return it ? W.nameOf(it.t, lang()) : t('res.unnamed');
}
function upsertPoint(p) { const i = S.points.findIndex(x => x.id === p.id); if (i >= 0) S.points[i] = p; else S.points.push(p); markIndex(); }
const closeBtn = () => `<button class="icon-btn close" id="cclose" aria-label="${te('card.close')}">${I.close}</button>`;

const phone = () => window.innerWidth < 900;
// panneau Filtres : replié par défaut sur téléphone tant que la personne ne l'a pas ouvert elle-même
const toolsMin = () => { const v = localStorage.getItem('krgg.tools'); return v === null ? phone() : v === 'min'; };
function pageMap() {
  if (S.query.status && STATUSES.includes(S.query.status)) S.hide.statuses = STATUSES.filter(k => k !== S.query.status);
  $('#view').innerHTML = `<div class="mapview"><div id="map"></div>
    <div class="tools plate${toolsMin() ? ' min' : ''}" id="tools"><div class="in" id="toolsin"></div></div>
    <div class="hint" id="hint" hidden></div>
    <aside class="card plate" id="card" hidden><div class="in" id="cardin"></div></aside></div>`;
  initMap(); renderTools(); updateMarkers(); updateReserves(); loadApi();
  if (S.query.focus) focus(S.query.focus);
  if (S.query.point) { const p = S.points.find(x => x.id === S.query.point); if (p) focusPoint(p); }
}
function initMap() {
  const m = S.meta;
  const map = S.map = L.map('map', { crs: L.CRS.Simple, minZoom: 2, maxZoom: m.maxZoom + 1, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 120, attributionControl: false, zoomControl: false });
  const b = L.latLngBounds(map.unproject([0, m.height], m.maxZoom), map.unproject([m.width, 0], m.maxZoom));
  const Tiles = L.TileLayer.extend({ getTileUrl(c) { const z = this._getZoomForUrl(), col = S.tiles && S.tiles[z] && S.tiles[z][c.x]; return col && col.includes(c.y) ? L.TileLayer.prototype.getTileUrl.call(this, c) : BLANK; } });
  new Tiles('tiles/{z}/{x}/{y}.webp', { tileSize: m.tileSize, noWrap: true, bounds: b, maxNativeZoom: m.maxZoom, maxZoom: m.maxZoom + 1, errorTileUrl: BLANK, keepBuffer: 3 }).addTo(map);
  map.setMaxBounds(b.pad(.12));
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  const pad = window.innerWidth >= 900 ? { paddingTopLeft: [330, 24], paddingBottomRight: [24, 24] } : {};
  const pts = S.structures.map(s => ll(s.x, s.y));
  if (S.view) map.setView(S.view.c, S.view.z);
  else if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(.3), { ...pad, maxZoom: 5 });
  else map.fitBounds(b, pad);
  L.layerGroup(m.regions.map(r => L.marker(ll(r.cx, r.cy), { icon: L.divIcon({ className: 'rl', html: `<span>${esc(r.name)}</span>`, iconSize: null }), interactive: false, keyboard: false }))).addTo(map);
  S.apiLayer = W.makeLayer(m.maxZoom, { items: () => S.api.items, visible: apiVisible, mark: markOf }).addTo(map);
  S.mlayer = L.layerGroup().addTo(map);
  S.rlayer = L.layerGroup().addTo(map);
  const far = () => { const z = map.getZoom(), el = $('#map'); if (el) { el.classList.toggle('far', z <= 3); el.classList.toggle('labels', z >= 4); el.dataset.z = z; } };
  map.on('zoomend', far); far();
  map.on('click', onMapClick);
  map.on('mousemove', onHover);
  map.on('mouseout', () => hover(null));
}
function leaveMap() {
  if (!S.map) return;
  S.view = { c: S.map.getCenter(), z: S.map.getZoom() };
  S.map.remove(); S.map = null; S.mlayer = null; S.rlayer = null; S.apiLayer = null; S.circle = null; S.tip = null;
  S.markers.clear(); S.rmarkers.clear(); S.ghost = null; S.sel = null; S.card = null; S.mode = null;
}
async function loadApi(force) {
  if (S.api.loading) return S.api.loading;
  if (!force && S.api.at && Date.now() - S.api.at < 5 * 60e3) { apiState(); return; }
  S.api.loading = (async () => {
    apiState(true);
    try {
      if (!S.api.icons) { await W.loadIcons(); S.api.icons = true; }
      S.api.items = await W.loadItems(S.meta);
      S.api.at = Date.now(); S.api.err = false;
    } catch (e) { S.api.err = true; }
    S.api.loading = null;
    if (S.apiLayer) S.apiLayer.redraw();
    apiState(); counts(); renderReserveList();
  })();
  return S.api.loading;
}
function apiState(busy) {
  const el = $('#apistate'); if (!el) return;
  el.classList.toggle('err', !!S.api.err && !busy);
  el.textContent = busy ? t('api.loading') : S.api.err ? t('err.war_api') : S.api.at ? t('api.state', { t: ago(S.api.at + S.offset) }) : '';
}
function pickApi(latlng) {
  if (!S.api.items.length || !S.map) return null;
  const p = xy(latlng), z = S.map.getZoom(), k = Math.pow(2, S.meta.maxZoom - z);
  return W.hitTest(S.api.items, apiVisible, p.x, p.y, (W.iconSize(z) / 2 + 3) * k);
}
let hoverRaf = 0;
function onHover(e) {
  if (hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; hover(S.mode ? null : pickApi(e.latlng)); });
}
function hover(it) {
  const el = $('#map'); if (!el || !S.map) return;
  el.classList.toggle('pick', !!it);
  if (!it) { if (S.tip) { S.tip.remove(); S.tip = null; } return; }
  if (!S.tip) S.tip = L.tooltip({ direction: 'top', offset: [0, -10], className: 'tip api' });
  const m = markOf(it);
  S.tip.setLatLng(ll(it.x, it.y)).setContent(`<b>${esc(W.nameOf(it.t, lang()))}</b><span>${esc(teamName(it.team))}${m && m.color ? ', ' + esc(t('api.used')) : ''}</span>${W.linkType(it.t) ? `<span class="tl">${te('link.hover')}</span>` : ''}`);
  if (!S.map.hasLayer(S.tip)) S.tip.addTo(S.map);
}
function icon(s, st, sel) {
  const c = s.conso ? nf1(s.conso) + '/h' : '';
  return L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 18],
    html: `<div class="mk s-${st}${s.updatedAt ? ' known' : ''}${sel ? ' sel' : ''}"><img src="img/types/${esc(s.type)}.png" alt=""><span class="lab"><b>${esc(s.name)}</b><span><i data-ml>${esc(leftText(s))}</i>${c ? `<em>${esc(c)}</em>` : ''}</span></span></div>` });
}
function updateMarkers() {
  if (!S.map) return;
  const seen = new Set();
  for (const s of S.structures) {
    const st = statusOf(s), sel = s.id === S.sel;
    if (!visible(s, st) && !sel) continue;
    seen.add(s.id);
    const key = [st, s.type, sel, !!s.updatedAt, s.name, s.conso].join('|');
    let mk = S.markers.get(s.id);
    if (!mk) {
      mk = L.marker(ll(s.x, s.y), { icon: icon(s, st, sel), riseOnHover: true, alt: s.name });
      mk.bindTooltip('', { direction: 'top', offset: [0, -16], className: 'tip' });
      mk.on('click', () => { if (!S.mode) openCard(s.id); });
      mk.on('dragend', () => moved(s.id));
      mk._k = key; mk.addTo(S.mlayer); S.markers.set(s.id, mk);
    } else {
      if (mk._k !== key) { mk.setIcon(icon(s, st, sel)); mk._k = key; }
      if (!(S.mode === 'move' && sel)) mk.setLatLng(ll(s.x, s.y));
    }
    mk.setZIndexOffset(sel ? 1000 : st === 'red' ? 400 : st === 'empty' ? 300 : 0);
    mk.setTooltipContent(`<b>${esc(s.name)}</b><span>${esc(leftText(s))}</span>`);
    const el = mk.getElement() && mk.getElement().querySelector('[data-ml]');
    if (el) el.textContent = leftText(s);
  }
  for (const [id, mk] of S.markers) if (!seen.has(id)) { mk.remove(); S.markers.delete(id); }
  const sig = [...S.links.values()].filter(s => visible(s, statusOf(s))).map(s => s.apiKey).sort().join();
  if (sig !== S.linkSig) { S.linkSig = sig; if (S.apiLayer) S.apiLayer.redraw(); }
  if ($('#toolsin')) counts();
}
function rIcon(p, sel) {
  const ring = p.color ? ` style="--rc:${esc(p.color)};--rcf:${rgbaHex(p.color, .3)}"` : '';
  return L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17],
    html: `<div class="rk${sel ? ' sel' : ''}${p.color ? ' ring' : ''}"${ring}><img src="img/msup.png" alt=""><span class="lab"><b>${esc(p.name)}</b></span></div>` });
}
function updateReserves() {
  if (!S.map) return;
  const seen = new Set();
  for (const p of S.points) {
    if (p.kind !== 'reserve') continue;
    seen.add(p.id);
    const sel = !!(S.card && S.card.k === 'reserve' && S.card.id === p.id), key = [p.name, sel, p.x, p.y, p.color].join('|');
    let mk = S.rmarkers.get(p.id);
    if (!mk) {
      mk = L.marker(ll(p.x, p.y), { icon: rIcon(p, sel), riseOnHover: true, alt: p.name, zIndexOffset: 200 });
      mk.on('click', () => { if (!S.mode) openReserveCard(p.id); });
      mk.on('dragend', () => movedReserve(p.id));
      mk._k = key; mk.addTo(S.rlayer); S.rmarkers.set(p.id, mk);
    } else if (mk._k !== key) {
      mk.setIcon(rIcon(p, sel)); mk._k = key;
      if (S.mode !== 'moveReserve') mk.setLatLng(ll(p.x, p.y));
    }
  }
  for (const [id, mk] of S.rmarkers) if (!seen.has(id)) { mk.remove(); S.rmarkers.delete(id); }
}
function renderTools() {
  const box = $('#toolsin'); if (!box) return;
  const shut = load('krgg.tsec', []);
  const sec = (k, title, body) => `<details class="tsec" data-sec="${k}"${shut.includes(k) ? '' : ' open'}><summary>${I.chev}<span>${title}</span></summary>${body}</details>`;
  box.innerHTML = `<div class="tools-h"><h3 id="tfold" role="button" tabindex="0" aria-expanded="${!$('#tools').classList.contains('min')}">${I.chev}${te('map.filters')}</h3><button class="link" id="freset">${te('map.reset')}</button></div>
    <div class="tbody">
    ${isAdmin() ? `<div class="tadd"><button class="btn brass" id="addbtn" title="${te('map.add')}" aria-label="${te('map.add')}">${I.plus}${te('map.addShort')}</button><button class="btn ghost" id="addres" title="${te('res.add')}" aria-label="${te('res.add')}"><img src="img/msup.png" alt="">${te('res.addShort')}</button></div>` : ''}
    ${sec('st', te('map.statuses'), `<div class="chips">${STATUSES.map(k => `<button class="chip s-${k}" data-st="${k}"><span class="mini"></span><span>${te('status.' + k)}</span><b></b></button>`).join('')}</div>`)}
    ${sec('ty', te('map.types'), `<div class="chips">${TYPES.map(k => `<button class="chip" data-ty="${k}"><img src="img/types/${k}.png" alt=""><span>${te('type.' + k)}</span><b></b></button>`).join('')}</div>`)}
    ${sec('api', te('map.api'), `<div class="chips">${W.CATS.map(k => `<button class="chip" data-api="${k}"><img src="img/api/${CAT_ICON[k]}.png" alt=""><span>${te('cat.' + k)}</span><b></b></button>`).join('')}</div>
      <p class="apistate" id="apistate" role="status"></p>`)}
    ${sec('res', te('res.list'), `<div class="rlist" id="rlist"></div>`)}</div>`;
  $$('.tsec', box).forEach(d => d.addEventListener('toggle', () => localStorage.setItem('krgg.tsec', JSON.stringify($$('.tsec', box).filter(x => !x.open).map(x => x.dataset.sec)))));
  const fold = () => { const tl = $('#tools'); tl.classList.toggle('min'); localStorage.setItem('krgg.tools', tl.classList.contains('min') ? 'min' : ''); $('#tfold').setAttribute('aria-expanded', !tl.classList.contains('min')); };
  $('#tfold').addEventListener('click', fold);
  $('#tfold').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fold(); } });
  $('#freset').addEventListener('click', () => { S.hide = { types: [], statuses: [], api: [] }; saveHide(); });
  $$('[data-st]', box).forEach(b => b.addEventListener('click', () => toggleHide('statuses', b.dataset.st)));
  $$('[data-ty]', box).forEach(b => b.addEventListener('click', () => toggleHide('types', b.dataset.ty)));
  $$('[data-api]', box).forEach(b => b.addEventListener('click', () => toggleHide('api', b.dataset.api)));
  if ($('#addbtn')) $('#addbtn').addEventListener('click', () => startMode('add', t('map.addHint')));
  if ($('#addres')) $('#addres').addEventListener('click', () => startMode('addReserve', t('res.addHint')));
  counts(); apiState(); renderReserveList();
}
function renderReserveList() {
  const box = $('#rlist'); if (!box) return;
  const list = S.points.filter(p => p.reserve).sort((a, b) => pointName(a).localeCompare(pointName(b)));
  const ico = p => { if (p.kind !== 'api') return 'img/msup.png'; const it = apiByKey(p.apiKey); return it ? W.iconFile(it.t) : 'img/supplies.png'; };
  box.innerHTML = list.length ? list.map(p => `<button class="ritem" data-pid="${esc(p.id)}"><img src="${ico(p)}" alt=""><span><b>${esc(pointName(p))}</b><small>${esc(p.region)}</small></span></button>`).join('')
    : `<p class="empty">${te('res.none')}</p>`;
  $$('[data-pid]', box).forEach(b => b.addEventListener('click', () => { const p = S.points.find(x => x.id === b.dataset.pid); if (p) focusPoint(p); }));
}
function toggleHide(kind, k) { const a = S.hide[kind]; S.hide[kind] = a.includes(k) ? a.filter(x => x !== k) : [...a, k]; saveHide(); }
function saveHide() { localStorage.setItem('krgg.hide', JSON.stringify(S.hide)); updateMarkers(); if (S.apiLayer) S.apiLayer.redraw(); counts(); }
function counts() {
  const c = {};
  S.structures.forEach(s => { const st = statusOf(s); c[st] = (c[st] || 0) + 1; c[s.type] = (c[s.type] || 0) + 1; });
  S.api.items.forEach(it => { const k = 'api_' + W.catOf(it.t); c[k] = (c[k] || 0) + 1; });
  const set = (sel, kind, pre) => $$(sel).forEach(b => { const k = b.dataset[kind], off = S.hide[pre].includes(k); b.classList.toggle('off', off); b.setAttribute('aria-pressed', !off); $('b', b).textContent = c[(pre === 'api' ? 'api_' : '') + k] || 0; });
  set('[data-st]', 'st', 'statuses'); set('[data-ty]', 'ty', 'types'); set('[data-api]', 'api', 'api');
}
function focus(id) {
  const s = byId(id); if (!s || !S.map) return;
  S.map.setView(ll(s.x, s.y), Math.max(S.map.getZoom(), 5));
  openCard(id);
}
function focusPoint(p) {
  if (!S.map) return;
  S.map.setView(ll(p.x, p.y), Math.max(S.map.getZoom(), 5));
  if (p.kind === 'reserve') openReserveCard(p.id); else openApiCard(p.apiKey);
}
function onMapClick(e) {
  if (S.mode === 'add' || S.mode === 'addReserve') {
    const p = xy(e.latlng), region = regionAt(p.x, p.y);
    if (!region) { toast(t('map.outside'), 'err'); return; }
    if (S.mode === 'add') openCreate(Math.round(p.x), Math.round(p.y), region);
    else openCreateReserve(Math.round(p.x), Math.round(p.y), region);
    return;
  }
  if (S.mode) return;
  const it = pickApi(e.latlng);
  if (it) { openApiCard(it.key); return; }
  if (S.card) closeCard();
}
function hint(text) {
  const h = $('#hint'); if (!h) return;
  if (!text) { h.hidden = true; return; }
  h.innerHTML = `<span>${esc(text)}</span><button class="btn" id="hcancel">${te('map.cancel')}</button>`;
  h.hidden = false;
  $('#hcancel').addEventListener('click', cancelMode);
}
function startMode(mode, text) { closeCard(); S.mode = mode; $('#map').classList.add('adding'); hint(text); }
function cancelMode() {
  if (S.mode === 'move' && S.sel) { const mk = S.markers.get(S.sel), s = byId(S.sel); if (mk) { mk.dragging.disable(); if (s) mk.setLatLng(ll(s.x, s.y)); } }
  if (S.mode === 'moveReserve' && S.card) { const mk = S.rmarkers.get(S.card.id), p = S.points.find(x => x.id === S.card.id); if (mk) { mk.dragging.disable(); if (p) mk.setLatLng(ll(p.x, p.y)); } }
  if (S.ghost) { S.ghost.remove(); S.ghost = null; }
  const wasCreate = S.mode === 'create' || S.mode === 'createReserve';
  S.mode = null; hint(); if ($('#map')) $('#map').classList.remove('adding');
  if (wasCreate) closeCard();
}
function ghost(x, y) {
  if (S.ghost) S.ghost.remove();
  S.ghost = L.marker(ll(x, y), { icon: L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 18], html: '<div class="mk ghost"></div>' }), interactive: false }).addTo(S.map);
}

/* ---------- fiches ---------- */
function setCard(c) {
  S.card = c; S.sel = c && c.k === 'structure' ? c.id : null;
  clearRange();
  const card = $('#card');
  if (card) card.hidden = !c;
  // téléphone : la fiche prend le bas de l'écran, on replie les filtres (sans mémoriser ce choix)
  if (c && phone()) { const tl = $('#tools'); if (tl && !tl.classList.contains('min')) { tl.classList.add('min'); const f = $('#tfold'); if (f) f.setAttribute('aria-expanded', 'false'); } }
  updateMarkers(); updateReserves();
}
// téléphone : garde le point choisi visible au-dessus de la fiche
function keepVisible(p) {
  const card = $('#card');
  if (!phone() || !S.map || !card || card.hidden) return;
  const top = S.map.getSize().y - card.offsetHeight - 8, y = S.map.latLngToContainerPoint(p).y;
  if (y > top - 40 || y < 40) S.map.panBy([0, y - top / 2], { animate: true });
}
function closeCard() {
  if (S.mode === 'move' || S.mode === 'moveReserve') cancelMode();
  setCard(null);
}
function showRange(s, m = rangeOf(s)) {
  clearRange();
  if (!S.map || !(m > 0)) return;
  const col = SC[statusOf(s)];
  S.circle = L.circle(ll(s.x, s.y), { radius: m * W.PX_PER_M / Math.pow(2, S.meta.maxZoom), color: col, weight: 2, dashArray: '7 5', fillColor: col, fillOpacity: .1, interactive: false }).addTo(S.map);
}
function clearRange() { if (S.circle) { S.circle.remove(); S.circle = null; } }
function openCard(id) {
  const s = byId(id); if (!s) return;
  if (S.mode === 'create' || S.mode === 'createReserve') cancelMode();
  setCard({ k: 'structure', id });
  showRange(s);
  if (S.map && window.innerWidth >= 900) S.map.panInside(ll(s.x, s.y), { paddingTopLeft: [340, 60], paddingBottomRight: [490, 60] });
  $('#cardin').innerHTML = cardHTML(s);
  keepVisible(ll(s.x, s.y));
  $('#cclose').addEventListener('click', closeCard);
  $('#cform').addEventListener('submit', e => saveCard(e, id));
  if (isAdmin()) {
    $('#cedit').addEventListener('click', () => editCard(id));
    if ($('#cmove')) $('#cmove').addEventListener('click', () => startMove(id));
    $('#cdel').addEventListener('click', () => removeStructure(id));
  }
}
function cardHTML(s) {
  const st = statusOf(s), it = s.apiKey ? apiByKey(s.apiKey) : null;
  return `<div class="card-h">${closeBtn()}
    <div class="ctype"><span class="tic big s-${st}" data-sc="${esc(s.id)}"><img src="img/types/${esc(s.type)}.png" alt=""></span><span>${te('type.' + s.type)}</span></div>
    <h2 class="cname">${esc(s.name)}</h2><p class="creg">${esc(s.region)}</p>${it ? `<p class="cmeta">${esc((W.nameOf(it.t, lang()) === t('type.' + s.type) ? '' : W.nameOf(it.t, lang()) + t('sep')) + teamName(it.team))}</p>` : ''}
    <p class="crange">${te('card.range', { m: rangeOf(s) })}</p>${s.note ? `<p class="cnote">${esc(s.note)}</p>` : ''}</div>
    <div class="cblock s-${st}" data-sc="${esc(s.id)}"><p class="lbl">${te('card.left')}</p>
      <p class="cleft" data-left="${esc(s.id)}">${esc(leftText(s))}</p>${gauge(s, 24, 3)}
      <p class="cwhen" data-when="${esc(s.id)}">${esc(whenText(s))}</p></div>
    <form class="cform" id="cform" novalidate autocomplete="off">
      <div class="csec"><p class="lbl">${te('card.stock')}</p>
        ${s.updatedAt ? `<p class="cval">${te('card.last', { v: nf(s.msup) })}</p><p class="cmeta">${te('card.lastBy', { t: ago(s.updatedAt), who: s.updatedBy || '?' })}</p>
        <p class="cval est" data-est="${esc(s.id)}">${te('card.est', { v: nf(est(s)) })}</p>` : `<p class="cmeta">${te('card.never')}</p>`}
        <label class="field"><span>${te('card.newStock')}</span><input name="msup" inputmode="numeric" placeholder="${s.updatedAt ? esc(nf(est(s))) : '0'}"></label></div>
      <div class="csec"><p class="lbl">${te('card.conso')}</p><p class="cval">${te('card.current', { v: s.conso ? nf1(s.conso) : '-' })}</p>
        <label class="field"><span>${te('card.newConso')}</span><input name="conso" inputmode="decimal" placeholder="${s.conso ? esc(nf1(s.conso)) : '0'}"></label></div>
      <p class="ferr" id="ferr" role="alert"></p>
      <button class="btn brass full" type="submit">${te('card.save')}</button>
    </form>
    ${isAdmin() ? `<div class="cadmin"><button class="btn ghost" id="cedit">${te('card.edit')}</button>${s.apiKey ? '' : `<button class="btn ghost" id="cmove">${te('card.move')}</button>`}<button class="btn danger" id="cdel">${te(s.apiKey ? 'link.stop' : 'card.delete')}</button></div>` : ''}`;
}
function refreshCard() {
  if (!S.card || S.card.k !== 'structure' || !$('#card') || $('#card').hidden || !$('#cform')) return;
  const s = byId(S.card.id); if (!s) return;
  const st = statusOf(s);
  $$('#cardin [data-sc]').forEach(el => { STATUSES.forEach(k => el.classList.remove('s-' + k)); el.classList.add('s-' + st); });
  const l = $('#cardin [data-left]'); if (l) l.textContent = leftText(s);
  const w = $('#cardin [data-when]'); if (w) w.textContent = whenText(s);
  const e = $('#cardin [data-est]'); if (e) e.textContent = t('card.est', { v: nf(est(s)) });
  const g = $('#cardin [data-g]'); if (g) g.outerHTML = gauge(s, 24, 3);
  if (S.circle) S.circle.setStyle({ color: SC[st], fillColor: SC[st] });
}
const clean = v => v.replace(/[\s  ']/g, '').replace(',', '.');
async function saveCard(e, id) {
  e.preventDefault();
  const f = e.target, m = clean(f.msup.value), c = clean(f.conso.value), err = $('#ferr');
  err.textContent = '';
  if (!m && !c) { err.textContent = t('card.noChange'); return; }
  if ((m && !(Number(m) >= 0)) || (c && !(Number(c) >= 0))) { err.textContent = t('err.invalid_number'); return; }
  const b = $('button[type=submit]', f); b.disabled = true;
  try {
    const s = await call('update', { id, msup: m || undefined, conso: c || undefined });
    upsert(s); toast(t('card.saved')); openCard(id); sync();
  } catch (x) { err.textContent = errText(x); b.disabled = false; }
}
function typePicker(cur) {
  const list = MAKE.includes(cur) ? MAKE : [...MAKE, cur];
  return `<div class="types" role="radiogroup">${list.map(k => `<button type="button" class="tpick${k === cur ? ' on' : ''}" data-t="${k}" role="radio" aria-checked="${k === cur}"><img src="img/types/${k}.png" alt="">${te('type.' + k)}</button>`).join('')}</div>`;
}
const rangeField = (v, show) => `<label class="field rangef"${show ? '' : ' hidden'}><span>${te('f.range')} : <b class="rv">${v} m</b></span><input type="range" name="range" min="0" max="100" step="1" value="${v}"></label>`;
function bindPicker(form, onRange) {
  const rf = $('.rangef', form);
  $$('.tpick', form).forEach(b => b.addEventListener('click', () => {
    $$('.tpick', form).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    form.dataset.type = b.dataset.t;
    if (rf) rf.hidden = b.dataset.t !== 'tunnel';
    if (onRange) onRange(b.dataset.t === 'tunnel' ? +form.range.value : 80);
  }));
  if (rf) form.range.addEventListener('input', () => { $('.rv', form).textContent = form.range.value + ' m'; if (onRange) onRange(+form.range.value); });
}
function editCard(id) {
  const s = byId(id); if (!s) return;
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}<h2 class="cname">${te('card.edit')}</h2><p class="creg">${esc(s.region)}</p></div>
    <form class="cform" id="eform" data-type="${esc(s.type)}" novalidate autocomplete="off">
      ${s.apiKey ? '' : `<div class="field"><span>${te('f.type')}</span>${typePicker(s.type)}</div>
      ${rangeField(rangeOf(s), s.type === 'tunnel')}`}
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(s.name)}" maxlength="60" required></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(s.note)}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      <button class="btn brass full" type="submit">${te('card.editSave')}</button>
    </form>`;
  const f = $('#eform');
  bindPicker(f, m => showRange(s, m));
  $('#cclose').addEventListener('click', () => openCard(id));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      upsert(await call('edit', { id, name: f.name.value, note: f.note.value, type: s.apiKey ? undefined : f.dataset.type, range: !s.apiKey && f.dataset.type === 'tunnel' ? f.range.value : undefined }));
      toast(t('admin.saved')); openCard(id);
    } catch (x) { $('#ferr').textContent = errText(x); b.disabled = false; }
  });
  f.name.focus();
}
function startMove(id) {
  const mk = S.markers.get(id); if (!mk) return;
  S.mode = 'move'; mk.dragging.enable(); hint(t('map.moveHint')); clearRange();
}
async function moved(id) {
  if (S.mode !== 'move') return;
  const mk = S.markers.get(id), p = xy(mk.getLatLng()), region = regionAt(p.x, p.y);
  if (!region) { toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); S.mode = null; hint();
  try { upsert(await call('move', { id, x: Math.round(p.x), y: Math.round(p.y), region })); toast(t('card.moved')); openCard(id); }
  catch (x) { toast(errText(x), 'err'); const s = byId(id); if (s) mk.setLatLng(ll(s.x, s.y)); }
}
async function removeStructure(id) {
  const s = byId(id); if (!s) return;
  const lk = !!s.apiKey;
  if (!await ask({ title: t(lk ? 'link.stopQ' : 'card.deleteQ', { s: s.name }), text: t(lk ? 'link.stopT' : 'card.deleteT'), ok: t(lk ? 'link.stop' : 'card.delete'), danger: true })) return;
  try { await call('delete', { id }); dropStructure(id); closeCard(); toast(t(s.apiKey ? 'link.stopped' : 'card.deleted')); }
  catch (x) { toast(errText(x), 'err'); }
}
function openCreate(x, y, region) {
  setCard({ k: 'create' }); S.mode = 'create'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  const probe = { x, y, type: 'tunnel', updatedAt: 0, msup: 0, conso: 0 };
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}<h2 class="cname">${te('create.title')}</h2><p class="creg">${esc(region)}</p></div>
    <form class="cform" id="nform" data-type="tunnel" novalidate autocomplete="off">
      <div class="field"><span>${te('f.type')}</span>${typePicker('tunnel')}</div>
      ${rangeField(100, true)}
      <label class="field"><span>${te('f.name')}</span><input name="name" maxlength="60" required placeholder="${te('f.namePh')}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500"></textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      <button class="btn brass full" type="submit">${te('create.save')}</button>
    </form>`;
  const f = $('#nform');
  showRange(probe, 100);
  bindPicker(f, m => showRange(probe, m));
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const s = await call('create', { type: f.dataset.type, name: f.name.value, note: f.note.value, region, x, y, range: f.dataset.type === 'tunnel' ? f.range.value : undefined });
      upsert(s); if (S.ghost) { S.ghost.remove(); S.ghost = null; } S.mode = null; toast(t('create.done')); openCard(s.id);
    } catch (x) { $('#ferr').textContent = errText(x); b.disabled = false; }
  });
  f.name.focus();
}

/* ---------- réserves MSUP et marquages de la carte de guerre ---------- */
function openReserveCard(id) {
  const p = S.points.find(x => x.id === id); if (!p) return;
  setCard({ k: 'reserve', id });
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}
    <div class="ctype"><span class="tic big msup"><img src="img/msup.png" alt=""></span><span>${te('res.title')}</span></div>
    <h2 class="cname">${esc(p.name)}</h2><p class="creg">${esc(p.region)}</p>${p.note ? `<p class="cnote">${esc(p.note)}</p>` : ''}
    ${p.color ? `<p class="cmeta"><span class="swatch" style="background:${esc(p.color)}"></span>${te('res.ringOn')}</p>` : ''}
    <p class="cmeta">${te('res.by', { who: p.createdBy || '?', d: p.createdAt ? fday(p.createdAt) : '?' })}</p></div>
    ${isAdmin() ? `<div class="cadmin top"><button class="btn ghost" id="redit">${te('card.edit')}</button><button class="btn ghost" id="rmove">${te('card.move')}</button><button class="btn danger" id="rdel">${te('card.delete')}</button></div>` : ''}`;
  keepVisible(ll(p.x, p.y));
  $('#cclose').addEventListener('click', closeCard);
  if (!isAdmin()) return;
  $('#redit').addEventListener('click', () => editReserve(id));
  $('#rmove').addEventListener('click', () => { const mk = S.rmarkers.get(id); if (!mk) return; S.mode = 'moveReserve'; mk.dragging.enable(); hint(t('map.moveHint')); });
  $('#rdel').addEventListener('click', async () => {
    if (!await ask({ title: t('res.deleteQ', { s: p.name }), ok: t('card.delete'), danger: true })) return;
    try { await call('pointDelete', { id }); S.points = S.points.filter(x => x.id !== id); markIndex(); closeCard(); renderReserveList(); toast(t('res.deleted')); }
    catch (x) { toast(errText(x), 'err'); }
  });
}
function editReserve(id) {
  const p = S.points.find(x => x.id === id); if (!p) return;
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}<h2 class="cname">${te('card.edit')}</h2><p class="creg">${esc(p.region)}</p></div>
    <form class="cform" id="rform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(p.name)}" maxlength="60" required></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(p.note)}</textarea></label>
      ${colorField(!!p.color, p.color || PRESETS[0], te('res.ring'))}
      <p class="ferr" id="ferr" role="alert"></p><button class="btn brass full" type="submit">${te('card.editSave')}</button></form>`;
  const f = $('#rform');
  bindColor(f);
  $('#cclose').addEventListener('click', () => openReserveCard(id));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    try { upsertPoint(await call('pointEdit', { id, name: f.name.value, note: f.note.value, color: f.used.checked ? f.color.value : '' })); toast(t('admin.saved')); updateReserves(); renderReserveList(); openReserveCard(id); }
    catch (x) { $('#ferr').textContent = errText(x); }
  });
  f.name.focus();
}
async function movedReserve(id) {
  if (S.mode !== 'moveReserve') return;
  const mk = S.rmarkers.get(id), p = xy(mk.getLatLng()), region = regionAt(p.x, p.y);
  if (!region) { toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); S.mode = null; hint();
  try { upsertPoint(await call('pointEdit', { id, x: Math.round(p.x), y: Math.round(p.y), region })); toast(t('card.moved')); updateReserves(); renderReserveList(); openReserveCard(id); }
  catch (x) { toast(errText(x), 'err'); const q = S.points.find(z => z.id === id); if (q) mk.setLatLng(ll(q.x, q.y)); }
}
function openCreateReserve(x, y, region) {
  setCard({ k: 'create' }); S.mode = 'createReserve'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}<h2 class="cname">${te('res.new')}</h2><p class="creg">${esc(region)}</p></div>
    <form class="cform" id="nrform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" maxlength="60" required placeholder="${te('res.namePh')}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500"></textarea></label>
      ${colorField(false, PRESETS[0], te('res.ring'))}
      <p class="ferr" id="ferr" role="alert"></p><button class="btn brass full" type="submit">${te('res.add')}</button></form>`;
  const f = $('#nrform');
  bindColor(f);
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const p = await call('pointCreate', { kind: 'reserve', name: f.name.value, note: f.note.value, color: f.used.checked ? f.color.value : '', region, x, y });
      upsertPoint(p); if (S.ghost) { S.ghost.remove(); S.ghost = null; } S.mode = null;
      toast(t('res.created')); updateReserves(); renderReserveList(); openReserveCard(p.id);
    } catch (x) { $('#ferr').textContent = errText(x); b.disabled = false; }
  });
  f.name.focus();
}
function openApiCard(key) {
  const ln = S.links.get(key);
  if (ln) { openCard(ln.id); return; }
  const it = apiByKey(key), m = S.marks.get(key);
  if (!it && !m) return;
  setCard({ k: 'api', id: key });
  const lt = it && W.linkType(it.t);
  if (lt) W.placeName(it);
  const name = it ? W.nameOf(it.t, lang()) : pointName(m), region = it ? it.region : m.region;
  const flags = it ? [it.f & 1 ? t('api.victory') : '', it.f & 0x10 ? t('api.scorched') : ''].filter(Boolean) : [];
  const col = m && m.color ? m.color : PRESETS[0];
  $('#cardin').innerHTML = `<div class="card-h">${closeBtn()}
    <div class="ctype">${it ? `<span class="tic big team-${esc(it.team)}"><img src="${W.iconFile(it.t)}" alt=""></span>` : ''}<span>${esc(it ? teamName(it.team) : t('api.mark'))}</span></div>
    <h2 class="cname">${esc(name)}</h2><p class="creg">${esc(region)}</p>
    ${flags.length ? `<div class="flags">${flags.map(f => `<span class="flag">${esc(f)}</span>`).join('')}</div>` : ''}</div>
    ${m ? `<div class="cblock"><p class="lbl">${te('api.mark')}</p>
      ${m.color ? `<p class="cval"><span class="swatch" style="background:${esc(m.color)}"></span>${te('api.useLbl')}</p>` : ''}
      ${m.reserve ? `<p class="cval"><img class="inl" src="img/supplies.png" alt="">${te('res.title')}${m.name ? ' : ' + esc(m.name) : ''}</p>` : ''}
      ${m.note ? `<p class="cnote">${esc(m.note)}</p>` : ''}
      <p class="cmeta">${te('api.by', { who: m.createdBy || '?', d: m.createdAt ? fday(m.createdAt) : '?' })}</p></div>` : ''}
    ${lt ? `<form class="cform" id="lform" novalidate autocomplete="off">
      <div class="csec"><p class="lbl">${te('link.title')}</p><p class="cmeta">${te('link.none')}</p>
        <label class="field"><span>${te('card.newStock')}</span><input name="msup" inputmode="numeric" placeholder="0"></label>
        <label class="field"><span>${te('card.newConso')}</span><input name="conso" inputmode="decimal" placeholder="0"></label>
        <p class="cmeta">${te('link.help')}</p></div>
      <p class="ferr" id="lerr" role="alert"></p>
      <button class="btn brass full" type="submit">${te('link.save')}</button>
    </form>` : ''}
    ${isAdmin() ? `<form class="cform${lt ? ' sep' : ''}" id="aform" novalidate autocomplete="off">${lt ? `<p class="lbl">${te('api.mark')}</p>` : ''}
      ${colorField(!!(m && m.color), col, te('api.useLbl'))}
      <label class="chk"><input type="checkbox" name="reserve"${m && m.reserve ? ' checked' : ''}><span>${te('api.resLbl')}</span></label>
      <label class="field resname"${m && m.reserve ? '' : ' hidden'}><span>${te('api.listName')}</span><input name="name" maxlength="60" value="${esc(m ? m.name : '')}" placeholder="${esc(name + ', ' + region)}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(m ? m.note : '')}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      <button class="btn brass full" type="submit">${te('card.save')}</button>
      ${m ? `<button class="btn danger full" type="button" id="aunmark">${te('api.remove')}</button>` : ''}
    </form>` : ''}`;
  if (it) keepVisible(ll(it.x, it.y));
  $('#cclose').addEventListener('click', closeCard);
  if (lt) bindLink(it, lt);
  if (!isAdmin()) return;
  const f = $('#aform');
  bindColor(f);
  f.reserve.addEventListener('change', () => { $('.resname', f).hidden = !f.reserve.checked; });
  const done = msg => { markIndex(); if (S.apiLayer) S.apiLayer.redraw(); renderReserveList(); toast(msg); openApiCard(key); };
  if ($('#aunmark')) $('#aunmark').addEventListener('click', async () => {
    try { await call('pointDelete', { id: m.id }); S.points = S.points.filter(x => x.id !== m.id); done(t('api.removed')); }
    catch (x) { $('#ferr').textContent = errText(x); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const used = f.used.checked, reserve = f.reserve.checked;
    if (!used && !reserve) { $('#ferr').textContent = t('api.none'); return; }
    const data = { color: used ? f.color.value : '', reserve, name: reserve ? f.name.value.trim() : '', note: f.note.value };
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const p = m ? await call('pointEdit', { id: m.id, ...data })
        : await call('pointCreate', { kind: 'api', apiKey: key, region, x: Math.round(it.x), y: Math.round(it.y), ...data });
      upsertPoint(p); done(t('api.saved'));
    } catch (x) { $('#ferr').textContent = errText(x); b.disabled = false; }
  });
}

// première saisie sur un bâtiment de l'API : crée la structure liée, qui compte alors dans les stats
function bindLink(it, type) {
  const f = $('#lform'), err = $('#lerr');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const m = clean(f.msup.value), c = clean(f.conso.value);
    err.textContent = '';
    if (!m || !c) { err.textContent = t('link.need'); return; }
    if (!(Number(m) >= 0) || !(Number(c) >= 0)) { err.textContent = t('err.invalid_number'); return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const name = (await W.placeName(it)) || it.region;
      const s = await call('link', { apiKey: it.key, type, name, region: it.region, x: Math.round(it.x), y: Math.round(it.y), msup: m, conso: c });
      upsert(s); toast(t('link.done')); openCard(s.id); sync();
    } catch (x) { err.textContent = errText(x); b.disabled = false; }
  });
}

/* ---------- statistiques ---------- */
async function pageStats() {
  $('#view').innerHTML = `<div class="wrap stats" id="stats">${S.hist ? '' : '<p class="loading">…</p>'}</div>`;
  if (S.hist) renderStats();
  try { S.hist = (await call('history')).rows; if (S.page === 'stats') renderStats(); }
  catch (x) { toast(errText(x), 'err'); }
}
function renderStats() {
  const box = $('#stats'); if (!box) return;
  const rows = S.hist || [];
  const entries = rows.filter(r => r[4] === 'stock' || r[4] === 'conso');
  const people = new Set(entries.map(r => r[1]));
  const live = S.structures.filter(s => { const h = hoursLeft(s); return h > 0 && h !== Infinity; });
  const stock = S.structures.reduce((a, s) => a + est(s), 0);
  const burn = live.reduce((a, s) => a + s.conso, 0);
  const top = supplied(rows).slice(0, 8);
  const reg = Object.entries(live.reduce((a, s) => { a[s.region || '?'] = (a[s.region || '?'] || 0) + s.conso; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const day0 = new Date(now()); day0.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, i) => { const a = day0.getTime() - (13 - i) * 864e5; return { a, n: entries.filter(r => r[0] >= a && r[0] < a + 864e5).length }; });
  const dmax = Math.max(1, ...days.map(d => d.n));
  const bars = (list, unit, sub) => { const mx = Math.max(1, ...list.map(x => x[1])); return `<div class="bars">${list.map(([k, v, n]) => `<div class="bar"><span class="bl" title="${esc(k)}">${esc(k)}${sub ? `<small>${esc(sub(n))}</small>` : ''}</span><span class="bt"><i style="width:${(v / mx * 100).toFixed(1)}%"></i></span><b>${unit(v)}</b></div>`).join('')}</div>`; };
  const dfmt = new Intl.DateTimeFormat(locale(), { day: 'numeric' });
  box.innerHTML = `${demoBar()}<p class="scope">${te('stats.scope', { w: warLabel() })}</p>
    <section class="plate kpi"><div class="in"><b>${nf(stock)}</b><span>${te('stats.stock')}</span></div></section>
    <section class="plate kpi"><div class="in"><b>${nf1(burn)}</b><span>${te('stats.burn')} (MSUP/h)</span></div></section>
    <section class="plate kpi"><div class="in"><b>${nf(entries.length)}</b><span>${te('stats.entries')}</span></div></section>
    <section class="plate kpi"><div class="in"><b>${nf(people.size)}</b><span>${te('stats.people')}</span></div></section>
    <section class="plate half"><div class="in"><h3>${te('stats.top')}</h3><p class="note">${te('stats.topNote')}</p>
      ${top.length ? bars(top, v => nf(v), n => t(n > 1 ? 'stats.runN' : 'stats.run1', { n })) : `<p class="empty">${te('stats.empty')}</p>`}</div></section>
    <section class="plate half"><div class="in"><h3>${te('stats.region')}</h3>
      ${reg.length ? bars(reg, v => nf1(v) + '/h') : `<p class="empty">${te('stats.empty')}</p>`}</div></section>
    <section class="plate half"><div class="in"><h3>${te('stats.activity')}</h3>
      <div class="cols">${days.map(d => `<div><b>${d.n || ''}</b><i class="${d.n ? '' : 'zero'}" style="height:${Math.max(2, d.n / dmax * 120)}px"></i><small>${dfmt.format(d.a)}</small></div>`).join('')}</div></div></section>
    <section class="plate half"><div class="in"><h3>${te('stats.types')}</h3>
      <div class="typegrid">${TYPES.map(k => `<div><img src="img/types/${k}.png" alt=""><span><b>${S.structures.filter(s => s.type === k).length}</b><span>${te('type.' + k)}</span></span></div>`).join('')}</div></div></section>`;
}

/* MSUP ajoutés par personne = stock indiqué − stock estimé juste avant la saisie.
   Le premier relevé d'une structure ne compte pas (on ne sait pas ce qu'il y avait avant).
   Plusieurs relevés de suite d'une même personne sur une même structure, à moins de 30 min d'écart,
   forment un seul ravitaillement : une faute de frappe corrigée ne gonfle pas le total. */
function supplied(rows) {
  const by = {}, out = {};
  rows.filter(r => r[4] === 'stock').sort((a, b) => a[0] - b[0]).forEach(r => (by[r[2]] = by[r[2]] || []).push(r));
  Object.values(by).forEach(list => {
    for (let i = 0; i < list.length; i++) {
      const first = list[i];
      let last = first;
      while (i + 1 < list.length && list[i + 1][1] === first[1] && list[i + 1][0] - last[0] < 30 * 6e4) last = list[++i];
      if (first[5] === null || first[5] === undefined) continue;
      const d = last[6] - first[5];
      if (d > Math.max(5, first[5] * 0.02)) { const o = out[first[1]] = out[first[1]] || [first[1], 0, 0]; o[1] += d; o[2]++; }
    }
  });
  return Object.values(out).map(o => [o[0], Math.round(o[1]), o[2]]).sort((a, b) => b[1] - a[1]);
}

/* ---------- admin ---------- */
async function pageAdmin() {
  $('#view').innerHTML = '<div class="wrap admin" id="adm"></div>';
  renderAdmin();
  if (!S.war.active) W.warNumber().then(n => { S.apiWar = n; const i = $('#warform input[name=n]'); if (i && !i.dataset.touched) i.value = n; }).catch(() => {});
  try { S.users = await call('users'); if (S.page === 'admin') renderAdmin(); }
  catch (x) { toast(errText(x), 'err'); }
}
function renderAdmin() {
  const box = $('#adm'); if (!box) return;
  const users = S.users || [], order = { admin: 0, member: 1, blocked: 2 };
  const pend = users.filter(u => u.role === 'pending');
  const others = users.filter(u => u.role !== 'pending').sort((a, b) => b.owner - a.owner || order[a.role] - order[b.role] || (a.pseudo || '').localeCompare(b.pseudo || ''));
  const list = [...S.structures].sort((a, b) => hoursLeft(a) - hoursLeft(b));
  box.innerHTML = `${demoBar()}
    <section class="plate"><div class="in"><h3>${te('admin.war')}</h3>
      ${S.war.active ? `<p>${te('admin.warOn', { n: S.war.n, d: S.war.start ? fday(S.war.start) : '?' })}</p><button class="btn danger" id="warend">${te('admin.warEnd')}</button>`
      : `<p>${te('admin.warOff')}</p><form class="inline" id="warform"><label class="field"><span>${te('admin.warNum')}</span><input name="n" inputmode="numeric" required value="${S.apiWar || (S.war.n ? S.war.n + 1 : '')}"></label><button class="btn brass">${te('admin.warStart')}</button></form>`}
    </div></section>
    <section class="plate"><div class="in"><h3>${te('admin.requests')}${pend.length ? `<span class="count">${pend.length}</span>` : ''}</h3>
      ${S.users === null ? '<p class="empty">…</p>' : pend.length ? pend.map(u => `<div class="req"><div><b>${esc(u.pseudo || t('admin.noPseudo'))}</b><small>${te('admin.asked', { d: fdate(u.createdAt) })}</small></div>
        <div class="acts"><button class="btn brass" data-e="${esc(ukey(u))}" data-r="member">${te('admin.approve')}</button><button class="btn ghost" data-e="${esc(ukey(u))}" data-r="admin">${te('admin.approveAdmin')}</button><button class="btn danger" data-e="${esc(ukey(u))}" data-r="blocked">${te('admin.refuse')}</button></div></div>`).join('') : `<p class="empty">${te('admin.noRequests')}</p>`}
    </div></section>
    <section class="plate wide"><div class="in"><h3>${te('admin.members')}</h3>
      <table class="ledger"><thead><tr><th>${te('admin.pseudo')}</th><th>${te('admin.role')}</th><th>${te('admin.seen')}</th><th></th></tr></thead><tbody>
      ${others.map(u => { const self = u.self ?? u.email === S.user.email, lock = self || u.owner; return `<tr><td><b>${esc(u.pseudo || t('admin.noPseudo'))}</b>${u.owner ? ` <span class="tag">${te('admin.owner')}</span>` : ''}${self ? ` <small>(${te('admin.you')})</small>` : ''}</td>
        <td><select data-role="${esc(ukey(u))}" ${lock ? 'disabled' : ''} aria-label="${te('admin.role')}"${u.owner ? ` title="${te('err.owner')}"` : ''}>${['admin', 'member', 'blocked'].map(r => `<option value="${r}"${u.role === r ? ' selected' : ''}>${te('role.' + r)}</option>`).join('')}</select></td>
        <td class="mute">${u.lastSeen ? esc(ago(u.lastSeen)) : '-'}</td><td class="r"><button class="link" data-rn="${esc(ukey(u))}">${te('admin.rename')}</button></td></tr>`; }).join('')}
      </tbody></table></div></section>
    <section class="plate wide"><div class="in"><h3>${te('admin.structures')}${list.length ? `<span class="count">${list.length}</span>` : ''}</h3>
      ${list.length ? `<table class="ledger"><thead><tr><th>${te('col.structure')}</th><th>${te('f.note')}</th><th class="r">${te('col.left')}</th><th></th></tr></thead><tbody>
      ${list.map(s => `<tr class="s-${statusOf(s)}"><td><div class="srow"><span class="tic"><img src="img/types/${esc(s.type)}.png" alt=""></span><span><span class="sname">${esc(s.name)}</span><span class="sreg">${esc(s.region)}</span></span></div></td>
        <td class="mute">${esc(s.note)}</td><td class="r left" data-left="${esc(s.id)}">${esc(leftText(s))}</td>
        <td class="r"><div class="acts" style="justify-content:flex-end"><a class="btn ghost" href="#/carte?focus=${encodeURIComponent(s.id)}">${te('admin.show')}</a><button class="btn danger" data-del="${esc(s.id)}">${te('card.delete')}</button></div></td></tr>`).join('')}
      </tbody></table>` : `<p class="empty">${te('home.none')}</p>`}</div></section>
    <section class="plate wide"><div class="in"><h3>${te('exp.title')}</h3><p>${te('exp.text')}</p>
      <div class="inline"><label class="field"><span>${te('exp.size')}</span><select id="expz"><option value="6"${S.expZ === 5 ? '' : ' selected'}>${te('exp.xl')}</option><option value="5"${S.expZ === 5 ? ' selected' : ''}>${te('exp.l')}</option></select></label>
      <button class="btn brass" id="expgo"${S.exporting ? ' disabled' : ''}>${te('exp.go')}</button><span class="mute" id="expmsg" role="status">${esc(S.expMsg || '')}</span></div></div></section>`;
  bindAdmin();
}
function bindAdmin() {
  const box = $('#adm');
  $('#expgo', box).addEventListener('click', exportMap);
  $('#expz', box).addEventListener('change', e => { S.expZ = +e.target.value; });
  const wf = $('#warform', box);
  if (wf) wf.n.addEventListener('input', () => { wf.n.dataset.touched = '1'; });
  if (wf) wf.addEventListener('submit', async e => {
    e.preventDefault();
    try { S.war = await call('warStart', { n: wf.n.value }); toast(t('admin.warStarted', { n: S.war.n })); warChip(); renderAdmin(); }
    catch (x) { toast(errText(x), 'err'); }
  });
  const we = $('#warend', box);
  if (we) we.addEventListener('click', async () => {
    const n = S.war.n;
    if (!await ask({ title: t('admin.warEndQ', { n }), text: t('admin.warEndT', { n }), ok: t('admin.warEnd'), danger: true })) return;
    try { S.war = await call('warEnd'); S.hist = null; S.points = []; markIndex(); toast(t('admin.warEnded', { n })); await sync(); renderAdmin(); }
    catch (x) { toast(errText(x), 'err'); }
  });
  $$('[data-r]', box).forEach(b => b.addEventListener('click', () => setRole(b.dataset.e, b.dataset.r)));
  $$('select[data-role]', box).forEach(s => s.addEventListener('change', () => setRole(s.dataset.role, s.value)));
  $$('[data-rn]', box).forEach(b => b.addEventListener('click', async () => {
    const u = S.users.find(x => ukey(x) === b.dataset.rn);
    const p = await ask({ title: t('admin.renameQ', { e: u.pseudo || t('admin.noPseudo') }), input: u.pseudo || '', ok: t('admin.rename') });
    if (!p) return;
    try { replaceUser(u, await call('setPseudo', { ...uref(u), pseudo: p })); toast(t('admin.saved')); renderAdmin(); }
    catch (x) { toast(errText(x), 'err'); }
  }));
  $$('[data-del]', box).forEach(b => b.addEventListener('click', async () => {
    const s = byId(b.dataset.del); if (!s) return;
    if (!await ask({ title: t('card.deleteQ', { s: s.name }), text: t('card.deleteT'), ok: t('card.delete'), danger: true })) return;
    try { await call('delete', { id: s.id }); dropStructure(s.id); toast(t('card.deleted')); renderAdmin(); }
    catch (x) { toast(errText(x), 'err'); }
  }));
}
async function exportMap() {
  const z = S.expZ === 5 ? 5 : 6;
  const say = m => { S.expMsg = m; const el = $('#expmsg'); if (el) el.textContent = m; };
  S.exporting = true; $('#expgo').disabled = true;
  try {
    say(t('exp.api'));
    await loadApi();
    if (S.api.err || !S.api.items.length) throw new Error('war_api');
    const blob = await W.exportImage(S.meta, S.tiles, S.api.items, z, f => say(t('exp.progress', { p: Math.round(f * 100) })));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `krgg-carte-guerre-${S.war.n || 'x'}.jpg`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    say(t('exp.done', { mb: nf1(blob.size / 1048576) }));
  } catch (e) { say(e.message === 'war_api' ? t('err.war_api') : t('err.other', { e: e.message })); }
  S.exporting = false;
  if ($('#expgo')) $('#expgo').disabled = false;
}
// l'API ne donne plus les adresses e-mail : chaque utilisateur est désigné par un identifiant opaque
const ukey = u => u.id || u.email;
const uref = u => (u.id ? { id: u.id } : { email: u.email });
function replaceUser(old, u) { const i = S.users.indexOf(old); if (i >= 0) S.users[i] = u; }
async function setRole(key, role) {
  const u = S.users.find(x => ukey(x) === key); if (!u) return;
  try { replaceUser(u, await call('setRole', { ...uref(u), role })); toast(t('admin.saved')); renderAdmin(); }
  catch (x) { toast(errText(x), 'err'); renderAdmin(); }
}

boot();
