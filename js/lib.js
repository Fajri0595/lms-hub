/* lib.js — logika bersama sisi klien: progres, penguncian (cermin server, hanya untuk tampilan), mutasi optimistik */
const L = {
  isQuiz: t => ['pre_exam', 'evaluasi', 'post_exam', 'kuis_popup', 'kuis', 'latihan'].includes(String(t).toLowerCase()),
  isTask: t => ['tugas', 'tugas_drive', 'tugas_zoom'].includes(String(t).toLowerCase()),
  typeLabel: t => ({ pre_exam: 'Pre-Exam', materi: 'Materi', video: 'Video', kuis_popup: 'Kuis Popup', evaluasi: 'Evaluasi', post_exam: 'Post-Exam', tugas: 'Tugas', tugas_drive: 'Tugas Google Drive', tugas_zoom: 'Tugas Zoom', refleksi: 'Refleksi', sertifikat: 'Sertifikat', kaidah: 'Kaidah', latihan: 'Latihan', kuis: 'Kuis' }[String(t).toLowerCase()] || t),
  typeIcon: t => { t = String(t).toLowerCase(); return L.isQuiz(t) ? 'checksq' : L.isTask(t) ? (t === 'tugas_zoom' ? 'video' : 'upload') : ({ video: 'play', sertifikat: 'award', refleksi: 'edit' }[t] || 'file'); },
  typeTax: t => { t = String(t).toLowerCase(); if (t === 'video') return 'video'; if (t === 'kaidah') return 'kaidah'; if (t === 'latihan') return 'latihan'; if (L.isQuiz(t)) return 'kuis'; if (L.isTask(t)) return 'tugas'; if (t === 'refleksi' || t === 'sertifikat') return 'kaidah'; return 'materi'; },
  progMap(courseId) { const m = {}; D.progress().filter(p => p.course_id === courseId && (S.user.role !== 'student' || true)).forEach(p => { m[p.content_id] = p; }); return m; },
  /** Status unit untuk siswa (cermin Learn.status server) */
  status(courseId) {
    const ol = D.outline(courseId), flat = ol.contents, prog = L.progMap(courseId), subs = {}; D.subs().filter(s => s.course_id === courseId).forEach(s => { subs[s.content_id] = s; });
    const done = c => prog[c.id] && prog[c.id].status === 'Selesai', by = {}; let n = 0;
    flat.forEach((c, i) => {
      let locked = false, reason = '';
      if (S.user.role === 'student' && i > 0) {
        if (!done(flat[i - 1])) { locked = true; reason = `Selesaikan “${flat[i - 1].title}” terlebih dahulu.`; }
        else if (c.chapter) for (let j = 0; j < i; j++) { const u = flat[j]; if (u.chapter && u.chapter !== c.chapter && L.isTask(u.type)) { const s = subs[u.id]; if (!(done(u) && s && s.approval_status === 'approved')) { locked = true; reason = `Tugas “${u.title}” pada bab “${u.chapter}” belum disetujui Tutor.`; break; } } }
      }
      const d = done(c); if (d) n++; by[c.id] = { locked, reason, done: d, status: prog[c.id] ? prog[c.id].status : '', score: prog[c.id] ? prog[c.id].score : null };
    });
    return { by, done: n, total: flat.length, pct: flat.length ? Math.round(n / flat.length * 100) : 0 };
  },
  chapters(courseId) {
    const ol = D.outline(courseId), out = [], seen = {};
    ol.contents.forEach(c => { const k = c.module_id || ('s:' + (c.section_name || '')); if (!seen[k]) { seen[k] = { id: c.module_id || '', title: c.chapter || 'Umum', units: [] }; out.push(seen[k]); } seen[k].units.push(c); });
    ol.modules.forEach(m => { if (!seen[m.id]) out.push({ id: m.id, title: m.title, units: [] }); });
    return out.sort((a, b) => { const ia = ol.modules.findIndex(m => m.id === a.id), ib = ol.modules.findIndex(m => m.id === b.id); return (ia < 0 ? -1 : ia) - (ib < 0 ? -1 : ib); });
  },
  courseStats(courseId) {
    const total = D.outline(courseId).contents.length, enr = D.enrollments().filter(e => e.course_id === courseId), prog = D.progress().filter(p => p.course_id === courseId && p.status === 'Selesai');
    const per = {}; prog.forEach(p => { per[p.student_id] = (per[p.student_id] || 0) + 1; });
    const avg = enr.length && total ? Math.round(enr.reduce((a, e) => a + Math.min(100, (per[e.student_id] || 0) / total * 100), 0) / enr.length) : 0;
    return { total, students: enr.length, avg, completed: enr.filter(e => total && (per[e.student_id] || 0) >= total).length };
  },
  /** mutasi optimistik: ubah state → UI instan → API; gagal = rollback */
  async mut(optim, apiFn) {
    const snap = JSON.stringify(S.boot); optim(); saveSession(); updateBadges(); rerender();
    try { return await apiFn(); } catch (e) { S.boot = JSON.parse(snap); saveSession(); updateBadges(); rerender(); toast(e.message, 'err'); throw e; }
  },
  grad: ['linear-gradient(135deg,#1e3a5f 0%,#14b8a6 100%)', 'linear-gradient(135deg,#0a0085 0%,#6df5e1 100%)', 'linear-gradient(135deg,#022448 0%,#455f87 100%)', 'linear-gradient(135deg,#006b5f 0%,#71f8e4 100%)', 'linear-gradient(135deg,#7c2d12 0%,#f59e0b 100%)', 'linear-gradient(135deg,#4c1d95 0%,#ec4899 100%)']
};
const subStatus = s => s.approval_status === 'approved' ? ['ok', 'Disetujui'] : s.approval_status === 'rejected' ? ['err', 'Perlu Revisi'] : s.type === 'zoom' && s.schedule_status === 'proposed' ? ['info', 'Usulan Jadwal'] : s.type === 'zoom' && s.schedule_status === 'rescheduled' ? ['info', 'Jadwal Ulang'] : s.type === 'zoom' && s.schedule_status === 'confirmed' ? ['teal', 'Zoom Terkonfirmasi'] : ['warn', 'Menunggu Review'];
