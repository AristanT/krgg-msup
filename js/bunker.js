/* Plans de bunker : pièces (Foxhole 1.68), géométrie, statistiques, partage, icônes et rendu.
   Valeurs du jeu d'après le wiki Foxhole, recoupées avec foxbunker.com (Tsekho). Aucun code repris. */

const PI = Math.PI, S2 = Math.SQRT1_2, C = 1 - S2;
export const MAX = 400;

/* ---------- pièces ----------
   st : par niveau [facteur d'intégrité, PV, réparation (bmats), pelle (bmats), marteau (bmats), béton] (null : niveau impossible)
   over : garnison ou structure posée sur le bunker (deux « over » collées ne comptent pas comme une bonne liaison)
   fire : [portée min (par niveau ou unique), portée max, demi-angle, couleur], en cases de 5 m
   rot : orientation réglable ; out : doit donner sur l'extérieur ; big : grande structure (fondation 3 × 3) */
const PLAIN = [[.97, 750, 50, 75, 0, 0], [.97, 2000, 75, 75, 75, 0], [.97, 3750, 120, 75, 75, 15]];
const BIGST = [null, null, [.65, 2550, 1200, 75, 75, 140]];
export const PIECES = [
  { id: 'bunker', g: 'struct', st: PLAIN },
  { id: 'corner', g: 'struct', shape: 'corner', st: PLAIN },
  { id: 'ramp', g: 'struct', rot: 1, out: 1, st: [[.97, 750, 50, 75, 50, 0], [.97, 2000, 75, 75, 100, 0], [.97, 3750, 120, 75, 100, 10]] },
  { id: 'base', g: 'struct', shape: 'core', over: 1, st: [[.7, 1500, 100, 75, 300, 0], [.7, 2500, 150, 75, 400, 0], [.7, 3500, 200, 75, 400, 25]] },
  { id: 'rifle', g: 'gar', over: 1, gar: 1, fire: [0, 5.8, PI, '#a879ff'], st: [[.86, 750, 50, 75, 50, 0], [.86, 2000, 75, 75, 125, 0], [.86, 3750, 120, 75, 125, 15]] },
  { id: 'mg', g: 'gar', over: 1, gar: 1, rot: 1, fire: [0, 6.7, PI / 4, '#ffd447'], st: [[.89, 900, 50, 75, 75, 0], [.89, 2250, 75, 75, 175, 0], [.89, 4050, 120, 75, 175, 15]] },
  { id: 'at', g: 'gar', over: 1, gar: 1, rot: 1, fire: [[.6, .593, .95], 6, PI / 2, '#3fa7ff'], st: [[.82, 650, 50, 75, 125, 0], [.82, 1600, 75, 75, 275, 0], [.82, 3450, 120, 75, 275, 20]] },
  { id: 'how', g: 'gar', over: 1, gar: 1, rot: 1, fire: [0, 10, PI / 3, '#ff6b5f'], st: [[.78, 650, 50, 75, 120, 0], [.78, 1600, 75, 75, 275, 0], [.78, 3450, 120, 75, 275, 20]] },
  { id: 'isg', g: 'gar', over: 1, gar: 1, fire: [[.52, .546, .618], 5.6, PI, '#ff7ad9'], st: [[.82, 650, 50, 75, 120, 0], [.82, 1400, 75, 75, 250, 0], [.82, 3250, 120, 75, 250, 15]] },
  { id: 'obs', g: 'room', over: 1, st: [[.9, 750, 50, 75, 75, 0], [.9, 1600, 75, 75, 200, 0], [.9, 3450, 120, 75, 200, 10]] },
  { id: 'radar', g: 'room', over: 1, rot: 1, fire: [0, 10, 2 * PI / 9, '#6be3e0'], st: [[.9, 750, 50, 75, 75, 0], [.9, 1600, 75, 75, 200, 0], [.9, 3450, 120, 75, 200, 10]] },
  { id: 'ammo', g: 'room', st: [null, [.97, 2000, 75, 75, 110, 0], [.97, 3750, 120, 75, 110, 10]] },
  { id: 'engine', g: 'room', st: [null, [.97, 2000, 75, 75, 175, 0], [.97, 3750, 120, 75, 175, 15]] },
  { id: 'fire', g: 'room', rot: 1, out: 1, st: [null, [.97, 2000, 75, 75, 150, 0], [.97, 3750, 120, 75, 150, 15]] },
  { id: 'med', g: 'room', st: [[.97, 750, 50, 75, 75, 0], [.97, 2000, 75, 75, 150, 0], [.97, 3750, 120, 75, 150, 10]] },
  { id: 'hearth', g: 'room', st: [[.97, 750, 50, 75, 35, 0], [.97, 2000, 75, 75, 75, 0], [.97, 3750, 120, 75, 75, 15]] },
  { id: 'shelter', g: 'room', st: [[.82, 750, 50, 75, 75, 0], [.82, 2000, 75, 75, 225, 0], [.82, 3750, 120, 75, 225, 25]] },
  { id: 'found', g: 'big', big: 1, st: [null, null, [1, 2550, 750, 75, 75, 140]] },
  { id: 'storm', g: 'big', big: 1, st: BIGST },
  { id: 'intel', g: 'big', big: 1, st: BIGST },
  { id: 'weather', g: 'big', big: 1, st: BIGST },
  { id: 'ufort', g: 'big', big: 1, st: [null, null, [.99, 10000, 200, 75, 75, 140]] },
  { id: 'inter', g: 'big', big: 1, st: BIGST }
];
PIECES.forEach((p, i) => { p.i = i; p.shape = p.shape || 'tile'; p.min = p.st.findIndex(Boolean) + 1; });
export const GROUPS = ['struct', 'gar', 'room', 'big'];
export const byKey = Object.fromEntries(PIECES.map(p => [p.id, p]));
export const stOf = p => PIECES[p.t].st[p.k - 1];
export const rMin = (P, k) => Array.isArray(P.fire[0]) ? P.fire[0][k - 1] : P.fire[0];

/* ---------- géométrie ----------
   Unité : une case de bunker (5 m). Directions 0 à 7 par pas de 45°, 0 = nord (haut de l'écran), sens horaire.
   Pièce : { t: type, k: niveau 1-3, x, y: centre de sa case, d: direction, f: orientation 0-3 (pièces « rot ») }.
   Carré : d vaut 0 (droit) ou 1 (à 45°), il regarde vers d + 2f. Coin : d oriente la pièce (coin coupé au sud-est pour d = 0).
   Base de bunker : deux cases, la seconde vers d, bout arrondi fermé. */
const COS = [1, S2, 0, -S2, -1, -S2, 0, S2], SIN = [0, S2, 1, S2, 0, -S2, -1, -S2];
export const DV = d => [SIN[d & 7], -COS[d & 7]];
const rot = (x, y, d) => [x * COS[d & 7] - y * SIN[d & 7], x * SIN[d & 7] + y * COS[d & 7]];
export const dirOf = n => ((Math.round(Math.atan2(n[0], -n[1]) / (PI / 4)) % 8) + 8) % 8;
// sommets dans le sens horaire ; 3e valeur : le côté qui part de ce sommet est un mur plein (raccordable)
const SHAPES = {
  tile: [[-.5, -.5, 1], [.5, -.5, 1], [.5, .5, 1], [-.5, .5, 1]],
  corner: [[-.5, -.5, 1], [.5, -.5, 0], [.5, C - .5, 1], [C - .5, .5, 0], [-.5, .5, 1]],
  core: [[-.5, .5, 1], [-.5, -.5, 1], [-.5, -1.5, 0], [-.4, -1.6, 0], [.4, -1.6, 0], [.5, -1.5, 1], [.5, -.5, 1], [.5, .5, 1]]
};
const TPL = {};
const tpl = (sh, d) => TPL[sh + d] || (TPL[sh + d] = SHAPES[sh].map(([x, y, w]) => [...rot(x, y, d), w]));
export const shapeOf = p => PIECES[p.t].shape;
export function geo(p) {
  const T = tpl(shapeOf(p), p.d), v = T.map(q => [p.x + q[0], p.y + q[1]]), walls = [];
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    walls.push({ a, b, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: [dy / l, -dx / l], full: !!T[i][2], to: -1 });
  }
  const e = DV(p.d), cells = shapeOf(p) === 'core' ? [[p.x, p.y], [p.x + e[0], p.y + e[1]]] : [[p.x, p.y]];
  return { v, walls, cells, c: cells.length > 1 ? [p.x + e[0] / 2, p.y + e[1] / 2] : [p.x, p.y] };
}
// séparation (axes séparateurs) entre deux polygones convexes ; un simple contact ne compte pas
function overlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], nx = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nx, ny);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of A) { const s = (q[0] * nx + q[1] * ny) / l; if (s < a0) a0 = s; if (s > a1) a1 = s; }
    for (const q of B) { const s = (q[0] * nx + q[1] * ny) / l; if (s < b0) b0 = s; if (s > b1) b1 = s; }
    if (Math.min(a1, b1) - Math.max(a0, b0) < .02) return false;
  }
  return true;
}
function inside(v, pt) {
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length];
    if ((b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]) < 0) return false;
  }
  return true;
}
const key = m => Math.round(m[0] * 20) + ',' + Math.round(m[1] * 20);
const near = (p, q) => Math.abs(p[0] - q[0]) < .02 && Math.abs(p[1] - q[1]) < .02;
const RING = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

/* ---------- analyse : liaisons, bunkers (pièces reliées) et leurs statistiques ---------- */
export function analyse(pieces) {
  const G = pieces.map(geo), H = new Map(), cells = new Map();
  G.forEach((g, i) => {
    g.cells.forEach(c => cells.set(key(c), i));
    g.walls.forEach(w => { w.i = i; if (!w.full) return; const k = key(w.m); if (!H.has(k)) H.set(k, []); H.get(k).push(w); });
  });
  const adj = pieces.map(() => new Set());
  for (const list of H.values()) for (const w of list) for (const o of list)
    if (o.i !== w.i && near(w.a, o.b) && near(w.b, o.a)) { w.to = o.i; adj[w.i].add(o.i); }
  let groups = [];
  const seen = new Array(pieces.length).fill(false);
  for (let i = 0; i < pieces.length; i++) {
    if (seen[i]) continue;
    const ids = [i]; seen[i] = true;
    for (let j = 0; j < ids.length; j++) for (const o of adj[ids[j]]) if (!seen[o]) { seen[o] = true; ids.push(o); }
    groups.push({ ids, top: Math.min(...ids.map(n => pieces[n].y)), left: Math.min(...ids.map(n => pieces[n].x)) });
  }
  // numéros stables : de haut en bas, puis de gauche à droite
  groups.sort((a, b) => a.top - b.top || a.left - b.left);
  const grp = new Array(pieces.length).fill(0);
  groups.forEach((g, n) => g.ids.forEach(i => { grp[i] = n; }));
  groups = groups.map((g, n) => ({ n, ids: g.ids, ...stats(g.ids, pieces, G) }));
  const an = { G, H, adj, grp, groups, cells };
  groups.forEach(g => { g.warn = warns(g, pieces, an); });
  return an;
}

function stats(ids, pieces, G) {
  let prod = 1, hp = 0, rep = 0, dig = 0, bm = 0, con = 0, good = 0, bad = 0, kmin = 3, kmax = 1;
  const count = {};
  for (const i of ids) {
    const p = pieces[i], P = PIECES[p.t], s = stOf(p);
    prod *= s[0]; hp += s[1]; rep += s[2]; dig += s[3]; bm += s[4]; con += s[5];
    kmin = Math.min(kmin, p.k); kmax = Math.max(kmax, p.k);
    count[P.id] = (count[P.id] || 0) + 1;
    for (const w of G[i].walls) {
      if (!w.full) continue;
      if (w.to < 0) bad++;
      else if (w.to > i) { if (P.over && PIECES[pieces[w.to].t].over) bad++; else good++; }
    }
  }
  // intégrité : produit des facteurs des pièces, plus un bonus de compacité (15 % × liaisons pleines / murs)
  const n = ids.length, base = n > 1 ? 100 * prod : 100, tot = good + bad;
  const bonus = n > 1 && tot ? Math.max(0, Math.min(15 * good / tot, 100 - base, base)) : 0;
  const integ = Math.min(100, base + bonus), HP = Math.round(hp * integ / 100);
  return { size: n, base, bonus, integ, rawHp: hp, hp: HP, breach: n > 1 ? 100 - integ : 0, hpBreach: Math.round(HP * integ / 100),
    repair: rep, perBmat: rep ? HP / rep : 0, dig, bmat: bm, concrete: con, good, bad, kmin, kmax, count, upkeep: n };
}

function facingWall(p, g) { const d = (p.d + 2 * p.f) & 7; return g.walls.find(w => dirOf(w.n) === d); }
export const facing = p => (p.d + 2 * p.f) & 7;

function warns(g, pieces, an) {
  const out = [];
  for (const i of g.ids) {
    const p = pieces[i], P = PIECES[p.t];
    if (P.id === 'base') {
      if (g.ids.length < 6) out.push(['baseSmall', i]);
      if ([...an.adj[i]].some(o => PIECES[pieces[o].t].gar)) out.push(['baseGar', i]);
    }
    if (P.big) {
      let full = true, crowd = false;
      for (const [dx, dy] of RING) {
        const [ux, uy] = rot(dx, dy, p.d), o = an.cells.get(key([p.x + ux, p.y + uy]));
        if (o === undefined || an.grp[o] !== g.n) full = false;
        else if (PIECES[pieces[o].t].over) crowd = true;
      }
      if (!full) out.push(['bigGrid', i]);
      if (crowd) out.push(['bigNear', i]);
    }
    if (P.out) { const w = facingWall(p, an.G[i]); if (w && w.to >= 0) out.push(['outBlocked', i]); }
  }
  return out;
}

/* ---------- pose et modification ---------- */
export function pieceAt(pieces, an, pt) {
  for (let i = pieces.length - 1; i >= 0; i--) if (inside(an.G[i].v, pt)) return i;
  return -1;
}
export function fits(pieces, an, cand, skip = -1) {
  const A = geo(cand).v;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (i === skip || Math.abs(p.x - cand.x) > 3 || Math.abs(p.y - cand.y) > 3) continue;
    if (overlap(A, an.G[i].v)) return false;
  }
  return true;
}
const square = s => ({ t: 0, k: 1, x: s.x, y: s.y, d: s.d & 1, f: 0 });
// case libre sous le pointeur : contre un mur libre (le plus proche), sinon case de la grille
export function spotAt(pieces, an, pt) {
  if (pieceAt(pieces, an, pt) >= 0) return null;
  let best = null, bd = .5625;
  for (const list of an.H.values()) for (const w of list) {
    if (w.to >= 0) continue;
    const x = w.m[0] + w.n[0] / 2, y = w.m[1] + w.n[1] / 2, dd = (x - pt[0]) ** 2 + (y - pt[1]) ** 2;
    if (dd >= bd) continue;
    const s = { x, y, d: dirOf(w.n), w: true };
    if (!fits(pieces, an, square(s))) continue;
    best = s; bd = dd;
  }
  if (best) return best;
  const s = { x: Math.round(pt[0]), y: Math.round(pt[1]), d: 0, w: false };
  return fits(pieces, an, square(s)) ? s : null;
}
// murs pleins de la pièce candidate qui toucheraient un mur libre (skip : pièce remplacée)
function linksOf(c, an, skip) {
  return geo(c).walls.map(w => {
    if (!w.full) return -1;
    const o = (an.H.get(key(w.m)) || []).find(o => o.i !== skip && (o.to < 0 || o.to === skip) && near(w.a, o.b) && near(w.b, o.a));
    return o ? o.i : -1;
  });
}
function away(c, an, L) {
  const nb = [...new Set(L.filter(i => i >= 0))];
  if (!nb.length) return [0, -1];
  let x = 0, y = 0;
  nb.forEach(i => { x += an.G[i].c[0]; y += an.G[i].c[1]; });
  return [c.x - x / nb.length, c.y - y / nb.length];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
// orientation conseillée : vers un côté libre, à l'opposé du bunker
function bestFace(p, an, skip) {
  const L = linksOf(p, an, skip), g = geo(p), aw = away(p, an, L);
  let best = 0, bs = -Infinity;
  for (let f = 0; f < 4; f++) {
    const d = (p.d + 2 * f) & 7, wi = g.walls.findIndex(w => dirOf(w.n) === d), s = (L[wi] < 0 ? 10 : 0) + dot(DV(d), aw);
    if (s > bs + 1e-9) { bs = s; best = f; }
  }
  return best;
}
// orientations possibles de la pièce t sur la case s ({ x, y, d, w : appuyée contre un mur }), la conseillée d'abord ; [] si elle ne rentre pas
export function variants(pieces, an, t, k, s, skip = -1) {
  const P = PIECES[t], c = { t, k: Math.min(3, Math.max(k, P.min)), x: s.x, y: s.y, d: s.d & 1, f: 0 };
  if (P.shape === 'tile') {
    if (!fits(pieces, an, c, skip)) return [];
    if (!P.rot) return [c];
    const b = bestFace(c, an, skip);
    return [0, 1, 2, 3].map(n => ({ ...c, f: (b + n) & 3 }));
  }
  // [orientation, recul vers le mur] ; coin contre un mur : collé par un côté droit, ou par sa face coupée
  // (orientation s.d + 1, centre plus près du mur de C : face coupée contre face coupée, ou contre une case)
  const opts = (P.shape === 'corner' ? (s.w ? [s.d + 4, s.d + 6, [s.d + 1, C]] : [0, 2, 4, 6].map(o => o + (s.d & 1)))
    : (s.w ? [s.d, s.d + 2, s.d + 6] : [0, 2, 4, 6].map(o => o + (s.d & 1)))).map(o => (Array.isArray(o) ? o : [o, 0]));
  const out = [], e = DV(s.d);
  opts.forEach(([o, r], n) => {
    const q = { ...c, d: o & 7, x: s.x - e[0] * r, y: s.y - e[1] * r };
    if (!fits(pieces, an, q, skip)) return;
    const L = linksOf(q, an, skip), links = L.filter(i => i >= 0).length;
    // coin : d'abord droit (aligné sur la grille), puis le coin coupé à l'opposé du bunker ; base : dans l'ordre proposé
    out.push({ q, sc: links * 10 + (P.shape === 'corner' ? (o & 1 ? 0 : 5) + dot(DV(o + 3), away(q, an, L)) : -n * .01) });
  });
  return out.sort((a, b) => (Math.abs(b.sc - a.sc) < 1e-9 ? 0 : b.sc - a.sc)).map(v => v.q);
}
export const makePiece = (pieces, an, t, k, s, skip = -1) => variants(pieces, an, t, k, s, skip)[0] || null;
export function retype(pieces, an, i, t) {
  const p = pieces[i];
  return makePiece(pieces, an, t, p.k, { x: p.x, y: p.y, d: p.d & 1, w: false }, i);
}
// quart de tour (dir = 1 sens horaire, -1 l'autre sens) ; coin et base : prochaine orientation qui rentre
export function rotate(pieces, an, i, dir = 1) {
  const p = pieces[i], P = PIECES[p.t];
  if (P.shape === 'tile') return P.rot ? { ...p, f: (p.f + dir) & 3 } : null;
  for (let n = 1; n < 4; n++) { const q = { ...p, d: (p.d + 2 * n * dir) & 7 }; if (fits(pieces, an, q, i)) return q; }
  return null;
}
export const canRotate = p => PIECES[p.t].shape !== 'tile' || !!PIECES[p.t].rot;

/* ---------- partage : positions exactes sur le réseau (a/2 + b·√½) ---------- */
function lat(v) {
  for (let i = 0; i <= 800; i++) {
    const b = i & 1 ? (i + 1) >> 1 : -(i >> 1), a = Math.round(2 * (v - b * S2));
    if (Math.abs(v - a / 2 - b * S2) < 1e-6) return [a, b];
  }
  return [Math.round(2 * v), 0];
}
const n36 = v => (v || 0).toString(36);
export function encode(pieces) {
  return pieces.map(p => { const [a, b] = lat(p.x), [c, e] = lat(p.y); return n36(p.t) + p.k + (p.d & 7) + (p.f & 3) + '.' + [a, b, c, e].map(n36).join('.'); }).join('_');
}
export function decode(str) {
  const out = [];
  for (const tok of String(str || '').split('_').slice(0, MAX)) {
    const m = /^([0-9a-z])([1-3])([0-7])([0-3])\.(-?[0-9a-z]{1,4})\.(-?[0-9a-z]{1,4})\.(-?[0-9a-z]{1,4})\.(-?[0-9a-z]{1,4})$/.exec(tok);
    if (!m) continue;
    const t = parseInt(m[1], 36);
    if (t >= PIECES.length) continue;
    const P = PIECES[t], [a, b, c, e] = m.slice(5).map(s => parseInt(s, 36));
    out.push({ t, k: Math.max(+m[2], P.min), x: a / 2 + b * S2, y: c / 2 + e * S2, d: P.shape === 'tile' ? +m[3] & 1 : +m[3], f: P.rot ? +m[4] : 0 });
  }
  // un lien modifié à la main peut contenir des pièces qui se chevauchent : on les écarte
  const ok = [], V = [];
  for (const p of out) {
    const A = geo(p).v;
    if (ok.every((q, j) => Math.abs(q.x - p.x) > 3 || Math.abs(q.y - p.y) > 3 || !overlap(A, V[j]))) { ok.push(p); V.push(A); }
  }
  return ok;
}
export function bounds(pieces, an) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  an.G.forEach(g => g.v.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }));
  return pieces.length ? [x0, y0, x1, y1] : [-2, -2, 2, 2];
}

/* ---------- icônes : celles du jeu redessinées en pixel art 24 × 24 (img/bunker, fichiers en 2x) ---------- */
export const iconUrl = id => 'img/bunker/' + id + '.png';
const IMG = {}, BOX = {};
let ready = null;
// zone dessinée d'une icône (pixels non transparents), pour la centrer
function boxOf(im) {
  try {
    const w = im.naturalWidth, h = im.naturalHeight, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 16) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : [x0, y0, x1 + 1 - x0, y1 + 1 - y0];
  } catch (e) { return null; }
}
// chargées à l'ouverture de la page seulement
export function loadIcons() {
  return ready || (ready = Promise.all(PIECES.map(P => new Promise(res => {
    const im = new Image();
    im.onload = () => { BOX[P.id] = boxOf(im); res(); };
    im.onerror = () => res();
    im.src = iconUrl(P.id);
    IMG[P.id] = im;
  }))));
}

/* ---------- rendu ---------- */
// niveaux : terre, renforcé, béton (remplissage, liseré)
export const TIERC = [null, ['#58493e', '#76624f'], ['#615a54', '#857d76'], ['#857f79', '#aaa39c']];
const EDGE = '#d6ccc3', SEAM = 'rgba(18,17,16,.6)', GOOD = '#a879ff', BAD = '#f0463a', ACC = '#fd8c26';
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
function poly(ctx, v, X, Y) { ctx.beginPath(); v.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.closePath(); }
function arcOf(ctx, p, X, Y, s, strong) {
  const P = PIECES[p.t], [, r1, half, col] = P.fire, r0 = rMin(P, p.k), a = facing(p) * PI / 4 - PI / 2, cx = X(p.x), cy = Y(p.y);
  ctx.beginPath();
  if (half >= PI - 1e-6) { ctx.arc(cx, cy, r1 * s, 0, 2 * PI); if (r0) { ctx.moveTo(cx + r0 * s, cy); ctx.arc(cx, cy, r0 * s, 0, 2 * PI, true); } }
  else { ctx.arc(cx, cy, r1 * s, a - half, a + half); ctx.arc(cx, cy, r0 * s, a + half, a - half, true); ctx.closePath(); }
  ctx.fillStyle = rgba(col, strong ? .13 : .06); ctx.fill('evenodd');
  ctx.strokeStyle = rgba(col, strong ? .9 : .45); ctx.lineWidth = strong ? 2 : 1.2; ctx.stroke();
}
function marker(ctx, p, X, Y, s) {
  const d = DV(facing(p)), q = [-d[1], d[0]], c = [p.x, p.y], tip = .47, bs = .34, hw = .12;
  ctx.beginPath();
  ctx.moveTo(X(c[0] + d[0] * tip), Y(c[1] + d[1] * tip));
  ctx.lineTo(X(c[0] + d[0] * bs + q[0] * hw), Y(c[1] + d[1] * bs + q[1] * hw));
  ctx.lineTo(X(c[0] + d[0] * bs - q[0] * hw), Y(c[1] + d[1] * bs - q[1] * hw));
  ctx.closePath(); ctx.fillStyle = ACC; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = '#1c1512'; ctx.stroke();
}
function body(ctx, p, g, X, Y, s, alpha = 1) {
  const [f, e] = TIERC[p.k], P = PIECES[p.t];
  ctx.globalAlpha = alpha;
  poly(ctx, g.v, X, Y); ctx.fillStyle = f; ctx.fill();
  // liseré intérieur
  ctx.save(); ctx.clip(); ctx.lineWidth = Math.max(2, s * .08); ctx.strokeStyle = e; ctx.stroke(); ctx.restore();
  // icône de la pièce (pas pour le bunker simple ni le coin : la forme suffit), centrée sur son dessin ;
  // environ 70 % de la case, en pixels entiers à l'écran pour rester net
  const im = IMG[P.id];
  if (P.i > 1 && im && im.naturalWidth && s >= 22) {
    const dpr = (ctx.getTransform ? ctx.getTransform().a : 1) || 1, W = im.naturalWidth, H = im.naturalHeight, T = s * .72 * dpr / 24;
    let a = Math.round(T);
    if (a < 1 || a > T * 1.25) a = Math.floor(T) || T;
    const k = a / dpr / (W / 24), b = BOX[P.id] || [0, 0, W, H], snap = v => Math.round(v * dpr) / dpr;
    const x = X(g.c[0]) - (b[0] + b[2] / 2) * k, y = Y(g.c[1]) - (b[1] + b[3] / 2) * k;
    ctx.imageSmoothingEnabled = a < 1;
    ctx.drawImage(im, snap(x), snap(y), W * k, H * k);
    ctx.imageSmoothingEnabled = true;
  } else if (P.i > 1) {
    ctx.beginPath(); ctx.arc(X(g.c[0]), Y(g.c[1]), Math.max(2, s * .16), 0, 2 * PI);
    ctx.fillStyle = P.fire ? P.fire[3] : '#f5f0eb'; ctx.fill();
  }
  if (P.rot && s >= 18) marker(ctx, p, X, Y, s);
  ctx.globalAlpha = 1;
}
// o : { pieces, an, cam: { s, cx, cy }, w, h, sel, many, hover, ghost, arcs, links, grid }
export function draw(ctx, o) {
  const { pieces, an, cam, w, h } = o, s = cam.s;
  const X = x => (x - cam.cx) * s + w / 2, Y = y => (y - cam.cy) * s + h / 2;
  ctx.fillStyle = o.bg || '#191715'; ctx.fillRect(0, 0, w, h);
  if (o.grid !== false) {
    const gx0 = Math.floor(cam.cx - w / 2 / s) - 1, gx1 = Math.ceil(cam.cx + w / 2 / s) + 1;
    const gy0 = Math.floor(cam.cy - h / 2 / s) - 1, gy1 = Math.ceil(cam.cy + h / 2 / s) + 1;
    ctx.lineWidth = 1;
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let gx = gx0; gx <= gx1; gx++) if (((gx + 1) % 5 === 0) === !!pass) { const x = Math.round(X(gx + .5)) + .5; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let gy = gy0; gy <= gy1; gy++) if (((gy + 1) % 5 === 0) === !!pass) { const y = Math.round(Y(gy + .5)) + .5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.strokeStyle = pass ? 'rgba(245,240,235,.085)' : 'rgba(245,240,235,.035)'; ctx.stroke();
    }
  }
  // portées de tir sous les pièces
  pieces.forEach((p, i) => { if (PIECES[p.t].fire && (o.arcs || i === o.sel)) arcOf(ctx, p, X, Y, s, i === o.sel); });
  if (o.ghost && PIECES[o.ghost.t].fire) arcOf(ctx, o.ghost, X, Y, s, true);
  pieces.forEach((p, i) => body(ctx, p, an.G[i], X, Y, s));
  // murs : extérieurs épais, liaisons fines
  const lw = Math.max(2, Math.min(5, s * .07));
  pieces.forEach((p, i) => an.G[i].walls.forEach(wl => {
    if (wl.to >= 0 && wl.to < i) return;
    ctx.beginPath(); ctx.moveTo(X(wl.a[0]), Y(wl.a[1])); ctx.lineTo(X(wl.b[0]), Y(wl.b[1]));
    if (wl.to < 0) { ctx.lineWidth = lw; ctx.strokeStyle = EDGE; ctx.lineCap = 'round'; }
    else { ctx.lineWidth = 1.2; ctx.strokeStyle = SEAM; ctx.lineCap = 'butt'; }
    ctx.stroke();
  }));
  ctx.lineCap = 'butt';
  // vue « Liaisons » : un point par mur plein, vert = liaison pleine, rouge = mur exposé ou deux garnisons collées
  if (o.links) {
    const r = Math.max(3, Math.min(7, s * .085));
    pieces.forEach((p, i) => an.G[i].walls.forEach(wl => {
      if (!wl.full || (wl.to >= 0 && wl.to < i)) return;
      const bad = wl.to < 0 || (PIECES[p.t].over && PIECES[pieces[wl.to].t].over);
      ctx.beginPath(); ctx.arc(X(wl.m[0]), Y(wl.m[1]), r, 0, 2 * PI);
      ctx.fillStyle = bad ? BAD : GOOD; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#141210'; ctx.stroke();
    }));
  }
  // plusieurs pièces sélectionnées : entourées comme une seule, et teintées (une pièce voisine non sélectionnée se distingue)
  if (o.many) o.many.forEach(i => { poly(ctx, an.G[i].v, X, Y); ctx.fillStyle = rgba(ACC, .22); ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = ACC; ctx.stroke(); });
  if (o.hover >= 0 && o.hover !== o.sel && an.G[o.hover]) { poly(ctx, an.G[o.hover].v, X, Y); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(245,240,235,.7)'; ctx.stroke(); }
  if (o.sel >= 0 && an.G[o.sel]) {
    poly(ctx, an.G[o.sel].v, X, Y); ctx.lineWidth = 3.5; ctx.strokeStyle = ACC; ctx.stroke();
    const p = pieces[o.sel], P = PIECES[p.t];
    if (P.fire && o.label) {
      const a = facing(p) * PI / 4 - PI / 2, r = P.fire[1] * s, full = P.fire[2] >= PI - 1e-6, b = full ? -PI / 2 : a;
      const tx = X(p.x) + Math.cos(b) * r, ty = Y(p.y) + Math.sin(b) * r;
      ctx.font = '600 12px Onest, system-ui, sans-serif'; const txt = o.label(p), tw = ctx.measureText(txt).width;
      ctx.fillStyle = 'rgba(18,17,16,.88)'; ctx.beginPath(); ctx.roundRect(tx - tw / 2 - 8, ty - 11, tw + 16, 22, 11); ctx.fill();
      ctx.fillStyle = P.fire[3]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, tx, ty + .5);
    }
  }
  if (o.ghost) {
    const g = geo(o.ghost);
    body(ctx, o.ghost, g, X, Y, s, .55);
    poly(ctx, g.v, X, Y); ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = ACC; ctx.stroke(); ctx.setLineDash([]);
  }
  // numéros des bunkers quand il y en a plusieurs
  if (an.groups.length > 1 && o.numbers !== false) {
    ctx.font = '700 12px Onest, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    an.groups.forEach(g => {
      let bx = Infinity, by = Infinity;
      g.ids.forEach(i => an.G[i].v.forEach(([x, y]) => { if (y < by - 1e-6 || (Math.abs(y - by) < 1e-6 && x < bx)) { by = y; bx = x; } }));
      const x = X(bx), y = Y(by) - 14, on = g.n === o.group;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, 2 * PI); ctx.fillStyle = on ? ACC : '#2f2a26'; ctx.fill();
      ctx.fillStyle = on ? '#1c1512' : '#f5f0eb'; ctx.fillText(String(g.n + 1), x, y + .5);
    });
  }
}
