// Banc de test : lignes D1 vraiment PARCOURUES (rows_read) par les requêtes de l'historique des stockpiles, sur une vraie base
// D1 locale (workerd) remplie comme en fin de guerre (20 000 lignes de journal, 20 comptes). D1 facture les lignes parcourues, pas
// les lignes rendues : le 2 janvier 2027, la page journal en parcourait ~230 000 par ouverture (json_each des noms rejoint ligne à
// ligne + pagination OFFSET) et le plafond gratuit (5 M/jour) est tombé en soirée. Les requêtes d'ici sont la copie de celles de
// src/stock.js (stockHistory) : les tenir à jour ensemble. Budgets avec ~30 % de marge au-dessus de la mesure du 2 janvier 2027.
// Lancer : node worker/test/quota.mjs (sans variables de proxy, comme les bancs workerd)
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// petit Worker de mesure : /__seed (remplit par paquets), /__sql ({ sql, bind }) → { rows_read, n }
const ENTRY = `
export default {
  async fetch(req, env) {
    const p = new URL(req.url).pathname;
    if (p === '/__seed') {
      const st = await req.json();
      for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80).map(x => env.DB.prepare(x.sql).bind(...(x.bind || []))));
      return Response.json({ ok: st.length });
    }
    const { sql, bind = [] } = await req.json();
    const r = await env.DB.prepare(sql).bind(...bind).all();
    return Response.json({ rows_read: (r.meta || {}).rows_read || 0, n: r.results.length, rows: r.results });
  }
};`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krgg-quota-'));
fs.writeFileSync(path.join(dir, 'entry.mjs'), ENTRY);
fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), JSON.stringify({
  name: 'krgg-quota-test', main: 'entry.mjs', compatibility_date: '2026-12-01',
  d1_databases: [{ binding: 'DB', database_name: 'krgg-test', database_id: '00000000-0000-4000-8000-000000000000' }]
}));
const { unstable_startWorker } = await import('wrangler');
const w = await unstable_startWorker({ config: path.join(dir, 'wrangler.jsonc'), dev: { inspector: false, server: { port: 0 }, persist: path.join(dir, 'state'), logLevel: 'error' } });
await w.ready;
const F = async (p, body) => (await w.fetch('http://q.test' + p, { method: 'POST', body: JSON.stringify(body) })).json();
const lu = async (sql, bind = []) => (await F('/__sql', { sql, bind })).rows_read;

let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
try {
  // schéma minimal (comme db.js) + index de l'historique
  for (const s of [
    `CREATE TABLE journal (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL DEFAULT 0, at_game INTEGER NOT NULL DEFAULT 0,
      pile_id TEXT NOT NULL DEFAULT '', pile TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', pseudo TEXT NOT NULL DEFAULT '',
      act TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL DEFAULT 0, crates INTEGER NOT NULL DEFAULT 0,
      changes TEXT NOT NULL DEFAULT '{}', war INTEGER NOT NULL DEFAULT 0)`,
    'CREATE INDEX journal_pid ON journal (pile_id, id)'
  ]) await F('/__sql', { sql: s });
  const st = [];
  for (let i = 0; i < 20000; i++) st.push({ sql: "INSERT INTO journal (at, at_game, pile_id, pile, email, pseudo, act, n, crates, changes, war) VALUES (?,0,?,?,?,?,'maj',1,1,'{}',143)", bind: [3000 + i, 'p' + (i % 80), 'P', 'e@x', 'ps'] });
  await F('/__seed', st);
  step('base remplie : 20 000 lignes de journal, 80 stockpiles');

  const NAMES = JSON.stringify(Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['m' + i + '@x', 'M' + i])));
  const HIST_NAME = "COALESCE(NULLIF(u.value, ''), CASE WHEN instr(j.pseudo, '@') > 0 OR substr(j.pseudo, 1, 2) = 'd:' THEN COALESCE(NULLIF(u2.value, ''), '?') ELSE NULLIF(j.pseudo, '') END, '?')";
  // copie de stockHistory (src/stock.js) : u matérialisée une fois, paquets bornés par id
  const hist = where => `WITH u AS MATERIALIZED (SELECT key, value FROM json_each(?1)),
    j AS (SELECT * FROM journal WHERE ${where}id < ?2 ORDER BY id DESC LIMIT ?3)
    SELECT json_group_array(json_array(j.at, j.at_game, j.pile_id, j.pile, ${HIST_NAME}, j.act, j.n, j.crates,
    json(CASE WHEN json_valid(j.changes) THEN j.changes ELSE '{}' END), j.war) ORDER BY j.id DESC) AS s,
    COALESCE(MIN(j.id), 0) AS b, COUNT(*) AS c
    FROM j LEFT JOIN u ON u.key = lower(j.email) LEFT JOIN u u2 ON u2.key = lower(j.pseudo)`;

  const fen = await lu(hist("pile_id = 'p3' AND "), [NAMES, 9e15, 12]);
  assert.ok(fen <= 200, `fenêtre d'une stockpile : ${fen} lignes parcourues (budget 200)`);
  step(`fenêtre d'une stockpile (12 lignes) : ${fen} lignes parcourues ≤ 200`);

  const vide = await lu(hist("pile_id = 'p-sans-rien' AND "), [NAMES, 9e15, 12]);
  assert.ok(vide <= 30, `stockpile sans entrée : ${vide} (budget 30)`);
  step(`stockpile sans entrée : ${vide} ≤ 30`);

  let total = 0, borne = 9e15;
  for (let off = 0; off < 5000; off += 500) {
    const r = await F('/__sql', { sql: hist(''), bind: [NAMES, borne, 500] });
    total += r.rows_read;
    borne = r.rows[0].b;
    if (r.rows[0].c < 500) break;
  }
  assert.ok(total <= 27000, `page journal (5 000 lignes) : ${total} lignes parcourues (budget 27 000)`);
  step(`page journal entière (5 000 lignes, 10 paquets bornés) : ${total} lignes parcourues ≤ 27 000`);

  // preuve que le banc détecte la régression : l'ancienne forme (json_each rejoint ligne à ligne + OFFSET) parcourt > 5 fois plus
  const ancien = await lu(`SELECT json_group_array(json_array(j.at, ${HIST_NAME})) AS s
    FROM (SELECT * FROM journal ORDER BY id DESC LIMIT ? OFFSET ?) j
    LEFT JOIN json_each(?) u ON u.key = lower(j.email) LEFT JOIN json_each(?) u2 ON u2.key = lower(j.pseudo)`, [500, 4500, NAMES, NAMES]);
  assert.ok(ancien > 5 * 2700, `l'ancienne forme devrait dépasser ${5 * 2700}, mesuré ${ancien}`);
  step(`garde-fou : l'ancienne forme parcourt ${ancien} lignes pour le même paquet (le banc détecte bien)`);

  const plan = (await F('/__sql', { sql: "EXPLAIN QUERY PLAN SELECT * FROM journal WHERE pile_id = 'p3' AND id < 9e15 ORDER BY id DESC LIMIT 12" })).rows.map(r => r.detail).join(' | ');
  assert.ok(/journal_pid/.test(plan), 'index journal_pid attendu dans le plan : ' + plan);
  step('plan de la fenêtre : index journal_pid utilisé');

  console.log(`\nTout est bon : ${ok} vérifications ; D1 facture les lignes parcourues, ces budgets protègent le plafond gratuit (5 M/jour)`);
} finally {
  await w.dispose();
  fs.rmSync(dir, { recursive: true, force: true });
}
