/* Scanner tech : lit l'avancement d'une tech Foxhole sur une capture de son carré.
   Le carré se remplit par le bas : partie claire = avancé, partie sombre = restant.
   Une ligne verticale traverse le carré dans sa marge droite ; chaque pixel y est classé avancé, restant ou ignoré. */
export const EDGE = 7;      // ligne par défaut : 7 px du bord droit (comme l'ancien outil)
export const FULL = 99;     // carré plein = 99 %
export const MAX_MP = 40;   // taille d'image max, en mégapixels

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// couleurs [écran, avancé, restant] relevées sur des captures du jeu
const PROFILES = [
  ['research', '#8f8f8f', '#696969'],  // onglet Recherche (déc. 2026)
  ['base', '#585859', '#19191b'],      // améliorations de base (déc. 2026)
  ['research', '#a5a5a5', '#838383'],  // réglages de l'ancien outil, autres luminosités
  ['research', '#868686', '#666666'],
  ['research', '#959595', '#707070']
].map(([kind, d, b]) => ({ kind, d: hex(d), b: hex(b) }));
const NEAR = 28 * 28;  // écart de couleur au carré accepté (seuil de l'ancien outil)
const TIGHT = 16 * 16; // écart accepté une fois les vraies couleurs du carré connues
const GAP = 0.25;      // coût d'un pixel ignoré dans le carré (icône qui croise la ligne)
const BONUS = 2;       // un carré entamé (sombre puis clair) passe devant un carré uni de même taille
const d2 = (r, g, b, p) => (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2;

// décode un fichier image et renvoie ses pixels ; le canvas sert aussi d'aperçu
export async function readImage(file) {
  let src;
  try { src = await createImageBitmap(file); }
  catch (e) {
    src = await new Promise((ok, ko) => {
      const u = URL.createObjectURL(file), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); ok(im); };
      im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('decode')); };
      im.src = u;
    });
  }
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!w || !h || w * h > MAX_MP * 1e6) { if (src.close) src.close(); throw new Error(w && h ? 'big' : 'decode'); }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0);
  if (src.close) src.close();
  return { w, h, data: ctx.getImageData(0, 0, w, h).data, canvas };
}

// mesure le carré le long de la ligne x (en bords de pixels : 0 = bord gauche, w = bord droit)
// entre deux colonnes, la couleur est interpolée (la ligne par défaut passe entre la 7e et la 8e colonne)
export function analyse({ w, h, data }, x) {
  const c = Math.min(Math.max(x - 0.5, 0), w - 1), i0 = Math.floor(c), i1 = Math.min(i0 + 1, w - 1), t = c - i0;
  const col = new Float32Array(h * 3), seen = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    const j0 = (y * w + i0) * 4, j1 = (y * w + i1) * 4, o = y * 3;
    for (let k = 0; k < 3; k++) col[o + k] = data[j0 + k] + (data[j1 + k] - data[j0 + k]) * t;
    seen[y] = data[(t < 0.5 ? j0 : j1) + 3] > 127 ? 1 : 0;  // pixel transparent : ignoré
  }
  const e2 = (y, p) => d2(col[y * 3], col[y * 3 + 1], col[y * 3 + 2], p);
  const map = new Float32Array(h).fill(-1);  // par pixel : -1 ignoré, sinon part avancée (0 à 1)
  const none = { x, p: -1, kind: null, done: 0, total: 0, pct: 0, map };
  // profil : la paire de couleurs qui colle le mieux à toute la ligne (un écart au-delà du seuil compte pour le seuil)
  let p = -1, best = Infinity;
  PROFILES.forEach((q, k) => {
    let fit = 0, n = 0;
    for (let y = 0; y < h; y++) if (seen[y]) { const e = Math.min(e2(y, q.d), e2(y, q.b)); if (e < NEAR) n++; fit += Math.min(e, NEAR); }
    if (n && fit < best) { best = fit; p = k; }
  });
  if (p < 0) return none;
  const { kind } = PROFILES[p];
  // classe chaque pixel : 1 avancé, 0 restant, -1 ignoré.
  // near : au plus près de l'une des deux couleurs ; sinon (2e passage) tout pixel proche du dégradé restant → avancé va à la plus proche
  const classify = (B, D, tol, near) => {
    const cls = new Int8Array(h).fill(-1), v = [0, 1, 2].map(k => D[k] - B[k]), vv = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
    for (let y = 0; y < h; y++) {
      if (!seen[y]) continue;
      const o = y * 3;
      if (near) { const ed = e2(y, D), eb = e2(y, B); if (Math.min(ed, eb) < tol) cls[y] = ed <= eb ? 1 : 0; continue; }
      const f = Math.min(1, Math.max(0, ((col[o] - B[0]) * v[0] + (col[o + 1] - B[1]) * v[1] + (col[o + 2] - B[2]) * v[2]) / vv));
      if (d2(col[o], col[o + 1], col[o + 2], [B[0] + v[0] * f, B[1] + v[1] * f, B[2] + v[2] * f]) < tol) cls[y] = f < 0.5 ? 0 : 1;
    }
    return cls;
  };
  // le carré : la plage [a, z] qui colle le mieux à « restant en haut, avancé en bas », coupée en s (1re ligne avancée).
  // Un pixel ignoré au milieu (icône) coûte peu : il compte avec la partie où il se trouve. Le cadre et le fond restent dehors.
  const square = cls => {
    const pt = (y, ph) => cls[y] < 0 ? -GAP : cls[y] === ph ? 1 : -1;
    let r = -Infinity, rA = 0, dn = -Infinity, dA = 0, dS = 0, top = 0, a = -1, z = -1, s = -1;
    for (let y = 0; y < h; y++) {
      let nd = dn, ndA = dA, ndS = dS;
      // passe de restant à avancé ici (bonus pour une vraie limite : pixel sombre au-dessus, clair ici)
      const sw = r + (y && cls[y - 1] === 0 && cls[y] === 1 ? BONUS : 0);
      if (sw > nd) { nd = sw; ndA = rA; ndS = y; }
      if (0 > nd) { nd = 0; ndA = y; ndS = y; }    // ou le carré commence ici, déjà avancé
      if (0 > r) { r = 0; rA = y; }
      r += pt(y, 0); dn = nd + pt(y, 1); dA = ndA; dS = ndS;
      if (r > top) { top = r; a = rA; z = y; s = y + 1; }
      if (dn > top) { top = dn; a = dA; z = y; s = dS; }
    }
    return a < 0 ? null : { a, z, s, cls };
  };
  // 1er passage : couleurs de référence du profil, tolérance large
  const P = PROFILES[p];
  let q = square(classify(P.b, P.d, NEAR, true));
  if (!q) return none;
  // 2e passage : les vraies couleurs de ce carré (médiane de chaque partie), tolérance serrée.
  // Le cadre, un peu plus sombre que la partie restante, sort alors du carré ; le résultat ne dépend plus de la colonne.
  const med = (from, to, k) => {
    const ys = []; for (let y = from; y < to; y++) if (q.cls[y] === k) ys.push(y);
    return ys.length ? [0, 1, 2].map(c => ys.map(y => col[y * 3 + c]).sort((m, n) => m - n)[ys.length >> 1]) : null;
  };
  let B = med(q.a, q.s, 0), D = med(q.s, q.z + 1, 1);
  if (!B) B = [0, 1, 2].map(k => P.b[k] + D[k] - P.d[k]);  // carré à 0 % ou plein : l'autre couleur suit le même décalage
  if (!D) D = [0, 1, 2].map(k => P.d[k] + B[k] - P.b[k]);
  q = square(classify(B, D, TIGHT, false)) || q;
  // pixels entiers : le jeu dessine la limite au pixel près
  const { a, z, s } = q;
  for (let y = a; y <= z; y++) map[y] = y >= s ? 1 : 0;
  const total = z - a + 1, done = z + 1 - Math.max(s, a);
  return { x, p, kind, done, total, pct: done / total * FULL, map, both: s > a && s <= z };
}

// avis de toutes les colonnes : colonnes regroupées par résultat, du groupe le plus nombreux au moins nombreux
// (seules comptent les colonnes qui traversent un carré). Gardé en cache sur l'image.
export function consensus(img) {
  if (img.cons) return img.cons;
  const groups = new Map();
  for (let x = 0; x < img.w; x++) {
    const r = analyse(img, x + 0.5);
    if (r.total < img.h * 0.5) continue;
    const k = r.done + '/' + r.total;
    if (!groups.has(k)) groups.set(k, { done: r.done, total: r.total, pct: r.pct, both: r.both, cols: [] });
    groups.get(k).cols.push(x);
  }
  return (img.cons = [...groups.values()].filter(g => g.cols.length >= 3).sort((a, b) => b.cols.length - a.cols.length || b.both - a.both));
}
// colonne d'un groupe la plus proche de x
export const nearest = (g, x) => g.cols.reduce((m, v) => Math.abs(v + 0.5 - x) < Math.abs(m + 0.5 - x) ? v : m) + 0.5;

// capture de tout un écran (plusieurs carrés) : on attend que le carré à mesurer soit encadré
export const isBig = img => Math.min(img.w, img.h) > 240;

// découpe la zone encadrée (en pixels de l'image) et la renvoie comme une nouvelle image
export function crop(img, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0, canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img.canvas, x0, y0, w, h, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data, canvas };
}

// lecture d'une nouvelle image : ligne à 7 px du bord si elle traverse un carré entamé et que d'autres colonnes donnent
// le même résultat ; sinon (marge trop large, icône sur la ligne) placée d'office sur le résultat du plus de colonnes.
// ref : le groupe de colonnes retenu, pour signaler une ligne posée à la main qui donne autre chose
export function measure(img) {
  if (isBig(img)) return { x: img.w - EDGE, p: -1, kind: null, done: 0, total: 0, pct: 0, map: new Float32Array(img.h).fill(-1), auto: false, big: true, ref: null };
  const x0 = img.w - EDGE, r = analyse(img, x0), gs = consensus(img);
  const own = gs.find(g => g.done === r.done && g.total === r.total);
  if (own && (r.both && r.total >= img.h * 0.5 || own === gs[0])) return { ...r, auto: false, ref: own };
  if (!gs.length) return { ...r, auto: false, ref: null };
  return { ...analyse(img, nearest(gs[0], x0)), auto: true, ref: gs[0] };
}
