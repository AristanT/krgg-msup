// Intel : détection des icônes de renseignement sur une capture de la carte du jeu, dans le navigateur.
// Entrée : pixels de la capture (RGBA) et couleur des icônes ennemies. Sortie, en pixels de la capture :
// zones (pentagones regroupés, contour simplifié + nombre estimé) et icônes seules (7 icônes du menu « Renseignements »).
// Pas de DOM ici : testable sous Node.

// formes des icônes du menu Renseignements du jeu, ramenées sur 24 × 24 (bits, hexadécimal)
const S = 24;
const TPL = {
  bunker: 'fffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffefffffe',
  diamond: '001800003c00007e0000ff0001ff8003ffc007ffe00ffff01ffff83ffffc7ffffeffffffffffff7ffffe3ffffc1ffff80ffff007ffe003ffc001ff8000ff00007e00003c00001800',
  penta: '0fffc01fffe01ffff01ffff01ffff81ffff81ffff87ffff87ffff87ffff87ffffefffffefffffefffffefffffffffffffffffe7ffff80ffff00ffff003ff8000ff00007e00003800',
  chevron: '000000000000000000000000003c00007e0000ff0001ff8003ffc007ffe00ffff01ffff83ffffc7ffffeffffffffffffffc3ffff81ffff00ff000000000000000000000000000000',
  slope: '000000000000000200000700000f80001f80003f80003f00007e0000fe0003ff0007ff8007ffe00ffff01ffff0fffffeffffffffffffffffffffffffffffffffffff000000000000',
  cross: '00fc0000fc0000fc0000fc0000fc0000fc0000fc0000fc0001fc00fffffefffffefffffefffffefffffefffff801fc0000fc0000fc0000fc0000fc0000fc0000fc0000fc0000f800',
  flag: '000000000000000000e00000e00000f80000f80000f80000fc0000fffffeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff000000000000000000',
  dot: '07ffe007ffe01ffff83ffffc3ffffcffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff3ffffc3ffffc1ffff801ff8001ff80',
  tri: '000000001800001800003c00003c00007e00007e0000ff0000ff0001ff8001ff8003ffc007ffe007ffe00ffff00ffff01ffff81ffff83ffffc3ffffc7ffffe7ffffeffffff000000'
};
const BITS = {};
for (const [k, h] of Object.entries(TPL)) {
  const b = new Uint8Array(S * S);
  for (let i = 0; i < h.length; i++) { const n = parseInt(h[i], 16); for (let j = 0; j < 4; j++) b[i * 4 + j] = (n >> (3 - j)) & 1; }
  BITS[k] = b;
}
// icônes affichées seules ; « penta » seulement hors des zones. Les autres formes (point rond = joueurs, triangle) sont ignorées.
export const KINDS = ['bunker', 'diamond', 'penta', 'chevron', 'slope', 'cross', 'flag'];

// couleurs de départ des icônes ennemies dans le jeu ; tolH : écart de teinte accepté (degrés)
export const PRESETS = {
  green: { h: 114, s: 0.13, v: 0.61, tolH: 22 },
  red: { h: 356, s: 0.72, v: 0.75, tolH: 14 }
};

export function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, mx ? d / mx : 0, mx / 255];
}
// couleur prise à la pipette (moyenne 3 × 3 autour du point)
export function sample(img, x, y) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const xx = Math.min(img.width - 1, Math.max(0, Math.round(x) + i)), yy = Math.min(img.height - 1, Math.max(0, Math.round(y) + j)), k = (yy * img.width + xx) * 4;
    r += img.data[k]; g += img.data[k + 1]; b += img.data[k + 2]; n++;
  }
  const [h, s, v] = hsv(r / n, g / n, b / n);
  return { h, s, v, tolH: s < 0.25 ? 22 : 14 };
}

// masque des pixels de la couleur des icônes (tol : 0.5 à 1.5, élargit ou resserre la tolérance)
export function colorMask(img, c, tol = 1) {
  const { width: w, height: h, data } = img, m = new Uint8Array(w * h);
  const th = c.tolH * tol, s0 = Math.max(0.06, c.s * (1 - (c.s < 0.3 ? 0.3 : 0.45) * tol)), s1 = Math.min(1, c.s * (1 + 1.6 * tol) + 0.1);
  const v0 = c.v * (1 - 0.55 * tol), v1 = Math.min(1, c.v * (1 + 0.5 * tol) + 0.1);
  for (let i = 0, k = 0; i < w * h; i++, k += 4) {
    const [hh, ss, vv] = hsv(data[k], data[k + 1], data[k + 2]);
    if (ss < s0 || ss > s1 || vv < v0 || vv > v1) continue;
    let dh = Math.abs(hh - c.h); if (dh > 180) dh = 360 - dh;
    if (dh <= th) m[i] = 1;
  }
  return m;
}

// ouverture 2 × 2 : retire les traits fins (lignes en pointillés, bords d'hexagones)
function open2(m, w, h) {
  const e = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; e[i] = m[i] & m[i + 1] & m[i + w] & m[i + w + 1]; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = e[i] | (x && e[i - 1]) | (y && e[i - w]) | (x && y && e[i - w - 1]); }
  return o;
}
// trous bouchés : ce que le fond n'atteint pas depuis les bords
function fillHoles(m, w, h) {
  const out = new Uint8Array(w * h).fill(1), q = new Int32Array(w * h);
  let qa = 0, qb = 0;
  const push = i => { if (!m[i] && out[i]) { out[i] = 0; q[qb++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qa < qb) {
    const i = q[qa++], x = i % w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w);
  }
  return out;
}
// composantes (8 voisins) : numéro par pixel et statistiques
function label(m, w, h) {
  const lab = new Int32Array(w * h), q = new Int32Array(w * h), comps = [null];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || lab[s]) continue;
    const id = comps.length, c = { id, n: 0, x0: w, y0: h, x1: 0, y1: 0, sx: 0, sy: 0 };
    let qa = 0, qb = 0; q[qb++] = s; lab[s] = id;
    while (qa < qb) {
      const i = q[qa++], x = i % w, y = (i - x) / w;
      c.n++; c.sx += x; c.sy += y;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx; if (m[j] && !lab[j]) { lab[j] = id; q[qb++] = j; }
        }
      }
    }
    c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; c.cx = c.sx / c.n; c.cy = c.sy / c.n;
    comps.push(c);
  }
  return { lab, comps };
}
const median = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

// forme d'une composante ramenée sur 24 × 24 (carré centré, comme les modèles)
function norm(lab, w, c) {
  const m = Math.max(c.w, c.h), ox = c.x0 - (m - c.w) / 2, oy = c.y0 - (m - c.h) / 2, z = new Uint8Array(S * S), st = m / S;
  for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
    const x = Math.floor(ox + (u + 0.5) * st), y = Math.floor(oy + (v + 0.5) * st);
    if (x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && lab[y * w + x] === c.id) z[v * S + u] = 1;
  }
  return z;
}
function iou(a, b) { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; } return u ? i / u : 0; }

// distance (chanfrein 3-4, en pixels) au pixel allumé le plus proche
function dist(m, w, h) {
  const BIG = 1e9, d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = m[i] ? 0 : BIG;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i]; if (!v) continue;
    if (x) v = Math.min(v, d[i - 1] + 3);
    if (y) { v = Math.min(v, d[i - w] + 3); if (x) v = Math.min(v, d[i - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i]; if (!v) continue;
    if (x < w - 1) v = Math.min(v, d[i + 1] + 3);
    if (y < h - 1) { v = Math.min(v, d[i + w] + 3); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4); if (x) v = Math.min(v, d[i + w - 1] + 4); }
    d[i] = v;
  }
  for (let i = 0; i < w * h; i++) d[i] /= 3;
  return d;
}

// contour extérieur d'une région (suivi de Moore), puis simplifié (Douglas-Peucker)
export function trace(lab, w, h, id, c) {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id;
  let sx = -1, sy = c.y0;
  for (let x = c.x0; x <= c.x1; x++) if (at(x, sy)) { sx = x; break; }
  if (sx < 0) return [];
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const pts = [[sx, sy]];
  let x = sx, y = sy, dir = 7, guard = 0;
  do {
    let k = (dir + 6) % 8, found = false;
    for (let t = 0; t < 8; t++, k = (k + 1) % 8) {
      const nx = x + D[k][0], ny = y + D[k][1];
      if (at(nx, ny)) { x = nx; y = ny; dir = k; found = true; break; }
    }
    if (!found) break;
    pts.push([x, y]);
  } while ((x !== sx || y !== sy) && ++guard < 4 * w * h);
  return pts;
}
export function simplify(pts, eps) {
  if (pts.length < 4) return pts;
  // contour fermé (dernier point = premier) : coupé au point le plus éloigné du départ, chaque moitié simplifiée
  const [fx, fy] = pts[0], [lx, ly] = pts[pts.length - 1];
  if (Math.abs(fx - lx) <= 1 && Math.abs(fy - ly) <= 1) {
    let far = 0, fd = -1;
    pts.forEach(([x, y], i) => { const d = (x - fx) ** 2 + (y - fy) ** 2; if (d > fd) { fd = d; far = i; } });
    if (far > 0 && far < pts.length - 1) return [...dp(pts.slice(0, far + 1), eps).slice(0, -1), ...dp(pts.slice(far), eps).slice(0, -1)];
  }
  return dp(pts, eps);
}
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = -1, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((p, i) => keep[i]);
}

// zones à partir d'un masque : fermeture (dilatation r1 puis érosion r2), régions assez grandes, contour simplifié
export function zonesOf(m, w, h, B, minArea) {
  const d1 = dist(m, w, h), D = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) D[i] = d1[i] <= 1.15 * B ? 1 : 0;
  const inv = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) inv[i] = 1 - D[i];
  const d2 = dist(inv, w, h), E = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) E[i] = d2[i] > 0.75 * B ? 1 : 0;
  const F = fillHoles(E, w, h);
  const { lab, comps } = label(F, w, h);
  const out = [];
  for (const c of comps) {
    if (!c || c.n < minArea) continue;
    const p = simplify(trace(lab, w, h, c.id, c), Math.max(1.2, 0.35 * B));
    if (p.length >= 3) out.push({ id: c.id, poly: p, area: c.n });
  }
  return { lab, zones: out };
}

/* Détection complète. img : { width, height, data } ; color : PRESETS.x ou sample() ; tol : tolérance de couleur.
   Retour : B (taille d'une icône en px), zones [{ n, p: [[x, y]…] }], icons [[type, x, y]], counts. */
export function detect(img, color, tol = 1) {
  const { width: w, height: h } = img;
  const raw = colorMask(img, color, tol);
  const m = open2(raw, w, h), filled = fillHoles(m, w, h);
  const { lab, comps } = label(filled, w, h);
  // taille d'une icône : médiane des composantes plausibles
  const sizes = comps.filter(c => c && c.n >= 18 && Math.max(c.w, c.h) <= 40 && Math.max(c.w, c.h) >= 6 && c.n >= 0.45 * c.w * c.h).map(c => Math.max(c.w, c.h));
  const B = Math.max(7, median(sizes) || 10);
  const kind = new Array(comps.length).fill('');
  const pentaAreas = [];
  for (const c of comps) {
    if (!c) continue;
    const big = Math.max(c.w, c.h);
    if (c.n < 0.18 * B * B || big < 0.7 * B) { kind[c.id] = 'dot'; continue; }   // trop petit : joueur, bruit
    if (big > 1.55 * B) { kind[c.id] = 'blob'; continue; }
    const z = norm(lab, w, c);
    const sc = {};
    for (const k in BITS) if (k !== 'dot') sc[k] = iou(z, BITS[k]);   // point rond (joueurs) : écarté par sa taille
    // trou au centre (bunker, losange) : pixels bouchés qui n'étaient pas de la couleur
    let hole = false;
    for (let y = c.y0; y <= c.y1 && !hole; y++) for (let x = c.x0; x <= c.x1; x++) { const i = y * w + x; if (lab[i] === c.id && !m[i]) { hole = true; break; } }
    const ext = c.n / (c.w * c.h), asp = c.w / c.h;
    if (!hole || ext < 0.82 || asp < 0.78 || asp > 1.28) sc.bunker = 0;   // bunker : carré plein avec un trou au centre
    if (!hole || ext > 0.72) sc.diamond = 0;                               // losange : moins plein, avec un point au centre
    if (c.w / c.h < 1.35) sc.chevron *= 0.6;   // le chevron est nettement plus large que haut
    // haut étroit et bas large : triangle (symétrique, ignoré) ou pente (penchée) ; haut large et bas étroit : pentagone
    const rows = new Array(c.h).fill(0);
    let mx = 0;
    for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * w + x] === c.id) { rows[y - c.y0]++; mx += x; }
    const r = (rows[0] + (rows[1] || 0)) / Math.max(1, rows[c.h - 1] + (rows[c.h - 2] || 0)), lean = (mx / c.n - (c.x0 + c.x1) / 2) / c.w;
    if (r > 1.25) { sc.tri = 0; sc.slope = 0; }
    if (r < 0.75) sc.penta = 0;
    const top = Object.keys(sc).sort((a, b) => sc[b] - sc[a])[0];
    // triangle (ignoré) : haut étroit, symétrique, pas plus large que haut, et aucune icône du menu nettement mieux reconnue
    if (r < 0.75 && asp < 1.35 && Math.abs(lean) < 0.06 && !['flag', 'cross', 'bunker', 'diamond'].includes(top)) { kind[c.id] = 'tri'; continue; }
    if (Math.abs(lean) < 0.06) sc.slope *= 0.8;   // la pente penche d'un côté
    let best = 'other', bv = 0.55;
    for (const k in sc) if (sc[k] > bv) { bv = sc[k]; best = k; }
    kind[c.id] = best;
    if (best === 'penta') pentaAreas.push(c.n);
  }
  // zones : pentagones et amas d'icônes collées
  const zm = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const k = kind[lab[i]]; if (m[i] && (k === 'penta' || k === 'blob')) zm[i] = 1; }
  const unit = median(pentaAreas) || 0.75 * B * B;
  const Z = zonesOf(zm, w, h, B, 25 * B * B);
  const per = new Map();
  for (let i = 0; i < w * h; i++) if (zm[i]) { const id = Z.lab[i]; if (id) per.set(id, (per.get(id) || 0) + 1); }
  const zones = Z.zones.map(z => ({ n: Math.max(1, Math.round((per.get(z.id) || 0) / unit)), p: z.poly }));
  const kept = new Set(Z.zones.map(z => z.id));
  const icons = [];
  for (const c of comps) {
    if (!c || !KINDS.includes(kind[c.id])) continue;
    if (kind[c.id] === 'penta' && kept.has(Z.lab[Math.round(c.cy) * w + Math.round(c.cx)])) continue;
    icons.push([kind[c.id], Math.round(c.cx * 10) / 10, Math.round(c.cy * 10) / 10]);
  }
  const counts = {};
  for (const c of comps) if (c) counts[kind[c.id]] = (counts[kind[c.id]] || 0) + 1;
  return { B, unit, zones, icons, counts };
}

/* Réunion de zones venues de plusieurs captures (coordonnées de la carte) : tracées sur une grille de pas « step », puis recontourées.
   zones : [{ n, p, cap }] ; n de chaque zone réunie = le plus grand total d'une même capture à l'intérieur. */
export function unionZones(zones, step) {
  if (zones.length < 2) return zones.map(z => ({ n: z.n, p: z.p }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const z of zones) for (const [x, y] of z.p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 -= 2 * step; y0 -= 2 * step;
  const w = Math.ceil((x1 - x0) / step) + 4, h = Math.ceil((y1 - y0) / step) + 4;
  if (w * h > 16e6) return zones.map(z => ({ n: z.n, p: z.p }));
  const m = new Uint8Array(w * h);
  for (const z of zones) fillPoly(m, w, h, z.p.map(([x, y]) => [(x - x0) / step, (y - y0) / step]));
  const { lab, comps } = label(m, w, h);
  const out = [];
  for (const c of comps) {
    if (!c) continue;
    const p = simplify(trace(lab, w, h, c.id, c), 1.2).map(([x, y]) => [Math.round(x0 + (x + 0.5) * step), Math.round(y0 + (y + 0.5) * step)]);
    if (p.length < 3) continue;
    const byCap = new Map();
    for (const z of zones) {
      const [cx, cy] = centroid(z.p), gx = Math.floor((cx - x0) / step), gy = Math.floor((cy - y0) / step);
      if (gx >= 0 && gy >= 0 && gx < w && gy < h && lab[gy * w + gx] === c.id) byCap.set(z.cap, (byCap.get(z.cap) || 0) + z.n);
    }
    out.push({ n: Math.max(1, ...byCap.values()), p });
  }
  return out;
}
export function centroid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
// remplissage d'un polygone (règle pair-impair), ligne par ligne
function fillPoly(m, w, h, p) {
  let ymin = Infinity, ymax = -Infinity;
  for (const [, y] of p) { ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  for (let y = Math.max(0, Math.floor(ymin)); y <= Math.min(h - 1, Math.ceil(ymax)); y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if ((yi > yc) !== (yj > yc)) xs.push(xi + (yc - yi) * (xj - xi) / (yj - yi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) m[y * w + x] = 1;
  }
}
export function inPoly(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < xi + (y - yi) * (xj - xi) / (yj - yi)) c = !c;
  }
  return c;
}
