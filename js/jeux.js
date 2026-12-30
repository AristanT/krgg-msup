// Jeux de la guilde : ordre, noms, couleur (css/app.css, .g-<id>), icône et adresse de la page. Une seule liste pour l'accueil, le menu,
// les évènements et les pages admin. Mêmes identifiants et même ordre que JEUX dans Code.gs ; images : img/jeux/<id>.webp (bannières du wiki ; image changée : nouveau nom de cache JEUX dans sw.js).
import { t } from './i18n.js';

const sv = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
export const GAMES = ['foxhole', 'minecraft', 'wow', 'elite', 'dune', 'eco', 'arma', 'sc'];
// n : nom, k : nom court (pastilles), s : nom de la section chez KRGG, u : adresse (#/u)
export const G = {
  foxhole: { n: 'Foxhole', u: 'foxhole' },
  minecraft: { n: 'Minecraft', s: 'Forever World', u: 'minecraft' },
  wow: { n: 'World of Warcraft', k: 'WoW', s: 'Azeroth Heroes', u: 'wow' },
  elite: { n: 'Elite Dangerous', k: 'Elite', s: 'Pilots Federation', u: 'elite' },
  dune: { n: 'Dune: Awakening', k: 'Dune', s: 'Silent as the sand', u: 'dune' },
  eco: { n: 'ECO', s: 'Drama server', u: 'eco' },
  arma: { n: 'Arma III', s: 'Tactical Operations', u: 'arma' },
  sc: { n: 'Star Citizen', s: 'Verse industrial', u: 'star-citizen' }
};
// icônes au trait, comme celles du menu : casque, cube, épée, vaisseau, dunes, feuille, étoile, planète ; drapeau pour toute la guilde
export const GI = {
  foxhole: sv('<path d="M4.5 14.5a7.5 7.5 0 0 1 15 0"/><path d="M2.5 14.5h19M7 18h10M12 7v3"/>'),
  minecraft: sv('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>'),
  wow: sv('<path d="M20 4l-1 4.5-8.5 8.5L7 13.5 15.5 5z"/><path d="m5.5 12.5 6 6M7.5 16.5 4 20"/>'),
  elite: sv('<path d="M12 3.5 19 20l-7-3.5L5 20z"/><path d="M12 10v6.5"/>'),
  dune: sv('<path d="M2.5 18.5c3-5 6-5 9-1.5s6.5 3 10-2.5"/><path d="M2.5 13.5c2.5-3.5 5-4 7.5-2"/><circle cx="17" cy="6.5" r="2.5"/>'),
  eco: sv('<path d="M5.5 18.5C5 10 10.5 5 20 4.5c0 9.5-5 15-14.5 14z"/><path d="M4 20.5c2-5 5-8 9.5-10"/>'),
  arma: sv('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
  sc: sv('<circle cx="12" cy="12" r="5"/><path d="M7.6 14.5C4.5 16.7 2.7 18.5 3.2 19.3c.8 1.3 6-1 11.2-4.6s7.7-7.6 6.9-8.8c-.5-.8-2.8-.2-5.8 1.3"/>'),
  guilde: sv('<path d="M5 21V4M5 4.5h13l-2.5 4 2.5 4H5"/>')
};
// identifiant sûr : un jeu connu, sinon toute la guilde
export const gid = g => (G[g] ? g : 'guilde');
export const gname = g => (G[g] ? G[g].n : t('jx.guilde'));
export const gshort = g => (G[g] ? G[g].k || G[g].n : t('jx.guildeS'));
export const gsub = g => (g === 'foxhole' ? t('jx.foxSub') : (G[g] && G[g].s) || '');
export const gimg = g => `img/jeux/${g}.webp`;
export const ghref = g => '#/' + G[g].u;
export const gadmin = g => '#/admin/' + G[g].u;
// jeu d'une adresse (#/wow, #/star-citizen…)
export const gslug = u => GAMES.find(g => G[g].u === u || g === u) || '';

/* accès d'un compte (user.games, donné par le script) : admin, member (page ouverte), wait (Foxhole : grade, attend un admin), asked (rôle demandé),
   refused (demande refusée), no (pas le rôle), soon (page pas encore ouverte) */
export const has = (u, g) => !!u && !!u.games && (u.games[g] === 'member' || u.games[g] === 'admin');
export const adminOf = (u, g) => !!u && !!u.games && u.games[g] === 'admin';
export const adminGames = u => GAMES.filter(g => adminOf(u, g));
// script pas à jour (sans games) : Foxhole d'après le rôle, les autres jeux fermés
export function withGames(u) {
  if (!u || u.games) return u;
  return { ...u, site: false, games: Object.fromEntries(GAMES.map(g => [g, g !== 'foxhole' ? 'soon' : u.role === 'admin' || u.role === 'member' ? u.role : 'wait'])) };
}
