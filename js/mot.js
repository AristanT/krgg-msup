// Mot du jour (accueil) : un mot par jour et par mode (Normal pour tous, Foxhole pour ceux qui ont le jeu : ctx.modes), le même pour tout le monde,
// à trouver en 6 essais.
// Nouveau mot à minuit, heure de Paris. Le joueur choisit la langue du mot (FR, EN ou 中文 tapé en pinyin, sans les tons) ;
// elle est fixée à son premier essai, puisque c'est le même mot dans les trois langues.
// Mots : onglet Mots du Google Sheet (motJour), gardés dans le navigateur pour la journée. Partie finie : enregistrée dans l'onglet MotsScores (motFin),
// qui rend le classement du mode : jour, semaine et total ; le script ne le donne qu'à qui a fini sa partie du jour. La première partie reçue compte,
// même jouée sur un autre appareil. Script Google pas à jour : mots de data/mots.json, sans classement.
// data/mots.json : liste de départ du Sheet, mots de la démo et mots acceptés d'office (voir outils/mots.py).
// data/mots/fr-5.txt… : mots acceptés comme essais (dictionnaires entiers, refaits par outils/mots.py), chargés seulement pendant une partie.
import { t, lang, dur, LANGS } from './i18n.js';
import { call, isMock } from './api.js';
import { burst } from './confetti.js';

const ESSAIS = 6, MODES = ['foxhole', 'normal'], JOUR = 864e5;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  re: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  del: '<svg viewBox="0 0 24 24"><path d="M8.5 5H20a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H8.5L2.5 12z"/><path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/></svg>'
};
// clavier à l'écran : celui de la langue du site
const CLAVIER = { fr: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'], en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] };
// essai en chinois : une suite de syllabes de pinyin (v pour ü, comme au clavier chinois)
const PINYIN = new RegExp('^(' + ('a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo '
  + 'da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo '
  + 'ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun luo lv lve ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu '
  + 'na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo nv nve o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru ruan rui run ruo '
  + 'sa sai san sang sao se sei sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun '
  + 'ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo').split(' ').join('|') + ')+$');

let ctx = {}, M = null, W = null, mem = null;   // M : data/mots.json ; W : fenêtre du jeu ouverte ; mem : dernier état lu (sert seul si le navigateur bloque le stockage)
const now = () => ctx.now();
const modes = () => ctx.modes();   // modes ouverts à la personne, dans l'ordre affiché
const calme = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function init(o) {
  ctx = o;
  fetch('data/mots.json').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(x => { M = x; ctx.refresh(); }).catch(() => { /* pas de liste : pas de bloc sur l'accueil */ });
  // partie jouée dans un autre onglet
  window.addEventListener('storage', e => { if (e.key !== cle() || !M) return; suivre(); ctx.refresh(); });
}

/* ---------- jour de Paris ---------- */
const PARIS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
// heure affichée à Paris, écrite comme de l'UTC : les jours se comptent sans se soucier de l'heure d'été
const paris = ms => { const p = Object.fromEntries(PARIS.formatToParts(ms).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
const debut = () => Date.parse(M.debut) / JOUR;   // premier jour du jeu, en jours depuis 1970 (le script Google compte comme ça)
const jour = () => Math.floor(paris(now()) / JOUR) - debut();
// prochain minuit à Paris (l'heure change à 2 h ou 3 h, jamais à minuit)
function minuit() { const z = (Math.floor(paris(now()) / JOUR) + 1) * JOUR; return paris(z - 36e5) === z ? z - 36e5 : z - 72e5; }

/* ---------- mots ---------- */
// lettres jouées : É = E, Œ = OE, sans espace ni apostrophe
const lettres = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[^a-z]/g, '');
// mot d'un jour, ou null s'il n'est pas encore reçu ; la démo part de la fin de la liste du site
function mot(m, d) {
  const L = M[m], n = L.length, i = ((d % n) + n) % n, x = isMock() ? L[n - 1 - i] : ancien ? L[i] : ((etat().w || {})[d] || {})[m];
  return x ? { fr: x[0], en: x[1], zh: x[2], py: x[3] } : null;
}
const cible = (w, l) => w ? lettres(l === 'zh' ? w.py : w[l]) : '';
// langues où le mot du jour existe (case laissée vide dans le Sheet : pas dans cette langue)
const langues = w => LANGS.map(([k]) => k).filter(k => !w || cible(w, k).length > 1);
// mots acceptés d'office : tous les mots du jeu dans la langue (et les mots anglais du mode Foxhole en français), jargon du régiment
const libre = (g, l) => M.jargon.includes(g) || MODES.some(m => M[m].some(x => lettres(x[l === 'en' ? 1 : 0]) === g)) || (l === 'fr' && M.foxhole.some(x => lettres(x[1]) === g));
const dicos = {};
const dico = (l, n) => dicos[l + n] ||= fetch(`data/mots/${l}-${n}.txt`, { cache: 'no-cache' }).then(r => r.ok ? r.text() : Promise.reject(r.status)).catch(() => { delete dicos[l + n]; return ''; });
async function connu(g, l) {
  if (l === 'zh') return PINYIN.test(g) || g === W.c;
  if (g === W.c || libre(g, l)) return true;
  const s = await dico(l, g.length), n = g.length;
  if (!s) return true;   // liste pas chargée (hors ligne) : l'essai est accepté
  for (let a = 0, b = s.length / n - 1; a <= b;) {
    const k = (a + b) >> 1, x = s.slice(k * n, (k + 1) * n);
    if (x === g) return true;
    if (x < g) a = k + 1; else b = k - 1;
  }
  return false;
}
// 2 : bien placée, 1 : mal placée, 0 : absente (une lettre compte autant de fois qu'elle est dans le mot, pas plus)
function juger(g, c) {
  const r = Array(c.length).fill(0), reste = {};
  [...c].forEach((x, i) => { if (g[i] === x) r[i] = 2; else reste[x] = (reste[x] || 0) + 1; });
  [...g].forEach((x, i) => { if (!r[i] && reste[x]) { r[i] = 1; reste[x]--; } });
  return r;
}

/* ---------- parties gardées dans le navigateur ---------- */
const cle = () => isMock() ? 'krgg.mot.demo' : 'krgg.mot';
// l : dernière langue choisie ; w : mots reçus { jour : { foxhole, normal } } ; s : statistiques ; x : mots passés (démo) ; j : partie de chaque mode
// { d : jour, l : langue, g : essais, f : 0 en cours, 1 trouvé, 2 raté, v : 1 enregistrée dans le Sheet, u : joueur }
function etat() {
  try { mem = JSON.parse(localStorage.getItem(cle())) || mem; } catch (e) { /* stockage bloqué ou abîmé */ }
  return mem = { l: '', x: 0, ...mem, j: { ...(mem && mem.j) }, s: { ...(mem && mem.s) } };
}
function garder(e) { mem = e; try { localStorage.setItem(cle(), JSON.stringify(e)); } catch (x) { /* stockage bloqué */ } }
const jourJeu = e => jour() + (isMock() ? e.x : 0);
// la partie va avec le mot (sinon il a été changé depuis dans le Sheet : on repart de zéro)
const valable = (p, w) => { const c = cible(w, p.l); return p.g.every(g => g.length === c.length) && (p.f !== 1 || p.g[p.g.length - 1] === c); };
const aMoi = p => !p.u || p.u === ctx.me();   // navigateur partagé : chacun sa partie
function partie(m) {
  const e = etat(), p = e.j[m], d = jourJeu(e), w = mot(m, d), L = langues(w);
  if (p && p.d === d && Array.isArray(p.g) && aMoi(p) && (!w || valable(p, w))) return p;
  return { d, l: [e.l, lang(), ...L].find(k => L.includes(k)) || lang(), g: [], f: 0, u: ctx.me() };
}
// p : parties, g : gagnées, s : jours de suite, r : record, h : gagnées par nombre d'essais, v : jour de la dernière gagnée
const stats = (e, m) => ({ p: 0, g: 0, s: 0, r: 0, h: [0, 0, 0, 0, 0, 0], v: null, ...e.s[m] });
const serie = (e, m) => { const s = stats(e, m); return s.v !== null && s.v >= jourJeu(e) - 1 ? s.s : 0; };
function noter(m, p) {
  const e = etat(); e.j[m] = p; e.l = p.l;
  if (p.f) {
    const s = stats(e, m); s.p++;
    if (p.f === 1) { s.g++; s.h = s.h.map((n, i) => n + (i === p.g.length - 1)); s.s = s.v === p.d - 1 ? s.s + 1 : 1; s.v = p.d; s.r = Math.max(s.r, s.s); } else s.s = 0;
    e.s[m] = s;
  }
  garder(e);
}

/* ---------- Google Sheet : mots du jour, parties finies, classement ---------- */
let ancien = false, charge = null, essaye = 0, lu = null, panne = false;   // ancien : script pas à jour ; lu : jour déjà relu depuis l'ouverture du site
const RK = {};   // classements reçus, par mode et jour du mot : { r : réponse, at : reçue le, q : appel en cours, ko : échec }
const pasAJour = e => e.code === 'unknown_action';   // réponse d'un ancien script
// jeux de la personne changés pendant la visite (rôle reçu) : mots relus au prochain affichage de l'accueil
export function relire() { lu = null; essaye = 0; }
// partie enregistrée dans le Sheet (peut-être sur un autre appareil) et statistiques du joueur, tous appareils réunis
function recevoir(m, d, x, s) {
  const w = mot(m, d), e = etat(), p = e.j[m], q = x && { d, l: x.l, g: x.g, f: x.f, v: 1, u: ctx.me() };
  if (s) e.s[m] = { ...s, v: s.v ? s.v - debut() : null }; else if (s === null) delete e.s[m];   // null : rien dans le Sheet (absent en démo)
  if (q && (!p || p.d <= d)) { if (!w || valable(q, w)) e.j[m] = q; else if (p && p.d === d && p.f) e.j[m] = { ...p, v: 1 }; }
  garder(e);
}
// mots du jour et parties finies ailleurs : à l'ouverture du site et à chaque nouveau jour ; rien quand les deux parties sont finies
function charger(force) {
  if (isMock() || ancien || charge) return;
  const d = jour(), w = (etat().w || {})[d], la = !!w && (lu === d || modes().every(m => w[m]));   // gardés avant d'avoir le jeu : son mot manque
  if (!force && ((la && (lu === d || modes().every(m => partie(m).f))) || Date.now() - essaye < 25e3)) return;
  essaye = Date.now(); panne = false;
  charge = call('motJour').then(r => {
    const e = etat(); lu = r.day - debut();
    e.w = { [lu - 1]: (e.w || {})[lu - 1], [lu]: r.w }; garder(e);
    MODES.forEach(m => recevoir(m, lu, r.mine[m], r.s[m]));
  }).catch(e => { if (pasAJour(e)) ancien = true; else panne = true; }).finally(() => { charge = null; ctx.refresh(); suivre(); });
}
// la partie affichée n'est plus celle qui est gardée (autre appareil, autre onglet), ou son mot vient d'arriver ou de changer
function suivre() {
  if (!W || W.occupe) return;
  const p = partie(W.m), c = cible(mot(W.m, p.d), p.l), avait = W.p.g.length;
  if ((W.p.f && p.d !== W.p.d) || (c && c === W.c && p.g.join() === W.p.g.join())) return;
  dessiner();
  if (p.f && avait) ctx.toast(t('mo.deja'));
}
// partie finie : enregistrée une fois (motFin), puis relue (motVoir) ; la réponse contient le classement
function classer(m, p) {
  const o = RK[m + p.d] ||= {}, q = { mode: m, day: debut() + p.d }, fin = () => call('motFin', { ...q, lg: p.l, g: p.g, ok: p.f === 1 });
  if (ancien || o.q) return;
  o.ko = false; o.essaye = Date.now();
  o.q = (p.v ? call('motVoir', q).then(r => r.mine ? r : fin()) : fin()).then(r => { o.r = r; o.at = Date.now(); recevoir(m, p.d, r.mine, r.s); })
    .catch(e => { if (pasAJour(e)) ancien = true; else o.ko = true; }).finally(() => { o.q = null; ctx.refresh(); montrer(m, p.d); });
}
// partie finie sans connexion, ou avant l'arrivée du classement : enregistrée au passage suivant sur l'accueil
function rattraper() {
  const e = etat(), d = jourJeu(e);
  modes().forEach(m => { const p = e.j[m], o = p && RK[m + p.d]; if (p && p.f && !p.v && p.d >= d - 1 && aMoi(p) && !(o && Date.now() - o.essaye < 6e4)) classer(m, p); });
}

/* ---------- accueil ---------- */
// col : une ligne par mode, dans une colonne étroite (accueil de la guilde)
export function homeHTML(col = false) {
  if (!M) return '';
  return `<section class="box hbox mo-h${col ? ' col' : ''}"><div class="shead"><div><p>${te('mo.next', { t: dur((minuit() - now()) / 36e5) })}</p><h2>${te('mo.title')}</h2></div></div><div class="mo-ms">${modes().map(modeHTML).join('')}</div></section>`;
}
const trouve = n => t(n > 1 ? 'mo.win' : 'mo.win1', { n });
// un mode : sa grille en petit, où en est le joueur, et le bouton
function modeHTML(m) {
  const e = etat(), p = partie(m), w = mot(m, p.d), c = cible(w, p.l), n = p.g.length, s = serie(e, m), k = c.length || 6;   // 6 cases en attendant le mot
  const sous = p.f === 1 ? trouve(n) + (s > 1 ? ' · ' + t('mo.row', { n: s }) : '') : p.f ? (w ? t('mo.was', { w: w[p.l] }) : t('mo.lost')) : n ? t('mo.run', { n: n + 1 }) : t('mo.d.' + m);
  const mini = Array.from({ length: ESSAIS }, (_, i) => p.g[i] && w ? juger(p.g[i], c).map(v => `<i class="k${v}"></i>`).join('') : '<i></i>'.repeat(k)).join('');
  return `<button class="mo-m" data-mot="${m}"><span class="mo-mini" style="--n:${k}" aria-hidden="true">${mini}</span><span class="mo-mn"><b>${te('mo.m.' + m)}</b><small>${esc(sous)}</small></span><span class="btn ${p.f ? 'ghost' : 'brass'}">${te(p.f ? 'mo.see' : n ? 'mo.cont' : 'mo.play')}</span></button>`;
}
export function homeBind(root) { $$('[data-mot]', root).forEach(b => b.addEventListener('click', () => ouvrir(b.dataset.mot))); }
// à chaque affichage de l'accueil : mots du jour, partie finie sans connexion
export function relance() { if (M) { charger(); rattraper(); } }

/* ---------- fenêtre du jeu ---------- */
// l'accueil est redessiné toutes les 30 s : la partie se joue dans une fenêtre à part
function ouvrir(m) {
  if (W || !M) return;
  const el = document.createElement('div');
  el.className = 'modal mo-w';
  el.innerHTML = `<div class="plate mbox mo" role="dialog" aria-modal="true" aria-labelledby="mo-t" tabindex="-1"><div class="in">
    <div class="mo-top"><div><h3 id="mo-t">${te('mo.title')}</h3><p></p></div><button class="icon-btn" data-a="fermer" aria-label="${te('mo.close')}">${SV.close}</button></div>
    <div class="mo-bar"></div><div class="mo-g"></div><p class="mo-msg" role="status"></p><p class="mo-lu vh" role="status"></p><div class="mo-b"></div></div></div>`;
  document.body.appendChild(el);
  W = { el, m, timer: setInterval(battre, 1000) };
  el.addEventListener('click', clic);
  document.addEventListener('keydown', touche);
  dessiner();
  $('.mo', el).focus();
  if (!W.p.g.length && W.c && Date.now() - essaye > 3e5) charger(true);   // déjà jouée sur un autre appareil ?
}
function fermer() {
  const m = W.m;
  clearInterval(W.timer); clearTimeout(W.dit); document.removeEventListener('keydown', touche);
  W.el.remove(); W = null; ctx.refresh();
  const b = $(`[data-mot="${m}"]`); if (b) b.focus({ preventScroll: true });
}
const caseHTML = (x, v, i) => `<span class="mo-c${x ? ' x' : ''}${v === null ? '' : ' k' + v}" style="--i:${i}">${esc(x)}</span>`;
function rangHTML(g, i) {
  const { c, p } = W;
  if (g === undefined) return `<div class="mo-r${i === p.g.length && !p.f ? ' now' : ''}">${[...c].map((_, k) => caseHTML('', null, k)).join('')}</div>`;
  const v = juger(g, c);
  return `<div class="mo-r" role="img" aria-label="${te('mo.try', { n: i + 1 })} : ${[...g].map((x, k) => x.toUpperCase() + ' ' + te('mo.k' + v[k])).join(', ')}">${[...g].map((x, k) => caseHTML(x, v[k], k)).join('')}</div>`;
}
// modes, puis langues du mot (fixée après le premier essai)
function barreHTML({ m, p, w }) {
  const fixe = p.g.length > 0, L = langues(w);
  return `${modes().length > 1 ? `<div class="langs" role="group" aria-label="${te('mo.mode')}">${modes().map(k => `<button data-m="${k}" class="${k === m ? 'on' : ''}" aria-pressed="${k === m}">${te('mo.m.' + k)}</button>`).join('')}</div>` : ''}
    <div class="langs" role="group" aria-label="${te('mo.lang')}"${fixe ? ` title="${te('mo.locked')}"` : ''}>${LANGS.map(([k, n]) => `<button data-lg="${k}" class="${k === p.l ? 'on' : ''}" aria-pressed="${k === p.l}"${(fixe && k !== p.l) || !L.includes(k) ? ' disabled' : ''}>${n}</button>`).join('')}</div>`;
}
// p : partie à montrer, celle du jour par défaut (une partie finie après minuit garde l'affichage de son mot)
function dessiner(p = partie(W.m)) {
  const { el, m } = W, w = W.w = mot(m, p.d), c = W.c = cible(w, p.l), g = $('.mo-g', el);
  W.p = p; W.saisie = ''; W.occupe = false;
  $('.mo', el).classList.toggle('fini', !!p.f && !!w); $('.mo', el).classList.toggle('cl', !!p.f && !!w && !ancien);
  $('.mo-top p', el).textContent = [t('mo.num', { n: p.d + 1 }), w && t('mo.len', { n: c.length }), w && p.l !== 'en' && t('mo.l.' + p.l)].filter(Boolean).join(' · ');
  $('.mo-bar', el).innerHTML = barreHTML(W);
  if (!w) return attendre();
  g.style.setProperty('--n', c.length); g.style.setProperty('--l', p.f ? p.g.length : ESSAIS);
  g.innerHTML = Array.from({ length: ESSAIS }, (_, i) => rangHTML(p.g[i], i)).join('');
  $('.mo-b', el).innerHTML = p.f ? finHTML() : clavierHTML();
  legende(); battre();
  if (!p.f) { peindre(); if (p.l !== 'zh') dico(p.l, c.length); return; }
  const o = RK[m + p.d];
  if (!o || !o.at || Date.now() - o.at > 3e4) classer(m, p);
  classement();
}
// mot du jour pas encore reçu
function attendre() {
  charger();
  $('.mo-g', W.el).innerHTML = '';
  $('.mo-msg', W.el).textContent = panne ? '' : t('mo.load');
  $('.mo-b', W.el).innerHTML = panne ? `<div class="mo-ko"><p>${te('mo.ko')}</p><button class="btn ghost" data-a="mots">${SV.re}${te('mo.retry')}</button></div>` : '';
}
function clavierHTML() {
  const L = CLAVIER[lang()] || CLAVIER.en, k = x => `<button class="mo-k" data-k="${x}">${x}</button>`, r = L.map(x => [...x].map(k).join(''));
  return `<div class="mo-kb"><div>${r[0]}</div><div>${r[1]}</div><div><button class="mo-k w ok" data-k="ok">${te('mo.ok')}</button>${r[2]}<button class="mo-k w" data-k="del" aria-label="${te('mo.del')}">${SV.del}</button></div></div>`;
}
// couleur des touches : le meilleur résultat obtenu par chaque lettre
function peindre() {
  const best = {};
  W.p.g.forEach(g => juger(g, W.c).forEach((v, i) => { best[g[i]] = Math.max(best[g[i]] ?? 0, v); }));
  $$('.mo-k', W.el).forEach(b => { const v = best[b.dataset.k]; if (v !== undefined) { b.classList.remove('k0', 'k1', 'k2'); b.classList.add('k' + v); } });
}
// sous la grille : ce que veulent dire les couleurs, ou un message pendant 3 s
function legende() { $('.mo-msg', W.el).innerHTML = W.p.f ? '' : [2, 1, 0].map(k => `<span><i class="k${k}"></i>${te('mo.k' + k)}</span>`).join(''); }
function dire(k) {
  const r = $('.mo-r.now', W.el);
  $('.mo-msg', W.el).innerHTML = `<b>${te(k)}</b>`;
  if (r) { r.classList.remove('non'); void r.offsetWidth; r.classList.add('non'); }
  clearTimeout(W.dit); W.dit = setTimeout(() => { if (W) legende(); }, 3000);
}
function finHTML() {
  const { m, p, w } = W, n = p.g.length, o = modes().find(k => k !== m);
  return `<div class="mo-end"><p class="mo-res"><b>${te(p.f === 1 ? 'mo.w' + n : 'mo.lost')}</b>${p.f === 1 ? `<span>${esc(trouve(n))}</span>` : ''}</p>
    <div class="mo-sol">${LANGS.filter(([k]) => w[k]).map(([k, l]) => `<span class="${k === p.l ? 'on' : ''}"><small>${l}</small><b>${esc(w[k])}</b>${k === 'zh' ? `<em>${esc(w.py)}</em>` : ''}</span>`).join('')}</div>
    ${ancien ? '' : `<section class="mo-cl" aria-labelledby="mo-rt"><div><div class="mo-rh"><h4 id="mo-rt">${te('mo.rk', { m: t('mo.m.' + m) })}</h4><div class="langs" role="group" aria-label="${te('mo.rk.per')}">${PERIODES.map(k => `<button data-c="${k}">${te('mo.rk.' + k)}</button>`).join('')}</div></div><div class="mo-rb"></div></div></section>`}
    <div class="mo-st">${statsHTML()}</div>
    <p class="mo-nx"></p>
    <div class="macts"><button class="btn ghost" data-a="copier">${SV.copy}${te('mo.copy')}</button>${isMock() ? `<button class="btn ghost" data-a="autre">${te('mo.again')}</button>` : ''}${!o || partie(o).f ? '' : `<button class="btn brass" data-m="${o}">${te('mo.other', { m: t('mo.m.' + o) })}</button>`}</div></div>`;
}
function statsHTML() {
  const { m, p } = W, e = etat(), s = stats(e, m), n = p.g.length, max = Math.max(1, ...s.h);
  const nb = [['p', s.p], ['g', Math.round(s.g / Math.max(1, s.p) * 100) + ' %'], ['s', serie(e, m)], ['r', s.r]];
  return `<div>${nb.map(([k, v]) => `<span><b>${v}</b><small>${te('mo.st.' + k)}</small></span>`).join('')}</div>
      <div class="mo-di" role="img" aria-label="${te('mo.dist')} : ${s.h.map((v, i) => `${i + 1} = ${v}`).join(', ')}">${s.h.map((v, i) => `<span class="${p.f === 1 && i === n - 1 ? 'on' : ''}"><i style="height:${Math.round(v / max * 100)}%"></i><small>${i + 1}</small></span>`).join('')}</div>`;
}

/* ---------- classement du mode : jour, semaine, total ---------- */
const PERIODES = ['d', 'w', 't'], HAUT = 10;   // HAUT : joueurs affichés avant « Tout afficher » (grand écran : tous, la liste défile)
let per = 'd', tout = false;
// d : [nom, langue, essais (0 : raté), moi], w et t : [nom, points, mots trouvés, moi], déjà triés ; à égalité, même rang
function classement() {
  const el = $('.mo-rb', W.el), o = RK[W.m + W.p.d] || {}, j = per === 'd';
  if (!el) return;
  $$('[data-c]', W.el).forEach(b => { const on = b.dataset.c === per; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  if (!o.r) { el.innerHTML = o.ko ? `<div class="mo-ko"><p>${te('mo.rk.ko')}</p><button class="btn ghost" data-a="classer">${SV.re}${te('mo.retry')}</button></div>` : `<ol class="mo-rk att" aria-label="${te('mo.rk.load')}">${'<li></li>'.repeat(5)}</ol>`; return; }
  const L = o.r[per], score = x => j ? x[2] || 9 : -x[1], nb = (k, n) => te(n === 1 || (!n && lang() === 'fr') ? k + '1' : k, { n });
  // médaille aux trois premiers rangs, pas à qui n'a rien trouvé
  const ligne = x => { const r = L.findIndex(y => score(y) === score(x)) + 1; return `<li class="${x[3] ? 'moi' : ''}"><b class="${x[2] ? 'r' + r : ''}">${r}</b><span>${esc(x[0])}</span><small>${j ? esc((LANGS.find(([k]) => k === x[1]) || ['', ''])[1]) : nb('mo.rk.n', x[2])}</small><em>${j ? `${x[2] || 'X'}/${ESSAIS}` : nb('mo.rk.pts', x[1])}</em></li>`; };
  const court = !tout && L.length > HAUT + 2 && !window.matchMedia('(min-width:900px)').matches, i = L.findIndex(x => x[3]);
  el.innerHTML = `<ol class="mo-rk">${(court ? L.slice(0, HAUT) : L).map(ligne).join('')}${court && i >= HAUT ? `${i > HAUT ? '<li class="trou">…</li>' : ''}${ligne(L[i])}` : ''}</ol>
    ${court ? `<button class="link" data-a="tout">${te('mo.rk.all', { n: L.length })}</button>` : ''}${j ? '' : `<p class="mo-rn">${te(per === 'w' ? 'mo.rk.week' : 'mo.rk.rule')}</p>`}`;
}
// le Sheet a répondu pour la partie affichée : partie d'un autre appareil s'il y en avait une, statistiques et classement
function montrer(m, d) {
  if (!W || W.occupe || W.m !== m || W.p.d !== d || !W.p.f) return;
  const q = etat().j[m];
  if (ancien) return dessiner(W.p);
  if (q && q.d === d && q.f && q.g.join() !== W.p.g.join()) { ctx.toast(t('mo.deja')); return dessiner(q); }
  $('.mo-st', W.el).innerHTML = statsHTML(); classement();
}
// chaque seconde : compte à rebours ; après minuit, le nouveau mot (tout de suite si la partie n'est pas commencée, sinon une fois finie)
function battre() {
  if (!W) return;
  const neuf = jourJeu(etat()) !== W.p.d, el = $('.mo-nx', W.el);
  if (!W.c && !charge && !panne) charger();   // mot attendu : nouvel essai
  if (neuf && !W.p.g.length && !W.occupe) return dessiner();
  if (!el) return;
  if (neuf) { if (!$('button', el)) el.innerHTML = `<button class="btn brass" data-m="${W.m}">${te('mo.new')}</button>`; return; }
  const r = Math.max(0, Math.ceil((minuit() - now()) / 1000));
  el.textContent = t('mo.next', { t: [r / 3600, r / 60 % 60, r % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':') });
}

/* ---------- jouer ---------- */
function clic(e) {
  if (e.target === W.el) return fermer();
  const b = e.target.closest('button');
  if (!b) return;
  const { k, m, lg, a, c } = b.dataset;
  if (k) return taper(k);
  if (a === 'fermer') return fermer();
  if (a === 'copier') return copier();
  if (c || a === 'tout') { if (c) per = c; tout = a === 'tout'; return classement(); }
  if (a === 'classer') { classer(W.m, W.p); return classement(); }
  if (a === 'mots') { charger(true); return attendre(); }
  if (W.occupe) return;
  const s = etat();
  if (a === 'autre') s.x++;
  else if (m) W.m = m;
  else if (lg && !W.p.g.length) s.l = lg;
  else return;
  garder(s); tout = false; dessiner();
  // au clavier (Tab puis Entrée) le bouton garde la main ; à la souris elle va au jeu : Entrée valide le mot tapé
  const g = !e.detail && $(m ? `.mo-bar [data-m="${m}"]` : `[data-lg="${lg}"]`, W.el);
  (g || $('.mo', W.el)).focus();
}
function touche(e) {
  if (e.key === 'Escape') return fermer();
  if (e.ctrlKey || e.metaKey || e.altKey || W.p.f) return;
  const b = e.target.closest && e.target.closest('button');
  if (e.key === 'Enter') { if (b && (b.dataset.a || (!b.dataset.k && !W.saisie))) return; e.preventDefault(); return taper('ok'); }
  if (e.key === 'Backspace') { e.preventDefault(); return taper('del'); }
  if ([...e.key].length === 1) [...lettres(e.key)].forEach(taper);
}
function taper(x) {
  const { p, c } = W;
  if (W.occupe || p.f || !c) return;
  if (x === 'ok') return valider();
  if (x === 'del') W.saisie = W.saisie.slice(0, -1); else if (W.saisie.length < c.length) W.saisie += x; else return;
  const r = $('.mo-r.now', W.el), n = W.saisie.length;
  r.innerHTML = [...c].map((_, i) => caseHTML(W.saisie[i] || '', null, i)).join('');
  if (x !== 'del') r.children[n - 1].classList.add('mo-tap');
  $('.mo-k.ok', W.el).classList.toggle('go', n === c.length);
}
const pause = ms => new Promise(f => setTimeout(f, ms));
async function valider() {
  const f = W, { p, m, c, saisie: g, el } = f;
  if (g.length < c.length) return dire('mo.short');
  if (p.g.includes(g)) return dire('mo.dup');
  f.occupe = true;
  const ok = await connu(g, p.l);
  if (W !== f) return;   // fenêtre fermée entre-temps
  if (!ok) { f.occupe = false; return dire(p.l === 'zh' ? 'mo.unkPy' : 'mo.unk'); }
  p.g.push(g); p.f = g === c ? 1 : p.g.length === ESSAIS ? 2 : 0;
  noter(m, p); if (p.f) classer(m, p);
  // les lettres se retournent une par une, puis le clavier prend leurs couleurs
  const i = p.g.length - 1, pas = calme() ? 0 : 150, G = $('.mo-g', el);
  G.children[i].outerHTML = rangHTML(g, i);
  const r = G.children[i];
  if (pas) { r.classList.add('rev'); r.style.setProperty('--pas', pas + 'ms'); }
  if (!i) { $('.mo-bar', el).innerHTML = barreHTML(f); $('.mo', el).focus(); }
  legende();
  await pause(pas ? pas * c.length + 280 : 0);
  if (W !== f) return;
  peindre();
  $('.mo-lu', el).textContent = r.getAttribute('aria-label');
  if (!p.f) {
    f.saisie = ''; f.occupe = false;
    G.children[i + 1].classList.add('now'); $('.mo-k.ok', el).classList.remove('go');
    return;
  }
  if (p.f === 1) { r.classList.remove('rev'); r.classList.add('gagne'); const b = r.getBoundingClientRect(); burst(b.left + b.width / 2, b.top + b.height / 2); }
  await pause(pas ? 900 : 0);
  if (W === f) { dessiner(p); montrer(m, p.d); $('.mo', el).focus(); }
}
// résultat à coller sur Discord : les couleurs, sans les lettres
async function copier() {
  const { p, m, c } = W, carre = ['⬛', '🟨', '🟪'];
  const txt = t('mo.share', { n: p.d + 1, m: t('mo.m.' + m), l: LANGS.find(([k]) => k === p.l)[1], r: p.f === 1 ? p.g.length : 'X' }) + '\n' + p.g.map(g => juger(g, c).map(v => carre[v]).join('')).join('\n');
  try { await navigator.clipboard.writeText(txt); ctx.toast(t('mo.copied')); } catch (e) { ctx.toast(t('err.other', { e: 'clipboard' }), 'err'); }
}
