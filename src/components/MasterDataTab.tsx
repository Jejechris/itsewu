"use client";

import { tourFetch, useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";
import { useState } from "react";
import { Pencil, Plus, Power, Trash2, Users } from "lucide-react";
import type { CategoryItem, DetailItem, MemberItem, WorkspaceInfo } from "@/types/itsewu";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { ConfirmDialog } from "./ui/ConfirmDialog";

interface MasterDataTabProps {
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  members: MemberItem[];
  onRefresh: () => Promise<void>;
  onRefreshSession: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function MasterDataTab({
  workspace,
  categories,
  members,
  onRefresh,
  onRefreshSession,
  onNotify,
}: MasterDataTabProps) {
  const isAdmin = workspace.role === "ADMIN";
  const [orgSubTab, setOrgSubTab] = useState<"categories" | "settings">("categories");

  // Create category sheet
  const [createOpen, setCreateOpen] = useState(false);
  const [nama, setNama] = useState("");
  const [tipe, setTipe] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [perilaku, setPerilaku] = useState<"PENGELUARAN" | "SIMPANAN">("PENGELUARAN");
  const [jenis, setJenis] = useState("");

  // Edit category sheet (PATCH /api/categories)
  const [editCat, setEditCat] = useState<CategoryItem | null>(null);
  const [editCatNama, setEditCatNama] = useState("");
  const [editCatJenis, setEditCatJenis] = useState("");

  // Confirm dialogs
  const [deleteCatTarget, setDeleteCatTarget] = useState<CategoryItem | null>(null);
  const [deleteDetailTarget, setDeleteDetailTarget] = useState<DetailItem | null>(null);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<MemberItem | null>(null);

  const [detailDraft, setDetailDraft] = useState<Record<number, string>>({});
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"MEMBER" | "ADMIN">("MEMBER");
  const [submitting, setSubmitting] = useState(false);

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_id: workspace.workspace_id,
          nama,
          tipe,
          perilaku: tipe === "INCOME" ? "PENGELUARAN" : perilaku,
          jenis,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Kategori "${data.category.nama}" ditambahkan.`);
      setNama("");
      setJenis("");
      setCreateOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal menambah kategori.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!editCat) return;
    setSubmitting(true);
    try {
      const res = await tourFetch("/api/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: editCat.category_id,
          nama: editCatNama,
          jenis: editCatJenis,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Kategori "${data.category.nama}" diperbarui.`);
      setEditCat(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal memperbarui kategori.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleCategory(cat: CategoryItem) {
    try {
      const res = await tourFetch("/api/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_id: cat.category_id, aktif: !cat.aktif }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Kategori "${cat.nama}" ${!cat.aktif ? "diaktifkan kembali" : "dinonaktifkan"}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal memperbarui status.", true);
    }
  }

  async function confirmDeleteCategory() {
    if (!deleteCatTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch(`/api/categories?categoryId=${deleteCatTarget.category_id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Kategori "${deleteCatTarget.nama}" dihapus permanen.`);
      setDeleteCatTarget(null);
      await onRefresh();
    } catch (err) {
      setDeleteCatTarget(null);
      onNotify(err instanceof Error ? err.message : "Kategori tidak dapat dihapus.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddDetail(categoryId: number) {
    const val = (detailDraft[categoryId] || "").trim();
    if (!val) return;
    try {
      const res = await tourFetch("/api/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_id: categoryId, nama: val }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Rincian "${val}" ditambahkan.`);
      setDetailDraft((prev) => ({ ...prev, [categoryId]: "" }));
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal menambah rincian.", true);
    }
  }

  async function handleToggleDetail(detail: DetailItem) {
    try {
      const res = await tourFetch("/api/details", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ detail_id: detail.detail_id, aktif: !detail.aktif }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(
        `Rincian "${detail.nama}" ${!detail.aktif ? "diaktifkan kembali" : "dinonaktifkan"}.`
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal mengubah status rincian.", true);
    }
  }

  async function confirmDeleteDetail() {
    if (!deleteDetailTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch(`/api/details?detailId=${deleteDetailTarget.detail_id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Rincian "${deleteDetailTarget.nama}" dihapus.`);
      setDeleteDetailTarget(null);
      await onRefresh();
    } catch (err) {
      setDeleteDetailTarget(null);
      onNotify(err instanceof Error ? err.message : "Rincian tidak dapat dihapus.", true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateOrg(patch: { mode_anggota?: string; iuran_aktif?: boolean }) {
    try {
      const res = await tourFetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace_id: workspace.workspace_id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify("Pengaturan organisasi disimpan.");
      await onRefreshSession();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.", true);
    }
  }

  useTourAction("add-member", payload => {
    setOrgSubTab("settings"); setMemberEmail(String(payload.email)); setMemberRole("MEMBER");
  }, () => submitTourForm("member-add-form"));

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await tourFetch(`/api/workspaces/${workspace.workspace_id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`Anggota ${memberEmail} ditambahkan.`);
      setMemberEmail("");
      await onRefresh();
      finishTourAction("add-member");
    } catch (err) {
      finishTourAction("add-member", err);
      onNotify(err instanceof Error ? err.message : "Gagal menambah anggota.", true);
    } finally { setSubmitting(false); }
  }

  async function confirmRemoveMember() {
    if (!removeMemberTarget) return;
    setSubmitting(true);
    try {
      const res = await tourFetch(
        `/api/workspaces/${workspace.workspace_id}/members?userId=${removeMemberTarget.user_id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onNotify(`${removeMemberTarget.nama} dikeluarkan dari organisasi.`);
      setRemoveMemberTarget(null);
      await onRefresh();
    } catch (err) {
      setRemoveMemberTarget(null);
      onNotify(err instanceof Error ? err.message : "Gagal mengeluarkan anggota.", true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sub-Tabs for ORGANISASI mode */}
      {workspace.tipe === "ORGANISASI" && (
        <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setOrgSubTab("categories")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              orgSubTab === "categories"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Pos kas &amp; rincian ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => setOrgSubTab("settings")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              orgSubTab === "settings"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Anggota &amp; pengaturan ({members.length})
          </button>
        </div>
      )}

      {/* Categories Section */}
      {(workspace.tipe === "PERSONAL" || orgSubTab === "categories") && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                {workspace.tipe === "PERSONAL" ? "Daftar pocket & rincian" : "Pos kas & rincian"}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Kategori atau rincian yang sudah memiliki riwayat transaksi cukup dinonaktifkan agar
                jejak data tetap utuh.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {workspace.tipe === "PERSONAL" ? "Tambah pocket" : "Tambah pos kas"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((cat) => (
              <div
                key={cat.category_id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                  cat.aktif
                    ? "border-[var(--border-default)] bg-[var(--bg-surface)]"
                    : "border-[var(--border-default)] bg-[var(--bg-subtle)]/70 opacity-80"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CategoryBadgeIcon
                        nama={cat.nama}
                        tipe={cat.tipe}
                        perilaku={cat.perilaku}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-semibold text-sm text-[var(--ink-primary)]">
                            {cat.nama}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                              cat.tipe === "INCOME"
                                ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                                : cat.perilaku === "SIMPANAN"
                                ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                                : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                            }`}
                          >
                            {cat.tipe === "INCOME"
                              ? "Pemasukan"
                              : cat.perilaku === "SIMPANAN"
                              ? "Simpanan"
                              : "Pengeluaran"}
                          </span>
                          {!cat.aktif && (
                            <span className="px-2 py-0.5 rounded bg-[var(--border-default)] text-[var(--ink-secondary)] text-[10px] font-medium">
                              Nonaktif
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                          {cat.jenis ? `${cat.jenis} · ` : ""}
                          {cat.trx_count} transaksi
                        </p>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditCat(cat);
                            setEditCatNama(cat.nama);
                            setEditCatJenis(cat.jenis || "");
                          }}
                          aria-label={`Edit ${cat.nama}`}
                          title="Edit kategori"
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCategory(cat)}
                          aria-label={cat.aktif ? "Nonaktifkan kategori" : "Aktifkan kategori"}
                          title={cat.aktif ? "Nonaktifkan" : "Aktifkan kembali"}
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCatTarget(cat)}
                          aria-label="Hapus permanen kategori"
                          title="Hapus permanen"
                          className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Nested Details with Soft Delete Toggle + Hard Delete */}
                  <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
                    <div className="text-[11px] font-medium text-[var(--ink-muted)] mb-2">
                      Rincian
                    </div>
                    {cat.details.length === 0 ? (
                      <p className="text-xs text-[var(--ink-muted)]">Belum ada rincian</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {cat.details.map((d) => (
                          <span
                            key={d.detail_id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
                              d.aktif
                                ? "bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--ink-primary)]"
                                : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--ink-muted)] line-through"
                            }`}
                          >
                            <span>{d.nama}</span>
                            {isAdmin && (
                              <span className="inline-flex items-center gap-1 ml-0.5 pl-1 border-l border-[var(--border-default)]">
                                <button
                                  type="button"
                                  onClick={() => handleToggleDetail(d)}
                                  title={d.aktif ? "Nonaktifkan rincian" : "Aktifkan kembali"}
                                  aria-label={
                                    d.aktif
                                      ? `Nonaktifkan rincian ${d.nama}`
                                      : `Aktifkan rincian ${d.nama}`
                                  }
                                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                                >
                                  <Power className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteDetailTarget(d)}
                                  title="Hapus permanen rincian"
                                  aria-label={`Hapus rincian ${d.nama}`}
                                  className="text-[var(--ink-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                                >
                                  ×
                                </button>
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {isAdmin && cat.aktif && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={detailDraft[cat.category_id] || ""}
                      onChange={(e) =>
                        setDetailDraft((prev) => ({
                          ...prev,
                          [cat.category_id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddDetail(cat.category_id);
                        }
                      }}
                      placeholder="Tambah rincian..."
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-xs focus:bg-[var(--bg-surface)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddDetail(cat.category_id)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer shrink-0"
                    >
                      Tambah
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Organization Settings & Members Sub-Tab */}
      {workspace.tipe === "ORGANISASI" && orgSubTab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Pengaturan organisasi
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                <div>
                  <div className="font-medium text-[var(--ink-primary)]">Mode anggota</div>
                  <div className="text-xs text-[var(--ink-muted)]">
                    Hak anggota dalam mengajukan transaksi
                  </div>
                </div>
                <select
                  disabled={!isAdmin}
                  value={workspace.mode_anggota || "LIHAT"}
                  onChange={(e) => handleUpdateOrg({ mode_anggota: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium"
                >
                  <option value="LIHAT">LIHAT</option>
                  <option value="AJUKAN">AJUKAN</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                <div>
                  <div className="font-medium text-[var(--ink-primary)]">Iuran kas anggota</div>
                  <div className="text-xs text-[var(--ink-muted)]">
                    Aktifkan modul tagihan iuran rutin
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => handleUpdateOrg({ iuran_aktif: !workspace.iuran_aktif })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50 ${
                    workspace.iuran_aktif
                      ? "bg-[var(--status-positive)] text-white"
                      : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {workspace.iuran_aktif ? "Aktif" : "Nonaktif"}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent)]" />
              Keanggotaan ({members.length})
            </h3>

            {isAdmin && (
              <form id="member-add-form" onSubmit={handleAddMember} className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Email akun terdaftar"
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] text-sm focus:bg-[var(--bg-surface)] focus:outline-none focus:border-[var(--accent)]"
                />
                <select
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as "ADMIN" | "MEMBER")}
                  className="px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium"
                >
                  <option value="MEMBER">Anggota</option>
                  <option value="ADMIN">Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Tambah
                </button>
              </form>
            )}

            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="px-4 py-3 flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink-primary)] truncate">{m.nama}</div>
                    <div className="text-xs font-mono text-[var(--ink-muted)] truncate">
                      {m.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        m.role === "ADMIN"
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {m.role === "ADMIN" ? "Admin" : "Anggota"}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setRemoveMemberTarget(m)}
                        className="text-xs text-[var(--ink-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        Keluarkan
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sheet: Tambah Kategori / Pocket */}
      <SlideOverSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={workspace.tipe === "PERSONAL" ? "Tambah pocket baru" : "Tambah pos kas baru"}
        subtitle="Nama kategori harus unik dalam ruang kerja yang sama"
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
              form="cat-create-form"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? "Menyimpan..." : "Simpan kategori"}
            </button>
          </div>
        }
      >
        <form id="cat-create-form" onSubmit={handleAddCategory} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nama kategori
            </label>
            <input
              type="text"
              required
              autoFocus
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder={workspace.tipe === "PERSONAL" ? "Mis. Buku & Kuliah" : "Mis. Acara & Hadiah"}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Tipe arus kas
            </label>
            <select
              value={tipe}
              onChange={(e) => setTipe(e.target.value as "INCOME" | "EXPENSE")}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="EXPENSE">Pengeluaran</option>
              <option value="INCOME">Pemasukan</option>
            </select>
          </div>

          {workspace.tipe === "PERSONAL" && tipe === "EXPENSE" && (
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Perilaku pocket
              </label>
              <select
                value={perilaku}
                onChange={(e) => setPerilaku(e.target.value as "PENGELUARAN" | "SIMPANAN")}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="PENGELUARAN">Pengeluaran rutin</option>
                <option value="SIMPANAN">Simpanan / tabungan rutin</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Label kelompok / jenis{" "}
              <span className="text-[var(--ink-muted)] font-normal">(opsional)</span>
            </label>
            <input
              type="text"
              value={jenis}
              onChange={(e) => setJenis(e.target.value)}
              placeholder="Mis. Primer, Sekunder, Operasional"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>
        </form>
      </SlideOverSheet>

      {/* Sheet: Edit Kategori (PATCH /api/categories) */}
      <SlideOverSheet
        open={Boolean(editCat)}
        onClose={() => setEditCat(null)}
        title={editCat ? `Edit ${editCat.nama}` : "Edit kategori"}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditCat(null)}
              className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              form="cat-edit-form"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? "Menyimpan..." : "Simpan perubahan"}
            </button>
          </div>
        }
      >
        <form id="cat-edit-form" onSubmit={handleEditCategory} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Nama kategori
            </label>
            <input
              type="text"
              required
              value={editCatNama}
              onChange={(e) => setEditCatNama(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
              Label jenis
            </label>
            <input
              type="text"
              value={editCatJenis}
              onChange={(e) => setEditCatJenis(e.target.value)}
              placeholder="Mis. Primer / Sekunder / Operasional"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
            />
          </div>
        </form>
      </SlideOverSheet>

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={Boolean(deleteCatTarget)}
        variant="danger"
        loading={submitting}
        title="Hapus kategori permanen?"
        description={
          deleteCatTarget
            ? `Kategori "${deleteCatTarget.nama}" akan dihapus permanen. Jika sudah dipakai oleh rincian, anggaran, atau transaksi, PostgreSQL akan menolaknya (ON DELETE RESTRICT) — gunakan tombol Nonaktifkan sebagai gantinya.`
            : ""
        }
        confirmLabel="Hapus permanen"
        onConfirm={confirmDeleteCategory}
        onCancel={() => setDeleteCatTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteDetailTarget)}
        variant="danger"
        loading={submitting}
        title="Hapus rincian permanen?"
        description={
          deleteDetailTarget
            ? `Rincian "${deleteDetailTarget.nama}" akan dihapus. Bila sudah dirujuk transaksi, gunakan ikon nonaktifkan di sebelah nama rincian.`
            : ""
        }
        confirmLabel="Hapus rincian"
        onConfirm={confirmDeleteDetail}
        onCancel={() => setDeleteDetailTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(removeMemberTarget)}
        variant="danger"
        loading={submitting}
        title="Keluarkan anggota?"
        description={
          removeMemberTarget
            ? `${removeMemberTarget.nama} (${removeMemberTarget.email}) akan kehilangan akses ke ruang kerja ini. Organisasi wajib tetap memiliki minimal satu Admin.`
            : ""
        }
        confirmLabel="Ya, keluarkan"
        onConfirm={confirmRemoveMember}
        onCancel={() => setRemoveMemberTarget(null)}
      />
    </div>
  );
}
