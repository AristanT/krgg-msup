// Médailles Foxhole (#/medailles), demande d'Ari du 31 décembre 2026, d'après la présentation qu'il a validée.
// Officiers (admins de Foxhole) : Propositions (pendant la guerre, visibles par eux seulement), Réunion (fin de guerre : accepter ou refuser),
// Annonce (message du bot, puis médailles sur les fiches), Proposer (un joueur, plusieurs, ou tout un salon vocal), Membres, Fiche, Journal (qui
// a ajouté quoi à qui). Un membre ne voit que sa fiche. Données : Worker krgg-api (actions med*, worker/src/medailles.js) ; démo :
// js/medailles-demo.js. Noms, conditions et icônes des 51 médailles : data/medailles.json (outils/medailles.py) ; règles communes avec le
// Worker : js/medcalc.js.
// Chaque vue a un cadre posé une fois (CADRE : ses champs de saisie) et des morceaux redessinés seuls (data-part, DESSIN) : une saisie en cours
// n'est jamais perdue quand les données changent.
import { CONFIG } from './config.js';
import { t, locale, lang } from './i18n.js';
import { call, isMock, snap } from './api.js';
import { mock as demoCall } from './medailles-demo.js';
import { LI, SERVICE, NO_RANK, MAX_REASON, MAX_TO, RANKS, ANN, MAX_MSG, byId, clean, initial, own, missing, annName, annLines } from './medcalc.js';

const sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const SV = {
  plus: sv('<path d="M12 5v14M5 12h14"/>'), x: sv('<path d="M6 6l12 12M18 6 6 18"/>'), check: sv('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),
  search: sv('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>'), edit: sv('<path d="M4 20l.8-4L16 4.800 19.200 8 8 19.200z"/><path d="m13.500 7.300 3.200 3.200"/>'),
  trash: sv('<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 13h9.400l.8-13M10 11v5.500M14 11v5.500"/>'), book: sv('<path d="M12 6.500C10 5 7 4.500 3.500 4.500v14c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-14c-3.500 0-6.500.5-8.500 2zM12 6.500v14"/>'),
  people: sv('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 19.500c.4-3.700 3-5.500 6.500-5.500s6.100 1.800 6.500 5.500M16 5.300a3.500 3.500 0 0 1 0 6.400M18.500 14.600c1.800.8 2.800 2.400 3 4.900"/>'),
  voice: sv('<path d="M4 9.500v5h3.500L12 18V6L7.500 9.500zM15.500 9.500a3.500 3.500 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>'), send: sv('<path d="M4 11.500 20 4l-5.500 16-3-6.500z"/><path d="m11.500 13.500 4-4"/>'),
  undo: sv('<path d="M8 5 4 9l4 4"/><path d="M4 9h9.500a5.500 5.500 0 0 1 0 11H9"/>'), info: sv('<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8h.01"/>'), chev: sv('<path d="m9 5 7 7-7 7"/>'), back: sv('<path d="m15 5-7 7 7 7"/>'),
  medal: sv('<circle cx="12" cy="15.500" r="5"/><path d="M9.200 11.300 5.500 3.500h4L12 8.700l2.500-5.200h4l-3.700 7.800"/>'), ext: sv('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  redo: sv('<path d="M20 11.500A8 8 0 1 0 18.300 17M20 5v6.500h-6.500"/>'), aide: sv('<circle cx="12" cy="12" r="8.500"/><path d="M9.600 9.700a2.400 2.400 0 1 1 3.700 2c-.9.600-1.300 1-1.300 1.900M12 16.400h.01"/>')
};
// pastilles des officiers sans photo : fond, texte
const OC = [['#fd8c26', '#1c1512'], ['#63a9f5', '#0e1a2b'], ['#c4a3ff', '#1a0b38'], ['#ffd447', '#2b1c05'], ['#ff8fb8', '#3a0a1f'], ['#6be3e0', '#06302f'], ['#ff9c90', '#3a0f0a'], ['#d6cdc6', '#1c1512']];
const VUES = ['reunion', 'proposer', 'membres', 'fiche', 'moi', 'journal', 'annonce'];
const BR = [1, 2, 3, 0, 4, 5], FB = [0, 4, 1, 2, 3, SERVICE, 5];   // ordre des branches : proposer, fiche
const PETIT = matchMedia('(max-width:760px)');       // téléphone
// pas la place d'un tableau (téléphone, tablette, petite fenêtre avec le menu ouvert) : des cartes à la place ; relu quand la largeur change
const LARGE = 924, etroit = () => ui.el.clientWidth < LARGE;
const PAGE = 10, SUITE = 20, MAX_M = 12, VOIX = 60e3, REUNION = 12e3;

let ctx = null, ui = null, RO = null;                 // fonctions de l'app ; page affichée : { el, v (vue), a (joueur), adm, on (cadre posé) } ; largeur suivie
let D = null, DJ = null;                              // data/medailles.json
let DATA = null, DP = null, MOI = null, ERR = null;   // propositions et joueurs (officiers), lecture en cours ; sa propre fiche ; dernière panne
let WG = 0, PW = 0, Q = Promise.resolve(), T = 0;     // écritures : nombre, en cours, à la suite ; minuteur de la réunion
let FI = null, JO = null, VO = null, CH = null;       // fiche ouverte, journal, salons vocaux, salons où écrire
const NEUF = () => ({
  tri: 'joueur', off: 0, q: '', war: 0, undo: null,                                              // propositions et réunion ; dernier retrait
  pour: [], med: [], pq: '', mq: '', br: -1, why: '', now: false, add: false, sent: null,       // proposer
  gq: '', gbr: -1, gmed: '', gtri: 'nb', nb: PAGE, haut: 0, avant: '',                            // membres (haut : défilement, avant : vue quittée)
  sel: '', tout: false, joff: 0, jact: '', jq: '', aide: null,                                    // fiche, journal ; mode d'emploi (null : ouvert d'office ou non)
  ann: { ch: '', by: 'j', lang: 'fr', fr: null, en: null, ping: true, war: 0, sent: null, go: false }   // annonce (fr, en : null, message d'office)
});
let V = NEUF();

/* ---------- outils ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const nf = v => garde(Intl.NumberFormat, {}).format(v);
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const $ = (s, el = document) => el.querySelector(s);
const now = () => ctx.now();
// un ou plusieurs : clés « …1 » et « …N » (en français, 0 est au singulier)
const tn = (k, n, v) => t(k + ((lang() === 'fr' ? n < 2 : n === 1) ? '1' : 'N'), { n: nf(n), ...v }), tne = (k, n, v) => esc(tn(k, n, v));
// formats de la langue, gardés : une longue liste en demande des centaines
const FMT = new Map(), garde = (T, o) => { const k = T.name + locale() + JSON.stringify(o); if (!FMT.has(k)) FMT.set(k, new T(locale(), o)); return FMT.get(k); };
const liste = a => garde(Intl.ListFormat, { type: 'conjunction' }).format(a), court = (a, n = 6) => liste(a.length > n ? [...a.slice(0, n - 1), tn('md.nOther', a.length - n + 1)] : a);
const fmt = (ms, o) => { const s = garde(Intl.DateTimeFormat, o).format(ms); return lang() === 'fr' ? s.replace(/^1 /, '1er ') : s; };
const jour = ms => fmt(ms, { day: 'numeric', month: 'short', ...(Math.abs(now() - ms) < 300 * 864e5 ? {} : { year: 'numeric' }) });   // année : seulement si elle manquerait
const jourL = ms => fmt(ms, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), moisL = ms => fmt(ms, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const heure = ms => fmt(ms, { hour: '2-digit', minute: '2-digit' });
const cmp = (a, b) => garde(Intl.Collator, { sensitivity: 'base', numeric: true }).compare(a, b);
const li = () => LI[lang()] || 0;
const med = id => byId(D).get(id) || { id, b: 0, s: [id, id, id], n: [id, id, id], d: ['', '', ''], i: 1e3, k: 0, x: 0 };
const nomM = id => med(id).s[li()], branche = b => D.br[b][1 + li()];
const cite = r => t('md.quote', { x: r });
// nom sous une icône : les mots longs ne se coupent qu'à un trait d'union (Accomplis-se-ment, Débarque-ment)
const coupe = s => esc(s).replace(/(\p{L}{7})ment(?!\p{L})/gu, '$1\u00adment').replace(/(\p{L}{7}s)se\u00ad/u, '$1\u00adse\u00ad');
// icône d'une médaille, dans la planche des cartes ou celle des étoiles ; hauteur : --h
function ico(id, titre) {
  const m = med(id), c = m.k ? 7 : 10;
  return `<i class="md-i ${m.k ? 'e' : 'c'}" style="--c:${m.x % c};--r:${Math.floor(m.x / c)}"${titre ? ` title="${esc(m.s[li()])}"` : ''} aria-hidden="true"></i>`;
}
const errText = x => ctx.errText(x);
const btn = (a, v, html, cls = 'btn', plus = '') => `<button type="button" class="${cls}" data-a="${a}" data-v="${esc(v)}"${plus}>${html}</button>`;
const lien = (h, html, cls = 'btn', plus = '') => `<a class="${cls}" href="#/medailles${h}"${plus}>${html}</a>`;
const puces = (a, titre, on, l) => `<div class="md-chips" role="group" aria-label="${te(titre)}">${l.map(([v, x, n]) => btn(a, v, `${esc(x)}${n === undefined ? '' : `<small>${nf(n)}</small>`}`, 'md-chip', ` aria-pressed="${String(v) === String(on)}"`)).join('')}</div>`;
const seg = (a, titre, on, l) => `<div class="co-seg md-seg" role="group" aria-label="${te(titre)}">${l.map(([v, x]) => btn(a, v, esc(x), v === on ? 'on' : '', ` aria-pressed="${v === on}"`)).join('')}</div>`;
const champ = (i, k, val) => `<label class="sk-find md-q">${SV.search}<span class="sr">${te(k + 'L')}</span><input type="search" data-i="${i}" value="${esc(val)}" placeholder="${te(k)}" autocomplete="off" spellcheck="false"></label>`;

/* ---------- personnes ---------- */
function personne([pid, nom, rank, joined, here, donnees = '', ph = '']) {
  const n = clean(nom), l = own(D, donnees, rank < NO_RANK || donnees ? joined : 0, now());
  return { pid, n, f: fold(n), ini: initial(n), rank, joined, here: !!here, l, has: new Set(donnees.split(' ').filter(Boolean)), c: l.reduce((a, x) => a + x.n, 0), ph };
}
const P = pid => (DATA && DATA.P.get(Number(pid))) || { pid, n: '?', f: '?', ini: '?', rank: NO_RANK, joined: 0, here: false, l: [], has: new Set(), c: 0, ph: '' };
const du = p => p.rank < NO_RANK || p.has.size > 0;   // du régiment, ou déjà médaillé
// grade : nom et couleur de Discord (couleur en entier, 0 : aucune), sinon ceux de js/medcalc.js
const surDiscord = p => ((DATA || MOI || {}).ranks || [])[p.rank] || [];
const couleur = p => p.rank >= NO_RANK ? '#9a918a' : surDiscord(p)[1] ? '#' + Number(surDiscord(p)[1]).toString(16).padStart(6, '0') : RANKS[p.rank][1];
const grade = p => p.rank >= NO_RANK ? `<small class="md-rk">${te(p.here ? 'md.noRank' : 'md.gone')}</small>` : `<small class="md-rk"><i style="background:${couleur(p)}"></i>${esc(surDiscord(p)[0] || RANKS[p.rank][0])}</small>`;
// photo de profil Discord, rendue par le Worker (ph : sa clé ; dans la démo, l'image) ; sans photo, ou si elle ne vient pas (KO), la première lettre
const KO = new Set();
const photo = p => { const u = !p.ph ? '' : p.ph.startsWith('data:') ? p.ph : `${CONFIG.LOGI_API}photo/${p.pid}-${p.ph}.webp`; return u && !KO.has(u) ? `<img class="md-ph" src="${esc(u)}" alt="">` : ''; };
const sansPhoto = e => { const i = e.target; if (i instanceof HTMLImageElement && i.classList.contains('md-ph')) { KO.add(i.getAttribute('src')); i.remove(); } };
const rond = (p, cls = '') => `<span class="md-av${cls}" aria-hidden="true">${esc(p.ini)}${photo(p)}</span>`;
const qui = p => `<div class="md-who">${rond(p)}<span><a href="#/medailles/fiche/${p.pid}">${esc(p.n)}</a>${grade(p)}</span></div>`;
// officier : sa photo ; sinon sa lettre sur une couleur, la même partout (i : sa place dans la liste des officiers)
const pastille = (p, i) => { const c = OC[(i < 0 ? p.pid : i) % OC.length]; return `<i class="md-of" style="background:${c[0]};color:${c[1]}" aria-hidden="true">${esc(p.ini)}${photo(p)}</i>`; };
const off = pid => pastille(P(pid), DATA.offs.indexOf(pid));

/* ---------- données ---------- */
export function init(c) {
  ctx = c;
  document.addEventListener('error', sansPhoto, true);   // photos de cette page et de la page Promotions, fenêtres comprises
  PETIT.addEventListener('change', () => { if (ui) draw(); });
  RO = new ResizeObserver(() => { if (ui && ui.on && $('#md', ui.el).classList.contains('etroit') !== etroit()) draw(); });
}
const json = () => D ? Promise.resolve(D) : DJ || (DJ = fetch('data/medailles.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => (D = j))
  .catch(() => { DJ = null; throw Object.assign(new Error('network'), { code: 'network' }); }));
const api = (a, p = {}) => isMock() ? json().then(() => demoCall(a, p, { D, war: ctx.war() })) : call(a, p);

function poser(d) {
  const P = new Map(d.people.map(x => [x[0], personne(x)]));
  DATA = { t: Date.now(), v: d.v, me: d.me, ranks: d.ranks, ann: d.ann, P, offs: [...P.values()].filter(p => p.rank <= 1).map(p => p.pid).sort((a, b) => a - b),
    props: d.props.map(([id, pid, m, reason, who, at, src, state, war]) => ({ id, pid, m, reason, who, at, src, state, war })).sort((a, b) => a.id - b.id) };
}
// liste des officiers ; force : même si elle vient d'être lue. Une lecture partie avant une écriture est ignorée, puis refaite
function load(force = false) {
  if (!force && DATA && Date.now() - DATA.t < 15e3) return Promise.resolve(DATA);
  if (DP) return DP.g === WG ? DP : DP.then(() => load(true), () => load(true));
  const g = WG, p = Promise.all([json(), api('medList', DATA ? { v: DATA.v } : {})]).then(([, d]) => {
    DP = null;
    if (DATA && (g !== WG || PW)) return DATA;
    if (d.same && DATA) DATA.t = Date.now(); else { poser(d); snap.set('med', d); }
    return DATA;
  }, e => { DP = null; throw e; });
  p.g = g; DP = p;
  return p;
}
const loadMoi = () => Promise.all([json(), api('medMine')]).then(([, d]) => { MOI = d; });
// dernières données gardées dans le navigateur, affichées en attendant le serveur
function prime() {
  const o = snap.get('med');
  if (!o || DATA) return;
  json().then(() => { if (!DATA && ui) { poser(o.d); DATA.t = 0; draw(); } }).catch(() => {});
}
// écriture, l'une après l'autre ; ensuite tout est relu (rien ne change si le serveur est d'accord avec ce qui est affiché)
async function ecrire(a, p) {
  WG++; PW++;
  const r = Q.then(() => api(a, p));
  Q = r.catch(() => {});
  try { return await r; } finally { PW--; }
}
const relire = () => load(true).then(draw).catch(() => {});
// refus : tout est relu, même si le serveur n'a rien changé (ce qui est affiché vient peut-être de la saisie refusée)
const rate = e => { if (DATA) DATA.v = ''; ctx.toast(errText(e), 'err'); };

export function reset() { DATA = null; DP = null; MOI = null; FI = null; JO = null; VO = null; CH = null; ERR = null; V = NEUF(); }

/* ---------- page ---------- */
export function mount(el, vue = '', arg = '') {
  const adm = ctx.isAdmin(), v = !adm ? 'moi' : VUES.includes(vue) ? vue : 'props';
  ui = { el, v, a: arg, adm, on: false };
  el.innerHTML = `<div class="wrap md v-${v}" id="md">${ctx.demoBar()}${adm ? '<div data-part="onglets"></div><div data-part="aide"></div>' : ''}<div id="mdv" class="md-v"><p class="loading">…</p></div></div>`;
  if (!el.dataset.md) { el.dataset.md = '1'; RO.observe(el); el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange); el.addEventListener('submit', onSubmit); el.addEventListener('keydown', onKey); }
  if (adm && !DATA) prime();
  draw(); refresh();
  // réunion : à plusieurs en vocal, les décisions des autres arrivent vite
  if (v === 'reunion') T = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, REUNION);
}
export function unmount() {
  if (ui) { V.avant = ui.v; if (ui.v === 'membres') V.haut = ui.el.scrollTop; }
  if (V.ann.sent) Object.assign(V.ann, { sent: null, fr: null, en: null });
  clearInterval(T); ui = null; V.undo = null; V.sent = null; V.sel = ''; V.add = false; V.aide = null;
}
export function refresh() {
  if (!ui) return Promise.resolve();
  return (ui.adm ? load(true) : loadMoi()).then(() => { ERR = null; draw(); }).catch(x => {
    ERR = x;
    if (ui && !ui.on) $('#mdv', ui.el).innerHTML = `<section class="box"><h3>${te('nav.medals')}</h3><p class="note">${esc(errText(x))}</p>${btn('relire', '', `${SV.redo}<span>${te('md.retry')}</span>`)}</section>`;
  });
}
// morceau de page : redessiné seulement s'il a changé ; le clavier reste sur le même bouton
function part(k, h) {
  const el = ui && $(`[data-part="${k}"]`, ui.el);
  if (!el || el.h === h) return;
  const a = document.activeElement, d = a && a !== el && el.contains(a) ? ['data-a', 'data-v', 'data-i', 'href'].filter(x => a.hasAttribute(x)).map(x => `[${x}="${CSS.escape(a.getAttribute(x))}"]`).join('') : '';
  el.innerHTML = el.h = h;
  const b = d && $(d, el); if (b) b.focus({ preventScroll: true });
}
function draw() {
  if (!ui || !D || !(ui.adm ? DATA : MOI)) return;
  if (!ui.on) { ui.on = true; $('#mdv', ui.el).innerHTML = CADRE[ui.v](); if (ENTREE[ui.v]) ENTREE[ui.v](); }
  $('#md', ui.el).classList.toggle('etroit', etroit());
  if (ui.adm) { part('onglets', onglets()); part('aide', aideOn('med', ui.v, V) ? modeEmploi() : ''); }
  DESSIN[ui.v]();
}
function onglets() {
  const n = new Set(DATA.props.map(x => `${x.war}:${x.pid}:${x.m}`)).size, on = ['membres', 'fiche', 'moi'].includes(ui.v) ? 'membres' : ui.v === 'journal' ? 'journal' : '';
  return avecAide(`<nav class="md-tabs" aria-label="${te('nav.medals')}">${[['', 'md.t.props', n], ['membres', 'md.t.members', medailles().length], ['journal', 'md.t.log']].map(([v, k, c]) =>
    lien(v && '/' + v, `${te(k)}${c === undefined ? '' : `<small>${nf(c)}</small>`}`, '', v === on ? ' aria-current="page"' : '')).join('')}</nav>`, aideOn('med', ui.v, V));
}

const modeEmploi = () => aide([['plus', 'md.h1', 'md.new'], ['people', 'md.h2', 'md.meet'], ['send', 'md.h3']],
  [['setmédailles joueur', 'setmedals player', 'md.hJ'], ['setmédailles vocal', 'setmedals voice', 'md.hV'], ['médailles', 'medals', 'md.hM', 1]]);

/* ---------- mode d'emploi (officiers), ici et sur la page Promotions ---------- */
// ouvert à l'arrivée, sur les propositions, tant que l'officier ne l'a pas fermé une fois (gardé dans le navigateur, par page : med, prom) ; ensuite,
// le bouton « Comment ça marche » à côté des onglets. E : état de la page (E.aide : choix fait pendant cette vue)
const aideOn = (page, vue, E) => { if (E.aide !== null) return E.aide; try { return vue === 'props' && localStorage.getItem('krgg.aide.' + page) !== '0'; } catch (e) { return vue === 'props'; } };
function aideClic(page, vue, E) {
  E.aide = !aideOn(page, vue, E);
  if (!E.aide) try { localStorage.setItem('krgg.aide.' + page, '0'); } catch (e) { /* stockage refusé : fermé pour cette vue */ }
}
const avecAide = (nav, on) => `<div class="md-nav">${nav}${btn('aide', '', `${SV.aide}<span>${te('md.help')}</span>`, 'btn ghost md-ai', ` aria-expanded="${on}"`)}</div>`;
// pas : [icône, titre (son texte : même clé et T), bouton ou onglet cité] ; cmd : commande en français, en anglais, à quoi elle sert, ouverte à tous
const aide = (pas, cmd, ic = SV) => `<section class="box md-aide" aria-label="${te('md.help')}"><div class="md-ah"><h2>${te('md.help')}</h2>${btn('aide', '', SV.x, 'icon-btn', ` aria-label="${te('md.close')}" title="${te('md.close')}"`)}</div>
  <ol class="md-pas">${pas.map(([i, k, b]) => `<li><i aria-hidden="true">${ic[i]}</i><div><h3>${te(k)}</h3><p>${te(k + 'T', { b: b ? t(b) : '' })}</p></div></li>`).join('')}</ol>
  <div class="md-dis"><h3>${te('md.hCmd')}</h3><p>${te('md.hCmdT')}</p><ul>${cmd.map(([fr, en, k, tous]) => `<li><span>${(lang() === 'fr' ? [fr, en] : [en, fr]).map(c => `<code>/${esc(c)}</code>`).join('')}</span><p>${te(k)}</p><small>${te(tous ? 'md.hAll' : 'md.hOff')}</small></li>`).join('')}</ul></div></section>`;

/* ---------- propositions et réunion : même tableau ---------- */
const etat = g => g.l.some(x => x.state === 'yes') ? 'yes' : g.l.some(x => x.state === 'wait') ? 'wait' : 'no';
const guerres = () => [...new Set(DATA.props.map(x => x.war))].sort((a, b) => a - b);
// guerre montrée : celle choisie, sinon la plus ancienne qui a encore des propositions, sinon celle en cours
const guerre = () => { const l = guerres(); return l.includes(V.war) ? V.war : l[0] ?? ctx.war().n; };
// une proposition par joueur et médaille, avec tous les officiers qui l'ont faite
function propositions(war = guerre()) {
  const m = new Map();
  DATA.props.forEach(x => { if (x.war !== war) return; const k = x.pid + ':' + x.m, g = m.get(k); if (g) g.l.push(x); else m.set(k, { k, pid: x.pid, m: x.m, war, l: [x] }); });
  return [...m.values()];
}
const CLE = { joueur: r => r.g.pid, medaille: r => r.g.m, officier: r => r.l[0].who };
function lignes(all) {
  const q = fold(V.q).trim(), ordre = (a, b) => cmp(P(a.g.pid).n, P(b.g.pid).n) || a.g.pid - b.g.pid, parM = (a, b) => med(a.g.m).i - med(b.g.m).i;
  let l = all.filter(g => (!V.off || g.l.some(x => x.who === V.off)) && (!q || fold([P(g.pid).n, ...med(g.m).s, ...g.l.map(x => x.reason)].join(' ')).includes(q)))
    .map(g => ({ g, l: V.off ? g.l.filter(x => x.who === V.off) : g.l }));
  if (V.tri === 'officier') l = l.flatMap(r => [...new Set(r.l.map(x => x.who))].map(o => ({ g: r.g, l: r.l.filter(x => x.who === o) })));
  return l.sort(V.tri === 'medaille' ? (a, b) => parM(a, b) || ordre(a, b) : V.tri === 'officier' ? (a, b) => cmp(P(a.l[0].who).n, P(b.l[0].who).n) || a.l[0].who - b.l[0].who || ordre(a, b) || parM(a, b) : (a, b) => ordre(a, b) || parM(a, b));
}
const quand = x => `${jour(x.at)} · ${heure(x.at)} · ${t(x.src === 'discord' ? 'md.discord' : 'md.site')}`;
const cle = r => r.l.map(x => x.id).join('.');
// raisons : celle de chaque officier, avec son nom s'il y en a plusieurs
function raisons(r) {
  const l = r.l.filter(x => x.reason);
  return !l.length ? `<span class="md-non">${te('md.noWhy')}</span>` : l.map(x => `<span class="md-why">${l.length > 1 ? `<b>${esc(P(x.who).n)}</b> ` : ''}${esc(cite(x.reason))}</span>`).join('');
}
const auteurs = r => [...new Set(r.l.map(x => x.who))];
// une ligne : photos des officiers, leurs noms et la date
const parQui = (photos, texte) => `<small class="md-qd md-pq"><span class="md-ofs">${photos.join('')}</span><span>${esc(texte)}</span></small>`;
// à savoir avant de décider : combien d'officiers la proposent pour ce joueur (k : texte ; aussi pour un grade), et s'il l'a déjà
const fois = (g, k) => { const n = auteurs(g).length; return n > 1 ? `<span class="md-fois">${te(k, { n: nf(n) })}</span>` : ''; };
const marques = g => fois(g, 'md.times') + (P(g.pid).has.has(g.m) ? `<span class="md-deja">${te('md.have')}</span>` : '');
const actes = r => `${btn('modif', cle(r), SV.edit, 'icon-btn', ` aria-label="${te('md.edit')}" title="${te('md.edit')}"`)}${btn('retire', cle(r), SV.trash, 'icon-btn', ` aria-label="${te('md.del')}" title="${te('md.del')}"`)}`;
function decision(r) {
  const s = etat(r.g);
  return `<div class="md-dec" role="group" aria-label="${te('md.c.dec')}">${btn('non', r.g.k, `${SV.x}${te('md.no')}`, 'md-no', ` aria-pressed="${s === 'no'}"`)}${btn('oui', r.g.k, `${SV.check}${te('md.yes')}`, 'md-ok', ` aria-pressed="${s === 'yes'}"`)}</div>`;
}
function tableau(l, reu) {
  const G = CLE[V.tri], h = { joueur: 'P', medaille: 'M', officier: 'O' }[V.tri], W = reu ? [17, 19, 20, 23, 21] : [19, 21, 28, 22, 10];
  return `<div class="md-tw"><table class="md-t"><thead><tr>${['md.c.who', 'md.c.med', 'md.c.why', 'md.c.by'].map((k, i) => `<th scope="col" style="width:${W[i]}%">${te(k)}</th>`).join('')}<th scope="col" style="width:${W[4]}%">${reu ? te('md.c.dec') : `<span class="sr">${te('md.c.act')}</span>`}</th></tr></thead><tbody>${l.map((r, i) => {
    const deb = !i || G(l[i - 1]) !== G(r), fin = i === l.length - 1 || G(l[i + 1]) !== G(r), cache = c => h === c && !deb, p = P(r.g.pid), o = auteurs(r);
    return `<tr class="${fin ? 'fin' : ''}">
      <td>${cache('P') ? `<span class="sr">${esc(p.n)}</span>` : qui(p)}</td>
      <td>${cache('M') ? `<span class="sr">${esc(nomM(r.g.m))}</span><span class="md-mq md-suite">${marques(r.g)}</span>` : `<div class="md-m">${ico(r.g.m)}<span><b>${esc(nomM(r.g.m))}</b><span class="md-mq">${marques(r.g)}</span></span></div>`}</td>
      <td>${raisons(r)}</td>
      <td>${cache('O') ? `<span class="sr">${esc(P(o[0]).n)}</span><small class="md-qd md-suite2">${esc(quand(r.l[0]))}</small>` : `<div class="md-by"><span class="md-ofs">${o.map(off).join('')}</span><span><b>${esc(liste(o.map(x => P(x).n)))}</b><small class="md-qd">${esc(quand(r.l[0]))}</small></span></div>`}</td>
      <td>${reu ? decision(r) : `<div class="md-act">${actes(r)}</div>`}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
// pas la place d'un tableau : une carte par joueur, par médaille ou par officier
function cartes(l, reu) {
  const G = CLE[V.tri], m = new Map();
  l.forEach(r => { const k = G(r); if (m.has(k)) m.get(k).push(r); else m.set(k, [r]); });
  return `<div class="md-cards">${[...m.values()].map(rs => {
    const r0 = rs[0], tete = V.tri === 'joueur' ? qui(P(r0.g.pid)) : V.tri === 'medaille' ? `<div class="md-m">${ico(r0.g.m)}<span><b>${esc(nomM(r0.g.m))}</b></span></div>` : `<div class="md-by">${off(r0.l[0].who)}<span><b>${esc(P(r0.l[0].who).n)}</b></span></div>`;
    return `<section class="md-card"><header>${tete}</header>${rs.map(r => {
      const o = auteurs(r), p = P(r.g.pid);
      return `<div class="md-l">${V.tri === 'medaille' ? rond(p) : `<span class="md-li">${ico(r.g.m)}</span>`}<div class="md-lt"><div class="md-ln"><b>${V.tri === 'medaille' ? `<a href="#/medailles/fiche/${p.pid}">${esc(p.n)}</a>` : esc(nomM(r.g.m))}</b>${V.tri === 'officier' ? `<span class="md-lp">${esc(p.n)}</span>` : ''}${marques(r.g)}</div>${raisons(r)}${V.tri === 'officier' ? `<small class="md-qd">${esc(jour(r.l[0].at))}</small>` : parQui(o.map(off), `${liste(o.map(x => P(x).n))} · ${jour(r.l[0].at)}`)}</div>${reu ? decision(r) : `<div class="md-act">${actes(r)}</div>`}</div>`;
    }).join('')}</section>`;
  }).join('')}</div>`;
}
const tri = () => `<span class="md-lab">${te('md.sort')}</span>${seg('tri', 'md.sort', V.tri, [['joueur', t('md.c.who')], ['medaille', t('md.c.med')], ['officier', t('md.s.off')]])}`;
const choixGuerre = () => { const l = guerres(), w = guerre(); return l.length > 1 ? puces('war', 'md.whichWar', w, l.map(n => [n, t('war.n', { n }), propositions(n).length])) : ''; };
function filtres(all) {
  const m = new Map();
  all.forEach(g => auteurs(g).forEach(o => m.set(o, (m.get(o) || 0) + 1)));
  if (V.off && !m.has(V.off)) V.off = 0;
  return puces('off', 'md.byOff', V.off, [[0, t('md.all'), all.length], ...[...m].sort((a, b) => cmp(P(a[0]).n, P(b[0]).n)).map(([o, n]) => [o, P(o).n, n])]);
}
const rien = k => `<p class="md-rien">${te(k)}</p>`;
function vide() {
  const a = DATA.ann;
  return `<div class="md-vide"><i class="md-vi" aria-hidden="true">${SV.medal}</i><h3>${te('md.emptyT', { n: guerre() })}</h3><p>${te('md.emptyP')}</p>${lien('/proposer', `${SV.plus}<span>${te('md.new')}</span>`, 'btn brass')}
    ${a ? `<p class="md-der">${te('md.last', { w: a.war, m: tn('md.nMed', a.n), p: tn('md.nPl', a.p), c: a.name, d: jour(a.at) })}${/^https:\/\/discord\.com\//.test(a.url || '') ? ` <a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${te('md.see')}${SV.ext}</a>` : ''}</p>` : ''}</div>`;
}
// bandeau après un retrait : annuler, ou dire pourquoi (le commentaire va dans le journal)
function bandeau() {
  const u = V.undo;
  return !u ? '' : `<div class="md-undo" role="status"><span>${esc(u.txt)}</span><form data-form="note"><input data-i="note" maxlength="${MAX_REASON}" placeholder="${te('md.noteP')}" aria-label="${te('md.noteP')}" autocomplete="off"></form>${btn('annule', u.lot, `${SV.undo}${te('md.undo')}`, 'md-blanc')}</div>`;
}
const reste = l => [...new Map(l.filter(r => etat(r.g) === 'wait').map(r => [r.g.k, r.g])).values()];

/* ---------- proposer ---------- */
// « Déjà proposé par … » : o, les autres officiers ; l, pour qui (ici, et sur la page Promotions)
function aussi(o, l, petit) {
  const noms = (a, n) => court([...new Set(a)], n);
  return o.length ? `<small class="md-au">${te(petit ? 'md.alsoS' : 'md.also', { o: noms(o, petit ? 2 : 6), l: noms(l, petit ? 3 : 6) })}</small>` : '';
}
const TB = () => D.m.filter(m => m.b !== SERVICE);
function trouve(q, l, n) {
  const f = fold(q).trim();
  if (!f) return l.slice(0, n);
  const pt = p => p.f.startsWith(f) ? 0 : p.f.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : p.f.includes(f) ? 2 : 9;
  return l.map(p => [pt(p) + (p.here ? 0 : 4), p]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
// joueurs proposés d'office : ceux de la guerre en cours, puis les autres par grade
function joueurs() {
  const tous = DATA.tri || (DATA.tri = [...DATA.P.values()].sort((a, b) => b.here - a.here || a.rank - b.rank || cmp(a.n, b.n))), pris = new Set(V.pour), vus = new Map();
  DATA.props.forEach(x => { if (DATA.P.has(x.pid)) vus.set(x.pid, x.at); });
  return [...[...vus].sort((a, b) => b[1] - a[1]).map(x => P(x[0])), ...tous.filter(p => !vus.has(p.pid))].filter(p => !pris.has(p.pid));
}
const nbMed = p => p.c ? tn('md.nMed', p.c) : t('md.noMed');
function vocal(force = false) {
  if (VO && (VO.busy || (!force && Date.now() - VO.t < VOIX))) return;
  VO = { t: Date.now(), l: VO ? VO.l : null, busy: true, err: '' };
  drawIf('proposer');
  api('medVoix').then(async d => {
    if (DATA && d.l.some(x => x[1].some(p => !DATA.P.has(p)))) await load(true).catch(() => {});   // joueur vu pour la première fois
    VO = { t: Date.now(), l: d.l, busy: false, err: '' };
  }).catch(x => { VO = { t: Date.now(), l: null, busy: false, err: errText(x) }; }).then(() => drawIf('proposer'));
}
const drawIf = v => { if (ui && ui.v === v && ui.on) draw(); };
const aVoix = () => V.pour.length ? VO.l.map(x => x[1].every(p => V.pour.includes(p))) : VO.l.map(() => false);

/* ---------- membres ---------- */
const medailles = () => DATA.med || (DATA.med = [...DATA.P.values()].filter(p => p.c > 0));
const parDate = p => p.joined || Infinity;
function membres() {
  const q = fold(V.gq).trim(), m = V.gmed;
  const l = (q ? [...DATA.P.values()].filter(du) : medailles()).filter(p => (!q || p.f.includes(q)) && (!m || p.has.has(m)))
    .map(p => ({ p, l: V.gbr < 0 ? p.l : p.l.filter(x => x.b === V.gbr) })).filter(x => x.l.length || (q && V.gbr < 0 && !m)).map(x => ({ ...x, c: x.l.reduce((a, y) => a + y.n, 0) }));
  return l.sort({ nb: (a, b) => b.c - a.c || cmp(a.p.n, b.p.n), nom: (a, b) => cmp(a.p.n, b.p.n), date: (a, b) => parDate(a.p) - parDate(b.p) || cmp(a.p.n, b.p.n) }[V.gtri]);
}
const depuis = p => p.joined ? t('md.since', { d: moisL(p.joined) }) : '';

/* ---------- fiche ---------- */
// joueur affiché : { p, g (remises : [gid, m, at, war, who, reason, src]) ou null (en cours de lecture), a (la sienne, vue par un membre) }
function fiche() {
  if (!ui.adm) {
    const x = MOI.p || [0, (ctx.me() || {}).pseudo || '?', NO_RANK, 0, 1], g = MOI.g;
    return { p: personne([...x.slice(0, 5), g.map(y => y[0]).join(' '), x[6]]), g: g.map(y => [0, y[0], y[1], y[2], 0, '', y[3]]).sort((a, b) => b[2] - a[2]), a: true };
  }
  const pid = ui.v === 'moi' ? DATA.me : Number(ui.a), p = P(pid);
  if ((!FI || FI.pid !== pid || FI.v !== DATA.v) && !(FI && FI.busy === pid + DATA.v)) {
    const v = DATA.v;
    FI = { pid, v: FI && FI.pid === pid ? FI.v : '', g: FI && FI.pid === pid ? FI.g : null, busy: pid + v };
    api('medFiche', { pid }).then(d => { if (FI && FI.pid === pid) FI = { pid, v, g: d.g, busy: '' }; }).catch(x => { if (FI && FI.pid === pid) FI = { pid, v, g: FI.g || [], busy: '', err: errText(x) }; }).then(() => { drawIf('fiche'); drawIf('moi'); });
  }
  return { p, g: FI.g, a: false };
}
const manque = (id, p) => missing(D, id, p.has).map(x => x.n === x.of.length ? liste(x.of.map(nomM)) : t('md.among', { n: x.n, l: liste(x.of.map(nomM)) }));
function choisie(p) { return V.sel || (PETIT.matches ? '' : p.l.length ? p.l[0].id : 'militaire'); }
function remises(id, f) {
  if (!f.g) return '<p class="loading">…</p>';
  const l = f.g.filter(x => x[1] === id);
  return l.map(([gid, , at, war, who, reason, src]) => {
    const oter = ui.adm ? btn('reprend', gid, SV.trash, 'icon-btn', ` aria-label="${te('md.takeB')}" title="${te('md.takeB')}"`) : '';
    if (src === 'wiki') return `<div class="md-rm"><p>${te(f.a ? 'md.fromWikiMe' : 'md.fromWiki')}</p>${oter}</div>`;
    return `<div class="md-rm">${ui.adm ? off(who) : ''}<p>${ui.adm ? `<b>${esc(P(who).n)}</b>` : `<b>${te('md.gotOn', { d: jourL(at) })}</b>`}<small>${ui.adm ? esc(jour(at)) + ' · ' : ''}${te('war.n', { n: war })}${src === 'direct' && ui.adm ? ' · ' + te('md.direct') : ''}</small>${reason ? `<span class="md-why">${esc(cite(reason))}</span>` : ''}</p>${oter}</div>`;
  }).join('');
}
function detail(f) {
  const { p } = f, id = choisie(p);
  if (!id) return '';
  const m = med(id), n = (p.l.find(x => x.id === id) || { n: 0 }).n, auto = m.b === SERVICE, l = n ? [] : manque(id, p), att = ui.adm ? DATA.props.filter(x => x.pid === p.pid && x.m === id) : [];
  return `<aside class="md-d" aria-label="${te('md.detail')}"${PETIT.matches ? ' role="dialog"' : ''}>${PETIT.matches ? btn('ferme', '', SV.x, 'icon-btn md-fx', ` aria-label="${te('md.close')}"`) : ''}
    <div class="md-dh">${ico(id)}<div><h3>${esc(m.n[li()])}</h3><span class="md-st${n ? ' ok' : ''}">${te(auto ? 'md.auto' : n ? 'md.got' : 'md.notYet')}${n > 1 ? ` ×${n}` : ''}</span></div></div>
    <p>${esc(m.d[li()] || t('md.serviceD'))}</p>
    ${l.length ? `<p><b class="md-or">${te(f.a ? 'md.missMe' : 'md.miss')}</b>${l.map(x => `<span>${esc(x)}</span>`).join('')}</p>` : ''}
    ${auto ? `<p>${te('md.autoD')}</p>` : m.c && m.c[li()] ? `<p><b>${te('md.how')}</b>${esc(m.c[li()])}</p>` : ''}
    ${n && !auto ? `<div class="md-rs"><b>${te(f.a ? 'md.got' : 'md.givenBy')}</b>${remises(id, f)}</div>` : ''}
    ${att.length ? `<p class="md-att">${SV.info}<span>${te('md.pending', { l: liste([...new Set(att.map(x => P(x.who).n))]), n: att[0].war })}</span></p>` : ''}
    ${ui.adm && !auto ? btn('propose', id, `${SV.plus}<span>${te(n ? 'md.again' : 'md.propose')}</span>`, PETIT.matches ? 'btn brass' : 'btn ghost') : ''}</aside>`;
}
function tuile(m, n, on) {
  const nom = nomM(m.id);
  return btn('sel', m.id, `${ico(m.id)}<span>${coupe(nom)}</span>${n > 1 ? `<em class="md-x">×${n}</em>` : ''}`, `md-tl${n ? '' : ' off'}`, ` aria-pressed="${on}" aria-label="${esc(nom + ', ' + t(n ? 'md.gotA' : 'md.notYetA') + (n > 1 ? ' ×' + n : ''))}"`);
}

/* ---------- journal ---------- */
const FAMILLE = { prop: 'prop', edit: 'prop', give: 'give', off: 'off', take: 'off', yes: 'vote', no: 'vote', ann: 'vote' };
function journal(suite = false) {
  if (JO && JO.busy) return;
  const av = suite && JO && JO.l.length ? JO.l[JO.l.length - 1][0] : 0, v = DATA.v;
  JO = { ...(JO || { l: null, fin: false }), busy: true, err: '', v };
  api('medLog', av ? { avant: av } : {}).then(d => { JO = { l: av ? [...JO.l, ...d.l] : d.l, fin: d.l.length < d.n, busy: false, err: '', v }; })
    .catch(x => { JO = { ...JO, l: JO.l || [], busy: false, err: errText(x) }; }).then(() => drawIf('journal'));
}
// une ligne du journal : { who, act, src, at, ms (médailles), ps (joueurs), quoi, aqui, txt }
function ligne([id, at, who, act, pids, m, reason, src]) {
  const paires = pids.length && Array.isArray(pids[0]), ps = [...new Set(paires ? pids.map(x => x[0]) : pids)], ms = paires ? [...new Set(pids.map(x => x[1]))] : m ? [m] : [];
  const [nj, nm] = act === 'wiki' ? String(reason).split(' ').map(Number) : [0, 0];
  return { id, at, who, act, src, ps, ms, n: pids.length, txt: act === 'wiki' ? `${tn('md.nPl', nj)}, ${tn('md.nMed', nm)}` : reason, cite: act !== 'wiki' && act !== 'ann' };
}

/* ---------- annonce ---------- */
const A = () => V.ann;
const message = l => A()[l] ?? ANN[l].msg(A().war);
const langues = () => A().lang === 'both' ? ['fr', 'en'] : [A().lang];
function acceptees() {
  const l = propositions(A().war).filter(g => etat(g) === 'yes');
  return l.map(g => [g.pid, g.m]);
}
const sig = l => l.map(x => x.join(':')).sort().join(' ');
function salons(force = false) {
  if (CH && (CH.busy || (CH.l && !force))) return;
  CH = { l: null, busy: true, err: '' };
  api('medSalons').then(d => { CH = { l: d.l, busy: false, err: '' }; if (!d.l.some(c => c[0] === A().ch)) A().ch = d.ch; }).catch(x => { CH = { l: null, busy: false, err: errText(x) }; }).then(() => drawIf('annonce'));
}
function apercu(G) {
  const a = A(), lg = langues(), nom = p => P(p).n, gens = new Set(G.map(x => x[0])).size;
  const men = p => a.ping && P(p).here ? `<span class="men">@${esc(nom(p))}</span>` : `<b>${esc(nom(p))}</b>`, dm = m => `<span class="de">${ico(m)}${esc(annName(D, m, a.lang))}</span>`;
  const L = annLines(D, G, a.by, nom);
  return `<div class="md-dc"><div class="ch"><span aria-hidden="true">#</span>${esc(((CH && CH.l || []).find(c => c[0] === a.ch) || ['', t('md.chan')])[1])}</div>
    <div class="dm"><img src="img/krgg-logo-256.webp" alt="" width="40" height="40"><div><p class="dh"><b>KRGG HOME</b><span class="app">APP</span><span>${te('md.today', { h: heure(now()) })}</span></p>
      <div class="dbox"><img class="dband" src="img/medailles/annonce.jpg" alt="" width="1200" height="320">
        ${lg.map(l => `<div><h4>${esc(ANN[l].title(a.war))}</h4><p class="dsub">${esc(ANN[l].sub(G.length, gens))}</p>${message(l).trim() ? `<p>${esc(message(l).trim())}</p>` : ''}</div>`).join('')}
        <hr><div class="dl ${a.by}">${L.map(x => x.ms ? `<p>${men(x.p)}${x.ms.map(dm).join('')}</p>` : `<p><b>${dm(x.m)}</b><span>${x.ps.map(men).join(', ')}</span></p>`).join('')}</div>
        <hr><span class="db">${esc(lg.map(l => ANN[l].mine).join(' / '))}</span></div></div></div></div>`;
}

/* ---------- cadres : posés une fois, avec les champs de saisie ---------- */
const CADRE = {
  props: () => `<section class="box md-c"><div class="md-h"><div class="md-ti"><p>${te('md.vis')}</p><h2 data-part="titre"></h2></div><div class="md-tri" data-part="tri"></div>${lien('/reunion', `${SV.people}<span>${te('md.meet')}</span><span class="court">${te('md.meetB')}</span>`, 'btn ghost md-mt')}</div>
    <div data-part="guerres"></div><div class="md-f"><div data-part="filtres"></div>${champ('q', 'md.find', V.q)}</div><div data-part="liste"></div><div data-part="undo"></div></section>${lien('/proposer', `${SV.plus}<span>${te('md.proposeB')}</span>`, 'btn brass md-fab')}`,
  reunion: () => `<section class="box md-reu"><div data-part="bilan"></div>${lien('/annonce', `${SV.send}<span>${te('md.prepare')}</span>`, 'btn brass')}</section>
    <section class="box md-c"><div class="md-h"><div class="md-ti"><h2>${te('md.t.props')}</h2></div><div class="md-tri" data-part="tri"></div></div>
    <div data-part="guerres"></div><div class="md-f"><div data-part="filtres"></div>${champ('q', 'md.find', V.q)}<div class="md-tout" data-part="tout"></div></div><div data-part="liste"></div></section>`,
  proposer: () => `<div data-part="fait"></div><div class="md-2"><div class="md-g">
      <section class="box md-c"><h2>${te('md.who')}</h2><div data-part="pour"></div><div data-part="voix"></div>
        <div class="md-cherche"><h3 class="md-h3">${te('md.one')}</h3>${champ('pq', 'md.findP', V.pq)}<div data-part="trouves"></div></div></section>
      <section class="box md-c"><label class="md-lb"><span>${te('md.whyT')} <small>${te('md.opt')}</small></span><textarea data-i="why" rows="3" maxlength="${MAX_REASON}" placeholder="${te('md.whyP')}">${esc(V.why)}</textarea></label>
        <div role="radiogroup" aria-label="${te('md.when')}">${[['0', 'md.later'], ['1', 'md.now']].map(([v, k]) => `<label class="md-ra"><input type="radio" name="mdq" data-i="now" value="${v}"${V.now === (v === '1') ? ' checked' : ''}><span><b>${te(k)}</b><small>${te(k + 'T')}</small></span></label>`).join('')}</div></section></div>
      <section class="box md-c md-w"><div class="md-h"><div class="md-ti"><h2>${te('md.which')}</h2></div>${champ('mq', 'md.findM', V.mq)}</div><div data-part="branches"></div><div data-part="cond"></div><div data-part="tuiles"></div></section></div>
    <div class="md-bar" data-part="barre"></div>`,
  membres: () => `<section class="box md-c"><div class="md-h"><div class="md-ti"><p>${te('md.wikiK')}</p><h2 data-part="titre"></h2></div><label class="md-sel"><span>${te('md.has')}</span><span data-part="qui"></span></label><div class="md-tri" data-part="tri"></div></div>
    <div class="md-f">${champ('gq', 'md.findP', V.gq)}<div data-part="branches"></div></div><div data-part="liste"></div><div data-part="plus"></div></section>`,
  fiche: () => `<section class="box md-c md-fi">${ui.adm ? lien('/membres', `${SV.back}${te('md.allM')}`, 'md-ret') : ''}<div data-part="tete"></div><div data-part="undo"></div><div class="md-2f"><div class="md-gr" data-part="grille"></div><div class="md-dp" data-part="detail"></div></div></section>`,
  moi: () => CADRE.fiche(),
  journal: () => `<section class="box md-c"><div class="md-h"><div class="md-ti"><p>${te('md.logK')}</p><h2>${te('md.logT')}</h2></div>${champ('jq', 'md.find', V.jq)}</div><div class="md-f md-f2"><div data-part="filtres"></div><div data-part="actes"></div></div><div data-part="liste"></div><div data-part="plus"></div></section>`,
  annonce: () => `<div class="md-2 md-an"><section class="box md-c md-as"><div>${lien('/reunion', `${SV.back}${te('md.meetB')}`, 'md-ret')}<h2>${te('md.annT')}</h2></div><div data-part="regl"></div>
      <div class="md-ms">${['fr', 'en'].map(l => `<label class="md-lb md-msg" data-l="${l}" hidden><span></span><textarea data-i="msg-${l}" rows="4" maxlength="${MAX_MSG}" lang="${l}"></textarea></label>`).join('')}</div>
      <label class="md-ck"><input type="checkbox" data-i="ping"${A().ping ? ' checked' : ''}><span>${te('md.ping')}</span></label><div data-part="envoi"></div></section>
    <section class="box md-c md-ap"><h2>${te('md.preview')}</h2><div data-part="apercu"></div></section></div>`
};
// à l'ouverture d'une vue
const ENTREE = {
  proposer: () => vocal(),
  membres: () => { const h = V.avant === 'fiche' ? V.haut : 0; if (h) requestAnimationFrame(() => { if (ui && ui.v === 'membres') ui.el.scrollTop = h; }); },
  annonce: () => { A().war = guerre(); salons(); },
  fiche: () => { V.tout = false; }, moi: () => { V.tout = false; }
};

/* ---------- dessin des morceaux ---------- */
function dessinListe(reu) {
  const all = propositions(), l = lignes(all);
  part('tri', tri()); part('guerres', choixGuerre()); part('filtres', all.length ? filtres(all) : '');
  part('liste', !all.length ? vide() : !l.length ? rien('md.none') : etroit() ? cartes(l, reu) : tableau(l, reu));
  $('#md', ui.el).classList.toggle('sans', !all.length);   // rien à trier ni à chercher
  return { all, l };
}
const DESSIN = {
  props() {
    const { all } = dessinListe(false);
    part('titre', tne('md.props', all.length, { w: guerre() })); part('undo', bandeau());
  },
  reunion() {
    const { all, l } = dessinListe(true), n = s => all.filter(g => etat(g) === s).length, a = n('yes'), r = n('no'), T = all.length, w = reste(l).length;
    part('bilan', `<p>${te('md.meetK', { n: guerre() })}</p><h2>${tne('md.decided', a + r, { t: nf(T) })}</h2><div class="md-jauge" aria-hidden="true"><i class="ok" style="width:${T ? 100 * a / T : 0}%"></i><i class="no" style="width:${T ? 100 * r / T : 0}%"></i></div>
      <p class="md-cpt"><span><b class="ok">${nf(a)}</b> ${tne('md.nYes', a)}</span><span><b class="no">${nf(r)}</b> ${tne('md.nNo', r)}</span><span><b>${nf(T - a - r)}</b> ${te('md.nTodo')}</span></p>`);
    part('tout', w > 1 ? btn('tout', '', `${SV.check}<span>${te('md.allYes', { n: nf(w) })}</span>`, 'btn ghost') : '');
  },
  proposer() {
    const W = V.pour.map(P), ms = V.med, N = W.length * ms.length, s = V.sent, petit = PETIT.matches;
    part('fait', s ? `<div class="md-fait" role="status">${SV.check}<span>${esc(s.txt)}</span>${s.lot ? btn('defait', s.lot, te('md.undo'), 'md-creux') : ''}${lien('', te('md.seeProps'), 'md-blanc')}</div>` : '');
    part('pour', `<div class="md-tags">${W.map(p => `<span class="md-tag"><i style="background:${couleur(p)}"></i>${esc(p.n)}${btn('ote', p.pid, SV.x, '', ` aria-label="${te('md.remove', { n: p.n })}"`)}</span>`).join('')}${W.length > 5 ? btn('vide', '', te('md.clear'), 'link') : ''}${!W.length ? `<span class="md-non">${te('md.nobody')}</span>` : ''}${petit && !V.add ? btn('ajoute', '', `${SV.plus}${te('md.c.who')}`, 'md-plus') : ''}</div>`);
    const on = VO && VO.l ? aVoix() : [];
    part('voix', `<h3 class="md-h3">${te('md.voice')}${VO && !VO.busy ? btn('voix', '', SV.redo, 'icon-btn', ` aria-label="${te('md.reload')}" title="${te('md.reload')}"`) : ''}</h3>${!VO || (VO.busy && !VO.l) ? `<p class="md-non">${te('md.voiceWait')}</p>` : VO.err ? `<p class="md-non">${esc(VO.err)}</p>` : !VO.l.length ? `<p class="md-non">${te('md.voiceNo')}</p>`
      : VO.l.map((x, i) => btn('salon', i, `${SV.voice}<span><b>${esc(x[0])} <small>${tne('md.nPl', x[1].length)}</small></b><span>${esc(liste(x[1].map(p => P(p).n)))}</span></span>${on[i] ? SV.check : SV.plus}`, 'md-vo', ` aria-pressed="${on[i]}"`)).join('')}`);
    const c0 = $('.md-cherche', ui.el); if (c0) c0.hidden = petit && !V.add;
    const l = trouve(V.pq, joueurs(), petit ? 4 : 5);
    part('trouves', l.length ? l.map(p => btn('met', p.pid, `${rond(p)}<span><b>${esc(p.n)}</b>${grade(p)}</span><small>${esc(nbMed(p))}</small>${SV.plus}`, 'md-pj')).join('') : rien('md.noPl'));
    part('branches', puces('br', 'md.byBr', V.br, [[-1, t('md.allBr')], ...BR.map(b => [b, branche(b)])]));
    const der = ms.length && med(ms[ms.length - 1]);
    // condition de la dernière choisie ; place toujours prise, pour que les icônes ne bougent pas sous le clic
    const dit = der ? der.s[li()] + t('md.colon') + ((der.c && der.c[li()]) || der.d[li()]) : t('md.condP');
    part('cond', `<p class="md-cond${der ? '' : ' vide'}"${der ? ` title="${esc(dit)}"` : ''}>${SV.info}<span>${esc(dit)}</span></p>`);
    const f = fold(V.mq).trim(), G = BR.filter(b => V.br < 0 || V.br === b).map(b => [b, TB().filter(m => m.b === b && (!f || [...m.s, ...m.n].some(x => fold(x).includes(f))))]).filter(x => x[1].length);
    part('tuiles', G.length ? `<div class="md-gr">${G.map(([b, l2]) => `<section><h3 class="md-h3">${esc(branche(b))}</h3><div>${l2.map(m => {
      const n = W.filter(p => p.has.has(m.id)).length, x = V.med.includes(m.id);
      return btn('med', m.id, `${ico(m.id)}<span>${coupe(m.s[li()])}</span>${n ? `<em>${W.length > 1 ? te('md.nHave', { n: nf(n), t: nf(W.length) }) : te('md.have')}</em>` : ''}`, 'md-tl', ` aria-pressed="${x}"`);
    }).join('')}</div></section>`).join('')}</div>` : rien('md.noM'));
    // déjà proposées par d'autres officiers pendant cette guerre : la sienne s'ajoute
    const autres = V.now ? [] : V.pour.flatMap(p => DATA.props.filter(x => x.pid === p && x.war === ctx.war().n && x.who !== DATA.me && ms.includes(x.m)));
    const deux = W.filter(p => ms.some(m => p.has.has(m))).map(p => p.n), quoi = N ? t('md.for', { m: liste(ms.map(nomM)), l: W.length > 6 ? tn('md.nPl', W.length) : liste(W.map(p => p.n)) }) : t(W.length ? 'md.pickM' : 'md.pickP');
    part('barre', `<p aria-live="polite">${N ? `<b>${tne(V.now ? 'md.nMed' : 'md.nProp', N)}${te('md.colon')}</b>` : ''}${esc(quoi)}${N && deux.length ? `<small>${te(deux.length > 1 ? 'md.haveN' : 'md.have1', { n: nf(deux.length), l: court(deux) })}</small>` : ''}${aussi(autres.map(x => P(x.who).n), autres.map(x => P(x.pid).n + (ms.length > 1 ? ` (${nomM(x.m)})` : '')), petit)}</p>${petit ? '' : lien('', te('md.cancel'), 'btn ghost')}${btn('envoie', '', `${SV.plus}<span>${te(V.now ? 'md.giveB' : 'md.proposeB')}</span>`, 'btn brass', N && !V.go ? '' : ' disabled')}`);
  },
  membres() {
    const l = membres(), b = l.slice(0, V.nb), q = V.gq.trim(), m = V.gmed;
    part('titre', `${tne('md.nMem', l.length)}${m ? te('md.colon') + esc(nomM(m)) : V.gbr >= 0 ? te('md.colon') + esc(branche(V.gbr)) : q ? '' : (lang() === 'zh' ? '' : ' ') + te('md.withOne')}`);
    const c = DATA.cpt || (DATA.cpt = medailles().reduce((a, p) => { p.has.forEach(x => { a[x] = (a[x] || 0) + 1; }); return a; }, {}));
    part('qui', `<select data-i="gmed" aria-label="${te('md.has')}"><option value="">${te('md.any')}</option>${FB.filter(x => x !== SERVICE).map(x => `<optgroup label="${esc(branche(x))}">${D.m.filter(y => y.b === x).map(y => `<option value="${y.id}"${y.id === m ? ' selected' : ''}>${esc(y.s[li()])} (${nf(c[y.id] || 0)})</option>`).join('')}</optgroup>`).join('')}</select>`);
    part('tri', `<span class="md-lab">${te('md.sort')}</span>${seg('gtri', 'md.sort', V.gtri, [['nb', t('md.s.nb')], ['nom', t('md.s.name')], ['date', t('md.s.date')]])}`);
    part('branches', puces('gbr', 'md.byBr', V.gbr, [[-1, t('md.allBr')], ...FB.filter(x => x !== SERVICE).map(x => [x, branche(x)])]));
    const ics = x => `<div class="md-ics" role="img" aria-label="${esc(liste(x.l.map(y => nomM(y.id) + (y.n > 1 ? ' ×' + y.n : ''))) || t('md.noMed'))}">${x.l.map(y => `<span class="${m && m !== y.id ? 'pale' : ''}">${ico(y.id, true)}${y.n > 1 ? `<em class="md-x">×${y.n}</em>` : ''}</span>`).join('') || `<span class="md-non">${te('md.noMed')}</span>`}</div>`;
    const nom = x => `<div class="md-who">${rond(x.p)}<span><a href="#/medailles/fiche/${x.p.pid}">${esc(x.p.n)}</a><small class="md-qd">${esc(x.p.here ? depuis(x.p) : t('md.gone'))}</small></span></div>`;
    part('liste', !b.length ? rien('md.noMem') : etroit() ? `<div class="md-cards">${b.map(x => `<section class="md-card md-cm"><header>${nom(x)}<b class="md-nb">${nf(x.c)}</b></header>${ics(x)}</section>`).join('')}</div>`
      : `<div class="md-tw"><table class="md-t md-tm"><thead><tr><th scope="col" style="width:22%">${te('md.c.who')}</th><th scope="col" style="width:65%">${te('nav.medals')}</th><th scope="col" style="width:7%">${te('md.total')}</th><th scope="col" style="width:6%"><span class="sr">${te('md.card')}</span></th></tr></thead><tbody>${b.map(x => `<tr class="fin"><td>${nom(x)}</td><td>${ics(x)}</td><td><b class="md-nb">${nf(x.c)}</b></td><td>${lien('/fiche/' + x.p.pid, SV.chev, 'icon-btn', ` tabindex="-1" aria-label="${te('md.openCard', { n: x.p.n })}" title="${te('md.card')}"`)}</td></tr>`).join('')}</tbody></table></div>`);
    part('plus', l.length ? `<div class="md-pg"><span>${te('md.nOf', { n: nf(b.length), t: nf(l.length) })}</span>${l.length > b.length ? btn('plus', '', te('md.more', { n: nf(Math.min(SUITE, l.length - b.length)) }), 'btn ghost') : ''}</div>` : '');
  },
  fiche() {
    const f = fiche(), { p } = f, petit = PETIT.matches, serv = p.l.find(x => x.b === SERVICE), n = new Map(p.l.map(x => [x.id, x.n])), sel = choisie(p);
    if (ui.adm && !DATA.P.has(p.pid)) { part('tete', rien('md.unknown')); part('grille', ''); part('detail', ''); return; }
    part('tete', `<div class="md-th">${rond(p, ' g')}<div><h2>${esc(p.n)}</h2><p>${[p.joined && du(p) ? te(petit ? 'md.sinceS' : 'md.sinceL', { d: jourL(p.joined) }) : '', ui.adm && !p.here ? te('md.gone') : ''].filter(Boolean).join(' · ') || grade(p)}</p></div><p class="md-gn"><b>${nf(p.c)}</b>${tne('md.medW', p.c)}</p></div>`);
    const G = FB.map(b => { const l = D.m.filter(m => m.b === b && (b !== SERVICE || (serv && m.id === serv.id))); return { b, l, k: l.filter(m => n.has(m.id)).length }; }).filter(g => g.l.length), abs = G.reduce((a, g) => a + g.l.length - g.k, 0);
    part('grille', `${!p.c && f.a ? `<p class="md-rien">${te('md.none0')}</p>` : ''}${petit && abs ? `<label class="md-tg"><span>${tne('md.showM', abs)}</span><input type="checkbox" data-i="tout"${V.tout ? ' checked' : ''}></label>` : ''}${G.map(g => {
      const l = petit && !V.tout ? g.l.filter(m => n.has(m.id)) : g.l;
      return l.length ? `<section><h3>${esc(branche(g.b))} <small>${te('md.nOf', { n: g.k, t: g.l.length })}</small></h3><div>${l.map(m => tuile(m, n.get(m.id) || 0, m.id === sel)).join('')}</div></section>` : '';
    }).join('')}`);
    part('detail', detail(f)); part('undo', bandeau());
  },
  moi() { DESSIN.fiche(); },
  journal() {
    if (!JO || (!JO.busy && JO.v !== DATA.v)) journal();
    const l = (JO.l || []).map(ligne), q = fold(V.jq).trim(), ofs = [...new Set(l.map(x => x.who))].sort((a, b) => cmp(P(a).n, P(b).n));
    if (V.joff && JO.l && !ofs.includes(V.joff)) V.joff = 0;
    part('filtres', puces('joff', 'md.byOff', V.joff, [[0, t('md.all')], ...ofs.map(o => [o, P(o).n])]));
    part('actes', puces('jact', 'md.byAct', V.jact, [['', t('md.a.all')], ['prop', t('md.a.prop')], ['give', t('md.a.give')], ['off', t('md.a.off')], ['vote', t('md.a.vote')]]));
    const r = l.filter(x => (!V.joff || x.who === V.joff) && (!V.jact || FAMILLE[x.act] === V.jact) && (!q || fold([...x.ps.map(p => P(p).n), ...x.ms.flatMap(m => med(m).s), x.txt].join(' ')).includes(q)));
    const quoi = x => x.act === 'wiki' ? `<div class="md-m"><span class="md-li">${SV.book}</span><span><b>${te('md.allMeds')}</b></span></div>` : x.ms.length === 1 ? `<div class="md-m"><span class="md-li">${ico(x.ms[0])}</span><span><b>${esc(nomM(x.ms[0]))}</b></span></div>` : `<div class="md-m"><span class="md-li">${SV.medal}</span><span><b>${tne(x.act === 'ann' ? 'md.nMed' : 'md.nProp', x.n)}</b></span></div>`;
    const aqui = x => x.act === 'wiki' ? `<b>${te('md.wholeReg')}</b>` : x.ps.length === 1 ? `<a class="md-lk" href="#/medailles/fiche/${x.ps[0]}">${esc(P(x.ps[0]).n)}</a>` : `<b>${tne('md.nPl', x.ps.length)}</b><small>${esc(court(x.ps.map(p => P(p).n), 12))}</small>`;
    const com = x => x.txt ? `<span class="md-why">${esc(x.cite ? cite(x.txt) : x.txt)}</span>` : ['yes', 'no'].includes(x.act) ? '' : `<span class="md-non">${te('md.noCom')}</span>`, verbe = x => `<small class="md-vb ${x.act}">${te('md.v.' + x.act)}</small>`;
    part('liste', JO.err && !(JO.l || []).length ? `<p class="md-rien">${esc(JO.err)}</p>` : !JO.l ? '<p class="loading">…</p>' : !r.length ? rien('md.none2') : etroit()
      ? `<div class="md-cards">${r.map(x => `<section class="md-card md-cj"><div class="md-by">${off(x.who)}<span><b>${esc(P(x.who).n)}</b>${verbe(x)}</span><small class="md-qd">${esc(jour(x.at))} · ${esc(heure(x.at))}</small></div>${quoi(x)}<div class="md-aq">${aqui(x)}</div>${x.txt ? com(x) : ''}</section>`).join('')}</div>`
      : `<div class="md-tw"><table class="md-t md-tj"><thead><tr>${[['md.c.qui', 18], ['md.c.what', 21], ['md.c.to', 23], ['md.c.com', 25], ['md.c.when', 13]].map(([k, w]) => `<th scope="col" style="width:${w}%">${te(k)}</th>`).join('')}</tr></thead><tbody>${r.map(x => `<tr class="fin"><td><div class="md-by">${off(x.who)}<span><b>${esc(P(x.who).n)}</b>${verbe(x)}</span></div></td><td>${quoi(x)}</td><td class="md-aq">${aqui(x)}</td><td>${com(x)}</td><td><span class="md-d1">${esc(jour(x.at))} · ${esc(heure(x.at))}</span><small class="md-qd">${te(x.src === 'discord' ? 'md.discord' : 'md.site')}</small></td></tr>`).join('')}</tbody></table></div>`);
    part('plus', JO.l && !JO.fin ? `<div class="md-pg">${btn('ancien', '', te(JO.busy ? 'md.wait' : 'md.older'), 'btn ghost', JO.busy ? ' disabled' : '')}</div>` : '');
  },
  annonce() {
    const a = A(), G = a.sent ? a.sent.G : acceptees(), all = propositions(a.war), no = all.filter(g => etat(g) === 'no').length, w = all.filter(g => etat(g) === 'wait').length, gens = new Set(G.map(x => x[0])).size;
    const l = CH && CH.l, cats = l ? [...new Set(l.map(c => c[2]))] : [], nom = ((l || []).find(c => c[0] === a.ch) || [])[1];
    $('.md-an', ui.el).classList.toggle('envoye', !!a.sent);
    part('regl', `<div class="md-ch"><span>${te('md.chan')}</span>${!CH || CH.busy ? `<p class="md-non">${te('md.chanWait')}</p>` : CH.err ? `<p class="md-non">${esc(CH.err)}</p>${btn('salons', '', te('md.retry'), 'btn ghost sm')}`
      : `<select data-i="ch" aria-label="${te('md.chan')}">${a.ch ? '' : `<option value="">${te('md.chanP')}</option>`}${cats.map(c => { const o = l.filter(x => x[2] === c).map(x => `<option value="${esc(x[0])}"${x[0] === a.ch ? ' selected' : ''}># ${esc(x[1])}</option>`).join(''); return c ? `<optgroup label="${esc(c)}">${o}</optgroup>` : o; }).join('')}</select>`}</div>
      <div class="md-ch"><span>${te('md.group')}</span>${seg('aby', 'md.group', a.by, [['j', t('md.c.who')], ['m', t('md.c.med')]])}</div><div class="md-ch"><span>${te('md.lang')}</span>${seg('alg', 'md.lang', a.lang, [['fr', t('md.fr')], ['en', t('md.en')], ['both', t('md.both')]])}</div>`);
    ui.el.querySelectorAll('.md-msg').forEach(el => {
      const lg = el.dataset.l, x = $('textarea', el); el.hidden = !langues().includes(lg);
      $('span', el).textContent = t('md.msg') + (a.lang === 'both' ? ` (${t('md.' + lg)})` : '');
      if (x !== document.activeElement && x.value !== message(lg)) x.value = message(lg);
    });
    part('envoi', a.sent ? `<div class="md-fait" role="status">${SV.check}<span>${te('md.sent')}</span>${/^https:\/\/discord\.com\//.test(a.sent.url) ? `<a class="md-blanc" href="${esc(a.sent.url)}" target="_blank" rel="noopener noreferrer">${te('md.see')}</a>` : ''}</div>`
      : !G.length ? `<p>${te('md.annNone')}</p>${lien('/reunion', `${SV.people}<span>${te('md.meet')}</span>`)}`
      : `<p>${tne('md.annGo', G.length, { p: tn('md.nPl', gens) })}${no ? ' ' + tne('md.annNo', no) : ''}${w ? ' ' + tne('md.annWait', w) : ''}</p>${btn('annonce', '', `${SV.send}<span>${a.go ? te('md.sending') : nom ? te('md.sendIn', { c: nom }) : te('md.send')}</span>`, 'btn brass md-go', a.ch && !a.go ? '' : ' disabled')}`);
    part('apercu', G.length ? apercu(G) : rien('md.annEmpty'));
  }
};

/* ---------- actions ---------- */
const props = ids => { const s = new Set(String(ids).split('.').map(Number)); return DATA.props.filter(x => s.has(x.id)); };
const CLIC = {
  relire: () => { $('#mdv', ui.el).innerHTML = '<p class="loading">…</p>'; refresh(); }, aide: () => { aideClic('med', ui.v, V); draw(); focus('aide'); },
  tri: v => { V.tri = v; draw(); }, off: v => { V.off = Number(v); draw(); }, war: v => { V.war = Number(v); V.off = 0; V.undo = null; draw(); },
  modif: v => raison(props(v)),
  async retire(v) {
    const l = props(v); if (!l.length) return;
    const x = l[0], avant = DATA.props, txt = t('md.offOk', { x: P(x.pid).n + ', ' + nomM(x.m) });
    DATA.props = avant.filter(y => !l.includes(y)); V.undo = null; draw();
    try {
      const r = await ecrire('medOff', { ids: l.map(y => y.id) });
      V.undo = { lot: r.lot, txt, note: '' };
    } catch (e) { DATA.props = avant; rate(e); }
    draw(); focus('annule'); relire();
  },
  async annule(v) {
    V.undo = null; draw();
    try { const r = await ecrire('medUndo', { lot: v }); if (!r.n) ctx.toast(t('md.late'), 'err'); } catch (e) { rate(e); }
    relire();
  },
  oui: v => vote([v], 'yes'), non: v => vote([v], 'no'),
  tout: () => { const l = reste(lignes(propositions())); if (l.length) vote(l.map(g => g.k), 'yes', true); },
  // proposer
  met: v => { V.pour.push(Number(v)); champVide('pq'); neuf(); }, ote: v => { V.pour = V.pour.filter(x => x !== Number(v)); neuf(); }, vide: () => { V.pour = []; neuf(); },
  ajoute: () => { V.add = true; draw(); const i = $('[data-i="pq"]', ui.el); if (i) i.focus(); },
  voix: () => vocal(true), med: v => { V.med = V.med.includes(v) ? V.med.filter(x => x !== v) : V.med.length < MAX_M ? [...V.med, v] : (ctx.toast(t('md.maxM', { n: MAX_M }), 'err'), V.med); neuf(); }, br: v => { V.br = Number(v); draw(); },
  salon: v => { const l = VO.l[Number(v)][1], on = l.every(p => V.pour.includes(p)); V.pour = on ? V.pour.filter(p => !l.includes(p)) : [...new Set([...V.pour, ...l])]; neuf(); },
  async envoie() {
    const N = V.pour.length * V.med.length; if (!N || V.go) return;
    if (V.pour.length > MAX_TO) { ctx.toast(t('md.maxP', { n: MAX_TO }), 'err'); return; }
    const p = { to: V.pour, m: V.med, reason: V.why.trim(), now: V.now }, quoi = t('md.for', { m: liste(V.med.map(nomM)), l: V.pour.length > 6 ? tn('md.nPl', V.pour.length) : liste(V.pour.map(x => P(x).n)) });
    V.go = true; draw();
    try {
      const r = await ecrire('medProp', p), neuves = r.n - r.again;
      V.sent = { lot: r.again === r.n ? '' : r.lot, txt: p.now ? tn('md.gaveOk', N, { x: quoi }) : neuves ? tn('md.propOk', neuves, { x: quoi }) + (r.again ? ' ' + tn('md.againOk', r.again) : '') : t('md.againAll') };
      V.pour = []; V.med = []; V.why = ''; V.now = false; V.war = ctx.war().n;
      if (ui && ui.v === 'proposer') { $('[data-i="why"]', ui.el).value = ''; $('[data-i="now"][value="0"]', ui.el).checked = true; champVide('mq'); champVide('pq'); ui.el.scrollTop = 0; }
    } catch (e) { ctx.toast(errText(e), 'err'); }
    V.go = false; draw(); relire();
  },
  async defait(v) { V.sent = null; draw(); try { const r = await ecrire('medUndo', { lot: v }); ctx.toast(t(r.n ? 'md.undone' : 'md.late'), r.n ? 'ok' : 'err'); } catch (e) { ctx.toast(errText(e), 'err'); } relire(); },
  // membres, fiche
  gtri: v => { V.gtri = v; V.nb = PAGE; draw(); }, gbr: v => { V.gbr = Number(v); V.nb = PAGE; draw(); }, plus: () => { V.nb += SUITE; draw(); },
  sel: v => { V.sel = v; draw(); if (PETIT.matches) focus('ferme'); }, ferme: () => { const v = V.sel; V.sel = ''; draw(); focus('sel', v); },
  propose: v => { const p = ui.v === 'moi' ? DATA.me : Number(ui.a); Object.assign(V, { pour: [p], med: [v], why: '', now: false, br: -1, mq: '', pq: '' }); location.hash = '#/medailles/proposer'; },
  async reprend(v) {
    const g = FI && FI.g && FI.g.find(x => x[0] === Number(v)); if (!g) return;
    const p = P(FI.pid), x = p.n + ', ' + nomM(g[1]);
    if (!await ctx.ask({ title: t('md.takeQ'), text: t('md.takeT', { m: nomM(g[1]), n: p.n }), ok: t('md.del'), danger: true })) return;
    try { const r = await ecrire('medTake', { gid: g[0] }); V.undo = { lot: r.lot, txt: t('md.takeOk', { x }), note: '' }; if (PETIT.matches) V.sel = ''; } catch (e) { ctx.toast(errText(e), 'err'); }
    relire();
  },
  joff: v => { V.joff = Number(v); draw(); }, jact: v => { V.jact = v; draw(); }, ancien: () => { journal(true); draw(); },
  // annonce
  aby: v => { A().by = v; draw(); }, alg: v => { A().lang = v; draw(); }, salons: () => { salons(true); draw(); },
  annonce: () => annoncer()
};
const focus = (a, v) => { const b = ui && $(`[data-a="${a}"]${v === undefined ? '' : `[data-v="${CSS.escape(v)}"]`}`, ui.el); if (b && (document.activeElement === document.body || !document.activeElement)) b.focus({ preventScroll: true }); };
const champVide = i => { V[i] = ''; const x = ui && $(`[data-i="${i}"]`, ui.el); if (x) x.value = ''; };
const neuf = () => { V.sent = null; draw(); };

// décision de réunion : affichée tout de suite ; recliquer la même la remet « à décider »
async function vote(cles, v, tous) {
  const s = new Set(cles), l = propositions().filter(g => s.has(g.k)); if (!l.length) return;
  const war = guerre(), w = !tous && etat(l[0]) === v ? 'wait' : v;
  l.forEach(g => g.l.forEach(x => { x.state = w; })); draw();
  try { for (let i = 0; i < l.length; i += 500) await ecrire('medVote', { list: l.slice(i, i + 500).map(g => [g.pid, g.m]), v: w, war }); } catch (e) { rate(e); }
  if (!PW) relire();
}

function fenetre(html) {
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox sk-m md-mb" role="dialog" aria-modal="true"><div class="in">${html}</div></div>`;
  document.body.appendChild(w);
  const ferme = () => { w.remove(); document.removeEventListener('keydown', key); }, key = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); ferme(); } };
  document.addEventListener('keydown', key);
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-close]')) ferme(); });
  return { w, ferme };
}
// raison d'une proposition : la sienne ; celle d'un autre officier reste, la sienne s'ajoute
function raison(l) {
  if (!l.length) return;
  const { pid, m, war } = l[0], tous = DATA.props.filter(x => x.pid === pid && x.m === m && x.war === war), mien = tous.find(x => x.who === DATA.me), autres = tous.filter(x => x.who !== DATA.me);
  const f = fenetre(`<div class="sk-mh"><h3>${te('md.editT')}</h3><button type="button" class="icon-btn" data-close aria-label="${te('md.close')}">${SV.x}</button></div>
    <div class="md-m md-em">${ico(m)}<span><b>${esc(nomM(m))}</b><small>${esc(P(pid).n)}</small></span></div>
    ${autres.map(x => `<p class="md-ea">${off(x.who)}<span><b>${esc(P(x.who).n)}</b> ${x.reason ? esc(cite(x.reason)) : `<span class="md-non">${te('md.noWhy')}</span>`}</span></p>`).join('')}
    <form><label class="field"><span>${te(mien ? 'md.editL' : 'md.editL2')}</span><textarea rows="3" maxlength="${MAX_REASON}" placeholder="${te('md.whyP')}">${esc(mien ? mien.reason : '')}</textarea></label>
    <div class="macts"><button type="button" class="btn ghost" data-close>${te('md.cancel')}</button><button class="btn brass">${te('md.save')}</button></div></form>`);
  const F = $('form', f.w), x = $('textarea', F); x.focus(); x.setSelectionRange(x.value.length, x.value.length);
  F.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('.btn.brass', F); b.disabled = true;
    try { await ecrire('medEdit', { pid, m, war, reason: x.value.trim() }); f.ferme(); ctx.toast(t('md.saved')); } catch (err) { b.disabled = false; ctx.toast(errText(err), 'err'); }
    relire();
  });
}
// commentaire d'un retrait, ajouté après coup
async function note(v) {
  const u = V.undo; if (!u || v === u.note) return;
  u.note = v;
  try { await ecrire('medNote', { lot: u.lot, reason: v }); ctx.toast(t('md.noteOk')); } catch (e) { u.note = ''; ctx.toast(errText(e), 'err'); }
  if (JO) JO.v = '';
}
// envoi de l'annonce : seulement ce que l'officier a sous les yeux ; si une décision a changé entre-temps, il regarde encore
async function annoncer() {
  const a = A(), G = acceptees(), vu = sig(G), nom = ((CH.l || []).find(c => c[0] === a.ch) || [])[1];
  if (!G.length || !nom || a.go) return;
  if (!await ctx.ask({ title: t('md.askT', { c: nom }), text: tn('md.askP', G.length, { p: tn('md.nPl', new Set(G.map(x => x[0])).size) }), ok: t('md.send') })) return;
  a.go = true; draw();
  try {
    let r = null;
    for (let k = 0; !r; k++) {
      await load(true);
      if (sig(acceptees()) !== vu) throw { code: 'med_changed' };
      try { r = await ecrire('medAnn', { war: a.war, ch: a.ch, lang: a.lang, by: a.by, msg: Object.fromEntries(langues().map(l => [l, message(l).trim()])), ping: a.ping, v: DATA.v }); }
      catch (e) { if (e.code !== 'med_changed' || k > 1) throw e; }   // autre chose a changé (une nouvelle proposition) : relu, puis renvoyé
    }
    a.sent = { G, url: r.url || '' };
  } catch (e) { ctx.toast(errText(e), 'err'); }
  a.go = false; draw(); relire();
}

const SAISIE = {
  q: x => { V.q = x.value; draw(); }, pq: x => { V.pq = x.value; draw(); }, mq: x => { V.mq = x.value; draw(); }, why: x => { V.why = x.value; }, now: x => { V.now = x.value === '1'; neuf(); },
  gq: x => { V.gq = x.value; V.nb = PAGE; draw(); }, gmed: x => { V.gmed = x.value; V.nb = PAGE; draw(); }, tout: x => { V.tout = x.checked; draw(); }, jq: x => { V.jq = x.value; draw(); },
  ch: x => { A().ch = x.value; draw(); }, ping: x => { A().ping = x.checked; draw(); }, 'msg-fr': x => { A().fr = x.value; draw(); }, 'msg-en': x => { A().en = x.value; draw(); }
};
function onClick(e) {
  const b = ui && e.target.closest('[data-a]');
  if (b && !b.disabled && CLIC[b.dataset.a]) CLIC[b.dataset.a](b.dataset.v, b);
}
function onInput(e) { const i = e.target.dataset && e.target.dataset.i; if (ui && ui.on && SAISIE[i]) SAISIE[i](e.target); }
function onChange(e) { if (ui && e.target.dataset && e.target.dataset.i === 'note') note(e.target.value.trim()); }
function onSubmit(e) { if (ui && e.target.dataset.form === 'note') { e.preventDefault(); note($('input', e.target).value.trim()); } }
function onKey(e) { if (ui && e.key === 'Escape' && V.sel && PETIT.matches) { e.stopPropagation(); CLIC.ferme(); } }

// partagé avec la page Promotions (js/promotions.js) : mêmes personnes, mêmes dessins, mêmes formats
const donnees = () => D;
export { SV, sv, esc, te, nf, fold, tn, tne, liste, court, fmt, jour, jourL, moisL, heure, cmp, ico, nomM, json, donnees, rond, pastille, parQui, fois, aussi, aide, aideOn, aideClic, avecAide };
