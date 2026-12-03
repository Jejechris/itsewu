-- ============================================================================
-- PROYEK AKHIR EF234104 SISTEM BASIS DATA (ITS)
-- Aplikasi : ITSEWU (Pencatatan & Monitoring Keuangan Personal + Organisasi)
-- Kelompok : Ada Main (Jesen, Samata, Rafie)
-- DBMS     : PostgreSQL 15/16+ (Kompatibel DBX, DBeaver, pgAdmin, DataGrip)
-- File     : sql/03_views.sql (Mode Pemula Bersih — 3 VIEW Sederhana)
-- Deskripsi: 3 VIEW ringkasan berbasis SELECT/JOIN/GROUP BY (1 per anggota):
--            1. v_cashflow_workspace  (Jesen  - Modul 1: Arus Kas Workspace)
--            2. v_status_budget       (Samata - Modul 2: Status Limit & RAB)
--            3. v_iuran_belum_lunas   (Rafie  - Modul 3: Tunggakan Iuran)
-- Catatan  : Jalankan setelah 01_ddl.sql (dan 02_seed.sql untuk melihat data).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- VIEW 1 (Modul 1 — Jesen Christofer Sonbai / 5025261204)
-- Ringkasan arus kas per workspace (hanya menghitung transaksi APPROVED).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_cashflow_workspace AS
SELECT
    w.workspace_id,
    w.nama                                                                      AS nama_workspace,
    w.tipe                                                                      AS tipe_workspace,
    COALESCE(SUM(CASE WHEN t.tipe = 'INCOME'  THEN t.amount ELSE 0 END), 0)     AS total_income,
    COALESCE(SUM(CASE WHEN t.tipe = 'EXPENSE' THEN t.amount ELSE 0 END), 0)     AS total_expense,
    COALESCE(SUM(CASE WHEN t.tipe = 'SETORAN' THEN t.amount ELSE 0 END), 0)     AS total_setoran,
    COALESCE(SUM(CASE WHEN t.tipe = 'INCOME'  THEN t.amount ELSE 0 END), 0)
        - COALESCE(SUM(CASE WHEN t.tipe IN ('EXPENSE', 'SETORAN') THEN t.amount ELSE 0 END), 0)
                                                                                AS saldo_bersih,
    COUNT(t.transaction_id)                                                     AS jumlah_transaksi_approved
FROM workspaces w
LEFT JOIN categories c
       ON c.workspace_id = w.workspace_id
LEFT JOIN transactions t
       ON t.category_id = c.category_id
      AND t.status = 'APPROVED'
GROUP BY w.workspace_id, w.nama, w.tipe;

-- ----------------------------------------------------------------------------
-- VIEW 2 (Modul 2 — Samata Fauzan Aliyyu Dahlan / 5025261198)
-- Pemantauan anggaran (limit personal & RAB organisasi) secara real-time.
-- - Hanya menghitung transaksi APPROVED dalam rentang [tgl_mulai, tgl_selesai].
-- - Untuk perilaku PENGELUARAN: Aman (<80%), Waspada (80%-100%), Over (>100%).
-- - Untuk perilaku SIMPANAN   : Berjalan (<100%), Tercapai (>=100%).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_status_budget AS
SELECT
    b.budget_id,
    w.workspace_id,
    w.nama                                                                      AS nama_workspace,
    w.tipe                                                                      AS tipe_workspace,
    c.category_id,
    c.nama                                                                      AS nama_kategori,
    c.perilaku,
    c.jenis,
    b.nama                                                                      AS nama_anggaran,
    b.tgl_mulai,
    b.tgl_selesai,
    b.limit_amount,
    COALESCE(SUM(t.amount), 0)                                                  AS realisasi,
    b.limit_amount - COALESCE(SUM(t.amount), 0)                                 AS sisa_limit,
    ROUND((COALESCE(SUM(t.amount), 0) / b.limit_amount) * 100, 2)               AS persen_terpakai,
    CASE
        WHEN c.perilaku = 'SIMPANAN' THEN
            CASE
                WHEN COALESCE(SUM(t.amount), 0) >= b.limit_amount THEN 'Tercapai'
                ELSE 'Berjalan'
            END
        ELSE
            CASE
                WHEN COALESCE(SUM(t.amount), 0) > b.limit_amount          THEN 'Over'
                WHEN COALESCE(SUM(t.amount), 0) >= b.limit_amount * 0.80  THEN 'Waspada'
                ELSE 'Aman'
            END
    END                                                                         AS status_anggaran
FROM budgets b
JOIN categories c
  ON c.category_id = b.category_id
JOIN workspaces w
  ON w.workspace_id = c.workspace_id
LEFT JOIN transactions t
  ON t.category_id = b.category_id
 AND t.status = 'APPROVED'
 AND t.tanggal BETWEEN b.tgl_mulai AND b.tgl_selesai
 AND (
        (c.perilaku = 'PENGELUARAN' AND t.tipe = 'EXPENSE')
     OR (c.perilaku = 'SIMPANAN'    AND t.tipe = 'SETORAN')
 )
GROUP BY
    b.budget_id,
    w.workspace_id,
    w.nama,
    w.tipe,
    c.category_id,
    c.nama,
    c.perilaku,
    c.jenis,
    b.nama,
    b.tgl_mulai,
    b.tgl_selesai,
    b.limit_amount;

-- ----------------------------------------------------------------------------
-- VIEW 3 (Modul 3 — Muhamad Rafie Aditya / 5025261037)
-- Daftar seluruh tagihan iuran yang masih BELUM lunas pada iuran berstatus OPEN.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_iuran_belum_lunas AS
SELECT
    w.workspace_id,
    w.nama                  AS nama_organisasi,
    i.iuran_id,
    i.nama                  AS nama_iuran,
    c.nama                  AS nama_kategori_kas,
    u.user_id,
    u.nama                  AS nama_peserta,
    u.email                 AS email_peserta,
    i.amount_per_member     AS nominal_tagihan,
    i.tenggat,
    ishare.status           AS status_tagihan
FROM iuran_shares ishare
JOIN iuran i
  ON i.iuran_id = ishare.iuran_id
JOIN categories c
  ON c.category_id = i.category_id
JOIN workspaces w
  ON w.workspace_id = c.workspace_id
JOIN users u
  ON u.user_id = ishare.user_id
WHERE i.status = 'OPEN'
  AND ishare.status = 'BELUM';

-- ============================================================================
-- VERIFIKASI CEPAT 3 VIEW (Opsional: jalankan blok ini untuk cek hasil)
-- ============================================================================
SELECT * FROM v_cashflow_workspace ORDER BY workspace_id;
SELECT * FROM v_status_budget ORDER BY workspace_id, budget_id;
SELECT * FROM v_iuran_belum_lunas ORDER BY tenggat, nama_organisasi, nama_peserta;
