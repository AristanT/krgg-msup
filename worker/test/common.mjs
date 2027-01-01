// Banc de test : réglages communs (comptes, guerre, réseau simulé : data/map.json, API Foxhole, script Google, Worker).
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gas, clock, FakeDate } from './gas.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/map.json'), 'utf8'));
export const MOTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/mots.json'), 'utf8'));
export const WAR = 'https://war-service-live.foxholeservices.com/api';
export const SITE = 'https://aristant.github.io/krgg-msup/';
export const LOGI_URL = 'https://krgg-api.corentin210698c.workers.dev';
export const SELF = 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec'; // script publié (LOGI_SELF de Code.gs)
export const KEY = 'cle-de-test-logistique';
export const OWNER = 'd:882630896421863524';

// session au format du script (login_ de Code.gs : 64 chiffres hexadécimaux), une par numéro
export const sess = n => 'c0de'.repeat(15) + String(n).padStart(4, '0');

// comptes de test : session, clé, pseudo, rôle enregistré
export const USERS = {
  ari: [sess(1), OWNER, 'Ari', 'admin'],
  kae: [sess(2), 'd:1001', 'Kaelen', 'admin'],
  vosk: [sess(3), 'd:1002', 'Vosk', 'member'],
  mira: [sess(4), 'd:1003', 'Mira', 'member'],
  rec: [sess(5), 'd:1004', 'Recrue_42', 'pending'],
  ban: [sess(6), 'd:1005', 'Banni', 'blocked'],
  old: [sess(7), 'vieux@example.com', 'Ancien', 'member'] // ancien compte Google : session refusée (auth)
};

// API Foxhole simulée : 3 lieux « Major » (et un mineur) par hexagone ; Callahan's Passage ne répond pas (ville : celle de l'export)
export const DOWN = new Set(['CallahansPassageHex']);
export function warApi(url) {
  if (url === WAR + '/worldconquest/maps') return MAP.regions.map(r => r.id);
  const m = url.match(/\/worldconquest\/maps\/([^/]+)\/static$/);
  if (!m) return null;
  if (DOWN.has(m[1])) return null;
  const r = MAP.regions.find(x => x.id === m[1]);
  if (!r) return null;
  const n = r.name;
  return { regionId: 1, mapTextItems: [
    { text: n + ' Nord', x: 0.25, y: 0.3, mapMarkerType: 'Major' }, { text: ' ' + n + ' Est ', x: 0.72, y: 0.36, mapMarkerType: 'Major' },
    { text: n + ' Sud', x: 0.5, y: 0.78, mapMarkerType: 'Major' }, { text: 'Hameau', x: 0.5, y: 0.5, mapMarkerType: 'Minor' }, { text: '', x: 0.1, y: 0.1, mapMarkerType: 'Major' }
  ] };
}

// commandes du serveur Discord simulées (commandes.js), avec les refus de Discord : nom ou longueur interdits, et nom (traduit ou non) déjà pris au même
// étage ; traductions rendues seulement à la demande (with_localizations), champs vides à null. Rend [code, réponse]
export function commandesDiscord(L = []) {
  const NOM = /^[-_\p{Ll}\p{Lo}\p{N}]{1,32}$/u, non = m => { throw new Error(m); };
  const etage = l => {
    const noms = l.map(x => x.name), langues = new Set(l.flatMap(x => Object.keys(x.name_localizations || {}))); if (l.length > 25 || new Set(noms).size < noms.length) non('doublon');
    for (const g of langues) { const t = l.map(x => (x.name_localizations || {})[g]).filter(Boolean); if (new Set(t).size < t.length || l.some(x => { const v = (x.name_localizations || {})[g]; return v && v !== x.name && noms.includes(v); })) non('nom traduit déjà pris : ' + g); }
    l.forEach(x => { for (const n of [x.name, ...Object.values(x.name_localizations || {})]) if (!NOM.test(n)) non('nom ' + n); for (const d of [x.description, ...Object.values(x.description_localizations || {})]) if (!d || d.length > 100) non('description ' + d);
      for (const c of x.choices || []) for (const n of [c.name, ...Object.values(c.name_localizations || {})]) if (!n || n.length > 100) non('choix ' + n); const o = x.options || []; if (o.findIndex(y => !y.required) >= 0 && o.slice(o.findIndex(y => !y.required)).some(y => y.required)) non('option obligatoire après une facultative'); etage(o); });
  };
  const rendu = (x, tr) => ({ ...x, name_localizations: tr ? x.name_localizations || null : undefined, description_localizations: tr ? x.description_localizations || null : undefined, ...(x.options ? { options: x.options.map(o => rendu(o, tr)) } : {}) });
  return { L, rep(m, url, body) {
    const id = (/\/commands\/(\w+)$/.exec(url.split('?')[0]) || [])[1], tr = /with_localizations=true/.test(url);
    if (m === 'GET') return [200, L.map(x => rendu(x, tr))];
    const k = id ? L.findIndex(x => x.id === id) : L.findIndex(x => x.name === body.name); if (id && k < 0) return [404, { code: 10063 }];
    const x = JSON.parse(JSON.stringify({ default_member_permissions: null, ...(id ? L[k] : {}), ...body, id: k < 0 ? 'c' + (L.length + 1) : L[k].id }));
    try { etage([...L.filter((y, j) => j !== k), x]); } catch (e) { return [400, { code: 50035, message: e.message }]; }
    if (k < 0) L.push(x); else L[k] = x; return [k < 0 ? 201 : 200, rendu(x, true)];
  } };
}

// réseau du script Google simulé (UrlFetchApp) ; pushes vers le Worker gardés dans S.pushes
export function fetchSync(url, o, S) {
  if (url === SITE + 'data/map.json') return { code: 200, body: MAP };
  if (url === SITE + 'data/mots.json') return { code: 200, body: MOTS };
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? { code: 200, body: r } : null; }
  if (url === LOGI_URL + '/google') { S.pushes.push(JSON.parse(o.payload)); return { code: 200, body: { ok: true, data: {} } }; }
  return null; // Discord et le reste : injoignables (le banc n'en a pas besoin)
}

const codeAt = rev => execSync(`git show ${rev}:apps-script/Code.gs`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
// codeOld : script d'avant Cloudflare (logistique dans le Sheet) ; codeLogi : dernier script avec l'ancienne logistique et la bascule
// (exportLogistique, logiRetour, date de bascule LOGI_ON), retirés de Code.gs le 22 décembre 2026
export function codeOld() { return process.env.OLD_GS ? fs.readFileSync(process.env.OLD_GS, 'utf8') : codeAt('18acb65'); }
export function codeLogi() { return codeAt('5935d8a'); }
export function codeNew() { return fs.readFileSync(path.join(ROOT, 'apps-script/Code.gs'), 'utf8'); }

// script Google prêt : onglets, Sheet des stockpiles, comptes, guerre 143 en cours (Warden), sessions des comptes de test
// opt.fetch : réseau du script (par défaut fetchSync) ; opt.onLock : appelé pendant l'attente du verrou ; opt.slides : service Slides (voir gas.mjs)
export function makeGoogle(code, label, withKey = true, opt = {}) {
  const G = gas(code, { fetchSync: opt.fetch || fetchSync, label, onLock: opt.onLock, slides: !!opt.slides });
  G.run('setup');
  if (G.has('stockSetup')) G.run('stockSetup'); // Sheet des stockpiles : anciens scripts seulement
  const us = G.main.getSheetByName('Utilisateurs');
  us.rows = [us.rows[0]];
  Object.values(USERS).forEach(([sid, key, pseudo, role]) => {
    // compte en attente : il a un grade Foxhole (Caporal), sinon il n'attendrait rien
    us.rows.push([key, pseudo, role, new FakeDate(clock.get() - 30 * 864e5), new FakeDate(clock.get() - 864e5), pseudo.toLowerCase(), '', '', role === 'pending' ? '["880541370920620112"]' : '[]', '', '', new FakeDate(clock.get())]);
    G.S.props.set('s_' + sid, JSON.stringify({ e: key, x: clock.get() + 30 * 864e5 }));
  });
  const cf = G.main.getSheetByName('Config');
  cf.rows = [cf.rows[0], ['guerre', 143], ['guerre_active', true], ['guerre_debut', new FakeDate(clock.get() - 5 * 864e5)], ['faction', 'W']];
  G.S.props.set('UID_SALT', 'sel-de-test'); // identifiants opaques des comptes (vue admin) identiques dans les 3 scripts
  if (withKey) G.S.props.set('LOGI_KEY', KEY);
  G.S.cache.clear();
  return G;
}

// profils Discord « frais » (le banc ne joint pas Discord) : relus il y a moins de 2 h
export function freshen(G) {
  const us = G.main.getSheetByName('Utilisateurs');
  us.rows.slice(1).forEach(r => { r[11] = new FakeDate(clock.get()); });
  G.S.cache.clear();
}

// réponse du nouveau script sans ce que l'ancien n'a pas : étiquette GAME MASTER de la page Admin (gm, 28/12/2026, banc admin.mjs) et site de toute
// la guilde (30/12/2026, banc acces.mjs) : accès aux jeux et admin du site d'un compte (games, site, refused), type et état de chaque jeu (jeux, 31/12/2026), jeu et droits d'un évènement
// (game, edit, can, resync)
const NEUF = new Set(['gm', 'games', 'jeux', 'site', 'refused', 'game', 'edit', 'can', 'resync']);
export function sansGm(r) {
  const nu = v => Array.isArray(v) ? v.map(nu) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !NEUF.has(k)).map(([k, x]) => [k, nu(x)])) : v;
  return r && r.ok && r.data ? { ...r, data: nu(r.data) } : r;
}

// comparaison profonde (ordre des clés ignoré) : liste des écarts « chemin : a ≠ b »
export function diff(a, b, p = '', out = []) {
  if (out.length > 20) return out;
  if (a === b) return out;
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { out.push(`${p || '.'} : ${JSON.stringify(a)?.slice(0, 160)} ≠ ${JSON.stringify(b)?.slice(0, 160)}`); return out; }
  if (Array.isArray(a) !== Array.isArray(b)) { out.push(`${p} : tableau ≠ objet`); return out; }
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(`${p}.length : ${a.length} ≠ ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${p}[${i}]`, out);
    return out;
  }
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  ks.forEach(k => { if (!(k in a)) out.push(`${p}.${k} : absent ≠ ${JSON.stringify(b[k])?.slice(0, 80)}`); else if (!(k in b)) out.push(`${p}.${k} : ${JSON.stringify(a[k])?.slice(0, 80)} ≠ absent`); else diff(a[k], b[k], `${p}.${k}`, out); });
  return out;
}
