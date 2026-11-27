/**
 * LMS HUB — Migrasi.gs  (Supabase → Google Sheets, aman diulang)
 * Cara: ekspor tiap tabel Supabase sebagai CSV, unggah ke satu folder Drive, isi Script Property
 * IMPORT_FOLDER_ID, lalu jalankan migrasiDryRun() (hanya laporan) → migrasiJalankan().
 * ID asli (UUID) dipertahankan → idempoten: baris yang sudah ada dilewati (delta sync). Email → huruf kecil, HP → 62xxxx.
 * Tidak ada kata sandi/auth.users yang dibawa: login kini hanya Google dengan email di Profiles.
 */
var MIG_FILES = [
  ['profiles.csv', 'Profiles'], ['courses.csv', 'Courses'], ['course_modules.csv', 'CourseModules'],
  ['course_contents.csv', 'CourseContents'], ['enrollments.csv', 'Enrollments'], ['progress.csv', 'Progress'],
  ['assignment_submissions.csv', 'Submissions']
];

function migReadCsv_(folder, fname) {
  var it = folder.getFilesByName(fname);
  if (!it.hasNext()) return null;
  var rows = Utilities.parseCsv(it.next().getBlob().getDataAsString('UTF-8'));
  if (rows.length < 2) return [];
  var h = rows[0].map(function (x) { return String(x).trim(); }), out = [];
  for (var i = 1; i < rows.length; i++) { var o = {}; for (var j = 0; j < h.length; j++) o[h[j]] = rows[i][j] === undefined ? '' : rows[i][j]; out.push(o); }
  return out;
}
function migJson_(s) { if (!s) return null; try { return JSON.parse(s); } catch (e) { return null; } }

var MIG_MAP = {
  Profiles: function (r) {
    var role = ['admin', 'educator', 'student'].indexOf(r.role) >= 0 ? r.role : 'student';
    return { id: r.id, name: r.name, email: lc_(r.email), role: role, subject: r.subject || 'Umum', class_name: r.class_name || '', teacher_id: r.teacher_id || '', phone: r.phone || '', whatsapp: normPhone_(r.whatsapp || r.phone), status: r.status || 'Aktif', wa_optout: '', created_at: r.created_at || now_() };
  },
  Courses: function (r) { return pick_(r, ['id', 'title', 'description', 'author_id', 'author_name', 'status', 'cover_gradient', 'created_at']); },
  CourseModules: function (r) { return { id: r.id, course_id: r.course_id, title: r.title, description: r.description, order_index: Number(r.order_index) || 1, created_at: r.created_at }; },
  CourseContents: function (r) {
    var qd = migJson_(r.quiz_data), split = Array.isArray(qd) ? splitQuizSafe_(qd) : null;
    var html = String(r.content_body || ''), big = html.length > BODY_LIMIT;
    return {
      row: { id: r.id, course_id: r.course_id, module_id: r.module_id || '', section_name: r.section_name || '', title: r.title, type: r.type || 'materi', duration: r.duration || '5 Menit', order_index: Number(r.order_index) || 1, embed_url: r.embed_url || '', drive_file_id: r.drive_file_id || '', content_body: big ? '' : html, body_file_id: '', quiz_data: split ? JSON.stringify(split.pub) : '', passing_score: Number(r.passing_score) || 70, created_at: r.created_at },
      key: split ? split.key : null, bigBody: big ? html : null
    };
  },
  Enrollments: function (r) { return pick_(r, ['id', 'course_id', 'student_id', 'enrolled_at']); },
  Progress: function (r) { return { id: r.id, course_id: r.course_id, content_id: r.content_id, student_id: r.student_id, status: r.status || 'Selesai', score: Number(r.score) || 0, correct_answers: Number(r.correct_answers) || 0, wrong_answers: Number(r.wrong_answers) || 0, time_spent_seconds: Number(r.time_spent_seconds) || 0, answers_data: (r.answers_data || '').slice(0, 45000), notes: r.notes || '', completed_at: r.completed_at }; },
  Submissions: function (r) { return pick_(r, ['id', 'course_id', 'module_id', 'content_id', 'student_id', 'tutor_id', 'type', 'drive_url', 'student_notes', 'zoom_url', 'zoom_meeting_time', 'schedule_status', 'approval_status', 'score', 'tutor_feedback', 'submitted_at', 'reviewed_at', 'updated_at']); }
};
function splitQuizSafe_(qd) {
  var pub = [], key = [];
  qd.forEach(function (q, i) {
    var opts = (q.options || []).map(String), id = q.id || ('q' + (i + 1));
    if (!q.question || opts.length < 2) return;
    pub.push({ id: id, question: String(q.question), options: opts });
    key.push({ id: id, answerIndex: Number(q.answerIndex) || 0, explanation: q.explanation || '' });
  });
  return { pub: pub, key: key };
}

function migrasi_(dry) {
  _PROPS = null;
  var fid = needProp_('IMPORT_FOLDER_ID'), folder = DriveApp.getFolderById(fid), report = [];
  MIG_FILES.forEach(function (f) {
    var rows = migReadCsv_(folder, f[0]), name = f[1];
    if (rows === null) { report.push({ berkas: f[0], status: 'tidak ditemukan (dilewati)' }); return; }
    var have = {}; Repo.all(name).forEach(function (r) { have[r.id] = 1; });
    var baru = [], lewat = 0, keys = [], galat = 0;
    rows.forEach(function (r) {
      try {
        if (!r.id || have[r.id]) { lewat++; return; }
        var m = MIG_MAP[name](r);
        if (name === 'CourseContents') {
          if (m.bigBody) { if (!dry) { var file = Drive_.folder('isi-materi').createFile('body_' + r.id + '.html', m.bigBody, 'text/html'); m.row.body_file_id = file.getId(); } }
          if (m.key) keys.push({ content_id: r.id, key_json: JSON.stringify(m.key), updated_at: now_() });
          m = m.row;
        }
        if (name === 'Profiles' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) { galat++; return; }
        have[r.id] = 1; baru.push(m);
      } catch (e) { galat++; }
    });
    if (!dry) {
      for (var i = 0; i < baru.length; i += 500) Repo.insertMany(name, baru.slice(i, i + 500));
      if (keys.length) Repo.insertMany('QuizKeys', keys);
    }
    report.push({ berkas: f[0], tabel: name, dibaca: rows.length, baru: baru.length, dilewati: lewat, galat: galat });
  });
  if (!dry) { try { CRM.syncAll(); } catch (e) {} }
  var txt = (dry ? '[UJI COBA — tidak ada data ditulis]\n' : '[MIGRASI SELESAI]\n') + report.map(function (r) { return JSON.stringify(r); }).join('\n');
  Logger.log(txt); return report;
}
function migrasiDryRun() { return migrasi_(true); }
function migrasiJalankan() { return migrasi_(false); }
