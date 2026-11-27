# LMS HUB v1.0.0 — Panduan Instalasi Ringkas

Arsitektur: frontend statis (GitHub Pages, PWA) + Google Apps Script sebagai REST API + Google Sheets sebagai database + Drive untuk konten panjang.
Login hanya lewat Google dengan email yang terdaftar di sheet Profiles (tanpa pendaftaran mandiri/kata sandi).

## 1. Backend (Apps Script)
1. script.google.com → proyek baru "LMS HUB Backend". Aktifkan tampilan `appsscript.json` (Setelan proyek).
2. Tempel 13 berkas di folder `backend/` (nama persis; urutan angka penting): `appsscript.json`, `00_Core` … `11_Migrasi`.
3. Buat Google Sheet kosong, salin ID-nya. Buat OAuth Client ID (Google Cloud → Google Auth Platform → Clients → Web application; origin = `https://USERNAME.github.io`).
4. Di `10_Setup.gs` isi nilai di `isiPengaturan()` lalu jalankan: `isiPengaturan` → `setupAwal` → `buatAdminPertama('email@anda','Nama')`.
5. Deploy → Aplikasi web → Jalankan sebagai: Saya · Akses: Siapa saja. Salin URL `/exec`; uji `URL?w=1`.
6. Opsional: `aturKodeDarurat('kode-12+karakter')`, `cekKesehatan()`.

## 2. Frontend (GitHub Pages)
1. Edit `frontend/js/config.js` → `GAS_URL: 'URL-/exec-Anda'` (satu-satunya yang diubah).
2. Isi seluruh isi folder `frontend/` ke akar repository GitHub: `git init && git add . && git commit -m "LMS HUB" && git branch -M main && git remote add origin https://github.com/USER/REPO.git && git push -u origin main`.
3. Settings → Pages → Deploy from branch → main / (root).
4. Buka `https://USER.github.io/REPO/`, pilih peran Admin, Masuk dengan Google. Pasang di HP lewat "Instal aplikasi"/"Tambahkan ke layar utama".

## 3. Setelah masuk
Konfigurasi Sistem (nama lembaga, kepala, KKM) → Kelola Pengguna (tutor/siswa, bisa impor) → Kelola Course → daftarkan siswa. WhatsApp (Fonnte): tempel token di Konfigurasi → Keamanan. Sertifikat dan laporan dicetak lewat "Cetak / Simpan PDF" di browser; verifikasi publik lewat QR (`#/verifikasi/<kode>`).

## 4. Migrasi dari Supabase (opsional)
Ekspor tiap tabel ke CSV → unggah ke satu folder Drive → set Script Property `IMPORT_FOLDER_ID` → `migrasiDryRun()` → `migrasiJalankan()` (aman diulang).

## 5. Uji
`node tests/backend.test.js` (46 skenario backend, simulator GAS) dan `node tests/e2e.js` (26 skenario browser; butuh Playwright).
