// Banc du Scanner tech : arbre de la guerre (ce que débloque chaque tier, 17 décembre 2026).
// A = ancien Code.gs (commit 34c27a6), B = nouveau Code.gs, même scénario, même horloge, même hasard.
//  1) actions communes (relevés, carte, guerre) : réponses identiques, sauf techList qui a en plus « tiers » dans B ;
//  2) nouvelle action techTier (B) : droits, contrôles, tier déjà renseigné, tech déjà placée, déplacement et vidage par un admin,
//     doublon ajouté à la main, cache (clé TT), fin de guerre (« Guerre N - TechTiers »), nouvelle guerre.
// Lancer : node worker/test/tech.mjs   (Node 22, sans réseau)
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { clock, FakeDate } from './gas.mjs';
import { USERS, ROOT, makeGoogle, freshen, diff, sansGm, codeNew } from './common.mjs';

const OLD = process.env.OLD_GS ? fs.readFileSync(process.env.OLD_GS, 'utf8')
  : execSync('git show 34c27a6:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
const A = makeGoogle(OLD, 'A', false), B = makeGoogle(codeNew(), 'B', false);
let SEED = 500, N = 0, BAD = 0, OK = 0, lastFresh = clock.get();
const sid = u => (USERS[u] ? USERS[u][0] : u);
const tick = (dt = 60000) => { clock.add(dt); if (clock.get() - lastFresh > 36e5) { [A, B].forEach(freshen); lastFresh = clock.get(); } };
const fail = m => { BAD++; console.log('✗ ' + m); };
const pass = () => { OK++; };

// action commune : A et B, réponses comparées (« tiers » et « pk » de techList retirés de B, vérifiés à part)
function step(name, user, action, payload = {}, { expect, dt } = {}) {
  tick(dt);
  const req = { action, session: sid(user), ...payload }, seed = ++SEED;
  const a = A.call(req, seed), b = B.call(req, seed);
  N++;
  let bb = b;
  if (action === 'techList' && b.ok) {
    if (!Array.isArray(b.data.tiers)) fail(name + ' : B sans tiers');
    bb = { ...b, data: { ...b.data } }; delete bb.data.tiers; delete bb.data.pk;   // pk : P.KIT (18/12/2026, banc proto.mjs)
  }
  if (action === 'me' && b.ok) {   // id : identifiant stable du compte (19/12/2026, banc securite.mjs), absent de l'ancien script
    if (!/^[0-9a-f]{20}$/.test(b.data.id)) fail(name + ' : B sans id');
    bb = { ...b, data: { ...b.data } }; delete bb.data.id;
  }
  const d = diff(a, sansGm(bb));   // droits par jeu : absents de l'ancien script (banc acces.mjs)
  if (d.length) fail(`${name} (A/B)\n   ` + d.slice(0, 8).join('\n   ')); else pass();
  if (expect !== undefined) { const got = a.ok ? true : a.error; if (got !== expect) fail(`${name} : attendu ${expect}, obtenu ${got}`); }
  return b;
}
// nouvelle action : B seulement
function only(name, user, action, payload = {}, { expect = true, dt } = {}) {
  tick(dt);
  const b = B.call({ action, session: sid(user), ...payload }, ++SEED);
  const got = b.ok ? true : b.error;
  if (got !== expect) fail(`${name} : attendu ${expect}, obtenu ${got}`); else pass();
  return b;
}
const eq = (name, x, y) => { const d = diff(x, y); if (d.length) fail(`${name}\n   ` + d.slice(0, 8).join('\n   ')); else pass(); };
const tiersOf = r => (r.data.tiers || []).map(x => [x.tree, x.tier, x.techs.join('+'), x.who, x.mine]);
const sheetRows = (G, n) => { const sh = G.main.getSheetByName(n); return sh ? sh.rows.slice(1).filter(r => r.some(v => v !== '' && v != null)) : null; };

/* ---------------- 1) actions communes ---------------- */
step('techList vide', 'vosk', 'techList', {}, { expect: true });
step('techSave armes T1', 'vosk', 'techSave', { tree: 'armes', tier: 1, pct: 30.5, done: 21, total: 68 }, { expect: true });
step('techSave véhicules T1', 'mira', 'techSave', { tree: 'vehicules', tier: 1, pct: 12, done: 8, total: 68 }, { expect: true });
step('techSave armes T2', 'ari', 'techSave', { tree: 'armes', tier: 2, pct: 5.25, done: 3.5, total: 68 }, { expect: true, dt: 5 * 36e5 });
step('techSave arbre inconnu', 'vosk', 'techSave', { tree: 'x', tier: 1, pct: 1, done: 1, total: 68 }, { expect: 'invalid_text' });
step('techSave tier 31', 'vosk', 'techSave', { tree: 'armes', tier: 31, pct: 1, done: 1, total: 68 }, { expect: 'invalid_number' });
let r = step('techList 3 relevés', 'mira', 'techList', {}, { expect: true });
if (r.data.rows.length !== 3) fail('3 relevés attendus');
const rid = r.data.rows.find(x => x.tree === 'vehicules').id;
step('techDelete relevé d\'un autre (membre)', 'vosk', 'techDelete', { id: rid }, { expect: 'forbidden' });
step('techDelete le sien', 'mira', 'techDelete', { id: rid }, { expect: true });
step('techList après suppression', 'kae', 'techList', {}, { expect: true });
step('techList en attente', 'rec', 'techList', {}, { expect: 'forbidden' });
step('boot', 'vosk', 'boot', {}, { expect: true });
step('list', 'mira', 'list', {}, { expect: true });
step('me', 'ari', 'me', {}, { expect: true });
step('history', 'vosk', 'history', {}, { expect: true });
step('action inconnue tech', 'vosk', 'techFoo', {}, { expect: 'unknown_action' });
// sec : repère des corrections de sécurité (19/12/2026, banc securite.mjs), absent de l'ancien script
{ const g = B.get(1); if (g.sec !== 1) fail('doGet de B sans sec'); eq('doGet identique (hors repères de version)', A.get(1).data, g.data); }
eq('onglet Tech identique', sheetRows(A, 'Tech'), sheetRows(B, 'Tech'));

/* ---------------- 2) techTier (nouveau script) ---------------- */
r = only('membre renseigne armes T2 (vide)', 'vosk', 'techTier', { tree: 'armes', tier: 2, techs: ['UnlockATRPG', 'UnlockMortar', 'UnlockATRPG'] });
eq('réponse : tiers de la guerre (doublon retiré, mine)', tiersOf(r), [['armes', 2, 'UnlockATRPG+UnlockMortar', 'Vosk', true]]);
only('autre membre sur le même tier', 'mira', 'techTier', { tree: 'armes', tier: 2, techs: ['UnlockRPG'] }, { expect: 'tier_taken' });
r = only('membre : tech déjà placée retirée', 'mira', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG', 'UnlockSMG'] });
eq('T3 sans la tech du T2', tiersOf(r).find(x => x[1] === 3), ['armes', 3, 'UnlockSMG', 'Mira', true]);
only('membre : seulement des techs placées', 'mira', 'techTier', { tree: 'armes', tier: 4, techs: ['UnlockMortar'] }, { expect: 'tech_taken' });
only('membre : liste vide', 'vosk', 'techTier', { tree: 'armes', tier: 4, techs: [] }, { expect: 'invalid_text' });
only('arbre inconnu', 'vosk', 'techTier', { tree: 'avions', tier: 4, techs: ['UnlockSMG'] }, { expect: 'invalid_text' });
only('tier 0', 'vosk', 'techTier', { tree: 'armes', tier: 0, techs: ['UnlockSMG'] }, { expect: 'invalid_number' });
only('tier 31', 'vosk', 'techTier', { tree: 'armes', tier: 31, techs: ['UnlockSMG'] }, { expect: 'invalid_number' });
only('techs pas en liste', 'vosk', 'techTier', { tree: 'armes', tier: 4, techs: 'UnlockSMG' }, { expect: 'invalid_text' });
only('identifiant invalide', 'vosk', 'techTier', { tree: 'armes', tier: 4, techs: ['=HYPERLINK("x")'] }, { expect: 'invalid_text' });
only('41 techs', 'ari', 'techTier', { tree: 'armes', tier: 4, techs: Array.from({ length: 41 }, (_, i) => 'UnlockT' + i) }, { expect: 'invalid_text' });
only('en attente', 'rec', 'techTier', { tree: 'armes', tier: 5, techs: ['UnlockSMG'] }, { expect: 'forbidden' });
only('bloqué', 'ban', 'techTier', { tree: 'armes', tier: 5, techs: ['UnlockSMG'] }, { expect: 'blocked' });
only('sans session', 'personne', 'techTier', { tree: 'armes', tier: 5, techs: ['UnlockSMG'] }, { expect: 'auth' });
// cache : techList relu depuis le cache, puis vidé par une écriture
r = only('techList (tiers)', 'kae', 'techList');
eq('tiers vus par un admin', tiersOf(r), [['armes', 2, 'UnlockATRPG+UnlockMortar', 'Vosk', false], ['armes', 3, 'UnlockSMG', 'Mira', false]]);
if (!B.S.cache.has('TT')) fail('tiers pas en cache (TT)'); else pass();
r = only('admin modifie T2 et prend la tech du T3', 'ari', 'techTier', { tree: 'armes', tier: 2, techs: ['UnlockATRPG', 'UnlockSMG'] });
eq('T3 vidé (tech déplacée), T2 à Ari', tiersOf(r), [['armes', 2, 'UnlockATRPG+UnlockSMG', 'Ari', true]]);
if (B.S.cache.has('TT')) fail('cache TT pas vidé après écriture'); else pass();
r = only('techList après modification', 'vosk', 'techList');
eq('techList relu dans le Sheet', tiersOf(r), [['armes', 2, 'UnlockATRPG+UnlockSMG', 'Ari', false]]);
r = only('admin renseigne véhicules T1', 'kae', 'techTier', { tree: 'vehicules', tier: 1, techs: ['UnlockHalfTrack', 'UnlockArmoredCar'] });
r = only('admin modifie un tier existant (garde l\'ordre choisi)', 'kae', 'techTier', { tree: 'vehicules', tier: 1, techs: ['UnlockArmoredCar', 'UnlockHalfTrack', 'UnlockMotorcycle'] });
eq('véhicules T1 modifié', tiersOf(r).find(x => x[0] === 'vehicules'), ['vehicules', 1, 'UnlockArmoredCar+UnlockHalfTrack+UnlockMotorcycle', 'Kaelen', true]);
only('membre ne modifie pas un tier renseigné', 'vosk', 'techTier', { tree: 'vehicules', tier: 1, techs: ['UnlockMotorcycle'] }, { expect: 'tier_taken' });
r = only('admin vide armes T2', 'ari', 'techTier', { tree: 'armes', tier: 2, techs: [] });
eq('armes T2 vidé', tiersOf(r).filter(x => x[0] === 'armes'), []);
only('admin vide un tier déjà vide', 'ari', 'techTier', { tree: 'armes', tier: 9, techs: [] });
eq('onglet TechTiers : une ligne', sheetRows(B, 'TechTiers').map(x => [x[0], x[1], x[2], x[3], x[4], x[5]]),
  [[143, 'vehicules', 1, 'UnlockArmoredCar,UnlockHalfTrack,UnlockMotorcycle', USERS.kae[1], 'Kaelen']]);
// ligne en double ajoutée à la main dans le Sheet : la première garde le tier, l'autre part
const sh = B.main.getSheetByName('TechTiers');
sh.rows.push([143, 'armes', 5, 'UnlockMG', USERS.mira[1], 'Mira', new FakeDate(clock.get())], [143, 'armes', 5, 'UnlockRPG,bidon', USERS.vosk[1], 'Vosk', new FakeDate(clock.get())],
  [142, 'armes', 1, 'UnlockSMG', USERS.vosk[1], 'Vosk', new FakeDate(clock.get() - 9 * 864e5)]);
B.S.cache.clear();
r = only('techList avec doublon et ancienne guerre', 'mira', 'techList');
eq('doublon visible, guerre 142 cachée, identifiant invalide ignoré', tiersOf(r).filter(x => x[1] === 5), [['armes', 5, 'UnlockMG', 'Mira', true], ['armes', 5, 'UnlockRPG', 'Vosk', false]]);
r = only('admin réécrit le tier en double', 'ari', 'techTier', { tree: 'armes', tier: 5, techs: ['UnlockMG', 'UnlockRPG'] });
eq('une seule ligne pour armes T5', tiersOf(r).filter(x => x[1] === 5), [['armes', 5, 'UnlockMG+UnlockRPG', 'Ari', true]]);
eq('onglet TechTiers après nettoyage', sheetRows(B, 'TechTiers').map(x => [x[0], x[1], x[2], x[3]]),
  [[143, 'vehicules', 1, 'UnlockArmoredCar,UnlockHalfTrack,UnlockMotorcycle'], [143, 'armes', 5, 'UnlockMG,UnlockRPG'], [142, 'armes', 1, 'UnlockSMG']]);
// une tech placée par un admin quitte aussi l'autre arbre
r = only('admin place une tech de l\'autre arbre', 'ari', 'techTier', { tree: 'armes', tier: 6, techs: ['UnlockMotorcycle'] });
eq('retirée de véhicules T1', tiersOf(r).find(x => x[0] === 'vehicules')[2], 'UnlockArmoredCar+UnlockHalfTrack');
// fin de guerre : relevés et tiers archivés puis vidés (comparé à A pour la réponse)
step('fin de guerre', 'ari', 'warEnd', {}, { expect: true });
const arch = sheetRows(B, 'Guerre 143 - TechTiers');
if (!arch || arch.length !== 4) fail('archive Guerre 143 - TechTiers : ' + (arch ? arch.length : 'absente')); else pass();
eq('TechTiers vidé', sheetRows(B, 'TechTiers'), []);
eq('archive Tech identique', sheetRows(A, 'Guerre 143 - Tech'), sheetRows(B, 'Guerre 143 - Tech'));
step('nouvelle guerre', 'ari', 'warStart', { n: 144, faction: 'C' }, { expect: true });
r = step('techList guerre 144', 'vosk', 'techList', {}, { expect: true });
eq('guerre 144 : aucun tier', r.data.tiers, []);
r = only('membre renseigne armes T1 de la guerre 144', 'vosk', 'techTier', { tree: 'armes', tier: 1, techs: ['UnlockSMG'] });
eq('guerre 144', tiersOf(r), [['armes', 1, 'UnlockSMG', 'Vosk', true]]);
eq('ligne de la guerre 144', sheetRows(B, 'TechTiers').map(x => [x[0], x[1], x[2], x[3]]), [[144, 'armes', 1, 'UnlockSMG']]);
// viderCache vide aussi TT
only('techList (remet TT en cache)', 'mira', 'techList');
B.run('viderCache');
if (B.S.cache.has('TT')) fail('viderCache ne vide pas TT'); else pass();

console.log(`\n${N} requêtes communes A/B, ${OK} vérifications OK, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
