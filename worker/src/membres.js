// KRGG HOME - membres du serveur Discord et leurs rôles, lus par le bot (Worker « krgg-api »), demande d'Ari du 23 décembre 2026 :
// tenir à jour la liste des officiers sur le wiki (krgg.wiki, page Membres). Lecture seule, réservée au compte propriétaire de l'appli.
// Action guildRead { session, what, after ou q } : la réponse de Discord est rendue telle quelle, sans être relue (10 ms de calcul par
// requête, offre gratuite) ; c'est l'appelant qui trie.
//   what 'roles'    rôles du serveur (identifiant, nom, couleur, position)
//   what 'counts'   nombre de membres de chaque rôle
//   what 'search'   membres dont le pseudo commence par q, 1 000 au plus : les pseudos du serveur commencent par le symbole du grade
//                   (⁂, ✬, ≣…), un appel par symbole suffit
//   what 'members'  tous les membres, 1 000 par page (after : dernier identifiant reçu). Discord ne l'accepte que si l'option
//                   « Server Members Intent » du bot est activée (portail Discord > Bot) ; sinon : erreur discord_denied
import { E, raw, str } from './util.js';
import { GUILD, dc, runOf } from './salon.js';

const OWNER = 'd:882630896421863524';                        // compte propriétaire (DC_OWNER de Code.gs) : le seul accepté, même parmi les admins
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

export async function guildRead(env, c, p) {
  if (c.u.email !== OWNER) throw E('forbidden');
  if (!Object.prototype.hasOwnProperty.call(READ, p.what)) throw E('unknown_action');
  const path = '/guilds/' + GUILD + READ[p.what](p);
  if (!String(env.DISCORD_BOT_TOKEN || '').trim()) throw E('discord_down');
  const r = await dc(env, runOf(3), 'GET', path);
  if (!r.ok) throw E(r.status === 403 ? 'discord_denied' : 'discord_down');
  return raw(await r.text());
}
