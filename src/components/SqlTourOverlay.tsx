"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import type { WorkspaceInfo } from "@/types/itsewu";
import { SqlResultView, type ConsoleResultState } from "./SqlResultView";

export type TourTabKey =
  | "overview"
  | "transactions"
  | "budgets"
  | "special"
  | "master"
  | "reports";

interface SqlTourOverlayProps {
  open: boolean;
  isAuthenticated: boolean;
  workspaces: WorkspaceInfo[];
  onClose: () => void;
  onLoginDemo: () => Promise<void>;
  onLogoutToLogin: () => Promise<void>;
  onNavigateUi: (target: {
    workspaceName?: string;
    tab?: TourTabKey;
  }) => Promise<void>;
  onDatabaseMutated: () => Promise<void>;
}

interface TourStepDef {
  id: string;
  stepNumber: number;
  phase: string;
  title: string;
  uiActionLabel: string;
  explanation: string;
  workspaceName?: string;
  tab?: TourTabKey;
  requiresLogin?: boolean;
  expectError?: boolean;
  sql: string;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: "login",
    stepNumber: 1,
    phase: "Login & Auth",
    title: "Masuk Akun Uji (Case-Insensitive)",
    uiActionLabel: "UI: Login senna@its.ac.id → Masuk ke Dashboard",
    explanation:
      "Aplikasi mencari akun lewat index unik uq_users_email_lower (LOWER(email)), memverifikasi sandi, lalu mengarahkan UI masuk ke ruang kerja Jesen.",
    requiresLogin: true,
    sql: `SELECT user_id, nama, email, created_at
FROM users
WHERE LOWER(email) = LOWER('SENNA@ITS.AC.ID');`,
  },
  {
    id: "workspaces",
    stepNumber: 2,
    phase: "Unified Workspace",
    title: "Muat Workspace Personal & Organisasi",
    uiActionLabel: "UI: Sidebar Workspace Switcher (Deep Pine)",
    explanation:
      "Satu tabel workspaces melayani mode PERSONAL dan ORGANISASI. Query JOIN ini memuat semua ruang kerja milik Jesen beserta perannya.",
    workspaceName: "Keuangan Pribadi Jesen",
    tab: "overview",
    sql: `SELECT w.workspace_id, w.nama, w.tipe, w.mode_anggota, w.iuran_aktif, wm.role
FROM workspaces w
JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
JOIN users u              ON u.user_id = wm.user_id
WHERE LOWER(u.email) = 'senna@its.ac.id'
ORDER BY w.workspace_id;`,
  },
  {
    id: "cashflow",
    stepNumber: 3,
    phase: "3NF & VIEW",
    title: "Hitung Saldo Bersih via v_cashflow_workspace",
    uiActionLabel: "UI: Kartu Saldo Bersih di Beranda",
    explanation:
      "Saldo tidak disimpan di kolom tabel (menjaga 3NF), melainkan dihitung real-time dari transaksi APPROVED oleh VIEW v_cashflow_workspace.",
    workspaceName: "Keuangan Pribadi Jesen",
    tab: "overview",
    sql: `SELECT workspace_id, nama_workspace, total_income, total_expense, total_setoran, saldo_bersih
FROM v_cashflow_workspace
ORDER BY workspace_id;`,
  },
  {
    id: "insert-tx",
    stepNumber: 4,
    phase: "Catat + Composite FK",
    title: "Inject Pengeluaran Baru (Saldo UI Berubah)",
    uiActionLabel: "UI: Beranda → Saldo & Mutasi Terbaru berubah live",
    explanation:
      "Menyisipkan pengeluaran Rp25.000 (Makan → Kantin ITS). Composite FK memvalidasi kecocokan rincian & kategori, lalu Saldo di Beranda langsung berkurang.",
    workspaceName: "Keuangan Pribadi Jesen",
    tab: "overview",
    sql: `INSERT INTO transactions (
  category_id, detail_id, tipe, amount, tanggal, keterangan,
  status, created_by, approved_by, approved_at
)
SELECT
  c.category_id, d.detail_id, 'EXPENSE', 25000.00, CURRENT_DATE,
  '[Simulasi] Beli kopi Kantin ITS', 'APPROVED', u.user_id, u.user_id, NOW()
FROM workspaces w
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Makan'
JOIN details d    ON d.category_id = c.category_id AND d.nama = 'Kantin ITS'
JOIN users u      ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen'
RETURNING transaction_id, tipe, amount, keterangan, status;`,
  },
  {
    id: "shift-limit",
    stepNumber: 5,
    phase: "Transaksi ACID",
    title: "Geser Limit Pocket (BEGIN ... COMMIT)",
    uiActionLabel: "UI: Tab Limit Pocket → Transportasi & Hiburan berubah",
    explanation:
      "Memindahkan Rp50.000 dari Transportasi ke Hiburan & Nongkrong dalam satu blok ACID. Kedua UPDATE sukses serentak dan kartu Limit di UI langsung berubah.",
    workspaceName: "Keuangan Pribadi Jesen",
    tab: "budgets",
    sql: `BEGIN;
  UPDATE budgets b
  SET limit_amount = limit_amount - 50000
  FROM categories c JOIN workspaces w ON w.workspace_id = c.workspace_id
  WHERE b.category_id = c.category_id
    AND w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Transportasi';

  UPDATE budgets b
  SET limit_amount = limit_amount + 50000
  FROM categories c JOIN workspaces w ON w.workspace_id = c.workspace_id
  WHERE b.category_id = c.category_id
    AND w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Hiburan & Nongkrong';
COMMIT;

SELECT nama_kategori, limit_amount, realisasi, sisa_limit, status_anggaran
FROM v_status_budget
WHERE nama_workspace = 'Keuangan Pribadi Jesen'
ORDER BY budget_id;`,
  },
  {
    id: "org-approval",
    stepNumber: 6,
    phase: "Mode Organisasi",
    title: "Pindah Organisasi (Navy) & Approval Transaksi",
    uiActionLabel: "UI: Tema berubah ke Institutional Navy → Tab Transaksi",
    explanation:
      "UI otomatis berpindah ke Panitia Acara Schematics (tema Navy). Member mengajukan PENDING lalu Admin menyetujui (APPROVED) lengkap dengan audit trail.",
    workspaceName: "Panitia Acara Schematics",
    tab: "transactions",
    sql: `WITH pengajuan AS (
  INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at
  )
  SELECT c.category_id, d.detail_id, 'EXPENSE', 75000.00, CURRENT_DATE,
         '[Simulasi] Pengajuan snack rapat', 'PENDING', u.user_id, NULL, NULL
  FROM workspaces w
  JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Konsumsi'
  JOIN details d    ON d.category_id = c.category_id AND d.nama = 'Snack Peserta'
  JOIN users u      ON LOWER(u.email) = 'rafie@its.ac.id'
  WHERE w.nama = 'Panitia Acara Schematics'
  RETURNING transaction_id
)
UPDATE transactions t
SET status      = 'APPROVED',
    approved_by = (SELECT user_id FROM users WHERE LOWER(email) = 'senna@its.ac.id'),
    approved_at = NOW()
FROM pengajuan p
WHERE t.transaction_id = p.transaction_id
RETURNING t.transaction_id, t.status, t.created_by, t.approved_by, t.keterangan;`,
  },
  {
    id: "iuran-lunas",
    stepNumber: 7,
    phase: "Relasi 1:1 Iuran",
    title: "Pelunasan Iuran Atomik (Tautan 1:1 Kas)",
    uiActionLabel: "UI: Tab Iuran Kas → Status Nadia berubah LUNAS",
    explanation:
      "Saat menandai Nadia LUNAS, transaksi INCOME dan pembaruan iuran_shares.transaction_id (UNIQUE 1:1) diproses atomik dan langsung terlihat di daftar Iuran.",
    workspaceName: "Panitia Acara Schematics",
    tab: "special",
    sql: `BEGIN;
  WITH trx_lunas AS (
    INSERT INTO transactions (
      category_id, detail_id, tipe, amount, tanggal, keterangan,
      status, created_by, approved_by, approved_at
    )
    SELECT i.category_id, NULL, 'INCOME', i.amount_per_member, CURRENT_DATE,
           '[Simulasi] Pelunasan ' || i.nama || ' - ' || u_p.nama,
           'APPROVED', u_a.user_id, u_a.user_id, NOW()
    FROM iuran i
    JOIN users u_a ON LOWER(u_a.email) = 'senna@its.ac.id'
    JOIN users u_p ON LOWER(u_p.email) = 'nadia@its.ac.id'
    JOIN iuran_shares ishare ON ishare.iuran_id = i.iuran_id AND ishare.user_id = u_p.user_id
    WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
      AND ishare.status = 'BELUM'
    RETURNING transaction_id
  )
  UPDATE iuran_shares ishare
  SET status = 'LUNAS',
      transaction_id = (SELECT transaction_id FROM trx_lunas)
  FROM iuran i, users u
  WHERE ishare.iuran_id = i.iuran_id
    AND ishare.user_id = u.user_id
    AND i.nama = 'Iuran Kas Panitia Nov 2026'
    AND LOWER(u.email) = 'nadia@its.ac.id'
    AND ishare.status = 'BELUM'
    AND EXISTS (SELECT 1 FROM trx_lunas);
COMMIT;

SELECT i.nama AS nama_iuran, u.nama AS peserta, ishare.status, ishare.transaction_id
FROM iuran_shares ishare
JOIN iuran i ON i.iuran_id = ishare.iuran_id
JOIN users u ON u.user_id = ishare.user_id
WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
  AND LOWER(u.email) = 'nadia@its.ac.id';`,
  },
  {
    id: "negative-test",
    stepNumber: 8,
    phase: "Uji Constraint",
    title: "Negative Test: Tolak Nominal Negatif (-50rb)",
    uiActionLabel: "UI: Beranda Personal + Pembuktian Error 23514",
    explanation:
      "Membuktikan integritas database: suntikan nominal negatif ditolak langsung oleh CHECK constraint chk_transactions_amount_pos (SQLSTATE 23514).",
    workspaceName: "Keuangan Pribadi Jesen",
    tab: "overview",
    expectError: true,
    sql: `INSERT INTO transactions (
  category_id, detail_id, tipe, amount, tanggal, keterangan,
  status, created_by, approved_by, approved_at
)
SELECT c.category_id, NULL, 'EXPENSE', -50000.00, CURRENT_DATE,
       'Nominal negatif harus ditolak constraint', 'APPROVED', u.user_id, u.user_id, NOW()
FROM workspaces w
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Makan'
JOIN users u      ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen';`,
  },
];

export function SqlTourOverlay({
  open,
  isAuthenticated,
  onClose,
  onLoginDemo,
  onLogoutToLogin,
  onNavigateUi,
  onDatabaseMutated,
}: SqlTourOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [showSql, setShowSql] = useState(true);
  const [running, setRunning] = useState(false);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [results, setResults] = useState<Record<string, ConsoleResultState>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef(false);

  useEffect(() => {
    if (!open) {
      abortRef.current = true;
      setAutoPlaying(false);
    }
  }, [open]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];
  const currentRes = results[step.id];
  const passedCount = TOUR_STEPS.filter((s) => {
    const r = results[s.id];
    if (!r) return false;
    return s.expectError ? !r.ok : r.ok;
  }).length;

  async function runStepAt(index: number) {
    const targetStep = TOUR_STEPS[index];
    if (!targetStep) return;

    setStepIdx(index);
    setRunning(true);
    setNotice(null);

    try {
      // 1. Handle UI state/navigation for this step
      if (targetStep.requiresLogin && !isAuthenticated) {
        await onLoginDemo();
      } else if (targetStep.workspaceName || targetStep.tab) {
        if (!isAuthenticated) {
          await onLoginDemo();
        }
        await onNavigateUi({
          workspaceName: targetStep.workspaceName,
          tab: targetStep.tab,
        });
      }

      // 2. Execute step SQL directly on PostgreSQL
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sql: targetStep.sql,
          label: `[TUR ${targetStep.stepNumber}/8] ${targetStep.title}`,
        }),
      });
      const data = (await res.json()) as ConsoleResultState;
      setResults((prev) => ({ ...prev, [targetStep.id]: data }));

      // 3. Refresh UI data so background app updates immediately
      if (data.ok && data.mutated) {
        await onDatabaseMutated();
      }
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [targetStep.id]: {
          ok: false,
          error: err instanceof Error ? err.message : "Gagal menjalankan langkah simulasi.",
        },
      }));
    } finally {
      setRunning(false);
    }
  }

  async function handleAutoPlay() {
    if (autoPlaying) {
      abortRef.current = true;
      setAutoPlaying(false);
      return;
    }

    abortRef.current = false;
    setAutoPlaying(true);
    setNotice(null);

    const startFrom =
      stepIdx === TOUR_STEPS.length - 1 && results[TOUR_STEPS[stepIdx].id] ? 0 : stepIdx;

    for (let i = startFrom; i < TOUR_STEPS.length; i++) {
      if (abortRef.current) break;
      await runStepAt(i);
      if (abortRef.current) break;
      if (i < TOUR_STEPS.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 1800));
      }
    }

    if (!abortRef.current) {
      setNotice("Tur simulasi UI + SQL selesai! Klik Reset Seed untuk kembali ke awal.");
    }
    setAutoPlaying(false);
  }

  async function handleResetTour() {
    if (resetting || autoPlaying) return;
    setResetting(true);
    setNotice(null);
    try {
      if (!isAuthenticated) {
        await onLoginDemo();
      }
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-demo" }),
      });
      if (!res.ok) {
        setNotice("Gagal mereset database demo.");
        return;
      }
      setResults({});
      setStepIdx(0);
      await onLogoutToLogin();
      setNotice("Data direset ke seed awal & UI kembali ke layar Login.");
    } catch {
      setNotice("Gagal mereset data demo.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <motion.aside
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.98 }}
      transition={{ duration: 0.18 }}
      aria-label="Tur Simulasi UI dan SQL"
      className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-50 w-[min(94vw,440px)] rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_20px_50px_rgba(17,24,39,0.22)] overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-3.5 py-2.5 bg-[var(--accent)] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold leading-tight truncate">
              Mode Simulasi UI + SQL
            </div>
            <div className="text-[10px] text-white/80 font-mono tabular-nums">
              Langkah {step.stepNumber}/{TOUR_STEPS.length} · Selesai {passedCount}/
              {TOUR_STEPS.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            aria-label={minimized ? "Perbesar panel simulasi" : "Perkecil panel simulasi"}
            className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
          >
            {minimized ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              abortRef.current = true;
              setAutoPlaying(false);
              onClose();
            }}
            aria-label="Tutup mode simulasi"
            className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1 bg-[var(--bg-subtle)]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }}
        />
      </div>

      {!minimized ? (
        <div className="p-3.5 space-y-3 max-h-[76dvh] overflow-y-auto">
          {/* Step Dots */}
          <div className="grid grid-cols-8 gap-1">
            {TOUR_STEPS.map((s, idx) => {
              const r = results[s.id];
              const isCurr = idx === stepIdx;
              const ok = r ? (s.expectError ? !r.ok : r.ok) : false;
              const err = r ? (s.expectError ? r.ok : !r.ok) : false;

              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={autoPlaying || running}
                  onClick={() => setStepIdx(idx)}
                  title={`${s.stepNumber}. ${s.title}`}
                  className={`h-7 rounded-lg font-mono text-[11px] font-semibold border transition cursor-pointer flex items-center justify-center ${
                    isCurr
                      ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                      : ok
                      ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)] border-[var(--status-positive-border)]"
                      : err
                      ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
                      : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-default)] hover:border-[var(--accent)]"
                  }`}
                >
                  {ok && !isCurr ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.stepNumber}
                </button>
              );
            })}
          </div>

          {/* Step Info */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10px] font-semibold">
                {step.phase}
              </span>
              <span className="text-[10px] font-medium text-[var(--ink-muted)] truncate">
                {step.uiActionLabel}
              </span>
            </div>
            <h4 className="text-sm font-semibold text-[var(--ink-primary)] leading-snug">
              {step.stepNumber}. {step.title}
            </h4>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              {step.explanation}
            </p>
          </div>

          {/* Collapsible SQL Code */}
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSql((v) => !v)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-mono text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                Query PostgreSQL
              </span>
              <span>{showSql ? "Sembunyikan" : "Tampilkan"}</span>
            </button>
            {showSql && (
              <pre className="px-3 pb-2.5 pt-1 font-mono text-[10.5px] text-[var(--ink-primary)] whitespace-pre-wrap break-all leading-relaxed max-h-36 overflow-auto border-t border-[var(--border-subtle)]">
                {step.sql}
              </pre>
            )}
          </div>

          {/* Live Execution Result */}
          {currentRes && (
            <SqlResultView result={currentRes} expectError={step.expectError} compact />
          )}

          {notice && (
            <div className="p-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-[11px] font-medium">
              {notice}
            </div>
          )}

          {/* Controls */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={stepIdx === 0 || autoPlaying || running}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                aria-label="Langkah sebelumnya"
                className="p-1.5 rounded-lg border border-[var(--border-default)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={stepIdx === TOUR_STEPS.length - 1 || autoPlaying || running}
                onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                aria-label="Langkah berikutnya"
                className="p-1.5 rounded-lg border border-[var(--border-default)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={resetting || autoPlaying}
                onClick={() => void handleResetTour()}
                title="Reset seed & kembali ke layar Login"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--border-default)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                {resetting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RotateCcw className="w-3 h-3" />
                )}
                Reset
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={autoPlaying || running}
                onClick={() => void runStepAt(stepIdx)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {running && !autoPlaying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                Jalankan
              </button>

              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleAutoPlay()}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                  autoPlaying
                    ? "bg-[var(--status-danger)]"
                    : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                }`}
              >
                {autoPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Stop
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Auto-Play
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium text-[var(--ink-primary)]">
            {step.stepNumber}. {step.title}
          </span>
          <button
            type="button"
            disabled={autoPlaying || running}
            onClick={() => void runStepAt(stepIdx)}
            className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {running ? "..." : "Run"}
          </button>
        </div>
      )}
    </motion.aside>
  );
}
