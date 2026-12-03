"use client";

import { motion } from "framer-motion";
import type { ReportData, TransactionItem, WorkspaceInfo } from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { Sparkline } from "./ui/Sparkline";
import { cumulativeFlow } from "./ui/date-groups";

interface ReportsTabProps {
  workspace: WorkspaceInfo;
  report: ReportData | null;
  transactions?: TransactionItem[];
  privacyMode: boolean;
}

export function ReportsTab({
  workspace,
  report,
  transactions = [],
  privacyMode,
}: ReportsTabProps) {
  const blurCls = privacyMode ? "privacy-blur" : "";

  if (!report) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] animate-pulse"
            />
          ))}
        </div>
        <div className="h-56 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] animate-pulse" />
      </div>
    );
  }

  const cf = report.cashflow;
  const expenseRatio =
    cf.total_income > 0
      ? Math.round((cf.total_expense / cf.total_income) * 1000) / 10
      : 0;
  const totalSavedPersonal = cf.total_setoran + report.totalGoalContrib;
  const totalPiutangOrg = report.overdueIuran.reduce(
    (sum, item) => sum + item.nominal_tagihan,
    0
  );

  const maxMonthlyVal = Math.max(
    1,
    ...report.monthly.flatMap((m) => [
      m.total_pemasukan,
      m.total_pengeluaran,
      m.total_setoran,
    ])
  );

  // Category expense distribution for SVG donut (approved EXPENSE only)
  const expenseMap = new Map<string, number>();
  for (const t of transactions) {
    if (t.status === "APPROVED" && t.tipe === "EXPENSE") {
      expenseMap.set(t.nama_kategori, (expenseMap.get(t.nama_kategori) ?? 0) + t.amount);
    }
  }
  const sortedCategories = Array.from(expenseMap.entries())
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  const donutSlices =
    sortedCategories.length > 5
      ? [
          ...sortedCategories.slice(0, 4),
          {
            name: "Lainnya",
            amount: sortedCategories.slice(4).reduce((s, c) => s + c.amount, 0),
          },
        ]
      : sortedCategories;

  const donutTotal = donutSlices.reduce((s, c) => s + c.amount, 0);
  const donutPalette =
    workspace.tipe === "PERSONAL"
      ? ["#0F5132", "#0369A1", "#D97706", "#BE123C", "#64748B"]
      : ["#1E3A5F", "#0369A1", "#D97706", "#BE123C", "#64748B"];

  const donutRadius = 54;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let cumulativeShare = 0;
  const donutSegments = donutSlices.map((slice, idx) => {
    const share = donutTotal > 0 ? slice.amount / donutTotal : 0;
    const dash = share * donutCircumference;
    const offset = -cumulativeShare * donutCircumference;
    cumulativeShare += share;
    return {
      ...slice,
      share,
      pct: Math.round(share * 100),
      color: donutPalette[idx % donutPalette.length],
      dash,
      offset,
    };
  });

  const flowPoints = cumulativeFlow(transactions, 14);
  const hasTrendMovement =
    flowPoints.length >= 2 &&
    Math.min(...flowPoints.map((p) => p.net)) !== Math.max(...flowPoints.map((p) => p.net));

  return (
    <div className="space-y-6">
      {/* Stitch Top 4 Cashflow Metrics (2x2 mobile, 4-col desktop) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">Total Pemasukan</span>
          <span
            className={`font-mono text-base sm:text-xl font-bold text-[var(--status-positive)] tabular-nums truncate ${blurCls}`}
          >
            +{formatRupiah(cf.total_income)}
          </span>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">Total Pengeluaran</span>
          <span
            className={`font-mono text-base sm:text-xl font-bold text-[var(--ink-primary)] tabular-nums truncate ${blurCls}`}
          >
            -{formatRupiah(cf.total_expense)}
          </span>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">Total Setoran</span>
          <span
            className={`font-mono text-base sm:text-xl font-bold text-[var(--status-info)] tabular-nums truncate ${blurCls}`}
          >
            {formatRupiah(cf.total_setoran)}
          </span>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--accent)] text-white flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-medium text-white/80 truncate">
            Saldo Bersih ({cf.jumlah_transaksi_approved} Sah)
          </span>
          <span
            className={`font-mono text-base sm:text-xl font-bold text-white tabular-nums truncate ${blurCls}`}
          >
            {formatRupiah(cf.saldo_bersih)}
          </span>
        </div>
      </section>

      {/* Analytical KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-2">
          <div>
            <div className="text-xs text-[var(--ink-muted)] mb-1">
              Rasio pengeluaran / pemasukan
            </div>
            <div className="flex items-end justify-between gap-3">
              <div className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums">
                {cf.total_income > 0 ? `${expenseRatio}%` : "—"}
              </div>
              {hasTrendMovement && (
                <div className="flex flex-col items-end text-[var(--accent)]">
                  <Sparkline
                    values={flowPoints.map((p) => p.net)}
                    label="Tren arus kas 14 hari terakhir"
                    className="w-20 h-6"
                  />
                  <span className="text-[10px] text-[var(--ink-muted)] mt-0.5">Tren 14 hari</span>
                </div>
              )}
            </div>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            {expenseRatio > 80
              ? "Mendekati atau melampaui pemasukan"
              : cf.total_income > 0
              ? "Masih dalam proporsi sehat"
              : "Belum ada pemasukan tercatat"}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--ink-muted)] mb-1">
            Pengeluaran di atas rata-rata
          </div>
          <div className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums">
            {report.aboveAvgExpenses.length}{" "}
            <span className="text-sm font-normal text-[var(--ink-muted)]">transaksi</span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] mt-1">
            Melampaui rata-rata nominal keluar ruang kerja
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--ink-muted)] mb-1">
            {workspace.tipe === "PERSONAL"
              ? "Total dana tersisih (setoran + goals)"
              : "Total piutang iuran belum lunas"}
          </div>
          <div
            className={`text-2xl font-semibold tracking-tight tabular-nums ${blurCls} ${
              workspace.tipe === "PERSONAL"
                ? "text-[var(--accent)]"
                : totalPiutangOrg > 0
                ? "text-[var(--status-danger)]"
                : "text-[var(--status-positive)]"
            }`}
          >
            {formatRupiah(
              workspace.tipe === "PERSONAL" ? totalSavedPersonal : totalPiutangOrg
            )}
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] mt-1">
            {workspace.tipe === "PERSONAL"
              ? "Gabungan pocket simpanan & target jangka panjang"
              : `${report.overdueIuran.length} tagihan peserta masih terbuka`}
          </p>
        </div>
      </div>

      {/* Category Expense Distribution Donut */}
      {donutSegments.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="mb-5">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Distribusi pengeluaran
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Proporsi pengeluaran disetujui menurut kategori
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
            <div className="relative w-36 h-36 shrink-0">
              <svg
                viewBox="0 0 140 140"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="Diagram distribusi pengeluaran per kategori"
              >
                <circle
                  cx="70"
                  cy="70"
                  r={donutRadius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.name}
                    cx="70"
                    cy="70"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${Math.max(seg.dash - 2, 0)} ${donutCircumference}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                <span className="text-[10px] text-[var(--ink-muted)]">Total keluar</span>
                <span
                  className={`text-xs font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5 ${blurCls}`}
                >
                  {formatRupiah(donutTotal)}
                </span>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {donutSegments.map((seg) => (
                <div key={seg.name} className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="font-medium text-[var(--ink-primary)] truncate">
                      {seg.name}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0">
                      {seg.pct}%
                    </span>
                  </div>
                  <span
                    className={`font-semibold text-[var(--ink-primary)] tabular-nums shrink-0 ${blurCls}`}
                  >
                    {formatRupiah(seg.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Monthly Cashflow Horizontal Bars */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Arus kas per bulan
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Perbandingan transaksi disetujui dan selisih bersih tiap bulan
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--status-positive)]" /> Pemasukan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--status-danger)]" /> Pengeluaran
            </span>
            {workspace.tipe === "PERSONAL" && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[var(--status-info)]" /> Setoran
              </span>
            )}
          </div>
        </div>

        {report.monthly.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-default)]">
            Belum ada transaksi disetujui untuk dirangkum per bulan.
          </div>
        ) : (
          <div className="space-y-4">
            {report.monthly.map((m) => {
              const netMonth =
                m.total_pemasukan - m.total_pengeluaran - m.total_setoran;
              return (
                <div
                  key={m.bulan}
                  className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        {m.bulan}
                      </span>
                      <span className="text-[var(--ink-muted)] tabular-nums">
                        · {m.total_transaksi} transaksi
                      </span>
                    </div>
                    <span
                      className={`font-semibold tabular-nums ${blurCls} ${
                        netMonth >= 0
                          ? "text-[var(--status-positive)]"
                          : "text-[var(--status-danger)]"
                      }`}
                    >
                      Selisih {netMonth >= 0 ? "+" : "-"}
                      {formatRupiah(Math.abs(netMonth))}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs tabular-nums">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[var(--ink-secondary)]">
                        <span>Pemasukan</span>
                        <span className={`font-medium text-[var(--status-positive)] ${blurCls}`}>
                          {formatRupiah(m.total_pemasukan)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-[var(--status-positive)] origin-left"
                          style={{
                            width: `${Math.round((m.total_pemasukan / maxMonthlyVal) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[var(--ink-secondary)]">
                        <span>Pengeluaran</span>
                        <span className={`font-medium text-[var(--status-danger)] ${blurCls}`}>
                          {formatRupiah(m.total_pengeluaran)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-[var(--status-danger)] origin-left"
                          style={{
                            width: `${Math.round((m.total_pengeluaran / maxMonthlyVal) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>

                    {workspace.tipe === "PERSONAL" && m.total_setoran > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[var(--ink-secondary)]">
                          <span>Setoran simpanan</span>
                          <span className={`font-medium text-[var(--status-info)] ${blurCls}`}>
                            {formatRupiah(m.total_setoran)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: 1 }}
                            transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                            className="h-full rounded-full bg-[var(--status-info)] origin-left"
                            style={{
                              width: `${Math.round((m.total_setoran / maxMonthlyVal) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Secondary 2-Column Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status Breakdown */}
        <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Rekap status transaksi
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Sebaran jumlah dan nominal menurut siklus persetujuan
            </p>
          </div>
          {report.statusBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)]">
              Belum ada data transaksi.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl text-xs">
              {report.statusBreakdown.map((s) => (
                <div
                  key={s.status}
                  className="px-4 py-3 flex items-center justify-between gap-2 tabular-nums"
                >
                  <div>
                    <span className="font-medium text-[var(--ink-primary)]">{s.status}</span>
                    <span className="text-[var(--ink-muted)]">
                      {" "}
                      · {s.jumlah_transaksi} catatan
                    </span>
                  </div>
                  <span className={`font-semibold text-[var(--ink-primary)] ${blurCls}`}>
                    {formatRupiah(s.total_nominal)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Above Average Expenses */}
        <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Pengeluaran di atas rata-rata
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Transaksi pengeluaran yang melampaui rata-rata ruang kerja ini
            </p>
          </div>
          {report.aboveAvgExpenses.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)]">
              Tidak ada pengeluaran yang melampaui rata-rata.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl text-xs">
              {report.aboveAvgExpenses.map((e) => (
                <div
                  key={e.transaction_id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink-primary)] truncate">
                      {e.nama_kategori}
                    </div>
                    <div className="text-[var(--ink-muted)] truncate">
                      {formatDateID(e.tanggal)} · {e.keterangan || "-"}
                    </div>
                  </div>
                  <span
                    className={`font-semibold text-[var(--status-danger)] tabular-nums shrink-0 ${blurCls}`}
                  >
                    {formatRupiah(e.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Unused Active Categories */}
        <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Kategori aktif belum terpakai
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Kategori aktif yang belum memiliki satu pun catatan transaksi
            </p>
          </div>
          {report.unusedCategories.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)]">
              Seluruh kategori aktif sudah digunakan.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {report.unusedCategories.map((c) => (
                <span
                  key={c.category_id}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs font-medium text-[var(--ink-primary)]"
                >
                  {c.nama_kategori}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Overdue Iuran (Organisasi) */}
        {workspace.tipe === "ORGANISASI" && (
          <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                Tunggakan iuran aktif
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                Daftar peserta yang belum melunasi iuran berstatus berjalan
              </p>
            </div>
            {report.overdueIuran.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ink-muted)] rounded-xl bg-[var(--bg-canvas)]">
                Seluruh tagihan iuran telah dilunasi.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl text-xs">
                {report.overdueIuran.map((o, idx) => (
                  <div
                    key={idx}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--ink-primary)] truncate">
                        {o.nama_peserta}
                      </div>
                      <div className="text-[var(--ink-muted)] truncate">
                        {o.nama_iuran} · Tenggat {formatDateID(o.tenggat)}
                      </div>
                    </div>
                    <span
                      className={`font-semibold text-[var(--status-danger)] tabular-nums shrink-0 ${blurCls}`}
                    >
                      {formatRupiah(o.nominal_tagihan)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
