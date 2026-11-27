/**
 * LMS HUB — Notifikasi.gs
 * WhatsApp (Fonnte) + Email lewat ANTREAN (AntrianNotif). Aksi pengguna hanya menulis baris;
 * trigger 1 menit (prosesAntrianNotif) yang mengirim. Dua lapis saklar: kanal + matriks per event.
 * Token Fonnte hanya di Script Properties.
 */
var FONNTE_API = 'https://api.fonnte.com';
var NOTIF_EVENTS = {
  account_added:          { label: 'Akun baru dibuat',            to: 'penerima', wa: true,  email: true,  subject: 'Akun {lembaga} Anda sudah aktif', msg: 'Halo *{nama}* 👋\n\nAkun {lembaga} Anda sudah aktif sebagai *{peran}*. Masuk memakai akun Google dengan email ini.\n{url}' },
  course_enrolled:        { label: 'Siswa didaftarkan ke kursus', to: 'siswa',    wa: true,  email: false, subject: 'Anda terdaftar di kursus {kursus}', msg: 'Halo *{nama}*,\n\nAnda terdaftar di kursus *{kursus}* (Tutor: {tutor}). Selamat belajar! 📚' },
  task_submitted:         { label: 'Tugas Drive dikumpulkan',     to: 'tutor',    wa: true,  email: false, subject: 'Tugas baru dari {siswa}', msg: 'Halo *{nama}*,\n\n*{siswa}* mengumpulkan tugas _{unit}_ pada kursus *{kursus}*. Mohon ditinjau di Pusat Persetujuan.' },
  zoom_proposed:          { label: 'Siswa mengusulkan jadwal Zoom', to: 'tutor',  wa: true,  email: false, subject: 'Usulan jadwal Zoom dari {siswa}', msg: 'Halo *{nama}*,\n\n*{siswa}* mengusulkan sesi Zoom untuk _{unit}_ ({kursus}) pada *{waktu}*. Mohon dikonfirmasi.' },
  zoom_confirmed:         { label: 'Jadwal Zoom dikonfirmasi',    to: 'siswa',    wa: true,  email: true,  subject: 'Jadwal Zoom dikonfirmasi', msg: 'Halo *{nama}*,\n\nSesi Zoom _{unit}_ ({kursus}) bersama {tutor}: *{waktu}*\nTautan: {link}' },
  task_approved:          { label: 'Tugas disetujui',             to: 'siswa',    wa: true,  email: true,  subject: 'Tugas Anda disetujui', msg: 'Selamat *{nama}* 🎉\n\nTugas _{unit}_ ({kursus}) disetujui {tutor}. Nilai: *{nilai}*.\n{catatan}' },
  task_rejected:          { label: 'Tugas perlu revisi',          to: 'siswa',    wa: true,  email: true,  subject: 'Tugas Anda perlu revisi', msg: 'Halo *{nama}*,\n\nTugas _{unit}_ ({kursus}) perlu revisi.\nCatatan {tutor}: {catatan}' },
  course_completed:       { label: 'Kursus tuntas (siswa)',       to: 'siswa',    wa: true,  email: true,  subject: 'Selamat! Kursus {kursus} tuntas', msg: 'Selamat *{nama}* 🎓\n\nAnda menuntaskan kursus *{kursus}*. Sertifikat dapat diambil di aplikasi.' },
  course_completed_tutor: { label: 'Kursus tuntas (tutor)',       to: 'tutor',    wa: false, email: false, subject: '{siswa} menuntaskan {kursus}', msg: 'Halo *{nama}*, *{siswa}* telah menuntaskan kursus *{kursus}*.' }
};

function tpl_(s, vars) { return String(s || '').replace(/\{(\w+)\}/g, function (_, k) { return vars[k] === undefined || vars[k] === null ? '' : String(vars[k]); }); }

var Notif = {
  matrix: function () { try { return JSON.parse(Conf.get('notif_matrix', '{}')) || {}; } catch (e) { return {}; } },
  on: function (key, def) { var v = Conf.get(key, def); return !(v === '0' || v === 'false' || v === false); },
  /** Bangun item notifikasi (belum menulis apa pun) */
  make: function (event, profile, vars) {
    var ev = NOTIF_EVENTS[event]; if (!ev || !profile) return null;
    var m = (this.matrix()[event]) || {}, v = Object.assign({ nama: profile.name }, vars, { lembaga: Conf.get('nama_lembaga', 'LMS HUB') });
    return {
      event: event, name: profile.name, wa: normPhone_(profile.whatsapp || profile.phone), email: lc_(profile.email),
      wa_on: m.wa !== undefined ? !!m.wa : ev.wa, email_on: m.email !== undefined ? !!m.email : ev.email,
      subject: tpl_(m.subjek || ev.subject, v), message: tpl_(m.pesan || ev.msg, v), ref: ''
    };
  },
  enqueueMany: function (items) {
    var rows = [], waOK = this.on('wa_aktif', '1') && !!prop_('FONNTE_TOKEN'), emOK = this.on('email_aktif', '1');
    items.forEach(function (it) {
      if (!it) return;
      if (it.wa_on && waOK && it.wa) rows.push({ id: uid_(), ts: now_(), event: it.event, to_wa: it.wa, to_email: '', subject: '', message: it.message, status: 'Antri', attempts: 0, error: '', ref: it.ref });
      if (it.email_on && emOK && it.email) rows.push({ id: uid_(), ts: now_(), event: it.event, to_wa: '', to_email: it.email, subject: it.subject, message: it.message, status: 'Antri', attempts: 0, error: '', ref: it.ref });
    });
    if (!rows.length) return 0;
    Repo.insertMany('AntrianNotif', rows);
    if (prop_('ANTRIAN_ADA') !== '1') setProp_('ANTRIAN_ADA', '1');
    return rows.length;
  }
};

function fonnte_(path, payload) {
  var token = prop_('FONNTE_TOKEN');
  if (!token) return { status: false, reason: 'Token Fonnte belum diisi (Script Properties / menu Konfigurasi).' };
  try {
    var r = UrlFetchApp.fetch(FONNTE_API + path, { method: 'post', headers: { Authorization: token }, payload: payload || {}, muteHttpExceptions: true });
    try { return JSON.parse(r.getContentText()); } catch (e) { return { status: false, reason: redact_(r.getContentText()).slice(0, 120) }; }
  } catch (e) { return { status: false, reason: 'Koneksi Fonnte gagal: ' + redact_(e.message) }; }
}

/** 1 request per batch (param `data`); fallback 1 request/pesan paralel */
function fonnteKirimBanyak_(pesan, jeda) {
  if (!pesan.length) return [];
  var data = pesan.map(function (m) { return { target: m.target, message: m.message, delay: String(jeda || '2'), countryCode: '62' }; });
  var res = fonnte_('/send', { data: JSON.stringify(data) });
  if (res && res.status) return pesan.map(function (m, i) { return { ok: true, respon: 'OK ' + ([].concat(res.id || [])[i] || '') }; });
  if (res && /token|belum diisi/i.test(String(res.reason))) return pesan.map(function () { return { ok: false, respon: res.reason }; });
  var token = prop_('FONNTE_TOKEN');
  var resps = UrlFetchApp.fetchAll(pesan.map(function (m) {
    return { url: FONNTE_API + '/send', method: 'post', headers: { Authorization: token }, payload: { target: m.target, message: m.message, countryCode: '62' }, muteHttpExceptions: true };
  }));
  return resps.map(function (r) {
    try { var j = JSON.parse(r.getContentText()); return { ok: !!j.status, respon: j.status ? 'OK' : (j.reason || 'Ditolak') }; }
    catch (e) { return { ok: false, respon: 'HTTP ' + r.getResponseCode() }; }
  });
}

function emailHtml_(subject, text) {
  var body = esc_(text).replace(/\*(.+?)\*/g, '<b>$1</b>').replace(/_(.+?)_/g, '<i>$1</i>').replace(/\n/g, '<br>');
  return '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e1e3e4;border-radius:12px;overflow:hidden"><div style="background:#022448;color:#fff;padding:16px 20px;font-weight:700">' + esc_(Conf.get('nama_lembaga', 'LMS HUB')) + '</div><div style="padding:20px;color:#191c1d;line-height:1.6">' + body + '</div></div>';
}

/** Target trigger (tanpa garis bawah). opsi: {paksa, blastId, hanyaBlast} */
function prosesAntrianNotif(opsi) {
  opsi = opsi || {};
  if (!opsi.paksa && prop_('ANTRIAN_ADA') !== '1') { try { CRM.autoDetect(); } catch (e) {} return { info: 'antrean kosong' }; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { info: 'prosesor sedang berjalan' };
  _LOCKED = 1;
  try {
    var sh = Repo.sheet('AntrianNotif'), last = sh.getLastRow(), start = Math.max(2, Number(prop_('ANTRIAN_MULAI', 2)));
    if (last < start) { setProp_('ANTRIAN_ADA', '0'); return { info: 'kosong' }; }
    var hdr = SCHEMA.AntrianNotif, vals = sh.getRange(start, 1, last - start + 1, hdr.length).getValues();
    var rows = vals.map(function (v, i) { return Repo._coerce('AntrianNotif', hdr, v, start + i); }).filter(function (r) { return r.status === 'Antri'; });
    var blasts = Repo.all('BlastWA'), bIdx = {}; blasts.forEach(function (b) { bIdx[b.id] = b; });
    var wa = [], em = [], perBlast = {};
    var mailLeft = Math.min(40, MailApp.getRemainingDailyQuota());
    rows.forEach(function (r) {
      if (r.event === 'blast') {
        var b = bIdx[r.ref]; if (!b || b.status !== 'Berjalan' || (opsi.blastId && opsi.blastId !== r.ref)) return;
        var lim = Number((b.audience.match(/batch=(\d+)/) || [0, 10])[1]); perBlast[r.ref] = perBlast[r.ref] || [];
        if (perBlast[r.ref].length < lim) perBlast[r.ref].push(r);
      } else if (!opsi.hanyaBlast) {
        if (r.to_wa && wa.length < 30) wa.push(r); else if (r.to_email && em.length < mailLeft) em.push(r);
      }
    });
    var touched = [];
    var mark = function (r, res) {
      r.attempts = Number(r.attempts || 0) + 1;
      if (res.ok) { r.status = 'Terkirim'; r.error = ''; } else { r.error = redact_(res.respon).slice(0, 150); r.status = r.attempts >= 3 ? 'Gagal' : 'Antri'; }
      touched.push(r);
    };
    var blastItems = []; Object.keys(perBlast).forEach(function (k) { blastItems = blastItems.concat(perBlast[k]); });
    var waAll = wa.concat(blastItems);
    if (waAll.length) {
      var res = fonnteKirimBanyak_(waAll.map(function (r) { return { target: r.to_wa, message: r.message }; }), '2');
      waAll.forEach(function (r, i) { mark(r, res[i] || { ok: false, respon: 'tanpa respon' }); });
    }
    em.forEach(function (r) {
      try { MailApp.sendEmail({ to: r.to_email, subject: r.subject, body: r.message, htmlBody: emailHtml_(r.subject, r.message), name: Conf.get('nama_lembaga', 'LMS HUB') }); mark(r, { ok: true }); }
      catch (e) { mark(r, { ok: false, respon: e.message }); }
    });
    // tulis balik
    touched.forEach(function (r) { sh.getRange(r._r, 1, 1, hdr.length).setValues([Repo._toRow('AntrianNotif', r)]); });
    // statistik blast
    Object.keys(perBlast).forEach(function (id) {
      var all = Repo.sheet('AntrianNotif').getRange(2, 1, Math.max(1, sh.getLastRow() - 1), hdr.length).getValues().map(function (v, i) { return Repo._coerce('AntrianNotif', hdr, v, i + 2); }).filter(function (x) { return x.ref === id; });
      var sent = all.filter(function (x) { return x.status === 'Terkirim'; }).length, bad = all.filter(function (x) { return x.status === 'Gagal'; }).length, left = all.filter(function (x) { return x.status === 'Antri'; }).length;
      Repo.update('BlastWA', id, { sent: sent, failed: bad, status: left ? 'Berjalan' : 'Selesai' });
    });
    if (touched.length) { CRM.noteSent(touched.filter(function (r) { return r.status === 'Terkirim' && r.to_wa; }).map(function (r) { return r.to_wa; })); }
    // majukan penunjuk
    var firstQ = 0; for (var i = 0; i < rows.length; i++) if (rows[i].status === 'Antri') { firstQ = rows[i]._r; break; }
    var stillQ = rows.some(function (r) { return r.status === 'Antri'; });
    if (!stillQ) { setProp_('ANTRIAN_MULAI', last + 1); setProp_('ANTRIAN_ADA', '0'); }
    else setProp_('ANTRIAN_MULAI', firstQ || start);
    Repo._touch('AntrianNotif');
    return { terkirim: touched.filter(function (r) { return r.status === 'Terkirim'; }).length, gagal: touched.filter(function (r) { return r.status !== 'Terkirim'; }).length };
  } finally { _LOCKED = 0; try { lock.releaseLock(); } catch (e) {} }
}

/* ---------- Route (Admin) ---------- */
route_('notif.queue', { roles: ADM }, function (ctx, p) {
  var rows = Repo.all('AntrianNotif').slice(-300).reverse();
  if (p.status) rows = rows.filter(function (r) { return r.status === p.status; });
  var all = Repo.all('AntrianNotif'), ring = { Antri: 0, Terkirim: 0, Gagal: 0, Batal: 0 };
  all.forEach(function (r) { if (ring[r.status] !== undefined) ring[r.status]++; });
  return { rows: rows.map(function (r) { return pick_(r, ['id', 'ts', 'event', 'to_wa', 'to_email', 'status', 'attempts', 'error', 'ref']); }), ringkas: ring, mailQuota: MailApp.getRemainingDailyQuota(), events: Object.keys(NOTIF_EVENTS).map(function (k) { return { key: k, label: NOTIF_EVENTS[k].label, wa: NOTIF_EVENTS[k].wa, email: NOTIF_EVENTS[k].email, to: NOTIF_EVENTS[k].to, msg: NOTIF_EVENTS[k].msg, subject: NOTIF_EVENTS[k].subject }; }) };
});
route_('notif.retry', { roles: ADM }, function (ctx) {
  var n = 0; Repo.where('AntrianNotif', function (r) { return r.status === 'Gagal'; }).forEach(function (r) { Repo.update('AntrianNotif', r.id, { status: 'Antri', attempts: 0 }); n++; });
  if (n) { setProp_('ANTRIAN_MULAI', 2); setProp_('ANTRIAN_ADA', '1'); }
  audit_(ctx, 'notif.retry', '-', n + ' pesan'); return { retried: n };
});
route_('notif.processNow', { roles: ADM }, function () { return prosesAntrianNotif({ paksa: true }); });
route_('wa.device', { roles: ADM }, function () { var r = fonnte_('/device', {}); return { ok: !!r.status || !!r.device, info: r.device ? { device: r.device, status: r.device_status, paket: r.package, kuota: r.quota, kedaluwarsa: r.expired } : null, reason: r.reason || '' }; });
route_('wa.test', { roles: ADM }, function (ctx, p) {
  var n = normPhone_(p.nomor); must_(n, 'Nomor WhatsApp tidak valid.');
  var r = fonnteKirimBanyak_([{ target: n, message: '✅ Tes notifikasi ' + Conf.get('nama_lembaga', 'LMS HUB') + '. Pengaturan WhatsApp berfungsi.' }], '1')[0];
  return { ok: r.ok, respon: redact_(r.respon) };
});
route_('email.test', { roles: ADM }, function (ctx, p) {
  var e = lc_(p.email); must_(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), 'Email tidak valid.');
  MailApp.sendEmail({ to: e, subject: 'Tes notifikasi ' + Conf.get('nama_lembaga', 'LMS HUB'), body: 'Email berfungsi.', htmlBody: emailHtml_('Tes', 'Email notifikasi *berfungsi*.') });
  return { ok: true, sisa: MailApp.getRemainingDailyQuota() };
});

/* ---------- Blast ---------- */
route_('wa.audience', { roles: ADM }, function (ctx, p) {
  var rows = CRM.audience(p || {});
  var ring = { total: rows.length, valid: 0, tidakValid: 0, ganda: 0, optOut: 0, terdaftarWA: 0, tidakTerdaftarWA: 0 };
  rows.forEach(function (r) { r.valid ? ring.valid++ : ring.tidakValid++; if (r.ganda) ring.ganda++; if (r.optOut) ring.optOut++; if (r.statusWA === 'Terdaftar') ring.terdaftarWA++; if (r.statusWA === 'Tidak Terdaftar') ring.tidakTerdaftarWA++; });
  return { rows: rows.slice(0, 1000), ringkas: ring };
});
route_('wa.blastCreate', { roles: ADM }, function (ctx, p) {
  var msg = str_(p.pesan, 3000), judul = str_(p.judul, 80) || 'Blast'; must_(msg.length >= 5, 'Isi pesan minimal 5 karakter.');
  must_(prop_('FONNTE_TOKEN'), 'Token Fonnte belum diisi.');
  var batch = [10, 20, 50].indexOf(Number(p.ukuranBatch)) >= 0 ? Number(p.ukuranBatch) : 10;
  var seen = {}, rcp = [];
  (p.penerima || []).slice(0, 5000).forEach(function (r) {
    var n = normPhone_(r.wa), k = n; if (!n || seen[k] || r.optOut) return; seen[k] = 1; rcp.push({ wa: n, nama: r.nama || '' });
  });
  must_(rcp.length > 0, 'Tidak ada penerima valid.');
  var id = uid_();
  Repo.insert('BlastWA', { id: id, ts: now_(), by: ctx.user.email, audience: judul + ' | batch=' + batch, message: msg, total: rcp.length, sent: 0, failed: 0, status: 'Berjalan' });
  Repo.insertMany('AntrianNotif', rcp.map(function (r) { return { id: uid_(), ts: now_(), event: 'blast', to_wa: r.wa, to_email: '', subject: '', message: tpl_(msg, { nama: r.nama }), status: 'Antri', attempts: 0, error: '', ref: id }; }));
  setProp_('ANTRIAN_ADA', '1'); if (!prop_('ANTRIAN_MULAI')) setProp_('ANTRIAN_MULAI', 2);
  audit_(ctx, 'wa.blastCreate', id, judul + ' · ' + rcp.length + ' penerima');
  return { id: id, total: rcp.length, batch: batch };
});
route_('wa.blastProcess', { roles: ADM }, function (ctx, p) {
  var r = prosesAntrianNotif({ paksa: true, blastId: p.blastId, hanyaBlast: true });
  var b = Repo.byId('BlastWA', p.blastId); return { proses: r, blast: b ? pick_(b, ['id', 'total', 'sent', 'failed', 'status']) : null };
});
route_('wa.blastStop', { roles: ADM }, function (ctx, p) {
  var b = Repo.byId('BlastWA', p.blastId); must_(b, 'Blast tidak ditemukan.');
  Repo.where('AntrianNotif', function (r) { return r.ref === b.id && r.status === 'Antri'; }).forEach(function (r) { Repo.update('AntrianNotif', r.id, { status: 'Batal' }); });
  Repo.update('BlastWA', b.id, { status: 'Dihentikan' }); audit_(ctx, 'wa.blastStop', b.id, '');
  return { ok: 1 };
});
route_('wa.blastList', { roles: ADM }, function () {
  return Repo.all('BlastWA').slice(-100).reverse().map(function (b) { return { id: b.id, ts: b.ts, by: b.by, judul: String(b.audience).split(' | ')[0], batch: (String(b.audience).match(/batch=(\d+)/) || [0, 10])[1], message: b.message, total: b.total, sent: b.sent, failed: b.failed, status: b.status, persen: b.total ? Math.round((num_(b.sent, 0) + num_(b.failed, 0)) / b.total * 100) : 0 }; });
});
route_('wa.validate', { roles: ADM }, function (ctx, p) {
  var nums = []; (p.nomor || []).forEach(function (n) { n = normPhone_(n); if (n && nums.indexOf(n) < 0) nums.push(n); });
  nums = nums.slice(0, 50); if (!nums.length) return { dicek: 0 };
  var r = fonnte_('/validate', { target: nums.join(','), countryCode: '62' });
  if (!r.status) return { dicek: 0, tersedia: false, reason: r.reason || 'Fitur validasi tidak tersedia pada paket Fonnte Anda. Blast tetap bisa dikirim tanpa filter.' };
  CRM.setStatusWA(r.registered || [], r.not_registered || []);
  return { dicek: nums.length, terdaftar: (r.registered || []).length, tidakTerdaftar: (r.not_registered || []).length, tersedia: true };
});
