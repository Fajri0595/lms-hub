/* v-courses.js — daftar course, editor kurikulum (bab/konten/kuis), pendaftaran siswa */
const COURSE_TYPES = [['pre_exam', 'Pre-Exam (kuis)'], ['materi', 'Materi bacaan'], ['video', 'Video'], ['kuis_popup', 'Kuis Popup'], ['evaluasi', 'Evaluasi (kuis)'], ['post_exam', 'Post-Exam (kuis)'], ['tugas_drive', 'Tugas Google Drive'], ['tugas_zoom', 'Tugas Zoom'], ['refleksi', 'Refleksi'], ['sertifikat', 'Sertifikat']];

Views.courses = {
  title: 'Kelola Course',
  render(v) {
    const cs = D.courses(), admin = S.user.role === 'admin';
    v.innerHTML = `<div class="page-h"><div><h1>${admin ? 'Kelola Semua Course' : 'Katalog Course Saya'}</h1><p class="muted">Buat course, atur kurikulum berjenjang, dan daftarkan siswa.</p></div><button class="btn primary" id="new-c">${icon('plus', 'sm')} Course Baru</button></div>
    <div class="search" style="max-width:420px"><span>${icon('search', 'sm')}</span><input type="search" id="cq" placeholder="Cari course atau tutor…"></div>
    <div id="clist">${this.list(cs)}</div>`;
    $('#new-c').onclick = () => courseForm();
    $('#cq').oninput = debounce(e => { const q = e.target.value.toLowerCase(); $('#clist').innerHTML = this.list(cs.filter(c => (c.title + c.author_name).toLowerCase().includes(q))); bindList(); }, 100);
    bindList();
  },
  list(cs) {
    if (!cs.length) return `<div class="card empty">${icon('book')}<p>Belum ada course.</p></div>`;
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Course</th><th>Tutor</th><th>Unit</th><th>Siswa</th><th>Rata progres</th><th>Status</th><th></th></tr></thead><tbody>${cs.map(c => { const s = L.courseStats(c.id); return `<tr><td><a href="#/course/${c.id}" style="font-weight:600;text-decoration:none">${esc(c.title)}</a></td><td>${esc(c.author_name)}</td><td>${s.total}</td><td>${s.students}</td><td style="min-width:120px"><div class="progress"><i style="width:${s.avg}%"></i></div></td><td><span class="badge ${c.status === 'Aktif' ? 'ok' : ''}">${esc(c.status)}</span></td><td class="nowrap ta-r"><a class="btn sm" href="#/course/${c.id}">${icon('edit', 'sm')} Kurikulum</a> <button class="iconbtn" data-enroll="${c.id}" title="Daftarkan siswa" aria-label="Daftarkan siswa">${icon('users', 'sm')}</button> <button class="iconbtn" data-editc="${c.id}" title="Ubah" aria-label="Ubah">${icon('settings', 'sm')}</button> <button class="iconbtn" data-delc="${c.id}" title="Hapus" aria-label="Hapus">${icon('trash', 'sm')}</button></td></tr>`; }).join('')}</tbody></table></div>`;
  }
};
function bindList() {
  $$('[data-enroll]').forEach(b => b.onclick = () => enrollModal(b.dataset.enroll));
  $$('[data-editc]').forEach(b => b.onclick = () => courseForm(D.course(b.dataset.editc)));
  $$('[data-delc]').forEach(b => b.onclick = async () => { const c = D.course(b.dataset.delc); if (!await confirmBox(`Hapus course <b>${esc(c.title)}</b> beserta seluruh unit, progres, dan pengajuan tugas? Tindakan ini tidak bisa dibatalkan.`, 'Hapus permanen')) return;
    await L.mut(() => { S.boot.courses = S.boot.courses.filter(x => x.id !== c.id); delete S.boot.outlines[c.id]; S.boot.progress = (S.boot.progress || []).filter(p => p.course_id !== c.id); S.boot.submissions = (S.boot.submissions || []).filter(p => p.course_id !== c.id); S.boot.enrollments = (S.boot.enrollments || []).filter(p => p.course_id !== c.id); }, () => API.write('course.delete', { id: c.id })); toast('Course dihapus', 'ok'); });
}
function courseForm(c) {
  const edit = !!c, tutors = S.user.role === 'admin' ? D.tutors() : [];
  let grad = c ? c.cover_gradient : L.grad[0];
  const m = modal({ title: edit ? 'Ubah Course' : 'Course Baru', body: `<label class="f">Judul course<input type="text" id="c-t" maxlength="160" value="${esc(c ? c.title : '')}" required></label><label class="f">Deskripsi<textarea id="c-d" maxlength="2000">${esc(c ? c.description : '')}</textarea></label>
  <div class="field-grid"><label class="f">Status<select id="c-s"><option>Aktif</option><option ${c && c.status === 'Draf' ? 'selected' : ''}>Draf</option></select></label>${tutors.length ? `<label class="f">Tutor pengampu<select id="c-a"><option value="">(saya)</option>${tutors.map(t => `<option value="${t.id}" ${c && c.author_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}</div>
  <div class="small" style="font-weight:600;margin-bottom:.4rem">Sampul</div><div class="pill-row" id="c-g">${L.grad.map(g => `<button type="button" class="chip" data-g="${esc(g)}" style="background:${g};width:56px;height:36px;border:3px solid ${g === grad ? '#022448' : 'transparent'}" aria-label="Pilih sampul"></button>`).join('')}</div>`,
    actions: [{ label: 'Batal', close: 1 }, { label: edit ? 'Simpan' : 'Buat Course', cls: 'primary', run: async mm => {
      const p = { id: c && c.id, title: mm.$('#c-t').value, description: mm.$('#c-d').value, status: mm.$('#c-s').value, cover_gradient: grad, author_id: mm.$('#c-a') ? mm.$('#c-a').value : undefined };
      const r = await API.write('course.save', p);
      if (edit) { Object.assign(c, r); } else { S.boot.courses.unshift(r); S.boot.outlines[r.id] = { modules: [], contents: [] }; }
      saveSession(); rerender(); toast(edit ? 'Tersimpan' : 'Course dibuat', 'ok'); if (!edit) location.hash = '#/course/' + r.id; } }] });
  $$('[data-g]', m.el).forEach(b => b.onclick = () => { grad = b.dataset.g; $$('[data-g]', m.el).forEach(x => x.style.borderColor = x === b ? '#022448' : 'transparent'); });
}
function enrollModal(courseId) {
  const c = D.course(courseId), have = new Set(D.enrollments().filter(e => e.course_id === courseId).map(e => e.student_id)), all = D.students();
  const m = modal({ wide: true, title: 'Daftarkan siswa — ' + c.title, body: `<div class="search mb"><span>${icon('search', 'sm')}</span><input type="search" id="en-q" placeholder="Cari nama, kelas…"></div><div class="row mb wrap"><button class="btn sm ghost" id="en-all">Pilih semua yang tampil</button><span class="small muted" id="en-n"></span></div><div id="en-list" style="max-height:48vh;overflow:auto"></div>`,
    actions: [{ label: 'Tutup', close: 1 }, { label: 'Daftarkan terpilih', cls: 'primary', run: async mm => {
      const ids = $$('#en-list input:checked:not(:disabled)', mm.el).map(i => i.value); if (!ids.length) { toast('Pilih minimal satu siswa', 'warn'); return false; }
      const r = await API.write('enroll.set', { course_id: courseId, student_ids: ids }); ids.forEach(id => S.boot.enrollments.push({ id: uuid(), course_id: courseId, student_id: id })); saveSession(); rerender(); toast(r.added + ' siswa didaftarkan', 'ok'); } }] });
  const draw = () => { const q = m.$('#en-q').value.toLowerCase(); const rows = all.filter(s => (s.name + s.class_name + s.email).toLowerCase().includes(q)); m.$('#en-list').innerHTML = rows.map(s => `<label class="row" style="padding:.45rem .3rem;border-top:1px solid var(--line);cursor:pointer"><input type="checkbox" value="${s.id}" ${have.has(s.id) ? 'checked disabled' : ''} style="width:auto;margin:0">${avatar(s.name, 32)}<span class="grow"><b class="small">${esc(s.name)}</b><span class="xs muted" style="display:block">${esc(s.class_name || '-')} · ${esc(s.email)}</span></span>${have.has(s.id) ? '<span class="badge ok">Terdaftar</span>' : ''}</label>`).join('') || '<div class="empty">Tidak ada siswa. Tambahkan lewat menu Pengguna.</div>'; m.$('#en-n').textContent = `${have.size} sudah terdaftar dari ${all.length} siswa`; };
  draw(); m.$('#en-q').oninput = debounce(draw, 100); m.$('#en-all').onclick = () => $$('#en-list input:not(:disabled)', m.el).forEach(i => i.checked = true);
}

/* ---------- editor kurikulum ---------- */
Views.course = {
  title: 'Editor Kurikulum', noRefresh: false,
  render(v, p) {
    const c = D.course(p[0]); if (!c) { v.innerHTML = `<div class="card empty">${icon('warn')}<p>Course tidak ditemukan.</p><a class="btn" href="#/courses">Kembali</a></div>`; return; }
    const chs = L.chapters(c.id), ol = D.outline(c.id), s = L.courseStats(c.id);
    v.innerHTML = `<div class="page-h"><div><a class="small" href="#/courses">${icon('arl', 'sm')} Semua course</a><h1>${esc(c.title)}</h1><p class="muted">${esc(c.author_name)} · ${s.total} unit · ${s.students} siswa terdaftar</p></div><div class="row wrap"><a class="btn ghost" href="#/learn/${c.id}">${icon('eye', 'sm')} Pratinjau</a><button class="btn ghost" id="e-enroll">${icon('users', 'sm')} Siswa</button><button class="btn ghost" id="e-bab">${icon('plus', 'sm')} Bab</button><button class="btn primary" id="e-unit">${icon('plus', 'sm')} Unit</button></div></div>
    ${chs.length ? chs.map((ch, ci) => `<div class="tree-ch"><header><span class="badge navy">${ci + 1}</span><span class="grow">${esc(ch.title)}</span>${ch.id ? `<button class="iconbtn" data-bup="${ch.id}" aria-label="Naikkan bab">${icon('up', 'sm')}</button><button class="iconbtn" data-bdn="${ch.id}" aria-label="Turunkan bab">${icon('dn', 'sm')}</button><button class="iconbtn" data-bedit="${ch.id}" aria-label="Ubah bab">${icon('edit', 'sm')}</button><button class="iconbtn" data-bdel="${ch.id}" aria-label="Hapus bab">${icon('trash', 'sm')}</button>` : ''}<button class="btn sm" data-addin="${ch.id}">${icon('plus', 'sm')} Unit</button></header>
    ${ch.units.length ? ch.units.map((u, ui) => { const tx = L.typeTax(u.type); return `<div class="tree-u tax-${tx}"><span class="tax-ic tax-${tx}">${icon(L.typeIcon(u.type))}</span><div class="grow"><b>${esc(u.title)}</b><div class="xs muted"><span class="tax-dot tax-${tx}" aria-hidden="true"></span>${L.typeLabel(u.type)} · ${esc(u.duration)}${L.isQuiz(u.type) ? ' · KKM ' + u.passing_score : ''}</div></div><button class="iconbtn" data-uup="${u.id}" aria-label="Naikkan">${icon('up', 'sm')}</button><button class="iconbtn" data-udn="${u.id}" aria-label="Turunkan">${icon('dn', 'sm')}</button><button class="iconbtn" data-uedit="${u.id}" aria-label="Ubah unit">${icon('edit', 'sm')}</button><button class="iconbtn" data-udel="${u.id}" aria-label="Hapus unit">${icon('trash', 'sm')}</button></div>`; }).join('') : '<div class="tree-u muted small">Belum ada unit di bab ini.</div>'}</div>`).join('') : `<div class="card empty">${icon('list')}<p>Kurikulum masih kosong. Mulai dengan menambah <b>Bab</b>, lalu <b>Unit</b> (Pre-Exam → Materi → Tugas → Evaluasi → Sertifikat).</p></div>`}`;
    const cid = c.id;
    $('#e-enroll').onclick = () => enrollModal(cid); $('#e-bab').onclick = () => babForm(cid); $('#e-unit').onclick = () => unitForm(cid);
    $$('[data-addin]').forEach(b => b.onclick = () => unitForm(cid, null, b.dataset.addin));
    $$('[data-bedit]').forEach(b => b.onclick = () => babForm(cid, ol.modules.find(m => m.id === b.dataset.bedit)));
    $$('[data-bdel]').forEach(b => b.onclick = async () => { const m = ol.modules.find(x => x.id === b.dataset.bdel); if (!await confirmBox(`Hapus bab <b>${esc(m.title)}</b> dan semua unit di dalamnya?`, 'Hapus bab')) return; await L.mut(() => { const o = S.boot.outlines[cid]; const ids = new Set(o.contents.filter(u => u.module_id === m.id).map(u => u.id)); o.modules = o.modules.filter(x => x.id !== m.id); o.contents = o.contents.filter(u => u.module_id !== m.id); S.boot.progress = (S.boot.progress || []).filter(p => !ids.has(p.content_id)); }, () => API.write('module.delete', { id: m.id })); toast('Bab dihapus', 'ok'); });
    $$('[data-bup],[data-bdn]').forEach(b => b.onclick = () => moveBab(cid, b.dataset.bup || b.dataset.bdn, b.dataset.bup ? -1 : 1));
    $$('[data-uedit]').forEach(b => b.onclick = () => unitForm(cid, ol.contents.find(u => u.id === b.dataset.uedit)));
    $$('[data-udel]').forEach(b => b.onclick = async () => { const u = ol.contents.find(x => x.id === b.dataset.udel); if (!await confirmBox(`Hapus unit <b>${esc(u.title)}</b>?`, 'Hapus unit')) return; await L.mut(() => { const o = S.boot.outlines[cid]; o.contents = o.contents.filter(x => x.id !== u.id); S.boot.progress = (S.boot.progress || []).filter(p => p.content_id !== u.id); }, () => API.write('content.delete', { id: u.id })); toast('Unit dihapus', 'ok'); });
    $$('[data-uup],[data-udn]').forEach(b => b.onclick = () => moveUnit(cid, b.dataset.uup || b.dataset.udn, b.dataset.uup ? -1 : 1));
  }
};
async function moveBab(cid, id, d) {
  const mods = D.outline(cid).modules, i = mods.findIndex(m => m.id === id), j = i + d; if (j < 0 || j >= mods.length) return;
  await L.mut(() => { const o = S.boot.outlines[cid]; const [x] = o.modules.splice(i, 1); o.modules.splice(j, 0, x); o.modules.forEach((m, k) => m.order_index = k + 1); const set = new Set(o.modules.map(m => m.id)); o.contents = (L.chaptersSorted ? o.contents : o.contents); }, () => API.write('content.reorder', { course_id: cid, modules: D.outline(cid).modules.map((m, k) => ({ id: m.id, order_index: k + 1 })) }));
  refreshOutline(cid);
}
async function moveUnit(cid, id, d) {
  const ch = L.chapters(cid).find(c => c.units.some(u => u.id === id)), i = ch.units.findIndex(u => u.id === id), j = i + d; if (j < 0 || j >= ch.units.length) return;
  const order = ch.units.map(u => u.id); [order[i], order[j]] = [order[j], order[i]];
  await L.mut(() => { const o = S.boot.outlines[cid]; order.forEach((uid, k) => { const u = o.contents.find(x => x.id === uid); u.order_index = k + 1; }); const first = o.contents.findIndex(u => order.includes(u.id)); const grp = order.map(uid => o.contents.find(x => x.id === uid)); o.contents = o.contents.filter(u => !order.includes(u.id)); o.contents.splice(first, 0, ...grp); }, () => API.write('content.reorder', { course_id: cid, items: order.map((uid, k) => ({ id: uid, module_id: ch.id, order_index: k + 1 })) }));
}
async function refreshOutline(cid) { try { const r = await API.call('course.get', { id: cid }); S.boot.outlines[cid] = r.outline; saveSession(); rerender(); } catch (e) {} }

function babForm(cid, m) {
  modal({ title: m ? 'Ubah Bab' : 'Bab Baru', body: `<label class="f">Judul bab<input type="text" id="b-t" maxlength="160" value="${esc(m ? m.title : '')}" placeholder="mis. Bab 1 — Pengantar"></label><label class="f">Deskripsi (opsional)<textarea id="b-d" style="min-height:70px">${esc(m ? m.description : '')}</textarea></label>`, actions: [{ label: 'Batal', close: 1 }, { label: 'Simpan', cls: 'primary', run: async mm => {
    const r = await API.write('module.save', { id: m && m.id, course_id: cid, title: mm.$('#b-t').value, description: mm.$('#b-d').value }); const o = S.boot.outlines[cid];
    if (m) Object.assign(m, r); else o.modules.push(r); saveSession(); rerender(); toast('Bab tersimpan', 'ok'); } }] });
}

/* ---------- form unit + editor + kuis ---------- */
let QB = [];
function unitForm(cid, u, moduleId) {
  const ol = D.outline(cid), edit = !!u; QB = []; let loaded = !edit;
  const m = modal({ wide: true, title: edit ? 'Ubah Unit' : 'Unit Baru', body: `<div class="field-grid"><label class="f">Judul unit<input type="text" id="u-t" maxlength="200" value="${esc(u ? u.title : '')}"></label><label class="f">Jenis<select id="u-ty">${COURSE_TYPES.map(t => `<option value="${t[0]}" ${u && u.type === t[0] ? 'selected' : ''}>${t[1]}</option>`).join('')}${u && !COURSE_TYPES.some(t => t[0] === u.type) ? `<option selected value="${esc(u.type)}">${esc(u.type)} (lama)</option>` : ''}</select></label>
  <label class="f">Bab<select id="u-m"><option value="">(tanpa bab)</option>${ol.modules.map(x => `<option value="${x.id}" ${(u ? u.module_id : moduleId) === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label><label class="f">Durasi <span class="hint">(mis. 10 Menit, 45 Detik)</span><input type="text" id="u-du" value="${esc(u ? u.duration : '5 Menit')}"></label></div>
  <div id="u-quizcfg" class="hide"><label class="f">Batas lulus (KKM, 0–100)<input type="number" id="u-ps" min="0" max="100" value="${u ? u.passing_score : 70}"></label></div>
  <div id="u-embedw" class="hide"><label class="f">Tautan video <span class="hint">(YouTube / Google Drive / Vimeo)</span><input type="url" id="u-em" value="${esc(u ? u.embed_url : '')}" placeholder="https://www.youtube.com/watch?v=…"></label></div>
  <div id="u-bodyw"><div class="small" style="font-weight:600;margin-bottom:.3rem" id="u-bodylbl">Isi / instruksi</div><div class="editor-bar" id="ed-bar">${[['bold', '<b>B</b>'], ['italic', '<i>I</i>'], ['underline', '<u>U</u>'], ['h2', 'H2'], ['insertUnorderedList', '•'], ['insertOrderedList', '1.'], ['quote', '❝'], ['link', icon('link', 'sm')], ['img', 'Gbr'], ['rtl', 'RTL'], ['ltr', 'LTR'], ['clear', '⌫']].map(b => `<button type="button" data-cmd="${b[0]}" aria-label="${b[0]}">${b[1]}</button>`).join('')}</div><div class="editor" id="u-body" contenteditable="true" dir="auto">${edit ? '<span class="muted">Memuat…</span>' : ''}</div></div>
  <div id="u-quizw" class="hide mt"><div class="row between mb"><b>Soal kuis</b><div class="row"><button type="button" class="btn sm ghost" id="q-import">Impor cepat</button><button type="button" class="btn sm" id="q-add">${icon('plus', 'sm')} Soal</button></div></div><div id="q-quick" class="hide mb"><textarea id="q-text" placeholder="Soal 1?\nA. pilihan\n*B. pilihan benar (diawali *)\nC. pilihan\n\nSoal 2?\n…"></textarea><button type="button" class="btn sm primary mt" id="q-go">Impor</button></div><div id="q-list"></div></div>`,
    actions: [{ label: 'Batal', close: 1 }, { label: edit ? 'Simpan' : 'Tambah Unit', cls: 'primary', run: async mm => {
      if (!loaded) { toast('Tunggu isi unit selesai dimuat', 'warn'); return false; }
      const type = mm.$('#u-ty').value, p = { id: u && u.id, course_id: cid, title: mm.$('#u-t').value, type, module_id: mm.$('#u-m').value, duration: mm.$('#u-du').value, embed_url: mm.$('#u-em').value, passing_score: mm.$('#u-ps').value, content_body: sanitize(mm.$('#u-body').innerHTML) };
      if (L.isQuiz(type)) p.quiz_data = QB.filter(q => q.question.trim());
      const r = await API.write('content.save', p); const o = S.boot.outlines[cid]; await refreshOutline(cid); toast('Unit tersimpan', 'ok'); } }] });
  const sync = () => { const t = m.$('#u-ty').value, q = L.isQuiz(t); m.$('#u-quizw').classList.toggle('hide', !q); m.$('#u-quizcfg').classList.toggle('hide', !q); m.$('#u-embedw').classList.toggle('hide', t !== 'video'); m.$('#u-bodyw').classList.toggle('hide', q || t === 'sertifikat'); m.$('#u-bodylbl').textContent = L.isTask(t) ? 'Instruksi tugas' : t === 'refleksi' ? 'Pertanyaan refleksi' : 'Isi materi'; if (t === 'pre_exam') m.$('#u-ps').value = u ? u.passing_score : 60; };
  m.$('#u-ty').onchange = sync; sync();
  $$('#ed-bar button', m.el).forEach(b => b.onmousedown = e => { e.preventDefault(); const c = b.dataset.cmd, ed = m.$('#u-body'); ed.focus();
    if (c === 'h2') document.execCommand('formatBlock', false, 'h2'); else if (c === 'quote') document.execCommand('formatBlock', false, 'blockquote'); else if (c === 'link') { const l = prompt('Alamat tautan (https://…)'); if (l && /^https?:/i.test(l)) document.execCommand('createLink', false, l); } else if (c === 'img') { const l = prompt('URL gambar (https://…)'); if (l && /^https:/i.test(l)) document.execCommand('insertImage', false, l); }
    else if (c === 'rtl' || c === 'ltr') { const sel = getSelection(); let n = sel.anchorNode; while (n && n !== ed && !(n.nodeType === 1 && /^(P|DIV|H\d|LI|BLOCKQUOTE)$/.test(n.tagName))) n = n.parentNode; if (n && n !== ed) n.setAttribute('dir', c); else ed.setAttribute('dir', c); } else if (c === 'clear') document.execCommand('removeFormat'); else document.execCommand(c); });
  const drawQ = () => { m.$('#q-list').innerHTML = QB.map((q, i) => `<div class="qb"><div class="row"><b>${i + 1}.</b><input type="text" data-q="${i}" value="${esc(q.question)}" placeholder="Pertanyaan" style="margin:0"><button type="button" class="iconbtn" data-qd="${i}" aria-label="Hapus soal">${icon('trash', 'sm')}</button></div>${q.options.map((o, j) => `<div class="o"><input type="radio" name="r${i}" ${q.answerIndex === j ? 'checked' : ''} data-qa="${i}:${j}" style="width:auto" aria-label="Jawaban benar"><input type="text" data-qo="${i}:${j}" value="${esc(o)}" placeholder="Pilihan ${String.fromCharCode(65 + j)}">${q.options.length > 2 ? `<button type="button" class="iconbtn" data-qr="${i}:${j}" aria-label="Hapus pilihan">${icon('x', 'sm')}</button>` : ''}</div>`).join('')}<div class="row mt"><button type="button" class="btn sm ghost" data-qad="${i}">+ Pilihan</button><input type="text" data-qe="${i}" value="${esc(q.explanation || '')}" placeholder="Pembahasan (tampil setelah lulus)" style="margin:0"></div></div>`).join('') || '<div class="empty small">Belum ada soal. Klik “+ Soal” atau “Impor cepat”.</div>'; };
  const qd = e => { const t = e.target; if (t.dataset.q !== undefined) QB[+t.dataset.q].question = t.value; else if (t.dataset.qo) { const [i, j] = t.dataset.qo.split(':'); QB[i].options[j] = t.value; } else if (t.dataset.qe !== undefined) QB[+t.dataset.qe].explanation = t.value; else if (t.dataset.qa) { const [i, j] = t.dataset.qa.split(':'); QB[i].answerIndex = +j; } };
  m.$('#q-list').addEventListener('input', qd); m.$('#q-list').addEventListener('change', qd);
  m.$('#q-list').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.qd) QB.splice(+b.dataset.qd, 1); else if (b.dataset.qad) QB[+b.dataset.qad].options.push(''); else if (b.dataset.qr) { const [i, j] = b.dataset.qr.split(':').map(Number); QB[i].options.splice(j, 1); if (QB[i].answerIndex >= QB[i].options.length) QB[i].answerIndex = 0; } else return; drawQ(); });
  m.$('#q-add').onclick = () => { QB.push({ id: 'q' + (QB.length + 1) + '_' + uuid().slice(0, 4), question: '', options: ['', '', '', ''], answerIndex: 0, explanation: '' }); drawQ(); };
  m.$('#q-import').onclick = () => m.$('#q-quick').classList.toggle('hide');
  m.$('#q-go').onclick = () => { const blocks = m.$('#q-text').value.split(/\n\s*\n/); blocks.forEach(b => { const ls = b.split('\n').map(x => x.trim()).filter(Boolean); if (ls.length < 3) return; const opts = [], q = { id: 'q' + (QB.length + 1) + '_' + uuid().slice(0, 4), question: ls[0].replace(/^\d+[.)]\s*/, ''), options: opts, answerIndex: 0, explanation: '' }; ls.slice(1).forEach(l => { const c = l.startsWith('*'); const t = l.replace(/^\*?\s*[A-Ea-e][.)]\s*/, ''); if (c) q.answerIndex = opts.length; opts.push(t); }); QB.push(q); }); m.$('#q-text').value = ''; m.$('#q-quick').classList.add('hide'); drawQ(); toast('Soal diimpor', 'ok'); };
  drawQ();
  if (edit) API.call('content.get', { id: u.id }).then(d => { m.$('#u-body').innerHTML = sanitize(d.body || ''); if (d.quiz_data) { QB = d.quiz_data; drawQ(); } loaded = true; }).catch(e => { toast(e.message, 'err'); m.close(); });
}
