/**
 * LMS HUB — Submissions.gs
 * Tugas Drive & Zoom: pengajuan siswa, persetujuan Tutor (rubrik/nilai/umpan balik), jadwal Zoom.
 * enum: approval_status pending|approved|rejected; schedule_status proposed|confirmed|rescheduled|completed
 */
var Subs = {
  view: function (s) {
    var st = Repo.byId('Profiles', s.student_id);
    var o = pick_(s, ['id', 'course_id', 'module_id', 'content_id', 'student_id', 'tutor_id', 'type', 'drive_url', 'student_notes', 'zoom_url', 'zoom_meeting_time', 'schedule_status', 'approval_status', 'score', 'tutor_feedback', 'submitted_at', 'reviewed_at', 'updated_at']);
    o.student_name = st ? st.name : '-'; o.student_class = st ? st.class_name : '';
    return o;
  },
  needOwned: function (user, id) {
    var s = Repo.byId('Submissions', id); must_(s, 'Pengajuan tidak ditemukan.');
    var c = Repo.byId('Courses', s.course_id);
    if (user.role === 'student' ? s.student_id !== user.id : !(c && Cur.courseOwned(user, c))) throw new Err('FORBIDDEN', 'Tidak punya akses ke pengajuan ini.');
    return s;
  },
  okUrl: function (u) { u = str_(u, 1000); return /^https:\/\/[^\s]+$/i.test(u) ? u : ''; }
};

route_('sub.submit', { roles: ['student'] }, function (ctx, p) {
  var c = Repo.byId('CourseContents', p.content_id); must_(c && isTask_(c.type), 'Unit tugas tidak ditemukan.');
  var course = Learn.needUnlocked(ctx.user, c), kind = taskKind_(c.type), now = now_();
  var ex = Repo.find('Submissions', function (s) { return s.student_id === ctx.user.id && s.content_id === c.id; });
  if (ex && ex.approval_status === 'approved') throw new Err('CONFLICT', 'Tugas ini sudah disetujui Tutor.');
  var patch = { type: kind, student_notes: str_(p.student_notes, 2000), approval_status: 'pending', score: '', tutor_feedback: '', reviewed_at: '', updated_at: now, submitted_at: now };
  if (kind === 'drive') {
    patch.drive_url = Subs.okUrl(p.drive_url); must_(patch.drive_url, 'Tautan Google Drive wajib diawali https://');
  } else {
    var t = str_(p.zoom_meeting_time, 40); must_(t && !isNaN(new Date(t).getTime()), 'Pilih waktu pertemuan Zoom yang valid.');
    must_(new Date(t).getTime() > Date.now() - 3600000, 'Waktu pertemuan tidak boleh di masa lalu.');
    patch.zoom_meeting_time = new Date(t).toISOString(); patch.schedule_status = ex ? 'rescheduled' : 'proposed'; patch.zoom_url = ex ? ex.zoom_url : '';
  }
  var row;
  if (ex) row = Repo.update('Submissions', ex.id, patch);
  else row = Repo.insert('Submissions', Object.assign({ course_id: course.id, module_id: c.module_id || '', content_id: c.id, student_id: ctx.user.id, tutor_id: course.author_id }, patch));
  Learn.save(ctx.user, c, { status: 'Menunggu Review', score: 0, notes: 'Menunggu persetujuan Tutor' });
  var tutor = Repo.byId('Profiles', course.author_id);
  if (tutor) after_(ctx, 'notif', Notif.make(kind === 'zoom' ? 'zoom_proposed' : 'task_submitted', tutor, { siswa: ctx.user.name, kursus: course.title, unit: c.title, waktu: row.zoom_meeting_time ? fmtWib_(row.zoom_meeting_time) : '' }));
  audit_(ctx, 'sub.submit', row.id, c.title);
  return Subs.view(row);
});

route_('sub.list', { roles: ALL }, function (ctx) {
  var rows;
  if (ctx.user.role === 'student') rows = Repo.where('Submissions', function (s) { return s.student_id === ctx.user.id; });
  else { var own = {}; Cur.coursesFor(ctx.user).forEach(function (c) { own[c.id] = 1; }); rows = Repo.where('Submissions', function (s) { return own[s.course_id]; }); }
  return rows.map(Subs.view);
});

route_('sub.review', { roles: STAFF }, function (ctx, p) {
  var s = Subs.needOwned(ctx.user, p.id);
  var dec = p.decision === 'approved' ? 'approved' : (p.decision === 'rejected' ? 'rejected' : ''); must_(dec, 'Keputusan harus approved atau rejected.');
  var score = p.score === '' || p.score === undefined ? '' : Math.max(0, Math.min(100, Math.round(num_(p.score, 0))));
  if (dec === 'approved') must_(score !== '', 'Isi nilai (0–100) untuk menyetujui.');
  var fb = str_(p.feedback, 3000); if (dec === 'rejected') must_(fb.length >= 5, 'Tuliskan alasan/umpan balik agar siswa bisa merevisi.');
  var patch = { approval_status: dec, score: score, tutor_feedback: fb, reviewed_at: now_(), updated_at: now_() };
  if (s.type === 'zoom' && dec === 'approved') patch.schedule_status = 'completed';
  var up = Repo.update('Submissions', s.id, patch);
  var c = Repo.byId('CourseContents', s.content_id), st = Repo.byId('Profiles', s.student_id), course = Repo.byId('Courses', s.course_id);
  var pr = Repo.find('Progress', function (x) { return x.student_id === s.student_id && x.content_id === s.content_id; });
  var pp = { status: dec === 'approved' ? 'Selesai' : 'Perlu Revisi', score: score === '' ? 0 : score, notes: fb, completed_at: now_() };
  if (pr) Repo.update('Progress', pr.id, pp); else Repo.insert('Progress', Object.assign({ course_id: s.course_id, content_id: s.content_id, student_id: s.student_id }, pp));
  if (st && p.notify !== false) after_(ctx, 'notif', Notif.make(dec === 'approved' ? 'task_approved' : 'task_rejected', st, { kursus: course ? course.title : '', unit: c ? c.title : '', nilai: String(score), catatan: fb, tutor: ctx.user.name }));
  audit_(ctx, 'sub.' + dec, s.id, (c ? c.title : '') + ' · ' + (st ? st.name : ''));
  return Subs.view(up);
});

route_('sub.zoom', { roles: STAFF }, function (ctx, p) {           // konfirmasi / jadwal ulang / tautan Zoom
  var s = Subs.needOwned(ctx.user, p.id); must_(s.type === 'zoom', 'Bukan tugas Zoom.');
  var st = ['confirmed', 'rescheduled', 'completed'].indexOf(p.status) >= 0 ? p.status : 'confirmed';
  var patch = { schedule_status: st, updated_at: now_() };
  if (p.zoom_url !== undefined) { var z = Subs.okUrl(p.zoom_url); must_(!p.zoom_url || z, 'Tautan Zoom harus diawali https://'); patch.zoom_url = z; }
  if (p.zoom_meeting_time) { must_(!isNaN(new Date(p.zoom_meeting_time).getTime()), 'Waktu tidak valid.'); patch.zoom_meeting_time = new Date(p.zoom_meeting_time).toISOString(); }
  var up = Repo.update('Submissions', s.id, patch);
  var student = Repo.byId('Profiles', s.student_id), course = Repo.byId('Courses', s.course_id), c = Repo.byId('CourseContents', s.content_id);
  if (student && st !== 'completed') after_(ctx, 'notif', Notif.make('zoom_confirmed', student, { kursus: course ? course.title : '', unit: c ? c.title : '', tutor: ctx.user.name, waktu: fmtWib_(up.zoom_meeting_time), link: up.zoom_url || '(menyusul)' }));
  audit_(ctx, 'sub.zoom.' + st, s.id, '');
  return Subs.view(up);
});

function fmtWib_(iso) { try { return Utilities.formatDate(new Date(iso), APP.tz, 'dd MMM yyyy HH:mm') + ' WIB'; } catch (e) { return String(iso); } }
