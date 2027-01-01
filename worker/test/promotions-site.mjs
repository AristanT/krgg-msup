// Banc de test : la vraie page Promotions dans Chrome sans interface, branchée comme en ligne sur le Worker (workerd, vraie base D1 locale) et
// sur Code.gs actuel ; Discord (API et gateway) simulé, avec sa hiérarchie des rôles. Lecture des membres au Cron, puis au clic : droits du
// bot donnés puis vérifiés, un nouveau passé Caporal, annulé, puis deux d'un coup ; proposer à tout un salon vocal et à un joueur cherché ;
// un 2e officier sur téléphone ajoute sa raison ; réunion, annonce, rôles et pseudos changés sur Discord, pseudo à changer à la main, journal,
// fiche ; photos Discord par le Worker, « Proposé 2 fois », mode d'emploi ; page d'un simple membre. Aucune erreur dans la console, tous les appels prom* vont au Worker, aucun identifiant Discord ne sort.
// Lancer : PW=/chemin/vers/node_modules/playwright-core node worker/test/promotions-site.mjs   (Chrome : CHROME=/usr/bin/google-chrome ; OUT=dossier des captures)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { clock } from './gas.mjs';
import { USERS, makeGoogle, codeNew, ROOT, KEY, warApi, WAR } from './common.mjs';
import { start } from './miniflare.mjs';
import { RANK_IDS } from '../src/medailles.js';
import { nomL } from '../../js/promcalc.js';

const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
const { WebSocketServer } = createRequire(createRequire(path.join(ROOT, 'worker/package.json')).resolve('miniflare'))('ws');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'krgg-promotions-site'); fs.mkdirSync(OUT, { recursive: true });
const APP = '1580670637133795526', GUILD = '815567975603109909';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let ok = 0; const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };

/* ---------- Discord, script Google et site : un seul petit serveur ---------- */
clock.set(Date.now());
const G = makeGoogle(codeNew(), 'G'), DS = { msgs: [], bot: ['11'], faits: [], emo: [] };
const ROLES = [{ id: GUILD, name: '@everyone', position: 0, permissions: '3072' }, { id: '11', name: 'bot', position: 4, permissions: '0' }, { id: '77', name: 'KRGG HOME', position: 20, permissions: '402653184' }, { id: '55', name: 'Colonel', position: 24, permissions: '0' },
  ...RANK_IDS.map((id, k) => ({ id, name: nomL(k), position: k < 2 ? 31 - k : 18 - k, permissions: '0', color: 3066993 }))], pos = id => ROLES.find(r => r.id === id).position, haut = l => Math.max(0, ...l.map(pos));
const PERDUE = 'c3'.repeat(16), PHOTOS = { 1001: 'b2'.repeat(16), 1003: PERDUE, [USERS.ari[1].slice(2)]: 'a1'.repeat(16) };   // PERDUE : photo que Discord n'a plus
const mb = (id, nick, ...roles) => ({ user: { id, username: 'u' + id, global_name: null }, nick, roles, joined_at: '2026-05-01T10:00:00.123000+00:00', avatar: PHOTOS[id] || null });
const MEMBRES = [mb('1001', '✬ Kaelen', RANK_IDS[1]), mb('1002', '◎ Vosk', RANK_IDS[7]), mb('1003', '⊙ Mira', RANK_IDS[8]), mb('1010', '⊟ Isolde', RANK_IDS[5], '55'), ...Array.from({ length: 24 }, (_, k) => mb(String(2000 + k), `⊙ Joueur ${k}`, RANK_IDS[8])), mb(USERS.ari[1].slice(2), '⁂ Ari', RANK_IDS[0])];
const SALONS = [{ id: '9', name: 'FOXHOLE', type: 4, position: 1 }, { id: '90', name: 'annonces', type: 5, position: 0, parent_id: '9' }, { id: '91', name: 'général', type: 0, position: 1, parent_id: '9' }, { id: '501', name: 'Op 1', type: 2, position: 2 }].map(c => ({ parent_id: null, permission_overwrites: [], ...c }));
const lui = id => MEMBRES.find(m => m.user.id === id), vu = id => `${lui(id).nick} ${RANK_IDS.findIndex(r => lui(id).roles.includes(r))}`;
// changement d'un membre par le bot : mêmes refus que Discord
function change(id, body) {
  const g = lui(id), b = haut(DS.bot), non = [{ message: 'Missing Permissions', code: 50013 }, 403];
  if (!DS.bot.includes('77')) return non;
  if (body.roles && [...body.roles.filter(r => !g.roles.includes(r)), ...g.roles.filter(r => !body.roles.includes(r))].some(r => pos(r) >= b)) return non;
  if ('nick' in body && haut(g.roles) >= b) return non;
  Object.assign(g, body); DS.faits.push(id); return [g];
}
let mf = null, port = 0;
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }, send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(o)); };
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (u === '/gas') { clock.set(Date.now()); let o; try { o = G.call(JSON.parse(b), 7); } catch (e) { o = { ok: false, error: String(e.message || e) }; } return send(o); }
    if (u.startsWith('/war/')) { const r = warApi(WAR + u.slice(4)); return send(r || {}, r ? 200 : 502); }
    if (u.startsWith('/api/v10')) {
      const p = u.slice(8), q = new URL(req.url, 'http://x').searchParams;
      if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
      if (p === `/applications/${APP}/emojis`) { if (req.method === 'GET') return send({ items: DS.emo }); const e = { id: String(8000 + DS.emo.length), name: JSON.parse(b).name }; DS.emo.push(e); return send(e, 201); }
      if (p === `/guilds/${GUILD}/members/${APP}`) return send({ roles: DS.bot });
      if (p === `/guilds/${GUILD}/roles`) return send(ROLES);
      if (p === `/guilds/${GUILD}/channels`) return send(SALONS);
      if (p === `/guilds/${GUILD}/members`) return send([...MEMBRES].sort((x, y) => (BigInt(x.user.id) < BigInt(y.user.id) ? -1 : 1)).filter(m => BigInt(m.user.id) > BigInt(q.get('after') || 0)).slice(0, Number(q.get('limit'))));
      let m = new RegExp(`^/guilds/${GUILD}/members/(\\d+)$`).exec(p); if (m && lui(m[1])) return req.method === 'GET' ? send(lui(m[1])) : send(...change(m[1], JSON.parse(b)));
      if (p === '/channels/501') return send(SALONS[3]);
      m = /^\/channels\/(\d+)\/messages/.exec(p); if (m && req.method !== 'GET') { DS.msgs.push([req.method, m[1], b ? JSON.parse(b) : null]); return send({ id: '7700' }); }
      return send({ message: 'inattendu ' + req.method + ' ' + p }, 400);
    }
    if (u.startsWith('/cdn/')) { if (u.includes(PERDUE)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/webp' }); return fs.createReadStream(path.join(ROOT, 'img/krgg-logo-96.webp')).pipe(res); }
    if (u === '/' || u === '/index.html') {   // politique CSP gardée, photos comprises : l'adresse du Worker en ligne devient celle du banc
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replaceAll('https://krgg-api.corentin210698c.workers.dev', new URL(mf.url).origin));
    }
    if (u === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`export const CONFIG = { API_URL: '/gas', DISCORD_ID: '1', REDIRECT: '/', INTEL_URL: '', LOGI_API: '${mf.url}/', MOCK: false };\n`); }
    const f = path.join(ROOT, u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
});
new WebSocketServer({ server: srv }).on('connection', ws => {
  ws.on('message', () => { ws.send(JSON.stringify({ t: 'READY', s: 1, op: 0, d: { guilds: [{ id: GUILD, unavailable: true }] } }));
    ws.send(JSON.stringify({ t: 'GUILD_CREATE', s: 2, op: 0, d: { id: GUILD, name: 'KRGG', channels: SALONS, members: MEMBRES.slice(0, 6), voice_states: ['1002', '1003', '2000', '2001'].map(id => ({ user_id: id, channel_id: '501' })) } })); });
  ws.send(JSON.stringify({ t: null, s: null, op: 10, d: { heartbeat_interval: 41250 } }));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
const base = `http://127.0.0.1:${port}`;
mf = await start({ KEY, script: base + '/gas', war: base + '/war', vars: { DISCORD_BOT_TOKEN: 'jeton', DISCORD_API: base + '/api/v10', DISCORD_GATEWAY: base + '/gw', DISCORD_CDN: base + '/cdn', SITE_URL: base + '/', MEDAILLES: 'oui' } });
const cron = () => mf.raw('/__cron', 'POST', '', 0, Date.now()), ping = async () => JSON.parse(await mf.raw('/ping', 'GET')).data;

/* ---------- une fenêtre du site ---------- */
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function fenetre(qui, vp, tel = false) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: tel, hasTouch: tel, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await ctx.addInitScript(s => { localStorage.setItem('krgg.session', s); localStorage.setItem('krgg.lang', 'fr'); }, USERS[qui][0]);
  await ctx.route(WAR.replace('/api', '/**'), r => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(), err = [], vers = { worker: [], google: [] }, lus = [];
  p.on('console', m => { if (m.type() === 'error' && !/war-service|503|Failed to load resource/.test(m.text())) err.push(m.text()); });
  p.on('pageerror', e => err.push(String(e)));
  p.on('request', r => { if (r.method() !== 'POST') return; let a = '?'; try { a = JSON.parse(r.postData()).action; } catch (e) { /* illisible */ } (r.url().startsWith(mf.url) ? vers.worker : vers.google).push(a); });
  p.on('response', async r => { if (r.url().startsWith(mf.url) && r.request().method() === 'POST') lus.push(await r.text().catch(() => '')); });
  const att = async (f, quoi) => { for (let i = 0; i < 80; i++) { if (await f().catch(() => false)) return; await p.waitForTimeout(100); } await p.screenshot({ path: path.join(OUT, 'echec.png') }); assert.fail(`${qui} : ${quoi} | page : ${(await p.locator('#view').innerText()).slice(0, 900)} | ${err.join(' ; ')}`); };
  const txt = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ')), a = (s, m) => att(async () => (await txt(s)).includes(m), `« ${m} » attendu dans ${s}`);
  return { p, att, txt, a, n: s => p.locator(s).count(), clic: (s, i = 0) => p.locator(s).nth(i).click(), va: h => p.goto(`${base}/${h}`), photo: n => p.screenshot({ path: path.join(OUT, n + '.png') }),
    ligne: (n, s = '') => p.locator('.md-t tbody tr', { hasText: n }).locator(s || 'td').first(),
    fin: async () => { assert.deepEqual(err, [], qui + ' : erreurs dans la console'); assert.deepEqual(vers.google.filter(x => /^prom/.test(x)), [], 'appel prom* vers Google'); lus.forEach(x => assert.ok(!/"d:|882630896421863524|"100[123]"|"20\d\d"/.test(x), 'identifiant Discord : ' + x.slice(0, 200))); await ctx.close(); return { appels: vers.worker.filter(x => /^prom/.test(x)), lus: lus.join('\n') }; } };
}
try {
  for (let i = 0; i < 4; i++) await cron();
  const s0 = (await ping()).salon; assert.equal(s0.med.members, MEMBRES.length); assert.ok(s0.prom);
  step(`${s0.med.members} membres et leurs grades lus par le Cron`);

  const A = await fenetre('ari', { width: 1440, height: 900 });
  await A.va('#/promotions'); await A.a('[data-part=bot]', 'pas encore le droit'); assert.match(await A.p.locator('.pm-bot a').getAttribute('href'), /oauth2\/authorize\?client_id=1&.*permissions=402653184&guild_id=815567975603109909/); await A.photo('1-sans-droits');
  for (const t of ['Nouveaux', 'Proposer une promotion', 'Ouvrir la réunion', '/setpromotion joueur', '/setpromotion player', '/setpromotion vocal', '/setpromotion voice']) await A.a('.md-aide', t);
  await A.clic('.md-aide [data-a=aide]'); await A.att(async () => await A.n('.md-aide') === 0, 'mode d’emploi fermé');
  await A.va('#/promotions/nouveaux'); await A.a('[data-part=titre]', '25 nouveaux'); assert.equal(await A.n('.md-aide'), 0); assert.ok(await A.p.locator('[data-a=passe]').first().isDisabled(), 'pas de promotion sans les droits');
  DS.bot = ['11', '77']; await A.clic('[data-a=verifie]'); await A.att(async () => await A.n('.pm-bot') === 0, 'panneau des droits parti'); assert.ok(await A.p.locator('[data-a=passe]').first().isEnabled());
  step('bot sans droits : panneau avec le lien, boutons fermés ; droits donnés puis « Vérifier » : tout s’ouvre');

  await A.clic('[data-a=nf][data-v=voc]'); await A.att(async () => await A.n('.md-t tbody tr') === 3, '3 nouveaux en vocal'); await A.photo('2-nouveaux');
  await A.ligne('Joueur 0', '[data-a=passe]').click(); await A.a('.md-fait', 'Joueur 0 passe Caporal'); assert.equal(vu('2000'), '◎ Joueur 0 7'); await A.photo('3-un-clic');
  await A.clic('[data-a=defait]'); await A.a('[data-part=titre]', '25 nouveaux'); await A.att(async () => vu('2000') === '⊙ Joueur 0 8', 'rôle et pseudo remis sur Discord');
  for (const n of ['Joueur 0', 'Joueur 1']) await A.ligne(n, '[data-i=sel]').click(); await A.a('.md-bar', '2 choisis'); await A.clic('[data-a=passeN]'); await A.a('.md-fait', 'Joueur 0 et Joueur 1 passent Caporal'); await A.a('[data-part=titre]', '23 nouveaux');
  assert.deepEqual(['2000', '2001'].map(vu), ['◎ Joueur 0 7', '◎ Joueur 1 7']);
  step('un nouveau passé Caporal d’un clic puis annulé, deux d’un coup : rôle et symbole changés sur Discord');

  await A.va('#/promotions/proposer'); await A.a('[data-part=voix]', 'Op 1'); await A.clic('[data-a=salon]'); for (const j of ['Mira', 'Vosk', 'Joueur 0', 'Joueur 1']) await A.a('[data-part=matrice]', j);
  await A.p.fill('[data-i=pq]', 'isol'); await A.clic('[data-a=met]'); await A.a('[data-part=matrice]', 'Isolde'); await A.p.fill('[data-i=why]', 'Op du soir'); await A.photo('4-proposer'); await A.a('.md-bar', '5 propositions'); await A.clic('[data-a=envoie]'); await A.a('.md-fait', '5 propositions');
  await A.va('#/promotions'); await A.att(async () => await A.n('.md-t tbody tr') === 5, '5 propositions'); await A.photo('5-propositions'); assert.equal(vu('1003'), '⊙ Mira 8', 'rien sur Discord avant la réunion');
  step('proposer à tout un salon vocal et à un joueur cherché : 5 propositions, rien ne change sur Discord');

  const K = await fenetre('kae', { width: 390, height: 844 }, true);
  await K.va('#/promotions'); await K.a('#view', 'Mira'); await K.photo('6-tel'); await K.p.fill('[data-i=q]', 'mira'); await K.att(async () => await K.n('[data-a=modif]') === 1, 'Mira seule'); await K.clic('[data-a=modif]'); await K.a('#view', 'Pourquoi'); await K.p.fill('[data-i=why]', 'Tient la ligne'); await K.photo('7-tel-raison'); await K.clic('[data-a=envoie]');
  await K.att(async () => (await mf.query("SELECT COUNT(*) AS n FROM prom_props WHERE reason = 'Tient la ligne'"))[0].n === 1, 'raison du 2e officier dans D1'); await K.va('#/promotions'); await K.a('#view', 'Tient la ligne');
  const K1 = await K.fin(); assert.ok(K1.appels.includes('promProp'));
  step('2e officier sur téléphone : recherche, sa raison ajoutée à la proposition');

  await A.va('#/promotions/reunion'); await A.att(async () => await A.n('.md-t tbody tr') === 5, '5 lignes à la réunion'); await A.a('#view', 'Tient la ligne'); await A.a('.md-fois', 'Proposé 2 fois'); assert.equal(await A.n('.md-fois'), 1);
  await A.att(async () => { const l = await A.p.evaluate(() => [...document.querySelectorAll('.md-ph')].map(i => i.naturalWidth)); return l.length === 6 && l.every(x => x > 0); }, 'photos des officiers'); assert.equal(await A.ligne('Mira', '.md-av').evaluate(e => e.innerHTML), 'M', 'photo perdue : sa lettre');
  await A.ligne('Joueur 1', '[data-a=non]').click(); await A.a('[data-part=bilan]', '1 promotion décidée sur 5'); await A.clic('[data-a=tout]'); await A.a('[data-part=bilan]', '5 promotions décidées sur 5'); await A.photo('8-reunion');
  await A.att(async () => (await mf.query("SELECT COUNT(DISTINCT pid) AS n FROM prom_props WHERE state = 'yes'"))[0].n === 4, '4 accords dans D1');
  step('réunion : 4 acceptées, 1 refusée, enregistrées dans D1');

  const avant = DS.faits.length; await A.va('#/promotions/annonce'); await A.a('[data-part=apercu]', 'Mira'); await A.a('#view', 'annonces'); await A.photo('9-annonce'); assert.equal(DS.faits.length, avant);
  await A.clic('[data-a=annonce]'); await A.p.locator('.modal .btn:not(.ghost)').last().click(); await A.a('.md-fait', 'Annonce envoyée, 4 rôles changés'); await A.photo('10-envoyee');
  const [x0] = DS.msgs, envoi = JSON.stringify(DS.msgs); assert.deepEqual([x0[0], x0[1]], ['POST', '90']); assert.match(envoi, /<@1003>/); assert.match(envoi, /<@2000>/); assert.match(envoi, /guerre 143/); assert.ok(!/<@&|@everyone/.test(x0[2].content || ''), 'mention de tous'); assert.ok(!envoi.includes('Tient la ligne'), 'raison dans l’annonce');
  assert.deepEqual(['1002', '1003', '1010', '2000', '2001'].map(vu), ['◉ Vosk 6', '◎ Mira 7', '⊟ Isolde 4', '◉ Joueur 0 6', '◎ Joueur 1 7'], 'rôles et symboles ; Isolde : pseudo refusé au bot'); assert.ok(lui('1010').roles.includes('55'), 'autres rôles gardés');
  assert.equal((await mf.query("SELECT COUNT(*) AS n FROM prom_props WHERE state IN ('wait', 'yes', 'no')"))[0].n, 0, 'réunion close');
  step(`annonce postée dans #annonces (${DS.msgs.length} appel(s) à Discord), 4 rôles et 3 pseudos changés, 1 pseudo refusé par Discord`);

  await A.va('#/promotions/nouveaux'); await A.a('[data-part=titre]', '22 nouveaux'); await A.a('[data-part=main]', 'Isolde (≡)'); await A.photo('11-a-la-main');
  await A.va('#/promotions/journal'); for (const t of ['a proposé', 'a annoncé', 'a promu tout de suite']) await A.a('[data-part=liste]', t); await A.photo('12-journal');
  await A.va('#/promotions/membres'); await A.p.fill('[data-i=mq]', 'mira'); await A.att(async () => await A.n('.md-t tbody tr') === 1, 'Mira seule'); await A.clic('.md-t tbody a'); await A.a('[data-part=tete]', 'Mira'); await A.a('[data-part=histo]', 'Passé Caporal'); await A.a('[data-part=histo]', 'Ari, réunion de la guerre 143'); await A.photo('13-fiche');
  step('pseudo à changer à la main signalé, journal, membres, fiche avec l’historique');
  const A1 = (await A.fin()).appels; for (const x of ['promList', 'promDroits', 'promVoix', 'promNow', 'promUndo', 'promProp', 'promVote', 'promSalons', 'promAnn', 'promLog', 'promFiche']) assert.ok(A1.includes(x), x + ' jamais appelé');

  const V = await fenetre('mira', { width: 1280, height: 800 });
  await V.va('#/promotions'); await V.a('#view', 'Mira'); await V.a('[data-part=parcours]', 'Grade actuel'); await V.a('[data-part=histo]', 'Passé Caporal'); await V.photo('14-membre'); assert.equal(await V.n('.md-tabs'), 0); assert.equal(await V.n('.md-aide, .md-ai'), 0, 'mode d’emploi des officiers chez un membre'); assert.equal(await V.n('#pmnew'), 0);
  await V.va('#/promotions/journal'); await V.p.waitForTimeout(600); assert.equal(await V.n('.md-tabs'), 0); await V.va('#/medailles'); await V.a('#view', 'Mira');
  const V1 = await V.fin(); assert.deepEqual([...new Set(V1.appels)], ['promMine']); const mien = V1.lus.split('\n').filter(x => x.includes('"t0"')).join(''); assert.ok(mien && !/Tient la ligne|Op du soir|Kaelen/.test(mien), 'raison ou officier montré au membre');
  step('simple membre : sa fiche seule, sans raison ni officier, un seul appel (promMine)');
  console.log(ok + ' étapes, 0 échec ; captures : ' + OUT);
} finally { await browser.close(); await mf.stop(); srv.closeAllConnections(); srv.close(); }
process.exit(0);
