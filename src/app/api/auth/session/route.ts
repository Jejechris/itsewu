import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { dbQuery } from "@/lib/db";
import {
  clearSessionCookie,
  getSessionUser,
  setSessionCookie,
} from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function GET(req: Request) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();

      const demoUsersRes = await dbQuery<{
        user_id: number;
        nama: string;
        email: string;
      }>(
        `SELECT user_id::int, nama, email FROM users ORDER BY user_id ASC`,
        [],
        "Daftar akun untuk Demo Switcher"
      );

      if (!user) {
        return NextResponse.json({
          user: null,
          workspaces: [],
          demoUsers: demoUsersRes.rows,
        });
      }

      const wsRes = await dbQuery(
        `SELECT w.workspace_id::int, w.nama, w.tipe, w.mode_anggota, w.iuran_aktif, wm.role
         FROM workspace_members wm
         JOIN workspaces w ON w.workspace_id = wm.workspace_id
         WHERE wm.user_id = $1
         ORDER BY (CASE WHEN w.tipe = 'PERSONAL' THEN 0 ELSE 1 END), w.workspace_id`,
        [user.user_id],
        "Daftar workspace milik pengguna"
      );

      return NextResponse.json({
        user,
        workspaces: wsRes.rows,
        demoUsers: demoUsersRes.rows,
      });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message },
        { status: formatted.status }
      );
    }
  })(req);
}

export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const body = await req.json();

      // Mode 1: Quick Demo Switch (khusus demo presentasi 10 menit)
      if (body.demoUserId) {
        const uid = Number(body.demoUserId);
        const uRes = await dbQuery<{ user_id: number; nama: string; email: string }>(
          `SELECT user_id::int, nama, email FROM users WHERE user_id = $1`,
          [uid],
          "Demo switch akun pengguna"
        );
        if (uRes.rowCount === 0) {
          return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
        }
        await setSessionCookie(uRes.rows[0].user_id);
        return NextResponse.json({ user: uRes.rows[0] });
      }

      // Mode 2: Login normal menggunakan LOWER(email) agar memakai index uq_users_email_lower
      const email = String(body.email || "").trim();
      const password = String(body.password || "");
      if (!email || !password) {
        return NextResponse.json(
          { error: "Email dan password wajib diisi." },
          { status: 400 }
        );
      }

      const res = await dbQuery<{
        user_id: number;
        nama: string;
        email: string;
        password_hash: string;
      }>(
        `SELECT user_id::int, nama, email, password_hash
         FROM users
         WHERE LOWER(email) = LOWER($1)`,
        [email],
        "Autentikasi login (index LOWER(email))"
      );

      const found = res.rows[0];
      if (!found) {
        return NextResponse.json(
          { error: "Email atau password salah." },
          { status: 401 }
        );
      }

      const isSeedDemo = found.password_hash.startsWith("$2b$10$demo_hash_");
      const valid = isSeedDemo
        ? password === "demo123"
        : await bcrypt.compare(password, found.password_hash);

      if (!valid) {
        return NextResponse.json(
          { error: "Email atau password salah. (Password akun seed: demo123)" },
          { status: 401 }
        );
      }

      await setSessionCookie(found.user_id);
      return NextResponse.json({
        user: { user_id: found.user_id, nama: found.nama, email: found.email },
      });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json(
        { error: formatted.message },
        { status: formatted.status }
      );
    }
  })(req);
}

export async function DELETE(req: Request) {
  return withSqlTrace(async (_traceReq: Request) => {
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  })(req);
}
