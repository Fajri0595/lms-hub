/**
 * LMS HUB — Courses.gs
 * Kursus → Bab (modul) → Konten. CRUD, kurikulum, pendaftaran siswa ke kursus, Boot per peran.
 */
var QUIZ_TYPES = { pre_exam: 1, evaluasi: 1, post_exam: 1, kuis_popup: 1, kuis: 1, latihan: 1 };
var TASK_TYPES = { tugas: 1, tugas_drive: 1, tugas_zoom: 1 };
var CONTENT_TYPES = ['pre_exam', 'materi', 'video', 'kuis_popup', 'evaluasi', 'post_exam', 'tugas', 'tugas_drive', 'tugas_zoom', 'refleksi', 'sertifikat', 'Materi', 'Video', 'Kaidah', 'Latihan', 'Kuis'];
var CONTENT_META = ['id', 'course_id', 'module_id', 'section_name', 'title', 'type', 'duration', 'order_index', 'embed_url', 'passing_score'];
var BODY_LIMIT = 40000;

function isQuiz_(t) { return !!QUIZ_TYPES[lc_(t)]; }
function isTask_(t) { return !!TASK_TYPES[lc_(t)]; }
function taskKind_(t) { return lc_(t) === 'tugas_zoom' ? 'zoom' : 'drive'; }

var Cur = {
  courseOwned: function (user, course) { return user.role === 'admin' || (user.role === 'educator' && course.author_id === user.id); },
  coursesFor: function (user) {
    var all = Repo.all('Courses');
    if (user.role === 'admin') return all;
    if (user.role === 'educator') return all.filter(function (c) { return c.author_id === user.id; });
    var enrolled = {}; Repo.where('Enrollments', function (e) { return e.student_id === user.id; }).forEach(function (e) { enrolled[e.course_id] = 1; });
    return all.filter(function (c) { return enrolled[c.id] && c.status === 'Aktif'; });
  },
  need: function (courseId) { var c = Repo.byId('Courses', courseId); if (!c) throw new Err('NOT_FOUND', 'Kursus tidak ditemukan.'); return c; },
  needAccess: function (user, courseId) {
    var c = this.need(courseId);
    if (user.role === 'admin') return c;
    if (user.role === 'educator') { if (c.author_id !== user.id) throw new Err('FORBIDDEN', 'Bukan kursus Anda.'); return c; }
    var en = Repo.find('Enrollments', function (e) { return e.course_id === courseId && e.student_id === user.id; });
    if (!en || c.status !== 'Aktif') throw new Err('FORBIDDEN', 'Anda belum terdaftar di kursus ini.');
    return c;
  },
  /** Bab terurut + konten terurut (datar). Konten tanpa bab di depan. */
  outline: function (courseId) {
    var mods = Repo.where('CourseModules', function (m) { return m.course_id === courseId; }).sort(function (a, b) { return num_(a.order_index, 1) - num_(b.order_index, 1); });
    var cts = Repo.where('CourseContents', function (c) { return c.course_id === courseId; });
    var byMod = groupBy_(cts, 'module_id'), flat = [];
    var sorter = function (a, b) { return num_(a.order_index, 1) - num_(b.order_index, 1); };
    var modIds = {}; mods.forEach(function (m) { modIds[m.id] = 1; });
    var orphans = cts.filter(function (c) { return !c.module_id || !modIds[c.module_id]; }).sort(sorter);
    orphans.forEach(function (c) { flat.push(c); });
    mods.forEach(function (m) { (byMod[m.id] || []).sort(sorter).forEach(function (c) { flat.push(c); }); });
    var titleOf = {}; mods.forEach(function (m) { titleOf[m.id] = m.title; });
    var metas = flat.map(function (c) {
      var o = pick_(c, CONTENT_META);
      o.chapter = titleOf[c.module_id] || c.section_name || '';
      o.has_body = !!(c.content_body || c.body_file_id);
      return o;
    });
    return { modules: mods.map(function (m) { return pick_(m, ['id', 'course_id', 'title', 'description', 'order_index']); }), contents: metas };
  },
  courseCard: function (c) {
    return pick_(c, ['id', 'title', 'description', 'author_id', 'author_name', 'status', 'cover_gradient', 'created_at']);
  }
};

/* ---------- BOOT: semua data awal sesuai peran dalam SATU panggilan ---------- */
var Boot = {
  build: function (user) {
    var cfg = Conf.all();
    var out = { cfg: { nama_lembaga: cfg.nama_lembaga || 'LMS HUB', tagline: cfg.tagline || '', kkm: num_(cfg.kkm, 70), pre_kkm: num_(cfg.pre_kkm, 60), wa_admin: cfg.wa_admin || '', alamat: cfg.alamat || '', kepala: cfg.kepala || '', logo_url: cfg.logo_url || '' }, role: user.role, ts: Date.now() };
    if (user.role === 'student') return Object.assign(out, this.student(user));
    if (user.role === 'educator') return Object.assign(out, this.educator(user));
    return Object.assign(out, this.admin(user));
  },
  student: function (user) {
    var courses = Cur.coursesFor(user);
    var outl = {}, cs = courses.map(function (c) { outl[c.id] = Cur.outline(c.id); return Cur.courseCard(c); });
    var prog = Repo.where('Progress', function (p) { return p.student_id === user.id; }).map(function (p) { return pick_(p, ['content_id', 'course_id', 'status', 'score', 'correct_answers', 'wrong_answers', 'time_spent_seconds', 'notes', 'completed_at']); });
    var subs = Repo.where('Submissions', function (s) { return s.student_id === user.id; }).map(Subs.view);
    var tutors = {};
    courses.forEach(function (c) { var t = Repo.byId('Profiles', c.author_id); if (t) tutors[c.id] = pick_(t, ['id', 'name', 'whatsapp', 'phone', 'subject']); });
    return { courses: cs, outlines: outl, progress: prog, submissions: subs, tutors: tutors };
  },
  educator: function (user) {
    var courses = Cur.coursesFor(user), ids = {}; courses.forEach(function (c) { ids[c.id] = 1; });
    var outl = {}; courses.forEach(function (c) { outl[c.id] = Cur.outline(c.id); });
    var enr = Repo.where('Enrollments', function (e) { return ids[e.course_id]; });
    var stu = Repo.where('Profiles', function (p) { return p.role === 'student'; });
    var mine = stu.filter(function (s) { return s.teacher_id === user.id; });
    var enrolledIds = {}; enr.forEach(function (e) { enrolledIds[e.student_id] = 1; });
    var students = stu.filter(function (s) { return s.teacher_id === user.id || enrolledIds[s.id]; }).map(Users.view);
    var subs = Repo.where('Submissions', function (s) { return ids[s.course_id]; }).map(Subs.view);
    var prog = Repo.where('Progress', function (p) { return ids[p.course_id]; }).map(function (p) { return pick_(p, ['content_id', 'course_id', 'student_id', 'status', 'score', 'completed_at']); });
    return { courses: courses.map(Cur.courseCard), outlines: outl, enrollments: enr.map(function (e) { return pick_(e, ['id', 'course_id', 'student_id']); }), students: students, allStudents: stu.map(Users.view), submissions: subs, progress: prog };
  },
  admin: function (user) {
    var courses = Repo.all('Courses'), outl = {};
    courses.forEach(function (c) { outl[c.id] = Cur.outline(c.id); });
    var profiles = Repo.all('Profiles').map(Users.view);
    var enr = Repo.all('Enrollments').map(function (e) { return pick_(e, ['id', 'course_id', 'student_id']); });
    var subs = Repo.all('Submissions').map(Subs.view);
    var prog = Repo.all('Progress').map(function (p) { return pick_(p, ['content_id', 'course_id', 'student_id', 'status', 'score', 'completed_at']); });
    return { courses: courses.map(Cur.courseCard), outlines: outl, profiles: profiles, enrollments: enr, submissions: subs, progress: prog };
  }
};

/* ---------- ROUTES: kursus ---------- */

route_('boot', { roles: ALL }, function (ctx) { return Boot.build(ctx.user); });

route_('course.get', { roles: ALL }, function (ctx, p) {
  var c = Cur.needAccess(ctx.user, p.id);
  var o = { course: Cur.courseCard(c), outline: Cur.outline(c.id) };
  if (ctx.user.role === 'student') o.status = Learn.status(ctx.user, c.id, o.outline);
  return o;
});

route_('course.save', { roles: STAFF }, function (ctx, p) {
  var title = str_(p.title, 160); must_(title.length >= 3, 'Judul kursus minimal 3 karakter.');
  var data = { title: title, description: str_(p.description, 2000), status: p.status === 'Draf' ? 'Draf' : 'Aktif', cover_gradient: str_(p.cover_gradient, 200) || 'linear-gradient(135deg, #1e3a5f 0%, #14b8a6 100%)' };
  if (p.id) {
    var c = Cur.need(p.id);
    if (!Cur.courseOwned(ctx.user, c)) throw new Err('FORBIDDEN', 'Bukan kursus Anda.');
    if (ctx.user.role === 'admin' && p.author_id) { var a = Repo.byId('Profiles', p.author_id); if (a) { data.author_id = a.id; data.author_name = a.name; } }
    var up = Repo.update('Courses', c.id, data); audit_(ctx, 'course.update', c.id, title);
    return Cur.courseCard(up);
  }
  var author = ctx.user;
  if (ctx.user.role === 'admin' && p.author_id) author = Repo.byId('Profiles', p.author_id) || ctx.user;
  var row = Repo.insert('Courses', Object.assign(data, { author_id: author.id, author_name: author.name }));
  audit_(ctx, 'course.create', row.id, title);
  return Cur.courseCard(row);
});

route_('course.delete', { roles: STAFF }, function (ctx, p) {
  var c = Cur.need(p.id); if (!Cur.courseOwned(ctx.user, c)) throw new Err('FORBIDDEN', 'Bukan kursus Anda.');
  var cts = Repo.where('CourseContents', function (x) { return x.course_id === c.id; }), ids = {}; cts.forEach(function (x) { ids[x.id] = 1; });
  Repo.remove('QuizKeys', function (k) { return ids[k.content_id]; });
  Repo.remove('Progress', function (x) { return x.course_id === c.id; });
  Repo.remove('Submissions', function (x) { return x.course_id === c.id; });
  Repo.remove('Enrollments', function (x) { return x.course_id === c.id; });
  Repo.remove('CourseContents', function (x) { return x.course_id === c.id; });
  Repo.remove('CourseModules', function (x) { return x.course_id === c.id; });
  Repo.remove('Courses', function (x) { return x.id === c.id; });
  audit_(ctx, 'course.delete', c.id, c.title);
  return { id: c.id };
});

route_('module.save', { roles: STAFF }, function (ctx, p) {
  Cur.needAccess(ctx.user, p.course_id);
  var title = str_(p.title, 160); must_(title, 'Judul bab wajib diisi.');
  if (p.id) {
    var m = Repo.byId('CourseModules', p.id); must_(m && m.course_id === p.course_id, 'Bab tidak ditemukan.');
    var patch = { title: title, description: str_(p.description, 1000) }; if (p.order_index !== undefined) patch.order_index = num_(p.order_index, 1);
    return pick_(Repo.update('CourseModules', m.id, patch), ['id', 'course_id', 'title', 'description', 'order_index']);
  }
  var n = Repo.where('CourseModules', function (m2) { return m2.course_id === p.course_id; }).length;
  var row = Repo.insert('CourseModules', { course_id: p.course_id, title: title, description: str_(p.description, 1000), order_index: p.order_index !== undefined ? num_(p.order_index, 1) : n + 1 });
  audit_(ctx, 'module.create', row.id, title);
  return pick_(row, ['id', 'course_id', 'title', 'description', 'order_index']);
});

route_('module.delete', { roles: STAFF }, function (ctx, p) {
  var m = Repo.byId('CourseModules', p.id); must_(m, 'Bab tidak ditemukan.');
  Cur.needAccess(ctx.user, m.course_id);
  var cts = Repo.where('CourseContents', function (x) { return x.module_id === m.id; }), ids = {}; cts.forEach(function (x) { ids[x.id] = 1; });
  Repo.remove('QuizKeys', function (k) { return ids[k.content_id]; });
  Repo.remove('Progress', function (x) { return ids[x.content_id]; });
  Repo.remove('Submissions', function (x) { return ids[x.content_id]; });
  Repo.remove('CourseContents', function (x) { return x.module_id === m.id; });
  Repo.remove('CourseModules', function (x) { return x.id === m.id; });
  audit_(ctx, 'module.delete', m.id, m.title);
  return { id: m.id };
});

/* ---------- Konten ---------- */
function splitQuiz_(quiz) {
  var qs = Array.isArray(quiz) ? quiz : [], pub = [], key = [];
  qs.forEach(function (q, i) {
    var id = str_(q.id, 40) || ('q' + (i + 1) + '_' + uid_().slice(0, 6));
    var opts = (Array.isArray(q.options) ? q.options : []).map(function (o) { return str_(o, 500); }).filter(function (o) { return o !== ''; });
    must_(str_(q.question) && opts.length >= 2, 'Setiap soal butuh pertanyaan dan minimal 2 pilihan.');
    var ai = num_(q.answerIndex, 0); must_(ai >= 0 && ai < opts.length, 'Kunci jawaban soal ' + (i + 1) + ' tidak valid.');
    pub.push({ id: id, question: str_(q.question, 2000), options: opts });
    key.push({ id: id, answerIndex: ai, explanation: str_(q.explanation, 2000) });
  });
  return { pub: pub, key: key };
}
function readBody_(c) {
  if (c.body_file_id) {
    return cached_('T_CourseContents', 'body_' + c.body_file_id, 900, function () {
      try { return DriveApp.getFileById(c.body_file_id).getBlob().getDataAsString('UTF-8'); } catch (e) { return ''; }
    });
  }
  return c.content_body || '';
}
function writeBody_(courseId, contentId, html, oldFileId) {
  if (html.length <= BODY_LIMIT) {
    if (oldFileId) { try { DriveApp.getFileById(oldFileId).setTrashed(true); } catch (e) {} }
    return { content_body: html, body_file_id: '' };
  }
  var folder = Drive_.folder('isi-materi'), name = 'body_' + contentId + '.html', f;
  if (oldFileId) { try { f = DriveApp.getFileById(oldFileId); f.setContent(html); return { content_body: '', body_file_id: oldFileId }; } catch (e) {} }
  f = folder.createFile(name, html, 'text/html');
  return { content_body: '', body_file_id: f.getId() };
}
var Drive_ = {
  folder: function (name) {
    var root = DriveApp.getFolderById(needProp_('ROOT_FOLDER_ID'));
    var it = root.getFoldersByName(name);
    return it.hasNext() ? it.next() : root.createFolder(name);
  }
};

route_('content.save', { roles: STAFF }, function (ctx, p) {
  var course = Cur.needAccess(ctx.user, p.course_id);
  var title = str_(p.title, 200); must_(title, 'Judul konten wajib diisi.');
  var type = String(p.type || 'materi'); must_(CONTENT_TYPES.indexOf(type) >= 0, 'Tipe konten tidak dikenal.');
  var html = String(p.content_body || '');
  must_(html.length <= 400000, 'Isi konten terlalu besar (maks 400.000 karakter).');
  var base = {
    module_id: str_(p.module_id, 60), section_name: str_(p.section_name, 160), title: title, type: type,
    duration: str_(p.duration, 40) || '5 Menit', embed_url: str_(p.embed_url, 1000), drive_file_id: str_(p.drive_file_id, 200),
    passing_score: num_(p.passing_score, type === 'pre_exam' ? 60 : 70)
  };
  if (base.module_id) { var m = Repo.byId('CourseModules', base.module_id); must_(m && m.course_id === course.id, 'Bab tidak valid.'); }
  var qz = isQuiz_(type) ? splitQuiz_(p.quiz_data) : { pub: null, key: null };
  if (qz.pub) base.quiz_data = JSON.stringify(qz.pub);
  var row;
  if (p.id) {
    var old = Repo.byId('CourseContents', p.id); must_(old && old.course_id === course.id, 'Konten tidak ditemukan.');
    var bd = writeBody_(course.id, old.id, html, old.body_file_id);
    if (p.order_index !== undefined) base.order_index = num_(p.order_index, 1);
    row = Repo.update('CourseContents', old.id, Object.assign(base, bd));
    audit_(ctx, 'content.update', old.id, title);
  } else {
    var n = Repo.where('CourseContents', function (c) { return c.course_id === course.id && c.module_id === base.module_id; }).length;
    base.course_id = course.id; base.order_index = p.order_index !== undefined ? num_(p.order_index, 1) : n + 1;
    var id = uid_(); base.id = id;
    Object.assign(base, writeBody_(course.id, id, html, ''));
    row = Repo.insert('CourseContents', base);
    audit_(ctx, 'content.create', id, title);
  }
  if (qz.key) Repo.upsert('QuizKeys', row.id, { content_id: row.id, key_json: JSON.stringify(qz.key), updated_at: now_() });
  var o = pick_(row, CONTENT_META);
  return o;
});

route_('content.delete', { roles: STAFF }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.id); must_(c, 'Konten tidak ditemukan.');
  Cur.needAccess(ctx.user, c.course_id);
  if (c.body_file_id) { try { DriveApp.getFileById(c.body_file_id).setTrashed(true); } catch (e) {} }
  Repo.remove('QuizKeys', function (k) { return k.content_id === c.id; });
  Repo.remove('Progress', function (x) { return x.content_id === c.id; });
  Repo.remove('Submissions', function (x) { return x.content_id === c.id; });
  Repo.remove('CourseContents', function (x) { return x.id === c.id; });
  audit_(ctx, 'content.delete', c.id, c.title);
  return { id: c.id };
});

route_('content.reorder', { roles: STAFF }, function (ctx, p) {     // items:[{id,module_id,order_index}]
  Cur.needAccess(ctx.user, p.course_id);
  (p.items || []).slice(0, 300).forEach(function (it) {
    var c = Repo.byId('CourseContents', it.id);
    if (c && c.course_id === p.course_id) Repo.update('CourseContents', c.id, { module_id: str_(it.module_id, 60), order_index: num_(it.order_index, 1) });
  });
  (p.modules || []).slice(0, 100).forEach(function (it) {
    var m = Repo.byId('CourseModules', it.id);
    if (m && m.course_id === p.course_id) Repo.update('CourseModules', m.id, { order_index: num_(it.order_index, 1) });
  });
  return { ok: 1 };
});

/* Detail konten: siswa hanya bila tidak terkunci; staf mendapat kunci jawaban */
route_('content.get', { roles: ALL }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.id); must_(c, 'Konten tidak ditemukan.');
  var course = Cur.needAccess(ctx.user, c.course_id);
  var out = pick_(c, CONTENT_META);
  out.body = readBody_(c);
  if (ctx.user.role === 'student') {
    var st = Learn.status(ctx.user, course.id);
    var info = st.byId[c.id];
    if (!info || info.locked) throw new Err('LOCKED', info && info.reason ? info.reason : 'Unit ini masih terkunci.');
    Learn.markOpen(ctx.user, c.id);
    if (isQuiz_(c.type)) out.quiz_count = (JSON.parse(c.quiz_data || '[]')).length;
    out.target_seconds = Learn.targetSeconds(c);
  } else if (isQuiz_(c.type)) {
    var pub = JSON.parse(c.quiz_data || '[]'), k = Repo.byId('QuizKeys', c.id), keys = k ? JSON.parse(k.key_json) : [], km = indexBy_(keys, 'id');
    out.quiz_data = pub.map(function (q) { var kk = km[q.id] || {}; return { id: q.id, question: q.question, options: q.options, answerIndex: num_(kk.answerIndex, 0), explanation: kk.explanation || '' }; });
  }
  return out;
});

/* ---------- Pendaftaran siswa ke kursus ---------- */
route_('enroll.set', { roles: STAFF }, function (ctx, p) {            // course_id, student_ids[] (menambah)
  var c = Cur.needAccess(ctx.user, p.course_id);
  var have = {}; Repo.where('Enrollments', function (e) { return e.course_id === c.id; }).forEach(function (e) { have[e.student_id] = 1; });
  var add = [];
  (p.student_ids || []).slice(0, 500).forEach(function (sid) {
    var s = Repo.byId('Profiles', sid);
    if (s && s.role === 'student' && !have[sid]) { have[sid] = 1; add.push({ course_id: c.id, student_id: sid, enrolled_at: now_() }); }
  });
  Repo.insertMany('Enrollments', add);
  add.forEach(function (e) {
    var s = Repo.byId('Profiles', e.student_id);
    after_(ctx, 'notif', Notif.make('course_enrolled', s, { kursus: c.title, tutor: c.author_name }));
  });
  audit_(ctx, 'enroll.add', c.id, add.length + ' siswa');
  return { added: add.length };
});

route_('enroll.remove', { roles: STAFF }, function (ctx, p) {
  var c = Cur.needAccess(ctx.user, p.course_id);
  Repo.remove('Enrollments', function (e) { return e.course_id === c.id && e.student_id === p.student_id; });
  audit_(ctx, 'enroll.remove', c.id, p.student_id);
  return { ok: 1 };
});
