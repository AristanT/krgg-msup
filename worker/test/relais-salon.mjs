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
console.log(`\n${ok} étapes, 0 échec`);
