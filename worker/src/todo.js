// Todolists : portage de la partie « Todolists » de apps-script/Code.gs (mêmes entrées, mêmes réponses, mêmes droits, mêmes erreurs).
// Créées par les admins (brouillon puis envoyée), vues et validées par tous les membres ; terminée quand tout est fait,
// affichée encore 30 min puis masquée (gardée dans la base). Ajout du Worker (absent du script) : todoTrain, la todolist « Déplacer »
// que tout membre crée depuis la fenêtre du train (js/convoi.js, demande d'Ari du 22 décembre 2026) ; farming d'urgence (urgent sur une
// ligne de farm, comme sur un craft, demande d'Ari du 27 décembre 2026) ; « Tout valider » d'un déplacement (todoValidate avec all : true,
// addRest), annulé d'un coup aussi (todoUndo avec le numéro du lot), avec ceux qui ont aidé (todoGens, todoVoix, avec : aides.js ; demandes d'Ari
// du 2 janvier 2027).
// Salon Discord des todolists (salon-todo.js) : mêmes lectures (lists, todoOf, valOf) et mêmes écritures (addVal, addRest, dropVal) que le site.

import { E, num, str, newId, arr } from './util.js';
import { db, all, metaPut, metaV, version } from './db.js';
import { whoOf } from './auth.js';
import { scope } from './stock.js';
import { aides, choisis, gens, monVocal } from './aides.js';

const TODO_TYPES = ['craft', 'farm', 'move'];
const TODO_FARM = ['Cloth:c', 'Explosive:c', 'HeavyExplosive:c', 'Wood:c'];
const TRAIN_MAX = 20;   // todolists créées d'un coup par un train : une par ville de départ, et par paquet de 80 objets
export const TODO_SHOW_DONE = 30 * 6e4;
const RETRY = 8;

export function todoOf(r) {
  return {
    id: String(r.id), type: String(r.ttype), title: String(r.title || ''), note: String(r.note || ''), state: String(r.state || 'draft'),
    from: String(r.src || ''), to: String(r.dst || ''), place: String(r.place || ''), lines: arr(r.lines),
    createdAt: Number(r.created_at) || 0, createdBy: String(r.created_by || ''), updatedAt: Number(r.updated_at) || 0, updatedBy: String(r.updated_by || ''),
    sentAt: Number(r.sent_at) || 0, doneAt: Number(r.done_at) || 0, war: Number(r.war) || 0, ver: Number(r.ver) || 0
  };
}
export const valOf = r => ({ id: String(r.id), list: String(r.list), line: String(r.line), q: Number(r.q) || 0, at: Number(r.at) || 0, email: String(r.email || ''), pseudo: String(r.pseudo || ''),
  avec: r.avec ? arr(r.avec) : [] });

const TCOLS = ['ttype', 'title', 'note', 'state', 'src', 'dst', 'place', 'lines', 'created_at', 'created_by', 'updated_at', 'updated_by', 'sent_at', 'done_at', 'war'];
const tvals = x => [x.type, x.title, x.note, x.state, x.from, x.to, x.place, JSON.stringify(x.lines), x.createdAt || 0, x.createdBy || '', x.updatedAt || 0,
  x.updatedBy || '', x.sentAt || 0, x.doneAt || 0, x.war || 0];
const insertTodo = (d, x) => d.prepare(`INSERT INTO todos (id, ${TCOLS.join(', ')}, ver) VALUES (?, ${TCOLS.map(() => '?').join(', ')}, 0)`).bind(x.id, ...tvals(x));
const updateTodo = (d, x) => d.prepare(`UPDATE todos SET ${TCOLS.map(c => c + ' = ?').join(', ')}, ver = ver + 1 WHERE id = ? AND ver = ?`).bind(...tvals(x), x.id, x.ver);

// quantité à atteindre : caisses (craft, move), ressource à ramener (farm, calculée par le site à la création)
export const todoTarget = (x, l) => (x.type === 'farm' ? Number(l.raw) || 0 : Number(l.n) || 0);

export function todoDone(x, vals) {
  const done = {};
  vals.forEach(v => { if (v.list === x.id) done[v.line] = (done[v.line] || 0) + v.q; });
  return done;
}

// envoyée <-> terminée selon ce qui a été validé ; vrai si l'état change
function todoState(x, vals, now) {
  if (x.state === 'draft') return false;
  const done = todoDone(x, vals);
  const full = x.lines.length > 0 && x.lines.every(l => (done[l.key] || 0) >= todoTarget(x, l));
  const was = x.state;
  if (full && x.state !== 'done') { x.state = 'done'; x.doneAt = now; }
  if (!full && x.state === 'done') { x.state = 'open'; x.doneAt = 0; }
  return was !== x.state;
}

function todoPub(x, vals, u, who) {
  const mine = vals.filter(v => v.list === x.id);
  return {
    id: x.id, type: x.type, title: x.title, note: x.note, state: x.state, from: x.from, to: x.to, place: x.place, lines: x.lines,
    createdAt: x.createdAt, by: who(x.createdBy), updatedAt: x.updatedAt, sentAt: x.sentAt, doneAt: x.doneAt, done: todoDone(x, vals),
    vals: mine.map(v => ({ id: v.id, line: v.line, q: v.q, at: v.at, who: v.pseudo || who(v.email), mine: v.email === u.email, ...(v.avec.length ? { avec: v.avec.map(a => a[1]) } : {}) }))
  };
}

export async function todo(env, c, a, req, now) {
  switch (a) {
    case 'todoList': return todoList(env, c, req, now);
    case 'todoStats': return todoStats(env, c, req, now);
    case 'todoValidate': return todoValidate(env, c, req, now);
    case 'todoUndo': return todoUndo(env, c, req, now);
    case 'todoTrain': return todoTrain(env, c, req, now);
    case 'todoGens': return gens(env, c);
    case 'todoVoix': return monVocal(env, c, now);
  }
  if (c.u.role !== 'admin') throw E('forbidden');
  switch (a) {
    case 'todoSave': return todoSave(env, c, req, now);
    case 'todoDelete': return todoDelete(env, c, req, now);
  }
  throw E('unknown_action');
}

export async function lists(d) {
  const [tr, vr] = await d.batch([d.prepare('SELECT * FROM todos ORDER BY rowid'), d.prepare('SELECT * FROM vals ORDER BY rowid')]);
  return { lists: (tr.results || []).map(todoOf), vals: (vr.results || []).map(valOf) };
}

// brouillons pour les admins, todolists envoyées, terminées depuis moins de 30 min ; all : toutes (export des admins).
// Version v envoyée par le site : { same } sans rien relire quand rien n'a changé depuis (le site masque lui-même les terminées
// de plus de 30 min, la réponse peut donc rester la même)
async function todoList(env, c, req, now) {
  const v = await metaV(env, 'tdv'), admin = c.u.role === 'admin', every = admin && !!req.all;
  if (!every && req.v && String(req.v) === v) return { same: true, v, now };
  const L = await lists(db(env)), who = whoOf(c.names);
  const shown = L.lists.filter(x => {
    if (x.state === 'draft') return admin;
    if (x.state === 'done') return every || now - x.doneAt < TODO_SHOW_DONE;
    return true;
  });
  return { now, v, war: c.war, admin, lists: shown.map(x => todoPub(x, L.vals, c.u, who)) };
}

// statistiques des stockpiles (tout membre) : validations des todolists envoyées, terminées comprises
// rows : [date, pseudo, type de la todolist, objet, quantité], et les noms de ceux qui ont aidé s'il y en a ; from : seulement les validations
// depuis cette date (ms)
async function todoStats(env, c, req, now) {
  const L = await lists(db(env)), who = whoOf(c.names), from = Math.max(0, Number(req.from) || 0), type = {};
  L.lists.forEach(x => { if (x.state !== 'draft') type[x.id] = x.type; });
  return { now, rows: L.vals.filter(v => type[v.list] && v.at >= from).map(v => [v.at, v.pseudo || who(v.email), type[v.list], v.line, v.q, ...(v.avec.length ? [v.avec.map(a => a[1])] : [])]) };
}

// lieu d'une todolist : ville d'un stockpile, au format des objectifs (V:hexagone|ville)
function todoPlace(v) {
  const s = scope(v);
  if (s.indexOf('V:') !== 0) throw E('invalid_text');
  return s;
}

async function find(d, id) {
  const r = await d.prepare('SELECT * FROM todos WHERE id = ?').bind(String(id || '')).first();
  if (!r) throw E('not_found');
  return todoOf(r);
}
const valsOf = async (d, id) => (await all(d.prepare('SELECT * FROM vals WHERE list = ? ORDER BY rowid').bind(id))).map(valOf);

// état de la todolist recalculé après une validation (ou son annulation) et écrit s'il change ; relu si un autre appel l'a modifiée
async function settle(d, x, vals, now) {
  for (let n = 0; ; n++) {
    if (!todoState(x, vals, now)) return { x, vals };
    const w = await d.prepare('UPDATE todos SET state = ?, done_at = ?, ver = ver + 1 WHERE id = ? AND ver = ?').bind(x.state, x.doneAt || 0, x.id, x.ver).run();
    if (w.meta && w.meta.changes) { x.ver++; return { x, vals }; }
    if (n >= RETRY) throw E('busy');
    const r = await d.prepare('SELECT * FROM todos WHERE id = ?').bind(x.id).first();
    if (!r) return { x: null, vals };
    x = todoOf(r);
    vals = await valsOf(d, x.id);
  }
}

// contenu envoyé par le site, contrôlé : objets, titre, note, trajet ou lieu
function content(type, req) {
  const rawL = Array.isArray(req.lines) ? req.lines : [];
  if (!rawL.length || rawL.length > 80) throw E('invalid_text');
  const seen = {};
  const lines = rawL.map(l => {
    const key = str(l && l.key, 1, 80);
    if (seen[key] || (type === 'farm' && TODO_FARM.indexOf(key) < 0)) throw E('invalid_text');
    seen[key] = true;
    const o = { key, n: Math.round(num(l.n, 1, 1e7)) };
    if (type === 'craft') {
      o.urgent = !!l.urgent; o.mpf = !!l.mpf; o.fac = !!l.fac;
      if (!o.mpf && !o.fac) throw E('invalid_text');
      if (l.mode === 'b') { if (o.mpf === o.fac) throw E('invalid_text'); o.mode = 'b'; } // mode bâtiment : nombre de commandes, une seule usine
    }
    if (type === 'farm') { if (l.urgent) o.urgent = true; o.raw = Math.round(num(l.raw, 1, 1e9)); } // farming d'urgence : noté seulement quand il est coché
    return o;
  });
  const v = {
    title: str(req.title, 0, 80), note: str(req.note, 0, 300),
    from: type === 'move' ? todoPlace(req.from) : '', to: type === 'move' ? todoPlace(req.to) : '', place: type === 'farm' && req.place ? todoPlace(req.place) : ''
  };
  if (type === 'move' && v.from === v.to) throw E('invalid_text');
  return { ...v, lines };
}

async function todoSave(env, c, req, now) {
  const type = String(req.type || '');
  if (TODO_TYPES.indexOf(type) < 0) throw E('invalid_text');
  const v = content(type, req), d = db(env), u = c.u;
  for (let n = 0; ; n++) {
    let x, isNew = false;
    if (req.id) { x = await find(d, req.id); if (x.type !== type) throw E('invalid_text'); }
    else { x = { id: newId('T', now), type, state: 'draft', createdAt: now, createdBy: u.email, sentAt: 0, doneAt: 0, war: c.war.n, ver: 0 }; isNew = true; }
    Object.assign(x, v);
    x.updatedAt = now; x.updatedBy = u.email;
    if (req.send && x.state === 'draft') { x.state = 'open'; x.sentAt = now; }
    const vals = isNew ? [] : await valsOf(d, x.id);
    todoState(x, vals, now);
    if (isNew) { await d.batch([insertTodo(d, x), metaPut(env, 'tdv', version(now), now)]); return todoPub(x, vals, u, whoOf(c.names)); }
    const w = (await d.batch([updateTodo(d, x), metaPut(env, 'tdv', version(now), now)]))[0];
    if (w.meta && w.meta.changes) { x.ver++; return todoPub(x, vals, u, whoOf(c.names)); }
    if (n >= RETRY) throw E('busy');
  }
}

// train : { lists: [{ from, to, title, note, lines }] }, déplacements créés et envoyés tout de suite, tous ou aucun. Tout membre, comme la
// fenêtre du train ; toujours de nouvelles todolists (jamais d'identifiant lu) : les modifier et les supprimer reste aux admins
async function todoTrain(env, c, req, now) {
  const L = Array.isArray(req.lists) ? req.lists : [];
  if (!L.length || L.length > TRAIN_MAX) throw E('invalid_text');
  const d = db(env), u = c.u;
  // now + i : identifiants différents, et l'ordre du train gardé sur le site et dans le salon Discord
  const made = L.map((l, i) => ({ id: newId('T', now + i), type: 'move', state: 'open', ...content('move', l || {}),
    createdAt: now, createdBy: u.email, updatedAt: now, updatedBy: u.email, sentAt: now, doneAt: 0, war: c.war.n, ver: 0 }));
  await d.batch([...made.map(x => insertTodo(d, x)), metaPut(env, 'tdv', version(now), now)]);
  return made.map(x => todoPub(x, [], u, whoOf(c.names)));
}

async function todoDelete(env, c, req, now) {
  const d = db(env), x = await find(d, req.id);
  await d.batch([d.prepare('DELETE FROM vals WHERE list = ?').bind(x.id), d.prepare('DELETE FROM todos WHERE id = ?').bind(x.id),
    metaPut(env, 'tdv', version(now), now)]);
  return true;
}

// un joueur déclare ce qu'il a fait : caisses lancées (craft), déplacées (move), ressource ramenée (farm) ; all : tout ce qui reste d'un
// déplacement, avec : numéros de ceux qui ont aidé
async function todoValidate(env, c, req, now) {
  let s;
  if (req.all) s = await addRest(env, c.u, req.id, now, aides(c.names, c.u, await choisis(env, req.avec)));
  else { const q = Math.round(num(req.q, 1, 1e9)); s = await addVal(env, c.u, req.id, str(req.line, 1, 80), q, now); }
  return todoPub(s.x, s.vals, c.u, whoOf(c.names));
}
// validation notée au nom de u ({ email, pseudo }) : site et salon Discord ; rend la todolist à jour, ses validations et l'identifiant de la nouvelle
export async function addVal(env, u, id, line, q, now) {
  const d = db(env);
  const x = await find(d, id);
  if (x.state === 'draft') throw E('not_found');
  if (!x.lines.some(l => l.key === line)) throw E('not_found');
  const vid = newId('V', now);
  const res = await d.batch([
    d.prepare('INSERT INTO vals (id, list, line, q, at, email, pseudo) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(vid, x.id, line, q, now, u.email, u.pseudo),
    d.prepare('SELECT * FROM vals WHERE list = ? ORDER BY rowid').bind(x.id),
    metaPut(env, 'tdv', version(now), now)
  ]);
  const s = await settle(d, x, (res[1].results || []).map(valOf), now);
  if (!s.x) throw E('not_found');
  return { x: s.x, vals: s.vals, vid };
}

// « Tout valider » d'un déplacement : une validation par objet pas fini, de ce qu'il en reste, au nom de u ; site et salon Discord. Les restes
// sont calculés par la base dans la même requête : rien n'est compté deux fois si quelqu'un valide au même moment. Numéros : <lot>.<n° de
// l'objet>, pour tout annuler d'un coup (dropVal). avec : ceux qui ont aidé (aides). Rend la todolist à jour, ses validations, le lot et ses
// validations (l, vide : déjà finie)
export async function addRest(env, u, id, now, avec = []) {
  const d = db(env), x = await find(d, id), lot = newId('V', now);
  if (x.state === 'draft' || !x.lines.length) throw E('not_found');
  if (x.type !== 'move') throw E('invalid_text');
  const n = "CAST(l.value ->> 'n' AS INTEGER)", got = "IFNULL((SELECT SUM(v.q) FROM vals v WHERE v.list = t.id AND v.line = l.value ->> 'key'), 0)";
  const res = await d.batch([
    d.prepare(`INSERT INTO vals (id, list, line, q, at, email, pseudo, avec)
      SELECT ?1 || '.' || l.key, t.id, l.value ->> 'key', ${n} - ${got}, ?3, ?4, ?5, ?6 FROM todos t, json_each(t.lines) l WHERE t.id = ?2 AND ${n} > ${got}`)
      .bind(lot, x.id, now, u.email, u.pseudo, avec.length ? JSON.stringify(avec) : ''),
    d.prepare('SELECT * FROM vals WHERE list = ? ORDER BY rowid').bind(x.id),
    metaPut(env, 'tdv', version(now), now)
  ]);
  const s = await settle(d, x, (res[1].results || []).map(valOf), now);
  if (!s.x) throw E('not_found');
  return { x: s.x, vals: s.vals, lot, l: s.vals.filter(v => v.id.startsWith(lot + '.')) };
}
// numéro du lot d'une validation notée par « Tout valider », sinon ''
export const lotOf = v => (/\.\d+$/.test(v.id) ? v.id.slice(0, v.id.lastIndexOf('.')) : '');

// annuler une validation (ou un lot entier) : la sienne, ou n'importe laquelle pour un admin
async function todoUndo(env, c, req, now) {
  const u = c.u;
  const s = await dropVal(env, req.id, now, v => { if (v.email !== u.email && u.role !== 'admin') throw E('forbidden'); });
  return s.x ? todoPub(s.x, s.vals, u, whoOf(c.names)) : true;
}
// validation retirée si check(v) ne lève pas d'erreur (site : la sienne ou admin ; Discord : la sienne, 10 min) ; vid : son numéro, ou celui
// d'un lot (« Tout valider »), dont tout ce qui n'a pas déjà été annulé est retiré. Rend { v, l (validations retirées), x, vals }
const DROP = "(id = ?1 OR (id > ?1 || '.' AND id < ?1 || '/'))";   // « / » suit « . » : les numéros qui commencent par <lot>.
export async function dropVal(env, vid, now, check) {
  const d = db(env), id = String(vid || '');
  const l = (await all(d.prepare(`SELECT * FROM vals WHERE ${DROP} ORDER BY rowid`).bind(id))).map(valOf), v = l[0];
  if (!v) throw E('not_found');
  l.forEach(check);
  const res = await d.batch([
    d.prepare(`DELETE FROM vals WHERE ${DROP}`).bind(id),
    d.prepare('SELECT * FROM todos WHERE id = ?').bind(v.list),
    d.prepare('SELECT * FROM vals WHERE list = ? ORDER BY rowid').bind(v.list),
    metaPut(env, 'tdv', version(now), now)
  ]);
  if (!(res[0].meta && res[0].meta.changes)) throw E('not_found');
  const t = (res[1].results || [])[0];
  if (!t) return { v, l, x: null, vals: [] };
  const s = await settle(d, todoOf(t), (res[2].results || []).map(valOf), now);
  return { v, l, x: s.x, vals: s.vals };
}
