// Carte Engine Room : calculs communs au site (js/engine.js) et au Worker krgg-api (worker/src/engine.js, salon Discord).
// Aucun accès au navigateur ici : D = data/engine.json (valeurs du jeu, outils/extraire_engine.py), passé en paramètre.
//
// Jeu (1.68.20.2) : l'Engine Room fait 1 Reserve Power (RP) toutes les 144 s avec 0,5 L de diesel ou d'essence, 1 charbon
// ou 0,1 MW du réseau électrique (ligne électrique). Réservoir : 100 L par carburant ; commande de charbon : 200 au plus.
// Consommation (par minute) : bunker d'observation et bunker radar 0,01 RP, projecteur d'une garnison 0,001 RP quand la
// visibilité est réduite (nuit : NIGHT du temps), salle anti-incendie 0,125 RP seulement quand elle arrose (pas comptée) ;
// superstructures : RP par tir et par degré de rotation (tirs et degrés par jour saisis par les membres).
// Saisie : niveau actuel du réservoir (L ou charbon) ; les bidons du stockpile de l'Engine Room ne vont pas seuls dans le
// réservoir (réponse d'Ari, 18 décembre 2026) : pas comptés.

export const NIGHT = 0.5;   // part du temps où les projecteurs consomment (nuit, mauvais temps), comme le wiki (0,72 RP par jour)
// seuils de l'état (heures restantes), plus courts que les MSUP (choix laissé à Claude par Ari, 18 décembre 2026) :
// rouge < 8 h, orange < 12 h, vert < 24 h, foncé 24 h à 5 jours, or au-delà (conso renseignée) ; ovale bleu de 3 à 5 jours
export const TH = { red: 8, orange: 12, green: 24, gold: 120, long: 72 };
export const FUELS = ['diesel', 'petrol', 'coal', 'grid'];
export const SUPS = ['storm', 'ic', 'ws', 'sc3'];
export const GROUPS = ['obs', 'radar', 'gar', 'fire'];
export const MAX_COUNT = 99, MAX_SHOTS = 500, MAX_DEG = 36000, MAX_MANUAL = 1000;

const fuelOf = (D, f) => (D && D.er && D.er.fuels && D.er.fuels[f]) || null;
// carburant pour 1 RP (0,5 L ou 1 charbon) ; ligne électrique : 0 (pas de réservoir)
export function perRp(D, fuel) { const f = fuelOf(D, fuel); return fuel === 'grid' || !f ? 0 : Number(f.q) || 0; }
// réservoir plein : 100 L ou 200 charbon (bouton « Plein »)
export function capOf(D, fuel) { const f = fuelOf(D, fuel); return fuel === 'grid' || !f ? 0 : Number(f.max) || 0; }
// production d'une Engine Room : RP par heure (3600 / 144 = 25)
export function prodMax(D) { const t = Number(D && D.er && D.er.t) || 144; return 3600 / t; }
export const unitOf = fuel => fuel === 'coal' ? 'coal' : fuel === 'grid' ? '' : 'L';

// contenu alimenté, nettoyé : { obs, radar, gar, fire, s: { storm: [tirs par jour, degrés par jour], ... } }
export function cleanLoad(l) {
  const o = {}, n = (v, max) => { const x = Math.round(Number(v) || 0); return x > 0 ? Math.min(max, x) : 0; };
  l = l && typeof l === 'object' ? l : {};
  GROUPS.forEach(k => { const v = n(l[k], MAX_COUNT); if (v) o[k] = v; });
  const s = {};
  SUPS.forEach(k => { const a = Array.isArray(l.s && l.s[k]) ? l.s[k] : []; const t = n(a[0], MAX_SHOTS), d = n(a[1], MAX_DEG); if (t || d) s[k] = [t, d]; });
  if (Object.keys(s).length) o.s = s;
  return o;
}

// RP par heure d'après ce que l'Engine Room alimente (valeurs du jeu) ; détail par ligne pour la fiche
export function calc(D, load) {
  const l = cleanLoad(load), rows = [];
  let rp = 0;
  (D && D.conso || []).forEach(g => {
    const n = l[g.k] || 0;
    if (!n) return;
    const h = g.evt ? 0 : n * (Number(g.pm) || 0) * 60 * (g.nuit ? NIGHT : 1);
    rows.push({ k: g.k, n, rp: h });
    rp += h;
  });
  (D && D.super || []).forEach(s => {
    const a = l.s && l.s[s.k];
    if (!a) return;
    const h = (a[0] * (Number(s.tir) || 0) + a[1] * (Number(s.deg) || 0)) / 24;
    rows.push({ k: s.k, t: a[0], d: a[1], rp: h });
    rp += h;
  });
  return { rp, rows };
}

// RP par heure retenus : conso corrigée à la main (manual >= 0) ou calculée
export function rpRate(D, e) {
  const m = Number(e && e.manual);
  return e && e.manual !== null && e.manual !== undefined && e.manual !== '' && isFinite(m) && m >= 0 ? m : calc(D, e && e.load).rp;
}
// carburant consommé par heure (L ou charbon) : une Engine Room ne produit pas plus de prodMax RP par heure
export function fuelRate(D, e) {
  if (!e || e.fuel === 'grid') return 0;
  return Math.min(rpRate(D, e), prodMax(D)) * perRp(D, e.fuel);
}
// la conso demandée dépasse ce que l'Engine Room produit
export const over = (D, e) => !!e && e.fuel !== 'grid' && rpRate(D, e) > prodMax(D) + 1e-9;

// heures restantes, comme hoursLeft de la carte MSUP : jamais saisie 0 ; conso nulle avec du carburant : illimitée ;
// ligne électrique : illimitée dès qu'elle est posée
export function hoursLeft(D, e, now) {
  if (!e) return 0;
  if (e.fuel === 'grid') return e.updatedAt ? Infinity : 0;
  if (!e.updatedAt) return 0;
  const r = fuelRate(D, e), lv = Number(e.level) || 0;
  if (!r) return lv > 0 ? Infinity : 0;
  return lv / r - (now - e.updatedAt) / 36e5;
}
// carburant estimé maintenant
export function estLevel(D, e, now) {
  if (!e || e.fuel === 'grid') return 0;
  const lv = Number(e.level) || 0, r = fuelRate(D, e);
  if (!e.updatedAt || !r) return lv;
  return Math.max(0, lv - r * (now - e.updatedAt) / 36e5);
}
export function statusOf(D, e, now) {
  const h = hoursLeft(D, e, now);
  return h <= 0 ? 'empty' : h < TH.red ? 'red' : h < TH.orange ? 'orange' : h < TH.green ? 'green' : h > TH.gold && h !== Infinity ? 'gold' : 'dark';
}
export function isLong(D, e, now) {
  const h = hoursLeft(D, e, now);
  return !!e && !!e.updatedAt && h > TH.long && !(h > TH.gold && h !== Infinity);
}
// carburant ajouté par une saisie (comme ajout_estime des MSUP) : au-dessus de 2 unités et de 2 % de l'estimation d'avant
export function addedOf(before, level, known) {
  if (!known) return null;
  const diff = level - before;
  return diff > Math.max(2, before * 0.02) ? diff : 0;
}
