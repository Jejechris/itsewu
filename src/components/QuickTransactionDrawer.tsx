"use client";

import { tourFetch, useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";
import { useEffect, useState } from "react";
import { Mic, ClipboardPaste, ChevronRight } from "lucide-react";
import type { CategoryItem, WorkspaceInfo } from "@/types/itsewu";
import type { ParsedFinancialIntent } from "@/lib/smart-parser";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { triggerHaptic } from "@/lib/haptics";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { CurrencyInput } from "./ui/CurrencyInput";

interface QuickTransactionDrawerProps {
  open: boolean;
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  initialData?: Partial<ParsedFinancialIntent> | null;
  onSwitchToVoice?: () => void;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void>;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function QuickTransactionDrawer({
  open,
  workspace,
  categories,
  initialData,
  onSwitchToVoice,
  onClose,
  onSuccess,
}: QuickTransactionDrawerProps) {
  const todayStr = toIsoDate(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = toIsoDate(yesterdayDate);

  const [tipe, setTipe] = useState<"EXPENSE" | "INCOME" | "SETORAN">("EXPENSE");
  const [categoryId, setCategoryId] = useState("");
  const [detailId, setDetailId] = useState("");
  const [amount, setAmount] = useState("");
  const [tanggal, setTanggal] = useState(todayStr);
  const [keterangan, setKeterangan] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (initialData) {
      const nextTipe =
        initialData.tipe === "SETORAN" && workspace.tipe !== "PERSONAL"
          ? "EXPENSE"
          : initialData.tipe ?? "EXPENSE";
      setTipe(nextTipe);
      setAmount(initialData.amount ? String(initialData.amount) : "");
      setCategoryId(initialData.categoryId ? String(initialData.categoryId) : "");
      setDetailId(initialData.detailId ? String(initialData.detailId) : "");
      setTanggal(initialData.tanggal || todayStr);
      setKeterangan(initialData.keterangan || "");
    } else if (workspace.tipe !== "PERSONAL" && tipe === "SETORAN") {
      setTipe("EXPENSE");
    }
  }, [open, initialData, workspace.tipe, todayStr]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeCategories = categories.filter((c) => c.aktif);
  const matchingCategories = activeCategories.filter((c) => {
    if (tipe === "INCOME") return c.tipe === "INCOME";
    if (tipe === "EXPENSE") return c.tipe === "EXPENSE" && c.perilaku === "PENGELUARAN";
    return c.tipe === "EXPENSE" && c.perilaku === "SIMPANAN";
  });
  const selectedCat = matchingCategories.find((c) => String(c.category_id) === categoryId);
  const activeDetails = (selectedCat?.details ?? []).filter((d) => d.aktif);

  useTourAction("insert-tx", (payload) => {
    const cat = categories.find(c => c.aktif && c.nama === String(payload.category || "Makan"));
    if (!cat) throw new Error("Kategori demo belum tersedia di workspace ini.");
    setTipe(payload.type === "INCOME" ? "INCOME" : "EXPENSE"); setCategoryId(String(cat.category_id));
    setDetailId(String(cat.details.find(d => d.aktif)?.detail_id ?? ""));
    setAmount(String(payload.amount || 25000)); setTanggal(todayStr);
    setKeterangan(String(payload.note || "[Simulasi] Catatan transaksi")); setError(null);
  }, () => submitTourForm("quick-trx-form"));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      setError("Masukkan nominal transaksi lebih dari 0.");
      return;
    }
    if (!categoryId) {
      setError("Pilih kategori terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await tourFetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: Number(categoryId),
          detail_id: detailId ? Number(detailId) : null,
          tipe,
          amount: Number(amount),
          tanggal,
          keterangan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan transaksi.");

      triggerHaptic(12);
      setAmount("");
      setKeterangan("");
      setDetailId("");
      onClose();
      await onSuccess(
        data.transaction.status === "PENDING"
          ? "Pengajuan transaksi disimpan dan menunggu persetujuan admin."
          : "Transaksi berhasil dicatat."
      );
      finishTourAction("insert-tx");
    } catch (err) {
      finishTourAction("insert-tx", err);
      setError(err instanceof Error ? err.message : "Gagal menyimpan transaksi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SlideOverSheet
      open={open}
      onClose={onClose}
      maxWidth="md"
      title="Catat transaksi"
      subtitle={`${workspace.nama} · ${
        workspace.role === "MEMBER" ? "Menunggu persetujuan admin" : "Langsung disetujui"
      }`}
      footer={
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-medium text-[var(--ink-secondary)] transition cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            form="quick-trx-form"
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white text-sm font-semibold transition disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Menyimpan..." : "Simpan transaksi"}
          </button>
        </div>
      }
    >
      <form id="quick-trx-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Switch to Voice / Smart Paste Strip */}
        {onSwitchToVoice && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onClose();
              onSwitchToVoice();
            }}
            className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] hover:opacity-95 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="flex items-center gap-2 text-xs font-semibold">
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
              <span>Isi otomatis pakai Suara atau Tempel Teks</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs">
            {error}
          </div>
        )}

        {/* Large Currency Input */}
        <div>
          <label
            htmlFor="quick-trx-amount"
            className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
          >
            Nominal transaksi
          </label>
          <CurrencyInput
            id="quick-trx-amount"
            size="lg"
            autoFocus
            required
            value={amount}
            onChange={setAmount}
            placeholder="0"
          />
        </div>

        {/* Segmented Type */}
        <div
          className={`grid gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] ${
            workspace.tipe === "PERSONAL" ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          {[
            { key: "EXPENSE" as const, label: "Pengeluaran" },
            { key: "INCOME" as const, label: "Pemasukan" },
            ...(workspace.tipe === "PERSONAL"
              ? [{ key: "SETORAN" as const, label: "Setoran" }]
              : []),
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                setTipe(opt.key);
                setCategoryId("");
                setDetailId("");
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tipe === opt.key
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Category Picker with Smart Icons */}
        <div>
          <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">
            {workspace.tipe === "PERSONAL" ? "Pilih pocket / kategori" : "Pilih pos kas"}
          </label>

          {matchingCategories.length === 0 ? (
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-default)] text-xs text-[var(--ink-muted)]">
              Belum ada kategori aktif yang cocok untuk tipe ini.
            </div>
          ) : matchingCategories.length <= 8 ? (
            <div className="grid grid-cols-2 gap-2">
              {matchingCategories.map((c) => {
                const selected = String(c.category_id) === categoryId;
                return (
                  <button
                    key={c.category_id}
                    type="button"
                    onClick={() => {
                      setCategoryId(String(c.category_id));
                      setDetailId("");
                    }}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition active:scale-[0.98] cursor-pointer ${
                      selected
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold"
                        : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <CategoryBadgeIcon
                      nama={c.nama}
                      tipe={c.tipe}
                      perilaku={c.perilaku}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs truncate">{c.nama}</div>
                      {c.jenis && (
                        <div className="text-[10px] text-[var(--ink-muted)] truncate font-normal">
                          {c.jenis}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <select
              required
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setDetailId("");
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="">Pilih kategori</option>
              {matchingCategories.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.nama} {c.jenis ? `(${c.jenis})` : ""}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Optional Detail Pills */}
        {categoryId && activeDetails.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">
              Rincian <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setDetailId("")}
                className={`px-3 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                  detailId === ""
                    ? "bg-[var(--accent)] text-white border-[var(--accent)] font-medium"
                    : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-default)] hover:bg-[var(--bg-canvas)]"
                }`}
              >
                Tanpa rincian
              </button>
              {activeDetails.map((d) => {
                const selected = String(d.detail_id) === detailId;
                return (
                  <button
                    key={d.detail_id}
                    type="button"
                    onClick={() => setDetailId(String(d.detail_id))}
                    className={`px-3 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                      selected
                        ? "bg-[var(--accent)] text-white border-[var(--accent)] font-medium"
                        : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-default)] hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    {d.nama}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Date + Quick Chips */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-medium text-[var(--ink-secondary)]">Tanggal</label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTanggal(todayStr)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  tanggal === todayStr
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                Hari ini
              </button>
              <button
                type="button"
                onClick={() => setTanggal(yesterdayStr)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  tanggal === yesterdayStr
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                Kemarin
              </button>
            </div>
          </div>
          <input
            type="date"
            required
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Note */}
        <div>
          <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
            Keterangan <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
          </label>
          <input
            type="text"
            value={keterangan}
            onChange={(e) => setKeterangan(e.target.value)}
            placeholder="Catatan singkat transaksi"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </form>
    </SlideOverSheet>
  );
}
