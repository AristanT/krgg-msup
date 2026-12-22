// Banc de test : Apps Script simulé dans Node pour rejouer apps-script/Code.gs (ancien et nouveau) appel par appel.
// Chaque appel s'exécute dans un contexte neuf (comme une exécution Apps Script : variables globales remises à zéro),
// Sheets, propriétés et cache gardés d'un appel à l'autre. Horloge, identifiants et hasard fixés par le banc ; réseau simulé (fetchSync).
import vm from 'node:vm';
import crypto from 'node:crypto';

let NOW = Date.UTC(2026, 11, 16, 1, 0, 0);
export const clock = { get: () => NOW, set: v => { NOW = v; }, add: ms => { NOW += ms; } };

// dates du script : new Date() = horloge du banc ; partagée par tous les contextes (instanceof Date marche d'un appel à l'autre)
export class FakeDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(NOW); }
  static now() { return NOW; }
}

// hasard reproductible : même graine des deux côtés (script et Worker) pour un même appel
export function prng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const norm = v => (typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v); // apostrophe devant : texte (invisible dans la cellule)
// ss.auto (posé par un banc) : comme dans Sheets, un texte écrit dans une cellule qui n'est pas au format texte (@) devient une date (à minuit,
// heure de Paris) ou VRAI/FAUX quand il y ressemble
const day = (d, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(d);
function cell(sh, c, v) {
  if (!sh.ss.auto || sh.fmt[c] === '@' || typeof v !== 'string') return norm(v);
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return [1, 2].map(h => new FakeDate(Date.parse(v) - h * 36e5)).find(d => day(d, 'Europe/Paris') === v && day(d.getTime() - 1, 'Europe/Paris') !== v);
  return /^(true|vrai)$/i.test(v) ? true : /^(false|faux)$/i.test(v) ? false : norm(v);
}

class Range {
  // sh.maxCols (posé par un banc : feuille réduite à la main) : au-delà, erreur comme dans Sheets
  constructor(sh, r, c, nr = 1, nc = 1) {
    if (sh.maxCols && c + nc - 1 > sh.maxCols) throw new Error('Those columns are out of bounds.');
    Object.assign(this, { sh, r, c, nr, nc });
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = this.sh.rows[this.r - 1 + i] || [], o = [];
      for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined || v === null ? '' : v); }
      out.push(o);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error('Range size mismatch');
    vals.forEach((row, i) => {
      const k = this.r - 1 + i;
      while (this.sh.rows.length <= k) this.sh.rows.push([]);
      row.forEach((v, j) => { this.sh.rows[k][this.c - 1 + j] = cell(this.sh, this.c + j, v); });
    });
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  setFontWeight() { return this; }
  setNumberFormat(f) { for (let j = 0; j < this.nc; j++) this.sh.fmt[this.c + j] = f; return this; }   // gardé par colonne
  sort(col) {
    const part = this.sh.rows.slice(this.r - 1, this.r - 1 + this.nr);
    part.sort((a, b) => { const x = a[col - 1], y = b[col - 1]; return x < y ? -1 : x > y ? 1 : 0; });
    this.sh.rows.splice(this.r - 1, this.nr, ...part);
    return this;
  }
}

class Sheet {
  constructor(ss, name) { this.ss = ss; this.name = name; this.rows = []; this.fmt = {}; }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getLastRow() { let n = this.rows.length; while (n > 0 && !(this.rows[n - 1] || []).some(v => v !== '' && v !== undefined && v !== null)) n--; return n; }
  getLastColumn() { let m = 0; this.rows.forEach(r => { for (let j = r.length; j > m; j--) if (r[j - 1] !== '' && r[j - 1] !== undefined && r[j - 1] !== null) { m = j; break; } }); return m; }
  getMaxColumns() { return this.maxCols || Math.max(26, this.getLastColumn()); }   // feuille neuve : 26 colonnes
  getMaxRows() { return Math.max(1000, this.getLastRow()); }                       // et 1000 lignes
  insertColumnsAfter(c, n) { if (this.maxCols) this.maxCols += n; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  appendRow(a) { const n = this.getLastRow(); this.rows.splice(n, this.rows.length - n, a.map((v, j) => cell(this, j + 1, v))); return this; }
  deleteRow(r) { this.rows.splice(r - 1, 1); }
  deleteRows(r, n) { this.rows.splice(r - 1, n); }
  insertColumnBefore(c) { this.rows.forEach(r => { while (r.length < c - 1) r.push(''); r.splice(c - 1, 0, ''); }); }
  deleteColumns(c, n) { this.rows.forEach(r => r.splice(c - 1, n)); }
  setFrozenRows() {} setFrozenColumns() {}
  copyTo(ss) { const s = new Sheet(ss, 'Copie de ' + this.name); s.rows = this.rows.map(r => r.slice()); ss.sheets.push(s); return s; }
}

class Spreadsheet {
  constructor(id, name) { this.id = id; this.name = name; this.sheets = [new Sheet(this, 'Feuille 1')]; }
  getId() { return this.id; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(this, n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  copy(name) { const c = new Spreadsheet('copy' + Math.random().toString(36).slice(2), name); c.sheets = this.sheets.map(s => { const t = new Sheet(c, s.name); t.rows = s.rows.map(r => r.slice()); return t; }); return c; }
}

// onLock(S) : appelé quand le script attend le verrou (waitLock), pour simuler ce qui se passe pendant l'attente
// slides : service Google Slides API ajouté (cartes du message Discord des MSUP), sinon absent comme sans le service
// S.docBusy : verrou du document pris par une autre exécution (tryLock refusé) ; S.triggers : déclencheurs (noms des fonctions)
// S.pcalls : appels aux propriétés du script (« get CLÉ », « set CLÉ », « del CLÉ », « all »), que Google compte par jour ; S.slides.reqs :
// dernières demandes de dessin envoyées à Slides
export function gas(code, { fetchSync, label = 'gas', onLock, slides = false } = {}) {
  const S = { books: new Map(), props: new Map(), cache: new Map(), uuid: 0, logs: [], pushes: [], triggers: [], docBusy: false, pcalls: [],
    slides: { pres: new Map(), batch: 0, thumbs: 0, reqs: [] } };
  const main = new Spreadsheet('MAIN', 'KRGG HOME');
  S.books.set(main.id, main);
  let seq = 0;
  const sha = (alg, s) => [...crypto.createHash(alg).update(Buffer.isBuffer(s) ? s : Buffer.from(String(s), 'utf8')).digest()].map(b => (b > 127 ? b - 256 : b));
  const b64 = (v, safe) => { const buf = Array.isArray(v) ? Buffer.from(v.map(b => b & 255)) : Buffer.from(String(v), 'utf8'); const s = buf.toString('base64'); return safe ? s.replace(/\+/g, '-').replace(/\//g, '_') : s; };
  const pad = n => String(n).padStart(2, '0');
  const G = {
    SpreadsheetApp: {
      openById: id => { const b = S.books.get(id); if (!b) throw new Error('Spreadsheet introuvable : ' + id); return b; },
      getActiveSpreadsheet: () => main,
      create: name => { const b = new Spreadsheet('SS' + (++seq), name); S.books.set(b.id, b); return b; },
      flush: () => {}
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => { S.pcalls.push('get ' + k); return S.props.has(k) ? S.props.get(k) : null; },
      setProperty: (k, v) => { S.pcalls.push('set ' + k); S.props.set(k, String(v)); },
      deleteProperty: k => { S.pcalls.push('del ' + k); S.props.delete(k); },
      getProperties: () => { S.pcalls.push('all'); return Object.fromEntries(S.props); }
    }) },
    CacheService: { getScriptCache: () => {
      const get = k => { const e = S.cache.get(k); if (!e) return null; if (e.exp < NOW) { S.cache.delete(k); return null; } return e.v; };
      return {
        get, getAll: ks => { const o = {}; ks.forEach(k => { const v = get(k); if (v !== null) o[k] = v; }); return o; },
        put: (k, v, t = 600) => { S.cache.set(k, { v: String(v), exp: NOW + t * 1000 }); },
        putAll: (o, t = 600) => { Object.keys(o).forEach(k => S.cache.set(k, { v: String(o[k]), exp: NOW + t * 1000 })); },
        remove: k => { S.cache.delete(k); }, removeAll: ks => { ks.forEach(k => S.cache.delete(k)); }
      };
    } },
    LockService: { getScriptLock: () => ({ waitLock() { if (onLock) onLock(S); }, tryLock: () => true, releaseLock() {}, hasLock: () => true }),
      getDocumentLock: () => ({ waitLock() { if (S.docBusy) throw new Error('Lock timeout'); }, tryLock: () => !S.docBusy, releaseLock() {}, hasLock: () => !S.docBusy }) },
    ScriptApp: {
      getProjectTriggers: () => S.triggers.map(h => ({ getHandlerFunction: () => h, h })),
      deleteTrigger: t => { const i = S.triggers.indexOf(t.h); if (i >= 0) S.triggers.splice(i, 1); },
      newTrigger: h => { const b = { timeBased: () => b, everyMinutes: () => b, everyHours: () => b, after: () => b, create: () => { S.triggers.push(h); return { getHandlerFunction: () => h, h }; } }; return b; }
    },
    Utilities: {
      getUuid: () => { const h = (++S.uuid).toString(16).padStart(12, '0'); return `0000${label.length}000-0000-4000-8000-${h}`; },
      DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => sha(alg, s),
      base64Encode: v => b64(v), base64EncodeWebSafe: v => b64(v, true),
      formatDate: (d, tz, f) => { if (f === 'yyyy-MM-dd') return day(d.getTime(), tz); const x = new Date(d.getTime()); if (f !== 'yyyy-MM-dd HH:mm') throw new Error('format ' + f); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())} ${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`; },
      sleep: () => {}
    },
    UrlFetchApp: { fetch: (url, o = {}) => {
      const r = fetchSync(url, o, S);
      if (!r) throw new Error('Address unavailable: ' + url);
      const text = () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
      const blob = { n: '', getAs() { return this; }, setName(n) { this.n = n; return this; }, getName() { return this.n; }, getBytes: () => [...Buffer.from(text())] };
      return { getResponseCode: () => r.code || 200, getContentText: text, getBlob: () => blob };
    } },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; }, getContent() { return this.s; } }), MimeType: { JSON: 'json' } },
    Logger: { log: m => S.logs.push(String(m)) },
    console: { log: m => S.logs.push(String(m)), warn: m => S.logs.push('W ' + m), error: m => S.logs.push('E ' + m), info: () => {} },
    Session: { getActiveUser: () => ({ getEmail: () => '' }) }
  };
  const opt = ['stockSetup', 'logiCle', 'exportLogistique', 'logiRetour', 'botSetup', 'discordSetup', 'discordStop', 'discordSync', 'evenementsSync'].map(n => `${n}: typeof ${n} === "function" ? ${n} : null`).join(', ');
  // Google Slides API simulé : présentations (diapositives), mises à jour et vignettes comptées
  const page = S.slides.page = { width: { magnitude: 720, unit: 'PT' }, height: { magnitude: 405, unit: 'PT' } };
  const SL = { Presentations: {
    get: id => { const p = S.slides.pres.get(id); if (!p) throw new Error('Requested entity was not found.'); return { presentationId: id, pageSize: page, slides: p.slides.map(o => ({ objectId: o })) }; },
    create: () => { const id = 'PRES' + (++seq); S.slides.pres.set(id, { slides: [] }); return { presentationId: id, pageSize: page, slides: [] }; },
    batchUpdate: (req, id) => {
      S.slides.batch++;
      S.slides.reqs = req.requests;
      const p = S.slides.pres.get(id);
      req.requests.forEach(r => { if (r.createSlide) p.slides.push(r.createSlide.objectId); if (r.deleteObject) p.slides = p.slides.filter(o => o !== r.deleteObject.objectId); });
      return {};
    },
    Pages: { getThumbnail: (id, sid) => { S.slides.thumbs++; return { contentUrl: 'https://lh3.googleusercontent.com/vignette/' + sid }; } }
  } };
  const script = new vm.Script(code + `\n;({ doGet, doPost, setup, viderCache, ${opt} })`, { filename: label + '/Code.gs' });
  function context(rand) {
    const ctx = { ...G, ...(slides ? { Slides: SL } : {}), Date: FakeDate, Math: Object.assign(Object.create(Math), { random: rand }), JSON, String, Number, Object, Array, RegExp, Error, isFinite, parseInt, parseFloat, Infinity, NaN, Set, Map };
    vm.createContext(ctx);
    return script.runInContext(ctx);
  }
  return {
    S, main,
    // appel du site (ou du Worker) : réponse { ok, data } ou { ok: false, error }, comme doPost
    call(req, seed = 1) {
      const fns = context(prng(seed));
      const out = fns.doPost({ postData: { contents: JSON.stringify(req) } });
      return JSON.parse(out.getContent());
    },
    // GET sur l'adresse du script publié (doGet) ; p : paramètres de l'adresse
    get(seed = 1, p = {}) { const fns = context(prng(seed)); return JSON.parse(fns.doGet({ parameter: p }).getContent()); },
    run(name, seed = 1, arg) { const fns = context(prng(seed)); return fns[name](arg); },
    has(name) { return !!context(prng(1))[name]; }   // fonction présente dans ce script
  };
}
