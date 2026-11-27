/**
 * LMS HUB — Repo.gs
 * Skema 11+ sheet, akses tabel dengan cache berversi + memo per eksekusi.
 * Semua kolom diformat teks ('@') agar tanggal ISO & UUID tidak diubah Sheets;
 * kolom angka dikonversi saat baca.
 */
var SCHEMA = {
  Profiles: ['id', 'name', 'email', 'role', 'subject', 'class_name', 'teacher_id', 'phone', 'whatsapp', 'status', 'wa_optout', 'created_at', 'last_login'],
  Courses: ['id', 'title', 'description', 'author_id', 'author_name', 'status', 'cover_gradient', 'created_at'],
  CourseModules: ['id', 'course_id', 'title', 'description', 'order_index', 'created_at'],
  CourseContents: ['id', 'course_id', 'module_id', 'section_name', 'title', 'type', 'duration', 'order_index', 'embed_url', 'drive_file_id', 'content_body', 'body_file_id', 'quiz_data', 'passing_score', 'created_at'],
  QuizKeys: ['content_id', 'key_json', 'updated_at'],
  Enrollments: ['id', 'course_id', 'student_id', 'enrolled_at'],
  Progress: ['id', 'course_id', 'content_id', 'student_id', 'status', 'score', 'correct_answers', 'wrong_answers', 'time_spent_seconds', 'answers_data', 'notes', 'completed_at'],
  Submissions: ['id', 'course_id', 'module_id', 'content_id', 'student_id', 'tutor_id', 'type', 'drive_url', 'student_notes', 'zoom_url', 'zoom_meeting_time', 'schedule_status', 'approval_status', 'score', 'tutor_feedback', 'submitted_at', 'reviewed_at', 'updated_at'],
  Sessions: ['ts', 'email', 'role', 'event', 'ua'],
  Config: ['key', 'value', 'updated_at'],
  AuditLog: ['ts', 'actor', 'role', 'action', 'target', 'detail'],
  AntrianNotif: ['id', 'ts', 'event', 'to_wa', 'to_email', 'subject', 'message', 'status', 'attempts', 'error', 'ref'],
  BlastWA: ['id', 'ts', 'by', 'audience', 'message', 'total', 'sent', 'failed', 'status'],
  CRM_Kontak: ['id', 'nama', 'email', 'wa', 'sumber', 'role', 'status_wa', 'optout', 'tag', 'updated_at'],
  CRM_Interaksi: ['id', 'ts', 'kontak_id', 'tipe', 'ringkas', 'oleh'],
  DE_Template: ['id', 'kode', 'nama', 'jenis', 'engine', 'fileId', 'bidang', 'keluaran', 'versi', 'aktif', 'diperbarui'],
  DE_Dokumen: ['id', 'jenis', 'nomor', 'status', 'kode', 'hash', 'data', 'berkas', 'dibuat', 'oleh'],
  DE_Nomor: ['kode', 'format', 'tahun', 'urut']
};
var NUMCOLS = { order_index: 1, passing_score: 1, score: 1, correct_answers: 1, wrong_answers: 1, time_spent_seconds: 1, attempts: 1, total: 1, sent: 1, failed: 1, tahun: 1, urut: 1 };
var KEYCOL = { QuizKeys: 'content_id', Config: 'key', DE_Nomor: 'kode' };

var _ROWS = {};     // memo per eksekusi
var _SS = null;
function ss_() { return _SS || (_SS = SpreadsheetApp.openById(needProp_('SPREADSHEET_ID'))); }

var Repo = {
  headers: function (name) { return SCHEMA[name]; },
  sheet: function (name) {
    var sh = ss_().getSheetByName(name);
    if (!sh) throw new Err('SETUP', 'Sheet "' + name + '" belum ada. Jalankan setupAwal().');
    return sh;
  },
  _coerce: function (name, hdr, row, rowNo) {
    var o = { _r: rowNo };
    for (var i = 0; i < hdr.length; i++) {
      var k = hdr[i], v = row[i];
      if (v instanceof Date) v = v.toISOString();
      else if (NUMCOLS[k]) v = (v === '' || v == null) ? '' : Number(v);
      else if (v == null) v = '';
      o[k] = v;
    }
    return o;
  },
  /** Seluruh baris tabel sebagai array objek (cache berversi, tanpa pembacaan ulang dalam satu eksekusi) */
  all: function (name) {
    if (_ROWS[name]) return _ROWS[name];
    var self = this;
    var rows = cached_('T_' + name, 'all', 600, function () {
      var sh = self.sheet(name), last = sh.getLastRow(), hdr = SCHEMA[name];
      if (last < 2) return [];
      var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues(), out = [];
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] === '' && vals[i][1] === '' && vals[i][2] === '') continue;
        out.push(self._coerce(name, hdr, vals[i], i + 2));
      }
      return out;
    });
    _ROWS[name] = rows;
    return rows;
  },
  find: function (name, pred) { var r = this.all(name); for (var i = 0; i < r.length; i++) if (pred(r[i])) return r[i]; return null; },
  byId: function (name, id) { var k = KEYCOL[name] || 'id'; id = String(id); return this.find(name, function (r) { return String(r[k]) === id; }); },
  where: function (name, pred) { return this.all(name).filter(pred); },
  _touch: function (name) { delete _ROWS[name]; bump_('T_' + name); },
  fresh: function (name) { this._touch(name); return this.all(name); },
  _toRow: function (name, o) {
    return SCHEMA[name].map(function (k) { var v = o[k]; if (v === undefined || v === null) return ''; if (typeof v === 'object') return JSON.stringify(v); return v; });
  },
  insert: function (name, obj) { return this.insertMany(name, [obj])[0]; },
  insertMany: function (name, objs) {
    if (!objs.length) return [];
    var self = this, k0 = KEYCOL[name] || 'id', hdr = SCHEMA[name];
    objs.forEach(function (o) { if (hdr.indexOf('id') >= 0 && !o.id) o.id = uid_(); if (hdr.indexOf('created_at') >= 0 && !o.created_at) o.created_at = now_(); });
    withLock_(function () {
      var sh = self.sheet(name), start = sh.getLastRow() + 1;
      var rows = objs.map(function (o) { return self._toRow(name, o); });
      sh.getRange(start, 1, rows.length, hdr.length).setValues(rows);
    });
    this._touch(name);
    return objs;
  },
  /** Ubah baris berdasarkan kunci; patch hanya kolom yang ada di skema */
  update: function (name, id, patch) {
    var self = this, row = this.byId(name, id);
    if (!row) throw new Err('NOT_FOUND', 'Data tidak ditemukan.');
    var hdr = SCHEMA[name];
    withLock_(function () {
      var sh = self.sheet(name);
      // baris bisa bergeser setelah penghapusan oleh proses lain: baca ulang posisi bila kunci tidak cocok
      var rn = row._r, kc = KEYCOL[name] || 'id', kidx = hdr.indexOf(kc) + 1;
      if (String(sh.getRange(rn, kidx).getValue()) !== String(id)) {
        var col = sh.getRange(2, kidx, Math.max(1, sh.getLastRow() - 1), 1).getValues();
        rn = 0; for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(id)) { rn = i + 2; break; }
        if (!rn) throw new Err('NOT_FOUND', 'Data tidak ditemukan.');
      }
      var merged = Object.assign({}, row, patch);
      sh.getRange(rn, 1, 1, hdr.length).setValues([self._toRow(name, merged)]);
    });
    this._touch(name);
    return Object.assign({}, row, patch);
  },
  upsert: function (name, id, obj) {
    return this.byId(name, id) ? this.update(name, id, obj) : this.insert(name, Object.assign({}, obj, { [KEYCOL[name] || 'id']: id }));
  },
  remove: function (name, pred) {
    var self = this, hit = this.where(name, pred);
    if (!hit.length) return 0;
    var kc = KEYCOL[name] || 'id', ids = {};
    hit.forEach(function (r) { ids[String(r[kc])] = 1; });
    var n = 0;
    withLock_(function () {
      var sh = self.sheet(name), kidx = SCHEMA[name].indexOf(kc) + 1, last = sh.getLastRow();
      if (last < 2) return;
      var col = sh.getRange(2, kidx, last - 1, 1).getValues(), del = [];
      for (var i = 0; i < col.length; i++) if (ids[String(col[i][0])]) del.push(i + 2);
      del.sort(function (a, b) { return b - a; }).forEach(function (rn) { sh.deleteRow(rn); n++; });
    });
    this._touch(name);
    return n;
  },
  /** Tulis ulang beberapa kolom untuk banyak baris sekaligus (mis. urutan konten) */
  updateMany: function (name, patches) {      // patches: [{id, patch}]
    var self = this;
    patches.forEach(function (p) { self.update(name, p.id, p.patch); });
  },
  clearMemo: function () { _ROWS = {}; }
};

/* Config (key/value) dengan cache */
var Conf = {
  all: function () {
    return cached_('T_Config', 'kv', 600, function () {
      var m = {}; Repo.all('Config').forEach(function (r) { m[r.key] = r.value; }); return m;
    });
  },
  get: function (k, d) { var v = this.all()[k]; return (v === undefined || v === '') ? d : v; },
  set: function (k, v) {
    Repo.upsert('Config', k, { key: k, value: String(v), updated_at: now_() });
  }
};
