// Commande Facilities : portage de la partie « Commandes Facilities » de apps-script/Code.gs (mêmes entrées, mêmes réponses, mêmes droits, mêmes erreurs).
// Tout membre validé commande pour lui ; les admins traitent : en attente -> acceptée -> en production -> livrée (retour en arrière possible),
// ou annulée (motif facultatif). Livrée ou annulée : affichée 7 jours. Nouvelle commande : annoncée sur Discord (salon-order.js).

import { E, num, str, newId, arr } from './util.js';
import { db, all, metaPut, metaV, version } from './db.js';
import { whoOf } from './auth.js';
import { aAnnoncer } from './salon-order.js';

const ORDER_STEPS = ['pending', 'accepted', 'production', 'delivered']; // + cancelled (annulée)
const ORDER_MIN_H = 20;            // délai minimum entre la commande et la date souhaitée
const ORDER_MAX_D = 60;            // date souhaitée au plus 60 jours après la commande
const ORDER_LINES = 40;            // objets au plus par commande
const ORDER_SHOW_DONE = 7 * 864e5; // livrée ou annulée : affichée 7 jours
const RETRY = 8;

function orderOf(r) {
  const n = v => Number(v) || 0, s = v => String(v || '');
  return {
    id: s(r.id), state: s(r.state || 'pending'), lines: arr(r.lines), due: n(r.due), place: s(r.place), placeId: s(r.place_id), note: s(r.note),
    createdAt: n(r.created_at), createdBy: s(r.created_by), pseudo: s(r.pseudo), updatedAt: n(r.updated_at), updatedBy: s(r.updated_by),
    steps: { accepted: [n(r.acc_at), s(r.acc_by)], production: [n(r.prod_at), s(r.prod_by)], delivered: [n(r.del_at), s(r.del_by)], cancelled: [n(r.can_at), s(r.can_by)] },
    reason: s(r.reason), war: n(r.war), ver: n(r.ver)
  };
}
const OCOLS = ['state', 'lines', 'due', 'place', 'place_id', 'note', 'created_at', 'created_by', 'pseudo', 'updated_at', 'updated_by', 'acc_at', 'acc_by',
  'prod_at', 'prod_by', 'del_at', 'del_by', 'can_at', 'can_by', 'reason', 'war'];
const ovals = x => {
  const S = x.steps;
  return [x.state, JSON.stringify(x.lines), x.due || 0, x.place, x.placeId, x.note, x.createdAt || 0, x.createdBy, x.pseudo, x.updatedAt || 0, x.updatedBy,
    S.accepted[0] || 0, S.accepted[1], S.production[0] || 0, S.production[1], S.delivered[0] || 0, S.delivered[1], S.cancelled[0] || 0, S.cancelled[1], x.reason, x.war || 0];
};

// jamais de clé de compte : le nom sur le serveur (celui de la commande si le compte n'existe plus)
function orderPub(x, u, who) {
  const st = {};
  ['accepted', 'production', 'delivered', 'cancelled'].forEach(k => { const s = x.steps[k]; if (s[0]) st[k] = { at: s[0], by: who(s[1]) }; });
  const by = who(x.createdBy);
  return {
    id: x.id, state: x.state, lines: x.lines, due: x.due, place: x.place, placeId: x.placeId, note: x.note, createdAt: x.createdAt,
    by: by === '?' ? (x.pseudo || '?') : by, mine: x.createdBy === u.email, updatedAt: x.updatedAt, steps: st, reason: x.reason
  };
}

const closed = x => x.state === 'delivered' || x.state === 'cancelled';

export async function order(env, c, a, req, now) {
  switch (a) {
    case 'orderList': return orderList(env, c, req, now);
    case 'orderSave': return orderSave(env, c, req, now);     // nouvelle commande ; modifier : le demandeur (en attente) ou un admin
    case 'orderCancel': return orderCancel(env, c, req, now); // le demandeur (en attente) ou un admin
  }
  if (c.u.role !== 'admin') throw E('forbidden');
  switch (a) {
    case 'orderStep': return orderStep(env, c, req, now);
    case 'orderDelete': return orderDelete(env, c, req, now);
  }
  throw E('unknown_action');
}

// en cours, puis livrées ou annulées depuis moins de 7 jours ; all : toutes (admins).
// Version v envoyée par le site : { same } sans rien relire quand rien n'a changé depuis (le site masque lui-même les
// livrées et annulées de plus de 7 jours, la réponse peut donc rester la même)
async function orderList(env, c, req, now) {
  const v = await metaV(env, 'odv');
  const admin = c.u.role === 'admin', every = admin && !!req.all, who = whoOf(c.names);
  if (!every && req.v && String(req.v) === v) return { same: true, v, now };
  const list = (await all(db(env).prepare('SELECT * FROM orders ORDER BY rowid'))).map(orderOf);
  return {
    now, v, war: c.war, admin, min: ORDER_MIN_H,
    orders: list.filter(x => {
      if (!closed(x)) return true;
      return every || now - (x.state === 'delivered' ? x.steps.delivered[0] : x.steps.cancelled[0]) < ORDER_SHOW_DONE;
    }).map(x => orderPub(x, c.u, who))
  };
}

function orderLines(rawL) {
  if (!Array.isArray(rawL) || !rawL.length || rawL.length > ORDER_LINES) throw E('invalid_text');
  const seen = {};
  return rawL.map(l => {
    const key = str(l && l.key, 1, 80);
    if (seen[key]) throw E('invalid_text');
    seen[key] = true;
    return { key, n: Math.round(num(l && l.n, 1, 1e6)) };
  });
}

async function find(d, id) {
  const r = await d.prepare('SELECT * FROM orders WHERE id = ?').bind(String(id || '')).first();
  if (!r) throw E('not_found');
  return orderOf(r);
}

// lecture, modification et écriture d'une commande ; refaite si un autre appel l'a modifiée entre-temps
async function rmw(d, id, fn) {
  for (let n = 0; ; n++) {
    const x = await find(d, id);
    const keep = fn(x);
    if (keep === false) return x; // rien à écrire
    const w = await d.prepare(`UPDATE orders SET ${OCOLS.map(c => c + ' = ?').join(', ')}, ver = ver + 1 WHERE id = ? AND ver = ?`).bind(...ovals(x), x.id, x.ver).run();
    if (w.meta && w.meta.changes) { x.ver++; return x; }
    if (n >= RETRY) throw E('busy');
  }
}

async function orderSave(env, c, req, now) {
  const lines = orderLines(req.lines);
  const v = { place: str(req.place, 0, 120), placeId: str(req.placeId, 0, 60), note: str(req.note, 0, 500), due: Math.round(num(req.due, 1, 1e15)) };
  const d = db(env), u = c.u;
  const fill = x => {
    // date souhaitée : au moins 20 h après la commande (2 min de marge pour l'horloge du navigateur), au plus 60 jours
    if (v.due < x.createdAt + ORDER_MIN_H * 36e5 - 12e4 || v.due > x.createdAt + ORDER_MAX_D * 864e5) throw E('order_due');
    x.lines = lines; x.due = v.due; x.place = v.place; x.placeId = v.place ? v.placeId : ''; x.note = v.note;
    x.updatedAt = now; x.updatedBy = u.email;
  };
  let x;
  if (req.id) {
    x = await rmw(d, req.id, x => {
      if (closed(x)) throw E('order_closed');
      if (u.role !== 'admin' && (x.createdBy !== u.email || x.state !== 'pending')) throw E('forbidden');
      fill(x);
    });
    await metaPut(env, 'odv', version(now), now).run();
  } else {
    x = { id: newId('O', now), state: 'pending', createdAt: now, createdBy: u.email, pseudo: u.pseudo,
      steps: { accepted: [0, ''], production: [0, ''], delivered: [0, ''], cancelled: [0, ''] }, reason: '', war: c.war.n };
    fill(x);
    await d.batch([d.prepare(`INSERT INTO orders (id, ${OCOLS.join(', ')}, ver) VALUES (?, ${OCOLS.map(() => '?').join(', ')}, 0)`).bind(x.id, ...ovals(x)),
      metaPut(env, 'odv', version(now), now), ...aAnnoncer(env, x.id, now)]);
  }
  return orderPub(x, u, whoOf(c.names));
}

async function orderCancel(env, c, req, now) {
  const reason = str(req.reason, 0, 200), u = c.u;
  const x = await rmw(db(env), req.id, x => {
    if (closed(x)) throw E('order_closed');
    if (u.role !== 'admin' && (x.createdBy !== u.email || x.state !== 'pending')) throw E('forbidden');
    x.state = 'cancelled'; x.steps.cancelled = [now, u.email]; x.reason = reason; x.updatedAt = now; x.updatedBy = u.email;
  });
  await metaPut(env, 'odv', version(now), now).run();
  return orderPub(x, u, whoOf(c.names));
}

// étape choisie par un admin, en avant ou en arrière (une commande annulée repart à cette étape) :
// date et auteur gardés pour les étapes atteintes, effacés pour celles d'après
async function orderStep(env, c, req, now) {
  const to = String(req.to || ''), k = ORDER_STEPS.indexOf(to), u = c.u;
  if (k < 0) throw E('invalid_text');
  const x = await rmw(db(env), req.id, x => {
    if (x.state === to) return false;
    ORDER_STEPS.slice(1).forEach((s, i) => {
      if (i < k) { if (!x.steps[s][0]) x.steps[s] = [now, u.email]; }
      else x.steps[s] = [0, ''];
    });
    x.steps.cancelled = [0, '']; x.reason = '';
    x.state = to; x.updatedAt = now; x.updatedBy = u.email;
  });
  await metaPut(env, 'odv', version(now), now).run();
  return orderPub(x, u, whoOf(c.names));
}

async function orderDelete(env, c, req, now) {
  const d = db(env), x = await find(d, req.id);
  const w = await d.prepare('DELETE FROM orders WHERE id = ?').bind(x.id).run();
  if (!(w.meta && w.meta.changes)) throw E('not_found');
  await metaPut(env, 'odv', version(now), now).run();
  return true;
}
