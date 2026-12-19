// KRGG HOME - salon Discord des Engine Rooms (Worker « krgg-api »), demande d'Ari du 18 décembre 2026 : comme le salon des
// stockpiles (salon.js), un message par hexagone avec ses Engine Rooms et leur minuteur, menu « Noter un plein » à choix
// multiple, réponse privée avec Annuler (10 min) ; tout en bas, les Engine Rooms à remplir en priorité (comme l'accueil du site).
//
// Même fonctionnement que salon.js (syncSalon) : messages du bot modifiés sur place, seulement quand leur contenu change (les
// minuteurs sont des horodatages Discord, qui avancent tout seuls), passages du Cron toutes les 5 min (appels réseau partagés
// avec le salon des stockpiles) et tout de suite après un plein noté sur Discord.
// Ordre du salon : hexagones par nom (A en haut), puis le message des priorités en bas. Un hexagone trop long pour un message
// continue dans un message « (suite) ». Plein : réservoir à 100 L (diesel, essence) ou 200 charbon, comme « Plein » sur le site
// (fillMany de engine.js) ; membres validés du site seulement, noté à leur nom (clé d:<id Discord>).
// Réglage du Worker (Paramètres > Variables et secrets, type Secret) : ENGINE_CHANNEL, identifiant d'un autre salon que
// STOCK_CHANNEL (même bot, mêmes DISCORD_BOT_TOKEN et DISCORD_PUBLIC_KEY). Sans lui, rien n'est envoyé.
// Clics : custom_id skr:er:… (menu) et sku:er:… (Annuler), déjà transmis par le relais krgg-relais (/^sk[ru]:/) : rien à y recoller.
// Table meta : dce:msgs, dce:last (visible dans /ping), dce:lock, dce:want, dce:nocol (comme dcs:… dans salon.js), dceu:<jeton> (à annuler).
// Volet « Stock suffisant » (demande d'Ari du 19 décembre 2026) : dans chaque message d'hexagone, les Engine Rooms à surveiller
// (vides, rouges, orange, jamais renseignées) restent visibles ; les autres passent dans un volet fermé. Discord refuse le volet :
// ancienne mise en page pendant 24 h (voir syncSalon de salon.js).

import D from '../../data/engine.json' with { type: 'json' };
import * as EC from '../../js/engcalc.js';
import { norm, obj, newId, sha256 } from './util.js';
import { db, metaGet, metaPut } from './db.js';
import { whoOf } from './auth.js';
import { engOf, fillMany, unfillMany } from './engine.js';
import { SITE, V2, BUDGET, MAXP, UNDO_MS, REG, EMO, md, cut, ts, byName, langFor, emoKit as kit, emojis as emo, answer, note, syncSalon, lastSync } from './salon.js';

const PRE = 'dce', DCEU = 'dceu:';
const PRIO = 10;   // Engine Rooms du message des priorités (l'accueil du site en montre 5)
const PICK = 10;   // pleins notés en un clic : 10 au plus, pour rester sous 50 requêtes D1 même si chaque requête d'un lot comptait

// emojis du salon : pastilles et sablier du salon des stockpiles, plus les siens (images de outils/icones_bot_er.py), créés par
// le bot au premier besoin comme les autres
const EMO_ER = {
  ...Object.fromEntries(['k_pulse_violet', 'k_pulse_orange', 'k_pulse_rouge', 'k_point_gris', 'k_point_bleu', 'k_sablier'].map(k => [k, EMO[k]])),
  k_er: ['img/bot/er.png', ''], k_point_or: ['img/bot/point-or.png', '🟡'], k_eclair: ['img/bot/eclair.png', '⚡'],
  k_fuel_diesel: ['img/bot/fuel-diesel.png', ''], k_fuel_petrol: ['img/bot/fuel-petrol.png', ''], k_fuel_coal: ['img/bot/fuel-coal.png', '']
};
const emoKit = map => kit(map, EMO_ER);
const emojis = (env, run, now, peek) => emo(env, run, now, peek, EMO_ER);

export function erReady(env) {
  const ch = String(env.ENGINE_CHANNEL || '').trim();
  return !!(String(env.DISCORD_BOT_TOKEN || '').trim() && /^\d{5,25}$/.test(ch) && ch !== String(env.STOCK_CHANNEL || '').trim());
}

/* ---------- état d'une Engine Room (mêmes seuils que le site, js/engcalc.js) ---------- */
const DOT = { empty: 'k_pulse_rouge', red: 'k_pulse_rouge', orange: 'k_pulse_orange', green: 'k_pulse_violet', dark: 'k_pulse_violet', gold: 'k_point_or',
  inf: 'k_pulse_violet', never: 'k_point_gris', grid: 'k_eclair' };
const STATE = { empty: 'vide', red: `moins de ${EC.TH.red} h`, orange: `moins de ${EC.TH.orange} h`, green: `moins de ${EC.TH.green} h`,
  dark: `${EC.TH.green} h à ${EC.TH.gold / 24} jours`, gold: `plus de ${EC.TH.gold / 24} jours`, inf: 'conso nulle', never: 'jamais renseignée', grid: 'ligne électrique' };
const FUEL = { diesel: ['Diesel', 'k_fuel_diesel'], petrol: ['Essence', 'k_fuel_petrol'], coal: ['Charbon', 'k_fuel_coal'], grid: ['Ligne électrique', ''] };
const URGENT = ['empty', 'red', 'orange'];
const SHOWN = [...URGENT, 'never'];   // hors du volet « Stock suffisant » : à remplir ou à renseigner
export const CALM_LABEL = 'Stock suffisant';

export function stOf(e, now) {
  if (e.fuel === 'grid') return e.updatedAt ? 'grid' : 'never';
  if (!e.updatedAt) return 'never';
  if (EC.hoursLeft(D, e, now) === Infinity) return 'inf';
  return EC.statusOf(D, e, now);
}
// heure où le réservoir est vide : calculée depuis la saisie (pas depuis maintenant) pour que le texte ne change pas d'un passage à l'autre
export function emptyAt(e) {
  const r = EC.fuelRate(D, e);
  return r > 0 ? Math.round(e.updatedAt + (Number(e.level) || 0) / r * 36e5) : Infinity;
}
const NF1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }), NF2 = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 2 });
const nfFr = (v, small) => (small && v > 0 && v < 1 ? NF2 : NF1).format(v);
const qty = (v, fuel) => fuel === 'coal' ? `${nfFr(v)} charbon` : `${nfFr(v)} L`;
const rateTxt = e => { const r = EC.fuelRate(D, e); return (e.fuel === 'coal' ? nfFr(r, true) + ' charbon' : nfFr(r, true) + ' L') + '/h'; };

// deux lignes par Engine Room : nom, carburant et conso, puis le minuteur et la dernière saisie
function erText(e, s, K, who, withRegion) {
  const f = FUEL[e.fuel] || FUEL.diesel, grid = e.fuel === 'grid';
  const top = `${K.e(DOT[s])}**${md(e.name)}**${withRegion ? ' · ' + md(e.region || '?') : ''} · ${f[1] ? K.e(f[1]) : ''}${f[0]}${grid ? '' : ' · ' + rateTxt(e)}`;
  if (grid) return `${top}\n-# Ligne électrique : pas de carburant à remettre`;
  if (s === 'never') return `${top}\n-# ${K.e('k_sablier')}Jamais renseignée · posée par ${md(who(e.createdBy))}`;
  const last = `${qty(e.level, e.fuel)} saisis ${ts(e.updatedAt)} par ${md(who(e.updatedBy))}`;
  if (s === 'inf') return `${top}\n-# ${K.e('k_sablier')}Ne se vide pas : rien d’alimenté · ${last}`;
  return `${top}\n-# ${K.e('k_sablier')}${s === 'empty' ? 'Vide depuis ' : 'Vide '}${ts(emptyAt(e))} · ${last}`;
}
// longueur la plus grande possible : le découpage d'un hexagone ne bouge pas quand les minuteurs avancent
const erMax = (e, who) => md(e.name).length + md(who(e.updatedBy || e.createdBy)).length + md(e.region || '').length + 270;
const option = (e, s, K) => {
  const em = K.obj(DOT[s]);
  return { label: cut(e.name), value: e.id, description: cut(`${STATE[s]} · ${(FUEL[e.fuel] || FUEL.diesel)[0]}`), ...(em ? { emoji: em } : {}) };
};
const menu = (id, list, S, K) => ({ type: 1, components: [{ type: 3, custom_id: id.slice(0, 100), placeholder: 'Noter un plein…', min_values: 1, max_values: Math.min(list.length, PICK),
  options: list.map(e => option(e, S.get(e.id), K)) }] });
const link = (label, url) => ({ type: 1, components: [{ type: 2, style: 5, label: cut(label, 80), url }] });
const box = kids => ({ flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } });
const sep = { type: 14, divider: true, spacing: 1 };

// Engine Rooms rangées par hexagone (nom), puis par nom
export function arrange(list) {
  const hx = new Map();
  list.forEach(e => {
    const k = norm(e.region) || 'x', r = REG.get(k);
    const h = hx.get(k) || { name: r ? r.name : (e.region || '?'), slug: r ? r.id.replace(/Hex$/, '').toLowerCase() : k, ers: [] };
    h.ers.push(e); hx.set(k, h);
  });
  return [...hx.values()].map(h => ({ ...h, ers: h.ers.sort((a, b) => byName(a.name, b.name) || (a.id < b.id ? -1 : 1)) })).sort((a, b) => byName(a.name, b.name));
}
// découpage d'un hexagone : au plus BUDGET caractères et MAXP Engine Rooms par message
function split(h, who) {
  const out = [];
  let cur = [], size = 0;
  for (const e of h.ers) {
    const m = erMax(e, who);
    if (cur.length && (size + m > BUDGET - 300 || cur.length >= MAXP)) { out.push(cur); cur = []; size = 0; }
    cur.push(e); size += m;
  }
  if (cur.length) out.push(cur);
  return out;
}

// messages du salon, du haut vers le bas : [{ k, body }]
// legacy : sans volet (toutes les Engine Rooms à la suite, comme avant)
export function build(list, now, emoMap, who, legacy = false) {
  const K = emoKit(emoMap), out = [], S = new Map(list.map(e => [e.id, stOf(e, now)]));
  if (!list.length) {
    out.push({ k: 'vide', body: box([{ type: 10, content: '## Engine Rooms\n-# Aucune Engine Room sur la carte pour l’instant : elles apparaissent ici dès qu’elles sont posées sur le site.' },
      link('Ouvrir la carte Engine Room', SITE + '#/engine-room')]) });
    return out;
  }
  for (const h of arrange(list)) {
    const parts = split(h, who), urgent = h.ers.filter(e => URGENT.includes(S.get(e.id))).length;
    parts.forEach((part, k) => {
      const sub = [`${h.ers.length} Engine Room${h.ers.length > 1 ? 's' : ''}`];
      if (urgent) sub.push(`${K.e('k_pulse_rouge')}${urgent} sous ${EC.TH.orange} h`);
      if (parts.length > 1) sub.push(`message ${k + 1}/${parts.length}`);
      const fill = part.filter(e => e.fuel !== 'grid');
      const kids = [{ type: 10, content: `## ${K.e('k_er')}${md(h.name)}${k ? ' (suite)' : ''}\n-# ${sub.join(' · ')}` }, sep];
      const txt = l => ({ type: 10, content: l.map(e => erText(e, S.get(e.id), K, who)).join('\n') });
      if (legacy) kids.push(txt(part));
      else {
        const hot = part.filter(e => SHOWN.includes(S.get(e.id))), calm = part.filter(e => !SHOWN.includes(S.get(e.id)));
        if (hot.length) kids.push(txt(hot));
        if (calm.length) kids.push({ type: 24, items: [{ label: CALM_LABEL, description: `${calm.length} Engine Room${calm.length > 1 ? 's' : ''} · rien d’urgent`,
          expanded: false, components: [txt(calm)] }] });
      }
      kids.push(sep);
      if (fill.length) kids.push(menu(`skr:er:${h.slug}:${k}`, fill, S, K));
      kids.push(link(`Voir ${h.name} sur le site`, SITE + '#/engine-room?focus=' + encodeURIComponent(part[0].id)));
      out.push({ k: `${h.slug}:${k}/${parts.length}`, body: box(kids) });
    });
  }
  // priorités : vides, jamais renseignées et sous 24 h, les plus urgentes d'abord (comme l'accueil du site)
  let room = BUDGET - 300;
  const hot = list.filter(e => e.fuel !== 'grid').map(e => ({ e, h: EC.hoursLeft(D, e, now) })).filter(x => x.h < EC.TH.green)
    .sort((a, b) => a.h - b.h || byName(a.e.name, b.e.name)).slice(0, PRIO).map(x => x.e).filter(e => (room -= erMax(e, who)) >= 0);
  const kids = [{ type: 10, content: `## ${K.e('k_pulse_rouge')}À remplir en priorité\n-# ` + (hot.length
    ? `Vides, jamais renseignées ou sous ${EC.TH.green} h · ${hot.length === PRIO ? `les ${PRIO} plus urgentes` : `${hot.length} Engine Room${hot.length > 1 ? 's' : ''}`}`
    : `Rien d’urgent : toutes les Engine Rooms ont du carburant pour plus de ${EC.TH.green} h.`) }];
  if (hot.length) kids.push(sep, { type: 10, content: hot.map(e => erText(e, S.get(e.id), K, who, true)).join('\n') }, sep, menu('skr:er:prio:0', hot, S, K));
  kids.push(link('Ouvrir la carte Engine Room', SITE + '#/engine-room'));
  out.push({ k: 'prio', body: box(kids) });
  return out;
}

const namesOf = rows => {
  const out = {};
  let l = [];
  try { l = JSON.parse((rows && rows[0] && rows[0].v) || '[]'); } catch (e) { l = []; }
  (Array.isArray(l) ? l : []).forEach(x => { if (Array.isArray(x) && x[0]) out[String(x[0]).toLowerCase()] = String(x[1] || ''); });
  return out;
};
async function target(env, run, now, peek, legacy) {
  const d = db(env);
  const [er, ur] = await d.batch([d.prepare('SELECT * FROM engines ORDER BY rowid'), d.prepare("SELECT v FROM meta WHERE k = 'users'")]);
  const who = whoOf(namesOf(ur.results));
  const msgs = build((er.results || []).map(engOf), now, await emojis(env, run, now, peek), who, legacy);
  for (const m of msgs) m.h = (await sha256(JSON.stringify(m.body))).slice(0, 16);
  return msgs;
}

const CFG = { pre: PRE, ready: erReady, ch: env => String(env.ENGINE_CHANNEL).trim(), target, mark: '"skr:er:', label: 'salon des Engine Rooms' };
export const syncEngineChannel = (env, now, opt = {}) => syncSalon(env, now, opt, CFG);
export const lastEngineSync = env => lastSync(env, PRE);

/* ---------- clics : plein et Annuler ---------- */
const T = {
  fr: {
    done: n => `Plein noté · ${n}`, tank: v => `réservoir plein (${v})`, left: (r, f) => `vide ${r} (le ${f})`, inf: 'ne se vide pas : rien d’alimenté',
    hint: 'À noter seulement après avoir rempli le réservoir en jeu.', undo: 'Annuler',
    undone: n => `Plein annulé · ${n}`, undoneT: 'Les niveaux reprennent où ils en étaient.', late: 'Trop tard pour annuler (10 min) : saisis le bon niveau sur le site si besoin.',
    other: 'Seule la personne qui a noté ce plein peut l’annuler.', none: 'Rien n’a été noté : ces Engine Rooms ont été supprimées ou sont sur une ligne électrique.',
    denied: 'Noter un plein est réservé aux membres validés de KRGG HOME : connecte-toi une fois au site avec Discord, puis attends la validation d’un admin.',
    err: 'Erreur inattendue, réessaie dans un moment.', more: k => ` et ${k} autre${k > 1 ? 's' : ''}`, L: 'L', coal: 'charbon', loc: 'fr-FR'
  },
  en: {
    done: n => `Full tank saved · ${n}`, tank: v => `full tank (${v})`, left: (r, f) => `empty ${r} (${f})`, inf: 'never runs dry: nothing powered',
    hint: 'Only after filling the tank in game.', undo: 'Undo',
    undone: n => `Full tank undone · ${n}`, undoneT: 'The levels are back where they were.', late: 'Too late to undo (10 min): enter the right level on the site if needed.',
    other: 'Only the person who logged this full tank can undo it.', none: 'Nothing was saved: these Engine Rooms were deleted or run on a power line.',
    denied: 'Logging a full tank is for approved KRGG HOME members: log in once on the site with Discord, then wait for an admin to approve you.',
    err: 'Unexpected error, try again in a moment.', more: k => ` and ${k} more`, L: 'L', coal: 'coal', loc: 'en-US'
  },
  zh: {
    done: n => `已记录加满 · ${n}`, tank: v => `油箱已满（${v}）`, left: (r, f) => `${r}耗尽（${f}）`, inf: '不会耗尽：无供电对象',
    hint: '请先在游戏中加满油箱再记录。', undo: '撤销',
    undone: n => `已撤销加满 · ${n}`, undoneT: '油量已恢复到之前的状态。', late: '已超过 10 分钟，无法撤销：如有需要请在网站上填写正确的油量。',
    other: '只有记录此加满的人才能撤销。', none: '没有记录任何内容：这些发电机室已被删除或由电力线路供电。',
    denied: '只有 KRGG HOME 已审核的成员才能记录加满：请先用 Discord 登录网站一次，并等待管理员审核。',
    err: '意外错误，请稍后再试。', more: k => ` 等另外 ${k} 个`, L: '升', coal: '煤', loc: 'zh-CN'
  }
};
const names = (list, t) => list.slice(0, 3).map(x => md(x.name)).join(', ') + (list.length > 3 ? t.more(list.length - 3) : '');
const byN = list => list.sort((a, b) => byName(a.name, b.name));
const parse = (s, d) => { try { const v = JSON.parse(s); return v === null || v === undefined ? d : v; } catch (e) { return d; } };

// compte du clic : rôle, pseudo et guerre (journal des saisies), comme le contexte d'un appel du site
async function who(env, i) {
  const uid = String(((i.member || {}).user || {}).id || ''), key = /^\d{1,25}$/.test(uid) ? 'd:' + uid : '';
  const m = await metaGet(env, ['war', 'users']);
  let role = '', pseudo = '';
  (parse(m.users ? m.users.v : '[]', []) || []).forEach(x => { if (Array.isArray(x) && String(x[0]).toLowerCase() === key) { pseudo = String(x[1] || ''); role = String(x[2] || ''); } });
  return { u: { email: key, pseudo, role }, war: parse(m.war ? m.war.v : 'null', null) || { n: 0 } };
}

export async function erClick(env, run, i, now) {
  const t = T[langFor(i)], cid = String((i.data || {}).custom_id || '');
  const c = await who(env, i);
  if (!c.u.email || (c.u.role !== 'member' && c.u.role !== 'admin')) { await answer(env, run, i, note(t.denied)); return false; }
  const d = db(env), nf = v => new Intl.NumberFormat(t.loc, { maximumFractionDigits: 1 }).format(v);
  if (cid.startsWith('skr:er:')) {
    const ids = [...new Set((Array.isArray(i.data.values) ? i.data.values : []).map(String))].filter(x => x && x.length <= 64).slice(0, PICK);
    const done = ids.length ? await fillMany(env, c, ids, now) : [];
    if (!done.length) { await answer(env, run, i, note(t.none)); return false; }
    const tok = newId('u', now), list = byN(done.map(p => ({ ...p, name: p.n.name })));
    await d.batch([
      metaPut(env, DCEU + tok, JSON.stringify({ by: c.u.email, items: list.map(p => ({ id: p.n.id, name: p.n.name, ver: p.n.ver, level: p.prev.level, updatedAt: p.prev.updatedAt, updatedBy: p.prev.updatedBy, at: now })) }), now),
      d.prepare("DELETE FROM meta WHERE k LIKE 'dceu:%' AND at < ?").bind(now - 3 * UNDO_MS)
    ]);
    const K = emoKit(await emojis(env, run, now, true).catch(() => ({})));
    const line = p => {
      const until = emptyAt(p.n), cap = `${nf(p.n.level)} ${p.n.fuel === 'coal' ? t.coal : t.L}`;
      return `${t.tank(cap)}, ${until === Infinity ? t.inf : t.left(ts(until), ts(until, 'f'))}`;
    };
    const body = list.length === 1 ? line(list[0]) : list.slice(0, 10).map(p => `- **${md(p.name)}** : ${line(p)}`).join('\n') + (list.length > 10 ? `\n-# …${t.more(list.length - 10)}` : '');
    await answer(env, run, i, [
      { type: 10, content: `### ${K.e('k_point_bleu')}${t.done(names(list, t))}\n${body}\n-# ${t.hint}` },
      { type: 1, components: [{ type: 2, style: 2, label: t.undo, custom_id: 'sku:er:' + tok }] }
    ]);
    return true;
  }
  if (cid.startsWith('sku:er:')) {
    const k = DCEU + cid.slice(7), row = (await metaGet(env, [k]))[k];
    if (!row || now - row.at > UNDO_MS) { await answer(env, run, i, note(t.late)); return false; }
    const b = obj(row.v);
    if (b.by !== c.u.email) { await answer(env, run, i, note(t.other)); return false; }
    const back = byN(await unfillMany(env, c, Array.isArray(b.items) ? b.items : [], now));
    await d.prepare('DELETE FROM meta WHERE k = ?').bind(k).run();
    await answer(env, run, i, note(`### ${t.undone(back.length ? names(back, t) : '—')}\n${t.undoneT}`));
    return back.length > 0;
  }
  return false;
}

// pour discordRoute (salon.js) : clics du salon des Engine Rooms
export const ER_CLICKS = { re: /^sk[ru]:er:/, handle: erClick, sync: syncEngineChannel };
