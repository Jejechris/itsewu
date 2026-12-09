import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

// Transaksi Atomik (BEGIN / COMMIT / ROLLBACK):
// Geser limit dari 1 pocket ke pocket lain pada mode PERSONAL (Bab 2.4)
export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();
      const workspaceId = Number(body.workspace_id);
      const fromBudgetId = Number(body.from_budget_id);
      const toBudgetId = Number(body.to_budget_id);
      const amount = Number(body.amount);

      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "PERSONAL") {
        return NextResponse.json(
          { error: "Fitur geser limit antar pocket hanya berlaku untuk pemilik mode PERSONAL." },
          { status: 403 }
        );
      }
      if (!fromBudgetId || !toBudgetId || fromBudgetId === toBudgetId) {
        return NextResponse.json(
          { error: "Pilih dua pocket yang berbeda untuk menggeser limit." },
          { status: 400 }
        );
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { error: "Nominal yang dipindahkan harus lebih dari 0." },
          { status: 400 }
        );
      }

      await withTransaction("Geser Limit Antar Pocket", async (tx) => {
        const srcRes = await tx.query<{
          budget_id: number;
          nama_kategori: string;
          perilaku: "PENGELUARAN" | "SIMPANAN";
          limit_amount: number;
          realisasi: number;
        }>(
          `SELECT budget_id::int, nama_kategori, perilaku, limit_amount::float8, realisasi::float8
           FROM v_status_budget
           WHERE budget_id = $1 AND workspace_id = $2`,
          [fromBudgetId, workspaceId],
          "Cek sisa limit pocket asal"
        );
        if (srcRes.rowCount === 0) {
          throw new Error("Pocket asal tidak ditemukan di workspace ini.");
        }

        const dstRes = await tx.query<{ budget_id: number }>(
          `SELECT budget_id::int
           FROM v_status_budget
           WHERE budget_id = $1 AND workspace_id = $2`,
          [toBudgetId, workspaceId],
          "Cek pocket tujuan"
        );
        if (dstRes.rowCount === 0) {
          throw new Error("Pocket tujuan tidak ditemukan di workspace ini.");
        }

        const src = srcRes.rows[0];
        if (src.perilaku === "SIMPANAN") {
          throw new Error(
            `Pocket "${src.nama_kategori}" bertipe Target Simpanan (bukan limit belanja) sehingga tidak bisa dikurangi lewat Geser Limit.`
          );
        }
        if (src.limit_amount - amount < src.realisasi) {
          throw new Error(
            `Limit pocket "${src.nama_kategori}" setelah dikurangi tidak boleh lebih kecil dari realisasi yang sudah terpakai (Rp${Math.round(src.realisasi).toLocaleString("id-ID")}).`
          );
        }

        await tx.query(
          `UPDATE budgets SET limit_amount = limit_amount - $1 WHERE budget_id = $2`,
          [amount, fromBudgetId],
          "Kurangi limit pocket asal"
        );

        await tx.query(
          `UPDATE budgets SET limit_amount = limit_amount + $1 WHERE budget_id = $2`,
          [amount, toBudgetId],
          "Tambah limit pocket tujuan"
        );
      });

      return NextResponse.json({ ok: true });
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
