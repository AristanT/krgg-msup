// Mot du jour (accueil) : un mot par jour et par mode (Foxhole, Normal), le même pour tout le monde, à trouver en 6 essais.
// Nouveau mot à minuit, heure de Paris. Le joueur choisit la langue du mot (FR, EN ou 中文 tapé en pinyin, sans les tons) ;
// elle est fixée à son premier essai, puisque c'est le même mot dans les trois langues.
// data/mots.json : une ligne par mot [français, anglais, chinois, pinyin], dans l'ordre des jours depuis « debut » (voir outils/mots.py).
// data/mots/fr-5.txt… : mots acceptés comme essais, chargés seulement pendant une partie.
// Parties et statistiques gardées dans ce navigateur (krgg.mot) : rien n'est envoyé.
import { t, lang, dur, LANGS } from './i18n.js';
import { isMock } from './api.js';
import { burst } from './confetti.js';

const ESSAIS = 6, MODES = ['foxhole', 'normal'], JOUR = 864e5;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const te = (k, v) => esc(t(k, v));
const SV = {
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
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

let ctx = {}, M = null, W = null, mem = null;   // M : liste des mots ; W : fenêtre du jeu ouverte ; mem : dernier état lu (sert seul si le navigateur bloque le stockage)
const now = () => ctx.now();
const calme = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function init(o) {
  ctx = o;
  fetch('data/mots.json').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(x => { M = x; ctx.refresh(); }).catch(() => { /* pas de liste : pas de bloc sur l'accueil */ });
  // partie jouée dans un autre onglet
  window.addEventListener('storage', e => { if (e.key !== cle() || !M) return; if (W && !W.occupe) dessiner(); ctx.refresh(); });
}

/* ---------- jour de Paris ---------- */
const PARIS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
// heure affichée à Paris, écrite comme de l'UTC : les jours se comptent sans se soucier de l'heure d'été
const paris = ms => { const p = Object.fromEntries(PARIS.formatToParts(ms).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
const jour = () => Math.floor((paris(now()) - Date.parse(M.debut)) / JOUR);
// prochain minuit à Paris (l'heure change à 2 h ou 3 h, jamais à minuit)
function minuit() { const z = (Math.floor(paris(now()) / JOUR) + 1) * JOUR; return paris(z - 36e5) === z ? z - 36e5 : z - 72e5; }

/* ---------- mots ---------- */
// lettres jouées : É = E, Œ = OE, sans espace ni apostrophe
const lettres = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[^a-z]/g, '');
// la démo part de la fin de la liste : elle ne montre pas les prochains mots du jour
function mot(m, d) {
  const L = M[m], n = L.length, i = ((d % n) + n) % n, x = L[isMock() ? n - 1 - i : i];
  return { fr: x[0], en: x[1], zh: x[2], py: x[3] };
}
const cible = (w, l) => lettres(l === 'zh' ? w.py : w[l]);
// mots acceptés d'office : tous les mots du jeu dans la langue (et les mots anglais du mode Foxhole en français), jargon du régiment
const libre = (g, l) => M.jargon.includes(g) || MODES.some(m => M[m].some(x => lettres(x[l === 'en' ? 1 : 0]) === g)) || (l === 'fr' && M.foxhole.some(x => lettres(x[1]) === g));
const dicos = {};
const dico = (l, n) => dicos[l + n] ||= fetch(`data/mots/${l}-${n}.txt`).then(r => r.ok ? r.text() : Promise.reject(r.status)).catch(() => { delete dicos[l + n]; return ''; });
async function connu(g, l) {
  if (l === 'zh') return PINYIN.test(g);
  if (libre(g, l)) return true;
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
// l : dernière langue choisie ; j : partie de chaque mode { d : jour, l : langue, g : essais, f : 0 en cours, 1 trouvé, 2 raté } ; s : statistiques ; x : mots passés (démo)
function etat() {
  try { mem = JSON.parse(localStorage.getItem(cle())) || mem; } catch (e) { /* stockage bloqué ou abîmé */ }
  return mem = { l: '', x: 0, ...mem, j: { ...(mem && mem.j) }, s: { ...(mem && mem.s) } };
}
const garder = () => { try { localStorage.setItem(cle(), JSON.stringify(mem)); } catch (e) { /* stockage bloqué */ } };
const jourJeu = e => jour() + (isMock() ? e.x : 0);
function partie(m) {
  const e = etat(), p = e.j[m], d = jourJeu(e);
  // partie d'un autre jour, ou mot changé depuis dans data/mots.json : on repart de zéro
  if (p && p.d === d && Array.isArray(p.g) && p.g.every(g => g.length === cible(mot(m, d), p.l).length)) return p;
  return { d, l: LANGS.some(([k]) => k === e.l) ? e.l : lang(), g: [], f: 0 };
}
// p : parties, g : gagnées, s : jours de suite, r : record, h : gagnées par nombre d'essais, v : jour de la dernière gagnée
const stats = (e, m) => ({ p: 0, g: 0, s: 0, r: 0, h: [0, 0, 0, 0, 0, 0], v: null, ...e.s[m] });
const serie = (e, m) => { const s = stats(e, m); return s.v !== null && s.v >= jourJeu(e) - 1 ? s.s : 0; };
function noter(m, p) {
  const e = etat(); e.j[m] = p; e.l = p.l;
  if (p.f) {
    const s = stats(e, m); s.p++;
    if (p.f === 1) { s.g++; s.h[p.g.length - 1]++; s.s = s.v === p.d - 1 ? s.s + 1 : 1; s.v = p.d; s.r = Math.max(s.r, s.s); } else s.s = 0;
    e.s[m] = s;
  }
  garder();
}

/* ---------- accueil ---------- */
export function homeHTML() {
  if (!M) return '';
  return `<section class="box hbox mo-h"><div class="shead"><div><p>${te('mo.next', { t: dur((minuit() - now()) / 36e5) })}</p><h2>${te('mo.title')}</h2></div></div><div class="mo-ms">${MODES.map(modeHTML).join('')}</div></section>`;
}
const trouve = n => t(n > 1 ? 'mo.win' : 'mo.win1', { n });
// un mode : sa grille en petit, où en est le joueur, et le bouton
function modeHTML(m) {
  const e = etat(), p = partie(m), w = mot(m, p.d), c = cible(w, p.l), n = p.g.length, s = serie(e, m);
  const sous = p.f === 1 ? trouve(n) + (s > 1 ? ' · ' + t('mo.row', { n: s }) : '') : p.f ? t('mo.was', { w: w[p.l] }) : n ? t('mo.run', { n: n + 1 }) : t('mo.d.' + m);
  const mini = Array.from({ length: ESSAIS }, (_, i) => p.g[i] ? juger(p.g[i], c).map(v => `<i class="k${v}"></i>`).join('') : '<i></i>'.repeat(c.length)).join('');
  return `<button class="mo-m" data-mot="${m}"><span class="mo-mini" style="--n:${c.length}" aria-hidden="true">${mini}</span><span class="mo-mn"><b>${te('mo.m.' + m)}</b><small>${esc(sous)}</small></span><span class="btn ${p.f ? 'ghost' : 'brass'}">${te(p.f ? 'mo.see' : n ? 'mo.cont' : 'mo.play')}</span></button>`;
}
export function homeBind(root) { $$('[data-mot]', root).forEach(b => b.addEventListener('click', () => ouvrir(b.dataset.mot))); }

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
function barreHTML({ m, p }) {
  const fixe = p.g.length > 0;
  return `<div class="langs" role="group" aria-label="${te('mo.mode')}">${MODES.map(k => `<button data-m="${k}" class="${k === m ? 'on' : ''}" aria-pressed="${k === m}">${te('mo.m.' + k)}</button>`).join('')}</div>
    <div class="langs" role="group" aria-label="${te('mo.lang')}"${fixe ? ` title="${te('mo.locked')}"` : ''}>${LANGS.map(([k, n]) => `<button data-lg="${k}" class="${k === p.l ? 'on' : ''}" aria-pressed="${k === p.l}"${fixe && k !== p.l ? ' disabled' : ''}>${n}</button>`).join('')}</div>`;
}
// p : partie à montrer, celle du jour par défaut (une partie finie après minuit garde l'affichage de son mot)
function dessiner(p = partie(W.m)) {
  const { el, m } = W, w = W.w = mot(m, p.d), c = W.c = cible(w, p.l), g = $('.mo-g', el);
  W.p = p; W.saisie = ''; W.occupe = false;
  $('.mo', el).classList.toggle('fini', !!p.f);
  $('.mo-top p', el).textContent = [t('mo.num', { n: p.d + 1 }), t('mo.len', { n: c.length }), p.l === 'en' ? '' : t('mo.l.' + p.l)].filter(Boolean).join(' · ');
  $('.mo-bar', el).innerHTML = barreHTML(W);
  g.style.setProperty('--n', c.length); g.style.setProperty('--l', p.f ? p.g.length : ESSAIS);
  g.innerHTML = Array.from({ length: ESSAIS }, (_, i) => rangHTML(p.g[i], i)).join('');
  $('.mo-b', el).innerHTML = p.f ? finHTML() : clavierHTML();
  legende(); battre();
  if (!p.f) { peindre(); if (p.l !== 'zh') dico(p.l, c.length); }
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
  const { m, p, w } = W, e = etat(), s = stats(e, m), n = p.g.length, o = MODES.find(k => k !== m), max = Math.max(1, ...s.h);
  const nb = [['p', s.p], ['g', Math.round(s.g / Math.max(1, s.p) * 100) + ' %'], ['s', serie(e, m)], ['r', s.r]];
  return `<div class="mo-end"><p class="mo-res"><b>${te(p.f === 1 ? 'mo.w' + n : 'mo.lost')}</b>${p.f === 1 ? `<span>${esc(trouve(n))}</span>` : ''}</p>
    <div class="mo-sol">${LANGS.map(([k, l]) => `<span class="${k === p.l ? 'on' : ''}"><small>${l}</small><b>${esc(w[k])}</b>${k === 'zh' ? `<em>${esc(w.py)}</em>` : ''}</span>`).join('')}</div>
    <div class="mo-st"><div>${nb.map(([k, v]) => `<span><b>${v}</b><small>${te('mo.st.' + k)}</small></span>`).join('')}</div>
      <div class="mo-di" role="img" aria-label="${te('mo.dist')} : ${s.h.map((v, i) => `${i + 1} = ${v}`).join(', ')}">${s.h.map((v, i) => `<span class="${p.f === 1 && i === n - 1 ? 'on' : ''}"><i style="height:${Math.round(v / max * 100)}%"></i><small>${i + 1}</small></span>`).join('')}</div></div>
    <p class="mo-nx"></p>
    <div class="macts"><button class="btn ghost" data-a="copier">${SV.copy}${te('mo.copy')}</button>${isMock() ? `<button class="btn ghost" data-a="autre">${te('mo.again')}</button>` : ''}${partie(o).f ? '' : `<button class="btn brass" data-m="${o}">${te('mo.other', { m: t('mo.m.' + o) })}</button>`}</div></div>`;
}
// chaque seconde : compte à rebours ; après minuit, le nouveau mot (tout de suite si la partie n'est pas commencée, sinon une fois finie)
function battre() {
  if (!W) return;
  const neuf = jourJeu(etat()) !== W.p.d, el = $('.mo-nx', W.el);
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
  const { k, m, lg, a } = b.dataset;
  if (k) return taper(k);
  if (a === 'fermer') return fermer();
  if (a === 'copier') return copier();
  if (W.occupe) return;
  if (a === 'autre') etat().x++;
  else if (m) W.m = m;
  else if (lg && !W.p.g.length) etat().l = lg;
  else return;
  garder(); dessiner();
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
  if (W.occupe || p.f) return;
  if (x === 'ok') return valider();
  if (x === 'del') W.saisie = W.saisie.slice(0, -1); else if (W.saisie.length < c.length) W.saisie += x; else return;
  const r = $('.mo-r.now', W.el), n = W.saisie.length;
  r.innerHTML = [...c].map((_, i) => caseHTML(W.saisie[i] || '', null, i)).join('');
  if (x !== 'del') r.children[n - 1].classList.add('pop');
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
  noter(m, p);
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
  if (W === f) { dessiner(p); $('.mo', el).focus(); }
}
// résultat à coller sur Discord : les couleurs, sans les lettres
async function copier() {
  const { p, m, c } = W, carre = ['⬛', '🟨', '🟪'];
  const txt = t('mo.share', { n: p.d + 1, m: t('mo.m.' + m), l: LANGS.find(([k]) => k === p.l)[1], r: p.f === 1 ? p.g.length : 'X' }) + '\n' + p.g.map(g => juger(g, c).map(v => carre[v]).join('')).join('\n');
  try { await navigator.clipboard.writeText(txt); ctx.toast(t('mo.copied')); } catch (e) { ctx.toast(t('err.other', { e: 'clipboard' }), 'err'); }
}
