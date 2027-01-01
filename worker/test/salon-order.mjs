// Banc de test de l'annonce des commandes Facilities (worker/src/salon-order.js) : le Worker dans Node (base D1 simulée), API Discord
// simulée. Une nouvelle commande = un message, rien pour les autres actions, réponse au site sans attendre Discord ; Discord en panne,
// muet, qui freine ou salon interdit : la commande passe, le Cron réessaie, une seule annonce ; commande annulée, supprimée ou livrée
// entre-temps, fin de guerre, 24 h passées : plus d'annonce ; plusieurs en attente, une refusée qui ne bloque pas les autres ; droits du
// bot, réglages absents ; noms et unités comparés au code du site (js/commandes.js) pour tout le catalogue ; limites de Discord et de
// l'offre gratuite, tous les salons réglés.
// Lancer : node worker/test/salon-order.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { d1 } from './d1.mjs';
import { USERS, ROOT, KEY, SITE } from './common.mjs';

const worker = (await import('../src/index.js')).default;
const { schema, endWar } = await import('../src/db.js');
const { sha256 } = await import('../src/util.js');
const { build, orderReady } = await import('../src/salon-order.js');
const API = 'http://discord.test/api/v10', APP = '1580670637133795526', GUILD = '815567975603109909', CH = '1143919703849455646', H = 36e5;
const CONFIG = fs.readFileSync(path.join(ROOT, 'worker/wrangler.jsonc'), 'utf8');
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
let T = Date.parse('2026-12-29T17:00:00Z');
Date.now = () => T;
const muet = console.error; console.error = () => {}; console.warn = () => {};   // pannes voulues : pas dans la sortie du banc

/* ---------- Discord simulé ---------- */
const DS = { calls: [], msgs: [], emo: [], next: 5000, deny: false, down: 0, coupe: 0, perdu: 0, slow: 0, refuse: '', attend: null, perm: '3072', type: 0, nonces: new Map() };
const res = (body, status = 200, h = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url.startsWith(SITE + 'img/')) { DS.calls.push('IMG ' + url.split('/').pop()); if (!fs.existsSync(path.join(ROOT, url.slice(SITE.length)))) return new Response('', { status: 404 }); return new Response(new Uint8Array([137, 80, 78, 71])); }
  assert.ok(url.startsWith(API), 'adresse inattendue : ' + url);
  const p = url.slice(API.length).replace(/\?.*$/, ''); DS.calls.push(m + ' ' + p); assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (p === `/applications/${APP}/emojis`) { if (m === 'GET') return res({ items: DS.emo }); const e = { name: body.name, id: String(DS.next++), animated: false }; DS.emo.push(e); return res(e, 201); }
  if (p === `/guilds/${GUILD}/members/${APP}`) return res({ roles: ['11'] });
  if (p === `/guilds/${GUILD}/roles`) return res([{ id: GUILD, permissions: DS.perm }, { id: '11', permissions: '0' }]);
  const c = /^\/channels\/(\d+)(\/messages)?$/.exec(p); assert.ok(c, 'route inattendue : ' + p);
  if (c[1] !== CH) return res(m === 'POST' ? { id: String(DS.next++) } : []);      // les autres salons : pas l'objet de ce banc
  if (DS.deny) return res({ message: 'Missing Access', code: 50001 }, 403);
  if (!c[2]) return res({ id: CH, type: DS.type, permission_overwrites: [] });
  assert.equal(m, 'POST');
  if (DS.attend) await DS.attend;
  if (DS.coupe) { DS.coupe--; throw new TypeError('réseau coupé'); }
  if (DS.down) { DS.down--; return res({ message: 'panne' }, 500); }
  if (DS.slow) { DS.slow--; return res({ retry_after: 0.05 }, 429); }
  if (DS.refuse && body.content.includes(DS.refuse)) return res({ message: 'Invalid Form Body', code: 50035 }, 400);
  assert.equal(body.enforce_nonce, true); assert.ok(typeof body.nonce === 'string' && body.nonce.length <= 25, body.nonce);
  if (!DS.nonces.has(body.nonce)) { DS.nonces.set(body.nonce, String(DS.next++)); DS.msgs.push(body); }   // sinon : même message déjà créé il y a peu
  if (DS.perdu) { DS.perdu--; throw new TypeError('réponse perdue'); }
  return res({ id: DS.nonces.get(body.nonce) });
};

/* ---------- Worker ---------- */
const RAW = d1(), Q = { n: 0, casse: '' };
const vu = sql => { if (Q.casse && sql.includes(Q.casse)) throw new Error('D1 en panne'); Q.n++; };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)), all: async () => (vu(st.sql), st.all()), run: async () => (vu(st.sql), st.run()), first: async c => (vu(st.sql), st.first(c)) });
const DB = { prepare: q => wrapSt(RAW.prepare(q)), batch: async l => { l.forEach(s => vu(s.sql)); return RAW.batch(l.map(s => s._st)); } };
const env = { DB, LOGI_KEY: KEY, DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_API: API, ORDER_CHANNEL: CH };
await schema(env);
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
await sql("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)", JSON.stringify(Object.values(USERS).map(([, k, n, r]) => [k, n, r])));
await sql("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0)", JSON.stringify({ n: 143, active: true, start: T - 120 * H, faction: 'W' }));
const limites = () => { assert.ok(DS.calls.length <= 40, `appels réseau : ${DS.calls.length}`); assert.ok(Q.n <= 45, `requêtes D1 : ${Q.n}`); };
// appel du site ; w : tâches de fond (ctx.waitUntil), attendues à la fin sauf si l'appelant les garde
async function api(qui, body, e = env, w = null) {
  const [sid, cle] = USERS[qui], fond = w || []; DS.calls = []; Q.n = 0;
  await sql('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?) ON CONFLICT (h) DO UPDATE SET at = excluded.at', await sha256(sid), cle, T);
  const r = await (await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ session: sid, ...body }) }), e, { waitUntil: p => fond.push(p) })).json();
  if (!w) { await Promise.all(fond); limites(); }
  return r;
}
async function cron(min = 5, e = env) { T += min * 6e4; const w = []; DS.calls = []; Q.n = 0; await worker.scheduled({}, e, { waitUntil: p => w.push(p) }); await Promise.all(w); limites(); return DS.calls.length; }
const ping = async (e = env) => (await (await worker.fetch(new Request('http://krgg-api.test/ping'), e)).json()).data;
const etat = async () => (await ping()).salon.order;
const L1 = [{ key: 'FacilityMaterials3:c', n: 30 }, { key: 'Petrol', n: 5000 }, { key: 'BattleTankW', n: 2 }];
const cmd = (o = {}) => ({ action: 'orderSave', lines: L1, due: T + 48 * H, place: '', placeId: '', note: '', ...o });
const vide = () => { DS.msgs = []; DS.nonces.clear(); };
const passe = async (qui = 'mira', o = {}) => { const r = await api(qui, cmd(o)); assert.ok(r.ok, r.error); return r.data; };

/* ---------- 1) réglage et préparation ---------- */
assert.match(CONFIG, new RegExp(`"ORDER_CHANNEL": "${CH}"`)); assert.ok(orderReady(env));
await cron(); let s = await etat();
assert.deepEqual(DS.emo.map(e => e.name), ['k_tool_order']); assert.deepEqual(s, { ready: true, droits: true, attente: 0, last: null }); assert.equal(DS.msgs.length, 0);
assert.equal(await cron(), 0); assert.equal((await ping()).rev, 17); { const t = JSON.stringify(await ping()); assert.ok(!t.includes('jeton') && !t.includes(KEY)); }
step('icône créée, droit d’écrire vérifié, rien d’envoyé, puis plus aucun appel ; rien de secret dans /ping');

/* ---------- 2) une nouvelle commande ---------- */
let x = await passe('mira', { place: 'The Blemish · KRGG 01 (Callahan’s Passage)', note: 'Pour l’op de vendredi soir,\n merci !' });
assert.equal(x.by, 'Mira'); assert.equal(x.state, 'pending'); assert.deepEqual(DS.calls, [`POST /channels/${CH}/messages`]);
let m = DS.msgs[0]; const due = (T + 48 * H) / 1000;
assert.equal(m.content, `### Nouvelle commande Facilities\n**Mira** · pour le <t:${due}:f> (<t:${due}:R>)\n- **Matériaux de Construction en Acier** · 30 caisses\n- **Essence** · 5\u202f000 L\n- **Flood Mk. I** · ×2\n`
  + '-# Livraison : The Blemish · KRGG 01 \\(Callahan’s Passage\\)\n-# « Pour l’op de vendredi soir, merci ! »');
assert.deepEqual(m.components, [{ type: 1, components: [{ type: 2, style: 5, label: 'Voir les commandes', url: SITE + '#/commandes', emoji: { name: 'k_tool_order', id: DS.emo[0].id, animated: false } }] }]);
assert.deepEqual(m.allowed_mentions, { parse: [] }); assert.equal(m.flags, 4); assert.ok(!JSON.stringify(m).includes('1003'), 'pas d’identifiant de compte');
s = await etat(); assert.deepEqual(s, { ready: true, droits: true, attente: 0, last: { at: T, err: '' } }); await cron(); assert.equal(DS.msgs.length, 1);
step('nouvelle commande : un message, tout de suite ; qui, quand, quoi, où, commentaire, bouton, aucune mention');
for (const [qui, b] of [['mira', { ...cmd({ lines: [{ key: 'Petrol', n: 10 }] }), id: x.id }], ['mira', { action: 'orderList' }], ['ari', { action: 'orderStep', id: x.id, to: 'accepted' }], ['ari', { action: 'orderStep', id: x.id, to: 'production' }],
  ['ari', { action: 'orderStep', id: x.id, to: 'delivered' }], ['ari', { action: 'orderStep', id: x.id, to: 'pending' }], ['ari', { action: 'orderCancel', id: x.id }], ['ari', { action: 'orderDelete', id: x.id }]]) { const r = await api(qui, b); assert.ok(r.ok, b.action + ' ' + r.error); assert.equal(DS.calls.length, 0, b.action); }
await cron(); assert.equal(DS.msgs.length, 1); step('modifiée, acceptée, en production, livrée, rouverte, annulée, supprimée : aucun autre message');
for (const [b, e] of [[{ due: T + H }, 'order_due'], [{ lines: [] }, 'invalid_text']]) { const r = await api('mira', cmd(b)); assert.equal(r.error, e); } for (const q of ['rec', 'ban']) { const r = await api(q, cmd()); assert.ok(!r.ok); }
assert.equal(DS.msgs.length, 1); assert.equal((await etat()).attente, 0); step('commande refusée (date, liste vide, compte pas validé) : aucun message');

/* ---------- 3) le site n'attend jamais Discord ---------- */
vide(); { let libere; DS.attend = new Promise(f => { libere = f; }); const w = [], r = await api('vosk', cmd(), env, w);
  assert.ok(r.ok); assert.equal(DS.msgs.length, 0); assert.equal(w.length, 1); libere(); DS.attend = null; await Promise.all(w); assert.equal(DS.msgs.length, 1); }
{ const [sid, cle] = USERS.vosk; await sql('UPDATE sessions SET at = ? WHERE ukey = ?', T, cle); const r = await (await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ session: sid, ...cmd() }) }), env)).json(); assert.ok(r.ok); assert.equal(DS.msgs.length, 2); }
step('réponse au site avant l’envoi ; appel sans tâche de fond : annonce envoyée quand même');

/* ---------- 4) pannes ---------- */
for (const [quoi, err] of [['down', /^500/], ['coupe', /réseau coupé/]]) {
  vide(); DS[quoi] = 1; await passe(); s = await etat(); assert.equal(s.attente, 1); assert.match(s.last.err, err); assert.equal(DS.msgs.length, 0);
  await cron(0.5); assert.equal(DS.msgs.length, 0); await cron(); assert.equal(DS.msgs.length, 1); assert.deepEqual([(await etat()).attente, (await etat()).last.err], [0, '']); await cron(); assert.equal(DS.msgs.length, 1);
}
step('Discord en panne ou réseau coupé : la commande passe, annonce au Cron suivant, une seule fois');
vide(); DS.perdu = 1; await passe(); assert.equal(DS.msgs.length, 1); assert.equal((await etat()).attente, 1); await cron(); assert.equal(DS.msgs.length, 1); assert.equal((await etat()).attente, 0);
vide(); Q.casse = 'DELETE FROM meta'; await passe(); Q.casse = ''; assert.equal(DS.msgs.length, 1); await cron(); assert.equal(DS.msgs.length, 1); assert.equal((await etat()).attente, 0);
step('réponse de Discord perdue ou base en panne juste après l’envoi : pas de deuxième message');
vide(); { const vraie = Date.now; let k = 0; Date.now = () => T + 400 * k++; DS.slow = 2; await passe(); Date.now = vraie; } assert.equal(DS.msgs.length, 1); step('Discord qui freine (429) : attente puis envoi');
vide(); DS.down = 1; await passe(); { const w = []; T += 3e5; for (let i = 0; i < 3; i++) await worker.scheduled({}, env, { waitUntil: p => w.push(p) }); await Promise.all(w); } assert.equal(DS.msgs.length, 1); step('trois passages en même temps : une seule annonce');
vide(); DS.deny = true; await passe('mira', { note: 'un' }); await sql("DELETE FROM meta WHERE k = 'dco:droits'"); await cron(); s = await etat(); assert.equal(s.droits, false); assert.match(s.last.err, /^403/); assert.equal(s.attente, 1);
await cron(); assert.ok(!DS.calls.some(c => c.includes('/roles'))); DS.deny = false; await cron(); assert.equal(DS.msgs.length, 1); assert.equal((await etat()).droits, false); await cron(65); assert.equal((await etat()).droits, true);
step('salon interdit au bot : visible dans /ping, annonce dès que l’accès est donné, droit revérifié au bout d’une heure');
for (const [k, v, w] of [['perm', '1024', false], ['perm', '3072', true], ['type', 15, false], ['type', 4, false], ['type', 5, true]]) { DS.perm = '3072'; DS.type = 0; DS[k] = v; await sql("DELETE FROM meta WHERE k = 'dco:droits'"); await cron(); assert.equal((await etat()).droits, w, k + ' ' + v); } DS.type = 0;
step('droits : pas d’envoi de messages, forum ou catégorie signalés');

/* ---------- 5) commandes qui ne sont plus à annoncer ---------- */
vide(); DS.down = 4; const C4 = []; for (const n of ['a', 'b', 'c', 'd']) C4.push((await passe('mira', { note: n })).id); assert.equal((await etat()).attente, 4);
await api('mira', { action: 'orderCancel', id: C4[0] }); await api('ari', { action: 'orderDelete', id: C4[1] }); await api('ari', { action: 'orderStep', id: C4[2], to: 'delivered' }); await api('ari', { action: 'orderStep', id: C4[3], to: 'accepted' });
await cron(); await cron(); assert.equal((await etat()).attente, 0); assert.deepEqual(DS.msgs.map(x => x.content.split('\n').pop()), ['-# « d »']); step('annulée, supprimée ou livrée avant l’envoi : pas d’annonce ; acceptée : annoncée');
vide(); DS.down = 1; await passe(); await endWar(env, 143, T); await cron(); assert.equal((await etat()).attente, 0); assert.equal(DS.msgs.length, 0); step('fin de guerre : commandes effacées, rien d’annoncé');
vide(); DS.deny = true; await passe('mira', { due: T + 72 * H }); for (let h = 0; h < 23; h++) await cron(60); assert.equal((await etat()).attente, 1); await cron(65); assert.equal((await etat()).attente, 0); DS.deny = false; await cron(); assert.equal(DS.msgs.length, 0); step('24 h sans pouvoir l’envoyer : abandonnée');

/* ---------- 6) plusieurs en attente ---------- */
vide(); DS.down = 8; for (let i = 0; i < 8; i++) { await passe('vosk', { note: 'n°' + i }); T += 1000; } assert.equal((await etat()).attente, 8); DS.refuse = 'n°0';
const n = []; for (let i = 0; i < 4; i++) { await cron(); n.push(DS.msgs.length); } assert.deepEqual(n, [2, 5, 7, 7]); assert.equal((await etat()).attente, 1); assert.match((await etat()).last.err, /^400/);
assert.deepEqual(DS.msgs.map(x => x.content.split('n°')[1][0]).join(''), '1234567'); DS.refuse = ''; await cron(); assert.equal(DS.msgs.length, 8); step('8 en attente : 3 par passage, dans l’ordre ; une refusée ne bloque pas les autres');

/* ---------- 7) réglages absents ---------- */
for (const e of [{ ...env, ORDER_CHANNEL: '' }, { ...env, ORDER_CHANNEL: undefined }, { ...env, ORDER_CHANNEL: 'facilities' }, { ...env, DISCORD_BOT_TOKEN: '' }]) {
  vide(); const r = await api('mira', cmd(), e); assert.ok(r.ok); assert.equal(DS.calls.length, 0); assert.equal(await cron(5, e), 0); assert.equal((await ping(e)).salon.order.ready, false); assert.equal((await ping(e)).salon.order.attente, 0); }
step('sans salon ou sans jeton : la commande passe, rien n’est envoyé ni gardé');

/* ---------- 8) offre gratuite : tous les salons réglés, trois annonces en attente ---------- */
{ const tous = { ...env, STOCK_CHANNEL: '1460000000000000001', ENGINE_CHANNEL: '1460000000000000002', TODO_CHANNEL: '1460000000000000003', DISCORD_PUBLIC_KEY: '00' }; vide();
  for (let i = 0; i < 6; i++) await cron(5, tous);                                  // icônes et messages des autres salons créés
  let max = 0; for (let k = 0; k < 3; k++) { DS.down = 3; for (let i = 0; i < 3; i++) await passe(); vide(); await cron(5, tous); max = Math.max(max, Q.n); assert.equal(DS.msgs.length, 3); }
  step(`tous les salons et trois annonces dans le même passage : ${max} requêtes D1 au plus, 40 appels réseau au plus`); }

/* ---------- 9) mêmes noms et mêmes unités que le site, tout le catalogue ---------- */
globalThis.localStorage = { getItem: k => (k === 'krgg.lang' ? 'fr' : null), setItem() {}, removeItem() {} }; globalThis.location = { search: '', hash: '', href: 'http://site.test/' };
globalThis.document = { documentElement: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
const net = globalThis.fetch; globalThis.fetch = async u => new Response(fs.readFileSync(path.join(ROOT, u)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krgg-cmd-')), js = pathToFileURL(path.join(ROOT, 'js')) + '/';
fs.writeFileSync(path.join(dir, 'commandes.mjs'), fs.readFileSync(path.join(ROOT, 'js/commandes.js'), 'utf8').replace(/from '\.\//g, `from '${js}`) + '\nexport { catalog, item, qtyText, nameOf };\n');
const site = await import(pathToFileURL(path.join(dir, 'commandes.mjs'))), cat = await site.catalog(); globalThis.fetch = net; fs.rmSync(dir, { recursive: true });
const ligne = (key, n) => build({ pseudo: 'x', due: 1e12, lines: JSON.stringify([{ key, n }]) }, {}).content.split('\n')[2], nu = t => t.replace(/\\(.)/g, '$1');
assert.ok(cat.list.length > 200); const U = { L: 0, u: 0, c: 0 };
for (const o of cat.list) for (const q of [1, 2, 12345]) { U[o.unit]++; assert.equal(nu(ligne(o.key, q)), `- **${site.nameOf(o)}** · ${site.qtyText(o, q).split(' · ')[0]}`); }
for (const k of ['Inconnu', 'Inconnu:c', 'Oil:c']) assert.equal(nu(ligne(k, 3)).split(' · ')[1], site.qtyText(site.item(k), 3).split(' · ')[0], k);
step(`noms et unités du site : ${cat.list.length} objets (${U.c / 3} en caisses, ${U.u / 3} au nombre, ${U.L / 3} en litres)`);

/* ---------- 10) limites de Discord et texte saisi ---------- */
const longs = [...cat.list].sort((a, b) => site.nameOf(b).length - site.nameOf(a).length).map(o => o.key), mal = '**_~`|>#[x](y)<@&1>@everyone\n# Titre\n- ';
const B = o => build({ pseudo: 'Mira', due: T, place: '', note: '', lines: '[]', ...o }, {}).content, liste = (k, f = i => longs[i % longs.length]) => JSON.stringify(Array.from({ length: k }, (_, i) => ({ key: f(i), n: 1e6 })));
for (const [k, vus, reste] of [[1, 1, 0], [4, 4, 0], [5, 5, 0], [6, 4, 2], [40, 4, 36]]) { const t = B({ lines: liste(k) }).split('\n').filter(l => l.startsWith('- ')); assert.equal(t.filter(l => l.startsWith('- **')).length, vus); assert.equal(t.length, vus + !!reste); if (reste) assert.equal(t.pop(), `- et ${reste} autres objets`); }
const pire = B({ pseudo: '*'.repeat(200), place: '*'.repeat(120), note: '*'.repeat(500), lines: liste(5, i => '*'.repeat(78) + i) }); assert.ok(pire.length <= 2000, 'message : ' + pire.length); assert.ok(pire.includes('…'));
const t = B({ pseudo: mal, place: mal, note: mal, lines: liste(6) }); assert.equal(t.split('\n').length, 9); assert.ok(!/(^|[^\\])[@<](?!t:)/.test(t), t); assert.ok(!/(^|[^\\])\]\(/.test(t));
assert.deepEqual(B({ pseudo: '', lines: null }).split('\n'), ['### Nouvelle commande Facilities', `**?** · pour le <t:${Math.floor(T / 1000)}:f> (<t:${Math.floor(T / 1000)}:R>)`]);
assert.ok(!('emoji' in build({ due: T, lines: '[]' }, {}).components[0].components[0]));
step(`5 objets au plus puis « et N autres objets » ; pire cas : ${pire.length} caractères sur 2 000 ; texte saisi affiché tel quel, sans mention`);

console.error = muet; console.log(`${ok} étapes bonnes`);
