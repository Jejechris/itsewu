"use client";

import {
  Utensils,
  Car,
  Film,
  PiggyBank,
  HeartPulse,
  Package,
  BookOpen,
  Camera,
  Wallet,
  ArrowDownLeft,
  Tag,
} from "lucide-react";

interface CategoryBadgeIconProps {
  nama: string;
  tipe?: "INCOME" | "EXPENSE" | "SETORAN" | string;
  perilaku?: "PENGELUARAN" | "SIMPANAN" | string;
  size?: "sm" | "md";
}

export function CategoryBadgeIcon({
  nama,
  tipe,
  perilaku,
  size = "md",
}: CategoryBadgeIconProps) {
  const lower = nama.toLowerCase();
  const boxCls = size === "sm" ? "w-7 h-7 rounded-lg" : "w-9 h-9 rounded-xl";
  const iconCls = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";

  let Icon = Tag;
  let colorCls = "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]";

  if (/(makan|konsumsi|jajan|kopi|kuliner|warung|snack|minum|kantin)/.test(lower)) {
    Icon = Utensils;
    colorCls = "bg-amber-50 text-amber-700";
  } else if (/(transport|bensin|ojek|ojol|parkir|kereta|motor|mobil)/.test(lower)) {
    Icon = Car;
    colorCls = "bg-sky-50 text-sky-700";
  } else if (/(hiburan|nongkrong|bioskop|kafe|game|liburan|wisata)/.test(lower)) {
    Icon = Film;
    colorCls = "bg-rose-50 text-rose-700";
  } else if (
    perilaku === "SIMPANAN" ||
    tipe === "SETORAN" ||
    /(tabungan|simpanan|investasi|reksa|saham|emas)/.test(lower)
  ) {
    Icon = PiggyBank;
    colorCls = "bg-sky-50 text-[#0369A1]";
  } else if (/(kesehatan|obat|dokter|gym|olahraga|klinik|apotek)/.test(lower)) {
    Icon = HeartPulse;
    colorCls = "bg-rose-50 text-rose-700";
  } else if (/(buku|kuliah|akademik|modul|pendidikan|workshop|seminar)/.test(lower)) {
    Icon = BookOpen;
    colorCls = "bg-slate-100 text-slate-700";
  } else if (/(perlengkapan|dekorasi|alat|banner|sound|logistik)/.test(lower)) {
    Icon = Package;
    colorCls = "bg-slate-100 text-slate-700";
  } else if (/(publikasi|dokumentasi|media|kamera|desain|foto|video)/.test(lower)) {
    Icon = Camera;
    colorCls = "bg-stone-100 text-stone-700";
  } else if (
    tipe === "INCOME" ||
    /(gaji|saku|beasiswa|sponsor|iuran|kas|pemasukan|pendapatan)/.test(lower)
  ) {
    Icon = Wallet;
    colorCls = "bg-emerald-50 text-emerald-700";
  } else if (tipe === "INCOME") {
    Icon = ArrowDownLeft;
    colorCls = "bg-emerald-50 text-emerald-700";
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 ${boxCls} ${colorCls}`}
    >
      <Icon className={iconCls} />
    </span>
  );
}
