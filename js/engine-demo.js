// Carte Engine Room : démo locale (?demo), mêmes règles que le Worker (worker/src/engine.js) : droits, niveau, Plein,
// carburant changé, conso, fusion, dépôts, version de la liste, journal. Données fictives gardées dans le navigateur (krgg.demo.er.v1).
import * as EC from './engcalc.js';

const KEY = 'krgg.demo.er.v1';
const ME = new URLSearchParams(location.search).get('demo') === 'member' ? { pseudo: 'Vosk', admin: false } : { pseudo: 'Ari', admin: true };
let M = null, D = null;

class DemoError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new DemoError(code); };
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const round = (v, k = 100) => Math.round(v * k) / k;

async function data() {
  if (!D) D = await (await fetch('data/engine.json')).json();
  return D;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { /* stockage plein */ } }
function seed(meta) {
  try { M = JSON.parse(localStorage.getItem(KEY)); } catch (e) { M = null; }
  if (M && M.v === 1) return;
  const now = Date.now(), H = 36e5, reg = n => meta.regions.find(r => r.name === n) || meta.regions[0];
  const people = ['Ari', 'Kaelen', 'Vosk', 'Mira', 'Dunmore', 'Hadley'];
  // nom, région, décalage x, y, carburant, niveau, heures depuis la saisie, contenu, posée par
  const list = [
    ['ER pattern nord', 'Deadlands', -330, -230, 'diesel', 100, 30, { obs: 1, gar: 4 }, 'Ari'],
    ['ER pattern sud', 'Deadlands', -330, -230, 'diesel', 60, 50, { gar: 6, radar: 1 }, 'Vosk'],
    ['ER de la colline', 'Deadlands', 470, 150, 'petrol', 35, 20, { obs: 2, gar: 3 }, 'Kaelen'],
    ['ER de la gare', "Callahan's Passage", 300, -90, 'diesel', 4, 6, { obs: 2, radar: 2, gar: 5 }, 'Mira'],
    ['ER Storm Cannon', 'Marban Hollow', 160, 120, 'coal', 200, 10, { s: { storm: [6, 270] } }, 'Ari'],
    ['ER Centre de renseignement', 'Westgate', -140, 90, 'diesel', 90, 4, { obs: 1, s: { ic: [3, 90] } }, 'Kaelen'],
    ['ER réseau électrique', 'Westgate', -100, 40, 'grid', 0, 2, { obs: 2, radar: 1 }, 'Ari'],
    ['ER ligne est', 'Weathered Expanse', -180, 150, 'diesel', 0, 0, { gar: 4 }, 'Dunmore'],
    ['ER du port', 'Stonecradle', 170, 290, 'petrol', 100, 70, { gar: 2 }, 'Hadley'],
    ['ER des falaises', 'Basin Sionnach', -210, 330, 'diesel', 2.5, 3, { obs: 3, gar: 2 }, 'Vosk']
  ];
  M = { v: 1, ver: 1, eng: [], pts: [], log: [] };
  list.forEach((x, i) => {
    const r = reg(x[1]);
    M.eng.push({ id: 'DE' + i, name: x[0], note: i === 0 ? 'Entrée par la tranchée ouest' : '', region: x[1], x: Math.round(r.cx + x[2]), y: Math.round(r.cy + x[3]), fuel: x[4],
      level: x[5], load: EC.cleanLoad(x[7]), manual: null, updatedAt: x[6] || x[4] === 'grid' ? now - x[6] * H : 0, updatedBy: x[6] || x[4] === 'grid' ? people[i % 6] : '',
      createdAt: now - 8 * 24 * H, createdBy: x[8] });
  });
  [['Dépôt diesel du régiment', 'Deadlands', 560, -300, 'Caisses de 100 L, prendre 2 bidons max'], ['Stock charbon', 'Marban Hollow', 60, 40, '']].forEach((p, i) => {
    const r = reg(p[1]);
    M.pts.push({ id: 'DF' + i, name: p[0], note: p[4], region: p[1], x: Math.round(r.cx + p[2]), y: Math.round(r.cy + p[3]), createdAt: now - 5 * 24 * H, createdBy: 'Ari' });
  });
  // journal : pleins et niveaux des 13 derniers jours
  let t = now - 13 * 24 * H, k = 0;
  while (t < now - 2 * H) {
    const e = M.eng[k % M.eng.length];
    if (e.fuel !== 'grid') {
      const cap = e.fuel === 'coal' ? 200 : 100, before = (k * 37) % cap, full = k % 3 !== 0, level = full ? cap : Math.min(cap, before + 40);
      M.log.push([t, people[(k * 7 + 3) % 6], e.id, e.name, full ? 'full' : 'level', before, level, 1, level - before, 143, e.fuel]);
    }
    t += (3 + (k * 13) % 9) * H; k++;
  }
  save();
}
const own = e => { if (!ME.admin && e.createdBy !== ME.pseudo) fail('forbidden'); return e; };
const pub = e => ({ ...e, mine: e.createdBy === ME.pseudo });
const find = id => M.eng.find(e => e.id === String(id)) || fail('not_found');
const bump = () => { M.ver++; save(); };
function log(e, act, before, added) {
  M.log.push([Date.now(), ME.pseudo, e.id, e.name, act, before === null ? null : round(before), round(e.level), round(EC.rpRate(D, e), 1000), added === null ? null : round(added), 143, e.fuel]);
}
const num = (v, min, max) => { const n = Number(String(v).replace(',', '.')); if (!isFinite(n) || n < min || n > max) fail('invalid_number'); return n; };
const str = (v, min, max) => { const s = String(v ?? '').trim(); if (s.length < min || s.length > max) fail('invalid_text'); return s; };
const fuelOf = v => EC.FUELS.includes(v) ? v : fail('invalid_type');
const hasLevel = p => !!p.full || (p.level !== undefined && p.level !== null && p.level !== '');
const levelOf = (fuel, p) => fuel === 'grid' ? 0 : p.full ? EC.capOf(D, fuel) : round(num(p.level, 0, EC.capOf(D, fuel)));

export async function mock(a, p, c) {
  await data();
  seed(c.meta);
  const now = Date.now();
  switch (a) {
    case 'erList': {
      const v = String(M.ver), out = { now, war: { n: 143, active: true, start: now - 6 * 864e5, faction: 'W' }, v, admin: ME.admin };
      if (p.v && p.v === v) return wait({ ...out, same: true });
      return wait({ ...out, eng: M.eng.map(pub), pts: M.pts, recent: M.log.slice(-15).reverse() });
    }
    case 'erHistory': return wait({ now, war: { n: 143 }, rows: M.log });
    case 'erCreate': {
      const fuel = fuelOf(p.fuel), e = { id: 'DE' + now.toString(36), name: str(p.name, 1, 60), note: str(p.note, 0, 500), region: str(p.region, 0, 60),
        x: Math.round(num(p.x, 0, 1e6)), y: Math.round(num(p.y, 0, 1e6)), fuel, level: 0, load: EC.cleanLoad(p.load), manual: null, updatedAt: 0, updatedBy: '',
        createdAt: now, createdBy: ME.pseudo };
      M.eng.push(e); log({ ...e, level: 0 }, 'create', null, null);
      if (fuel === 'grid' || hasLevel(p)) { e.level = levelOf(fuel, p); e.updatedAt = now; e.updatedBy = ME.pseudo; if (fuel !== 'grid') log(e, p.full ? 'full' : 'level', null, null); }
      bump(); return wait(pub(e));
    }
    case 'erLevel': {
      const e = find(p.id), fuel = p.fuel ? fuelOf(p.fuel) : null;
      if (!hasLevel(p) && fuel !== 'grid') fail('no_change');
      const changed = fuel !== null && fuel !== e.fuel, known = e.updatedAt > 0 && !changed, before = EC.estLevel(D, e, now);
      if (changed) { e.fuel = fuel; log(e, 'conso', null, null); }
      e.level = levelOf(e.fuel, p); e.updatedAt = now; e.updatedBy = ME.pseudo;
      if (e.fuel !== 'grid') log(e, p.full ? 'full' : 'level', known ? before : null, changed ? e.level : EC.addedOf(before, e.level, known));
      bump(); return wait(pub(e));
    }
    case 'erConso': {
      const e = find(p.id);
      if (p.load === undefined && p.manual === undefined) fail('no_change');
      const before = EC.estLevel(D, e, now);
      if (p.load !== undefined) e.load = EC.cleanLoad(p.load);
      if (p.manual !== undefined) e.manual = p.manual === '' || p.manual === null ? null : round(num(p.manual, 0, EC.MAX_MANUAL), 1000);
      if (e.updatedAt && e.fuel !== 'grid') { e.level = round(before); e.updatedAt = now; }
      log(e, 'conso', null, null); bump(); return wait(pub(e));
    }
    case 'erEdit': {
      const e = own(find(p.id));
      e.name = str(p.name, 1, 60); e.note = str(p.note, 0, 500);
      log(e, 'edit', null, null); bump(); return wait(pub(e));
    }
    case 'erMove': {
      const ids = Array.isArray(p.ids) ? [...new Set(p.ids.map(String))] : [String(p.id)];
      const list = ids.map(find).map(own), x = Math.round(num(p.x, 0, 1e6)), y = Math.round(num(p.y, 0, 1e6)), region = str(p.region, 0, 60);
      list.forEach(e => { e.x = x; e.y = y; e.region = region; log(e, 'move', null, null); });
      bump(); return wait(Array.isArray(p.ids) ? list.map(pub) : pub(list[0]));
    }
    case 'erDelete': {
      const e = own(find(p.id));
      M.eng = M.eng.filter(x => x !== e); log(e, 'delete', null, null); bump(); return wait(true);
    }
  }
  if (!ME.admin) fail('forbidden');
  switch (a) {
    case 'erPtCreate': {
      const q = { id: 'DF' + now.toString(36), name: str(p.name, 1, 60), note: str(p.note, 0, 500), region: str(p.region, 0, 60), x: Math.round(num(p.x, 0, 1e6)), y: Math.round(num(p.y, 0, 1e6)), createdAt: now, createdBy: ME.pseudo };
      M.pts.push(q); bump(); return wait(q);
    }
    case 'erPtEdit': {
      const q = M.pts.find(x => x.id === p.id) || fail('not_found');
      if (p.name !== undefined) q.name = str(p.name, 1, 60);
      if (p.note !== undefined) q.note = str(p.note, 0, 500);
      if (p.x !== undefined && p.y !== undefined) { q.x = Math.round(num(p.x, 0, 1e6)); q.y = Math.round(num(p.y, 0, 1e6)); q.region = str(p.region, 0, 60); }
      bump(); return wait(q);
    }
    case 'erPtDelete': {
      if (!M.pts.some(x => x.id === p.id)) fail('not_found');
      M.pts = M.pts.filter(x => x.id !== p.id); bump(); return wait(true);
    }
  }
  fail('unknown_action');
}
