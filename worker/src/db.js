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
  vals: ['id', 'list', 'line', 'q', 'at', 'email', 'pseudo', 'avec'],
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
  // (pile_id, id) : l'historique d'une stockpile suit l'index jusqu'à ses 12 lignes, sans parcourir le journal entier
  'DROP INDEX IF EXISTS journal_pile',
  'CREATE INDEX IF NOT EXISTS journal_pid ON journal (pile_id, id)',
  `CREATE TABLE IF NOT EXISTS goals (ikey TEXT NOT NULL, scope ${T}, n ${I}, at ${I}, upd_by ${T}, PRIMARY KEY (ikey, scope))`,
  `CREATE TABLE IF NOT EXISTS hexes (norm TEXT PRIMARY KEY, hex ${T}, role ${T}, at ${I}, upd_by ${T})`,
  `CREATE TABLE IF NOT EXISTS todos (id TEXT PRIMARY KEY, ttype ${T}, title ${T}, note ${T}, state ${T}, src ${T}, dst ${T}, place ${T}, lines TEXT NOT NULL DEFAULT '[]',
    created_at ${I}, created_by ${T}, updated_at ${I}, updated_by ${T}, sent_at ${I}, done_at ${I}, war ${I}, ver ${I})`,
  // avec : ceux qui ont aidé, [[clé du compte, nom], …] en JSON (« Tout valider » d'un déplacement, aides.js), vide sinon
  `CREATE TABLE IF NOT EXISTS vals (id TEXT PRIMARY KEY, list ${T}, line ${T}, q ${I}, at ${I}, email ${T}, pseudo ${T}, avec ${T})`,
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
// colonnes ajoutées après coup à une table déjà en ligne : [table, colonne, définition]
const PLUS = [['vals', 'avec', T]];
async function colonnes(d) {
  for (const [t, c, def] of PLUS) {
    try { await d.prepare(`SELECT ${c} FROM ${t} LIMIT 1`).first(); }
    catch (e) {
      if (!/no such column/i.test(String(e && e.message))) throw e;
      // une autre instance du Worker a pu l'ajouter au même moment
      await d.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`).run().catch(x => { if (!/duplicate column/i.test(String(x && x.message))) throw x; });
    }
  }
}
// tables créées une fois par instance du Worker (CREATE IF NOT EXISTS : rien n'est lu ni écrit si elles existent, sauf une ligne par colonne de PLUS)
export async function schema(env) {
  const d = db(env);
  if (!READY) READY = d.batch(SCHEMA.map(s => d.prepare(s))).then(() => colonnes(d)).catch(e => { READY = null; throw e; });
  return READY;
}

// Médailles Foxhole (31 décembre 2026, medailles.js) : tables à part, créées au premier besoin (meta « med:tables » évite de les redemander à
// chaque démarrage), et jamais vidées à la fin d'une guerre. pid : numéro d'une personne, envoyé au site à la place de son identifiant
// Discord (did) ; who et dby : pid d'un officier ; rank : indice dans RANK_IDS (9 : aucun grade Foxhole) ; here : encore sur le serveur ;
// av : empreinte de la photo Discord, après g (photo de ce serveur) ou u (photo du compte) ;
// src : 'wiki', 'reunion' ou 'direct' pour une médaille, 'site' ou 'discord' pour une proposition ; state : wait, yes ou no (réunion), puis
// given ou ref (annoncée), off (retirée) ; lot : action qui a créé la ligne ; x : action qui l'a retirée ; hid : ligne du journal annulée
// Promotions (1er janvier 2027, promotions.js), mêmes personnes et mêmes règles d'écriture : prom_props, propositions (r : grade proposé,
// r0 : grade du moment ; dby à 0 : refusée d'office, un autre grade du même joueur a été accepté) ; prom_hist, grades obtenus (a : ancien,
// b : nouveau ; src : 'reunion', 'direct' ou 'main', changé à la main sur Discord, who à 0 ; ann : nouveau Caporal déjà annoncé) ; prom_log,
// journal ; prom_jobs, rôles que le bot doit changer (state : wait, ok, hand, pseudo à changer à la main, puis gone, haut, change ou err,
// rien de fait ; u : action annulée par ce changement ; n : essais)
const MED_V = '3', MED = [
  `CREATE TABLE IF NOT EXISTS med_people (pid INTEGER PRIMARY KEY AUTOINCREMENT, did TEXT NOT NULL UNIQUE, name ${T}, rank INTEGER NOT NULL DEFAULT 9,
    joined ${I}, here ${I}, seen ${I}, av ${T})`,
  `CREATE TABLE IF NOT EXISTS med_given (gid INTEGER PRIMARY KEY AUTOINCREMENT, pid ${I}, m ${T}, at ${I}, war ${I}, who ${I}, reason ${T}, src ${T}, lot ${T},
    off ${I}, x ${T})`,
  'CREATE INDEX IF NOT EXISTS med_given_pid ON med_given (pid)',
  `CREATE TABLE IF NOT EXISTS med_props (id INTEGER PRIMARY KEY AUTOINCREMENT, pid ${I}, m ${T}, reason ${T}, who ${I}, at ${I}, war ${I}, src ${T},
    state TEXT NOT NULL DEFAULT 'wait', dby ${I}, dat ${I}, lot ${T}, x ${T})`,
  // une seule proposition en attente par officier, joueur, médaille et guerre : la proposer encore ne change que la raison
  "CREATE UNIQUE INDEX IF NOT EXISTS med_props_one ON med_props (pid, m, who, war) WHERE state = 'wait'",
  'CREATE INDEX IF NOT EXISTS med_props_state ON med_props (state)',
  `CREATE TABLE IF NOT EXISTS med_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at ${I}, who ${I}, act ${T}, pids TEXT NOT NULL DEFAULT '[]', m ${T}, reason ${T},
    src ${T}, war ${I}, lot ${T}, hid ${I})`,
  `CREATE TABLE IF NOT EXISTS prom_props (id INTEGER PRIMARY KEY AUTOINCREMENT, pid ${I}, r ${I}, r0 ${I}, reason ${T}, who ${I}, at ${I}, war ${I}, src ${T},
    state TEXT NOT NULL DEFAULT 'wait', dby ${I}, dat ${I}, lot ${T}, x ${T})`,
  // une seule proposition en attente par officier, joueur et guerre : la refaire change le grade et la raison
  "CREATE UNIQUE INDEX IF NOT EXISTS prom_props_one ON prom_props (pid, who, war) WHERE state = 'wait'",
  'CREATE INDEX IF NOT EXISTS prom_props_state ON prom_props (state)',
  `CREATE TABLE IF NOT EXISTS prom_hist (hid INTEGER PRIMARY KEY AUTOINCREMENT, pid ${I}, a ${I}, b ${I}, at ${I}, who ${I}, reason ${T}, src ${T}, war ${I}, lot ${T},
    off ${I}, x ${T}, ann ${I})`,
  'CREATE INDEX IF NOT EXISTS prom_hist_pid ON prom_hist (pid)',
  `CREATE TABLE IF NOT EXISTS prom_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at ${I}, who ${I}, act ${T}, pids TEXT NOT NULL DEFAULT '[]', a ${I}, b ${I}, reason ${T},
    src ${T}, war ${I}, lot ${T}, hid ${I})`,
  'CREATE INDEX IF NOT EXISTS prom_log_lot ON prom_log (lot)',
  `CREATE TABLE IF NOT EXISTS prom_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, pid ${I}, a ${I}, b ${I}, state TEXT NOT NULL DEFAULT 'wait', at ${I}, done ${I}, lot ${T},
    u ${T}, who ${I}, reason ${T}, src ${T}, war ${I}, n ${I}, err ${T})`,
  'CREATE INDEX IF NOT EXISTS prom_jobs_state ON prom_jobs (state)',
  'CREATE INDEX IF NOT EXISTS prom_jobs_pid ON prom_jobs (pid)',
  // première ligne du journal des promotions, au nom de l'officier qui a repris les médailles du wiki : grades déjà lus sur Discord
  `INSERT INTO prom_log (at, who, act, reason, src, lot) SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000, IFNULL((SELECT who FROM med_log WHERE act = 'wiki' LIMIT 1), 0), 'imp',
    (SELECT COUNT(*) FROM med_people WHERE here = 1 AND rank BETWEEN 2 AND 8), 'site', 'imp' WHERE NOT EXISTS (SELECT 1 FROM prom_log)`
];
let MED_READY = null;
export async function schemaMed(env) {
  const d = db(env);
  if (!MED_READY) MED_READY = (async () => {
    const r = await d.prepare("SELECT v FROM meta WHERE k = 'med:tables'").first();
    if (r && r.v === MED_V) return;
    // version 3 : colonne av (photo Discord) ajoutée à la table déjà en ligne, et membres du serveur relus tout de suite pour la remplir, les
    // officiers d'abord (membresCron) ; une autre instance du Worker a pu le faire au même moment, la colonne existe alors déjà
    if (r) await d.batch([d.prepare(`ALTER TABLE med_people ADD COLUMN av ${T}`), d.prepare(`UPDATE meta SET v = '{"at":1,"officiers":1}' WHERE k = 'med:sync'`)])
      .catch(e => { if (!/duplicate column/i.test(String(e && e.message))) throw e; });
    await d.batch([...MED.map(s => d.prepare(s)), metaPut(env, 'med:tables', MED_V, 0)]);
  })().catch(e => { MED_READY = null; throw e; });
  return MED_READY;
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

/* Version des listes (meta skv : stockpiles, tdv : todolists, odv : commandes ; erv : Engine Rooms, engine.js) : changée à chaque
   écriture. Le site renvoie la sienne et la liste répond { same } sans rien relire quand rien n'a bougé (comme erList, medList, promList).
   Queue tirée hors de Math.random : les bancs sèment Math.random pour comparer les identifiants à l'ancien script, un tirage de plus ici
   décalerait tout (site.mjs) ; randomUUID évite aussi deux versions égales quand deux instances écrivent dans la même milliseconde. */
export const version = now => now.toString(36) + '.' + crypto.randomUUID().slice(-8);
export const bumps = (env, keys, now) => keys.map(k => metaPut(env, k, version(now), now));
// version du moment d'une liste ('0' tant que rien n'a été écrit)
export async function metaV(env, k) {
  const r = await db(env).prepare('SELECT v FROM meta WHERE k = ?').bind(k).first();
  return r ? String(r.v) : '0';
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
