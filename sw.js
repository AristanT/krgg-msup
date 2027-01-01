// JEUX : images des jeux, gardées d'une version à l'autre (image changée : nouveau numéro)
const V = 'krgg-shell-v100', TILES = 'krgg-tiles-v1', JEUX = 'krgg-jeux-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/jeux.js', 'js/guilde.js', 'js/api.js', 'js/i18n.js', 'js/config.js', 'js/warapi.js', 'js/tech.js', 'js/bunker.js', 'js/couts.js', 'data/couts.json', 'img/couts.png', 'js/stock.js', 'js/convoi.js', 'img/convoi.png', 'js/todo.js', 'js/intel.js', 'js/intel-detect.js', 'js/commandes.js', 'js/events.js', 'js/confetti.js', 'js/maj.js', 'js/mot.js', 'data/mots.json', 'data/stock.json', 'img/stock.png', 'img/stock-cat/SmallArms.png', 'img/stock-cat/HeavyArms.png', 'img/stock-cat/HeavyAmmo.png', 'img/stock-cat/Utility.png', 'img/stock-cat/Medical.png', 'img/stock-cat/Supplies.png', 'img/stock-cat/Uniforms.png', 'img/stock-cat/Parts.png', 'img/stock-cat/Vehicles.png', 'img/stock-cat/Structures.png', 'img/tech-armes.png', 'js/arbre.js', 'data/tech.json', 'img/tech.png', 'img/msup.png', 'img/supplies.png', 'data/map.json', 'data/tiles.json',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'manifest.webmanifest', 'img/icon-192.png', 'img/krgg-logo-96.webp', 'img/krgg-logo-256.webp', 'fonts/onest-latin-wght-normal.woff2', 'fonts/bricolage-grotesque-latin-wght-normal.woff2',
  'img/types/tunnel.png', 'img/types/bunker.png', 'img/types/relic.png', 'img/types/townhall.png', 'img/types/encampment.png', 'img/types/safehouse.png',
  'js/engine.js', 'js/engcalc.js', 'js/engine-demo.js', 'data/engine.json', 'img/engine.png', 'img/fuel.png', 'img/types/engineroom.png',
  'js/medailles.js', 'js/medcalc.js', 'js/medailles-demo.js', 'data/medailles.json', 'img/medailles/cartes.webp', 'img/medailles/etoiles.webp',
  'js/promotions.js', 'js/promcalc.js', 'js/promotions-demo.js', ...'gm off adc adj sgc sgt cpc cpl cl1'.split(' ').map(n => `img/grades/${n}.svg`),
  ...'bunker corner ramp base rifle mg at how isg obs radar ammo engine fire med hearth shelter found storm intel weather ufort inter'.split(' ').map(n => `img/bunker/${n}.png`)];
// SHELL (code, données, icônes du site) : copié à l'installation de cette version, en contournant le cache HTTP, puis servi depuis le cache
// sans redemander chaque fichier à GitHub (ouverture instantanée). Nouvelle mise en ligne = nouvelle version V = nouvelle copie.
const IN_SHELL = new Set(SHELL.map(u => new URL(u, self.location).pathname));
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![V, TILES, JEUX].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const fixe = u.pathname.includes('/tiles/') ? TILES : u.pathname.includes('/img/jeux/') ? JEUX : '';
  if (fixe) {
    e.respondWith(caches.open(fixe).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  const nav = e.request.mode === 'navigate';
  const put = r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); } return r; };
  // page du site (?demo, retour de Discord…) et fichiers de cette version : depuis le cache
  if ((nav && IN_SHELL.has(u.pathname)) || (!u.search && IN_SHELL.has(u.pathname))) {
    e.respondWith(caches.match(nav ? new URL('./', self.location).href : e.request).then(hit => hit || fetch(e.request).then(put)));
    return;
  }
  // code ou données hors de la liste : réseau d'abord (jamais un vieux fichier mélangé à la nouvelle version)
  if (/\.(js|css|json|html)$/.test(u.pathname) || nav) {
    e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request)));
    return;
  }
  // images et autres : depuis le cache s'il y est, mis à jour en arrière-plan
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(put);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
