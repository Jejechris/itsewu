"use client";
import { tourFetch } from "@/lib/sql-tour";
import { useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";


import { SearchX } from "lucide-react";
import { EmptyState } from "./ui/EmptyState";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Search,
  Check,
  X,
  Ban,
  RotateCcw,
  SlidersHorizontal,
  Lock,
  Clock,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import type { CategoryItem, TransactionItem, WorkspaceInfo } from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { SwipeableRow, type SwipeAction } from "./ui/SwipeableRow";
import { dailyNet, groupByDay } from "./ui/date-groups";

interface TransactionsTabProps {
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  transactions: TransactionItem[];
  privacyMode: boolean;
  filters: {
    q: string;
    categoryId: string;
    tipe: string;
    status: string;
    from: string;
    to: string;
  };
  onFiltersChange: (next: TransactionsTabProps["filters"]) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

function statusPill(status: TransactionItem["status"]) {
  switch (status) {
    case "APPROVED":
      return "bg-[var(--status-positive-bg)] text-[var(--status-positive)]";
    case "PENDING":
      return "bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
    case "REJECTED":
      return "bg-[var(--status-danger-bg)] text-[var(--status-danger)]";
    case "VOID":
      return "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]";
  }
}

function formatDateTimeWIB(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function getMonthRange(offsetMonths: number): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  return { from: fmt(start), to: fmt(end) };
}

export function TransactionsTab({
  workspace,
  categories,
  transactions,
  privacyMode,
  filters,
  onFiltersChange,
  onRefresh,
  onNotify,
}: TransactionsTabProps) {
  const blurCls = privacyMode ? "privacy-blur" : "";
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [selectedTrx, setSelectedTrx] = useState<TransactionItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    trx: TransactionItem;
    action: "REJECT" | "VOID";
  } | null>(null);
  const [processing, setProcessing] = useState(false);

  useTourAction("org-approval", () => {
    const tx = transactions.find(t => t.status === "PENDING");
    if (!tx) throw new Error("Tidak ada pengajuan PENDING. Buat pengajuan anggota dahulu.");
    setSelectedTrx(tx);
    setDesktopInspectedId(tx.transaction_id);
  }, () => {
    if (!selectedTrx) throw new Error("Pilih transaksi yang menunggu persetujuan.");
    if (!processing) void executeStatusAction(selectedTrx.transaction_id, "APPROVE");
  });

  const thisMonth = getMonthRange(0);
  const lastMonth = getMonthRange(-1);

  const activeFilterCount = [
    filters.categoryId,
    filters.tipe,
    filters.status,
    filters.from,
    filters.to,
  ].filter(Boolean).length;

  const hasAnyFilter = Boolean(filters.q || activeFilterCount > 0);

  function resetFilters() {
    onFiltersChange({ q: "", categoryId: "", tipe: "", status: "", from: "", to: "" });
  }

  async function executeStatusAction(id: number, action: "APPROVE" | "REJECT" | "VOID") {
    setProcessing(true);
    try {
      const res = await tourFetch(`/api/transactions/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengubah status.");
      onNotify(`Status transaksi #${id} diperbarui menjadi ${data.status}.`);
      setConfirmAction(null);
      setSelectedTrx(null);
      await onRefresh();
      finishTourAction("org-approval");
    } catch (err) {
      finishTourAction("org-approval", err);
      onNotify(err instanceof Error ? err.message : "Gagal mengubah status.", true);
    } finally {
      setProcessing(false);
    }
  }

  const isThisMonth = filters.from === thisMonth.from && filters.to === thisMonth.to;
  const isLastMonth = filters.from === lastMonth.from && filters.to === lastMonth.to;
  const isAllDates = !filters.from && !filters.to;

  const dayGroups = groupByDay(transactions);
  const [desktopInspectedId, setDesktopInspectedId] = useState<number | null>(null);
  const inspectedTrx =
    transactions.find((t) => t.transaction_id === desktopInspectedId) ??
    transactions[0] ??
    null;

  function swipeActionsFor(t: TransactionItem): SwipeAction[] {
    if (workspace.role !== "ADMIN") return [];
    if (t.status === "PENDING") {
      return [
        {
          label: "Tolak",
          tone: "danger",
          onClick: () => setConfirmAction({ trx: t, action: "REJECT" }),
        },
        {
          label: "Setujui",
          tone: "positive",
          onClick: () => executeStatusAction(t.transaction_id, "APPROVE"),
        },
      ];
    }
    if (t.status === "APPROVED" && !t.linked_to_iuran) {
      return [
        {
          label: "Batalkan",
          tone: "neutral",
          onClick: () => setConfirmAction({ trx: t, action: "VOID" }),
        },
      ];
    }
    return [];
  }

  const quickChips: Array<{
    key: string;
    label: string;
    active: boolean;
    apply: () => void;
  }> = [
    {
      key: "all",
      label: "Semua",
      active: !filters.tipe && !filters.status,
      apply: () => onFiltersChange({ ...filters, tipe: "", status: "" }),
    },
    {
      key: "EXPENSE",
      label: "Pengeluaran",
      active: filters.tipe === "EXPENSE",
      apply: () =>
        onFiltersChange({ ...filters, tipe: filters.tipe === "EXPENSE" ? "" : "EXPENSE" }),
    },
    {
      key: "INCOME",
      label: "Pemasukan",
      active: filters.tipe === "INCOME",
      apply: () =>
        onFiltersChange({ ...filters, tipe: filters.tipe === "INCOME" ? "" : "INCOME" }),
    },
    ...(workspace.tipe === "PERSONAL"
      ? [
          {
            key: "SETORAN",
            label: "Setoran",
            active: filters.tipe === "SETORAN",
            apply: () =>
              onFiltersChange({
                ...filters,
                tipe: filters.tipe === "SETORAN" ? "" : "SETORAN",
              }),
          },
        ]
      : []),
    {
      key: "PENDING",
      label: "Menunggu",
      active: filters.status === "PENDING",
      apply: () =>
        onFiltersChange({ ...filters, status: filters.status === "PENDING" ? "" : "PENDING" }),
    },
  ];

  return (
    <div className="space-y-5">
      {workspace.role === "MEMBER" && workspace.mode_anggota === "LIHAT" && (
        <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
          Anda memiliki akses baca (mode LIHAT) pada organisasi ini.
        </div>
      )}

      {/* Search & Filter Toolbar (Canvas-integrated on mobile, card on desktop) */}
      <div className="md:rounded-2xl md:border md:border-[var(--border-default)] md:bg-[var(--bg-surface)] md:p-4 space-y-2.5 md:space-y-3">
        {/* Top Row: Search + Mobile Filter Trigger */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-2.5" />
            <input
              type="text"
              value={filters.q}
              onChange={(e) => onFiltersChange({ ...filters, q: e.target.value })}
              placeholder="Cari transaksi, kategori, atau catatan..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] md:bg-[var(--bg-canvas)] text-sm text-[var(--ink-primary)] focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--accent)]"
            />
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className="md:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)] shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-semibold tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="hidden md:inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )}
        </div>

        {/* Mobile Quick Filter Chips */}
        <div
          role="group"
          aria-label="Filter cepat"
          className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {quickChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-pressed={chip.active}
              onClick={chip.apply}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition active:scale-[0.97] cursor-pointer ${
                chip.active
                  ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)]"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Desktop Expanded Filter Row */}
        <div className="hidden md:flex flex-wrap items-center gap-2 pt-1">
          {/* Date Presets */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs">
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, from: "", to: "" })}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                isAllDates
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, ...thisMonth })}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                isThisMonth
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Bulan ini
            </button>
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, ...lastMonth })}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                isLastMonth
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Bulan lalu
            </button>
          </div>

          <input
            type="date"
            aria-label="Dari tanggal"
            value={filters.from}
            onChange={(e) => onFiltersChange({ ...filters, from: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)]"
          />
          <span className="text-xs text-[var(--ink-muted)]">–</span>
          <input
            type="date"
            aria-label="Sampai tanggal"
            value={filters.to}
            onChange={(e) => onFiltersChange({ ...filters, to: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)]"
          />

          <select
            value={filters.categoryId}
            onChange={(e) => onFiltersChange({ ...filters, categoryId: e.target.value })}
            aria-label="Filter kategori"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)]"
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.nama}
              </option>
            ))}
          </select>

          <select
            value={filters.tipe}
            onChange={(e) => onFiltersChange({ ...filters, tipe: e.target.value })}
            aria-label="Filter tipe"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)]"
          >
            <option value="">Semua tipe</option>
            <option value="EXPENSE">Pengeluaran</option>
            <option value="INCOME">Pemasukan</option>
            <option value="SETORAN">Setoran</option>
          </select>

          <select
            value={filters.status}
            onChange={(e) => onFiltersChange({ ...filters, status: e.target.value })}
            aria-label="Filter status"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)]"
          >
            <option value="">Semua status</option>
            <option value="APPROVED">Disetujui</option>
            <option value="PENDING">Menunggu</option>
            <option value="REJECTED">Ditolak</option>
            <option value="VOID">Dibatalkan</option>
          </select>
        </div>
      </div>

      {/* Empty State */}
      {transactions.length === 0 ? (
        <EmptyState
          icon={<SearchX className="w-5 h-5" />}
          title="Tidak ada transaksi ditemukan"
          description="Coba ubah rentang tanggal, kata kunci pencarian, atau filter status."
          actionLabel={
            filters.q || filters.categoryId || filters.tipe || filters.status || filters.from || filters.to
              ? "Reset semua filter"
              : undefined
          }
          onAction={() =>
            onFiltersChange({ q: "", categoryId: "", tipe: "", status: "", from: "", to: "" })
          }
        />
      ) : (
        <>
          {/* Mobile Grouped Banking Mutation List (< md) */}
          <div className="md:hidden space-y-4">
            {dayGroups.map((group) => {
              const net = dailyNet(group.items);
              return (
                <section key={group.key} className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      {group.label}
                    </h3>
                    <span
                      className={`text-[11px] font-medium tabular-nums text-[var(--ink-secondary)] ${blurCls}`}
                    >
                      {net >= 0 ? "+" : "-"}
                      {formatRupiah(Math.abs(net))}
                    </span>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden divide-y divide-[var(--border-subtle)]">
                    {group.items.map((t) => {
                      const statusLabel =
                        t.status === "PENDING"
                          ? "Menunggu"
                          : t.status === "REJECTED"
                          ? "Ditolak"
                          : t.status === "VOID"
                          ? "Batal"
                          : null;
                      const subtitleParts = [
                        t.keterangan || (t.nama_detail ? null : "Tanpa catatan"),
                        workspace.tipe === "ORGANISASI" ? t.dicatat_oleh.split(" ")[0] : null,
                      ].filter(Boolean);

                      return (
                        <SwipeableRow
                          key={t.transaction_id}
                          flush
                          actions={swipeActionsFor(t)}
                          onSwipeRight={() => setSelectedTrx(t)}
                        >
                          <motion.div
                            whileTap={{ scale: 0.99 }}
                            onClick={() => setSelectedTrx(t)}
                            className="px-3.5 py-3 active:bg-[var(--bg-canvas)] transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <CategoryBadgeIcon
                                  nama={t.nama_kategori}
                                  tipe={t.tipe}
                                  perilaku={t.perilaku}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                                    {t.nama_kategori}
                                    {t.nama_detail && (
                                      <span className="font-normal text-[var(--ink-muted)]">
                                        {" "}
                                        · {t.nama_detail}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5 flex items-center gap-1.5">
                                    <span className="truncate">
                                      {subtitleParts.join(" · ") || "Catatan tersimpan"}
                                    </span>
                                    {t.linked_to_iuran && (
                                      <Lock className="w-3 h-3 shrink-0 opacity-70" />
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div
                                  className={`text-sm font-semibold tabular-nums ${blurCls} ${
                                    t.status === "VOID" || t.status === "REJECTED"
                                      ? "line-through text-[var(--ink-muted)]"
                                      : t.tipe === "INCOME"
                                      ? "text-[var(--status-positive)]"
                                      : t.tipe === "SETORAN"
                                      ? "text-[var(--status-info)]"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {t.tipe === "INCOME" ? "+" : "-"}
                                  {formatRupiah(t.amount)}
                                </div>
                                {statusLabel && (
                                  <span
                                    className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${statusPill(
                                      t.status
                                    )}`}
                                  >
                                    {statusLabel}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Only show inline quick-approve pills for PENDING items when user is Admin */}
                            {workspace.role === "ADMIN" && t.status === "PENDING" && (
                              <div
                                className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ trx: t, action: "REJECT" })}
                                  className="px-2.5 py-1 rounded-lg border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs font-medium cursor-pointer"
                                >
                                  Tolak
                                </button>
                                <button
                                  type="button"
                                  onClick={() => executeStatusAction(t.transaction_id, "APPROVE")}
                                  className="px-3 py-1 rounded-lg bg-[var(--status-positive)] text-white text-xs font-medium cursor-pointer"
                                >
                                  Setujui
                                </button>
                              </div>
                            )}
                          </motion.div>
                        </SwipeableRow>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Desktop 8+4 Split: Day-Grouped Ledger + Sticky Audit Trail Inspector (md+) */}
          <div className="hidden md:grid lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 Columns: Day-Grouped Ledger Cards */}
            <div className="lg:col-span-8 space-y-5 min-w-0">
              {dayGroups.map((group) => {
                const net = dailyNet(group.items);
                return (
                  <section key={group.key} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                        {group.label}
                      </span>
                      <span
                        className={`font-mono text-xs font-medium tabular-nums ${blurCls} ${
                          net >= 0 ? "text-[var(--status-positive)]" : "text-[var(--ink-muted)]"
                        }`}
                      >
                        Net {net >= 0 ? "+" : "-"}
                        {formatRupiah(Math.abs(net))}
                      </span>
                    </div>

                    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] divide-y divide-[var(--border-default)] overflow-hidden">
                      {group.items.map((t) => {
                        const isInspected = inspectedTrx?.transaction_id === t.transaction_id;
                        return (
                          <div
                            key={t.transaction_id}
                            onClick={() => setDesktopInspectedId(t.transaction_id)}
                            className={`px-4 py-3.5 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                              isInspected
                                ? "bg-[var(--accent-soft)]/50"
                                : "hover:bg-[var(--bg-canvas)]/80"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <CategoryBadgeIcon
                                nama={t.nama_kategori}
                                tipe={t.tipe}
                                perilaku={t.perilaku}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-sm font-semibold truncate ${
                                      t.status === "VOID" || t.status === "REJECTED"
                                        ? "line-through text-[var(--ink-muted)]"
                                        : "text-[var(--ink-primary)]"
                                    }`}
                                  >
                                    {t.keterangan || t.nama_kategori}
                                  </span>
                                  {t.status !== "APPROVED" && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${statusPill(
                                        t.status
                                      )}`}
                                    >
                                      {t.status}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
                                  {t.nama_kategori}
                                  {t.nama_detail ? ` · ${t.nama_detail}` : ""} ·{" "}
                                  {t.dicatat_oleh.split(" ")[0]}
                                </div>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-3 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {workspace.role === "ADMIN" && t.status === "PENDING" && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmAction({ trx: t, action: "REJECT" })}
                                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] text-xs font-semibold cursor-pointer"
                                  >
                                    Tolak
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => executeStatusAction(t.transaction_id, "APPROVE")}
                                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Setujui
                                  </button>
                                </div>
                              )}
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${blurCls} ${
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
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Right 4 Columns: Sticky Detail & Audit Trail Inspector */}
            {inspectedTrx && (
              <aside className="hidden lg:block lg:col-span-4 sticky top-24">
                <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                        Detail transaksi #{inspectedTrx.transaction_id}
                      </span>
                      <h2 className="text-base font-semibold text-[var(--ink-primary)] truncate">
                        {inspectedTrx.keterangan || inspectedTrx.nama_kategori}
                      </h2>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${statusPill(
                        inspectedTrx.status
                      )}`}
                    >
                      {inspectedTrx.status}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                      Nominal{" "}
                      {inspectedTrx.tipe === "INCOME"
                        ? "pemasukan"
                        : inspectedTrx.tipe === "SETORAN"
                        ? "setoran"
                        : "pengeluaran"}
                    </span>
                    <span
                      className={`font-mono text-2xl font-bold tabular-nums ${blurCls} ${
                        inspectedTrx.status === "VOID" || inspectedTrx.status === "REJECTED"
                          ? "line-through text-[var(--ink-muted)]"
                          : inspectedTrx.tipe === "INCOME"
                          ? "text-[var(--status-positive)]"
                          : inspectedTrx.tipe === "SETORAN"
                          ? "text-[var(--status-info)]"
                          : "text-[var(--ink-primary)]"
                      }`}
                    >
                      {inspectedTrx.tipe === "INCOME"
                        ? "+"
                        : inspectedTrx.tipe === "SETORAN"
                        ? ""
                        : "-"}
                      {formatRupiah(inspectedTrx.amount)}
                    </span>
                  </div>

                  <dl className="flex flex-col gap-2 text-xs">
                    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-subtle)]">
                      <dt className="text-[var(--ink-muted)]">Kategori</dt>
                      <dd className="font-semibold text-[var(--ink-primary)] text-right">
                        {inspectedTrx.nama_kategori}
                        {inspectedTrx.nama_detail ? ` · ${inspectedTrx.nama_detail}` : ""}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-subtle)]">
                      <dt className="text-[var(--ink-muted)]">Dicatat oleh</dt>
                      <dd className="font-semibold text-[var(--ink-primary)] text-right">
                        {inspectedTrx.dicatat_oleh}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-subtle)]">
                      <dt className="text-[var(--ink-muted)]">Waktu catat</dt>
                      <dd className="font-mono text-[var(--ink-primary)] tabular-nums text-right">
                        {formatDateTimeWIB(inspectedTrx.created_at)}
                      </dd>
                    </div>
                    {inspectedTrx.disetujui_oleh && (
                      <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-subtle)]">
                        <dt className="text-[var(--ink-muted)]">
                          {inspectedTrx.status === "REJECTED" ? "Ditolak oleh" : "Disetujui oleh"}
                        </dt>
                        <dd className="font-semibold text-[var(--ink-primary)] text-right">
                          {inspectedTrx.disetujui_oleh}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 py-1.5">
                      <dt className="text-[var(--ink-muted)]">Tautan iuran</dt>
                      <dd className="font-semibold text-[var(--ink-secondary)]">
                        {inspectedTrx.linked_to_iuran ? "Tertaut iuran" : "Tidak ada"}
                      </dd>
                    </div>
                  </dl>

                  {workspace.role === "ADMIN" && inspectedTrx.status === "PENDING" && (
                    <div data-tour-approval className="flex gap-2">
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          setConfirmAction({ trx: inspectedTrx, action: "REJECT" })
                        }
                        className="flex-1 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] text-xs font-semibold cursor-pointer transition"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          executeStatusAction(inspectedTrx.transaction_id, "APPROVE")
                        }
                        className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer transition"
                      >
                        Setujui
                      </button>
                    </div>
                  )}

                  {workspace.role === "ADMIN" &&
                    inspectedTrx.status === "APPROVED" &&
                    (inspectedTrx.linked_to_iuran ? (
                      <div className="py-2 px-3 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--ink-secondary)] flex items-center justify-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        Terkunci pelunasan iuran
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() =>
                          setConfirmAction({ trx: inspectedTrx, action: "VOID" })
                        }
                        className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] text-sm font-semibold cursor-pointer transition-colors"
                      >
                        Batalkan transaksi (VOID)
                      </button>
                    ))}
                </section>
              </aside>
            )}
          </div>
        </>
      )}

      {/* Mobile Filter SlideOverSheet */}
      <SlideOverSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter transaksi"
        subtitle="Saring berdasarkan periode, kategori, tipe, atau status"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                resetFilters();
                setFilterSheetOpen(false);
              }}
              className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              Reset semua
            </button>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(false)}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
            >
              Terapkan
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">
              Preset periode
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onFiltersChange({ ...filters, from: "", to: "" })}
                className={`py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                  isAllDates
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "border-[var(--border-default)] text-[var(--ink-secondary)]"
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                onClick={() => onFiltersChange({ ...filters, ...thisMonth })}
                className={`py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                  isThisMonth
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "border-[var(--border-default)] text-[var(--ink-secondary)]"
                }`}
              >
                Bulan ini
              </button>
              <button
                type="button"
                onClick={() => onFiltersChange({ ...filters, ...lastMonth })}
                className={`py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                  isLastMonth
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "border-[var(--border-default)] text-[var(--ink-secondary)]"
                }`}
              >
                Bulan lalu
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Dari tanggal
              </label>
              <input
                type="date"
                value={filters.from}
                onChange={(e) => onFiltersChange({ ...filters, from: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Sampai tanggal
              </label>
              <input
                type="date"
                value={filters.to}
                onChange={(e) => onFiltersChange({ ...filters, to: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
              Kategori
            </label>
            <select
              value={filters.categoryId}
              onChange={(e) => onFiltersChange({ ...filters, categoryId: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Semua kategori</option>
              {categories.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.nama}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Tipe
              </label>
              <select
                value={filters.tipe}
                onChange={(e) => onFiltersChange({ ...filters, tipe: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="">Semua tipe</option>
                <option value="EXPENSE">Pengeluaran</option>
                <option value="INCOME">Pemasukan</option>
                <option value="SETORAN">Setoran</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                Status
              </label>
              <select
                value={filters.status}
                onChange={(e) => onFiltersChange({ ...filters, status: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="">Semua status</option>
                <option value="APPROVED">Disetujui</option>
                <option value="PENDING">Menunggu</option>
                <option value="REJECTED">Ditolak</option>
                <option value="VOID">Dibatalkan</option>
              </select>
            </div>
          </div>
        </div>
      </SlideOverSheet>

      {/* Transaction Detail & Audit Trail Sheet */}
      <SlideOverSheet
        open={Boolean(selectedTrx)}
        onClose={() => setSelectedTrx(null)}
        title={selectedTrx ? `Detail transaksi #${selectedTrx.transaction_id}` : "Detail transaksi"}
        subtitle={selectedTrx ? `${selectedTrx.nama_kategori}${selectedTrx.nama_detail ? ` · ${selectedTrx.nama_detail}` : ""}` : undefined}
        footer={
          selectedTrx && workspace.role === "ADMIN" ? (
            <div className="flex flex-wrap gap-2">
              {selectedTrx.status === "PENDING" && (
                <>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => executeStatusAction(selectedTrx.transaction_id, "APPROVE")}
                    className="flex-1 py-2.5 rounded-xl bg-[var(--status-positive)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Setujui transaksi
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => setConfirmAction({ trx: selectedTrx, action: "REJECT" })}
                    className="flex-1 py-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-xs font-semibold cursor-pointer"
                  >
                    Tolak
                  </button>
                </>
              )}
              {selectedTrx.status === "APPROVED" &&
                (selectedTrx.linked_to_iuran ? (
                  <div className="w-full py-2 px-3 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--ink-secondary)] flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Transaksi tertaut pelunasan iuran tidak dapat dibatalkan (VOID).
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => setConfirmAction({ trx: selectedTrx, action: "VOID" })}
                    className="w-full py-2.5 rounded-xl border border-[var(--status-danger-border)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] text-xs font-semibold cursor-pointer"
                  >
                    Batalkan transaksi (VOID)
                  </button>
                ))}
            </div>
          ) : undefined
        }
      >
        {selectedTrx && (
          <div className="space-y-6">
            {/* Hero Amount */}
            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--ink-muted)]">Nominal</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${statusPill(
                    selectedTrx.status
                  )}`}
                >
                  {selectedTrx.status}
                </span>
              </div>
              <div
                className={`text-2xl font-semibold tabular-nums ${blurCls} ${
                  selectedTrx.status === "VOID" || selectedTrx.status === "REJECTED"
                    ? "line-through text-[var(--ink-muted)]"
                    : selectedTrx.tipe === "INCOME"
                    ? "text-[var(--status-positive)]"
                    : selectedTrx.tipe === "SETORAN"
                    ? "text-[var(--status-info)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {selectedTrx.tipe === "INCOME" ? "+" : "-"}
                {formatRupiah(selectedTrx.amount)}
              </div>
              {selectedTrx.linked_to_iuran && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium">
                  <Lock className="w-3 h-3" /> Tertaut pelunasan iuran
                </span>
              )}
            </div>

            {/* Metadata */}
            <dl className="divide-y divide-[var(--border-subtle)] text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)]">Tipe</dt>
                <dd className="font-medium text-[var(--ink-primary)]">{selectedTrx.tipe}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)]">Tanggal transaksi</dt>
                <dd className="font-medium text-[var(--ink-primary)] tabular-nums">
                  {formatDateID(selectedTrx.tanggal)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)]">Kategori</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  {selectedTrx.nama_kategori}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)]">Rincian</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  {selectedTrx.nama_detail || "Tanpa rincian"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)] shrink-0">Keterangan</dt>
                <dd className="font-medium text-[var(--ink-primary)] text-right">
                  {selectedTrx.keterangan || "-"}
                </dd>
              </div>
            </dl>

            {/* Audit Trail Timeline */}
            <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                Jejak audit transaksi
              </h3>
              <ol className="space-y-3 border-l-2 border-[var(--border-default)] pl-4 ml-1.5 text-xs">
                <li className="relative">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent)] bg-[var(--bg-surface)] absolute -left-[23px] top-0.5" />
                  <div className="font-medium text-[var(--ink-primary)]">
                    Dicatat oleh {selectedTrx.dicatat_oleh}
                  </div>
                  <div className="text-[var(--ink-muted)] tabular-nums">
                    {formatDateTimeWIB(selectedTrx.created_at)}
                  </div>
                </li>

                {selectedTrx.disetujui_oleh && (
                  <li className="relative">
                    {selectedTrx.status === "REJECTED" ? (
                      <XCircle className="w-3.5 h-3.5 text-[var(--status-danger)] bg-[var(--bg-surface)] absolute -left-[23px] top-0.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-positive)] bg-[var(--bg-surface)] absolute -left-[23px] top-0.5" />
                    )}
                    <div className="font-medium text-[var(--ink-primary)]">
                      {selectedTrx.status === "REJECTED" ? "Ditolak" : "Disetujui"} oleh{" "}
                      {selectedTrx.disetujui_oleh}
                    </div>
                    <div className="text-[var(--ink-muted)] tabular-nums">
                      {formatDateTimeWIB(selectedTrx.approved_at)}
                    </div>
                  </li>
                )}

                {selectedTrx.dibatalkan_oleh && (
                  <li className="relative">
                    <Ban className="w-3.5 h-3.5 text-[var(--ink-secondary)] bg-[var(--bg-surface)] absolute -left-[23px] top-0.5" />
                    <div className="font-medium text-[var(--ink-primary)]">
                      Dibatalkan (VOID) oleh {selectedTrx.dibatalkan_oleh}
                    </div>
                    <div className="text-[var(--ink-muted)] tabular-nums">
                      {formatDateTimeWIB(selectedTrx.voided_at)}
                    </div>
                  </li>
                )}
              </ol>
            </div>
          </div>
        )}
      </SlideOverSheet>

      {/* Confirm Dialog for REJECT / VOID */}
      <ConfirmDialog
        open={Boolean(confirmAction)}
        variant="danger"
        loading={processing}
        title={
          confirmAction?.action === "VOID"
            ? "Batalkan transaksi ini (VOID)?"
            : "Tolak pengajuan transaksi?"
        }
        description={
          confirmAction?.action === "VOID"
            ? `Transaksi #${confirmAction.trx.transaction_id} (${formatRupiah(
                confirmAction.trx.amount
              )}) akan diubah menjadi VOID dan dikeluarkan dari perhitungan arus kas serta realisasi anggaran. Jejak pembatalan tetap tercatat.`
            : confirmAction
            ? `Pengajuan #${confirmAction.trx.transaction_id} (${formatRupiah(
                confirmAction.trx.amount
              )}) akan berstatus REJECTED dan tidak dapat diubah kembali.`
            : ""
        }
        confirmLabel={confirmAction?.action === "VOID" ? "Ya, batalkan (VOID)" : "Ya, tolak"}
        onConfirm={() => {
          if (confirmAction) {
            executeStatusAction(confirmAction.trx.transaction_id, confirmAction.action);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
