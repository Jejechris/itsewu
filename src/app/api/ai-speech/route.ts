import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

interface CategoryPayload {
  category_id: number;
  nama: string;
  tipe: "INCOME" | "EXPENSE";
  perilaku: "PENGELUARAN" | "SIMPANAN";
  details?: Array<{ detail_id: number; nama: string }>;
}

interface GoalPayload {
  goal_id: number;
  nama: string;
}

interface ParsedAiIntent {
  cleanedText: string;
  target: "TRANSACTION" | "GOAL_CONTRIBUTION";
  tipe: "EXPENSE" | "INCOME" | "SETORAN";
  amount: number | null;
  categoryId: number | null;
  detailId: number | null;
  goalId: number | null;
  tanggal: string;
  keterangan: string;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function buildIntentRules(
  categories: CategoryPayload[],
  goals: GoalPayload[],
  workspaceType: "PERSONAL" | "ORGANISASI",
  today: string
): string {
  const catSummary = categories.map((c) => ({
    category_id: c.category_id,
    nama: c.nama,
    tipe: c.tipe,
    perilaku: c.perilaku,
    details: (c.details ?? []).map((d) => ({ detail_id: d.detail_id, nama: d.nama })),
  }));

  return [
    `Tipe workspace: ${workspaceType}. Tanggal hari ini: ${today}.`,
    `Daftar kategori aktif: ${JSON.stringify(catSummary)}`,
    `Daftar target tabungan aktif: ${JSON.stringify(goals)}`,
    "Format JSON wajib:",
    '- "cleanedText": string kalimat transaksi rapi dalam Bahasa Indonesia (jika audio hening/kosong/tidak terdengar ucapan manusia, isi "")',
    '- "target": "GOAL_CONTRIBUTION" hanya jika jelas setor/nabung ke salah satu target tabungan dan workspaceType="PERSONAL", selain itu "TRANSACTION"',
    '- "tipe": "INCOME" (pemasukan/gaji/sponsor/beasiswa/uang saku), "SETORAN" (tabungan/investasi/reksa dana), atau "EXPENSE"',
    '- "amount": number positif dalam Rupiah (misal "dua puluh lima ribu" -> 25000, "1,5 juta" -> 1500000) atau null jika tidak ada',
    '- "categoryId": number dari category_id yang paling cocok atau null',
    '- "detailId": number dari detail_id milik categoryId terpilih atau null',
    '- "goalId": number dari goal_id jika target="GOAL_CONTRIBUTION", atau null',
    `- "tanggal": format YYYY-MM-DD (default "${today}", jika disebut "kemarin" kurangi 1 hari)`,
    '- "keterangan": string deskripsi transaksi singkat & rapi',
  ].join("\n");
}

function validateIntent(
  obj: Record<string, unknown>,
  fallbackText: string,
  categories: CategoryPayload[],
  goals: GoalPayload[],
  workspaceType: "PERSONAL" | "ORGANISASI",
  today: string
): ParsedAiIntent {
  const target =
    workspaceType === "PERSONAL" && obj.target === "GOAL_CONTRIBUTION"
      ? "GOAL_CONTRIBUTION"
      : "TRANSACTION";

  const validCat = categories.find((c) => c.category_id === Number(obj.categoryId));
  const validDetail = validCat?.details?.find((d) => d.detail_id === Number(obj.detailId));
  const validGoal = goals.find((g) => g.goal_id === Number(obj.goalId));

  const rawTipe = obj.tipe;
  const tipe: "EXPENSE" | "INCOME" | "SETORAN" =
    rawTipe === "INCOME"
      ? "INCOME"
      : rawTipe === "SETORAN" && workspaceType === "PERSONAL"
      ? "SETORAN"
      : "EXPENSE";

  const numAmount = Number(obj.amount);
  const amount = Number.isFinite(numAmount) && numAmount > 0 ? Math.round(numAmount) : null;
  const tanggal =
    typeof obj.tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.tanggal)
      ? obj.tanggal
      : today;

  const cleanedRaw =
    typeof obj.cleanedText === "string" ? obj.cleanedText.trim() : fallbackText;
  const cleanedText = /^SILENT\b/i.test(cleanedRaw) ? "" : cleanedRaw;

  return {
    cleanedText,
    target,
    tipe,
    amount,
    categoryId: validCat ? validCat.category_id : null,
    detailId: validDetail ? validDetail.detail_id : null,
    goalId: validGoal ? validGoal.goal_id : null,
    tanggal,
    keterangan:
      typeof obj.keterangan === "string" && obj.keterangan.trim()
        ? obj.keterangan.trim()
        : cleanedText,
  };
}

async function callGemini(
  apiKey: string,
  model: string,
  parts: Array<Record<string, unknown>>
): Promise<{ ok: true; text: string } | { ok: false; status: number; reason: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 512,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      reason: errText || `Gemini API error ${res.status}`,
    };
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  return { ok: true, text };
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        ok: false,
        fallbackToLocal: true,
        reason: "GEMINI_API_KEY belum dikonfigurasi.",
      });
    }

    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

    const body = (await req.json()) as {
      action?: "transcribe-audio" | "parse-intent";
      audioBase64?: string;
      mimeType?: string;
      rawText?: string;
      workspaceType?: "PERSONAL" | "ORGANISASI";
      today?: string;
      categories?: CategoryPayload[];
      goals?: GoalPayload[];
    };

    const categories = Array.isArray(body.categories) ? body.categories : [];
    const goals = Array.isArray(body.goals) ? body.goals : [];
    const today =
      typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
        ? body.today
        : new Date().toISOString().slice(0, 10);
    const workspaceType = body.workspaceType === "ORGANISASI" ? "ORGANISASI" : "PERSONAL";

    if (body.action === "transcribe-audio") {
      if (!body.audioBase64) {
        return NextResponse.json({
          ok: false,
          fallbackToLocal: true,
          reason: "Audio kosong.",
        });
      }

      const audioMime = body.mimeType?.trim() || "audio/wav";
      const prompt = [
        "Kamu asisten pencatat keuangan ITSEWU. Dengarkan audio Bahasa Indonesia ini, transkrip persis ucapan pengguna ke `cleanedText`, lalu ekstrak detail transaksinya menjadi JSON VALID SAJA.",
        "Jika audio hanya hening, noise, atau tidak ada ucapan yang jelas, isi `cleanedText` dengan string kosong \"\".",
        buildIntentRules(categories, goals, workspaceType, today),
      ].join("\n");

      const gem = await callGemini(apiKey, model, [
        { text: prompt },
        { inlineData: { mimeType: audioMime, data: body.audioBase64 } },
      ]);

      if (!gem.ok) {
        return NextResponse.json({
          ok: false,
          fallbackToLocal: true,
          status: gem.status,
          reason: gem.reason,
        });
      }

      const obj = extractJsonObject(gem.text);
      if (!obj) {
        return NextResponse.json({
          ok: false,
          fallbackToLocal: true,
          reason: "Respons Gemini bukan JSON valid.",
        });
      }

      const intent = validateIntent(obj, "", categories, goals, workspaceType, today);
      return NextResponse.json({
        ok: true,
        model,
        transcript: intent.cleanedText,
        intent,
      });
    }

    if (body.action === "parse-intent") {
      const rawText = (body.rawText ?? "").trim();
      if (!rawText) {
        return NextResponse.json({ ok: false, reason: "Teks kosong." });
      }

      const prompt = [
        "Kamu asisten pencatat keuangan ITSEWU (Bahasa Indonesia). Rapikan typo dari transkrip suara/teks lalu ekstrak ke JSON VALID SAJA tanpa markdown.",
        buildIntentRules(categories, goals, workspaceType, today),
        `Teks input: ${JSON.stringify(rawText)}`,
      ].join("\n");

      const gem = await callGemini(apiKey, model, [{ text: prompt }]);
      if (!gem.ok) {
        return NextResponse.json({
          ok: false,
          reason: gem.reason,
        });
      }

      const obj = extractJsonObject(gem.text);
      if (!obj) {
        return NextResponse.json({ ok: false, reason: "Respons Gemini bukan JSON valid." });
      }

      const intent = validateIntent(obj, rawText, categories, goals, workspaceType, today);
      return NextResponse.json({ ok: true, model, intent });
    }

    return NextResponse.json({ error: "Action tidak valid." }, { status: 400 });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      fallbackToLocal: true,
      reason: err instanceof Error ? err.message : "Gemini endpoint gagal.",
    });
  }
}
