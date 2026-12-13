"use client";

import { createDemoSteps, selectTourQueries, type DemoStep } from "@/lib/demo-flow";
import { SIMULATION_RESET_EVENT, createSimulationEpoch } from "@/lib/simulation-state";
import { runTourAction, beginTourTrace, endTourTrace, tourFetch, type TourLog } from "@/lib/sql-tour";
import { useEffect, useRef, useState } from "react";
import { TourSqlStage } from "./TourSqlStage";
import { displaySql } from "@/lib/sql-presentation";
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

type TourStepDef = DemoStep & { stepNumber: number; phase: string; uiActionLabel: string; sql: string };
const makeTour = (): TourStepDef[] => createDemoSteps().map((step, index) => ({
  ...step, stepNumber: index + 1, phase: step.authScreen ? "Akun" : step.workspaceName?.includes("Panitia") ? "Organisasi" : "Dari Nol",
  uiActionLabel: step.action ? "Form aplikasi asli" : "Lihat hasil di aplikasi", sql: step.sql || "",
}));
const passed = (step: TourStepDef, result?: ConsoleResultState) => Boolean(result && (step.expectError
  ? !result.ok && result.code === "23514" && result.constraint === "chk_transactions_amount_pos" : result.ok));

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
  const [TOUR_STEPS, setTourSteps] = useState(makeTour);
  const [stepIdx, setStepIdx] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [presentSql, setPresentSql] = useState(true);
  const [stageOpen, setStageOpen] = useState(false);
  const resume = useRef<(() => void) | null>(null);
  function dismissStage() {
    setStageOpen(false);
    resume.current?.();
    resume.current = null;
  }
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
  const completedSteps = useRef(new Set<string>());
  const autoLock = useRef(false);
  const live = useRef({ onShowLogin, onNavigateUi, onOpenTransaction, onDatabaseMutated });
  live.current = { onShowLogin, onNavigateUi, onOpenTransaction, onDatabaseMutated };
  const [logs, setLogs] = useState<Record<string, TourLog[]>>({});
  const [waiting, setWaiting] = useState(false);
  const [needsRestore, setNeedsRestore] = useState(false);
  useEffect(() => {
    if (open) try { setNeedsRestore(localStorage.getItem("itsewu:demo:needsRestore") === "1"); } catch {}
  }, [open]);
  function markRestore(value: boolean) {
    setNeedsRestore(value);
    try { if (value) localStorage.setItem("itsewu:demo:needsRestore", "1"); else localStorage.removeItem("itsewu:demo:needsRestore"); } catch {}
  }

  useEffect(() => {
    if (!open) {
      dismissStage();
      autoLock.current = false;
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
      setTourSteps(makeTour()); completedSteps.current.clear(); autoLock.current = false;
      setStepIdx(0); setResults({}); setLogs({}); setWaiting(false); setRunning(false);
      setAutoPlaying(false); setMinimized(false); dismissStage(); setNotice(null);
    };
    window.addEventListener(SIMULATION_RESET_EVENT, clear);
    return () => { resume.current?.(); epoch.current.invalidate(); controllerRef.current?.abort(); window.removeEventListener(SIMULATION_RESET_EVENT, clear); };
  }, []);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];
  const currentRes = results[step.id];
  const trace = logs[step.id] ?? [];
  const summary = selectTourQueries(step, trace);
  const formOnly = step.action === "choose-workspace" || step.action === "configure-workspace";
  const passedCount = TOUR_STEPS.filter(s => passed(s, results[s.id])).length;

  async function runStepAt(index: number, automatic = false): Promise<boolean> {
    if (busyRef.current || resetLock.current) return false;
    const generation = epoch.current.current();
    const targetStep = TOUR_STEPS[index];
    if (!targetStep) return false;
    if (completedSteps.current.has(targetStep.id)) { setStepIdx(index); setNotice("Langkah ini sudah selesai. Lanjut ke langkah berikutnya."); return true; }
    busyRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    setStepIdx(index); setRunning(true);
    setNotice(targetStep.authScreen ? "Menyiapkan halaman akun…" : "Memuat data langkah ini…");
    let shouldPresent = false;
    beginTourTrace();
    try {
      if (targetStep.action === "restore-seed") {
        endTourTrace();
        return await manageData("load", false, true);
      }
      if (index === 0) markRestore(true);
      if (targetStep.authScreen) {
        await live.current.onShowLogin();
      } else if (targetStep.workspaceName) {
        await live.current.onNavigateUi({ workspaceName: targetStep.workspaceName, tab: targetStep.tab });
      }
      if (!epoch.current.isCurrent(generation) || controller.signal.aborted) return false;
      const interactive = Boolean(targetStep.action);
      if (targetStep.action) {
        if (targetStep.action === "insert-tx") live.current.onOpenTransaction();
        setWaiting(true);
        if (window.innerWidth < 640) setMinimized(true);
        setNotice(automatic ? "Form diisi otomatis. Menunggu hasil dari server…" : "Gunakan tombol pada form aplikasi. Panel menunggu hasil aksi kamu.");
        await runTourAction(targetStep.action, automatic, controller.signal, targetStep.payload);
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
      if (!targetStep.expectError) setResults(prev => ({ ...prev, [targetStep.id]: { ok: true, mutated: interactive && targetStep.action !== "login" } }));
      completedSteps.current.add(targetStep.id);
      shouldPresent = presentSql;
      setNotice(null);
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
        if (shouldPresent && selectTourQueries(targetStep, trace).length) {
          setStageOpen(true);
          if (automatic) await new Promise<void>(resolve => { resume.current = resolve; });
        }
      }
    }
  }

  async function handleAutoPlay() {
    if (autoPlaying || running) {
      dismissStage();
      epoch.current.invalidate();
      autoLock.current = false; abortRef.current = true; controllerRef.current?.abort(); endTourTrace();
      busyRef.current = false; setRunning(false); setWaiting(false); setAutoPlaying(false); return;
    }
    if (autoLock.current || resetLock.current) return;
    const generation = epoch.current.current();
    autoLock.current = true;
    abortRef.current = false; setAutoPlaying(true);
    const startFrom = passedCount === TOUR_STEPS.length ? 0 : stepIdx;
    let completed = true;
    for (let i = startFrom; i < TOUR_STEPS.length; i++) {
      if (!epoch.current.isCurrent(generation) || abortRef.current || !(await runStepAt(i, true))) { completed = false; break; }
      if (!epoch.current.isCurrent(generation)) return;
      await new Promise(resolve => setTimeout(resolve, 2200));
    }
    if (!epoch.current.isCurrent(generation)) return;
    if (completed && !abortRef.current) setNotice("Simulasi selesai. Perubahan terlihat di aplikasi; SQL di setiap langkah berasal dari request aktual.");
    autoLock.current = false;
    setAutoPlaying(false);
  }

  async function manageData(action: "clear" | "load", confirm = true, completed = false): Promise<boolean> {
    if (resetLock.current) return false;
    if (confirm && !window.confirm(action === "clear"
      ? "Kosongkan SEMUA akun, workspace, dan transaksi pada database yang terhubung? Skema tetap ada. Autoplay memuat seed di akhir; jika dihentikan, gunakan Muat seed."
      : "Muat kembali seed awal? Akun dan data yang dibuat selama demo akan diganti.")) return false;
    resetLock.current = true; setResetting(true); setNotice(null);
    try {
      const response = await fetch("/api/demo-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, confirm: "KOSONGKAN" }) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Perubahan data demo gagal.");
      markRestore(action === "clear");
      await onDemoReset();
      setNotice(action === "clear" ? "Database kosong. Mulai dari Daftar untuk membangun alur baru." : completed ? "Demo selesai. Seed berhasil dimuat kembali; data contoh siap digunakan." : "Seed awal berhasil dimuat kembali.");
      return true;
    } catch (error) { setNotice(error instanceof Error ? error.message : "Gagal mengelola data demo."); return false; }
    finally { resetLock.current = false; setResetting(false); }
  }

  return (
    <>
    {stageOpen && summary.length > 0 && <TourSqlStage title={`${step.stepNumber}. ${step.title}`}
      queries={summary} automatic={autoPlaying} onFinish={dismissStage}
      onStop={() => { if (autoPlaying) void handleAutoPlay(); else dismissStage(); }} />}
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
            Daftar → workspace baru → alur inti. Kosongkan data adalah aksi terpisah. Autoplay memulihkan seed di akhir. Aksi memakai database aktif.
          </p>
          {needsRestore && <p role="status" className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[11px] text-[var(--accent)]">Demo sedang memakai data baru. Jika berhenti sebelum selesai, klik <strong>Muat seed</strong> untuk memulihkan data contoh.</p>}
          {/* Step Dots */}
          <div className="grid grid-cols-8 gap-1">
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

          <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-xs space-y-2">
            <label className="flex items-center gap-2 cursor-pointer font-semibold">
              <Code2 className="w-4 h-4 text-[var(--accent)]" />
              Presentasi SQL
              <input type="checkbox" checked={presentSql} disabled={running || autoPlaying}
                onChange={e => setPresentSql(e.target.checked)} className="ml-auto accent-[var(--accent)]" />
            </label>
            {formOnly ? <p>Pilihan masih di form. Data baru disimpan saat konfirmasi.</p>
              : summary.length ? <button type="button" disabled={running || autoPlaying} onClick={() => setStageOpen(true)}
                className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-semibold px-3 py-2 w-full">
                Lihat SQL dan penjelasan ({summary.length} kueri)
              </button>
              : <p className="text-[var(--ink-secondary)]">{running ? "Menunggu hasil dari server" : currentRes ? "Tidak ada kueri utama." : presentSql ? "Kueri utama akan muncul di layar setelah langkah ini." : "Buka kueri secara manual setelah langkah selesai."}</p>}
            {trace.length > 0 && <details key={step.id}>
              <summary className="text-[11px] text-[var(--ink-secondary)] cursor-pointer">Log lengkap ({trace.length} kueri)</summary>
              <div className="mt-2 max-h-44 overflow-auto space-y-3">
                {trace.map((log, i) => <div key={i}>
                  <p className="font-medium">{log.label} · {log.status}</p>
                  <pre className="whitespace-pre-wrap break-words text-[11px]">{displaySql(log)}</pre>
                  {log.error && <p>{log.error}</p>}
                </div>)}
              </div>
            </details>}
          </section>

          {/* Live Execution Result */}
          {currentRes && !currentRes.ok && (passed(step, currentRes) ? (
            <p className="text-xs text-[var(--status-positive)]">Uji berhasil. CHECK menolak nominal negatif sehingga saldo tetap sama.</p>
          ) : (
            <SqlResultView result={currentRes} compact />
          ))}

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
              <button type="button" disabled={resetting || running || autoPlaying} onClick={() => void manageData("clear")}
                className="px-2 py-1.5 text-[11px] rounded-lg border border-[var(--status-danger-border)] text-[var(--status-danger)] disabled:opacity-40">Kosongkan data</button>
              <button type="button" disabled={resetting || running || autoPlaying}
                onClick={async () => { window.dispatchEvent(new Event(SIMULATION_RESET_EVENT)); await live.current.onShowLogin(); }}
                className="px-2 py-1.5 text-[11px] rounded-lg border border-[var(--border-default)] disabled:opacity-40">
                Mulai ulang alur
              </button>
              <button
                type="button"
                disabled={resetting || autoPlaying || running}
                onClick={() => void manageData("load")}
                title="Pulihkan data seed dan kembali ke halaman masuk"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--border-default)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
              >
                {resetting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RotateCcw className="w-3 h-3" />
                )}
                Muat seed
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
                {running && autoPlaying ? "Memproses…" : waiting ? "Menunggu form" : "Jalankan"}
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
          {running && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
          <span className="truncate font-medium text-[var(--ink-primary)]">
            {step.stepNumber}. {step.title}
          </span>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void (autoPlaying || running ? handleAutoPlay() : runStepAt(stepIdx))}
            className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {autoPlaying || running ? "Stop" : "Jalankan"}
          </button>
        </div>
      )}
    </motion.aside>
    </>
  );
}
