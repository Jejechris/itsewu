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

      const res = await dbQuery(
        `SELECT
            budget_id::int,
            workspace_id::int,
            nama_workspace,
            tipe_workspace,
            category_id::int,
            nama_kategori,
            perilaku,
            jenis,
            nama_anggaran,
            TO_CHAR(tgl_mulai, 'YYYY-MM-DD')   AS tgl_mulai,
            TO_CHAR(tgl_selesai, 'YYYY-MM-DD') AS tgl_selesai,
            limit_amount::float8               AS limit_amount,
            realisasi::float8                  AS realisasi,
            sisa_limit::float8                 AS sisa_limit,
            persen_terpakai::float8            AS persen_terpakai,
            status_anggaran
         FROM v_status_budget
         WHERE workspace_id = $1
         ORDER BY tgl_mulai DESC, budget_id ASC`,
        [workspaceId],
        "Baca status anggaran real-time dari VIEW v_status_budget"
      );

      return NextResponse.json({ budgets: res.rows });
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
      const nama = String(body.nama || "").trim() || null;
      const tglMulai = String(body.tgl_mulai || "");
      const tglSelesai = String(body.tgl_selesai || "");
      const limitAmount = Number(body.limit_amount);

      const catRes = await dbQuery<{ workspace_id: number; tipe: string; nama: string }>(
        `SELECT workspace_id::int, tipe, nama FROM categories WHERE category_id = $1`,
        [categoryId],
        "Cek kategori untuk anggaran"
      );
      if (catRes.rowCount === 0) {
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
      }
      const cat = catRes.rows[0];

      const membership = await getWorkspaceMembership(cat.workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json({ error: "Hanya ADMIN yang dapat membuat anggaran." }, { status: 403 });
      }
      if (cat.tipe !== "EXPENSE") {
        return NextResponse.json(
          { error: "Anggaran hanya boleh dipasang pada kategori bertipe EXPENSE (pocket / pos pengeluaran)." },
          { status: 400 }
        );
      }
      if (!tglMulai || !tglSelesai) {
        return NextResponse.json({ error: "Tanggal mulai dan selesai wajib diisi." }, { status: 400 });
      }

      // Validasi anti-overlap rentang tanggal pada kategori yang sama
      const overlapRes = await dbQuery(
        `SELECT budget_id::int, TO_CHAR(tgl_mulai, 'YYYY-MM-DD') AS tgl_mulai, TO_CHAR(tgl_selesai, 'YYYY-MM-DD') AS tgl_selesai
         FROM budgets
         WHERE category_id = $1
           AND tgl_mulai <= $3::DATE
           AND tgl_selesai >= $2::DATE`,
        [categoryId, tglMulai, tglSelesai],
        "Validasi anti-overlap rentang tanggal anggaran"
      );
      if ((overlapRes.rowCount ?? 0) > 0) {
        const c = overlapRes.rows[0];
        return NextResponse.json(
          {
            error: `Rentang tanggal bertabrakan dengan anggaran kategori "${cat.nama}" yang sudah ada (${c.tgl_mulai} s.d. ${c.tgl_selesai}).`,
          },
          { status: 409 }
        );
      }

      const ins = await dbQuery(
        `INSERT INTO budgets (category_id, nama, tgl_mulai, tgl_selesai, limit_amount, created_by)
         VALUES ($1, $2, $3::DATE, $4::DATE, $5, $6)
         RETURNING budget_id::int`,
        [categoryId, nama, tglMulai, tglSelesai, limitAmount, user.user_id],
        "Simpan anggaran (limit/RAB) baru"
      );

      return NextResponse.json({ budget_id: ins.rows[0].budget_id }, { status: 201 });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}

export async function PATCH(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();
      const budgetId = Number(body.budget_id);
      const limitAmount = Number(body.limit_amount);
      const nama = body.nama !== undefined ? String(body.nama).trim() || null : undefined;

      const existing = await dbQuery<{ workspace_id: number; nama: string | null }>(
        `SELECT c.workspace_id::int, b.nama
         FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         WHERE b.budget_id = $1`,
        [budgetId],
        "Cari anggaran untuk update"
      );
      if (existing.rowCount === 0) {
        return NextResponse.json({ error: "Anggaran tidak ditemukan." }, { status: 404 });
      }

      const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json({ error: "Hanya ADMIN yang dapat mengubah anggaran." }, { status: 403 });
      }

      await dbQuery(
        `UPDATE budgets
         SET limit_amount = $1,
             nama = $2
         WHERE budget_id = $3`,
        [limitAmount, nama !== undefined ? nama : existing.rows[0].nama, budgetId],
        "Perbarui nominal limit/RAB anggaran"
      );

      return NextResponse.json({ ok: true });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}

export async function DELETE(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const budgetId = Number(req.nextUrl.searchParams.get("budgetId"));
      const existing = await dbQuery<{ workspace_id: number }>(
        `SELECT c.workspace_id::int
         FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         WHERE b.budget_id = $1`,
        [budgetId],
        "Cek anggaran untuk dihapus"
      );
      if (existing.rowCount === 0) {
        return NextResponse.json({ error: "Anggaran tidak ditemukan." }, { status: 404 });
      }

      const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json({ error: "Hanya ADMIN yang dapat menghapus anggaran." }, { status: 403 });
      }

      await dbQuery(`DELETE FROM budgets WHERE budget_id = $1`, [budgetId], "Hapus anggaran");
      return NextResponse.json({ ok: true });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(req);
}
