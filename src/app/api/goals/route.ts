import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery, withTransaction } from "@/lib/db";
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

      const goalsRes = await dbQuery<{
        goal_id: number;
        nama: string;
        target_amount: number;
        target_date: string | null;
        status: string;
        total_terkumpul: number;
        jumlah_setoran: number;
        persen_progres: number;
      }>(
        `SELECT
            g.goal_id::int,
            g.nama,
            g.target_amount::float8                                       AS target_amount,
            TO_CHAR(g.target_date, 'YYYY-MM-DD')                          AS target_date,
            g.status,
            COALESCE(SUM(gc.amount), 0)::float8                           AS total_terkumpul,
            COUNT(gc.contribution_id)::int                                AS jumlah_setoran,
            ROUND((COALESCE(SUM(gc.amount), 0) / g.target_amount) * 100, 2)::float8 AS persen_progres
         FROM financial_goals g
         LEFT JOIN goal_contributions gc ON gc.goal_id = g.goal_id
         WHERE g.workspace_id = $1
         GROUP BY g.goal_id
         ORDER BY g.status ASC, g.goal_id DESC`,
        [workspaceId],
        "Rekap progres financial goals (GROUP BY)"
      );

      const contribRes = await dbQuery<{
        contribution_id: number;
        goal_id: number;
        amount: number;
        tanggal: string;
        keterangan: string | null;
      }>(
        `SELECT
            gc.contribution_id::int,
            gc.goal_id::int,
            gc.amount::float8                  AS amount,
            TO_CHAR(gc.tanggal, 'YYYY-MM-DD')  AS tanggal,
            gc.keterangan
         FROM goal_contributions gc
         JOIN financial_goals g ON g.goal_id = gc.goal_id
         WHERE g.workspace_id = $1
         ORDER BY gc.tanggal DESC, gc.contribution_id DESC`,
        [workspaceId],
        "Riwayat kontribusi goals"
      );

      const byGoal = new Map<number, typeof contribRes.rows>();
      for (const c of contribRes.rows) {
        const list = byGoal.get(c.goal_id) ?? [];
        list.push(c);
        byGoal.set(c.goal_id, list);
      }

      return NextResponse.json({
        goals: goalsRes.rows.map((g) => ({
          ...g,
          contributions: byGoal.get(g.goal_id) ?? [],
        })),
      });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(req);
}

export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();

      // Aksi 1: Tambah kontribusi ke goal (Transaksi atomik + auto COMPLETED)
      if (body.action === "contribute") {
        const goalId = Number(body.goal_id);
        const amount = Number(body.amount);
        const tanggal = String(body.tanggal || "");
        const keterangan = String(body.keterangan || "").trim() || null;

        const result = await withTransaction("Setor Kontribusi Goal", async (tx) => {
          const gRes = await tx.query<{
            workspace_id: number;
            target_amount: number;
            status: string;
            nama: string;
          }>(
            `SELECT workspace_id::int, target_amount::float8, status, nama
             FROM financial_goals WHERE goal_id = $1`,
            [goalId],
            "Cek status goal"
          );
          if (gRes.rowCount === 0) throw new Error("Goal tidak ditemukan.");
          const goal = gRes.rows[0];

          const membership = await getWorkspaceMembership(goal.workspace_id, user.user_id, tx.query);
          if (!membership || membership.role !== "ADMIN" || membership.tipe !== "PERSONAL") {
            throw new Error("Hanya pemilik workspace PERSONAL yang dapat menyetor ke goal.");
          }
          if (goal.status === "COMPLETED") {
            throw new Error(`Goal "${goal.nama}" sudah COMPLETED dan tidak menerima kontribusi baru.`);
          }

          await tx.query(
            `INSERT INTO goal_contributions (goal_id, amount, tanggal, keterangan)
             VALUES ($1, $2, $3::DATE, $4)`,
            [goalId, amount, tanggal, keterangan],
            "Catat kontribusi goal"
          );

          const sumRes = await tx.query<{ total: number }>(
            `SELECT COALESCE(SUM(amount), 0)::float8 AS total
             FROM goal_contributions WHERE goal_id = $1`,
            [goalId],
            "Hitung akumulasi kontribusi goal"
          );
          let newStatus = goal.status;
          if (sumRes.rows[0].total >= goal.target_amount) {
            await tx.query(
              `UPDATE financial_goals SET status = 'COMPLETED' WHERE goal_id = $1`,
              [goalId],
              "Target tercapai -> ubah status goal jadi COMPLETED"
            );
            newStatus = "COMPLETED";
          }
          return { status: newStatus, total: sumRes.rows[0].total };
        });

        return NextResponse.json(result, { status: 201 });
      }

      // Aksi 2: Buat financial goal baru (khusus PERSONAL)
      const workspaceId = Number(body.workspace_id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "PERSONAL") {
        return NextResponse.json(
          { error: "Financial goals hanya tersedia pada workspace PERSONAL." },
          { status: 403 }
        );
      }

      const nama = String(body.nama || "").trim();
      const targetAmount = Number(body.target_amount);
      const targetDate = body.target_date ? String(body.target_date) : null;

      const ins = await dbQuery(
        `INSERT INTO financial_goals (workspace_id, nama, target_amount, target_date, status)
         VALUES ($1, $2, $3, $4::DATE, 'ACTIVE')
         RETURNING goal_id::int`,
        [workspaceId, nama, targetAmount, targetDate],
        "Buat financial goal baru"
      );

      return NextResponse.json({ goal_id: ins.rows[0].goal_id }, { status: 201 });
    } catch (err) {
      const formatted = formatPgError(err);
      const status = formatted.code ? formatted.status : 400;
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status }
      );
    }
  })(req);
}
