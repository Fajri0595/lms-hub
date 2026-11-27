/**
 * LMS HUB — Users.gs
 * Pengguna (Admin/Tutor/Siswa), konfigurasi lembaga, rahasia (mask), jejak audit, laporan kemajuan.
 */
var Users = {
  view: function (u) { return pick_(u, ['id', 'name', 'email', 'role', 'subject', 'class_name', 'teacher_id', 'phone', 'whatsapp', 'status', 'created_at', 'last_login']); },
  clean: function (ctx, p, existing) {
    var email = lc_(p.email);
    must_(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Format email tidak valid.');
    var name = str_(p.name, 120); must_(name.length >= 2, 'Nama minimal 2 karakter.');
    var role = ['admin', 'educator', 'student'].indexOf(p.role) >= 0 ? p.role : (existing ? existing.role : 'student');
    if (ctx.user.role === 'educator') role = 'student';                       // Tutor hanya mengelola siswa
    var dup = Repo.find('Profiles', function (r) { return lc_(r.email) === email && (!existing || r.id !== existing.id); });
    must_(!dup, 'Email ' + email + ' sudah terdaftar.');
    var wa = normPhone_(p.whatsapp || p.phone);
    return {
      name: name, email: email, role: role, subject: str_(p.subject, 80) || 'Umum', class_name: str_(p.class_name, 80),
      teacher_id: ctx.user.role === 'educator' ? ctx.user.id : str_(p.teacher_id, 60),
      phone: str_(p.phone, 30), whatsapp: wa || str_(p.whatsapp, 30), status: p.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif'
    };
  },
  mayManage: function (ctx, u) { return ctx.user.role === 'admin' || (u.role === 'student' && u.teacher_id === ctx.user.id); },
  cascadeDelete: function (u) {
    Repo.remove('Enrollments', function (x) { return x.student_id === u.id; });
    Repo.remove('Progress', function (x) { return x.student_id === u.id; });
    Repo.remove('Submissions', function (x) { return x.student_id === u.id; });
    Repo.remove('Profiles', function (x) { return x.id === u.id; });
  }
};

route_('user.list', { roles: STAFF }, function (ctx) {
  var rows = Repo.all('Profiles');
  if (ctx.user.role === 'educator') rows = rows.filter(function (u) { return u.role === 'student'; });
  return rows.map(Users.view);
});

route_('user.save', { roles: STAFF }, function (ctx, p) {
  var ex = p.id ? Repo.byId('Profiles', p.id) : null;
  if (p.id) { must_(ex, 'Pengguna tidak ditemukan.'); if (!Users.mayManage(ctx, ex)) throw new Err('FORBIDDEN', 'Anda tidak boleh mengubah pengguna ini.'); }
  var d = Users.clean(ctx, p, ex);
  if (ex && ex.id === ctx.user.id) { d.role = ex.role; d.status = 'Aktif'; }    // jangan mengunci diri sendiri
  var row;
  if (ex) {
    if (ex.role === 'admin' && d.role !== 'admin') must_(Repo.where('Profiles', function (r) { return r.role === 'admin' && r.status === 'Aktif' && r.id !== ex.id; }).length > 0, 'Harus tersisa minimal satu Admin aktif.');
    row = Repo.update('Profiles', ex.id, d);
    if (d.status !== 'Aktif' || d.role !== ex.role) Auth.revoke(ex.email);
    audit_(ctx, 'user.update', ex.id, d.email);
  } else {
    row = Repo.insert('Profiles', Object.assign(d, { wa_optout: '' }));
    after_(ctx, 'notif', Notif.make('account_added', row, { peran: roleLabel_(row.role), lembaga: Conf.get('nama_lembaga', 'LMS HUB'), url: Conf.get('app_url', '') }));
    audit_(ctx, 'user.create', row.id, d.email + ' (' + d.role + ')');
  }
  CRM.syncOne(row);
  return Users.view(row);
});

route_('user.delete', { roles: STAFF }, function (ctx, p) {
  var u = Repo.byId('Profiles', p.id); must_(u, 'Pengguna tidak ditemukan.');
  if (!Users.mayManage(ctx, u)) throw new Err('FORBIDDEN', 'Anda tidak boleh menghapus pengguna ini.');
  must_(u.id !== ctx.user.id, 'Tidak bisa menghapus akun sendiri.');
  if (u.role === 'admin') must_(Repo.where('Profiles', function (r) { return r.role === 'admin' && r.status === 'Aktif' && r.id !== u.id; }).length > 0, 'Harus tersisa minimal satu Admin aktif.');
  if (u.role === 'educator') {                                           // kursus ditinggalkan: pindah ke admin yang menghapus
    Repo.where('Courses', function (c) { return c.author_id === u.id; }).forEach(function (c) { Repo.update('Courses', c.id, { author_id: ctx.user.id, author_name: ctx.user.name }); });
    Repo.where('Profiles', function (s) { return s.teacher_id === u.id; }).forEach(function (s) { Repo.update('Profiles', s.id, { teacher_id: '' }); });
  }
  Users.cascadeDelete(u); Auth.revoke(u.email);
  audit_(ctx, 'user.delete', u.id, u.email);
  return { id: u.id };
});

route_('user.import', { roles: STAFF }, function (ctx, p) {           // rows:[{name,email,class_name,whatsapp,...}], dry:true untuk uji coba
  var rows = (p.rows || []).slice(0, 500), seen = {}, ok = [], bad = [];
  rows.forEach(function (r, i) {
    try {
      var d = Users.clean(ctx, Object.assign({ role: 'student' }, r), null);
      if (seen[d.email]) throw new Err('VALIDATION', 'Email dobel di berkas.');
      seen[d.email] = 1; ok.push(d);
    } catch (e) { bad.push({ baris: i + 1, email: r.email || '', alasan: e.message }); }
  });
  if (!p.dry) {
    var objs = ok.map(function (d) { return Object.assign(d, { wa_optout: '' }); });
    Repo.insertMany('Profiles', objs);
    objs.forEach(function (o) { CRM.syncOne(o); });
    audit_(ctx, 'user.import', '-', objs.length + ' pengguna');
  }
  return { diterima: ok.length, ditolak: bad.length, galat: bad.slice(0, 50), dry: !!p.dry };
});

route_('user.revoke', { roles: ['admin'] }, function (ctx, p) {
  var u = Repo.byId('Profiles', p.id); must_(u, 'Pengguna tidak ditemukan.');
  Auth.revoke(u.email); audit_(ctx, 'user.revoke', u.id, u.email);
  return { ok: 1 };
});

/* ---------- Konfigurasi lembaga ---------- */
var CONFIG_KEYS = ['nama_lembaga', 'tagline', 'kkm', 'pre_kkm', 'wa_admin', 'alamat', 'kepala', 'logo_url', 'app_url', 'wa_aktif', 'email_aktif', 'notif_matrix', 'wa_provider', 'wa_sender_note'];

route_('config.get', { roles: ['admin'] }, function () {
  var c = Conf.all(), o = {};
  CONFIG_KEYS.forEach(function (k) { o[k] = c[k] === undefined ? '' : c[k]; });
  o.secrets = { FONNTE_TOKEN: mask_(prop_('FONNTE_TOKEN')), GOOGLE_CLIENT_ID: mask_(prop_('GOOGLE_CLIENT_ID')), SESSION_SECRET: prop_('SESSION_SECRET') ? 'terpasang' : '', EMERGENCY: prop_('EMERGENCY_HASH') ? 'aktif' : 'nonaktif' };
  return o;
});
function mask_(v) { v = String(v || ''); return v ? (v.length <= 8 ? '••••' : '••••' + v.slice(-4)) : ''; }

route_('config.save', { roles: ['admin'] }, function (ctx, p) {
  var n = 0;
  CONFIG_KEYS.forEach(function (k) {
    if (p[k] === undefined) return;
    var v = typeof p[k] === 'object' ? JSON.stringify(p[k]) : String(p[k]);
    if (k === 'kkm' || k === 'pre_kkm') { var x = num_(v, -1); must_(x >= 0 && x <= 100, 'KKM harus 0–100.'); v = String(x); }
    if (k === 'logo_url' || k === 'app_url') must_(!v || /^https:\/\//.test(v), k + ' harus diawali https://');
    Conf.set(k, v.slice(0, 20000)); n++;
  });
  audit_(ctx, 'config.save', '-', n + ' kunci');
  return { saved: n };
});

route_('secret.save', { roles: ['admin'] }, function (ctx, p) {       // hanya FONNTE_TOKEN yang boleh diubah dari UI
  var key = String(p.key || '');
  if (['FONNTE_TOKEN'].indexOf(key) < 0) throw new Err('FORBIDDEN', 'Kunci ini hanya bisa diubah di Script Properties.');
  var v = str_(p.value, 200); must_(v.length >= 8, 'Token terlalu pendek.');
  setProp_(key, v); audit_(ctx, 'secret.save', key, '(nilai disembunyikan)');
  return { key: key, masked: mask_(v) };
});

route_('audit.list', { roles: ['admin'] }, function (ctx, p) {
  var q = lc_(p.q), lim = Math.min(500, num_(p.limit, 100));
  var rows = Repo.all('AuditLog');
  if (q) rows = rows.filter(function (r) { return (lc_(r.actor) + ' ' + lc_(r.action) + ' ' + lc_(r.detail) + ' ' + lc_(r.target)).indexOf(q) >= 0; });
  return rows.slice(-lim).reverse().map(function (r) { return pick_(r, ['ts', 'actor', 'role', 'action', 'target', 'detail']); });
});

/* ---------- Laporan kemajuan (dipakai tampilan & cetak PDF) ---------- */
route_('report.progress', { roles: ALL }, function (ctx, p) {
  var courses = Cur.coursesFor(ctx.user);
  if (p.course_id) courses = courses.filter(function (c) { return c.id === p.course_id; });
  var out = [];
  courses.forEach(function (c) {
    var ol = Cur.outline(c.id), total = ol.contents.length;
    var enr = Repo.where('Enrollments', function (e) { return e.course_id === c.id; });
    if (ctx.user.role === 'student') enr = enr.filter(function (e) { return e.student_id === ctx.user.id; });
    var prog = groupBy_(Repo.where('Progress', function (x) { return x.course_id === c.id; }), 'student_id');
    var subs = groupBy_(Repo.where('Submissions', function (x) { return x.course_id === c.id; }), 'student_id');
    enr.forEach(function (e) {
      var s = Repo.byId('Profiles', e.student_id); if (!s) return;
      if (p.student_id && s.id !== p.student_id) return;
      var pr = prog[s.id] || [], done = pr.filter(function (x) { return x.status === 'Selesai'; });
      var quiz = done.filter(function (x) { var ct = Repo.byId('CourseContents', x.content_id); return ct && isQuiz_(ct.type); });
      var avg = quiz.length ? Math.round(quiz.reduce(function (a, x) { return a + num_(x.score, 0); }, 0) / quiz.length) : null;
      var sb = subs[s.id] || [];
      out.push({ course_id: c.id, course: c.title, student_id: s.id, student: s.name, class_name: s.class_name, email: s.email, total: total, done: done.length, pct: total ? Math.round(done.length / total * 100) : 0, avg_quiz: avg, pending: sb.filter(function (x) { return x.approval_status === 'pending'; }).length, approved: sb.filter(function (x) { return x.approval_status === 'approved'; }).length, seconds: pr.reduce(function (a, x) { return a + num_(x.time_spent_seconds, 0); }, 0), last: pr.reduce(function (a, x) { return x.completed_at > a ? x.completed_at : a; }, '') });
    });
  });
  return { rows: out, generated: now_(), by: ctx.user.name };
});
