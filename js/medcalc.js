// Médailles Foxhole : règles communes au site (js/medailles.js) et au Worker krgg-api (worker/src/medailles.js, salon-med.js).
// Aucun accès au navigateur ici : D = data/medailles.json (noms, textes et conditions du wiki), passé en paramètre.
//
// data/medailles.json : br = branches [clé, fr, en, zh] ; m = médailles, rangées par branche : id, b (branche), s (nom court), n (nom
// complet), d (texte), c (condition, facultative), k (0 carte, 1 étoile) et x (place dans la planche d'icônes, outils/medailles.py) ;
// rule = médailles qui en demandent d'autres : [[nombre, [parmi]], …]. Textes : [fr, en, zh].

export const LI = { fr: 0, en: 1, zh: 2 };
export const SERVICE = 6;                                  // branche des médailles de service : calculées, jamais proposées
export const NO_RANK = 9;                                  // indice d'une personne sans grade Foxhole
export const MAX_REASON = 200, MAX_TO = 100;               // longueur d'un commentaire, personnes d'une même proposition (un salon vocal)
// grades Foxhole, du plus haut au plus bas (même ordre que DC_RANKS de Code.gs) : nom et couleur, remplacés par ceux de Discord
export const RANKS = [['Foxhole GM', '#f1c40f'], ['Officer FOX', '#3498db'], ['Adjudant-chef', '#a879ff'], ['Adjudant', '#a879ff'], ['Sergent-chef', '#2ecc71'],
  ['Sergent', '#2ecc71'], ['Caporal-chef', '#e67e22'], ['Caporal', '#e74c3c'], ['1er classe', '#95a5a6']];

const maps = new WeakMap();
export function byId(D) {
  let m = maps.get(D);
  if (!m) { m = new Map(D.m.map((x, i) => [x.id, { ...x, i }])); maps.set(D, m); }
  return m;
}
export const canGive = (D, id) => { const m = byId(D).get(String(id)); return !!m && m.b !== SERVICE; };
export const short = (D, id, l) => { const m = byId(D).get(id); return m ? m.s[LI[l] || 0] : id; };

// pseudo Discord sans le symbole du grade ni les décorations autour : « ⁂ Nom | 名字 🪐 » donne « Nom », « ◎ Nom "Surnom" » garde le surnom
export function clean(s) {
  s = String(s || '').trim();
  const n = s.replace(/^[^\p{L}\p{N}[(]+/u, '').replace(/\s+\|.*$/u, '').replace(/[^\p{L}\p{N}\])"'»_.!?\-]+$/u, '').trim();
  return n || s || '?';
}
// première lettre du nom, sans l'étiquette d'un autre régiment : « [ABC] Nom » donne « N »
export const initial = n => (/[\p{L}\p{N}]/u.exec(String(n).replace(/^\[[^\]]*\]\s*/, '')) || ['?'])[0].toUpperCase();

// années pleines dans le régiment, 6 au plus (médailles de service) ; 0 : moins d'un an, ou date inconnue
export function years(joined, now) {
  if (!(joined > 0)) return 0;
  const a = new Date(joined), b = new Date(now);
  let y = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--;
  return Math.max(0, Math.min(6, y));
}
// médailles d'une personne : given = « combattant tankiste combattant » (une par remise) -> [{ id, n }] dans l'ordre de la liste, service comprise
export function own(D, given, joined, now) {
  const n = new Map(), y = years(joined, now);
  String(given || '').split(' ').filter(Boolean).forEach(id => n.set(id, (n.get(id) || 0) + 1));
  if (y) n.set('an' + y, 1);
  return D.m.filter(m => n.has(m.id)).map(m => ({ id: m.id, b: m.b, n: n.get(m.id) }));
}

// ce qui manque pour une médaille qui en demande d'autres : [{ n, of: [ids] }] (n à trouver parmi of) ; vide : rien, ou pas de règle
export function missing(D, id, has) {
  return (D.rule[id] || []).map(([n, ks]) => { const no = ks.filter(k => !has.has(k)); return { n: n - (ks.length - no.length), of: no }; }).filter(x => x.n > 0);
}

/* ---------- annonce de fin de guerre ---------- */
export const ANN = {
  fr: { title: n => `Médailles de la guerre ${n}`, sub: (m, p) => `${m} médaille${m > 1 ? 's' : ''} remise${m > 1 ? 's' : ''} à ${p} joueur${p > 1 ? 's' : ''}`,
    msg: n => `La guerre ${n} est finie. Merci à tous ! Voici les médailles remises par les officiers.`, mine: 'Voir mes médailles', more: 'suite' },
  en: { title: n => `War ${n} medals`, sub: (m, p) => `${m} medal${m > 1 ? 's' : ''} awarded to ${p} player${p > 1 ? 's' : ''}`,
    msg: n => `War ${n} is over. Thank you all! Here are the medals awarded by the officers.`, mine: 'My medals', more: 'continued' }
};
export const MAX_MSG = 600;                                 // message de l'annonce, par langue
// nom d'une médaille dans l'annonce : dans sa langue, ou « Tankiste / Tank » pour les deux
export const annName = (D, id, lg) => { const f = short(D, id, 'fr'), e = short(D, id, 'en'); return lg === 'en' ? e : lg === 'both' && f !== e ? `${f} / ${e}` : f; };
// lignes de l'annonce : gifts = [[pid, id], …] ; par joueur (j) : { p, ms } ; par médaille (m) : { m, ps }.
// Joueurs : le plus de médailles d'abord, puis par nom ; médailles : ordre de la liste
export function annLines(D, gifts, by, nameOf) {
  const idx = byId(D), pos = id => (idx.get(id) || { i: 1e3 }).i, cmp = (a, b) => nameOf(a).localeCompare(nameOf(b), 'fr', { sensitivity: 'base', numeric: true });
  const group = (k, v) => { const m = new Map(); gifts.forEach(g => { const l = m.get(g[k]) || []; if (!l.includes(g[v])) l.push(g[v]); m.set(g[k], l); }); return [...m]; };
  if (by === 'm') return group(1, 0).sort((a, b) => pos(a[0]) - pos(b[0])).map(([m, ps]) => ({ m, ps: ps.sort(cmp) }));
  return group(0, 1).sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0])).map(([p, ms]) => ({ p, ms: ms.sort((a, b) => pos(a) - pos(b)) }));
}
