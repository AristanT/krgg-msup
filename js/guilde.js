// Pages de toute la guilde. Accueil (#/accueil) : ouvert à tous les membres du Discord. Accueil d'un jeu (#/minecraft, #/wow…) : ceux qui en ont le
// rôle ; les autres voient une page fermée où demander le rôle. Admin du site (#/admin) et admin d'un jeu (#/admin/wow).
// Données : actions guilde, jeu, jeuAdmin, siteAdmin… du script Google ; évènements : js/events.js ; mot du jour : js/mot.js ; jeux : js/jeux.js.
// L'accueil et l'admin de Foxhole restent dans js/app.js (outils du régiment) ; ils reprennent d'ici la page fermée, les blocs choisis dans l'admin du jeu
// (mot d'accueil, liens, annonces) et les demandes de grade.
import { t, locale } from './i18n.js';
import { call, isMock, snap } from './api.js';
import { GAMES, GI, TYPES, ACCES, COULEURS, ETATS0, gid, gname, gshort, gsub, gimg, ghref, gadmin, has, adminOf, adminGames, reg, ouvert, visibles } from './jeux.js';
import * as EV from './events.js';
import * as MO from './mot.js';

const sv = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const SV = {
  arrow: sv('<path d="M7 17 17 7M9 7h8v8"/>'), lock: sv('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  clock: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), check: sv('<path d="m5 12 5 5 9-10"/>'), close: sv('<path d="m6 6 12 12M18 6 6 18"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'), pencil: sv('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>'), search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  chat: sv('<path d="M4 5h16v11H10l-4 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>'),
  book: sv('<path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14c-3.5 0-6.5.5-8.5 2zM12 6.5v14"/>'),
  globe: sv('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>'),
  play: sv('<rect x="3" y="5.5" width="18" height="13" rx="4"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>'),
  cam: sv('<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.6 7.4h.01"/>'),
  note: sv('<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.3 2.8 2.2 4.7 5 5"/>'),
  link: sv('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'),
  site: sv('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'), warn: sv('<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/>')
};
// la guilde ailleurs : mêmes adresses que le menu du wiki
export const DISCORD = 'https://discord.com/invite/krgg';
const AILLEURS = [['chat', 'Discord', DISCORD], ['book', 'Wiki', 'https://krgg.wiki/'], ['globe', 'kriegg.com', 'https://www.kriegg.com/'], ['play', 'YouTube', 'https://www.youtube.com/@joinkrggcom'],
  ['cam', 'Instagram', 'https://www.instagram.com/joinkrggcom/'], ['note', 'TikTok', 'https://www.tiktok.com/@joinkrgg.com']];
const MEMBRES_DC = 2100;       // membres du serveur Discord (2 173 le 30/12/2026), arrondi en dessous
const NEUF = 5 * 60e3;         // réponse du script gardée 5 min avant d'être relue
const MB_N = 12;               // membres d'un jeu affichés avant « Voir les N membres »

// fonctions de l'app : toast, ask, errText, demoBar, avatarHTML, rankHTML, rcol, ago, me ; setUser : compte relu ; redraw : accueil affiché redessiné ;
// moi : relit mon compte ; onAsk : annonces ou demandes reçues ; done : demande de grade Foxhole traitée
let ctx = null;
let D = vide();                // g : accueil (annonces, demandes) ; jeu, adm : par jeu ; site : admin du site
let P = null, poll = null;     // page affichée : { k, g } ; relecture du compte pendant une demande
function vide() { return { g: null, at: 0, q: null, jeu: {}, adm: {}, site: null, siteErr: '', all: false, mb: {}, find: '' }; }

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const nf = v => new Intl.NumberFormat(locale()).format(v);
const fjour = ms => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).format(ms);
const pli = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const me = () => ctx.me() || {};
const ext = 'target="_blank" rel="noopener noreferrer"';
// étiquettes d'un jeu (r : ses réglages, reg) : guilde ou serveur, puis son état ; nom de départ accordé (une guilde est ouverte, un serveur est ouvert)
const etat = r => r.n || t('gd.e.' + r.e + (r.k === 'guilde' && ['on', 'off', 'hid'].includes(r.e) ? 'F' : ''));
const tags = r => `<span class="gtags"><i>${te('gd.k.' + r.k)}</i><i class="c-${esc(r.c)}">${esc(etat(r))}</i></span>`;

export function init(c) { ctx = c; }
export function reset() { D = vide(); quitter(); }
function quitter() { P = null; clearInterval(poll); poll = null; }
export const unmount = quitter;

/* ---------- données ---------- */
// accueil : annonces et demandes en attente ; script pas à jour : rien à montrer, sans message
export function prime() { const o = snap.get('guilde'); if (o && !D.g) D.g = o.d; }
export function load(force) {
  if (D.q) return D.q;
  if (!force && Date.now() - D.at < NEUF) return Promise.resolve(D.g);
  D.q = call('guilde').then(d => { D.g = d; D.at = Date.now(); snap.set('guilde', d); ctx.onAsk(d); onglets(); return d; }).finally(() => { D.q = null; });
  return D.q;
}
export const loadedAt = () => D.at;
// demandes à traiter : un jeu, ou tous ceux dont la personne est admin
export const asks = g => { const a = (D.g && D.g.ask) || {}; return g ? a[g] || 0 : Object.values(a).reduce((x, y) => x + y, 0); };
// nombres reçus par une page admin : les mêmes dans le menu et les onglets
function ask(a) {
  if (!a) return;
  D.g = { ...(D.g || { ann: null }), ask: a }; ctx.onAsk(); onglets();
}
function onglets() { const el = $('.ad-tabs'); if (el && P) el.outerHTML = tabs(P.k === 'site' ? '' : P.g); }
// demande traitée : une de moins
export function traite(g) { const a = { ...((D.g && D.g.ask) || {}) }; if (a[g]) a[g]--; ask(a); }
function loadJeu(g) {
  const x = D.jeu[g] ||= {};
  if (!x.d) { const o = snap.get('jeu-' + g); if (o) x.d = o.d; }
  if (x.q || Date.now() - (x.at || 0) < NEUF) return;
  x.q = call('jeu', { game: g }).then(d => { x.d = d; x.at = Date.now(); x.err = ''; snap.set('jeu-' + g, d); }).catch(e => { x.err = ctx.errText(e); x.at = Date.now() - NEUF + 3e4; })
    .finally(() => { x.q = null; if (P && P.g === g) ctx.redraw(); });
}

/* ---------- page dessinée par morceaux : seul un morceau dont le texte a changé est refait (les images ne clignotent pas, le clavier garde sa place) ---------- */
function peindre(view, k, squelette, parts, lier) {
  let root = view.firstElementChild;
  if (!root || root.dataset.k !== k) { view.innerHTML = squelette; root = view.firstElementChild; root.dataset.k = k; if (lier) lier(root); }
  parts.forEach(([p, h, bind]) => { const el = $(`[data-p="${p}"]`, root); if (el.h !== h) { el.innerHTML = el.h = h; if (bind) bind(el); } });
}
const trou = p => `<div data-p="${p}"></div>`;

/* ---------- accueil de la guilde ---------- */
export function home(view) {
  P = { k: 'home', g: '' };
  const V = visibles(me()), n = Math.max(0, V.length - 2), [a, b, c] = [6, 3, 2].map(m => lignes(n, m));
  const parts = [
    ['demo', ctx.demoBar()],
    ['hero', `<section class="mq-hero"><div class="mq-ht"><p>${te('home.hello', { name: me().pseudo || '?' })}</p><h2>${te('gd.title')}</h2><span>${te('gd.lead')}</span></div></section>`],
    ['jeux', `<section class="box hbox"><div class="shead"><div><p>${te('gd.gamesSub', { n: V.length })}</p><h2>${te('gd.games')}</h2></div></div>
      <div class="mq-gg">${V.slice(0, 2).map(g => tuile(g, 'big')).join('')}${n ? `<div class="mq-gs">${V.slice(2).map((g, i) => tuile(g, '', `--a:${a[i]};--b:${b[i]};--c:${c[i]}`)).join('')}</div>` : ''}</div></section>`],
    ['cal', EV.homeCal()],
    ['mot', MO.homeHTML(true), MO.homeBind],
    ['next', EV.homeNext(has(me(), 'foxhole') ? 5 : 6)],
    ['ann', annonces(D.g && D.g.ann, '')],
    ['ail', `<section class="box hbox mq-com"><div class="shead"><h2>${te('gd.else')}</h2></div><div class="mq-lks">${AILLEURS.map(([i, n, h]) => `<a class="mq-lkb" href="${h}" ${ext}>${SV[i]}${n}</a>`).join('')}</div></section>`]
  ];
  peindre(view, 'home', `<div class="wrap home mq ghome">${trou('demo')}${trou('hero')}${trou('jeux')}<div class="mq-2">${trou('cal')}<div class="mq-col">${trou('mot')}${trou('next')}</div></div>${trou('ann')}${trou('ail')}</div>`, parts,
    root => { EV.homeBind(root, ctx.redraw); root.addEventListener('click', clicRole); });
  MO.relance();
}
// petites images : des lignes pleines, max par ligne (9 : 4 puis 5) ; pour chaque image, combien sur sa ligne
function lignes(n, max) {
  const k = Math.ceil(n / max), plus = n % k;
  return [...Array(k)].flatMap((_, i) => { const c = Math.floor(n / k) + (i >= k - plus ? 1 : 0); return Array(c).fill(c); });
}
// un jeu : en haut, ce que la personne peut faire (ouvrir, demander le rôle) ; en bas, son nom, sa phrase et ses étiquettes (guilde ou serveur, état).
// Toute l'image ouvre sa page ; page fermée à la personne et rien à demander (soon) : pas de lien
function tuile(g, cls, style) {
  const r = reg(me(), g), st = (me().games || {})[g] || 'soon', entre = has(me(), g);
  const haut = entre ? `<em class="mq-lock go">${SV.arrow}</em>` : st === 'no' ? `<button type="button" class="mq-ask" data-role="${g}">${te('gd.ask')}</button>` : st === 'soon' ? ''
    : `<span class="mq-soon">${st === 'refused' ? SV.lock : SV.clock}${te('gd.st.' + st)}</span>`;
  return `<div class="mq-g g-${g} ${cls} ${entre ? 'open' : st === 'soon' ? 'soon' : 'lock'} a-${esc(r.a)}"${style ? ` style="${style}"` : ''}><img src="${gimg(g)}" alt="">${st === 'soon' ? '' : `<a class="mq-ga" href="${ghref(g)}" aria-label="${esc(gname(g))}"></a>`}
    <span class="mq-gt">${haut}</span>${bas(g, r)}</div>`;
}
const bas = (g, r) => `<span class="mq-gb"><b>${esc(gname(g))}</b>${r.d ? `<small>${esc(r.d)}</small>` : ''}${tags(r)}</span>`;
/* annonces Discord : les dernières d'un salon choisi dans l'admin ; g : jeu ('' : accueil de la guilde). Rien à montrer : pas de bloc ;
   aux admins, ce qui manque (salon pas choisi, illisible…) */
function annonces(a, g) {
  const adm = g ? adminOf(me(), g) : !!me().site, L = (a && a.l) || [];
  if (!L.length && (!adm || (!a && !D.g && !g))) return '';
  const tete = `<div class="shead"><div>${L.length ? `<p>${te(L.length > 1 ? 'gd.annSub' : 'gd.annSub1', { n: L.length })}</p>` : ''}<h2>${te('gd.ann')}</h2></div>${a && a.url ? `<a class="link" href="${esc(a.url)}" ${ext}>${te('gd.annOpen')}</a>` : ''}</div>`;
  const note = !L.length ? `<p class="mq-note">${SV.warn}<span>${te('gd.annErr.' + (!a ? 'none' : a.err || 'rien'))}</span><a class="link" href="${g ? gadmin(g) : '#/admin'}">${te('gd.annSet')}</a></p>` : '';
  return `<section class="box hbox">${tete}${note}${L.length ? `<div class="mq-an">${L.map(x => { const j = gid(x.g); return `<a class="g-${j}" href="${esc(x.url)}" ${ext}><small><i></i>${esc(g ? x.by : gshort(j))}<span>${esc(fjour(x.at))}</span></small>${x.t ? `<b>${esc(x.t)}</b>` : ''}${x.x ? `<p>${esc(x.x)}</p>` : ''}</a>`; }).join('')}</div>` : ''}</section>`;
}
// menu : la ligne d'un jeu, qui ouvre son accueil ; pas ouvert à la personne : un cadenas (horloge : demande ou validation en cours, page pas encore
// ouverte) ; fin : pastille en bout de ligne
export function ligne(g, fin = '') {
  const s = (me().games || {})[g] || 'soon', ok = has(me(), g);
  return `<a href="${ghref(g)}" data-p="game" data-r="${g === 'foxhole' ? 'fox' : g}" class="g-${g}${ok ? '' : ' nlock'}" title="${esc(ok ? gname(g) : gname(g) + ' : ' + (s === 'soon' ? etat(reg(me(), g)) : t('gd.st.' + s)))}">${GI[g]}<span>${esc(gname(g))}</span>${ok ? fin : `<i class="nlk">${s === 'no' || s === 'refused' ? SV.lock : SV.clock}</i>`}</a>`;
}
// menu de toute la guilde : les jeux ouverts à la personne et ceux qu'elle peut demander ; Foxhole : le total de ce qui attend dans ses outils (js/app.js)
export const menu = () => GAMES.filter(g => ouvert(me(), g) && (me().games || {})[g] !== 'soon').map(g => ligne(g, g === 'foxhole' ? '<em class="ncount" id="nfoxn" hidden></em>' : '')).join('');
// carte orange en bas du menu, hors de Foxhole
export const discordCard = () => `<div class="wc-h">${SV.chat}<span>${te('gd.dc')}</span></div><b class="mq-dn">${te('gd.dcN', { n: nf(MEMBRES_DC) + '+' })}</b><p>${te('gd.dcSub', { n: visibles(me()).length })}</p><a href="${DISCORD}" ${ext}>${te('gd.dcBtn')}<span>${SV.arrow}</span></a>`;

/* ---------- demande d'un rôle ---------- */
async function clicRole(e) {
  const b = e.target.closest('[data-role]'); if (!b || b.disabled) return;
  const g = b.dataset.role;
  if (!await ctx.ask({ title: t('gd.askQ', { g: gname(g) }), text: t(g === 'foxhole' ? 'gd.askTFox' : 'gd.askT'), ok: t('gd.askOk') })) return;
  b.disabled = true;
  try { const u = await call('roleAsk', { game: g }); ctx.toast(t('gd.asked')); ctx.setUser(u); }
  catch (x) { b.disabled = false; ctx.toast(ctx.errText(x), 'err'); }
}

/* ---------- page d'un jeu ---------- */
const tete = (g, html, cls = '', r = reg(me(), g)) => `<section class="gh-hero g-${g} ${cls}"><img src="${gimg(g)}" alt=""><div class="gh-ht"><p>${GI[g]}${esc(r.d)}</p><h2>${esc(gname(g))}</h2>${tags(r)}${html}</div></section>`;
export function game(view, g) {
  if (!has(me(), g)) return fermee(view, g);
  P = { k: 'jeu', g };
  loadJeu(g);
  const x = D.jeu[g], d = x.d, adm = adminOf(me(), g), rows = EV.gameRows(g), n = asks(g), prep = !ouvert(me(), g);
  const ajout = EV.canAdd(g) ? `<button type="button" class="btn sm" data-new="${g}">${SV.plus}<span>${te('ev.new')}</span></button>` : '';
  const parts = [
    ['demo', ctx.demoBar()],
    ['hero', tete(g, adm ? `<div class="gh-ha"><a class="btn" href="${gadmin(g)}">${SV.pencil}<span>${te('gd.edit')}</span>${n ? `<em class="ncount">${n}</em>` : ''}</a></div>` : '')],
    // page pas ouverte : seuls ses admins sont là
    ['prep', prep ? `<section class="box gh-prep"><p class="mq-note">${SV.lock}<span>${te('gd.prep', { e: etat(reg(me(), g)) })}</span>${me().site ? `<a class="link" href="#/admin">${te('gd.prepSet')}</a>` : ''}</p></section>` : ''],
    ['next', `<section class="box hbox"><div class="shead"><h2>${te('gd.next')}</h2><a class="link" href="#/evenements?jeu=${g}">${te('ev.homeAll')}</a></div>${!rows ? '<p class="empty">…</p>' : rows.length ? rows.join('') : `<p class="empty">${te('gd.nextNone')}</p>`}${ajout ? `<div class="gh-add">${ajout}</div>` : ''}</section>`],
    ['ann', d ? annonces(d.ann, g) : ''],
    ['info', infos(d, g)],
    ['mb', membres(d, g, x)]
  ];
  peindre(view, 'jeu-' + g, `<div class="wrap home mq ghome">${trou('demo')}${trou('hero')}${trou('prep')}<div class="mq-2"><div class="mq-col">${trou('next')}${trou('ann')}</div><div class="mq-col">${trou('info')}${trou('mb')}</div></div></div>`, parts,
    root => {
      EV.homeBind(root, ctx.redraw);
      root.addEventListener('click', e => {
        if (e.target.closest('[data-new]')) EV.create('', g);
        if (e.target.closest('[data-mb]')) { D.mb[g] = true; ctx.redraw(); }
      });
    });
}
// mot d'accueil et liens écrits par les admins du jeu ; rien : pas de bloc (aux admins : quoi ajouter)
export function infos(d, g) {
  if (!d) return '';
  const adm = adminOf(me(), g);
  if (!d.t && !d.l.length) return adm ? `<section class="box hbox"><div class="shead"><h2>${te('gd.about')}</h2></div><p class="mq-note">${SV.pencil}<span>${te('gd.aboutNone')}</span><a class="link" href="${gadmin(g)}">${te('gd.edit')}</a></p></section>` : '';
  return `<section class="box hbox"><div class="shead"><h2>${te(d.t ? 'gd.about' : 'gd.links')}</h2></div>${d.t ? `<div class="gh-t">${EV.richText(d.t)}</div>` : ''}${d.l.length ? `<div class="mq-lks">${d.l.map(([n, h]) => `<a class="mq-lkb" href="${esc(h)}" ${ext}>${SV.link}${esc(n)}</a>`).join('')}</div>` : ''}</section>`;
}
// ceux qui ont le rôle sur Discord, admins d'abord : [nom, 1 si admin du jeu]
function membres(d, g, x) {
  const box = h => `<section class="box hbox"><div class="shead"><div>${d && d.members ? `<p>${te(d.members.l.length > 1 ? 'gd.mbN' : 'gd.mb1', { n: nf(d.members.l.length) })}</p>` : ''}<h2>${te('gd.mb')}</h2></div></div>${h}</section>`;
  if (!d) return box(`<p class="empty">${x.err ? esc(x.err) : '…'}</p>`);
  if (!d.members) return box(`<p class="empty">${te('gd.mbNo')}</p>`);
  const L = d.members.l, court = !D.mb[g] && L.length > MB_N + 4;
  return box(L.length ? `<ul class="gh-mb">${(court ? L.slice(0, MB_N) : L).map(([n, a]) => `<li${a ? ' class="adm"' : ''}><span class="avatar">${esc((String(n).match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase())}</span><b>${esc(n)}</b>${a ? `<small>${te('role.admin')}</small>` : ''}</li>`).join('')}</ul>${court ? `<button type="button" class="btn sm ghost gh-all" data-mb>${te('gd.mbAll', { n: nf(L.length) })}</button>` : ''}` : `<p class="empty">${te('gd.mbNone')}</p>`);
}
// accueil de Foxhole (js/app.js) : mot d'accueil, liens et annonces de l'admin du jeu, seulement s'il y en a
export function foxExtras() {
  const g = 'foxhole'; loadJeu(g); P = { k: 'fox', g };
  const d = D.jeu[g].d; if (!d) return '';
  const a = d.ann && d.ann.l.length ? annonces(d.ann, g) : '', i = d.t || d.l.length ? infos(d, g) : '';
  return a || i ? `<div class="mq gh-fx">${i}${a}</div>` : '';
}

// page fermée : pourquoi, et quoi faire (rôle à demander, demande envoyée ou refusée, grade à valider ; jeu en pause, fermé ou pas encore ouvert : rien)
export function fermee(view, g) {
  const st = (me().games || {})[g] || 'soon', fox = g === 'foxhole', r = reg(me(), g);
  // rien à demander : « arrive bientôt » (nom de départ), sinon le nom de l'état
  const q = st !== 'soon' ? st : r.e === 'soon' && !r.n ? 'soon' : r.a === 'pause' ? 'pause' : 'off', cle = 'fermee-' + g + q + etat(r);
  P = { k: 'fermee', g };
  const verif = `<button type="button" class="btn${st === 'refused' ? '' : ' brass'}" data-verif>${te(st === 'wait' ? 'gd.lk.check0' : 'gd.lk.check')}</button>`;
  const btn = { no: `<button type="button" class="btn brass" data-role="${g}">${te('gd.ask')}</button>`, asked: verif + `<button type="button" class="btn ghost" data-annule>${te('gd.lk.cancel')}</button>`,
    refused: `<a class="btn brass" href="${DISCORD}" ${ext}>${te('gd.dcBtn')}</a>` + verif, wait: verif, soon: '' }[st] || '';
  const txt = st === 'no' ? t(fox ? 'gd.lk.noFox' : 'gd.lk.noT', { g: gname(g) }) : t(fox && st === 'asked' ? 'gd.lk.askedFox' : 'gd.lk.' + q + 'T');
  peindre(view, cle, `<div class="wrap home mq ghome">${trou('demo')}${trou('hero')}${trou('box')}</div>`, [
    ['demo', ctx.demoBar()], ['hero', tete(g, '', 'ferme a-' + esc(r.a))],
    ['box', `<section class="box gh-lk"><i>${st === 'no' || st === 'refused' ? SV.lock : SV.clock}</i><div><h3>${te('gd.lk.' + q, { g: gname(g), e: etat(r) })}</h3><p>${esc(txt)}</p></div>${btn ? `<div class="acts">${btn}</div>` : ''}</section>`]
  ], root => root.addEventListener('click', async e => {
    clicRole(e);
    const v = e.target.closest('[data-verif]'), a = e.target.closest('[data-annule]'), b = v || a;
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      const u = await call(v ? 'me' : 'roleCancel', v ? { now: 1 } : { game: g });
      b.disabled = false;
      ctx.toast(a ? t('gd.lk.canceled') : has(u, g) ? t('gd.lk.open', { g: gname(g) }) : t(u.games && u.games[g] === 'wait' && st !== 'wait' ? 'gd.lk.wait' : st === 'wait' ? 'gd.lk.checkNo0' : 'gd.lk.checkNo'), a || has(u, g) ? 'ok' : 'err');
      ctx.setUser(u);
    } catch (x) { b.disabled = false; ctx.toast(ctx.errText(x), 'err'); }
  }));
  // demande en cours : compte relu toutes les minutes, la page s'ouvre toute seule
  clearInterval(poll); poll = null;
  if (!isMock() && (st === 'asked' || st === 'wait')) poll = setInterval(() => { if (document.visibilityState === 'visible') call('me').then(u => ctx.setUser(u)).catch(() => {}); }, 60e3);
}

/* ---------- admin : onglets (le site, puis chaque jeu dont la personne est admin) ---------- */
export function tabs(cur) {
  const L = [...(me().site ? [''] : []), ...adminGames(me())];
  if (L.length < 2) return '';
  return `<nav class="ad-tabs" aria-label="${te('ad.tabs')}">${L.map(g => { const n = g ? asks(g) : 0; return `<a href="${g ? gadmin(g) : '#/admin'}" class="g-${g || 'guilde'}${g === cur ? ' on' : ''}"${g === cur ? ' aria-current="page"' : ''}>${g ? GI[g] : SV.site}<span>${esc(g ? gname(g) : t('ad.site'))}</span>${n ? `<em class="ncount">${n}</em>` : ''}</a>`; }).join('')}</nav>`;
}
const chip = r => `<span class="rchip"><i style="background:${ctx.rcol(r.c)}"></i>${esc(r.n)}</span>`;
const erreur = (x, k) => `<section class="box"><h3>${te(k)}</h3><p class="note">${x ? esc(x) : '…'}</p></section>`;
// salons proposés, par catégorie ; annonces en premier
function salons(L, cur) {
  const cat = new Map(); L.forEach(c => { const k = c.a ? t('ad.an.first') : c.c || '—'; if (!cat.has(k)) cat.set(k, []); cat.get(k).push(c); });
  return `<option value="">${te('ad.an.none')}</option>${[...cat].map(([k, x]) => `<optgroup label="${esc(k)}">${x.map(c => `<option value="${esc(c.id)}"${c.id === cur ? ' selected' : ''}>#${esc(c.n)}</option>`).join('')}</optgroup>`).join('')}${cur && !L.some(c => c.id === cur) ? `<option value="${esc(cur)}" selected>${te('ad.an.gone')}</option>` : ''}`;
}

/* ---------- admin du site : jeux, salon des annonces, comptes ---------- */
export function site(view) {
  P = { k: 'site', g: '' };
  view.innerHTML = `<div class="wrap ad" id="ads">${ctx.demoBar()}${tabs('')}<div id="adsb"></div></div>`;
  const root = $('#ads', view);
  root.addEventListener('click', siteClic);
  root.addEventListener('input', e => { if (e.target.id !== 'adfind') return; D.find = e.target.value; D.all = false; $('#adusers').innerHTML = comptes(); });
  root.addEventListener('change', async e => {
    if (e.target.id !== 'adann') return;
    const s = e.target; s.disabled = true;
    try { const r = await call('siteAnn', { chan: s.value }); D.site.ann = r.ann; D.now = r.now; D.at = 0; ctx.toast(t('ad.an.saved')); load(true).then(() => ctx.redraw()).catch(() => {}); }
    catch (x) { ctx.toast(ctx.errText(x), 'err'); }
    siteDraw();
  });
  siteDraw();
  call('siteAdmin').then(d => { D.site = d; D.siteErr = ''; ask(d.ask); }).catch(x => { D.siteErr = ctx.errText(x); }).finally(siteDraw);
}
function siteDraw() {
  const box = $('#adsb'); if (!box || !P || P.k !== 'site') return;
  const d = D.site;
  if (!d) { box.innerHTML = erreur(D.siteErr, 'ad.s.games'); return; }
  const e = D.now && D.now.err, l = D.now && D.now.l[0];
  box.innerHTML = `<section class="box hbox"><div class="shead"><div><p>${te('ad.s.gamesT')}</p><h2>${te('ad.s.games')}</h2></div></div><div class="ad-gs">${d.games.map(jeuLigne).join('')}</div></section>
    ${d.etats ? `<section class="box hbox"><div class="shead"><div><p>${te('ad.e.t')}</p><h2>${te('ad.e.title')}</h2></div><button type="button" class="btn sm" data-etat="">${SV.plus}<span>${te('ad.e.new')}</span></button></div><div class="ad-es">${d.etats.map(etatLigne).join('')}</div></section>` : ''}
    <section class="box hbox"><div class="shead"><div><p>${te('ad.an.t')}</p><h2>${te('ad.an.title')}</h2></div></div>
      <label class="field ad-an"><span>${te('ad.an.chan')}</span><select id="adann">${salons(d.chans, d.ann)}</select></label>${e ? `<p class="mq-note">${SV.warn}<span>${te('gd.annErr.' + e)}</span></p>` : l ? `<p class="note">${te('ad.an.last', { t: l.t || l.x })}</p>` : ''}</section>
    <section class="box hbox"><div class="shead"><div><p>${te('ad.u.t')}</p><h2>${te('ad.u.title')}<span class="count">${d.users.length}</span></h2></div>
      <label class="ad-find">${SV.search}<input type="search" id="adfind" value="${esc(D.find)}" placeholder="${te('ad.u.find')}" aria-label="${te('ad.u.find')}" autocomplete="off"></label></div><div id="adusers">${comptes()}</div></section>`;
}
// réglages d'un jeu tels que l'admin du site les reçoit, avec son état ; script pas à jour (sans etats) : page ouverte ou non
const etatDe = id => D.site.etats.find(e => e.id === id) || ETATS0.find(e => e.id === id) || ETATS0[1];
const regle = x => reg({ games: { [x.id]: x.s ? 'member' : 'soon' }, jeux: { [x.id]: D.site.etats ? { ...x, ...deEtat(etatDe(x.e)) } : {} } }, x.id);
const deEtat = e => ({ e: e.id, n: e.n, c: e.c, a: e.a });
const nomEtat = e => e.n || t('gd.e.' + e.id);
// un état : son étiquette, qui entre, et combien de jeux l'ont
function etatLigne(e) {
  const n = D.site.games.filter(x => x.e === e.id).length;
  return `<button type="button" class="ad-e" data-etat="${esc(e.id)}" aria-label="${te('ad.e.editN', { n: nomEtat(e) })}"><span class="gtags"><i class="c-${esc(e.c)}">${esc(nomEtat(e))}</i></span><em>${te(n > 1 ? 'ad.e.n' : n ? 'ad.e.n1' : 'ad.e.n0', { n })}</em><small>${te('ad.e.a.' + e.a)}</small></button>`;
}
function jeuLigne(x) {
  const g = x.id, nom = id => (D.site.users.find(u => u.id === id) || {}).pseudo || '?', n = (D.site.ask || {})[g] || 0;
  const qui = [...x.a.map(chip), ...x.p.map(id => `<span class="rchip">${esc(nom(id))}</span>`)].join('');
  return `<article class="ad-g g-${g}"><img src="${gimg(g)}" alt=""><div class="ad-gn"><h3>${esc(gname(g))}</h3>${tags(regle(x))}${n ? `<a class="link" href="${gadmin(g)}">${te(n > 1 ? 'ad.s.asks' : 'ad.s.ask1', { n })}</a>` : ''}</div>
    <dl><div><dt>${te('ad.s.access')}</dt><dd>${x.fixe ? `<em>${te('ad.s.fox')}</em>` : x.r.map(chip).join('') || `<em>${te('ad.s.none')}</em>`}</dd></div><div><dt>${te('ad.s.admins')}</dt><dd>${qui || `<em>${te('ad.s.siteOnly')}</em>`}</dd></div></dl>
    <button type="button" class="btn sm" data-jeu="${g}" aria-label="${te('ad.s.editN', { g: gname(g) })}">${SV.pencil}<span>${te('ev.edit')}</span></button></article>`;
}
const UN = 40;                 // comptes affichés avant « Tout afficher »
function comptes() {
  const q = pli(D.find).trim(), L = D.site.users.filter(u => !q || pli(u.pseudo + ' ' + u.username).includes(q)).sort((a, b) => b.lastSeen - a.lastSeen), court = !D.all && L.length > UN + 5;
  if (!L.length) return `<p class="empty">${te('ad.u.none')}</p>`;
  return `<ul class="ad-us">${(court ? L.slice(0, UN) : L).map(u => `<li class="${u.role === 'blocked' ? 'off' : ''}"><div class="mrow">${ctx.avatarHTML(u)}<span><b>${esc(u.pseudo || u.username || '?')}</b>${u.site ? ` <span class="tag">${te('ad.u.site')}</span>` : ''}${u.self ? ` <small>(${te('admin.you')})</small>` : ''}${ctx.rankHTML(u.rank)}</span></div>
    <span class="ad-ug">${u.role === 'blocked' ? `<em>${te('role.blocked')}</em>` : u.left ? `<em>${te('ad.u.left')}</em>` : u.games.map(g => `<i class="g-${g}" title="${esc(gname(g))}">${GI[g]}</i>`).join('')}</span><small class="ad-us-d">${u.lastSeen ? esc(ctx.ago(u.lastSeen)) : '-'}</small>
    ${u.self || u.owner || u.auto ? '<span></span>' : `<button type="button" class="btn sm ${u.role === 'blocked' ? 'ghost' : 'danger'}" data-bloque="${esc(u.id)}">${te(u.role === 'blocked' ? 'ad.u.unblock' : 'ad.u.block')}</button>`}</li>`).join('')}</ul>${court ? `<button type="button" class="btn sm ghost gh-all" data-tous>${te('ad.u.all', { n: L.length })}</button>` : ''}`;
}
async function siteClic(e) {
  const j = e.target.closest('[data-jeu]'), b = e.target.closest('[data-bloque]'), s = e.target.closest('[data-etat]');
  if (j) return jeuForm(D.site.games.find(x => x.id === j.dataset.jeu));
  if (s) return etatForm(D.site.etats.find(x => x.id === s.dataset.etat));
  if (e.target.closest('[data-tous]')) { D.all = true; $('#adusers').innerHTML = comptes(); return; }
  if (!b) return;
  const u = D.site.users.find(x => x.id === b.dataset.bloque), on = u.role !== 'blocked', n = u.pseudo || u.username || '?';
  if (on && !await ctx.ask({ title: t('ad.u.blockQ', { n }), text: t('ad.u.blockT'), ok: t('ad.u.block'), danger: true })) return;
  b.disabled = true;
  try { D.site = await call('siteBlock', { id: u.id, on }); ctx.toast(t(on ? 'ad.u.blockOk' : 'ad.u.unblockOk', { n })); ask(D.site.ask); }
  catch (x) { ctx.toast(ctx.errText(x), 'err'); }
  siteDraw();
}
// site relu après un changement de jeu ou d'état : page admin, menu et accueil
function siteLu(d) { D.site = d; ask(d.ask); siteDraw(); ctx.moi(); }
const option = (n, v, on, h, attr = '') => `<label><input type="radio" name="${n}" value="${esc(v)}"${on ? ' checked' : ''}${attr}>${h}</label>`;
// un jeu : guilde ou serveur, état et phrase sous le nom, avec l'image de l'accueil refaite à chaque choix ; puis rôles qui ouvrent la page, rôles et
// personnes qui en sont admins. Foxhole : grades fixes, et seulement les états qui laissent entrer le régiment
function jeuForm(x) {
  const g = x.id, r = regle(x), PK = x.fixe ? [] : ['r', 'a', 'p'], vieux = !D.site.etats, st = { r: x.r.map(o => o.id), a: x.a.map(o => o.id), p: [...x.p] };
  const roles = D.site.roles, gens = D.site.users.filter(u => u.role !== 'blocked').map(u => ({ id: u.id, n: u.pseudo || u.username || '?', c: '' }));
  const src = { r: roles, a: roles, p: gens }, max = { r: 10, a: 10, p: 30 };
  const m = EV.modal(`${EV.mhead(esc(gname(g)))}<div class="ad-f">
      ${vieux ? `<p class="mq-note">${SV.warn}<span>${te('ad.f.old')}</span></p>` : `<div class="ad-pv" data-pv></div>
      <div class="field"><span>${te('ad.f.k')}</span><div class="ad-seg" role="radiogroup" aria-label="${te('ad.f.k')}">${TYPES.map(k => option('adk', k, r.k === k, `<span>${te('ad.f.k.' + k)}</span>`)).join('')}</div></div>
      <div class="field"><span>${te('ad.f.e')}</span><div class="ad-seg" role="radiogroup" aria-label="${te('ad.f.e')}" data-es></div><small class="note" data-et aria-live="polite"></small></div>
      <label class="field"><span>${te('ad.f.d')}</span><input id="add" maxlength="40" value="${esc(r.d)}" placeholder="${te('ad.f.dP')}" autocomplete="off"></label>`}
      ${PK.map(k => `<div class="field"><span>${te('ad.f.' + k)}</span><div class="ad-pk" data-pk="${k}"></div></div>`).join('')}
      ${x.fixe ? '' : `<p class="note">${te('ad.f.pT')}</p>`}</div>
    <div class="macts"><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button type="button" class="btn brass" id="adsave">${te('ev.save')}</button></div>`, 'wide');
  // états à choisir, et un bouton pour en créer un : il est choisi tout de suite
  const etats = () => {
    if (vieux) return;
    $('[data-es]', m.w).innerHTML = D.site.etats.filter(e => !x.fixe || e.a === 'on' || e.a === 'pause').map(e => option('ade', e.id, r.e === e.id, `<span class="c-${esc(e.c)}"></span>`)).join('') + `<button type="button" class="ad-new" data-new>${SV.plus}${te('ad.e.new')}</button>`;
    voir();
  };
  // image de l'accueil, noms des états accordés, et qui entre
  const voir = () => {
    $('[data-pv]', m.w).innerHTML = `<div class="mq-g big g-${g} a-${esc(r.a)}"><img src="${gimg(g)}" alt=""><span></span>${bas(g, r)}</div>`;
    $$('[name=ade]', m.w).forEach(i => { i.nextElementSibling.textContent = etat({ ...deEtat(etatDe(i.value)), k: r.k }); });
    $('[data-et]', m.w).textContent = t('ad.e.a.' + r.a) + (x.fixe ? ' ' + t('ad.f.fox') : '');
  };
  etats();
  m.w.addEventListener('change', e => {
    if (e.target.name === 'adk') r.k = e.target.value; else if (e.target.name === 'ade') Object.assign(r, deEtat(etatDe(e.target.value))); else return;
    voir();
  });
  const rond = (k, o) => k === 'p' ? '' : `<i style="background:${ctx.rcol(o.c)}"></i>`;
  // choix en pastilles, puis recherche ; ses propositions sont refaites à chaque lettre
  const draw = (k, focus) => {
    const el = $(`[data-pk="${k}"]`, m.w), sel = st[k].map(id => src[k].find(o => o.id === id)).filter(Boolean);
    el.innerHTML = `<div class="ad-ch">${sel.map(o => `<span class="rchip">${rond(k, o)}${esc(o.n)}<button type="button" data-x="${esc(o.id)}" aria-label="${te('ad.f.del', { n: o.n })}">${SV.close}</button></span>`).join('') || `<em>${te('ad.f.none')}</em>`}</div>
      ${st[k].length < max[k] ? `<div class="ad-in">${SV.search}<input type="search" placeholder="${te(k === 'p' ? 'ad.f.findP' : 'ad.f.findR')}" aria-label="${te('ad.f.' + k)}" autocomplete="off"><div class="ad-sg" hidden></div></div>` : ''}`;
    const i = $('input', el); if (focus && i) i.focus();
  };
  const propose = i => {
    const k = i.closest('.ad-pk').dataset.pk, f = pli(i.value).trim(), box = i.nextElementSibling;
    box.hidden = !f;
    box.innerHTML = f ? src[k].filter(o => !st[k].includes(o.id) && pli(o.n).includes(f)).slice(0, 7).map(o => `<button type="button" data-add="${esc(o.id)}">${rond(k, o)}${esc(o.n)}</button>`).join('') || `<em>${te('ad.u.none')}</em>` : '';
  };
  PK.forEach(k => draw(k));
  m.w.addEventListener('input', e => { if (e.target.closest('.ad-in')) propose(e.target); if (e.target.id === 'add') { r.d = e.target.value.trim(); voir(); } });
  m.w.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.ad-in input')) return; e.preventDefault(); const b = $('[data-add]', e.target.parentElement); if (b) b.click(); });
  m.w.addEventListener('click', e => {
    if (e.target.closest('[data-new]')) return etatForm(null, id => { const n = etatDe(id); if (!x.fixe || n.a === 'on' || n.a === 'pause') Object.assign(r, deEtat(n)); etats(); });
    const p = e.target.closest('.ad-pk'), add = e.target.closest('[data-add]'), x0 = e.target.closest('[data-x]');
    if (!p || !(add || x0)) return;
    const k = p.dataset.pk;
    if (add) st[k].push(add.dataset.add); else st[k] = st[k].filter(id => id !== x0.dataset.x);
    draw(k, true);
  });
  $('#adsave', m.w).addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    // phrase de départ gardée : null, elle reste traduite ; s : pour un script pas à jour
    try { const d = await call('siteSave', { game: g, k: r.k, e: r.e, d: r.d === gsub(g) ? null : r.d, s: r.a === 'on' || r.a === 'pause' ? 1 : 0, ...st }); m.close(); ctx.toast(t('ad.s.saved', { g: gname(g) })); D.jeu[g] = {}; delete D.adm[g]; siteLu(d); }
    catch (x1) { b.disabled = false; ctx.toast(ctx.errText(x1), 'err'); }
  });
}
// un état : nom, couleur, qui entre ; e : rien pour un nouveau ; fin(id) : après l'enregistrement. Utilisé par un jeu : pas supprimé
function etatForm(e, fin) {
  const v = e ? { n: nomEtat(e), c: e.c, a: e.a } : { n: '', c: 'bleu', a: 'on' }, pris = e ? D.site.games.filter(x => x.e === e.id) : [], fox = pris.some(x => x.fixe);
  const m = EV.modal(`${EV.mhead(te(e ? 'ad.e.edit' : 'ad.e.new'))}<form class="ad-f" id="adef" autocomplete="off" novalidate>
      <label class="field"><span>${te('ad.e.name')}</span><input name="n" maxlength="20" required value="${esc(v.n)}" placeholder="${te('ad.e.nameP')}"></label>
      <div class="field"><span>${te('ad.e.c')}</span><div class="ad-co" role="radiogroup" aria-label="${te('ad.e.c')}">${COULEURS.map(c => option('c', c, v.c === c, `<span class="c-${c}" title="${te('ad.e.c.' + c)}"></span>`, ` aria-label="${te('ad.e.c.' + c)}"`)).join('')}</div></div>
      <div class="field"><span>${te('ad.e.a')}</span><div class="ad-ac" role="radiogroup" aria-label="${te('ad.e.a')}">${ACCES.map(a => option('a', a, v.a === a, `<span>${te('ad.e.a.' + a)}</span>`, fox && a !== 'on' && a !== 'pause' ? ' disabled' : '')).join('')}</div>${fox ? `<small class="note">${te('err.state_fox')}</small>` : ''}</div>
      <div class="field"><span>${te('ad.e.pv')}</span><div class="ad-ep" data-pv></div></div>
      ${pris.length ? `<p class="note">${te('ad.e.used', { l: pris.map(x => gname(x.id)).join(', ') })}</p>` : ''}
      <div class="macts">${e && !pris.length ? `<button type="button" class="btn danger" data-del>${te('ad.e.del')}</button>` : ''}<button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button type="submit" class="btn brass">${te('ev.save')}</button></div></form>`);
  const f = $('#adef', m.w), b = $('[type=submit]', f);
  const voir = () => { v.n = f.n.value.trim(); v.c = f.c.value; v.a = f.a.value; $('[data-pv]', f).innerHTML = `<span class="gtags"><i class="c-${v.c}">${esc(v.n || '…')}</i></span>`; };
  const envoie = async (o, ok) => {
    b.disabled = true;
    try { const d = await call('siteEtat', o); m.close(); ctx.toast(ok); siteLu(d); if (fin) fin(d.etat); }
    catch (x) { b.disabled = false; ctx.toast(ctx.errText(x), 'err'); }
  };
  voir(); f.n.focus();
  f.addEventListener('input', voir);
  f.addEventListener('submit', x => {
    x.preventDefault();
    if (!v.n) { ctx.toast(t('ad.e.nameNo'), 'err'); f.n.focus(); return; }
    // nom de départ gardé : null, il reste traduit
    envoie({ id: e ? e.id : '', n: e && ETATS0.some(y => y.id === e.id) && v.n === t('gd.e.' + e.id) ? null : v.n, c: v.c, a: v.a }, t('ad.e.saved', { n: v.n }));
  });
  const del = $('[data-del]', f);
  if (del) del.addEventListener('click', async () => { if (await ctx.ask({ title: t('ad.e.delQ', { n: nomEtat(e) }), text: t('ad.e.delT'), ok: t('ad.e.del'), danger: true })) envoie({ id: e.id, del: 1 }, t('ad.e.deleted', { n: nomEtat(e) })); });
}

/* ---------- admin d'un jeu : demandes de rôle (#adask), puis sa page d'accueil (#adpage : mot d'accueil, liens, salon des annonces) ---------- */
export function gameAdmin(view, g) {
  view.innerHTML = `<div class="wrap ad" id="adg">${ctx.demoBar()}${tabs(g)}<div id="adask"></div><div id="adpage"></div></div>`;
  adminJeu($('#adg', view), g);
}
// Foxhole : mêmes blocs autour de son admin (guerre, demandes, membres… : js/app.js)
export const foxAdmin = root => adminJeu(root, 'foxhole');
function adminJeu(root, g) {
  P = { k: 'admin', g };
  adminLier(root, g); demandesDraw(g); pageDraw(g);
  call('jeuAdmin', { game: g }).then(d => { D.adm[g] = { d }; }).catch(x => { D.adm[g] = { ...D.adm[g], err: ctx.errText(x) }; }).finally(() => {
    if (!P || P.k !== 'admin' || P.g !== g) return;
    demandesDraw(g);
    const p = $('#adpage'); if (!p.contains(document.activeElement)) pageDraw(g);   // quelqu'un écrit déjà : son texte reste
  });
}
// texte, liens et salon des annonces de la page d'accueil du jeu
function pageDraw(g) {
  const el = $('#adpage'); if (!el) return;
  const x = D.adm[g] || {}, d = x.d;
  el.innerHTML = !d ? erreur(x.err, 'ad.g.page') : `<section class="box hbox"><div class="shead"><div><p>${te('ad.g.pageT', { g: gname(g) })}</p><h2>${te('ad.g.page')}</h2></div><a class="link" href="${ghref(g)}">${te('ad.g.see')}</a></div>
      <form class="ad-f" id="adform" autocomplete="off" novalidate>
        <label class="field"><span>${te('ad.g.text')}</span><textarea name="t" maxlength="1500" rows="5" placeholder="${te('ad.g.textP')}">${esc(d.t)}</textarea></label>
        <div class="field"><span>${te('gd.links')}</span><div class="ad-ls" id="adls">${d.l.map(lien).join('')}</div><button type="button" class="btn sm ghost" data-ladd${d.l.length >= 8 ? ' hidden' : ''}>${SV.plus}<span>${te('ad.g.lAdd')}</span></button></div>
        <label class="field"><span>${te('ad.g.ann')}</span><select name="ann">${salons(d.chans, d.ann)}</select><small class="note">${te('ad.g.annT')}</small></label>
        <div class="acts"><button type="submit" class="btn brass">${te('ad.g.save')}</button></div></form></section>`;
}
const lien = ([n, h] = ['', '']) => `<div class="ad-l"><input data-ln maxlength="40" value="${esc(n)}" placeholder="${te('ad.g.lName')}" aria-label="${te('ad.g.lName')}"><input data-lh maxlength="300" inputmode="url" value="${esc(h)}" placeholder="https://…" aria-label="${te('ad.g.lUrl')}"><button type="button" class="icon-btn" data-ldel title="${te('ad.g.lDel')}" aria-label="${te('ad.g.lDel')}">${SV.close}</button></div>`;
// demandes de rôle en attente ; Foxhole : seulement s'il y en a (son bloc « Demandes d'accès » dit déjà qu'il n'y en a pas)
function demandesDraw(g) {
  const el = $('#adask'); if (!el) return;
  const x = D.adm[g] || {}, d = x.d, L = d ? d.asks : [], fox = g === 'foxhole';
  if (!L.length && (fox || !d)) { el.innerHTML = ''; return; }
  el.innerHTML = `<section class="box hbox"><div class="shead"><div>${L.length ? `<p>${te(fox ? 'ad.g.asksFox' : 'ad.g.asksT', { r: d.roles.map(r => r.n).join(', ') || gname(g) })}</p>` : ''}<h2>${te(fox ? 'ad.g.asksF' : 'ad.g.asks')}${L.length ? `<span class="count">${L.length}</span>` : ''}</h2></div></div>
    ${L.length ? L.map(u => `<div class="req"><div class="rq-id">${ctx.avatarHTML(u, 'lg')}<div><b>${esc(u.pseudo || '?')}</b>${u.username ? `<small>@${esc(u.username)}</small>` : ''}<small>${te('ad.g.at', { t: ctx.ago(u.at) })}</small></div></div>${u.roles.length ? `<div class="rq-roles">${u.roles.map(chip).join('')}</div>` : ''}
      <div class="acts"><button type="button" class="btn brass" data-fait="${esc(u.id)}">${te(fox ? 'ad.g.doneFox' : 'ad.g.done')}</button><button type="button" class="btn danger" data-non="${esc(u.id)}">${te('admin.refuse')}</button></div></div>`).join('') : `<p class="empty">${te('ad.g.asksNone')}</p>`}</section>`;
}
function adminLier(root, g) {
  root.addEventListener('click', async e => {
    const f = e.target.closest('[data-fait]'), n = e.target.closest('[data-non]'), b = f || n;
    if (b) {
      const u = D.adm[g].d.asks.find(x => x.id === (b.dataset.fait || b.dataset.non)); if (!u) return;
      b.disabled = true;
      try { D.adm[g] = { d: await call('roleDone', { game: g, id: u.id, ok: !!f }) }; ctx.toast(t(!f ? 'ad.g.noOk' : g === 'foxhole' ? 'ad.g.doneOkF' : 'ad.g.doneOk', { n: u.pseudo || '?' })); traite(g); demandesDraw(g); if (g === 'foxhole') ctx.done(); }
      catch (x) { b.disabled = false; ctx.toast(ctx.errText(x), 'err'); }
      return;
    }
    const L = $('#adls'), add = $('[data-ladd]');
    if (e.target.closest('[data-ladd]')) { L.insertAdjacentHTML('beforeend', lien()); L.lastElementChild.firstElementChild.focus(); }
    else if (e.target.closest('[data-ldel]')) e.target.closest('.ad-l').remove();
    else return;
    add.hidden = L.children.length >= 8;
  });
  root.addEventListener('submit', async e => {
    if (e.target.id !== 'adform') return;
    e.preventDefault();
    const f = e.target, b = $('[type=submit]', f), l = $$('.ad-l', f).map(x => [$('[data-ln]', x).value.trim(), $('[data-lh]', x).value.trim(), x]).filter(x => x[0] || x[1]);
    const faux = l.find(x => !x[0] || !/^https:\/\/[^\s<>"']+$/i.test(x[1]));
    if (faux) { ctx.toast(t(faux[0] ? 'err.event_link' : 'ad.g.lNo'), 'err'); $(faux[0] ? '[data-lh]' : '[data-ln]', faux[2]).focus(); return; }
    b.disabled = true;
    try { D.adm[g] = { d: await call('jeuSave', { game: g, t: f.t.value.trim(), l: l.map(x => [x[0], x[1]]), ann: f.ann.value }) }; D.jeu[g] = { d: (D.jeu[g] || {}).d }; ctx.toast(t('ad.g.saved')); pageDraw(g); }
    catch (x) { b.disabled = false; ctx.toast(ctx.errText(x), 'err'); }
  });
}
