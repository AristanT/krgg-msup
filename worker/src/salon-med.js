// KRGG HOME - médailles Foxhole sur Discord (Worker « krgg-api »), demande d'Ari du 31 décembre 2026 (maquettes validées) :
//   /médailles            tout le serveur : ses propres médailles (image, noms par branche), visible seulement par soi ; un bouton les
//                         montre dans le salon
//   /setmédailles joueur  officiers : propose une médaille pour quelqu'un ; Annuler et Remettre sur la réponse
//   /setmédailles vocal   officiers : propose une médaille pour tous ceux du salon vocal où est l'officier, après avoir retiré ceux qui
//                         ne doivent pas l'avoir
//   annonce               fin de guerre, depuis le site : médailles acceptées en réunion, dans le salon choisi par l'officier
// Mêmes commandes en anglais, avec une réponse en anglais : /medals, /setmedals player, /setmedals voice (anglais, plus bas). Joueurs déjà
// proposés pour la même médaille par d'autres officiers : dit avant et après avoir proposé (« Proposé 3 fois, avec … »).
// Commandes et clics (custom_id sku:md:…) reçus par le relais krgg-relais (version 6 ou plus), transmis ici avec la signature de Discord
// (discordRoute de salon.js) ; l'officier est reconnu à ses rôles Discord, les mêmes que les admins de KRGG HOME (DC_ADMINS de Code.gs).
//
// Présents d'un salon vocal : Discord ne les donne que par sa « gateway » (WebSocket), pas par une simple requête. Le Worker s'y connecte
// quelques secondes, prend la liste envoyée à la connexion (GUILD_CREATE) et la garde 20 s. Le bot y est réglé « invisible ».
// Annonce : message simple d'abord (les mentions préviennent les joueurs et la notification du téléphone n'est pas vide, voir
// salon-order.js), transformé juste après en message en boîte avec les icônes. Rien n'est écrit sur les fiches si Discord refuse le premier
// message ; la suite d'une longue annonce est terminée par le Cron si Discord ralentit.
// Table meta : med:voix (présents, 20 s) et med:v:<jeton> (choix en cours de /setmédailles vocal, 30 min), effacés ensuite par le Cron ;
// med:salons (salons où le bot peut écrire), med:salon (dernier salon choisi), med:job (annonce à finir), med:lock, med:gate (dernier essai
// de la gateway, visible dans /ping).

import MED from '../../data/medailles.json' with { type: 'json' };
import { LI, NO_RANK, MAX_REASON, MAX_TO, MAX_MSG, ANN, clean, own, short, canGive, annName, annLines } from '../../js/medcalc.js';
import { E, norm, obj, arr, newId, str } from './util.js';
import { db, all, metaGet, metaPut, schemaMed } from './db.js';
import { GUILD, APP, SITE, V2, BUDGET, md, cut, ts, byName, langFor, emoKit, emojis, dc, answer, publier, note, lock, unlock, runOf } from './salon.js';
import { peutEcrire } from './salon-mot.js';
import { lienImage } from './med-image.js';
import { personnes, depuis, photoDe, didOf, autres, proposer, annuler, remettre, bump, membresCron, VER, DERNIERE, OUVERT } from './medailles.js';
import { commandesCron, commandesInfo } from './commandes.js';

export const OFFICIERS = ['1063679626884436050', '1447590668083003493', '1447590671874658365', '816614320217260072'];   // admin, modo, Foxhole GM, Officer FOX
export const LISTE = 25; const MENUS = MAX_TO / LISTE;           // joueurs par menu (Discord : 25), menus d'un même message
export const CHOIX_MS = 30 * 6e4; const VOIX_MS = 20e3, SALONS_MS = 10 * 6e4, GATE_MS = 6 * 36e5, GATE_JOUR = 400;
const GATEWAY = 'https://gateway.discord.gg/?v=10&encoding=json';   // variable DISCORD_GATEWAY du Worker : autre adresse (banc de test)
const BRANCHES = [1, 2, 3, 0, 4, 5];                // ordre des suggestions : les plus données d'abord
// icônes dans le texte de l'annonce : emojis du bot, créés par le Cron
const EMO_MED = Object.fromEntries(MED.m.filter(m => canGive(MED, m.id)).map(m => ['k_med_' + m.id, [`img/bot/med-${m.id}.png`, '']]));

/* ---------- textes ---------- */
const s = n => n > 1 ? 's' : '';
// « proposé n fois », aussi pour les promotions (salon-prom.js) ; par : les autres officiers ; k joueurs ; l : leurs noms, si ce n'est pas tout le monde
export const FOIS = {
  fr: (n, par, k, l) => `**Proposé${s(k)} ${n} fois**, avec ${par}${l ? ` : ${l}` : ''}`,
  en: (n, par, k, l) => `**Proposed ${n} times**, with ${par}${l ? `: ${l}` : ''}`,
  zh: (n, par, k, l) => `**已被提名 ${n} 次**（还有 ${par}）${l ? `：${l}` : ''}`
};
const T = {
  fr: {
    no: 'Commande réservée aux officiers.', err: 'Erreur inattendue, réessaie dans un moment.',
    mine: 'Tes médailles', of: n => `Médailles de ${n}`, n: k => `${k} médaille${s(k)}`, since: d => `dans le régiment depuis le ${d}`,
    none: 'Aucune médaille pour le moment : les officiers les proposent pendant la guerre et les remettent à la fin.', alt: n => `Les médailles de ${n}`,
    open: 'Ouvrir dans KRGG HOME', show: 'Montrer dans le salon', shown: 'Visible dans le salon', own: 'Voir mes médailles',
    added: n => n > 1 ? `${n} propositions ajoutées` : 'Proposition ajoutée', later: 'À valider à la réunion de fin de guerre',
    gone: n => n > 1 ? `${n} propositions annulées` : 'Proposition annulée', again: 'Tu l’as déjà proposée', againT: r => r ? 'Ta raison est à jour.' : 'Elle attend la réunion de fin de guerre.',
    dont: k => k > 1 ? `${k} autres étaient déjà proposées par toi.` : '1 autre était déjà proposée par toi.',
    for: (m, l) => `${m} pour ${l}`, list: 'Voir les propositions', undo: 'Annuler', redo: 'Remettre', late: 'Trop tard : cette proposition a été annoncée ou retirée depuis.',
    has: (l, n) => n > 1 ? `${n} l’ont déjà : ${l}` : `Déjà obtenue par ${l}`, medal: 'Médaille introuvable : choisis-la dans la liste proposée.', bot: 'Un bot ne reçoit pas de médaille.',
    voice: c => `${c}, le salon où tu es`, out: 'Retire ceux qui ne doivent pas l’avoir', pick: 'Choisis les joueurs', players: n => `${n} joueur${s(n)}`,
    go: n => `Proposer pour ${n} joueur${s(n)}`, all: 'Tout remettre', alone: c => `Il n’y a personne d’autre dans ${c}.`,
    novoice: 'Tu n’es dans aucun salon vocal : rejoins-en un, puis relance la commande.', old: 'Cette liste a expiré : relance /setmédailles vocal.',
    gate: 'Discord ne donne pas la liste des salons vocaux pour le moment. Réessaie dans un instant, ou passe par /setmédailles joueur.',
    times: FOIS.fr, also: (par, n, k, l) => `**${par}** ${n > 1 ? 'ont' : 'a'} déjà proposé ${l || (k > 1 ? `ces ${k} joueurs` : 'ce joueur')}.`, plus: 'Ta proposition s’ajoute.', more: k => `${k} autre${s(k)}`,
    and: l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1], quote: r => `« ${r} »`
  },
  en: {
    no: 'This command is for officers only.', err: 'Unexpected error, try again in a moment.',
    mine: 'Your medals', of: n => `${n}’s medals`, n: k => `${k} medal${s(k)}`, since: d => `in the regiment since ${d}`,
    none: 'No medal yet: officers propose them during the war and award them when it ends.', alt: n => `${n}’s medals`,
    open: 'Open in KRGG HOME', show: 'Show in channel', shown: 'Visible in the channel', own: 'See my medals',
    added: n => n > 1 ? `${n} proposals added` : 'Proposal added', later: 'To be approved at the end-of-war meeting',
    gone: n => n > 1 ? `${n} proposals undone` : 'Proposal undone', again: 'You already proposed it', againT: r => r ? 'Your reason is up to date.' : 'It is waiting for the end-of-war meeting.',
    dont: k => k > 1 ? `You had already proposed ${k} others.` : 'You had already proposed 1 other.',
    for: (m, l) => `${m} for ${l}`, list: 'See the proposals', undo: 'Undo', redo: 'Put back', late: 'Too late: this proposal has since been announced or removed.',
    has: (l, n) => n > 1 ? `${n} already have it: ${l}` : `Already earned by ${l}`, medal: 'Medal not found: pick it from the suggested list.', bot: 'Bots do not get medals.',
    voice: c => `${c}, the channel you are in`, out: 'Remove those who should not get it', pick: 'Pick the players', players: n => `${n} player${s(n)}`,
    go: n => `Propose for ${n} player${s(n)}`, all: 'Put everyone back', alone: c => `There is nobody else in ${c}.`,
    novoice: 'You are not in a voice channel: join one, then run the command again.', old: 'This list has expired: run /setmedals voice again.',
    gate: 'Discord is not giving the voice channel list right now. Try again in a moment, or use /setmedals player.',
    times: FOIS.en, also: (par, n, k, l) => `**${par}** already proposed ${l || (k > 1 ? `these ${k} players` : 'this player')}.`, plus: 'Your proposal is added.', more: k => `${k} other${s(k)}`,
    and: l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1], quote: r => `“${r}”`
  },
  zh: {
    no: '此命令仅限军官使用。', err: '意外错误，请稍后再试。',
    mine: '你的勋章', of: n => `${n} 的勋章`, n: k => `${k} 枚勋章`, since: d => `${d}加入军团`,
    none: '还没有勋章：军官在战争期间提名，战争结束时颁发。', alt: n => `${n} 的勋章`,
    open: '在 KRGG HOME 中打开', show: '在频道中展示', shown: '已在频道中展示', own: '查看我的勋章',
    added: n => n > 1 ? `已添加 ${n} 个提名` : '已添加提名', later: '等待战争结束会议审核',
    gone: n => n > 1 ? `已撤销 ${n} 个提名` : '已撤销提名', again: '你已经提名过', againT: r => r ? '理由已更新。' : '正在等待战争结束会议。',
    dont: k => `另外 ${k} 个你之前已提名。`,
    for: (m, l) => `${m}：${l}`, list: '查看提名', undo: '撤销', redo: '恢复', late: '太晚了：此提名已公布或已被移除。',
    has: (l, n) => n > 1 ? `${n} 人已拥有：${l}` : `${l} 已拥有`, medal: '找不到该勋章：请从建议列表中选择。', bot: '机器人不能获得勋章。',
    voice: c => `${c}，你所在的频道`, out: '移除不应获得的人', pick: '选择玩家', players: n => `${n} 名玩家`,
    go: n => `为 ${n} 名玩家提名`, all: '全部恢复', alone: c => `${c} 中没有其他人。`,
    novoice: '你不在任何语音频道中：请先加入一个，然后重新运行命令。', old: '此列表已过期：请重新运行命令。',
    gate: 'Discord 暂时没有提供语音频道列表。请稍后再试，或使用单个玩家的命令。',
    times: FOIS.zh, also: (par, n, k, l) => `**${par}** 已提名${l || (k > 1 ? `这 ${k} 名玩家` : '该玩家')}。`, plus: '你的提名会一并计入。', more: k => `另外 ${k} 人`,
    and: l => l.join('、'), quote: r => `“${r}”`
  }
};
// commandes en anglais, quelle que soit la langue de Discord : leurs noms sont ramenés aux français dès l'arrivée ; la réponse reste en anglais,
// et après un clic aussi (« :en » à la fin du custom_id des boutons : t.en). Rend [interaction, en anglais ou non]
const NOMS_EN = { medals: 'médailles', setmedals: 'setmédailles', player: 'joueur', voice: 'vocal', medal: 'médaille', reason: 'raison', rank: 'grade', when: 'quand' };
export function anglais(i) {
  const d = i.data || {}, o = d.options || [];
  if (d.custom_id) return [i, /:en$/.test(d.custom_id)];
  if (!NOMS_EN[d.name] && !NOMS_EN[(o[0] || {}).name]) return [i, false];
  const fr = l => l.map(x => ({ ...x, name: NOMS_EN[x.name] || x.name, ...(x.options ? { options: fr(x.options) } : {}) }));
  return [{ ...i, data: { ...d, name: NOMS_EN[d.name] || d.name, options: fr(o) } }, true];
}
export const textes = (T, L, en) => en ? { ...T.en, en: ':en' } : { ...T[L], en: '' };
// passages du Cron (membres du serveur, icônes) : variable MEDAILLES de wrangler.jsonc ; commandes et annonce : le jeton du bot suffit
export const actif = env => !!(String(env.DISCORD_BOT_TOKEN || '').trim() && String(env.MEDAILLES || '').trim());
const LIEN = SITE + '#/medailles';
export const lien = (label, url) => ({ type: 2, style: 5, label, url }), bouton = (label, id, style = 2, off = false) => ({ type: 2, style, label, custom_id: id, ...(off ? { disabled: true } : {}) });
export const rang = l => ({ type: 1, components: l }), txt = content => ({ type: 10, content });
const icone = m => ({ type: 11, media: { url: `${SITE}img/medailles/${m}.webp` } });   // image de la médaille à droite du texte
export const pseudo = p => md(clean(p.name));
export const officier = i => ((i.member || {}).roles || []).some(r => OFFICIERS.includes(r));
export const guerre = async env => Number(obj(((await metaGet(env, ['war'])).war || {}).v).n) || 0;

/* ---------- /médailles ---------- */
// carte des médailles d'une personne ; pub : montrée dans le salon (pas de bouton pour la montrer, lien vers sa propre fiche pour chacun)
async function carte(env, i, t, L, now, pub, montre) {
  const m = depuis(i.member), p = await db(env).prepare(`SELECT p.joined, (SELECT group_concat(g.m, ' ') FROM med_given g WHERE g.pid = p.pid AND g.off = 0) AS m
    FROM med_people p WHERE p.did = ?`).bind(m.did).first() || { joined: 0, m: '' };
  // date d'arrivée : la plus ancienne connue (wiki ou Discord), seulement pour quelqu'un du régiment
  const dates = [p.joined, m.joined].filter(x => x > 0), depuisLe = (m.rank < NO_RANK || p.m) && dates.length ? Math.min(...dates) : 0;
  const o = own(MED, p.m, depuisLe, now), n = o.reduce((a, x) => a + x.n, 0), nom = pseudo(m);
  const kids = [{ type: 12, items: [{ media: { url: SITE + 'img/medailles/medailles.jpg' } }] },
    txt(`## ${pub ? t.of(nom) : t.mine}\n-# ${[t.n(n), depuisLe && t.since(ts(depuisLe, 'D'))].filter(Boolean).join(' · ')}`)];
  if (o.length) {
    kids.push({ type: 12, items: [{ media: { url: lienImage(o.map(x => x.id)) }, description: cut(t.alt(clean(m.name)), 200) }] });
    kids.push(txt(MED.br.map((b, k) => { const l = o.filter(x => x.b === k); return l.length && `**${b[1 + LI[L]]}**\n${l.map(x => short(MED, x.id, L) + (x.n > 1 ? ` ×${x.n}` : '')).join(', ')}`; }).filter(Boolean).join('\n')));
  } else kids.push(txt(t.none));
  kids.push(rang(pub ? [lien(t.own, LIEN + '/moi')] : [lien(t.open, LIEN + '/moi'), ...(o.length ? [bouton(montre ? t.shown : t.show, 'sku:md:pub' + (t.en && ':' + t.en), 2, montre)] : [])]));
  return kids;
}

/* ---------- /setmédailles : médaille demandée ---------- */
const plat = x => norm(x);
const NOMS = MED.m.filter(m => canGive(MED, m.id)).sort((a, b) => BRANCHES.indexOf(a.b) - BRANCHES.indexOf(b.b));   // tri stable : ordre de la liste dans chaque branche
// choix proposés pendant la frappe : nom et branche, dans la langue de la personne ; nom dans une autre langue aussi reconnu
export function suggest(env, i) {
  if (!officier(i)) return [];
  let en; [i, en] = anglais(i);
  const L = LI[en ? 'en' : langFor(i)], o = (((i.data || {}).options || [])[0] || {}).options || [], f = o.find(x => x.focused) || {}, q = plat(f.value);
  const note = m => { const n = plat(m.s[L]); return !q ? 0 : n.startsWith(q) ? 0 : n.includes(q) ? 1 : [...m.s, ...m.n].some(x => plat(x).includes(q)) ? 2 : plat(MED.br[m.b][1 + L]).startsWith(q) ? 3 : 9; };
  return NOMS.map(m => [note(m), m]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 25).map(([, m]) => ({ name: cut(`${m.s[L]} · ${MED.br[m.b][1 + L]}`), value: m.id }));
}
// valeur reçue : choix de la liste, ou nom tapé sans choisir
function medaille(v) {
  if (canGive(MED, v)) return String(v);
  const q = plat(String(v || '').split('·')[0]);
  if (!q) return '';
  const x = NOMS.find(m => [...m.s, ...m.n].some(n => plat(n) === q)) || NOMS.find(m => m.s.some(n => plat(n).startsWith(q)));
  return x ? x.id : '';
}
export const option = (i, k) => ((((i.data || {}).options || [])[0] || {}).options || []).find(x => x.name === k);
export const raison = i => str(((option(i, 'raison') || {}).value || '').toString().replace(/\s+/g, ' ').slice(0, MAX_REASON), 0, MAX_REASON);

// noms d'une liste, coupée à max caractères : « Mira, Dunmore et 12 autres »
function court(t, l, max = 600) {
  let n = 0;
  for (let c = 0; n < l.length && (c += l[n].length + 2) <= max;) n++;
  return t.and(n < l.length ? [...l.slice(0, n), t.more(l.length - n)] : l);
}
// ce que d'autres officiers ont déjà proposé aux joueurs P, regroupé par officiers : [[officiers], [joueurs]], le plus d'officiers d'abord ; A : autres()
export function groupes(A, P) {
  const de = new Map(), G = new Map();
  A.forEach(x => de.set(x.pid, [...(de.get(x.pid) || []), x]));
  P.forEach(p => { const l = de.get(p.pid); if (!l) return; const k = l.map(x => x.who).sort().join(); if (!G.has(k)) G.set(k, [l.map(pseudo), []]); G.get(k)[1].push(pseudo(p)); });
  return [...G.values()].sort((a, b) => b[0].length - a[0].length || b[1].length - a[1].length);
}
// « proposé n fois » : une ligne par groupe ; les noms des joueurs seulement si ce n'est pas tout le monde (sur : nombre de joueurs)
export const lignesFois = (t, G, sur) => G.slice(0, 4).map(([par, l]) => t.times(par.length + 1, t.and(par), l.length, l.length < sur ? court(t, l, 250) : '')).join('\n');

// réponse après une proposition : pour qui, raison, boutons ; r : { lot, n, again } ; G : groupes()
function faite(t, L, m, r, noms, deja, raison, G) {
  const neuf = r.n > r.again, fois = lignesFois(t, G, noms.length);
  return [{ type: 9, components: [txt(`### ${neuf ? t.added(r.n - r.again) : t.again}\n-# ${neuf ? t.later : t.againT(raison)}\n${t.for(`**${md(short(MED, m, L))}**`, court(t, noms, 1200))}${raison ? '\n' + t.quote(md(raison)) : ''}${fois ? '\n' + fois : ''}`)], accessory: icone(m) },
    ...(deja.length || (neuf && r.again) ? [txt([neuf && r.again && t.dont(r.again), deja.length && t.has(court(t, deja), deja.length)].filter(Boolean).map(x => '-# ' + x).join('\n'))] : []),
    rang([lien(t.list, LIEN), ...(neuf ? [bouton(t.undo, 'sku:md:off:' + r.lot + t.en)] : [])])];
}
// personnes (pid) qui ont déjà la médaille
const dAutres = async (env, m, P, did, war) => groupes(await autres(env, ['med_props', 'm', m], P.map(p => p.pid), did, war), P);
const dejaA = async (env, m, pids) => new Set((await all(db(env).prepare('SELECT DISTINCT pid FROM med_given WHERE m = ?1 AND off = 0 AND pid IN (SELECT value FROM json_each(?2))').bind(m, JSON.stringify(pids)))).map(x => x.pid));

async function joueur(env, run, i, t, L, now) {
  const m = medaille((option(i, 'médaille') || {}).value), uid = String((option(i, 'joueur') || {}).value || ''), R = (i.data || {}).resolved || {};
  const u = (R.users || {})[uid], mb = (R.members || {})[uid];
  if (!m) return note(t.medal);
  if (!u || u.bot) return note(t.bot);
  const moi = depuis(i.member), lui = mb ? depuis(mb, u) : { did: uid, name: u.global_name || u.username || '?', rank: NO_RANK, joined: 0, av: photoDe({}, u) };
  const P = await personnes(env, [moi, lui], now), p = P.get(uid), why = raison(i), war = await guerre(env), deja = (await dejaA(env, m, [p.pid])).size;
  const r = await proposer(env, { who: P.get(moi.did).pid, to: [p.pid], ms: [m], reason: why, src: 'discord', war }, now);
  return faite(t, L, m, r, [`<@${uid}>`], deja ? [pseudo(p)] : [], why, await dAutres(env, m, [p], moi.did, war));
}

// Annuler ou Remettre une proposition faite sur Discord
async function bascule(env, i, t, L, lot, remet, now) {
  if (!/^m[a-z0-9]{6,20}$/.test(lot)) return note(t.late);
  const n = await (remet ? remettre : annuler)(env, lot, now);
  const l = await all(db(env).prepare('SELECT q.m, q.war, q.reason, q.state, p.pid, p.did, p.name FROM med_props q JOIN med_people p ON p.pid = q.pid WHERE q.lot = ? ORDER BY q.id').bind(lot));
  if (!n || !l.length) return note(t.late);
  const noms = l.map(x => l.length > 1 ? pseudo(x) : `<@${x.did}>`);
  if (remet) { const d = await dejaA(env, l[0].m, l.map(x => x.pid)); return faite(t, L, l[0].m, { lot, n, again: 0 }, noms, l.filter(x => d.has(x.pid)).map(pseudo), l[0].reason, await dAutres(env, l[0].m, l, depuis(i.member).did, l[0].war)); }
  return [txt(`### ${t.gone(n)}\n-# ${t.for(md(short(MED, l[0].m, L)), court(t, noms, 1200))}`), rang([bouton(t.redo, 'sku:md:on:' + lot + t.en)])];
}

/* ---------- présents des salons vocaux ---------- */
// tableau JSON d'une clé du message, relu seul : le message entier fait plusieurs centaines de Ko (10 ms de calcul, offre gratuite)
export function tableau(x, cle, bon) {
  const q = `"${cle}":[`;
  for (let p = x.indexOf(q); p >= 0; p = x.indexOf(q, p + 1)) {
    const a = p + q.length - 1;
    let n = 0, dans = false;
    for (let k = a; k < x.length; k++) {
      const c = x.charCodeAt(k);
      if (dans) { if (c === 92) k++; else if (c === 34) dans = false; }
      else if (c === 34) dans = true;
      else if (c === 91) n++;
      else if (c === 93 && !--n) { const l = JSON.parse(x.slice(a, k + 1)); if (bon(l)) return l; break; }
    }
  }
  return [];
}
// message GUILD_CREATE du serveur, reçu juste après la connexion
async function gateway(env, run) {
  if (run.n >= run.max) throw E('budget');
  run.n++;
  const r = await fetch(String(env.DISCORD_GATEWAY || GATEWAY), { headers: { Upgrade: 'websocket' } }), ws = r.webSocket;
  if (!ws) throw new Error('gateway ' + r.status);
  try {
    return await new Promise((ok, ko) => {
      const fin = setTimeout(() => ko(new Error('gateway : pas de liste après 9 s')), 9e3), rend = (f, v) => { clearTimeout(fin); f(v); };
      ws.addEventListener('message', ev => {
        const x = typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data);
        if (x.includes('"GUILD_CREATE"') && x.includes(`"id":"${GUILD}"`)) return rend(ok, x);
        if (x.length > 2000) return;                                             // READY, autre serveur
        let o;
        try { o = JSON.parse(x); } catch (e) { return; }
        if (o.op === 10) ws.send(JSON.stringify({ op: 2, d: { token: String(env.DISCORD_BOT_TOKEN).trim(), intents: 1 | 128, properties: { os: 'linux', browser: 'krgg-home', device: 'krgg-home' },
          presence: { status: 'invisible', since: null, activities: [], afk: false } } }));
        else if (o.op === 9 || o.op === 7) rend(ko, new Error('gateway : session refusée (' + o.op + ')'));
      });
      ws.addEventListener('close', ev => rend(ko, new Error('gateway fermée (' + ev.code + ')')));
      ws.addEventListener('error', () => rend(ko, new Error('gateway : connexion perdue')));
      ws.accept();
    });
  } finally { try { ws.close(1000, 'fini'); } catch (e) { /* déjà fermée */ } }
}
// présents, sans les robots : [[salon, [{ did, name, rank, joined, av }]], …] ; aussi pour « Qui a aidé ? » des todolists (aides.js), ouvert à tous :
// connexions comptées par jour (GATE_JOUR), Discord coupe le bot et change son jeton à 1 000
export async function presents(env, run, now) {
  const k = 'med:voix', m = await metaGet(env, [k, 'med:gate']), c = m[k], g = obj((m['med:gate'] || {}).v), jour = Math.floor(now / 864e5), n = g.jour === jour ? Number(g.n) || 0 : 0;
  if (c && now - c.at < VOIX_MS) return arr(c.v);
  if (n >= GATE_JOUR) throw new Error(`gateway : déjà ${n} connexions aujourd’hui`);
  const t0 = Date.now();
  let x, l, noter = (o, plus = []) => db(env).batch([metaPut(env, 'med:gate', JSON.stringify({ at: now, ms: Date.now() - t0, jour, n: n + 1, ...o }), now), ...plus]);
  try {
    x = await gateway(env, run);
    const gens = new Map(tableau(x, 'members', a => !a.length || a[0].user).map(m => [m.user.id, m])), S = new Map();
    for (const v of tableau(x, 'voice_states', a => !a.length || a[0].user_id)) {
      const m = gens.get(v.user_id) || v.member;
      if (!v.channel_id || !m || (m.user || {}).bot) continue;
      S.set(v.channel_id, [...(S.get(v.channel_id) || []), depuis(m)]);
    }
    l = [...S];
    await noter({ ok: true, salons: l.length, presents: l.reduce((n, y) => n + y[1].length, 0), ko: Math.round(x.length / 1024) }, [metaPut(env, k, JSON.stringify(l), now)]);
    return l;
  } catch (e) {
    await noter({ ok: false, err: String((e && e.message) || e).slice(0, 160) }).catch(() => null);
    throw e;
  }
}

/* ---------- /setmédailles vocal ---------- */
// choix en cours : { by, m, why, ch, all: [did], sel: [[did], …] } (un tableau par menu)
export const paquets = l => Array.from({ length: Math.max(1, Math.min(MENUS, Math.ceil(l.length / LISTE))) }, (_, k) => l.slice(k * LISTE, (k + 1) * LISTE));
const garder = (env, tok, c, now) => metaPut(env, 'med:v:' + tok, JSON.stringify(c), now);
async function ecranVocal(env, t, L, tok, c) {
  const dids = [...new Set(c.sel.flat())], P = await all(db(env).prepare('SELECT pid, did, name FROM med_people WHERE did IN (SELECT value FROM json_each(?))').bind(JSON.stringify(dids)));
  P.sort((a, b) => byName(clean(a.name), clean(b.name)));
  const d = await dejaA(env, c.m, P.map(p => p.pid)), deja = P.filter(p => d.has(p.pid)).map(pseudo), n = P.length;
  const G = await dAutres(env, c.m, P, c.by, await guerre(env)), fois = G.slice(0, 4).map(([par, l]) => t.also(t.and(par), par.length, l.length, l.length < n ? court(t, l, 250) : '')).join('\n');
  return [{ type: 9, components: [txt(`### ${t.for(md(short(MED, c.m, L)), t.players(n))}\n-# ${[t.voice(`<#${c.ch}>`), c.why && t.quote(md(c.why))].filter(Boolean).join(' · ')}`)], accessory: icone(c.m) },
    ...(fois ? [txt(`${fois}\n${t.plus}`)] : []),
    txt(t.out),
    ...c.sel.map((l, k) => rang([{ type: 5, custom_id: `sku:md:s${k}:${tok}${t.en}`, placeholder: t.pick, min_values: 0, max_values: LISTE, default_values: l.map(id => ({ id, type: 'user' })) }])),
    ...(deja.length ? [txt(cut(`⚠️ ${t.has(t.and(deja), deja.length)}`, 1200))] : []),
    rang([bouton(cut(t.go(n), 80), 'sku:md:go:' + tok + t.en, 1, !n), bouton(t.all, 'sku:md:all:' + tok + t.en)])];
}
async function vocal(env, run, i, t, L, now) {
  const m = medaille((option(i, 'médaille') || {}).value), moi = depuis(i.member);
  if (!m) return note(t.medal);
  let l;
  try { l = await presents(env, run, now); } catch (e) { console.error('salons vocaux : ' + e); return note(t.gate); }
  const s = l.find(x => x[1].some(p => p.did === moi.did));
  if (!s) return note(t.novoice);
  const avec = s[1].filter(p => p.did !== moi.did).slice(0, MAX_TO);
  if (!avec.length) return note(t.alone(`<#${s[0]}>`));
  await personnes(env, [moi, ...avec], now);
  const tok = newId('v', now), dids = avec.sort((a, b) => byName(clean(a.name), clean(b.name))).map(p => p.did), c = { by: moi.did, m, why: raison(i), ch: s[0], all: dids, sel: paquets(dids) };
  await db(env).batch([garder(env, tok, c, now), db(env).prepare("DELETE FROM meta WHERE k LIKE 'med:v:%' AND at < ?").bind(now - CHOIX_MS)]);
  return ecranVocal(env, t, L, tok, c);
}
async function clicVocal(env, i, t, L, quoi, tok, now) {
  const k = 'med:v:' + tok, r = (await metaGet(env, [k]))[k], c = obj((r || {}).v), moi = depuis(i.member);
  if (!r || now - r.at > CHOIX_MS || c.by !== moi.did) return note(t.old);
  if (quoi === 'go') {
    const P = await all(db(env).prepare('SELECT pid, did, name FROM med_people WHERE did IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...c.sel.flat(), moi.did])));
    const avec = P.filter(p => c.sel.flat().includes(p.did)).sort((a, b) => byName(clean(a.name), clean(b.name)));
    if (!avec.length) return ecranVocal(env, t, L, tok, c);
    const d = await dejaA(env, c.m, avec.map(p => p.pid)), war = await guerre(env);
    const x = await proposer(env, { who: P.find(p => p.did === moi.did).pid, to: avec.map(p => p.pid), ms: [c.m], reason: c.why, src: 'discord', war }, now);
    await db(env).prepare('DELETE FROM meta WHERE k = ?').bind(k).run();
    return faite(t, L, c.m, x, avec.map(pseudo), avec.filter(p => d.has(p.pid)).map(pseudo), c.why, await dAutres(env, c.m, avec, moi.did, war));
  }
  if (quoi === 'all') c.sel = paquets(c.all);
  else {                                                                         // menu : la nouvelle liste remplace la sienne
    const n = Number(quoi.slice(1)), R = (i.data || {}).resolved || {}, l = (Array.isArray(i.data.values) ? i.data.values : []).map(String).filter(id => !((R.users || {})[id] || {}).bot);
    if (!c.sel[n]) return note(t.old);
    const neufs = l.filter(id => !c.all.includes(id) && (R.members || {})[id]).map(id => depuis(R.members[id], R.users[id]));   // quelqu'un d'autre, ajouté à la main
    if (neufs.length) await personnes(env, neufs, now);
    c.sel[n] = l.slice(0, LISTE);
  }
  await garder(env, tok, c, now).run();
  return ecranVocal(env, t, L, tok, c);
}

/* ---------- commandes et clics ---------- */
export async function handle(env, run, i, now) {
  await schemaMed(env);
  let en; [i, en] = anglais(i);
  const L = en ? 'en' : langFor(i), t = textes(T, L, en), d = i.data || {}, [, , quoi = '', arg = ''] = String(d.custom_id || '').split(':'), rend = kids => answer(env, run, i, kids);
  try {
    if (i.type === 2 && d.name === 'médailles') await rend(await carte(env, i, t, L, now, false, false));
    else if (quoi === 'pub') {
      const ok = await publier(env, run, i, await carte(env, i, t, L, now, true, false));
      await rend(await carte(env, i, t, L, now, false, ok));
    } else if (!officier(i)) await rend(note(t.no));
    else if (i.type === 2) await rend(((d.options || [])[0] || {}).name === 'vocal' ? await vocal(env, run, i, t, L, now) : await joueur(env, run, i, t, L, now));
    else if (quoi === 'off' || quoi === 'on') await rend(await bascule(env, i, t, L, arg, quoi === 'on', now));
    else await rend(await clicVocal(env, i, t, L, quoi, arg, now));
  } catch (e) {
    console.error('médailles sur Discord : ' + ((e && e.stack) || e));
    await rend(note(t.err));
  }
  return false;                                                                  // aucun salon à mettre à jour
}
export const MED_CLICKS = { re: /^sku:md:/, cmd: ['médailles', 'setmédailles', 'medals', 'setmedals'], handle, suggest };

/* ---------- salons (site) ---------- */
const lire = async (env, run, path) => { const r = await dc(env, run, 'GET', path); if (!r.ok) throw E(r.status === 403 ? 'discord_denied' : 'discord_down'); return r.json(); };
// salons vocaux où il y a au moins un joueur du régiment : [[nom du salon, [pid]], …]
export async function voix(env, now) {
  const run = runOf();
  let l;
  try { l = await presents(env, run, now); } catch (e) { console.error('salons vocaux : ' + e); throw E('discord_down'); }
  l = l.filter(x => x[1].some(p => p.rank < NO_RANK)).slice(0, 12);
  if (!l.length) return { l: [] };
  const P = await personnes(env, l.flatMap(x => x[1]), now), noms = await Promise.all(l.map(x => lire(env, run, '/channels/' + x[0]).then(c => c.name, () => '?')));
  return { l: l.map(([, g], k) => [String(noms[k]), g.map(p => P.get(p.did).pid)]).sort((a, b) => b[1].length - a[1].length || byName(a[0], b[0])) };
}
// salons où le bot peut écrire, dans l'ordre de Discord : { l: [[id, nom, catégorie]], ch: choisi d'office } ; cle : dernier salon choisi par
// cet outil (promotions : prom:salon), sinon celui des médailles
const TEXTE = [0, 5];
export async function salons(env, now, cle = 'med:salon') {
  const m = await metaGet(env, ['med:salons', 'med:salon', cle]), g = m['med:salons'];
  let l = g && now - g.at < SALONS_MS ? arr(g.v) : null;
  if (!l) {
    const run = runOf(), [C, R, bot] = await Promise.all([lire(env, run, `/guilds/${GUILD}/channels`), lire(env, run, `/guilds/${GUILD}/roles`), lire(env, run, `/guilds/${GUILD}/members/${APP}`)]);
    const cat = new Map(C.filter(c => c.type === 4).map(c => [c.id, c])), place = c => ((cat.get(c.parent_id) || {}).position ?? -1) * 1e4 + c.position;
    l = C.filter(c => TEXTE.includes(c.type) && peutEcrire(c, bot, R)).sort((a, b) => place(a) - place(b)).map(c => [c.id, c.name, (cat.get(c.parent_id) || {}).name || '']);
    await metaPut(env, 'med:salons', JSON.stringify(l), now).run();
  }
  const der = (m[cle] || m['med:salon'] || {}).v, pts = c => (/annonce/.test(norm(c[1])) ? 2 : /announce/.test(norm(c[1])) ? 1 : 0) + (/fox/.test(norm(c[1] + c[2])) ? 1 : 0);
  const mieux = [...l].sort((a, b) => pts(b) - pts(a))[0];                        // sinon le salon d'annonces, celui de Foxhole d'abord
  return { l, ch: l.some(c => c[0] === der) ? der : mieux && pts(mieux) > 1 ? mieux[0] : '' };
}

/* ---------- annonce de fin de guerre ---------- */
const COURT = 1900, PAR = 40;                         // texte d'un message simple (Discord : 2 000), joueurs d'une même ligne
// o = { war, lang, by, msg: { fr, en }, ping } ; gifts = [[pid, médaille]] ; P : Map pid -> { did, name, here } ; rend les parties de l'annonce :
// [{ court (message simple), kids (boîte), users (mentions) }]
export function parties(o, gifts, P, K) {
  const lgs = o.lang === 'both' ? ['fr', 'en'] : [o.lang], gens = new Set(gifts.map(g => g[0])).size, nom = pid => clean((P.get(pid) || {}).name);
  const qui = pid => { const p = P.get(pid) || {}; return p.here && o.ping ? `<@${p.did}>` : `**${md(nom(pid))}**`; };
  const L = annLines(MED, gifts, o.by, nom).flatMap(x => {
    if (o.by !== 'm') return [{ u: [x.p], b: `${qui(x.p)}  ${x.ms.map(m => K.e('k_med_' + m) + annName(MED, m, o.lang)).join('  ')}`, c: `${qui(x.p)} : ${x.ms.map(m => annName(MED, m, o.lang)).join(', ')}` }];
    const out = [];
    for (let k = 0; k < x.ps.length; k += PAR) {
      const l = x.ps.slice(k, k + PAR), n = annName(MED, x.m, o.lang) + (k ? ` (${ANN[lgs[0]].more})` : '');
      out.push({ u: l, b: `${K.e('k_med_' + x.m)}**${n}**\n${l.map(qui).join(', ')}`, c: `**${n}** : ${l.map(qui).join(', ')}` });
    }
    return out;
  });
  const tete = lgs.map(l => `## ${ANN[l].title(o.war)}\n-# ${ANN[l].sub(gifts.length, gens)}${o.msg[l] ? '\n' + o.msg[l] : ''}`);
  const suite = `### ${ANN[lgs[0]].title(o.war)} (${ANN[lgs[0]].more})`, out = [];
  let cur = { t: tete, L: [], b: tete.join('').length, c: tete.join('\n').length };
  for (const x of L) {
    if (cur.L.length && (cur.b + x.b.length + 1 > BUDGET || cur.c + x.c.length + 1 > COURT) || !cur.L.length && cur.c + x.c.length + 1 > COURT) {
      out.push(cur);
      cur = { t: [suite], L: [], b: suite.length, c: suite.length };
    }
    cur.L.push(x); cur.b += x.b.length + 1; cur.c += x.c.length + 1;
  }
  out.push(cur);
  const sep = { type: 14, divider: true, spacing: 1 }, sous = o.by === 'm' ? '\n\n' : '\n';
  return out.map((p, k) => ({
    court: [...p.t, ...p.L.map(x => x.c)].join('\n'), users: o.ping ? [...new Set(p.L.flatMap(x => x.u).filter(u => (P.get(u) || {}).here).map(u => P.get(u).did))] : [],
    kids: [...(k ? [] : [{ type: 12, items: [{ media: { url: SITE + 'img/medailles/annonce.jpg' } }] }]), ...p.t.map(txt), ...(p.L.length ? [sep, txt(p.L.map(x => x.b).join(sous))] : []),
      ...(k === out.length - 1 ? [sep, rang([lien(lgs.map(l => ANN[l].mine).join(' / '), LIEN + '/moi')])] : [])]
  }));
}

// messages d'une annonce : job = { ch, lot, parts, k (partie en cours), id (son message simple, pas encore en boîte), ids, at } ; job avance à
// chaque appel réussi, donc un passage coupé reprend où il en était
export async function envoyer(env, run, job) {
  while (job.k < job.parts.length) {
    const p = job.parts[job.k], men = { parse: [], users: p.users };
    if (!job.id) {
      const r = await dc(env, run, 'POST', `/channels/${job.ch}/messages`, { content: p.court, allowed_mentions: men, nonce: `${job.lot}-${job.k}`, enforce_nonce: true });
      if (!r.ok) throw new Error('envoi ' + r.status + ' ' + (await r.text()).slice(0, 160));
      job.id = String((await r.json()).id); job.ids.push(job.id);
      if (job.stop) return;                                                      // premier message parti : les fiches d'abord
    }
    const r = await dc(env, run, 'PATCH', `/channels/${job.ch}/messages/${job.id}`, { flags: V2, content: null, embeds: [], components: [{ type: 17, components: p.kids }], allowed_mentions: men });
    if (!r.ok && r.status !== 404 && r.status !== 400) throw new Error('mise en boîte ' + r.status + ' ' + (await r.text()).slice(0, 160));
    if (!r.ok) console.error('annonce, message simple gardé : ' + r.status + ' ' + (await r.text()).slice(0, 300));
    job.id = ''; job.k++;
  }
}
// cle : annonce à finir (med:job pour les médailles, prom:job pour les promotions)
export const garderJob = (env, job, now, cle = 'med:job') => job.k < job.parts.length ? metaPut(env, cle, JSON.stringify(job), now) : db(env).prepare('DELETE FROM meta WHERE k = ?').bind(cle);
// suite d'une annonce, juste après l'envoi puis par le Cron ; ne lève jamais d'erreur
export async function finir(env, run, job, now, cle = 'med:job') {
  try { await envoyer(env, run, job); }
  catch (e) { if (!['budget', 'busy'].includes(e.message)) { job.err = (job.err || 0) + 1; console.error('annonce : ' + e); } }
  if (job.err > 5) { console.error('annonce : abandon après la partie ' + job.k); job.k = job.parts.length; }
  await garderJob(env, job, now, cle).run().catch(e => console.error('annonce, suite non gardée : ' + e));
}

const DU = `war = ?1 AND state = 'yes'`;
// p = { war, ch, lang, by, msg: { fr, en }, ping, v (version vue par l'officier) }
export async function annoncer(env, who, p, now) {
  const war = Number(p.war), lang = ['fr', 'en', 'both'].includes(p.lang) ? p.lang : 'fr', by = p.by === 'm' ? 'm' : 'j', d = db(env);
  const msg = Object.fromEntries((lang === 'both' ? ['fr', 'en'] : [lang]).map(l => [l, str((p.msg || {})[l], 0, MAX_MSG)]));
  const S = (await salons(env, now)).l.find(c => c[0] === String(p.ch));
  if (!Number.isSafeInteger(war) || !S) throw E('med_channel');
  const tok = await lock(env, now, 'med:lock');
  if (!tok) throw E('busy');
  try {
    const [m, g, q] = await d.batch([
      d.prepare(`SELECT k, v FROM meta WHERE k IN ('${VER}', 'med:job')`),
      d.prepare(`SELECT pid, m FROM med_props WHERE ${DU} GROUP BY pid, m ORDER BY MIN(id)`).bind(war),
      d.prepare(`SELECT pid, did, name, here FROM med_people WHERE pid IN (SELECT pid FROM med_props WHERE ${DU})`).bind(war)]);
    const M = new Map(m.results.map(x => [x.k, x.v]));
    if (M.has('med:job')) throw E('busy');                                       // annonce d'avant pas encore finie
    if (String(p.v) !== M.get(VER)) throw E('med_changed');                      // décision changée depuis l'aperçu : l'officier regarde encore
    const gifts = g.results.map(x => [x.pid, x.m]);
    if (!gifts.length) throw E('med_nothing');
    const P = new Map(q.results.map(x => [x.pid, x])), run = runOf(), lot = newId('m', now);
    const L = parties({ war, lang, by, msg, ping: !!p.ping }, gifts, P, emoKit(await emojis(env, run, now, true, EMO_MED), EMO_MED));
    const job = { ch: S[0], lot, parts: L, k: 0, id: '', ids: [], stop: true };
    try { await envoyer(env, run, job); } catch (e) { console.error('annonce des médailles : ' + e); throw E(/ 403 /.test(e.message) ? 'discord_denied' : 'discord_down'); }
    delete job.stop;
    const fin = { at: now, war, n: gifts.length, p: P.size, name: S[1], who, url: `https://discord.com/channels/${GUILD}/${S[0]}/${job.ids[0]}` };
    try {
      await d.batch([
        d.prepare(`INSERT INTO med_given (pid, m, at, war, who, reason, src, lot) SELECT p.pid, p.m, ?2, ?1, p.who,
            IFNULL((SELECT q.reason FROM med_props q WHERE q.pid = p.pid AND q.m = p.m AND q.war = ?1 AND q.state = 'yes' AND q.reason <> '' ORDER BY q.id LIMIT 1), ''), 'reunion', ?3
          FROM med_props p WHERE p.id IN (SELECT MIN(id) FROM med_props WHERE ${DU} GROUP BY pid, m) ORDER BY p.id`).bind(war, now, lot),
        // proposée encore par un autre officier après la décision : annoncée avec les autres, elle ne reste pas dans la liste
        d.prepare(`UPDATE med_props SET state = 'yes' WHERE war = ?1 AND state = 'wait' AND pid || ':' || m IN (SELECT pid || ':' || m FROM med_props WHERE ${DU})`).bind(war),
        d.prepare("UPDATE med_props SET state = CASE state WHEN 'yes' THEN 'given' ELSE 'ref' END WHERE war = ?1 AND state IN ('yes', 'no')").bind(war),
        d.prepare("INSERT INTO med_log (at, who, act, pids, m, reason, src, war, lot) VALUES (?, ?, 'ann', ?, '', ?, 'site', ?, ?)").bind(now, who, JSON.stringify(gifts), '#' + S[1], war, lot),
        metaPut(env, DERNIERE, JSON.stringify(fin), now), metaPut(env, 'med:salon', S[0], now), garderJob(env, job, now), bump(env, now)]);
    } catch (e) {                                                                // base en panne : rien sur les fiches, donc le message est retiré
      console.error('annonce des médailles, fiches non écrites : ' + ((e && e.stack) || e));
      await dc(env, run, 'DELETE', `/channels/${S[0]}/messages/${job.ids[0]}`).catch(() => null);
      throw E('server');
    }
    await finir(env, run, job, now);
    return { n: fin.n, p: fin.p, url: fin.url };
  } finally { await unlock(env, 'med:lock', tok).catch(() => null); }
}

/* ---------- Cron ---------- */
// une chose par passage, avant les salons ; rend true si les salons attendent le passage suivant (chacun garde ses 10 ms de calcul)
export async function medCron(env, now, run) {
  if (!actif(env)) return false;
  await schemaMed(env);
  const m = await metaGet(env, ['med:job', 'med:gate', 'med:sync']);
  // présents d'un salon vocal et choix en cours : effacés dès qu'ils ne servent plus
  await db(env).prepare("DELETE FROM meta WHERE (k = 'med:voix' AND at < ?1) OR (k LIKE 'med:v:%' AND at < ?2)").bind(now - VOIX_MS, now - CHOIX_MS).run();
  if (m['med:job']) {
    const tok = await lock(env, now, 'med:lock');
    if (!tok) return false;
    try { await finir(env, run, JSON.parse(m['med:job'].v), now); } finally { await unlock(env, 'med:lock', tok).catch(() => null); }
    return true;
  }
  // un passage sur deux : les salons ne prennent pas de retard ; la toute première lecture des membres, elle, se fait d'une traite
  if (obj((m['med:sync'] || {}).v).at && Math.floor(now / 3e5) % 2) return false;
  const g = m['med:gate'];
  // liste des salons vocaux : essayée une fois pour rien, pour savoir qu'elle marche avant le premier /setmédailles vocal
  if (!g || (!obj(g.v).ok && now - g.at > GATE_MS)) { await presents(env, run, now).catch(e => console.error('salons vocaux : ' + e)); return true; }
  // commandes du serveur, à la mise en ligne puis toutes les 6 h
  if (await commandesCron(env, run, now).catch(e => { console.error('commandes Discord : ' + e); return false; })) return true;
  return membresCron(env, run, now);
}
// après les salons, avec les appels qui restent : icônes des médailles (ou d'un autre outil : defs) ajoutées aux emojis du bot, une dizaine par passage
export async function medEmojis(env, now, run, defs = EMO_MED) {
  if (!actif(env) || run.max - run.n < 16) return;
  const map = obj(((await metaGet(env, ['dcs:emo']))['dcs:emo'] || {}).v).map || {}, noms = Object.keys(defs);
  if (noms.every(k => map[k])) return;
  if (!noms.some(k => map[k])) {                                                 // site pas encore publié : sans cette vérification, une heure d'attente par icône
    run.n++;
    if (!(await fetch(SITE + defs[noms[noms.length - 1]][0], { method: 'HEAD' })).ok) return;
  }
  await emojis(env, run, now, false, defs);
}
// pour /ping : icônes créées, dernier essai des salons vocaux, annonce en cours, commandes du serveur (rien de secret)
export async function medSalonInfo(env) {
  const m = await metaGet(env, ['dcs:emo', 'med:gate', 'med:job']).catch(() => ({})), map = obj((m['dcs:emo'] || {}).v).map || {}, noms = Object.keys(EMO_MED);
  return { emojis: noms.filter(k => map[k]).length + '/' + noms.length, voix: m['med:gate'] ? obj(m['med:gate'].v) : null, job: !!m['med:job'], cmd: await commandesInfo(env) };
}
