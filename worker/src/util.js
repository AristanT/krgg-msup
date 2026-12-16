// Outils communs : mêmes contrôles et mêmes erreurs que apps-script/Code.gs (num_, str_, stockNorm_).

export const E = code => new Error(code);

export function num(v, min, max) {
  const n = Number(String(v).replace(',', '.'));
  if (!isFinite(n) || n < min || n > max) throw E('invalid_number');
  return n;
}

export function str(v, min, max) {
  const s = String(v === undefined || v === null ? '' : v).trim();
  if (s.length < min || s.length > max) throw E('invalid_text');
  return s;
}

// code d'un stockpile réservé : 6 chiffres en jeu. Le Sheet lisait « 012345 » comme le nombre 12345 (0 du début perdus
// avant la bascule) : un code de 1 à 5 chiffres est complété par des 0 devant. Autre texte gardé tel quel.
export function code6(v) {
  const s = String(v === undefined || v === null ? '' : v).trim();
  return /^\d{1,5}$/.test(s) ? s.padStart(6, '0') : s;
}

export function norm(s) {
  return String(s || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

// identifiants des lignes, comme le script : lettre + date en base 36 + 3 caractères au hasard
export const newId = (p, now) => p + now.toString(36) + Math.floor(Math.random() * 46656).toString(36);

// JSON gardé tel quel dans la base (contenu d'un stockpile, changements du journal) : inséré dans la réponse sans être relu
export class Raw { constructor(s) { this.s = s; } }
export const raw = s => new Raw(s);

// objet JSON gardé dans la base : relu, ou objet vide s'il est illisible (comme JSON.parse(...) || {} du script)
export function obj(s) {
  try { const o = JSON.parse(s || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
export function arr(s) {
  try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
// texte JSON d'objet à insérer tel quel dans une réponse (toujours écrit par JSON.stringify ici, contrôlé à l'import) :
// pas relu, pour rester sous les 10 ms de calcul par requête de l'offre gratuite
export function rawObj(s) {
  s = String(s || '');
  return s.charAt(0) === '{' && s.charAt(s.length - 1) === '}' ? s : '{}';
}

export async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
