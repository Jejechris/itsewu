"use client";

import { useState } from "react";
import { Check, Copy, RefreshCw, Trash2 } from "lucide-react";
import type { SqlLogItem } from "@/types/itsewu";
import { SlideOverSheet } from "./ui/SlideOverSheet";

interface SqlInspectorProps {
  open: boolean;
  logs: SqlLogItem[];
  onClose: () => void;
  onRefresh: () => void;
  onClear: () => void;
}

type LogFilter = "all" | "tx" | "error";

export function SqlInspector({
  open,
  logs,
  onClose,
  onRefresh,
  onClear,
}: SqlInspectorProps) {
  const [filter, setFilter] = useState<LogFilter>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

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

  return (
    <SlideOverSheet
      open={open}
      onClose={onClose}
      maxWidth="xl"
      title="Log Query PostgreSQL"
      subtitle={`${logs.length} pernyataan terakhir dieksekusi langsung melalui pg`}
    >
      <div className="space-y-4">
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
                      : isTx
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
                            : isTx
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
      </div>
    </SlideOverSheet>
  );
}
