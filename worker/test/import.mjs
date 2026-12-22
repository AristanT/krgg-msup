// Banc de test de l'étape 2 de la migration Cloudflare (transfert et bascule, faits le 16 décembre 2026 ; exportLogistique() et logiRetour()
// sont retirés de Code.gs depuis le 22 décembre : dernier script qui les a, voir codeLogi). exportLogistique(), dans le script
// Google simulé A (Sheet des stockpiles rempli par un vrai scénario, plus des lignes abîmées à la main), envoie le Sheet au vrai Worker
// (fil à part : D1 simulée, ou workerd avec TARGET=workerd), puis on vérifie :
//   1. refus sans rien envoyer si le Worker ou le script publié ne sont pas à jour ; pas de bascule si un envoi échoue
//   2. bascule : réponses du script (Sheet) et du Worker (D1) identiques pour toutes les lectures, puis pour des saisies faites des deux
//      côtés ; contenu Sheet / D1 identique table par table
//   3. après la bascule : bot Discord /stock lu dans le Worker ; appels de l'ancien site transmis au Worker par le script, y compris une
//      saisie dont la bascule arrive pendant l'attente du verrou ; Sheet intact ; export refusé une 2e fois ; logiRetour() ; doublons
// Lancer : node worker/test/import.mjs   (Node 22 ; aucun accès au réseau)
import { clock, FakeDate } from './gas.mjs';
import { hostWorker } from './sync.mjs';
import { USERS, MAP, WAR, SITE, LOGI_URL, SELF, warApi, makeGoogle, freshen, diff, codeOld, codeLogi } from './common.mjs';

const H = hostWorker();
const mode = { ping: '', self: '', failRows: '', failRead: false };
let BAD = 0, N = 0, SEED = 5000, armed = false, lastFresh = clock.get();
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; return cond; };

const OLD = makeGoogle(codeOld(), 'OLD'); // ancien script publié (pas de transmission) : refus « nouvelle version pas publiée »
// réseau du script A : Worker (fil à part), script publié (doGet), carte et API Foxhole
function fetchA(url, o = {}) {
  if (url === SITE + 'data/map.json') return { code: 200, body: MAP };
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? { code: 200, body: r } : null; }
  if (url === SELF) return { code: 200, body: mode.self === 'old' ? OLD.get() : A.get() };
  if (url.startsWith(LOGI_URL)) {
    const path = url.slice(LOGI_URL.length) || '/', method = String(o.method || 'get').toUpperCase();
    if (path === '/ping' && mode.ping === 'old') return { code: 200, body: { ok: true, data: { name: 'krgg-api', v: 'etape-1', db: true, key: true } } };
    if (path === '/google' && (mode.failRows || mode.failRead)) {
      const b = JSON.parse(o.payload);
      if ((b.import && b.import.table === mode.failRows) || (b.read && mode.failRead)) return { code: 200, body: { ok: false, error: 'D1_ERROR: essai' } };
    }
    return { code: 200, body: H.rpc({ kind: 'raw', path, method, body: o.payload, seed: SEED, now: clock.get() }) };
  }
  return null;
}
const A = makeGoogle(codeLogi(), 'A', true, { fetch: fetchA, onLock: S => { if (armed) { armed = false; S.props.set('LOGI_ON', String(clock.get())); } } });
A.S.props.set('DISCORD_RELAY_KEY', 'cle-relais');
console.log('Worker testé dans ' + H.rpc({ kind: 'label' }));

const sid = u => USERS[u][0];
const NOW = () => clock.get();
const log = () => A.S.logs.splice(0).join('\n');
const q = sql => H.rpc({ kind: 'query', sql });
const count = t => { try { return Number(q(`SELECT COUNT(*) AS n FROM ${t}`)[0].n); } catch (e) { if (/no such table/.test(e.message)) return 0; throw e; } };
const W = (req, seed) => JSON.parse(H.rpc({ kind: 'raw', path: '/', method: 'POST', body: JSON.stringify(req), seed, now: clock.get() }));
// appel du script qui lit le Sheet (bascule retirée le temps de l'appel)
function sheet(fn) { const on = A.S.props.get('LOGI_ON'); A.S.props.delete('LOGI_ON'); try { return fn(); } finally { if (on !== undefined) A.S.props.set('LOGI_ON', on); } }
function tick(dt) {
  clock.add(dt);
  if (clock.get() - lastFresh > 36e5) { freshen(A); H.rpc({ kind: 'freshen', now: clock.get() }); lastFresh = clock.get(); }
}
// saisie faite par le script seul (avant l'export)
function g(user, action, payload = {}, dt = 60000) {
  tick(dt);
  const r = A.call({ action, session: sid(user), ...payload }, ++SEED);
  if (!r.ok) { BAD++; console.log(`✗ (script) ${action} : ${r.error}`); }
  return r;
}
// écart voulu (16 décembre 2026) : le Worker complète par des 0 devant un code de stockpile de 1 à 5 chiffres
// (0 perdus par le Sheet, qui lit « 012345 » comme 12345) ; réponse du script attendue avec ce code complété
const pad6 = v => (/^\d{1,5}$/.test(String(v).trim()) ? String(v).trim().padStart(6, '0') : v);
const codes6 = x => (Array.isArray(x) ? x.map(codes6) : x && typeof x === 'object'
  ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'code' && typeof v === 'string' ? pad6(v) : codes6(v)])) : x);
// même appel au script (Sheet) et au Worker (D1), réponses comparées
function both(name, user, action, payload = {}, { dt = 60000, expect } = {}) {
  tick(dt);
  const req = { action, session: sid(user), ...payload }, seed = ++SEED;
  SEED = seed;
  const a = sheet(() => A.call(req, seed)), w = W(req, seed);
  N++;
  const d = diff(codes6(a), w);
  if (d.length) { BAD++; console.log(`✗ ${name}\n   ` + d.slice(0, 8).join('\n   ')); }
  if (expect !== undefined && (a.ok ? true : a.error) !== expect) { BAD++; console.log(`✗ ${name} : attendu ${expect}, obtenu ${a.ok ? true : a.error}`); }
  return a;
}

const meta = items => Object.fromEntries(Object.keys(items).map((k, i) => [k, [i * 10, k.replace(/:c$/, ''), 'Supplies']]));
const pile = o => ({ type: 'StorageFacility', at: NOW() - 5 * 6e4, ...o, meta: meta(o.items) });
const big = (n, f = 1) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['Item' + i + ':c', f + i]));
const due = h => NOW() + h * 36e5;

/* ---------------- Sheet rempli comme en vrai (script seul) ---------------- */
const dl1 = { hex: 'Deadlands', town: 'Lieu-dit', type: 'StorageFacility', name: 'KRGG-DL-01', x: 0.3012, y: 0.3355 };
const dlp = { hex: 'Deadlands', town: 'Lieu-dit', type: 'Seaport', name: 'Public', x: 0.71, y: 0.4 };
const cg1 = { hex: "Callahan's Passage", town: "Callahan's Gate", type: 'StorageFacility', name: 'KRGG-CG-01', x: 0.55, y: 0.45 };
const fi1 = { hex: 'The Fingers', town: 'Pointe', type: 'AircraftDepot', name: "Réserve d'Ari", x: 0.5, y: 0.5 };
let r = g('vosk', 'stockSave', { piles: [pile({ ...dl1, items: { 'Cloth:c': 12, 'SoldierSupplies:c': 30, ...big(120) } }), pile({ ...dlp, items: { 'Cloth:c': 3, FlatbedTruck: 2 } }),
  pile({ ...cg1, items: { 'Cloth:c': 100 } }), pile({ ...fi1, items: { 'RifleW:c': 7 } })] });
const [ID1, IDP, IDC] = r.data.map(x => x.pile.id);
g('mira', 'stockSave', { piles: [pile({ ...dl1, items: { 'Cloth:c': 20, 'SoldierSupplies:c': 25, 'Bandages:c': 4, ...big(118, 3) } })] });
g('vosk', 'stockEdit', { id: ID1, code: '012345', note: '=note', creator: 'Kaelen' });
g('mira', 'stockRefresh', { id: IDP });
g('vosk', 'stockHex', { hex: 'Deadlands', role: 'front' });
g('mira', 'stockHex', { hex: "Callahan's Passage", role: 'mid' });
g('ari', 'stockGoal', { goals: [{ key: 'Cloth:c', n: 900 }, { key: 'SoldierSupplies:c', scope: 'H:Deadlands', n: 300 }, { key: 'Cloth:c', scope: 'V:Deadlands|Deadlands Nord', n: 50 }, { key: 'RifleW:c', n: 25 }] });
r = g('ari', 'todoSave', { type: 'craft', title: 'Front Deadlands', note: 'vite', send: true, lines: [{ key: 'RifleW:c', n: 20, urgent: true, mpf: true }, { key: 'Bandages:c', n: 10, fac: true }] });
const T1 = r.data.id;
r = g('vosk', 'todoValidate', { id: T1, line: 'RifleW:c', q: 12 });
const V1 = r.data.vals[0].id;
g('mira', 'todoValidate', { id: T1, line: 'Bandages:c', q: 4 });
r = g('kae', 'todoSave', { type: 'farm', title: 'Salvage', place: 'V:Deadlands|Deadlands Nord', send: true, lines: [{ key: 'Cloth:c', n: 25, raw: 5000 }] });
const T2 = r.data.id;
g('vosk', 'todoValidate', { id: T2, line: 'Cloth:c', q: 1200 });
r = g('kae', 'todoSave', { type: 'move', title: 'Déplacer', from: 'V:Deadlands|Deadlands Nord', to: "V:Callahan's Passage|Callahan's Gate", lines: [{ key: 'Cloth:c', n: 60 }] });
const T3 = r.data.id;
r = g('ari', 'todoSave', { type: 'craft', title: 'Finie', send: true, lines: [{ key: 'Shovel:c', n: 2, mpf: true }] });
g('mira', 'todoValidate', { id: r.data.id, line: 'Shovel:c', q: 2 }); // terminée
r = g('vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 2 }, { key: 'Cloth:c', n: 15 }], due: due(21), place: 'Deadlands Nord · KRGG-DL-01', placeId: ID1, note: 'merci' });
const O1 = r.data.id;
r = g('mira', 'orderSave', { lines: [{ key: 'Shovel:c', n: 3 }], due: due(48) });
const O2 = r.data.id;
g('ari', 'orderStep', { id: O1, to: 'accepted' });
g('ari', 'orderCancel', { id: O2, reason: 'plus besoin' });
r = g('vosk', 'stockSave', { piles: [pile({ hex: 'Deadlands', town: 'Lieu-dit', name: 'À supprimer', x: 0.2, y: 0.2, items: { 'Cloth:c': 1 } })] });
g('ari', 'stockDelete', { id: r.data[0].pile.id });
// journal long (plusieurs envois au Worker) : 500 saisies de 40 objets
for (let i = 0; i < 500; i++) g('mira', 'stockSave', { piles: [pile({ ...cg1, items: big(40, i % 7) })] }, 1000);
g('vosk', 'stockRefresh', { id: ID1 }); // annulable 10 min, donc après l'import

// lignes abîmées ou ajoutées à la main dans le Sheet
const ss = A.S.books.get(A.S.props.get('STOCK_SHEET_ID')), sh = n => ss.getSheetByName(n);
const row1 = sh('Stockpiles').rows.find(x => x[0] === ID1);
sh('Stockpiles').rows.push(
  ['Kcasse1', 'cle|casse|1', 'Deadlands', 'Ville', 'StorageFacility', 'Cassé', 777, '', 0.1, 0.9, new FakeDate(NOW() - 36e5), '2026-12-15T10:00:00.000Z', USERS.vosk[1],
    new FakeDate(NOW() - 2 * 864e5), USERS.vosk[1], 'Ville · Dépôt · Cassé', 'pas du json', 1, 'xyz', 'Ville', '', '', '', ''],
  ['Kdouble1', row1[1], ...row1.slice(2, 15), 'Doublon', '{"Cloth:c":5}', 1, '', row1[19], '', '', '', ''], // même bâtiment et même nom que KRGG-DL-01
  ['', 'x', 'Deadlands', '', '', '', '', '', 0, 0, '', '', '', '', '', '', '{}', 0, '', '', '', '', '', ''] // sans identifiant : ignorée
);
sh('Journal').rows.push([new FakeDate(NOW()), new FakeDate(NOW() - 6e4), 'Kcasse1', 'Ville · Dépôt · Cassé', USERS.vosk[1], 'Vosk', 'saisie', 1, 1, 'pas du json', 143]);
sh('Objectifs').rows.push(['Shovel:c', 0, new FakeDate(NOW()), 'Ari', ''], ['Bandages:c', '', new FakeDate(NOW()), 'Ari', '']);
sh('Hexagones').rows.push(['The Fingers', 'xyz', new FakeDate(NOW()), 'Vosk']);
sh('Todolists').rows.push(['Tcasse1', 'craft', 'Lignes illisibles', '', 'open', '', '', '', 'pas du json', new FakeDate(NOW() - 864e5), USERS.ari[1], new FakeDate(NOW() - 864e5),
  USERS.ari[1], new FakeDate(NOW() - 864e5), '', 143]);
sh('Validations').rows.push(['Vtexte1', T2, 'Cloth:c', '5', '2026-12-16T00:30:00.000Z', USERS.mira[1], 'Mira']);
sh('Commandes').rows.push(['Ocasse1', 'pending', 'pas du json', new FakeDate(due(30)), '', '', '', new FakeDate(NOW() - 36e5), USERS.mira[1], 'Mira', new FakeDate(NOW() - 36e5),
  USERS.mira[1], '', '', '', '', '', '', '', '', '', 143]);
A.S.cache.clear();
console.log(`Sheet : ${sh('Stockpiles').rows.length - 1} stockpiles, ${sh('Journal').rows.length - 1} lignes de journal, ${sh('Objectifs').rows.length - 1} objectifs, `
  + `${sh('Todolists').rows.length - 1} todolists, ${sh('Validations').rows.length - 1} validations, ${sh('Commandes').rows.length - 1} commandes`);

/* ---------------- Refus ---------------- */
log();
mode.ping = 'old'; A.run('exportLogistique'); let L = log(); mode.ping = '';
ok(/PROBLEME - Worker krgg-api pas pret/.test(L) && !A.S.props.has('LOGI_ON') && count('piles') === 0, 'refus : Worker pas à jour, rien envoyé');
mode.self = 'old'; A.run('exportLogistique'); L = log(); mode.self = '';
ok(/PROBLEME - nouvelle version du script pas encore publiee/.test(L) && !A.S.props.has('LOGI_ON') && count('piles') === 0, 'refus : nouvelle version du script pas publiée, rien envoyé');
mode.failRows = 'todos'; A.run('exportLogistique'); L = log(); mode.failRows = '';
ok(/PROBLEME - Worker : D1_ERROR: essai/.test(L) && !A.S.props.has('LOGI_ON'), 'envoi des todolists en échec : pas de bascule');

/* ---------------- Export et bascule ---------------- */
tick(60000);
let t0 = Date.now();
A.run('exportLogistique');
L = log();
console.log('\nJournal d\'exécution de exportLogistique() :\n' + L.split('\n').map(x => '   ' + x).join('\n') + '\n');
ok(/OK - bascule faite/.test(L) && A.S.props.has('LOGI_ON') && !/ECART/.test(L), `export et bascule (${Date.now() - t0} ms)`);
ok(count('journal') === sh('Journal').rows.length - 1 && count('piles') === 6 && count('goals') === 6, 'D1 : journal complet, 6 stockpiles (sans la ligne sans identifiant), 6 objectifs (dont 2 à 0, cachés)');
const sizes = q('SELECT COUNT(*) AS n, MAX(length(changes)) AS m, SUM(length(changes)) AS s FROM journal')[0];
console.log(`   journal dans D1 : ${sizes.n} lignes, ${Math.round(sizes.s / 1024)} Ko de changements`);

/* ---------------- Lectures : script (Sheet) = Worker (D1) ---------------- */
for (const u of ['ari', 'vosk']) {
  both('stockList ' + u, u, 'stockList', {}, { expect: true, dt: 1000 });
  both('todoList ' + u, u, 'todoList', {}, { dt: 1000 });
  both('todoList all ' + u, u, 'todoList', { all: true }, { dt: 1000 });
  both('todoStats ' + u, u, 'todoStats', {}, { dt: 1000 });
  both('orderList ' + u, u, 'orderList', {}, { dt: 1000 });
  both('orderList all ' + u, u, 'orderList', { all: true }, { dt: 1000 });
  both('stockHistory 5000 ' + u, u, 'stockHistory', { limit: 5000 }, { dt: 1000 });
  both('stockHistory DL-01 ' + u, u, 'stockHistory', { id: ID1 }, { dt: 1000 });
  both('stockHistory contenu illisible ' + u, u, 'stockHistory', { id: 'Kcasse1' }, { dt: 1000 });
}
console.log(`✓ lectures comparées (${N} requêtes)`);

/* ---------------- Saisies après l'import, des deux côtés ---------------- */
both('stockRefresh undo (refresh d\'avant l\'import)', 'vosk', 'stockRefresh', { id: ID1, undo: true }, { expect: true });
both('stockSave DL-01 (doublon gardé à part)', 'mira', 'stockSave', { piles: [pile({ ...dl1, items: { 'Cloth:c': 21, ...big(10) } })] }, { expect: true });
both('stockSave nouveau', 'vosk', 'stockSave', { piles: [pile({ hex: 'Deadlands', town: 'Lieu-dit', name: 'KRGG-DL-09', x: 0.6, y: 0.6, items: { 'Cloth:c': 9 } })] }, { expect: true });
both('stockSave export ancien (stock_old)', 'mira', 'stockSave', { piles: [pile({ ...cg1, at: NOW() - 30 * 6e4, items: { 'Cloth:c': 1 } })] });
both('stockEdit contenu illisible', 'vosk', 'stockEdit', { id: 'Kcasse1', code: '1', note: 'réparé', creator: 'Mira', role: 'back' }, { expect: true });
both('stockRefresh doublon', 'mira', 'stockRefresh', { id: 'Kdouble1' }, { expect: true });
both('stockHex existant', 'mira', 'stockHex', { hex: 'deadlands', role: 'mid' }, { expect: true });
both('stockHex nouveau', 'mira', 'stockHex', { hex: 'Westgate', role: 'farm' });
both('stockGoal', 'kae', 'stockGoal', { goals: [{ key: 'Cloth:c', n: 1000 }, { key: 'RifleW:c', n: 0 }, { key: 'Bandages:c', scope: 'H:Deadlands', n: 40 }, { key: 'Shovel:c', n: 5 }] }, { expect: true });
both('todoValidate', 'mira', 'todoValidate', { id: T1, line: 'RifleW:c', q: 8 }, { expect: true });
both('todoValidate (terminée)', 'vosk', 'todoValidate', { id: T1, line: 'Bandages:c', q: 6 }, { expect: true });
both('todoUndo d\'une validation d\'avant l\'import (rouverte)', 'vosk', 'todoUndo', { id: V1 }, { expect: true });
both('todoValidate farm (validation texte importée)', 'mira', 'todoValidate', { id: T2, line: 'Cloth:c', q: 3795 }, { expect: true });
both('todoSave brouillon envoyé', 'kae', 'todoSave', { id: T3, type: 'move', title: 'Déplacer', send: true, from: 'V:Deadlands|Deadlands Nord', to: "V:Callahan's Passage|Callahan's Gate", lines: [{ key: 'Cloth:c', n: 60 }] }, { expect: true });
both('todoValidate lignes illisibles', 'vosk', 'todoValidate', { id: 'Tcasse1', line: 'x', q: 1 }, { expect: 'not_found' });
both('todoDelete', 'ari', 'todoDelete', { id: 'Tcasse1' }, { expect: true });
both('orderStep production', 'ari', 'orderStep', { id: O1, to: 'production' }, { expect: true });
both('orderSave objets illisibles corrigés', 'ari', 'orderSave', { id: 'Ocasse1', lines: [{ key: 'TruckW', n: 1 }], due: due(30) }, { expect: true });
both('orderSave nouvelle', 'mira', 'orderSave', { lines: [{ key: 'Shovel:c', n: 1 }], due: due(25) }, { expect: true });
both('orderCancel membre (pas en attente)', 'vosk', 'orderCancel', { id: O1 }, { expect: 'forbidden' });
both('orderDelete', 'ari', 'orderDelete', { id: O2 }, { expect: true });
both('stockDelete doublon', 'ari', 'stockDelete', { id: 'Kdouble1' }, { expect: true });
both('stockList après', 'vosk', 'stockList', {}, { expect: true });
both('stockHistory après', 'ari', 'stockHistory', { limit: 40 });
both('todoList après', 'ari', 'todoList', { all: true });
both('todoStats après', 'mira', 'todoStats', { from: NOW() - 36e5 });
both('orderList après', 'ari', 'orderList', { all: true });
console.log(`✓ saisies comparées (${N} requêtes en tout)`);

/* ---------------- Contenu : Sheet et D1, table par table ---------------- */
{
  const rowsOf = n => sh(n).rows.slice(1).filter(x => x.some(v => v !== '' && v !== undefined && v !== null));
  const ms = v => (v instanceof Date ? v.getTime() : v === '' || v === undefined || v === null ? 0 : Number(new Date(v)) || 0);
  const js = (v, d) => { try { const x = JSON.parse(v || d); return x && typeof x === 'object' ? x : JSON.parse(d); } catch (e) { return JSON.parse(d); } };
  const role = v => (['front', 'mid', 'back', 'farm'].includes(String(v)) ? String(v) : '');
  const cmp = (name, x, y) => { const d = diff(x, y); if (d.length) { BAD++; console.log(`✗ contenu ${name}\n   ` + d.slice(0, 8).join('\n   ')); } else console.log(`✓ contenu ${name} : ${x.length} lignes identiques`); };
  cmp('Stockpiles', rowsOf('Stockpiles').filter(x => x[0]).map(x => [x[0], x[1], x[2], x[3], x[4], x[5], pad6(String(x[6])), x[7], x[8], x[9], ms(x[10]), ms(x[11]), x[12], ms(x[13]), x[14], x[15],
    js(x[16], '{}'), x[17], role(x[18]), x[19], x[20], ms(x[21]), x[22], x[23]]),
  q('SELECT * FROM piles ORDER BY rowid').map(p => [p.id, p.pkey.replace(/#\d+$/, ''), p.hex, p.town, p.btype, p.name, pad6(p.code), p.note, p.x, p.y, p.at, p.saved_at, p.saved_by, p.created_at,
    p.created_by, p.tab, js(p.items, '{}'), p.saves, role(p.role), p.place, p.creator, p.refresh_at, p.refresh_by, p.refresh_prev]));
  cmp('Journal', rowsOf('Journal').map(x => [ms(x[0]), ms(x[1]), String(x[2]), String(x[3]), String(x[4]), String(x[5]), String(x[6]), Number(x[7]) || 0, Number(x[8]) || 0, js(x[9], '{}'), Number(x[10]) || 0]),
    q('SELECT * FROM journal ORDER BY id').map(j => [j.at, j.at_game, j.pile_id, j.pile, j.email, j.pseudo, j.act, j.n, j.crates, js(j.changes, '{}'), j.war]));
  cmp('Objectifs', rowsOf('Objectifs').filter(x => x[0]).map(x => [x[0], Number(x[1]) || 0, ms(x[2]), x[3], String(x[4] || '')]),
    q('SELECT * FROM goals ORDER BY rowid').map(x => [x.ikey, x.n, x.at, x.upd_by, x.scope]));
  cmp('Hexagones', rowsOf('Hexagones').filter(x => x[0]).map(x => [x[0], x[1], ms(x[2]), x[3]]), q('SELECT * FROM hexes ORDER BY rowid').map(x => [x.hex, x.role, x.at, x.upd_by]));
  cmp('Todolists', rowsOf('Todolists').filter(x => x[0]).map(x => [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], js(x[8], '[]'), ms(x[9]), x[10], ms(x[11]), x[12], ms(x[13]), ms(x[14]), x[15]]),
    q('SELECT * FROM todos ORDER BY rowid').map(x => [x.id, x.ttype, x.title, x.note, x.state, x.src, x.dst, x.place, js(x.lines, '[]'), x.created_at, x.created_by, x.updated_at, x.updated_by, x.sent_at, x.done_at, x.war]));
  cmp('Validations', rowsOf('Validations').filter(x => x[0]).map(x => [x[0], x[1], x[2], Number(x[3]), ms(x[4]), x[5], x[6]]),
    q('SELECT * FROM vals ORDER BY rowid').map(x => [x.id, x.list, x.line, x.q, x.at, x.email, x.pseudo]));
  cmp('Commandes', rowsOf('Commandes').filter(x => x[0]).map(x => [x[0], x[1], js(x[2], '[]'), ms(x[3]), x[4], x[5], x[6], ms(x[7]), x[8], x[9], ms(x[10]), x[11], ms(x[12]), x[13], ms(x[14]), x[15],
    ms(x[16]), x[17], ms(x[18]), x[19], x[20], x[21]]),
  q('SELECT * FROM orders ORDER BY rowid').map(x => [x.id, x.state, js(x.lines, '[]'), x.due, x.place, x.place_id, x.note, x.created_at, x.created_by, x.pseudo, x.updated_at, x.updated_by,
    x.acc_at, x.acc_by, x.prod_at, x.prod_by, x.del_at, x.del_by, x.can_at, x.can_by, x.reason, x.war]));
}

/* ---------------- Bot Discord /stock : lu dans le Worker après la bascule ---------------- */
for (const b of [{ q: 'places' }, { q: 'stock', place: 'G' }, { q: 'stock', place: 'H:Deadlands' }, { q: 'stock', place: 'V:Deadlands|Deadlands Nord' }, { q: 'stock', place: 'T:front' }]) {
  tick(1000);
  const req = { action: 'bot', key: 'cle-relais', ...b }, seed = ++SEED;
  const a = sheet(() => A.call(req, seed)), w = A.call(req, seed), d = diff(a, w);
  N++;
  ok(a.ok && w.ok && !d.length, 'bot ' + JSON.stringify(b) + (a.ok ? ' : mêmes données (Sheet / Worker)' : ' : ' + a.error) + (d.length ? '\n   ' + d.slice(0, 5).join('\n   ') : ''));
}
mode.failRead = true;
r = A.call({ action: 'bot', key: 'cle-relais', q: 'places' }, ++SEED);
mode.failRead = false;
ok(!r.ok && /Worker/.test(r.error), 'bot : la lecture passe bien par le Worker après la bascule');

/* ---------------- Ancien site après la bascule : appels transmis, Sheet intact ---------------- */
const snapSheet = () => ['Stockpiles', 'Journal', 'Objectifs', 'Hexagones', 'Todolists', 'Validations', 'Commandes'].map(n => JSON.stringify(sh(n).rows)).join('|');
const before = snapSheet();
for (const [u, a, p] of [['vosk', 'stockList', {}], ['ari', 'todoList', { all: true }], ['mira', 'orderList', {}], ['mira', 'stockHistory', { limit: 50 }], ['rec', 'stockList', {}], ['ban', 'todoList', {}]]) {
  tick(1000);
  const req = { action: a, session: sid(u), ...p }, seed = ++SEED;
  SEED = seed;
  const x = A.call(req, seed), w = W(req, seed), d = diff(x, w);
  N++;
  ok(!d.length, `ancien site, ${a} (${u}) transmis : ${x.ok ? 'même réponse que le Worker' : 'même erreur (' + x.error + ')'}` + (d.length ? '\n   ' + d.slice(0, 5).join('\n   ') : ''));
}
tick(1000);
r = A.call({ action: 'stockRefresh', session: sid('mira'), id: IDC }, ++SEED);
ok(r.ok && r.data.refreshBy === 'Mira', 'ancien site, saisie transmise au Worker');
// bascule faite pendant que la saisie attend le verrou : transmise aussi, rien dans le Sheet
A.S.props.delete('LOGI_ON');
armed = true;
tick(1000);
r = A.call({ action: 'stockSave', session: sid('vosk'), piles: [pile({ ...dl1, items: { 'Cloth:c': 77 } })] }, ++SEED);
ok(r.ok && r.data[0].ok && !armed && A.S.props.has('LOGI_ON'), 'bascule pendant l\'attente du verrou : saisie transmise au Worker');
ok(JSON.parse(q(`SELECT items FROM piles WHERE id = '${ID1}'`)[0].items)['Cloth:c'] === 77, 'cette saisie est dans D1');
ok(snapSheet() === before, 'Sheet des stockpiles inchangé depuis la bascule');

/* ---------------- Export relancé, logiRetour, doublons ---------------- */
const nj = count('journal');
A.run('exportLogistique'); L = log();
ok(/RIEN A FAIRE - bascule deja faite/.test(L) && count('journal') === nj, 'export relancé après la bascule : refusé, rien recopié');
A.run('logiRetour'); L = log();
ok(/OK - logistique revenue sur le Sheet/.test(L) && !A.S.props.has('LOGI_ON'), 'logiRetour() : bascule annulée');
r = A.call({ action: 'stockList', session: sid('vosk') }, ++SEED);
ok(r.ok && r.data.piles.find(p => p.id === ID1).items['Cloth:c'] === 21, 'après logiRetour() : le script relit le Sheet');
// doublons ajoutés à la main : le premier compte (comme le script), l'import passe
sh('Objectifs').rows.push(['Cloth:c', 5, new FakeDate(NOW()), 'Ari', '']);
sh('Hexagones').rows.push([' DEADLANDS ', 'back', new FakeDate(NOW()), 'Ari']);
['Stockpiles', 'Todolists', 'Validations', 'Commandes'].forEach(n => { const t = sh(n); t.rows.push(t.rows[1].slice()); });
A.S.cache.clear();
tick(60000);
A.run('exportLogistique'); L = log();
ok(/OK - bascule faite/.test(L) && !/ECART/.test(L) && (L.match(/en double/g) || []).length === 6, 'doublons : import passé, le premier est gardé (6 notes)');
console.log(L.split('\n').filter(x => /^Note/.test(x)).map(x => '   ' + x).join('\n'));

const errs = BAD;
console.log(`\n${N} requêtes comparées, ${errs} écart(s)`);
await H.stop();
process.exit(errs ? 1 : 0);
