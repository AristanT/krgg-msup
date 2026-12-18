// Base D1 « krgg » (liée au Worker sous le nom DB) : une table par onglet du Sheet « KRGG HOME - Stockpiles ».
// Ordre des lignes = ordre d'ajout (rowid), comme les lignes du Sheet. Tables créées par le Worker lui-même au premier appel
// (le jeton de Workers Builds n'a pas le droit D1 : pas de migration au déploiement).

export const COLS = {
  piles: ['id', 'pkey', 'hex', 'town', 'btype', 'name', 'code', 'note', 'x', 'y', 'at', 'saved_at', 'saved_by', 'created_at', 'created_by', 'tab', 'items',
    'saves', 'role', 'place', 'creator', 'refresh_at', 'refresh_by', 'refresh_prev', 'ver'],
  journal: ['id', 'at', 'at_game', 'pile_id', 'pile', 'email', 'pseudo', 'act', 'n', 'crates', 'changes', 'war'],
  goals: ['ikey', 'scope', 'n', 'at', 'upd_by'],
  hexes: ['norm', 'hex', 'role', 'at', 'upd_by'],
  todos: ['id', 'ttype', 'title', 'note', 'state', 'src', 'dst', 'place', 'lines', 'created_at', 'created_by', 'updated_at', 'updated_by', 'sent_at', 'done_at', 'war', 'ver'],
  vals: ['id', 'list', 'line', 'q', 'at', 'email', 'pseudo'],
  orders: ['id', 'state', 'lines', 'due', 'place', 'place_id', 'note', 'created_at', 'created_by', 'pseudo', 'updated_at', 'updated_by', 'acc_at', 'acc_by',
    'prod_at', 'prod_by', 'del_at', 'del_by', 'can_at', 'can_by', 'reason', 'war', 'ver'],
  // carte Engine Room (engine.js) : Engine Rooms, journal des saisies, dépôts de carburant
  engines: ['id', 'name', 'note', 'region', 'x', 'y', 'fuel', 'level', 'load', 'manual', 'updated_at', 'updated_by', 'created_at', 'created_by', 'ver'],
  englog: ['id', 'at', 'ukey', 'pseudo', 'eid', 'name', 'act', 'fuel', 'before', 'level', 'rate', 'added', 'war'],
  engpts: ['id', 'name', 'note', 'region', 'x', 'y', 'created_at', 'created_by']
};

const T = "TEXT NOT NULL DEFAULT ''", I = 'INTEGER NOT NULL DEFAULT 0', R = 'REAL NOT NULL DEFAULT 0';
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v ${T}, at ${I})`,
  `CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, ukey ${T}, at ${I})`,
  'CREATE INDEX IF NOT EXISTS sessions_at ON sessions (at)',
  `CREATE TABLE IF NOT EXISTS piles (id TEXT PRIMARY KEY, pkey TEXT NOT NULL UNIQUE, hex ${T}, town ${T}, btype ${T}, name ${T}, code ${T}, note ${T}, x ${R}, y ${R},
    at ${I}, saved_at ${I}, saved_by ${T}, created_at ${I}, created_by ${T}, tab ${T}, items TEXT NOT NULL DEFAULT '{}', saves ${I}, role ${T}, place ${T},
    creator ${T}, refresh_at ${I}, refresh_by ${T}, refresh_prev ${T}, ver ${I})`,
  `CREATE TABLE IF NOT EXISTS journal (id INTEGER PRIMARY KEY AUTOINCREMENT, at ${I}, at_game ${I}, pile_id ${T}, pile ${T}, email ${T}, pseudo ${T}, act ${T},
    n ${I}, crates ${I}, changes TEXT NOT NULL DEFAULT '{}', war ${I})`,
  'CREATE INDEX IF NOT EXISTS journal_pile ON journal (pile_id)',
  `CREATE TABLE IF NOT EXISTS goals (ikey TEXT NOT NULL, scope ${T}, n ${I}, at ${I}, upd_by ${T}, PRIMARY KEY (ikey, scope))`,
  `CREATE TABLE IF NOT EXISTS hexes (norm TEXT PRIMARY KEY, hex ${T}, role ${T}, at ${I}, upd_by ${T})`,
  `CREATE TABLE IF NOT EXISTS todos (id TEXT PRIMARY KEY, ttype ${T}, title ${T}, note ${T}, state ${T}, src ${T}, dst ${T}, place ${T}, lines TEXT NOT NULL DEFAULT '[]',
    created_at ${I}, created_by ${T}, updated_at ${I}, updated_by ${T}, sent_at ${I}, done_at ${I}, war ${I}, ver ${I})`,
  `CREATE TABLE IF NOT EXISTS vals (id TEXT PRIMARY KEY, list ${T}, line ${T}, q ${I}, at ${I}, email ${T}, pseudo ${T})`,
  'CREATE INDEX IF NOT EXISTS vals_list ON vals (list)',
  `CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, state ${T}, lines TEXT NOT NULL DEFAULT '[]', due ${I}, place ${T}, place_id ${T}, note ${T},
    created_at ${I}, created_by ${T}, pseudo ${T}, updated_at ${I}, updated_by ${T}, acc_at ${I}, acc_by ${T}, prod_at ${I}, prod_by ${T},
    del_at ${I}, del_by ${T}, can_at ${I}, can_by ${T}, reason ${T}, war ${I}, ver ${I})`,
  // carte Engine Room (18 décembre 2026) : manual = conso corrigée à la main en RP par heure (-1 : calculée) ; journal :
  // before et added à -1 quand ils sont inconnus (première saisie, déplacement…), rate = RP par heure au moment de la saisie
  `CREATE TABLE IF NOT EXISTS engines (id TEXT PRIMARY KEY, name ${T}, note ${T}, region ${T}, x ${R}, y ${R}, fuel ${T}, level ${R},
    load TEXT NOT NULL DEFAULT '{}', manual REAL NOT NULL DEFAULT -1, updated_at ${I}, updated_by ${T}, created_at ${I}, created_by ${T}, ver ${I})`,
  `CREATE TABLE IF NOT EXISTS englog (id INTEGER PRIMARY KEY AUTOINCREMENT, at ${I}, ukey ${T}, pseudo ${T}, eid ${T}, name ${T}, act ${T}, fuel ${T},
    before REAL NOT NULL DEFAULT -1, level ${R}, rate ${R}, added REAL NOT NULL DEFAULT -1, war ${I})`,
  'CREATE INDEX IF NOT EXISTS englog_war ON englog (war)',
  `CREATE TABLE IF NOT EXISTS engpts (id TEXT PRIMARY KEY, name ${T}, note ${T}, region ${T}, x ${R}, y ${R}, created_at ${I}, created_by ${T})`,
  // fin de guerre : lignes de la guerre gardées en JSON (une par ligne d'origine), avant remise à zéro
  `CREATE TABLE IF NOT EXISTS archive (war ${I}, tbl ${T}, id ${T}, data TEXT NOT NULL DEFAULT '{}', at ${I})`,
  'CREATE INDEX IF NOT EXISTS archive_war ON archive (war, tbl)'
];

let READY = null;
export function db(env) {
  if (!env.DB) throw new Error('db_setup');
  return env.DB;
}
// tables créées une fois par instance du Worker (CREATE IF NOT EXISTS : rien n'est lu ni écrit si elles existent)
export async function schema(env) {
  const d = db(env);
  if (!READY) READY = d.batch(SCHEMA.map(s => d.prepare(s))).catch(e => { READY = null; throw e; });
  return READY;
}

export const all = async (st) => (await st.all()).results || [];

/* ---------- réglages venus de Google (table meta) : guerre, membres ---------- */
export async function metaGet(env, keys) {
  const d = db(env);
  const rows = await all(d.prepare(`SELECT k, v, at FROM meta WHERE k IN (${keys.map(() => '?').join(', ')})`).bind(...keys));
  const out = {};
  rows.forEach(r => { out[r.k] = r; });
  return out;
}
export function metaPut(env, k, v, now) {
  return db(env).prepare('INSERT INTO meta (k, v, at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(k, v, now);
}

/* Fin de guerre : comme stockWarEnd_ du script, stockpiles, journal, todolists, validations, commandes et types d'hexagone
   gardés dans archive (guerre n) puis vidés ; objectifs gardés. Carte Engine Room aussi (comme Structures, Historique et Points
   de la carte MSUP dans warEnd_ du script). Une seule fois par guerre (meta « ended »), même si deux appels arrivent ensemble. */
const ENDED = ['piles', 'journal', 'todos', 'vals', 'orders', 'hexes', 'engines', 'englog', 'engpts'];
export async function endWar(env, n, now) {
  const d = db(env), tag = String(n);
  const guard = "NOT EXISTS (SELECT 1 FROM meta WHERE k = 'ended' AND v = ?)";
  const st = [];
  ENDED.forEach(t => {
    const id = t === 'hexes' ? 'norm' : 'id';
    st.push(d.prepare(`INSERT INTO archive (war, tbl, id, data, at) SELECT ?, '${t}', CAST(${id} AS TEXT), json_object(${COLS[t].map(c => `'${c}', ${c}`).join(', ')}), ? FROM ${t} WHERE ${guard}`)
      .bind(n, now, tag));
  });
  ENDED.forEach(t => st.push(d.prepare(`DELETE FROM ${t} WHERE ${guard}`).bind(tag)));
  st.push(metaPut(env, 'ended', tag, now));
  await d.batch(st);
}
