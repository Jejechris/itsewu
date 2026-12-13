import crypto from "crypto";
import { cookies } from "next/headers";
import { dbQuery } from "./db";

const COOKIE_NAME = "itsewu_session";
const SECRET = process.env.SESSION_SECRET || "itsewu-fp-sbd-local-secret-key";

function sign(userId: string): string {
  const sig = crypto.createHmac("sha256", SECRET).update(userId).digest("hex");
  return `${userId}.${sig}`;
}

function verify(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [uid, sig] = parts;
  const expected = crypto.createHmac("sha256", SECRET).update(uid).digest("hex");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  const num = Number(uid);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function setSessionCookie(userId: number) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, sign(String(userId)), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

export interface SessionUser {
  user_id: number;
  nama: string;
  email: string;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  const userId = verify(raw);
  if (!userId) return null;

  const res = await dbQuery<SessionUser>(
    `SELECT user_id::int, nama, email FROM users WHERE user_id = $1`,
    [userId],
    "Cek sesi pengguna"
  );
  return res.rows[0] ?? null;
}

export interface WorkspaceMembership {
  workspace_id: number;
  nama: string;
  tipe: "PERSONAL" | "ORGANISASI";
  mode_anggota: "LIHAT" | "AJUKAN" | null;
  iuran_aktif: boolean;
  role: "ADMIN" | "MEMBER";
}

export async function getWorkspaceMembership(
  workspaceId: number,
  userId: number,
  query: typeof dbQuery = dbQuery
): Promise<WorkspaceMembership | null> {
  const res = await query<WorkspaceMembership>(
    `SELECT w.workspace_id::int, w.nama, w.tipe, w.mode_anggota, w.iuran_aktif, wm.role
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
     WHERE w.workspace_id = $1 AND wm.user_id = $2`,
    [workspaceId, userId],
    "Cek hak akses workspace"
  );
  return res.rows[0] ?? null;
}
