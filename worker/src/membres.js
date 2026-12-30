// KRGG HOME - membres du serveur Discord et leurs rôles, lus par le bot (Worker « krgg-api »), demande d'Ari du 23 décembre 2026 :
// tenir à jour la liste des officiers sur le wiki (krgg.wiki, page Membres). Lecture seule, réservée au compte d'Ari (AristanT_).
// Action guildRead { session, what, after ou q } : la réponse de Discord est rendue telle quelle, sans être relue (10 ms de calcul par
// requête, offre gratuite) ; c'est l'appelant qui trie.
//   what 'roles'    rôles du serveur (identifiant, nom, couleur, position)
//   what 'counts'   nombre de membres de chaque rôle
//   what 'search'   membres dont le pseudo commence par q, 1 000 au plus : les pseudos du serveur commencent par le symbole du grade
//                   (⁂, ✬, ≣…), un appel par symbole suffit
//   what 'members'  tous les membres, 1 000 par page (after : dernier identifiant reçu). Discord ne l'accepte que si l'option
//                   « Server Members Intent » du bot est activée (portail Discord > Bot) ; sinon : erreur discord_denied
import { E, raw, str, sha256 } from './util.js';
import { GUILD, dc, runOf } from './salon.js';

// seul compte accepté, même parmi les admins : AristanT_, le compte d'Ari sur KRGG HOME (le compte DC_OWNER de Code.gs en est un autre).
// Empreinte SHA-256 de sa clé « d:<identifiant Discord> », pour ne pas écrire l'identifiant dans ce dépôt public.
// Changer de compte sans toucher au code : variable GUILD_READER du Worker (même forme)
const READER = 'cf17ad6c4657d8fa2376b30a9517de7324bae69ea2db280762f8675a6f090563';
const READ = {
  roles: () => '/roles',
  counts: () => '/roles/member-counts',
  search: p => '/members/search?limit=1000&query=' + encodeURIComponent(str(p.q, 1, 32)),
  members: p => {
    const after = str(p.after === undefined ? '0' : p.after, 1, 20);
    if (!/^\d+$/.test(after)) throw E('invalid_text');
    return '/members?limit=1000&after=' + after;
  }
};

// lectures demandées par le script Google pour le site (adresse /google, clé LOGI_KEY, { read: 'discord', path }) : membres du serveur
// (membres_ de Code.gs, liste des membres d'un jeu) et derniers messages d'un salon (annonces_) ; rien d'autre. Rendues telles quelles aussi
const LIRE = [new RegExp(`^/guilds/${GUILD}/members\\?limit=1000&after=\\d{1,20}$`), /^\/channels\/\d{5,25}\/messages\?limit=\d{1,2}$/];
export async function scriptRead(env, path) {
  path = String(path || '');
  if (!LIRE.some(r => r.test(path))) throw E('unknown_action');
  return lire(env, path);
}

async function lire(env, path) {
  if (!String(env.DISCORD_BOT_TOKEN || '').trim()) throw E('discord_down');
  const r = await dc(env, runOf(3), 'GET', path);
  if (!r.ok) throw E(r.status === 403 ? 'discord_denied' : 'discord_down');
  return raw(await r.text());
}

export async function guildRead(env, c, p) {
  if (await sha256(c.u.email) !== String(env.GUILD_READER || READER)) throw E('forbidden');
  if (!Object.prototype.hasOwnProperty.call(READ, p.what)) throw E('unknown_action');
  return lire(env, '/guilds/' + GUILD + READ[p.what](p));
}
