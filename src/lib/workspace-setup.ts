export type WorkspaceKind = "PERSONAL" | "ORGANISASI";
export interface StarterCategory {
  nama: string;
  tipe: "INCOME" | "EXPENSE";
  perilaku: "PENGELUARAN" | "SIMPANAN";
  details: string[];
}
export function starterCategories(tipe: WorkspaceKind, iuran: boolean): StarterCategory[] {
  if (tipe === "PERSONAL") return [
    { nama: "Makan", tipe: "EXPENSE", perilaku: "PENGELUARAN", details: ["Kantin", "Belanja makanan"] },
    { nama: "Transportasi", tipe: "EXPENSE", perilaku: "PENGELUARAN", details: ["Ojek online", "Bensin"] },
    { nama: "Tabungan", tipe: "EXPENSE", perilaku: "SIMPANAN", details: [] },
    { nama: "Pemasukan", tipe: "INCOME", perilaku: "PENGELUARAN", details: ["Uang saku", "Penghasilan"] },
  ];
  return [
    { nama: "Konsumsi", tipe: "EXPENSE", perilaku: "PENGELUARAN", details: ["Makanan", "Minuman"] },
    { nama: "Perlengkapan", tipe: "EXPENSE", perilaku: "PENGELUARAN", details: [] },
    { nama: "Pemasukan", tipe: "INCOME", perilaku: "PENGELUARAN", details: ["Sponsor", "Donasi"] },
    ...(iuran ? [{ nama: "Iuran anggota", tipe: "INCOME" as const, perilaku: "PENGELUARAN" as const, details: [] }] : []),
  ];
}
export function workspaceSetup(body: Record<string, unknown>) {
  const tipe = body.tipe ?? "ORGANISASI";
  if (tipe !== "PERSONAL" && tipe !== "ORGANISASI") throw new Error("Pilih jenis workspace yang valid.");
  const nama = typeof body.nama === "string" ? body.nama.trim() : "";
  if (!nama || nama.length > 100) throw new Error("Nama workspace wajib diisi, maksimal 100 karakter.");
  if (tipe === "ORGANISASI" && body.mode_anggota !== undefined && !["LIHAT", "AJUKAN"].includes(String(body.mode_anggota))) throw new Error("Mode anggota tidak valid.");
  return {
    nama, tipe: tipe as WorkspaceKind, mode: tipe === "PERSONAL" ? null : (body.mode_anggota ?? "AJUKAN"),
    iuran: tipe === "ORGANISASI" && body.iuran_aktif === true,
    starters: body.starter_categories === true,
    onboarding: body.onboarding === true,
  };
}
