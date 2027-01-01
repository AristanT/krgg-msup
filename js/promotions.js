// Promotions des membres Foxhole (#/promotions), demande d'Ari du 1er janvier 2027, d'après la présentation qu'il a validée.
// Officiers (admins de Foxhole) : Propositions (pendant la guerre, visibles par eux seulement), Réunion (fin de guerre : accepter ou refuser),
// Annonce (message du bot, puis rôles et symboles changés), Nouveaux (1er classe à faire passer Caporal, à tout moment), Proposer (un joueur,
// plusieurs, ou tout un salon vocal), Membres, Fiche, Journal (qui a promu qui). Un membre ne voit que sa fiche. Données : Worker krgg-api
// (actions prom*, worker/src/promotions.js) ; démo : js/promotions-demo.js ; règles communes avec le Worker : js/promcalc.js. Médailles et mise
// en page : js/medailles.js (mêmes personnes). Le bot change une douzaine de rôles par appel : la page demande la suite (suite), le Cron du
// Worker prend le relais si elle se ferme.
// Chaque vue a un cadre posé une fois (CADRE : ses champs de saisie) et des morceaux redessinés seuls (data-part, DESSIN).
import { CONFIG } from './config.js';
import { t, lang } from './i18n.js';
import { call, isMock, snap } from './api.js';
import { mock as demoCall } from './promotions-demo.js';
import { NO_RANK, SERVICE, MAX_REASON, MAX_TO, MAX_MSG, clean, initial, own } from './medcalc.js';
import { GR, TOP, MEMBRE, NOUVEAU, ANN, nomG, symG, nomL, monte, saute, pseudoG, annLines, annCount } from './promcalc.js';
import { SV as MV, sv, esc, te, nf, fold, tn, tne, liste, court, fmt, jour, jourL, moisL, heure, cmp, ico, nomM, json, donnees, rond, pastille, parQui, fois, aussi, aide, aideOn, aideClic, avecAide } from './medailles.js';

const SV = { ...MV,
  to: sv('<path d="M4.500 12h14M13 6.500l5.500 5.500-5.500 5.500"/>'), grade: sv('<path d="m5 9.500 7-5 7 5M5 14.500l7-5 7 5M5 19.500l7-5 7 5"/>'),
  hand: sv('<path d="M7 11.500V6a1.500 1.500 0 0 1 3 0v5M10 10.500V4.500a1.500 1.500 0 0 1 3 0v6M13 10.500V6a1.500 1.500 0 0 1 3 0v6M16 9.500a1.500 1.500 0 0 1 3 0V14c0 4-2.500 6.500-6.500 6.500-3 0-4.500-1.200-6-3.700l-2.300-3.900c-.9-1.700 1-2.900 2.300-1.600L7 12.500"/>'),
  eye: sv('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>'),
  bot: sv('<rect x="4.500" y="8.500" width="15" height="11" rx="3"/><path d="M12 8.500V5M9.500 13.200v1.600M14.500 13.200v1.600M2.500 13v3M21.500 13v3"/><circle cx="12" cy="4" r="1"/>')
};
const VUES = ['reunion', 'nouveaux', 'proposer', 'membres', 'fiche', 'moi', 'journal', 'annonce'];
const ECHELLE = [8, 7, 6, 5, 4, 3, 2];               // grades de l'outil, du plus bas au plus haut
const PETIT = matchMedia('(max-width:760px)');       // téléphone
const LARGE = 924, MATRICE = 1080;                   // largeur d'un tableau ; du tableau des grades de « Proposer », à côté des joueurs
const etroit = () => ui.el.clientWidth < LARGE, tableauG = () => ui.el.clientWidth >= MATRICE, tailles = () => `${etroit()} ${tableauG()}`;
const PAGE = 12, SUITE = 24, VOIX = 60e3, REUNION = 12e3, JOUR = 864e5, RECENT = 30 * JOUR, TROIS = 91 * JOUR;

let ctx = null, ui = null, RO = null;                 // fonctions de l'app ; page affichée : { el, v (vue), a (joueur), adm, on (cadre posé), l (tailles) }
let DATA = null, DP = null, MOI = null, ERR = null;   // joueurs et propositions (officiers), lecture en cours ; sa propre fiche ; dernière panne
let WG = 0, PW = 0, Q = Promise.resolve(), T = 0;     // écritures : nombre, en cours, à la suite ; minuteur
let FI = null, JO = null, VO = null, CH = null;       // fiche ouverte, journal, salons vocaux, salons où écrire
let BOT = null, VB = false, VE = null;                // droits du bot, vérification en cours ; pseudos à changer à la main avant l'annonce
const NEUF = () => ({
  tri: 'grade', off: 0, q: '', war: 0, undo: null,                                // propositions et réunion ; dernier retrait
  nf: '', ntri: 'date', nq: '', nn: PAGE, sel: [], fait: null,                    // nouveaux : filtre, tri, recherche, nombre montré, choisis ; fait : dernière action
  to: [], pq: '', why: '', when: '', edit: 0, add: false, go: false,              // proposer : [[pid, grade]] ; when : '' (d'office), now ou later ; edit : proposition modifiée
  mg: 0, mtri: 'anc', mq: '', mn: PAGE, haut: 0, avant: '',                       // membres (haut : défilement, avant : vue quittée)
  joff: 0, jact: '', jq: '', aide: null,                                          // journal ; mode d'emploi (null : ouvert d'office ou non)
  ann: { ch: '', lang: 'fr', fr: null, en: null, ping: true, nv: true, war: 0, sent: null, go: false }   // annonce (fr, en : null, message d'office)
});
let V = NEUF();

/* ---------- outils ---------- */
const $ = (s, el = document) => el.querySelector(s), now = () => ctx.now(), errText = x => ctx.errText(x), cite = r => t('md.quote', { x: r });
const jourX = ms => fmt(ms, { day: 'numeric', month: 'long', year: 'numeric' }), jourC = ms => fmt(ms, { day: 'numeric', month: 'short', year: 'numeric' }), moisC = ms => fmt(ms, { month: 'short', year: 'numeric', timeZone: 'UTC' });
const btn = (a, v, html, cls = 'btn', plus = '') => `<button type="button" class="${cls}" data-a="${a}" data-v="${esc(v)}"${plus}>${html}</button>`;
const lien = (h, html, cls = 'btn', plus = '') => `<a class="${cls}" href="#/promotions${h}"${plus}>${html}</a>`;
const puces = (a, titre, on, l) => `<div class="md-chips" role="group" aria-label="${te(titre)}">${l.map(([v, x, n]) => btn(a, v, `${esc(x)}${n === undefined ? '' : `<small>${nf(n)}</small>`}`, 'md-chip', ` aria-pressed="${String(v) === String(on)}"`)).join('')}</div>`;
const seg = (a, titre, on, l) => `<div class="co-seg md-seg" role="group" aria-label="${te(titre)}">${l.map(([v, x]) => btn(a, v, esc(x), v === on ? 'on' : '', ` aria-pressed="${v === on}"`)).join('')}</div>`;
const trier = (a, on, l) => `<span class="md-lab">${te('md.sort')}</span>${seg(a, 'md.sort', on, l)}`;
const champ = (i, k, val) => `<label class="sk-find md-q">${SV.search}<span class="sr">${te(k + 'L')}</span><input type="search" data-i="${i}" value="${esc(val)}" placeholder="${te(k)}" autocomplete="off" spellcheck="false"></label>`;
const rien = k => `<p class="md-rien">${te(k)}</p>`;
// drapeau d'un grade
const drap = (r, px, cls = '') => GR[r] ? `<img class="pm-d ${cls}" src="img/grades/${GR[r][0]}.svg" alt="" width="${px}" height="${px}" loading="lazy">` : '';
// temps passé depuis une date : jours, puis mois, puis ans
function duree(ms) { const j = Math.max(0, Math.floor((now() - ms) / JOUR)); return j < 31 ? tn('pm.d', j) : j < 730 ? tn('pm.m', Math.round(j / 30.44)) : tn('pm.y', Math.floor(j / 365.25)); }

/* ---------- personnes ---------- */
function personne([pid, nom, rank, joined, here, meds = '', since = 0, ph = '']) {
  const n = clean(nom), l = own(donnees(), meds, rank < NO_RANK || meds ? joined : 0, now());
  return { pid, brut: nom, n, f: fold(n), ini: initial(n), rank, joined, here: !!here, l, c: l.reduce((a, x) => a + x.n, 0), g: l.filter(x => x.b !== SERVICE), since, ph };
}
const P = pid => (DATA && DATA.P.get(Number(pid))) || { pid, brut: '?', n: '?', f: '?', ini: '?', rank: NO_RANK, joined: 0, here: false, l: [], c: 0, g: [], since: 0, ph: '' };
const nbMed = p => p.c ? tn('md.nMed', p.c) : t('md.noMed');
const mini = p => `<span class="pm-nm" title="${esc(nbMed(p))}">${SV.medal}<span aria-hidden="true">${nf(p.c)}</span><span class="sr">${esc(nbMed(p))}</span></span>`;
const grade = (r, px = 18) => r < NO_RANK ? `<small class="pm-g">${drap(r, px)}${esc(nomG(r))}</small>` : `<small class="pm-g">${te('md.noRank')}</small>`;
const fiche_ = p => `#/promotions/fiche/${p.pid}`;
const qui = (p, bas) => `<div class="md-who">${rond(p)}<span><span class="pm-n"><a href="${fiche_(p)}">${esc(p.n)}</a>${mini(p)}</span>${bas}</span></div>`;
const arrivee = p => p.joined ? `<small class="md-qd">${te('md.since', { d: moisC(p.joined) })}</small>` : '';
// officier : même photo ou même pastille que sur la page Médailles ; 0 : Discord
const off = pid => pid ? pastille(P(pid), DATA.offs.indexOf(pid)) : '<i class="md-of pm-of0" aria-hidden="true">#</i>';
const estMembre = p => p.here && p.rank >= TOP && p.rank <= MEMBRE, estNouveau = p => p.here && p.rank === NOUVEAU;
const membres = () => DATA.mb || (DATA.mb = [...DATA.P.values()].filter(estMembre)), nouveaux = () => DATA.nv || (DATA.nv = [...DATA.P.values()].filter(estNouveau));
// depuis quand ce grade : date notée par l'outil, sinon « avant le … » (jour de mise en place), sinon l'arrivée pour un nouveau
function depuisG(p) {
  const d = p.since || (p.rank === NOUVEAU ? p.joined : 0);
  return d ? [jourC(d), duree(d)] : p.joined && p.joined < DATA.t0 ? [t('pm.before', { d: jourC(DATA.t0) }), ''] : ['—', ''];
}
const rangA = p => p.since ? 1e15 + p.since : p.joined || 1e14;     // ancienneté dans le grade : sans date d'abord

/* ---------- données ---------- */
export function init(c) {
  ctx = c;
  PETIT.addEventListener('change', () => { if (ui) draw(); });
  RO = new ResizeObserver(() => { if (ui && ui.on && ui.l !== tailles()) draw(); });
}
const api = (a, p = {}) => isMock() ? json().then(() => demoCall(a, p, { war: ctx.war() })) : call(a, p);

function poser(d) {
  const P = new Map(d.people.map(x => [x[0], personne(x)]));
  DATA = { t: Date.now(), v: d.v, me: d.me, ann: d.ann, t0: Number(d.t0) || 0, P, offs: [...P.values()].filter(p => p.rank <= 1).map(p => p.pid).sort((a, b) => a - b),
    props: d.props.map(([id, pid, r, reason, who, at, src, state, war, dby]) => ({ id, pid, r, reason, who, at, src, state, war, dby })).sort((a, b) => a.id - b.id),
    news: d.news, jobs: d.jobs };
  if (d.bot) BOT = d.bot;
}
// liste des officiers ; force : même si elle vient d'être lue. Une lecture partie avant une écriture est ignorée, puis refaite
function load(force = false) {
  if (!force && DATA && Date.now() - DATA.t < 15e3) return Promise.resolve(DATA);
  if (DP) return DP.g === WG ? DP : DP.then(() => load(true), () => load(true));
  const g = WG, p = Promise.all([json(), api('promList', DATA ? { v: DATA.v } : {})]).then(([, d]) => {
    DP = null;
    if (DATA && (g !== WG || PW)) return DATA;
    if (d.same && DATA) { DATA.t = Date.now(); if (d.bot) BOT = d.bot; } else { poser(d); snap.set('prom', d); }
    return DATA;
  }, e => { DP = null; throw e; });
  p.g = g; DP = p;
  return p;
}
const loadMoi = () => Promise.all([json(), api('promMine')]).then(([, d]) => { MOI = d; });
// dernières données gardées dans le navigateur, affichées en attendant le serveur
function prime() {
  const o = snap.get('prom');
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
const rate = e => { if (DATA) DATA.v = ''; if (e.code === 'prom_rights') verifier(); ctx.toast(errText(e), 'err'); };
// le bot a-t-il ses droits sur Discord ? force : sans attendre (le Worker garde sa réponse dix minutes)
const botOk = () => !!(BOT && BOT.ok);
function verifier(force = false) {
  if (VB) return;
  VB = true; if (force) draw();
  api('promDroits', force ? { force: 1 } : {}).then(d => { BOT = d; if (force) ctx.toast(t(d.ok ? 'pm.botYes' : 'pm.botNo'), d.ok ? 'ok' : 'err'); }).catch(e => { if (force) ctx.toast(errText(e), 'err'); }).then(() => { VB = false; if (ui) draw(); });
}

export function reset() { DATA = null; DP = null; MOI = null; FI = null; JO = null; VO = null; CH = null; ERR = null; BOT = null; VE = null; V = NEUF(); }

/* ---------- page ---------- */
export function mount(el, vue = '', arg = '') {
  const adm = ctx.isAdmin(), v = !adm ? 'moi' : VUES.includes(vue) ? vue : 'props';
  ui = { el, v, a: arg, adm, on: false };
  el.innerHTML = `<div class="wrap md pm v-${v}" id="pm">${ctx.demoBar()}${adm ? '<div data-part="onglets"></div><div data-part="bot"></div><div data-part="main"></div><div data-part="aide"></div>' : ''}<div id="pmv" class="md-v"><p class="loading">…</p></div></div>`;
  if (!el.dataset.pm) { el.dataset.pm = '1'; RO.observe(el); el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange); el.addEventListener('submit', onSubmit); }
  if (adm && !DATA) prime();
  draw(); refresh();
  if (adm && !botOk()) verifier();
  // réunion : à plusieurs en vocal, les décisions des autres arrivent vite ; nouveaux : qui est en vocal, chaque minute
  if (v === 'reunion') T = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, REUNION);
  if (v === 'nouveaux') T = setInterval(() => { if (document.visibilityState === 'visible') vocal(); }, VOIX);
}
export function unmount() {
  if (ui) { V.avant = ui.v; if (ui.v === 'membres') V.haut = ui.el.scrollTop; if (ui.v === 'proposer') V.edit = 0; }
  if (V.ann.sent && !V.ann.go) Object.assign(V.ann, { sent: null, fr: null, en: null });
  clearInterval(T); ui = null; V.undo = null; V.add = false; V.aide = null;
  if (V.fait && !V.fait.left) V.fait = null;
}
export function refresh() {
  if (!ui) return Promise.resolve();
  return (ui.adm ? load(true) : loadMoi()).then(() => { ERR = null; draw(); }).catch(x => {
    ERR = x;
    if (ui && !ui.on) $('#pmv', ui.el).innerHTML = `<section class="box"><h3>${te('nav.promos')}</h3><p class="note">${esc(errText(x))}</p>${btn('relire', '', `${SV.redo}<span>${te('md.retry')}</span>`)}</section>`;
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
  if (!ui || !donnees() || !(ui.adm ? DATA : MOI)) return;
  if (!ui.on) { ui.on = true; $('#pmv', ui.el).innerHTML = CADRE[ui.v](); if (ENTREE[ui.v]) ENTREE[ui.v](); }
  $('#pm', ui.el).classList.toggle('etroit', etroit()); ui.l = tailles();
  if (ui.adm) { part('onglets', onglets()); part('bot', ['membres', 'fiche', 'moi', 'journal'].includes(ui.v) ? '' : panneauBot()); part('main', ['', 'props', 'nouveaux', 'membres'].includes(ui.v) ? aLaMain() : ''); part('aide', aideOn('prom', ui.v, V) ? modeEmploi() : ''); }
  DESSIN[ui.v]();
}
const drawIf = v => { if (ui && ui.v === v && ui.on) draw(); };
function onglets() {
  const on = ['fiche', 'moi'].includes(ui.v) ? 'membres' : ['membres', 'journal', 'nouveaux'].includes(ui.v) ? ui.v : '';
  return avecAide(`<nav class="md-tabs" aria-label="${te('nav.promos')}">${[['', 'md.t.props', new Set(DATA.props.map(x => `${x.war}:${x.pid}:${x.r}`)).size], ['nouveaux', 'pm.t.news', nouveaux().length], ['membres', 'md.t.members', membres().length], ['journal', 'md.t.log']].map(([v, k, c]) =>
    lien(v && '/' + v, `${te(k)}${c === undefined ? '' : `<small>${nf(c)}</small>`}`, '', v === on ? ' aria-current="page"' : '')).join('')}</nav>`, aideOn('prom', ui.v, V));
}
const modeEmploi = () => aide([['grade', 'pm.h1', 'pm.t.news'], ['plus', 'pm.h2', 'pm.new'], ['people', 'pm.h3', 'md.meet'], ['send', 'pm.h4']],
  [['setpromotion joueur', 'setpromotion player', 'pm.hJ'], ['setpromotion vocal', 'setpromotion voice', 'pm.hV']], SV);
// étapes à faire une fois sur Discord : sans ces droits, le bot ne peut rien changer. Le lien lui crée son rôle (permissions : gérer les rôles,
// 1 << 28, et les pseudos, 1 << 27), même s'il est déjà sur le serveur ; reste à le placer au-dessus d'Adjudant-chef
const DROITS = `https://discord.com/oauth2/authorize?client_id=${CONFIG.DISCORD_ID}&scope=bot+applications.commands&permissions=402653184&guild_id=815567975603109909&disable_guild_select=true`;
function panneauBot() {
  if (!BOT || (BOT.ok && BOT.noms)) return '';
  const E = [[BOT.roles && BOT.noms, 'pm.bot1'], [BOT.haut, 'pm.bot2']];
  return `<section class="pm-bot"><span class="pm-ic" aria-hidden="true">${SV.bot}</span><div><h3>${te(BOT.ok ? 'pm.botN' : 'pm.botT')}</h3><p>${te(BOT.ok ? 'pm.botNP' : 'pm.botP')}</p>
    <ol>${E.map(([ok, k]) => `<li class="${ok ? 'ok' : ''}">${ok ? SV.check : ''}<span>${te(k)}</span></li>`).join('')}</ol></div><div class="pm-botb">${E[0][0] ? '' : `<a class="btn" href="${DROITS}" target="_blank" rel="noopener">${te('pm.botGo')}</a>`}${btn('verifie', '', te(VB ? 'md.wait' : 'pm.check'), 'btn ghost', VB ? ' disabled' : '')}</div></section>`;
}
// ce que Discord a refusé au bot : pseudos à changer à la main (la ligne part toute seule une fois le symbole changé), rôles pas changés
function aLaMain() {
  const vu = new Set(), H = [], E = [];
  [...DATA.jobs].reverse().forEach(([pid, b, st]) => { if (st === 'wait' || vu.has(pid)) return; vu.add(pid); const p = P(pid); if (!p.here) return; if (st === 'hand' && p.rank === b && pseudoG(p.brut, b) !== p.brut) H.push(p); if (st === 'err' && p.rank > b) E.push([p, b]); });
  return `${H.length ? `<p class="pm-main">${SV.hand}<span>${te('pm.hand', { l: liste(H.map(p => `${p.n} (${symG(p.rank)})`)) })}<small>${tne('pm.handT', H.length)}</small></span></p>` : ''}${E.length ? `<p class="pm-main">${SV.info}<span>${te('pm.fail', { l: liste(E.map(([p, b]) => `${p.n} (${nomG(b)})`)) })}</span>${botOk() ? btn('reessaie', E.map(([p, b]) => p.pid + ':' + b).join('.'), te('md.retry'), 'btn ghost') : ''}</p>` : ''}`;
}

/* ---------- propositions et réunion : même tableau ---------- */
const etat = g => g.l.some(x => x.state === 'yes') ? 'yes' : g.l.some(x => x.state === 'wait') ? 'wait' : 'no';
const guerres = () => [...new Set(DATA.props.map(x => x.war))].sort((a, b) => a - b);
// guerre montrée : celle choisie, sinon la plus ancienne qui a encore des propositions, sinon celle en cours
const guerre = () => { const l = guerres(); return l.includes(V.war) ? V.war : l[0] ?? ctx.war().n; };
// une proposition par joueur et grade, avec tous les officiers qui l'ont faite
function propositions(war = guerre()) {
  const m = new Map();
  DATA.props.forEach(x => { if (x.war !== war) return; const k = x.pid + ':' + x.r, g = m.get(k); if (g) g.l.push(x); else m.set(k, { k, pid: x.pid, r: x.r, war, l: [x] }); });
  return [...m.values()];
}
// proposition en cours d'un joueur : le grade que le plus d'officiers demandent, puis le plus proche du sien
const mieux = l => [...l].sort((a, b) => b.l.length - a.l.length || b.r - a.r)[0];
function propDe(pid) {
  if (!DATA.pp) { DATA.pp = new Map(); guerres().forEach(w => propositions(w).forEach(g => { if (etat(g) !== 'no') DATA.pp.set(g.pid, [...(DATA.pp.get(g.pid) || []), g]); })); DATA.pp.forEach((l, k) => DATA.pp.set(k, mieux(l))); }
  return DATA.pp.get(pid);
}
const enCours = pid => DATA.jobs.some(j => j[0] === pid && j[2] === 'wait');
const auteurs = r => [...new Set(r.l.map(x => x.who))];
const CLE = { joueur: r => r.g.pid, grade: r => r.g.r, officier: r => r.l[0].who };
function lignes(all) {
  const q = fold(V.q).trim(), ordre = (a, b) => cmp(P(a.g.pid).n, P(b.g.pid).n) || a.g.pid - b.g.pid, parG = (a, b) => a.g.r - b.g.r;
  let l = all.filter(g => (!V.off || g.l.some(x => x.who === V.off)) && (!q || fold([P(g.pid).n, nomL(g.r), nomG(P(g.pid).rank), ...g.l.map(x => x.reason)].join(' ')).includes(q)))
    .map(g => ({ g, l: V.off ? g.l.filter(x => x.who === V.off) : g.l }));
  if (V.tri === 'officier') l = l.flatMap(r => auteurs(r).map(o => ({ g: r.g, l: r.l.filter(x => x.who === o) })));
  return l.sort(V.tri === 'joueur' ? (a, b) => ordre(a, b) || parG(a, b) : V.tri === 'officier' ? (a, b) => cmp(P(a.l[0].who).n, P(b.l[0].who).n) || a.l[0].who - b.l[0].who || parG(a, b) || ordre(a, b) : (a, b) => parG(a, b) || ordre(a, b));
}
const ORIGINE = { discord: 'md.discord', gdoc: 'pm.gdoc' }, origine = x => ORIGINE[x.src] || 'md.site';   // gdoc : ancienne liste, reprise le 1er janvier 2027
const quand = (x, reu) => [jour(x.at), heure(x.at), !reu && t(origine(x))].filter(Boolean).join(' · ');
const cle = r => r.l.map(x => x.id).join('.');
function raisons(r) {
  const l = r.l.filter(x => x.reason);
  return !l.length ? `<span class="md-non">${te('md.noWhy')}</span>` : l.map(x => `<span class="md-why">${l.length > 1 ? `<b>${esc(P(x.who).n)}</b> ` : ''}${esc(cite(x.reason))}</span>`).join('');
}
// à savoir avant de décider : combien d'officiers proposent ce grade, grades sautés, ou grade obtenu il y a peu
function marques(p, g) {
  const s = p.rank < NO_RANK ? saute(p.rank, g.r) : 0, x = s > 0 ? tn('pm.skip', s) : p.since && p.rank < NOUVEAU && now() - p.since < RECENT ? t('pm.recent', { d: jour(p.since) }) : '';
  return `<span class="md-mq">${fois(g, 'pm.times')}${x ? `<span class="md-deja">${esc(x)}</span>` : ''}</span>`;
}
const passage = (p, g) => { const a = esc(p.rank < NO_RANK ? nomG(p.rank) : t('md.noRank')); return `<div class="pm-pa">${drap(p.rank, 28)}${SV.to}${drap(g.r, 42)}<span><b>${esc(nomL(g.r))}</b><small>${te('pm.today', { g: a }).replace(a, `<span class="pm-un">${a}</span>`)}</small>${marques(p, g)}</span></div>`; };
const actes = r => `${r.g.war === ctx.war().n ? btn('modif', cle(r), SV.edit, 'icon-btn', ` aria-label="${te('pm.editN', { n: P(r.g.pid).n })}" title="${te('pm.edit')}"`) : ''}${btn('retire', cle(r), SV.trash, 'icon-btn', ` aria-label="${te('pm.delN', { n: P(r.g.pid).n })}" title="${te('md.del')}"`)}`;
function decision(r) {
  const s = etat(r.g);
  return `<div class="md-dec" role="group" aria-label="${te('md.c.dec')}">${btn('non', r.g.k, `${SV.x}${te('md.no')}`, 'md-no', ` aria-pressed="${s === 'no'}"`)}${btn('oui', r.g.k, `${SV.check}${te('md.yes')}`, 'md-ok', ` aria-pressed="${s === 'yes'}"`)}</div>`;
}
function tableau(l, reu) {
  const s = reu && !tableauG(), W = s ? ['21%', '29%', 'auto', '216px'] : reu ? ['17%', '24%', 'auto', '18%', '216px'] : ['19%', '27%', '24%', '21%', '9%'];   // réunion : deux boutons ; s : serré, qui propose va sous la raison
  const K = ['md.c.who', 'pm.c.prom', 'md.c.why', ...(s ? [] : ['md.c.by'])].map(te).concat(reu ? te('md.c.dec') : `<span class="sr">${te('md.c.act')}</span>`);
  return `<div class="md-tw"><table class="md-t pm-t"><thead><tr>${K.map((h, i) => `<th scope="col" style="width:${W[i]}">${h}</th>`).join('')}</tr></thead><tbody>${l.map(r => {
    const p = P(r.g.pid), o = auteurs(r), n = liste(o.map(x => P(x).n)), d = quand(r.l[0], reu);
    return `<tr class="fin"><td>${qui(p, arrivee(p))}</td><td>${passage(p, r.g)}</td><td>${raisons(r)}${s ? parQui(o.map(off), `${n} · ${d}`) : ''}</td>
      ${s ? '' : `<td><div class="md-by"><span class="md-ofs">${o.map(off).join('')}</span><span><b>${esc(n)}</b><small class="md-qd">${esc(d)}</small></span></div></td>`}
      <td>${reu ? decision(r) : `<div class="md-act">${actes(r)}</div>`}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
// pas la place d'un tableau : une carte par grade, par joueur ou par officier
function cartes(l, reu) {
  const m = new Map();
  l.forEach(r => { const k = CLE[V.tri](r); if (m.has(k)) m.get(k).push(r); else m.set(k, [r]); });
  return `<div class="md-cards">${[...m.values()].map(rs => {
    const r0 = rs[0], tete = V.tri === 'joueur' ? qui(P(r0.g.pid), grade(P(r0.g.pid).rank)) : V.tri === 'grade' ? `<div class="pm-gt">${drap(r0.g.r, 42)}<h3>${esc(nomG(r0.g.r))} <small>${symG(r0.g.r)}</small></h3></div>` : `<div class="md-by">${off(r0.l[0].who)}<span><b>${esc(P(r0.l[0].who).n)}</b></span></div>`;
    return `<section class="md-card"><header>${tete}</header>${rs.map(r => {
      const o = auteurs(r), p = P(r.g.pid), vers = V.tri === 'grade' ? '' : `<span class="pm-vers">${drap(r.g.r, 22)}<b>${esc(nomL(r.g.r))}</b></span>`;
      return `<div class="md-l">${V.tri === 'joueur' ? '' : rond(p)}<div class="md-lt"><div class="md-ln">${V.tri === 'joueur' ? vers : `<b><a href="${fiche_(p)}">${esc(p.n)}</a></b>${grade(p.rank)}`}</div>${V.tri === 'officier' ? vers : ''}${marques(p, r.g)}${raisons(r)}${V.tri === 'officier' ? `<small class="md-qd">${esc(jour(r.l[0].at))}</small>` : parQui(o.map(off), `${liste(o.map(x => P(x).n))} · ${jour(r.l[0].at)}`)}</div>${reu ? decision(r) : `<div class="md-act">${actes(r)}</div>`}</div>`;
    }).join('')}</section>`;
  }).join('')}</div>`;
}
const choixGuerre = () => { const l = guerres(), w = guerre(); return l.length > 1 ? puces('war', 'md.whichWar', w, l.map(n => [n, t('war.n', { n }), propositions(n).length])) : ''; };
function filtres(all) {
  const m = new Map();
  all.forEach(g => auteurs(g).forEach(o => m.set(o, (m.get(o) || 0) + 1)));
  if (V.off && !m.has(V.off)) V.off = 0;
  return puces('off', 'md.byOff', V.off, [[0, t('md.all'), all.length], ...[...m].sort((a, b) => cmp(P(a[0]).n, P(b[0]).n)).map(([o, n]) => [o, P(o).n, n])]);
}
const surDiscord = url => /^https:\/\/discord\.com\//.test(url || '') ? ` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${te('md.see')}${SV.ext}</a>` : '';
function vide() {
  const a = DATA.ann;
  return `<div class="md-vide"><i class="md-vi" aria-hidden="true">${SV.grade}</i><h3>${te('pm.emptyT', { n: guerre() })}</h3><p>${te('pm.emptyP')}</p>${lien('/proposer', `${SV.plus}<span>${te('pm.new')}</span>`, 'btn brass')}
    ${a ? `<p class="md-der">${te('pm.last', { w: a.war, l: dits(a.n, a.c), c: a.name, d: jour(a.at) })}${surDiscord(a.url)}</p>` : ''}</div>`;
}
const dits = (n, c) => liste([n && tn('pm.nProm', n), c && tn('pm.nNew', c)].filter(Boolean));
// bandeau après un retrait : annuler, ou dire pourquoi (le commentaire va dans le journal)
function bandeau() {
  const u = V.undo;
  return !u ? '' : `<div class="md-undo" role="status"><span>${esc(u.txt)}</span><form data-form="note"><input data-i="note" maxlength="${MAX_REASON}" placeholder="${te('md.noteP')}" aria-label="${te('md.noteP')}" autocomplete="off"></form>${btn('annule', u.lot, `${SV.undo}${te('md.undo')}`, 'md-blanc')}</div>`;
}
// propositions encore à décider parmi celles montrées : une par joueur
function reste(l) {
  const m = new Map(), pris = new Set(propositions().filter(g => etat(g) === 'yes').map(g => g.pid));
  l.forEach(({ g }) => { if (etat(g) === 'wait' && !pris.has(g.pid)) m.set(g.pid, [...new Set([...(m.get(g.pid) || []), g])]); });
  return [...m.values()].map(mieux);
}

/* ---------- action faite : ce que le bot a changé, et la suite ---------- */
// f = { vue, r (bilan), lot, dit (bilan -> texte), undo } ; rôles pas encore changés : demandés par petits paquets, même si la vue change
async function suivre(f, r) {
  f.r = r; f.left = r.left; V.fait = f; draw();
  for (let n = 0; f.r.left && n < 90; n++) {
    await new Promise(x => setTimeout(x, f.r.stop === 'pris' ? 3000 : 1000));
    try { f.r = await ecrire('promSuite', { lot: f.r.lot }); } catch (e) { if (n > 4) break; continue; }
    f.left = f.r.left;
    if (f.r.stop === 'droits') { rate({ code: 'prom_rights' }); break; }
    draw();
  }
  f.left = 0; draw(); relire();
}
// bandeau violet : ce qui est fait, ce qui reste, ce que Discord a refusé
function fait(vue) {
  const f = V.fait;
  if (!f || f.vue !== vue) return '';
  const r = f.r, l = ids => court(ids.map(p => P(p).n)), plus = r ? [r.left && f.left ? t('pm.doing', { n: nf(r.n - r.left - r.no.length), t: nf(r.n) }) : '', r.hand.length ? t('pm.handS', { l: l(r.hand) }) : r.left || !r.ok ? '' : t('pm.done'), r.no.length ? t('pm.noS', { l: l(r.no.map(x => x[0])) }) : '', r.left && !f.left ? t('pm.cron') : ''].filter(Boolean) : [];
  return `<div class="md-fait" role="status">${SV.check}<span>${esc(f.txt(r))}${plus.map(x => `<small>${esc(x)}</small>`).join('')}</span>${f.lot && !f.left ? btn('defait', f.lot, `${SV.undo}${te('md.undo')}`, f.vers ? 'md-creux' : 'md-blanc') : ''}${f.vers ? lien(f.vers[0], te(f.vers[1]), 'md-blanc') : ''}${btn('ferme', '', SV.x, 'icon-btn pm-fx', ` aria-label="${te('md.close')}"`)}</div>`;
}
// promouvoir tout de suite : l = [[pid, grade]] ; vue : où montrer le résultat
async function promouvoir(l, reason, vue) {
  const r = await ecrire('promNow', { to: l, reason }), noms = ids => court(ids.map(([p, g]) => vue === 'nouveaux' ? P(p).n : P(p).n + ' ' + nomG(g)));
  const f = { vue, lot: r.lot, vers: vue === 'proposer' ? ['/journal', 'pm.seeLog'] : null,
    txt: b => { const no = new Set(b.no.map(x => x[0])), ok = l.filter(x => !no.has(x[0])); return !ok.length ? t('pm.nothing') : vue === 'nouveaux' ? tn('pm.nowCpl', ok.length, { l: noms(ok) }) : tn('pm.nowOk', ok.length, { l: noms(ok) }); } };
  suivre(f, r).catch(e => rate(e));
}

/* ---------- nouveaux ---------- */
function vocal(force = false) {
  if (VO && (VO.busy || (!force && Date.now() - VO.t < VOIX - 2e3))) return;
  VO = { t: Date.now(), l: VO ? VO.l : null, busy: true, err: '' };
  if (ui && ui.v === 'proposer') drawIf('proposer');
  api('promVoix').then(async d => {
    if (DATA && d.l.some(x => x[1].some(p => !DATA.P.has(p)))) await load(true).catch(() => {});   // joueur vu pour la première fois
    VO = { t: Date.now(), l: d.l, busy: false, err: '' };
  }).catch(x => { VO = { t: Date.now(), l: null, busy: false, err: errText(x) }; }).then(() => { drawIf('proposer'); drawIf('nouveaux'); });
}
const salonDe = pid => ((VO && VO.l || []).find(x => x[1].includes(pid)) || [''])[0];
const FN = { '': () => true, voc: p => !!salonDe(p.pid), med: p => p.g.length > 0, mois: p => p.joined && now() - p.joined > TROIS };
function listeN() {
  const q = fold(V.nq).trim(), date = p => p.joined || Infinity;
  return nouveaux().filter(p => FN[V.nf](p) && (!q || p.f.includes(q))).sort({ date: (a, b) => date(a) - date(b) || cmp(a.n, b.n), med: (a, b) => b.g.length - a.g.length || date(a) - date(b), nom: (a, b) => cmp(a.n, b.n) }[V.ntri]);
}
const choisis = () => V.sel.filter(x => estNouveau(P(x)) && !enCours(x));
const icones = (p, n) => p.g.length ? `<span class="pm-ics" role="img" aria-label="${esc(liste(p.g.map(x => nomM(x.id))))}">${p.g.slice(0, n).map(x => ico(x.id, true)).join('')}${p.g.length > n ? `<small>+${nf(p.g.length - n)}</small>` : ''}</span>` : '';
const voix = p => { const s = salonDe(p.pid); return s ? `<span class="pm-vc">${SV.voice}${esc(s)}</span>` : ''; };
// (médailles données par les officiers seulement : celles de service suivent la date d'arrivée, déjà affichée)
// ce qu'on peut faire pour un joueur : proposer le grade suivant, voir sa proposition, attendre le bot
function acte(p, vite) {
  const g = propDe(p.pid), r = p.rank - 1;
  if (enCours(p.pid)) return `<span class="pm-top">${te('pm.busy')}</span>`;
  if (g) return lien('', `${drap(g.r, 24)}<span>${te('pm.proposed', { g: nomG(g.r) })}</span>`, 'pm-prop');
  if (p.rank === TOP) return `<span class="pm-top">${te('pm.top')}</span>`;
  if (!monte(p.rank)) return '';
  const nom = esc(t(vite ? 'pm.passN' : 'pm.proposeN', { n: p.n, g: nomG(r) }));
  return btn(vite ? 'passe' : 'propose', p.pid, `${drap(r, 24)}<span>${te(vite ? 'pm.pass' : 'pm.propose', { g: nomG(r) })}</span>`, 'btn ghost pm-a', ` aria-label="${nom}"${vite && !botOk() ? ' disabled' : ''}`);
}

/* ---------- proposer ---------- */
function trouve(q, l, n) {
  const f = fold(q).trim();
  if (!f) return l.slice(0, n);
  const pt = p => p.f.startsWith(f) ? 0 : p.f.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(f)) ? 1 : p.f.includes(f) ? 2 : 9;
  return l.map(p => [pt(p), p]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
// joueurs à choisir : ceux déjà en proposition d'abord, puis par grade ; avec une recherche, ceux qui ne peuvent pas monter aussi (et pourquoi)
function joueurs() {
  const pris = new Set(V.to.map(x => x[0])), l = DATA.tri || (DATA.tri = [...DATA.P.values()].filter(p => p.here).sort((a, b) => a.rank - b.rank || cmp(a.n, b.n)));
  return l.filter(p => !pris.has(p.pid) && (monte(p.rank) || V.pq.trim())).sort((a, b) => monte(b.rank) - monte(a.rank) || (propDe(b.pid) ? 1 : 0) - (propDe(a.pid) ? 1 : 0));
}
const pourquoi = p => t(p.rank === TOP ? 'pm.top' : p.rank < TOP ? 'pm.byVote' : 'md.noRank');
const met = l => { const pris = new Set(V.to.map(x => x[0])); V.to = [...V.to, ...l.filter(p => !pris.has(p) && monte(P(p).rank)).map(p => [p, P(p).rank - 1])]; };
const maintenant = () => botOk() && (V.when ? V.when === 'now' : V.to.length > 0 && V.to.every(([p]) => P(p).rank === NOUVEAU));
function caseG(p, r, i) {
  if (i > p.rank) return '<span class="pm-pt" aria-hidden="true"></span>';
  if (i === p.rank) return `<span class="pm-ac">${drap(i, 36)}<small>${te('pm.current')}</small></span>`;
  return btn('grade', p.pid + ':' + i, drap(i, 38), `pm-gr${i > r ? ' av' : ''}`, ` aria-pressed="${i === r}" aria-label="${esc(p.n + ', ' + nomG(i))}" title="${esc(nomL(i))}"`);
}
function matrice() {
  const W = V.to.map(([pid, r]) => [P(pid), r]), ote = p => btn('ote', p.pid, SV.x, 'icon-btn', ` aria-label="${te('md.remove', { n: p.n })}" title="${te('md.del')}"`), saut = (p, r) => saute(p.rank, r) > 0 ? `<span class="md-deja">${tne('pm.skip', saute(p.rank, r))}</span>` : '';
  if (!W.length) return rien('md.nobody');
  return tableauG() ? `<div class="md-tw"><table class="md-t pm-mx"><thead><tr><th scope="col" style="width:28%">${te('md.c.who')}</th>${ECHELLE.map(i => `<th scope="col">${esc(nomG(i))}</th>`).join('')}</tr></thead><tbody>${W.map(([p, r]) =>
    `<tr class="fin"><td><div class="md-who">${rond(p)}<span><b>${esc(p.n)}</b>${saut(p, r)}</span>${ote(p)}</div></td>${ECHELLE.map(i => `<td>${caseG(p, r, i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<div class="pm-mc">${W.map(([p, r]) => `<section><div class="md-who">${rond(p)}<span><b>${esc(p.n)}</b><small class="pm-g">${esc(nomG(p.rank))} ${SV.to} <b>${esc(nomL(r))}</b></small>${saut(p, r)}</span>${ote(p)}</div><div class="pm-7">${ECHELLE.map(i => caseG(p, r, i)).join('')}</div></section>`).join('')}</div>`;
}

/* ---------- fiche ---------- */
// joueur affiché : { p, h (grades obtenus : [hid, a, b, at, war, who, reason, src]) ou null (en cours de lecture), a (la sienne, vue par un membre) }
function fiche() {
  if (!ui.adm) {
    const x = MOI.p || [0, (ctx.me() || {}).pseudo || '?', NO_RANK, 0, 1, ''], h = MOI.h;
    return { p: { ...personne(x), since: (h.find(y => y[1] === x[2]) || [])[2] || 0 }, h: h.map(y => [0, y[0], y[1], y[2], y[3], 0, '', '']), a: true };
  }
  const pid = ui.v === 'moi' ? DATA.me : Number(ui.a), p = P(pid);
  if ((!FI || FI.pid !== pid || FI.v !== DATA.v) && !(FI && FI.busy === pid + DATA.v)) {
    const v = DATA.v;
    FI = { pid, v: FI && FI.pid === pid ? FI.v : '', h: FI && FI.pid === pid ? FI.h : null, busy: pid + v };
    api('promFiche', { pid }).then(d => { if (FI && FI.pid === pid) FI = { pid, v, h: d.h, busy: '' }; }).catch(x => { if (FI && FI.pid === pid) FI = { pid, v, h: FI.h || [], busy: '', err: errText(x) }; }).then(() => { drawIf('fiche'); drawIf('moi'); });
  }
  return { p, h: FI.h, a: false };
}
const t0 = () => ui.adm ? DATA.t0 : Number(MOI.t0) || 0;
const sansDate = p => p.rank === NOUVEAU && p.joined ? jourL(p.joined) : p.joined && p.joined < t0() ? t('pm.before', { d: jourX(t0()) }) : '';
const par = ([, , , , war, who, , src]) => !ui.adm ? '' : src === 'main' ? t('pm.byHand') : who ? P(who).n + (src === 'reunion' ? ', ' + t('pm.byMeet', { n: war }) : '') : '';
// parcours : les 7 grades côte à côte ; au téléphone, une échelle du plus haut au plus bas, avec les dates
function parcours(f) {
  const { p } = f, h = f.h || [], g = ui.adm ? propDe(p.pid) : null, etatG = i => i === p.rank ? 'now' : i > p.rank ? 'past' : g && g.r === i ? 'pr' : 'fut';
  if (!etroit()) return `<ol class="pm-ech" aria-label="${te('pm.path')}">${ECHELLE.map(i => { const s = etatG(i); return `<li class="${s}">${drap(i, 70)}<b>${esc(nomG(i))}</b><span>${s === 'fut' ? '&nbsp;' : te({ now: 'pm.currentL', past: 'pm.past', pr: 'pm.prop' }[s])}</span></li>`; }).join('')}</ol>`;
  return `<ol class="pm-ev" aria-label="${te('pm.path')}">${[...ECHELLE].reverse().map(i => {
    const s = etatG(i), e = h.find(x => x[2] === i), fin = h.find(x => x[1] === i), deb = e ? e[3] : 0, l = [];
    if (s === 'pr') l.push(t('pm.propBy', { l: liste(auteurs(g).map(x => P(x).n)), d: jour(g.l[0].at) }), ...g.l.filter(x => x.reason).map(x => cite(x.reason)));
    if (s === 'now') l.push(e ? ui.adm && e[5] ? t('pm.fromBy', { d: jourX(deb), l: P(e[5]).n }) : t('pm.from', { d: jourX(deb) }) : sansDate(p) && (p.rank === NOUVEAU ? t('pm.from', { d: sansDate(p) }) : sansDate(p)), e && ui.adm && e[6] ? cite(e[6]) : '');
    if (s === 'past' && (deb || i === NOUVEAU) && fin) l.push(t('pm.range', { a: deb ? jourX(deb) : jourL(p.joined), b: jourX(fin[3]) }));
    return `<li class="${s}">${drap(i, s === 'fut' ? 40 : 50)}<span><b>${esc(nomG(i))} <small>${symG(i)}</small></b>${l.filter(Boolean).map((x, k) => `<span class="${k ? 'r' : ''}">${esc(x)}</span>`).join('')}</span></li>`;
  }).join('')}</ol>`;
}
function historique(f) {
  const { p, h } = f, L = [], g = ui.adm ? DATA.props.filter(x => x.pid === p.pid && x.state !== 'no').sort((a, b) => b.at - a.at) : [], m = new Map();
  if (!h) return '<p class="loading">…</p>';
  const rang = (d, r, titre, raison, qui, chip = '') => L.push(`<div class="pm-h"><span>${esc(d)}</span>${drap(r, 36)}<p><b>${esc(titre)}</b>${raison ? `<span>${esc(raison)}</span>` : ''}${qui ? `<small>${esc(qui)}</small>` : ''}</p>${chip ? `<em>${te(chip)}</em>` : ''}</div>`);
  g.forEach(x => m.set(x.r, [...(m.get(x.r) || []), x]));
  m.forEach((l, r) => rang(jourX(l[0].at), r, t('pm.hProp', { g: nomL(r) }), l.filter(x => x.reason).map(x => cite(x.reason)).join(' '), liste([...new Set(l.map(x => P(x.who).n))]), l.some(x => x.state === 'yes') ? 'pm.accepted' : 'pm.waits'));
  h.forEach(x => rang(jourX(x[3]), x[2], t(x[2] < x[1] ? 'pm.hGot' : 'pm.hBack', { g: nomL(x[2]) }), x[6] ? cite(x[6]) : '', par(x)));
  if (p.rank < NOUVEAU && !h.some(x => x[2] === p.rank)) rang(sansDate(p) || '—', p.rank, t('pm.hGot', { g: nomL(p.rank) }), '', t('pm.noDate'));
  if (p.joined) rang(jourL(p.joined), NOUVEAU, t('pm.hCame', { g: nomL(NOUVEAU) }), '', '');
  return L.join('') || rien('pm.noHist');
}

/* ---------- journal ---------- */
const FAMILLE = { prop: 'prop', edit: 'prop', give: 'give', off: 'off', main: 'main', yes: 'vote', no: 'vote', ann: 'vote' };
function journal(suite = false) {
  if (JO && JO.busy) return;
  const av = suite && JO && JO.l.length ? JO.l[JO.l.length - 1][0] : 0, v = DATA.v;
  JO = { ...(JO || { l: null, fin: false }), busy: true, err: '', v };
  api('promLog', av ? { avant: av } : {}).then(d => { JO = { l: av ? [...JO.l, ...d.l] : d.l, fin: d.l.length < d.n, busy: false, err: '', v }; })
    .catch(x => { JO = { ...JO, l: JO.l || [], busy: false, err: errText(x) }; }).then(() => drawIf('journal'));
}
// une ligne du journal : a, b (grades) si elle parle d'un seul passage, ps (joueurs), n (promotions)
function ligne([id, at, who, act, pids, a, b, reason, src]) {
  const paires = pids.length > 0 && Array.isArray(pids[0]), un = paires && pids.length === 1;
  return { id, at, who, act, src, n: pids.length, ps: [...new Set(paires ? pids.map(x => x[0]) : pids)], a: un ? pids[0][1] : a, b: un ? pids[0][2] : b, gr: !paires || un,
    txt: act === 'imp' ? t('pm.read', { n: nf(Number(reason) || 0) }) : reason, cite: act !== 'imp' && act !== 'ann' };
}

/* ---------- annonce ---------- */
const A = () => V.ann;
const message = l => A()[l] ?? ANN[l].msg(A().war);
const langues = () => A().lang === 'both' ? ['fr', 'en'] : [A().lang];
// promotions acceptées qui seront vraiment faites (joueur encore là, pas déjà à ce grade), et nouveaux Caporaux pas encore annoncés
const acceptees = () => propositions(A().war).filter(g => etat(g) === 'yes' && P(g.pid).here && P(g.pid).rank > g.r).sort((a, b) => a.r - b.r || cmp(P(a.pid).n, P(b.pid).n)).map(g => [g.pid, g.r, P(g.pid).rank]);
const caporaux = () => [...new Set(DATA.news.filter(x => x[1] <= A().war).map(x => x[0]))];
const sig = (G, N) => G.map(x => x.slice(0, 2).join(':')).sort().join(' ') + '|' + (A().nv ? [...N].sort().join(' ') : '');
function salons(force = false) {
  if (CH && (CH.busy || (CH.l && !force))) return;
  CH = { l: null, busy: true, err: '' };
  api('promSalons').then(d => { CH = { l: d.l, busy: false, err: '' }; if (!d.l.some(c => c[0] === A().ch)) A().ch = d.ch; }).catch(x => { CH = { l: null, busy: false, err: errText(x) }; }).then(() => drawIf('annonce'));
}
// pseudos que Discord refusera au bot (un rôle au-dessus du sien), lus une fois par liste de promotions
function pseudos(G) {
  const k = G.map(x => x[0]).join(' ');
  if (!G.length || !botOk() || (VE && VE.k === k)) return;
  VE = { k, l: [] };
  api('promVerif', { war: A().war }).then(d => { if (VE.k === k) { VE.l = d.main; drawIf('annonce'); } }).catch(() => {});
}
function apercu(G, N) {
  const a = A(), lg = langues(), nom = p => P(p).n, L = annLines(G, N, nom), [n, c] = annCount(L);
  const men = p => a.ping && P(p).here ? `<span class="men">@${esc(nom(p))}</span>` : `<b>${esc(nom(p))}</b>`, lg_ = x => `<p>${drap(x.r, 26)}<b>${esc(nomL(x.r))}</b>${x.ps.map(men).join(a.ping ? ' ' : ', ')}</p>`, h = L.filter(x => x.r < MEMBRE), m = L.filter(x => x.r === MEMBRE);
  return `<div class="md-dc"><div class="ch"><span aria-hidden="true">#</span>${esc(((CH && CH.l || []).find(c => c[0] === a.ch) || ['', t('md.chan')])[1])}</div>
    <div class="dm"><img src="img/krgg-logo-256.webp" alt="" width="40" height="40"><div><p class="dh"><b>KRGG HOME</b><span class="app">APP</span><span>${te('md.today', { h: heure(now()) })}</span></p>
      <div class="dbox"><img class="dband" src="img/grades/annonce.jpg" alt="" width="1200" height="300">
        ${lg.map(l => `<div><h4>${esc(ANN[l].title(a.war))}</h4><p class="dsub">${esc(ANN[l].sub(n, c))}</p>${message(l).trim() ? `<p>${esc(message(l).trim())}</p>` : ''}</div>`).join('')}
        <hr><div class="pm-dl">${h.map(lg_).join('')}${m.length ? `${h.length ? '<hr>' : ''}<p class="dsub"><b>${esc(lg.map(l => ANN[l].neuf).join(' / '))}</b></p>${m.map(lg_).join('')}` : ''}</div>
        <hr><span class="db">${esc(lg.map(l => ANN[l].mine).join(' / '))}</span></div></div></div></div>`;
}

/* ---------- cadres : posés une fois, avec les champs de saisie ---------- */
const CADRE = {
  props: () => `<section class="box md-c"><div class="md-h"><div class="md-ti"><p>${te('md.vis')}</p><h2 data-part="titre"></h2></div><div class="md-tri" data-part="tri"></div>${lien('/reunion', `${SV.people}<span>${te('md.meet')}</span><span class="court">${te('md.meetB')}</span>`, 'btn ghost md-mt')}</div>
    <div data-part="guerres"></div><div class="md-f"><div data-part="filtres"></div>${champ('q', 'pm.find', V.q)}</div><div data-part="liste"></div><div data-part="undo"></div></section>${lien('/proposer', `${SV.plus}<span>${te('md.proposeB')}</span>`, 'btn brass md-fab')}`,
  reunion: () => `<section class="box md-reu"><div data-part="bilan"></div>${lien('/annonce', `${SV.send}<span>${te('md.prepare')}</span>`, 'btn brass')}</section>
    <section class="box md-c"><div class="md-h"><div class="md-ti"><h2>${te('md.t.props')}</h2></div><div class="md-tri" data-part="tri"></div></div>
    <div data-part="guerres"></div><div class="md-f"><div data-part="filtres"></div>${champ('q', 'pm.find', V.q)}<div class="md-tout" data-part="tout"></div></div><div data-part="liste"></div></section>`,
  nouveaux: () => `<div data-part="fait"></div><section class="box md-c"><div class="md-h"><div class="md-ti pm-nt"><span aria-hidden="true">${drap(NOUVEAU, 40)}${SV.to}${drap(MEMBRE, 46)}</span><div><h2 data-part="titre"></h2><p>${te('pm.newsP')}</p></div></div><div class="md-tri" data-part="tri"></div></div>
    <div class="md-f"><div data-part="filtres"></div>${champ('nq', 'md.findP', V.nq)}</div><div data-part="liste"></div><div data-part="plus"></div></section><div data-part="barre"></div>`,
  proposer: () => `<div data-part="fait"></div><div class="md-2"><div class="md-g"><section class="box md-c"><h2>${te('md.who')}</h2>
      <div class="md-cherche"><h3 class="md-h3">${te('md.one')}</h3>${champ('pq', 'md.findP', V.pq)}<div data-part="trouves"></div></div><div data-part="voix"></div></section></div>
    <div class="md-g md-w"><section class="box md-c"><div class="md-h"><div class="md-ti"><h2>${te('pm.which')}</h2><p>${te('pm.whichP')}</p></div></div><div data-part="matrice"></div><p class="pm-pied">${te('pm.votes')}</p></section>
      <section class="box md-c"><label class="md-lb"><span>${te('md.whyT')} <small>${te('md.opt')}</small></span><textarea data-i="why" rows="2" maxlength="${MAX_REASON}" placeholder="${te('pm.whyP')}">${esc(V.why)}</textarea></label><div data-part="quand"></div></section></div></div>
    <div class="md-bar" data-part="barre"></div>`,
  membres: () => `<div class="md-2 pm-me"><section class="box md-c pm-el"><h2 data-part="total"></h2><div data-part="echelle"></div></section>
    <section class="box md-c pm-ml"><div class="md-h"><div class="md-ti"><h2 data-part="titre"></h2><p>${te('pm.readK')}</p></div>${champ('mq', 'md.findP', V.mq)}<div class="md-tri" data-part="tri"></div></div><div data-part="liste"></div><div data-part="plus"></div></section></div>`,
  fiche: () => `<section class="box md-c pm-fi">${ui.adm ? lien('/membres', `${SV.back}${te('md.allM')}`, 'md-ret') : ''}<div data-part="tete"></div><div data-part="parcours"></div><div class="pm-2f"><section class="pm-hi"><h3>${te('pm.hist')}</h3><div data-part="histo"></div></section><section class="pm-md" data-part="medailles"></section></div></section>`,
  moi: () => CADRE.fiche(),
  journal: () => `<section class="box md-c"><div class="md-h"><div class="md-ti"><p>${te('pm.logK')}</p><h2>${te('pm.logT')}</h2></div>${champ('jq', 'pm.find', V.jq)}</div><div class="md-f md-f2"><div data-part="filtres"></div><div data-part="actes"></div></div><div data-part="liste"></div><div data-part="plus"></div></section>`,
  annonce: () => `<div class="md-2 md-an"><section class="box md-c md-as"><div>${lien('/reunion', `${SV.back}${te('md.meetB')}`, 'md-ret')}<h2>${te('md.annT')}</h2></div><div data-part="regl"></div>
      <div class="md-ms">${['fr', 'en'].map(l => `<label class="md-lb md-msg" data-l="${l}" hidden><span></span><textarea data-i="msg-${l}" rows="4" maxlength="${MAX_MSG}" lang="${l}"></textarea></label>`).join('')}</div>
      <label class="md-ck"><input type="checkbox" data-i="ping"${A().ping ? ' checked' : ''}><span>${te('md.ping')}</span></label><label class="md-ck"><input type="checkbox" data-i="nv"${A().nv ? ' checked' : ''}><span data-part="nv"></span></label><div data-part="envoi"></div></section>
    <div class="md-g md-ap"><section class="box md-c"><h2>${te('md.preview')}</h2><div data-part="apercu"></div></section><section class="box md-c" data-part="roles"></section></div></div>`
};
// à l'ouverture d'une vue
const ENTREE = {
  nouveaux: () => vocal(), proposer: () => vocal(),
  membres: () => { const h = V.avant === 'fiche' ? V.haut : 0; if (h) requestAnimationFrame(() => { if (ui && ui.v === 'membres') ui.el.scrollTop = h; }); },
  annonce: () => { A().war = guerre(); VE = null; salons(); }
};

/* ---------- dessin des morceaux ---------- */
function dessinListe(reu) {
  const all = propositions(), l = lignes(all);
  part('tri', trier('tri', V.tri, [['grade', t('pm.c.grade')], ['joueur', t('md.c.who')], ['officier', t('md.s.off')]])); part('guerres', choixGuerre()); part('filtres', all.length ? filtres(all) : '');
  part('liste', !all.length ? vide() : !l.length ? rien('md.none') : etroit() ? cartes(l, reu) : tableau(l, reu));
  $('#pm', ui.el).classList.toggle('sans', !all.length);   // rien à trier ni à chercher
  return { all, l };
}
const plus = (n, T_, a) => `<div class="md-pg"><span>${te('md.nOf', { n: nf(n), t: nf(T_) })}</span>${T_ > n ? btn(a, '', te('md.more', { n: nf(Math.min(SUITE, T_ - n)) }), 'btn ghost') : ''}</div>`;
const DESSIN = {
  props() {
    const { all } = dessinListe(false);
    part('titre', tne('md.props', all.length, { w: guerre() })); part('undo', bandeau());
  },
  reunion() {
    const { all, l } = dessinListe(true), n = s => all.filter(g => etat(g) === s).length, a = n('yes'), r = n('no'), T = all.length, w = reste(l).length;
    part('bilan', `<p>${te('md.meetK', { n: guerre() })}</p><h2>${tne('pm.decided', a + r, { t: nf(T) })}</h2><div class="md-jauge" aria-hidden="true"><i class="ok" style="width:${T ? 100 * a / T : 0}%"></i><i class="no" style="width:${T ? 100 * r / T : 0}%"></i></div>
      <p class="md-cpt"><span><b class="ok">${nf(a)}</b> ${tne('md.nYes', a)}</span><span><b class="no">${nf(r)}</b> ${tne('md.nNo', r)}</span><span><b>${nf(T - a - r)}</b> ${te('md.nTodo')}</span></p>`);
    part('tout', w ? btn('tout', '', `${SV.check}<span>${w > 1 ? te('md.allYes', { n: nf(w) }) : te('pm.lastYes')}</span>`, 'btn ghost') : '');
  },
  nouveaux() {
    const T = nouveaux().length, l = listeN(), b = l.slice(0, V.nn), s = choisis(), ok = botOk(), petit = PETIT.matches, n = s.length;
    part('fait', fait('nouveaux')); part('titre', tne(petit ? 'pm.nNewsS' : 'pm.nNews', T));
    part('tri', trier('ntri', V.ntri, [['date', t('md.s.date')], ['med', t('nav.medals')], ['nom', t('md.s.name')]]));
    part('filtres', puces('nf', 'pm.byNew', V.nf, [['', t('md.all'), T], ['voc', t(petit ? 'pm.f.vocS' : 'pm.f.voc'), VO && VO.l ? nouveaux().filter(FN.voc).length : undefined], ['med', t('pm.f.med')], ['mois', t('pm.f.old')]]));
    const coche = p => `<input type="checkbox" data-i="sel" value="${p.pid}" aria-label="${te('pm.pick', { n: p.n })}"${s.includes(p.pid) ? ' checked' : ''}${enCours(p.pid) ? ' disabled' : ''}>`, temps = p => p.joined ? duree(p.joined) : t('pm.unknown');
    part('liste', !b.length ? rien('md.noMem') : etroit() ? `<div class="pm-nl">${b.map(p => `<label class="${s.includes(p.pid) ? 'on' : ''}">${coche(p)}${rond(p)}<span><span class="pm-n"><b>${esc(p.n)}</b>${voix(p)}</span><small>${p.joined ? te('pm.sinceD', { d: moisC(p.joined), t: duree(p.joined) }) : te('pm.unknown')}</small>${propDe(p.pid) ? `<small class="pm-v">${te('pm.proposed', { g: nomG(propDe(p.pid).r) })}</small>` : ''}</span>${icones(p, 3)}</label>`).join('')}</div>`
      : `<div class="md-tw"><table class="md-t pm-t pm-tn"><thead><tr><th scope="col" style="width:6%"><span class="sr">${te('pm.c.pick')}</span></th><th scope="col" style="width:30%">${te('md.c.who')}</th><th scope="col" style="width:20%">${te('pm.c.time')}</th><th scope="col" style="width:24%">${te('nav.medals')}</th><th scope="col" style="width:20%"><span class="sr">${te('md.c.act')}</span></th></tr></thead><tbody>${b.map(p => `<tr class="fin${s.includes(p.pid) ? ' on' : ''}"><td><label class="pm-ck">${coche(p)}</label></td><td><div class="md-who">${rond(p)}<span class="pm-n"><a href="${fiche_(p)}">${esc(p.n)}</a>${voix(p)}</span></div></td><td>${esc(temps(p))}${p.joined ? `<small class="md-qd">${esc(jourL(p.joined))}</small>` : ''}</td><td>${icones(p, 5) || `<span class="md-non">${te('pm.none')}</span>`}</td><td><div class="pm-fin">${acte(p, true)}</div></td></tr>`).join('')}</tbody></table></div>`);
    part('plus', l.length ? plus(b.length, l.length, 'nplus') : '');
    part('barre', !n ? '' : `<div class="md-bar"><p aria-live="polite"><b>${tne('pm.nSel', n)}</b>${esc((petit ? '' : t('md.colon')) + court(s.map(x => P(x).n), petit ? 3 : 5))}</p>${petit ? '' : btn('decoche', '', te('pm.unpick'), 'btn pm-nu')}${petit ? '' : btn('attend', '', `${SV.people}<span>${te('pm.wait')}</span>`, 'btn ghost', V.go ? ' disabled' : '')}${btn('passeN', '', `${SV.grade}<span>${te('pm.pass', { g: nomG(MEMBRE) })}${n > 1 && !petit ? ` (${nf(n)})` : ''}</span>`, 'btn brass', ok && !V.go ? '' : ' disabled')}</div>`);
  },
  proposer() {
    const W = V.to, N = W.length, petit = PETIT.matches, mt = maintenant(), ok = botOk();
    part('fait', fait('proposer'));
    const l = trouve(V.pq, joueurs(), petit ? 4 : 5);
    part('trouves', l.length ? l.map(p => monte(p.rank) ? btn('met', p.pid, `${rond(p)}<span><b>${esc(p.n)}</b><small class="pm-g">${drap(p.rank, 18)}${esc(nomL(p.rank))}</small></span>${mini(p)}${SV.plus}`, 'md-pj') : `<div class="md-pj pm-no">${rond(p)}<span><b>${esc(p.n)}</b><small class="pm-g">${p.rank < NO_RANK ? drap(p.rank, 18) + esc(nomL(p.rank)) : ''}</small></span><small>${esc(pourquoi(p))}</small></div>`).join('') : rien('md.noPl'));
    const vo = (VO && VO.l || []).map(x => [x[0], x[1].filter(p => monte(P(p).rank))]).filter(x => x[1].length), pris = new Set(W.map(x => x[0]));
    part('voix', `<h3 class="md-h3">${te('md.voice')}${VO && !VO.busy ? btn('voix', '', SV.redo, 'icon-btn', ` aria-label="${te('md.reload')}" title="${te('md.reload')}"`) : ''}</h3>${!VO || (VO.busy && !VO.l) ? `<p class="md-non">${te('md.voiceWait')}</p>` : VO.err ? `<p class="md-non">${esc(VO.err)}</p>` : !vo.length ? `<p class="md-non">${te('md.voiceNo')}</p>`
      : vo.map(([s, ps]) => { const on = ps.every(p => pris.has(p)); return btn('salon', ps.join('.'), `${SV.voice}<span><b>${esc(s)} <small>${tne('md.nPl', ps.length)}</small></b><span>${esc(liste(ps.map(p => P(p).n)))}</span></span>${on ? SV.check : SV.plus}`, 'md-vo', ` aria-pressed="${on}"`); }).join('')}`);
    part('matrice', matrice());
    part('quand', V.edit ? '' : `<div class="pm-qd" role="radiogroup" aria-label="${te('pm.when')}">${[['later', 'pm.later'], ['now', 'pm.now']].map(([v, k]) => `<label class="md-ra${v === 'now' && !ok ? ' off' : ''}"><input type="radio" name="pmq" data-i="when" value="${v}"${(v === 'now') === mt ? ' checked' : ''}${v === 'now' && !ok ? ' disabled' : ''}><span><b>${te(k)}</b><small>${te(v === 'now' && !ok ? 'pm.nowNo' : k + 'T')}</small></span></label>`).join('')}</div>`);
    const som = W.map(([p, r]) => P(p).n + ' ' + nomG(r)), autres = mt || V.edit ? [] : W.flatMap(([p, r]) => DATA.props.filter(x => x.pid === p && x.r === r && x.war === ctx.war().n && x.who !== DATA.me));
    part('barre', `<p aria-live="polite">${N && !V.edit ? `<b>${tne(mt ? 'pm.nProm' : 'md.nProp', N)}${te('md.colon')}</b>` : ''}${esc(N ? court(som, petit ? 2 : 4) : t('md.pickP'))}${aussi(autres.map(x => P(x.who).n), autres.map(x => P(x.pid).n), petit)}</p>${petit ? '' : lien('', te('md.cancel'), 'btn ghost')}${btn('envoie', '', `${V.edit ? SV.check : SV.grade}<span>${te(V.edit ? 'md.save' : mt ? 'pm.goNow' : 'md.proposeB')}</span>`, 'btn brass', N && !V.go ? '' : ' disabled')}`);
  },
  membres() {
    const M = membres(), q = fold(V.mq).trim(), n = new Map(), pr = new Map();
    M.forEach(p => n.set(p.rank, (n.get(p.rank) || 0) + 1));
    DATA.P.forEach(p => { const g = propDe(p.pid); if (g) pr.set(g.r, (pr.get(g.r) || 0) + 1); });
    const max = Math.max(1, ...n.values()), l = (q ? [...DATA.P.values()].filter(p => p.here && p.rank <= NOUVEAU && p.f.includes(q)) : V.mg ? M.filter(p => p.rank === V.mg) : M)
      .sort({ anc: (a, b) => rangA(a) - rangA(b) || cmp(a.n, b.n), med: (a, b) => b.c - a.c || cmp(a.n, b.n), nom: (a, b) => cmp(a.n, b.n) }[V.mtri]), b = l.slice(0, V.mn);
    part('total', tne('md.nMem', M.length));
    part('echelle', `<div class="pm-es" role="group" aria-label="${te('pm.pickG')}">${[2, 3, 4, 5, 6, 7].map(r => btn('mg', r, `${drap(r, 46)}<span><span><b>${esc(nomG(r))}</b> <i>${symG(r)}</i></span><span class="pm-bar" aria-hidden="true"><i style="width:${Math.round(100 * (n.get(r) || 0) / max)}%"></i></span>${pr.get(r) ? `<small>${tne('pm.plus', pr.get(r))}</small>` : ''}</span><strong>${nf(n.get(r) || 0)}</strong>`, 'pm-e', ` aria-pressed="${V.mg === r && !q}"`)).join('')}
      ${lien('/nouveaux', `${drap(NOUVEAU, 46)}<span><b>${esc(nomL(NOUVEAU))}</b><small>${te('pm.inNews')}</small></span><strong>${nf(nouveaux().length)}</strong>`, 'pm-e pm-e0')}</div>`);
    part('titre', q ? tne('pm.nRes', l.length) : V.mg ? `${nf(l.length)} ${esc(nomL(V.mg))}` : te('md.allM'));
    part('tri', trier('mtri', V.mtri, [['anc', t('pm.s.age')], ['med', t('nav.medals')], ['nom', t('md.s.name')]]));
    part('liste', !b.length ? rien('md.noMem') : etroit() ? `<div class="pm-nl">${b.map(p => `<div>${rond(p)}<span><span class="pm-n"><a href="${fiche_(p)}">${esc(p.n)}</a>${mini(p)}</span>${grade(p.rank)}<small>${esc(depuisG(p).filter(Boolean).join(', '))}</small></span>${acte(p)}</div>`).join('')}</div>`
      : `<div class="md-tw"><table class="md-t pm-t pm-tm"><thead><tr>${[['md.c.who', 26], ['pm.c.since', 20], ['nav.medals', 10], ['md.s.date', 13]].map(([k, w]) => `<th scope="col" style="width:${w}%">${te(k)}</th>`).join('')}<th scope="col" style="width:31%"><span class="sr">${te('md.c.act')}</span></th></tr></thead><tbody>${b.map(p => { const [d, s] = depuisG(p); return `<tr class="fin"><td><div class="md-who">${rond(p)}<span><a href="${fiche_(p)}">${esc(p.n)}</a>${grade(p.rank)}</span></div></td><td>${esc(d)}${s ? `<small class="md-qd">${esc(s)}</small>` : ''}</td><td>${mini(p)}</td><td>${p.joined ? esc(moisC(p.joined)) : '—'}</td><td><div class="pm-fin">${acte(p)}</div></td></tr>`; }).join('')}</tbody></table></div>`);
    part('plus', l.length ? plus(b.length, l.length, 'mplus') + (DATA.t0 ? `<p class="pm-pied">${te('pm.dates', { d: jourX(DATA.t0) })}</p>` : '') : '');
  },
  fiche() {
    const f = fiche(), { p } = f, g = ui.adm ? propDe(p.pid) : null;
    if (ui.adm && !DATA.P.has(p.pid)) { part('tete', rien('md.unknown')); part('parcours', ''); part('histo', ''); part('medailles', ''); return; }
    const haut = p.rank < TOP ? nomL(p.rank) : p.rank === NO_RANK ? t('pm.noG') : '';
    part('tete', `<div class="md-th">${rond(p, ' g')}<div><h2>${symG(p.rank) ? `<i>${symG(p.rank)}</i>` : ''}${esc(p.n)}</h2><p>${esc([haut, p.joined ? t(PETIT.matches ? 'md.sinceS' : 'md.sinceL', { d: jourL(p.joined) }) + ', ' + duree(p.joined) : '', ui.adm && !p.here ? t('md.gone') : ''].filter(Boolean).join(' · '))}</p></div>${!ui.adm ? '' : g ? lien('', `${SV.grade}<span>${te('pm.seeProp')}</span>`, 'btn ghost') : monte(p.rank) && p.here ? btn('propose', p.pid, `${SV.grade}<span>${te('pm.propose', { g: nomG(p.rank - 1) })}</span>`, 'btn ghost') : ''}</div>`);
    part('parcours', p.rank === NO_RANK ? '' : parcours(f)); part('histo', historique(f));
    part('medailles', `<h3>${esc(nbMed(p))}</h3>${p.l.length ? `<div class="pm-mi">${p.l.slice(0, 12).map(x => ico(x.id, true)).join('')}${p.l.length > 12 ? `<small>+${nf(p.l.length - 12)}</small>` : ''}</div>` : ''}<a class="pm-lm" href="#/medailles/${f.a || ui.v === 'moi' ? 'moi' : 'fiche/' + p.pid}">${te(f.a ? 'pm.myMed' : 'pm.hisMed')}${SV.chev}</a><p class="pm-oeil">${SV.eye}<span>${te(f.a ? 'pm.eyeMe' : 'pm.eye')}</span></p>`);
  },
  moi() { DESSIN.fiche(); },
  journal() {
    if (!JO || (!JO.busy && JO.v !== DATA.v)) journal();
    const l = (JO.l || []).map(ligne), q = fold(V.jq).trim(), ofs = [...new Set(l.map(x => x.who))].filter(Boolean).sort((a, b) => cmp(P(a).n, P(b).n));
    if (V.joff && JO.l && !ofs.includes(V.joff)) V.joff = 0;
    part('filtres', puces('joff', 'md.byOff', V.joff, [[0, t('md.all')], ...ofs.map(o => [o, P(o).n])]));
    part('actes', puces('jact', 'md.byAct', V.jact, [['', t('md.a.all')], ['prop', t('md.a.prop')], ['give', t('pm.now')], ['off', t('md.a.off')], ['vote', t('md.a.vote')], ['main', t('pm.a.main')]]));
    const r = l.filter(x => (!V.joff || x.who === V.joff) && (!V.jact || FAMILLE[x.act] === V.jact) && (!q || fold([...x.ps.map(p => P(p).n), x.gr && x.act !== 'imp' ? nomG(x.b) : '', x.txt].join(' ')).includes(q)));
    const quoi = x => x.act === 'imp' ? `<div class="pm-pa pm-pj"><span class="pm-ic">${SV.grade}</span><b>${te('pm.allG')}</b></div>` : x.gr ? `<div class="pm-pa pm-pj${x.act === 'off' ? ' off' : ''}">${drap(x.a, 26, 'av')}${SV.to}${drap(x.b, 36)}<b>${esc(nomL(x.b))}</b></div>` : `<div class="pm-pa pm-pj"><span class="pm-ic">${SV.grade}</span><b>${tne('pm.nProm', x.n)}</b></div>`;
    const aqui = x => x.act === 'imp' ? `<b>${te('md.wholeReg')}</b>` : x.ps.length === 1 ? `<a class="md-lk" href="#/promotions/fiche/${x.ps[0]}">${esc(P(x.ps[0]).n)}</a>` : `<b>${tne('md.nPl', x.ps.length)}</b><small>${esc(court(x.ps.map(p => P(p).n), 12))}</small>`;
    const com = x => x.txt ? `<span class="md-why">${esc(x.cite ? cite(x.txt) : x.txt)}</span>` : ['yes', 'no'].includes(x.act) ? '' : `<span class="md-non">${te('md.noCom')}</span>`, nom = x => x.who ? P(x.who).n : t('md.discord'), verbe = x => `<small class="md-vb ${x.act}">${te('pm.v.' + x.act)}</small>`;
    part('liste', JO.err && !(JO.l || []).length ? `<p class="md-rien">${esc(JO.err)}</p>` : !JO.l ? '<p class="loading">…</p>' : !r.length ? rien('md.none2') : etroit()
      ? `<div class="md-cards">${r.map(x => `<section class="md-card md-cj"><div class="md-by">${off(x.who)}<span><b>${esc(nom(x))}</b>${verbe(x)}</span><small class="md-qd">${esc(jour(x.at))} · ${esc(heure(x.at))}</small></div>${quoi(x)}<div class="md-aq">${aqui(x)}</div>${x.txt ? com(x) : ''}</section>`).join('')}</div>`
      : `<div class="md-tw"><table class="md-t pm-t md-tj"><thead><tr>${[['md.c.qui', 22], ['pm.c.new', 22], ['md.c.who', 18], ['md.c.com', 25], ['md.c.when', 13]].map(([k, w]) => `<th scope="col" style="width:${w}%">${te(k)}</th>`).join('')}</tr></thead><tbody>${r.map(x => `<tr class="fin"><td><div class="md-by">${off(x.who)}<span><b>${esc(nom(x))}</b>${verbe(x)}</span></div></td><td>${quoi(x)}</td><td class="md-aq">${aqui(x)}</td><td>${com(x)}</td><td><span class="md-d1">${esc(jour(x.at))} · ${esc(heure(x.at))}</span><small class="md-qd">${te(origine(x))}</small></td></tr>`).join('')}</tbody></table></div>`);
    part('plus', JO.l && !JO.fin ? `<div class="md-pg">${btn('ancien', '', te(JO.busy ? 'md.wait' : 'md.older'), 'btn ghost', JO.busy ? ' disabled' : '')}</div>` : '');
  },
  annonce() {
    const a = A(), s = a.sent, G = s ? s.G : acceptees(), C0 = s ? s.N : caporaux(), N = a.nv ? C0 : [], rien_ = !G.length && !N.length, all = propositions(a.war), no = all.filter(g => etat(g) === 'no').length, w = all.filter(g => etat(g) === 'wait').length;
    const l = CH && CH.l, cats = l ? [...new Set(l.map(c => c[2]))] : [], nom = ((l || []).find(c => c[0] === a.ch) || [])[1];
    $('.md-an', ui.el).classList.toggle('envoye', !!s);
    part('regl', `<div class="md-ch"><span>${te('md.chan')}</span>${!CH || CH.busy ? `<p class="md-non">${te('md.chanWait')}</p>` : CH.err ? `<p class="md-non">${esc(CH.err)}</p>${btn('salons', '', te('md.retry'), 'btn ghost sm')}`
      : `<select data-i="ch" aria-label="${te('md.chan')}">${a.ch ? '' : `<option value="">${te('md.chanP')}</option>`}${cats.map(c => { const o = l.filter(x => x[2] === c).map(x => `<option value="${esc(x[0])}"${x[0] === a.ch ? ' selected' : ''}># ${esc(x[1])}</option>`).join(''); return c ? `<optgroup label="${esc(c)}">${o}</optgroup>` : o; }).join('')}</select>`}</div>
      <div class="md-ch"><span>${te('md.lang')}</span>${seg('alg', 'md.lang', a.lang, [['fr', t('md.fr')], ['en', t('md.en')], ['both', t('md.both')]])}</div>`);
    ui.el.querySelectorAll('.md-msg').forEach(el => {
      const lg = el.dataset.l, x = $('textarea', el); el.hidden = !langues().includes(lg);
      $('span', el).textContent = t('md.msg') + (a.lang === 'both' ? ` (${t('md.' + lg)})` : '');
      if (x !== document.activeElement && x.value !== message(lg)) x.value = message(lg);
    });
    part('nv', te('pm.addNew', { n: nf(C0.length) }));
    const b = s && s.r, fini = b && b.n - b.left - b.no.length;
    part('envoi', s ? `<div class="md-fait" role="status">${SV.check}<span>${!b || !b.n ? te('md.sent') : tne('pm.sentN', fini, { t: nf(b.n) })}${b && b.left ? `<small>${te(a.go ? 'pm.doing' : 'pm.cron', { n: nf(fini), t: nf(b.n) })}</small>` : ''}</span>${/^https:\/\/discord\.com\//.test(s.url) ? `<a class="md-blanc" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${te('md.see')}</a>` : ''}</div>`
      : rien_ ? `<p>${te('pm.annNone')}</p>${lien('/reunion', `${SV.people}<span>${te('md.meet')}</span>`)}`
      : `<p>${G.length ? tne('pm.annGo', G.length) : ''}${no ? ' ' + tne('md.annNo', no) : ''}${w ? ' ' + tne('md.annWait', w) : ''}</p>${btn('annonce', '', `${SV.send}<span>${a.go ? te('md.sending') : nom ? te('md.sendIn', { c: nom }) : te('md.send')}</span>`, 'btn brass md-go', a.ch && !a.go && botOk() ? '' : ' disabled')}`);
    part('apercu', rien_ ? rien('pm.annEmpty') : apercu(G, N));
    if (!s) pseudos(G);
    const main = new Set([...(VE ? VE.l : []), ...(b ? b.hand : [])]);
    part('roles', !G.length ? '' : `<div><h2>${tne('pm.nRoles', G.length)}</h2><p>${te('pm.rolesP')}</p></div><div class="pm-rl">${G.map(([pid, r, r0]) => { const p = P(pid); return `<div>${drap(r0, 24, 'av')}<span>${symG(r0)} ${esc(p.n)}</span>${SV.to}${drap(r, 26)}<b>${symG(r)} ${esc(p.n)}</b>${main.has(pid) ? `<em class="md-deja">${te('pm.byHandS')}</em>` : ''}</div>`; }).join('')}</div>${main.size ? `<p class="pm-pied">${te('pm.byHandP')}</p>` : ''}`);
    $('[data-part="roles"]', ui.el).hidden = !G.length;
  }
};

/* ---------- actions ---------- */
const props = ids => { const s = new Set(String(ids).split('.').map(Number)); return DATA.props.filter(x => s.has(x.id)); };
const aller = h => { location.hash = '#/promotions' + h; };
const CLIC = {
  relire: () => { $('#pmv', ui.el).innerHTML = '<p class="loading">…</p>'; refresh(); }, aide: () => { aideClic('prom', ui.v, V); draw(); focus('aide'); }, verifie: () => verifier(true), ferme: () => { V.fait = null; draw(); },
  async reessaie(v) { try { await promouvoir(v.split('.').map(x => x.split(':').map(Number)), '', ui.v === 'nouveaux' ? 'nouveaux' : 'proposer'); ctx.toast(t('pm.again'), 'ok'); } catch (e) { rate(e); } relire(); },
  tri: v => { V.tri = v; draw(); }, off: v => { V.off = Number(v); draw(); }, war: v => { V.war = Number(v); V.off = 0; V.undo = null; draw(); },
  // modifier : la sienne si elle existe, sinon la sienne s'ajoute à côté de celle de l'autre officier
  modif(v) { const l = props(v); if (!l.length) return; const m = l.find(x => x.who === DATA.me); Object.assign(V, { to: [[l[0].pid, l[0].r]], why: m ? m.reason : '', when: 'later', edit: 1, pq: '', fait: null }); aller('/proposer'); },
  async retire(v) {
    const l = props(v); if (!l.length) return;
    const x = l[0], avant = DATA.props, txt = t('md.offOk', { x: P(x.pid).n + ', ' + nomG(x.r) });
    DATA.props = avant.filter(y => !l.includes(y)); DATA.pp = null; V.undo = null; draw();
    try { const r = await ecrire('promOff', { ids: l.map(y => y.id) }); V.undo = { lot: r.lot, txt }; } catch (e) { DATA.props = avant; DATA.pp = null; rate(e); }
    draw(); focus('annule'); relire();
  },
  async annule(v) { V.undo = null; draw(); try { const r = await ecrire('promUndo', { lot: v }); if (!r.n) ctx.toast(t('md.late'), 'err'); } catch (e) { rate(e); } relire(); },
  oui: v => vote([v], 'yes'), non: v => vote([v], 'no'),
  tout: () => { const l = reste(lignes(propositions())); if (l.length) vote(l.map(g => g.k), 'yes', true); },
  // nouveaux
  nf: v => { V.nf = v; V.nn = PAGE; if (v === 'voc') vocal(); draw(); }, ntri: v => { V.ntri = v; V.nn = PAGE; draw(); }, nplus: () => { V.nn += SUITE; draw(); }, decoche: () => { V.sel = []; draw(); },
  passe: v => passer([Number(v)]), passeN: () => passer(choisis()),
  async attend() {
    const s = choisis(); if (!s.length || V.go || trop(s)) return;
    V.go = true; draw();
    try { const r = await ecrire('promProp', { to: s.map(p => [p, MEMBRE]), reason: '' }); V.sel = []; V.war = ctx.war().n; V.fait = { vue: 'nouveaux', lot: r.again ? '' : r.lot, vers: ['', 'md.seeProps'], txt: () => tn('pm.meetOk', s.length, { l: court(s.map(p => P(p).n)) }) }; if (!PETIT.matches) ui.el.scrollTop = 0; } catch (e) { rate(e); }
    V.go = false; draw(); relire();
  },
  // défaire : proposition retirée, ou rôle remis par le bot (par paquets aussi)
  async defait(v) {
    V.fait = null; draw();
    try { const r = await ecrire('promUndo', { lot: v }); if (r.left) ctx.toast(t('pm.undoing'), 'ok'); else ctx.toast(t(r.n ? 'md.undone' : 'md.late'), r.n ? 'ok' : 'err'); let b = r; for (let n = 0; b.left && n < 60; n++) { await new Promise(x => setTimeout(x, 1000)); b = await ecrire('promSuite', { lot: b.lot }); } } catch (e) { rate(e); }
    relire();
  },
  // proposer
  met: v => { met([Number(v)]); champVide('pq'); neuf(); }, ote: v => { V.to = V.to.filter(x => x[0] !== Number(v)); neuf(); }, voix: () => vocal(true),
  salon: v => { const l = v.split('.').map(Number), pris = new Set(V.to.map(x => x[0])); if (l.every(p => pris.has(p))) V.to = V.to.filter(x => !l.includes(x[0])); else met(l); neuf(); },
  grade: v => { const [p, r] = v.split(':').map(Number); V.to = V.to.map(x => x[0] === p ? [p, r] : x); neuf(); },
  propose: v => { const p = P(v); Object.assign(V, { to: [[p.pid, p.rank - 1]], why: '', when: '', edit: 0, pq: '', fait: null }); aller('/proposer'); },
  async envoie() {
    const l = V.to, mt = !V.edit && maintenant(); if (!l.length || V.go || trop(l)) return;
    V.go = true; draw();
    const noms = court(l.map(([p, r]) => P(p).n + ' ' + nomG(r)), 6), reason = V.why.trim(), edit = V.edit;
    try {
      if (mt) await promouvoir(l, reason, 'proposer');
      else {
        const r = await ecrire('promProp', { to: l, reason, ...(edit ? { edit: 1 } : {}) }), deja = r.again > 0;   // déjà proposés par la même personne : grade et raison à jour, rien à annuler
        V.fait = { vue: 'proposer', lot: deja ? '' : r.lot, vers: ['', 'md.seeProps'], txt: () => tn(deja ? 'pm.editOk' : 'pm.propOk', r.n, { l: noms }) };
        V.war = ctx.war().n;
      }
      Object.assign(V, { to: [], why: '', when: '', edit: 0 });
      if (ui && ui.v === 'proposer') { $('[data-i="why"]', ui.el).value = ''; champVide('pq'); ui.el.scrollTop = 0; }
    } catch (e) { rate(e); }
    V.go = false; draw(); relire();
  },
  // membres, journal
  mg: v => { V.mg = V.mg === Number(v) && !V.mq ? 0 : Number(v); V.mn = PAGE; champVide('mq'); draw(); }, mtri: v => { V.mtri = v; V.mn = PAGE; draw(); }, mplus: () => { V.mn += SUITE; draw(); },
  joff: v => { V.joff = Number(v); draw(); }, jact: v => { V.jact = v; draw(); }, ancien: () => { journal(true); draw(); },
  // annonce
  alg: v => { A().lang = v; draw(); }, salons: () => { salons(true); draw(); }, annonce: () => annoncer()
};
const focus = (a, v) => { const b = ui && $(`[data-a="${a}"]${v === undefined ? '' : `[data-v="${CSS.escape(v)}"]`}`, ui.el); if (b && (document.activeElement === document.body || !document.activeElement)) b.focus({ preventScroll: true }); };
const champVide = i => { V[i] = ''; const x = ui && $(`[data-i="${i}"]`, ui.el); if (x) x.value = ''; };
const neuf = () => { if (V.fait && !V.fait.left) V.fait = null; draw(); };
const trop = l => { if (l.length <= MAX_TO) return false; ctx.toast(t('md.maxP', { n: MAX_TO }), 'err'); return true; };
async function passer(s) {
  if (!s.length || V.go || trop(s)) return;
  V.go = true; draw();
  try { await promouvoir(s.map(p => [p, MEMBRE]), '', 'nouveaux'); V.sel = V.sel.filter(x => !s.includes(x)); if (s.length > 1 && ui && !PETIT.matches) ui.el.scrollTop = 0; } catch (e) { rate(e); }
  V.go = false; draw(); relire();
}

// décision de réunion : affichée tout de suite, comme le fera le Worker (un seul grade accepté par joueur) ; recliquer la même la remet « à décider »
async function vote(cles, v, tous) {
  const s = new Set(cles), all = propositions(), l = all.filter(g => s.has(g.k)); if (!l.length) return;
  const war = guerre(), w = !tous && etat(l[0]) === v ? 'wait' : v;
  l.forEach(g => {
    g.l.forEach(x => { x.state = w; x.dby = DATA.me; });
    all.filter(o => o.pid === g.pid && o !== g).forEach(o => o.l.forEach(x => { if (w === 'yes') { x.state = 'no'; x.dby = 0; } else if (x.state === 'no' && !x.dby && !all.some(z => z.pid === g.pid && etat(z) === 'yes')) x.state = 'wait'; }));
  });
  DATA.pp = null; draw();
  try { for (let i = 0; i < l.length; i += 500) await ecrire('promVote', { list: l.slice(i, i + 500).map(g => [g.pid, g.r]), v: w, war }); } catch (e) { rate(e); }
  if (!PW) relire();
}
// commentaire d'un retrait, pour le journal
async function note(txt) {
  const u = V.undo; if (!u || !txt) return;
  V.undo = null; draw();
  try { await ecrire('promNote', { lot: u.lot, reason: txt }); ctx.toast(t('md.noteOk'), 'ok'); } catch (e) { ctx.toast(errText(e), 'err'); }
  if (JO) JO.v = '';
}
// envoi de l'annonce : seulement ce que l'officier a sous les yeux ; si une décision a changé entre-temps, il regarde encore
async function annoncer() {
  const a = A(), G = acceptees(), N = caporaux(), vu = sig(G, N), nom = ((CH.l || []).find(c => c[0] === a.ch) || [])[1];
  if (!nom || a.go || (!G.length && !(a.nv && N.length))) return;
  if (!await ctx.ask({ title: t('md.askT', { c: nom }), text: G.length ? tn('pm.askP', G.length) : t('pm.askP0'), ok: t('md.send') })) return;
  a.go = true; draw();
  try {
    let r = null;
    for (let k = 0; !r; k++) {
      await load(true);
      if (sig(acceptees(), caporaux()) !== vu) throw { code: 'med_changed' };
      try { r = await ecrire('promAnn', { war: a.war, ch: a.ch, lang: a.lang, msg: Object.fromEntries(langues().map(l => [l, message(l).trim()])), ping: a.ping, nv: a.nv, v: DATA.v }); }
      catch (e) { if (e.code !== 'med_changed' || k > 1) throw e; }   // autre chose a changé (une nouvelle proposition) : relu, puis renvoyé
    }
    a.sent = { G, N, url: r.url || '', r: r.file }; draw();
    for (let n = 0; a.sent && a.sent.r.left && n < 90; n++) {
      await new Promise(x => setTimeout(x, a.sent && a.sent.r.stop === 'pris' ? 3000 : 1000));
      if (!a.sent) break;
      const x = await ecrire('promSuite', { lot: r.lot }).catch(() => null); if (!x) continue;
      if (a.sent) a.sent.r = x; draw(); if (x.stop === 'droits') { rate({ code: 'prom_rights' }); break; }
    }
  } catch (e) { rate(e); }
  a.go = false; draw(); relire();
}

const SAISIE = {
  q: x => { V.q = x.value; draw(); }, nq: x => { V.nq = x.value; V.nn = PAGE; draw(); }, pq: x => { V.pq = x.value; draw(); }, mq: x => { V.mq = x.value; V.mn = PAGE; draw(); }, jq: x => { V.jq = x.value; draw(); },
  sel: x => { const p = Number(x.value); V.sel = x.checked ? [...new Set([...V.sel, p])] : V.sel.filter(y => y !== p); neuf(); },
  why: x => { V.why = x.value; }, when: x => { V.when = x.value; neuf(); },
  ch: x => { A().ch = x.value; draw(); }, ping: x => { A().ping = x.checked; draw(); }, nv: x => { A().nv = x.checked; draw(); }, 'msg-fr': x => { A().fr = x.value; draw(); }, 'msg-en': x => { A().en = x.value; draw(); }
};
function onClick(e) {
  const b = ui && e.target.closest('[data-a]');
  if (b && !b.disabled && CLIC[b.dataset.a]) CLIC[b.dataset.a](b.dataset.v, b);
}
function onInput(e) { const i = e.target.dataset && e.target.dataset.i; if (ui && ui.on && SAISIE[i]) SAISIE[i](e.target); }
function onChange(e) { if (ui && e.target.dataset && e.target.dataset.i === 'note') note(e.target.value.trim()); }
function onSubmit(e) { if (ui && e.target.dataset.form === 'note') { e.preventDefault(); note($('input', e.target).value.trim()); } }
