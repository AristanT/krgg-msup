// Vignettes des messages du bot Discord (img/bot/*.png, 160 px) : type d'hexagone (role-*.png), tout le régiment (role-all.png),
// arbres de tech (tree-*.png). Dessinées avec Chrome (Playwright), à relancer seulement si les icônes du site changent :
//   node outils/icones_bot.mjs [nom…]   (depuis la racine du repo, avec Playwright installé ; sans nom : toutes)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const RI = {
  front: '<path d="M14 17 3.5 6.5v-3h3L17 14M12.5 18.5l6-6M15.5 15.5l4 4M19 21l2-2M10 17 20.5 6.5v-3h-3L7 14M11.5 18.5l-6-6M8.5 15.5l-4 4M5 21l-2-2"/>',
  mid: '<path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6z"/><path d="M5.3 12h13.4"/>',
  back: '<path d="M5 21V10h2.5V7H10v3h4V7h2.5v3H19v11z"/><path d="M10 21v-3.5a2 2 0 0 1 4 0V21"/>',
  farm: '<path d="M4.5 19.5 16.7 7.3"/><path d="M10 4.3Q18.3 5.7 19.7 14"/>'
};
const COL = { front: '240,70,58', mid: '253,140,38', back: '63,167,255', farm: '168,121,255' };
const data = f => 'data:image/' + (f.endsWith('.webp') ? 'webp' : 'png') + ';base64,' + readFileSync(f).toString('base64');
const tile = (rgb, inner) => `<div style="width:160px;height:160px;border-radius:34px;display:grid;place-items:center;
  background:linear-gradient(150deg,rgba(${rgb},.30),rgba(${rgb},.10) 70%),#1d1a18">${inner}</div>`;
const items = {
  ...Object.fromEntries(Object.keys(RI).map(r => ['role-' + r, tile(COL[r], `<svg viewBox="0 0 24 24" width="100" height="100" fill="none" stroke="rgb(${COL[r]})" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${RI[r]}</svg>`)])),
  'role-all': tile('253,140,38', `<img src="${data('img/krgg-logo-256.webp')}" width="124" height="124">`),
  'tree-armes': tile('253,140,38', `<img src="${data('img/tech-armes.png')}" width="104" height="104">`),   // icône du jeu (IconFilterWeaponsStructures)
  'tree-vehicules': tile('63,167,255', `<img src="${data('img/stock-cat/Vehicles.png')}" width="96" height="96">`)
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
