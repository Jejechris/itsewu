# ITSEWU — Sistem Pencatatan & Pemantauan Keuangan Pribadi dan Organisasi

**Proyek Akhir Mata Kuliah EF234104 Sistem Basis Data — Departemen Teknik Informatika, Institut Teknologi Sepuluh Nopember (ITS)**

**Kelompok Ada Main:**
| No | Nama | NRP | Peran Utama |
| :-: | --- | --- | --- |
| 1 | **Jesen Christofer Sonbai** | `5025261204` | Arsitektur Inti, Auth, Workspace, Transaksi & Audit Trail (`Q1.1–Q1.6`) |
| 2 | **Samata Fauzan Aliyyu Dahlan** | `5025261198` | Kategori, Sub-Detail, Limit Pocket & RAB, Transfer Limit Atomik (`Q2.1–Q2.6`) |
| 3 | **Muhamad Rafie Aditya** | `5025261037` | Target Tabungan (Goals), Iuran Kas Organisasi 1:1 & Pelaporan (`Q3.1–Q3.6`) |

---

## 1. Ringkasan Produk

**ITSEWU** adalah aplikasi web & PWA pencatatan keuangan terpadu berbasis **Dual-Workspace** yang menggabungkan pengelolaan **keuangan pribadi (`PERSONAL`)** dan **kas organisasi/kepanitiaan (`ORGANISASI`)** dalam satu basis data relasional **PostgreSQL 16 (3NF)** tanpa ORM — seluruh query ditulis dengan **raw parameterized SQL (`pg`)** sehingga dapat dipantau langsung melalui **SQL Inspector** bawaan aplikasi.

### Fitur Utama
- **Dual-Workspace dengan Tema Dinamis:**
  - **Mode Personal (Deep Pine `#0F5132`):** Arus kas pribadi, batas pocket bulanan, **geser limit antar-pocket secara atomik (`BEGIN...COMMIT`)**, target tabungan (*financial goals*), dan catat setoran.
  - **Mode Organisasi (Institutional Navy `#1E3A5F`):** Kas bersama, RAB kegiatan, manajemen anggota (`ADMIN` / `MEMBER`), mode akses anggota (`LIHAT` / `AJUKAN`), alur persetujuan (`PENDING` → `APPROVED` / `REJECTED`), pembatalan dengan jejak audit (`VOID`), serta tagihan **Iuran Kas Anggota** (1-klik *Tandai Lunas* yang tertaut `1:1` ke transaksi pemasukan kas).
- **Catat Cepat via Suara & Smart Paste:** Speech-to-Text Bahasa Indonesia dan parser teks notifikasi QRIS / m-banking otomatis.
- **Analitik & Laporan Lengkap:** Donut chart distribusi pengeluaran, sparkline tren 7 & 14 hari, grafik bulanan, anomali pengeluaran di atas rata-rata, kategori tidak terpakai, dan daftar iuran menunggak.
- **SQL Inspector Real-Time & Mode Privasi:** Memantau setiap raw SQL yang dieksekusi aplikasi (durasi `ms`, jumlah baris, badge `BEGIN/COMMIT/ROLLBACK`), plus tombol blur nominal (`Privacy Mode`), `Ctrl+K` Global Search, dan Light/Dark Mode.

---

## 2. Arsitektur & Teknologi

| Lapisan | Teknologi |
| --- | --- |
| **Frontend & App Router** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React |
| **Backend API** | 14 Next.js Route Handlers (`src/app/api/**`) |
| **Database** | PostgreSQL 16 Alpine (Docker Compose) — Raw Parameterized SQL via `node-postgres` (`pg`) |
| **Desain UI/UX** | Editorial Ledger Design System (Mobile PWA `390×844` + Desktop Web `1280px+`, Light & Dark Mode) |

---

## 3. Desain Basis Data (Referensi Bab Laporan SBD)

### Diagram CDM & PDM
Diagram konseptual dan fisikal tersedia di folder [`docs/`](docs/):
- **CDM (Conceptual Data Model):** [`docs/cdm_itsewu.png`](docs/cdm_itsewu.png) · [`docs/cdm_itsewu.svg`](docs/cdm_itsewu.svg) · [`docs/cdm_itsewu.vsdx`](docs/cdm_itsewu.vsdx)
- **PDM (Physical Data Model):** [`docs/pdm_itsewu.png`](docs/pdm_itsewu.png) · [`docs/pdm_itsewu.svg`](docs/pdm_itsewu.svg) · [`docs/pdm_itsewu.vsdx`](docs/pdm_itsewu.vsdx)

![CDM ITSEWU](docs/cdm_itsewu.png)
![PDM ITSEWU](docs/pdm_itsewu.png)

### Inventaris Lengkap Folder `sql/`
Seluruh skrip SQL dirancang idempoten, kompatibel dengan PostgreSQL 15/16+ (Docker, DBeaver, pgAdmin, DataGrip, DBX), dan disusun berurutan:

| File | Isi & Peran dalam Laporan SBD |
| --- | --- |
| [`sql/01_ddl.sql`](sql/01_ddl.sql) | **DDL (11 Tabel 3NF + Constraints + Indexes):** Mendefinisikan 11 tabel dengan `GENERATED ALWAYS AS IDENTITY`, `CHECK` constraints, `UNIQUE` case-insensitive pada email (`LOWER(email)`), partial unique index, foreign key `ON DELETE RESTRICT/CASCADE`, dan pencegahan tumpang tindih periode anggaran. |
| [`sql/02_seed.sql`](sql/02_seed.sql) | **Data Seed Realistis:** 5 pengguna (`senna@its.ac.id`, `samata@its.ac.id`, `rafie@its.ac.id`, `nadia@its.ac.id`, `bima@its.ac.id`), 5 workspace (3 `PERSONAL` + 2 `ORGANISASI`: *Panitia Acara Schematics* & *HMTC Informatika*), kategori aktif & soft-deleted, rincian, limit/RAB, transaksi (`APPROVED`, `PENDING`, `REJECTED`, `VOID`), financial goals, dan 3 periode iuran kas. |
| [`sql/03_views.sql`](sql/03_views.sql) | **3 Database Views:** `v_cashflow_workspace`, `v_status_budget`, dan `v_iuran_belum_lunas` untuk konsistensi agregasi antara SQL murni dan API aplikasi. |
| [`sql/04_queries.sql`](sql/04_queries.sql) | **18 Query Analitik Wajib SBD (`Q1.1–Q3.6`):** Terdiri dari 6 `JOIN`, 6 `GROUP BY / Agregasi`, dan 6 `SUBQUERY / NOT EXISTS`, terbagi merata untuk 3 anggota tim. |
| [`sql/05_tests.sql`](sql/05_tests.sql) | **Suite Pengujian Integritas & Transaksi ACID:** Menguji skenario sukses (transfer limit atomik `BEGIN...COMMIT`, pelunasan iuran 1:1, approval, `VOID`) serta **negative tests** (pelanggaran `UNIQUE` email case-insensitive, nominal negatif, `CHECK` mode anggota, tumpang tindih periode budget, dan `ROLLBACK`). |

### Daftar 11 Tabel (3NF) di `sql/01_ddl.sql`
1. `users` — Data akun pengguna (email unik case-insensitive).
2. `workspaces` — Ruang kerja `PERSONAL` atau `ORGANISASI` (`mode_anggota`, `iuran_aktif`).
3. `workspace_members` — Relasi `M:N` pengguna & ruang kerja beserta peran (`ADMIN` / `MEMBER`).
4. `categories` — Kategori transaksi (`INCOME` / `EXPENSE`) dengan perilaku (`PENGELUARAN` / `SIMPANAN`) dan soft-delete (`aktif`).
5. `details` — Sub-detail / item rincian di bawah kategori (mis. *Kantin ITS*, *Warung Keputih*, *Bensin Motor*).
6. `transactions` — Buku besar transaksi (`INCOME`, `EXPENSE`, `SETORAN`) dengan status (`PENDING`, `APPROVED`, `REJECTED`, `VOID`) dan kolom jejak audit (`created_by`, `approved_by`, `voided_by`).
7. `budgets` — Batas pocket bulanan (Personal) & RAB kegiatan (Organisasi) berbasis rentang tanggal (`tgl_mulai` – `tgl_selesai`).
8. `financial_goals` — Target tabungan jangka panjang (Personal, `ACTIVE` / `COMPLETED`).
9. `goal_contributions` — Riwayat setoran kontribusi per target tabungan.
10. `iuran` — Header tagihan iuran kas organisasi (`OPEN`, `SETTLED`, `CANCELLED`).
11. `iuran_shares` — Status tagihan per anggota (`BELUM` / `LUNAS`) dengan tautan `1:1` (`UNIQUE`) ke `transactions.transaction_id`.

### Daftar 3 Views di `sql/03_views.sql`
- `v_cashflow_workspace` — Rekap `total_income`, `total_expense`, `total_setoran`, `saldo_bersih`, dan jumlah transaksi `APPROVED` per workspace.
- `v_status_budget` — Realisasi, sisa limit, persentase serapan, dan status semantik (`Aman`, `Waspada`, `Over`, `Berjalan`, `Tercapai`) setiap pocket/RAB.
- `v_iuran_belum_lunas` — Daftar piutang / anggota belum lunas beserta deteksi melewati tenggat (`LEWAT_TENGGAT` / `BELUM_JATUH_TEMPO`).

### Pemetaan 18 Query (`sql/04_queries.sql`)
- **Modul 1 — Transaksi & Workspace (`Q1.1–Q1.6`):** Riwayat transaksi lengkap (`JOIN`), daftar anggota organisasi (`JOIN`), arus kas bulanan (`GROUP BY`), rekap transaksi per status (`GROUP BY`), pengeluaran di atas rata-rata (`SUBQUERY`), kategori aktif tanpa transaksi (`NOT EXISTS`).
- **Modul 2 — Pocket, RAB & Rincian (`Q2.1–Q2.6`):** Perbandingan RAB organisasi vs realisasi (`JOIN`), monitoring pocket pribadi (`JOIN`), total limit vs realisasi per perilaku (`GROUP BY`), pengeluaran per sub-detail (`GROUP BY`), anggaran dengan serapan di atas rata-rata (`SUBQUERY`), anggaran tanpa transaksi (`NOT EXISTS`).
- **Modul 3 — Goals & Iuran Organisasi (`Q3.1–Q3.6`):** Peserta iuran belum lunas (`JOIN`), riwayat pelunasan iuran 1:1 (`JOIN`), progres financial goals (`GROUP BY`), performa penagihan iuran (`GROUP BY`), anggota dengan tunggakan di atas rata-rata (`SUBQUERY`), goals aktif tanpa setoran (`NOT EXISTS`).

### Daftar 14 API Routes (`src/app/api/`)
| Endpoint | Method | Fungsi |
| --- | --- | --- |
| `/api/auth/session` | `GET`, `POST`, `DELETE` | Cek sesi, login (email/sandi atau quick demo), logout |
| `/api/auth/register` | `POST` | Registrasi akun + auto-buat workspace `PERSONAL` atomik |
| `/api/workspaces` | `GET`, `POST`, `PATCH` | Daftar ruang kerja, buat organisasi baru, ubah pengaturan organisasi |
| `/api/workspaces/[id]/members` | `GET`, `POST`, `PATCH`, `DELETE` | Kelola anggota organisasi & ubah role `ADMIN`/`MEMBER` |
| `/api/categories` | `GET`, `POST`, `PATCH` | Kelola kategori & toggle aktif/nonaktif (soft-delete) |
| `/api/details` | `POST`, `PATCH` | Kelola sub-detail per kategori |
| `/api/transactions` | `GET`, `POST` | Filter & catat transaksi (`INCOME`/`EXPENSE`/`SETORAN`) |
| `/api/transactions/[id]/status` | `PATCH` | Persetujuan (`APPROVE`/`REJECT`) & pembatalan (`VOID`) dengan audit trail |
| `/api/budgets` | `GET`, `POST`, `PATCH`, `DELETE` | Kelola limit pocket & RAB |
| `/api/budgets/transfer` | `POST` | Geser limit antar-pocket dalam satu transaksi ACID (`BEGIN...COMMIT`) |
| `/api/goals` | `GET`, `POST`, `PATCH` | Kelola target tabungan & catat setoran kontribusi |
| `/api/iuran` | `GET`, `POST`, `PATCH` | Buat tagihan iuran & 1-klik *Tandai Lunas* (auto-catat transaksi kas 1:1) |
| `/api/reports` | `GET` | Agregasi laporan arus kas, bulanan, anomali, & tunggakan |
| `/api/sql-logs` | `GET`, `DELETE` | Log eksekusi raw SQL real-time untuk SQL Inspector |

---

## 4. Panduan Instalasi Cepat (Laptop Baru / Demo)

Untuk panduan demo lengkap dan troubleshooting, baca juga **[`HANDOFF.md`](HANDOFF.md)**.

### Prasyarat
- **Node.js 20+** (`node -v`)
- **Docker Desktop** (`docker --version` & Docker Engine aktif)
- **Git**

### Langkah Setup (5 Menit)
1. **Clone repository:**
   ```bash
   git clone https://github.com/Jejechris/itsewu.git
   cd itsewu
   ```
2. **Salin file environment:**
   ```bash
   # Windows PowerShell
   Copy-Item .env.example .env.local
   # macOS / Linux
   cp .env.example .env.local
   ```
   Pastikan isi `.env.local`:
   ```env
   DATABASE_URL=postgresql://postgres:itsewu_dev_password@localhost:5432/itsewu_db
   ```
3. **Nyalakan PostgreSQL via Docker Compose:**
   ```bash
   docker compose up -d
   ```
4. **Inisialisasi skema, data seed, dan views:**
   ```powershell
   # Windows PowerShell (otomatis jalankan 01_ddl.sql -> 02_seed.sql -> 03_views.sql)
   powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1
   ```
   Atau manual (macOS / Linux / Git Bash):
   ```bash
   cat sql/01_ddl.sql   | docker exec -i itsewu_postgres psql -U postgres -d itsewu_db -v ON_ERROR_STOP=1
   cat sql/02_seed.sql  | docker exec -i itsewu_postgres psql -U postgres -d itsewu_db -v ON_ERROR_STOP=1
   cat sql/03_views.sql | docker exec -i itsewu_postgres psql -U postgres -d itsewu_db -v ON_ERROR_STOP=1
   ```
5. **Install dependensi & jalankan aplikasi:**
   ```bash
   npm install
   npm run dev
   ```
   Buka **`http://localhost:3000`** (atau jalankan `npm run dev -- -p 3002` jika port `3000` sedang dipakai).

---

## 5. Akun Uji Bawaan (Sandi Semua Akun: `demo123`)

| Nama | Email | Peran di Seed |
| --- | --- | --- |
| **Jesen Christofer Sonbai** | `senna@its.ac.id` | Pemilik *Keuangan Pribadi Jesen* (`PERSONAL`), `ADMIN` *Panitia Acara Schematics*, `MEMBER` *HMTC Informatika* |
| **Samata Fauzan Aliyyu Dahlan** | `samata@its.ac.id` | Pemilik *Keuangan Pribadi Samata*, `ADMIN` *HMTC Informatika*, `ADMIN` *Panitia Acara Schematics* |
| **Muhamad Rafie Aditya** | `rafie@its.ac.id` | Pemilik *Keuangan Pribadi Rafie*, `MEMBER` *Panitia Acara Schematics* & *HMTC Informatika* |
| **Nadia Kusuma** | `nadia@its.ac.id` | `MEMBER` *Panitia Acara Schematics* |
| **Bima Pratama** | `bima@its.ac.id` | `MEMBER` *HMTC Informatika* |

> **Reset Data Sebelum Demo:** Jalankan `powershell -ExecutionPolicy Bypass -File scripts\reset-demo.ps1` kapan saja untuk mengembalikan database ke kondisi awal yang bersih dan konsisten.

---

## 6. Dokumen Pendukung
- [`HANDOFF.md`](HANDOFF.md) — Panduan pindah laptop, setup Docker, troubleshooting, & skenario demo 5 menit.
- [`docs/PANDUAN_DATABASE_LOKAL.md`](docs/PANDUAN_DATABASE_LOKAL.md) — Detail koneksi DBeaver / pgAdmin / PostgreSQL lokal.
- [`docs/PEMBAGIAN_MODUL_DAN_ALUR_TIM.md`](docs/PEMBAGIAN_MODUL_DAN_ALUR_TIM.md) — Pembagian modul & alur kerja Kelompok Ada Main.
- [`docs/LOG_ATRIBUSI_AI.md`](docs/LOG_ATRIBUSI_AI.md) — Catatan transparansi & atribusi penggunaan AI.
