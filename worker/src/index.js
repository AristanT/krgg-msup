// KRGG HOME - API de la logistique (Cloudflare Worker « krgg-api », base D1 « krgg » liée sous le nom DB).
// Stockpile all, Todolist et Commande Facilities : le site y envoie les actions stock*, todo* et order* quand LOGI_API est rempli
// dans js/config.js (vide : script Google, comme avant). Réponses identiques à celles de apps-script/Code.gs : { ok, data } ou { ok: false, error }.
//
// Adresses :
//   GET  /ping    installation : base liée (db) et clé partagée avec Google (key) présentes, jamais leurs valeurs
//   POST /        appels du site : { action, session, ... } (session vérifiée par le script Google, voir auth.js)
//   POST /google  appels du script Google, clé LOGI_KEY : guerre et comptes après un changement (logiPush_ de Code.gs)
// Secret du Worker (Paramètres > Variables et secrets, type Secret) : LOGI_KEY, la même que la propriété LOGI_KEY du script (fonction logiCle()).
// Offre gratuite : 100 000 requêtes par jour pour le compte, 10 ms de calcul par requête (l'attente de D1 et du réseau ne compte pas).

import { Raw } from './util.js';
import { schema } from './db.js';
import { context, google } from './auth.js';
import { stock } from './stock.js';
import { todo } from './todo.js';
import { order } from './order.js';

export const V = 'etape-1';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const send = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });
const fail = err => ({ ok: false, error: String((err && err.message) || err) });
function reply(out) {
  if (out.ok && out.data instanceof Raw) return send('{"ok":true,"data":' + out.data.s + '}');
  return send(JSON.stringify(out));
}

// appel du site : mêmes étapes que route_ du script (session, compte validé, puis l'outil)
export async function route(env, req, now) {
  const a = String(req.action || '');
  const c = await context(env, req.session, now);
  if (a.indexOf('stock') === 0) return stock(env, c, a, req, now); // stockpiles : tout membre validé ; suppression et objectifs : admins
  if (a.indexOf('todo') === 0) return todo(env, c, a, req, now);   // todolists : tout membre voit et valide, les admins gèrent
  if (a.indexOf('order') === 0) return order(env, c, a, req, now); // commandes Facilities : tout membre commande, les admins traitent
  throw new Error(c.u.role !== 'admin' ? 'forbidden' : 'unknown_action');
}

async function body(request) {
  return JSON.parse(await request.text());
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    if (path === '/ping') return send(JSON.stringify({ ok: true, data: { name: 'krgg-api', v: V, db: !!env.DB, key: !!String(env.LOGI_KEY || '').trim() } }));
    if (request.method !== 'POST') return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    const now = Date.now();
    let out;
    try {
      await schema(env);
      const req = await body(request);
      if (!req || typeof req !== 'object') throw new Error('invalid_text');
      if (path === '/google') out = { ok: true, data: await google(env, req, now) };
      else if (path === '/' || path === '/api') out = { ok: true, data: await route(env, req, now) };
      else return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    } catch (err) {
      const e = fail(err);
      if (!/^[a-z_]+$/.test(e.error)) console.error('krgg-api : ' + (err && err.stack || err));
      out = e;
    }
    return reply(out);
  }
};
