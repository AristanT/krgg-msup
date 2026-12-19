/* Couche « carte de guerre » : API officielle Foxhole (shard Able), icônes, rendu canvas, export */
export const WAR_API = 'https://war-service-live.foxholeservices.com/api';
export const CATS = ['bases', 'indus', 'logi', 'res', 'def'];
export const PX_PER_M = 2048 / 2184;

// iconType: [fichier, catégorie, fr, en, zh]
const T = {
  5: ['StaticBase1', 'bases', 'Base statique 1', 'Static Base 1', '静态基地 1'],
  6: ['StaticBase2', 'bases', 'Base statique 2', 'Static Base 2', '静态基地 2'],
  7: ['StaticBase3', 'bases', 'Base statique 3', 'Static Base 3', '静态基地 3'],
  8: ['ForwardBase1', 'bases', 'Base avancée', 'Forward Base', '前线基地'],
  11: ['Medical', 'logi', 'Hôpital', 'Hospital', '医院'],
  12: ['Vehicle', 'indus', 'Usine de véhicules', 'Vehicle Factory', '车辆工厂'],
  17: ['Manufacturing', 'indus', 'Raffinerie', 'Refinery', '炼油厂'],
  18: ['Shipyard', 'indus', 'Chantier naval', 'Shipyard', '造船厂'],
  19: ['TechCenter', 'indus', 'Centre d’ingénierie', 'Engineering Center', '工程中心'],
  20: ['Salvage', 'res', 'Champ de ferraille', 'Salvage Field', '废料场'],
  21: ['Components', 'res', 'Champ de composants', 'Component Field', '零件场'],
  22: ['Fuel', 'res', 'Champ de carburant', 'Fuel Field', '燃料场'],
  23: ['Sulfur', 'res', 'Champ de soufre', 'Sulfur Field', '硫磺场'],
  27: ['Keep', 'bases', 'Donjon', 'Keep', '要塞堡'],
  28: ['ObservationTower', 'def', 'Tour d’observation', 'Observation Tower', '瞭望塔'],
  29: ['Fort', 'def', 'Fort', 'Fort', '堡垒'],
  30: ['TroopShip', 'logi', 'Navire de troupes', 'Troop Ship', '运兵船'],
  32: ['SulfurMine', 'res', 'Mine de soufre', 'Sulfur Mine', '硫磺矿'],
  33: ['StorageFacility', 'logi', 'Dépôt', 'Storage Depot', '仓库'],
  34: ['Factory', 'indus', 'Usine', 'Factory', '工厂'],
  35: ['Safehouse', 'bases', 'Safe house', 'Safe House', '安全屋'],
  36: ['AmmoFactory', 'indus', 'Usine de munitions', 'Ammo Factory', '弹药厂'],
  37: ['RocketSite', 'def', 'Site de lancement', 'Rocket Site', '火箭发射场'],
  38: ['SalvageMine', 'res', 'Mine de ferraille', 'Salvage Mine', '废料矿'],
  39: ['ConstructionYard', 'indus', 'Chantier de construction', 'Construction Yard', '建造场'],
  40: ['ComponentMine', 'res', 'Mine de composants', 'Component Mine', '零件矿'],
  41: ['OilWell', 'res', 'Puits de pétrole', 'Oil Well', '油井'],
  45: ['RelicBase', 'bases', 'Base relique', 'Relic Base', '遗迹基地'],
  46: ['RelicBase', 'bases', 'Base relique', 'Relic Base', '遗迹基地'],
  47: ['RelicBase', 'bases', 'Base relique', 'Relic Base', '遗迹基地'],
  51: ['MassProductionFactory', 'indus', 'Usine de production de masse', 'Mass Production Factory', '大规模生产工厂'],
  52: ['Seaport', 'logi', 'Port maritime', 'Seaport', '海港'],
  53: ['CoastalGun', 'def', 'Canon côtier', 'Coastal Gun', '海岸炮'],
  54: ['SoulFactory', 'indus', 'Usine d’âmes', 'Soul Factory', '灵魂工厂'],
  56: ['TownBaseTier1', 'bases', 'Hôtel de ville (niv. 1)', 'Town Hall (T1)', '市政厅（T1）'],
  57: ['TownBaseTier2', 'bases', 'Hôtel de ville (niv. 2)', 'Town Hall (T2)', '市政厅（T2）'],
  58: ['TownBaseTier3', 'bases', 'Hôtel de ville (niv. 3)', 'Town Hall (T3)', '市政厅（T3）'],
  59: ['StormCannon', 'def', 'Canon tempête', 'Storm Cannon', '风暴炮'],
  60: ['IntelCenter', 'def', 'Centre de renseignement', 'Intel Center', '情报中心'],
  61: ['Coal', 'res', 'Champ de charbon', 'Coal Field', '煤炭场'],
  62: ['OilWell', 'res', 'Champ de pétrole', 'Oil Field', '油田'],
  70: ['RocketTarget', 'def', 'Cible de fusée', 'Rocket Target', '火箭目标'],
  71: ['RocketGroundZero', 'def', 'Point d’impact de fusée', 'Rocket Ground Zero', '火箭着弹点'],
  72: ['RocketSiteWithRocket', 'def', 'Site de lancement armé', 'Rocket Site With Rocket', '已装填火箭发射场'],
  75: ['FacilityMineOilRig', 'res', 'Plateforme pétrolière', 'Oil Rig', '石油钻井平台'],
  83: ['ObservationTower', 'def', 'Station météo', 'Weather Station', '气象站'],
  84: ['MortarHouse', 'def', 'Maison à mortier', 'Mortar House', '迫击炮屋'],
  88: ['AircraftDepot', 'logi', 'Dépôt aérien', 'Aircraft Depot', '飞机仓库'],
  89: ['AircraftFactory', 'indus', 'Usine aéronautique', 'Aircraft Factory', '飞机工厂'],
  90: ['AircraftRadar', 'def', 'Radar aérien', 'Aircraft Radar', '防空雷达'],
  91: ['AircraftRunwayT1', 'logi', 'Piste (T1)', 'Runway (T1)', '跑道（T1）'],
  92: ['AircraftRunwayT2', 'logi', 'Piste (T2)', 'Runway (T2)', '跑道（T2）']
};
const GROUP = { 5: 'static', 6: 'static', 7: 'static', 45: 'relic', 46: 'relic', 47: 'relic', 56: 'town', 57: 'town', 58: 'town', 37: 'rocket', 72: 'rocket' };
// bâtiments de l'API où les membres peuvent suivre les MSUP (type de structure correspondant)
const LINK = { 35: 'safehouse', 45: 'relic', 46: 'relic', 47: 'relic', 56: 'townhall', 57: 'townhall', 58: 'townhall' };
const TEAM_RGB = { WARDENS: [64, 128, 204], COLONIALS: [112, 160, 96] };
const LI = { fr: 2, en: 3, zh: 4 };

export const known = t => !!T[t];
export const catOf = t => T[t][1];
export const nameOf = (t, lang) => T[t] ? T[t][LI[lang] || 2] : String(t);
export const iconFile = t => `img/api/${T[t][0]}.png`;
export const linkType = t => LINK[t] || null;

const norm = s => String(s).toLowerCase().replace(/hex$/, '');
async function getJSON(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error('war_api_' + r.status);
  return r.json();
}
// numéro de la guerre : entier seulement (donnée d'un autre site, affichée dans la page Admin) ; autre chose : comme si l'API ne répondait pas
export async function warNumber() {
  const n = Number((await getJSON(WAR_API + '/worldconquest/war')).warNumber);
  if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new Error('war_api');
  return n;
}

export async function loadItems(meta) {
  const regions = {};
  meta.regions.forEach(r => { regions[norm(r.id)] = r; });
  const maps = await getJSON(WAR_API + '/worldconquest/maps');
  const res = await Promise.allSettled(maps.map(m => getJSON(`${WAR_API}/worldconquest/maps/${m}/dynamic/public`).then(d => [m, d])));
  const out = [];
  let failed = 0;
  for (const r of res) {
    if (r.status !== 'fulfilled') { failed++; continue; }
    const [m, d] = r.value, reg = regions[norm(m)];
    if (!reg || !d || !d.mapItems) continue;
    for (const it of d.mapItems) {
      if (!T[it.iconType]) continue;
      out.push({
        t: it.iconType, team: it.teamId, f: it.flags || 0, region: reg.name, map: m, nx: it.x, ny: it.y,
        x: reg.cx - meta.hexW / 2 + it.x * meta.hexW, y: reg.cy - meta.hexH / 2 + it.y * meta.hexH,
        key: `${reg.id}|${GROUP[it.iconType] || it.iconType}|${it.x.toFixed(4)}|${it.y.toFixed(4)}`
      });
    }
  }
  if (!out.length && failed) throw new Error('war_api');
  return out;
}

// nom du lieu le plus proche (données statiques de la région, chargées une fois à la demande)
const statics = {};
export async function placeName(it) {
  if (!it || !it.map) return null;
  if (!statics[it.map]) statics[it.map] = getJSON(`${WAR_API}/worldconquest/maps/${it.map}/static`).then(d => (d && d.mapTextItems) || []).catch(() => { delete statics[it.map]; return []; });
  const list = await statics[it.map];
  let best = null, bd = Infinity, major = null, md = Infinity;
  for (const x of list) {
    const d = (x.x - it.nx) ** 2 + (x.y - it.ny) ** 2;
    if (d < bd) { bd = d; best = x; }
    if (x.mapMarkerType === 'Major' && d < md) { md = d; major = x; }
  }
  const pick = major && md < .012 ? major : best && bd < .04 ? best : null;
  return pick && pick.text ? String(pick.text).trim().slice(0, 60) : null;
}

// ville (lieu « Major ») la plus proche d'un point de l'hexagone, comme le script Google pour les stockpiles
export async function majorName(map, nx, ny, meta) {
  if (!statics[map]) statics[map] = getJSON(`${WAR_API}/worldconquest/maps/${map}/static`).then(d => (d && d.mapTextItems) || []).catch(() => { delete statics[map]; return []; });
  const list = await statics[map];
  let best = null, bd = Infinity;
  for (const x of list) {
    if (x.mapMarkerType !== 'Major' || !x.text) continue;
    const d = ((x.x - nx) * meta.hexW) ** 2 + ((x.y - ny) * meta.hexH) ** 2;
    if (d < bd) { bd = d; best = x; }
  }
  return best ? String(best.text).trim().slice(0, 40) : null;
}

// noms de lieux de toute la carte (villes, lieux-dits) pour la recherche ; gardés une semaine pour une même guerre
const PLACES = 'krgg.places.v1';
export async function loadPlaces(meta) {
  let war = 0;
  try { war = await warNumber(); } catch (e) { /* hors ligne : le cache suffit */ }
  try {
    const c = JSON.parse(localStorage.getItem(PLACES));
    if (c && Array.isArray(c.list) && c.list.length && (!war || c.war === war) && Date.now() - c.at < 7 * 864e5) return c.list;
  } catch (e) { /* cache illisible */ }
  const regions = {};
  meta.regions.forEach(r => { regions[norm(r.id)] = r; });
  const maps = await getJSON(WAR_API + '/worldconquest/maps');
  const res = await Promise.allSettled(maps.map(m => {
    if (!statics[m]) statics[m] = getJSON(`${WAR_API}/worldconquest/maps/${m}/static`).then(d => (d && d.mapTextItems) || []).catch(e => { delete statics[m]; throw e; });
    return statics[m].then(list => [m, list]);
  }));
  const out = [];
  for (const r of res) {
    if (r.status !== 'fulfilled') continue;
    const [m, list] = r.value, reg = regions[norm(m)];
    if (!reg) continue;
    for (const x of list) {
      if (!x.text) continue;
      out.push({ n: String(x.text).trim(), r: reg.name, M: x.mapMarkerType === 'Major' ? 1 : 0,
        x: Math.round(reg.cx - meta.hexW / 2 + x.x * meta.hexW), y: Math.round(reg.cy - meta.hexH / 2 + x.y * meta.hexH) });
    }
  }
  if (out.length) try { localStorage.setItem(PLACES, JSON.stringify({ war, at: Date.now(), list: out })); } catch (e) { /* stockage plein */ }
  return out;
}

/* ---------- images ---------- */
const imgs = {};
const tinted = new Map();
function loadImg(src) {
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
}
export async function loadIcons() {
  const files = [...new Set(Object.values(T).map(v => v[0]))];
  await Promise.all(files.map(async f => { imgs[f] = await loadImg(`img/api/${f}.png`); }));
  imgs.__sup = await loadImg('img/supplies.png');
}
function tint(t, team) {
  const f = T[t][0], k = f + '|' + team;
  if (tinted.has(k)) return tinted.get(k);
  const im = imgs[f], c = document.createElement('canvas');
  c.width = im.width; c.height = im.height;
  const g = c.getContext('2d');
  g.drawImage(im, 0, 0);
  const col = TEAM_RGB[team];
  if (col) {
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { p[i] = p[i] * col[0] / 255; p[i + 1] = p[i + 1] * col[1] / 255; p[i + 2] = p[i + 2] * col[2] / 255; }
    g.putImageData(d, 0, 0);
  }
  tinted.set(k, c);
  return c;
}
// pastille « réserve de MSUP » : caisse de ravitaillement sur disque sombre cerclé d'orange
function supBadge() {
  if (tinted.has('__sup')) return tinted.get('__sup');
  const c = document.createElement('canvas'), s = 64;
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2);
  g.fillStyle = '#16181b'; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#fd8c26'; g.stroke();
  g.drawImage(imgs.__sup, s * .17, s * .17, s * .66, s * .66);
  tinted.set('__sup', c);
  return c;
}
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
export const iconSize = z => Math.max(12, Math.min(24, 12 + (z - 2) * 4));

/* ---------- calque canvas (rapide même avec ~2 000 icônes) ---------- */
export function makeLayer(maxZoom, src) {
  const Layer = L.GridLayer.extend({
    createTile(c) {
      const sz = this.getTileSize(), dpr = Math.min(2, window.devicePixelRatio || 1), cv = document.createElement('canvas');
      cv.width = sz.x * dpr; cv.height = sz.y * dpr;
      const g = cv.getContext('2d');
      g.scale(dpr, dpr);
      const k = Math.pow(2, maxZoom - c.z), S = iconSize(c.z), pad = S * k;
      const x0 = c.x * sz.x * k, y0 = c.y * sz.y * k, x1 = x0 + sz.x * k, y1 = y0 + sz.y * k;
      for (const it of src.items()) {
        if (it.x < x0 - pad || it.x > x1 + pad || it.y < y0 - pad || it.y > y1 + pad || !src.visible(it)) continue;
        const px = (it.x - x0) / k, py = (it.y - y0) / k, m = src.mark(it);
        if (m && m.color) {
          g.beginPath(); g.arc(px, py, S * .78, 0, Math.PI * 2);
          g.fillStyle = rgba(m.color, .3); g.fill();
          g.lineWidth = 3; g.strokeStyle = m.color; g.stroke();
        }
        g.globalAlpha = it.f & 0x10 ? .45 : 1;
        g.drawImage(tint(it.t, it.team), px - S / 2, py - S / 2, S, S);
        g.globalAlpha = 1;
        if (m && m.reserve) g.drawImage(supBadge(), px + S * .08, py - S * 1.02, S * .82, S * .82);
      }
      return cv;
    }
  });
  return new Layer({ pane: 'overlayPane', zIndex: 3, updateWhenZooming: false });
}

export function hitTest(items, visible, wx, wy, thr) {
  let best = null, bd = thr * thr;
  for (const it of items) {
    if (!visible(it)) continue;
    const d = (it.x - wx) ** 2 + (it.y - wy) ** 2;
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

/* ---------- export haute résolution pour le wiki ---------- */
export async function exportImage(meta, tiles, items, z, progress) {
  const k = Math.pow(2, meta.maxZoom - z), W = Math.ceil(meta.width / k), H = Math.ceil(meta.height / k);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#1b1d21'; g.fillRect(0, 0, W, H);
  const list = [];
  for (const [x, ys] of Object.entries(tiles[z] || {})) for (const y of ys) list.push([+x, y]);
  const total = list.length || 1;
  let done = 0;
  const worker = async () => {
    while (list.length) {
      const [x, y] = list.pop();
      for (let n = 0; n < 3; n++) {
        try { g.drawImage(await loadImg(`tiles/${z}/${x}/${y}.webp`), x * 256, y * 256); break; } catch (e) { await new Promise(r => setTimeout(r, 400)); }
      }
      progress(++done / total);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const S = meta.hexW / k * .026;
  for (const it of items) {
    g.globalAlpha = it.f & 0x10 ? .5 : 1;
    g.drawImage(imgs[T[it.t][0]], it.x / k - S / 2, it.y / k - S / 2, S, S);
  }
  g.globalAlpha = 1;
  return new Promise((ok, ko) => cv.toBlob(b => (b ? ok(b) : ko(new Error('export'))), 'image/jpeg', .92));
}
