import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery, withTransaction } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();
      const nama = String(body.nama || "").trim();
      const modeAnggota = body.mode_anggota === "AJUKAN" ? "AJUKAN" : "LIHAT";
      const iuranAktif = Boolean(body.iuran_aktif);

      if (!nama) {
        return NextResponse.json({ error: "Nama organisasi wajib diisi." }, { status: 400 });
      }

      const ws = await withTransaction("Buat Workspace Organisasi", async (tx) => {
        const wsRes = await tx.query(
          `INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
           VALUES ($1, 'ORGANISASI', $2, $3, $4)
           RETURNING workspace_id::int, nama, tipe, mode_anggota, iuran_aktif`,
          [nama, modeAnggota, iuranAktif, user.user_id],
          "Insert workspace ORGANISASI"
        );
        const created = wsRes.rows[0];

        await tx.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role)
           VALUES ($1, $2, 'ADMIN')`,
          [created.workspace_id, user.user_id],
          "Tambahkan pembuat sebagai ADMIN"
        );
        return created;
      });

      return NextResponse.json({ workspace: ws }, { status: 201 });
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
      const workspaceId = Number(body.workspace_id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);

      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "ORGANISASI") {
        return NextResponse.json(
          { error: "Hanya ADMIN organisasi yang dapat mengubah pengaturan ini." },
          { status: 403 }
        );
      }

      const modeAnggota = body.mode_anggota ?? membership.mode_anggota;
      const iuranAktif =
        typeof body.iuran_aktif === "boolean" ? body.iuran_aktif : membership.iuran_aktif;

      const updated = await dbQuery(
        `UPDATE workspaces
         SET mode_anggota = $1, iuran_aktif = $2
         WHERE workspace_id = $3
         RETURNING workspace_id::int, nama, tipe, mode_anggota, iuran_aktif`,
        [modeAnggota, iuranAktif, workspaceId],
        "Perbarui pengaturan organisasi"
      );

      return NextResponse.json({ workspace: updated.rows[0] });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}
