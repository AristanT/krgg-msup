// KRGG HOME - API de la logistique (Cloudflare Worker « krgg-api », base D1 « krgg » liée sous le nom DB).
// Stockpile all, Todolist et Commande Facilities : le site y envoie les actions stock*, todo* et order* quand LOGI_API est rempli
// dans js/config.js (vide : script Google, comme avant). Carte Engine Room (actions er*, engine.js) : seulement ici. Réponses identiques à celles de apps-script/Code.gs : { ok, data } ou { ok: false, error }.
//
// Adresses :
//   GET  /ping    installation : version (v, rev), base liée (db) et clé partagée avec Google (key) présentes, jamais leurs valeurs
//   POST /        appels du site : { action, session, ... } (session vérifiée par le script Google, voir auth.js) ;
//                 stockList, todoList et orderList : version v du site -> { same } si rien n'a changé (stock.js, todo.js, order.js) ;
//                 stockSalon, erSalon et todoSalon : salon Discord remis à jour juste après une saisie (envoyés par js/api.js) ;
//                 guildRead : membres du serveur Discord et leurs rôles, compte propriétaire seulement (membres.js) ;
//                 med* : médailles Foxhole, officiers seulement, sauf medMine (medailles.js ; Discord : salon-med.js) ;
//                 prom* : promotions des membres, officiers seulement, sauf promMine (promotions.js ; Discord : salon-prom.js)
//   POST /google  appels du script Google, clé LOGI_KEY :
//                 { war, users }  guerre et comptes après un changement (logiPush_ de Code.gs)
//                 { read: 'stock' } stockpiles, objectifs et types d'hexagone pour le bot Discord /stock (stockData_ de Code.gs)
//                 { read: 'discord', path } membres du serveur ou annonces d'un salon, pour l'accueil et les pages des jeux (membres.js)
//   POST /discord clics des salons Discord des stockpiles (menu « Noter un refresh », bouton Annuler), des Engine Rooms (menu
//                 « Noter un plein », bouton Annuler) et des todolists (Valider, fenêtres de saisie, Annuler), transmis par le relais
//                 krgg-relais avec la signature de Discord (salon.js, salon-er.js, salon-todo.js) ; et commandes /médailles,
//                 /setmédailles (salon-med.js) et /setpromotion (salon-prom.js), aussi en anglais (commandes.js les ajoute au serveur)
//   GET  /med/<médailles>.jpg  image de la commande /médailles (med-image.js)
//   GET  /photo/<pid>-<clé>.webp  photo de profil Discord d'une personne, pour les pages Médailles et Promotions (photo de medailles.js)
//   POST /medailles et /promotions  reprises du wiki et de l'ancienne liste, faites et verrouillées en ligne (méta), signées Ed25519 ;
//                 gardées : c'est par elles que les bancs medailles*, promotions* et medailles-site sèment leurs données (clés de test)
// Cron (wrangler.jsonc, toutes les 5 min) : messages des trois salons à jour, appels réseau partagés (chacun passe en premier un coup
// sur trois) ; celui des todolists seulement s'il y a quelque chose à faire (todoCron de salon-todo.js). Avant eux, une fois par jour à
// midi, heure de Paris : classement de la veille du mot du jour dans deux salons (motCron de salon-mot.js) ; et les annonces de commandes
// Facilities qui n'ont pas pu partir juste après la commande (orderCron de salon-order.js). Médailles (medCron de salon-med.js) : pseudos,
// grades et dates d'arrivée des membres relus toutes les 6 h, suite d'une longue annonce, icônes du bot. Promotions (promCron de
// salon-prom.js) : rôles et symboles que le bot n'a pas encore pu changer.
// Secret du Worker (Paramètres > Variables et secrets, type Secret) : LOGI_KEY, la même que la propriété LOGI_KEY du script (fonction logiCle()).
// Salon Discord des stockpiles (type Secret aussi) : DISCORD_BOT_TOKEN, DISCORD_PUBLIC_KEY, STOCK_CHANNEL (voir salon.js) ;
// salon des Engine Rooms : ENGINE_CHANNEL en plus, un autre salon (voir salon-er.js) ; salon des todolists : TODO_CHANNEL (variable
// de wrangler.jsonc, pas secrète, voir salon-todo.js) ; annonce du mot du jour : MOT_CHANNEL_FR et MOT_CHANNEL_EN (de même) ;
// annonce des commandes Facilities : ORDER_CHANNEL (de même, voir salon-order.js).
// Offre gratuite : 100 000 requêtes par jour pour le compte, 10 ms de calcul par requête (l'attente de D1 et du réseau ne compte pas).

import { E, Raw } from './util.js';
import { schema } from './db.js';
import { context, google, keyOk } from './auth.js';
import { stock, readStock } from './stock.js';
import { todo } from './todo.js';
import { order } from './order.js';
import { engine } from './engine.js';
import { syncChannel, discordRoute, lastSync, ready, runOf, CALLS } from './salon.js';
import { syncEngineChannel, lastEngineSync, erReady, ER_CLICKS } from './salon-er.js';
import { syncTodoChannel, lastTodoSync, todoReady, todoCron, TODO_CLICKS } from './salon-todo.js';
import { motCron, motInfo } from './salon-mot.js';
import { annonce, orderCron, orderInfo } from './salon-order.js';
import { guildRead, scriptRead } from './membres.js';
import { medailles, medInfo, repriseWiki, photo } from './medailles.js';
import { salons, voix, annoncer, medCron, medEmojis, medSalonInfo, MED_CLICKS } from './salon-med.js';
import { promotions, promInfo, repriseListe } from './promotions.js';
import { annoncer as annoncerProm, promCron, EMO_PROM, PROM_CLICKS } from './salon-prom.js';
import { image } from './med-image.js';

export const V = 'etape-2';
// numéro du Worker, à augmenter à chaque changement pour voir passer la nouvelle version dans /ping (v reste etape-2 :
// repère historique de la migration, affiché par /ping). 1 : codes des stockpiles à 6 chiffres (16 décembre 2026) ;
// 2 : salon Discord des stockpiles (18 décembre 2026) ; 3 : carte et salon Discord des Engine Rooms (18 décembre 2026) ;
// 4 : salon des Engine Rooms, 10 pleins au plus par clic (18 décembre 2026) ;
// 5 : sessions mal formées refusées sans rien lire, frein sur les sessions inconnues refusées (auth.js, 19 décembre 2026) ;
// 6 : volets dans les salons Discord (une ville = un volet, « Stock suffisant ») et salons remis à jour juste après une saisie du
// site (actions stockSalon et erSalon, 19 décembre 2026) ; 7 : résumé « rien d’urgent » du volet des Engine Rooms (19 décembre 2026) ;
// 8 : salon Discord des todolists (salon-todo.js, action todoSalon, fenêtres de saisie skm:, 19 décembre 2026) ;
// 9 : classement du mot du jour annoncé à midi dans deux salons (salon-mot.js, 22 décembre 2026) ;
// 10 : todolist « Déplacer » créée depuis la fenêtre du train par tout membre (todoTrain, 22 décembre 2026) ;
// 11 : membres du serveur Discord et leurs rôles, lus par le bot (guildRead, membres.js, 23 décembre 2026) ; 12 : pour le compte AristanT_ ;
// 13 : farming d'urgence dans les todolists et leur salon Discord (27 décembre 2026) ;
// 14 : nouvelle commande Facilities annoncée dans le salon « facilities » (salon-order.js, 29 décembre 2026) ;
// 15 : membres du serveur et annonces d'un salon lus pour le script Google (scriptRead, membres.js, 30 décembre 2026) ;
// 16 : médailles Foxhole, page officiers, /médailles, /setmédailles et annonce de fin de guerre (medailles.js, salon-med.js, 31 décembre 2026) ;
// 17 : promotions des membres, page officiers, /setpromotion, rôles et symboles changés par le bot (promotions.js, salon-prom.js, 1er janvier 2027) ;
// 18 : reprise de l'ancienne liste de promotions du Google Doc (promotions.js, 1er janvier 2027) ; 19 : photos de profil Discord (GET /photo/…),
// « proposé 3 fois » sur Discord, commandes des médailles et des promotions aussi en anglais, ajoutées par le bot (commandes.js, 1er janvier 2027) ;
// 20 : « Tout valider » d'une todolist « Déplacer », site et salon Discord (todo.js, salon-todo.js, 2 janvier 2027) ; 21 : salon des todolists
// refait dès la mise en ligne quand sa présentation change (FORME de salon-todo.js) ; 22 : « Qui a aidé ? » dans « Tout valider » (aides.js),
// un seul message Discord par déplacement (2 janvier 2027) ;
// 23 : stockList, todoList et orderList répondent { same } quand rien n'a changé (moins de lectures D1), et retrait d'import.js,
// le transfert du Sheet des stockpiles, terminé le 16 décembre 2026 (2 janvier 2027) ;
// 24 : l'historique des stockpiles ne parcourt plus que les lignes demandées : noms des comptes matérialisés une fois, paquets
// bornés par id et index (pile_id, id) — c'est lui qui a fait atteindre le plafond D1 gratuit le 2 janvier 2027 (stock.js, db.js)
export const REV = 24;

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const send = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });
const fail = err => ({ ok: false, error: String((err && err.message) || err) });
function reply(out) {
  if (out.ok && out.data instanceof Raw) return send('{"ok":true,"data":' + out.data.s + '}');
  return send(JSON.stringify(out));
}

// salon Discord remis à jour à la demande du site, juste après une saisie (stockSalon : stockpiles, erSalon : Engine Rooms,
// todoSalon : todolists) ;
// appel à part de la saisie : chacun garde ses 10 ms de calcul (offre gratuite). Passage en cours : il repasse à la fin.
const SALON = { stockSalon: syncChannel, erSalon: syncEngineChannel, todoSalon: syncTodoChannel };

// appel du site : mêmes étapes que route_ du script (session, compte validé, puis l'outil)
// ctx : tâche de fond du Worker (le salon continue même si la page se ferme), absente dans les bancs de test
export async function route(env, req, now, ip, ctx) {
  const a = String(req.action || '');
  const c = await context(env, req.session, now, ip);
  if (SALON[a]) {
    if (c.u.role !== 'admin' && c.u.role !== 'member') throw E('forbidden');
    const job = SALON[a](env, Date.now(), { run: runOf(CALLS), wait: true, peek: true })
      .then(r => ({ sent: r.sent || 0, edited: r.edited || 0, skipped: r.skipped || '' }), err => { console.error(a + ' : ' + err); return { skipped: 'error' }; });
    if (ctx && ctx.waitUntil) { ctx.waitUntil(job); return { queued: true }; }
    return job;
  }
  if (a === 'guildRead') return guildRead(env, c, req);            // membres du serveur Discord : compte d'Ari seulement
  if (a.indexOf('stock') === 0) return stock(env, c, a, req, now); // stockpiles : tout membre validé ; suppression et objectifs : admins
  if (a.indexOf('todo') === 0) return todo(env, c, a, req, now);   // todolists : tout membre voit, valide et en crée depuis le train, les admins gèrent
  if (a.indexOf('order') === 0) {                                  // commandes Facilities : tout membre commande, les admins traitent
    const x = await order(env, c, a, req, now);
    if (a === 'orderSave' && !req.id) {                            // nouvelle commande : annoncée sur Discord, sans faire attendre le site
      const job = annonce(env, x.id, now);
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    }
    return x;
  }
  if (/^er[A-Z]/.test(a)) return engine(env, c, a, req, now);      // carte Engine Room : tout membre pose et saisit, dépôts : admins
  if (/^med[A-Z]/.test(a)) return medailles(env, c, a, req, now, { salons, voix, annoncer });   // médailles : officiers, sa propre fiche pour tous
  if (/^prom[A-Z]/.test(a)) {                                      // promotions : pareil ; les rôles commencés se finissent même si la page se ferme
    const x = promotions(env, c, a, req, now, { salons, voix, annoncer: annoncerProm });
    if (ctx && ctx.waitUntil) ctx.waitUntil(x.catch(() => null));
    return x;
  }
  throw new Error(c.u.role !== 'admin' ? 'forbidden' : 'unknown_action');
}

// appel du script Google (clé LOGI_KEY)
async function fromGoogle(env, req, now) {
  if (!keyOk(env, req.key)) throw E('forbidden');
  if (req.read === 'stock') return readStock(env);
  if (req.read === 'discord') return scriptRead(env, req.path);
  return google(env, req, now);
}

async function body(request) {
  return JSON.parse(await request.text());
}

// /ping : réglages des salons Discord présents ou non (jamais leurs valeurs) et dernier passage
async function salonInfo(env) {
  const has = k => !!String(env[k] || '').trim();
  return { ready: ready(env), token: has('DISCORD_BOT_TOKEN'), pub: has('DISCORD_PUBLIC_KEY'), channel: has('STOCK_CHANNEL'), last: env.DB ? await lastSync(env) : null,
    engine: { ready: erReady(env), channel: has('ENGINE_CHANNEL'), last: env.DB ? await lastEngineSync(env) : null },
    todo: { ready: todoReady(env), channel: has('TODO_CHANNEL'), last: env.DB ? await lastTodoSync(env) : null },
    mot: await motInfo(env), order: await orderInfo(env), med: env.DB ? { ...await medInfo(env), ...await medSalonInfo(env) } : null, prom: env.DB ? await promInfo(env) : null };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    if (path === '/ping') return send(JSON.stringify({ ok: true, data: { name: 'krgg-api', v: V, rev: REV, db: !!env.DB, key: !!String(env.LOGI_KEY || '').trim(), salon: await salonInfo(env) } }));
    if (path === '/discord' && request.method === 'POST') {
      try { await schema(env); return await discordRoute(env, request, ctx, [ER_CLICKS, TODO_CLICKS, MED_CLICKS, PROM_CLICKS]); }
      catch (err) { console.error('krgg-api /discord : ' + (err && err.stack || err)); return new Response('error', { status: 500 }); }
    }
    const img = path.startsWith('/med/') ? image : path.startsWith('/photo/') ? photo : null;
    if (img && request.method === 'GET') return await img(env, path).catch(() => null) || new Response('introuvable', { status: 404 });
    if (request.method !== 'POST') return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    const now = Date.now();
    let out;
    try {
      await schema(env);
      const req = await body(request);
      if (!req || typeof req !== 'object') throw new Error('invalid_text');
      if (path === '/google') out = { ok: true, data: await fromGoogle(env, req, now) };
      else if (path === '/medailles') out = { ok: true, data: await repriseWiki(env, req, now) };
      else if (path === '/promotions') out = { ok: true, data: await repriseListe(env, req, now) };
      else if (path === '/' || path === '/api') out = { ok: true, data: await route(env, req, now, request.headers.get('CF-Connecting-IP'), ctx) };
      else return send(JSON.stringify({ ok: false, error: 'unknown_action' }), 404);
    } catch (err) {
      const e = fail(err);
      if (!/^[a-z_]+$/.test(e.error)) console.error('krgg-api : ' + (err && err.stack || err));
      out = e;
    }
    return reply(out);
  },
  // Cron (toutes les 5 min) : salons Discord des stockpiles, des Engine Rooms et des todolists, CALLS appels réseau pour les trois
  // (offre gratuite : 50 par appel du Worker) ; chacun passe en premier un coup sur trois, pour qu'un gros envoi de l'un ne bloque
  // pas les autres ; todolists : seulement s'il y a quelque chose à faire (todoCron). Mot du jour annoncé : les salons attendent le
  // passage suivant, 5 min après (chacun garde ses 10 ms de calcul). Commandes Facilities : annonces en attente seulement (orderCron).
  // Promotions (promCron) : seulement s'il reste des rôles à changer. Médailles (medCron) : un passage sur deux au plus ; les salons attendent
  // alors aussi le suivant
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await schema(env);
      const run = runOf(CALLS), all = [syncChannel, syncEngineChannel, todoCron], k = Math.floor(Date.now() / 3e5) % 3;
      const mot = await motCron(env, Date.now(), { run }).catch(err => { console.error('krgg-api cron : ' + (err && err.stack || err)); return {}; });
      if (mot.envoi) return;
      const rate = err => console.error('krgg-api cron : ' + (err && err.stack || err));
      await orderCron(env, Date.now(), run).catch(rate);
      if (await promCron(env, Date.now(), run).catch(rate)) return;
      if (await medCron(env, Date.now(), run).catch(rate)) return;
      const list = [...all.slice(k), ...all.slice(0, k)];
      for (const f of list) await f(env, Date.now(), { run }).catch(rate);
      await medEmojis(env, Date.now(), run).catch(rate);
      await medEmojis(env, Date.now(), run, EMO_PROM).catch(rate);
    })().catch(err => console.error('krgg-api cron : ' + (err && err.stack || err))));
  }
};
