// KRGG HOME - promotions des membres Foxhole (Worker « krgg-api », base D1), demande d'Ari du 1er janvier 2027, d'après la présentation qu'il a
// validée. Mêmes personnes, mêmes grades et même façon de faire que les médailles (medailles.js, salon-med.js).
//
// Règles : pendant la guerre, un officier propose un nouveau grade pour un ou plusieurs joueurs (raison facultative), vu par les officiers
// seulement ; la réunion de fin de guerre accepte ou refuse, un seul grade par joueur ; à l'annonce (salon-prom.js), le bot change le rôle
// Discord et le symbole du pseudo. Un officier peut aussi promouvoir tout de suite, surtout un nouveau : 1er classe -> Caporal. Toujours vers
// le haut, de 1er classe à Adjudant-chef ; Foxhole GM et Officer FOX restent un vote des officiers, sur Discord. Chaque action est notée dans le
// journal (prom_log) ; un grade changé à la main sur Discord y arrive aussi, à la lecture des membres (aLaMain de medailles.js).
//
// Le bot : il lui faut « Gérer les rôles », « Gérer les pseudos » et un rôle placé au-dessus d'Adjudant-chef (droits). Sans eux, on propose et on
// décide, mais rien n'est promu. Un pseudo que Discord refuse (le joueur a un rôle placé au-dessus de celui du bot) est à changer à la main, son
// rôle change quand même. Les rôles à changer sont une file (prom_jobs) : une dizaine par appel, la suite demandée par le site (promSuite) puis
// par le Cron ; l'historique et la fiche ne changent qu'une fois le rôle vraiment donné.
//
// Actions du site (officier = admin de KRGG HOME ; promMine : tout membre) :
//   promList { v }                       joueurs, propositions, nouveaux Caporaux pas encore annoncés ; { same } si rien n'a changé depuis v
//   promFiche { pid } / promLog { avant } grades d'un joueur / journal, 300 lignes à la fois
//   promProp { to: [[pid, grade]], reason, edit }   proposer ; edit : la raison remplace l'ancienne, même vide
//   promNow { to, reason } / promSuite { lot }      promouvoir tout de suite / continuer une file : { lot, n, ok, left, hand, no }
//   promOff { ids } / promNote { lot, reason }      retirer des propositions / commentaire du retrait
//   promUndo { lot } / promRedo { lot }  annuler une action (proposition, retrait, promotion tout de suite) / remettre une proposition
//   promVote { list, v, war }            réunion d'une guerre : yes, no ou wait pour [[pid, grade], …]
//   promDroits { force } / promVerif { war }   droits du bot / joueurs acceptés dont le pseudo est à changer à la main
//   promSalons / promVoix / promAnn      Discord : salons où écrire, salons vocaux, annonce (salon-prom.js)
//   promMine                             sa propre fiche, sans nom d'officier ni raison

import { TOP, MEMBRE, NOUVEAU, nomL, pseudoG } from '../../js/promcalc.js';
import { NO_RANK, MAX_REASON, MAX_TO, clean } from '../../js/medcalc.js';
import { E, raw, str, obj, newId } from './util.js';
import { db, all, metaGet, metaPut, schemaMed } from './db.js';
import { GUILD, APP, dc, lock, unlock, runOf } from './salon.js';
import { RANK_IDS, VER, OUVERT, CLE, didOf, rankOf, bump, moi, entier, signe } from './medailles.js';
import { guerre } from './salon-med.js';

const GRADES = RANK_IDS.slice(TOP);                    // rôles que le bot donne ou retire
const LIGNES = 300, PAR = 12, ESSAIS = 5;              // lignes du journal par demande, joueurs par passage, essais d'un même changement
const DROITS = 'prom:droits', DROITS_MS = 10 * 6e4, VERROU = 'prom:lock';
export const DERNIERE = 'prom:annonce';                // dernière annonce : { at, war, n, c (nouveaux), name, who, url }
const BON = `p.here = 1 AND p.rank BETWEEN ${TOP + 1} AND ${NOUVEAU}`;   // joueur (med_people p) qui peut monter

/* ---------- droits du bot ---------- */
export const lire = async (env, run, path) => { const r = await dc(env, run, 'GET', path); if (!r.ok) throw E(r.status === 403 ? 'discord_denied' : 'discord_down'); return r.json(); };
// { ok, roles, noms, haut (au-dessus des grades), role (son plus haut rôle), sur (rôles placés au-dessus du sien) }
export async function droits(env, run, now, force) {
  const c = (await metaGet(env, [DROITS]))[DROITS];
  if (c && !force && now - c.at < DROITS_MS) return obj(c.v);
  const [R, B] = await Promise.all([lire(env, run, `/guilds/${GUILD}/roles`), lire(env, run, `/guilds/${GUILD}/members/${APP}`)]);
  const siens = R.filter(r => r.id === GUILD || (B.roles || []).includes(r.id)), bits = siens.reduce((a, r) => a | BigInt(r.permissions || 0), 0n), a = n => !!(bits & 8n || bits & (1n << BigInt(n)));
  const mien = siens.filter(r => r.id !== GUILD).sort((x, y) => (y.position || 0) - (x.position || 0))[0] || { position: 0, name: '' }, pos = mien.position || 0;
  const o = { roles: a(28), noms: a(27), haut: R.filter(r => GRADES.includes(r.id)).every(r => (r.position || 0) < pos), role: String(mien.name || ''),
    sur: R.filter(r => r.id !== GUILD && r !== mien && (r.position || 0) >= pos).map(r => r.id) };
  o.ok = o.roles && o.haut;
  await metaPut(env, DROITS, JSON.stringify(o), now).run();
  return o;
}
const public_ = o => ({ ok: !!o.ok, roles: !!o.roles, noms: !!o.noms, haut: !!o.haut, role: o.role || '' });   // sans identifiant de rôle

/* ---------- lecture ---------- */
// fabriquée en JSON par la base, rendue telle quelle (10 ms de calcul par requête, offre gratuite)
const LU = {
  gens: `SELECT json_group_array(json_array(p.pid, p.name, p.rank, p.joined, p.here, IFNULL(g.m, ''), IFNULL(h.at, 0), ${CLE})) AS j FROM med_people p
    LEFT JOIN (SELECT pid, group_concat(m, ' ') AS m FROM med_given WHERE off = 0 GROUP BY pid) g ON g.pid = p.pid
    LEFT JOIN (SELECT pid, b, MAX(hid) AS hid, at FROM prom_hist WHERE off = 0 GROUP BY pid) h ON h.pid = p.pid AND h.b = p.rank`,
  props: `SELECT json_group_array(json_array(id, pid, r, reason, who, at, src, state, war, dby)) AS j FROM prom_props WHERE ${OUVERT}`,
  news: `SELECT json_group_array(json_array(h.pid, h.war)) AS j FROM prom_hist h JOIN med_people p ON p.pid = h.pid
    WHERE h.a = ${NOUVEAU} AND h.b = ${MEMBRE} AND h.off = 0 AND h.ann = 0 AND p.here = 1 AND p.rank <= ${MEMBRE}`,
  jobs: "SELECT json_group_array(json_array(pid, b, state)) AS j FROM prom_jobs WHERE state = 'wait' OR (state IN ('hand', 'err') AND at > ?)",
  t0: "SELECT IFNULL(MIN(at), 0) AS j FROM prom_log WHERE act = 'imp'"
};
const J = r => ((r.results || [])[0] || {}).j ?? '[]', JOUR = 864e5;
async function liste(env, c, p, now) {
  const me = await moi(env, c, now), m = await metaGet(env, [VER, DERNIERE, DROITS]), v = (m[VER] || {}).v || '0', b = m[DROITS];
  const bot = b ? JSON.stringify(public_(obj(b.v))) : 'null';
  if (p.v && String(p.v) === v) return raw(`{"same":true,"v":${JSON.stringify(v)},"bot":${bot}}`);
  const d = db(env), [g, pr, n, j, t] = await d.batch([d.prepare(LU.gens), d.prepare(LU.props), d.prepare(LU.news), d.prepare(LU.jobs).bind(now - 30 * JOUR), d.prepare(LU.t0)]);
  return raw(`{"v":${JSON.stringify(v)},"me":${me},"people":${J(g)},"props":${J(pr)},"news":${J(n)},"jobs":${J(j)},"t0":${J(t)},"ann":${(m[DERNIERE] || {}).v || 'null'},"bot":${bot}}`);
}
async function mienne(env, c) {
  const d = db(env), did = didOf(c.u.email);
  const [p, h, t] = await d.batch([
    d.prepare(`SELECT json_array(p.pid, p.name, p.rank, p.joined, p.here, IFNULL((SELECT group_concat(g.m, ' ') FROM med_given g WHERE g.pid = p.pid AND g.off = 0), ''), 0, ${CLE}) AS j FROM med_people p WHERE p.did = ?`).bind(did),
    d.prepare(`SELECT json_group_array(json_array(a, b, at, war)) AS j FROM (SELECT h.* FROM prom_hist h JOIN med_people p ON p.pid = h.pid WHERE p.did = ? AND h.off = 0 ORDER BY h.hid DESC)`).bind(did),
    d.prepare(LU.t0)]);
  return raw(`{"p":${(p.results || []).length ? J(p) : 'null'},"h":${J(h)},"t0":${J(t)}}`);
}
async function fiche(env, p) {
  const pid = entier(p.pid);
  const r = await db(env).prepare('SELECT json_group_array(json_array(hid, a, b, at, war, who, reason, src)) AS j FROM (SELECT * FROM prom_hist WHERE pid = ? AND off = 0 ORDER BY hid DESC)').bind(pid).first();
  return raw(`{"pid":${pid},"h":${r.j}}`);
}
async function journal(env, p) {
  const avant = p.avant === undefined ? Number.MAX_SAFE_INTEGER : entier(p.avant);
  const r = await db(env).prepare(`SELECT json_group_array(json_array(id, at, who, act, json(pids), a, b, reason, src, war, lot)) AS j FROM
    (SELECT * FROM prom_log WHERE hid = 0 AND id < ?1 ORDER BY id DESC LIMIT ${LIGNES})`).bind(avant).first();
  return raw(`{"n":${LIGNES},"l":${r.j}}`);
}

/* ---------- proposer, retirer ---------- */
const NOTER = 'INSERT INTO prom_log (at, who, act, pids, a, b, reason, src, war, lot)';
export const lotOf = now => newId('p', now);
// demande : [[pid, grade], …], un grade par joueur
function demande(l) {
  const m = new Map((Array.isArray(l) ? l : []).map(x => [entier((x || [])[0]), Number((x || [])[1])]));
  if (!m.size || m.size > MAX_TO) throw E('invalid_number');
  for (const r of m.values()) if (!Number.isInteger(r) || r < TOP || r > MEMBRE) throw E('prom_grade');
  return JSON.stringify([...m]);
}
// joueurs demandés qui peuvent vraiment monter : x.value = [pid, grade], p = le joueur
const QUI = `FROM json_each(?1) x JOIN med_people p ON p.pid = x.value ->> 0`, MONTE = `${BON} AND x.value ->> 1 < p.rank`;

// o = { who, to, reason, src, war, edit } ; rend { lot, n, again } (again : déjà proposés par le même officier et encore en attente, seuls le
// grade et la raison changent). Une ligne de journal par changement de grade
export async function proposer(env, o, now) {
  const A = demande(o.to), reason = str(o.reason, 0, MAX_REASON), d = db(env), lot = lotOf(now), e = o.edit ? 1 : 0;
  const [, r] = await d.batch([
    d.prepare(`${NOTER} SELECT ?2, ?3, 'edit', json_group_array(p.pid), p.rank, x.value ->> 1, ?4, ?5, ?6, ?7 ${QUI} JOIN prom_props q ON q.pid = p.pid AND q.who = ?3 AND q.war = ?6 AND q.state = 'wait'
      WHERE ${MONTE} AND (q.r <> x.value ->> 1 OR (q.reason <> ?4 AND (?8 = 1 OR ?4 <> ''))) GROUP BY p.rank, x.value ->> 1`).bind(A, now, o.who, reason, o.src, o.war, lot, e),
    d.prepare(`INSERT INTO prom_props (pid, r, r0, reason, who, at, war, src, lot) SELECT p.pid, x.value ->> 1, p.rank, ?4, ?3, ?2, ?6, ?5, ?7 ${QUI} WHERE ${MONTE}
      ON CONFLICT (pid, who, war) WHERE state = 'wait' DO UPDATE SET r = excluded.r, r0 = excluded.r0, reason = CASE WHEN ?8 = 1 OR excluded.reason <> '' THEN excluded.reason ELSE reason END
      RETURNING pid, lot`).bind(A, now, o.who, reason, o.src, o.war, lot, e),
    d.prepare(`${NOTER} SELECT ?1, ?2, 'prop', json_group_array(pid), r0, r, ?3, ?4, war, ?5 FROM prom_props WHERE lot = ?5 GROUP BY r0, r`).bind(now, o.who, reason, o.src, lot),
    bump(env, now)]);
  const L = r.results || [];
  if (!L.length) throw E('prom_nobody');
  return { lot, n: L.length, again: L.filter(x => x.lot !== lot).length };
}

async function retirer(env, who, p, now) {
  const l = [...new Set((Array.isArray(p.ids) ? p.ids : []).map(x => entier(x)))], d = db(env), lot = lotOf(now);
  if (!l.length || l.length > MAX_TO) throw E('invalid_number');
  const ids = JSON.stringify(l), sel = `WHERE id IN (SELECT value FROM json_each(?1)) AND ${OUVERT}`;
  const [, r] = await d.batch([
    d.prepare(`${NOTER} SELECT ?2, ?3, 'off', json_group_array(DISTINCT pid), r0, r, '', 'site', war, ?4 FROM prom_props ${sel} GROUP BY war, r0, r`).bind(ids, now, who, lot),
    d.prepare(`UPDATE prom_props SET state = 'off', x = ?2 ${sel}`).bind(ids, lot),
    bump(env, now)]);
  if (!r.meta.changes) throw E('prom_gone');
  return { lot };
}

/* ---------- réunion ---------- */
// décision d'une ou plusieurs propositions, pour tous les officiers qui ont proposé le même grade au même joueur ; un seul grade accepté par
// joueur : les autres sont refusés d'office (dby à 0), et reviennent à décider si l'accepté ne l'est plus
async function voter(env, who, p, now) {
  const v = String(p.v), L = (Array.isArray(p.list) ? p.list : []).map(x => [entier((x || [])[0]), Number((x || [])[1])]), gens = new Set(L.map(x => x[0]));
  if (!['yes', 'no', 'wait'].includes(v) || !L.length || L.length > 500 || !L.every(x => Number.isInteger(x[1]) && x[1] >= TOP && x[1] <= MEMBRE) || (v === 'yes' && gens.size < L.length)) throw E('invalid_text');
  const d = db(env), A = JSON.stringify(L), G = JSON.stringify([...gens]), un = L.length === 1, [pid, r0] = L[0], war = entier(p.war, 0);
  const cle = "pid || ':' || r IN (SELECT (value ->> 0) || ':' || (value ->> 1) FROM json_each(?1))", dans = `${OUVERT} AND war = ${war} AND ${cle}`;
  const st = [d.prepare(`SELECT COUNT(*) AS n FROM prom_props WHERE ${dans}`).bind(A),
    d.prepare(`UPDATE prom_props SET state = ?2, dby = ?3, dat = ?4 WHERE ${dans} AND (state <> ?2 OR dby = 0)`).bind(A, v, who, now),
    v === 'yes' ? d.prepare(`UPDATE prom_props SET state = 'no', dby = 0, dat = ?3 WHERE state IN ('wait', 'yes') AND war = ${war} AND pid IN (SELECT value FROM json_each(?2)) AND NOT ${cle}`).bind(A, G, now)
      : d.prepare(`UPDATE prom_props SET state = 'wait', dat = ?2 WHERE state = 'no' AND dby = 0 AND war = ${war} AND pid IN (SELECT value FROM json_each(?1))
        AND pid NOT IN (SELECT pid FROM prom_props WHERE war = ${war} AND state = 'yes')`).bind(G, now)];
  if (un) st.push(d.prepare(`DELETE FROM prom_log WHERE act IN ('yes', 'no') AND war = ${war} AND pids = ?1 AND b = ?2 AND at > ?3`).bind(JSON.stringify([pid]), r0, now - 45 * JOUR));
  if (v !== 'wait') {
    st.push(un ? d.prepare(`${NOTER} SELECT ?1, ?2, ?3, json_array(pid), MAX(r0), r, '', 'site', war, ?4 FROM prom_props WHERE ${OUVERT} AND war = ${war} AND pid = ?5 AND r = ?6 GROUP BY pid, r, war`).bind(now, who, v, lotOf(now), pid, r0)
      : d.prepare(`${NOTER} SELECT ?2, ?3, ?4, json_group_array(json_array(pid, r0, r)), 0, 0, '', 'site', war, ?5 FROM (SELECT pid, MAX(r0) AS r0, r, war FROM prom_props WHERE ${dans} GROUP BY pid, r) GROUP BY war`).bind(A, now, who, v, lotOf(now)));
  }
  st.push(bump(env, now));
  const r = await d.batch(st);
  if (!r[0].results[0].n) throw E('prom_gone');
  return { n: r[1].meta.changes };
}

/* ---------- rôles et symboles : file du bot ---------- */
// un joueur : rôle de son nouveau grade à la place de l'ancien, symbole du pseudo ; rend { st, nom } : ok, hand (pseudo à changer à la main),
// ou rien de fait : gone (parti, ou plus aucun grade), haut (déjà plus haut), change (grade changé depuis, donc pas d'annulation)
async function changer(env, run, j, D) {
  const ici = `/guilds/${GUILD}/members/${j.did}`, r = await dc(env, run, 'GET', ici);
  if (r.status === 404) return { st: 'gone' };
  if (!r.ok) throw new Error('lecture ' + r.status);
  const m = await r.json(), u = m.user || {}, siens = m.roles || [], la = rankOf(siens), avant = m.nick || u.global_name || u.username || '?';
  if (la === NO_RANK) return { st: 'gone' };
  if (j.u ? la !== j.a : la < j.b) return { st: j.u ? 'change' : 'haut' };
  const neuf = RANK_IDS[j.b], vieux = siens.filter(x => GRADES.includes(x) && x !== neuf), roles = [...siens.filter(x => !GRADES.includes(x)), neuf], nick = pseudoG(avant, j.b);
  const aRole = vieux.length > 0 || !siens.includes(neuf), aNom = nick !== avant, peutNom = aNom && D.noms;
  const head = { 'X-Audit-Log-Reason': encodeURIComponent(`KRGG HOME : ${j.u ? 'promotion annulée' : 'promotion'}, ${nomL(j.a)} > ${nomL(j.b)}, par ${clean(j.par).slice(0, 40)}`) };
  let q = aRole || peutNom ? await dc(env, run, 'PATCH', ici, { ...(aRole ? { roles } : {}), ...(peutNom ? { nick } : {}) }, head) : null, main = aNom && !D.noms;
  if (q && peutNom && (q.status === 403 || q.status === 400)) {                 // pseudo refusé : le rôle seul
    main = true;
    q = aRole ? await dc(env, run, 'PATCH', ici, { roles }, head) : null;
  }
  if (q && q.status === 403) {                                                  // liste de rôles refusée : un rôle à la fois
    q = await dc(env, run, 'PUT', `${ici}/roles/${neuf}`, undefined, head);
    if (q.status === 403) throw E('prom_rights');
    if (q.ok) for (const x of vieux) { const o = await dc(env, run, 'DELETE', `${ici}/roles/${x}`, undefined, head); if (!o.ok && o.status !== 404) throw new Error('ancien rôle ' + o.status); }
  }
  if (q && q.status === 404) return { st: 'gone' };
  if (q && !q.ok) throw new Error('changement ' + q.status + ' ' + (await q.text()).slice(0, 120));
  return { st: main ? 'hand' : 'ok', nom: main ? avant : nick };
}

// résultats d'un passage, F = [[id, état, pseudo, erreur]] : fiches, historique, propositions et journal d'un coup
const FAITS = "json_each(?1) f JOIN prom_jobs j ON j.id = f.value ->> 0", OK = "f.value ->> 1 IN ('ok', 'hand')";
function noter(env, F, now) {
  const d = db(env), A = JSON.stringify(F);
  return d.batch([
    d.prepare("UPDATE prom_jobs SET state = f.value ->> 1, err = f.value ->> 3, n = n + 1, done = CASE f.value ->> 1 WHEN 'wait' THEN 0 ELSE ?2 END FROM json_each(?1) f WHERE prom_jobs.id = f.value ->> 0").bind(A, now),
    d.prepare(`UPDATE med_people SET rank = z.b, name = z.nom FROM (SELECT j.pid, j.b, f.value ->> 2 AS nom FROM ${FAITS} WHERE ${OK}) z WHERE med_people.pid = z.pid`).bind(A),
    d.prepare(`INSERT INTO prom_hist (pid, a, b, at, who, reason, src, war, lot, ann) SELECT j.pid, j.a, j.b, ?2, j.who, j.reason, j.src, j.war, j.lot, j.src = 'reunion' FROM ${FAITS}
      WHERE ${OK} AND j.u = '' ORDER BY j.id`).bind(A, now),                     // promu en réunion : déjà dans l'annonce
    d.prepare(`UPDATE prom_hist SET off = 1, x = 'u' WHERE off = 0 AND EXISTS (SELECT 1 FROM ${FAITS} WHERE ${OK} AND j.u <> '' AND j.u = prom_hist.lot AND j.pid = prom_hist.pid)`).bind(A),
    // propositions qui n'ont plus d'objet : grade obtenu, ou dépassé ; remises si la promotion est annulée
    d.prepare(`UPDATE prom_props SET state = 'off', x = z.lot FROM (SELECT j.pid, j.b, j.lot FROM ${FAITS} WHERE ${OK} AND j.u = '') z WHERE prom_props.pid = z.pid AND prom_props.r >= z.b AND ${OUVERT}`).bind(A),
    d.prepare(`UPDATE OR IGNORE prom_props SET state = 'wait', x = '' WHERE state = 'off' AND lot <> x AND EXISTS (SELECT 1 FROM ${FAITS} WHERE ${OK} AND j.u <> '' AND j.u = prom_props.x AND j.pid = prom_props.pid)`).bind(A),
    // journal : ceux pour qui rien n'a été fait, ou tout annulé, quittent la ligne
    d.prepare(`UPDATE prom_log SET pids = (SELECT json_group_array(v.value) FROM json_each(prom_log.pids) v WHERE v.value NOT IN
        (SELECT j.pid FROM ${FAITS} WHERE (${OK} AND j.u = prom_log.lot) OR (f.value ->> 1 NOT IN ('ok', 'hand', 'wait') AND j.u = '' AND j.lot = prom_log.lot)))
      WHERE act = 'give' AND lot IN (SELECT CASE j.u WHEN '' THEN j.lot ELSE j.u END FROM ${FAITS})`).bind(A),
    d.prepare("UPDATE prom_log SET hid = 1 WHERE act = 'give' AND hid = 0 AND pids = '[]'"),
    bump(env, now)]);
}

// une douzaine de joueurs au plus, ceux de lot d'abord ; rend 'pris' si un autre passage est en cours, 'droits' si le bot n'a plus le droit
export async function passer(env, run, now, lot = '') {
  const tok = await lock(env, now, VERROU);
  if (!tok) return 'pris';
  const F = [];
  let arret = '', rates = 0;
  try {
    const L = await all(db(env).prepare(`SELECT j.id, j.a, j.b, j.u, j.n, p.did, IFNULL(w.name, '') AS par FROM prom_jobs j JOIN med_people p ON p.pid = j.pid
      LEFT JOIN med_people w ON w.pid = j.who WHERE j.state = 'wait' ORDER BY j.lot <> ?1, j.id LIMIT ${PAR}`).bind(lot));
    if (!L.length) return '';
    const D = await droits(env, run, now);
    if (!D.ok) return 'droits';
    for (const j of L) {
      if (run.max - run.n < 5 || rates > 1) break;
      try { const x = await changer(env, run, j, D); F.push([j.id, x.st, x.nom || '', '']); }
      catch (e) {
        if (['budget', 'busy'].includes(e.message)) break;
        if (e.message === 'prom_rights') { arret = 'droits'; await metaPut(env, DROITS, JSON.stringify({ ...D, ok: false, roles: false }), now).run(); break; }
        console.error('promotion : ' + e); rates++;
        F.push([j.id, j.n + 1 >= ESSAIS ? 'err' : 'wait', '', String(e.message).slice(0, 120)]);
      }
    }
    if (F.length) await noter(env, F, now);
    return arret;
  } finally { await unlock(env, VERROU, tok).catch(() => null); }
}

// où en est une action : n joueurs, ok faits, left à faire, hand pseudos à changer à la main, no : rien de fait [[pid, pourquoi]]
export async function bilan(env, lot) {
  const L = await all(db(env).prepare("SELECT pid, state FROM prom_jobs WHERE lot = ? AND state <> 'off' ORDER BY id").bind(lot)), de = s => L.filter(x => x.state === s);
  return { lot, n: L.length, ok: de('ok').length + de('hand').length, left: de('wait').length, hand: de('hand').map(x => x.pid), no: L.filter(x => !['ok', 'hand', 'wait'].includes(x.state)).map(x => [x.pid, x.state]) };
}

// promouvoir tout de suite : o = { who, to, reason, src, war }
export async function promouvoir(env, run, o, now) {
  const A = demande(o.to), reason = str(o.reason, 0, MAX_REASON), d = db(env), lot = lotOf(now);
  if (!(await droits(env, run, now)).ok && !(await droits(env, run, now, true)).ok) throw E('prom_rights');
  const r = await d.batch([
    d.prepare(`INSERT INTO prom_jobs (pid, a, b, at, lot, who, reason, src, war) SELECT p.pid, p.rank, x.value ->> 1, ?2, ?3, ?4, ?5, 'direct', ?6 ${QUI}
      WHERE ${MONTE} AND NOT EXISTS (SELECT 1 FROM prom_jobs z WHERE z.pid = p.pid AND z.state = 'wait') ORDER BY x.key`).bind(A, now, lot, o.who, reason, o.war),
    d.prepare(`${NOTER} SELECT ?1, who, 'give', json_group_array(pid), a, b, reason, ?2, war, lot FROM prom_jobs WHERE lot = ?3 GROUP BY a, b`).bind(now, o.src, lot),
    bump(env, now)]);
  if (!r[0].meta.changes) throw E('prom_nobody');
  const a = await passer(env, run, now, lot), b = await bilan(env, lot);
  if (a === 'droits' && !b.ok) {                                                // droit retiré entre-temps : rien n'est gardé
    await d.batch([d.prepare('DELETE FROM prom_jobs WHERE lot = ?').bind(lot), d.prepare('DELETE FROM prom_log WHERE lot = ?').bind(lot), bump(env, now)]);
    throw E('prom_rights');
  }
  return b;
}

/* ---------- annuler, remettre ---------- */
const LOT = /^p[a-z0-9]{6,20}$/;
export const lotDe = v => { if (!LOT.test(String(v || ''))) throw E('invalid_text'); return String(v); };
// proposition ou retrait : tout revient comme avant ; promotion tout de suite : le bot remet l'ancien grade, si personne ne l'a changé depuis.
// rend { n } (0 : trop tard), avec en plus le bilan de la file pour une promotion
export async function annuler(env, run, who, lot, now) {
  const d = db(env), jobs = await all(d.prepare("SELECT state FROM prom_jobs WHERE lot = ? AND src = 'direct' AND u = ''").bind(lot));
  if (jobs.length) {
    const lot2 = lotOf(now);
    if (jobs.some(x => x.state !== 'wait') && !(await droits(env, run, now)).ok) throw E('prom_rights');
    const r = await d.batch([
      d.prepare("UPDATE prom_jobs SET state = 'off', done = ?2 WHERE lot = ?1 AND state = 'wait'").bind(lot, now),
      d.prepare(`UPDATE prom_log SET pids = (SELECT json_group_array(v.value) FROM json_each(prom_log.pids) v WHERE v.value NOT IN (SELECT pid FROM prom_jobs WHERE lot = ?1 AND state = 'off')) WHERE lot = ?1 AND act = 'give'`).bind(lot),
      d.prepare("UPDATE prom_log SET hid = 1 WHERE lot = ? AND act = 'give' AND pids = '[]'").bind(lot),
      d.prepare(`INSERT INTO prom_jobs (pid, a, b, at, lot, u, who, src, war) SELECT j.pid, j.b, j.a, ?2, ?3, j.lot, ?4, 'direct', j.war FROM prom_jobs j JOIN med_people p ON p.pid = j.pid
        WHERE j.lot = ?1 AND j.state IN ('ok', 'hand') AND p.rank = j.b AND NOT EXISTS (SELECT 1 FROM prom_jobs z WHERE z.pid = j.pid AND (z.state = 'wait' OR (z.u = ?1 AND z.state IN ('ok', 'hand'))))`).bind(lot, now, lot2, who),
      bump(env, now)]);
    const n = r[0].meta.changes + r[3].meta.changes;
    if (r[3].meta.changes) await passer(env, run, now, lot2);
    return { ...await bilan(env, lot2), n };
  }
  const r = await d.batch([
    d.prepare("UPDATE prom_props SET state = 'off', x = ?1 WHERE lot = ?1 AND state = 'wait'").bind(lot),
    d.prepare("UPDATE OR IGNORE prom_props SET state = 'wait', x = '' WHERE x = ?1 AND lot <> ?1 AND state = 'off'").bind(lot)]);
  const n = r.reduce((s, x) => s + x.meta.changes, 0);
  if (n) await d.batch([d.prepare("UPDATE prom_log SET hid = 1 WHERE lot = ? AND act <> 'edit'").bind(lot), bump(env, now)]);
  return { n };
}
export async function remettre(env, lot, now) {
  const d = db(env), r = await d.prepare("UPDATE OR IGNORE prom_props SET state = 'wait', x = '' WHERE x = ?1 AND lot = ?1 AND state = 'off'").bind(lot).run(), n = r.meta.changes;
  if (n) await d.batch([d.prepare('UPDATE prom_log SET hid = 0 WHERE lot = ?').bind(lot), bump(env, now)]);
  return { n };
}

/* ---------- reprise de l'ancienne liste ---------- */
// POST /promotions { data, sig } : promotions notées avant dans un Google Doc, ajoutées une seule fois à la demande d'Ari (1er janvier 2027), au
// nom de l'officier qui les propose. Des propositions seulement : aucun rôle ne change sur Discord. Les noms ne passent pas par ce dépôt public ;
// sig : comme la reprise des médailles (signe), ici seulement la clé publique. data = { at : heure de la signature, 10 min au plus, by : pid de
// l'officier, to : [[pid, grade], …] } ; sans to : les joueurs, pour retrouver chacun (rien n'est écrit). Refusée dès qu'une reprise a été faite
const CLE_LISTE = '69d114797763c0a7b0db9e508f7c10b029d3d6a216ba38c3a2cfde0f37a80500', REPRISE = 'prom:liste';
export async function repriseListe(env, p, now) {
  const x = JSON.parse(await signe(p, String(env.PROM_KEY || CLE_LISTE)));          // PROM_KEY : autre clé publique (banc de test)
  if (!(Math.abs(now - x.at) < 6e5)) throw E('forbidden');
  await schemaMed(env);
  if ((await metaGet(env, [REPRISE]))[REPRISE]) throw E('med_done');
  if (!x.to) return raw((await db(env).prepare('SELECT json_group_array(json_array(pid, name, rank, here)) AS j FROM med_people').first()).j);
  const r = await proposer(env, { who: entier(x.by), to: x.to, reason: '', src: 'gdoc', war: await guerre(env) }, now);
  await metaPut(env, REPRISE, r.lot, now).run();
  return r;
}

/* ---------- avant l'annonce ---------- */
// joueurs acceptés dont Discord refusera le pseudo : ils ont un rôle placé au-dessus de celui du bot ; une requête par joueur, 35 au plus
async function verifier(env, p, now) {
  const run = runOf(), D = await droits(env, run, now), main = [];
  if (!D.ok) return { main, vu: 0 };
  const L = await all(db(env).prepare("SELECT DISTINCT q.pid, p.did FROM prom_props q JOIN med_people p ON p.pid = q.pid WHERE q.war = ? AND q.state = 'yes' AND p.here = 1 ORDER BY q.pid LIMIT 35").bind(entier(p.war, 0)));
  let vu = 0;
  for (const x of L) {
    let r;
    try { r = await dc(env, run, 'GET', `/guilds/${GUILD}/members/${x.did}`); } catch (e) { break; }
    if (!r.ok && r.status !== 404) break;
    vu++;
    if (!D.noms || (r.ok && ((await r.json()).roles || []).some(y => D.sur.includes(y)))) main.push(x.pid);
  }
  return { main, vu };
}

// pour /ping (rien de secret)
export async function promInfo(env) {
  try {
    const d = db(env), m = await metaGet(env, ['med:tables', DROITS, 'prom:job']);
    if (!m['med:tables']) return null;
    const r = await d.prepare(`SELECT (SELECT COUNT(*) FROM prom_props WHERE state = 'wait') AS w, (SELECT COUNT(*) FROM prom_hist WHERE off = 0) AS h,
      (SELECT COUNT(*) FROM prom_jobs WHERE state = 'wait') AS j, (SELECT COUNT(*) FROM prom_jobs WHERE state = 'err') AS e`).first();
    return { waiting: r.w, given: r.h, jobs: r.j, failed: r.e, job: !!m['prom:job'], bot: m[DROITS] ? public_(obj(m[DROITS].v)) : null };
  } catch (e) { return { err: String(e.message).slice(0, 120) }; }
}

/* ---------- actions du site ---------- */
export async function promotions(env, c, a, p, now, D) {
  await schemaMed(env);
  if (a === 'promMine') return mienne(env, c);
  if (c.u.role !== 'admin') throw E('forbidden');
  if (a === 'promList') return liste(env, c, p, now);
  if (a === 'promFiche') return fiche(env, p);
  if (a === 'promLog') return journal(env, p);
  if (a === 'promDroits') return public_(await droits(env, runOf(), now, !!p.force));
  if (a === 'promVerif') return verifier(env, p, now);
  if (a === 'promSuite') { const lot = lotDe(p.lot), x = await passer(env, runOf(), now, lot); return { ...await bilan(env, lot), stop: x }; }
  if (a === 'promRedo') return remettre(env, lotDe(p.lot), now);
  if (a === 'promNote') {
    await db(env).batch([db(env).prepare("UPDATE prom_log SET reason = ?2 WHERE lot = ?1 AND act = 'off'").bind(lotDe(p.lot), str(p.reason, 0, MAX_REASON)), bump(env, now)]);
    return { ok: true };
  }
  const who = await moi(env, c, now);
  if (a === 'promUndo') return annuler(env, runOf(), who, lotDe(p.lot), now);
  if (a === 'promProp') return proposer(env, { who, to: p.to, reason: p.reason, src: 'site', war: c.war.n, edit: !!p.edit }, now);
  if (a === 'promNow') return promouvoir(env, runOf(), { who, to: p.to, reason: p.reason, src: 'site', war: c.war.n }, now);
  if (a === 'promOff') return retirer(env, who, p, now);
  if (a === 'promVote') return voter(env, who, p, now);
  if (a === 'promSalons') return D.salons(env, now, 'prom:salon');
  if (a === 'promVoix') return D.voix(env, now);
  if (a === 'promAnn') return D.annoncer(env, who, p, now);
  throw E('unknown_action');
}
