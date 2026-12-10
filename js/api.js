import { CONFIG } from './config.js';

export class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
export const isMock = () => CONFIG.MOCK;
export const session = {
  get: () => localStorage.getItem('krgg.session'),
  set: s => localStorage.setItem('krgg.session', s),
  clear: () => localStorage.removeItem('krgg.session')
};

export async function call(action, p = {}) {
  if (CONFIG.MOCK) return mock(action, p);
  let r;
  try {
    r = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify({ action, session: session.get(), ...p }) });
  } catch (e) { throw new ApiError('network'); }
  if (!r.ok) throw new ApiError('network');
  let j;
  try { j = await r.json(); } catch (e) { throw new ApiError('network'); }
  if (!j.ok) throw new ApiError(j.error || 'other');
  return j.data;
}

/* ---------- Démo locale : mêmes règles que le script Google ---------- */
const KEY = 'krgg.demo.v3';
let M = null;
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];
const MAKE = ['tunnel', 'bunker', 'encampment'];
const DEMO_MEMBER = new URLSearchParams(location.search).get('demo') === 'member'; // ?demo=member : vue d'un membre

export function initMock(meta) {
  try { M = JSON.parse(localStorage.getItem(KEY)); } catch (e) { M = null; }
  if (M && M.v === 3) return;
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
    ['tunnel', 'Tunnel de la côte', 'Clanshead Valley', -100, 150, 1100, 30, 10, '']
  ];
  const people = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley'];
  M = { v: 3, war: { n: 120, active: true, start: now - 6 * 24 * H }, structures: [], hist: [], points: [],
    users: [
      { email: 'ari@example.com', pseudo: 'Ari', role: 'admin', createdAt: now - 40 * 24 * H, lastSeen: now },
      { email: 'kaelen@example.com', pseudo: 'Kaelen', role: 'admin', createdAt: now - 30 * 24 * H, lastSeen: now - 2 * H },
      { email: 'vosk@example.com', pseudo: 'Vosk', role: 'member', createdAt: now - 20 * 24 * H, lastSeen: now - 5 * H },
      { email: 'mira@example.com', pseudo: 'Mira', role: 'member', createdAt: now - 18 * 24 * H, lastSeen: now - 26 * H },
      { email: 'dunmore@example.com', pseudo: 'Dunmore', role: 'member', createdAt: now - 9 * 24 * H, lastSeen: now - 3 * 24 * H },
      { email: 'hadley@example.com', pseudo: 'Hadley', role: 'member', createdAt: now - 4 * 24 * H, lastSeen: now - 50 * H },
      { email: 'nouvelle.recrue@example.com', pseudo: 'Recrue_42', role: 'pending', createdAt: now - 3 * H, lastSeen: now - 3 * H }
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
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const est = (s, now) => (!s.updatedAt || !s.conso) ? s.msup : Math.max(0, s.msup - s.conso * (now - s.updatedAt) / 36e5);
const find = id => { const s = M.structures.find(x => x.id === id); if (!s) throw new ApiError('not_found'); return s; };
const me = () => M.users[DEMO_MEMBER ? 2 : 0];
const admin = () => me().role === 'admin';
// comme le script : by = e-mail de qui a posé la structure, jamais renvoyé ; mine = structure gérée par ce membre
const pub = s => { const { by, ...o } = s; return { ...o, mine: !s.apiKey && by === me().email }; };
const own = s => { if (!admin() && (s.apiKey || s.by !== me().email)) throw new ApiError('forbidden'); return s; };
const ADMIN = ['users', 'setRole', 'pointCreate', 'pointEdit', 'pointDelete', 'warStart', 'warEnd'];
// vue admin d'un utilisateur, sans e-mail (le premier compte joue le propriétaire)
const uid = u => Array.from(u.email).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0').repeat(3).slice(0, 20);
const aview = u => ({ id: uid(u), pseudo: u.pseudo, role: u.role, createdAt: u.createdAt, lastSeen: u.lastSeen, self: u === me(), owner: u === M.users[0] });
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

async function mock(a, p) {
  const now = Date.now();
  if ((ADMIN.includes(a) || (a === 'setPseudo' && p.id)) && !admin()) throw new ApiError('forbidden');
  let out;
  switch (a) {
    case 'me': out = me(); break;
    case 'logout': out = true; break;
    case 'list': out = { now, war: M.war, structures: M.structures.map(pub), recent: M.hist.slice(-15).reverse(), points: M.points }; break;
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
    case 'move': { const s = own(find(p.id)); if (s.apiKey) throw new ApiError('forbidden'); s.x = Math.round(p.x); s.y = Math.round(p.y); s.region = p.region || ''; log(s, 'move', null, null); out = pub(s); break; }
    case 'delete': { const s = own(find(p.id)); M.structures = M.structures.filter(x => x !== s); log(s, 'delete', null, null); out = true; break; }
    case 'users': out = M.users.map(aview); break;
    case 'setRole': {
      const u = M.users.find(x => uid(x) === p.id); if (!u) throw new ApiError('not_found');
      if (u === me()) throw new ApiError('self');
      if (u === M.users[0]) throw new ApiError('owner');
      u.role = p.role; out = aview(u); break;
    }
    case 'setPseudo': { const u = p.id ? M.users.find(x => uid(x) === p.id) : me(); if (!u) throw new ApiError('not_found'); u.pseudo = str(p.pseudo, 2, 32); out = p.id ? aview(u) : u; break; }
    case 'warStart': { if (M.war.active) throw new ApiError('war_active'); M.war = { n: Math.round(num(p.n, 1, 1e6)), active: true, start: now }; out = M.war; break; }
    case 'warEnd': { if (!M.war.active) throw new ApiError('war_inactive'); M.structures = []; M.hist = []; M.points = []; M.war.active = false; out = M.war; break; }
    default: throw new ApiError('unknown_action');
  }
  save();
  return wait(out);
}
