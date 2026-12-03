import { NextResponse } from "next/server";
import { clearSqlLogs, getSqlLogs } from "@/lib/db";

export async function GET() {
  return NextResponse.json({ logs: getSqlLogs() });
}

export async function DELETE() {
  clearSqlLogs();
  return NextResponse.json({ ok: true });
}
