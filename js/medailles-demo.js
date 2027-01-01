// Médailles Foxhole : démo locale (?demo), mêmes règles que le Worker (worker/src/medailles.js, salon-med.js) : propositions, dons, retraits,
// « Annuler », réunion, journal, annonce. Joueurs inventés, gardés dans le navigateur (krgg.demo.med.v3).
import { photoDemo } from './api.js';
import { canGive, MAX_REASON, MAX_TO, MAX_MSG } from './medcalc.js';
import { AUTRES } from './promotions-demo.js';

const KEY = 'krgg.demo.med.v3';
const ME = new URLSearchParams(location.search).get('demo') === 'member' ? 'Vosk' : 'Ari';   // Ari : officier ; Vosk : joueur
const DAY = 864e5, H = 36e5;
let M = null;

class DemoError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new DemoError(code); };
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 120));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { /* stockage plein */ } };

// grades comme sur Discord : nom avec son symbole, couleur en entier
const RANKS = [['Foxhole GM ⁂', 0xf1c40f], ['Officer FOX ✬', 0x3498db], ['Adjudant-chef ≣', 0xa879ff], ['Adjudant ∷', 0xa879ff], ['Sergent-chef ≡', 0x2ecc71], ['Sergent ⊟', 0x2ecc71],
  ['Caporal-chef ◉', 0xe67e22], ['Caporal ◎', 0xe74c3c], ['1er classe ⊙', 0x95a5a6]];
// nom, grade, arrivée, sur le serveur, médailles reprises du wiki
const GENS = [
  ['Ari', 0, '2021-03-14', 1, 'merite accomplissement militaire combattant artilleur tankiste fieldcanon medic marin defense assaut rscorg debarquement chefop commando logisticien farming builder facility recruteur commandement diplomate carto pirate therizo war75 war93 war94 war106 war114'],
  ['Kaelen', 1, '2021-09-02', 1, 'militaire combattant artilleur tankiste fieldcanon medic marin defense assaut rscorg chefop artibuild logisticien builder commandement carto war93 war94 war106 war114'],
  ['Sorrel', 1, '2022-01-20', 1, 'travail combattant defense assaut logisticien farming builder facility recruteur commandement ingenieur rsclogi logistique planner war94 war106 war114'],
  ['Mira', 6, '2023-05-11', 1, 'combattant medic defense assaut rscorg logisticien farming builder facility war106 war114'],
  ['Dunmore', 7, '2024-06-30', 1, 'defense logisticien'],
  ['Rourke', 5, '2022-10-08', 1, 'combattant artilleur tankiste defense assaut rscorg logisticien builder commandement war106 war114'],
  ['Tobin', 9, '2026-12-02', 1, ''],
  ['Wren', 3, '2022-08-19', 1, 'combattant defense logisticien farming builder facility recruteur ingenieur war106 war114'],
  ['Cassian', 4, '2021-12-05', 1, 'combattant artilleur tankiste defense assaut rscorg chefop logisticien builder commandement war93 war94 war106 war114'],
  ['Hadley', 8, '2025-04-17', 1, 'combattant farming facility'],
  ['Orla', 7, '2024-02-09', 1, 'logisticien farming builder facility'],
  ['Brann', 8, '2025-09-28', 1, 'combattant'],
  ['Vosk', 6, '2023-01-15', 1, 'combattant artilleur defense assaut logisticien farming builder facility carto war106 war114'],
  ...['Aster', 'Corvin', 'Deke', 'Elsin', 'Fenn', 'Garrick', 'Isolde', 'Joren', 'Kestrel', 'Lorne', 'Maren', 'Nessa', 'Osric', 'Perrin', 'Quill', 'Rhea', 'Soren', 'Thane', 'Ulric', 'Vesper', 'Yara'].map((n, i) => {
    const l = 'combattant logisticien builder farming defense facility artilleur assaut tankiste medic rscorg marin war114 war106 fieldcanon carto recruteur war94'.split(' ');
    return [n, 4 + i % 5, `202${1 + i % 5}-0${1 + i % 9}-1${i % 9}`, i % 7 === 3 ? 0 : 1, l.filter((x, k) => (k * 7 + i * 5) % 11 < 2 + i % 7).join(' ')];
  }),
  ...AUTRES   // mêmes joueurs, mêmes numéros dans la démo des promotions
];

function seed(war) {
  try { M = JSON.parse(localStorage.getItem(KEY)); } catch (e) { M = null; }
  if (M && M.v === 1) return;
  const now = Date.now(), id = n => GENS.findIndex(g => g[0] === n) + 1, n = war.n || 143, OP = 'Op de samedi, tout le salon vocal';
  M = { v: 1, ver: 1, seq: 0, people: GENS.map(([name, rank, d, here], i) => ({ pid: i + 1, name, rank, joined: Date.parse(d), here })), given: [], props: [], log: [], ch: '2',
    ann: { at: now - 24 * DAY, war: n - 1, n: 9, p: 6, name: 'annonces-foxhole', who: id('Kaelen'), url: '' } };
  const given = (pid, m, o) => M.given.push({ gid: ++M.seq, pid, m, at: 0, war: 0, who: 0, reason: '', src: 'wiki', lot: 'wiki', off: 0, x: '', ...o });
  const note = (at, who, act, pids, m, reason, src, lot, w = n) => M.log.push({ id: ++M.seq, at, who: id(who), act, pids, m, reason, src, war: w, lot, hid: 0 });
  GENS.forEach((g, i) => g[4].split(' ').filter(Boolean).forEach(m => given(i + 1, m)));
  note(now - 40 * DAY, 'Ari', 'wiki', [], '', `${GENS.filter(g => g[4]).length} ${M.given.length}`, 'site', 'wiki', 0);
  // guerre d'avant : réunion et annonce
  const last = [['Mira', 'medic', '71 000 points de soin'], ['Mira', 'assaut', ''], ['Rourke', 'tankiste', 'Équipage de Kaelen toute la guerre'], ['Cassian', 'chefop', ''], ['Cassian', 'artilleur', ''], ['Vosk', 'combattant', 'Présent à chaque op'], ['Vosk', 'carto', 'Carte du front tous les soirs'], ['Hadley', 'facility', ''], ['Wren', 'ingenieur', 'Refonte de la facility']];
  last.forEach(([p, m, r], i) => given(id(p), m, { at: now - 24 * DAY, war: n - 1, who: id(['Kaelen', 'Ari', 'Sorrel'][i % 3]), reason: r, src: 'reunion', lot: 'mannonce' }));
  note(now - 24 * DAY, 'Kaelen', 'ann', last.map(x => [id(x[0]), x[1]]), '', '#annonces-foxhole', 'site', 'mannonce', n - 1);
  // guerre en cours : heures depuis la proposition, officier, d'où, joueurs, médaille, raison
  [[121, 'Sorrel', 'site', ['Orla'], 'facility', ''], [116, 'Sorrel', 'site', ['Hadley'], 'logisticien', '40 convois de bmat vers le front'],
    [101, 'Kaelen', 'discord', ['Dunmore'], 'fieldcanon', 'Au canon à chaque défense'], [77, 'Sorrel', 'site', ['Hadley'], 'builder', 'Le bunker T3 de Mousetrap'], [76, 'Ari', 'site', ['Hadley'], 'builder', ''],
    [53, 'Sorrel', 'site', ['Rourke'], 'artilleur', 'Trois soirs de suite sur la batterie de 150'], [52, 'Kaelen', 'discord', ['Wren'], 'medic', '61 000 points de soin, 74 réanimations'],
    [51, 'Kaelen', 'discord', ['Mira', 'Dunmore', 'Rourke', 'Tobin', 'Wren', 'Cassian'], 'combattant', OP], [50.9, 'Sorrel', 'discord', ['Mira', 'Dunmore', 'Rourke', 'Wren'], 'combattant', ''], [50, 'Ari', 'site', ['Rourke'], 'chefop', 'A mené l’op de samedi'],
    [49, 'Sorrel', 'discord', ['Wren'], 'medic', 'Toujours là pour relever les autres'], [48, 'Ari', 'site', ['Wren'], 'medic', ''],
    [26, 'Ari', 'site', ['Mira'], 'tankiste', 'Six sorties en équipage à Deadlands'], [6, 'Sorrel', 'site', ['Brann'], 'carto', 'Carte du front à jour tous les soirs']].forEach(([h, o, src, to, m, reason], i) => {
    const at = now - h * H, lot = 'mdemo0' + i.toString(36).padStart(2, '0');
    to.forEach(p => M.props.push({ id: ++M.seq, pid: id(p), m, reason, who: id(o), at, src, state: 'wait', war: n, lot, x: '' }));
    note(at, o, 'prop', to.map(id), m, reason, src, lot);
  });
  given(id('Orla'), 'war114', { at: now - 60 * H, war: n, who: id('Ari'), reason: 'Oubliée sur le wiki, présente à Silk Farm', src: 'direct', lot: 'mdon0001' });
  note(now - 60 * H, 'Ari', 'give', [id('Orla')], 'war114', 'Oubliée sur le wiki, présente à Silk Farm', 'site', 'mdon0001');
  note(now - 4 * H, 'Ari', 'off', [id('Dunmore')], 'commando', 'Mauvais joueur, c’était Rourke', 'site', 'moff0001');
  M.log.sort((a, b) => a.at - b.at).forEach((l, i) => { l.id = i + 1; });
  save();
}

const OPEN = ['wait', 'yes', 'no'], open = x => OPEN.includes(x.state);
const me = () => M.people.find(p => p.name === ME);
const str = (v, max) => { const s = String(v ?? '').trim(); if (s.length > max) fail('invalid_text'); return s; };
const int = v => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) fail('invalid_number'); return n; };
const ints = l => { const a = [...new Set((Array.isArray(l) ? l : []).map(int))]; if (!a.length || a.length > MAX_TO) fail('invalid_number'); return a; };
const lotOf = now => 'm' + now.toString(36) + (++M.seq).toString(36);
const bump = () => { M.ver++; save(); };
const row = (now, act, pids, m, reason, src, war, lot) => M.log.push({ id: M.log.reduce((a, l) => Math.max(a, l.id), 0) + 1, at: now, who: me().pid, act, pids, m, reason, src, war, lot, hid: 0 });
const person = p => [p.pid, p.name, p.rank, p.joined, p.here], ph = p => photoDemo(p.name, p.pid);

const ACT = {
  medList(D, p) {
    const v = String(M.ver);
    if (p.v && String(p.v) === v) return { same: true, v };
    const own = pid => M.given.filter(g => g.pid === pid && !g.off).map(g => g.m).join(' ');
    return { v, me: me().pid, people: M.people.map(x => [...person(x), own(x.pid), ph(x)]), props: M.props.filter(open).map(x => [x.id, x.pid, x.m, x.reason, x.who, x.at, x.src, x.state, x.war]), ranks: RANKS, ann: M.ann };
  },
  medFiche(D, p) {
    return { pid: int(p.pid), g: M.given.filter(g => g.pid === Number(p.pid) && !g.off).sort((a, b) => b.gid - a.gid).map(g => [g.gid, g.m, g.at, g.war, g.who, g.reason, g.src]) };
  },
  medLog(D, p) {
    return { n: 300, l: M.log.filter(l => !l.hid && l.id < (p.avant ?? Infinity)).sort((a, b) => b.id - a.id).slice(0, 300).map(l => [l.id, l.at, l.who, l.act, l.pids, l.m, l.reason, l.src, l.war, l.lot]) };
  },
  medProp(D, p, now, war) {
    const to = ints(p.to).filter(i => M.people.some(x => x.pid === i)), ms = [...new Set((p.m || []).map(String))];
    if (!ms.length || ms.length > 12 || !ms.every(m => canGive(D, m))) fail('med_medal');
    if (!to.length) fail('med_nobody');
    const reason = str(p.reason, MAX_REASON), lot = lotOf(now), who = me().pid;
    let again = 0;
    ms.forEach(m => {
      const neufs = [], changes = [];
      to.forEach(pid => {
        if (p.now) { M.given.push({ gid: ++M.seq, pid, m, at: now, war: war.n, who, reason, src: 'direct', lot, off: 0, x: '' }); neufs.push(pid); return; }
        const was = M.props.find(x => x.pid === pid && x.m === m && x.who === who && x.war === war.n && x.state === 'wait');
        if (was) { again++; if (reason && was.reason !== reason) { was.reason = reason; changes.push(pid); } }
        else { M.props.push({ id: ++M.seq, pid, m, reason, who, at: now, src: 'site', state: 'wait', war: war.n, lot, x: '' }); neufs.push(pid); }
      });
      if (changes.length) row(now, 'edit', changes, m, reason, 'site', war.n, lot);
      if (neufs.length) row(now, p.now ? 'give' : 'prop', neufs, m, reason, 'site', war.n, lot);
    });
    bump();
    return { lot, n: to.length * ms.length, again };
  },
  medEdit(D, p, now) {
    const pid = int(p.pid), m = String(p.m), reason = str(p.reason, MAX_REASON), who = me().pid, lot = lotOf(now), l = M.props.filter(x => x.pid === pid && x.m === m && x.war === Number(p.war) && open(x));
    if (!l.length) fail('med_gone');
    const mine = l.find(x => x.who === who);
    if (mine) mine.reason = reason; else M.props.push({ ...l[0], id: ++M.seq, who, reason, at: now, src: 'site', lot, x: '' });
    row(now, mine ? 'edit' : 'prop', [pid], m, reason, 'site', l[0].war, lot);
    bump();
    return { lot };
  },
  medOff(D, p, now) {
    const ids = ints(p.ids), l = M.props.filter(x => ids.includes(x.id) && open(x)), lot = lotOf(now), seen = new Set();
    if (!l.length) fail('med_gone');
    l.forEach(x => { const k = x.pid + ':' + x.m; if (!seen.has(k)) { seen.add(k); row(now, 'off', [x.pid], x.m, '', 'site', x.war, lot); } x.state = 'off'; x.x = lot; });
    bump();
    return { lot };
  },
  medTake(D, p, now) {
    const g = M.given.find(x => x.gid === int(p.gid) && !x.off), lot = lotOf(now);
    if (!g) fail('med_gone');
    row(now, 'take', [g.pid], g.m, '', 'site', g.war, lot);
    g.off = 1; g.x = lot; bump();
    return { lot };
  },
  medUndo(D, p) {
    const lot = String(p.lot);
    let n = 0;
    M.props.forEach(x => { if (x.lot === lot && x.state === 'wait') { x.state = 'off'; x.x = lot; n++; } else if (x.x === lot && x.lot !== lot && x.state === 'off') { x.state = 'wait'; x.x = ''; n++; } });
    M.given.forEach(x => { if (x.lot === lot && !x.off) { x.off = 1; x.x = lot; n++; } else if (x.x === lot && x.lot !== lot) { x.off = 0; x.x = ''; n++; } });
    if (n) { M.log.forEach(l => { if (l.lot === lot) l.hid = 1; }); bump(); }
    return { n };
  },
  medRedo(D, p) {
    const lot = String(p.lot);
    let n = 0;
    M.props.forEach(x => { if (x.x === lot && x.lot === lot && x.state === 'off') { x.state = 'wait'; x.x = ''; n++; } });
    M.given.forEach(x => { if (x.x === lot && x.lot === lot) { x.off = 0; x.x = ''; n++; } });
    if (n) { M.log.forEach(l => { if (l.lot === lot) l.hid = 0; }); bump(); }
    return { n };
  },
  medNote(D, p) {
    const reason = str(p.reason, MAX_REASON);
    M.log.forEach(l => { if (l.lot === p.lot && ['off', 'take'].includes(l.act)) l.reason = reason; });
    bump();
    return { ok: true };
  },
  medVote(D, p, now) {
    const L = (p.list || []).map(x => [int(x[0]), String(x[1])]), v = String(p.v), un = L.length === 1, on = new Set(L.map(x => x[0] + ':' + x[1]));
    if (!OPEN.includes(v) || !L.length || L.length > 500) fail('invalid_text');
    const war = Number(p.war), l = M.props.filter(x => open(x) && x.war === war && on.has(x.pid + ':' + x.m));
    if (!l.length) fail('med_gone');
    if (un) M.log = M.log.filter(x => !(['yes', 'no'].includes(x.act) && x.war === war && x.m === L[0][1] && x.pids.length === 1 && x.pids[0] === L[0][0]));
    if (v !== 'wait') row(now, v, un ? [L[0][0]] : L, un ? L[0][1] : '', '', 'site', war, lotOf(now));
    const n = l.filter(x => x.state !== v).length;
    l.forEach(x => { x.state = v; });
    bump();
    return { n };
  },
  medSalons: () => ({ l: [['1', 'annonces', 'KRGG'], ['2', 'annonces-foxhole', 'FOXHOLE'], ['3', 'discussion', 'FOXHOLE'], ['4', 'facilities', 'FOXHOLE']], ch: M.ch }),
  medVoix() {
    const id = n => M.people.find(p => p.name === n).pid;
    return { l: [['Op 1', ['Mira', 'Dunmore', 'Rourke', 'Tobin', 'Wren', 'Cassian'].map(id)], ['Farm', ['Hadley', 'Orla', 'Brann'].map(id)]] };
  },
  medAnn(D, p, now) {
    const S = ACT.medSalons().l.find(c => c[0] === String(p.ch)), war = Number(p.war), l = M.props.filter(x => x.war === war && x.state === 'yes'), seen = new Map(), lot = lotOf(now);
    if (!S) fail('med_channel');
    if (String(p.v) !== String(M.ver)) fail('med_changed');
    if (!l.length) fail('med_nothing');
    Object.values(p.msg || {}).forEach(x => str(x, MAX_MSG));
    l.forEach(x => { const k = x.pid + ':' + x.m, g = seen.get(k); if (!g) seen.set(k, { gid: ++M.seq, pid: x.pid, m: x.m, at: now, war, who: x.who, reason: x.reason, src: 'reunion', lot, off: 0, x: '' }); else if (!g.reason) g.reason = x.reason; });
    M.given.push(...seen.values());
    M.props.forEach(x => { if (x.war !== war) return; if (x.state === 'yes' || (x.state === 'wait' && seen.has(x.pid + ':' + x.m))) x.state = 'given'; else if (x.state === 'no') x.state = 'ref'; });
    row(now, 'ann', [...seen.values()].map(g => [g.pid, g.m]), '', '#' + S[1], 'site', war, lot);
    M.ch = S[0]; M.ann = { at: now, war, n: seen.size, p: new Set([...seen.values()].map(g => g.pid)).size, name: S[1], who: me().pid, url: '' };
    bump();
    return { n: M.ann.n, p: M.ann.p, url: '' };
  }
};

// a : action, p : ses paramètres, c : { D (data/medailles.json), war (guerre du site) }
export async function mock(a, p, c) {
  seed(c.war);
  if (a === 'medMine') { const x = me(); return wait({ p: [...person(x), '', ph(x)], g: M.given.filter(g => g.pid === x.pid && !g.off).map(g => [g.m, g.at, g.war, g.src]), ranks: RANKS }); }
  if (ME !== 'Ari') fail('forbidden');
  if (!ACT[a]) fail('unknown_action');
  return wait(ACT[a](c.D, p, Date.now(), c.war));
}
