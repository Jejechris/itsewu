import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { withTransaction, withSqlTrace } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function POST(req: NextRequest) {
  return withSqlTrace(async (_req: Request) => {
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

    // Registration creates only the account. Workspace setup is an explicit next step.
    const created = await withTransaction("Registrasi Akun", async (tx) => {
      const result = await tx.query<{ user_id: number; nama: string; email: string }>(
        `INSERT INTO users (nama, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING user_id::int, nama, email`,
        [nama, email, hash], "Insert akun pengguna baru"
      );
      return { user: result.rows[0], needsWorkspace: true };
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
  })(req);
}
