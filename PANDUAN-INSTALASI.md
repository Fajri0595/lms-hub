# LMS HUB v1.0.0 — Panduan Instalasi Ringkas

Arsitektur: frontend statis (Vercel / GitHub Pages, PWA) + Google Apps Script sebagai REST API + Google Sheets sebagai database + Drive untuk konten panjang.
Login hanya lewat Google dengan email yang terdaftar di sheet Profiles (tanpa pendaftaran mandiri/kata sandi).

## 1. Backend (Apps Script)
1. script.google.com → proyek baru "LMS HUB Backend". Aktifkan tampilan `appsscript.json` (Setelan proyek).
2. Tempel 13 berkas di folder `backend/` (nama persis; urutan angka penting): `appsscript.json`, `00_Core` … `11_Migrasi`.
3. Buat Google Sheet kosong, salin ID-nya. Buat OAuth Client ID (Google Cloud → Google Auth Platform → Clients → Web application; tambahkan **Authorized JavaScript origins** sesuai domain Anda, mis. `https://nama-proyek.vercel.app` atau `https://USERNAME.github.io`).
4. Di `10_Setup.gs` isi `SPREADSHEET_ID` dan `GOOGLE_CLIENT_ID` (atau isi langsung di *Setelan Proyek → Script Properties*) lalu jalankan `isiPengaturan` → `setupAwal`. Admin pertama otomatis menggunakan email pemilik Spreadsheet (atau jalankan `buatAdminPertama('email@anda','Nama')` bila ingin email lain).
5. Deploy → Aplikasi web → Jalankan sebagai: Saya · Akses: Siapa saja. Salin URL `/exec`; uji `URL?w=1`.
6. Opsional: `aturKodeDarurat('kode-12+karakter')`, `cekKesehatan()`.

## 2. Frontend (Vercel atau GitHub Pages)
1. Pastikan `js/config.js` berisi `GAS_URL: 'URL-/exec-Anda'`.
2. Push repository ke GitHub (`git push -u origin main`).
3. **Vercel:** Import repository GitHub (Framework Preset: *Other*, Root Directory: `./`), lalu tambahkan domain `https://NAMA-APP.vercel.app` ke **Authorized JavaScript origins** pada Google Cloud OAuth Client ID.
4. **GitHub Pages (alternatif):** Settings → Pages → Deploy from branch → `main` / `(root)`.
5. Buka URL aplikasi Anda dan klik **Masuk dengan Google** menggunakan akun Admin. Pasang di HP lewat "Instal aplikasi"/"Tambahkan ke layar utama".

## 3. Setelah masuk
Konfigurasi Sistem (nama lembaga, kepala, KKM) → Kelola Pengguna (tutor/siswa, bisa impor) → Kelola Course → daftarkan siswa. WhatsApp (Fonnte): tempel token di Konfigurasi → Keamanan. Sertifikat dan laporan dicetak lewat "Cetak / Simpan PDF" di browser; verifikasi publik lewat QR (`#/verifikasi/<kode>`).

## 4. Migrasi dari Supabase (opsional)
Ekspor tiap tabel ke CSV → unggah ke satu folder Drive → set Script Property `IMPORT_FOLDER_ID` → `migrasiDryRun()` → `migrasiJalankan()` (aman diulang).

## 5. Uji
`node tests/backend.test.js` (46 skenario backend, simulator GAS) dan `node tests/e2e.js` (26 skenario browser; butuh Playwright).
