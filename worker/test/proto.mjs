// Banc du P.KIT (18 décembre 2026) : proto de chaque tier de l'arbre de la guerre (tech à gauche du trait, craftable avec un kit prototype).
// A = ancien Code.gs (commit c20f687), B = nouveau Code.gs, même scénario, même horloge, même hasard.
//  1) sans proto envoyé : réponses identiques (champs « proto » et « pk » de B retirés), onglets identiques sauf la colonne proto ;
//  2) proto (B) : choix par un admin, contrôles, gardé quand il n'est pas envoyé (ancien site), retiré avec sa tech, membre, cache, fin de guerre.
// Lancer : node worker/test/proto.mjs   (Node 22, sans réseau ; OLD_GS=chemin pour un autre ancien Code.gs)
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { clock, FakeDate } from './gas.mjs';
import { USERS, ROOT, makeGoogle, freshen, diff, sansGm, codeNew } from './common.mjs';

const OLD = process.env.OLD_GS ? fs.readFileSync(process.env.OLD_GS, 'utf8')
  : execSync('git show c20f687:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
const A = makeGoogle(OLD, 'A', false), B = makeGoogle(codeNew(), 'B', false);
let SEED = 900, N = 0, BAD = 0, OK = 0, lastFresh = clock.get();
const sid = u => (USERS[u] ? USERS[u][0] : u);
const tick = (dt = 60000) => { clock.add(dt); if (clock.get() - lastFresh > 36e5) { [A, B].forEach(freshen); lastFresh = clock.get(); } };
const fail = m => { BAD++; console.log('✗ ' + m); };
const pass = () => { OK++; };
// réponse de B sans ce que l'ancien script n'a pas : « pk » et le « proto » de chaque tier (vérifiés à part)
const strip = b => {
  if (!b.ok || !b.data || typeof b.data !== 'object') return b;
  const d = { ...b.data };
  if (d.pk !== true) fail('B sans pk : ' + JSON.stringify(Object.keys(d)));
  delete d.pk;
  if (Array.isArray(d.tiers)) d.tiers = d.tiers.map(x => { if (typeof x.proto !== 'string') fail('tier sans proto'); const y = { ...x }; delete y.proto; return y; });
  return { ...b, data: d };
};
// action commune : A et B, réponses comparées
function step(name, user, action, payload = {}, { expect, dt } = {}) {
  tick(dt);
  const req = { action, session: sid(user), ...payload }, seed = ++SEED;
  const a = A.call(req, seed), b = B.call(req, seed);
  N++;
  let bb = action === 'techList' || action === 'techTier' ? strip(b) : b;
  if (action === 'me' && b.ok) {   // id : identifiant stable du compte (19/12/2026, banc securite.mjs), absent de l'ancien script
    if (!/^[0-9a-f]{20}$/.test(b.data.id)) fail(name + ' : B sans id');
    bb = { ...b, data: { ...b.data } }; delete bb.data.id;
  }
  const d = diff(a, sansGm(bb));   // droits par jeu : absents de l'ancien script (banc acces.mjs)
  if (d.length) fail(`${name} (A/B)\n   ` + d.slice(0, 8).join('\n   ')); else pass();
  if (expect !== undefined) { const got = a.ok ? true : a.error; if (got !== expect) fail(`${name} : attendu ${expect}, obtenu ${got}`); }
  return b;
}
// B seulement
function only(name, user, action, payload = {}, { expect = true, dt } = {}) {
  tick(dt);
  const b = B.call({ action, session: sid(user), ...payload }, ++SEED);
  const got = b.ok ? true : b.error;
  if (got !== expect) fail(`${name} : attendu ${expect}, obtenu ${got}`); else pass();
  return b;
}
const eq = (name, x, y) => { const d = diff(x, y); if (d.length) fail(`${name}\n   ` + d.slice(0, 8).join('\n   ')); else pass(); };
const protos = r => (r.data.tiers || []).map(x => [x.tree, x.tier, x.techs.join('+'), x.proto]);
const sheetRows = (G, n) => { const sh = G.main.getSheetByName(n); return sh ? sh.rows.slice(1).filter(r => r.some(v => v !== '' && v != null)) : null; };
const cols = (rows, k) => rows.map(r => r.slice(0, k));

/* ---------------- 1) sans proto : comme l'ancien script ---------------- */
step('techList vide', 'vosk', 'techList', {}, { expect: true });
step('techSave armes T3', 'vosk', 'techSave', { tree: 'armes', tier: 3, pct: 40, done: 27.5, total: 68 }, { expect: true });
step('membre renseigne armes T3', 'vosk', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG', 'UnlockMortar'] }, { expect: true });
step('autre membre sur le même tier', 'mira', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockRPG'] }, { expect: 'tier_taken' });
step('membre : tech déjà placée retirée', 'mira', 'techTier', { tree: 'armes', tier: 4, techs: ['UnlockATRPG', 'UnlockSMG'] }, { expect: true });
step('membre : seulement des techs placées', 'mira', 'techTier', { tree: 'armes', tier: 5, techs: ['UnlockMortar'] }, { expect: 'tech_taken' });
step('admin modifie armes T3', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG', 'UnlockMortar', 'UnlockSMG'] }, { expect: true });
step('admin renseigne véhicules T2', 'kae', 'techTier', { tree: 'vehicules', tier: 2, techs: ['UnlockHalfTrack', 'UnlockArmoredCar'] }, { expect: true });
step('admin vide armes T4', 'ari', 'techTier', { tree: 'armes', tier: 4, techs: [] }, { expect: true });
step('identifiant invalide', 'vosk', 'techTier', { tree: 'armes', tier: 6, techs: ['=HYPERLINK("x")'] }, { expect: 'invalid_text' });
step('en attente', 'rec', 'techTier', { tree: 'armes', tier: 6, techs: ['UnlockSMG'] }, { expect: 'forbidden' });
step('techList', 'mira', 'techList', {}, { expect: true });
step('techList (cache)', 'kae', 'techList', {}, { expect: true });
step('boot', 'vosk', 'boot', {}, { expect: true });
step('me', 'ari', 'me', {}, { expect: true });
eq('onglet Tech identique', sheetRows(A, 'Tech'), sheetRows(B, 'Tech'));
eq('onglet TechTiers identique (hors date et proto)', cols(sheetRows(A, 'TechTiers'), 6), cols(sheetRows(B, 'TechTiers'), 6));
eq('colonne proto vide', sheetRows(B, 'TechTiers').map(r => r[7] ?? ''), sheetRows(B, 'TechTiers').map(() => ''));
eq('en-tête TechTiers', B.main.getSheetByName('TechTiers').rows[0], ['guerre', 'arbre', 'tier', 'techs', 'compte', 'pseudo', 'date', 'proto']);

/* ---------------- 2) proto ---------------- */
let r = only('admin choisit le proto d\'armes T3', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG', 'UnlockMortar', 'UnlockSMG'], proto: 'UnlockMortar' });
eq('proto renvoyé', protos(r).find(x => x[1] === 3), ['armes', 3, 'UnlockATRPG+UnlockMortar+UnlockSMG', 'UnlockMortar']);
if (r.data.pk !== true) fail('techTier sans pk'); else pass();
eq('proto dans le Sheet (colonne 8)', sheetRows(B, 'TechTiers').find(x => x[2] === 3)[7], 'UnlockMortar');
only('proto hors du tier', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG'], proto: 'UnlockMortar' }, { expect: 'invalid_text' });
only('proto invalide', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG'], proto: '=1+1' }, { expect: 'invalid_text' });
r = only('techList : proto', 'vosk', 'techList');
eq('techList : proto et pk', [protos(r).find(x => x[1] === 3), r.data.pk], [['armes', 3, 'UnlockATRPG+UnlockMortar+UnlockSMG', 'UnlockMortar'], true]);
if (!B.S.cache.has('TT')) fail('tiers pas en cache (TT)'); else pass();
r = only('techList depuis le cache', 'mira', 'techList');
eq('proto lu dans le cache', protos(r).find(x => x[1] === 3)[3], 'UnlockMortar');
// ancien site (pas de proto envoyé) : le proto reste s'il est encore dans le tier
r = only('ancien site : admin réordonne T3', 'kae', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockSMG', 'UnlockMortar', 'UnlockATRPG'] });
eq('proto gardé', protos(r).find(x => x[1] === 3), ['armes', 3, 'UnlockSMG+UnlockMortar+UnlockATRPG', 'UnlockMortar']);
r = only('ancien site : admin retire la tech du proto', 'kae', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockSMG', 'UnlockATRPG'] });
eq('proto retiré avec sa tech', protos(r).find(x => x[1] === 3), ['armes', 3, 'UnlockSMG+UnlockATRPG', '']);
eq('colonne proto vidée', sheetRows(B, 'TechTiers').find(x => x[2] === 3)[7], '');
r = only('admin remet un proto', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockSMG', 'UnlockATRPG'], proto: 'UnlockATRPG' });
r = only('admin enlève le proto (vide)', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockSMG', 'UnlockATRPG'], proto: '' });
eq('plus de proto', protos(r).find(x => x[1] === 3)[3], '');
r = only('proto null = pas envoyé', 'ari', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockSMG', 'UnlockATRPG'], proto: null });
eq('toujours sans proto', protos(r).find(x => x[1] === 3)[3], '');
// tech du proto déplacée par un admin dans un autre tier : le proto quitte l'ancien tier
only('admin : proto véhicules T2', 'ari', 'techTier', { tree: 'vehicules', tier: 2, techs: ['UnlockHalfTrack', 'UnlockArmoredCar'], proto: 'UnlockHalfTrack' });
r = only('admin place la tech du proto en véhicules T3', 'ari', 'techTier', { tree: 'vehicules', tier: 3, techs: ['UnlockHalfTrack', 'UnlockMotorcycle'], proto: 'UnlockMotorcycle' });
eq('véhicules T2 sans proto, T3 avec', protos(r).filter(x => x[0] === 'vehicules'),
  [['vehicules', 2, 'UnlockArmoredCar', ''], ['vehicules', 3, 'UnlockHalfTrack+UnlockMotorcycle', 'UnlockMotorcycle']]);
eq('colonne proto de véhicules T2 vidée', sheetRows(B, 'TechTiers').find(x => x[1] === 'vehicules' && x[2] === 2)[7], '');
// membre : renseigne un tier vide avec un proto (accepté) ; proto d'une tech déjà placée ailleurs : laissé vide
r = only('membre renseigne armes T7 avec proto', 'vosk', 'techTier', { tree: 'armes', tier: 7, techs: ['UnlockRPG', 'UnlockGrenade'], proto: 'UnlockRPG' });
eq('proto du membre', protos(r).find(x => x[1] === 7), ['armes', 7, 'UnlockRPG+UnlockGrenade', 'UnlockRPG']);
r = only('membre : proto déjà placé ailleurs', 'mira', 'techTier', { tree: 'armes', tier: 8, techs: ['UnlockRPG', 'UnlockMG'], proto: 'UnlockRPG' });
eq('tech placée retirée, proto vide', protos(r).find(x => x[1] === 8), ['armes', 8, 'UnlockMG', '']);
only('membre ne change pas le proto d\'un tier renseigné', 'mira', 'techTier', { tree: 'armes', tier: 7, techs: ['UnlockRPG', 'UnlockGrenade'], proto: 'UnlockGrenade' }, { expect: 'tier_taken' });
// Sheet modifié à la main : ligne de 7 colonnes (avant la mise à jour) et proto qui n'est pas une tech du tier
const sh = B.main.getSheetByName('TechTiers');
sh.rows.push([143, 'armes', 9, 'UnlockMGT', USERS.mira[1], 'Mira', new FakeDate(clock.get())], [143, 'armes', 10, 'UnlockBinoculars', USERS.mira[1], 'Mira', new FakeDate(clock.get()), 'UnlockSMG']);
B.S.cache.clear();
r = only('techList avec lignes à la main', 'ari', 'techList');
eq('ligne de 7 colonnes : proto vide ; proto étranger ignoré', protos(r).filter(x => x[1] >= 9), [['armes', 9, 'UnlockMGT', ''], ['armes', 10, 'UnlockBinoculars', '']]);
// fin de guerre : l'archive garde la colonne proto
only('admin : proto armes T7', 'ari', 'techTier', { tree: 'armes', tier: 7, techs: ['UnlockRPG', 'UnlockGrenade'], proto: 'UnlockGrenade' });
only('fin de guerre', 'ari', 'warEnd');
const arch = sheetRows(B, 'Guerre 143 - TechTiers');
eq('archive : proto d\'armes T7', arch && (arch.find(x => x[2] === 7) || [])[7], 'UnlockGrenade');
eq('TechTiers vidé', sheetRows(B, 'TechTiers'), []);
only('nouvelle guerre', 'ari', 'warStart', { n: 144, faction: 'C' });
r = only('techList guerre 144', 'vosk', 'techList');
eq('guerre 144 : aucun tier, pk', [r.data.tiers, r.data.pk], [[], true]);
B.run('viderCache');
if (B.S.cache.has('TT')) fail('viderCache ne vide pas TT'); else pass();

console.log(`\n${N} requêtes communes A/B, ${OK} vérifications OK, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
