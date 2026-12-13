# HANDOFF & PANDUAN DEMO LAPTOP BARU — ITSEWU

Dokumen ini adalah **checklist & panduan langkah demi langkah** untuk menyalin, menjalankan, dan mendemokan aplikasi **ITSEWU** di laptop lain dengan **aman, cepat, dan bebas error** saat presentasi Proyek Akhir Sistem Basis Data (ITS).

---

## 1. Checklist Persiapan di Laptop Demo (Lakukan H-1 / 15 Menit Sebelum Demo)

Pastikan 3 software ini sudah terpasang di laptop demo:
1. **Git** (`git --version`)
2. **Node.js 20 LTS atau lebih baru** (`node -v`)
3. **Docker Desktop** — pastikan aplikasi Docker Desktop sudah **dibuka** dan status engine di pojok kiri bawah bertuliskan **Engine running** (hijau).

---

## 2. Langkah Clone & Setup dari Nol (Copy-Paste Terminal)

Buka **PowerShell** (Windows) atau **Terminal** (macOS/Linux):

### Langkah A — Clone Repo & Masuk Folder
```powershell
git clone https://github.com/Jejechris/itsewu.git
cd itsewu
```
*(Jika folder sudah ada sebelumnya dan ingin update terbaru dari GitHub: `git pull origin main`)*

### Langkah B — Buat File `.env.local`
```powershell
Copy-Item .env.example .env.local
```
Verifikasi isinya tepat seperti ini:
```env
DATABASE_URL=postgresql://postgres:itsewu_dev_password@localhost:5432/itsewu_db
```

### Langkah C — Nyalakan Database PostgreSQL via Docker
```powershell
docker compose up -d
```
Cek status container sampai `healthy`:
```powershell
docker ps
```
Pastikan muncul container bernama **`itsewu_postgres`** dengan status `Up ... (healthy)` pada port `0.0.0.0:5432->5432/tcp`.

### Langkah D — Isi Skema (11 Tabel), Data Seed, & 3 Views
```powershell
powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1
```
Output yang diharapkan:
```text
-> 01_ddl.sql
-> 02_seed.sql
-> 03_views.sql
Data demo berhasil direset.
```

*(Opsional — Verifikasi Suite Pengujian SQL SBD `05_tests.sql` di depan dosen):*
```powershell
Get-Content -Raw -Encoding UTF8 sql\05_tests.sql | docker exec -i itsewu_postgres psql -U postgres -d itsewu_db
```
*(Catatan: Jangan tambahkan `-v ON_ERROR_STOP=1` saat menjalankan `05_tests.sql`, karena bagian akhir `05_tests.sql` memang sengaja memuat **negative tests** untuk membuktikan constraint database menolak data ilegal.)*

### Langkah E — Install Dependensi & Jalankan Next.js
```powershell
npm install
npm run dev
```
Buka browser ke **`http://localhost:3000`**.
*(Jika port `3000` bentrok dengan aplikasi lain, jalankan `npm run dev -- -p 3002` lalu buka `http://localhost:3002`.)*

---

## 3. Akun Login Cepat Saat Demo

Semua akun seed memakai sandi **`demo123`** (atau cukup klik accordion **"Masuk cepat akun uji"** di halaman login untuk masuk 1-klik):

- **Akun Utama (Rekomendasi Demo):** `senna@its.ac.id` / `demo123`
  - Punya akses ke **Keuangan Pribadi Jesen** (`PERSONAL` — Deep Pine)
  - Punya akses **`ADMIN`** di **Panitia Acara Schematics** (`ORGANISASI` — Institutional Navy, mode `AJUKAN`, iuran aktif)
  - Punya akses **`MEMBER`** di **HMTC Informatika** (`ORGANISASI`, mode `LIHAT`)
- **Akun Anggota (Untuk Demo Pengajuan `PENDING`):** `rafie@its.ac.id` / `demo123`
- **Akun Admin HMTC:** `samata@its.ac.id` / `demo123`

---

## 4. Skenario Demo Aman & Mengesankan (5 Menit)

1. **Login & Mode Personal (`senna@its.ac.id`):**
   - Tunjukkan layar Login (*Editorial Ledger*, Light/Dark Mode toggle), masuk dengan `senna@its.ac.id` (`demo123`).
   - Di **Beranda**, tunjukkan Hero Balance Card (`Saldo bersih` dari `v_cashflow_workspace`), tombol **Privacy Mode** (blur nominal), **Pocket Teratas** (dari `v_status_budget`), **Target Tabungan Aktif**, dan **Sparkline 7 Hari**.
2. **Catat Cepat + Suara / Smart Paste:**
   - Klik **Suara** (atau **Catat transaksi**), ketik/tempel contoh *"beli kopi 25rb di kantin"* → lihat auto-parse → simpan.
3. **Geser Limit Antar-Pocket (Transaksi ACID `BEGIN...COMMIT`):**
   - Buka tab **Limit / RAB** → tunjukkan Donut Chart proporsi & kartu pocket.
   - Gunakan panel **Geser Batas Pocket** untuk memindahkan Rp 50.000 dari satu pocket ke pocket lain → langsung buka tombol **SQL** (**SQL Inspector**) di kanan atas untuk menunjukkan transaksi `BEGIN` → `UPDATE` 2 baris → `COMMIT` secara langsung kepada dosen!
4. **Pindah ke Mode Organisasi (*Panitia Acara Schematics*):**
   - Klik Workspace Switcher → pilih **Panitia Acara Schematics** (perhatikan tema otomatis berubah dari **Deep Pine** ke **Institutional Navy**).
   - Tunjukkan banner **Menunggu Persetujuan (`PENDING`)** di Beranda / tab **Transaksi** → klik **Setujui** atau **Tolak**, lalu klik salah satu transaksi untuk melihat **Detail Transaksi & Jejak Audit (`VOID`)** di panel kanan.
5. **Iuran Kas Anggota (Relasi 1:1 ke Transaksi):**
   - Buka tab **Iuran Kas** → klik **Tandai Lunas** pada anggota yang berstatus `BELUM` → tunjukkan di **SQL Inspector** bahwa sistem membuat `transactions` baru dan mengaitkannya secara atomik (`1:1`) ke `iuran_shares`.
6. **Laporan & Analitik:**
   - Buka tab **Laporan** untuk menampilkan 4 metrik arus kas, Donut Chart, grafik bulanan, anomali pengeluaran di atas rata-rata (`Q1.5`), dan tunggakan iuran (`v_iuran_belum_lunas`).

---

## 5. Troubleshooting Cepat Saat Demo

| Gejala / Error | Penyebab | Solusi Cepat |
| --- | --- | --- |
| Halaman login tidak memunculkan daftar akun uji / API error `500` | Docker Desktop belum menyala atau container `itsewu_postgres` mati | Buka **Docker Desktop**, tunggu status hijau, lalu jalankan `docker compose up -d` dan refresh browser. |
| Error `port 5432 is already allocated` | PostgreSQL lokal Windows sedang berjalan di port `5432` | Matikan service PostgreSQL bawaan Windows (`Services` → `postgresql-x64-*` → Stop), lalu jalankan `docker compose up -d`. |
| Error `relation "users" does not exist` | Database baru dibuat tapi belum di-seed | Jalankan `powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1`. |
| Port `3000` sedang dipakai aplikasi lain | Proses lain memakai port 3000 | Jalankan `npm run dev -- -p 3002` lalu buka `http://localhost:3002`. |
| Ingin mengulang demo dari data awal yang bersih | Data sudah berubah setelah uji coba | Jalankan `powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1` (butuh ~2 detik). |
| Koneksi ke DBeaver / pgAdmin untuk tunjukkan tabel langsung | Perlu kredensial DB | Host: `localhost`, Port: `5432`, Database: `itsewu_db`, User: `postgres`, Password: `itsewu_dev_password`. |


## 6. Demo dari Nol & Pemulihan Seed

Buka **Simulasi** di header aplikasi atau **Simulasi Demo SQL** di halaman masuk. SQL Inspector juga mengarahkan ke demo yang sama.

- **Kosongkan data** menghapus isi seluruh 11 tabel, termasuk akun, workspace, dan transaksi; skema serta VIEW tetap tersedia. Aksi memerlukan konfirmasi dan akses admin atau akses pemulihan demo yang sah.
- Browser menyimpan cookie pemulihan khusus selama 24 jam agar **Muat seed** tetap berfungsi setelah akun dihapus. Cookie ini hanya mengizinkan pengelolaan data demo, bukan login atau konsol SQL.
- **Auto-Play** langsung menjalankan pendaftaran di langkah 1 tanpa memeriksa atau mengosongkan database, lalu melanjutkan 29 langkah lewat form dan handler aplikasi asli: daftar siswa → pilih/atur/konfirmasi workspace → saldo Rp0 → pemasukan → dua pocket → pengeluaran → geser limit ACID → target/setoran tabungan → laporan → organisasi → daftar dan onboarding anggota → login pemilik → tambah anggota → login anggota → pengajuan PENDING → login admin → persetujuan → buat/lunasi iuran → laporan → uji CHECK → pemulihan seed.
- Setiap alur baru memakai alamat email demo unik. Alamat yang sama dipakai saat masuk kembali, menambahkan anggota, dan menagih iuran.
- Mode **Presentasi SQL** menampilkan maksimal dua kueri utama dari log aktual, satu per layar. Nilai parameter dimasukkan hanya untuk tampilan dan data pendaftaran tetap disamarkan. Gunakan **Jeda**, **Putar**, **Kembali**, dan **Lanjut** saat presentasi. Matikan opsi sebelum memulai untuk menjalankan demo tanpa kartu otomatis. Buka **Log lengkap** untuk membaca kueri lainnya. Pemilihan dan pengaturan workspace masih berlangsung di form sampai dikonfirmasi.
- Tidak ada ketergantungan pada akun, ID, workspace, atau transaksi seed untuk membangun demo. Data yang dibutuhkan dibuat dalam langkah sebelumnya.
- Pengosongan hanya dijalankan melalui tombol **Kosongkan data**. Untuk presentasi dengan seluruh database kosong, gunakan tombol itu secara terpisah sebelum memulai autoplay.
- **Jalankan** menyiapkan form; klik tombol pada form untuk menyelesaikan langkah manual. Autoplay menggunakan aksi yang sama setelah jeda.
- Langkah yang selesai tidak dijalankan dua kali saat demo dilanjutkan. Stop/tutup membatalkan aksi tertunda, dan respons lama tidak dapat mengembalikan progres setelah reset.
- Langkah terakhir autoplay memuat seed kembali dan mengakhiri sesi demo. Jika demo dihentikan atau gagal lebih awal, gunakan **Muat seed**. Pengingat pemulihan tetap tersedia setelah refresh.
- **Mulai ulang alur** mengembalikan presentasi ke langkah pertama; untuk benar-benar memulai dari data nol, gunakan **Kosongkan data** terlebih dahulu.
- Operasi pengosongan dan pemulihan bersifat atomik. `ALLOW_SQL_CONSOLE=false` menonaktifkan pengelolaan data demo dan trace SQL. Skrip SQL disertakan dalam paket route Vercel.
- SQL berasal dari respons request aktual; parameter pendaftaran yang memuat password hash disembunyikan.

## 7. Onboarding & Tutorial Pengguna Baru

Registrasi membuat akun saja. Pengguna tanpa workspace wajib memilih **Pribadi / siswa** atau **Organisasi / panitia**, mengatur nama dan opsi, lalu meninjau sebelum membuat workspace. Kategori awal opsional tanpa saldo atau transaksi contoh. Pengulangan permintaan onboarding tidak membuat duplikat.

Sesudah workspace pertama dibuat, **Kenali ITSEWU** memperkenalkan menu utama. Pengguna bisa memilih **Berikutnya**, **Kembali**, atau **Lewati tutorial**. Pilihan disimpan per email di browser. Tombol **Panduan** membuka tutorial lagi. Saat simulasi SQL berjalan, tutorial tidak menutupi form demo.

Verifikasi tanpa Docker atau perubahan database aktif:

```powershell
node --test tests/sql-tour.test.cjs
npx tsc --noEmit
npm run build
```
