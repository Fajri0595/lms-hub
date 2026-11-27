/* v-dash.js — Ikhtisar (Admin/Tutor/Siswa), daftar course, tugas siswa, capaian */
const kpi = (lbl, val, sub, cls = '', ic = '') => `<div class="kpi ${cls}"><div class="lbl"><span>${lbl}</span>${ic ? icon(ic) : ''}</div><div class="val">${val}</div><div class="ksub">${sub}</div></div>`;
const courseCard = (c, opts = {}) => {
  const st = S.user.role === 'student' ? L.status(c.id) : null, cs = L.courseStats(c.id), g = c.cover_gradient || L.grad[0];
  const pct = st ? st.pct : cs.avg;
  return `<article class="card pad0" style="overflow:hidden;display:flex;flex-direction:column"><div style="background:${esc(g)};height:96px;position:relative;padding:.8rem 1rem;color:#fff;display:flex;align-items:flex-end;justify-content:space-between">${c.status !== 'Aktif' ? `<span class="badge" style="position:absolute;top:.6rem;right:.6rem">${esc(c.status)}</span>` : ''}<span class="badge" style="background:rgba(255,255,255,.2);color:#fff">${cs.total} unit</span></div>
  <div style="padding:1rem 1.1rem;display:flex;flex-direction:column;gap:.55rem;flex:1"><h4>${esc(c.title)}</h4><div class="small muted trunc">${icon('user', 'sm')} ${esc(c.author_name)}${isStaff() ? ` · ${cs.students} siswa` : ''}</div>
  <p class="small muted" style="margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(c.description || 'Belum ada deskripsi.')}</p>
  <div><div class="row between xs muted" style="margin-bottom:.25rem"><span>${st ? 'Progres belajar' : 'Rata-rata progres siswa'}</span><b>${pct}%</b></div><div class="progress"><i style="width:${pct}%"></i></div></div>
  <div class="row" style="margin-top:auto;padding-top:.4rem">${opts.actions || `<a class="btn primary grow" href="#/learn/${c.id}">${pct >= 100 ? 'Tinjau Kembali' : pct > 0 ? 'Lanjutkan' : 'Mulai Belajar'} ${icon('arr', 'sm')}</a>`}</div></div></article>`;
};

Views.dash = {
  title: 'Ikhtisar',
  render(v) {
    const r = S.user.role; v.innerHTML = r === 'student' ? this.student() : r === 'educator' ? this.staff(false) : this.staff(true); this.bind(v);
  },
  staff(admin) {
    const cs = D.courses(), subs = D.subs(), pend = subs.filter(s => s.approval_status === 'pending'), stu = D.students(), cfg = D.cfg();
    const act = subs.filter(s => s.type === 'zoom' && ['proposed', 'rescheduled'].includes(s.schedule_status) && s.approval_status === 'pending').length;
    const avg = cs.length ? Math.round(cs.reduce((a, c) => a + L.courseStats(c.id).avg, 0) / cs.length) : 0;
    return `<section class="hero"><span class="tag">${icon('shield', 'sm')} ${admin ? 'Panel Administrasi' : 'Panel Tutor'}</span><h1>${admin ? 'Ikhtisar Lembaga' : 'Halo, ' + esc(S.user.name.split(' ')[0])}</h1><p>${admin ? `Pantau kursus, tutor, dan capaian seluruh peserta didik ${esc(cfg.nama_lembaga || '')} dalam satu tempat.` : 'Kelola course Anda, tinjau tugas siswa, dan buka gerbang bab berikutnya.'}</p>
    <div class="row wrap mt"><a class="btn teal" href="#/courses">${icon('plus', 'sm')} ${admin ? 'Kelola Course' : 'Course Saya'}</a><a class="btn" href="#/approvals">${icon('checksq', 'sm')} Pusat Persetujuan${pend.length ? ` <span class="badge err">${pend.length}</span>` : ''}</a></div></section>
    <section class="grid g5">${kpi('Total Siswa', stu.length, admin ? 'Seluruh lembaga' : 'Siswa Anda', '', 'users')}${admin ? kpi('Tutor', D.tutors().length, 'Pengampu aktif', 'info', 'school') : kpi('Course', cs.length, 'Course Anda', 'info', 'book')}${admin ? kpi('Course', cs.length, `${cs.filter(c => c.status === 'Aktif').length} aktif`, 'ok', 'book') : kpi('Rata Progres', avg + '%', 'Semua course', 'ok', 'chart')}${kpi('Menunggu Review', pend.length, pend.length ? 'Perlu tindakan segera' : 'Semua beres', pend.length ? 'warn' : 'ok', 'clock')}${kpi('Jadwal Zoom', act, 'Menunggu konfirmasi', 'info', 'video')}</section>
    <section><div class="page-h mb"><div><h3>${admin ? 'Master Kursus' : 'Course Saya'}</h3><p class="muted small" style="margin:0">Klik kartu untuk membuka editor kurikulum.</p></div><a class="btn ghost sm" href="#/courses">Lihat semua</a></div>
    ${cs.length ? `<div class="grid g3">${cs.slice(0, 6).map(c => courseCard(c, { actions: `<a class="btn primary grow" href="#/course/${c.id}">${icon('edit', 'sm')} Editor Kurikulum</a><a class="btn ghost" href="#/learn/${c.id}" title="Pratinjau sebagai siswa">${icon('eye', 'sm')}</a>` })).join('')}</div>` : `<div class="card empty">${icon('book')}<p>Belum ada course.</p><a class="btn primary" href="#/courses">Buat course pertama</a></div>`}</section>
    ${admin ? `<section class="grid g2"><div class="card"><h3>Dewan Tutor</h3>${D.tutors().length ? D.tutors().slice(0, 6).map(t => `<div class="row" style="padding:.5rem 0;border-top:1px solid var(--line)">${avatar(t.name)}<div class="grow"><b class="small">${esc(t.name)}</b><div class="xs muted">${esc(t.subject || 'Umum')} · ${cs.filter(c => c.author_id === t.id).length} course</div></div><span class="badge ${t.status === 'Aktif' ? 'ok' : ''}">${esc(t.status)}</span></div>`).join('') : '<p class="muted small">Belum ada tutor.</p>'}<a class="btn ghost sm mt" href="#/users">Kelola pengguna</a></div>
    <div class="card"><h3>Konfigurasi Lembaga</h3><dl class="small" style="display:grid;grid-template-columns:auto 1fr;gap:.4rem 1rem;margin:0"><dt class="muted">Nama</dt><dd style="margin:0">${esc(cfg.nama_lembaga)}</dd><dt class="muted">KKM</dt><dd style="margin:0">${cfg.kkm} (Pre-Exam ${cfg.pre_kkm})</dd><dt class="muted">Kepala</dt><dd style="margin:0">${esc(cfg.kepala || '-')}</dd><dt class="muted">WA Admin</dt><dd style="margin:0">${esc(cfg.wa_admin || '-')}</dd></dl><div class="row mt"><a class="btn ghost sm" href="#/settings">${icon('settings', 'sm')} Pengaturan</a><a class="btn ghost sm" href="#/audit">${icon('shield', 'sm')} Jejak Audit</a></div></div></section>` : ''}
    <div id="install-slot"></div>`;
  },
  student() {
    const cs = D.courses(), subs = D.subs(), name = S.user.name.split(' ')[0];
    const stats = cs.map(c => ({ c, st: L.status(c.id) })), done = stats.filter(x => x.st.pct >= 100).length;
    const zoom = subs.filter(s => s.type === 'zoom' && s.approval_status === 'pending' && s.zoom_meeting_time).sort((a, b) => new Date(a.zoom_meeting_time) - new Date(b.zoom_meeting_time))[0];
    const next = stats.find(x => x.st.pct < 100 && x.st.total);
    return `<section class="hero"><span class="tag">${icon('school', 'sm')} Ruang Belajar</span><h1>Selamat belajar, ${esc(name)}!</h1><p>${cs.length ? `Anda terdaftar di ${cs.length} course. ${done} selesai.` : 'Belum ada course. Hubungi Tutor/Admin untuk didaftarkan.'}</p>${next ? `<a class="btn teal mt" href="#/learn/${next.c.id}">${icon('play', 'sm')} Lanjutkan: ${esc(next.c.title)}</a>` : ''}</section>
    <section class="grid g4">${kpi('Course Diikuti', cs.length, 'Terdaftar', '', 'book')}${kpi('Selesai', done, 'Course tuntas', 'ok', 'checkc')}${kpi('Tugas Menunggu', subs.filter(s => s.approval_status === 'pending').length, 'Menunggu Tutor', 'warn', 'clock')}${kpi('Perlu Revisi', subs.filter(s => s.approval_status === 'rejected').length, 'Periksa catatan Tutor', subs.some(s => s.approval_status === 'rejected') ? 'err' : 'ok', 'refresh')}</section>
    ${zoom ? `<div class="notice ok">${icon('video')}<span><b>Sesi Zoom:</b> ${fmtDT(zoom.zoom_meeting_time)} — ${zoom.schedule_status === 'confirmed' ? (zoom.zoom_url ? `<a href="${esc(zoom.zoom_url)}" target="_blank" rel="noopener">Buka tautan Zoom</a>` : 'terkonfirmasi, tautan menyusul') : 'menunggu konfirmasi Tutor'}</span></div>` : ''}
    <section><h3 class="mb">Course Saya</h3>${cs.length ? `<div class="grid g3">${cs.map(c => courseCard(c)).join('')}</div>` : `<div class="card empty">${icon('book')}<p>Belum ada course untuk Anda.</p></div>`}</section><div id="install-slot"></div>`;
  },
  bind(v) { if (window.__pwa) this.installCard(v); document.addEventListener('lms:installable', () => this.installCard($('#view')), { once: true }); },
  installCard(v) { const s = v && $('#install-slot', v); if (!s || !window.__pwa) return; s.innerHTML = `<div class="notice">${icon('down')}<span class="grow"><b>Pasang aplikasi</b> di perangkat Anda agar terbuka seperti aplikasi biasa.</span><button class="btn sm primary" id="btn-install">Pasang</button></div>`; $('#btn-install').onclick = async () => { window.__pwa.prompt(); await window.__pwa.userChoice; window.__pwa = null; s.innerHTML = ''; }; }
};

Views.tasks = {
  title: 'Tugas & Jadwal Zoom',
  render(v) {
    const subs = D.subs().slice().sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    v.innerHTML = `<div class="page-h"><div><h1>Tugas &amp; Jadwal Zoom</h1><p class="muted">Pantau status pengajuan tugas Anda dan umpan balik Tutor.</p></div></div>${subs.length ? subs.map(s => {
      const u = D.unit(s.content_id) || {}, c = D.course(s.course_id) || {}, [cls, lbl] = subStatus(s);
      return `<div class="sub ${s.approval_status} ${s.type === 'zoom' ? 'zoom' : ''}" style="cursor:default"><div class="row between wrap"><div><b>${esc(u.title || 'Tugas')}</b><div class="small muted">${esc(c.title || '')} · ${u.chapter ? esc(u.chapter) : ''}</div></div><span class="badge ${cls}">${lbl}${s.score !== '' && s.score != null && s.approval_status !== 'pending' ? ` · ${s.score}/100` : ''}</span></div>
      <div class="linkbox">${s.type === 'drive' ? `${icon('link', 'sm')}<a href="${esc(s.drive_url)}" target="_blank" rel="noopener noreferrer">${esc(s.drive_url)}</a>` : `${icon('video', 'sm')}<span>${fmtDT(s.zoom_meeting_time)}</span>${s.zoom_url ? `<a href="${esc(s.zoom_url)}" target="_blank" rel="noopener noreferrer">Buka Zoom</a>` : '<span class="muted">tautan menunggu Tutor</span>'}`}<span class="muted xs" style="margin-left:auto">Diajukan ${ago(s.submitted_at)}</span></div>
      ${s.tutor_feedback ? `<div class="notice ${s.approval_status === 'rejected' ? 'err' : 'ok'}">${icon('chat', 'sm')}<span><b>Catatan Tutor:</b> ${esc(s.tutor_feedback)}</span></div>` : ''}${s.approval_status !== 'approved' ? `<a class="btn sm mt" href="#/learn/${s.course_id}/${s.content_id}">${s.approval_status === 'rejected' ? 'Perbaiki &amp; kirim ulang' : 'Buka unit'}</a>` : ''}</div>`;
    }).join('') : `<div class="card empty">${icon('cal')}<p>Belum ada pengajuan tugas.</p></div>`}`;
  }
};

Views.progress = {
  title: 'Capaian Belajar',
  render(v) {
    const cs = D.courses();
    v.innerHTML = `<div class="page-h"><div><h1>Capaian Belajar</h1><p class="muted">Ringkasan nilai, progres, dan sertifikat Anda.</p></div><button class="btn ghost no-print" onclick="print()">${icon('print', 'sm')} Cetak</button></div>
    ${cs.length ? cs.map(c => {
      const st = L.status(c.id), flat = D.outline(c.id).contents, prog = L.progMap(c.id), quiz = flat.filter(u => L.isQuiz(u.type) && prog[u.id]);
      return `<div class="card"><div class="row between wrap"><div><h3>${esc(c.title)}</h3><span class="small muted">${st.done}/${st.total} unit selesai</span></div>${st.pct >= 100 ? `<a class="btn teal" href="#/cert/${c.id}">${icon('award', 'sm')} Sertifikat</a>` : `<span class="badge navy">${st.pct}%</span>`}</div><div class="progress mt"><i style="width:${st.pct}%"></i></div>
      ${quiz.length ? `<div class="tbl-wrap mt"><table class="tbl"><thead><tr><th>Unit</th><th>Jenis</th><th>Nilai</th><th>Benar/Salah</th><th>Status</th></tr></thead><tbody>${quiz.map(u => { const p = prog[u.id]; return `<tr><td>${esc(u.title)}</td><td>${L.typeLabel(u.type)}</td><td><b>${p.score}</b></td><td>${p.correct_answers}/${p.wrong_answers}</td><td><span class="badge ${p.status === 'Selesai' ? 'ok' : 'warn'}">${esc(p.status)}</span></td></tr>`; }).join('')}</tbody></table></div>` : ''}</div>`;
    }).join('') : `<div class="card empty">${icon('award')}<p>Belum ada capaian.</p></div>`}`;
  }
};
