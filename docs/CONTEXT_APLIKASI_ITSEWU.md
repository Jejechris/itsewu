# Konteks Lengkap Aplikasi ITSEWU (Untuk Konsultasi & Redesign UI/UX)

## 1. Identitas Proyek & Batasan Akademik
- **Nama Aplikasi:** ITSEWU (Sistem Pencatatan & Monitoring Keuangan Terpadu)
- **Konteks:** Proyek Akhir Mata Kuliah **EF234104 Sistem Basis Data — ITS** (Kelompok Ada Main: Jesen, Samata, Rafie — 3 Mahasiswa Semester 1).
- **DBMS:** PostgreSQL 16 (lokal via Docker `docker-compose.yml`, dual-ready untuk Supabase).
- **Tech Stack Web:** Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + `pg` (**100% raw SQL tanpa ORM** — tidak memakai Prisma/Drizzle).
- **Aturan Bisnis Prinsipal:** Aplikasi **hanya mencatat & memantau** (bukan bank/e-wallet; tidak memegang uang riil, tidak ada saldo rekening bank, tidak ada transfer antar rekening, tidak ada payment gateway, tidak ada tag lintas kategori, tidak ada split-bill personal, tidak ada fitur viewer read-only).

---

## 2. Konsep Inti: Unified Workspace (2 Mode dalam 1 Skema)
Satu pengguna dapat memiliki tepat **1 workspace `PERSONAL`** (dibuat otomatis saat registrasi) dan bergabung/membuat banyak **workspace `ORGANISASI`** (seperti himpunan, BEM, UKM, kepanitiaan).

### A. Mode `PERSONAL` (Keuangan Pribadi)
- **Pengelola:** 1 pemilik (`ADMIN`).
- **Pocket & Rincian:** Kategori `EXPENSE` berfungsi sebagai **Pocket** (misal: *Makan*, *Transportasi*, *Hiburan*, *Tabungan Rutin*) dengan rincian opsional (*Kantin ITS*, *Warung Keputih*, dll.) dan 2 perilaku:
  - `PENGELUARAN` (mencatat transaksi `EXPENSE`) → status anggaran: **Aman (<80%)**, **Waspada (80–100%)**, **Over (>100%, tidak memblokir pencatatan)**.
  - `SIMPANAN` (mencatat transaksi `SETORAN` rutin) → status anggaran: **Berjalan (<100%)**, **Tercapai (≥100%, bukan Over merah)**.
- **Limit Bulanan & Geser Limit:** Pemilik memasang batas bulanan per pocket (anti-overlap tanggal) dan dapat **menggeser sebagian limit antar pocket** secara atomik (`BEGIN ... COMMIT / ROLLBACK`), dengan syarat limit asal tidak boleh menjadi lebih kecil dari realisasi yang sudah terpakai.
- **Financial Goals (Target Jangka Panjang):** Terpisah dari pocket & tabel `transactions` (mis. *Beli Laptop Baru*, *Dana Darurat*). Kontribusi dicatat di `goal_contributions`; saat akumulasi ≥ target, status otomatis menjadi `COMPLETED`.
- **Transaksi:** Langsung sah (`APPROVED`); kesalahan dikoreksi dengan `VOID` (tidak dihapus fisik).

### B. Mode `ORGANISASI` (Kas Bersama & RAB)
- **Peran & Mode Anggota:**
  - `ADMIN` (Ketua/Bendahara/BPH): akses penuh — kelola pos kas, rincian, RAB, anggota, menyetujui/menolak/VOID transaksi, dan kelola iuran.
  - `MEMBER`: bergantung pengaturan `mode_anggota`:
    - `LIHAT` → hanya membaca laporan & transaksi.
    - `AJUKAN` → boleh mengajukan transaksi baru (status awal `PENDING`) hingga di-`APPROVED` atau di-`REJECTED` oleh `ADMIN`.
- **RAB Organisasi:** Anggaran per pos kas dengan rentang tanggal bebas (per kegiatan atau periode kepengurusan), anti-overlap, dibandingkan real-time dengan transaksi `APPROVED` saja (`PENDING`/`REJECTED`/`VOID` tidak ikut dihitung).
- **Jejak Audit Lengkap:** Setiap transaksi mencatat `created_by`/`created_at`, `approved_by`/`approved_at`, serta `voided_by`/`voided_at`.
- **Iuran Kas Anggota (Opsional via sakelar `iuran_aktif`):**
  - Admin membuat tagihan iuran (nominal per anggota + tenggat) pada kategori `INCOME` dan memilih peserta.
  - Saat peserta membayar, Admin menandai `LUNAS` secara atomik (`BEGIN ... COMMIT`): sistem otomatis membuat transaksi `INCOME` `APPROVED` dan menautkannya 1:1 via `iuran_shares.transaction_id` (tanggal lunas & admin penanda diturunkan lewat `JOIN transactions` — murni 3NF). Saat semua peserta lunas, status iuran otomatis menjadi `SETTLED`. Transaksi tertaut iuran dilarang di-`VOID`.

---

## 3. Skema Basis Data PostgreSQL (11 Tabel Murni 3NF + 3 VIEW)
- **Tier 1 (7 Tabel Inti):** `users`, `workspaces`, `workspace_members` (M:N), `categories`, `details`, `transactions` (tanpa `workspace_id`, pakai Composite FK `(category_id, detail_id)`), `budgets` (tanpa `workspace_id`).
- **Tier 2 (2 Tabel Goals):** `financial_goals`, `goal_contributions`.
- **Tier 3 (2 Tabel Iuran):** `iuran` (tanpa `workspace_id`), `iuran_shares` (M:N, tautan 1:1 `transaction_id`).
- **3 VIEW Real-Time:** `v_cashflow_workspace`, `v_status_budget`, `v_iuran_belum_lunas`.
- **Integritas:** Email unik *case-insensitive*, `ON DELETE RESTRICT` di seluruh 19 FK (penghapusan kategori terpakai ditolak → pakai *soft delete* `aktif = FALSE`).

---

## 4. Daftar Endpoint API (14 Route Raw SQL — Jangan Diubah Kontraknya)
1. `GET/POST/DELETE /api/auth/session` — cek sesi, login (`LOWER(email)`), demo quick-switch, logout.
2. `POST /api/auth/register` — transaksi atomik buat user + workspace PERSONAL + ADMIN.
3. `POST/PATCH /api/workspaces` — buat workspace ORGANISASI & ubah `mode_anggota`/`iuran_aktif`.
4. `GET/POST/DELETE /api/workspaces/[id]/members` — kelola anggota & peran organisasi.
5. `GET/POST/PATCH/DELETE /api/categories` — CRUD & soft-delete kategori/pocket.
6. `POST/PATCH/DELETE /api/details` — CRUD rincian di bawah kategori.
7. `GET/POST/PATCH/DELETE /api/budgets` — baca `v_status_budget` & CRUD limit/RAB (anti-overlap).
8. `POST /api/budgets/transfer` — transaksi atomik geser limit antar pocket.
9. `GET/POST /api/transactions` — filter dinamis + catat transaksi baru.
10. `PATCH /api/transactions/[id]/status` — `APPROVE`, `REJECT`, `VOID`.
11. `GET/POST /api/goals` — daftar & buat financial goals + setor kontribusi atomik.
12. `GET/POST/PATCH /api/iuran` — daftar & buat iuran + pelunasan atomik (`Tandai LUNAS`).
13. `GET /api/reports` — analitik `v_cashflow_workspace`, `GROUP BY` bulanan & status, *subquery* pengeluaran di atas rata-rata, `NOT EXISTS` kategori belum terpakai, dan `v_iuran_belum_lunas`.
14. `GET/DELETE /api/sql-logs` — feed live query SQL untuk drawer **SQL Inspector** (khusus demo SBD).

---

## 5. Arahan Konsultasi UI/UX yang Diinginkan
- **Target Kualitas:** Terlihat seperti produk keuangan sungguhan yang matang, berkarakter, bersih, modern, dan enak dipakai harian (bukan template dashboard generik / "AI slop").
- **Wajib:**
  - **100% Mobile Responsive** (nyaman di layar HP `390px` maupun desktop `1280px+`, tanpa horizontal overflow).
  - **Tanpa embel-embel AI** (tidak ada ikon sparkles, tidak ada gradasi ungu/rainbow klise, tidak ada teks pemasaran generik).
  - Mempertahankan seluruh 14 API endpoint & fitur di atas, termasuk tombol **Masuk Cepat Akun Uji** dan akses **SQL Inspector** yang tidak mengganggu estetika harian (hanya dibuka saat demo).
  - Menggunakan stack yang sudah ada (Next.js 15 App Router, React 19, Tailwind CSS v4).
