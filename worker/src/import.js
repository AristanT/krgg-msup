// Étape 2 de la migration : transfert du Sheet « KRGG HOME - Stockpiles » dans la base D1, envoyé par exportLogistique() de Code.gs
// (adresse /google, clé LOGI_KEY). Trois temps :
//   start : tables de la logistique vidées (la base peut contenir des essais), archive comprise
//   rows  : lignes d'un onglet, dans l'ordre du Sheet (même ordre d'ajout, donc même rowid), par paquets
//   end   : totaux (lignes par table, caisses par objet, caisses du journal, quantités validées), comparés par le script avant la bascule
// Les lignes arrivent en un seul texte JSON (tableau de tableaux, colonnes dans l'ordre de IMPORT) : D1 les lit elle-même (json_each),
// le Worker ne les relit pas (10 ms de calcul par requête en gratuit). JSON des contenus et des lignes contrôlé par D1 :
// objet ou tableau valide, sinon {} / [] (le contenu d'un stockpile est inséré tel quel dans les réponses, voir rawObj).

import { E } from './util.js';
import { db } from './db.js';

// colonnes reçues, dans l'ordre ; t : texte, n : nombre, o : objet JSON, a : tableau JSON ; ver = 0 partout (valeur par défaut)
export const IMPORT = {
  piles: 'id t, pkey t, hex t, town t, btype t, name t, code t, note t, x n, y n, at n, saved_at n, saved_by t, created_at n, created_by t, tab t, items o, saves n, role t, place t, creator t, refresh_at n, refresh_by t, refresh_prev t',
  journal: 'id n, at n, at_game n, pile_id t, pile t, email t, pseudo t, act t, n n, crates n, changes o, war n',
  goals: 'ikey t, scope t, n n, at n, upd_by t',
  hexes: 'norm t, hex t, role t, at n, upd_by t',
  todos: 'id t, ttype t, title t, note t, state t, src t, dst t, place t, lines a, created_at n, created_by t, updated_at n, updated_by t, sent_at n, done_at n, war n',
  vals: 'id t, list t, line t, q n, at n, email t, pseudo t',
  orders: 'id t, state t, lines a, due n, place t, place_id t, note t, created_at n, created_by t, pseudo t, updated_at n, updated_by t, acc_at n, acc_by t, prod_at n, prod_by t, del_at n, del_by t, can_at n, can_by t, reason t, war n'
};
const TABLES = Object.keys(IMPORT);

const SQL = {};
function insertSql(t) {
  if (SQL[t]) return SQL[t];
  const cols = IMPORT[t].split(', ').map(c => c.split(' '));
  const inner = cols.map((c, i) => `json_extract(value, '$[${i}]') AS c${i}`).join(', ');
  const outer = cols.map(([, k], i) => {
    const v = 'c' + i;
    if (k === 't') return `COALESCE(CAST(${v} AS TEXT), '')`;
    if (k === 'n') return `COALESCE(${v}, 0)`;
    const type = k === 'o' ? 'object' : 'array', def = k === 'o' ? "'{}'" : "'[]'";
    return `CASE WHEN json_valid(${v}) THEN CASE WHEN json_type(${v}) = '${type}' THEN json(${v}) ELSE ${def} END ELSE ${def} END`;
  }).join(', ');
  SQL[t] = `INSERT INTO ${t} (${cols.map(c => c[0]).join(', ')}) SELECT ${outer} FROM (SELECT key AS k, ${inner} FROM json_each(?)) ORDER BY k`;
  return SQL[t];
}

export async function importStep(env, x) {
  const d = db(env), step = String((x && x.step) || '');
  if (step === 'start') {
    await d.batch([...TABLES, 'archive'].map(t => d.prepare(`DELETE FROM ${t}`)));
    return { step };
  }
  if (step === 'rows') {
    const t = String(x.table || ''), rows = x.rows;
    if (!Object.prototype.hasOwnProperty.call(IMPORT, t) || typeof rows !== 'string' || rows.charAt(0) !== '[') throw E('invalid_text');
    const r = await d.prepare(insertSql(t)).bind(rows).run();
    return { step, table: t, n: Number(r.meta && r.meta.changes) || 0 };
  }
  if (step === 'end') {
    // une seule ligne de sous-requêtes (D1 refuse les UNION de plus de quelques SELECT : « too many terms in compound SELECT »)
    const res = await d.batch([
      d.prepare(`SELECT ${TABLES.map(t => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(', ')}, (SELECT COALESCE(SUM(crates), 0) FROM journal) AS jc, (SELECT COALESCE(SUM(q), 0) FROM vals) AS vq`),
      d.prepare('SELECT je.key AS k, SUM(je.value) AS n FROM piles, json_each(piles.items) je GROUP BY je.key ORDER BY je.key')
    ]);
    const s = (res[0].results || [])[0] || {}, n = {}, crates = {};
    TABLES.forEach(t => { n[t] = Number(s[t]) || 0; });
    (res[1].results || []).forEach(r => { crates[r.k] = Number(r.n) || 0; });
    return { step, n, crates, journalCrates: Number(s.jc) || 0, valsQ: Number(s.vq) || 0 };
  }
  throw E('invalid_text');
}
