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


## 6. Demo Interaktif UI + SQL (Pembaruan 9 Desember 2026)

Klik **Simulasi Demo SQL** di layar login, atau **Simulasi** di header aplikasi.

- **Jalankan** menyiapkan layar/form asli; lanjutkan dengan tombol pada form tersebut.
- **Auto-Play** menjalankan handler form yang sama setelah jeda agar isian terlihat.
- Urutan: login → workspace personal → saldo → catat Rp25.000 → geser limit Rp50.000 → persetujuan pengajuan organisasi → konfirmasi pelunasan iuran → laporan → uji CHECK nominal.
- Log SQL berasal dari respons API untuk aksi tersebut, termasuk parameter dan durasi. Trace per-request mendukung Vercel tanpa bergantung pada memori instance lain.
- Stop/tutup membatalkan aksi otomatis yang belum dikirim. Aksi yang sudah berhasil disimpan tetap berlaku.
- Data demo memakai database yang dikonfigurasi pada deployment. Tidak ada reset otomatis. Tombol **Reset database** meminta konfirmasi sebelum mengembalikan seed.
- Persetujuan memerlukan pengajuan PENDING; pelunasan memerlukan peserta BELUM. Simulasi berhenti dengan pesan jika data tersebut sudah habis atau sisa limit kurang.
- Uji nominal negatif sengaja melewati validasi form melalui konsol SQL. Hanya SQLSTATE `23514` dengan constraint `chk_transactions_amount_pos` dianggap lulus.
- `ALLOW_SQL_CONSOLE=false` menonaktifkan konsol dan pengiriman trace SQL.

Verifikasi tanpa Docker/database:

```powershell
node --test tests/sql-tour.test.cjs
npx tsc --noEmit
npm run build
```


## 7. Akun Baru & Reset Simulasi

- Registrasi hanya membuat akun. Pengguna tanpa workspace diarahkan ke onboarding, termasuk saat login ulang setelah menutup halaman.
- Onboarding: pilih **Pribadi / siswa** atau **Organisasi / panitia** → atur nama, akses anggota dan iuran (organisasi), serta kategori awal → tinjau → **Buat workspace & mulai**.
- Kategori awal bersifat opsional dan tidak menambahkan saldo atau transaksi contoh. Pembuatan workspace, keanggotaan admin, kategori, dan rincian diproses dalam satu transaksi.
- Permintaan onboarding yang diulang memakai workspace yang sudah berhasil dibuat agar tidak membuat duplikat.
- **Reset database / Reset Seed** dari kedua panel mengosongkan seluruh progres simulasi, mengakhiri sesi, menutup form lama, dan membuka tur pada langkah 1 di halaman login. Reset memerlukan konfirmasi dan tidak dapat dimulai saat aksi masih berjalan.
- **Mulai ulang alur** hanya mengulang presentasi dari login; tidak menghapus isi database.
- Respons lama sesudah reset atau penutupan panel diabaikan. Autoplay berhenti saat langkah gagal.
- Reset database membaca semua skrip terlebih dahulu, lalu menjalankan DDL, seed, dan view dalam satu transaksi PostgreSQL. Kegagalan melakukan rollback. Berkas SQL disertakan dalam output tracing route Vercel.
