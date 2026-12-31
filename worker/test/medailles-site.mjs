// Banc de test : la vraie page Médailles dans Chrome sans interface, branchée comme en ligne sur le Worker (workerd, vraie base D1 locale) et
// sur Code.gs actuel ; Discord (API et gateway) simulé. Reprise du wiki, lecture des membres au Cron, puis au clic : proposer à tout un salon
// vocal, raison changée par un 2e officier sur téléphone, réunion, annonce, journal, fiche, retrait annulé ; page d'un simple membre.
// Aucune erreur dans la console, tous les appels med* vont au Worker, aucun identifiant Discord ne sort.
// Lancer : PW=/chemin/vers/node_modules/playwright-core node worker/test/medailles-site.mjs   (Chrome : CHROME=/usr/bin/google-chrome ; OUT=dossier des captures)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { clock } from './gas.mjs';
import { USERS, makeGoogle, codeNew, ROOT, KEY, warApi, WAR } from './common.mjs';
import { start } from './miniflare.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright-core');
const { WebSocketServer } = createRequire(createRequire(path.join(ROOT, 'worker/package.json')).resolve('miniflare'))('ws');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'krgg-medailles-site'); fs.mkdirSync(OUT, { recursive: true });
const APP = '1580670637133795526', GUILD = '815567975603109909', J = 864e5, RANGS = ['1447590671874658365', '816614320217260072', '880541370920620112', '844969020418687017'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let ok = 0; const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };

/* ---------- Discord, script Google et site : un seul petit serveur ---------- */
clock.set(Date.now());
const G = makeGoogle(codeNew(), 'G'), DS = { msgs: [], lots: 0 };
const mb = (id, nick, roles) => ({ user: { id, username: 'u' + id, global_name: null }, nick, roles, joined_at: '2024-05-01T10:00:00.123000+00:00', avatar: null });
const MEMBRES = [mb('1001', '✬ Kaelen', [RANGS[1]]), mb('1002', '◎ Vosk', [RANGS[2]]), mb('1003', '⊙ Mira', [RANGS[3]]), ...Array.from({ length: 24 }, (_, k) => mb(String(2000 + k), `⊙ Joueur ${k}`, [RANGS[3]])), mb(USERS.ari[1].slice(2), '⁂ Ari', [RANGS[0]])];
const SALONS = [{ id: '9', name: 'FOXHOLE', type: 4, position: 1 }, { id: '90', name: 'annonces', type: 5, position: 0, parent_id: '9' }, { id: '91', name: 'général', type: 0, position: 1, parent_id: '9' }, { id: '501', name: 'Op 1', type: 2, position: 2 }].map(c => ({ parent_id: null, permission_overwrites: [], ...c }));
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
      const p = u.slice(8);
      if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
      if (p === `/applications/${APP}/emojis`) return send({ items: [] });
      if (p === `/guilds/${GUILD}/members/${APP}`) return send({ roles: [] });
      if (p === `/guilds/${GUILD}/roles`) return send([{ id: GUILD, name: '@everyone', permissions: '3072' }, { id: RANGS[0], name: 'Foxhole GM ⁂', color: 15844367, permissions: '0' }, { id: RANGS[1], name: 'Officer FOX ✬', color: 10181046, permissions: '0' }, { id: RANGS[2], name: 'Caporal ◎', color: 3066993, permissions: '0' }, { id: RANGS[3], name: '1er classe ⊙', color: 9807270, permissions: '0' }]);
      if (p === `/guilds/${GUILD}/channels`) return send(SALONS);
      if (p === `/guilds/${GUILD}/members`) { const q = new URL(req.url, 'http://x').searchParams; return send([...MEMBRES].sort((x, y) => (BigInt(x.user.id) < BigInt(y.user.id) ? -1 : 1)).filter(m => BigInt(m.user.id) > BigInt(q.get('after') || 0)).slice(0, Number(q.get('limit')))); }
      if (p === '/channels/501') return send(SALONS[3]);
      const m = /^\/channels\/(\d+)\/messages/.exec(p); if (m && req.method !== 'GET') { DS.msgs.push([req.method, m[1], b ? JSON.parse(b) : null]); return send({ id: '77' }); }
      return send({ message: 'inattendu ' + p }, 400);
    }
    if (u === '/' || u === '/index.html') {   // politique CSP gardée : seules les deux adresses locales sont ajoutées
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace("connect-src 'self'", `connect-src 'self' ${new URL(mf.url).origin}`));
    }
    if (u === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`export const CONFIG = { API_URL: '/gas', DISCORD_ID: '1', REDIRECT: '/', INTEL_URL: '', LOGI_API: '${mf.url}/', MOCK: false };\n`); }
    const f = path.join(ROOT, u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
});
new WebSocketServer({ server: srv }).on('connection', ws => {
  ws.on('message', () => { ws.send(JSON.stringify({ t: 'READY', s: 1, op: 0, d: { guilds: [{ id: GUILD, unavailable: true }] } }));
    ws.send(JSON.stringify({ t: 'GUILD_CREATE', s: 2, op: 0, d: { id: GUILD, name: 'KRGG', channels: SALONS, members: MEMBRES.slice(0, 5), voice_states: ['1002', '1003', '2000'].map(id => ({ user_id: id, channel_id: '501' })) } })); });
  ws.send(JSON.stringify({ t: null, s: null, op: 10, d: { heartbeat_interval: 41250 } }));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
const base = `http://127.0.0.1:${port}`, WK = crypto.generateKeyPairSync('ed25519');
mf = await start({ KEY, script: base + '/gas', war: base + '/war', vars: { DISCORD_BOT_TOKEN: 'jeton', DISCORD_API: base + '/api/v10', DISCORD_GATEWAY: base + '/gw', SITE_URL: base + '/', MEDAILLES: 'oui', MED_KEY: WK.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex') } });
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
  const att = async (f, quoi) => { for (let i = 0; i < 80; i++) { if (await f().catch(() => false)) return; await p.waitForTimeout(100); } await p.screenshot({ path: path.join(OUT, 'echec.png') }); assert.fail(`${qui} : ${quoi} | page : ${(await p.locator('#view').innerText()).slice(0, 700)} | ${err.join(' ; ')}`); };
  const txt = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ')), a = (s, m) => att(async () => (await txt(s)).includes(m), `« ${m} » attendu dans ${s}`);
  return { p, att, txt, a, n: s => p.locator(s).count(), clic: (s, i = 0) => p.locator(s).nth(i).click(), va: h => p.goto(`${base}/${h}`), photo: n => p.screenshot({ path: path.join(OUT, n + '.png') }),
    fin: async () => { assert.deepEqual(err, [], qui + ' : erreurs dans la console'); assert.deepEqual(vers.google.filter(x => /^med/.test(x)), [], 'appel med* vers Google'); lus.forEach(x => assert.ok(!/"d:|882630896421863524|"100[123]"/.test(x), 'identifiant Discord : ' + x.slice(0, 200))); await ctx.close(); return vers.worker.filter(x => /^med/.test(x)); } };
}
try {
  const data = JSON.stringify({ by: [USERS.ari[1].slice(2), 'Ari'], l: [['1003', 'Mira', Date.now() - 1200 * J, ['combattant', 'medic']], ['1002', 'Vosk', 0, ['marin']], ['3001', 'Ancien', 0, ['tankiste', 'builder']]] });
  assert.deepEqual(JSON.parse(await mf.raw('/medailles', 'POST', JSON.stringify({ data, sig: crypto.sign(null, Buffer.from(crypto.createHash('sha256').update(data).digest('hex')), WK.privateKey).toString('hex') }), 0, Date.now())).data, { people: 3, given: 5 });
  for (let i = 0; i < 4; i++) await cron();
  const m = (await ping()).salon.med; assert.equal(m.members, MEMBRES.length); assert.equal(m.voix.ok, true); assert.equal(m.voix.presents, 3);
  step(`reprise du wiki, ${m.members} membres lus et salons vocaux vus par le Cron`);

  const A = await fenetre('ari', { width: 1440, height: 900 });
  await A.va('#/medailles'); await A.att(async () => await A.n('.md-tabs') === 1, 'onglets'); await A.photo('1-vide');
  await A.va('#/medailles/proposer'); await A.a('#view', 'Op 1'); await A.clic('[data-a=salon]');
  for (const j of ['Mira', 'Vosk', 'Joueur 0']) await A.a('[data-part=pour]', j);
  await A.clic('.md-w .md-tl[data-v=combattant]'); await A.clic('.md-w .md-tl[data-v=tankiste]'); await A.p.fill('[data-i=why]', 'Op du soir'); await A.photo('2-proposer'); await A.clic('[data-a=envoie]');
  await A.a('.md-fait', '6 propositions'); await A.a('.md-tabs', '6'); await A.photo('3-propose');
  step('proposer deux médailles à tout le salon vocal : 6 propositions');

  const K = await fenetre('kae', { width: 390, height: 844 }, true);
  await K.va('#/medailles'); await K.att(async () => await K.n('.md-l') === 6, '6 cartes'); await K.p.fill('[data-i=q]', 'mira'); await K.att(async () => await K.n('.md-l') === 2, '2 cartes pour Mira');
  assert.match(await K.txt('#view'), /D.j. obtenue|2e fois|déjà/i, 'déjà obtenue signalée');
  await K.clic('[data-a=modif]'); await K.p.fill('.md-mb textarea', 'Tient la ligne'); await K.clic('.md-mb .btn.brass'); await K.a('.md-l', 'Tient la ligne'); await K.photo('4-tel');
  const K1 = await K.fin(); assert.ok(K1.includes('medEdit'));
  step('2e officier sur téléphone : recherche, « déjà obtenue », raison changée');

  await A.va('#/medailles/reunion'); await A.att(async () => await A.n('.md-t tbody tr') === 6, '6 lignes à la réunion'); await A.a('#view', 'Tient la ligne');
  for (let i = 0; i < 4; i++) await A.clic('[data-a=oui]', i); await A.clic('[data-a=non]', 4); await A.a('[data-part=bilan]', '5 propositions décidées sur 6'); await A.photo('5-reunion');
  await A.att(async () => (await mf.query("SELECT COUNT(DISTINCT pid || m) AS n FROM med_props WHERE state IN ('yes', 'no')"))[0].n === 5, '5 votes dans D1');
  step('réunion : 4 acceptées, 1 refusée, 1 à décider, enregistrées dans D1');

  await A.va('#/medailles/annonce'); await A.a('[data-part=apercu]', 'Mira'); await A.a('#view', 'annonces'); await A.photo('6-annonce'); await A.clic('[data-a=annonce]'); await A.p.locator('.modal .btn:not(.ghost)').last().click(); await A.a('.md-fait', 'envoy'); await A.photo('7-envoyee');
  const [x0] = DS.msgs; assert.deepEqual([x0[0], x0[1]], ['POST', '90']); const envoi = JSON.stringify(DS.msgs); assert.match(envoi, /<@1003>/); assert.match(envoi, /guerre 143/); assert.ok(!/<@&|@everyone/.test(x0[2].content || ''), 'mention de tous');
  assert.equal((await mf.query("SELECT COUNT(*) AS n FROM med_given WHERE war = 143"))[0].n, 4); assert.equal((await mf.query("SELECT COUNT(*) AS n FROM med_props WHERE state = 'wait'"))[0].n, 1);
  step(`annonce postée dans #annonces (${DS.msgs.length} appel(s) à Discord), 4 médailles données, une proposition encore à décider`);

  await A.va('#/medailles/journal'); for (const t of ['a proposé', 'Tient la ligne', 'a annoncé']) await A.a('[data-part=liste]', t); await A.photo('8-journal');
  await A.va('#/medailles/membres'); await A.p.fill('[data-i=gq]', 'mira'); await A.att(async () => await A.n('.md-t tbody tr') === 1, 'Mira seule'); await A.clic('.md-t tbody .md-who a'); await A.a('[data-part=tete]', 'Mira');
  await A.clic('[data-a=sel][data-v=medic]'); await A.a('.md-d', 'Médic'); await A.photo('9-fiche'); await A.clic('[data-a=reprend]'); await A.p.locator('.modal .btn:not(.ghost)').last().click(); await A.att(async () => await A.n('.md-undo') === 1, 'bandeau Annuler');
  assert.equal((await mf.query("SELECT COUNT(*) AS n FROM med_given WHERE m = 'medic' AND off = 0"))[0].n, 0);
  await A.clic('[data-a=annule]'); await A.att(async () => await A.n('[data-a=sel][data-v=medic]:not(.off)') === 1, 'médaille revenue');
  step('journal, membres, fiche de Mira, médaille retirée puis rendue');
  const A1 = await A.fin(); for (const x of ['medList', 'medVoix', 'medProp', 'medVote', 'medSalons', 'medAnn', 'medLog', 'medFiche', 'medTake', 'medUndo']) assert.ok(A1.includes(x), x + ' jamais appelé');

  const V = await fenetre('mira', { width: 1280, height: 800 });
  await V.va('#/medailles'); await V.a('#view', 'Mira'); await V.att(async () => await V.n('[data-a=sel]:not(.off)') >= 2, 'ses médailles'); await V.photo('10-membre'); assert.equal(await V.n('.md-tabs'), 0); assert.equal(await V.n('#mdnew'), 0);
  await V.va('#/medailles/journal'); await V.p.waitForTimeout(600); assert.equal(await V.n('.md-tabs'), 0);
  const V1 = await V.fin(); assert.deepEqual([...new Set(V1)], ['medMine']);
  step('simple membre : sa fiche seule, un seul appel (medMine)');
  console.log(ok + ' étapes, 0 échec ; captures : ' + OUT);
} finally { await browser.close(); await mf.stop(); srv.closeAllConnections(); srv.close(); }
process.exit(0);
