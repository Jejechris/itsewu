import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const { id } = await context.params;
      const workspaceId = Number(id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership) {
        return NextResponse.json({ error: "Akses workspace ditolak." }, { status: 403 });
      }

      const res = await dbQuery(
        `SELECT wm.workspace_id::int, wm.user_id::int, u.nama, u.email, wm.role, wm.joined_at
         FROM workspace_members wm
         JOIN users u ON u.user_id = wm.user_id
         WHERE wm.workspace_id = $1
         ORDER BY wm.role ASC, u.nama ASC`,
        [workspaceId],
        "Daftar anggota workspace"
      );

      return NextResponse.json({ members: res.rows });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(_req);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const { id } = await context.params;
      const workspaceId = Number(id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "ORGANISASI") {
        return NextResponse.json(
          { error: "Hanya ADMIN organisasi yang dapat menambah anggota." },
          { status: 403 }
        );
      }

      const body = await req.json();
      const email = String(body.email || "").trim();
      const role = body.role === "ADMIN" ? "ADMIN" : "MEMBER";

      const targetRes = await dbQuery<{ user_id: number }>(
        `SELECT user_id::int FROM users WHERE LOWER(email) = LOWER($1)`,
        [email],
        "Cari pengguna berdasarkan email"
      );
      if (targetRes.rowCount === 0) {
        return NextResponse.json(
          { error: `Pengguna dengan email "${email}" belum terdaftar.` },
          { status: 404 }
        );
      }

      await dbQuery(
        `INSERT INTO workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3)`,
        [workspaceId, targetRes.rows[0].user_id, role],
        "Tambah anggota workspace organisasi"
      );

      return NextResponse.json({ ok: true }, { status: 201 });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status: formatted.status }
      );
    }
  })(req);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const { id } = await context.params;
      const workspaceId = Number(id);
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "ORGANISASI") {
        return NextResponse.json(
          { error: "Hanya ADMIN organisasi yang dapat menghapus anggota." },
          { status: 403 }
        );
      }

      const targetUserId = Number(req.nextUrl.searchParams.get("userId"));

      // Validasi minimal 1 ADMIN aktif tersisa
      const adminsRes = await dbQuery<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM workspace_members
         WHERE workspace_id = $1 AND role = 'ADMIN' AND user_id <> $2`,
        [workspaceId, targetUserId],
        "Cek sisa ADMIN aktif"
      );
      if (Number(adminsRes.rows[0].total) < 1) {
        return NextResponse.json(
          { error: "Organisasi wajib memiliki minimal satu ADMIN aktif." },
          { status: 400 }
        );
      }

      await dbQuery(
        `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
        [workspaceId, targetUserId],
        "Hapus keanggotaan workspace"
      );

      return NextResponse.json({ ok: true });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(req);
}
