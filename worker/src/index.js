// KRGG HOME - API de la logistique (Cloudflare Worker « krgg-api », base D1 « krgg » liée sous le nom DB).
// Stockpile all, Todolist et Commande Facilities : le site y envoie les actions stock*, todo* et order* quand LOGI_API est rempli
// dans js/config.js (vide : script Google, comme avant). Réponses identiques à celles de apps-script/Code.gs : { ok, data } ou { ok: false, error }.
//
// Adresses :
//   GET  /ping    installation : version (v, rev), base liée (db) et clé partagée avec Google (key) présentes, jamais leurs valeurs
//   POST /        appels du site : { action, session, ... } (session vérifiée par le script Google, voir auth.js) ;
//                 après la bascule, aussi les appels de l'ancien site transmis par le script Google (logiForward_ de Code.gs)
//   POST /google  appels du script Google, clé LOGI_KEY :
//                 { war, users }  guerre et comptes après un changement (logiPush_ de Code.gs)
//                 { import }      transfert du Sheet des stockpiles (étape 2, exportLogistique() de Code.gs, voir import.js)
//                 { read: 'stock' } stockpiles, objectifs et types d'hexagone pour le bot Discord /stock (stockData_ de Code.gs)
//   POST /discord clics du salon Discord des stockpiles (menu « Noter un refresh », bouton Annuler), transmis par le relais
//                 krgg-relais avec la signature de Discord (voir salon.js)
// Cron (wrangler.jsonc, toutes les 5 min) : messages du salon des stockpiles à jour (salon.js).
// Secret du Worker (Paramètres > Variables et secrets, type Secret) : LOGI_KEY, la même que la propriété LOGI_KEY du script (fonction logiCle()).
// Salon Discord des stockpiles (type Secret aussi) : DISCORD_BOT_TOKEN, DISCORD_PUBLIC_KEY, STOCK_CHANNEL (voir salon.js).
// Offre gratuite : 100 000 requêtes par jour pour le compte, 10 ms de calcul par requête (l'attente de D1 et du réseau ne compte pas).

import { E, Raw } from './util.js';
import { schema } from './db.js';
import { context, google, keyOk } from './auth.js';
import { stock, readStock } from './stock.js';
import { todo } from './todo.js';
import { order } from './order.js';
import { importStep } from './import.js';
import { syncChannel, discordRoute, lastSync, ready } from './salon.js';

export const V = 'etape-2';
// numéro du Worker, à augmenter à chaque changement pour voir passer la nouvelle version dans /ping (v reste etape-2 :
// exportLogistique() de Code.gs l'attend). 1 : codes des stockpiles à 6 chiffres (16 décembre 2026) ;
// 2 : salon Discord des stockpiles (18 décembre 2026)
export const REV = 2;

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

// appel du script Google (clé LOGI_KEY)
async function fromGoogle(env, req, now) {
  if (!keyOk(env, req.key)) throw E('forbidden');
  if (req.import) return importStep(env, req.import);
  if (req.read === 'stock') return readStock(env);
  return google(env, req, now);
}

async function body(request) {
  return JSON.parse(await request.text());
}

// /ping : réglages du salon Discord présents ou non (jamais leurs valeurs) et dernier passage
async function salonInfo(env) {
  const has = k => !!String(env[k] || '').trim();
  return { ready: ready(env), token: has('DISCORD_BOT_TOKEN'), pub: has('DISCORD_PUBLIC_KEY'), channel: has('STOCK_CHANNEL'), last: env.DB ? await lastSync(env) : null };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    if (path === '/ping') return send(JSON.stringify({ ok: true, data: { name: 'krgg-api', v: V, rev: REV, db: !!env.DB, key: !!String(env.LOGI_KEY || '').trim(), salon: await salonInfo(env) } }));
    if (path === '/discord' && request.method === 'POST') {
      try { await schema(env); return await discordRoute(env, request, ctx); }
      catch (err) { console.error('krgg-api /discord : ' + (err && err.stack || err)); return new Response('error', { status: 500 }); }
    }
    if (request.method !== 'POST') return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    const now = Date.now();
    let out;
    try {
      await schema(env);
      const req = await body(request);
      if (!req || typeof req !== 'object') throw new Error('invalid_text');
      if (path === '/google') out = { ok: true, data: await fromGoogle(env, req, now) };
      else if (path === '/' || path === '/api') out = { ok: true, data: await route(env, req, now) };
      else return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    } catch (err) {
      const e = fail(err);
      if (!/^[a-z_]+$/.test(e.error)) console.error('krgg-api : ' + (err && err.stack || err));
      out = e;
    }
    return reply(out);
  },
  // Cron (toutes les 5 min) : salon Discord des stockpiles
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => { await schema(env); await syncChannel(env, Date.now()); })().catch(err => console.error('krgg-api cron : ' + (err && err.stack || err))));
  }
};
