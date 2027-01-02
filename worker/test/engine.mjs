// Banc de test : carte Engine Room (worker/src/engine.js, calculs de js/engcalc.js). Comptes et session vérifiés par le vrai
// Code.gs (simulé), comme les autres bancs. Vérifie droits, saisies, Plein, conso calculée et corrigée, carburant changé,
// fusion (déplacement groupé tout ou rien), dépôts (admins), version de la liste (same), journal, saisies simultanées, fin de guerre.
// Lancer : node worker/test/engine.mjs   (TARGET=workerd : dans le moteur de Cloudflare)
import fs from 'node:fs';
import path from 'node:path';
import { clock } from './gas.mjs';
import { makeTarget, SCRIPT_URL } from './target.mjs';
import { USERS, WAR, warApi, makeGoogle, codeNew, ROOT, KEY, freshen } from './common.mjs';
import * as EC from '../../js/engcalc.js';

const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/engine.json'), 'utf8'));
const G = makeGoogle(codeNew(), 'G');
const T = await makeTarget(async (url, body) => {
  if (url === SCRIPT_URL) return JSON.stringify(G.call(JSON.parse(body), 999));
  if (url.startsWith(WAR)) { const r = warApi(url); return r ? JSON.stringify(r) : null; }
  return null;
});
console.log('Worker testé dans ' + T.label);
let BAD = 0, N = 0;
const ok = (cond, msg) => { N++; console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; };
const call = (u, action, p = {}) => T.W({ action, session: USERS[u][0], ...p }, 0);
const H = 36e5;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
// le temps passe : profils Discord gardés « frais » (le banc ne joint pas Discord)
const later = ms => { clock.add(ms); freshen(G); };

// 0. calculs (js/engcalc.js) avec les valeurs du jeu
ok(EC.prodMax(D) === 25 && EC.perRp(D, 'diesel') === 0.5 && EC.perRp(D, 'coal') === 1 && EC.capOf(D, 'petrol') === 100 && EC.capOf(D, 'coal') === 200,
  'jeu : 25 RP/h au plus, 0,5 L ou 1 charbon par RP, réservoir 100 L, charbon 200');
let c0 = EC.calc(D, { obs: 1, gar: 4 });
ok(near(c0.rp, 0.6 + 4 * 0.06 * EC.NIGHT), `1 bunker d'observation + 4 garnisons : ${c0.rp.toFixed(3)} RP/h`);
ok(near(EC.calc(D, { s: { storm: [10, 0] } }).rp, 10 * 50 / 24), 'Storm Cannon : 10 tirs par jour = 500 RP par jour');
ok(EC.calc(D, { fire: 3 }).rp === 0, 'salle anti-incendie : pas comptée (seulement pendant un incendie)');
const e0 = { fuel: 'diesel', level: 100, load: { obs: 1, gar: 4 }, manual: null, updatedAt: clock.get() };
ok(near(EC.hoursLeft(D, e0, clock.get()), 100 / (c0.rp * 0.5)), `100 L pour 1 observation + 4 garnisons : ${(EC.hoursLeft(D, e0, clock.get()) / 24).toFixed(1)} jours`);
ok(EC.statusOf(D, e0, clock.get()) === 'gold' && EC.statusOf(D, { ...e0, level: 3.6 }, clock.get()) === 'orange' && EC.statusOf(D, { ...e0, level: 1 }, clock.get()) === 'red',
  'états : or au-delà de 5 jours, orange sous 12 h, rouge sous 8 h');
ok(EC.fuelRate(D, { fuel: 'coal', load: { s: { ic: [100, 0] } } }) === 25 && EC.over(D, { fuel: 'coal', load: { s: { ic: [100, 0] } } }),
  'conso au-delà de 25 RP/h : plafonnée à ce que produit l\'Engine Room, signalée');
ok(EC.hoursLeft(D, { fuel: 'grid', updatedAt: 1 }, clock.get()) === Infinity && EC.hoursLeft(D, { fuel: 'grid', updatedAt: 0 }, clock.get()) === 0, 'ligne électrique : illimitée une fois posée');
ok(JSON.stringify(EC.cleanLoad({ obs: '2', gar: -1, radar: 1000, s: { storm: [3, 90], ic: [0, 0], x: [1, 1] }, z: 4 })) === '{"obs":2,"radar":99,"s":{"storm":[3,90]}}', 'contenu nettoyé (nombres, plafonds, clés inconnues)');

// 1. liste vide, version
let r = await call('vosk', 'erList');
// v n'est plus '0' : la première arrivée de la guerre et des comptes (applyGoogle) change déjà les versions des listes (rev 23)
ok(r.ok && Array.isArray(r.data.eng) && r.data.eng.length === 0 && r.data.v !== '', 'liste vide au départ');
r = await call('rec', 'erList');
ok(!r.ok && r.error === 'forbidden', 'compte pas encore validé : refusé');

// 2. création avec Plein
r = await call('vosk', 'erCreate', { name: 'ER pattern nord', note: 'côté gauche', region: 'Deadlands', x: 1000, y: 2000, fuel: 'diesel', load: { obs: 1, gar: 4 }, full: true });
ok(r.ok && r.data.level === 100 && r.data.updatedAt === clock.get() && r.data.mine && r.data.createdBy === 'Vosk', 'création avec « Plein » : 100 L, à mon nom');
const A = r.data.id;
r = await call('vosk', 'erList');
const v1 = r.data.v;
ok(r.data.eng.length === 1 && v1 !== '0' && r.data.recent.length === 2 && r.data.recent[0][4] === 'full' && r.data.recent[1][4] === 'create', 'liste : 1 Engine Room, journal création + plein');
r = await call('mira', 'erList', { v: v1 });
ok(r.ok && r.data.same && !r.data.eng, 'même version : « same », rien d\'autre');
r = await call('mira', 'erList');
ok(r.data.eng[0].mine === false, 'Engine Room d\'un autre : mine faux');

// 3. saisie du niveau après 48 h, puis Plein
later(48 * H);
const rate = c0.rp * 0.5;
r = await call('mira', 'erLevel', { id: A, level: 60 });
ok(r.ok && r.data.level === 60 && r.data.updatedBy === 'Mira', 'niveau saisi par un autre membre' + (r.ok ? '' : ' : ' + r.error));
let log = await T.query(`SELECT * FROM englog WHERE eid = '${A}' ORDER BY id`);
const L1 = log[log.length - 1];
ok(L1.act === 'level' && near(L1.before, Math.round((100 - rate * 48) * 100) / 100, 0.011) && L1.added === 0, `journal : avant ≈ ${L1.before} L (estimé), rien d'ajouté`);
later(10 * H);
r = await call('mira', 'erLevel', { id: A, full: true });
log = await T.query(`SELECT * FROM englog WHERE eid = '${A}' ORDER BY id`);
const L2 = log[log.length - 1];
ok(r.data.level === 100 && L2.act === 'full' && near(L2.added, 100 - (60 - rate * 10), 0.02), `Plein : ajouté ≈ ${L2.added} L`);
r = await call('mira', 'erLevel', { id: A, level: 150 });
ok(!r.ok && r.error === 'invalid_number', 'niveau au-dessus du réservoir : refusé');
r = await call('mira', 'erLevel', { id: A });
ok(!r.ok && r.error === 'no_change', 'saisie vide : refusée');

// 4. conso (tout membre), carburant (avec le niveau, tout membre), nom et note (celui qui l'a posée ou un admin)
r = await call('mira', 'erEdit', { id: A, name: 'X', note: '' });
ok(!r.ok && r.error === 'forbidden', 'renommer l\'Engine Room d\'un autre : refusé');
later(5 * H);
r = await call('mira', 'erConso', { id: A, load: { obs: 2, gar: 6, s: { storm: [4, 180] } } });
const est = 100 - rate * 5;
ok(r.ok && near(r.data.level, Math.round(est * 100) / 100, 0.011) && r.data.updatedAt === clock.get(), `conso changée par un autre membre : niveau recalé sur l'estimation (${r.data.level} L)`);
log = await T.query(`SELECT act, rate FROM englog WHERE eid = '${A}' ORDER BY id DESC LIMIT 1`);
ok(log[0].act === 'conso' && near(log[0].rate, EC.calc(D, { obs: 2, gar: 6, s: { storm: [4, 180] } }).rp, 0.001), `journal « conso », ${log[0].rate} RP/h`);
r = await call('mira', 'erConso', { id: A, manual: 3.5 });
ok(r.ok && r.data.manual === 3.5 && JSON.stringify(r.data.load) === '{"obs":2,"gar":6,"s":{"storm":[4,180]}}', 'conso corrigée à la main, contenu gardé');
r = await call('mira', 'erConso', { id: A, manual: '' });
ok(r.ok && r.data.manual === null, 'retour à la conso calculée');
r = await call('mira', 'erConso', { id: A });
ok(!r.ok && r.error === 'no_change', 'conso sans rien : refusée');
r = await call('mira', 'erLevel', { id: A, fuel: 'coal', full: true });
log = await T.query(`SELECT act, added, before FROM englog WHERE eid = '${A}' ORDER BY id DESC LIMIT 2`);
ok(r.ok && r.data.fuel === 'coal' && r.data.level === 200 && log[0].act === 'full' && log[0].added === 200 && log[0].before === -1 && log[1].act === 'conso',
  'charbon mis à la place du diesel avec Plein : 200, compté en entier comme apport');
r = await call('mira', 'erLevel', { id: A, fuel: 'petrol' });
ok(!r.ok && r.error === 'no_change', 'autre carburant sans niveau : refusé');
r = await call('mira', 'erLevel', { id: A, fuel: 'petrol', level: 0 });
ok(r.ok && r.data.fuel === 'petrol' && r.data.level === 0, 'essence, réservoir vide');
r = await call('mira', 'erLevel', { id: A, fuel: 'kerosene', level: 10 });
ok(!r.ok && r.error === 'invalid_type', 'carburant inconnu : refusé');
r = await call('vosk', 'erEdit', { id: A, name: '', note: '' });
ok(!r.ok && r.error === 'invalid_text', 'nom vide : refusé');
r = await call('vosk', 'erEdit', { id: A, name: 'ER pattern nord', note: 'à gauche' });
ok(r.ok && r.data.note === 'à gauche' && r.data.fuel === 'petrol', 'nom et note modifiés par celui qui l\'a posée');

// 5. ligne électrique
r = await call('mira', 'erCreate', { name: 'ER réseau', region: 'Deadlands', x: 1500, y: 2500, fuel: 'grid', load: { radar: 1 } });
const B = r.data.id;
ok(r.ok && r.data.updatedAt === clock.get() && EC.hoursLeft(D, r.data, clock.get()) === Infinity, 'ligne électrique : illimitée dès la pose');
const nB = (await T.query(`SELECT COUNT(*) AS n FROM englog WHERE eid = '${B}'`))[0].n;
r = await call('mira', 'erLevel', { id: B, full: true });
const nB2 = (await T.query(`SELECT COUNT(*) AS n FROM englog WHERE eid = '${B}'`))[0].n;
ok(r.ok && nB === 1 && nB2 === 1, 'ligne électrique : « Plein » ne compte pas comme du carburant apporté');

// 6. fusion : déplacement groupé tout ou rien
r = await call('vosk', 'erMove', { ids: [A, B], x: 1000, y: 2000, region: 'Deadlands' });
ok(!r.ok && r.error === 'forbidden', 'déplacer une Engine Room d\'un autre dans un groupe : refusé, rien ne bouge');
const posB = (await T.query(`SELECT x, y FROM engines WHERE id = '${B}'`))[0];
ok(posB.x === 1500 && posB.y === 2500, 'rien n\'a bougé');
r = await call('ari', 'erMove', { ids: [A, B], x: 1000, y: 2000, region: 'Deadlands' });
ok(r.ok && r.data.length === 2 && r.data.every(e => e.x === 1000 && e.y === 2000), 'admin : fusion (même position) en un appel');
const mv = await T.query("SELECT eid FROM englog WHERE act = 'move'");
ok(mv.length === 2, '2 lignes « move » au journal');
const vers = await T.query(`SELECT id, ver FROM engines WHERE id IN ('${A}', '${B}')`);
r = await Promise.all([call('ari', 'erMove', { ids: [A, B], x: 10, y: 20, region: 'Deadlands' }), call('kae', 'erMove', { ids: [A, B], x: 30, y: 40, region: 'Deadlands' })]);
const p2 = await T.query(`SELECT x, y, ver FROM engines WHERE id IN ('${A}', '${B}')`);
ok(r.every(x => x.ok) && p2[0].x === p2[1].x && p2[0].y === p2[1].y && p2.every((x, i) => x.ver === vers[i].ver + 2), 'deux déplacements groupés simultanés : le groupe reste ensemble');

// 7. saisies simultanées
const before = (await T.query(`SELECT ver FROM engines WHERE id = '${B}'`))[0].ver;
r = await call('vosk', 'erLevel', { id: A, fuel: 'diesel', level: 50 });
const v0 = (await T.query(`SELECT ver FROM engines WHERE id = '${A}'`))[0].ver;
const n0 = (await T.query(`SELECT COUNT(*) AS n FROM englog WHERE eid = '${A}'`))[0].n;
r = await Promise.all(['vosk', 'mira', 'kae', 'ari', 'mira'].map((u, i) => call(u, 'erLevel', { id: A, level: 40 + i })));
const vA = (await T.query(`SELECT ver, level FROM engines WHERE id = '${A}'`))[0];
const nA = (await T.query(`SELECT COUNT(*) AS n FROM englog WHERE eid = '${A}'`))[0].n;
ok(r.every(x => x.ok) && vA.ver === v0 + 5 && nA === n0 + 5, `5 saisies simultanées : toutes écrites, 5 lignes au journal (version ${v0} -> ${vA.ver})`);
ok(before >= 0, 'versions lues');

// 8. dépôts de carburant (admins)
r = await call('vosk', 'erPtCreate', { name: 'Dépôt', region: 'Deadlands', x: 1, y: 1 });
ok(!r.ok && r.error === 'forbidden', 'dépôt : réservé aux admins');
r = await call('ari', 'erPtCreate', { name: 'Dépôt diesel', note: 'caisses de 100', region: 'Deadlands', x: 900, y: 1900 });
const P = r.data.id;
ok(r.ok && r.data.name === 'Dépôt diesel', 'dépôt créé par un admin');
r = await call('kae', 'erPtEdit', { id: P, name: 'Dépôt diesel ouest', x: 800, y: 1800, region: 'Deadlands' });
ok(r.ok && r.data.x === 800 && r.data.name === 'Dépôt diesel ouest', 'dépôt modifié et déplacé');
r = await call('vosk', 'erList');
ok(r.data.pts.length === 1 && r.data.eng.length === 2, 'liste : 2 Engine Rooms, 1 dépôt');
r = await call('ari', 'erPtDelete', { id: P });
ok(r.ok && (await T.query('SELECT COUNT(*) AS n FROM engpts'))[0].n === 0, 'dépôt supprimé');

// 9. suppression, historique
r = await call('vosk', 'erDelete', { id: B });
ok(!r.ok && r.error === 'forbidden', 'supprimer l\'Engine Room d\'un autre : refusé');
r = await call('mira', 'erDelete', { id: B });
ok(r.ok && (await T.query(`SELECT COUNT(*) AS n FROM engines WHERE id = '${B}'`))[0].n === 0, 'son Engine Room : supprimée');
r = await call('mira', 'erHistory');
ok(r.ok && r.data.rows.length === (await T.query('SELECT COUNT(*) AS n FROM englog'))[0].n && r.data.rows.every(x => x[9] === 143 && x.length === 11), 'historique de la guerre 143 : toutes les lignes, 11 champs');
ok(!JSON.stringify(r.data).includes('d:100'), 'aucune clé de compte dans les réponses');

// 10. fin de guerre : Engine Rooms, journal et dépôts gardés dans archive puis vidés
await call('ari', 'erPtCreate', { name: 'Dépôt', region: 'Deadlands', x: 5, y: 5 });
const nE = (await T.query('SELECT COUNT(*) AS n FROM engines'))[0].n, nL = (await T.query('SELECT COUNT(*) AS n FROM englog'))[0].n;
await T.raw('/google', 'POST', JSON.stringify({ key: KEY, war: { n: 143, active: false, start: 1, faction: 'W' } }));
const left = (await T.query('SELECT (SELECT COUNT(*) FROM engines) + (SELECT COUNT(*) FROM englog) + (SELECT COUNT(*) FROM engpts) AS n'))[0].n;
const arch = await T.query("SELECT tbl, COUNT(*) AS n FROM archive WHERE war = 143 AND tbl IN ('engines', 'englog', 'engpts') GROUP BY tbl ORDER BY tbl");
ok(left === 0 && JSON.stringify(arch.map(a => [a.tbl, a.n])) === JSON.stringify([['engines', nE], ['englog', nL], ['engpts', 1]]), `fin de guerre : ${nE} Engine Rooms, ${nL} lignes de journal, 1 dépôt archivés puis vidés`);

console.log(`\n${N - BAD}/${N} vérifications réussies`);
await T.stop();
process.exit(BAD ? 1 : 0);
