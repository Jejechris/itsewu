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
  Loader2,
  Cpu,
  Globe,
  Sparkles,
} from "lucide-react";
import type { CategoryItem, GoalItem, WorkspaceInfo } from "@/types/itsewu";
import { parseFinancialText, type ParsedFinancialIntent } from "@/lib/smart-parser";
import { decodeAudioTo16kMono, encodeWavBase64 } from "@/lib/audio-utils";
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

type SpeechEngine = "gemini" | "local-whisper" | "webspeech";

function cleanWhisperTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:musik|music|hening|silence|inaudible|applause)\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getPreferredAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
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
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [webSpeechAvailable, setWebSpeechAvailable] = useState(false);
  const [speechEngine, setSpeechEngine] = useState<SpeechEngine>("gemini");
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [aiRefining, setAiRefining] = useState(false);
  const [aiRefined, setAiRefined] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const switchingToFallbackRef = useRef(false);
  const aiSkipParseTextRef = useRef<string | null>(null);
  const lastTranscriptRef = useRef("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingAbortedRef = useRef(false);
  const workerRef = useRef<Worker | null>(null);
  const fileProgressRef = useRef<Record<string, number>>({});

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
    const hasWebSpeech = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasMicRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    setWebSpeechAvailable(hasWebSpeech);
    setSpeechSupported(hasMicRecorder || hasWebSpeech);

    if (hasMicRecorder) {
      setSpeechEngine(
        typeof navigator !== "undefined" && !navigator.onLine ? "local-whisper" : "gemini"
      );
    } else if (hasWebSpeech) {
      setSpeechEngine("webspeech");
    }
  }, []);

  function stopMediaTracks() {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }

  function ensureWhisperWorker(): Worker {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(new URL("../workers/whisper.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type: "progress"; status: string; file: string; progress: number | null }
        | { type: "ready" }
        | { type: "result"; text: string }
        | { type: "error"; message: string };

      if (msg.type === "progress") {
        if (msg.status === "progress" && msg.file && msg.progress !== null) {
          fileProgressRef.current[msg.file] = msg.progress;
          const values = Object.values(fileProgressRef.current);
          const avg = values.reduce((acc, v) => acc + v, 0) / values.length;
          setModelProgress(Math.min(99, Math.round(avg)));
        } else if (msg.status === "done" && msg.file) {
          fileProgressRef.current[msg.file] = 100;
        }
        return;
      }

      if (msg.type === "ready") {
        setModelProgress(null);
        return;
      }

      if (msg.type === "result") {
        setModelProgress(null);
        setIsTranscribing(false);
        const cleaned = cleanWhisperTranscript(msg.text);
        if (cleaned) {
          setRawText(cleaned);
          setSpeechError(null);
          void refineWithAI(cleaned);
        } else {
          setSpeechError("Suara tidak terdengar jelas. Coba ulangi lebih dekat ke mikrofon.");
        }
        return;
      }

      if (msg.type === "error") {
        setModelProgress(null);
        setIsTranscribing(false);
        setSpeechError(
          `AI Suara Lokal gagal memproses (${msg.message}). Pastikan terhubung internet saat unduh model pertama kali, atau gunakan Tempel Teks / dikte Win+H.`
        );
      }
    };

    worker.onerror = () => {
      setModelProgress(null);
      setIsTranscribing(false);
      setSpeechError("Terjadi kendala pada worker suara lokal. Coba lagi atau gunakan Tempel Teks.");
    };

    workerRef.current = worker;
    return worker;
  }

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      stopMediaTracks();
    };
  }, []);

  useEffect(() => {
    if (!open) {
      recordingAbortedRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaTracks();
      setIsListening(false);
      setIsTranscribing(false);
      setAiRefining(false);
      setAiRefined(false);
      setModelProgress(null);
      setSpeechNotice(null);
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
    if (aiSkipParseTextRef.current !== null && rawText === aiSkipParseTextRef.current) {
      aiSkipParseTextRef.current = null;
      return;
    }
    setAiRefined(false);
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
  }, [parsed, rawText]);

  const activeCategories = categories.filter((c) => c.aktif);
  const matchingCategories = activeCategories.filter((c) => {
    if (tipe === "INCOME") return c.tipe === "INCOME";
    if (tipe === "SETORAN") return c.tipe === "EXPENSE" && c.perilaku === "SIMPANAN";
    return c.tipe === "EXPENSE" && c.perilaku === "PENGELUARAN";
  });
  const selectedCat = matchingCategories.find((c) => String(c.category_id) === categoryId);
  const activeDetails = (selectedCat?.details ?? []).filter((d) => d.aktif);
  const activeGoals = goals.filter((g) => g.status === "ACTIVE");

  async function refineWithAI(textToParse: string) {
    const trimmed = textToParse.trim();
    if (!trimmed) return;
    setAiRefining(true);
    try {
      const res = await fetch("/api/ai-speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "parse-intent",
          rawText: trimmed,
          workspaceType: workspace.tipe,
          today: new Date().toISOString().slice(0, 10),
          categories: activeCategories.map((c) => ({
            category_id: c.category_id,
            nama: c.nama,
            tipe: c.tipe,
            perilaku: c.perilaku,
            details: (c.details ?? [])
              .filter((d) => d.aktif)
              .map((d) => ({ detail_id: d.detail_id, nama: d.nama })),
          })),
          goals: activeGoals.map((g) => ({ goal_id: g.goal_id, nama: g.nama })),
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        intent?: {
          cleanedText: string;
          target: "TRANSACTION" | "GOAL_CONTRIBUTION";
          tipe: "EXPENSE" | "INCOME" | "SETORAN";
          amount: number | null;
          categoryId: number | null;
          detailId: number | null;
          goalId: number | null;
          tanggal: string;
          keterangan: string;
        };
      };
      if (!data.ok || !data.intent) return;
      const it = data.intent;
      aiSkipParseTextRef.current = it.cleanedText;
      setRawText(it.cleanedText);
      setTarget(it.target);
      setTipe(it.tipe);
      setAmountStr(it.amount ? String(it.amount) : "");
      setCategoryId(it.categoryId ? String(it.categoryId) : "");
      setDetailId(it.detailId ? String(it.detailId) : "");
      setGoalId(it.goalId ? String(it.goalId) : "");
      setTanggal(it.tanggal);
      setKeterangan(it.keterangan);
      setConfidence(it.amount && (it.categoryId || it.goalId) ? "high" : "medium");
      setAiRefined(true);
    } catch {
      // Silent fallback to local smart-parser
    } finally {
      setAiRefining(false);
    }
  }

  async function startAudioRecording(targetEngine: "gemini" | "local-whisper") {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setIsListening(false);
      setSpeechError(
        "Akses mikrofon tidak tersedia (pastikan membuka lewat localhost / HTTPS). Gunakan Tempel Teks."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingAbortedRef.current = false;

      // Only warm up local Whisper model when running in offline local-whisper mode
      if (targetEngine === "local-whisper") {
        const worker = ensureWhisperWorker();
        worker.postMessage({ type: "load" });
      }

      const mimeType = getPreferredAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaTracks();
        setIsListening(false);

        if (recordingAbortedRef.current) return;

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 256) {
          setSpeechError("Rekaman terlalu singkat. Ketuk mikrofon lalu ucapkan kalimat dengan jelas.");
          return;
        }

        setIsTranscribing(true);
        try {
          const audioData = await decodeAudioTo16kMono(blob);

          if (targetEngine === "gemini") {
            try {
              const wavB64 = encodeWavBase64(audioData, 16000);
              const aiRes = await fetch("/api/ai-speech", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "transcribe-audio",
                  audioBase64: wavB64,
                  mimeType: "audio/wav",
                  workspaceType: workspace.tipe,
                  today: new Date().toISOString().slice(0, 10),
                  categories: activeCategories.map((c) => ({
                    category_id: c.category_id,
                    nama: c.nama,
                    tipe: c.tipe,
                    perilaku: c.perilaku,
                    details: (c.details ?? [])
                      .filter((d) => d.aktif)
                      .map((d) => ({ detail_id: d.detail_id, nama: d.nama })),
                  })),
                  goals: activeGoals.map((g) => ({ goal_id: g.goal_id, nama: g.nama })),
                }),
              });

              if (aiRes.ok) {
                const aiData = (await aiRes.json()) as {
                  ok?: boolean;
                  fallbackToLocal?: boolean;
                  transcript?: string;
                  intent?: {
                    cleanedText: string;
                    target: "TRANSACTION" | "GOAL_CONTRIBUTION";
                    tipe: "EXPENSE" | "INCOME" | "SETORAN";
                    amount: number | null;
                    categoryId: number | null;
                    detailId: number | null;
                    goalId: number | null;
                    tanggal: string;
                    keterangan: string;
                  };
                };

                if (aiData.ok && aiData.intent) {
                  setIsTranscribing(false);
                  const it = aiData.intent;
                  if (!it.cleanedText) {
                    setSpeechError(
                      "Suara tidak terdengar jelas. Coba ulangi lebih dekat ke mikrofon."
                    );
                    return;
                  }
                  aiSkipParseTextRef.current = it.cleanedText;
                  setRawText(it.cleanedText);
                  setTarget(it.target);
                  setTipe(it.tipe);
                  setAmountStr(it.amount ? String(it.amount) : "");
                  setCategoryId(it.categoryId ? String(it.categoryId) : "");
                  setDetailId(it.detailId ? String(it.detailId) : "");
                  setGoalId(it.goalId ? String(it.goalId) : "");
                  setTanggal(it.tanggal);
                  setKeterangan(it.keterangan);
                  setConfidence(it.amount && (it.categoryId || it.goalId) ? "high" : "medium");
                  setAiRefined(true);
                  setSpeechError(null);
                  return;
                }
              }
            } catch {
              // Fall back to local Whisper worker if Gemini is unreachable
            }

            setSpeechNotice(
              "Gemini sedang tidak terjangkau — beralih ke AI Suara Lokal (Whisper)..."
            );
          }

          const w = ensureWhisperWorker();
          w.postMessage({ type: "transcribe", audio: audioData }, [audioData.buffer]);
        } catch (err) {
          setIsTranscribing(false);
          setSpeechError(
            err instanceof Error
              ? err.message
              : "Gagal membaca audio rekaman. Coba lagi atau gunakan Tempel Teks."
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      triggerHaptic(12);
      setIsListening(true);
    } catch (err) {
      stopMediaTracks();
      setIsListening(false);
      const isDenied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      const isNotFound =
        err instanceof DOMException &&
        (err.name === "NotFoundError" || err.name === "DevicesNotFoundError");

      if (isDenied) {
        setSpeechError("Izin mikrofon ditolak browser. Aktifkan izin mikrofon atau gunakan Tempel Teks.");
      } else if (isNotFound) {
        setSpeechError("Mikrofon tidak ditemukan di perangkat ini. Gunakan mode Tempel Teks.");
      } else {
        setSpeechError("Gagal mengakses mikrofon. Coba lagi atau gunakan Tempel Teks.");
      }
    }
  }

  function toggleListening() {
    setSpeechError(null);
    setSpeechNotice(null);

    if (isTranscribing) return;

    if (isListening) {
      triggerHaptic(10);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
        return;
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        setIsListening(false);
        return;
      }
    }

    if (speechEngine === "gemini" || speechEngine === "local-whisper") {
      void startAudioRecording(speechEngine);
      return;
    }

    const win = window as unknown as WindowWithSpeech;
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechEngine("gemini");
      void startAudioRecording("gemini");
      return;
    }

    const rec = new Ctor();
    rec.lang = "id-ID";
    rec.interimResults = true;
    rec.continuous = false;
    switchingToFallbackRef.current = false;

    rec.onstart = () => {
      triggerHaptic(12);
      setIsListening(true);
    };
    rec.onresult = (ev) => {
      let combined = "";
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i][0].transcript;
      }
      lastTranscriptRef.current = combined;
      setRawText(combined);
    };
    rec.onerror = (ev) => {
      if (ev.error === "network" || ev.error === "service-not-allowed") {
        // Browser blocked or could not reach cloud Speech API: fall back to Gemini
        switchingToFallbackRef.current = true;
        recognitionRef.current = null;
        setSpeechEngine("gemini");
        setSpeechNotice(
          "Layanan suara browser tidak terjangkau — otomatis beralih ke AI Suara Gemini 3.5. Silakan langsung berbicara, lalu ketuk Stop."
        );
        void startAudioRecording("gemini");
        return;
      }

      setIsListening(false);
      if (ev.error === "not-allowed") {
        setSpeechError("Izin mikrofon ditolak browser. Aktifkan izin mikrofon atau gunakan Tempel Teks.");
      } else if (ev.error === "audio-capture") {
        setSpeechError("Mikrofon tidak terdeteksi. Periksa perangkat mikrofon atau gunakan Tempel Teks.");
      } else if (ev.error === "no-speech") {
        setSpeechError("Suara tidak terdeteksi. Coba ketuk mikrofon dan ucapkan dengan jelas.");
      } else {
        setSpeechError(`Pengenalan suara terhenti (${ev.error}). Coba lagi atau gunakan Tempel Teks.`);
      }
    };
    rec.onend = () => {
      if (!switchingToFallbackRef.current) {
        setIsListening(false);
        if (lastTranscriptRef.current.trim()) {
          void refineWithAI(lastTranscriptRef.current);
        }
      }
      switchingToFallbackRef.current = false;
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
                  Akses mikrofon tidak tersedia pada konteks browser ini.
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
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {(
                    [
                      {
                        key: "gemini" as const,
                        label: "Gemini 3.5",
                        icon: <Sparkles className="w-3 h-3" />,
                        show: true,
                      },
                      {
                        key: "local-whisper" as const,
                        label: "AI Lokal (Offline)",
                        icon: <Cpu className="w-3 h-3" />,
                        show: true,
                      },
                      {
                        key: "webspeech" as const,
                        label: "Browser",
                        icon: <Globe className="w-3 h-3" />,
                        show: webSpeechAvailable,
                      },
                    ] as const
                  )
                    .filter((opt) => opt.show)
                    .map((opt) => {
                      const active = speechEngine === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={isListening || isTranscribing}
                          onClick={() => {
                            setSpeechError(null);
                            setSpeechNotice(null);
                            setSpeechEngine(opt.key);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer disabled:opacity-60 ${
                            active
                              ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]"
                              : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--accent)]"
                          }`}
                        >
                          {opt.icon}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                </div>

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
                    disabled={isTranscribing}
                    onClick={toggleListening}
                    aria-label={isListening ? "Hentikan rekam suara" : "Mulai rekam suara"}
                    className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center text-white transition disabled:opacity-70 cursor-pointer ${
                      isListening
                        ? "bg-[var(--status-danger)]"
                        : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                    }`}
                  >
                    {isTranscribing ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : isListening ? (
                      <MicOff className="w-6 h-6" />
                    ) : (
                      <Mic className="w-6 h-6" />
                    )}
                  </motion.button>
                </div>

                {/* 5-bar Voice Equalizer / Status */}
                {isListening ? (
                  <div className="space-y-1">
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
                        {speechEngine === "webspeech"
                          ? "Mendengarkan (Bahasa Indonesia)..."
                          : "Merekam... ketuk Stop setelah selesai bicara"}
                      </span>
                    </div>
                  </div>
                ) : isTranscribing ? (
                  <div className="space-y-2 max-w-xs mx-auto">
                    <p className="text-xs font-medium text-[var(--accent)]">
                      {modelProgress !== null
                        ? `Menyiapkan model suara lokal (${modelProgress}%) — hanya sekali...`
                        : speechEngine === "gemini"
                        ? "Memproses suara dengan Gemini 3.5..."
                        : "Mengubah suara menjadi teks..."}
                    </p>
                    {modelProgress !== null && (
                      <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-200"
                          style={{ width: `${modelProgress}%` }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {speechEngine === "webspeech"
                      ? "Ketuk mikrofon lalu ucapkan transaksi Anda secara natural"
                      : "Ketuk mikrofon untuk merekam, ucapkan transaksi, lalu ketuk Stop"}
                  </p>
                )}

                {rawText && (
                  <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-left text-xs text-[var(--ink-primary)] space-y-1">
                    <span className="block text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                      Transkrip suara (dapat diedit langsung)
                    </span>
                    <textarea
                      rows={2}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      className="w-full bg-transparent text-xs text-[var(--ink-primary)] focus:outline-none resize-none"
                    />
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

        {speechNotice && !speechError && (
          <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-xs flex items-start gap-2">
            <Cpu className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{speechNotice}</span>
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
                <div className="flex items-center gap-2 flex-wrap">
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
                  {aiRefined && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Sparkles className="w-2.5 h-2.5" />
                      Gemini 3.5
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={aiRefining}
                    onClick={() => void refineWithAI(rawText)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--accent)] text-[11px] font-medium text-[var(--ink-secondary)] cursor-pointer disabled:opacity-50"
                  >
                    {aiRefining ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                    )}
                    {aiRefining ? "AI..." : "Rapikan AI"}
                  </button>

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
                        ? "Transaksi"
                        : "Setor Target"}
                    </button>
                  )}
                </div>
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
