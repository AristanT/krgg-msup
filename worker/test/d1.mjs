// Banc de test : base D1 simulée dans Node (node:sqlite), même interface que la liaison D1 du Worker
// (prepare/bind/first/all/run, batch atomique). Les vraies requêtes sont aussi rejouées dans workerd (Miniflare) par miniflare.mjs.
import { DatabaseSync } from 'node:sqlite';

const READ = /^\s*(SELECT|WITH|PRAGMA)\b/i, RET = /\bRETURNING\b/i;   // RETURNING : lignes rendues comme la vraie D1

export function d1(file = ':memory:') {
  const db = new DatabaseSync(file);
  const exec1 = (sql, args) => {
    args.forEach((a, i) => { if (a === undefined) throw new Error(`D1_TYPE_ERROR: Type 'undefined' not supported for value at index ${i} (${sql.slice(0, 60)})`); });
    const st = db.prepare(sql);
    if (READ.test(sql) || RET.test(sql)) {
      const rows = st.all(...args).map(r => ({ ...r }));
      return { results: rows, success: true, meta: { changes: READ.test(sql) ? 0 : rows.length, rows_read: rows.length } };
    }
    const r = st.run(...args);
    return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  };
  const wrap = (fn) => { try { return fn(); } catch (e) { throw new Error('D1_ERROR: ' + e.message); } };
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    all: async () => wrap(() => exec1(sql, args)),
    run: async () => wrap(() => exec1(sql, args)),
    first: async (col) => { const r = wrap(() => exec1(sql, args)).results[0]; return r ? (col ? r[col] : r) : null; },
    raw: async () => wrap(() => exec1(sql, args)).results.map(r => Object.values(r))
  });
  return {
    _db: db,
    prepare: sql => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = list.map(s => wrap(() => exec1(s.sql, s.args)));
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    exec: async (sql) => { db.exec(sql); return { count: 1 }; }
  };
}
