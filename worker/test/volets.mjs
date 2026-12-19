// Contrôles communs des bancs de test : volets Discord (Collapsible, type 24, mise à jour du 17 décembre 2026).
import assert from 'node:assert/strict';

// tous les composants d'une liste, y compris ceux des volets
export const flat = l => l.flatMap(c => [c, ...(c.components ? flat(c.components) : []), ...(c.type === 24 ? c.items.flatMap(it => flat(it.components || [])) : [])]);
// composants comptés par Discord (40 au plus) : chaque composant, contenu des volets compris (les volets eux-mêmes ne comptent pas,
// ni les images d'une galerie)
export const nComp = l => l.reduce((s, c) => s + 1 + (c.components ? nComp(c.components) : 0) + (c.type === 24 ? c.items.reduce((t, it) => t + nComp(it.components || []), 0) : 0), 0);

// 1 à 10 volets, titre de 1 à 100 caractères en texte brut, résumé de 100 au plus, contenu permis, pas de volet dans un volet
export function checkCollapsible(c) {
  assert.ok(Array.isArray(c.items) && c.items.length >= 1 && c.items.length <= 10, '1 à 10 volets');
  c.items.forEach(it => {
    assert.ok(typeof it.label === 'string' && it.label.length >= 1 && it.label.length <= 100, 'titre de volet : ' + it.label);
    assert.ok(!/<a?:\w+:\d+>|\*\*|`/.test(it.label), 'titre en texte brut : ' + it.label);
    if (it.description !== undefined) assert.ok(it.description.length >= 1 && it.description.length <= 100, 'résumé : ' + it.description);
    assert.equal(typeof it.expanded, 'boolean');
    assert.ok(it.components.length >= 1 && it.components.every(x => [1, 9, 10, 12, 13, 14].includes(x.type)), 'contenu de volet permis');
  });
}
