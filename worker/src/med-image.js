// KRGG HOME - image de la commande Discord /médailles (Worker « krgg-api ») : les médailles d'un joueur côte à côte.
// GET /med/<version>-<médailles>.jpg : médailles = un bit par ligne de data/medailles.json (hexadécimal), donc aucun nom ni identifiant
// dans l'adresse, et une même image pour deux joueurs qui ont les mêmes médailles. Gardée pour toujours par Discord et les navigateurs :
// si les icônes changent, augmenter TUILES ici et V dans outils/medailles.py.
//
// Offre gratuite de Cloudflare : 10 ms de calcul par requête, trop peu pour dessiner et encoder une image. Chaque médaille est donc
// déjà encodée en JPEG (img/medailles/tuiles.bin, fait par outils/medailles.py), coupée en morceaux de `pas` blocs de 8 px entre deux
// marques de reprise (RST) : l'encodage repart de zéro après chaque marque, donc les morceaux se collent sans être décodés.
// Mise en page : COLS morceaux de large, bords compris ; une carte prend 4 morceaux, une étoile 6, comme sur le site (rangée après rangée).

import { SITE } from './salon.js';
import MED from '../../data/medailles.json' with { type: 'json' };

export const TUILES = 1;
const COLS = 50;                                           // 48 morceaux de médailles (12 cartes ou 8 étoiles) et un de chaque côté : 800 px
const API = 'https://krgg-api.corentin210698c.workers.dev';
const IDS = MED.m.map(m => m.id);

// adresse de l'image ; vide sans médaille
export function lienImage(ids) {
  const n = ids.reduce((s, m) => { const k = IDS.indexOf(m); return k < 0 ? s : s | (1n << BigInt(k)); }, 0n);
  return n ? `${API}/med/${TUILES}-${n.toString(16)}.jpg` : '';
}

let T = null;                                              // tuiles gardées en mémoire par l'instance du Worker
export function ouvrir(buf) {
  const dv = new DataView(buf), n = dv.getUint32(0, true), u8 = new Uint8Array(buf);
  const o = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + n))), longs = new Uint16Array(buf.slice(4 + n, 4 + n + 2 * o.n));
  let p = 4 + n + 2 * o.n;
  const tete = u8.subarray(p, p += o.tete), vide = u8.subarray(p, p += o.vide), med = new Map();
  let k = 0;
  o.m.forEach(([id, u]) => {
    const parts = [];
    for (let j = 0; j < u * o.rangs; j++) { parts.push(u8.subarray(p, p + longs[k])); p += longs[k++]; }
    med.set(id, { u, parts });
  });
  return { v: o.v, pas: o.pas, rangs: o.rangs, sof: o.sof, tete, vide, med };
}

export function composer(t, ids) {
  const rows = [];
  let row = [], w = 0;
  ids.forEach(id => {
    const m = t.med.get(id);
    if (!m) return;
    if (w + m.u > COLS - 2) { rows.push(row); row = []; w = 0; }
    row.push(m); w += m.u;
  });
  if (row.length) rows.push(row);
  const out = [], bande = () => { for (let c = 0; c < COLS; c++) out.push(t.vide); };
  bande();
  rows.forEach(r => {
    for (let y = 0; y < t.rangs; y++) {
      let c = 1;
      out.push(t.vide);
      r.forEach(m => { for (let j = 0; j < m.u; j++) out.push(m.parts[y * m.u + j]); c += m.u; });
      for (; c < COLS; c++) out.push(t.vide);
    }
  });
  bande();
  const h = (rows.length * t.rangs + 2) * 8, l = COLS * t.pas * 8;
  const size = t.tete.length + out.reduce((s, x) => s + x.length + 2, 0), u8 = new Uint8Array(size);
  u8.set(t.tete, 0);
  u8.set([h >> 8, h & 255, l >> 8, l & 255], t.sof);
  let p = t.tete.length;
  out.forEach((x, i) => { u8.set(x, p); p += x.length; u8[p++] = 0xFF; u8[p++] = i === out.length - 1 ? 0xD9 : 0xD0 + i % 8; });   // RST0 à RST7, puis fin de l'image
  return u8;
}

// GET /med/… : null si l'adresse n'est pas celle d'une image
export async function image(env, path) {
  const x = /^\/med\/(\d+)-([0-9a-f]{1,32})\.jpg$/.exec(path);
  if (!x) return null;
  const n = BigInt('0x' + x[2]), ids = IDS.filter((m, i) => n >> BigInt(i) & 1n);
  if (!ids.length || Number(x[1]) !== TUILES) return new Response('introuvable', { status: 404 });
  if (!T) {
    const r = await fetch(`${env.SITE_URL || SITE}img/medailles/tuiles.bin?v=${TUILES}`);
    if (!r.ok) return new Response('indisponible', { status: 502 });
    T = ouvrir(await r.arrayBuffer());
  }
  return new Response(composer(T, ids), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
}
