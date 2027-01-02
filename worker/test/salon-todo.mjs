// Banc de test du salon Discord des todolists (worker/src/salon-todo.js) : le Worker dans Node (base D1 simulée), API Discord simulée,
// comme salon-er.mjs. Grosse todolist (50 crafts, plus de 800 caisses, 150 caisses de filtres = 38 commandes) sur plusieurs messages
// à la suite, limites de Discord (40 composants, 4 000 caractères, 10 volets), « Quand valider ? » en haut (craft, farm, déplacer),
// clic Valider, commande déjà prise, fenêtres de saisie (nombre seulement : texte, 0, trop grand refusés), MPF ou Factory au choix,
// farm en caisses déposées (gardé en ressource comme le site), déplacement, Annuler (10 min, sa validation seulement), todolist
// modifiée entre-temps, todolist terminée (merci, retirée 30 min après), Cron qui ne repasse que si quelque chose a changé ;
// todolist « Déplacer » créée par un membre depuis la fenêtre du train (todoTrain), jusqu'au clic sur Discord ;
// farming d'urgence : de la saisie du site (todoSave) au volet du salon ;
// déplacement dans un seul message (menu des objets, 80 au plus) ; « Tout valider » d'un déplacement (fenêtre, Annuler) depuis Discord et
// depuis le site, avec ceux qui ont aidé (choisis, ou de son salon vocal : gateway simulée) ; base en ligne sans la colonne avec.
// Lancer : node worker/test/salon-todo.mjs
import assert from 'node:assert/strict';
import { d1 } from './d1.mjs';
import { flat, nComp, checkCollapsible } from './volets.mjs';

const worker = (await import('../src/index.js')).default;
const { schema, schemaMed } = await import('../src/db.js');
const { syncTodoChannel, listMsgs } = await import('../src/salon-todo.js');
const { todoOf, valOf } = await import('../src/todo.js');
const { emoKit } = await import('../src/salon.js');
const S = JSON.parse((await import('node:fs')).readFileSync(new URL('../../data/stock.json', import.meta.url), 'utf8'));
const API = 'http://discord.test/api/v10', GW = 'http://gateway.test/', APP = '1580670637133795526', GUILD = '815567975603109909';
const CT = '1447588913366437980', CS = '1460000000000000009', CE = '1460000000000000001';
const enc = s => new TextEncoder().encode(s);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PUB = hex(await crypto.subtle.exportKey('raw', kp.publicKey));

/* ---------- base D1 simulée, requêtes comptées (offre gratuite : 50 par appel du Worker) ---------- */
const RAW = d1(), Q = { n: 0 };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)),
  all: () => (Q.n++, st.all()), run: () => (Q.n++, st.run()), first: c => (Q.n++, st.first(c)), raw: () => (Q.n++, st.raw()) });
const DB = { _db: RAW._db, prepare: sql => wrapSt(RAW.prepare(sql)), batch: list => { Q.n += list.length; return RAW.batch(list.map(s => s._st || s)); }, exec: s => RAW.exec(s) };
const env = { DB, LOGI_KEY: 'cle', DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_PUBLIC_KEY: PUB, TODO_CHANNEL: CT, DISCORD_API: API, DISCORD_GATEWAY: GW };
await schema(env);

/* ---------- Discord simulé ---------- */
const DS = { msgs: new Map(), chans: new Map(), calls: [], site: 0, eph: [], next: 9000, voix: null,
  emojis: [['k_pulse_violet', 1, true], ['k_pulse_orange', 2, true], ['k_pulse_rouge', 3, true], ['k_point_gris', 4], ['k_point_bleu', 5], ['k_sablier', 6], ['k_caisse', 7]] };
const res = (body, status = 200, h = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
const chan = id => { if (!DS.chans.has(id)) DS.chans.set(id, []); return DS.chans.get(id); };
// salons vocaux (comme medailles.mjs) : DS.voix = { members, voice_states } ; null : connexion refusée
class FauxWs {
  constructor() { this.h = {}; }
  addEventListener(k, f) { this.h[k] = f; }
  dit(o) { queueMicrotask(() => this.h.message && this.h.message({ data: JSON.stringify(o) })); }
  accept() { this.dit({ op: 10, d: { heartbeat_interval: 41250 } }); }
  send() { if (!DS.voix) return this.h.close({ code: 4004 }); this.dit({ t: 'GUILD_CREATE', op: 0, d: { id: GUILD, name: 'KRGG', ...DS.voix } }); }
  close() { /* rien */ }
}
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === GW) { DS.calls.push('WS'); return { status: 101, webSocket: new FauxWs() }; }
  const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url.startsWith('https://aristant.github.io/krgg-msup/img/')) { DS.site++; return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 }); }
  if (!url.startsWith(API)) throw new TypeError('réseau coupé : ' + url);
  const p = url.slice(API.length).replace(/\?.*$/, '');
  DS.calls.push(m + ' ' + p);
  if (p.startsWith('/webhooks/')) { assert.ok(!init.headers.Authorization, 'réponse au clic sans le jeton du bot'); DS.eph.push({ m, p, body }); return res({ id: 'e' + DS.next++ }); }
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (p === `/applications/${APP}/emojis` && m === 'GET') return res({ items: DS.emojis.map(([name, id, a]) => ({ name, id: String(id), animated: !!a })) });
  if (p === `/applications/${APP}/emojis` && m === 'POST') { const id = DS.next++; DS.emojis.push([body.name, id]); return res({ name: body.name, id: String(id), animated: false }); }
  const mm = p.match(/^\/channels\/(\d+)\/messages(?:\/(\w+))?$/);
  if (!mm) throw new Error('adresse Discord inattendue : ' + p);
  const [, c, id] = mm;
  if (m === 'GET') return res(chan(c).slice().reverse().map(i => ({ id: i, author: { id: DS.msgs.get(i).author }, components: DS.msgs.get(i).body.components || [] })));
  if (m === 'POST') { const i = String(DS.next++); DS.msgs.set(i, { ch: c, body, author: APP }); chan(c).push(i); return res({ id: i }); }
  if (!DS.msgs.has(id) || DS.msgs.get(id).ch !== c) return res({ message: 'Unknown Message' }, 404);
  if (m === 'PATCH') { DS.msgs.get(id).body = body; return res({ id }); }
  if (m === 'DELETE') { DS.msgs.delete(id); DS.chans.set(c, chan(c).filter(x => x !== id)); return res(null, 204); }
  throw new Error('méthode inattendue');
};
const reset = () => { DS.calls = []; DS.eph = []; DS.site = 0; Q.n = 0; };
const net = () => DS.calls.length + DS.site;
const LIM = what => {
  assert.ok(net() <= 40, `${what} : ${net()} appels réseau (offre gratuite : 50)`);
  assert.ok(Q.n <= 45, `${what} : ${Q.n} requêtes D1 (offre gratuite : 50)`);
};

/* ---------- données ---------- */
const H = 36e5, now = Date.now();
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
await RAW.batch([
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)").bind(JSON.stringify([['d:3001', 'Ari', 'admin'], ['d:1001', 'Kaelen', 'member']])),
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0)").bind(JSON.stringify({ n: 120, active: true, start: now - 7 * 24 * H }))
]);
async function list(id, type, title, lines, o = {}) {
  await RAW.prepare(`INSERT INTO todos (id, ttype, title, note, state, src, dst, place, lines, created_at, created_by, updated_at, updated_by, sent_at, done_at, war, ver)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'd:3001', ?, 'd:3001', ?, 0, 120, 0)`)
    .bind(id, type, title, o.note || '', o.state || 'open', o.from || '', o.to || '', o.place || '', JSON.stringify(lines), o.at || now - 3 * H, o.at || now - 3 * H, o.at || now - 3 * H).run();
}
// 50 crafts différents, plus de 800 caisses : filtres de masque à gaz (150 caisses en Factory, 38 commandes), un objet MPF ou Factory
// au choix, des urgents ; objets à caisse du catalogue (hors véhicules)
const pool = S.objets.filter(o => o[1] && !['Vehicles', 'Structures', 'Supplies'].includes(o[2]) && o[0] !== 'GasMaskFilter').map(o => o[0] + ':c');
const big = [{ key: 'GasMaskFilter:c', n: 150, fac: true, mpf: false, urgent: true }, { key: 'RifleAmmo:c', n: 27, mpf: true, fac: false, urgent: true },
  { key: 'StickyBomb:c', n: 9, mpf: true, fac: true, urgent: false }];
for (const k of pool.filter(k => !big.some(b => b.key === k)).slice(0, 47)) big.push({ key: k, n: 14, mpf: big.length % 3 === 0, fac: big.length % 3 !== 0, urgent: false });
const TOTAL = big.reduce((s, l) => s + l.n, 0);
assert.equal(big.length, 50); assert.ok(TOTAL >= 800, 'plus de 800 caisses : ' + TOTAL);
await list('T1', 'craft', 'Munitions et gaz pour le front', big, { note: 'À déposer au dépôt d’Abandoned Ward.', at: now - 3 * H });
await list('T2', 'farm', 'Farm bmat et emat', [{ key: 'Cloth:c', n: 5000, raw: 10000 }, { key: 'Explosive:c', n: 1000, raw: 5000 }], { place: 'V:Deadlands|Abandoned Ward', at: now - 2 * H });
await list('T3', 'move', 'Vers le front', [{ key: 'RifleAmmo:c', n: 60 }, { key: 'Bandages:c', n: 30 }], { from: 'V:Deadlands|Abandoned Ward', to: "V:Deadlands|Iron's End", at: now - H });
await list('T4', 'craft', 'Brouillon pas montré', [{ key: 'Bandages:c', n: 8, fac: true, mpf: false }], { state: 'draft' });

/* ---------- outils ---------- */
const ids = () => chan(CT).slice();
const body = id => DS.msgs.get(id).body;
const kids = b => b.components[0].components;
const top = b => kids(b).filter(c => c.type === 10).map(c => c.content).join('\n');
const vols = b => kids(b).filter(c => c.type === 24).flatMap(c => c.items);
const allText = b => flat(b.components).reduce((s, c) => s + (c.type === 10 ? c.content.length : 0) + (c.type === 2 ? c.label.length : 0), 0)
  + vols(b).reduce((s, it) => s + it.label.length + (it.description || '').length, 0);
const buttons = b => flat(b.components).filter(c => c.type === 2), menus = b => flat(b.components).filter(c => c.type === 3);
function checkLimits(b) {
  assert.equal(b.flags, 1 << 15);
  assert.ok(nComp(b.components) <= 40, 'au plus 40 composants : ' + nComp(b.components));
  kids(b).filter(c => c.type === 24).forEach(checkCollapsible);
  assert.ok(allText(b) <= 4000, 'au plus 4 000 caractères : ' + allText(b));
  assert.ok(!b.components[0].accent_color, 'pas de barre de couleur');
  buttons(b).forEach(x => { assert.ok(x.label.length <= 80); if (x.custom_id) assert.ok(x.custom_id.length <= 100 && /^sk[rm]:td:/.test(x.custom_id), x.custom_id); });
  flat(b.components).filter(c => c.type === 1).forEach(r => assert.ok(r.components.length <= 5 && (r.components.length === 1 || r.components.every(c => c.type === 2)), '5 boutons au plus par rangée, un menu seul dans la sienne'));
  menus(b).forEach(x => {
    assert.match(x.custom_id, /^skm:td:s:/); assert.ok(x.custom_id.length <= 100 && x.placeholder.length <= 150); assert.deepEqual([x.min_values, x.max_values], [0, 1]);
    assert.ok(x.options.length >= 1 && x.options.length <= 25 && new Set(x.options.map(o => o.value)).size === x.options.length, '1 à 25 choix');
    x.options.forEach(o => assert.ok(o.label.length >= 1 && o.label.length <= 100 && o.description.length <= 100));
  });
}
async function cron(e = env) {
  const w = [];
  await worker.scheduled({}, e, { waitUntil: p => w.push(p) });
  await Promise.all(w);
  const r = await sql("SELECT v FROM meta WHERE k = 'dct:last'");
  return r.length ? JSON.parse(r[0].v) : null;
}
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
async function interact(i, o = {}) {
  const b = JSON.stringify(i), stamp = String(Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, enc(stamp + b)));
  const r = await worker.fetch(new Request('http://krgg-api.test/discord', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } }), o.env || env);
  return { status: r.status, json: r.headers.get('Content-Type') === 'application/json' ? await r.json() : null };
}
const member = (uid, nick) => ({ user: { id: uid, username: 'u' + uid, global_name: nick || null }, nick: null, roles: [] });
const click = (uid, cid, o = {}) => interact({ type: 3, id: 'i1', application_id: APP, guild_id: GUILD, token: 'tok-' + uid, locale: o.locale || 'fr',
  data: { custom_id: cid, component_type: 2 }, member: member(uid, o.nick) }, o);
const submit = (uid, cid, value, o = {}) => interact({ type: 5, id: 'i2', application_id: APP, guild_id: GUILD, token: 'tok-' + uid, locale: o.locale || 'fr',
  data: { custom_id: cid, components: [{ type: 18, id: 1, component: { type: 4, id: 2, custom_id: 'n', value } }] }, member: member(uid, o.nick) }, o);
// objet pris dans le menu d'un déplacement (o.values : ce qui est envoyé) ; numéro de la fenêtre rendue
const choose = (uid, re, name, o = {}) => {
  const m = msgsOf(re).flatMap(id => menus(body(id))).find(c => c.options.some(p => p.label.startsWith(name)));
  return interact({ type: 3, id: 'i3', application_id: APP, guild_id: GUILD, token: 'tok-' + uid, locale: o.locale || 'fr',
    data: { custom_id: m.custom_id, component_type: 3, values: o.values || [m.options.find(p => p.label.startsWith(name)).value] }, member: member(uid, o.nick) }, o);
};
const winOf = async (uid, re, name) => (await choose(uid, re, name)).json.data.custom_id;
// fenêtre « Tout valider » envoyée : p = personnes choisies, voc = case « tout mon salon vocal »
const NOMS = { 2004: ['Lou'], 2007: ['⚓ Mira | 米拉 🌙'], 2008: [null, 'Brann'], 1001: ['Pseudo du serveur'], 2006: ['Nova'], 9001: ['Robot', null, true] };
const tout = (uid, cid, p = [], voc = false, o = {}) => interact({ type: 5, id: 'i4', application_id: APP, guild_id: GUILD, token: 'tok-' + uid, locale: o.locale || 'fr', member: member(uid, o.nick),
  data: { custom_id: cid, resolved: p.length ? { members: Object.fromEntries(p.map(id => [id, { nick: NOMS[id][0], roles: [] }])), users: Object.fromEntries(p.map(id => [id, { id, username: 'u' + id, global_name: NOMS[id][1] || null, ...(NOMS[id][2] ? { bot: true } : {}) }])) } : undefined,
    components: [{ type: 10, id: 1 }, { type: 18, id: 2, component: { type: 5, id: 3, custom_id: 'p', values: p } }, { type: 18, id: 4, component: { type: 23, id: 5, custom_id: 'o', value: voc } }] } }, o);
const lotId = r => r.data.vals.at(-1).id.replace(/\.\d+$/, '');
const eph = () => JSON.stringify(DS.eph[DS.eph.length - 1].body);
const ephText = () => flat(DS.eph[DS.eph.length - 1].body.components).filter(c => c.type === 10).map(c => c.content).join('\n');
const vals = list => sql('SELECT * FROM vals WHERE list = ? ORDER BY rowid', list);
const msgsOf = re => ids().filter(id => re.test(top(body(id))));
const volet = (re, name) => msgsOf(re).flatMap(id => vols(body(id))).find(it => it.label.startsWith(name));
const btnOf = (re, name, label) => (volet(re, name).components.find(c => c.type === 1).components.find(c => c.label.startsWith(label)) || {}).custom_id;

/* 1. salon vide : un message d'attente (le brouillon n'est pas montré) ; rien dans les autres salons */
await RAW.prepare("UPDATE todos SET state = 'draft' WHERE id IN ('T1', 'T2', 'T3')").run();
reset();
let rep = await cron();
assert.equal(ids().length, 1);
assert.match(top(body(ids()[0])), /^## <:k_todo:\d+> Todolists\n-# Aucune todolist en cours/);
assert.ok(['k_todo', 'k_mpf', 'k_fac'].every(nm => DS.emojis.some(e => e[0] === nm)), 'emojis du salon créés (icône des todolists, usines)');
assert.equal(rep.sent, 1); assert.equal(rep.emo, true); assert.ok(rep.sig);
assert.deepEqual([...DS.chans.keys()], [CT]);
LIM('salon vide');
step('salon vide : message d’attente, brouillon pas montré, emojis créés (icône des todolists, MPF, Factory)');

/* 2. trois todolists envoyées : 50 crafts sur 7 messages à la suite, puis le farm, puis le déplacement ; limites de Discord */
await RAW.prepare("UPDATE todos SET state = 'open', ver = 0 WHERE id IN ('T1', 'T2', 'T3')").run();
reset();
rep = await cron();
const L1 = msgsOf(/Munitions et gaz pour le front/);
assert.equal(L1.length, 7, '50 objets : 7 messages (8 objets au plus par message)');
assert.deepEqual(ids().slice(0, 7), L1, 'messages de la grosse todolist à la suite, en haut (la plus ancienne)');
assert.match(top(body(ids()[7])), /Farm bmat et emat/); assert.match(top(body(ids()[8])), /Vers le front/);
assert.equal(ids().length, 9);
ids().forEach(id => checkLimits(body(id)));
const h1 = top(body(L1[0])).split('\n');
assert.match(h1[0], /^## <:k_todo:\d+> Munitions et gaz pour le front$/);
assert.match(h1[1], new RegExp(`^\`▱{10}\` \\*\\*0 %\\*\\* · 0 / ${TOTAL} caisses$`), 'barre de toute la todolist en haut (commandes : un objet au choix, pas compté)');
assert.match(h1[2], /^-# Craft · 50 objets · <a:k_pulse_rouge:3> 2 urgents · envoyée par Ari <t:\d+:R> · message 1 sur 7$/);
assert.equal(h1[3], '**Quand valider ?** Dès que tu lances la commande à la MPF ou à la Factory.');
assert.equal(h1[4], 'À déposer au dépôt d’Abandoned Ward.');
for (let k = 1; k < 7; k++) assert.match(top(body(L1[k])), new RegExp(`^### <:k_todo:\\d+> Munitions et gaz pour le front \\(suite\\)\\n-# message ${k + 1} sur 7 · \\d+ objets?$`));
assert.equal(L1.reduce((s, id) => s + vols(body(id)).length, 0), 50, 'un volet par objet');
assert.ok(L1.slice(0, 6).every(id => !buttons(body(id)).some(x => x.url)) && buttons(body(L1[6])).some(x => x.url && x.url.endsWith('#/todo?l=T1')), 'lien du site en bas du dernier message');
const gas = volet(/Munitions/, 'Filtre de Masque à Gaz');
assert.equal(gas.label, 'Filtre de Masque à Gaz ▱▱▱▱▱▱▱▱▱▱');
assert.equal(gas.description, '0 / 38 commandes · 0 / 150 caisses · Factory · urgent');
assert.equal(gas.expanded, true, 'objet urgent : volet ouvert');
assert.equal(gas.components[0].content, '⚪ Commande 1 · **4 caisses**\n⚪ Commande 2 · **4 caisses**\n⚪ Commande 3 · **4 caisses**\n-# … et 35 autres commandes de 4 caisses (la dernière : 2)');
assert.deepEqual(gas.components[1].components.map(x => x.label), ['Valider la commande 1', 'Plusieurs…']);
assert.match(JSON.stringify(gas.components[1].components[0].emoji), /"name":"k_fac"/);
const sticky = volet(/Munitions/, 'Bombe Collante Antichar');
assert.equal(sticky.expanded, false);
assert.deepEqual(sticky.components[1].components.map(x => x.label), ['Valider MPF · 9 caisses', 'Valider Factory · 4 caisses', 'Plusieurs…']);
assert.match(sticky.components[0].content, /^⚪ Reste \*\*9 caisses\*\* · en MPF : 9 · en Factory : 2 × 4 \+ 1$/);
const farmTop = top(body(ids()[7])).split('\n');
assert.match(farmTop[1], /^`▱{10}` \*\*0 %\*\* · 0 \/ 75 caisses déposées$/);
assert.match(farmTop[2], /^-# Farm · à déposer : Abandoned Ward \\\(Deadlands\\\) · 2 matériaux · envoyée par Ari <t:\d+:R>$/);
assert.equal(farmTop[3], '**Quand valider ?** Dès que tu déposes tes caisses de bmat, emat dans la stockpile.');
const bm = volet(/Farm bmat/, 'Matériaux Basiques');
assert.equal(bm.description, '0 / 50 caisses déposées · 5\u202f000 bmat');
assert.equal(bm.components[0].content, '⚪ Reste **50 caisses** (5\u202f000 bmat) · ≈ 10\u202f000 Ferraille à farmer');
assert.deepEqual(bm.components[1].components.map(x => x.label), ['Noter un dépôt…']);
const moveTop = top(body(ids()[8])).split('\n');
assert.match(moveTop[2], /^-# Déplacer · Abandoned Ward › Iron's End \\\(Deadlands\\\) · 2 objets · envoyée par Ari/);
assert.equal(moveTop[3], '**Quand valider ?** Dès que les caisses sont déposées à l’arrivée.');
assert.deepEqual(vols(body(ids()[8])), [{ label: '2 objets à déplacer', description: '90 caisses · 2 conteneurs', expanded: true, components: [{ type: 10, content: '⚪ 7,62 mm · **60**\n⚪ Bandages · **30**' }] }]);
assert.deepEqual(menus(body(ids()[8])), [{ type: 3, custom_id: 'skm:td:s:T3:0:0', min_values: 0, max_values: 1, placeholder: 'Noter un objet déplacé…',
  options: [{ label: '7,62 mm', value: '0', description: 'Reste 60 caisses' }, { label: 'Bandages', value: '1', description: 'Reste 30 caisses' }] }]);
assert.ok(!ids().some(id => /Brouillon/.test(JSON.stringify(body(id)))), 'brouillon jamais montré');
assert.ok(rep.more || ids().length === 9);
LIM('trois todolists (9 messages)');
step(`grosse todolist (50 crafts, ${TOTAL} caisses, 38 commandes de filtres) : 7 messages à la suite, « Quand valider ? » en haut de chaque type, limites de Discord tenues`);

/* 3. Valider la commande 1 (filtres) : un joueur du serveur sans compte du site, à son nom Discord ; réponse privée avec Annuler ; salon à jour */
reset();
let cid = btnOf(/Munitions/, 'Filtre de Masque à Gaz', 'Valider la commande 1');
assert.equal(cid, 'skr:td:v:T1:0:0:0');
assert.equal((await click('2001', cid, { nick: 'Vosk' })).status, 200);
let v = await vals('T1');
assert.equal(v.length, 1); assert.equal(v[0].q, 4); assert.equal(v[0].email, 'd:2001'); assert.equal(v[0].pseudo, 'Vosk'); assert.equal(v[0].line, 'GasMaskFilter:c');
assert.match(ephText(), /^### <:k_point_bleu:5> Commande 1 validée · Filtre de Masque à Gaz\n\+4 caisses · 4 \/ 150 caisses\n-# Erreur \? Annuler possible pendant 10 min\.$/);
const undoV = JSON.parse(eph()).components[0].components.find(c => c.type === 1).components[0].custom_id;
assert.equal(undoV, 'sku:td:' + v[0].id);
const gas2 = volet(/Munitions/, 'Filtre de Masque à Gaz');
assert.equal(gas2.description, '1 / 38 commandes · 4 / 150 caisses · Factory · urgent');
assert.match(gas2.components[0].content, /^🟣 Commande 1 · par Vosk \(4\)\n⚪ Commande 2 · \*\*4 caisses\*\*/);
assert.equal(gas2.components[1].components[0].label, 'Valider la commande 2');
assert.ok(DS.calls.filter(c => c.startsWith('PATCH /channels/')).length >= 1);
LIM('clic Valider');
step('Valider la commande 1 : noté au nom Discord (tout le serveur peut valider), réponse privée avec Annuler, volet à jour (commande 2 ensuite)');

/* 4. même bouton cliqué par quelqu'un d'autre sur un vieux message : commande déjà prise, rien noté */
reset();
await click('2002', cid, { nick: 'Mira' });
assert.equal((await vals('T1')).length, 1);
assert.match(ephText(), /La commande 1 vient d’être validée par quelqu’un d’autre/);
step('commande déjà validée : refus clair, rien noté en double');

/* 5. « Plusieurs… » : fenêtre de saisie rendue tout de suite (nom de l'objet, nombre de commandes) */
cid = btnOf(/Munitions/, 'Filtre de Masque à Gaz', 'Plusieurs…');
assert.equal(cid, 'skm:td:n:T1:0:0');
let r = await click('2002', cid, { nick: 'Mira' });
assert.equal(r.status, 200); assert.equal(r.json.type, 9);
assert.equal(r.json.data.title, 'Filtre de Masque à Gaz'); assert.equal(r.json.data.custom_id, 'skm:td:n:T1:0:0');
assert.deepEqual(r.json.data.components[0], { type: 18, label: 'Commandes lancées', description: 'Un nombre de 1 à 37, en chiffres · 4 caisses par commande',
  component: { type: 4, custom_id: 'n', style: 1, min_length: 1, max_length: 2, required: true, placeholder: '1 à 37' } });
r = await click('2002', cid, { locale: 'en-US' });
assert.equal(r.json.data.title, 'Gas Mask Filter'); assert.equal(r.json.data.components[0].label, 'Orders started');
step('« Plusieurs… » : fenêtre de saisie immédiate (titre = objet, nombre de commandes de 1 à 37), dans la langue du joueur');

/* 6. saisie : texte, 0, trop grand refusés ; « 3 » : 3 commandes de plus (12 caisses) */
for (const bad of ['trois', '3 caisses', '0', '38', '-2', '2.5', '']) {
  reset();
  await submit('2002', cid, bad, { nick: 'Mira' });
  assert.equal((await vals('T1')).length, 1, 'refusé : ' + bad);
  assert.match(ephText(), /Il faut un nombre de 1 à 37, en chiffres seulement : rien n’a été noté\./);
}
reset();
await submit('2002', cid, ' 3 ', { nick: 'Mira' });
v = await vals('T1');
assert.equal(v.length, 2); assert.equal(v[1].q, 12); assert.equal(v[1].pseudo, 'Mira');
assert.match(ephText(), /^### <:k_point_bleu:5> 3 commandes validées · Filtre de Masque à Gaz\n\+12 caisses · 16 \/ 150 caisses/);
assert.equal(volet(/Munitions/, 'Filtre de Masque à Gaz').description, '4 / 38 commandes · 16 / 150 caisses · Factory · urgent');
assert.match(volet(/Munitions/, 'Filtre de Masque à Gaz').components[0].content, /^🟣 Commandes 1 à 4 · par Mira \(12\), Vosk \(4\)\n⚪ Commande 5/);
LIM('saisie');
step('fenêtre : nombre seulement (texte, 0, trop grand, décimal, vide refusés, rien noté) ; « 3 » : 3 commandes notées d’un coup');

/* 7. Annuler : pas celle d'un autre ; la sienne dans les 10 min ; trop tard après */
reset();
await click('2002', undoV);
assert.equal((await vals('T1')).length, 2); assert.match(ephText(), /Seule la personne qui a validé peut annuler\./);
await click('2001', undoV);
assert.equal((await vals('T1')).length, 1); assert.match(ephText(), /^### Validation annulée · Filtre de Masque à Gaz\n−4 · 12 \/ 150 caisses$/);
await click('2001', undoV);
assert.match(ephText(), /Cette validation a déjà été annulée\./);
const mira = (await vals('T1'))[0].id;
await RAW.prepare('UPDATE vals SET at = ? WHERE id = ?').bind(now - 11 * 6e4, mira).run();
await click('2002', 'sku:td:' + mira);
assert.equal((await vals('T1')).length, 1); assert.match(ephText(), /Trop tard pour annuler \(10 min\)/);
step('Annuler : seulement sa validation, pendant 10 min (après : trop tard), deux fois : déjà annulée');

/* 8. MPF ou Factory au choix : une commande de chaque usine */
reset();
await click('2003', btnOf(/Munitions/, 'Bombe Collante Antichar', 'Valider Factory'), { nick: 'Kael' });
let s = (await vals('T1')).filter(x => x.line === 'StickyBomb:c');
assert.deepEqual(s.map(x => x.q), [4]);
assert.match(ephText(), /Commande Factory validée · Bombe Collante Antichar\n\+4 caisses · 4 \/ 9 caisses/);
await click('2003', btnOf(/Munitions/, 'Bombe Collante Antichar', 'Valider MPF'), { nick: 'Kael' });
s = (await vals('T1')).filter(x => x.line === 'StickyBomb:c');
assert.deepEqual(s.map(x => x.q), [4, 5], 'MPF : ce qui reste (5 caisses)');
assert.ok(!volet(/Munitions/, 'Bombe Collante Antichar'), 'objet fini : plus de volet à lui');
const fin = msgsOf(/Munitions/).flatMap(id => vols(body(id))).find(it => it.label === 'Terminé');
assert.equal(fin.description, '1 objet · Bombe Collante Antichar');
assert.equal(fin.components[0].content, '🟣 **Bombe Collante Antichar** · 9 caisses · par Kael (9)');
step('MPF ou Factory au choix : un bouton par usine ; objet fini dans le volet « Terminé »');

/* 9. farm : caisses déposées (gardées en ressource ramenée, comme le site) ; déplacement : caisses déplacées */
reset();
const farmCid = btnOf(/Farm bmat/, 'Matériaux Basiques', 'Noter un dépôt');
r = await click('1001', farmCid);
assert.equal(r.json.data.components[0].label, 'Caisses déposées');
assert.equal(r.json.data.components[0].description, 'Un nombre de 1 à 50, en chiffres · 1 caisse = 100 bmat');
await submit('1001', farmCid, '20');
v = await vals('T2');
assert.equal(v[0].q, 4000, '20 caisses de bmat = 4 000 de ferraille ramenée (unité du site)'); assert.equal(v[0].pseudo, 'Kaelen', 'pseudo du site s’il a un compte');
assert.match(ephText(), /Dépôt noté · Matériaux Basiques\n\+20 caisses · 20 \/ 50 caisses/);
assert.match(top(body(msgsOf(/Farm bmat/)[0])), /`▰▰▱{8}` \*\*26 %\*\* · 20 \/ 75 caisses déposées/);
r = await choose('2004', /Vers le front/, '7,62 mm');
const mv = r.json.data.custom_id;
assert.equal(mv, 'skm:td:n:T3:0:0'); assert.equal(r.json.data.title, '7,62 mm');
assert.equal(r.json.data.components[0].description, "Un nombre de 1 à 60, en chiffres · Abandoned Ward › Iron's End (Deadlands)");
await submit('2004', mv, '60', { nick: 'Lou' });
assert.equal((await vals('T3'))[0].q, 60);
assert.match(ephText(), /Déplacement noté · 7,62 mm\n\+60 caisses · 60 \/ 60 caisses/);
assert.deepEqual(vols(body(msgsOf(/Vers le front/)[0])).map(it => [it.label, it.components[0].content]), [['1 objet à déplacer', '⚪ Bandages · **30**'], ['Terminé', '🟣 **7,62 mm** · 60 caisses · par Lou (60)']]);
// menu remis à vide, ou valeur abîmée : texte privé, rien noté
r = await choose('2004', /Vers le front/, 'Bandages', { values: [] });
assert.deepEqual([r.json.type, r.json.data.flags, r.json.data.content], [4, 64, 'Rien de choisi : ouvre le menu et prends l’objet déplacé.']);
for (const v2 of ['', 'x', '-1', '7', '1.5']) { r = await choose('2004', /Vers le front/, 'Bandages', { values: [v2] }); assert.equal(r.json.type, 4); assert.match(r.json.data.content, /La todolist vient de changer/); }
assert.match((await choose('2004', /Vers le front/, 'Bandages', { values: ['0'] })).json.data.content, /^7,62 mm est déjà terminé\.$/);
step('farm : caisses déposées (20 caisses = 4 000 de ferraille comme sur le site, pseudo du site) ; déplacement : objet pris dans le menu, puis caisses déplacées');

/* 10. todolist modifiée par un admin entre-temps (version) : refus, rien noté ; message remis à jour au passage suivant */
const bd = await winOf('2004', /Vers le front/, 'Bandages');
await RAW.prepare('UPDATE todos SET ver = ver + 1 WHERE id = ?').bind('T3').run();
reset();
r = await choose('2004', /Vers le front/, 'Bandages');
assert.equal(r.json.type, 4); assert.equal(r.json.data.flags, 64); assert.match(r.json.data.content, /La todolist vient de changer/);
await submit('2004', bd, '5');
assert.equal((await vals('T3')).length, 1); assert.match(ephText(), /La todolist vient de changer/);
rep = await cron();
assert.ok(rep.edited >= 1, 'Cron : empreinte changée, salon remis à jour');
assert.equal(await winOf('2004', /Vers le front/, 'Bandages'), 'skm:td:n:T3:1:1');
step('todolist modifiée entre-temps : fenêtre et saisie refusées, rien noté ; le Cron voit le changement et remet le message à jour');

/* 11. dernière saisie : todolist terminée, merci aux joueurs ; retirée du salon 30 min après */
reset();
await submit('2004', await winOf('2004', /Vers le front/, 'Bandages'), '30', { nick: 'Lou' });
assert.equal((await sql("SELECT state FROM todos WHERE id = 'T3'"))[0].state, 'done');
assert.match(ephText(), /Todolist terminée, merci à tous !/);
const endTop = top(body(msgsOf(/Vers le front/)[0]));
assert.match(endTop, /`▰{10}` \*\*100 %\*\* · 90 \/ 90 caisses déplacées\n-# Déplacer · terminée <t:\d+:R> · retirée du salon <t:\d+:R>\nMerci à \*\*Lou\*\* \(90 caisses\)\./);
assert.equal(msgsOf(/Vers le front/).length, 1); assert.ok(!buttons(body(msgsOf(/Vers le front/)[0])).some(x => x.custom_id), 'plus de bouton à valider');
reset();
rep = await cron();
assert.equal(rep.skipped, undefined);
assert.equal(DS.calls.filter(c => !c.startsWith('GET /applications')).length, 0, 'rien de changé : aucun message modifié');
const before = ids().length, realNow = Date.now;
Date.now = () => realNow() + 31 * 6e4;   // 31 min plus tard
reset();
try { rep = await cron(); } finally { Date.now = realNow; }
assert.equal(ids().length, before - 1); assert.ok(!msgsOf(/Vers le front/).length, 'retirée 30 min après');
step('todolist terminée : 100 %, merci aux joueurs, plus de bouton ; retirée du salon 30 min après (Cron)');

/* 12. Cron calme : rien de neuf, une requête D1 et aucun appel réseau ; changement fait sur le site (sans passage) : vu */
reset();
let w = []; await worker.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w);
assert.equal(DS.calls.length, 0); assert.ok(Q.n <= 3, 'Cron calme : ' + Q.n + ' requêtes');
await RAW.prepare("INSERT INTO vals (id, list, line, q, at, email, pseudo) VALUES ('Vx', 'T1', 'RifleAmmo:c', 9, ?, 'd:3001', 'Ari')").bind(Date.now()).run();
reset();
rep = await cron();
assert.ok(rep.edited >= 1);
assert.equal(volet(/Munitions/, '7,62 mm').description, '1 / 3 commandes · 9 / 27 caisses · MPF · urgent');
// dernier passage fait par une version d'avant (autre présentation des messages) : le premier Cron refait le salon, sans attendre 6 h
const avant = await cron();
assert.match(avant.sig, /^\d+\./);
await RAW.prepare("UPDATE meta SET v = ? WHERE k = 'dct:last'").bind(JSON.stringify({ ...avant, sig: avant.sig.replace(/^\d+\./, ''), at: 1 + Date.now() - 6e4 })).run();
rep = await cron();
assert.ok(rep.sig === avant.sig && rep.at > avant.at - 5e3 && !rep.err, JSON.stringify(rep));
step('Cron : ne repasse pas si rien n’a changé (aucun appel réseau) ; une validation faite sur le site sans passage est vue au Cron suivant ; nouvelle présentation des messages : salon refait tout de suite');

/* 13. grosse saisie d'un coup et autres langues : réponse privée en anglais ; salons des stockpiles et Engine Rooms intacts */
reset();
const rifle = btnOf(/Munitions/, '7,62 mm', 'Plusieurs…');
await submit('2005', rifle, '2', { locale: 'en-US', nick: 'Zed' });
assert.match(ephText(), /^### <:k_point_bleu:5> 2 orders validated · 7.62mm\n\+18 crates · 27 \/ 27 crates/);
assert.ok(!volet(/Munitions/, '7,62 mm'));
assert.deepEqual([...DS.chans.keys()], [CT]);
step('réponse privée dans la langue du joueur (anglais) ; seul le salon des todolists est touché');

/* 14. salon pareil que celui des stockpiles ou des Engine Rooms : refusé (rien envoyé) ; sans réglage : arrêté */
for (const e2 of [{ ...env, STOCK_CHANNEL: CT }, { ...env, ENGINE_CHANNEL: CT }, { ...env, TODO_CHANNEL: '' }]) {
  reset();
  const r2 = await syncTodoChannel(e2, Date.now(), {});
  assert.equal(r2.skipped, 'config'); assert.equal(DS.calls.length, 0);
}
void CS; void CE;
step('salon des todolists identique à un autre salon, ou vide : rien envoyé');

/* 15. clics mal formés : signature, serveur, type ; fenêtre d'un autre salon refusée */
r = await interact({ type: 3, application_id: APP, guild_id: '1', token: 't', data: { custom_id: 'skm:td:n:T1:0:0' }, member: member('1') });
assert.equal(r.status, 400);
r = await interact({ type: 5, application_id: APP, guild_id: GUILD, token: 't', data: { custom_id: 'skr:td:v:T1:0:0:1' }, member: member('1') });
assert.equal(r.status, 400, 'saisie de fenêtre : seulement skm:');
r = await interact({ type: 3, application_id: APP, guild_id: GUILD, token: 't', data: { custom_id: 'skm:er:x' }, member: member('1') });
assert.equal(r.status, 400, 'fenêtre : seulement le salon des todolists');
step('clics mal formés refusés (autre serveur, saisie sans fenêtre, fenêtre d’un autre salon)');

/* 16. deux todolists au maximum du site (80 objets chacune, dont des objets MPF ou Factory au choix) : 10 messages chacune environ,
   envoyés en un ou plusieurs passages (au plus 40 appels réseau par passage), toujours à la suite et dans les limites */
const pool80 = S.objets.filter(o => o[1] && !['Vehicles', 'Structures'].includes(o[2])).map(o => o[0] + ':c').slice(0, 80);
for (const id of ['T5', 'T6']) await list(id, 'craft', 'Grosse commande ' + id, pool80.map((k, j) => ({ key: k, n: 10 + (j % 9), mpf: j % 7 === 0 || j % 2 === 0, fac: j % 7 === 0 || j % 2 === 1, urgent: j % 11 === 0 })), { at: now - 30 * 6e4 + (id === 'T6' ? 1000 : 0) });
let passes = 0;
do { reset(); rep = await cron(); LIM('passage ' + (passes + 1)); passes++; } while (rep.more && passes < 8);
assert.ok(!rep.more && !rep.err, 'tout envoyé en ' + passes + ' passages');
assert.ok(passes >= 1);
for (const id of ['T5', 'T6']) {
  const m = msgsOf(new RegExp('Grosse commande ' + id));
  const at = ids().indexOf(m[0]);
  assert.deepEqual(ids().slice(at, at + m.length), m, id + ' : messages à la suite');
  assert.equal(m.reduce((s2, x) => s2 + vols(body(x)).length, 0), 80, id + ' : 80 volets');
  m.forEach((x, k) => { checkLimits(body(x)); if (k) assert.match(top(body(x)), new RegExp(`message ${k + 1} sur ${m.length}`)); });
  assert.ok(m.length >= 10 && m.length <= 14, id + ' : ' + m.length + ' messages');
}
step(`deux todolists de 80 objets : ${msgsOf(/Grosse commande T5/).length} + ${msgsOf(/Grosse commande T6/).length} messages à la suite, envoyés en ${passes} passage${passes > 1 ? "s" : ""}, limites tenues`);

/* 17. fenêtre du train (todoTrain) : un membre crée d'un coup ses deux déplacements (deux villes de départ), le site demande le salon
   (todoSalon) : messages au bon endroit, dans l'ordre, puis déplacement noté depuis Discord */
const sid = n => 'c0de'.repeat(15) + String(n).padStart(4, '0');
for (const [n, key] of [[1, 'd:3001'], [2, 'd:1001'], [3, 'd:1002']]) await RAW.prepare('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?)').bind(hex(await crypto.subtle.digest('SHA-256', enc(sid(n)))), key, Date.now()).run();
const ARI = 1, KAELEN = 2;
const api = async (n, action, p = {}) => (await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ action, session: sid(n), ...p }) }), env)).json();
const nLists = async () => (await sql('SELECT COUNT(*) AS n FROM todos'))[0].n;
const AW = 'V:Deadlands|Abandoned Ward', lines = (from, n, q) => pool.slice(from, from + n).map(key => ({ key, n: q }));
const train = [{ from: 'V:Reaching Trail|Brodytown', to: AW, title: 'Train → Abandoned Ward', note: 'À prendre dans : Public (300 caisses), 01 (100 caisses)', lines: lines(0, 20, 20) },
  { from: 'V:Reaching Trail|Mousetrap', to: AW, title: 'Train → Abandoned Ward', note: 'À prendre dans : @everyone (260 caisses)', lines: lines(5, 13, 20) }];
reset();
const n0 = await nLists();
r = await api(KAELEN, 'todoTrain', { lists: train });
assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.data.length, 2); assert.equal(await nLists(), n0 + 2);
assert.deepEqual(r.data.map(x => [x.type, x.state, x.by, x.from, x.to, x.lines.length, x.vals.length]), [['move', 'open', 'Kaelen', train[0].from, AW, 20, 0], ['move', 'open', 'Kaelen', train[1].from, AW, 13, 0]]);
assert.deepEqual(r.data[0].lines, train[0].lines, 'objets dans l’ordre des conteneurs');
LIM('todoTrain');
const made = r.data.map(x => x.id);
assert.ok(made[0] < made[1]);
assert.deepEqual((await api(ARI, 'todoList')).data.lists.filter(x => made.includes(x.id)).map(x => x.by), ['Kaelen', 'Kaelen'], 'visibles par tous sur le site');
reset();
r = await api(KAELEN, 'todoSalon');
assert.ok(r.ok && r.data.sent >= 1, JSON.stringify(r));
for (let k = 0; k < 6 && (await cron()).more; k++) reset();
const tr = msgsOf(/Train → Abandoned Ward/), mine = id => tr.filter(m => JSON.stringify(body(m)).includes(':' + id + ':'));
assert.deepEqual(made.map(id => mine(id).length), [1, 1], 'un seul message par déplacement');
assert.deepEqual(ids().slice(ids().indexOf(tr[0])), tr, 'à la suite, dans l’ordre du train, en bas du salon');
tr.forEach(m => { checkLimits(body(m)); assert.deepEqual(body(m).allowed_mentions, { parse: [] }, 'aucune mention'); });
const trTop = top(body(tr[0])).split('\n');
assert.match(trTop[0], /^## <:k_todo:\d+> Train → Abandoned Ward$/);
assert.match(trTop[1], /^`▱{10}` \*\*0 %\*\* · 0 \/ 400 caisses déplacées$/);
assert.match(trTop[2], /^-# Déplacer · Brodytown \\\(Reaching Trail\\\) › Abandoned Ward \\\(Deadlands\\\) · 20 objets · envoyée par Kaelen <t:\d+:R>$/);
assert.equal(trTop[3], '**Quand valider ?** Dès que les caisses sont déposées à l’arrivée.');
assert.match(trTop[4], /^À prendre dans : Public \\\(300 caisses\\\), 01 \\\(100 caisses\\\)$/);
assert.deepEqual([vols(body(tr[0]))[0].label, vols(body(tr[0]))[0].description, menus(body(tr[0]))[0].options.length], ['20 objets à déplacer', '400 caisses · 7 conteneurs', 20]);
await submit('2004', await winOf('2004', /Train → Abandoned Ward/, menus(body(tr[0]))[0].options[0].label), '20', { nick: 'Lou' });
assert.deepEqual((await vals(made[0])).map(x => [x.line, x.q, x.pseudo]), [[train[0].lines[0].key, 20, 'Lou']]);
step('fenêtre du train : un membre crée ses deux déplacements d’un coup, dans le salon tout de suite et dans l’ordre ; déplacement noté depuis Discord');

/* 18. todoTrain : que des déplacements neufs, tous ou aucun ; modifier et supprimer restent aux admins ; pas un membre : refusé */
const n1 = await nLists(), bad = async (lists, code, p = {}) => { const x = await api(KAELEN, 'todoTrain', { lists, ...p }); assert.equal(x.ok, false, JSON.stringify(x)); assert.equal(x.error, code, String(JSON.stringify(lists)).slice(0, 80)); };
const one = train[0];
for (const l of [undefined, [], {}, [null], ['x'], Array(21).fill(one), [{ ...one, lines: [] }], [{ ...one, lines: lines(0, 1, 5).concat(lines(0, 1, 6)) }], [{ ...one, lines: Array.from({ length: 81 }, (_, i) => ({ key: 'K' + i, n: 1 })) }],
  [{ ...one, from: AW }], [{ ...one, from: 'H:Reaching Trail' }], [{ ...one, to: '' }], [{ ...one, title: 'T'.repeat(81) }], [{ ...one, note: 'n'.repeat(301) }]]) await bad(l, 'invalid_text');
await bad([{ ...one, lines: [{ key: 'Cloth:c', n: 0 }] }], 'invalid_number');
await bad([one, { ...one, from: AW }], 'invalid_text');   // la 2e est refusée : la 1re n'est pas créée
assert.equal(await nLists(), n1, 'rien créé');
r = await api(KAELEN, 'todoTrain', { id: made[0], lists: [{ ...one, id: made[0], type: 'craft', state: 'done', createdBy: 'd:3001' }] });
assert.ok(r.ok && !made.includes(r.data[0].id)); assert.deepEqual([r.data[0].type, r.data[0].state, r.data[0].by], ['move', 'open', 'Kaelen'], 'identifiant, type, état et auteur envoyés : pas lus');
assert.equal(await nLists(), n1 + 1); assert.equal((await vals(made[0])).length, 1, 'la première n’a pas bougé');
for (const [a, p] of [['todoSave', { id: made[0], type: 'move', ...one, send: true }], ['todoSave', { type: 'move', ...one, send: true }], ['todoDelete', { id: made[0] }]]) assert.equal((await api(KAELEN, a, p)).error, 'forbidden', a + ' : admins seulement');
await RAW.prepare("UPDATE meta SET v = ? WHERE k = 'users'").bind(JSON.stringify([['d:3001', 'Ari', 'admin'], ['d:1001', 'Kaelen', 'member'], ['d:1002', 'Recrue', 'pending']])).run();
r = await api(3, 'todoTrain', { lists: train });
assert.equal(r.ok, false); assert.equal(await nLists(), n1 + 1, 'compte pas validé : rien créé (' + r.error + ')');
assert.ok((await api(ARI, 'todoDelete', { id: made[1] })).ok, 'un admin la supprime');
step('todoTrain : trajets, objets, quantités et textes contrôlés, tout ou rien ; toujours une nouvelle todolist ; modifier et supprimer : admins ; compte pas validé refusé');

/* 19. farming d'urgence : coché sur un matériau et pas sur l'autre ; noté dans la base, volet ouvert et « urgent » dans le salon, plus rien
   d'urgent une fois déposé, de nouveau si le dépôt est annulé ; retiré ou changé de matériau avec « Modifier » ; jamais sur un déplacement */
const NF = new Intl.NumberFormat('fr-FR'), salon = async () => { reset(); const x = await api(ARI, 'todoSalon'); assert.ok(x.ok, JSON.stringify(x)); for (let k = 0; k < 6 && (await cron()).more; k++) reset(); };
const cloth = { key: 'Cloth:c', n: 2500, raw: 5000 }, wood = { key: 'Wood:c', n: 400, raw: 8000 };
const farm = (a, b, p = {}) => ({ type: 'farm', title: 'Farm pour le front', place: AW, lines: [{ ...cloth, urgent: a }, { ...wood, urgent: b }], ...p });
const F1 = /Farm pour le front/, sub = () => top(body(msgsOf(F1)[0])).split('\n')[2], BMAT = 'Matériaux Basiques', RMAT = 'Matériaux Raffinés';
r = await api(ARI, 'todoSave', farm(false, true, { send: true }));
assert.ok(r.ok, JSON.stringify(r));
assert.deepEqual(r.data.lines, [cloth, { ...wood, urgent: true }], 'urgent : noté seulement sur le matériau coché');
const f1 = r.data.id, stored = async () => JSON.parse((await sql('SELECT lines FROM todos WHERE id = ?', f1))[0].lines);
assert.deepEqual(await stored(), [cloth, { ...wood, urgent: true }]);
assert.deepEqual((await api(KAELEN, 'todoList')).data.lists.find(x => x.id === f1).lines[1], { ...wood, urgent: true }, 'vu par tous les membres sur le site');
await salon();
assert.equal(msgsOf(F1).length, 1); checkLimits(body(msgsOf(F1)[0]));
assert.match(sub(), /^-# Farm · à déposer : Abandoned Ward \\\(Deadlands\\\) · 2 matériaux · <a:k_pulse_rouge:3> 1 urgent · envoyée par Ari <t:\d+:R>$/);
assert.deepEqual([volet(F1, BMAT), volet(F1, RMAT)].map(it => [it.description, it.expanded]),
  [[`0 / 25 caisses déposées · ${NF.format(2500)} bmat`, false], ['0 / 20 caisses déposées · 400 rmat · urgent', true]], 'matériau urgent : volet ouvert');
await submit('2004', btnOf(F1, RMAT, 'Noter un dépôt'), '20', { nick: 'Lou' });
assert.ok(!volet(F1, RMAT) && !/urgent/.test(JSON.stringify(body(msgsOf(F1)[0]))), 'tout déposé : plus rien d’urgent');
r = await api(ARI, 'todoUndo', { id: (await vals(f1))[0].id });
assert.ok(r.ok); await salon();
assert.match(sub(), / 1 urgent · /); assert.equal(volet(F1, RMAT).expanded, true, 'dépôt annulé : de nouveau urgent');
r = await api(ARI, 'todoSave', farm(true, true, { id: f1 }));
assert.deepEqual(r.data.lines.map(l => l.urgent), [true, true]); await salon();
assert.match(sub(), / 2 urgents · /);
r = await api(ARI, 'todoSave', farm(false, false, { id: f1 }));
assert.deepEqual(await stored(), [cloth, wood], 'retiré : la ligne redevient celle d’avant'); await salon();
assert.ok(!/urgent/.test(JSON.stringify(body(msgsOf(F1)[0])))); assert.deepEqual([volet(F1, BMAT), volet(F1, RMAT)].map(it => it.expanded), [false, false]);
assert.equal((await api(KAELEN, 'todoSave', farm(true, true, { id: f1 }))).error, 'forbidden', 'admins seulement');
r = await api(ARI, 'todoSave', { type: 'move', from: 'V:Reaching Trail|Brodytown', to: AW, lines: [{ key: 'Cloth:c', n: 60, urgent: true }] });
assert.deepEqual(r.data.lines, [{ key: 'Cloth:c', n: 60 }], 'déplacement : pas d’urgence');
for (const id of [f1, r.data.id]) assert.ok((await api(ARI, 'todoDelete', { id })).ok);
step('farming d’urgence : noté sur le matériau coché, volet ouvert et « urgent » dans le salon, plus rien une fois déposé, de nouveau si annulé ; retiré avec « Modifier » ; jamais sur un déplacement');

/* 20. « Tout valider » : en bas d'un déplacement seulement ; fenêtre (ce qui reste, qui a aidé), rien noté avant son envoi ; envoyée : ce qui
   reste de chaque objet, au nom du joueur, sans toucher à ce que les autres ont validé ; Annuler retire tout */
const MV = /Renfort du front/, foot = id => kids(body(id)).filter(c => c.type === 1).flatMap(c => c.components.filter(z => z.type === 2).map(z => z.label));
const mvLines = [{ key: 'RifleAmmo:c', n: 40 }, { key: 'Bandages:c', n: 20 }, { key: 'SoldierSupplies:c', n: 60 }, { key: 'TruckW', n: 2 }];
r = await api(KAELEN, 'todoTrain', { lists: [{ from: 'V:Reaching Trail|Brodytown', to: AW, title: 'Renfort du front', note: '', lines: mvLines }] });
const t1 = r.data[0].id, stateOf = async id => (await sql('SELECT state FROM todos WHERE id = ?', id))[0].state, qs = async id => (await vals(id)).map(v => [v.line, v.q, v.pseudo]);
await salon();
ids().forEach(id => checkLimits(body(id)));
const avec = ids().filter(id => foot(id).includes('Tout valider'));
assert.deepEqual(avec.map(id => buttons(body(id)).find(x => x.label === 'Tout valider').custom_id.split(':')[3]).sort(), (await sql("SELECT id FROM todos WHERE state = 'open' AND ttype = 'move' ORDER BY id")).map(x => x.id), 'un bouton par déplacement en cours, jamais ailleurs');
assert.ok(avec.length >= 3 && avec.every(id => foot(id)[1] === 'Ouvrir la todolist sur le site'), 'en bas du message');
assert.deepEqual(foot(msgsOf(MV)[0]), ['Tout valider', 'Ouvrir la todolist sur le site']);
assert.deepEqual([vols(body(msgsOf(MV)[0]))[0].description, vols(body(msgsOf(MV)[0]))[0].components[0].content.split('\n').at(-1).replace(/^⚪ .* · /, '')], ['120 caisses et 2 véhicules ou structures · 2 conteneurs', '**×2**'], 'véhicules à part');
await submit('2004', await winOf('2004', MV, '7,62 mm'), '40', { nick: 'Lou' });
await submit('2004', await winOf('2004', MV, 'Bandages'), '8', { nick: 'Lou' });
assert.match(vols(body(msgsOf(MV)[0]))[0].components[0].content, /^⚪ Bandages · reste \*\*12\*\* sur 20 · par Lou \(8\)\n/);
const allOf = (re = MV) => buttons(body(msgsOf(re)[0])).find(x => x.label === 'Tout valider').custom_id, undoOf = () => JSON.parse(eph()).components[0].components.find(c => c.type === 1).components[0].custom_id;
const q1 = allOf();
assert.match(q1, /^skm:td:a:/);
reset();
r = await click('2006', q1, { nick: 'Nova' });
assert.deepEqual(r.json, { type: 9, data: { custom_id: q1, title: 'Valider tout le déplacement ?', components: [
  { type: 10, content: '**Renfort du front**\nReste **72 caisses et 2 véhicules ou structures** à déplacer.\n-# Seulement quand tout est déposé à l’arrivée.' },
  { type: 18, label: 'Qui a aidé ?', description: 'Facultatif, 25 personnes au plus. Ton nom y est déjà.', component: { type: 5, custom_id: 'p', placeholder: 'Choisis ceux qui ont aidé…', required: false, min_values: 0, max_values: 25 } },
  { type: 18, label: 'Ajouter tout mon salon vocal', description: 'Tous ceux qui sont en vocal avec toi, en plus des noms choisis.', component: { type: 23, custom_id: 'o' } }] } });
assert.equal((await vals(t1)).length, 2, 'fenêtre : rien noté'); assert.equal(net(), 0, 'fenêtre : aucun appel réseau (Discord attend 3 s au plus)');
for (const [l, re] of [['en-US', /^\*\*Renfort du front\*\*\n\*\*72 crates and 2 vehicles or structures\*\* left to move\./], ['zh-CN', /^\*\*Renfort du front\*\*\n还有 \*\*72 箱和 2 辆载具或结构\*\* 需要运送。/]]) {
  const f = (await click('2006', q1, { locale: l })).json.data;
  assert.match(f.components[0].content, re); assert.ok(f.title.length <= 45 && f.components.length <= 5);
  f.components.slice(1).forEach(x => assert.ok(x.label.length <= 45 && x.description.length <= 100 && (x.component.placeholder || '').length <= 150));
}
reset();
await tout('2006', q1, [], false, { nick: 'Nova' });
LIM('Tout valider');
assert.deepEqual(await qs(t1), [['RifleAmmo:c', 40, 'Lou'], ['Bandages:c', 8, 'Lou'], ['Bandages:c', 12, 'Nova'], ['SoldierSupplies:c', 60, 'Nova'], ['TruckW', 2, 'Nova']], 'ce qui reste, au nom de Nova');
assert.equal(await stateOf(t1), 'done'); assert.ok((await vals(t1)).every(v => v.avec === ''), 'personne choisi : rien de plus');
assert.equal(ephText(), '### <:k_point_bleu:5> Tout est validé · Renfort du front\n+72 caisses et 2 véhicules ou structures\nTodolist terminée, merci à tous !\n-# Erreur ? Annuler possible pendant 10 min.');
assert.match(top(body(msgsOf(MV)[0])), /`▰{10}` \*\*100 %\*\* · 122 \/ 122 déplacés\n-# Déplacer · terminée .*\nMerci à \*\*Nova\*\* \(74\), \*\*Lou\*\* \(48\)\./);
assert.deepEqual(foot(msgsOf(MV)[0]), ['Ouvrir la todolist sur le site'], 'plus de « Tout valider »'); assert.equal(menus(body(msgsOf(MV)[0])).length, 0);
const undoAll = undoOf(), lot = undoAll.slice('sku:td:'.length);
assert.deepEqual((await vals(t1)).slice(2).map(v => v.id), [1, 2, 3].map(k => lot + '.' + k));
for (const uid of ['2006', '2004']) { await tout(uid, q1); assert.match(ephText(), /^Cette todolist est déjà terminée\.$/); }   // fenêtres restées ouvertes
assert.match((await click('2004', q1)).json.data.content, /^Cette todolist est déjà terminée\.$/); assert.equal((await vals(t1)).length, 5, 'rien en double');
await click('2004', undoAll); assert.match(ephText(), /Seule la personne qui a validé peut annuler\./);
assert.equal((await api(KAELEN, 'todoUndo', { id: lot })).error, 'forbidden', 'site : pas celle d’un autre');
reset();
await click('2006', undoAll);
assert.equal(ephText(), '### Validation annulée · Renfort du front\n−72 caisses et 2 véhicules ou structures');
assert.deepEqual(await qs(t1), [['RifleAmmo:c', 40, 'Lou'], ['Bandages:c', 8, 'Lou']], 'les validations des autres gardées'); assert.equal(await stateOf(t1), 'open');
assert.ok(foot(msgsOf(MV)[0]).includes('Tout valider')); LIM('tout annuler');
await click('2006', undoAll); assert.match(ephText(), /Cette validation a déjà été annulée\./);
await tout('2006', q1); assert.match(ephText(), /La todolist vient de changer/); assert.equal((await vals(t1)).length, 2, 'ancienne fenêtre : rien noté');
// boutons d'avant la fenêtre (messages pas encore refaits) : rien noté, passage sur le salon tout de suite
const passe = async () => JSON.parse((await sql("SELECT v FROM meta WHERE k = 'dct:last'"))[0].v).at;
for (const k of ['skr', 'sku']) {
  const at0 = await passe(); await new Promise(ok2 => setTimeout(ok2, 5));
  await click('2006', q1.replace('skm:', k + ':')); assert.match(ephText(), /La todolist vient de changer/); assert.equal((await vals(t1)).length, 2); assert.ok(await passe() > at0, k);
}
// trop tard après 10 min
await salon();
await tout('2006', allOf(), [], false, { nick: 'Nova' });
const late = undoOf();
await RAW.prepare('UPDATE vals SET at = at - ? WHERE list = ? AND pseudo = ?').bind(11 * 6e4, t1, 'Nova').run();
await click('2006', late); assert.match(ephText(), /Trop tard pour annuler \(10 min\)/); assert.equal((await vals(t1)).length, 5);
step('« Tout valider » : en bas des déplacements seulement ; fenêtre (3 langues), puis tout ce qui reste au nom du joueur ; fenêtre restée ouverte : rien en double ; Annuler retire tout, 10 min, sa validation seulement');

/* 21. « Tout valider » depuis le site (todoValidate, all) : membre ; craft, farm, brouillon et todolist inconnue refusés ; déjà finie : rien de plus ;
   annulé d'un coup par un admin, ou objet par objet */
r = await api(ARI, 'todoUndo', { id: late.slice('sku:td:'.length) });
assert.ok(r.ok, 'admin : sans limite de temps'); assert.equal(r.data.state, 'open'); assert.equal(r.data.vals.length, 2);
r = await api(KAELEN, 'todoValidate', { id: t1, all: true });
assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.data.state, 'done'); assert.deepEqual(r.data.done, Object.fromEntries(mvLines.map(l => [l.key, l.n])));
assert.deepEqual(r.data.vals.slice(2).map(v => [v.line, v.q, v.who, v.mine]), [['Bandages:c', 12, 'Kaelen', true], ['SoldierSupplies:c', 60, 'Kaelen', true], ['TruckW', 2, 'Kaelen', true]]);
const vid = r.data.vals[3].id;
assert.equal((await api(KAELEN, 'todoValidate', { id: t1, all: true })).data.vals.length, 5, 'déjà finie : rien de plus');
r = await api(KAELEN, 'todoUndo', { id: vid });
assert.deepEqual([r.data.state, r.data.vals.length], ['open', 4], 'un seul objet annulé');
r = await api(KAELEN, 'todoValidate', { id: t1, all: true });
assert.deepEqual([r.data.state, r.data.vals.length], ['done', 5]); assert.notEqual(r.data.vals[4].id, vid);
r = await api(KAELEN, 'todoUndo', { id: vid.slice(0, vid.lastIndexOf('.')) });
assert.deepEqual([r.data.state, r.data.vals.map(v => v.line).join()], ['open', 'RifleAmmo:c,Bandages:c,SoldierSupplies:c'], 'le premier lot : ce qui n’avait pas déjà été annulé');
for (const [id, code] of [['T1', 'invalid_text'], ['T2', 'invalid_text'], ['T4', 'not_found'], ['', 'not_found'], ['Tx', 'not_found']]) assert.equal((await api(KAELEN, 'todoValidate', { id, all: true })).error, code, id);
for (const id of ['', '.', undefined, lot.slice(0, 3)]) assert.equal((await api(ARI, 'todoUndo', { id })).error, 'not_found', 'numéro de lot : en entier');
assert.ok((await api(ARI, 'todoDelete', { id: t1 })).ok); await salon(); assert.equal(msgsOf(MV).length, 0);
step('« Tout valider » depuis le site : déplacements seulement, rien en double, annulé d’un coup ou objet par objet, la sienne ou un admin');

/* 22. ceux qui ont aidé, choisis dans la fenêtre : gardés avec chaque objet (pseudo du site, sinon nom du serveur), ni robot ni soi ; remerciés
   ensemble ; repris si la même personne recommence, 30 min ; objets finis d'une todolist agrandie ensuite : « et 3 autres » */
const NUIT = /Train de nuit/, nuit = async () => { const x = await api(KAELEN, 'todoTrain', { lists: [{ from: 'V:Reaching Trail|Brodytown', to: AW, title: 'Train de nuit', note: '', lines: mvLines.slice(0, 3) }] }); await salon(); return x.data[0].id; };
const names = async id => [...new Set((await vals(id)).map(v => v.avec))].map(a => a && JSON.parse(a)), thanks = re => top(body(msgsOf(re)[0])).split('\n').at(-1);
let t2 = await nuit();
await submit('2004', await winOf('2004', NUIT, '7,62 mm'), '40', { nick: 'Lou' });
reset();
await tout('2006', allOf(NUIT), ['2007', '2004', '1001', '9001', '2006', '2007'], false, { nick: 'Nova' });
LIM('Tout valider avec des noms');
assert.deepEqual((await vals(t2)).map(v => [v.line, v.q, v.pseudo, !!v.avec]), [['RifleAmmo:c', 40, 'Lou', false], ['Bandages:c', 20, 'Nova', true], ['SoldierSupplies:c', 60, 'Nova', true]]);
assert.deepEqual((await names(t2))[1], [['d:2007', '⚓ Mira | 米拉 🌙'], ['d:2004', 'Lou'], ['d:1001', 'Kaelen']], 'pseudo du site s’il y en a un ; ni robot, ni soi, une fois chacun');
assert.equal(ephText(), '### <:k_point_bleu:5> Tout est validé · Train de nuit\n+80 caisses, avec **Mira**, **Lou** et **Kaelen**\nTodolist terminée, merci à tous !\n-# Erreur ou nom à changer ? Annuler possible pendant 10 min, les noms choisis sont gardés.');
assert.equal(thanks(NUIT), 'Merci à **Nova**, **Mira**, **Lou** et **Kaelen** (80 caisses ensemble), **Lou** (40 caisses).');
checkLimits(body(msgsOf(NUIT)[0]));
await click('2006', undoOf());
assert.equal((await vals(t2)).length, 1);
const pre = async (uid, re = NUIT) => ((await click(uid, allOf(re))).json.data.components[1].component.default_values || []).map(x => { assert.equal(x.type, 'user'); return x.id; });
assert.deepEqual([await pre('2006'), await pre('2004')], [['2007', '2004', '1001'], []], 'fenêtre rouverte : ses choix, pas ceux d’un autre');
await RAW.prepare("UPDATE meta SET at = at - ? WHERE k LIKE 'dct:avec:%'").bind(31 * 6e4).run();
assert.deepEqual(await pre('2006'), [], 'après 30 min : vide');
await tout('2006', allOf(NUIT), ['2008'], false, { nick: 'Nova', locale: 'en-US' });
assert.equal(ephText(), '### <:k_point_bleu:5> All validated · Train de nuit\n+80 crates, with **Brann**\nTo-do list done, thanks everyone!\n-# Mistake or a name to change? You can undo for 10 min, the names you picked are kept.');
assert.equal((await sql("SELECT COUNT(*) AS n FROM meta WHERE k LIKE 'dct:avec:%'"))[0].n, 1, 'vieux choix effacés');
await click('2006', undoOf());
await tout('2006', allOf(NUIT), [], false, { nick: 'Nova' });
assert.deepEqual(await names(t2), [''], 'noms retirés dans la fenêtre : vraiment retirés'); await click('2006', undoOf()); assert.deepEqual(await pre('2006'), []);
await tout('2006', allOf(NUIT), ['2007', '2008', '1001'], false, { nick: 'Nova', locale: 'zh-CN' });
assert.match(ephText(), /\n\+80 箱，帮忙的人：\*\*Mira\*\*、\*\*Brann\*\*和 \*\*Kaelen\*\*\n/);
r = await api(ARI, 'todoSave', { id: t2, type: 'move', title: 'Train de nuit', from: 'V:Reaching Trail|Brodytown', to: AW, lines: [...mvLines.slice(0, 3), { key: 'TruckW', n: 1 }] });
assert.equal(r.data.state, 'open'); await salon();
assert.equal(vols(body(msgsOf(NUIT)[0])).find(it => it.label === 'Terminé').components[0].content.split('\n')[1], '🟣 **Bandages** · 20 caisses · par Nova et 3 autres (20)');
await api(ARI, 'todoDelete', { id: t2 });
step('« Qui a aidé ? » dans Discord : noms gardés avec chaque objet, ni robot ni soi, remerciés ensemble dans le salon ; choix repris 30 min après Annuler ; 3 langues');

/* 23. case « Ajouter tout mon salon vocal » : ceux du salon de la personne, en plus des noms choisis ; dans aucun salon, seule dedans ou Discord muet :
   validé quand même, et c'est dit ; connexions à Discord comptées, 400 par jour au plus */
const gens9 = (...l) => l.map(id => ({ nick: NOMS[id][0], roles: [], user: { id, username: 'u' + id, global_name: NOMS[id][1] || null, bot: !!NOMS[id][2] } })), vs = (id, ch) => ({ user_id: id, channel_id: ch });
DS.voix = { members: gens9('2006', '2004', '2007', '9001', '2008'), voice_states: [vs('2006', '501'), vs('2004', '501'), vs('2007', '501'), vs('9001', '501'), vs('2008', '502')] };
const voc = async (p, o = {}) => { await RAW.prepare("DELETE FROM meta WHERE k = 'med:voix'").run(); reset(); await tout('2006', allOf(NUIT), p, true, { nick: 'Nova', ...o }); LIM('salon vocal'); return ephText().split('\n'); };
const gate = async () => JSON.parse((await sql("SELECT v FROM meta WHERE k = 'med:gate'"))[0].v);
t2 = await nuit();
let txt9 = await voc(['2007', '1001']);
assert.equal(txt9[1], '+120 caisses, avec **Mira**, **Kaelen** et **Lou**', 'choisis, puis ceux du salon 501 ; ni robot, ni le salon d’à côté'); assert.ok(DS.calls.includes('WS'));
assert.deepEqual((await names(t2))[0].map(a => a[0]), ['d:2007', 'd:1001', 'd:2004']); assert.deepEqual([(await gate()).n, (await gate()).ok], [1, true]);
await click('2006', undoOf()); assert.deepEqual(await pre('2006'), ['2007', '1001', '2004'], 'fenêtre rouverte : le salon vocal aussi, à corriger au besoin');
DS.voix.voice_states = [vs('2004', '501')];
txt9 = await voc([]); assert.deepEqual(txt9.slice(1, 4), ['+120 caisses', 'Todolist terminée, merci à tous !', 'Tu n’es dans aucun salon vocal : personne n’a été ajouté.']); await click('2006', undoOf());
DS.voix.voice_states = [vs('2006', '501'), vs('9001', '501')];
txt9 = await voc(['2008']); assert.deepEqual(txt9.slice(1, 4), ['+120 caisses, avec **Brann**', 'Todolist terminée, merci à tous !', 'Il n’y a que toi dans ton salon vocal : personne n’a été ajouté.']); await click('2006', undoOf());
DS.voix = null;
txt9 = await voc([]); assert.equal(txt9[3], 'Discord ne donne pas ton salon vocal pour le moment : personne n’a été ajouté.'); assert.equal((await vals(t2)).length, 3, 'validé quand même'); await click('2006', undoOf());
assert.deepEqual([(await gate()).n, (await gate()).ok], [4, false], 'connexions comptées, ratées comprises');
DS.voix = { members: gens9('2006', '2004'), voice_states: [vs('2006', '501'), vs('2004', '501')] };
const jour = Math.floor(Date.now() / 864e5), putGate = o => RAW.prepare("UPDATE meta SET v = ? WHERE k = 'med:gate'").bind(JSON.stringify(o)).run();
await putGate({ jour, n: 400 });
txt9 = await voc([]); assert.ok(/pour le moment/.test(txt9[3]) && !DS.calls.includes('WS'), '400 connexions dans la journée : plus aucune'); await click('2006', undoOf());
await putGate({ jour: jour - 1, n: 400 });
txt9 = await voc([]); assert.equal(txt9[1], '+120 caisses, avec **Lou**'); assert.deepEqual([(await gate()).jour, (await gate()).n], [jour, 1], 'nouveau jour : compteur à zéro');
await api(ARI, 'todoDelete', { id: t2 });
step('« Ajouter tout mon salon vocal » : ceux du salon en plus des choisis, sans les robots ; aucun salon, seul, Discord muet : validé et dit ; 400 connexions par jour au plus');

/* 24. site : liste des joueurs du régiment (numéro et nom, jamais d'identifiant Discord), salon vocal, noms envoyés par numéro ; affichés avec la
   validation et dans les statistiques */
await schemaMed(env);
await RAW.batch([[2004, 'Lou', 5, 1], [2007, '⚓ Mira | 米拉 🌙', 2, 1], [1001, 'Pseudo du serveur', 1, 1], [3001, 'Ari', 0, 1], [2010, 'Parti', 3, 0], [2011, 'Sans grade', 9, 1]].map(([did, name, rank, here]) =>
  RAW.prepare('INSERT INTO med_people (did, name, rank, joined, here, seen) VALUES (?, ?, ?, 0, ?, 0) ON CONFLICT (did) DO UPDATE SET name = excluded.name, rank = excluded.rank, here = excluded.here').bind(String(did), name, rank, here)));
const pid = Object.fromEntries((await sql('SELECT did, pid FROM med_people')).map(x => [x.did, x.pid])), propre = x => assert.ok(!/d:\d|"(1001|2004|2006|2007|2008|3001)"/.test(JSON.stringify(x)), 'pas d’identifiant Discord');
r = await api(KAELEN, 'todoGens'); propre(r);
assert.deepEqual(r.data.l.map(x => x[1]).sort(), ['Ari', 'Lou', '⚓ Mira | 米拉 🌙'].sort(), 'joueurs du régiment encore là, sauf soi'); assert.ok(r.data.l.every(x => x.length === 2 && Object.values(pid).includes(x[0])));
assert.equal((await api(ARI, 'todoGens')).data.l.find(x => x[0] === pid[1001])[1], 'Kaelen', 'pseudo du site');
for (const a of ['todoGens', 'todoVoix']) assert.equal((await api(3, a)).ok, false, 'compte pas validé : ' + a);
t2 = await nuit();
for (const bad2 of [['x'], [1.5], [-1], [null], Array(26).fill(pid[2004]), 'abc', {}, 7]) assert.equal((await api(KAELEN, 'todoValidate', { id: t2, all: true, avec: bad2 })).error, 'invalid_text', JSON.stringify(bad2));
assert.equal((await vals(t2)).length, 0, 'refusé : rien noté');
r = await api(KAELEN, 'todoValidate', { id: t2, all: true, avec: [pid[2007], pid[1001], 999999, pid[3001], pid[2007]] }); propre(r);
assert.deepEqual(r.data.vals.map(v => [v.who, v.avec]), Array(3).fill(['Kaelen', ['⚓ Mira | 米拉 🌙', 'Ari']]), 'numéro inconnu et soi : laissés de côté');
await salon(); assert.equal(thanks(NUIT), 'Merci à **Kaelen**, **Mira** et **Ari** (120 caisses ensemble).');
const st = (await api(ARI, 'todoStats')).data.rows.filter(x => x[2] === 'move'); propre(st);
assert.deepEqual(st.slice(-3).map(x => x.slice(1)), mvLines.slice(0, 3).map(l => ['Kaelen', 'move', l.key, l.n, ['⚓ Mira | 米拉 🌙', 'Ari']])); assert.ok(st.slice(0, -3).some(x => x.length === 5), 'sans aide : comme avant');
assert.ok((await api(KAELEN, 'todoUndo', { id: lotId(r) })).ok);
r = await api(KAELEN, 'todoValidate', { id: t2, all: true }); assert.ok(r.data.vals.every(v => !('avec' in v)), 'sans noms : réponse d’avant');
const voixSite = async (n, o) => { DS.voix = o; await RAW.prepare("DELETE FROM meta WHERE k = 'med:voix'").run(); reset(); const x = await api(n, 'todoVoix'); LIM('todoVoix'); propre(x); return x; };
const k9 = { nick: 'Pseudo du serveur', roles: [], user: { id: '1001', username: 'k' } };
assert.deepEqual((await voixSite(KAELEN, { members: [k9, ...gens9('2004', '2008', '9001')], voice_states: [vs('1001', '501'), vs('2004', '501'), vs('2008', '501'), vs('9001', '501')] })).data.l.map(x => x[1]), ['Lou', 'Brann']);
assert.deepEqual([(await voixSite(KAELEN, { members: [k9], voice_states: [vs('1001', '501')] })).data.l, (await voixSite(KAELEN, { members: [k9], voice_states: [] })).data.l], [[], null], 'seul, puis dans aucun salon');
assert.equal((await voixSite(KAELEN, null)).error, 'discord_down');
await api(ARI, 'todoDelete', { id: t2 });
step('site : joueurs et salon vocal par numéro et nom seulement, noms contrôlés, affichés avec la validation, dans le salon et les statistiques');

/* 25. 80 objets : un seul message, 4 menus, liste fermée d'office ; tous commencés par des noms longs : raccourci jusqu'à tenir ; sans volets (repli) */
const P80 = pool80.map((key, j) => ({ key, n: 10 + j })), GROS = /Gros train/;
await list('T8', 'move', 'Gros train', P80, { from: 'V:Reaching Trail|Brodytown', to: AW, note: 'n'.repeat(300) });
const avance = async f => { await RAW.prepare("DELETE FROM vals WHERE list = 'T8'").run(); await RAW.batch(P80.flatMap((l, j) => f(j, l).map(([uid, q], m) => RAW.prepare('INSERT INTO vals (id, list, line, q, at, email, pseudo, avec) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(`G${j}-${m}-${q}`, 'T8', l.key, q, Date.now(), 'd:' + uid, 'Nom très très long numéro ' + uid, '')))); await salon(); const m = msgsOf(GROS); assert.equal(m.length, 1, 'un seul message'); checkLimits(body(m[0])); return body(m[0]); };
let g = await avance(() => []);
assert.deepEqual(menus(g).map(x => x.options.length), [25, 25, 25, 5]); assert.equal(new Set(menus(g).map(x => x.custom_id)).size, 4); assert.deepEqual(menus(g).flatMap(x => x.options.map(o => +o.value)), P80.map((l, j) => j), 'tous les objets dans les menus');
assert.match(menus(g)[1].placeholder, /^Noter un objet déplacé… \(de « .+ » à « .+ »\)$/); assert.deepEqual([vols(g)[0].label, vols(g)[0].expanded], ['80 objets à déplacer', false]); assert.equal(vols(g)[0].components[0].content.split('\n').length, 80, 'un objet par ligne');
g = await avance((j, l) => [[4001, 3], [4002, 2], [4003, 1], [4004, 1]]);
assert.ok(vols(g)[0].components[0].content.split('\n').length >= 50, 'le plus possible'); assert.match(vols(g)[0].components[0].content, /reste \*\*3\*\* sur 10/);
g = await avance((j, l) => j % 2 ? [[4001, l.n - 1], [4002, 1]] : j % 4 ? [[4003, 4]] : []);
assert.deepEqual(vols(g).map(it => it.label), ['40 objets à déplacer', 'Terminé']); assert.equal(menus(g).flatMap(x => x.options).length, 40); assert.match(vols(g)[1].components[0].content, /\n-# … et \d+ autres$/);
const vieux = listMsgs(todoOf((await sql("SELECT * FROM todos WHERE id = 'T8'"))[0]), (await vals('T8')).map(valOf), () => '?', emoKit({}), true);
assert.equal(vieux.length, 1); assert.ok(!flat(vieux[0].body.components).some(c => c.type === 24) && /\*\*40 objets à déplacer\*\*/.test(top(vieux[0].body)) && menus(vieux[0].body).length === 2); checkLimits(vieux[0].body);
reset(); await tout('2006', allOf(GROS), ['2004'], false, { nick: 'Nova' }); LIM('80 objets d’un coup'); assert.equal(await stateOf('T8'), 'done');
await api(ARI, 'todoDelete', { id: 'T8' }); await salon();
step('80 objets dans un seul message (4 menus), même tous commencés par des noms longs ; repli sans volets ; validés d’un coup');

/* 26. base déjà en ligne, table des validations sans la colonne avec : ajoutée au premier appel, validations gardées ; deux instances en même temps */
const old = d1();
await old.prepare("CREATE TABLE vals (id TEXT PRIMARY KEY, list TEXT NOT NULL DEFAULT '', line TEXT NOT NULL DEFAULT '', q INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0, email TEXT NOT NULL DEFAULT '', pseudo TEXT NOT NULL DEFAULT '')").run();
await old.prepare("INSERT INTO vals (id, list, line, q, at, email, pseudo) VALUES ('V1', 'L', 'Cloth:c', 5, 1, 'd:1', 'Lou')").run();
const neufs = await Promise.all(['a', 'b', 'c'].map(k => import('../src/db.js?' + k)));
await Promise.all(neufs.slice(0, 2).map(m => m.schema({ DB: old }))); await neufs[2].schema({ DB: old });
assert.deepEqual({ ...(await old.prepare('SELECT * FROM vals').all()).results[0] }, { id: 'V1', list: 'L', line: 'Cloth:c', q: 5, at: 1, email: 'd:1', pseudo: 'Lou', avec: '' });
step('base déjà en ligne : colonne ajoutée au premier appel, validations gardées, deux instances à la fois sans erreur');

console.log(`\n${ok} étapes, 0 échec`);
