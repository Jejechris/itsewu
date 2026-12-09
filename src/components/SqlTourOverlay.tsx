"use client";

import { SIMULATION_RESET_EVENT, createSimulationEpoch } from "@/lib/simulation-state";
import { runTourAction, beginTourTrace, endTourTrace, tourFetch, type TourLog } from "@/lib/sql-tour";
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
  onShowLogin: () => Promise<void>;
  onOpenTransaction: () => void;
  onDemoReset: () => Promise<void>;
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
  { id: "login", stepNumber: 1, phase: "Login & Auth", title: "Masuk melalui form login", uiActionLabel: "Isi akun → Masuk ke ruang kerja", explanation: "Form login asli diisi akun demo. Tekan tombol Masuk pada form; setelah autentikasi berhasil dashboard terbuka dan SQL aktual ditampilkan.", sql: "" },
  { id: "workspaces", stepNumber: 2, phase: "Unified Workspace", title: "Buka workspace personal", uiActionLabel: "Workspace → Keuangan Pribadi Jesen", explanation: "Aplikasi memuat data workspace beserta hak akses melalui API asli. Log berikut berasal dari request halaman ini.", workspaceName: "Keuangan Pribadi Jesen", tab: "overview", sql: "" },
  { id: "cashflow", stepNumber: 3, phase: "3NF & VIEW", title: "Lihat ringkasan saldo", uiActionLabel: "Beranda → Saldo bersih", explanation: "Saldo dihitung dari VIEW, bukan kolom saldo terpisah. Data dimuat ulang melalui API aplikasi untuk memperlihatkan query yang sesungguhnya.", workspaceName: "Keuangan Pribadi Jesen", tab: "overview", sql: "" },
  { id: "insert-tx", stepNumber: 4, phase: "Catat + Composite FK", title: "Catat pengeluaran lewat form", uiActionLabel: "Catat transaksi → Simpan transaksi", explanation: "Form asli dibuka dengan Makan / Kantin ITS / Rp25.000. Periksa atau ubah isian lalu tekan Simpan transaksi. Saldo dan mutasi diperbarui setelah API berhasil.", workspaceName: "Keuangan Pribadi Jesen", tab: "overview", sql: "" },
  { id: "shift-limit", stepNumber: 5, phase: "Transaksi ACID", title: "Geser limit melalui form pocket", uiActionLabel: "Limit pocket → Geser batas", explanation: "Form geser limit asli memindahkan Rp50.000 dari Transportasi ke Hiburan & Nongkrong. Simpan form untuk melihat BEGIN, UPDATE, dan COMMIT aktual.", workspaceName: "Keuangan Pribadi Jesen", tab: "budgets", sql: "" },
  { id: "org-approval", stepNumber: 6, phase: "Mode Organisasi", title: "Setujui pengajuan anggota", uiActionLabel: "Organisasi → Transaksi → Setujui", explanation: "Workspace berpindah ke Panitia Acara Schematics. Pengajuan PENDING yang tersedia dibuka di detail transaksi asli. Tekan Setujui untuk menampilkan perubahan status dan audit SQL.", workspaceName: "Panitia Acara Schematics", tab: "transactions", sql: "" },
  { id: "iuran-lunas", stepNumber: 7, phase: "Relasi 1:1 Iuran", title: "Konfirmasi pelunasan iuran", uiActionLabel: "Iuran kas → Ya, tandai lunas", explanation: "Dialog konfirmasi asli dibuka untuk peserta yang belum membayar. Konfirmasikan untuk membuat pemasukan dan menautkannya ke iuran secara atomik.", workspaceName: "Panitia Acara Schematics", tab: "special", sql: "" },
  { id: "reports", stepNumber: 8, phase: "Laporan", title: "Tinjau hasil di laporan", uiActionLabel: "Organisasi → Laporan", explanation: "Laporan asli menampilkan dampak transaksi dan pelunasan. Query analitik aktual tampil bersama hasil UI.", workspaceName: "Panitia Acara Schematics", tab: "reports", sql: "" },
  { id: "negative-test", stepNumber: 9, phase: "Uji Constraint", title: "Uji khusus: tolak nominal negatif", uiActionLabel: "Pengujian database di luar form normal", explanation: "Form normal mencegah nominal negatif. Langkah khusus ini memakai konsol SQL untuk membuktikan PostgreSQL juga menolaknya. Hanya SQLSTATE 23514 dengan constraint nominal yang dihitung lulus.", workspaceName: "Keuangan Pribadi Jesen", tab: "overview", expectError: true,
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
const passed = (step: TourStepDef, result?: ConsoleResultState) => Boolean(result && (step.expectError
  ? !result.ok && result.code === "23514" && result.constraint === "chk_transactions_amount_pos"
  : result.ok));

export function SqlTourOverlay({
  open,
  isAuthenticated,
  onClose,
  onShowLogin,
  onOpenTransaction,
  onDemoReset,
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
  const controllerRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const epoch = useRef(createSimulationEpoch());
  const resetLock = useRef(false);
  const live = useRef({ onShowLogin, onNavigateUi, onOpenTransaction, onDatabaseMutated });
  live.current = { onShowLogin, onNavigateUi, onOpenTransaction, onDatabaseMutated };
  const [logs, setLogs] = useState<Record<string, TourLog[]>>({});
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!open) {
      epoch.current.invalidate();
      abortRef.current = true;
      controllerRef.current?.abort();
      endTourTrace(); busyRef.current = false; setAutoPlaying(false); setRunning(false); setWaiting(false);
    }
  }, [open]);

  useEffect(() => {
    const clear = () => {
      epoch.current.invalidate(); abortRef.current = true; controllerRef.current?.abort();
      endTourTrace(); busyRef.current = false;
      setStepIdx(0); setResults({}); setLogs({}); setWaiting(false); setRunning(false);
      setAutoPlaying(false); setMinimized(false); setShowSql(true); setNotice(null);
    };
    window.addEventListener(SIMULATION_RESET_EVENT, clear);
    return () => { epoch.current.invalidate(); controllerRef.current?.abort(); window.removeEventListener(SIMULATION_RESET_EVENT, clear); };
  }, []);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];
  const currentRes = results[step.id];
  const passedCount = TOUR_STEPS.filter(s => passed(s, results[s.id])).length;

  async function runStepAt(index: number, automatic = false): Promise<boolean> {
    if (busyRef.current || resetLock.current) return false;
    const generation = epoch.current.current();
    const targetStep = TOUR_STEPS[index];
    if (!targetStep) return false;
    busyRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    setStepIdx(index); setRunning(true); setNotice(null);
    beginTourTrace();
    try {
      if (targetStep.id === "login") {
        // Always show the real login screen, even when starting from inside the app.
        await live.current.onShowLogin();
      } else {
        const session = await tourFetch("/api/auth/session");
        const data = await session.json();
        if (!session.ok || !data.user) throw new Error("Jalankan langkah Login terlebih dahulu.");
        await live.current.onNavigateUi({ workspaceName: targetStep.workspaceName, tab: targetStep.tab });
      }
      if (!epoch.current.isCurrent(generation) || controller.signal.aborted) return false;
      const interactive = ["login", "insert-tx", "shift-limit", "org-approval", "iuran-lunas"].includes(targetStep.id);
      if (interactive) {
        if (targetStep.id === "insert-tx") live.current.onOpenTransaction();
        setWaiting(true);
        if (window.innerWidth < 640) setMinimized(true);
        setNotice(automatic ? "Perhatikan form asli. Aksi dilanjutkan otomatis setelah jeda." : "Lanjutkan dengan tombol pada form aplikasi. Panel menunggu hasil aksi kamu.");
        await runTourAction(targetStep.id, automatic, controller.signal);
      } else if (targetStep.expectError) {
        const response = await tourFetch("/api/sql-logs", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sql: targetStep.sql, label: "[TUR] Uji CHECK nominal" }),
          signal: controller.signal,
        });
        const result = await response.json() as ConsoleResultState;
        if (!epoch.current.isCurrent(generation)) return false;
        setResults(prev => ({ ...prev, [targetStep.id]: result }));
        if (!passed(targetStep, result)) throw new Error(result.error || "Uji gagal: database tidak menolak nominal sesuai constraint yang diharapkan.");
      } else {
        await live.current.onDatabaseMutated();
      }
      if (!epoch.current.isCurrent(generation)) return false;
      if (controller.signal.aborted) throw new Error("Simulasi dihentikan.");
      if (!targetStep.expectError) setResults(prev => ({ ...prev, [targetStep.id]: { ok: true, mutated: interactive && targetStep.id !== "login" } }));
      setNotice("Langkah selesai. SQL aktual dan perubahan UI dapat diperiksa sebelum lanjut.");
      return true;
    } catch (error) {
      if (!epoch.current.isCurrent(generation)) return false;
      setResults(prev => ({ ...prev, [targetStep.id]: { ok: false, error: error instanceof Error ? error.message : "Langkah gagal." } }));
      setNotice("Langkah dihentikan. Periksa pesan di atas lalu coba kembali.");
      return false;
    } finally {
      if (epoch.current.isCurrent(generation)) {
        const trace = endTourTrace();
        setLogs(prev => ({ ...prev, [targetStep.id]: trace }));
        setWaiting(false); setMinimized(false); setRunning(false); busyRef.current = false;
      }
    }
  }

  async function handleAutoPlay() {
    if (autoPlaying || running) {
      abortRef.current = true; controllerRef.current?.abort(); setAutoPlaying(false); return;
    }
    const generation = epoch.current.current();
    abortRef.current = false; setAutoPlaying(true);
    const startFrom = passedCount === TOUR_STEPS.length ? 0 : stepIdx;
    let completed = true;
    for (let i = startFrom; i < TOUR_STEPS.length; i++) {
      if (!epoch.current.isCurrent(generation) || abortRef.current || !(await runStepAt(i, true))) { completed = false; break; }
      await new Promise(resolve => setTimeout(resolve, 2200));
    }
    if (!epoch.current.isCurrent(generation)) return;
    if (completed && !abortRef.current) setNotice("Simulasi selesai. Perubahan terlihat di aplikasi; SQL di setiap langkah berasal dari request aktual.");
    setAutoPlaying(false);
  }

  async function handleResetTour() {
    if (resetLock.current || busyRef.current || autoPlaying) return;
    if (!window.confirm("Reset menghapus data database yang terhubung dan mengembalikan seed demo. Lanjutkan?")) return;
    resetLock.current = true;
    setResetting(true);
    setNotice(null);
    try {
      if (!isAuthenticated) {
        setNotice("Masuk melalui langkah Login dahulu sebelum reset data.");
        return;
      }
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-demo" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice(data.error || "Gagal mereset database demo.");
        return;
      }
      await onDemoReset();
      setNotice("Data direset ke seed awal & UI kembali ke layar Login.");
    } catch {
      setNotice("Gagal mereset data demo.");
    } finally {
      resetLock.current = false;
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
      aria-busy={running}
      className={`fixed ${waiting ? "top-3 sm:top-auto sm:bottom-5" : "bottom-3 sm:bottom-5"} left-3 sm:left-5 z-[80] w-[min(94vw,400px)] rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_20px_50px_rgba(17,24,39,0.22)] overflow-hidden`}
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
              controllerRef.current?.abort();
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
        <div className="p-3.5 space-y-3 max-h-[55dvh] sm:max-h-[65dvh] overflow-y-auto">
          <p className="text-[11px] text-[var(--ink-muted)]">
            Demo memakai form dan database aktif. Aksi simpan benar-benar mengubah data.
          </p>
          {/* Step Dots */}
          <div className="grid grid-cols-9 gap-1">
            {TOUR_STEPS.map((s, idx) => {
              const r = results[s.id];
              const isCurr = idx === stepIdx;
              const ok = passed(s, r);
              const err = Boolean(r && !ok);

              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={autoPlaying || running || resetting}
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
                SQL aktual dari aksi UI
              </span>
              <span>{showSql ? "Sembunyikan" : "Tampilkan"}</span>
            </button>
            {showSql && (
              <pre className="px-3 pb-2.5 pt-1 font-mono text-[10.5px] text-[var(--ink-primary)] whitespace-pre-wrap break-all leading-relaxed max-h-36 overflow-auto border-t border-[var(--border-subtle)]">
                {logs[step.id]?.length ? logs[step.id].map(log =>
                  `-- ${log.label} · ${log.status} · ${log.durationMs} ms\n${log.sql}\n-- Parameter: ${JSON.stringify(log.params)}${log.error ? `\n-- ${log.error}` : ""}`
                ).join("\n\n") : (step.sql || "Jalankan langkah ini untuk melihat query SQL aktual dari request aplikasi.")}
              </pre>
            )}
          </div>

          {/* Live Execution Result */}
          {currentRes && (
            <SqlResultView result={currentRes} expectError={Boolean(step.expectError && passed(step, currentRes))} compact />
          )}

          {notice && (
            <div role="status" aria-live="polite" className="p-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-[11px] font-medium">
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
              <button type="button" disabled={resetting || running || autoPlaying}
                onClick={async () => { window.dispatchEvent(new Event(SIMULATION_RESET_EVENT)); await live.current.onShowLogin(); }}
                className="px-2 py-1.5 text-[11px] rounded-lg border border-[var(--border-default)] disabled:opacity-40">
                Mulai ulang alur
              </button>
              <button
                type="button"
                disabled={resetting || autoPlaying || running}
                onClick={() => void handleResetTour()}
                title="Reset seed & kembali ke layar Login"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--border-default)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                {resetting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RotateCcw className="w-3 h-3" />
                )}
                Reset database
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={autoPlaying || running || resetting}
                onClick={() => void runStepAt(stepIdx)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {running && !autoPlaying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                {waiting ? "Menunggu form" : "Jalankan"}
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
                {autoPlaying || running ? (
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
            disabled={autoPlaying || running || resetting}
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
