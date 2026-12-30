// Banc de la carte des messages Discord (apps-script/Code.gs : discordPins_, discordSlide_, discordPlace_, discordSpread_), sur des
// structures inventées. Vérifié : demandes acceptées par Google Slides (une seule refusée, et la carte entière manque), un seul point par
// groupe de structures fusionnées, aucun point caché, chaque nom lisible en entier (sur aucun autre nom, aucun point, dans la page)
// et relié à son point (collé, ou par des pointillés).
// Lancer : node worker/test/carte-discord.mjs   (Node 22 ; aucun accès au réseau)
import { codeNew, MAP } from './common.mjs';

const { discordPins_, discordSlide_ } = new Function(codeNew() + '\n;site_ = () => "https://aristant.github.io/krgg-msup/"; return { discordPins_, discordSlide_ };')();
let BAD = 0;
const ok = (cond, msg) => { console.log((cond ? '✓ ' : '✗ ') + msg); if (!cond) BAD++; };
const PAGE = { w: 720, h: 624 }, REG = MAP.regions.find(r => r.name === 'Deadlands');   // page : celle de la présentation, au format des hexagones
const winH = MAP.hexH * Math.max(1.06, MAP.hexW * 1.06 / (MAP.hexH * PAGE.w / PAGE.h)), PT = winH / PAGE.h;   // 1 pt de la page, en unités de la carte

/* ---------- carte dessinée : list = [nom, x, y, état, type], en points depuis le centre de l'hexagone ; towns = [nom, x, y] ---------- */
function draw(list, towns = [], P = PAGE) {
  const k = PAGE.w / P.w;
  const pins = discordPins_(list.map(([name, x, y, st = 'dark', type = 'tunnel'], h) => ({ s: { type, name, x: REG.cx + x * PT, y: REG.cy + y * PT }, h, st })));
  const majors = towns.map(([t, x, y]) => ({ t, x: REG.cx + x * PT, y: REG.cy + y * PT }));
  const reqs = discordSlide_('carte0', { id: REG.id, cx: REG.cx, cy: REG.cy, hexW: MAP.hexW, hexH: MAP.hexH, majors, pins }, P);
  const o = {}, order = [];
  for (const r of reqs) {
    const c = r.createShape || r.createImage, u = r.updateShapeProperties;
    if (c) { const e = c.elementProperties, x = e.transform.translateX * k, y = e.transform.translateY * k; order.push(o[c.objectId] = { kind: c.shapeType || c.url, box: [x, y, x + e.size.width.magnitude * k, y + e.size.height.magnitude * k] }); }
    if (u) Object.assign(o[u.objectId], u.shapeProperties);
    if (r.insertText) o[r.insertText.objectId].text = r.insertText.text;
  }
  const mid = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], size = b => Math.round(b[2] - b[0]);
  const names = order.flatMap((x, i) => (x.kind === 'ROUND_RECTANGLE' && i >= 1 + towns.length * 2 ? [{ text: order[i + 1].text, box: x.box }] : []));
  const dots = order.flatMap(x => (x.kind === 'ELLIPSE' && size(x.box) === 26 ? [{ at: mid(x.box), box: x.box }] : []));
  const count = order.flatMap((x, i) => (x.kind === 'ELLIPSE' && size(x.box) === 15 ? [{ n: order[i + 1].text, box: x.box }] : []));
  return { reqs, pins, names, dots, count, line: order.filter(x => x.kind === 'ELLIPSE' && size(x.box) === 3).map(x => mid(x.box)), far: 0, icons: order.filter(x => /krgg_/.test(x.kind)).length };
}
const common = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const gap = (b, [x, y]) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
// pointillés en ligne droite du point at jusqu'au nom b : un tous les 5 pt, dans une des 16 directions
const linked = (line, b, at) => Array.from({ length: 16 }, (_, d) => d * Math.PI / 8).some(d => {
  const spot = e => [at[0] + Math.cos(d) * e, at[1] + Math.sin(d) * e], there = e => line.some(t => Math.hypot(t[0] - spot(e)[0], t[1] - spot(e)[1]) < 0.01);
  let e = 11;
  while (there(e + 5)) e += 5;
  return e > 11 && gap(b, spot(e)) < 6;
});

/* ---------- règles de l'API Slides : identifiants, objets connus, tailles, couleurs, champs présents ---------- */
function refused(reqs) {
  const ids = new Set(), texts = new Set(), out = [];
  const walk = o => Object.entries(o).forEach(([k, v]) => {
    if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) out.push(`${k} vide`);
    else if (/^(red|green|blue|alpha)$/.test(k) && !(v >= 0 && v <= 1)) out.push(`${k} ${v}`);
    else if (v && typeof v === 'object') walk(v);
  });
  for (const r of reqs) {
    const [k, ...more] = Object.keys(r), q = r[k], e = q.elementProperties;
    if (more.length) out.push('deux demandes en une');
    walk(q);
    if (k.startsWith('create')) {
      if (!/^\w[\w:-]{4,49}$/.test(q.objectId) || ids.has(q.objectId)) out.push('identifiant ' + q.objectId);
      ids.add(q.objectId);
      if (e && (!ids.has(e.pageObjectId) || !(e.size.width.magnitude > 0 && e.size.height.magnitude > 0))) out.push('élément ' + q.objectId);
    } else if (!ids.has(q.objectId)) out.push('objet inconnu ' + q.objectId);
    if (k === 'insertText') { if (!q.text) out.push('texte vide'); texts.add(q.objectId); }
    if (k === 'updateTextStyle' && !texts.has(q.objectId)) out.push('style sans texte');
    (q.fields || '').split(',').filter(Boolean).forEach(f => { if (f.split('.').reduce((x, y) => (x == null ? x : x[y]), q.shapeProperties || q.style || q.pageProperties) === undefined) out.push('champ ' + f); });
  }
  return out;
}

/* ---------- défauts d'une carte ; surfaces en pt² (un nom : 18 pt de haut) ---------- */
function flaws(c, P = PAGE) {
  const out = refused(c.reqs).map(x => 'refusé par Slides : ' + x), h = P.h * PAGE.w / P.w;
  if (c.names.length !== c.pins.length || c.dots.length !== c.pins.length || c.icons !== c.pins.length) out.push('un nom, un point et une icône par point attendus');
  c.dots.forEach((d, i) => c.dots.slice(0, i).forEach(e => { const g = Math.hypot(d.at[0] - e.at[0], d.at[1] - e.at[1]); if (g < 20) out.push(`points à ${g.toFixed(1)} pt`); }));
  c.names.forEach((n, i) => {
    const b = n.box;
    if (b[0] < 0 || b[1] < 0 || b[2] > PAGE.w || b[3] > h) out.push(`« ${n.text} » sort de la page`);
    c.names.slice(0, i).forEach(m => { if (common(b, m.box) > 12) out.push(`« ${n.text} » sur « ${m.text} »`); });
    c.dots.concat(c.count).forEach(d => { if (common(b, d.box) > 12) out.push(`« ${n.text} » sous un point`); });
    // son point : même rang (même ordre de dessin)
    if (gap(b, c.dots[i].at) < 22.5) return;
    c.far++;
    if (!linked(c.line, b, c.dots[i].at)) out.push(`« ${n.text} » loin de son point, sans pointillés`);
  });
  return out;
}
const check = (msg, list, towns, P) => { const c = draw(list, towns, P), f = flaws(c, P); ok(!f.length, `${msg} : ${c.pins.length} points, ${c.far} nom(s) relié(s) par des pointillés` + (f.length ? '\n   ' + f.join('\n   ') : '')); return c; };

/* ---------- 1. Noms des groupes ---------- */
{
  const name = (...n) => { const p = discordPins_(n.map((x, i) => ({ s: { type: 'tunnel', name: x, x: 1, y: 1 }, h: i, st: 'dark' }))); return p.length === 1 ? p[0].n + (p[0].k ? ' [' + p[0].k + ']' : '') : 'erreur'; };
  const want = [[['Seul'], 'Seul'], [['Tunnel nord 2', 'Tunnel nord 1', 'Tunnel nord 3'], 'Tunnel nord 2 · 1 · 3 [3]'], [['Est', 'Ouest'], 'Est · Ouest [2]'], [['Tunnel', 'Tunnel'], 'Tunnel · Tunnel [2]'],
    [['Tunnel', 'Tunnel 2'], 'Tunnel · Tunnel 2 [2]'], [['Un nom de tunnel vraiment très long', 'Tunnel nord 2', 'Tunnel nord 1'], 'Un nom de tunnel vraiment… +2 [3]'], [['隧道 北 1', '隧道 北 2'], '隧道 北 1 · 2 [2]']];
  const got = want.map(([n]) => name(...n)), bad = got.filter((g, i) => g !== want[i][1]);
  ok(!bad.length, `noms des groupes : la plus urgente d’abord, début commun écrit une fois, coupés à 26 caractères puis « +2 »` + (bad.length ? '\n   ' + bad.join('\n   ') : ''));
}

/* ---------- 2. Cas courants ---------- */
check('structures éloignées', [['Tunnel du pont', -150, -100], ['Bunker est', 160, -90, 'red', 'bunker'], ['Relique', 40, 150, 'gold', 'relic']], [['Vieux moulin', 0, 0]]);
{
  const c = check('groupe de 3 et tunnel seul', [['Tunnel nord 1', -80, -60, 'red'], ['Tunnel nord 2', -80, -60], ['Tunnel nord 3', -80, -60, 'gold'], ['Tunnel seul', 120, 90]]);
  ok(c.count.length === 1 && c.count[0].n === '3' && c.names[1].text === 'Tunnel nord 1 · 2 · 3', 'groupe : une pastille « 3 », dessiné par-dessus les autres points (rouge)');
}
// quatre groupes de deux dans une même usine, et leurs voisins : les noms se chevauchaient le 22 décembre 2026
check('usine : groupes voisins', [['Tunnel usine 1', -60, 60, 'gold'], ['Tunnel usine 1.2', -60, 60], ['Tunnel usine 2', -38, 28, 'gold'], ['Tunnel usine 2.2', -38, 28], ['Tunnel usine 3', -24, 0], ['Tunnel usine 3.2', -24, 0],
  ['Tunnel usine 4', -4, -7], ['Tunnel usine 4.2', -4, -7], ['Tunnel usine 5', 4, 22, 'gold'], ['Tunnel usine 5.2', 4, 22], ['Tunnel de l’observatoire', -46, -56], ['Tunnel de récup 2', -160, -20, 'gold'], ['Tunnel de récup 3', -152, 2, 'gold'],
  ['Tunnel de récup 1', -120, -34, 'green']], [['Grande usine', 40, -40], ['Le hameau', -160, 60]]);
check('points qui se touchent', [['Tunnel 1 des munitions', -10, 0], ['Tunnel 2 des munitions', -30, -8], ['Tunnel 3 élec munitions', 4, 6, 'gold'], ['Champ de charbon', 18, -4], ['Mairie du village', 20, 20, 'dark', 'townhall'], ['Garage du train', -32, 16],
  ['Conduite', -56, -22], ['Conduite', -54, -66], ['Observatoire du radar', -2, 52, 'green']], [['Le village', 20, 4], ['Le passage du village', 60, 40]]);
check('presque la même position', [['Tunnel A', 0, 0], ['Tunnel B', 0.4, 0], ['Tunnel C', 0, 0.4, 'red']]);
check('bords de la page', [['Tunnel du bout du monde', -345, 0], ['Tunnel de l’autre bout', 345, 0, 'red'], ['Tunnel tout en haut', 0, -300], ['Tunnel tout en bas', 0, 300]]);
check('page 16:9 (présentation refaite par le script)', [['Tunnel nord 1', 0, 0], ['Tunnel nord 2', 0, 0], ['Tunnel seul', 14, 6, 'red'], ['Bunker est', 90, 40, 'gold', 'bunker']], [['Vieux moulin', 40, -30]], { w: 720, h: 405 });

/* ---------- 3. Au hasard : 300 hexagones de 4 à 24 structures, en paquets ---------- */
{
  let seed = 7, cards = 0, names = 0, touch = 0, worst = 0; const other = [];
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = l => l[Math.floor(rnd() * l.length)];
  const W1 = ['Tunnel', 'Bunker', 'Relais', 'Dépôt', 'Champ', 'Observatoire'], W2 = ['nord', 'sud', 'du pont', 'du col', 'de la grande usine', 'élec'];
  for (let n = 0; n < 300; n++) {
    const spots = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => [(rnd() - 0.5) * 480, (rnd() - 0.5) * 420]), list = [];
    for (let i = 0, m = 4 + Math.floor(rnd() * 21); i < m; i++) {
      const last = list[list.length - 1], [x, y] = pick(spots), at = last && rnd() < 0.2 ? last.slice(1, 3) : [x + (rnd() - 0.5) * 140, y + (rnd() - 0.5) * 140];
      list.push([`${pick(W1)} ${pick(W2)} ${i + 1}`, ...at, pick(['gold', 'dark', 'green', 'empty', 'orange', 'red'])]);
    }
    const c = draw(list, [['Vieux moulin', 0, 0], ['Le hameau', -120, 90]]);
    cards++; names += c.names.length;
    const f = flaws(c), t = f.filter(x => /» (sur|sous)/.test(x)).length;
    touch += t; worst = Math.max(worst, t); other.push(...f.filter(x => !/» (sur|sous)/.test(x)));
  }
  ok(!other.length, `au hasard : ${cards} cartes acceptées par Slides, aucun point caché, aucun nom hors de la page ni sans lien avec son point` + (other.length ? '\n   ' + other.slice(0, 8).join('\n   ') : ''));
  ok(touch <= names * 0.02, `au hasard : ${touch} noms gênés sur ${names} (2 % au plus), ${worst} au plus sur une carte`);
}

console.log(BAD ? `\n${BAD} échec(s)` : '\nTout est bon');
process.exit(BAD ? 1 : 0);
