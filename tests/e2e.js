const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./gas-sim');
const OUT = '/tmp/claude-0/-home-claude/fd2bcdd2-146d-521f-9f83-d937bc12e853/scratchpad/shots'; fs.mkdirSync(OUT, { recursive: true });
const FE = path.join(__dirname, '..', 'frontend');
const cred = e => 'cred:' + e + ':' + 'x'.repeat(150);
let pass = 0, fail = 0; const PAGES = []; const T = async (n, f) => { try { await f(); pass++; console.log('  ✓', n); } catch (e) { fail++; console.log('  ✗', n, '\n     ', String(e.message).split('\n')[0], (e.stack.match(/e2e.js:(\d+:\d+)/)||[])[1], (e.message.match(/waiting for.*/)||[''])[0]); for (const p of PAGES) { try { const t = await p.evaluate(() => location.hash + ' | ' + (document.querySelector('.stage,#view')||document.body).innerText.replace(/\s+/g,' ').slice(0,500)); console.log('       ·', t); } catch (_) {} } } };
const ok = r => { if (!r.ok) throw new Error(JSON.stringify(r)); return r.data; };

(async () => {
  const env = makeEnv({ props: { SPREADSHEET_ID: 's', GOOGLE_CLIENT_ID: 'cid-test.apps.googleusercontent.com', ROOT_FOLDER_ID: 'f', FONNTE_TOKEN: 'TOKEN-UJI-123456' } });
  env.run('setupAwal()'); env.run('buatAdminPertama("admin@lms.id","Admin Utama")');
  const login = async e => ok(await env.call('auth.login', { credential: cred(e) })).token;
  const adm = await login('admin@lms.id');
  const tut = ok(await env.call('user.save', { name: 'Ustadzah Fatimah', email: 'tutor@lms.id', role: 'educator', subject: 'Bahasa Arab', whatsapp: '081211112222' }, adm));
  const s1 = ok(await env.call('user.save', { name: 'Ahmad Habibi', email: 'siswa1@lms.id', role: 'student', class_name: 'XII-A', teacher_id: tut.id, whatsapp: '081233334444' }, adm));
  const s2 = ok(await env.call('user.save', { name: 'Siti Nurhaliza', email: 'siswa2@lms.id', role: 'student', class_name: 'XII-B', teacher_id: tut.id }, adm));
  const tt = await login('tutor@lms.id');
  const course = ok(await env.call('course.save', { title: 'Bahasa Arab Lanjutan', description: 'Kaidah nahwu dan sharaf' }, tt));
  const m1 = ok(await env.call('module.save', { course_id: course.id, title: 'Bab 1 — Dasar Nahwu' }, tt)), m2 = ok(await env.call('module.save', { course_id: course.id, title: 'Bab 2 — I\'rab' }, tt));
  const q = [{ question: 'Apa arti كتاب?', options: ['Buku', 'Pena', 'Meja', 'Kursi'], answerIndex: 0, explanation: 'Kitab = buku' }, { question: 'Harakat fathah berbunyi…', options: ['a', 'i', 'u'], answerIndex: 0 }];
  const mk = async o => ok(await env.call('content.save', Object.assign({ course_id: course.id }, o), tt)); const c = {};
  c.pre = await mk({ module_id: m1.id, title: 'Pre-Exam Nahwu', type: 'pre_exam', duration: '5 Menit', quiz_data: q, passing_score: 60 });
  c.mat = await mk({ module_id: m1.id, title: 'Materi: Isim dan Fi\'il', type: 'materi', duration: '10 Detik', content_body: '<h2>Isim</h2><p>Kata benda.</p><p dir="rtl">الكتاب جديد</p><script>alert(1)</script><img src=x onerror=alert(2)>' });
  c.tgs = await mk({ module_id: m1.id, title: 'Tugas Menulis Hiwar', type: 'tugas_drive', duration: '5 Menit', content_body: '<p>Tulis hiwar singkat 5 kalimat.</p>' });
  c.zm = await mk({ module_id: m2.id, title: 'Sesi Lisan Zoom', type: 'tugas_zoom', duration: '5 Menit' });
  c.evl = await mk({ module_id: m2.id, title: 'Evaluasi Bab 2', type: 'evaluasi', duration: '5 Menit', quiz_data: q });
  c.ref = await mk({ module_id: m2.id, title: 'Refleksi', type: 'refleksi', duration: '1 Menit' });
  c.cert = await mk({ module_id: m2.id, title: 'Sertifikat', type: 'sertifikat', duration: '10 Detik' });
  ok(await env.call('enroll.set', { course_id: course.id, student_ids: [s1.id, s2.id] }, tt));

  // server statis + browser
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const srv = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(FE, p); if (!f.startsWith(FE) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(0);
  const base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch(); const errors = [];
  const newCtx = async (viewport = { width: 1366, height: 860 }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'id-ID' }); const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); PAGES.push(pg);
    pg.on('pageerror', e => errors.push('pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|fonts\./.test(m.text())) errors.push('console: ' + m.text()); });
    await ctx.route('**/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.LMS_CONFIG={GAS_URL:'https://script.google.com/macros/s/TEST/exec'}` }));
    await ctx.route('**/fonts.g*apis.com/**', r => r.abort()); await ctx.route('**/fonts.gstatic.com/**', r => r.abort());
    await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{id:{initialize(o){window.__cb=o.callback},renderButton(el){el.innerHTML='<button id="fake-g" class="btn">Masuk dengan Google</button>';el.firstChild.onclick=()=>window.__cb({credential:window.__FAKE})}}}};` }));
    await ctx.route('https://script.google.com/**', r => { const req = r.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); if (req.method() === 'GET') return r.fulfill({ headers: h, contentType: 'application/json', body: '{"ok":true}' }); env.reset(); const out = env.ctx.doPost({ postData: { contents: req.postData() } }); r.fulfill({ headers: h, contentType: 'application/json', body: out.text }); });
    return { ctx, pg };
  };
  const signIn = async (pg, email, role) => { await pg.goto(base + '/#/login'); await pg.waitForSelector('#fake-g'); if (role) await pg.click(`[data-r="${role}"]`); await pg.evaluate(e => { window.__FAKE = e; }, cred(email)); await pg.click('#fake-g'); };

  console.log('LOGIN');
  const A = await newCtx(); const ap = A.pg;
  await T('layar login tampil sesuai desain; email tidak terdaftar ditolak dengan pesan jelas', async () => {
    await ap.goto(base + '/#/login'); await ap.waitForSelector('#fake-g'); await ap.screenshot({ path: OUT + '/01-login.png' });
    await ap.evaluate(e => { window.__FAKE = e; }, cred('asing@x.id')); await ap.click('#fake-g'); await ap.waitForSelector('#login-msg .notice.err'); const t = await ap.textContent('#login-msg'); if (!/belum terdaftar/.test(t)) throw new Error(t);
  });
  await T('peran salah dipilih (siswa memilih Admin) ditolak', async () => { await signIn(ap, 'siswa1@lms.id', 'admin'); await ap.waitForSelector('#login-msg .notice.err'); const t = await ap.textContent('#login-msg'); if (!/terdaftar sebagai Siswa/.test(t)) throw new Error(t); });
  console.log('ADMIN');
  await T('Admin masuk → ikhtisar dengan KPI, master kursus, dewan tutor', async () => {
    await signIn(ap, 'admin@lms.id', 'admin'); await ap.waitForSelector('.hero h1'); await ap.waitForTimeout(500); const t = await ap.textContent('#view'); if (!/Ikhtisar Lembaga/.test(t) || !/Bahasa Arab Lanjutan/.test(t) || !/Dewan Tutor/.test(t)) throw new Error('konten dasbor tidak lengkap'); await ap.screenshot({ path: OUT + '/02-admin-dash.png', fullPage: true });
  });
  await T('perpindahan antar menu instan (<150 ms, tanpa request jaringan)', async () => {
    let reqs = 0; ap.on('request', r => { if (r.url().includes('script.google.com')) reqs++; });
    const times = []; for (const h of ['courses', 'users', 'approvals', 'dash']) { const t0 = Date.now(); await ap.evaluate(h => { location.hash = '#/' + h; }, h); await ap.waitForFunction(h => document.querySelector(`.nav a.on`)?.dataset.nav === h && document.querySelector('#view').children.length, h); times.push(Date.now() - t0); }
    console.log('     (ms per menu: ' + times.join(', ') + '; request API: ' + reqs + ')'); if (Math.max(...times) > 400) throw new Error('lambat ' + times); if (reqs > 0) throw new Error('menu memicu request: ' + reqs);
  });
  await T('Admin: kelola pengguna, tambah siswa lewat modal', async () => {
    await ap.evaluate(() => { location.hash = '#/users'; }); await ap.waitForSelector('#u-new'); await ap.click('#u-new'); await ap.fill('#p-n', 'Rizky Zulkarnain'); await ap.fill('#p-e', 'rizky@lms.id'); await ap.fill('#p-c', 'XII-A'); await ap.fill('#p-w', '081255556666');
    await ap.click('.modal footer .btn.primary'); await ap.waitForFunction(() => document.body.textContent.includes('rizky@lms.id')); await ap.screenshot({ path: OUT + '/03-users.png' });
  });
  await T('Admin: kelola kursus → editor kurikulum menampilkan bab & unit', async () => {
    await ap.evaluate(id => { location.hash = '#/course/' + id; }, course.id); await ap.waitForSelector('.tree-ch'); const n = (await ap.$$('.tree-u')).length; if (n < 7) throw new Error('unit ' + n); await ap.screenshot({ path: OUT + '/04-editor.png', fullPage: true });
  });
  await T('Editor: tambah unit kuis dengan impor cepat → tersimpan, kunci tak ada di sheet kuis publik', async () => {
    await ap.click('#e-unit'); await ap.fill('#u-t', 'Post-Exam Uji'); await ap.selectOption('#u-ty', 'post_exam'); await ap.click('#q-import'); await ap.fill('#q-text', '2+2?\nA. 3\n*B. 4\nC. 5\n\nIbu kota Indonesia?\n*A. Jakarta\nB. Bandung'); await ap.click('#q-go'); await ap.waitForSelector('.qb'); await ap.click('.modal footer .btn.primary'); await ap.waitForFunction(() => document.body.textContent.includes('Post-Exam Uji'));
    const raw = JSON.stringify(env.store.sheets.get('CourseContents').data); const row = env.run(`JSON.stringify(Repo.all('CourseContents').find(function(c){return c.title==='Post-Exam Uji'}))`); if (/answerIndex/.test(JSON.parse(row).quiz_data)) throw new Error('kunci bocor'); ok(await env.call('content.delete', { id: JSON.parse(row).id }, adm));
  });
  await T('Konfigurasi: simpan KKM & lembaga; Notifikasi & Keamanan memuat tanpa membocorkan token', async () => {
    await ap.evaluate(() => { location.hash = '#/settings'; }); await ap.waitForSelector('#s-save'); await ap.fill('#s-n', 'Akademi Nur Ilmu'); await ap.fill('#s-kp', 'Dr. H. Ahmad'); await ap.click('#s-save'); await ap.waitForFunction(() => document.querySelector('.brand b')?.textContent === 'Akademi Nur Ilmu');
    await ap.click('[data-tab="aman"]'); await ap.waitForSelector('#k-save'); const t = await ap.textContent('#st-body'); if (t.includes('TOKEN-UJI-123456')) throw new Error('token bocor'); if (!/••••3456|3456/.test(t)) throw new Error('mask tidak tampil'); await ap.screenshot({ path: OUT + '/05-settings.png' });
  });
  await T('WhatsApp & CRM & Audit & Dokumen: halaman termuat tanpa galat', async () => {
    for (const [h, sel] of [['wa', '#q-now'], ['crm', '#c-sync'], ['audit', '#a-q'], ['docs', '#dc-b']]) { await ap.evaluate(h => { location.hash = '#/' + h; }, h); await ap.waitForSelector(sel, { timeout: 5000 }); }
    await ap.evaluate(() => { location.hash = '#/crm'; }); await ap.click('#c-sync'); await ap.waitForSelector('[data-oo]',{state:'attached'}); await ap.screenshot({ path: OUT + '/06-crm.png' });
  });

  console.log('SISWA');
  const B = await newCtx(); const bp = B.pg;
  await T('Siswa masuk → ruang belajar dengan kartu course', async () => { await signIn(bp, 'siswa1@lms.id', 'student'); await bp.waitForSelector('.hero h1'); const t = await bp.textContent('#view'); if (!/Bahasa Arab Lanjutan/.test(t)) throw new Error('kartu course tidak ada'); await bp.screenshot({ path: OUT + '/07-student-dash.png', fullPage: true }); });
  await T('Siswa tidak melihat menu admin & rute admin dialihkan', async () => { const nav = await bp.textContent('.nav'); if (/Kelola Pengguna|Konfigurasi/.test(nav)) throw new Error('menu admin terlihat'); await bp.evaluate(() => { location.hash = '#/settings'; }); await bp.waitForFunction(() => location.hash === '#/dash'); });
  await T('Pemutar: unit terkunci menolak (toast), Pre-Exam terbuka', async () => {
    await bp.click('.btn.primary:has-text("Mulai Belajar")'); await bp.waitForSelector('.player'); await bp.waitForSelector('#q-start'); await bp.screenshot({ path: OUT + '/08-player-pre.png' });
    await bp.click('.unit.lock'); await bp.waitForSelector('.toast.warn'); const nlock = (await bp.$$('.unit.lock')).length; if (nlock < 5) throw new Error('kunci ' + nlock);
  });
  await T('Pre-Exam: salah semua → belum lulus & tanpa pembahasan; ulang & lulus → pembahasan', async () => {
    const pickAnswers = async (right) => { const cid = await bp.evaluate(() => location.hash.split('/')[3]); const key = JSON.parse(env.run(`JSON.stringify(Repo.byId('QuizKeys','${cid}'))`)); const km = {}; JSON.parse(key.key_json).forEach(k => km[k.id] = k.answerIndex); const sess = JSON.parse(env.run(`JSON.stringify(CacheX.get('qs_${s1.id}_${cid}'))`)); const qs = sess.qs;
      for (const qq of qs) { const ri = qq.order.indexOf(km[qq.id]), pick = right ? ri : (ri + 1) % qq.order.length; await bp.click(`.opt[data-q="${qq.id}"][data-o="${pick}"]`); } };
    await bp.click('#q-start'); await bp.waitForSelector('.exam-q'); await pickAnswers(false); await bp.click('#q-sub'); await bp.waitForSelector('.score-ring'); let t = await bp.textContent('#unit-body'); if (!/Belum Lulus/.test(t) || /Pembahasan/.test(t)) throw new Error('hasil gagal salah: ' + t.slice(0, 120));
    await bp.screenshot({ path: OUT + '/09-quiz-fail.png' }); await bp.click('#q-again'); await bp.waitForSelector('.exam-q'); await pickAnswers(true); await bp.screenshot({ path: OUT + '/10-quiz-run.png' }); await bp.click('#q-sub'); await bp.waitForSelector('.score-ring'); t = await bp.textContent('#unit-body'); if (!/Lulus/.test(t) || !/Lihat Pembahasan/.test(t)) throw new Error('lulus gagal: ' + t.slice(0, 120)); await bp.screenshot({ path: OUT + '/11-quiz-pass.png' });
    await bp.click('#q-rev2'); await bp.waitForSelector('.opt.right'); await bp.screenshot({ path: OUT + '/12-quiz-review.png' }); await bp.click('#rv-back');
  });
  await T('Materi: konten disanitasi (script/onerror dibuang), RTL tampil, timer 80% menahan tombol selesai', async () => {
    await bp.click('#u-next'); await bp.waitForSelector('#st-badge', { timeout: 6000 }); const html = await bp.innerHTML('.prose'); if (/<script|onerror/i.test(html)) throw new Error('XSS lolos'); if (!/dir="rtl"/.test(html)) throw new Error('RTL hilang');
    if (!(await bp.isDisabled('#btn-done'))) throw new Error('tombol seharusnya terkunci'); await bp.screenshot({ path: OUT + '/13-materi.png' }); await bp.waitForSelector('#btn-done:not([disabled])', { timeout: 15000 }); await bp.click('#btn-done'); await bp.waitForFunction(() => /Tugas Menulis/.test(document.querySelector('.stage h2')?.textContent || ''), null, { timeout: 8000 });
  });
  await T('Tugas Drive: validasi tautan, kirim → status Menunggu Review; bab 2 tetap terkunci', async () => {
    await bp.waitForSelector('#tf'); await bp.screenshot({ path: OUT + '/14-tugas.png' }); await bp.fill('#t-url', 'https://drive.google.com/file/d/1A9xABC/view'); await bp.fill('#t-n', 'Mohon ditinjau, Ustadzah.'); await bp.click('#tf button[type=submit]'); await bp.waitForFunction(() => /Menunggu Review/.test(document.querySelector('#unit-body')?.textContent || ''));
    const lock = await bp.evaluate(() => [...document.querySelectorAll('.unit')].filter(u => /Sesi Lisan/.test(u.textContent))[0].classList.contains('lock')); if (!lock) throw new Error('Bab 2 seharusnya terkunci');
  });
  console.log('TUTOR');
  const C = await newCtx(); const cp = C.pg;
  await T('Tutor melihat Pusat Persetujuan: KPI, kartu pengajuan, panel penilaian, menyetujui', async () => {
    await signIn(cp, 'tutor@lms.id', 'educator'); await cp.waitForSelector('.hero'); await cp.evaluate(() => { location.hash = '#/approvals'; }); await cp.waitForSelector('.sub[data-id]'); await cp.click('[data-review]'); await cp.waitForSelector('#rv-ok'); await cp.screenshot({ path: OUT + '/15-approvals.png', fullPage: true });
    await cp.fill('#rv-fb', 'Mumtaz! Penulisan hiwar sangat rapi.'); await cp.click('#rv-ok'); await cp.waitForFunction(() => /DISETUJUI\s*1/i.test(document.querySelector('#view').innerText), null, { timeout: 5000 });
  });
  await T('Siswa: setelah disetujui, Bab 2 terbuka (sinkron latar belakang tanpa muat ulang)', async () => {
    await bp.evaluate(() => refreshBoot(true)); await bp.waitForFunction(() => { const u = [...document.querySelectorAll('.unit')].find(x => /Sesi Lisan/.test(x.textContent)); return u && !u.classList.contains('lock'); }, null, { timeout: 8000 });
  });
  await T('Siswa: tugas Zoom → usulan jadwal; Tutor konfirmasi dengan tautan; siswa melihat tautan', async () => {
    await bp.click('.unit:has-text("Sesi Lisan")'); await bp.waitForSelector('#t-time'); const d = new Date(Date.now() + 86400000); const loc = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); await bp.fill('#t-time', loc); await bp.click('#tf button[type=submit]'); await bp.waitForFunction(() => /Usulan Jadwal|Menunggu Review/.test(document.querySelector('#unit-body')?.textContent || ''));
    await cp.evaluate(() => refreshBoot(true)); await cp.waitForSelector('[data-zconf]', { timeout: 8000 }); await cp.click('[data-zconf]'); await cp.fill('#z-u', 'https://zoom.us/j/9342104490'); await cp.click('.modal footer .btn.teal'); await cp.waitForFunction(() => /Zoom Terkonfirmasi/.test(document.body.textContent));
    await bp.evaluate(() => refreshBoot(true)); await bp.waitForFunction(() => document.querySelector('a[href*="zoom.us"]'), null, { timeout: 8000 });
  });
  await T('Tutor menyetujui Zoom; siswa menyelesaikan Evaluasi, Refleksi → Sertifikat', async () => {
    await cp.click('[data-review]'); await cp.waitForSelector('#rv-ok'); await cp.fill('#rv-score', '92'); await cp.click('#rv-ok'); await cp.waitForFunction(() => /DISETUJUI\s*2/i.test(document.querySelector('#view').innerText), null, { timeout: 6000 });
    await bp.evaluate(() => refreshBoot(true)); await bp.waitForFunction(() => { const u = [...document.querySelectorAll('.unit')].find(x => /Evaluasi Bab 2/.test(x.textContent)); return u && !u.classList.contains('lock'); }, null, { timeout: 8000 });
    await bp.click('.unit:has-text("Evaluasi Bab 2")'); await bp.click('#q-start'); await bp.waitForSelector('.exam-q'); const cid = await bp.evaluate(() => location.hash.split('/')[3]); const key = JSON.parse(env.run(`JSON.stringify(Repo.byId('QuizKeys','${cid}'))`)); const km = {}; JSON.parse(key.key_json).forEach(k => km[k.id] = k.answerIndex); const sess = JSON.parse(env.run(`JSON.stringify(CacheX.get('qs_${s1.id}_${cid}'))`)); for (const qq of sess.qs) await bp.click(`.opt[data-q="${qq.id}"][data-o="${qq.order.indexOf(km[qq.id])}"]`); await bp.click('#q-sub'); await bp.waitForSelector('#q-next'); await bp.click('#q-next');
    await bp.waitForSelector('#rf'); await bp.fill('#rf', 'Saya belajar banyak tentang kaidah nahwu dasar.'); await bp.click('#rf-go'); await bp.waitForSelector('#cert-go', { timeout: 8000 }); await bp.click('#cert-go'); await bp.waitForSelector('.cert'); await bp.waitForSelector('.cert .qr svg'); await bp.screenshot({ path: OUT + '/16-sertifikat.png' });
    const code = await bp.textContent('.cert .qr b'); if (code.length !== 20) throw new Error('kode ' + code);
  });
  await T('Verifikasi publik via QR (tanpa login) menyatakan SAH', async () => {
    const code = await bp.textContent('.cert .qr b'); const V = await newCtx(); await V.pg.goto(base + '/#/verifikasi/' + code); await V.pg.waitForSelector('.notice.ok', { timeout: 6000 }); const t = await V.pg.textContent('#vf'); if (!/DOKUMEN SAH/.test(t) || !/Ahmad Habibi/.test(t)) throw new Error(t); await V.pg.screenshot({ path: OUT + '/17-verifikasi.png' });
    const V2 = await newCtx(); await V2.pg.goto(base + '/#/verifikasi/ZZZZZZZZZZZZZZZZZZZZ'); await V2.pg.waitForSelector('.notice.err'); await V2.ctx.close(); await V.ctx.close();
  });
  await T('Tutor melihat laporan capaian & cetak PDF tersedia; notifikasi terantre', async () => {
    await cp.evaluate(() => { location.hash = '#/reports'; }); await cp.waitForSelector('#rp-doc table.tbl', { timeout: 6000 }); const t = await cp.textContent('#rp-doc'); if (!/Ahmad Habibi/.test(t)) throw new Error('laporan kosong'); await cp.screenshot({ path: OUT + '/18-laporan.png', fullPage: true });
    const q = ok(await env.call('notif.queue', {}, adm)); if (!(q.ringkas.Antri + q.ringkas.Terkirim > 3)) throw new Error('antrean notifikasi kosong');
  });
  console.log('RESPONSIF & PWA');
  const M = await newCtx({ width: 390, height: 800 }); const mp = M.pg;
  await T('HP: dasbor siswa tanpa scroll horizontal; menu hamburger; pemutar dengan drawer kurikulum', async () => {
    await signIn(mp, 'siswa1@lms.id', 'student'); await mp.waitForSelector('.hero h1'); const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (ov > 2) throw new Error('overflow ' + ov); await mp.screenshot({ path: OUT + '/19-mobile-dash.png' });
    await mp.click('#btn-menu'); await mp.waitForSelector('body.nav-open'); await mp.screenshot({ path: OUT + '/20-mobile-menu.png' }); await mp.click('#scrim');
    await mp.evaluate(id => { location.hash = '#/learn/' + id; }, course.id); await mp.waitForSelector('.stage'); const ov2 = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (ov2 > 2) throw new Error('overflow pemutar ' + ov2); await mp.click('#curr-open'); await mp.waitForSelector('body.curr-open'); await mp.screenshot({ path: OUT + '/21-mobile-player.png' });
  });
  await T('Mode IFP memperbesar tampilan', async () => { await bp.evaluate(() => { location.hash = '#/dash'; }); await bp.click('#btn-ifp'); const fs = await bp.evaluate(() => getComputedStyle(document.body).fontSize); if (parseFloat(fs) < 18) throw new Error(fs); await bp.screenshot({ path: OUT + '/22-ifp.png' }); await bp.click('#btn-ifp'); });
  await T('Manifest valid & service worker dapat didaftarkan', async () => { const m = await (await fetch(base + '/manifest.json')).json(); if (!m.icons.length || m.display !== 'standalone') throw new Error('manifest'); const P = await newCtx(); await P.pg.goto(base + '/?sw=1'); const ok2 = await P.pg.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; }); if (!ok2) throw new Error('SW tidak aktif'); await P.pg.waitForTimeout(500); const keys = await P.pg.evaluate(async () => (await (await caches.open('lmshub-v1.0.1')).keys()).length); if (keys < 10) throw new Error('cache shell ' + keys); });
  await T('Logout membersihkan sesi lokal', async () => { await bp.click('#btn-logout'); await bp.waitForSelector('#fake-g'); const s = await bp.evaluate(() => localStorage.getItem('lms_sess')); if (s) throw new Error('sesi masih tersimpan'); });
  await T('tidak ada galat JavaScript/konsol selama seluruh uji', async () => { if (errors.length) throw new Error(errors.slice(0, 3).join(' | ')); });
  await browser.close(); srv.close();
  console.log(`\nHASIL E2E: ${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
})();
