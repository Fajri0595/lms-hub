/**
 * LMS HUB — Learn.gs
 * Aturan belajar yang DIPUTUSKAN SERVER: penguncian berurutan + gerbang bab,
 * kuis diacak & dinilai di server, timer materi (>=80% durasi), refleksi, sertifikat.
 */
var Learn = {
  targetSeconds: function (c) {                      // port parseDurationSeconds v2.0
    var d = String(c.duration || '').toLowerCase(), m = d.match(/\d+(\.\d+)?/);
    if (m) {
      var v = parseFloat(m[0]);
      if (/detik|sec/.test(d)) return Math.max(5, Math.round(v));
      if (/jam|hour/.test(d)) return Math.max(60, Math.round(v * 3600));
      return Math.max(10, Math.round(v * 60));
    }
    var body = String(c.content_body || '').replace(/<[^>]*>/g, ' ').trim();
    var words = body.split(/\s+/).filter(Boolean).length;
    if (words > 10) return Math.max(30, Math.round(words / 180 * 60));
    return 60;
  },
  quizMinutes: function (c) { var m = String(c.duration || '').match(/\d+/); return m ? Math.max(1, Number(m[0])) : 15; },
  markOpen: function (user, cid) {
    var k = 'open_' + user.id + '_' + cid;
    if (CacheX.get(k) === null) CacheX.put(k, Date.now(), 21600);
  },
  openedAt: function (user, cid) { return CacheX.get('open_' + user.id + '_' + cid); },

  progMap: function (user, courseId) {
    var m = {}; Repo.where('Progress', function (p) { return p.student_id === user.id && p.course_id === courseId; }).forEach(function (p) { m[p.content_id] = p; });
    return m;
  },
  /** Status semua unit: selesai/terkunci + alasan. */
  status: function (user, courseId, outline) {
    outline = outline || Cur.outline(courseId);
    var flat = outline.contents, prog = this.progMap(user, courseId);
    var subs = {}; Repo.where('Submissions', function (s) { return s.student_id === user.id && s.course_id === courseId; }).forEach(function (s) { subs[s.content_id] = s; });
    var staff = user.role !== 'student', byId = {}, doneN = 0;
    var isDone = function (c) { var p = prog[c.id]; return !!p && p.status === 'Selesai'; };
    flat.forEach(function (c, idx) {
      var locked = false, reason = '', p = prog[c.id];
      if (!staff && idx > 0) {
        var prev = flat[idx - 1];
        if (!isDone(prev)) { locked = true; reason = 'Selesaikan "' + prev.title + '" terlebih dahulu.'; }
        else if (c.chapter) {
          for (var i = 0; i < idx; i++) {
            var u = flat[i];
            if (u.chapter && u.chapter !== c.chapter && isTask_(u.type)) {
              var s = subs[u.id];
              if (!(isDone(u) && s && s.approval_status === 'approved')) { locked = true; reason = 'Tugas "' + u.title + '" pada bab "' + u.chapter + '" belum disetujui Tutor.'; break; }
            }
          }
        }
      }
      var done = isDone(c); if (done) doneN++;
      byId[c.id] = { locked: locked, reason: reason, done: done, status: p ? p.status : '', score: p ? p.score : null };
    });
    return { byId: byId, done: doneN, total: flat.length, pct: flat.length ? Math.round(doneN / flat.length * 100) : 0 };
  },
  needUnlocked: function (user, c) {
    var course = Cur.needAccess(user, c.course_id);
    var st = this.status(user, course.id), i = st.byId[c.id];
    if (!i) throw new Err('NOT_FOUND', 'Unit tidak ditemukan.');
    if (i.locked) throw new Err('LOCKED', i.reason);
    return course;
  },
  save: function (user, c, patch) {
    var ex = Repo.find('Progress', function (p) { return p.student_id === user.id && p.content_id === c.id; });
    patch.completed_at = now_();
    if (ex) return Repo.update('Progress', ex.id, patch);
    return Repo.insert('Progress', Object.assign({ course_id: c.course_id, content_id: c.id, student_id: user.id }, patch));
  },
  /** Setelah unit selesai: bila semua selesai, kirim notifikasi kursus tuntas (sekali). */
  afterDone: function (ctx, course) {
    var st = this.status(ctx.user, course.id);
    if (st.total > 0 && st.done === st.total) {
      var flag = 'done_' + ctx.user.id + '_' + course.id;
      if (!Conf.get(flag)) {
        Conf.set(flag, now_());
        after_(ctx, 'notif', Notif.make('course_completed', ctx.user, { kursus: course.title }));
        var tutor = Repo.byId('Profiles', course.author_id);
        if (tutor) after_(ctx, 'notif', Notif.make('course_completed_tutor', tutor, { siswa: ctx.user.name, kursus: course.title }));
      }
    }
    return st;
  }
};

/* ---- progress.complete: materi / video / kaidah / refleksi / sertifikat ---- */
route_('progress.complete', { roles: ['student'] }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.content_id); must_(c, 'Unit tidak ditemukan.');
  var course = Learn.needUnlocked(ctx.user, c), t = lc_(c.type);
  if (isQuiz_(t) || isTask_(t)) throw new Err('VALIDATION', 'Unit ini diselesaikan lewat kuis/pengumpulan tugas.');
  var patch = { status: 'Selesai', score: 100, time_spent_seconds: Math.max(0, Math.round(num_(p.time_spent, 0))), notes: str_(p.notes, 2000) };
  if (t === 'refleksi') must_(patch.notes.length >= 10, 'Tulis refleksi minimal 10 karakter.');
  else if (t === 'sertifikat') {
    var st0 = Learn.status(ctx.user, course.id), allOther = true;
    Cur.outline(course.id).contents.forEach(function (x) { if (x.id !== c.id && !(st0.byId[x.id] && st0.byId[x.id].done)) allOther = false; });
    must_(allOther, 'Selesaikan seluruh unit sebelum mengambil sertifikat.');
  } else {
    var target = Learn.targetSeconds(c), opened = Learn.openedAt(ctx.user, c.id);
    var elapsed = opened ? (Date.now() - opened) / 1000 : 0;
    var need = Math.max(3, Math.floor(target * 0.8) - 3);                    // toleransi jaringan 3 dtk
    if (elapsed < need) throw new Err('VALIDATION', 'Waktu belajar belum cukup (minimal 80% durasi). Sisa ± ' + Math.ceil(need - elapsed) + ' detik.');
    patch.time_spent_seconds = Math.round(Math.max(elapsed, patch.time_spent_seconds));
  }
  Learn.save(ctx.user, c, patch);
  var st = Learn.afterDone(ctx, course);
  return { status: 'Selesai', progress: st };
});

/* ---- kuis ---- */
function shuffle_(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

route_('quiz.start', { roles: ['student'] }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.content_id); must_(c && isQuiz_(c.type), 'Unit kuis tidak ditemukan.');
  Learn.needUnlocked(ctx.user, c);
  var pub = JSON.parse(c.quiz_data || '[]'); must_(pub.length > 0, 'Kuis ini belum memiliki soal. Hubungi Tutor.');
  var qs = shuffle_(pub).map(function (q) {
    var order = shuffle_(q.options.map(function (_, i) { return i; }));
    return { id: q.id, question: q.question, order: order, options: order.map(function (i) { return q.options[i]; }) };
  });
  var secs = Learn.quizMinutes(c) * 60, start = Date.now();
  CacheX.put('qs_' + ctx.user.id + '_' + c.id, { start: start, deadline: start + secs * 1000, qs: qs }, Math.max(1800, secs + 600));
  return { content_id: c.id, seconds: secs, passing: num_(c.passing_score, lc_(c.type) === 'pre_exam' ? 60 : 70), questions: qs.map(function (q) { return { id: q.id, question: q.question, options: q.options }; }) };
});

route_('quiz.submit', { roles: ['student'] }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.content_id); must_(c && isQuiz_(c.type), 'Unit kuis tidak ditemukan.');
  var course = Learn.needUnlocked(ctx.user, c);
  var key = 'qs_' + ctx.user.id + '_' + c.id, sess = CacheX.get(key);
  if (!sess) throw new Err('LOCKED', 'Sesi kuis tidak ditemukan atau sudah berakhir. Mulai kuis lagi.');
  if (Date.now() > sess.deadline + 30000) { CacheX.del(key); throw new Err('LOCKED', 'Waktu pengerjaan habis. Mulai kuis lagi.'); }
  var ans = p.answers || {}, k = Repo.byId('QuizKeys', c.id), km = indexBy_(k ? JSON.parse(k.key_json) : [], 'id');
  var correct = 0, review = [];
  sess.qs.forEach(function (q) {
    var kk = km[q.id] || { answerIndex: 0, explanation: '' };
    var chosen = ans[q.id] === undefined || ans[q.id] === null ? -1 : Number(ans[q.id]);
    var chosenOrig = (chosen >= 0 && chosen < q.order.length) ? q.order[chosen] : -1;
    var ok = chosenOrig === kk.answerIndex; if (ok) correct++;
    review.push({ id: q.id, question: q.question, options: q.options, answerIndex: q.order.indexOf(kk.answerIndex), userAnswer: chosen, explanation: kk.explanation || '' });
  });
  var total = sess.qs.length, wrong = total - correct, score = total ? Math.round(correct / total * 100) : 0;
  var pre = lc_(c.type) === 'pre_exam', pass = num_(c.passing_score, pre ? 60 : 70), passed = score >= pass;
  var notes = pre
    ? (passed ? 'Pemahaman awal Anda sudah baik. Pelajari modul kelas secara komprehensif.' : 'Nilai awal di bawah batas. Pelajari materi lalu kerjakan ulang.')
    : (passed ? 'Luar biasa! Kompetensi pada unit ini sudah dikuasai.' : 'Nilai masih di bawah batas kelulusan. Pelajari kembali materi dan kerjakan ulang.');
  var elapsed = Math.max(5, Math.round((Date.now() - sess.start) / 1000));
  var prev = Repo.find('Progress', function (x) { return x.student_id === ctx.user.id && x.content_id === c.id; });
  var keepBest = prev && prev.status === 'Selesai' && !passed;            // jangan menurunkan unit yang sudah lulus
  if (!keepBest) {
    var ad = JSON.stringify({ submittedAt: now_(), questions: review });
    Learn.save(ctx.user, c, { status: passed ? 'Selesai' : 'Perlu Revisi', score: score, correct_answers: correct, wrong_answers: wrong, time_spent_seconds: elapsed, notes: notes, answers_data: ad.length < 45000 ? ad : '' });
  }
  CacheX.del(key);
  var st = passed ? Learn.afterDone(ctx, course) : null;
  return { score: score, correct: correct, wrong: wrong, passed: passed, passing: pass, notes: notes, review: passed ? review : null, progress: st };
});

route_('quiz.review', { roles: ['student'] }, function (ctx, p) {
  var pr = Repo.find('Progress', function (x) { return x.student_id === ctx.user.id && x.content_id === p.content_id; });
  if (!pr || pr.status !== 'Selesai') throw new Err('FORBIDDEN', 'Pembahasan terbuka setelah Anda lulus unit ini.');
  var d = {}; try { d = JSON.parse(pr.answers_data || '{}'); } catch (e) {}
  return { score: pr.score, correct: pr.correct_answers, wrong: pr.wrong_answers, review: d.questions || [] };
});
