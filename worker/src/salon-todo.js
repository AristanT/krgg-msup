// KRGG HOME - salon Discord des todolists (Worker « krgg-api »), demandes d'Ari du 19 décembre 2026 (maquette C2 choisie) :
// les todolists envoyées depuis le site, une par message (plusieurs messages à la suite pour une grosse todolist), un volet par
// objet avec sa barre d'avancement dans le titre, barre de toute la todolist en haut et « Quand valider ? » juste en dessous :
// craft dès que la commande est lancée à la MPF ou à la Factory, farm dès que les caisses (bmat…) sont déposées dans la
// stockpile, déplacer dès que les caisses sont à l'arrivée.
// Craft d'une seule usine : commandes en texte (faites, avec qui ; les 3 suivantes), boutons « Valider la commande N » et
// « Plusieurs… » (fenêtre : nombre de commandes lancées) ; MPF ou Factory au choix : un bouton par usine et « Plusieurs… »
// (caisses lancées). Farm : « Noter un dépôt… » (caisses déposées).
// Déplacer (demandes d'Ari du 2 janvier 2027) : toute la todolist dans un seul message, une ligne par objet ; menu « Noter un objet
// déplacé… » (fenêtre : caisses déplacées) ; « Tout valider » (fenêtre : qui a aidé, et case « Ajouter tout mon salon vocal ») note tout ce
// qui reste d'un coup, Annuler retire tout aussi ; ceux qui ont aidé sont remerciés avec la personne qui a validé (aides.js).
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
// Clics : custom_id skr:td:… (valider), sku:td:… (Annuler : la réponse privée est remplacée), skm:td:… (menu ou bouton qui ouvre une fenêtre,
// puis fenêtre envoyée), via le relais (relais 4).
// Réglage : TODO_CHANNEL (wrangler.jsonc, salon donné par Ari ; pas secret), différent des salons des stockpiles et des Engine Rooms.
// Table meta : dct:msgs, dct:last (visible dans /ping), dct:lock, dct:want, dct:nocol (comme dcs:… dans salon.js), dct:avec:… (qui a aidé :
// dernier choix d'une personne pour une todolist, 30 min).

import S from '../../data/stock.json' with { type: 'json' };
import C from '../../data/couts.json' with { type: 'json' };
import { clean } from '../../js/medcalc.js';
import { E, sha256, arr } from './util.js';
import { db, metaGet, metaPut } from './db.js';
import { whoOf } from './auth.js';
import { todoOf, valOf, todoDone, todoTarget, addVal, addRest, dropVal, TODO_SHOW_DONE } from './todo.js';
import { MAX_AVEC, aides, vocal } from './aides.js';
import { depuis, didOf } from './medailles.js';
import { SITE, V2, EPH, BUDGET, MAXP, UNDO_MS, VOLETS, EMO, md, cut, ts, langFor, emoKit as kit, emojis as emo, answer, note, syncSalon, lastSync } from './salon.js';

const PRE = 'dct';
const FAC = 4, CONTAINER = 60, NEXT = 3;   // caisses par commande en Factory, par conteneur ; commandes à faire montrées par objet
const RULES = C.mpf;                        // MPF : 9 caisses par commande (5 pour un véhicule), 3 au moins
const BAR = 10, BASE = 7, MAXC = 40;        // barre : 10 cases ; composants fixes d'un message ; composants par message (Discord)
const CALM_MS = 6 * 36e5;                   // Cron : passage de contrôle au moins toutes les 6 h
const DONE_TXT = 1200;                      // texte du volet « Terminé » (la suite : « et N autres »)
const OUVERT = 20;                          // déplacer : liste ouverte d'office jusqu'à ce nombre d'objets
const AVEC_MS = 30 * 6e4;                   // « Tout valider » : ceux qui ont aidé, repris si la même personne recommence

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
// bas d'une todolist : lien du site ; déplacement en cours : « Tout valider » devant (fenêtre)
function foot(x) {
  const r = link('Ouvrir la todolist sur le site', urlOf(x));
  if (x.type === 'move' && x.state === 'open') r.components.unshift(btn('Tout valider', `skm:td:a:${x.id}:${x.ver}`, 1));
  return r;
}
const box = kids => ({ flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } });
const sep = { type: 14, divider: true, spacing: 1 };
const btn = (label, cid, style, em) => ({ type: 2, style, label: cut(label, 80), custom_id: cid.slice(0, 100), ...(em ? { emoji: em } : {}) });

// joueurs : les plus gros d'abord, max nommés, « et N autres » ; unit(q) : quantité affichée ; b : noms en gras (merci). Ceux qui ont aidé
// comptent avec la personne qui a validé, un seul total pour l'équipe : « A et 3 autres (80) », tous nommés dans le merci
const suiteDe = (l, et) => l.length > 1 ? l.slice(0, -1).join(', ') + et + l[l.length - 1] : l[0] || '';
function people(vals, who, unit, max = 3, b = false) {
  const m = new Map();
  for (const v of vals) {
    const moi = v.email || v.pseudo, n = v.pseudo || who(v.email), g = v.avec.map(a => a[0]), k = g.length ? [moi, ...g].sort().join(' ') : moi;
    const e = m.get(k) || { l: [], q: 0 };
    e.q += v.q; e.l = [n, ...v.avec.map(a => a[1])]; m.set(k, e);
  }
  const l = [...m.values()].filter(e => e.q > 0).sort((a, c) => c.q - a.q || (a.l[0] < c.l[0] ? -1 : a.l[0] > c.l[0] ? 1 : 0));   // sans Intl : moins de calcul
  if (!l.length) return '';
  const k = l.length - max, nom = n => b ? `**${md(cut(n, 24))}**` : md(cut(n, 24));
  const nm = e => b || e.l.length < 3 ? suiteDe(e.l.map(nom), ' et ') : `${nom(e.l[0])} et ${e.l.length - 1} autres`;
  return l.slice(0, max).map(e => `${nm(e)} (${unit(e.q)}${b && e.l.length > 1 ? ' ensemble' : ''})`).join(', ') + (k > 0 ? ` et ${k} autre${k > 1 ? 's' : ''}` : '');
}

/* ---------- volets ---------- */
// volet d'un objet pas fini (craft, farm) : { it (volet Discord), n (composants), c (caractères) }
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
  } else {                             // farm
    const tag = TAG[l.key] || '', u = q => NF1.format(q / r.pc);
    if (r.d) rows.push(`🟣 ${u(r.d)} caisse${r.d / r.pc >= 2 ? 's' : ''} déposée${r.d / r.pc >= 2 ? 's' : ''}${by(u)}`);
    rows.push(`⚪ Reste **${caisses(r.rc)}** (${nf(r.rc * (o.q || 1))} ${tag}) · ≈ ${nf(r.rest)} ${resName(rawOf(o)[0])} à farmer`);
    btns.push(btn('Noter un dépôt…', `skm:td:n:${base}`, 1, K.obj('k_caisse')));
    desc = `${nf(r.dc)} / ${caisses(r.crates)} déposée${r.crates >= 2 ? 's' : ''} · ${nf(r.crates * (o.q || 1))} ${tag}${l.urgent ? ' · urgent' : ''}`;
  }
  const it = { label: cut(name, 100 - BAR - 1) + ' ' + bar(r.p), description: cut(desc), expanded: !!(l.urgent && r.rest > 0) || open1,
    components: [{ type: 10, content: rows.join('\n') }, { type: 1, components: btns }] };
  return { it, n: 2 + btns.length, c: it.label.length + it.description.length + it.components[0].content.length + btns.reduce((s, b) => s + b.label.length, 0) };
}

// volet « Terminé » : objets finis, avec qui ; max : caractères de sa liste
function doneItem(x, rs, vals, who, max = DONE_TXT) {
  const rows = [];
  let size = 0, k = 0;
  for (const r of rs) {
    const mine = vals.filter(v => v.line === r.l.key), u = x.type === 'farm' ? q => NF1.format(q / r.pc) : nf;
    const amt = x.type === 'farm' ? `${caisses(r.crates)} de ${TAG[r.l.key] || ''}` : r.o.crate || x.type === 'craft' ? caisses(r.tg) : nf(r.tg);
    const p = people(mine, who, u), row = `🟣 **${md(nameOf(r.l.key))}** · ${amt}${p ? ` · par ${p}` : ''}`;
    if (size + row.length > max && k) break;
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

// déplacement : tout dans un seul message (demande d'Ari du 2 janvier 2027) : une ligne par objet, objets finis dans « Terminé », un menu de 25
// objets au plus (80 objets : 4 menus). Liste trop longue pour Discord : sans les joueurs, puis noms raccourcis, puis « et N autres »
function moveMsg(x, rs, vals, who, K, legacy) {
  const open = rs.filter(r => r.rest > 0), fin = rs.filter(r => r.rest <= 0), h = head(x, rs, who, K, 1), n = open.length;
  const u = (r, q) => r.o.crate ? nf(q) : '×' + nf(q), c = open.reduce((s, r) => s + (r.o.crate ? r.rest : 0), 0), box60 = Math.ceil(c / CONTAINER);
  const ligne = (r, max, by) => {
    const p = by && r.d ? people(vals.filter(v => v.line === r.l.key), who, nf) : '';
    return `⚪ ${md(cut(nameOf(r.l.key), max))} · ${r.d ? `reste **${u(r, r.rest)}** sur ${nf(r.tg)}` : `**${u(r, r.rest)}**`}${p ? ` · par ${p}` : ''}`;
  };
  const room = BUDGET - h.length - 300;                       // 300 : titres et descriptions des volets, boutons
  const dn = fin.length ? doneItem(x, fin, vals, who, Math.max(150, Math.min(DONE_TXT, room - n * 50))) : null, left = room - (dn ? dn.c : 0);
  const long = l => l.reduce((s, a) => s + a.length + 1, 0);
  let rows = [];
  for (const [max, by] of [[60, true], [60, false], [30, false], [18, false]]) { rows = open.map(r => ligne(r, max, by)); if (long(rows) <= left) break; }
  if (long(rows) > left) { while (rows.length && long(rows) > left - 60) rows.pop(); rows.push(`-# … et ${n - rows.length} autres, dans le menu et sur le site`); }
  const items = [...(n ? [{ label: `${n} objet${n > 1 ? 's' : ''} à déplacer`, description: cut(amount(T.fr, open.map(r => [r.l.key, r.rest])) + (c ? ` · ${nf(box60)} conteneur${box60 > 1 ? 's' : ''}` : '')),
    expanded: n <= OUVERT, components: [{ type: 10, content: rows.join('\n') }] }] : []), ...(dn ? [dn.it] : [])];
  const menus = Array.from({ length: Math.ceil(n / MAXP) }, (_, k) => open.slice(k * MAXP, (k + 1) * MAXP));
  const menu = (l, k) => ({ type: 1, components: [{ type: 3, custom_id: `skm:td:s:${x.id}:${k}:${x.ver}`, min_values: 0, max_values: 1,
    placeholder: cut('Noter un objet déplacé…' + (menus.length > 1 ? ` (de « ${cut(nameOf(l[0].l.key), 40)} » à « ${cut(nameOf(l[l.length - 1].l.key), 40)} »)` : ''), 150),
    options: l.map(r => ({ label: cut(nameOf(r.l.key)), value: String(r.li), description: 'Reste ' + (r.o.crate ? caisses(r.rest) : nf(r.rest)) })) }] });
  return { k: `${x.id}:0/1`, body: box([{ type: 10, content: h }, sep,
    ...(!items.length ? [] : legacy ? items.map(it => ({ type: 10, content: `**${md(it.label)}**\n-# ${md(it.description)}\n${it.components[0].content}` })) : [{ type: 24, items }]),
    sep, ...menus.map(menu), foot(x)]) };
}

// messages d'une todolist, de haut en bas : volets répartis par 8 au plus (composants, caractères, 10 volets), « Terminé » à la fin ;
// déplacement : un seul message
export function listMsgs(x, vals, who, K, legacy = false) {
  // déplacement : noms sans symbole de grade ni décorations, plusieurs tiennent sur une ligne
  if (x.type === 'move') vals = vals.map(v => ({ ...v, pseudo: clean(v.pseudo || who(v.email)), avec: v.avec.map(a => [a[0], clean(a[1])]) }));
  const done = todoDone(x, vals), rs = x.lines.map((l, li) => ({ ...lineOf(x, l, done), li }));
  if (x.state === 'done') return [{ k: `${x.id}:fin`, body: doneMsg(x, rs, vals, who, K) }];
  if (x.type === 'move') return [moveMsg(x, rs, vals, who, K, legacy)];
  const open = rs.filter(r => r.rest > 0), fin = rs.filter(r => r.rest <= 0);
  const items = open.map(r => itemOf(x, r, r.li, vals.filter(v => v.line === r.l.key), who, K, open.length === 1));
  const h1 = head(x, rs, who, K, 99).length + 2, pages = [];
  let cur = [], comp = 0, size = 0;
  const fits = (it, first) => cur.length + 1 <= VOLETS && BASE + comp + it.n <= MAXC && (first ? h1 : 160) + size + it.c <= BUDGET;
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
const FORME = 3;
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
    allQ: 'Valider tout le déplacement ?', allT: q => `Reste **${q}** à déplacer.`, allHint: 'Seulement quand tout est déposé à l’arrivée.', all: n => `Tout est validé · ${n}`,
    help: 'Qui a aidé ?', helpD: n => `Facultatif, ${n} personnes au plus. Ton nom y est déjà.`, helpP: 'Choisis ceux qui ont aidé…',
    voice: 'Ajouter tout mon salon vocal', voiceD: 'Tous ceux qui sont en vocal avec toi, en plus des noms choisis.', avec: n => `, avec ${n}`, sep: ', ',
    noVoice: 'Tu n’es dans aucun salon vocal : personne n’a été ajouté.', alone: 'Il n’y a que toi dans ton salon vocal : personne n’a été ajouté.',
    noGate: 'Discord ne donne pas ton salon vocal pour le moment : personne n’a été ajouté.', redo: 'Erreur ou nom à changer ? Annuler possible pendant 10 min, les noms choisis sont gardés.',
    none: 'Rien de choisi : ouvre le menu et prends l’objet déplacé.', units: n => `${nf(n)} véhicule${n >= 2 ? 's' : ''} ou structure${n >= 2 ? 's' : ''}`, crates: caisses, and: ' et '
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
    allQ: 'Validate the whole move?', allT: q => `**${q}** left to move.`, allHint: 'Only once everything is dropped off at the destination.', all: n => `All validated · ${n}`,
    help: 'Who helped?', helpD: n => `Optional, ${n} people at most. Your name is already in.`, helpP: 'Pick the people who helped…',
    voice: 'Add everyone in my voice channel', voiceD: 'Everyone in voice with you, on top of the names you picked.', avec: n => `, with ${n}`, sep: ', ',
    noVoice: 'You are not in a voice channel: nobody was added.', alone: 'You are alone in your voice channel: nobody was added.',
    noGate: 'Discord cannot give your voice channel right now: nobody was added.', redo: 'Mistake or a name to change? You can undo for 10 min, the names you picked are kept.',
    none: 'Nothing picked: open the menu and pick the item you moved.', units: n => `${n} vehicle${n >= 2 ? 's' : ''} or structure${n >= 2 ? 's' : ''}`, crates: n => `${n} crate${n >= 2 ? 's' : ''}`, and: ' and '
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
    allQ: '确认整个调运？', allT: q => `还有 **${q}** 需要运送。`, allHint: '请在全部物资都存放到目的地之后再确认。', all: n => `已全部确认 · ${n}`,
    help: '谁帮了忙？', helpD: n => `选填，最多 ${n} 人。你的名字已包含在内。`, helpP: '选择帮忙的人…',
    voice: '添加我语音频道里的所有人', voiceD: '除所选名字外，再加上与你同在语音频道的所有人。', avec: n => `，帮忙的人：${n}`, sep: '、',
    noVoice: '你不在任何语音频道：未添加任何人。', alone: '语音频道里只有你一个人：未添加任何人。',
    noGate: '暂时无法从 Discord 获取你的语音频道：未添加任何人。', redo: '填错了或要改名字？10 分钟内可以撤销，已选的名字会保留。',
    none: '未选择任何内容：请打开菜单并选择已运送的物品。', units: n => `${n} 辆载具或结构`, crates: n => `${n} 箱`, and: '和 '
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
// « Tout valider » d'un déplacement : fenêtre (ce qui reste, qui a aidé, case « tout mon salon vocal »), puis tout ce qui reste est noté d'un coup.
// Choix gardé 30 min : après Annuler, la fenêtre reprend les mêmes noms
const avecK = (id, u) => `${PRE}:avec:${id}:${u.email}`;
const allErr = (t, got, parts) => !got || got.x.state === 'draft' || got.x.type !== 'move' ? t.gone : got.x.state === 'done' ? t.closed : Number(parts[4]) !== got.x.ver ? t.changed : '';
const prive = s => ({ type: 4, data: { flags: EPH, content: s, allowed_mentions: { parse: [] } } });
async function allModal(env, i, now, t, parts) {
  const { u } = await whoClick(env, i), k = avecK(parts[3], u), [got, m] = await Promise.all([load(env, parts[3]), metaGet(env, [k])]), err = u.email ? allErr(t, got, parts) : t.err;
  if (err) return prive(err);
  const x = got.x, d = todoDone(x, got.vals), old = m[k] && now - m[k].at < AVEC_MS ? arr(m[k].v) : [];
  return { type: 9, data: { custom_id: `skm:td:a:${x.id}:${x.ver}`, title: cut(t.allQ, 45), components: [
    { type: 10, content: `**${titleOf(x)}**\n${t.allT(amount(t, x.lines.map(l => [l.key, lineOf(x, l, d).rest])))}\n-# ${t.allHint}` },
    { type: 18, label: cut(t.help, 45), description: cut(t.helpD(MAX_AVEC), 100), component: { type: 5, custom_id: 'p', placeholder: cut(t.helpP, 150), required: false, min_values: 0, max_values: MAX_AVEC,
      ...(old.length ? { default_values: old.map(id => ({ id: String(id), type: 'user' })) } : {}) } },
    { type: 18, label: cut(t.voice, 45), description: cut(t.voiceD, 100), component: { type: 23, custom_id: 'o' } }
  ] } };
}
async function allClick(env, run, i, now, c, t, K, parts) {
  const D = i.data || {}, R = D.resolved || {}, U = R.users || {}, err = allErr(t, await load(env, parts[3]), parts), moi = didOf(c.u.email);
  // personnes choisies dans la fenêtre, puis celles du salon vocal si la case est cochée ; jamais un robot, ni la personne elle-même (aides)
  const choix = (champ(D.components, 'p') || {}).values, L = (Array.isArray(choix) ? choix : []).map(String).filter(id => /^\d{1,25}$/.test(id) && !(U[id] || {}).bot)
    .map(id => [id, depuis((R.members || {})[id] || {}, U[id] || { id }).name]);
  let mot = '';
  if (!err && (champ(D.components, 'o') || {}).value === true) {
    try { const v = await vocal(env, run, moi, now); if (v) L.push(...v.map(p => [p.did, p.name])); mot = !v ? t.noVoice : v.length ? '' : t.alone; }
    catch (e) { console.error('salon vocal : ' + e); mot = t.noGate; }
  }
  const avec = aides(c.names, c.u, L), k = avecK(parts[3], c.u);
  await db(env).batch([metaPut(env, k, JSON.stringify(avec.map(a => didOf(a[0]))), now), db(env).prepare('DELETE FROM meta WHERE k LIKE ? AND at < ?').bind(PRE + ':avec:%', now - AVEC_MS)]);
  if (err) { await answer(env, run, i, note(err)); return false; }
  const s = await addRest(env, c.u, parts[3], now, avec);
  if (!s.l.length) { await answer(env, run, i, note(t.closed)); return true; }   // finie par quelqu'un d'autre juste avant
  const noms = avec.map(a => `**${md(cut(clean(a[1]), 24))}**`), qui = noms.length > 1 ? noms.slice(0, -1).join(t.sep) + t.and + noms[noms.length - 1] : noms[0];
  await answer(env, run, i, [
    { type: 10, content: `### ${K.e('k_point_bleu')}${t.all(titleOf(s.x))}\n+${amount(t, s.l.map(v => [v.line, v.q]))}${qui ? t.avec(qui) : ''}${s.x.state === 'done' ? '\n' + t.finished : ''}${mot ? '\n' + mot : ''}\n-# ${qui ? t.redo : t.undoHint}` },
    { type: 1, components: [btn(t.undo, 'sku:td:' + s.lot, 2)] }
  ]);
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
// champ d'une fenêtre envoyée (composant Label, ou ancienne rangée), par son numéro
function champ(list, id) {
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c !== 'object') continue;
    const x = c.custom_id === id ? c : champ(c.component ? [c.component] : c.components, id);
    if (x) return x;
  }
  return null;
}

// fenêtre (boutons skm:td:n:… et skm:td:a:…, menu d'un déplacement skm:td:s:<id>:<n° du menu>:<ver>, valeur : la ligne) : réponse directe,
// renvoyée à Discord par le relais
export async function tdModal(env, i, now) {
  const L = langFor(i), t = T[L], parts = String(i.data.custom_id).split(':');
  if (parts[2] === 'a') return allModal(env, i, now, t, parts);
  if (parts[2] === 's') {                                  // menu : objet choisi, ou retiré
    const v = Array.isArray(i.data.values) ? i.data.values : [];
    if (!v.length) return prive(t.none);
    parts[4] = String(v[0]);
  }
  const p = pick(t, L, await load(env, parts[3]), parts);
  if (p.err) return prive(p.err);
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
  if (parts[2] === 'a') {
    if (i.type === 5) return allClick(env, run, i, now, c, t, K, parts);
    await answer(env, run, i, note(t.changed)); return true;   // ancien bouton, avant la fenêtre : message du salon refait
  }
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
    const max = maxOf(x, r), v = String((champ((i.data || {}).components, 'n') || {}).value ?? '').trim();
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
