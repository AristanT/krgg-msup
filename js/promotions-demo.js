// Promotions Foxhole : démo locale (?demo), mêmes règles que le Worker (worker/src/promotions.js, salon-prom.js) : propositions, promotions
// tout de suite, « Annuler », réunion, journal, annonce, rôles changés par paquets. Joueurs inventés (ceux de la présentation validée par Ari),
// gardés dans le navigateur (krgg.demo.prom.v2) ; un joueur des deux démos a le même numéro ici et dans js/medailles-demo.js.
import { photoDemo } from './api.js';
import { MAX_REASON, MAX_TO, MAX_MSG, clean } from './medcalc.js';
import { TOP, MEMBRE, NOUVEAU, peut, pseudoG, annLines, annCount } from './promcalc.js';

const KEY = 'krgg.demo.prom.v2';
const ME = new URLSearchParams(location.search).get('demo') === 'member' ? 'Vosk' : 'Ari';   // Ari : officier ; Vosk : joueur
const DAY = 864e5, REF = Date.parse('2027-01-01T05:00:00+01:00'), PAR = 12;         // REF : heure des dates écrites ici, ramenées à aujourd'hui
const HAUT = ['Isolde'];                                // rôle placé au-dessus de celui du bot : Discord refuse leur pseudo
let M = null;

class DemoError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new DemoError(code); };
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { /* stockage plein */ } };

// nom, grade, arrivée, médailles (nombre, ou lesquelles) ; les 34 premiers dans l'ordre de la démo des médailles
const GENS = [['Ari', 0, '2021-03-14', 29], ['Kaelen', 1, '2021-09-02', 21], ['Sorrel', 1, '2022-01-20', 17], ['Mira', 6, '2023-05-11', 11], ['Dunmore', 7, '2024-06-30', 2], ['Rourke', 5, '2022-10-08', 11], ['Tobin', 8, '2026-12-02', 0],
  ['Wren', 3, '2022-08-19', 10], ['Cassian', 4, '2021-12-05', 14], ['Hadley', 8, '2025-04-17', 'combattant farming facility'], ['Orla', 7, '2024-02-09', 4], ['Brann', 8, '2025-09-28', 'combattant'], ['Vosk', 6, '2023-01-15', 12],
  ['Aster', 3, '2022-03-03', 12], ['Corvin', 3, '2022-11-06', 9], ['Deke', 8, '2026-10-03', 0], ['Elsin', 8, '2026-08-14', 'medic'], ['Fenn', 3, '2021-06-12', 17], ['Garrick', 2, '2021-03-20', 22], ['Isolde', 5, '2023-02-18', 9], ['Joren', 4, '2022-03-27', 12],
  ['Kestrel', 7, '2024-11-21', 5], ['Lorne', 2, '2021-05-02', 19], ['Maren', 7, '2025-03-02', 3], ['Nessa', 8, '2026-11-08', 0], ['Osric', 4, '2022-09-09', 9], ['Perrin', 2, '2021-09-14', 16], ['Quill', 8, '2026-06-20', 'logisticien builder'],
  ['Rhea', 8, '2026-12-11', 0], ['Soren', 5, '2023-07-07', 6], ['Thane', 8, '2025-12-29', 0], ['Ulric', 2, '2022-01-08', 18], ['Vesper', 4, '2023-02-13', 11], ['Yara', 8, '2026-09-15', 'farming'],
  ['Edda', 2, '2022-04-30', 13], ['Hale', 2, '2021-07-11', 15], ['Petra', 2, '2022-10-19', 17], ['Torin', 2, '2022-02-25', 14], ['Maddox', 3, '2021-10-23', 11], ['Sable', 3, '2023-01-29', 14], ['Odette', 3, '2022-06-17', 10], ['Callum', 3, '2023-04-04', 8],
  ['Gideon', 4, '2023-06-21', 7], ['Kora', 4, '2022-12-28', 10], ['Ronan', 4, '2023-08-02', 8], ['Linnea', 4, '2022-05-15', 13], ['Alder', 5, '2023-03-11', 8], ['Faye', 5, '2024-01-16', 7], ['Nolan', 5, '2023-09-24', 5], ['Tamsin', 5, '2023-11-30', 6], ['Merrick', 5, '2024-03-08', 4],
  ['Bexley', 6, '2024-04-22', 4], ['Imre', 6, '2023-10-05', 6], ['Lysander', 6, '2024-06-12', 3], ['Ursa', 6, '2024-02-27', 5], ['Wyatt', 6, '2024-08-18', 4], ['Briar', 6, '2024-05-09', 5], ['Calder', 7, '2024-09-26', 2], ['Jonah', 7, '2024-12-14', 1], ['Oswin', 7, '2025-01-31', 3],
  ['Varek', 7, '2025-05-19', 2], ['Zadie', 7, '2025-02-06', 1], ['Bram', 7, '2025-06-23', 0], ['Hollis', 7, '2026-09-12', 1], ['Umber', 7, '2026-10-25', 0], ['Juniper', 7, '2026-07-04', 1], ['Piers', 7, '2026-08-29', 0], ['Selkie', 7, '2026-06-02', 2], ['Tegan', 7, '2026-10-10', 0],
  ['Ysolde', 8, '2026-02-11', 0], ['Doran', 8, '2026-04-03', 0], ['Cleo', 8, '2026-05-16', 'medic'], ['Esme', 8, '2026-12-14', 0], ['Flint', 8, '2026-12-19', 0], ['Xander', 8, '2026-12-26', 0], ['Rowan', 8, '2026-03-22', 0], ['Wilder', 8, '2026-07-18', 0], ['Sunniva', 8, '2026-11-27', 0]];
const MEDS = 'combattant logisticien builder farming defense facility artilleur assaut tankiste medic rscorg marin war114 war106 fieldcanon carto recruteur war94 ingenieur commandement chefop war93 debarquement artibuild commando pirate therizo war75 diplomate'.split(' ');
const ids = (m, i) => typeof m === 'string' ? m : MEDS.map((x, k) => [(k * (1 + i % 3) + i) % 7 + k, x]).sort((a, b) => a[0] - b[0]).slice(0, m).map(x => x[1]).join(' ');
// joueurs qui manquent à la démo des médailles : [nom, grade, arrivée, sur le serveur, médailles]
export const AUTRES = GENS.slice(34).map(([n, r, d, m], i) => [n, r, d, 1, ids(m, i + 34)]);

function seed(war) {
  try { M = JSON.parse(localStorage.getItem(KEY)); } catch (e) { M = null; }
  if (M && M.v === 1) return;
  const now = Date.now(), dec = now - REF, id = n => GENS.findIndex(g => g[0] === n) + 1, w = war.n || 143, at = d => Date.parse(d + ':00+01:00') + dec;
  M = { v: 1, ver: 1, seq: 0, t0: at('2026-12-07T20:00'), ch: '2', bot: { ok: true, roles: true, noms: true, haut: true, role: 'KRGG HOME' }, props: [], hist: [], log: [], jobs: [],
    people: GENS.map(([n, rank, d, m], i) => ({ pid: i + 1, name: pseudoG(n, rank), rank, joined: Date.parse(d) + dec, here: 1, m: ids(m, i) })),
    ann: { at: at('2026-12-07T22:30'), war: w - 1, n: 9, c: 6, name: 'annonces-foxhole', who: id('Kaelen'), url: '' } };
  const note = (d, who, act, pids, a, b, reason, src, lot) => M.log.push({ id: 0, at: d, who: who ? id(who) : 0, act, pids, a, b, reason, src, war: w, lot, hid: 0 });
  note(at('2026-12-07T20:00'), '', 'imp', [], 0, 0, '768', 'discord', 'imp');
  // grades obtenus depuis que l'outil existe : date, officier ('' : changé à la main), joueurs, avant, après, raison, d'où
  [['2026-12-09T22:05', 'Sorrel', ['Maren'], 8, 7, 'À chaque op du soir depuis trois mois', 'discord'], ['2026-12-20T22:30', 'Sorrel', ['Juniper', 'Piers', 'Selkie', 'Tegan'], 8, 7, 'Op du 20, tout le salon', 'discord'],
    ['2026-12-29T20:15', '', ['Bexley'], 7, 6, '', 'discord'], ['2026-12-31T22:10', 'Kaelen', ['Hollis', 'Umber'], 8, 7, 'Là à toutes les ops de la semaine', 'site']].forEach(([d, o, l, a, b, reason, src], i) => {
    const lot = 'pdon000' + i;
    l.forEach(n => M.hist.push({ hid: ++M.seq, pid: id(n), a, b, at: at(d), war: w, who: o ? id(o) : 0, reason, src: o ? 'direct' : 'main', lot, off: 0, x: '', ann: 0 }));
    note(at(d), o, o ? 'give' : 'main', l.map(id), a, b, reason, src, lot);
  });
  // propositions de la guerre : joueur, nouveau grade, officiers, date, d'où, raison
  [['Orla', 6, 'Sorrel', '2026-12-19T18:34', 'site', 'Tient les stockpiles toute la guerre'], ['Dunmore', 6, 'Kaelen', '2026-12-21T21:18', 'discord', 'Au canon à chaque défense'], ['Fenn', 2, 'Sorrel', '2026-12-22T19:40', 'site', ''],
    ['Isolde', 4, 'Kaelen', '2026-12-24T17:36', 'discord', 'Toutes les défenses de Deadlands'], ['Isolde', 4, 'Sorrel', '2026-12-24T19:02', 'site', ''], ['Vosk', 5, 'Kaelen', '2026-12-26T22:58', 'discord', 'Présent à chaque op'],
    ['Cassian', 3, 'Sorrel', '2026-12-27T21:50', 'site', 'Une op menée chaque semaine'], ['Wren', 2, 'Kaelen', '2026-12-28T23:05', 'site', 'Tient la facility depuis trois guerres'], ['Wren', 2, 'Ari', '2026-12-28T23:09', 'site', ''], ['Wren', 2, 'Sorrel', '2026-12-29T18:20', 'discord', 'Forme tous les nouveaux logis'],
    ['Rourke', 4, 'Ari', '2026-12-28T23:12', 'site', 'A mené l’op du 28'], ['Mira', 5, 'Ari', '2026-12-29T23:42', 'site', 'Chef de char, forme les nouveaux'], ['Joren', 3, 'Ari', '2026-12-30T18:20', 'site', 'Un équipage de char formé de zéro'],
    ['Kestrel', 5, 'Ari', '2026-12-30T19:02', 'site', 'Mène l’équipe logi depuis deux guerres'], ['Maren', 6, 'Kaelen', '2026-12-30T22:40', 'discord', 'Op du 30, au mortier']].forEach(([n, r, o, d, src, reason], i) => {
    const p = M.people[id(n) - 1], lot = 'pdemo' + i.toString(36).padStart(3, '0');
    M.props.push({ id: ++M.seq, pid: p.pid, r, r0: p.rank, reason, who: id(o), at: at(d), src, state: 'wait', war: w, dby: 0, lot, x: '' });
    note(at(d), o, 'prop', [p.pid], p.rank, r, reason, src, lot);
  });
  note(at('2026-12-23T18:10'), 'Ari', 'off', [id('Calder')], 7, 6, 'Erreur de joueur', 'site', 'poff0001');
  M.log.sort((a, b) => a.at - b.at).forEach((l, i) => { l.id = i + 1; });
  save();
}

const OPEN = ['wait', 'yes', 'no'], open = x => OPEN.includes(x.state), FINI = ['ok', 'hand'];
const P = pid => M.people.find(p => p.pid === pid), me = () => M.people.find(p => clean(p.name) === ME);
const str = (v, max) => { const s = String(v ?? '').trim(); if (s.length > max) fail('invalid_text'); return s; };
const int = v => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) fail('invalid_number'); return n; };
const lotOf = now => 'p' + now.toString(36) + (++M.seq).toString(36);
const bump = () => { M.ver++; save(); };
const row = (now, act, pids, a, b, reason, src, war, lot) => M.log.push({ id: M.log.reduce((n, l) => Math.max(n, l.id), 0) + 1, at: now, who: me().pid, act, pids, a, b, reason, src, war, lot, hid: 0 });
const person = p => [p.pid, p.name, p.rank, p.joined, p.here, p.m], ph = p => photoDemo(clean(p.name), p.pid);
const grouper = (l, cle) => { const m = new Map(); l.forEach(x => { const k = cle(x); m.set(k, [...(m.get(k) || []), x]); }); return [...m.values()]; };
function demande(l) {
  const m = new Map((Array.isArray(l) ? l : []).map(x => [int(x[0]), Number(x[1])]));
  if (!m.size || m.size > MAX_TO) fail('invalid_number');
  m.forEach(r => { if (!Number.isInteger(r) || r < TOP || r > MEMBRE) fail('prom_grade'); });
  return [...m].filter(([pid, r]) => { const p = P(pid); return p && p.here && peut(p.rank, r); });
}
// file du bot : une douzaine de joueurs par appel, ceux de lot d'abord
function passer(lot, now) {
  if (!M.bot.ok) return 'droits';
  M.jobs.filter(j => j.state === 'wait').sort((a, b) => (a.lot !== lot) - (b.lot !== lot) || a.id - b.id).slice(0, PAR).forEach(j => {
    const p = P(j.pid), refus = !M.bot.noms || HAUT.includes(clean(p.name));
    j.done = now;
    if (!p.here) { j.state = 'gone'; return; }
    if (j.u ? p.rank !== j.a : p.rank < j.b) { j.state = j.u ? 'change' : 'haut'; return; }
    j.state = refus ? 'hand' : 'ok'; p.rank = j.b; if (!refus) p.name = pseudoG(p.name, j.b);
    if (j.u) {
      M.hist.forEach(h => { if (h.lot === j.u && h.pid === j.pid && !h.off) { h.off = 1; h.x = 'u'; } });
      M.props.forEach(x => { if (x.x === j.u && x.pid === j.pid && x.state === 'off' && x.lot !== x.x) { x.state = 'wait'; x.x = ''; } });
      M.log.forEach(l => { if (l.lot === j.u && l.act === 'give') { l.pids = l.pids.filter(y => y !== j.pid); if (!l.pids.length) l.hid = 1; } });
      return;
    }
    M.hist.push({ hid: ++M.seq, pid: j.pid, a: j.a, b: j.b, at: now, war: j.war, who: j.who, reason: j.reason, src: j.src, lot: j.lot, off: 0, x: '', ann: j.src === 'reunion' ? 1 : 0 });
    M.props.forEach(x => { if (x.pid === j.pid && open(x) && x.r >= j.b) { x.state = 'off'; x.x = j.lot; } });
  });
  bump();
  return '';
}
function bilan(lot) {
  const L = M.jobs.filter(j => j.lot === lot && j.state !== 'off'), de = s => L.filter(j => j.state === s);
  return { lot, n: L.length, ok: de('ok').length + de('hand').length, left: de('wait').length, hand: de('hand').map(j => j.pid), no: L.filter(j => ![...FINI, 'wait'].includes(j.state)).map(j => [j.pid, j.state]) };
}
const file = (l, o) => l.forEach(([pid, r, who, reason]) => { const p = P(pid); M.jobs.push({ id: ++M.seq, pid, a: p.rank, b: r, at: o.now, lot: o.lot, u: o.u || '', who, reason, src: o.src, war: o.war, state: 'wait', done: 0 }); });
const nouveaux = war => M.hist.filter(h => h.a === NOUVEAU && h.b === MEMBRE && !h.off && !h.ann && h.war <= war && P(h.pid).here && P(h.pid).rank <= MEMBRE);

const ACT = {
  promList(p, now) {
    const v = String(M.ver);
    if (p.v && String(p.v) === v) return { same: true, v, bot: M.bot };
    const depuis = x => (M.hist.filter(h => h.pid === x.pid && h.b === x.rank && !h.off).pop() || { at: 0 }).at;
    return { v, me: me().pid, people: M.people.map(x => [...person(x), depuis(x), ph(x)]), props: M.props.filter(open).map(x => [x.id, x.pid, x.r, x.reason, x.who, x.at, x.src, x.state, x.war, x.dby]),
      news: nouveaux(Infinity).map(h => [h.pid, h.war]), jobs: M.jobs.filter(j => j.state === 'wait' || (['hand', 'err'].includes(j.state) && j.at > now - 30 * DAY)).map(j => [j.pid, j.b, j.state]), t0: M.t0, ann: M.ann, bot: M.bot };
  },
  promFiche: p => ({ pid: int(p.pid), h: M.hist.filter(h => h.pid === Number(p.pid) && !h.off).sort((a, b) => b.hid - a.hid).map(h => [h.hid, h.a, h.b, h.at, h.war, h.who, h.reason, h.src]) }),
  promLog: p => ({ n: 300, l: M.log.filter(l => !l.hid && l.id < (p.avant ?? Infinity)).sort((a, b) => b.id - a.id).slice(0, 300).map(l => [l.id, l.at, l.who, l.act, l.pids, l.a, l.b, l.reason, l.src, l.war, l.lot]) }),
  promProp(p, now, war) {
    const l = demande(p.to), reason = str(p.reason, MAX_REASON), lot = lotOf(now), who = me().pid, neufs = [], changes = [];
    if (!l.length) fail('prom_nobody');
    l.forEach(([pid, r]) => {
      const was = M.props.find(x => x.pid === pid && x.who === who && x.war === war.n && x.state === 'wait'), r0 = P(pid).rank, txt = p.edit || reason;
      if (!was) { M.props.push({ id: ++M.seq, pid, r, r0, reason, who, at: now, src: 'site', state: 'wait', war: war.n, dby: 0, lot, x: '' }); neufs.push([pid, r0, r]); return; }
      if (was.r !== r || (txt && was.reason !== reason)) changes.push([pid, r0, r]);
      was.r = r; was.r0 = r0; if (txt) was.reason = reason;
    });
    grouper(changes, x => x[1] + ':' + x[2]).forEach(g => row(now, 'edit', g.map(x => x[0]), g[0][1], g[0][2], reason, 'site', war.n, lot));
    grouper(neufs, x => x[1] + ':' + x[2]).forEach(g => row(now, 'prop', g.map(x => x[0]), g[0][1], g[0][2], reason, 'site', war.n, lot));
    bump();
    return { lot, n: l.length, again: l.length - neufs.length };
  },
  promNow(p, now, war) {
    if (!M.bot.ok) fail('prom_rights');
    const reason = str(p.reason, MAX_REASON), lot = lotOf(now), who = me().pid, l = demande(p.to).filter(([pid]) => !M.jobs.some(j => j.pid === pid && j.state === 'wait'));
    if (!l.length) fail('prom_nobody');
    grouper(l, ([pid, r]) => P(pid).rank + ':' + r).forEach(g => row(now, 'give', g.map(x => x[0]), P(g[0][0]).rank, g[0][1], reason, 'site', war.n, lot));
    file(l.map(([pid, r]) => [pid, r, who, reason]), { now, lot, src: 'direct', war: war.n });
    passer(lot, now);
    return bilan(lot);
  },
  promSuite(p, now) { const stop = passer(String(p.lot), now); return { ...bilan(String(p.lot)), stop }; },
  promOff(p, now) {
    const l = M.props.filter(x => (p.ids || []).map(int).includes(x.id) && open(x)), lot = lotOf(now);
    if (!l.length) fail('prom_gone');
    grouper(l, x => [x.war, x.r0, x.r].join(':')).forEach(g => row(now, 'off', [...new Set(g.map(x => x.pid))], g[0].r0, g[0].r, '', 'site', g[0].war, lot));
    l.forEach(x => { x.state = 'off'; x.x = lot; });
    bump();
    return { lot };
  },
  promUndo(p, now) {
    const lot = String(p.lot), jobs = M.jobs.filter(j => j.lot === lot && j.src === 'direct' && !j.u);
    if (jobs.length) {
      if (!M.bot.ok) fail('prom_rights');
      const lot2 = lotOf(now), l = jobs.filter(j => FINI.includes(j.state) && P(j.pid).rank === j.b && !M.jobs.some(z => z.pid === j.pid && (z.state === 'wait' || z.u === lot))), stop = jobs.filter(j => j.state === 'wait');
      stop.forEach(j => { j.state = 'off'; });
      file(l.map(j => [j.pid, j.a, me().pid, '']), { now, lot: lot2, u: lot, src: 'direct', war: jobs[0].war });
      if (l.length) passer(lot2, now); else bump();
      return { ...bilan(lot2), n: l.length + stop.length };
    }
    let n = 0;
    M.props.forEach(x => { if (x.lot === lot && x.state === 'wait') { x.state = 'off'; x.x = lot; n++; } else if (x.x === lot && x.lot !== lot && x.state === 'off') { x.state = 'wait'; x.x = ''; n++; } });
    if (n) { M.log.forEach(l => { if (l.lot === lot && l.act !== 'edit') l.hid = 1; }); bump(); }
    return { n };
  },
  promRedo(p) {
    const lot = String(p.lot);
    let n = 0;
    M.props.forEach(x => { if (x.x === lot && x.lot === lot && x.state === 'off') { x.state = 'wait'; x.x = ''; n++; } });
    if (n) { M.log.forEach(l => { if (l.lot === lot) l.hid = 0; }); bump(); }
    return { n };
  },
  promNote(p) {
    const reason = str(p.reason, MAX_REASON);
    M.log.forEach(l => { if (l.lot === p.lot && l.act === 'off') l.reason = reason; });
    bump();
    return { ok: true };
  },
  promVote(p, now) {
    const L = (p.list || []).map(x => [int(x[0]), Number(x[1])]), v = String(p.v), un = L.length === 1, on = new Set(L.map(x => x.join(':'))), gens = new Set(L.map(x => x[0])), war = Number(p.war);
    if (!OPEN.includes(v) || !L.length || L.length > 500 || (v === 'yes' && gens.size < L.length)) fail('invalid_text');
    const T = M.props.filter(x => open(x) && x.war === war && gens.has(x.pid)), l = T.filter(x => on.has(x.pid + ':' + x.r));
    if (!l.length) fail('prom_gone');
    if (un) M.log = M.log.filter(x => !(['yes', 'no'].includes(x.act) && x.war === war && x.b === L[0][1] && x.pids.length === 1 && x.pids[0] === L[0][0]));
    if (v !== 'wait') row(now, v, un ? [L[0][0]] : L.map(([pid, r]) => [pid, P(pid).rank, r]), un ? P(L[0][0]).rank : 0, un ? L[0][1] : 0, '', 'site', war, lotOf(now));
    const n = l.filter(x => x.state !== v || !x.dby).length;
    l.forEach(x => { if (x.state !== v || !x.dby) { x.state = v; x.dby = me().pid; } });
    T.filter(x => !l.includes(x)).forEach(x => { if (v === 'yes') { x.state = 'no'; x.dby = 0; } else if (x.state === 'no' && !x.dby && !T.some(z => z.pid === x.pid && z.state === 'yes')) x.state = 'wait'; });
    bump();
    return { n };
  },
  promDroits: () => M.bot,
  promVerif: p => { const l = [...new Set(M.props.filter(x => x.war === Number(p.war) && x.state === 'yes').map(x => x.pid))]; return { main: l.filter(x => !M.bot.noms || HAUT.includes(clean(P(x).name))), vu: l.length }; },
  promSalons: () => ({ l: [['1', 'annonces', 'KRGG'], ['2', 'annonces-foxhole', 'FOXHOLE'], ['3', 'discussion', 'FOXHOLE'], ['4', 'facilities', 'FOXHOLE']], ch: M.ch }),
  promVoix() {
    const id = n => M.people.find(p => clean(p.name) === n).pid;
    return { l: [['Op 1', ['Kaelen', 'Mira', 'Rourke', 'Dunmore', 'Hadley', 'Brann', 'Deke'].map(id)], ['Farm', ['Orla', 'Tobin', 'Kestrel'].map(id)]] };
  },
  promAnn(p, now) {
    const S = ACT.promSalons().l.find(c => c[0] === String(p.ch)), war = Number(p.war), lot = lotOf(now), oui = M.props.filter(x => x.war === war && x.state === 'yes');
    if (!S) fail('med_channel');
    if (!M.bot.ok) fail('prom_rights');
    if (String(p.v) !== String(M.ver)) fail('med_changed');
    Object.values(p.msg || {}).forEach(x => str(x, MAX_MSG));
    const r = new Map(); oui.forEach(x => r.set(x.pid, Math.min(x.r, r.get(x.pid) ?? 99)));
    const bons = [...r].filter(([pid, g]) => P(pid).here && P(pid).rank > g), news = p.nv ? [...new Set(nouveaux(war).map(h => h.pid))] : [], de = (pid, g) => oui.filter(x => x.pid === pid && x.r === g);
    if (!bons.length && !news.length) fail('prom_nothing');
    const [n, c] = annCount(annLines(bons, news, pid => clean(P(pid).name)));
    row(now, 'ann', [...bons.map(([pid, g]) => [pid, P(pid).rank, g]), ...news.filter(x => !r.has(x)).map(x => [x, NOUVEAU, MEMBRE])], 0, 0, '#' + S[1], 'site', war, lot);
    file(bons.map(([pid, g]) => { const l = de(pid, g); return [pid, g, l[0].who, (l.find(x => x.reason) || { reason: '' }).reason]; }), { now, lot, src: 'reunion', war });
    M.props.forEach(x => { if (x.war !== war) return; if (x.state === 'yes' || (x.state === 'wait' && r.get(x.pid) === x.r)) x.state = 'given'; else if (x.state === 'no') x.state = 'ref'; });
    nouveaux(war).forEach(h => { h.ann = p.nv ? 1 : 2; });
    M.ch = S[0]; M.ann = { at: now, war, n, c, name: S[1], who: me().pid, url: '' };
    const stop = passer(lot, now);
    return { lot, url: '', n, c, file: { ...bilan(lot), stop } };
  }
};

// a : action, p : ses paramètres, c : { war (guerre du site) }
export async function mock(a, p, c) {
  seed(c.war);
  const now = Date.now();
  if (a === 'promMine') { const x = me(); return wait({ p: [...person(x), 0, ph(x)], h: M.hist.filter(h => h.pid === x.pid && !h.off).sort((m, n) => n.hid - m.hid).map(h => [h.a, h.b, h.at, h.war]), t0: M.t0 }); }
  if (ME !== 'Ari') fail('forbidden');
  if (!ACT[a]) fail('unknown_action');
  return wait(ACT[a](p, now, c.war));
}
