/* Image du bot Discord (commande /stock) : le stock d'un lieu en cases façon inventaire du jeu (icône, nombre, ligne d'objectif).
   Le relais Cloudflare (outils/discord-relay.js) met les données après le # de l'adresse, puis Cloudflare Browser Run photographie #cap
   quand body porte data-ready. Données : { v: 1, l: langue, g: [[clé de l'objet, nombre, objectif], …] } ; t (titre), r (type
   d'hexagone), p (stockpiles) et w (guerre) encore envoyés par le relais, plus lus : image sans en-tête depuis le /stock compact
   (demande d'Ari du 16/12/2026, titre et stockpiles déjà dans le message). Essai sans le bot : bot.html?demo */
const SPRITE = 'img/stock.png';
const CRATE = '<svg viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>';
const TX = {
  fr: { ok: 'Objectif atteint', mid: 'Plus de 50 % de l’objectif', low: 'Moins de 50 %', bad: 'Données illisibles.' },
  en: { ok: 'Goal reached', mid: 'Over 50 % of the goal', low: 'Under 50 %', bad: 'Unreadable data.' },
  zh: { ok: '已达成目标', mid: '超过目标的 50 %', low: '低于 50 %', bad: '数据无法读取。' }
};
const LOC = { fr: 'fr-FR', en: 'en-GB', zh: 'zh-CN' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function demo() {
  return { v: 1, l: 'fr', t: 'Deadlands · Front', r: 'front', p: 3, w: 143, g: [
    ['Cloth:c', 1240, 2000], ['Explosive:c', 85, 0], ['HeavyExplosive:c', 40, 60], ['LightArtilleryAmmo:c', 340, 300], ['HeavyArtilleryAmmo:c', 90, 200],
    ['SoldierSupplies:c', 60, 100], ['RifleW:c', 52, 40], ['RifleAmmo:c', 210, 0], ['Bandages:c', 30, 50], ['TruckW', 8, 0], ['TruckW:c', 4, 0],
    ['FlatbedTruck', 3, 0], ['MaintenanceSupplies:c', 120, 0], ['ShippingContainer', 2, 0]] };
}
function read() {
  if (new URLSearchParams(location.search).has('demo')) return demo();
  const h = location.hash.slice(1);
  if (!h) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(h.replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; }
}
async function catalog() {
  const d = await (await fetch('data/stock.json')).json();
  const list = d.objets.map(([c, cr, g, fac, q, i], ord) => ({ key: cr ? c + ':c' : c, code: c, crate: !!cr, cat: g, i, ord }));
  return { byKey: new Map(list.map(o => [o.key, o])), list, cols: d.colonnes || 16, names: d.noms };
}
// objet du catalogue ; variante absente (ex. véhicule hors caisse) déduite de l'autre, objet inconnu sans icône
function entry(C, key) {
  const o = C.byKey.get(key);
  if (o) return o;
  const crate = key.endsWith(':c'), code = crate ? key.slice(0, -2) : key, base = C.list.find(x => x.code === code);
  return base ? { ...base, key, crate, ord: base.ord + 0.5 } : { key, code, crate, cat: '', i: -1, ord: 1e6 };
}
const big = o => o.cat === 'Vehicles' || o.cat === 'Structures';
const icon = (C, o) => o.i < 0 ? '<span class="sk-i none"></span>'
  : `<span class="sk-i" style="--c:${o.i % C.cols};--r:${Math.floor(o.i / C.cols)};--n:${C.cols}"></span>`;
// colonnes : image plutôt large que haute (lisible une fois réduite dans Discord), entre 8 et 14 cases
const colsFor = n => Math.max(8, Math.min(14, Math.ceil(Math.sqrt(n * 1.7))));

function loaded(src) {
  return new Promise(res => { const im = new Image(); im.onload = im.onerror = () => res(); im.src = src; });
}

async function main() {
  const box = document.getElementById('cap');
  const d = read();
  const L = d && TX[d.l] ? d.l : 'fr', tx = TX[L], nf = v => new Intl.NumberFormat(LOC[L]).format(Math.round(v));
  if (!d || !Array.isArray(d.g)) { box.innerHTML = `<p class="err">${esc(tx.bad)}</p>`; document.body.dataset.ready = '1'; return; }
  document.documentElement.lang = L;
  const C = await catalog();
  const cells = d.g.filter(x => Array.isArray(x) && typeof x[0] === 'string').map(([k, v, g]) => ({ o: entry(C, k), v: Number(v) || 0, g: Number(g) || 0 }))
    .filter(x => x.v > 0 || x.g > 0).sort((a, b) => a.o.ord - b.o.ord);
  const goals = cells.some(x => x.g > 0);
  box.innerHTML = `<div class="bg" style="--cols:${colsFor(cells.length)}">${cells.map(x => {
      const r = x.g ? x.v / x.g : 0, gc = x.g ? (r >= 1 ? 'g-ok' : r >= 0.5 ? 'g-mid' : 'g-low') : '';
      return `<div class="sk-s${x.v ? '' : ' zero'} ${gc}">${icon(C, x.o)}${x.o.crate && big(x.o) ? `<i class="sk-cr">${CRATE}</i>` : ''}<b>${nf(x.v)}</b>${x.g ? `<em class="sk-g"><i style="width:${Math.min(100, r * 100).toFixed(1)}%"></i></em>` : ''}</div>`;
    }).join('')}</div>
    ${goals ? `<p class="bl"><span><i style="background:#a879ff"></i>${esc(tx.ok)}</span><span><i style="background:#f5c518"></i>${esc(tx.mid)}</span><span><i style="background:#f0463a"></i>${esc(tx.low)}</span></p>` : ''}`;
  await Promise.all([loaded(SPRITE), document.fonts ? document.fonts.ready : null]);
  document.body.dataset.ready = '1';
}
main().catch(() => { document.body.dataset.ready = '1'; });
