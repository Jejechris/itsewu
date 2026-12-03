import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

    const body = await req.json();
    const categoryId = Number(body.category_id);
    const nama = String(body.nama || "").trim();

    if (!nama) {
      return NextResponse.json({ error: "Nama rincian wajib diisi." }, { status: 400 });
    }

    const cat = await dbQuery<{ workspace_id: number }>(
      `SELECT workspace_id::int FROM categories WHERE category_id = $1`,
      [categoryId],
      "Cek kategori induk rincian"
    );
    if (cat.rowCount === 0) {
      return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
    }

    const membership = await getWorkspaceMembership(cat.rows[0].workspace_id, user.user_id);
    if (!membership || membership.role !== "ADMIN") {
      return NextResponse.json({ error: "Hanya ADMIN yang dapat menambah rincian." }, { status: 403 });
    }

    const res = await dbQuery(
      `INSERT INTO details (category_id, nama, aktif)
       VALUES ($1, $2, TRUE)
       RETURNING detail_id::int, category_id::int, nama, aktif`,
      [categoryId, nama],
      "Tambah rincian (details) baru"
    );

    return NextResponse.json({ detail: res.rows[0] }, { status: 201 });
  } catch (err) {
    const formatted = formatPgError(err);
    return NextResponse.json(
      { error: formatted.message, constraint: formatted.constraint },
      { status: formatted.status }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

    const body = await req.json();
    const detailId = Number(body.detail_id);

    const existing = await dbQuery<{ workspace_id: number; aktif: boolean; nama: string }>(
      `SELECT c.workspace_id::int, d.aktif, d.nama
       FROM details d
       JOIN categories c ON c.category_id = d.category_id
       WHERE d.detail_id = $1`,
      [detailId],
      "Cek rincian untuk update"
    );
    if (existing.rowCount === 0) {
      return NextResponse.json({ error: "Rincian tidak ditemukan." }, { status: 404 });
    }

    const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
    if (!membership || membership.role !== "ADMIN") {
      return NextResponse.json({ error: "Hanya ADMIN yang dapat mengubah rincian." }, { status: 403 });
    }

    const aktif = typeof body.aktif === "boolean" ? body.aktif : existing.rows[0].aktif;
    const nama = body.nama !== undefined ? String(body.nama).trim() : existing.rows[0].nama;

    const updated = await dbQuery(
      `UPDATE details SET nama = $1, aktif = $2 WHERE detail_id = $3
       RETURNING detail_id::int, category_id::int, nama, aktif`,
      [nama, aktif, detailId],
      "Perbarui / soft-delete rincian"
    );

    return NextResponse.json({ detail: updated.rows[0] });
  } catch (err) {
    const formatted = formatPgError(err);
    return NextResponse.json(
      { error: formatted.message, constraint: formatted.constraint },
      { status: formatted.status }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

    const detailId = Number(req.nextUrl.searchParams.get("detailId"));
    const existing = await dbQuery<{ workspace_id: number }>(
      `SELECT c.workspace_id::int
       FROM details d
       JOIN categories c ON c.category_id = d.category_id
       WHERE d.detail_id = $1`,
      [detailId],
      "Cek kepemilikan rincian"
    );
    if (existing.rowCount === 0) {
      return NextResponse.json({ error: "Rincian tidak ditemukan." }, { status: 404 });
    }

    const membership = await getWorkspaceMembership(existing.rows[0].workspace_id, user.user_id);
    if (!membership || membership.role !== "ADMIN") {
      return NextResponse.json({ error: "Hanya ADMIN yang dapat menghapus rincian." }, { status: 403 });
    }

    await dbQuery(
      `DELETE FROM details WHERE detail_id = $1`,
      [detailId],
      "Hapus rincian (uji ON DELETE RESTRICT)"
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    const formatted = formatPgError(err);
    return NextResponse.json(
      { error: formatted.message, constraint: formatted.constraint },
      { status: formatted.status }
    );
  }
}
