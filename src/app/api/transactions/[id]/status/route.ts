import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const { id } = await context.params;
      const transactionId = Number(id);
      const body = await req.json();
      const action = String(body.action || "").toUpperCase(); // APPROVE | REJECT | VOID

      const trxRes = await dbQuery<{
        transaction_id: number;
        status: string;
        workspace_id: number;
        linked_iuran: boolean;
      }>(
        `SELECT t.transaction_id::int, t.status, c.workspace_id::int,
                (ishare.transaction_id IS NOT NULL) AS linked_iuran
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         LEFT JOIN iuran_shares ishare ON ishare.transaction_id = t.transaction_id
         WHERE t.transaction_id = $1`,
        [transactionId],
        "Ambil detail transaksi untuk transisi status"
      );

      if (trxRes.rowCount === 0) {
        return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
      }
      const trx = trxRes.rows[0];

      const membership = await getWorkspaceMembership(trx.workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Hanya ADMIN yang dapat menyetujui, menolak, atau membatalkan (VOID) transaksi." },
          { status: 403 }
        );
      }

      if (action === "APPROVE" || action === "REJECT") {
        if (trx.status !== "PENDING") {
          return NextResponse.json(
            { error: `Hanya transaksi PENDING yang dapat di-${action}. Status saat ini: ${trx.status}.` },
            { status: 400 }
          );
        }
        const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
        await dbQuery(
          `UPDATE transactions
           SET status = $1, approved_by = $2, approved_at = NOW()
           WHERE transaction_id = $3`,
          [nextStatus, user.user_id, transactionId],
          `Ubah status transaksi PENDING -> ${nextStatus}`
        );
        return NextResponse.json({ ok: true, status: nextStatus });
      }

      if (action === "VOID") {
        if (trx.status !== "APPROVED") {
          return NextResponse.json(
            { error: `Hanya transaksi APPROVED yang dapat dibatalkan (VOID). Status saat ini: ${trx.status}.` },
            { status: 400 }
          );
        }
        if (trx.linked_iuran) {
          return NextResponse.json(
            { error: "Transaksi pemasukan yang tertaut ke pelunasan iuran tidak boleh di-VOID secara langsung." },
            { status: 400 }
          );
        }
        await dbQuery(
          `UPDATE transactions
           SET status = 'VOID', voided_by = $1, voided_at = NOW()
           WHERE transaction_id = $2`,
          [user.user_id, transactionId],
          "Batalkan transaksi APPROVED -> VOID (catat jejak audit)"
        );
        return NextResponse.json({ ok: true, status: "VOID" });
      }

      return NextResponse.json({ error: "Aksi status tidak dikenal." }, { status: 400 });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}
