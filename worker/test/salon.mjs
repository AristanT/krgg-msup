// Banc de test du salon Discord des stockpiles (worker/src/salon.js) : le Worker dans Node (base D1 simulée), API Discord simulée.
// Ordre des messages (Front en bas), découpage d'un gros hexagone, menu, refresh et Annuler, droits, signature, mises à jour sur
// place, message supprimé à la main, salon changé, messages oubliés, limites de l'offre gratuite (appels réseau, requêtes D1).
// Lancer : node worker/test/salon.mjs
import assert from 'node:assert/strict';
import { d1 } from './d1.mjs';
import { flat, nComp, checkCollapsible } from './volets.mjs';

const worker = (await import('../src/index.js')).default;
const { schema } = await import('../src/db.js');
const { syncChannel } = await import('../src/salon.js');
const API = 'http://discord.test/api/v10', APP = '1580670637133795526', GUILD = '815567975603109909';
const CH = '1450000000000000001', CH2 = '1450000000000000002';
const enc = s => new TextEncoder().encode(s);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PUB = hex(await crypto.subtle.exportKey('raw', kp.publicKey));

/* ---------- base D1 simulée, requêtes comptées (offre gratuite : 50 par appel du Worker) ---------- */
const RAW = d1(), Q = { n: 0 };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)),
  all: () => (Q.n++, st.all()), run: () => (Q.n++, st.run()), first: c => (Q.n++, st.first(c)), raw: () => (Q.n++, st.raw()) });
const DB = { _db: RAW._db, prepare: sql => wrapSt(RAW.prepare(sql)), batch: list => { Q.n += list.length; return RAW.batch(list.map(s => s._st || s)); }, exec: s => RAW.exec(s) };
const env = { DB, LOGI_KEY: 'cle', DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_PUBLIC_KEY: PUB, STOCK_CHANNEL: CH, DISCORD_API: API };
await schema(env);

/* ---------- Discord simulé ---------- */
const D = { msgs: new Map(), chans: new Map(), calls: [], site: 0, eph: [], next: 9000, rate: 0, emojis: [['k_pulse_violet', 1, true], ['k_pulse_orange', 2, true],
  ['k_pulse_rouge', 3, true], ['k_role_front', 4], ['k_role_mid', 5], ['k_role_back', 6], ['k_role_farm', 7]] };
const res = (body, status = 200, h = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
const chan = id => { if (!D.chans.has(id)) D.chans.set(id, []); return D.chans.get(id); };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const m = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (url.startsWith('https://aristant.github.io/krgg-msup/img/')) { D.site++; return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 }); }
  if (!url.startsWith(API)) throw new TypeError('réseau coupé : ' + url);
  const p = url.slice(API.length).replace(/\?.*$/, '');
  D.calls.push(m + ' ' + p);
  if (p.startsWith('/webhooks/')) { assert.ok(!init.headers.Authorization, 'réponse au clic sans le jeton du bot'); D.eph.push({ m, p, body }); return res({ id: 'e' + D.next++ }); }
  assert.equal(init.headers.Authorization, 'Bot jeton-du-bot');
  if (p === `/applications/${APP}/emojis` && m === 'GET') return res({ items: D.emojis.map(([name, id, a]) => ({ name, id: String(id), animated: !!a })) });
  if (p === `/applications/${APP}/emojis` && m === 'POST') { const id = D.next++; D.emojis.push([body.name, id]); return res({ name: body.name, id: String(id), animated: false }); }
  const mm = p.match(/^\/channels\/(\d+)\/messages(?:\/(\w+))?$/);
  if (!mm) throw new Error('adresse Discord inattendue : ' + p);
  const [, c, id] = mm;
  if (m === 'GET') return res(chan(c).slice().reverse().map(i => ({ id: i, author: { id: D.msgs.get(i).author }, components: D.msgs.get(i).body.components || [] })));
  const vol = body && JSON.stringify(body).includes('"type":24');
  if ((m === 'POST' || m === 'PATCH') && vol && D.noCol) return res({ code: 50035, message: 'Invalid Form Body' }, 400);
  if (m === 'POST') {
    if (D.rate > 0) { D.rate--; return res({ retry_after: 0.01 }, 429); }
    const i = String(D.next++);
    D.msgs.set(i, { ch: c, body, author: APP }); chan(c).push(i);
    return res({ id: i }, 200, { 'X-RateLimit-Remaining': '4', 'X-RateLimit-Reset-After': '0.2' });
  }
  if (!D.msgs.has(id) || D.msgs.get(id).ch !== c) return res({ message: 'Unknown Message' }, 404);
  if (m === 'PATCH') { D.msgs.get(id).body = body; return res({ id }); }
  if (m === 'DELETE') { D.msgs.delete(id); D.chans.set(c, chan(c).filter(x => x !== id)); return res(null, 204); }
  throw new Error('méthode inattendue');
};
const reset = () => { D.calls = []; D.eph = []; D.site = 0; Q.n = 0; };
const count = re => D.calls.filter(c => re.test(c)).length;
const net = () => D.calls.length + D.site;

/* ---------- données ---------- */
const H = 36e5, now = Date.now();
let n = 0;
async function pile(hx, town, name, o = {}) {
  const id = 'P' + (++n);
  await RAW.prepare('INSERT INTO piles (id, pkey, hex, town, btype, name, code, at, role, creator, refresh_at, refresh_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, 'k' + n, hx, town, o.type || 'StorageFacility', name, o.code ?? '1234' + String(n).padStart(2, '0'), o.at ?? now - 3 * H, o.role || '', o.creator ?? 'Vosk',
      o.rf === undefined ? now - 10 * H : o.rf, o.by || 'd:1003').run();
  return id;
}
const AW1 = await pile('Deadlands', 'Abandoned Ward', '01', { rf: now - 53 * H, at: now - 60 * H });
const AW2 = await pile('Deadlands', 'Abandoned Ward', '02', { rf: now - 46 * H, at: now - 0.7 * H, creator: 'Mira' });
await pile('Deadlands', 'Abandoned Ward', 'Public', { rf: 0, code: '' });
const IE10 = await pile('Deadlands', "Iron's End", '10', { rf: now - 8 * H });
await pile('Deadlands', "Iron's End", '03', { rf: now - 30 * H, at: now - 9 * H });
await pile("Callahan's Passage", 'Lochan', '01', { type: 'Seaport', rf: now - 31 * H });
await pile('Reaching Trail', 'Brodytown', '01', { rf: now - 20 * H, role: 'back' });
const MT = await pile('Reaching Trail', 'Mousetrap', '01', { type: 'Seaport', rf: 0, creator: '', at: now - 26 * H, role: 'back' });
await RAW.batch([
  RAW.prepare("INSERT INTO hexes (norm, hex, role, at, upd_by) VALUES ('deadlands', 'Deadlands', 'front', 0, ''), ('callahanspassage', 'Callahan''s Passage', 'mid', 0, '')"),
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)").bind(JSON.stringify([['d:1001', 'Kaelen', 'member'], ['d:1002', 'Recrue', 'pending'], ['d:1003', 'Ari', 'admin']]))
]);
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
async function cron(e = env) {
  const w = [];
  await worker.scheduled({}, e, { waitUntil: p => w.push(p) });
  await Promise.all(w);
  return JSON.parse((await sql("SELECT v FROM meta WHERE k = 'dcs:last'"))[0].v);
}
const ids = (c = CH) => chan(c).slice();
const body = id => D.msgs.get(id).body;
const texts = b => flat(b.components[0].components).filter(c => c.type === 10).map(c => c.content);
const vols = b => b.components[0].components.filter(c => c.type === 24).flatMap(c => c.items);
const labels = b => vols(b).map(it => it.label);
const head = id => texts(body(id))[0].split('\n')[0];
const heads = (c = CH) => ids(c).map(head);
const select = b => b.components[0].components.find(c => c.type === 1 && c.components[0].type === 3).components[0];
function checkLimits(b) {
  assert.ok(nComp(b.components) <= 40, 'au plus 40 composants');
  b.components[0].components.filter(c => c.type === 24).forEach(checkCollapsible);
  assert.ok(texts(b).join('').length <= 4000, 'au plus 4 000 caractères de texte');
  assert.equal(b.flags, 1 << 15);
  assert.ok(!b.components[0].accent_color, 'pas de barre de couleur');
  const s = select(b);
  assert.ok(s.options.length >= 1 && s.options.length <= 25 && s.max_values === s.options.length && s.min_values === 1);
  s.options.forEach(o => assert.ok(o.label.length <= 100 && o.description.length <= 100 && o.value.length <= 100));
  assert.ok(s.custom_id.length <= 100 && s.placeholder.length <= 150);
}
const LIM = (what) => {
  assert.ok(net() <= 40, `${what} : ${net()} appels réseau (offre gratuite : 50)`);
  assert.ok(Q.n <= 45, `${what} : ${Q.n} requêtes D1 (offre gratuite : 50)`);
};
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const RT = '## <:k_role_back:6> Reaching Trail', CP = "## <:k_role_mid:5> Callahan's Passage", DL = '## <:k_role_front:4> Deadlands';

/* 1. premier passage : emojis créés, un message par hexagone, le Front en bas */
D.rate = 1;
reset();
let rep = await cron();
assert.deepEqual(heads(), [RT, CP, DL]);
ids().forEach(id => checkLimits(body(id)));
const dt = texts(body(ids()[2])).join('\n');
assert.ok(!/Public/.test(dt), 'les Public ne sont pas listés');
assert.equal(select(body(ids()[2])).options.length, 4);
assert.match(dt, /<a:k_pulse_rouge:3> \*\*01\*\* · <:k_bat_depot:\d+> Dépôt · `123401` · créé par Vosk/);
assert.match(dt, /Reset expiré <t:\d+:R>/);
assert.match(texts(body(ids()[0])).join('\n'), /<:k_point_gris:\d+> \*\*01\*\* · <:k_bat_port:\d+> Port · `123408` · créateur inconnu\n-# .*Reset jamais rafraîchi/);
assert.ok(['k_caisse', 'k_point_bleu', 'k_ville', 'k_sablier', 'k_bat_avion'].every(nm => D.emojis.some(e => e[0] === nm)), 'emojis manquants créés');
assert.match(texts(body(ids()[2]))[0], /2 urgents/);
assert.deepEqual(labels(body(ids()[2])), ['Abandoned Ward 🔴🔴', 'Iron\'s End 🟠🟣']);
assert.deepEqual(labels(body(ids()[0])), ['Brodytown 🟣', 'Mousetrap ⚪']);
assert.deepEqual(vols(body(ids()[0])).map(it => [it.description, it.expanded]), [['1 stockpile · rien à faire', false], ['1 stockpile · 1 jamais rafraîchi', true]]);
assert.deepEqual(vols(body(ids()[2])).map(it => it.description), ['2 stockpiles · 2 urgents', '2 stockpiles · 1 sous 24 h']);
assert.ok(!texts(body(ids()[2])).some(t => /k_ville/.test(t)), 'nom de ville dans le titre du volet seulement');
assert.equal(rep.sent, 3); assert.equal(rep.err, ''); assert.equal(rep.more, false); assert.equal(rep.legacy, false);
LIM('premier passage');
step(`premier passage : 3 messages, Backline > Midline > Front (en bas), 8 emojis créés, 429 réessayé, ${net()} appels réseau, ${Q.n} requêtes D1`);

/* 2. rien n'a changé : aucun appel au salon */
reset(); rep = await cron();
assert.equal(count(/channels/), 0); assert.equal(net(), 0);
step(`second passage sans changement : aucun appel à Discord, ${Q.n} requêtes D1`);

/* clic signé, comme le relais le transmet */
async function click(uid, cid, values, o = {}) {
  const i = { type: 3, id: 'i1', application_id: APP, guild_id: GUILD, token: 'tok-' + uid, locale: o.locale || 'fr', data: { custom_id: cid, component_type: values ? 3 : 2, values },
    member: { user: { id: uid }, roles: [] }, message: { id: ids()[0] } };
  const b = JSON.stringify(i), stamp = String(Math.floor((o.stamp || Date.now()) / 1000));
  const sig = o.badSig ? '00'.repeat(64) : hex(await crypto.subtle.sign('Ed25519', kp.privateKey, enc(stamp + b)));
  const r = await worker.fetch(new Request('http://krgg-api.test/discord', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': stamp } }), o.env || env);
  return r.status;
}
const eph = () => JSON.stringify(D.eph[0].body);

/* 3. refresh de 2 stockpiles par un membre validé */
reset();
const before = await sql('SELECT id, refresh_at, refresh_by, refresh_prev, ver FROM piles WHERE id IN (?, ?) ORDER BY id', AW1, AW2);
assert.equal(await click('1001', 'skr:deadlands:0', [AW2, AW1]), 200);
const after = await sql('SELECT id, refresh_at, refresh_by, refresh_prev, ver FROM piles WHERE id IN (?, ?) ORDER BY id', AW1, AW2);
after.forEach((p, k) => {
  assert.equal(p.refresh_by, 'd:1001'); assert.ok(Date.now() - p.refresh_at < 5000); assert.equal(p.ver, before[k].ver + 1);
  assert.deepEqual(JSON.parse(p.refresh_prev), { at: before[k].refresh_at, by: before[k].refresh_by });
});
assert.equal(D.eph.length, 1);
assert.equal(D.eph[0].m, 'PATCH'); assert.match(D.eph[0].p, /\/webhooks\/1580670637133795526\/tok-1001\/messages\/@original$/);
assert.match(eph(), /Refresh noté · Abandoned Ward 01, Abandoned Ward 02/);
assert.match(eph(), /<:k_point_bleu:\d+>/);
assert.match(eph(), /sku:u/);
assert.equal(count(/^PATCH \/channels/), 1, 'seul le message de Deadlands est modifié');
assert.match(texts(body(ids()[2])).join('\n'), /<a:k_pulse_violet:1> \*\*01\*\*/);
LIM('refresh');
step(`refresh noté par un membre : une requête, ancien minuteur gardé, réponse privée avec Annuler, seul Deadlands modifié (${net()} appels, ${Q.n} requêtes)`);

/* 4. Annuler par une autre personne, puis par la bonne, puis trop tard */
const undo = JSON.parse(eph()).components[0].components.find(c => c.type === 1).components[0].custom_id;
reset();
assert.equal(await click('1003', undo), 200);
assert.match(eph(), /Seule la personne/);
assert.equal((await sql('SELECT refresh_by FROM piles WHERE id = ?', AW1))[0].refresh_by, 'd:1001');
reset();
assert.equal(await click('1001', undo, undefined, { locale: 'en-US' }), 200);
const back = await sql('SELECT id, refresh_at, refresh_by, refresh_prev FROM piles WHERE id IN (?, ?) ORDER BY id', AW1, AW2);
back.forEach((p, k) => { assert.equal(p.refresh_at, before[k].refresh_at); assert.equal(p.refresh_by, before[k].refresh_by); assert.equal(p.refresh_prev, ''); });
assert.match(eph(), /Refresh undone · Abandoned Ward 01, Abandoned Ward 02/);
assert.equal(count(/^PATCH \/channels/), 1);
assert.match(texts(body(ids()[2])).join('\n'), /<a:k_pulse_rouge:3> \*\*01\*\*/);
reset();
assert.equal(await click('1001', undo), 200);
assert.match(eph(), /Trop tard/);
step('Annuler : refusé à une autre personne, minuteurs remis comme avant (réponse en anglais), message remis, pas deux fois');

/* 5. compte pas validé, inconnu, signature fausse, clic rejoué */
reset();
assert.equal(await click('1002', 'skr:deadlands:0', [IE10]), 200);
assert.match(eph(), /réservé aux membres validés/);
reset();
assert.equal(await click('9999', 'skr:deadlands:0', [IE10]), 200);
assert.equal(await click('1001', 'skr:deadlands:0', [IE10], { badSig: true }), 401);
assert.equal(await click('1001', 'skr:deadlands:0', [IE10], { stamp: Date.now() - 10 * 6e4 }), 401);
assert.equal((await sql('SELECT refresh_by FROM piles WHERE id = ?', IE10))[0].refresh_by, 'd:1003');
assert.equal(count(/channels/), 0);
step('refusés : compte en attente, inconnu, signature fausse, clic de plus de 5 min');

/* 6. gros hexagone : 42 réservés dans 4 villes -> plusieurs messages, villes entières ; messages modifiés sur place et ajoutés en bas */
const towns = [['Westgate Keep', 14], ['Longstone', 12], ['Kingstone', 10], ['The Gallows', 6]];
for (const [t, k] of towns) for (let j = 1; j <= k; j++) await pile('Westgate', t, String(j).padStart(2, '0'), { creator: 'Un_pseudo_assez_long_42' });
await RAW.prepare("INSERT INTO hexes (norm, hex, role, at, upd_by) VALUES ('westgate', 'Westgate', 'front', 0, '')").run();
const keep = ids();
reset(); rep = await cron();
const west = ids().filter(id => /Westgate/.test(head(id)));
assert.ok(west.length >= 3, 'Westgate en plusieurs messages : ' + west.length);
assert.equal(count(/^DELETE/), 0, 'rien de supprimé');
assert.equal(rep.edited, 1); assert.equal(rep.sent, west.length);
assert.deepEqual(ids().slice(0, 3), keep, 'les messages existants gardés');
assert.deepEqual(heads(), [RT, CP, '## <:k_role_front:4> Westgate', ...west.slice(1).map(() => '## <:k_role_front:4> Westgate (suite)'), DL]);
let seen = 0;
west.forEach((id, k) => {
  checkLimits(body(id));
  assert.match(texts(body(id))[0], new RegExp(`message ${k + 1}/${west.length}`));
  seen += select(body(id)).options.length;
});
assert.equal(seen, 42, 'chaque stockpile dans un seul menu');
const cuts = west.flatMap(id => labels(body(id)));
assert.ok(cuts.filter(s => /\(suite\)/.test(s)).length <= 1, 'au plus une ville coupée');
LIM('gros hexagone');
step(`gros hexagone : ${west.length} messages « (suite) », 42 stockpiles, menus de 25 au plus ; 1 message modifié, ${rep.sent} ajoutés en bas, Deadlands toujours en bas`);

/* 7. refresh d'un menu entier, puis de 25 stockpiles d'un coup (le plus qu'un menu peut envoyer) : une requête, limites tenues */
const big = west.find(id => select(body(id)).options.length >= 12);
let opts = select(body(big)).options.map(o => o.value);
reset();
assert.equal(await click('1003', select(body(big)).custom_id, opts), 200);
assert.equal((await sql(`SELECT COUNT(*) AS n FROM piles WHERE refresh_by = 'd:1003' AND refresh_at > ?`, now))[0].n, opts.length);
assert.equal(count(/^(POST|DELETE) \/channels/), 0);
assert.equal(count(/^PATCH \/channels/), 1);
assert.match(eph(), new RegExp(`et ${opts.length - 3} autres`));
const n12 = opts.length;
opts = west.flatMap(id => select(body(id)).options.map(o => o.value)).slice(0, 25);
reset();
assert.equal(await click('1001', 'skr:westgate:0', opts), 200);
assert.equal((await sql(`SELECT COUNT(*) AS n FROM piles WHERE refresh_by = 'd:1001' AND refresh_at > ?`, now))[0].n, 25);
assert.match(eph(), /et 22 autres/);
assert.equal(count(/^(POST|DELETE) \/channels/), 0);
LIM('refresh de 25');
step(`refresh d'un menu entier (${n12}) puis de 25 stockpiles : une requête, ${Q.n} requêtes D1, ${net()} appels, découpage inchangé`);

/* 8. message supprimé à la main : les suivants prennent sa place, un message ajouté en bas */
await RAW.prepare('UPDATE piles SET refresh_at = ? WHERE id = ?').bind(now - 49 * H, MT).run();   // Mousetrap change d'état
const gone = ids()[0];
D.msgs.delete(gone); D.chans.set(CH, ids().slice(1));
reset(); rep = await cron();
assert.equal(rep.sent, 1); assert.equal(rep.err, '');
assert.deepEqual(heads().slice(0, 2), [RT, CP]); assert.equal(heads().at(-1), DL);
assert.ok(!JSON.parse((await sql("SELECT v FROM meta WHERE k = 'dcs:msgs'"))[0].v).list.some(x => x.id === gone));
step(`message supprimé à la main : salon refait dans le même ordre sans rien supprimer (${rep.edited} modifiés, 1 ajouté)`);

/* 9. hexagone retiré : les messages remontent, ceux du bas en trop supprimés */
await RAW.prepare("DELETE FROM piles WHERE hex = 'Westgate'").run();
const n0 = ids().length;
reset(); rep = await cron();
assert.deepEqual(heads(), [RT, CP, DL]);
assert.equal(rep.deleted, n0 - 3); assert.equal(rep.sent, 0);
step(`hexagone retiré : ${rep.edited} message modifié, ${rep.deleted} supprimés en bas`);

/* 10. beaucoup de changements d'un coup : 40 appels au plus par passage, la suite au passage suivant, sans doublon */
for (let j = 1; j <= 45; j++) await pile('Zone ' + String(j).padStart(2, '0'), 'Ville', '01', { role: 'back' });
reset(); rep = await cron();
assert.equal(rep.more, true); assert.ok(rep.calls <= 40); LIM('passage coupé');
reset(); rep = await cron();
assert.equal(rep.more, false); assert.equal(rep.err, '');
assert.equal(ids().length, 48); assert.equal(new Set(ids()).size, 48);
assert.equal(heads()[0], '## <:k_role_back:6> Zone 45'); assert.equal(heads().at(-1), DL);
await RAW.prepare("DELETE FROM piles WHERE hex LIKE 'Zone %'").run();
reset(); rep = await cron(); assert.equal(rep.more, true); LIM('retrait coupé');
reset(); rep = await cron(); assert.equal(rep.more, false);
assert.deepEqual(heads(), [RT, CP, DL]);
step('48 messages à revoir : passage coupé à 40 appels, terminé au suivant, ordre juste et sans doublon, puis retour à 3');

/* 11. messages du bot oubliés (passage coupé avant l'enregistrement) : supprimés ; messages des membres gardés */
const orphan = String(D.next++), human = String(D.next++);
D.msgs.set(orphan, { ch: CH, body: body(ids()[0]), author: APP }); D.msgs.set(human, { ch: CH, body: { components: [] }, author: '42' });
chan(CH).push(orphan, human);
await RAW.prepare("UPDATE meta SET v = json_set(v, '$.cl', 0) WHERE k = 'dcs:msgs'").run();
reset(); rep = await cron();
assert.ok(!D.msgs.has(orphan) && D.msgs.has(human));
assert.equal(count(/^DELETE/), 1);
step('message du bot oublié supprimé, message d’un membre gardé');
D.msgs.delete(human); D.chans.set(CH, ids().filter(x => x !== human));

/* 12. clic pendant un passage : refresh noté, salon mis à jour au passage suivant */
await RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('dcs:lock', 'autre', ?)").bind(Date.now()).run();
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f) => realTimeout(f, 0);
reset();
assert.equal(await click('1001', 'skr:deadlands:0', [IE10]), 200);
globalThis.setTimeout = realTimeout;
assert.match(eph(), /Refresh noté/);
assert.equal(count(/channels/), 0);
assert.equal((await sql("SELECT COUNT(*) AS n FROM meta WHERE k = 'dcs:want'"))[0].n, 1);
await RAW.prepare("DELETE FROM meta WHERE k = 'dcs:lock'").run();
reset(); rep = await syncChannel(env, Date.now() - 1000);
assert.equal(count(/^PATCH \/channels/), 1);
step('clic pendant un passage : refresh noté, passage marqué à refaire, message mis à jour ensuite');

/* 12 bis. Discord refuse les volets (400) : ancienne mise en page pendant 24 h, puis nouvel essai */
await RAW.prepare('UPDATE piles SET refresh_at = ? WHERE id = ?').bind(Date.now() - 2 * H, AW2).run();   // Deadlands change
D.noCol = true;
reset(); rep = await cron();
assert.equal(rep.err, ''); assert.equal(rep.legacy, true);
assert.equal(vols(body(ids()[2])).length, 0, 'plus de volet');
assert.match(texts(body(ids()[2])).join('\n'), /\*\*<:k_ville:\d+> Abandoned Ward\*\*\n<a:k_pulse_rouge:3> \*\*01\*\*/);
assert.equal((await sql("SELECT COUNT(*) AS n FROM meta WHERE k = 'dcs:nocol'"))[0].n, 1);
const legacyRun = count(/^PATCH \/channels/);
reset(); rep = await cron();
assert.equal(count(/channels/), 0, 'pas de nouvel essai avant 24 h'); assert.equal(rep.legacy, true);
D.noCol = false;
await RAW.prepare("UPDATE meta SET at = ? WHERE k = 'dcs:nocol'").bind(Date.now() - 25 * H).run();
reset(); rep = await cron();
assert.equal(rep.legacy, false); assert.ok(vols(body(ids()[2])).length > 0, 'volets remis'); assert.equal(rep.err, '');
step(`volets refusés (400) : ancienne mise en page tout de suite (${legacyRun} modifications), gardée 24 h sans nouvel essai, volets remis ensuite`);

/* 12 ter. saisie sur le site : le site demande la mise à jour (action stockSalon), faite en tâche de fond juste après la réponse */
const { sha256 } = await import('../src/util.js');
const SID = 'ab'.repeat(32);
await RAW.batch([RAW.prepare('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?)').bind(await sha256(SID), 'd:1001', Date.now()),
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0) ON CONFLICT (k) DO NOTHING").bind(JSON.stringify({ n: 120, active: true, start: now - 7 * 24 * H }))]);
await RAW.prepare('UPDATE piles SET refresh_at = ? WHERE id = ?').bind(Date.now() - 30 * H, IE10).run();   // saisie faite sur le site
const site = async (action, sid = SID) => {
  const w = [];
  const r = await (await worker.fetch(new Request('http://krgg-api.test/', { method: 'POST', body: JSON.stringify({ action, session: sid }) }), env, { waitUntil: p => w.push(p) })).json();
  await Promise.all(w);
  return r;
};
reset();
const sr = await site('stockSalon');
assert.deepEqual(sr, { ok: true, data: { queued: true } });
assert.equal(count(/^PATCH \/channels/), 1, 'Deadlands modifié aussitôt');
assert.match(texts(body(ids()[2])).join('\n'), /<a:k_pulse_orange:2> \*\*10\*\*/);
reset();
assert.equal((await site('stockSalon')).ok, true); assert.equal(count(/channels/), 0, 'rien de changé : aucun appel');
assert.equal((await site('stockSalon', 'cd'.repeat(32))).ok, false, 'session inconnue refusée');
assert.deepEqual(await site('stockSalon', 'pas-une-session'), { ok: false, error: 'auth' });
step('saisie sur le site : stockSalon remet le salon à jour aussitôt (tâche de fond), rien si rien ne change, session exigée');

/* 13. salon changé : anciens messages supprimés, nouveaux envoyés */
const env2 = { ...env, STOCK_CHANNEL: CH2 };
reset(); rep = await cron(env2);
assert.equal(ids(CH).length, 0); assert.deepEqual(heads(CH2), [RT, CP, DL]);
assert.equal(rep.deleted, 3); assert.equal(rep.sent, 3);
step('salon changé : 3 messages supprimés de l’ancien, 3 envoyés dans le nouveau');

/* 14. aucun stockpile réservé : un message d'attente ; sans réglages : rien ; /ping sans valeur secrète */
await RAW.prepare("UPDATE piles SET name = 'Public'").run();
reset(); rep = await cron(env2);
assert.equal(ids(CH2).length, 1); assert.match(head(ids(CH2)[0]), /Stockpiles réservés/);
reset();
const w = []; await worker.scheduled({}, { ...env, DISCORD_BOT_TOKEN: '' }, { waitUntil: p => w.push(p) }); await Promise.all(w);
assert.equal(D.calls.length, 0);
const ping = await (await worker.fetch(new Request('http://krgg-api.test/ping'), env2)).json();
assert.equal(ping.data.rev, 11); assert.equal(ping.data.salon.ready, true); assert.equal(ping.data.salon.last.err, '');
assert.ok(!JSON.stringify(ping).includes('jeton-du-bot') && !JSON.stringify(ping).includes(CH2));
step('aucun réservé : message d’attente ; sans jeton : aucun envoi ; /ping : réglages présents et dernier passage, sans valeur secrète');

/* 15. calcul d'un passage ordinaire (offre gratuite : 10 ms) : 25 hexagones, 150 stockpiles, rien à envoyer */
await RAW.prepare('DELETE FROM piles').run();
for (let h = 1; h <= 25; h++) for (let j = 1; j <= 6; j++) await pile('Hexagone ' + h, 'Ville ' + (j % 3), String(j).padStart(2, '0'), { role: ['front', 'mid', 'back'][h % 3] });
await cron(env2);
let cpu = Infinity;
for (let k = 0; k < 5; k++) { const c0 = process.cpuUsage(); await cron(env2); const c = process.cpuUsage(c0); cpu = Math.min(cpu, (c.user + c.system) / 1000); }
console.log(`   calcul d'un passage sans changement (25 hexagones, 150 stockpiles) : ${cpu.toFixed(1)} ms dans Node (base simulée comprise)`);
step('passage ordinaire mesuré');

console.log(`\n${ok} étapes, 0 échec`);
