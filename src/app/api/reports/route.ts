import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function GET(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const workspaceId = Number(req.nextUrl.searchParams.get("workspaceId"));
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership) return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });

      const [
        cashflowRes,
        monthlyRes,
        statusRes,
        aboveAvgRes,
        unusedCatRes,
        pendingCountRes,
        overdueRes,
        goalsSummaryRes,
      ] = await Promise.all([
        dbQuery(
          `SELECT
              workspace_id::int, nama_workspace, tipe_workspace,
              total_income::float8, total_expense::float8, total_setoran::float8,
              saldo_bersih::float8, jumlah_transaksi_approved::int
           FROM v_cashflow_workspace
           WHERE workspace_id = $1`,
          [workspaceId],
          "VIEW v_cashflow_workspace (Modul 1)"
        ),
        dbQuery(
          `SELECT
              TO_CHAR(t.tanggal, 'YYYY-MM') AS bulan,
              COUNT(t.transaction_id)::int  AS total_transaksi,
              SUM(CASE WHEN t.tipe = 'INCOME'  THEN t.amount ELSE 0 END)::float8 AS total_pemasukan,
              SUM(CASE WHEN t.tipe = 'EXPENSE' THEN t.amount ELSE 0 END)::float8 AS total_pengeluaran,
              SUM(CASE WHEN t.tipe = 'SETORAN' THEN t.amount ELSE 0 END)::float8 AS total_setoran
           FROM transactions t
           JOIN categories c ON c.category_id = t.category_id
           WHERE c.workspace_id = $1 AND t.status = 'APPROVED'
           GROUP BY TO_CHAR(t.tanggal, 'YYYY-MM')
           ORDER BY bulan DESC`,
          [workspaceId],
          "GROUP BY Arus kas bulanan (Q1.3)"
        ),
        dbQuery(
          `SELECT
              t.status,
              COUNT(t.transaction_id)::int AS jumlah_transaksi,
              SUM(t.amount)::float8        AS total_nominal
           FROM transactions t
           JOIN categories c ON c.category_id = t.category_id
           WHERE c.workspace_id = $1
           GROUP BY t.status
           ORDER BY t.status`,
          [workspaceId],
          "GROUP BY Rekap status transaksi (Q1.4)"
        ),
        dbQuery(
          `SELECT
              t.transaction_id::int,
              c.nama AS nama_kategori,
              TO_CHAR(t.tanggal, 'YYYY-MM-DD') AS tanggal,
              t.amount::float8 AS amount,
              t.keterangan
           FROM transactions t
           JOIN categories c ON c.category_id = t.category_id
           WHERE c.workspace_id = $1
             AND t.tipe = 'EXPENSE'
             AND t.status = 'APPROVED'
             AND t.amount > (
                 SELECT AVG(t2.amount)
                 FROM transactions t2
                 JOIN categories c2 ON c2.category_id = t2.category_id
                 WHERE c2.workspace_id = $1
                   AND t2.tipe = 'EXPENSE'
                   AND t2.status = 'APPROVED'
             )
           ORDER BY t.amount DESC`,
          [workspaceId],
          "SUBQUERY Pengeluaran di atas rata-rata workspace (Q1.5)"
        ),
        dbQuery(
          `SELECT c.category_id::int, c.nama AS nama_kategori, c.tipe, c.perilaku
           FROM categories c
           WHERE c.workspace_id = $1
             AND c.aktif = TRUE
             AND NOT EXISTS (
                 SELECT 1 FROM transactions t WHERE t.category_id = c.category_id
             )
           ORDER BY c.nama`,
          [workspaceId],
          "SUBQUERY NOT EXISTS Kategori aktif tanpa transaksi (Q1.6)"
        ),
        dbQuery<{ pending_count: number }>(
          `SELECT COUNT(*)::int AS pending_count
           FROM transactions t
           JOIN categories c ON c.category_id = t.category_id
           WHERE c.workspace_id = $1 AND t.status = 'PENDING'`,
          [workspaceId],
          "Hitung antrean transaksi PENDING"
        ),
        dbQuery(
          `SELECT
              nama_organisasi, nama_iuran, nama_peserta, email_peserta,
              nominal_tagihan::float8, TO_CHAR(tenggat, 'YYYY-MM-DD') AS tenggat, status_tagihan
           FROM v_iuran_belum_lunas
           WHERE workspace_id = $1
           ORDER BY tenggat ASC, nama_peserta ASC`,
          [workspaceId],
          "VIEW v_iuran_belum_lunas (Modul 3)"
        ),
        dbQuery<{ total_goal_contrib: number }>(
          `SELECT COALESCE(SUM(gc.amount), 0)::float8 AS total_goal_contrib
           FROM goal_contributions gc
           JOIN financial_goals g ON g.goal_id = gc.goal_id
           WHERE g.workspace_id = $1`,
          [workspaceId],
          "Total dana disisihkan ke financial goals"
        ),
      ]);

      return NextResponse.json({
        cashflow: cashflowRes.rows[0] ?? {
          workspace_id: workspaceId,
          total_income: 0,
          total_expense: 0,
          total_setoran: 0,
          saldo_bersih: 0,
          jumlah_transaksi_approved: 0,
        },
        monthly: monthlyRes.rows,
        statusBreakdown: statusRes.rows,
        aboveAvgExpenses: aboveAvgRes.rows,
        unusedCategories: unusedCatRes.rows,
        pendingCount: pendingCountRes.rows[0]?.pending_count ?? 0,
        overdueIuran: overdueRes.rows,
        totalGoalContrib: goalsSummaryRes.rows[0]?.total_goal_contrib ?? 0,
      });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(req);
}
