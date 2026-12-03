"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, Check, Plus, User, X } from "lucide-react";
import type { WorkspaceInfo } from "@/types/itsewu";
import { triggerHaptic } from "@/lib/haptics";

interface WorkspaceSwitcherModalProps {
  open: boolean;
  workspaces: WorkspaceInfo[];
  activeWorkspaceId: number;
  onSelect: (workspaceId: number) => void;
  onCreateOrg: () => void;
  onClose: () => void;
}

export function WorkspaceSwitcherModal({
  open,
  workspaces,
  activeWorkspaceId,
  onSelect,
  onCreateOrg,
  onClose,
}: WorkspaceSwitcherModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    const focusables = () =>
      node
        ? Array.from(
            node.querySelectorAll<HTMLElement>("button:not([disabled])")
          )
        : [];
    // Defer so the dialog is mounted before focusing the first control
    const raf = requestAnimationFrame(() => focusables()[1]?.focus());

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  const personalWorkspaces = workspaces.filter((w) => w.tipe === "PERSONAL");
  const orgWorkspaces = workspaces.filter((w) => w.tipe === "ORGANISASI");

  function renderWorkspaceCard(ws: WorkspaceInfo) {
    const isActive = ws.workspace_id === activeWorkspaceId;
    const isPersonal = ws.tipe === "PERSONAL";

    const swatchGradient = isPersonal
      ? "bg-gradient-to-br from-[#0F5132] to-[#082E1C]"
      : "bg-gradient-to-br from-[#1E3A5F] to-[#0F2138]";

    const activeCardCls = isPersonal
      ? "border-[#0F5132]/45 bg-[var(--accent-soft)]"
      : "border-[#1E3A5F]/45 bg-[var(--accent-soft)]";

    const activeCheckCls = isPersonal ? "bg-[#0F5132]" : "bg-[#1E3A5F]";

    return (
      <motion.button
        key={ws.workspace_id}
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={() => {
          triggerHaptic(10);
          onSelect(ws.workspace_id);
        }}
        className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl border text-left transition cursor-pointer ${
          isActive
            ? activeCardCls
            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)] hover:border-[var(--border-default)]"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Mini Theme Card Swatch */}
          <span
            className={`relative w-10 h-10 rounded-xl ${swatchGradient} text-white flex items-center justify-center shrink-0 shadow-[0_4px_10px_-4px_rgba(17,24,39,0.45)] overflow-hidden`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 -right-2 w-6 h-6 rounded-full border border-white/20"
            />
            {isPersonal ? (
              <User className="w-4 h-4 relative z-10" />
            ) : (
              <Building2 className="w-4 h-4 relative z-10" />
            )}
          </span>

          <div className="min-w-0">
            <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              {ws.nama}
            </div>
            <div className="flex items-center flex-wrap gap-1.5 mt-0.5">
              {isPersonal ? (
                <span className="text-[11px] text-[var(--ink-muted)]">
                  Ruang Pribadi
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-secondary)] text-[10px] font-semibold">
                    {ws.role === "ADMIN" ? "Admin" : "Anggota"}
                  </span>
                  {ws.mode_anggota && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-muted)] text-[10px] font-medium">
                      Mode {ws.mode_anggota === "AJUKAN" ? "Ajukan" : "Lihat"}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Active Spring Check */}
        {isActive && (
          <motion.span
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 480, damping: 28 }}
            className={`w-6 h-6 rounded-full ${activeCheckCls} text-white flex items-center justify-center shrink-0`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </motion.span>
        )}
      </motion.button>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Soft Dark Backdrop */}
          <motion.div
            key="ws-switcher-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-[#111827]/35 backdrop-blur-[2px]"
          />

          {/* Floating Fintech Switcher Card */}
          <motion.div
            ref={dialogRef}
            key="ws-switcher-card"
            role="dialog"
            aria-modal="true"
            aria-label="Pilih ruang kerja"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="fixed inset-x-3 top-16 sm:max-w-md sm:mx-auto z-50 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[0_20px_50px_-12px_rgba(17,24,39,0.28)] overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-sm font-semibold text-[var(--ink-primary)] leading-tight">
                  Ruang kerja
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  Pindah cepat antara dompet pribadi &amp; kas organisasi
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pemilih ruang kerja"
                className="p-1.5 rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Grouped Workspace List */}
            <div className="p-3.5 space-y-4 max-h-[65dvh] overflow-y-auto">
              {personalWorkspaces.length > 0 && (
                <div className="space-y-2">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Keuangan Pribadi
                  </div>
                  <div className="space-y-1.5">
                    {personalWorkspaces.map(renderWorkspaceCard)}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Organisasi &amp; Kepanitiaan
                </div>
                {orgWorkspaces.length > 0 ? (
                  <div className="space-y-1.5">
                    {orgWorkspaces.map(renderWorkspaceCard)}
                  </div>
                ) : (
                  <div className="px-3 py-4 rounded-2xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-default)] text-center text-xs text-[var(--ink-muted)]">
                    Belum bergabung di ruang kerja organisasi.
                  </div>
                )}
              </div>
            </div>

            {/* Footer CTA */}
            <div className="p-3.5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  triggerHaptic(8);
                  onClose();
                  onCreateOrg();
                }}
                className="w-full py-2.5 px-3 rounded-2xl border border-dashed border-[var(--border-default)] hover:border-[var(--accent-border)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)] inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat ruang kerja organisasi baru
              </motion.button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
