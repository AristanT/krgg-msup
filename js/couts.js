// Coûts de production : raffinerie, usine, MPF, garage, chantiers et installations.
// Données : data/couts.json, extraites des fichiers du jeu par outils/extraire_couts.py.
import { t, lang, locale } from './i18n.js';

const COLS = 24;            // colonnes de la planche d'icônes img/couts.png
const KEY = 'krgg.couts';   // bâtiment choisi, faction et commande, gardés dans le navigateur
const FACTORY_BULK = 4;     // Maj + clic à l'usine : 4 caisses d'un coup
const TOWN_IMG = { Refinery: 'Manufacturing', Factory: 'Factory', MassProduction: 'MassProductionFactory', VehicleFactory: 'Vehicle', Shipyard: 'Shipyard', ConstructionYard: 'ConstructionYard', AircraftFactory: 'AircraftFactory' };
// ordre d'affichage des matériaux à fournir : ressources de base d'abord
const FIRST = ['Cloth', 'Wood', 'Explosive', 'HeavyExplosive', 'Metal', 'Components', 'Sulfur', 'Coal', 'FacilityMaterials1', 'FacilityMaterials2', 'FacilityMaterials3'];
const SV = {
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  crate: '<svg viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  calc: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.6 11.5h.01M12 11.5h.01M15.4 11.5h.01M8.6 15h.01M12 15h.01M15.4 15h.01M8.6 18h.01M12 18h3.4"/></svg>',
  keys: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/></svg>'
};

let D = null, P = null, R = null;   // données, chargement en cours, recettes par clé
let VIA = new Map();                // matériau raffiné -> [ressource brute, quantité pour 1] (raffinerie)
let ui = null;                      // { el, api } quand la page est affichée
let qTimer = 0, io = null, sumSeen = true;
const ST = Object.assign({ b: 'Factory', fac: '', cat: '', q: '', order: [] }, readStore());
ST.cat = ''; ST.q = '';
if (!Array.isArray(ST.order)) ST.order = [];

function readStore() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function store() { try { localStorage.setItem(KEY, JSON.stringify({ b: ST.b, fac: ST.fac, order: ST.order })); } catch (e) { /* stockage refusé : la commande reste en mémoire */ } }

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(v);
const nc = v => new Intl.NumberFormat(locale(), { maximumFractionDigits: v < 1 ? 2 : 1 }).format(v);   // nombre de caisses
const fold = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const li = () => ({ en: 0, fr: 1, zh: 2 })[lang()] ?? 0;
const nameRaw = c => { const n = D.noms[c]; return n ? (n[li()] || n[0]) : c; };
const nameOf = c => esc(nameRaw(c));
const obj = c => D.objets[c] || {};

/* ---------- données ---------- */
export function load() {
  if (!P) P = fetch('data/couts.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => { D = d; index(); return d; })
    .catch(e => { P = null; throw e; });
  return P;
}
// une « recette » par ligne du catalogue : entrées (e), sorties (s), durée (t), énergie (p)
function index() {
  R = new Map();
  const add = r => { let k = r.k, i = 2; while (R.has(k)) k = r.k + '#' + i++; r.k = k; R.set(k, r); return r; };
  for (const b of D.batiments) {
    b.rec = [];
    if (b.type === 'usine' || b.type === 'mpf' || b.type === 'liste') {
      for (const g of b.groupes) for (const c of g.codes) {
        const o = obj(c);
        if (!o.cout || !o.cout.length) continue;
        const big = g.cat === 'Vehicles' || g.cat === 'Structures';
        let r;
        if (b.type === 'liste') r = { e: o.cout, s: [[c, 1]], u: g.cat === 'Structures' ? 'struct' : 'veh' };
        else if (b.type === 'mpf' && big) {
          // une caisse coûte 3 unités ; certains véhicules en donnent plus (Falchion : 3 + 2)
          const n = D.mpf.parCaisse, per = n + (o.bonus || 0);
          r = { e: o.cout.map(([m, q]) => [m, q * n]), s: [[c, per]], u: 'crate', max: D.mpf.vehicules, per, mpf: true };
        } else r = { e: o.cout, s: [[c, o.qte || 1]], t: b.type === 'usine' ? o.t : 0, u: 'crate', per: o.qte || 1, max: D.mpf.objets, mpf: b.type === 'mpf' };
        Object.assign(r, { k: b.id + '|' + c, b, g: g.cat, c });
        b.rec.push(add(r));
      }
    } else if (b.type === 'raffinerie') {
      for (const x of b.recettes) {
        const c = x.s[0][0];
        b.rec.push(add({ ...x, k: b.id + '|' + x.e[0][0] + '>' + c, b, g: '', c, u: 'out', step: 100 }));
      }
    } else {
      const put = (x, m) => b.rec.push(add({ ...x, b, mod: m, g: m ? m.id : '_', c: x.s.length ? x.s[0][0] : '', u: 'run',
        k: [b.id, m ? m.id : '', x.e.map(e => e[0]).join('+'), x.s.map(e => e[0]).join('+')].join('|') }));
      for (const x of b.recettes || []) put(x, null);
      for (const m of b.mods || []) for (const x of m.recettes) put(x, m);
    }
  }
  VIA = new Map();
  const ref = D.batiments.find(b => b.type === 'raffinerie');
  if (ref) for (const x of ref.recettes) if (!VIA.has(x.s[0][0])) VIA.set(x.s[0][0], x.e[0]);
  // commande gardée : on oublie les lignes qui n'existent plus après une mise à jour du jeu
  ST.order = ST.order.filter(l => l && R.has(l.k) && l.n > 0);
  if (!D.batiments.some(b => b.id === ST.b)) ST.b = 'Factory';
}

// ligne de commande du calculateur pour produire n objets du stock (clé Code ou Code:c, q unités par caisse), ou null ; mpf : recette de la MPF d'abord
export async function orderFor(key, n, q, mpf) {
  await load();
  const crate = key.endsWith(':c'), c = crate ? key.slice(0, -2) : key, all = [...R.values()].filter(r => r.c === c);
  const r = crate ? (mpf && all.find(x => x.u === 'crate' && x.mpf)) || all.find(x => x.u === 'crate' && !x.mpf) || all.find(x => x.u === 'crate') || all.find(x => x.u === 'out')
    : all.find(x => x.u === 'veh' || x.u === 'struct');
  if (!r || n <= 0) return null;
  const big = r.g === 'Vehicles' || r.g === 'Structures';
  return [r.k, r.u === 'out' ? n * (q || 1) : r.mpf && big ? Math.ceil(n / (r.per || 1)) : n];
}

// pour les todolists : objets fabriqués en Factory et en MPF, règles des commandes MPF, raffinerie (ressource et quantité par unité produite)
export async function makers() {
  await load();
  const fac = new Set(), mpf = new Set(), ref = new Map();
  for (const b of D.batiments) {
    if (b.type === 'usine' || b.type === 'mpf') for (const g of b.groupes) for (const c of g.codes) if ((obj(c).cout || []).length) (b.type === 'usine' ? fac : mpf).add(c);
    if (b.type === 'raffinerie') for (const x of b.recettes) if (!ref.has(x.s[0][0])) ref.set(x.s[0][0], [x.e[0][0], x.e[0][1] / (x.s[0][1] || 1)]);
  }
  const per = c => { const o = obj(c); return D.mpf.parCaisse + (o.bonus || 0); };
  return { fac, mpf, ref, rules: D.mpf, per, name: c => nameRaw(c), icon: c => obj(c).i, cols: COLS };
}

/* ---------- calculs ---------- */
// commandes MPF : au plus « max » caisses, au moins « min » (la dernière prend des caisses à l'avant-dernière)
export function split(n, max, min) {
  if (n <= 0) return [];
  const k = Math.ceil(n / max), out = Array(k).fill(max);
  out[k - 1] = n - max * (k - 1);
  if (k > 1 && out[k - 1] < min) { const d = min - out[k - 1]; out[k - 2] -= d; out[k - 1] += d; }
  return out;
}
// remise : 10 % sur la 1re caisse, 20 % sur la 2e… plafonnée à 50 %
export const factor = (k, rem = 0.1, cap = 0.5) => { let f = 0; for (let i = 1; i <= k; i++) f += 1 - Math.min(i * rem, cap); return f; };
function calc(r, n) {
  const x = { e: [], s: r.s.map(([c, q, f]) => [c, q * n, f]), t: (r.t || 0) * n, save: [], orders: null };
  if (r.mpf) {
    x.orders = split(n, r.max, D.mpf.min);
    for (const [c, q, f] of r.e) {
      const cost = x.orders.reduce((a, k) => a + Math.ceil(q * factor(k, D.mpf.remise, D.mpf.max) - 1e-9), 0);
      x.e.push([c, cost, f]);
      if (q * n > cost) x.save.push([c, q * n - cost]);
    }
  } else x.e = r.e.map(([c, q, f]) => [c, q * n, f]);
  return x;
}
// caisses converties en objets, liquides comptés à part
const qKey = (c, f) => f === 2 ? c + '|L' : c;
const qVal = (c, q, f) => f === 1 ? q * (obj(c).qte || 1) : q;
function rank(a, b) {
  const ia = FIRST.indexOf(a[0].split('|')[0]), ib = FIRST.indexOf(b[0].split('|')[0]);
  if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  return b[1] - a[1];
}
export function totals(order = ST.order) {
  const need = new Map(), made = new Map(), save = new Map(), raw = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  let time = 0, crates = 0, lines = 0;
  for (const l of order) {
    const r = R.get(l.k); if (!r) continue;
    const x = calc(r, l.n);
    lines++;
    x.e.forEach(([c, q, f]) => add(need, qKey(c, f), qVal(c, q, f)));
    x.s.forEach(([c, q, f]) => add(made, qKey(c, f), qVal(c, q, f)));
    x.save.forEach(([c, q]) => add(save, c, q));
    time += x.t;
    if (r.u === 'crate') crates += l.n;
  }
  // bilan : ce qu'une ligne produit couvre ce qu'une autre consomme
  const deficit = [], surplus = [];
  for (const k of new Set([...need.keys(), ...made.keys()])) {
    const v = (made.get(k) || 0) - (need.get(k) || 0);
    if (v < -1e-9) deficit.push([k, -v]); else if (v > 1e-9) surplus.push([k, v]);
  }
  deficit.sort(rank); surplus.sort(rank);
  // équivalent en ressources brutes, d'après les rendements de la raffinerie
  let conv = false;
  for (const [k, v] of deficit) {
    const src = !k.includes('|') && VIA.get(k);
    if (src) { add(raw, src[0], src[1] * v); conv = true; } else if (!k.includes('|')) add(raw, k, v);
  }
  return { deficit, surplus, save: [...save].sort(rank), raw: conv ? [...raw].sort(rank) : [], time, crates, lines };
}

/* ---------- affichage ---------- */
function ci(c, cls = '') {
  const i = obj(c).i;
  return i === undefined ? `<i class="ci none ${cls}"></i>` : `<i class="ci ${cls}" style="--c:${i % COLS};--r:${Math.floor(i / COLS)}"></i>`;
}
function bIcon(b) {
  if (TOWN_IMG[b.id]) return `<img src="img/api/${TOWN_IMG[b.id]}.png" alt="" width="48" height="48">`;
  return b.i === undefined ? `<i class="ci none"></i>` : `<i class="ci" style="--c:${b.i % COLS};--r:${Math.floor(b.i / COLS)}"></i>`;
}
const mIcon = m => m.i === undefined ? '' : `<i class="ci" style="--c:${m.i % COLS};--r:${Math.floor(m.i / COLS)}"></i>`;
export function fmtTime(s) {
  s = Math.round(s || 0);
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, p = [];
  if (h) p.push(h + t('co.u.h'));
  if (m) p.push(m + t('co.u.min'));
  if (x && !h) p.push(x + t('co.u.s'));
  return p.join(lang() === 'zh' ? '' : ' ');
}
const mw = p => nf(Math.abs(p) / 1000);
function chip(c, q, f, title = '') {
  const unit = f === 2 ? ` <em>L</em>` : f === 1 ? ` <em>${SV.crate}</em>` : '';
  const tip = nameRaw(c) + (f === 1 ? ' · ' + t('co.crateTip') : f === 2 ? ' · L' : '') + (title ? ' · ' + title : '');
  return `<span class="co-c" title="${esc(tip)}">${ci(c)}<b>${nf(q)}</b>${unit}</span>`;
}
const chips = list => list.map(([c, q, f]) => chip(c, q, f)).join('');
// coût d'une ligne de commande : matériaux en caisses (bmat 100, emat 40…), le reste en unités, puis l'équivalent en ressources brutes
function costChip(c, q, f) {
  const n = obj(c).qte;
  if (f || !(n > 1) || obj(c).cout) return chip(c, q, f);
  return `<span class="co-c" title="${esc(nameRaw(c) + ' · ' + nf(q) + ' · ' + t('co.perCrate', { n: nf(n) }))}">${ci(c)}<b>${nc(q / n)}</b> <em>${SV.crate}</em></span>`;
}
function lineCost(x) {
  if (!x.e.length) return '';
  const raw = new Map();
  let conv = false;
  for (const [c, q, f] of x.e) {
    if (f === 2) continue;   // liquides : pas d'équivalent brut
    const u = qVal(c, q, f), src = VIA.get(c), k = src ? src[0] : c;
    if (src) conv = true;
    raw.set(k, (raw.get(k) || 0) + (src ? src[1] * u : u));
  }
  const rw = conv ? [...raw].sort(rank).map(([c, v]) => chip(c, v)).join('') : '';
  return `<div class="co-lc">${x.e.map(([c, q, f]) => costChip(c, q, f)).join('')}${rw ? `<span class="co-lr" title="${te('co.rawNote')}"><span class="co-tag">${te('co.rawTag')}</span>${rw}</span>` : ''}</div>`;
}
const facTag = c => { const f = obj(c).fac; return f ? `<em class="co-f ${f === 'W' ? 'w' : 'c'}" title="${te('co.fac.' + f)}">${f}</em>` : ''; };
const bName = b => nameOf(b.id);   // déjà échappé
function unitLabel(r, n) {
  const k = { crate: 'co.crates', veh: 'co.vehs', struct: 'co.structs', run: 'co.runs', out: 'co.outs' }[r.u] || 'co.runs';
  return t(n === 1 ? k + '1' : k, { n: nf(n) });
}
function title(r) {
  if (!r.c) return r.p > 0 ? t('co.power.make', { p: mw(r.p) }) : t('co.power.only');
  const q = r.s[0][1];
  return nameRaw(r.c) + (r.u === 'run' && q !== 1 ? ' ×' + nf(q) : '');
}
function rowMeta(r) {
  const m = [];
  if (r.u === 'crate') m.push(t('co.perCrate', { n: nf(r.per) }));
  if (r.u === 'out') m.push(t('co.per1'));
  if (r.u === 'run' && r.s.length > 1) m.push(r.s.slice(1).map(([c, q, f]) => '+ ' + nf(q) + (f === 2 ? ' L ' : ' ') + nameRaw(c)).join(' '));
  if (r.caisse) m.push(t('co.inCrate'));
  if (r.t) m.push(fmtTime(r.t));
  if (r.p) m.push((r.p > 0 ? '+' : '') + t('co.mw', { p: mw(r.p) }));
  return esc(m.join(' · '));
}
function visible(r) {
  if (ST.fac && obj(r.c).fac && obj(r.c).fac !== ST.fac) return false;
  if (ST.cat && r.g !== ST.cat) return false;
  if (!ST.q) return true;
  const q = fold(ST.q);
  return [r.c, ...(D.noms[r.c] || []), ...r.e.flatMap(e => D.noms[e[0]] || [e[0]])].some(s => fold(s).includes(q));
}
const curB = () => D.batiments.find(b => b.id === ST.b) || D.batiments[0];
// Maj + clic : 4 caisses à l'usine, une commande complète à la MPF (9 caisses, 5 pour véhicules et structures)
const bulk = r => r.b.type === 'usine' ? FACTORY_BULK : r.b.type === 'mpf' ? r.max : 0;
const stepOf = (r, shift) => (shift && bulk(r)) || r.step || 1;
const tipAdd = r => t('co.addTip', { s: title(r) }) + (bulk(r) ? '\n' + t('co.shiftTip', { n: bulk(r) }) : '');

export function mount(el, api) {
  ui = { el, api };
  el.innerHTML = `<div class="wrap co" id="co">${api.demoBar()}<p class="loading">${te('co.loading')}</p></div>`;
  load().then(() => {
    if (!ui || ui.el !== el || !el.isConnected) return;
    if (api.query && api.query.o) importLink(api.query.o);
    render();
  }).catch(() => {
    const l = ui && ui.el === el && el.querySelector('.loading');
    if (l) l.textContent = t('co.err');
  });
}
export function unmount() { ui = null; clearTimeout(qTimer); if (io) { io.disconnect(); io = null; } sumSeen = true; }

function render() {
  const el = ui.el;
  el.innerHTML = `<div class="wrap co" id="co">${ui.api.demoBar()}
    <div class="co-grid">
      <nav class="co-bats" id="cobats" aria-label="${te('co.bats')}"></nav>
      <section class="box co-cat" id="cocat"></section>
      <aside class="co-ord" id="coord" aria-label="${te('co.order')}"></aside>
    </div>
    <p class="note co-src">${te('co.src', { v: D.jeu, d: fday(D.extrait) })}</p></div>
    <button class="btn brass co-fab" id="cofab" type="button" hidden>${SV.calc}<span></span></button>`;
  renderBats(); renderCat(); renderOrder();
  bind();
}
function fday(iso) {
  const d = new Date(iso + 'T12:00:00');
  return isNaN(d) ? iso : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
function renderBats() {
  const box = ui.el.querySelector('#cobats');
  const btn = b => `<button class="co-b${b.id === ST.b ? ' on' : ''}" data-b="${esc(b.id)}" type="button" aria-pressed="${b.id === ST.b}"><span class="bi">${bIcon(b)}</span><span>${bName(b)}</span></button>`;
  const town = D.batiments.filter(b => b.type !== 'installation'), fac = D.batiments.filter(b => b.type === 'installation');
  box.innerHTML = `<h4>${te('co.town')}</h4>${town.map(btn).join('')}<h4>${te('co.facilities')}</h4>${fac.map(btn).join('')}`;
  // bandeau horizontal (écran étroit) : le bâtiment choisi reste en vue
  const on = box.querySelector('.co-b.on');
  if (on && box.scrollWidth > box.clientWidth + 4) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
}
function shiftHint(b) {
  if (b.type === 'usine') return t('co.shift.usine', { n: FACTORY_BULK });
  if (b.type === 'mpf') return t('co.shift.mpf', { o: D.mpf.objets, v: D.mpf.vehicules });
  return '';
}
function sub(b) {
  if (b.type === 'mpf') return t('co.sub.mpf', { r: nf(D.mpf.remise * 100), m: nf(D.mpf.max * 100), o: D.mpf.objets, v: D.mpf.vehicules, min: D.mpf.min, p: D.mpf.parCaisse });
  return t('co.sub.' + b.type);
}
function renderCat() {
  const b = curB(), box = ui.el.querySelector('#cocat');
  const groups = [];
  if (b.type === 'installation') {
    if ((b.recettes || []).length) groups.push({ id: '_', label: t('co.base') });
    for (const m of b.mods || []) groups.push({ id: m.id, label: m.nom[li()] || m.nom[0], mod: m });
  } else if (b.groupes && b.groupes.length > 1) for (const g of b.groupes) groups.push({ id: g.cat, label: t('co.cat.' + g.cat) });
  if (ST.cat && !groups.some(g => g.id === ST.cat)) ST.cat = '';
  const hasFac = b.rec.some(r => obj(r.c).fac);
  const meta = [];
  if (b.cout && b.cout.length) meta.push(`<span class="co-tag">${te('co.build')}</span>${chips(b.cout)}`);
  if (b.p) meta.push(`<span class="co-c pw">${SV.bolt}<b>${(b.p > 0 ? '+' : '') + esc(t('co.mw', { p: mw(b.p) }))}</b></span>`);
  box.innerHTML = `<header class="co-head"><span class="hi">${bIcon(b)}</span><div>
      <span class="ctype">${te(b.type === 'installation' ? 'co.facility' : 'co.townOne')}</span><h2>${bName(b)}</h2>
      <p class="note">${esc(sub(b))}</p>${shiftHint(b) ? `<p class="co-hint">${SV.keys}<span>${esc(shiftHint(b))}</span></p>` : ''}${meta.length ? `<div class="co-meta">${meta.join('')}</div>` : ''}</div></header>
    <div class="co-tools">
      <label class="co-find">${SV.search}<input id="coq" type="search" value="${esc(ST.q)}" placeholder="${te('co.search')}" aria-label="${te('co.search')}" autocomplete="off" spellcheck="false"></label>
      ${hasFac ? `<div class="co-seg" role="group" aria-label="${te('co.faction')}">${['', 'W', 'C'].map(f => `<button type="button" data-fac="${f}" class="${ST.fac === f ? 'on' : ''}" aria-pressed="${ST.fac === f}">${te(f ? 'co.fac.' + f : 'co.fac.all')}</button>`).join('')}</div>` : ''}
    </div>
    ${groups.length ? `<div class="co-cats" role="group" aria-label="${te('co.cats')}"><button type="button" data-cat="" class="${ST.cat ? '' : 'on'}" aria-pressed="${!ST.cat}">${te('co.cat.all')}</button>${groups.map(g => `<button type="button" data-cat="${esc(g.id)}" class="${ST.cat === g.id ? 'on' : ''}" aria-pressed="${ST.cat === g.id}">${g.mod ? mIcon(g.mod) : ''}${esc(g.label)}</button>`).join('')}</div>` : ''}
    <div class="co-list" id="colist"></div>`;
  renderList();
}
function renderList() {
  const b = curB(), box = ui.el.querySelector('#colist'); if (!box) return;
  const sections = [];
  const row = r => `<button type="button" class="co-it" data-add="${esc(r.k)}" title="${esc(tipAdd(r))}">
      <span class="ic">${r.c ? ci(r.c) : `<span class="pw">${SV.bolt}</span>`}</span>
      <span class="co-nm"><b>${esc(title(r))}${facTag(r.c)}</b><small>${rowMeta(r)}</small></span>
      <span class="co-cost">${chips(r.e)}</span><span class="co-plus" aria-hidden="true">${SV.plus}</span></button>`;
  if (b.type === 'installation') {
    const base = b.rec.filter(r => !r.mod && visible(r));
    if (base.length) sections.push(`<section class="co-sec"><h4>${te('co.base')}</h4>${base.map(row).join('')}</section>`);
    for (const m of b.mods || []) {
      const rs = b.rec.filter(r => r.mod === m && visible(r));
      if (!rs.length) continue;
      sections.push(`<section class="co-sec"><div class="co-mh">${mIcon(m)}<div><b>${esc(m.nom[li()] || m.nom[0])}</b>${m.cout.length ? `<span class="co-mc"><span class="co-tag">${te('co.build')}</span>${chips(m.cout)}</span>` : ''}</div></div>${rs.map(row).join('')}</section>`);
    }
  } else if (b.groupes) {
    for (const g of b.groupes) {
      const rs = b.rec.filter(r => r.g === g.cat && visible(r));
      if (rs.length) sections.push(`<section class="co-sec">${b.groupes.length > 1 ? `<h4>${te('co.cat.' + g.cat)} <small>${rs.length}</small></h4>` : ''}${rs.map(row).join('')}</section>`);
    }
  } else {
    const rs = b.rec.filter(visible);
    if (rs.length) sections.push(`<section class="co-sec">${rs.map(row).join('')}</section>`);
  }
  box.innerHTML = sections.join('') || `<p class="co-none">${te('co.none')}</p>`;
}
function lineMeta(r, n, x = calc(r, n)) {
  const m = [`<span>${bName(r.b)}${r.mod ? ' · ' + esc(r.mod.nom[li()] || r.mod.nom[0]) : ''}</span>`];
  if (r.u === 'crate') m.push(`<span>${te('co.gives', { n: nf(r.s[0][1] * n) })}</span>`);
  if (r.u === 'run' && r.s.length) m.push(`<span>→ ${esc(r.s.map(([c, q, f]) => nf(q * n) + (f === 2 ? ' L ' : ' ') + nameRaw(c)).join(', '))}${r.caisse ? ' · ' + te('co.inCrate') : ''}</span>`);
  if (x.t) m.push(`<span>${esc(fmtTime(x.t))}</span>`);
  if (r.p) m.push(`<span>${(r.p > 0 ? '+' : '') + te('co.mw', { p: mw(r.p) })}</span>`);
  if (x.orders) {
    const full = r.e.reduce((a, [, q]) => a + q * n, 0), paid = x.e.reduce((a, [, q]) => a + q, 0);
    const pct = full ? Math.round((1 - paid / full) * 100) : 0;
    m.push(`<span class="mpf">${te('co.split', { s: x.orders.join(' + ') })} · −${pct} %</span>`);
    if (x.orders.some(k => k < D.mpf.min)) m.push(`<span class="warn">${te('co.min', { n: D.mpf.min })}</span>`);
  }
  return m.join('');
}
function renderOrder() {
  const box = ui.el.querySelector('#coord'); if (!box) return;
  const T = totals(), has = ST.order.length > 0;
  const need = T.deficit.map(([k, v]) => {
    // en caisses : toujours pour les matériaux (bmat 100, emat 40…), seulement si le compte est rond pour les objets
    const [c, l] = k.split('|'), q = obj(c).qte, n = !l && q > 1 ? v / q : 0;
    const extra = n && (!obj(c).cout || Number.isInteger(n)) ? ` <small>(${te(n === 1 ? 'co.crates1' : 'co.crates', { n: nc(n) })})</small>` : '';
    return `<div class="co-nd"><span class="ic">${ci(c)}</span><b>${nf(v)}${l ? ' L' : ''}</b><span>${nameOf(c)}${extra}</span></div>`;
  }).join('');
  const lines = ST.order.map(l => {
    const r = R.get(l.k); if (!r) return '';
    const step = r.step || 1, n = bulk(r), x = calc(r, l.n);
    const tipL = t('co.less') + (n ? '\n' + t('co.shiftTipLess', { n }) : ''), tipM = t('co.more') + (n ? '\n' + t('co.shiftTip', { n }) : '');
    return `<div class="co-ln" data-k="${esc(l.k)}">
      <span class="ic">${r.c ? ci(r.c) : `<span class="pw">${SV.bolt}</span>`}</span>
      <div class="co-lt"><b>${esc(title(r))}</b><small>${esc(unitLabel(r, l.n))}</small></div>
      <div class="co-qty"><button type="button" data-dec title="${esc(tipL)}" aria-label="${te('co.less')}">${SV.minus}</button><input type="number" inputmode="numeric" min="0" step="${step}" value="${l.n}" aria-label="${te('co.qty')} : ${esc(title(r))}"><button type="button" data-inc title="${esc(tipM)}" aria-label="${te('co.more')}">${SV.plus}</button></div>
      <button type="button" class="icon-btn co-x" data-del title="${te('co.remove')}" aria-label="${te('co.remove')}">${SV.close}</button>
      <div class="co-lx">${lineMeta(r, l.n, x)}</div>${lineCost(x)}</div>`;
  }).join('');
  const list = (rows, unitL = true) => rows.map(([k, v]) => { const [c, l] = k.split('|'); return `<li>${ci(c)}<span>${nameOf(c)}</span><b>${nf(v)}${unitL && l ? ' L' : ''}</b></li>`; }).join('');
  const kpis = [];
  if (T.crates) kpis.push(`<span>${SV.crate}${te('co.crates', { n: nf(T.crates) })}</span>`);
  if (T.time) kpis.push(`<span title="${te('co.timeTip')}">${te('co.timeV', { t: fmtTime(T.time) })}</span>`);
  box.innerHTML = `<section class="co-sum${has ? '' : ' off'}" aria-live="polite">
      <p class="tk">${te('co.need')}<small>${has ? te(T.lines === 1 ? 'co.lines1' : 'co.lines', { n: T.lines }) : ''}</small></p>
      ${has ? (need ? `<div class="co-need">${need}</div>` : `<p class="co-msg">${te('co.balanced')}</p>`) : `<p class="co-msg">${te('co.empty')}</p>`}
      ${kpis.length ? `<div class="co-kpis">${kpis.join('')}</div>` : ''}
      ${T.save.length ? `<p class="co-save">${te('co.saveV', { s: T.save.map(([c, v]) => nf(v) + ' ' + nameRaw(c)).join(' · ') })}</p>` : ''}
      ${has ? `<div class="co-acts"><button type="button" class="btn" id="cocopy">${SV.copy}<span>${te('co.copy')}</span></button><button type="button" class="btn" id="colink">${SV.link}<span>${te('co.link')}</span></button><button type="button" class="btn" id="coclear">${SV.trash}<span>${te('co.clear')}</span></button></div>` : ''}
    </section>
    ${has ? `<section class="box co-lines"><h3>${te('co.order')}</h3>${lines}</section>` : ''}
    ${T.surplus.length ? `<section class="box co-more"><h3>${te('co.made')}</h3><ul class="co-ul">${list(T.surplus)}</ul></section>` : ''}
    ${T.raw.length ? `<section class="box co-more"><h3>${te('co.raw')}</h3><p class="note">${te('co.rawNote')}</p><ul class="co-ul">${list(T.raw)}</ul></section>` : ''}`;
  watchSum(); fab();
}
// bouton flottant « Commande » : seulement quand le résumé n'est pas à l'écran
function watchSum() {
  const v = document.getElementById('view'), sum = ui.el.querySelector('.co-sum');
  if (!v || !sum || !('IntersectionObserver' in window)) return;
  if (!io) io = new IntersectionObserver(es => { sumSeen = es[es.length - 1].isIntersecting; fab(); }, { root: v });
  io.disconnect(); io.observe(sum);
}
function fab() {
  const f = ui && ui.el.querySelector('#cofab'); if (!f) return;
  f.hidden = !ST.order.length || sumSeen;
  f.querySelector('span').textContent = t('co.fab', { n: ST.order.length });
}

/* ---------- actions ---------- */
function setQty(k, n, flash) {
  const r = R.get(k); if (!r) return;
  n = Math.max(0, Math.round(Number(n) || 0));
  const i = ST.order.findIndex(l => l.k === k);
  if (n <= 0) { if (i >= 0) ST.order.splice(i, 1); }
  else if (i >= 0) ST.order[i].n = n;
  else ST.order.push({ k, n });
  store(); renderOrder();
  if (flash) {
    const ln = [...ui.el.querySelectorAll('.co-ln')].find(e => e.dataset.k === k);
    if (ln) { ln.classList.remove('flash'); void ln.offsetWidth; ln.classList.add('flash'); }
  }
}
const qtyOf = k => (ST.order.find(l => l.k === k) || {}).n || 0;
function bind() {
  const el = ui.el.querySelector('#co');
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-b],[data-add],[data-fac],[data-cat],[data-inc],[data-dec],[data-del],#cocopy,#colink,#coclear');
    if (!a) return;
    if (a.dataset.b !== undefined) { ST.b = a.dataset.b; ST.cat = ''; ST.q = ''; store(); renderBats(); renderCat(); return; }
    if (a.dataset.add !== undefined) { const r = R.get(a.dataset.add); if (r) setQty(r.k, qtyOf(r.k) + stepOf(r, e.shiftKey), true); return; }
    if (a.dataset.fac !== undefined) { ST.fac = a.dataset.fac; store(); renderCat(); return; }
    if (a.dataset.cat !== undefined) { ST.cat = a.dataset.cat; renderCat(); return; }
    const ln = a.closest('.co-ln');
    if (ln) {
      const r = R.get(ln.dataset.k), step = r ? stepOf(r, e.shiftKey) : 1;
      if (a.hasAttribute('data-inc')) setQty(ln.dataset.k, qtyOf(ln.dataset.k) + step);
      else if (a.hasAttribute('data-dec')) setQty(ln.dataset.k, qtyOf(ln.dataset.k) - step);
      else if (a.hasAttribute('data-del')) setQty(ln.dataset.k, 0);
      return;
    }
    if (a.id === 'cocopy') copyText();
    else if (a.id === 'colink') shareLink();
    else if (a.id === 'coclear') { ST.order = []; store(); renderOrder(); ui.api.toast(t('co.cleared')); }
  });
  ui.el.querySelector('#cofab').addEventListener('click', () => ui.el.querySelector('#coord').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  // Maj + clic ne doit pas sélectionner le texte de la page
  el.addEventListener('mousedown', e => { if (e.shiftKey && e.target.closest('[data-add],[data-inc],[data-dec]')) e.preventDefault(); });
  el.addEventListener('input', e => {
    if (e.target.id !== 'coq') return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { ST.q = e.target.value; renderList(); }, 120);
  });
  el.addEventListener('change', e => {
    const ln = e.target.closest('.co-ln');
    if (ln && e.target.matches('input')) setQty(ln.dataset.k, e.target.value);
  });
  el.addEventListener('keydown', e => {
    const ln = e.target.closest('.co-ln');
    if (ln && e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); setQty(ln.dataset.k, e.target.value); }
  });
}

/* ---------- partage ---------- */
function orderText() {
  const T = totals(), L = [`**${t('co.copyTitle')}** · Foxhole ${D.jeu}`];
  for (const l of ST.order) {
    const r = R.get(l.k); if (!r) continue;
    const out = r.u === 'crate' ? ` (${nf(r.s[0][1] * l.n)})` : '';
    L.push(`• ${nameRaw(r.b.id)}${t('co.colon')}${unitLabel(r, l.n)} × ${title(r)}${out}`);
  }
  const fmt = rows => rows.map(([k, v]) => { const [c, l] = k.split('|'); return `${nf(v)}${l ? ' L' : ''} ${nameRaw(c)}`; }).join(' · ');
  const c = t('co.colon');
  if (T.deficit.length) L.push(`**${t('co.need')}**${c}${fmt(T.deficit)}`);
  if (T.surplus.length) L.push(`**${t('co.made')}**${c}${fmt(T.surplus)}`);
  if (T.raw.length) L.push(`**${t('co.rawShort')}**${c}${fmt(T.raw)}`);
  return L.join('\n');
}
async function copyText() {
  const txt = orderText();
  try { await navigator.clipboard.writeText(txt); ui.api.toast(t('co.copied')); } catch (e) { manual(t('co.copyHand'), txt); }
}
function b64(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64(s) { return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))); }
async function shareLink() {
  const url = location.href.split('#')[0] + '#/couts?o=' + b64(JSON.stringify(ST.order.map(l => [l.k, l.n])));
  try { await navigator.clipboard.writeText(url); ui.api.toast(t('co.linkCopied')); } catch (e) { manual(t('co.linkHand'), url); }
}
function importLink(code) {
  history.replaceState(null, '', location.pathname + location.search + '#/couts');
  try {
    const o = JSON.parse(unb64(code)).filter(x => Array.isArray(x) && R.has(x[0]) && Number(x[1]) > 0).map(x => ({ k: x[0], n: Math.round(Number(x[1])) }));
    if (!o.length) throw new Error('vide');
    ST.order = o; store();
    const r = R.get(o[0].k); if (r) { ST.b = r.b.id; ST.cat = ''; }
    ui.api.toast(t('co.loaded'));
  } catch (e) { ui.api.toast(t('co.badLink'), 'err'); }
}
function manual(msg, txt) {
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox" role="dialog" aria-modal="true" aria-labelledby="cost"><div class="in"><h3 id="cost">${te('co.order')}</h3><p>${esc(msg)}</p>
    <textarea class="minput co-ta" readonly rows="6">${esc(txt)}</textarea><div class="macts"><button type="button" class="btn brass" data-a="1">${te('bk.close')}</button></div></div></div>`;
  document.body.appendChild(w);
  const ta = w.querySelector('textarea'); ta.focus(); ta.select();
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-a]')) w.remove(); });
  w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); });
}
