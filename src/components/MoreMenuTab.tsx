"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Target,
  Receipt,
  FolderKanban,
  BarChart3,
  Database,
  Building2,
  User,
  Plus,
  Eye,
  EyeOff,
  ChevronDown,
  Check,
  LogOut,
  Users,
  Search,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import type { UserInfo, WorkspaceInfo } from "@/types/itsewu";
import type { ThemePref } from "./ui/useTheme";

interface MoreMenuTabProps {
  user: UserInfo;
  demoUsers: UserInfo[];
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo;
  overdueIuranCount: number;
  sqlLogCount: number;
  privacyMode: boolean;
  themePref: ThemePref;
  onThemeChange: (next: ThemePref) => void;
  onOpenSearch: () => void;
  onTogglePrivacy: () => void;
  onSelectTab: (tab: "special" | "master" | "reports") => void;
  onSelectWorkspace: (workspaceId: number) => void;
  onOpenNewOrg: () => void;
  onOpenSqlInspector: () => void;
  onDemoSwitch: (userId: number) => Promise<void>;
  onLogout: () => Promise<void>;
}

function getInitials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export function MoreMenuTab({
  user,
  demoUsers,
  workspaces,
  activeWorkspace,
  overdueIuranCount,
  sqlLogCount,
  privacyMode,
  themePref,
  onThemeChange,
  onOpenSearch,
  onTogglePrivacy,
  onSelectTab,
  onSelectWorkspace,
  onOpenNewOrg,
  onOpenSqlInspector,
  onDemoSwitch,
  onLogout,
}: MoreMenuTabProps) {
  const [demoExpanded, setDemoExpanded] = useState(false);

  const isPersonal = activeWorkspace.tipe === "PERSONAL";

  return (
    <div className="space-y-6">
      {/* Global search entry */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.985 }}
        onClick={onOpenSearch}
        className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-left text-sm text-[var(--ink-muted)] hover:border-[var(--accent-border)] transition cursor-pointer"
      >
        <Search className="w-4 h-4 shrink-0" />
        <span className="flex-1 truncate">Cari transaksi, kategori, anggota</span>
      </motion.button>

      {/* Theme preference (Stitch 3-segment bar) */}
      <section
        aria-label="Preferensi tampilan"
        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-[var(--ink-primary)]">Tema Aplikasi</span>
          <span className="text-[11px] text-[var(--ink-muted)]">Terang · Gelap · Sistem</span>
        </div>
        <div
          role="radiogroup"
          aria-label="Pilih tema"
          className="grid grid-cols-3 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]"
        >
          {(
            [
              { key: "light", label: "Terang", icon: <Sun className="w-3.5 h-3.5" /> },
              { key: "dark", label: "Gelap", icon: <Moon className="w-3.5 h-3.5" /> },
              { key: "system", label: "Sistem", icon: <Monitor className="w-3.5 h-3.5" /> },
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="radio"
              aria-checked={themePref === opt.key}
              onClick={() => onThemeChange(opt.key)}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                themePref === opt.key
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-default)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Section 1: Profile & Active Workspace Card */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center text-sm font-semibold shrink-0">
            {getInitials(user.nama)}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--ink-primary)] truncate">
              {user.nama}
            </h2>
            <p className="text-xs font-mono text-[var(--ink-muted)] truncate">{user.email}</p>
            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-[11px] font-medium">
              {isPersonal ? <User className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
              <span className="truncate max-w-[180px]">{activeWorkspace.nama}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Bento 2x2 Grid of Other Modules */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] px-0.5">
          Modul &amp; Alat
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {/* Card 1: Goals or Iuran */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => onSelectTab("special")}
            className="relative text-left p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] transition flex flex-col justify-between gap-3 min-h-[118px] cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                {isPersonal ? <Target className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
              </span>
              {!isPersonal && overdueIuranCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--status-danger-bg)] text-[var(--status-danger)] text-[10px] font-semibold tabular-nums">
                  {overdueIuranCount}
                </span>
              )}
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--ink-primary)]">
                {isPersonal ? "Target tabungan" : "Iuran kas"}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                {isPersonal ? "Progres tujuan jangka panjang" : "Tagihan & pelunasan anggota"}
              </div>
            </div>
          </motion.button>

          {/* Card 2: Master Pocket / Pos Kas & Anggota */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => onSelectTab("master")}
            className="text-left p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] transition flex flex-col justify-between gap-3 min-h-[118px] cursor-pointer"
          >
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <FolderKanban className="w-4 h-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--ink-primary)]">
                {isPersonal ? "Master pocket" : "Pos kas & anggota"}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                {isPersonal ? "Kategori, rincian & perilaku" : "Pos kas, peran & mode anggota"}
              </div>
            </div>
          </motion.button>

          {/* Card 3: Laporan & Analitik */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => onSelectTab("reports")}
            className="text-left p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] transition flex flex-col justify-between gap-3 min-h-[118px] cursor-pointer"
          >
            <span className="w-9 h-9 rounded-xl bg-[var(--status-info-bg)] text-[var(--status-info)] flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--ink-primary)]">
                Laporan &amp; analitik
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                Tren bulanan &amp; anomali
              </div>
            </div>
          </motion.button>

          {/* Card 4: SQL Inspector */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onOpenSqlInspector}
            className="text-left p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] transition flex flex-col justify-between gap-3 min-h-[118px] cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] flex items-center justify-center">
                <Database className="w-4 h-4" />
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-mono text-[10px] font-semibold tabular-nums">
                {sqlLogCount}
              </span>
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--ink-primary)]">
                SQL Inspector
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-snug">
                Pantau raw SQL PostgreSQL
              </div>
            </div>
          </motion.button>
        </div>
      </section>

      {/* Section 3: Ruang Kerja Saya */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Ruang kerja saya
          </h3>
          <button
            type="button"
            onClick={onOpenNewOrg}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Buat organisasi
          </button>
        </div>

        <div className="space-y-2">
          {workspaces.map((ws) => {
            const active = ws.workspace_id === activeWorkspace.workspace_id;
            return (
              <motion.button
                key={ws.workspace_id}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => onSelectWorkspace(ws.workspace_id)}
                className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                    : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-primary)]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      active
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {ws.tipe === "PERSONAL" ? (
                      <User className="w-4 h-4" />
                    ) : (
                      <Building2 className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{ws.nama}</div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      {ws.tipe === "PERSONAL"
                        ? "Pribadi"
                        : `Organisasi · ${ws.role === "ADMIN" ? "Admin" : "Anggota"}`}
                    </div>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Section 4: Pengaturan Cepat & Akun Uji (Accordion tertutup default) */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
        {/* Privacy Mode Toggle */}
        <button
          type="button"
          onClick={onTogglePrivacy}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-canvas)] transition cursor-pointer"
        >
          <div className="flex items-center gap-3">
            {privacyMode ? (
              <EyeOff className="w-4 h-4 text-[var(--accent)]" />
            ) : (
              <Eye className="w-4 h-4 text-[var(--ink-secondary)]" />
            )}
            <div>
              <div className="text-sm font-medium text-[var(--ink-primary)]">Mode privasi</div>
              <div className="text-xs text-[var(--ink-muted)]">
                Sembunyikan seluruh nominal Rupiah
              </div>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              privacyMode
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
            }`}
          >
            {privacyMode ? "Aktif" : "Mati"}
          </span>
        </button>

        {/* Collapsible Ganti Akun Uji */}
        <div>
          <button
            type="button"
            onClick={() => setDemoExpanded((v) => !v)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-canvas)] transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Users className="w-4 h-4 text-[var(--ink-secondary)]" />
              <div>
                <div className="text-sm font-medium text-[var(--ink-primary)]">
                  Ganti akun uji
                </div>
                <div className="text-xs text-[var(--ink-muted)]">
                  Pindah peran Admin / Anggota untuk demo
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[var(--ink-muted)] transition-transform ${
                demoExpanded ? "rotate-180" : ""
              }`}
            />
          </button>

          {demoExpanded && (
            <div className="px-4 pb-3.5 space-y-1.5 bg-[var(--bg-canvas)]/60 pt-2">
              {demoUsers.map((du) => {
                const isCurrent = du.user_id === user.user_id;
                return (
                  <button
                    key={du.user_id}
                    type="button"
                    onClick={() => onDemoSwitch(du.user_id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                      isCurrent
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold"
                        : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    <span className="truncate">
                      {du.nama}{" "}
                      <span className="font-mono text-[10px] opacity-70">({du.email})</span>
                    </span>
                    {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
              <p className="pt-1.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                Reset data demo: jalankan{" "}
                <code className="font-mono text-[10px] px-1 py-0.5 rounded bg-[var(--bg-subtle)]">
                  scripts\reset-demo.ps1
                </code>{" "}
                di terminal proyek.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Isolated Destructive Sign Out Action (Stitch Pattern) */}
      <button
        type="button"
        onClick={onLogout}
        className="w-full py-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] flex items-center justify-center gap-2 text-sm font-semibold transition cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        <span>Keluar Akun</span>
      </button>
    </div>
  );
}
