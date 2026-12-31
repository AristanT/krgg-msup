// Banc du site ouvert à toute la guilde, dans Chrome sans interface (30 décembre 2026).
// (1) Vrai site branché sur le vrai Code.gs simulé, Discord simulé (rôles, salons, membres, messages) : connexion, accueil de la guilde, tuiles selon les
// rôles, demande d'un rôle, admin du jeu qui le donne, page qui s'ouvre, grade Foxhole validé, admin du site (type, état et phrase d'un jeu, états créés,
// salon des annonces, compte bloqué), page d'un jeu modifiée, évènement d'un jeu, menu de côté qui ne montre que le jeu ouvert, « KRGG HOME » qui ramène à l'accueil. (2) Démo :
// toutes les pages, trois comptes, trois langues, ordinateur et téléphone : aucune erreur, aucun texte manquant, rien qui dépasse, le menu du bon jeu.
// Lancer : PW=/chemin/vers/node_modules/playwright node worker/test/guilde.mjs   (Chrome : CHROME=/usr/bin/google-chrome ; PARTIE=1 ou 2 : une seule partie)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { clock } from './gas.mjs';
import { USERS, OWNER, LOGI_URL, fetchSync, makeGoogle, codeNew, ROOT } from './common.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'krgg-guilde-test');
fs.mkdirSync(OUT, { recursive: true });
let BAD = 0, OKS = 0;
const J = [['\n1. Le vrai site et le vrai script'], ['\n2. Démo : toutes les pages']];
const ok = (cond, msg, detail, j = 0) => { J[j].push((cond ? '✓ ' : '✗ ') + msg + (cond || detail === undefined ? '' : ' : ' + JSON.stringify(detail).slice(0, 400))); if (cond) OKS++; else BAD++; };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg, a);

/* ---------- Discord simulé ---------- */
const DC = 'https://discord.com/api', G0 = '815567975603109909', GM = '1447590671874658365', OFF = '816614320217260072', CAP = '880541370920620112', ADMIN = '1063679626884436050', MODO = '1447590668083003493', MC = '9001', WOW = '9002', WOFFI = '9004', DUNE = '9006', ARMA = '9010', VOIR = '1024';
const nomDe = id => (Object.values(USERS).find(u => u[1] === 'd:' + id) || [0, 0, { 3001: 'Noa', 3002: 'Mina', 3003: 'Ysolde', 3004: 'Brann' }[id] || 'Nom ' + id])[2];
const D = {
  roles: [[G0, '@everyone', VOIR], [ADMIN, 'Admin', '8'], [MODO, 'Modo', '0'], [GM, 'Foxhole GM ⁂', '0'], [OFF, 'Officer FOX ✬', '0'], [CAP, 'Caporal ◎', '0'], [MC, 'Minecraft', '0'], [WOW, 'WoW Member', '0'], [WOFFI, 'WoW Offi', '0'], [DUNE, 'Dune Awekening', '0'], [ARMA, 'Section Tactique', '0']],
  membres: { [OWNER.slice(2)]: [ADMIN], 1001: [OFF], 1002: [CAP], 1003: [CAP, MC], 1004: [CAP], 1005: [CAP], 3001: [], 3002: [MC], 3003: [WOW, WOFFI], 3004: [MODO] },
  salons: [{ id: '50', name: 'Général', type: 4 }, { id: '54', name: 'annonces', type: 5, parent_id: '50' }, { id: '55', name: 'staff', type: 0, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: VOIR }] },
    { id: '56', name: 'minecraft-news', type: 0, permission_overwrites: [{ id: G0, type: 0, allow: '0', deny: VOIR }, { id: MC, type: 0, allow: VOIR, deny: '0' }] }],
  messages: {
    54: [{ id: '700', type: 0, timestamp: new Date(Date.now() - 36e5).toISOString(), author: { username: 'brann', global_name: 'Brann' }, content: '**Raid WoW mercredi**\nRendez-vous à 20 h 45 <script>alert(1)</script>' }, { id: '699', type: 0, timestamp: new Date(Date.now() - 864e5).toISOString(), author: { username: 'ari' }, content: 'Nouvelle carte Minecraft' }],
    56: [{ id: '800', type: 0, timestamp: new Date(Date.now() - 72e5).toISOString(), author: { username: 'mina' }, content: 'Redémarrage samedi' }]
  }
};
function reseau(url, o, S) {
  if (url === LOGI_URL + '/google' && JSON.parse(o.payload).read === 'discord') {
    const p = JSON.parse(o.payload).path, m = /members\?limit=1000&after=(\d+)$/.exec(p), c = /channels\/(\d+)\/messages/.exec(p);
    const data = m ? Object.entries(D.membres).filter(([id]) => Number(id) > Number(m[1])).sort((a, b) => a[0] - b[0]).map(([id, roles]) => ({ roles, user: { id, username: 'u' + id, global_name: nomDe(id) } })) : D.messages[c[1]];
    return { code: 200, body: data ? { ok: true, data } : { ok: false, error: 'discord_denied' } };
  }
  if (url === DC + '/oauth2/token') { const p = new URLSearchParams(o.payload), n = (/-(\d+)$/.exec(p.get('code') || p.get('refresh_token') || '') || [])[1]; return n ? { code: 200, body: { access_token: 'at-' + n, refresh_token: 'rt-' + n, expires_in: 60 * 86400 } } : { code: 400, body: {} }; }
  const id = (/^Bearer at-(\d+)/.exec(String((o.headers || {}).Authorization || '')) || [])[1], moi = { id, username: 'u' + id, global_name: nomDe(id) };
  if (url === DC + '/v10/users/@me') return { code: 200, body: moi };
  if (url.startsWith(DC + '/v10/users/@me/guilds/')) return D.membres[id] ? { code: 200, body: { nick: '', roles: D.membres[id], joined_at: '2025-01-02T03:04:05Z', user: moi } } : { code: 404, body: {} };
  if (url === DC + `/v10/guilds/${G0}/roles`) return { code: 200, body: D.roles.map(([i, name, permissions], k) => ({ id: i, name, permissions, color: 0xfd8c26, position: k })) };
  if (url === DC + `/v10/guilds/${G0}/channels`) return { code: 200, body: D.salons };
  if (url.startsWith(DC + `/v10/guilds/${G0}/scheduled-events`)) return { code: 200, body: [] };
  return url.startsWith(DC) ? { code: 503, body: '' } : fetchSync(url, o, S);
}
clock.set(Date.now());
const G = makeGoogle(codeNew(), 'G', true, { fetch: reseau });
G.S.props.set('DISCORD_CLIENT_SECRET', 'secret'); G.S.props.set('DISCORD_BOT_TOKEN', 'jeton');
Object.values(USERS).forEach(([, k]) => { if (k.startsWith('d:')) G.S.props.set('dt_' + k.slice(2), JSON.stringify({ a: 'at-' + k.slice(2), r: 'rt-' + k.slice(2), x: Date.now() + 300 * 864e5 })); });
G.main.getSheetByName('Utilisateurs').rows.slice(1).forEach(r => { r[8] = JSON.stringify(D.membres[r[0].slice(2)] || []); });

/* ---------- site servi tel quel ; config.js : script simulé ; connexion Discord et images extérieures simulées ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const appels = [];
let seed = 7;
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/gas') {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      clock.set(Date.now()); const q = JSON.parse(body); appels.push(q.action);
      let out; try { out = G.call(q, ++seed); } catch (e) { out = { ok: false, error: String(e.message || e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
    return;
  }
  if (u === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(`export const CONFIG = { API_URL: '/gas', DISCORD_ID: '1', REDIRECT: 'http://127.0.0.1/', INTEL_URL: '', LOGI_API: '' };\nCONFIG.MOCK = new URLSearchParams(location.search).has('demo');\n`); return; }
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const port = await new Promise(o => srv.listen(0, '127.0.0.1', () => o(srv.address().port))), URL0 = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
// API Foxhole : pas joignable d'ici, sans rapport avec ce banc
const bruit = x => /foxholeservices|ERR_TUNNEL|ERR_FAILED|net::/.test(x);
async function onglet({ session, lang = 'fr', vp = { width: 1440, height: 900 }, url = '' }) {
  const tel = vp.width < 600, c = await browser.newContext({ viewport: vp, isMobile: tel, hasTouch: tel, serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'fr-FR', timezoneId: 'Europe/Paris' }), p = await c.newPage();
  p.erreurs = []; p.setDefaultTimeout(6000);
  p.on('pageerror', e => p.erreurs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !bruit(m.text())) p.erreurs.push(m.text()); });
  await p.route(/foxholeservices/, r => r.abort());
  await p.addInitScript(([s, l]) => { if (l) localStorage.setItem('krgg.lang', l); if (s) localStorage.setItem('krgg.session', s); }, [session, lang]);
  await p.goto(URL0 + url); await p.waitForSelector('.shell, .gate');
  p.va = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(150); };
  p.txt = async s => (await p.innerText(s)).replace(/\s+/g, ' ').trim();
  return p;
}
const tuiles = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.mq-g')].map(e => [/ g-(\w+)/.exec(' ' + e.className)[1], ['open', 'lock', 'soon'].find(k => e.classList.contains(k)) + (e.querySelector('.mq-ask') ? '+' : '')])));
const etiquettes = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.mq-gg .mq-g')].map(e => [/ g-(\w+)/.exec(' ' + e.className)[1], [...e.querySelectorAll('.gtags i')].map(i => i.textContent).join(' ')])));
// lignes du menu affichées, dans l'ordre (menu replié : pareil)
const menu = p => p.$$eval('.nav a, .nav .gh', l => l.filter(a => a.offsetParent).map(a => a.querySelector('span').textContent));
const GUILDE = ['Accueil', 'Évènements', 'Foxhole', 'Minecraft', 'World of Warcraft', 'Elite Dangerous', 'Dune: Awakening', 'ECO', 'Wiki'];
const sids = {};
// connexion par Discord : le code revient dans l'adresse, avec l'état gardé par le site
async function connexion(n, vp) {
  const p = await onglet({ vp });
  await p.evaluate(() => sessionStorage.setItem('krgg.oauth', JSON.stringify({ s: 'etat', h: '', p: 'none' })));
  await p.goto(URL0 + `?code=code-${n}&state=etat`); await p.waitForSelector('.shell, .gate-err:not(:empty), .gate-title.sm');
  sids[n] = await p.evaluate(() => localStorage.getItem('krgg.session'));
  return p;
}

const arret = async e => { BAD++; J[0].push('✗ arrêt : ' + e.message.split('\n').slice(0, 3).join(' ') + ' ' + (String(e.stack).split('\n').find(l => /guilde\.mjs/.test(l)) || '')); for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(OUT, 'arret-' + browser.contexts().indexOf(c) + '.png') }).catch(() => {}); };
async function vrai() {
  let noa = await connexion(3001);
  await noa.waitForSelector('.mq-g');
  eq(await tuiles(noa), { foxhole: 'lock+', minecraft: 'lock+', wow: 'lock+', elite: 'lock+', dune: 'lock+', eco: 'lock+', arma: 'soon', sc: 'soon', gw: 'soon', dofus: 'soon', pz: 'soon' }, 'connexion sans aucun rôle : accueil ouvert, jeux fermés, un bouton pour demander chaque rôle');
  eq(await etiquettes(noa), { foxhole: 'Guilde Ouverte', minecraft: 'Serveur Ouvert', wow: 'Guilde Ouverte', elite: 'Guilde Ouverte', dune: 'Guilde Ouverte', eco: 'Serveur Ouvert', arma: 'Guilde Bientôt', sc: 'Guilde Bientôt', gw: 'Guilde Bientôt', dofus: 'Guilde Bientôt', pz: 'Serveur Bientôt' }, 'étiquettes en bas des images : guilde ou serveur, puis l’état');
  ok(new URL(noa.url()).search === '', 'adresse propre après la connexion');
  eq(await noa.evaluate(() => [document.querySelectorAll('.mo-m').length, document.querySelectorAll('#ngames .nlock').length, !!document.querySelector('#nfox'), !!document.querySelector('#nadm'), document.querySelector('.search') && getComputedStyle(document.querySelector('.search')).display]), [1, 6, false, false, 'none'], 'un seul mode du mot du jour, six jeux fermés dans le menu, ni outils Foxhole ni admin ni recherche');
  await noa.va('#/carte'); await noa.waitForSelector('.gh-lk');
  ok(noa.url().endsWith('#/foxhole') && /régiment/.test(await noa.txt('.gh-lk')), 'outil Foxhole sans accès : page fermée de Foxhole');
  eq(await menu(noa), ['Accueil de la guilde', 'Foxhole', 'Wiki'], 'menu sur une page fermée : ce jeu et le retour à la guilde, rien d’autre');
  await noa.click('.gh-lk [data-role]'); await noa.click('.modal .btn.brass'); await noa.waitForSelector('.gh-lk [data-annule]');
  await noa.click('.gh-lk [data-annule]'); await noa.waitForSelector('.gh-lk [data-role]');
  ok(true, 'grade demandé puis demande annulée sur la page fermée');
  await noa.click('.brand'); await noa.waitForSelector('.mq-hero');
  ok(/#\/accueil$/.test(noa.url()), '« KRGG HOME » en haut ramène à l’accueil de la guilde');
  eq(await menu(noa), GUILDE, 'menu de l’accueil : Accueil, Évènements et tous les jeux');
  await noa.click('.g-minecraft .mq-ask'); await noa.click('.modal .btn.brass'); await noa.waitForSelector('.g-minecraft .mq-soon');
  eq([(await tuiles(noa)).minecraft, await noa.txt('.mq-g.g-minecraft .mq-soon')], ['lock', 'Rôle demandé'], 'rôle demandé depuis la tuile : « Rôle demandé »');

  const brann = await connexion(3004);
  await brann.waitForFunction(() => { const b = document.querySelector('#nadm'); return b && !b.hidden; });
  eq([await brann.txt('#nadm'), (await tuiles(brann)).minecraft], ['2', 'open'], 'modo : pastille d’admin (la demande et le grade de Recrue_42), jeux ouverts');
  await brann.va('#/admin/minecraft'); await brann.waitForSelector('[data-fait]');
  ok(/Noa/.test(await brann.txt('#adask')) && /Minecraft/.test(await brann.txt('#adask .shead')), 'admin du jeu : la demande de Noa, et le rôle à donner');
  await brann.click('[data-fait]'); await brann.waitForSelector('.toast');
  ok(/Discord ne montre pas encore ce rôle/.test(await brann.txt('.toast')) && await brann.locator('[data-fait]').count() === 1, '« Rôle donné » trop tôt : le site le dit, la demande reste');
  D.membres[3001] = [MC];
  await brann.click('[data-fait]'); await brann.waitForFunction(() => !document.querySelector('[data-fait]'));
  ok(await brann.txt('#nadm') === '1', 'rôle donné sur Discord : demande faite, pastille à 1');
  await brann.fill('#adform textarea', 'Adresse : **mc.exemple.fr**\n<img src=x onerror=alert(1)>'); await brann.click('[data-ladd]'); await brann.fill('[data-ln]', 'Carte'); await brann.fill('[data-lh]', 'http://pas-sur');
  await brann.click('#adform [type=submit]'); await brann.waitForTimeout(200);
  ok(/https:\/\//.test(await brann.txt('.toast:last-child')), 'lien sans https refusé');
  await brann.fill('[data-lh]', 'https://exemple.fr/carte'); await brann.selectOption('#adform [name=ann]', '56'); await brann.click('#adform [type=submit]');
  await brann.waitForFunction(() => [...document.querySelectorAll('.toast')].some(x => /Page enregistrée/.test(x.textContent)));
  eq(await brann.$$eval('#adform select option', l => l.map(o => o.textContent)), ['Aucun : bloc caché', '#annonces', '#minecraft-news'], 'salons proposés : ceux que voient tous les joueurs (pas « staff »)');

  await noa.va('#/minecraft'); await noa.waitForSelector('[data-verif]'); await noa.click('[data-verif]'); await noa.waitForSelector('.gh-mb');
  const mc = await noa.evaluate(() => ({ t: document.querySelector('.gh-t').textContent, b: document.querySelector('.gh-t b, .gh-t strong').textContent, img: document.querySelectorAll('.gh-t img').length, l: [...document.querySelectorAll('.box .mq-lkb')].map(a => a.href), ann: document.querySelector('.mq-an b').textContent, m: [...document.querySelectorAll('.gh-mb b')].map(x => x.textContent) }));
  eq([mc.b, mc.img, mc.l, mc.ann, mc.m], ['mc.exemple.fr', 0, ['https://exemple.fr/carte'], 'Redémarrage samedi', ['Mina', 'Mira', 'Noa']], '« J’ai reçu le rôle » : la page Minecraft s’ouvre avec son texte, ses liens, son annonce et ses membres');
  eq(await menu(noa), ['Accueil de la guilde', 'Minecraft', 'Évènements', 'Wiki'], 'menu dans Minecraft : seulement Minecraft');
  await noa.click('#njeu [data-p=events]'); await noa.waitForSelector('.ev-cal');
  eq([noa.url().split('#')[1], await menu(noa), await noa.txt('.nav a.on >> visible=true')], ['/evenements?jeu=minecraft', ['Accueil de la guilde', 'Minecraft', 'Évènements', 'Wiki'], 'Évènements'], 'ses évènements : le menu reste celui de Minecraft');
  await noa.focus('.nback'); await noa.keyboard.press('Enter'); await noa.waitForSelector('.mq-hero');
  eq([await menu(noa), await noa.locator('#ngames a.g-minecraft:not(.nlock)').count(), await noa.evaluate(() => document.activeElement.textContent)], [GUILDE, 1, 'Accueil'], '« Accueil de la guilde » : tous les jeux reviennent, Minecraft ouvert, et le clavier suit');
  await noa.focus('#ngames .g-minecraft'); await noa.keyboard.press('Enter'); await noa.waitForSelector('.gh-mb');
  ok(await noa.evaluate(() => document.activeElement.closest('#njeu') && document.activeElement.textContent) === 'Minecraft', 'jeu ouvert au clavier : on est sur sa ligne du menu');

  await noa.click('.gh-add [data-new]'); await noa.fill('#evf [name=title]', 'Chantier du port'); await noa.click('#evsave');
  await noa.waitForFunction(() => /Chantier du port/.test((document.querySelector('.mq-r') || {}).textContent || ''));
  ok(!/title/.test(noa.url()) && noa.url().endsWith('#/minecraft'), 'évènement ajouté depuis la page du jeu, on y reste');
  await noa.waitForTimeout(300); await noa.va('#/evenements'); await noa.waitForSelector('.ev-row');
  eq(await noa.evaluate(() => [document.querySelector('.ev-row').className.includes('g-minecraft'), [...document.querySelectorAll('.ev-gl button')].map(b => b.textContent)]), [true, ['Toute la guilde', 'Minecraft']], 'calendrier : l’évènement est à la couleur du jeu, filtres : la guilde et ses jeux');

  const kae = await onglet({ session: USERS.kae[0], url: '#/admin' });
  await kae.waitForSelector('#adm .req'); ok(kae.url().endsWith('#/admin/foxhole') && await kae.locator('.ad-tabs').count() === 0, 'officier Foxhole : « Admin » ouvre l’admin de Foxhole, sans page du site');
  const rec = await onglet({ session: USERS.rec[0], url: '#/foxhole' }); await rec.waitForSelector('.gh-lk');
  ok(/valider ton accès/.test(await rec.txt('.gh-lk h3')), 'grade sans validation : la page dit qu’un admin doit encore valider');
  await kae.click('#adm .req .btn.brass'); await kae.waitForFunction(() => !document.querySelector('#adm .req'));
  await rec.click('[data-verif]'); await rec.waitForSelector('#nfox'); await rec.waitForSelector('.view.v-fox .home:not(.ghome)');
  ok(true, 'accès validé par l’officier : l’accueil de Foxhole et ses outils s’ouvrent');
  const fx = await menu(rec);
  ok(['Accueil de la guilde', 'Foxhole', 'Évènements', 'Logistique', 'Facilities', 'Build'].every(x => fx.includes(x)) && !fx.some(x => GUILDE.slice(3, 8).includes(x)), 'menu dans Foxhole : ses outils, aucun autre jeu', fx);
  await rec.click('#njeu [data-p=events]'); await rec.waitForSelector('.ev-cal');
  eq([rec.url().split('#')[1], await menu(rec), await rec.locator('.search').isVisible(), await rec.locator('#warcard .wk').count(), await rec.locator('#warcard .wc-h').count()], ['/evenements?jeu=foxhole', fx, true, 1, 0], 'évènements de Foxhole : même menu, avec la recherche et la guerre');
  await rec.va('#/carte'); await rec.waitForSelector('.view.v-map'); ok(rec.url().endsWith('#/carte'), 'la carte s’ouvre');

  await brann.va('#/admin'); await brann.waitForSelector('.ad-g');
  eq(await brann.evaluate(() => [document.querySelectorAll('.ad-g [data-jeu]').length, [...document.querySelectorAll('.ad-e .gtags')].map(x => x.textContent)]), [11, ['Ouvert', 'Bientôt', 'En pause', 'Fermé', 'Masqué']], 'admin du site : onze jeux à régler, cinq états prêts');
  await brann.click('[data-jeu=foxhole]');
  eq(await brann.evaluate(() => [[...document.querySelectorAll('[name=ade]')].map(i => i.value), document.querySelectorAll('.ad-pk').length]), [['on', 'pause'], 0], 'Foxhole : seulement les états qui laissent entrer le régiment, grades fixes');
  await brann.click('.modal [data-close]');
  await brann.click('[data-jeu=arma]'); await brann.check('[name=adk][value=serveur]'); await brann.check('[name=ade][value=on]'); await brann.fill('#add', 'Opérations <b>du jeudi</b>');
  eq(await brann.evaluate(() => { const g = document.querySelector('.modal .mq-g'); return [g.querySelector('small').textContent, [...g.querySelectorAll('.gtags i')].map(i => i.textContent), [...document.querySelectorAll('[name=ade]+span')].map(x => x.textContent)]; }), ['Opérations <b>du jeudi</b>', ['Serveur', 'Ouvert'], ['Ouvert', 'Bientôt', 'En pause', 'Fermé', 'Masqué']], 'image de l’accueil refaite à chaque choix, noms des états accordés à « serveur »');
  await brann.fill('[data-pk=r] input', 'tact'); await brann.click('[data-pk=r] [data-add]'); await brann.fill('[data-pk=p] input', 'mina'); await brann.waitForTimeout(80);
  const gens = await brann.locator('[data-pk=p] [data-add]').count();
  await brann.click('#adsave'); await brann.waitForFunction(() => !document.querySelector('.modal'));
  eq([gens, await brann.txt('.ad-g.g-arma .gtags'), /Section Tactique/.test(await brann.txt('.ad-g.g-arma'))], [0, 'Serveur Ouvert', true], 'Arma III ouvert avec son rôle ; une personne jamais connectée n’est pas proposée');
  // un état créé depuis la fenêtre d'un jeu : choisi tout de suite
  await brann.click('[data-jeu=gw]'); await brann.click('.modal [data-new]'); await brann.waitForSelector('#adef');
  await brann.click('#adef [type=submit]'); ok(/Donne un nom/.test(await brann.txt('.toast:last-child')) && await brann.locator('#adef').count() === 1, 'état sans nom : refusé');
  await brann.fill('#adef [name=n]', 'Recrutement'); await brann.check('#adef [name=c][value=rose]'); await brann.check('#adef [name=a][value=on]'); await brann.click('#adef [type=submit]'); await brann.waitForFunction(() => !document.querySelector('#adef'));
  eq(await brann.evaluate(() => { const i = document.querySelector('[name=ade]:checked'); return [i.nextElementSibling.textContent, i.nextElementSibling.className, [...document.querySelectorAll('.modal .mq-g .gtags i')].map(x => x.textContent)]; }), ['Recrutement', 'c-rose', ['Guilde', 'Recrutement']], 'état créé depuis un jeu : nom, couleur, et déjà choisi');
  await brann.click('#adsave'); await brann.waitForFunction(() => !document.querySelector('.modal'));
  eq(await brann.$$eval('.ad-e', l => l.map(x => x.textContent.replace(/(Ceux|Les admins).*/, ''))), ['Ouvert7 jeux', 'Bientôt3 jeux', 'En pauseAucun jeu', 'FerméAucun jeu', 'MasquéAucun jeu', 'Recrutement1 jeu'], 'liste des états, et combien de jeux ont chacun');
  await brann.click('.ad-e:last-child'); await brann.waitForSelector('#adef'); eq([await brann.locator('#adef [data-del]').count(), /Guild Wars 3/.test(await brann.txt('#adef .note'))], [0, true], 'état utilisé : pas de bouton « Supprimer », les jeux concernés sont dits'); await brann.click('#adef [data-close]');
  await brann.click('[data-etat=off]'); await brann.click('#adef [data-del]'); await brann.click('.modal .btn.danger:not([data-del])'); await brann.waitForFunction(() => document.querySelectorAll('.ad-e').length === 5);
  ok(!/Fermé/.test(await brann.txt('.ad-es')), 'état supprimé : plus dans la liste');
  await brann.click('[data-jeu=eco]'); await brann.check('[name=ade][value=hid]'); await brann.click('#adsave'); await brann.waitForFunction(() => !document.querySelector('.modal'));
  await brann.selectOption('#adann', '54'); await brann.waitForFunction(() => /Raid WoW mercredi/.test(document.querySelector('#adsb').textContent));
  await brann.va('#/accueil'); await brann.waitForSelector('.mq-an');
  eq(await brann.evaluate(() => [[...document.querySelectorAll('.mq-an>a')].map(a => a.className + ':' + a.querySelector('b').textContent), document.querySelector('.mq-an p').textContent, document.querySelectorAll('.mq-an script').length]), [['g-wow:Raid WoW mercredi', 'g-minecraft:Nouvelle carte Minecraft'], 'Rendez-vous à 20 h 45 <script>alert(1)</script>', 0], 'annonces Discord sur l’accueil, chacune à la couleur de son jeu, texte inoffensif');
  ok((await tuiles(brann)).arma === 'open', 'tuile Arma III ouverte');
  await noa.reload(); await noa.va('#/accueil'); await noa.waitForSelector('.mq-an');
  await noa.waitForFunction(() => !document.querySelector('.mq-gg .g-eco'));
  eq([await etiquettes(noa), (await tuiles(noa)).gw, (await menu(noa)).includes('ECO'), await noa.txt('.mq-g.g-arma small')], [{ foxhole: 'Guilde Ouverte', minecraft: 'Serveur Ouvert', wow: 'Guilde Ouverte', elite: 'Guilde Ouverte', dune: 'Guilde Ouverte', arma: 'Serveur Ouvert', gw: 'Guilde Recrutement', sc: 'Guilde Bientôt', dofus: 'Guilde Bientôt', pz: 'Serveur Bientôt' }, 'lock+', false, 'Opérations <b>du jeudi</b>'], 'chez un membre : états et phrase à jour, jeux ouverts en premier, ECO masqué partout, rôle à demander pour Guild Wars 3');
  await brann.va('#/eco'); await brann.waitForSelector('.gh-prep'); ok(/Masqué/.test(await brann.txt('.gh-prep')), 'jeu masqué : son admin garde sa page, qui dit pourquoi personne ne la voit');
  await brann.va('#/admin'); await brann.waitForSelector('.ad-us'); await brann.fill('#adfind', 'noa');
  eq(await brann.locator('.ad-us li').count(), 1, 'recherche d’un compte');
  await brann.click('[data-bloque]'); await brann.click('.modal .btn.danger'); await brann.waitForSelector('.ad-us li.off');
  await noa.reload(); await noa.waitForSelector('#dlogin'); await noa.context().close(); noa = await connexion(3001);
  ok(/Accès refusé/.test(await noa.txt('#app')) && await noa.locator('.shell').count() === 0, 'compte bloqué : déconnecté, puis refusé à la connexion, même à l’accueil', await noa.txt('#app')); await noa.context().close();
  await brann.click('[data-bloque]'); await brann.waitForSelector('.ad-us li:not(.off)'); noa = await connexion(3001); await noa.waitForSelector('.mq-g'); ok((await tuiles(noa)).minecraft === 'open', 'compte débloqué : il rentre, avec ses rôles');
  await brann.va('#/admin?bf=1'); await brann.waitForSelector('#adm'); ok(/#\/admin\/foxhole\?bf=1$/.test(brann.url()), 'ancien lien de l’admin : il mène à l’admin de Foxhole');
  const ys = await connexion(3003, { width: 390, height: 844 }); await ys.waitForSelector('.mq-g'); await ys.va('#/admin'); await ys.waitForSelector('#adform');
  ok(ys.url().endsWith('#/admin/wow'), 'admin d’un seul jeu, sur téléphone : « Admin » ouvre la page de ce jeu');
  await ys.click('.tb-home'); await ys.waitForSelector('.mq-hero'); ok(true, 'téléphone : le logo en haut ramène à l’accueil de la guilde');
  for (const [n, p] of Object.entries({ noa, brann, kae, rec, ys })) { ok(!p.erreurs.length, `aucune erreur dans la console (${n})`, p.erreurs); await p.screenshot({ path: path.join(OUT, n + '.png') }); }
  for (const p of [noa, brann, kae, rec, ys]) await p.context().close();

}
async function demo() {
  // jeu d'une adresse : le menu ne montre que lui ('' : tous)
  const COURT = { 'star-citizen': 'sc', 'guild-wars': 'gw', 'project-zomboid': 'pz' }, slug = h => (/^#\/(?:admin\/)?(minecraft|wow|elite|dune|eco|dofus|star-citizen|guild-wars|project-zomboid)/.exec(h) || [])[1] || (/jeu=(\w+)/.exec(h) || [])[1] || '';
  const jeu = h => (/^#\/(foxhole|stock|todo|statistiques|couts|commandes|engine-room|admin\/foxhole)/.test(h) ? 'foxhole' : COURT[slug(h)] || slug(h));
  const PAGES = ['#/accueil', '#/foxhole', '#/minecraft', '#/wow', '#/elite', '#/dune', '#/eco', '#/star-citizen', '#/guild-wars', '#/dofus', '#/project-zomboid', '#/evenements', '#/evenements?jeu=foxhole', '#/evenements?jeu=dune', '#/admin', '#/admin/foxhole', '#/admin/minecraft', '#/admin/dofus', '#/stock', '#/todo', '#/statistiques', '#/couts', '#/commandes', '#/engine-room'];
  const jobs = [['', 'fr', 1440], ['', 'en', 390], ['', 'zh', 1024], ['=member', 'fr', 390], ['=member', 'zh', 1440], ['=new', 'en', 1440], ['=new', 'fr', 390]];
  const faire = async ([qui, lang, w]) => {
    const p = await onglet({ lang, vp: { width: w, height: w < 600 ? 844 : 900 }, url: '?demo' + qui }), pb = [];
    for (const h of PAGES) {
      await p.va(h); await p.waitForTimeout(120);
      const r = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, v: (() => { const v = document.querySelector('#view'); return v.scrollWidth - v.clientWidth; })(), cles: [...document.querySelectorAll('body *')].filter(e => !e.children.length && /^(gd|ad|jx|ev|nav|mo|login|role|home|admin|err)\.[\w.]+$/.test(e.textContent.trim())).map(e => e.textContent.trim()), und: /undefined|NaN|\[object/.test(document.querySelector('.shell').innerText), vide: !document.querySelector('#view').innerText.trim(), h: location.hash, jeux: [...document.querySelectorAll('.nav a[data-p=game]')].filter(a => !a.closest('[hidden]')).map(a => /g-(\w+)/.exec(a.className)[1]), outils: !!document.querySelector('#nfox:not([hidden])') }));
      const j = jeu(r.h), bon = j ? r.jeux.join() === j : r.jeux.length === 6;
      if (r.x > 0 || r.v > 1 || r.cles.length || r.und || r.vide || !bon || r.outils !== (j === 'foxhole' && qui !== '=new')) pb.push([h, r]);
    }
    ok(!pb.length && !p.erreurs.length, `démo${qui || ' (admin)'}, ${lang}, ${w} px : ${PAGES.length} pages`, [pb, p.erreurs], 1);
    await p.context().close();
  };
  const q = [...jobs]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await faire(q.shift()); }));
}
// les deux parties ne dépendent pas l'une de l'autre : en même temps
const partie = process.env.PARTIE;
await Promise.all([partie !== '2' && vrai().catch(arret), partie !== '1' && demo().catch(arret)]);
J.forEach(l => console.log(l.join('\n')));
await browser.close(); srv.close();
console.log(BAD ? `\n${BAD} problème(s), ${OKS} vérifications passées ; captures : ${OUT}` : `\nTout est bon : ${OKS} vérifications ; captures : ${OUT}`);
process.exit(BAD ? 1 : 0);
