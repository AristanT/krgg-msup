import { CONFIG } from './config.js';
import { GAMES, TYPES as GTYPES, ACCES, COULEURS, ETATS0 } from './jeux.js';

export class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
export const isMock = () => CONFIG.MOCK;
export const session = {
  get: () => localStorage.getItem('krgg.session'),
  set: s => localStorage.setItem('krgg.session', s),
  clear: () => localStorage.removeItem('krgg.session')
};

// dernières données reçues, gardées dans le navigateur : affichées tout de suite à l'ouverture, puis rafraîchies.
// Liées à la session (une autre connexion sur le même navigateur ne les voit pas).
const SNAP = 'krgg.snap.', SNAP_MAX = 1.5e6, SNAP_AGE = 7 * 864e5;
const owner = () => CONFIG.MOCK ? 'demo' : String(session.get() || '').slice(-16);
export const snap = {
  get(k) {
    try {
      const o = JSON.parse(localStorage.getItem(SNAP + k));
      return o && owner() && o.s === owner() && Date.now() - o.at < SNAP_AGE ? o : null;
    } catch (e) { return null; }
  },
  set(k, d, extra = {}) {
    if (!owner()) return;
    try { const txt = JSON.stringify({ s: owner(), at: Date.now(), d, ...extra }); if (txt.length < SNAP_MAX) localStorage.setItem(SNAP + k, txt); else localStorage.removeItem(SNAP + k); } catch (e) { /* stockage plein ou refusé */ }
  },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith(SNAP)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* rien */ } }
};

// actions de la logistique : Worker Cloudflare si CONFIG.LOGI_API est rempli, sinon script Google (mêmes réponses) ;
// carte Engine Room (er…) et médailles (med…) : seulement sur le Worker
const LOGI = /^(stock|todo|order|er[A-Z]|med[A-Z]|prom[A-Z])/;
export async function call(action, p = {}) {
  if (CONFIG.MOCK) return mock(action, p);
  const url = CONFIG.LOGI_API && LOGI.test(action) ? CONFIG.LOGI_API : CONFIG.API_URL;
  let r;
  try {
    r = await fetch(url, { method: 'POST', body: JSON.stringify({ action, session: session.get(), ...p }) });
  } catch (e) { throw new ApiError('network'); }
  if (!r.ok) throw new ApiError('network');
  let j;
  try { j = await r.json(); } catch (e) { throw new ApiError('network'); }
  if (!j.ok) throw new ApiError(j.error || 'other');
  salonPing(action);
  return j.data;
}

// saisie de stockpile, d'Engine Room ou de todolist enregistrée : le Worker remet aussitôt le salon Discord à jour (sinon : Cron, 5 min) ;
// appel à part, sans attendre, un seul pour plusieurs saisies rapprochées
const SALON_W = [['stock', /^stock(Save|Edit|Refresh|Hex|Delete)$/], ['er', /^er(Create|Edit|Level|Conso|Move|Delete)$/], ['todo', /^todo(Save|Train|Validate|Undo|Delete)$/]];
const SALON_T = {};
function salonPing(action) {
  if (!CONFIG.LOGI_API) return;
  const w = SALON_W.find(x => x[1].test(action));
  if (!w) return;
  clearTimeout(SALON_T[w[0]]);
  SALON_T[w[0]] = setTimeout(() => { call(w[0] + 'Salon').catch(() => {}); }, 1500);
}

/* ---------- Démo locale : mêmes règles que le script Google ---------- */
const KEY = 'krgg.demo.v7';
let M = null;
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
const MAKE = ['tunnel', 'bunker', 'encampment'];
const DEMO_WHO = { member: 'Vosk', new: 'Noa' }[new URLSearchParams(location.search).get('demo')] || 'Ari'; // ?demo=member : vue d'un membre ; ?demo=new : compte sans aucun rôle

export function initMock(meta) {
  try { M = JSON.parse(localStorage.getItem(KEY)); ['krgg.demo.v3', 'krgg.demo.v4', 'krgg.demo.v5', 'krgg.demo.v6'].forEach(k => localStorage.removeItem(k)); } catch (e) { M = null; }
  if (M && M.v === 6) { if (!M.war.faction) M.war.faction = 'W'; return; }
  const now = Date.now(), H = 36e5;
  const reg = n => meta.regions.find(r => r.name === n);
  const seed = [
    ['tunnel', 'Tunnel du pont nord', 'Deadlands', -380, -260, 620, 21, 3, 'Entrée côté ouest'],
    ['bunker', 'Bunker de la colline', 'Deadlands', 420, 180, 2400, 18, 1, ''],
    ['tunnel', 'Tunnel de la voie ferrée', "Callahan's Passage", -150, 340, 410, 24, 6, ''],
    ['bunker', 'Bunker de la gare', "Callahan's Passage", 260, -120, 3600, 32, 2, ''],
    ['tunnel', 'Tunnel du lac', 'Marban Hollow', 120, 90, 180, 26, 4, 'Prioritaire'],
    ['encampment', 'Campement de la forêt', 'Viper Pit', -300, 200, 950, 19, 5, ''],
    ['encampment', 'Campement du col', 'Howl County', 200, -260, 1300, 25, 9, ''],
    ['tunnel', 'Tunnel du barrage', 'Reaching Trail', 60, -340, 0, 20, 40, ''],
    ['bunker', 'Ligne de défense est', 'Weathered Expanse', -220, 120, 780, 31, 2, ''],
    ['tunnel', 'Tunnel du port', 'Stonecradle', 140, 260, 1900, 22, 7, ''],
    ['bunker', 'Bunker du carrefour', 'Mooring County', -60, -90, 520, 27, 1, ''],
    ['bunker', 'Bunker des falaises', 'Basin Sionnach', -240, 300, 2800, 20, 12, ''],
    ['encampment', 'Avant-poste du fleuve', 'Linn of Mercy', 300, -200, 330, 23, 3, ''],
    ['tunnel', 'Tunnel de la côte', 'Clanshead Valley', -100, 150, 1100, 30, 10, ''],
    // même endroit que le premier : deux tunnels fusionnés
    ['tunnel', 'Tunnel du pont nord, entrée est', 'Deadlands', -380, -260, 940, 17, 2, ''],
    // plus de 10 jours de MSUP : en or
    ['tunnel', 'Tunnel des mines', 'Westgate', -180, 60, 7800, 24, 5, '']
  ];
  const people = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley'];
  M = { v: 6, war: { n: 120, active: true, start: now - 6 * 24 * H, faction: 'W' }, structures: [], hist: [], points: [], jeux: jeuxSeed(), etats: ETATS0.map(x => ({ ...x })), ann: 'c1',
    asks: [['talia', 'minecraft', 5], ['renko', 'dune', 9], ['osric', 'foxhole', 2], ['vosk', 'elite', 30]].map(([u, g, h]) => ({ e: u + '@example.com', g, s: 'attente', at: now - h * H })),
    users: [
      { email: 'ari@example.com', pseudo: 'Ari', role: 'admin', createdAt: now - 40 * 24 * H, lastSeen: now },
      { email: 'kaelen@example.com', pseudo: 'Kaelen', role: 'admin', createdAt: now - 30 * 24 * H, lastSeen: now - 2 * H },
      { email: 'vosk@example.com', pseudo: 'Vosk', role: 'member', createdAt: now - 20 * 24 * H, lastSeen: now - 5 * H },
      { email: 'mira@example.com', pseudo: 'Mira', role: 'member', createdAt: now - 18 * 24 * H, lastSeen: now - 26 * H },
      { email: 'dunmore@example.com', pseudo: 'Dunmore', role: 'member', createdAt: now - 9 * 24 * H, lastSeen: now - 3 * 24 * H },
      { email: 'hadley@example.com', pseudo: 'Hadley', role: 'member', createdAt: now - 4 * 24 * H, lastSeen: now - 50 * H },
      { email: 'nouvelle.recrue@example.com', pseudo: 'Recrue_42', role: 'pending', createdAt: now - 3 * H, lastSeen: now - 3 * H },
      // sans Foxhole : comptes des autres jeux
      ...[['Brann', 25, 1], ['Ysolde', 22, 4], ['Talia', 8, 5], ['Renko', 6, 9], ['Lune', 12, 30], ['Petra', 15, 70], ['Osric', 1, 2], ['Noa', 0, 0]].map(([n, d, h]) => ({ email: n.toLowerCase() + '@example.com', pseudo: n, role: 'pending', createdAt: now - d * 24 * H, lastSeen: now - h * H })),
      { email: 'sable@example.com', pseudo: 'Sable', role: 'blocked', createdAt: now - 33 * 24 * H, lastSeen: now - 20 * 24 * H }
    ] };
  seed.forEach((s, i) => {
    const r = reg(s[2]);
    const st = { id: 'D' + i, type: s[0], name: s[1], note: s[8], region: s[2], x: Math.round(r.cx + s[3]), y: Math.round(r.cy + s[4]),
      msup: s[5], conso: s[6], updatedAt: now - s[7] * H, updatedBy: people[i % people.length], createdAt: now - 6 * 24 * H, createdBy: 'Ari',
      range: s[0] === 'tunnel' ? [100, 60, 85, 40, 100][i % 5] : null, apiKey: '' };
    M.structures.push(st);
  });
  let t = now - 13 * 24 * H, k = 0;
  while (t < now - H) {
    const s = M.structures[k % M.structures.length], who = people[(k * 7 + 3) % people.length];
    const added = [0, 150, 300, 450, 600, 900][(k * 5) % 6];
    M.hist.push([t, who, s.id, s.name, 'stock', 400 + (k * 37) % 900, 400 + (k * 37) % 900 + added, s.conso, added, 120]);
    t += (2 + (k * 13) % 9) * H; k++;
  }
  M.hist.sort((a, b) => a[0] - b[0]);
  [['Usine MSUP du régiment', 'Deadlands', 520, -330, 'Ouverte à tous, prendre par caisses de 100'], ['Stock MSUP du pont', "Callahan's Passage", -420, 120, '']].forEach((r, i) => {
    const g = reg(r[1]);
    M.points.push({ id: 'DP' + i, kind: 'reserve', name: r[0], note: r[4], region: r[1], x: Math.round(g.cx + r[2]), y: Math.round(g.cy + r[3]), color: '', apiKey: '', reserve: true, createdAt: now - 3 * 24 * H, createdBy: 'Ari' });
  });
  save();
}
function save() { localStorage.setItem(KEY, JSON.stringify(M)); }
// liste de la carte, comme le script : version v, et « same » si le site a déjà cette version
function listOut(now, v0) {
  const d = { structures: M.structures.map(pub), recent: M.hist.slice(-15).reverse(), points: M.points };
  const txt = JSON.stringify([d.structures, d.points, M.hist.length]);
  let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const v = h.toString(36);
  return v0 && v0 === v ? { now, war: M.war, v, api: 2, same: true } : { now, war: M.war, v, api: 2, ...d };
}
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const est = (s, now) => (!s.updatedAt || !s.conso) ? s.msup : Math.max(0, s.msup - s.conso * (now - s.updatedAt) / 36e5);
const find = id => { const s = M.structures.find(x => x.id === id); if (!s) throw new ApiError('not_found'); return s; };
const me = () => M.users.find(u => u.pseudo === DEMO_WHO) || M.users[0];
// profils Discord fictifs de la démo : photo, nom d'utilisateur, grade, rôles, arrivée sur le serveur (en jours)
const D_RANK = { gm: ['Foxhole GM ⁂', '#f1c40f'], off: ['Officer FOX ✬', '#3498db'], sgt: ['Sergent ⊟', '#2ecc71'], cpc: ['Caporal-chef ◉', '#e67e22'], cpl: ['Caporal ◎', '#e74c3c'], pv: ['1er classe ⊙', '#95a5a6'] };
// autres rôles du serveur : jeux, équipe, sections
const D_ROLE = { adm: ['Admin', '#e74c3c'], modo: ['Modo', '#e67e22'], mc: ['Minecraft', '#62c554'], mcop: ['Op Minecraft', '#2e8b57'], wow: ['World of Warcraft', '#f0463a'], wowoff: ['WoW Officier', '#ffd447'],
  elite: ['Elite Dangerous', '#3fa7ff'], dune: ['Dune Awakening', '#e3ae35'], eco: ['ECO', '#ff6fae'], arma: ['Arma III', '#9fb0c3'], sc: ['Star Citizen', '#7fd1c7'], gw: ['Guild Wars', '#d95cf0'], dofus: ['Dofus', '#41d3ea'], pz: ['Project Zomboid', '#bd6a4c'], logi: ['Logistique', '#1abc9c'], art: ['Artillerie', '#c0392b'], neuf: ['Nouveau', ''] };
const pic = (a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="25" r="11" fill="#fff" fill-opacity=".85"/><path d="M11 64c2-13 11-20 21-20s19 7 21 20z" fill="#fff" fill-opacity=".85"/></svg>`);
const DEMO_DC = {
  Ari: ['aristant_', pic('#fd8c26', '#7a2e0b'), 'gm', ['adm', 'gm'], 1400, 1900],
  Kaelen: ['kaelen.fox', pic('#3fa7ff', '#123a66'), 'off', ['off', 'logi', 'mc', 'mcop'], 1200, 2400],
  Vosk: ['vosk', '', 'sgt', ['sgt', 'art', 'mc', 'dune'], 700, 1500],
  Mira: ['mira_77', pic('#45e07f', '#0f4a2a'), 'cpc', ['cpc', 'logi', 'mc', 'pz'], 420, 900],
  Dunmore: ['dunmore', '', 'cpl', ['cpl'], 200, 3000],
  Hadley: ['hadley.h', pic('#c084fc', '#3b1260'), 'pv', ['pv'], 60, 700],
  Recrue_42: ['recrue42', pic('#f5c518', '#5c3d00'), 'pv', ['pv', 'logi', 'neuf'], 21, 800],
  Brann: ['brann', pic('#e67e22', '#4a1c07'), '', ['modo', 'mc', 'eco'], 1100, 2600], Ysolde: ['ysolde', pic('#ffd447', '#5a3a00'), '', ['wow', 'wowoff', 'mc'], 900, 2000],
  Talia: ['talia.w', '', '', ['dune', 'dofus'], 90, 1300], Renko: ['renko', pic('#7fd1c7', '#0d3b38'), '', ['mc', 'pz'], 40, 600], Lune: ['lune_7', pic('#a8b4ff', '#1d2350'), '', ['elite', 'eco', 'dofus'], 300, 1700],
  Petra: ['petra', '', '', ['wow', 'gw'], 260, 2200], Osric: ['osric', '', '', ['neuf'], 2, 400], Noa: ['noa', pic('#fd8c26', '#5c1f3a'), '', ['neuf'], 1, 950], Sable: ['sable', '', '', [], 500, 900]
};
// photo inventée d'un joueur des démos Médailles et Promotions (n : son numéro) ; un sur sept n'en a pas
const TEINTES = [['#fd8c26', '#7a2e0b'], ['#3fa7ff', '#123a66'], ['#c084fc', '#3b1260'], ['#45e07f', '#0f4a2a'], ['#f5c518', '#5c3d00'], ['#ff6fae', '#5c1f3a'], ['#7fd1c7', '#0d3b38'], ['#a8b4ff', '#1d2350']];
export const photoDemo = (nom, n) => DEMO_DC[nom] ? DEMO_DC[nom][1] : n % 7 === 5 ? '' : pic(...TEINTES[n * 5 % TEINTES.length]);
const dRoles = u => [...((DEMO_DC[u.pseudo] || [])[3] || []), ...(u.plus || [])];   // clés de ses rôles ; plus : rôles donnés pendant la démo
const dRole = k => { const r = D_RANK[k] || D_ROLE[k]; return r ? { n: r[0], c: r[1] } : null; };
function dc(u) {
  const d = DEMO_DC[u.pseudo] || ['', '', '', [], 0, 0], now = Date.now(), day = 864e5;
  const L = dRoles(u);
  return { username: d[0], avatar: d[1], rank: dRole(L.find(k => D_RANK[k])), roles: L.map(dRole).filter(Boolean), joined: d[4] ? now - d[4] * day : 0, dcreated: d[5] ? now - d[5] * day : 0 };
}
const pubMe = u => { const d = dc(u); return { pseudo: u.pseudo, role: u.role, avatar: d.avatar, rank: d.rank, createdAt: u.createdAt, lastSeen: u.lastSeen, site: isSite(u), games: games(u), jeux: jeuxPub() }; };
const admin = () => me().role === 'admin';
// comme le script : by = e-mail de qui a posé la structure, jamais renvoyé ; mine = structure gérée par ce membre
const pub = s => { const { by, ...o } = s; return { ...o, mine: !s.apiKey && by === me().email }; };
const own = s => { if (!admin() && (s.apiKey || s.by !== me().email)) throw new ApiError('forbidden'); return s; };
// botFocus : lu par tout membre (statistiques des stockpiles), comme le script ; botFocusSave : admins
const OUVERT = ['me', 'boot', 'logout'];                     // sans accès à Foxhole
const ADMIN = ['users', 'setRole', 'pointCreate', 'pointEdit', 'pointDelete', 'warStart', 'warEnd', 'setFaction', 'botFocusSave'];
// vue admin d'un utilisateur, sans e-mail (le premier compte joue le propriétaire)
const uid = u => Array.from(u.email).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0').repeat(3).slice(0, 20);
// admin : donné par les rôles Discord dans la démo comme dans le script
const aview = u => ({ id: uid(u), pseudo: u.pseudo, role: u.role, createdAt: u.createdAt, lastSeen: u.lastSeen, self: u === me(), owner: u === M.users[0], gm: (DEMO_DC[u.pseudo] || [])[2] === 'gm', discord: true, refused: !!u.refused, site: isSite(u), ...dc(u), auto: ['gm', 'off'].includes((DEMO_DC[u.pseudo] || [])[2]) });
function log(s, action, before, added) { M.hist.push([Date.now(), me().pseudo, s.id, s.name, action, before, s.msup, s.conso, added, M.war.n]); }
function num(v, min, max) { const n = Number(String(v).replace(',', '.')); if (!isFinite(n) || n < min || n > max) throw new ApiError('invalid_number'); return n; }
function str(v, min, max) { const s = String(v ?? '').trim(); if (s.length < min || s.length > max) throw new ApiError('invalid_text'); return s; }
const LINKS = ['townhall', 'relic', 'safehouse'];
function vals(p) {
  const hasM = p.msup !== undefined && p.msup !== '', hasC = p.conso !== undefined && p.conso !== '';
  if (!hasM && !hasC) throw new ApiError('no_change');
  return { hasM, hasC, m: hasM ? num(p.msup, 0, 1e6) : 0, c: hasC ? num(p.conso, 0, 1e5) : 0 };
}
function apply(s, v, now) {
  const known = s.updatedAt > 0, before = est(s, now);
  let added = null;
  if (v.hasM) { const d = v.m - before; if (known) added = d > Math.max(5, before * 0.02) ? Math.round(d) : 0; s.msup = Math.round(v.m); } else s.msup = Math.round(before);
  if (v.hasC) s.conso = Math.round(v.c * 10) / 10;
  s.updatedAt = now; s.updatedBy = me().pseudo;
  log(s, v.hasM ? 'stock' : 'conso', known ? Math.round(before) : null, added);
  return s;
}

/* ---------- Démo : jeux de la guilde (mêmes règles que le script : accès par rôle Discord, demandes, admin du site et admin d'un jeu) ---------- */
const D_CHAN = { c1: ['annonces', 'Général', 1], c2: ['talk', 'Général', 0], fox: ['foxhole-annonces', 'Foxhole', 1], mc: ['minecraft-annonces', 'Minecraft', 1], wow: ['wow-annonces', 'World of Warcraft', 1], elite: ['elite', 'Elite Dangerous', 0], dune: ['dune', 'Dune: Awakening', 0], eco: ['eco', 'ECO', 0] };
function jeuxSeed() {
  const J = (e, r, a, t = '', l = [], n = '', k = 'guilde') => ({ k, e, d: null, r, a, p: [], t, l, n });
  return {
    foxhole: J('on', [], []),
    minecraft: J('on', ['mc'], ['mcop'], 'Monde en survie, ouvert toute l’année. Demande l’adresse du serveur dans le salon **#minecraft**.\nPour commencer : installe-toi à plus de 500 blocs du point de départ, puis protège ton terrain.', [['Règles du serveur', 'https://krgg.wiki/'], ['Wiki de la guilde', 'https://krgg.wiki/']], 'mc', 'serveur'),
    wow: J('on', ['wow'], ['wowoff'], 'Raids le mercredi et le dimanche à 20 h 45. Donjons presque tous les soirs.', [['Inscription aux raids', 'https://krgg.wiki/']], 'wow'),
    elite: J('on', ['elite'], []), dune: J('on', ['dune'], []), eco: J('on', ['eco'], [], '', [], '', 'serveur'), arma: J('soon', ['arma'], []), sc: J('soon', ['sc'], []),
    gw: J('soon', ['gw'], []), dofus: J('soon', ['dofus'], []), pz: J('soon', ['pz'], [], '', [], '', 'serveur')
  };
}
const D_ANN = {
  c1: [['wow', 'Brann', 0.6, 'Les raids reprennent mercredi', 'Rendez-vous à 20 h 45 sur le vocal. Pensez à vous inscrire avant mardi soir et à préparer vos consommables.'], ['minecraft', 'Kaelen', 2, 'Forever World : nouvelle saison', 'La carte est agrandie et les terrains de l’an dernier sont gardés. Le serveur redémarre samedi à 10 h.'], ['guilde', 'Ari', 5, 'KRGG HOME ouvre à toute la guilde', 'Évènements, mot du jour et une page par jeu : connectez-vous avec Discord.']],
  mc: [['minecraft', 'Kaelen', 2, 'Forever World : nouvelle saison', 'La carte est agrandie et les terrains de l’an dernier sont gardés. Le serveur redémarre samedi à 10 h.'], ['minecraft', 'Kaelen', 11, 'Concours de constructions', 'Thème : le port. Inscriptions jusqu’à dimanche.']],
  wow: [['wow', 'Ysolde', 0.6, 'Les raids reprennent mercredi', 'Rendez-vous à 20 h 45 sur le vocal. Pensez à vous inscrire avant mardi soir et à préparer vos consommables.']]
};
const annPub = c => (c ? { l: (D_ANN[c] || []).map(([g, by, d, t, x]) => ({ at: Date.now() - d * 864e5, by, t, x, g, url: 'https://discord.com/channels/815567975603109909/1' })), url: 'https://discord.com/channels/815567975603109909/1', err: '' } : null);
const chans = g => Object.keys(D_CHAN).filter(k => g || k === 'c1' || k === 'c2').map(k => ({ id: k, n: D_CHAN[k][0], c: D_CHAN[k][1], a: D_CHAN[k][2] }));
const fox = u => u.role === 'member' || u.role === 'admin';
const isSite = u => u.role !== 'blocked' && dRoles(u).some(r => r === 'adm' || r === 'modo');
function games(u) {
  const R = dRoles(u), a = L => R.some(r => L.includes(r)), out = {};
  GAMES.forEach(g => {
    const c = M.jeux[g], d = M.asks.find(x => x.e === u.email && x.g === g), e = etatDe(c.e), sans = d && d.s === 'attente' ? 'asked' : e.a !== 'on' ? 'soon' : d ? 'refused' : 'no';
    out[g] = g === 'foxhole' ? (fox(u) ? u.role : u.refused ? 'refused' : R.some(r => D_RANK[r]) ? 'wait' : sans)
      : isSite(u) || a(c.a) || c.p.includes(u.email) ? 'admin' : !entre(e) ? 'soon' : a(c.r) ? 'member' : sans;
  });
  return out;
}
const etatDe = id => M.etats.find(x => x.id === id) || ETATS0.find(x => x.id === id) || ETATS0[1];
const entre = x => ['on', 'pause'].includes(x.a);            // état qui laisse entrer ceux qui ont le rôle
const jeuxPub = () => Object.fromEntries(GAMES.map(g => { const c = M.jeux[g], { id, ...x } = etatDe(c.e); return [g, { k: c.k, d: c.d, e: id, ...x, o: M.etats.findIndex(y => y.id === id) }]; }));
const aJeu = (u, g) => ['member', 'admin'].includes(games(u)[g]);
const mesJeux = (u, adm) => { const G = games(u); return GAMES.filter(g => G[g] === 'admin' || (!adm && G[g] === 'member')); };
// membres d'un jeu : comptes de la démo, puis des noms inventés, toujours les mêmes
const D_NOMS = ['Corvin', 'Aldo', 'Nyx', 'Orso', 'Fenn', 'Marek', 'Eira', 'Tomas', 'Wren', 'Basile', 'Juno', 'Kellan', 'Odile', 'Rhys', 'Sacha', 'Ulric', 'Vera', 'Wim', 'Xenia', 'Yann', 'Balthazar', 'Célestin', 'Dorian', 'Elwen', 'Faust', 'Gaspard', 'Hélia', 'Ivo', 'Jarl', 'Kyra', 'Lazare', 'Maëlle', 'Nestor', 'Oona', 'Perrin', 'Quentin', 'Roxane', 'Silas', 'Tancrède', 'Ursule', 'Violette', 'Wolfram', 'Yseult', 'Zéphyr'];
function membresDe(g) {
  const i = GAMES.indexOf(g), L = M.users.filter(u => u.role !== 'blocked' && aJeu(u, g) && !(isSite(u) && !dRoles(u).some(r => M.jeux[g].r.includes(r)))).map(u => [u.pseudo, games(u)[g] === 'admin' && !isSite(u) ? 1 : 0]);
  return { at: Date.now(), l: [...L, ...D_NOMS.filter((n, k) => (k * 5 + i * 3) % 7 < Math.max(1, 8 - i)).map(n => [n, 0])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}
function guildeMock(a, p, now) {
  const u = me(), g = p.game, c = M.jeux[g], adm = x => games(u)[x] === 'admin', cible = () => { const t = M.users.find(x => uid(x) === p.id); if (!t) throw new ApiError('not_found'); return t; };
  if (/^(jeu|role)/.test(a) && !c) throw new ApiError('invalid_text');
  const ask = () => Object.fromEntries(mesJeux(u, true).map(x => [x, M.users.filter(y => y.role !== 'blocked' && ['asked', 'wait'].includes(games(y)[x])).length]));
  const jeuAdmin = () => ({ game: g, t: c.t, l: c.l, ann: c.n, chans: chans(g), roles: (g === 'foxhole' ? Object.keys(D_RANK) : c.r).map(dRole),
    asks: M.asks.filter(d => d.g === g && d.s === 'attente').map(d => { const t = M.users.find(x => x.email === d.e), v = aview(t); return games(t)[g] === 'asked' ? { id: v.id, pseudo: v.pseudo, username: v.username, avatar: v.avatar, roles: v.roles, joined: v.joined, at: d.at } : null; }).filter(Boolean) });
  const nom = L => L.map(k => ({ id: k, ...dRole(k) }));
  const site = () => ({ now, ask: ask(), etats: M.etats, ann: M.ann, chans: chans(''), roles: nom([...Object.keys(D_ROLE), ...Object.keys(D_RANK)]),
    games: GAMES.map(x => { const j = M.jeux[x], o = { id: x, s: entre(etatDe(j.e)) ? 1 : 0, k: j.k, e: j.e, d: j.d };
      return x === 'foxhole' ? { ...o, fixe: 1, r: nom(Object.keys(D_RANK)), a: nom(['adm', 'modo', 'gm', 'off']), p: [] } : { ...o, r: nom(j.r), a: nom(j.a), p: j.p.map(e => uid(M.users.find(y => y.email === e))) }; }),
    users: M.users.map(x => { const v = aview(x); return { id: v.id, pseudo: v.pseudo, username: v.username, avatar: v.avatar, rank: v.rank, role: v.role, self: v.self, owner: v.owner, site: v.site, auto: v.auto || v.site, left: false, lastSeen: v.lastSeen, games: x.role === 'blocked' ? [] : mesJeux(x) }; }) });
  switch (a) {
    case 'guilde': return { now, ask: ask(), ann: annPub(M.ann) };
    case 'jeu': if (!aJeu(u, g)) throw new ApiError('forbidden'); return { game: g, t: c.t, l: c.l, ann: annPub(c.n), members: g === 'foxhole' ? null : membresDe(g) };
    case 'roleAsk': if (games(u)[g] === 'no') M.asks.push({ e: u.email, g, s: 'attente', at: now }); return pubMe(u);
    case 'roleCancel': M.asks = M.asks.filter(d => !(d.e === u.email && d.g === g && d.s === 'attente')); return pubMe(u);
  }
  if (/^(jeu|role)/.test(a)) {
    if (!adm(g)) throw new ApiError('forbidden');
    if (a === 'jeuSave') {
      if (!Array.isArray(p.l) || p.l.length > 8) throw new ApiError('invalid_text');
      const l = p.l.map(x => { const h = str(x[1], 9, 300); if (!/^https:\/\/[^\s<>"']+$/i.test(h)) throw new ApiError('event_link'); return [str(x[0], 1, 40), h]; });
      Object.assign(c, { t: str(p.t, 0, 1500), l, n: D_CHAN[p.ann] ? p.ann : '' });
    } else if (a === 'roleDone') {
      const t = cible(), d = M.asks.find(x => x.e === t.email && x.g === g);
      if (p.ok) donner(t, g); else if (d) d.s = 'refuse';
    } else if (a !== 'jeuAdmin') throw new ApiError('unknown_action');
    return jeuAdmin();
  }
  if (!isSite(u)) throw new ApiError('forbidden');
  if (a === 'siteAnn') { M.ann = D_CHAN[p.chan] ? p.chan : ''; return { ann: M.ann, now: annPub(M.ann) }; }
  if (a === 'siteSave') {
    const f = g === 'foxhole', e = M.etats.find(x => x.id === p.e);
    if (!GTYPES.includes(p.k) || !e || (f && !entre(e)) || (!f && [...p.r, ...p.a].some(k => !dRole(k)))) throw new ApiError('invalid_text');
    Object.assign(c, { k: p.k, e: p.e, d: p.d === null ? null : str(p.d, 0, 40) }, f ? {} : { r: p.r, a: p.a, p: p.p.map(id => M.users.find(x => uid(x) === id).email) });
  } else if (a === 'siteEtat') {
    const x = M.etats.find(y => y.id === p.id), v = p.del ? null : { n: p.n === null && ETATS0.some(y => y.id === p.id) ? null : str(p.n, 1, 20), c: p.c, a: p.a };
    if (v && (!COULEURS.includes(v.c) || !ACCES.includes(v.a))) throw new ApiError('invalid_text');
    if (!x && (p.id || !v)) throw new ApiError('not_found');
    if (!v) { if (GAMES.some(y => M.jeux[y].e === p.id)) throw new ApiError('state_used'); M.etats = M.etats.filter(y => y !== x); }
    else if (x) { if (M.jeux.foxhole.e === p.id && !entre(v)) throw new ApiError('state_fox'); Object.assign(x, v); }
    else M.etats.push({ id: 'e' + now.toString(36), ...v });
    return { ...site(), etat: p.id || M.etats[M.etats.length - 1].id };
  } else if (a === 'siteBlock') {
    const t = cible(), v = aview(t);
    if (v.self || v.owner || v.auto) throw new ApiError(v.self ? 'self' : v.owner ? 'owner' : 'auto_admin');
    t.role = p.on ? 'blocked' : 'pending'; t.refused = false;
  } else if (a !== 'siteAdmin') throw new ApiError('unknown_action');
  return site();
}
// rôle donné : comme si l'admin l'avait donné sur Discord (Foxhole : le premier grade, puis la validation)
function donner(t, g) { t.plus = [...(t.plus || []), g === 'foxhole' ? 'pv' : M.jeux[g].r[0]].filter(Boolean); M.asks = M.asks.filter(x => !(x.e === t.email && x.g === g)); }

/* ---------- Démo : stockpiles, données fictives (mêmes règles que le script : tout membre validé ; suppression et objectifs : admins) ---------- */
const SK_SEED = [ // hexagone, ville, bâtiment, nom (réservés : 01, 02, 03…), x, y, heures depuis la saisie, code, ancien type (par stockpile), créateur en jeu, refresh il y a (h), refresh par
  ['Reaching Trail', 'Brodytown', 'StorageFacility', 'Public', 0.4709, 0.3476, 2, '', 'back'],
  ['Reaching Trail', 'Brodytown', 'StorageFacility', '01', 0.4709, 0.3476, 5, '482913', 'back', 'Kaelen', 20, 'vosk'],
  ['Reaching Trail', 'Mousetrap', 'Seaport', 'Public', 0.8401, 0.5481, 15, '', 'farm'],
  ['Reaching Trail', 'Mousetrap', 'Seaport', '01', 0.8401, 0.5481, 26, '305577', 'farm'],
  ['Deadlands', 'Abandoned Ward', 'StorageFacility', 'Public', 0.4066, 0.5173, 30, '', 'front'],
  ['Deadlands', 'Abandoned Ward', 'StorageFacility', '02', 0.4066, 0.5173, 0.7, '715204', 'front', 'Mira', 46, 'ari'],
  ['Deadlands', 'Abandoned Ward', 'StorageFacility', '01', 0.4066, 0.5173, 60, '118240', 'front', 'Vosk', 53, 'kaelen'],
  ['Deadlands', "Iron's End", 'StorageFacility', '10', 0.6312, 0.2894, 4, '204771', 'front', 'Hadley', 8, 'mira'],
  ['Deadlands', "Iron's End", 'StorageFacility', '03', 0.6312, 0.2894, 9, '550918', 'front', 'Ari', 30, 'dunmore'],
  ["Callahan's Passage", 'Lochan', 'Seaport', 'Public', 0.5627, 0.4437, 8, '', 'mid'],
  ["Callahan's Passage", 'Lochan', 'Seaport', '01', 0.5627, 0.4437, 3, '660192', 'mid', 'Dunmore', 31, 'hadley']
];
const SK_ROLES = ['', 'front', 'mid', 'back', 'farm'];
const SK_ITEMS = ['SoldierSupplies', 'Cloth', 'MaintenanceSupplies', 'RifleAmmo', 'SMGAmmo', 'Bandages', 'Shovel', 'SandbagMaterials', 'BarbedWireMaterials', 'GasMaskFilter',
  'Diesel', 'Wood', 'Explosive', 'HeavyExplosive', 'LightArtilleryAmmo', 'HEGrenade', 'RifleW', 'RifleLongW', 'FirstAidKit', 'BloodPlasma', 'MGAmmo', 'MortarAmmo', 'RadioBackpack',
  'Binoculars', 'Tripod', 'MetalBeamMaterials', 'WorkWrench', 'SnowUniformW', 'EngineerUniformW', 'MedicUniformW', 'ArmourUniformW', 'StickyBomb', 'SmokeGrenade', 'GreenAsh',
  'GrenadeW', 'MGTW', 'ATRifleAmmo', 'LightTankAmmo', 'ATAmmo', 'Bayonet', 'GroundMaterials', 'WaterBucket'];
const SK_BIG = ['TruckW', 'TruckResourceW', 'ConcreteMixer', 'ResourceContainer', 'ShippingContainer'];
const skNorm = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const skKey = (hex, x, y, name) => `${skNorm(hex)}|${Number(x).toFixed(4)}|${Number(y).toFixed(4)}|${skNorm(name)}`;
function rng(seed) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function skSeed() {
  if (M.stock && M.stock.v === 5) return M.stock;
  const now = Date.now(), H = 36e5, R = rng(143), people = ['Ari', 'Kaelen', 'Vosk', 'Mira'];
  const g = (key, n, scope = '') => ({ key, scope, n });
  // type par hexagone ; Reaching Trail sans type choisi : celui des anciens types de ses stockpiles
  const st = M.stock = { v: 5, piles: [], journal: [], hexes: [{ hex: 'Deadlands', role: 'front' }, { hex: "Callahan's Passage", role: 'mid' }], goals: [g('SoldierSupplies:c', 300), g('Cloth:c', 900), g('MaintenanceSupplies:c', 300), g('RifleAmmo:c', 200), g('Bandages:c', 80),
    g('Shovel:c', 40), g('GasMaskFilter:c', 60), g('LightArtilleryAmmo:c', 150), g('TruckW', 10),
    g('RifleAmmo:c', 120, 'V:Deadlands|Abandoned Ward'), g('Bandages:c', 40, 'V:Deadlands|Abandoned Ward'), g('Explosive:c', 150, 'H:Deadlands'), g('RifleW:c', 30, 'H:Deadlands'), g('HEGrenade:c', 40, 'H:Deadlands'), g('MGAmmo:c', 50, 'H:Deadlands'), g('FirstAidKit:c', 25, 'H:Deadlands'), g('BloodPlasma:c', 30, 'H:Deadlands'), g('StickyBomb:c', 25, 'H:Deadlands'), g('SmokeGrenade:c', 20, 'H:Deadlands'), g('SandbagMaterials:c', 60, 'H:Deadlands'), g('BarbedWireMaterials:c', 40, 'H:Deadlands'), g('MortarAmmo:c', 40, 'H:Deadlands'), g('LightArtilleryAmmo:c', 60, 'H:Deadlands'), g('GasMaskFilter:c', 30, 'H:Deadlands'), g('TruckW', 3, 'H:Deadlands'), g('SoldierSupplies:c', 120, 'V:Deadlands|Abandoned Ward'), g('ATRifleAmmo:c', 30, 'V:Deadlands|Abandoned Ward'), g('MetalBeamMaterials:c', 40, "V:Deadlands|Iron's End"), g('Cloth:c', 300, 'V:Reaching Trail|Brodytown')] };
  SK_SEED.forEach((s, i) => {
    const items = {};
    SK_ITEMS.forEach(c => { if (R() < 0.62) items[c + ':c'] = Math.round(2 + R() * R() * (c === 'Cloth' ? 260 : c === 'SoldierSupplies' ? 120 : 60)); });
    SK_BIG.forEach(c => { if (R() < 0.35) items[c] = 1 + Math.floor(R() * 5); if (R() < 0.2) items[c + ':c'] = 1 + Math.floor(R() * 4); });
    const at = now - s[6] * H;
    const p = { id: 'DK' + i, key: skKey(s[0], s[4], s[5], s[3]), hex: s[0], town: s[1], place: s[1], type: s[2], name: s[3], code: s[7], role: s[8], note: i === 1 ? 'Réserve tanks et munitions' : '',
      x: s[4], y: s[5], at, savedAt: at + 6e4, by: people[i % people.length], createdAt: now - 6 * 24 * H, items, saves: 7,
      creator: s[9] || '', refreshAt: s[10] ? now - s[10] * H : 0, refreshBy: s[11] ? s[11] + '@example.com' : '' };
    // six saisies plus anciennes, sur environ cinq jours, pour l'historique et les statistiques
    let cur = { ...items };
    for (let k = 0; k < 6; k++) {
      const prev = { ...cur }, ch = {};
      Object.keys(prev).forEach(c => { if (R() < 0.35) { prev[c] = Math.max(0, prev[c] + Math.round((R() - 0.4) * 30)); if (!prev[c]) delete prev[c]; } });
      new Set([...Object.keys(prev), ...Object.keys(cur)]).forEach(c => { if ((prev[c] || 0) !== (cur[c] || 0)) ch[c] = [prev[c] || 0, cur[c] || 0]; });
      const t0 = at - (k * 20 + 9) * H;
      st.journal.push([at - k * 20 * H, at - k * 20 * H, p.id, p.town + ' · ' + p.name, people[(i + k) % people.length], 'saisie', Object.keys(cur).length, 0, ch, M.war.n]);
      cur = prev;
      if (k === 5) st.journal.push([t0, t0, p.id, p.town + ' · ' + p.name, people[i % people.length], 'creation', Object.keys(cur).length, 0, Object.fromEntries(Object.entries(cur).map(([c, v]) => [c, [0, v]])), M.war.n]);
    }
    st.piles.push(p);
  });
  st.journal.sort((a, b) => a[0] - b[0]);
  save();
  return st;
}
const skPub = p => ({ id: p.id, hex: p.hex, town: p.town, place: p.place || p.town, type: p.type, name: p.name, code: p.code, note: p.note, role: p.role || '', x: p.x, y: p.y, at: p.at, savedAt: p.savedAt,
  by: p.by, createdAt: p.createdAt, items: p.items, saves: p.saves, creator: p.creator || '', refreshAt: p.refreshAt || 0, refreshBy: p.refreshBy ? tdWho(p.refreshBy) : '' });
const skScope = s => { s = String(s ?? '').trim(); if (s && !/^H:[^|]{1,60}$/.test(s) && !/^V:[^|]{1,60}\|[^|]{1,60}$/.test(s)) throw new ApiError('invalid_text'); return s; };
function skFind(id) { const p = M.stock.piles.find(x => x.id === id); if (!p) throw new ApiError('not_found'); return p; }
function stockMock(a, p, now) {
  if ((a === 'stockDelete' || a === 'stockGoal') && !admin()) throw new ApiError('forbidden');
  const st = skSeed();
  switch (a) {
    case 'stockList': return { now, war: M.war, piles: st.piles.map(skPub), goals: st.goals.map(x => ({ ...x })), hexes: st.hexes.map(x => ({ ...x })),
      members: M.users.filter(u => u.role === 'admin' || u.role === 'member').map(u => u.pseudo).sort((a, b) => a.localeCompare(b)), expire: 50, admin: admin() };
    case 'stockSave': {
      if (!Array.isArray(p.piles) || !p.piles.length || p.piles.length > 20) throw new ApiError('invalid_text');
      return p.piles.map(q => {
        try {
          // ville : celle trouvée par le site (lieu « Major » le plus proche), le script la recalcule de son côté
          const v = { hex: str(q.hex, 1, 60), town: str(q.town, 0, 60), place: str(q.place || q.town, 0, 60), type: str(q.type, 1, 60), name: str(q.name, 1, 60), x: num(q.x, 0, 1), y: num(q.y, 0, 1), at: Math.round(num(q.at, 0, 1e14)), items: {} };
          Object.entries(q.items || {}).forEach(([k, n]) => { const c = Math.round(num(n, 0, 1e7)); if (c > 0) v.items[k] = c; });
          if (v.at > now + 6e5 || v.at < now - 30 * 864e5) v.at = now;
          const key = skKey(v.hex, v.x, v.y, v.name);
          let s = st.piles.find(o => o.key === key);
          if (s && v.at < s.at - 6e4) return { ok: false, error: 'stock_old', id: s.id };
          const fresh = !s;
          if (fresh) { s = { id: 'DK' + now.toString(36) + st.piles.length, key, hex: v.hex, town: v.town || v.place || v.hex, place: v.place || v.town || v.hex, type: v.type, name: v.name, code: '', note: '', role: '', x: v.x, y: v.y, at: 0, savedAt: 0, by: '', createdAt: now, items: {}, saves: 0, creator: '', refreshAt: 0, refreshBy: '' }; st.piles.push(s); }
          else { s.town = v.town || s.town; s.place = v.place || s.place; }
          const changes = {};
          new Set([...Object.keys(s.items), ...Object.keys(v.items)]).forEach(k => { const x = s.items[k] || 0, y = v.items[k] || 0; if (x !== y) changes[k] = [x, y]; });
          Object.assign(s, { items: v.items, at: v.at, savedAt: now, by: me().pseudo, saves: s.saves + 1 });
          st.journal.push([now, v.at, s.id, s.town + ' · ' + s.name, me().pseudo, fresh ? 'creation' : 'saisie', Object.keys(v.items).length, Object.values(v.items).reduce((x, y) => x + y, 0), changes, M.war.n]);
          return { ok: true, fresh, pile: skPub(s), changes };
        } catch (x) { return { ok: false, error: x.code || 'other' }; }
      });
    }
    case 'stockEdit': {   // créateur en jeu, code, note ; type seulement s'il est envoyé (il se règle par hexagone)
      const role = p.role === undefined ? null : String(p.role || '');
      if (role !== null && !SK_ROLES.includes(role)) throw new ApiError('invalid_text');
      const s = skFind(p.id), code = str(p.code, 0, 20), note = str(p.note, 0, 200), creator = p.creator === undefined ? null : str(p.creator, 0, 40);
      s.code = code; s.note = note; if (creator !== null) s.creator = creator; if (role !== null) s.role = role; return skPub(s);
    }
    case 'stockRefresh': {   // refresh fait en jeu ; undo : son propre refresh des 10 dernières minutes
      const s = skFind(p.id), u = me();
      if (p.undo) {
        if (s.refreshBy !== u.email || now - s.refreshAt > 10 * 6e4) throw new ApiError('forbidden');
        const prev = s.refreshPrev || {};
        s.refreshAt = prev.at || 0; s.refreshBy = prev.by || ''; s.refreshPrev = null;
      } else { s.refreshPrev = { at: s.refreshAt || 0, by: s.refreshBy || '' }; s.refreshAt = now; s.refreshBy = u.email; }
      return skPub(s);
    }
    case 'stockHex': {   // type d'un hexagone, appliqué à tous ses stockpiles
      const hex = str(p.hex, 1, 60), role = String(p.role || '');
      if (!SK_ROLES.includes(role)) throw new ApiError('invalid_text');
      const i = st.hexes.findIndex(x => skNorm(x.hex) === skNorm(hex));
      if (i >= 0) st.hexes[i] = { hex, role }; else st.hexes.push({ hex, role });
      return st.hexes.map(x => ({ ...x }));
    }
    case 'stockDelete': { const s = skFind(p.id); st.piles = st.piles.filter(x => x !== s); st.journal.push([now, 0, s.id, s.town + ' · ' + s.name, me().pseudo, 'suppression', 0, 0, {}, M.war.n]); return true; }
    case 'stockGoal': {   // objectifs : { key, scope, n } ou { goals: [...] } ; n = 0 retire l'objectif
      const list = (Array.isArray(p.goals) ? p.goals : [{ key: p.key, scope: p.scope, n: p.n }]).map(x => ({ key: str(x.key, 1, 80), scope: skScope(x.scope), n: Math.round(num(x.n, 0, 1e6)) }));
      list.forEach(x => {
        const i = st.goals.findIndex(y => y.key === x.key && y.scope === x.scope);
        if (!x.n) { if (i >= 0) st.goals.splice(i, 1); } else if (i >= 0) st.goals[i].n = x.n; else st.goals.push(x);
      });
      return st.goals.map(x => ({ ...x }));
    }
    case 'stockHistory': {
      const lim = Math.min(5000, Math.max(1, Number(p.limit) || 30));
      return { now, rows: st.journal.filter(r => !p.id || r[2] === p.id).slice(-lim).reverse() };
    }
  }
  throw new ApiError('unknown_action');
}

/* ---------- Démo : todolists (mêmes règles que le Worker : tout membre voit, valide et en crée depuis le train, les admins gèrent) ---------- */
const TD_FARM = ['Cloth:c', 'Explosive:c', 'HeavyExplosive:c', 'Wood:c'];
function tdSeed() {
  if (M.todo && M.todo.v === 1) return M.todo;
  const now = Date.now(), H = 36e5, BT = 'V:Reaching Trail|Brodytown', AW = 'V:Deadlands|Abandoned Ward';
  const T = M.todo = { v: 1, lists: [], vals: [] };
  const mk = (id, type, title, note, extra, lines, h, by) => T.lists.push({ id, type, title, note, state: h === null ? 'draft' : 'open', from: '', to: '', place: '', ...extra, lines,
    createdAt: now - (h || 1) * H - 6e5, createdBy: by, updatedAt: now - (h || 1) * H, sentAt: h === null ? 0 : now - h * H, doneAt: 0 });
  mk('DT1', 'craft', 'Push Deadlands', 'Munitions d’abord, le reste ensuite.', {}, [
    { key: 'RifleAmmo:c', n: 18, urgent: true, mpf: true, fac: false }, { key: 'GrenadeW:c', n: 8, urgent: false, mpf: false, fac: true },
    { key: 'Bandages:c', n: 12, urgent: false, mpf: true, fac: true }, { key: 'SoldierSupplies:c', n: 27, urgent: true, mpf: true, fac: false }], 3, 'ari@example.com');
  mk('DT2', 'move', 'Ravitaillement du front', '', { from: BT, to: AW }, [
    { key: 'RifleAmmo:c', n: 40 }, { key: 'Bandages:c', n: 20 }, { key: 'SoldierSupplies:c', n: 60 }, { key: 'TruckW', n: 2 }], 5, 'kaelen@example.com');
  mk('DT3', 'farm', 'Salvage pour les bmats', 'Raffinerie de Brodytown.', { place: BT }, [
    { key: 'Cloth:c', n: 2500, raw: 5000 }, { key: 'Wood:c', n: 400, urgent: true, raw: 8000 }], 8, 'ari@example.com');
  mk('DT4', 'craft', 'Défense de Mousetrap', '', {}, [{ key: 'BarbedWireMaterials:c', n: 10, urgent: false, mpf: false, fac: true }], null, 'ari@example.com');
  mk('DT5', 'craft', 'Commande de guerre', 'Grosse commande pour toute la semaine.', {}, [{"key": "PistolAmmo:c", "n": 4, "urgent": false, "mpf": false, "fac": true}, {"key": "RifleHeavyW:c", "n": 36, "urgent": true, "mpf": true, "fac": false}, {"key": "MGW:c", "n": 36, "urgent": true, "mpf": true, "fac": false}, {"key": "RifleLightW:c", "n": 36, "urgent": false, "mpf": true, "fac": true}, {"key": "RifleW:c", "n": 36, "urgent": false, "mpf": false, "fac": true}, {"key": "GrenadeW:c", "n": 4, "urgent": false, "mpf": true, "fac": false}, {"key": "AssaultRifleAmmo:c", "n": 8, "urgent": false, "mpf": true, "fac": false}, {"key": "ShotgunAmmo:c", "n": 18, "urgent": false, "mpf": true, "fac": true}, {"key": "ATRPGW:c", "n": 12, "urgent": false, "mpf": true, "fac": true}, {"key": "RpgW:c", "n": 4, "urgent": true, "mpf": false, "fac": true}, {"key": "HEGrenade:c", "n": 18, "urgent": false, "mpf": false, "fac": true}, {"key": "MortarAmmoFlame:c", "n": 27, "urgent": false, "mpf": true, "fac": true}, {"key": "ATRPGHeavyW:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "MGTW:c", "n": 8, "urgent": false, "mpf": true, "fac": true}, {"key": "SurfaceWaterMine:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "WaterWallMaterials:c", "n": 9, "urgent": false, "mpf": false, "fac": true}, {"key": "DepthChargeAmmo:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "BattleTankAAAmmo:c", "n": 36, "urgent": false, "mpf": false, "fac": true}, {"key": "HeavyArtilleryAmmo:c", "n": 8, "urgent": false, "mpf": true, "fac": true}, {"key": "BomberAmmo:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "MaceW:c", "n": 12, "urgent": false, "mpf": true, "fac": true}, {"key": "TankMine:c", "n": 18, "urgent": false, "mpf": true, "fac": true}, {"key": "Bayonet:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "SatchelChargeT:c", "n": 12, "urgent": false, "mpf": true, "fac": true}, {"key": "FlameBackpackW:c", "n": 4, "urgent": false, "mpf": true, "fac": false}, {"key": "Petrol:c", "n": 9, "urgent": false, "mpf": true, "fac": true}, {"key": "FacilityMaterials4:c", "n": 8, "urgent": false, "mpf": false, "fac": true}, {"key": "Diesel:c", "n": 18, "urgent": false, "mpf": false, "fac": true}, {"key": "FacilityMaterials6:c", "n": 36, "urgent": false, "mpf": true, "fac": false}, {"key": "TraumaKit:c", "n": 12, "urgent": false, "mpf": false, "fac": true}, {"key": "SoldierSupplies:c", "n": 18, "urgent": false, "mpf": false, "fac": true}, {"key": "BloodPlasma:c", "n": 9, "urgent": false, "mpf": false, "fac": true}, {"key": "MedicUniformW:c", "n": 8, "urgent": true, "mpf": false, "fac": true}, {"key": "SnowUniformW:c", "n": 9, "urgent": false, "mpf": true, "fac": true}, {"key": "SoldierUniformW:c", "n": 18, "urgent": false, "mpf": true, "fac": false}, {"key": "Construction:c", "n": 9, "urgent": false, "mpf": true, "fac": false}, {"key": "ArmoredCarW:c", "n": 3, "urgent": false, "mpf": false, "fac": true}, {"key": "AircraftBomberW:c", "n": 9, "urgent": false, "mpf": false, "fac": true}, {"key": "MaterialPlatform:c", "n": 3, "urgent": true, "mpf": false, "fac": true}, {"key": "LiquidContainer:c", "n": 9, "urgent": false, "mpf": false, "fac": true}], 2, 'ari@example.com');
  const v = (list, line, q, h, who) => T.vals.push({ id: 'DV' + T.vals.length, list, line, q, at: now - h * H, email: who + '@example.com', pseudo: who[0].toUpperCase() + who.slice(1) });
  v('DT1', 'RifleAmmo:c', 9, 2.5, 'vosk'); v('DT1', 'GrenadeW:c', 4, 1.2, 'mira'); v('DT1', 'Bandages:c', 5, 0.8, 'kaelen');
  v('DT2', 'RifleAmmo:c', 40, 4, 'mira'); v('DT2', 'Bandages:c', 8, 3, 'vosk');
  v('DT3', 'Cloth:c', 5000, 6, 'dunmore'); v('DT3', 'Wood:c', 3000, 2, 'hadley');
  v('DT5', 'RifleLightW:c', 36, 0.8, 'hadley');
  v('DT5', 'GrenadeW:c', 4, 1.7, 'kaelen');
  v('DT5', 'ATRPGW:c', 1, 1.6, 'vosk');
  v('DT5', 'RpgW:c', 4, 0.3, 'hadley');
  v('DT5', 'HEGrenade:c', 18, 1.0, 'mira');
  v('DT5', 'MGTW:c', 8, 1.5, 'kaelen');
  v('DT5', 'WaterWallMaterials:c', 9, 0.9, 'dunmore');
  v('DT5', 'BattleTankAAAmmo:c', 36, 1.7, 'dunmore');
  v('DT5', 'HeavyArtilleryAmmo:c', 2, 0.4, 'vosk');
  v('DT5', 'BomberAmmo:c', 6, 1.8, 'kaelen');
  v('DT5', 'TankMine:c', 8, 1.1, 'dunmore');
  v('DT5', 'SatchelChargeT:c', 8, 0.9, 'dunmore');
  v('DT5', 'FlameBackpackW:c', 1, 0.3, 'mira');
  v('DT5', 'FacilityMaterials4:c', 1, 1.3, 'dunmore');
  v('DT5', 'FacilityMaterials6:c', 11, 0.9, 'hadley');
  v('DT5', 'BloodPlasma:c', 9, 0.5, 'mira');
  v('DT5', 'MedicUniformW:c', 8, 0.5, 'mira');
  v('DT5', 'ArmoredCarW:c', 3, 0.8, 'kaelen');
  v('DT5', 'AircraftBomberW:c', 8, 0.6, 'vosk');
  v('DT5', 'MaterialPlatform:c', 3, 1.4, 'vosk');
  v('DT5', 'LiquidContainer:c', 9, 1.3, 'vosk');
  return T;
}
const tdTarget = (x, l) => x.type === 'farm' ? l.raw : l.n;
function tdDone(x) { const d = {}; M.todo.vals.forEach(v => { if (v.list === x.id) d[v.line] = (d[v.line] || 0) + v.q; }); return d; }
function tdState(x, now) {
  if (x.state === 'draft') return;
  const d = tdDone(x), full = x.lines.length > 0 && x.lines.every(l => (d[l.key] || 0) >= tdTarget(x, l));
  if (full && x.state !== 'done') { x.state = 'done'; x.doneAt = now; }
  if (!full && x.state === 'done') { x.state = 'open'; x.doneAt = 0; }
}
const tdWho = e => { const u = M.users.find(x => x.email === e); return u ? u.pseudo : '?'; };
const tdPub = x => ({ id: x.id, type: x.type, title: x.title, note: x.note, state: x.state, from: x.from, to: x.to, place: x.place, lines: x.lines,
  createdAt: x.createdAt, by: tdWho(x.createdBy), updatedAt: x.updatedAt, sentAt: x.sentAt, doneAt: x.doneAt, done: tdDone(x),
  vals: M.todo.vals.filter(v => v.list === x.id).map(v => ({ id: v.id, line: v.line, q: v.q, at: v.at, who: v.pseudo, mine: v.email === me().email, ...(v.avec ? { avec: v.avec } : {}) })) });
// « Qui a aidé ? » : joueurs du régiment (numéro : place dans la liste), ceux du salon vocal
const TD_GENS = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley', 'Sorrel', 'Rourke', 'Tobin', 'Wren', 'Cassian', 'Orla', 'Brann', 'Aster', 'Corvin'], TD_VOIX = ['Mira', 'Tobin', 'Wren'];
const tdGens = l => l.filter(n => n !== me().pseudo).map(n => [TD_GENS.indexOf(n) + 1, n]);
const tdPlace = v => { const s = String(v ?? '').trim(); if (!/^V:[^|]{1,60}\|[^|]{1,60}$/.test(s)) throw new ApiError('invalid_text'); return s; };
// contenu d'une todolist, contrôlé comme sur le Worker : objets, titre, note, trajet ou lieu
function tdContent(type, p) {
  if (!Array.isArray(p.lines) || !p.lines.length || p.lines.length > 80) throw new ApiError('invalid_text');
  const seen = new Set();
  const lines = p.lines.map(l => {
    const key = str(l && l.key, 1, 80);
    if (seen.has(key) || (type === 'farm' && !TD_FARM.includes(key))) throw new ApiError('invalid_text');
    seen.add(key);
    const o = { key, n: Math.round(num(l.n, 1, 1e7)) };
    if (type === 'craft') {
      Object.assign(o, { urgent: !!l.urgent, mpf: !!l.mpf, fac: !!l.fac }); if (!o.mpf && !o.fac) throw new ApiError('invalid_text');
      if (l.mode === 'b') { if (o.mpf === o.fac) throw new ApiError('invalid_text'); o.mode = 'b'; } // mode bâtiment : une seule usine
    }
    if (type === 'farm') { if (l.urgent) o.urgent = true; o.raw = Math.round(num(l.raw, 1, 1e9)); }
    return o;
  });
  const v = { title: str(p.title, 0, 80), note: str(p.note, 0, 300), from: type === 'move' ? tdPlace(p.from) : '', to: type === 'move' ? tdPlace(p.to) : '', place: type === 'farm' && p.place ? tdPlace(p.place) : '' };
  if (type === 'move' && v.from === v.to) throw new ApiError('invalid_text');
  return { ...v, lines };
}
function todoMock(a, p, now) {
  const T = tdSeed();
  const find = id => { const x = T.lists.find(o => o.id === id); if (!x) throw new ApiError('not_found'); return x; };
  switch (a) {
    case 'todoList': {
      const all = admin() && !!p.all;
      return { now, war: M.war, admin: admin(), lists: T.lists.filter(x => x.state === 'draft' ? admin() : x.state === 'done' ? all || now - x.doneAt < 30 * 6e4 : true).map(tdPub) };
    }
    case 'todoStats': {
      // statistiques des stockpiles : validations des todolists envoyées, terminées comprises
      const from = Math.max(0, Number(p.from) || 0), type = {};
      T.lists.forEach(x => { if (x.state !== 'draft') type[x.id] = x.type; });
      return { now, rows: T.vals.filter(v => type[v.list] && v.at >= from).map(v => [v.at, v.pseudo, type[v.list], v.line, v.q, ...(v.avec ? [v.avec] : [])]) };
    }
    case 'todoGens': return { l: tdGens(TD_GENS) };
    case 'todoVoix': return { l: tdGens(TD_VOIX) };
    case 'todoValidate': {
      const q = p.all ? 0 : Math.round(num(p.q, 1, 1e9)), x = find(p.id), vid = 'DV' + now.toString(36) + T.vals.length;
      const avec = p.all && Array.isArray(p.avec) ? tdGens(TD_GENS).filter(g => p.avec.includes(g[0])).map(g => g[1]) : [];
      const add = (id, line, n) => T.vals.push({ id, list: x.id, line, q: n, at: now, email: me().email, pseudo: me().pseudo, ...(avec.length ? { avec } : {}) });
      if (x.state === 'draft' || (!p.all && !x.lines.some(l => l.key === p.line))) throw new ApiError('not_found');
      if (p.all) {   // « Tout valider » : ce qui reste de chaque objet d'un déplacement, numéros <lot>.<n° de l'objet>
        if (x.type !== 'move') throw new ApiError('invalid_text');
        const d = tdDone(x);
        x.lines.forEach((l, i) => { const n = l.n - (d[l.key] || 0); if (n > 0) add(vid + '.' + i, l.key, n); });
      } else add(vid, p.line, q);
      tdState(x, now); return tdPub(x);
    }
    case 'todoUndo': {
      const L = T.vals.filter(o => o.id === p.id || o.id.startsWith(p.id + '.')), v = L[0]; if (!v) throw new ApiError('not_found');
      if (L.some(o => o.email !== me().email) && !admin()) throw new ApiError('forbidden');
      T.vals = T.vals.filter(o => !L.includes(o));
      const x = T.lists.find(o => o.id === v.list); if (!x) return true;
      tdState(x, now); return tdPub(x);
    }
    // fenêtre du train (tout membre) : déplacements créés et envoyés tout de suite, tous ou aucun
    case 'todoTrain': {
      if (!Array.isArray(p.lists) || !p.lists.length || p.lists.length > 20) throw new ApiError('invalid_text');
      const made = p.lists.map((l, i) => ({ id: 'DT' + (now + i).toString(36), type: 'move', state: 'open', ...tdContent('move', l || {}), createdAt: now, createdBy: me().email, updatedAt: now, sentAt: now, doneAt: 0 }));
      T.lists.push(...made); return made.map(tdPub);
    }
  }
  if (!admin()) throw new ApiError('forbidden');
  switch (a) {
    case 'todoSave': {
      if (!['craft', 'farm', 'move'].includes(p.type)) throw new ApiError('invalid_text');
      const v = tdContent(p.type, p);
      let x = p.id ? find(p.id) : null;
      if (x && x.type !== p.type) throw new ApiError('invalid_text');
      if (!x) { x = { id: 'DT' + now.toString(36), type: p.type, state: 'draft', createdAt: now, createdBy: me().email, sentAt: 0, doneAt: 0 }; T.lists.push(x); }
      Object.assign(x, v, { updatedAt: now });
      if (p.send && x.state === 'draft') { x.state = 'open'; x.sentAt = now; }
      tdState(x, now); return tdPub(x);
    }
    case 'todoDelete': { const x = find(p.id); T.lists = T.lists.filter(o => o !== x); T.vals = T.vals.filter(o => o.list !== x.id); return true; }
  }
  throw new ApiError('unknown_action');
}

/* ---------- Démo : commandes Facilities (mêmes règles que le script : tout membre commande pour lui, les admins traitent) ---------- */
const FO_STEPS = ['pending', 'accepted', 'production', 'delivered'];
function foSeed() {
  if (M.orders && M.orders.v === 1) return M.orders;
  const now = Date.now(), H = 36e5;
  const O = M.orders = { v: 1, list: [] };
  const by = (who, h) => ({ at: now - h * H, by: who + '@example.com' });
  const mk = (id, who, state, lines, dueH, agoH, extra = {}) => O.list.push({ id, state, lines, due: Math.ceil((now + dueH * H) / 9e5) * 9e5, place: '', placeId: '', note: '',
    createdAt: now - agoH * H, createdBy: who + '@example.com', updatedAt: now - agoH * H, steps: {}, reason: '', ...extra });
  mk('DO1', 'vosk', 'pending', [{ key: 'HeavyArtilleryAmmo:c', n: 20 }, { key: 'FacilityMaterials4:c', n: 60 }], 30, 2, { place: 'Brodytown · 01 (Reaching Trail)', placeId: 'DK1', note: 'Pour la ligne d’artillerie de Brodytown.' });
  mk('DO2', 'mira', 'accepted', [{ key: 'MediumTankSiegeW', n: 1 }, { key: 'BattleTankAmmo:c', n: 10 }], 4, 18, { place: 'Abandoned Ward · 01 (Deadlands)', placeId: 'DK6', steps: { accepted: by('kaelen', 6) } });
  mk('DO3', 'ari', 'production', [{ key: 'Petrol', n: 5000 }, { key: 'FacilityMaterials3:c', n: 120 }], 22, 9, { place: 'Lochan · 01 (Callahan’s Passage)', placeId: 'DK10', note: 'Livrer au port, merci.',
    steps: { accepted: by('kaelen', 8), production: by('ari', 3) } });
  mk('DO4', 'dunmore', 'pending', [{ key: 'TrainCombatCarW', n: 1 }], -2, 26, { place: 'Gare de Mousetrap' });
  mk('DO5', 'hadley', 'delivered', [{ key: 'LRArtilleryAmmo:c', n: 15 }], -20, 50, { place: 'Abandoned Ward · 02 (Deadlands)', placeId: 'DK5',
    steps: { accepted: by('ari', 46), production: by('ari', 40), delivered: by('kaelen', 22) } });
  mk('DO6', 'vosk', 'cancelled', [{ key: 'ScoutTankOffensiveW', n: 2 }], 10, 30, { steps: { cancelled: by('kaelen', 20) }, reason: 'Pas assez de matériaux d’assemblage cette semaine.' });
  return O;
}
const foPub = x => {
  const st = {};
  Object.entries(x.steps || {}).forEach(([k, v]) => { if (v && v.at) st[k] = { at: v.at, by: tdWho(v.by) }; });
  return { id: x.id, state: x.state, lines: x.lines, due: x.due, place: x.place, placeId: x.placeId, note: x.note, createdAt: x.createdAt, by: tdWho(x.createdBy),
    mine: x.createdBy === me().email, updatedAt: x.updatedAt, steps: st, reason: x.reason };
};
function orderMock(a, p, now) {
  const O = foSeed();
  const find = id => { const x = O.list.find(o => o.id === id); if (!x) throw new ApiError('not_found'); return x; };
  const closed = x => x.state === 'delivered' || x.state === 'cancelled';
  const lines = raw => {
    if (!Array.isArray(raw) || !raw.length || raw.length > 40) throw new ApiError('invalid_text');
    const seen = new Set();
    return raw.map(l => { const key = str(l && l.key, 1, 80); if (seen.has(key)) throw new ApiError('invalid_text'); seen.add(key); return { key, n: Math.round(num(l && l.n, 1, 1e6)) }; });
  };
  switch (a) {
    case 'orderList': {
      const all = admin() && !!p.all;
      return { now, war: M.war, admin: admin(), min: 20, orders: O.list.filter(x => !closed(x) || all || now - ((x.steps[x.state] || {}).at || 0) < 7 * 864e5).map(foPub) };
    }
    case 'orderSave': {
      const L = lines(p.lines), v = { place: str(p.place, 0, 120), placeId: str(p.placeId, 0, 60), note: str(p.note, 0, 500), due: Math.round(num(p.due, 1, 1e15)) };
      let x;
      if (p.id) {
        x = find(p.id);
        if (closed(x)) throw new ApiError('order_closed');
        if (!admin() && (x.createdBy !== me().email || x.state !== 'pending')) throw new ApiError('forbidden');
      } else x = { id: 'DO' + now.toString(36), state: 'pending', createdAt: now, createdBy: me().email, steps: {}, reason: '' };
      if (v.due < x.createdAt + 20 * 36e5 - 12e4 || v.due > x.createdAt + 60 * 864e5) throw new ApiError('order_due');
      Object.assign(x, { lines: L, due: v.due, place: v.place, placeId: v.place ? v.placeId : '', note: v.note, updatedAt: now });
      if (!p.id) O.list.push(x);
      return foPub(x);
    }
    case 'orderCancel': {
      const reason = str(p.reason, 0, 200), x = find(p.id);
      if (closed(x)) throw new ApiError('order_closed');
      if (!admin() && (x.createdBy !== me().email || x.state !== 'pending')) throw new ApiError('forbidden');
      Object.assign(x, { state: 'cancelled', steps: { ...x.steps, cancelled: { at: now, by: me().email } }, reason, updatedAt: now });
      return foPub(x);
    }
  }
  if (!admin()) throw new ApiError('forbidden');
  switch (a) {
    case 'orderStep': {   // étape choisie, en avant ou en arrière : dates gardées pour les étapes atteintes, effacées après
      const k = FO_STEPS.indexOf(String(p.to || '')); if (k < 0) throw new ApiError('invalid_text');
      const x = find(p.id); if (x.state === p.to) return foPub(x);
      const st = {}; FO_STEPS.slice(1).forEach((s, i) => { if (i < k) st[s] = x.steps[s] || { at: now, by: me().email }; });
      Object.assign(x, { steps: st, reason: '', state: p.to, updatedAt: now });
      return foPub(x);
    }
    case 'orderDelete': { const x = find(p.id); O.list = O.list.filter(o => o !== x); return true; }
  }
  throw new ApiError('unknown_action');
}

/* ---------- Démo : relevés du scanner tech (mêmes règles que le script : tout membre enregistre, chacun supprime les siens, un admin tous)
   et arbre de la guerre (un membre renseigne un tier vide, un admin modifie tout ; une tech n'est que dans un tier) ---------- */
const TECH_TREES = ['armes', 'vehicules'];
// techs de démo (Wardens) : armes T3 débloqué il y a environ 26 h (objets à crafter), T4 en cours au-delà de 50 % avec son proto (P.KIT, en violet
// dans Stockpile all), véhicules T3 en cours encore vide (fenêtre des techs au prochain relevé) ; [arbre, tier, techs, qui, proto]
const TECH_DEMO = [['armes', 1, ['UnlockSMG', 'UnlockBinoculars', 'UnlockGasMask'], 'Ari'], ['armes', 2, ['UnlockATRPG', 'UnlockSmokeGrenade', 'UnlockMGPillbox'], 'Mira', 'UnlockATRPG'],
  ['armes', 3, ['UnlockMortar', 'UnlockRifleLong', 'UnlockGateTier2', 'UnlockFacilityTier2'], 'Kaelen', 'UnlockMortar'], ['armes', 4, ['UnlockATRPGHeavy', 'UnlockEmplacedATGun', 'UnlockMGT'], 'Vosk', 'UnlockATRPGHeavy'],
  ['vehicules', 1, ['UnlockArmoredCar', 'UnlockMotorcycle'], 'Hadley'], ['vehicules', 2, ['UnlockHalfTrack', 'UnlockFieldMG'], 'Dunmore', 'UnlockHalfTrack']];
function techSeed() {
  if (M.tech && M.tech.v === 3) return M.tech;
  const now = Date.now(), H = 36e5, R = rng(91), X = M.tech = { v: 3, rows: [], tiers: [] };
  const people = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley'];
  // [arbre, tier, début et fin du tier en heures avant maintenant (fin 0 : en cours, arrêté au pourcentage donné), relevés]
  [['armes', 1, 140, 104, 4], ['armes', 2, 104, 70, 5], ['armes', 3, 70, 30, 6], ['armes', 4, 30, 0, 6, 61],
    ['vehicules', 1, 138, 92, 4], ['vehicules', 2, 92, 41, 6], ['vehicules', 3, 41, 0, 7, 44]].forEach(([tree, tier, a, b, n, end = 99]) => {
    for (let i = 0; i < n; i++) {
      const f = (i + 0.4 + R() * 0.5) / n, h = a - (a - b) * f, done = Math.min(68, Math.max(0, Math.round(f * end / 99 * 68 + (R() - 0.5) * 2)));
      const who = people[Math.floor(R() * people.length)];
      X.rows.push({ id: 'DR' + X.rows.length, at: Math.round(now - h * H), email: who.toLowerCase() + '@example.com', pseudo: who, tree, tier,
        pct: Math.round(done / 68 * 99 * 1000) / 1000, done, total: 68, war: M.war.n });
    }
  });
  X.rows.sort((x, y) => x.at - y.at);
  TECH_DEMO.forEach(([tree, tier, techs, who, proto = '']) => {
    const first = X.rows.find(x => x.tree === tree && x.tier === tier);
    X.tiers.push({ war: M.war.n, tree, tier, techs, proto, email: who.toLowerCase() + '@example.com', pseudo: who, at: first ? first.at + 6e5 : now });
  });
  return X;
}
const tierPub = x => ({ tree: x.tree, tier: x.tier, techs: x.techs, proto: x.techs.includes(x.proto) ? x.proto : '', who: x.pseudo, at: x.at, mine: x.email === me().email });
const tiersOut = X => X.tiers.filter(x => x.war === M.war.n && x.techs.length).map(tierPub);
const techPub = x => ({ id: x.id, at: x.at, who: x.pseudo, tree: x.tree, tier: x.tier, pct: x.pct, done: x.done, total: x.total, mine: x.email === me().email });
function techMock(a, p, now) {
  const X = techSeed();
  switch (a) {
    case 'techList': return { now, war: M.war, rows: X.rows.filter(x => x.war === M.war.n).map(techPub), tiers: tiersOut(X), pk: true };
    case 'techTier': {
      if (!TECH_TREES.includes(p.tree) || !Array.isArray(p.techs) || p.techs.length > 40) throw new ApiError('invalid_text');
      const tier = Math.round(num(p.tier, 1, 30)), ids = [], re = /^Unlock[A-Za-z0-9_]{1,60}$/;
      p.techs.forEach(x => { x = String(x || ''); if (!re.test(x)) throw new ApiError('invalid_text'); if (!ids.includes(x)) ids.push(x); });
      if (!admin() && !ids.length) throw new ApiError('invalid_text');
      // proto (P.KIT) : une des techs envoyées, ou '' ; pas envoyé : celui du tier est gardé s'il y reste
      const sent = p.proto !== undefined && p.proto !== null, proto = sent ? String(p.proto) : '';
      if (proto && (!re.test(proto) || !ids.includes(proto))) throw new ApiError('invalid_text');
      const mine = X.tiers.filter(x => x.war === M.war.n), cur = mine.find(x => x.tree === p.tree && x.tier === tier);
      const others = mine.filter(x => x !== cur);
      if (!admin() && cur && cur.techs.length) throw new ApiError('tier_taken');
      let keep = ids;
      if (!admin()) { const used = new Set(others.flatMap(x => x.techs)); keep = ids.filter(id => !used.has(id)); if (!keep.length) throw new ApiError('tech_taken'); }
      else others.forEach(x => { x.techs = x.techs.filter(id => !keep.includes(id)); if (!x.techs.includes(x.proto)) x.proto = ''; });
      const pk = sent ? (keep.includes(proto) ? proto : '') : (cur && keep.includes(cur.proto) ? cur.proto : '');
      X.tiers = X.tiers.filter(x => x !== cur && x.techs.length);
      if (keep.length) X.tiers.push({ war: M.war.n, tree: p.tree, tier, techs: keep, proto: pk, email: me().email, pseudo: me().pseudo, at: now });
      return { tiers: tiersOut(X), pk: true };
    }
    case 'techSave': {
      if (!TECH_TREES.includes(p.tree)) throw new ApiError('invalid_text');
      const tier = Math.round(num(p.tier, 1, 30)), pct = Math.round(num(p.pct, 0, 100) * 1000) / 1000;
      const total = Math.round(num(p.total, 1, 1e5)), done = Math.round(num(p.done, 0, total) * 10) / 10;
      const x = { id: 'DR' + now.toString(36), at: now, email: me().email, pseudo: me().pseudo, tree: p.tree, tier, pct, done, total, war: M.war.n };
      X.rows.push(x); return techPub(x);
    }
    case 'techDelete': {
      const x = X.rows.find(o => o.id === p.id); if (!x) throw new ApiError('not_found');
      if (x.email !== me().email && !admin()) throw new ApiError('forbidden');
      X.rows = X.rows.filter(o => o !== x); return true;
    }
  }
  throw new ApiError('unknown_action');
}

/* ---------- Démo : mot du jour (classement seulement : les mots viennent de data/mots.json). Une partie par mode et par jour, classement rendu
   une fois la partie finie, points comme le script ; les parties des autres joueurs sont inventées, toujours les mêmes pour un jour donné ---------- */
const MOT_DEMO = [['Kaelen', 'fr'], ['Vosk', 'en'], ['Mira', 'fr'], ['Dunmore', 'en'], ['Hadley', 'en'], ['Brann', 'fr'], ['Ysolde', 'fr'], ['Corvin', 'en'],
  ['Talia', 'fr'], ['Renko', 'zh'], ['Osric', 'fr'], ['Lune', 'fr'], ['Petra', 'en'], ['Aldo', 'fr'], ['Sable', 'en']];
function motMock(a, p) {
  if (a !== 'motFin' && a !== 'motVoir') throw new ApiError('unknown_action');
  const moi = me().pseudo, X = M.mots ||= {}, cle = d => [moi, p.mode, d].join('|'), lundi = p.day - (p.day + 3) % 7;
  if (a === 'motFin') X[cle(p.day)] ||= { l: p.lg, g: p.g, f: p.ok ? 1 : 2 };
  const mine = X[cle(p.day)];
  if (!mine) return { mine: null };
  // essais d'un joueur un jour donné : 1 à 6, 0 raté, null pas joué
  const joue = (i, d) => {
    const r = rng(d * 97 + i * 7919 + (p.mode === 'normal' ? 13 : 0)); r();
    if (r() < 0.12 + (i % 4) * 0.13) return null;
    const x = r();
    return x < 0.06 ? 0 : x < 0.08 ? 1 : x < 0.2 ? 2 : x < 0.48 ? 3 : x < 0.76 ? 4 : x < 0.91 ? 5 : 6;
  };
  const autres = MOT_DEMO.map(([n, l], i) => ({ n, l, i })).filter(x => x.n !== moi), pt = n => (n ? 7 - n : 0), nb = x => (x.f === 1 ? x.g.length : 0);
  const points = de => [...autres.map(x => { const s = [x.n, 0, 0, 0]; for (let d = de; d <= p.day; d++) { const n = joue(x.i, d); if (n) { s[1] += pt(n); s[2]++; } } return s; }),
    Object.keys(X).filter(k => k.startsWith(moi + '|' + p.mode + '|') && +k.split('|')[2] >= de && +k.split('|')[2] <= p.day).reduce((s, k) => [moi, s[1] + pt(nb(X[k])), s[2] + (X[k].f === 1), 1], [moi, 0, 0, 1])]
    .sort((x, y) => y[1] - x[1] || y[2] - x[2] || x[0].localeCompare(y[0]));
  const jour = [...autres.map(x => [x.n, x.l, joue(x.i, p.day), 0]).filter(x => x[2] !== null), [moi, mine.l, nb(mine), 1]].sort((x, y) => (x[2] || 9) - (y[2] || 9));
  return { mine, d: jour, w: points(lundi), t: points(p.day - 45) };
}

/* ---------- Démo : évènements (mêmes règles que le script : ceux de Discord en lecture seule, chacun en ajoute sur le site pour les jeux dont il a le rôle
   et modifie ou supprime les siens, l'admin d'un jeu tous ceux de son jeu). Refaits toutes les 6 h pour rester autour d'aujourd'hui. ---------- */
const EV_KINDS = ['op', 'logi', 'build', 'train', 'meet', 'other'];
function evSeed() {
  const now = Date.now();
  if (M.events && M.events.v === 2 && now - M.events.at < 6 * 36e5) return M.events;
  const d0 = new Date(now);
  const at = (dd, h, m = 0) => new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + dd, h, m).getTime();
  const tonight = at(0, 21) > now + 36e5 ? 0 : 1;
  const thu = (4 - d0.getDay() + 7) % 7 || 7;   // prochain jeudi
  const E = M.events = { v: 2, at: now, list: [] };
  const dsc = (id, title, kind, start, o = {}) => E.list.push({ id: 'D' + id, src: 'discord', title, kind, start, end: 0, place: '', chan: '', status: 'scheduled', count: 0, img: '', rec: null, desc: '', createdBy: '', creator: '', createdAt: now - 3 * 864e5, ...o });
  const site = (id, title, kind, start, who, o = {}) => E.list.push({ id: 'DE' + id, src: 'site', title, kind, start, end: 0, place: '', chan: '', status: 'scheduled', count: 0, img: '', rec: null, desc: '', link: '', createdBy: who + '@example.com', createdAt: now - 864e5, ...o });
  dsc('1', 'Op du soir : push sur Callahan', 'op', at(tonight, 21), { end: at(tonight, 23, 30), place: 'ops-vocal', chan: '1', count: 14, creator: 'Kaelen',
    desc: 'Rassemblement **20 h 45** dans le vocal. Objectif : reprendre la ligne nord de Callahan.\nPrenez vos kits AT, la logi suit avec les MSUP. Briefing complet dans #annonces.' });
  dsc('2', 'Convoi logi vers Deadlands', 'logi', at(tonight + 1, 19, 30), { place: 'Deadlands, dépôt d’Abandoned Ward', count: 6, creator: 'Mira', desc: '3 camions de bmats et 2 de MSUP pour les tunnels du front.' });
  dsc('3', 'Entraînement tank du jeudi', 'train', at(thu, 20, 30), { end: at(thu, 22), place: 'formation', chan: '2', count: 9, creator: 'Ari', rec: { f: 2, i: 1, d: [3], n: null, m: null, md: null, e: 0, c: 0 },
    desc: 'Chaque jeudi : conduite, tir et communication en équipage. Ouvert à tous les grades.' });
  dsc('4', 'Réunion des officiers', 'meet', at(4, 21), { place: 'état-major', chan: '3', count: 4, creator: 'Kaelen' });
  dsc('5', 'Chantier : base bunker à Westgate', 'build', at(6, 18), { end: at(6, 22), place: 'Westgate, Lord’s Mouth', count: 11, creator: 'Dunmore', desc: 'On pose le T2 et les garnisons. Apportez des bmats, le reste est sur place.' });
  dsc('6', 'Op partisane derrière les lignes', 'op', at(2, 23), { status: 'cancelled', place: 'ops-vocal', chan: '1', count: 3, creator: 'Hadley' });
  dsc('7', 'Push sur Marban', 'op', at(-3, 20), { end: at(-3, 23), status: 'completed', place: 'ops-vocal', chan: '1', count: 18, creator: 'Kaelen' });
  dsc('8', 'Farm de salvage à Westgate', 'logi', now - 35 * 6e4, { status: 'active', place: 'farm', chan: '4', count: 5, creator: 'Vosk' });
  site('1', 'Tuto artillerie pour les recrues', 'train', at(3, 20), 'vosk', { end: at(3, 21, 30), place: 'Salon vocal Formation', desc: 'Calcul des tirs, rôle du spotter, portées. Venez avec un casque.' });
  site('2', 'Soirée build : tunnels de la ligne est', 'build', at(9, 20, 30), 'ari', { place: 'Callahan’s Passage', link: 'https://krgg.wiki/' });
  site('3', 'Récap de la guerre 143', 'meet', at(12, 21), 'hadley', { place: 'Vocal général' });
  dsc('9', 'Raid du mercredi', 'op', at((3 - d0.getDay() + 7) % 7 || 7, 20, 45), { game: 'wow', place: 'raid', chan: '5', count: 17, creator: 'Ysolde', desc: 'Inscription avant mardi soir. Consommables et enchantements obligatoires.' });
  dsc('10', 'Chantier du port, jour 1', 'build', at(tonight + 2, 18), { game: 'minecraft', place: 'minecraft', chan: '6', count: 8, creator: 'Kaelen', desc: 'On pose les quais et les entrepôts. Apportez de la pierre et du bois de chêne.' });
  dsc('11', 'Sortie dans le Deep Desert', 'op', at(7, 21), { game: 'dune', place: 'dune', chan: '7', count: 6, creator: 'Talia' });
  dsc('12', 'Convoi vers Colonia', 'logi', at(11, 20), { game: 'elite', place: 'elite', chan: '8', count: 5, creator: 'Lune' });
  site('4', 'Soirée jeux de la guilde', 'meet', at(8, 21), 'ari', { game: 'guilde', place: 'Vocal général', desc: 'Tous les jeux, toutes les sections : venez comme vous êtes.' });
  dsc('13', 'Réunion du conseil municipal', 'meet', at(5, 20), { game: 'eco', place: 'eco', chan: '9', count: 4, creator: 'Brann' });
  return E;
}
const evJeu = x => x.game || 'foxhole';
const evJeux = u => [...(isSite(u) ? ['guilde'] : []), ...mesJeux(u)];
const evEdit = (x, u) => x.src === 'site' && (isSite(u) || games(u)[evJeu(x)] === 'admin' || x.createdBy === u.email);
const evPub = x => {
  const disc = x.src === 'discord', by = disc ? x.creator : tdWho(x.createdBy);
  return { id: x.id, src: x.src, title: x.title, desc: x.desc, kind: x.kind, start: x.start, end: x.end, place: x.place, voice: !!x.chan, status: x.status,
    count: disc ? x.count : null, img: x.img, rec: x.rec, url: disc ? 'https://discord.com/events/815567975603109909/' + x.id.slice(1) : x.link || '',
    chanUrl: x.chan ? 'https://discord.com/channels/815567975603109909/' + x.chan : '', by: by === '?' ? '' : by, mine: !disc && x.createdBy === me().email,
    createdAt: x.createdAt, updatedAt: x.updatedAt || x.createdAt, game: evJeu(x), edit: evEdit(x, me()) };
};
function eventMock(a, p, now) {
  const E = evSeed();
  const find = id => { const x = E.list.find(o => o.id === id); if (!x) throw new ApiError('not_found'); return x; };
  const list = () => ({ now, admin: admin(), can: evJeux(me()), site: isSite(me()), resync: mesJeux(me(), true).length > 0, sync: { on: true, ok: true, at: E.syncAt || now - 4 * 6e4, err: '', n: E.list.filter(x => x.src === 'discord').length, auto: true },
    events: E.list.filter(x => x.rec || Math.max(x.start, x.end) >= now - 40 * 864e5).map(evPub) });
  switch (a) {
    case 'eventList': return list();
    case 'eventSave': {
      const v = { title: str(p.title, 2, 100), desc: str(p.desc, 0, 1500), kind: EV_KINDS.includes(p.kind) ? p.kind : 'other', start: Math.round(num(p.start, 1, 1e15) / 6e4) * 6e4,
        end: p.end ? Math.round(num(p.end, 1, 1e15) / 6e4) * 6e4 : 0, place: str(p.place, 0, 120), link: str(p.link, 0, 300) };
      if (v.link && !/^https:\/\/[^\s<>"']+$/i.test(v.link)) throw new ApiError('event_link');
      if (v.end && (v.end <= v.start || v.end - v.start > 7 * 864e5)) throw new ApiError('event_end');
      let x;
      if (p.id) {
        x = find(p.id);
        if (x.src !== 'site') throw new ApiError('event_discord');
        if (!evEdit(x, me()) || (p.game && p.game !== evJeu(x) && !evJeux(me()).includes(p.game))) throw new ApiError('forbidden');
        if (v.start !== x.start && (v.start < now - 36e5 || v.start > now + 366 * 864e5)) throw new ApiError('event_date');
      } else {
        if (!evJeux(me()).includes(p.game || 'foxhole')) throw new ApiError('forbidden');
        if (v.start < now - 36e5 || v.start > now + 366 * 864e5) throw new ApiError('event_date');
        x = { id: 'DE' + now.toString(36), src: 'site', status: 'scheduled', count: 0, img: '', rec: null, chan: '', createdAt: now, createdBy: me().email };
        E.list.push(x);
      }
      Object.assign(x, v, { updatedAt: now, game: p.game || evJeu(x) });
      return evPub(x);
    }
    case 'eventDelete': {
      const x = find(p.id);
      if (x.src !== 'site') throw new ApiError('event_discord');
      if (!evEdit(x, me())) throw new ApiError('forbidden');
      E.list = E.list.filter(o => o !== x); return true;
    }
    case 'eventGame': { const x = find(p.id); if (!isSite(me())) throw new ApiError('forbidden'); if (x.src !== 'discord') throw new ApiError('invalid_text'); x.game = p.game; return evPub(x); }
    case 'eventSync': if (!mesJeux(me(), true).length) throw new ApiError('forbidden'); E.syncAt = now; return list();
  }
  throw new ApiError('unknown_action');
}

const botFocusOut = () => ({ list: M.botFocus || [
  { c: 'Cloth', n: ['Bmat', 'Bmat', '基础材料'], big: false },
  { c: 'LightArtilleryAmmo', n: ['120mm shells', 'Obus 120 mm', '120mm 炮弹'], big: false },
  { c: 'HeavyArtilleryAmmo', n: ['150mm shells', 'Obus 150 mm', '150mm 炮弹'], big: false },
  { c: 'SoldierSupplies', n: ['Soldier Supplies', 'Fournitures de Soldat', '士兵补给'], big: false },
  { c: M.war.faction === 'C' ? 'TruckC' : 'TruckW', n: ['Trucks', 'Camions', '卡车'], big: true },
  { c: 'FlatbedTruck', n: ['Flatbeds', 'Flatbeds', '平板卡车'], big: true }], def: !M.botFocus, max: 10 });

async function mock(a, p) {
  const now = Date.now();
  if (/^(guilde|jeu|role|site)([A-Z]|$)/.test(a)) { const out = guildeMock(a, p, now); save(); return wait(out); }
  if (String(a).startsWith('event')) { const out = eventMock(a, p, now); save(); return wait(out); }
  if (String(a).startsWith('mot')) { const out = motMock(a, p); save(); return wait(out); }
  if (!OUVERT.includes(a) && !fox(me())) throw new ApiError('forbidden');
  if (String(a).startsWith('stock')) { const out = stockMock(a, p, now); save(); return wait(out); }
  if (String(a).startsWith('todo')) { const out = todoMock(a, p, now); save(); return wait(out); }
  if (String(a).startsWith('order')) { const out = orderMock(a, p, now); save(); return wait(out); }
  if (String(a).startsWith('tech')) { const out = techMock(a, p, now); save(); return wait(out); }
  if (ADMIN.includes(a) && !admin()) throw new ApiError('forbidden');
  let out;
  switch (a) {
    // now : « J'ai reçu le rôle » ; la démo fait comme si un admin venait de le donner
    case 'me': if (p.now) { M.asks.filter(d => d.e === me().email && d.s === 'attente').forEach(d => donner(me(), d.g)); } out = pubMe(me()); break;
    case 'boot': out = { user: pubMe(me()), list: fox(me()) ? listOut(now) : null, api: 2 }; break;
    case 'logout': out = true; break;
    case 'list': out = listOut(now, p.v); break;
    case 'history': out = { now, war: M.war, rows: M.hist.filter(r => r[9] === M.war.n) }; break;
    case 'update': out = pub(apply(find(p.id), vals(p), now)); break;
    case 'link': {
      if (!LINKS.includes(p.type)) throw new ApiError('invalid_type');
      const v = vals(p);
      if (!v.hasM || !v.hasC) throw new ApiError('no_change');
      const key = str(p.apiKey, 3, 120);
      let s = M.structures.find(x => x.apiKey === key);
      if (!s) {
        s = { id: 'D' + now.toString(36), type: p.type, name: str(p.name, 1, 60), note: '', region: p.region || '', x: Math.round(p.x), y: Math.round(p.y),
          msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: me().pseudo, range: null, apiKey: key };
        M.structures.push(s); log(s, 'create', null, null);
      }
      out = pub(apply(s, v, now)); break;
    }
    case 'create': {
      if (!(admin() ? TYPES : MAKE).includes(p.type)) throw new ApiError('invalid_type');
      const s = { id: 'D' + now.toString(36), type: p.type, name: str(p.name, 1, 60), note: str(p.note, 0, 500), region: p.region || '',
        x: Math.round(p.x), y: Math.round(p.y), msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: me().pseudo,
        range: p.type === 'tunnel' ? (p.range === undefined || p.range === '' ? 100 : Math.round(num(p.range, 0, 100))) : null, apiKey: '', by: me().email };
      M.structures.push(s); log(s, 'create', null, null); out = pub(s); break;
    }
    case 'edit': {
      const s = own(find(p.id)); s.name = str(p.name, 1, 60); s.note = str(p.note, 0, 500); if ((admin() ? TYPES : MAKE).includes(p.type) && !s.apiKey) s.type = p.type;
      s.range = s.type === 'tunnel' ? (p.range === undefined ? (s.range ?? 100) : Math.round(num(p.range, 0, 100))) : null;
      log(s, 'edit', null, null); out = pub(s); break;
    }
    case 'pointCreate': {
      if (p.kind === 'api' && M.points.some(x => x.apiKey === p.apiKey)) throw new ApiError('duplicate');
      const q = { id: 'DP' + now.toString(36), kind: p.kind, name: str(p.name, p.kind === 'reserve' ? 1 : 0, 60), note: str(p.note, 0, 500), region: p.region || '',
        x: Math.round(p.x), y: Math.round(p.y), color: p.color || '', apiKey: p.apiKey || '', reserve: p.kind === 'reserve' ? true : !!p.reserve, createdAt: now, createdBy: me().pseudo };
      M.points.push(q); out = q; break;
    }
    case 'pointEdit': {
      const q = M.points.find(x => x.id === p.id); if (!q) throw new ApiError('not_found');
      ['name', 'note', 'color'].forEach(k => { if (p[k] !== undefined) q[k] = p[k]; });
      if (p.reserve !== undefined && q.kind === 'api') q.reserve = !!p.reserve;
      if (p.x !== undefined) { q.x = Math.round(p.x); q.y = Math.round(p.y); q.region = p.region || ''; }
      out = q; break;
    }
    case 'pointDelete': M.points = M.points.filter(x => x.id !== p.id); out = true; break;
    case 'move': {   // une structure (id) ou plusieurs (ids), tout ou rien
      const list = (Array.isArray(p.ids) ? p.ids : [p.id]).map(id => { const s = own(find(id)); if (s.apiKey) throw new ApiError('forbidden'); return s; });
      list.forEach(s => { s.x = Math.round(p.x); s.y = Math.round(p.y); s.region = p.region || ''; log(s, 'move', null, null); });
      out = Array.isArray(p.ids) ? list.map(pub) : pub(list[0]); break;
    }
    case 'delete': { const s = own(find(p.id)); M.structures = M.structures.filter(x => x !== s); log(s, 'delete', null, null); out = true; break; }
    case 'users': out = M.users.filter(x => (x.role === 'blocked' ? isSite(me()) : x.role !== 'pending' || dRoles(x).some(r => D_RANK[r]))).map(aview); break;
    case 'setRole': {
      if (!['member', 'admin', 'refused', 'blocked'].includes(p.role)) throw new ApiError('invalid_text');
      const u = M.users.find(x => uid(x) === p.id); if (!u) throw new ApiError('not_found');
      if (u === me()) throw new ApiError('self');
      if (u === M.users[0]) throw new ApiError('owner');
      if (aview(u).auto) throw new ApiError('auto_admin');
      const r = p.role === 'blocked' && !isSite(me()) ? 'refused' : p.role;
      if (u.role === 'blocked' && !isSite(me())) throw new ApiError('forbidden');
      u.role = r === 'refused' ? 'pending' : r; u.refused = r === 'refused'; out = aview(u); break;
    }
    case 'warStart': {
      if (M.war.active) throw new ApiError('war_active');
      if (p.faction && !['W', 'C'].includes(p.faction)) throw new ApiError('invalid_text');
      M.war = { n: Math.round(num(p.n, 1, 1e6)), active: true, start: now, faction: p.faction || M.war.faction || 'W' }; out = M.war; break;
    }
    case 'setFaction': { if (!['W', 'C'].includes(p.faction)) throw new ApiError('invalid_text'); M.war.faction = p.faction; out = M.war; break; }
    // objets mis en avant par le bot Discord (/stock) : même liste par défaut que le script
    case 'botFocus': out = botFocusOut(); break;
    case 'botFocusSave': {
      if (p.reset) M.botFocus = null;
      else {
        if (!Array.isArray(p.list) || p.list.length > 10) throw new ApiError('invalid_text');
        const seen = new Set();
        M.botFocus = p.list.map(x => {
          const c = String((x && x.c) || '');
          if (!/^[A-Za-z0-9_]{1,60}$/.test(c) || seen.has(c)) throw new ApiError('invalid_text');
          seen.add(c);
          return { c, n: [0, 1, 2].map(i => String((x.n && x.n[i]) || c).slice(0, 80)), big: !!x.big };
        });
      }
      out = botFocusOut(); break;
    }
    case 'warEnd': {
      if (!M.war.active) throw new ApiError('war_inactive');
      M.structures = []; M.hist = []; M.points = []; M.war.active = false; out = M.war;
      if (M.stock) { M.stock.piles = []; M.stock.journal = []; M.stock.hexes = []; } // stockpiles archivés puis vidés, objectifs gardés
      if (M.todo) { M.todo.lists = []; M.todo.vals = []; }        // todolists archivées puis vidées
      if (M.orders) M.orders.list = [];                           // commandes Facilities archivées puis vidées
      if (M.tech) { M.tech.rows = []; M.tech.tiers = []; }        // relevés tech et arbre de la guerre archivés puis vidés
      break;
    }
    default: throw new ApiError('unknown_action');
  }
  save();
  return wait(out);
}
