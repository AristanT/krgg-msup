// Arbre tech de la guerre : ce que débloque chaque tier (Scanner tech, Stockpile all, page Admin).
// Catalogue des techs : data/tech.json et img/tech.png, tirés des fichiers du jeu par outils/extraire_tech.py (propriété TechID des objets,
// véhicules et structures ; noms et icônes des objets absents des stockpiles). L'ordre des techs dans l'arbre change à chaque guerre
// (envoyé par le serveur du jeu) : le membre qui enregistre un relevé d'un tier encore vide dit ce qu'il débloque (cases grisées,
// clic = mise en avant, Valider) ; les admins corrigent ou renseignent tous les tiers (page Admin). Seules les techs de la faction du régiment.
// Déblocage d'un tier : premier relevé d'un tier plus haut du même arbre, ou relevé à carré plein (99 %).
// P.KIT : un admin marque la tech « proto » de chaque tier (à gauche du trait dans le jeu : craftable avec un kit prototype pendant la recherche).
// Stockpile all : case « Tech en cours » toujours affichée (tier en cours de recherche de chaque arbre) ; le proto du tier en cours est mis en avant
// en violet dès le début de la recherche ; une fois le tier débloqué, ses objets sont mis en avant 30 h dans les inventaires, même à 0 (à crafter).
import { t, lang, locale, dur } from './i18n.js';
import * as SK from './stock.js';
import { FULL } from './tech.js';

export const TREES = ['armes', 'vehicules'];
export const TREE_IMG = { armes: 'img/tech-armes.png', vehicules: 'img/stock-cat/Vehicles.png' };   // icônes des onglets de l'arbre tech du jeu
export const SOON_PCT = 50, SOON_H = 12, FRESH_H = 30;
export const AHEAD = 3;       // page Admin : au moins le tier en cours + 3 (puis un tier vide de plus tant qu'il reste des techs à placer : topTier)
// P.KIT (tech proto d'un tier) : texte, pastille violette qui clignote et pastille + texte, définis dans js/stock.js
export const { PK, pkDot, pkPill } = SK;
const MAX_PICK = 40;          // techs au plus par tier (comme le script)
const GROUPS = [...SK.CATS, 'none'];   // catégories des stockpiles, puis les techs hors stockpile (construites sur place, grands navires…)
const SV = {
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  hammer: '<svg viewBox="0 0 24 24"><path d="m4 20 9.5-9.5"/><path d="M12 6.5 15.5 3 21 8.5 17.5 12z"/></svg>',
  all: `<svg class="fill" viewBox="0 0 24 24">${[3.5, 9.75, 16].map(y => [3.5, 9.75, 16].map(x => `<rect x="${x}" y="${y}" width="4.5" height="4.5" rx="1"/>`).join('')).join('')}</svg>`
};

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const li = () => ({ en: 0, fr: 1, zh: 2 })[lang()] ?? 0;
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const $ = (s, el = document) => el.querySelector(s);
let ctx = null;   // fonctions de l'app : toast, bindTips
export function init(c) { ctx = c; }
export const tierName = (tree, k) => `T${k} · ${t('tech.tr.' + tree)}`;

/* ---------- catalogue ---------- */
let CAT = null, CP = null;
export function load() {
  if (!CP) CP = Promise.all([fetch('data/tech.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }), SK.catalog()])
    .then(([d, sc]) => { CAT = build(d, sc); return CAT; })
    .catch(e => { CP = null; throw e; });
  return CP;
}
export const ready = () => !!CAT;
function build(d, sc) {
  const byCode = new Map();   // code -> objet du catalogue des stockpiles : la 1re variante (véhicules : hors caisse ; armes : en caisse)
  for (const o of sc.list) if (!byCode.has(o.code)) byCode.set(o.code, o);
  const techs = new Map(), noms = d.noms || {}, icos = d.icones || {};
  let k = 0;
  for (const [id, x] of Object.entries(d.techs || {})) {
    const sp = !!x.n;   // tech sans objet propre (installations tier 2 et 3…) : jamais à crafter
    for (const f of ['W', 'C']) {
      const v = x[f]; if (!v) continue;
      const rep = v.c ? byCode.get(v.c) : null;
      const n = x.n || (rep ? rep.n : noms[v.c]) || [v.c || id, v.c || id, v.c || id];
      const ico = rep ? { s: rep } : x.i !== undefined ? { i: x.i } : v.c && icos[v.c] !== undefined ? { i: icos[v.c] } : null;
      // objets des stockpiles qu'elle débloque (mis en avant dans Stockpile all) ; clé du catalogue : en caisse pour les armes
      const keys = sp ? [] : [...new Set((v.o || []).map(c => byCode.get(c)).filter(Boolean).map(o => o.key))];
      techs.set(f + ':' + id, { id, tree: x.a === 'vehicules' ? 'vehicules' : 'armes', fac: f, code: v.c, items: v.o || [], keys, n, ico, sp,
        g: !sp && rep && GROUPS.includes(rep.cat) ? rep.cat : 'none', ord: rep ? rep.ord : 1e5 + (k++) });
    }
  }
  return { techs, byCode, noms, cols: d.colonnes || 16, jeu: d.jeu };
}
// tech pour une faction (sinon celle de l'autre faction : faction changée en cours de guerre)
export function tech(id, fac) { return CAT ? CAT.techs.get(fac + ':' + id) || CAT.techs.get((fac === 'C' ? 'W' : 'C') + ':' + id) || null : null; }
export const name = e => (e ? e.n[li()] || e.n[0] : '?');
const itemName = c => { const o = CAT.byCode.get(c), n = o ? o.n : CAT.noms[c]; return n ? n[li()] || n[0] : c; };
const groupLabel = g => (g === 'none' ? t('ar.g.none') : SK.catLabel(g));
const groupIcon = g => (g === 'none' ? `<i class="tk-gi" aria-hidden="true">${SV.hammer}</i>` : SK.catIcon(g));
export function icon(e, cls = '') {
  if (e && e.ico && e.ico.s) return SK.itemIcon(e.ico.s, cls);
  if (e && e.ico && e.ico.i !== undefined) { const i = e.ico.i, n = CAT.cols; return `<span class="sk-i tk-x ${cls}" style="--c:${i % n};--r:${Math.floor(i / n)};--n:${n}" aria-hidden="true"></span>`; }
  return `<span class="sk-i none ${cls}" aria-hidden="true"></span>`;
}
// détail d'une tech (info-bulle) : catégorie, pas de craft, ce qu'elle débloque d'autre
export function detail(e) {
  const others = e.items.filter(c => c !== e.code).map(itemName);
  return [groupLabel(e.g) + (e.sp || !e.keys.length ? ' · ' + t('ar.noCraft') : ''), others.length ? t('ar.also', { l: others.join(', ') }) : ''].filter(Boolean).join('\n');
}
// techs d'une faction (et d'un arbre), rangées par catégorie puis dans l'ordre du catalogue des stockpiles
export function list(fac, tree) {
  if (!CAT) return [];
  return [...CAT.techs.values()].filter(e => e.fac === fac && (!tree || e.tree === tree))
    .sort((a, b) => GROUPS.indexOf(a.g) - GROUPS.indexOf(b.g) || a.ord - b.ord || name(a).localeCompare(name(b), locale()));
}
// techs d'un tier en petites cases (nom au survol) ; max : au-delà, « +N » ; proto : en tête, en violet, suivi de « P.KIT »
export function chips(ids, fac, max = 99, proto = '') {
  const L = (ids || []).map(id => tech(id, fac)).filter(Boolean).sort((a, b) => (b.id === proto) - (a.id === proto));
  const shown = L.slice(0, max), more = L.length - shown.length;
  return `<span class="tk-chips">${shown.map(e => { const p = e.id === proto;
    return `<span class="tk-c${e.sp || !e.keys.length ? ' nc' : ''}${p ? ' pk' : ''}" tabindex="0" data-tv="${esc((p ? PK + ' · ' : '') + name(e))}" data-tip="${esc((p ? t('ar.pkChip') + '\n' : '') + detail(e))}" aria-label="${esc((p ? PK + ' · ' : '') + name(e))}">${icon(e)}</span>${p ? pkPill() : ''}`; }).join('')}${more > 0 ? `<span class="tk-more">+${more}</span>` : ''}</span>`;
}

// techs d'un arbre (faction du régiment) placées dans aucun tier de la guerre (une tech rangée par le jeu dans l'autre arbre compte comme placée)
export function unplaced(tiers, fac, tree) {
  const used = new Set((tiers || []).flatMap(x => x.techs));
  return list(fac, tree).filter(e => !used.has(e.id));
}
// page Admin : nombre de tiers affichés pour un arbre. Tant qu'il reste des techs à placer : au moins le tier en cours + AHEAD,
// et toujours un tier vide après le dernier renseigné (les arbres n'ont pas tous le même nombre de tiers : 12 et 13 à la guerre 120).
// Toutes placées : jusqu'au dernier tier renseigné (ou au tier en cours). max au plus.
export function topTier(rows, tiers, fac, tree, max) {
  const st = treeState(rows || [], tree), cur = st ? st.cur : 0;
  const def = Math.max(0, ...(tiers || []).filter(x => x.tree === tree).map(x => x.tier));
  const top = unplaced(tiers, fac, tree).length ? Math.max(cur + AHEAD, AHEAD, def + 1) : Math.max(cur, def);
  return Math.min(max, top);
}

/* ---------- état de l'arbre d'après les relevés ---------- */
// Vitesse et fin estimée (18/12/2026, rejouées heure par heure sur les 117 relevés de la guerre 143) :
// la tech avance au rythme des matériaux livrés par la faction (alu pour Armes, fer puis cuivre pour Véhicules) ; passé le bonus de
// début de guerre, ce rythme change peu d'un tier au suivant. La vitesse mélange donc (moyenne pondérée) :
//  - la pente (moindres carrés) des relevés du tier en cours sur ses WIN_H dernières heures (au moins 2 relevés sur 30 min),
//    qui pèse autant d'heures que ses relevés en couvrent ;
//  - la vitesse moyenne du tier d'avant (pente de tous ses relevés, s'ils couvrent au moins PREV_SPAN h), qui pèse MIX_H heures.
// Au premier relevé d'un tier : vitesse du tier d'avant seule (src 'prev', estimation provisoire, fourchette doublée).
// Fourchette : ± (PM_A + PM_B × heures restantes au dernier relevé) : 83 % des fins réelles de la guerre 143 dedans.
// Avant : pente seule (erreur moyenne 4,7 h, trop tard de 4,5 h en moyenne, rien pendant 11 % du temps) ; maintenant : 2,7 h, sans biais.
// Le bot /tech fait le même calcul (botTech_ de apps-script/Code.gs) : changer les deux ensemble.
export const WIN_H = 48, MIX_H = 12, PREV_SPAN = 3, PM_A = 1, PM_B = 0.15;
function slope(P) {   // pente (moindres carrés) en %/h, jamais négative
  const xs = P.map(x => (x.at - P[0].at) / 36e5), mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = P.reduce((s, x) => s + x.pct, 0) / P.length;
  let nu = 0, de = 0;
  P.forEach((x, i) => { nu += (xs[i] - mx) * (x.pct - my); de += (xs[i] - mx) ** 2; });
  return de ? Math.max(0, nu / de) : 0;
}
// vitesse d'un tier : relevés de ce tier (C, triés) et du tier d'avant (B, triés) ; { rate, src } ('mix', 'cur', 'prev' ; rate null : pas assez de relevés)
export function speed(C, B) {
  const last = C[C.length - 1], P = C.filter(x => x.at >= last.at - WIN_H * 36e5), span = (last.at - P[0].at) / 36e5;
  const obs = P.length >= 2 && span >= 0.5 ? slope(P) : null;
  const bs = B.length >= 2 && (B[B.length - 1].at - B[0].at) / 36e5 >= PREV_SPAN ? slope(B) : 0, prev = bs > 0.1 ? bs : null;
  if (obs !== null && prev) return { rate: (obs * span + prev * MIX_H) / (span + MIX_H), src: 'mix' };
  if (obs !== null) return { rate: obs, src: 'cur' };
  if (prev) return { rate: prev, src: 'prev' };
  return { rate: null, src: '' };
}
// fourchette de la fin estimée (ms) : heures restantes au dernier relevé, doublée si la vitesse vient seulement du tier d'avant
export const margin = (eta, at, src) => Math.max(1, PM_A + PM_B * (eta - at) / 36e5) * (src === 'prev' ? 2 : 1) * 36e5;
// tier en cours (le plus haut relevé), dernier relevé, vitesse (src : d'où elle vient), fin estimée et sa fourchette pm (ms), dernier relevé de chaque tier
export function treeState(rows, tree) {
  const R = rows.filter(x => x.tree === tree).sort((a, b) => a.at - b.at);
  if (!R.length) return null;
  const cur = Math.max(...R.map(x => x.tier)), C = R.filter(x => x.tier === cur), last = C[C.length - 1];
  const { rate, src } = speed(C, R.filter(x => x.tier === cur - 1));
  const eta = rate > 0.01 && last.pct < FULL ? last.at + (FULL - last.pct) / rate * 36e5 : 0;
  const pm = eta ? margin(eta, last.at, src) : 0;
  const tiers = Array.from({ length: cur }, (_, i) => { const L = R.filter(x => x.tier === i + 1); return { k: i + 1, last: L.length ? L[L.length - 1] : null, done: i + 1 < cur }; });
  return { cur, last, rate, src, eta, pm, tiers };
}
// déblocage de chaque tier : premier relevé d'un tier plus haut du même arbre, ou relevé à carré plein ; Map tier -> heure
export function unlocks(rows, tree) {
  const R = rows.filter(x => x.tree === tree).sort((a, b) => a.at - b.at), out = new Map();
  if (!R.length) return out;
  const cur = Math.max(...R.map(x => x.tier));
  for (let k = 1; k <= cur; k++) {
    const up = R.find(x => x.tier > k), full = R.find(x => x.tier === k && x.pct >= FULL - 0.01);
    const at = Math.min(up ? up.at : Infinity, full ? full.at : Infinity);
    if (at < Infinity) out.set(k, at);
  }
  return out;
}
export const tierOf = (tiers, tree, k) => (tiers || []).find(x => x.tree === tree && x.tier === k) || null;
// proto d'un tier (une de ses techs), sinon ''
export const protoOf = x => (x && x.proto && x.techs.includes(x.proto) ? x.proto : '');
function pack(ids, fac) {
  const L = (ids || []).map(id => tech(id, fac)).filter(Boolean);
  return { techs: L, keys: [...new Set(L.flatMap(e => e.keys))], defined: !!(ids && ids.length) };
}
// objets des stockpiles que débloquent ces techs (à crafter)
export const crafts = (ids, fac) => pack(ids, fac).keys;
// tier en cours de recherche d'un arbre : le plus haut relevé, ou le suivant s'il est déjà débloqué (carré plein) ; T1 sans aucun relevé.
// null : arbre fini (toutes ses techs placées et plus rien au-delà du dernier tier renseigné). last : dernier relevé de ce tier (sinon null).
export function researching(rows, tiers, fac, tree) {
  const st = treeState(rows || [], tree), un = unlocks(rows || [], tree);
  const k = !st ? 1 : un.has(st.cur) ? st.cur + 1 : st.cur;
  const top = Math.max(0, ...(tiers || []).filter(x => x.tree === tree).map(x => x.tier));
  if (top && k > top && !unplaced(tiers, fac, tree).length) return null;
  const read = !!st && k === st.cur;
  return { tier: k, last: read ? st.last : null, eta: read ? st.eta : 0, pm: read ? st.pm : 0 };
}
// Stockpile all : tier en cours de recherche de chaque arbre (case « Tech en cours », toujours affichée ; soon : au-delà de 50 % ou fin estimée
// dans moins de 12 h ; pkeys : objets du proto, mis en avant en violet dès le début) et tiers débloqués depuis moins de 30 h (objets à crafter)
export function news(rows, tiers, fac, T) {
  const out = { cur: [], fresh: [] };
  if (!CAT || !rows || !tiers) return out;
  for (const tree of TREES) {
    const un = unlocks(rows, tree), def = k => tierOf(tiers, tree, k), r = researching(rows, tiers, fac, tree);
    if (r) {
      const x = def(r.tier), proto = protoOf(x), pct = r.last ? r.last.pct : 0, left = r.eta ? (r.eta - T) / 36e5 : Infinity;
      out.cur.push({ tree, img: TREE_IMG[tree], tier: r.tier, pct, eta: r.eta, pm: r.pm, left, read: !!r.last, soon: !!r.last && (pct > SOON_PCT || left < SOON_H),
        proto, pkeys: proto ? pack([proto], fac).keys : [], ...pack(x && x.techs, fac) });
    }
    for (const [k, at] of un) if (T >= at && T - at < FRESH_H * 36e5) out.fresh.push({ tree, img: TREE_IMG[tree], tier: k, at, until: at + FRESH_H * 36e5, ...pack((def(k) || {}).techs, fac) });
  }
  return out;
}
// techs déjà placées dans un tier de la guerre : id -> nom du tier (sauf le tier choisi)
export function taken(tiers, tree, k) {
  const m = new Map();
  (tiers || []).forEach(x => { if (x.tree !== tree || x.tier !== k) x.techs.forEach(id => m.set(id, tierName(x.tree, x.tier))); });
  return m;
}

/* ---------- fenêtre : techs d'un tier ----------
   o : { tree, tier, fac, sel (ids déjà choisis), taken (id -> tier qui l'a déjà), admin (peut reprendre une tech placée, vider le tier),
         mode : 'new' (après un relevé : « Plus tard »), 'fill' (tier vide), 'edit' (admin),
         pk (bouton P.KIT sur chaque tech choisie : admins, script à jour), proto (tech proto actuelle) }.
   Résout avec { techs (ids, dans l'ordre du clic), proto (une des techs, ou '') }, ou null si la fenêtre est fermée. */
export function pick(o) {
  return new Promise(resolve => {
    const fac = o.fac === 'C' ? 'C' : 'W', all = list(fac), mine = all.filter(e => e.tree === o.tree);
    const sel = (o.sel || []).filter(id => tech(id, fac)), tk = o.taken || new Map(), had = sel.length > 0;
    const S = { cat: '', q: '', pk: o.pk && sel.includes(o.proto) ? o.proto : '' }, pk0 = S.pk;
    const tip = document.getElementById('vtip'); if (tip) tip.hidden = true;
    const w = document.createElement('div');
    w.className = 'modal';
    w.innerHTML = `<div class="plate mbox sk-m td-b tk-m t-${o.tree}" role="dialog" aria-modal="true" aria-labelledby="tkmt"><div class="in">
      <div class="sk-mh"><h3 id="tkmt"><span class="tk-mt"><img src="${TREE_IMG[o.tree]}" alt=""></span><span>${te('ar.pickT', { t: tierName(o.tree, o.tier) })}</span></h3>
        <button type="button" class="icon-btn" data-x aria-label="${te('sk.close')}">${SV.close}</button></div>
      <p class="note">${te(o.mode === 'edit' ? 'ar.pickNoteA' : 'ar.pickNote', { f: t('fac.' + fac) })}</p>
      <section class="td-sel tk-sel"><h4>${te('ar.sel')} <small id="tkn"></small></h4>${o.pk ? `<p class="note tk-pkh">${pkPill()}<span>${te('ar.pkHint')}</span></p>` : ''}<div id="tksel"></div></section>
      <section class="td-pick"><div class="td-pt"><div class="sk-cats" id="tkc" role="group" aria-label="${te('sk.cats')}"></div>
        <div class="sk-find">${SV.search}<input type="search" id="tkq" placeholder="${te('ar.find')}" aria-label="${te('ar.find')}" autocomplete="off" spellcheck="false"></div></div>
        <div class="sk-grid td-g2 tk-g" id="tkg"></div></section>
      <div class="macts td-bx">${o.mode === 'edit' && had ? `<button type="button" class="btn danger tk-clr" id="tkclr">${te('ar.clear')}</button>` : ''}
        <button type="button" class="btn ghost" data-x>${te(o.mode === 'new' ? 'ar.later' : 'confirm.cancel')}</button>
        <button type="button" class="btn brass" id="tkok">${SV.check}<span>${te(o.mode === 'edit' ? 'ar.save' : 'ar.ok')}</span></button></div></div></div>`;
    document.body.appendChild(w);
    if (ctx && ctx.bindTips) ctx.bindTips(w);
    const done = v => { if (!w.isConnected) return; w.remove(); document.removeEventListener('keydown', key); const tp = document.getElementById('vtip'); if (tp) tp.hidden = true; resolve(v); };
    const key = e => { const top = [...document.querySelectorAll('.modal')].pop() === w; if (e.key === 'Escape' && top) { e.stopImmediatePropagation(); done(null); } };
    document.addEventListener('keydown', key);
    const lock = id => tk.has(id) && !o.admin;   // un membre ne prend pas une tech déjà placée dans un autre tier
    const drawSel = () => {
      $('#tkn', w).textContent = sel.length ? `(${sel.length})` : '';
      $('#tksel', w).innerHTML = sel.length ? `<ul class="td-ll">${sel.map(id => { const e = tech(id, fac), p = id === S.pk;
        return `<li${p ? ' class="pk"' : ''}><span class="td-lc tk-lc">${icon(e)}<span><b>${esc(name(e))}</b><small>${esc(groupLabel(e.g))}${e.tree !== o.tree ? ' · ' + te('tech.tr.' + e.tree) : ''}${tk.has(id) ? ' · ' + te('ar.moved', { t: tk.get(id) }) : ''}</small></span></span>
          ${o.pk ? `<button type="button" class="tk-pkb${p ? ' on' : ''}" data-pk="${esc(id)}" aria-pressed="${p}" title="${te('ar.pkSet')}" aria-label="${esc(PK + ' · ' + name(e))}">${pkDot()}<span>${PK}</span></button>` : ''}
          <button type="button" class="icon-btn" data-rm="${esc(id)}" aria-label="${te('ar.remove', { n: name(e) })}" title="${te('ar.remove', { n: name(e) })}">${SV.close}</button></li>`; }).join('')}</ul>`
        : `<p class="empty">${te('ar.selNone')}</p>`;
      const ok = $('#tkok', w); ok.disabled = !sel.length && o.mode !== 'edit';
      if (o.mode === 'edit') ok.disabled = !sel.length && !had && S.pk === pk0;
    };
    const draw = () => {
      const f = fold(S.q).trim();
      // recherche : aussi dans l'autre arbre (une tech peut changer d'arbre d'une guerre à l'autre)
      const pool = f ? all.filter(e => e.n.some(n => fold(n).includes(f)) || e.items.some(c => fold(itemName(c)).includes(f))) : mine;
      const cats = GROUPS.filter(g => pool.some(e => e.g === g)), cat = cats.includes(S.cat) ? S.cat : '';
      $('#tkc', w).innerHTML = [['', SV.all, t('sk.cat.all')], ...cats.map(g => [g, groupIcon(g), groupLabel(g)])].map(([g, ic, label]) =>
        `<button type="button" data-cat="${g}" class="${g === cat ? 'on' : ''}" aria-pressed="${g === cat}" aria-label="${esc(label)}" title="${esc(label)}">${ic}</button>`).join('')
        + `<span class="sk-catn">${esc(cat ? groupLabel(cat) : t('sk.cat.all'))}</span>`;
      const L = pool.filter(e => !cat || e.g === cat).sort((a, b) => (a.tree !== o.tree) - (b.tree !== o.tree) || GROUPS.indexOf(a.g) - GROUPS.indexOf(b.g) || a.ord - b.ord);
      let g0 = null;
      $('#tkg', w).innerHTML = L.map(e => {
        const on = sel.includes(e.id), off = lock(e.id) && !on, hd = !cat && !f && e.g !== g0 ? `<p class="tk-gh">${groupIcon(e.g)}<span>${esc(groupLabel(e.g))}</span>${e.g === 'none' ? `<small>${te('ar.g.noneT')}</small>` : ''}</p>` : '';
        g0 = e.g;
        const tp = [detail(e), e.tree !== o.tree ? t('ar.other', { t: t('tech.tr.' + e.tree) }) : '', tk.has(e.id) ? t(o.admin ? 'ar.takenA' : 'ar.taken', { t: tk.get(e.id) }) : ''].filter(Boolean).join('\n');
        const p = on && e.id === S.pk;
        return hd + `<button type="button" class="sk-s co-s td-it tk-it${on ? ' in' : ''}${off ? ' off' : ''}${p ? ' pk' : ''}" data-tk="${esc(e.id)}" data-tv="${esc((p ? PK + ' · ' : '') + name(e))}" data-tip="${esc(tp)}"
          aria-pressed="${on}"${off ? ' aria-disabled="true"' : ''} aria-label="${esc((p ? PK + ' · ' : '') + name(e) + ' · ' + tp.split('\n').join(' · '))}">${icon(e)}
          ${on ? `<i class="td-ck">${SV.check}</i>` : ''}${tk.has(e.id) ? `<i class="tk-tb">${esc(tk.get(e.id).split(' ·')[0])}</i>` : ''}${e.tree !== o.tree ? `<img class="tk-ot" src="${TREE_IMG[e.tree]}" alt="">` : ''}${p ? pkPill() : ''}</button>`;
      }).join('') || `<p class="empty">${te('sk.noMatch')}</p>`;
    };
    drawSel(); draw();
    w.addEventListener('click', e => {
      if (e.target.closest('[data-x]')) { done(null); return; }
      const c = e.target.closest('[data-cat]'); if (c) { S.cat = c.dataset.cat; draw(); return; }
      const r = e.target.closest('[data-rm]'); if (r) { sel.splice(sel.indexOf(r.dataset.rm), 1); if (S.pk === r.dataset.rm) S.pk = ''; drawSel(); draw(); return; }
      const pb = e.target.closest('[data-pk]');
      if (pb) { const id = pb.dataset.pk; S.pk = S.pk === id ? '' : id; drawSel(); draw(); const nb = $(`[data-pk="${CSS.escape(id)}"]`, w); if (nb) nb.focus(); return; }
      const b = e.target.closest('[data-tk]');
      if (b) {
        const id = b.dataset.tk, i = sel.indexOf(id);
        if (i >= 0) { sel.splice(i, 1); if (S.pk === id) S.pk = ''; }
        else if (lock(id)) { if (ctx) ctx.toast(t('ar.taken', { t: tk.get(id) })); return; }
        else if (sel.length >= MAX_PICK) { if (ctx) ctx.toast(t('ar.max', { n: MAX_PICK }), 'err'); return; }
        else sel.push(id);
        drawSel(); draw();
        const nb = $(`[data-tk="${CSS.escape(id)}"]`, w); if (nb) nb.focus();
        return;
      }
      if (e.target.closest('#tkclr')) { done({ techs: [], proto: '' }); return; }
      if (e.target.closest('#tkok') && !$('#tkok', w).disabled) done({ techs: sel.slice(), proto: sel.includes(S.pk) ? S.pk : '' });
    });
    const q = $('#tkq', w);
    q.addEventListener('input', () => { S.q = q.value; draw(); });
    if (matchMedia('(hover:hover)').matches) setTimeout(() => q.focus(), 0);   // pas sur téléphone : le clavier cacherait les cases
  });
}
// pour les textes : « dans 5 h 20 » ou « imminent »
export const leftText = left => (left <= 0 ? t('ar.kPast') : t('ar.kIn', { h: dur(left) }));
