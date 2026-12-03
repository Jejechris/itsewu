import type { TransactionItem } from "@/types/itsewu";
import { formatDateID } from "@/lib/format";

/** Local YYYY-MM-DD key, consistent with how formatDateID renders the same value. */
export function localDateKey(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function dayLabel(key: string): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (key === localDateKey(today.toISOString())) return "Hari ini";
  if (key === localDateKey(yesterday.toISOString())) return "Kemarin";
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

export interface DayGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/** Groups items by day, keeping the incoming order (newest first stays newest first). */
export function groupByDay<T extends { tanggal: string }>(items: T[]): DayGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = localDateKey(item.tanggal);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  return Array.from(map.entries()).map(([key, groupItems]) => ({
    key,
    label: dayLabel(key),
    items: groupItems,
  }));
}

/** Net of approved transactions only: income minus expense minus savings deposits. */
export function dailyNet(items: TransactionItem[]): number {
  return items.reduce((sum, t) => {
    if (t.status !== "APPROVED") return sum;
    return t.tipe === "INCOME" ? sum + t.amount : sum - t.amount;
  }, 0);
}

export { formatDateID };

export interface SparkPoint {
  key: string;
  net: number;
}

/** Cumulative net flow for the last `days` days ending today (approved only). */
export function cumulativeFlow(items: TransactionItem[], days = 14): SparkPoint[] {
  const perDay = new Map<string, number>();
  for (const t of items) {
    if (t.status !== "APPROVED") continue;
    const key = localDateKey(t.tanggal);
    const delta = t.tipe === "INCOME" ? t.amount : -t.amount;
    perDay.set(key, (perDay.get(key) ?? 0) + delta);
  }
  const points: SparkPoint[] = [];
  let running = 0;
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = localDateKey(d.toISOString());
    running += perDay.get(key) ?? 0;
    points.push({ key, net: running });
  }
  return points;
}
