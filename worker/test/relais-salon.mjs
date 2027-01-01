// Relais krgg-relais (outils/discord-relay.js) et salon des stockpiles : clic du menu ou d'Annuler transmis tel quel à krgg-api
// (liaison de service LOGI), réponse immédiate à Discord, message d'erreur si krgg-api ne répond pas ; autres clics inchangés.
// Lancer : node worker/test/relais-salon.mjs
import assert from 'node:assert/strict';

const relay = (await import('../../outils/discord-relay.js')).default;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const APP = '1580670637133795526', GUILD = '815567975603109909';
const out = [];
globalThis.fetch = async (url, init = {}) => { out.push({ url: url instanceof Request ? url.url : String(url), m: init.method || (url instanceof Request ? url.method : 'GET'), body: init.body }); return new Response('{}', { status: 200 }); };
let logi = { status: 200 }, got = [];
const env = { DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), DISCORD_BOT_TOKEN: 'x', RELAY_KEY: 'k',
  LOGI: { fetch: async (req) => { got.push({ url: req.url, body: await req.text(), sig: req.headers.get('X-Signature-Ed25519'), ts: req.headers.get('X-Signature-Timestamp') }); return new Response('ok', { status: logi.status }); } } };
async function send(i, e = env) {
  const b = JSON.stringify(i), ts = String(Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(ts + b)));
  const w = [];
  const r = await relay.fetch(new Request('https://krgg-relais.test/interactions', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts } }), e, { waitUntil: p => w.push(p) });
  const j = await r.json();
  await Promise.all(w);
  return { j, b, sig, ts };
}
const click = (cid, values) => ({ type: 3, id: '1', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { custom_id: cid, component_type: values ? 3 : 2, values },
  member: { user: { id: '1001' }, roles: [] }, channel_id: '1' });
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };

let r = await send(click('skr:deadlands:0', ['P1', 'P2']));
assert.deepEqual(r.j, { type: 5, data: { flags: 64 } });
assert.equal(got.length, 1); assert.equal(got[0].url, 'https://krgg-api.corentin210698c.workers.dev/discord');
assert.equal(got[0].body, r.b); assert.equal(got[0].sig, r.sig); assert.equal(got[0].ts, r.ts);
assert.equal(out.length, 0, 'rien d’autre envoyé');
step('menu : « réfléchit… » privé tout de suite, clic transmis tel quel avec sa signature par la liaison LOGI, même sans rang d’officier');

got = []; out.length = 0;
r = await send(click('sku:uabc'));
assert.deepEqual(r.j, { type: 6 }); assert.equal(got.length, 1);
step('Annuler : mise à jour différée, clic transmis');

got = []; out.length = 0; logi.status = 500;
r = await send(click('skr:deadlands:0', ['P1']));
assert.equal(out.length, 1); assert.equal(out[0].m, 'PATCH'); assert.match(out[0].url, /\/webhooks\/1580670637133795526\/tok\/messages\/@original$/);
assert.match(out[0].body, /Erreur|erreur/);
step('krgg-api en erreur : message d’erreur privé à la place de « réfléchit… »');

got = []; out.length = 0; logi.status = 200;
const noBind = { ...env }; delete noBind.LOGI;
r = await send(click('skr:deadlands:0', ['P1']), noBind);
assert.equal(out[0].url, 'https://krgg-api.corentin210698c.workers.dev/discord');
step('sans liaison : adresse publique de krgg-api (erreur 1042 de Cloudflare : message d’erreur)');

got = []; out.length = 0;
r = await send({ ...click('stk:x'), member: { user: { id: '1001' }, roles: [] } });
assert.equal(got.length, 0);
assert.equal(r.j.type, 4, 'autres boutons : règles du relais inchangées (rang d’officier vérifié)');
step('autres clics : pas transmis, règles inchangées');
/* salon des todolists (relais 4) : bouton Valider comme un clic ; fenêtre de saisie demandée à krgg-api et renvoyée telle quelle ;
   saisie envoyée (type 5) transmise comme un clic ; krgg-api muet ou trop lent : message d'erreur privé à la place de la fenêtre */
got = []; out.length = 0;
r = await send(click('skr:td:v:T1:0:0:0'));
assert.deepEqual(r.j, { type: 5, data: { flags: 64 } }); assert.equal(got.length, 1);
const MODAL = { type: 9, data: { custom_id: 'skm:td:n:T1:0:0', title: 'Filtre de Masque à Gaz', components: [{ type: 18, label: 'Commandes lancées', component: { type: 4, custom_id: 'n', style: 1 } }] } };
const envM = { ...env, LOGI: { fetch: async (req) => { got.push({ url: req.url, body: await req.text(), sig: req.headers.get('X-Signature-Ed25519') }); return new Response(JSON.stringify(MODAL), { status: 200, headers: { 'Content-Type': 'application/json' } }); } } };
got = [];
r = await send(click('skm:td:n:T1:0:0'), envM);
assert.deepEqual(r.j, MODAL, 'fenêtre de krgg-api renvoyée telle quelle (réponse type 9)');
assert.equal(got.length, 1); assert.equal(got[0].body, r.b); assert.equal(got[0].sig, r.sig);
got = [];
const sub = { ...click('skm:td:n:T1:0:0'), type: 5, data: { custom_id: 'skm:td:n:T1:0:0', components: [{ type: 18, component: { type: 4, custom_id: 'n', value: '3' } }] } };
r = await send(sub);
assert.deepEqual(r.j, { type: 5, data: { flags: 64 } }, 'saisie : « réfléchit… » privé'); assert.equal(got.length, 1); assert.equal(got[0].body, r.b);
got = []; out.length = 0;
r = await send(click('sku:td:V1'));
assert.deepEqual(r.j, { type: 6 }); assert.equal(got.length, 1);
const slow = { ...env, LOGI: { fetch: () => new Promise(ok => setTimeout(() => ok(new Response('{}')), 4000)) } };
const t0 = Date.now();
r = await send(click('skm:td:n:T1:0:0'), slow);
assert.ok(Date.now() - t0 < 3500, 'réponse avant 3 s'); assert.equal(r.j.type, 4); assert.equal(r.j.data.flags, 64);
r = await send(click('skm:td:n:T1:0:0'), { ...env, LOGI: { fetch: async () => new Response('error', { status: 500 }) } });
assert.equal(r.j.type, 4); assert.match(r.j.data.content, /Erreur|erreur/);
step('todolists : Valider transmis, fenêtre de krgg-api renvoyée telle quelle, saisie transmise, Annuler ; krgg-api lent ou en erreur : message privé avant 3 s');

/* médailles (relais 5) et promotions (relais 6) : toute commande qui n'est pas d'ici transmise à krgg-api, même sans rang d'officier (il vérifie) ; suggestions rendues
   telles quelles ; simple GET de /interactions : commandes manquantes ajoutées une fois, droit Discord des officiers */
{
  const cmd = (type, name, o = {}) => ({ type, id: '1', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', data: { name, options: [], ...o }, member: { user: { id: '1001' }, roles: [] }, channel_id: '1' });
  got = []; out.length = 0; logi.status = 200;
  for (const n of ['médailles', 'setmédailles', 'setpromotion', 'prochaine', 'médailles'.normalize('NFD')]) { r = await send(cmd(2, n)); assert.deepEqual(r.j, { type: 5, data: { flags: 64 } }); assert.equal(got.pop().body, r.b); } assert.equal(out.length, 0);
  const e8 = { ...env, LOGI: { fetch: async () => new Response(JSON.stringify({ type: 8, data: { choices: [{ name: 'Tankiste', value: 'tankiste' }] } })) } };
  assert.equal((await send(cmd(4, 'setmédailles'), e8)).j.data.choices[0].value, 'tankiste'); logi.status = 500; assert.deepEqual((await send(cmd(4, 'setmédailles'))).j, { type: 8, data: { choices: [] } }); logi.status = 200;
  assert.equal((await send(cmd(2, 'stock'))).j.data.content, 'Commande réservée aux officiers.'); assert.equal((await send({ ...cmd(2, 'home'), guild_id: '1' })).j.type, 4);
  step('/médailles, /setmédailles, /setpromotion et toute autre commande : « réfléchit… » privé puis krgg-api ; suggestions, vides si krgg-api est muet ; /stock et /home inchangées');
  const OFF = ['1447590671874658365', '816614320217260072', '1063679626884436050', '1447590668083003493'], CAP = '880541370920620112';
  let roles = [], cmds = [], perms = [], fait = [];
  globalThis.fetch = async (url, init = {}) => { const u = String(url).replace('https://discord.com/api/v10', ''), m = init.method || 'GET'; fait.push(m + ' ' + u);
    if (u === `/guilds/${GUILD}/roles`) return new Response(JSON.stringify(roles));
    if (u.endsWith('/permissions')) return perms.length ? new Response(JSON.stringify({ permissions: perms })) : new Response('{}', { status: 404 });
    if (u.endsWith('/commands') && m === 'GET') return new Response(JSON.stringify(cmds));
    if (u.endsWith('/commands') && m === 'POST') { const c = JSON.parse(init.body); cmds.push({ ...c, id: String(cmds.length + 1) }); return new Response(JSON.stringify(cmds.at(-1))); } throw new Error(u); };
  const neuf = async (q = '') => (await import('../../outils/discord-relay.js?v=' + Math.random())).default, lit = async m => { fait = []; return (await (await m.fetch(new Request('https://krgg-relais.test/interactions'), env, { waitUntil() {} })).text()).split('\n'); };
  const role = (id, p) => ({ id, permissions: String(p) }), anciennes = () => ['stock', 'tech', 'home', 'wiki'].map((name, k) => ({ id: 'a' + k, name, default_member_permissions: '0' }));
  cmds = anciennes(); roles = [role(GUILD, 3072), role(OFF[0], 8192n | 3072n), role(OFF[1], 8192n | 1n << 40n), role(OFF[2], 8), role(OFF[3], 8192n | 1n << 40n), role(CAP, 3072)];
  let m = await neuf(), l = await lit(m); assert.equal(l[0], 'KRGG HOME (relais 6)'); assert.equal(l[1], 'OK - commandes sur le serveur : /stock, /tech, /home, /wiki, /médailles, /setmédailles, /setpromotion'); assert.equal(l.length, 2);
  for (const n of ['setmédailles', 'setpromotion']) assert.equal(cmds.find(c => c.name === n).default_member_permissions, '8192'); assert.ok(!('default_member_permissions' in cmds.find(c => c.name === 'médailles'))); assert.equal(fait.filter(x => x.startsWith('POST')).length, 3); await lit(m); assert.deepEqual(fait, []);
  m = await neuf(); await lit(m); assert.deepEqual(fait, [`GET /applications/${APP}/guilds/${GUILD}/commands`]);
  cmds = anciennes(); roles[5] = role(CAP, 8192); roles[1] = role(OFF[0], 8192); m = await neuf(); l = await lit(m); assert.match(l[2], /^A FAIRE .*Integrations > KRGG HOME > \/setmédailles/); assert.match(l[3], /^A FAIRE .*KRGG HOME > \/setpromotion/); assert.equal(l.length, 4); assert.equal(cmds.at(-1).default_member_permissions, '0'); perms = [{ id: OFF[0], type: 1, permission: true }]; m = await neuf(); assert.equal((await lit(m)).length, 2);
  const RE = /^[-_\p{L}\p{N}]{1,32}$/u, tout = c => [c, ...(c.options || []).flatMap(tout)]; for (const c of cmds.slice(4).flatMap(tout)) { for (const n of [c.name, ...Object.values(c.name_localizations || {})]) assert.ok(RE.test(n) && n === n.toLowerCase(), n); for (const d of [c.description, ...Object.values(c.description_localizations || {})]) assert.ok(d.length >= 1 && d.length <= 100, d); }
  // relais 5 déjà passé : seule /setpromotion est ajoutée ; ses choix et options comme krgg-api les lit (salon-prom.js)
  { const P = cmds.find(c => c.name === 'setpromotion'), [J, V] = P.options; cmds = cmds.filter(c => c !== P); m = await neuf(); await lit(m); assert.equal(fait.filter(x => x.startsWith('POST')).length, 1); assert.equal(cmds.at(-1).name, 'setpromotion');
    assert.deepEqual([J, V].map(o => [o.name, o.options.map(x => x.name + (x.required ? '!' : ''))]), [['joueur', ['joueur!', 'grade!', 'raison', 'quand']], ['vocal', ['raison']]]); assert.ok(J.options[1].autocomplete); assert.deepEqual(J.options[3].choices.map(c => c.value), ['now', 'reunion']); }
  step('simple GET : les commandes ajoutées une fois, les autres jamais touchées ; droit commun aux officiers, sinon ce qui reste à faire ; noms acceptés par Discord');
}
console.log(`\n${ok} étapes, 0 échec`);
