import { CONFIG } from './config.js';
import { t, setLang, lang, LANGS, locale, dur } from './i18n.js';
import { call, isMock, session, initMock, snap } from './api.js';
import * as W from './warapi.js';
import { EDGE, FULL, MAX_MP, readImage, analyse, measure, isBig, crop, nearest } from './tech.js';
import * as BK from './bunker.js';
import * as CO from './couts.js';
import * as SK from './stock.js';
import * as CV from './convoi.js';
import * as TD from './todo.js';
import * as IN from './intel.js';
import * as CM from './commandes.js';
import * as EV from './events.js';
import * as AR from './arbre.js';
import * as ER from './engine.js';
import * as MO from './mot.js';
import * as GD from './guilde.js';
import * as MD from './medailles.js';
import * as PM from './promotions.js';
import { GAMES, GI, gname, ghref, gadmin, gslug, has, adminOf, adminGames, withGames, ouvert } from './jeux.js';
import { burst, shower } from './confetti.js';
import { MAJ } from './maj.js';

const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
// posées à la main ; hôtels de ville, reliques et safe houses viennent de l'API Foxhole
const MAKE = ['tunnel', 'bunker', 'encampment'];
const STATUSES = ['gold', 'dark', 'green', 'orange', 'red', 'empty'];
const ROUTES = { accueil: 'home', foxhole: 'fox', evenements: 'events', carte: 'map', intel: 'intel', statistiques: 'stats', tech: 'tech', bunker: 'bunker', couts: 'costs', todo: 'todo', stock: 'stock', commandes: 'order', medailles: 'medal', promotions: 'prom', admin: 'site', 'engine-room': 'engine' };
const SLUG = { home: 'accueil', events: 'evenements', map: 'carte', intel: 'intel', stats: 'statistiques', tech: 'tech', bunker: 'bunker', costs: 'couts', todo: 'todo', stock: 'stock', order: 'commandes', medal: 'medailles', prom: 'promotions', engine: 'engine-room', estats: 'engine-room/statistiques' };
const TITLE = { home: 'nav.home', events: 'nav.events', map: 'nav.map', intel: 'nav.intel', stats: 'nav.stats', tech: 'nav.tech', bunker: 'nav.bunker', costs: 'nav.costs', todo: 'nav.todo', order: 'nav.facOrders', medal: 'nav.medals', prom: 'nav.promos', site: 'ad.siteT', engine: 'nav.engine', estats: 'nav.estats' };
// home : accueil de la guilde ; fox : accueil de Foxhole ; game : accueil d'un autre jeu (S.game) ; site, admin, gadmin : admin du site, de Foxhole, d'un autre jeu
const PAGES = ['home', 'fox', 'game', 'events', 'map', 'intel', 'stats', 'tech', 'bunker', 'costs', 'todo', 'stock', 'order', 'medal', 'prom', 'site', 'admin', 'gadmin', 'engine', 'estats'];
// pages de Foxhole (son menu, recherche, carte de la guerre) : un grade sur Discord et la validation d'un admin de Foxhole
const FOX = new Set(['fox', 'map', 'intel', 'stats', 'tech', 'bunker', 'costs', 'todo', 'stock', 'order', 'medal', 'prom', 'admin', 'engine', 'estats']);
const foxOn = () => has(S.user, 'foxhole');
// jeu d'une page ('' : toute la guilde) ; le calendrier ouvert depuis un jeu (?jeu=) est encore dans ce jeu
const jeuDe = ({ page, g, q }) => { if (FOX.has(page)) return 'foxhole'; if (page !== 'events') return g; const j = new URLSearchParams(q).get('jeu'); return GAMES.includes(j) ? j : ''; };
// démo : la page du propriétaire n'apparaît qu'avec ?demo&proprio
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const S = {
  meta: null, user: null, war: { n: 0, active: false, start: 0 }, structures: [], recent: [], hist: null, users: null,
  offset: 0, lastSync: 0, act: Date.now(), sync: 'busy', page: 'home', game: '', query: {}, rail: localStorage.getItem('krgg.rail') !== '0',
  hide: load('krgg.hide', { types: [], statuses: [] }), view: null, sel: new Set(), moveIds: null, mode: null, map: null, mlayer: null,
  markers: new Map(), ghost: null, timers: [], tiles: null,
  points: [], marks: new Map(), marksSig: '', rmarkers: new Map(), card: null, circle: null, tip: null, rlayer: null, apiLayer: null,
  api: { items: [], at: 0, err: false, loading: null, icons: false }, links: new Map(), linkSig: '', tech: null, techLog: techLogEmpty(),
  bk: null, stock: { view: '', hex: '', town: '' }, navHex: '',
  // menu : groupe ouvert (un seul à la fois, gardé dans le navigateur ; Logistique la 1re fois), route déjà marquée
  navG: localStorage.getItem('krgg.navg') ?? 'logi', navR: '', lgDoc: false,
  jeu: '',   // jeu ouvert : le menu ne montre que lui ('' : toute la guilde)
  // menu Logistique rangé par chacun : réglage (krgg.navlogi), rangement en cours (engrenage), « Voir plus » ouvert, glisser en cours
  navPref: load('krgg.navlogi', {}), navEdit: false, navMore: false, navDrag: null, navLater: false, navNoClick: 0,
  // listV : version de la liste reçue (le script répond « same » si rien n'a changé) ; apiV : 2 = script avec cache ;
  // pend : saisies en cours d'envoi ; wgen : compteur d'écritures (une synchro partie avant une écriture est ignorée)
  listV: '', apiV: 1, primed: null, pend: 0, wgen: 0, again: false, meAt: 0, meBusy: false
};
S.hide = Object.assign({ types: [], statuses: [], api: [] }, S.hide);

// wiki de la guilde (nouvel onglet), en bas du menu
const WIKI = 'https://krgg.wiki/';
// menu Foxhole : catégorie de chaque page (son accueil et son admin : hors groupe)
const PGRP = { intel: 'front', todo: 'logi', stock: 'logi', costs: 'logi', tech: 'logi', order: 'fac', map: 'build', stats: 'build', bunker: 'build', engine: 'build', estats: 'build' };
const I = {
  burger: '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h12M3 18h18"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  events: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><rect x="7.5" y="13" width="3.5" height="3.5" rx=".8"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M9 4 3.5 6.5v13L9 17l6 3 5.5-2.5v-13L15 7z"/><path d="M9 4v13M15 7v13"/></svg>',
  intel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 12 18 6M12 2.5v3M21.5 12h-3"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.01"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M5 20V11M11 20V5M17 20v-6M3 20h18"/></svg>',
  estats: '<svg viewBox="0 0 24 24"><path d="M5 20V11M11 20V5M17 20v-6M3 20h18"/></svg>',
  // carte Engine Room : moteur (bloc à ailettes, cache-culbuteurs, volant), même trait que les autres icônes
  engine: '<svg viewBox="0 0 24 24"><path d="M4 9.5h11v9H4z"/><path d="M6 9.5V6.5h2.5v3M10.5 9.5V6.5H13v3M7 12.5v3M10 12.5v3"/><circle cx="17.5" cy="15" r="3"/><path d="M3 21h17"/></svg>',
  tech: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="9.5" y="7" width="5" height="10" rx="1.2"/><path d="M9.5 12.5h5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5.5 4 4L16 14l4 4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 4v10M8 10l4 4 4-4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  admin: '<svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v6c0 4.4 3.2 7.9 7.5 9 4.3-1.1 7.5-4.6 7.5-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></svg>',
  logout: '<svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg>',
  login: '<svg viewBox="0 0 24 24"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M14 7l5 5-5 5M19 12H8"/></svg>',
  panel: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  // catégories du menu : Front (épées), Logistique (camion), Facilities (usine), Build (marteau) ; commande (bloc-notes), wiki (livre)
  gfront: '<svg viewBox="0 0 24 24"><path d="M4 4l10 10M20 4 10 14M11.5 16.5l5-5M7.5 11.5l5 5M14 14l5.5 5.5M10 14l-5.5 5.5"/></svg>',
  glogi: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5H14V16H2.5zM14 9.5h3.8l3.2 3.6V16H14"/><circle cx="6.5" cy="17.6" r="1.9"/><circle cx="17" cy="17.6" r="1.9"/></svg>',
  // train vers le front (Stockpile all, hexagone Front) : locomotive à vapeur, même trait que le camion de Logistique
  train: '<svg viewBox="0 0 24 24"><path d="M3 15.5V5.5h6.5v10"/><path d="M9.5 9h9a2.5 3.25 0 0 1 0 6.5H3"/><path d="M15.2 9 14.6 5.2h3.8L17.8 9"/><path d="M11 9a1.4 1.4 0 0 1 2.8 0"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/></svg>',
  gfac: '<svg viewBox="0 0 24 24"><path d="M3 20.5V11l5.5 3.2V11l5.5 3.2V4h4.5v16.5zM2 20.5h20M7 17.5h2M12 17.5h2"/></svg>',
  gbuild: '<svg viewBox="0 0 24 24"><g transform="rotate(45 12 12)"><rect x="6.5" y="3" width="11" height="4.5" rx="1"/><path d="M12 7.5V21"/></g></svg>',
  order: '<svg viewBox="0 0 24 24"><rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/></svg>',
  wiki: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5V20"/></svg>',
  ext: '<svg class="x" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  filter: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  place: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  hexr: '<svg viewBox="0 0 24 24"><path d="M7.5 3.5h9L21 12l-4.5 8.5h-9L3 12z"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  bunker: '<svg viewBox="0 0 24 24"><path d="M4 4h9.5L20 10.5V20H4z"/><path d="M4 12h16M12 4v16"/></svg>',
  medal: '<svg viewBox="0 0 24 24"><circle cx="12" cy="15.5" r="5"/><path d="M9.2 11.3 5.5 3.5h4L12 8.7l2.5-5.2h4l-3.7 7.8"/></svg>',
  prom: '<svg viewBox="0 0 24 24"><path d="m5 9.5 7-5 7 5M5 14.5l7-5 7 5M5 19.5l7-5 7 5"/></svg>',
  costs: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.6 11.5h.01M12 11.5h.01M15.4 11.5h.01M8.6 15h.01M12 15h.01M15.4 15h.01M8.6 18h.01M12 18h3.4"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  rotate: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',
  arcs: '<svg viewBox="0 0 24 24"><path d="M12 19 5 7.5a13 13 0 0 1 14 0z"/><circle cx="12" cy="19" r="1.2"/></svg>',
  links: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="8" height="10" rx="1.5"/><rect x="13" y="7" width="8" height="10" rx="1.5"/></svg>',
  stock: '<svg viewBox="0 0 24 24"><path d="M3 10 12 5l9 5"/><path d="M5 9.5V20h14V9.5"/><rect x="8" y="13" width="4" height="4" rx=".6"/><rect x="12" y="13" width="4" height="4" rx=".6"/><rect x="10" y="9.5" width="4" height="3.5" rx=".6"/></svg>',
  hexs: '<svg viewBox="0 0 24 24"><path d="M8 4.5h8l4 7.5-4 7.5H8L4 12z"/></svg>',
  rfr: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 5v4h4M4 13a8 8 0 0 0 14.6 4.5M20 19v-4h-4"/></svg>',
  dot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.2"/></svg>',
  todo: '<svg viewBox="0 0 24 24"><path d="m3.5 6.5 1.6 1.6L8 5.2M3.5 12.5l1.6 1.6L8 11.2M3.5 18.5l1.6 1.6L8 17.2M11 6.8h9.5M11 12.8h9.5M11 18.8h9.5"/></svg>',
  merge: '<svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/></svg>',
  // menu Logistique : engrenage (ranger le menu), poignée à 6 points (glisser), « Voir plus » (3 points)
  gear: '<svg viewBox="0 0 24 24"><path d="M10.39 5.29L10.71 2.79L13.29 2.79L13.61 5.29A6.9 6.9 0 0 1 15.61 6.12L17.6 4.57L19.43 6.4L17.88 8.39A6.9 6.9 0 0 1 18.71 10.39L21.21 10.71L21.21 13.29L18.71 13.61A6.9 6.9 0 0 1 17.88 15.61L19.43 17.6L17.6 19.43L15.61 17.88A6.9 6.9 0 0 1 13.61 18.71L13.29 21.21L10.71 21.21L10.39 18.71A6.9 6.9 0 0 1 8.39 17.88L6.4 19.43L4.57 17.6L6.12 15.61A6.9 6.9 0 0 1 5.29 13.61L2.79 13.29L2.79 10.71L5.29 10.39A6.9 6.9 0 0 1 6.12 8.39L4.57 6.4L6.4 4.57L8.39 6.12A6.9 6.9 0 0 1 10.39 5.29z"/><circle cx="12" cy="12" r="3"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>',
  more: '<svg viewBox="0 0 24 24"><path d="M6 12h.01M12 12h.01M18 12h.01"/></svg>'
};
const LOGO = '<svg viewBox="0 0 32 28"><path d="M8.5 1.5h15L31 14l-7.5 12.5h-15L1 14z"/><path d="M11.5 7h9l4.3 7-4.3 7h-9L7.2 14z" stroke-width="1.2"/></svg>';
const EMBLEM = '<img class="emblem" src="img/krgg-logo-512.webp" alt="KRGG" width="170" height="170">';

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
// structure : un admin les gère toutes, un membre celles qu'il a posées (mine, calculé par le script)
const canManage = s => isAdmin() || !!(s && s.mine);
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
// plus de 10 jours de MSUP (conso renseignée) : état « or » ; ensuite, plus de 6 jours (conso à 0 comprise) : ovale bleu
// sur la carte, volontairement absent des légendes et filtres
const GOLD_H = 240, LONG_H = 144;
const isLong = s => { const h = hoursLeft(s); return !!s.updatedAt && h > LONG_H && !(h > GOLD_H && h !== Infinity); };
function statusOf(s) { const h = hoursLeft(s); return h <= 0 ? 'empty' : h < 15 ? 'red' : h < 24 ? 'orange' : h < 48 ? 'green' : h > GOLD_H && h !== Infinity ? 'gold' : 'dark'; }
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
  const h = hoursLeft(s), p = !s.updatedAt ? 0 : h === Infinity ? 100 : Math.max(0, Math.min(100, h / (n * per) * 100));
  return `<span class="gauge" data-g="${esc(s.id)}" aria-hidden="true"><i style="width:${p.toFixed(1)}%"></i></span>`;
}
// en-tête de fiche : ligne colorée, titre, ligne grise, image à droite (textes déjà échappés)
const cardHead = (kicker, title, sub, pic = '', extra = '', close = true) => `<div class="card-h"><div class="ctop"><span class="ctype">${kicker}</span>${close ? closeBtn() : ''}</div>
  <div class="chead"><div><h2 class="cname">${title}</h2>${sub ? `<p class="creg">${sub}</p>` : ''}</div>${pic}</div>${extra}</div>`;
const okBtn = label => `<button class="btn brass full" type="submit">${label}<span class="ok">${I.check}</span></button>`;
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
const TOAST_IC = {
  ok: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  err: '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 16.8v.01"/><circle cx="12" cy="12" r="9"/></svg>',
  gold: '<svg viewBox="0 0 24 24"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>'
};
function toast(msg, kind = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  el.innerHTML = `<i>${TOAST_IC[kind] || TOAST_IC.ok}</i><span></span>`; el.lastChild.textContent = msg; box.appendChild(el);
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
    // Échap : ferme la question seulement, pas la fenêtre d'où elle vient (train…)
    w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } if (e.key === 'Enter' && inp) done(inp.value.trim()); });
  });
}
const langsHTML = () => `<div class="langs" role="group" aria-label="Langue">${LANGS.map(([k, l]) => `<button data-l="${k}" class="${k === lang() ? 'on' : ''}" aria-pressed="${k === lang()}">${l}</button>`).join('')}</div>`;
function bindLangs(root, after) {
  $$('[data-l]', root).forEach(b => b.addEventListener('click', () => { if (b.dataset.l === lang()) return; leaveMap(); setLang(b.dataset.l); after(); }));
}
function upsert(s) { const i = S.structures.findIndex(x => x.id === s.id); if (i >= 0) S.structures[i] = s; else S.structures.push(s); relink(); goldCheck(); }
// structures liées à une icône de l'API (clé API -> structure)
function relink() { S.links = new Map(S.structures.filter(s => s.apiKey).map(s => [s.apiKey, s])); }
function dropStructure(id) { S.structures = S.structures.filter(x => x.id !== id); relink(); }
/* ---------- or : plus de 10 jours de MSUP ---------- */
// chaque navigateur fête une seule fois une structure qui passe en or. Liste gardée dans le navigateur (clé key), commune à tous ses
// onglets : { id: 0 tant qu'elle est en or, sinon heure où elle est repassée dessous }. Sert aussi à la carte Engine Room (js/engine.js).
// Un onglet caché ou sans synchro depuis GOLD_SYNC n'y touche pas : ses vieilles données en retireraient ce que les autres onglets
// viennent de fêter, et la fête reviendrait en boucle. Une structure sort de la liste après GOLD_OUT sous le seuil (plus long que
// GOLD_SYNC : un onglet un peu en retard ne la retire pas, une faute de frappe vite corrigée ne relance pas la fête)
const GOLD_SYNC = 3 * 60e3, GOLD_OUT = 5 * 60e3;
// cur : ids en or ; syncAt : dernière synchro de cet onglet ; rend les ids à fêter
function goldNew(key, cur, syncAt) {
  const at = Date.now(), list = {};
  if (document.visibilityState !== 'visible' || at - syncAt > GOLD_SYNC) return [];
  if (isMock()) key += '.demo';
  const was = load(key, null);
  Object.entries(was || {}).forEach(([id, out]) => { if (!out || at - out < GOLD_OUT) list[id] = out || at; });
  const fresh = was ? cur.filter(id => !list[id]) : [];   // première visite : rien à fêter
  cur.forEach(id => { list[id] = 0; });
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { return []; }
  return fresh;
}
function goldCheck() {
  const fresh = goldNew('krgg.gold2', S.structures.filter(s => statusOf(s) === 'gold').map(s => s.id), S.lastSync).map(byId);
  if (fresh.length) setTimeout(() => celebrate(fresh), 250);
}
// toast, icône qui rebondit et confettis : depuis l'icône si une seule structure est à l'écran, sinon depuis les coins
function celebrate(list) {
  toast(list.length > 1 ? t('gold.many', { n: list.length }) : t('gold.one', { s: list[0].name }), 'gold');
  let at = null;
  if (S.page === 'map' && S.map) {
    updateMarkers();
    const box = S.map.getContainer().getBoundingClientRect();
    list.forEach(s => {
      const mk = markerOf(s.id), el = mk && mk.getElement() && $('.mk', mk.getElement());
      if (el) { el.classList.remove('gnew'); void el.offsetWidth; el.classList.add('gnew'); setTimeout(() => el.classList.remove('gnew'), 1500); }
      const p = S.map.latLngToContainerPoint(ll(s.x, s.y));
      if (!at && p.x >= 0 && p.y >= 0 && p.x <= box.width && p.y <= box.height) at = [box.left + p.x, box.top + p.y];
    });
  }
  if (at && list.length === 1) burst(at[0], at[1]); else shower();
}

/* ---------- démarrage et accès ---------- */
async function boot() {
  try { [S.meta, S.tiles] = await Promise.all(['data/map.json', 'data/tiles.json'].map(u => fetch(u).then(r => r.json()))); }
  catch (e) { document.body.textContent = 'KRGG HOME : data/map.json'; return; }
  if (isMock()) initMock(S.meta);
  SK.init({ meta: S.meta, toast, ask, bindTips, demoBar, onData: stockData, me: () => S.user && S.user.pseudo, todoRows: TD.xlsxRows, todoStats: TD.statRows, techNews });
  CV.init({ toast, bindTips, todoTrain: TD.fromTrain });
  AR.init({ toast, bindTips });
  TD.init({ toast, ask, bindTips, demoBar, onData: todoNav, me: () => S.user && S.user.pseudo });
  CM.init({ toast, ask, bindTips, demoBar, onData: orderNav, me: () => S.user && S.user.pseudo });
  EV.init({ toast, ask, bindTips, demoBar, onData: eventsData, me: () => S.user && S.user.pseudo, isAdmin, ouvert: g => ouvert(S.user, g) });
  GD.init({ toast, ask, errText, demoBar, avatarHTML, rankHTML, rcol, ago, me: () => S.user, setUser, redraw: homeDraw, moi: () => call('me').then(setUser).catch(() => {}),
    onAsk: d => { if (d && !foxOn()) S.offset = d.now - Date.now(); askBadge(); }, done: () => call('users').then(u => { S.users = u; if (S.page === 'admin') renderAdmin(); }).catch(() => {}) });
  [MD, PM].forEach(x => x.init({ toast, ask, errText, demoBar, isAdmin, war: () => S.war, now, me: () => S.user }));
  IN.init({ meta: S.meta, tiles: S.tiles, blank: BLANK, toast, ask, demoBar, errText, phone, regionAt, isAdmin, user: () => S.user, war: () => S.war });
  // carte Engine Room (js/engine.js) : outils de l'app ; la mise en page et les fiches sont celles de la carte MSUP
  ER.init({ meta: () => S.meta, tiles: () => S.tiles, toast, ask, errText, phone, regionAt, isAdmin, user: () => S.user, now, nf, nf1, fdate, fday, ago,
    I, cardHead, okBtn, closeBtn, demoBar, bindTips, teamName, warLabel, warDay, rail: () => S.rail, page: () => S.page, pend, idle, goldNew,
    apiItems: () => S.api.items, loadApi: () => Promise.resolve(loadApi()), homeRefresh: () => homeDraw('fox') });
  // mots du jour : Normal pour tous, celui de Foxhole en plus pour ses membres (en premier sur l'accueil de Foxhole)
  MO.init({ toast, now, me: () => S.user && S.user.pseudo, modes: () => !foxOn() ? ['normal'] : S.page === 'fox' ? ['foxhole', 'normal'] : ['normal', 'foxhole'], refresh: () => { homeDraw('home'); homeDraw('fox'); } });
  window.addEventListener('hashchange', () => { if ($('.shell')) route(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.page === 'engine' && !$('.modal') && !e.target.closest('#search')) { ER.escape(); return; }
    if (e.key !== 'Escape' || S.page !== 'map' || $('.modal') || e.target.closest('#search')) return;
    if ($('#pop') && !$('#pop').hidden) closePop(); else if (S.mode) cancelMode(); else if (S.card) closeCard();
  });
  document.addEventListener('keydown', bkKey);
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => document.addEventListener(ev, wake, { passive: true, capture: true }));
  document.addEventListener('click', e => {
    if (!e.target.closest('#search')) closeSearch();
    if (!e.target.closest('#pop') && !e.target.closest('[data-pop]')) closePop();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user && Date.now() - S.lastSync > 30000) { sync(); if (S.page === 'events') EV.refresh(); if (!foxOn()) return meCheck(); if (techPage()) techLogLoad(true).catch(() => {}); if (S.page === 'stock') SK.refresh(); if (S.page === 'todo') TD.refresh(); if (S.page === 'order') CM.refresh(); if (S.page === 'medal') MD.refresh(); if (S.page === 'prom') PM.refresh(); meCheck(); } });
  // scanner tech : coller une capture, ou la déposer n'importe où sur la page
  document.addEventListener('paste', e => {
    if (S.page !== 'tech' || !$('#tech')) return;
    const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => i.kind === 'file' && i.type.startsWith('image/'));
    if (it) { e.preventDefault(); techLoad(it.getAsFile()); }
  });
  const dragFiles = e => S.page === 'tech' && !!$('#tech') && !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', e => { if (!dragFiles(e)) return; e.preventDefault(); $('#tdrop').classList.add('over'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget && $('#tdrop')) $('#tdrop').classList.remove('over'); });
  document.addEventListener('drop', e => { if (!dragFiles(e)) return; e.preventDefault(); $('#tdrop').classList.remove('over'); techLoad(e.dataTransfer.files[0]); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') swSetup();
  // photo Discord introuvable : initiale à la place
  document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.classList.contains('avatar')) { const sp = document.createElement('span'); sp.className = i.className; sp.textContent = i.dataset.i || '?'; i.replaceWith(sp); } }, true);
  // saisie pas encore envoyée : le navigateur demande avant de fermer la page
  window.addEventListener('beforeunload', e => { if (S.pend) { e.preventDefault(); e.returnValue = ''; } });
  if (isMock()) { window.__krgg = S; return start(); }
  const qs = new URLSearchParams(location.search);
  if (qs.has('code') || qs.has('error')) return discordBack(qs);
  if (!session.get()) return gate();
  start();
}
// démarrage : utilisateur et liste en un seul appel (boot) ; script Google pas encore à jour : me, puis la liste
// cache du site (sw.js) : nouvelle version mise en ligne → rechargée tout de suite si la page vient de s'ouvrir,
// sinon au prochain changement de page (rien en cours d'envoi). Vérifiée toutes les 30 min quand la page reste ouverte.
function swSetup() {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    S.timers0 = setInterval(() => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }, 30 * 60e3);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || S.reloading) return;
    if (performance.now() < 15000 && !S.pend) { S.reloading = true; location.reload(); } else S.newVer = true;
  });
}
// ouverture instantanée : dernières données gardées dans le navigateur affichées tout de suite, boot en arrière-plan
async function start() {
  const sn = snap.get('list'), mo = snap.get('moi'), u = withGames((mo && mo.d) || (sn && sn.u)), ok = !!u && u.role !== 'blocked';
  if (ok) {
    S.user = u;
    if (sn && foxOn()) { S.apiV = sn.api || 1; S.offset = sn.off || 0; S.primed = { ...sn.d, cached: sn.at }; }
    enter();
  }
  try {
    const d = await call('boot'), avant = S.user, was = access(avant);
    S.user = withGames(d.user); S.apiV = d.api || 1; snap.set('moi', d.user);
    if (!ok || !$('.shell') || access(S.user) !== was) { S.primed = d.list || null; if (ok) again(); else enter(); }
    else { if (d.list) gotList(d.list); else sync(); jeuxMaj(avant); }
    setTimeout(() => meCheck(true), 3000);   // profil Discord et « vu le », en arrière-plan
  } catch (x) {
    if (ok && x.code === 'network' && $('.shell')) { S.sync = 'err'; syncLabel(); return; }   // hors ligne : on garde ce qui est affiché, la synchro réessaie
    if (x.code !== 'forbidden' && x.code !== 'unknown_action') return lost(x);
    try { S.user = withGames(await call('me')); S.meAt = Date.now(); enter(); } catch (y) { lost(y); }
  }
}
// ce que la personne peut ouvrir : s'il change, menu et données sont refaits (again) ; sinon (rôle demandé, état d'un jeu…) seules les lignes des jeux
const access = u => u ? JSON.stringify([u.role, !!u.site, GAMES.map(g => has(u, g) ? u.games[g] : '')]) : '';
function again() { EV.reset(); GD.reset(); MD.reset(); PM.reset(); MO.relire(); enter(); }
function setUser(u) {
  const was = S.user;
  S.user = withGames(u); snap.set('moi', u);
  if (access(was) !== access(S.user)) return again();
  jeuxMaj(was);
}
function jeuxMaj(was) {
  if (JSON.stringify([was.games, was.jeux]) === JSON.stringify([S.user.games, S.user.jeux])) return;
  const n = $('#ngames'); if (n) { n.innerHTML = GD.menu(); markNav(); }
  warChip(); homeDraw();
}
// profil Discord relu en arrière-plan, au plus toutes les 30 min (grade, photo ; accès retiré si la personne a quitté le serveur)
function meCheck(force) {
  if (isMock() || !S.user || S.meBusy || (!force && Date.now() - S.meAt < 30 * 60e3)) return;
  S.meBusy = true;
  call('me').then(u => {
    S.meAt = Date.now();
    setUser(u);
  }).catch(x => { if (x.code === 'blocked' || OUT.includes(x.code)) lost(x, t('err.auth')); })
    .finally(() => { S.meBusy = false; });
}
// session refusée : bloqué, plus sur le serveur Discord, ou expirée
const OUT = ['auth', 'not_member'];
function lost(x, msg) {
  S.listV = ''; snap.clear();
  if (x.code === 'blocked') return blocked();
  if (OUT.includes(x.code)) session.clear();
  gate(x.code === 'auth' ? (msg || '') : loginErr(x));
}
const loginErr = x => (x.code === 'auth' ? t('login.fail') : errText(x));

function enter() {
  stopTimers();
  if (S.user.role === 'blocked') return blocked();
  const fx = foxOn();
  shell();
  $('#view').innerHTML = '<p class="loading">…</p>';
  const first = S.primed; S.primed = null;
  const ready = first ? Promise.resolve().then(() => gotList(first)) : sync();
  // Foxhole : stockpiles et todolists, derniers gardés dans le navigateur affichés tout de suite, puis ceux du script
  if (fx) {
    SK.prime().then(ok => { if (ok) stockData(); }); SK.load().then(stockData).catch(() => {});
    techPrime();
    TD.prime().then(ok => { if (ok) todoNav(); }); TD.load().then(todoNav).catch(() => {});
    // commandes Facilities : chargées au démarrage pour les admins (pastille du menu), sinon à l'ouverture de leur page
    if (isAdmin()) { CM.prime().then(ok => { if (ok) orderNav(); }); CM.load().then(orderNav).catch(() => {}); }
    // carte Engine Room : gardée dans le navigateur affichée tout de suite (accueil de Foxhole), puis celle du Worker
    ER.prime();
  }
  // évènements, annonces : gardés dans le navigateur affichés tout de suite, puis ceux du script
  EV.prime().then(ok => { if (ok) eventsData(); }); EV.load().then(eventsData).catch(() => {});
  GD.prime(); if (fx) guilde();
  if (fx && FOX.has(where().page)) ready.then(route); else route();   // seules les pages de Foxhole attendent sa liste
  // carte : toutes les 30 s (script avec cache), sinon toutes les minutes ; le reste toutes les minutes ;
  // todolists : toutes les minutes sur leur page, sinon toutes les 3 min pour le nombre affiché dans le menu
  // onglet caché : rien ; personne ne touche à la page depuis 10 min : une synchro toutes les 2 min au lieu de 30 s
  let n = 0;
  S.timers.push(setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (idle() && Date.now() - S.lastSync < IDLE_SYNC) return;
    n++;
    if (fx && (S.apiV >= 2 || n % 2 === 0)) sync();
    if (fx && S.page === 'medal') MD.refresh();   // médailles, promotions : à plusieurs officiers, toutes les 30 s
    if (fx && S.page === 'prom') PM.refresh();
    if (n % 2) return;
    guilde();
    if (fx) {
      if (techPage()) techLogLoad(true).catch(() => {});
      if (S.page === 'stock') SK.refresh(); else if (SK.age() > 18e4) SK.load(true).then(stockData).catch(() => {});
      if (S.page === 'todo') TD.refresh(); else if (TD.age() > 18e4) TD.load(true).then(todoNav).catch(() => {});
      if (S.page === 'order') CM.refresh(); else if (isAdmin() && CM.age() > 18e4) CM.load(true).then(orderNav).catch(() => {});
    }
    if (S.page === 'events') EV.refresh(); else if (EV.age() > 18e4) EV.load(true).then(eventsData).catch(() => {});
    meCheck();
  }, 30000), setInterval(tick, 30000),
    setInterval(() => { if (S.page === 'map' && document.visibilityState === 'visible') loadApi(true); }, 600000));
}
function stopTimers() { S.timers.forEach(clearInterval); S.timers = []; }
const IDLE = 10 * 60e3, IDLE_SYNC = 2 * 60e3 - 5e3;
const idle = () => Date.now() - S.act > IDLE;
// retour après une pause : synchro tout de suite si la dernière date de plus de 30 s
function wake() {
  const was = idle(); S.act = Date.now();
  if (was && S.user && $('.shell') && document.visibilityState === 'visible' && Date.now() - S.lastSync > 30000) sync();
}

/* ---------- connexion par Discord : code donné par Discord, échangé par le script Google ---------- */
const OAUTH = 'krgg.oauth';
function discordGo(prompt = 'none') {
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  const st = [...a].map(b => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem(OAUTH, JSON.stringify({ s: st, h: location.hash || '', p: prompt })); } catch (e) { /* stockage bloqué : la vérification échouera */ }
  location.href = 'https://discord.com/oauth2/authorize?' + new URLSearchParams({ client_id: CONFIG.DISCORD_ID, response_type: 'code', redirect_uri: CONFIG.REDIRECT, scope: 'identify guilds.members.read', state: st, prompt });
}
// retour de Discord : ?code=…&state=… (ou ?error=…), puis l'adresse redevient propre
async function discordBack(qs) {
  let o = {};
  try { o = JSON.parse(sessionStorage.getItem(OAUTH) || '{}'); sessionStorage.removeItem(OAUTH); } catch (e) { o = {}; }
  history.replaceState(null, '', location.pathname + (o.h || ''));
  const e = qs.get('error');
  if (e) return e !== 'access_denied' && o.p === 'none' ? discordGo('consent') : gate(t('login.cancel'));
  if (!o.s || o.s !== qs.get('state')) return gate(t('login.state'));
  gate('', true);
  try { const d = await call('login', { code: qs.get('code'), uri: CONFIG.REDIRECT }); session.set(d.session); S.user = withGames(d.user); snap.set('moi', d.user); S.meAt = Date.now(); enter(); }
  catch (x) { if (x.code === 'blocked') blocked(); else gate(loginErr(x)); }
}

async function gate(msg = '', wait = false) {
  stopTimers();
  document.getElementById('app').innerHTML = `<div class="gate"><div class="gate-in">${EMBLEM}
    <h1 class="gate-title">KRGG <em>HOME</em></h1>
    <p class="gate-lead">${te('login.lead')}</p>
    <p class="gate-cta">${te('login.cta')}</p>
    <div class="gbtn">${isMock() ? `<button class="btn brass" id="demo">${te('login.demo')}</button>` : wait ? `<p class="gate-wait" role="status">${te('login.wait')}</p>` : `<button class="btn dsc" id="dlogin">${I.login}<span>${te('login.discord')}</span></button>`}</div>
    <p class="gate-err" id="gerr" role="alert">${esc(msg)}</p>
    <a class="link gate-dc" href="${GD.DISCORD}" target="_blank" rel="noopener noreferrer">${te('login.join')}</a>
    ${langsHTML()}<a class="link gate-privacy" href="confidentialite.html">${te('privacy')}</a></div></div>`;
  bindLangs(document, () => gate(msg, wait));
  if (isMock()) { $('#demo').addEventListener('click', () => start()); return; }
  const b = $('#dlogin'); if (b) b.addEventListener('click', () => { b.disabled = true; discordGo(); });
}

// photo Discord (sinon initiale) ; grade : pastille à la couleur du rôle, texte dans la couleur du texte
const avatarHTML = (u, cls = '') => {
  const i = esc(String(u.pseudo || '?').trim().slice(0, 1).toUpperCase() || '?');
  return u.avatar ? `<img class="avatar ${cls}" src="${esc(u.avatar)}" alt="" data-i="${i}" referrerpolicy="no-referrer">` : `<span class="avatar ${cls}">${i}</span>`;
};
const rcol = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : 'var(--text3)');
const rankHTML = r => (r ? `<small class="rank"><i style="background:${rcol(r.c)}"></i>${esc(r.n)}</small>` : '');
// depuis combien de temps : 12 jours, 5 mois, 2 ans et 3 mois
function since(ms) {
  const days = Math.max(0, Math.floor((Date.now() - ms) / 864e5));
  if (days < 1) return t('since.today');
  if (days < 31) return t(days === 1 ? 'since.d1' : 'since.dN', { n: days });
  const mo = Math.floor(days / 30.44), y = Math.floor(mo / 12), m = mo % 12;
  const ms_ = n => t(n === 1 ? 'since.m1' : 'since.mN', { n }), ys = n => t(n === 1 ? 'since.y1' : 'since.yN', { n });
  if (!y) return ms_(mo);
  return m ? t('since.and', { a: ys(y), b: ms_(m) }) : ys(y);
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
  session.clear(); snap.clear(); S.user = null; S.listV = ''; S.tech = null; S.navEdit = false; S.navMore = false; S.techLog = techLogEmpty(); S.bk = null; SK.reset(); TD.reset(); IN.reset(); CM.reset(); EV.reset(); GD.reset(); MD.reset(); PM.reset(); MO.relire(); S.users = null;
  gate();
}

/* ---------- coque et navigation ---------- */
// lien du menu ; r : route qu'il ouvre (sert à le marquer actif)
const navLink = (p, k, r = p, cls = '') => `<a href="#/${r === p ? SLUG[p] : r}" data-p="${p}" data-r="${esc(r)}" class="${cls}" title="${te(k)}">${I[p]}<span>${te(k)}</span></a>`;
// catégorie du menu : titre qui ouvre ou ferme le groupe (fermé : total des pastilles de ses outils) ; sans outil : pas affichée ;
// set : bouton posé sur la ligne du titre, visible groupe ouvert (engrenage de Logistique)
const navGrp = (g, body, set = '') => body ? `<div class="grp${S.navG === g ? '' : ' closed'}${set ? ' hs' : ''}${set && S.navEdit ? ' ed' : ''}" data-g="${g}"><button class="gh" data-g="${g}" aria-expanded="${S.navG === g}">${I['g' + g]}<span>${te('nav.g.' + g)}</span><em class="ncount gbad" hidden></em><i class="gchev">${I.chev}</i></button>${set}<div class="gb">${body}</div></div>` : '';
// outils de Foxhole, rangés par catégories du jeu (groupes repliables, un seul ouvert : celui de la page ouverte, ou le dernier ouvert) :
// Front : Intel (alpha) ; Logistique : Todolist et Stockpile all (Liste, Statistiques, hexagones puis villes), Coûts de production, Scanner tech ;
// Facilities : Commande Facilities (pastille des admins : commandes à traiter) ; Build : Carte de consommation (sous-menu Statistiques),
// Carte Engine Room (sous-menu Statistiques, js/engine.js), Plans de bunker ; puis Médailles et Promotions, hors groupe.
function foxNav() {
  return navGrp('front', IN.on() ? `<div class="nrow">${navLink('intel', 'nav.intel')}<span class="nbeta">${te('it.alpha')}</span></div>` : '')
    + navGrp('logi', logiHTML(), `<button type="button" class="gset" id="nset" aria-pressed="${S.navEdit}" title="${te('nav.set')}" aria-label="${te('nav.set')}">${I.gear}</button>`)
    + navGrp('fac', `<div class="nrow"><a href="#/commandes" data-p="order" data-r="order" title="${te('nav.facOrders')}">${I.order}<span>${te('nav.facOrdersShort')}</span><em class="ncount" id="norder" hidden></em></a></div>`)
    + navGrp('build', `<div class="ngrp keep">${navLink('map', 'nav.map')}<div class="nsub">${navLink('stats', 'nav.stats', 'stats', 'nchild')}</div></div>`
      + `<div class="ngrp keep">${navLink('engine', 'nav.engine')}<div class="nsub">${navLink('estats', 'nav.stats', 'estats', 'nchild')}</div></div>` + navLink('bunker', 'nav.bunker'))
    + navLink('medal', 'nav.medals') + navLink('prom', 'nav.promos');
}
// menu affiché : celui de toute la guilde (g : ''), ou seulement celui du jeu g : retour à la guilde, accueil du jeu, puis (page ouverte à la personne)
// ses évènements et ses outils (Foxhole). En changeant de menu, le clavier passe sur la ligne de la page qui s'ouvre
function navJeu(g) {
  S.jeu = g;
  const nv = $('.nav'), j = $('#njeu'), clavier = nv.contains(document.activeElement);
  const h = g ? `<a class="nback" href="#/accueil" title="${te('nav.guild')}">${I.back}<span>${te('nav.guild')}</span></a>${GD.ligne(g)}`
    + (has(S.user, g) ? `<a href="#/evenements?jeu=${g}" data-p="events" data-r="events" title="${te('nav.events')}">${I.events}<span>${te('nav.events')}</span></a>` : '') : '';
  if (j.h !== h) j.innerHTML = j.h = h;
  if (nv.dataset.g === g) return;
  nv.dataset.g = g;
  $('#nguilde').hidden = !!g; j.hidden = !g;
  if ($('#nfox')) $('#nfox').hidden = g !== 'foxhole';
  if (g !== 'foxhole') navEditSet(false);
  if ($('#nadm')) $('#nadm').closest('a').href = adminHref(g);
  $('.rail').scrollTop = 0;
  if (clavier) $(g ? `#njeu .g-${g}` : '#nguilde a').focus({ preventScroll: true });
}
// bouton Admin, en bas du menu : l'admin du jeu ouvert si on l'a, sinon celui du site, sinon le premier jeu dont on est admin ('' : aucun)
const adminHref = g => (g && adminOf(S.user, g) ? gadmin(g) : S.user.site ? '#/admin' : adminGames(S.user).map(gadmin)[0] || '');
function shell() {
  if (phone()) S.rail = false;
  const name = S.user.pseudo || '?', lbl = te(S.rail ? 'menu.close' : 'menu.open');
  // toute la guilde : Accueil, Évènements, puis les jeux, fermés avec un cadenas (GD.menu) ; dans un jeu, à la place : seulement ce jeu (navJeu) et ses
  // outils (Foxhole : foxNav) ; sous un trait : wiki KRGG (nouvel onglet). Admin : en bas du menu, à côté de la déconnexion
  const nav = `<div class="nbox" id="nguilde">${navLink('home', 'nav.home')}${navLink('events', 'nav.events')}<p class="nlab">${te('nav.games')}</p><div class="nbox" id="ngames">${GD.menu()}</div></div>`
    + `<div class="nbox njeu" id="njeu" hidden></div>${foxOn() ? `<div class="nbox" id="nfox" hidden>${foxNav()}</div>` : ''}<hr class="nsep"><a href="${WIKI}" target="_blank" rel="noopener noreferrer" title="${te('nav.wikiTip')}">${I.wiki}<span>${te('nav.wiki')}</span>${I.ext}</a>`;
  const adm = adminHref('');
  const cur = (LANGS.find(l => l[0] === lang()) || LANGS[0])[1];
  document.getElementById('app').innerHTML = `<button type="button" class="evb" id="evb" aria-haspopup="dialog" hidden></button><div class="shell${S.rail ? ' open' : ''}">
    <aside class="rail" aria-label="${te('menu.nav')}">
      <a class="brand" href="#/accueil" title="KRGG HOME"><img src="img/krgg-logo-256.webp" alt="KRGG" width="96" height="96"><span>KRGG <em>HOME</em></span></a>
      <button class="icon-btn burger" id="burger" aria-expanded="${S.rail}" aria-label="${lbl}" title="${lbl}">${I.panel}</button>
      <nav class="nav">${nav}</nav>
      <div class="rail-foot">
        <div class="warcard" id="warcard"></div>
        <div class="who">${avatarHTML(S.user)}<span class="wn"><b>${esc(name)}</b>${S.user.rank ? rankHTML(S.user.rank) : `<small>${te(S.user.site || isAdmin() ? 'role.admin' : 'role.member')}</small>`}</span>
          <div class="fbtns">
            <div class="lgsel"><button class="fbtn lgcur" id="lgbtn" aria-haspopup="true" aria-expanded="false" aria-controls="lgpop" title="${te('menu.lang')}">${esc(cur)}</button>
              <div class="lgpop" id="lgpop" role="group" aria-label="${te('menu.lang')}" hidden>${LANGS.map(([k, l]) => `<button data-l="${k}" class="${k === lang() ? 'on' : ''}" aria-pressed="${k === lang()}">${l}</button>`).join('')}</div></div>
            ${adm ? `<a class="fbtn" href="${adm}" data-p="admin" data-r="admin" title="${te('nav.admin')}" aria-label="${te('nav.admin')}">${I.admin}<em class="ncount" id="nadm" hidden></em></a>` : ''}
            <button class="fbtn" id="out" title="${te('logout')}" aria-label="${te('logout')}">${I.logout}</button>
          </div></div>
      </div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <main class="main">
      <header class="topbar">
        <button class="icon-btn tb-burger" id="burger2" aria-label="${te('menu.open')}">${I.burger}</button>
        <a class="tb-home" href="#/accueil" aria-label="KRGG HOME"><img src="img/krgg-logo-256.webp" alt="" width="34" height="34"></a>
        <h1 id="ptitle"></h1><span class="tbeta" id="pbeta" hidden>${te('it.alpha')}</span><span class="war-chip" id="warchip"></span>
        ${searchHTML()}
        <span class="tbacts" id="tbacts"></span>
        <a class="tb-wiki" href="${WIKI}" target="_blank" rel="noopener noreferrer" title="${te('nav.wikiTip')}" aria-label="${te('nav.wikiTip')}">${I.wiki}<span>${te('nav.wiki')}</span></a>
        <span class="sync" id="sync"></span>
      </header>
      <div class="view" id="view"></div>
    </main></div>`;
  $('#burger').addEventListener('click', () => toggleRail());
  $('#burger2').addEventListener('click', () => toggleRail(true));
  $('#scrim').addEventListener('click', () => toggleRail(false));
  $('#out').addEventListener('click', logout);
  $('.nav').addEventListener('click', e => { const h = e.target.closest('.gh'); if (h) setGrp(S.navG === h.dataset.g ? '' : h.dataset.g); });
  $('#lgbtn').addEventListener('click', e => { e.stopPropagation(); langPop(); });
  if (!S.lgDoc) {   // une seule fois : un clic ailleurs ou Échap ferme le choix de la langue
    S.lgDoc = true;
    document.addEventListener('click', e => { if (!e.target.closest('.lgsel')) langPop(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { langPop(false); if (S.navEdit) navEditSet(false); } });   // Échap : aussi fin du rangement du menu
  }
  // Logistique : engrenage (rangement), villes d'un hexagone, « Voir plus », cases à cocher, glisser (souris : toute la ligne ; doigt : la poignée)
  if (foxOn()) {
    $('#nset').addEventListener('click', () => navEditSet(!S.navEdit));
    $('.grp[data-g="logi"] .gb').addEventListener('click', navClick);
  }
  const nv = $('.nav');
  nv.addEventListener('pointerdown', navDown);
  nv.addEventListener('dragstart', e => { if (S.navEdit) e.preventDefault(); });   // pas de glisser natif des liens pendant le rangement
  nv.addEventListener('keydown', navKey);
  bindLangs(document, () => { shell(); route(); });
  bindSearch();
  navJeu(jeuDe(where()));   // tout de suite le bon menu, sans attendre la page
  warChip(); syncLabel(); stockNav(); todoNav(); orderNav(); askBadge(); EV.bar();
}
/* ---------- menu Logistique rangé par chacun (engrenage sur la ligne Logistique, groupe ouvert) ----------
   Chaque ligne (Todolist, Coûts de production, Scanner tech, Liste, Statistiques, hexagones) va où on veut : dans le groupe
   Logistique ou dans le sous-menu Stockpile all (Stockpile all lui-même reste dans le groupe). Réglage gardé dans le navigateur
   (krgg.navlogi) : top = lignes du groupe dans l'ordre ; sk = lignes du sous-menu Stockpile all ; hide = hexagones décochés,
   rangés dans « Voir plus » en bas de Logistique. Jamais réglé : outils dans le groupe ; Liste, Statistiques et hexagones dans
   Stockpile all, hexagones par type (Front > Midline > Backline > Zone de farm > aucun type), puis par nom. */
const NAVK = 'krgg.navlogi';
const ROLE_RANK = { front: 0, mid: 1, back: 2, farm: 3 };
const NF = ['', ' f1', ' f2'];   // pastille de fraîcheur : aucune, orange (saisie de plus de 12 h), rouge (plus de 24 h)
function navPref() {
  const p = S.navPref || {}, a = v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  return { top: a(p.top), sk: a(p.sk), hide: a(p.hide) };
}
function navKeep(p) {
  S.navPref = p;
  try { if (p.top.length || p.sk.length || p.hide.length) localStorage.setItem(NAVK, JSON.stringify(p)); else localStorage.removeItem(NAVK); }
  catch (e) { /* stockage refusé : seulement pour cette visite */ }
}
// ordre affiché : top (groupe) et sk (sous-menu Stockpile all) ; hx : hexagones par clé « h:<slug> ». Lignes disparues ignorées ;
// ligne nouvelle (nouvel hexagone…) : juste après sa voisine de l'ordre par défaut, là où cette voisine est rangée
function logiOrder() {
  const st = foxOn(), rank = r => ROLE_RANK[r] ?? 4;
  const hs = st ? SK.tree().map((h, i) => ({ h, i })).sort((a, b) => rank(a.h.role) - rank(b.h.role) || a.i - b.i).map(x => x.h) : [];
  const hx = new Map(hs.map(h => ['h:' + h.slug, h]));
  const dTop = ['todo', ...(st ? ['stock'] : []), 'costs', 'tech'], dSk = st ? ['liste', 'stats', ...hx.keys()] : [];
  const p = navPref();
  if (!p.top.length && !p.sk.length) return { top: dTop, sk: dSk, hx };
  const all = new Set([...dTop, ...dSk]), seen = new Set(), keep = a => a.filter(k => all.has(k) && !seen.has(k) && !!seen.add(k));
  // Stockpile all absent : les lignes rangées dedans prennent sa place dans le groupe
  const top = keep(st ? p.top : p.top.flatMap(k => k === 'stock' ? p.sk : [k])), sk = keep(st ? p.sk.filter(k => k !== 'stock') : []);
  const add = (def, home) => def.forEach((k, i) => {
    if (seen.has(k)) return;
    let at = home, j = -1;
    for (let q = i - 1; q >= 0; q--) { const w = top.includes(def[q]) ? top : sk.includes(def[q]) ? sk : null; if (w) { at = w; j = w.indexOf(def[q]); break; } }
    if (k === 'stock' && at !== top) { at = top; j = top.length - 1; }
    at.splice(j + 1, 0, k); seen.add(k);
  });
  add(dTop, top); add(dSk, sk);
  return { top, sk, hx };
}
// poignée d'une ligne (visible pendant le rangement) : glisser, ou flèches haut et bas au clavier
const grip = name => `<button type="button" class="ngrip" title="${te('nav.moveT')}" aria-label="${te('nav.move', { t: name })}">${I.grip}</button>`;
// une ligne du groupe Logistique ; ins : dans le sous-menu Stockpile all (décalée d'un cran)
function logiUnit(k, ins, L, ed, hid) {
  const c = ins ? 'nchild' : '';
  if (k === 'todo') return `<div class="nrow nit" data-k="todo"><a href="#/todo" data-p="todo" data-r="todo" class="${c}" title="${te('nav.todo')}">${I.todo}<span>${te('nav.todo')}</span><em class="ncount" id="ntodo" hidden></em></a>${grip(t('nav.todo'))}</div>`;
  if (k === 'costs' || k === 'tech') return `<div class="nrow nit" data-k="${k}">${navLink(k, 'nav.' + k, k, c)}${grip(t('nav.' + k))}</div>`;
  if (k === 'liste') return `<div class="nrow nit" data-k="liste"><a href="#/stock/liste" data-p="stock" data-r="stock/liste" class="${c}" title="${te('sk.rf.title')}">${I.rfr}<span>${te('sk.rf.nav')}</span><em class="ncount urg" id="nrefresh" hidden></em></a>${grip(t('sk.rf.nav'))}</div>`;
  if (k === 'stats') return `<div class="nrow nit" data-k="stats"><a href="#/stock/stats" data-p="stock" data-r="stock/stats" class="${c}" title="${te('sk.stats')}">${I.stats}<span>${te('sk.stats')}</span></a>${grip(t('sk.stats'))}</div>`;
  if (k === 'stock') return `<div class="ngrp nit" id="ngstock" data-k="stock"><div class="nrow">${navLink('stock', 'nav.stock')}${grip(t('nav.stock'))}</div>`
    + `<div class="nsub" id="nstock">${L.sk.filter(x => ed || !hid.has(x)).map(x => logiUnit(x, true, L, ed, hid)).join('')}</div></div>`;
  const h = L.hx.get(k);
  return h ? hexNav(h, ed, ed && hid.has(k), ins) : '';   // décoché : grisé pendant le rangement seulement
}
// corps du groupe Logistique : aide du rangement, lignes dans l'ordre choisi, « Voir plus » (hexagones décochés), Par défaut et Terminé
function logiHTML() {
  const ed = S.navEdit, L = logiOrder(), hid = new Set(navPref().hide);
  const hk = ed ? [] : L.top.flatMap(k => k === 'stock' ? L.sk : [k]).filter(k => hid.has(k) && L.hx.has(k)), open = S.navMore;
  const f = Math.max(0, ...hk.map(k => L.hx.get(k).f));
  const more = hk.length ? `<div class="nrow"><button type="button" class="nmb${open ? ' open' : ''}" id="nmb" aria-expanded="${open}" title="${te(hk.length > 1 ? 'nav.moreT' : 'nav.moreT1', { n: hk.length })}">${I.more}<span>${te(open ? 'nav.less' : 'nav.more')}</span><em class="nmc">${hk.length}</em><i class="nf${NF[f]}"></i><i class="gchev">${I.chev}</i></button></div>`
    + (open ? `<div class="nsub nmsub">${hk.map(k => hexNav(L.hx.get(k), false, false, true)).join('')}</div>` : '') : '';
  return `<p class="nedh">${te('nav.setHint')}</p>` + L.top.filter(k => ed || !hid.has(k)).map(k => logiUnit(k, false, L, ed, hid)).join('')
    + `<div class="nmore" id="nmore">${more}</div><div class="nedf"><button type="button" class="nedb" data-ned="reset" title="${te('nav.setResetT')}">${I.undo}<span>${te('nav.setReset')}</span></button>`
    + `<button type="button" class="nedb on" data-ned="done">${I.check}<span>${te('nav.setDone')}</span></button></div>`;
}
// un hexagone (icône de son type) ; ed : rangement (case à cocher et poignée, villes repliées) ; off : décoché ; ins : dans Stockpile all
function hexNav(h, ed, off, ins) {
  const open = !ed && S.navHex === h.slug, k = 'h:' + h.slug;
  const tip = h.role ? h.name + ' · ' + t('sk.role.' + h.role) : h.name;
  return `<div class="nhex nit${open ? ' open' : ''}${off ? ' off' : ''}" data-k="${esc(k)}"><div class="nrow"><a href="#/stock/${esc(h.slug)}" data-p="stock" data-r="stock/${esc(h.slug)}" class="nhx${ins ? ' nchild' : ''}${h.role ? ' r-' + h.role : ''}" title="${esc(tip)}">${h.role ? SK.roleSvg(h.role) : I.hexs}<span>${esc(h.name)}</span><i class="nf${NF[h.f]}"></i></a>`
    + (ed ? `<button type="button" class="nchk" data-hk="${esc(k)}" role="checkbox" aria-checked="${!off}" title="${te(off ? 'nav.showT' : 'nav.hideT', { h: h.name })}" aria-label="${te('nav.showL', { h: h.name })}">${I.check}</button>${grip(h.name)}`
      : `<button class="ntog" data-hx="${esc(h.slug)}" aria-expanded="${open}" aria-label="${te(open ? 'sk.navClose' : 'sk.navOpen', { h: h.name })}">${I.chev}</button>`)
    + `</div>${open ? `<div class="nsub2">${h.towns.map(tw => `<a href="#/stock/${esc(h.slug)}/${esc(tw.slug)}" data-p="stock" data-r="stock/${esc(h.slug)}/${esc(tw.slug)}" class="${ins ? 'nchild2' : 'nchild'}" title="${esc(tw.name)}">${I.dot}<span>${esc(tw.name)}</span><i class="nf${NF[tw.f]}"></i></a>`).join('')}</div>` : ''}</div>`;
}
// groupe Logistique redessiné (données des stockpiles, rangement, villes d'un hexagone, « Voir plus ») : pastilles, page ouverte
function stockNav() {
  const gb = $('.grp[data-g="logi"] .gb'); if (!gb) return;
  if (S.navDrag) { S.navLater = true; return; }   // glisser en cours : redessiné au lâcher
  gb.innerHTML = logiHTML();
  todoBadge(); refreshNav(); markNav();
}
// hexagone décoché ? (ouvert depuis l'accueil, la Liste… : « Voir plus » s'ouvre pour le montrer)
const navHidden = slug => !!slug && navPref().hide.includes('h:' + slug);
function navClick(e) {
  const x = e.target;
  if (S.navEdit) {
    const c = x.closest('.nchk');
    if (c) { e.preventDefault(); if (Date.now() >= S.navNoClick) navHide(c.dataset.hk); return; }
    const b = x.closest('[data-ned]');
    if (b) { if (b.dataset.ned === 'reset') navReset(); else { navEditSet(false); $('#nset').focus(); } return; }
    if (x.closest('a')) e.preventDefault();   // pendant le rangement, les liens ne s'ouvrent pas
    return;
  }
  const h = x.closest('[data-hx]');
  if (h) { e.preventDefault(); const s = h.dataset.hx; S.navHex = S.navHex === s ? '' : s; stockNav(); return; }
  if (x.closest('#nmb')) { S.navMore = !S.navMore; stockNav(); }
}
// rangement du menu Logistique (engrenage) : poignées, cases à cocher des hexagones, tous les hexagones affichés, Par défaut et Terminé
function navEditSet(on) {
  on = !!on; if (S.navEdit === on) return;
  S.navEdit = on;
  const g = $('.grp[data-g="logi"]');
  if (g) g.classList.toggle('ed', on);
  const b = $('#nset'); if (b) b.setAttribute('aria-pressed', on);
  stockNav();
}
function navHide(k) {
  const p = navPref(), s = new Set(p.hide);
  if (s.has(k)) s.delete(k); else s.add(k);
  navKeep({ ...p, hide: [...s] });
  stockNav();
  const c = $$('.nchk').find(x => x.dataset.hk === k); if (c) c.focus();
}
function navReset() {
  navKeep({ top: [], sk: [], hide: [] });
  stockNav();
  const b = $('.nedb[data-ned="reset"]'); if (b) b.focus();
  toast(t('nav.setResetDone'));
}
const navUnits = box => box ? [...box.children].filter(x => x.classList.contains('nit')) : [];
const navHead = u => u.classList.contains('nrow') ? u : u.firstElementChild;   // ligne de titre d'une ligne déplaçable
const navNext = (u, skip) => { let x = u.nextElementSibling; while (x && (!x.classList.contains('nit') || x === skip)) x = x.nextElementSibling; return x; };
// ordre après un déplacement : lignes du groupe (top) et du sous-menu Stockpile all (sk)
function navStore() {
  const gb = $('.grp[data-g="logi"] .gb'), st = $('#nstock'), p = navPref();
  navKeep({ ...p, top: navUnits(gb).map(x => x.dataset.k), sk: st ? navUnits(st).map(x => x.dataset.k) : p.sk });
}
// ligne passée du groupe au sous-menu Stockpile all (ou l'inverse) : décalée d'un cran
function navLevel(u) {
  if (u.dataset.k === 'stock') return;
  const a = navHead(u).querySelector(':scope > a');
  if (a) a.classList.toggle('nchild', u.parentElement.id === 'nstock');
}
// déplace la ligne saisie à l'emplacement T ({ box : groupe ou sous-menu, before : ligne suivante, null = à la fin }) ; false si elle y est déjà
function navPut(u, gb, T) {
  if (!T || (u.parentElement === T.box && navNext(u, u) === T.before)) return false;
  if (T.before) T.before.before(u);
  else if (T.box === gb) gb.insertBefore(u, $('#nmore', gb));
  else T.box.appendChild(u);
  navLevel(u);
  return true;
}
// emplacement visé par le pointeur : R = ligne de titre sous le pointeur ; moitié haute : avant R ; moitié basse : après R
// (après Stockpile all : en tête de son sous-menu). Stockpile all saisi : seulement entre les lignes du groupe
function navTarget(d) {
  const rows = [];
  for (const u of navUnits(d.gb)) {
    if (u === d.u) continue;
    rows.push(u);
    if (u.dataset.k === 'stock' && d.u.dataset.k !== 'stock') navUnits($('#nstock', u)).forEach(c => { if (c !== d.u) rows.push(c); });
  }
  if (!rows.length) return null;
  let R = null;
  for (const r of rows) { if (d.top(navHead(r)) <= d.y) R = r; else break; }
  if (!R) return { box: rows[0].parentElement, before: rows[0] };
  const h = navHead(R);
  if (d.y < d.top(h) + h.offsetHeight / 2) return { box: R.parentElement, before: R };
  if (R.dataset.k === 'stock' && d.u.dataset.k !== 'stock') { const st = $('#nstock', R); return { box: st, before: navUnits(st).find(x => x !== d.u) || null }; }
  return { box: R.parentElement, before: navNext(R, d.u) };
}
// emplacements possibles dans l'ordre de l'écran (clavier : un cran plus haut ou plus bas)
function navSlots(u, gb) {
  const out = [];
  for (const x of navUnits(gb)) {
    if (x === u) continue;
    out.push({ box: gb, before: x });
    if (x.dataset.k === 'stock' && u.dataset.k !== 'stock') {
      const st = $('#nstock', x);
      navUnits(st).forEach(c => { if (c !== u) out.push({ box: st, before: c }); });
      out.push({ box: st, before: null });
    }
  }
  out.push({ box: gb, before: null });
  return out;
}
// glisser : la ligne suit le pointeur sans sortir du groupe, les autres s'écartent ; le menu défile tout seul près de ses bords
function navDown(e) {
  if (!S.navEdit || S.navDrag || e.button !== 0) return;
  const g = e.target.closest('.grp.ed');
  if (!g || e.target.closest('.nchk, .nedf, .nedh, .nmore')) return;
  const hd = e.target.closest('.ngrip');
  if (e.pointerType !== 'mouse' && !hd) return;   // au doigt : seulement par la poignée (le reste fait défiler le menu)
  const row = e.target.closest('.nrow'), u = row && row.closest('.nit');
  if (!u || !g.contains(u) || navHead(u) !== row) return;   // la ligne de titre de l'élément (pas une ville)
  S.navDrag = { u, g, gb: $('.gb', g), id: e.pointerId, y0: e.clientY, y: e.clientY, on: false };
  try { (hd || row).setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
  addEventListener('pointermove', navMove, { passive: false });
  addEventListener('pointerup', navUp);
  addEventListener('pointercancel', navUp);
}
function navMove(e) {
  const d = S.navDrag; if (!d || e.pointerId !== d.id) return;
  d.y = e.clientY;
  if (!d.on) {
    if (Math.abs(d.y - d.y0) < 5) return;
    d.on = true; d.sc = $('.rail');
    d.off = d.y0 - d.u.getBoundingClientRect().top;
    d.u.classList.add('drag'); document.body.classList.add('ndrag');
    const tick = () => {   // défilement près des bords du menu, tant que le groupe n'est pas entièrement visible de ce côté
      if (S.navDrag !== d) return;
      const r = d.sc.getBoundingClientRect(), z = 44, all = navUnits(d.gb), a = all[0].getBoundingClientRect(), b = all[all.length - 1].getBoundingClientRect();
      let v = d.y < r.top + z ? -Math.ceil((r.top + z - d.y) / 5) : d.y > r.bottom - z ? Math.ceil((d.y - r.bottom + z) / 5) : 0;
      if ((v < 0 && a.top >= r.top + 8) || (v > 0 && b.bottom <= r.bottom - 8)) v = 0;
      if (v) { const s0 = d.sc.scrollTop; d.sc.scrollTop += v; if (d.sc.scrollTop !== s0) navPlace(d); }
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
  }
  e.preventDefault();
  navPlace(d);
}
function navPlace(d) {
  // position dans la page sans les animations en cours : offsetTop additionnés jusqu'au groupe (une ligne qui s'anime
  // devient le repère de ses lignes intérieures, son propre décalage animé ne compte pas)
  const gt = d.g.getBoundingClientRect().top;
  d.top = el => { let y = 0; for (let x = el; x && x !== d.g; x = x.offsetParent) y += x.offsetTop; return gt + y; };
  const others = $$('.nit', d.gb).filter(x => x !== d.u), old = new Map(others.map(s => [s, d.top(s)]));
  if (navPut(d.u, d.gb, navTarget(d))) others.forEach(s => { const dy = old.get(s) - d.top(s); if (dy) s.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 150, easing: 'ease-out' }); });
  // la ligne saisie suit le pointeur sans sortir du groupe
  const all = navUnits(d.gb), last = all[all.length - 1], lo = d.top(all[0]), hi = d.top(last) + last.offsetHeight - d.u.offsetHeight;
  d.u.style.transform = `translateY(${Math.min(hi, Math.max(lo, d.y - d.off)) - d.top(d.u)}px)`;
}
function navUp(e) {
  const d = S.navDrag; if (!d || e.pointerId !== d.id) return;
  removeEventListener('pointermove', navMove); removeEventListener('pointerup', navUp); removeEventListener('pointercancel', navUp);
  S.navDrag = null;
  if (d.on) {
    cancelAnimationFrame(d.raf);
    const tf = d.u.style.transform;
    d.u.style.transform = ''; d.u.classList.remove('drag'); document.body.classList.remove('ndrag');
    if (tf) d.u.animate([{ transform: tf }, { transform: 'translateY(0)' }], { duration: 140, easing: 'ease-out' });
    S.navNoClick = Date.now() + 300;   // le clic qui suit le lâcher ne coche ni ne décoche rien
    navStore();
  }
  if (S.navLater) { S.navLater = false; stockNav(); }
}
// clavier : flèches haut et bas sur une poignée (un emplacement plus haut ou plus bas, sous-menu Stockpile all compris) ; Échap : voir shell()
function navKey(e) {
  if (!S.navEdit) return;
  const hd = e.target.closest('.ngrip');
  if (!hd || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const u = hd.closest('.nit'), gb = u.closest('.gb'), sl = navSlots(u, gb), nx = navNext(u, u);
  const i = sl.findIndex(s => s.box === u.parentElement && s.before === nx), j = i + (e.key === 'ArrowUp' ? -1 : 1);
  if (i < 0 || j < 0 || j >= sl.length) return;
  navPut(u, gb, sl[j]);
  navStore();
  hd.focus();
}
function refreshNav() {
  const el = $('#nrefresh'); if (!el) return;
  const n = SK.refreshCount();
  el.hidden = !n; el.textContent = n;
  el.setAttribute('aria-label', t('sk.rf.nUrg', { n }));
  grpBadges();
}
function markNav() {
  navJeu(S.jeu);
  const r = S.page === 'stock' ? ['stock', S.stock.view || S.stock.hex, S.stock.town].filter(Boolean).join('/') : S.page === 'game' ? S.game : ['site', 'gadmin'].includes(S.page) ? 'admin' : S.page;
  $$('.rail a[data-r]').forEach(a => { const on = a.dataset.r === r; a.classList.toggle('on', on); a.toggleAttribute('aria-current', on); });
  $$('.nav .ngrp').forEach(g => g.classList.toggle('in', $$('a.on', g).some(a => !a.closest('.nit[data-k="todo"], .nit[data-k="costs"], .nit[data-k="tech"]'))));
  // catégorie de la page ouverte : titre en couleur, groupe ouvert à chaque changement de page
  const pg = PGRP[S.page] || '';
  $$('.nav .grp').forEach(g => g.classList.toggle('in', g.dataset.g === pg));
  if (r !== S.navR) { S.navR = r; if (pg && pg !== S.navG) setGrp(pg); }
  grpBadges();
}
// groupe ouvert du menu ('' : tous fermés), gardé dans le navigateur
function setGrp(g) {
  S.navG = g;
  if (g !== 'logi') navEditSet(false);   // Logistique refermé : fin du rangement
  try { localStorage.setItem('krgg.navg', g); } catch (e) { /* stockage refusé : seulement pour cette visite */ }
  $$('.nav .grp').forEach(x => { const o = x.dataset.g === g; x.classList.toggle('closed', !o); $('.gh', x).setAttribute('aria-expanded', o); });
  grpBadges();
}
// groupe fermé : total des pastilles de ses outils sur son titre (rouge s'il y a de l'urgent)
function grpBadges() {
  $$('.nav .grp').forEach(g => {
    const b = $('.gbad', g); if (!b) return;
    const cs = $$('.gb .ncount', g).filter(c => !c.hidden), n = cs.reduce((a, c) => a + (+c.textContent || 0), 0);
    b.hidden = !n || !g.classList.contains('closed'); b.textContent = n;
    b.classList.toggle('urg', cs.some(c => c.classList.contains('urg')));
  });
  // menu de toute la guilde : le total sur la ligne de Foxhole
  const f = $('#nfoxn'); if (!f) return;
  const all = $$('#nfox .gb .ncount').filter(c => !c.hidden), k = all.reduce((a, c) => a + (+c.textContent || 0), 0);
  f.hidden = !k; f.textContent = k; f.classList.toggle('urg', all.some(c => c.classList.contains('urg')));
}
// demandes à traiter (rôles demandés, grades à valider) dans les jeux dont on est admin : pastille du bouton Admin
function askBadge() {
  const el = $('#nadm'); if (!el) return;
  const n = GD.asks();
  el.hidden = !n; el.textContent = n; el.setAttribute('aria-label', t('nav.asks', { n }));
}
// choix de la langue en bas du menu : ouvre ou ferme la liste (v : true, false, sinon l'inverse)
function langPop(v) {
  const p = $('#lgpop'), b = $('#lgbtn'); if (!p || !b) return;
  const o = v === undefined ? p.hidden : v;
  if (o === !p.hidden) return;
  p.hidden = !o; b.setAttribute('aria-expanded', o);
}
// nombre de todolists en cours dans le menu (rouge s'il y a de l'urgent)
function todoNav() {
  todoBadge(); homeDraw('fox');
}
function todoBadge() {
  const el = $('#ntodo'); if (!el) return;
  const n = TD.count();
  el.hidden = !n; el.textContent = n; el.classList.toggle('urg', TD.urgent());
  el.setAttribute('aria-label', t('td.nOpen', { n }));
  grpBadges();
}
// commandes Facilities à traiter dans le menu (admins ; rouge si une date souhaitée est à moins de 6 h ou dépassée)
function orderNav() {
  const el = $('#norder'); if (!el) return;
  const n = CM.count();
  el.hidden = !n; el.textContent = n; el.classList.toggle('urg', CM.urgent());
  el.setAttribute('aria-label', t('fo.nOpen', { n }));
  grpBadges();
}
// évènements chargés ou modifiés : barre du haut (Discord, 24 h), accueils, bouton « Ajouter » (selon les jeux de la personne)
function eventsData() {
  EV.bar(); homeDraw();
  if (S.page === 'events' && !!$('#evnew') !== EV.canAdd()) renderActs();
}
// données des stockpiles chargées ou modifiées : menu et titre
function stockData() {
  stockNav(); homeDraw('fox');
  if (S.page === 'stock' && $('#ptitle')) { $('#ptitle').textContent = SK.title(S.stock); document.title = SK.title(S.stock) + ' · KRGG HOME'; }
  if (S.page === 'stock' && !!SK.frontHere(S.stock) !== !!S.skFront) renderActs();   // hexagone Front connu : ovale flatbed / train
}
function toggleRail(v) {
  S.rail = v === undefined ? !S.rail : v;
  if (!S.rail) navEditSet(false);   // menu replié ou fermé : fin du rangement
  if (!phone()) localStorage.setItem('krgg.rail', S.rail ? '1' : '0');
  const sh = $('.shell'); if (!sh) return;
  sh.classList.toggle('open', S.rail);
  $('#burger').setAttribute('aria-expanded', S.rail);
  $('#burger').setAttribute('aria-label', t(S.rail ? 'menu.close' : 'menu.open'));
  $('#burger').title = t(S.rail ? 'menu.close' : 'menu.open');
  if (S.map) setTimeout(() => S.map && S.map.invalidateSize(), 220);
  ER.resize();
}
// dans Foxhole : guerre en cours (barre du haut et carte en bas du menu, dès que la liste est là) ; ailleurs : le Discord de la guilde
function warChip() {
  const c = $('#warchip'); if (c) { c.textContent = warLabel(); c.classList.toggle('off', !S.war.active); }
  const w = $('#warcard'); if (!w) return;
  const fx = S.jeu === 'foxhole' && foxOn();
  w.hidden = fx && !S.lastSync;
  w.classList.toggle('off', fx && !S.war.active);
  w.innerHTML = !fx ? GD.discordCard() : S.war.active
    ? `<div class="wk"><img src="img/supplies.png" alt="">${te('war.current')}</div><b>${te('war.n', { n: S.war.n })}</b>
      <p>${te('war.day', { d: warDay(), date: fday(S.war.start) })}</p><a href="#/statistiques">${te('war.stats')}<span>${I.arrow}</span></a>`
    : `<div class="wk">${te('war.none')}</div><b>${S.war.n ? te('war.n', { n: S.war.n }) : 'KRGG'}</b><p>${te('war.ended')}</p>
      ${isAdmin() ? `<a href="${gadmin('foxhole')}">${te('war.startIt')}<span>${I.arrow}</span></a>` : ''}`;
}
const warDay = () => S.war.start ? Math.max(1, Math.floor((now() - S.war.start) / 864e5) + 1) : 1;
function syncLabel() {
  const el = $('#sync'); if (!el) return;
  el.className = 'sync ' + (S.pend ? 'busy' : S.sync);
  el.textContent = S.pend ? t('sync.saving') : S.sync === 'err' ? t('sync.err') : S.sync === 'busy' && !S.lastSync ? t('sync.busy') : t('sync.ok', { t: ago(S.lastSync + S.offset) });
  el.title = el.textContent;
}
// page d'une adresse : #/foxhole, #/stock/liste, #/wow (g : le jeu), #/admin, #/admin/wow…
function where() {
  const [path, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const seg = path.split('/').map(s => { try { return decodeURIComponent(s); } catch (e) { return s; } });
  let page = ROUTES[seg[0]] || 'home', g = '';
  if (page === 'home') { g = gslug(seg[0]); if (g) page = 'game'; }
  if (page === 'engine' && seg[1] === 'statistiques') page = 'estats';   // statistiques de la carte Engine Room
  if (page === 'site' && seg[1]) { g = gslug(seg[1]); page = g === 'foxhole' ? 'admin' : g ? 'gadmin' : 'site'; }
  return { page, g, seg, q };
}
// adresse à ouvrir à la place : ancienne adresse, ou page que la personne n'a pas ('' : aucune)
function detour({ page, g, seg, q }) {
  if (page === 'stock' && seg[1] === 'todo') return '#/todo';
  if (page === 'site' && /^(tk|bf)=/.test(q)) return gadmin('foxhole') + '?' + q;   // admin de Foxhole avant le 31/12/2026
  if (page === 'site' && !S.user.site) return adminGames(S.user).map(gadmin)[0] || '#/accueil';
  if ((page === 'admin' && !isAdmin()) || (page === 'gadmin' && !adminOf(S.user, g))) return '#/admin';
  if ((page !== 'fox' && FOX.has(page) && !foxOn()) || (page === 'intel' && !IN.on())) return ghref('foxhole');
  return '';
}
function route() {
  if (!$('.shell')) return;
  const w = where(), { page, seg } = w, to = detour(w);
  if (to) { location.hash = to; return; }
  if (S.newVer && !S.pend && !S.reloading) { S.reloading = true; location.reload(); return; }   // nouvelle version du site
  leaveMap(); leaveBunker(); CO.unmount(); SK.unmount(); TD.unmount(); IN.unmount(); CM.unmount(); EV.unmount(); ER.unmount(); GD.unmount(); MD.unmount(); PM.unmount();
  // page de Foxhole ouverte depuis l'accueil de la guilde avant l'arrivée de sa liste : elle l'attend, le menu change tout de suite
  if (FOX.has(page) && foxOn() && !S.lastSync && syncing) { navJeu('foxhole'); warChip(); $('#view').innerHTML = '<p class="loading">…</p>'; syncing.then(route); return; }
  S.page = page; S.game = w.g; S.jeu = jeuDe(w); S.query = Object.fromEntries(new URLSearchParams(w.q));
  const sv = page === 'stock' && (seg[1] === 'stats' || seg[1] === 'liste') ? seg[1] : '';   // statistiques, liste (refresh) des stockpiles
  S.stock = page === 'stock' ? { view: sv, hex: sv ? '' : seg[1] || '', town: sv ? '' : seg[2] || '' } : { view: '', hex: '', town: '' };
  if (S.stock.hex && S.navHex !== S.stock.hex) { S.navHex = S.stock.hex; stockNav(); }
  if (navHidden(S.stock.hex) && !S.navMore && !S.navEdit) { S.navMore = true; stockNav(); }   // hexagone décoché : « Voir plus » ouvert
  // carte Engine Room : mise en page de la carte MSUP (classes p-map et v-map)
  const sh = $('.shell'); PAGES.forEach(p => sh.classList.toggle('p-' + p, p === page || (p === 'map' && page === 'engine')));
  sh.classList.toggle('fox', S.jeu === 'foxhole' && foxOn());
  closeSearch(); if ($('#vtip')) $('#vtip').hidden = true;
  renderActs(); markNav(); warChip();
  const title = page === 'stock' ? SK.title(S.stock) : page === 'fox' || page === 'game' ? gname(w.g || 'foxhole') : page === 'admin' || page === 'gadmin' ? t('ad.of', { g: gname(w.g) }) : t(TITLE[page]);
  $('#ptitle').textContent = title;
  // pastille à côté du titre : Alpha pour Intel, « Officiers seulement » pour les médailles et les promotions (Todolist, Stockpile all et Commande Facilities : sortis de bêta le 18/12/2026)
  const offi = (page === 'medal' || page === 'prom') && isAdmin(), pb = $('#pbeta');
  pb.hidden = page !== 'intel' && !offi; pb.classList.toggle('off', offi); pb.textContent = t(offi ? 'md.only' : 'it.alpha');
  document.title = title + ' · KRGG HOME';
  const v = $('#view'); v.className = 'view v-' + page + (page === 'engine' ? ' v-map' : page === 'estats' ? ' v-stats' : ''); v.scrollTop = 0;
  ({ ...HOMES, events: pageEvents, map: pageMap, intel: pageIntel, stats: pageStats, tech: pageTech, bunker: pageBunker, costs: pageCosts, todo: pageTodo, stock: pageStock, order: pageOrder, admin: pageAdmin, medal: () => MD.mount($('#view'), seg[1], seg[2]), prom: () => PM.mount($('#view'), seg[1], seg[2]),
    site: () => GD.site($('#view')), gadmin: () => GD.gameAdmin($('#view'), S.game),
    engine: () => ER.mount($('#view'), S.query), estats: () => ER.mountStats($('#view')) })[page]();
  if (phone() && S.rail) toggleRail(false);
}
// accueils : la guilde (js/guilde.js), Foxhole (ses outils ; sans l'accès : page fermée où demander le grade), les autres jeux (js/guilde.js)
const HOMES = { home: () => GD.home($('#view')), fox: () => foxOn() ? pageFox() : GD.fermee($('#view'), 'foxhole'), game: () => GD.game($('#view'), S.game) };
// accueil affiché redessiné : données reçues, comptes à rebours ; only : seulement si c'est celui-là
function homeDraw(only) { if (HOMES[S.page] && (!only || only === S.page) && $('#view .home')) HOMES[S.page](); }
const demoBar = () => isMock() ? `<p class="demo">${te('demo')}</p>` : '';
// coûts de production : toute la page est dans js/couts.js
function pageCosts() { CO.mount($('#view'), { demoBar, toast, bindTips, query: S.query, stock: foxOn() }); }
// Stockpile all, hexagone ou ville : toute la page est dans js/stock.js
function pageStock() { newsSig = newsKey(techNews()); SK.mount($('#view'), { ...S.stock, pile: S.query.p || '' }); techWarm(); }
// todolists (tous les membres) : toute la page est dans js/todo.js
function pageTodo() { TD.mount($('#view'), S.query.l); }
// Intel (alpha, tous les membres validés) : toute la page est dans js/intel.js
function pageIntel() { IN.mount($('#view')); }
// Commande Facilities (tous les membres validés ; les admins traitent) : toute la page est dans js/commandes.js
function pageOrder() { CM.mount($('#view')); }
// Évènements (tous les membres validés : Discord + ajoutés sur le site) : toute la page est dans js/events.js
function pageEvents() { EV.mount($('#view'), S.query); }

/* ---------- synchronisation ---------- */
let syncing = null;
function sync() {
  if (!foxOn()) return guilde();   // sans Foxhole : pas de liste, seulement l'accueil de la guilde
  if (syncing) { S.again = true; return syncing; }
  const gen = S.wgen;
  S.sync = 'busy'; syncLabel();
  syncing = call('list', S.listV ? { v: S.listV } : {}).then(d => {
    // une saisie est partie pendant cette synchro : sa réponse est plus récente, nouvelle synchro juste après
    if (S.pend || gen !== S.wgen) { S.again = true; return; }
    gotList(d);
  }).catch(x => {
    if (x.code === 'blocked' || OUT.includes(x.code)) { lost(x, t('err.auth')); return; }
    S.sync = 'err';
    if (x.code === 'forbidden') call('me').then(setUser).catch(() => {});   // accès à Foxhole retiré : menu et pages refaits
  }).finally(() => {
    syncing = null; syncLabel();
    if (S.again && !S.pend && S.user) { S.again = false; sync(); }
  });
  return syncing;
}
// annonces et demandes à traiter, relues toutes les 5 min (GD.load) ; sans Foxhole, c'est la synchro affichée en haut
function guilde() {
  return GD.load().then(() => { if (!foxOn()) { S.lastSync = GD.loadedAt(); S.sync = 'ok'; } homeDraw(); }).catch(x => {
    if (x.code === 'blocked' || OUT.includes(x.code)) lost(x, t('err.auth')); else if (!foxOn()) S.sync = 'err';
  }).finally(syncLabel);
}
// liste reçue (synchro ou démarrage) ; same : rien n'a changé depuis la version qu'on a
function gotList(d) {
  if (d.cached) { S.lastSync = d.cached; S.sync = 'busy'; }   // données gardées dans le navigateur : la vraie synchro suit
  else { S.offset = d.now - Date.now(); S.lastSync = Date.now(); S.sync = 'ok'; }
  S.war = d.war; S.apiV = d.api || S.apiV; syncLabel();
  if (d.same) { warChip(); return; }
  S.listV = d.v || '';
  S.structures = d.structures; relink(); S.recent = d.recent; S.points = d.points || []; markIndex();
  onData(); goldCheck();
  if (!d.cached) snapList();
}
// garde la liste pour la prochaine ouverture (pas pendant une saisie : la liste locale peut contenir une saisie pas encore confirmée)
function snapList() {
  if (S.pend || !foxOn()) return;
  snap.set('list', { now: Date.now() + S.offset, war: S.war, v: S.listV, api: S.apiV, structures: S.structures.filter(s => !isTmp(s.id)), recent: S.recent, points: S.points }, { api: S.apiV, off: S.offset });
}
const isTmp = id => String(id).startsWith('tmp');
// écriture (saisie, déplacement…) : comptée pour la synchro et le libellé « Enregistrement… »
async function write(a, p) {
  S.wgen++; pend(1);
  try { return await call(a, p); } finally { pend(-1); }
}
function pend(k) { S.pend = Math.max(0, S.pend + k); syncLabel(); }
function onData() {
  warChip();
  if (!$('#view') || !$('#view').firstElementChild || $('#view .loading')) return;
  if (S.page === 'fox') homeDraw();
  else if (S.page === 'map') {
    updateMarkers(); updateReserves(); renderReserveList();
    const sig = S.points.filter(p => p.kind === 'api').map(p => p.apiKey + p.color + p.reserve).sort().join();
    if (sig !== S.marksSig) { S.marksSig = sig; if (S.apiLayer) S.apiLayer.redraw(); }
    if (S.card && S.card.k === 'structure') {
      // fiche modifiée ailleurs (saisie, fusion, suppression) : réaffichée si personne n'y tape
      const ids = S.card.ids.filter(byId), live = !S.mode && $('#cardin .cmem') && cardIdle();
      if (!ids.length) closeCard();
      else if (live && (ids.length < S.card.ids.length || S.card.sig !== cardSig(ids.map(byId)))) openCard(ids, false);
      else refreshCard();
    } else refreshCard();
  }
  else if (S.page === 'stats' && S.hist) renderStats();
  else if (S.page === 'admin' && !S.exporting && !(document.activeElement && document.activeElement.closest('#adm'))) renderAdmin();
}
function tick() {
  syncLabel();
  if (HOMES[S.page]) homeDraw();
  else if (S.page === 'map') { updateMarkers(); refreshCard(); apiState(); }
  else if (S.page === 'stock') { SK.tick(); stockNews(); }
  else if (S.page === 'todo') TD.tick();
  else if (S.page === 'order') CM.tick();
  else if (S.page === 'events') EV.tick();
  else if (S.page === 'tech') techTick();
  else if (S.page === 'engine' || S.page === 'estats') { /* carte Engine Room : ER.tick() ci-dessous */ }
  else $$('[data-left]').forEach(el => { const s = byId(el.dataset.left); if (s) el.textContent = leftText(s); });
  refreshNav();  // stockpiles réservés qui passent sous 6 h
  orderNav();    // commandes dont la date souhaitée passe sous 6 h
  goldCheck();   // or : structures repassées sous les 10 jours, et fêtes gardées pour le retour sur l'onglet
  ER.tick();     // carte Engine Room : comptes à rebours, synchro (carte, statistiques, accueil)
  EV.bar();      // barre des évènements Discord : compte à rebours, début, fin
}

/* ---------- accueil de Foxhole (#/foxhole) ; celui de la guilde est dans js/guilde.js ---------- */
function feedText(r) {
  const v = { who: r[1] || '?', s: r[3] };
  if (r[4] === 'stock') v.v = nf(r[6]);
  if (r[4] === 'conso') v.v = nf1(r[7]);
  return t('feed.' + r[4], v);
}
// accueil : seulement l'urgent (MSUP sous 24 h, stockpiles réservés à refresh, todolists urgentes) et la dernière mise à jour (js/maj.js)
const ACT_TAG = r => ({ stock: ['tag.stock', 'var(--accent)'], conso: ['tag.conso', '#3fa7ff'], move: ['tag.move', '#6be3e0'], edit: ['tag.edit', 'var(--text3)'], delete: ['tag.delete', '#ff6b5f'] })[r[4]] || ['tag.create', '#a879ff'];
const rfLeft = x => x.k === 'over' ? t('sk.rf.over', { t: dur(-x.left / 36e5) }) : t('sk.rf.left', { t: dur(x.left / 36e5) });
function homeData() {
  const list = S.structures.map(s => ({ s, h: hoursLeft(s), st: statusOf(s) }));
  const counts = Object.fromEntries(STATUSES.map(k => [k, 0]));
  list.forEach(x => counts[x.st]++);
  const rf = foxOn() ? SK.refreshWatch() : null, td = TD.watch();
  // rfHot : stockpiles réservés à refresh dans les 24 h (ou expirés)
  return { list, sorted: [...list].sort((a, b) => a.h - b.h), urgent: counts.red + counts.empty, ok: counts.gold + counts.dark + counts.green, rf, td,
    rfHot: rf ? rf.list.filter(x => x.k !== 'ok') : [] };
}
const prioRow = x => `<div class="prow s-${x.st}" data-go="${esc(x.s.id)}" tabindex="0" role="link"><span class="tic s-${x.st}"><img src="img/types/${esc(x.s.type)}.png" alt=""></span><span class="srow"><span><span class="sname">${esc(x.s.name)}</span><span class="sreg">${esc(x.s.region)}</span></span></span><span class="pbar"><i><b style="width:${pct(x.h)}%"></b></i><b data-left="${esc(x.s.id)}">${esc(leftText(x.s))}</b></span></div>`;
// un stockpile réservé : type de l'hexagone dans une case, ville et nom, minuteur
const rfRow = x => `<a class="hrf" href="#/stock/liste"><span class="sk-rti${x.role ? ' r-' + x.role : ''}">${x.role ? SK.roleSvg(x.role) : I.hexs}</span><span class="hrf-n"><b>${esc(x.town)} · ${esc(x.name)}</b><small>${esc(x.hex)}${x.by ? ' · ' + te('home.rfBy', { who: x.by }) : ''}</small></span><span class="sk-exc ${x.k}">${esc(rfLeft(x))}</span></a>`;
function rfBlock(D, n) {
  if (!D.rf) return `<p class="empty">…</p>`;
  const nx = D.rf.list.find(x => x.k === 'ok');
  return (D.rfHot.length ? D.rfHot.slice(0, n).map(rfRow).join('') : `<p class="empty">${te(D.rf.n ? 'home.rfNone' : 'home.rfEmpty')}${nx ? ' ' + te('home.rfNext', { s: nx.town + ' · ' + nx.name, t: rfLeft(nx) }) : ''}</p>`)
    + (D.rf.never ? `<p class="hnote">${te(D.rf.never > 1 ? 'home.rfNeverN' : 'home.rfNever1', { n: D.rf.never })}</p>` : '');
}
const tdRow = x => `<a class="htd t-${x.type}" href="#/todo?l=${encodeURIComponent(x.id)}"><span class="htd-i">${x.icon}</span><span class="htd-n"><b>${esc(x.title)}</b><small>${x.hot.length ? `<em>${te('home.tdHot', { s: x.hot.slice(0, 3).join(', ') + (x.hot.length > 3 ? '…' : '') })}</em>` : te('td.type.' + x.type)}</small></span><span class="htd-p"><i><b style="width:${(x.pct * 100).toFixed(1)}%"></b></i>${Math.round(x.pct * 100)} %</span></a>`;
function tdBlock(D, n) {
  if (!D.td) return `<p class="empty">…</p>`;
  return D.td.length ? D.td.slice(0, n).map(tdRow).join('') : `<p class="empty">${te('home.tdNone')}</p>`;
}
function majBox() {
  const m = MAJ[0]; if (!m) return '';
  const x = m[lang()] || m.fr;
  return `<section class="hmaj"><div class="hmaj-h"><span class="hmaj-tag">${te('home.majNew')}</span><time datetime="${esc(m.d)}">${esc(fday(new Date(m.d + 'T12:00:00')))}</time></div>
    <p class="hmaj-k">${te('home.majTitle')}</p><h3>${esc(x.t)}</h3><ul>${x.p.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section>`;
}
const actRow = r => { const [k, c] = ACT_TAG(r); return `<div class="fcard"><p>${esc(feedText(r))}</p><div><time datetime="${new Date(r[0]).toISOString()}">${esc(ago(r[0]))}</time><span class="ftag" style="--fc:${c}"><i></i>${te(k)}</span></div></div>`; };
function pageFox() {
  const D = homeData(), { list, sorted, urgent, ok } = D;
  const name = S.user.pseudo || '?';
  const head = urgent ? t(urgent > 1 ? 'home.urgentN' : 'home.urgent1', { n: urgent }) : t(list.length ? 'home.calm' : 'home.none');
  const okbar = list.length ? `<div class="okbar"><i><b style="width:${(ok / list.length * 100).toFixed(1)}%"></b></i>${te('home.okbar', { a: ok, b: list.length })}</div>` : '';
  const recent = S.recent.length ? S.recent.slice(0, 4).map(actRow).join('') : `<p class="empty">${te('home.noRecent')}</p>`;
  const rfHead = D.rf ? `<a class="link" href="#/stock/liste">${te('home.rfAll')}</a>` : '';
  // bandeau : titre MSUP et dernière mise à jour ; mot du jour (js/mot.js) ; évènements des 48 h (s'il y en a) ; puis 4 blocs : priorité MSUP, stockpiles à refresh, todolists, activité ; mot d'accueil, liens et annonces choisis dans l'admin de Foxhole
  $('#view').innerHTML = `<div class="wrap home">${demoBar()}
    <section class="hero hhero"><div class="hero-txt"><p class="hero-hello">${te('home.hello', { name })}</p>
      <h2 class="hero-title${urgent ? '' : ' calm'}">${esc(head)}</h2>
      <a class="btn brass" href="#/carte${sorted[0] ? '?focus=' + encodeURIComponent(sorted[0].s.id) : ''}">${te('home.openMap')}<span class="ok">${I.arrow}</span></a></div>
      ${majBox()}</section>
    ${MO.homeHTML()}
    ${EV.homeStrip('foxhole')}
    <div class="hgrid">
      <section class="box hbox"><div class="shead"><div><p>${esc(warLabel())}</p><h2>${te('home.priority')}</h2></div>${okbar}</div>${sorted.length ? sorted.slice(0, 5).map(prioRow).join('') : `<p class="empty">${te('home.none')}</p>`}</section>
      ${ER.homeHTML()}
      ${foxOn() ? `<section class="box hbox"><div class="shead"><div><p>${te('home.rfSub', { h: D.rf ? nf(D.rf.expire) : 50 })}</p><h2>${te('home.rfTitle')}</h2></div>${rfHead}</div>${rfBlock(D, 5)}</section>` : ''}
      <section class="box hbox"><div class="shead"><div><p>${te('home.tdSub')}</p><h2>${te('nav.todo')}</h2></div><a class="link" href="#/todo">${te('home.tdAll')}</a></div>${tdBlock(D, 4)}</section>
      <section class="box hbox hact"><div class="shead"><h2>${te('home.activity')}</h2></div>${recent}</section>
    </div>${GD.foxExtras()}</div>`;
  ER.homeBind($('#view'));
  MO.homeBind($('#view')); MO.relance();
  $$('[data-go]').forEach(el => {
    const go = () => { location.hash = '#/carte?focus=' + encodeURIComponent(el.dataset.go); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
}
const pct = h => (h === Infinity ? 100 : Math.max(0, Math.min(100, h / 72 * 100))).toFixed(1);
/* ---------- carte ---------- */
const ll = (x, y) => S.map.unproject([x, y], S.meta.maxZoom);
const xy = p => S.map.project(p, S.meta.maxZoom);
const visible = (s, st) => !S.hide.types.includes(s.type) && !S.hide.statuses.includes(st);
// une icône API suivie en MSUP est remplacée par le marqueur de la structure (tant que celui-ci est affiché)
const shownLink = it => { const s = S.links.get(it.key); return !!s && visible(s, statusOf(s)); };
const apiVisible = it => !S.hide.api.includes(W.catOf(it.t)) && !shownLink(it);
const SC = { gold: '#e3ae35', dark: '#5b37b0', green: '#a879ff', orange: '#f5c518', red: '#f0463a', empty: '#9aa1aa' };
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

const phone = () => window.innerWidth <= 900;
function pageMap() {
  if (S.query.status && STATUSES.includes(S.query.status)) S.hide.statuses = STATUSES.filter(k => k !== S.query.status);
  $('#view').innerHTML = `<div class="mapview" id="mapview"><div id="map"></div>
    <div class="mapbar" id="mapbar" role="toolbar" aria-label="${te('map.filters')}"></div>
    <div class="pop" id="pop" hidden></div>
    <div class="hint" id="hint" hidden></div>
    <aside class="card" id="card" hidden><div class="in" id="cardin"></div></aside></div>`;
  initMap(); renderTools(); updateMarkers(); updateReserves(); loadApi();
  if (S.query.focus) focus(S.query.focus);
  if (S.query.point) { const p = S.points.find(x => x.id === S.query.point); if (p) focusPoint(p); }
  if (S.go) { const g = S.go; S.go = null; goTo(g); }
}
// Stockpile all : « Ajouter au stock » ; sur un hexagone Front (et ses villes), ovale avec le flatbed et le train (js/convoi.js)
function skActs(b) {
  S.skFront = !!SK.frontHere(S.stock);
  if (!S.skFront) return b('skadd', I.plus, 'sk.add', 'brass');
  const ic = (id, svg, k) => `<button class="btn brass ic" id="${id}" title="${te(k)}" aria-label="${te(k)}">${svg}</button>`;
  return `<div class="tbpill" role="group" aria-label="${te('cv.group')}">${b('skadd', I.plus, 'sk.add', 'brass')}${ic('skflat', I.glogi, 'cv.flat')}${ic('sktrain', I.train, 'cv.train')}</div>`;
}
// boutons d'ajout dans la barre du haut quand la carte est ouverte : structure pour tous, réserve MSUP pour les admins
function renderActs() {
  const box = $('#tbacts'); if (!box) return;
  const b = (id, icon, k, cls = '') => `<button class="btn ${cls}" id="${id}" title="${te(k)}" aria-label="${te(k)}">${icon}<span>${te(k)}</span></button>`;
  box.innerHTML = S.page === 'map'
    ? `<button class="btn brass" id="addbtn" title="${te('map.add')}" aria-label="${te('map.add')}">${I.plus}<span>${te('map.addShort')}</span></button>${isAdmin() ? `<button class="btn" id="addres" title="${te('res.add')}" aria-label="${te('res.add')}"><img src="img/msup.png" alt=""><span>${te('res.addShort')}</span></button>` : ''}`
    : S.page === 'bunker' ? b('bknew', I.plus, 'bk.new', 'brass') + b('bkplans', I.folder, 'bk.plans') + b('bkshare', I.link, 'bk.share') + b('bkimg', I.image, 'bk.image')
    : S.page === 'stock' ? skActs(b)
    : S.page === 'intel' ? b('itnew', I.image, 'it.import', 'brass') + b('itnoteb', I.info, 'it.noteBtn')
    : S.page === 'todo' && isAdmin() ? b('tdnew', I.plus, 'td.new', 'brass')
    : S.page === 'order' ? b('fonew', I.plus, 'fo.newShort', 'brass')
    : S.page === 'medal' ? (isAdmin() && !/^#\/medailles\/(proposer|annonce)/.test(location.hash) ? b('mdnew', I.plus, 'md.new', 'brass') : '')
    : S.page === 'prom' ? (isAdmin() && !/^#\/promotions\/(proposer|annonce)/.test(location.hash) ? b('pmnew', I.plus, 'pm.new', 'brass') : '')
    : S.page === 'events' ? (EV.canAdd() ? b('evnew', I.plus, 'ev.newShort', 'brass') : '')
    : S.page === 'engine' ? b('eradd', I.plus, 'er.addShort', 'brass') + (isAdmin() ? `<button class="btn" id="erdep" title="${te('er.dep.add')}" aria-label="${te('er.dep.add')}"><img src="img/fuel.png" alt=""><span>${te('er.dep.addShort')}</span></button>` : '')
    : '';
  if ($('#skadd')) $('#skadd').addEventListener('click', () => SK.openAdd());
  if ($('#skflat')) { $('#skflat').addEventListener('click', () => CV.open('flat', S.stock)); $('#sktrain').addEventListener('click', () => CV.open('train', S.stock)); }
  if ($('#itnew')) { $('#itnew').addEventListener('click', () => IN.startImport()); $('#itnoteb').addEventListener('click', () => IN.showNote()); }
  if ($('#tdnew')) $('#tdnew').addEventListener('click', () => TD.create());
  if ($('#fonew')) $('#fonew').addEventListener('click', () => CM.create());
  if ($('#evnew')) $('#evnew').addEventListener('click', () => EV.create());
  if ($('#mdnew')) $('#mdnew').addEventListener('click', () => { location.hash = '#/medailles/proposer'; });
  if ($('#pmnew')) $('#pmnew').addEventListener('click', () => { location.hash = '#/promotions/proposer'; });
  if ($('#eradd')) $('#eradd').addEventListener('click', () => ER.startAdd());
  if ($('#erdep')) $('#erdep').addEventListener('click', () => ER.startAddDepot());
  if ($('#addbtn')) $('#addbtn').addEventListener('click', () => startMode('add', t('map.addHint')));
  if ($('#addres')) $('#addres').addEventListener('click', () => startMode('addReserve', t('res.addHint')));
  if ($('#bknew')) {
    $('#bknew').addEventListener('click', bkNew);
    $('#bkplans').addEventListener('click', bkPlans);
    $('#bkshare').addEventListener('click', bkShare);
    $('#bkimg').addEventListener('click', bkImage);
  }
}
function initMap() {
  const m = S.meta;
  const map = S.map = L.map('map', { crs: L.CRS.Simple, minZoom: 2, maxZoom: m.maxZoom + 1, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 120, attributionControl: false, zoomControl: false });
  const b = L.latLngBounds(map.unproject([0, m.height], m.maxZoom), map.unproject([m.width, 0], m.maxZoom));
  const Tiles = L.TileLayer.extend({ getTileUrl(c) { const z = this._getZoomForUrl(), col = S.tiles && S.tiles[z] && S.tiles[z][c.x]; return col && col.includes(c.y) ? L.TileLayer.prototype.getTileUrl.call(this, c) : BLANK; } });
  new Tiles('tiles/{z}/{x}/{y}.webp', { tileSize: m.tileSize, noWrap: true, bounds: b, maxNativeZoom: m.maxZoom, maxZoom: m.maxZoom + 1, errorTileUrl: BLANK, keepBuffer: 3 }).addTo(map);
  map.setMaxBounds(b.pad(.12));
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  const pad = !phone() ? { paddingTopLeft: [S.rail ? 24 : 110, 96], paddingBottomRight: [24, 24] } : { paddingTopLeft: [10, 60] };
  const pts = S.structures.map(s => ll(s.x, s.y));
  if (S.view) map.setView(S.view.c, S.view.z);
  else if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(.3), { ...pad, maxZoom: 5 });
  else map.fitBounds(b, pad);
  L.layerGroup(m.regions.map(r => L.marker(ll(r.cx, r.cy), { icon: L.divIcon({ className: 'rl', html: `<span>${esc(r.name)}</span>`, iconSize: null }), interactive: false, keyboard: false }))).addTo(map);
  S.apiLayer = W.makeLayer(m.maxZoom, { items: () => S.api.items, visible: apiVisible, mark: markOf }).addTo(map);
  S.mlayer = L.layerGroup().addTo(map);
  S.rlayer = L.layerGroup().addTo(map);
  const far = () => { const z = map.getZoom(), el = $('#map'); if (el) { el.classList.toggle('far', z <= 3); el.classList.toggle('labels', z >= 4); el.classList.toggle('names', z >= 5); el.dataset.z = z; } };
  map.on('zoomend', far); far();
  map.on('click', onMapClick);
  map.on('mousemove', onHover);
  map.on('mouseout', () => hover(null));
}
function leaveMap() {
  if (!S.map) return;
  S.view = { c: S.map.getCenter(), z: S.map.getZoom() };
  S.map.remove(); S.map = null; S.mlayer = null; S.rlayer = null; S.apiLayer = null; S.circle = null; S.tip = null;
  S.markers.clear(); S.rmarkers.clear(); S.ghost = null; S.sel = new Set(); S.moveIds = null; S.card = null; S.mode = null;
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
/* structures fusionnées = même position exacte (x, y) : une seule icône avec leur nombre, une fiche qui les montre toutes */
const posKey = s => s.x + ',' + s.y;
const urgent = (a, b) => (hoursLeft(a) - hoursLeft(b)) || a.name.localeCompare(b.name);
// structures affichées, regroupées par position ; celles qu'on déplace forment leur propre icône
function mapGroups() {
  const g = new Map();
  for (const s of S.structures) {
    if (!visible(s, statusOf(s)) && !S.sel.has(s.id)) continue;
    const k = S.moveIds && S.moveIds.includes(s.id) ? 'mv' : posKey(s);
    if (g.has(k)) g.get(k).push(s); else g.set(k, [s]);
  }
  return [...g.values()].map(a => a.sort(urgent));
}
// une structure et celles fusionnées avec elle, comme sur la carte
function together(id) {
  const s = byId(id); if (!s) return [];
  return S.structures.filter(x => posKey(x) === posKey(s) && (x.id === id || S.sel.has(x.id) || visible(x, statusOf(x)))).map(x => x.id);
}
const markerOf = id => [...S.markers.values()].find(m => m._ids && m._ids.includes(id));
// g : structures d'une icône, la plus urgente d'abord (sa couleur), conso additionnée, nombre en haut à gauche
function icon(g, sel) {
  const s = g[0], st = statusOf(s), n = g.length, c = g.reduce((a, x) => a + (Number(x.conso) || 0), 0);
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19],
    html: `<div class="mk s-${st}${s.updatedAt ? ' known' : ''}${isLong(s) ? ' long' : ''}${sel ? ' sel' : ''}"><span class="pin"><span class="pic"><img src="img/types/${esc(s.type)}.png" alt=""></span>${esc(c ? nf1(c) + '/h' : '–')}</span>${n > 1 ? `<span class="cnt">${n}</span>` : ''}<span class="lab">${esc(g.map(x => x.name).join(' · '))}</span></div>` });
}
const tipHTML = g => g.map(s => `<div class="ti"><b>${esc(s.name)}</b><span>${esc(leftText(s))}${s.conso ? ', ' + esc(nf1(s.conso)) + ' MSUP/h' : ''}</span></div>`).join('');
function updateMarkers() {
  if (!S.map) return;
  const seen = new Set();
  for (const g of mapGroups()) {
    const s = g[0], st = statusOf(s), ids = g.map(x => x.id), mid = [...ids].sort().join('+'), sel = ids.some(id => S.sel.has(id));
    const key = [st, s.type, sel, !!s.updatedAt, isLong(s), g.map(x => x.name + ':' + x.conso).join('|')].join('|');
    seen.add(mid);
    let mk = S.markers.get(mid);
    if (!mk) {
      mk = L.marker(ll(s.x, s.y), { icon: icon(g, sel), riseOnHover: true, alt: s.name });
      mk.bindTooltip('', { direction: 'top', offset: [0, -20], className: 'tip' });
      mk.on('click', e => markerClick(mk, e));
      mk.on('contextmenu', () => markerPick(mk));
      mk.on('dragend', () => moved(mk));
      mk._k = key; mk.addTo(S.mlayer); S.markers.set(mid, mk);
    } else {
      if (mk._k !== key) { mk.setIcon(icon(g, sel)); mk._k = key; }
      if (!mk._mv) mk.setLatLng(ll(s.x, s.y));
    }
    mk._ids = ids;
    mk.setZIndexOffset(sel ? 1000 : st === 'red' ? 400 : st === 'empty' ? 300 : 0);
    mk.setTooltipContent(tipHTML(g));
  }
  for (const [k, mk] of S.markers) if (!seen.has(k)) { mk.remove(); S.markers.delete(k); }
  const sig = [...S.links.values()].filter(s => visible(s, statusOf(s))).map(s => s.apiKey).sort().join();
  if (sig !== S.linkSig) { S.linkSig = sig; if (S.apiLayer) S.apiLayer.redraw(); }
  if ($('#mapbar')) counts();
}
// clic : fiche de l'icône ; Ctrl + clic, clic droit ou appui long : l'ajoute à la fiche ouverte, ou l'en retire, pour fusionner
// (le clic ou le menu qui peut suivre aussitôt, selon le système, est ignoré)
const justPicked = mk => Date.now() - (mk._pickT || 0) < 400;
function markerPick(mk) {
  if (S.mode || justPicked(mk)) return;
  mk._pickT = Date.now(); pickMore(mk._ids);
}
function markerClick(mk, e) {
  if (S.mode || justPicked(mk)) return;
  const o = e && e.originalEvent;
  if (o && (o.ctrlKey || o.metaKey)) markerPick(mk); else openCard(mk._ids);
}
function pickMore(ids) {
  const cur = S.card && S.card.k === 'structure' ? S.card.ids : [];
  const next = ids.every(id => cur.includes(id)) ? cur.filter(id => !ids.includes(id)) : [...cur, ...ids.filter(id => !cur.includes(id))];
  if (next.length) openCard(next, false); else closeCard();
}
function rIcon(p, sel) {
  const ring = p.color ? ` style="--rc:${esc(p.color)};--rcf:${rgbaHex(p.color, .3)}"` : '';
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19],
    html: `<div class="rk${sel ? ' sel' : ''}${p.color ? ' ring' : ''}"${ring}><img src="img/msup.png" alt=""><span class="lab">${esc(p.name)}</span></div>` });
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
  const box = $('#mapbar'); if (!box) return;
  box.innerHTML = `<button class="mchip" id="fall">${te('map.all')}</button>
    ${STATUSES.map(k => `<button class="mchip s-${k}" data-st="${k}"><span class="mini"></span>${te('status.' + k)}<b></b></button>`).join('')}
    <button class="mchip" data-pop="types" aria-haspopup="true" aria-expanded="false">${I.filter}${te('map.types')}</button>
    <button class="mchip" data-pop="api" aria-haspopup="true" aria-expanded="false"><img src="img/api/TownBaseTier1.png" alt="">${te('map.apiShort')}</button>
    <button class="mchip" data-pop="res" aria-haspopup="true" aria-expanded="false"><img src="img/msup.png" alt="">${te('res.list')}</button>`;
  $('#fall').addEventListener('click', () => { S.hide = { types: [], statuses: [], api: [] }; saveHide(); });
  $$('[data-st]', box).forEach(b => b.addEventListener('click', () => toggleHide('statuses', b.dataset.st)));
  $$('[data-pop]', box).forEach(b => b.addEventListener('click', () => openPop(b.dataset.pop, b)));
  counts();
}
// menus des filtres : types, carte de guerre, emplacements MSUP
function openPop(kind, btn) {
  const pop = $('#pop'), view = $('#mapview'), bar = $('#mapbar'); if (!pop) return;
  const again = !pop.hidden && pop.dataset.kind === kind;
  closePop();
  if (again) return;
  pop.dataset.kind = kind;
  pop.innerHTML = kind === 'types' ? `<h4>${te('map.types')}</h4>${TYPES.map(k => `<button class="chip" data-ty="${k}"><img src="img/types/${k}.png" alt=""><span>${te('type.' + k)}</span><b></b></button>`).join('')}`
    : kind === 'api' ? `<h4>${te('map.api')}</h4>${W.CATS.map(k => `<button class="chip" data-api="${k}"><img src="img/api/${CAT_ICON[k]}.png" alt=""><span>${te('cat.' + k)}</span><b></b></button>`).join('')}<p class="apistate" id="apistate" role="status"></p>`
    : `<h4>${te('res.list')}</h4><div class="rlist" id="rlist"></div>`;
  $$('[data-ty]', pop).forEach(b => b.addEventListener('click', () => toggleHide('types', b.dataset.ty)));
  $$('[data-api]', pop).forEach(b => b.addEventListener('click', () => toggleHide('api', b.dataset.api)));
  pop.hidden = false;
  const card = $('#card'), lim = (card && !card.hidden && !phone() ? card.offsetLeft : view.clientWidth) - 8;
  pop.style.left = Math.max(8, Math.min(bar.offsetLeft + btn.offsetLeft, lim - pop.offsetWidth)) + 'px';
  pop.style.top = (bar.offsetTop + btn.offsetTop + btn.offsetHeight + 8) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  counts(); apiState(); renderReserveList();
}
function closePop() {
  const pop = $('#pop'); if (!pop || pop.hidden) return;
  pop.hidden = true; pop.dataset.kind = '';
  $$('[data-pop]').forEach(b => b.setAttribute('aria-expanded', 'false'));
}
function renderReserveList() {
  const box = $('#rlist'); if (!box) return;
  const list = S.points.filter(p => p.reserve).sort((a, b) => pointName(a).localeCompare(pointName(b)));
  const ico = p => { if (p.kind !== 'api') return 'img/msup.png'; const it = apiByKey(p.apiKey); return it ? W.iconFile(it.t) : 'img/supplies.png'; };
  box.innerHTML = list.length ? list.map(p => `<button class="ritem" data-pid="${esc(p.id)}"><img src="${ico(p)}" alt=""><span><b>${esc(pointName(p))}</b><small>${esc(p.region)}</small></span></button>`).join('')
    : `<p class="empty">${te('res.none')}</p>`;
  $$('[data-pid]', box).forEach(b => b.addEventListener('click', () => { const p = S.points.find(x => x.id === b.dataset.pid); closePop(); if (p) focusPoint(p); }));
}
function toggleHide(kind, k) { const a = S.hide[kind]; S.hide[kind] = a.includes(k) ? a.filter(x => x !== k) : [...a, k]; saveHide(); }
function saveHide() { localStorage.setItem('krgg.hide', JSON.stringify(S.hide)); updateMarkers(); if (S.apiLayer) S.apiLayer.redraw(); counts(); }
function counts() {
  const c = {};
  S.structures.forEach(s => { const st = statusOf(s); c[st] = (c[st] || 0) + 1; c[s.type] = (c[s.type] || 0) + 1; });
  S.api.items.forEach(it => { const k = 'api_' + W.catOf(it.t); c[k] = (c[k] || 0) + 1; });
  const set = (sel, kind, pre) => $$(sel).forEach(b => { const k = b.dataset[kind], off = S.hide[pre].includes(k); b.classList.toggle('off', off); b.setAttribute('aria-pressed', !off); $('b', b).textContent = c[(pre === 'api' ? 'api_' : '') + k] || 0; });
  set('[data-st]', 'st', 'statuses'); set('[data-ty]', 'ty', 'types'); set('[data-api]', 'api', 'api');
  const all = $('#fall'); if (all) all.classList.toggle('on', !S.hide.types.length && !S.hide.statuses.length && !S.hide.api.length);
  $$('[data-pop]').forEach(b => b.classList.toggle('filtered', b.dataset.pop === 'types' ? S.hide.types.length > 0 : b.dataset.pop === 'api' ? S.hide.api.length > 0 : false));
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
  closePop();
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
  const wasMove = S.mode === 'move';
  if (wasMove) { const mk = S.moveIds && markerOf(S.moveIds[0]); if (mk) { mk.dragging.disable(); mk._mv = false; } }
  if (S.mode === 'moveReserve' && S.card) { const mk = S.rmarkers.get(S.card.id), p = S.points.find(x => x.id === S.card.id); if (mk) { mk.dragging.disable(); if (p) mk.setLatLng(ll(p.x, p.y)); } }
  if (S.ghost) { S.ghost.remove(); S.ghost = null; }
  const wasCreate = S.mode === 'create' || S.mode === 'createReserve';
  S.mode = null; S.moveIds = null; hint(); if ($('#map')) $('#map').classList.remove('adding');
  if (wasMove) { updateMarkers(); if (S.card && S.card.k === 'structure') showRanges(S.card.ids.map(byId).filter(Boolean)); }
  if (wasCreate) closeCard();
}
function ghost(x, y) {
  if (S.ghost) S.ghost.remove();
  S.ghost = L.marker(ll(x, y), { icon: L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 18], html: '<div class="mk ghost"></div>' }), interactive: false }).addTo(S.map);
}

/* ---------- fiches ---------- */
function setCard(c) {
  S.card = c; S.sel = new Set(c && c.k === 'structure' ? c.ids : []);
  clearRange();
  const card = $('#card');
  if (card) card.hidden = !c;
  closePop();
  const v = $('#mapview'); if (v) v.classList.toggle('carded', !!c);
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
const circleOf = (s, m) => { const col = SC[statusOf(s)]; return L.circle(ll(s.x, s.y), { radius: m * W.PX_PER_M / Math.pow(2, S.meta.maxZoom), color: col, weight: 2, dashArray: '7 5', fillColor: col, fillOpacity: .1, interactive: false }); };
function showRange(s, m = rangeOf(s)) {
  clearRange();
  if (!S.map || !(m > 0)) return;
  S.circle = circleOf(s, m).addTo(S.map);
}
// portée de chaque structure de la fiche
function showRanges(list) {
  clearRange();
  if (!S.map) return;
  S.circle = L.layerGroup(list.filter(s => rangeOf(s) > 0).map(s => { const c = circleOf(s, rangeOf(s)); c._sid = s.id; return c; })).addTo(S.map);
}
function clearRange() { if (S.circle) { S.circle.remove(); S.circle = null; } }
// fiche d'une ou plusieurs structures : un id seul l'ouvre avec celles fusionnées avec lui
function openCard(ids, pan = true) {
  const list = (Array.isArray(ids) ? ids : together(ids)).map(byId).filter(Boolean);
  if (!list.length) return;
  if (S.mode === 'create' || S.mode === 'createReserve') cancelMode();
  const many = list.length > 1, merged = many && list.every(s => posKey(s) === posKey(list[0]));
  if (merged) list.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  setCard({ k: 'structure', ids: list.map(s => s.id) });
  S.card.sig = cardSig(list);
  showRanges(list);
  const p = ll(list[0].x, list[0].y);
  if (pan && S.map && !phone()) S.map.panInside(p, { paddingTopLeft: [S.rail ? 40 : 130, 110], paddingBottomRight: [440, 60] });
  $('#cardin').innerHTML = (many ? grpHTML(list, merged) : '') + list.map(s => cardHTML(s, many)).join('');
  if (pan) keepVisible(p);
  $('#cclose').addEventListener('click', closeCard);
  if ($('#gmerge')) $('#gmerge').addEventListener('click', () => doMerge(list.map(s => s.id)));
  if ($('#gmove')) $('#gmove').addEventListener('click', () => startMove(S.structures.filter(x => posKey(x) === posKey(list[0])).map(x => x.id)));
  $$('#cardin .cmem').forEach(sec => {
    const id = sec.dataset.id;
    $('form', sec).addEventListener('submit', e => saveCard(e, id));
    $$('[data-a]', sec).forEach(b => b.addEventListener('click', () => {
      if (isTmp(id)) { toast(t('sync.saving')); return; }   // structure tout juste posée, pas encore confirmée par le script
      if (b.dataset.a === 'edit') editCard(id); else if (b.dataset.a === 'move') startMove([id]); else removeStructure(id);
    }));
  });
}
// ce qui change le contenu fixe de la fiche (le reste est mis à jour par refreshCard)
const cardSig = list => list.map(s => [s.id, s.x, s.y, s.name, s.type, s.note, s.region, s.range, s.mine, s.apiKey, s.msup, s.conso, s.updatedAt, s.updatedBy, together(s.id).length].join('|')).join('#');
const cardIdle = () => !$$('#cardin input, #cardin textarea').some(i => i.value || i === document.activeElement);
// en-tête de plusieurs structures : sélection (bouton Fusionner) ou structures déjà fusionnées
function grpHTML(list, merged) {
  const n = list.length, plan = merged ? null : mergePlan(list);
  const all = merged ? S.structures.filter(x => posKey(x) === posKey(list[0])) : [];
  const act = merged ? (all.every(s => canManage(s) && !s.apiKey) ? `<button class="btn ghost" type="button" id="gmove">${te('grp.move')}</button>` : '')
    : plan.err ? `<p class="ferr">${esc(plan.err)}</p>`
    : `<p class="gtxt">${te('grp.mergeT', { s: plan.to.name })}</p><button class="btn brass full" type="button" id="gmerge">${te('grp.merge')}<span class="ok">${I.merge}</span></button>`;
  return `<div class="cgrp"><div class="ctop"><span class="ctype">${I.merge}${te(merged ? 'grp.merged' : 'grp.selected', { n })}</span>${closeBtn()}</div>${act}</div>`;
}
// fusion : une structure de la carte de guerre ou qu'on ne peut pas gérer reste en place et les autres la rejoignent ;
// sinon l'endroit qui en réunit le plus, puis la première choisie
function mergePlan(list) {
  const fixed = list.filter(s => s.apiKey || !canManage(s)), spots = [...new Set(fixed.map(posKey))];
  if (spots.length > 1) return { err: t('grp.fixed', { a: fixed.find(s => posKey(s) === spots[0]).name, b: fixed.find(s => posKey(s) === spots[1]).name }) };
  let to = fixed[0];
  if (!to) {
    const n = {}; list.forEach(s => { n[posKey(s)] = (n[posKey(s)] || 0) + 1; });
    const best = Math.max(...Object.values(n)); to = list.find(s => n[posKey(s)] === best);
  }
  return { to, go: list.filter(s => posKey(s) !== posKey(to)) };
}
async function doMerge(ids) {
  if (ids.some(isTmp)) { toast(t('sync.saving')); return; }
  const plan = mergePlan(ids.map(byId).filter(Boolean));
  if (plan.err) { toast(plan.err, 'err'); return; }
  const b = $('#gmerge'); if (b) b.disabled = true;
  const run = moveAll(plan.go.map(s => s.id), plan.to.x, plan.to.y, plan.to.region);
  openCard(plan.to.id, false);
  try { await run; toast(t('grp.done')); } catch (x) { toast(errText(x), 'err'); sync(); openCard(plan.to.id, false); }
}
// déplacer une ou plusieurs structures au même endroit : affiché tout de suite, un seul appel avec le script à jour
async function moveAll(ids, x, y, region) {
  const prev = ids.map(byId).filter(Boolean);
  prev.forEach(s => upsert({ ...s, x, y, region }));
  if (S.page === 'map') updateMarkers();
  try {
    if (S.apiV >= 2 && ids.length > 1) (await write('move', { ids, x, y, region })).forEach(upsert);
    else for (const id of ids) upsert(await write('move', { id, x, y, region }));
    sync();
  } catch (e) { prev.forEach(upsert); throw e; }
  finally { if (S.page === 'map') { updateMarkers(); refreshCard(); } }
}
function cardHTML(s, many = false) {
  const st = statusOf(s), it = s.apiKey ? apiByKey(s.apiKey) : null, id = esc(s.id);
  const meta = it ? (W.nameOf(it.t, lang()) === t('type.' + s.type) ? '' : W.nameOf(it.t, lang()) + t('sep')) + teamName(it.team) : '';
  return `<section class="cmem" data-id="${id}">${cardHead(te('type.' + s.type), esc(s.name), esc(s.region + t('sep') + t('card.rangeShort', { m: rangeOf(s) })),
      `<img class="cpic" src="img/types/${esc(s.type)}.png" alt="">`, (meta ? `<p class="cmeta">${esc(meta)}</p>` : '') + (s.note ? `<p class="cnote">${esc(s.note)}</p>` : '')
      + (s.createdAt ? `<p class="cmeta">${te('res.by', { who: s.createdBy || '?', d: fday(s.createdAt) })}</p>` : ''), !many)}
    <div class="cblock s-${st}" data-sc="${id}"><p class="lbl">${te('card.left')}</p>
      <p class="cleft" data-left="${id}">${esc(leftText(s))}</p>${gauge(s, 24, 3)}
      <p class="cwhen" data-when="${id}">${esc(whenText(s))}</p></div>
    ${s.updatedAt ? `<div class="cboxes"><div class="cbox"><span>${te('card.lastShort')}</span><b>${nf(s.msup)}</b><span>${esc(ago(s.updatedAt))}, ${esc(s.updatedBy || '?')}</span></div>
      <div class="cbox est"><span>${te('card.estShort')}</span><b data-est="${id}">${nf(est(s))}</b><span>${te('card.consoShort', { v: s.conso ? nf1(s.conso) : '-' })}</span></div></div>`
      : `<p class="cmeta">${te('card.never')}</p>`}
    <form class="cform" novalidate autocomplete="off">
      <div class="csec"><label class="field"><span>${te('card.newStock')}</span><input name="msup" inputmode="numeric" placeholder="${s.updatedAt ? esc(nf(est(s))) : '0'}"></label>
        <label class="field"><span>${te('card.newConso')}</span><input name="conso" inputmode="decimal" placeholder="${s.conso ? esc(nf1(s.conso)) : '0'}"></label></div>
      <p class="ferr" role="alert"></p>
      ${okBtn(te('card.save'))}
    </form>
    ${canManage(s) ? `<div class="cadmin"><button class="btn ghost" type="button" data-a="edit">${te('card.edit')}</button>${s.apiKey ? '' : `<button class="btn ghost" type="button" data-a="move">${te(together(s.id).length > 1 ? 'grp.split' : 'card.move')}</button>`}<button class="btn danger" type="button" data-a="del">${te(s.apiKey ? 'link.stop' : 'card.delete')}</button></div>` : ''}
    ${many ? '' : `<p class="ctip">${I.merge}<span class="k">${te('grp.tip')}</span><span class="t">${te('grp.tipTouch')}</span></p>`}</section>`;
}
function refreshCard() {
  if (!S.card || S.card.k !== 'structure' || !$('#card') || $('#card').hidden || !$('#cardin .cmem')) return;
  for (const id of S.card.ids) {
    const s = byId(id); if (!s) continue;
    const st = statusOf(s), q = a => $(`#cardin [${a}="${CSS.escape(id)}"]`);
    $$(`#cardin [data-sc="${CSS.escape(id)}"]`).forEach(el => { STATUSES.forEach(k => el.classList.remove('s-' + k)); el.classList.add('s-' + st); });
    const l = q('data-left'); if (l) l.textContent = leftText(s);
    const w = q('data-when'); if (w) w.textContent = whenText(s);
    const e = q('data-est'); if (e) e.textContent = nf(est(s));
    const g = q('data-g'); if (g) g.outerHTML = gauge(s, 24, 3);
  }
  if (S.circle && S.circle.eachLayer) S.circle.eachLayer(c => { const s = byId(c._sid); if (s) { const col = SC[statusOf(s)]; c.setStyle({ color: col, fillColor: col }); } });
}
// réaffiche la fiche en gardant ce qui est tapé dans les autres structures
function reopen(except) {
  if (!S.card || S.card.k !== 'structure') return;
  const vals = {};
  $$('#cardin .cmem').forEach(sec => { if (sec.dataset.id !== except) vals[sec.dataset.id] = [$('[name=msup]', sec).value, $('[name=conso]', sec).value]; });
  openCard(S.card.ids, false);
  $$('#cardin .cmem').forEach(sec => { const v = vals[sec.dataset.id]; if (v) { $('[name=msup]', sec).value = v[0]; $('[name=conso]', sec).value = v[1]; } });
}
const clean = v => v.replace(/[\s  ']/g, '').replace(',', '.');
async function saveCard(e, id) {
  e.preventDefault();
  const f = e.target, m = clean(f.msup.value), c = clean(f.conso.value), err = $('.ferr', f);
  err.textContent = '';
  if (!m && !c) { err.textContent = t('card.noChange'); return; }
  if (isTmp(id)) { err.textContent = t('sync.saving'); return; }
  if ((m && !(Number(m) >= 0)) || (c && !(Number(c) >= 0))) { err.textContent = t('err.invalid_number'); return; }
  const prev = byId(id); if (!prev) return;
  // affichée tout de suite, calculée comme le fera le script ; remise comme avant si le script refuse
  const next = { ...prev, msup: m ? Math.round(Number(m)) : Math.round(est(prev)), conso: c ? Math.round(Number(c) * 10) / 10 : prev.conso, updatedAt: now(), updatedBy: S.user.pseudo };
  upsert(next); toast(t('card.saved')); reopen(id); if (S.page === 'map') updateMarkers();
  try {
    const s = await write('update', { id, msup: m || undefined, conso: c || undefined });
    if (byId(id) === next) upsert(s);   // pas de saisie plus récente sur la même structure entre-temps
    if (S.page === 'map') { updateMarkers(); refreshCard(); }
    sync();
  } catch (x) {
    if (byId(id) === next) upsert(prev);
    if (S.page === 'map') updateMarkers();
    const sec = S.card && S.card.k === 'structure' && S.card.ids.includes(id) ? (reopen(id), $(`#cardin .cmem[data-id="${CSS.escape(id)}"]`)) : null;
    if (sec) { $('[name=msup]', sec).value = m; $('[name=conso]', sec).value = c; $('.ferr', sec).textContent = errText(x); }
    else toast(errText(x), 'err');
  }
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
  const back = S.card && S.card.k === 'structure' ? S.card.ids : [id];
  $('#cardin').innerHTML = `${cardHead(te('card.edit'), esc(s.name), esc(s.region), `<img class="cpic" src="img/types/${esc(s.type)}.png" alt="">`)}
    <form class="cform" id="eform" data-type="${esc(s.type)}" novalidate autocomplete="off">
      ${s.apiKey ? '' : `<div class="field"><span>${te('f.type')}</span>${typePicker(s.type)}</div>
      ${rangeField(rangeOf(s), s.type === 'tunnel')}`}
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(s.name)}" maxlength="60" required></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(s.note)}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      ${okBtn(te('card.editSave'))}
    </form>`;
  const f = $('#eform');
  showRange(s);
  bindPicker(f, m => showRange(s, m));
  $('#cclose').addEventListener('click', () => openCard(back, false));
  // affiché tout de suite ; remis comme avant si le script refuse
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const prev = byId(id); if (!prev) return;
    const p = { id, name: f.name.value, note: f.note.value, type: s.apiKey ? undefined : f.dataset.type, range: !s.apiKey && f.dataset.type === 'tunnel' ? f.range.value : undefined };
    const type = p.type || prev.type;
    const next = { ...prev, name: p.name.trim(), note: p.note.trim(), type, range: type === 'tunnel' ? (p.range === undefined ? (prev.range ?? 100) : Math.round(Number(p.range))) : null };
    upsert(next); toast(t('admin.saved')); openCard(back, false);
    if (S.page === 'map') updateMarkers();
    try {
      const r = await write('edit', p);
      if (byId(id) === next) upsert(r);
      if (S.page === 'map') { updateMarkers(); refreshCard(); }
      sync();
    } catch (x) {
      if (byId(id) === next) upsert(prev);
      if (S.page === 'map') updateMarkers();
      if (S.card && S.card.k === 'structure' && S.card.ids.includes(id) && cardIdle()) openCard(S.card.ids, false);
      toast(errText(x), 'err');
    }
  });
  f.name.focus();
}
// déplacer une structure (la sortir d'une fusion : « Séparer »), ou toutes celles fusionnées au même endroit
function startMove(ids) {
  const s = byId(ids[0]); if (!s) return;
  const txt = ids.length > 1 ? t('grp.moveHint') : together(s.id).length > 1 ? t('grp.splitHint', { s: s.name }) : t('map.moveHint');
  S.mode = 'move'; S.moveIds = ids; clearRange();
  updateMarkers();
  const mk = markerOf(ids[0]);
  if (!mk) { cancelMode(); return; }
  mk._mv = true; mk.dragging.enable(); hint(txt);
}
async function moved(mk) {
  if (S.mode !== 'move' || !mk._mv) return;
  const ids = S.moveIds || [], p = xy(mk.getLatLng()), region = regionAt(p.x, p.y);
  if (!region) { toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); S.mode = null; hint();
  const x = Math.round(p.x), y = Math.round(p.y);
  mk._mv = false; S.moveIds = null;
  const run = moveAll(ids, x, y, region);
  openCard(ids[0], false);
  try { await run; toast(t('card.moved')); }
  catch (e) { toast(errText(e), 'err'); sync(); openCard(ids[0], false); }
}
async function removeStructure(id) {
  const s = byId(id); if (!s) return;
  const lk = !!s.apiKey;
  if (!await ask({ title: t(lk ? 'link.stopQ' : 'card.deleteQ', { s: s.name }), text: t(lk ? 'link.stopT' : 'card.deleteT'), ok: t(lk ? 'link.stop' : 'card.delete'), danger: true })) return;
  // retirée tout de suite ; remise si le script refuse
  dropStructure(id);
  const rest = S.card && S.card.k === 'structure' ? S.card.ids.filter(x => x !== id && byId(x)) : [];
  if (rest.length) openCard(rest, false); else closeCard();
  if (S.page === 'map') updateMarkers();
  toast(t(s.apiKey ? 'link.stopped' : 'card.deleted'));
  try { await write('delete', { id }); sync(); }
  catch (x) { if (!byId(id)) upsert(s); if (S.page === 'map') updateMarkers(); toast(errText(x), 'err'); }
}
function openCreate(x, y, region) {
  setCard({ k: 'create' }); S.mode = 'create'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  const probe = { x, y, type: 'tunnel', updatedAt: 0, msup: 0, conso: 0 };
  $('#cardin').innerHTML = `${cardHead(te('map.addShort'), te('create.title'), esc(region))}
    <form class="cform" id="nform" data-type="tunnel" novalidate autocomplete="off">
      <div class="field"><span>${te('f.type')}</span>${typePicker('tunnel')}</div>
      ${rangeField(100, true)}
      <label class="field"><span>${te('f.name')}</span><input name="name" maxlength="60" required placeholder="${te('f.namePh')}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500"></textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      ${okBtn(te('create.save'))}
    </form>`;
  const f = $('#nform');
  showRange(probe, 100);
  bindPicker(f, m => showRange(probe, m));
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    // posée tout de suite avec un identifiant provisoire, remplacée par celle du script
    const type = f.dataset.type, p = { type, name: f.name.value, note: f.note.value, region, x, y, range: type === 'tunnel' ? f.range.value : undefined };
    const tmp = { id: 'tmp' + Date.now().toString(36), type, name: p.name.trim(), note: p.note.trim(), region, x: Math.round(x), y: Math.round(y), msup: 0, conso: 0,
      updatedAt: 0, updatedBy: '', createdAt: now(), createdBy: S.user.pseudo, range: type === 'tunnel' ? Math.round(Number(p.range)) : null, apiKey: '', mine: true };
    upsert(tmp); if (S.ghost) { S.ghost.remove(); S.ghost = null; } S.mode = null; toast(t('create.done'));
    if (S.page === 'map') updateMarkers();
    openCard(tmp.id);
    try {
      const s = await write('create', p);
      dropStructure(tmp.id); upsert(s);
      if (S.page === 'map') updateMarkers();
      if (S.card && S.card.k === 'structure' && S.card.ids.includes(tmp.id)) openCard(S.card.ids.map(i => (i === tmp.id ? s.id : i)), false);
      sync();
    } catch (x) {
      dropStructure(tmp.id);
      if (S.page === 'map') updateMarkers();
      if (S.card && S.card.k === 'structure' && S.card.ids.includes(tmp.id)) closeCard();
      toast(errText(x), 'err');
    }
  });
  f.name.focus();
}

/* ---------- réserves MSUP et marquages de la carte de guerre ---------- */
function openReserveCard(id) {
  const p = S.points.find(x => x.id === id); if (!p) return;
  setCard({ k: 'reserve', id });
  $('#cardin').innerHTML = `${cardHead(te('res.title'), esc(p.name), esc(p.region), '<img class="cpic team team-NONE" src="img/msup.png" alt="">',
    (p.note ? `<p class="cnote">${esc(p.note)}</p>` : '') + (p.color ? `<p class="cmeta"><span class="swatch" style="background:${esc(p.color)}"></span>${te('res.ringOn')}</p>` : '')
    + `<p class="cmeta">${te('res.by', { who: p.createdBy || '?', d: p.createdAt ? fday(p.createdAt) : '?' })}</p>`)}
    ${isAdmin() ? `<div class="cadmin"><button class="btn ghost" id="redit">${te('card.edit')}</button><button class="btn ghost" id="rmove">${te('card.move')}</button><button class="btn danger" id="rdel">${te('card.delete')}</button></div>` : ''}`;
  keepVisible(ll(p.x, p.y));
  $('#cclose').addEventListener('click', closeCard);
  if (!isAdmin()) return;
  $('#redit').addEventListener('click', () => editReserve(id));
  $('#rmove').addEventListener('click', () => { const mk = S.rmarkers.get(id); if (!mk) return; S.mode = 'moveReserve'; mk.dragging.enable(); hint(t('map.moveHint')); });
  $('#rdel').addEventListener('click', async () => {
    if (!await ask({ title: t('res.deleteQ', { s: p.name }), ok: t('card.delete'), danger: true })) return;
    try { await write('pointDelete', { id }); S.points = S.points.filter(x => x.id !== id); markIndex(); closeCard(); renderReserveList(); toast(t('res.deleted')); }
    catch (x) { toast(errText(x), 'err'); }
  });
}
function editReserve(id) {
  const p = S.points.find(x => x.id === id); if (!p) return;
  $('#cardin').innerHTML = `${cardHead(te('card.edit'), esc(p.name), esc(p.region), '<img class="cpic team team-NONE" src="img/msup.png" alt="">')}
    <form class="cform" id="rform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" value="${esc(p.name)}" maxlength="60" required></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(p.note)}</textarea></label>
      ${colorField(!!p.color, p.color || PRESETS[0], te('res.ring'))}
      <p class="ferr" id="ferr" role="alert"></p>${okBtn(te('card.editSave'))}</form>`;
  const f = $('#rform');
  bindColor(f);
  $('#cclose').addEventListener('click', () => openReserveCard(id));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    try { upsertPoint(await write('pointEdit', { id, name: f.name.value, note: f.note.value, color: f.used.checked ? f.color.value : '' })); toast(t('admin.saved')); updateReserves(); renderReserveList(); openReserveCard(id); }
    catch (x) { $('#ferr').textContent = errText(x); }
  });
  f.name.focus();
}
async function movedReserve(id) {
  if (S.mode !== 'moveReserve') return;
  const mk = S.rmarkers.get(id), p = xy(mk.getLatLng()), region = regionAt(p.x, p.y);
  if (!region) { toast(t('map.outside'), 'err'); cancelMode(); return; }
  mk.dragging.disable(); S.mode = null; hint();
  try { upsertPoint(await write('pointEdit', { id, x: Math.round(p.x), y: Math.round(p.y), region })); toast(t('card.moved')); updateReserves(); renderReserveList(); openReserveCard(id); }
  catch (x) { toast(errText(x), 'err'); const q = S.points.find(z => z.id === id); if (q) mk.setLatLng(ll(q.x, q.y)); }
}
function openCreateReserve(x, y, region) {
  setCard({ k: 'create' }); S.mode = 'createReserve'; hint(); $('#map').classList.remove('adding'); ghost(x, y);
  $('#cardin').innerHTML = `${cardHead(te('res.title'), te('res.new'), esc(region), '<img class="cpic team team-NONE" src="img/msup.png" alt="">')}
    <form class="cform" id="nrform" novalidate autocomplete="off">
      <label class="field"><span>${te('f.name')}</span><input name="name" maxlength="60" required placeholder="${te('res.namePh')}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500"></textarea></label>
      ${colorField(false, PRESETS[0], te('res.ring'))}
      <p class="ferr" id="ferr" role="alert"></p>${okBtn(te('res.add'))}</form>`;
  const f = $('#nrform');
  bindColor(f);
  $('#cclose').addEventListener('click', cancelMode);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.name.value.trim()) { $('#ferr').textContent = t('err.invalid_text'); return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const p = await write('pointCreate', { kind: 'reserve', name: f.name.value, note: f.note.value, color: f.used.checked ? f.color.value : '', region, x, y });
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
  $('#cardin').innerHTML = `${cardHead(esc(it ? teamName(it.team) : t('api.mark')), esc(name), esc(region), it ? `<img class="cpic team team-${esc(it.team)}" src="${W.iconFile(it.t)}" alt="">` : '',
    flags.length ? `<div class="flags">${flags.map(f => `<span class="flag">${esc(f)}</span>`).join('')}</div>` : '')}
    ${m ? `<div class="cblock lite"><p class="lbl">${te('api.mark')}</p>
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
      ${okBtn(te('link.save'))}
    </form>` : ''}
    ${isAdmin() ? `<form class="cform${lt ? ' sep' : ''}" id="aform" novalidate autocomplete="off">${lt ? `<p class="lbl">${te('api.mark')}</p>` : ''}
      ${colorField(!!(m && m.color), col, te('api.useLbl'))}
      <label class="chk"><input type="checkbox" name="reserve"${m && m.reserve ? ' checked' : ''}><span>${te('api.resLbl')}</span></label>
      <label class="field resname"${m && m.reserve ? '' : ' hidden'}><span>${te('api.listName')}</span><input name="name" maxlength="60" value="${esc(m ? m.name : '')}" placeholder="${esc(name + ', ' + region)}"></label>
      <label class="field"><span>${te('f.note')}</span><textarea name="note" maxlength="500">${esc(m ? m.note : '')}</textarea></label>
      <p class="ferr" id="ferr" role="alert"></p>
      ${okBtn(te('card.save'))}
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
    try { await write('pointDelete', { id: m.id }); S.points = S.points.filter(x => x.id !== m.id); done(t('api.removed')); }
    catch (x) { $('#ferr').textContent = errText(x); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const used = f.used.checked, reserve = f.reserve.checked;
    if (!used && !reserve) { $('#ferr').textContent = t('api.none'); return; }
    const data = { color: used ? f.color.value : '', reserve, name: reserve ? f.name.value.trim() : '', note: f.note.value };
    const b = $('button[type=submit]', f); b.disabled = true;
    try {
      const p = m ? await write('pointEdit', { id: m.id, ...data })
        : await write('pointCreate', { kind: 'api', apiKey: key, region, x: Math.round(it.x), y: Math.round(it.y), ...data });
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
      const s = await write('link', { apiKey: it.key, type, name, region: it.region, x: Math.round(it.x), y: Math.round(it.y), msup: m, conso: c });
      upsert(s); toast(t('link.done')); openCard(s.id); sync();
    } catch (x) { err.textContent = errText(x); b.disabled = false; }
  });
}

/* ---------- recherche : structures, réserves, régions et lieux du jeu ---------- */
const fold = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let PLACES = null, placesP = null;
function loadPlaces() {
  if (!placesP) placesP = W.loadPlaces(S.meta).then(l => (PLACES = l)).catch(() => { placesP = null; return []; });
  return placesP;
}
const searchHTML = () => `<div class="search" id="search"><label>${I.search}<input id="q" type="search" role="combobox" aria-expanded="false" aria-controls="sres" aria-autocomplete="list" aria-label="${te('search.label')}" placeholder="${te('search.ph')}" autocomplete="off" spellcheck="false"></label><div class="sres" id="sres" role="listbox" aria-label="${te('search.label')}" hidden></div></div>`;
function score(name, q) {
  const n = fold(name);
  if (n.startsWith(q)) return 0;
  if ([' ', "'", '-', '’'].some(c => n.includes(c + q))) return 1;
  return n.includes(q) ? 2 : -1;
}
function findAll(q) {
  const pick = (arr, max) => arr.map(x => [score(x.n, q), x]).filter(([v]) => v >= 0).sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length).slice(0, max).map(([, x]) => x);
  const er = ER.searchItems(), onEr = S.page === 'engine' || S.page === 'estats';
  return [
    ...(onEr ? [['search.e', pick(er.er, 6)], ['search.d', pick(er.dep, 3)]] : []),
    ['search.s', pick(S.structures.map(s => ({ k: 's', id: s.id, n: s.name, sub: t('type.' + s.type) + t('sep') + s.region, img: `img/types/${s.type}.png` })), 6)],
    ['search.p', pick(S.points.filter(p => p.reserve).map(p => ({ k: 'p', id: p.id, n: pointName(p), sub: p.region, img: 'img/msup.png' })), 3)],
    ['search.r', pick(S.meta.regions.map(r => ({ k: 'r', n: r.name, x: r.cx, y: r.cy, sub: t('search.region') })), 4)],
    ['search.l', pick((PLACES || []).map(p => ({ k: 'l', n: p.n, x: p.x, y: p.y, sub: t(p.M ? 'search.town' : 'search.spot') + t('sep') + p.r })), 8)],
    ...(onEr ? [] : [['search.e', pick(er.er, 3)]])
  ].filter(([, a]) => a.length);
}
let sOpts = [], sSel = -1;
function closeSearch() {
  const res = $('#sres'), inp = $('#q');
  if (res) res.hidden = true;
  if (inp) { inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
  sSel = -1;
}
function bindSearch() {
  const inp = $('#q'), res = $('#sres'); if (!inp) return;
  let timer = 0;
  const mark = () => $$('.sopt', res).forEach((b, i) => {
    b.classList.toggle('on', i === sSel); b.setAttribute('aria-selected', i === sSel);
    if (i === sSel) { b.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', b.id); }
  });
  const choose = i => { const o = sOpts[i]; if (!o) return; closeSearch(); inp.value = ''; inp.blur(); goTo(o); };
  const render = () => {
    const q = fold(inp.value.trim());
    if (q.length < 2) { closeSearch(); return; }
    const groups = findAll(q);
    sOpts = groups.flatMap(([, a]) => a); sSel = sOpts.length ? 0 : -1;
    let i = 0;
    res.innerHTML = (groups.length ? groups.map(([k, a]) => `<h4>${te(k)}</h4>${a.map(o => `<button type="button" class="sopt" role="option" id="so${i}" data-i="${i++}">${o.img ? `<img src="${esc(o.img)}" alt="">` : `<span class="si">${o.k === 'r' ? I.hexr : I.place}</span>`}<span><b>${esc(o.n)}</b><small>${esc(o.sub)}</small></span></button>`).join('')}`).join('')
      : `<p class="snone">${te('search.none')}</p>`) + (PLACES ? '' : `<p class="snone">${te('search.loading')}</p>`);
    $$('.sopt', res).forEach(b => b.addEventListener('click', () => choose(+b.dataset.i)));
    res.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark();
  };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 110); });
  inp.addEventListener('focus', () => {
    if (!PLACES) loadPlaces().then(() => { if (document.activeElement === inp && inp.value.trim().length >= 2) render(); });
    if (inp.value.trim().length >= 2) render();
  });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (res.hidden || !sOpts.length) return;
      e.preventDefault(); sSel = (sSel + (e.key === 'ArrowDown' ? 1 : -1) + sOpts.length) % sOpts.length; mark();
    } else if (e.key === 'Enter') { e.preventDefault(); if (sSel >= 0) choose(sSel); }
    else if (e.key === 'Escape') { closeSearch(); inp.blur(); }
  });
}
function goTo(o) {
  // carte Engine Room : ses Engine Rooms et dépôts, et les régions et lieux quand elle est ouverte
  if (o.k === 'e' || o.k === 'd' || ((o.k === 'r' || o.k === 'l') && (S.page === 'engine' || S.page === 'estats'))) { ER.goTo(o); return; }
  if (S.page !== 'map') { S.go = o; location.hash = '#/carte'; return; }
  if (!S.map) return;
  if (o.k === 's') focus(o.id);
  else if (o.k === 'p') { const p = S.points.find(x => x.id === o.id); if (p) focusPoint(p); }
  else { S.map.setView(ll(o.x, o.y), o.k === 'r' ? 4 : 6); if (o.k === 'l') pingAt(o); }
}
function pingAt(o) {
  const m = L.marker(ll(o.x, o.y), { icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="ping"></div>' }), interactive: false, keyboard: false })
    .bindTooltip(esc(o.n), { permanent: true, direction: 'top', offset: [0, -14], className: 'tip api' }).addTo(S.map);
  setTimeout(() => m.remove(), 7000);
}

/* ---------- statistiques ---------- */
async function pageStats() {
  $('#view').innerHTML = `<div class="wrap stats" id="stats">${S.hist ? '' : '<p class="loading">…</p>'}</div>`;
  bindTips($('#stats'));
  if (S.hist) renderStats();
  try { S.hist = (await call('history')).rows; if (S.page === 'stats') renderStats(); }
  catch (x) { toast(errText(x), 'err'); }
}
// info-bulle des graphiques : la valeur d'abord, puis ce qu'elle désigne (souris et clavier)
function bindTips(root) {
  let tip = $('#vtip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'vtip'; tip.className = 'vtip'; tip.hidden = true; document.body.appendChild(tip); }
  const place = (x, y) => { const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; };
  let by = '';
  const show = (el, x, y, how) => {
    const b = document.createElement('b'), sp = document.createElement('span');
    b.textContent = el.dataset.tv || ''; sp.textContent = el.dataset.tip || '';
    tip.replaceChildren(b, sp); tip.hidden = false; by = how; place(x, y);
  };
  root.addEventListener('pointerover', e => { const el = e.target.closest('[data-tip]'); if (el) show(el, e.clientX, e.clientY, 'p'); });
  root.addEventListener('pointermove', e => { if (!tip.hidden && by === 'p' && e.target.closest('[data-tip]')) place(e.clientX, e.clientY); });
  root.addEventListener('pointerout', e => { if (by === 'p' && e.target.closest('[data-tip]')) tip.hidden = true; });
  root.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top, 'f'); } });
  root.addEventListener('focusout', () => { if (by === 'f') tip.hidden = true; });
}
// prix du jeu : 100 MSUP = 250 bmats à l'usine (Factory), 1 bmat = 2 salvage ; un camion porte 15 caisses de 100
const SALV = 5, BMAT = 2.5, TRUCK = 1500;
function renderStats() {
  const box = $('#stats'); if (!box) return;
  const rows = S.hist || [], T = now();
  const L = S.structures.map(s => { const h = hoursLeft(s); return { s, h, st: statusOf(s), e: est(s), c: h > 0 && s.conso ? s.conso : 0 }; });
  const n = L.length, stock = L.reduce((a, x) => a + x.e, 0), burn = L.reduce((a, x) => a + x.c, 0), day = burn * 24;
  const evs = supplyEvents(rows), sup = supplied(rows), added = evs.reduce((a, e) => a + e.d, 0);
  const entries = rows.filter(r => r[4] === 'stock' || r[4] === 'conso'), people = new Set(entries.map(r => r[1])).size;
  const cnt = Object.fromEntries(STATUSES.map(k => [k, L.filter(x => x.st === k).length]));
  const autoH = burn ? stock / burn : Infinity, durI = h => h === Infinity ? '∞' : dur(h);
  const share = v => burn ? Math.round(v / burn * 100) : 0;
  const empty = `<p class="empty">${te('stats.empty')}</p>`;
  const kp = (label, val, unit, sub) => `<div class="kp"><span>${label}</span><b>${val}${unit ? `<small>${unit}</small>` : ''}</b><em>${sub}</em></div>`;

  const hero = `<section class="sthero"><div><p>${te('stats.heroKicker', { w: warLabel(), d: warDay() })}</p>
      <h2>${burn ? te('stats.heroLine', { m: nf(day), s: nf(day * SALV) }) : te('stats.heroIdle')}</h2></div>
    <div class="side"><div><b>${esc(durI(autoH))}</b><span>${te('stats.autonomy')}</span></div><div><b>${nf(added)}</b><span>${te('stats.supplied')}</span></div></div></section>`;
  const kpis = `<div class="kpis">
    ${kp(te('stats.kStock'), nf(stock), 'MSUP', te('stats.kStockSub', { n }))}
    ${kp(te('stats.kBurn'), nf1(burn), te('u.perH'), te('stats.kBurnSub', { d: nf(day) }))}
    ${kp(te('stats.kCost'), nf(day * SALV), te('u.salv'), te('stats.kCostSub', { b: nf(day * BMAT), t: nf1(day / TRUCK) }))}
    ${kp(te('stats.kSupplied'), nf(added), 'MSUP', te('stats.kSuppliedSub', { s: nf(added * SALV) }))}
    ${kp(te('stats.kUrgent'), nf(cnt.red + cnt.empty), '', te('stats.kUrgentSub', { n }))}
    ${kp(te('stats.kPeople'), nf(people), '', te('stats.kPeopleSub', { n: nf(entries.length) }))}</div>`;

  // état : une barre découpée par temps restant
  const seg = n ? `<div class="seg" role="img" aria-label="${esc(STATUSES.map(k => t('status.' + k) + ' ' + cnt[k]).join(', '))}">${STATUSES.filter(k => cnt[k]).map(k => {
      const p = cnt[k] / n * 100;
      return `<i class="s-${k}" style="flex:${cnt[k]} 1 0" tabindex="0" data-tip="${te('status.' + k)}" data-tv="${esc(cnt[k] + ' (' + Math.round(p) + ' %)')}">${p >= 12 ? Math.round(p) + ' %' : ''}</i>`;
    }).join('')}</div>
    <table class="stbl"><thead><tr><th>${te('col.state')}</th><th>${te('col.count')}</th><th>${te('col.burn')}</th><th>${te('col.share')}</th></tr></thead><tbody>
    ${STATUSES.map(k => { const v = L.filter(x => x.st === k).reduce((a, x) => a + x.c, 0); return `<tr><td><span class="lg s-${k}"><i></i>${te('status.' + k)}</span></td><td>${cnt[k]}</td><td>${nf1(v)}</td><td>${share(v)} %</td></tr>`; }).join('')}</tbody></table>` : empty;

  const cost = (label, m) => `<div class="cost"><span>${label}</span><b>${nf(m * SALV)}</b><em>${te('stats.costM', { m: nf(m), b: nf(m * BMAT) })}</em></div>`;
  const costs = `<div class="costs">${cost(te('stats.cHour'), burn)}${cost(te('stats.cDay'), day)}${cost(te('stats.cWeek'), day * 7)}${cost(te('stats.cWar'), added)}</div>`;

  // par région
  const reg = {};
  L.forEach(x => {
    const r = reg[x.s.region || '?'] = reg[x.s.region || '?'] || { n: 0, stock: 0, burn: 0, st: Object.fromEntries(STATUSES.map(k => [k, 0])) };
    r.n++; r.stock += x.e; r.burn += x.c; r.st[x.st]++;
  });
  const regs = Object.entries(reg).sort((a, b) => b[1].burn - a[1].burn || b[1].n - a[1].n);
  const regTable = regs.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>${te('col.region')}</th><th>${te('col.count')}</th><th>${te('col.state')}</th><th>${te('col.stock')}</th><th>${te('col.burn')}</th><th>${te('col.day')}</th><th>${te('col.salv')}</th><th>${te('col.auto')}</th><th>${te('col.share')}</th></tr></thead><tbody>
    ${regs.map(([name, r]) => `<tr><td>${esc(name)}</td><td>${r.n}</td>
      <td><span class="minis" role="img" aria-label="${esc(STATUSES.filter(k => r.st[k]).map(k => t('status.' + k) + ' ' + r.st[k]).join(', '))}">${STATUSES.filter(k => r.st[k]).map(k => `<i class="s-${k}" style="flex:${r.st[k]} 1 0"></i>`).join('')}</span></td>
      <td>${nf(r.stock)}</td><td>${nf1(r.burn)}</td><td>${nf(r.burn * 24)}</td><td>${nf(r.burn * 24 * SALV)}</td><td>${esc(durI(r.burn ? r.stock / r.burn : Infinity))}</td>
      <td><span class="ibar"><i><b style="width:${share(r.burn)}%"></b></i>${share(r.burn)} %</span></td></tr>`).join('')}</tbody></table></div>` : empty;

  // par type de structure
  const tiles = TYPES.map(k => {
    const xs = L.filter(x => x.s.type === k), b = xs.reduce((a, x) => a + x.c, 0), st = xs.reduce((a, x) => a + x.e, 0);
    return `<div class="tt${xs.length ? '' : ' zero'}"><header><img src="img/types/${k}.png" alt=""><div><b>${xs.length}</b><span>${te('type.' + k)}</span></div></header>
      <dl><dt>${te('stats.tBurn')}</dt><dd>${nf1(b)} MSUP/h</dd><dt>${te('stats.tDay')}</dt><dd>${nf(b * 24)} MSUP</dd><dt>${te('stats.tSalv')}</dt><dd>${nf(b * 24 * SALV)}</dd><dt>${te('stats.tStock')}</dt><dd>${nf(st)}</dd></dl>
      <div class="meter" role="img" aria-label="${te('stats.tShare', { p: share(b) })}"><b style="width:${share(b)}%"></b></div><span class="note">${te('stats.tShare', { p: share(b) })}</span></div>`;
  }).join('');

  // autonomie : barres horizontales, repères à 15, 24, 48 et 72 h ; les 14 plus urgentes, puis celles en or (6 au plus)
  const MAX = 96, byH = [...L].sort((a, b) => a.h - b.h), G = [...byH.slice(0, 14), ...byH.slice(14).filter(x => x.st === 'gold').slice(0, 6)];
  const tk = [15, 24, 48, 72].map(v => { const p = (v / MAX * 100).toFixed(2); return `linear-gradient(90deg,transparent ${p}%,var(--line) ${p}%,var(--line) calc(${p}% + 1px),transparent calc(${p}% + 1px))`; }).join(',');
  const gantt = G.length ? `<div class="gantt" style="--tk:${tk}">${G.map(x => {
      const w = x.h === Infinity ? 100 : Math.max(0, Math.min(100, x.h / MAX * 100));
      return `<div class="grow2 s-${x.st}"><span class="gl" title="${esc(x.s.name)}">${esc(x.s.name)}</span><span class="gt"><i style="width:${w.toFixed(1)}%" tabindex="0" data-tip="${esc(x.s.name + t('sep') + x.s.region)}" data-tv="${esc(x.h === Infinity ? t('stats.inf') : leftText(x.s))}"></i></span><span class="gv">${esc(x.h === Infinity ? '∞' : leftText(x.s))}</span></div>`;
    }).join('')}
    <div class="gaxis"><span></span><div>${[0, 24, 48, 72, 96].map(v => `<span style="left:${v / MAX * 100}%;${v === 0 ? 'transform:none' : v === 96 ? 'transform:translateX(-100%)' : ''}">${v ? v + ' h' : '0'}</span>`).join('')}</div><span></span></div></div>` : empty;

  // les plus gourmandes
  const H = L.filter(x => x.c > 0).sort((a, b) => b.c - a.c).slice(0, 8);
  const hungry = H.length ? `<div class="bars">${H.map(x => `<div class="bar${x.st === 'gold' ? ' s-gold' : ''}"><span class="bl">${esc(x.s.name)}<small>${esc(x.s.region)}</small></span><span class="bt"><i style="width:${(x.c / H[0].c * 100).toFixed(1)}%"></i></span><b>${nf1(x.c)}/h</b></div>`).join('')}</div>` : empty;

  // MSUP apportés par jour
  const d0 = new Date(T); d0.setHours(0, 0, 0, 0);
  const ws = S.war.start ? new Date(S.war.start) : null; if (ws) ws.setHours(0, 0, 0, 0);
  const nd = Math.max(1, Math.min(21, ws ? Math.round((d0 - ws) / 864e5) + 1 : 14));
  const dayStart = i => { const d = new Date(d0); d.setDate(d.getDate() - (nd - 1 - i)); return d.getTime(); };
  const days = Array.from({ length: nd }, (_, i) => { const a = dayStart(i), b = a + 864e5; return { a, m: Math.round(evs.filter(e => e.t >= a && e.t < b).reduce((v, e) => v + e.d, 0)), n: entries.filter(r => r[0] >= a && r[0] < b).length }; });
  const dm = Math.max(1, ...days.map(d => d.m)), imax = days.findIndex(d => d.m === dm);
  const dLong = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' }), dNum = new Intl.DateTimeFormat(locale(), { day: 'numeric' });
  const daily = evs.length || entries.length ? `<div class="colchart">${days.map((d, i) => `<div tabindex="0" data-tip="${esc(dLong.format(d.a))}" data-tv="${esc(t('stats.tipDay', { m: nf(d.m), n: d.n }))}">${(i === imax && d.m) || (i === nd - 1 && d.m) ? `<b>${nf(d.m)}</b>` : ''}<i class="${d.m ? '' : 'zero'}" style="height:${d.m ? Math.max(3, d.m / dm * 100).toFixed(1) : 1}%"></i></div>`).join('')}</div>
    <div class="colx">${days.map((d, i) => `<span>${nd > 14 && i % 2 && i !== nd - 1 ? '' : dNum.format(d.a)}</span>`).join('')}</div>` : empty;

  // quand ravitaille-t-on : jour de la semaine x heure
  const HM = Array.from({ length: 7 }, () => Array(24).fill(0));
  entries.forEach(r => { const d = new Date(r[0]); HM[(d.getDay() + 6) % 7][d.getHours()]++; });
  const hm = Math.max(1, ...HM.flat()), wdf = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
  const wd = Array.from({ length: 7 }, (_, i) => wdf.format(new Date(2024, 0, 1 + i)));
  const heat = entries.length ? `<div class="heat" role="img" aria-label="${te('stats.heat')}"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="hx">${h % 6 ? '' : h}</span>`).join('')}
    ${HM.map((row, d) => `<span>${esc(wd[d])}</span>${row.map((v, h) => `<i style="--a:${v ? (0.22 + 0.78 * v / hm).toFixed(2) : 0.06}"${v ? ` tabindex="0" data-tip="${esc(wd[d] + ' ' + h + ' h')}" data-tv="${esc(t('stats.tipHeat', { n: v }))}"` : ''}></i>`).join('')}`).join('')}</div>
    <div class="hscale"><span>${te('stats.less')}</span>${[0.06, 0.35, 0.6, 0.8, 1].map(a => `<i style="--a:${a}"></i>`).join('')}<span>${te('stats.more')}</span></div>` : empty;

  // qui ravitaille le plus
  const tot = Math.max(1, sup.reduce((a, x) => a + x[1], 0));
  const board = sup.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>${te('col.member')}</th><th>${te('col.added')}</th><th>${te('col.salvEq')}</th><th>${te('col.runs')}</th><th>${te('col.last')}</th><th>${te('col.part')}</th></tr></thead><tbody>
    ${sup.slice(0, 10).map(([who, m, k, last], i) => `<tr><td><span class="who2"><span class="rk2${i < 3 ? ' top' : ''}">${i + 1}</span>${esc(who)}</span></td><td>${nf(m)}</td><td>${nf(m * SALV)}</td><td>${k}</td><td>${esc(ago(last))}</td>
      <td><span class="ibar"><i><b style="width:${(m / tot * 100).toFixed(1)}%"></b></i>${Math.round(m / tot * 100)} %</span></td></tr>`).join('')}</tbody></table></div>` : empty;

  box.innerHTML = `${demoBar()}${hero}${kpis}
    <section class="box span5"><h3>${te('stats.state')}</h3><p class="note">${te('stats.stateNote', { n })}</p>${seg}</section>
    <section class="box span7"><h3>${te('stats.cost')}</h3><p class="note">${te('stats.costNote')}</p>${costs}</section>
    <section class="box"><h3>${te('stats.byRegion')}</h3><p class="note">${te('stats.byRegionNote')}</p>${regTable}</section>
    <section class="box"><h3>${te('stats.byType')}</h3><p class="note">${te('stats.byTypeNote')}</p><div class="ttiles">${tiles}</div></section>
    <section class="box span7"><h3>${te('stats.gantt')}</h3><p class="note">${te('stats.ganttNote')}</p>${gantt}</section>
    <section class="box span5"><h3>${te('stats.hungry')}</h3><p class="note">${te('stats.hungryNote')}</p>${hungry}</section>
    <section class="box span7"><h3>${te('stats.daily')}</h3><p class="note">${te('stats.dailyNote')}</p>${daily}</section>
    <section class="box span5"><h3>${te('stats.heat')}</h3><p class="note">${te('stats.heatNote')}</p>${heat}</section>
    <section class="box"><h3>${te('stats.top')}</h3><p class="note">${te('stats.topNote')}</p>${board}</section>`;
}
// ravitaillements : stock saisi moins le stock estimé juste avant ; la 1re saisie d'une structure compte en entier (rien avant) ;
// les saisies d'une même personne à moins de 30 min d'écart comptent pour une (faute de frappe corrigée comprise) ;
// une structure supprimée moins d'une heure après sa création est une erreur : ignorée
function supplyEvents(rows) {
  const by = {}, out = [], made = {}, gone = new Set();
  rows.forEach(r => { if (r[4] === 'create') made[r[2]] = r[0]; });
  rows.forEach(r => { if (r[4] === 'delete' && made[r[2]] !== undefined && r[0] - made[r[2]] < 36e5) gone.add(r[2]); });
  rows.filter(r => r[4] === 'stock' && !gone.has(r[2])).sort((a, b) => a[0] - b[0]).forEach(r => (by[r[2]] = by[r[2]] || []).push(r));
  Object.values(by).forEach(list => {
    for (let i = 0; i < list.length; i++) {
      const first = list[i], b = first[5] === null || first[5] === undefined ? 0 : first[5];
      let last = first;
      while (i + 1 < list.length && list[i + 1][1] === first[1] && list[i + 1][0] - last[0] < 30 * 6e4) last = list[++i];
      const d = last[6] - b;
      if (d > Math.max(5, b * 0.02)) out.push({ who: first[1], t: last[0], d });
    }
  });
  return out;
}
function supplied(rows) {
  const out = {};
  supplyEvents(rows).forEach(e => { const o = out[e.who] = out[e.who] || [e.who, 0, 0, 0]; o[1] += e.d; o[2]++; o[3] = Math.max(o[3], e.t); });
  return Object.values(out).map(o => [o[0], Math.round(o[1]), o[2], o[3]]).sort((a, b) => b[1] - a[1]);
}
/* ---------- scanner tech ---------- */
const pct3 = v => new Intl.NumberFormat(locale(), { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(v);
async function techLoad(file) {
  if (!file || (file.type && !file.type.startsWith('image/'))) { toast(t('tech.notImage'), 'err'); return; }
  let img;
  try { img = await readImage(file); }
  catch (e) { toast(e.message === 'big' ? t('tech.tooBig', { n: MAX_MP }) : t('tech.badImage'), 'err'); return; }
  techSet(img);
}
// big : capture de tout un écran, on attend que le carré soit encadré ; parent : capture entière d'où vient la découpe
function techSet(img, parent = null) {
  const res = measure(img), strip = document.createElement('canvas');
  strip.width = 1; strip.height = img.h;
  // petites captures : agrandies d'un facteur entier, pixels nets
  const k = Math.max(1, Math.min(12, Math.floor(Math.min(640 / img.w, 420 / img.h))));
  img.canvas.className = 'tcan' + (k > 1 ? ' px' : '');
  S.tech = { img, strip, k, x: res.x, big: isBig(img), mode: res.auto ? 'auto' : 'default', res, ref: res.ref, parent };
  if (S.page === 'tech') pageTech();
}
function pageTech() {
  const T = S.tech;
  $('#view').innerHTML = `<div class="wrap tech" id="tech">${demoBar()}
    <div class="tgrid${T ? ' has' : ''}">
      <section class="box tbench"><div class="thead"><div><h3>${te('tech.shot')}</h3><p class="note">${te('tech.shotNote')}</p></div>
          ${T ? `<button class="btn ghost" id="tpick" type="button" title="${te('tech.change')}" aria-label="${te('tech.change')}">${I.image}<span>${te('tech.change')}</span></button>` : ''}</div>
        <div class="tdrop${T ? ' has' : ''}" id="tdrop">${T
          ? `<div class="tstage${T.big ? ' sel' : ''}" id="tstage" tabindex="0" ${T.big ? `role="img" aria-label="${te('tech.big')}"` : `role="slider" aria-label="${te('tech.slider')}" aria-valuemin="1" aria-valuemax="${T.img.w}"`} style="--w:${T.img.w};--h:${T.img.h};--k:${T.k}"><span class="tline" id="tline"><i class="tpin" id="tpin"></i></span><i class="tsel" id="tsel" hidden></i></div>`
          : `<span class="tdi">${I.tech}</span><b>${te('tech.dropTitle')}</b><span class="kbd">${te('tech.dropSub')}</span><button class="btn brass" type="button">${I.image}<span>${te('tech.pick')}</span></button>`}</div>
        ${T ? '<div class="ttool" id="ttool"></div>' : ''}
        <input type="file" id="tfile" accept="image/*" hidden>
      </section>
      <section class="tres" id="tres" aria-live="polite"></section>
      ${T ? '<section class="box tdet" id="tdet"></section>' : ''}
    </div>
    <section class="box tlog" id="tlog"></section>
    <section class="box ttrack" id="ttrack" hidden></section>
    <section class="box thow"><h3>${te('tech.how')}</h3><ol class="tsteps">${[1, 2, 3].map(i => `<li><b>${te(`tech.s${i}t`)}</b><span>${te(`tech.s${i}`)}</span></li>`).join('')}</ol></section></div>`;
  if (T) { $('#tstage').prepend(T.img.canvas); $('#tline').prepend(T.strip); }
  bindTech(); drawTech(); bindTechLog(); drawTechLog(); bindTips($('#tech'));
  techLogLoad().catch(() => {});
  AR.load().then(() => drawTechLog(true)).catch(() => {});
}
function bindTech() {
  const T = S.tech, inp = $('#tfile');
  inp.addEventListener('change', () => { const f = inp.files[0]; inp.value = ''; if (f) techLoad(f); });
  if (!T) { $('#tdrop').addEventListener('click', () => inp.click()); return; }
  $('#tpick').addEventListener('click', () => inp.click());
  const st = $('#tstage'), w = T.img.w, h = T.img.h;
  const pos = e => { const r = st.getBoundingClientRect(); return [Math.min(w, Math.max(0, (e.clientX - r.left) / r.width * w)), Math.min(h, Math.max(0, (e.clientY - r.top) / r.height * h))]; };
  if (T.big) {
    // grande capture : on encadre le carré au clic-glisser, puis on mesure la découpe
    const box = $('#tsel');
    let o = null;
    const rect = e => { const [x, y] = pos(e); return [Math.floor(Math.min(o[0], x)), Math.floor(Math.min(o[1], y)), Math.ceil(Math.max(o[0], x)), Math.ceil(Math.max(o[1], y))]; };
    st.addEventListener('pointerdown', e => { if (e.button) return; o = pos(e); st.setPointerCapture(e.pointerId); });
    st.addEventListener('pointermove', e => {
      if (!o) return;
      const [x0, y0, x1, y1] = rect(e);
      Object.assign(box.style, { left: x0 / w * 100 + '%', top: y0 / h * 100 + '%', width: (x1 - x0) / w * 100 + '%', height: (y1 - y0) / h * 100 + '%' });
      box.hidden = false;
    });
    st.addEventListener('pointerup', e => {
      if (!o) return;
      const [x0, y0, x1, y1] = rect(e);
      o = null; box.hidden = true;
      if (x1 - x0 < 12 || y1 - y0 < 12) { toast(t('tech.small')); return; }
      techSet(crop(T.img, x0, y0, x1, y1), T);
    });
    st.addEventListener('pointercancel', () => { o = null; box.hidden = true; });
    return;
  }
  // la ligne suit le clic ou le glisser ; flèches : 1 px, Maj + flèches : 10 px
  const clamp = c => Math.min(w - 1, Math.max(0, c)) + 0.5, at = e => clamp(Math.floor(pos(e)[0]));
  let drag = false;
  st.addEventListener('pointerdown', e => { if (e.button) return; drag = true; st.setPointerCapture(e.pointerId); techMove(at(e)); });
  st.addEventListener('pointermove', e => { if (drag) techMove(at(e)); });
  ['pointerup', 'pointercancel'].forEach(k => st.addEventListener(k, () => { drag = false; }));
  st.addEventListener('keydown', e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    techMove(clamp(Math.floor(S.tech.x) + d * (e.shiftKey ? 10 : 1)));
  });
}
let techNext = null;
function techMove(x) {
  if (techNext === null) requestAnimationFrame(() => {
    const T = S.tech, nx = techNext;
    techNext = null;
    if (!T || (nx === T.x && T.mode === 'manual')) return;
    T.x = nx; T.mode = 'manual'; T.res = analyse(T.img, nx); drawTech();
  });
  techNext = x;
}
function techReset() {
  const T = S.tech; if (!T) return;
  T.x = T.img.w - EDGE; T.mode = 'default'; T.res = analyse(T.img, T.x); drawTech();
}
// ligne de scan : chaque pixel lu prend la couleur de son classement (restant clair, avancé orange, ignoré sombre)
function paintStrip(T) {
  const m = T.res.map, ctx = T.strip.getContext('2d'), im = ctx.createImageData(1, T.img.h), px = im.data;
  for (let y = 0; y < m.length; y++) {
    const a = m[y], o = y * 4;
    if (a < 0) { px[o] = 18; px[o + 1] = 17; px[o + 2] = 16; px[o + 3] = 150; }
    else { px[o] = 245 + 8 * a; px[o + 1] = 240 - 100 * a; px[o + 2] = 235 - 197 * a; px[o + 3] = 255; }
  }
  ctx.putImageData(im, 0, 0);
}
function drawTech() {
  const T = S.tech, r = T && T.res, ok = !!(r && r.total), box = $('#tres');
  if (!box) return;
  box.className = 'tres' + (ok ? '' : ' off');
  box.innerHTML = `<p class="tk"><span>${te('tech.kicker')}</span><small>${te('tech.max')}</small></p>
    <b class="tval">${ok ? `${esc(pct3(r.pct))}<small>%</small>` : '—'}</b>
    <span class="tmeter"><i style="width:${ok ? (r.done / r.total * 100).toFixed(2) : 0}%"></i></span>
    <p class="tmsg">${!T ? te('tech.wait') : ok ? te('tech.px', { d: nf1(r.done), n: nf(r.total) }) : te(r.big ? 'tech.big' : 'tech.none')}</p>
    ${ok ? `<div class="tacts"><button class="btn tsave" id="tsave" type="button">${I.save}<span>${te('tech.save')}</span></button>
      <button class="btn tcopy" id="tcopy" type="button">${I.copy}<span>${te('tech.copy')}</span></button></div>` : ''}`;
  if (ok) {
    $('#tsave').addEventListener('click', techSaveDialog);
    $('#tcopy').addEventListener('click', () => navigator.clipboard.writeText(t('tech.copyText', { p: pct3(r.pct) }))
      .then(() => toast(t('tech.copied')), () => toast(t('err.other', { e: 'clipboard' }), 'err')));
  }
  if (!T) return;
  const n = T.img.w - Math.floor(T.x), f = T.x / T.img.w, line = $('#tline'), st = $('#tstage');
  line.hidden = !!r.big;  // grande capture : pas de ligne avant le clic
  line.style.left = (f * 100).toFixed(4) + '%';
  line.classList.toggle('r', f > 0.8); line.classList.toggle('l', f < 0.2);
  $('#tpin').textContent = t('tech.pin', { n });
  st.setAttribute('aria-valuenow', Math.floor(T.x) + 1); st.setAttribute('aria-valuetext', t('tech.line', { n }));
  paintStrip(T);
  const back = T.parent ? `<button class="link" id="tback" type="button">${te('tech.back')}</button>` : '';
  // ligne qui traverse le carré sans donner le résultat de ses autres colonnes (elle passe sur l'icône ou le bord)
  const c = T.ref, off = !!(c && r.total && (r.done !== c.done || r.total !== c.total));
  $('#ttool').innerHTML = T.big ? back : `<span class="tchip">${I.tech}${te('tech.line', { n })}${T.mode === 'auto' ? `<em>${te('tech.auto')}</em>` : ''}</span>
    ${T.mode === 'default' ? '' : `<button class="link" id="treset" type="button">${te('tech.reset')}</button>`}${back}
    <span class="tlg"><span><i class="d"></i>${te('tech.lgDone')}</span><span><i class="l"></i>${te('tech.lgLeft')}</span><span><i class="s"></i>${te('tech.lgSkip')}</span></span>
    ${off ? `<p class="note auto">${te('tech.off', { p: pct3(c.pct) })} <button class="link" id="tfix" type="button">${te('tech.fix')}</button></p>`
      : `<p class="note${T.mode === 'auto' ? ' auto' : ''}">${te(T.mode === 'auto' ? 'tech.autoNote' : 'tech.lineHint')}</p>`}`;
  if ($('#treset')) $('#treset').addEventListener('click', techReset);
  if ($('#tfix')) $('#tfix').addEventListener('click', () => techMove(nearest(c, T.x)));
  if ($('#tback')) $('#tback').addEventListener('click', () => { S.tech = T.parent; pageTech(); });
  $('#tdet').innerHTML = `<h3>${te('tech.details')}</h3><p class="note">${te('tech.detailsNote')}</p><dl class="tdl">
    <dt>${te('tech.dDone')}</dt><dd>${ok ? nf1(r.done) : '—'}</dd><dt>${te('tech.dLeft')}</dt><dd>${ok ? nf1(r.total - r.done) : '—'}</dd>
    <dt>${te('tech.dProfile')}</dt><dd>${r.kind ? te('tech.k_' + r.kind) : '—'}</dd>
    <dt>${te('tech.dLine')}</dt><dd>${r.big ? '—' : te('tech.lineV', { n })}</dd>
    <dt>${te('tech.dSize')}</dt><dd>${te('tech.size', { w: nf(T.img.w), h: nf(T.img.h) })}</dd></dl>`;
}

/* ---------- scanner tech : relevés partagés (onglet Tech du Sheet) ----------
   Tout membre enregistre un résultat avec son arbre (armes ou véhicules) et son tier. En dessous : les relevés de la guerre,
   puis l'avancement par arbre (tier en cours, vitesse, fin estimée, barres par tier) et la courbe de tous les relevés. */
const { TREES, TREE_IMG, tierName } = AR;   // arbres, icônes de leurs onglets dans le jeu, « T4 · Armes »
const TIERS = 15;    // tiers proposés à l'enregistrement : T1 à T15 (le script en accepte jusqu'à 30)
const TL_SHOW = 8;   // relevés affichés avant « Voir les N relevés »
// tiers : techs de chaque tier de la guerre (arbre de la guerre, js/arbre.js) ; null : script pas à jour
// pk : le script garde le proto de chaque tier (P.KIT, 18/12/2026) ; false : script d'avant, bouton P.KIT caché
function techLogEmpty() { return { rows: null, tiers: null, pk: false, at: 0, err: '', busy: null, all: false, tree: load('krgg.techView', ''), fresh: '' }; }
const techPage = () => S.page === 'tech' || S.page === 'stock' || S.page === 'admin';
// relevés de la guerre en cours ; relus au plus une fois par minute, sauf force
function techLogLoad(force = false) {
  const L = S.techLog;
  if (L.busy) return L.busy;
  if (!force && L.rows && Date.now() - L.at < 6e4) return Promise.resolve(L.rows);
  L.busy = call('techList').then(d => {
    if (L.pend) return L.rows;   // un relevé ou un tier part ou est supprimé : la liste locale est plus récente
    L.rows = (d.rows || []).filter(x => TREES.includes(x.tree)); L.at = Date.now(); L.err = '';
    L.tiers = Array.isArray(d.tiers) ? d.tiers.filter(x => TREES.includes(x.tree)) : null; L.pk = d.pk === true;
    snap.set('tk', { rows: L.rows, tiers: L.tiers, pk: L.pk });
    return L.rows;
  }).catch(x => { L.err = errText(x); throw x; }).finally(() => { L.busy = null; techChanged(); });
  return L.busy;
}
// relevés et tiers gardés dans le navigateur : 6e case et objets à crafter de Stockpile all tout de suite à l'ouverture
function techPrime() {
  const L = S.techLog, o = snap.get('tk');
  if (L.rows || !o || !o.d || !Array.isArray(o.d.rows)) return;
  L.rows = o.d.rows; L.tiers = Array.isArray(o.d.tiers) ? o.d.tiers : null; L.pk = o.d.pk === true; L.at = 0;
}
// relevés ou tiers changés : Scanner tech, Stockpile all, page Admin
function techChanged() { drawTechLog(); stockNews(); tkDraw(); }
// Stockpile all : arbre tech chargé (catalogue des techs, relevés) puis 6e case et objets à crafter
function techWarm() { AR.load().then(() => { stockNews(); return techLogLoad(); }).catch(() => {}); }
function techNews() { const L = S.techLog; return AR.ready() && L.rows && L.tiers ? AR.news(L.rows, L.tiers, S.war.faction || 'W', now()) : null; }
let newsSig = '';
const newsKey = n => (n ? JSON.stringify([n.cur.map(x => [x.tree, x.tier, Math.floor(x.pct), x.read, x.keys, x.defined, x.eta > 0, x.proto, x.pkeys]), n.fresh.map(x => [x.tree, x.tier, x.keys])]) : '');
function stockNews() {
  if (S.page !== 'stock') return;
  const sig = newsKey(techNews());
  if (sig !== newsSig) { newsSig = sig; SK.redraw(); }
}
function techTick() {
  $$('#tech [data-ago]').forEach(el => { el.textContent = ago(+el.dataset.ago); });
  drawTechLog();
}
function bindTechLog() {
  $('#ttrack').addEventListener('click', e => { const b = e.target.closest('[data-tke]'); if (b) { const [tree, k] = b.dataset.tke.split(':'); tierEdit(tree, +k); } });
  $('#tlog').addEventListener('click', e => {
    const d = e.target.closest('[data-del]');
    if (d) { techDel(d.dataset.del); return; }
    if (!e.target.closest('#tmore')) return;
    S.techLog.all = !S.techLog.all; drawTechLog(true);
    if ($('#tmore')) $('#tmore').focus();
  });
  $('#ttrack').addEventListener('click', e => {
    const b = e.target.closest('[data-tree]'); if (!b) return;
    const k = b.dataset.tree;
    S.techLog.tree = k;
    try { localStorage.setItem('krgg.techView', JSON.stringify(k)); } catch (er) { /* rien */ }
    drawTechLog(true);
    const nb = $(`#ttrack [data-tree="${k}"]`); if (nb) nb.focus();
  });
}
// redessinés seulement si les relevés ont changé (le suivi aussi chaque minute, pour la fin estimée) ;
// une mise à jour automatique attend que le clavier ait quitté la section
function drawTechLog(force = false) {
  const a = $('#tlog'), b = $('#ttrack'); if (!a || !b) return;
  const L = S.techLog, rows = L.rows, held = el => !force && !!el.dataset.sig && el.contains(document.activeElement);
  if (!TREES.includes(L.tree)) L.tree = '';
  const sa = [lang(), rows ? rows.map(x => x.id).join() : '-', L.err, L.all, L.fresh, isAdmin()].join('|');
  if (a.dataset.sig !== sa && !held(a)) { a.dataset.sig = sa; a.innerHTML = techListHTML(); }
  const tv = (L.tiers ? L.tiers.map(x => x.tree + x.tier + ':' + x.techs.join() + ':' + AR.protoOf(x)).join('|') : '-') + (AR.ready() ? '+' : '');
  const has = !!(rows && rows.length), sb = [sa, L.tree, Math.floor(now() / 6e4), tv, S.war.faction].join('|');
  b.hidden = !has;
  if (has && b.dataset.sig !== sb && !held(b)) { b.dataset.sig = sb; b.innerHTML = techTrackHTML(); }
}
function techListHTML() {
  const L = S.techLog, rows = L.rows;
  const head = `<h3>${te('tech.log')}${rows && rows.length ? `<small>${te(rows.length > 1 ? 'tech.nLogN' : 'tech.nLog1', { n: nf(rows.length) })}</small>` : ''}</h3>
    <p class="note">${te('tech.logNote')}</p>`;
  if (!rows) return head + `<p class="empty">${L.err ? esc(L.err) : '…'}</p>`;
  if (!rows.length) return head + `<p class="empty">${te('tech.logEmpty')}</p>`;
  const list = [...rows].sort((x, y) => y.at - x.at), shown = L.all ? list : list.slice(0, TL_SHOW);
  return head + `<ol class="tlist">${shown.map(x => `<li class="tli t-${x.tree}${x.id === L.fresh ? ' fresh' : ''}">
      <span class="ttag"><img src="${TREE_IMG[x.tree]}" alt=""><b>T${esc(x.tier)}</b><span>${te('tech.tr.' + x.tree)}</span></span>
      <span class="tlv"><b>${esc(pct3(x.pct))} %</b><span class="tlm" aria-hidden="true"><i style="width:${Math.min(100, x.pct / FULL * 100).toFixed(1)}%"></i></span></span>
      <span class="tlw"><b>${esc(x.who)}</b><small data-ago="${x.at}" title="${esc(fdate(x.at))}">${esc(ago(x.at))}</small></span>
      ${x.mine || isAdmin() ? `<button class="icon-btn tdel" type="button" data-del="${esc(x.id)}" title="${te('tech.del')}" aria-label="${te('tech.del')}">${I.trash}</button>` : '<span></span>'}</li>`).join('')}</ol>
    ${list.length > TL_SHOW ? `<button class="link tmore" type="button" id="tmore" aria-expanded="${L.all}">${L.all ? te('tech.less') : te('tech.more', { n: nf(list.length) })}</button>` : ''}`;
}
// état d'un arbre (tier en cours, dernier relevé, vitesse, fin estimée, tiers) : js/arbre.js (AR.treeState)
function treeCard(st, tree) {
  const head = `<header><img src="${TREE_IMG[tree]}" alt=""><div><b>${te('tech.tr.' + tree)}</b><small>${te('tech.trS.' + tree)}</small></div>
    ${st ? `<span class="ttier" title="${te('tech.cur')}">T${st.cur}</span>` : ''}</header>`;
  if (!st) return `<article class="tcard t-${tree} off">${head}<p class="empty">${te('tech.none2')}</p></article>`;
  const L = st.last, left = (st.eta - now()) / 36e5, pm = st.pm / 36e5;
  // vitesse : mélange du tier en cours et du tier d'avant (js/arbre.js) ; au premier relevé d'un tier, celle du tier d'avant seule
  const rate = st.rate === null ? te('tech.rateNone') : st.rate > 0.01 ? te(st.src === 'prev' ? 'tech.ratePrev' : 'tech.rateV', { v: nf1(st.rate) }) : te('tech.rateZero');
  // fin estimée et sa fourchette (± h) ; date passée : « d'un moment à l'autre » tant qu'on est dans la fourchette, puis « sans doute déjà terminé » ;
  // retour à la ligne seulement au « · » (jamais au milieu de la date ni de la durée)
  const eta = L.pct >= FULL - 0.01 ? te('tech.full') : !st.eta ? '—' : left <= -pm ? te('tech.etaPast')
    : [left <= 0 ? t('tech.etaNow', { d: fdate(st.eta) }) : t('tech.etaV', { d: fdate(st.eta), h: dur(left) }), t('tech.pmV', { n: nf(Math.max(1, Math.round(pm))) })]
      .join(' · ').split(' · ').map(v => `<span class="tnw">${esc(v)}</span>`).join(' · ');
  const bars = [...st.tiers, { k: st.cur + 1, next: true }].map(x => {
    const v = x.done ? 100 : x.next ? 0 : Math.min(100, x.last.pct / FULL * 100);
    const tv = x.next ? t('tech.tNext') : x.done ? (x.last ? t('tech.tDoneLast', { p: pct3(x.last.pct) }) : t('tech.tDone')) : pct3(x.last.pct) + ' %';
    return `<div class="tb${x.done ? ' done' : x.next ? ' next' : ' cur'}" tabindex="0" data-tip="${esc(tierName(tree, x.k))}" data-tv="${esc(tv)}">
      <span class="tbv">${x.done ? I.check : x.next ? '' : esc(nf(x.last.pct)) + ' %'}</span><span class="tbt"><i style="height:${v.toFixed(1)}%"></i></span><span class="tbn">T${x.k}</span></div>`;
  }).join('');
  const aria = st.tiers.map(x => `T${x.k} ${x.done ? t('tech.tDone') : pct3(x.last.pct) + ' %'}`).join(', ');
  return `<article class="tcard t-${tree}">${head}
    <div class="tcv"><b>${esc(pct3(L.pct))}<small>%</small></b><span>${esc(L.who)} · <span data-ago="${L.at}">${esc(ago(L.at))}</span></span></div>
    <span class="tmeter2" aria-hidden="true"><i style="width:${Math.min(100, L.pct / FULL * 100).toFixed(1)}%"></i></span>
    <dl class="tcs"><dt>${te('tech.rate')}</dt><dd>${rate}</dd><dt>${te('tech.eta')}</dt><dd>${eta}</dd></dl>
    <div class="tbars" role="group" aria-label="${esc(aria)}">${bars}</div>${treeTechs(st, tree)}</article>`;
}
// ce que débloque le tier en cours, puis le dernier tier débloqué (objets à crafter, mis en avant 30 h dans Stockpile all)
function treeTechs(st, tree) {
  const L = S.techLog;
  if (!L.tiers || !AR.ready()) return '';
  const fac = S.war.faction || 'W', un = AR.unlocks(L.rows, tree), admin = isAdmin();
  const row = k => {
    const x = AR.tierOf(L.tiers, tree, k), at = un.get(k), fresh = at && now() - at < AR.FRESH_H * 36e5;
    const lab = at ? t('ar.st.done', { ago: ago(at) }) : t('ar.unlocks');
    const btn = x ? (admin ? `<button type="button" class="icon-btn tk-ed" data-tke="${tree}:${k}" title="${te('ar.edit')}" aria-label="${te('ar.edit')} · ${esc(tierName(tree, k))}">${I.pencil}</button>` : '')
      : `<button type="button" class="link tk-fill" data-tke="${tree}:${k}">${te('ar.fill')}</button>`;
    return `<div class="tk-r${at ? ' done' : ''}"><p class="tk-rl"><b>T${k}</b><span>${esc(lab)}</span>${btn}</p>
      ${x ? AR.chips(x.techs, fac, 10, AR.protoOf(x)) : `<p class="tk-none">${te('ar.notSet')}</p>`}
      ${x && fresh && AR.crafts(x.techs, fac).length ? `<p class="tk-cr">${te('ar.craftUntil', { d: fdate(at + AR.FRESH_H * 36e5) })}</p>` : ''}</div>`;
  };
  return `<div class="tk-tc">${row(st.cur)}${st.cur > 1 ? row(st.cur - 1) : ''}</div>`;
}
// courbe : un point par relevé, une ligne par arbre et par tier (couleur de l'arbre, nom du tier au bout)
function techChartHTML(rows, sel) {
  const R = rows.filter(x => !sel || x.tree === sel).sort((a, b) => a.at - b.at);
  if (!R.length) return `<p class="empty">${te('tech.none2')}</p>`;
  const T = now(), first = R[0].at, span = Math.max(36e5, T - first), from = first - span * 0.03, to = T + span * 0.02;
  const W = 1000, H = 300, X = v => (v - from) / (to - from) * 100, G = new Map();
  R.forEach(x => { const k = x.tree + x.tier; if (!G.has(k)) G.set(k, []); G.get(k).push(x); });
  const lines = [...G.values()];
  const paths = lines.map(g => `<path class="tcl t-${g[0].tree}" d="${g.map((x, i) => `${i ? 'L' : 'M'}${(X(x.at) * W / 100).toFixed(1)} ${(H - x.pct / 100 * H).toFixed(1)}`).join('')}"/>`).join('');
  const names = lines.map(g => { const x = g[g.length - 1]; return `<span class="tcn t-${x.tree}" style="left:${X(x.at).toFixed(2)}%;bottom:${x.pct.toFixed(2)}%">T${x.tier}</span>`; }).join('');
  const dots = R.map(x => `<i class="tcd t-${x.tree}" style="left:${X(x.at).toFixed(2)}%;bottom:${x.pct.toFixed(2)}%" tabindex="0"
    data-tv="${esc(pct3(x.pct) + ' %')}" data-tip="${esc(tierName(x.tree, x.tier) + ' · ' + x.who + ' · ' + fdate(x.at))}"></i>`).join('');
  return `<div class="tch" role="group" aria-label="${te('tech.chart')}">
    <div class="tch-y" aria-hidden="true">${[0, 25, 50, 75, 100].map(v => `<span style="bottom:${v}%">${v} %</span>`).join('')}</div>
    <div class="tch-p"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="tch-g" d="${[0, 25, 50, 75, 100].map(v => `M0 ${(H - v / 100 * H).toFixed(1)}H${W}`).join('')}"/>${paths}</svg>${names}${dots}</div>
    <div class="tch-t" aria-hidden="true">${SK.timeTicks(from, to).map(([x, l]) => `<span style="left:${X(x).toFixed(2)}%">${esc(l)}</span>`).join('')}</div></div>
    <div class="legend tleg">${TREES.filter(k => !sel || k === sel).map(k => `<span class="t-${k}"><i></i>${te('tech.tr.' + k)}</span>`).join('')}</div>`;
}
function techTrackHTML() {
  const L = S.techLog, rows = L.rows, sel = L.tree;
  const filt = `<div class="sk-fbar tfilt" role="group" aria-label="${te('tech.tree')}">${['', ...TREES].map(k => `<button type="button" data-tree="${k}" class="${k === sel ? 'on' : ''}" aria-pressed="${k === sel}">${k ? `<img src="${TREE_IMG[k]}" alt="">` : ''}${te(k ? 'tech.tr.' + k : 'tech.both')}</button>`).join('')}</div>`;
  const adm = L.tiers && isAdmin() ? ` <a href="#/admin/foxhole?tk=1">${te('ar.admLink')}</a>` : '';   // admins : tout l'arbre de la guerre (page Admin)
  return `<h3>${te('tech.track')}</h3><p class="note">${te('tech.trackNote')}${adm}</p>${L.tiers ? '' : `<p class="note tk-old">${te('ar.oldScript')}</p>`}
    <div class="ttrees">${TREES.map(k => treeCard(AR.treeState(rows, k), k)).join('')}</div>
    <div class="tevo"><div class="tevo-h"><div><h4>${te('tech.evo')}</h4><p class="note">${te('tech.evoNote')}</p></div>${filt}</div>${techChartHTML(rows, sel)}</div>`;
}
// enregistrer le résultat affiché : arbre et tier choisis dans une fenêtre (préremplis avec l'arbre habituel et son tier en cours)
async function techSaveDialog() {
  const r = S.tech && S.tech.res;
  if (!r || !r.total || $('.modal')) return;
  const snap = { pct: Math.round(r.pct * 1000) / 1000, done: r.done, total: r.total, kind: r.kind }, L = S.techLog;
  if (!L.rows) {
    const btn = $('#tsave'); if (btn) btn.disabled = true;
    try { await techLogLoad(true); } catch (x) { toast(errText(x), 'err'); return; } finally { if ($('#tsave')) $('#tsave').disabled = false; }
  }
  const rows = L.rows, latest = [...rows].sort((a, b) => b.at - a.at)[0];
  const curOf = k => rows.reduce((m, x) => x.tree === k ? Math.max(m, x.tier) : m, 0);
  let tree = load('krgg.techTree', '');
  if (!TREES.includes(tree)) tree = latest ? latest.tree : TREES[0];
  let tier = Math.min(TIERS, Math.max(1, curOf(tree))), touched = false;
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox sk-m tsm" role="dialog" aria-modal="true" aria-labelledby="tsmt"><div class="in">
    <div class="sk-mh"><h3 id="tsmt">${te('tech.saveT')}</h3><button type="button" class="icon-btn" data-close aria-label="${te('sk.close')}">${I.close}</button></div>
    <p class="note">${te('tech.saveNote')}</p>
    <div class="tsm-v"><b>${esc(pct3(snap.pct))}<small>%</small></b><span>${te('tech.px', { d: nf1(snap.done), n: nf(snap.total) })}</span></div>
    ${snap.kind === 'base' ? `<p class="tsm-w">${te('tech.hBase')}</p>` : ''}
    <form id="tsf"><fieldset><legend>${te('tech.tree')}</legend><div class="tsm-trees">${TREES.map(k => `<label class="tsm-tree t-${k}"><input type="radio" name="tree" value="${k}">
        <img src="${TREE_IMG[k]}" alt=""><span><b>${te('tech.tr.' + k)}</b><small>${te('tech.trS.' + k)}</small></span></label>`).join('')}</div></fieldset>
      <fieldset><legend>${te('tech.tier')}</legend><div class="tsm-tiers">${Array.from({ length: TIERS }, (_, i) => `<label><input type="radio" name="tier" value="${i + 1}"><span>T${i + 1}</span></label>`).join('')}</div>
        <p class="tsm-h" id="tsmh" aria-live="polite"></p></fieldset>
      <div class="macts"><button type="button" class="btn ghost" data-close>${te('confirm.cancel')}</button><button class="btn brass" type="submit">${I.save}<span>${te('tech.save')}</span></button></div></form></div></div>`;
  document.body.appendChild(w);
  const F = $('#tsf', w), sub = $('[type="submit"]', F);
  const close = () => { w.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-close]')) close(); });
  // repères : tier en cours de l'arbre, dernier relevé du tier choisi, tier déjà dépassé ou valeur plus basse que le dernier relevé
  const show = () => {
    F.tree.value = tree; F.tier.value = String(tier); F.className = 't-' + tree;
    const cur = curOf(tree), name = tierName(tree, tier);
    $$('.tsm-tiers label', F).forEach((l, i) => { l.classList.toggle('cur', i + 1 === cur); l.title = i + 1 === cur ? t('tech.cur') : ''; });
    const same = rows.filter(x => x.tree === tree && x.tier === tier).sort((a, b) => b.at - a.at)[0];
    const warn = cur && tier < cur ? t('tech.hPast', { t: name, c: 'T' + cur }) : same && snap.pct < same.pct - 2 ? t('tech.hLower') : '';
    $('#tsmh', w).innerHTML = esc(same ? t('tech.hLast', { t: name, p: pct3(same.pct), who: same.who, ago: ago(same.at) }) : t('tech.hFirst', { t: name }))
      + (warn ? `<b>${esc(warn)}</b>` : '');
  };
  F.addEventListener('change', e => {
    if (e.target.name === 'tree') { tree = e.target.value; if (!touched) tier = Math.min(TIERS, Math.max(1, curOf(tree))); }
    if (e.target.name === 'tier') { tier = +e.target.value; touched = true; }
    show();
  });
  F.addEventListener('submit', async e => {
    e.preventDefault();
    // relevé affiché tout de suite (identifiant provisoire), remplacé par celui du script ; retiré si le script refuse
    const tmp = { id: 'tmp' + Date.now().toString(36), at: now(), who: S.user.pseudo, tree, tier, pct: Math.round(snap.pct * 1000) / 1000, done: snap.done, total: snap.total, mine: true };
    try { localStorage.setItem('krgg.techTree', JSON.stringify(tree)); } catch (er) { /* rien */ }
    L.rows = [...(L.rows || []), tmp]; L.fresh = tmp.id; L.pend = (L.pend || 0) + 1;
    close(); toast(t('tech.saved', { t: tierName(tree, tier), p: pct3(tmp.pct) }));
    drawTechLog(true);
    tierAsk(tree, tier);   // nouveau tier encore vide : ce qu'il débloque
    try {
      const x = await call('techSave', { tree, tier, pct: snap.pct, done: snap.done, total: snap.total });
      L.rows = [...(L.rows || []).filter(o => o.id !== tmp.id && o.id !== x.id), x];
      if (L.fresh === tmp.id) L.fresh = x.id;
      setTimeout(() => { if (L.fresh === x.id) L.fresh = ''; }, 4000);
    } catch (x) { L.rows = (L.rows || []).filter(o => o.id !== tmp.id); toast(errText(x), 'err'); }
    finally { L.pend--; drawTechLog(true); }
  });
  show();
  sub.focus();
}
/* ---------- arbre de la guerre : ce que débloque chaque tier (js/arbre.js) ----------
   Un membre renseigne un tier vide (proposé après le relevé du tier en cours, ou « Renseigner » dans le suivi) ; un admin modifie tous
   les tiers (crayon du suivi, page Admin). Envoyé tout de suite, remplacé par la réponse du script (tous les tiers de la guerre). */
// après un relevé : son tier est le plus haut de l'arbre et encore vide → fenêtre des techs (« Plus tard » : plus demandé pour ce tier ici)
async function tierAsk(tree, tier) {
  const L = S.techLog;
  try { await AR.load(); } catch (e) { return; }
  if (!L.tiers || !L.rows || $('.modal')) return;
  const cur = L.rows.reduce((m, x) => (x.tree === tree ? Math.max(m, x.tier) : m), 0);
  if (tier < cur || AR.tierOf(L.tiers, tree, tier)) return;
  const k = `${S.war.n}:${tree}:${tier}`, skip = load('krgg.techSkip', []);
  if (Array.isArray(skip) && skip.includes(k)) return;
  const pk = isAdmin() && L.pk;   // P.KIT : admins, script à jour
  const res = await AR.pick({ tree, tier, fac: S.war.faction || 'W', sel: [], taken: AR.taken(L.tiers, tree, tier), admin: isAdmin(), mode: 'new', pk, proto: '' });
  if (!res) { try { localStorage.setItem('krgg.techSkip', JSON.stringify([...(Array.isArray(skip) ? skip : []), k].slice(-30))); } catch (e) { /* rien */ } return; }
  if (res.techs.length) tierSave(tree, tier, res.techs, pk ? res.proto : undefined);
}
// « Renseigner » (tier vide, tout membre) ou crayon (admin) : fenêtre des techs du tier
async function tierEdit(tree, tier) {
  const L = S.techLog;
  try { await AR.load(); } catch (e) { toast(errText(e), 'err'); return; }
  if (!L.tiers) { toast(t('ar.oldScript'), 'err'); return; }
  const x = AR.tierOf(L.tiers, tree, tier), admin = isAdmin(), pk = admin && L.pk, was = AR.protoOf(x);
  if (x && !admin) { toast(t('ar.adminOnly')); return; }
  const res = await AR.pick({ tree, tier, fac: S.war.faction || 'W', sel: x ? x.techs : [], taken: AR.taken(L.tiers, tree, tier), admin, mode: x ? 'edit' : 'fill', pk, proto: was });
  if (res === null || (!res.techs.length && !x)) return;
  const ids = res.techs;
  if (x && ids.length === x.techs.length && ids.every((id, i) => id === x.techs[i]) && (!pk || res.proto === was)) return;   // rien de changé
  tierSave(tree, tier, ids, pk ? res.proto : undefined);
}
// proto : tech P.KIT du tier ('' : aucune) ; undefined : pas envoyé (membre, script d'avant), le script garde celui du tier s'il y reste
async function tierSave(tree, tier, ids, proto) {
  const L = S.techLog, prev = L.tiers || [], admin = isAdmin();
  // affiché tout de suite : un admin retire ces techs des autres tiers (et leur proto s'il part avec) ; un membre ne prend pas celles déjà placées
  const used = new Set(prev.filter(x => !(x.tree === tree && x.tier === tier)).flatMap(x => x.techs));
  const mine = admin ? ids : ids.filter(id => !used.has(id)), old = AR.protoOf(AR.tierOf(prev, tree, tier));
  const pk = proto !== undefined ? (mine.includes(proto) ? proto : '') : (mine.includes(old) ? old : '');
  const next = prev.filter(x => !(x.tree === tree && x.tier === tier)).map(x => {
    if (!admin) return x;
    const techs = x.techs.filter(id => !ids.includes(id));
    return { ...x, techs, proto: techs.includes(x.proto) ? x.proto : '' };
  });
  if (mine.length) next.push({ tree, tier, techs: mine, proto: pk, who: S.user.pseudo, at: now(), mine: true });
  L.tiers = next.filter(x => x.techs.length); L.pend = (L.pend || 0) + 1;
  toast(ids.length ? t(ids.length > 1 ? 'ar.savedN' : 'ar.saved1', { t: tierName(tree, tier), n: ids.length }) : t('ar.cleared', { t: tierName(tree, tier) }));
  techChanged();
  try {
    const d = await call('techTier', proto === undefined ? { tree, tier, techs: ids } : { tree, tier, techs: ids, proto });
    if (Array.isArray(d.tiers)) L.tiers = d.tiers.filter(x => TREES.includes(x.tree));
    if (d.pk === true) L.pk = true;
    snap.set('tk', { rows: L.rows || [], tiers: L.tiers, pk: L.pk });
  } catch (x) {
    L.tiers = prev; toast(errText(x), 'err');
    if (x.code === 'tier_taken' || x.code === 'tech_taken') setTimeout(() => techLogLoad(true).catch(() => {}), 0);   // relu une fois l'envoi terminé
  } finally { L.pend--; techChanged(); }
}
async function techDel(id) {
  const L = S.techLog, x = L.rows && L.rows.find(o => o.id === id); if (!x) return;
  if (!await ask({ title: t('tech.delQ', { t: tierName(x.tree, x.tier), p: pct3(x.pct) }), ok: t('card.delete'), danger: true })) return;
  if (isTmp(id)) { toast(t('sync.saving')); return; }
  // retiré tout de suite, remis si le script refuse
  L.rows = L.rows.filter(o => o.id !== id); L.pend = (L.pend || 0) + 1; toast(t('tech.deleted')); drawTechLog(true);
  try { await call('techDelete', { id }); }
  catch (e) {
    if (e.code !== 'not_found' && !L.rows.some(o => o.id === id)) L.rows = [...L.rows, x].sort((a, b) => a.at - b.at);
    toast(errText(e), 'err'); if (e.code === 'not_found') techLogLoad(true).catch(() => {});
  } finally { L.pend--; drawTechLog(true); }
}

/* ---------- plans de bunker (propriétaire seulement pendant les tests) ----------
   Plans gardés dans ce navigateur (krgg.bk), partage par lien (#/bunker?p=…&n=…). Moteur : js/bunker.js. */
const BKS = 'krgg.bk';
const BU = Object.assign({ type: 0, tier: 1, arcs: true, links: false }, load('krgg.bk.ui', {}));
if (!BK.PIECES[BU.type]) BU.type = 0;
if (![1, 2, 3].includes(BU.tier)) BU.tier = 1;
const pieceName = P => t('bk.p.' + P.id);
function bkUiSave() { try { localStorage.setItem('krgg.bk.ui', JSON.stringify(BU)); } catch (e) { /* rien */ } }
function bkStore() { const v = load(BKS, null); return v && Array.isArray(v.plans) ? v : { cur: '', plans: [] }; }
function bkWrite(st) {
  try { localStorage.setItem(BKS, JSON.stringify(st)); return true; } catch (e) { toast(t('bk.storeErr'), 'err'); return false; }
}
const bkId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function bkName(st) {
  const used = new Set(st.plans.map(p => p.name));
  let n = st.plans.length + 1;
  while (used.has(t('bk.untitled', { n }))) n++;
  return t('bk.untitled', { n });
}
function bkSet(rec) {
  const pieces = BK.decode(rec.p);
  S.bk = { id: rec.id, name: rec.name, pieces, an: BK.analyse(pieces), undo: [], redo: [], sel: -1, many: [], hover: -1, ghost: null, group: 0, cam: null };
}
function bkInit() {
  if (S.bk) return;
  const st = bkStore(), rec = st.plans.find(p => p.id === st.cur) || st.plans[0];
  if (rec) { bkSet(rec); return; }
  const r = { id: bkId(), name: bkName(st), at: Date.now(), p: '' };
  st.plans.unshift(r); st.cur = r.id; bkWrite(st); bkSet(r);
}
function bkSave() {
  const B = S.bk; if (!B) return;
  const st = bkStore(), rec = { id: B.id, name: B.name, at: Date.now(), p: BK.encode(B.pieces) }, i = st.plans.findIndex(p => p.id === B.id);
  if (i >= 0) st.plans[i] = rec; else st.plans.unshift(rec);
  st.cur = B.id; bkWrite(st);
}
// ouvre un autre plan ; un plan vide qu'on quitte disparaît de la liste
function bkSwitch(rec, render = true) {
  const st = bkStore(), B = S.bk;
  if (B && !B.pieces.length && B.id !== rec.id) st.plans = st.plans.filter(p => p.id !== B.id);
  if (!st.plans.some(p => p.id === rec.id)) st.plans.unshift(rec);
  st.cur = rec.id; bkWrite(st); bkSet(rec);
  if (render && S.page === 'bunker') pageBunker();
}
function bkNew() {
  if (S.bk && !S.bk.pieces.length) { toast(t('bk.already')); return; }
  bkSwitch({ id: bkId(), name: bkName(bkStore()), at: Date.now(), p: '' });
}
function bkImport(code, name) {
  const pieces = BK.decode(code);
  if (!pieces.length) { toast(t('bk.badLink'), 'err'); return; }
  const st = bkStore(), nm = String(name || '').trim().slice(0, 40) || bkName(st);
  bkSwitch({ id: bkId(), name: nm, at: Date.now(), p: BK.encode(pieces) }, false);
  toast(t('bk.loaded', { n: nm }));
}

/* modifications : chaque état du plan est un nouveau tableau (annuler / rétablir) */
function bkCommit(pieces, sel = -1, many = []) {
  const B = S.bk;
  B.undo.push(B.pieces); if (B.undo.length > 100) B.undo.shift();
  B.redo = [];
  bkApply(pieces, sel, many);
}
function bkApply(pieces, sel, many = []) {
  const B = S.bk;
  B.pieces = pieces; B.an = BK.analyse(pieces); B.sel = sel; B.many = many; B.ghost = null;
  if (B.hover >= pieces.length) B.hover = -1;
  if (sel >= 0) B.group = B.an.grp[sel];
  if (B.group >= B.an.groups.length) B.group = Math.max(0, B.an.groups.length - 1);
  bkSave(); bkUpdate();
}
// même nombre de pièces des deux côtés (type, niveau ou rotation annulés) : plusieurs pièces sélectionnées le restent
function bkStep(from, to) { const B = S.bk; if (!from.length) return; to.push(B.pieces); const p = from.pop(); bkApply(p, -1, p.length === B.pieces.length ? B.many : []); }
function bkUndo() { bkStep(S.bk.undo, S.bk.redo); }
function bkRedo() { bkStep(S.bk.redo, S.bk.undo); }
// sélection : la pièce i, rien (-1), ou plusieurs pièces (many, sel reste à -1)
function bkPick(i, many = []) {
  const B = S.bk;
  B.sel = i; B.many = many;
  if (i >= 0) B.group = B.an.grp[i];
  if (i >= 0 || many.length) B.ghost = null;
  bkUpdate();
}
function bkPickMany(ids) { if (ids.length > 1) bkPick(-1, ids); else bkPick(ids.length ? ids[0] : -1); }
function bkPickAll() { bkPickMany(S.bk.pieces.map((_, i) => i)); }
// pièces visées par une action sur la pièce i (-1 : la sélection) ; une pièce d'une sélection de plusieurs : toutes
const bkIds = i => (i < 0 || S.bk.many.includes(i) ? S.bk.many : [i]);
// Maj + clic : ajoute la pièce i à la sélection, ou l'en retire
function bkToggle(i) {
  const B = S.bk, l = bkIds(B.sel);
  B.group = B.an.grp[i];
  bkPickMany(l.includes(i) ? l.filter(j => j !== i) : [...l, i]);
}
function bkDelete(i = S.bk.sel) { const out = new Set(bkIds(i)); bkCommit(S.bk.pieces.filter((_, j) => !out.has(j))); }
// change ces pièces une par une, en une seule étape d'annulation ; edit donne la nouvelle pièce, ou null si elle ne rentre pas
function bkEdit(ids, edit) {
  const B = S.bk, ps = B.pieces.slice(); let an = B.an, n = 0, stale = false;
  ids.forEach(i => {
    if (stale) { an = BK.analyse(ps); stale = false; }
    const p = ps[i], q = edit(ps, an, i); if (!q) return;
    stale = BK.shapeOf(p) !== 'tile' || BK.shapeOf(q) !== 'tile';   // la forme change : place libre et murs à relire
    ps[i] = q; n++;
  });
  if (n < ids.length) toast(ids.length > 1 ? t('bk.noRoomN', { n: ids.length - n }) : t('bk.noRoom'), 'err');
  if (n) bkCommit(ps, B.sel, B.many);
  return n;
}
// tourne la pièce i (par défaut la sélection) d'un quart de tour, dans le sens dir ; plusieurs pièces : chacune sur elle-même
function bkRotate(i = S.bk.sel, dir = 1) {
  const B = S.bk, ids = bkIds(i).filter(j => B.pieces[j] && BK.canRotate(B.pieces[j]));
  if (bkEdit(ids, (ps, an, j) => BK.rotate(ps, an, j, dir)) && B.last && B.sel < 0) bkHover(B.last);
}
// orientations de la pièce choisie sous le pointeur ; celle choisie à la molette reste tant qu'on vise la même case
function bkVariants(pt) {
  const B = S.bk, s = BK.spotAt(B.pieces, B.an, pt); if (!s) return null;
  const list = BK.variants(B.pieces, B.an, BU.type, BU.tier, s), key = [BU.type, s.x.toFixed(3), s.y.toFixed(3), s.d, B.pieces.length].join();
  if (key !== B.vkey) { B.vkey = key; B.vi = 0; }
  return { list, i: list.length ? B.vi % list.length : 0 };
}
function bkCycle(dir) {
  const B = S.bk; if (!B.last || !(B.nv > 1)) return;
  B.vi = ((B.vi % B.nv) + dir + B.nv) % B.nv;
  bkHover(B.last);
}
function bkTier(k) {
  const B = S.bk;
  if (B.many.length) { bkRetier(k, B.many); return; }
  if (B.sel < 0) { BU.tier = k; bkUiSave(); bkPal(); if (B.last) bkHover(B.last); return; }
  const p = B.pieces[B.sel], P = BK.PIECES[p.t];
  if (k < P.min) { toast(t('bk.tierMin', { p: pieceName(P), t: P.min }), 'err'); return; }
  if (k !== p.k) bkEdit([B.sel], () => ({ ...p, k }));
}
function bkType(ti) {
  const B = S.bk, ids = bkIds(B.sel);
  if (!ids.length) { BU.type = ti; bkUiSave(); bkPal(); bkSide(); if (B.last) bkHover(B.last); return; }
  bkEdit(ids.filter(i => B.pieces[i].t !== ti), (ps, an, i) => BK.retype(ps, an, i, ti));
}
// niveau k pour ces pièces (par défaut le bunker affiché), ou leur niveau minimum s'il est plus haut
function bkRetier(k, ids) {
  const B = S.bk, g = B.an.groups[B.group]; if (!ids && !g) return;
  const l = new Set(ids || g.ids), to = p => Math.max(k, BK.PIECES[p.t].min);
  if (ids && ids.every(i => B.pieces[i].k === to(B.pieces[i]))) return;
  bkCommit(B.pieces.map((p, i) => (l.has(i) ? { ...p, k: to(p) } : p)), B.sel, B.many);
}
function bkPlace(pt) {
  const B = S.bk;
  if (B.pieces.length >= BK.MAX) { toast(t('bk.full', { n: BK.MAX }), 'err'); return; }
  const v = bkVariants(pt); if (!v) return;
  const q = v.list[v.i];
  if (!q) { toast(t('bk.noRoom'), 'err'); return; }
  bkCommit([...B.pieces, q], -1);
  B.group = B.an.grp[B.pieces.length - 1];
  bkSide(); bkHover(pt);
}

/* plateau : dessin, caméra, souris, doigts, clavier */
let bkRaf = 0, bkRO = null;
function bkPaint() { if (!bkRaf) bkRaf = requestAnimationFrame(() => { bkRaf = 0; bkDraw(); }); }
function bkUpdate() { bkPaint(); bkTools(); bkSelBar(); bkSide(); bkPal(); bkHint(); }
const bkRange = p => { const P = BK.PIECES[p.t]; return t('bk.rangeV', { m: nf1(P.fire[1] * 5), a: Math.round(P.fire[2] * 360 / Math.PI) }); };
function bkDraw() {
  const B = S.bk, cv = $('#bkc'); if (!cv || !B || !B.cam) return;
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.round(r.width), h = Math.round(r.height);
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  BK.draw(ctx, { pieces: B.pieces, an: B.an, cam: B.cam, w, h, sel: B.sel, many: B.many, hover: B.hover, ghost: B.ghost, arcs: BU.arcs, links: BU.links, group: B.an.groups.length > 1 ? B.group : -1, label: bkRange });
}
const BK_ZMIN = 12, BK_ZMAX = 160;
function bkFit() {
  const B = S.bk, cv = $('#bkc'); if (!cv || !B) return;
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  const [x0, y0, x1, y1] = BK.bounds(B.pieces, B.an), pad = 2;
  const s = Math.max(BK_ZMIN, Math.min(phone() ? 48 : 64, r.width / (x1 - x0 + pad * 2), r.height / (y1 - y0 + pad * 2)));
  B.cam = { s, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  bkPaint();
}
function bkZoom(f, at) {
  const B = S.bk; if (!B.cam) return;
  const c = at || [B.cam.cx, B.cam.cy], s = Math.max(BK_ZMIN, Math.min(BK_ZMAX, B.cam.s * f)), k = B.cam.s / s;
  B.cam = { s, cx: c[0] - (c[0] - B.cam.cx) * k, cy: c[1] - (c[1] - B.cam.cy) * k };
  bkPaint();
}
function bkHover(pt) {
  const B = S.bk; if (!B) return;
  const i = BK.pieceAt(B.pieces, B.an, pt);
  let ghost = null, n = 0;
  if (i < 0 && B.sel < 0 && !B.many.length && B.pieces.length < BK.MAX) {
    const v = bkVariants(pt);
    if (v) { ghost = v.list[v.i] || null; n = v.list.length; }
  }
  B.hover = i; B.ghost = ghost; B.nv = n; B.last = pt;
  const cv = $('#bkc'); if (cv) cv.style.cursor = i >= 0 ? 'pointer' : ghost ? 'crosshair' : 'grab';
  bkHint(); bkPaint();
}
function bkClick(pt, shift) {
  const B = S.bk, i = BK.pieceAt(B.pieces, B.an, pt);
  if (i >= 0) { if (shift) bkToggle(i); else bkPick(i); return; }
  // clic dans le vide : désélectionne d'abord, pose ensuite ; avec Maj, un clic à côté ne perd pas la sélection
  if (B.sel >= 0 || B.many.length) { if (!shift) { bkPick(-1); bkHover(pt); } return; }
  bkPlace(pt);
}
function bkBind() {
  const cv = $('#bkc'), B = S.bk, pts = new Map();
  let down = null, moved = false, pinch = null;
  const world = (x, y) => { const r = cv.getBoundingClientRect(); return [(x - r.left - r.width / 2) / B.cam.s + B.cam.cx, (y - r.top - r.height / 2) / B.cam.s + B.cam.cy]; };
  const pinchStart = () => {
    const [a, b] = [...pts.values()], r = cv.getBoundingClientRect();
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cam: { ...B.cam }, m: [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top], w: r.width, h: r.height };
  };
  cv.addEventListener('pointerdown', e => {
    if (!B.cam) return;
    cv.focus({ preventScroll: true });
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    try { cv.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
    if (pts.size === 2) { pinchStart(); down = null; B.ghost = null; return; }
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, cx: B.cam.cx, cy: B.cam.cy }; moved = false;
  });
  cv.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], r = cv.getBoundingClientRect(), m = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
      const s = Math.max(BK_ZMIN, Math.min(BK_ZMAX, pinch.cam.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d));
      const wx = (pinch.m[0] - pinch.w / 2) / pinch.cam.s + pinch.cam.cx, wy = (pinch.m[1] - pinch.h / 2) / pinch.cam.s + pinch.cam.cy;
      B.cam = { s, cx: wx - (m[0] - r.width / 2) / s, cy: wy - (m[1] - r.height / 2) / s };
      bkPaint(); return;
    }
    if (down) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!moved && Math.hypot(dx, dy) > 6) { moved = true; cv.classList.add('pan'); B.ghost = null; B.hover = -1; }
      if (moved) { B.cam.cx = down.cx - dx / B.cam.s; B.cam.cy = down.cy - dy / B.cam.s; bkPaint(); }
      return;
    }
    if (e.pointerType === 'mouse' && B.cam) bkHover(world(e.clientX, e.clientY));
  });
  const up = e => {
    pts.delete(e.pointerId);
    if (pinch) { if (pts.size < 2) pinch = null; if (!pts.size) down = null; return; }
    if (down && !moved && e.type === 'pointerup') bkClick(world(e.clientX, e.clientY), e.shiftKey);
    down = null; cv.classList.remove('pan');
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('mousedown', e => { if (e.shiftKey) e.preventDefault(); });   // Maj + clic : pas de texte surligné dans la page
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !down) { B.hover = -1; B.ghost = null; B.nv = 0; B.last = null; bkHint(); bkPaint(); } });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!B.cam) return;
    const i = BK.pieceAt(B.pieces, B.an, world(e.clientX, e.clientY));
    if (i >= 0) bkDelete(i);
  });
  // molette : oriente la pièce à poser (case vide), Ctrl + molette tourne la pièce visée, sinon zoom
  let wt = 0;
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (!B.cam) return;
    const pt = world(e.clientX, e.clientY), dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    const pinch = e.ctrlKey && !Number.isInteger(e.deltaY), i = BK.pieceAt(B.pieces, B.an, pt);
    const act = e.ctrlKey && !pinch && i >= 0 && BK.canRotate(B.pieces[i]) ? 'rot' : !e.ctrlKey && i < 0 && B.ghost && B.nv > 1 ? 'var' : '';
    if (act) {
      const now = performance.now();
      if (!dy || now - wt < 120) return;
      wt = now;
      if (act === 'rot') bkRotate(i, dy > 0 ? 1 : -1); else bkCycle(dy > 0 ? 1 : -1);
      return;
    }
    bkZoom(Math.exp(-dy * (e.ctrlKey ? .01 : .0015)), pt);
  }, { passive: false });
  $$('[data-zoom]').forEach(b => b.addEventListener('click', () => { const z = b.dataset.zoom; if (z === 'fit') bkFit(); else bkZoom(z === 'in' ? 1.25 : .8); }));
  bkRO = new ResizeObserver(() => { if (!S.bk) return; if (!S.bk.cam) bkFit(); else bkPaint(); });
  bkRO.observe($('#bkboard'));
}
function leaveBunker() {
  if (bkRO) { bkRO.disconnect(); bkRO = null; }
  if (S.bk) { S.bk.ghost = null; S.bk.hover = -1; S.bk.last = null; }
}
function bkKey(e) {
  if (S.page !== 'bunker' || !S.bk || !$('#bk') || $('.modal') || (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'))) return;
  const B = S.bk, k = e.key, mod = e.ctrlKey || e.metaKey, on = B.sel >= 0 || B.many.length > 0;
  if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) bkRedo(); else bkUndo(); return; }
  if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); bkRedo(); return; }
  if (mod && (k === 'a' || k === 'A') && !e.shiftKey && !e.altKey) { e.preventDefault(); bkPickAll(); return; }
  if (mod || e.altKey) return;
  if (k === 'Escape' && on) bkPick(-1);
  else if ((k === 'Delete' || k === 'Backspace') && on) { e.preventDefault(); bkDelete(); }
  else if (k === 'r' || k === 'R') {
    const dir = e.shiftKey ? -1 : 1;
    if (on) bkRotate(B.sel, dir);
    else if (B.ghost && B.nv > 1) bkCycle(dir);
    else if (B.hover >= 0) bkRotate(B.hover, dir);
  }
  else if (k === '1' || k === '2' || k === '3') bkTier(+k);
  else if (k === '+' || k === '=') bkZoom(1.25);
  else if (k === '-') bkZoom(.8);
  else if (k === '0') bkFit();
}

/* page */
function pageBunker() {
  bkInit();
  if (S.query.p !== undefined) {
    const q = S.query; S.query = {};
    history.replaceState(null, '', location.pathname + location.search + '#/bunker');
    bkImport(q.p, q.n);
  }
  const B = S.bk;
  B.sel = -1; B.many = []; B.hover = -1; B.ghost = null;
  $('#view').innerHTML = `<div class="bkw">${demoBar()}<div class="bk" id="bk">
    <aside class="bk-pal" id="bkpal" aria-label="${te('bk.pieces')}"></aside>
    <section class="bk-board" id="bkboard">
      <canvas id="bkc" tabindex="0" role="application" aria-label="${te('bk.board')}" aria-describedby="bkhelp"></canvas>
      <p class="sr" id="bkhelp">${te('bk.help')}</p>
      <div class="bk-tools" id="bktools" role="toolbar" aria-label="${te('bk.board')}"></div>
      <div class="bk-zoom"><button class="mchip ic" data-zoom="in" title="${te('bk.zoomIn')}" aria-label="${te('bk.zoomIn')}">${I.plus}</button><button class="mchip ic" data-zoom="out" title="${te('bk.zoomOut')}" aria-label="${te('bk.zoomOut')}">${I.minus}</button><button class="mchip ic" data-zoom="fit" title="${te('bk.fit')} (0)" aria-label="${te('bk.fit')}">${I.fit}</button></div>
      <p class="bk-hint" id="bkhint" hidden></p>
      <div class="bk-sel" id="bksel" hidden></div>
    </section>
    <aside class="bk-side" id="bkside"></aside>
  </div></div>`;
  bkBind(); bkUpdate();
  BK.loadIcons().then(bkPaint);
}
// aide sous le plateau : orienter la pièce à poser, tourner la pièce visée, ou poser la première
function bkHint() {
  const B = S.bk, el = $('#bkhint'); if (!el || !B) return;
  const hov = window.matchMedia('(hover: hover)').matches;
  let txt = '', tip = true;
  if (hov && B.ghost && B.nv > 1) txt = t('bk.hintTurn', { i: (B.vi % B.nv) + 1, n: B.nv });
  else if (hov && B.sel < 0 && !B.many.length && B.hover >= 0 && B.pieces[B.hover] && BK.canRotate(B.pieces[B.hover])) txt = t('bk.hintRot');
  else if (!B.pieces.length) { txt = t(hov ? 'bk.hintEmpty' : 'bk.hintTouch'); tip = false; }
  if (el.textContent !== txt) el.textContent = txt;
  el.classList.toggle('tip', tip);
  el.hidden = !txt;
}
function bkTools() {
  const B = S.bk, el = $('#bktools'); if (!el) return;
  el.innerHTML = `<button class="mchip bk-name" id="bkname" title="${te('bk.rename')}">${I.pencil}<span>${esc(B.name)}</span></button>
    <button class="mchip ic" id="bkundo"${B.undo.length ? '' : ' disabled'} title="${te('bk.undo')} (Ctrl+Z)" aria-label="${te('bk.undo')}">${I.undo}</button>
    <button class="mchip ic" id="bkredo"${B.redo.length ? '' : ' disabled'} title="${te('bk.redo')} (Ctrl+Y)" aria-label="${te('bk.redo')}">${I.redo}</button>
    <button class="mchip${BU.arcs ? ' on' : ''}" id="bkarcs" aria-pressed="${BU.arcs}" title="${te('bk.arcsTip')}">${I.arcs}<span>${te('bk.arcs')}</span></button>
    <button class="mchip${BU.links ? ' on' : ''}" id="bklinks" aria-pressed="${BU.links}" title="${te('bk.linksTip')}">${I.links}<span>${te('bk.links')}</span></button>`;
  $('#bkname').addEventListener('click', bkRename);
  $('#bkundo').addEventListener('click', bkUndo);
  $('#bkredo').addEventListener('click', bkRedo);
  $('#bkarcs').addEventListener('click', () => { BU.arcs = !BU.arcs; bkUiSave(); bkTools(); bkPaint(); });
  $('#bklinks').addEventListener('click', () => { BU.links = !BU.links; bkUiSave(); bkTools(); bkPaint(); });
}
async function bkRename() {
  const B = S.bk, n = await ask({ title: t('bk.renameQ'), input: B.name, ok: t('bk.rename') });
  if (!n) return;
  B.name = n.slice(0, 40); bkSave(); bkTools();
}
const tierPills = (k, min, cls = '') => `<span class="bk-seg ${cls}" role="group" aria-label="${te('bk.tier')}">${[1, 2, 3].map(n => `<button type="button" data-k="${n}" class="${k === n ? 'on' : ''}" aria-pressed="${k === n}"${n < min ? ' disabled' : ''}>T${n}</button>`).join('')}</span>`;
// ce que montrent la liste et la barre : la sélection (t et k à -1 si ses pièces diffèrent), sinon la pièce à poser
function bkCur() {
  const B = S.bk, l = bkIds(B.sel).map(i => B.pieces[i]);
  if (!l.length) return { n: 0, t: BU.type, k: BU.tier, low: BU.tier, min: 1 };
  const same = f => (l.every(p => p[f] === l[0][f]) ? l[0][f] : -1), low = f => Math.min(...l.map(f));
  return { n: l.length, t: same('t'), k: same('k'), low: low(p => p.k), min: low(p => BK.PIECES[p.t].min) };
}
function bkPal() {
  const el = $('#bkpal'); if (!el) return;
  const c = bkCur();
  el.innerHTML = `<div class="bk-ph${c.n ? ' sel' : ''}"><p>${te(c.n > 1 ? 'bk.modeMany' : c.n ? 'bk.modeSel' : 'bk.modeNew', { n: c.n })}</p>${tierPills(c.k, c.min, 'big')}</div>
    <div class="bk-grps">${BK.GROUPS.map(g => `<div class="bk-grp"><h4>${te('bk.g.' + g)}</h4><div class="bk-items">${BK.PIECES.filter(P => P.g === g).map(P => `<button type="button" class="bk-it${P.i === c.t ? ' on' : ''}" data-t="${P.i}" aria-pressed="${P.i === c.t}" title="${esc(pieceName(P))}">
      <img class="pxi" src="${BK.iconUrl(P.id)}" alt="" width="48" height="48"><span>${esc(pieceName(P))}</span>${P.min > c.low ? `<em>T${P.min}</em>` : ''}</button>`).join('')}</div></div>`).join('')}</div>`;
  $$('[data-k]', el).forEach(b => b.addEventListener('click', () => bkTier(+b.dataset.k)));
  $$('[data-t]', el).forEach(b => b.addEventListener('click', () => bkType(+b.dataset.t)));
}
function bkSelBar() {
  const B = S.bk, el = $('#bksel'); if (!el) return;
  const c = bkCur(), P = BK.PIECES[c.t];
  if (!c.n) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false; el.classList.toggle('many', c.n > 1);
  el.innerHTML = `${c.n > 1 ? `<b>${te('bk.nN', { n: c.n })}</b>` : `<img class="pxi" src="${BK.iconUrl(P.id)}" alt="" width="48" height="48"><b>${esc(pieceName(P))}</b>`}${tierPills(c.k, c.min)}
    ${bkIds(B.sel).some(i => BK.canRotate(B.pieces[i])) ? `<button type="button" class="icon-btn" id="bkrot" title="${te('bk.rotate')} (R)" aria-label="${te('bk.rotate')}">${I.rotate}</button>` : ''}
    <button type="button" class="icon-btn danger" id="bkdel" title="${te('bk.delete')} (Suppr)" aria-label="${te('bk.delete')}">${I.trash}</button>
    <button type="button" class="icon-btn" id="bkunsel" title="${te('bk.unselect')} (Échap)" aria-label="${te('bk.unselect')}">${I.close}</button>`;
  $$('[data-k]', el).forEach(b => b.addEventListener('click', () => bkTier(+b.dataset.k)));
  if ($('#bkrot')) $('#bkrot').addEventListener('click', () => bkRotate());
  $('#bkdel').addEventListener('click', () => bkDelete());
  $('#bkunsel').addEventListener('click', () => bkPick(-1));
}
const bkBuild = (dig, bm, con) => [t('bk.digV', { v: nf(dig) }), bm ? t('bk.hammerV', { v: nf(bm) }) : '', con ? t('bk.concV', { v: nf(con) }) : ''].filter(Boolean).join(' · ');
const integCls = v => (v >= 75 ? 's-green' : v >= 50 ? 's-orange' : 's-red');
function bkSide() {
  const B = S.bk, el = $('#bkside'); if (!el) return;
  const foot = `<p class="note bk-src">${te('bk.src')}</p>`;
  if (!B.pieces.length) {
    el.innerHTML = `<section class="box thow"><h3>${te('bk.howto')}</h3><ol class="tsteps one">${[1, 2, 3].map(i => `<li><b>${te(`bk.s${i}t`)}</b><span>${te(`bk.s${i}${i > 1 && !window.matchMedia('(hover: hover)').matches ? 'm' : ''}`)}</span></li>`).join('')}</ol></section>${foot}`;
    return;
  }
  const groups = B.an.groups, g = groups[Math.min(B.group, groups.length - 1)];
  let html = '';
  if (B.sel >= 0) {
    const p = B.pieces[B.sel], P = BK.PIECES[p.t], s = BK.stOf(p);
    const rows = [['bk.hp', nf(s[1])], ['bk.factor', '× ' + new Intl.NumberFormat(locale(), { minimumFractionDigits: 2 }).format(s[0])], ['bk.repair', t('bk.bmats', { v: nf(s[2]) })],
      ['bk.build', bkBuild(s[3], s[4], s[5])], P.fire ? ['bk.range', bkRange(p)] : null, ['bk.upkeep', t('bk.upkeepV', { v: 1 })]].filter(Boolean);
    html += `<section class="box bk-card"><div class="bk-ch"><img class="pxi" src="${BK.iconUrl(P.id)}" alt="" width="48" height="48"><div><span class="ctype">${te('bk.g.' + P.g)} · T${p.k}</span><h3>${esc(pieceName(P))}</h3></div></div>
      <dl class="tdl">${rows.map(([k, v]) => `<dt>${te(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>`;
  }
  const kp = (k, v, sub, cls = '') => `<div class="kp ${cls}"><span>${te(k)}</span><b>${v}</b>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
  const pct = v => `${nf1(v)}<small>%</small>`;
  const special = Object.entries(g.count).filter(([id]) => id !== 'bunker' && id !== 'corner');
  html += `<section class="box bk-card"><div class="bk-gh"><h3>${te('bk.bunker', { n: g.n + 1 })}</h3><small>${te(g.size === 1 ? 'bk.n1' : 'bk.nN', { n: g.size })}</small></div>
    ${groups.length > 1 ? `<div class="bk-gsw" role="group" aria-label="${te('bk.bunkers')}">${groups.map(o => `<button type="button" data-g="${o.n}" class="${o.n === g.n ? 'on' : ''}" aria-pressed="${o.n === g.n}">${o.n + 1}</button>`).join('')}</div>` : ''}
    <div class="bk-kpis">${kp('bk.hp', nf(g.hp), t('bk.raw', { v: nf(g.rawHp) }))}${kp('bk.integ', pct(g.integ), g.size > 1 ? t('bk.integSub', { b: nf1(g.base), p: nf1(g.bonus) }) : t('bk.single'), integCls(g.integ))}
      ${kp('bk.breach', g.size > 1 ? pct(g.breach) : '—', g.size > 1 ? t('bk.breachAfter', { v: nf(g.hpBreach) }) : '')}${kp('bk.repair', `${nf(g.repair)}<small>bmats</small>`, t('bk.perB', { v: nf1(g.perBmat) }))}</div>
    <dl class="tdl"><dt>${te('bk.linksRow')}</dt><dd>${te('bk.linksV', { g: g.good, t: g.good + g.bad })}</dd>
      <dt>${te('bk.tiers')}</dt><dd>${g.kmin === g.kmax ? 'T' + g.kmin : `T${g.kmin} – T${g.kmax}`}</dd>
      <dt>${te('bk.build')}</dt><dd>${esc(bkBuild(g.dig, g.bmat, g.concrete))}</dd>
      <dt>${te('bk.upkeep')}</dt><dd>${te('bk.upkeepV', { v: nf(g.upkeep) })}</dd></dl>
    ${special.length ? `<h4 class="bk-h4">${te('bk.special')}</h4><div class="bk-counts">${special.map(([id, n]) => { const P = BK.byKey[id]; return `<span title="${esc(pieceName(P))}"><img class="pxi" src="${BK.iconUrl(P.id)}" alt="" width="24" height="24">${esc(pieceName(P))}<b>${n}</b></span>`; }).join('')}</div>` : ''}
    ${g.warn.length ? `<ul class="bk-warn">${g.warn.map(([w, i]) => `<li><button type="button" class="link" data-wi="${i}">${te('bk.w.' + w, { p: pieceName(BK.PIECES[B.pieces[i].t]) })}</button></li>`).join('')}</ul>` : ''}
    <div class="bk-retier"><span>${te('bk.allTier')}</span>${tierPills(0, 1)}</div></section>${foot}`;
  el.innerHTML = html;
  $$('[data-g]', el).forEach(b => b.addEventListener('click', () => { B.group = +b.dataset.g; bkPick(-1); }));
  $$('[data-wi]', el).forEach(b => b.addEventListener('click', () => bkPick(+b.dataset.wi)));
  $$('.bk-retier [data-k]', el).forEach(b => b.addEventListener('click', () => bkRetier(+b.dataset.k)));
}

/* mes plans, partage, image */
function bkPlans() {
  bkSave();
  const w = document.createElement('div');
  w.className = 'modal';
  const close = () => { w.remove(); document.removeEventListener('keydown', esc1, true); };
  const esc1 = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const render = () => {
    const B = S.bk, list = bkStore().plans;
    w.innerHTML = `<div class="plate mbox bk-mplans" role="dialog" aria-modal="true" aria-labelledby="bkmt"><div class="in">
      <h3 id="bkmt">${te('bk.plans')}</h3><p>${te('bk.local')}</p>
      <div class="bk-plist">${list.map(r => { const n = r.p ? r.p.split('_').length : 0, cur = r.id === B.id; return `<div class="bk-prow${cur ? ' cur' : ''}" data-id="${esc(r.id)}">
        <div class="bk-pn"><b>${esc(r.name)}</b><small>${te(n === 1 ? 'bk.n1' : 'bk.nN', { n })} · ${esc(ago(r.at))}</small></div>
        <div class="acts">${cur ? `<span class="tag">${te('bk.current')}</span>` : `<button type="button" class="btn brass" data-a="open">${te('bk.open')}</button>`}
          <button type="button" class="icon-btn" data-a="ren" title="${te('bk.rename')}" aria-label="${te('bk.rename')}">${I.pencil}</button>
          <button type="button" class="icon-btn" data-a="dup" title="${te('bk.dup')}" aria-label="${te('bk.dup')}">${I.copy}</button>
          <button type="button" class="icon-btn danger" data-a="del" title="${te('bk.del')}" aria-label="${te('bk.del')}">${I.trash}</button></div></div>`; }).join('')}</div>
      <div class="macts"><button type="button" class="btn ghost" data-a="new">${I.plus}<span>${te('bk.new')}</span></button><button type="button" class="btn" data-a="close">${te('bk.close')}</button></div></div></div>`;
    $$('[data-a]', w).forEach(b => b.addEventListener('click', () => act(b.dataset.a, b.closest('[data-id]') && b.closest('[data-id]').dataset.id)));
  };
  const act = async (a, id) => {
    const st = bkStore(), r = st.plans.find(p => p.id === id);
    if (a === 'close') return close();
    if (a === 'new') { close(); return bkNew(); }
    if (!r) return;
    if (a === 'open') { close(); bkSwitch(r); return; }
    if (a === 'ren') {
      const n = await ask({ title: t('bk.renameQ'), input: r.name, ok: t('bk.rename') });
      if (!n) return;
      r.name = n.slice(0, 40); bkWrite(st);
      if (r.id === S.bk.id) { S.bk.name = r.name; bkTools(); }
    } else if (a === 'dup') {
      st.plans.unshift({ ...r, id: bkId(), name: t('bk.copyOf', { n: r.name }).slice(0, 40), at: Date.now() }); bkWrite(st);
    } else if (a === 'del') {
      if (!await ask({ title: t('bk.delQ', { n: r.name }), text: t('bk.delT'), ok: t('bk.del'), danger: true })) return;
      st.plans = st.plans.filter(p => p.id !== r.id);
      if (r.id === S.bk.id) {
        const next = st.plans[0] || { id: bkId(), name: bkName(st), at: Date.now(), p: '' };
        if (!st.plans.length) st.plans.push(next);
        st.cur = next.id; bkWrite(st); bkSet(next); if (S.page === 'bunker') pageBunker();
      } else bkWrite(st);
    }
    render();
  };
  document.body.appendChild(w);
  render();
  document.addEventListener('keydown', esc1, true);
  w.addEventListener('click', e => { if (e.target === w) close(); });
  const f = $('[data-a="open"], [data-a="close"]', w); if (f) f.focus();
}
async function bkShare() {
  const B = S.bk;
  if (!B.pieces.length) { toast(t('bk.emptyPlan'), 'err'); return; }
  const url = location.href.split('#')[0] + '#/bunker?p=' + BK.encode(B.pieces) + '&n=' + encodeURIComponent(B.name);
  try { await navigator.clipboard.writeText(url); toast(t('bk.copied')); return; } catch (e) { /* copie refusée : on affiche le lien */ }
  const w = document.createElement('div');
  w.className = 'modal';
  w.innerHTML = `<div class="plate mbox" role="dialog" aria-modal="true" aria-labelledby="bkst"><div class="in"><h3 id="bkst">${te('bk.share')}</h3><p>${te('bk.copyHand')}</p>
    <textarea class="minput bk-url" readonly rows="4">${esc(url)}</textarea><div class="macts"><button type="button" class="btn brass" data-a="1">${te('bk.close')}</button></div></div></div>`;
  document.body.appendChild(w);
  const ta = $('textarea', w); ta.focus(); ta.select();
  w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-a]')) w.remove(); });
  w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); });
}
async function bkImage() {
  const B = S.bk;
  if (!B.pieces.length) { toast(t('bk.emptyPlan'), 'err'); return; }
  try { await Promise.all(['600 13px Onest', '700 26px "Bricolage Grotesque"'].map(f => document.fonts.load(f))); } catch (e) { /* polices système */ }
  const [x0, y0, x1, y1] = BK.bounds(B.pieces, B.an), pad = 1.5, ww = x1 - x0 + 2 * pad, hh = y1 - y0 + 2 * pad;
  const s = Math.max(24, Math.min(56, 1800 / Math.max(ww, hh)));
  const bw = Math.max(760, Math.ceil(ww * s)), bh = Math.ceil(hh * s), groups = B.an.groups.slice(0, 12);
  const head = 92, foot = 34 + groups.length * 26 + 40, W = bw, H = head + bh + foot, k = 2;
  const cv = document.createElement('canvas'); cv.width = W * k; cv.height = H * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = '#121110'; c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.fillStyle = '#fd8c26'; c.font = '700 13px Onest, system-ui, sans-serif'; c.fillText('KRGG HOME · ' + t('nav.bunker').toUpperCase(), 24, 34);
  c.fillStyle = '#f5f0eb'; c.font = '700 28px "Bricolage Grotesque", Onest, system-ui, sans-serif'; c.fillText(B.name, 24, 70);
  c.fillStyle = '#948b84'; c.font = '400 13px Onest, system-ui, sans-serif'; c.textAlign = 'right'; c.fillText(fday(Date.now()), W - 24, 34); c.textAlign = 'left';
  c.save(); c.translate(0, head); c.beginPath(); c.rect(0, 0, bw, bh); c.clip();
  BK.draw(c, { pieces: B.pieces, an: B.an, cam: { s, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }, w: bw, h: bh, sel: -1, hover: -1, ghost: null, arcs: BU.arcs, links: false, group: -1 });
  c.restore();
  let y = head + bh + 30;
  c.font = '500 14px Onest, system-ui, sans-serif';
  groups.forEach(g => {
    c.fillStyle = '#fd8c26'; c.fillText(t('bk.bunker', { n: g.n + 1 }), 24, y);
    c.fillStyle = '#f5f0eb';
    c.fillText(t('bk.imgLine', { n: g.size, hp: nf(g.hp), i: nf1(g.integ), b: nf1(g.breach), r: nf(g.repair), c: nf(g.concrete) }), 120, y);
    y += 26;
  });
  c.fillStyle = '#948b84'; c.font = '400 12px Onest, system-ui, sans-serif';
  let lx = 24; y += 6;
  [1, 2, 3].forEach(n => { c.fillStyle = BK.TIERC[n][0]; c.fillRect(lx, y - 10, 12, 12); c.fillStyle = '#b8afa8'; const tx = 'T' + n + ' ' + t('bk.tn' + n); c.fillText(tx, lx + 18, y); lx += 30 + c.measureText(tx).width; });
  c.fillText(t('bk.imgSrc'), lx + 10, y);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob) { toast(t('err.other', { e: 'png' }), 'err'); return; }
  const a = document.createElement('a'), safe = B.name.normalize('NFD').replace(/[^\w .-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'plan';
  a.href = URL.createObjectURL(blob); a.download = `krgg-bunker-${safe}.png`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t('bk.imgDone'));
}

/* ---------- admin de Foxhole (#/admin/foxhole) ---------- */
async function pageAdmin() {
  // onglets des pages admin, grades demandés et page d'accueil du jeu : js/guilde.js (à part de #adm, redessiné à chaque synchro)
  $('#view').innerHTML = `<div class="wrap ad" id="adg">${demoBar()}${GD.tabs('foxhole')}<div id="adask"></div><div class="admin" id="adm"></div><div id="adpage"></div></div>`;
  GD.foxAdmin($('#adg'));
  bindTips($('#adm'));   // techs de l'arbre de la guerre : nom au survol
  renderAdmin();
  // arbre de la guerre : catalogue des techs et relevés ; #/admin/foxhole?tk=1 descend jusqu'à lui (lien du Scanner tech)
  const tkGo = () => { if (S.page !== 'admin' || !S.query.tk) return; const b = $('#tkbox'); if (b) b.scrollIntoView({ block: 'start' }); };
  AR.load().then(() => techLogLoad()).then(() => { tkDraw(); requestAnimationFrame(tkGo); }).catch(() => tkDraw());
  requestAnimationFrame(tkGo);
  if (!S.war.active) W.warNumber().then(n => { S.apiWar = n; const i = $('#warform input[name=n]'); if (i && !i.dataset.touched) i.value = n; }).catch(() => {});
  // lien « Modifier la liste » des statistiques des stockpiles : #/admin/foxhole?bf=1 descend jusqu'aux objets mis en avant (encore après la liste des membres)
  const bfGo = () => { if (S.page !== 'admin' || !S.query.bf) return; const b = $('#bfbox'); if (b) b.scrollIntoView({ block: 'start' }); };
  bfLoad();
  requestAnimationFrame(bfGo);
  try { S.users = await call('users'); if (S.page === 'admin') { renderAdmin(); requestAnimationFrame(bfGo); requestAnimationFrame(tkGo); } }
  catch (x) { toast(errText(x), 'err'); }
}
// faction du régiment (Warden ou Colonial) : les todolists ne proposent que ses objets
const facSel = id => `<label class="field"><span>${te('admin.faction')}</span><select name="faction"${id ? ` id="${id}"` : ''}>${['W', 'C'].map(f => `<option value="${f}"${(S.war.faction || 'W') === f ? ' selected' : ''}>${te('fac.' + f)}</option>`).join('')}</select></label>`;
function renderAdmin() {
  const box = $('#adm'); if (!box) return;
  // refused : demande refusée ou accès retiré (Foxhole seulement) ; blocked : compte fermé sur tout le site, par un admin du site
  const users = S.users || [], order = { admin: 0, member: 1, refused: 2, blocked: 3 }, st = u => u.refused ? 'refused' : u.role;
  const pend = users.filter(u => st(u) === 'pending');
  const others = users.filter(u => st(u) !== 'pending').sort((a, b) => b.owner - a.owner || order[st(a)] - order[st(b)] || (a.pseudo || '').localeCompare(b.pseudo || ''));
  const list = [...S.structures].sort((a, b) => hoursLeft(a) - hoursLeft(b));
  box.innerHTML = `<section class="plate"><div class="in"><h3>${te('admin.war')}</h3>
      ${S.war.active ? `<p>${te('admin.warOn', { n: S.war.n, d: S.war.start ? fday(S.war.start) : '?' })}</p><div class="inline">${facSel('facsel')}<button class="btn danger" id="warend">${te('admin.warEnd')}</button></div>`
      : `<p>${te('admin.warOff')}</p><form class="inline" id="warform"><label class="field"><span>${te('admin.warNum')}</span><input name="n" inputmode="numeric" required value="${esc(S.apiWar || (S.war.n ? S.war.n + 1 : ''))}"></label>${facSel('')}<button class="btn brass">${te('admin.warStart')}</button></form>`}
    </div></section>
    <section class="plate"><div class="in"><h3>${te('admin.requests')}${pend.length ? `<span class="count">${pend.length}</span>` : ''}</h3>
      ${S.users === null ? '<p class="empty">…</p>' : pend.length ? pend.map(u => `<div class="req"><div class="rq-id">${avatarHTML(u, 'lg')}<div><b>${esc(u.pseudo || t('admin.noPseudo'))}</b>${u.username ? `<small>@${esc(u.username)}</small>` : ''}${rankHTML(u.rank)}</div></div>
        <dl class="rq-facts"><div><dt>${te('admin.onServer')}</dt><dd>${u.joined ? `${esc(since(u.joined))} <small>${esc(fday(u.joined))}</small>` : '-'}</dd></div><div><dt>${te('admin.dAccount')}</dt><dd>${u.dcreated ? `${esc(since(u.dcreated))} <small>${esc(fday(u.dcreated))}</small>` : '-'}</dd></div><div><dt>${te('admin.asked2')}</dt><dd>${esc(fdate(u.createdAt))}</dd></div></dl>
        ${u.roles && u.roles.length ? `<div class="rq-roles" aria-label="${te('admin.roles')}">${u.roles.map(r => `<span class="rchip"><i style="background:${rcol(r.c)}"></i>${esc(r.n)}</span>`).join('')}</div>` : ''}
        <div class="acts"><button class="btn brass" data-e="${esc(ukey(u))}" data-r="member">${te('admin.approve')}</button><button class="btn ghost" data-e="${esc(ukey(u))}" data-r="admin">${te('admin.approveAdmin')}</button><button class="btn danger" data-e="${esc(ukey(u))}" data-r="refused">${te('admin.refuse')}</button></div></div>`).join('') : `<p class="empty">${te('admin.noRequests')}</p>`}
    </div></section>
    <section class="plate wide"><div class="in"><h3>${te('admin.members')}</h3>
      <table class="ledger"><thead><tr><th>${te('admin.pseudo')}</th><th>${te('admin.role')}</th><th>${te('admin.seen')}</th></tr></thead><tbody>
      ${others.map(u => { const self = !!u.self, lock = self || u.owner;
        // admin d'office par un rôle Discord (admin, modo, GM, officier) : se change sur Discord ; sinon admin, membre ou accès retiré, au choix
        const role = u.auto ? `<span class="tag" title="${te('admin.adminAuto')}">${te('role.admin')}</span>`
          : `<select data-role="${esc(ukey(u))}" ${lock ? 'disabled' : ''} aria-label="${te('admin.role')}">${['admin', 'member', 'refused', ...(u.role === 'blocked' ? ['blocked'] : [])].map(r => `<option value="${r}"${st(u) === r ? ' selected' : ''}>${te('role.' + r)}</option>`).join('')}</select>`;
        return `<tr><td><div class="mrow">${avatarHTML(u)}<span><b>${esc(u.pseudo || t('admin.noPseudo'))}</b>${u.owner ? ` <span class="tag">${te('admin.owner')}</span>` : ''}${u.gm ? ` <span class="tag">${te('admin.gm')}</span>` : ''}${self ? ` <small>(${te('admin.you')})</small>` : ''}${u.discord === false ? ` <span class="tag old">${te('admin.oldGoogle')}</span>` : ''}${rankHTML(u.rank)}</span></div></td>
        <td>${role}</td><td class="mute">${u.lastSeen ? esc(ago(u.lastSeen)) : '-'}</td></tr>`; }).join('')}
      </tbody></table></div></section>
    <section class="plate wide"><div class="in"><h3>${te('admin.structures')}${list.length ? `<span class="count">${list.length}</span>` : ''}</h3>
      ${list.length ? `<table class="ledger"><thead><tr><th>${te('col.structure')}</th><th>${te('f.note')}</th><th class="r">${te('col.left')}</th><th></th></tr></thead><tbody>
      ${list.map(s => `<tr class="s-${statusOf(s)}"><td><div class="srow"><span class="tic"><img src="img/types/${esc(s.type)}.png" alt=""></span><span><span class="sname">${esc(s.name)}</span><span class="sreg">${esc(s.region)}</span></span></div></td>
        <td class="mute">${esc(s.note)}</td><td class="r left" data-left="${esc(s.id)}">${esc(leftText(s))}</td>
        <td class="r"><div class="acts" style="justify-content:flex-end"><a class="btn ghost" href="#/carte?focus=${encodeURIComponent(s.id)}">${te('admin.show')}</a><button class="btn danger" data-del="${esc(s.id)}">${te('card.delete')}</button></div></td></tr>`).join('')}
      </tbody></table>` : `<p class="empty">${te('home.none')}</p>`}</div></section>
    <section class="plate wide"><div class="in"><h3>${te('exp.title')}</h3><p>${te('exp.text')}</p>
      <div class="inline"><label class="field"><span>${te('exp.size')}</span><select id="expz"><option value="6"${S.expZ === 5 ? '' : ' selected'}>${te('exp.xl')}</option><option value="5"${S.expZ === 5 ? ' selected' : ''}>${te('exp.l')}</option></select></label>
      <button class="btn brass" id="expgo"${S.exporting ? ' disabled' : ''}>${te('exp.go')}</button><span class="mute" id="expmsg" role="status">${esc(S.expMsg || '')}</span></div></div></section>
    <section class="plate wide" id="bfbox">${bfHTML()}</section>
    <section class="plate wide" id="tkbox">${tkHTML()}</section>`;
  bindAdmin();
}
function bindAdmin() {
  const box = $('#adm');
  bfBind(); tkBind();
  $('#expgo', box).addEventListener('click', exportMap);
  $('#expz', box).addEventListener('change', e => { S.expZ = +e.target.value; });
  const wf = $('#warform', box);
  if (wf) wf.n.addEventListener('input', () => { wf.n.dataset.touched = '1'; });
  if (wf) wf.addEventListener('submit', async e => {
    e.preventDefault();
    try { S.war = await call('warStart', { n: wf.n.value, faction: wf.faction.value }); toast(t('admin.warStarted', { n: S.war.n })); warChip(); renderAdmin(); TD.load(true).then(todoNav).catch(() => {}); }
    catch (x) { toast(errText(x), 'err'); }
  });
  const fs = $('#facsel', box);
  if (fs) fs.addEventListener('change', async () => {
    try { S.war = await call('setFaction', { faction: fs.value }); toast(t('admin.factionSaved', { f: t('fac.' + S.war.faction) })); TD.load(true).then(todoNav).catch(() => {}); tkDraw(); }
    catch (x) { toast(errText(x), 'err'); fs.value = S.war.faction || 'W'; }
  });
  const we = $('#warend', box);
  if (we) we.addEventListener('click', async () => {
    const n = S.war.n;
    if (!await ask({ title: t('admin.warEndQ', { n }), text: t('admin.warEndT', { n }), ok: t('admin.warEnd'), danger: true })) return;
    try { S.war = await call('warEnd'); S.hist = null; S.points = []; S.listV = ''; markIndex(); toast(t('admin.warEnded', { n })); await sync(); renderAdmin(); }
    catch (x) { toast(errText(x), 'err'); }
  });
  $$('[data-r]', box).forEach(b => b.addEventListener('click', () => setRole(b.dataset.e, b.dataset.r)));
  $$('select[data-role]', box).forEach(s => s.addEventListener('change', () => setRole(s.dataset.role, s.value)));
  $$('[data-del]', box).forEach(b => b.addEventListener('click', async () => {
    const s = byId(b.dataset.del); if (!s) return;
    if (!await ask({ title: t('card.deleteQ', { s: s.name }), text: t('card.deleteT'), ok: t('card.delete'), danger: true })) return;
    try { await write('delete', { id: s.id }); dropStructure(s.id); toast(t('card.deleted')); renderAdmin(); }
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
/* ---------- admin : objets mis en avant (commande /stock du bot Discord et objets suivis des statistiques des stockpiles) ----------
   Liste gardée par le script (Config, clé bot_focus) : [{ c: code du jeu, n: [nom EN, FR, 中文], big: véhicule ou structure }].
   Montrés sous la bannière du message /stock avec leur nombre dans le lieu demandé, et en tuiles en haut de Stockpile all > Statistiques ;
   jamais choisie : liste par défaut du script. */
const BF_MAX = 10;
const BF_LI = () => ({ en: 0, fr: 1, zh: 2 })[lang()] ?? 0;
function bfLoad() {
  const F = S.botF = S.botF || { list: null, def: true, max: BF_MAX, err: '', dirty: false, busy: false, q: '', sug: [], act: -1 };
  Promise.all([SK.catalog().then(C => { S.cat = C; }), call('botFocus').then(d => {
    if (!F.dirty) { F.list = Array.isArray(d.list) ? d.list : []; F.def = !!d.def; }
    F.max = Number(d.max) || BF_MAX; F.err = '';
    SK.setFocus(d);
  })]).catch(x => { F.err = errText(x); }).finally(() => bfDraw());
}
// objet du catalogue pour un code : la variante en caisse s'il y en a une (icône et catégorie)
const bfItem = c => S.cat ? S.cat.list.find(o => o.code === c && o.crate) || S.cat.list.find(o => o.code === c) || null : null;
function bfHTML() {
  const F = S.botF, li = BF_LI();
  const head = `<div class="in"><h3>${te('bf.title')}<span class="tag">/stock</span>${F && F.list && F.def && !F.dirty ? `<span class="tag tag-mute">${te('bf.default')}</span>` : ''}</h3>
    <p>${te('bf.note', { n: (F && F.max) || BF_MAX })}</p>`;
  if (!F || !F.list) return head + `<p class="empty">${F && F.err ? esc(F.err) : '…'}</p></div>`;
  const full = F.list.length >= F.max;
  return head + `<div class="bf" role="list" aria-label="${te('bf.title')}">${F.list.length ? F.list.map((x, i) => {
      const o = bfItem(x.c), name = x.n[li] || x.n[0] || x.c;
      return `<div class="bf-i" role="listitem">${o ? SK.itemIcon(o) : '<span class="sk-i none"></span>'}<span class="bf-n"><b>${esc(name)}</b><small>${o ? SK.catIcon(o.cat) + esc(SK.catLabel(o.cat)) : esc(x.c)}${x.big ? ' · ' + te('bf.big') : ''}</small></span>
        <span class="bf-a"><button type="button" class="icon-btn bf-l" data-bfm="${i}" data-d="-1"${i ? '' : ' disabled'} title="${te('bf.left')}" aria-label="${te('bf.left')} : ${esc(name)}">${I.chev}</button><button type="button" class="icon-btn bf-r" data-bfm="${i}" data-d="1"${i < F.list.length - 1 ? '' : ' disabled'} title="${te('bf.right')}" aria-label="${te('bf.right')} : ${esc(name)}">${I.chev}</button><button type="button" class="icon-btn" data-bfx="${i}" title="${te('bf.del')}" aria-label="${te('bf.del')} : ${esc(name)}">${I.close}</button></span></div>`;
    }).join('') : `<p class="empty">${te('bf.none')}</p>`}</div>
    <div class="bf-bar"><div class="sk-find bf-find">${I.search}<input type="search" id="bfq" value="${esc(F.q)}" placeholder="${te(full ? 'bf.full' : 'bf.add', { n: F.max })}" aria-label="${te('bf.add', { n: F.max })}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="bfsug" autocomplete="off" spellcheck="false"${full || !S.cat ? ' disabled' : ''}>
        <div class="sk-sug" id="bfsug" role="listbox" aria-label="${te('bf.add', { n: F.max })}" hidden></div></div>
      <div class="acts"><button type="button" class="btn brass" id="bfsave"${F.dirty && !F.busy ? '' : ' disabled'}>${te('bf.save')}</button><button type="button" class="btn ghost" id="bfreset"${(F.def && !F.dirty) || F.busy ? ' disabled' : ''}>${te('bf.reset')}</button></div></div>
    ${F.err ? `<p class="bf-err" role="status">${esc(F.err)}</p>` : ''}</div>`;
}
function bfDraw(focus) {
  const box = $('#bfbox'); if (!box) return;
  box.innerHTML = bfHTML(); bfBind();
  if (focus) { const el = $(focus, box); if (el && !el.disabled) el.focus(); }
}
function bfSet(list) { const F = S.botF; F.list = list; F.dirty = true; F.err = ''; }
function bfSug() {
  const F = S.botF, f = fold(F.q).trim(), fac = S.war.faction || 'W';
  if (!f || !S.cat) { F.sug = []; F.act = -1; return; }
  const have = new Set(F.list.map(x => x.c)), seen = new Set();
  F.sug = S.cat.list.filter(o => !have.has(o.code) && (!o.fac || o.fac === fac) && !seen.has(o.code) && seen.add(o.code))
    .map(o => ({ o: bfItem(o.code) || o, s: SK.itemRank(o, f) })).filter(x => x.s >= 0)
    .sort((a, b) => a.s - b.s || SK.itemName(a.o).length - SK.itemName(b.o).length || a.o.ord - b.o.ord).slice(0, 8);
  F.act = -1;
}
function bfSugDraw() {
  const F = S.botF, box = $('#bfsug'), inp = $('#bfq'); if (!box || !inp) return;
  box.hidden = !F.sug.length; inp.setAttribute('aria-expanded', String(!!F.sug.length));
  box.innerHTML = F.sug.map((x, i) => `<div class="sk-so${i === F.act ? ' on' : ''}" role="option" id="bfso-${i}" aria-selected="${i === F.act}" data-bfo="${i}">${SK.itemIcon(x.o)}
    <span><b>${SK.itemMark(SK.itemName(x.o), F.q)}</b><small>${SK.catIcon(x.o.cat)}${esc(SK.catLabel(x.o.cat))}</small></span><em></em></div>`).join('');
  if (F.act >= 0) inp.setAttribute('aria-activedescendant', 'bfso-' + F.act); else inp.removeAttribute('aria-activedescendant');
}
function bfPick(i) {
  const F = S.botF, x = F.sug[i]; if (!x || F.list.length >= F.max) return;
  const o = x.o;
  bfSet([...F.list, { c: o.code, n: [...o.n], big: o.cat === 'Vehicles' || o.cat === 'Structures' }]);
  F.q = ''; F.sug = []; F.act = -1;
  bfDraw('#bfq');
}
async function bfSave(reset) {
  const F = S.botF; if (F.busy) return;
  F.busy = true; bfDraw();
  try {
    const d = await call('botFocusSave', reset ? { reset: true } : { list: F.list.map(x => ({ c: x.c, n: x.n, big: !!x.big })) });
    F.list = d.list; F.def = !!d.def; F.max = Number(d.max) || BF_MAX; F.dirty = false; F.err = '';
    SK.setFocus(d);   // statistiques des stockpiles : même liste
    toast(t(reset ? 'bf.resetDone' : 'bf.saved'));
  } catch (x) { F.err = errText(x); toast(F.err, 'err'); }
  F.busy = false; bfDraw();
}
function bfBind() {
  const box = $('#bfbox'), F = S.botF; if (!box || !F || !F.list) return;
  box.onclick = e => {
    const m = e.target.closest('[data-bfm]'), x = e.target.closest('[data-bfx]'), o = e.target.closest('[data-bfo]');
    if (m) { const i = +m.dataset.bfm, j = i + +m.dataset.d, l = [...F.list]; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; bfSet(l); bfDraw(`[data-bfm="${j}"][data-d="${m.dataset.d}"]`); }
    else if (x) { bfSet(F.list.filter((_, k) => k !== +x.dataset.bfx)); bfDraw('#bfq'); }
    else if (o) bfPick(+o.dataset.bfo);
    else if (e.target.closest('#bfsave')) bfSave(false);
    else if (e.target.closest('#bfreset')) bfSave(true);
  };
  const inp = $('#bfq', box); if (!inp) return;
  inp.addEventListener('input', () => { F.q = inp.value; bfSug(); bfSugDraw(); });
  inp.addEventListener('keydown', e => {
    const n = F.sug.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); F.act = e.key === 'ArrowDown' ? (F.act + 1) % n : (F.act <= 0 ? n - 1 : F.act - 1); bfSugDraw(); }
    else if (e.key === 'Enter' && n) { e.preventDefault(); bfPick(F.act >= 0 ? F.act : 0); }
    else if (e.key === 'Escape' && n) { e.preventDefault(); F.sug = []; F.act = -1; bfSugDraw(); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp && F.sug.length) { F.sug = []; bfSugDraw(); } }, 150));
}

/* ---------- admin : arbre de la guerre (ce que débloque chaque tier, js/arbre.js) ----------
   Les membres renseignent le tier en cours en enregistrant un relevé ; ici, un admin corrige ou renseigne n'importe quel tier,
   jusqu'à 3 tiers d'avance (le jeu les montre). Une tech placée ici quitte le tier où elle était. Techs de la faction du régiment. */
function tkHTML() {
  const L = S.techLog, fac = S.war.faction || 'W';
  const head = `<div class="in"><h3>${te('ar.adm', { n: S.war.n || '?' })}</h3><p>${te('ar.admT', { f: t('fac.' + fac), m: TIERS })}</p>`;
  if (!L.rows || !AR.ready()) return head + `<p class="empty">${L.err ? esc(L.err) : '…'}</p></div>`;
  if (!L.tiers) return head + `<p class="empty">${te('ar.oldScript')}</p></div>`;
  return head + `${L.pk ? '' : `<p class="note tk-old">${te('ar.pkOld')}</p>`}<div class="tk-adm">${TREES.map(tree => tkTree(tree, fac)).join('')}</div></div>`;
}
function tkTree(tree, fac) {
  const L = S.techLog, st = AR.treeState(L.rows, tree), un = AR.unlocks(L.rows, tree), cur = st ? st.cur : 0;
  const top = AR.topTier(L.rows, L.tiers, fac, tree, TIERS), left = AR.unplaced(L.tiers, fac, tree);
  const rows = Array.from({ length: top }, (_, i) => i + 1).map(k => {
    const x = AR.tierOf(L.tiers, tree, k), at = un.get(k), state = at ? 'done' : k === cur ? 'cur' : 'next';
    const sub = at ? t('ar.st.done', { ago: ago(at) }) : k === cur ? t('ar.st.cur', { p: pct3(st.last.pct) }) : t('ar.st.next');
    return `<li class="tk-ar ${state}"><span class="tk-an">T${k}</span><span class="tk-as"><b>${esc(sub)}</b>${x ? `<small>${esc(x.who)} · ${esc(ago(x.at))}</small>` : ''}</span>
      <span class="tk-ac">${x ? AR.chips(x.techs, fac, 14, AR.protoOf(x)) : `<em>${te('ar.notSet')}</em>`}</span>
      <button type="button" class="icon-btn" data-tke="${tree}:${k}" title="${te(x ? 'ar.edit' : 'ar.fill')}" aria-label="${te(x ? 'ar.edit' : 'ar.fill')} · ${esc(tierName(tree, k))}">${x ? I.pencil : I.plus}</button></li>`;
  }).join('');
  return `<article class="tk-at t-${tree}"><header><img src="${TREE_IMG[tree]}" alt=""><div><b>${te('tech.tr.' + tree)}</b><small>${te('tech.trS.' + tree)}</small></div>${cur ? `<span class="ttier" title="${te('tech.cur')}">T${cur}</span>` : ''}</header>
    <ol class="tk-al">${rows}</ol>${tkLeft(left)}</article>`;
}
// sous la liste : techs de l'arbre pas encore placées (noms au survol), d'où le tier vide de plus
function tkLeft(L) {
  if (!L.length) return `<p class="tk-lf">${te('ar.leftNone')}</p>`;
  const max = 24, names = L.slice(0, max).map(e => AR.name(e)).join(', ') + (L.length > max ? ` +${L.length - max}` : '');
  const txt = t(L.length > 1 ? 'ar.leftN' : 'ar.left1', { n: L.length });
  return `<p class="tk-lf"><span tabindex="0" data-tv="${esc(txt)}" data-tip="${esc(names)}">${esc(txt)}</span></p>`;
}
function tkDraw() {
  const box = $('#tkbox'); if (!box || S.page !== 'admin') return;
  if (box.contains(document.activeElement) && document.activeElement.matches('[data-tke]')) { const k = document.activeElement.dataset.tke; box.innerHTML = tkHTML(); const b = $(`[data-tke="${k}"]`, box); if (b) b.focus(); }
  else box.innerHTML = tkHTML();
}
function tkBind() {
  const box = $('#tkbox'); if (!box) return;
  box.onclick = e => { const b = e.target.closest('[data-tke]'); if (b) { const [tree, k] = b.dataset.tke.split(':'); tierEdit(tree, +k); } };
}

// l'API ne donne plus les adresses e-mail : chaque utilisateur est désigné par un identifiant opaque
const ukey = u => u.id || u.email;
const uref = u => (u.id ? { id: u.id } : { email: u.email });
function replaceUser(old, u) { const i = S.users.indexOf(old); if (i >= 0) S.users[i] = u; }
async function setRole(key, role) {
  const u = S.users.find(x => ukey(x) === key); if (!u) return;
  try { replaceUser(u, await call('setRole', { ...uref(u), role })); toast(t('admin.saved')); if (u.role === 'pending' && !u.refused) GD.traite('foxhole'); renderAdmin(); }
  catch (x) { toast(errText(x), 'err'); renderAdmin(); }
}

boot();
