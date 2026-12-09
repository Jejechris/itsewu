import { AsyncLocalStorage } from "node:async_hooks";
import fs from "fs";
import path from "path";
import { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";

export interface SqlLogEntry {
  id: number;
  timestamp: string;
  label: string;
  sql: string;
  params: unknown[];
  durationMs: number;
  rowCount: number | null;
  status: "OK" | "ERROR";
  error?: string;
}

const requestTrace = new AsyncLocalStorage<SqlLogEntry[]>();
export function withSqlTrace<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => requestTrace.run([], async () => {
    const response = await handler(...args);
    // Trace is opt-in and disabled along with the demo SQL console.
    const req = args[0] as Request | undefined;
    if (process.env.ALLOW_SQL_CONSOLE === "false" || req?.headers?.get("x-itsewu-tour") !== "1") return response;
    if (!response.headers.get("content-type")?.includes("application/json")) return response;
    const body = await response.json();
    return new Response(JSON.stringify({ ...body, __sqlTrace: requestTrace.getStore() ?? [] }), {
      status: response.status, headers: response.headers,
    });
  });
}

const globalForPg = globalThis as unknown as {
  itsewuPool?: Pool;
  itsewuSqlLogs?: SqlLogEntry[];
  itsewuLogSeq?: number;
};

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres:itsewu_dev_password@localhost:5432/itsewu_db";

const isLocalHost =
  connectionString.includes("localhost") ||
  connectionString.includes("127.0.0.1") ||
  connectionString.includes("itsewu_postgres");

export const pool: Pool =
  globalForPg.itsewuPool ??
  new Pool({
    connectionString,
    max: 10,
    // Otomatis aktifkan SSL saat terhubung ke cloud PostgreSQL (mis. Supabase/Neon)
    ssl: isLocalHost ? false : { rejectUnauthorized: false },
  });

if (process.env.NODE_ENV !== "production") {
  globalForPg.itsewuPool = pool;
}

function getLogStore(): SqlLogEntry[] {
  if (!globalForPg.itsewuSqlLogs) {
    globalForPg.itsewuSqlLogs = [];
  }
  return globalForPg.itsewuSqlLogs;
}

function pushLog(entry: Omit<SqlLogEntry, "id" | "timestamp">) {
  const store = getLogStore();
  globalForPg.itsewuLogSeq = (globalForPg.itsewuLogSeq ?? 0) + 1;
  const log = {
    ...entry,
    params: /^\s*(INSERT|UPDATE)[\s\S]*password_hash/i.test(entry.sql) ? entry.params.map(() => "[disembunyikan]") : entry.params,
    id: globalForPg.itsewuLogSeq,
    timestamp: new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };
  requestTrace.getStore()?.push(log);
  store.unshift(log);
  if (store.length > 40) {
    store.length = 40;
  }
}

export function getSqlLogs(): SqlLogEntry[] {
  return getLogStore();
}

export function clearSqlLogs(): void {
  globalForPg.itsewuSqlLogs = [];
}

function cleanSql(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  label = "SQL Query"
): Promise<QueryResult<T>> {
  const start = performance.now();
  try {
    const res = await pool.query<T>(sql, params);
    pushLog({
      label,
      sql: cleanSql(sql),
      params,
      durationMs: Math.round((performance.now() - start) * 10) / 10,
      rowCount: res.rowCount,
      status: "OK",
    });
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    pushLog({
      label,
      sql: cleanSql(sql),
      params,
      durationMs: Math.round((performance.now() - start) * 10) / 10,
      rowCount: null,
      status: "ERROR",
      error: message,
    });
    throw err;
  }
}

export interface TxClient {
  query: <T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
    stepLabel?: string
  ) => Promise<QueryResult<T>>;
}

export async function withTransaction<T>(
  txLabel: string,
  fn: (tx: TxClient) => Promise<T>
): Promise<T> {
  const client: PoolClient = await pool.connect();
  const txStart = performance.now();

  const trackedClient: TxClient = {
    async query<R extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = [],
      stepLabel = txLabel
    ) {
      const start = performance.now();
      try {
        const res = await client.query<R>(sql, params);
        pushLog({
          label: `[TX] ${stepLabel}`,
          sql: cleanSql(sql),
          params,
          durationMs: Math.round((performance.now() - start) * 10) / 10,
          rowCount: res.rowCount,
          status: "OK",
        });
        return res;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        pushLog({
          label: `[TX] ${stepLabel}`,
          sql: cleanSql(sql),
          params,
          durationMs: Math.round((performance.now() - start) * 10) / 10,
          rowCount: null,
          status: "ERROR",
          error: message,
        });
        throw err;
      }
    },
  };

  try {
    await client.query("BEGIN");
    pushLog({
      label: `[TX BEGIN] ${txLabel}`,
      sql: "BEGIN;",
      params: [],
      durationMs: 0,
      rowCount: 0,
      status: "OK",
    });

    const result = await fn(trackedClient);

    await client.query("COMMIT");
    pushLog({
      label: `[TX COMMIT] ${txLabel}`,
      sql: "COMMIT;",
      params: [],
      durationMs: Math.round((performance.now() - txStart) * 10) / 10,
      rowCount: 0,
      status: "OK",
    });

    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    pushLog({
      label: `[TX ROLLBACK] ${txLabel}`,
      sql: "ROLLBACK;",
      params: [],
      durationMs: Math.round((performance.now() - txStart) * 10) / 10,
      rowCount: 0,
      status: "ERROR",
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  } finally {
    client.release();
  }
}

export interface ConsoleStatementResult {
  command: string;
  rowCount: number | null;
  fields: string[];
  rows: Record<string, unknown>[];
}

export interface ConsoleSqlResponse {
  durationMs: number;
  mutated: boolean;
  statements: ConsoleStatementResult[];
}

function normalizeQueryResult(res: QueryResult): ConsoleStatementResult {
  return {
    command: res.command || "SQL",
    rowCount: res.rowCount ?? null,
    fields: Array.isArray(res.fields) ? res.fields.map((f) => f.name) : [],
    rows: Array.isArray(res.rows) ? (res.rows as Record<string, unknown>[]) : [],
  };
}

export async function executeConsoleSql(
  sql: string,
  logLabel = "[CONSOLE] Simulasi SQL"
): Promise<ConsoleSqlResponse> {
  const trimmed = sql.trim();
  const client: PoolClient = await pool.connect();
  const start = performance.now();

  try {
    const raw = await client.query(trimmed);
    const list = Array.isArray(raw) ? raw : [raw];
    const statements = list.map(normalizeQueryResult);

    // Ensure an unclosed BEGIN in user-typed SQL never leaks an open transaction back to the pool
    if (/\bBEGIN\b/i.test(trimmed) && !/\b(COMMIT|END|ROLLBACK)\b/i.test(trimmed)) {
      await client.query("ROLLBACK").catch(() => {});
    }

    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    const totalRows = statements.reduce(
      (acc, st) => acc + (st.rows.length > 0 ? st.rows.length : st.rowCount ?? 0),
      0
    );
    const mutated =
      statements.some((st) =>
        ["INSERT", "UPDATE", "DELETE", "CREATE", "ALTER", "DROP", "TRUNCATE"].includes(
          st.command.toUpperCase()
        )
      ) && !/\bROLLBACK\b/i.test(trimmed);

    pushLog({
      label: logLabel,
      sql: cleanSql(trimmed),
      params: [],
      durationMs,
      rowCount: totalRows,
      status: "OK",
    });

    return { durationMs, mutated, statements };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    const message = err instanceof Error ? err.message : String(err);

    pushLog({
      label: logLabel,
      sql: cleanSql(trimmed),
      params: [],
      durationMs,
      rowCount: null,
      status: "ERROR",
      error: message,
    });

    throw err;
  } finally {
    client.release();
  }
}

export async function resetDemoDatabase(): Promise<{ durationMs: number }> {
  const start = performance.now();
  const client: PoolClient = await pool.connect();
  const files = ["01_ddl.sql", "02_seed.sql", "03_views.sql"];

  try {
    const scripts = files.map(file => fs.readFileSync(path.join(process.cwd(), "sql", file), "utf8")
      .replace(/^[ \t]*(BEGIN|COMMIT);[ \t]*\r?$/gm, ""));
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(8675309)");
    for (const script of scripts) await client.query(script);
    await client.query("COMMIT");
    clearSqlLogs();
    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    pushLog({
      label: "[RESET] Reset Data Demo",
      sql: "-- Menjalankan ulang 01_ddl.sql -> 02_seed.sql -> 03_views.sql",
      params: [],
      durationMs,
      rowCount: null,
      status: "OK",
    });
    return { durationMs };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    const durationMs = Math.round((performance.now() - start) * 10) / 10;
    pushLog({
      label: "[RESET] Reset Data Demo",
      sql: "-- Gagal reset data demo",
      params: [],
      durationMs,
      rowCount: null,
      status: "ERROR",
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  } finally {
    client.release();
  }
}

export async function clearDemoDatabase(): Promise<{ durationMs: number }> {
  const start = performance.now();
  await withTransaction("Kosongkan data demo", async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(8675309)");
    await tx.query(`TRUNCATE TABLE iuran_shares, iuran, goal_contributions, financial_goals,
      budgets, transactions, details, categories, workspace_members, workspaces, users RESTART IDENTITY CASCADE`, [], "Hapus isi, pertahankan skema dan VIEW");
  });
  clearSqlLogs();
  return { durationMs: Math.round((performance.now() - start) * 10) / 10 };
}
