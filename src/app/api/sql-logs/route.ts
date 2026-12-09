import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import {
  clearSqlLogs,
  executeConsoleSql,
  getSqlLogs,
  resetDemoDatabase,
} from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function GET(req: Request) {
  return withSqlTrace(async (_traceReq: Request) => {
    return NextResponse.json({ logs: getSqlLogs() });
  })(req);
}

export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) {
        return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });
      }

      if (process.env.ALLOW_SQL_CONSOLE === "false") {
        return NextResponse.json(
          { error: "Konsol SQL dinonaktifkan oleh konfigurasi server." },
          { status: 403 }
        );
      }

      const body = (await req.json()) as {
        action?: unknown;
        sql?: unknown;
        label?: unknown;
      };

      if (body.action === "reset-demo") {
        const resetRes = await resetDemoDatabase();
        return NextResponse.json({ ok: true, mutated: true, ...resetRes });
      }

      const sql = typeof body.sql === "string" ? body.sql.trim() : "";
      if (!sql) {
        return NextResponse.json(
          { error: "Masukkan perintah SQL terlebih dahulu." },
          { status: 400 }
        );
      }

      const label =
        typeof body.label === "string" && body.label.trim()
          ? body.label.trim().slice(0, 80)
          : "[CONSOLE] Simulasi SQL";

      const result = await executeConsoleSql(sql, label);
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      const formatted = formatPgError(err);
      const pgErr = err as {
        code?: string;
        constraint?: string;
        detail?: string;
        message?: string;
      };
      return NextResponse.json(
        {
          ok: false,
          error: formatted.message,
          rawError: pgErr?.message || (err instanceof Error ? err.message : String(err)),
          code: pgErr?.code ?? null,
          constraint: pgErr?.constraint ?? null,
          detail: pgErr?.detail ?? null,
        },
        { status: 400 }
      );
    }
  })(req);
}

export async function DELETE(req: Request) {
  return withSqlTrace(async (_traceReq: Request) => {
    clearSqlLogs();
    return NextResponse.json({ ok: true });
  })(req);
}
