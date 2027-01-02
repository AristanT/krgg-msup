// Banc de test : le vrai site dans Chrome sans interface, branché (1) sur l'ancien script Google simulé seul (LOGI_API vide ; dernier script
// avec la logistique, voir codeLogi), puis (2) comme en ligne : Code.gs actuel, et le Worker dans workerd pour la logistique (LOGI_API
// rempli). Mêmes données des deux côtés : le texte des pages
// Stockpile all, Liste, Statistiques, Todolist, Commandes et Accueil doit être le même ; aucune erreur dans la console ;
// les actions stock*, todo* et order* partent bien vers le Worker en (2). Puis quelques clics réels en (2), dont la mise à jour du
// salon Discord demandée juste après une saisie (stockSalon), la todolist créée par un membre depuis la fenêtre du train (todoTrain), validée en
// entier avec deux personnes qui ont aidé, puis annulée d'un coup (« Tout valider »), et un
// farming d'urgence créé par un admin sur la page Todolist (todoSave). Plans de bunker : Maj + clic, niveau de la sélection, Ctrl + A, Suppr, Ctrl + Z. Barre violette des évènements
// Discord en haut du site (onglet Evenements de Code.gs), et sa fiche au clic. Enfin la liste des membres de la page Admin, étiquettes Propriétaire et GAME MASTER (/comptes : Code.gs actuel, avec un 2e propriétaire et des rôles Discord de test),
// sur PC et téléphone, dans les 3 langues.
// Lancer : PW=/chemin/vers/node_modules/playwright-core node worker/test/site.mjs   (Chrome : CHROME=/usr/bin/google-chrome)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { clock, FakeDate } from './gas.mjs';
import { USERS, WAR, warApi, makeGoogle, codeLogi, codeNew, ROOT, KEY, diff } from './common.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'krgg-site-test');
fs.mkdirSync(OUT, { recursive: true });

clock.set(Date.now()); // comptes créés à l'heure réelle : sinon leurs profils Discord sont « périmés » et le script ferme leurs sessions
const A = makeGoogle(codeLogi(), 'A'), G = makeGoogle(codeNew(), 'G');
// page Admin : Mira à la place du 2e propriétaire (le vrai n'est connu ici que par son empreinte) ; Ari et Kaelen ont le rôle Foxhole GM
const D = makeGoogle(codeNew().replace(/(const DC_OWNERS_SHA = \[)[^\]]*\]/, `$1'${createHash('sha256').update(USERS.mira[1]).digest('hex')}']`), 'D');
const DROLES = { Ari: ['1447590671874658365', '816614320217260072'], Kaelen: ['1447590671874658365'], Mira: ['816614320217260072'], Vosk: ['880541370920620112'] };
D.main.getSheetByName('Utilisateurs').rows.slice(1).forEach(r => { r[8] = JSON.stringify(DROLES[r[1]] || []); });
D.S.cache.clear();
let fixed = 0; // horloge fixée pendant le remplissage des deux côtés, sinon l'heure réelle
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.gif': 'image/gif', '.ico': 'image/x-icon' };
const listen = srv => new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));

// scripts Google simulés (/gas : l'actuel, pour le site et le Worker ; /ancien ; /comptes : l'actuel, page Admin) + API Foxhole simulée
const gport = await listen(http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const h = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...h, 'Access-Control-Allow-Headers': 'Content-Type' }); res.end(); return; }
    if (req.url.startsWith('/api')) { const r = warApi(WAR + req.url.slice(4)); res.writeHead(r ? 200 : 502, h); res.end(r ? JSON.stringify(r) : 'down'); return; }
    clock.set(fixed || Date.now());
    let out;
    try { out = ({ '/ancien': A, '/comptes': D }[req.url] || G).call(JSON.parse(body), Number(req.headers['x-test-seed']) || 7); } catch (e) { out = { ok: false, error: String(e.message || e) }; }
    res.writeHead(200, h); res.end(JSON.stringify(out));
  });
}));
const GAS = `http://127.0.0.1:${gport}/gas`;

// Worker dans workerd (wrangler), réseau vers le serveur ci-dessus
const { start } = await import('./miniflare.mjs');
const mf = await start({ KEY, outbound: async () => null, script: GAS, war: `http://127.0.0.1:${gport}/api` });

// site servi tel quel, js/config.js remplacé (adresse du script simulé ; LOGI_API vide ou adresse du Worker).
// index.html : sa politique CSP est gardée (scripts, styles, images : tout écart donne une erreur dans la console, donc un échec ici) ;
// seules les deux adresses locales du banc sont ajoutées à connect-src, à la place de celles de Google et de Cloudflare
function site(gas, logi) {
  return listen(http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (u === '/' || u === '/index.html') {
      const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), local = `connect-src 'self' http://127.0.0.1:${gport} ${new URL(mf.url).origin}`;
      if (!/<meta http-equiv="Content-Security-Policy"[^>]*connect-src 'self'/.test(html)) throw new Error('index.html : politique CSP introuvable');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(html.replace("connect-src 'self'", local));
      return;
    }
    if (u === '/js/config.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(`export const CONFIG = { API_URL: '${gas}', DISCORD_ID: '1', REDIRECT: '/', INTEL_URL: '', LOGI_API: '${logi}' };\nCONFIG.MOCK = new URLSearchParams(location.search).has('demo') || !CONFIG.API_URL;\n`);
      return;
    }
    let f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }));
}
const p1 = await site(GAS.replace('/gas', '/ancien'), ''), p2 = await site(GAS, mf.url + '/'), p3 = await site(GAS.replace('/gas', '/comptes'), mf.url + '/');

/* ---------- mêmes données des deux côtés : même horloge, même hasard ---------- */
const T0 = Date.now() - 3 * 36e5;
let k = 0, BAD = 0;
async function both(user, action, p = {}) {
  k++;
  fixed = T0 + k * 60000;
  const req = { action, session: USERS[user][0], ...p };
  clock.set(fixed);
  const a = A.call(req, 500 + k);
  const w = await mf.call(req, 500 + k, '/', fixed);
  fixed = 0;
  // depuis rev 23, les listes du Worker rendent leur version v ({ same } au site) : l'ancien script ne l'avait pas, champ ignoré ici
  if (/^(stock|todo|order)List$/.test(action) && w && w.data && typeof w.data === 'object') delete w.data.v;
  const dd = diff(a, w);
  if (dd.length) { BAD++; console.log('✗ réponses différentes au remplissage', action, dd.slice(0, 3).join(' | ')); }
  return a;
}
const items = (o) => o;
const pile = (hex, name, x, y, it, type = 'StorageFacility') => ({ hex, town: 'T', type, name, x, y, at: T0 + k * 60000 - 6e4, items: items(it) });
await both('vosk', 'stockSave', { piles: [
  pile('Deadlands', 'KRGG-DL-01', 0.3, 0.32, { 'Cloth:c': 120, 'SoldierSupplies:c': 45, 'RifleW:c': 22, 'LightArtilleryAmmo:c': 30, 'FlatbedTruck': 2, 'TruckW': 3 }),
  pile('Deadlands', 'Public', 0.31, 0.33, { 'Cloth:c': 15, 'Bandages:c': 40 }),
  pile('Westgate', 'KRGG-WG-01', 0.7, 0.4, { 'Cloth:c': 300, 'HeavyArtilleryAmmo:c': 12, 'MaintenanceSupplies:c': 50 }, 'Seaport'),
  pile('The Fingers', 'KRGG-TF-02', 0.5, 0.8, { 'Explosive:c': 20, 'Wood:c': 60 })
] });
const L = (await both('vosk', 'stockList')).data.piles;
await both('vosk', 'stockEdit', { id: L[0].id, code: '012345', note: 'Prioritaire', creator: 'Vosk' });
await both('mira', 'stockRefresh', { id: L[0].id });
await both('mira', 'stockRefresh', { id: L[2].id });
await both('mira', 'stockHex', { hex: 'Deadlands', role: 'front' });
await both('mira', 'stockHex', { hex: 'Westgate', role: 'back' });
await both('ari', 'stockGoal', { goals: [{ key: 'Cloth:c', n: 900 }, { key: 'SoldierSupplies:c', scope: 'H:Deadlands', n: 100 }, { key: 'RifleW:c', scope: 'H:Deadlands', n: 50 }] });
await both('mira', 'stockSave', { piles: [pile('Deadlands', 'KRGG-DL-01', 0.3, 0.32, { 'Cloth:c': 140, 'SoldierSupplies:c': 60, 'RifleW:c': 18, 'LightArtilleryAmmo:c': 30, 'FlatbedTruck': 2, 'TruckW': 2 })] });
const t1 = (await both('ari', 'todoSave', { type: 'craft', title: 'Front Deadlands', send: true, lines: [{ key: 'RifleW:c', n: 40, urgent: true, mpf: true }, { key: 'Bandages:c', n: 20, fac: true }] })).data;
await both('vosk', 'todoValidate', { id: t1.id, line: 'RifleW:c', q: 9 });
await both('ari', 'todoSave', { type: 'farm', title: 'Salvage', send: true, lines: [{ key: 'Cloth:c', n: 25, raw: 5000 }] });
await both('ari', 'todoSave', { type: 'move', title: 'Vers le front', from: 'V:Westgate|Westgate Est', to: 'V:Deadlands|Deadlands Nord', lines: [{ key: 'Cloth:c', n: 60 }] });
const o1 = (await both('vosk', 'orderSave', { lines: [{ key: 'TruckW', n: 2 }, { key: 'Cloth:c', n: 15 }], due: T0 + 30 * 36e5, place: 'Deadlands Nord · KRGG-DL-01', placeId: L[0].id, note: 'merci' })).data;
await both('ari', 'orderStep', { id: o1.id, to: 'accepted' });
await both('mira', 'orderSave', { lines: [{ key: 'Shovel:c', n: 3 }], due: T0 + 50 * 36e5 });

/* ---------- pages comparées ---------- */
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const PAGES = ['#/stock', '#/stock/liste', '#/stock/stats', '#/stock/deadlands', '#/todo', '#/commandes', '#/foxhole'];
async function visit(port, user, lang, vp, tag, act, pages = PAGES) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await ctx.addInitScript(([s, l]) => { localStorage.setItem('krgg.session', s); localStorage.setItem('krgg.lang', l); }, [USERS[user][0], lang]);
  await ctx.route('https://war-service-live.foxholeservices.com/**', r => r.fulfill({ status: 503, body: '' }));
  const page = await ctx.newPage();
  const errors = [], calls = { worker: [], google: [] };
  page.on('console', m => { if (m.type() === 'error' && !/war-service|503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (r.method() !== 'POST') return; let a = ''; try { a = JSON.parse(r.postData()).action; } catch (e) { a = '?'; } (r.url().startsWith(mf.url) ? calls.worker : calls.google).push(a); });
  const texts = {};
  for (const h of pages) {
    await page.goto(`http://127.0.0.1:${port}/${h}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(700);
    // durées neutralisées (« 19 h 58 » compris : le compte à rebours du mot du jour peut changer de minute entre les deux visites)
    texts[h] = (await page.evaluate(() => (document.querySelector('main') || document.body).innerText)).replace(/\d+ ?(?:h|小时) ?\d{2}(?!\d)/g, 'NhN').replace(/\d+ ?(s|min|h|sec)\b/g, 'N$1');
    await page.screenshot({ path: path.join(OUT, `${tag}-${h.replace(/[#/]/g, '_') || 'home'}.png`) });
  }
  if (act) await act(page, calls, errors);
  await ctx.close();
  return { texts, errors, calls };
}

for (const [user, lang, vp, name] of [['vosk', 'fr', { width: 1440, height: 900 }, 'FR PC membre'], ['ari', 'en', { width: 390, height: 844 }, 'EN téléphone admin'], ['kae', 'zh', { width: 1024, height: 768 }, '中文 tablette admin']]) {
  const g = await visit(p1, user, lang, vp, 'google-' + lang);
  const w = await visit(p2, user, lang, vp, 'worker-' + lang);
  let same = 0;
  PAGES.forEach(h => { if (g.texts[h] === w.texts[h]) same++; else { BAD++; const a = g.texts[h].split('\n'), b = w.texts[h].split('\n'); const i = a.findIndex((x, j) => x !== b[j]); console.log(`✗ ${name} ${h} : texte différent ligne ${i} : « ${a[i]} » / « ${b[i]} »`); } });
  const logi = w.calls.google.filter(a => /^(stock|todo|order)/.test(a));
  console.log(`${same === PAGES.length ? '✓' : '✗'} ${name} : ${same}/${PAGES.length} pages identiques ; Worker : ${w.calls.worker.length} appels (${[...new Set(w.calls.worker)].join(', ')}) ; logistique vers Google en (2) : ${logi.length}`);
  if (logi.length) BAD++;
  const errs = [...g.errors, ...w.errors];
  if (errs.length) { BAD++; console.log('  erreurs console :', errs.slice(0, 5)); }
}

/* ---------- clics réels sur le Worker : refresh, validation, commande ---------- */
await visit(p2, 'vosk', 'fr', { width: 1440, height: 900 }, 'worker-clics', async (page, calls, errors) => {
  await page.goto(`http://127.0.0.1:${p2}/#/stock/liste`);
  await page.waitForLoadState('networkidle');
  const n0 = calls.worker.length;
  const btn = page.locator('[data-act="rf"], .sk-rfb, button:has-text("Refresh")').first();
  if (await btn.count()) {
    await btn.click();
    await page.waitForTimeout(1500);
    const done = calls.worker.slice(n0).includes('stockRefresh');
    console.log((done ? '✓' : '✗') + ' Liste : bouton refresh -> stockRefresh envoyé au Worker');
    if (!done) BAD++;
    await page.waitForTimeout(2000);
    const ping = calls.worker.slice(n0).filter(a => a === 'stockSalon').length;
    console.log((ping === 1 ? '✓' : '✗') + ` Liste : salon Discord remis à jour juste après la saisie (stockSalon envoyé ${ping} fois au Worker)`);
    if (ping !== 1) BAD++;
  } else { console.log('✗ Liste : bouton refresh introuvable'); BAD++; }
  await page.screenshot({ path: path.join(OUT, 'worker-clic-refresh.png') });
  const piles = await mf.query("SELECT name, refresh_by FROM piles WHERE refresh_by <> ''");
  console.log('  stockpiles rafraîchis dans D1 :', piles.map(p => `${p.name} par ${p.refresh_by}`).join(', '));
  // fenêtre du train : « Créer la todolist », puis le salon Discord des todolists demandé, puis la page Todolist ouverte sur elle
  await mf.call({ action: 'stockGoal', session: USERS.ari[0], goals: [{ key: 'HeavyArtilleryAmmo:c', scope: 'H:Deadlands', n: 20 }] }, 900, '/', Date.now());   // manque au front, en stock à Westgate
  await page.goto(`http://127.0.0.1:${p2}/#/stock/deadlands`);
  await page.waitForLoadState('networkidle');
  const n1 = calls.worker.length;
  await page.click('#sktrain');
  await page.click('#cvtodo:not([disabled])', { timeout: 5000 });
  await page.waitForSelector('#cvdone:not(:empty)', { timeout: 5000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, 'worker-clic-train.png') });
  const sent = calls.worker.slice(n1), [tr] = await mf.query("SELECT id, state, src, dst, created_by, lines FROM todos WHERE title LIKE 'Train %'");
  const good = sent.filter(a => a === 'todoTrain').length === 1 && sent.filter(a => a === 'todoSalon').length === 1 && !!tr && tr.state === 'open' && tr.created_by === USERS.vosk[1] && JSON.parse(tr.lines).length > 0;
  console.log((good ? '✓' : '✗') + ` Train : todolist « Déplacer » créée par un membre sur le Worker (${tr ? tr.src + ' -> ' + tr.dst + ', ' + JSON.parse(tr.lines).map(l => l.key + ' × ' + l.n).join(', ') : 'absente'}), salon Discord demandé (${sent.join(', ')})`);
  if (!good) BAD++;
  await page.click('#cvtodo');
  await page.waitForSelector('.td-full');
  const open = page.url().endsWith('#/todo?l=' + (tr && tr.id));
  console.log((open ? '✓' : '✗') + ' Train : « Ouvrir la todolist » ouvre la page Todolist sur elle');
  if (!open) BAD++;
  // « Tout valider » : fenêtre « Qui a aidé ? » (joueurs du régiment lus dans la base), puis ce qui reste de chaque objet en un seul appel ;
  // refusé par le Worker : l'affichage revient en arrière, les noms choisis sont proposés de nouveau ; « Annuler la validation » retire tout d'un coup
  await mf.call({ action: 'todoGens', session: USERS.vosk[0] }, 901, '/', Date.now());   // tables du régiment créées par la demande
  await mf.query(`INSERT OR REPLACE INTO med_people (did, name, rank, here) VALUES ${[['1002', '❖ Vosk', 5], ['1003', '❖ Mira', 5], ['2002', '✪ Lou | EU', 6]].map(([a, b, c]) => `('${a}', '${b}', ${c}, 1)`)}`);
  const check = (good, what) => { console.log((good ? '✓' : '✗') + ' Tout valider : ' + what); if (!good) BAD++; };
  const base = async () => ({ state: (await mf.query(`SELECT state FROM todos WHERE id = '${tr.id}'`))[0].state, vals: (await mf.query(`SELECT line, q, email, avec FROM vals WHERE list = '${tr.id}' ORDER BY rowid`)).map(v => `${v.line} ${v.q} ${v.email} ${v.avec}`).join() });
  const want = JSON.parse(tr.lines).map(l => `${l.key} ${l.n} ${USERS.vosk[1]} [["d:1003","Mira"],["d:2002","✪ Lou | EU"]]`).join();
  const press = async nom => { await page.click('.td-full [data-va]'); await page.fill('#tahq', nom); await page.click('#tahl .sk-so'); const l = (await page.locator('#tahs .md-tag').allInnerTexts()).join(); await page.click('#tahok'); return l; };
  let refus = 1;
  await page.route(u => u.href.startsWith(mf.url), r => (refus && /"todoValidate"/.test(r.request().postData() || '') ? (refus--, r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: '{"ok":false,"error":"busy"}' })) : r.continue()));
  const noms1 = await press('mir'); await page.waitForSelector('.toast.err, #toasts .err'); await page.waitForTimeout(300);
  check((await base()).vals === '' && await page.locator('.td-full [data-va]').count() === 1 && await page.locator('.td-full .td-fin').count() === 0, 'refusé par le Worker : erreur affichée, todolist comme avant');
  const n2 = calls.worker.length;
  const noms2 = await press('LOU'); await page.waitForSelector('.td-full .td-va.un'); await page.waitForTimeout(2000);
  let now1 = await base();
  const fait = await page.locator('.td-full .td-crew').innerText(); check(noms1 === 'Mira' && noms2 === 'Mira,Lou' && /^Déplacé par Vosk, Mira et Lou$/.test(fait), `« ${fait} », choix gardé après le refus`);
  check(now1.state === 'done' && now1.vals === want && calls.worker.slice(n2).filter(a => a === 'todoValidate').length === 1 && calls.worker.slice(n2).includes('todoSalon'), `tout noté au nom du membre en un appel, salon Discord demandé (${now1.vals})`);
  await page.screenshot({ path: path.join(OUT, 'worker-clic-tout-valider.png') });
  await page.click('.td-full .td-va.un'); await page.waitForSelector('.td-full [data-va]');
  now1 = await base();
  check(now1.state === 'open' && now1.vals === '', 'annulé d’un coup, todolist de nouveau en cours');
  if (errors.length) { BAD++; console.log('  erreurs console :', errors.slice(0, 5)); }
});

/* ---------- farming d'urgence créé par un admin sur la page Todolist, puis retiré avec « Modifier » ---------- */
await visit(p2, 'ari', 'fr', { width: 1440, height: 900 }, 'worker-farm', async (page, calls, errors) => {
  await page.goto(`http://127.0.0.1:${p2}/#/todo`);
  await page.waitForLoadState('networkidle');
  const n0 = calls.worker.length, cloth = { key: 'Cloth:c', n: 2500, raw: 5000 }, wood = { key: 'Wood:c', n: 400, raw: 8000 };
  const saved = async () => (await mf.query("SELECT id, state, lines FROM todos WHERE title = 'Farm pour le front'"))[0] || {};
  const check = (good, what) => { console.log((good ? '✓' : '✗') + ' Farming d’urgence : ' + what); if (!good) BAD++; };
  await page.click('#tdnew');
  await page.click('.td-tt[data-k="farm"]');
  await page.fill('#tdf [name="title"]', 'Farm pour le front');
  for (const l of [cloth, wood]) {
    await page.click(`#tdg [data-pk="${l.key}"]`);
    await page.fill('#tif [name="n"]', String(l.n));
    if (l === wood) await page.check('#tif [name="urgent"]');
    await page.screenshot({ path: path.join(OUT, 'worker-farm-fenetre.png') });
    await page.click('#tif .btn.brass');
  }
  await page.click('#tdsend');
  await page.waitForSelector('.td-b', { state: 'detached', timeout: 5000 });
  await page.waitForTimeout(2000);
  let f = await saved();
  const sent = calls.worker.slice(n0);
  check(f.state === 'open' && f.lines === JSON.stringify([cloth, { key: 'Wood:c', n: 400, urgent: true, raw: 8000 }]) && sent.filter(a => a === 'todoSalon').length === 1, `créé par un admin sur le Worker (${f.lines}), salon Discord demandé (${sent.join(', ')})`);
  await page.click('[data-tf="urg"]');
  const card = page.locator('#tl-' + f.id);
  check(await card.count() === 1 && await card.locator('.td-urg').count() === 1 && await card.locator('.td-sc.urg').count() === 1, 'todolist dans le filtre « Urgentes », badge et matériau urgent');
  await page.screenshot({ path: path.join(OUT, 'worker-farm-urgent.png') });
  await page.click('[data-tf="all"]');
  await card.locator('[data-to]').click();
  await page.click(`[data-te="${f.id}"]`);
  await page.click('.td-b [data-ek="Wood:c"]');
  const on = await page.isChecked('#tif [name="urgent"]');
  await page.uncheck('#tif [name="urgent"]');
  await page.click('#tif .btn.brass');
  await page.click('#tdsave');
  await page.waitForSelector('.td-b', { state: 'detached', timeout: 5000 });
  f = await saved();
  check(on && f.lines === JSON.stringify([cloth, wood]) && await card.locator('.td-urg').count() === 0, 'retiré avec « Modifier », la ligne redevient celle d’avant');
  if (errors.length) { BAD++; console.log('  erreurs console :', errors.slice(0, 5)); }
});

/* ---------- plans de bunker (gardés dans le navigateur) : Maj + clic ajoute ou retire une pièce, touche 3 : toute la sélection en T3 ;
   Ctrl + A sélectionne tout, Suppr vide le plan, Ctrl + Z le remet ---------- */
await visit(p2, 'vosk', 'fr', { width: 1440, height: 900 }, 'bunker', async (page, calls, errors) => {
  await page.goto(`http://127.0.0.1:${p2}/#/bunker`);
  await page.waitForSelector('#bkc');
  await page.waitForLoadState('networkidle');
  const box = await page.locator('#bkc').boundingBox(), plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('krgg.bk')).plans[0].p);
  const click = async (x, y) => { await page.mouse.click(box.x + box.width / 2 + x * 64, box.y + box.height / 2 + y * 64); await page.waitForTimeout(100); };
  const label = async () => (await page.locator('#bksel b').allInnerTexts()).join(), T3 = s => s.split('_').filter(e => e[1] === '3').length;
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [-3, 0]]) await click(x, y);
  const p = await plan();
  await page.keyboard.press('Escape');
  await page.keyboard.down('Shift');
  for (const [x, y] of [[0, 0], [1, 1], [-3, 0]]) await click(x, y);
  const three = await label();
  await click(1, 1);
  await page.keyboard.up('Shift');
  const two = await label();
  await page.screenshot({ path: path.join(OUT, 'bunker-maj.png') });
  await page.keyboard.press('3');
  const t3 = await plan(), kept = await label();
  await page.keyboard.press('Delete');
  const rest = await plan();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  const multi = three === '3 pièces' && two === '2 pièces' && kept === two && T3(t3) === T3(p) + 2 && t3.split('_').length === 4 && rest.split('_').length === 2 && T3(rest) === T3(p) && await plan() === p;
  console.log((multi ? '✓' : '✗') + ` Plans de bunker : Maj + clic (« ${three} », puis « ${two} »), T3 et Suppr sur la sélection seulement, Ctrl + Z deux fois`);
  await page.keyboard.press('Control+a');
  const sel = await label();
  await page.screenshot({ path: path.join(OUT, 'bunker-tout.png') });
  await page.keyboard.press('Delete');
  const empty = await plan();
  await page.keyboard.press('Control+z');
  const good = p.split('_').length === 4 && sel === '4 pièces' && empty === '' && await plan() === p && !errors.length;
  console.log((good ? '✓' : '✗') + ` Plans de bunker : Ctrl + A (« ${sel} »), Suppr vide le plan, Ctrl + Z le remet`);
  if (!good || !multi) { BAD++; if (errors.length) console.log('  erreurs console :', errors.slice(0, 5)); }
}, []);

/* ---------- barre violette en haut du site : évènement Discord en cours ou dans les 24 h (jamais ceux ajoutés sur le site) ; clic : sa fiche ---------- */
const evTab = G.main.getSheetByName('Evenements'), at = min => new FakeDate(Date.now() + min * 6e4);
const evRow = (id, src, titre, min, fin) => [id, src, titre, '', 'op', at(min), fin ? at(fin) : '', 'ops-vocal', '1', 'scheduled', 3, '', '', '', at(-60), '', 'Kaelen', '', ''];
const evSet = rows => { evTab.rows = [evTab.rows[0], ...rows]; G.S.cache.clear(); };
const SITE_EV = evRow('DE1', 'site', 'Tuto du site', 30), LATE = evRow('D3', 'discord', 'Dans deux jours', 2880);
for (const [lang, vp, name, h, soon, live] of [['fr', { width: 1440, height: 900 }, 'FR PC', 36, 'Dans 1 h', 'En cours'], ['en', { width: 390, height: 844 }, 'EN téléphone', 40, 'In 1h', 'Now'], ['zh', { width: 1024, height: 768 }, '中文 tablette', 36, '1小时', '进行中']]) {
  const see = async (rows, act) => { let r; evSet(rows); await visit(p2, 'vosk', lang, vp, 'barre-' + lang, async (page, calls, errors) => {
    await page.goto(`http://127.0.0.1:${p2}/#/couts`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    r = await page.evaluate(() => { const b = document.getElementById('evb'), s = document.querySelector('.shell').getBoundingClientRect(); return { h: b.offsetHeight, text: b.innerText.replace(/\s+/g, ' ').trim(), fits: s.top === b.offsetHeight && s.bottom === innerHeight && document.documentElement.scrollWidth <= innerWidth }; });
    if (act) r.card = await act(page);
    r.errors = [...errors];
  }, []); return r; };
  const none = await see([SITE_EV, LATE]);
  const one = await see([SITE_EV, evRow('D1', 'discord', 'Op du soir', 90, 240), LATE]);
  const two = await see([evRow('D1', 'discord', 'Op du soir', 90, 240), evRow('D2', 'discord', 'Farm en cours', -20)], async page => {
    await page.click('#evb');
    await page.screenshot({ path: path.join(OUT, `barre-${lang}.png`) });
    const a = await page.innerText('.ev-m h3');
    await page.click('.ev-also .ev-row');
    return [a, await page.innerText('.ev-m h3'), await page.locator('.modal').count()].join(' / ');
  });
  const good = none.h === 0 && one.h === h && one.text.startsWith(soon) && one.text.includes('Op du soir') && two.text.startsWith(live) && two.text.includes('Farm en cours')
    && two.card === 'Farm en cours / Op du soir / 1' && [none, one, two].every(x => x.fits && !x.errors.length);
  console.log((good ? '✓' : '✗') + ` Barre des évènements ${name} : cachée sans évènement Discord dans les 24 h ; « ${one.text} » ; « ${two.text} » ; fiches ouvertes : ${two.card}`);
  if (!good) { BAD++; console.log('  détail :', JSON.stringify({ none, one, two })); }
}
evSet([]);

/* ---------- page Admin : étiquettes Propriétaire et GAME MASTER à côté du nom ---------- */
for (const [lang, vp, name, own] of [['fr', { width: 1440, height: 900 }, 'FR PC', 'Propriétaire'], ['en', { width: 390, height: 844 }, 'EN téléphone', 'Owner'], ['zh', { width: 390, height: 844 }, '中文 téléphone', '所有者']]) {
  await visit(p3, 'mira', lang, vp, 'admin-' + lang, async (page, calls, errors) => {
    await page.goto(`http://127.0.0.1:${p3}/#/admin/foxhole`);
    const rows = page.locator('#adm .ledger tr:has(.mrow)');
    await rows.first().waitFor({ timeout: 5000 });
    await page.waitForLoadState('networkidle');
    const seen = await rows.evaluateAll(l => l.map(tr => tr.querySelector('.mrow b').textContent + ' : ' + [...tr.querySelectorAll('.mrow .tag:not(.old)')].map(x => x.textContent).join(' + ')));
    const want = [`Ari : ${own} + GAME MASTER`, `Mira : ${own}`, 'Kaelen : GAME MASTER'];
    const locked = await rows.evaluateAll(l => l.slice(0, 2).every(tr => !tr.querySelector('select:not([disabled])')));
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#adm .mrow .tag:not(.old)')].every(x => { const r = x.getBoundingClientRect(), c = x.closest('td').getBoundingClientRect(); return r.width > 0 && r.height < 26 && r.left >= c.left && r.right <= c.right + 1; }));
    const good = seen.length > 3 && seen.every((x, i) => (want[i] ? x === want[i] : x.endsWith(' : '))) && locked && fits && !errors.length;
    console.log((good ? '✓' : '✗') + ` Admin ${name} : ${seen.slice(0, 3).join(', ')}, les ${seen.length - 3} autres sans étiquette ; rôle des propriétaires verrouillé : ${locked ? 'oui' : 'non'} ; étiquettes sur une ligne, dans leur case : ${fits ? 'oui' : 'non'}`);
    if (!good) { BAD++; if (errors.length) console.log('  erreurs console :', errors.slice(0, 5)); }
    await rows.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, `admin-${lang}.png`) });
  }, []);
}

await browser.close();
await mf.stop();
console.log(BAD ? `\n${BAD} problème(s) ; captures : ${OUT}` : `\nTout est bon ; captures : ${OUT}`);
process.exit(BAD ? 1 : 0);
