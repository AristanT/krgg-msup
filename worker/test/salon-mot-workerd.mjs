// Annonce du mot du jour dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : heure de Paris, droits du bot, tuiles
// créées, midi (français et anglais, une seule fois), personne n'a joué, /ping. Discord et le script Google : petit serveur local.
// Lancer : node worker/test/salon-mot-workerd.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { start } from './miniflare.mjs';

const APP = '1580670637133795526', GUILD = '815567975603109909', FR = '1447588400797323427', EN = '1447588504791154782';
const D = { emo: [], msgs: [], calls: 0, next: 9000 };
let REP = null;
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const p = req.url.replace(/^\/api\/v10/, ''), m = req.method, body = b ? JSON.parse(b) : null; D.calls++;
    const send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
    // tuiles déjà sur le bot (le site n'est pas joint par ce banc)
    if (p === `/applications/${APP}/emojis`) return send({ items: ['', ...'0123456abcdefghijklmnopqrstuvwxyz'].map((c, i) => ({ name: 'k_mot' + c, id: String(100 + i), animated: false })) });
    if (p === `/guilds/${GUILD}/members/${APP}`) return send({ roles: ['11'] });
    if (p === `/guilds/${GUILD}/roles`) return send([{ id: GUILD, permissions: '2248473465835073' }, { id: '11', permissions: '0' }]);
    const c = /^\/channels\/(\d+)(\/messages)?$/.exec(p);
    if (!c) return send({ message: 'inattendu ' + p }, 400);
    if (!c[2]) return send({ id: c[1], permission_overwrites: c[1] === EN ? [{ id: GUILD, type: 0, allow: '0', deny: '2048' }] : [] });
    if (m === 'POST') { const id = String(D.next++); D.msgs.push({ ch: c[1], body }); return send({ id }); }
    send({ message: '?' }, 400);
  });
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const vus = [];
const mf = await start({ KEY: 'cle', outbound: async (url, b) => { vus.push(JSON.parse(b)); return JSON.stringify(REP); }, vars: { DISCORD_BOT_TOKEN: 'jeton', MOT_CHANNEL_FR: FR, MOT_CHANNEL_EN: EN, DISCORD_API: `http://127.0.0.1:${srv.address().port}/api/v10` } });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const cron = t => mf.raw('/__cron', 'POST', '', 0, Date.parse(t)), ping = async () => JSON.parse(await mf.raw('/ping', 'GET')).data;
try {
  await cron('2026-12-22T03:00:00Z');
  let p = await ping(); assert.equal(p.rev, 12); assert.deepEqual(p.salon.mot, { ready: true, tuiles: '34/34', droits: { fr: true, en: false }, last: null }); assert.equal(D.msgs.length, 0); assert.equal(vus.length, 0);
  step('la nuit : tuiles trouvées, droits lus (salon anglais fermé dans ce banc), rien d’envoyé');
  const w = { foxhole: { w: ['tranchée', 'trench', '战壕', 'zhànháo'], d: [['Vosk', 'fr', 2, 'd:1'], ['Mira', 'en', 2, 'd:2'], ['Ari', 'fr', 0, 'd:3']], s: [], t: [] }, normal: { w: ['cœur', 'heart', '', ''], d: [], s: [], t: [] } };
  REP = { ok: true, data: { day: '2026-12-22', m: w } };
  await cron('2026-12-23T10:59:00Z'); assert.equal(vus.length, 0);
  await cron('2026-12-23T11:00:00Z'); assert.deepEqual(vus, [{ action: 'motVeille', key: 'cle' }]); assert.deepEqual(D.msgs.map(m => m.ch), [FR, EN]);
  const txt = b => b.components[0].components.filter(c => c.type === 10).map(c => c.content.replace(/<:k_mot(\w?):\d+>/g, (m, c) => `[${c}]`));
  assert.deepEqual(txt(D.msgs[0].body), ['## [] Mot du jour : le classement d’hier\n-# mardi 22 décembre · 3 joueurs, classés par nombre d’essais', '### Foxhole\n[t][r][a][n][c][h][e][e]', '[2] **Vosk**, **Mira** 👑\n[0] Ari', '### Normal\n[c][o][e][u][r]', '-# Personne n’a joué ce mode hier.']);
  assert.equal(txt(D.msgs[1].body)[1], '### Foxhole\n[t][r][e][n][c][h]');
  await cron('2026-12-23T11:05:00Z'); assert.equal(vus.length, 1); assert.equal(D.msgs.length, 2); p = await ping(); assert.equal(p.salon.mot.last.n, 3); assert.equal(p.salon.mot.last.err, '');
  step('midi, heure d’hiver : un message par salon, une seule fois');
  REP = { ok: true, data: { day: '2027-06-30', m: { foxhole: { w: w.foxhole.w, d: [] }, normal: { w: w.normal.w, d: [] } } } };
  await cron('2027-07-01T09:59:00Z'); assert.equal(vus.length, 1); await cron('2027-07-01T10:00:00Z'); await cron('2027-07-01T10:05:00Z'); assert.equal(vus.length, 2); assert.equal(D.msgs.length, 2); assert.equal((await ping()).salon.mot.last.n, 0);
  step('midi, heure d’été : personne n’a joué, pas de message');
  console.log(`${ok} étapes, 0 échec`);
} finally { await mf.stop(); srv.close(); }
process.exit(0);
