// KRGG HOME - annonce du mot du jour sur Discord (Worker « krgg-api »), demande d'Ari du 22 décembre 2026 : tous les jours à midi,
// heure de Paris, le classement de la veille (mini-jeu de l'accueil, js/mot.js du site) dans deux salons, un en français, un en anglais.
// Un message par jour et par salon, jamais modifié ni supprimé ensuite : pour chaque mode, le mot de la veille en tuiles, puis les
// joueurs par nombre d'essais, dans l'ordre du site ; bouton vers le mot d'aujourd'hui. Aucune mention : personne n'est notifié.
// Classement demandé au script Google (action motVeille de Code.gs, clé LOGI_KEY) : les parties sont dans le Google Sheet.
// Personne n'a joué la veille : pas de message. Google ou Discord ne répond pas, Code.gs pas recollé, bot sans accès au salon : nouvel
// essai à chaque Cron (5 min) jusqu'à 18 h, puis plus rien pour ce jour-là. Salon servi : noté juste après l'envoi, plus jamais servi
// ce jour-là (verrou entre deux passages ; nonce : Discord ne crée pas deux fois le même message à quelques minutes d'intervalle).
// En dehors de midi, le Cron prépare la suite : tuiles créées sur le bot (images du site, une douzaine par passage) et droit d'écrire
// dans les deux salons vérifié une fois, puis toutes les heures tant qu'il manque (visible dans /ping, sans rien envoyer).
// Réglages : MOT_CHANNEL_FR et MOT_CHANNEL_EN (wrangler.jsonc, salons donnés par Ari ; pas secrets ; vide : pas d'annonce).
// Table meta : mot:last (dernière annonce, visible dans /ping), mot:droits (salons vérifiés), mot:lock (un passage à la fois).

import { obj } from './util.js';
import { metaGet, metaPut } from './db.js';
import { script } from './auth.js';
import { SITE, V2, BUDGET, GUILD, APP, md, cut, emoKit, emojis, dc, lock, unlock, runOf } from './salon.js';

const LAST = 'mot:last', DROITS = 'mot:droits', LOCK = 'mot:lock';
const DEBUT = 12, FIN = 18;                    // heures de Paris : premier essai, arrêt des essais
const JOUR = 864e5, HEURE = 36e5, MODES = [['foxhole', 'Foxhole'], ['normal', 'Normal']];

// emojis du salon : icône du jeu, tuiles des lettres (k_mota à k_motz), du nombre d'essais (k_mot1 à k_mot6) et du mot raté (k_mot0)
const EMO_MOT = { k_mot: ['img/bot/mot.png', '🟪'], k_mot0: ['img/bot/mot-0.png', '❌'],
  ...Object.fromEntries([...'123456'].map(n => ['k_mot' + n, [`img/bot/mot-${n}.png`, n + '/6']])),
  ...Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map(c => ['k_mot' + c, [`img/bot/mot-${c}.png`, '']])) };

const salons = env => [['fr', env.MOT_CHANNEL_FR], ['en', env.MOT_CHANNEL_EN]].map(([l, c]) => [l, String(c || '').trim()]).filter(([, c]) => /^\d{5,25}$/.test(c));
export const motReady = env => !!(String(env.DISCORD_BOT_TOKEN || '').trim() && String(env.LOGI_KEY || '').trim() && salons(env).length);

/* ---------- message ---------- */
const T = {
  fr: {
    titre: 'Mot du jour : le classement d’hier', joueurs: n => n > 1 ? `${n} joueurs, classés par nombre d’essais` : '1 joueur', vide: 'Personne n’a joué ce mode hier.',
    plus: n => ` et ${n} autre${n > 1 ? 's' : ''}`, jouer: 'Jouer au mot d’aujourd’hui',
    date: (s, j, m) => `${['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][s]} ${j === 1 ? '1er' : j} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][m]}`
  },
  en: {
    titre: 'Word of the day: yesterday’s ranking', joueurs: n => n > 1 ? `${n} players, ranked by number of guesses` : '1 player', vide: 'Nobody played this mode yesterday.',
    plus: n => ` and ${n} more`, jouer: 'Play today’s word',
    date: (s, j, m) => `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][s]} ${j} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m]}`
  }
};
const sep = { type: 14, divider: true, spacing: 1 };

// mot en tuiles comme dans le jeu (sans accents) ; tuiles pas encore créées : le mot en gras
function motTexte(w, L, K) {
  const [fr, en] = w || [], mot = String((L === 'en' ? en || fr : fr || en) || '');
  const s = mot.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[^a-z]/g, '');
  const t = [...s].map(c => K.e('k_mot' + c).trim());
  return t.length && t.every(Boolean) ? t.join('') : mot && `**${md(mot.toUpperCase())}**`;
}
// une ligne par nombre d'essais, du meilleur au mot raté ; la première (si trouvé) en gras avec la couronne ; max noms par ligne
function lignes(d, max, t, K) {
  const L = [];
  d.forEach(([nom, , n]) => { const g = L[L.length - 1]; if (g && g.n === n) g.noms.push(nom); else L.push({ n, noms: [nom] }); });
  return L.map((g, i) => {
    const un = !i && g.n > 0, noms = g.noms.slice(0, max).map(x => { const s = md(cut(String(x), 24)); return un ? `**${s}**` : s; }).join(', ');
    return `${K.e('k_mot' + g.n)}${noms}${g.noms.length > max ? t.plus(g.noms.length - max) : ''}${un ? ' 👑' : ''}`;
  });
}
// r : réponse de motVeille { day, m: { mode: { w, d: [[nom, langue, essais ou 0, compte], …] } } }
const joueurs = r => new Set(MODES.flatMap(([m]) => r.m[m].d.map(x => x[3]))).size;   // comptes différents, les deux modes ensemble
export function build(r, L, emoMap) {
  const t = T[L], K = emoKit(emoMap, EMO_MOT), j = new Date(r.day + 'T12:00:00Z');
  const tete = `## ${K.e('k_mot')}${t.titre}\n-# ${t.date(j.getUTCDay(), j.getUTCDate(), j.getUTCMonth())} · ${t.joueurs(joueurs(r))}`;
  let corps = [];
  for (const max of [50, 25, 12, 6, 3]) {   // beaucoup de joueurs : moins de noms par ligne, pour tenir dans un message
    corps = MODES.map(([m, nom]) => [[`### ${nom}`, motTexte(r.m[m].w, L, K)].filter(Boolean).join('\n'), r.m[m].d.length ? lignes(r.m[m].d, max, t, K).join('\n') : `-# ${t.vide}`]);
    if (tete.length + corps.flat().join('').length <= BUDGET) break;
  }
  return { flags: V2, allowed_mentions: { parse: [] }, components: [{ type: 17, components: [{ type: 10, content: tete }, ...corps.flatMap(c => [sep, ...c.map(content => ({ type: 10, content }))]), sep,
    { type: 1, components: [{ type: 2, style: 5, label: t.jouer, url: SITE + '#/accueil' }] }] }] };
}

/* ---------- droits du bot dans les salons (aussi pour l'annonce des commandes, salon-order.js) ---------- */
// voir le salon et y écrire : droits des rôles du bot, puis exceptions du salon (tout le monde, rôles, bot), comme les calcule Discord
export function peutEcrire(ch, bot, roles) {
  const B = v => BigInt(v || 0), mes = new Set([GUILD, ...bot.roles]), ex = ch.permission_overwrites || [];
  let p = roles.filter(r => mes.has(r.id)).reduce((s, r) => s | B(r.permissions), 0n);
  if (p & 8n) return true;                                                      // administrateur
  for (const g of [ex.filter(o => o.id === GUILD), ex.filter(o => o.id !== GUILD && mes.has(o.id)), ex.filter(o => o.id === APP)]) {
    p &= ~g.reduce((s, o) => s | B(o.deny), 0n);
    p |= g.reduce((s, o) => s | B(o.allow), 0n);
  }
  return (p & 3072n) === 3072n;                                                 // voir le salon (1 << 10) et envoyer des messages (1 << 11)
}
// L : [[nom, salon], …] ; résultat gardé dans meta (cle) : { at, ch: { nom: salon vérifié }, ok: { nom: oui ou non } }
const SANS_TEXTE = [4, 14, 15, 16];                                             // catégorie, répertoire, forum, média : pas de message direct
export async function verifier(env, run, now, L = salons(env), cle = DROITS) {
  const lire = async path => { const r = await dc(env, run, 'GET', path); if (r.ok) return r.json(); if (r.status === 403 || r.status === 404) return null; throw new Error('droits ' + r.status); };
  const bot = await lire(`/guilds/${GUILD}/members/${APP}`), roles = await lire(`/guilds/${GUILD}/roles`), out = { at: now, ch: {}, ok: {} };
  for (const [l, c] of L) { const ch = await lire('/channels/' + c); out.ch[l] = c; out.ok[l] = !!(ch && bot && roles && !SANS_TEXTE.includes(ch.type) && peutEcrire(ch, bot, roles)); }
  await metaPut(env, cle, JSON.stringify(out), now).run();
}
// d : dernier résultat ; à refaire : jamais fait, autre salon, ou droit manquant depuis plus d'une heure
export const aVerifier = (d, L, now) => !d.ok || L.some(([l, c]) => d.ch[l] !== c || (!d.ok[l] && now - d.at > HEURE));

/* ---------- passage (Cron) ---------- */
const PARIS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
// à Paris : heure, et la veille (AAAA-MM-JJ)
export function paris(now) {
  const p = Object.fromEntries(PARIS.formatToParts(now).map(x => [x.type, Number(x.value)]));
  return { h: p.hour, veille: new Date(Date.UTC(p.year, p.month - 1, p.day) - JOUR).toISOString().slice(0, 10) };
}
const lire = async (env, k) => obj(((await metaGet(env, [k]))[k] || {}).v);

// renvoie { envoi: nombre de messages envoyés } ou { skipped }
export async function motCron(env, now, opt = {}) {
  if (!motReady(env)) return { skipped: 'config' };
  const run = opt.run || runOf(), { h, veille } = paris(now), L = salons(env);
  const fini = st => st.day === veille && (st.n === 0 || L.every(([l]) => st.sent && st.sent[l]));
  if (h < DEBUT || h >= FIN || fini(await lire(env, LAST))) {
    const d = await lire(env, DROITS);
    if (aVerifier(d, L, now)) await verifier(env, run, now).catch(e => console.warn('mot du jour : ' + e));
    await emojis(env, run, now, false, EMO_MOT);
    return { skipped: 'calme' };
  }
  const tok = await lock(env, now, LOCK);
  if (!tok) return { skipped: 'busy' };
  const n0 = run.n;
  let st = { day: veille, n: -1, sent: {} }, envoi = 0;
  try {
    const vu = await lire(env, LAST);                 // relu sous le verrou : l'autre passage a peut-être tout envoyé
    if (fini(vu)) return { skipped: 'fait' };
    if (vu.day === veille) st = { ...st, ...vu };
    st.at = now; st.err = '';
    run.n += 2;                                       // Google : l'appel et sa redirection
    const q = await script(env, { action: 'motVeille', key: String(env.LOGI_KEY).trim() });
    if (!q || !q.ok) throw new Error('script Google : ' + (q ? q.error : 'pas de réponse'));
    const r = q.data;
    if (!r || r.day !== veille || !MODES.every(([m]) => r.m && r.m[m] && Array.isArray(r.m[m].d))) throw new Error('script Google : réponse inattendue');
    st.n = joueurs(r);
    const emo = st.n ? await emojis(env, run, now, true, EMO_MOT) : {};
    for (const [l, c] of st.n ? L : []) {
      if (st.sent[l]) continue;
      try {
        const x = await dc(env, run, 'POST', `/channels/${c}/messages`, { ...build(r, l, emo), nonce: `mot-${veille}-${l}`, enforce_nonce: true });
        if (!x.ok) throw new Error(x.status + ' ' + (await x.text()).slice(0, 160));
        st.sent[l] = String((await x.json()).id); envoi++;
        await metaPut(env, LAST, JSON.stringify(st), now).run();
      } catch (e) { st.err += `${st.err && ' ; '}salon ${l} : ${(e && e.message) || e}`; }   // l'autre salon est servi quand même
    }
  } catch (e) { st.err = String((e && e.message) || e).slice(0, 300); }
  finally {
    st.calls = run.n - n0;
    if (st.err) console.error('mot du jour : ' + st.err);
    if (st.at) await metaPut(env, LAST, JSON.stringify(st), now).run().catch(e => console.error('mot du jour : annonce non notée ' + e));
    await unlock(env, LOCK, tok).catch(() => null);
  }
  return { envoi, err: st.err };
}

// pour /ping : tuiles créées, salons où le bot peut écrire, dernière annonce (rien de secret)
export async function motInfo(env) {
  const m = env.DB ? await metaGet(env, [LAST, DROITS, 'dcs:emo']).catch(() => ({})) : {}, v = k => obj((m[k] || {}).v), map = v('dcs:emo').map || {}, noms = Object.keys(EMO_MOT);
  return { ready: motReady(env), tuiles: noms.filter(k => map[k]).length + '/' + noms.length, droits: v(DROITS).ok || null, last: m[LAST] ? v(LAST) : null };
}
