"use client";
import { tourFetch } from "@/lib/sql-tour";

import { PiggyBank as PiggyBankIcon, Receipt as ReceiptIcon } from "lucide-react";
import { EmptyState } from "./ui/EmptyState";

import { useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";
import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Plus, PiggyBank } from "lucide-react";
import type {
  CategoryItem,
  GoalItem,
  IuranItem,
  MemberItem,
  WorkspaceInfo,
} from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { triggerHaptic } from "@/lib/haptics";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { CurrencyInput } from "./ui/CurrencyInput";
import { ConfirmDialog } from "./ui/ConfirmDialog";

interface GoalsIuranTabProps {
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  members: MemberItem[];
  goals: GoalItem[];
  iuran: IuranItem[];
  privacyMode: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function GoalsIuranTab({
  workspace,
  categories,
  members,
  goals,
  iuran,
  privacyMode,
  onRefresh,
  onNotify,
}: GoalsIuranTabProps) {
  const isAdmin = workspace.role === "ADMIN";
  const blurCls = privacyMode ? "privacy-blur" : "";

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Personal Goal state
  const [goalNama, setGoalNama] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDate, setGoalDate] = useState("2027-06-30");

  // Contribute sheet state
  const [contribGoal, setContribGoal] = useState<GoalItem | null>(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribNote, setContribNote] = useState("");

  // Organisasi Iuran state
  const incomeCats = categories.filter((c) => c.tipe === "INCOME" && c.aktif);
  const [iuranCatId, setIuranCatId] = useState("");
  const [iuranNama, setIuranNama] = useState("");
  const [iuranAmount, setIuranAmount] = useState("");
  const [iuranTenggat, setIuranTenggat] = useState("2026-12-20");
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);

  // Per-iuran participant filter ("ALL" | "BELUM" | "LUNAS")
  const [shareFilters, setShareFilters] = useState<
    Record<number, "ALL" | "BELUM" | "LUNAS">
  >({});

  // Confirm lunas dialog
  const [lunasTarget, setLunasTarget] = useState<{
    iuran: IuranItem;
    userId: number;
    namaPeserta: string;
  } | null>(null);

  useTourAction("goal-create", () => {
    setGoalNama("Laptop Belajar"); setGoalTarget("1000000"); setGoalDate(""); setCreateOpen(true);
  }, () => submitTourForm("goal-create-form"));
  useTourAction("goal-contribute", () => {
    const goal = goals.find(g => g.nama === "Laptop Belajar");
    if (!goal) throw new Error("Target tabungan demo belum dibuat.");
    setContribGoal(goal); setContribAmount("100000"); setContribNote("[Simulasi] Tabungan pertama");
  }, () => submitTourForm("goal-contrib-form"));
  useTourAction("iuran-create", payload => {
    const category = incomeCats.find(c => c.nama === "Iuran anggota") ?? incomeCats[0];
    const member = members.find(m => m.email === String(payload.memberEmail));
    if (!category || !member) throw new Error("Kategori atau anggota iuran belum tersedia.");
    setIuranCatId(String(category.category_id)); setIuranNama("Kas Panitia Demo"); setIuranAmount("50000");
    setIuranTenggat(new Date(Date.now()+7*86400000).toISOString().slice(0,10));
    setSelectedMembers([member.user_id]); setCreateOpen(true);
  }, () => submitTourForm("iuran-create-form"));

  useTourAction("iuran-lunas", () => {
    const item = iuran.find(i => i.shares.some(s => s.status === "BELUM"));
    const share = item?.shares.find(s => s.status === "BELUM");
    if (!item || !share) throw new Error("Semua iuran sudah lunas. Pilih data demo yang belum lunas.");
    setShareFilters(prev => ({ ...prev, [item.iuran_id]: "ALL" }));
    setLunasTarget({ iuran: item, userId: share.user_id, namaPeserta: share.nama_peserta });
  }, () => { if (!submitting) void confirmMarkLunas(); });

  const allSelected =
    members.length > 0 && selectedMembers.length === members.length;

  function toggleSelectAllMembers() {
    if (allSelected) {
      setSelectedMembers([]);
    } else {
      setSelectedMembers(members.map((m) => m.user_id));
    }
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: workspace.workspace_id,
          nama: goalNama,
          target_amount: Number(goalTarget),
          target_date: goalDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Target "${goalNama}" dibuat.`);
      setGoalNama("");
      setGoalTarget("");
      setCreateOpen(false);
      await onRefresh();
      finishTourAction("goal-create");
    } catch (err) {
      finishTourAction("goal-create", err);
      onNotify(err instanceof Error ? err.message : "Gagal membuat target.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = Number(contribAmount);
    if (!amt || amt <= 0) {
      onNotify("Masukkan nominal setoran lebih dari 0.", true);
      return;
    }
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "contribute",
          goal_id: contribGoal.goal_id,
          amount: amt,
          tanggal: new Date().toISOString().slice(0, 10),
          keterangan: contribNote || "Setoran target",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(
        data.status === "COMPLETED"
          ? "Setoran tercatat dan target telah tercapai."
          : "Setoran target berhasil dicatat."
      );
      setContribGoal(null);
      setContribAmount("");
      setContribNote("");
      await onRefresh();
      finishTourAction("goal-contribute");
    } catch (err) {
      finishTourAction("goal-contribute", err);
      onNotify(err instanceof Error ? err.message : "Gagal menyetor dana.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateIuran(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/iuran", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: workspace.workspace_id,
          category_id: Number(iuranCatId),
          nama: iuranNama,
          amount_per_member: Number(iuranAmount),
          tenggat: iuranTenggat,
          member_ids: selectedMembers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Iuran "${iuranNama}" untuk ${selectedMembers.length} peserta dibuat.`);
      setIuranNama("");
      setIuranAmount("");
      setSelectedMembers([]);
      setCreateOpen(false);
      await onRefresh();
      finishTourAction("iuran-create");
    } catch (err) {
      finishTourAction("iuran-create", err);
      onNotify(err instanceof Error ? err.message : "Gagal membuat iuran.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmMarkLunas() {
    if (!lunasTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/iuran", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          iuran_id: lunasTarget.iuran.iuran_id,
          user_id: lunasTarget.userId,
          tanggal: new Date().toISOString().slice(0, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(
        `Tagihan ${lunasTarget.namaPeserta} ditandai lunas dan dicatat sebagai pemasukan (#${data.transaction_id}).`
      );
      setLunasTarget(null);
      await onRefresh();
      finishTourAction("iuran-lunas");
    } catch (err) {
      finishTourAction("iuran-lunas", err);
      onNotify(err instanceof Error ? err.message : "Gagal melunasi tagihan.", true);
    } finally {
      setSubmitting(false);
    }
  }

  // MODE PERSONAL — FINANCIAL GOALS
  if (workspace.tipe === "PERSONAL") {
    const previewTotal = contribGoal
      ? contribGoal.total_terkumpul + Number(contribAmount || 0)
      : 0;
    const previewPct = contribGoal
      ? Math.min(100, Math.round((previewTotal / contribGoal.target_amount) * 100))
      : 0;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              Target tabungan
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Dana yang disisihkan untuk tujuan jangka panjang, terpisah dari pengeluaran bulanan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Buat target
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                icon={<PiggyBankIcon className="w-5 h-5" />}
                title="Belum ada target tabungan"
                description="Buat target pertama, lalu setor dana secara bertahap dan pantau progresnya."
              />
            </div>
          ) : (
            goals.map((g) => (
              <div
                key={g.goal_id}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <h4 className="font-semibold text-base text-[var(--ink-primary)]">
                        {g.nama}
                      </h4>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Target {formatDateID(g.target_date)} · {g.jumlah_setoran} setoran
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        g.status === "COMPLETED"
                          ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                          : "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                      }`}
                    >
                      {g.status === "COMPLETED" ? "Tercapai" : "Berjalan"}
                    </span>
                  </div>

                  <div
                    className={`flex items-baseline justify-between mb-1.5 tabular-nums ${blurCls}`}
                  >
                    <span className="text-xl font-semibold text-[var(--ink-primary)]">
                      {formatRupiah(g.total_terkumpul)}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      dari {formatRupiah(g.target_amount)} ({Math.round(g.persen_progres)}%)
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden mb-3">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        width: `${Math.min(g.persen_progres, 100)}%`,
                        transformOrigin: "left",
                      }}
                      className={`h-full rounded-full ${
                        g.status === "COMPLETED"
                          ? "bg-[var(--status-positive)]"
                          : "bg-[var(--accent)]"
                      }`}
                    />
                  </div>

                  {g.contributions.length > 0 && (
                    <div className="space-y-1.5 max-h-28 overflow-y-auto pt-2.5 border-t border-[var(--border-subtle)]">
                      {g.contributions.map((c) => (
                        <div
                          key={c.contribution_id}
                          className="flex items-center justify-between text-xs text-[var(--ink-muted)]"
                        >
                          <span className="truncate">
                            {formatDateID(c.tanggal)} · {c.keterangan || "Setoran"}
                          </span>
                          <span
                            className={`font-medium text-[var(--status-positive)] tabular-nums shrink-0 ml-2 ${blurCls}`}
                          >
                            +{formatRupiah(c.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {g.status === "ACTIVE" && (
                  <div className="pt-3 border-t border-[var(--border-subtle)]">
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        setContribGoal(g);
                        setContribAmount("");
                        setContribNote("");
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:bg-[var(--accent)] hover:text-white text-[var(--accent)] text-xs font-semibold transition cursor-pointer"
                    >
                      <PiggyBank className="w-3.5 h-3.5" /> Setor dana
                    </motion.button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Sheet: Buat Target Baru */}
        <SlideOverSheet
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Buat target tabungan"
          subtitle="Target terpisah dari pengeluaran bulanan dan pocket"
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
                form="goal-create-form"
                disabled={submitting}
                className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Menyimpan..." : "Simpan target"}
              </button>
            </div>
          }
        >
          <form id="goal-create-form" onSubmit={handleCreateGoal} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Nama target
              </label>
              <input
                type="text"
                required
                value={goalNama}
                onChange={(e) => setGoalNama(e.target.value)}
                placeholder="Mis. Beli Laptop Baru"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Nominal target
              </label>
              <CurrencyInput
                required
                size="lg"
                value={goalTarget}
                onChange={setGoalTarget}
                placeholder="5.000.000"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Tanggal target <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
              </label>
              <input
                type="date"
                value={goalDate}
                onChange={(e) => setGoalDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
          </form>
        </SlideOverSheet>

        {/* Sheet: Setor Dana ke Goal + Live Progress Preview */}
        <SlideOverSheet
          open={Boolean(contribGoal)}
          onClose={() => setContribGoal(null)}
          title={contribGoal ? `Setor ke ${contribGoal.nama}` : "Setor dana"}
          subtitle={
            contribGoal
              ? `Terkumpul ${formatRupiah(contribGoal.total_terkumpul)} dari ${formatRupiah(
                  contribGoal.target_amount
                )}`
              : undefined
          }
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setContribGoal(null)}
                className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                form="goal-contrib-form"
                disabled={submitting || !contribAmount || Number(contribAmount) <= 0}
                className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Simpan setoran"}
              </button>
            </div>
          }
        >
          <form id="goal-contrib-form" onSubmit={handleContribute} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Nominal setoran
              </label>
              <CurrencyInput
                required
                autoFocus
                size="lg"
                value={contribAmount}
                onChange={setContribAmount}
                placeholder="250.000"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Catatan <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
              </label>
              <input
                type="text"
                value={contribNote}
                onChange={(e) => setContribNote(e.target.value)}
                placeholder="Mis. Sisihkan uang saku minggu ini"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              />
            </div>

            {contribGoal && Number(contribAmount || 0) > 0 && (
              <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-secondary)]">Pratinjau progres baru</span>
                  <span className="font-semibold text-[var(--accent)] tabular-nums">
                    {previewPct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      previewTotal >= contribGoal.target_amount
                        ? "bg-[var(--status-positive)]"
                        : "bg-[var(--accent)]"
                    }`}
                    style={{ width: `${previewPct}%` }}
                  />
                </div>
                <div className="text-[var(--ink-muted)] tabular-nums">
                  {formatRupiah(previewTotal)} / {formatRupiah(contribGoal.target_amount)}
                  {previewTotal >= contribGoal.target_amount &&
                    " · Target akan otomatis selesai (COMPLETED)"}
                </div>
              </div>
            )}
          </form>
        </SlideOverSheet>
      </div>
    );
  }

  // MODE ORGANISASI — IURAN KAS
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">
            Iuran kas anggota
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">
            Setiap pelunasan otomatis tercatat sebagai pemasukan kas organisasi.
          </p>
        </div>
        {workspace.iuran_aktif && isAdmin && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Buat iuran
          </button>
        )}
      </div>

      {!workspace.iuran_aktif && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-6 text-sm text-[var(--ink-secondary)]">
          Fitur iuran sedang nonaktif. Admin dapat menyalakannya pada tab Anggota &amp; Pengaturan
          di menu Pos kas &amp; anggota.
        </div>
      )}

      {/* List Iuran */}
      <div className="space-y-5">
        {iuran.length === 0 ? (
          <EmptyState
            icon={<ReceiptIcon className="w-5 h-5" />}
            title="Belum ada tagihan iuran"
            description="Buat tagihan iuran kas agar status lunas dan tunggakan anggota terpantau."
          />
        ) : (
          iuran.map((item) => {
            const activeFilter = shareFilters[item.iuran_id] ?? "ALL";
            const visibleShares = item.shares.filter((s) => {
              if (activeFilter === "BELUM") return s.status === "BELUM";
              if (activeFilter === "LUNAS") return s.status === "LUNAS";
              return true;
            });
            const collectPct =
              item.total_peserta > 0
                ? Math.round((item.peserta_lunas / item.total_peserta) * 100)
                : 0;

            return (
              <div
                key={item.iuran_id}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-base font-semibold text-[var(--ink-primary)]">
                        {item.nama}
                      </h4>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          item.status === "SETTLED"
                            ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                            : "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                        }`}
                      >
                        {item.status === "SETTLED" ? "Selesai" : "Berjalan"}
                      </span>
                    </div>
                    <p className={`text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums ${blurCls}`}>
                      {item.nama_kategori} · {formatRupiah(item.amount_per_member)} / anggota ·
                      Tenggat {formatDateID(item.tenggat)}
                    </p>
                  </div>

                  <div className={`flex items-center gap-5 text-xs tabular-nums ${blurCls}`}>
                    <div>
                      <div className="text-[var(--ink-muted)]">
                        Terkumpul ({item.peserta_lunas}/{item.total_peserta})
                      </div>
                      <div className="font-semibold text-[var(--status-positive)]">
                        {formatRupiah(item.dana_terkumpul)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--ink-muted)]">
                        Belum bayar ({item.peserta_belum})
                      </div>
                      <div className="font-semibold text-[var(--status-danger)]">
                        {formatRupiah(item.total_piutang)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Collection Progress Bar */}
                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{ width: `${collectPct}%`, transformOrigin: "left" }}
                      className={`h-full rounded-full ${
                        collectPct === 100
                          ? "bg-[var(--status-positive)]"
                          : "bg-[var(--accent)]"
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                      Pelunasan {collectPct}% ({item.peserta_lunas} dari {item.total_peserta} peserta)
                    </span>

                    {/* Per-Card Participant Filter Pills */}
                    <div className="inline-flex items-center gap-1">
                      {(
                        [
                          { key: "ALL", label: `Semua (${item.total_peserta})` },
                          { key: "BELUM", label: `Belum bayar (${item.peserta_belum})` },
                          { key: "LUNAS", label: `Lunas (${item.peserta_lunas})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setShareFilters((p) => ({ ...p, [item.iuran_id]: opt.key }))
                          }
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition cursor-pointer ${
                            activeFilter === opt.key
                              ? "bg-[var(--accent)] text-white"
                              : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {visibleShares.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)]">
                    Tidak ada peserta dengan status tersebut.
                  </div>
                ) : (
                  <>
                    {/* Mobile Shares List */}
                    <div className="md:hidden divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl">
                      {visibleShares.map((s) => (
                        <div
                          key={s.user_id}
                          className="p-3.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--ink-primary)] truncate">
                              {s.nama_peserta}
                            </div>
                            <div className="text-[var(--ink-muted)] mt-0.5">
                              {s.status === "LUNAS"
                                ? `Lunas ${formatDateID(s.tanggal_lunas)} · ${
                                    s.ditandai_oleh?.split(" ")[0]
                                  }`
                                : "Belum melunasi"}
                            </div>
                          </div>
                          {s.status === "LUNAS" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--status-positive-bg)] text-[var(--status-positive)] font-medium shrink-0">
                              <Check className="w-3 h-3" /> Lunas
                            </span>
                          ) : isAdmin && item.status === "OPEN" ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLunasTarget({
                                  iuran: item,
                                  userId: s.user_id,
                                  namaPeserta: s.nama_peserta,
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-[var(--status-positive)] text-white font-medium shrink-0 cursor-pointer"
                            >
                              Tandai lunas
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-[var(--status-danger-bg)] text-[var(--status-danger)] font-medium shrink-0">
                              Belum
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Desktop Shares Table */}
                    <div className="hidden md:block border border-[var(--border-subtle)] rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                            <th className="py-2.5 px-3.5 font-medium">Peserta</th>
                            <th className="py-2.5 px-3.5 font-medium">Status</th>
                            <th className="py-2.5 px-3.5 font-medium">Tanggal pelunasan</th>
                            <th className="py-2.5 px-3.5 font-medium">Dikonfirmasi oleh</th>
                            {isAdmin && (
                              <th className="py-2.5 px-3.5 font-medium text-right">Aksi</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {visibleShares.map((s) => (
                            <tr key={s.user_id}>
                              <td className="py-2.5 px-3.5 font-medium text-[var(--ink-primary)]">
                                {s.nama_peserta}
                                <span className="block font-mono font-normal text-[11px] text-[var(--ink-muted)]">
                                  {s.email_peserta}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                                    s.status === "LUNAS"
                                      ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                                      : "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                  }`}
                                >
                                  {s.status === "LUNAS" && <Check className="w-3 h-3" />}
                                  {s.status === "LUNAS" ? "Lunas" : "Belum"}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 text-[var(--ink-secondary)] tabular-nums">
                                {s.tanggal_lunas ? (
                                  <>
                                    {formatDateID(s.tanggal_lunas)}{" "}
                                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                                      #{s.transaction_id}
                                    </span>
                                  </>
                                ) : (
                                  "-"
                                )}
                              </td>
                              <td className="py-2.5 px-3.5 text-[var(--ink-secondary)]">
                                {s.ditandai_oleh || "-"}
                              </td>
                              {isAdmin && (
                                <td className="py-2.5 px-3.5 text-right">
                                  {s.status === "BELUM" && item.status === "OPEN" ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLunasTarget({
                                          iuran: item,
                                          userId: s.user_id,
                                          namaPeserta: s.nama_peserta,
                                        })
                                      }
                                      className="px-3 py-1 rounded-lg bg-[var(--status-positive)] hover:opacity-90 text-white font-medium cursor-pointer"
                                    >
                                      Tandai lunas
                                    </button>
                                  ) : (
                                    <span className="text-[var(--ink-muted)]">—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Sheet: Buat Iuran Baru */}
      <SlideOverSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat tagihan iuran"
        subtitle="Tagihan akan dibagikan ke seluruh peserta yang dipilih"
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
              form="iuran-create-form"
              disabled={submitting || selectedMembers.length === 0}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Membuat..." : "Buat tagihan"}
            </button>
          </div>
        }
      >
        <form id="iuran-create-form" onSubmit={handleCreateIuran} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Pos pemasukan tujuan
            </label>
            <select
              required
              value={iuranCatId}
              onChange={(e) => setIuranCatId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Pilih kategori pemasukan</option>
              {incomeCats.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.nama}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nama iuran
            </label>
            <input
              type="text"
              required
              value={iuranNama}
              onChange={(e) => setIuranNama(e.target.value)}
              placeholder="Mis. Iuran Kas Desember 2026"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nominal per anggota
            </label>
            <CurrencyInput
              required
              size="lg"
              value={iuranAmount}
              onChange={setIuranAmount}
              placeholder="50.000"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Tanggal tenggat
            </label>
            <input
              type="date"
              required
              value={iuranTenggat}
              onChange={(e) => setIuranTenggat(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--ink-secondary)]">
                Peserta ({selectedMembers.length}/{members.length})
              </span>
              <button
                type="button"
                onClick={toggleSelectAllMembers}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                {allSelected ? "Batal pilih semua" : "Pilih semua"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => {
                const checked = selectedMembers.includes(m.user_id);
                return (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() =>
                      setSelectedMembers((prev) =>
                        checked
                          ? prev.filter((id) => id !== m.user_id)
                          : [...prev, m.user_id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                      checked
                        ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                        : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-default)] hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    {m.nama.split(" ")[0]}
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </SlideOverSheet>

      {/* Confirm Dialog: Tandai Lunas */}
      <ConfirmDialog
        open={Boolean(lunasTarget)}
        variant="primary"
        loading={submitting}
        title="Konfirmasi pelunasan iuran?"
        description={
          lunasTarget
            ? `Menandai ${lunasTarget.namaPeserta} sebagai LUNAS pada "${
                lunasTarget.iuran.nama
              }" akan otomatis membuat transaksi pemasukan APPROVED sebesar ${formatRupiah(
                lunasTarget.iuran.amount_per_member
              )} yang tidak dapat dibatalkan (VOID) secara langsung.`
            : ""
        }
        confirmLabel="Ya, tandai lunas"
        onConfirm={confirmMarkLunas}
        onCancel={() => setLunasTarget(null)}
      />
    </div>
  );
}
