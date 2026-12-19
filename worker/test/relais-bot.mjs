// Relais krgg-relais (outils/discord-relay.js), commandes /stock et /tech (demandes d'Ari des 16 et 19 décembre 2026) :
// /stock compact (bande fine, sans la liste des stockpiles, ordre du message), bouton « Publier dans le salon » sur les réponses
// privées seulement (nouveau message public, sans ce bouton), bouton Actualiser d'un message publié resté public, /tech avec
// l'icône des arbres en taille moyenne (size 3), rang d'officier vérifié pour Publier.
// Lancer : node worker/test/relais-bot.mjs
import assert from 'node:assert/strict';
import { flat, nComp } from './volets.mjs';

const relay = (await import('../../outils/discord-relay.js')).default;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const APP = '1580670637133795526', GUILD = '815567975603109909', SITE = 'https://aristant.github.io/krgg-msup/';
const OFFICER = '816614320217260072', OFF_FR = '1261954878620696626', VOICE = '1450000000000000099';
const H = 36e5, now = Date.now();

/* ---------- réseau simulé : script Google, emojis du bot, bannières, webhooks des réponses ---------- */
const sent = [];   // réponses envoyées à Discord (webhooks de l'interaction)
const STOCK = { kind: 'H', name: 'Deadlands', role: 'front', piles: 5, oldest: now - 30 * H, war: 143, link: '#/stock/deadlands', hexes: 1,
  goals: { n: 4, ok: 3, pct: 0.81 }, focus: [{ c: 'Cloth', n: ['Basic Materials', 'Matériaux de base', '基础材料'], crates: 12, loose: 40, big: false, goal: 50 }],
  grid: [{ c: 'Cloth', n: 52 }], expire: 50, list: [{ h: 'Deadlands', t: 'Abandoned Ward', n: '01', k: 'StorageFacility', rf: now - 40 * H, r: 'front' }] };
const TECH = { war: 143, full: 99, trees: [
  { tree: 'armes', cur: 3, pct: 42.5, rate: 1.2, at: now - 2 * H, who: 'Ari', eta: now + 30 * H, pm: 4 * H, src: 'cur' },
  { tree: 'vehicules', cur: 2, pct: 80, rate: 2, at: now - 5 * H, who: 'Vosk', eta: now + 9 * H, pm: 0, src: 'cur' }] };
globalThis.fetch = async (url, init = {}) => {
  url = String(url instanceof Request ? url.url : url);
  const m = init.method || 'GET';
  if (url.startsWith('https://script.google.com/')) {
    const q = JSON.parse(init.body).q;
    return new Response(JSON.stringify({ ok: true, data: q === 'stock' ? STOCK : q === 'tech' ? TECH : null }), { status: 200 });
  }
  if (url === SITE + 'data/bannieres.json') return new Response(JSON.stringify(['plan-de-travail-01.jpg']), { status: 200 });
  if (url.startsWith(SITE + 'img/bannieres/bande/')) return new Response(null, { status: 200 });
  if (url.startsWith(SITE + 'img/')) return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 });
  if (url === `https://discord.com/api/v10/applications/${APP}/emojis` && m === 'GET') return new Response(JSON.stringify({ items: [] }), { status: 200 });
  if (url === `https://discord.com/api/v10/applications/${APP}/emojis` && m === 'POST') {
    const b = JSON.parse(init.body);
    return new Response(JSON.stringify({ name: b.name, id: String(9000 + sent.length), animated: b.image.startsWith('data:image/gif') }), { status: 200 });
  }
  if (url.startsWith(`https://discord.com/api/v10/webhooks/${APP}/`)) {
    let body = init.body;
    if (body instanceof FormData) body = body.get('payload_json');
    sent.push({ m, url, body: body ? JSON.parse(body) : null });
    return new Response(JSON.stringify({ id: 'm' + sent.length }), { status: 200 });
  }
  throw new Error('réseau inattendu : ' + m + ' ' + url);
};
const env = { DISCORD_PUBLIC_KEY: hex(await crypto.subtle.exportKey('raw', kp.publicKey)), DISCORD_BOT_TOKEN: 'x', RELAY_KEY: 'k' };
async function send(i) {
  const b = JSON.stringify(i), ts = String(Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(ts + b)));
  const w = [];
  const r = await relay.fetch(new Request('https://krgg-relais.test/interactions', { method: 'POST', body: b, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts } }), env, { waitUntil: p => w.push(p) });
  const j = await r.json();
  await Promise.all(w);
  return j;
}
const member = (roles = [OFFICER]) => ({ user: { id: '1001' }, roles });
const cmd = (name, options = [], channel = VOICE, roles) => ({ type: 2, id: '1', application_id: APP, guild_id: GUILD, token: 'tok', locale: 'fr', channel_id: channel,
  data: { name, options }, member: member(roles) });
const click = (cid, flags, channel = VOICE, roles) => ({ type: 3, id: '2', application_id: APP, guild_id: GUILD, token: 'tok2', locale: 'fr', channel_id: channel,
  data: { custom_id: cid, component_type: 2 }, member: member(roles), message: { id: '777', flags } });
const kids = b => b.components[0].components;
const buttons = b => flat(b.components).filter(c => c.type === 2);
let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };

/* 1. /stock dans un salon vocal : réponse privée, compacte, bouton Publier */
let j = await send(cmd('stock', [{ name: 'lieu', value: 'H:deadlands' }]));
assert.deepEqual(j, { type: 5, data: { flags: 64 } });
assert.equal(sent.length, 1); assert.equal(sent[0].m, 'PATCH'); assert.match(sent[0].url, /\/tok\/messages\/@original$/);
let b = sent[0].body;
assert.deepEqual(kids(b).map(c => c.type), [12, 10, 14, 10, 14, 10, 14, 10, 14, 1], 'bande › titre › objectifs › objets › image › boutons');
assert.match(kids(b)[0].items[0].media.url, /img\/bannieres\/bande\/plan-de-travail-01\.jpg$/, 'bande fine');
assert.match(kids(b)[1].content, /^## <:k_role_front:\d+> Deadlands\n-# 5 stockpiles · .* export le plus ancien <t:\d+:R>$/, 'hexagone sans « · Front », export le plus ancien gardé');
const all = flat(b.components).filter(c => c.type === 10).map(c => c.content).join('\n');
assert.doesNotMatch(all, /Abandoned Ward|expire|jamais rafraîchi|Dépôt/, 'plus de liste des stockpiles');
assert.match(all, /Objectifs : \*\*81 %\*\* · \*\*3\/4\*\* atteints/);
assert.deepEqual(buttons(b).map(x => x.label), ['Ouvrir dans KRGG HOME', 'Actualiser', 'Publier dans le salon']);
assert.equal(buttons(b)[2].custom_id, 'pub:stock:H:deadlands'); assert.equal(buttons(b)[2].style, 2);
assert.ok(nComp(b.components) <= 40);
step('/stock privé (salon vocal) : bande fine, sans liste, « export le plus ancien » gardé, ordre du message, bouton Publier');

/* 2. Publier : nouveau message public (type 5 sans 64), même contenu sans le bouton */
sent.length = 0;
j = await send(click('pub:stock:H:deadlands', 64));
assert.deepEqual(j, { type: 5 }, 'nouveau message visible par tout le salon');
assert.equal(sent.length, 1); assert.equal(sent[0].m, 'PATCH'); assert.match(sent[0].url, /\/tok2\/messages\/@original$/);
b = sent[0].body;
assert.ok(!(b.flags & 64));
assert.deepEqual(buttons(b).map(x => x.label), ['Ouvrir dans KRGG HOME', 'Actualiser']);
assert.equal(buttons(b)[1].custom_id, 'stock:H:deadlands');
step('Publier : message public tout neuf, même /stock, sans bouton Publier');

/* 3. Actualiser sur le message publié (public, hors salon des officiers) : mis à jour sur place, toujours sans Publier */
sent.length = 0;
j = await send(click('stock:H:deadlands', 0));
assert.deepEqual(j, { type: 6 });
assert.deepEqual(buttons(sent[0].body).map(x => x.label), ['Ouvrir dans KRGG HOME', 'Actualiser']);
sent.length = 0;
j = await send(click('stock:H:deadlands', 64));
assert.deepEqual(buttons(sent[0].body).map(x => x.label), ['Ouvrir dans KRGG HOME', 'Actualiser', 'Publier dans le salon'], 'réponse privée actualisée : bouton gardé');
step('Actualiser : visibilité du message cliqué (publié : pas de Publier ; privé : Publier gardé)');

/* 4. /stock dans le salon des officiers : public, pas de Publier */
sent.length = 0;
j = await send(cmd('stock', [], OFF_FR));
assert.deepEqual(j, { type: 5 });
assert.ok(!buttons(sent[0].body).some(x => /^pub:/.test(x.custom_id || '')));
step('/stock dans le salon des officiers : public, sans bouton Publier');

/* 5. /tech privé : icônes en taille moyenne, Publier ; publié : public, sans Publier */
sent.length = 0;
j = await send(cmd('tech', [{ name: 'arbre', value: 'all' }]));
b = sent[0].body;
const thumbs = flat(b.components).filter(c => c.type === 9).map(c => c.accessory);
assert.equal(thumbs.length, 2); assert.ok(thumbs.every(t => t.type === 11 && t.size === 3), 'vignettes : size 3 (Medium)');
assert.deepEqual(buttons(b).map(x => x.custom_id || 'lien'), ['lien', 'tech:all', 'pub:tech:all']);
sent.length = 0;
j = await send(click('pub:tech:all', 64));
assert.deepEqual(j, { type: 5 });
assert.deepEqual(buttons(sent[0].body).map(x => x.custom_id || 'lien'), ['lien', 'tech:all']);
step('/tech : icônes des arbres en taille moyenne (size 3), Publier sur la réponse privée, message publié sans le bouton');

/* 6. Publier sans le rang d'officier : refusé, rien d'envoyé */
sent.length = 0;
j = await send(click('pub:stock:H:deadlands', 64, VOICE, []));
assert.equal(j.type, 4); assert.equal(j.data.flags, 64); assert.match(j.data.content, /officiers/);
assert.equal(sent.length, 0);
step('Publier sans rang d’officier : refusé (message privé), rien de publié');

console.log(`\n${ok} étapes, 0 échec`);
