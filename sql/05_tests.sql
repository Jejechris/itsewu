-- ============================================================================
-- PROYEK AKHIR EF234104 SISTEM BASIS DATA (ITS)
-- Aplikasi : ITSEWU (Pencatatan & Monitoring Keuangan Personal + Organisasi)
-- Kelompok : Ada Main (Jesen, Samata, Rafie)
-- DBMS     : PostgreSQL 15/16+ (Kompatibel DBX, DBeaver, pgAdmin, DataGrip)
-- File     : sql/05_tests.sql (Skenario Pengujian Bab 5 — Slide 10 PDF)
-- Deskripsi: Mencakup seluruh aspek pengujian resmi:
--            - BAGIAN A : Pengujian CRUD (Create, Read, Update, Delete)
--            - BAGIAN B : Pengujian Transaksi Konsistensi (COMMIT & ROLLBACK)
--                         + Query Validasi Anti-Overlap Anggaran
--            - BAGIAN C : 9 Pengujian Penolakan Constraint (Input Salah -> ERROR)
--
-- CARA MENJALANKAN DI DBX:
--   - BAGIAN A & BAGIAN B aman dijalankan langsung (semua statement valid).
--   - BAGIAN C berisi uji NEGATIF yang SENGAJA menghasilkan ERROR PostgreSQL.
--     Blok/sorot dan jalankan SATU PER SATU tiap blok C1..C9 di DBX agar
--     kamu bisa melihat dan men-screenshot pesan error constraint untuk Bab 5!
-- ============================================================================


-- ============================================================================
-- BAGIAN A — PENGUJIAN CRUD (Create, Read, Update, Delete)
-- ============================================================================

-- A1. CREATE: Tambah kategori baru pada Keuangan Pribadi Jesen
INSERT INTO categories (workspace_id, nama, tipe, perilaku, jenis, aktif)
SELECT workspace_id, 'Buku & Alat Tulis', 'EXPENSE', 'PENGELUARAN', 'Pendidikan', TRUE
FROM workspaces
WHERE nama = 'Keuangan Pribadi Jesen';

-- A2. READ: Verifikasi kategori baru tersimpan
SELECT category_id, nama, tipe, perilaku, jenis, aktif
FROM categories
WHERE nama = 'Buku & Alat Tulis';

-- A3. UPDATE: Ubah nama & jenis kategori
UPDATE categories
SET nama = 'Buku Kuliah & ATK',
    jenis = 'Akademik'
WHERE nama = 'Buku & Alat Tulis';

SELECT category_id, nama, tipe, perilaku, jenis, aktif
FROM categories
WHERE nama = 'Buku Kuliah & ATK';

-- A4. DELETE: Hapus kategori uji yang belum pernah dipakai transaksi (berhasil)
DELETE FROM categories
WHERE nama = 'Buku Kuliah & ATK';

-- Verifikasi sudah terhapus (harus 0 baris)
SELECT * FROM categories WHERE nama = 'Buku Kuliah & ATK';


-- ============================================================================
-- BAGIAN B — PENGUJIAN TRANSAKSI KONSISTENSI (BEGIN / COMMIT / ROLLBACK)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- B1. TRANSAKSI COMMIT — Geser Limit Antar Pocket pada Mode Personal (Bab 2.4)
-- Memindahkan Rp50.000 dari limit Transportasi ke limit Hiburan & Nongkrong.
-- ----------------------------------------------------------------------------
-- Cek kondisi SEBELUM geser limit:
SELECT c.nama AS pocket, b.limit_amount
FROM budgets b
JOIN categories c ON c.category_id = b.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE w.nama = 'Keuangan Pribadi Jesen'
  AND c.nama IN ('Transportasi', 'Hiburan & Nongkrong')
ORDER BY c.nama;

BEGIN;
    UPDATE budgets b
    SET limit_amount = limit_amount - 50000
    FROM categories c
    JOIN workspaces w ON w.workspace_id = c.workspace_id
    WHERE b.category_id = c.category_id
      AND w.nama = 'Keuangan Pribadi Jesen'
      AND c.nama = 'Transportasi';

    UPDATE budgets b
    SET limit_amount = limit_amount + 50000
    FROM categories c
    JOIN workspaces w ON w.workspace_id = c.workspace_id
    WHERE b.category_id = c.category_id
      AND w.nama = 'Keuangan Pribadi Jesen'
      AND c.nama = 'Hiburan & Nongkrong';
COMMIT;

-- Cek kondisi SESUDAH COMMIT (Transportasi 350.000, Hiburan 350.000, total tetap 700.000):
SELECT c.nama AS pocket, b.limit_amount
FROM budgets b
JOIN categories c ON c.category_id = b.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE w.nama = 'Keuangan Pribadi Jesen'
  AND c.nama IN ('Transportasi', 'Hiburan & Nongkrong')
ORDER BY c.nama;

-- ----------------------------------------------------------------------------
-- B2. TRANSAKSI ROLLBACK — Simulasi Pembatalan di Tengah Pelunasan Iuran
-- Membuktikan bila proses gagal di tengah, tidak ada transaksi kas menggantung
-- dan status tagihan Nadia tetap BELUM.
-- ----------------------------------------------------------------------------
BEGIN;
    INSERT INTO transactions (
        category_id, detail_id, tipe, amount, tanggal, keterangan,
        status, created_by, approved_by, approved_at
    )
    SELECT
        i.category_id, NULL, 'INCOME', i.amount_per_member, DATE '2026-11-30',
        'Simulasi ROLLBACK Pelunasan Nadia', 'APPROVED', u.user_id, u.user_id, NOW()
    FROM iuran i
    JOIN users u ON LOWER(u.email) = 'senna@its.ac.id'
    WHERE i.nama = 'Iuran Kas Panitia Nov 2026';

    -- Simulasi terjadi error pada langkah kedua -> seluruh transaksi dibatalkan:
ROLLBACK;

-- Verifikasi pasca ROLLBACK (harus 0 baris untuk simulasi & status Nadia tetap BELUM):
SELECT * FROM transactions WHERE keterangan = 'Simulasi ROLLBACK Pelunasan Nadia';

SELECT i.nama AS nama_iuran, u.nama AS peserta, ishare.status, ishare.transaction_id
FROM iuran_shares ishare
JOIN iuran i ON i.iuran_id = ishare.iuran_id
JOIN users u ON u.user_id = ishare.user_id
WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
  AND LOWER(u.email) = 'nadia@its.ac.id';

-- ----------------------------------------------------------------------------
-- B3. TRANSAKSI COMMIT — Pelunasan Iuran Atomik (INSERT INCOME + UPDATE LUNAS)
-- Menandai Nadia LUNAS pada Iuran Kas Panitia Nov 2026 dalam 1 transaksi atomik.
-- ----------------------------------------------------------------------------
BEGIN;
    WITH trx_baru AS (
        INSERT INTO transactions (
            category_id, detail_id, tipe, amount, tanggal, keterangan,
            status, created_by, approved_by, approved_at
        )
        SELECT
            i.category_id, NULL, 'INCOME', i.amount_per_member, DATE '2026-11-30',
            'Pelunasan Iuran Kas Panitia Nov 2026 - Nadia Kusuma',
            'APPROVED', u_admin.user_id, u_admin.user_id, NOW()
        FROM iuran i
        JOIN users u_admin ON LOWER(u_admin.email) = 'senna@its.ac.id'
        WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
        RETURNING transaction_id
    )
    UPDATE iuran_shares ishare
    SET status = 'LUNAS',
        transaction_id = (SELECT transaction_id FROM trx_baru)
    FROM iuran i, users u
    WHERE ishare.iuran_id = i.iuran_id
      AND ishare.user_id = u.user_id
      AND i.nama = 'Iuran Kas Panitia Nov 2026'
      AND LOWER(u.email) = 'nadia@its.ac.id'
      AND ishare.status = 'BELUM';
COMMIT;

-- Verifikasi hasil pelunasan atomik Nadia (status LUNAS + tanggal & admin dari JOIN):
SELECT
    i.nama          AS nama_iuran,
    u_p.nama        AS peserta,
    ishare.status,
    t.transaction_id,
    t.tanggal       AS tanggal_lunas,
    u_a.nama        AS ditandai_oleh
FROM iuran_shares ishare
JOIN iuran i        ON i.iuran_id = ishare.iuran_id
JOIN users u_p      ON u_p.user_id = ishare.user_id
JOIN transactions t ON t.transaction_id = ishare.transaction_id
JOIN users u_a      ON u_a.user_id = t.created_by
WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
  AND LOWER(u_p.email) = 'nadia@its.ac.id';

-- ----------------------------------------------------------------------------
-- B4. QUERY VALIDASI APLIKASI — Deteksi Rentang Tanggal Anggaran Tumpang Tindih
-- Sebelum INSERT anggaran baru (mis. 2026-11-15 s.d. 2026-12-15) pada pocket
-- Makan, aplikasi menjalankan query ini. Jika >= 1 baris -> TOLAK!
-- ----------------------------------------------------------------------------
SELECT
    b.budget_id,
    c.nama AS nama_kategori,
    b.tgl_mulai,
    b.tgl_selesai,
    'KONFLIK OVERLAP' AS hasil_validasi
FROM budgets b
JOIN categories c ON c.category_id = b.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE w.nama = 'Keuangan Pribadi Jesen'
  AND c.nama = 'Makan'
  AND b.tgl_mulai   <= DATE '2026-12-15'
  AND b.tgl_selesai >= DATE '2026-11-15';


-- ============================================================================
-- BAGIAN C — PENGUJIAN PENOLAKAN CONSTRAINT (NEGATIVE TESTS)
-- PENTING: Jalankan SATU PER SATU di DBX (sorot 1 blok lalu Run) agar melihat
--          error spesifik PostgreSQL pada setiap kasus uji!
-- ============================================================================

-- [C1] GAGAL HARUSNYA: Email duplikat beda huruf besar/kecil (uq_users_email_lower)
/*
INSERT INTO users (nama, email, password_hash)
VALUES ('Jesen Duplikat', 'SENNA@ITS.AC.ID', '$2b$10$dummy');
*/

-- [C2] GAGAL HARUSNYA: Workspace ORGANISASI tanpa mode_anggota / NULL (chk_workspaces_mode_anggota)
/*
INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Organisasi Tanpa Mode', 'ORGANISASI', NULL, FALSE, user_id
FROM users WHERE LOWER(email) = 'senna@its.ac.id';
*/

-- [C3] GAGAL HARUSNYA: Pengguna membuat workspace PERSONAL kedua (uq_workspaces_one_personal_per_user)
/*
INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
SELECT 'Personal Kedua Jesen', 'PERSONAL', NULL, FALSE, user_id
FROM users WHERE LOWER(email) = 'senna@its.ac.id';
*/

-- [C4] GAGAL HARUSNYA: Transaksi dengan nominal <= 0 (chk_transactions_amount_pos)
/*
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at
)
SELECT
    c.category_id, NULL, 'EXPENSE', -50000.00, DATE '2026-11-30',
    'Nominal negatif harus ditolak', 'APPROVED', u.user_id, u.user_id, NOW()
FROM categories c
JOIN workspaces w ON w.workspace_id = c.workspace_id
JOIN users u ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Makan';
*/

-- [C5] GAGAL HARUSNYA: Composite FK — detail_id milik kategori lain! (fk_transactions_category_detail)
-- Kategori = 'Makan', tetapi detail_id yang dipilih = 'Bensin Motor' (milik 'Transportasi')!
/*
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at
)
SELECT
    c_makan.category_id,
    d_bensin.detail_id,
    'EXPENSE', 25000.00, DATE '2026-11-30',
    'Detail salah kategori harus ditolak Composite FK',
    'APPROVED', u.user_id, u.user_id, NOW()
FROM workspaces w
JOIN categories c_makan     ON c_makan.workspace_id = w.workspace_id AND c_makan.nama = 'Makan'
JOIN categories c_transport ON c_transport.workspace_id = w.workspace_id AND c_transport.nama = 'Transportasi'
JOIN details d_bensin       ON d_bensin.category_id = c_transport.category_id AND d_bensin.nama = 'Bensin Motor'
JOIN users u                ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen';
*/

-- [C6] GAGAL HARUSNYA: Transaksi VOID tanpa mengisi voided_by & voided_at (chk_transactions_void_audit)
/*
INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at, voided_by, voided_at
)
SELECT
    c.category_id, NULL, 'EXPENSE', 15000.00, DATE '2026-11-30',
    'VOID tanpa audit harus ditolak', 'VOID', u.user_id, u.user_id, NOW(), NULL, NULL
FROM categories c
JOIN workspaces w ON w.workspace_id = c.workspace_id
JOIN users u ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Makan';
*/

-- [C7] GAGAL HARUSNYA: Anggaran dengan tgl_selesai lebih awal dari tgl_mulai (chk_budgets_date_range)
/*
INSERT INTO budgets (category_id, nama, tgl_mulai, tgl_selesai, limit_amount, created_by)
SELECT c.category_id, 'Periode Terbalik', DATE '2026-12-31', DATE '2026-12-01', 500000.00, u.user_id
FROM categories c
JOIN workspaces w ON w.workspace_id = c.workspace_id
JOIN users u ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Makan';
*/

-- [C8] GAGAL HARUSNYA: Tagihan iuran berstatus LUNAS tetapi transaction_id NULL (chk_is_lunas_fields)
/*
UPDATE iuran_shares ishare
SET status = 'LUNAS',
    transaction_id = NULL
FROM iuran i, users u
WHERE ishare.iuran_id = i.iuran_id
  AND ishare.user_id = u.user_id
  AND i.nama = 'Iuran Kas Panitia Nov 2026'
  AND LOWER(u.email) = 'bima@its.ac.id';
*/

-- [C9] GAGAL HARUSNYA: ON DELETE RESTRICT — menghapus kategori yang sudah punya transaksi
/*
DELETE FROM categories
WHERE nama = 'Makan'
  AND workspace_id = (SELECT workspace_id FROM workspaces WHERE nama = 'Keuangan Pribadi Jesen');
*/
