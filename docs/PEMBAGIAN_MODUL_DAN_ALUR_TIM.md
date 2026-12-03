# Panduan Pembagian Modul & Aturan Kerja Tim — ITSEWU (Mode Pemula Bersih)

- **Aplikasi:** ITSEWU (Sistem Pencatatan & Monitoring Keuangan Personal + Organisasi)
- **Tim:** Senna, Ali, Rafie (3 Mahasiswa Semester 1 — EF234104 Sistem Basis Data, ITS)
- **DBMS:** PostgreSQL (11 Tabel Utama — Murni 3NF)
- **Pemilik Tunggal File DDL (`sql/01_ddl.sql`):** **Senna**
- **Prinsip Mode Pemula Bersih:**
  - Sesuai panduan resmi PDF (Slide 4 kartu `05 Pemrograman basis data` abu-abu & Slide 8 tanpa kuota trigger/procedure/function), tim **tidak memaksakan PL/pgSQL rumit (`TRIGGER`, `PROCEDURE`, `FUNCTION`)**.
  - Kekuatan proyek ditekankan pada hal yang bobotnya paling besar di rubrik: **analisis & aturan bisnis (20%)**, **ERD/CDM, PDM & normalisasi 3NF (30%)**, **DDL + constraint + 3 `VIEW` sederhana + 18 query analitik + transaksi `BEGIN/COMMIT/ROLLBACK` (30%)**, **pengujian rapi (10%)**, dan **penguasaan penuh seluruh anggota saat Q&A (10%)**.
  - Aturan lintas tabel (seperti cek peran `MEMBER`, kecocokan tipe kategori, anti-overlap tanggal anggaran, pelunasan iuran atomik, dan status `COMPLETED`/`SETTLED`) ditegakkan melalui **transaksi SQL standar (`BEGIN ... COMMIT / ROLLBACK`) dan validasi pada lapisan aplikasi**.
- **Kuota Wajib Per Anggota (Slide 8 & 10 PDF):**
  - **2 query `JOIN`** + **2 query agregasi / `GROUP BY`** + **2 *subquery*** = **6 query per anggota** (**18 query total**).
  - **1 `VIEW` sederhana** per anggota (total **3 `VIEW`** yang mudah dibaca dan dijelaskan).
  - **≥ 2 skenario uji penolakan *constraint*** + penguasaan **1 skenario transaksi `BEGIN ... COMMIT / ROLLBACK`**.

---

## 1. Struktur Folder Bersama (`itsewu-fp-sbd/`)

```text
itsewu-fp-sbd/
├── docs/
│   ├── PEMBAGIAN_MODUL_DAN_ALUR_TIM.md
│   └── LOG_ATRIBUSI_AI.md
├── sql/
│   ├── 01_ddl.sql          # Pemilik tunggal: Senna (11 tabel murni 3NF + constraint & indeks)
│   ├── 02_seed.sql         # Data uji realistis (Personal + Organisasi, tanpa hardcode ID)
│   ├── 03_views.sql        # 3 VIEW sederhana berbasis SELECT/JOIN/GROUP BY (1 per anggota)
│   ├── 04_queries.sql      # 18 query analitik bermakna (6 per anggota: 2 JOIN, 2 GROUP BY, 2 subquery)
│   └── 05_tests.sql        # Uji CRUD, uji penolakan constraint (input salah), & uji COMMIT/ROLLBACK
└── app/                    # Tech stack menyusul (Next.js + pg ATAU Streamlit/Flask + psycopg2)
```

---

## 2. Pembagian 3 Modul (3 `VIEW` Sederhana + 18 Query Wajib + Uji Transaksi)

### Modul 1 — Inti, Workspace, Transaksi & Audit Approval *(Senna — Pemilik Tunggal DDL)*
- **Tabel Fokus:** `users`, `workspaces`, `workspace_members`, `categories`, `details`, `transactions`
- **VIEW Sederhana (1):**
  - `v_cashflow_workspace` — ringkasan total pemasukan (`INCOME`), pengeluaran (`EXPENSE`), dan setoran (`SETORAN`) berstatus `APPROVED` per workspace (`BR-04`).
- **Jatah Query Wajib (6 Query):**
  - **2 `JOIN`:**
    1. Riwayat transaksi lengkap dengan nama workspace, kategori, rincian (`LEFT JOIN`), pencatat, dan penyetuju.
    2. Daftar anggota workspace organisasi beserta peran dan jumlah transaksi yang diajukan.
  - **2 `GROUP BY`:**
    3. Total pemasukan, pengeluaran, dan setoran per bulan per workspace (`status = 'APPROVED'`).
    4. Jumlah transaksi per status (`PENDING`, `APPROVED`, `REJECTED`, `VOID`) pada workspace organisasi.
  - **2 *Subquery*:**
    5. Transaksi `EXPENSE` dengan nominal di atas rata-rata pengeluaran pada workspace yang sama.
    6. Kategori aktif yang belum memiliki satu pun transaksi pada bulan berjalan (`NOT EXISTS`).
- **Skenario Uji & Transaksi (`05_tests.sql`):**
  - Uji penolakan *constraint*: `ORGANIZATION` dengan `mode_anggota = NULL`, `transactions` dengan `amount <= 0`, `detail_id` salah kategori (Composite FK), serta `status = 'VOID'` tanpa `voided_by`/`voided_at`.
  - Uji transaksi `BEGIN ... COMMIT / ROLLBACK`: registrasi akun baru yang sekaligus membuat 1 workspace `PERSONAL` dan baris `workspace_members` (`ADMIN`) secara atomik (`BR-93`).

### Modul 2 — Anggaran (Limit Personal & RAB Organisasi) *(Ali atau Rafie)*
- **Tabel Fokus:** `budgets`, `categories`, `details` *(membaca `transactions`)*
- **VIEW Sederhana (1):**
  - `v_status_budget` — `JOIN` antara `budgets`, `categories`, dan agregasi `transactions` (`APPROVED`) untuk menampilkan `limit_amount`, realisasi, sisa limit, persentase serapan, dan status real-time: `Aman`/`Waspada`/`Over-Budget` untuk `PENGELUARAN`, serta **`Tercapai`/`Berjalan`** untuk `SIMPANAN` (`BR-33`, `BR-34`, `BR-40`).
- **Jatah Query Wajib (6 Query):**
  - **2 `JOIN`:**
    1. Perbandingan RAB vs realisasi per kategori dan rincian pada workspace organisasi.
    2. Daftar seluruh pocket personal beserta `limit_amount` bulan berjalan, realisasi, dan sisa limitnya.
  - **2 `GROUP BY`:**
    3. Total `limit_amount` vs total realisasi dikelompokkan berdasarkan label `jenis` pocket (Primer, Sekunder, Tabungan).
    4. Total pengeluaran per rincian (`details`) pada kategori dengan serapan tertinggi.
  - **2 *Subquery*:**
    5. Kategori/pocket dengan persentase serapan anggaran di atas rata-rata serapan seluruh kategori di workspace yang sama.
    6. Daftar anggaran (`budgets`) yang belum memiliki satu pun transaksi `APPROVED` selama rentang periodenya (`NOT EXISTS`).
- **Skenario Uji & Transaksi (`05_tests.sql`):**
  - Uji penolakan *constraint*: `budgets` dengan `tgl_selesai < tgl_mulai`, `limit_amount <= 0`, duplikat periode `(category_id, tgl_mulai, tgl_selesai)`, dan `categories` bertipe `INCOME` dengan perilaku `SIMPANAN`.
  - Uji query validasi aplikasi: pengecekan rentang tanggal tumpang tindih (*anti-overlap*) sebelum `INSERT`/`UPDATE` anggaran (`BR-32`).

### Modul 3 — Goals Personal & Iuran Organisasi *(Rafie atau Ali)*
- **Tabel Fokus:** `financial_goals`, `goal_contributions`, `iuran`, `iuran_shares` *(menulis `INCOME` ke `transactions`)*
- **VIEW Sederhana (1):**
  - `v_iuran_belum_lunas` — daftar peserta berstatus `BELUM` pada iuran berstatus `OPEN`, lengkap dengan nama organisasi, nama iuran, `amount_per_member`, dan tenggat (`BR-70`).
- **Jatah Query Wajib (6 Query):**
  - **2 `JOIN`:**
    1. Daftar peserta iuran yang belum lunas lengkap dengan nama organisasi, nama iuran, nominal, dan tenggat.
    2. Riwayat pelunasan iuran lengkap dengan tanggal bayar (`transactions.tanggal`) dan nama admin penanda lunas (`transactions.created_by`) yang diturunkan melalui `JOIN transactions` (Opsi 1A murni 3NF).
  - **2 `GROUP BY`:**
    3. Rekap total kontribusi, frekuensi setoran, dan persentase progres tiap `financial_goals`.
    4. Rekap tiap iuran: jumlah peserta lunas, belum lunas, total dana terkumpul, dan total piutang tersisa.
  - **2 *Subquery*:**
    5. Anggota organisasi dengan total tunggakan iuran di atas rata-rata tunggakan anggota lainnya.
    6. Daftar `financial_goals` berstatus `ACTIVE` yang belum menerima kontribusi dalam 30 hari terakhir (`NOT EXISTS`).
- **Skenario Uji & Transaksi (`05_tests.sql`):**
  - Uji penolakan *constraint*: `iuran_shares` dengan `status = 'LUNAS'` tetapi `transaction_id IS NULL`, `financial_goals` dengan `target_amount <= 0`, dan `ON DELETE RESTRICT` saat mencoba menghapus kategori/iuran yang sudah dipakai.
  - Uji transaksi `BEGIN ... COMMIT / ROLLBACK`: pelunasan iuran atomik (`INSERT` transaksi `INCOME` `APPROVED` → `UPDATE iuran_shares` jadi `LUNAS` dengan `transaction_id` → simulasi `ROLLBACK` bila gagal di tengah agar data tetap konsisten, `BR-73`, `BR-92`).

---

## 3. Strategi Bertingkat (Tier 1–3) & Timeline ~2 Minggu

| Fase | Hari | Target Utama | Definisi Selesai |
| :--- | :---: | :--- | :--- |
| **Minggu 1 — DB & Laporan 1–3** | **Hari 1–2** | Tes & bekukan `01_ddl.sql` (2× run di DB kosong), selesaikan BAB 3 (CDM/PDM & bukti 1NF→3NF) | DDL beku & bersih; BAB 1–3 siap. |
| | **Hari 3–4** | Buat & tes `02_seed.sql` + `03_views.sql` (3 `VIEW` sederhana) | Data seed realistis & 3 `VIEW` berjalan bersih. |
| | **Hari 5–6** | Jalankan `04_queries.sql` (18 query) + `05_tests.sql` (CRUD, uji constraint & `COMMIT`/`ROLLBACK`) | Bukti uji (screenshot/log) tersimpan untuk BAB 5. |
| | **Hari 7** | Kunci pilihan Tech Stack UI + bangun koneksi raw SQL PostgreSQL | Koneksi DB berjalan mulus. |
| **Minggu 2 — App, Laporan 4–6 & Demo** | **Hari 8–10** | **Tier 1 Aplikasi (WAJIB):** CRUD Master, Transaksi & Approval, Budget/RAB, Filter, Laporan | Alur inti end-to-end jalan (**Cut Line**). |
| | **Hari 11** | **Tier 2 (Goals)** & **Tier 3 (Iuran)** di aplikasi | Terintegrasi (atau dicatat pengembangan lanjutan jika belum selesai). |
| | **Hari 12–13** | Tulis BAB 4–6, lengkapi Log Atribusi AI, ekspor PDF & buat slide 5 menit | Laporan PDF & slide final. |
| | **Hari 14** | Gladi resik demo 10 menit + latihan *live query* & Q&A untuk Senna, Ali, Rafie | Semua anggota jalankan skrip dari nol minimal sekali & siap ditanya. |
