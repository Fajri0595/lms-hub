/**
 * LMS HUB — Core.gs
 * Router REST (doGet/doPost), respons seragam, cache berlapis (CacheX + versi),
 * Script Properties satu pintu, kunci, log, utilitas.
 * Tidak ada HtmlService / google.script.run: backend ini murni JSON API.
 */
var APP = { name: 'LMS HUB', version: '1.0.1', tz: 'Asia/Jakarta', sessionHours: 12 };

/* ------------------------------------------------------------------ */
/* Script Properties — SATU PINTU (rahasia tidak pernah di kode/Sheets) */
/* ------------------------------------------------------------------ */
var _PROPS = null;
function props_() {
  if (!_PROPS) _PROPS = PropertiesService.getScriptProperties().getProperties();
  return _PROPS;
}
function prop_(key, def) {
  var v = props_()[key];
  return (v === undefined || v === null || v === '') ? (def === undefined ? '' : def) : v;
}
function setProp_(key, val) {
  PropertiesService.getScriptProperties().setProperty(key, String(val));
  if (_PROPS) _PROPS[key] = String(val);
}
function needProp_(key) {
  var v = prop_(key);
  if (!v) throw new Err('SETUP', 'Script Property "' + key + '" belum diisi. Jalankan setupAwal() lalu lihat panduan.');
  return v;
}

/* ------------------------------------------------------------------ */
/* Galat terstruktur                                                    */
/* ------------------------------------------------------------------ */
function Err(code, message, extra) { this.code = code; this.message = message; this.extra = extra; }
Err.prototype = Object.create(Error.prototype);
Err.prototype.constructor = Err;
function fail_(code, msg) { throw new Err(code, msg); }
function must_(cond, msg) { if (!cond) throw new Err('VALIDATION', msg); }

/* ------------------------------------------------------------------ */
/* Utilitas                                                             */
/* ------------------------------------------------------------------ */
function now_() { return new Date().toISOString(); }
function uid_() { return Utilities.getUuid(); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function sha256_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function hmac_(s, key) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, key)).replace(/=+$/, ''); }
function b64u_(s) { return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8).replace(/=+$/, ''); }
function unb64u_(s) { while (s.length % 4) s += '='; return Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString('UTF-8'); }
function safeEq_(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
function lc_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function str_(v, max) { v = String(v == null ? '' : v).trim(); return max ? v.slice(0, max) : v; }
function num_(v, def) { var n = Number(v); return isFinite(n) ? n : (def === undefined ? 0 : def); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pick_(o, keys) { var r = {}; keys.forEach(function (k) { if (o && o[k] !== undefined) r[k] = o[k]; }); return r; }
function indexBy_(arr, key) { var m = {}; arr.forEach(function (x) { m[x[key]] = x; }); return m; }
function groupBy_(arr, key) { var m = {}; arr.forEach(function (x) { (m[x[key]] = m[x[key]] || []).push(x); }); return m; }
function normPhone_(p) {            // 08xx / +62xx / 62xx -> 62xx
  var d = String(p || '').replace(/[^\d]/g, '');
  if (!d) return '';
  if (d.indexOf('0') === 0) d = '62' + d.slice(1);
  else if (d.indexOf('8') === 0) d = '62' + d;
  return d.length >= 9 && d.length <= 15 ? d : '';
}
function redact_(s) {
  s = String(s == null ? '' : s);
  ['SESSION_SECRET', 'FONNTE_TOKEN', 'EMERGENCY_HASH', 'VP_KUNCI'].forEach(function (k) {
    var v = prop_(k); if (v && v.length > 5) s = s.split(v).join('***' + k + '***');
  });
  return s.replace(/eyJ[\w-]{20,}\.[\w-]{10,}\.?[\w-]*/g, '***token***');
}
function log_(msg) { try { console.log(redact_(msg)); } catch (e) {} }

/* ------------------------------------------------------------------ */
/* CacheX — CacheService dengan potongan (chunk) 50 KB + JSON           */
/* ------------------------------------------------------------------ */
var CacheX = {
  CH: 50000,
  _c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      var c = this._c(), head = c.get(key);
      if (head === null) return null;
      if (head.indexOf('#chunks:') !== 0) return JSON.parse(head);
      var n = Number(head.slice(8)), keys = [], i;
      for (i = 0; i < n; i++) keys.push(key + '#' + i);
      var parts = c.getAll(keys), s = '';
      for (i = 0; i < n; i++) { var p = parts[key + '#' + i]; if (p == null) return null; s += p; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      var c = this._c(), s = JSON.stringify(val), t = ttl || 600;
      if (s.length <= this.CH) { c.put(key, s, t); return true; }
      var n = Math.ceil(s.length / this.CH), o = {}, i;
      if (n > 40) return false;                       // terlalu besar: biar baca langsung dari Sheet
      for (i = 0; i < n; i++) o[key + '#' + i] = s.substr(i * this.CH, this.CH);
      o[key] = '#chunks:' + n;
      c.putAll(o, t);
      return true;
    } catch (e) { return false; }
  },
  del: function (key) { try { this._c().remove(key); } catch (e) {} }
};

/* Cache berversi: ver_<scope> naik setiap ada penulisan -> semua cache scope basi otomatis */
var _VER = {};
function ver_(scope) {
  if (_VER[scope] !== undefined) return _VER[scope];
  var v = CacheX.get('ver_' + scope);
  if (v === null) { v = newVer_(); CacheX.put('ver_' + scope, v, 21600); }
  return (_VER[scope] = v);
}
function newVer_() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }   // unik: tidak pernah bertabrakan dengan versi lama
function bump_(scope) { var v = newVer_(); _VER[scope] = v; CacheX.put('ver_' + scope, v, 21600); }
function cached_(scope, key, ttl, fn) {
  var k = 'c_' + scope + '_' + ver_(scope) + '_' + key;
  var hit = CacheX.get(k);
  if (hit !== null) return hit;
  var val = fn();
  CacheX.put(k, val, ttl || 300);
  return val;
}

/* ------------------------------------------------------------------ */
/* Lock singkat (hanya mengurung bagian tulis)                          */
/* ------------------------------------------------------------------ */
var _LOCKED = 0;
function withLock_(fn, waitMs) {
  if (_LOCKED) return fn();                          // reentrant: sudah memegang kunci di eksekusi ini
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 15000)) throw new Err('SERVER_BUSY', 'Server sedang sibuk, coba lagi sebentar.');
  _LOCKED = 1;
  try { return fn(); } finally { _LOCKED = 0; try { lock.releaseLock(); } catch (e) {} }
}

/* ------------------------------------------------------------------ */
/* Router                                                               */
/* ------------------------------------------------------------------ */
var ALL = ['admin', 'educator', 'student'], STAFF = ['admin', 'educator'], ADM = ['admin'];
var ROUTES = {};          // diisi oleh tiap modul: route_('nama', {roles:[...]}, fn)
function route_(name, opt, fn) { ROUTES[name] = { roles: opt.roles || null, pub: !!opt.pub, fn: fn }; }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.w) return json_({ ok: true, warm: 1, v: APP.version });                // warm-up ringan
  try {
    if (p.a === 'doc.verify') return json_(wrap_(function () { return ROUTES['doc.verify'].fn({}, { code: p.k }); }));
  } catch (x) {}
  return json_({ ok: true, name: APP.name, v: APP.version, msg: 'API aktif. Gunakan POST.' });
}

function doPost(e) {
  var t0 = Date.now();
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (x) { return json_({ ok: false, code: 'VALIDATION', message: 'Body bukan JSON.' }); }
  var res = wrap_(function () { return dispatch_(body); });
  res.ms = Date.now() - t0; res.v = APP.version;
  if (body.rid) res.rid = body.rid;
  return json_(res);
}

function wrap_(fn) {
  try { return { ok: true, success: true, data: fn() }; }
  catch (err) {
    if (err instanceof Err) return { ok: false, success: false, code: err.code, message: err.message };
    log_('ERR ' + (err && err.stack || err));
    return { ok: false, success: false, code: 'INTERNAL', message: 'Terjadi kesalahan di server.' };
  }
}

function dispatch_(body) {
  var a = String(body.a || '');
  if (a === 'batch') {
    var items = (body.items || []).slice(0, 12);
    var ctx0 = null, out = [];
    items.forEach(function (it) {
      var r = wrap_(function () { return one_(it.a, it.p || {}, body.t, ctx0 || (ctx0 = {}), body.rid); });
      if (!r.ok) r = { ok: false, code: r.code, message: r.message };
      out.push(r);
    });
    flushAfter_(ctx0);
    return out;
  }
  var ctx = {};
  var data = one_(a, body.p || {}, body.t, ctx, body.rid);
  flushAfter_(ctx);
  return data;
}

function one_(a, p, token, ctx, rid) {
  var r = ROUTES[a];
  if (!r) throw new Err('NOT_FOUND', 'Aksi tidak dikenal: ' + a);
  if (!r.pub) {
    if (!ctx.user) { ctx.user = Auth.fromToken(token); }
    if (r.roles && r.roles.indexOf(ctx.user.role) < 0) throw new Err('FORBIDDEN', 'Peran Anda tidak boleh melakukan aksi ini.');
  }
  // idempotensi untuk aksi tulis (rid + aksi)
  if (rid && r.roles && /^(quiz\.submit|sub\.|progress\.|course\.save|content\.save)/.test(a)) {
    var ik = 'idem_' + sha256_(rid + a + (ctx.user ? ctx.user.email : '')).slice(0, 30);
    var prev = CacheX.get(ik);
    if (prev !== null) return prev.d;
    var d = r.fn(ctx, p);
    CacheX.put(ik, { d: d }, 120);
    return d;
  }
  return r.fn(ctx, p);
}

/* Pekerjaan "setelah" — notifikasi/audit yang dikumpulkan lalu ditulis sekali di akhir */
function after_(ctx, kind, item) { (ctx.after = ctx.after || []).push({ k: kind, i: item }); }
function flushAfter_(ctx) {
  if (!ctx || !ctx.after || !ctx.after.length) return;
  try {
    var audits = [], notifs = [];
    ctx.after.forEach(function (x) { (x.k === 'audit' ? audits : notifs).push(x.i); });
    if (audits.length) Repo.insertMany('AuditLog', audits);
    if (notifs.length) Notif.enqueueMany(notifs);
  } catch (e) { log_('flushAfter ' + e); }
  ctx.after = [];
}
function audit_(ctx, action, target, detail) {
  after_(ctx, 'audit', { ts: now_(), actor: ctx.user ? ctx.user.email : '-', role: ctx.user ? ctx.user.role : '-', action: action, target: String(target || ''), detail: redact_(String(detail || '')).slice(0, 400) });
}
