// Banc de la fin estimée des techs (18 décembre 2026) : vitesse mélangée (tier en cours + tier d'avant) et fourchette.
// A = ancien Code.gs (commit 7dd9e83), B = nouveau Code.gs, même scénario, même horloge, même hasard. Données : tech143.json
// (117 relevés de la guerre 143, anonymisés, rejoués avec techSave à leur heure).
//  1) actions communes (techSave, techList, techDelete) : réponses identiques ;
//  2) bot /tech (action bot, q 'tech') : identique sauf rate et eta, et les champs nouveaux src et pm ;
//  3) B (botTech_) = le site (treeState de js/arbre.js) sur les mêmes relevés : même vitesse, même source, même fin, même fourchette ;
//  4) rejeu heure par heure de la guerre 143 avec js/arbre.js : erreur moyenne, biais, fourchette, comparés à l'ancien calcul ;
//  5) cas limites de js/arbre.js.
// Lancer : node worker/test/eta.mjs   (Node 22, sans réseau ; OLD_GS=chemin pour un autre ancien Code.gs)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { clock } from './gas.mjs';
import { USERS, ROOT, makeGoogle, freshen, diff, codeNew } from './common.mjs';

// le site dans Node : js/arbre.js a besoin de quelques objets du navigateur
const store = new Map();
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
Object.assign(globalThis, {
  localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
  document: { documentElement: el(), body: el(), head: el(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: el, getElementById: () => null, visibilityState: 'visible' },
  location: { search: '?demo', hash: '', href: 'http://localhost/?demo', origin: 'http://localhost', pathname: '/' },
  addEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener() {} })
});
globalThis.window = globalThis;
const AR = await import(path.join(ROOT, 'js/arbre.js'));

const OLD = process.env.OLD_GS ? fs.readFileSync(process.env.OLD_GS, 'utf8')
  : execSync('git show 7dd9e83:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
const RELAY = 'cle-relais-test';
const A = makeGoogle(OLD, 'A', false), B = makeGoogle(codeNew(), 'B', false);
[A, B].forEach(G => G.S.props.set('DISCORD_RELAY_KEY', RELAY));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'worker/test/tech143.json'), 'utf8'));
const H = 36e5, T0 = clock.get() + H, FULL = 99;
let SEED = 1300, BAD = 0, OK = 0;
const fail = m => { BAD++; console.log('✗ ' + m); };
const pass = () => { OK++; };
const near = (x, y, e = 1e-6) => (x === null || y === null ? x === y : Math.abs(x - y) <= e * Math.max(1, Math.abs(x), Math.abs(y)));
const call = (G, req, seed) => { freshen(G); return G.call(req, seed); };
const both = (req, name, strip) => {
  const seed = ++SEED, a = call(A, req, seed), b = call(B, req, seed), d = diff(a, strip ? strip(b) : b);
  if (d.length) fail(`${name} (A/B)\n   ` + d.slice(0, 8).join('\n   ')); else pass();
  return [a, b];
};
const sid = u => USERS[u][0];
const users = ['vosk', 'mira', 'ari', 'kae'];

/* ---------- 1) relevés rejoués (A et B) ; 2) et 3) bot /tech après chaque relevé ---------- */
// bot : B a en plus src et pm ; rate et eta comparés au site (3) ; le reste doit être identique à A
const botStrip = b => {
  if (!b.ok) return b;
  return { ...b, data: { ...b.data, trees: b.data.trees.map(x => { const y = { ...x }; delete y.src; delete y.pm; return y; }) } };
};
const sameBut = (a, b, name) => {   // A et B identiques hors rate et eta
  const k = o => o.ok ? { ...o, data: { ...o.data, trees: o.data.trees.map(x => { const y = { ...x }; delete y.rate; delete y.eta; delete y.src; delete y.pm; return y; }) } } : o;
  const d = diff(k(a), k(b));
  if (d.length) fail(`${name} : bot A/B hors vitesse et fin\n   ` + d.slice(0, 6).join('\n   ')); else pass();
};
let changed = 0, checks = 0;
for (const [i, r] of D.rows.entries()) {
  const [h, tree, tier, pct, done, total] = r;
  clock.set(T0 + h * H);
  const u = users[i % users.length];
  both({ action: 'techSave', session: sid(u), tree, tier, pct, done, total }, `techSave n°${i + 1}`);
  clock.add(60000);
  const [a, b] = [call(A, { action: 'bot', key: RELAY, q: 'tech' }, ++SEED), call(B, { action: 'bot', key: RELAY, q: 'tech' }, SEED)];
  if (!a.ok || !b.ok) { fail(`bot tech n°${i + 1} : ${a.error || ''} ${b.error || ''}`); continue; }
  sameBut(a, b, `relevé n°${i + 1}`);
  // 3) B = le site, sur les relevés que renvoie techList
  const L = call(B, { action: 'techList', session: sid('ari') }, ++SEED).data.rows;
  for (const x of b.data.trees) {
    if (!x.cur) continue;
    const st = AR.treeState(L, x.tree);
    checks++;
    if (st.cur !== x.cur || !near(st.rate, x.rate) || st.src !== x.src || !near(st.eta, x.eta) || !near(st.pm, x.pm)) fail(`relevé n°${i + 1} ${x.tree} : bot ${JSON.stringify([x.rate, x.src, x.eta, x.pm])} ≠ site ${JSON.stringify([st.rate, st.src, st.eta, st.pm])}`);
    else pass();
    const o = a.data.trees.find(y => y.tree === x.tree);
    if (!near(o.eta, x.eta)) changed++;
  }
}
console.log(`bot /tech : ${checks} états comparés au site, fin estimée changée ${changed} fois sur ${checks} par rapport à l'ancien script`);
// liste et suppression : inchangées
both({ action: 'techList', session: sid('mira') }, 'techList');
const id = call(A, { action: 'techList', session: sid('vosk') }, ++SEED).data.rows.find(x => x.mine).id;
both({ action: 'techDelete', session: sid('vosk'), id }, 'techDelete');
both({ action: 'techList', session: sid('kae') }, 'techList après suppression');
both({ action: 'bot', key: 'mauvaise', q: 'tech' }, 'bot : clé refusée');

/* ---------- 4) rejeu heure par heure de la guerre 143 ---------- */
const rows = D.rows.map(([h, tree, tier, pct], i) => ({ id: 'r' + i, at: T0 + h * H, tree, tier, pct, who: 'x' }));
const oldState = (R0, tree) => {   // ancien calcul (pente 48 h seule), pour comparer
  const R = R0.filter(x => x.tree === tree).sort((x, y) => x.at - y.at);
  if (!R.length) return null;
  const cur = Math.max(...R.map(x => x.tier)), C = R.filter(x => x.tier === cur), last = C[C.length - 1], P = C.filter(x => x.at >= last.at - 48 * H);
  let rate = null;
  if (P.length >= 2 && last.at - P[0].at >= 30 * 6e4) {
    const xs = P.map(x => (x.at - P[0].at) / H), mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = P.reduce((s, x) => s + x.pct, 0) / P.length;
    let nu = 0, de = 0; P.forEach((x, k) => { nu += (xs[k] - mx) * (x.pct - my); de += (xs[k] - mx) ** 2; }); rate = de ? Math.max(0, nu / de) : 0;
  }
  return { cur, last, eta: rate > 0.01 && last.pct < FULL ? last.at + (FULL - last.pct) / rate * H : 0, pm: 0 };
};
function replay(fn) {
  const out = [], t1 = Math.max(...rows.map(x => x.at));
  for (let t = Math.ceil(T0 / H) * H; t <= t1; t += H) for (const tree of AR.TREES) {
    const K = rows.filter(x => x.tree === tree && x.at <= t); if (!K.length) continue;
    const st = fn(K, tree), end = D.ends[tree + ':' + st.cur];
    if (end === undefined || t >= T0 + end * H || st.last.pct >= FULL - 0.01) continue;
    out.push(st.eta ? { err: (st.eta - (T0 + end * H)) / H, pm: st.pm / H } : { err: null });
  }
  return out;
}
const sum = L => {
  const E = L.filter(x => x.err !== null), A1 = E.map(x => Math.abs(x.err)), m = a => a.reduce((s, v) => s + v, 0) / a.length;
  return { n: L.length, none: 1 - E.length / L.length, mae: m(A1), bias: m(E.map(x => x.err)), cov: E.filter(x => Math.abs(x.err) <= x.pm).length / E.length };
};
const So = sum(replay(oldState)), Sn = sum(replay(AR.treeState));
const f = (v, d = 1) => v.toFixed(d);
console.log(`guerre 143, ${Sn.n} h : ancien calcul erreur moyenne ${f(So.mae)} h, biais ${f(So.bias)} h, sans fin estimée ${f(So.none * 100, 0)} %`);
console.log(`                  nouveau calcul erreur moyenne ${f(Sn.mae)} h, biais ${f(Sn.bias)} h, sans fin estimée ${f(Sn.none * 100, 0)} %, fin réelle dans la fourchette ${f(Sn.cov * 100, 0)} %`);
if (Sn.mae < So.mae - 1) pass(); else fail('erreur moyenne pas meilleure');
if (Math.abs(Sn.bias) < 1) pass(); else fail('biais de plus d\'une heure');
if (Sn.none < 0.03) pass(); else fail('trop d\'heures sans fin estimée');
if (Sn.cov >= 0.8) pass(); else fail('fourchette : moins de 80 % des fins réelles dedans');

/* ---------- 5) cas limites ---------- */
const r = (tree, tier, pct, h) => ({ id: Math.random().toString(36), tree, tier, pct, at: T0 + h * H, who: 'x' });
const ck = (c, m) => (c ? pass() : fail(m));
let s = AR.treeState([r('armes', 1, 10, 0)], 'armes');
ck(s.rate === null && s.eta === 0 && s.pm === 0 && s.src === '', 'T1, un relevé : pas de vitesse');
s = AR.treeState([r('armes', 1, 10, 0), r('armes', 1, 12, 0.2)], 'armes');
ck(s.rate === null && s.eta === 0, 'relevés sur moins de 30 min : pas de vitesse');
s = AR.treeState([r('armes', 1, 10, 0), r('armes', 1, 20, 5)], 'armes');
ck(s.src === 'cur' && near(s.rate, 2) && near((s.eta - (T0 + 5 * H)) / H, 39.5) && near(s.pm / H, 1 + 0.15 * 39.5), 'pente seule : 2 %/h, 39,5 h, ± 6,9 h');
const prev = [r('armes', 2, 0, 0), r('armes', 2, 50, 25), r('armes', 2, 99, 49.5)];
s = AR.treeState([...prev, r('armes', 3, 2, 50)], 'armes');
ck(s.src === 'prev' && near(s.rate, 2) && near(s.pm / H, 2 * (1 + 0.15 * 48.5)), 'premier relevé : vitesse du tier d\'avant, fourchette doublée');
s = AR.treeState([...prev, r('armes', 3, 2, 50), r('armes', 3, 14, 56)], 'armes');
ck(s.src === 'mix' && near(s.rate, (2 * 6 + 2 * 12) / 18), 'mélange : 6 h de relevés + 12 h du tier d\'avant');
s = AR.treeState([...prev, r('armes', 3, 2, 50), r('armes', 3, 2, 56)], 'armes');
ck(s.src === 'mix' && near(s.rate, 24 / 18) && s.eta > 0, 'tier sans avancée : le tier d\'avant garde une vitesse');
s = AR.treeState([r('armes', 2, 50, 0), r('armes', 2, 52, 1), r('armes', 3, 1, 3)], 'armes');
ck(s.src === '' && s.rate === null && s.eta === 0, 'tier d\'avant sur moins de 3 h : ignoré');
s = AR.treeState(prev, 'armes');
ck(s.eta === 0 && s.pm === 0, 'carré plein : pas de fin estimée');
ck(AR.treeState([...prev, r('vehicules', 3, 40, 52)], 'armes').cur === 2, 'autre arbre ignoré');
const rs = AR.researching(prev.slice(0, 2), [], 'W', 'armes');
ck(rs && rs.eta > 0 && rs.pm > 0, 'researching : fin estimée et fourchette');

console.log(`${OK} vérifications OK, ${BAD} échec(s)`);
process.exit(BAD ? 1 : 0);
