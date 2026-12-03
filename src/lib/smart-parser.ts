import type { CategoryItem, GoalItem } from "@/types/itsewu";

export interface ParsedFinancialIntent {
  target: "TRANSACTION" | "GOAL_CONTRIBUTION";
  tipe: "EXPENSE" | "INCOME" | "SETORAN";
  amount: number | null;
  categoryId: number | null;
  detailId: number | null;
  goalId: number | null;
  tanggal: string; // YYYY-MM-DD
  keterangan: string;
  confidence: "high" | "medium" | "low";
  rawText: string;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const DIGIT_WORDS: Record<string, number> = {
  nol: 0,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
};

function parseIndonesianWordsAmount(text: string): number | null {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.,]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Direct common phrases
  if (/\bsetengah\s+juta\b/.test(normalized)) return 500000;
  if (/\bsatu\s+setengah\s+juta\b/.test(normalized)) return 1500000;
  if (/\bdua\s+setengah\s+juta\b/.test(normalized)) return 2500000;
  if (/\btiga\s+setengah\s+juta\b/.test(normalized)) return 3500000;
  if (/\bsejuta\b/.test(normalized) && !/\bsejuta\s+\w+\s+ribu\b/.test(normalized)) {
    return 1000000;
  }

  const tokens = normalized.split(" ");
  let total = 0;
  let current = 0;
  let matchedAnyNumber = false;
  let hasMultiplier = false;

  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];

    if (w === "sejuta") {
      total += 1000000;
      matchedAnyNumber = true;
      hasMultiplier = true;
      continue;
    }
    if (w === "seribu") {
      total += 1000;
      matchedAnyNumber = true;
      hasMultiplier = true;
      continue;
    }
    if (w === "seratus") {
      current += 100;
      matchedAnyNumber = true;
      continue;
    }
    if (w === "setengah") {
      const next = tokens[i + 1];
      if (next === "juta") {
        total += 500000;
        matchedAnyNumber = true;
        hasMultiplier = true;
        i++;
      } else if (next === "ribu") {
        total += 500;
        matchedAnyNumber = true;
        hasMultiplier = true;
        i++;
      }
      continue;
    }
    if (w in DIGIT_WORDS) {
      current += DIGIT_WORDS[w];
      matchedAnyNumber = true;
      continue;
    }
    if (w === "belas" && current > 0 && current < 10) {
      current += 10;
      matchedAnyNumber = true;
      continue;
    }
    if (w === "puluh") {
      current = current === 0 ? 10 : current * 10;
      matchedAnyNumber = true;
      continue;
    }
    if (w === "ratus") {
      current = current === 0 ? 100 : current * 100;
      matchedAnyNumber = true;
      continue;
    }
    if (w === "ribu") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      matchedAnyNumber = true;
      hasMultiplier = true;
      continue;
    }
    if (w === "juta") {
      total += (current === 0 ? 1 : current) * 1000000;
      current = 0;
      matchedAnyNumber = true;
      hasMultiplier = true;
      continue;
    }

    // If we already finished a full multiplied phrase and hit a non-number word, stop accumulating
    if (matchedAnyNumber && hasMultiplier && current === 0) {
      break;
    }
  }

  const finalVal = total + current;
  if (matchedAnyNumber && hasMultiplier && finalVal >= 500) {
    return finalVal;
  }
  return null;
}

function extractAmount(raw: string): number | null {
  const lower = raw.toLowerCase();

  // 1. Decimal/numeric with juta/jt/ribu/rb/k suffix (e.g. "1,5 juta", "2.5jt", "35rb", "25k", "500 ratus ribu")
  const hundredThousandMatch = lower.match(/\b(\d+)\s*ratus\s*ribu\b/);
  if (hundredThousandMatch) {
    return Number(hundredThousandMatch[1]) * 100000;
  }

  const jutaMatch = lower.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:juta|jt)\b/);
  if (jutaMatch) {
    const num = Number(jutaMatch[1].replace(",", "."));
    if (Number.isFinite(num) && num > 0) return Math.round(num * 1_000_000);
  }

  const ribuMatch = lower.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|k)\b/);
  if (ribuMatch) {
    const num = Number(ribuMatch[1].replace(",", "."));
    if (Number.isFinite(num) && num > 0) return Math.round(num * 1_000);
  }

  // 2. Explicit Rp format (e.g. "Rp 35.000", "Rp35,000", "Rp150.000,00", "IDR 250.000")
  const rpMatch = lower.match(/(?:rp\.?|idr)\s*([\d.,]+)/);
  if (rpMatch) {
    const rawNum = rpMatch[1].replace(/[.,]\d{2}$/, ""); // strip trailing ,00 / .00 cents
    const digits = rawNum.replace(/[^\d]/g, "");
    const val = Number(digits);
    if (Number.isFinite(val) && val > 0) return val;
  }

  // 3. Formatted thousands without Rp (e.g. "150.000" or "2,500,000")
  const formattedMatch = lower.match(/\b(\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{2})?\b/);
  if (formattedMatch) {
    const val = Number(formattedMatch[1].replace(/[^\d]/g, ""));
    if (Number.isFinite(val) && val >= 500) return val;
  }

  // 4. Plain integer >= 1000 (avoid matching dates/years like 2026 unless clearly standalone)
  const plainMatches = [...lower.matchAll(/\b(\d{4,10})\b/g)];
  for (const m of plainMatches) {
    const val = Number(m[1]);
    if (val >= 1900 && val <= 2100) continue; // skip year numbers
    if (val >= 500) return val;
  }

  // 5. Indonesian spoken terbilang ("dua puluh lima ribu", "seratus lima puluh ribu", "setengah juta")
  return parseIndonesianWordsAmount(lower);
}

function detectDate(lower: string): string {
  const now = new Date();
  if (/\bkemarin\b/.test(lower)) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return toIsoDate(y);
  }
  return toIsoDate(now);
}

function cleanDescription(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

const SYNONYM_RULES: Array<{ pattern: RegExp; catKeywords: string[] }> = [
  {
    pattern: /\b(kopi|ngopi|nasi|bakso|ayam|mie|soto|makan|snack|minum|warung|kantin|sarapan|jajan|gofood|grabfood|shopeefood|katering)\b/,
    catKeywords: ["makan", "konsumsi"],
  },
  {
    pattern: /\b(bensin|pertalite|pertamax|ojol|ojek|gojek|grab|maxim|parkir|tol|kereta|bus|transport)\b/,
    catKeywords: ["transport", "transportasi"],
  },
  {
    pattern: /\b(nonton|bioskop|xxi|cgv|kafe|cafe|nongkrong|game|steam|spotify|netflix|hiburan)\b/,
    catKeywords: ["hiburan", "nongkrong"],
  },
  {
    pattern: /\b(reksa|tabung|nabung|simpanan|invest|saham|deposito)\b/,
    catKeywords: ["tabungan", "simpanan"],
  },
  {
    pattern: /\b(obat|apotek|dokter|klinik|vitamin|gym|sehat|kesehatan)\b/,
    catKeywords: ["kesehatan"],
  },
  {
    pattern: /\b(banner|spanduk|sound|dekor|dekorasi|perlengkapan|alat)\b/,
    catKeywords: ["perlengkapan", "dekorasi"],
  },
  {
    pattern: /\b(kamera|lensa|foto|video|publikasi|dokumentasi|desain)\b/,
    catKeywords: ["publikasi", "dokumentasi"],
  },
  {
    pattern: /\b(modul|buku|cetak|print|fotokopi|workshop|kuliah|akademik)\b/,
    catKeywords: ["akademik", "buku", "kuliah"],
  },
  {
    pattern: /\b(uang saku|beasiswa|gaji|bonus|sponsor|iuran|kas|transfer masuk)\b/,
    catKeywords: ["saku", "beasiswa", "sponsor", "iuran", "kas"],
  },
];

export function parseFinancialText(
  rawText: string,
  categories: CategoryItem[],
  goals: GoalItem[],
  workspaceType: "PERSONAL" | "ORGANISASI"
): ParsedFinancialIntent {
  const cleaned = cleanDescription(rawText);
  const lower = cleaned.toLowerCase();
  const amount = extractAmount(cleaned);
  const tanggal = detectDate(lower);

  const activeCategories = categories.filter((c) => c.aktif);
  const activeGoals = goals.filter((g) => g.status === "ACTIVE");

  // 1. Check Goal Contribution intent (PERSONAL only)
  if (workspaceType === "PERSONAL" && activeGoals.length > 0) {
    const hasGoalTrigger = /\b(goal|goals|target|cita-cita)\b/.test(lower);
    let matchedGoal: GoalItem | null = null;
    let bestScore = 0;

    for (const g of activeGoals) {
      const gLower = g.nama.toLowerCase();
      if (lower.includes(gLower)) {
        matchedGoal = g;
        bestScore = 10;
        break;
      }
      const gWords = gLower
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !["beli", "baru", "dana", "akhir"].includes(w));
      const hitCount = gWords.filter((w) => lower.includes(w)).length;
      if (hitCount > bestScore) {
        bestScore = hitCount;
        matchedGoal = g;
      }
    }

    const isSavingVerb = /\b(setor|nabung|tabung|sisih|kontribusi|target|goal)\b/.test(lower);
    if (matchedGoal && (hasGoalTrigger || (bestScore >= 1 && isSavingVerb))) {
      return {
        target: "GOAL_CONTRIBUTION",
        tipe: "SETORAN",
        amount,
        categoryId: null,
        detailId: null,
        goalId: matchedGoal.goal_id,
        tanggal,
        keterangan: cleaned,
        confidence: amount ? "high" : "medium",
        rawText,
      };
    }
  }

  // 2. Detect Transaction Type
  let tipe: "EXPENSE" | "INCOME" | "SETORAN" = "EXPENSE";
  const isIncomeKw =
    /\b(terima|masuk|pemasukan|gaji|uang saku|beasiswa|sponsor|transfer masuk|dapat|dibayar|refund|bonus)\b/.test(
      lower
    );
  const isSetoranKw =
    workspaceType === "PERSONAL" &&
    /\b(nabung|tabung|tabungan|setor|setoran|simpan|simpanan|reksa dana|reksadana|invest|investasi)\b/.test(
      lower
    );

  if (isSetoranKw) {
    tipe = "SETORAN";
  } else if (isIncomeKw) {
    tipe = "INCOME";
  } else {
    tipe = "EXPENSE";
  }

  // 3. Match active Details first (auto-resolves both detailId and parent categoryId)
  let categoryId: number | null = null;
  let detailId: number | null = null;

  for (const cat of activeCategories) {
    for (const det of cat.details) {
      if (!det.aktif) continue;
      const dLower = det.nama.toLowerCase();
      if (lower.includes(dLower)) {
        detailId = det.detail_id;
        categoryId = cat.category_id;
        // Align tipe with matched category
        if (cat.tipe === "INCOME") tipe = "INCOME";
        else if (cat.perilaku === "SIMPANAN" && workspaceType === "PERSONAL") tipe = "SETORAN";
        else tipe = "EXPENSE";
        break;
      }
    }
    if (detailId) break;
  }

  // 4. If no detail matched, match category name directly
  const filterByTipe = (cats: CategoryItem[], t: "EXPENSE" | "INCOME" | "SETORAN") =>
    cats.filter((c) => {
      if (t === "INCOME") return c.tipe === "INCOME";
      if (t === "SETORAN") return c.tipe === "EXPENSE" && c.perilaku === "SIMPANAN";
      return c.tipe === "EXPENSE" && c.perilaku === "PENGELUARAN";
    });

  if (!categoryId) {
    const candidates = filterByTipe(activeCategories, tipe);
    for (const cat of candidates) {
      const cLower = cat.nama.toLowerCase();
      if (lower.includes(cLower)) {
        categoryId = cat.category_id;
        break;
      }
      const words = cLower.split(/[\s&/]+/).filter((w) => w.length >= 4);
      if (words.some((w) => lower.includes(w))) {
        categoryId = cat.category_id;
        break;
      }
    }
  }

  // 5. Fallback synonym matching
  if (!categoryId) {
    const candidates = filterByTipe(activeCategories, tipe);
    for (const rule of SYNONYM_RULES) {
      if (rule.pattern.test(lower)) {
        const hit = candidates.find((c) =>
          rule.catKeywords.some((kw) => c.nama.toLowerCase().includes(kw))
        );
        if (hit) {
          categoryId = hit.category_id;
          break;
        }
      }
    }
  }

  // 6. Fallback default for SETORAN or INCOME if only 1 matching category exists
  if (!categoryId) {
    const candidates = filterByTipe(activeCategories, tipe);
    if (candidates.length === 1) {
      categoryId = candidates[0].category_id;
    }
  }

  const confidence: "high" | "medium" | "low" =
    amount && categoryId ? "high" : amount || categoryId ? "medium" : "low";

  return {
    target: "TRANSACTION",
    tipe,
    amount,
    categoryId,
    detailId,
    goalId: null,
    tanggal,
    keterangan: cleaned,
    confidence,
    rawText,
  };
}
