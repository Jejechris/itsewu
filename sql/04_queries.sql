-- ============================================================================
-- PROYEK AKHIR EF234104 SISTEM BASIS DATA (ITS)
-- Aplikasi : ITSEWU (Pencatatan & Monitoring Keuangan Personal + Organisasi)
-- Kelompok : Ada Main (Jesen, Samata, Rafie)
-- DBMS     : PostgreSQL 15/16+ (Kompatibel DBX, DBeaver, pgAdmin, DataGrip)
-- File     : sql/04_queries.sql (18 Query Analitik Wajib — 6 per Anggota)
-- Deskripsi: Memenuhi kuota resmi Slide 8 PDF:
--            Setiap anggota memiliki 2 JOIN + 2 GROUP BY + 2 Subquery = 6 Query
--            - Bagian 1 (Q1.1 - Q1.6): Jesen Christofer Sonbai      (5025261204)
--            - Bagian 2 (Q2.1 - Q2.6): Samata Fauzan Aliyyu Dahlan  (5025261198)
--            - Bagian 3 (Q3.1 - Q3.6): Muhamad Rafie Aditya         (5025261037)
-- Catatan  : Di DBX, kamu bisa blok & jalankan satu per satu tiap query untuk
--            mengambil screenshot hasil tabel pada Bab 4 Laporan.
-- ============================================================================


-- ============================================================================
-- BAGIAN 1 — MODUL 1: INTI, WORKSPACE, TRANSAKSI & AUDIT
-- Pemilik: Jesen Christofer Sonbai (5025261204)
-- ============================================================================

-- Q1.1 [JOIN] Riwayat transaksi lengkap dengan workspace, kategori, rincian,
-- serta jejak audit pencatat, penyetuju, dan pembatal (VOID).
SELECT
    t.transaction_id,
    w.nama              AS nama_workspace,
    c.nama              AS nama_kategori,
    COALESCE(d.nama, '-') AS nama_detail,
    t.tipe,
    t.amount,
    t.tanggal,
    t.status,
    u_cre.nama          AS dicatat_oleh,
    COALESCE(u_app.nama, '-') AS disetujui_atau_ditolak_oleh,
    COALESCE(u_voi.nama, '-') AS dibatalkan_oleh
FROM transactions t
JOIN categories c       ON c.category_id = t.category_id
JOIN workspaces w       ON w.workspace_id = c.workspace_id
LEFT JOIN details d     ON d.category_id = t.category_id AND d.detail_id = t.detail_id
JOIN users u_cre        ON u_cre.user_id = t.created_by
LEFT JOIN users u_app   ON u_app.user_id = t.approved_by
LEFT JOIN users u_voi   ON u_voi.user_id = t.voided_by
ORDER BY t.tanggal DESC, t.transaction_id DESC;

-- Q1.2 [JOIN] Daftar seluruh anggota workspace ORGANISASI lengkap dengan peran,
-- mode anggota, dan jumlah transaksi yang pernah dicatat/diajukan di workspace tsb.
SELECT
    w.nama                      AS nama_organisasi,
    w.mode_anggota,
    u.nama                      AS nama_anggota,
    wm.role,
    COUNT(t.transaction_id)     AS jumlah_transaksi_dicatat
FROM workspace_members wm
JOIN workspaces w       ON w.workspace_id = wm.workspace_id
JOIN users u            ON u.user_id = wm.user_id
LEFT JOIN categories c  ON c.workspace_id = w.workspace_id
LEFT JOIN transactions t
       ON t.category_id = c.category_id
      AND t.created_by = u.user_id
WHERE w.tipe = 'ORGANISASI'
GROUP BY w.workspace_id, w.nama, w.mode_anggota, u.user_id, u.nama, wm.role
ORDER BY w.nama, wm.role, u.nama;

-- Q1.3 [GROUP BY] Ringkasan arus kas bulanan per workspace (hanya APPROVED).
SELECT
    w.nama                                                                  AS nama_workspace,
    TO_CHAR(t.tanggal, 'YYYY-MM')                                           AS bulan,
    COUNT(t.transaction_id)                                                 AS total_transaksi,
    SUM(CASE WHEN t.tipe = 'INCOME'  THEN t.amount ELSE 0 END)              AS total_pemasukan,
    SUM(CASE WHEN t.tipe = 'EXPENSE' THEN t.amount ELSE 0 END)              AS total_pengeluaran,
    SUM(CASE WHEN t.tipe = 'SETORAN' THEN t.amount ELSE 0 END)              AS total_setoran
FROM transactions t
JOIN categories c ON c.category_id = t.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE t.status = 'APPROVED'
GROUP BY w.workspace_id, w.nama, TO_CHAR(t.tanggal, 'YYYY-MM')
ORDER BY w.nama, bulan;

-- Q1.4 [GROUP BY] Rekap jumlah dan total nominal transaksi per status
-- (APPROVED, PENDING, REJECTED, VOID) pada workspace bertipe ORGANISASI.
SELECT
    w.nama                  AS nama_organisasi,
    t.status,
    COUNT(t.transaction_id) AS jumlah_transaksi,
    SUM(t.amount)           AS total_nominal
FROM transactions t
JOIN categories c ON c.category_id = t.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE w.tipe = 'ORGANISASI'
GROUP BY w.workspace_id, w.nama, t.status
ORDER BY w.nama, t.status;

-- Q1.5 [SUBQUERY] Transaksi EXPENSE (APPROVED) dengan nominal di atas
-- rata-rata pengeluaran pada workspace yang sama.
SELECT
    w.nama          AS nama_workspace,
    c.nama          AS nama_kategori,
    t.tanggal,
    t.amount,
    t.keterangan
FROM transactions t
JOIN categories c ON c.category_id = t.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE t.tipe = 'EXPENSE'
  AND t.status = 'APPROVED'
  AND t.amount > (
      SELECT AVG(t2.amount)
      FROM transactions t2
      JOIN categories c2 ON c2.category_id = t2.category_id
      WHERE c2.workspace_id = w.workspace_id
        AND t2.tipe = 'EXPENSE'
        AND t2.status = 'APPROVED'
  )
ORDER BY w.nama, t.amount DESC;

-- Q1.6 [SUBQUERY] Kategori aktif yang belum memiliki satu pun transaksi
-- pada bulan November 2026 (NOT EXISTS).
SELECT
    w.nama          AS nama_workspace,
    c.nama          AS nama_kategori,
    c.tipe,
    c.perilaku
FROM categories c
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE c.aktif = TRUE
  AND NOT EXISTS (
      SELECT 1
      FROM transactions t
      WHERE t.category_id = c.category_id
        AND t.tanggal BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
  )
ORDER BY w.nama, c.nama;


-- ============================================================================
-- BAGIAN 2 — MODUL 2: ANGGARAN (LIMIT PERSONAL & RAB ORGANISASI)
-- Pemilik: Samata Fauzan Aliyyu Dahlan (5025261198)
-- ============================================================================

-- Q2.1 [JOIN] Perbandingan RAB organisasi dengan rincian transaksi APPROVED
-- per kategori dan detail pada periode anggaran.
SELECT
    w.nama                      AS nama_organisasi,
    b.nama                      AS nama_rab,
    c.nama                      AS nama_pos_kas,
    COALESCE(d.nama, '(Tanpa Detail)') AS nama_detail,
    b.limit_amount              AS pagu_rab,
    COALESCE(SUM(t.amount), 0)  AS realisasi_detail
FROM budgets b
JOIN categories c       ON c.category_id = b.category_id
JOIN workspaces w       ON w.workspace_id = c.workspace_id
LEFT JOIN transactions t
       ON t.category_id = b.category_id
      AND t.status = 'APPROVED'
      AND t.tipe = 'EXPENSE'
      AND t.tanggal BETWEEN b.tgl_mulai AND b.tgl_selesai
LEFT JOIN details d     ON d.category_id = t.category_id AND d.detail_id = t.detail_id
WHERE w.tipe = 'ORGANISASI'
GROUP BY w.nama, b.budget_id, b.nama, c.nama, d.nama, b.limit_amount
ORDER BY w.nama, c.nama, realisasi_detail DESC;

-- Q2.2 [JOIN] Monitoring seluruh pocket pada Keuangan Pribadi Jesen lengkap
-- dengan limit bulan berjalan, realisasi, sisa limit, dan status real-time.
SELECT
    vsb.nama_kategori   AS nama_pocket,
    vsb.jenis           AS kelompok_pocket,
    vsb.perilaku,
    vsb.limit_amount,
    vsb.realisasi,
    vsb.sisa_limit,
    vsb.persen_terpakai,
    vsb.status_anggaran
FROM v_status_budget vsb
JOIN workspaces w ON w.workspace_id = vsb.workspace_id
WHERE w.nama = 'Keuangan Pribadi Jesen'
ORDER BY vsb.persen_terpakai DESC;

-- Q2.3 [GROUP BY] Total limit vs total realisasi dikelompokkan berdasarkan
-- label jenis pocket (Primer, Sekunder, Tabungan) pada mode PERSONAL.
SELECT
    COALESCE(vsb.jenis, 'Lainnya')          AS jenis_pocket,
    COUNT(vsb.budget_id)                    AS jumlah_pocket,
    SUM(vsb.limit_amount)                   AS total_limit,
    SUM(vsb.realisasi)                      AS total_realisasi,
    SUM(vsb.sisa_limit)                     AS total_sisa,
    ROUND((SUM(vsb.realisasi) / SUM(vsb.limit_amount)) * 100, 2) AS persen_total
FROM v_status_budget vsb
WHERE vsb.tipe_workspace = 'PERSONAL'
GROUP BY vsb.jenis
ORDER BY persen_total DESC;

-- Q2.4 [GROUP BY] Rekap total pengeluaran per rincian (details) pada
-- Panitia Acara Schematics (hanya transaksi APPROVED).
SELECT
    c.nama                  AS nama_pos_kas,
    d.nama                  AS nama_detail,
    COUNT(t.transaction_id) AS frekuensi_transaksi,
    SUM(t.amount)           AS total_pengeluaran
FROM transactions t
JOIN categories c ON c.category_id = t.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
JOIN details d    ON d.category_id = t.category_id AND d.detail_id = t.detail_id
WHERE w.nama = 'Panitia Acara Schematics'
  AND t.tipe = 'EXPENSE'
  AND t.status = 'APPROVED'
GROUP BY c.nama, d.nama
HAVING SUM(t.amount) > 0
ORDER BY total_pengeluaran DESC;

-- Q2.5 [SUBQUERY] Anggaran dengan persentase serapan di atas rata-rata
-- persentase serapan seluruh anggaran di workspace yang sama.
SELECT
    vsb.nama_workspace,
    vsb.nama_kategori,
    vsb.perilaku,
    vsb.limit_amount,
    vsb.realisasi,
    vsb.persen_terpakai,
    vsb.status_anggaran
FROM v_status_budget vsb
WHERE vsb.persen_terpakai > (
    SELECT AVG(vsb2.persen_terpakai)
    FROM v_status_budget vsb2
    WHERE vsb2.workspace_id = vsb.workspace_id
)
ORDER BY vsb.nama_workspace, vsb.persen_terpakai DESC;

-- Q2.6 [SUBQUERY] Daftar anggaran (limit/RAB) yang belum memiliki satu pun
-- transaksi APPROVED selama rentang tanggal periodenya (NOT EXISTS).
SELECT
    w.nama          AS nama_workspace,
    c.nama          AS nama_kategori,
    b.nama          AS nama_anggaran,
    b.tgl_mulai,
    b.tgl_selesai,
    b.limit_amount
FROM budgets b
JOIN categories c ON c.category_id = b.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
WHERE NOT EXISTS (
    SELECT 1
    FROM transactions t
    WHERE t.category_id = b.category_id
      AND t.status = 'APPROVED'
      AND t.tanggal BETWEEN b.tgl_mulai AND b.tgl_selesai
)
ORDER BY w.nama, b.tgl_mulai;


-- ============================================================================
-- BAGIAN 3 — MODUL 3: GOALS PERSONAL & IURAN ORGANISASI
-- Pemilik: Muhamad Rafie Aditya (5025261037)
-- ============================================================================

-- Q3.1 [JOIN] Daftar peserta iuran yang belum lunas lengkap dengan nama
-- organisasi, nama iuran, nominal tagihan, dan tanggal tenggat.
SELECT
    w.nama              AS nama_organisasi,
    i.nama              AS nama_iuran,
    u.nama              AS nama_peserta,
    u.email,
    i.amount_per_member AS nominal_tagihan,
    i.tenggat,
    ishare.status
FROM iuran_shares ishare
JOIN iuran i      ON i.iuran_id = ishare.iuran_id
JOIN categories c ON c.category_id = i.category_id
JOIN workspaces w ON w.workspace_id = c.workspace_id
JOIN users u      ON u.user_id = ishare.user_id
WHERE ishare.status = 'BELUM'
ORDER BY i.tenggat, w.nama, u.nama;

-- Q3.2 [JOIN] Riwayat pelunasan iuran (status LUNAS) lengkap dengan tanggal
-- bayar dan nama admin penanda lunas yang diturunkan lewat JOIN transactions
-- (pembuktian langsung desain murni 3NF tanpa kolom redundan di iuran_shares).
SELECT
    w.nama          AS nama_organisasi,
    i.nama          AS nama_iuran,
    u_peserta.nama  AS nama_peserta,
    t.amount        AS nominal_dibayar,
    t.tanggal       AS tanggal_lunas,
    u_admin.nama    AS ditandai_lunas_oleh,
    t.transaction_id
FROM iuran_shares ishare
JOIN iuran i            ON i.iuran_id = ishare.iuran_id
JOIN categories c       ON c.category_id = i.category_id
JOIN workspaces w       ON w.workspace_id = c.workspace_id
JOIN users u_peserta    ON u_peserta.user_id = ishare.user_id
JOIN transactions t     ON t.transaction_id = ishare.transaction_id
JOIN users u_admin      ON u_admin.user_id = t.created_by
WHERE ishare.status = 'LUNAS'
ORDER BY t.tanggal DESC, w.nama;

-- Q3.3 [GROUP BY] Rekap progres setiap financial goal (target, terkumpul,
-- sisa target, frekuensi setoran, dan persentase pencapaian).
SELECT
    w.nama                                                      AS nama_workspace,
    g.nama                                                      AS nama_goal,
    g.status,
    g.target_amount,
    COALESCE(SUM(gc.amount), 0)                                 AS total_terkumpul,
    GREATEST(g.target_amount - COALESCE(SUM(gc.amount), 0), 0)  AS sisa_target,
    COUNT(gc.contribution_id)                                   AS jumlah_setoran,
    ROUND((COALESCE(SUM(gc.amount), 0) / g.target_amount) * 100, 2) AS persen_progres
FROM financial_goals g
JOIN workspaces w ON w.workspace_id = g.workspace_id
LEFT JOIN goal_contributions gc ON gc.goal_id = g.goal_id
GROUP BY w.nama, g.goal_id, g.nama, g.status, g.target_amount
ORDER BY persen_progres DESC;

-- Q3.4 [GROUP BY] Rekap performa penagihan tiap iuran organisasi:
-- jumlah peserta lunas, belum lunas, total dana terkumpul, dan total piutang.
SELECT
    w.nama                                                                      AS nama_organisasi,
    i.nama                                                                      AS nama_iuran,
    i.tenggat,
    COUNT(ishare.user_id)                                                       AS total_peserta,
    COUNT(CASE WHEN ishare.status = 'LUNAS' THEN 1 END)                         AS peserta_lunas,
    COUNT(CASE WHEN ishare.status = 'BELUM' THEN 1 END)                         AS peserta_belum,
    SUM(CASE WHEN ishare.status = 'LUNAS' THEN i.amount_per_member ELSE 0 END)  AS dana_terkumpul,
    SUM(CASE WHEN ishare.status = 'BELUM' THEN i.amount_per_member ELSE 0 END)  AS total_piutang
FROM iuran i
JOIN categories c       ON c.category_id = i.category_id
JOIN workspaces w       ON w.workspace_id = c.workspace_id
LEFT JOIN iuran_shares ishare ON ishare.iuran_id = i.iuran_id
GROUP BY w.nama, i.iuran_id, i.nama, i.tenggat
ORDER BY i.tenggat;

-- Q3.5 [SUBQUERY] Anggota organisasi dengan total tunggakan iuran (BELUM)
-- di atas rata-rata tunggakan seluruh anggota yang masih menunggak.
SELECT
    u.nama                      AS nama_anggota,
    u.email,
    COUNT(ishare.iuran_id)      AS jumlah_iuran_belum_lunas,
    SUM(i.amount_per_member)    AS total_tunggakan
FROM iuran_shares ishare
JOIN iuran i ON i.iuran_id = ishare.iuran_id
JOIN users u ON u.user_id = ishare.user_id
WHERE ishare.status = 'BELUM'
GROUP BY u.user_id, u.nama, u.email
HAVING SUM(i.amount_per_member) > (
    SELECT AVG(sub.tunggakan_per_user)
    FROM (
        SELECT SUM(i2.amount_per_member) AS tunggakan_per_user
        FROM iuran_shares is2
        JOIN iuran i2 ON i2.iuran_id = is2.iuran_id
        WHERE is2.status = 'BELUM'
        GROUP BY is2.user_id
    ) AS sub
)
ORDER BY total_tunggakan DESC;

-- Q3.6 [SUBQUERY] Daftar financial_goals berstatus ACTIVE yang belum menerima
-- satu pun kontribusi dalam 30 hari terakhir (NOT EXISTS).
SELECT
    w.nama          AS nama_workspace,
    g.nama          AS nama_goal,
    g.target_amount,
    g.target_date,
    g.status
FROM financial_goals g
JOIN workspaces w ON w.workspace_id = g.workspace_id
WHERE g.status = 'ACTIVE'
  AND NOT EXISTS (
      SELECT 1
      FROM goal_contributions gc
      WHERE gc.goal_id = g.goal_id
        AND gc.tanggal >= CURRENT_DATE - INTERVAL '30 days'
  )
ORDER BY g.target_date;
