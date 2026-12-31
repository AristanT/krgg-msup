// Jeux de la guilde : ordre, noms, couleur (css/app.css, .g-<id>), icône et adresse de la page. Une seule liste pour l'accueil, le menu,
// les évènements et les pages admin. Mêmes identifiants et même ordre que JEUX dans Code.gs ; images : img/jeux/<id>.webp (bannières du wiki ; image changée : nouveau nom de cache JEUX dans sw.js).
// Guilde ou serveur, état (ouvert, bientôt, en pause…) et phrase sous le nom : choisis dans l'admin du site, voir reg() plus bas.
import { t } from './i18n.js';

const sv = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
export const GAMES = ['foxhole', 'minecraft', 'wow', 'elite', 'dune', 'eco', 'arma', 'sc', 'gw', 'dofus', 'pz'];
// n : nom, k : nom court (pastilles), s : phrase sous le nom (section chez KRGG), u : adresse (#/u), srv : serveur de jeu (sinon guilde) ; s et srv : au
// départ seulement, l'admin du site peut les changer
export const G = {
  foxhole: { n: 'Foxhole', u: 'foxhole' },
  minecraft: { n: 'Minecraft', s: 'Forever World', u: 'minecraft', srv: 1 },
  wow: { n: 'World of Warcraft', k: 'WoW', s: 'Azeroth Heroes', u: 'wow' },
  elite: { n: 'Elite Dangerous', k: 'Elite', s: 'Pilots Federation', u: 'elite' },
  dune: { n: 'Dune: Awakening', k: 'Dune', s: 'Silent as the sand', u: 'dune' },
  eco: { n: 'ECO', s: 'Drama server', u: 'eco', srv: 1 },
  arma: { n: 'Arma III', s: 'Tactical Operations', u: 'arma' },
  sc: { n: 'Star Citizen', s: 'Verse industrial', u: 'star-citizen' },
  gw: { n: 'Guild Wars 3', s: 'Spirits of Orr', u: 'guild-wars' },
  dofus: { n: 'Dofus', s: 'World of Twelve', u: 'dofus' },
  pz: { n: 'Project Zomboid', k: 'Zomboid', s: 'Knox County', u: 'project-zomboid', srv: 1 }
};
// icônes au trait, comme celles du menu : casque, cube, épée, vaisseau, dunes, feuille, étoile, planète, bouclier, œuf (un dofus), crâne ; drapeau pour toute la guilde
export const GI = {
  foxhole: sv('<path d="M4.5 14.5a7.5 7.5 0 0 1 15 0"/><path d="M2.5 14.5h19M7 18h10M12 7v3"/>'),
  minecraft: sv('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>'),
  wow: sv('<path d="M20 4l-1 4.5-8.5 8.5L7 13.5 15.5 5z"/><path d="m5.5 12.5 6 6M7.5 16.5 4 20"/>'),
  elite: sv('<path d="M12 3.5 19 20l-7-3.5L5 20z"/><path d="M12 10v6.5"/>'),
  dune: sv('<path d="M2.5 18.5c3-5 6-5 9-1.5s6.5 3 10-2.5"/><path d="M2.5 13.5c2.5-3.5 5-4 7.5-2"/><circle cx="17" cy="6.5" r="2.5"/>'),
  eco: sv('<path d="M5.5 18.5C5 10 10.5 5 20 4.5c0 9.5-5 15-14.5 14z"/><path d="M4 20.5c2-5 5-8 9.5-10"/>'),
  arma: sv('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
  sc: sv('<circle cx="12" cy="12" r="5"/><path d="M7.6 14.5C4.5 16.7 2.7 18.5 3.2 19.3c.8 1.3 6-1 11.2-4.6s7.7-7.6 6.9-8.8c-.5-.8-2.8-.2-5.8 1.3"/>'),
  gw: sv('<path d="M12 3.2 19.2 6v5.6c0 4.4-3 7.4-7.2 9.2-4.2-1.8-7.2-4.8-7.2-9.2V6z"/><path d="M12 7v9M9 10h6"/>'),
  dofus: sv('<path d="M12 3c3.6 0 6.8 5.8 6.8 10.6a6.8 6.8 0 0 1-13.6 0C5.2 8.8 8.4 3 12 3z"/><path d="m5.6 11.5 3.2 2.3 3.2-2.3 3.2 2.3 3.2-2.3"/>'),
  pz: sv('<path d="M4.8 11.2a7.2 7.2 0 0 1 14.4 0c0 2.3-.9 3.9-2.4 4.9v2.7a1.4 1.4 0 0 1-1.4 1.4H8.6a1.4 1.4 0 0 1-1.4-1.4v-2.7c-1.5-1-2.4-2.6-2.4-4.9z"/><circle cx="9.3" cy="11.6" r="1.5"/><circle cx="14.7" cy="11.6" r="1.5"/><path d="M10.5 20.2v-2.4M13.5 20.2v-2.4"/>'),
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

/* réglages d'un jeu, choisis dans l'admin du site (user.jeux, donné par le script) : k guilde ou serveur, d phrase sous le nom (null : celle d'ici), et son
   état, pris dans la liste que les admins créent : e identifiant, n nom (null : nom de départ, traduit ici), c couleur, a qui entre, o rang dans la liste.
   Qui entre : on (ceux qui ont le rôle ; les autres le demandent), pause (ceux qui ont le rôle ; personne ne le demande), ferme (les admins seulement, pour
   préparer la page), cache (pareil, et le jeu n'est plus sur l'accueil). Script pas à jour : état déduit de l'accès. */
export const TYPES = ['guilde', 'serveur'];
export const ACCES = ['on', 'pause', 'ferme', 'cache'];
export const COULEURS = ['violet', 'bleu', 'rose', 'rouge', 'orange', 'jaune', 'gris', 'blanc'];
export const ETATS0 = [{ id: 'on', n: null, c: 'violet', a: 'on' }, { id: 'soon', n: null, c: 'gris', a: 'ferme' }, { id: 'pause', n: null, c: 'jaune', a: 'pause' },
  { id: 'off', n: null, c: 'rouge', a: 'ferme' }, { id: 'hid', n: null, c: 'gris', a: 'cache' }];
export function reg(u, g) {
  const x = (u && u.jeux && u.jeux[g]) || {}, z = u && u.games && u.games[g], d = !z || z === 'soon' ? 1 : 0;
  const e = x.e ? { e: x.e, n: x.n, c: x.c, a: x.a, o: x.o } : { e: ETATS0[d].id, ...ETATS0[d], o: d };
  return { ...e, k: x.k || (G[g].srv ? 'serveur' : 'guilde'), d: x.d === undefined || x.d === null ? gsub(g) : String(x.d) };
}
// page ouverte à ceux qui ont le rôle ; autre chose qu'un jeu (toute la guilde) : non
export const ouvert = (u, g) => !!G[g] && ['on', 'pause'].includes(reg(u, g).a);
// jeux montrés sur l'accueil : ouverts, puis en pause, puis fermés ; à accès égal, dans l'ordre des états, puis des jeux
export const visibles = u => GAMES.map((g, i) => ({ g, i, r: reg(u, g) })).filter(x => x.r.a !== 'cache')
  .sort((a, b) => ACCES.indexOf(a.r.a) - ACCES.indexOf(b.r.a) || a.r.o - b.r.o || a.i - b.i).map(x => x.g);

/* accès d'un compte (user.games, donné par le script) : admin, member (page ouverte), wait (Foxhole : grade, attend un admin), asked (rôle demandé),
   refused (demande refusée), no (pas le rôle), soon (page fermée à ce compte, rien à demander : l'état dit pourquoi) */
export const has = (u, g) => !!u && !!u.games && (u.games[g] === 'member' || u.games[g] === 'admin');
export const adminOf = (u, g) => !!u && !!u.games && u.games[g] === 'admin';
export const adminGames = u => GAMES.filter(g => adminOf(u, g));
// script pas à jour (sans games) : Foxhole d'après le rôle, les autres jeux fermés
export function withGames(u) {
  if (!u || u.games) return u;
  return { ...u, site: false, games: Object.fromEntries(GAMES.map(g => [g, g !== 'foxhole' ? 'soon' : u.role === 'admin' || u.role === 'member' ? u.role : 'wait'])) };
}
