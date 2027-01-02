// KRGG HOME - « Qui a aidé ? » : ceux qui ont aidé à un déplacement validé d'un coup (« Tout valider », demandes d'Ari du 2 janvier 2027), sur le
// site (todo.js) et dans le salon Discord (salon-todo.js). Gardés avec chaque validation (colonne avec de la table vals) : [[clé du compte, nom], …].
//   site     todoGens : joueurs du régiment ; todoVoix : ceux de son salon vocal ; puis todoValidate { id, all: true, avec: [pid, …] }
//   Discord  fenêtre de « Tout valider » : menu de personnes et case « Ajouter tout mon salon vocal »
// Le site ne reçoit ni identifiant Discord ni photo : seulement un numéro (pid, voir medailles.js) et un nom.

import { NO_RANK } from '../../js/medcalc.js';
import { E } from './util.js';
import { db, all, schemaMed } from './db.js';
import { cut, runOf } from './salon.js';
import { personnes, didOf } from './medailles.js';
import { presents } from './salon-med.js';

export const MAX_AVEC = 25;   // personnes choisies au plus (un menu Discord : 25)

// nom gardé : pseudo du site, sinon nom sur le serveur, comme celui qui valide (whoClick de salon-todo.js) : une même personne n'a qu'un nom
const nom = (names, did, name) => cut(names['d:' + did] || String(name || '?'), 40);
// L : [[id Discord, nom], …] -> ce que garde la base, une fois chacun, sans la personne qui valide (u)
export function aides(names, u, L) {
  const out = new Map();
  for (const [did, name] of L) if ('d:' + did !== u.email) out.set('d:' + did, nom(names, did, name));
  return [...out].slice(0, MAX_AVEC);
}

// site : joueurs du régiment (un grade Foxhole, encore sur le serveur), sauf soi : [[pid, nom], …]
export async function gens(env, c) {
  await schemaMed(env);
  const L = await all(db(env).prepare(`SELECT pid, did, name FROM med_people WHERE here = 1 AND rank < ${NO_RANK} ORDER BY pid`));
  return { l: L.filter(p => 'd:' + p.did !== c.u.email).map(p => [p.pid, nom(c.names, p.did, p.name)]) };
}
// site : numéros choisis -> [[id Discord, nom], …], dans l'ordre choisi
export async function choisis(env, pids) {
  if (pids === undefined || pids === null) return [];
  if (!Array.isArray(pids) || pids.length > MAX_AVEC || !pids.every(p => Number.isSafeInteger(p) && p > 0)) throw E('invalid_text');
  if (!pids.length) return [];
  await schemaMed(env);
  const P = new Map((await all(db(env).prepare('SELECT pid, did, name FROM med_people WHERE pid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(pids)))).map(p => [p.pid, p]));
  return pids.filter(p => P.has(p)).map(p => [P.get(p).did, P.get(p).name]);
}

// ceux du salon vocal où est la personne did, sans elle : [{ did, name, … }] ; null : elle n'est dans aucun salon ; erreur : Discord ne répond pas
export async function vocal(env, run, did, now) {
  const s = (await presents(env, run, now)).find(x => x[1].some(p => p.did === did));
  return s ? s[1].filter(p => p.did !== did) : null;
}
// site : { l: [[pid, nom], …] } ; l vide : personne d'autre ; l à null : dans aucun salon
export async function monVocal(env, c, now) {
  let l;
  try { l = await vocal(env, runOf(), didOf(c.u.email), now); } catch (e) { console.error('salon vocal : ' + e); throw E('discord_down'); }
  if (!l || !l.length) return { l };
  const P = await personnes(env, l, now);
  return { l: l.filter(p => P.has(p.did)).map(p => [P.get(p.did).pid, nom(c.names, p.did, p.name)]) };
}
