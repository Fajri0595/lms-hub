/* v-player.js — pemutar course: kurikulum berjenjang, timer baca, video, kuis server, tugas Drive/Zoom, refleksi, sertifikat */
const PC = {};                 // cache isi unit: id → data
let PL = { timer: null, quiz: null, tick: null };
function stopTimers() { clearInterval(PL.timer); clearInterval(PL.tick); PL.timer = PL.tick = null; }
window.addEventListener('hashchange', stopTimers);

Views.learn = {
  title: 'Pemutar Course', noRefresh: true,
  /** sinkron ringan dari polling: perbarui status kunci/selesai di kurikulum tanpa merender ulang unit yang sedang dikerjakan */
  sig: id => JSON.stringify((S.boot.submissions || []).filter(x => x.content_id === id).map(x => [x.id, x.approval_status, x.zoom_url, x.schedule_status, x.zoom_meeting_time, x.tutor_feedback, x.score])),
  sync() {
    const course = D.course(S.params[0]); if (!course || !$('.curr')) return; const st = L.status(course.id);
    $$('.unit[data-u]').forEach(a => { const i = st.by[a.dataset.u]; if (!i) return; const cls = i.done ? 'done' : i.status === 'Menunggu Review' ? 'wait' : i.status === 'Perlu Revisi' ? 'rev' : '';
      a.classList.remove('done', 'wait', 'rev', 'lock'); if (cls) a.classList.add(cls); if (i.locked) { a.classList.add('lock'); a.dataset.lock = i.reason; } else delete a.dataset.lock;
      const s = a.querySelector('.st'); if (s) s.innerHTML = i.done ? icon('check', 'sm') : i.locked ? icon('lock', 'sm') : i.status === 'Menunggu Review' ? icon('clock', 'sm') : ''; });
    const sg = $('#stage'), cid = S.params[1]; if (sg && cid && sg.dataset.sig !== undefined && sg.dataset.sig !== this.sig(cid) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName) && !$('.exam-q')) route();
    const bar = $('.curr .progress i'); if (bar) bar.style.width = st.pct + '%';
  },
  async render(v, p) {
    stopTimers(); const course = D.course(p[0]);
    if (!course) { v.innerHTML = `<div class="card empty">${icon('warn')}<p>Course tidak ditemukan atau Anda belum terdaftar.</p><a class="btn" href="#/dash">Kembali</a></div>`; return; }
    const st = L.status(course.id), flat = D.outline(course.id).contents, staff = isStaff();
    if (!flat.length) { v.innerHTML = `<div class="card empty">${icon('list')}<p>Course ini belum memiliki unit.</p><a class="btn" href="#/dash">Kembali</a></div>`; return; }
    let cur = flat.find(u => u.id === p[1]);
    if (!cur) { cur = flat.find(u => !st.by[u.id].done && !st.by[u.id].locked) || flat[flat.length - 1]; history.replaceState(null, '', `#/learn/${course.id}/${cur.id}`); }
    const idx = flat.indexOf(cur), info = st.by[cur.id], chs = L.chapters(course.id);
    v.innerHTML = `<div class="player"><aside class="curr" aria-label="Kurikulum"><header><div class="row between"><div><b class="serif" style="color:var(--primary)">${esc(course.title)}</b><div class="xs muted">${esc(course.author_name)}</div></div><button class="iconbtn curr-toggle" id="curr-x" aria-label="Tutup">${icon('x')}</button></div><div class="progress mt"><i style="width:${st.pct}%"></i></div><div class="xs muted" style="margin-top:.3rem">${st.done}/${st.total} unit · ${st.pct}%</div></header>
    ${chs.map(ch => `<div class="chap"><button data-chap="${esc(ch.id || ch.title)}" aria-expanded="true"><span>${esc(ch.title)}</span>${icon('chevd', 'sm')}</button><div data-chapbody="${esc(ch.id || ch.title)}">${ch.units.map(u => { const i = st.by[u.id], cls = i.done ? 'done' : i.status === 'Menunggu Review' ? 'wait' : i.status === 'Perlu Revisi' ? 'rev' : '', tx = L.typeTax(u.type); return `<a class="unit tax-${tx} ${u.id === cur.id ? 'on' : ''} ${cls} ${i.locked ? 'lock' : ''}" href="#/learn/${course.id}/${u.id}" data-u="${u.id}" ${i.locked ? `data-lock="${esc(i.reason)}"` : ''}><span class="st">${i.done ? icon('check', 'sm') : i.locked ? icon('lock', 'sm') : i.status === 'Menunggu Review' ? icon('clock', 'sm') : ''}</span><span class="grow"><span style="display:block">${esc(u.title)}</span><span class="xs muted"><span class="tax-dot tax-${tx}" aria-hidden="true"></span>${L.typeLabel(u.type)} · ${esc(u.duration)}</span></span></a>`; }).join('')}</div></div>`).join('')}</aside>
    <section class="stage" id="stage"><div class="uh"><div><button class="btn sm ghost curr-toggle" id="curr-open">${icon('list', 'sm')} Kurikulum</button><div class="xs muted" style="margin-top:.4rem">${esc(cur.chapter || 'Umum')} · Unit ${idx + 1} dari ${flat.length}</div><h2>${esc(cur.title)}</h2></div><div class="row wrap"><span class="badge tax-${L.typeTax(cur.type)}">${L.typeLabel(cur.type)}</span>${staff ? '<span class="badge warn">Mode pratinjau</span>' : ''}<span id="study-slot"></span></div></div><div id="unit-body"></div><div class="row between mt" style="margin-top:2rem;border-top:1px solid var(--line);padding-top:1rem"><button class="btn ghost" id="u-prev" ${idx === 0 ? 'disabled' : ''}>${icon('arl', 'sm')} Sebelumnya</button><button class="btn primary" id="u-next" ${idx === flat.length - 1 ? 'disabled' : ''}>Berikutnya ${icon('arr', 'sm')}</button></div></section></div>`;
    $('#curr-open').onclick = () => document.body.classList.add('curr-open'); $('#curr-x').onclick = () => document.body.classList.remove('curr-open');
    $$('[data-chap]').forEach(b => b.onclick = () => { const body = $(`[data-chapbody="${CSS.escape(b.dataset.chap)}"]`); body.classList.toggle('hide'); b.setAttribute('aria-expanded', !body.classList.contains('hide')); });
    $('.curr').addEventListener('click', e => { const a = e.target.closest('.unit.lock'); if (a) { e.preventDefault(); toast(a.dataset.lock, 'warn'); } });
    const go = d => { const t = flat[idx + d]; if (!t) return; const i = L.status(course.id).by[t.id]; if (i.locked) { toast(i.reason, 'warn'); return; } location.hash = `#/learn/${course.id}/${t.id}`; };
    $('#u-prev').onclick = () => go(-1); $('#u-next').onclick = () => go(1);
    const act = $('.unit.on'); act && act.scrollIntoView({ block: 'nearest' });
    if (info.locked && !staff) { $('#unit-body').innerHTML = `<div class="notice warn">${icon('lock')}<span>${esc(info.reason)}</span></div>`; return; }
    const body = $('#unit-body'); body.innerHTML = '<div class="skel" style="height:220px"></div>';
    let d = PC[cur.id];
    try { if (!d) { d = await API.call('content.get', { id: cur.id }); PC[cur.id] = d; } } catch (e) { body.innerHTML = `<div class="card empty">${icon('warn')}<p>${esc(e.message)}</p><button class="btn primary" id="u-retry">${icon('refresh', 'sm')} Coba lagi</button></div>`; const rb = $('#u-retry'); if (rb) rb.onclick = () => route(); return; }
    if (S.view !== 'learn' || (S.params[1] || cur.id) !== cur.id) return;
    const ctx = { course, cur, d, st, info, flat, idx, body, staff, go };
    const t = String(cur.type).toLowerCase();
    if (L.isQuiz(t)) Player.quiz(ctx); else if (L.isTask(t)) Player.task(ctx); else if (t === 'refleksi') Player.reflect(ctx); else if (t === 'sertifikat') Player.cert(ctx); else Player.read(ctx);
    $('#stage').dataset.sig = Views.learn.sig(cur.id);
    const nx = flat[idx + 1]; if (nx && !st.by[nx.id].locked && !PC[nx.id] && !L.isQuiz(nx.type)) API.call('content.get', { id: nx.id }).then(x => { PC[nx.id] = x; }).catch(() => {});   // prefetch unit berikutnya
  }
};

const Player = {
  /** tandai selesai (optimistik) */
  async complete(ctx, extra = {}) {
    const { course, cur } = ctx;
    await L.mut(() => { const pr = S.boot.progress; const e = pr.find(x => x.content_id === cur.id); const row = Object.assign({ content_id: cur.id, course_id: course.id, status: 'Selesai', score: 100, correct_answers: 0, wrong_answers: 0, time_spent_seconds: extra.time_spent || 0, notes: extra.notes || '', completed_at: new Date().toISOString() }, {}); if (e) Object.assign(e, row); else pr.push(row); },
      () => API.write('progress.complete', Object.assign({ content_id: cur.id }, extra)));
    delete PC[cur.id + ':done'];
  },
  doneBanner(ctx) { return ctx.info.done ? `<div class="notice ok mb">${icon('checkc')}<span>Unit ini sudah Anda selesaikan.</span></div>` : ''; },
  read(ctx) {
    const { d, cur, body, staff, info } = ctx, t = String(cur.type).toLowerCase(), emb = embedUrl(cur.embed_url), target = d.target_seconds || 60, need = Math.max(3, Math.floor(target * 0.8));
    body.innerHTML = `${Player.doneBanner(ctx)}${t === 'video' || emb ? (emb ? `<div class="video-box mb"><iframe src="${esc(emb)}" title="${esc(cur.title)}" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : `<div class="notice warn mb">Tautan video belum valid.</div>`) : ''}<div class="prose">${sanitize(d.body) || (emb ? '' : '<p class="muted">Belum ada isi.</p>')}</div>
    ${staff ? '' : `<div class="card mt row between wrap" id="done-bar"><div class="row"><span class="study-badge" id="st-badge">${icon('clock', 'sm')} <span id="st-t">00:00</span> / ${mmss(need)}</span><span class="small muted">Minimal ${mmss(need)} (80% durasi) agar bisa ditandai selesai.</span></div><button class="btn teal" id="btn-done" ${info.done ? 'hidden' : 'disabled'}>${icon('check', 'sm')} Tandai Selesai</button></div>`}`;
    if (staff || info.done) return;
    let sec = 0; const badge = $('#st-badge'), btn = $('#btn-done');
    PL.timer = setInterval(() => { if (document.hidden) return; sec++; $('#st-t') && ($('#st-t').textContent = mmss(sec)); if (sec >= need) { badge.classList.add('ready'); btn.disabled = false; } }, 1000);
    btn.onclick = async () => { btn.classList.add('busy'); try { stopTimers(); await Player.complete(ctx, { time_spent: sec }); toast('Unit selesai 🎉', 'ok'); const nx = ctx.flat[ctx.idx + 1]; if (nx) setTimeout(() => ctx.go(1), 400); } catch (e) { btn.classList.remove('busy'); } };
  },
  reflect(ctx) {
    const { d, body, info, staff } = ctx, pr = L.progMap(ctx.course.id)[ctx.cur.id];
    body.innerHTML = `${Player.doneBanner(ctx)}<div class="prose mb">${sanitize(d.body) || '<p>Tuliskan refleksi Anda tentang pembelajaran pada bab ini.</p>'}</div>${staff ? '' : `<label class="f">Refleksi Anda<textarea id="rf" minlength="10" style="min-height:160px" placeholder="Tulis minimal 10 karakter…">${esc(pr && pr.notes || '')}</textarea></label><button class="btn teal" id="rf-go" ${info.done ? 'hidden' : ''}>${icon('check', 'sm')} Kirim Refleksi</button>`}`;
    const b = $('#rf-go'); if (b) b.onclick = async () => { const n = $('#rf').value.trim(); if (n.length < 10) { toast('Tulis refleksi minimal 10 karakter', 'warn'); return; } b.classList.add('busy'); try { await Player.complete(ctx, { notes: n }); toast('Refleksi terkirim', 'ok'); setTimeout(() => ctx.go(1), 400); } catch (e) { b.classList.remove('busy'); } };
  },
  cert(ctx) {
    const { course, st, body, staff, cur } = ctx, others = ctx.flat.filter(u => u.id !== cur.id), ready = others.every(u => st.by[u.id].done);
    body.innerHTML = `<div class="card" style="text-align:center;padding:2.5rem">${icon('award', 'lg')}<h3>Sertifikat Penyelesaian</h3>${staff ? '<p class="muted">Pratinjau — siswa menerima sertifikat setelah seluruh unit selesai.</p>' : ready ? `<p>Selamat! Seluruh unit telah Anda selesaikan.</p><button class="btn teal lg" id="cert-go">${icon('award', 'sm')} Ambil Sertifikat</button>` : `<p class="muted">Selesaikan seluruh unit (${others.filter(u => st.by[u.id].done).length}/${others.length}) untuk membuka sertifikat.</p>`}</div>`;
    const b = $('#cert-go'); if (b) b.onclick = async () => { b.classList.add('busy'); try { if (!st.by[cur.id].done) await Player.complete(ctx); location.hash = '#/cert/' + course.id; } catch (e) { b.classList.remove('busy'); } };
  },
  task(ctx) {
    const { cur, body, staff, course } = ctx, kind = String(cur.type).toLowerCase() === 'tugas_zoom' ? 'zoom' : 'drive', sub = D.subs().find(s => s.content_id === cur.id), tutor = (S.boot.tutors || {})[course.id];
    const locked = sub && sub.approval_status === 'approved', [cls, lbl] = sub ? subStatus(sub) : ['', ''];
    body.innerHTML = `<div class="prose mb">${sanitize(ctx.d.body) || '<p>Kerjakan tugas sesuai instruksi Tutor.</p>'}</div>
    ${sub ? `<div class="sub ${sub.approval_status} ${kind === 'zoom' ? 'zoom' : ''}" style="cursor:default"><div class="row between wrap"><b>Status pengajuan</b><span class="badge ${cls}">${lbl}${sub.score !== '' && sub.score != null && sub.approval_status !== 'pending' ? ` · ${sub.score}/100` : ''}</span></div><div class="linkbox">${kind === 'drive' ? `${icon('link', 'sm')}<a href="${esc(sub.drive_url)}" target="_blank" rel="noopener noreferrer">${esc(sub.drive_url)}</a>` : `${icon('video', 'sm')}<span>${fmtDT(sub.zoom_meeting_time)}</span>${sub.zoom_url ? `<a class="btn sm teal" href="${esc(sub.zoom_url)}" target="_blank" rel="noopener noreferrer">${icon('video', 'sm')} Buka Zoom</a>` : '<span class="muted">tautan Zoom menunggu Tutor</span>'}`}</div>${sub.tutor_feedback ? `<div class="notice ${sub.approval_status === 'rejected' ? 'err' : 'ok'}">${icon('chat', 'sm')}<span><b>Catatan Tutor:</b> ${esc(sub.tutor_feedback)}</span></div>` : ''}${sub.approval_status === 'approved' ? `<div class="notice ok mt">${icon('unlock', 'sm')}<span>Disetujui — bab berikutnya terbuka.</span></div>` : ''}</div>` : ''}
    ${staff ? '' : locked ? '' : `<form class="card mt" id="tf"><h4 class="mb">${sub ? 'Kirim ulang / ubah pengajuan' : kind === 'drive' ? 'Kumpulkan tugas (Google Drive)' : 'Ajukan jadwal sesi Zoom'}</h4>${kind === 'drive' ? `<label class="f">Tautan Google Drive <span class="hint">(atur “Siapa saja yang memiliki link”)</span><input type="url" id="t-url" required placeholder="https://drive.google.com/file/d/…" value="${esc(sub ? sub.drive_url : '')}"></label>` : `<label class="f">Waktu pertemuan usulan<input type="datetime-local" id="t-time" required value="${sub && sub.zoom_meeting_time ? new Date(new Date(sub.zoom_meeting_time) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''}"></label>`}<label class="f">Catatan untuk Tutor<textarea id="t-n" style="min-height:80px">${esc(sub ? sub.student_notes : '')}</textarea></label><button class="btn primary" type="submit">${icon('send', 'sm')} ${sub ? 'Kirim Ulang' : 'Kirim'}</button></form>`}
    ${tutor && !staff ? `<div class="card flat mt row">${avatar(tutor.name)}<div class="grow"><b class="small">${esc(tutor.name)}</b><div class="xs muted">Tutor pengampu</div></div>${tutor.whatsapp || tutor.phone ? `<a class="btn sm soft" href="${waLink(tutor.whatsapp || tutor.phone, `Assalamu'alaikum ${tutor.name}, saya ${S.user.name} ingin bertanya tentang tugas “${cur.title}”.`)}" target="_blank" rel="noopener">${icon('chat', 'sm')} Hubungi via WA</a>` : ''}</div>` : ''}`;
    const f = $('#tf'); if (!f) return;
    f.onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]', f); b.classList.add('busy'); try {
      const p = { content_id: cur.id, student_notes: $('#t-n').value }; if (kind === 'drive') p.drive_url = $('#t-url').value; else p.zoom_meeting_time = new Date($('#t-time').value).toISOString();
      const r = await API.write('sub.submit', p); const i = S.boot.submissions.findIndex(s => s.id === r.id); if (i >= 0) S.boot.submissions[i] = r; else S.boot.submissions.push(r);
      const pr = S.boot.progress.find(x => x.content_id === cur.id); if (pr) pr.status = 'Menunggu Review'; else S.boot.progress.push({ content_id: cur.id, course_id: course.id, status: 'Menunggu Review', score: 0 }); saveSession(); updateBadges(); toast('Terkirim — menunggu persetujuan Tutor', 'ok'); route(); } catch (e2) { toast(e2.message, 'err'); b.classList.remove('busy'); } };
  },
  /* ---------- kuis ---------- */
  quiz(ctx) {
    const { d, cur, body, staff, course } = ctx, pass = cur.passing_score, pr = L.progMap(course.id)[cur.id], isPre = String(cur.type).toLowerCase() === 'pre_exam', mins = (String(cur.duration).match(/\d+/) || [15])[0];
    const intro = () => { body.innerHTML = `<div class="card" style="text-align:center;padding:2rem"><div class="serif" style="font-size:1.2rem;color:var(--primary)">${isPre ? 'Pre-Exam' : esc(L.typeLabel(cur.type))}</div><div class="row wrap" style="justify-content:center;margin:1rem 0"><span class="badge navy">${d.quiz_count || '?'} soal</span><span class="badge navy">${mins} menit</span><span class="badge teal">KKM ${pass}</span></div>
      ${pr && pr.status === 'Selesai' ? `<div class="notice ok mb" style="text-align:left">${icon('checkc')}<span>Anda sudah lulus dengan nilai <b>${pr.score}</b>. Mengerjakan ulang tidak menurunkan nilai lulus Anda.</span></div>` : pr && pr.status === 'Perlu Revisi' ? `<div class="notice warn mb" style="text-align:left">${icon('warn')}<span>Percobaan terakhir: ${pr.score} (belum lulus). Silakan coba lagi.</span></div>` : ''}
      ${isPre ? '<p class="small muted">Pre-Exam mengukur pemahaman awal. Soal dan urutan pilihan diacak setiap percobaan.</p>' : '<p class="small muted">Soal dan pilihan diacak. Pembahasan terbuka setelah Anda lulus. Waktu dihitung server.</p>'}
      ${staff ? `<div class="notice warn">Mode pratinjau — kuis hanya dapat dikerjakan oleh siswa.</div>` : `<div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn primary lg" id="q-start">${icon('play', 'sm')} ${pr ? 'Kerjakan Ulang' : 'Mulai Kuis'}</button>${pr && pr.status === 'Selesai' ? `<button class="btn ghost lg" id="q-rev">${icon('eye', 'sm')} Lihat Pembahasan</button>` : ''}</div>`}</div>`;
      const s = $('#q-start'); if (s) s.onclick = () => start(s); const r = $('#q-rev'); if (r) r.onclick = async () => { r.classList.add('busy'); try { const x = await API.call('quiz.review', { content_id: cur.id }); review(x.review, x.score); } catch (e) { toast(e.message, 'err'); r.classList.remove('busy'); } }; };
    const start = async btn => {
      btn.classList.add('busy'); let q; try { q = await API.write('quiz.start', { content_id: cur.id }); } catch (e) { btn.classList.remove('busy'); return; }
      const dKey = `lms_qdraft_${(S.user && S.user.email) || 'u'}_${cur.id}`;
      const ans = {};
      try {
        const saved = JSON.parse(sessionStorage.getItem(dKey) || '{}');
        q.questions.forEach(x => { if (typeof saved[x.id] === 'number' && saved[x.id] >= 0 && saved[x.id] < x.options.length) ans[x.id] = saved[x.id]; });
      } catch (e) {}
      const saveDraft = () => { try { sessionStorage.setItem(dKey, JSON.stringify(ans)); } catch (e) {} };
      const clearDraft = () => { try { sessionStorage.removeItem(dKey); } catch (e) {} };
      let left = q.seconds; PL.quiz = q;
      body.innerHTML = `<div class="q-head card flat mb"><div class="row between wrap"><div class="small muted">Terjawab: <b id="q-prog">${Object.keys(ans).length}/${q.questions.length}</b> soal</div><div class="timer-pill" id="qt" role="timer">${mmss(left)}</div></div>
      <div class="q-nav" id="q-nav" aria-label="Navigator nomor soal">${q.questions.map((x, i) => `<button type="button" class="q-dot ${ans[x.id] !== undefined ? 'done' : ''}" data-jump="${i}" data-qid="${x.id}" aria-label="Soal ${i + 1}">${i + 1}</button>`).join('')}</div></div>
      ${q.questions.map((x, i) => `<div class="exam-q" id="eq-${i}" data-eqid="${x.id}"><div class="q">${i + 1}. ${esc(x.question)}</div>${x.options.map((o, j) => `<label class="opt ${ans[x.id] === j ? 'sel' : ''}" data-q="${x.id}" data-o="${j}"><input type="radio" name="q${i}" ${ans[x.id] === j ? 'checked' : ''} style="width:auto"><span>${esc(o)}</span></label>`).join('')}</div>`).join('')}
      <div class="card flat row between wrap mt"><span class="small muted" id="q-hint">Pastikan seluruh soal telah dijawab sebelum mengirim.</span><button class="btn primary lg" id="q-sub">${icon('send', 'sm')} Kirim Jawaban</button></div>`;
      const syncNav = () => {
        const n = Object.keys(ans).length;
        $('#q-prog').textContent = n + '/' + q.questions.length;
        $('#q-hint').textContent = n === q.questions.length ? 'Semua soal terjawab. Periksa kembali lalu kirim.' : `Masih ada ${q.questions.length - n} soal yang belum dijawab.`;
      };
      syncNav();
      $$('[data-jump]', body).forEach(jb => jb.onclick = () => { const el = $('#eq-' + jb.dataset.jump, body); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      $$('.opt', body).forEach(l => l.onclick = () => {
        const id = l.dataset.q; ans[id] = +l.dataset.o; saveDraft();
        $$(`.opt[data-q="${id}"]`, body).forEach(x => x.classList.toggle('sel', x === l));
        const dot = $(`.q-dot[data-qid="${id}"]`, body); if (dot) { dot.classList.add('done'); dot.classList.remove('miss'); }
        syncNav();
      });
      let sent = false; const submit = async (auto) => {
        if (sent) return;
        if (!auto && Object.keys(ans).length < q.questions.length) {
          let firstMiss = null;
          q.questions.forEach((x, i) => {
            const miss = ans[x.id] === undefined;
            const dot = $(`.q-dot[data-qid="${x.id}"]`, body); if (dot) dot.classList.toggle('miss', miss);
            if (miss && firstMiss === null) firstMiss = i;
          });
          if (firstMiss !== null) { const el = $('#eq-' + firstMiss, body); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          toast(`Harap jawab semua soal (${Object.keys(ans).length}/${q.questions.length})`, 'warn'); return;
        }
        sent = true; stopTimers(); const b = $('#q-sub'); b && b.classList.add('busy');
        try { const r = await API.write('quiz.submit', { content_id: cur.id, answers: ans }); clearDraft(); result(r); } catch (e) { sent = false; b && b.classList.remove('busy'); toast(e.message, 'err'); if (e.code === 'LOCKED') { clearDraft(); intro(); } }
      };
      $('#q-sub').onclick = () => submit(false);
      PL.tick = setInterval(() => { left--; const t = $('#qt'); if (t) { t.textContent = mmss(Math.max(0, left)); t.classList.toggle('low', left < 60); } if (left <= 0) submit(true); }, 1000);
    };
    const result = r => {
      const p = S.boot.progress, e = p.find(x => x.content_id === cur.id), row = { content_id: cur.id, course_id: course.id, status: r.passed ? 'Selesai' : 'Perlu Revisi', score: r.score, correct_answers: r.correct, wrong_answers: r.wrong, notes: r.notes, completed_at: new Date().toISOString() };
      if (!(e && e.status === 'Selesai' && !r.passed)) { if (e) Object.assign(e, row); else p.push(row); } saveSession();
      body.innerHTML = `<div class="card" style="text-align:center;padding:2rem"><div class="score-ring" style="--p:${r.score};margin:0 auto 1rem"><span>${r.score}</span></div><h3>${r.passed ? 'Lulus 🎉' : 'Belum Lulus'}</h3><p class="muted">${r.correct} benar · ${r.wrong} salah · KKM ${r.passing}</p><div class="notice ${r.passed ? 'ok' : 'warn'}" style="text-align:left">${icon(r.passed ? 'checkc' : 'warn')}<span>${esc(r.notes)}</span></div><div class="row mt" style="justify-content:center;flex-wrap:wrap">${r.passed ? `${r.review ? `<button class="btn ghost" id="q-rev2">${icon('eye', 'sm')} Lihat Pembahasan</button>` : ''}<button class="btn primary" id="q-next">Lanjut ${icon('arr', 'sm')}</button>` : `<button class="btn primary" id="q-again">${icon('refresh', 'sm')} Kerjakan Ulang</button>`}</div></div>`;
      const a = $('#q-again'); if (a) a.onclick = () => start(a); const n = $('#q-next'); if (n) n.onclick = () => { PC[cur.id] = d; route(); setTimeout(() => ctx.go(1), 50); }; const rv = $('#q-rev2'); if (rv) rv.onclick = () => review(r.review, r.score, true);
      if (r.passed) { const i = $$('.unit.on .st')[0]; if (i) i.parentElement.classList.add('done'); }
    };
    const review = (items, score, back) => { body.innerHTML = `<div class="row between mb"><h3>Pembahasan · nilai ${score}</h3><button class="btn ghost sm" id="rv-back">Kembali</button></div>${items.map((q, i) => `<div class="exam-q"><div class="q">${i + 1}. ${esc(q.question)}</div>${q.options.map((o, j) => `<div class="opt ${j === q.answerIndex ? 'right' : j === q.userAnswer ? 'wrong' : ''}">${j === q.answerIndex ? icon('check', 'sm') : j === q.userAnswer ? icon('x', 'sm') : '<span style="width:16px"></span>'}<span>${esc(o)}</span></div>`).join('')}${q.explanation ? `<div class="notice mt">${icon('help', 'sm')}<span>${esc(q.explanation)}</span></div>` : ''}</div>`).join('')}`; $('#rv-back').onclick = intro; };
    intro();
  }
};
