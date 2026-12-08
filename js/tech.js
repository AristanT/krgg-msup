/* Scanner tech : lit la barre de progression d'une tech Foxhole sur une capture d'écran.
   Une ligne verticale traverse la barre ; chaque pixel y est classé avancé, restant ou ignoré. */
export const EDGE = 7;      // ligne par défaut : 7 px du bord droit (comme l'ancien outil)
export const FULL = 99;     // barre pleine = 99 %
export const MAX_MP = 40;   // taille d'image max, en mégapixels

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const VOID = hex('#4e4e4e');  // fond entre les éléments : ignoré
// couleurs [avancé, restant], une paire par type de tech
const PROFILES = [['#a5a5a5', '#838383'], ['#696a6a', '#272929'], ['#868686', '#666666'], ['#959595', '#707070']]
  .map(([d, b]) => ({ d: hex(d), b: hex(b) }));
// écarts de couleur au carré, mêmes seuils que l'ancien outil
const NEAR_VOID = 15 * 15, NEAR = 28 * 28;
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

// mesure la barre le long de la ligne x (en bords de pixels : 0 = bord gauche, w = bord droit)
// entre deux colonnes, la couleur est interpolée (la ligne par défaut passe entre la 7e et la 8e colonne)
export function analyse({ w, h, data }, x) {
  const c = Math.min(Math.max(x - 0.5, 0), w - 1), i0 = Math.floor(c), i1 = Math.min(i0 + 1, w - 1), t = c - i0;
  const col = new Float32Array(h * 3), keep = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    const j0 = (y * w + i0) * 4, j1 = (y * w + i1) * 4, o = y * 3;
    for (let k = 0; k < 3; k++) col[o + k] = data[j0 + k] + (data[j1 + k] - data[j0 + k]) * t;
    // ni transparent, ni proche du fond « vide »
    keep[y] = data[(t < 0.5 ? j0 : j1) + 3] > 127 && d2(col[o], col[o + 1], col[o + 2], VOID) >= NEAR_VOID ? 1 : 0;
  }
  const e2 = (y, p) => d2(col[y * 3], col[y * 3 + 1], col[y * 3 + 2], p);
  // profil : la paire de couleurs qui colle le mieux à toute la ligne (un écart au-delà du seuil compte pour le seuil)
  let p = -1, best = Infinity;
  PROFILES.forEach((q, k) => {
    let fit = 0, n = 0;
    for (let y = 0; y < h; y++) if (keep[y]) { const e = Math.min(e2(y, q.d), e2(y, q.b)); if (e < NEAR) n++; fit += Math.min(e, NEAR); }
    if (n && fit < best) { best = fit; p = k; }
  });
  const map = new Float32Array(h).fill(-1);  // par pixel : -1 ignoré, sinon part avancée (0 à 1)
  if (p < 0) return { x, p, done: 0, total: 0, pct: 0, map };
  const { d, b } = PROFILES[p], v = [0, 1, 2].map(k => d[k] - b[k]), vv = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
  const cls = new Int8Array(h).fill(-1);    // 1 avancé, 0 restant, -1 ignoré
  for (let y = 0; y < h; y++) if (keep[y]) { const ed = e2(y, d), eb = e2(y, b); if (Math.min(ed, eb) < NEAR) cls[y] = ed <= eb ? 1 : 0; }
  // part avancée d'un pixel : sa couleur ramenée entre restant (0) et avancé (1), avec son écart à ce segment
  const mix = y => {
    const o = y * 3, s = Math.min(1, Math.max(0, ((col[o] - b[0]) * v[0] + (col[o + 1] - b[1]) * v[1] + (col[o + 2] - b[2]) * v[2]) / vv));
    return [s, d2(col[o], col[o + 1], col[o + 2], [b[0] + v[0] * s, b[1] + v[1] * s, b[2] + v[2] * s])];
  };
  let done = 0, total = 0;
  for (let y = 0; y < h; y++) {
    const k = cls[y], up = y ? cls[y - 1] : -1, dn = y < h - 1 ? cls[y + 1] : -1;
    let a = k;
    // là où la barre s'arrête, le pixel compte au prorata de sa couleur : précision plus fine qu'un pixel
    if (k >= 0 && (up === 1 - k || dn === 1 - k)) a = mix(y)[0];
    else if (k < 0 && keep[y] && up >= 0 && dn === 1 - up) { const [s, e] = mix(y); if (e < NEAR) a = s; }
    if (a >= 0) { map[y] = a; total++; done += a; }
  }
  return { x, p, done, total, pct: total ? done / total * FULL : 0, map };
}

// repli : la colonne où la barre est la plus longue (à égalité, la plus proche de la ligne par défaut)
export function findColumn({ w, h, data }) {
  const x0 = w - EDGE;
  let bx = -1, bn = 0;
  for (let x = 0; x < w; x++) {
    const n = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4, r = data[i], g = data[i + 1], bl = data[i + 2];
      if (data[i + 3] < 128 || d2(r, g, bl, VOID) < NEAR_VOID) continue;
      for (let k = 0; k < 4; k++) if (d2(r, g, bl, PROFILES[k].d) < NEAR || d2(r, g, bl, PROFILES[k].b) < NEAR) n[k]++;
    }
    const m = Math.max(...n);
    if (m > bn || (m && m === bn && Math.abs(x + 0.5 - x0) < Math.abs(bx + 0.5 - x0))) { bn = m; bx = x; }
  }
  return bn ? bx + 0.5 : null;
}

// lecture d'une nouvelle image : ligne à 7 px du bord, sinon placée d'office sur la barre
export function measure(img) {
  const r = analyse(img, img.w - EDGE), min = Math.max(4, Math.ceil(img.h * 0.05));
  if (r.total >= min) return { ...r, auto: false };
  const x = findColumn(img), a = x === null ? null : analyse(img, x);
  return a && a.total > r.total ? { ...a, auto: true } : { ...r, auto: false };
}
