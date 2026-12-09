"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Play,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import type { SqlLogItem, WorkspaceInfo } from "@/types/itsewu";
import { SlideOverSheet } from "./ui/SlideOverSheet";

interface SqlInspectorProps {
  open: boolean;
  logs: SqlLogItem[];
  workspace?: WorkspaceInfo | null;
  onClose: () => void;
  onRefresh: () => void;
  onClear: () => void;
  onDatabaseMutated?: () => Promise<void>;
}

type InspectorTab = "logs" | "console";
type LogFilter = "all" | "tx" | "error";

interface StatementResult {
  command: string;
  rowCount: number | null;
  fields: string[];
  rows: Record<string, unknown>[];
}

interface ConsoleResultState {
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

export function SqlInspector({
  open,
  logs,
  workspace,
  onClose,
  onRefresh,
  onClear,
  onDatabaseMutated,
}: SqlInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("logs");
  const [filter, setFilter] = useState<LogFilter>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Interactive SQL Console state
  const [sqlInput, setSqlInput] = useState(
    `SELECT * FROM v_cashflow_workspace ORDER BY workspace_id;`
  );
  const [running, setRunning] = useState(false);
  const [consoleResult, setConsoleResult] = useState<ConsoleResultState | null>(null);

  const presets = useMemo(() => {
    const wsId = workspace?.workspace_id ?? 1;
    const wsLabel = workspace?.nama ?? "Workspace Aktif";
    return [
      {
        label: "Cek View Cashflow",
        sql: `SELECT * FROM v_cashflow_workspace ORDER BY workspace_id;`,
      },
      {
        label: "Inject Transaksi (+UI)",
        sql: `-- Tambah pengeluaran ke "${wsLabel}" & lihat UI langsung berubah\nINSERT INTO transactions (\n  category_id, detail_id, tipe, amount, tanggal, keterangan,\n  status, created_by, approved_by, approved_at\n)\nSELECT\n  c.category_id,\n  NULL,\n  'EXPENSE',\n  35000.00,\n  CURRENT_DATE,\n  'Simulasi Inject SQL Dosen',\n  'APPROVED',\n  wm.user_id,\n  wm.user_id,\n  NOW()\nFROM categories c\nJOIN workspace_members wm ON wm.workspace_id = c.workspace_id\nWHERE c.workspace_id = ${wsId}\n  AND c.tipe = 'EXPENSE'\n  AND c.perilaku = 'PENGELUARAN'\n  AND c.aktif = TRUE\nORDER BY c.category_id\nLIMIT 1\nRETURNING transaction_id, category_id, tipe, amount, tanggal, keterangan, status;`,
      },
      {
        label: "Geser Limit (ACID)",
        sql: `BEGIN;\n  UPDATE budgets b\n  SET limit_amount = limit_amount - 50000\n  FROM categories c\n  JOIN workspaces w ON w.workspace_id = c.workspace_id\n  WHERE b.category_id = c.category_id\n    AND w.nama = 'Keuangan Pribadi Jesen'\n    AND c.nama = 'Transportasi';\n\n  UPDATE budgets b\n  SET limit_amount = limit_amount + 50000\n  FROM categories c\n  JOIN workspaces w ON w.workspace_id = c.workspace_id\n  WHERE b.category_id = c.category_id\n    AND w.nama = 'Keuangan Pribadi Jesen'\n    AND c.nama = 'Hiburan & Nongkrong';\nCOMMIT;\n\nSELECT nama_kategori, limit_amount, realisasi, sisa_limit, status_anggaran\nFROM v_status_budget\nWHERE nama_workspace = 'Keuangan Pribadi Jesen'\nORDER BY budget_id;`,
      },
      {
        label: "Uji ROLLBACK",
        sql: `BEGIN;\n  INSERT INTO transactions (\n    category_id, detail_id, tipe, amount, tanggal, keterangan,\n    status, created_by, approved_by, approved_at\n  )\n  SELECT c.category_id, NULL, 'EXPENSE', 99000.00, CURRENT_DATE,\n         'Uji ROLLBACK (tidak boleh tersimpan)', 'APPROVED', wm.user_id, wm.user_id, NOW()\n  FROM categories c\n  JOIN workspace_members wm ON wm.workspace_id = c.workspace_id\n  WHERE c.workspace_id = ${wsId} AND c.tipe = 'EXPENSE'\n  LIMIT 1;\nROLLBACK;\n\nSELECT COUNT(*) AS jumlah_transaksi_rollback\nFROM transactions\nWHERE keterangan = 'Uji ROLLBACK (tidak boleh tersimpan)';`,
      },
      {
        label: "Error: Nominal <= 0",
        sql: `-- Negative Test: wajib ditolak chk_transactions_amount_pos\nINSERT INTO transactions (\n  category_id, detail_id, tipe, amount, tanggal, keterangan,\n  status, created_by, approved_by, approved_at\n)\nSELECT c.category_id, NULL, 'EXPENSE', -50000.00, CURRENT_DATE,\n       'Nominal negatif harus ditolak', 'APPROVED', wm.user_id, wm.user_id, NOW()\nFROM categories c\nJOIN workspace_members wm ON wm.workspace_id = c.workspace_id\nWHERE c.workspace_id = ${wsId} AND c.tipe = 'EXPENSE'\nLIMIT 1;`,
      },
      {
        label: "Error: ON DELETE RESTRICT",
        sql: `-- Negative Test: hapus kategori terpakai wajib ditolak FK\nDELETE FROM categories\nWHERE workspace_id = ${wsId}\n  AND EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = categories.category_id)\nLIMIT 1;`,
      },
    ];
  }, [workspace]);

  const filteredLogs = logs.filter((item) => {
    if (filter === "tx") return item.label.startsWith("[TX");
    if (filter === "error") return item.status === "ERROR";
    return true;
  });

  async function handleCopy(item: SqlLogItem) {
    const text =
      item.params.length > 0
        ? `${item.sql}\n-- params: ${JSON.stringify(item.params)}`
        : item.sql;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  async function handleRunSql() {
    if (!sqlInput.trim() || running) return;
    setRunning(true);
    setConsoleResult(null);
    try {
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: sqlInput }),
      });
      const data = (await res.json()) as ConsoleResultState;
      setConsoleResult(data);
      onRefresh();
      if (data.ok && data.mutated && onDatabaseMutated) {
        await onDatabaseMutated();
      }
    } catch (err) {
      setConsoleResult({
        ok: false,
        error: err instanceof Error ? err.message : "Gagal mengeksekusi SQL.",
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <SlideOverSheet
      open={open}
      onClose={onClose}
      maxWidth="xl"
      title="SQL Inspector & Konsol"
      subtitle="Pantau query aplikasi atau jalankan simulasi SQL langsung ke PostgreSQL"
    >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "logs"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Log Query ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("console")}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "console"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Konsol SQL (Simulasi)
          </button>
        </div>

        {/* TAB 1: LOG QUERY */}
        {activeTab === "logs" && (
          <>
            {/* Filter Pills & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { key: "all", label: `Semua (${logs.length})` },
                    {
                      key: "tx",
                      label: `Transaksi TX (${logs.filter((l) => l.label.startsWith("[TX")).length})`,
                    },
                    {
                      key: "error",
                      label: `Error (${logs.filter((l) => l.status === "ERROR").length})`,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      filter === opt.key
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Muat ulang log SQL"
                  className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="Bersihkan log SQL"
                  className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Log Items */}
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center rounded-xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-default)] text-xs text-[var(--ink-muted)]">
                Tidak ada query yang sesuai filter saat ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLogs.map((item) => {
                  const isTx = item.label.startsWith("[TX");
                  const isConsole = item.label.startsWith("[CONSOLE]");
                  const isCopied = copiedId === item.id;
                  const stmt = item.sql.trim().toUpperCase();
                  const txKind = stmt.startsWith("COMMIT")
                    ? "COMMIT"
                    : stmt.startsWith("ROLLBACK")
                    ? "ROLLBACK"
                    : stmt.startsWith("BEGIN")
                    ? "BEGIN"
                    : null;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border text-xs space-y-2 ${
                        item.status === "ERROR"
                          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40"
                          : isTx || isConsole
                          ? "border-[var(--status-info-border)] bg-[var(--status-info-bg)]/40"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0 ${
                              item.status === "ERROR"
                                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : isTx || isConsole
                                ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                                : "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                            }`}
                          >
                            {item.status}
                          </span>
                          {txKind && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold tracking-wide shrink-0 ${
                                txKind === "COMMIT"
                                  ? "bg-[var(--status-positive)] text-white"
                                  : txKind === "ROLLBACK"
                                  ? "bg-[var(--status-danger)] text-white"
                                  : "border border-[var(--status-info-border)] text-[var(--status-info)]"
                              }`}
                            >
                              {txKind}
                            </span>
                          )}
                          <span className="font-medium text-[var(--ink-primary)] truncate">
                            {item.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                            {item.rowCount !== null ? `${item.rowCount} brs · ` : ""}
                            {item.durationMs} ms
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(item)}
                            aria-label="Salin SQL"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] text-[var(--ink-secondary)] transition cursor-pointer"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-[var(--status-positive)]" />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <pre className="font-mono text-[11px] text-[var(--ink-primary)] whitespace-pre-wrap break-all leading-relaxed bg-[var(--bg-canvas)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                        {item.sql}
                      </pre>

                      {item.params.length > 0 && (
                        <div className="font-mono text-[11px] text-[var(--ink-secondary)] break-all">
                          params: {JSON.stringify(item.params)}
                        </div>
                      )}

                      {item.error && (
                        <div className="font-mono text-[11px] text-[var(--status-danger)]">
                          {item.error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* TAB 2: KONSOL SQL INTERAKTIF */}
        {activeTab === "console" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                Template simulasi cepat (dapat diedit bebas):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setSqlInput(p.sql);
                      setConsoleResult(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                      p.label.startsWith("Error:")
                        ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/50 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <textarea
                rows={7}
                spellCheck={false}
                value={sqlInput}
                onChange={(e) => setSqlInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleRunSql();
                  }
                }}
                placeholder="Tulis query SQL PostgreSQL di sini (SELECT, INSERT, UPDATE, DELETE, atau BEGIN...COMMIT/ROLLBACK)..."
                className="w-full p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-xs text-[var(--ink-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--ink-muted)]">
                  Tekan <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] font-mono text-[10px]">Ctrl + Enter</kbd> untuk eksekusi. Perubahan data otomatis menyegarkan UI.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSqlInput("");
                      setConsoleResult(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Kosongkan
                  </button>
                  <button
                    type="button"
                    disabled={running || !sqlInput.trim()}
                    onClick={() => void handleRunSql()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {running ? "Menjalankan..." : "Jalankan SQL"}
                  </button>
                </div>
              </div>
            </div>

            {/* Execution Output */}
            {consoleResult && (
              <div className="space-y-3">
                {consoleResult.ok ? (
                  <>
                    <div className="p-3 rounded-xl bg-[var(--status-positive-bg)] border border-[var(--status-positive-border)] text-[var(--status-positive)] text-xs flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {consoleResult.mutated
                          ? "Query berhasil dieksekusi & UI aplikasi sudah diperbarui."
                          : "Query berhasil dieksekusi."}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums shrink-0">
                        {consoleResult.durationMs} ms
                      </span>
                    </div>

                    {(consoleResult.statements ?? []).map((st, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden"
                      >
                        <div className="px-3 py-2 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono">
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {st.command}
                          </span>
                          <span className="text-[var(--ink-muted)] tabular-nums">
                            {st.rows.length > 0
                              ? `${st.rows.length} baris hasil`
                              : st.rowCount !== null
                              ? `${st.rowCount} baris terpengaruh`
                              : "OK"}
                          </span>
                        </div>

                        {st.rows.length > 0 && st.fields.length > 0 && (
                          <div className="max-h-72 overflow-auto">
                            <table className="w-full text-left border-collapse text-[11px] font-mono">
                              <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                                <tr>
                                  {st.fields.map((col) => (
                                    <th
                                      key={col}
                                      className="px-2.5 py-1.5 font-semibold border-b border-[var(--border-default)] whitespace-nowrap"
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
                                        className="px-2.5 py-1.5 text-[var(--ink-primary)] whitespace-nowrap max-w-[240px] truncate"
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
                  </>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs space-y-1.5">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{consoleResult.error || "Query ditolak PostgreSQL."}</span>
                    </div>
                    {(consoleResult.code || consoleResult.constraint) && (
                      <div className="font-mono text-[11px] opacity-90">
                        {consoleResult.code ? `SQLSTATE: ${consoleResult.code}` : ""}
                        {consoleResult.code && consoleResult.constraint ? " · " : ""}
                        {consoleResult.constraint ? `Constraint: ${consoleResult.constraint}` : ""}
                      </div>
                    )}
                    {consoleResult.rawError && (
                      <pre className="font-mono text-[11px] whitespace-pre-wrap break-all bg-[var(--bg-surface)]/70 p-2 rounded-lg border border-[var(--status-danger-border)]">
                        {consoleResult.rawError}
                      </pre>
                    )}
                    {consoleResult.detail && (
                      <div className="font-mono text-[11px] opacity-90">
                        DETAIL: {consoleResult.detail}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </SlideOverSheet>
  );
}
