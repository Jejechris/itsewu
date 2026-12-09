import { workspaceSetup, starterCategories } from "@/lib/workspace-setup";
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
      let setup;
      try { setup = workspaceSetup(body); }
      catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
      const config = setup;
      const ws = await withTransaction("Siapkan Workspace", async (tx) => {
        // Serialize setup for the same user, including retries from another tab.
        await tx.query("SELECT pg_advisory_xact_lock($1)", [user.user_id], "Kunci setup pengguna");
        if (config.onboarding) {
          const existing = await tx.query(
            `SELECT w.workspace_id::int, w.nama, w.tipe, w.mode_anggota, w.iuran_aktif
             FROM workspaces w JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
             WHERE wm.user_id = $1 ORDER BY w.workspace_id LIMIT 1`, [user.user_id], "Cek setup yang sudah selesai"
          );
          if (existing.rows.length) return existing.rows[0];
        }
        const wsRes = await tx.query(
          `INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING workspace_id::int, nama, tipe, mode_anggota, iuran_aktif`,
          [config.nama, config.tipe, config.mode, config.iuran, user.user_id], "Buat workspace pilihan pengguna"
        );
        const created = wsRes.rows[0];
        await tx.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'ADMIN')`,
          [created.workspace_id, user.user_id], "Tambahkan pemilik workspace"
        );
        if (config.starters) {
          for (const cat of starterCategories(config.tipe, config.iuran)) {
            const result = await tx.query(
              `INSERT INTO categories (workspace_id, nama, tipe, perilaku, aktif)
               VALUES ($1, $2, $3, $4, TRUE) RETURNING category_id::int`,
              [created.workspace_id, cat.nama, cat.tipe, cat.perilaku], "Siapkan kategori awal"
            );
            for (const detail of cat.details) await tx.query(
              "INSERT INTO details (category_id, nama, aktif) VALUES ($1, $2, TRUE)",
              [result.rows[0].category_id, detail], "Siapkan rincian kategori"
            );
          }
        }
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
