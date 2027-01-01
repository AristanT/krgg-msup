// KRGG HOME - médailles Foxhole (Worker « krgg-api », base D1), demande d'Ari du 31 décembre 2026, d'après la présentation qu'il a validée.
// Avant, les médailles étaient des rôles Discord, puis une page du wiki (Data:Discord/User.tab, export de novembre 2025) : cette page a été
// reprise ici une seule fois (POST /medailles, voir plus bas) et tout se passe maintenant sur KRGG HOME et sur Discord (salon-med.js).
//
// Règles : pendant la guerre, un officier propose une médaille pour un ou plusieurs joueurs (raison facultative) ; les propositions sont
// visibles par les officiers seulement ; la réunion de fin de guerre les accepte ou les refuse ; à l'annonce, les médailles acceptées passent
// sur les fiches. Un officier peut aussi donner une médaille tout de suite, sans réunion. Une médaille déjà obtenue peut l'être encore une
// fois (« ×2 »). Chaque action d'un officier est notée dans le journal (med_log). Médailles de service (un à six ans) : jamais proposées ni
// enregistrées, calculées avec la date d'arrivée (js/medcalc.js, commun au site et à ce Worker).
//
// Actions du site (officier = admin de KRGG HOME ; medMine : tout membre) :
//   medList { v }                         joueurs, propositions, grades ; { same } si rien n'a changé depuis la version v
//   medFiche { pid }                      médailles d'un joueur : date, guerre, officier, raison
//   medLog { avant }                      journal, 300 lignes à la fois
//   medProp { to, m, reason, now }        proposer (ou donner : now) des médailles à des joueurs
//   medEdit { pid, m, war, reason }       raison d'une proposition : la sienne, ou la sienne ajoutée à celle d'un autre officier
//   medOff { ids } / medTake { gid }      retirer une proposition / une médaille déjà donnée
//   medUndo { lot } / medRedo { lot }     annuler ou remettre une action (proposition, don ou retrait)
//   medNote { lot, reason }               commentaire d'un retrait, ajouté après coup
//   medVote { list, v, war }              réunion d'une guerre : yes, no ou wait pour [[pid, médaille], …]
//   medSalons / medVoix / medAnn          Discord : salons où écrire, salons vocaux, annonce (salon-med.js)
//   medMine                               sa propre fiche, sans nom d'officier ni raison
// Le site ne reçoit jamais un identifiant Discord : seulement pid, un numéro propre à cette base, et la clé de la photo (GET /photo/…, plus bas).

import MED from '../../data/medailles.json' with { type: 'json' };
import { NO_RANK, MAX_REASON, MAX_TO, canGive } from '../../js/medcalc.js';
import { E, raw, str, obj, newId, sha256 } from './util.js';
import { db, all, metaGet, metaPut, schemaMed } from './db.js';
import { GUILD, dc } from './salon.js';

// grades Foxhole, du plus haut au plus bas (DC_RANKS de Code.gs) ; rank = place dans cette liste
export const RANK_IDS = ['1447590671874658365', '816614320217260072', '880522838237384744', '880533926651789362', '880533926538510366', '815568617718415412',
  '880533927314456607', '880541370920620112', '844969020418687017'];
const PAGE = 300, CYCLE = 6 * 36e5;       // membres du serveur lus par passage du Cron (Discord : 1 000 au plus), liste entière relue toutes les 6 h
const LIGNES = 300, MAX_M = 12;           // lignes du journal par demande, médailles d'une même proposition
export const VER = 'med:pv';
const RANGS = 'med:rangs', SYNC = 'med:sync', WIKI = 'med:wiki', LUS = 'med:page';
export const OUVERT = "state IN ('wait', 'yes', 'no')";                     // proposition pas encore annoncée
export const DERNIERE = 'med:annonce';    // dernière annonce : { at, war, n, p, name }

/* ---------- personnes ---------- */
export const didOf = key => String(key || '').replace(/^d:/, '');
export const rankOf = roles => { const k = RANK_IDS.findIndex(r => (roles || []).includes(r)); return k < 0 ? NO_RANK : k; };
// version des données : le site ne relit tout que si elle a changé
export const bump = (env, now) => metaPut(env, VER, String(now), now);

// mise à jour d'une fiche déjà connue : pseudo, grade et photo du moment, date d'arrivée la plus ancienne (le wiki garde celle d'avant un départ)
const MAJ = `ON CONFLICT (did) DO UPDATE SET name = excluded.name, rank = excluded.rank, av = excluded.av, here = 1,
  joined = CASE WHEN joined > 0 AND (excluded.joined = 0 OR joined < excluded.joined) THEN joined ELSE excluded.joined END
  WHERE name <> excluded.name OR rank <> excluded.rank OR av <> excluded.av OR here <> 1 OR joined = 0 OR (excluded.joined > 0 AND excluded.joined < joined)`;

// grade que le bot est en train de changer, ou vient de changer (promotions.js) : la personne n'est pas relue, ce qui arrive de Discord date
// peut-être d'avant ; ?3 : heure de la lecture moins CALME
const CALME = 12e4;
const EN_COURS = "(SELECT q.did FROM prom_jobs j JOIN med_people q ON q.pid = j.pid WHERE j.state = 'wait' OR j.done > ?3)";
// grade changé à la main sur Discord, vu en relisant quelqu'un de déjà connu : noté dans l'historique et le journal des promotions, et les
// propositions qui n'ont plus d'objet sont retirées. vus : requête des personnes lues (did, rank), un (?1) : son paramètre ; avant la mise à jour
function aLaMain(d, vus, un, now) {
  const lot = newId('h', now), W = "IFNULL((SELECT v ->> '$.n' FROM meta WHERE k = 'war'), 0)";
  return [
    d.prepare(`INSERT INTO prom_hist (pid, a, b, at, src, war, lot) SELECT p.pid, p.rank, x.rank, ?2, 'main', ${W}, ?4 FROM (${vus}) x JOIN med_people p ON p.did = x.did
      WHERE p.here = 1 AND p.seen > 0 AND p.rank < ${NO_RANK} AND x.rank < ${NO_RANK} AND p.rank <> x.rank AND p.did NOT IN ${EN_COURS}`).bind(un, now, now - CALME, lot),
    d.prepare(`INSERT INTO prom_log (at, act, pids, a, b, src, war, lot) SELECT MAX(at), 'main', json_group_array(pid), a, b, 'discord', MAX(war), ?1 FROM prom_hist WHERE lot = ?1 GROUP BY a, b`).bind(lot),
    d.prepare(`UPDATE prom_props SET state = 'off', x = ?1 WHERE ${OUVERT} AND EXISTS (SELECT 1 FROM prom_hist h WHERE h.lot = ?1 AND h.pid = prom_props.pid AND h.b <= prom_props.r)`).bind(lot)];
}

// personnes vues sur Discord (commande, salon vocal) : L = [{ did, name, rank, joined, av }] ; rend une Map did -> { pid, name, rank, joined }
export async function personnes(env, L, now) {
  await schemaMed(env);
  const d = db(env), js = JSON.stringify(L.map(x => [String(x.did), String(x.name || '?').slice(0, 64), x.rank, Number(x.joined) || 0, x.av || '']));
  const [, , , w, r] = await d.batch([
    ...aLaMain(d, 'SELECT value ->> 0 AS did, value ->> 2 AS rank FROM json_each(?1)', js, now),
    d.prepare(`INSERT INTO med_people (did, name, rank, joined, here, seen, av) SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3, 1, ?2, value ->> 4 FROM json_each(?1)
      WHERE value ->> 0 NOT IN ${EN_COURS} ${MAJ}`).bind(js, now, now - CALME),
    d.prepare('SELECT pid, did, name, rank, joined FROM med_people WHERE did IN (SELECT value ->> 0 FROM json_each(?1))').bind(js)
  ]);
  if (w.meta && w.meta.changes) await bump(env, now).run();
  return new Map((r.results || []).map(x => [x.did, x]));
}
// photo de profil : celle choisie pour ce serveur, sinon celle du compte ; vide : aucune
export const photoDe = (m, u) => m.avatar ? 'g' + m.avatar : u.avatar ? 'u' + u.avatar : '';
// personne d'une interaction Discord (membre signé par Discord)
export const depuis = (m, u) => ({ did: String((u || m.user || {}).id || ''), name: m.nick || (u || m.user || {}).global_name || (u || m.user || {}).username || '?',
  rank: rankOf(m.roles), joined: Date.parse(m.joined_at || '') || 0, av: photoDe(m, u || m.user || {}) });

// officier connecté au site : sa fiche, créée au besoin (son grade arrive avec la lecture des membres du serveur)
export async function moi(env, c, now) {
  const d = db(env), q = d.prepare('SELECT pid FROM med_people WHERE did = ?').bind(didOf(c.u.email)), r = await q.first();
  if (r) return r.pid;
  await d.prepare(`INSERT INTO med_people (did, name, rank, here, seen) VALUES (?, ?, ${NO_RANK}, 1, ?) ON CONFLICT (did) DO NOTHING`).bind(didOf(c.u.email), c.u.pseudo || '?', now).run();
  return (await q.first()).pid;
}

/* ---------- photos Discord ---------- */
// GET /photo/<pid>-<clé>.webp : photo de profil d'une personne, prise chez Discord et rendue telle quelle ; rien n'en est gardé ici, sauf son
// empreinte (av). La clé, fin de cette empreinte, part avec la liste des joueurs (officiers) ou la fiche (la personne elle-même) : le site n'a ni
// l'identifiant Discord ni une adresse facile à deviner. Nouvelle photo, nouvelle clé : le navigateur peut garder l'image
export const CLE = 'substr(p.av, -10)';
const adresse = (env, p) => `${env.DISCORD_CDN || 'https://cdn.discordapp.com'}/${p.av[0] === 'g' ? `guilds/${GUILD}/users/${p.did}/avatars` : `avatars/${p.did}`}/${p.av.slice(1)}.webp?size=128`;
export async function photo(env, path) {
  const x = /^\/photo\/(\d{1,9})-(\w{10})\.webp$/.exec(path);
  const p = x && await db(env).prepare(`SELECT did, av FROM med_people p WHERE pid = ? AND ${CLE} = ?`).bind(Number(x[1]), x[2]).first();
  if (!p || !/^[gu]\w+$/.test(p.av)) return null;
  const r = await fetch(adresse(env, p)), type = r.headers.get('Content-Type') || '';
  if (!r.ok || !/^image\//.test(type)) return null;
  return new Response(r.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
}

/* ---------- lecture ---------- */
// réponses fabriquées en JSON par la base et rendues telles quelles (10 ms de calcul par requête, offre gratuite)
const GENS = `SELECT json_group_array(json_array(p.pid, p.name, p.rank, p.joined, p.here, IFNULL(g.m, ''), ${CLE})) AS j FROM med_people p
  LEFT JOIN (SELECT pid, group_concat(m, ' ') AS m FROM med_given WHERE off = 0 GROUP BY pid) g ON g.pid = p.pid`;
const PROPS = "SELECT json_group_array(json_array(id, pid, m, reason, who, at, src, state, war)) AS j FROM med_props WHERE " + OUVERT;
const J = r => ((r.results || [])[0] || {}).j || '[]';
const js = (m, k, vide) => m[k] && m[k].v ? m[k].v : vide;

async function liste(env, c, p, now) {
  const me = await moi(env, c, now), m = await metaGet(env, [VER, RANGS, DERNIERE]), v = js(m, VER, '0');
  if (p.v && String(p.v) === v) return { same: true, v };
  const d = db(env), [g, pr] = await d.batch([d.prepare(GENS), d.prepare(PROPS)]);
  return raw(`{"v":${JSON.stringify(v)},"me":${me},"people":${J(g)},"props":${J(pr)},"ranks":${js(m, RANGS, 'null')},"ann":${js(m, DERNIERE, 'null')}}`);
}

async function mienne(env, c) {
  const d = db(env), did = didOf(c.u.email);
  const [p, g, m] = await d.batch([
    d.prepare(`SELECT json_array(pid, name, rank, joined, here, '', ${CLE}) AS j FROM med_people p WHERE did = ?`).bind(did),
    d.prepare(`SELECT json_group_array(json_array(g.m, g.at, g.war, g.src)) AS j FROM med_given g JOIN med_people p ON p.pid = g.pid WHERE p.did = ? AND g.off = 0`).bind(did),
    d.prepare(`SELECT v AS j FROM meta WHERE k = '${RANGS}'`)
  ]);
  return raw(`{"p":${(p.results || []).length ? J(p) : 'null'},"g":${J(g)},"ranks":${(m.results || []).length ? J(m) : 'null'}}`);
}

export const entier = (v, min = 1) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < min) throw E('invalid_number'); return n; };

async function fiche(env, p) {
  const r = await db(env).prepare(`SELECT json_group_array(json_array(gid, m, at, war, who, reason, src)) AS j FROM
    (SELECT * FROM med_given WHERE pid = ? AND off = 0 ORDER BY gid DESC)`).bind(entier(p.pid)).first();
  return raw(`{"pid":${entier(p.pid)},"g":${r.j}}`);
}

async function journal(env, p) {
  const avant = p.avant === undefined ? Number.MAX_SAFE_INTEGER : entier(p.avant);
  const r = await db(env).prepare(`SELECT json_group_array(json_array(id, at, who, act, json(pids), m, reason, src, war, lot)) AS j FROM
    (SELECT * FROM med_log WHERE hid = 0 AND id < ?1 ORDER BY id DESC LIMIT ${LIGNES})`).bind(avant).first();
  return raw(`{"n":${LIGNES},"l":${r.j}}`);
}

/* ---------- proposer, donner, retirer ---------- */
const NOTER = 'INSERT INTO med_log (at, who, act, pids, m, reason, src, war, lot)';
const lotOf = now => newId('m', now);
const pids = l => { const a = [...new Set((Array.isArray(l) ? l : []).map(x => entier(x)))]; if (!a.length || a.length > MAX_TO) throw E('invalid_number'); return a; };

// o = { who, to: [pid], ms: [médaille], reason, src, war, direct } ; rend { lot, n, again } (again : déjà proposées par le même officier et
// encore en attente, seule la raison change). Une ligne de journal par médaille
export async function proposer(env, o, now) {
  const to = pids(o.to), ms = [...new Set((Array.isArray(o.ms) ? o.ms : []).map(String))];
  if (!ms.length || ms.length > MAX_M || !ms.every(m => canGive(MED, m))) throw E('med_medal');
  const reason = str(o.reason, 0, MAX_REASON), d = db(env), lot = lotOf(now), A = JSON.stringify(to), M = JSON.stringify(ms);
  const qui = 'FROM json_each(?2) x JOIN med_people p ON p.pid IN (SELECT value FROM json_each(?1))';
  const ajout = o.direct
    ? d.prepare(`INSERT INTO med_given (pid, m, reason, who, at, war, src, lot) SELECT p.pid, x.value, ?3, ?4, ?5, ?6, 'direct', ?7 ${qui} RETURNING pid, m, lot`).bind(A, M, reason, o.who, now, o.war, lot)
    : d.prepare(`INSERT INTO med_props (pid, m, reason, who, at, war, src, lot) SELECT p.pid, x.value, ?3, ?4, ?5, ?6, ?7, ?8 ${qui} WHERE true
        ON CONFLICT (pid, m, who, war) WHERE state = 'wait' DO UPDATE SET reason = CASE WHEN excluded.reason <> '' THEN excluded.reason ELSE reason END
        RETURNING pid, m, lot`).bind(A, M, reason, o.who, now, o.war, o.src, lot);
  // journal, une ligne par médaille : les joueurs pour qui c'est nouveau ; à part, ceux dont cet officier change la raison
  const [, r] = await d.batch([
    d.prepare(`${NOTER} SELECT ?1, ?2, 'edit', json_group_array(pid), m, ?3, ?4, war, ?5 FROM med_props WHERE ?9 = 0 AND ?3 <> '' AND reason <> ?3
      AND who = ?2 AND war = ?6 AND state = 'wait' AND pid IN (SELECT value FROM json_each(?7)) AND m IN (SELECT value FROM json_each(?8)) GROUP BY m`)
      .bind(now, o.who, reason, o.src, lot, o.war, A, M, o.direct ? 1 : 0),
    ajout,
    d.prepare(`${NOTER} SELECT ?1, ?2, ?3, json_group_array(pid), m, ?4, ?5, war, ?6 FROM ${o.direct ? 'med_given' : 'med_props'} WHERE lot = ?6 GROUP BY m`)
      .bind(now, o.who, o.direct ? 'give' : 'prop', reason, o.src, lot),
    bump(env, now)]);
  const L = r.results || [];
  if (!L.length) throw E('med_nobody');
  return { lot, n: L.length, again: L.filter(x => x.lot !== lot).length };
}

// les autres officiers qui ont déjà proposé la même chose à ces joueurs, pour la même guerre : [{ pid, who, name }], dans l'ordre de leurs
// propositions ; quoi = [table, colonne, valeur] : une médaille, ou un grade (promotions) ; did : celui qui parle, pas compté
export const autres = (env, [table, col, v], pids, did, war) => all(db(env).prepare(`SELECT q.pid, q.who, w.name FROM ${table} q JOIN med_people w ON w.pid = q.who
  WHERE q.${col} = ?1 AND q.war = ?2 AND w.did <> ?3 AND q.${OUVERT} AND q.pid IN (SELECT value FROM json_each(?4)) GROUP BY q.pid, q.who ORDER BY MIN(q.id)`).bind(v, war, did, JSON.stringify(pids)));

// raison d'une proposition : un officier ne change que la sienne ; sur celle d'un autre, il ajoute la sienne (même décision de réunion)
async function modifier(env, who, p, now) {
  const pid = entier(p.pid), m = String(p.m), reason = str(p.reason, 0, MAX_REASON), d = db(env), lot = lotOf(now);
  if (!canGive(MED, m)) throw E('med_medal');
  const ici = `pid = ?1 AND m = ?2 AND war = ${entier(p.war, 0)} AND ${OUVERT}`, sienne = `EXISTS (SELECT 1 FROM med_props WHERE ${ici} AND who = ?3)`;
  const r = await d.batch([
    d.prepare(`${NOTER} SELECT ?5, ?3, CASE WHEN ${sienne} THEN 'edit' ELSE 'prop' END, json_array(pid), m, ?4, 'site', war, ?6 FROM med_props WHERE ${ici} ORDER BY id LIMIT 1`).bind(pid, m, who, reason, now, lot),
    d.prepare(`UPDATE med_props SET reason = ?4 WHERE ${ici} AND who = ?3`).bind(pid, m, who, reason),
    d.prepare(`INSERT INTO med_props (pid, m, reason, who, at, war, src, state, dby, dat, lot)
      SELECT pid, m, ?4, ?3, ?5, war, 'site', state, dby, dat, ?6 FROM med_props WHERE ${ici} AND NOT ${sienne} ORDER BY id LIMIT 1`).bind(pid, m, who, reason, now, lot),
    bump(env, now)]);
  if (!r[0].meta.changes) throw E('med_gone');
  return { lot };
}

const LOT = /^m[a-z0-9]{6,20}$/;
const lotDe = p => { if (!LOT.test(String(p.lot || ''))) throw E('invalid_text'); return String(p.lot); };

// annuler une action : ce qu'elle a ajouté est retiré, ce qu'elle a retiré est remis ; sa ligne du journal disparaît (pas celle d'une raison
// changée, qui reste changée). Rend le nombre de lignes touchées (0 : déjà annoncé, ou déjà annulé)
export async function annuler(env, lot, now) {
  const d = db(env), r = await d.batch([
    d.prepare("UPDATE med_props SET state = 'off', x = ?1 WHERE lot = ?1 AND state = 'wait'").bind(lot),
    d.prepare("UPDATE OR IGNORE med_props SET state = 'wait', x = '' WHERE x = ?1 AND lot <> ?1 AND state = 'off'").bind(lot),
    d.prepare('UPDATE med_given SET off = 1, x = ?1 WHERE lot = ?1 AND off = 0').bind(lot),
    d.prepare("UPDATE med_given SET off = 0, x = '' WHERE x = ?1 AND lot <> ?1").bind(lot)
  ]);
  const n = r.reduce((s, x) => s + ((x.meta || {}).changes || 0), 0);
  if (n) await d.batch([d.prepare("UPDATE med_log SET hid = 1 WHERE lot = ? AND act <> 'edit'").bind(lot), bump(env, now)]);
  return n;
}
// remettre une action qui avait ajouté quelque chose, après « Annuler »
export async function remettre(env, lot, now) {
  const d = db(env), r = await d.batch([
    d.prepare("UPDATE OR IGNORE med_props SET state = 'wait', x = '' WHERE x = ?1 AND lot = ?1 AND state = 'off'").bind(lot),
    d.prepare("UPDATE med_given SET off = 0, x = '' WHERE x = ?1 AND lot = ?1").bind(lot)
  ]);
  const n = r.reduce((s, x) => s + ((x.meta || {}).changes || 0), 0);
  if (n) await d.batch([d.prepare('UPDATE med_log SET hid = 0 WHERE lot = ?').bind(lot), bump(env, now)]);
  return n;
}

async function retirer(env, who, p, now) {
  const d = db(env), ids = JSON.stringify(pids(p.ids)), lot = lotOf(now), sel = 'FROM med_props WHERE id IN (SELECT value FROM json_each(?1)) AND ' + OUVERT;
  const [, r] = await d.batch([
    d.prepare(`${NOTER} SELECT ?2, ?3, 'off', json_array(pid), m, '', 'site', war, ?4 ${sel} GROUP BY pid, m`).bind(ids, now, who, lot),
    d.prepare("UPDATE med_props SET state = 'off', x = ?2 WHERE id IN (SELECT value FROM json_each(?1)) AND " + OUVERT).bind(ids, lot),
    bump(env, now)]);
  if (!r.meta.changes) throw E('med_gone');
  return { lot };
}
async function reprendre(env, who, p, now) {
  const d = db(env), gid = entier(p.gid), lot = lotOf(now);
  const [, r] = await d.batch([
    d.prepare(`${NOTER} SELECT ?2, ?3, 'take', json_array(pid), m, '', 'site', war, ?4 FROM med_given WHERE gid = ?1 AND off = 0`).bind(gid, now, who, lot),
    d.prepare('UPDATE med_given SET off = 1, x = ?2 WHERE gid = ?1 AND off = 0').bind(gid, lot),
    bump(env, now)]);
  if (!r.meta.changes) throw E('med_gone');
  return { lot };
}

/* ---------- réunion ---------- */
// décision d'une ou plusieurs propositions, pour tous les officiers qui ont proposé la même médaille au même joueur ; le journal ne garde que
// la dernière décision de chaque proposition prise une par une
async function voter(env, who, p, now) {
  const v = String(p.v), L = (Array.isArray(p.list) ? p.list : []).map(x => [entier((x || [])[0]), String((x || [])[1])]);
  if (!['yes', 'no', 'wait'].includes(v) || !L.length || L.length > 500 || !L.every(x => canGive(MED, x[1]))) throw E('invalid_text');
  const d = db(env), A = JSON.stringify(L), un = L.length === 1, [pid, m] = L[0], qui = un ? JSON.stringify([pid]) : A;
  const war = entier(p.war, 0), dans = `${OUVERT} AND war = ${war} AND pid || ':' || m IN (SELECT (value ->> 0) || ':' || (value ->> 1) FROM json_each(?1))`;
  const st = [d.prepare(`SELECT COUNT(*) AS n, MAX(war) AS war FROM med_props WHERE ${dans}`).bind(A),
    d.prepare(`UPDATE med_props SET state = ?2, dby = ?3, dat = ?4 WHERE ${dans} AND state <> ?2`).bind(A, v, who, now)];
  if (un) st.push(d.prepare("DELETE FROM med_log WHERE act IN ('yes', 'no') AND war = ?4 AND pids = ?1 AND m = ?2 AND at > ?3").bind(qui, m, now - 45 * 864e5, war));
  if (v !== 'wait') st.push(d.prepare(`${NOTER} SELECT ?2, ?3, ?4, ?5, ?6, '', 'site', MAX(war), ?7 FROM med_props WHERE ${dans} HAVING COUNT(*) > 0`).bind(A, now, who, v, qui, un ? m : '', lotOf(now)));
  st.push(bump(env, now));
  const r = await d.batch(st);
  if (!r[0].results[0].n) throw E('med_gone');
  return { n: r[1].meta.changes };
}

/* ---------- reprise du wiki ---------- */
// POST /medailles { data, sig } : liste des médaillés du wiki, envoyée une seule fois, depuis une page du wiki, le jour de la mise en ligne.
// Elle contient des identifiants Discord : elle ne passe ni par ce dépôt public ni par le site. sig = signature Ed25519 de l'empreinte
// SHA-256 de data (en hexadécimal), faite dans l'espace de travail de Claude ; ici, seulement la clé publique. Refusée dès qu'une reprise a été faite.
// data = { by: [did, pseudo], l: [[did, pseudo, date d'arrivée (ms), [médailles]], …] }
const CLE_WIKI = '7717287aaeca5bf37ec5f590a6f0b537b3281317244121e027c0a6a02b7d0e4a';
const octets = h => new Uint8Array((String(h).match(/[0-9a-f]{2}/gi) || []).map(b => parseInt(b, 16)));
// rend data si sa signature est bonne pour cette clé publique
export async function signe(p, hex) {
  const data = String(p.data || ''), cle = await crypto.subtle.importKey('raw', octets(hex), { name: 'Ed25519' }, false, ['verify']);
  if (!/^[0-9a-f]{128}$/.test(String(p.sig || '')) || !await crypto.subtle.verify('Ed25519', cle, octets(p.sig), new TextEncoder().encode(await sha256(data)))) throw E('forbidden');
  return data;
}
export async function repriseWiki(env, p, now) {
  const data = await signe(p, String(env.MED_KEY || CLE_WIKI));   // MED_KEY : autre clé publique (banc de test)
  await schemaMed(env);
  if ((await metaGet(env, [WIKI]))[WIKI]) throw E('med_done');
  const d = db(env), x = JSON.parse(data);
  const r = await d.batch([
    d.prepare(`INSERT INTO med_people (did, name, rank, joined, here, seen) SELECT value ->> 0, value ->> 1, ${NO_RANK}, value ->> 2, 0, 0 FROM json_each(?1, '$.l') WHERE true
      ON CONFLICT (did) DO UPDATE SET joined = CASE WHEN joined > 0 AND (excluded.joined = 0 OR joined < excluded.joined) THEN joined ELSE excluded.joined END`).bind(data),
    d.prepare(`INSERT INTO med_people (did, name, here) VALUES (?, ?, 0) ON CONFLICT (did) DO NOTHING`).bind(String(x.by[0]), String(x.by[1])),
    d.prepare(`INSERT INTO med_given (pid, m, src, lot) SELECT p.pid, m.value, 'wiki', 'wiki' FROM json_each(?1, '$.l') l JOIN med_people p ON p.did = l.value ->> 0 JOIN json_each(l.value, '$[3]') m`).bind(data),
    d.prepare(`${NOTER} VALUES (?1, (SELECT pid FROM med_people WHERE did = ?2), 'wiki', '[]', '', (SELECT COUNT(DISTINCT pid) || ' ' || COUNT(*) FROM med_given WHERE src = 'wiki'), 'site', 0, 'wiki')`)
      .bind(now, String(x.by[0])),
    metaPut(env, WIKI, String(now), now), bump(env, now)]);
  return { people: r[0].meta.changes, given: r[2].meta.changes };
}

/* ---------- membres du serveur (Cron) ---------- */
// pseudo, grade, date d'arrivée et photo des membres : la réponse de Discord (300 membres, environ 300 Ko) est donnée telle quelle à la base, une seule
// fois (meta « med:page », effacée dans le même lot), qui en garde seulement ceux qui ont un grade Foxhole ou déjà une fiche ; rien n'est
// relu ici (10 ms de calcul par passage, offre gratuite). Robots ignorés
const PAGES = `(SELECT v FROM meta WHERE k = '${LUS}')`;
const VUS = `SELECT m.value ->> '$.user.id' AS did,
      COALESCE(m.value ->> '$.nick', m.value ->> '$.user.global_name', m.value ->> '$.user.username', '?') AS name,
      IFNULL((SELECT MIN(r.key) FROM json_each(?1) r WHERE r.value IN (SELECT x.value FROM json_each(m.value, '$.roles') x)), ${NO_RANK}) AS rank,
      CAST(IFNULL(strftime('%s', substr(m.value ->> '$.joined_at', 1, 19)), 0) AS INTEGER) * 1000 AS joined,
      COALESCE('g' || (m.value ->> '$.avatar'), 'u' || (m.value ->> '$.user.avatar'), '') AS av
    FROM json_each(${PAGES}) m WHERE IFNULL(m.value ->> '$.user.bot', 0) <> 1`;
const MEMBRES = `INSERT INTO med_people (did, name, rank, joined, here, seen, av) SELECT did, name, rank, joined, 1, ?2, av FROM (${VUS})
  WHERE (rank < ${NO_RANK} OR did IN (SELECT did FROM med_people)) AND did NOT IN ${EN_COURS} ${MAJ}`;

// juste après l'arrivée des photos (version 3 des tables) : les officiers qui ont déjà fait quelque chose, un par un, sans attendre leur tour dans la
// liste ; puis, à chaque lecture, une photo demandée à Discord pour rien, pour savoir qu'il les donne au Worker : rend sa réponse (/ping, cdn)
async function photos(env, run, lire, now) {
  const d = db(env), L = [];
  for (const { did } of lire ? await all(d.prepare(`SELECT did FROM med_people WHERE here = 1 AND pid IN (SELECT who FROM med_log UNION SELECT who FROM prom_log UNION SELECT who FROM med_props
      UNION SELECT who FROM prom_props) ORDER BY rank LIMIT 20`)) : []) {
    const r = /^\d+$/.test(did) ? await dc(env, run, 'GET', `/guilds/${GUILD}/members/${did}`) : {};
    if (r.ok) L.push(depuis(await r.json()));
  }
  if (L.length) await personnes(env, L, now);
  const p = await d.prepare("SELECT did, av FROM med_people WHERE here = 1 AND av <> '' ORDER BY rank LIMIT 1").first();
  if (!p) return 0;
  run.n++;
  const r = await fetch(adresse(env, p));
  if (r.body) await r.body.cancel().catch(() => null);
  return r.status;
}

// un pas par passage du Cron : les grades (noms et couleurs), puis une page de membres ; à la fin, ceux qui ont quitté le serveur ; rend true
// s'il a fait quelque chose
export async function membresCron(env, run, now) {
  const d = db(env), st = obj(((await metaGet(env, [SYNC]))[SYNC] || {}).v);
  if (st.next > now) return false;
  const garde = o => metaPut(env, SYNC, JSON.stringify(o), now), ids = JSON.stringify(RANK_IDS);
  const debut = !st.debut, r = await dc(env, run, 'GET', `/guilds/${GUILD}` + (debut ? '/roles' : `/members?limit=${PAGE}&after=${st.apres || '0'}`));
  if (!r.ok) {                                                                 // droit ou option du bot manquants, Discord en panne : nouvel essai dans 1 h
    console.warn('médailles, membres du serveur : ' + r.status);
    await garde({ next: now + 36e5, err: r.status, at: st.at || 0, n: st.n || 0 }).run();
    return true;
  }
  const texte = await r.text();
  if (debut) {
    const cdn = await photos(env, run, st.officiers, now).catch(e => { console.warn('photos Discord : ' + e); return 0; });
    await d.batch([
      d.prepare(`INSERT INTO meta (k, v, at) SELECT '${RANGS}', (SELECT json_group_array(json_array(n, c)) FROM (SELECT IFNULL(r.value ->> '$.name', '') AS n, IFNULL(r.value ->> '$.color', 0) AS c
        FROM json_each(?2) i LEFT JOIN json_each(?1) r ON r.value ->> '$.id' = i.value ORDER BY i.key)), ?3 WHERE true ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at`).bind(texte, ids, now),
      garde({ debut: now, apres: '0', at: st.at || 0, n: 0, cdn })]);
    return true;
  }
  const [, , , , w, , q] = await d.batch([
    metaPut(env, LUS, texte, now),
    ...aLaMain(d, VUS, ids, now),
    d.prepare(MEMBRES).bind(ids, st.debut, now - CALME),
    d.prepare(`UPDATE med_people SET seen = ?1 WHERE seen < ?1 AND did IN (SELECT m.value ->> '$.user.id' FROM json_each(${PAGES}) m)`).bind(st.debut),
    d.prepare(`SELECT json_array_length(v) AS n, json_extract(v, '$[#-1].user.id') AS dernier FROM meta WHERE k = '${LUS}'`),
    d.prepare(`DELETE FROM meta WHERE k = '${LUS}'`)]);
  let change = w.meta.changes;
  const { n, dernier } = q.results[0], tot = (st.n || 0) + n, fini = n < PAGE;
  if (fini) change += (await d.prepare('UPDATE med_people SET here = 0 WHERE here = 1 AND seen < ?').bind(st.debut).run()).meta.changes;
  await d.batch([garde(fini ? { next: now + CYCLE, at: now, n: tot, cdn: st.cdn } : { ...st, apres: String(dernier), n: tot }), ...(change ? [bump(env, now)] : [])]);
  return true;
}

// état visible dans /ping : nombre de fiches, de médailles et de photos, dernière lecture du serveur, dernière réponse de Discord pour une photo (cdn)
export async function medInfo(env) {
  try {
    const d = db(env), m = await metaGet(env, ['med:tables', SYNC, WIKI]);
    if (!m['med:tables']) return null;
    const r = await d.prepare("SELECT (SELECT COUNT(*) FROM med_people) AS p, (SELECT COUNT(*) FROM med_given WHERE off = 0) AS g, (SELECT COUNT(*) FROM med_props WHERE state = 'wait') AS w, (SELECT COUNT(*) FROM med_people WHERE av <> '') AS f").first();
    const s = obj((m[SYNC] || {}).v);
    return { people: r.p, given: r.g, waiting: r.w, wiki: !!m[WIKI], members: s.n || 0, at: s.at || 0, err: s.err || 0, photos: r.f, cdn: s.cdn || 0 };
  } catch (e) { return { err: String(e.message).slice(0, 120) }; }
}

/* ---------- actions du site ---------- */
export async function medailles(env, c, a, p, now, D) {
  await schemaMed(env);
  if (a === 'medMine') return mienne(env, c);
  if (c.u.role !== 'admin') throw E('forbidden');
  if (a === 'medList') return liste(env, c, p, now);
  if (a === 'medFiche') return fiche(env, p);
  if (a === 'medLog') return journal(env, p);
  if (a === 'medUndo') return { n: await annuler(env, lotDe(p), now) };
  if (a === 'medRedo') return { n: await remettre(env, lotDe(p), now) };
  if (a === 'medNote') {
    await db(env).batch([db(env).prepare("UPDATE med_log SET reason = ?2 WHERE lot = ?1 AND act IN ('off', 'take')").bind(lotDe(p), str(p.reason, 0, MAX_REASON)), bump(env, now)]);
    return { ok: true };
  }
  const who = await moi(env, c, now);
  if (a === 'medProp') return proposer(env, { who, to: p.to, ms: p.m, reason: p.reason, src: 'site', war: c.war.n, direct: !!p.now }, now);
  if (a === 'medEdit') return modifier(env, who, p, now);
  if (a === 'medOff') return retirer(env, who, p, now);
  if (a === 'medTake') return reprendre(env, who, p, now);
  if (a === 'medVote') return voter(env, who, p, now);
  if (a === 'medSalons') return D.salons(env, now);
  if (a === 'medVoix') return D.voix(env, now);
  if (a === 'medAnn') return D.annoncer(env, who, p, now);
  throw E('unknown_action');
}
