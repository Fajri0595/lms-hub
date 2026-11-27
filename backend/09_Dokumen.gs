/**
 * LMS HUB — Dokumen.gs  (mesin dokumen, ringan & aditif: sheet DE_*)
 * - Sertifikat kelulusan bernomor + kode verifikasi (HMAC) + QR (digambar di peramban) → cetak PDF
 * - Verifikasi publik (QR → halaman #/verifikasi/<kode>) tanpa login
 * - Template Google Docs ber-placeholder {{...}} → salinan terisi → PDF di Drive (opsional)
 */
var Doc = {
  nomor: function (kode) {
    return withLock_(function () {
      var r = Repo.byId('DE_Nomor', kode), th = new Date().getFullYear();
      var urut = ((r && Number(r.tahun) === th) ? Number(r.urut) : 0) + 1;
      Repo.upsert('DE_Nomor', kode, { kode: kode, format: (r && r.format) || '{URUT}/{KODE}/{BULAN}/{TAHUN}', tahun: th, urut: urut });
      var bln = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][new Date().getMonth()];
      return String((r && r.format) || '{URUT}/{KODE}/{BULAN}/{TAHUN}').replace('{URUT}', ('0000' + urut).slice(-4)).replace('{KODE}', kode).replace('{BULAN}', bln).replace('{TAHUN}', th);
    });
  },
  kode: function () { return uid_().replace(/-/g, '').slice(0, 20).toUpperCase(); },
  sig: function (nomor, nama, kursus, tgl) { return hmac_([nomor, nama, kursus, tgl].join('|'), needProp_('SESSION_SECRET')).slice(0, 24); },
  url: function (kode) { var base = Conf.get('app_url', ''); return (base ? base.replace(/#.*$/, '').replace(/\/$/, '') + '/' : '') + '#/verifikasi/' + kode; },
  view: function (d) {
    var data = {}; try { data = JSON.parse(d.data || '{}'); } catch (e) {}
    return { id: d.id, jenis: d.jenis, nomor: d.nomor, status: d.status, kode: d.kode, url: this.url(d.kode), nama: data.nama, kursus: data.kursus, tanggal: data.tanggal, tutor: data.tutor, nilai: data.nilai, lembaga: data.lembaga, kepala: data.kepala, alamat: data.alamat };
  }
};

route_('doc.certificate', { roles: ['student'] }, function (ctx, p) {
  var course = Cur.needAccess(ctx.user, p.course_id), st = Learn.status(ctx.user, course.id);
  must_(st.total > 0 && st.done === st.total, 'Selesaikan seluruh unit kursus untuk mengambil sertifikat.');
  var ex = Repo.find('DE_Dokumen', function (d) { if (d.jenis !== 'sertifikat' || d.status === 'DITARIK') return false; try { var x = JSON.parse(d.data); return x.student_id === ctx.user.id && x.course_id === course.id; } catch (e) { return false; } });
  if (ex) return Doc.view(ex);
  var quiz = [], prog = Learn.progMap(ctx.user, course.id);
  Cur.outline(course.id).contents.forEach(function (c) { if (isQuiz_(c.type) && prog[c.id]) quiz.push(num_(prog[c.id].score, 0)); });
  var nilai = quiz.length ? Math.round(quiz.reduce(function (a, b) { return a + b; }, 0) / quiz.length) : 100;
  var tgl = Utilities.formatDate(new Date(), APP.tz, 'dd MMMM yyyy');
  var nomor = Doc.nomor('SERT'), kode = Doc.kode();
  var data = { student_id: ctx.user.id, course_id: course.id, nama: ctx.user.name, kursus: course.title, tanggal: tgl, tutor: course.author_name, nilai: nilai, lembaga: Conf.get('nama_lembaga', 'LMS HUB'), kepala: Conf.get('kepala', ''), alamat: Conf.get('alamat', '') };
  var row = Repo.insert('DE_Dokumen', { jenis: 'sertifikat', nomor: nomor, status: 'TERBIT', kode: kode, hash: Doc.sig(nomor, data.nama, data.kursus, tgl), data: JSON.stringify(data), berkas: '', dibuat: now_(), oleh: ctx.user.email });
  audit_(ctx, 'doc.certificate', row.id, nomor);
  return Doc.view(row);
});

route_('doc.verify', { pub: true }, function (ctx, p) {
  var kode = String(p.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
  must_(kode.length >= 10, 'Kode verifikasi tidak valid.');
  var bad = Auth.rateLimit('verif', 120, 600);
  var d = Repo.find('DE_Dokumen', function (x) { return x.kode === kode; });
  if (!d) { bad(); return { valid: false, message: 'Dokumen tidak ditemukan. Pastikan kode pada QR benar.' }; }
  var data = {}; try { data = JSON.parse(d.data); } catch (e) {}
  var authentic = safeEq_(d.hash, Doc.sig(d.nomor, data.nama, data.kursus, data.tanggal));
  return { valid: d.status === 'TERBIT' && authentic, status: authentic ? d.status : 'TIDAK SAH', jenis: d.jenis, nomor: d.nomor, nama: data.nama, kursus: data.kursus, tanggal: data.tanggal, lembaga: data.lembaga };
});

route_('doc.list', { roles: STAFF }, function (ctx) {
  var mine = null;
  if (ctx.user.role === 'educator') { mine = {}; Cur.coursesFor(ctx.user).forEach(function (c) { mine[c.id] = 1; }); }
  return Repo.all('DE_Dokumen').slice(-300).reverse().filter(function (d) { if (!mine) return true; try { return mine[JSON.parse(d.data).course_id]; } catch (e) { return false; } }).map(function (d) { return Doc.view(d); });
});

route_('doc.revoke', { roles: ['admin'] }, function (ctx, p) {
  var d = Repo.byId('DE_Dokumen', p.id); must_(d, 'Dokumen tidak ditemukan.');
  Repo.update('DE_Dokumen', d.id, { status: p.restore ? 'TERBIT' : 'DITARIK' }); audit_(ctx, 'doc.revoke', d.id, d.nomor);
  return { id: d.id, status: p.restore ? 'TERBIT' : 'DITARIK' };
});

/* ---------- Template Google Docs (opsional): placeholder {{kunci}} ---------- */
route_('doc.template.list', { roles: ADM }, function () { return Repo.all('DE_Template').map(function (t) { return pick_(t, ['id', 'kode', 'nama', 'jenis', 'fileId', 'bidang', 'aktif', 'versi']); }); });

route_('doc.scan', { roles: ADM }, function (ctx, p) {
  var id = str_(p.fileId, 120); must_(id, 'ID berkas Google Docs wajib.');
  var doc; try { doc = DocumentApp.openById(id); } catch (e) { throw new Err('VALIDATION', 'Berkas tidak bisa dibuka. Pastikan ID benar & akun pemilik script punya akses.'); }
  var text = doc.getBody().getText() + ' ' + (doc.getHeader() ? doc.getHeader().getText() : '') + ' ' + (doc.getFooter() ? doc.getFooter().getText() : '');
  var set = {}, re = /\{\{\s*([\w.]+)\s*\}\}/g, m; while ((m = re.exec(text))) set[m[1]] = 1;
  return { nama: doc.getName(), bidang: Object.keys(set) };
});

route_('doc.template.save', { roles: ADM }, function (ctx, p) {
  var kode = str_(p.kode, 30).toUpperCase().replace(/[^A-Z0-9_]/g, ''); must_(kode, 'Kode template wajib (huruf/angka).');
  var fileId = str_(p.fileId, 120); must_(fileId, 'ID Google Docs template wajib.');
  var ex = Repo.find('DE_Template', function (t) { return t.kode === kode; });
  var d = { kode: kode, nama: str_(p.nama, 120) || kode, jenis: str_(p.jenis, 40) || 'surat', engine: 'docs', fileId: fileId, bidang: JSON.stringify(p.bidang || []), keluaran: 'pdf', aktif: p.aktif === false ? '' : 'YA', diperbarui: now_() };
  var row = ex ? Repo.update('DE_Template', ex.id, Object.assign(d, { versi: num_(ex.versi, 1) + 1 })) : Repo.insert('DE_Template', Object.assign(d, { versi: 1 }));
  audit_(ctx, 'doc.template.save', kode, d.nama);
  return pick_(row, ['id', 'kode', 'nama', 'jenis', 'fileId', 'bidang', 'aktif', 'versi']);
});

/** Isi salinan template → PDF di Drive. Master TIDAK pernah disentuh (selalu makeCopy). */
route_('doc.render', { roles: STAFF }, function (ctx, p) {
  var t = Repo.find('DE_Template', function (x) { return x.kode === p.kode && x.aktif; }); must_(t, 'Template tidak ditemukan/nonaktif.');
  var data = p.data || {}, folder = Drive_.folder('dokumen');
  var copy = DriveApp.getFileById(t.fileId).makeCopy(t.kode + '_' + Utilities.formatDate(new Date(), APP.tz, 'yyyyMMdd_HHmmss'), folder);
  var doc = DocumentApp.openById(copy.getId()), nomor = Doc.nomor(t.kode), kode = Doc.kode();
  var vals = Object.assign({}, data, { nomor: nomor, kode_verifikasi: kode, url_verifikasi: Doc.url(kode), tanggal: data.tanggal || Utilities.formatDate(new Date(), APP.tz, 'dd MMMM yyyy'), lembaga: Conf.get('nama_lembaga', 'LMS HUB') });
  [doc.getBody(), doc.getHeader(), doc.getFooter()].forEach(function (part) {
    if (!part) return;
    Object.keys(vals).forEach(function (k) { part.replaceText('\\{\\{\\s*' + k.replace(/[^\w.]/g, '') + '\\s*\\}\\}', String(vals[k] == null ? '' : vals[k]).replace(/\$/g, '$$$$')); });
  });
  doc.saveAndClose();
  var pdf = folder.createFile(copy.getAs('application/pdf')).setName(copy.getName() + '.pdf');
  copy.setTrashed(true);
  var hash = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pdf.getBlob().getBytes()));
  var row = Repo.insert('DE_Dokumen', { jenis: t.jenis, nomor: nomor, status: 'TERBIT', kode: kode, hash: Doc.sig(nomor, vals.nama || '', vals.kursus || t.nama, vals.tanggal), data: JSON.stringify(Object.assign({ nama: vals.nama || '', kursus: vals.kursus || t.nama, tanggal: vals.tanggal, lembaga: vals.lembaga }, { sha256: hash })), berkas: pdf.getId(), dibuat: now_(), oleh: ctx.user.email });
  audit_(ctx, 'doc.render', row.id, nomor);
  return { id: row.id, nomor: nomor, kode: kode, url_verifikasi: Doc.url(kode), pdf_url: pdf.getUrl(), sha256: hash };
});
