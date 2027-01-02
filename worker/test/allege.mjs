// Banc de l'allègement du script Google (22 décembre 2026) : ancien script (5935d8a, ancienne logistique encore présente, bascule Cloudflare
// faite, comme en production) et nouveau (apps-script/Code.gs) rejoués côte à côte : même horloge, même hasard, mêmes comptes, même Discord
// simulé, même Worker (le vrai code, dans un fil à part). Vérifié à chaque appel :
//   - même réponse, mêmes appels au réseau (Discord, relais, Worker), même journal d'exécution ;
//   - même carte dessinée dans Slides : fond, points et textes (seule la place des noms change, voir carte-discord.mjs) ;
//   - jamais plus d'appels aux propriétés du script qu'avant, et aucun réglage lu deux fois dans le même appel (quota Google : 50 000 par jour) ;
// à la fin : mêmes onglets, mêmes propriétés, même cache. Puis la différence voulue : sur l'image Discord, les structures fusionnées
// (même position) sont un seul point, avec leur nombre.
// Mis de côté depuis le 30 décembre 2026 (site ouvert à toute la guilde, banc acces.mjs) : connexion sans grade, compte qui quitte le serveur
// (left), onglet Demandes, colonnes jeu et vue des évènements, réglage « jeux » de Config, et la lecture des rôles et des salons du serveur.
// Lancer : node worker/test/allege.mjs   (Node 22 ; aucun accès au réseau)
import { clock } from './gas.mjs';
import { hostWorker } from './sync.mjs';
import { USERS, OWNER, KEY, MAP, LOGI_URL, makeGoogle, fetchSync, diff, sansGm, codeLogi, codeNew } from './common.mjs';

const HOST = hostWorker();
const DC = 'https://discord.com/api', GUILD = '815567975603109909', RELAIS = 'https://relais.test', CLE = 'cle-relais';
const HOOK = DC + '/webhooks/1450000000000000777/jeton-du-webhook', HAPI = DC + '/v10/webhooks/1450000000000000777/jeton-du-webhook';
const CAPORAL = '880541370920620112', OFFICIER = '816614320217260072';
let BAD = 0, OKS = 0;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (cond) OKS++; else BAD++; return cond; };

/* ---------------- Discord, relais et Worker simulés, communs aux deux scripts (SC), messages du salon propres à chacun (w.D) ---------------- */
const SC = {
  muet: false, relaisKo: false, workerMuet: false, volet: true,
  // membres du serveur : identifiant -> rôles (absent : pas sur le serveur)
  membres: { [OWNER.slice(2)]: [], 1001: [CAPORAL], 1002: [CAPORAL], 1003: [CAPORAL], 1004: [CAPORAL], 1005: [CAPORAL], 2001: [CAPORAL], 2002: ['42'], 2004: [OFFICIER] },
  events: [
    { id: '900', name: 'Opération Deadlands', description: 'Avec <@1002>, <@&' + OFFICIER + '> dans <#77>', status: 1, entity_type: 2, channel_id: '77', creator_id: '1001', creator: { username: 'kae' }, user_count: 4 },
    { id: '901', name: 'Convoi de nuit', description: '', status: 1, entity_type: 3, entity_metadata: { location: 'Westgate' }, creator_id: '2004', creator: { global_name: 'Officier' }, user_count: 1 }
  ].map((e, i) => ({ ...e, scheduled_start_time: new Date(clock.get() + (i + 1) * 864e5).toISOString() }))
};
const EMOJIS = ['red', 'orange', 'green', 'dark', 'gold', 'empty', 'tunnel', 'bunker', 'townhall', 'relic', 'safehouse', 'encampment'].map((n, i) => ({ id: String(300 + i), name: 'msup_' + n, animated: i < 3 }));
function guild(p) {   // lectures du serveur par le bot (relais)
  if (p.endsWith('/roles')) return [{ id: CAPORAL, name: 'Caporal ◎', color: 0x33aa55, position: 5 }, { id: OFFICIER, name: 'Officer FOX ✬', colors: { primary_color: 0xffaa00 }, position: 20 }, { id: '42', name: 'Invité', color: 0, position: 1 }];
  if (p.endsWith('/emojis')) return EMOJIS;
  if (p.endsWith('/channels')) return [{ id: '77', name: 'vocal-op' }];
  if (p.includes('/scheduled-events')) return SC.events;
  return null;
}
function discord(w, url, o) {
  if (SC.muet) return { code: 503, body: 'panne' };
  const auth = String((o.headers || {}).Authorization || ''), id = (/^Bearer at-(\d+)/.exec(auth) || [])[1];
  if (url === DC + '/oauth2/token') {
    const p = new URLSearchParams(o.payload), c = p.get('code') || p.get('refresh_token') || p.get('grant_type'), n = c === 'client_credentials' ? OWNER.slice(2) : (/^(?:code|rt)-(\d+)$/.exec(c) || [])[1];
    return n ? { code: 200, body: { access_token: 'at-' + n, refresh_token: 'rt-' + n, expires_in: 604800 } } : { code: 400, body: { error: 'invalid_grant' } };
  }
  if (url === DC + '/v10/users/@me') return id ? { code: 200, body: { id, username: 'user' + id, global_name: 'Nom ' + id, avatar: 'a' + id } } : { code: 401, body: {} };
  if (url.startsWith(DC + '/v10/users/@me/guilds/')) return SC.membres[id] ? { code: 200, body: { nick: id === '1003' ? 'Mira' : '', roles: SC.membres[id], joined_at: '2025-01-02T03:04:05Z', user: { id, username: 'user' + id, global_name: 'Nom ' + id } } } : { code: 404, body: {} };
  if (url.startsWith(DC + '/v10/guilds/')) return { code: 403, body: { code: 40333, message: 'internal network error' } }; // Discord bloque le script Google
  if (url.startsWith(HAPI)) return webhook(w, url.slice(HAPI.length).replace(/\?.*$/, ''), o);
  return null;
}
function webhook(w, p, o) {
  const D = w.D, m = String(o.method || 'get').toUpperCase(), multi = !!o.payload && typeof o.payload === 'object';
  const body = multi ? JSON.parse(o.payload.payload_json) : o.payload ? JSON.parse(o.payload) : null;
  const out = x => ({ code: 200, body: { id: x.id, attachments: x.att, components: x.body.components } });
  if (body && !SC.volet && JSON.stringify(body).includes('"type":24')) return { code: 400, body: { code: 50035, message: 'Invalid Form Body' } };
  if (m === 'POST') { const x = { id: String(D.next++), body, att: multi ? [{ id: String(D.att++), filename: o.payload['files[0]'].getName() }] : [] }; D.msgs.set(x.id, x); return out(x); }
  const x = D.msgs.get((/^\/messages\/(\d+)$/.exec(p) || [])[1]);
  if (!x) return { code: 404, body: {} };
  if (m === 'DELETE') { D.msgs.delete(x.id); return { code: 204, body: '' }; }
  if (m === 'PATCH') { x.body = body; x.att = multi ? [{ id: String(D.att++), filename: o.payload['files[0]'].getName() }] : x.att.filter(a => (body.attachments || []).some(b => String(b.id) === a.id)); }
  return out(x);
}
function net(w, url, o, S) {
  if (url.startsWith(DC)) return discord(w, url, o);
  if (url.startsWith(RELAIS)) {
    if ((o.headers || {})['X-KRGG-Key'] !== CLE || SC.relaisKo) return { code: 401, body: { message: 'relay_key' } };
    const r = url === RELAIS + '/setup' ? { ok: true } : guild(decodeURIComponent(url.slice(url.indexOf('?p=') + 3)));
    return r ? { code: 200, body: r } : { code: 404, body: {} };
  }
  if (url.startsWith(LOGI_URL)) return SC.workerMuet ? null : { code: 200, body: HOST.rpc({ kind: 'raw', path: url.slice(LOGI_URL.length), method: 'POST', body: o.payload, seed: SEED, now: clock.get() }) };
  if (url.startsWith('https://lh3.googleusercontent.com/vignette/')) return { code: 200, body: 'jpeg' };
  return fetchSync(url, o, S);
}

/* ---------------- Les deux scripts ---------------- */
let SEED = 100;
const SLIDES = (/const DISCORD_SLIDES = '([^']+)'/.exec(codeNew()) || [])[1];
function world(code) {
  const w = { log: [], D: { msgs: new Map(), next: 5000, att: 7000 } };
  w.G = makeGoogle(code, 'X', true, { slides: true, fetch: (url, o, S) => {
    const r = net(w, url, o, S), p = o.payload;
    if (!/(%2F|\/)(roles|channels)$/.test(url)) w.log.push([String(o.method || 'get').toUpperCase(), url, o.headers || null, p && typeof p === 'object' ? [p.payload_json, p['files[0]'].getName()] : p || null, r ? r.code || 200 : 0]);
    return r;
  } });
  const S = w.G.S;
  S.slides.pres.set(SLIDES, { slides: [] });
  Object.entries({ DISCORD_CLIENT_SECRET: 'secret', DISCORD_BOT_TOKEN: 'jeton-du-bot', DISCORD_RELAY: RELAIS + '/', DISCORD_RELAY_KEY: CLE }).forEach(([k, v]) => S.props.set(k, v));
  [OWNER.slice(2), '1001', '1002', '1003', '1004'].forEach(id => S.props.set('dt_' + id, JSON.stringify({ a: 'at-' + id, r: 'rt-' + id, x: clock.get() + 6 * 864e5 })));
  return w;
}
const A = world(codeLogi()), B = world(codeNew());
A.G.S.props.set('LOGI_ON', String(clock.get() - 6 * 864e5)); // bascule faite le 16 décembre

// carte demandée à Slides, sans l'ordre ni la place des noms : fond, points (place, taille, couleur), icônes et textes
function carte(reqs) {
  const color = {}, mm = v => Math.round(v * 100) / 100;
  reqs.forEach(r => { const u = r.updateShapeProperties, f = u && u.shapeProperties.shapeBackgroundFill; if (f) color[u.objectId] = f; });
  return reqs.flatMap(r => {
    const s = r.createShape || r.createImage;
    if (r.insertText) return ['texte ' + r.insertText.text];
    if (r.createSlide || r.deleteObject || r.updatePageProperties) return [JSON.stringify(r)];
    if (!s || /RECTANGLE|TEXT_BOX/.test(s.shapeType)) return [];
    const { size, transform } = s.elementProperties;
    return [JSON.stringify([s.shapeType || s.url, mm(transform.translateX), mm(transform.translateY), mm(size.width.magnitude), mm(size.height.magnitude), color[s.objectId] || ''])];
  }).sort();
}

const LIVE = /^(get|set|del) (s_|dt_|DISCORD_STATE$|DISCORD_AGAIN$)/;   // toujours lus directement : un autre appel peut les changer
const count = {};                                                    // par action : [appels, propriétés avant, propriétés après]
let N = 0, HUSH = false;
// f(G) joué par les deux scripts, tout est comparé ; renvoie le résultat du nouveau
function pair(name, f) {
  N++; SEED++;
  const [a, b] = [A, B].map(w => {
    const S = w.G.S;
    S.uuid = SEED * 1000; S.pcalls = []; S.logs = []; S.slides.reqs = []; w.log = [];
    let r;
    try { r = f(w.G); } catch (e) { r = { throws: String((e && e.message) || e) }; }
    return { r, log: w.log, p: S.pcalls, logs: S.logs, reqs: S.slides.reqs };
  });
  const bad = [];
  // session : même identifiant des deux côtés (le nouveau script tire un numéro de plus au hasard pour son cache)
  if (name === 'login' && a.r.ok && b.r.ok && a.r.data.session !== b.r.data.session) {
    const S = B.G.S, x = 's_' + b.r.data.session, y = 's_' + a.r.data.session;
    [S.props, S.cache].forEach(m => { if (m.has(x)) { m.set(y, m.get(x)); m.delete(x); } });
    b.r.data.session = a.r.data.session; b.p = b.p.map(k => k.replace(x, y));
  }
  diff(a.r, sansGm(b.r)).forEach(x => bad.push('réponse ' + x));
  diff(a.log, b.log).forEach(x => bad.push('réseau ' + x));
  diff(a.logs, b.logs).forEach(x => bad.push('journal ' + x));
  if (!HUSH) diff(carte(a.reqs), carte(b.reqs)).forEach(x => bad.push('Slides ' + x));
  // en plus : l'onglet Demandes et les rôles du serveur, relus quand le cache est vide
  const plus = b.p.filter(x => !/^get (SHEET_ID|DISCORD_BOT_TOKEN|DISCORD_RELAY|DISCORD_RELAY_KEY)$/.test(x)).length;
  if (b.p.length > a.p.length && plus > a.p.length) bad.push(`propriétés : ${b.p.length} appels au lieu de ${a.p.length} (${b.p.join(', ')})`);
  const twice = b.p.filter((x, i) => x.startsWith('get ') && !LIVE.test(x) && b.p.indexOf(x) !== i);
  if (twice.length) bad.push('réglage lu deux fois : ' + twice.join(', '));
  if (bad.length) { BAD++; console.log(`✗ ${name}\n   ` + bad.slice(0, 8).join('\n   ')); }
  const c = count[name.split(' ')[0]] = count[name.split(' ')[0]] || [0, 0, 0];
  c[0]++; c[1] += a.p.length; c[2] += b.p.length;
  return { ...b, before: a };
}
// appel du site ; user : compte de test (SID : sa session en cours) ou session ; want : true (ok) ou code d'erreur attendu
const SID = Object.fromEntries(Object.entries(USERS).map(([u, v]) => [u, v[0]]));
function call(user, action, body = {}, want = true, dt = 60000) {
  tick(dt);
  const session = SID[user] || user;
  const x = pair(action, G => G.call({ action, session, ...body }, SEED)), got = x.r.ok ? true : x.r.error;
  if (want !== null && got !== want) { BAD++; console.log(`✗ ${action} (${user}) : attendu ${want}, obtenu ${got}`); }
  return x.r.data;
}
const run = (fn, arg, dt = 60000) => { tick(dt); return pair(fn, G => G.run(fn, SEED, arg)); };
// depuis le 2 janvier 2027, la transmission de l'ancien site (logiForward_) est retirée : le nouveau script refuse les actions de la
// logistique sans rien envoyer au Worker (l'ancien transmettait). Joué sur le nouveau script seulement, l'ancien reste tel quel dans git.
function soloNew(user, action, body, want) {
  tick(60000); N++; SEED++;
  const S = B.G.S; S.uuid = SEED * 1000; S.pcalls = []; S.logs = []; S.slides.reqs = []; B.log = [];
  let r;
  try { r = B.G.call({ action, session: SID[user] || user, ...body }, SEED); } catch (e) { r = { throws: String((e && e.message) || e) }; }
  const got = r.ok ? true : r.error, sent = B.log.filter(e => e[1] === LOGI_URL + '/').length;
  if (got !== want || sent) { BAD++; console.log(`✗ ${action} (${user}) : attendu ${want} sans transmission, obtenu ${got}, ${sent} transmission(s)`); }
  return r.data;
}
let frais = clock.get();
function tick(dt) { clock.add(dt); if (clock.get() - frais > 36e5) { HOST.rpc({ kind: 'freshen', now: clock.get() }); frais = clock.get(); } }
const purge = () => [A, B].forEach(w => w.G.S.cache.clear());

/* ---------------- 1. Connexion, sessions, profils Discord ---------------- */
call('ari', 'boot'); call('vosk', 'boot'); call('rec', 'boot'); call('ban', 'boot', {}, 'blocked'); call('old', 'boot', {}, 'auth'); call('old', 'boot', {}, 'auth');
for (const u of ['f'.repeat(64), 'abc', '']) call(u, 'list', {}, 'auth');
call('rec', 'list', {}, 'forbidden'); call('mira', 'me');
const V = call('mira', 'list').v;
call('mira', 'list', { v: V });
const login = (code, want) => { tick(60000); const x = pair('login', G => G.call({ action: 'login', code }, SEED)); if ((x.r.ok ? true : x.r.error) !== want) { BAD++; console.log(`✗ login ${code} : attendu ${want}, obtenu ${x.r.error || true}`); } return x.r.data; };
const S1 = login('code-1002', true).session, NEUF = login('code-2001', true).session, OFF = login('code-2004', true).session;
{
  // sans grade : refusé avant ; maintenant il entre, sans aucun jeu, et n'est pas dans la page Admin de Foxhole
  tick(60000); SEED++;
  const [a, b] = [A, B].map(w => { w.G.S.uuid = SEED * 1000; return w.G.call({ action: 'login', code: 'code-2002' }, SEED); });
  ok(a.error === 'no_role' && b.ok && b.data.user.role === 'pending' && b.data.user.games.foxhole === 'no', 'sans grade : refusé avant, entre maintenant sans la partie Foxhole');
  ok(!B.G.call({ action: 'users', session: SID.ari }, SEED).data.some(x => x.pseudo === 'Nom 2002'), 'sans grade : pas dans les comptes de la page Admin de Foxhole');
  const us = B.G.main.getSheetByName('Utilisateurs'); us.rows = us.rows.filter(r => r[0] !== 'd:2002');
  B.G.S.props.delete('s_' + b.data.session); B.G.S.props.delete('dt_2002'); [A, B].forEach(w => w.G.S.cache.clear());
}
login('code-2003', 'not_member'); login('mauvais-code', 'auth'); login('x', 'invalid_text');
SC.muet = true; login('code-1002', 'discord_down'); SC.muet = false;
for (let i = 0; i < 7; i++) SID.mira = login('code-1003', true).session;   // plus de 6 sessions : les plus anciennes fermées
call(USERS.mira[0], 'me', {}, 'auth');
call(S1, 'me'); call(NEUF, 'me'); call(NEUF, 'list', {}, 'forbidden'); 
// officier : les comptes bloqués ne sont plus que pour les admins du site
tick(60000); pair('users', G => { const r = G.call({ action: 'users', session: OFF }, SEED); return { ...r, data: r.data.filter(t => t.role !== 'blocked') }; }); call(S1, 'logout'); call(S1, 'me', {}, 'auth');
purge(); call('vosk', 'list', {}, true, 7 * 36e5);   // cache vide et profil de plus de 2 h : session et jeton lus dans les propriétés, fiche Discord relue
SC.muet = true; call('ari', 'me', {}, true, 3 * 36e5); SC.muet = false;
call('ari', 'me', {}, true, 36e5);
SC.membres[1004] = undefined; call('rec', 'me', {}, 'not_member', 3 * 36e5); call('rec', 'me', {}, 'auth');
[A, B].forEach(w => { const t = JSON.parse(w.G.S.props.get('dt_1001')); t.x = clock.get(); w.G.S.props.set('dt_1001', JSON.stringify(t)); });
call('kae', 'me', {}, true, 3 * 36e5);               // jeton arrivé à son terme : renouvelé
[A, B].forEach(w => w.G.S.props.set('dt_1001', JSON.stringify({ a: 'at-1001', r: 'perime', x: 0 })));
call('kae', 'me', {}, 'auth', 3 * 36e5);             // jeton refusé : sessions du compte fermées
ok(!BAD, `connexion, sessions et profils : ${N} appels identiques`);

/* ---------------- 2. Carte, structures, points, historique ---------------- */
let n0 = N, b0 = BAD;
const reg = n => MAP.regions.find(r => r.name === n), DL = reg('Deadlands'), CP = reg("Callahan's Passage"), WG = reg('Westgate');
const make = (user, name, r, dx, dy, type = 'tunnel', want = true) => { const d = call(user, 'create', { type, name, note: '', region: r.name, x: r.cx + dx, y: r.cy + dy }, want); return d && d.id; };
const T1 = make('vosk', 'Tunnel nord', DL, -500, -400), T2 = make('ari', 'Bunker est', DL, 500, -300, 'bunker'), T3 = make('mira', 'Tunnel sud', DL, 0, 500), T4 = make('vosk', 'Tunnel du col', CP, 60, 60);
make('vosk', 'Ville', DL, 0, 0, 'townhall', 'invalid_type');
call('vosk', 'update', { id: T1, msup: 1000, conso: 10 }); call('mira', 'update', { id: T2, msup: '300', conso: '10,5' }); call('mira', 'update', { id: T3, conso: 9 }); call('mira', 'update', { id: T3 }, 'no_change');
call('mira', 'edit', { id: T1, name: 'x', note: '' }, 'forbidden'); call('vosk', 'edit', { id: T1, name: '=Tunnel nord', note: 'note', range: 80 });
call('vosk', 'move', { id: T4, x: CP.cx + 80, y: CP.cy + 80, region: CP.name }); call('vosk', 'move', { id: 'Snope', x: 1, y: 1, region: '' }, 'not_found');
call('mira', 'link', { type: 'relic', apiKey: 'Deadlands|relic|1', name: 'Relique', region: DL.name, x: DL.cx + 200, y: DL.cy + 100, msup: 500, conso: 4 });
call('mira', 'link', { type: 'tunnel', apiKey: 'abc', name: 'x', msup: 1, conso: 1 }, 'invalid_type');
const P1 = call('ari', 'pointCreate', { kind: 'reserve', name: 'Réserve', x: 10, y: 20, color: '#AABBCC' }).id;
call('ari', 'pointEdit', { id: P1, name: 'Réserve 2', note: 'n' }); call('vosk', 'pointEdit', { id: P1, name: 'z' }, 'forbidden'); call('ari', 'pointDelete', { id: P1 });
const X1 = make('vosk', 'À supprimer', DL, 300, 300); call('mira', 'delete', { id: X1 }, 'forbidden'); call('vosk', 'delete', { id: X1 });
call('vosk', 'history'); call('vosk', 'list'); call('ari', 'boot'); run('viderCache'); call('vosk', 'list');
ok(BAD === b0, `structures, points et historique : ${N - n0} appels identiques`);

/* ---------------- 3. Tech, évènements, mot du jour, objets du bot ---------------- */
n0 = N; b0 = BAD;
call('vosk', 'techSave', { tree: 'armes', tier: 3, pct: 41.5, done: 40, total: 100 }); call('mira', 'techSave', { tree: 'armes', tier: 3, pct: 55, done: 55, total: 100 }, true, 3 * 36e5);
const K1 = call('ari', 'techSave', { tree: 'vehicules', tier: 2, pct: 10, done: 1, total: 10 }).id;
call('vosk', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockATRPG', 'UnlockHMG'] }); call('vosk', 'techTier', { tree: 'armes', tier: 3, techs: ['UnlockX'] }, 'tier_taken');
call('ari', 'techTier', { tree: 'armes', tier: 4, techs: ['UnlockHMG'], proto: 'UnlockHMG' }); call('mira', 'techList'); call('mira', 'techDelete', { id: K1 }, 'forbidden'); call('ari', 'techDelete', { id: K1 });
call('vosk', 'eventList'); call('mira', 'eventList');   // la première lecture relit Discord (pas de déclencheur), la suivante non
const E1 = call('vosk', 'eventSave', { title: 'Farm', desc: '', kind: 'logi', start: clock.get() + 864e5, end: clock.get() + 864e5 + 36e5, place: 'Westgate' }).id;
call('mira', 'eventDelete', { id: E1 }, 'forbidden'); call('mira', 'eventSave', { title: 'Passé', start: clock.get() - 864e5 }, 'event_date');
call('vosk', 'eventSync', {}, 'forbidden'); call('ari', 'eventSync'); SC.events.pop(); call('ari', 'eventSync'); call('mira', 'eventList');
SC.relaisKo = true; call('ari', 'eventSync'); call('vosk', 'eventList'); SC.relaisKo = false; call('vosk', 'eventList', {}, true, 20 * 6e4); call('vosk', 'eventDelete', { id: E1 });
const J = call('vosk', 'motJour').day;
call('vosk', 'motVoir', { mode: 'foxhole', day: J }); call('vosk', 'motFin', { mode: 'foxhole', day: J, lg: 'fr', g: ['tunnel', 'bunker'], ok: true }); call('mira', 'motFin', { mode: 'foxhole', day: J, lg: 'en', g: Array(6).fill('abcde'), ok: false });
call('mira', 'motVoir', { mode: 'foxhole', day: J }); call('mira', 'motVoir', { mode: 'x', day: J }, 'invalid_text');
tick(864e5); pair('motVeille', G => G.call({ action: 'motVeille', key: KEY }, SEED)); pair('motVeille', G => G.call({ action: 'motVeille', key: 'faux' }, SEED));
call('ari', 'me'); call('vosk', 'me'); call('mira', 'me');
call('mira', 'botFocus'); call('mira', 'botFocusSave', { reset: true }, 'forbidden'); call('ari', 'botFocusSave', { list: [{ c: 'Cloth', n: ['Bmat', 'Bmat', 'Bmat'], big: false }] });
ok(BAD === b0, `tech, évènements, mot du jour et objets du bot : ${N - n0} appels identiques`);

/* ---------------- 4. Logistique : appel d'un ancien site transmis au Worker, commandes /stock et /tech, vérification des sessions ---------------- */
n0 = N; b0 = BAD;
const pile = (hex, name, x, y, items, type = 'StorageFacility') => ({ hex, town: 'T', type, name, x, y, at: clock.get() - 6e4, items });
// stockpiles enregistrés une fois par le site, directement dans le Worker ; ensuite, par les deux scripts, des lectures et des saisies sans effet double
const direct = req => JSON.parse(HOST.rpc({ kind: 'raw', path: '/', method: 'POST', body: JSON.stringify(req), seed: ++SEED, now: clock.get() }));
tick(60000);
const D1 = direct({ action: 'stockSave', session: SID.vosk, piles: [pile('Deadlands', 'KRGG-DL-01', 0.3, 0.32, { 'Cloth:c': 120, 'SoldierSupplies:c': 45 }), pile('Westgate', 'KRGG-WG-01', 0.7, 0.4, { 'Cloth:c': 300 }, 'Seaport')] });
ok(D1.ok && D1.data.length === 2, 'Worker : 2 stockpiles enregistrés');
const D2 = direct({ action: 'stockHex', session: SID.vosk, hex: 'Deadlands', role: 'front' });
const D3 = direct({ action: 'stockGoal', session: SID.ari, key: 'Cloth:c', n: 900 });
ok(D2.ok && D3.ok, 'Worker : type d\'hexagone et objectif posés directement (le site n\'appelle plus le script pour la logistique)');
// sessions refusées : pareil dans les deux scripts (vérifiées avant la logistique) ; sessions valables : le nouveau script refuse sans transmettre
for (const [u, a, p, want] of [['ban', 'stockList', {}, 'blocked'], [NEUF, 'orderList', {}, 'forbidden'], ['e'.repeat(64), 'todoList', {}, 'auth'], ['abc', 'stockList', {}, 'auth']]) call(u, a, p, want);
for (const [u, a, p, want] of [['vosk', 'stockList', {}, 'forbidden'], ['ari', 'todoList', { all: true }, 'unknown_action'], ['vosk', 'todoStats', {}, 'forbidden'], ['vosk', 'orderList', {}, 'forbidden'],
  ['vosk', 'stockHistory', { limit: 20 }, 'forbidden'], ['vosk', 'stockDelete', { id: 'x' }, 'forbidden'], ['vosk', 'stockFoo', {}, 'forbidden'], ['ari', 'todoFoo', {}, 'unknown_action']]) soloNew(u, a, p, want);
SC.workerMuet = true; pair('bot', G => G.call({ action: 'bot', key: CLE, q: 'stock', place: 'G' }, SEED)); SC.workerMuet = false;
const D0 = [];
for (const q of [{ q: 'places' }, { q: 'stock' }, { q: 'stock', place: 'H:Deadlands' }, { q: 'stock', place: 'V:Deadlands|Deadlands Nord' }, { q: 'stock', place: 'T:front' }, { q: 'stock', place: 'H:Inconnu' }, { q: 'tech' }, { q: 'ping' }, { q: 'x' }])
  D0.push(pair('bot', G => G.call({ action: 'bot', key: CLE, ...q }, SEED)).r);
ok(D0.slice(0, 5).every(r => r.ok) && JSON.stringify(D0[1]).includes('Cloth') && D0[8].error === 'unknown_action', 'bot : /stock (tout, hexagone, ville, type) et /tech répondent avec les stockpiles du Worker');
pair('bot', G => G.call({ action: 'bot', key: 'faux', q: 'stock' }, SEED));
for (const [k, s] of [[KEY, SID.vosk], [KEY, SID.ban], [KEY, 'abc'], ['faux', SID.vosk]]) pair('logiWho', G => G.call({ action: 'logiWho', key: k, session: s }, SEED));
ok(BAD === b0, `logistique (refusée sans transmission depuis le 2 janvier 2027), bot et sessions du Worker : ${N - n0} appels vérifiés`);

/* ---------------- 5. Salon Discord des MSUP et déclencheurs ---------------- */
n0 = N; b0 = BAD;
call('vosk', 'update', { id: T1, msup: 900, conso: 10 });    // salon pas installé
[A, B].forEach(w => w.G.S.props.set('DISCORD_WEBHOOK', HOOK));
run('discordSetup');
ok(B.D.msgs.size === 3 && B.G.S.slides.batch === 2, 'salon installé : en-tête et 2 hexagones, 2 cartes dessinées');
run('discordSync'); run('discordSync', undefined, 5 * 6e4);
call('vosk', 'update', { id: T1, msup: 100, conso: 10 }); run('discordSync'); run('discordSync');   // passage au rouge : message tout de suite, carte ensuite
[A, B].forEach(w => { w.G.S.docBusy = true; }); call('mira', 'update', { id: T2, msup: 50, conso: 10 }); [A, B].forEach(w => { w.G.S.docBusy = false; }); run('discordSync');
SC.volet = false; call('mira', 'update', { id: T2, msup: 60, conso: 10 }); run('discordSync'); SC.volet = true; run('discordSync', undefined, 25 * 36e5);
[A, B].forEach(w => { const k = [...w.D.msgs.keys()][1]; w.D.msgs.delete(k); }); call('mira', 'update', { id: T2, msup: 70, conso: 10 }, null); run('discordSync');   // message supprimé à la main
make('ari', 'Avant-poste', WG, 0, 0, 'encampment'); run('discordSync');
run('evenementsSync'); run('evenementsSync', undefined, 6e5); SC.muet = true; run('evenementsSync', undefined, 6e5); SC.muet = false; run('evenementsSync', undefined, 6e5);
run('botSetup'); run('logiCle'); run('discordStop'); call('vosk', 'update', { id: T1, msup: 120, conso: 10 }, null); run('discordSetup');
ok(BAD === b0, `salon Discord et déclencheurs : ${N - n0} appels identiques`);

/* ---------------- 6. Admin : comptes, faction, fin et début de guerre ---------------- */
n0 = N; b0 = BAD;
call('ari', 'me', {}, true, 1000);
{
  // compte qui a quitté le serveur (Recrue_42) : plus dans la page Admin
  const rows = A.G.main.getSheetByName('Utilisateurs').rows, i = rows.findIndex(r => r[0] === 'd:1004'), r = rows[i];
  ok(r[2] === 'pending' && B.G.main.getSheetByName('Utilisateurs').rows[i][2] === 'left', 'parti du serveur : « left » dans le Sheet');
  r[2] = 'left'; r[8] = '[]'; A.G.S.cache.delete('U');
}
const sansParti = x => ({ ...x, r: x.r.ok ? { ...x.r, data: x.r.data.filter(t => t.pseudo !== 'Recrue_42' && t.pseudo !== 'Nom 1004') } : x.r });
tick(60000);
const U = pair('users', G => sansParti({ r: G.call({ action: 'users', session: SID.ari }, SEED) }).r).r.data, idOf = p => (U.find(x => x.pseudo === p) || {}).id;
call('ari', 'setRole', { id: idOf('Nom 2001'), role: 'member' }); call('ari', 'setRole', { id: idOf('Nom 2001'), role: 'blocked' }); call('ari', 'setRole', { id: 'rien', role: 'member' }, 'not_found');
call('ari', 'setRole', { id: idOf('Nom 2004'), role: 'member' }, 'auto_admin'); call('ari', 'setRole', { id: (U.find(x => x.owner) || {}).id, role: 'member' }, 'self'); call('vosk', 'users', {}, 'forbidden');
call('ari', 'setFaction', { faction: 'C' }); call('ari', 'setFaction', { faction: 'X' }, 'invalid_text'); call('ari', 'warStart', { n: 144 }, 'war_active');
call('ari', 'warEnd'); call('ari', 'warEnd', {}, 'war_inactive'); call('vosk', 'list'); call('ari', 'warStart', { n: 144, faction: 'W' }); call('vosk', 'techList'); call('vosk', 'list'); call('ari', 'nimporte', {}, 'unknown_action');
run('discordSync');
ok(BAD === b0, `admin et guerre : ${N - n0} appels identiques`);

/* ---------------- 7. Ce qui reste écrit : onglets, propriétés, cache ---------------- */
{
  const plain = v => (v instanceof Date ? v.getTime() : v);
  const vieux = (n, r) => (n === 'Evenements' ? r.slice(0, 19) : r);
  const tabs = w => Object.fromEntries(w.G.main.sheets.filter(s => s.name !== 'Demandes').map(s => [s.name, s.rows.filter(r => !(s.name === 'Config' && r[0] === 'jeux')).map(r => vieux(s.name, r).map(plain))]));
  const d1 = diff(tabs(A), tabs(B));
  ok(!d1.length, `${B.G.main.sheets.length} onglets du Sheet identiques (${B.G.main.sheets.reduce((n, s) => n + s.rows.length, 0)} lignes)` + (d1.length ? '\n   ' + d1.join('\n   ') : ''));
  const OLD = ['LOGI_ON', 'STOCK_SHEET_ID'], js = v => { try { return JSON.parse(v); } catch (e) { return v; } };
  // empreintes des cartes et des messages : celles d'une carte dessinée autrement
  const mark = o => (Array.isArray(o) ? o.map((x, i) => (i === 2 && o.length === 3 ? '#' : mark(x))) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'sig' ? '#' : k === 'h' ? String(v).replace(/^[^:]+/, '#') : mark(v)])) : o);
  const props = w => Object.fromEntries([...w.G.S.props].filter(([k]) => !OLD.includes(k)).map(([k, v]) => [k, k === 'DISCORD_STATE' ? mark(js(v)) : js(v)]));
  const d2 = diff(props(A), props(B));
  ok(!d2.length, `${Object.keys(props(B)).length} propriétés identiques (l'ancien script garde en plus ${OLD.join(' et ')})` + (d2.length ? '\n   ' + d2.join('\n   ') : ''));
  const head = v => { const m = /^\d+\|[^|]+\|([^]*)$/.exec(v); return m ? js(m[1]) : js(v); };   // sans le jeton des morceaux
  const sansNeuf = (k, v) => k === 'C' ? v.filter(r => r[0] !== 'jeux') : k === 'EV' ? v.map(({ jeu, vue, ...x }) => x) : v;
  const cache = w => Object.fromEntries([...w.G.S.cache].filter(([k, e]) => e.exp >= clock.get() && k !== 'ES' && !/^(dc_|DM)/.test(k)).map(([k, e]) => [k, sansNeuf(k, head(e.v))]));
  const d3 = diff(cache(A), cache(B));
  ok(!d3.length, `${Object.keys(cache(B)).length} clés du cache identiques, plus ES (dernière lecture des évènements)` + (d3.length ? '\n   ' + d3.join('\n   ') : ''));
}
ok(A.G.has('exportLogistique') && !['stockSetup', 'exportLogistique', 'logiRetour'].some(n => B.G.has(n)), 'ancienne logistique, export et retour : absents du nouveau script');
{
  const g = pair('GET', G => { const x = G.get(); delete x.logi; delete x.msup; delete x.adm; delete x.gui; return x; });
  ok(B.G.get().logi.v === 4 && !('on' in B.G.get().logi) && B.G.get().msup === 2 && B.G.get().adm === 1 && g.r.mot === 2 && g.r.sec === 1, 'GET de l’adresse du script : repères « logi » 4, « msup » 2 et « adm » 1 (version publiée vérifiable), le reste inchangé');
}

/* ---------------- 8. Propriétés du script : appels par action, et une journée ---------------- */
console.log('\nAppels aux propriétés du script (quota Google : 50 000 par jour), avant -> après, en moyenne par appel :');
console.log('   ' + Object.entries(count).filter(([, c]) => c[1] !== c[2]).map(([k, c]) => `${k} ${+(c[1] / c[0]).toFixed(1)} -> ${+(c[2] / c[0]).toFixed(1)}`).join(', '));
{
  // une heure calme, à la cadence du site (js/app.js) : les 2 déclencheurs et 10 pages ouvertes (carte toutes les 30 s, évènements toutes les 4 min)
  const sum = () => Object.values(count).reduce((s, c) => [s[0] + c[1], s[1] + c[2]], [0, 0]);
  run('discordSync'); run('evenementsSync'); call('vosk', 'me'); call('mira', 'me'); call('vosk', 'list'); call('vosk', 'eventList');
  const s0 = sum(), h0 = clock.get();
  for (let m = 1; m <= 60; m++) {
    clock.set(h0 + m * 6e4);
    if (m % 5 === 0) run('discordSync', undefined, 0);
    if (m % 10 === 0) run('evenementsSync', undefined, 0);
    for (let p = 0; p < 20; p++) { const u = p % 2 ? 'vosk' : 'mira'; if (p < 10 && m % 4 === p % 4) call(u, 'eventList', {}, true, 100); call(u, 'list', { v: 'x' }, true, 1000); }
  }
  const s1 = sum(), day = [0, 1].map(i => (s1[i] - s0[i]) * 24);
  ok(day[1] < day[0] / 2, `journée avec 10 pages toujours ouvertes : ${day[0]} appels aux propriétés avant, ${day[1]} après`);
}

/* ---------------- 9. Différence voulue : structures fusionnées sur l'image Discord ---------------- */
n0 = N; HUSH = true;
[A, B].forEach(w => { SC.volet = true; w.G.S.triggers = ['discordSync']; });
const F = [['Tunnel nord 1', 400, 10], ['Tunnel nord 2', 100, 10], ['Tunnel nord 3', 5000, 10]].map(([n, m, c]) => { const id = make('vosk', n, DL, -300, -250); call('vosk', 'update', { id, msup: m, conso: c }); return id; });
const seul = make('vosk', 'Tunnel seul', DL, 420, 330); call('vosk', 'update', { id: seul, msup: 800, conso: 10 });
const x = run('discordSync'), texts = q => q.filter(r => r.insertText).map(r => r.insertText.text), icons = q => q.filter(r => r.createImage && /krgg_/.test(r.createImage.url)).length;
ok(icons(x.before.reqs) === 4 && icons(x.reqs) === 2, 'avant : 3 points l’un sur l’autre ; après : un seul point pour les 3 tunnels fusionnés, l’autre tunnel intact');
ok(!diff(texts(x.reqs).slice(-3), ['Tunnel seul', 'Tunnel nord 2 · 1 · 3', '3']).length, 'étiquette : la plus urgente d’abord, début commun écrit une fois, et la pastille « 3 »');
const fill = x.reqs.filter(r => r.updateShapeProperties && r.updateShapeProperties.fields.startsWith('shapeBackgroundFill')).map(r => Object.values(r.updateShapeProperties.shapeProperties.shapeBackgroundFill.solidFill.color.rgbColor).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''));
ok(fill.includes('f0463a'), 'couleur du point : celle de la plus urgente (rouge, 10 h)');
const cartes = w => [...w.D.msgs.values()].map(m => JSON.stringify(m.body.components));
ok(!diff(cartes(A).map(s => s.length), cartes(B).map(s => s.length)).length && !diff(cartes(A), cartes(B)).length, 'textes des messages : les mêmes, chaque structure fusionnée y garde sa ligne');
call('vosk', 'move', { ids: F, x: DL.cx - 260, y: DL.cy - 250, region: DL.name });
const z = run('discordSync');
ok(icons(z.before.reqs) === 4 && icons(z.reqs) === 2, 'groupe déplacé sur le site : toujours un seul point');
const F2 = make('vosk', 'Un nom de tunnel vraiment très long', DL, -260, -250);
call('vosk', 'update', { id: F2, msup: 10, conso: 10 });
ok(!diff(texts(run('discordSync').reqs).slice(-3), ['Tunnel seul', 'Un nom de tunnel vraiment… +3', '4']).length, 'nom très long : coupé à 26 caractères, comme pour une structure seule, puis « +3 »');
run('discordSync');
ok(!run('discordSync').log.length, 'rien ne change : rien n’est redessiné ni envoyé');

console.log(`\n${N} appels comparés, ${OKS} vérifications, ${BAD} échec(s)`);
await HOST.stop();
process.exit(BAD ? 1 : 0);
