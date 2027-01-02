// Stockpile all : portage de la partie « Stockpiles » de apps-script/Code.gs (mêmes entrées, mêmes réponses, mêmes droits, mêmes erreurs).
// Une saisie = l'export du jeu collé dans le site : il remplace tout le contenu du stockpile, le journal garde les changements.
// Différences voulues : pas d'onglet par stockpile (vue du Sheet abandonnée) ; le journal garde tout l'historique ;
// code de 1 à 5 chiffres complété par des 0 devant (code6 : 0 perdus par le Sheet avant la bascule).

import { E, num, str, norm, newId, raw, rawObj, obj, code6 } from './util.js';
import { db, all, metaPut, metaV, version } from './db.js';
import { whoOf, members } from './auth.js';
import { town, geoMeta, region } from './geo.js';

export const STOCK_ROLES = ['admin', 'member']; // tous les membres validés (bêta ouverte le 12/12/2026)
export const STOCK_ROLE = ['', 'front', 'mid', 'back', 'farm']; // type d'hexagone : Front, Midline, Backline, zone de farm
export const STOCK_EXPIRE_H = 50; // stockpile réservé supprimé en jeu après 50 h sans refresh
const STOCK_BAT = { StorageFacility: 'Dépôt', Seaport: 'Port', AircraftDepot: 'Entrepôt à Avions' };
const HEADS = ['Stockpiles', 'Journal', 'Objectifs', 'Todolists', 'Validations', 'Hexagones', 'Commandes']; // noms pris (onglets du Sheet)
const RETRY = 8; // écriture refusée parce qu'un autre appel a modifié la même ligne entre-temps : relue et refaite

/* ---------- lignes de la base -> objets du script ---------- */
export function pileOf(r) {
  return {
    id: r.id, key: r.pkey, hex: r.hex, town: r.town, type: r.btype, name: r.name, code: code6(r.code), note: r.note, x: Number(r.x) || 0, y: Number(r.y) || 0,
    at: Number(r.at) || 0, savedAt: Number(r.saved_at) || 0, by: r.saved_by, createdAt: Number(r.created_at) || 0, createdBy: r.created_by, tab: r.tab,
    items: r.items || '{}', saves: Number(r.saves) || 0, role: STOCK_ROLE.indexOf(r.role) > 0 ? r.role : '', place: r.place || '', creator: r.creator || '',
    refreshAt: Number(r.refresh_at) || 0, refreshBy: r.refresh_by || '', refreshPrev: r.refresh_prev || '', ver: Number(r.ver) || 0
  };
}
const PCOLS = 'pkey, hex, town, btype, name, code, note, x, y, at, saved_at, saved_by, created_at, created_by, tab, items, saves, role, place, creator, refresh_at, refresh_by, refresh_prev';
const pvals = p => [p.key, p.hex, p.town, p.type, p.name, p.code, p.note, p.x, p.y, p.at, p.savedAt, p.by, p.createdAt, p.createdBy, p.tab, p.items, p.saves,
  p.role || '', p.place || '', p.creator || '', p.refreshAt || 0, p.refreshBy || '', p.refreshPrev || ''];
const insertPile = (d, p) => d.prepare(`INSERT INTO piles (id, ${PCOLS}, ver) VALUES (?, ${PCOLS.split(',').map(() => '?').join(', ')}, 0)`).bind(p.id, ...pvals(p));
const updatePile = (d, p) => d.prepare(`UPDATE piles SET ${PCOLS.split(', ').map(c => c + ' = ?').join(', ')}, ver = ver + 1 WHERE id = ? AND ver = ?`).bind(...pvals(p), p.id, p.ver);

// stockPub_ : jamais de clé de compte, le pseudo actuel à la place
function pubHead(p, who) {
  return {
    id: p.id, hex: p.hex, town: p.town, type: p.type, name: p.name, code: p.code, note: p.note, x: p.x, y: p.y, at: p.at, savedAt: p.savedAt, by: who(p.by),
    createdAt: p.createdAt, saves: p.saves, role: p.role || '', place: p.place || '', creator: p.creator || '', refreshAt: p.refreshAt || 0,
    refreshBy: p.refreshBy ? who(p.refreshBy) : ''
  };
}
const pubObj = (p, who) => ({ ...pubHead(p, who), items: obj(p.items) });
// contenu inséré tel quel (pas relu) : liste rapide même avec beaucoup de stockpiles
const pubRaw = (p, who) => { const s = JSON.stringify(pubHead(p, who)); return s.slice(0, -1) + ',"items":' + rawObj(p.items) + '}'; };

const goalsOut = rows => rows.filter(r => r.ikey && Number(r.n) > 0).map(r => ({ key: String(r.ikey), scope: String(r.scope || ''), n: Number(r.n) }));
const hexesOut = rows => rows.filter(r => r.hex).map(r => ({ hex: String(r.hex), role: STOCK_ROLE.indexOf(String(r.role || '')) > 0 ? String(r.role) : '' }));

/* ---------- actions ---------- */
export async function stock(env, c, a, req, now) {
  if (STOCK_ROLES.indexOf(c.u.role) < 0) throw E('forbidden');
  const admin = c.u.role === 'admin';
  if (a === 'stockList') return stockList(env, c, req, now);
  if (a === 'stockSave') return stockSave(env, c, req, now);
  if (a === 'stockEdit') return stockEdit(env, c, req, now);
  if (a === 'stockHistory') return stockHistory(env, c, req, now);
  if (a === 'stockRefresh') return stockRefresh(env, c, req, now);
  if (a === 'stockHex') return stockHex(env, c, req, now);
  if (!admin) throw E('forbidden');
  if (a === 'stockDelete') return stockDelete(env, c, req, now);
  if (a === 'stockGoal') return stockGoal(env, c, req, now);
  throw E('unknown_action');
}

// version v envoyée par le site : { same } sans relire les stockpiles quand rien n'a changé depuis (1 ligne lue au lieu de toutes)
async function stockList(env, c, req, now) {
  const d = db(env);
  const v = await metaV(env, 'skv');
  if (req && req.v && String(req.v) === v) return { same: true, v, now };
  const [pr, gr, hr] = await d.batch([
    d.prepare('SELECT * FROM piles ORDER BY rowid'),
    d.prepare('SELECT ikey, scope, n FROM goals ORDER BY rowid'),
    d.prepare('SELECT hex, role FROM hexes ORDER BY rowid')
  ]);
  let piles = (pr.results || []).map(pileOf);
  if (piles.some(p => !p.place)) piles = await migrate(env, piles, now);
  const who = whoOf(c.names);
  const head = JSON.stringify({ now, v, war: c.war, goals: goalsOut(gr.results || []), hexes: hexesOut(hr.results || []), members: members(c.list),
    expire: STOCK_EXPIRE_H, admin: c.u.role === 'admin' });
  return raw(head.slice(0, -1) + ',"piles":[' + piles.map(p => pubRaw(p, who)).join(',') + ']}');
}

// bot Discord (/stock) après la bascule : stockpiles, objectifs et types d'hexagone demandés par le script Google (stockData_ de Code.gs,
// adresse /google, clé LOGI_KEY). Mêmes objets que stockPiles_ du script ; contenu inséré tel quel (pas relu).
export async function readStock(env) {
  const d = db(env);
  const [pr, gr, hr] = await d.batch([
    d.prepare('SELECT * FROM piles ORDER BY rowid'),
    d.prepare('SELECT ikey, scope, n FROM goals ORDER BY rowid'),
    d.prepare('SELECT hex, role FROM hexes ORDER BY rowid')
  ]);
  const piles = (pr.results || []).map(r => {
    const p = pileOf(r), it = p.items;
    delete p.items; delete p.ver;
    return JSON.stringify(p).slice(0, -1) + ',"items":' + rawObj(it) + '}';
  });
  const head = JSON.stringify({ goals: goalsOut(gr.results || []), hexes: hexesOut(hr.results || []) });
  return raw(head.slice(0, -1) + ',"piles":[' + piles.join(',') + ']}');
}

// stockpiles enregistrés avant la colonne lieu : ville recalculée une fois (nouvel essai plus tard si l'API Foxhole ne répond pas)
async function migrate(env, piles, now) {
  const d = db(env), meta = await geoMeta(env, now), tabs = new Set(piles.map(p => p.tab));
  let touched = false;
  for (const p of piles) {
    if (p.place) continue;
    const t = await town(env, p.hex, p.x, p.y, now, meta);
    if (!t && !(meta && !region(meta, p.hex))) continue;
    const q = { ...p };
    q.place = q.town || t || q.hex;
    q.town = t || q.town || q.hex;
    retab(q, tabs);
    const r = await updatePile(d, q).run();
    if (r.meta && r.meta.changes) { if (q.tab !== p.tab) tabs.delete(p.tab); Object.assign(p, q); p.ver++; tabs.add(p.tab); touched = true; }
  }
  if (touched) await metaPut(env, 'skv', version(now), now).run();
  return piles;
}

// un stockpile = un bâtiment (hexagone + position exacte de l'export) + le nom du stockpile (Public ou réservé)
const stockKey = (hex, x, y, name) => norm(hex) + '|' + Number(x).toFixed(4) + '|' + Number(y).toFixed(4) + '|' + norm(name);

function items(o) {
  const out = {};
  if (!o || typeof o !== 'object') throw E('invalid_text');
  const keys = Object.keys(o);
  if (keys.length > 800) throw E('invalid_text');
  keys.forEach(k => {
    if (k.length < 1 || k.length > 80) throw E('invalid_text');
    const n = Math.round(num(o[k], 0, 1e7));
    if (n > 0) out[k] = n;
  });
  return out;
}

// nom affiché du stockpile dans le journal (ancien nom d'onglet du Sheet) : « ville · bâtiment · nom », unique
const tabBase = p => [p.town || p.hex, STOCK_BAT[p.type] || p.type, p.name].join(' · ').replace(/[[\]*?/\\:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
function tabName(p, tabs) {
  const base = tabBase(p);
  let name = base, k = 2;
  while (tabs.has(name) || HEADS.indexOf(name) >= 0) name = base + ' (' + (k++) + ')';
  return name;
}
// ville changée (ville « Major » au lieu du lieu-dit de l'export) : nom refait
function retab(p, tabs) {
  if (!p.tab || p.tab.indexOf(tabBase(p)) === 0) return;
  p.tab = tabName(p, tabs);
}

/* req.piles : [{ hex, town, type, name, x, y, at, items: {clé: caisses}, meta }] ; chaque stockpile est traité à part :
   le résultat dit, pour chacun, s'il est enregistré ou pourquoi il ne l'est pas. */
async function stockSave(env, c, req, now) {
  const list = Array.isArray(req.piles) ? req.piles : [];
  if (!list.length || list.length > 20) throw E('invalid_text');
  // villes (API Foxhole) cherchées d'abord, comme le script avant de prendre son verrou
  let meta = null;
  const towns = [];
  for (const q of list) {
    try {
      const hex = str(q.hex, 1, 60), x = num(q.x, 0, 1), y = num(q.y, 0, 1);
      if (!meta) meta = await geoMeta(env, now);
      towns.push(await town(env, hex, x, y, now, meta));
    } catch (e) { towns.push(''); }
  }
  const d = db(env), who = whoOf(c.names);
  const piles = (await all(d.prepare('SELECT * FROM piles ORDER BY rowid'))).map(pileOf);
  const tabs = new Set(piles.map(p => p.tab));
  const out = [];
  for (let qi = 0; qi < list.length; qi++) {
    const q = list[qi];
    try {
      const v = {
        hex: str(q.hex, 1, 60), town: str(q.town, 0, 60), place: str(q.place || q.town, 0, 60), type: str(q.type, 1, 60), name: str(q.name, 1, 60),
        x: num(q.x, 0, 1), y: num(q.y, 0, 1), at: Math.round(num(q.at, 0, 1e14)), items: items(q.items)
      };
      if (v.at > now + 6e5 || v.at < now - 30 * 864e5) v.at = now; // heure de l'export illisible : heure de la saisie
      out.push(await saveOne(d, c, piles, tabs, v, towns[qi], now, who));
    } catch (err) {
      out.push({ ok: false, error: String((err && err.message) || err) });
    }
  }
  if (out.some(o => o && o.ok)) await metaPut(env, 'skv', version(now), now).run();
  return out;
}

async function saveOne(d, c, piles, tabs, v, tw, now, who) {
  const u = c.u, key = stockKey(v.hex, v.x, v.y, v.name);
  for (let n = 0; ; n++) {
    const i = piles.findIndex(o => o.key === key);
    const old = i >= 0 ? piles[i] : null;
    if (old && v.at < old.at - 6e4) return { ok: false, error: 'stock_old', id: old.id };
    const fresh = !old;
    let p, before = {};
    if (fresh) {
      p = { id: newId('K', now), key, hex: v.hex, town: tw || v.town || v.place, type: v.type, name: v.name, code: '', note: '', x: v.x, y: v.y, at: 0, savedAt: 0,
        by: '', createdAt: now, createdBy: u.email, tab: '', items: '{}', saves: 0, role: '', place: v.place || tw || v.hex, creator: '', refreshAt: 0,
        refreshBy: '', refreshPrev: '', ver: 0 };
      p.tab = tabName(p, tabs);
    } else {
      p = { ...old };
      before = obj(p.items);
      p.town = tw || p.town; // API Foxhole muette : la ville déjà connue reste
      p.place = v.place || p.place || p.town;
      retab(p, tabs);
    }
    const changes = {};
    Object.keys(before).concat(Object.keys(v.items)).forEach(k => {
      const a = before[k] || 0, b = v.items[k] || 0;
      if (a !== b) changes[k] = [a, b];
    });
    p.items = JSON.stringify(v.items);
    p.at = v.at;
    p.savedAt = now;
    p.by = u.email;
    p.saves++;
    let crates = 0;
    Object.keys(v.items).forEach(k => { crates += v.items[k]; });
    // journal écrit seulement si le stockpile l'a été (changes() = lignes touchées par l'instruction d'avant)
    const jr = d.prepare('INSERT INTO journal (at, at_game, pile_id, pile, email, pseudo, act, n, crates, changes, war) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1')
      .bind(now, v.at, p.id, p.tab, u.email, u.pseudo, fresh ? 'creation' : 'saisie', Object.keys(v.items).length, crates, JSON.stringify(changes), c.war.n);
    let res;
    try {
      res = await d.batch([fresh ? insertPile(d, p) : updatePile(d, p), jr]);
    } catch (err) {
      // même stockpile créé au même moment par un autre appel : relu, puis enregistré comme une saisie
      if (fresh && /UNIQUE/i.test(String(err && err.message || err)) && n < RETRY) {
        const r = await d.prepare('SELECT * FROM piles WHERE pkey = ?').bind(key).first();
        if (r) piles.push(pileOf(r));
        continue;
      }
      throw err;
    }
    if (!fresh && !(res[0].meta && res[0].meta.changes)) {
      if (n >= RETRY) throw E('busy');
      const r = await d.prepare('SELECT * FROM piles WHERE id = ?').bind(old.id).first();
      if (r) piles[i] = pileOf(r); else piles.splice(i, 1);
      continue;
    }
    if (fresh) piles.push(p); else { p.ver = old.ver + 1; piles[i] = p; if (old.tab !== p.tab) tabs.delete(old.tab); }
    tabs.add(p.tab);
    return { ok: true, fresh, pile: pubObj(p, who), changes };
  }
}

// lecture, modification et écriture d'un stockpile ; refait si un autre appel l'a modifié entre-temps
async function rmwPile(d, id, fn) {
  for (let n = 0; ; n++) {
    const r = await d.prepare('SELECT * FROM piles WHERE id = ?').bind(String(id)).first();
    if (!r) throw E('not_found');
    const p = pileOf(r);
    fn(p);
    const w = await updatePile(d, p).run();
    if (w.meta && w.meta.changes) { p.ver++; return p; }
    if (n >= RETRY) throw E('busy');
  }
}

// créateur en jeu, code d'accès (stockpile réservé) et note ; type changé seulement s'il est envoyé (il se règle par hexagone)
async function stockEdit(env, c, req, now) {
  const code = code6(str(req.code, 0, 20));
  const note = str(req.note, 0, 200);
  const creator = req.creator === undefined ? null : str(req.creator, 0, 40);
  const role = req.role === undefined ? null : String(req.role || '');
  if (role !== null && STOCK_ROLE.indexOf(role) < 0) throw E('invalid_text');
  const p = await rmwPile(db(env), req.id, p => {
    p.code = code;
    p.note = note;
    if (creator !== null) p.creator = creator;
    if (role !== null) p.role = role;
  });
  await metaPut(env, 'skv', version(now), now).run();
  return pubObj(p, whoOf(c.names));
}

// refresh d'un stockpile réservé, fait en jeu et noté ici ; undo : annule son propre refresh des 10 dernières minutes
async function stockRefresh(env, c, req, now) {
  const u = c.u;
  const p = await rmwPile(db(env), req.id, p => {
    if (req.undo) {
      if (p.refreshBy !== u.email || now - p.refreshAt > 10 * 6e4) throw E('forbidden');
      const prev = obj(p.refreshPrev);
      p.refreshAt = Number(prev.at) || 0;
      p.refreshBy = String(prev.by || '');
      p.refreshPrev = '';
    } else {
      p.refreshPrev = JSON.stringify({ at: p.refreshAt || 0, by: p.refreshBy || '' });
      p.refreshAt = now;
      p.refreshBy = u.email;
    }
  });
  await metaPut(env, 'skv', version(now), now).run();
  return pubObj(p, whoOf(c.names));
}

// type d'un hexagone (vide = aucun) : { hex, role } -> liste des types
async function stockHex(env, c, req, now) {
  const hex = str(req.hex, 1, 60);
  const role = String(req.role || '');
  if (STOCK_ROLE.indexOf(role) < 0) throw E('invalid_text');
  const d = db(env);
  const res = await d.batch([
    d.prepare('INSERT INTO hexes (norm, hex, role, at, upd_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT (norm) DO UPDATE SET hex = excluded.hex, role = excluded.role, at = excluded.at, upd_by = excluded.upd_by')
      .bind(norm(hex), hex, role, now, c.u.pseudo),
    metaPut(env, 'skv', version(now), now),
    d.prepare('SELECT hex, role FROM hexes ORDER BY rowid')
  ]);
  return hexesOut(res[2].results || []);
}

async function stockDelete(env, c, req, now) {
  const d = db(env), u = c.u;
  const r = await d.prepare('SELECT id, tab FROM piles WHERE id = ?').bind(String(req.id)).first();
  if (!r) throw E('not_found');
  const res = await d.batch([
    d.prepare('DELETE FROM piles WHERE id = ?').bind(r.id),
    d.prepare("INSERT INTO journal (at, at_game, pile_id, pile, email, pseudo, act, n, crates, changes, war) SELECT ?, 0, ?, ?, ?, ?, 'suppression', 0, 0, '{}', ? WHERE changes() = 1")
      .bind(now, r.id, r.tab, u.email, u.pseudo, c.war.n),
    metaPut(env, 'skv', version(now), now)
  ]);
  if (!(res[0].meta && res[0].meta.changes)) throw E('not_found');
  return true;
}

// portée d'un objectif : vide (tous les stockpiles), H:hexagone ou V:hexagone|ville
export function scope(s) {
  s = String(s === undefined || s === null ? '' : s).trim();
  if (s && !/^H:[^|]{1,60}$/.test(s) && !/^V:[^|]{1,60}\|[^|]{1,60}$/.test(s)) throw E('invalid_text');
  return s;
}

// objectifs : { key, scope, n } (n = 0 retire l'objectif) ou { goals: [{ key, scope, n }] }, appliqués dans l'ordre
async function stockGoal(env, c, req, now) {
  const list = Array.isArray(req.goals) ? req.goals : [{ key: req.key, scope: req.scope, n: req.n }];
  if (!list.length || list.length > 500) throw E('invalid_text');
  const set = list.map(g => ({ key: str(g.key, 1, 80), scope: scope(g.scope), n: Math.round(num(g.n, 0, 1e6)) }));
  const d = db(env);
  const st = set.map(g => g.n
    ? d.prepare('INSERT INTO goals (ikey, scope, n, at, upd_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT (ikey, scope) DO UPDATE SET n = excluded.n, at = excluded.at, upd_by = excluded.upd_by')
      .bind(g.key, g.scope, g.n, now, c.u.pseudo)
    : d.prepare('DELETE FROM goals WHERE ikey = ? AND scope = ?').bind(g.key, g.scope));
  st.push(metaPut(env, 'skv', version(now), now));
  st.push(d.prepare('SELECT ikey, scope, n FROM goals ORDER BY rowid'));
  const res = await d.batch(st);
  return goalsOut(res[res.length - 1].results || []);
}

// saisies d'un stockpile (id) ou de tous (sans id), de la plus récente à la plus ancienne.
// Réponse construite en JSON par la base elle-même (pas de calcul dans le Worker : 5 000 lignes restent sous les 10 ms),
// par paquets de 500 lignes (une ligne de résultat D1 : 2 Mo au plus). Nom : pseudo actuel du compte (who_ du script).
const HIST_PART = 500;
const HIST_NAME = "COALESCE(NULLIF(u.value, ''), CASE WHEN instr(j.pseudo, '@') > 0 OR substr(j.pseudo, 1, 2) = 'd:' THEN COALESCE(NULLIF(u2.value, ''), '?') ELSE NULLIF(j.pseudo, '') END, '?')";
// D1 compte les lignes PARCOURUES : u et u2 sont matérialisées une fois (json_each rejoint ligne à ligne reparcourait tout le
// tableau des noms pour chaque ligne du journal), et les paquets sont bornés par id, jamais par OFFSET, qui parcourt aussi les
// lignes sautées (plafond D1 atteint le 2 janvier 2027 : ~230 000 lignes parcourues par ouverture de la page journal, ~20 600 après)
async function stockHistory(env, c, req, now) {
  const id = String(req.id || '');
  const lim = Math.min(5000, Math.max(1, Number(req.limit) || 30));
  const d = db(env), names = JSON.stringify(c.names), parts = [];
  let borne = 9e15;
  for (let off = 0; off < lim; off += HIST_PART) {
    const n = Math.min(HIST_PART, lim - off);
    const sql = `WITH u AS MATERIALIZED (SELECT key, value FROM json_each(?1)),
      j AS (SELECT * FROM journal WHERE ${id ? 'pile_id = ?4 AND ' : ''}id < ?2 ORDER BY id DESC LIMIT ?3)
      SELECT json_group_array(json_array(j.at, j.at_game, j.pile_id, j.pile, ${HIST_NAME}, j.act, j.n, j.crates,
      json(CASE WHEN json_valid(j.changes) THEN j.changes ELSE '{}' END), j.war) ORDER BY j.id DESC) AS s,
      COALESCE(MIN(j.id), 0) AS b, COUNT(*) AS c
      FROM j LEFT JOIN u ON u.key = lower(j.email) LEFT JOIN u u2 ON u2.key = lower(j.pseudo)`;
    const r = await d.prepare(sql).bind(...(id ? [names, borne, n, id] : [names, borne, n])).first();
    const s = String((r || {}).s || '[]').slice(1, -1);
    if (s) parts.push(s);
    if (!r || r.c < n) break;
    borne = r.b;
  }
  return raw('{"now":' + now + ',"rows":[' + parts.join(',') + ']}');
}
