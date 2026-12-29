// KRGG HOME - annonce des commandes Facilities sur Discord (Worker « krgg-api »), demande d'Ari du 29 décembre 2026 : un petit message
// dans le salon « facilities » à chaque nouvelle commande passée sur le site : qui, pour quand, quoi, où livrer, commentaire, et un
// bouton vers la page. Jamais modifié ni supprimé ensuite ; rien quand une commande est modifiée, acceptée, lancée, livrée ou annulée.
// Aucune mention. Message en texte simple, pas en boîte (Components V2) comme les autres salons : Discord laisse vide la notification du
// téléphone pour une boîte (discord-api-docs, issue 7854, encore ouverte en décembre 2026).
// Envoi : la commande et sa ligne dans la file (table meta, dco:q:<commande>) sont écrites ensemble (order.js) ; le message part juste
// après la réponse au site (index.js), donc Discord en panne ne gêne jamais une commande. Pas parti : le Cron (5 min) réessaie, PASSE
// annonces par passage, celles qui attendent depuis le plus longtemps d'abord, pendant GARDE. Commande supprimée, livrée ou annulée
// entre-temps : plus d'annonce. Envoyée : ligne retirée de la file. Réponse de Discord perdue : nouvel essai avec le même nonce (Discord
// ne crée pas deux fois le même message à quelques minutes d'intervalle).
// Le Cron prépare aussi la suite, sans rien envoyer : icône de l'outil créée sur le bot, et droit d'écrire dans le salon vérifié une fois,
// puis toutes les heures tant qu'il manque (visible dans /ping).
// Réglage : ORDER_CHANNEL (wrangler.jsonc, salon donné par Ari ; pas secret ; vide : pas d'annonce).
// Table meta : dco:q:<commande> (à annoncer, at : dernier essai), dco:droits (salon vérifié), dco:last (dernier essai, visible dans /ping).

import C from '../../data/couts.json' with { type: 'json' };
import { arr, obj } from './util.js';
import { db, all, metaPut } from './db.js';
import { SITE, md, cut, ts, emoKit, emojis, dc, runOf } from './salon.js';
import { item, big, resName, nf, caisses } from './salon-todo.js';
import { verifier, aVerifier } from './salon-mot.js';

const FILE = 'dco:q:', DROITS = 'dco:droits', LAST = 'dco:last';
const ATTENTE = 6e4;             // Cron : annonces qui attendent depuis 1 min au moins (l'envoi juste après la commande est passé)
const GARDE = 24 * 36e5;         // plus annoncée 24 h après la commande
const PASSE = 3;                 // annonces par passage du Cron
const MONTRES = 5;               // objets d'un message ; au-delà : les 4 premiers « et N autres objets »
const SANS_APERCU = 1 << 2;      // pas d'aperçu d'un lien écrit dans le commentaire
const EMO_CMD = { k_tool_order: ['img/bot/tool-order.png', ''] };

const salon = env => String(env.ORDER_CHANNEL || '').trim();
export const orderReady = env => !!String(env.DISCORD_BOT_TOKEN || '').trim() && /^\d{5,25}$/.test(salon(env));

/* ---------- message ---------- */
// liquides des installations (comme facOutputs de js/couts.js), en litres
const LIQ = new Set(C.batiments.filter(b => b.type === 'installation').flatMap(b => [...(b.recettes || []), ...(b.mods || []).flatMap(m => m.recettes)])
  .flatMap(r => r.s).filter(s => s[2] === 2).map(s => s[0]));
// même unité que sur le site (qtyText de js/commandes.js) : litres, caisses, ou nombre (véhicules, structures, ce qui n'est pas en caisse)
const quantite = (key, o, n) => LIQ.has(key) ? nf(n) + ' L' : o.crate && !big(o) ? caisses(n) : '×' + nf(n);

// texte saisi : sur une ligne, au plus n caractères, affiché tel quel
const texte = (s, n) => md(cut(String(s || '').replace(/\s+/g, ' ').trim(), n));

// x : ligne de la table orders
export function build(x, emoMap) {
  const L = arr(x.lines), vus = L.length > MONTRES ? L.slice(0, MONTRES - 1) : L, lieu = texte(x.place, 120), note = texte(x.note, 200);
  const icone = emoKit(emoMap, EMO_CMD).obj('k_tool_order');
  const content = [
    '### Nouvelle commande Facilities',
    `**${texte(x.pseudo, 40) || '?'}** · pour le ${ts(x.due, 'f')} (${ts(x.due)})`,
    ...vus.map(l => { const o = item(l.key); return `- **${texte(resName(o.code), 60)}** · ${quantite(l.key, o, l.n)}`; }),
    L.length > vus.length && `- et ${L.length - vus.length} autres objets`,
    lieu && `-# Livraison : ${lieu}`,
    note && `-# « ${note} »`
  ].filter(Boolean).join('\n');
  return { content, flags: SANS_APERCU, allowed_mentions: { parse: [] },
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Voir les commandes', url: SITE + '#/commandes', ...(icone ? { emoji: icone } : {}) }] }] };
}

/* ---------- file et envoi ---------- */
// à écrire en même temps qu'une nouvelle commande (order.js) ; sans réglage : rien
export const aAnnoncer = (env, id, now) => orderReady(env) ? [metaPut(env, FILE + id, '', now)] : [];

// annonce une commande de la file ; ne lève jamais d'erreur : pas partie, elle reste dans la file pour le Cron
export async function annonce(env, id, now, run = runOf()) {
  if (!orderReady(env)) return;
  const d = db(env), k = FILE + id, fini = d.prepare('DELETE FROM meta WHERE k = ?').bind(k);
  try {
    const x = await d.prepare('SELECT state, lines, due, place, note, created_at, pseudo FROM orders WHERE id = ?').bind(id).first();
    if (!x || x.state === 'delivered' || x.state === 'cancelled' || now - x.created_at > GARDE) { await fini.run(); return; }
    const r = await dc(env, run, 'POST', `/channels/${salon(env)}/messages`, { ...build(x, await emojis(env, run, now, true, EMO_CMD)), nonce: 'cmd-' + id, enforce_nonce: true });
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 160));
    await d.batch([fini, metaPut(env, LAST, JSON.stringify({ at: now, err: '' }), now)]);
  } catch (e) {
    const err = String((e && e.message) || e).slice(0, 300);
    console.error('annonce de la commande ' + id + ' : ' + err);
    await d.batch([d.prepare('UPDATE meta SET at = ? WHERE k = ?').bind(now, k), metaPut(env, LAST, JSON.stringify({ at: now, err }), now)]).catch(() => null);
  }
}

/* ---------- passage (Cron) ---------- */
const lignes = env => all(db(env).prepare("SELECT k, v, at FROM meta WHERE k >= 'dco:' AND k < 'dco;' ORDER BY at"));
const val = (rows, k) => obj((rows.find(r => r.k === k) || {}).v);

export async function orderCron(env, now, run) {
  if (!orderReady(env)) return;
  const rows = await lignes(env), L = [['salon', salon(env)]];
  for (const r of rows.filter(r => r.k.startsWith(FILE) && now - r.at >= ATTENTE).slice(0, PASSE)) await annonce(env, r.k.slice(FILE.length), now, run);
  if (aVerifier(val(rows, DROITS), L, now)) await verifier(env, run, now, L, DROITS).catch(e => console.warn('annonce des commandes : ' + e));
  await emojis(env, run, now, false, EMO_CMD);
}

// pour /ping : salon où le bot peut écrire, annonces en attente, dernier essai (rien de secret)
export async function orderInfo(env) {
  const rows = env.DB ? await lignes(env).catch(() => []) : [];
  return { ready: orderReady(env), droits: (val(rows, DROITS).ok || {}).salon ?? null, attente: rows.filter(r => r.k.startsWith(FILE)).length, last: rows.some(r => r.k === LAST) ? val(rows, LAST) : null };
}
