// Vignettes des messages du bot Discord (img/bot/*.png, 160 px) : type d'hexagone (role-*.png), tout le régiment (role-all.png),
// arbres de tech (tree-*.png), icônes de /home (tool-*.png : menu du site) et de /wiki (wiki-*.png), traits orange sans fond. Dessinées avec Chrome (Playwright), à relancer seulement si les icônes du site changent :
//   node outils/icones_bot.mjs [nom…]   (depuis la racine du repo, avec Playwright installé ; sans nom : toutes)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const RI = {
  front: '<path d="M14 17 3.5 6.5v-3h3L17 14M12.5 18.5l6-6M15.5 15.5l4 4M19 21l2-2M10 17 20.5 6.5v-3h-3L7 14M11.5 18.5l-6-6M8.5 15.5l-4 4M5 21l-2-2"/>',
  mid: '<path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6z"/><path d="M5.3 12h13.4"/>',
  back: '<path d="M5 21V10h2.5V7H10v3h4V7h2.5v3H19v11z"/><path d="M10 21v-3.5a2 2 0 0 1 4 0V21"/>',
  farm: '<path d="M4.5 19.5 16.7 7.3"/><path d="M10 4.3Q18.3 5.7 19.7 14"/>'
};
const TI = {   // /home : icônes du menu du site (js/app.js) ; /wiki : livre du menu, grades, boussole, calculatrice (Coûts de production), drapeau
  'tool-map': '<path d="M9 4 3.5 6.5v13L9 17l6 3 5.5-2.5v-13L15 7z"/><path d="M9 4v13M15 7v13"/>',
  'tool-stock': '<path d="M3 10 12 5l9 5"/><path d="M5 9.5V20h14V9.5"/><rect x="8" y="13" width="4" height="4" rx=".6"/><rect x="12" y="13" width="4" height="4" rx=".6"/><rect x="10" y="9.5" width="4" height="3.5" rx=".6"/>',
  'tool-todo': '<path d="m3.5 6.5 1.6 1.6L8 5.2M3.5 12.5l1.6 1.6L8 11.2M3.5 18.5l1.6 1.6L8 17.2M11 6.8h9.5M11 12.8h9.5M11 18.8h9.5"/>',
  'tool-order': '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
  'tool-tech': '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="9.5" y="7" width="5" height="10" rx="1.2"/><path d="M9.5 12.5h5"/>',
  'tool-events': '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><rect x="7.5" y="13" width="3.5" height="3.5" rx=".8"/>',
  'wiki-book': '<path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5V20"/>',
  'wiki-formation': '<path d="M6 8.5 12 5l6 3.5M6 13.5 12 10l6 3.5M6 18.5 12 15l6 3.5"/>',
  'wiki-jeu': '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  'wiki-calcul': '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.6 11.5h.01M12 11.5h.01M15.4 11.5h.01M8.6 15h.01M12 15h.01M15.4 15h.01M8.6 18h.01M12 18h3.4"/>',
  'wiki-histoire': '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'
};
const bare = inner => `<div style="width:160px;height:160px;display:grid;place-items:center"><svg viewBox="0 0 24 24" width="136" height="136" fill="none"
  stroke="rgb(253,140,38)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${inner}</svg></div>`;
const COL = { front: '240,70,58', mid: '253,140,38', back: '63,167,255', farm: '168,121,255' };
const data = f => 'data:image/' + (f.endsWith('.webp') ? 'webp' : 'png') + ';base64,' + readFileSync(f).toString('base64');
const tile = (rgb, inner) => `<div style="width:160px;height:160px;border-radius:34px;display:grid;place-items:center;
  background:linear-gradient(150deg,rgba(${rgb},.30),rgba(${rgb},.10) 70%),#1d1a18">${inner}</div>`;
const items = {
  ...Object.fromEntries(Object.keys(RI).map(r => ['role-' + r, tile(COL[r], `<svg viewBox="0 0 24 24" width="100" height="100" fill="none" stroke="rgb(${COL[r]})" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${RI[r]}</svg>`)])),
  'role-all': tile('253,140,38', `<img src="${data('img/krgg-logo-256.webp')}" width="124" height="124">`),
  'tree-armes': tile('253,140,38', `<img src="${data('img/tech-armes.png')}" width="104" height="104">`),   // icône du jeu (IconFilterWeaponsStructures)
  'tree-vehicules': tile('63,167,255', `<img src="${data('img/stock-cat/Vehicles.png')}" width="96" height="96">`),
  ...Object.fromEntries(Object.entries(TI).map(([n, svg]) => [n, bare(svg)]))
};
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 200, height: 200 } });
const only = process.argv.slice(2);
for (const [name, html] of Object.entries(items).filter(([n]) => !only.length || only.includes(n))) {
  await p.setContent(`<body style="margin:0;background:transparent">${html}</body>`);
  await p.waitForTimeout(50);
  writeFileSync(`img/bot/${name}.png`, await p.locator('body > div').screenshot({ omitBackground: true }));
  console.log('img/bot/' + name + '.png');
}
await b.close();
