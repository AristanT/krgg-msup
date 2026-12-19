// Banc de test du salon Discord des Engine Rooms (worker/src/salon-er.js) : le Worker dans Node (base D1 simulée), API Discord
// simulée, comme salon.mjs. Messages par hexagone (ordre, minuteurs, menus), priorités en bas, plein d'une ou plusieurs Engine Rooms
// (niveau, journal, réponse privée), Annuler, droits, lignes électriques, découpage d'un gros hexagone, salon pareil que celui des
// stockpiles refusé, appels partagés avec le salon des stockpiles au Cron, /ping, limites de l'offre gratuite.
// Lancer : node worker/test/salon-er.mjs
import assert from 'node:assert/strict';
import { d1 } from './d1.mjs';
import { flat, nComp, checkCollapsible } from './volets.mjs';

const worker = (await import('../src/index.js')).default;
const { schema } = await import('../src/db.js');
const { syncEngineChannel } = await import('../src/salon-er.js');
const API = 'http://discord.test/api/v10', APP = '1580670637133795526', GUILD = '815567975603109909';
const CE = '1460000000000000001', CS = '1460000000000000009';
const enc = s => new TextEncoder().encode(s);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PUB = hex(await crypto.subtle.exportKey('raw', kp.publicKey));

/* ---------- base D1 simulée, requêtes comptées (offre gratuite : 50 par appel du Worker ; d'après la doc de Cloudflare un lot compte
   pour une requête, compté ici par requête du lot comme dans salon.mjs, par prudence) ---------- */
const RAW = d1(), Q = { n: 0 };
const wrapSt = st => ({ sql: st.sql, args: st.args, _st: st, bind: (...a) => wrapSt(st.bind(...a)),
  all: () => (Q.n++, st.all()), run: () => (Q.n++, st.run()), first: c => (Q.n++, st.first(c)), raw: () => (Q.n++, st.raw()) });
const DB = { _db: RAW._db, prepare: sql => wrapSt(RAW.prepare(sql)), batch: list => { Q.n += list.length; return RAW.batch(list.map(s => s._st || s)); }, exec: s => RAW.exec(s) };
const env = { DB, LOGI_KEY: 'cle', DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_PUBLIC_KEY: PUB, ENGINE_CHANNEL: CE, DISCORD_API: API };
await schema(env);

/* ---------- Discord simulé ---------- */
const DS = { msgs: new Map(), chans: new Map(), calls: [], site: 0, eph: [], next: 9000,
  emojis: [['k_pulse_violet', 1, true], ['k_pulse_orange', 2, true], ['k_pulse_rouge', 3, true], ['k_point_gris', 4], ['k_point_bleu', 5], ['k_sablier', 6]] };
const res = (body, status = 200, h = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } });
const chan = id => { if (!DS.chans.has(id)) DS.chans.set(id, []); return DS.chans.get(id); };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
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
  if ((m === 'POST' || m === 'PATCH') && DS.noCol && JSON.stringify(body).includes('"type":24')) return res({ code: 50035, message: 'Invalid Form Body' }, 400);
  if (m === 'POST') { const i = String(DS.next++); DS.msgs.set(i, { ch: c, body, author: APP }); chan(c).push(i); return res({ id: i }); }
  if (!DS.msgs.has(id) || DS.msgs.get(id).ch !== c) return res({ message: 'Unknown Message' }, 404);
  if (m === 'PATCH') { DS.msgs.get(id).body = body; return res({ id }); }
  if (m === 'DELETE') { DS.msgs.delete(id); DS.chans.set(c, chan(c).filter(x => x !== id)); return res(null, 204); }
  throw new Error('méthode inattendue');
};
const reset = () => { DS.calls = []; DS.eph = []; DS.site = 0; Q.n = 0; };
const count = re => DS.calls.filter(c => re.test(c)).length;
const net = () => DS.calls.length + DS.site;

/* ---------- données ---------- */
const H = 36e5, now = Date.now();
let n = 0;
async function er(region, name, o = {}) {
  const id = 'E' + (++n);
  await RAW.prepare('INSERT INTO engines (id, name, note, region, x, y, fuel, level, load, manual, updated_at, updated_by, created_at, created_by, ver) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)')
    .bind(id, name, '', region, 1000 + n, 2000, o.fuel || 'diesel', o.level ?? 50, JSON.stringify(o.load || { obs: 1, gar: 4 }), o.manual ?? -1,
      o.at === undefined ? now - 2 * H : o.at, o.by || 'd:1003', now - 48 * H, o.creator || 'd:1001').run();
  return id;
}
// 1 bunker d'observation + 4 garnisons : 0,72 RP/h, soit 0,36 L de diesel par heure
const NORD = await er('Deadlands', 'ER pattern nord', { level: 100 });                          // 100 L : 11 jours, or
const SUD = await er('Deadlands', 'ER pattern sud', { level: 2 });                              // 2 L : 5,6 h, rouge
const GARE = await er("Callahan's Passage", 'ER de la gare', { level: 0, at: now - 30 * H });    // vide
const NEUF = await er("Callahan's Passage", 'ER neuve', { at: 0, level: 0 });                   // jamais renseignée
const COAL = await er('Westgate', 'ER Storm Cannon', { fuel: 'coal', level: 60, load: { s: { storm: [4, 0] } } });   // 8,3 RP/h : 60 charbon, 7,2 h
const GRID = await er('Westgate', 'ER réseau', { fuel: 'grid', level: 0 });
await RAW.batch([
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('users', ?, 0)").bind(JSON.stringify([['d:1001', 'Kaelen', 'member'], ['d:1002', 'Recrue', 'pending'], ['d:1003', 'Ari', 'admin']])),
  RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('war', ?, 0)").bind(JSON.stringify({ n: 120, active: true, start: now - 7 * 24 * H }))
]);
const sql = async (q, ...a) => (await RAW.prepare(q).bind(...a).all()).results;
async function cron(e = env) {
  const w = [];
  await worker.scheduled({}, e, { waitUntil: p => w.push(p) });
  await Promise.all(w);
  const r = await sql("SELECT v FROM meta WHERE k = 'dce:last'");
  return r.length ? JSON.parse(r[0].v) : null;
}
const ids = (c = CE) => chan(c).slice();
const body = id => DS.msgs.get(id).body;
const texts = b => flat(b.components[0].components).filter(c => c.type === 10).map(c => c.content);
const top = b => b.components[0].components.filter(c => c.type === 10).map(c => c.content).join('\n');   // hors volet
const vols = b => b.components[0].components.filter(c => c.type === 24).flatMap(c => c.items);
const head = id => texts(body(id))[0].split('\n')[0];
const heads = (c = CE) => ids(c).map(head);
const select = b => { const r = b.components[0].components.find(c => c.type === 1 && c.components[0].type === 3); return r ? r.components[0] : null; };
function checkLimits(b) {
  assert.ok(nComp(b.components) <= 40, 'au plus 40 composants');
  b.components[0].components.filter(c => c.type === 24).forEach(checkCollapsible);
  assert.ok(texts(b).join('').length <= 4000, 'au plus 4 000 caractères de texte');
  assert.equal(b.flags, 1 << 15);
  assert.ok(!b.components[0].accent_color, 'pas de barre de couleur');
  const s = select(b);
  if (s) {
    assert.ok(s.options.length >= 1 && s.options.length <= 25 && s.max_values === Math.min(s.options.length, 10) && s.min_values === 1);
    s.options.forEach(o => assert.ok(o.label.length <= 100 && o.description.length <= 100 && o.value.length <= 100));
    assert.ok(s.custom_id.length <= 100 && s.placeholder.length <= 150 && /^skr:er:/.test(s.custom_id));
  }
}
const LIM = what => {
  assert.ok(net() <= 40, `${what} : ${net()} appels réseau (offre gratuite : 50)`);
  assert.ok(Q.n <= 45, `${what} : ${Q.n} requêtes D1 (offre gratuite : 50)`);
};
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const PRIO = /^## <a:k_pulse_rouge:3> À remplir en priorité/;

/* 1. premier passage : emojis du salon créés, un message par hexagone (par nom), priorités en bas */
reset();
let rep = await cron();
const er0 = DS.emojis.find(e => e[0] === 'k_er');
assert.ok(['k_er', 'k_point_or', 'k_eclair', 'k_fuel_diesel', 'k_fuel_petrol', 'k_fuel_coal'].every(nm => DS.emojis.some(e => e[0] === nm)), 'emojis du salon créés');
assert.ok(!DS.emojis.some(e => e[0] === 'k_caisse'), 'emojis du salon des stockpiles pas créés ici');
const K = `<:k_er:${er0[1]}> `;
assert.deepEqual(heads().slice(0, 3), [`## ${K}Callahan's Passage`, `## ${K}Deadlands`, `## ${K}Westgate`]);
assert.match(heads()[3], PRIO);
assert.equal(ids().length, 4);
ids().forEach(id => checkLimits(body(id)));
const dl = texts(body(ids()[1])).join('\n');
assert.match(dl, /<:k_point_or:\d+> \*\*ER pattern nord\*\* · <:k_fuel_diesel:\d+> Diesel · 0,36 L\/h\n-# <:k_sablier:6> Vide <t:\d+:R> · 100 L saisis <t:\d+:R> par Ari/);
assert.match(dl, /<a:k_pulse_rouge:3> \*\*ER pattern sud\*\*/);
assert.match(texts(body(ids()[1]))[0], /2 Engine Rooms · <a:k_pulse_rouge:3> 1 sous 12 h/);
const cp = texts(body(ids()[0])).join('\n');
assert.match(cp, /<a:k_pulse_rouge:3> \*\*ER de la gare\*\* .*\n-# .*Vide depuis <t:\d+:R> · 0 L saisis/);
assert.match(cp, /<:k_point_gris:4> \*\*ER neuve\*\* .*\n-# .*Jamais renseignée · posée par Kaelen/);
const wg = texts(body(ids()[2])).join('\n');
assert.match(wg, /\*\*ER Storm Cannon\*\* · <:k_fuel_coal:\d+> Charbon · 8,3 charbon\/h/);
assert.match(wg, /<:k_eclair:\d+> \*\*ER réseau\*\* · Ligne électrique\n-# Ligne électrique : pas de carburant à remettre/);
assert.deepEqual(select(body(ids()[2])).options.map(o => o.value), [COAL], 'ligne électrique pas dans le menu');
assert.equal(select(body(ids()[2])).options[0].description, 'moins de 8 h · Charbon');
assert.deepEqual(select(body(ids()[3])).options.map(o => o.value), [GARE, NEUF, SUD, COAL], 'priorités : vide, jamais renseignée, puis par heures restantes');
assert.match(texts(body(ids()[3])).join('\n'), /\*\*ER de la gare\*\* · Callahan's Passage · /);
// volet « Stock suffisant » : ce qui va bien replié, le reste visible
assert.deepEqual(vols(body(ids()[1])).map(it => [it.label, it.description, it.expanded]), [['Stock suffisant', '1 Engine Room · rien d’urgent', false]]);
assert.match(top(body(ids()[1])), /\*\*ER pattern sud\*\*/); assert.doesNotMatch(top(body(ids()[1])), /ER pattern nord/);
assert.match(vols(body(ids()[1]))[0].components[0].content, /\*\*ER pattern nord\*\*/);
assert.equal(vols(body(ids()[0])).length, 0, "Callahan's Passage : vide et jamais renseignée, rien de replié");
assert.deepEqual(vols(body(ids()[2])).map(it => it.label), ['Stock suffisant']);
assert.match(top(body(ids()[2])), /ER Storm Cannon/); assert.match(vols(body(ids()[2]))[0].components[0].content, /ER réseau/);
assert.equal(vols(body(ids()[3])).length, 0, 'priorités sans volet');
const nordEnd = Number(/Vide <t:(\d+):R> · 100 L/.exec(dl)[1]);
assert.ok(Math.abs(nordEnd * 1000 - (now - 2 * H + 100 / 0.36 * H)) < 1500, 'minuteur : vide 100 / 0,36 h après la saisie');
assert.equal(rep.sent, 4); assert.equal(rep.err, ''); assert.equal(rep.more, false);
LIM('premier passage');
step(`premier passage : 3 hexagones par nom puis priorités en bas, 6 emojis créés, minuteurs justes, ${net()} appels réseau, ${Q.n} requêtes D1`);

/* 2. rien n'a changé (minuteurs : horodatages Discord) : aucun appel */
reset(); rep = await cron();
assert.equal(net(), 0); assert.equal(rep.sent + rep.edited + rep.deleted, 0);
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
const eph = () => JSON.stringify(DS.eph[0].body);
const row = async id => (await sql('SELECT * FROM engines WHERE id = ?', id))[0];

/* 3. plein de deux Engine Rooms (menu des priorités) par un membre : réservoirs pleins, journal, réponse privée, salon à jour */
reset();
const b0 = { sud: await row(SUD), coal: await row(COAL) };
assert.equal(await click('1001', 'skr:er:prio:0', [SUD, COAL]), 200);
const sud = await row(SUD), coal = await row(COAL);
assert.equal(sud.level, 100); assert.equal(coal.level, 200);
assert.equal(sud.updated_by, 'd:1001'); assert.ok(Date.now() - sud.updated_at < 5000); assert.equal(sud.ver, b0.sud.ver + 1);
const logs = await sql("SELECT * FROM englog WHERE act = 'full' ORDER BY eid");
assert.equal(logs.length, 2);
const ls = logs.find(l => l.eid === SUD);
assert.equal(ls.ukey, 'd:1001'); assert.equal(ls.pseudo, 'Kaelen'); assert.equal(ls.war, 120); assert.equal(ls.level, 100);
assert.ok(Math.abs(ls.before - (2 - 0.36 * 2)) < 0.02, 'avant : niveau estimé'); assert.ok(Math.abs(ls.added - (100 - ls.before)) < 0.02, 'ajouté : le complément');
assert.equal(DS.eph.length, 1); assert.equal(DS.eph[0].m, 'PATCH');
assert.match(eph(), /Plein noté · ER pattern sud, ER Storm Cannon/);
assert.match(eph(), /\*\*ER pattern sud\*\* : réservoir plein \(100 L\), vide <t:\d+:R> \(le <t:\d+:f>\)/);
assert.match(eph(), /réservoir plein \(200 charbon\)/);
assert.match(eph(), /sku:er:u/);
assert.ok(count(/^PATCH \/channels/) >= 3 && count(/^(POST|DELETE) \/channels/) === 0, 'Deadlands, Westgate et les priorités modifiés sur place');
assert.match(texts(body(ids()[1])).join('\n'), /<:k_point_or:\d+> \*\*ER pattern sud\*\* .*\n-# .* · 100 L saisis <t:\d+:R> par Kaelen/);
assert.deepEqual(vols(body(ids()[1])).map(it => it.description), ['2 Engine Rooms · rien d’urgent'], 'pleine : passée dans le volet');
assert.deepEqual(select(body(ids()[3])).options.map(o => o.value), [GARE, NEUF, COAL], 'le charbon plein (24 h pour 4 tirs par jour) reste sous 24 h');
const v1 = (await sql("SELECT v FROM meta WHERE k = 'erv'"))[0].v;
LIM('plein');
step(`plein de 2 Engine Rooms : 100 L et 200 charbon, journal (avant, ajouté, guerre), réponse privée avec Annuler, salon modifié sur place (${net()} appels, ${Q.n} requêtes)`);

/* 4. Annuler : refusé à une autre personne, puis remis comme avant (réponse en anglais), puis trop tard */
const undo = JSON.parse(eph()).components[0].components.find(c => c.type === 1).components[0].custom_id;
reset();
assert.equal(await click('1003', undo), 200);
assert.match(eph(), /Seule la personne/);
assert.equal((await row(SUD)).level, 100);
reset();
assert.equal(await click('1001', undo, undefined, { locale: 'en-US' }), 200);
const s2 = await row(SUD), c2 = await row(COAL);
assert.equal(s2.level, b0.sud.level); assert.equal(s2.updated_at, b0.sud.updated_at); assert.equal(s2.updated_by, b0.sud.updated_by);
assert.equal(c2.level, b0.coal.level);
assert.equal((await sql("SELECT COUNT(*) AS n FROM englog WHERE act = 'full'"))[0].n, 0, 'lignes du journal retirées');
assert.notEqual((await sql("SELECT v FROM meta WHERE k = 'erv'"))[0].v, v1, 'version de la liste changée : le site relit');
assert.match(eph(), /Full tank undone · ER pattern sud, ER Storm Cannon/);
assert.deepEqual(select(body(ids()[3])).options.map(o => o.value), [GARE, NEUF, SUD, COAL]);
reset();
assert.equal(await click('1001', undo), 200);
assert.match(eph(), /Trop tard/);
step('Annuler : refusé à une autre personne, niveaux et saisies remis, journal retiré (réponse en anglais), pas deux fois');

/* 5. Annuler après une autre saisie : celle-ci gardée */
reset();
assert.equal(await click('1003', 'skr:er:deadlands:0', [SUD]), 200);
const undo2 = JSON.parse(eph()).components[0].components.find(c => c.type === 1).components[0].custom_id;
await RAW.prepare('UPDATE engines SET level = 40, ver = ver + 1 WHERE id = ?').bind(SUD).run();   // saisie sur le site entre-temps
reset();
assert.equal(await click('1003', undo2), 200);
assert.equal((await row(SUD)).level, 40);
assert.match(eph(), /Plein annulé · —/);
step('Annuler après une saisie sur le site : la saisie gardée, rien remis');

/* 6. droits et clics refusés : compte en attente, inconnu, ligne électrique seule, signature fausse, clic rejoué */
reset();
assert.equal(await click('1002', 'skr:er:deadlands:0', [SUD]), 200);
assert.match(eph(), /réservé aux membres validés/);
reset();
assert.equal(await click('9999', 'skr:er:deadlands:0', [SUD]), 200);
assert.match(eph(), /réservé aux membres validés/);
reset();
assert.equal(await click('1001', 'skr:er:westgate:0', [GRID]), 200);
assert.match(eph(), /Rien n’a été noté/);
assert.equal((await row(GRID)).ver, 0);
assert.equal(await click('1001', 'skr:er:deadlands:0', [SUD], { badSig: true }), 401);
assert.equal(await click('1001', 'skr:er:deadlands:0', [SUD], { stamp: Date.now() - 10 * 6e4 }), 401);
assert.equal((await row(SUD)).level, 40);
step('refusés : compte en attente, inconnu, ligne électrique, signature fausse, clic de plus de 5 min');

/* 7. gros hexagone : 30 Engine Rooms -> plusieurs messages « (suite) », menus de 25 au plus ; plein de 10 d'un coup (le plus qu'un menu
   laisse choisir), un 11e ignoré */
for (let j = 1; j <= 30; j++) await er('Farranac Coast', 'ER bunker ' + String(j).padStart(2, '0') + ' du grand pattern', { level: 10 + j, creator: 'd:1003', by: 'd:1001' });
reset(); rep = await cron();
const fc = ids().filter(id => /Farranac Coast/.test(head(id)));
assert.ok(fc.length >= 2, 'Farranac Coast en plusieurs messages : ' + fc.length);
assert.match(head(fc[1]), /Farranac Coast \(suite\)/);
fc.forEach((id, k) => { checkLimits(body(id)); assert.match(texts(body(id))[0], new RegExp(`message ${k + 1}/${fc.length}`)); });
assert.equal(fc.reduce((s, id) => s + select(body(id)).options.length, 0), 30, 'chaque Engine Room dans un seul menu');
assert.match(heads()[0], /Callahan's Passage/); assert.match(heads().at(-1), PRIO);
LIM('gros hexagone');
const many = fc.flatMap(id => select(body(id)).options.map(o => o.value)).slice(0, 11);
reset();
assert.equal(await click('1003', 'skr:er:farranaccoast:0', many), 200);
assert.equal((await sql(`SELECT COUNT(*) AS n FROM engines WHERE level = 100 AND updated_by = 'd:1003' AND updated_at > ?`, now))[0].n, 10);
assert.match(eph(), /et 7 autres/);
LIM('plein de 10');
step(`gros hexagone : ${fc.length} messages, 30 Engine Rooms, puis plein de 10 d'un coup (${Q.n} requêtes D1 en comptant chaque requête des lots, ${net()} appels)`);

/* 8. Engine Room supprimée et hexagone vidé : messages remontés, celui en trop supprimé */
await RAW.prepare("DELETE FROM engines WHERE region = 'Farranac Coast'").run();
reset(); rep = await cron();
assert.equal(ids().length, 4); assert.match(heads()[1], /Deadlands/); assert.match(heads().at(-1), PRIO);
assert.equal(rep.sent, 0); assert.ok(rep.deleted >= 1);
step(`hexagone vidé : ${rep.edited} messages modifiés, ${rep.deleted} supprimés en bas`);

/* 9. même salon que les stockpiles : refusé ; les deux salons au Cron : appels partagés (40 au plus), chacun à son tour */
reset();
rep = await syncEngineChannel({ ...env, STOCK_CHANNEL: CE }, Date.now());
assert.equal(rep.skipped, 'config'); assert.equal(net(), 0);
const both = { ...env, STOCK_CHANNEL: CS };
for (let j = 1; j <= 45; j++) await er('Zone ' + String(j).padStart(2, '0'), 'ER ' + j, { level: 100 });
reset(); rep = await cron(both);
assert.ok(net() <= 40, `${net()} appels pour les deux salons`); LIM('deux salons');
let guard = 0;
while ((rep.more || JSON.parse((await sql("SELECT v FROM meta WHERE k = 'dcs:last'"))[0].v).more) && guard++ < 6) { reset(); rep = await cron(both); LIM('deux salons, suite'); }
assert.equal(rep.more, false); assert.equal(rep.err, '');
assert.equal(ids().length, 4 + 45); assert.equal(new Set(ids()).size, 49);
assert.equal(ids(CS).length, 1, 'salon des stockpiles : son message d’attente');
step(`deux salons au même Cron : 40 appels au plus par passage, terminé en ${guard + 1} passages, sans doublon`);
await RAW.prepare("DELETE FROM engines WHERE region LIKE 'Zone %'").run();
for (let g = 0; g < 4; g++) { reset(); rep = await cron(); if (!rep.more) break; }
assert.equal(ids().length, 4);

/* 10. clic pendant un passage : plein noté, salon mis à jour ensuite */
await RAW.prepare("INSERT INTO meta (k, v, at) VALUES ('dce:lock', 'autre', ?)").bind(Date.now()).run();
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = f => realTimeout(f, 0);
reset();
assert.equal(await click('1001', 'skr:er:callahanspassage:0', [GARE]), 200);
globalThis.setTimeout = realTimeout;
assert.match(eph(), /Plein noté · ER de la gare/);
assert.equal(count(/channels/), 0);
assert.equal((await sql("SELECT COUNT(*) AS n FROM meta WHERE k = 'dce:want'"))[0].n, 1);
await RAW.prepare("DELETE FROM meta WHERE k = 'dce:lock'").run();
reset(); rep = await syncEngineChannel(env, Date.now() - 1000);
assert.ok(count(/^PATCH \/channels/) >= 1);
step('clic pendant un passage : plein noté, passage marqué à refaire, messages mis à jour ensuite');

/* 10 bis. Discord refuse le volet (400) : ancienne mise en page pendant 24 h, puis nouvel essai */
await RAW.prepare('UPDATE engines SET level = 3, ver = ver + 1 WHERE id = ?').bind(NORD).run();
DS.noCol = true;
reset(); rep = await cron();
assert.equal(rep.err, ''); assert.equal(rep.legacy, true);
assert.ok(ids().every(id => vols(body(id)).length === 0), 'plus de volet');
assert.match(top(body(ids()[1])), /ER pattern nord/);
reset(); rep = await cron();
assert.equal(count(/channels/), 0, 'pas de nouvel essai avant 24 h');
DS.noCol = false;
await RAW.prepare("UPDATE meta SET at = ? WHERE k = 'dce:nocol'").bind(Date.now() - 25 * H).run();
reset(); rep = await cron();
assert.equal(rep.legacy, false); assert.ok(ids().some(id => vols(body(id)).length > 0), 'volet remis');
step('volet refusé (400) : ancienne mise en page tout de suite, gardée 24 h, volet remis ensuite');

/* 11. plus aucune Engine Room : un message d'attente ; sans réglage : rien ; /ping sans valeur secrète */
await RAW.prepare('DELETE FROM engines').run();
reset(); rep = await cron();
assert.equal(ids().length, 1); assert.match(head(ids()[0]), /^## Engine Rooms/);
reset();
const w = []; await worker.scheduled({}, { ...env, ENGINE_CHANNEL: '' }, { waitUntil: p => w.push(p) }); await Promise.all(w);
assert.equal(DS.calls.length, 0);
const ping = await (await worker.fetch(new Request('http://krgg-api.test/ping'), env)).json();
assert.equal(ping.data.salon.engine.ready, true); assert.equal(ping.data.salon.engine.channel, true); assert.equal(ping.data.salon.engine.last.err, '');
assert.ok(!JSON.stringify(ping).includes('jeton-du-bot') && !JSON.stringify(ping).includes(CE));
step('aucune Engine Room : message d’attente ; sans ENGINE_CHANNEL : aucun envoi ; /ping : réglage présent et dernier passage, sans valeur secrète');

/* 12. calcul d'un passage ordinaire (offre gratuite : 10 ms) : 20 hexagones, 120 Engine Rooms, rien à envoyer */
for (let h = 1; h <= 20; h++) for (let j = 1; j <= 6; j++) await er('Hexagone ' + h, 'ER ' + j, { level: 20 * j, load: { obs: j % 3, gar: j, radar: j % 2 } });
for (let g = 0; g < 6; g++) { rep = await cron(); if (!rep.more) break; }
let cpu = Infinity;
for (let k = 0; k < 5; k++) { const c0 = process.cpuUsage(); await cron(); const c = process.cpuUsage(c0); cpu = Math.min(cpu, (c.user + c.system) / 1000); }
console.log(`   calcul d'un passage sans changement (20 hexagones, 120 Engine Rooms) : ${cpu.toFixed(1)} ms dans Node (base simulée comprise)`);
step('passage ordinaire mesuré');

console.log(`\n${ok} étapes, 0 échec`);
