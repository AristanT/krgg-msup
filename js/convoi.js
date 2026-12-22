// Flatbed et train vers un hexagone Front (Stockpile all, tous les membres validés) : ce qu'il faut mettre dans les conteneurs au départ.
// Manque = objectifs de l'hexagone front et de la ville d'arrivée moins leur stock ; les objectifs « partout » ne comptent pas (déplacer ne change pas le total).
// « Niveler en % » : caisse après caisse, l'objet le plus bas en % de son objectif passe en premier, dans la limite de tout le stock du départ.
// Place restante (extra) : chaque conteneur est rempli à 60 caisses, même objectifs atteints : armes HE et explosives (ARMS),
// puis objectifs au-delà de 100 %, puis le reste du départ. Jamais plus que la place des stockpiles de l'arrivée (limites du jeu : SK.pileMax).
// Poudre explosive, poudre explosive lourde, rmat et MSUP ne sont jamais chargés (KEEP, demande d'Ari) : listés à part s'ils manquent.
// Un conteneur (Shipping Container) = 60 caisses ; véhicules et structures n'y vont pas. Le calcul n'enregistre rien : « Copier la liste » pour Discord.
// Train : « Créer la todolist » (demande d'Ari) en fait une todolist « Déplacer », envoyée tout de suite (js/todo.js : fromTrain), que le bot montre
// dans le salon Discord des todolists.
// « i » à côté de la croix : explication du calcul. « Mettre à jour les stockpiles » : fenêtre de collage des exports du départ et de l'arrivée,
// puis remise à zéro du compteur de decay de leurs stockpiles réservés (js/stock.js : openAdd, refreshAsk).
import { t, locale } from './i18n.js';
import * as SK from './stock.js';

const CONT = 60;                          // caisses par conteneur de transport
const TRAIN_DEF = 11, TRAIN_MAX = 30;     // conteneurs du train : proposés à l'ouverture (11 flatcars, comme les trains du régiment), au plus
const TD_LINES = 80, TD_NOTE = 300;       // limites d'une todolist : objets, caractères de la note
// place restante, d'abord : armes à dégâts High Explosive ou Explosive dans le jeu (BPAmmoDynamicData), hors incendiaires, navales et aériennes
const ARMS = ['HeavyArtilleryAmmo', 'LightArtilleryAmmo', 'LRArtilleryAmmo', 'MortarAmmo', 'HERocketAmmo', 'RpgAmmo', 'HEGrenade', 'HELaunchedGrenade', 'LightTankAmmo', 'MiniTankAmmo', 'BattleTankAmmo'];
// jamais chargés, restent au départ (demande d'Ari) : poudre explosive, poudre explosive lourde, matériaux raffinés (rmat), fournitures de maintenance (MSUP)
const KEEP = ['Explosive', 'HeavyExplosive', 'Wood', 'MaintenanceSupplies'];
const MATS = ['Cloth:c', 'GroundMaterials:c', 'FacilityMaterials1:c'];   // exemples de matériaux (300 par réservé) pour le « i »
const OUT = ['Vehicles', 'Structures'];   // pas dans un conteneur (un flatbed porte une caisse de véhicules à la place)
const STALE_H = 12, OLD_H = 24;           // export périmé (orange) après 12 h, rouge après 24 h, comme les stockpiles
const SV = {
  arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  // liste cochée, la même que Todolist dans le menu
  todo: '<svg viewBox="0 0 24 24"><path d="m3.5 6.5 1.6 1.6L8 5.2M3.5 12.5l1.6 1.6L8 11.2M3.5 18.5l1.6 1.6L8 17.2M11 6.8h9.5M11 12.8h9.5M11 18.8h9.5"/></svg>',
  // presse-papiers : coller les exports du jeu (Mettre à jour les stockpiles)
  paste: '<svg viewBox="0 0 24 24"><rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V4a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 4v.5M9 11h6M9 15h4"/></svg>',
  all: `<svg class="fill" viewBox="0 0 24 24">${[3.5, 9.75, 16].map(y => [3.5, 9.75, 16].map(x => `<rect x="${x}" y="${y}" width="4.5" height="4.5" rx="1"/>`).join('')).join('')}</svg>`
};

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => new Intl.NumberFormat(locale()).format(Math.round(v));
const crates = n => t(n === 1 ? 'sk.crate1' : 'sk.crates', { n: nf(n) });
const pc = r => new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 0 }).format(Math.max(0, Math.min(1, r)));
const norm = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const $ = (s, el = document) => el.querySelector(s);
const sumOf = (piles, k) => piles.reduce((a, p) => a + (p.items.get(k) || 0), 0);
const sumX = x => [...x.values()].reduce((a, q) => a + q, 0);
const memo = fn => { const m = new Map(); return k => { if (!m.has(k)) m.set(k, fn(k)); return m.get(k); }; };
const byName = (a, b) => a.localeCompare(b, locale(), { numeric: true, sensitivity: 'base' });

let ctx = null;   // fonctions de l'app : toast, bindTips, todoTrain (js/todo.js)
let D = null;     // stockpiles et objectifs au moment du calcul (js/stock.js)
export function init(c) { ctx = c; }
// icône du jeu (img/convoi.png) : 0 flatbed, 1 locomotive, 2 conteneur
export const icon = (i, cls = '') => `<i class="cvi${cls ? ' ' + cls : ''}" style="--c:${i}" aria-hidden="true"></i>`;

function ago(ms) {
  const sec = Math.round((ms - Date.now() - (D ? D.off : 0)) / 1000), a = Math.abs(sec), r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (a < 45) return r.format(0, 'second');
  if (a < 3600) return r.format(Math.round(sec / 60), 'minute');
  if (a < 86400) return r.format(Math.round(sec / 3600), 'hour');
  return r.format(Math.round(sec / 86400), 'day');
}
function errText(x) {
  const code = (x && x.code) || (x && x.message) || 'other', k = 'err.' + code, m = t(k);
  return m === k ? t('err.other', { e: code }) : m;
}

/* ---------- lieux et calcul ---------- */
// portée : 'H:hexagone' ou 'V:hexagone|ville' (noms tels qu'enregistrés), comme les objectifs
function sc(s) {
  s = String(s || '');
  if (!s) return { t: 'G' };
  const v = s.slice(2), i = v.indexOf('|');
  return s[0] === 'H' ? { t: 'H', hex: v } : { t: 'V', hex: v.slice(0, i), town: v.slice(i + 1) };
}
const inHex = (p, hex) => norm(p.hex) === norm(hex);
const inTown = (p, x) => inHex(p, x.hex) && norm(p.town) === norm(x.town);
// villes qui ont des stockpiles enregistrés
function places() {
  const m = new Map();
  for (const p of D.piles) {
    const k = norm(p.hex) + '|' + norm(p.town), x = m.get(k) || { hex: p.hex, town: p.town, hexName: p.hexName, townName: p.townName, role: p.role, piles: [] };
    x.piles.push(p); m.set(k, x);
  }
  return [...m.values()];
}
const oldest = piles => piles.length ? Math.min(...piles.map(p => p.at)) : 0;

// arrivée to (ville de l'hexagone front), départ from (portée) : objets qui manquent, caisses possibles (lim), objets hors conteneur
function plan(to, from) {
  const f = sc(from);
  const toPiles = D.piles.filter(p => inTown(p, to)), hexPiles = D.piles.filter(p => inHex(p, to.hex));
  const fromPiles = f.t === 'G' ? [] : D.piles.filter(p => (f.t === 'H' ? inHex(p, f.hex) : inTown(p, f)) && !inTown(p, to));
  const sameHex = f.t !== 'G' && norm(f.hex) === norm(to.hex);   // départ dans l'hexagone front : ses objectifs d'hexagone ne bougent pas
  const goals = D.goals.filter(g => { const x = sc(g.scope); return x.t === 'H' ? norm(x.hex) === norm(to.hex) : x.t === 'V' && inTown({ hex: x.hex, town: x.town }, to); });
  const need = new Map();
  for (const g of goals) {
    const n = need.get(g.key) || { key: g.key, gh: 0, gv: 0 };
    if (g.scope[0] === 'H') n.gh = g.n; else n.gv = g.n;
    need.set(g.key, n);
  }
  // départ : stock par objet ; arrivée (stockpiles de la ville) : stock, place totale et place encore libre, limites du jeu (SK.pileMax)
  const avOf = memo(k => sumOf(fromPiles, k)), toOf = memo(k => sumOf(toPiles, k));
  const maxOf = memo(k => { const o = SK.item(k); return toPiles.reduce((a, p) => a + SK.pileMax(o, p), 0); });
  const roomOf = memo(k => { const o = SK.item(k); return toPiles.reduce((a, p) => a + Math.max(0, SK.pileMax(o, p) - (p.items.get(k) || 0)), 0); });
  const items = [], out = [], full = [], keep = [];
  for (const n of need.values()) {
    n.hh = sumOf(hexPiles, n.key); n.hv = toOf(n.key); n.av = avOf(n.key);
    n.useH = n.gh > 0 && !sameHex;
    n.miss = Math.max(0, n.useH ? n.gh - n.hh : 0, n.gv ? n.gv - n.hv : 0);
    n.o = SK.item(n.key);
    if (!n.miss || n.o.unknown) continue;
    if (KEEP.includes(n.o.code)) { keep.push(n); continue; }   // restent au départ
    if (!n.o.crate || OUT.includes(n.o.cat)) { out.push(n); continue; }
    n.room = roomOf(n.key);
    n.lim = Math.min(n.miss, n.av, n.room);
    if (n.room < Math.min(n.miss, n.av)) full.push(n);   // les stockpiles de l'arrivée ne peuvent pas tout ranger
    items.push(n);
  }
  const hexLeft = sameHex ? goals.filter(g => g.scope[0] === 'H' && need.get(g.key).hh < g.n).length : 0;   // objectifs d'hexagone pas atteints, qu'un départ du même hexagone ne change pas
  return { to, from, goals, need, items, out, keep, full, fromPiles, toPiles, sameHex, hexLeft, avOf, toOf, maxOf, roomOf };
}
// objet hors des objectifs de l'arrivée (arme, reste du départ) : même forme qu'un objet des objectifs, sans objectif
const one = (P, key) => ({ key, o: SK.item(key), gh: 0, gv: 0, hh: 0, hv: P.toOf(key), useH: false, miss: 0, av: P.avOf(key) });
// % de l'objectif le plus en retard après x caisses apportées
const ratio = (n, x) => Math.min(n.useH ? (n.hh + x) / n.gh : Infinity, n.gv ? (n.hv + x) / n.gv : Infinity);
// objectif qui compte pour l'affichage : celui de la ville ou celui de l'hexagone (le plus en retard)
const bind = n => n.useH && (!n.gv || n.hh / n.gh <= n.hv / n.gv) ? { have: n.hh, goal: n.gh, hex: true } : { have: n.hv, goal: n.gv, hex: false };
const useful = P => P.items.reduce((a, n) => a + n.lim, 0);
const missing = P => P.items.reduce((a, n) => a + n.miss, 0);

// niveler en % : caisse après caisse, l'objet le plus bas en % ; à égalité, le plus gros manque restant, puis l'ordre du jeu
function fill(items, cap) {
  const x = new Map(items.map(n => [n.key, 0])), open = items.filter(n => n.lim > 0);
  const before = (a, b) => { const d = (a.miss - x.get(a.key)) - (b.miss - x.get(b.key)); return d > 0 || (d === 0 && a.o.ord < b.o.ord); };
  let left = cap;
  while (left > 0 && open.length) {
    let bi = -1, br = Infinity;
    for (let i = 0; i < open.length; i++) {
      const r = ratio(open[i], x.get(open[i].key));
      if (r < br - 1e-9 || (bi >= 0 && r <= br + 1e-9 && before(open[i], open[bi]))) { bi = i; br = Math.min(br, r); }
    }
    const n = open[bi], v = x.get(n.key) + 1;
    x.set(n.key, v); left--;
    if (v >= n.lim) open.splice(bi, 1);
  }
  return x;
}
// place restante : caisse après caisse, la clé la plus basse selon r(clé, caisses déjà prévues) ; free(clé) : caisses encore possibles ; à égalité, l'ordre de keys
function level(keys, x, left, r, free) {
  const open = keys.filter(k => free(k) > 0);
  while (left > 0 && open.length) {
    let bi = 0, br = Infinity;
    for (let i = 0; i < open.length; i++) { const v = r(open[i], x.get(open[i]) || 0); if (v < br - 1e-9) { bi = i; br = v; } }
    const k = open[bi];
    x.set(k, (x.get(k) || 0) + 1); left--;
    if (free(k) <= 0) open.splice(bi, 1);
  }
  return left;
}
// remplir les conteneurs à 60 (left : caisses encore libres), dans la limite du stock du départ et de la place de l'arrivée :
// 1. armes HE et explosives (ARMS) : celles des objectifs de l'arrivée au-delà de 100 %, nivelées en %, puis les autres, la moins stockée
// à l'arrivée (en % de sa place) d'abord ; 2. autres objets des objectifs de l'arrivée au-delà de 100 %, nivelés en % ;
// 3. le reste du départ : ce qui a un objectif ailleurs (Partout, un autre lieu) d'abord, les plus gros stocks en premier.
// Jamais KEEP (poudres, rmat, MSUP). cat : type de stuff choisi pour le flatbed (rien d'un autre type). Renvoie les clés ajoutées, dans l'ordre.
function extra(P, x, left, cat) {
  const ok = k => { const o = SK.item(k); return !o.unknown && o.crate && !OUT.includes(o.cat) && !KEEP.includes(o.code) && (!cat || o.cat === cat); };
  const free = k => Math.min(P.avOf(k), P.roomOf(k)) - (x.get(k) || 0);
  const goalOf = k => { const n = P.need.get(k); return n && (n.useH || n.gv > 0) ? n : null; };
  const was = new Map(x), order = [];
  const seen = () => { for (const [k, q] of x) if (q > (was.get(k) || 0) && !order.includes(k)) order.push(k); };
  const arms = ARMS.map(c => c + ':c').filter(ok);
  if (left > 0) { left = level(arms.filter(goalOf), x, left, (k, q) => ratio(goalOf(k), q), free); seen(); }
  if (left > 0) { left = level(arms.filter(k => !goalOf(k)), x, left, (k, q) => (P.toOf(k) + q) / Math.max(1, P.maxOf(k)), free); seen(); }
  if (left > 0) {
    const goal = [...P.need.values()].filter(n => (n.useH || n.gv > 0) && ok(n.key)).map(n => n.key);
    left = level(goal, x, left, (k, q) => ratio(P.need.get(k), q), free); seen();
  }
  if (left > 0) {
    const wanted = new Set(D.goals.map(g => g.key));
    const rest = [...new Set(P.fromPiles.flatMap(p => [...p.items.keys()]))].filter(k => ok(k) && free(k) > 0)
      .sort((a, b) => wanted.has(b) - wanted.has(a) || free(b) - free(a) || SK.item(a).ord - SK.item(b).ord);
    for (const k of rest) {
      if (left <= 0) break;
      const q = Math.min(free(k), left);
      x.set(k, (x.get(k) || 0) + q); left -= q;
    }
    seen();
  }
  return order;
}
// conteneurs de 60, dans l'ordre de list (objectifs les plus urgents d'abord, puis la place restante) ; un objet n'est coupé entre deux conteneurs que s'il le faut
function pack(list, x, count) {
  const boxes = Array.from({ length: count }, () => []);
  let b = 0, room = CONT;
  for (const n of list) {
    let q = x.get(n.key) || 0;
    while (q > 0 && b < count) {
      const k = Math.min(q, room);
      boxes[b].push({ n, q: k }); q -= k; room -= k;
      if (!room) { b++; room = CONT; }
    }
  }
  boxes.forEach(bx => bx.sort((a, c) => a.n.o.ord - c.n.o.ord));   // dans le conteneur : ordre du jeu, comme au dépôt
  return boxes;
}
// où prendre : stockpiles du départ, les plus fournis d'abord, en restant si possible dans ceux déjà ouverts
function picks(P, x) {
  const by = new Map();
  for (const [key, all] of x) {
    let q = all;
    if (!q) continue;
    const o = SK.item(key);
    const src = P.fromPiles.filter(p => (p.items.get(key) || 0) > 0).sort((a, b) => (by.has(b) - by.has(a)) || b.items.get(key) - a.items.get(key));
    for (const p of src) {
      if (!q) break;
      const k = Math.min(q, p.items.get(key)), a = by.get(p) || [];
      a.push({ o, q: k }); by.set(p, a); q -= k;
    }
  }
  const pub = p => norm(p.name) === 'public';
  return [...by.entries()].map(([p, ls]) => [p, ls.sort((a, b) => a.o.ord - b.o.ord)])
    .sort(([a], [b]) => byName(a.townName, b.townName) || (pub(b) - pub(a)) || byName(a.name, b.name));
}
// objectifs de l'arrivée : % rempli (caisses jusqu'à l'objectif / objectifs) et nombre atteints, avant et après
function score(P, x) {
  let tot = 0, a = 0, b = 0, ra = 0, rb = 0;
  for (const g of P.goals) {
    const n = P.need.get(g.key), hex = g.scope[0] === 'H', base = hex ? n.hh : n.hv, add = hex && P.sameHex ? 0 : x.get(g.key) || 0;
    tot += g.n; a += Math.min(base, g.n); b += Math.min(base + add, g.n);
    if (base >= g.n) ra++;
    if (base + add >= g.n) rb++;
  }
  return { a: tot ? a / tot : 1, b: tot ? b / tot : 1, ra, rb, n: P.goals.length };
}
// départs possibles (sauf l'arrivée), rangés par hexagone ; caisses utiles = ce qui manque à l'arrivée et que le départ a
function departures(to) {
  const hexes = new Map();
  for (const x of places()) {
    if (inTown({ hex: x.hex, town: x.town }, to)) continue;
    const h = hexes.get(norm(x.hex)) || { hex: x.hex, hexName: x.hexName, role: x.role, towns: [] };
    x.scope = 'V:' + x.hex + '|' + x.town; x.useful = useful(plan(to, x.scope)); x.at = oldest(x.piles);
    h.towns.push(x); hexes.set(norm(x.hex), h);
  }
  return [...hexes.values()].map(h => {
    h.towns.sort((a, b) => b.useful - a.useful || byName(a.townName, b.townName));
    h.scope = 'H:' + h.hex; h.useful = h.towns.length > 1 ? useful(plan(to, h.scope)) : h.towns[0].useful; h.best = h.towns[0].useful;
    return h;
  }).sort((a, b) => b.best - a.best || byName(a.hexName, b.hexName));
}
const usefulTxt = n => t(n > 1 ? 'cv.useful' : n === 1 ? 'cv.useful1' : 'cv.useful0', { n: nf(n) });
function scopeLabel(s) {
  const x = sc(s), p = D.piles.find(q => x.t === 'H' ? inHex(q, x.hex) : x.t === 'V' && inTown(q, x));
  if (!p) return '';
  return x.t === 'H' ? p.hexName : `${p.townName} (${p.hexName})`;
}

/* ---------- fenêtre ---------- */
// kind : 'flat' (un conteneur, type de stuff au choix) ou 'train' (plusieurs conteneurs, toujours au plus urgent) ; route : page affichée
export async function open(kind, route) {
  try { await SK.load(); } catch (x) { ctx.toast(errText(x), 'err'); return; }
  D = SK.convoyData();
  const fr = SK.frontHere(route);
  if (!D || !fr) return;
  const flat = kind === 'flat';
  // arrivée : la ville de la page ; page de l'hexagone : choix parmi ses villes, la plus en manque d'abord
  const front = places().filter(x => inHex(x, fr.hex));
  front.forEach(x => { x.miss = missing(plan(x, '')); });
  front.sort((a, b) => b.miss - a.miss || byName(a.townName, b.townName));
  const st = { kind, to: fr.town ? front.find(x => norm(x.town) === norm(fr.town)) || front[0] : front[0], from: '', cat: '', n: TRAIN_DEF, list: [], last: null, made: null, busy: false };
  if (!st.to) return;
  const fixed = !!fr.town || front.length < 2;
  // « i » à côté de la croix : comment le calcul choisit quoi charger (objectifs du front), replié par défaut
  const ib = `<button type="button" class="icon-btn cv-ib" id="cvib" aria-expanded="false" aria-controls="cvhow" title="${te('cv.howT')}" aria-label="${te('cv.howT')}">${SV.info}</button>`;
  const how = ['cv.how1', 'cv.how2', flat ? 'cv.how3f' : 'cv.how3t', 'cv.how7', 'cv.how9', 'cv.how8', 'cv.how4', 'cv.how5', 'cv.how6', ...(flat ? [] : ['cv.how10'])];
  const lim = SK.pileLimits(), nm = k => SK.itemName(SK.item(k));
  const hv = { h: fr.hexName, w: ARMS.slice(0, 5).map(c => nm(c + ':c')).join(', '), k: KEEP.map(c => nm(c + ':c')).join(', '),
    p: nf(lim.pub), r: nf(lim.res), m: nf(lim.mat), l: MATS.map(nm).join(', ') };
  const m = SK.modal(`${SK.mhead(`<span class="cv-t">${icon(flat ? 0 : 1, 'big')}<span>${te(flat ? 'cv.flat' : 'cv.train')}</span></span>`, ib)}
    <section class="td-rule cv-how" id="cvhow" hidden><span class="td-rule-tag">${SV.info}${te('cv.howT')}</span><p>${te('cv.howWhy')}</p>
      <ul>${how.map(k => `<li>${te(k, hv)}</li>`).join('')}</ul></section>
    <p class="note">${te(flat ? 'cv.leadFlat' : 'cv.leadTrain', { h: fr.hexName })}</p>
    <div class="cv-route">
      <label class="field"><span>${te('td.from')}</span><select id="cvfrom"></select></label>
      <span class="cv-ar" aria-hidden="true">${SV.arrow}</span>
      <label class="field"><span>${te('td.to')}</span>${fixed ? `<span class="cv-fix" id="cvto">${SV.pin}<b>${esc(st.to.townName)}</b><small>${esc(st.to.hexName)}</small></span>`
        : `<select id="cvto">${front.map((x, i) => `<option value="${i}"${x === st.to ? ' selected' : ''}>${esc(x.townName + ' · ' + t(x.miss > 1 ? 'cv.miss' : x.miss === 1 ? 'cv.miss1' : 'cv.miss0', { n: nf(x.miss) }))}</option>`).join('')}</select>`}</label>
    </div>
    <div class="cv-fr" id="cvfr"></div>
    ${flat ? `<div class="cv-sec"><span class="cv-lb" id="cvcl">${te('cv.cats')}</span><div class="cv-cats" id="cvcats" role="radiogroup" aria-labelledby="cvcl"></div></div>`
      : `<div class="cv-sec cv-nrow"><span class="cv-lb" id="cvnl">${te('cv.n')}</span><div class="cv-step">
        <button type="button" class="icon-btn" data-d="-1" aria-label="${te('cv.nLess')}" title="${te('cv.nLess')}">${SV.minus}</button>
        <label class="cv-num">${icon(2)}<input id="cvn" type="number" inputmode="numeric" min="1" max="${TRAIN_MAX}" step="1" value="${st.n}" aria-labelledby="cvnl"></label>
        <button type="button" class="icon-btn" data-d="1" aria-label="${te('cv.nMore')}" title="${te('cv.nMore')}">${SV.plus}</button></div></div>`}
    <div class="cv-out" id="cvout" aria-live="polite"></div>
    ${flat ? '' : `<p class="cv-done" id="cvdone" role="status"></p>`}
    <div class="macts cv-acts${flat ? '' : ' cv-tr'}"><button type="button" class="btn ghost" data-close>${te('sk.close')}</button><button type="button" class="btn ghost" id="cvupd">${SV.paste}<span>${te('cv.upd')}</span></button><button type="button" class="btn ${flat ? 'brass' : 'ghost'}" id="cvcopy" disabled>${SV.copy}<span>${te('cv.copy')}</span></button>${flat ? '' : `<button type="button" class="btn brass" id="cvtodo" title="${te('cv.todoT')}" disabled>${SV.todo}<span>${te('cv.todo')}</span></button>`}</div>`, 'wide cv');
  const w = m.w;
  if (ctx.bindTips) ctx.bindTips(w);

  // départ : hexagone puis ville, les plus utiles d'abord ; au départ, la ville la plus utile
  const drawFrom = () => {
    st.list = departures(st.to);
    const towns = st.list.flatMap(h => h.towns), scopes = st.list.flatMap(h => [h.scope, ...h.towns.map(x => x.scope)]);
    if (!scopes.includes(st.from)) st.from = towns.length ? [...towns].sort((a, b) => b.useful - a.useful)[0].scope : '';
    const opt = (v, label) => `<option value="${esc(v)}"${v === st.from ? ' selected' : ''}>${esc(label)}</option>`;
    $('#cvfrom', w).innerHTML = st.list.map(h => `<optgroup label="${esc(h.hexName + (h.role ? ' · ' + t('sk.role.' + h.role) : ''))}">
      ${h.towns.length > 1 ? opt(h.scope, t('sk.scope.hex', { h: h.hexName }) + ' · ' + usefulTxt(h.useful)) : ''}${h.towns.map(x => opt(x.scope, x.townName + ' · ' + usefulTxt(x.useful))).join('')}</optgroup>`).join('');
    $('#cvfrom', w).disabled = !towns.length;
  };
  // âge des exports du départ et de l'arrivée
  const drawFresh = P => {
    const now = Date.now() + D.off, chip = (k, at) => { const h = (now - at) / 36e5; return `<span class="sk-fr ${h >= OLD_H ? 's-red' : h >= STALE_H ? 's-orange' : 's-green'}"><i></i>${te(k)} ${esc(ago(at))}</span>`; };
    const a = oldest(P.fromPiles), b = oldest(P.toPiles), stale = [a, b].some(x => x && (now - x) / 36e5 >= STALE_H);
    $('#cvfr', w).innerHTML = (a ? chip('cv.freshFrom', a) : '') + (b ? chip('cv.freshTo', b) : '') + (stale ? `<p class="cv-warn">${SV.warn}<span>${te('cv.stale')}</span></p>` : '');
  };
  // flatbed : type de stuff, le plus urgent d'abord (le plus bas en % de son objectif), « Tout, le plus urgent » en tête
  const drawCats = P => {
    const m2 = new Map();
    for (const n of P.items) if (n.lim > 0) { const c = m2.get(n.o.cat) || { cat: n.o.cat, n: 0, min: Infinity, crates: 0 }; c.n++; c.min = Math.min(c.min, ratio(n, 0)); c.crates += n.lim; m2.set(n.o.cat, c); }
    const cats = [...m2.values()].sort((a, b) => a.min - b.min || b.crates - a.crates);
    if (st.cat && !m2.has(st.cat)) st.cat = '';
    const all = cats.reduce((a, c) => ({ n: a.n + c.n, min: Math.min(a.min, c.min) }), { n: 0, min: Infinity });
    const info = c => c.n ? t(c.n > 1 ? 'cv.catInfo' : 'cv.catInfo1', { n: nf(c.n), p: pc(c.min) }) : t('cv.useful0');
    const b = (g, inner, c) => { const label = g ? SK.catLabel(g) : t('cv.catAll'), on = g === st.cat;
      return `<button type="button" role="radio" aria-checked="${on}" data-cat="${g}" class="${on ? 'on' : ''}" aria-label="${esc(label + ', ' + info(c))}" data-tv="${esc(label)}" data-tip="${esc(info(c))}">${inner}</button>`; };
    const cur = st.cat ? m2.get(st.cat) : all;
    $('#cvcats', w).parentElement.hidden = !cats.length;   // rien à charger : pas de choix de type
    $('#cvcats', w).innerHTML = `${b('', SV.all, all)}${cats.map(c => b(c.cat, SK.catIcon(c.cat), c)).join('')}
      <span class="cv-catn"><b>${esc(st.cat ? SK.catLabel(st.cat) : t('cv.catAll'))}</b><small>${esc(info(cur))}</small></span>`;
  };
  // résultat : conteneur(s), où prendre, objectifs de l'arrivée avant → après ; conteneurs remplis à 60 (extra), même objectifs atteints
  const drawOut = P => {
    const out = $('#cvout', w), copy = $('#cvcopy', w);
    st.last = null; st.made = null; copy.disabled = true; drawTodo();
    const v = st.to.townName, h = st.to.hexName;
    if (!P.goals.length) { out.innerHTML = `<p class="cv-empty">${te('cv.noGoal', { h, v })}</p>`; return; }
    const outNote = (P.out.length ? `<p class="cv-note">${te('cv.out', { l: P.out.map(n => `${SK.itemName(n.o)} ×${nf(n.miss)}`).join(', ') })}</p>` : '')
      + (P.keep.length ? `<p class="cv-note">${te('cv.keep', { l: P.keep.map(n => `${SK.itemName(n.o)} ×${nf(n.miss)}`).join(', ') })}</p>` : '');
    if (!st.from) { out.innerHTML = `<p class="cv-empty">${te('cv.noFrom')}</p>${outNote}`; return; }
    const cat = flat ? st.cat : '', pool = cat ? P.items.filter(n => n.o.cat === cat) : P.items;
    const count = flat ? 1 : st.n, x = fill(pool, CONT * count), goal = sumX(x);
    const added = extra(P, x, CONT * count - goal, cat), total = sumX(x);
    // rien ne manque, ou le départ n'a rien de ce qui manque : message en tête (avec le meilleur départ), puis les conteneurs remplis quand même
    const lacks = P.items.length && !goal && !pool.some(n => n.av > 0);   // sinon, rien des objectifs : plus de place à l'arrivée (note cv.full)
    const best = lacks ? st.list.flatMap(z => z.towns).filter(z => z.useful > 0 && z.scope !== st.from).sort((a, b) => b.useful - a.useful)[0] : null;
    const why = !P.items.length ? te(P.hexLeft ? 'cv.sameHex' : P.out.length || P.keep.length ? 'cv.onlyOut' : 'cv.allOk', { v, h }) : lacks ? te('cv.nothing', { d: scopeLabel(st.from), v }) : '';
    const fullTxt = P.full.length ? te('cv.full', { v, l: P.full.map(n => SK.itemName(n.o)).join(', ') }) : '';
    const bestHtml = best ? `<p>${te('cv.best', { d: scopeLabel(best.scope), u: usefulTxt(best.useful) })}</p>
        <button type="button" class="btn ghost sm" data-from="${esc(best.scope)}">${te('cv.useIt')}</button>` : '';
    if (!total) { out.innerHTML = `<div class="cv-empty"><p>${why || fullTxt}</p>${bestHtml}</div>${outNote}`; return; }
    // ordre des conteneurs : objectifs les plus urgents, puis la place restante dans l'ordre où elle a été remplie
    const list = pool.filter(n => x.get(n.key) > 0).sort((a, b) => ratio(a, 0) - ratio(b, 0) || a.o.ord - b.o.ord), keys = new Set(list.map(n => n.key));
    for (const k of added) if (!keys.has(k)) { list.push(P.need.get(k) || one(P, k)); keys.add(k); }
    const boxes = pack(list, x, count), used = boxes.filter(bx => bx.length), pk = picks(P, x), s = score(P, x);
    const hasGoal = n => n.useH || n.gv > 0;
    // caisses en plus des objectifs (case +) : au-delà du manque d'un objet des objectifs, ou objet sans objectif
    const over = n => Math.max(0, x.get(n.key) - (hasGoal(n) ? n.miss : 0)), xq = list.reduce((a, n) => a + over(n), 0);
    const cell = (n, q) => {
      const all = x.get(n.key), plus = over(n) > 0, lab = crates(q);
      let tip, bar = '';
      if (hasGoal(n)) {
        const g = bind(n), add = g.hex && P.sameHex ? 0 : all, r0 = Math.min(1, g.have / g.goal), r1 = Math.min(1, (g.have + add) / g.goal);
        tip = t('cv.tip', { w: g.hex ? h : v, a: nf(g.have), b: nf(g.have + add), g: nf(g.goal), d: nf(n.av) });
        bar = `<em class="cv-g"><i style="width:${(r0 * 100).toFixed(1)}%"></i><i class="add" style="width:${((r1 - r0) * 100).toFixed(1)}%"></i></em>`;
      } else tip = t('cv.tipX', { w: v, a: nf(P.toOf(n.key)), b: nf(P.toOf(n.key) + all), m: nf(P.maxOf(n.key)), d: nf(n.av) });
      if (plus) tip += ' · ' + t('cv.plusT');
      return `<span class="sk-s cv-s" tabindex="0" data-tv="${esc(lab)}" data-tip="${esc(SK.itemName(n.o) + ' — ' + tip)}" aria-label="${esc(SK.itemName(n.o) + ', ' + lab + ', ' + tip)}">
        ${SK.itemIcon(n.o)}<b>${nf(q)}</b>${bar}${plus ? `<i class="cv-x" aria-hidden="true">${SV.plus}</i>` : ''}</span>`;
    };
    const free = count * CONT - total, unused = count - used.length;
    const notes = [
      flat ? (free ? te(cat ? 'cv.notFull' : 'cv.notFullAll', { n: nf(total), c: CONT, v }) : '')
        : unused ? te(unused > 1 ? 'cv.unused' : 'cv.unused1', { n: nf(unused), v }) : free ? te('cv.lastPart', { v }) : '',
      xq ? te(xq > 1 ? 'cv.xtra' : 'cv.xtra1', { n: nf(xq), v }) : '',
      fullTxt,
      P.hexLeft && P.items.length ? te('cv.sameHexN', { v }) : ''
    ].filter(Boolean).map(z => `<p class="cv-note">${z}</p>`).join('');
    out.innerHTML = `${why ? `<div class="cv-empty"><p>${why} ${te('cv.fill')}</p>${bestHtml}</div>` : ''}
      <div class="cv-sum"><span>${te('cv.goals')} <b>${pc(s.a)}</b> → <b>${pc(s.b)}</b></span><span>${te('cv.reached', { a: nf(s.ra), b: nf(s.rb), n: nf(s.n) })}</span></div>
      ${used.map(bx => `<section class="cv-box"><h4>${icon(2)}<span>${te('cv.cont', { i: boxes.indexOf(bx) + 1 })}</span><small>${te('cv.contN', { n: nf(bx.reduce((a, l) => a + l.q, 0)), c: CONT })}</small></h4>
        <div class="sk-grid cv-grid">${bx.map(l => cell(l.n, l.q)).join('')}</div></section>`).join('')}
      ${notes}
      <section class="cv-take"><h4>${te('cv.take')}</h4><ul class="cv-tl">${pk.map(([p, ls]) => `<li><span class="cv-pl">${SK.batImg(p.type)}<b>${esc(p.townName)}</b><span>${esc(p.name)}</span>
        ${p.code ? `<button type="button" class="sk-code" data-code="${esc(p.code)}" title="${te('sk.copyCode')}">${te('sk.code')} <b>${esc(p.code)}</b>${SV.copy}</button>` : ''}</span>
        <span class="cv-mini">${ls.map(l => `<span title="${esc(SK.itemName(l.o))}">${SK.itemIcon(l.o)}${nf(l.q)}</span>`).join('')}</span></li>`).join('')}</ul></section>
      ${outNote}`;
    st.last = { boxes, pk, used: used.length };
    copy.disabled = false; drawTodo();
  };
  const draw = () => { const P = plan(st.to, st.from); drawFresh(P); if (flat) drawCats(P); drawOut(P); };
  // bouton du train : « Créer la todolist », puis « Ouvrir la todolist » une fois créée ; un changement du train (drawOut) le remet au début.
  // Créée : dit au-dessus des boutons, pas en bas de l'écran où le message cacherait « Ouvrir la todolist »
  const madeTxt = made => made.length > 1 ? t('cv.todoOkN', { n: nf(made.length) }) : t('cv.todoOk');
  const drawTodo = () => {
    const b = $('#cvtodo', w); if (!b) return;
    b.disabled = !st.last || st.busy;
    b.title = st.made ? '' : t('cv.todoT');
    $('span', b).textContent = t(!st.made ? 'cv.todo' : st.made.length > 1 ? 'cv.todoOpenN' : 'cv.todoOpen');
    $('#cvdone', w).innerHTML = st.made ? `${SV.check}<span>${esc(madeTxt(st.made))}</span>` : '';
  };
  // ce que le train emporte, en todolists « Déplacer » : une par ville de départ (départ d'un hexagone entier), coupée à 80 objets ;
  // objets dans l'ordre des conteneurs ; note : stockpiles où prendre (sans leur code : tout le serveur lit le salon Discord)
  const todoLists = () => {
    const { boxes, pk } = st.last, to = 'V:' + st.to.hex + '|' + st.to.town, rank = new Map(), towns = new Map();
    boxes.flat().forEach(l => { if (!rank.has(l.n.key)) rank.set(l.n.key, rank.size); });
    const from = st.list.flatMap(h => h.towns);
    for (const [p, ls] of pk) {
      const x = from.find(v => inTown(p, v)), z = towns.get(x) || { from: x.scope, q: new Map(), piles: [] };
      ls.forEach(l => z.q.set(l.o.key, (z.q.get(l.o.key) || 0) + l.q));
      z.piles.push(`${p.name} (${crates(ls.reduce((a, l) => a + l.q, 0))})`);
      towns.set(x, z);
    }
    return [...towns.values()].flatMap(z => {
      const lines = [...z.q].sort((a, b) => rank.get(a[0]) - rank.get(b[0])).map(([key, n]) => ({ key, n })), parts = Math.ceil(lines.length / TD_LINES);
      let k = z.piles.length + 1, note;
      do { k--; note = t('cv.todoNote', { l: z.piles.slice(0, k).join(', ') + (k < z.piles.length ? '…' : '') }); } while (k > 1 && note.length > TD_NOTE);
      return Array.from({ length: parts }, (_, i) => ({ from: z.from, to, note: note.slice(0, TD_NOTE), title: t('cv.todoName', { v: st.to.townName }) + (parts > 1 ? ` (${i + 1}/${parts})` : ''), lines: lines.slice(i * TD_LINES, (i + 1) * TD_LINES) }));
    });
  };
  const createTodo = async () => {
    const plan0 = st.last;
    st.busy = true; drawTodo();
    try {
      const made = await ctx.todoTrain(todoLists());
      if (made && w.isConnected && st.last === plan0) st.made = made;
      else if (made) ctx.toast(madeTxt(made));   // fenêtre fermée ou train changé entre-temps
    } catch (x) { ctx.toast(errText(x), 'err'); }
    st.busy = false; drawTodo();
    if (st.made) $('#cvtodo', w).focus({ preventScroll: true });   // le focus part pendant l'envoi (bouton éteint)
  };
  // texte pour Discord
  const text = () => {
    const L = st.last, to = `${st.to.townName} (${st.to.hexName})`, from = scopeLabel(st.from);
    const out = [t(flat ? 'cv.txtFlat' : 'cv.txtTrain', { n: L.used, from, to })];
    L.boxes.forEach((bx, i) => {
      if (!bx.length) return;
      out.push('', t('cv.txtCont', { i: i + 1, n: nf(bx.reduce((a, l) => a + l.q, 0)), c: CONT }));
      bx.forEach(l => out.push(`- ${nf(l.q)} × ${SK.itemName(l.n.o)}`));
    });
    out.push('', t('cv.take'));
    L.pk.forEach(([p, ls]) => out.push('- ' + t('cv.txtTake', { p: `${p.townName} · ${p.name}${p.code ? ' (' + t('cv.code', { c: p.code }) + ')' : ''}`, l: ls.map(l => nf(l.q) + ' × ' + SK.itemName(l.o)).join(', ') })));
    return out.join('\n');
  };
  const copyText = (v, msg) => {
    const done = () => ctx.toast(msg);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, () => ctx.toast(v));
    else ctx.toast(v);
  };
  const setN = v => { st.n = Math.max(1, Math.min(TRAIN_MAX, Math.round(Number(v)) || 1)); const inp = $('#cvn', w); if (inp && Number(inp.value) !== st.n) inp.value = st.n; draw(); };
  // « i » : déplie ou replie l'explication
  const toggleHow = () => {
    const box = $('#cvhow', w), b = $('#cvib', w), on = box.hidden;
    box.hidden = !on; b.setAttribute('aria-expanded', String(on)); b.classList.toggle('on', on);
    if (on) box.scrollIntoView({ block: 'nearest' });
  };
  // « Mettre à jour les stockpiles » : fenêtre de collage (départ puis arrivée), puis compteur de decay (js/stock.js, refreshAsk)
  const update = () => {
    const pk = st.last ? st.last.pk.map(([p]) => p.id) : [];
    m.close();
    SK.openAdd({ from: st.from, to: 'V:' + st.to.hex + '|' + st.to.town, picks: pk, fromName: st.from ? scopeLabel(st.from) : '', toName: `${st.to.townName} (${st.to.hexName})` });
  };

  w.addEventListener('change', e => {
    if (e.target.id === 'cvfrom') { st.from = e.target.value; draw(); }
    else if (e.target.id === 'cvto') { st.to = front[+e.target.value] || st.to; drawFrom(); draw(); }
    else if (e.target.id === 'cvn') setN(e.target.value);
  });
  w.addEventListener('input', e => { if (e.target.id === 'cvn' && e.target.value !== '') { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= TRAIN_MAX) { st.n = v; draw(); } } });
  w.addEventListener('click', e => {
    const c = e.target.closest('[data-cat]'), d = e.target.closest('[data-d]'), f = e.target.closest('[data-from]'), code = e.target.closest('[data-code]');
    if (e.target.closest('#cvib')) toggleHow();
    else if (e.target.closest('#cvupd')) update();
    else if (c) { st.cat = c.dataset.cat; draw(); const on = $(`[data-cat="${CSS.escape(st.cat)}"]`, w); if (on) on.focus(); }
    else if (d) setN(st.n + Number(d.dataset.d));
    else if (f) { st.from = f.dataset.from; drawFrom(); draw(); }
    else if (code) copyText(code.dataset.code, t('sk.copied', { v: code.dataset.code }));
    else if (e.target.closest('#cvcopy') && st.last) copyText(text(), t('cv.copied'));
    else if (e.target.closest('#cvtodo') && st.made) { m.close(); location.hash = '#/todo' + (st.made.length > 1 ? '' : '?l=' + encodeURIComponent(st.made[0].id)); }
    else if (e.target.closest('#cvtodo') && st.last && !st.busy) createTodo();
  });
  // flèches gauche / droite dans les types de stuff
  w.addEventListener('keydown', e => {
    const c = e.target.closest('[data-cat]'); if (!c || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const all = [...w.querySelectorAll('[data-cat]')], i = all.indexOf(c) + (e.key === 'ArrowRight' ? 1 : -1);
    if (all[i]) { e.preventDefault(); all[i].click(); }
  });
  drawFrom(); draw();
}
