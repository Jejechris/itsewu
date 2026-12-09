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

      const sp = req.nextUrl.searchParams;
      const workspaceId = Number(sp.get("workspaceId"));
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership) return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });

      const conditions: string[] = ["c.workspace_id = $1"];
      const params: unknown[] = [workspaceId];

      const q = sp.get("q")?.trim();
      if (q) {
        params.push(`%${q}%`);
        const idx = params.length;
        conditions.push(
          `(COALESCE(t.keterangan, '') ILIKE $${idx} OR c.nama ILIKE $${idx} OR COALESCE(d.nama, '') ILIKE $${idx} OR u_cre.nama ILIKE $${idx})`
        );
      }

      const categoryId = Number(sp.get("categoryId"));
      if (categoryId > 0) {
        params.push(categoryId);
        conditions.push(`t.category_id = $${params.length}`);
      }

      const tipe = sp.get("tipe");
      if (tipe && ["INCOME", "EXPENSE", "SETORAN"].includes(tipe)) {
        params.push(tipe);
        conditions.push(`t.tipe = $${params.length}`);
      }

      const status = sp.get("status");
      if (status && ["PENDING", "APPROVED", "REJECTED", "VOID"].includes(status)) {
        params.push(status);
        conditions.push(`t.status = $${params.length}`);
      }

      const from = sp.get("from");
      if (from) {
        params.push(from);
        conditions.push(`t.tanggal >= $${params.length}::DATE`);
      }

      const to = sp.get("to");
      if (to) {
        params.push(to);
        conditions.push(`t.tanggal <= $${params.length}::DATE`);
      }

      const sql = `
        SELECT
            t.transaction_id::int,
            t.category_id::int,
            c.nama                            AS nama_kategori,
            c.perilaku,
            t.detail_id::int,
            d.nama                            AS nama_detail,
            t.tipe,
            t.amount::float8                  AS amount,
            TO_CHAR(t.tanggal, 'YYYY-MM-DD')  AS tanggal,
            t.keterangan,
            t.status,
            t.created_by::int,
            u_cre.nama                        AS dicatat_oleh,
            t.created_at,
            t.approved_by::int,
            u_app.nama                        AS disetujui_oleh,
            t.approved_at,
            t.voided_by::int,
            u_voi.nama                        AS dibatalkan_oleh,
            t.voided_at,
            (ishare.transaction_id IS NOT NULL) AS linked_to_iuran
        FROM transactions t
        JOIN categories c       ON c.category_id = t.category_id
        LEFT JOIN details d     ON d.category_id = t.category_id AND d.detail_id = t.detail_id
        JOIN users u_cre        ON u_cre.user_id = t.created_by
        LEFT JOIN users u_app   ON u_app.user_id = t.approved_by
        LEFT JOIN users u_voi   ON u_voi.user_id = t.voided_by
        LEFT JOIN iuran_shares ishare ON ishare.transaction_id = t.transaction_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY t.tanggal DESC, t.transaction_id DESC
        LIMIT 150
      `;

      const res = await dbQuery(sql, params, "Ambil & filter riwayat transaksi (JOIN audit trail)");
      return NextResponse.json({ transactions: res.rows });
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
      const categoryId = Number(body.category_id);
      const detailId = body.detail_id ? Number(body.detail_id) : null;
      const tipe = String(body.tipe || "");
      const amount = Number(body.amount);
      const tanggal = String(body.tanggal || "");
      const keterangan = String(body.keterangan || "").trim() || null;

      const catRes = await dbQuery<{
        workspace_id: number;
        tipe: string;
        perilaku: string;
        aktif: boolean;
        nama: string;
      }>(
        `SELECT workspace_id::int, tipe, perilaku, aktif, nama
         FROM categories WHERE category_id = $1`,
        [categoryId],
        "Validasi kategori transaksi"
      );
      if (catRes.rowCount === 0) {
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
      }
      const cat = catRes.rows[0];
      if (!cat.aktif) {
        return NextResponse.json(
          { error: `Kategori "${cat.nama}" sudah nonaktif dan tidak dapat dipakai transaksi baru.` },
          { status: 400 }
        );
      }

      const membership = await getWorkspaceMembership(cat.workspace_id, user.user_id);
      if (!membership) {
        return NextResponse.json({ error: "Anda bukan anggota workspace ini." }, { status: 403 });
      }

      if (membership.role === "MEMBER" && membership.mode_anggota !== "AJUKAN") {
        return NextResponse.json(
          { error: "Mode anggota organisasi ini adalah LIHAT (hanya baca). Hanya ADMIN yang dapat mencatat transaksi." },
          { status: 403 }
        );
      }

      // Validasi kecocokan tipe transaksi dengan tipe & perilaku kategori
      if (tipe === "INCOME" && cat.tipe !== "INCOME") {
        return NextResponse.json(
          { error: "Transaksi INCOME harus memilih kategori bertipe INCOME." },
          { status: 400 }
        );
      }
      if (tipe === "EXPENSE" && !(cat.tipe === "EXPENSE" && cat.perilaku === "PENGELUARAN")) {
        return NextResponse.json(
          { error: "Transaksi EXPENSE harus memilih kategori EXPENSE berperilaku PENGELUARAN." },
          { status: 400 }
        );
      }
      if (tipe === "SETORAN") {
        if (membership.tipe !== "PERSONAL" || cat.perilaku !== "SIMPANAN") {
          return NextResponse.json(
            { error: "Transaksi SETORAN hanya berlaku untuk pocket berperilaku SIMPANAN di mode PERSONAL." },
            { status: 400 }
          );
        }
      }

      if (detailId) {
        const detRes = await dbQuery<{ aktif: boolean }>(
          `SELECT aktif FROM details WHERE detail_id = $1 AND category_id = $2`,
          [detailId, categoryId],
          "Cek status aktif rincian"
        );
        if (detRes.rowCount === 0) {
          // Biarkan lanjut atau tolak; di sini kita cek aktif bila cocok
        } else if (!detRes.rows[0].aktif) {
          return NextResponse.json(
            { error: "Rincian yang dipilih sudah nonaktif." },
            { status: 400 }
          );
        }
      }

      const isAutoApproved = membership.tipe === "PERSONAL" || membership.role === "ADMIN";
      const status = isAutoApproved ? "APPROVED" : "PENDING";

      const ins = await dbQuery(
        `INSERT INTO transactions (
            category_id, detail_id, tipe, amount, tanggal, keterangan,
            status, created_by, approved_by, approved_at
         )
         VALUES ($1, $2, $3, $4, $5::DATE, $6, $7, $8, $9, $10)
         RETURNING transaction_id::int, status`,
        [
          categoryId,
          detailId,
          tipe,
          amount,
          tanggal,
          keterangan,
          status,
          user.user_id,
          isAutoApproved ? user.user_id : null,
          isAutoApproved ? new Date().toISOString() : null,
        ],
        `Catat transaksi baru (${status})`
      );

      return NextResponse.json({ transaction: ins.rows[0] }, { status: 201 });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}
