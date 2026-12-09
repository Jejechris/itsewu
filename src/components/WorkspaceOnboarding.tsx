"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Building2, Check, Loader2, LogOut, UserRound, Wallet } from "lucide-react";
import type { UserInfo } from "@/types/itsewu";
import { starterCategories, type WorkspaceKind } from "@/lib/workspace-setup";
import { useTourAction, finishTourAction, submitTourForm, tourFetch } from "@/lib/sql-tour";

export function WorkspaceOnboarding({ user, onCreated, onLogout }: {
  user: UserInfo;
  onCreated: (workspaceId: number) => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<WorkspaceKind | null>(null);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"AJUKAN" | "LIHAT">("AJUKAN");
  const [dues, setDues] = useState(true);
  const [starters, setStarters] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const createdId = useRef<number | null>(null);
  const inputClass = "w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";

  function choose(value: WorkspaceKind) {
    setKind(value);
    setName(value === "PERSONAL" ? `Keuangan Pribadi ${user.nama.split(" ")[0]}` : "");
    setError(null);
  }
  useTourAction("choose-workspace", payload => {
    setStep(0); choose(payload.kind === "ORGANISASI" ? "ORGANISASI" : "PERSONAL");
  }, () => submitTourForm("workspace-onboarding-form"));
  useTourAction("configure-workspace", payload => {
    setStep(1); setName(String(payload.workspaceName || "Keuangan Siswa Demo"));
    setMode("AJUKAN"); setDues(true); setStarters(true);
  }, () => submitTourForm("workspace-onboarding-form"));
  useTourAction("confirm-workspace", () => { setStep(2); }, () => submitTourForm("workspace-onboarding-form"));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (step < 2) {
      if (!kind) { setError("Pilih jenis workspace untuk melanjutkan."); return; }
      if (step === 1 && !name.trim()) { setError("Beri nama workspace kamu terlebih dahulu."); return; }
      setStep(step + 1);
      finishTourAction(step === 0 ? "choose-workspace" : "configure-workspace");
      return;
    }
    if (lock.current) return;
    lock.current = true; setSaving(true);
    try {
      if (!createdId.current) {
        const res = await tourFetch("/api/workspaces", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nama: name.trim(), tipe: kind, mode_anggota: mode, iuran_aktif: dues, starter_categories: starters, onboarding: true }),
        });
        const data = await res.json();
        if (!res.ok || !data.workspace?.workspace_id) throw new Error(data.error || "Workspace belum berhasil dibuat.");
        createdId.current = data.workspace.workspace_id;
      }
      await onCreated(createdId.current!);
      finishTourAction("confirm-workspace");
    } catch (err) { finishTourAction("confirm-workspace", err); setError(err instanceof Error ? err.message : "Koneksi terputus. Coba kembali."); }
    finally { lock.current = false; setSaving(false); }
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--ink-primary)] px-4 py-6 sm:py-10">
      <header className="mx-auto max-w-3xl flex items-center justify-between gap-3 mb-8">
        <span className="inline-flex items-center gap-2 font-bold"><Wallet className="h-5 w-5 text-[var(--accent)]" /> ITSEWU</span>
        <button type="button" onClick={() => void onLogout()} disabled={saving} className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] disabled:opacity-50"><LogOut className="w-4 h-4" /> Keluar</button>
      </header>
      <main className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold tracking-wide text-[var(--accent)] mb-2">SELAMAT DATANG, {user.nama.split(" ")[0].toUpperCase()}</p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Siapkan ruang keuangan kamu.</h1>
        <p className="mt-3 text-sm text-[var(--ink-secondary)] max-w-xl">Akun kamu sudah siap. Tentukan tujuan dan atur workspace sebelum mulai mencatat. Kamu bisa membuat organisasi lain setelah ini.</p>
        <ol aria-label="Tahap penyiapan workspace" className="grid grid-cols-3 gap-2 my-7">
          {["Pilih tujuan", "Atur workspace", "Tinjau & buat"].map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined} className={`rounded-xl border p-3 text-xs sm:text-sm ${index <= step ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]" : "border-[var(--border-default)] text-[var(--ink-muted)]"}`}>
              <span className="font-mono mr-2">{index < step ? "✓" : index + 1}</span>{label}
            </li>
          ))}
        </ol>
        <form id="workspace-onboarding-form" onSubmit={submit} className="rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-8 shadow-sm space-y-6">
          {error && <p role="alert" className="rounded-xl p-3 text-sm bg-[var(--status-danger-bg)] text-[var(--status-danger)]">{error}</p>}
          {step === 0 && <fieldset>
            <legend className="text-lg font-semibold mb-1">Untuk apa workspace pertamamu?</legend>
            <p className="text-sm text-[var(--ink-secondary)] mb-5">Pilih salah satu. Workspace akan dibuat setelah kamu meninjau pengaturannya.</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {([
                { value: "PERSONAL" as const, title: "Pribadi / siswa", description: "Kelola uang saku, pengeluaran harian, pocket, dan target tabungan.", Icon: UserRound },
                { value: "ORGANISASI" as const, title: "Organisasi / panitia", description: "Kelola kas bersama, RAB, persetujuan transaksi, dan iuran anggota.", Icon: Building2 },
              ]).map(({ value, title, description, Icon }) => (
                <label key={value} className={`relative cursor-pointer rounded-2xl border-2 p-5 transition ${kind === value ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border-default)] hover:bg-[var(--bg-canvas)]"}`}>
                  <input type="radio" name="workspace-kind" value={value} checked={kind === value} onChange={() => choose(value)} className="absolute top-5 right-5 accent-[var(--accent)]" />
                  <Icon className="w-8 h-8 text-[var(--accent)] mb-5" />
                  <span className="block font-semibold mb-2">{title}</span>
                  <span className="block text-sm leading-relaxed text-[var(--ink-secondary)]">{description}</span>
                </label>
              ))}
            </div>
          </fieldset>}
          {step === 1 && <div className="space-y-5">
            <h2 className="text-lg font-semibold">Atur workspace {kind === "PERSONAL" ? "pribadi" : "organisasi"}</h2>
            <label className="block text-sm font-medium">Nama workspace
              <input autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder={kind === "PERSONAL" ? "Keuangan Pribadi" : "Contoh: Panitia Pentas Seni"} className={`${inputClass} mt-2`} />
            </label>
            {kind === "ORGANISASI" && <>
              <label className="block text-sm font-medium">Akses anggota
                <select value={mode} onChange={e => setMode(e.target.value as "AJUKAN" | "LIHAT")} className={`${inputClass} mt-2`}>
                  <option value="AJUKAN">Bisa mengajukan transaksi untuk disetujui admin</option>
                  <option value="LIHAT">Hanya melihat laporan dan transaksi</option>
                </select>
              </label>
              <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={dues} onChange={e => setDues(e.target.checked)} className="accent-[var(--accent)]" /> Aktifkan iuran kas anggota</label>
            </>}
            <label className="flex items-start gap-3 rounded-xl border border-[var(--border-default)] p-4 cursor-pointer">
              <input type="checkbox" checked={starters} onChange={e => setStarters(e.target.checked)} className="mt-1 accent-[var(--accent)]" />
              <span><span className="block text-sm font-semibold">Siapkan kategori awal</span><span className="block text-xs text-[var(--ink-secondary)] mt-1">Kategori dan rincian siap dipakai, tanpa transaksi contoh atau saldo buatan. Bisa kamu ubah nanti.</span></span>
            </label>
          </div>}
          {step === 2 && <div className="space-y-5">
            <h2 className="text-lg font-semibold">Siap memulai?</h2>
            <dl className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] p-5 space-y-3 text-sm">
              <div><dt className="text-xs text-[var(--ink-muted)]">Nama workspace</dt><dd className="font-semibold mt-1 break-words">{name}</dd></div>
              <div><dt className="text-xs text-[var(--ink-muted)]">Jenis & peranmu</dt><dd className="mt-1">{kind === "PERSONAL" ? "Pribadi" : "Organisasi"} · Admin / pemilik</dd></div>
              {kind === "ORGANISASI" && <div><dt className="text-xs text-[var(--ink-muted)]">Pengaturan anggota</dt><dd className="mt-1">{mode === "AJUKAN" ? "Bisa mengajukan transaksi" : "Hanya melihat"} · Iuran {dues ? "aktif" : "nonaktif"}</dd></div>}
            </dl>
            <div><h3 className="text-sm font-semibold mb-2">Yang akan disiapkan</h3>
              <p className="text-sm text-[var(--ink-secondary)]">Workspace baru, akses admin, dan {starters && kind ? `kategori ${starterCategories(kind, dues).map(c => c.nama).join(", ")}` : "kategori kosong untuk kamu atur sendiri"}.</p>
              <p className="mt-3 flex items-center gap-2 text-xs text-[var(--accent)]"><Check className="w-4 h-4" /> Saldo dimulai dari Rp0.</p>
            </div>
          </div>}
          <div className="flex items-center justify-between gap-3 pt-5 border-t border-[var(--border-default)]">
            <button type="button" disabled={step === 0 || saving || Boolean(createdId.current)} onClick={() => { setStep(step - 1); setError(null); }} className="inline-flex items-center gap-2 text-sm disabled:opacity-30"><ArrowLeft className="w-4 h-4" /> Kembali</button>
            <button type="submit" disabled={saving || (step === 0 && !kind)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {saving ? "Menyiapkan..." : step === 2 ? (createdId.current ? "Buka workspace" : "Buat workspace & mulai") : "Lanjutkan"}
              {!saving && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
