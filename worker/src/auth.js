// Connexion : le site envoie sa session (celle du script Google). Le Worker la fait vérifier par le script (action logiWho,
// clé partagée LOGI_KEY), puis la garde 10 min dans la table sessions (empreinte SHA-256, jamais la session elle-même).
// Le script renvoie aussi la guerre et la liste des comptes (clé, pseudo, rôle) : noms du journal, autocomplétion, rôles.
// Il les renvoie aussi de lui-même après un changement (début ou fin de guerre, faction, rôle d'un membre) : adresse /google.

import { E, sha256 } from './util.js';
import { db, metaGet, metaPut, endWar } from './db.js';

export const SCRIPT = 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec'; // js/config.js
const CHECK = 10 * 6e4;   // session revérifiée auprès de Google après 10 min
const GRACE = 24 * 36e5;  // Google ne répond pas : session déjà vérifiée acceptée jusqu'à 24 h
const KEEP = 26 * 36e5;   // sessions effacées de la table après 26 h sans vérification
const WAR0 = { n: 0, active: false, start: 0, faction: 'W' };

export function keyOk(env, k) {
  const key = String(env.LOGI_KEY || '').trim();
  return !!key && String(k || '').trim() === key;
}

// réponse du script Google : { ok, data } ou { ok: false, error } ; null s'il ne répond pas
async function script(env, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(env.SCRIPT_URL || SCRIPT, { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j === 'object' ? j : null;
  } catch (e) {
    console.warn('Script Google : ' + e);
    return null;
  } finally { clearTimeout(t); }
}

const warOf = w => ({ n: Number(w.n) || 0, active: !!w.active, start: Number(w.start) || 0, faction: w.faction === 'C' ? 'C' : 'W' });
const listOf = l => l.filter(x => Array.isArray(x) && x[0]).map(x => [String(x[0]).toLowerCase(), String(x[1] || ''), String(x[2] || '')]);
const parse = (s, d) => { try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };

/* Guerre et comptes envoyés par Google (logiWho ou /google), enregistrés s'ils ont changé ; renvoie ce qui est à jour.
   Guerre en cours qui passe à « terminée » (même numéro) : fin de guerre ici aussi (archive puis remise à zéro). */
export async function applyGoogle(env, data, now, old) {
  if (!old) old = await metaGet(env, ['war', 'users']);
  const st = [];
  let war = old.war ? parse(old.war.v, null) : null, list = old.users ? parse(old.users.v, []) : [];
  if (data.war && typeof data.war === 'object') {
    const w = warOf(data.war), s = JSON.stringify(w);
    if (!old.war || s !== old.war.v) {
      if (war && war.active && !w.active && Number(war.n) === w.n) await endWar(env, w.n, now);
      st.push(metaPut(env, 'war', s, now));
    }
    war = w;
  }
  if (Array.isArray(data.users)) {
    const l = listOf(data.users), s = JSON.stringify(l);
    if (!old.users || old.users.v !== s) {
      st.push(metaPut(env, 'users', s, now));
      // compte bloqué : ses sessions sont fermées côté Google (killSessions_), donc ici aussi
      const gone = l.filter(x => x[2] === 'blocked').map(x => x[0]);
      for (let i = 0; i < gone.length; i += 90) {
        const part = gone.slice(i, i + 90);
        st.push(db(env).prepare(`DELETE FROM sessions WHERE ukey IN (${part.map(() => '?').join(', ')})`).bind(...part));
      }
    }
    list = l;
  }
  if (st.length) await db(env).batch(st);
  return { war, list: Array.isArray(list) ? list : [] };
}

function people(list) {
  const names = {}, roles = {};
  list.forEach(x => { if (Array.isArray(x) && x[0]) { const k = String(x[0]).toLowerCase(); names[k] = String(x[1] || ''); roles[k] = String(x[2] || ''); } });
  return { list, names, roles };
}

/* Contexte d'un appel du site : u = { email (clé du compte, d:<id Discord>), pseudo, role }, guerre, noms des comptes.
   Mêmes erreurs que le script : auth (session inconnue ou expirée), blocked, no_role, not_member ; forbidden pour un compte pas encore validé. */
export async function context(env, sid, now) {
  if (!sid) throw E('auth');
  const d = db(env), h = await sha256(sid);
  const [sr, mr] = await d.batch([
    d.prepare('SELECT ukey, at FROM sessions WHERE h = ?').bind(h),
    d.prepare("SELECT k, v, at FROM meta WHERE k IN ('war', 'users')")
  ]);
  const sess = (sr.results || [])[0] || null, meta = {};
  (mr.results || []).forEach(r => { meta[r.k] = r; });
  let war = meta.war ? parse(meta.war.v, null) : null;
  let P = people(meta.users ? parse(meta.users.v, []) : []);
  let ukey = sess ? sess.ukey : '';
  const known = !!ukey && Object.prototype.hasOwnProperty.call(P.roles, ukey);
  // compte qui n'est plus membre ou admin : revérifié par Google, qui donne l'erreur exacte (session fermée, bloqué, grade perdu…)
  const okRole = known && (P.roles[ukey] === 'member' || P.roles[ukey] === 'admin');
  if (!sess || !okRole || !war || now - sess.at >= CHECK) {
    if (!String(env.LOGI_KEY || '').trim()) throw E('logi_key');
    const j = await script(env, { action: 'logiWho', key: env.LOGI_KEY, session: sid });
    if (!j) {
      // Google muet : session déjà vérifiée gardée jusqu'à 24 h
      if (!(sess && okRole && war && now - sess.at < GRACE)) throw E('network');
    } else if (!j.ok) {
      const code = String(j.error || 'auth');
      if (code === 'auth' || code === 'blocked' || code === 'no_role' || code === 'not_member') {
        if (sess) await d.prepare('DELETE FROM sessions WHERE h = ?').bind(h).run();
        throw E(code);
      }
      console.error('logiWho refusé par le script Google : ' + code);
      throw E(code === 'forbidden' ? 'logi_key' : code);
    } else {
      const x = j.data || {};
      ukey = String(x.key || '').toLowerCase();
      if (!ukey) throw E('auth');
      const g = await applyGoogle(env, x, now, meta);
      await d.batch([
        d.prepare('INSERT INTO sessions (h, ukey, at) VALUES (?, ?, ?) ON CONFLICT (h) DO UPDATE SET ukey = excluded.ukey, at = excluded.at').bind(h, ukey, now),
        d.prepare('DELETE FROM sessions WHERE at < ?').bind(now - KEEP)
      ]);
      war = g.war;
      P = people(g.list);
      // pseudo et rôle de la réponse : les plus récents
      P.names[ukey] = String(x.pseudo || P.names[ukey] || '');
      P.roles[ukey] = String(x.role || P.roles[ukey] || '');
    }
  }
  const role = P.roles[ukey] || '';
  if (role === 'blocked') throw E('blocked');
  if (role !== 'member' && role !== 'admin') throw E('forbidden');
  return { u: { email: ukey, pseudo: P.names[ukey] || '', role }, war: war || WAR0, names: P.names, list: P.list };
}

// nom affiché : pseudo actuel du compte (clé d:… ou ancienne adresse e-mail), sinon le texte tel quel (who_ du script)
export function whoOf(names) {
  return v => {
    v = String(v || '');
    if (v.indexOf('@') < 0 && v.indexOf('d:') !== 0) return v;
    return names[v.toLowerCase()] || '?';
  };
}

// pseudos des membres validés, sans doublon, triés : autocomplétion du créateur d'un stockpile (stockMembers_)
export function members(list) {
  const seen = {};
  return list.filter(x => x[0] && x[1] && (x[2] === 'admin' || x[2] === 'member')).map(x => String(x[1]))
    .filter(n => { const k = n.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; })
    .sort((a, b) => a.localeCompare(b));
}

// appel de Google sans session (clé LOGI_KEY) : guerre et comptes après un changement
export async function google(env, body, now) {
  if (!keyOk(env, body.key)) throw E('forbidden');
  const g = await applyGoogle(env, body, now);
  return { war: g.war, users: g.list.length };
}
