// Promotions Foxhole : règles communes au site (js/promotions.js) et au Worker krgg-api (worker/src/promotions.js, salon-prom.js).
// Aucun accès au navigateur ici. Grade = sa place dans la liste, du plus haut au plus bas, comme RANK_IDS du Worker : 0 Foxhole GM,
// 1 Officer FOX, 2 Adjudant-chef … 7 Caporal (membre, accès complet au Discord), 8 1er classe (nouveau), 9 aucun grade.

export const TOP = 2, MEMBRE = 7, NOUVEAU = 8;             // plus haut grade donné par l'outil ; GM et officiers : par un vote, pas ici
// nom du dessin (img/grades/<nom>.svg, emoji k_gr_<nom> du bot), symbole devant le pseudo, nom du grade (le même dans toutes les langues)
export const GR = [['gm', '⁂', 'Foxhole GM'], ['off', '✬', 'Officer FOX'], ['adc', '≣', 'Adjudant-chef'], ['adj', '∷', 'Adjudant'], ['sgc', '≡', 'Sergent-chef'],
  ['sgt', '⊟', 'Sergent'], ['cpc', '◉', 'Caporal-chef'], ['cpl', '◎', 'Caporal'], ['cl1', '⊙', '1er classe']];
export const nomG = r => (GR[r] || ['', '', '?'])[2], symG = r => (GR[r] || ['', ''])[1];
export const nomL = r => `${nomG(r)} ${symG(r)}`.trim();
// grade qui peut monter avec l'outil, et montée permise : toujours vers le haut, jusqu'à Adjudant-chef
export const monte = rank => rank > TOP && rank <= NOUVEAU;
export const peut = (rank, r) => monte(rank) && Number.isInteger(r) && r >= TOP && r < rank;
export const saute = (rank, r) => rank - r - 1;            // grades sautés

// pseudo avec le symbole du nouveau grade : le symbole déjà là est remplacé (devant le nom : anciens symboles et variantes compris), sinon il
// est ajouté devant ; Discord : 32 caractères au plus
const DEBUT = /^([^\p{L}\p{N}]*?)[⁂⁑✬✫✪≣∷≡⊟◉◎⊙◯﹡]/u, DEDANS = /^(.*?)[≣∷≡⊟◉◎⊙]/u;
export function pseudoG(n, r) {
  const s = String(n || '').trim(), m = DEBUT.exec(s) || DEDANS.exec(s);
  return m ? m[1] + symG(r) + s.slice(m[0].length) : [...`${symG(r)} ${s}`].slice(0, 32).join('').trim();
}

/* ---------- annonce de fin de guerre ---------- */
const s = n => n > 1 ? 's' : '';
export const ANN = {
  fr: { title: n => `Promotions de la guerre ${n}`, sub: (p, v) => [p && `${p} membre${s(p)} promu${s(p)}`, v && `${v} nouveau${v > 1 ? 'x' : ''} membre${s(v)}`].filter(Boolean).join(', '),
    msg: n => `La guerre ${n} est finie. Merci à tous ! Voici les promotions décidées par les officiers.`, neuf: 'Nouveaux membres', mine: 'Voir ma fiche', more: 'suite' },
  en: { title: n => `War ${n} promotions`, sub: (p, v) => [p && `${p} member${s(p)} promoted`, v && `${v} new member${s(v)}`].filter(Boolean).join(', '),
    msg: n => `War ${n} is over. Thank you all! Here are the promotions decided by the officers.`, neuf: 'New members', mine: 'My rank', more: 'continued' }
};
// lignes de l'annonce, du plus haut grade au plus bas : gifts = [[pid, grade], …], news = [pid] (Caporaux de la guerre, déjà promus) ;
// { r, ps } ; la dernière réunit les nouveaux membres (Caporal)
export function annLines(gifts, news, nameOf) {
  const cmp = (a, b) => nameOf(a).localeCompare(nameOf(b), 'fr', { sensitivity: 'base', numeric: true }), L = [], haut = new Set(gifts.filter(g => g[1] < MEMBRE).map(g => g[0]));
  for (let r = TOP; r < MEMBRE; r++) { const ps = gifts.filter(g => g[1] === r).map(g => g[0]); if (ps.length) L.push({ r, ps: ps.sort(cmp) }); }
  const ps = [...new Set([...gifts.filter(g => g[1] === MEMBRE).map(g => g[0]), ...news])].filter(p => !haut.has(p));
  return ps.length ? [...L, { r: MEMBRE, ps: ps.sort(cmp) }] : L;
}
// promus et nouveaux membres de ces lignes
export const annCount = L => [L.filter(x => x.r < MEMBRE).reduce((n, x) => n + x.ps.length, 0), L.filter(x => x.r === MEMBRE).reduce((n, x) => n + x.ps.length, 0)];
