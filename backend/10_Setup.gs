/**
 * LMS HUB — Setup.gs  (dijalankan SEKALI oleh pemilik script dari editor Apps Script)
 * 1) isiPengaturan()  → isi ID Spreadsheet, Client ID, (opsional) Folder Drive  — edit nilai di bawah lalu Run
 * 2) setupAwal()      → buat sheet+kolom, SESSION_SECRET otomatis, folder Drive, trigger, seed Config
 * 3) buatAdminPertama('email@gmail.com','Nama') → Admin pertama (tanpa pendaftaran mandiri)
 * Semua idempoten: aman dijalankan ulang, tidak menimpa data/rahasia yang sudah ada.
 */
function isiPengaturan() {
  var P = PropertiesService.getScriptProperties();
  var nilai = {
    SPREADSHEET_ID: 'GANTI_DENGAN_ID_SPREADSHEET',
    GOOGLE_CLIENT_ID: 'GANTI_DENGAN_CLIENT_ID.apps.googleusercontent.com',
    ADMIN_EMAIL: 'GANTI_DENGAN_EMAIL_ADMIN', // opsional: kosongkan agar otomatis memakai pemilik Spreadsheet
    ROOT_FOLDER_ID: ''                       // kosongkan → dibuat otomatis oleh setupAwal()
    // FONNTE_TOKEN: 'isi-bila-memakai-WhatsApp'   (boleh juga diisi dari menu Konfigurasi di aplikasi)
  };
  Object.keys(nilai).forEach(function (k) {
    if (nilai[k] && nilai[k].indexOf('GANTI_') !== 0) P.setProperty(k, nilai[k]);
  });
  Logger.log('Tersimpan: ' + Object.keys(P.getProperties()).filter(function (k) { return k !== 'SESSION_SECRET'; }).join(', '));
}

function setupAwal() {
  var log = [];
  var P = PropertiesService.getScriptProperties();
  _PROPS = null;
  needProp_('SPREADSHEET_ID'); needProp_('GOOGLE_CLIENT_ID');
  // 1. Sheet + kolom (hanya MENAMBAH)
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    var cols = SCHEMA[name], sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#022448').setFontColor('#ffffff');
      sh.setFrozenRows(1); log.push('+ sheet ' + name);
    } else {
      var ada = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String).filter(String);
      var kurang = cols.filter(function (c) { return ada.indexOf(c) < 0; });
      if (kurang.length) { sh.getRange(1, ada.length + 1, 1, kurang.length).setValues([kurang]).setFontWeight('bold'); log.push('+ kolom ' + name + ': ' + kurang.join(',')); }
    }
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');           // teks: UUID, ISO date, nomor HP aman
    if (['Sessions', 'AuditLog', 'AntrianNotif'].indexOf(name) >= 0) sh.getRange('A1').setNote('Tabel log: boleh diarsipkan berkala.');
  });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sheet 1') || ss.getSheetByName('Lembar1');
  if (def && ss.getSheets().length > 1) { try { ss.deleteSheet(def); } catch (e) {} }
  // 2. Rahasia sesi (dibangkitkan sekali, tidak pernah ditimpa)
  if (!P.getProperty('SESSION_SECRET')) { P.setProperty('SESSION_SECRET', (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')); log.push('+ SESSION_SECRET dibuat'); }
  // 3. Folder Drive
  if (!P.getProperty('ROOT_FOLDER_ID')) { var f = DriveApp.createFolder('LMS HUB — Berkas'); P.setProperty('ROOT_FOLDER_ID', f.getId()); log.push('+ folder Drive ' + f.getName()); }
  _PROPS = null;
  // 4. Seed Config & nomor sertifikat
  var seed = { nama_lembaga: 'LMS HUB', tagline: 'Pusat pembelajaran terpadu', kkm: '70', pre_kkm: '60', wa_aktif: '1', email_aktif: '1', wa_admin: '', alamat: '', kepala: '' };
  Object.keys(seed).forEach(function (k) { if (!Repo.byId('Config', k)) Repo.insert('Config', { key: k, value: seed[k], updated_at: now_() }); });
  if (!Repo.byId('DE_Nomor', 'SERT')) Repo.insert('DE_Nomor', { kode: 'SERT', format: '{URUT}/{KODE}/{BULAN}/{TAHUN}', tahun: new Date().getFullYear(), urut: 0 });
  // 5. Admin pertama otomatis (bila ADMIN_EMAIL diisi atau pemilik Spreadsheet terdeteksi)
  if (ensureFirstAdmin_()) log.push('+ Admin pertama siap');
  // 6. Trigger
  log.push(pasangTrigger());
  Logger.log(log.join('\n') + '\n\nSelanjutnya: Deploy sebagai Aplikasi Web lalu masuk dengan Google.');
  return log;
}

function pasangTrigger() {
  var have = {}; ScriptApp.getProjectTriggers().forEach(function (t) { have[t.getHandlerFunction()] = 1; });
  var out = [];
  if (!have.prosesAntrianNotif) { ScriptApp.newTrigger('prosesAntrianNotif').timeBased().everyMinutes(1).create(); out.push('+ trigger prosesAntrianNotif (1 menit)'); }
  if (!have.keepWarm) { ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(5).create(); out.push('+ trigger keepWarm (5 menit)'); }
  return out.join('; ') || 'trigger sudah ada';
}
function keepWarm() { try { Repo.all('Profiles'); Repo.all('Courses'); Conf.all(); } catch (e) {} }   // menghangatkan cache

function buatAdminPertama(email, nama) {
  _PROPS = null;
  if (!email) {
    var own = ownerInfo_();
    email = own.email;
    nama = nama || own.name;
  }
  email = lc_(email); must_(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email tidak valid. Isi ADMIN_EMAIL di Script Properties atau panggil buatAdminPertama("email@gmail.com", "Nama").');
  setProp_('ADMIN_EMAIL', email);
  Repo.fresh('Profiles');
  var ex = Repo.find('Profiles', function (r) { return lc_(r.email) === email; });
  if (ex) { ex = repairProfile_(ex, nama); Repo.update('Profiles', ex.id, { role: 'admin', status: 'Aktif' }); Logger.log('Diubah menjadi Admin: ' + email); return; }
  var row = Repo.insert('Profiles', { name: nama || 'Administrator', email: email, role: 'admin', subject: 'Umum', class_name: '', teacher_id: '', phone: '', whatsapp: '', status: 'Aktif', wa_optout: '' });
  CRM.syncOne(row);
  Logger.log('Admin pertama dibuat: ' + email + '. Masuk lewat tombol "Masuk dengan Google".');
}

/** Opsional: kode akses darurat (bila Google Sign-In sedang bermasalah). Jalankan manual, lalu HAPUS argumen dari editor. */
function aturKodeDarurat(kode) {
  must_(kode && String(kode).length >= 12, 'Kode darurat minimal 12 karakter.');
  var salt = Utilities.getUuid().replace(/-/g, '');
  setProp_('EMERGENCY_SALT', salt); setProp_('EMERGENCY_HASH', sha256_(salt + kode));
  Logger.log('Akses darurat aktif untuk Admin. Untuk menonaktifkan: hapus properti EMERGENCY_HASH.');
}

function cekKesehatan() {
  var r = { versi: APP.version, spreadsheet: !!prop_('SPREADSHEET_ID'), clientId: !!prop_('GOOGLE_CLIENT_ID'), secret: !!prop_('SESSION_SECRET'), folder: !!prop_('ROOT_FOLDER_ID'), fonnte: !!prop_('FONNTE_TOKEN') };
  try { r.admin = Repo.where('Profiles', function (p) { return p.role === 'admin'; }).length; r.sheets = Object.keys(SCHEMA).filter(function (n) { return !ss_().getSheetByName(n); }); } catch (e) { r.galat = e.message; }
  Logger.log(JSON.stringify(r, null, 2)); return r;
}
