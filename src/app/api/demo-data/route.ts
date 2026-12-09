import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSessionUser, clearSessionCookie } from "@/lib/auth";
import { dbQuery, clearDemoDatabase, resetDemoDatabase, withSqlTrace } from "@/lib/db";
import { createDemoAccess, verifyDemoAccess } from "@/lib/demo-access";
import { formatPgError } from "@/lib/pg-error";

const COOKIE = "itsewu_demo_access";
async function canManage() {
  if (process.env.ALLOW_SQL_CONSOLE === "false") return false;
  const jar = await cookies();
  if (verifyDemoAccess(jar.get(COOKIE)?.value)) return true;
  const user = await getSessionUser();
  if (!user) return false;
  const result = await dbQuery("SELECT 1 FROM workspace_members WHERE user_id = $1 AND role = 'ADMIN' LIMIT 1", [user.user_id], "Otorisasi pengelolaan demo");
  return result.rows.length > 0;
}
export async function GET() {
  try {
    const result = await dbQuery("SELECT NOT EXISTS (SELECT 1 FROM users) AS empty", [], "Status database demo");
    return NextResponse.json({ empty: result.rows[0]?.empty === true, canManage: await canManage() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ error: formatPgError(error).message }, { status: 500 }); }
}
export async function POST(req: NextRequest) {
  return withSqlTrace(async (_req: Request) => {
    try {
      const origin = req.headers.get("origin");
      if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Asal permintaan tidak sesuai." }, { status: 403 });
      if (!(await canManage())) return NextResponse.json({ error: "Masuk sebagai admin workspace untuk mengelola data demo. Akses pemulihan tetap tersedia setelah data dikosongkan." }, { status: 403 });
      const body = await req.json();
      if (!["clear", "load"].includes(body.action)) return NextResponse.json({ error: "Aksi data demo tidak valid." }, { status: 400 });
      if (body.action === "clear" && body.confirm !== "KOSONGKAN") return NextResponse.json({ error: "Konfirmasi pengosongan diperlukan." }, { status: 400 });
      // Issue a narrow recovery capability before deleting the account/session.
      const jar = await cookies();
      jar.set(COOKIE, createDemoAccess(), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 86400 });
      const result = body.action === "clear" ? await clearDemoDatabase() : await resetDemoDatabase();
      await clearSessionCookie();
      return NextResponse.json({ ok: true, action: body.action, ...result });
    } catch (error) { const formatted = formatPgError(error); return NextResponse.json({ ok: false, error: formatted.message }, { status: formatted.status }); }
  })(req);
}
