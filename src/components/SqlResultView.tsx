"use client";

import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";

export interface StatementResult {
  command: string;
  rowCount: number | null;
  fields: string[];
  rows: Record<string, unknown>[];
}

export interface ConsoleResultState {
  ok: boolean;
  durationMs?: number;
  mutated?: boolean;
  statements?: StatementResult[];
  error?: string;
  rawError?: string;
  code?: string | null;
  constraint?: string | null;
  detail?: string | null;
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function SqlResultView({
  result,
  expectError = false,
  compact = false,
}: {
  result: ConsoleResultState;
  expectError?: boolean;
  compact?: boolean;
}) {
  if (result.ok) {
    return (
      <div className="space-y-2">
        <div className="p-2.5 rounded-xl bg-[var(--status-positive-bg)] border border-[var(--status-positive-border)] text-[var(--status-positive)] text-xs flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {result.mutated
              ? "Berhasil & UI aplikasi diperbarui."
              : "Query berhasil dieksekusi."}
          </span>
          {result.durationMs !== undefined && (
            <span className="font-mono text-[11px] tabular-nums shrink-0">
              {result.durationMs} ms
            </span>
          )}
        </div>

        {(result.statements ?? []).map((st, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="px-2.5 py-1.5 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono">
              <span className="font-semibold text-[var(--ink-primary)]">{st.command}</span>
              <span className="text-[var(--ink-muted)] tabular-nums">
                {st.rows.length > 0
                  ? `${st.rows.length} baris`
                  : st.rowCount !== null
                  ? `${st.rowCount} terpengaruh`
                  : "OK"}
              </span>
            </div>

            {st.rows.length > 0 && st.fields.length > 0 && (
              <div className={`${compact ? "max-h-36" : "max-h-60"} overflow-auto`}>
                <table className="w-full text-left border-collapse text-[11px] font-mono">
                  <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                    <tr>
                      {st.fields.map((col) => (
                        <th
                          key={col}
                          className="px-2 py-1 font-semibold border-b border-[var(--border-default)] whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {st.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b border-[var(--border-subtle)] last:border-none hover:bg-[var(--bg-canvas)]"
                      >
                        {st.fields.map((col) => (
                          <td
                            key={col}
                            className="px-2 py-1 text-[var(--ink-primary)] whitespace-nowrap max-w-[190px] truncate"
                            title={formatCellValue(row[col])}
                          >
                            {formatCellValue(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
        expectError
          ? "bg-[var(--status-positive-bg)] border-[var(--status-positive-border)] text-[var(--status-positive)]"
          : "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]"
      }`}
    >
      <div className="flex items-start gap-2 font-semibold">
        {expectError ? (
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span>
          {expectError
            ? `PASS (Constraint Bekerja): ${result.error || "Data ilegal ditolak PostgreSQL."}`
            : result.error || "Query ditolak PostgreSQL."}
        </span>
      </div>
      {(result.code || result.constraint) && (
        <div className="font-mono text-[11px] opacity-90">
          {result.code ? `SQLSTATE: ${result.code}` : ""}
          {result.code && result.constraint ? " · " : ""}
          {result.constraint ? `Constraint: ${result.constraint}` : ""}
        </div>
      )}
      {result.rawError && (
        <pre className="font-mono text-[10px] whitespace-pre-wrap break-all bg-[var(--bg-surface)]/80 text-[var(--ink-primary)] p-2 rounded-lg border border-[var(--border-subtle)] max-h-24 overflow-auto">
          {result.rawError}
        </pre>
      )}
      {result.detail && (
        <div className="font-mono text-[10px] opacity-90">DETAIL: {result.detail}</div>
      )}
    </div>
  );
}
