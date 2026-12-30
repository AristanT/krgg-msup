// Banc du mot du jour (22 décembre 2026) : mots et classement dans le Google Sheet.
// A = ancien Code.gs (commit 981cd33), B = nouveau Code.gs, même scénario, même horloge, même hasard.
//  1) actions communes (carte, guerre, comptes, tech, évènements) : réponses identiques ;
//  2) onglet Mots (B) : rempli une fois avec data/mots.json (jours déjà joués inchangés, suite au hasard), mot changé, effacé ou en double à la main,
//     fin de la liste, changement de jour à minuit heure de Paris, été comme hiver ;
//  3) parties et classement (B) : droits, contrôles, une partie par jour et par mode, classement refusé tant que la partie n'est pas finie,
//     jour, semaine et total recalculés à part et comparés, membre bloqué, fin de guerre, cache ;
//  4) classement de la veille demandé par le Worker pour l'annonce Discord de midi (motVeille) : clé, mots, classement comparé chaque jour.
// Lancer : node worker/test/mot.mjs   (Node 22, sans réseau)
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { clock, prng } from './gas.mjs';
import { USERS, ROOT, MOTS, KEY, makeGoogle, freshen, diff, sansGm, codeNew } from './common.mjs';

const OLD = process.env.OLD_GS ? fs.readFileSync(process.env.OLD_GS, 'utf8') : execSync('git show 981cd33:apps-script/Code.gs', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
let SEED = 900, OK = 0, BAD = 0;
const eq = (a, b, m) => { const d = diff(a, b); if (d.length) { BAD++; console.log('✗ ' + m + ' : ' + d.slice(0, 4).join(' | ')); } else OK++; };
const vrai = (x, m) => eq(!!x, true, m);
const JOUR = 864e5, DEBUT = Date.parse(MOTS.debut) / JOUR, MODES = ['foxhole', 'normal'];
const paris = (j, h = 12) => clock.set((DEBUT + j) * JOUR + (h - 1) * 36e5);   // jour j du jeu, h heures à Paris (heure d'hiver)
const call = (G, u, action, p = {}) => { const r = G.call({ action, session: USERS[u] ? USERS[u][0] : u, ...p }, ++SEED); return r.ok ? r.data : r.error; };
const neuf = (code, label) => { const G = makeGoogle(code, label, false); G.main.auto = true; return G; };
const feuille = (G, n) => G.main.getSheetByName(n);
const texte = j => new Date(j * JOUR).toISOString().slice(0, 10);
const jourDe = v => Math.floor((v.getTime() + 12 * 36e5) / JOUR);

/* ---------- 1) actions communes ---------- */
{
  paris(0, 14);
  const A = neuf(OLD, 'A'), B = neuf(codeNew(), 'B'), H = 'DeadlandsHex';
  const pas = (u, a, p) => { clock.add(6e4); const s = ++SEED, q = { action: a, session: USERS[u] ? USERS[u][0] : u, ...p }, x = A.call(q, s), y = B.call(q, s); eq(sansGm(y), x, `commun ${a} (${u})`); return x.data; };
  const st = pas('vosk', 'create', { type: 'tunnel', name: 'Tunnel du pont', note: '', region: 'Deadlands', x: 5000, y: 4000, msup: 300, conso: 20, range: 60 });
  vrai(st && st.id, 'structure créée');
  for (const [u, a, p] of [['ari', 'boot'], ['mira', 'me'], ['vosk', 'list'], ['mira', 'update', { id: st.id, msup: 500 }], ['vosk', 'move', { id: st.id, x: 5010, y: 4010, region: 'Deadlands' }],
    ['vosk', 'edit', { id: st.id, name: 'Tunnel du lac', note: 'ouest', range: 80 }], ['kae', 'history'], ['ari', 'users'], ['vosk', 'users'], ['mira', 'techSave', { tree: 'armes', tier: 2, pct: 40, done: 27, total: 68 }],
    ['vosk', 'techList'], ['mira', 'eventSave', { title: 'Op du soir', kind: 'op', start: clock.get() + 864e5, end: 0, place: '', link: '', text: '' }], ['ari', 'eventList'], ['ari', 'setFaction', { faction: 'C' }],
    ['ari', 'pointCreate', { kind: 'reserve', name: 'Usine', note: '', region: 'Deadlands', x: 5100, y: 4100 }], ['rec', 'list'], ['ban', 'boot'], ['x', 'list'], ['vosk', 'zzz'], ['ari', 'zzz'], ['vosk', 'botFocus'],
    ['vosk', 'delete', { id: st.id }], ['ari', 'warEnd'], ['ari', 'warStart', { n: 144, faction: 'W' }], ['ari', 'boot'], ['mira', 'logout'], ['mira', 'list']]) pas(u, a, p);
  // ancien script : le site reçoit forbidden (membre) ou unknown_action (admin) et garde ses mots, sans classement
  eq([call(A, 'vosk', 'motJour'), call(A, 'ari', 'motJour')], ['forbidden', 'unknown_action'], 'ancien script : mot du jour refusé');
  const g = B.get(), h = A.get(); eq([g.data, g.sec], [h.data, h.sec], 'GET : même réponse, plus mot');
  eq(B.get().mot, 2, 'GET : version du mot du jour');
}

/* ---------- 2) onglet Mots ---------- */
const lignes = G => feuille(G, 'Mots').rows.slice(1);
for (const k of [0, 3, 400]) {
  paris(k, 9);
  const B = neuf(codeNew(), 'B'), n = B.get(1, { mots: 1 }).mots, L = lignes(B), T = L.slice();
  eq(n, 506, `jour ${k} : 506 jours`); eq(L.length, 506, `jour ${k} : une ligne par jour`);
  vrai(L.every((r, i) => jourDe(r[0]) === DEBUT + i && r.length === 9), `jour ${k} : un jour par ligne, sans trou`);
  vrai(L.every(r => r.slice(1).every(x => typeof x === 'string' && x)), `jour ${k} : huit textes par ligne`);
  const F = L.map(r => r.slice(1, 5)), N = L.map(r => r.slice(5, 9)), tri = a => a.map(x => x.join('|')).sort();
  eq(F.slice(0, Math.min(k + 1, 268)), MOTS.foxhole.slice(0, k + 1), `jour ${k} : mots Foxhole déjà joués inchangés`);
  eq(N.slice(0, k + 1), MOTS.normal.slice(0, k + 1), `jour ${k} : mots Normal déjà joués inchangés`);
  eq(tri(N), tri(MOTS.normal), `jour ${k} : chaque mot Normal une fois`);
  eq(tri(F.slice(0, 268)), tri(MOTS.foxhole), `jour ${k} : chaque mot Foxhole une fois sur le premier tour`);
  if (k < 200) vrai(N.slice(k + 1).filter((w, i) => w[0] === MOTS.normal[k + 1 + i][0]).length < 12, `jour ${k} : suite mélangée`);
  const vu = {}; let min = 1e9; F.forEach((w, i) => { if (vu[w[0]] !== undefined) min = Math.min(min, i - vu[w[0]]); vu[w[0]] = i; });
  vrai(min >= 134, `jour ${k} : un mot Foxhole ne revient pas avant 134 jours (${min})`);
  B.get(1, { mots: 1 }); call(B, 'vosk', 'motJour'); eq(lignes(B), T, `jour ${k} : rempli une seule fois`);
}
{
  // liste du site injoignable : erreur, rien d'écrit, nouvel essai ensuite
  paris(0); let coupe = true; const B = makeGoogle(codeNew(), 'B', false, { fetch: u => coupe ? null : u.endsWith('data/mots.json') ? { code: 200, body: MOTS } : null });
  vrai(typeof call(B, 'vosk', 'motJour') === 'string', 'liste injoignable : erreur'); eq(lignes(B).length, 0, 'liste injoignable : onglet vide');
  coupe = false; eq(call(B, 'vosk', 'motJour').w, { foxhole: MOTS.foxhole[0], normal: MOTS.normal[0] }, 'nouvel essai : rempli');
}
{
  paris(5); const B = neuf(codeNew(), 'B'), J = () => call(B, 'mira', 'motJour');
  let r = J(); eq(r, { day: DEBUT + 5, w: { foxhole: MOTS.foxhole[5], normal: MOTS.normal[5] }, mine: { foxhole: null, normal: null }, s: { foxhole: null, normal: null } }, 'mots du jour');
  // changé à la main : pris en compte tout de suite (onEdit vide le cache), espaces retirés
  const L = feuille(B, 'Mots').rows; L[6].splice(1, 4, ' char ', 'tank', '坦克', 'tǎnkè'); B.run('viderCache'); eq(J().w.foxhole, ['char', 'tank', '坦克', 'tǎnkè'], 'mot changé à la main');
  // sans chinois : pas de mot dans cette langue ; sans français ni anglais : un mot de la liste
  L[6].splice(3, 2, '', ''); L[6].splice(5, 4, '', '', '', ''); B.run('viderCache'); r = J(); eq(r.w.foxhole, ['char', 'tank', '', ''], 'case chinoise vide'); vrai(r.w.normal[0] && r.w.normal[1], 'mode vide : un autre mot');
  eq(J().w, r.w, 'mode vide : toujours le même mot ce jour-là');
  L.splice(6, 1); B.run('viderCache'); vrai(J().w.foxhole[0], 'ligne supprimée : un mot quand même');
  // date écrite à la main, en texte ; en double : la première
  L.push(['27/12/2026', 'obus', 'shell', '炮弹', 'pàodàn', 'lune', 'moon', '月亮', 'yuèliang'], ['2026-12-27', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x']); B.run('viderCache'); eq(J().w, { foxhole: L.at(-2).slice(1, 5), normal: L.at(-2).slice(5) }, 'date en texte, première ligne du jour');
}
{
  // minuit à Paris, hiver puis été ; cache rempli juste avant minuit ; fin de la liste
  const B = neuf(codeNew(), 'B'); clock.set(Date.parse('2026-12-23T22:59:30Z')); let r = call(B, 'mira', 'motJour'); eq(r.day, DEBUT + 1, 'hiver, 23 h 59 à Paris');
  clock.add(6e4); const s = call(B, 'mira', 'motJour'); eq(s.day, DEBUT + 2, 'hiver, minuit passé'); eq(s.w.normal, lignes(B)[2].slice(5), 'mot du nouveau jour, cache de la veille');
  for (const [t, d] of [['2027-06-30T21:59:00Z', '2027-06-30'], ['2027-06-30T22:01:00Z', '2027-07-01'], ['2027-03-28T00:30:00Z', '2027-03-28'], ['2027-10-31T23:30:00Z', '2027-11-01'], ['2028-05-10T10:00:00Z', '2028-05-10'], ['2028-05-11T10:00:00Z', '2028-05-11'], ['2029-01-01T10:00:00Z', '2029-01-01']]) {
    clock.set(Date.parse(t)); B.S.props.forEach((v, k) => { if (k.startsWith('s_')) B.S.props.set(k, JSON.stringify({ ...JSON.parse(v), x: clock.get() + 864e5 })); }); freshen(B);
    r = call(B, 'mira', 'motJour'); eq(texte(r.day), d, 'jour de Paris ' + t); const l = lignes(B)[r.day - DEBUT];
    if (l) eq(r.w, { foxhole: l.slice(1, 5), normal: l.slice(5) }, 'ligne du ' + d); else vrai(r.w.foxhole[0] && r.w.normal[0], 'liste finie : elle recommence ' + d);
  }
}

/* ---------- 3) parties et classement ---------- */
{
  paris(6, 20);   // lundi 28 décembre 2026
  const B = neuf(codeNew(), 'B'), J = () => call(B, 'vosk', 'motJour').day;
  eq(new Date(J() * JOUR).getUTCDay(), 1, 'un lundi');
  const essais = (n, ok = true, l = 5) => Array.from({ length: n }, (_, i) => (ok && i === n - 1 ? 'trouve' : 'abcdef' + 'ghijkl'[i]).slice(0, l).padEnd(l, 'xyz'[i % 3]));
  const fin = (u, n, ok = true, p = {}) => call(B, u, 'motFin', { mode: 'foxhole', day: J(), lg: 'fr', g: essais(n, ok), ok, ...p });
  // droits et contrôles
  // compte sans accès à Foxhole : mode Normal seulement (30/12/2026)
  eq(Object.keys(call(B, 'rec', 'motJour').w), ['normal'], 'sans accès à Foxhole : mode Normal seulement');
  for (const a of ['motFin', 'motVoir']) eq(call(B, 'rec', a, { mode: 'foxhole', day: DEBUT, lg: 'fr', g: ['abri'], ok: true }), 'forbidden', 'sans accès à Foxhole, mode Foxhole : ' + a);
  for (const a of ['motJour', 'motFin', 'motVoir']) eq([call(B, 'ban', a), call(B, 'x', a)], ['blocked', 'auth'], 'droits ' + a);
  eq(call(B, 'vosk', 'motTruc'), 'unknown_action', 'action inconnue');
  const d0 = J();
  for (const [p, e, m] of [[{ mode: 'dur' }, 'invalid_text', 'mode'], [{ day: d0 + 1 }, 'invalid_number', 'demain'], [{ day: d0 - 2 }, 'invalid_number', 'avant-hier'], [{ day: 'x' }, 'invalid_number', 'jour'], [{ lg: 'de' }, 'invalid_text', 'langue'],
    [{ g: 'abc' }, 'invalid_text', 'essais'], [{ g: [] }, 'invalid_text', 'sans essai'], [{ g: essais(7) }, 'invalid_text', '7 essais'], [{ g: ['abcde', 'abcd'] }, 'invalid_text', 'longueurs'], [{ g: ['=A1+2'] }, 'invalid_text', 'formule'], [{ g: [12345] }, 'invalid_text', 'nombre'], [{ g: essais(3, false), ok: false }, 'invalid_text', 'ratée en 3 essais']]) eq(fin('vosk', 2, true, p), e, 'contrôle ' + m);
  eq(feuille(B, 'MotsScores').getLastRow(), 1, 'rien d’écrit');
}
{
  paris(6, 20);
  const B = neuf(codeNew(), 'B'), us = feuille(B, 'Utilisateurs'), R = prng(7), base = us.rows.slice(1, 5);
  // 12 membres de plus
  for (let i = 0; i < 12; i++) { const r = base[2].slice(); r[0] = 'd:20' + String(i).padStart(2, '0'); r[1] = 'Membre ' + String.fromCharCode(65 + i); us.rows.push(r); USERS['m' + i] = [('c0de'.repeat(15) + String(50 + i).padStart(4, '0')), r[0], r[1], 'member']; }
  const sessions = () => { Object.values(USERS).forEach(([s, k]) => { if (!k.includes('@')) B.S.props.set('s_' + s, JSON.stringify({ e: k, x: clock.get() + 30 * 864e5 })); }); freshen(B); };
  const tous = ['ari', 'kae', 'vosk', 'mira', ...Array.from({ length: 12 }, (_, i) => 'm' + i)], P = [];   // P : parties envoyées, pour recalculer à part
  const attendu = (u, m, d, exclus = [], moi = k => (k === u ? 1 : 0)) => {
    const nom = k => USERS[k][2], Q = P.filter(x => x.m === m && !exclus.includes(x.u)), lundi = d - (d + 3) % 7;
    const pts = L => Object.entries(L.reduce((o, x) => { (o[x.u] ||= [0, 0])[0] += x.ok ? 7 - x.n : 0; if (x.ok) o[x.u][1]++; return o; }, {})).map(([k, [a, b]]) => [nom(k), a, b, moi(k)]).sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].toLowerCase().localeCompare(b[0].toLowerCase()));
    return { d: Q.filter(x => x.d === d).sort((a, b) => (a.ok ? a.n : 9) - (b.ok ? b.n : 9) || a.at - b.at).map(x => [nom(x.u), x.l, x.ok ? x.n : 0, moi(x.u)]), w: pts(Q.filter(x => x.d >= lundi && x.d <= lundi + 6)), t: pts(Q) };
  };
  // statistiques comme les calcule le site (noter dans js/mot.js)
  const stats = (u, m) => P.filter(x => x.u === u && x.m === m).sort((a, b) => a.d - b.d).reduce((s, x) => { s.p++; if (x.ok) { s.g++; s.h[x.n - 1]++; s.s = s.v === x.d - 1 ? s.s + 1 : 1; s.v = x.d; s.r = Math.max(s.r, s.s); } else s.s = 0; return s; }, { p: 0, g: 0, s: 0, r: 0, h: [0, 0, 0, 0, 0, 0], v: 0 });
  // annonce de midi : la veille, clé du compte à la place de « moi », 10 premiers de la semaine et du total
  B.S.props.set('LOGI_KEY', KEY);
  const veille = (e = [], q = { key: KEY }) => { const r = B.call({ action: 'motVeille', ...q }, ++SEED); return r.ok ? r.data : r.error; };
  const annonce = (d, e = []) => ({ day: texte(d), m: Object.fromEntries(MODES.map((m, i) => { const a = attendu('', m, d, e, k => USERS[k][1]); return [m, { w: lignes(B)[d - DEBUT].slice(1 + i * 4, 5 + i * 4), d: a.d, s: a.w.slice(0, 10), t: a.t.slice(0, 10) }]; })) });
  let parties = 0, plus10 = 0;
  for (let j = 6; j < 40; j++) {
    paris(j, 8); sessions(); const d = DEBUT + j;
    if (j > 6) { const r = veille(), a = annonce(d - 1); eq(r, a, `annonce du jour ${j}`); if (a.m.foxhole.s.length === 10) plus10++; }
    for (const m of MODES) for (const u of tous) {
      if (R() < 0.35) { if (R() < 0.1) eq(call(B, u, 'motVoir', { mode: m, day: d }).d, undefined, 'classement caché'); continue; }
      const ok = R() < 0.88, n = ok ? 1 + Math.floor(R() * 6) : 6, l = ['fr', 'en', 'zh'][Math.floor(R() * 3)], g = Array.from({ length: n }, (_, i) => 'abcdef'.slice(0, 4) + 'ghijkl'[i]);
      clock.add(6e4 * (1 + Math.floor(R() * 5)));
      const r = call(B, u, 'motFin', { mode: m, day: d, lg: l, g, ok }); parties++;
      P.push({ u, m, d, l, n, ok, at: clock.get() });
      if (R() < 0.3) { const a = attendu(u, m, d); eq({ d: r.d, w: r.w, t: r.t }, a, `classement jour ${j} ${m} ${u}`); eq(r.mine, { l, g, f: ok ? 1 : 2 }, 'partie rendue'); eq(r.s, stats(u, m), `statistiques ${u}`); }
      // deuxième envoi (autre appareil) : la première partie reste
      if (R() < 0.1) { const z = call(B, u, 'motFin', { mode: m, day: d, lg: 'en', g: ['zzzzz'], ok: true }); eq(z.mine, { l, g, f: ok ? 1 : 2 }, 'première partie gardée'); }
    }
  }
  const S = feuille(B, 'MotsScores'), d = DEBUT + 39;
  vrai(plus10 > 20, 'annonce : semaine coupée à 10'); eq(veille(), annonce(d - 1), 'annonce : parties du jour même à part');
  eq(S.getLastRow() - 1, parties, 'une ligne par partie'); vrai(S.rows.slice(1).every(r => typeof r[4] === 'string' && typeof r[8] === 'string' && r[7] === (r[7] && 7 - r[6])), 'lignes : jour et mots en texte, points');
  // lecture seule, cache rempli puis relu : mêmes réponses
  for (const m of MODES) for (const u of tous) { const x = P.find(p => p.u === u && p.m === m && p.d === d), r = call(B, u, 'motVoir', { mode: m, day: d }), v = call(B, u, 'motVoir', { mode: m, day: d }); eq(v, r, 'relu dans le cache'); if (x) eq({ d: r.d, w: r.w, t: r.t }, attendu(u, m, d), `motVoir ${u} ${m}`); else eq([r.mine, r.d, r.w, r.t], [null, undefined, undefined, undefined], `pas fini : rien pour ${u} ${m}`); }
  const u1 = tous.find(u => P.some(p => p.u === u && p.m === 'foxhole' && p.d === d) && P.some(p => p.u === u && p.m === 'foxhole' && p.d === d - 1)), voir = (j = d) => call(B, u1, 'motVoir', { mode: 'foxhole', day: j });
  const j1 = call(B, u1, 'motJour'); eq(j1.mine.foxhole.g, voir().mine.g, 'motJour : partie finie sur un autre appareil'); eq(j1.s.foxhole, stats(u1, 'foxhole'), 'motJour : statistiques');
  // la veille, après minuit : semaine de la veille
  eq(voir(d - 1).d, attendu(u1, 'foxhole', d - 1).d, 'classement de la veille'); eq(call(B, u1, 'motVoir', { mode: 'foxhole', day: d - 2 }), 'invalid_number', 'plus vieux : refusé');
  // ligne ajoutée à la main pour le même jour : ignorée ; ligne supprimée : retirée du classement
  const T = attendu(u1, 'foxhole', d), l = S.rows.find(r => r[1] === USERS[u1][1] && r[3] === 'foxhole' && r[4] === texte(d)); S.rows.push([new Date(clock.get() + 1e6), l[1], l[2], 'foxhole', l[4], 'fr', 1, 6, 'abcde']); B.run('viderCache'); eq(voir().t, T.t, 'doublon ignoré'); S.rows.pop();
  const autre = P.find(p => p.d === d && p.m === 'foxhole' && p.u !== u1), i = S.rows.findIndex(r => r[1] === USERS[autre.u][1] && r[3] === 'foxhole' && r[4] === texte(d)); S.rows.splice(i, 1); P.splice(P.indexOf(autre), 1); B.run('viderCache'); eq(voir().d, attendu(u1, 'foxhole', d).d, 'ligne supprimée');
  // membre bloqué : plus classé ; pseudo changé : nouveau nom
  const v = tous.find(u => u.startsWith('m') && u !== 'mira' && u !== u1), lv = us.rows.find(r => r[0] === USERS[v][1]); lv[2] = 'blocked'; B.run('viderCache'); eq(voir().t, attendu(u1, 'foxhole', d, [v]).t, 'membre bloqué : retiré'); eq(veille(), annonce(d - 1, [v]), 'annonce : membre bloqué retiré'); lv[2] = 'member'; lv[1] = USERS[v][2] = 'Zoé'; B.run('viderCache'); eq(voir().t, attendu(u1, 'foxhole', d).t, 'nouveau pseudo');
  // fin de guerre : rien ne change
  const n = S.getLastRow(), m = lignes(B).length; call(B, 'ari', 'warEnd'); eq([S.getLastRow(), lignes(B).length], [n, m], 'fin de guerre : onglets gardés'); eq(voir().t, attendu(u1, 'foxhole', d).t, 'fin de guerre : même classement'); eq(veille(), annonce(d - 1), 'fin de guerre : même annonce');
  // jour sans partie : listes du jour vides, semaine et total gardés
  paris(41, 12); sessions(); const z = veille(); eq([z.day, z.m.foxhole.d, z.m.normal.d], [texte(DEBUT + 40), [], []], 'annonce : personne la veille'); eq(z.m.normal.t, annonce(DEBUT + 40).m.normal.t, 'annonce : total gardé');
}

/* ---------- 4) annonce Discord : clé et jour ---------- */
{
  paris(6, 12);
  const sans = neuf(codeNew(), 'B'), B = neuf(codeNew(), 'B'), A = neuf(OLD, 'A'), v = (G, q) => { const r = G.call({ action: 'motVeille', ...q }, ++SEED); return r.ok ? r.data : r.error; };
  B.S.props.set('LOGI_KEY', KEY); A.S.props.set('LOGI_KEY', KEY);
  // sans clé enregistrée, sans clé, mauvaise clé, session d'un admin : refusé ; ancien script : auth (le Worker se tait)
  eq([v(sans, { key: '' }), v(sans, { key: KEY }), v(sans, {}), v(B, {}), v(B, { key: '' }), v(B, { key: KEY + 'x' }), v(B, { session: USERS.ari[0] })], Array(7).fill('forbidden'), 'annonce : clé');
  eq(v(A, { key: KEY }), 'auth', 'annonce : ancien script');
  eq(feuille(sans, 'Mots').getLastRow(), 1, 'annonce refusée : rien d’écrit');
  // jour de Paris, hiver et été, midi et changement de jour ; veille du premier jour : aucune partie
  for (const [t, d] of [['2026-12-23T11:00:00Z', '2026-12-22'], ['2026-12-23T22:59:00Z', '2026-12-22'], ['2026-12-23T23:00:00Z', '2026-12-23'], ['2027-07-01T10:00:00Z', '2027-06-30'], ['2027-07-01T22:00:00Z', '2027-07-01'], ['2027-03-29T10:00:00Z', '2027-03-28'], ['2027-11-01T11:00:00Z', '2027-10-31']]) {
    clock.set(Date.parse(t)); B.S.cache.clear(); const r = v(B, { key: KEY }), l = lignes(B)[Date.parse(d) / JOUR - DEBUT];
    eq(r, { day: d, m: { foxhole: { w: l.slice(1, 5), d: [], s: [], t: [] }, normal: { w: l.slice(5), d: [], s: [], t: [] } } }, 'annonce : veille de ' + t);
  }
  clock.set(Date.parse('2026-12-22T11:00:00Z')); B.S.cache.clear(); eq(v(B, { key: KEY }).m.foxhole.d, [], 'annonce : premier jour du jeu, personne la veille');
}
{
  // même membre, deux appareils qui finissent en même temps : l'autre ligne arrive pendant l'attente du verrou
  paris(8, 21); let B, autre = false; B = makeGoogle(codeNew(), 'B', false, { onLock: S => { if (!autre) return; autre = false; S.books.get('MAIN').getSheetByName('MotsScores').appendRow([new Date(clock.get()), USERS.vosk[1], 'Vosk', 'normal', texte(DEBUT + 8), 'en', 3, 4, 'aaaa bbbb cccc']); S.cache.clear(); } });
  call(B, 'mira', 'motFin', { mode: 'normal', day: DEBUT + 8, lg: 'fr', g: ['plage'], ok: true }); autre = true;
  const r = call(B, 'vosk', 'motFin', { mode: 'normal', day: DEBUT + 8, lg: 'fr', g: ['abcde', 'plage'], ok: true }); eq(r.mine, { l: 'en', g: ['aaaa', 'bbbb', 'cccc'], f: 1 }, 'deux appareils : la première partie reçue'); eq(feuille(B, 'MotsScores').getLastRow(), 3, 'deux appareils : une seule ligne');
}
console.log(`${OK} vérifications bonnes, ${BAD} écart(s)`);
process.exit(BAD ? 1 : 0);
