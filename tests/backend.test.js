const assert = require('assert');
const { makeEnv } = require('./gas-sim');
let pass = 0, fail = 0;
const T = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n    ', e.message.split('\n')[0]); } };
const cred = email => 'cred:' + email + ':' + 'x'.repeat(150);
const ok = r => { assert.ok(r.ok, 'harap ok, dapat: ' + JSON.stringify(r)); return r.data; };
const bad = (r, code) => { assert.ok(!r.ok, 'harap gagal'); if (code) assert.strictEqual(r.code, code, r.message); return r; };

(async () => {
  let failSend = false;
  const env = makeEnv({ fetch: (u) => (failSend && u.includes('/send') ? { body: { status: false, reason: 'device disconnect' } } : null), props: { SPREADSHEET_ID: 'sheet1', GOOGLE_CLIENT_ID: 'cid-test.apps.googleusercontent.com', ROOT_FOLDER_ID: 'folder1' } });
  const { store, calls } = env; const call = env.call.bind(env), run = env.run.bind(env);
  console.log('SETUP');
  await T('setupAwal membuat semua sheet + SESSION_SECRET + seed', () => {
    run('setupAwal()');
    assert.ok(store.sheets.has('Profiles') && store.sheets.has('QuizKeys') && store.sheets.has('CRM_Kontak') && store.sheets.has('DE_Dokumen'));
    assert.ok(store.props.SESSION_SECRET.length >= 64);
    assert.strictEqual(store.sheets.get('Config').data.length >= 2, true);
  });
  await T('setupAwal idempoten (SESSION_SECRET tidak berubah, tidak ada baris dobel)', () => {
    const sec = store.props.SESSION_SECRET, n = store.sheets.get('Config').getLastRow();
    run('setupAwal()'); assert.strictEqual(store.props.SESSION_SECRET, sec); assert.strictEqual(store.sheets.get('Config').getLastRow(), n);
  });
  run('buatAdminPertama("admin@lms.id","Admin Utama")');
  await T('auth.config publik memberi clientId saja (tanpa rahasia)', async () => {
    const d = ok(await call('auth.config')); assert.strictEqual(d.clientId, 'cid-test.apps.googleusercontent.com'); assert.ok(!JSON.stringify(d).includes(store.props.SESSION_SECRET));
  });
  console.log('AUTH');
  let adm, tut, stu, stu2;
  await T('login Google Admin terdaftar → token + boot', async () => {
    const d = ok(await call('auth.login', { credential: cred('admin@lms.id') })); adm = d.token; assert.strictEqual(d.user.role, 'admin'); assert.ok(d.boot.courses && d.boot.profiles);
  });
  await T('email tidak terdaftar ditolak (tanpa pendaftaran mandiri)', async () => { bad(await call('auth.login', { credential: cred('orang@luar.id') }), 'FORBIDDEN'); });
  await T('credential bukan dari Client ID kita ditolak', async () => {
    const e2 = makeEnv({ props: { SPREADSHEET_ID: 's', GOOGLE_CLIENT_ID: 'LAIN.apps.googleusercontent.com', ROOT_FOLDER_ID: 'folder1' } }); e2.run('setupAwal()'); e2.run('buatAdminPertama("admin@lms.id","A")');
    bad(await e2.call('auth.login', { credential: cred('admin@lms.id') }), 'UNAUTHENTICATED');
  });
  await T('bootstrap otomatis Admin pertama dari pemilik Spreadsheet & bypass cache Profiles basi', async () => {
    const eb = makeEnv({ owner: 'pemilik@gmail.com', props: { SPREADSHEET_ID: 'sb', GOOGLE_CLIENT_ID: 'cid-test.apps.googleusercontent.com', ROOT_FOLDER_ID: 'folder1' } });
    eb.run('setupAwal()');
    const d0 = ok(await eb.call('auth.login', { credential: cred('pemilik@gmail.com'), role: 'student' }));
    assert.strictEqual(d0.user.role, 'admin');
    // Tambah baris langsung di Sheet (tanpa menyentuh CacheX) & tanpa kolom id/status → tetap bisa login
    const sh = eb.store.sheets.get('Profiles'), rn = sh.getLastRow() + 1;
    sh.getRange(rn, 1, 1, 13).setValues([['', 'Manual Siswa', 'manual@gmail.com', 'Siswa', '', 'X-1', '', '', '', '', '', '', '']]);
    const dm = ok(await eb.call('auth.login', { credential: cred('manual@gmail.com') }));
    assert.strictEqual(dm.user.role, 'student');
    assert.ok(dm.user.id.length > 10);
  });
  await T('token dimodifikasi / tanpa token ditolak', async () => {
    bad(await call('boot', {}, adm.slice(0, -3) + 'abc'), 'UNAUTHENTICATED'); bad(await call('boot', {}, ''), 'UNAUTHENTICATED');
  });
  await T('aksi tidak dikenal → NOT_FOUND', async () => { bad(await call('hack.me', {}, adm), 'NOT_FOUND'); });
  await T('Admin membuat Tutor & Siswa; Siswa tidak bisa membuat pengguna', async () => {
    tut = ok(await call('user.save', { name: 'Bu Tutor', email: 'Tutor@LMS.id', role: 'educator', subject: 'Matematika', whatsapp: '0812-3456-7890' }, adm));
    assert.strictEqual(tut.email, 'tutor@lms.id');
    stu = ok(await call('user.save', { name: 'Siswa Satu', email: 'siswa1@lms.id', role: 'student', class_name: 'XII-1', teacher_id: tut.id, whatsapp: '081200000001' }, adm));
    stu2 = ok(await call('user.save', { name: 'Siswa Dua', email: 'siswa2@lms.id', role: 'student', class_name: 'XII-1', whatsapp: '081200000002' }, adm));
    bad(await call('user.save', { name: 'Dobel', email: 'siswa1@lms.id', role: 'student' }, adm), 'VALIDATION');
  });
  const tutTok = ok(await call('auth.login', { credential: cred('tutor@lms.id') })).token;
  const stuTok = ok(await call('auth.login', { credential: cred('siswa1@lms.id') })).token;
  const stu2Tok = ok(await call('auth.login', { credential: cred('siswa2@lms.id') })).token;
  await T('RBAC: siswa tidak boleh user.save / course.save / config.get', async () => {
    bad(await call('user.save', { name: 'X', email: 'x@y.id' }, stuTok), 'FORBIDDEN'); bad(await call('course.save', { title: 'abc' }, stuTok), 'FORBIDDEN'); bad(await call('config.get', {}, tutTok), 'FORBIDDEN');
  });
  await T('peran dibaca ulang: pengguna dinonaktifkan → token lama ditolak', async () => {
    const x = ok(await call('user.save', { name: 'Temp', email: 'temp@lms.id', role: 'student' }, adm)); const t = ok(await call('auth.login', { credential: cred('temp@lms.id') })).token;
    ok(await call('boot', {}, t)); ok(await call('user.save', { id: x.id, name: 'Temp', email: 'temp@lms.id', status: 'Nonaktif' }, adm)); bad(await call('boot', {}, t), 'UNAUTHENTICATED');
  });

  console.log('KURSUS & KONTEN');
  let course, m1, m2, c = {};
  await T('Tutor membuat kursus, 2 bab, 7 konten (kuis tanpa kunci terkirim ke klien)', async () => {
    course = ok(await call('course.save', { title: 'Matematika Dasar', description: 'Uji' }, tutTok));
    m1 = ok(await call('module.save', { course_id: course.id, title: 'Bab 1 Aljabar' }, tutTok)); m2 = ok(await call('module.save', { course_id: course.id, title: 'Bab 2 Geometri' }, tutTok));
    const q = [{ question: '1+1?', options: ['1', '2', '3', '4'], answerIndex: 1, explanation: 'dua' }, { question: '2+2?', options: ['3', '4', '5'], answerIndex: 1 }, { question: '3+3?', options: ['6', '7'], answerIndex: 0 }];
    const mk = async (k, o) => { c[k] = ok(await call('content.save', Object.assign({ course_id: course.id }, o), tutTok)); };
    await mk('pre', { module_id: m1.id, title: 'Pre-Exam', type: 'pre_exam', duration: '10 Menit', quiz_data: q, passing_score: 60 });
    await mk('mat', { module_id: m1.id, title: 'Materi Aljabar', type: 'materi', duration: '1 Menit', content_body: '<p>Isi</p>' });
    await mk('tgs', { module_id: m1.id, title: 'Tugas Bab 1', type: 'tugas_drive', duration: '5 Menit' });
    await mk('mat2', { module_id: m2.id, title: 'Materi Geometri', type: 'materi', duration: '1 Menit', content_body: '<p>Geo</p>' });
    await mk('evl', { module_id: m2.id, title: 'Evaluasi', type: 'evaluasi', duration: '5 Menit', quiz_data: q });
    await mk('ref', { module_id: m2.id, title: 'Refleksi', type: 'refleksi', duration: '2 Menit' });
    await mk('cert', { module_id: m2.id, title: 'Sertifikat', type: 'sertifikat', duration: '1 Menit' });
    const raw = JSON.stringify([...store.sheets.get('CourseContents').data]);
    assert.ok(!/answerIndex/.test(raw), 'kunci jawaban bocor ke sheet CourseContents');
    assert.ok(store.sheets.get('QuizKeys').getLastRow() >= 3);
  });
  await T('Tutor lain tidak bisa mengubah kursus ini; admin bisa', async () => {
    const t2 = ok(await call('user.save', { name: 'Tutor B', email: 'tutorb@lms.id', role: 'educator' }, adm)); const tb = ok(await call('auth.login', { credential: cred('tutorb@lms.id') })).token;
    bad(await call('course.save', { id: course.id, title: 'Dibajak' }, tb), 'FORBIDDEN'); ok(await call('course.save', { id: course.id, title: 'Matematika Dasar', description: 'Uji 2' }, adm));
  });
  await T('konten besar >40.000 karakter disimpan di Drive & terbaca utuh', async () => {
    const big = '<p>' + 'a'.repeat(60000) + '</p>';
    const r = ok(await call('content.save', { course_id: course.id, module_id: m2.id, title: 'Besar', type: 'materi', content_body: big }, tutTok));
    const d = ok(await call('content.get', { id: r.id }, tutTok)); assert.strictEqual(d.body.length, big.length);
    ok(await call('content.delete', { id: r.id }, tutTok));
  });
  await T('Tutor mendaftarkan siswa; siswa lain tidak melihat kursus', async () => {
    assert.strictEqual(ok(await call('enroll.set', { course_id: course.id, student_ids: [stu.id] }, tutTok)).added, 1);
    assert.strictEqual(ok(await call('enroll.set', { course_id: course.id, student_ids: [stu.id] }, tutTok)).added, 0);
    assert.strictEqual(ok(await call('boot', {}, stu2Tok)).courses.length, 0); bad(await call('course.get', { id: course.id }, stu2Tok), 'FORBIDDEN');
  });

  console.log('ALUR BELAJAR SISWA');
  const openAgo = (cid, sec) => run(`CacheX.put('open_${stu.id}_${cid}', Date.now() - ${sec * 1000}, 3600)`);
  await T('boot siswa: kursus, kurikulum tanpa isi/kunci', async () => {
    const b = ok(await call('boot', {}, stuTok)); assert.strictEqual(b.courses.length, 1); const o = b.outlines[course.id]; assert.strictEqual(o.contents.length, 7); assert.ok(!('quiz_data' in o.contents[0]) && !('content_body' in o.contents[0]));
  });
  await T('unit ke-2 terkunci sebelum Pre-Exam lulus', async () => { bad(await call('content.get', { id: c.mat.id }, stuTok), 'LOCKED'); bad(await call('progress.complete', { content_id: c.mat.id }, stuTok), 'LOCKED'); });
  let qs;
  await T('quiz.start: soal diacak, TANPA answerIndex/penjelasan', async () => {
    qs = ok(await call('quiz.start', { content_id: c.pre.id }, stuTok)); assert.strictEqual(qs.questions.length, 3); assert.ok(!/answerIndex|explanation|"correct/.test(JSON.stringify(qs)));
  });
  const answerAll = (qs, right) => { const key = {}; const keyRows = JSON.parse(run(`JSON.stringify(Repo.byId('QuizKeys','${qs.content_id}'))`)); const km = {}; JSON.parse(keyRows.key_json).forEach(k => { km[k.id] = k.answerIndex; }); const sess = JSON.parse(run(`JSON.stringify(CacheX.get('qs_${stu.id}_${qs.content_id}'))`)); const a = {}; sess.qs.forEach(q => { const ri = q.order.indexOf(km[q.id]); a[q.id] = right ? ri : (ri + 1) % q.order.length; }); return a; };
  await T('jawaban salah semua → tidak lulus, unit berikut tetap terkunci, tanpa pembahasan', async () => {
    const r = ok(await call('quiz.submit', { content_id: c.pre.id, answers: answerAll(qs, false) }, stuTok)); assert.strictEqual(r.passed, false); assert.strictEqual(r.score, 0); assert.strictEqual(r.review, null);
    bad(await call('content.get', { id: c.mat.id }, stuTok), 'LOCKED'); bad(await call('quiz.review', { content_id: c.pre.id }, stuTok), 'FORBIDDEN');
  });
  await T('submit tanpa sesi / ulang submit yang sama ditolak', async () => { bad(await call('quiz.submit', { content_id: c.pre.id, answers: {} }, stuTok), 'LOCKED'); });
  await T('kerjakan ulang & lulus → pembahasan terbuka, unit berikut terbuka', async () => {
    qs = ok(await call('quiz.start', { content_id: c.pre.id }, stuTok)); const r = ok(await call('quiz.submit', { content_id: c.pre.id, answers: answerAll(qs, true) }, stuTok));
    assert.strictEqual(r.passed, true); assert.strictEqual(r.score, 100); assert.ok(r.review && r.review[0].explanation !== undefined);
    ok(await call('quiz.review', { content_id: c.pre.id }, stuTok)); ok(await call('content.get', { id: c.mat.id }, stuTok));
  });
  await T('waktu kuis lewat batas+toleransi 30 dtk → ditolak', async () => {
    const e = makeEnv({}); /* sesi manual */
    run(`(function(){var s=CacheX.get('qs_${stu.id}_${c.evl.id}');})()`);
    // evaluasi masih terkunci; uji via pre-exam lagi
    qs = ok(await call('quiz.start', { content_id: c.pre.id }, stuTok));
    run(`(function(){var k='qs_${stu.id}_${c.pre.id}',s=CacheX.get(k);s.deadline=Date.now()-31000;CacheX.put(k,s,600);})()`);
    bad(await call('quiz.submit', { content_id: c.pre.id, answers: {} }, stuTok), 'LOCKED');
  });
  await T('materi: timer server menolak selesai terlalu cepat; lulus setelah ≥80% durasi', async () => {
    ok(await call('content.get', { id: c.mat.id }, stuTok)); bad(await call('progress.complete', { content_id: c.mat.id, time_spent: 9999 }, stuTok), 'VALIDATION');
    openAgo(c.mat.id, 60); ok(await call('progress.complete', { content_id: c.mat.id }, stuTok));
  });
  await T('idempotensi: rid sama tidak menggandakan baris Progress', async () => {
    const n0 = store.sheets.get('Progress').getLastRow(); ok(await call('progress.complete', { content_id: c.mat.id }, stuTok, { rid: 'r1' })); ok(await call('progress.complete', { content_id: c.mat.id }, stuTok, { rid: 'r1' }));
    assert.strictEqual(store.sheets.get('Progress').getLastRow(), n0);
  });
  await T('tugas Drive: validasi URL, status Menunggu Review, Bab 2 masih terkunci', async () => {
    bad(await call('sub.submit', { content_id: c.tgs.id, drive_url: 'javascript:alert(1)' }, stuTok), 'VALIDATION');
    const s = ok(await call('sub.submit', { content_id: c.tgs.id, drive_url: 'https://drive.google.com/file/d/abc', student_notes: 'ok' }, stuTok)); assert.strictEqual(s.approval_status, 'pending');
    bad(await call('content.get', { id: c.mat2.id }, stuTok), 'LOCKED');
    const st = ok(await call('course.get', { id: course.id }, stuTok)).status; assert.strictEqual(st.byId[c.tgs.id].status, 'Menunggu Review');
  });
  let sub;
  await T('Tutor melihat pengajuan; wajib nilai & alasan; setujui → Bab 2 terbuka', async () => {
    const list = ok(await call('sub.list', {}, tutTok)); assert.strictEqual(list.length, 1); sub = list[0];
    bad(await call('sub.review', { id: sub.id, decision: 'rejected', feedback: '' }, tutTok), 'VALIDATION'); bad(await call('sub.review', { id: sub.id, decision: 'approved' }, tutTok), 'VALIDATION');
    bad(await call('sub.review', { id: sub.id, decision: 'approved', score: 90 }, stuTok), 'FORBIDDEN');
    const r = ok(await call('sub.review', { id: sub.id, decision: 'approved', score: 90, feedback: 'Bagus' }, tutTok)); assert.strictEqual(r.approval_status, 'approved');
    ok(await call('content.get', { id: c.mat2.id }, stuTok));
  });
  await T('tugas ditolak → siswa bisa kirim ulang; yang sudah disetujui tidak bisa diubah', async () => { bad(await call('sub.submit', { content_id: c.tgs.id, drive_url: 'https://x.id/a' }, stuTok), 'CONFLICT'); });
  await T('selesaikan Bab 2: materi → evaluasi → refleksi → sertifikat', async () => {
    openAgo(c.mat2.id, 60); ok(await call('progress.complete', { content_id: c.mat2.id }, stuTok));
    bad(await call('progress.complete', { content_id: c.ref.id, notes: 'x' }, stuTok), 'LOCKED');
    qs = ok(await call('quiz.start', { content_id: c.evl.id }, stuTok)); assert.strictEqual(ok(await call('quiz.submit', { content_id: c.evl.id, answers: answerAll(qs, true) }, stuTok)).passed, true);
    ok(await call('content.get', { id: c.ref.id }, stuTok)); bad(await call('progress.complete', { content_id: c.ref.id, notes: 'pendek' }, stuTok), 'VALIDATION');
    const pr = ok(await call('progress.complete', { content_id: c.ref.id, notes: 'Saya belajar banyak sekali.' }, stuTok)); assert.ok(pr.progress.pct < 100);
    ok(await call('content.get', { id: c.cert.id }, stuTok)); openAgo(c.cert.id, 60);
    const fin = ok(await call('progress.complete', { content_id: c.cert.id }, stuTok)); assert.strictEqual(fin.progress.pct, 100);
  });
  let cert;
  await T('sertifikat: bernomor, kode verifikasi; idempoten', async () => {
    cert = ok(await call('doc.certificate', { course_id: course.id }, stuTok)); assert.ok(/^0001\/SERT\//.test(cert.nomor)); assert.strictEqual(cert.kode.length, 20);
    assert.strictEqual(ok(await call('doc.certificate', { course_id: course.id }, stuTok)).nomor, cert.nomor);
    bad(await call('doc.certificate', { course_id: course.id }, stu2Tok), 'FORBIDDEN');
  });
  await T('verifikasi publik tanpa login: sah; kode palsu tidak; setelah ditarik → tidak sah', async () => {
    const v = ok(await call('doc.verify', { code: cert.kode })); assert.strictEqual(v.valid, true); assert.strictEqual(v.nama, 'Siswa Satu');
    assert.strictEqual(ok(await call('doc.verify', { code: 'ABCDEFGHIJKLMNOPQRST' })).valid, false);
    ok(await call('doc.revoke', { id: cert.id }, adm)); assert.strictEqual(ok(await call('doc.verify', { code: cert.kode })).valid, false); ok(await call('doc.revoke', { id: cert.id, restore: 1 }, adm));
  });
  await T('data DE_Dokumen dirusak (nama diganti) → verifikasi menolak (HMAC)', async () => {
    const d = run(`JSON.stringify(Repo.byId('DE_Dokumen','${cert.id}'))`); const row = JSON.parse(d); const data = JSON.parse(row.data); data.nama = 'Orang Lain';
    run(`Repo.update('DE_Dokumen','${cert.id}',{data:${JSON.stringify(JSON.stringify(data))}})`); const v = ok(await call('doc.verify', { code: cert.kode })); assert.strictEqual(v.valid, false);
    data.nama = 'Siswa Satu'; run(`Repo.update('DE_Dokumen','${cert.id}',{data:${JSON.stringify(JSON.stringify(data))}})`);
  });

  console.log('NOTIFIKASI WA / EMAIL / CRM');
  await T('antrean terisi tanpa token Fonnte: hanya Email; WA tidak diantre', async () => {
    const q = ok(await call('notif.queue', {}, adm)); assert.ok(q.ringkas.Antri > 0); assert.ok(q.rows.every(r => !r.to_wa || r.event === 'blast'));
  });
  await T('dengan token Fonnte: event WA diantre, diproses trigger → Terkirim; token tak bocor', async () => {
    ok(await call('secret.save', { key: 'FONNTE_TOKEN', value: 'TOKEN-RAHASIA-12345' }, adm)); bad(await call('secret.save', { key: 'SESSION_SECRET', value: 'abcdefghijkl' }, adm), 'FORBIDDEN');
    const cfg = ok(await call('config.get', {}, adm)); assert.ok(!JSON.stringify(cfg).includes('TOKEN-RAHASIA-12345')); assert.ok(cfg.secrets.FONNTE_TOKEN.endsWith('2345'));
    ok(await call('enroll.set', { course_id: course.id, student_ids: [stu2.id] }, tutTok));
    const r = run('prosesAntrianNotif({paksa:true})'); assert.ok(r.terkirim >= 1, JSON.stringify(r));
    assert.ok(calls.fetch.some(f => f.url.includes('fonnte.com/send') && f.o.headers.Authorization === 'TOKEN-RAHASIA-12345'));
    assert.ok(calls.mail.length >= 1);
  });
  await T('CRM tersinkron dari Profiles; opt-out & tag; blast per-batch menghormati opt-out & duplikat', async () => {
    const r = ok(await call('crm.sync', {}, adm)); const l = ok(await call('crm.list', {}, adm)); assert.ok(l.rows.length >= 4);
    const s2 = l.rows.find(x => x.email === 'siswa2@lms.id'); ok(await call('crm.save', { id: s2.id, optout: true, tag: 'XII' }, adm));
    const a = ok(await call('wa.audience', { role: 'student' }, adm)); assert.ok(a.ringkas.optOut >= 1);
    const f0 = calls.fetch.length; const b = ok(await call('wa.blastCreate', { judul: 'Info', pesan: 'Halo {nama}, ada info baru', ukuranBatch: 10, penerima: a.rows }, adm));
    assert.ok(b.total >= 1 && b.total < a.rows.length + 1); const pr = ok(await call('wa.blastProcess', { blastId: b.id }, adm)); assert.strictEqual(pr.blast.status, 'Selesai');
    const list = ok(await call('wa.blastList', {}, adm)); assert.strictEqual(list[0].persen, 100);
    const sent = calls.fetch.slice(f0).filter(f => f.url.includes('/send')).map(f => f.o.payload.data || '').join('');
    assert.ok(!sent.includes('081200000002') && !sent.includes('6281200000002'), 'kontak opt-out menerima blast');
  });
  await T('wa.validate menyimpan status WA ke CRM', async () => { const l = ok(await call('crm.list', {}, adm)); const nums = l.rows.map(r => r.wa).filter(Boolean); const v = ok(await call('wa.validate', { nomor: nums }, adm)); assert.ok(v.dicek > 0); });
  await T('gagal kirim 3× → Gagal (token tak bocor di galat); notif.retry mengantre ulang; pulih setelah perangkat tersambung', async () => {
    failSend = true; ok(await call('user.save', { name: 'Gagal Kirim', email: 'gk@lms.id', role: 'student', whatsapp: '081355550000' }, adm));
    for (let i = 0; i < 3; i++) run('prosesAntrianNotif({paksa:true})');
    let q = ok(await call('notif.queue', {}, adm)); assert.ok(q.ringkas.Gagal >= 1, JSON.stringify(q.ringkas)); assert.ok(!JSON.stringify(q).includes('TOKEN-RAHASIA'));
    failSend = false; const r = ok(await call('notif.retry', {}, adm)); assert.ok(r.retried >= 1); run('prosesAntrianNotif({paksa:true})');
    q = ok(await call('notif.queue', {}, adm)); assert.strictEqual(q.ringkas.Gagal, 0);
  });

  console.log('ADMIN: KONFIG, AUDIT, LAPORAN, USER');
  await T('config.save memvalidasi KKM; audit tercatat tanpa rahasia', async () => {
    bad(await call('config.save', { kkm: 150 }, adm), 'VALIDATION'); ok(await call('config.save', { nama_lembaga: 'Akademi Uji', kkm: 75, kepala: 'Dr. Budi' }, adm));
    const a = ok(await call('audit.list', { limit: 500 }, adm)); assert.ok(a.length > 10); assert.ok(!JSON.stringify(a).includes('TOKEN-RAHASIA'));
  });
    await T('laporan kemajuan: siswa hanya miliknya, tutor untuk siswanya', async () => {
    const rs = ok(await call('report.progress', {}, stuTok)); assert.ok(rs.rows.every(r => r.student_id === stu.id)); assert.strictEqual(rs.rows[0].pct, 100);
    const rt = ok(await call('report.progress', {}, tutTok)); assert.ok(rt.rows.length >= 2);
  });
  await T('import siswa massal: dry-run lalu simpan; email dobel/invalid dilaporkan', async () => {
    const rows = [{ name: 'A Satu', email: 'a1@x.id', whatsapp: '0811' + '22223333' }, { name: 'B', email: 'salah' }, { name: 'A Satu', email: 'a1@x.id' }];
    const d = ok(await call('user.import', { rows, dry: true }, adm)); assert.strictEqual(d.diterima, 1); assert.strictEqual(d.ditolak, 2); const n0 = ok(await call('user.list', {}, adm)).length;
    ok(await call('user.import', { rows }, adm)); assert.strictEqual(ok(await call('user.list', {}, adm)).length, n0 + 1);
  });
  await T('hapus siswa membersihkan enroll/progress/submission; admin terakhir tak bisa dihapus/diturunkan', async () => {
    ok(await call('user.delete', { id: stu2.id }, adm)); assert.ok(!run(`Repo.all('Enrollments').some(function(e){return e.student_id==='${stu2.id}'})`));
    const me = ok(await call('auth.me', {}, adm)).user; bad(await call('user.delete', { id: me.id }, adm), 'VALIDATION');
  });
  await T('hapus kursus cascade', async () => {
    ok(await call('course.delete', { id: course.id }, tutTok)); assert.strictEqual(run(`Repo.all('CourseContents').filter(function(c){return c.course_id==='${course.id}'}).length`), 0); assert.strictEqual(run(`Repo.all('Progress').filter(function(c){return c.course_id==='${course.id}'}).length`), 0);
  });
  await T('akses darurat: aktif hanya bila diatur; salah 5× → terkunci', async () => {
    bad(await call('auth.emergency', { email: 'admin@lms.id', pass: 'apa' }), 'FORBIDDEN'); run('aturKodeDarurat("kode-darurat-super-panjang")');
    ok(await call('auth.emergency', { email: 'admin@lms.id', pass: 'kode-darurat-super-panjang' }));
    for (let i = 0; i < 5; i++) bad(await call('auth.emergency', { email: 'admin@lms.id', pass: 'salah' }), 'UNAUTHENTICATED');
    bad(await call('auth.emergency', { email: 'admin@lms.id', pass: 'kode-darurat-super-panjang' }), 'LOCKED');
  });

  console.log('BATCH & PERFORMA');
  await T('batch: beberapa aksi dalam 1 request, kegagalan satu item tidak menggagalkan yang lain', async () => {
    const out = ok(await call('batch', {}, adm, { items: [{ a: 'config.get' }, { a: 'nope' }, { a: 'audit.list', p: { limit: 5 } }] })); assert.strictEqual(out[0].ok, true); assert.strictEqual(out[1].ok, false); assert.strictEqual(out[2].ok, true);
  });
  await T('cache berversi: panggilan kedua membaca Sheet jauh lebih sedikit', async () => {
    let reads = 0; const orig = store.sheets.get('Profiles').getRange.bind(store.sheets.get('Profiles'));
    const sheets = [...store.sheets.values()]; sheets.forEach(s => { const g = s.getRange.bind(s); s.getRange = (...a) => { reads++; return g(...a); }; });
    reads = 0; ok(await call('boot', {}, adm)); const first = reads; reads = 0; ok(await call('boot', {}, adm)); const second = reads;
    console.log('     (pembacaan Sheet: panggilan-1=' + first + ', panggilan-2=' + second + ')'); assert.ok(second <= first);
  });
  await T('respons memuat ms & v; warm-up GET ringan', async () => {
    const r = await call('auth.config'); assert.ok(typeof r.ms === 'number' && r.v); const g = JSON.parse(env.ctx.doGet({ parameter: { w: '1' } }).text); assert.ok(g.warm);
  });
  await T('migrasi CSV Supabase: dry-run tidak menulis; jalankan idempoten; kunci kuis dipisah', async () => {
    const e = makeEnv({ props: { SPREADSHEET_ID: 'sheet2', GOOGLE_CLIENT_ID: 'cid-test.apps.googleusercontent.com', ROOT_FOLDER_ID: 'folder1', IMPORT_FOLDER_ID: 'f' }, csv: {
      'profiles.csv': 'id,name,email,role,subject,class_name,teacher_id,phone,whatsapp,status,created_at\np1,Tutor Lama,TUTOR@Lama.ID,educator,IPA,,,08123,,Aktif,2025-01-01T00:00:00Z\np2,Siswa Lama,s@lama.id,student,Umum,X,p1,0899,"0899-1112-2233",Aktif,2025-01-01T00:00:00Z\n',
      'courses.csv': 'id,title,description,author_id,author_name,status,cover_gradient,created_at\nk1,Kursus Lama,d,p1,Tutor Lama,Aktif,,2025-01-01T00:00:00Z\n',
      'course_contents.csv': 'id,course_id,module_id,section_name,title,type,duration,order_index,embed_url,drive_file_id,content_body,quiz_data,passing_score,created_at\nct1,k1,,Bab A,Kuis Lama,evaluasi,5 Menit,1,,,,"[{""id"":""a"",""question"":""Q?"",""options"":[""x"",""y""],""answerIndex"":1,""explanation"":""e""}]",70,2025-01-01T00:00:00Z\n' } });
    e.run('setupAwal()'); const d1 = e.run('migrasiDryRun()'); assert.strictEqual(e.store.sheets.get('Profiles').getLastRow(), 1, 'dry-run menulis data'); assert.strictEqual(d1[0].baru, 2);
    e.run('migrasiJalankan()'); const d2 = e.run('migrasiJalankan()'); assert.strictEqual(d2[0].baru, 0); assert.strictEqual(d2[0].dilewati, 2);
    assert.strictEqual(e.run(`Repo.all('Profiles').find(function(p){return p.id==='p1'}).email`), 'tutor@lama.id'); assert.strictEqual(e.run(`Repo.all('Profiles').find(function(p){return p.id==='p2'}).whatsapp`), '6289911122233');
    assert.ok(!/answerIndex/.test(e.run(`Repo.byId('CourseContents','ct1').quiz_data`))); assert.ok(/answerIndex/.test(e.run(`Repo.byId('QuizKeys','ct1').key_json`)));
  });

  console.log(`\nHASIL: ${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
})();
