// Salon Discord des todolists dans workerd (le moteur de Cloudflare) avec une vraie base D1 locale : données du site (stock.json,
// couts.json) chargées par le Worker, requêtes du passage (empreinte, todolists envoyées et terminées), clic Valider signé,
// fenêtre de saisie rendue tout de suite, saisie d'un nombre, Annuler, Cron calme, /ping, puis todolists « Déplacer » créées par un membre
// depuis la fenêtre du train (todoTrain, 20 à la fois), farming d'urgence envoyé par un admin, « Tout valider » d'un déplacement avec ceux qui ont
// aidé (site, puis fenêtre Discord) et colonne avec ajoutée à une table des validations déjà en ligne. API Discord simulée par un petit serveur local.
// Lancer : node worker/test/salon-todo-workerd.mjs
import assert from 'node:assert/strict';
import { flat } from './volets.mjs';
import http from 'node:http';
import { start } from './miniflare.mjs';

const APP = '1580670637133795526', GUILD = '815567975603109909', CT = '1447588913366437980';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);

/* ---------- Discord simulé ---------- */
const D = { msgs: new Map(), order: [], calls: [], eph: [], next: 9000 };
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', c => { b += c; });
  req.on('end', () => {
    const p = req.url.replace(/^\/api\/v10/, '').replace(/\?.*$/, ''), m = req.method, body = b ? JSON.parse(b) : null;
    D.calls.push(m + ' ' + p);
    const send = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(o === null ? '' : JSON.stringify(o)); };
    if (p.startsWith('/webhooks/')) { D.eph.push({ m, p, body }); return send({ id: 'e1' }); }
    if (req.headers.authorization !== 'Bot jeton') return send({ message: '401' }, 401);
    if (p === `/applications/${APP}/emojis`) return send(m === 'GET' ? { items: [] } : { message: 'non' }, m === 'GET' ? 200 : 400);
    const mm = p.match(/^\/channels\/(\d+)\/messages(?:\/(\w+))?$/);
    if (!mm || mm[1] !== CT) return send({ message: 'inattendu ' + p }, 400);
    if (m === 'GET') return send(D.order.slice().reverse().map(id => ({ id, author: { id: APP }, components: D.msgs.get(id).components })));
    if (m === 'POST') { const id = String(D.next++); D.msgs.set(id, body); D.order.push(id); return send({ id }); }
    if (!D.msgs.has(mm[2])) return send({ message: 'Unknown Message' }, 404);
    if (m === 'PATCH') { D.msgs.set(mm[2], body); return send({ id: mm[2] }); }
    if (m === 'DELETE') { D.msgs.delete(mm[2]); D.order = D.order.filter(x => x !== mm[2]); return send(null, 204); }
    send({ message: '?' }, 400);
  });
});
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const vars = { DISCORD_BOT_TOKEN: 'jeton', DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), TODO_CHANNEL: CT,
  DISCORD_API: `http://127.0.0.1:${srv.address().port}/api/v10`, DISCORD_GATEWAY: `http://127.0.0.1:${srv.address().port}/gw` };
const mf = await start({ KEY: 'cle', outbound: async () => null, vars });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const cron = () => mf.raw('/__cron', 'POST', '', 0, 0);
const kids = id => D.msgs.get(id).components[0].components;
const top = id => kids(id).filter(c => c.type === 10).map(c => c.content).join('\n');
const vols = id => kids(id).filter(c => c.type === 24).flatMap(c => c.items);
const waitFor = async (f, what) => { for (let k = 0; k < 100; k++) { if (f()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('attendu : ' + what); };
const q = s => mf.query(s);
async function post(i) {
  const b = JSON.stringify(i), stamp = String(Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(stamp + b)));
  const r = await fetch(mf.url + '/discord', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } });
  return { status: r.status, text: await r.text() };
}
const member = uid => ({ user: { id: uid, username: 'u' + uid, global_name: 'Vosk' }, roles: [] });

try {
  /* 1. Cron : message d'attente ; table des validations d'avant « Qui a aidé ? » (7 colonnes) : colonne avec ajoutée, rien de perdu */
  await q(`CREATE TABLE vals (id TEXT PRIMARY KEY, ${['list', 'line'].map(c => c + " TEXT NOT NULL DEFAULT ''")}, ${['q', 'at'].map(c => c + ' INTEGER NOT NULL DEFAULT 0')}, ${['email', 'pseudo'].map(c => c + " TEXT NOT NULL DEFAULT ''")})`);
  await q("INSERT INTO vals VALUES ('V0', 'T0', 'Cloth:c', 5, 1, 'd:9', 'Ancien')");
  await cron();
  assert.deepEqual(await q('SELECT * FROM vals'), [{ id: 'V0', list: 'T0', line: 'Cloth:c', q: 5, at: 1, email: 'd:9', pseudo: 'Ancien', avec: '' }]); await q('DELETE FROM vals');
  assert.equal(D.order.length, 1); assert.match(top(D.order[0]), /Aucune todolist en cours/);
  step('Cron dans workerd : tables créées, colonne des noms ajoutée à une table déjà en ligne, message d’attente du salon des todolists');

  /* 2. une todolist craft envoyée (150 caisses de filtres en Factory) : volets, barre, « Quand valider ? » */
  const now = Date.now();
  await q(`INSERT INTO todos (id, ttype, title, note, state, src, dst, place, lines, created_at, created_by, updated_at, updated_by, sent_at, done_at, war, ver) VALUES
    ('T1', 'craft', 'Gaz pour le front', '', 'open', '', '', '', '${JSON.stringify([{ key: 'GasMaskFilter:c', n: 150, fac: true, mpf: false, urgent: true }, { key: 'RifleAmmo:c', n: 27, mpf: true, fac: false }])}',
    ${now - 60000}, 'd:3001', ${now - 60000}, 'd:3001', ${now - 60000}, 0, 120, 0)`);
  await q(`INSERT INTO meta (k, v, at) VALUES ('users', '${JSON.stringify([['d:3001', 'Ari', 'admin']])}', 0), ('war', '${JSON.stringify({ n: 120, active: true })}', 0)`);
  D.calls = [];
  await cron();
  assert.equal(D.order.length, 1, 'message d’attente réutilisé');
  const t = top(D.order[0]).split('\n');
  assert.match(t[0], /^## 📋 Gaz pour le front$/);
  assert.match(t[1], /^`▱{10}` \*\*0 %\*\* · 0 \/ 177 caisses · 0 \/ 41 commandes$/);
  assert.equal(t[3], '**Quand valider ?** Dès que tu lances la commande à la MPF ou à la Factory.');
  assert.deepEqual(vols(D.order[0]).map(v => v.description), ['0 / 38 commandes · 0 / 150 caisses · Factory · urgent', '0 / 3 commandes · 0 / 27 caisses · MPF']);
  step('Cron : todolist envoyée affichée (données du site chargées dans workerd, empreinte lue dans la vraie D1)');

  /* 3. clic Valider signé : validation dans la vraie D1, réponse privée, salon mis à jour après la réponse */
  const cid = vols(D.order[0])[0].components[1].components[0].custom_id;
  D.calls = []; D.eph = [];
  let r = await post({ type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: cid, component_type: 2 }, member: member('2001') });
  assert.equal(r.status, 200);
  let v = await q("SELECT list, line, q, email, pseudo, typeof(at) AS t FROM vals");
  assert.deepEqual(v, [{ list: 'T1', line: 'GasMaskFilter:c', q: 4, email: 'd:2001', pseudo: 'Vosk', t: 'integer' }]);
  assert.match(JSON.stringify(D.eph[0].body), /Commande 1 validée · Filtre de Masque à Gaz/);
  await waitFor(() => D.calls.some(c => c.startsWith('PATCH /channels/' + CT)), 'salon mis à jour');
  assert.equal(vols(D.order[0])[0].description, '1 / 38 commandes · 4 / 150 caisses · Factory · urgent');
  step('clic dans workerd : signature, validation au nom Discord, réponse privée, volet à jour');

  /* 4. fenêtre rendue tout de suite (réponse JSON type 9), puis saisie « 2 » (2 commandes) */
  const m = vols(D.order[0])[0].components[1].components[1].custom_id;
  r = await post({ type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: m, component_type: 2 }, member: member('2001') });
  const w = JSON.parse(r.text);
  assert.equal(w.type, 9); assert.equal(w.data.title, 'Filtre de Masque à Gaz'); assert.equal(w.data.components[0].component.max_length, 2);
  D.eph = [];
  r = await post({ type: 5, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: m, components: [{ type: 18, component: { type: 4, custom_id: 'n', value: '2' } }] }, member: member('2001') });
  v = await q("SELECT q FROM vals ORDER BY rowid");
  assert.deepEqual(v.map(x => x.q), [4, 8]);
  assert.match(JSON.stringify(D.eph[0].body), /2 commandes validées/);
  step('fenêtre de saisie immédiate (type 9) et saisie d’un nombre dans workerd');

  /* 5. Annuler ; Cron calme ensuite ; /ping */
  const undo = D.eph[0].body.components[0].components.find(c => c.type === 1).components[0].custom_id;
  D.eph = [];
  await post({ type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: undo, component_type: 2 }, member: member('2001') });
  assert.deepEqual((await q("SELECT q FROM vals")).map(x => x.q), [4]);
  await waitFor(() => vols(D.order[0])[0].description.startsWith('1 / 38'), 'salon remis');
  await new Promise(r2 => setTimeout(r2, 300));
  D.calls = [];
  await cron();
  assert.equal(D.calls.filter(c => c.includes('/channels/')).length, 0, 'Cron calme : rien de changé');
  const ping = JSON.parse(await mf.raw('/ping', 'GET'));
  assert.equal(ping.data.rev, 23); assert.equal(ping.data.salon.todo.ready, true); assert.equal(ping.data.salon.todo.channel, true); assert.equal(ping.data.salon.todo.last.err, '');
  assert.ok(!JSON.stringify(ping).includes('jeton'));
  step('Annuler dans workerd ; Cron calme ensuite (aucun message touché) ; /ping : salon des todolists prêt, sans valeur secrète');

  /* 6. fenêtre du train : un membre crée deux déplacements d'un coup, le site demande le salon ; un trajet refusé dans le lot : rien créé */
  const sid = 'c0de'.repeat(16), AW = 'V:Deadlands|Abandoned Ward';
  await q(`INSERT INTO sessions (h, ukey, at) VALUES ('${hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sid)))}', 'd:1001', ${Date.now()})`);
  await q(`UPDATE meta SET v = '${JSON.stringify([['d:3001', 'Ari', 'admin'], ['d:1001', 'Kaelen', 'member']])}' WHERE k = 'users'`);
  const api = async (action, p2 = {}) => (await fetch(mf.url + '/', { method: 'POST', body: JSON.stringify({ action, session: sid, ...p2 }) })).json();
  const l1 = { from: 'V:Reaching Trail|Brodytown', to: AW, title: 'Train → Abandoned Ward', note: 'À prendre dans : Public (40 caisses)', lines: [{ key: 'RifleAmmo:c', n: 30 }, { key: 'GasMaskFilter:c', n: 10 }] };
  const l2 = { ...l1, from: 'V:Reaching Trail|Mousetrap', lines: [{ key: 'Cloth:c', n: 60 }] };
  let a = await api('todoTrain', { lists: [l1, { ...l2, from: AW }] });
  assert.equal(a.ok, false); assert.equal(a.error, 'invalid_text');
  assert.deepEqual(await q('SELECT COUNT(*) AS n FROM todos'), [{ n: 1 }], 'rien créé');
  a = await api('todoTrain', { lists: [l1, l2] });
  assert.ok(a.ok, JSON.stringify(a)); assert.deepEqual(a.data.map(x => [x.by, x.state, x.lines.length]), [['Kaelen', 'open', 2], ['Kaelen', 'open', 1]]);
  const made = a.data.map(x => x.id);
  assert.deepEqual(await api('todoSalon'), { ok: true, data: { queued: true } });
  await waitFor(() => D.order.filter(id => /Train → Abandoned Ward/.test(top(id))).length === 2, 'les deux déplacements dans le salon');
  const tr = D.order.filter(id => /Train → Abandoned Ward/.test(top(id)));
  assert.deepEqual(tr.map(id => top(id).split('\n')[1]), ['`▱▱▱▱▱▱▱▱▱▱` **0 %** · 0 / 40 caisses déplacées', '`▱▱▱▱▱▱▱▱▱▱` **0 %** · 0 / 60 caisses déplacées']);
  assert.ok(top(tr[0]).includes('Brodytown') && top(tr[1]).includes('Mousetrap'));
  assert.equal((await api('todoDelete', { id: made[0] })).error, 'forbidden');
  a = await api('todoTrain', { lists: Array(20).fill(l1) });
  assert.ok(a.ok && a.data.length === 20 && new Set(a.data.map(x => x.id)).size === 20, '20 todolists à la fois (vraie D1, un seul envoi groupé)');
  step('fenêtre du train dans workerd : deux déplacements créés d’un coup par un membre, dans le salon tout de suite ; un trajet refusé : rien créé ; 20 à la fois');

  /* 7. farming d'urgence envoyé par un admin : gardé dans la vraie D1, volet du matériau urgent ouvert dans le salon */
  const adm = 'cafe'.repeat(16);
  await q(`INSERT INTO sessions (h, ukey, at) VALUES ('${hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adm)))}', 'd:3001', ${Date.now()})`);
  a = await api('todoSave', { session: adm, type: 'farm', title: 'Farm pour le front', send: true, lines: [{ key: 'Cloth:c', n: 2500, urgent: false, raw: 5000 }, { key: 'Wood:c', n: 400, urgent: true, raw: 8000 }] });
  assert.ok(a.ok, JSON.stringify(a));
  assert.deepEqual(JSON.parse((await q(`SELECT lines FROM todos WHERE id = '${a.data.id}'`))[0].lines), [{ key: 'Cloth:c', n: 2500, raw: 5000 }, { key: 'Wood:c', n: 400, urgent: true, raw: 8000 }]);
  const farm = () => D.order.find(id => /Farm pour le front/.test(top(id)));
  for (let k = 0; k < 6 && !farm(); k++) await cron();
  assert.match(top(farm()).split('\n')[2], /^-# Farm · 2 matériaux · .*1 urgent · envoyée par Ari /);
  assert.match(vols(farm())[0].description, /^0 \/ 25 caisses déposées · 2\s500 bmat$/); assert.equal(vols(farm())[0].expanded, false);
  assert.equal(vols(farm())[1].description, '0 / 20 caisses déposées · 400 rmat · urgent'); assert.equal(vols(farm())[1].expanded, true);
  step('farming d’urgence dans workerd : gardé dans la vraie D1, volet du matériau urgent ouvert et « 1 urgent » en haut du message');

  /* 8. « Tout valider » : depuis le site (restes calculés par la vraie D1) avec deux personnes choisies, annulé d'un coup, puis depuis la fenêtre
     Discord, avec une personne choisie (et un robot, oublié) et le salon vocal, que Discord ne donne pas ici : validé quand même, et dit */
  const rows = async () => (await q(`SELECT line, q, typeof(q) AS t, pseudo, avec FROM vals WHERE list = '${made[0]}' ORDER BY rowid`)).map(x => [x.line, x.q, x.t, x.pseudo, x.avec]);
  const tap = async cid => { D.eph = []; await post({ type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: cid, component_type: 2 }, member: member('2001') }); return D.eph[0].body.components[0].components; };
  a = await api('todoValidate', { id: made[0], line: 'RifleAmmo:c', q: 10 });
  assert.deepEqual((await api('todoGens')).data, { l: [] });                                          // tables du régiment créées par la demande
  await q("INSERT INTO med_people (did, name, rank, here) VALUES ('1001', '❖ Kaelen', 4, 1), ('2002', '❖ Lou | EU', 5, 1), ('2003', 'Mira', 6, 1), ('2004', 'Parti', 6, 0), ('2005', 'Visiteur', 9, 1)");
  a = await api('todoGens'); assert.deepEqual(a.data, { l: [[2, '❖ Lou | EU'], [3, 'Mira']] }, 'ni soi, ni parti, ni sans grade');
  assert.equal((await api('todoVoix')).error, 'discord_down');
  assert.equal((await api('todoValidate', { id: made[0], all: true, avec: ['2'] })).error, 'invalid_text'); assert.equal((await rows()).length, 1);
  a = await api('todoValidate', { id: made[0], all: true, avec: [3, 2, 1, 99] });                     // 1 : soi-même ; 99 : inconnu
  assert.ok(a.ok, JSON.stringify(a)); assert.equal(a.data.state, 'done'); assert.deepEqual(a.data.vals.map(x => x.avec), [undefined, ['Mira', '❖ Lou | EU'], ['Mira', '❖ Lou | EU']]);
  const MiLo = '[["d:2003","Mira"],["d:2002","❖ Lou | EU"]]'; assert.ok(!/200[1-5]/.test(JSON.stringify(a.data.vals)), 'aucun identifiant Discord vers le site');
  assert.deepEqual(await rows(), [['RifleAmmo:c', 10, 'integer', 'Kaelen', ''], ['RifleAmmo:c', 20, 'integer', 'Kaelen', MiLo], ['GasMaskFilter:c', 10, 'integer', 'Kaelen', MiLo]]);
  assert.deepEqual((await api('todoStats')).data.rows.filter(x => x[2] === 'move').map(x => x.slice(1)), [['Kaelen', 'move', 'RifleAmmo:c', 10], ['Kaelen', 'move', 'RifleAmmo:c', 20, ['Mira', '❖ Lou | EU']], ['Kaelen', 'move', 'GasMaskFilter:c', 10, ['Mira', '❖ Lou | EU']]]);
  a = await api('todoUndo', { id: a.data.vals[1].id.replace(/\.\d+$/, '') });
  assert.ok(a.ok, JSON.stringify(a)); assert.deepEqual([a.data.state, (await rows()).length], ['open', 1]);
  const ouvre = async () => JSON.parse((await post({ type: 3, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', member: member('2001'),
    data: { custom_id: `skm:td:a:${made[0]}:${(await q(`SELECT ver FROM todos WHERE id = '${made[0]}'`))[0].ver}`, component_type: 2 } })).text);
  let f8 = await ouvre();
  assert.equal(f8.type, 9); assert.equal(f8.data.title, 'Valider tout le déplacement ?'); assert.equal(f8.data.components[1].component.default_values, undefined);
  assert.match(f8.data.components[0].content, /^\*\*Train → Abandoned Ward\*\*\nReste \*\*30 caisses\*\* à déplacer\./); assert.equal((await rows()).length, 1);
  D.eph = []; const U8 = { 2002: { id: '2002', username: 'lou' }, 77: { id: '77', username: 'robot', bot: true } };
  await post({ type: 5, id: 'i', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', member: member('2001'), data: { custom_id: f8.data.custom_id, resolved: { users: U8, members: { 2002: { nick: '❖ Lou | EU', roles: [] }, 77: { roles: [] } } },
    components: [{ type: 10 }, { type: 18, component: { type: 5, custom_id: 'p', values: ['2002', '77'] } }, { type: 18, component: { type: 23, custom_id: 'o', value: true } }] } });
  let k8 = D.eph[0].body.components[0].components;
  assert.match(k8[0].content, /Tout est validé · Train → Abandoned Ward\n\+30 caisses, avec \*\*Lou\*\*\nTodolist terminée[^\n]*\nDiscord /);
  const Lou = '[["d:2002","❖ Lou | EU"]]'; assert.deepEqual((await rows()).slice(1), [['RifleAmmo:c', 20, 'integer', 'Vosk', Lou], ['GasMaskFilter:c', 10, 'integer', 'Vosk', Lou]]);
  k8 = await tap(k8[1].components[0].custom_id);
  assert.match(k8[0].content, /Validation annulée · Train → Abandoned Ward\n−30 caisses$/); assert.equal((await rows()).length, 1);
  f8 = await ouvre(); assert.deepEqual(f8.data.components[1].component.default_values, [{ id: '2002', type: 'user' }], 'choix proposé de nouveau');
  step('« Tout valider » dans workerd : restes calculés par la vraie D1, avec ceux qui ont aidé, depuis le site et depuis la fenêtre Discord, annulé d’un coup');
} finally {
  await mf.stop();
  srv.close();
}
void flat;
console.log(`\n${ok} étapes, 0 échec (workerd)`);
