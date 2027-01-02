// KRGG HOME - salon Discord des todolists (Worker « krgg-api »), demandes d'Ari du 19 décembre 2026 (maquette C2 choisie) :
// les todolists envoyées depuis le site, une par message (plusieurs messages à la suite pour une grosse todolist), un volet par
// objet avec sa barre d'avancement dans le titre, barre de toute la todolist en haut et « Quand valider ? » juste en dessous :
// craft dès que la commande est lancée à la MPF ou à la Factory, farm dès que les caisses (bmat…) sont déposées dans la
// stockpile, déplacer dès que les caisses sont à l'arrivée.
// Craft d'une seule usine : commandes en texte (faites, avec qui ; les 3 suivantes), boutons « Valider la commande N » et
// « Plusieurs… » (fenêtre : nombre de commandes lancées) ; MPF ou Factory au choix : un bouton par usine et « Plusieurs… »
// (caisses lancées). Farm : « Noter un dépôt… » (caisses déposées) ; déplacer : « Noter un déplacement… » (caisses déplacées), et
// « Tout valider » en bas de la todolist (demande d'Ari du 2 janvier 2027) : question en privé, puis tout ce qui reste noté d'un coup,
// Annuler retire tout aussi.
// Craft ou farming d'urgence (farm : 27 décembre 2026) : volet ouvert d'office et « urgent » dans sa ligne tant qu'il en reste, nombre
// d'urgents en haut du message.
// Fenêtres : le joueur tape un nombre, chiffres seulement (vérifié ici : texte, 0 ou plus que ce qui reste refusés, rien noté).
// Tout le serveur Discord peut valider (demande d'Ari), noté à son nom (clé d:<id Discord>, pseudo du site s'il en a un, sinon
// nom sur le serveur) ; réponse privée avec Annuler pendant 10 min (sa validation seulement). Objets finis : volet « Terminé » ;
// todolist terminée : merci aux joueurs, puis retirée du salon 30 min après (comme sur le site). Brouillons jamais montrés.
// Taille (Discord : 40 composants et 4 000 caractères par message, 10 volets par composant) : 4 composants par objet de craft,
// soit 8 objets au plus par message ; la suite dans des messages « (suite) » juste en dessous, autant qu'il en faut (80 objets
// au plus par todolist : 10 messages) ; plusieurs todolists à la suite, la plus ancienne en haut.
// Même fonctionnement que les autres salons (syncSalon de salon.js) : messages modifiés sur place quand leur contenu change, mis
// à jour juste après un clic ou une saisie du site (action todoSalon de index.js). Cron (5 min) : seulement si les todolists ont
// changé (empreinte), si un passage n'a pas fini, à l'heure où une todolist terminée doit partir, ou toutes les 6 h.
// Clics : custom_id skr:td:… (valider), sku:td:… (Annuler, « Oui, tout valider » : la réponse privée est remplacée), skm:td:… (fenêtre,
// puis saisie envoyée), via le relais (relais 4).
// Réglage : TODO_CHANNEL (wrangler.jsonc, salon donné par Ari ; pas secret), différent des salons des stockpiles et des Engine Rooms.
// Table meta : dct:msgs, dct:last (visible dans /ping), dct:lock, dct:want, dct:nocol (comme dcs:… dans salon.js).

import S from '../../data/stock.json' with { type: 'json' };
import C from '../../data/couts.json' with { type: 'json' };
import { E, sha256 } from './util.js';
import { db, metaGet } from './db.js';
import { whoOf } from './auth.js';
import { todoOf, valOf, todoDone, todoTarget, addVal, addRest, lotOf, dropVal, TODO_SHOW_DONE } from './todo.js';
import { SITE, V2, EPH, BUDGET, UNDO_MS, VOLETS, EMO, md, cut, ts, langFor, emoKit as kit, emojis as emo, answer, note, syncSalon, lastSync } from './salon.js';

const PRE = 'dct';
const FAC = 4, CONTAINER = 60, NEXT = 3;   // caisses par commande en Factory, par conteneur ; commandes à faire montrées par objet
const RULES = C.mpf;                        // MPF : 9 caisses par commande (5 pour un véhicule), 3 au moins
const BAR = 10, BASE = 7, MAXC = 40;        // barre : 10 cases ; composants fixes d'un message ; composants par message (Discord)
const CALM_MS = 6 * 36e5;                   // Cron : passage de contrôle au moins toutes les 6 h
const DONE_TXT = 1200;                      // texte du volet « Terminé » (la suite : « et N autres »)

// emojis du salon : icône des todolists (menu /home), usines (images du site), pastilles et caisse des autres salons
const EMO_TD = { k_todo: ['img/bot/tool-todo.png', '📋'], k_mpf: ['img/api/MassProductionFactory.png', ''], k_fac: ['img/api/Factory.png', ''],
  ...Object.fromEntries(['k_pulse_rouge', 'k_point_bleu', 'k_caisse'].map(k => [k, EMO[k]])) };
const emoKit = map => kit(map, EMO_TD);
const emojis = (env, run, now, peek) => emo(env, run, now, peek, EMO_TD);

export function todoReady(env) {
  const ch = String(env.TODO_CHANNEL || '').trim();
  return !!(String(env.DISCORD_BOT_TOKEN || '').trim() && /^\d{5,25}$/.test(ch) && ch !== String(env.STOCK_CHANNEL || '').trim() && ch !== String(env.ENGINE_CHANNEL || '').trim());
}

/* ---------- objets, commandes, farm (mêmes règles que js/todo.js et js/couts.js) ---------- */
const ITEM = new Map(S.objets.map(([c, cr, g, , q]) => [cr ? c + ':c' : c, { code: c, crate: !!cr, cat: g, q: Number(q) || 0 }]));
export const item = key => ITEM.get(key) || { code: String(key).replace(/:c$/, ''), crate: String(key).endsWith(':c'), cat: '', q: 0 };
const LI = { en: 0, fr: 1, zh: 2 };
const nameOf = (key, L = 'fr') => { const o = item(key), n = S.noms[o.code]; return n ? n[LI[L]] || n[0] : o.code; };
export const big = o => o.cat === 'Vehicles' || o.cat === 'Structures';
const REF = new Map();   // raffinerie : matériau -> [ressource, quantité par unité]
for (const b of C.batiments) if (b.type === 'raffinerie') for (const x of b.recettes) if (!REF.has(x.s[0][0])) REF.set(x.s[0][0], [x.e[0][0], x.e[0][1] / (x.s[0][1] || 1)]);
const TAG = { 'Cloth:c': 'bmat', 'Explosive:c': 'emat', 'HeavyExplosive:c': 'hemat', 'Wood:c': 'rmat' };
const rawOf = o => REF.get(o.code) || ['Metal', 1];
export const resName = c => { const n = C.noms[c] || S.noms[c]; return n ? n[1] || n[0] : c; };
const perCrate = o => (o.q || 1) * rawOf(o)[1];   // ressource à ramener pour une caisse du matériau (farm : validations en ressource)
export function split(n, max, min) {
  if (n <= 0) return [];
  const k = Math.ceil(n / max), out = Array(k).fill(max);
  out[k - 1] = n - max * (k - 1);
  if (k > 1 && out[k - 1] < min) { const d = min - out[k - 1]; out[k - 2] -= d; out[k - 1] += d; }
  return out;
}
const chunks = (n, size) => Array.from({ length: Math.ceil(n / size) }, (_, i) => Math.min(size, n - i * size));
const mpfMax = o => big(o) ? RULES.vehicules : RULES.objets;
const orders = list => { const out = []; for (let i = 0; i < list.length;) { let j = i; while (j < list.length && list[j] === list[i]) j++; out.push(j - i > 1 ? `${j - i} × ${list[i]}` : String(list[i])); i = j; } return out.join(' + '); };

// état d'une ligne : quantité visée, faite (bornée), reste ; craft d'une seule usine : commandes (taille, fait) et celles à faire ;
// farm : en caisses du matériau (validations gardées en ressource ramenée, comme le site)
export function lineOf(x, l, done) {
  const o = item(l.key), tg = todoTarget(x, l), d = Math.min(tg, done[l.key] || 0), rest = Math.max(0, tg - d);
  const r = { l, o, tg, d, rest, p: tg ? d / tg : 1 };
  if (x.type === 'craft' && l.mpf !== l.fac) {
    r.ord = l.mpf ? split(l.n, mpfMax(o), RULES.min) : chunks(l.n, FAC);
    let start = 0;
    r.got = r.ord.map(n => { const g = Math.max(0, Math.min(n, d - start)); start += n; return g; });
    r.todo = r.ord.map((n, i) => i).filter(i => r.got[i] < r.ord[i]);
  }
  if (x.type === 'farm') { r.pc = perCrate(o); r.crates = Math.max(1, Math.round(tg / r.pc)); r.dc = Math.floor(d / r.pc + 1e-9); r.rc = Math.ceil(rest / r.pc - 1e-9); }
  return r;
}

/* ---------- textes ---------- */
const NF = new Intl.NumberFormat('fr-FR'), NF1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export const nf = v => NF.format(Math.round(v));
export const caisses = n => `${nf(n)} caisse${n >= 2 ? 's' : ''}`;
const bar = p => { const k = p >= 1 ? BAR : Math.min(BAR - 1, Math.floor(p * BAR)); return '▰'.repeat(k) + '▱'.repeat(BAR - k); };
const pct = p => (p >= 1 ? 100 : Math.floor(p * 100)) + ' %';
const TYPE = { craft: 'Craft', farm: 'Farm', move: 'Déplacer' };
const sc = s => { s = String(s || ''); if (!s.startsWith('V:')) return null; const v = s.slice(2), i = v.indexOf('|'); return i < 0 ? { hex: '', town: v } : { hex: v.slice(0, i), town: v.slice(i + 1) }; };
const place = s => { const x = sc(s); return x ? (x.hex ? `${x.town} (${x.hex})` : x.town) : ''; };
function route(a, b) {
  const x = sc(a), y = sc(b);
  if (!x || !y) return place(a) + ' › ' + place(b);
  return x.hex === y.hex ? `${x.town} › ${y.town}${x.hex ? ` (${x.hex})` : ''}` : `${place(a)} › ${place(b)}`;
}
const urlOf = x => SITE + '#/todo?l=' + encodeURIComponent(x.id);
const link = (label, url) => ({ type: 1, components: [{ type: 2, style: 5, label: cut(label, 80), url }] });
// bas d'une todolist : lien du site ; déplacement en cours : « Tout valider » devant
function foot(x) {
  const r = link('Ouvrir la todolist sur le site', urlOf(x));
  if (x.type === 'move' && x.state === 'open') r.components.unshift(btn('Tout valider', `skr:td:a:${x.id}:${x.ver}`, 1));
  return r;
}
const box = kids => ({ flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } });
const sep = { type: 14, divider: true, spacing: 1 };
const btn = (label, cid, style, em) => ({ type: 2, style, label: cut(label, 80), custom_id: cid.slice(0, 100), ...(em ? { emoji: em } : {}) });

// joueurs : les plus gros d'abord, max nommés, « et N autres » ; unit(q) : quantité affichée ; b : noms en gras (merci)
function people(vals, who, unit, max = 3, b = false) {
  const m = new Map();
  for (const v of vals) {
    const k = v.email || v.pseudo, e = m.get(k) || { n: '', q: 0 };
    e.q += v.q; e.n = v.pseudo || e.n || who(v.email); m.set(k, e);
  }
  const l = [...m.values()].filter(e => e.q > 0).sort((a, c) => c.q - a.q || (a.n < c.n ? -1 : a.n > c.n ? 1 : 0));   // sans Intl : moins de calcul
  if (!l.length) return '';
  const k = l.length - max, nm = e => b ? `**${md(cut(e.n, 24))}**` : md(cut(e.n, 24));
  return l.slice(0, max).map(e => `${nm(e)} (${unit(e.q)})`).join(', ') + (k > 0 ? ` et ${k} autre${k > 1 ? 's' : ''}` : '');
}

/* ---------- volets ---------- */
// volet d'un objet pas fini : { it (volet Discord), n (composants), c (caractères) }
function itemOf(x, r, li, mine, who, K, open1) {
  const { l, o } = r, name = nameOf(l.key), rows = [], btns = [], base = `${x.id}:${li}:${x.ver}`;
  const by = (unit = nf) => { const p = people(mine, who, unit); return p ? ` · par ${p}` : ''; };
  let desc;
  if (x.type === 'craft' && r.ord) {   // une seule usine : une ligne par commande
    const nDone = r.ord.length - r.todo.length, fac = l.mpf ? 'MPF' : 'Factory', em = K.obj(l.mpf ? 'k_mpf' : 'k_fac');
    if (nDone) rows.push(`🟣 Commande${nDone > 1 ? `s 1 à ${nDone}` : ' 1'}${by()}`);
    r.todo.slice(0, NEXT).forEach((i, j) => {
      const left = r.ord[i] - r.got[i];
      rows.push(`⚪ Commande ${i + 1} · **${caisses(left)}**${r.got[i] ? ` sur ${r.ord[i]}` : ''}${!nDone && !j && r.d ? by() : ''}`);
    });
    const more = r.todo.slice(NEXT).map(i => r.ord[i] - r.got[i]);
    if (more.length) {
      const same = more.slice(0, -1).every(n => n === more[0]), last = more[more.length - 1], k = more.length;
      rows.push(`-# … et ${k} autre${k > 1 ? 's' : ''} commande${k > 1 ? 's' : ''}${same ? ` de ${caisses(more[0])}` : ''}${same && last !== more[0] ? ` (la dernière : ${nf(last)})` : ''}`);
    }
    btns.push(btn(`Valider la commande ${r.todo[0] + 1}`, `skr:td:v:${base}:${r.todo[0]}`, 1, em));
    if (r.todo.length > 1) btns.push(btn('Plusieurs…', `skm:td:n:${base}`, 2));
    desc = `${nDone} / ${r.ord.length} commande${r.ord.length > 1 ? 's' : ''} · ${nf(r.d)} / ${caisses(r.tg)} · ${fac}${l.urgent ? ' · urgent' : ''}`;
  } else if (x.type === 'craft') {     // MPF ou Factory au choix
    const m = split(r.rest, mpfMax(o), RULES.min), f = chunks(r.rest, FAC);
    if (r.d) rows.push(`🟣 ${caisses(r.d)} lancée${r.d >= 2 ? 's' : ''}${by()}`);
    rows.push(`⚪ Reste **${caisses(r.rest)}** · en MPF : ${orders(m)} · en Factory : ${orders(f)}`);
    btns.push(btn(`Valider MPF · ${caisses(m[0] || r.rest)}`, `skr:td:w:${base}:m`, 1, K.obj('k_mpf')), btn(`Valider Factory · ${caisses(f[0] || r.rest)}`, `skr:td:w:${base}:f`, 1, K.obj('k_fac')),
      btn('Plusieurs…', `skm:td:n:${base}`, 2));
    desc = `${nf(r.d)} / ${caisses(r.tg)} · MPF ou Factory${l.urgent ? ' · urgent' : ''}`;
  } else if (x.type === 'farm') {
    const tag = TAG[l.key] || '', u = q => NF1.format(q / r.pc);
    if (r.d) rows.push(`🟣 ${u(r.d)} caisse${r.d / r.pc >= 2 ? 's' : ''} déposée${r.d / r.pc >= 2 ? 's' : ''}${by(u)}`);
    rows.push(`⚪ Reste **${caisses(r.rc)}** (${nf(r.rc * (o.q || 1))} ${tag}) · ≈ ${nf(r.rest)} ${resName(rawOf(o)[0])} à farmer`);
    btns.push(btn('Noter un dépôt…', `skm:td:n:${base}`, 1, K.obj('k_caisse')));
    desc = `${nf(r.dc)} / ${caisses(r.crates)} déposée${r.crates >= 2 ? 's' : ''} · ${nf(r.crates * (o.q || 1))} ${tag}${l.urgent ? ' · urgent' : ''}`;
  } else {
    const u = n => o.crate ? caisses(n) : nf(n), pl = n => n >= 2 ? 's' : '';
    if (r.d) rows.push(`🟣 ${u(r.d)} déplacé${o.crate ? 'e' : ''}${pl(r.d)}${by()}`);
    rows.push(`⚪ Reste **${u(r.rest)}** à déplacer${o.crate ? ` · ${NF1.format(r.rest / CONTAINER)} conteneur${r.rest / CONTAINER >= 2 ? 's' : ''}` : ''}`);
    btns.push(btn('Noter un déplacement…', `skm:td:n:${base}`, 1, K.obj('k_caisse')));
    desc = `${nf(r.d)} / ${u(r.tg)} déplacé${o.crate ? 'e' : ''}${pl(r.tg)}`;
  }
  const it = { label: cut(name, 100 - BAR - 1) + ' ' + bar(r.p), description: cut(desc), expanded: !!(l.urgent && r.rest > 0) || open1,
    components: [{ type: 10, content: rows.join('\n') }, { type: 1, components: btns }] };
  return { it, n: 2 + btns.length, c: it.label.length + it.description.length + it.components[0].content.length + btns.reduce((s, b) => s + b.label.length, 0) };
}

// volet « Terminé » : objets finis, avec qui
function doneItem(x, rs, vals, who) {
  const rows = [];
  let size = 0, k = 0;
  for (const r of rs) {
    const mine = vals.filter(v => v.line === r.l.key), u = x.type === 'farm' ? q => NF1.format(q / r.pc) : nf;
    const amt = x.type === 'farm' ? `${caisses(r.crates)} de ${TAG[r.l.key] || ''}` : r.o.crate || x.type === 'craft' ? caisses(r.tg) : nf(r.tg);
    const p = people(mine, who, u), row = `🟣 **${md(nameOf(r.l.key))}** · ${amt}${p ? ` · par ${p}` : ''}`;
    if (size + row.length > DONE_TXT && k) break;
    rows.push(row); size += row.length + 1; k++;
  }
  if (k < rs.length) rows.push(`-# … et ${rs.length - k} autre${rs.length - k > 1 ? 's' : ''}`);
  const it = { label: 'Terminé', description: cut(`${rs.length} objet${rs.length > 1 ? 's' : ''} · ${rs.map(r => nameOf(r.l.key)).join(', ')}`), expanded: false,
    components: [{ type: 10, content: rows.join('\n') }] };
  return { it, n: 1, c: it.label.length + it.description.length + it.components[0].content.length };
}

/* ---------- messages d'une todolist ---------- */
const WHEN = {
  craft: () => 'Dès que tu lances la commande à la MPF ou à la Factory.',
  farm: (x, rs) => `Dès que tu déposes tes caisses de ${[...new Set(rs.map(r => TAG[r.l.key]).filter(Boolean))].join(', ') || 'matériaux'} dans la stockpile.`,
  move: () => 'Dès que les caisses sont déposées à l’arrivée.'
};
// ligne de la barre : avancement de toute la todolist (pondéré comme sur le site : caisses, ressource ramenée pour le farm)
function totals(x, rs) {
  const T = rs.reduce((s, r) => s + r.tg, 0), D = rs.reduce((s, r) => s + r.d, 0), p = T ? D / T : 1;
  let amount;
  if (x.type === 'craft') {
    amount = `${nf(D)} / ${caisses(T)}`;
    if (rs.every(r => r.ord)) { const n = rs.reduce((s, r) => s + r.ord.length, 0), k = rs.reduce((s, r) => s + r.ord.length - r.todo.length, 0); amount += ` · ${nf(k)} / ${nf(n)} commande${n > 1 ? 's' : ''}`; }
  } else if (x.type === 'farm') {
    const n = rs.reduce((s, r) => s + r.crates, 0), k = rs.reduce((s, r) => s + Math.min(r.crates, r.dc), 0);
    amount = `${nf(k)} / ${caisses(n)} déposée${n >= 2 ? 's' : ''}`;
  } else {
    const all = rs.every(r => r.o.crate);
    amount = `${nf(D)} / ${all ? caisses(T) : nf(T)} déplacé${all ? 'e' : ''}${T >= 2 ? 's' : ''}`;
  }
  return { p, line: `\`${bar(p)}\` **${pct(p)}** · ${amount}` };
}
function head(x, rs, who, K, n) {
  const sub = [TYPE[x.type] || x.type];
  if (x.type === 'move') sub.push(md(route(x.from, x.to)));
  if (x.type === 'farm' && x.place) sub.push('à déposer : ' + md(place(x.place)));
  sub.push(`${rs.length} ${x.type === 'farm' ? `matériau${rs.length > 1 ? 'x' : ''}` : `objet${rs.length > 1 ? 's' : ''}`}`);
  const urg = rs.filter(r => r.l.urgent && r.rest > 0).length;
  if (urg) sub.push(`${K.e('k_pulse_rouge')}${urg} urgent${urg > 1 ? 's' : ''}`);
  sub.push(`envoyée par ${md(who(x.createdBy))} ${ts(x.sentAt || x.createdAt)}`);
  if (n > 1) sub.push(`message 1 sur ${n}`);
  const title = md(x.title || TYPE[x.type] || 'Todolist');
  return [`## ${K.e('k_todo')}${title}`, totals(x, rs).line, `-# ${sub.join(' · ')}`, `**Quand valider ?** ${WHEN[x.type] ? WHEN[x.type](x, rs) : ''}`,
    ...(x.note ? [md(x.note)] : [])].join('\n');
}
const suite = (x, k, n, m, K) => `### ${K.e('k_todo')}${md(x.title || TYPE[x.type] || 'Todolist')} (suite)\n-# message ${k + 1} sur ${n} · ${m ? `${m} objet${m > 1 ? 's' : ''}` : 'objets terminés'}`;

// todolist terminée : merci, puis retirée du salon 30 min après
function doneMsg(x, rs, vals, who, K) {
  const u = x.type === 'farm' ? q => NF1.format(q / (rs[0] ? rs[0].pc : 1)) : nf;
  const unit = x.type === 'farm' ? q => `${u(q)} caisse${q / (rs[0] ? rs[0].pc : 1) >= 2 ? 's' : ''}` : x.type === 'move' && !rs.every(r => r.o.crate) ? nf : q => caisses(q);
  const thanks = people(vals, who, unit, 5, true);
  return box([{ type: 10, content: [`## ${K.e('k_todo')}${md(x.title || TYPE[x.type] || 'Todolist')}`, totals(x, rs).line,
    `-# ${TYPE[x.type] || x.type} · terminée ${ts(x.doneAt)} · retirée du salon ${ts(x.doneAt + TODO_SHOW_DONE)}`, ...(thanks ? [`Merci à ${thanks}.`] : [])].join('\n') },
  link('Ouvrir la todolist sur le site', urlOf(x))]);
}

// messages d'une todolist, de haut en bas : volets répartis par 8 au plus (composants, caractères, 10 volets), « Terminé » à la fin
export function listMsgs(x, vals, who, K, legacy = false) {
  const done = todoDone(x, vals), rs = x.lines.map((l, li) => ({ ...lineOf(x, l, done), li }));
  if (x.state === 'done') return [{ k: `${x.id}:fin`, body: doneMsg(x, rs, vals, who, K) }];
  const open = rs.filter(r => r.rest > 0), fin = rs.filter(r => r.rest <= 0);
  const items = open.map(r => itemOf(x, r, r.li, vals.filter(v => v.line === r.l.key), who, K, open.length === 1));
  const h1 = head(x, rs, who, K, 99).length + 2, pages = [];
  let cur = [], comp = 0, size = 0;
  const base = BASE + (x.type === 'move' ? 1 : 0);   // « Tout valider »
  const fits = (it, first) => cur.length + 1 <= VOLETS && base + comp + it.n <= MAXC && (first ? h1 : 160) + size + it.c <= BUDGET;
  const add = it => {
    if (cur.length && !fits(it, !pages.length)) { pages.push(cur); cur = []; comp = 0; size = 0; }
    cur.push(it); comp += it.n; size += it.c;
  };
  items.forEach(add);
  if (fin.length) add(doneItem(x, fin, vals, who));
  pages.push(cur);
  const n = pages.length;
  return pages.map((pg, k) => {
    const kids = [{ type: 10, content: k ? suite(x, k, n, pg.filter(p => p.it.label !== 'Terminé').length, K) : head(x, rs, who, K, n) }, sep];
    if (legacy) pg.forEach(p => kids.push({ type: 10, content: `**${md(p.it.label)}**\n-# ${md(p.it.description)}\n${p.it.components[0].content}` }, ...p.it.components.slice(1)));
    else if (pg.length) kids.push({ type: 24, items: pg.map(p => p.it) });
    if (k === n - 1) kids.push(sep, foot(x));
    return { k: `${x.id}:${k}/${n}`, body: box(kids) };
  });
}

// messages du salon, du haut vers le bas : todolists envoyées (et terminées depuis moins de 30 min), la plus ancienne en haut
export function build(rows, vals, now, emoMap, who, legacy = false) {
  const K = emoKit(emoMap);
  const shown = rows.filter(x => x.state === 'open' || (x.state === 'done' && now - x.doneAt < TODO_SHOW_DONE))
    .sort((a, b) => (a.sentAt || a.createdAt) - (b.sentAt || b.createdAt) || (a.id < b.id ? -1 : 1));
  if (!shown.length) return [{ k: 'vide', body: box([{ type: 10, content: `## ${K.e('k_todo')}Todolists\n-# Aucune todolist en cours : elles apparaissent ici dès qu’elles sont envoyées depuis le site.` },
    link('Ouvrir les todolists sur le site', SITE + '#/todo')]) }];
  const by = new Map();
  vals.forEach(v => { if (!by.has(v.list)) by.set(v.list, []); by.get(v.list).push(v); });
  return shown.flatMap(x => listMsgs(x, by.get(x.id) || [], who, K, legacy));
}

/* ---------- passage ---------- */
// empreinte des todolists (une requête) : le Cron ne repasse que si elle a changé
const SIG = ["SELECT COUNT(*) AS n, COALESCE(SUM(ver), 0) AS v, COALESCE(MAX(updated_at), 0) AS u, COALESCE(SUM(state = 'open'), 0) AS o FROM todos",
  'SELECT COUNT(*) AS n, COALESCE(MAX(at), 0) AS a, COALESCE(SUM(q), 0) AS q FROM vals'];
// FORME : présentation des messages, à augmenter quand elle change (le premier Cron après la mise en ligne refait alors le salon)
const FORME = 2;
const sigOf = (t, v) => [FORME, t.n, t.v, t.u, t.o, v.n, v.a, v.q].join('.');
const namesOf = rows => {
  const out = {};
  let l = [];
  try { l = JSON.parse((rows && rows[0] && rows[0].v) || '[]'); } catch (e) { l = []; }
  (Array.isArray(l) ? l : []).forEach(x => { if (Array.isArray(x) && x[0]) out[String(x[0]).toLowerCase()] = String(x[1] || ''); });
  return out;
};
async function target(env, run, now, peek, legacy) {
  const d = db(env), from = now - TODO_SHOW_DONE;
  const [tr, vr, ur, st, sv] = await d.batch([
    d.prepare("SELECT * FROM todos WHERE state = 'open' OR (state = 'done' AND done_at > ?) ORDER BY rowid").bind(from),
    d.prepare("SELECT * FROM vals WHERE list IN (SELECT id FROM todos WHERE state = 'open' OR (state = 'done' AND done_at > ?)) ORDER BY rowid").bind(from),
    d.prepare("SELECT v FROM meta WHERE k = 'users'"), d.prepare(SIG[0]), d.prepare(SIG[1])
  ]);
  const rows = (tr.results || []).map(todoOf), map = await emojis(env, run, now, peek);
  const msgs = build(rows, (vr.results || []).map(valOf), now, map, whoOf(namesOf(ur.results)), legacy);
  for (const m of msgs) m.h = (await sha256(JSON.stringify(m.body))).slice(0, 16);
  const due = rows.filter(x => x.state === 'done').map(x => x.doneAt + TODO_SHOW_DONE).sort((a, b) => a - b)[0] || 0;
  msgs.extra = { sig: sigOf((st.results || [])[0] || {}, (sv.results || [])[0] || {}), due, emo: Object.keys(EMO_TD).every(k => !!map[k]) };
  return msgs;
}

const CFG = { pre: PRE, ready: todoReady, ch: env => String(env.TODO_CHANNEL).trim(), target, mark: ':td:', label: 'salon des todolists' };
export const syncTodoChannel = (env, now, opt = {}) => syncSalon(env, now, opt, CFG);
export const lastTodoSync = env => lastSync(env, PRE);

// Cron : passage seulement s'il y a quelque chose à faire (rien de neuf : une requête, pas de calcul des messages)
export async function todoCron(env, now, opt = {}) {
  if (!todoReady(env)) return { skipped: 'config' };
  const last = await lastSync(env, PRE);
  let want = !last || !!last.more || !!last.err || last.emo === false || (last.due > 0 && now >= last.due) || now - (Number(last.at) || 0) > CALM_MS;
  if (!want) {
    const d = db(env), [t, v] = await d.batch([d.prepare(SIG[0]), d.prepare(SIG[1])]);
    want = sigOf((t.results || [])[0] || {}, (v.results || [])[0] || {}) !== last.sig;
  }
  return want ? syncTodoChannel(env, now, opt) : { skipped: 'calm' };
}

/* ---------- clics : valider, fenêtres, Annuler ---------- */
const T = {
  fr: {
    order: (k, n) => `Commande ${k} validée · ${n}`, orders: (k, n) => `${k} commandes validées · ${n}`, fac: (w, n) => `Commande ${w} validée · ${n}`,
    started: (k, n) => `${k} caisse${k >= 2 ? 's' : ''} lancée${k >= 2 ? 's' : ''} · ${n}`, dep: n => `Dépôt noté · ${n}`, moved: n => `Déplacement noté · ${n}`,
    plus: q => `+${caisses(q)}`, plusN: q => `+${nf(q)}`, now: (d, t) => `${d} / ${t} caisses`, nowN: (d, t) => `${d} / ${t}`,
    finished: 'Todolist terminée, merci à tous !', undoHint: 'Erreur ? Annuler possible pendant 10 min.', undo: 'Annuler',
    undone: n => `Validation annulée · ${n}`, late: 'Trop tard pour annuler (10 min) : demande à un admin de corriger sur le site.',
    other: 'Seule la personne qui a validé peut annuler.', gone: 'Cette todolist n’existe plus.', gone2: 'Cette validation a déjà été annulée.',
    closed: 'Cette todolist est déjà terminée.', changed: 'La todolist vient de changer : réessaie avec le message à jour.',
    full: n => `${n} est déjà terminé.`, already: k => `La commande ${k} vient d’être validée par quelqu’un d’autre : prends la suivante (message mis à jour).`,
    bad: m => `Il faut un nombre de 1 à ${m}, en chiffres seulement : rien n’a été noté.`, err: 'Erreur inattendue, réessaie dans un moment.',
    mOrders: 'Commandes lancées', mOrdersD: (m, s) => `Un nombre de 1 à ${m}, en chiffres · ${caisses(s)} par commande`,
    mCrates: 'Caisses lancées', mCratesD: (m, a, b) => `Un nombre de 1 à ${m}, en chiffres · commande MPF : ${a}, Factory : ${b}`,
    mDep: 'Caisses déposées', mDepD: (m, q, t) => `Un nombre de 1 à ${m}, en chiffres · 1 caisse = ${q} ${t}`,
    mMove: 'Caisses déplacées', mMoveN: 'Nombre déplacé', mMoveD: (m, r) => `Un nombre de 1 à ${m}, en chiffres · ${r}`, ph: m => `1 à ${m}`,
    allQ: 'Valider tout le déplacement ?', allT: q => `Reste **${q}** à déplacer.`, allHint: 'Seulement quand tout est déposé à l’arrivée : tout sera noté à ton nom.',
    allOk: 'Oui, tout valider', all: n => `Tout est validé · ${n}`, units: n => `${nf(n)} véhicule${n >= 2 ? 's' : ''} ou structure${n >= 2 ? 's' : ''}`, crates: caisses, and: ' et '
  },
  en: {
    order: (k, n) => `Order ${k} validated · ${n}`, orders: (k, n) => `${k} orders validated · ${n}`, fac: (w, n) => `${w} order validated · ${n}`,
    started: (k, n) => `${k} crate${k >= 2 ? 's' : ''} started · ${n}`, dep: n => `Drop-off saved · ${n}`, moved: n => `Move saved · ${n}`,
    plus: q => `+${q} crate${q >= 2 ? 's' : ''}`, plusN: q => `+${q}`, now: (d, t) => `${d} / ${t} crates`, nowN: (d, t) => `${d} / ${t}`,
    finished: 'To-do list done, thanks everyone!', undoHint: 'Mistake? You can undo for 10 min.', undo: 'Undo',
    undone: n => `Validation undone · ${n}`, late: 'Too late to undo (10 min): ask an admin to fix it on the site.',
    other: 'Only the person who validated can undo.', gone: 'This to-do list no longer exists.', gone2: 'This validation was already undone.',
    closed: 'This to-do list is already done.', changed: 'The to-do list just changed: try again with the updated message.',
    full: n => `${n} is already done.`, already: k => `Order ${k} was just validated by someone else: take the next one (message updated).`,
    bad: m => `Enter a number from 1 to ${m}, digits only: nothing was saved.`, err: 'Unexpected error, try again in a moment.',
    mOrders: 'Orders started', mOrdersD: (m, s) => `A number from 1 to ${m}, digits only · ${s} crate${s >= 2 ? 's' : ''} per order`,
    mCrates: 'Crates started', mCratesD: (m, a, b) => `A number from 1 to ${m}, digits only · MPF order: ${a}, Factory: ${b}`,
    mDep: 'Crates dropped off', mDepD: (m, q, t) => `A number from 1 to ${m}, digits only · 1 crate = ${q} ${t}`,
    mMove: 'Crates moved', mMoveN: 'Number moved', mMoveD: (m, r) => `A number from 1 to ${m}, digits only · ${r}`, ph: m => `1 to ${m}`,
    allQ: 'Validate the whole move?', allT: q => `**${q}** left to move.`, allHint: 'Only once everything is dropped off at the destination: it will all be saved under your name.',
    allOk: 'Yes, validate all', all: n => `All validated · ${n}`, units: n => `${n} vehicle${n >= 2 ? 's' : ''} or structure${n >= 2 ? 's' : ''}`, crates: n => `${n} crate${n >= 2 ? 's' : ''}`, and: ' and '
  },
  zh: {
    order: (k, n) => `订单 ${k} 已确认 · ${n}`, orders: (k, n) => `${k} 个订单已确认 · ${n}`, fac: (w, n) => `${w} 订单已确认 · ${n}`,
    started: (k, n) => `已开始生产 ${k} 箱 · ${n}`, dep: n => `已记录存放 · ${n}`, moved: n => `已记录调运 · ${n}`,
    plus: q => `+${q} 箱`, plusN: q => `+${q}`, now: (d, t) => `${d} / ${t} 箱`, nowN: (d, t) => `${d} / ${t}`,
    finished: '待办清单已完成，感谢大家！', undoHint: '填错了？10 分钟内可以撤销。', undo: '撤销',
    undone: n => `已撤销确认 · ${n}`, late: '已超过 10 分钟，无法撤销：请管理员在网站上修改。',
    other: '只有确认的人才能撤销。', gone: '此待办清单已不存在。', gone2: '此确认已被撤销。',
    closed: '此待办清单已完成。', changed: '待办清单刚刚有变动：请在更新后的消息上重试。',
    full: n => `${n} 已完成。`, already: k => `订单 ${k} 刚被其他人确认：请做下一个（消息已更新）。`,
    bad: m => `请输入 1 到 ${m} 的数字（只能填数字）：未记录任何内容。`, err: '意外错误，请稍后再试。',
    mOrders: '已开始的订单', mOrdersD: (m, s) => `1 到 ${m} 的数字（只能填数字）· 每个订单 ${s} 箱`,
    mCrates: '已开始生产的箱数', mCratesD: (m, a, b) => `1 到 ${m} 的数字（只能填数字）· MPF 订单：${a}，工厂：${b}`,
    mDep: '已存放的箱数', mDepD: (m, q, t) => `1 到 ${m} 的数字（只能填数字）· 1 箱 = ${q} ${t}`,
    mMove: '已运送的箱数', mMoveN: '已运送数量', mMoveD: (m, r) => `1 到 ${m} 的数字（只能填数字）· ${r}`, ph: m => `1 – ${m}`,
    allQ: '确认整个调运？', allT: q => `还有 **${q}** 需要运送。`, allHint: '请在全部物资都存放到目的地之后再确认：全部将以你的名义记录。',
    allOk: '是的，全部确认', all: n => `已全部确认 · ${n}`, units: n => `${n} 辆载具或结构`, crates: n => `${n} 箱`, and: '和 '
  }
};

// compte du clic : clé d:<id Discord> (celle du site), pseudo du site s'il en a un, sinon nom sur le serveur Discord
async function whoClick(env, i) {
  const m = i.member || {}, us = m.user || {}, uid = String(us.id || ''), key = /^\d{1,25}$/.test(uid) ? 'd:' + uid : '';
  const r = (await metaGet(env, ['users'])).users, names = namesOf(r ? [r] : []);
  return { u: { email: key, pseudo: cut(names[key] || String(m.nick || us.global_name || us.username || '?'), 40) }, names };
}
async function load(env, id) {
  const d = db(env);
  const [tr, vr] = await d.batch([d.prepare('SELECT * FROM todos WHERE id = ?').bind(String(id || '')), d.prepare('SELECT * FROM vals WHERE list = ? ORDER BY rowid').bind(String(id || ''))]);
  const r = (tr.results || [])[0];
  return r ? { x: todoOf(r), vals: (vr.results || []).map(valOf) } : null;
}
// quantités d'un déplacement, l = [[objet, nombre]…] : « 72 caisses et 2 véhicules ou structures »
function amount(t, l) {
  const sum = crate => l.reduce((s, [key, q]) => s + (item(key).crate === crate ? q : 0), 0), c = sum(true), u = sum(false);
  return [c ? t.crates(c) : '', u ? t.units(u) : ''].filter(Boolean).join(t.and);
}
// « Tout valider » d'un déplacement : question en privé (skr:), puis « Oui » (sku:, la question est remplacée par la réponse). « Oui »
// cliqué deux fois de suite : la même réponse, avec son bouton Annuler
async function allClick(env, run, i, now, c, t, K, parts) {
  const got = await load(env, parts[3]), x = got && got.x, old = got && got.vals.filter(v => v.email === c.u.email && now - v.at < UNDO_MS).map(lotOf).filter(Boolean).pop();
  const say = async (x, lot, l) => {
    await answer(env, run, i, [
      { type: 10, content: `### ${K.e('k_point_bleu')}${t.all(titleOf(x))}\n+${amount(t, l.map(v => [v.line, v.q]))}${x.state === 'done' ? '\n' + t.finished : ''}\n-# ${t.undoHint}` },
      { type: 1, components: [btn(t.undo, 'sku:td:' + lot, 2)] }
    ]);
  };
  const yes = parts[0] === 'sku';
  if (yes && x && x.state === 'done' && old) { await say(x, old, got.vals.filter(v => lotOf(v) === old)); return false; }
  const err = !x || x.state === 'draft' || x.type !== 'move' ? t.gone : x.state === 'done' ? t.closed : Number(parts[4]) !== x.ver ? t.changed : '';
  if (err) { await answer(env, run, i, note(err)); return false; }
  if (!yes) {
    const d = todoDone(x, got.vals), rest = x.lines.map(l => [l.key, lineOf(x, l, d).rest]);
    await answer(env, run, i, [
      { type: 10, content: `### ${t.allQ}\n${titleOf(x)}\n${t.allT(amount(t, rest))}\n-# ${t.allHint}` },
      { type: 1, components: [btn(t.allOk, `sku:td:a:${x.id}:${x.ver}`, 1)] }
    ]);
    return false;
  }
  const s = await addRest(env, c.u, x.id, now);
  if (!s.l.length) { await answer(env, run, i, note(t.closed)); return true; }   // finie par quelqu'un d'autre juste avant
  await say(s.x, s.lot, s.l);
  return true;
}
const titleOf = x => md(cut(x.title || route(x.from, x.to), 120));

// todolist et ligne d'un bouton (skr:td:<k>:<id>:<ligne>:<ver>…) ; refus : { err } (texte de la réponse privée)
function pick(t, L, got, parts) {
  if (!got || got.x.state === 'draft') return { err: t.gone };
  const { x, vals } = got;
  if (x.state === 'done') return { err: t.closed };
  const l = x.lines[Number(parts[4])];
  if (!l || !/^\d+$/.test(parts[4] || '') || Number(parts[5]) !== x.ver) return { err: t.changed };
  const r = lineOf(x, l, todoDone(x, vals));
  if (r.rest <= 0) return { err: t.full(nameOf(l.key, L)) };
  return { x, vals, l, r };
}
// plus grand nombre accepté dans la fenêtre : commandes (craft d'une usine), caisses (sinon ; farm : caisses du matériau)
const maxOf = (x, r) => x.type === 'craft' && r.ord ? r.todo.length : x.type === 'farm' ? r.rc : r.rest;
// valeur tapée dans la fenêtre (composant Label, ou ancienne rangée), champ « n »
function valueOf(list) {
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c !== 'object') continue;
    if (c.custom_id === 'n' && typeof c.value === 'string') return c.value;
    const v = valueOf(c.component ? [c.component] : c.components);
    if (v !== undefined) return v;
  }
  return undefined;
}

// fenêtre de saisie (bouton skm:td:n:…) : réponse directe, renvoyée à Discord par le relais
export async function tdModal(env, i, now) {
  const L = langFor(i), t = T[L], parts = String(i.data.custom_id).split(':');
  const p = pick(t, L, await load(env, parts[3]), parts);
  if (p.err) return { type: 4, data: { flags: EPH, content: p.err, allowed_mentions: { parse: [] } } };
  const { x, l, r } = p, o = r.o, max = maxOf(x, r);
  let label, desc;
  if (x.type === 'craft' && r.ord) { label = t.mOrders; desc = t.mOrdersD(max, l.mpf ? mpfMax(o) : FAC); }
  else if (x.type === 'craft') { label = t.mCrates; desc = t.mCratesD(max, mpfMax(o), FAC); }
  else if (x.type === 'farm') { label = t.mDep; desc = t.mDepD(max, o.q || 1, TAG[l.key] || ''); }
  else { label = o.crate ? t.mMove : t.mMoveN; desc = t.mMoveD(max, route(x.from, x.to)); }
  return { type: 9, data: { custom_id: `skm:td:n:${x.id}:${parts[4]}:${x.ver}`.slice(0, 100), title: cut(nameOf(l.key, L), 45), components: [
    { type: 18, label: cut(label, 45), description: cut(desc, 100),
      component: { type: 4, custom_id: 'n', style: 1, min_length: 1, max_length: Math.min(7, String(max).length), required: true, placeholder: cut(t.ph(max), 100) } }
  ] } };
}

export async function tdClick(env, run, i, now) {
  const L = langFor(i), t = T[L], cid = String((i.data || {}).custom_id || ''), parts = cid.split(':');
  const c = await whoClick(env, i), name = k => nameOf(k, L);
  if (!c.u.email) { await answer(env, run, i, note(t.err)); return false; }
  const K = emoKit(await emojis(env, run, now, true).catch(() => ({})));
  if (parts[2] === 'a') return allClick(env, run, i, now, c, t, K, parts);
  if (cid.startsWith('sku:td:')) {
    let s;
    try { s = await dropVal(env, parts[2], now, v => { if (v.email !== c.u.email) throw E('forbidden'); if (now - v.at > UNDO_MS) throw E('late'); }); }
    catch (err) {
      const m = { forbidden: t.other, late: t.late, not_found: t.gone2 }[err.message];
      if (!m) throw err;
      await answer(env, run, i, note(m)); return false;
    }
    if (s.l.length > 1) { await answer(env, run, i, note(`### ${t.undone(s.x ? titleOf(s.x) : '')}\n−${amount(t, s.l.map(v => [v.line, v.q]))}`)); return true; }
    const l = s.x && s.x.lines.find(a => a.key === s.v.line), r = l ? lineOf(s.x, l, todoDone(s.x, s.vals)) : null;
    const amt = r && s.x.type === 'farm' ? `−${NF1.format(s.v.q / r.pc)}` : `−${nf(s.v.q)}`;
    await answer(env, run, i, note(`### ${t.undone(name(s.v.line))}\n${amt}${r ? ` · ${s.x.type === 'farm' ? t.now(nf(r.dc), nf(r.crates)) : r.o.crate || s.x.type === 'craft' ? t.now(nf(r.d), nf(r.tg)) : t.nowN(nf(r.d), nf(r.tg))}` : ''}`));
    return true;
  }
  const p = pick(t, L, await load(env, parts[3]), parts);
  if (p.err) { await answer(env, run, i, note(p.err)); return false; }
  const { x, l, r } = p, kind = parts[2];
  let q, k = 0, title;
  if (kind === 'v') {                                     // une commande (craft d'une seule usine)
    const o = Number(parts[6]);
    if (!r.ord || !/^\d+$/.test(parts[6] || '') || o >= r.ord.length) { await answer(env, run, i, note(t.changed)); return false; }
    if (r.got[o] >= r.ord[o]) { await answer(env, run, i, note(t.already(o + 1))); return false; }
    q = r.ord[o] - r.got[o]; title = t.order(o + 1, name(l.key));
  } else if (kind === 'w') {                              // une commande MPF ou Factory (au choix)
    if (r.ord || !/^[mf]$/.test(parts[6] || '')) { await answer(env, run, i, note(t.changed)); return false; }
    q = parts[6] === 'f' ? Math.min(FAC, r.rest) : split(r.rest, mpfMax(r.o), RULES.min)[0] || r.rest;
    title = t.fac(parts[6] === 'f' ? 'Factory' : 'MPF', name(l.key));
  } else if (kind === 'n' && i.type === 5) {              // nombre tapé dans la fenêtre
    const max = maxOf(x, r), v = String(valueOf((i.data || {}).components) ?? '').trim();
    if (!/^\d{1,7}$/.test(v) || Number(v) < 1 || Number(v) > max) { await answer(env, run, i, note(t.bad(max))); return false; }
    k = Number(v);
    if (x.type === 'craft' && r.ord) { q = r.todo.slice(0, k).reduce((s, j) => s + r.ord[j] - r.got[j], 0); title = k > 1 ? t.orders(k, name(l.key)) : t.order(r.todo[0] + 1, name(l.key)); }
    else if (x.type === 'craft') { q = k; title = t.started(k, name(l.key)); }
    else if (x.type === 'farm') { q = Math.min(r.rest, Math.round(k * r.pc)); title = t.dep(name(l.key)); }
    else { q = k; title = t.moved(name(l.key)); }
  } else { await answer(env, run, i, note(t.changed)); return false; }
  const s = await addVal(env, c.u, x.id, l.key, q, now), r2 = lineOf(s.x, l, todoDone(s.x, s.vals));
  const plus = x.type === 'farm' ? t.plus(k) : r.o.crate || x.type === 'craft' ? t.plus(q) : t.plusN(q);
  const nowTxt = x.type === 'farm' ? t.now(nf(r2.dc), nf(r2.crates)) : r.o.crate || x.type === 'craft' ? t.now(nf(r2.d), nf(r2.tg)) : t.nowN(nf(r2.d), nf(r2.tg));
  await answer(env, run, i, [
    { type: 10, content: `### ${K.e('k_point_bleu')}${title}\n${plus} · ${nowTxt}${s.x.state === 'done' ? '\n' + t.finished : ''}\n-# ${t.undoHint}` },
    { type: 1, components: [{ type: 2, style: 2, label: t.undo, custom_id: 'sku:td:' + s.vid }] }
  ]);
  return true;
}

// pour discordRoute (salon.js) : clics du salon des todolists
export const TODO_CLICKS = { re: /^sk[rum]:td:/, handle: tdClick, sync: syncTodoChannel, modal: tdModal };
