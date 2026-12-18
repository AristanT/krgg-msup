// Carte Engine Room (Worker krgg-api, demande d'Ari du 18 décembre 2026) : comme la carte MSUP, mais pour le carburant des
// Engine Rooms des bunkers. Chaque membre validé pose des Engine Rooms et gère les siennes, un admin les gère toutes ; tout
// membre saisit le niveau (ou « Plein »). Dépôts de carburant : posés par les admins (comme les réserves MSUP).
// Calculs (conso d'après ce que l'Engine Room alimente, heures restantes) : js/engcalc.js, le même fichier que le site.
// Valeurs du jeu : data/engine.json (outils/extraire_engine.py).
//
// Actions (site, session vérifiée par auth.js), comme la carte MSUP : tout membre validé voit, pose (erCreate), saisit le niveau
// ou « Plein » avec le carburant mis (erLevel) et ce que l'Engine Room alimente ou sa conso corrigée (erConso) ; nom, note,
// déplacement (erMove : une ou plusieurs au même endroit, fusion) et suppression (erDelete) : celui qui l'a posée ou un admin (erEdit).
// erList (version v : « same » si rien n'a changé), erHistory (journal de la guerre). Admins : erPtCreate, erPtEdit, erPtDelete. Fin de guerre : tables gardées dans archive puis vidées (endWar de db.js).

import D from '../../data/engine.json' with { type: 'json' };
import * as EC from '../../js/engcalc.js';
import { E, num, str, newId, obj } from './util.js';
import { db, all, metaPut } from './db.js';
import { whoOf } from './auth.js';

const RECENT = 15;   // dernières saisies renvoyées avec la liste
const MAX_IDS = 30;  // Engine Rooms déplacées en un appel (une fusion en compte rarement plus de quelques-unes)
const RETRY = 8;     // une autre saisie a modifié la ligne entre la lecture et l'écriture : on relit et on recommence

export const ECOLS = ['name', 'note', 'region', 'x', 'y', 'fuel', 'level', 'load', 'manual', 'updated_at', 'updated_by', 'created_at', 'created_by'];

// ligne de la base -> Engine Room pour les calculs (mêmes champs que le site)
export function engOf(r) {
  const n = v => Number(v) || 0, s = v => String(v || '');
  const m = Number(r.manual);
  return {
    id: s(r.id), name: s(r.name), note: s(r.note), region: s(r.region), x: n(r.x), y: n(r.y), fuel: EC.FUELS.includes(r.fuel) ? r.fuel : 'diesel',
    level: n(r.level), load: EC.cleanLoad(obj(r.load)), manual: isFinite(m) && m >= 0 ? m : null,
    updatedAt: n(r.updated_at), updatedBy: s(r.updated_by), createdAt: n(r.created_at), createdBy: s(r.created_by), ver: n(r.ver)
  };
}
const evals = e => [e.name, e.note, e.region, e.x, e.y, e.fuel, e.level, JSON.stringify(e.load || {}), e.manual === null ? -1 : e.manual,
  e.updatedAt || 0, e.updatedBy, e.createdAt || 0, e.createdBy];

// jamais de clé de compte : le pseudo actuel ; mine : posée par ce compte (il peut la modifier sans être admin)
function pub(e, u, who) {
  return { id: e.id, name: e.name, note: e.note, region: e.region, x: e.x, y: e.y, fuel: e.fuel, level: e.level, load: e.load, manual: e.manual,
    updatedAt: e.updatedAt, updatedBy: e.updatedBy ? who(e.updatedBy) : '', createdAt: e.createdAt, createdBy: who(e.createdBy), mine: e.createdBy === u.email };
}
const ptOf = r => ({ id: String(r.id), name: String(r.name || ''), note: String(r.note || ''), region: String(r.region || ''), x: Number(r.x) || 0, y: Number(r.y) || 0,
  createdAt: Number(r.created_at) || 0, createdBy: String(r.created_by || '') });
// journal : [date, qui, id, nom, action, avant, niveau, RP par heure, ajouté, guerre, carburant] (avant et ajouté : null si inconnus)
const logPub = (r, who) => [Number(r.at) || 0, who(r.ukey) === '?' ? (r.pseudo || '?') : who(r.ukey), String(r.eid), String(r.name), String(r.act),
  Number(r.before) >= 0 ? Number(r.before) : null, Number(r.level) || 0, Number(r.rate) || 0, Number(r.added) >= 0 ? Number(r.added) : null, Number(r.war) || 0, String(r.fuel || '')];

const round = (v, k = 100) => Math.round(v * k) / k;
const own = (c, e) => { if (c.u.role !== 'admin' && e.createdBy !== c.u.email) throw E('forbidden'); return e; };
const version = now => now.toString(36) + Math.floor(Math.random() * 1296).toString(36);
// ligne du journal ; guard [id, ver] : écrite seulement si l'Engine Room est encore à cette version (même lot que sa mise à jour)
function logRow(d, c, e, act, before, added, now, guard) {
  const v = [now, c.u.email, c.u.pseudo || '', e.id, e.name, act, e.fuel, before === null ? -1 : round(before), round(e.level), round(EC.rpRate(D, e), 1000),
    added === null ? -1 : round(added), Number(c.war && c.war.n) || 0];
  const cols = 'INSERT INTO englog (at, ukey, pseudo, eid, name, act, fuel, before, level, rate, added, war) ';
  if (!guard) return d.prepare(cols + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...v);
  return d.prepare(cols + 'SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM engines WHERE id = ? AND ver = ?)').bind(...v, guard[0], guard[1]);
}

export async function engine(env, c, a, req, now) {
  if (c.u.role !== 'admin' && c.u.role !== 'member') throw E('forbidden');
  switch (a) {
    case 'erList': return erList(env, c, req, now);
    case 'erHistory': return erHistory(env, c, now);
    case 'erCreate': return erCreate(env, c, req, now);
    case 'erEdit': return erEdit(env, c, req, now);
    case 'erLevel': return erLevel(env, c, req, now);
    case 'erConso': return erConso(env, c, req, now);
    case 'erMove': return erMove(env, c, req, now);
    case 'erDelete': return erDelete(env, c, req, now);
  }
  if (c.u.role !== 'admin') throw E('forbidden');
  switch (a) {
    case 'erPtCreate': return ptCreate(env, c, req, now);
    case 'erPtEdit': return ptEdit(env, c, req, now);
    case 'erPtDelete': return ptDelete(env, c, req, now);
  }
  throw E('unknown_action');
}

async function erList(env, c, req, now) {
  const d = db(env);
  const vr = (await all(d.prepare("SELECT v FROM meta WHERE k = 'erv'")))[0];
  const v = vr ? String(vr.v) : '0';
  const out = { now, war: c.war, v, admin: c.u.role === 'admin' };
  if (req.v && String(req.v) === v) { out.same = true; return out; }
  const [er, pr, lr] = await d.batch([
    d.prepare('SELECT * FROM engines ORDER BY rowid'),
    d.prepare('SELECT * FROM engpts ORDER BY rowid'),
    d.prepare('SELECT * FROM englog ORDER BY id DESC LIMIT ?').bind(RECENT)
  ]);
  const who = whoOf(c.names);
  out.eng = (er.results || []).map(r => pub(engOf(r), c.u, who));
  out.pts = (pr.results || []).map(ptOf);
  out.recent = (lr.results || []).map(r => logPub(r, who));
  return out;
}

async function erHistory(env, c, now) {
  const w = Number(c.war && c.war.n) || 0, who = whoOf(c.names);
  const rows = await all(db(env).prepare('SELECT * FROM englog WHERE war = ? ORDER BY id').bind(w));
  return { now, war: c.war, rows: rows.map(r => logPub(r, who)) };
}

/* ---------- saisies ---------- */
function fuelOf(v) {
  const f = String(v || '');
  if (!EC.FUELS.includes(f)) throw E('invalid_type');
  return f;
}
function manualOf(v) {
  if (v === undefined || v === null || v === '') return null;
  return round(num(v, 0, EC.MAX_MANUAL), 1000);
}
// niveau saisi : réservoir plein (full) ou nombre entre 0 et la contenance du réservoir (100 L, 200 charbon)
function levelOf(fuel, req) {
  if (fuel === 'grid') return 0;
  const cap = EC.capOf(D, fuel);
  if (req.full) return cap;
  return round(num(req.level, 0, cap || 1e6));
}
const hasLevel = req => !!req.full || (req.level !== undefined && req.level !== null && req.level !== '');
const pos = req => ({ x: Math.round(num(req.x, 0, 1e6)), y: Math.round(num(req.y, 0, 1e6)), region: str(req.region, 0, 60) });

async function erCreate(env, c, req, now) {
  const name = str(req.name, 1, 60), note = str(req.note, 0, 500), fuel = fuelOf(req.fuel), p = pos(req);
  const e = { id: newId('E', now), name, note, ...p, fuel, level: 0, load: EC.cleanLoad(req.load), manual: manualOf(req.manual),
    updatedAt: 0, updatedBy: '', createdAt: now, createdBy: c.u.email, ver: 0 };
  const lv = hasLevel(req);
  if (fuel === 'grid' || lv) { e.level = levelOf(fuel, req); e.updatedAt = now; e.updatedBy = c.u.email; }
  const d = db(env);
  const st = [d.prepare(`INSERT INTO engines (id, ${ECOLS.join(', ')}, ver) VALUES (?, ${ECOLS.map(() => '?').join(', ')}, 0)`).bind(e.id, ...evals(e)),
    logRow(d, c, { ...e, level: 0 }, 'create', null, null, now)];
  if (lv && fuel !== 'grid') st.push(logRow(d, c, e, req.full ? 'full' : 'level', null, null, now));
  st.push(metaPut(env, 'erv', version(now), now));
  await d.batch(st);
  return pub(e, c.u, whoOf(c.names));
}

// relit la ligne, applique fn (renvoie les lignes du journal), écrit si personne ne l'a modifiée entre-temps (ver), sinon recommence.
// Un seul lot : journal (gardé par la version lue) puis mise à jour (même garde) : tout ou rien.
async function change(env, c, id, now, fn) {
  const d = db(env);
  for (let k = 0; k < RETRY; k++) {
    const r = (await all(d.prepare('SELECT * FROM engines WHERE id = ?').bind(String(id || ''))))[0];
    if (!r) throw E('not_found');
    const e = engOf(r), ver = e.ver;
    const logs = fn(e), guard = [e.id, ver];
    const res = await d.batch([
      ...logs.map(l => l(d, guard)),
      d.prepare(`UPDATE engines SET ${ECOLS.map(x => x + ' = ?').join(', ')}, ver = ver + 1 WHERE id = ? AND ver = ?`).bind(...evals(e), e.id, ver),
      metaPut(env, 'erv', version(now), now)
    ]);
    const up = res[logs.length];
    if (up.meta && up.meta.changes) { e.ver = ver + 1; return e; }
  }
  throw E('busy');
}

// niveau saisi (ou Plein) par tout membre, avec le carburant mis s'il change (autre carburant : tout est nouveau, compté en entier)
async function erLevel(env, c, req, now) {
  const fuel = req.fuel !== undefined && req.fuel !== null && req.fuel !== '' ? fuelOf(req.fuel) : null;
  if (!hasLevel(req) && !(fuel === 'grid')) throw E('no_change');
  const e = await change(env, c, req.id, now, e => {
    const changed = fuel !== null && fuel !== e.fuel, known = e.updatedAt > 0 && !changed, before = EC.estLevel(D, e, now);
    if (changed) e.fuel = fuel;
    e.level = levelOf(e.fuel, req);
    e.updatedAt = now;
    e.updatedBy = c.u.email;
    const logs = [];
    if (changed) logs.push((d, g) => logRow(d, c, e, 'conso', null, null, now, g));
    if (e.fuel !== 'grid') logs.push((d, g) => logRow(d, c, e, req.full ? 'full' : 'level', known ? before : null, changed ? e.level : EC.addedOf(before, e.level, known), now, g));
    return logs;
  });
  return pub(e, c.u, whoOf(c.names));
}

// « Plein » noté depuis le salon Discord (salon-er.js, menu à choix multiple) : plusieurs Engine Rooms en un seul lot, chacune
// gardée par sa version (journal puis mise à jour, comme change) ; lignes électriques ignorées. Renvoie celles remplies, avec
// leur niveau, saisie et version d'avant (Annuler).
export const MAX_FILL = 25;
export async function fillMany(env, c, ids, now) {
  const d = db(env), out = [];
  let left = [...new Set((ids || []).map(String))].filter(x => x && x.length <= 64).slice(0, MAX_FILL);
  for (let k = 0; k < 3 && left.length; k++) {
    const rows = await all(d.prepare(`SELECT * FROM engines WHERE id IN (${left.map(() => '?').join(', ')})`).bind(...left));
    const plan = rows.map(engOf).filter(e => e.fuel !== 'grid').map(e => {
      const known = e.updatedAt > 0, before = EC.estLevel(D, e, now);
      const n = { ...e, level: EC.capOf(D, e.fuel), updatedAt: now, updatedBy: c.u.email };
      return { n, prev: { level: e.level, updatedAt: e.updatedAt, updatedBy: e.updatedBy, ver: e.ver }, before: known ? before : null, added: EC.addedOf(before, n.level, known) };
    });
    if (!plan.length) break;
    const res = await d.batch([
      ...plan.flatMap(p => [logRow(d, c, p.n, 'full', p.before, p.added, now, [p.n.id, p.prev.ver]),
        d.prepare(`UPDATE engines SET ${ECOLS.map(x => x + ' = ?').join(', ')}, ver = ver + 1 WHERE id = ? AND ver = ?`).bind(...evals(p.n), p.n.id, p.prev.ver)]),
      metaPut(env, 'erv', version(now), now)
    ]);
    left = [];
    plan.forEach((p, j) => {
      const up = res[2 * j + 1];
      if (up.meta && up.meta.changes) { p.n.ver = p.prev.ver + 1; out.push(p); } else left.push(p.n.id);   // modifiée entre-temps : relue
    });
  }
  return out;
}
// Annuler un « Plein » du salon (10 min) : niveau et saisie d'avant remis, ligne du journal retirée, seulement pour les Engine Rooms
// que personne n'a modifiées depuis (version). items : [{ id, ver (après le plein), level, updatedAt, updatedBy (d'avant), at }]
export async function unfillMany(env, c, items, now) {
  const d = db(env), list = (items || []).slice(0, MAX_FILL);
  if (!list.length) return [];
  const res = await d.batch([
    ...list.flatMap(x => [
      d.prepare("DELETE FROM englog WHERE eid = ? AND at = ? AND ukey = ? AND act = 'full' AND EXISTS (SELECT 1 FROM engines WHERE id = ? AND ver = ?)")
        .bind(String(x.id), Number(x.at) || 0, c.u.email, String(x.id), Number(x.ver) || 0),
      d.prepare('UPDATE engines SET level = ?, updated_at = ?, updated_by = ?, ver = ver + 1 WHERE id = ? AND ver = ?')
        .bind(Number(x.level) || 0, Number(x.updatedAt) || 0, String(x.updatedBy || ''), String(x.id), Number(x.ver) || 0)]),
    metaPut(env, 'erv', version(now), now)
  ]);
  return list.filter((x, j) => { const up = res[2 * j + 1]; return !!(up.meta && up.meta.changes); });
}

// ce que l'Engine Room alimente et conso corrigée à la main (RP par heure, vide : calculée) : tout membre, comme la conso des MSUP.
// Le carburant brûlé jusqu'ici l'a été à l'ancienne conso : niveau recalé sur l'estimation.
async function erConso(env, c, req, now) {
  if (req.load === undefined && req.manual === undefined) throw E('no_change');
  const load = req.load !== undefined ? EC.cleanLoad(req.load) : null;
  const manual = req.manual !== undefined ? manualOf(req.manual) : undefined;
  const e = await change(env, c, req.id, now, e => {
    const known = e.updatedAt > 0, before = EC.estLevel(D, e, now);
    if (load) e.load = load;
    if (manual !== undefined) e.manual = manual;
    if (known && e.fuel !== 'grid') { e.level = round(before); e.updatedAt = now; }
    return [(d, g) => logRow(d, c, e, 'conso', null, null, now, g)];
  });
  return pub(e, c.u, whoOf(c.names));
}

// nom et note : celui qui l'a posée ou un admin
async function erEdit(env, c, req, now) {
  const name = str(req.name, 1, 60), note = str(req.note, 0, 500);
  const e = await change(env, c, req.id, now, e => {
    own(c, e);
    e.name = name;
    e.note = note;
    return [(d, g) => logRow(d, c, e, 'edit', null, null, now, g)];
  });
  return pub(e, c.u, whoOf(c.names));
}

// une Engine Room (id) ou plusieurs au même endroit (ids : fusion, déplacement d'un groupe) en un seul appel ; tout ou rien :
// une seule mise à jour, faite seulement si aucune n'a changé depuis la lecture, puis le journal (même garde, versions suivantes)
async function erMove(env, c, req, now) {
  const p = pos(req), many = Array.isArray(req.ids);
  const ids = many ? [...new Set(req.ids.map(String))] : [String(req.id || '')];
  if (!ids.length || ids.length > MAX_IDS) throw E('invalid_text');
  const d = db(env), q = ids.map(() => '?').join(', ');
  for (let k = 0; k < RETRY; k++) {
    const rows = await all(d.prepare(`SELECT * FROM engines WHERE id IN (${q})`).bind(...ids));
    const list = ids.map(id => { const r = rows.find(x => String(x.id) === id); if (!r) throw E('not_found'); return own(c, engOf(r)); });
    const cond = list.map(() => '(id = ? AND ver = ?)').join(' OR ');
    const at = (plus) => list.flatMap(e => [e.id, e.ver + plus]);
    const res = await d.batch([
      d.prepare(`UPDATE engines SET x = ?, y = ?, region = ?, ver = ver + 1 WHERE id IN (${q}) AND (SELECT COUNT(*) FROM engines WHERE ${cond}) = ?`)
        .bind(p.x, p.y, p.region, ...ids, ...at(0), list.length),
      d.prepare(`INSERT INTO englog (at, ukey, pseudo, eid, name, act, fuel, before, level, rate, added, war)
        SELECT ?, ?, ?, id, name, 'move', fuel, -1, level, 0, -1, ? FROM engines WHERE id IN (${q}) AND (SELECT COUNT(*) FROM engines WHERE ${cond}) = ?`)
        .bind(now, c.u.email, c.u.pseudo || '', Number(c.war && c.war.n) || 0, ...ids, ...at(1), list.length),
      metaPut(env, 'erv', version(now), now)
    ]);
    if (!(res[0].meta && res[0].meta.changes)) continue;
    list.forEach(e => { Object.assign(e, p); e.ver++; });
    const who = whoOf(c.names), out = list.map(e => pub(e, c.u, who));
    return many ? out : out[0];
  }
  throw E('busy');
}

async function erDelete(env, c, req, now) {
  const d = db(env);
  const r = (await all(d.prepare('SELECT * FROM engines WHERE id = ?').bind(String(req.id || ''))))[0];
  if (!r) throw E('not_found');
  const e = own(c, engOf(r));
  await d.batch([d.prepare('DELETE FROM engines WHERE id = ?').bind(e.id), logRow(d, c, e, 'delete', null, null, now), metaPut(env, 'erv', version(now), now)]);
  return true;
}

/* ---------- dépôts de carburant (admins) ---------- */
async function ptCreate(env, c, req, now) {
  const p = { id: newId('F', now), name: str(req.name, 1, 60), note: str(req.note, 0, 500), ...pos(req), createdAt: now, createdBy: c.u.pseudo || c.u.email };
  const d = db(env);
  await d.batch([d.prepare('INSERT INTO engpts (id, name, note, region, x, y, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(p.id, p.name, p.note, p.region, p.x, p.y, p.createdAt, p.createdBy), metaPut(env, 'erv', version(now), now)]);
  return p;
}
async function ptEdit(env, c, req, now) {
  const d = db(env);
  const r = (await all(d.prepare('SELECT * FROM engpts WHERE id = ?').bind(String(req.id || ''))))[0];
  if (!r) throw E('not_found');
  const p = ptOf(r);
  if (req.name !== undefined) p.name = str(req.name, 1, 60);
  if (req.note !== undefined) p.note = str(req.note, 0, 500);
  if (req.x !== undefined && req.y !== undefined) Object.assign(p, pos(req));
  await d.batch([d.prepare('UPDATE engpts SET name = ?, note = ?, region = ?, x = ?, y = ? WHERE id = ?').bind(p.name, p.note, p.region, p.x, p.y, p.id),
    metaPut(env, 'erv', version(now), now)]);
  return p;
}
async function ptDelete(env, c, req, now) {
  const d = db(env);
  const r = await d.prepare('DELETE FROM engpts WHERE id = ?').bind(String(req.id || '')).run();
  if (!(r.meta && r.meta.changes)) throw E('not_found');
  await metaPut(env, 'erv', version(now), now).run();
  return true;
}
