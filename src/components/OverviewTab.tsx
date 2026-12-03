"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  Check,
  X,
  ChevronRight,
  Receipt,
  Plus,
  Mic,
  Wallet,
  Eye,
  EyeOff,
  Users,
  Clock,
} from "lucide-react";
import type {
  BudgetStatusItem,
  GoalItem,
  IuranItem,
  ReportData,
  TransactionItem,
  WorkspaceInfo,
} from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { triggerHaptic } from "@/lib/haptics";
import { AnimatedNumber } from "./ui/AnimatedNumber";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { EmptyState } from "./ui/EmptyState";
import { Sparkline } from "./ui/Sparkline";

interface OverviewTabProps {
  workspace: WorkspaceInfo;
  report: ReportData | null;
  budgets: BudgetStatusItem[];
  transactions: TransactionItem[];
  goals?: GoalItem[];
  iuran?: IuranItem[];
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  canCreateTrx: boolean;
  onNavigate: (tab: string) => void;
  onOpenQuickAdd: () => void;
  onOpenVoice: () => void;
  onQuickApprove: (id: number, action: "APPROVE" | "REJECT") => Promise<void>;
}

function statusMeta(status: BudgetStatusItem["status_anggaran"]) {
  switch (status) {
    case "Aman":
      return {
        label: "Aman",
        pill: "bg-[var(--status-positive-bg)] text-[var(--status-positive)]",
        bar: "bg-[var(--status-positive)]",
      };
    case "Tercapai":
      return {
        label: "Tercapai",
        pill: "bg-[var(--status-positive-bg)] text-[var(--status-positive)]",
        bar: "bg-[var(--status-positive)]",
      };
    case "Waspada":
      return {
        label: "Waspada",
        pill: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)]",
        bar: "bg-[var(--status-warning)]",
      };
    case "Berjalan":
      return {
        label: "Berjalan",
        pill: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
        bar: "bg-[var(--status-info)]",
      };
    case "Over":
      return {
        label: "Over",
        pill: "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
        bar: "bg-[var(--status-danger)]",
      };
  }
}

function urgencyRank(status: BudgetStatusItem["status_anggaran"]): number {
  if (status === "Over") return 0;
  if (status === "Waspada") return 1;
  if (status === "Berjalan") return 2;
  if (status === "Aman") return 3;
  return 4;
}

function shortDateLabel(d: Date) {
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export function OverviewTab({
  workspace,
  report,
  budgets,
  transactions,
  goals = [],
  iuran = [],
  privacyMode,
  onTogglePrivacy,
  canCreateTrx,
  onNavigate,
  onOpenQuickAdd,
  onOpenVoice,
  onQuickApprove,
}: OverviewTabProps) {
  const [rejectTarget, setRejectTarget] = useState<TransactionItem | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(true);

  const onboardingKey = `itsewu-onboarding-dismissed-${workspace.workspace_id}`;
  useEffect(() => {
    setOnboardingDismissed(localStorage.getItem(onboardingKey) === "1");
  }, [onboardingKey]);

  function dismissOnboarding() {
    localStorage.setItem(onboardingKey, "1");
    setOnboardingDismissed(true);
  }

  const cf = report?.cashflow;
  const totalGoal = report?.totalGoalContrib ?? 0;
  const netBalance = cf?.saldo_bersih ?? 0;
  const totalIncome = cf?.total_income ?? 0;
  const totalExpense = cf?.total_expense ?? 0;
  const totalSetoran = cf?.total_setoran ?? 0;

  const flowSum =
    totalIncome + totalExpense + (workspace.tipe === "PERSONAL" ? totalSetoran : 0);
  const incPct = flowSum > 0 ? (totalIncome / flowSum) * 100 : 0;
  const expPct = flowSum > 0 ? (totalExpense / flowSum) * 100 : 0;
  const setPct =
    workspace.tipe === "PERSONAL" && flowSum > 0 ? (totalSetoran / flowSum) * 100 : 0;

  const pendingTransactions = transactions.filter((t) => t.status === "PENDING");
  const sortedBudgets = [...budgets].sort((a, b) => {
    const rankDiff = urgencyRank(a.status_anggaran) - urgencyRank(b.status_anggaran);
    if (rankDiff !== 0) return rankDiff;
    return b.persen_terpakai - a.persen_terpakai;
  });

  const blurCls = privacyMode ? "privacy-blur" : "";
  const isPersonal = workspace.tipe === "PERSONAL";

  const activeGoal = useMemo(
    () => goals.find((g) => g.status === "ACTIVE") ?? goals[0] ?? null,
    [goals]
  );
  const activeIuran = useMemo(
    () => iuran.find((i) => i.status === "OPEN") ?? iuran[0] ?? null,
    [iuran]
  );

  // Build 7-day spending sparkline series from real approved transactions
  const sparkline7 = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days: { key: string; label: string; spent: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      days.push({ key, label: shortDateLabel(d), spent: 0 });
    }
    const map = new Map(days.map((d) => [d.key, d]));
    let total7 = 0;
    for (const t of transactions) {
      if (t.status !== "APPROVED" || t.tipe !== "EXPENSE") continue;
      const k = t.tanggal.slice(0, 10);
      const bucket = map.get(k);
      if (bucket) {
        bucket.spent += Number(t.amount) || 0;
        total7 += Number(t.amount) || 0;
      }
    }
    return {
      values: days.map((d) => d.spent),
      labels: [days[0].label, days[3].label, days[6].label],
      total7,
    };
  }, [transactions]);

  const onboardingSteps = [
    {
      label: isPersonal ? "Pasang limit pocket" : "Susun anggaran RAB",
      done: budgets.length > 0,
      run: () => onNavigate("budgets"),
    },
    {
      label: "Catat transaksi pertama",
      done: transactions.length > 0,
      run: onOpenQuickAdd,
    },
    ...(isPersonal
      ? [
          {
            label: "Buat target tabungan",
            done: totalGoal > 0 || goals.length > 0,
            run: () => onNavigate("special"),
          },
        ]
      : []),
  ];
  const onboardingDone = onboardingSteps.filter((s) => s.done).length;
  const showOnboarding =
    report !== null &&
    canCreateTrx &&
    !onboardingDismissed &&
    onboardingDone < onboardingSteps.length;

  async function confirmReject() {
    if (!rejectTarget) return;
    setRejecting(true);
    try {
      await onQuickApprove(rejectTarget.transaction_id, "REJECT");
      setRejectTarget(null);
    } finally {
      setRejecting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT 7 COLUMNS: Hero Card + Pending Banner + Quick Actions + Onboarding + Recent Mutations */}
      <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6 min-w-0">
        {/* Signature Hero Balance Card (Deep Pine for PERSONAL / Institutional Navy for ORGANISASI) */}
        <section className="relative overflow-hidden rounded-[20px] bg-[var(--accent)] text-white p-5 sm:p-6 transition-colors duration-300">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-white/80">
                  {isPersonal ? "Saldo bersih" : "Saldo kas tercatat"}
                </span>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => {
                    triggerHaptic(8);
                    onTogglePrivacy();
                  }}
                  aria-label={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
                  title={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
                  className="tap-target inline-flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer"
                >
                  {privacyMode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </motion.button>
              </div>
              <div className={`flex items-baseline gap-1.5 min-w-0 ${blurCls}`}>
                <span className="font-mono text-lg sm:text-xl font-semibold text-white/75">
                  {netBalance < 0 ? "-Rp" : "Rp"}
                </span>
                <AnimatedNumber
                  value={Math.abs(netBalance)}
                  className="font-mono text-[28px] sm:text-4xl font-bold tracking-tight text-white tabular-nums truncate"
                />
              </div>
            </div>

            {/* Interactive Status Chip */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                triggerHaptic(8);
                onNavigate(
                  !isPersonal && pendingTransactions.length > 0 ? "transactions" : "special"
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/20 border border-white/20 text-white text-[11px] sm:text-xs font-semibold shrink-0 whitespace-nowrap transition cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#ECF5F0]" aria-hidden="true" />
              {isPersonal && activeGoal ? (
                <span>Target · {Math.round(activeGoal.persen_progres)}%</span>
              ) : !isPersonal && pendingTransactions.length > 0 ? (
                <span>Kas Aktif · {pendingTransactions.length} Pending</span>
              ) : (
                <span className="tabular-nums">
                  {cf?.jumlah_transaksi_approved ?? 0} transaksi sah
                </span>
              )}
            </motion.button>
          </div>

          {/* Slim 3-Segment Cashflow Ratio Bar */}
          <div className="space-y-3.5">
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden flex gap-0.5">
              {flowSum > 0 && (
                <>
                  {incPct > 0 && (
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{ width: `${incPct}%`, transformOrigin: "left" }}
                      className="h-full bg-[#ECF5F0] rounded-l-full"
                    />
                  )}
                  {expPct > 0 && (
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                      style={{ width: `${expPct}%`, transformOrigin: "left" }}
                      className="h-full bg-white/70"
                    />
                  )}
                  {setPct > 0 && (
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                      style={{ width: `${setPct}%`, transformOrigin: "left" }}
                      className="h-full bg-white/40 rounded-r-full"
                    />
                  )}
                </>
              )}
            </div>

            {/* 3-Column Metrics */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-medium text-white/75">
                  <ArrowDownLeft className="w-3 h-3 text-emerald-200 shrink-0 hidden sm:inline" />
                  <span className="truncate">Pemasukan</span>
                </div>
                <div
                  className={`font-mono text-xs sm:text-sm font-semibold text-white tabular-nums truncate mt-0.5 ${blurCls}`}
                >
                  {formatRupiah(totalIncome)}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-medium text-white/75">
                  <ArrowUpRight className="w-3 h-3 text-amber-200 shrink-0 hidden sm:inline" />
                  <span className="truncate">Pengeluaran</span>
                </div>
                <div
                  className={`font-mono text-xs sm:text-sm font-semibold text-white tabular-nums truncate mt-0.5 ${blurCls}`}
                >
                  {formatRupiah(totalExpense)}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-medium text-white/75">
                  {isPersonal ? (
                    <PiggyBank className="w-3 h-3 text-sky-200 shrink-0 hidden sm:inline" />
                  ) : (
                    <Receipt className="w-3 h-3 text-amber-200 shrink-0 hidden sm:inline" />
                  )}
                  <span className="truncate">{isPersonal ? "Setoran" : "Tunggakan"}</span>
                </div>
                <div
                  className={`font-mono text-xs sm:text-sm font-semibold text-white tabular-nums truncate mt-0.5 ${blurCls}`}
                >
                  {isPersonal
                    ? formatRupiah(totalSetoran)
                    : `${report?.overdueIuran.length ?? 0} tagihan`}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pending Approval Banner (Organisasi Admin) */}
        {!isPersonal && workspace.role === "ADMIN" && pendingTransactions.length > 0 && (
          <section className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Clock className="w-5 h-5 text-[var(--accent-ink)] shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                    {pendingTransactions.length} pengajuan menunggu persetujuan
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] truncate">
                    Belum masuk perhitungan RAB sampai disetujui bendahara.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("transactions")}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shrink-0 cursor-pointer hover:bg-[var(--accent-hover)] transition"
              >
                Tinjau
              </button>
            </div>

            <div className="space-y-2">
              {pendingTransactions.slice(0, 3).map((t) => (
                <div
                  key={t.transaction_id}
                  className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryBadgeIcon
                      nama={t.nama_kategori}
                      tipe={t.tipe}
                      perilaku={t.perilaku}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {t.keterangan || t.nama_kategori}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">
                        {t.nama_kategori} · {t.dicatat_oleh.split(" ")[0]} ·{" "}
                        {formatDateID(t.tanggal)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)] ${blurCls}`}
                    >
                      {formatRupiah(t.amount)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRejectTarget(t)}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border-default)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] text-xs font-semibold transition cursor-pointer"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickApprove(t.transaction_id, "APPROVE")}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] text-xs font-semibold transition cursor-pointer"
                      >
                        Setujui
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4 Quick Actions (Stitch: Squircle tiles on Mobile, Horizontal Cards on Desktop) */}
        <section aria-label="Aksi cepat" className="grid grid-cols-4 gap-2 sm:gap-3">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={!canCreateTrx}
            onClick={() => {
              triggerHaptic(10);
              onOpenQuickAdd();
            }}
            className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 sm:p-3 sm:rounded-2xl sm:bg-[var(--bg-surface)] sm:border sm:border-[var(--border-default)] sm:hover:bg-[var(--bg-subtle)] transition disabled:opacity-45 cursor-pointer group"
          >
            <span className="w-12 h-12 sm:w-8 sm:h-8 rounded-2xl sm:rounded-lg bg-[var(--bg-surface)] sm:bg-[var(--accent-soft)] border border-[var(--border-default)] sm:border-0 text-[var(--accent-ink)] flex items-center justify-center group-hover:bg-[var(--accent-soft)] transition-colors shrink-0">
              <Plus className="w-5 h-5 sm:w-4 sm:h-4" />
            </span>
            <span className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
              Catat
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={!canCreateTrx}
            onClick={() => {
              triggerHaptic(10);
              onOpenVoice();
            }}
            className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 sm:p-3 sm:rounded-2xl sm:bg-[var(--bg-surface)] sm:border sm:border-[var(--border-default)] sm:hover:bg-[var(--bg-subtle)] transition disabled:opacity-45 cursor-pointer group"
          >
            <span className="w-12 h-12 sm:w-8 sm:h-8 rounded-2xl sm:rounded-lg bg-[var(--bg-surface)] sm:bg-[var(--accent-soft)] border border-[var(--border-default)] sm:border-0 text-[var(--accent-ink)] flex items-center justify-center group-hover:bg-[var(--accent-soft)] transition-colors shrink-0">
              <Mic className="w-5 h-5 sm:w-4 sm:h-4" />
            </span>
            <span className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)]">
              Suara
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              triggerHaptic(8);
              onNavigate("budgets");
            }}
            className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 sm:p-3 sm:rounded-2xl sm:bg-[var(--bg-surface)] sm:border sm:border-[var(--border-default)] sm:hover:bg-[var(--bg-subtle)] transition cursor-pointer group"
          >
            <span className="w-12 h-12 sm:w-8 sm:h-8 rounded-2xl sm:rounded-lg bg-[var(--bg-surface)] sm:bg-[var(--bg-subtle)] border border-[var(--border-default)] sm:border-0 text-[var(--ink-secondary)] flex items-center justify-center group-hover:bg-[var(--bg-subtle)] transition-colors shrink-0">
              <Wallet className="w-5 h-5 sm:w-4 sm:h-4" />
            </span>
            <span className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)] truncate">
              {isPersonal ? "Pocket" : "RAB"}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              triggerHaptic(8);
              onNavigate("special");
            }}
            className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 sm:p-3 sm:rounded-2xl sm:bg-[var(--bg-surface)] sm:border sm:border-[var(--border-default)] sm:hover:bg-[var(--bg-subtle)] transition cursor-pointer group"
          >
            <span className="w-12 h-12 sm:w-8 sm:h-8 rounded-2xl sm:rounded-lg bg-[var(--bg-surface)] sm:bg-[var(--bg-subtle)] border border-[var(--border-default)] sm:border-0 text-[var(--ink-secondary)] flex items-center justify-center group-hover:bg-[var(--bg-subtle)] transition-colors shrink-0">
              {isPersonal ? (
                <PiggyBank className="w-5 h-5 sm:w-4 sm:h-4" />
              ) : (
                <Users className="w-5 h-5 sm:w-4 sm:h-4" />
              )}
            </span>
            <span className="text-xs sm:text-sm font-semibold text-[var(--ink-primary)] truncate">
              {isPersonal ? "Target" : "Iuran"}
            </span>
          </motion.button>
        </section>

        {/* Mobile Compact 7-Day Sparkline Card */}
        <section className="lg:hidden p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ink-primary)]">
              Tren pengeluaran 7 hari
            </span>
            <span
              className={`font-mono text-xs font-medium text-[var(--accent-ink)] tabular-nums whitespace-nowrap ${blurCls}`}
            >
              {formatRupiah(sparkline7.total7)}
            </span>
          </div>
          <Sparkline
            values={sparkline7.values}
            label="Tren pengeluaran 7 hari terakhir"
            className="w-full h-11 text-[var(--accent-ink)]"
          />
          <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span>{sparkline7.labels[0]}</span>
            <span>{sparkline7.labels[1]}</span>
            <span>{sparkline7.labels[2]}</span>
          </div>
        </section>

        {/* Onboarding Checklist (Conditional) */}
        {showOnboarding && (
          <section
            aria-label="Langkah awal"
            className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Mulai dengan {onboardingSteps.length} langkah
                </h2>
                <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                  {onboardingDone} dari {onboardingSteps.length} selesai
                </p>
              </div>
              <button
                type="button"
                onClick={dismissOnboarding}
                className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition cursor-pointer shrink-0"
              >
                Sembunyikan
              </button>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden mb-3">
              <div
                style={{ width: `${(onboardingDone / onboardingSteps.length) * 100}%` }}
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              />
            </div>
            <ul className="space-y-1">
              {onboardingSteps.map((step) => (
                <li key={step.label}>
                  <button
                    type="button"
                    disabled={step.done}
                    onClick={step.run}
                    className="w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left hover:bg-[var(--bg-subtle)] disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-default"
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                        step.done
                          ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                          : "border-[var(--border-default)] text-transparent"
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <span
                      className={`flex-1 text-sm ${
                        step.done
                          ? "text-[var(--ink-muted)] line-through"
                          : "text-[var(--ink-primary)] font-medium"
                      }`}
                    >
                      {step.label}
                    </span>
                    {!step.done && <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Recent 5 Transactions (Mutasi Terbaru) */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              Mutasi terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("transactions")}
              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              Lihat semua
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <EmptyState
                compact
                icon={<Plus className="w-5 h-5" />}
                title="Belum ada transaksi"
                description="Catat transaksi pertama lewat tombol Catat atau Suara."
                actionLabel={canCreateTrx ? "Catat transaksi pertama" : undefined}
                onAction={onOpenQuickAdd}
              />
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] divide-y divide-[var(--border-default)] overflow-hidden">
              {transactions.slice(0, 5).map((t) => (
                <div
                  key={t.transaction_id}
                  onClick={() => onNavigate("transactions")}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-canvas)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryBadgeIcon
                      nama={t.nama_kategori}
                      tipe={t.tipe}
                      perilaku={t.perilaku}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                        {t.keterangan || t.nama_kategori}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] truncate">
                        {t.nama_kategori}
                        {t.nama_detail ? ` · ${t.nama_detail}` : ""} · {formatDateID(t.tanggal)}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono text-sm font-semibold tabular-nums ${blurCls} ${
                        t.status === "VOID" || t.status === "REJECTED"
                          ? "line-through text-[var(--ink-muted)]"
                          : t.tipe === "INCOME"
                          ? "text-[var(--status-positive)]"
                          : t.tipe === "SETORAN"
                          ? "text-[var(--status-info)]"
                          : "text-[var(--ink-primary)]"
                      }`}
                    >
                      {t.tipe === "INCOME" ? "+" : t.tipe === "SETORAN" ? "" : "-"}
                      {formatRupiah(t.amount)}
                    </div>
                    {t.status !== "APPROVED" && (
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                          t.status === "PENDING"
                            ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                            : t.status === "REJECTED"
                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : "bg-[var(--bg-subtle)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {t.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT 5 COLUMNS: Top Pocket/RAB Progress + Active Goal/Iuran Highlight + Desktop 7-Day Sparkline */}
      <div className="lg:col-span-5 flex flex-col gap-5 sm:gap-6 min-w-0">
        {/* Top Pocket / RAB Cards */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              {isPersonal ? "Pocket teratas" : "RAB kegiatan teratas"}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("budgets")}
              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              Atur batas
            </button>
          </div>

          {sortedBudgets.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-[var(--bg-surface)] border border-dashed border-[var(--border-default)]">
              <p className="text-sm font-semibold text-[var(--ink-primary)] mb-1">
                Belum ada anggaran terpasang
              </p>
              <p className="text-xs text-[var(--ink-muted)] mb-4">
                Pasang batas pengeluaran atau RAB agar pemakaian terpantau otomatis.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("budgets")}
                className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
              >
                Tambah anggaran
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {sortedBudgets.slice(0, 4).map((b, idx) => {
                const meta = statusMeta(b.status_anggaran);
                return (
                  <article
                    key={b.budget_id}
                    onClick={() => onNavigate("budgets")}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--accent-border)] transition-colors flex flex-col gap-2.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <CategoryBadgeIcon
                          nama={b.nama_kategori}
                          tipe="EXPENSE"
                          perilaku={b.perilaku}
                          size="sm"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                            {b.nama_kategori}
                          </span>
                          <span
                            className={`font-mono text-xs text-[var(--ink-muted)] tabular-nums truncate ${blurCls}`}
                          >
                            {formatRupiah(b.realisasi)} / {formatRupiah(b.limit_amount)}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 whitespace-nowrap tabular-nums ${meta.pill}`}
                      >
                        {meta.label} · {Math.round(b.persen_terpakai)}%
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: 0.45,
                          delay: Math.min(idx * 0.05, 0.25),
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        style={{
                          width: `${Math.min(b.persen_terpakai, 100)}%`,
                          transformOrigin: "left",
                        }}
                        className={`h-full rounded-full ${meta.bar}`}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Target Tabungan (Personal) OR Active Iuran Kas (Organisasi) Highlight Card */}
        {isPersonal && activeGoal && (
          <section
            onClick={() => onNavigate("special")}
            className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--accent-border)] transition-colors flex flex-col gap-3 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                  Target tabungan aktif
                </span>
                <span className="text-base font-semibold text-[var(--ink-primary)] truncate">
                  {activeGoal.nama}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] font-mono text-xs font-semibold tabular-nums shrink-0">
                {Math.round(activeGoal.persen_progres)}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                style={{ width: `${Math.min(activeGoal.persen_progres, 100)}%` }}
                className="h-full rounded-full bg-[var(--accent)]"
              />
            </div>
            <div
              className={`flex items-center justify-between font-mono text-xs tabular-nums ${blurCls}`}
            >
              <span className="text-[var(--ink-secondary)]">
                Terkumpul {formatRupiah(activeGoal.total_terkumpul)}
              </span>
              <span className="text-[var(--ink-muted)]">
                Target {formatRupiah(activeGoal.target_amount)}
              </span>
            </div>
          </section>
        )}

        {!isPersonal && activeIuran && (
          <section
            onClick={() => onNavigate("special")}
            className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--accent-border)] transition-colors flex flex-col gap-3 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                  Iuran kas aktif
                </span>
                <span className="text-base font-semibold text-[var(--ink-primary)] truncate">
                  {activeIuran.nama}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] font-mono text-xs font-semibold tabular-nums shrink-0">
                {activeIuran.peserta_lunas}/{activeIuran.total_peserta} Lunas
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                style={{
                  width: `${
                    activeIuran.total_peserta > 0
                      ? Math.min(
                          (activeIuran.peserta_lunas / activeIuran.total_peserta) * 100,
                          100
                        )
                      : 0
                  }%`,
                }}
                className="h-full rounded-full bg-[var(--accent)]"
              />
            </div>
            <div
              className={`flex items-center justify-between font-mono text-xs tabular-nums ${blurCls}`}
            >
              <span className="text-[var(--ink-secondary)]">
                Terkumpul {formatRupiah(activeIuran.dana_terkumpul)}
              </span>
              <span className="text-[var(--ink-muted)]">
                Piutang {formatRupiah(activeIuran.total_piutang)}
              </span>
            </div>
          </section>
        )}

        {/* Desktop 7-Day Spending Sparkline Card */}
        <section className="hidden lg:flex p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                Ritme pengeluaran
              </span>
              <span className="text-base font-semibold text-[var(--ink-primary)]">
                Tren 7 hari terakhir
              </span>
            </div>
            <span
              className={`font-mono text-xs font-semibold text-[var(--accent-ink)] tabular-nums ${blurCls}`}
            >
              {formatRupiah(sparkline7.total7)}
            </span>
          </div>
          <Sparkline
            values={sparkline7.values}
            label="Tren pengeluaran 7 hari terakhir"
            className="w-full h-14 text-[var(--accent-ink)]"
          />
          <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span>{sparkline7.labels[0]}</span>
            <span>{sparkline7.labels[1]}</span>
            <span>{sparkline7.labels[2]}</span>
          </div>
        </section>
      </div>

      {/* Confirm Dialog for Reject Action */}
      <ConfirmDialog
        open={Boolean(rejectTarget)}
        variant="danger"
        loading={rejecting}
        title="Tolak pengajuan transaksi?"
        description={
          rejectTarget
            ? `Pengajuan ${rejectTarget.nama_kategori} senilai ${formatRupiah(
                rejectTarget.amount
              )} akan ditandai ditolak dan tidak masuk ke realisasi anggaran.`
            : ""
        }
        confirmLabel="Ya, tolak"
        onConfirm={confirmReject}
        onCancel={() => setRejectTarget(null)}
      />
    </div>
  );
}
