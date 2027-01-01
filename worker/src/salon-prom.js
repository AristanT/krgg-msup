// KRGG HOME - promotions Foxhole sur Discord (Worker « krgg-api »), demande d'Ari du 1er janvier 2027 (maquettes validées) :
//   /setpromotion joueur  officiers : propose un grade pour quelqu'un, ou le promeut tout de suite (d'office pour un nouveau, 1er classe) ;
//                         Annuler et Remettre sur la réponse
//   /setpromotion vocal   officiers : passe Caporal tous les nouveaux du salon vocal où est l'officier, après avoir retiré ceux qui attendent
//   annonce               fin de guerre, depuis le site : promotions acceptées en réunion, dans le salon choisi ; le bot change ensuite les
//                         rôles et les symboles des pseudos (promotions.js)
// Mêmes commandes en anglais, avec une réponse en anglais : /setpromotion player et /setpromotion voice (anglais de salon-med.js). Même grade
// déjà proposé par d'autres officiers : dit sur la réponse (« Proposé 3 fois, avec … »).
// Mêmes outils que les médailles (salon-med.js) : officier reconnu à ses rôles Discord, présents d'un salon vocal lus par la gateway, message
// simple d'abord (les mentions préviennent) puis mis en boîte. Commandes et clics (custom_id sku:pr:…) reçus par le relais krgg-relais
// (version 6 ou plus). Table meta : prom:v:<jeton> (choix en cours de /setpromotion vocal, 30 min), prom:salon (dernier salon choisi),
// prom:job (annonce à finir), prom:ann et prom:lock (un envoi, un passage de rôles à la fois), prom:droits (droits du bot, 10 min).

import { GR, TOP, MEMBRE, NOUVEAU, ANN, nomG, nomL, symG, monte, saute, annLines, annCount } from '../../js/promcalc.js';
import { NO_RANK, MAX_MSG, MAX_TO, clean } from '../../js/medcalc.js';
import { E, norm, obj, newId, str } from './util.js';
import { db, all, metaGet, metaPut, schemaMed } from './db.js';
import { GUILD, SITE, BUDGET, md, cut, byName, langFor, emoKit, emojis, dc, answer, note, lock, unlock, runOf } from './salon.js';
import { personnes, depuis, autres, bump, VER } from './medailles.js';
import { FOIS, anglais, textes, groupes, lignesFois, officier, actif, lien, bouton, rang, txt, pseudo, guerre, option, raison, presents, paquets, LISTE, CHOIX_MS, salons, envoyer, finir, garderJob } from './salon-med.js';
import { DERNIERE, droits, lotOf, proposer, promouvoir, passer, bilan, annuler, remettre } from './promotions.js';

// dessins des grades dans les textes : emojis du bot, créés par le Cron ; sans eux, le symbole suffit
export const EMO_PROM = Object.fromEntries(GR.map(g => ['k_gr_' + g[0], [`img/bot/grade-${g[0]}.png`, '']]));
const LIEN = SITE + '#/promotions', dessin = r => ({ type: 11, media: { url: `${SITE}img/bot/grade-${GR[r][0]}.png` } });
const s = n => n > 1 ? 's' : '';

/* ---------- textes ---------- */
const T = {
  fr: {
    no: 'Commande réservée aux officiers.', err: 'Erreur inattendue, réessaie dans un moment.',
    next: 'grade suivant', skip: n => `saute ${n} grade${s(n)}`, top: n => `${n} : plus haut grade donné ici`, vote: n => `${n} : ce grade passe par le vote des officiers`, norank: 'Pas de grade Foxhole',
    grade: 'Grade introuvable : choisis-le dans la liste proposée.', bot: 'Un bot n’a pas de grade.', left: n => `${n} n’est plus sur le serveur.`, is: (n, g) => `${n} est déjà ${g}.`, nope: (n, g) => `${n} n’a pas de grade Foxhole : donne-lui d’abord ${g} sur Discord.`,
    votes: (n, g) => `${n} est ${g} : ce grade passe par le vote des officiers, pas par cet outil.`, tops: (n, g) => `${n} est déjà ${g}, le plus haut grade donné ici.`,
    added: 'Proposition ajoutée', later: 'À valider à la réunion de fin de guerre', again: 'Proposition à jour', againT: 'Tu avais déjà une proposition pour ce joueur : c’est celle-ci maintenant.',
    gone: 'Proposition annulée', late: 'Trop tard : cette proposition a été annoncée ou retirée depuis.', for: (g, l) => `${g} pour ${l}`, quote: r => `« ${r} »`,
    done: g => `Promotion faite : ${g}`, role: 'Rôle et symbole changés sur Discord', hand: l => `Pseudo à changer à la main : ${l}. Discord le refuse au bot, à cause d’un rôle placé au-dessus du sien.`,
    wait: n => `${n} rôle${s(n)} pas encore changé${s(n)} : le bot continue dans les 5 minutes.`, goon: 'Continuer', gones: l => `Rien de changé pour ${l} : plus sur le serveur, ou déjà plus haut.`,
    rights: 'Le bot n’a pas le droit de changer ce rôle. Donne-lui un rôle avec « Gérer les rôles » et « Gérer les pseudos », placé au-dessus d’Adjudant-chef, puis réessaie.',
    undone: 'Promotion annulée', back: (l, g, n) => `${l} ${n > 1 ? 'sont' : 'est'} de nouveau ${g}.`, lateP: 'Trop tard : ce grade a changé depuis.',
    list: 'Voir les propositions', log: 'Voir le journal', undo: 'Annuler', redo: 'Remettre',
    pass: n => n > 1 ? `Passer ${n} nouveaux Caporal ◎` : 'Passer 1 nouveau Caporal ◎', voice: c => `${c}, ton salon`, out: 'Les 1er classe ⊙ du salon. Retire ceux qui doivent attendre.', pick: 'Choisis les nouveaux',
    keep: n => n > 1 ? `Les ${n} membres du salon gardent leur grade.` : 'Le membre du salon garde son grade.', notnew: l => `Pas ajouté : ${l}, seulement des 1er classe ⊙ ici.`, go: n => `Passer Caporal (${n})`, all: 'Tout remettre',
    news: n => n > 1 ? `${n} nouveaux membres` : '1 nouveau membre', are: (l, n) => `**${l}** ${n > 1 ? 'sont' : 'est'} Caporal ◎. Rôle et symbole changés, accès complet au Discord.`,
    nonew: c => `Aucun nouveau (1er classe ⊙) dans ${c}.`, novoice: 'Tu n’es dans aucun salon vocal : rejoins-en un, puis relance la commande.', old: 'Cette liste a expiré : relance /setpromotion vocal.',
    gate: 'Discord ne donne pas la liste des salons vocaux pour le moment. Réessaie dans un instant, ou passe par /setpromotion joueur.',
    times: FOIS.fr, and: l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1]
  },
  en: {
    no: 'This command is for officers only.', err: 'Unexpected error, try again in a moment.',
    next: 'next rank', skip: n => `skips ${n} rank${s(n)}`, top: n => `${n}: highest rank given here`, vote: n => `${n}: this rank goes through an officers’ vote`, norank: 'No Foxhole rank',
    grade: 'Rank not found: pick it from the suggested list.', bot: 'Bots have no rank.', left: n => `${n} is no longer on the server.`, is: (n, g) => `${n} is already ${g}.`, nope: (n, g) => `${n} has no Foxhole rank: give them ${g} on Discord first.`,
    votes: (n, g) => `${n} is ${g}: this rank goes through an officers’ vote, not this tool.`, tops: (n, g) => `${n} is already ${g}, the highest rank given here.`,
    added: 'Proposal added', later: 'To be approved at the end-of-war meeting', again: 'Proposal updated', againT: 'You already had a proposal for this player: this one replaces it.',
    gone: 'Proposal undone', late: 'Too late: this proposal has since been announced or removed.', for: (g, l) => `${g} for ${l}`, quote: r => `“${r}”`,
    done: g => `Promoted: ${g}`, role: 'Role and symbol changed on Discord', hand: l => `Nickname to change by hand: ${l}. Discord does not let the bot do it, because of a role placed above its own.`,
    wait: n => `${n} role${s(n)} not changed yet: the bot carries on within 5 minutes.`, goon: 'Carry on', gones: l => `Nothing changed for ${l}: no longer on the server, or already higher.`,
    rights: 'The bot is not allowed to change this role. Give it a role with “Manage Roles” and “Manage Nicknames”, placed above Adjudant-chef, then try again.',
    undone: 'Promotion undone', back: (l, g, n) => `${l} ${n > 1 ? 'are' : 'is'} ${g} again.`, lateP: 'Too late: this rank has changed since.',
    list: 'See the proposals', log: 'See the log', undo: 'Undo', redo: 'Put back',
    pass: n => `Make ${n} newcomer${s(n)} Caporal ◎`, voice: c => `${c}, your channel`, out: 'The 1er classe ⊙ of the channel. Remove those who should wait.', pick: 'Pick the newcomers',
    keep: n => n > 1 ? `The ${n} members of the channel keep their rank.` : 'The member of the channel keeps their rank.', notnew: l => `Not added: ${l}, only 1er classe ⊙ here.`, go: n => `Make Caporal (${n})`, all: 'Put everyone back',
    news: n => `${n} new member${s(n)}`, are: (l, n) => `**${l}** ${n > 1 ? 'are' : 'is'} now Caporal ◎. Role and symbol changed, full access to the Discord.`,
    nonew: c => `No newcomer (1er classe ⊙) in ${c}.`, novoice: 'You are not in a voice channel: join one, then run the command again.', old: 'This list has expired: run /setpromotion voice again.',
    gate: 'Discord is not giving the voice channel list right now. Try again in a moment, or use /setpromotion player.',
    times: FOIS.en, and: l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]
  },
  zh: {
    no: '此命令仅限军官使用。', err: '意外错误，请稍后再试。',
    next: '下一军衔', skip: n => `跳过 ${n} 级`, top: n => `${n}：此处可授予的最高军衔`, vote: n => `${n}：该军衔由军官投票决定`, norank: '没有 Foxhole 军衔',
    grade: '找不到该军衔：请从建议列表中选择。', bot: '机器人没有军衔。', left: n => `${n} 已不在服务器中。`, is: (n, g) => `${n} 已经是 ${g}。`, nope: (n, g) => `${n} 没有 Foxhole 军衔：请先在 Discord 上授予 ${g}。`,
    votes: (n, g) => `${n} 是 ${g}：该军衔由军官投票决定，不使用此工具。`, tops: (n, g) => `${n} 已经是 ${g}，这是此处可授予的最高军衔。`,
    added: '已添加提名', later: '等待战争结束会议审核', again: '提名已更新', againT: '你之前已提名过该玩家：现在以此提名为准。',
    gone: '已撤销提名', late: '太晚了：此提名已公布或已被移除。', for: (g, l) => `${g}：${l}`, quote: r => `“${r}”`,
    done: g => `已晋升：${g}`, role: 'Discord 身份组和符号已更改', hand: l => `需手动更改昵称：${l}。由于其身份组高于机器人，Discord 不允许机器人更改。`,
    wait: n => `还有 ${n} 个身份组未更改：机器人将在 5 分钟内继续。`, goon: '继续', gones: l => `${l} 没有变化：已不在服务器中，或军衔已更高。`,
    rights: '机器人无权更改此身份组。请给它一个高于 Adjudant-chef 的身份组，并授予“管理身份组”和“管理昵称”权限，然后重试。',
    undone: '已撤销晋升', back: (l, g) => `${l} 恢复为 ${g}。`, lateP: '太晚了：该军衔之后已更改。',
    list: '查看提名', log: '查看日志', undo: '撤销', redo: '恢复',
    pass: n => `将 ${n} 名新人晋升为 Caporal ◎`, voice: c => `${c}，你所在的频道`, out: '频道中的 1er classe ⊙。请移除需要等待的人。', pick: '选择新人',
    keep: n => `频道中的 ${n} 名成员保持原军衔。`, notnew: l => `未添加：${l}，此处仅限 1er classe ⊙。`, go: n => `晋升为 Caporal（${n}）`, all: '全部恢复',
    news: n => `${n} 名新成员`, are: l => `**${l}** 已成为 Caporal ◎。身份组和符号已更改，可完全访问 Discord。`,
    nonew: c => `${c} 中没有新人（1er classe ⊙）。`, novoice: '你不在任何语音频道中：请先加入一个，然后重新运行命令。', old: '此列表已过期：请重新运行命令。',
    gate: 'Discord 暂时没有提供语音频道列表。请稍后再试，或使用单个玩家的命令。',
    times: FOIS.zh, and: l => l.join('、')
  }
};

/* ---------- /setpromotion joueur ---------- */
const plat = x => norm(x);
// grades proposés pendant la frappe : ceux que le joueur déjà choisi peut recevoir, le suivant d'abord ; joueur pas encore connu : les six
export async function suggest(env, i) {
  if (!officier(i)) return [];
  let en; [i, en] = anglais(i);
  const t = T[en ? 'en' : langFor(i)], o = (((i.data || {}).options || [])[0] || {}).options || [], f = o.find(x => x.focused) || {}, uid = String((o.find(x => x.name === 'joueur') || {}).value || ''), q = plat(f.value);
  const p = /^\d{1,25}$/.test(uid) ? await db(env).prepare('SELECT rank FROM med_people WHERE did = ?').bind(uid).first().catch(() => null) : null;
  if (p && p.rank <= TOP) return [{ name: cut((p.rank < TOP ? t.vote : t.top)(nomL(p.rank))), value: '0' }];
  const rank = p && monte(p.rank) ? p.rank : 0, l = [];
  for (let r = (rank || NOUVEAU) - 1; r >= TOP; r--) if (!q || plat(nomG(r)).includes(q)) l.push({ name: cut(`${symG(r)} ${nomG(r)}${rank ? ' · ' + (saute(rank, r) ? t.skip(saute(rank, r)) : t.next) : ''}`), value: String(r) });
  return l;
}
// valeur reçue : choix de la liste, ou nom tapé sans choisir
function gradeDe(v) {
  if (/^[2-7]$/.test(String(v))) return Number(v);
  const q = plat(String(v || '').split('·')[0]), k = GR.findIndex((g, r) => r >= TOP && r <= MEMBRE && plat(g[2]) === q);
  return k < 0 ? 0 : k;
}
const fleche = (K, a, b) => `${K.e('k_gr_' + GR[a][0])}➜ ${K.e('k_gr_' + GR[b][0])}`;
const kit = async (env, run, now) => emoKit(await emojis(env, run, now, true, EMO_PROM), EMO_PROM);

// réponse : proposition ajoutée ou promotion faite, avec son dessin à droite ; x.fois : combien d'officiers proposent ce grade
function carteProp(t, K, x, neuf, lot) {
  return [{ type: 9, components: [txt(`### ${neuf ? t.added : t.again}\n-# ${neuf ? t.later : t.againT}\n${fleche(K, x.a, x.b)}${t.for(`**${nomL(x.b)}**`, x.qui)}${x.why ? '\n' + t.quote(md(x.why)) : ''}${x.fois ? '\n' + x.fois : ''}`)], accessory: dessin(x.b) },
    rang([lien(t.list, LIEN), ...(neuf ? [bouton(t.undo, 'sku:pr:off:' + lot + t.en)] : [])])];
}
// même grade déjà proposé à ce joueur par d'autres officiers
async function fois(env, t, p, r, did, war) {
  return lignesFois(t, groupes(await autres(env, ['prom_props', 'r', r], [p.pid], did, war), [p]), 1);
}
// r : bilan de la file ; noms : Map pid -> nom affiché
function carteFaite(t, K, x, r, noms) {
  const l = ids => t.and(ids.map(p => noms.get(p) || '?')), faits = r.n - r.left - r.no.length;
  const plus = [r.hand.length && t.hand(l(r.hand)), r.left && t.wait(r.left), r.no.length && t.gones(l(r.no.map(y => y[0])))].filter(Boolean).map(y => '-# ' + y).join('\n');
  const tete = x.groupe ? `### ${t.news(faits)}${faits ? '\n' + t.are(l([...noms.keys()].filter(p => !r.no.some(y => y[0] === p) && !(r.attente || []).includes(p))), faits) : ''}`
    : faits ? `### ${t.done(nomL(x.b))}\n-# ${t.role}\n${fleche(K, x.a, x.b)}${t.for(`**${nomL(x.b)}**`, x.qui)}${x.why ? '\n' + t.quote(md(x.why)) : ''}` : `### ${nomL(x.b)}\n${x.qui}`;
  return [{ type: 9, components: [txt(tete + (plus ? '\n' + plus : ''))], accessory: dessin(x.b) },
    rang([lien(t.log, LIEN + '/journal'), ...(r.left ? [bouton(t.goon, 'sku:pr:suite:' + r.lot + t.en, 1)] : []), ...(r.n > r.no.length ? [bouton(t.undo, 'sku:pr:off:' + r.lot + t.en)] : [])])];
}

async function joueur(env, run, i, t, now) {
  const r = gradeDe((option(i, 'grade') || {}).value), uid = String((option(i, 'joueur') || {}).value || ''), R = (i.data || {}).resolved || {}, u = (R.users || {})[uid], mb = (R.members || {})[uid];
  if (!u || u.bot) return note(t.bot);
  if (!mb) return note(t.left(md(clean(u.global_name || u.username))));
  const moi = depuis(i.member), lui = depuis(mb, u), P = await personnes(env, [moi, lui], now), p = P.get(uid), a = lui.rank, nom = pseudo(lui);
  if (a === NO_RANK) return note(t.nope(nom, nomL(NOUVEAU)));
  if (a < TOP) return note(t.votes(nom, nomL(a)));
  if (a === TOP) return note(t.tops(nom, nomL(a)));
  if (!r) return note(t.grade);
  if (r >= a) return note(t.is(nom, nomL(a)));
  const why = raison(i), quand = String((option(i, 'quand') || {}).value || ''), tout = quand ? quand === 'now' : a === NOUVEAU, x = { a, b: r, qui: `<@${uid}>`, why };
  const o = { who: P.get(moi.did).pid, to: [[p.pid, r]], reason: why, src: 'discord', war: await guerre(env) }, K = await kit(env, run, now);
  if (!tout) { const y = await proposer(env, o, now); return carteProp(t, K, { ...x, fois: await fois(env, t, p, r, moi.did, o.war) }, y.n > y.again, y.lot); }
  return carteFaite(t, K, x, await promouvoir(env, run, o, now), new Map([[p.pid, x.qui]]));
}

/* ---------- Annuler, Remettre, Continuer ---------- */
const LOT = /^p[a-z0-9]{6,20}$/;
async function bascule(env, run, i, t, quoi, lot, now) {
  if (!LOT.test(lot)) return note(t.late);
  const d = db(env), J = await all(d.prepare("SELECT j.pid, j.a, j.b, j.state, j.reason, p.did, p.name FROM prom_jobs j JOIN med_people p ON p.pid = j.pid WHERE j.lot = ? AND j.src = 'direct' AND j.u = '' ORDER BY j.id").bind(lot));
  const noms = l => t.and(l.map(x => l.length > 1 ? pseudo(x) : `<@${x.did}>`)), K = await kit(env, run, now);
  if (J.length) {
    const x = { a: J[0].a, b: J[0].b, qui: noms(J), why: J[0].reason, groupe: J.length > 1 };
    if (quoi === 'suite') {
      await passer(env, run, now, lot);
      const r = await bilan(env, lot), att = new Set((await all(d.prepare("SELECT pid FROM prom_jobs WHERE lot = ? AND state = 'wait'").bind(lot))).map(y => y.pid));
      return carteFaite(t, K, x, { ...r, attente: [...att] }, new Map(J.map(y => [y.pid, J.length > 1 ? pseudo(y) : `<@${y.did}>`])));
    }
    const moi = depuis(i.member), P = await personnes(env, [moi], now), r = await annuler(env, run, P.get(moi.did).pid, lot, now);
    if (!r.n) return note(t.lateP);
    return [txt(`### ${t.undone}\n${t.back(noms(J), nomL(x.a), J.length)}${r.left ? `\n-# ${t.wait(r.left)}` : ''}`), rang([lien(t.log, LIEN + '/journal')])];
  }
  const n = quoi === 'on' ? (await remettre(env, lot, now)).n : quoi === 'off' ? (await annuler(env, run, 0, lot, now)).n : 0;
  const l = await all(d.prepare('SELECT q.r, q.r0, q.war, q.reason, p.pid, p.did, p.name FROM prom_props q JOIN med_people p ON p.pid = q.pid WHERE q.lot = ? ORDER BY q.id').bind(lot));
  if (!n || !l.length) return note(t.late);
  const x = { a: l[0].r0, b: l[0].r, qui: noms(l), why: l[0].reason };
  return quoi === 'on' ? carteProp(t, K, { ...x, fois: await fois(env, t, l[0], x.b, depuis(i.member).did, l[0].war) }, true, lot) : [txt(`### ${t.gone}\n-# ${t.for(nomL(x.b), x.qui)}`), rang([bouton(t.redo, 'sku:pr:on:' + lot + t.en)])];
}

/* ---------- /setpromotion vocal ---------- */
// choix en cours : { by, why, ch, k (membres du salon qui gardent leur grade), all: [did], sel: [[did], …] } (un tableau par menu)
const garder = (env, tok, c, now) => metaPut(env, 'prom:v:' + tok, JSON.stringify(c), now);
function ecranVocal(t, K, tok, c, plus) {
  const n = new Set(c.sel.flat()).size;
  return [{ type: 9, components: [txt(`### ${t.pass(n)}\n-# ${[t.voice(`<#${c.ch}>`), c.why && t.quote(md(c.why))].filter(Boolean).join(' · ')}`)], accessory: dessin(MEMBRE) },
    txt(t.out),
    ...c.sel.map((l, k) => rang([{ type: 5, custom_id: `sku:pr:s${k}:${tok}${t.en}`, placeholder: t.pick, min_values: 0, max_values: LISTE, default_values: l.map(id => ({ id, type: 'user' })) }])),
    ...(c.k || plus ? [txt([c.k && t.keep(c.k), plus].filter(Boolean).map(x => '-# ' + x).join('\n'))] : []),
    rang([bouton(cut(t.go(n), 80), 'sku:pr:go:' + tok + t.en, 1, !n), bouton(t.all, 'sku:pr:all:' + tok + t.en)])];
}
async function vocal(env, run, i, t, now) {
  const moi = depuis(i.member);
  let l;
  try { l = await presents(env, run, now); } catch (e) { console.error('salons vocaux : ' + e); return note(t.gate); }
  const s = l.find(x => x[1].some(p => p.did === moi.did));
  if (!s) return note(t.novoice);
  const la = s[1].filter(p => p.did !== moi.did), avec = la.filter(p => p.rank === NOUVEAU).slice(0, MAX_TO);
  if (!avec.length) return note(t.nonew(`<#${s[0]}>`));
  await personnes(env, [moi, ...avec], now);
  const tok = newId('v', now), dids = avec.sort((a, b) => byName(clean(a.name), clean(b.name))).map(p => p.did), c = { by: moi.did, why: raison(i), ch: s[0], k: la.filter(p => p.rank < NOUVEAU).length, all: dids, sel: paquets(dids) };
  await garder(env, tok, c, now).run();
  return ecranVocal(t, await kit(env, run, now), tok, c);
}
async function clicVocal(env, run, i, t, quoi, tok, now) {
  const k = 'prom:v:' + tok, r = (await metaGet(env, [k]))[k], c = obj((r || {}).v), moi = depuis(i.member), K = await kit(env, run, now);
  if (!r || now - r.at > CHOIX_MS || c.by !== moi.did) return note(t.old);
  let plus = '';
  if (quoi === 'go') {
    const P = await all(db(env).prepare('SELECT pid, did, name FROM med_people WHERE did IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...c.sel.flat(), moi.did])));
    const avec = P.filter(p => c.sel.flat().includes(p.did)).sort((a, b) => byName(clean(a.name), clean(b.name)));
    if (!avec.length) return ecranVocal(t, K, tok, c);
    const y = await promouvoir(env, run, { who: P.find(p => p.did === moi.did).pid, to: avec.map(p => [p.pid, MEMBRE]), reason: c.why, src: 'discord', war: await guerre(env) }, now);
    const att = y.left ? (await all(db(env).prepare("SELECT pid FROM prom_jobs WHERE lot = ? AND state = 'wait'").bind(y.lot))).map(x => x.pid) : [];
    await db(env).prepare('DELETE FROM meta WHERE k = ?').bind(k).run();
    return carteFaite(t, K, { a: NOUVEAU, b: MEMBRE, qui: t.and(avec.map(pseudo)), why: c.why, groupe: true }, { ...y, attente: att }, new Map(avec.map(p => [p.pid, pseudo(p)])));
  }
  if (quoi === 'all') c.sel = paquets(c.all);
  else {                                                                         // menu : la nouvelle liste remplace la sienne ; ajoutés à la main : des 1er classe seulement
    const n = Number(quoi.slice(1)), R = (i.data || {}).resolved || {}, l = (Array.isArray(i.data.values) ? i.data.values : []).map(String).filter(id => !((R.users || {})[id] || {}).bot);
    if (!c.sel[n]) return note(t.old);
    const neufs = l.filter(id => !c.all.includes(id) && (R.members || {})[id]).map(id => depuis(R.members[id], R.users[id])), pas = neufs.filter(p => p.rank !== NOUVEAU), bons = neufs.filter(p => p.rank === NOUVEAU);
    if (bons.length) await personnes(env, bons, now);
    if (pas.length) plus = t.notnew(t.and(pas.map(pseudo)));
    c.sel[n] = l.filter(id => c.all.includes(id) || bons.some(p => p.did === id)).slice(0, LISTE);
  }
  await garder(env, tok, c, now).run();
  return ecranVocal(t, K, tok, c, plus);
}

/* ---------- commandes et clics ---------- */
export async function handle(env, run, i, now) {
  await schemaMed(env);
  let en; [i, en] = anglais(i);
  const t = textes(T, langFor(i), en), d = i.data || {}, [, , quoi = '', arg = ''] = String(d.custom_id || '').split(':'), rend = kids => answer(env, run, i, kids);
  try {
    if (!officier(i)) await rend(note(t.no));
    else if (i.type === 2) await rend(((d.options || [])[0] || {}).name === 'vocal' ? await vocal(env, run, i, t, now) : await joueur(env, run, i, t, now));
    else if (['off', 'on', 'suite'].includes(quoi)) await rend(await bascule(env, run, i, t, quoi, arg, now));
    else await rend(await clicVocal(env, run, i, t, quoi, arg, now));
  } catch (e) {
    if (e.message !== 'prom_rights') console.error('promotions sur Discord : ' + ((e && e.stack) || e));
    await rend(note(e.message === 'prom_rights' ? t.rights : t.err));
  }
  return false;                                                                  // aucun salon à mettre à jour
}
export const PROM_CLICKS = { re: /^sku:pr:/, cmd: ['setpromotion'], handle, suggest };

/* ---------- annonce de fin de guerre ---------- */
const COURT = 1900, PAR = 40;                         // texte d'un message simple (Discord : 2 000), joueurs d'une même ligne
// o = { war, lang, msg: { fr, en }, ping } ; L = annLines ; P : Map pid -> { did, name, here } ; rend les parties de l'annonce :
// [{ court (message simple), kids (boîte), users (mentions) }]
export function parties(o, L, P, K) {
  const lgs = o.lang === 'both' ? ['fr', 'en'] : [o.lang], [np, nc] = annCount(L);
  const qui = pid => { const p = P.get(pid) || {}; return p.here && o.ping ? `<@${p.did}>` : `**${md(clean(p.name))}**`; };
  const neuf = lgs.map(l => ANN[l].neuf).join(' / '), lignes = L.flatMap(x => {
    const out = [], g = nomL(x.r), e = K.e('k_gr_' + GR[x.r][0]);
    for (let k = 0; k < x.ps.length; k += PAR) {
      const l = x.ps.slice(k, k + PAR), n = g + (k ? ` (${ANN[lgs[0]].more})` : ''), tete = x.r === MEMBRE && !k;
      out.push({ u: l, b: `${tete ? `-# **${neuf}**\n` : ''}${e}**${n}**  ${l.map(qui).join(' ')}`, c: `${tete ? `**${neuf}**\n` : ''}**${n}** : ${l.map(qui).join(', ')}` });
    }
    return out;
  });
  const tete = lgs.map(l => `## ${ANN[l].title(o.war)}\n-# ${ANN[l].sub(np, nc)}${o.msg[l] ? '\n' + o.msg[l] : ''}`), suite = `### ${ANN[lgs[0]].title(o.war)} (${ANN[lgs[0]].more})`, out = [];
  let cur = { t: tete, L: [], b: tete.join('').length, c: tete.join('\n').length };
  for (const x of lignes) {
    if (cur.L.length && (cur.b + x.b.length + 2 > BUDGET || cur.c + x.c.length + 1 > COURT) || !cur.L.length && cur.c + x.c.length + 1 > COURT) {
      out.push(cur);
      cur = { t: [suite], L: [], b: suite.length, c: suite.length };
    }
    cur.L.push(x); cur.b += x.b.length + 2; cur.c += x.c.length + 1;
  }
  out.push(cur);
  const sep = { type: 14, divider: true, spacing: 1 };
  return out.map((p, k) => ({
    court: [...p.t, ...p.L.map(x => x.c)].join('\n'), users: o.ping ? [...new Set(p.L.flatMap(x => x.u).filter(u => (P.get(u) || {}).here).map(u => P.get(u).did))] : [],
    kids: [...(k ? [] : [{ type: 12, items: [{ media: { url: SITE + 'img/grades/annonce.jpg' } }] }]), ...p.t.map(txt), ...(p.L.length ? [sep, txt(p.L.map(x => x.b).join('\n\n'))] : []),
      ...(k === out.length - 1 ? [sep, rang([lien(lgs.map(l => ANN[l].mine).join(' / '), LIEN + '/moi')])] : [])]
  }));
}

const VERROU = 'prom:ann', JOB = 'prom:job';
// p = { war, ch, lang, msg: { fr, en }, ping, nv (ajouter les Caporaux de la guerre), v (version vue par l'officier) }
export async function annoncer(env, who, p, now) {
  const war = Number(p.war), lang = ['fr', 'en', 'both'].includes(p.lang) ? p.lang : 'fr', d = db(env), run = runOf();
  const msg = Object.fromEntries((lang === 'both' ? ['fr', 'en'] : [lang]).map(l => [l, str((p.msg || {})[l], 0, MAX_MSG)]));
  const S = (await salons(env, now, 'prom:salon')).l.find(c => c[0] === String(p.ch));
  if (!Number.isSafeInteger(war) || !S) throw E('med_channel');
  if (!(await droits(env, run, now, true)).ok) throw E('prom_rights');
  const tok = await lock(env, now, VERROU);
  if (!tok) throw E('busy');
  let out;
  try {
    const DU = `war = ?1 AND state = 'yes'`, NEWS = `h.a = ${NOUVEAU} AND h.b = ${MEMBRE} AND h.off = 0 AND h.ann = 0 AND h.war <= ?1`;
    const [m, g, q] = await d.batch([
      d.prepare(`SELECT k, v FROM meta WHERE k IN ('${VER}', '${JOB}')`),
      d.prepare(`SELECT z.pid, z.r, p.rank, p.did, p.name, p.here FROM (SELECT pid, MIN(r) AS r FROM prom_props WHERE ${DU} GROUP BY pid) z JOIN med_people p ON p.pid = z.pid ORDER BY z.r, z.pid`).bind(war),
      d.prepare(`SELECT DISTINCT p.pid, p.did, p.name, p.here FROM prom_hist h JOIN med_people p ON p.pid = h.pid WHERE ${NEWS} AND p.here = 1 AND p.rank <= ${MEMBRE}`).bind(war)]);
    const M = new Map(m.results.map(x => [x.k, x.v]));
    if (M.has(JOB)) throw E('busy');                                             // annonce d'avant pas encore finie
    if (String(p.v) !== M.get(VER)) throw E('med_changed');                      // décision changée depuis l'aperçu : l'officier regarde encore
    const bons = g.results.filter(x => x.here && x.rank > x.r), news = p.nv ? q.results : [];   // parti, ou déjà à ce grade : pas annoncé
    if (!bons.length && !news.length) throw E('prom_nothing');
    const P = new Map([...bons, ...news].map(x => [x.pid, x])), lot = lotOf(now), nom = pid => clean((P.get(pid) || {}).name);
    const L = annLines(bons.map(x => [x.pid, x.r]), news.map(x => x.pid), nom), [n, c] = annCount(L);
    const job = { ch: S[0], lot, parts: parties({ war, lang, msg, ping: !!p.ping }, L, P, emoKit(await emojis(env, run, now, true, EMO_PROM), EMO_PROM)), k: 0, id: '', ids: [], stop: true };
    try { await envoyer(env, run, job); } catch (e) { console.error('annonce des promotions : ' + e); throw E(/ 403 /.test(e.message) ? 'discord_denied' : 'discord_down'); }
    delete job.stop;
    const fin = { at: now, war, n, c, name: S[1], who, url: `https://discord.com/channels/${GUILD}/${S[0]}/${job.ids[0]}` }, B = JSON.stringify(bons.map(x => [x.pid, x.rank, x.r]));
    try {
      await d.batch([
        // rôles à changer : au nom du premier officier qui l'a proposé, avec la première raison donnée
        d.prepare(`INSERT INTO prom_jobs (pid, a, b, at, lot, who, reason, src, war) SELECT x.value ->> 0, x.value ->> 1, x.value ->> 2, ?3, ?4,
            (SELECT q.who FROM prom_props q WHERE q.pid = x.value ->> 0 AND q.r = x.value ->> 2 AND q.war = ?1 AND q.state = 'yes' ORDER BY q.id LIMIT 1),
            IFNULL((SELECT q.reason FROM prom_props q WHERE q.pid = x.value ->> 0 AND q.r = x.value ->> 2 AND q.war = ?1 AND q.state = 'yes' AND q.reason <> '' ORDER BY q.id LIMIT 1), ''), 'reunion', ?1
          FROM json_each(?2) x WHERE NOT EXISTS (SELECT 1 FROM prom_jobs z WHERE z.pid = x.value ->> 0 AND z.state = 'wait') ORDER BY x.key`).bind(war, B, now, lot),
        // même grade proposé encore par un autre officier après la décision : annoncé avec les autres
        d.prepare(`UPDATE prom_props SET state = 'yes' WHERE war = ?1 AND state = 'wait' AND pid || ':' || r IN (SELECT pid || ':' || r FROM prom_props WHERE ${DU})`).bind(war),
        d.prepare("UPDATE prom_props SET state = CASE state WHEN 'yes' THEN 'given' ELSE 'ref' END WHERE war = ?1 AND state IN ('yes', 'no')").bind(war),
        d.prepare(`UPDATE prom_hist AS h SET ann = ?2 WHERE ${NEWS}`).bind(war, p.nv ? 1 : 2),
        d.prepare("INSERT INTO prom_log (at, who, act, pids, reason, src, war, lot) VALUES (?, ?, 'ann', ?, ?, 'site', ?, ?)")
          .bind(now, who, JSON.stringify([...bons.map(x => [x.pid, x.rank, x.r]), ...news.filter(x => !bons.some(y => y.pid === x.pid)).map(x => [x.pid, NOUVEAU, MEMBRE])]), '#' + S[1], war, lot),
        metaPut(env, DERNIERE, JSON.stringify(fin), now), metaPut(env, 'prom:salon', S[0], now), garderJob(env, job, now, JOB), bump(env, now)]);
    } catch (e) {                                                                // base en panne : rien d'enregistré, donc le message est retiré
      console.error('annonce des promotions, rien d’enregistré : ' + ((e && e.stack) || e));
      await dc(env, run, 'DELETE', `/channels/${S[0]}/messages/${job.ids[0]}`).catch(() => null);
      throw E('server');
    }
    await finir(env, run, job, now, JOB);
    out = { lot, url: fin.url, n, c };
  } finally { await unlock(env, VERROU, tok).catch(() => null); }
  const stop = await passer(env, run, now, out.lot).catch(e => { console.error('promotions annoncées, rôles : ' + e); return ''; }), b = await bilan(env, out.lot);
  return { ...out, file: { ...b, stop } };
}

/* ---------- Cron ---------- */
// une chose par passage, avant les médailles et les salons : suite d'une longue annonce, puis rôles pas encore changés (page fermée trop tôt,
// Discord en panne) ; rend true si le reste attend le passage suivant
export async function promCron(env, now, run) {
  if (!actif(env)) return false;
  await schemaMed(env);
  const d = db(env), [m, j] = await d.batch([
    d.prepare(`SELECT v FROM meta WHERE k = '${JOB}'`), d.prepare("SELECT COUNT(*) AS n FROM prom_jobs WHERE state = 'wait'"),
    d.prepare("DELETE FROM meta WHERE k LIKE 'prom:v:%' AND at < ?").bind(now - CHOIX_MS)]);
  if (m.results.length) {
    const tok = await lock(env, now, VERROU);
    if (!tok) return false;
    try { await finir(env, run, JSON.parse(m.results[0].v), now, JOB); } finally { await unlock(env, VERROU, tok).catch(() => null); }
    return true;
  }
  if (!j.results[0].n) return false;
  return !['pris', 'droits'].includes(await passer(env, run, now));              // sans les droits, rien à faire ici : les salons passent
}
