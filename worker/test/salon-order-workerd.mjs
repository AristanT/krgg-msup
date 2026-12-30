// Annonce des commandes Facilities dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : droits du bot et icône au Cron,
// commande passée par le site, message envoyé en tâche de fond, Discord en panne puis Cron, /ping. Discord et le script Google : petits
// serveurs locaux.
// Lancer : node worker/test/salon-order-workerd.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { start } from './miniflare.mjs';
import { USERS } from './common.mjs';

const APP = '1580670637133795526', GUILD = '815567975603109909', CH = '1143919703849455646', H = 36e5;
const D = { msgs: [], down: 0, lent: 0 };
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const p = req.url.replace(/^\/api\/v10/, '');
    const send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
    if (p === `/applications/${APP}/emojis`) return send({ items: [{ name: 'k_tool_order', id: '77', animated: false }] });
    if (p === `/guilds/${GUILD}/members/${APP}`) return send({ roles: [] });
    if (p === `/guilds/${GUILD}/roles`) return send([{ id: GUILD, permissions: '3072' }]);
    if (p === `/channels/${CH}`) return send({ id: CH, type: 0, permission_overwrites: [] });
    if (p !== `/channels/${CH}/messages` || req.method !== 'POST') return send({ message: 'inattendu ' + p }, 400);
    if (D.down) { D.down--; return send({ message: 'panne' }, 500); }
    setTimeout(() => { D.msgs.push(JSON.parse(b)); send({ id: String(D.msgs.length) }); }, D.lent);
  });
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const now = Date.now(), users = Object.values(USERS).map(([, k, n, r]) => [k, n, r]);
const google = async (url, b) => { const q = JSON.parse(b), u = Object.values(USERS).find(x => x[0] === q.session);
  return JSON.stringify(q.action === 'logiWho' && u ? { ok: true, data: { key: u[1], war: { n: 143, active: true, start: now - 9 * H, faction: 'W' }, users } } : { ok: false, error: 'auth' }); };
const mf = await start({ KEY: 'cle', outbound: google, vars: { DISCORD_BOT_TOKEN: 'jeton', ORDER_CHANNEL: CH, DISCORD_API: `http://127.0.0.1:${srv.address().port}/api/v10` } });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const etat = async () => { const p = JSON.parse(await mf.raw('/ping', 'GET')).data; assert.equal(p.rev, 15); return p.salon.order; };
const passe = (note, t) => mf.call({ action: 'orderSave', session: USERS.mira[0], lines: [{ key: 'FacilityMaterials3:c', n: 1 }, { key: 'Water', n: 12000 }], due: t + 30 * H, place: '', note }, 0, '/', t);
const attends = async n => { for (let i = 0; i < 100 && D.msgs.length < n; i++) await new Promise(f => setTimeout(f, 50)); assert.equal(D.msgs.length, n); };
try {
  await mf.raw('/__cron', 'POST', '', 0, now); assert.deepEqual(await etat(), { ready: true, droits: true, attente: 0, last: null }); step('Cron : droit d’écrire vérifié, rien d’envoyé');
  D.lent = 400; const r = await passe('merci', now); assert.ok(r.ok, r.error); assert.equal(D.msgs.length, 0); await attends(1);
  const due = Math.floor((now + 30 * H) / 1000), m = D.msgs[0];
  assert.equal(m.content, `### Nouvelle commande Facilities\n**Mira** · pour le <t:${due}:f> (<t:${due}:R>)\n- **Matériaux de Construction en Acier** · 1 caisse\n- **Eau** · 12\u202f000 L\n-# « merci »`);
  assert.equal(m.nonce, 'cmd-' + r.data.id); assert.equal(m.components[0].components[0].emoji.id, '77'); await new Promise(f => setTimeout(f, 300)); assert.equal((await etat()).attente, 0); step('commande : réponse d’abord, message ensuite (tâche de fond), retirée de la file');
  D.down = 1; D.lent = 0; assert.ok((await passe('deux', now + 1000)).ok); await new Promise(f => setTimeout(f, 500)); let s = await etat(); assert.equal(s.attente, 1); assert.match(s.last.err, /^500/);
  await mf.raw('/__cron', 'POST', '', 0, now + 3e5); await attends(2); s = await etat(); assert.equal(s.attente, 0); assert.equal(s.last.err, ''); await mf.raw('/__cron', 'POST', '', 0, now + 6e5); assert.equal(D.msgs.length, 2);
  step('Discord en panne : annonce au Cron suivant, une seule fois');
  console.log(`${ok} étapes, 0 échec`);
} finally { await mf.stop(); srv.close(); }
process.exit(0);
