// KRGG HOME - commandes Discord des médailles et des promotions (Worker « krgg-api »), demande d'Ari du 1er janvier 2027 : les mêmes en français et
// en anglais, chacune avec ses sous-commandes et ses options dans sa langue :
//   /médailles            /medals               tout le serveur
//   /setmédailles joueur  /setmedals player     officiers
//   /setmédailles vocal   /setmedals voice      officiers
//   /setpromotion joueur  /setpromotion player  officiers
//   /setpromotion vocal   /setpromotion voice   officiers
// Ajoutées et tenues à jour sur le serveur par le bot lui-même (commandesCron, à la mise en ligne puis toutes les 6 h) : rien à recoller dans le
// relais krgg-relais, qui transmet ici toute commande qui n'est pas la sienne (version 6 ou plus). botSetup() remet les siennes et enlève les
// autres : elles reviennent au passage suivant. /stock, /tech, /home et /wiki, celles du relais, ne sont jamais touchées.
// Table meta : med:cmd (version, dernier passage, ce qui a été refusé), visible dans /ping.

import { MAX_REASON } from '../../js/medcalc.js';
import { obj } from './util.js';
import { metaGet, metaPut } from './db.js';
import { GUILD, APP, dc } from './salon.js';

const CMD = 'med:cmd', CMD_V = 1, CYCLE = 6 * 36e5;            // CMD_V : à augmenter quand une commande change
const tr = (en, zh) => ({ 'en-US': en, 'en-GB': en, 'zh-CN': zh });
// une commande ou une option dans ses deux langues : fr, en, zh = [nom, description]. La française garde un nom chinois sur un Discord en chinois
// et se décrit dans la langue de Discord ; l'anglaise est tout en anglais. Discord refuse un nom traduit égal à un autre nom de la commande
const deux = (type, fr, en, zh, plus = {}, sous = []) => {
  const o = k => ({ ...plus, ...(sous.length ? { options: sous.flatMap(x => x[k]) } : {}) });
  return [{ type, name: fr[0], name_localizations: { 'zh-CN': zh[0] }, description: fr[1], description_localizations: tr(en[1], zh[1]), ...o(0) }, { type, name: en[0], description: en[1], ...o(1) }];
};
const qui = (fr, en, zh) => deux(6, ['joueur', fr], ['player', en], ['玩家', zh], { required: true });
const MEDAILLE = deux(3, ['médaille', 'Nom de la médaille'], ['medal', 'Name of the medal'], ['勋章', '勋章名称'], { required: true, autocomplete: true });
const RAISON = deux(3, ['raison', 'Pourquoi, facultatif'], ['reason', 'Why, optional'], ['理由', '原因（可选）'], { max_length: MAX_REASON });
const QUAND = deux(3, ['quand', 'Sans choix : tout de suite pour un nouveau, à la réunion pour un membre'], ['when', 'If empty: right now for a newcomer, at the meeting for a member'], ['时间', '不选：新人立即晋升，成员等待会议']);
QUAND[0].choices = [{ name: 'Tout de suite', name_localizations: tr('Right now', '立即'), value: 'now' }, { name: 'À la réunion de fin de guerre', name_localizations: tr('At the end-of-war meeting', '在战争结束会议上'), value: 'reunion' }];
QUAND[1].choices = [{ name: 'Right now', value: 'now' }, { name: 'At the end-of-war meeting', value: 'reunion' }];
const [PROM_FR, PROM_EN] = [0, 1].map(k => [
  deux(1, ['joueur', 'Un joueur : tout de suite, ou à la réunion de fin de guerre'], ['player', 'One player: right now, or at the end-of-war meeting'], ['玩家', '一名玩家：立即，或在战争结束会议上'], {}, [
    qui('Qui monte en grade', 'Who gets promoted', '谁晋升'),
    deux(3, ['grade', 'Son nouveau grade'], ['rank', 'Their new rank'], ['军衔', '新军衔'], { required: true, autocomplete: true }), RAISON, QUAND])[k],
  deux(1, ['vocal', 'Passer Caporal les nouveaux de ton salon vocal'], ['voice', 'Promote the newcomers in your voice channel to Caporal'], ['语音', '将你所在语音频道的新人晋升为 Caporal'], {}, [RAISON])[k]]);
export const COMMANDES = [
  ...deux(1, ['médailles', 'Voir tes médailles Foxhole'], ['medals', 'See your Foxhole medals'], ['勋章', '查看你的 Foxhole 勋章']),
  ...deux(1, ['setmédailles', 'Proposer une médaille, pour un joueur ou tout ton salon vocal'], ['setmedals', 'Propose a medal, for one player or your whole voice channel'], ['提名勋章', '为一名玩家或整个语音频道提名勋章'], {}, [
    deux(1, ['joueur', 'Pour un joueur'], ['player', 'For one player'], ['玩家', '为一名玩家'], {}, [qui('Qui la mérite', 'Who deserves it', '谁应获得'), MEDAILLE, RAISON]),
    deux(1, ['vocal', 'Pour tous ceux de ton salon vocal'], ['voice', 'For everyone in your voice channel'], ['语音', '为你所在语音频道的所有人'], {}, [MEDAILLE, RAISON])]),
  // même nom dans les deux langues : une seule commande, avec les sous-commandes des deux
  { ...deux(1, ['setpromotion', 'Promouvoir un joueur, ou les nouveaux de ton salon vocal'], ['setpromotion', 'Promote a player, or the newcomers in your voice channel'], ['提名晋升', '晋升一名玩家，或你所在语音频道的新人'])[0], options: [...PROM_FR, ...PROM_EN] }
];
const OFFICIERS = ['setmédailles', 'setpromotion', 'setmedals'];

// forme comparable d'une commande ou d'une option, la nôtre ou celle que Discord rend (champs vides absents ou à null)
const nfc = x => String(x || '').normalize('NFC'), langues = l => Object.entries(l || {}).filter(x => x[1]).map(([k, v]) => [k, nfc(v)]).sort();
const forme = x => [nfc(x.name), langues(x.name_localizations), nfc(x.description), langues(x.description_localizations), x.type || 1, !!x.required, !!x.autocomplete, x.max_length || 0,
  (x.choices || []).map(c => [nfc(c.name), langues(c.name_localizations), c.value]), (x.options || []).map(forme)];
const pareil = (a, b) => JSON.stringify(forme(a)) === JSON.stringify(forme(b));

// commandes du serveur comparées aux nôtres ; celle qui manque est ajoutée, celle qui a changé est corrigée sur place (mêmes réglages
// d'Intégrations). Une commande d'officier prend le droit Discord calculé par le relais pour /setmédailles ; il est à « 0 » (personne) quand aucun
// droit ne distingue les officiers : à ouvrir alors dans Paramètres du serveur > Intégrations (cachee). Rend true s'il a changé quelque chose
export async function commandesCron(env, run, now) {
  const c = obj(((await metaGet(env, [CMD]))[CMD] || {}).v);
  if (c.v === CMD_V && now < c.next) return false;
  const base = `/applications/${APP}/guilds/${GUILD}/commands`, r = await dc(env, run, 'GET', base + '?with_localizations=true'), la = r.ok ? await r.json() : null, refus = [];
  let n = 0;
  if (!Array.isArray(la)) refus.push('liste ' + r.status);
  else {
    const de = nom => la.find(x => nfc(x.name) === nom), droit = (OFFICIERS.map(de).find(x => x && x.default_member_permissions) || { default_member_permissions: '0' }).default_member_permissions;
    for (const x of COMMANDES) {
      const y = de(x.name), { type, ...corps } = x;
      if (y && pareil(x, y)) continue;
      const q = y ? await dc(env, run, 'PATCH', `${base}/${y.id}`, { ...corps, name_localizations: x.name_localizations || null, description_localizations: x.description_localizations || null })
        : await dc(env, run, 'POST', base, { type, ...corps, ...(OFFICIERS.includes(x.name) ? { default_member_permissions: droit } : {}) });
      n++;
      if (!q.ok) { refus.push(`/${x.name} ${q.status} ${(await q.text()).slice(0, 120)}`); console.error('commandes Discord : ' + refus[refus.length - 1]); }
    }
    c.cachee = droit === '0';
  }
  // refus : nouvel essai dans une heure
  await metaPut(env, CMD, JSON.stringify({ v: CMD_V, at: now, next: now + (refus.length ? 36e5 : CYCLE), n, ok: !refus.length, ...(refus.length ? { err: refus.join(' · ').slice(0, 300) } : {}), ...(c.cachee ? { cachee: true } : {}) }), now).run();
  return n > 0;
}
// pour /ping
export async function commandesInfo(env) {
  const c = obj(((await metaGet(env, [CMD]).catch(() => ({})))[CMD] || {}).v);
  return c.at ? { ok: !!c.ok && c.v === CMD_V, at: c.at, err: c.err || '', cachee: !!c.cachee } : null;
}
