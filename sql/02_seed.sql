-- ============================================================================
-- PROYEK AKHIR EF234104 SISTEM BASIS DATA (ITS)
-- Aplikasi : ITSEWU (Pencatatan & Monitoring Keuangan Personal + Organisasi)
-- Kelompok : Ada Main (Jesen, Samata, Rafie)
-- DBMS     : PostgreSQL 15/16+ (Kompatibel DBX, DBeaver, pgAdmin, DataGrip)
-- File     : sql/02_seed.sql
-- Deskripsi: Data uji realistis mencakup:
--            - 5 pengguna, 5 workspace (3 PERSONAL + 2 ORGANISASI)
--            - Kategori/pocket (INCOME, EXPENSE PENGELUARAN, EXPENSE SIMPANAN,
--              kategori tanpa transaksi, dan kategori soft-delete nonaktif)
--            - Rincian (details) dan anggaran (limit personal + RAB organisasi)
--            - Transaksi lengkap: INCOME, EXPENSE, SETORAN dengan status
--              APPROVED, PENDING, REJECTED, dan VOID (beserta jejak audit)
--            - Financial goals (ACTIVE & COMPLETED) dan kontribusinya
--            - 3 iuran organisasi beserta peserta LUNAS (tertaut 1:1) & BELUM
-- Catatan  : Tidak melakukan hardcode ID karena PK memakai GENERATED ALWAYS.
--            Jalankan setelah 01_ddl.sql pada database bersih.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. USERS (5 Pengguna)
-- ============================================================================
INSERT INTO users (nama, email, password_hash) VALUES
    ('Jesen Christofer Sonbai',     'senna@its.ac.id',  '$2b$10$demo_hash_jesen_5025261204'),
    ('Samata Fauzan Aliyyu Dahlan', 'samata@its.ac.id', '$2b$10$demo_hash_samata_5025261198'),
    ('Muhamad Rafie Aditya',        'rafie@its.ac.id',  '$2b$10$demo_hash_rafie_5025261037'),
    ('Nadia Kusuma',                'nadia@its.ac.id',  '$2b$10$demo_hash_nadia_member01'),
    ('Bima Pratama',                'bima@its.ac.id',   '$2b$10$demo_hash_bima_member02');

-- ============================================================================
-- 2. WORKSPACES (3 PERSONAL + 2 ORGANISASI)
-- ============================================================================
INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Keuangan Pribadi Jesen', 'PERSONAL', NULL, FALSE, user_id
FROM users WHERE LOWER(email) = 'senna@its.ac.id';

INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Keuangan Pribadi Samata', 'PERSONAL', NULL, FALSE, user_id
FROM users WHERE LOWER(email) = 'samata@its.ac.id';

INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Keuangan Pribadi Rafie', 'PERSONAL', NULL, FALSE, user_id
FROM users WHERE LOWER(email) = 'rafie@its.ac.id';

INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Panitia Acara Schematics', 'ORGANISASI', 'AJUKAN', TRUE, user_id
FROM users WHERE LOWER(email) = 'senna@its.ac.id';

INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'HMTC Informatika', 'ORGANISASI', 'LIHAT', TRUE, user_id
FROM users WHERE LOWER(email) = 'samata@its.ac.id';

-- ============================================================================
-- 3. WORKSPACE_MEMBERS (Relasi M:N)
-- ============================================================================
-- Pemilik masing-masing workspace PERSONAL menjadi ADMIN
INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT w.workspace_id, w.created_by, 'ADMIN'
FROM workspaces w
WHERE w.tipe = 'PERSONAL';

-- Anggota Panitia Acara Schematics (2 ADMIN + 3 MEMBER)
INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT w.workspace_id, u.user_id, v.role
FROM (VALUES
    ('senna@its.ac.id',  'ADMIN'),
    ('samata@its.ac.id', 'ADMIN'),
    ('rafie@its.ac.id',  'MEMBER'),
    ('nadia@its.ac.id',  'MEMBER'),
    ('bima@its.ac.id',   'MEMBER')
) AS v(email, role)
JOIN workspaces w ON w.nama = 'Panitia Acara Schematics'
JOIN users u ON LOWER(u.email) = v.email;

-- Anggota HMTC Informatika (1 ADMIN + 3 MEMBER)
INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT w.workspace_id, u.user_id, v.role
FROM (VALUES
    ('samata@its.ac.id', 'ADMIN'),
    ('senna@its.ac.id',  'MEMBER'),
    ('rafie@its.ac.id',  'MEMBER'),
    ('bima@its.ac.id',   'MEMBER')
) AS v(email, role)
JOIN workspaces w ON w.nama = 'HMTC Informatika'
JOIN users u ON LOWER(u.email) = v.email;

-- ============================================================================
-- 4. CATEGORIES (Pocket Personal & Pos Kas Organisasi)
-- ============================================================================
-- Kategori untuk Keuangan Pribadi Jesen
INSERT INTO categories (workspace_id, nama, tipe, perilaku, jenis, aktif)
SELECT w.workspace_id, v.nama, v.tipe, v.perilaku, v.jenis, v.aktif
FROM (VALUES
    ('Uang Saku & Beasiswa', 'INCOME',  'PENGELUARAN', 'Pemasukan', TRUE),
    ('Makan',                'EXPENSE', 'PENGELUARAN', 'Primer',    TRUE),
    ('Transportasi',         'EXPENSE', 'PENGELUARAN', 'Primer',    TRUE),
    ('Hiburan & Nongkrong',  'EXPENSE', 'PENGELUARAN', 'Sekunder',  TRUE),
    ('Tabungan Rutin',       'EXPENSE', 'SIMPANAN',    'Tabungan',  TRUE),
    ('Kesehatan',            'EXPENSE', 'PENGELUARAN', 'Primer',    TRUE),
    ('Langganan Lama',       'EXPENSE', 'PENGELUARAN', 'Sekunder',  FALSE)
) AS v(nama, tipe, perilaku, jenis, aktif)
JOIN workspaces w ON w.nama = 'Keuangan Pribadi Jesen';

-- Kategori untuk Panitia Acara Schematics
INSERT INTO categories (workspace_id, nama, tipe, perilaku, jenis, aktif)
SELECT w.workspace_id, v.nama, v.tipe, v.perilaku, v.jenis, v.aktif
FROM (VALUES
    ('Dana Sponsor & Iuran',    'INCOME',  'PENGELUARAN', 'Kas Masuk',   TRUE),
    ('Konsumsi',                'EXPENSE', 'PENGELUARAN', 'Operasional', TRUE),
    ('Perlengkapan & Dekorasi', 'EXPENSE', 'PENGELUARAN', 'Operasional', TRUE),
    ('Publikasi & Dokumentasi', 'EXPENSE', 'PENGELUARAN', 'Media',       TRUE)
) AS v(nama, tipe, perilaku, jenis, aktif)
JOIN workspaces w ON w.nama = 'Panitia Acara Schematics';

-- Kategori untuk HMTC Informatika
INSERT INTO categories (workspace_id, nama, tipe, perilaku, jenis, aktif)
SELECT w.workspace_id, v.nama, v.tipe, v.perilaku, v.jenis, v.aktif
FROM (VALUES
    ('Iuran Kas Himpunan', 'INCOME',  'PENGELUARAN', 'Kas Masuk',     TRUE),
    ('Kegiatan Akademik',  'EXPENSE', 'PENGELUARAN', 'Program Kerja', TRUE)
) AS v(nama, tipe, perilaku, jenis, aktif)
JOIN workspaces w ON w.nama = 'HMTC Informatika';

-- ============================================================================
-- 5. DETAILS (Rincian Kategori)
-- ============================================================================
INSERT INTO details (category_id, nama, aktif)
SELECT c.category_id, v.detail_nama, TRUE
FROM (VALUES
    ('Keuangan Pribadi Jesen',   'Makan',                   'Kantin ITS'),
    ('Keuangan Pribadi Jesen',   'Makan',                   'Warung Keputih'),
    ('Keuangan Pribadi Jesen',   'Makan',                   'Kopi & Camilan'),
    ('Keuangan Pribadi Jesen',   'Transportasi',            'Bensin Motor'),
    ('Keuangan Pribadi Jesen',   'Transportasi',            'Ojek Online'),
    ('Keuangan Pribadi Jesen',   'Hiburan & Nongkrong',     'Bioskop'),
    ('Keuangan Pribadi Jesen',   'Hiburan & Nongkrong',     'Kafe'),
    ('Keuangan Pribadi Jesen',   'Tabungan Rutin',          'Reksa Dana Pasar Uang'),
    ('Panitia Acara Schematics', 'Konsumsi',                'Snack Peserta'),
    ('Panitia Acara Schematics', 'Konsumsi',                'Makan Siang Panitia'),
    ('Panitia Acara Schematics', 'Konsumsi',                'Air Mineral'),
    ('Panitia Acara Schematics', 'Perlengkapan & Dekorasi', 'Banner & Spanduk'),
    ('Panitia Acara Schematics', 'Perlengkapan & Dekorasi', 'Sewa Sound System'),
    ('Panitia Acara Schematics', 'Publikasi & Dokumentasi', 'Sewa Kamera'),
    ('HMTC Informatika',         'Kegiatan Akademik',       'Modul Workshop')
) AS v(ws_nama, cat_nama, detail_nama)
JOIN workspaces w ON w.nama = v.ws_nama
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = v.cat_nama;

-- ============================================================================
-- 6. BUDGETS (Limit Bulanan Personal & RAB Organisasi — November 2026)
-- ============================================================================
INSERT INTO budgets (category_id, nama, tgl_mulai, tgl_selesai, limit_amount, created_by)
SELECT c.category_id, v.budget_nama, v.tgl_mulai::DATE, v.tgl_selesai::DATE, v.limit_amount, u.user_id
FROM (VALUES
    -- Limit Personal Jesen (Nov 2026)
    ('Keuangan Pribadi Jesen',   'Makan',                   'Limit Makan Nov 2026',          '2026-11-01', '2026-11-30', 1000000.00, 'senna@its.ac.id'),
    ('Keuangan Pribadi Jesen',   'Transportasi',            'Limit Transport Nov 2026',      '2026-11-01', '2026-11-30',  400000.00, 'senna@its.ac.id'),
    ('Keuangan Pribadi Jesen',   'Hiburan & Nongkrong',     'Limit Hiburan Nov 2026',        '2026-11-01', '2026-11-30',  300000.00, 'senna@its.ac.id'),
    ('Keuangan Pribadi Jesen',   'Tabungan Rutin',          'Target Simpanan Nov 2026',      '2026-11-01', '2026-11-30',  500000.00, 'senna@its.ac.id'),
    ('Keuangan Pribadi Jesen',   'Kesehatan',               'Limit Kesehatan Nov 2026',      '2026-11-01', '2026-11-30',  250000.00, 'senna@its.ac.id'),
    -- RAB Panitia Acara Schematics (Nov 2026)
    ('Panitia Acara Schematics', 'Konsumsi',                'RAB Konsumsi Seminar Nasional', '2026-11-01', '2026-11-30', 1500000.00, 'senna@its.ac.id'),
    ('Panitia Acara Schematics', 'Perlengkapan & Dekorasi', 'RAB Perlengkapan Seminar',      '2026-11-01', '2026-11-30', 2000000.00, 'samata@its.ac.id'),
    ('Panitia Acara Schematics', 'Publikasi & Dokumentasi', 'RAB Dokumentasi Seminar',       '2026-11-01', '2026-11-30',  600000.00, 'samata@its.ac.id'),
    -- RAB HMTC Informatika (Nov 2026)
    ('HMTC Informatika',         'Kegiatan Akademik',       'RAB Workshop SQL Dasar',        '2026-11-01', '2026-11-30', 1000000.00, 'samata@its.ac.id')
) AS v(ws_nama, cat_nama, budget_nama, tgl_mulai, tgl_selesai, limit_amount, creator_email)
JOIN workspaces w ON w.nama = v.ws_nama
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = v.cat_nama
JOIN users u ON LOWER(u.email) = v.creator_email;

-- ============================================================================
-- 7. TRANSACTIONS — MODE PERSONAL (Jesen: Oktober & November 2026)
-- ============================================================================
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at, voided_by, voided_at
)
SELECT
    c.category_id,
    d.detail_id,
    v.tipe,
    v.amount,
    v.tanggal::DATE,
    v.keterangan,
    v.status,
    u_cre.user_id,
    u_app.user_id,
    v.approved_at::TIMESTAMPTZ,
    u_voi.user_id,
    v.voided_at::TIMESTAMPTZ
FROM (VALUES
    -- Pemasukan Okt & Nov
    ('Uang Saku & Beasiswa', NULL,                    'INCOME',  2500000.00, '2026-10-02', 'Uang saku bulanan Oktober',       'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-10-02 09:00:00+07', NULL,              NULL),
    ('Uang Saku & Beasiswa', NULL,                    'INCOME',  2800000.00, '2026-11-01', 'Uang saku + beasiswa November',   'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-01 08:30:00+07', NULL,              NULL),
    -- Pengeluaran Oktober (untuk tren bulanan)
    ('Makan',                'Kantin ITS',            'EXPENSE',  400000.00, '2026-10-15', 'Makan siang pertengahan Oktober', 'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-10-15 12:30:00+07', NULL,              NULL),
    -- Pengeluaran Makan Nov (Total APPROVED = 850.000 / 1.000.000 = 85% -> Waspada)
    ('Makan',                'Kantin ITS',            'EXPENSE',  350000.00, '2026-11-05', 'Makan kantin minggu 1',           'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-05 13:00:00+07', NULL,              NULL),
    ('Makan',                'Warung Keputih',        'EXPENSE',  300000.00, '2026-11-12', 'Makan malam warung minggu 2',     'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-12 19:20:00+07', NULL,              NULL),
    ('Makan',                'Kopi & Camilan',        'EXPENSE',  200000.00, '2026-11-20', 'Kopi nugas SBD bareng tim',       'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-20 16:10:00+07', NULL,              NULL),
    ('Makan',                'Warung Keputih',        'EXPENSE',  120000.00, '2026-11-21', 'Salah ketik nominal (dibatalkan)','VOID',     'senna@its.ac.id', 'senna@its.ac.id', '2026-11-21 18:00:00+07', 'senna@its.ac.id', '2026-11-21 18:05:00+07'),
    -- Pengeluaran Transportasi Nov (Total APPROVED = 200.000 / 400.000 = 50% -> Aman)
    ('Transportasi',         'Bensin Motor',          'EXPENSE',  120000.00, '2026-11-07', 'Isi bensin pertalite',            'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-07 08:15:00+07', NULL,              NULL),
    ('Transportasi',         'Ojek Online',           'EXPENSE',   80000.00, '2026-11-18', 'Ojek online saat hujan',          'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-18 17:40:00+07', NULL,              NULL),
    -- Pengeluaran Hiburan Nov (Total APPROVED = 380.000 / 300.000 = 126.67% -> Over)
    ('Hiburan & Nongkrong',  'Bioskop',               'EXPENSE',  180000.00, '2026-11-09', 'Nonton bioskop akhir pekan',      'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-09 20:00:00+07', NULL,              NULL),
    ('Hiburan & Nongkrong',  'Kafe',                  'EXPENSE',  200000.00, '2026-11-22', 'Nongkrong habis UTS',             'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-22 21:00:00+07', NULL,              NULL),
    -- Setoran Tabungan Rutin Nov (SIMPANAN: 600.000 / 500.000 = 120% -> Tercapai!)
    ('Tabungan Rutin',       'Reksa Dana Pasar Uang', 'SETORAN',  600000.00, '2026-11-03', 'Setoran rutin reksa dana Nov',    'APPROVED', 'senna@its.ac.id', 'senna@its.ac.id', '2026-11-03 10:00:00+07', NULL,              NULL)
) AS v(cat_nama, detail_nama, tipe, amount, tanggal, keterangan, status, cre_email, app_email, approved_at, voi_email, voided_at)
JOIN workspaces w ON w.nama = 'Keuangan Pribadi Jesen'
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = v.cat_nama
LEFT JOIN details d ON d.category_id = c.category_id AND d.nama = v.detail_nama
JOIN users u_cre ON LOWER(u_cre.email) = v.cre_email
LEFT JOIN users u_app ON LOWER(u_app.email) = v.app_email
LEFT JOIN users u_voi ON LOWER(u_voi.email) = v.voi_email;

-- ============================================================================
-- 8. TRANSACTIONS — MODE ORGANISASI (Panitia Acara & HMTC)
-- ============================================================================
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at, voided_by, voided_at
)
SELECT
    c.category_id,
    d.detail_id,
    v.tipe,
    v.amount,
    v.tanggal::DATE,
    v.keterangan,
    v.status,
    u_cre.user_id,
    u_app.user_id,
    v.approved_at::TIMESTAMPTZ,
    u_voi.user_id,
    v.voided_at::TIMESTAMPTZ
FROM (VALUES
    -- Panitia Acara Schematics: Sponsor & Pengeluaran (APPROVED, PENDING, REJECTED, VOID)
    ('Panitia Acara Schematics', 'Dana Sponsor & Iuran',    NULL,                  'INCOME',  3000000.00, '2026-11-02', 'Dana sponsor utama PT Teknologi',          'APPROVED', 'senna@its.ac.id',  'senna@its.ac.id',  '2026-11-02 10:00:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Konsumsi',                'Snack Peserta',       'EXPENSE',  750000.00, '2026-11-10', 'Pembelian 150 kotak snack seminar',        'APPROVED', 'rafie@its.ac.id',  'samata@its.ac.id', '2026-11-10 11:30:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Konsumsi',                'Makan Siang Panitia', 'EXPENSE',  900000.00, '2026-11-11', 'Nasi kotak panitia & pembicara',           'APPROVED', 'senna@its.ac.id',  'senna@its.ac.id',  '2026-11-11 12:15:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Konsumsi',                'Air Mineral',         'EXPENSE',  150000.00, '2026-11-24', 'Pengajuan tambahan air mineral dus',       'PENDING',  'nadia@its.ac.id',  NULL,               NULL,                     NULL,              NULL),
    ('Panitia Acara Schematics', 'Konsumsi',                'Snack Peserta',       'EXPENSE',  200000.00, '2026-11-14', 'Pengajuan dobel nota snack (ditolak)',     'REJECTED', 'bima@its.ac.id',   'samata@its.ac.id', '2026-11-14 15:00:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Konsumsi',                'Makan Siang Panitia', 'EXPENSE',  300000.00, '2026-11-13', 'Koreksi salah nominal katering (VOID)',    'VOID',     'samata@its.ac.id', 'samata@its.ac.id', '2026-11-13 13:00:00+07', 'senna@its.ac.id', '2026-11-13 14:20:00+07'),
    ('Panitia Acara Schematics', 'Perlengkapan & Dekorasi', 'Banner & Spanduk',    'EXPENSE',  450000.00, '2026-11-08', 'Cetak backdrop panggung 4x3m',             'APPROVED', 'rafie@its.ac.id',  'senna@its.ac.id',  '2026-11-08 16:00:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Perlengkapan & Dekorasi', 'Sewa Sound System',   'EXPENSE',  750000.00, '2026-11-12', 'DP sewa sound system auditorium',          'APPROVED', 'samata@its.ac.id', 'samata@its.ac.id', '2026-11-12 09:45:00+07', NULL,              NULL),
    ('Panitia Acara Schematics', 'Publikasi & Dokumentasi', 'Sewa Kamera',         'EXPENSE',  250000.00, '2026-11-25', 'Pengajuan sewa lensa dokumentasi',         'PENDING',  'rafie@its.ac.id',  NULL,               NULL,                     NULL,              NULL),
    -- HMTC Informatika
    ('HMTC Informatika',         'Kegiatan Akademik',       'Modul Workshop',      'EXPENSE',  450000.00, '2026-11-16', 'Cetak modul workshop SQL PostgreSQL',      'APPROVED', 'samata@its.ac.id', 'samata@its.ac.id', '2026-11-16 10:30:00+07', NULL,              NULL)
) AS v(ws_nama, cat_nama, detail_nama, tipe, amount, tanggal, keterangan, status, cre_email, app_email, approved_at, voi_email, voided_at)
JOIN workspaces w ON w.nama = v.ws_nama
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = v.cat_nama
LEFT JOIN details d ON d.category_id = c.category_id AND d.nama = v.detail_nama
JOIN users u_cre ON LOWER(u_cre.email) = v.cre_email
LEFT JOIN users u_app ON LOWER(u_app.email) = v.app_email
LEFT JOIN users u_voi ON LOWER(u_voi.email) = v.voi_email;

-- ============================================================================
-- 9. FINANCIAL_GOALS & GOAL_CONTRIBUTIONS (Khusus Mode PERSONAL — Jesen)
-- ============================================================================
INSERT INTO financial_goals (workspace_id, nama, target_amount, target_date, status)
SELECT w.workspace_id, v.nama, v.target_amount, v.target_date::DATE, v.status
FROM (VALUES
    ('Beli Laptop Baru',       10000000.00, '2027-06-30', 'ACTIVE'),
    ('Dana Darurat Mahasiswa',  2000000.00, '2026-12-31', 'COMPLETED'),
    ('Liburan Akhir Semester',  1500000.00, '2027-01-20', 'ACTIVE')
) AS v(nama, target_amount, target_date, status)
JOIN workspaces w ON w.nama = 'Keuangan Pribadi Jesen';

INSERT INTO goal_contributions (goal_id, amount, tanggal, keterangan)
SELECT g.goal_id, v.amount, v.tanggal::DATE, v.keterangan
FROM (VALUES
    ('Beli Laptop Baru',       1500000.00, '2026-11-02', 'Sisihkan beasiswa awal bulan'),
    ('Beli Laptop Baru',       1000000.00, '2026-11-19', 'Bonus proyek desain kecil'),
    ('Dana Darurat Mahasiswa', 1200000.00, '2026-10-03', 'Setoran tahap 1 dana darurat'),
    ('Dana Darurat Mahasiswa',  800000.00, '2026-10-25', 'Pelunasan target dana darurat'),
    -- Sengaja > 30 hari lalu agar muncul di subquery "goal ACTIVE tanpa kontribusi 30 hari"
    ('Liburan Akhir Semester',  300000.00, '2026-09-15', 'Setoran awal liburan semester')
) AS v(goal_nama, amount, tanggal, keterangan)
JOIN workspaces w ON w.nama = 'Keuangan Pribadi Jesen'
JOIN financial_goals g ON g.workspace_id = w.workspace_id AND g.nama = v.goal_nama;

-- ============================================================================
-- 10. IURAN & IURAN_SHARES (Khusus Mode ORGANISASI + Pelunasan Tertaut 1:1)
-- ============================================================================
INSERT INTO iuran (category_id, nama, amount_per_member, tenggat, status, created_by)
SELECT c.category_id, v.iuran_nama, v.amount_per_member, v.tenggat::DATE, 'OPEN', u.user_id
FROM (VALUES
    ('Panitia Acara Schematics', 'Dana Sponsor & Iuran', 'Iuran Kas Panitia Nov 2026', 100000.00, '2026-12-05', 'senna@its.ac.id'),
    ('Panitia Acara Schematics', 'Dana Sponsor & Iuran', 'Iuran Seragam Panitia',      150000.00, '2026-12-10', 'samata@its.ac.id'),
    ('HMTC Informatika',         'Iuran Kas Himpunan',   'Iuran Kas HMTC Nov 2026',     50000.00, '2026-12-03', 'samata@its.ac.id')
) AS v(ws_nama, cat_nama, iuran_nama, amount_per_member, tenggat, creator_email)
JOIN workspaces w ON w.nama = v.ws_nama
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = v.cat_nama
JOIN users u ON LOWER(u.email) = v.creator_email;

-- Buat transaksi INCOME APPROVED untuk peserta yang sudah LUNAS (sumber tanggal lunas & admin penanda)
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at
)
SELECT
    i.category_id,
    NULL,
    'INCOME',
    i.amount_per_member,
    v.tgl_lunas::DATE,
    'Pelunasan ' || i.nama || ' - ' || u_peserta.nama,
    'APPROVED',
    u_admin.user_id,
    u_admin.user_id,
    (v.tgl_lunas || ' 10:00:00+07')::TIMESTAMPTZ
FROM (VALUES
    ('Iuran Kas Panitia Nov 2026', 'senna@its.ac.id',  'senna@its.ac.id',  '2026-11-05'),
    ('Iuran Kas Panitia Nov 2026', 'samata@its.ac.id', 'senna@its.ac.id',  '2026-11-06'),
    ('Iuran Kas Panitia Nov 2026', 'rafie@its.ac.id',  'samata@its.ac.id', '2026-11-08'),
    ('Iuran Seragam Panitia',      'senna@its.ac.id',  'samata@its.ac.id', '2026-11-15'),
    ('Iuran Kas HMTC Nov 2026',    'samata@its.ac.id', 'samata@its.ac.id', '2026-11-04'),
    ('Iuran Kas HMTC Nov 2026',    'senna@its.ac.id',  'samata@its.ac.id', '2026-11-09')
) AS v(iuran_nama, peserta_email, admin_email, tgl_lunas)
JOIN iuran i ON i.nama = v.iuran_nama
JOIN users u_peserta ON LOWER(u_peserta.email) = v.peserta_email
JOIN users u_admin ON LOWER(u_admin.email) = v.admin_email;

-- Masukkan peserta LUNAS ke iuran_shares dengan tautan transaction_id 1:1
INSERT INTO iuran_shares (iuran_id, user_id, status, transaction_id)
SELECT
    i.iuran_id,
    u_peserta.user_id,
    'LUNAS',
    t.transaction_id
FROM (VALUES
    ('Iuran Kas Panitia Nov 2026', 'senna@its.ac.id'),
    ('Iuran Kas Panitia Nov 2026', 'samata@its.ac.id'),
    ('Iuran Kas Panitia Nov 2026', 'rafie@its.ac.id'),
    ('Iuran Seragam Panitia',      'senna@its.ac.id'),
    ('Iuran Kas HMTC Nov 2026',    'samata@its.ac.id'),
    ('Iuran Kas HMTC Nov 2026',    'senna@its.ac.id')
) AS v(iuran_nama, peserta_email)
JOIN iuran i ON i.nama = v.iuran_nama
JOIN users u_peserta ON LOWER(u_peserta.email) = v.peserta_email
JOIN transactions t
  ON t.category_id = i.category_id
 AND t.keterangan = 'Pelunasan ' || i.nama || ' - ' || u_peserta.nama;

-- Masukkan peserta BELUM LUNAS ke iuran_shares (transaction_id IS NULL)
INSERT INTO iuran_shares (iuran_id, user_id, status, transaction_id)
SELECT i.iuran_id, u.user_id, 'BELUM', NULL
FROM (VALUES
    ('Iuran Kas Panitia Nov 2026', 'nadia@its.ac.id'),
    ('Iuran Kas Panitia Nov 2026', 'bima@its.ac.id'),
    ('Iuran Seragam Panitia',      'samata@its.ac.id'),
    ('Iuran Seragam Panitia',      'rafie@its.ac.id'),
    ('Iuran Seragam Panitia',      'nadia@its.ac.id'),
    ('Iuran Seragam Panitia',      'bima@its.ac.id'),
    ('Iuran Kas HMTC Nov 2026',    'rafie@its.ac.id'),
    ('Iuran Kas HMTC Nov 2026',    'bima@its.ac.id')
) AS v(iuran_nama, peserta_email)
JOIN iuran i ON i.nama = v.iuran_nama
JOIN users u ON LOWER(u.email) = v.peserta_email;

COMMIT;
