// Banc de test du message Discord des MSUP (apps-script/Code.gs, webhook du salon) : volet « Stock suffisant » (demande d'Ari du
// 19 décembre 2026), repli si Discord refuse le volet (400), passage rapide juste après une saisie du site (doPost) sans Slides
// (carte gardée : pièce jointe déjà envoyée), carte refaite ensuite par le déclencheur, nouvel essai quand un passage est en cours,
// message envoyé avant la mise à jour (pièce jointe lue une fois), rien quand le salon est arrêté.
// Lancer : node worker/test/msup-discord.mjs
import assert from 'node:assert/strict';
import { clock } from './gas.mjs';
import { makeGoogle, fetchSync, codeNew, USERS, MAP } from './common.mjs';
import { flat, nComp, checkCollapsible } from './volets.mjs';

const HOOK = 'https://discord.com/api/webhooks/1450000000000000777/jeton-du-webhook';
const API = 'https://discord.com/api/v10/webhooks/1450000000000000777/jeton-du-webhook';

/* ---------- webhook Discord simulé : messages, pièces jointes gardées ou remplacées ---------- */
const D = { msgs: new Map(), order: [], next: 5000, att: 7000, calls: [], noCol: false, noKeep: false };
const resolve = msg => {   // réponse de Discord : media attachment://nom remplacé par l'adresse de la pièce jointe (attachment_id)
  const c = JSON.parse(JSON.stringify(msg.body.components));
  flat(c).filter(x => x.type === 12).forEach(g => g.items.forEach(it => {
    const m = /^attachment:\/\/(.+)$/.exec(it.media.url || '');
    if (!m) return;
    const a = msg.attachments.find(x => x.filename === m[1]);
    if (a) it.media = { url: 'https://cdn.discordapp.com/attachments/1/' + a.id + '/' + a.filename, attachment_id: a.id };
  }));
  return { id: msg.id, attachments: msg.attachments.map(a => ({ ...a })), components: c };
};
function discord(url, o) {
  const m = String(o.method || 'get').toUpperCase(), multi = !!o.payload && typeof o.payload === 'object';
  const body = multi ? JSON.parse(o.payload.payload_json) : o.payload ? JSON.parse(o.payload) : null;
  const p = url.slice(API.length).replace(/\?.*$/, '');
  D.calls.push(m + ' ' + (p || '/') + (multi ? ' +image' : ''));
  if (body && D.noCol && JSON.stringify(body).includes('"type":24')) return { code: 400, body: { code: 50035, message: 'Invalid Form Body' } };
  if (m === 'POST' && !p) {
    const msg = { id: String(D.next++), body, attachments: multi ? [{ id: String(D.att++), filename: o.payload['files[0]'].getName() }] : [] };
    D.msgs.set(msg.id, msg); D.order.push(msg.id);
    return { code: 200, body: resolve(msg) };
  }
  const id = (/^\/messages\/(\d+)$/.exec(p) || [])[1];
  if (!id || !D.msgs.has(id)) return { code: 404, body: { message: 'Unknown Message' } };
  const msg = D.msgs.get(id);
  if (m === 'GET') return { code: 200, body: resolve(msg) };
  if (m === 'DELETE') { D.msgs.delete(id); D.order = D.order.filter(x => x !== id); return { code: 204, body: '' }; }
  if (m === 'PATCH') {
    if (multi) msg.attachments = [{ id: String(D.att++), filename: o.payload['files[0]'].getName() }];
    else msg.attachments = D.noKeep ? [] : msg.attachments.filter(a => (body.attachments || []).some(b => String(b.id) === a.id));
    msg.body = body;
    return { code: 200, body: resolve(msg) };
  }
  throw new Error('appel Discord inattendu : ' + m + ' ' + p);
}
const net = (url, o, S) => {
  if (url.startsWith(API)) return discord(url, o);
  if (url.startsWith('https://lh3.googleusercontent.com/vignette/')) return { code: 200, body: 'jpeg' };
  return fetchSync(url, o, S);
};

/* ---------- script Google prêt, structures de départ ---------- */
const G = makeGoogle(codeNew(), 'msup', true, { fetch: net, slides: true });
const at = G.S;   // propriétés, déclencheurs, Slides simulés
const H = 36e5;
const ari = USERS.ari[0], vosk = USERS.vosk[0];
const reg = n => MAP.regions.find(r => r.name === n);
let seed = 1;   // hasard différent à chaque appel (identifiants des structures), une seconde entre deux appels
const call = (req, sid = vosk) => { clock.add(1000); const r = G.call({ session: sid, ...req }, ++seed); assert.equal(r.ok, true, JSON.stringify(r)); return r.data; };
const DL = reg('Deadlands'), CP = reg("Callahan's Passage");
function make(name, region, dx, dy, type = 'tunnel') {
  return call({ action: 'create', type, name, note: '', region: region.name, x: region.cx + dx, y: region.cy + dy }).id;
}
const T1 = make('Tunnel nord', DL, -500, -400), T2 = make('Bunker est', DL, 500, -300, 'bunker'), T3 = make('Tunnel sud', DL, 0, 500), T4 = make('Bunker or', DL, 450, -350, 'bunker');
const C1 = make('Tunnel neuf', CP, 0, 0), C2 = make('Tunnel du col', CP, 100, 100);
call({ action: 'update', id: T1, msup: 1000, conso: 10 });   // 100 h : stock suffisant
call({ action: 'update', id: T2, msup: 300, conso: 10 });    // 30 h : moins de 48 h
call({ action: 'update', id: T3, msup: 100, conso: 10 });    // 10 h : rouge
call({ action: 'update', id: T4, msup: 5000, conso: 10 });   // 500 h : plus de 10 jours
call({ action: 'update', id: C2, msup: 800, conso: 4 });     // 200 h : stock suffisant ; C1 jamais saisi
assert.equal(D.calls.length, 0, 'salon pas installé : aucun appel à Discord pendant les saisies');

let ok = 0;
const step = s => { ok++; console.log('OK ' + ok + ' - ' + s); };
const reset = () => { D.calls = []; at.slides.batch = 0; at.slides.thumbs = 0; };
const body = id => D.msgs.get(id).body;
const kids = id => body(id).components[0].components;
const texts = id => flat(kids(id)).filter(c => c.type === 10).map(c => c.content).join('\n');
const top = id => kids(id).filter(c => c.type === 10).map(c => c.content).join('\n');
const vols = id => kids(id).filter(c => c.type === 24).flatMap(c => c.items);
const hexMsg = name => D.order.find(id => top(id).startsWith('## ' + name));
const state = () => JSON.parse(at.props.get('DISCORD_STATE'));
const count = re => D.calls.filter(c => re.test(c)).length;
const head = l => [`PATCH /messages/${D.order[0]}`, ...l];   // l'en-tête change à chaque saisie (« Dernière saisie »)
function checkMsg(id) {
  const b = body(id);
  assert.ok(nComp(b.components) <= 40, 'au plus 40 composants');
  assert.ok(flat(b.components).filter(c => c.type === 10).reduce((n, c) => n + c.content.length, 0) <= 4000, 'au plus 4 000 caractères');
  assert.ok(!b.components[0].accent_color, 'pas de barre de couleur');
  b.components[0].components.filter(c => c.type === 24).forEach(checkCollapsible);
}

/* 1. installation : en-tête, un message par hexagone, carte en pièce jointe, « Stock suffisant » replié */
at.props.set('DISCORD_WEBHOOK', HOOK);
reset();
G.run('discordSetup');
assert.deepEqual(at.triggers, ['discordSync']);
assert.equal(D.order.length, 3, 'en-tête + 2 hexagones');
D.order.forEach(checkMsg);
const dl = hexMsg('Deadlands'), cp = hexMsg("Callahan's Passage");
assert.ok(dl && cp, 'messages des deux hexagones');
assert.deepEqual(vols(dl).map(v => [v.label, v.expanded]), [['Stock suffisant', false]]);
assert.match(vols(dl)[0].description, /^3 structures · \d sous-régions? · rien d’urgent$/);
assert.match(top(dl), /\*\*À ravitailler\*\*\n.*\*\*Tunnel sud\*\*/);
assert.doesNotMatch(top(dl), /Tunnel nord|Bunker est|Bunker or/, 'ce qui tient : dans le volet seulement');
const inner = vols(dl)[0].components[0].content;
assert.match(inner, /Tunnel nord/); assert.match(inner, /Bunker est/); assert.match(inner, /Bunker or/);
assert.doesNotMatch(inner, /^-# /m, 'texte du volet en taille normale');
assert.deepEqual(vols(cp).map(v => v.description), ['1 structure · rien d’urgent'], "Callahan's Passage : sous-régions inconnues (API muette)");
assert.match(top(cp), /\*\*Tunnel neuf\*\* · non renseigné/);
assert.ok(!/Ça tient|ça tient/.test(D.order.map(texts).join('\n')), 'plus de « Ça tient »');
assert.match(texts(D.order[0]), /\*\*2\*\* stock suffisant/);
assert.equal(D.msgs.get(dl).attachments.length, 1); assert.equal(kids(dl)[0].type, 12);
assert.equal(count(/\+image/), 2, 'une carte par hexagone');
assert.ok(at.slides.thumbs >= 2);
assert.deepEqual(Object.keys(state().att).sort(), [cp, dl].sort(), 'pièces jointes notées');
step(`installation : 3 messages, volet « Stock suffisant » fermé (3 structures à Deadlands), à ravitailler visible, ${D.calls.length} appels`);

/* 2. saisie sur le site qui change l'état d'une structure : messages à jour tout de suite, sans Slides ; carte refaite ensuite */
reset();
call({ action: 'update', id: T1, msup: 100, conso: 10 });   // 10 h : rouge (était « stock suffisant »)
assert.deepEqual(D.calls.sort(), [`PATCH /messages/${D.order[0]}`, `PATCH /messages/${dl}`].sort(), 'en-tête et Deadlands, sans image');
assert.equal(at.slides.batch + at.slides.thumbs, 0, 'aucun appel à Slides pendant la saisie');
assert.match(top(dl), /\*\*Tunnel nord\*\*/); assert.match(vols(dl)[0].description, /^2 structures/);
assert.equal(D.msgs.get(dl).attachments.length, 1, 'carte gardée');
assert.equal(kids(dl)[0].items[0].media.url, 'attachment://' + D.msgs.get(dl).attachments[0].filename);
checkMsg(dl);
reset();
G.run('discordSync');
assert.deepEqual(D.calls, [`PATCH /messages/${dl} +image`], 'déclencheur : carte redessinée (point passé au rouge)');
assert.equal(at.slides.batch, 1);
reset(); G.run('discordSync');
assert.equal(D.calls.length, 0, 'ensuite : rien à refaire');
step('saisie qui change un état : en-tête et hexagone modifiés aussitôt (2 appels, carte gardée, 0 Slides), carte redessinée au passage suivant');

/* 3. saisie qui ne change que le texte : carte gardée, rien à refaire ensuite */
clock.add(H);
reset(); G.run('discordSync');                               // une heure plus tard : minuteurs Discord, rien ne change
assert.equal(D.calls.length, 0);
reset();
call({ action: 'update', id: T4, msup: 4800, conso: 10 });   // 480 h : toujours « plus de 10 jours »
assert.deepEqual(D.calls.sort(), [`PATCH /messages/${D.order[0]}`, `PATCH /messages/${dl}`].sort(), 'en-tête (dernière saisie) et Deadlands');
reset(); G.run('discordSync');
assert.equal(D.calls.length + at.slides.batch + at.slides.thumbs, 0, 'carte à jour : rien à refaire');
step('saisie qui ne change que le texte : 2 appels (en-tête et hexagone), carte gardée, rien à refaire au passage suivant');

/* 4. passage en cours pendant une saisie : rien d'envoyé, il repasse à la fin */
at.docBusy = true;
reset();
call({ action: 'update', id: T2, msup: 100, conso: 10 });    // 10 h : rouge
assert.equal(D.calls.length, 0); assert.ok(at.props.get('DISCORD_AGAIN'), 'passage à refaire noté');
at.docBusy = false;
reset(); G.run('discordSync');
assert.ok(!at.props.has('DISCORD_AGAIN'), 'marque retirée');
assert.match(top(dl), /\*\*Bunker est\*\*/);
const passes = count(/^PATCH/);
at.props.set('DISCORD_AGAIN', String(clock.get() - 6e4));   // marque ancienne (passage déjà fait) : un seul passage
reset(); G.run('discordSync');
assert.equal(D.calls.length, 0); assert.ok(!at.props.has('DISCORD_AGAIN'));
step(`saisie pendant un passage : marquée, faite par le passage suivant (${passes} modifications), marque ancienne ignorée`);

/* 5. message envoyé avant la mise à jour (pièce jointe pas notée) : lue une fois, gardée, carte refaite par le déclencheur */
const s0 = state(); delete s0.att; at.props.set('DISCORD_STATE', JSON.stringify(s0));
reset();
call({ action: 'update', id: C2, msup: 700, conso: 4 });     // 175 h : toujours « stock suffisant »
assert.deepEqual(D.calls, head([`GET /messages/${cp}`, `PATCH /messages/${cp}`]));
assert.equal(D.msgs.get(cp).attachments.length, 1);
reset(); G.run('discordSync');
assert.deepEqual(D.calls, [`PATCH /messages/${cp} +image`], 'empreinte de la carte inconnue : redessinée une fois');
reset(); G.run('discordSync'); assert.equal(D.calls.length, 0);
step('message d’avant la mise à jour : pièce jointe lue une fois (GET), gardée pendant la saisie, carte refaite une fois ensuite');

/* 6. Discord refuse le volet (400) : ancienne mise en page pendant 24 h, puis nouvel essai */
D.noCol = true;
reset();
call({ action: 'update', id: T3, msup: 120, conso: 10 });
assert.equal(vols(dl).length, 0, 'plus de volet');
assert.match(top(dl), /\*\*Stock suffisant\*\*\n-# /, 'ancienne mise en page, en petit');
assert.ok(at.props.get('DISCORD_NOCOL'));
assert.ok(D.order.every(id => !JSON.stringify(body(id)).includes('"type":24')));
reset(); G.run('discordSync');
assert.equal(count(/^PATCH/), count(/\+image/), 'pas de nouvel essai du volet avant 24 h (seulement les cartes à refaire)');
D.noCol = false;
at.props.set('DISCORD_NOCOL', String(clock.get() - 25 * H));
reset(); G.run('discordSync');
assert.ok(vols(dl).length === 1 && vols(cp).length === 1, 'volets remis après 24 h');
D.order.forEach(checkMsg);
step('volet refusé (400) : ancienne mise en page tout de suite, gardée 24 h, volet remis ensuite');

/* 7. Discord ne garde pas la pièce jointe : image renvoyée aussitôt, puis plus d'essai */
D.noKeep = true;
reset();
call({ action: 'update', id: T3, msup: 130, conso: 10 });
assert.deepEqual(D.calls, head([`PATCH /messages/${dl}`, `PATCH /messages/${dl} +image`]), 'carte perdue : renvoyée tout de suite');
assert.equal(D.msgs.get(dl).attachments.length, 1); assert.ok(state().noKeep);
reset();
call({ action: 'update', id: T3, msup: 140, conso: 10 });
assert.deepEqual(D.calls, head([`PATCH /messages/${dl} +image`]), 'ensuite : image envoyée directement');
D.noKeep = false;
step('pièce jointe pas gardée par Discord : image renvoyée dans la foulée, plus d’essai pendant 7 jours');

/* 8. message supprimé à la main pendant une saisie : tout reposté dans l'ordre */
const s1 = state(); delete s1.noKeep; at.props.set('DISCORD_STATE', JSON.stringify(s1));
D.msgs.delete(cp); D.order = D.order.filter(x => x !== cp);
reset();
call({ action: 'update', id: C2, msup: 600, conso: 4 });
assert.deepEqual(D.order.map(id => top(id).split('\n')[0].replace(/ · .*/, '')), ['## MSUP', "## Callahan's Passage", '## Deadlands'], 'même ordre qu’avant');
assert.equal(Object.keys(state().att).length, 2);
step(`message supprimé à la main : salon reposté dans l’ordre pendant la saisie (${D.calls.length} appels)`);

/* 9. salon arrêté (discordStop) : plus rien pendant les saisies ; script sans webhook : rien non plus ; repère au GET */
assert.equal(G.get().msup, 2, 'GET de l’adresse du script : repère « msup » 2 (version publiée vérifiable)');
G.run('discordStop');
reset();
call({ action: 'update', id: T1, msup: 900, conso: 10 });
assert.equal(D.calls.length, 0);
at.props.delete('DISCORD_WEBHOOK');
reset();
call({ action: 'update', id: T1, msup: 950, conso: 10 });
assert.equal(D.calls.length, 0);
assert.ok(!at.logs.some(l => /^E /.test(l) && /Discord/.test(l)), 'aucune erreur Discord dans le journal');
step('salon arrêté ou pas installé : aucun appel pendant les saisies ; GET du script : « msup » 2');

console.log(`\n${ok} étapes, 0 échec`);
