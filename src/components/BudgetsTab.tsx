"use client";
import { tourFetch } from "@/lib/sql-tour";

import { PieChart as PieChartIcon } from "lucide-react";
import { EmptyState } from "./ui/EmptyState";

import { useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeftRight, ArrowRight, Pencil, Plus, Trash2, AlertTriangle } from "lucide-react";
import type { BudgetStatusItem, CategoryItem, WorkspaceInfo } from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { CurrencyInput } from "./ui/CurrencyInput";
import { ConfirmDialog } from "./ui/ConfirmDialog";

interface BudgetsTabProps {
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  budgets: BudgetStatusItem[];
  privacyMode: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BudgetsTab({
  workspace,
  categories,
  budgets,
  privacyMode,
  onRefresh,
  onNotify,
}: BudgetsTabProps) {
  const isAdmin = workspace.role === "ADMIN";
  const blurCls = privacyMode ? "privacy-blur" : "";
  const expenseCategories = categories.filter((c) => c.tipe === "EXPENSE" && c.aktif);

  const [createOpen, setCreateOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<BudgetStatusItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BudgetStatusItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create fields
  const [categoryId, setCategoryId] = useState("");
  const [nama, setNama] = useState("");
  const [tglMulai, setTglMulai] = useState("2026-12-01");
  const [tglSelesai, setTglSelesai] = useState("2026-12-31");
  const [limitAmount, setLimitAmount] = useState("");

  // Edit fields
  const [editNama, setEditNama] = useState("");
  const [editLimit, setEditLimit] = useState("");

  // Transfer fields
  const [fromBudgetId, setFromBudgetId] = useState("");
  const [toBudgetId, setToBudgetId] = useState("");
  const [shiftAmount, setShiftAmount] = useState("");

  const totalLimit = budgets.reduce((acc, b) => acc + b.limit_amount, 0);
  const totalRealisasi = budgets.reduce((acc, b) => acc + b.realisasi, 0);
  const overallPct = totalLimit > 0 ? Math.round((totalRealisasi / totalLimit) * 100) : 0;

  // Top 3 spent budgets for Stitch Proporsi Donut Chart
  const donutSegments = (() => {
    const spent = [...budgets]
      .filter((b) => b.realisasi > 0)
      .sort((a, b) => b.realisasi - a.realisasi);
    const totalSpent = spent.reduce((s, b) => s + b.realisasi, 0);
    if (totalSpent <= 0) return [];
    const top = spent.slice(0, 3);
    const rest = spent.slice(3).reduce((s, b) => s + b.realisasi, 0);
    const items = [
      ...top.map((b) => ({ name: b.nama_kategori, value: b.realisasi })),
      ...(rest > 0 ? [{ name: "Lainnya", value: rest }] : []),
    ];
    const palette = [
      "text-[var(--accent)]",
      "text-[var(--status-warning)]",
      "text-[var(--status-danger)]",
      "text-[var(--status-info)]",
    ];
    const dotPalette = [
      "bg-[var(--accent)]",
      "bg-[var(--status-warning)]",
      "bg-[var(--status-danger)]",
      "bg-[var(--status-info)]",
    ];
    const circ = 2 * Math.PI * 38;
    let offset = 0;
    return items.map((item, idx) => {
      const pct = Math.round((item.value / totalSpent) * 100);
      const len = (item.value / totalSpent) * circ;
      const seg = {
        ...item,
        pct,
        dash: `${len.toFixed(1)} ${circ.toFixed(1)}`,
        offset: -offset,
        strokeCls: palette[idx % palette.length],
        dotCls: dotPalette[idx % dotPalette.length],
      };
      offset += len;
      return seg;
    });
  })();

  const availableSources = [...budgets]
    .filter((b) => b.perilaku === "PENGELUARAN" && b.sisa_limit > 0)
    .sort((a, b) => b.sisa_limit - a.sisa_limit);
  const srcBudget = budgets.find((b) => String(b.budget_id) === fromBudgetId);
  const dstBudget = budgets.find((b) => String(b.budget_id) === toBudgetId);
  const maxTransferable =
    srcBudget && srcBudget.perilaku === "PENGELUARAN"
      ? Math.max(0, Math.floor(srcBudget.sisa_limit))
      : 0;
  const shiftNum = Number(shiftAmount || 0);
  const shiftExceedsAvailable = Boolean(
    srcBudget && shiftNum > 0 && srcBudget.limit_amount - shiftNum < srcBudget.realisasi
  );

  function formatSourceBudgetOption(b: BudgetStatusItem): string {
    if (b.perilaku === "SIMPANAN") {
      return b.sisa_limit <= 0
        ? `${b.nama_kategori} (Target Simpanan · Surplus +${formatRupiah(Math.abs(b.sisa_limit))})`
        : `${b.nama_kategori} (Target Simpanan · Kurang ${formatRupiah(b.sisa_limit)})`;
    }
    return b.sisa_limit > 0
      ? `${b.nama_kategori} (Sisa ${formatRupiah(b.sisa_limit)})`
      : `${b.nama_kategori} (Sisa habis · ${formatRupiah(b.sisa_limit)})`;
  }

  function formatDestBudgetOption(b: BudgetStatusItem): string {
    if (b.perilaku === "SIMPANAN") {
      return `${b.nama_kategori} (Target ${formatRupiah(b.limit_amount)})`;
    }
    return `${b.nama_kategori} (Limit ${formatRupiah(b.limit_amount)}${
      b.sisa_limit < 0 ? " · Over" : ""
    })`;
  }

  function pickDefaultDestination(sourceId: string): string {
    const overTarget = budgets.find(
      (b) => String(b.budget_id) !== sourceId && b.sisa_limit < 0
    );
    if (overTarget) return String(overTarget.budget_id);
    const other = budgets.find((b) => String(b.budget_id) !== sourceId);
    return other ? String(other.budget_id) : "";
  }

  function handleFromBudgetChange(nextFromId: string) {
    setFromBudgetId(nextFromId);
    if (!toBudgetId || toBudgetId === nextFromId) {
      setToBudgetId(pickDefaultDestination(nextFromId));
    }
  }

  function openTransferSheet() {
    if (!fromBudgetId || !availableSources.some((b) => String(b.budget_id) === fromBudgetId)) {
      const bestSrc = availableSources[0];
      if (bestSrc) {
        const srcId = String(bestSrc.budget_id);
        setFromBudgetId(srcId);
        setToBudgetId(pickDefaultDestination(srcId));
      }
    } else if (!toBudgetId || toBudgetId === fromBudgetId) {
      setToBudgetId(pickDefaultDestination(fromBudgetId));
    }
    setTransferOpen(true);
  }

  function openEditSheet(b: BudgetStatusItem) {
    setEditTarget(b);
    setEditNama(b.nama_anggaran || "");
    setEditLimit(String(Math.round(b.limit_amount)));
  }

  useTourAction("budget-create", payload => {
    const cat = categories.find(c => c.nama === String(payload.category));
    if (!cat) throw new Error("Kategori pocket belum tersedia.");
    const now = new Date(); const y = now.getFullYear(); const m = now.getMonth();
    const date = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    setCategoryId(String(cat.category_id)); setNama(`Pocket ${cat.nama}`);
    setTglMulai(date(new Date(y,m,1))); setTglSelesai(date(new Date(y,m+1,0)));
    setLimitAmount(String(payload.amount || 200000)); setCreateOpen(true);
  }, () => submitTourForm("budget-create-form"));

  async function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: Number(categoryId),
          nama,
          tgl_mulai: tglMulai,
          tgl_selesai: tglSelesai,
          limit_amount: Number(limitAmount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify("Anggaran baru berhasil disimpan.");
      setNama("");
      setLimitAmount("");
      setCreateOpen(false);
      await onRefresh();
      finishTourAction("budget-create");
    } catch (err) {
      finishTourAction("budget-create", err);
      onNotify(err instanceof Error ? err.message : "Gagal menyimpan anggaran.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/budgets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          budget_id: editTarget.budget_id,
          nama: editNama,
          limit_amount: Number(editLimit),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Anggaran "${editTarget.nama_kategori}" diperbarui.`);
      setEditTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal memperbarui anggaran.", true);
    } finally {
      setSubmitting(false);
    }
  }

  useTourAction("shift-limit", payload => {
    const source = budgets.find(b => b.nama_kategori === "Transportasi" && b.sisa_limit >= 50000);
    const dest = budgets.find(b => b.nama_kategori === String(payload.destination || "Makan"));
    if (!source || !dest) throw new Error("Pocket demo tidak tersedia atau sisa Transportasi kurang dari Rp50.000.");
    setFromBudgetId(String(source.budget_id)); setToBudgetId(String(dest.budget_id));
    setShiftAmount("50000"); setTransferOpen(true);
  }, () => submitTourForm("budget-transfer-form"));

  async function handleTransferLimit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/budgets/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: workspace.workspace_id,
          from_budget_id: Number(fromBudgetId),
          to_budget_id: Number(toBudgetId),
          amount: Number(shiftAmount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify("Pemindahan limit antar pocket berhasil disimpan.");
      setShiftAmount("");
      setFromBudgetId("");
      setToBudgetId("");
      setTransferOpen(false);
      await onRefresh();
      finishTourAction("shift-limit");
    } catch (err) {
      finishTourAction("shift-limit", err);
      onNotify(err instanceof Error ? err.message : "Pemindahan limit dibatalkan.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch(`/api/budgets?budgetId=${deleteTarget.budget_id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Anggaran "${deleteTarget.nama_kategori}" dihapus.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal menghapus anggaran.", true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT 8 COLUMNS: Summary Card + Pocket/RAB Grid */}
      <div className="lg:col-span-8 space-y-5 min-w-0">
      {/* Summary & Action Strip */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="grid grid-cols-3 gap-4 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-8 sm:gap-y-2">
            <div>
              <div className="text-[11px] sm:text-xs text-[var(--ink-muted)]">Total batas</div>
              <div
                className={`text-sm sm:text-xl font-semibold text-[var(--ink-primary)] tabular-nums ${blurCls}`}
              >
                {formatRupiah(totalLimit)}
              </div>
            </div>
            <div>
              <div className="text-[11px] sm:text-xs text-[var(--ink-muted)]">Terpakai</div>
              <div
                className={`text-sm sm:text-xl font-semibold text-[var(--ink-primary)] tabular-nums ${blurCls}`}
              >
                {formatRupiah(totalRealisasi)}
              </div>
            </div>
            <div>
              <div className="text-[11px] sm:text-xs text-[var(--ink-muted)]">
                {totalLimit - totalRealisasi < 0 ? "Melebihi" : "Sisa"}
              </div>
              <div
                className={`text-sm sm:text-xl font-semibold tabular-nums ${blurCls} ${
                  totalLimit - totalRealisasi < 0
                    ? "text-[var(--status-danger)]"
                    : "text-[var(--status-positive)]"
                }`}
              >
                {formatRupiah(Math.abs(totalLimit - totalRealisasi))}
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              {workspace.tipe === "PERSONAL" && budgets.length >= 2 && (
                <button
                  type="button"
                  onClick={openTransferSheet}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--ink-primary)] transition cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Geser limit
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {workspace.tipe === "PERSONAL" ? "Tambah limit" : "Tambah RAB"}
              </button>
            </div>
          )}
        </div>

        {totalLimit > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
              <span>Serapan keseluruhan</span>
              <span className="font-semibold text-[var(--ink-secondary)]">
                {Math.round((totalRealisasi / totalLimit) * 100)}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  width: `${Math.min((totalRealisasi / totalLimit) * 100, 100)}%`,
                  transformOrigin: "left",
                }}
                className={`h-full rounded-full ${
                  totalRealisasi > totalLimit
                    ? "bg-[var(--status-danger)]"
                    : totalRealisasi / totalLimit >= 0.8
                    ? "bg-[var(--status-warning)]"
                    : "bg-[var(--accent)]"
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Budget Cards Grid */}
      {budgets.length === 0 ? (
        <EmptyState
          icon={<PieChartIcon className="w-5 h-5" />}
          title="Belum ada anggaran terpasang"
          description="Pasang batas pengeluaran atau RAB lewat tombol tambah di atas agar pemakaian terpantau otomatis."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => {
            const isOver = b.status_anggaran === "Over";
            const isWarn = b.status_anggaran === "Waspada";
            const isGood = b.status_anggaran === "Tercapai" || b.status_anggaran === "Aman";

            return (
              <div
                key={b.budget_id}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CategoryBadgeIcon
                        nama={b.nama_kategori}
                        tipe="EXPENSE"
                        perilaku={b.perilaku}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-sm text-[var(--ink-primary)] truncate">
                            {b.nama_kategori}
                          </h4>
                          {b.perilaku === "SIMPANAN" && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--status-info-bg)] text-[var(--status-info)] text-[10px] font-medium shrink-0">
                              Simpanan
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--ink-secondary)] truncate">
                          {b.nama_anggaran || "Periode anggaran"}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5 tabular-nums">
                          {formatDateID(b.tgl_mulai)} – {formatDateID(b.tgl_selesai)}
                        </p>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditSheet(b)}
                          aria-label={`Edit anggaran ${b.nama_kategori}`}
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(b)}
                          aria-label={`Hapus anggaran ${b.nama_kategori}`}
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className={`flex items-baseline justify-between mt-4 mb-2 tabular-nums ${blurCls}`}
                  >
                    <span className="text-lg font-semibold text-[var(--ink-primary)]">
                      {formatRupiah(b.realisasi)}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      dari {formatRupiah(b.limit_amount)}
                    </span>
                  </div>

                  <div className="relative w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        width: `${Math.min(b.persen_terpakai, 100)}%`,
                        transformOrigin: "left",
                      }}
                      className={`h-full rounded-full ${
                        isOver
                          ? "bg-[var(--status-danger)]"
                          : isWarn
                          ? "bg-[var(--status-warning)]"
                          : isGood
                          ? "bg-[var(--status-positive)]"
                          : "bg-[var(--status-info)]"
                      }`}
                    />
                    {b.perilaku === "PENGELUARAN" && (
                      <div
                        title="Batas waspada 80%"
                        className="absolute top-0 bottom-0 left-[80%] w-[1.5px] bg-[var(--ink-muted)]/45"
                      />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-xs">
                  <span className={`text-[var(--ink-muted)] tabular-nums ${blurCls}`}>
                    {b.perilaku === "SIMPANAN"
                      ? b.sisa_limit <= 0
                        ? `Surplus ${formatRupiah(Math.abs(b.sisa_limit))}`
                        : `Kurang ${formatRupiah(b.sisa_limit)}`
                      : b.sisa_limit < 0
                      ? `Melebihi ${formatRupiah(Math.abs(b.sisa_limit))}`
                      : `Sisa ${formatRupiah(b.sisa_limit)}`}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-medium tabular-nums ${
                      isOver
                        ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                        : isWarn
                        ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                        : isGood
                        ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                        : "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                    }`}
                  >
                    {b.status_anggaran === "Over" ? "Over" : b.status_anggaran} ·{" "}
                    {Math.round(b.persen_terpakai)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {/* RIGHT 4 COLUMNS: Proporsi Pengeluaran Donut Chart + Inline Geser Batas Pocket (Desktop) */}
      <aside className="lg:col-span-4 space-y-5 min-w-0">
        {donutSegments.length > 0 && (
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                Proporsi Pengeluaran
              </h2>
              <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                {budgets.length} pos
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="12"
                    className="text-[var(--bg-subtle)]"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.name}
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="12"
                      strokeDasharray={seg.dash}
                      strokeDashoffset={seg.offset}
                      className={seg.strokeCls}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
                    {overallPct}%
                  </span>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">Pakai</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                {donutSegments.map((seg) => (
                  <div
                    key={seg.name}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${seg.dotCls}`}
                        aria-hidden="true"
                      />
                      <span className="text-[var(--ink-secondary)] truncate">{seg.name}</span>
                    </div>
                    <span className="font-mono font-medium text-[var(--ink-primary)] tabular-nums shrink-0">
                      {seg.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {isAdmin && workspace.tipe === "PERSONAL" && budgets.length >= 2 && (
          <section className="hidden lg:flex p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--ink-primary)] leading-tight">
                  Geser Batas Pocket
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Realokasi sisa limit antar kategori
                </p>
              </div>
            </div>

            <form onSubmit={handleTransferLimit} className="space-y-3">
              {availableSources.length === 0 && (
                <div className="p-3 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs">
                  Semua pocket saat ini sudah habis/melebihi batas. Naikkan batas salah satu pocket lewat tombol Edit sebelum menggeser limit.
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                  Dari pocket
                </label>
                <select
                  required
                  value={fromBudgetId}
                  onChange={(e) => handleFromBudgetChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] text-sm text-[var(--ink-primary)] border border-[var(--border-default)]"
                >
                  <option value="">Pilih pocket yang masih punya sisa</option>
                  {budgets.map((b) => {
                    const canTransfer = b.perilaku === "PENGELUARAN" && b.sisa_limit > 0;
                    return (
                      <option key={b.budget_id} value={b.budget_id} disabled={!canTransfer}>
                        {formatSourceBudgetOption(b)}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                  Ke pocket tujuan
                </label>
                <select
                  required
                  value={toBudgetId}
                  onChange={(e) => setToBudgetId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] text-sm text-[var(--ink-primary)] border border-[var(--border-default)]"
                >
                  <option value="">Pilih pocket tujuan</option>
                  {budgets
                    .filter((b) => String(b.budget_id) !== fromBudgetId)
                    .map((b) => (
                      <option key={b.budget_id} value={b.budget_id}>
                        {formatDestBudgetOption(b)}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                  Nominal geser
                </label>
                <CurrencyInput
                  required
                  value={shiftAmount}
                  onChange={setShiftAmount}
                  placeholder="50.000"
                />
                {srcBudget && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                    <span>Maksimal: {formatRupiah(maxTransferable)}</span>
                    {maxTransferable > 0 && (
                      <div className="flex items-center gap-1.5">
                        {maxTransferable >= 50000 && (
                          <button
                            type="button"
                            onClick={() => setShiftAmount("50000")}
                            className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)] font-medium cursor-pointer"
                          >
                            Rp 50rb
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShiftAmount(String(maxTransferable))}
                          className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-medium cursor-pointer"
                        >
                          Pakai maks
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {srcBudget && maxTransferable <= 0 && (
                <p className="text-xs text-[var(--status-danger)]">
                  Pocket {srcBudget.nama_kategori} tidak punya sisa limit tersisa. Pilih pocket lain dengan sisa positif.
                </p>
              )}
              {shiftExceedsAvailable && srcBudget && maxTransferable > 0 && (
                <p className="text-xs text-[var(--status-danger)]">
                  Melebihi sisa limit {srcBudget.nama_kategori} (maks {formatRupiah(maxTransferable)}).
                </p>
              )}

              <button
                type="submit"
                disabled={
                  submitting || shiftExceedsAvailable || !srcBudget || !dstBudget || shiftNum <= 0
                }
                className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? "Memindahkan..." : "Pindahkan batas"}
              </button>
            </form>
          </section>
        )}
      </aside>

      {/* Sheet: Tambah Limit / RAB */}
      <SlideOverSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={workspace.tipe === "PERSONAL" ? "Pasang limit pocket" : "Susun RAB baru"}
        subtitle="Rentang tanggal pada kategori yang sama tidak boleh saling tumpang tindih"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="budget-create-form"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? "Menyimpan..." : "Simpan anggaran"}
            </button>
          </div>
        }
      >
        <form id="budget-create-form" onSubmit={handleCreateBudget} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Kategori pengeluaran / simpanan
            </label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Pilih kategori</option>
              {expenseCategories.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.nama} ({c.perilaku === "SIMPANAN" ? "Simpanan" : "Pengeluaran"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nama anggaran <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
            </label>
            <input
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Mis. Limit Des 2026 atau RAB Seminar"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Tanggal mulai
              </label>
              <input
                type="date"
                required
                value={tglMulai}
                onChange={(e) => setTglMulai(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Tanggal selesai
              </label>
              <input
                type="date"
                required
                value={tglSelesai}
                onChange={(e) => setTglSelesai(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nominal limit / pagu RAB
            </label>
            <CurrencyInput
              required
              size="lg"
              value={limitAmount}
              onChange={setLimitAmount}
              placeholder="500.000"
            />
          </div>
        </form>
      </SlideOverSheet>

      {/* Sheet: Edit Budget (PATCH /api/budgets) */}
      <SlideOverSheet
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.nama_kategori}` : "Edit anggaran"}
        subtitle={
          editTarget
            ? `Periode ${formatDateID(editTarget.tgl_mulai)} – ${formatDateID(
                editTarget.tgl_selesai
              )}`
            : undefined
        }
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="budget-edit-form"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? "Menyimpan..." : "Simpan perubahan"}
            </button>
          </div>
        }
      >
        <form id="budget-edit-form" onSubmit={handleEditBudget} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nama anggaran
            </label>
            <input
              type="text"
              value={editNama}
              onChange={(e) => setEditNama(e.target.value)}
              placeholder="Nama anggaran"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nominal limit baru
            </label>
            <CurrencyInput
              required
              size="lg"
              value={editLimit}
              onChange={setEditLimit}
              placeholder="0"
            />
          </div>
        </form>
      </SlideOverSheet>

      {/* Sheet: Geser Limit Antar Pocket + Live Preview */}
      <SlideOverSheet
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Geser limit antar pocket"
        subtitle="Kedua perubahan limit diproses bersamaan dalam satu transaksi atomik"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTransferOpen(false)}
              className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="budget-transfer-form"
              disabled={submitting || shiftExceedsAvailable || !srcBudget || !dstBudget || shiftNum <= 0}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Memindahkan..." : "Pindahkan limit"}
            </button>
          </div>
        }
      >
        <form id="budget-transfer-form" onSubmit={handleTransferLimit} className="space-y-4">
          {availableSources.length === 0 && (
            <div className="p-3 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs">
              Semua pocket saat ini sudah habis/melebihi batas realisasi. Naikkan batas salah satu pocket lewat tombol Edit sebelum memindahkan limit.
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Pocket asal (limit dikurangi)
            </label>
            <select
              required
              value={fromBudgetId}
              onChange={(e) => handleFromBudgetChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Pilih pocket yang masih punya sisa</option>
              {budgets.map((b) => {
                const canTransfer = b.perilaku === "PENGELUARAN" && b.sisa_limit > 0;
                return (
                  <option key={b.budget_id} value={b.budget_id} disabled={!canTransfer}>
                    {formatSourceBudgetOption(b)}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Pocket tujuan (limit ditambah)
            </label>
            <select
              required
              value={toBudgetId}
              onChange={(e) => setToBudgetId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Pilih pocket tujuan</option>
              {budgets
                .filter((b) => String(b.budget_id) !== fromBudgetId)
                .map((b) => (
                  <option key={b.budget_id} value={b.budget_id}>
                    {formatDestBudgetOption(b)}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nominal yang dipindahkan
            </label>
            <CurrencyInput
              required
              size="lg"
              value={shiftAmount}
              onChange={setShiftAmount}
              placeholder="50.000"
            />
            {srcBudget && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                <span>
                  Maksimal bisa dipindahkan: <strong className="text-[var(--ink-primary)]">{formatRupiah(maxTransferable)}</strong>
                </span>
                {maxTransferable > 0 && (
                  <div className="flex items-center gap-1.5">
                    {maxTransferable >= 50000 && (
                      <button
                        type="button"
                        onClick={() => setShiftAmount("50000")}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)] font-medium cursor-pointer"
                      >
                        Rp 50rb
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShiftAmount(String(maxTransferable))}
                      className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-medium cursor-pointer"
                    >
                      Pakai maks
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Preview Box */}
          {srcBudget && dstBudget && shiftNum > 0 && (
            <div
              className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                shiftExceedsAvailable
                  ? "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)]"
                  : "bg-[var(--bg-canvas)] border-[var(--border-default)]"
              }`}
            >
              <div className="font-semibold text-[var(--ink-primary)]">
                Pratinjau perubahan limit
              </div>

              <div className="space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--ink-secondary)] truncate">
                    {srcBudget.nama_kategori}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium shrink-0">
                    <span className="text-[var(--ink-muted)]">
                      {formatRupiah(srcBudget.limit_amount)}
                    </span>
                    <ArrowRight className="w-3 h-3 text-[var(--ink-muted)]" />
                    <span
                      className={
                        shiftExceedsAvailable
                          ? "text-[var(--status-danger)] font-semibold"
                          : "text-[var(--ink-primary)] font-semibold"
                      }
                    >
                      {formatRupiah(srcBudget.limit_amount - shiftNum)}
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--ink-secondary)] truncate">
                    {dstBudget.nama_kategori}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium shrink-0">
                    <span className="text-[var(--ink-muted)]">
                      {formatRupiah(dstBudget.limit_amount)}
                    </span>
                    <ArrowRight className="w-3 h-3 text-[var(--ink-muted)]" />
                    <span className="text-[var(--status-positive)] font-semibold">
                      {formatRupiah(dstBudget.limit_amount + shiftNum)}
                    </span>
                  </span>
                </div>
              </div>

              {shiftExceedsAvailable && (
                <div className="pt-2 border-t border-[var(--status-danger-border)] flex items-start gap-2 text-[var(--status-danger)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Limit baru {srcBudget.nama_kategori} lebih kecil dari realisasi yang sudah
                    terpakai ({formatRupiah(srcBudget.realisasi)}). Kurangi nominal pemindahan.
                  </span>
                </div>
              )}
            </div>
          )}
        </form>
      </SlideOverSheet>

      {/* Confirm Delete Budget */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        variant="danger"
        loading={submitting}
        title="Hapus anggaran ini?"
        description={
          deleteTarget
            ? `Anggaran "${deleteTarget.nama_kategori}" (${formatRupiah(
                deleteTarget.limit_amount
              )}) akan dihapus. Catatan transaksi tidak ikut terhapus.`
            : ""
        }
        confirmLabel="Ya, hapus anggaran"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
