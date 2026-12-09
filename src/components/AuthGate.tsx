"use client";

import { tourFetch, useTourAction, finishTourAction, submitTourForm } from "@/lib/sql-tour";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Mic,
  Moon,
  PiggyBank,
  Play,
  Sun,
  User,
  Users,
  Wallet,
} from "lucide-react";
import type { UserInfo } from "@/types/itsewu";
import { triggerHaptic } from "@/lib/haptics";
import { useTheme } from "./ui/useTheme";

interface AuthGateProps {
  demoUsers: UserInfo[];
  onAuthenticated: () => Promise<void>;
  onOpenSimulation?: () => void;
}

export function AuthGate({ demoUsers, onAuthenticated, onOpenSimulation }: AuthGateProps) {
  const { toggle: toggleTheme } = useTheme();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState(demoUsers.some(u => u.email === "senna@its.ac.id") ? "senna@its.ac.id" : "");
  const [password, setPassword] = useState(demoUsers.length ? "demo123" : "");
  const [showPassword, setShowPassword] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useTourAction("login", (payload) => {
    setMode("login"); setEmail(String(payload.email || "senna@its.ac.id")); setPassword(String(payload.password || "demo123")); setError(null);
  }, () => submitTourForm("auth-form"));
  useTourAction("register", (payload) => {
    setMode("register"); setNama(String(payload.name || "Siswa Demo"));
    setEmail(String(payload.email)); setPassword(String(payload.password || "Demo12345!")); setError(null);
  }, () => submitTourForm("auth-form"));

  async function handleQuickSwitch(userId: number) {
    triggerHaptic(10);
    setLoading(true);
    setError(null);
    try {
      const res = await tourFetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoUserId: userId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal masuk ke akun.");
      await onAuthenticated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Koneksi gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    triggerHaptic(10);
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === "login" ? "/api/auth/session" : "/api/auth/register";
      const payload =
        mode === "login" ? { email, password } : { nama, email, password };
      const res = await tourFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Autentikasi gagal.");
      if (mode === "register") {
        try { localStorage.setItem(`itsewu:tutorial:pending:${email.trim().toLowerCase()}`, "1"); } catch {}
      }
      await onAuthenticated();
      finishTourAction(mode === "register" ? "register" : "login");
    } catch (e) {
      finishTourAction(mode === "register" ? "register" : "login", e);
      setError(e instanceof Error ? e.message : "Koneksi gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next: "login" | "register") {
    if (next === mode) return;
    triggerHaptic(8);
    setMode(next);
    setError(null);
    if (next === "register") {
      setEmail("");
      setPassword("");
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#0F5132] lg:bg-[var(--bg-canvas)] flex flex-col justify-between lg:p-6">
      {/* Desktop Top Utility Bar */}
      <header className="hidden lg:flex w-full max-w-5xl mx-auto items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0F5132] text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              ITSEWU
            </span>
            <span className="text-[11px] font-medium text-[var(--ink-muted)]">
              Editorial Ledger
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenSimulation && (
            <button
              type="button"
              onClick={onOpenSimulation}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent)] hover:opacity-90 transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Simulasi Demo SQL</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Ubah tema tampilan"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
          >
            <Moon className="w-4 h-4 [[data-theme=dark]_&]:hidden" />
            <Sun className="w-4 h-4 hidden [[data-theme=dark]_&]:block" />
            <span className="[[data-theme=dark]_&]:hidden">Mode Gelap</span>
            <span className="hidden [[data-theme=dark]_&]:inline">Mode Terang</span>
          </button>
        </div>
      </header>

      {/* Main Split Card (Desktop) / Full-Bleed Mobile Native Layout */}
      <main className="w-full flex-1 lg:flex-initial lg:max-w-5xl lg:mx-auto lg:my-6 flex flex-col">
        <div className="flex-1 lg:flex-initial flex flex-col lg:grid lg:grid-cols-12 lg:rounded-[28px] lg:overflow-hidden lg:border lg:border-[var(--border-default)] bg-[#0F5132] lg:bg-[var(--bg-surface)]">
          {/* Left Desktop Identity Panel / Top Mobile Deep Pine Hero */}
          <section className="lg:col-span-6 bg-[#0F5132] px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-6 lg:p-8 flex flex-col justify-between gap-5 lg:gap-6 text-white">
            {/* Mobile Top Brand Row */}
            <div className="flex lg:hidden items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-base font-semibold tracking-tight text-white leading-none">
                    ITSEWU
                  </span>
                  <span className="text-[11px] text-white/80 mt-0.5">
                    Personal &amp; Organisasi
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {onOpenSimulation && (
                  <button
                    type="button"
                    onClick={onOpenSimulation}
                    className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl bg-white/15 border border-white/25 text-white text-[11px] font-semibold hover:bg-white/25 transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Simulasi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Ubah tema tampilan"
                  className="tap-target inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <Moon className="w-4 h-4 [[data-theme=dark]_&]:hidden" />
                  <Sun className="w-4 h-4 hidden [[data-theme=dark]_&]:block" />
                </button>
              </div>
            </div>

            {/* Mobile Headline */}
            <div className="flex lg:hidden flex-col gap-1">
              <h1 className="text-[26px] font-bold tracking-tight leading-[1.2] text-white text-balance">
                Satu ruang untuk kas pribadi &amp; himpunan.
              </h1>
              <p className="text-[13px] text-white/80 leading-relaxed">
                Catat pocket bulanan, RAB kegiatan, dan iuran anggota tanpa berpindah aplikasi.
              </p>
            </div>

            {/* Desktop Badge + Editorial Headline */}
            <div className="hidden lg:flex flex-col gap-4">
              <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-semibold text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ECF5F0]" aria-hidden="true" />
                Dual-Workspace Keuangan
              </span>

              <div className="flex flex-col gap-2">
                <h1 className="text-4xl font-bold tracking-tight leading-[1.18] text-white text-balance">
                  Kelola uang saku dan kas organisasi dalam satu buku besar.
                </h1>
                <p className="text-sm text-white/80 leading-relaxed max-w-prose">
                  Pisahkan arus kas pribadi dan anggaran kepanitiaan secara rapi, lengkap dengan approval transparan dan audit trail.
                </p>
              </div>
            </div>

            {/* Mini Balance Preview Card (Both Mobile & Desktop) */}
            <div className="p-4 lg:p-6 rounded-[20px] bg-white/10 border border-white/20 flex flex-col gap-3 lg:gap-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] lg:text-xs font-medium text-white/75">
                    Arus kas bersih bulan ini
                  </span>
                  <span className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
                    Rp 2.865.000
                  </span>
                </div>
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECF5F0] text-[#0F5132] text-xs font-semibold shrink-0"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
                  Terkendali
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden grid grid-cols-12 gap-0.5">
                  <div className="col-span-6 bg-[#ECF5F0] rounded-l-full" />
                  <div className="col-span-4 bg-white/70" />
                  <div className="col-span-2 bg-white/40 rounded-r-full" />
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium text-white/80">
                  <span>Pemasukan · 50%</span>
                  <span>Pocket · 33%</span>
                  <span>Tabungan · 17%</span>
                </div>
              </div>
            </div>

            {/* Desktop 3 Feature Checks */}
            <ul className="hidden lg:flex flex-col gap-3">
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <PiggyBank className="w-4 h-4 text-white" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-white">
                    Pocket &amp; Target Tabungan
                  </span>
                  <span className="text-xs text-white/75">
                    Batas pengeluaran bulanan dan geser batas antar-pocket.
                  </span>
                </div>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 text-white" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-white">
                    Kas Organisasi &amp; RAB
                  </span>
                  <span className="text-xs text-white/75">
                    Alur pengajuan, persetujuan bendahara, dan iuran kas anggota.
                  </span>
                </div>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Mic className="w-4 h-4 text-white" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-white">
                    Catat Suara &amp; Smart Paste
                  </span>
                  <span className="text-xs text-white/75">
                    Deteksi otomatis transaksi dari suara atau notifikasi QRIS.
                  </span>
                </div>
              </li>
            </ul>
          </section>

          {/* Right Auth Form Panel (Desktop) / Rising Rounded-Top Auth Sheet (Mobile) */}
          <section className="flex-1 lg:col-span-6 bg-[var(--bg-surface)] rounded-t-[28px] lg:rounded-none border-t border-[var(--border-default)] lg:border-t-0 px-5 pt-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:px-8 lg:p-8 flex flex-col justify-between lg:justify-center gap-5">
            <div className="w-full max-w-md mx-auto flex flex-col gap-5">
              {/* Desktop Heading */}
              <div className="hidden lg:flex flex-col gap-1">
                <h2 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
                  {mode === "login" ? "Selamat datang kembali" : "Buat akun baru"}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {mode === "login"
                    ? "Masuk untuk melanjutkan pencatatan di ruang kerja Anda."
                    : "Mulai kelola keuangan pribadi dan organisasi dalam satu tempat."}
                </p>
              </div>

              {/* Full-Pill Segmented Tabs: Masuk / Daftar */}
              <div
                role="tablist"
                aria-label="Mode autentikasi"
                className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-default)]"
              >
                <motion.span
                  aria-hidden="true"
                  initial={false}
                  animate={{ x: mode === "login" ? "0%" : "100%" }}
                  transition={{ type: "spring", stiffness: 460, damping: 36 }}
                  className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)]"
                />
                {(
                  [
                    { key: "login", label: "Masuk" },
                    { key: "register", label: "Daftar" },
                  ] as const
                ).map((item) => {
                  const active = mode === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchMode(item.key)}
                      className={`relative z-10 py-2 px-4 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? "text-[var(--ink-primary)]"
                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key="auth-error"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    role="alert"
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs sm:text-sm"
                  >
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Auth Form */}
              <form id="auth-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
                <AnimatePresence initial={false}>
                  {mode === "register" && (
                    <motion.label
                      key="register-name"
                      htmlFor="auth-nama"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16 }}
                      className="flex flex-col gap-1 w-full"
                    >
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        Nama lengkap
                      </span>
                      <div className="relative flex items-center">
                        <User className="w-[18px] h-[18px] text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
                        <input
                          id="auth-nama"
                          type="text"
                          required
                          autoComplete="name"
                          value={nama}
                          onChange={(e) => setNama(e.target.value)}
                          placeholder="Contoh: Nadya Putri"
                          className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] border border-[var(--border-default)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors"
                        />
                      </div>
                    </motion.label>
                  )}
                </AnimatePresence>

                <label htmlFor="auth-email" className="flex flex-col gap-1 w-full">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">Email</span>
                  <div className="relative flex items-center">
                    <Mail className="w-[18px] h-[18px] text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      inputMode="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@its.ac.id"
                      className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] border border-[var(--border-default)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors"
                    />
                  </div>
                </label>

                <label htmlFor="auth-password" className="flex flex-col gap-1 w-full">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    Kata sandi
                  </span>
                  <div className="relative flex items-center">
                    <Lock className="w-[18px] h-[18px] text-[var(--ink-muted)] absolute left-3.5 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "login" ? "Masukkan kata sandi" : "Minimal 4 karakter"
                      }
                      className="w-full h-11 pl-10 pr-11 rounded-xl bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] border border-[var(--border-default)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                      }
                      className="tap-target absolute right-3 inline-flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-[18px] h-[18px]" />
                      ) : (
                        <Eye className="w-[18px] h-[18px]" />
                      )}
                    </button>
                  </div>
                </label>

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.99 }}
                  disabled={loading}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 px-6 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === "login" ? "Masuk ke ruang kerja" : "Buat akun & mulai"}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </motion.button>
              </form>

              {/* Collapsible Demo Account Switcher */}
              {demoUsers.length > 0 && <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setDemoOpen((v) => !v);
                  }}
                  aria-expanded={demoOpen}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                    <span className="text-sm font-semibold text-[var(--ink-primary)]">
                      Masuk cepat akun uji
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--ink-muted)] transition-transform duration-150 ${
                      demoOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {demoOpen && (
                    <motion.div
                      key="demo-accordion-panel"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="px-4 pb-4 pt-3 border-t border-[var(--border-default)] grid grid-cols-1 sm:grid-cols-2 gap-2"
                    >
                      {demoUsers.length > 0 ? (
                        demoUsers.slice(0, 4).map((u, idx) => (
                          <button
                            key={u.user_id}
                            type="button"
                            disabled={loading}
                            onClick={() => handleQuickSwitch(u.user_id)}
                            className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-canvas)] transition-colors cursor-pointer flex items-center justify-between gap-2 text-left disabled:opacity-60"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                                {u.nama}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--ink-muted)] truncate">
                                {u.email}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                                idx % 2 === 0
                                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : "bg-[#EEF3F8] text-[#1E3A5F] dark:bg-[#133155] dark:text-[#D5E3FF]"
                              }`}
                            >
                              1-Tap
                            </span>
                          </button>
                        ))
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            setMode("login");
                            setEmail("senna@its.ac.id");
                            setPassword("demo123");
                            setDemoOpen(false);
                          }}
                          className="sm:col-span-2 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-canvas)] transition-colors cursor-pointer flex items-center justify-between gap-2 text-left"
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-[var(--ink-primary)]">
                              Jesen Christofer · Akun Uji
                            </span>
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              senna@its.ac.id · demo123
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[11px] font-semibold shrink-0">
                            Isi
                          </span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>}
            </div>

            {/* Mobile 3 Compact Capability Tiles */}
            <section className="lg:hidden w-full max-w-md mx-auto grid grid-cols-3 gap-2 pt-1">
              <div className="px-2.5 py-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col gap-1.5">
                <PiggyBank className="w-[18px] h-[18px] text-[var(--accent-ink)]" />
                <span className="text-[11px] font-medium text-[var(--ink-primary)] leading-tight">
                  Pocket &amp; Target
                </span>
              </div>
              <div className="px-2.5 py-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col gap-1.5">
                <Users className="w-[18px] h-[18px] text-[#1E3A5F] dark:text-[#92ACD8]" />
                <span className="text-[11px] font-medium text-[var(--ink-primary)] leading-tight">
                  Kas Organisasi
                </span>
              </div>
              <div className="px-2.5 py-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col gap-1.5">
                <Mic className="w-[18px] h-[18px] text-[var(--accent-ink)]" />
                <span className="text-[11px] font-medium text-[var(--ink-primary)] leading-tight">
                  Catat Suara
                </span>
              </div>
            </section>
          </section>
        </div>
      </main>

      {/* Desktop Footer */}
      <footer className="hidden lg:flex w-full max-w-5xl mx-auto items-center justify-between text-[var(--ink-muted)]">
        <span className="text-[13px]">ITSEWU · Sistem Basis Data ITS (Kelompok Ada Main)</span>
        <span className="font-mono text-xs">PostgreSQL 3NF</span>
      </footer>
    </div>
  );
}
