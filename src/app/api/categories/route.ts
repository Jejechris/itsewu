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

      const catRes = await dbQuery<{
        category_id: number;
        workspace_id: number;
        nama: string;
        tipe: string;
        perilaku: string;
        jenis: string | null;
        aktif: boolean;
        trx_count: number;
      }>(
        `SELECT c.category_id::int, c.workspace_id::int, c.nama, c.tipe, c.perilaku, c.jenis, c.aktif,
                COUNT(t.transaction_id)::int AS trx_count
         FROM categories c
         LEFT JOIN transactions t ON t.category_id = c.category_id
         WHERE c.workspace_id = $1
         GROUP BY c.category_id
         ORDER BY c.aktif DESC, c.tipe ASC, c.nama ASC`,
        [workspaceId],
        "Daftar kategori & jumlah transaksi"
      );

      const detRes = await dbQuery<{
        detail_id: number;
        category_id: number;
        nama: string;
        aktif: boolean;
      }>(
        `SELECT d.detail_id::int, d.category_id::int, d.nama, d.aktif
         FROM details d
         JOIN categories c ON c.category_id = d.category_id
         WHERE c.workspace_id = $1
         ORDER BY d.aktif DESC, d.nama ASC`,
        [workspaceId],
        "Daftar rincian (details) per kategori"
      );

      const detailsByCat = new Map<number, typeof detRes.rows>();
      for (const d of detRes.rows) {
        const list = detailsByCat.get(d.category_id) ?? [];
        list.push(d);
        detailsByCat.set(d.category_id, list);
      }

      const categories = catRes.rows.map((c) => ({
        ...c,
        details: detailsByCat.get(c.category_id) ?? [],
      }));

      return NextResponse.json({ categories });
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
      const workspaceId = Number(body.workspace_id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Hanya ADMIN yang dapat menambah kategori/pocket." },
          { status: 403 }
        );
      }

      const nama = String(body.nama || "").trim();
      const tipe = body.tipe === "INCOME" ? "INCOME" : "EXPENSE";
      const perilaku =
        tipe === "INCOME"
          ? "PENGELUARAN"
          : body.perilaku === "SIMPANAN"
          ? "SIMPANAN"
          : "PENGELUARAN";
      const jenis = String(body.jenis || "").trim() || null;

      if (!nama) {
        return NextResponse.json({ error: "Nama kategori wajib diisi." }, { status: 400 });
      }
      if (perilaku === "SIMPANAN" && membership.tipe !== "PERSONAL") {
        return NextResponse.json(
          { error: "Perilaku SIMPANAN hanya berlaku untuk pocket pada mode PERSONAL." },
          { status: 400 }
        );
      }

      const res = await dbQuery(
        `INSERT INTO categories (workspace_id, nama, tipe, perilaku, jenis, aktif)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING category_id::int, workspace_id::int, nama, tipe, perilaku, jenis, aktif`,
        [workspaceId, nama, tipe, perilaku, jenis],
        "Tambah kategori / pocket baru"
      );

      return NextResponse.json({ category: res.rows[0] }, { status: 201 });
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
      const categoryId = Number(body.category_id);

      const existing = await dbQuery<{ workspace_id: number; nama: string; jenis: string | null; aktif: boolean }>(
        `SELECT workspace_id::int, nama, jenis, aktif FROM categories WHERE category_id = $1`,
        [categoryId],
        "Cari kategori untuk update"
      );
      if (existing.rowCount === 0) {
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
      }

      const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json({ error: "Hanya ADMIN yang dapat mengubah kategori." }, { status: 403 });
      }

      const nama = body.nama !== undefined ? String(body.nama).trim() : existing.rows[0].nama;
      const jenis = body.jenis !== undefined ? String(body.jenis).trim() || null : existing.rows[0].jenis;
      const aktif = typeof body.aktif === "boolean" ? body.aktif : existing.rows[0].aktif;

      const updated = await dbQuery(
        `UPDATE categories SET nama = $1, jenis = $2, aktif = $3
         WHERE category_id = $4
         RETURNING category_id::int, workspace_id::int, nama, tipe, perilaku, jenis, aktif`,
        [nama, jenis, aktif, categoryId],
        "Perbarui / soft-delete kategori"
      );

      return NextResponse.json({ category: updated.rows[0] });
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

      const categoryId = Number(req.nextUrl.searchParams.get("categoryId"));
      const existing = await dbQuery<{ workspace_id: number }>(
        `SELECT workspace_id::int FROM categories WHERE category_id = $1`,
        [categoryId],
        "Cek kepemilikan kategori"
      );
      if (existing.rowCount === 0) {
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
      }

      const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
      if (!membership || membership.role !== "ADMIN") {
        return NextResponse.json({ error: "Hanya ADMIN yang dapat menghapus kategori." }, { status: 403 });
      }

      // Sengaja langsung DELETE agar PostgreSQL ON DELETE RESTRICT bekerja nyata!
      await dbQuery(
        `DELETE FROM categories WHERE category_id = $1`,
        [categoryId],
        "Hapus kategori (uji ON DELETE RESTRICT)"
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
