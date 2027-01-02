// Banc de test : appels simultanés sur les mêmes lignes (le script Google les passait un par un sous son verrou ;
// le Worker relit et refait une écriture si un autre appel a modifié la ligne entre-temps). Vérifie qu'aucune saisie n'est perdue,
// que le journal reste cohérent (chaque « avant » = l'« après » précédent) et que l'état des todolists et des commandes suit.
// Lancer : node worker/test/concurrence.mjs   (TARGET=workerd : dans le moteur de Cloudflare)
import { clock } from './gas.mjs';
import { makeTarget, SCRIPT_URL } from './target.mjs';
import { USERS, WAR, warApi, makeGoogle, codeNew } from './common.mjs';

const C = makeGoogle(codeNew(), 'C');
const T = await makeTarget(async (url, body) => {
  if (url === SCRIPT_URL) return JSON.stringify(C.call(JSON.parse(body), 999));
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? JSON.stringify(r) : null; }
  return null;
});
console.log('Worker testé dans ' + T.label);
let BAD = 0;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; };
const call = (u, action, p = {}) => T.W({ action, session: USERS[u][0], ...p }, 0);
const NOW = () => clock.get();
const base = { hex: 'Deadlands', town: 'T', type: 'StorageFacility', x: 0.4, y: 0.6 };
const users = ['vosk', 'mira', 'kae', 'ari'];

// journal d'un stockpile rejoué depuis le vide : chaque « avant » doit être l'« après » précédent, et la fin le contenu actuel
async function chain(id) {
  const rows = await T.query(`SELECT act, changes FROM journal WHERE pile_id = '${id}' ORDER BY id`);
  const st = {};
  let good = true;
  rows.forEach(r => { const ch = JSON.parse(r.changes); Object.keys(ch).forEach(k => { if ((st[k] || 0) !== ch[k][0]) good = false; st[k] = ch[k][1]; }); });
  const p = (await T.query(`SELECT items, saves FROM piles WHERE id = '${id}'`))[0];
  const now = Object.fromEntries(Object.entries(st).filter(([, v]) => v));
  return { good: good && JSON.stringify(Object.keys(now).sort().map(k => [k, now[k]])) === JSON.stringify(Object.entries(JSON.parse(p.items)).sort()), n: rows.length, saves: p.saves, acts: rows.map(r => r.act) };
}

// 1. six saisies en même temps sur un même stockpile
let r = await call('vosk', 'stockSave', { piles: [{ ...base, name: 'CONC-1', at: NOW() - 6e4, items: { 'Cloth:c': 1 } }] });
const P1 = r.data[0].pile.id;
const res = await Promise.all(Array.from({ length: 6 }, (_, i) => call(users[i % 4], 'stockSave', { piles: [{ ...base, name: 'CONC-1', at: NOW() - 5e4 + i * 1000, items: { 'Cloth:c': 10 + i, ['Item' + i + ':c']: i + 1 } }] })));
const okN = res.filter(x => x.ok && x.data[0].ok).length;
let c = await chain(P1);
ok(okN === 6, `6 saisies simultanées enregistrées (${okN}/6 ; ${res.filter(x => !(x.ok && x.data[0].ok)).map(x => x.error || x.data[0].error).join(', ')})`);
ok(c.saves === 7 && c.n === 7, `compteur de saisies et journal : ${c.saves} saisies, ${c.n} lignes de journal (7 attendues)`);
ok(c.good, 'journal cohérent : chaque « avant » = l\'« après » précédent, fin = contenu actuel');

// 2. trois créations simultanées du même nouveau stockpile
const res2 = await Promise.all(['vosk', 'mira', 'kae'].map((u, i) => call(u, 'stockSave', { piles: [{ ...base, name: 'CONC-NEW', at: NOW() - 3e4 + i * 1000, items: { 'Cloth:c': 5 + i } }] })));
const piles2 = await T.query("SELECT id FROM piles WHERE name = 'CONC-NEW'");
ok(piles2.length === 1, `un seul stockpile créé (${piles2.length})`);
c = await chain(piles2[0].id);
ok(res2.every(x => x.ok && x.data[0].ok) && c.saves === 3 && c.acts.filter(a => a === 'creation').length === 1 && c.good, `3 saisies, 1 création + 2 saisies au journal (${c.acts.join(', ')}), journal cohérent`);

// 3. code, note et refresh en même temps sur un stockpile
const v0 = (await T.query(`SELECT ver FROM piles WHERE id = '${P1}'`))[0].ver;
const res3 = await Promise.all([
  call('vosk', 'stockEdit', { id: P1, code: '111', note: 'a' }), call('mira', 'stockEdit', { id: P1, code: '222', note: 'b' }), call('kae', 'stockEdit', { id: P1, code: '333', note: 'c', creator: 'X' }),
  call('vosk', 'stockRefresh', { id: P1 }), call('mira', 'stockRefresh', { id: P1 }), call('ari', 'stockRefresh', { id: P1 })
]);
const p3 = (await T.query(`SELECT ver, code, refresh_by, items FROM piles WHERE id = '${P1}'`))[0];
ok(res3.every(x => x.ok) && p3.ver === v0 + 6, `6 modifications simultanées toutes écrites (version ${v0} -> ${p3.ver})`);
ok(['000111', '000222', '000333'].includes(p3.code), `code final = une des 3 saisies, complétée à 6 chiffres (${p3.code})`);
const c3 = await chain(P1);
ok(c3.good && c3.saves === 7, 'journal et contenu inchangés par les modifications (pas de saisie perdue)');

// 4. todolist : cinq validations en même temps la terminent une seule fois
r = await call('ari', 'todoSave', { type: 'craft', title: 'Conc', send: true, lines: [{ key: 'Cloth:c', n: 10, mpf: true }] });
const T1 = r.data.id;
const res4 = await Promise.all(Array.from({ length: 5 }, (_, i) => call(users[i % 4], 'todoValidate', { id: T1, line: 'Cloth:c', q: 2 })));
const t4 = (await T.query(`SELECT state, done_at FROM todos WHERE id = '${T1}'`))[0];
const n4 = (await T.query(`SELECT COUNT(*) AS n, SUM(q) AS s FROM vals WHERE list = '${T1}'`))[0];
ok(res4.every(x => x.ok) && n4.n === 5 && n4.s === 10, `5 validations enregistrées (${n4.n}, total ${n4.s})`);
ok(t4.state === 'done' && t4.done_at > 0, `todolist terminée (${t4.state})`);
// annulations simultanées : la todolist repart
const vals = (await T.query(`SELECT id, email FROM vals WHERE list = '${T1}'`));
const mine = vals.filter(v => v.email === USERS.vosk[1]).map(v => v.id);
const res5 = await Promise.all(mine.map(id => call('vosk', 'todoUndo', { id })).concat([call('ari', 'todoUndo', { id: vals.find(v => v.email === USERS.mira[1]).id })]));
const t5 = (await T.query(`SELECT state, done_at FROM todos WHERE id = '${T1}'`))[0];
ok(res5.every(x => x.ok) && t5.state === 'open' && t5.done_at === 0, `annulations simultanées : todolist rouverte (${t5.state})`);

// 4 bis. « Tout valider » d'un déplacement par quatre membres en même temps, pendant que d'autres notent des caisses : rien compté deux fois
r = await call('ari', 'todoSave', { type: 'move', title: 'Conc 2', send: true, from: 'V:Deadlands|A', to: 'V:Deadlands|B', lines: [{ key: 'Cloth:c', n: 30 }, { key: 'RifleW:c', n: 12 }, { key: 'TruckW', n: 2 }] });
const T2 = r.data.id, sums = async () => Object.fromEntries((await T.query(`SELECT line, SUM(q) AS s FROM vals WHERE list = '${T2}' GROUP BY line`)).map(x => [x.line, x.s]));
const res7 = await Promise.all([call('vosk', 'todoValidate', { id: T2, line: 'Cloth:c', q: 5 }), ...users.map(u => call(u, 'todoValidate', { id: T2, all: true }))]);
const t7 = (await T.query(`SELECT state FROM todos WHERE id = '${T2}'`))[0], s7 = await sums();
ok(res7.every(x => x.ok) && t7.state === 'done' && s7['RifleW:c'] === 12 && s7.TruckW === 2 && [30, 35].includes(s7['Cloth:c']), `« Tout valider » quatre fois en même temps : une seule fois compté (${JSON.stringify(s7)})`);
const lots = [...new Set((await T.query(`SELECT id FROM vals WHERE list = '${T2}'`)).map(x => x.id).filter(x => x.includes('.')).map(x => x.slice(0, x.indexOf('.'))))];
const res8 = await Promise.all([...lots, ...lots].map(id => call('ari', 'todoUndo', { id })));
const t8 = (await T.query(`SELECT state FROM todos WHERE id = '${T2}'`))[0], s8 = await sums();
ok(res8.filter(x => x.ok).length === lots.length && res8.every(x => x.ok || x.error === 'not_found') && t8.state === 'open' && JSON.stringify(s8) === '{"Cloth:c":5}', `annulé d'un coup, demandé deux fois en même temps : todolist rouverte, le reste gardé (${JSON.stringify(s8)})`);

// 5. commande : étapes choisies en même temps par deux admins
const due = NOW() + 30 * 36e5;
r = await call('vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 1 }], due });
const O1 = r.data.id;
const res6 = await Promise.all([call('ari', 'orderStep', { id: O1, to: 'production' }), call('kae', 'orderStep', { id: O1, to: 'delivered' }), call('ari', 'orderCancel', { id: O1, reason: 'x' })]);
const o6 = (await T.query(`SELECT state, acc_at, prod_at, del_at, can_at, ver FROM orders WHERE id = '${O1}'`))[0];
const coherent = (o6.state === 'cancelled' && o6.can_at > 0) || (o6.state === 'production' && o6.acc_at && o6.prod_at && !o6.del_at && !o6.can_at) || (o6.state === 'delivered' && o6.acc_at && o6.prod_at && o6.del_at && !o6.can_at);
ok(coherent, `commande cohérente après 3 changements simultanés : ${o6.state} (${res6.map(x => x.ok ? 'ok' : x.error).join(', ')})`);

await T.stop();
console.log(BAD ? `\n${BAD} problème(s)` : '\nTout est bon');
process.exit(BAD ? 1 : 0);
