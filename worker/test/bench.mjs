// Banc de comparaison de la migration Cloudflare (étape 1) : le même scénario rejoué sur
//   A = ancien Code.gs (commit 18acb65), B = nouveau Code.gs, W = Worker krgg-api (base D1 simulée, sessions vérifiées par un 3e script Google C).
// Chaque réponse de B et de W doit être identique à celle de A (même horloge, même hasard, mêmes comptes).
// À la fin : contenu du Sheet des stockpiles de A comparé à la base D1 de W, table par table.
// Lancer : node worker/test/bench.mjs   (Node 22 ; aucun accès au réseau)
import { clock } from './gas.mjs';
import { makeTarget, SCRIPT_URL } from './target.mjs';
import { USERS, KEY, WAR, warApi, makeGoogle, freshen, diff, codeOld, codeNew } from './common.mjs';

const A = makeGoogle(codeOld(), 'A', false), B = makeGoogle(codeNew(), 'B'), C = makeGoogle(codeNew(), 'C');
const net = { googleCalls: 0, googleDown: false };
// réseau du Worker : script Google simulé (C) et API Foxhole simulée
async function outbound(url, body) {
  if (url === SCRIPT_URL) {
    if (net.googleDown) return null;
    net.googleCalls++;
    return JSON.stringify(C.call(JSON.parse(body), 999));
  }
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? JSON.stringify(r) : null; }
  return null;
}

const T = await makeTarget(outbound), W = T.W, query = T.query, stop = T.stop;
console.log('Worker testé dans ' + T.label);

let SEED = 1000, N = 0, BAD = 0, lastFresh = clock.get();
const results = [];
const sid = u => (USERS[u] ? USERS[u][0] : u);
function check(name, x, y, tag) {
  const d = diff(x, y);
  if (d.length) { BAD++; console.log(`✗ ${name} (${tag})\n   ` + d.slice(0, 8).join('\n   ')); }
  return !d.length;
}
function tick(dt) {
  clock.add(dt);
  if (clock.get() - lastFresh > 36e5) { [A, B, C].forEach(freshen); lastFresh = clock.get(); }
}

// appel du site : A, B et W, réponses comparées ; expect : code d'erreur attendu (ou true pour ok)
async function step(name, user, action, payload = {}, { dt = 60000, expect } = {}) {
  tick(dt);
  const req = { action, session: sid(user), ...payload }, seed = ++SEED;
  const a = A.call(req, seed), b = B.call(req, seed), w = await W(req, seed);
  N++;
  const ok1 = check(name, a, b, 'A/B'), ok2 = check(name, a, w, 'A/W');
  if (expect !== undefined) {
    const got = a.ok ? true : a.error;
    if (got !== expect) { BAD++; console.log(`✗ ${name} : attendu ${expect}, obtenu ${got}`); }
  }
  results.push({ name, ok: ok1 && ok2, a });
  return a;
}
// action du site qui ne touche pas la logistique (guerre, rôles) : sur les 3 scripts, puis envois au Worker (logiPush_ de C)
async function gstep(name, user, action, payload = {}, { dt = 60000 } = {}) {
  tick(dt);
  const req = { action, session: sid(user), ...payload }, seed = ++SEED;
  const a = A.call(req, seed), b = B.call(req, seed), c = C.call(req, seed);
  check(name, a, b, 'A/B'); check(name, a, c, 'A/C');
  const pushes = C.S.pushes.splice(0);
  for (const p of pushes) { const r = await W(p, seed, '/google'); if (!r.ok) { BAD++; console.log('✗ push refusé', r); } }
  B.S.pushes.splice(0);
  return { a, pushes: pushes.length };
}

const NOW = () => clock.get();
const meta = items => Object.fromEntries(Object.keys(items).map((k, i) => [k, [i * 10, k.replace(/:c$/, ''), 'Supplies']]));
const pile = (o) => ({ type: 'StorageFacility', at: NOW() - 5 * 6e4, ...o, meta: meta(o.items) });
const big = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['Item' + i + ':c', 1 + i]));

/* ---------------- Stockpiles ---------------- */
await step('stockList vide', 'vosk', 'stockList', {}, { expect: true });
const dl1 = { hex: 'Deadlands', town: 'Lieu-dit', type: 'StorageFacility', name: 'KRGG-DL-01', x: 0.3012, y: 0.3355 };
const dlp = { hex: 'Deadlands', town: 'Lieu-dit', type: 'Seaport', name: 'Public', x: 0.71, y: 0.4 };
let r = await step('stockSave 2 nouveaux', 'vosk', 'stockSave', { piles: [
  pile({ ...dl1, items: { 'Cloth:c': 12, 'SoldierSupplies:c': 30, 'RifleW:c': 5 } }),
  pile({ ...dlp, items: { 'Cloth:c': 3, 'FlatbedTruck': 2 } })
] }, { expect: true });
const ID1 = r.data[0].pile.id, IDP = r.data[1].pile.id;
await step('stockSave saisie (changements)', 'mira', 'stockSave', { piles: [pile({ ...dl1, items: { 'Cloth:c': 20, 'SoldierSupplies:c': 30, 'Bandages:c': 4 } })] });
await step('stockSave export ancien (stock_old)', 'mira', 'stockSave', { piles: [pile({ ...dl1, at: NOW() - 20 * 6e4, items: { 'Cloth:c': 1 } })] });
await step('stockSave hexagone muet + invalide + doublon dans la même requête', 'vosk', 'stockSave', { piles: [
  pile({ hex: "Callahan's Passage", town: "Callahan's Gate", type: 'StorageFacility', name: 'KRGG-CG-01', x: 0.55, y: 0.45, items: { 'Cloth:c': 100 } }),
  pile({ hex: '', town: 'x', name: 'Y', x: 0.1, y: 0.1, items: { 'Cloth:c': 1 } }),
  pile({ hex: 'Deadlands', town: 'Lieu-dit', name: 'KRGG-DL-02', x: 0.2, y: 0.82, items: { 'Cloth:c': 7 } }),
  pile({ hex: 'Deadlands', town: 'Lieu-dit', name: 'KRGG-DL-02', x: 0.2, y: 0.82, items: { 'Cloth:c': 8, 'Shovel:c': 1 } }),
  pile({ hex: 'Deadlands', name: 'Négatif', x: 0.2, y: 0.2, items: { 'Cloth:c': -1 } }),
  pile({ hex: 'Deadlands', name: 'Trop', x: 0.2, y: 0.2, items: big(801) }),
  pile({ hex: 'Hexagone inconnu', town: 'Ville X', name: 'Z', x: 0.5, y: 0.5, items: { 'Cloth:c': 2 } }),
  pile({ hex: 'deadlands', town: '', place: 'Ailleurs', name: 'krgg dl 03', x: 0.9, y: 0.1, at: NOW() + 36e5, items: { 'Cloth:c': 1, 'Vide:c': 0 } }),
  pile({ hex: 'The Fingers', town: 'T', type: 'AircraftDepot', name: 'Avions [1]: test/x', x: 0.5, y: 0.5, items: {} })
] });
await step('stockSave 21 stockpiles', 'vosk', 'stockSave', { piles: Array.from({ length: 21 }, (_, i) => pile({ ...dl1, name: 'N' + i, items: { 'Cloth:c': 1 } })) }, { expect: 'invalid_text' });
await step('stockSave sans piles', 'vosk', 'stockSave', {}, { expect: 'invalid_text' });
await step('stockEdit', 'vosk', 'stockEdit', { id: ID1, code: '012345', note: '=note', creator: 'Kaelen' }, { expect: true });
await step('stockEdit type front', 'mira', 'stockEdit', { id: ID1, code: '', note: 'n', role: 'front' });
await step('stockEdit type invalide', 'mira', 'stockEdit', { id: ID1, code: '', note: '', role: 'x' }, { expect: 'invalid_text' });
await step('stockEdit inconnu', 'mira', 'stockEdit', { id: 'Knope', code: '', note: '' }, { expect: 'not_found' });
await step('stockEdit code trop long', 'mira', 'stockEdit', { id: ID1, code: 'x'.repeat(21), note: '' }, { expect: 'invalid_text' });
await step('stockRefresh', 'vosk', 'stockRefresh', { id: ID1 }, { expect: true });
await step('stockRefresh undo par un autre', 'mira', 'stockRefresh', { id: ID1, undo: true }, { expect: 'forbidden' });
await step('stockRefresh undo', 'vosk', 'stockRefresh', { id: ID1, undo: true }, { expect: true });
await step('stockRefresh 2', 'vosk', 'stockRefresh', { id: ID1 });
await step('stockRefresh undo trop tard', 'vosk', 'stockRefresh', { id: ID1, undo: true }, { dt: 11 * 6e4, expect: 'forbidden' });
await step('stockRefresh Mira', 'mira', 'stockRefresh', { id: IDP });
await step('stockHex', 'vosk', 'stockHex', { hex: 'Deadlands', role: 'front' }, { expect: true });
await step('stockHex même hexagone autre écriture', 'mira', 'stockHex', { hex: ' deadlands ', role: 'mid' });
await step('stockHex 2e hexagone', 'mira', 'stockHex', { hex: "Callahan's Passage", role: '' });
await step('stockHex type invalide', 'mira', 'stockHex', { hex: 'Deadlands', role: 'x' }, { expect: 'invalid_text' });
await step('stockGoal membre', 'vosk', 'stockGoal', { key: 'Cloth:c', n: 10 }, { expect: 'forbidden' });
await step('stockGoal un', 'ari', 'stockGoal', { key: 'Cloth:c', scope: '', n: 900 }, { expect: true });
await step('stockGoal plusieurs', 'kae', 'stockGoal', { goals: [
  { key: 'SoldierSupplies:c', scope: 'H:Deadlands', n: 300 }, { key: 'Cloth:c', scope: 'V:Deadlands|Deadlands Nord', n: 50 }, { key: 'Cloth:c', n: 0 },
  { key: 'Cloth:c', n: 1200 }, { key: 'Bandages:c', scope: 'H:Deadlands', n: 80 }, { key: 'Bandages:c', scope: 'H:Deadlands', n: 0 }, { key: 'RifleW:c', n: '25,5' }
] });
await step('stockGoal portée invalide', 'ari', 'stockGoal', { key: 'Cloth:c', scope: 'X:1', n: 1 }, { expect: 'invalid_text' });
await step('stockGoal 501', 'ari', 'stockGoal', { goals: Array.from({ length: 501 }, (_, i) => ({ key: 'K' + i, n: 1 })) }, { expect: 'invalid_text' });
await step('stockGoal n invalide', 'ari', 'stockGoal', { key: 'Cloth:c', n: -1 }, { expect: 'invalid_number' });
await step('stockHistory tout', 'mira', 'stockHistory', {}, { expect: true });
await step('stockHistory un stockpile', 'mira', 'stockHistory', { id: ID1, limit: 2 });
await step('stockHistory 5000', 'mira', 'stockHistory', { limit: 5000 });
await step('stockHistory limite illisible', 'mira', 'stockHistory', { limit: 'abc' });
await step('stockDelete membre', 'vosk', 'stockDelete', { id: IDP }, { expect: 'forbidden' });
await step('stockDelete', 'ari', 'stockDelete', { id: IDP }, { expect: true });
await step('stockDelete inconnu', 'ari', 'stockDelete', { id: IDP }, { expect: 'not_found' });
await step('stockList membre', 'mira', 'stockList', {}, { expect: true });
await step('stockList admin', 'kae', 'stockList', {}, { expect: true });
await step('stockList en attente', 'rec', 'stockList', {}, { expect: 'forbidden' });
await step('stockList bloqué', 'ban', 'stockList', {}, { expect: 'blocked' });
await step('stockList session inconnue', 'sess-inconnue', 'stockList', {}, { expect: 'auth' });
await step('stockList session inconnue bien formée', 'f'.repeat(64), 'stockList', {}, { expect: 'auth' });
await step('stockList ancien compte Google', 'old', 'stockList', {}, { expect: 'auth' });
await step('stockList sans session', '', 'stockList', {}, { expect: 'auth' });
await step('stockFoo membre', 'vosk', 'stockFoo', {}, { expect: 'forbidden' });
await step('stockFoo admin', 'ari', 'stockFoo', {}, { expect: 'unknown_action' });
await step('stockSave Callahan (ville déjà connue)', 'vosk', 'stockSave', { piles: [pile({ hex: "Callahan's Passage", town: 'Autre', type: 'StorageFacility', name: 'KRGG-CG-01', x: 0.55, y: 0.45, items: { 'Cloth:c': 90 } })] });

/* ---------------- Todolists ---------------- */
r = await step('todoSave craft brouillon', 'ari', 'todoSave', { type: 'craft', title: 'Front Deadlands', note: 'vite', lines: [
  { key: 'RifleW:c', n: 20, urgent: true, mpf: true }, { key: 'Bandages:c', n: '10', fac: true }, { key: 'HEGrenade:c', n: 3, mpf: true, mode: 'b' }] }, { expect: true });
const T1 = r.data.id;
await step('todoList membre (brouillon caché)', 'vosk', 'todoList', {}, { expect: true });
await step('todoList admin', 'kae', 'todoList', {});
await step('todoSave envoi', 'ari', 'todoSave', { id: T1, send: true, type: 'craft', title: 'Front Deadlands', note: '', lines: [
  { key: 'RifleW:c', n: 20, urgent: true, mpf: true }, { key: 'Bandages:c', n: 10, fac: true }] }, { expect: true });
r = await step('todoValidate Vosk', 'vosk', 'todoValidate', { id: T1, line: 'RifleW:c', q: 12 }, { expect: true });
const V1 = r.data.vals[0].id;
await step('todoValidate Mira (reste)', 'mira', 'todoValidate', { id: T1, line: 'RifleW:c', q: '8' });
r = await step('todoValidate Mira (terminée)', 'mira', 'todoValidate', { id: T1, line: 'Bandages:c', q: 10 });
await step('todoUndo par un autre membre', 'mira', 'todoUndo', { id: V1 }, { expect: 'forbidden' });
await step('todoUndo Vosk (rouverte)', 'vosk', 'todoUndo', { id: V1 }, { expect: true });
await step('todoUndo déjà annulée', 'vosk', 'todoUndo', { id: V1 }, { expect: 'not_found' });
await step('todoValidate ligne inconnue', 'vosk', 'todoValidate', { id: T1, line: 'Nope:c', q: 1 }, { expect: 'not_found' });
await step('todoValidate q = 0', 'vosk', 'todoValidate', { id: T1, line: 'RifleW:c', q: 0 }, { expect: 'invalid_number' });
r = await step('todoValidate retermine', 'vosk', 'todoValidate', { id: T1, line: 'RifleW:c', q: 12 });
await step('todoSave farm', 'kae', 'todoSave', { type: 'farm', title: 'Salvage', place: 'V:Deadlands|Deadlands Nord', lines: [{ key: 'Cloth:c', n: 25, raw: 5000 }], send: true }, { expect: true });
await step('todoSave farm objet interdit', 'kae', 'todoSave', { type: 'farm', lines: [{ key: 'RifleW:c', n: 1, raw: 2 }] }, { expect: 'invalid_text' });
await step('todoSave move départ = arrivée', 'kae', 'todoSave', { type: 'move', from: 'V:Deadlands|Nord', to: 'V:Deadlands|Nord', lines: [{ key: 'Cloth:c', n: 60 }] }, { expect: 'invalid_text' });
r = await step('todoSave move', 'kae', 'todoSave', { type: 'move', title: 'Déplacer', from: 'V:Deadlands|Deadlands Nord', to: "V:Callahan's Passage|Callahan's Gate", lines: [{ key: 'Cloth:c', n: 60 }, { key: 'FlatbedTruck', n: 1 }] });
const T3 = r.data.id;
await step('todoValidate brouillon', 'vosk', 'todoValidate', { id: T3, line: 'Cloth:c', q: 1 }, { expect: 'not_found' });
await step('todoSave lieu invalide', 'kae', 'todoSave', { type: 'move', from: 'H:Deadlands', to: 'V:a|b', lines: [{ key: 'Cloth:c', n: 1 }] }, { expect: 'invalid_text' });
await step('todoSave craft sans usine', 'kae', 'todoSave', { type: 'craft', lines: [{ key: 'Cloth:c', n: 1 }] }, { expect: 'invalid_text' });
await step('todoSave doublon', 'kae', 'todoSave', { type: 'craft', lines: [{ key: 'Cloth:c', n: 1, mpf: true }, { key: 'Cloth:c', n: 2, mpf: true }] }, { expect: 'invalid_text' });
await step('todoSave type changé', 'kae', 'todoSave', { id: T3, type: 'craft', lines: [{ key: 'Cloth:c', n: 1, mpf: true }] }, { expect: 'invalid_text' });
await step('todoSave inconnue', 'kae', 'todoSave', { id: 'Tnope', type: 'craft', lines: [{ key: 'Cloth:c', n: 1, mpf: true }] }, { expect: 'not_found' });
await step('todoSave membre', 'vosk', 'todoSave', { type: 'craft', lines: [{ key: 'Cloth:c', n: 1, mpf: true }] }, { expect: 'forbidden' });
await step('todoStats', 'mira', 'todoStats', {}, { expect: true });
await step('todoStats depuis', 'mira', 'todoStats', { from: NOW() - 3 * 6e4 });
await step('todoList terminée < 30 min', 'vosk', 'todoList', {});
await step('todoList terminée > 30 min', 'vosk', 'todoList', {}, { dt: 31 * 6e4 });
await step('todoList all (admin)', 'ari', 'todoList', { all: true });
await step('todoList all (membre)', 'vosk', 'todoList', { all: true });
await step('todoUndo admin (Mira)', 'ari', 'todoUndo', { id: r.data && r.data.id ? 'x' : 'x' }, { expect: 'not_found' });
await step('todoDelete membre', 'vosk', 'todoDelete', { id: T3 }, { expect: 'forbidden' });
await step('todoDelete', 'ari', 'todoDelete', { id: T3 }, { expect: true });
await step('todoDelete inconnue', 'ari', 'todoDelete', { id: T3 }, { expect: 'not_found' });
await step('todoFoo admin', 'ari', 'todoFoo', {}, { expect: 'unknown_action' });

/* ---------------- Commandes Facilities ---------------- */
const due = h => NOW() + h * 36e5;
r = await step('orderSave', 'vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 2 }, { key: 'Cloth:c', n: '15' }], due: due(21), place: 'Deadlands Nord · KRGG-DL-01', placeId: ID1, note: 'merci' }, { expect: true });
const O1 = r.data.id;
await step('orderSave trop tôt', 'vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 1 }], due: due(19) }, { expect: 'order_due' });
await step('orderSave trop tard', 'vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 1 }], due: due(61 * 24) }, { expect: 'order_due' });
await step('orderSave 41 objets', 'vosk', 'orderSave', { lines: Array.from({ length: 41 }, (_, i) => ({ key: 'K' + i, n: 1 })), due: due(30) }, { expect: 'invalid_text' });
await step('orderSave doublon', 'vosk', 'orderSave', { lines: [{ key: 'A', n: 1 }, { key: 'A', n: 2 }], due: due(30) }, { expect: 'invalid_text' });
await step('orderSave sans lieu (placeId effacé)', 'mira', 'orderSave', { lines: [{ key: 'Shovel:c', n: 3 }], due: due(48), place: '', placeId: 'K123' }, { expect: true });
await step('orderSave modif par un autre', 'mira', 'orderSave', { id: O1, lines: [{ key: 'TruckW', n: 1 }], due: due(30) }, { expect: 'forbidden' });
await step('orderSave modif par le demandeur', 'vosk', 'orderSave', { id: O1, lines: [{ key: 'TruckW', n: 3 }], due: due(30), place: 'x', placeId: '' }, { expect: true });
await step('orderList membre', 'mira', 'orderList', {}, { expect: true });
await step('orderStep membre', 'vosk', 'orderStep', { id: O1, to: 'accepted' }, { expect: 'forbidden' });
await step('orderStep acceptée', 'ari', 'orderStep', { id: O1, to: 'accepted' }, { expect: true });
await step('orderStep même étape', 'ari', 'orderStep', { id: O1, to: 'accepted' });
await step('orderStep production', 'kae', 'orderStep', { id: O1, to: 'production' });
await step('orderSave demandeur (pas en attente)', 'vosk', 'orderSave', { id: O1, lines: [{ key: 'TruckW', n: 1 }], due: due(30) }, { expect: 'forbidden' });
await step('orderSave admin', 'ari', 'orderSave', { id: O1, lines: [{ key: 'TruckW', n: 4 }], due: due(25) }, { expect: true });
await step('orderStep invalide', 'ari', 'orderStep', { id: O1, to: 'x' }, { expect: 'invalid_text' });
await step('orderCancel demandeur (pas en attente)', 'vosk', 'orderCancel', { id: O1 }, { expect: 'forbidden' });
await step('orderCancel admin', 'ari', 'orderCancel', { id: O1, reason: 'plus besoin' }, { expect: true });
await step('orderCancel déjà annulée', 'ari', 'orderCancel', { id: O1 }, { expect: 'order_closed' });
await step('orderSave annulée', 'ari', 'orderSave', { id: O1, lines: [{ key: 'TruckW', n: 4 }], due: due(25) }, { expect: 'order_closed' });
await step('orderStep repart en attente', 'ari', 'orderStep', { id: O1, to: 'pending' });
await step('orderStep livrée', 'ari', 'orderStep', { id: O1, to: 'delivered' });
await step('orderList admin', 'ari', 'orderList', {});
// pseudo changé sur Discord (Vosk -> Vosky) et compte supprimé à la main (Kaelen) : noms relus partout (Worker : à la vérification suivante)
for (const G of [A, B, C]) {
  const us = G.main.getSheetByName('Utilisateurs');
  us.rows.forEach(r => { if (r[0] === USERS.vosk[1]) r[1] = 'Vosky'; });
  us.rows = us.rows.filter(r => r[0] !== USERS.kae[1]);
  G.S.cache.clear();
}
await step('orderList 8 jours après', 'vosk', 'orderList', {}, { dt: 8 * 864e5 });
await step('stockList noms à jour', 'vosk', 'stockList', {});
await step('stockHistory noms à jour', 'ari', 'stockHistory', { limit: 100 });
await step('todoList noms à jour', 'ari', 'todoList', { all: true });
await step('todoStats noms à jour', 'vosk', 'todoStats', {});
await step('compte supprimé', 'kae', 'stockList', {}, { expect: 'auth' });
await step('orderList all admin', 'ari', 'orderList', { all: true });
await step('orderDelete membre', 'vosk', 'orderDelete', { id: O1 }, { expect: 'forbidden' });
await step('orderDelete', 'ari', 'orderDelete', { id: O1 }, { expect: true });
await step('orderDelete inconnue', 'ari', 'orderDelete', { id: O1 }, { expect: 'not_found' });
await step('orderFoo membre', 'vosk', 'orderFoo', {}, { expect: 'forbidden' });

/* ---------------- Guerre, rôles, envois de Google ---------------- */
let g = await gstep('setFaction C', 'ari', 'setFaction', { faction: 'C' });
await step('todoList après faction', 'mira', 'todoList', {}, { dt: 1000 });
await step('stockList avant fin de guerre', 'mira', 'stockList', {});
await content('avant fin de guerre');
g = await gstep('warEnd', 'ari', 'warEnd', {});
await step('stockList après fin de guerre (objectifs gardés)', 'mira', 'stockList', {}, { dt: 1000 });
await step('todoList après fin de guerre', 'mira', 'todoList', { all: true });
await step('orderList après fin de guerre', 'ari', 'orderList', { all: true });
await step('stockHistory après fin de guerre', 'mira', 'stockHistory', {});
g = await gstep('warStart 144', 'ari', 'warStart', { n: 144, faction: 'W' });
await step('stockSave guerre 144', 'mira', 'stockSave', { piles: [pile({ ...dl1, items: { 'Cloth:c': 5 } })] }, { dt: 1000 });
g = await gstep('setRole Mira bloquée', 'ari', 'setRole', { id: '' }); // id illisible : not_found partout
// bloquer Mira par son identifiant opaque (vue admin des comptes)
const users = A.call({ action: 'users', session: USERS.ari[0] }, 1).data, mira = users.find(x => x.pseudo === 'Mira');
g = await gstep('setRole Mira bloquée (id)', 'ari', 'setRole', { id: mira.id, role: 'blocked' });
await step('stockList Mira bloquée (session fermée par Google)', 'mira', 'stockList', {}, { dt: 1000, expect: 'auth' });
g = await gstep('setRole Mira membre', 'ari', 'setRole', { id: mira.id, role: 'member' });
await step('stockList Mira débloquée (session fermée)', 'mira', 'stockList', {}, { dt: 1000, expect: 'auth' });

// Google muet : session déjà vérifiée gardée (24 h), nouvelle session refusée (network)
net.googleDown = true;
const wv = await W({ action: 'stockList', session: USERS.vosk[0] }, 1);
const wk = await W({ action: 'stockList', session: USERS.rec[0] }, 1);
net.googleDown = false;
const okGrace = wv.ok === true && wk.ok === false && wk.error === 'network';
if (!okGrace) { BAD++; console.log('✗ Google muet', wv.ok, wv.error, wk); }

/* ---------------- Contenu : Sheet des stockpiles (A) et base D1 (W), table par table ---------------- */
async function content(label) {
  const ss = A.S.books.get(A.S.props.get('STOCK_SHEET_ID'));
  const rowsOf = n => { const sh = ss.getSheetByName(n); return sh ? sh.rows.slice(1).filter(r => r.some(v => v !== '')) : []; };
  const ms = v => (v instanceof Date ? v.getTime() : v === '' || v === undefined || v === null ? 0 : Number(new Date(v)) || 0);
  const js = (v, d) => { try { return JSON.parse(v || d); } catch (e) { return JSON.parse(d); } };
  const cmp = (name, x, y) => { const d = diff(x, y); if (d.length) { BAD++; console.log(`✗ contenu ${label} ${name}\n   ` + d.slice(0, 8).join('\n   ')); } else console.log(`✓ contenu ${label} ${name} : ${x.length} lignes identiques`); };
  cmp('Stockpiles', rowsOf('Stockpiles').map(r => [r[0], r[1], r[2], r[3], r[4], r[5], String(r[6]), r[7], r[8], r[9], ms(r[10]), ms(r[11]), r[12], ms(r[13]), r[14], r[15], js(r[16], '{}'), r[17], r[18], r[19], r[20], ms(r[21]), r[22], r[23]]),
    (await query('SELECT * FROM piles ORDER BY rowid')).map(p => [p.id, p.pkey, p.hex, p.town, p.btype, p.name, p.code, p.note, p.x, p.y, p.at, p.saved_at, p.saved_by, p.created_at, p.created_by, p.tab, js(p.items, '{}'), p.saves, p.role, p.place, p.creator, p.refresh_at, p.refresh_by, p.refresh_prev]));
  cmp('Journal', rowsOf('Journal').map(r => [ms(r[0]), ms(r[1]), r[2], r[3], r[4], r[5], r[6], r[7], r[8], js(r[9], '{}'), r[10]]),
    (await query('SELECT * FROM journal ORDER BY id')).map(j => [j.at, j.at_game, j.pile_id, j.pile, j.email, j.pseudo, j.act, j.n, j.crates, js(j.changes, '{}'), j.war]));
  cmp('Objectifs', rowsOf('Objectifs').map(r => [r[0], r[1], ms(r[2]), r[3], r[4]]), (await query('SELECT * FROM goals ORDER BY rowid')).map(x => [x.ikey, x.n, x.at, x.upd_by, x.scope]));
  cmp('Hexagones', rowsOf('Hexagones').map(r => [r[0], r[1], ms(r[2]), r[3]]), (await query('SELECT * FROM hexes ORDER BY rowid')).map(x => [x.hex, x.role, x.at, x.upd_by]));
  cmp('Todolists', rowsOf('Todolists').map(r => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], js(r[8], '[]'), ms(r[9]), r[10], ms(r[11]), r[12], ms(r[13]), ms(r[14]), r[15]]),
    (await query('SELECT * FROM todos ORDER BY rowid')).map(x => [x.id, x.ttype, x.title, x.note, x.state, x.src, x.dst, x.place, js(x.lines, '[]'), x.created_at, x.created_by, x.updated_at, x.updated_by, x.sent_at, x.done_at, x.war]));
  cmp('Validations', rowsOf('Validations').map(r => [r[0], r[1], r[2], r[3], ms(r[4]), r[5], r[6]]), (await query('SELECT * FROM vals ORDER BY rowid')).map(x => [x.id, x.list, x.line, x.q, x.at, x.email, x.pseudo]));
  cmp('Commandes', rowsOf('Commandes').map(r => [r[0], r[1], js(r[2], '[]'), ms(r[3]), r[4], r[5], r[6], ms(r[7]), r[8], r[9], ms(r[10]), r[11], ms(r[12]), r[13], ms(r[14]), r[15], ms(r[16]), r[17], ms(r[18]), r[19], r[20], r[21]]),
    (await query('SELECT * FROM orders ORDER BY rowid')).map(x => [x.id, x.state, js(x.lines, '[]'), x.due, x.place, x.place_id, x.note, x.created_at, x.created_by, x.pseudo, x.updated_at, x.updated_by, x.acc_at, x.acc_by, x.prod_at, x.prod_by, x.del_at, x.del_by, x.can_at, x.can_by, x.reason, x.war]));
}
await content('fin');
const arch = await query('SELECT war, tbl, COUNT(*) AS n FROM archive GROUP BY war, tbl ORDER BY tbl');
console.log('Archive guerre 143 :', arch.map(x => `${x.tbl} ${x.n}`).join(', '));

const errs = results.filter(x => !x.a.ok).map(x => x.a.error);
console.log(`\n${N} requêtes comparées (A = ancien Code.gs, B = nouveau, W = Worker), ${BAD} écart(s) ; ${errs.length} réponses d'erreur attendues (${[...new Set(errs)].join(', ')}) ; ${net.googleCalls} vérifications de session par Google (logiWho)`);
await stop();
process.exit(BAD ? 1 : 0);
