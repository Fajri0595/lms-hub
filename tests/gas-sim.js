/* Simulator Google Apps Script (Node): memuat semua .gs backend ke satu konteks vm.
   Meniru batas nyata: sel Sheets maks 50.000 karakter, CacheService 100 KB/nilai, LockService tidak reentrant,
   kolom berformat teks '@' menyimpan string, UrlFetchApp/MailApp tiruan. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function makeEnv(opts = {}) {
  const calls = { fetch: [], mail: [], logs: [] };
  const store = { csv: opts.csv || {}, props: Object.assign({}, opts.props || {}), cache: new Map(), sheets: new Map(), files: new Map() };
  let lockHeld = false;
  const now = () => (opts.now ? opts.now() : Date.now());

  /* ---------- Sheets ---------- */
  class Range {
    constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
    getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j)); o.push(row); } return o; }
    getValue() { return this.sh.cell(this.r, this.c); }
    setValues(v) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, v[i][j]); return this; }
    setNumberFormat(f) { if (f === '@') for (let j = 0; j < this.nc; j++) this.sh.textCols.add(this.c + j); return this; }
    setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; } setNote() { return this; }
  }
  class Sheet {
    constructor(name) { this.name = name; this.data = []; this.textCols = new Set(); this.frozen = 0; this.maxRows = 1000; }
    cell(r, c) { const row = this.data[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : ''; }
    put(r, c, v) {
      if (v === undefined || v === null) v = '';
      if (typeof v === 'string' && v.length > 50000) throw new Error('Exceeded maximum cell size: ' + v.length);
      if (this.textCols.has(c)) v = String(v);
      else if (typeof v === 'string') { if (/^-?\d+(\.\d+)?$/.test(v) && !/^0\d/.test(v)) v = Number(v); else if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v)) v = new Date(v); }
      while (this.data.length < r) this.data.push([]);
      const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v;
    }
    getLastRow() { let n = this.data.length; while (n > 0 && this.data[n - 1].every(x => x === '')) n--; return n; }
    getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
    getMaxRows() { return Math.max(this.maxRows, this.data.length); }
    getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
    deleteRow(r) { this.data.splice(r - 1, 1); }
    setFrozenRows() {}
  }
  const ss = {
    getSheetByName: n => store.sheets.get(n) || null,
    insertSheet: n => { const s = new Sheet(n); store.sheets.set(n, s); return s; },
    getSheets: () => [...store.sheets.values()], deleteSheet: s => store.sheets.delete(s.name),
    getOwner: () => (opts.owner ? { getEmail: () => opts.owner } : null)
  };

  /* ---------- Cache ---------- */
  const cache = {
    get: k => { const e = store.cache.get(k); if (!e) return null; if (e.exp < now()) { store.cache.delete(k); return null; } return e.v; },
    getAll: ks => { const o = {}; ks.forEach(k => { const v = cache.get(k); if (v !== null) o[k] = v; }); return o; },
    put: (k, v, ttl = 600) => { if (k.length > 250) throw new Error('key too long'); if (String(v).length > 100 * 1024) throw new Error('Argument too large: value'); store.cache.set(k, { v: String(v), exp: now() + Math.min(ttl, 21600) * 1000 }); },
    putAll: (o, ttl) => Object.keys(o).forEach(k => cache.put(k, o[k], ttl)),
    remove: k => store.cache.delete(k)
  };

  const signed = buf => Array.from(buf).map(b => (b > 127 ? b - 256 : b));
  const unsigned = arr => Buffer.from(arr.map(b => (b < 0 ? b + 256 : b)));
  const mkBlob = (bytes, type, name) => ({ getBytes: () => signed(bytes), getDataAsString: () => bytes.toString('utf8'), getContentType: () => type, getName: () => name || '', setName(n) { name = n; return this; } });
  const b64w = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  const Utilities = {
    getUuid: () => crypto.randomUUID(),
    computeHmacSha256Signature: (s, k) => signed(crypto.createHmac('sha256', k).update(s).digest()),
    computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(typeof s === 'string' ? s : unsigned(s)).digest()),
    DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
    base64EncodeWebSafe: x => b64w(Array.isArray(x) ? unsigned(x) : Buffer.from(String(x), 'utf8')),
    base64DecodeWebSafe: s => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    base64Decode: s => signed(Buffer.from(s, 'base64')),
    newBlob: (bytes, t, n) => mkBlob(Array.isArray(bytes) ? unsigned(bytes) : Buffer.from(String(bytes)), t, n),
    formatDate(d, tz, f) {
      const x = new Date(d.getTime() + 7 * 3600000), p = (n, l = 2) => String(n).padStart(l, '0');
      const mon = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][x.getUTCMonth()];
      return f.replace('yyyy', x.getUTCFullYear()).replace('MMMM', mon).replace('MMM', mon.slice(0, 3)).replace('MM', p(x.getUTCMonth() + 1)).replace('dd', p(x.getUTCDate())).replace('HH', p(x.getUTCHours())).replace('mm', p(x.getUTCMinutes())).replace('ss', p(x.getUTCSeconds()));
    },
    parseCsv(t) { const rows = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; } if (f || row.length) { row.push(f); rows.push(row); } return rows; }
  };
  const respond = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const doFetch = (url, o = {}) => {
    calls.fetch.push({ url, o });
    if (opts.fetch) { const r = opts.fetch(url, o); if (r) return respond(r.code || 200, r.body); }
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
      const cred = decodeURIComponent(url.split('id_token=')[1]), m = /^cred:([^:]+):/.exec(cred);
      if (!m) return respond(400, { error: 'invalid_token' });
      return respond(200, { aud: 'cid-test.apps.googleusercontent.com', iss: 'https://accounts.google.com', email: m[1], email_verified: 'true', exp: String(Math.floor(now() / 1000) + 3000), name: 'Nama ' + m[1] });
    }
    if (url.includes('fonnte.com/send')) return respond(200, { status: true, id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    if (url.includes('fonnte.com/validate')) { const t = (o.payload.target || '').split(','); return respond(200, { status: true, registered: t.filter((x, i) => i % 2 === 0), not_registered: t.filter((x, i) => i % 2) }); }
    if (url.includes('fonnte.com/device')) return respond(200, { status: true, device: '628111', device_status: 'connect' });
    return respond(404, '{}');
  };
  const fileObj = (id, name, content, type) => ({ getId: () => id, getName: () => name, getUrl: () => 'https://drive.google.com/file/d/' + id, getBlob: () => mkBlob(Buffer.from(content), type), setContent(c) { store.files.get(id).content = c; }, setTrashed() { store.files.delete(id); }, getAs: t => mkBlob(Buffer.from('%PDF-1.4 ' + content), t, name), makeCopy: n => mkFile(n, content, type) });
  const mkFile = (name, content, type) => { const id = 'file' + (store.files.size + 1) + Math.random().toString(36).slice(2, 6); store.files.set(id, { name, content, type }); return fileObj(id, name, content, type); };
  const folder = { getId: () => 'folder1', getFoldersByName: () => ({ hasNext: () => false }), getFilesByName: n => { const f = store.csv && store.csv[n]; return { hasNext: () => !!f, next: () => fileObj('csv_' + n, n, f, 'text/csv') }; }, createFolder: () => folder, createFile: (a, b, c) => typeof a === 'string' ? mkFile(a, b, c) : mkFile('x.pdf', 'pdf', 'application/pdf'), getName: () => 'Folder' };

  const ctx = {
    console: { log: (...a) => calls.logs.push(a.join(' ')), error: (...a) => calls.logs.push(a.join(' ')) },
    Logger: { log: (...a) => calls.logs.push(a.join(' ')) },
    Utilities,
    SpreadsheetApp: { openById: id => { if (!id) throw new Error('no id'); return ss; } },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => Object.assign({}, store.props), getProperty: k => (k in store.props ? store.props[k] : null), setProperty: (k, v) => { store.props[k] = String(v); } }) },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (lockHeld) return false; lockHeld = true; return true; }, releaseLock: () => { lockHeld = false; } }) },
    UrlFetchApp: { fetch: doFetch, fetchAll: rs => rs.map(r => doFetch(r.url, r)) },
    MailApp: { sendEmail: m => calls.mail.push(m), getRemainingDailyQuota: () => 90 },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; }, getContent() { return t; } }) },
    DriveApp: { getFolderById: () => folder, createFolder: () => folder, getFileById: id => { const f = store.files.get(id); if (!f) throw new Error('not found'); return fileObj(id, f.name, f.content, f.type); } },
    DocumentApp: { openById: id => ({ getBody: () => ({ getText: () => 'Halo {{nama}} nomor {{nomor}}', replaceText() {} }), getHeader: () => null, getFooter: () => null, getName: () => 'Template', saveAndClose() {} }) },
    ScriptApp: { newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }), getProjectTriggers: () => [] },
    Date: opts.now ? class extends Date { constructor(...a) { a.length ? super(...a) : super(opts.now()); } static now() { return opts.now(); } } : Date,
    JSON, Math, Object, Array, String, Number, Error, RegExp, Buffer, parseFloat, parseInt, isFinite, isNaN, encodeURIComponent, decodeURIComponent
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', 'backend');
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort().forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  return { ctx, store, calls, vm,
    reset: () => vm.runInContext('_ROWS={};_VER={};_PROPS=null;_SS=null;_LOCKED=0;', ctx),
    run(code) { this.reset(); return vm.runInContext(code, ctx); },
    /** Panggil API seperti frontend (POST text/plain) */
    async call(a, p = {}, token = '', extra = {}) {
      this.reset();   // tiap eksekusi GAS dimulai dengan variabel global baru
      const out = ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ a, p, t: token }, extra)) } });
      return JSON.parse(out.text);
    }
  };
}
module.exports = { makeEnv };
