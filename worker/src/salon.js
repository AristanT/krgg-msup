// KRGG HOME - salon Discord des stockpiles réservés (Worker « krgg-api »). Choix d'Ari sur maquettes (18 décembre 2026) :
// un message par hexagone (A2), menu « Noter un refresh » à choix multiple en bas (R3), réponse privée avec Annuler (S1).
//
// Messages envoyés par le bot KRGG HOME lui-même (secret DISCORD_BOT_TOKEN) : un webhook de salon ne peut pas porter de menu.
// Mis à jour par le Cron du Worker (toutes les 5 min, wrangler.jsonc) et tout de suite après un refresh noté sur Discord.
// Les messages du salon sont une liste de haut en bas : le n-ième message reçoit le n-ième contenu, modifié seulement s'il
// change (empreinte). Hexagone ajouté ou retiré : les messages suivants sont modifiés sur place, un message est ajouté en bas
// ou le dernier supprimé ; rien n'est jamais supprimé puis renvoyé en entier.
// Offre gratuite de Cloudflare (50 appels réseau et 50 requêtes D1 par appel du Worker, 10 ms de calcul) : au plus CALLS appels
// à Discord par passage, la suite au passage suivant ; un refresh choisi dans le menu (jusqu'à 25) tient en une requête.
// Ordre du salon : celui du site (Front > Midline > Backline > Zone de farm > aucun type, puis par nom) lu du bas vers le haut :
// le Front tout en bas (derniers messages). Un hexagone trop long pour un message (4 000 caractères de texte, 25 choix de menu)
// continue dans un message « (suite) » ; une ville n'est coupée que si elle ne tient pas seule dans un message.
// Clics : Discord les envoie au relais krgg-relais (/interactions), qui répond tout de suite et les transmet ici (POST /discord)
// avec leur signature, vérifiée avec DISCORD_PUBLIC_KEY. Refresh : membres validés du site (comme la page Liste), noté à leur nom
// (clé d:<id Discord>), Annuler pendant 10 min (comme stockRefresh).
// Réglages du Worker (Paramètres > Variables et secrets, type Secret) : DISCORD_BOT_TOKEN, DISCORD_PUBLIC_KEY, STOCK_CHANNEL.
// Sans eux, rien n'est envoyé. Table meta : dcs:msgs (messages du salon), dcs:last (dernier passage, visible dans /ping),
// dcs:emo (emojis du bot), dcs:lock (un passage à la fois), dcs:want (clic arrivé pendant un passage), dcu:<jeton> (à annuler).
// Le salon des Engine Rooms (salon-er.js) passe par les mêmes fonctions (syncSalon, discordRoute) avec ses propres réglages, comme
// celui des todolists (salon-todo.js), qui a aussi des fenêtres de saisie (custom_id skm:…, voir discordRoute).
// Volets (demande d'Ari du 19 décembre 2026, composant Collapsible de Discord du 17 décembre 2026) : une ville = un volet, titre
// en texte brut (Discord n'y accepte pas les emojis du bot) avec un rond de couleur Unicode par stockpile, ouvert d'office si un
// stockpile est rouge, orange ou jamais rafraîchi. Discord refuse un message avec volets (erreur 400) : ancienne mise en page
// (une zone de texte par ville) pendant 24 h, puis nouvel essai (meta <pre>:nocol, « legacy » dans /ping).
// Saisie sur le site (stockpile ou Engine Room) : le site demande aussitôt la mise à jour du salon (actions stockSalon et erSalon
// de index.js, appel à part pour garder les 10 ms de calcul de chaque appel).

import MAP from '../../data/map.json' with { type: 'json' };
import { E, norm, obj, newId, sha256 } from './util.js';
import { db, metaGet, metaPut } from './db.js';
import { STOCK_ROLE, STOCK_EXPIRE_H, pileOf } from './stock.js';

export const DISCORD_API = 'https://discord.com/api/v10'; // variable DISCORD_API du Worker : autre adresse (banc de test)
export const GUILD = '815567975603109909';                         // serveur Discord KRGG
export const APP = '1580670637133795526';                          // application Discord « KRGG HOME »
export const SITE = 'https://aristant.github.io/krgg-msup/';
const UA = 'DiscordBot (https://aristant.github.io/krgg-msup, 1.2)';
export const V2 = 1 << 15, EPH = 1 << 6;                     // message en composants (Components V2), message éphémère
const EXP = STOCK_EXPIRE_H * 36e5;
const RF_SOON = 24, RF_URG = 6;                              // reset : orange sous 24 h, rouge sous 6 h (page Liste)
const FR_STALE = 12, FR_OLD = 24;                            // contenu : orange après 12 h, rouge après 24 h (page Liste)
const RANK = { front: 0, mid: 1, back: 2, farm: 3 };         // ordre du site (ROLE_RANK de js/app.js), aucun type : 4
export const BUDGET = 3500;                                  // texte d'un message (Discord : 4 000 caractères), marge comprise
export const MAXP = 25;                                      // choix d'un menu (Discord : 25)
export const UNDO_MS = 10 * 6e4;                             // Annuler : 10 min, comme stockRefresh
const LOCK_MS = 120e3;                                       // verrou d'un passage (cron ou clic), libéré à la fin
const EMO_MS = 6 * 36e5;                                     // liste des emojis du bot relue toutes les 6 h
export const CALLS = 40;                                     // appels réseau par appel du Worker (offre gratuite : 50), Cron : partagés entre les salons
const CLEAN_MS = 6 * 36e5;                                   // messages du bot oubliés (passage coupé) cherchés au moins toutes les 6 h
export const NOCOL_MS = 24 * 36e5;                           // volets refusés par Discord : ancienne mise en page pendant 24 h
export const VOLETS = 10;                                    // volets d'un composant Collapsible (Discord : 1 à 10)
const DCU = 'dcu:';
const ROLE_FR = ['956853549038444594', '956854351467524096', '884815982663704696'];                          // rôles FR (comme le relais)
const ROLE_EN = ['884815999273164840', '884984044520112169', '956854355926081546', '956853752109891675'];   // rôles EN

// emojis du bot (propres à l'application, rien à ajouter sur le serveur) : créés au premier besoin depuis les images du site ;
// les pastilles et les icônes de type existent déjà (créées par le relais pour /stock). Sans eux : emoji Unicode ou rien.
export const EMO = {
  k_pulse_violet: ['img/bot/pulse-violet.gif', '🟣'], k_pulse_orange: ['img/bot/pulse-orange.gif', '🟠'], k_pulse_rouge: ['img/bot/pulse-rouge.gif', '🔴'],
  k_point_gris: ['img/bot/point-gris.png', '⚫'], k_point_bleu: ['img/bot/point-bleu.png', '🔵'],
  k_role_front: ['img/bot/role-front.png', ''], k_role_mid: ['img/bot/role-mid.png', ''], k_role_back: ['img/bot/role-back.png', ''], k_role_farm: ['img/bot/role-farm.png', ''],
  k_bat_depot: ['img/bot/bat-depot.png', ''], k_bat_port: ['img/bot/bat-port.png', ''], k_bat_avion: ['img/bot/bat-avion.png', ''],
  k_ville: ['img/bot/ville.png', '📍'], k_sablier: ['img/bot/sablier.png', '⏳'], k_caisse: ['img/bot/caisse.png', '📦']
};
const RF_DOT = { ok: 'k_pulse_violet', soon: 'k_pulse_orange', urg: 'k_pulse_rouge', over: 'k_pulse_rouge', none: 'k_point_gris' };
const RF_UNI = { ok: '🟣', soon: '🟠', urg: '🔴', over: '🔴', none: '⚪' };   // titre d'un volet (texte brut) : mêmes couleurs que les pastilles
const FR_DOT = { ok: 'k_pulse_violet', stale: 'k_pulse_orange', old: 'k_pulse_rouge' };
const BAT = { StorageFacility: ['Dépôt', 'k_bat_depot'], Seaport: ['Port', 'k_bat_port'], AircraftDepot: ['Entrepôt à avions', 'k_bat_avion'] };
const TYPE = { front: 'Front', mid: 'Midline', back: 'Backline', farm: 'Zone de farm', '': 'Aucun type' };
const STATE = { ok: 'plus de 24 h', soon: 'moins de 24 h', urg: 'moins de 6 h', over: 'expiré', none: 'jamais rafraîchi' };

/* ---------- réponses privées (langue de la personne, comme le relais) ---------- */
const T = {
  fr: {
    done: n => `Refresh noté · ${n}`, reset: (r, f) => `Le minuteur repart à 50 h : expire ${r}, le ${f}.`,
    hint: 'À faire seulement après le refresh en jeu (bouton Refresh du dépôt ou du port, ou une caisse déposée).', undo: 'Annuler',
    undone: n => `Refresh annulé · ${n}`, undoneT: 'Les minuteurs reprennent où ils en étaient.', late: 'Trop tard pour annuler (10 min) : note un nouveau refresh si besoin.',
    other: 'Seule la personne qui a noté ce refresh peut l’annuler.', none: 'Rien n’a été noté : ces stockpiles ont été supprimés ou ne sont plus réservés.',
    denied: 'Noter un refresh est réservé aux membres validés de KRGG HOME : connecte-toi une fois au site avec Discord, puis attends la validation d’un admin.',
    err: 'Erreur inattendue, réessaie dans un moment.', more: k => ` et ${k} autre${k > 1 ? 's' : ''}`
  },
  en: {
    done: n => `Refresh saved · ${n}`, reset: (r, f) => `The timer restarts at 50 h: expires ${r}, on ${f}.`,
    hint: 'Only after refreshing it in game (Refresh button at the depot or seaport, or by submitting a crate).', undo: 'Undo',
    undone: n => `Refresh undone · ${n}`, undoneT: 'The timers are back where they were.', late: 'Too late to undo (10 min): log a new refresh if needed.',
    other: 'Only the person who logged this refresh can undo it.', none: 'Nothing was saved: these stockpiles were deleted or are no longer reserved.',
    denied: 'Logging a refresh is for approved KRGG HOME members: log in once on the site with Discord, then wait for an admin to approve you.',
    err: 'Unexpected error, try again in a moment.', more: k => ` and ${k} more`
  },
  zh: {
    done: n => `已记录刷新 · ${n}`, reset: (r, f) => `倒计时重新从 50 小时开始：${r}过期（${f}）。`,
    hint: '请先在游戏中刷新（仓库或港口的刷新按钮，或存入一箱物资）。', undo: '撤销',
    undone: n => `已撤销刷新 · ${n}`, undoneT: '倒计时已恢复到之前的状态。', late: '已超过 10 分钟，无法撤销：如有需要请重新记录刷新。',
    other: '只有记录此刷新的人才能撤销。', none: '没有记录任何内容：这些仓库已被删除或不再是预留仓库。',
    denied: '只有 KRGG HOME 已审核的成员才能记录刷新：请先用 Discord 登录网站一次，并等待管理员审核。',
    err: '意外错误，请稍后再试。', more: k => ` 等另外 ${k} 个`
  }
};
const langOf = l => String(l || '').startsWith('fr') ? 'fr' : String(l || '').startsWith('zh') ? 'zh' : 'en';
export function langFor(i) {
  const r = (i.member && i.member.roles) || [], fr = r.some(x => ROLE_FR.includes(x)), en = r.some(x => ROLE_EN.includes(x));
  return fr !== en ? (fr ? 'fr' : 'en') : langOf(i.locale);
}

/* ---------- outils ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const md = s => String(s ?? '').replace(/([\\*_~`|>#\[\]()<@])/g, '\\$1');   // texte de la base affiché tel quel dans Discord
export const cut = (s, n = 100) => s.length > n ? s.slice(0, n - 1) + '…' : s;
export const ts = (ms, f = 'R') => `<t:${Math.floor(ms / 1000)}:${f}>`;              // horodatage Discord : heure et langue de chacun
export const byName = (a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' });   // 01, 02… 10 dans l'ordre
const reserved = p => norm(p.name) !== 'public';
const hex2u8 = h => new Uint8Array((String(h).match(/[0-9a-f]{2}/gi) || []).map(b => parseInt(b, 16)));
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
export const REG = new Map(MAP.regions.map(r => [norm(r.name), r]));

export function ready(env) {
  return !!(String(env.DISCORD_BOT_TOKEN || '').trim() && /^\d{5,25}$/.test(String(env.STOCK_CHANNEL || '').trim()));
}
function api(env) { return String(env.DISCORD_API || DISCORD_API).replace(/\/+$/, ''); }

// appels réseau d'un appel du Worker : run = { n, max, wait } ; au-delà de max, erreur « budget » (la suite au passage suivant)
export const runOf = (max = CALLS) => ({ n: 0, max, wait: {} });
function spend(run) {
  if (run.n >= run.max) throw E('budget');
  run.n++;
}
// appel de l'API Discord avec le jeton du bot ; limite de débit suivie (en-têtes X-RateLimit) pour éviter les 429 ; 429 : attente,
// nouvel essai ; attente de plus de 10 s : erreur « busy » (la suite au passage suivant)
const route = (method, path) => method + ' ' + path.replace(/\/(messages|emojis|members)\/\d+/, '/$1/:id').replace(/\?.*$/, '');
export async function dc(env, run, method, path, body, head) {   // head : en-têtes en plus
  const k = route(method, path);
  let r;
  for (let n = 0; n < 3; n++) {
    const wait = (run.wait[k] || 0) - Date.now();
    if (wait > 10e3) throw E('busy');
    if (wait > 0) await sleep(wait);
    spend(run);
    r = await fetch(api(env) + path, { method, headers: { Authorization: 'Bot ' + String(env.DISCORD_BOT_TOKEN).trim(), 'User-Agent': UA, ...(body ? { 'Content-Type': 'application/json' } : {}), ...head },
      body: body ? JSON.stringify(body) : undefined });
    const left = r.headers.get('X-RateLimit-Remaining'), after = Number(r.headers.get('X-RateLimit-Reset-After')) || 0;
    run.wait[k] = left === '0' ? Date.now() + after * 1000 + 100 : 0;
    if (r.status !== 429) return r;
    let s = 1;
    try { s = Number((await r.json()).retry_after) || 1; } catch (e) { s = 1; }
    run.wait[k] = Date.now() + s * 1000 + 150;
  }
  return r;
}

/* ---------- état des stockpiles ---------- */
export function rfState(p, now) {
  if (!p.refreshAt) return 'none';
  const h = (p.refreshAt + EXP - now) / 36e5;
  return h <= 0 ? 'over' : h < RF_URG ? 'urg' : h < RF_SOON ? 'soon' : 'ok';
}
function frState(p, now) {
  const h = (now - p.at) / 36e5;
  return h >= FR_OLD ? 'old' : h >= FR_STALE ? 'stale' : 'ok';
}

// stockpiles réservés, rangés hexagone > ville > stockpile ; type de chaque hexagone comme le site (page Liste, sinon ancien type
// le plus fréquent de ses stockpiles) ; ordre des hexagones : celui du site, retourné pour le salon (le Front en bas)
export function arrange(rows, hexRows) {
  const set = new Map(), old = new Map();
  hexRows.forEach(x => { if (x.hex) set.set(norm(x.hex), STOCK_ROLE.indexOf(String(x.role || '')) > 0 ? String(x.role) : ''); });
  const piles = rows.map(pileOf);
  piles.forEach(p => {
    if (STOCK_ROLE.indexOf(p.role) <= 0) return;
    const k = norm(p.hex), m = old.get(k) || {};
    m[p.role] = (m[p.role] || 0) + 1;
    old.set(k, m);
  });
  const roleOf = hex => {
    const k = norm(hex);
    if (set.has(k)) return set.get(k);
    const m = old.get(k);
    return m ? Object.keys(RANK).filter(r => m[r]).sort((a, b) => m[b] - m[a])[0] : '';
  };
  const hx = new Map();
  piles.filter(reserved).forEach(p => {
    const k = norm(p.hex) || 'x', r = REG.get(k);
    const h = hx.get(k) || { name: r ? r.name : p.hex, slug: r ? r.id.replace(/Hex$/, '').toLowerCase() : k, role: roleOf(p.hex), towns: new Map(), n: 0 };
    const tk = norm(p.town) || k, t = h.towns.get(tk) || { name: p.town || p.hex, piles: [] };
    t.piles.push(p); h.n++;
    h.towns.set(tk, t); hx.set(k, h);
  });
  const rank = r => RANK[r] ?? 4;
  return [...hx.values()].map(h => ({ ...h, towns: [...h.towns.values()].sort((a, b) => byName(a.name, b.name))
    .map(t => ({ ...t, piles: t.piles.sort((a, b) => byName(a.name, b.name) || byName(a.type, b.type)) })) }))
    .sort((a, b) => rank(a.role) - rank(b.role) || byName(a.name, b.name)).reverse();
}

/* ---------- messages ---------- */
// emojis : { nom: '<:nom:id>' } -> e(nom) donne l'emoji suivi d'une espace, ou le repli Unicode, ou rien
// defs : emojis du salon (EMO ici, les siens pour le salon des Engine Rooms) et leur repli Unicode
export function emoKit(map, defs = EMO) {
  const e = k => map[k] ? map[k] + ' ' : defs[k] && defs[k][1] ? defs[k][1] + ' ' : '';
  const obj = k => { const m = /^<(a?):(\w+):(\d+)>$/.exec(map[k] || ''); return m ? { name: m[2], id: m[3], animated: !!m[1] } : defs[k] && defs[k][1] ? { name: defs[k][1] } : null; };
  return { e, obj };
}

// deux lignes par stockpile (A2) : qui et quel code, puis les deux minuteurs
function pileText(p, now, K) {
  const s = rfState(p, now), until = p.refreshAt + EXP, b = BAT[p.type] || [md(p.type || '?'), ''];
  const code = p.code ? '`' + String(p.code).replace(/`/g, '') + '`' : 'code non renseigné';
  const who = p.creator ? 'créé par ' + md(p.creator) : 'créateur inconnu';
  const reset = s === 'none' ? 'jamais rafraîchi' : s === 'over' ? 'expiré ' + ts(until) : ts(until);
  const cont = p.at ? K.e(FR_DOT[frState(p, now)]) + ts(p.at) : 'pas encore d’export';
  return `${K.e(RF_DOT[s])}**${md(p.name)}** · ${b[1] ? K.e(b[1]) : ''}${b[0]} · ${code} · ${who}\n-# ${K.e('k_sablier')}Reset ${reset} · ${K.e('k_caisse')}Contenu ${cont}`;
}
// longueur la plus grande possible (expiré, contenu ancien) : le découpage ne bouge pas quand les minuteurs avancent
const pileMax = (p, K) => pileText({ ...p, refreshAt: 1e12, at: 1e12 }, 9e12, K).length + 1;
const townHead = (t, cont, K) => `**${K.e('k_ville')}${md(t.name)}${cont ? ' (suite)' : ''}**`;

// découpage d'un hexagone en messages : villes entières tant que possible, au plus BUDGET caractères et MAXP stockpiles par message
export function split(h, K) {
  const out = [];
  let cur = [], size = 0, count = 0;
  const flush = () => { if (cur.length) { out.push(cur); cur = []; size = 0; count = 0; } };
  for (const t of h.towns) {
    // en-tête d'une ville : le plus long de l'ancien titre et du volet (titre avec ses ronds, résumé de 100 caractères au plus)
    const vol = t.name.length + 9 + 2 * Math.min(t.piles.length, MAXP) + 100;
    const head = Math.max(townHead(t, true, K).length, vol) + 1, max = t.piles.map(p => pileMax(p, K));
    const whole = head + max.reduce((n, v) => n + v, 0);
    if (cur.length && (size + whole > BUDGET || count + t.piles.length > MAXP)) flush();   // la ville entière passe au message suivant
    let seg = null;
    t.piles.forEach((p, j) => {
      const add = (seg ? 0 : head) + max[j];
      if (count && (size + add > BUDGET || count + 1 > MAXP)) { flush(); seg = null; }   // ville trop longue pour un message : coupée
      if (!seg) { seg = { t, piles: [], cont: j > 0 }; cur.push(seg); size += head; }
      seg.piles.push(p); size += max[j]; count++;
    });
  }
  flush();
  return out;
}

// volet d'une ville : titre (texte brut) avec un rond de couleur par stockpile, résumé, ouvert d'office s'il y a quelque chose à faire
export function townItem(s, now, K) {
  const st = s.piles.map(p => rfState(p, now)), n = st.length, nb = l => st.filter(x => l.includes(x)).length;
  const urg = nb(['urg', 'over']), soon = nb(['soon']), none = nb(['none']);
  const desc = [`${n} stockpile${n > 1 ? 's' : ''}`];
  if (urg) desc.push(`${urg} urgent${urg > 1 ? 's' : ''}`);
  if (soon) desc.push(`${soon} sous ${RF_SOON} h`);
  if (none) desc.push(`${none} jamais rafraîchi${none > 1 ? 's' : ''}`);
  if (desc.length === 1) desc.push('rien à faire');
  const dots = st.map(x => RF_UNI[x]).join(''), name = s.t.name + (s.cont ? ' (suite)' : '');
  return { label: cut(name, 99 - dots.length) + ' ' + dots, description: cut(desc.join(' · ')), expanded: urg + soon + none > 0,
    components: [{ type: 10, content: s.piles.map(p => pileText(p, now, K)).join('\n') }] };
}

// messages du salon, du haut vers le bas : [{ k, body }] ; legacy : sans volets (une zone de texte par ville, comme avant)
export function build(hexes, now, emoMap, legacy = false) {
  const K = emoKit(emoMap), out = [];
  if (!hexes.length) out.push({ k: 'vide', body: { flags: V2, components: [{ type: 17, components: [
    { type: 10, content: '## Stockpiles réservés\n-# Aucun stockpile réservé pour l’instant : ils apparaissent ici dès qu’ils sont ajoutés sur le site.' },
    { type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir les stockpiles sur le site', url: SITE + '#/stock/liste' }] }] }], allowed_mentions: { parse: [] } } });
  for (const h of hexes) {
    const all = h.towns.flatMap(t => t.piles), urgent = all.filter(p => ['urg', 'over'].includes(rfState(p, now))).length;
    const parts = split(h, K);
    parts.forEach((part, k) => {
      const piles = part.flatMap(s => s.piles);
      const sub = [TYPE[h.role] || TYPE[''], `${h.n} réservé${h.n > 1 ? 's' : ''}`];
      if (urgent) sub.push(`${K.e('k_pulse_rouge')}${urgent} urgent${urgent > 1 ? 's' : ''}`);
      if (parts.length > 1) sub.push(`message ${k + 1}/${parts.length}`);
      const role = h.role ? K.e('k_role_' + h.role) : '';
      const kids = [{ type: 10, content: `## ${role}${md(h.name)}${k ? ' (suite)' : ''}\n-# ${sub.join(' · ')}` }, { type: 14, divider: true, spacing: 1 }];
      if (legacy) part.forEach(s => kids.push({ type: 10, content: [townHead(s.t, s.cont, K), ...s.piles.map(p => pileText(p, now, K))].join('\n') }));
      else for (let j = 0; j < part.length; j += VOLETS) kids.push({ type: 24, items: part.slice(j, j + VOLETS).map(s => townItem(s, now, K)) });
      kids.push({ type: 14, divider: true, spacing: 1 },
        { type: 1, components: [{ type: 3, custom_id: `skr:${h.slug}:${k}`.slice(0, 100), placeholder: 'Noter un refresh…', min_values: 1, max_values: piles.length,
          options: piles.map(p => {
            const em = K.obj(RF_DOT[rfState(p, now)]);
            return { label: cut(`${p.town || p.hex} ${p.name}`), value: p.id, description: cut(`${STATE[rfState(p, now)]} · code ${p.code || '—'}`), ...(em ? { emoji: em } : {}) };
          }) }] },
        { type: 1, components: [{ type: 2, style: 5, label: cut(`Voir ${h.name} sur le site`, 80), url: SITE + '#/stock/' + encodeURIComponent(h.slug) }] });
      out.push({ k: `${h.slug}:${k}/${parts.length}`, body: { flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } } });
    });
  }
  return out;
}

/* ---------- emojis du bot ---------- */
// liste gardée dans meta (dcs:emo, commune aux salons) ; peek : liste gardée seulement (clic : mêmes messages que le dernier passage
// du Cron) ; defs : emojis à créer s'ils manquent (ceux du salon)
export async function emojis(env, run, now, peek, defs = EMO) {
  const k = 'dcs:emo', c = (await metaGet(env, [k]))[k], st = c ? obj(c.v) : {};
  const map0 = st.map || {}, miss0 = st.miss || {};
  if (peek || (c && now - c.at <= EMO_MS && Object.keys(defs).every(n => map0[n] || miss0[n] > now))) return map0;
  const r = await dc(env, run, 'GET', `/applications/${APP}/emojis`);
  if (!r.ok) { console.warn('emojis du bot : ' + r.status); return map0; }
  const map = {}, miss = Object.fromEntries(Object.entries(miss0).filter(([n, t]) => !defs[n] && t > now));   // essais de l'autre salon gardés
  ((await r.json()).items || []).forEach(e => { map[e.name] = `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`; });
  for (const [name, [file]] of Object.entries(defs)) {
    if (map[name]) continue;
    if (miss0[name] > now) { miss[name] = miss0[name]; continue; }
    if (run.max - run.n < 15) continue;                         // appels gardés pour les messages : au passage suivant
    const made = await emoMake(env, run, name, file).catch(e => { if (e.message === 'budget' || e.message === 'busy') throw e; return null; });
    if (made) map[name] = made; else miss[name] = now + 36e5;   // image absente (site pas encore publié) : nouvel essai dans 1 h
  }
  await metaPut(env, k, JSON.stringify({ map, miss }), now).run();
  return map;
}
async function emoMake(env, run, name, file) {
  spend(run);
  const im = await fetch(SITE + file, { headers: { 'User-Agent': UA } });
  if (!im.ok) return null;
  const mime = file.endsWith('.gif') ? 'image/gif' : 'image/png';
  const r = await dc(env, run, 'POST', `/applications/${APP}/emojis`, { name, image: `data:${mime};base64,` + b64(new Uint8Array(await im.arrayBuffer())) });
  if (!r.ok) { console.warn('emoji ' + name + ' : ' + r.status); return null; }
  const e = await r.json();
  return `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
}

/* ---------- passage : messages du salon à jour ---------- */
export async function lock(env, now, key) {
  const tok = newId('L', now);
  const r = await db(env).prepare('INSERT INTO meta (k, v, at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at WHERE meta.at < ?')
    .bind(key, tok, now, now - LOCK_MS).run();
  return r.meta && r.meta.changes ? tok : '';
}
export const unlock = (env, key, tok) => db(env).prepare('DELETE FROM meta WHERE k = ? AND v = ?').bind(key, tok).run();

// contenu voulu du salon, de haut en bas, avec l'empreinte de chaque message ; legacy : sans volets
async function target(env, run, now, peek, legacy) {
  const d = db(env);
  const [pr, hr] = await d.batch([
    d.prepare('SELECT id, hex, town, btype, name, code, at, role, creator, refresh_at, refresh_by FROM piles ORDER BY rowid'),
    d.prepare('SELECT hex, role FROM hexes ORDER BY rowid')
  ]);
  const msgs = build(arrange(pr.results || [], hr.results || []), now, await emojis(env, run, now, peek), legacy);
  for (const m of msgs) m.h = (await sha256(JSON.stringify(m.body))).slice(0, 16);
  return msgs;
}

// st.list : messages du bot dans le salon, de haut en bas ({ id, h }) ; le n-ième prend le n-ième contenu. st.old : messages
// à supprimer (salon changé). st est à jour après chaque appel : un passage coupé reprend où il en était.
async function apply(env, run, st, msgs, rep) {
  while (st.old.length) {
    const x = st.old[st.old.length - 1];
    const r = await dc(env, run, 'DELETE', `/channels/${x.ch}/messages/${x.id}`);
    if (r.ok || r.status === 404) rep.deleted++; else console.warn('ancien message ' + x.id + ' : ' + r.status);
    st.old.pop();
  }
  for (let i = 0; i < msgs.length;) {
    const m = msgs[i], x = st.list[i];
    if (!x) {
      const r = await dc(env, run, 'POST', `/channels/${st.ch}/messages`, m.body);
      if (!r.ok) throw new Error('envoi ' + r.status + ' ' + (await r.text()).slice(0, 200));
      st.list.push({ id: String((await r.json()).id), h: m.h });
      rep.sent++; i++;
      continue;
    }
    if (x.h !== m.h) {
      const r = await dc(env, run, 'PATCH', `/channels/${st.ch}/messages/${x.id}`, m.body);
      if (r.status === 404) { st.list.splice(i, 1); continue; }   // supprimé à la main : le suivant prend sa place
      if (!r.ok) throw new Error('modification ' + r.status + ' ' + (await r.text()).slice(0, 200));
      x.h = m.h;
      rep.edited++;
    }
    i++;
  }
  while (st.list.length > msgs.length) {                          // moins de messages qu'avant : ceux du bas en trop
    const x = st.list[st.list.length - 1];
    const r = await dc(env, run, 'DELETE', `/channels/${st.ch}/messages/${x.id}`);
    if (!r.ok && r.status !== 404) throw new Error('suppression ' + r.status + ' ' + (await r.text()).slice(0, 200));
    st.list.pop();
    rep.deleted++;
  }
}

// messages du bot avec un menu du salon (mark) que la liste ne connaît pas (passage coupé entre l'envoi et l'enregistrement) : supprimés
async function cleanup(env, run, st, rep, now, mark) {
  const r = await dc(env, run, 'GET', `/channels/${st.ch}/messages?limit=100`);
  if (!r.ok) return;
  const known = new Set(st.list.map(x => x.id));
  const lost = ((await r.json()) || []).filter(m => m && m.author && m.author.id === APP && !m.webhook_id && !known.has(String(m.id))
    && JSON.stringify(m.components || []).includes(mark));
  for (const m of lost) {
    const d = await dc(env, run, 'DELETE', `/channels/${st.ch}/messages/${m.id}`);
    if (d.ok || d.status === 404) rep.deleted++;
  }
  st.cl = now;
}

// réglages d'un salon tenu par le bot : pre (clés meta pre:msgs, pre:last, pre:lock, pre:want, pre:nocol), ready(env), ch(env) : salon,
// target(env, run, now, peek, legacy) : messages voulus de haut en bas (legacy : sans volets), mark : menu des messages du bot
// (nettoyage), label : journal
const STOCK = { pre: 'dcs', ready: env => ready(env), ch: env => String(env.STOCK_CHANNEL).trim(), target: (env, run, now, peek, legacy) => target(env, run, now, peek, legacy),
  mark: '"skr:', label: 'salon des stockpiles' };
// message refusé par Discord (400 : formulaire invalide), seule cause prévue : les volets (composant récent) pas acceptés
const refused = err => /^(envoi|modification) 400\b/.test(String((err && err.message) || ''));

// opt.wait : attendre la fin d'un passage en cours (clic) ; opt.peek : emojis gardés seulement (clic) ; opt.run : appels déjà comptés
export async function syncChannel(env, now, opt = {}) { return syncSalon(env, now, opt, STOCK); }
export async function syncSalon(env, now, opt, cfg) {
  if (!cfg.ready(env)) return { skipped: 'config' };
  const run = opt.run || runOf(), n0 = run.n, K = k => cfg.pre + ':' + k;
  let tok = await lock(env, now, K('lock'));
  for (let n = 0; !tok && opt.wait && n < 6; n++) { await sleep(1500); tok = await lock(env, Date.now(), K('lock')); }
  if (!tok) {   // passage en cours (Cron) : il repassera à la fin
    if (opt.wait) await metaPut(env, K('want'), '1', Date.now()).run().catch(() => null);
    return { skipped: 'busy' };
  }
  const ch = cfg.ch(env), rep = { at: now, sent: 0, edited: 0, deleted: 0, msgs: 0, calls: 0, more: false, err: '', legacy: false };
  let st = null;
  try {
    const m0 = await metaGet(env, [K('msgs'), K('nocol')]), s0 = obj((m0[K('msgs')] || {}).v), nc = m0[K('nocol')];
    st = { ch: String(s0.ch || ''), list: Array.isArray(s0.list) ? s0.list.filter(x => x && x.id) : [], old: Array.isArray(s0.old) ? s0.old : [], cl: Number(s0.cl) || 0 };
    if (st.ch && st.ch !== ch) { st.old.push(...st.list.map(x => ({ ch: st.ch, id: x.id }))); st.list = []; }   // salon changé
    st.ch = ch;
    rep.legacy = !!(nc && now - Number(nc.at) < NOCOL_MS);
    for (let pass = 0, t = now; pass < 2; pass++) {
      const sent = rep.sent;
      try { const msgs = await cfg.target(env, run, t, opt.peek, rep.legacy); if (msgs.extra) Object.assign(rep, msgs.extra); await apply(env, run, st, msgs, rep); }
      catch (err) {
        if (rep.legacy || !refused(err)) throw err;
        console.warn(cfg.label + ' : volets refusés par Discord (' + String(err.message).slice(0, 160) + '), ancienne mise en page pendant 24 h');
        rep.legacy = true;
        await metaPut(env, K('nocol'), '1', Date.now()).run().catch(() => null);
        await apply(env, run, st, await cfg.target(env, run, t, opt.peek, true), rep);
      }
      if (rep.sent > sent || now - st.cl > CLEAN_MS) await cleanup(env, run, st, rep, now, cfg.mark);
      const w = (await metaGet(env, [K('want')]))[K('want')];
      if (!w || w.at < t) break;                                    // clic arrivé pendant ce passage : un passage de plus
      t = Date.now();
    }
  } catch (err) {
    if (err.message === 'budget' || err.message === 'busy') rep.more = true;   // la suite au prochain passage
    else { rep.err = String((err && err.message) || err).slice(0, 300); console.error(cfg.label + ' : ' + rep.err); }
  } finally {
    rep.calls = run.n - n0;
    if (st) {
      rep.msgs = st.list.length;
      await metaPut(env, K('msgs'), JSON.stringify(st), now).run().catch(e => console.error(cfg.label + ' : liste non enregistrée ' + e));
    }
    await metaPut(env, K('last'), JSON.stringify(rep), now).run().catch(() => null);
    await unlock(env, K('lock'), tok).catch(() => null);
  }
  return rep;
}

// dernier passage, pour /ping (sans rien de secret)
export async function lastSync(env, pre = 'dcs') {
  try { const r = (await metaGet(env, [pre + ':last']))[pre + ':last']; return r ? obj(r.v) : null; } catch (e) { return null; }
}

/* ---------- clics (transmis par le relais) ---------- */
let PUB = null;
async function verify(env, sig, stamp, body) {
  const hex = String(env.DISCORD_PUBLIC_KEY || '').trim();
  if (!sig || !stamp || !/^[0-9a-f]{64}$/i.test(hex) || !/^[0-9a-f]{128}$/i.test(sig)) return false;
  try {
    if (!PUB || PUB.hex !== hex) {
      let alg = 'Ed25519', key;
      try { key = await crypto.subtle.importKey('raw', hex2u8(hex), { name: 'Ed25519' }, false, ['verify']); }
      catch (e) { alg = 'NODE-ED25519'; key = await crypto.subtle.importKey('raw', hex2u8(hex), { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['verify']); }
      PUB = { hex, alg, key };
    }
    return await crypto.subtle.verify(PUB.alg === 'Ed25519' ? 'Ed25519' : { name: 'NODE-ED25519' }, PUB.key, hex2u8(sig), new TextEncoder().encode(stamp + body));
  } catch (e) { return false; }
}

// réponse privée : remplace « KRGG HOME réfléchit… » (menu) ou la réponse elle-même (Annuler) ; repli : nouveau message privé
export async function answer(env, run, i, kids) {
  const body = { flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } };
  const base = `${api(env)}/webhooks/${i.application_id}/${i.token}`;
  const head = { 'Content-Type': 'application/json', 'User-Agent': UA };
  spend(run);
  let r = await fetch(base + '/messages/@original', { method: 'PATCH', headers: head, body: JSON.stringify(body) });
  if (!r.ok) {
    console.warn('réponse @original ' + r.status);
    spend(run);
    r = await fetch(base, { method: 'POST', headers: head, body: JSON.stringify({ ...body, flags: V2 | EPH }) });
  }
  return r.ok;
}
// message public envoyé à la suite d'un clic sur une réponse privée (« Montrer dans le salon », salon-med.js)
export async function publier(env, run, i, kids) {
  spend(run);
  const r = await fetch(`${api(env)}/webhooks/${i.application_id}/${i.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] } }) });
  if (!r.ok) console.warn('message public ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.ok;
}
export const note = s => [{ type: 10, content: s }];
const names = (ps, t) => ps.slice(0, 3).map(p => md(`${p.town || p.hex} ${p.name}`)).join(', ') + (ps.length > 3 ? t.more(ps.length - 3) : '');
const sortPiles = ps => ps.sort((a, b) => byName(a.town || a.hex, b.town || b.hex) || byName(a.name, b.name));

async function members(env) {
  const r = (await metaGet(env, ['users'])).users;
  let l = [];
  try { l = JSON.parse(r ? r.v : '[]'); } catch (e) { l = []; }
  const out = {};
  (Array.isArray(l) ? l : []).forEach(x => { if (Array.isArray(x) && x[0]) out[String(x[0]).toLowerCase()] = String(x[2] || ''); });
  return out;
}

// refresh des stockpiles choisis (une seule requête, comme le bouton Refresh du site : ancien minuteur gardé pour Annuler) ;
// Annuler : seulement ceux que personne n'a rafraîchis depuis
const REFRESH = q => `UPDATE piles SET refresh_prev = json_object('at', refresh_at, 'by', refresh_by), refresh_at = ?, refresh_by = ?, ver = ver + 1
  WHERE id IN (${q}) AND lower(trim(name)) <> 'public' RETURNING id, hex, town, name`;
const UNDO = q => `UPDATE piles SET refresh_at = COALESCE(json_extract(refresh_prev, '$.at'), 0), refresh_by = COALESCE(json_extract(refresh_prev, '$.by'), ''),
  refresh_prev = '', ver = ver + 1 WHERE id IN (${q}) AND refresh_by = ? AND refresh_at = ? AND json_valid(refresh_prev) RETURNING id, hex, town, name`;

async function handle(env, run, i, now) {
  const t = T[langFor(i)], cid = String((i.data || {}).custom_id || '');
  const uid = String(((i.member || {}).user || {}).id || ''), key = /^\d{1,25}$/.test(uid) ? 'd:' + uid : '';
  const role = key ? (await members(env))[key] : '';
  if (role !== 'member' && role !== 'admin') { await answer(env, run, i, note(t.denied)); return false; }
  const d = db(env);
  if (cid.startsWith('skr:')) {
    const ids = [...new Set((Array.isArray(i.data.values) ? i.data.values : []).map(String))].filter(x => x && x.length <= 64).slice(0, MAXP);
    const done = ids.length ? sortPiles((await d.prepare(REFRESH(ids.map(() => '?').join(', '))).bind(now, key, ...ids).all()).results || []) : [];
    if (!done.length) { await answer(env, run, i, note(t.none)); return false; }
    const tok = newId('u', now), until = now + EXP;
    await d.batch([
      metaPut(env, DCU + tok, JSON.stringify({ by: key, ids: done.map(p => p.id) }), now),
      d.prepare("DELETE FROM meta WHERE k LIKE 'dcu:%' AND at < ?").bind(now - 3 * UNDO_MS)
    ]);
    const K = emoKit(await emojis(env, run, now, true).catch(() => ({})));
    await answer(env, run, i, [
      { type: 10, content: `### ${K.e('k_point_bleu')}${t.done(names(done, t))}\n${t.reset(ts(until), ts(until, 'f'))}\n-# ${t.hint}` },
      { type: 1, components: [{ type: 2, style: 2, label: t.undo, custom_id: 'sku:' + tok }] }
    ]);
    return true;
  }
  if (cid.startsWith('sku:')) {
    const k = DCU + cid.slice(4), row = (await metaGet(env, [k]))[k];
    if (!row || now - row.at > UNDO_MS) { await answer(env, run, i, note(t.late)); return false; }
    const b = obj(row.v);
    if (b.by !== key) { await answer(env, run, i, note(t.other)); return false; }
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).slice(0, MAXP);
    const back = ids.length ? sortPiles((await d.prepare(UNDO(ids.map(() => '?').join(', '))).bind(...ids, key, row.at).all()).results || []) : [];
    await d.prepare('DELETE FROM meta WHERE k = ?').bind(k).run();
    await answer(env, run, i, note(`### ${t.undone(back.length ? names(back, t) : '—')}\n${t.undoneT}`));
    return back.length > 0;
  }
  return false;
}

// POST /discord : clic transmis par le relais, signature de Discord vérifiée ; le salon est mis à jour après la réponse.
// extra : autres salons [{ re, handle(env, run, i, now), sync(env, now, opt), modal? }] (Engine Rooms : custom_id skr:er:… et sku:er:… ;
// todolists : skr:td:…, sku:td:… et skm:td:…). Bouton skm: (type 3) : fenêtre de saisie rendue tout de suite par modal(env, i, now),
// que le relais renvoie telle quelle à Discord (réponse type 9) ; saisie envoyée (type 5, même custom_id) : comme un clic.
// Commandes Discord tenues ici (cmd : /médailles et /setmédailles, salon-med.js) : type 2 comme un clic ; suggestions pendant la frappe
// (type 4) rendues tout de suite par suggest(env, i, now), renvoyées aussi telles quelles par le relais.
export async function discordRoute(env, request, ctx, extra = []) {
  const body = await request.text(), now = Date.now();
  const sig = request.headers.get('X-Signature-Ed25519'), stamp = request.headers.get('X-Signature-Timestamp');
  if (!await verify(env, sig, stamp, body)) return new Response('invalid request signature', { status: 401 });
  if (!(Math.abs(now - Number(stamp) * 1000) < 5 * 6e4)) return new Response('stale', { status: 401 });   // clic rejoué plus tard
  let i;
  try { i = JSON.parse(body); } catch (e) { return new Response('bad request', { status: 400 }); }
  const cmd = i.type === 2 || i.type === 4, nom = String((i.data || {}).name || '');
  const cid = cmd ? '' : String((i.data || {}).custom_id || ''), x = extra.find(h => cmd ? (h.cmd || []).includes(nom) : h.re.test(cid));
  const kind = cmd ? !!x : (i.type === 3 && /^sk[rum]:/.test(cid)) || (i.type === 5 && /^skm:/.test(cid));
  if (!kind || i.guild_id !== GUILD || i.application_id !== APP || (cid.startsWith('skm:') && !(x && x.modal))) return new Response('ignored', { status: 400 });
  if (i.type === 4) {
    let l = [];
    try { l = await x.suggest(env, i, now); } catch (err) { console.error('suggestions : ' + (err && err.stack || err)); }
    return new Response(JSON.stringify({ type: 8, data: { choices: l } }), { headers: { 'Content-Type': 'application/json' } });
  }
  if (i.type === 3 && cid.startsWith('skm:')) {
    let m;
    try { m = await x.modal(env, i, now); }
    catch (err) { console.error('fenêtre du salon : ' + (err && err.stack || err)); m = { type: 4, data: { flags: EPH, content: T[langFor(i)].err, allowed_mentions: { parse: [] } } }; }
    return new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } });
  }
  const run = runOf();
  let changed = false;
  try { changed = x ? await x.handle(env, run, i, now) : await handle(env, run, i, now); }
  catch (err) {
    console.error('clic du salon : ' + (err && err.stack || err));
    await answer(env, run, i, note(T[langFor(i)].err)).catch(() => null);
  }
  if (changed) {
    const job = (x ? x.sync : syncChannel)(env, Date.now(), { run, wait: true, peek: true }).catch(e => console.error('salon après un clic : ' + e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
  }
  return new Response('ok');
}
