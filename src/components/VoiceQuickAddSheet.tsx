"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Mic,
  MicOff,
  ClipboardPaste,
  Check,
  SlidersHorizontal,
  AlertCircle,
  Target,
} from "lucide-react";
import type { CategoryItem, GoalItem, WorkspaceInfo } from "@/types/itsewu";
import { parseFinancialText, type ParsedFinancialIntent } from "@/lib/smart-parser";
import { CategoryBadgeIcon } from "@/lib/category-icons";
import { triggerHaptic } from "@/lib/haptics";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { CurrencyInput } from "./ui/CurrencyInput";

// Strict TypeScript definitions for Web Speech API (no `any`)
interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}
interface SpeechRecognitionEventLike extends Event {
  readonly results: SpeechRecognitionResultListLike;
}
interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
}
interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface VoiceQuickAddSheetProps {
  open: boolean;
  workspace: WorkspaceInfo;
  categories: CategoryItem[];
  goals: GoalItem[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onEditInFullForm: (intent: ParsedFinancialIntent) => void;
}

const VOICE_EXAMPLES_PERSONAL = [
  "Beli kopi di Kantin ITS dua puluh lima ribu",
  "Terima uang saku 1,5 juta",
  "Setor target laptop 300 ribu",
];

const VOICE_EXAMPLES_ORG = [
  "Beli snack peserta 150 ribu",
  "Bayar sewa kamera 250 ribu kemarin",
  "Terima dana sponsor 2 juta",
];

const PASTE_EXAMPLES_PERSONAL = [
  "Pembayaran QRIS Rp35.000 di Warung Keputih berhasil",
  "Transfer masuk Rp1.500.000 beasiswa semester",
  "Nabung Reksa Dana Pasar Uang 200rb",
];

const PASTE_EXAMPLES_ORG = [
  "Pembayaran QRIS Rp185.000 Snack Peserta seminar berhasil",
  "Transaksi cetak Banner & Spanduk Rp450.000 sukses",
  "Transfer masuk sponsor PT Nusantara Rp2.500.000",
];

export function VoiceQuickAddSheet({
  open,
  workspace,
  categories,
  goals,
  onClose,
  onSaved,
  onEditInFullForm,
}: VoiceQuickAddSheetProps) {
  const [inputMode, setInputMode] = useState<"voice" | "paste">("voice");
  const [rawText, setRawText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Editable detected fields
  const [target, setTarget] = useState<"TRANSACTION" | "GOAL_CONTRIBUTION">("TRANSACTION");
  const [tipe, setTipe] = useState<"EXPENSE" | "INCOME" | "SETORAN">("EXPENSE");
  const [amountStr, setAmountStr] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [detailId, setDetailId] = useState<string>("");
  const [goalId, setGoalId] = useState<string>("");
  const [tanggal, setTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [keterangan, setKeterangan] = useState("");
  const [confidence, setConfidence] = useState<"high" | "medium" | "low">("low");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const win = window as unknown as WindowWithSpeech;
    const ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    setSpeechSupported(Boolean(ctor));
  }, []);

  useEffect(() => {
    if (!open) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
      setSpeechError(null);
      setSaveError(null);
    }
  }, [open]);

  // Auto-parse whenever rawText changes
  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseFinancialText(rawText, categories, goals, workspace.tipe);
  }, [rawText, categories, goals, workspace.tipe]);

  useEffect(() => {
    if (!parsed) return;
    setTarget(parsed.target);
    setTipe(parsed.tipe);
    setAmountStr(parsed.amount ? String(parsed.amount) : "");
    setCategoryId(parsed.categoryId ? String(parsed.categoryId) : "");
    setDetailId(parsed.detailId ? String(parsed.detailId) : "");
    setGoalId(parsed.goalId ? String(parsed.goalId) : "");
    setTanggal(parsed.tanggal);
    setKeterangan(parsed.keterangan);
    setConfidence(parsed.confidence);
    setSaveError(null);
  }, [parsed]);

  const activeCategories = categories.filter((c) => c.aktif);
  const matchingCategories = activeCategories.filter((c) => {
    if (tipe === "INCOME") return c.tipe === "INCOME";
    if (tipe === "SETORAN") return c.tipe === "EXPENSE" && c.perilaku === "SIMPANAN";
    return c.tipe === "EXPENSE" && c.perilaku === "PENGELUARAN";
  });
  const selectedCat = matchingCategories.find((c) => String(c.category_id) === categoryId);
  const activeDetails = (selectedCat?.details ?? []).filter((d) => d.aktif);
  const activeGoals = goals.filter((g) => g.status === "ACTIVE");

  function toggleListening() {
    setSpeechError(null);
    if (isListening && recognitionRef.current) {
      triggerHaptic(10);
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as WindowWithSpeech;
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechSupported(false);
      setSpeechError("Browser ini belum mendukung pengenalan suara. Gunakan mode Tempel Teks.");
      return;
    }

    const rec = new Ctor();
    rec.lang = "id-ID";
    rec.interimResults = true;
    rec.continuous = false;

    rec.onstart = () => {
      triggerHaptic(12);
      setIsListening(true);
    };
    rec.onresult = (ev) => {
      let combined = "";
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i][0].transcript;
      }
      setRawText(combined);
    };
    rec.onerror = (ev) => {
      setIsListening(false);
      if (ev.error === "not-allowed") {
        setSpeechError("Izin mikrofon ditolak browser. Aktifkan izin mikrofon atau gunakan Tempel Teks.");
      } else if (ev.error === "no-speech") {
        setSpeechError("Suara tidak terdeteksi. Coba ketuk mikrofon dan ucapkan dengan jelas.");
      } else {
        setSpeechError(`Pengenalan suara terhenti (${ev.error}). Coba lagi atau gunakan Tempel Teks.`);
      }
    };
    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
      setSpeechError("Gagal memulai mikrofon. Coba lagi.");
    }
  }

  async function handlePasteFromClipboard() {
    setSpeechError(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setSpeechError("Clipboard kosong. Salin teks notifikasi terlebih dahulu.");
        return;
      }
      triggerHaptic(10);
      setRawText(clip);
    } catch {
      setSpeechError("Browser memblokir akses clipboard otomatis. Tempel manual (Ctrl+V / tahan lama) di kotak teks.");
    }
  }

  async function handleDirectSave() {
    setSaveError(null);
    const numAmount = Number(amountStr);
    if (!numAmount || numAmount <= 0) {
      setSaveError("Nominal belum terdeteksi atau bernilai 0. Lengkapi nominal terlebih dahulu.");
      return;
    }

    setSaving(true);
    try {
      if (target === "GOAL_CONTRIBUTION") {
        if (!goalId) throw new Error("Pilih target tabungan tujuan terlebih dahulu.");
        const res = await fetch("/api/goals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "contribute",
            goal_id: Number(goalId),
            amount: numAmount,
            tanggal,
            keterangan: keterangan || "Setoran cepat",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal menyimpan setoran target.");

        triggerHaptic([12, 30, 12]);
        setRawText("");
        onClose();
        await onSaved(
          data.status === "COMPLETED"
            ? "Setoran tercatat dan target tabungan telah tercapai."
            : "Setoran target berhasil dicatat."
        );
      } else {
        if (!categoryId) throw new Error("Pilih kategori terlebih dahulu.");
        const res = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category_id: Number(categoryId),
            detail_id: detailId ? Number(detailId) : null,
            tipe,
            amount: numAmount,
            tanggal,
            keterangan: keterangan || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal menyimpan transaksi.");

        triggerHaptic([12, 30, 12]);
        setRawText("");
        onClose();
        await onSaved(
          data.transaction.status === "PENDING"
            ? "Pengajuan transaksi disimpan dan menunggu persetujuan admin."
            : "Transaksi berhasil dicatat langsung."
        );
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  function handleOpenFullForm() {
    const intent: ParsedFinancialIntent = {
      target: "TRANSACTION",
      tipe,
      amount: amountStr ? Number(amountStr) : null,
      categoryId: categoryId ? Number(categoryId) : null,
      detailId: detailId ? Number(detailId) : null,
      goalId: goalId ? Number(goalId) : null,
      tanggal,
      keterangan,
      confidence,
      rawText,
    };
    onClose();
    onEditInFullForm(intent);
  }

  const examples =
    inputMode === "voice"
      ? workspace.tipe === "PERSONAL"
        ? VOICE_EXAMPLES_PERSONAL
        : VOICE_EXAMPLES_ORG
      : workspace.tipe === "PERSONAL"
      ? PASTE_EXAMPLES_PERSONAL
      : PASTE_EXAMPLES_ORG;

  return (
    <SlideOverSheet
      open={open}
      onClose={onClose}
      maxWidth="md"
      title="Catat cepat"
      subtitle="Deteksi nominal, kategori, dan rincian otomatis dari suara atau teks"
      footer={
        rawText.trim() ? (
          <div className="flex flex-col sm:flex-row gap-2">
            {target === "TRANSACTION" && (
              <button
                type="button"
                onClick={handleOpenFullForm}
                className="sm:flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--ink-secondary)] transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Edit di form lengkap
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleDirectSave}
              className="sm:flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white text-xs font-semibold transition disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {saving ? "Menyimpan..." : "Simpan langsung"}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {/* Segmented Control with layoutId */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] relative">
          {(
            [
              { key: "voice", label: "Suara (Mic)", icon: <Mic className="w-3.5 h-3.5" /> },
              {
                key: "paste",
                label: "Tempel Teks",
                icon: <ClipboardPaste className="w-3.5 h-3.5" />,
              },
            ] as const
          ).map((tab) => {
            const active = inputMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setInputMode(tab.key);
                  setSpeechError(null);
                }}
                className={`relative z-10 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active ? "text-[var(--ink-primary)]" : "text-[var(--ink-secondary)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="voice-mode-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs -z-10"
                  />
                )}
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Mode 1: Voice Input */}
        {inputMode === "voice" && (
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 text-center space-y-4">
            {!speechSupported ? (
              <div className="space-y-3 py-2">
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Browser ini belum mendukung Web Speech API untuk rekam suara langsung.
                  Gunakan mode <strong>Tempel Teks</strong> untuk menempel notifikasi QRIS/bank
                  atau ketik cepat.
                </p>
                <button
                  type="button"
                  onClick={() => setInputMode("paste")}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Pindah ke Tempel Teks
                </button>
              </div>
            ) : (
              <>
                <div className="relative flex items-center justify-center py-3">
                  {/* Animated Pulse Rings while listening */}
                  {isListening && (
                    <>
                      <motion.span
                        initial={{ scale: 0.9, opacity: 0.55 }}
                        animate={{ scale: 1.75, opacity: 0 }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
                        className="absolute w-16 h-16 rounded-full bg-[var(--accent)]"
                      />
                      <motion.span
                        initial={{ scale: 0.9, opacity: 0.4 }}
                        animate={{ scale: 1.45, opacity: 0 }}
                        transition={{
                          duration: 1.4,
                          repeat: Infinity,
                          delay: 0.45,
                          ease: "easeOut",
                        }}
                        className="absolute w-16 h-16 rounded-full bg-[var(--accent)]"
                      />
                    </>
                  )}

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={toggleListening}
                    aria-label={isListening ? "Hentikan rekam suara" : "Mulai rekam suara"}
                    className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center text-white transition cursor-pointer ${
                      isListening
                        ? "bg-[var(--status-danger)]"
                        : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                    }`}
                  >
                    {isListening ? (
                      <MicOff className="w-6 h-6" />
                    ) : (
                      <Mic className="w-6 h-6" />
                    )}
                  </motion.button>
                </div>

                {/* 5-bar Voice Equalizer */}
                {isListening ? (
                  <div className="flex items-center justify-center gap-1 h-5">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <motion.span
                        key={idx}
                        animate={{ scaleY: [0.35, 1, 0.45, 0.9, 0.35] }}
                        transition={{
                          duration: 0.9,
                          repeat: Infinity,
                          delay: idx * 0.12,
                          ease: "easeInOut",
                        }}
                        className="w-1 h-5 rounded-full bg-[var(--accent)] origin-center"
                      />
                    ))}
                    <span className="ml-2 text-xs font-medium text-[var(--accent)]">
                      Mendengarkan (Bahasa Indonesia)...
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Ketuk mikrofon lalu ucapkan transaksi Anda secara natural
                  </p>
                )}

                {rawText && (
                  <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-left text-xs text-[var(--ink-primary)]">
                    <span className="block text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-0.5">
                      Transkrip suara
                    </span>
                    “{rawText}”
                  </div>
                )}
              </>
            )}

            {/* Tappable Quick Demo Phrases */}
            <div className="pt-2 border-t border-[var(--border-subtle)] text-left space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                Contoh frasa (ketuk untuk simulasi cepat):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {examples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setRawText(ex);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--accent)] text-[11px] text-[var(--ink-secondary)] text-left transition cursor-pointer"
                  >
                    “{ex}”
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Smart Paste */}
        {inputMode === "paste" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Tempel notifikasi QRIS / m-banking / chat
              </label>
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold hover:opacity-90 transition cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" /> Tempel dari Clipboard
              </button>
            </div>
            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Contoh: Pembayaran QRIS Rp35.000 di Warung Keputih berhasil"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
            />
            <div className="space-y-1.5">
              <div className="text-[11px] text-[var(--ink-muted)]">
                Coba contoh notifikasi:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {examples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setRawText(ex);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] hover:border-[var(--accent)] text-[11px] text-[var(--ink-secondary)] text-left transition cursor-pointer"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {speechError && (
          <div className="p-3 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{speechError}</span>
          </div>
        )}

        {/* Live Detection Preview Card */}
        <AnimatePresence>
          {rawText.trim() && (
            <motion.div
              key="detection-preview"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: "spring", stiffness: 360, damping: 30 }}
              className="rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)] p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    Hasil deteksi otomatis
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${
                      confidence === "high"
                        ? "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                        : confidence === "medium"
                        ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {confidence === "high"
                      ? "Akurat"
                      : confidence === "medium"
                      ? "Perlu cek"
                      : "Lengkapi"}
                  </span>
                </div>

                {/* Quick Target/Type Switch */}
                {workspace.tipe === "PERSONAL" && activeGoals.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTarget((t) =>
                        t === "TRANSACTION" ? "GOAL_CONTRIBUTION" : "TRANSACTION"
                      )
                    }
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {target === "GOAL_CONTRIBUTION"
                      ? "Ubah ke Transaksi"
                      : "Ubah ke Setor Target"}
                  </button>
                )}
              </div>

              {saveError && (
                <div className="p-2.5 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs">
                  {saveError}
                </div>
              )}

              {/* Detected Amount */}
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                  Nominal terdeteksi (dapat langsung dikoreksi)
                </label>
                <CurrencyInput
                  size="md"
                  value={amountStr}
                  onChange={setAmountStr}
                  placeholder="0"
                />
              </div>

              {target === "GOAL_CONTRIBUTION" ? (
                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-[var(--ink-muted)]">
                    Target tabungan tujuan
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4" />
                    </span>
                    <select
                      value={goalId}
                      onChange={(e) => setGoalId(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium"
                    >
                      <option value="">Pilih target tabungan</option>
                      {activeGoals.map((g) => (
                        <option key={g.goal_id} value={g.goal_id}>
                          {g.nama} ({Math.round(g.persen_progres)}%)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <>
                  {/* Type pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: "EXPENSE" as const, label: "Pengeluaran" },
                        { key: "INCOME" as const, label: "Pemasukan" },
                        ...(workspace.tipe === "PERSONAL"
                          ? [{ key: "SETORAN" as const, label: "Setoran" }]
                          : []),
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setTipe(opt.key);
                          setCategoryId("");
                          setDetailId("");
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          tipe === opt.key
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Category + Detail with Smart Icon */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                        Kategori
                      </label>
                      <div className="flex items-center gap-2">
                        <CategoryBadgeIcon
                          nama={selectedCat?.nama || ""}
                          tipe={tipe}
                          perilaku={selectedCat?.perilaku}
                          size="sm"
                        />
                        <select
                          value={categoryId}
                          onChange={(e) => {
                            setCategoryId(e.target.value);
                            setDetailId("");
                          }}
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium"
                        >
                          <option value="">Pilih kategori</option>
                          {matchingCategories.map((c) => (
                            <option key={c.category_id} value={c.category_id}>
                              {c.nama}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                        Rincian (opsional)
                      </label>
                      <select
                        value={detailId}
                        onChange={(e) => setDetailId(e.target.value)}
                        disabled={!categoryId || activeDetails.length === 0}
                        className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs disabled:bg-[var(--bg-subtle)] disabled:text-[var(--ink-muted)]"
                      >
                        <option value="">Tanpa rincian</option>
                        {activeDetails.map((d) => (
                          <option key={d.detail_id} value={d.detail_id}>
                            {d.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Date & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                    Keterangan
                  </label>
                  <input
                    type="text"
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SlideOverSheet>
  );
}
