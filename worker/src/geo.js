// Ville d'un stockpile : lieu « Major » le plus proche (API Foxhole), comme stockTown_ du script.
// data/map.json du site (centre et taille des hexagones) est inclus dans le Worker ; noms des cartes et lieux de chaque hexagone
// demandés à l'API Foxhole et gardés une semaine dans la table meta (geo:maps, geo:<hexagone>).

import MAP from '../../data/map.json' with { type: 'json' };
import { norm } from './util.js';
import { metaGet, metaPut } from './db.js';

export const WAR_API = 'https://war-service-live.foxholeservices.com/api'; // variable WAR_API du Worker : autre adresse (banc de test)
const WEEK = 7 * 864e5;

async function getJSON(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// noms des hexagones (data/map.json) -> centre, taille et nom de la carte dans l'API Foxhole
export async function geoMeta(env, now) {
  const k = 'geo:maps', c = (await metaGet(env, [k]))[k];
  let api = null;
  if (c && now - c.at <= WEEK) { try { api = JSON.parse(c.v); } catch (e) { api = null; } }
  if (!api) {
    api = {};
    try {
      (await getJSON((env.WAR_API || WAR_API) + '/worldconquest/maps')).forEach(n => { api[String(n).toLowerCase().replace(/hex$/, '')] = n; });
    } catch (err) { console.warn('API Foxhole (liste des cartes) : ' + err); }
    await metaPut(env, k, JSON.stringify(api), now).run();
  }
  const by = {};
  MAP.regions.forEach(r => { by[r.name] = { id: r.id, name: r.name, cx: r.cx, cy: r.cy, api: api[r.id.toLowerCase().replace(/hex$/, '')] || r.id }; });
  return { hexW: MAP.hexW, hexH: MAP.hexH, byName: by };
}

export function region(meta, hex) {
  if (!meta) return null;
  if (meta.byName[hex]) return meta.byName[hex];
  const n = norm(hex);
  const k = Object.keys(meta.byName).filter(name => norm(name) === n)[0];
  return k ? meta.byName[k] : null;
}

// lieux « Major » de l'hexagone, en coordonnées de la carte (zoom 7) ; API muette : nouvel essai dans 1 jour (ou 30 min la première fois)
async function majors(env, reg, meta, now) {
  const k = 'geo:' + reg.id, c = (await metaGet(env, [k]))[k];
  let e = null;
  if (c) { try { e = { at: c.at, m: JSON.parse(c.v) }; } catch (x) { e = null; } }
  if (!e || now - e.at > WEEK) {
    try {
      const d = await getJSON((env.WAR_API || WAR_API) + '/worldconquest/maps/' + reg.api + '/static');
      e = { at: now, m: (d.mapTextItems || []).filter(x => x.mapMarkerType === 'Major' && x.text).map(x =>
        [String(x.text).trim().slice(0, 40), Math.round(reg.cx - meta.hexW / 2 + x.x * meta.hexW), Math.round(reg.cy - meta.hexH / 2 + x.y * meta.hexH)]) };
    } catch (err) {
      console.warn('API Foxhole ' + reg.api + ' : ' + err);
      e = e ? { at: now - 6 * 864e5, m: e.m } : { at: now - WEEK + 18e5, m: [] };
    }
    await metaPut(env, k, JSON.stringify(e.m), e.at).run();
  }
  return (Array.isArray(e.m) ? e.m : []).map(a => ({ t: a[0], x: a[1], y: a[2] }));
}

function nearest(s, list) {
  let best = '', bd = Infinity;
  list.forEach(m => {
    const d = (m.x - s.x) * (m.x - s.x) + (m.y - s.y) * (m.y - s.y);
    if (d < bd) { bd = d; best = m.t; }
  });
  return best;
}

// ville (lieu « Major » le plus proche) d'une position de l'export (x, y de 0 à 1 dans l'hexagone) ; '' si inconnue
export async function town(env, hex, x, y, now, meta) {
  try {
    meta = meta || await geoMeta(env, now);
    const reg = region(meta, hex);
    if (!reg) return '';
    const list = await majors(env, reg, meta, now);
    if (!list.length) return '';
    return nearest({ x: reg.cx - meta.hexW / 2 + x * meta.hexW, y: reg.cy - meta.hexH / 2 + y * meta.hexH }, list);
  } catch (err) {
    console.warn('Stockpiles, ville : ' + err);
    return '';
  }
}

