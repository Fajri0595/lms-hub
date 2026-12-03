/* app.js — state, sesi Google, shell per peran, router hash, sinkron latar belakang */
const S = { user: null, boot: null, view: null, params: [], pollT: null, lastSync: 0 };
window.S = S;
const Views = {};
const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
function applyTheme(t) {
  const dark = t === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const b = $('#btn-theme'); if (b) { b.innerHTML = icon(dark ? 'sun' : 'moon'); b.title = dark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'; b.setAttribute('aria-label', b.title); }
}
applyTheme(LS.get('lms_theme') || 'light');

/* ---------- akses data (semua dari boot di memori → klik antar menu instan) ---------- */
const D = {
  cfg: () => (S.boot && S.boot.cfg) || {},
  courses: () => (S.boot && S.boot.courses) || [],
  course: id => D.courses().find(c => c.id === id),
  outline: id => ((S.boot && S.boot.outlines) || {})[id] || { modules: [], contents: [] },
  subs: () => (S.boot && S.boot.submissions) || [],
  progress: () => (S.boot && S.boot.progress) || [],
  profiles() { const b = S.boot || {}; return b.profiles || b.allStudents || []; },
  students() { const b = S.boot || {}; return (b.profiles ? b.profiles.filter(p => p.role === 'student') : b.allStudents || b.students || []); },
  tutors: () => ((S.boot && S.boot.profiles) || []).filter(p => p.role === 'educator'),
  user: id => D.profiles().find(p => p.id === id),
  enrollments: () => (S.boot && S.boot.enrollments) || [],
  pending() { return D.subs().filter(s => s.approval_status === 'pending').length; },
  unit(id) { for (const cid in (S.boot.outlines || {})) { const u = S.boot.outlines[cid].contents.find(c => c.id === id); if (u) return u; } return null; }
};
const isStaff = () => S.user && S.user.role !== 'student';

/* ---------- sesi ---------- */
function saveSession() { LS.set('lms_sess', { token: API.token, user: S.user, boot: S.boot, t: Date.now() }); }
function clearSession() { LS.del('lms_sess'); SWR.clear(); API.token = ''; S.user = null; S.boot = null; clearInterval(S.pollT); }
API.onAuthLost = msg => { logout(msg || 'Sesi berakhir. Silakan masuk kembali.', true); };
async function logout(msg, silent) {
  if (!silent && API.token) { try { await API.call('auth.logout', {}, { retry: 0, timeout: 4000 }); } catch (e) {} }
  clearSession(); showLogin(msg);
}
async function applyLogin(d) {
  API.token = d.token || API.token; S.user = d.user; S.boot = d.boot; if (d.user && d.user.role) { LOGIN_ROLE = d.user.role; LS.set('lms_role', LOGIN_ROLE); } saveSession(); startApp();
}

/* ---------- login Google ---------- */
let LOGIN_ROLE = LS.get('lms_role') || 'student', ROLE_PICKED = false;
function setLoginRole(r, picked) {
  LOGIN_ROLE = r; ROLE_PICKED = !!picked;
  $$('#roles button').forEach(x => x.classList.toggle('on', x.dataset.r === r));
}
function loadGIS() {
  return new Promise((res, rej) => {
    if (window.google && google.accounts) return res();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = () => rej(new Error('Tidak dapat memuat Google Sign-In. Periksa koneksi.')); document.head.appendChild(s);
  });
}
async function showLogin(msg) {
  document.body.classList.remove('nav-open', 'has-bnav'); const root = $('#app');
  if (!API.configured()) { root.innerHTML = `<div class="login-wrap"><div class="card" style="max-width:560px"><h2>Konfigurasi belum lengkap</h2><p class="muted">Buka <b>js/config.js</b> lalu isi <code>GAS_URL</code> dengan URL Web App Google Apps Script Anda (berakhiran <code>/exec</code>). Lihat panduan instalasi.</p></div></div>`; return; }
  const cfgc = LS.get('lms_pub') || {}, dark = document.documentElement.dataset.theme === 'dark';
  const appName = cfgc.app || 'LMS HUB', tagline = cfgc.tagline || 'Pusat pembelajaran terpadu';
  const pillars = [
    ['01', 'Kurikulum Berjenjang', 'Materi, video, teks Arab RTL, dan gerbang persetujuan Tutor dalam satu alur terarah.'],
    ['02', 'Evaluasi Tervalidasi Server', 'Kuis diacak dan dinilai di server sesuai KKM dengan kunci jawaban terlindungi.'],
    ['03', 'Siap Kelas IFP & Sertifikat QR', 'Tampilan layar besar untuk ruang kelas serta sertifikat resmi berverifikasi QR.']
  ];
  root.innerHTML = `<div class="login-shell view-enter">
    <section class="login-brand" aria-label="Informasi platform">
      <div class="lb-top">
        <img src="icons/icon.svg" width="44" height="44" alt="">
        <div>
          <strong id="lg-name" class="serif">${esc(appName)}</strong>
          <span id="lg-tag">${esc(tagline)}</span>
        </div>
      </div>
      <div class="lb-mid">
        <div class="lb-rule" aria-hidden="true"></div>
        <h2>Pembelajaran terstruktur, evaluasi terjaga, siap di setiap perangkat.</h2>
        <ol class="lb-list">${pillars.map(p => `<li><span class="mono lb-num">${p[0]}</span><div><b>${p[1]}</b><p>${p[2]}</p></div></li>`).join('')}</ol>
      </div>
      <div class="lb-foot">Terkoneksi Google Workspace · Versi ${esc(cfgc.v || '1.0.1')}</div>
    </section>
    <main class="login-pane">
      <div class="lp-bar">
        <div class="lg-mbrand"><img src="icons/icon.svg" width="34" height="34" alt=""><strong id="lg-mname" class="serif">${esc(appName)}</strong></div>
        <button class="iconbtn" id="lg-theme" type="button" title="${dark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}" aria-label="${dark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}">${icon(dark ? 'sun' : 'moon')}</button>
      </div>
      <div class="lp-box">
        <div class="lp-head">
          <h1>Selamat datang</h1>
          <p class="muted">Masuk menggunakan akun Google yang telah terdaftar untuk melanjutkan sesi Anda.</p>
        </div>
        <div class="lp-field">
          <div class="lp-lbl">Masuk sebagai</div>
          <div class="roles" id="roles" role="tablist" aria-label="Pilih peran akun">${[['student', 'Siswa', 'school'], ['educator', 'Tutor', 'book'], ['admin', 'Admin', 'shield']].map(r => `<button type="button" role="tab" aria-selected="${LOGIN_ROLE === r[0]}" data-r="${r[0]}" class="${LOGIN_ROLE === r[0] ? 'on' : ''}">${icon(r[2], 'sm')}<span>${r[1]}</span></button>`).join('')}</div>
        </div>
        <div id="login-msg">${msg ? `<div class="notice err mb" role="alert">${icon('warn', 'sm')}<span>${esc(msg)}</span></div>` : ''}</div>
        <div class="gbtn-stage" id="gbtn"><div class="skel" style="width:100%;max-width:320px;height:44px;border-radius:999px"></div></div>
        <div class="lp-note">${icon('shield', 'sm')}<span>Hanya email Google yang didaftarkan Administrator yang dapat mengakses aplikasi ini.</span></div>
        <div id="emerg"></div>
      </div>
      <div class="lp-foot xs muted">Akses terenkripsi · Sesi tervalidasi server</div>
    </main>
  </div>`;
  $('#lg-theme').onclick = () => { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; LS.set('lms_theme', next); applyTheme(next); const b = $('#lg-theme'); if (b) { b.innerHTML = icon(next === 'dark' ? 'sun' : 'moon'); b.title = next === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'; b.setAttribute('aria-label', b.title); } };
  $$('#roles button').forEach(b => b.onclick = () => { setLoginRole(b.dataset.r, true); $$('#roles button').forEach(x => x.setAttribute('aria-selected', x === b)); LS.set('lms_role', LOGIN_ROLE); });
  ROLE_PICKED = false;
  try {
    const pub = await API.call('auth.config', {}); LS.set('lms_pub', pub);
    if ($('#lg-name')) $('#lg-name').textContent = pub.app;
    if ($('#lg-mname')) $('#lg-mname').textContent = pub.app;
    if ($('#lg-tag') && pub.tagline) $('#lg-tag').textContent = pub.tagline;
    if (pub.hasAdmin === false && !ROLE_PICKED) { setLoginRole('admin', false); $$('#roles button').forEach(x => x.setAttribute('aria-selected', x.dataset.r === 'admin')); }
    await loadGIS(); if (!pub.clientId) throw new Error('Google Client ID belum diisi di Script Properties (lihat panduan).');
    google.accounts.id.initialize({ client_id: pub.clientId, callback: onCredential, auto_select: false, ux_mode: 'popup' });
    $('#gbtn').innerHTML = ''; google.accounts.id.renderButton($('#gbtn'), { theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', width: 320, text: 'signin_with', shape: 'pill', logo_alignment: 'left', locale: 'id' });
    if (pub.emergency) { $('#emerg').innerHTML = `<p class="small muted ta-r mt"><a href="#" id="em-link">Akses darurat Admin</a></p>`; $('#em-link').onclick = e => { e.preventDefault(); emergencyModal(); }; }
  } catch (e) { $('#gbtn').innerHTML = `<div class="notice err w100">${icon('warn', 'sm')}<span>${esc(e.message)} <a href="#" id="retry">Coba lagi</a></span></div>`; const r = $('#retry'); if (r) r.onclick = ev => { ev.preventDefault(); showLogin(); }; }
}
async function onCredential(resp) {
  $('#login-msg').innerHTML = `<div class="notice mb">${icon('clock', 'sm')}<span>Memverifikasi akun Anda…</span></div>`;
  try { const d = await API.call('auth.login', { credential: resp.credential, role: ROLE_PICKED ? LOGIN_ROLE : '', ua: navigator.userAgent.slice(0, 100) }, { retry: 0 }); await applyLogin(d); }
  catch (e) {
    const m = /terdaftar sebagai (Admin|Tutor|Siswa)/i.exec(e.message || '');
    if (m) { const map = { admin: 'admin', tutor: 'educator', siswa: 'student' }; const r = map[m[1].toLowerCase()]; if (r) { setLoginRole(r, false); LS.set('lms_role', r); } }
    $('#login-msg').innerHTML = `<div class="notice err mb" role="alert">${icon('warn', 'sm')}<span>${esc(e.message)}</span></div>`;
  }
}
function emergencyModal() {
  modal({ title: 'Akses darurat Admin', body: `<label class="f">Email Admin<input type="email" id="em-e"></label><label class="f">Kode darurat<input type="password" id="em-p" autocomplete="off"></label><p class="small muted">Hanya untuk saat Google Sign-In bermasalah. Percobaan salah dibatasi.</p>`, actions: [{ label: 'Batal', close: 1 }, { label: 'Masuk', cls: 'primary', run: async m => { const d = await API.call('auth.emergency', { email: m.$('#em-e').value, pass: m.$('#em-p').value }, { retry: 0 }); await applyLogin(d); } }] });
}

/* ---------- shell ---------- */
const NAV = {
  admin: [['Utama', [['dash', 'Ikhtisar', 'grid'], ['courses', 'Kelola Course', 'book'], ['users', 'Kelola Pengguna', 'users'], ['approvals', 'Pusat Persetujuan', 'checksq'], ['reports', 'Laporan Capaian', 'chart']]], ['Komunikasi & Dokumen', [['wa', 'WhatsApp & Notifikasi', 'chat'], ['crm', 'CRM Kontak', 'phone'], ['docs', 'Dokumen & Sertifikat', 'award']]], ['Sistem', [['audit', 'Audit & Keamanan', 'shield'], ['settings', 'Konfigurasi Sistem', 'settings']]]],
  educator: [['Tutor', [['dash', 'Ikhtisar', 'grid'], ['courses', 'Katalog Course Saya', 'book'], ['users', 'Siswa Saya', 'users'], ['approvals', 'Pusat Persetujuan', 'checksq'], ['reports', 'Laporan Capaian', 'chart'], ['docs', 'Sertifikat Terbit', 'award']]]],
  student: [['Peserta Didik', [['dash', 'Ruang Belajar', 'school'], ['tasks', 'Tugas & Jadwal Zoom', 'cal'], ['progress', 'Capaian Belajar', 'award']]]]
};
function renderShell() {
  const u = S.user, cfg = D.cfg(), nav = NAV[u.role], dark = document.documentElement.dataset.theme === 'dark';
  const studentNav = u.role === 'student' ? `<nav class="bnav" aria-label="Navigasi bawah">${nav[0][1].map(i => `<a href="#/${i[0]}" data-bnav="${i[0]}">${icon(i[2])}<span>${i[1]}</span></a>`).join('')}</nav>` : '';
  document.body.classList.toggle('has-bnav', u.role === 'student');
  $('#app').innerHTML = `<div class="shell"><aside class="sidebar" id="sidebar"><div class="brand"><img src="icons/icon.svg" width="40" height="40" alt=""><div><b>${esc(cfg.nama_lembaga || 'LMS HUB')}</b><small>LMS Interaktif</small></div></div>
  <nav class="nav" aria-label="Menu utama">${nav.map(g => `<h6>${g[0]}</h6>${g[1].map(i => `<a href="#/${i[0]}" data-nav="${i[0]}">${icon(i[2])}<span>${i[1]}</span>${i[0] === 'approvals' ? '<span class="cnt hide" id="cnt-appr"></span>' : ''}</a>`).join('')}`).join('')}</nav>
  <div class="me">${avatar(u.name)}<div class="grow"><b class="small trunc" style="display:block">${esc(u.name)}</b><span class="xs muted">${roleLabel(u.role)}${u.subject && u.role === 'educator' ? ' · ' + esc(u.subject) : ''}</span></div><button class="iconbtn" id="btn-logout" title="Keluar" aria-label="Keluar">${icon('out')}</button></div></aside><div class="scrim" id="scrim"></div>
  <div class="main"><div id="offline" class="offline-bar hide">Anda sedang offline, menampilkan data tersimpan.</div><header class="topbar"><button class="iconbtn menu-btn" id="btn-menu" aria-label="Menu">${icon('menu')}</button><div class="crumb"><span class="muted">${esc(cfg.nama_lembaga || 'LMS HUB')} /</span> <b id="crumb">Ikhtisar</b></div><div class="grow"></div>
  <div class="search"><span>${icon('search', 'sm')}</span><input type="search" id="gsearch" placeholder="Cari course, siswa…  (Ctrl K)" aria-label="Pencarian cepat"></div>
  <button class="iconbtn msearch-btn" id="btn-msearch" title="Cari cepat" aria-label="Cari cepat">${icon('search')}</button>
  <button class="sync" id="sync" type="button" title="Klik untuk menyegarkan data"><i></i><span>Tersinkron</span></button>
  <span class="badge ${u.role === 'admin' ? 'navy' : u.role === 'educator' ? 'teal' : 'info'} nowrap">${roleLabel(u.role)}</span>
  <button class="iconbtn" id="btn-theme" title="${dark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}" aria-label="${dark ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}">${icon(dark ? 'sun' : 'moon')}</button>
  <button class="iconbtn" id="btn-ifp" title="Mode layar interaktif (IFP)" aria-label="Mode IFP">${icon('tv')}</button></header>
  <main class="page" id="view" tabindex="-1"></main>${studentNav}</div></div>`;
  $('#btn-logout').onclick = () => logout();
  $('#btn-menu').onclick = () => document.body.classList.toggle('nav-open'); $('#scrim').onclick = () => document.body.classList.remove('nav-open');
  $('#btn-ifp').onclick = () => { const on = document.body.classList.toggle('ifp-mode'); LS.set('lms_ifp', on); };
  $('#btn-theme').onclick = () => { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; LS.set('lms_theme', next); applyTheme(next); };
  $('#btn-msearch').onclick = () => { const m = modal({ title: 'Pencarian cepat', body: `<div class="search"><span>${icon('search', 'sm')}</span><input type="search" id="ms-q" placeholder="Ketik nama course atau siswa…"></div><div id="ms-r" class="mt"></div>`, actions: [{ label: 'Tutup', close: 1 }] }); const draw = () => { const q = m.$('#ms-q').value.trim().toLowerCase(); const hits = q ? collectSearchHits(q) : []; m.$('#ms-r').innerHTML = !q ? '<p class="small muted">Ketik kata kunci untuk mencari.</p>' : hits.length ? hits.slice(0, 12).map(h => `<a class="row" style="padding:.6rem;border-radius:8px;text-decoration:none;color:inherit" href="${h[2]}" data-close>${icon(h[0])}<div class="grow"><b>${esc(h[1])}</b><div class="xs muted">${esc(h[3])}</div></div>${icon('chevr', 'sm')}</a>`).join('') : '<div class="empty">Tidak ada hasil.</div>'; $$('[data-close]', m.el).forEach(a => a.addEventListener('click', () => m.close())); }; draw(); m.$('#ms-q').addEventListener('input', debounce(draw, 150)); };
  $('#sync').onclick = () => refreshBoot(true);
  document.body.classList.toggle('ifp-mode', !!LS.get('lms_ifp'));
  $('#gsearch').addEventListener('input', debounce(e => globalSearch(e.target.value), 150)); $('#gsearch').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; globalSearch(''); } });
  updateBadges();
}
function collectSearchHits(q) {
  const hits = [];
  D.courses().forEach(c => { if ((c.title + c.author_name).toLowerCase().includes(q)) hits.push(['book', c.title, isStaff() ? '#/course/' + c.id : '#/learn/' + c.id, 'Course']); });
  if (isStaff()) D.students().forEach(s => { if ((s.name + s.email + (s.class_name || '')).toLowerCase().includes(q)) hits.push(['user', s.name, '#/users', 'Siswa · ' + (s.class_name || '')]); });
  return hits;
}
function updateBadges() {
  const el = $('#cnt-appr'); if (!el) return; const n = isStaff() ? D.pending() : 0; el.textContent = n; el.classList.toggle('hide', !n);
}
function globalSearch(q) {
  q = q.trim().toLowerCase(); if (!q) return;
  const hits = collectSearchHits(q);
  const m = modal({ title: 'Hasil pencarian “' + q + '”', body: hits.length ? hits.slice(0, 12).map(h => `<a class="row" style="padding:.6rem;border-radius:8px;text-decoration:none;color:inherit" href="${h[2]}" data-close>${icon(h[0])}<div class="grow"><b>${esc(h[1])}</b><div class="xs muted">${esc(h[3])}</div></div>${icon('chevr', 'sm')}</a>`).join('') : '<div class="empty">Tidak ada hasil.</div>', actions: [{ label: 'Tutup', close: 1 }] });
  $$('[data-close]', m.el).forEach(a => a.addEventListener('click', () => m.close()));
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { const g = $('#gsearch'); if (g) { e.preventDefault(); g.focus(); } } });

/* ---------- router ---------- */
const ALLOW = { admin: ['dash', 'courses', 'course', 'users', 'approvals', 'reports', 'wa', 'crm', 'docs', 'audit', 'settings'], educator: ['dash', 'courses', 'course', 'users', 'approvals', 'reports', 'docs'], student: ['dash', 'learn', 'tasks', 'progress', 'cert'] };
function allowed(name) { return (ALLOW[S.user.role] || []).includes(name); }
let ROUTE_TOK = 0;
function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'dash', parts = h.split('/').map(decodeURIComponent), name = parts[0];
  if (name === 'verifikasi') return Views.verifikasi.render($('#app'), parts.slice(1), true);
  if (!S.user) return;
  if (!$('#view')) renderShell();
  if (!Views[name] || !allowed(name)) { location.replace('#/dash'); return; }
  document.body.classList.remove('nav-open', 'curr-open', 'print-cert');
  S.view = name; S.params = parts.slice(1); const tok = ++ROUTE_TOK;
  $$('.nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === name || (name === 'course' && a.dataset.nav === 'courses') || (name === 'learn' && a.dataset.nav === 'dash')));
  $$('.bnav a').forEach(a => a.classList.toggle('on', a.dataset.bnav === name || (name === 'learn' && a.dataset.bnav === 'dash') || (name === 'cert' && a.dataset.bnav === 'progress')));
  const v = $('#view'); v.innerHTML = ''; v.className = 'page view-enter'; $('#crumb').textContent = Views[name].title || '';
  const out = Views[name].render(v, S.params); if (out && out.then) out.catch(e => { if (tok === ROUTE_TOK) v.innerHTML = `<div class="card empty">${icon('warn')}<p>${esc(e.message)}</p><button class="btn" onclick="route()">Muat ulang</button></div>`; });
  window.scrollTo(0, 0); const ti = Views[name].title; document.title = (ti ? ti + ' · ' : '') + (D.cfg().nama_lembaga || 'LMS HUB');
}
window.addEventListener('hashchange', route);
function rerender() { if (S.user && Views[S.view] && $('#view')) { const v = $('#view'); const sc = window.scrollY; const out = Views[S.view].render(v, S.params); if (out && out.catch) out.catch(() => {}); window.scrollTo(0, sc); } }

/* ---------- sinkron latar belakang (boot) ---------- */
function setSync(st) { const s = $('#sync'); if (!s) return; s.className = 'sync ' + (st === 'busy' ? 'busy' : st === 'off' ? 'off' : ''); s.lastChild.textContent = st === 'busy' ? 'Menyinkronkan…' : st === 'off' ? 'Offline' : 'Tersinkron'; }
async function refreshBoot(force) {
  if (!S.user || (document.hidden && !force)) return;
  const ep = API.epoch; setSync('busy');
  try {
    const d = await API.call('auth.me', {}, { retry: 0, timeout: 20000 });
    S.lastSync = Date.now();
    if (ep !== API.epoch) { setSync(); return; }                       // ada aksi tulis berjalan: lewati agar tidak menimpa
    S.user = d.user; const changed = JSON.stringify(d.boot.progress) + JSON.stringify(d.boot.submissions) + JSON.stringify(d.boot.courses) + JSON.stringify(d.boot.outlines) + JSON.stringify(d.boot.profiles || d.boot.students) !== JSON.stringify((S.boot.progress)) + JSON.stringify(S.boot.submissions) + JSON.stringify(S.boot.courses) + JSON.stringify(S.boot.outlines) + JSON.stringify(S.boot.profiles || S.boot.students);
    S.boot = d.boot; saveSession(); updateBadges(); setSync();
    if (changed && Views[S.view] && Views[S.view].noRefresh && Views[S.view].sync) Views[S.view].sync();
    if (changed && !document.querySelector('.modal-bg') && !(Views[S.view] && Views[S.view].noRefresh) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) rerender();
  } catch (e) { setSync(e.code === 'NETWORK' ? 'off' : ''); }
}
document.addEventListener('lms:online', e => { const o = $('#offline'); if (o) o.classList.toggle('hide', e.detail); setSync(e.detail ? '' : 'off'); if (e.detail) refreshBoot(true); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.user) {
    const minGap = S.user.role === 'student' ? 120000 : 30000;
    if (Date.now() - S.lastSync >= minGap) refreshBoot(true);
  }
});
function startApp() {
  renderShell(); if (!location.hash || location.hash === '#/login') location.replace('#/dash'); route();
  clearInterval(S.pollT);
  // Hemat kuota konkurensi GAS: polling berkala hanya untuk staf di layar pantau, siswa cukup sinkron saat tab aktif / klik indikator
  if (isStaff()) S.pollT = setInterval(() => { if (!document.hidden && ['dash', 'approvals'].includes(S.view)) refreshBoot(); }, 45000);
}

/* ---------- boot aplikasi ---------- */
async function main() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/localhost|127\.0\.0\.1/.test(location.hostname) || (location.search.includes('sw=1') && 'serviceWorker' in navigator)) navigator.serviceWorker.register('sw.js').catch(() => {});
  if ((location.hash || '').startsWith('#/verifikasi/')) { route(); return; }
  const ss = LS.get('lms_sess');
  if (ss && ss.token && ss.user && ss.boot) {                                    // tampil seketika dari cache lokal
    API.token = ss.token; S.user = ss.user; S.boot = ss.boot; startApp(); refreshBoot(true);
  } else showLogin();
  // pemanasan server (cold start) tanpa menunggu
  try { if (API.configured()) fetch(API.url() + '?w=1', { mode: 'no-cors', keepalive: true }).catch(() => {}); } catch (e) {}
}
window.addEventListener('DOMContentLoaded', main);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__pwa = e; document.dispatchEvent(new Event('lms:installable')); });
