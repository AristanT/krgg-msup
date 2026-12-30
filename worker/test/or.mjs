// Banc de test : fête de l'or (plus de 10 jours de MSUP, plus de 5 jours de carburant) avec plusieurs onglets KRGG HOME ouverts dans le
// même navigateur : une seule fête par structure, jamais en boucle (goldNew de js/app.js). Le vrai site dans Chrome sans interface,
// branché sur le script Google et le Worker simulés dans Node ; l'horloge des pages et des serveurs est avancée par le banc.
// Lancer : PW=/chemin/vers/node_modules/playwright-core node worker/test/or.mjs [cas]   (Chrome : CHROME=/usr/bin/google-chrome ;
// SITE=/chemin/vers/une/autre/copie : même banc sur une autre version du site)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { clock } from './gas.mjs';
import { makeTarget, SCRIPT_URL } from './target.mjs';
import { USERS, WAR, warApi, makeGoogle, codeNew, ROOT, MAP, freshen } from './common.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
const SITE = path.resolve(process.env.SITE || ROOT), PAS = 5000;
let BAD = 0;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; };

/* ---------- script Google, Worker et site ---------- */
clock.set(Date.now());
const G = makeGoogle(codeNew(), 'G');
const T = await makeTarget(async (url, body) => {
  if (url === SCRIPT_URL) return JSON.stringify(G.call(JSON.parse(body), 999));
  const r = url.startsWith(WAR) ? warApi(url) : null;
  return r ? JSON.stringify(r) : null;
});
// un appel à la fois : le Worker simulé remplace Date.now pendant qu'il répond
let queue = Promise.resolve(), busy = 0, seed = 0;
const serve = (dest, req) => (queue = queue.then(() => (dest === '/logi' ? T.W(req, ++seed) : req.action === 'list' ? liste(req) : G.call(req, ++seed))));
// version de la liste : le script la tire du début de getUuid, toujours pareil dans gas.mjs ; ici, une version par contenu
function liste(req) {
  const r = G.call({ ...req, v: '' }, ++seed), d = r.data;
  if (!r.ok) return r;
  d.v = createHash('md5').update(JSON.stringify([d.structures, d.points])).digest('hex').slice(0, 10);
  return req.v === d.v ? { ok: true, data: { now: d.now, war: d.war, v: d.v, api: d.api, same: true } } : r;
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (req.method === 'POST') {
    let body = '';
    busy++;
    req.on('data', c => { body += c; });
    req.on('end', async () => { const r = await serve(u, JSON.parse(body)); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r)); busy--; });
    return;
  }
  if (u === '/js/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end("export const CONFIG = { API_URL: '/gas', DISCORD_ID: '1', REDIRECT: '/', INTEL_URL: '', LOGI_API: '/logi', MOCK: false };");
    return;
  }
  const f = path.join(SITE, u === '/' ? 'index.html' : u);
  if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(go => srv.listen(0, '127.0.0.1', go));
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const wait = ms => new Promise(go => setTimeout(go, ms));

// un navigateur : stockage commun à ses onglets, horloge arrêtée puis avancée par run(minutes)
async function navigateur() {
  freshen(G);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' }), tabs = [], errors = [];
  await ctx.clock.install({ time: clock.get() });
  clock.add(1000);
  await ctx.clock.pauseAt(clock.get());
  await ctx.route('https://war-service-live.foxholeservices.com/**', r => r.fulfill({ status: 503, body: '' }));
  await ctx.addInitScript(s => {
    localStorage.setItem('krgg.session', s); localStorage.setItem('krgg.lang', 'fr');
    // Chrome sans interface laisse tous les onglets « visibles » : caché ou affiché par le banc
    let vu = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => vu });
    Object.defineProperty(document, 'hidden', { get: () => vu === 'hidden' });
    window.__voir = v => { vu = v ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
    window.__fetes = [];
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.matches && n.matches('.toast.gold')) window.__fetes.push(n.textContent); }))).observe(document, { childList: true, subtree: true });
  }, USERS.ari[0]);
  const run = async min => {
    for (let t = 0; t < min * 60e3; t += PAS) {
      clock.add(PAS);
      await ctx.clock.runFor(PAS);
      do await wait(4); while (busy);
    }
  };
  return {
    run,
    async tab(hash) {
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(String(e)));
      await p.goto(`http://127.0.0.1:${srv.address().port}/${hash}`);
      tabs.push(p);
      do await run(0.1); while (!await p.$('#sync.ok'));   // première synchro faite, même sur une machine lente
      return p;
    },
    voir: (p, v) => p.evaluate(x => window.__voir(x), v),
    // fêtes vues depuis le dernier appel, tous onglets réunis
    async fetes(msg, n) {
      const f = (await Promise.all(tabs.map(p => p.evaluate(() => window.__fetes.splice(0))))).flat();
      ok(f.length === n, `${msg} : ${f.length} fête(s)${f.length === n ? '' : `, attendu ${n}`}${f.length ? ` « ${f[0]} »` : ''}`);
    },
    async fin() { ok(!errors.length, 'aucune erreur dans les pages' + errors.map(e => '\n    ' + e).join('')); await ctx.close(); }
  };
}

/* ---------- cas ---------- */
const HEX = MAP.regions.find(r => r.name === 'Deadlands');
let n = 0;
const lieu = () => ({ region: HEX.name, x: HEX.cx, y: HEX.cy + 60 * n++, note: '' });
const as = async (dest, action, p) => { const r = await serve(dest, { action, session: USERS.vosk[0], ...p }); if (!r.ok) throw new Error(`${action} : ${r.error}`); return r.data; };
const msup = (id, v) => as('/gas', 'update', { id, msup: v });
// tunnel à 20 MSUP par heure (en or au-delà de 4 800) ; Engine Room d'un poste d'observation et 4 garnisons (en or une fois pleine)
const tunnel = async (name, v) => { const { id } = await as('/gas', 'create', { type: 'tunnel', name, range: 100, ...lieu() }); await as('/gas', 'update', { id, msup: v, conso: 20 }); return id; };
const engine = async (name, level) => (await as('/logi', 'erCreate', { name, fuel: 'diesel', load: { obs: 1, gar: 4 }, level, ...lieu() })).id;

const CAS = {
  async 'onglet oublié en arrière-plan'(N) {
    const a = await tunnel('Tunnel nord', 600), b = await tunnel('Tunnel sud', 900), vieux = await N.tab('#/foxhole');
    await N.fetes('première visite, un tunnel déjà en or', 0);
    await N.voir(vieux, false);
    await N.tab('#/carte');
    await msup(a, 9600); await msup(b, 9600);
    await N.run(7);
    await N.fetes('2 tunnels passent en or, 7 min', 1);
    await N.voir(vieux, true); await N.run(2);
    await N.tab('#/foxhole'); await N.run(1);
    await N.fetes("retour sur l'onglet oublié, puis un onglet de plus", 0);
  },
  async 'deux fenêtres côte à côte, dont une hors ligne'(N) {
    const a = await tunnel('Tunnel est', 600), b = await tunnel('Tunnel ouest', 600), p = await N.tab('#/foxhole');
    await N.run(0.25);
    await N.tab('#/carte');
    await msup(a, 9600);
    await N.run(6);
    await N.fetes('tunnel en or, 6 min', 1);
    await p.route('**/gas', r => r.abort());
    await msup(b, 9600);
    await N.run(9);
    await N.fetes('une fenêtre ne se synchronise plus, autre tunnel en or, 9 min', 1);
  },
  async 'faute de frappe'(N) {
    const a = await tunnel('Tunnel du pont', 600);
    await N.tab('#/foxhole');
    await msup(a, 9600); await N.run(1);
    await N.fetes('tunnel en or', 1);
    await msup(a, 96); await N.run(3);
    await msup(a, 9600); await N.run(1);
    await N.fetes('repassé sous les 10 jours pendant 3 min', 0);
    await msup(a, 96); await N.run(7);
    await msup(a, 9600); await N.run(3);   // page sans activité depuis 10 min : une synchro toutes les 2 min
    await N.fetes('repassé sous les 10 jours pendant 7 min', 1);
  },
  async 'onglet caché au bon moment'(N) {
    const a = await tunnel('Tunnel du lac', 600), p = await N.tab('#/foxhole');
    await N.voir(p, false);
    await msup(a, 9600); await N.run(6);
    await N.fetes("tunnel en or pendant qu'aucun onglet n'est à l'écran", 0);
    await N.voir(p, true); await N.run(1);
    await N.fetes("retour sur l'onglet", 1);
  },
  async 'Engine Rooms, autre page ouverte à côté'(N) {
    const a = await engine('Engine Room nord', 5);
    await N.tab('#/carte');   // cette page ne relit pas les Engine Rooms
    await N.tab('#/engine-room');
    await N.run(0.6);   // les deux onglets ont lu les Engine Rooms
    await as('/logi', 'erLevel', { id: a, full: true });
    await N.run(7);
    await N.fetes('Engine Room pleine, 7 min', 1);
  },
  async 'saisie par la fiche sur la carte'(N) {
    const a = await tunnel('Tunnel de la gare', 600), p = await N.tab('#/carte?focus=' + a);
    await p.fill('#cardin [name=msup]', '9600');
    await p.press('#cardin [name=msup]', 'Enter');
    await N.run(0.1);
    if (process.env.OUT) await p.screenshot({ path: process.env.OUT });
    await N.run(6);
    await N.fetes('tunnel en or, 6 min', 1);
  }
};
await tunnel('Tunnel déjà en or', 9000);
await engine('Engine Room déjà en or', 100);
for (const [nom, cas] of Object.entries(CAS).filter(([k], i) => !process.argv[2] || Number(process.argv[2]) === i + 1)) {
  console.log('\n' + nom);
  const N = await navigateur();
  await cas(N);
  await N.fin();
}
await browser.close();
srv.close();
await T.stop();
console.log(BAD ? `\n${BAD} problème(s)` : '\nTout est bon');
process.exit(BAD ? 1 : 0);
