"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, GraduationCap, X } from "lucide-react";
import type { WorkspaceInfo } from "@/types/itsewu";
import type { TourTabKey } from "./SqlTourOverlay";

export function GettingStartedTutorial({ open, workspace, onNavigate, onDone }: {
  open: boolean; workspace: WorkspaceInfo; onNavigate: (tab: TourTabKey) => void; onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const navigate = useRef(onNavigate); navigate.current = onNavigate;
  const org = workspace.tipe === "ORGANISASI";
  const steps: { title: string; text: string; tab: TourTabKey }[] = [
    { title: "Selamat datang di workspace kamu", text: "Ini ruang keuangan yang baru kamu buat. Saldo dimulai dari nol. Gunakan pemilih workspace di header untuk berganti ruang kerja.", tab: "overview" },
    { title: "Mulai dari satu transaksi", text: "Klik Catat transaksi untuk menyimpan pemasukan atau pengeluaran. Pilih kategori, nominal, tanggal, dan keterangan. Bisa juga memakai Suara atau Tempel Teks.", tab: "transactions" },
    { title: org ? "Atur anggaran kegiatan" : "Beri batas untuk setiap pocket", text: "Buat anggaran untuk kategori pengeluaran. Setelah tersedia dua pocket, Geser Batas memindahkan limit tanpa mengubah total anggaran.", tab: "budgets" },
    { title: org ? "Tagih dan lunasi iuran anggota" : "Bangun target tabungan", text: org ? "Buat iuran, pilih peserta dan nominal. Tandai Lunas mencatat pemasukan sekaligus memperbarui tagihan." : "Buat target dan tambahkan setoran. Progres tabungan akan mengikuti dana yang benar-benar dicatat.", tab: "special" },
    { title: org ? "Kelola anggota dan persetujuan" : "Rapikan kategori milikmu", text: org ? "Tambahkan akun anggota yang sudah terdaftar. Mode AJUKAN membuat transaksi anggota menunggu persetujuan admin di menu Transaksi." : "Tambahkan atau ubah kategori dan rincian sesuai kebutuhan. Kategori yang sudah dipakai bisa dinonaktifkan.", tab: "master" },
    { title: "Lihat hasilnya di laporan", text: "Laporan merangkum arus kas dan transaksi. Tombol SQL memperlihatkan query, sedangkan Simulasi menjalankan demo terpandu. Kamu bisa membuka Panduan lagi kapan saja.", tab: "reports" },
  ];
  useEffect(() => { if (open) setIndex(0); }, [open]);
  useEffect(() => {
    if (!open) return;
    navigate.current(steps[index].tab);
    let target: HTMLElement | null = null;
    const timer = setTimeout(() => {
      target = document.querySelector(`[data-tutorial="${steps[index].tab}"]`);
      target?.setAttribute("data-tour-active", "true");
      target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 400);
    return () => { clearTimeout(timer); target?.removeAttribute("data-tour-active"); };
  }, [open, index]);
  if (!open) return null;
  return <aside aria-label="Panduan awal ITSEWU" className="fixed z-[85] bottom-4 right-4 w-[min(92vw,380px)] rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
    <div className="flex items-center justify-between px-5 py-3 bg-[var(--accent)] text-white">
      <span className="inline-flex items-center gap-2 text-sm font-semibold"><GraduationCap className="w-5 h-5" /> Kenali ITSEWU</span>
      <button type="button" onClick={onDone} aria-label="Tutup panduan"><X className="w-4 h-4" /></button>
    </div>
    <div className="p-5 space-y-4" aria-live="polite">
      <p className="text-xs text-[var(--ink-muted)]">Langkah {index + 1} dari {steps.length} · {workspace.nama}</p>
      <h2 className="font-semibold text-[var(--ink-primary)]">{steps[index].title}</h2>
      <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{steps[index].text}</p>
      <div className="flex gap-1">{steps.map((s,i) => <span key={s.title} className={`h-1 rounded-full flex-1 ${i <= index ? "bg-[var(--accent)]" : "bg-[var(--bg-subtle)]"}`} />)}</div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onDone} className="text-xs text-[var(--ink-muted)]">Lewati tutorial</button>
        <div className="flex items-center gap-2">
          <button type="button" disabled={index === 0} onClick={() => setIndex(index-1)} aria-label="Sebelumnya" className="p-2 disabled:opacity-30"><ArrowLeft className="w-4 h-4" /></button>
          <button type="button" onClick={() => index === steps.length-1 ? onDone() : setIndex(index+1)} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white">
            {index === steps.length-1 ? "Mulai mencatat" : "Berikutnya"}{index === steps.length-1 ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  </aside>;
}
