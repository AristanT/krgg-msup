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
const KEY = 'krgg.demo.v1';
let M = null;
const TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse'];

export function initMock(meta) {
  try { M = JSON.parse(localStorage.getItem(KEY)); } catch (e) { M = null; }
  if (M && M.v === 1) return;
  const now = Date.now(), H = 36e5;
  const reg = n => meta.regions.find(r => r.name === n);
  const seed = [
    ['tunnel', 'Tunnel du pont nord', 'Deadlands', -380, -260, 620, 21, 3, 'Entrée côté ouest'],
    ['bunker', 'Bunker de la colline', 'Deadlands', 420, 180, 2400, 18, 1, ''],
    ['tunnel', 'Tunnel de la voie ferrée', "Callahan's Passage", -150, 340, 410, 24, 6, ''],
    ['townhall', 'Hôtel de ville principal', "Callahan's Passage", 260, -120, 3600, 32, 2, ''],
    ['relic', 'Relique du lac', 'Marban Hollow', 120, 90, 180, 26, 4, 'Prioritaire'],
    ['encampment', 'Campement de la forêt', 'Viper Pit', -300, 200, 950, 19, 5, ''],
    ['safehouse', 'Safe house du col', 'Howl County', 200, -260, 1300, 25, 9, ''],
    ['tunnel', 'Tunnel du barrage', 'Reaching Trail', 60, -340, 0, 20, 40, ''],
    ['bunker', 'Ligne de défense est', 'Weathered Expanse', -220, 120, 780, 31, 2, ''],
    ['tunnel', 'Tunnel du port', 'Stonecradle', 140, 260, 1900, 22, 7, ''],
    ['bunker', 'Bunker du carrefour', 'Mooring County', -60, -90, 520, 27, 1, ''],
    ['relic', 'Relique des falaises', 'Basin Sionnach', -240, 300, 2800, 20, 12, ''],
    ['encampment', 'Avant-poste du fleuve', 'Linn of Mercy', 300, -200, 330, 23, 3, ''],
    ['tunnel', 'Tunnel de la côte', 'Clanshead Valley', -100, 150, 1100, 30, 10, '']
  ];
  const people = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley'];
  M = { v: 1, war: { n: 120, active: true, start: now - 6 * 24 * H }, structures: [], hist: [],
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
      msup: s[5], conso: s[6], updatedAt: now - s[7] * H, updatedBy: people[i % people.length], createdAt: now - 6 * 24 * H, createdBy: 'Ari' };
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
  save();
}
function save() { localStorage.setItem(KEY, JSON.stringify(M)); }
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const est = (s, now) => (!s.updatedAt || !s.conso) ? s.msup : Math.max(0, s.msup - s.conso * (now - s.updatedAt) / 36e5);
const find = id => { const s = M.structures.find(x => x.id === id); if (!s) throw new ApiError('not_found'); return s; };
const me = () => M.users[0];
function log(s, action, before, added) { M.hist.push([Date.now(), me().pseudo, s.id, s.name, action, before, s.msup, s.conso, added, M.war.n]); }
function num(v, min, max) { const n = Number(String(v).replace(',', '.')); if (!isFinite(n) || n < min || n > max) throw new ApiError('invalid_number'); return n; }
function str(v, min, max) { const s = String(v ?? '').trim(); if (s.length < min || s.length > max) throw new ApiError('invalid_text'); return s; }

async function mock(a, p) {
  const now = Date.now();
  let out;
  switch (a) {
    case 'me': out = me(); break;
    case 'logout': out = true; break;
    case 'list': out = { now, war: M.war, structures: M.structures, recent: M.hist.slice(-15).reverse() }; break;
    case 'history': out = { now, war: M.war, rows: M.hist.filter(r => r[9] === M.war.n) }; break;
    case 'update': {
      const hasM = p.msup !== undefined && p.msup !== '', hasC = p.conso !== undefined && p.conso !== '';
      if (!hasM && !hasC) throw new ApiError('no_change');
      const m = hasM ? num(p.msup, 0, 1e6) : 0, c = hasC ? num(p.conso, 0, 1e5) : 0;
      const s = find(p.id), known = s.updatedAt > 0, before = est(s, now);
      let added = null;
      if (hasM) { const d = m - before; if (known) added = d > Math.max(5, before * 0.02) ? Math.round(d) : 0; s.msup = Math.round(m); } else s.msup = Math.round(before);
      if (hasC) s.conso = Math.round(c * 10) / 10;
      s.updatedAt = now; s.updatedBy = me().pseudo;
      log(s, hasM ? 'stock' : 'conso', known ? Math.round(before) : null, added);
      out = s; break;
    }
    case 'create': {
      if (!TYPES.includes(p.type)) throw new ApiError('invalid_type');
      const s = { id: 'D' + now.toString(36), type: p.type, name: str(p.name, 1, 60), note: str(p.note, 0, 500), region: p.region || '',
        x: Math.round(p.x), y: Math.round(p.y), msup: 0, conso: 0, updatedAt: 0, updatedBy: '', createdAt: now, createdBy: me().pseudo };
      M.structures.push(s); log(s, 'create', null, null); out = s; break;
    }
    case 'edit': { const s = find(p.id); s.name = str(p.name, 1, 60); s.note = str(p.note, 0, 500); if (TYPES.includes(p.type)) s.type = p.type; log(s, 'edit', null, null); out = s; break; }
    case 'move': { const s = find(p.id); s.x = Math.round(p.x); s.y = Math.round(p.y); s.region = p.region || ''; log(s, 'move', null, null); out = s; break; }
    case 'delete': { const s = find(p.id); M.structures = M.structures.filter(x => x !== s); log(s, 'delete', null, null); out = true; break; }
    case 'users': out = M.users; break;
    case 'setRole': {
      if (p.email === me().email) throw new ApiError('self');
      const u = M.users.find(x => x.email === p.email); if (!u) throw new ApiError('not_found'); u.role = p.role; out = u; break;
    }
    case 'setPseudo': { const u = M.users.find(x => x.email === (p.email || me().email)); u.pseudo = str(p.pseudo, 2, 32); out = u; break; }
    case 'warStart': { if (M.war.active) throw new ApiError('war_active'); M.war = { n: Math.round(num(p.n, 1, 1e6)), active: true, start: now }; out = M.war; break; }
    case 'warEnd': { if (!M.war.active) throw new ApiError('war_inactive'); M.structures = []; M.hist = []; M.war.active = false; out = M.war; break; }
    default: throw new ApiError('unknown_action');
  }
  save();
  return wait(out);
}
