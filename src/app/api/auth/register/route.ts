import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { withTransaction } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const nama = String(body.nama || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!nama || !email || password.length < 4) {
      return NextResponse.json(
        { error: "Nama, email valid, dan password (minimal 4 karakter) wajib diisi." },
        { status: 400 }
      );
    }

    const hash = await bcrypt.hash(password, 10);

    // Transaksi atomik: buat user -> buat workspace PERSONAL -> jadikan ADMIN
    const created = await withTransaction("Registrasi Akun + Workspace Personal", async (tx) => {
      const uRes = await tx.query<{ user_id: number; nama: string; email: string }>(
        `INSERT INTO users (nama, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING user_id::int, nama, email`,
        [nama, email, hash],
        "Insert akun pengguna baru"
      );
      const user = uRes.rows[0];

      const wsRes = await tx.query<{ workspace_id: number }>(
        `INSERT INTO workspaces (nama, tipe, mode_anggota, iuran_aktif, created_by)
         VALUES ($1, 'PERSONAL', NULL, FALSE, $2)
         RETURNING workspace_id::int`,
        [`Keuangan Pribadi ${nama.split(" ")[0]}`, user.user_id],
        "Buat workspace PERSONAL otomatis"
      );
      const wsId = wsRes.rows[0].workspace_id;

      await tx.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, 'ADMIN')`,
        [wsId, user.user_id],
        "Daftarkan pemilik sebagai ADMIN"
      );

      return { user, workspaceId: wsId };
    });

    await setSessionCookie(created.user.user_id);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const formatted = formatPgError(err);
    return NextResponse.json(
      { error: formatted.message, constraint: formatted.constraint },
      { status: formatted.status }
    );
  }
}
