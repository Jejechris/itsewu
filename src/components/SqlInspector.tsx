"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ListOrdered,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import type { SqlLogItem, WorkspaceInfo } from "@/types/itsewu";
import { SlideOverSheet } from "./ui/SlideOverSheet";

interface SqlInspectorProps {
  open: boolean;
  logs: SqlLogItem[];
  workspace?: WorkspaceInfo | null;
  onClose: () => void;
  onRefresh: () => void;
  onClear: () => void;
  onDatabaseMutated?: () => Promise<void>;
}

type InspectorTab = "flow" | "console" | "logs";
type LogFilter = "all" | "tx" | "error";

interface StatementResult {
  command: string;
  rowCount: number | null;
  fields: string[];
  rows: Record<string, unknown>[];
}

interface ConsoleResultState {
  ok: boolean;
  durationMs?: number;
  mutated?: boolean;
  statements?: StatementResult[];
  error?: string;
  rawError?: string;
  code?: string | null;
  constraint?: string | null;
  detail?: string | null;
}

interface FlowStepDef {
  id: string;
  stepNumber: number;
  phase: string;
  title: string;
  explanation: string;
  expectError?: boolean;
  sql: string;
}

const FLOW_STEPS: FlowStepDef[] = [
  {
    id: "login",
    stepNumber: 1,
    phase: "Autentikasi",
    title: "Login & Cek Akun (Case-Insensitive)",
    explanation:
      "Saat user mengetik email (meski huruf kapital), PostgreSQL mencocokkannya lewat index unik uq_users_email_lower (LOWER(email)) lalu aplikasi membuat cookie sesi HMAC.",
    sql: `SELECT user_id, nama, email, created_at
FROM users
WHERE LOWER(email) = LOWER('SENNA@ITS.AC.ID');`,
  },
  {
    id: "workspaces",
    stepNumber: 2,
    phase: "Unified Workspace",
    title: "Muat Daftar Workspace & Peran (M:N)",
    explanation:
      "Satu skema menampung workspace PERSONAL dan ORGANISASI. Query JOIN ini mengambil semua ruang kerja milik Jesen beserta perannya (ADMIN / MEMBER).",
    sql: `SELECT w.workspace_id, w.nama, w.tipe, w.mode_anggota, w.iuran_aktif, wm.role
FROM workspaces w
JOIN workspace_members wm ON wm.workspace_id = w.workspace_id
JOIN users u              ON u.user_id = wm.user_id
WHERE LOWER(u.email) = 'senna@its.ac.id'
ORDER BY w.workspace_id;`,
  },
  {
    id: "cashflow-view",
    stepNumber: 3,
    phase: "3NF & VIEW",
    title: "Hitung Saldo Bersih Real-Time via VIEW",
    explanation:
      "Saldo tidak disimpan sebagai kolom statis agar bebas anomali update (murni 3NF), melainkan dihitung langsung dari transaksi APPROVED lewat VIEW v_cashflow_workspace.",
    sql: `SELECT workspace_id, nama_workspace, tipe_workspace,
       total_income, total_expense, total_setoran, saldo_bersih, jumlah_transaksi_approved
FROM v_cashflow_workspace
ORDER BY workspace_id;`,
  },
  {
    id: "insert-tx",
    stepNumber: 4,
    phase: "Catat + Composite FK",
    title: "Catat Transaksi Baru (UI Beranda Berubah)",
    explanation:
      "Menyisipkan pengeluaran Rp25.000 pada kategori Makan (Kantin ITS). Composite FK (category_id, detail_id) menjamin rincian cocok dengan kategorinya, lalu UI otomatis ter-update.",
    sql: `INSERT INTO transactions (
  category_id, detail_id, tipe, amount, tanggal, keterangan,
  status, created_by, approved_by, approved_at
)
SELECT
  c.category_id, d.detail_id, 'EXPENSE', 25000.00, CURRENT_DATE,
  '[Simulasi Flow] Beli kopi Kantin ITS', 'APPROVED', u.user_id, u.user_id, NOW()
FROM workspaces w
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Makan'
JOIN details d    ON d.category_id = c.category_id AND d.nama = 'Kantin ITS'
JOIN users u      ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen'
RETURNING transaction_id, tipe, amount, tanggal, keterangan, status;`,
  },
  {
    id: "shift-limit",
    stepNumber: 5,
    phase: "Transaksi ACID",
    title: "Geser Limit Pocket Atomik (BEGIN ... COMMIT)",
    explanation:
      "Memindahkan Rp50.000 dari Transportasi ke Hiburan & Nongkrong dalam satu blok ACID. Kedua UPDATE berhasil bersama atau gagal bersama, lalu statusnya terbaca di v_status_budget.",
    sql: `BEGIN;
  UPDATE budgets b
  SET limit_amount = limit_amount - 50000
  FROM categories c JOIN workspaces w ON w.workspace_id = c.workspace_id
  WHERE b.category_id = c.category_id
    AND w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Transportasi';

  UPDATE budgets b
  SET limit_amount = limit_amount + 50000
  FROM categories c JOIN workspaces w ON w.workspace_id = c.workspace_id
  WHERE b.category_id = c.category_id
    AND w.nama = 'Keuangan Pribadi Jesen' AND c.nama = 'Hiburan & Nongkrong';
COMMIT;

SELECT nama_kategori, perilaku, limit_amount, realisasi, sisa_limit, status_anggaran
FROM v_status_budget
WHERE nama_workspace = 'Keuangan Pribadi Jesen'
ORDER BY budget_id;`,
  },
  {
    id: "org-approval",
    stepNumber: 6,
    phase: "Mode Organisasi",
    title: "Pengajuan Member (PENDING) → Approval Admin",
    explanation:
      "Di Panitia Acara Schematics, member Rafie mengajukan pengeluaran (PENDING) lalu Admin Jesen menyetujuinya (APPROVED) dengan jejak audit created_by & approved_by.",
    sql: `WITH pengajuan AS (
  INSERT INTO transactions (
    category_id, detail_id, tipe, amount, tanggal, keterangan,
    status, created_by, approved_by, approved_at
  )
  SELECT c.category_id, d.detail_id, 'EXPENSE', 75000.00, CURRENT_DATE,
         '[Simulasi Flow] Pengajuan snack rapat', 'PENDING', u.user_id, NULL, NULL
  FROM workspaces w
  JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Konsumsi'
  JOIN details d    ON d.category_id = c.category_id AND d.nama = 'Snack Peserta'
  JOIN users u      ON LOWER(u.email) = 'rafie@its.ac.id'
  WHERE w.nama = 'Panitia Acara Schematics'
  RETURNING transaction_id
)
UPDATE transactions t
SET status      = 'APPROVED',
    approved_by = (SELECT user_id FROM users WHERE LOWER(email) = 'senna@its.ac.id'),
    approved_at = NOW()
FROM pengajuan p
WHERE t.transaction_id = p.transaction_id
RETURNING t.transaction_id, t.status, t.created_by, t.approved_by, t.keterangan;`,
  },
  {
    id: "iuran-lunas",
    stepNumber: 7,
    phase: "Relasi 1:1 Iuran",
    title: "Pelunasan Iuran Atomik (Auto-Catat Kas)",
    explanation:
      "Melunasi tagihan Nadia pada Iuran Kas Panitia Nov 2026: sistem membuat transaksi INCOME APPROVED dan menautkannya 1:1 (UNIQUE) ke iuran_shares.transaction_id secara atomik.",
    sql: `BEGIN;
  WITH trx_lunas AS (
    INSERT INTO transactions (
      category_id, detail_id, tipe, amount, tanggal, keterangan,
      status, created_by, approved_by, approved_at
    )
    SELECT i.category_id, NULL, 'INCOME', i.amount_per_member, CURRENT_DATE,
           '[Simulasi Flow] Pelunasan ' || i.nama || ' - ' || u_p.nama,
           'APPROVED', u_a.user_id, u_a.user_id, NOW()
    FROM iuran i
    JOIN users u_a ON LOWER(u_a.email) = 'senna@its.ac.id'
    JOIN users u_p ON LOWER(u_p.email) = 'nadia@its.ac.id'
    JOIN iuran_shares ishare ON ishare.iuran_id = i.iuran_id AND ishare.user_id = u_p.user_id
    WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
      AND ishare.status = 'BELUM'
    RETURNING transaction_id
  )
  UPDATE iuran_shares ishare
  SET status = 'LUNAS',
      transaction_id = (SELECT transaction_id FROM trx_lunas)
  FROM iuran i, users u
  WHERE ishare.iuran_id = i.iuran_id
    AND ishare.user_id = u.user_id
    AND i.nama = 'Iuran Kas Panitia Nov 2026'
    AND LOWER(u.email) = 'nadia@its.ac.id'
    AND ishare.status = 'BELUM'
    AND EXISTS (SELECT 1 FROM trx_lunas);
COMMIT;

SELECT i.nama AS nama_iuran, u.nama AS peserta, ishare.status, ishare.transaction_id
FROM iuran_shares ishare
JOIN iuran i ON i.iuran_id = ishare.iuran_id
JOIN users u ON u.user_id = ishare.user_id
WHERE i.nama = 'Iuran Kas Panitia Nov 2026'
  AND LOWER(u.email) = 'nadia@its.ac.id';`,
  },
  {
    id: "negative-test",
    stepNumber: 8,
    phase: "Uji Constraint",
    title: "Negative Test: Tolak Nominal Negatif",
    explanation:
      "Membuktikan integritas basis data: bila disuntik nominal ilegal (-50.000), PostgreSQL otomatis menolak dengan CHECK constraint chk_transactions_amount_pos (SQLSTATE 23514).",
    expectError: true,
    sql: `INSERT INTO transactions (
  category_id, detail_id, tipe, amount, tanggal, keterangan,
  status, created_by, approved_by, approved_at
)
SELECT c.category_id, NULL, 'EXPENSE', -50000.00, CURRENT_DATE,
       'Nominal negatif harus ditolak constraint', 'APPROVED', u.user_id, u.user_id, NOW()
FROM workspaces w
JOIN categories c ON c.workspace_id = w.workspace_id AND c.nama = 'Makan'
JOIN users u      ON LOWER(u.email) = 'senna@its.ac.id'
WHERE w.nama = 'Keuangan Pribadi Jesen';`,
  },
];

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function SqlResultView({
  result,
  expectError = false,
}: {
  result: ConsoleResultState;
  expectError?: boolean;
}) {
  if (result.ok) {
    return (
      <div className="space-y-2.5">
        <div className="p-2.5 rounded-xl bg-[var(--status-positive-bg)] border border-[var(--status-positive-border)] text-[var(--status-positive)] text-xs flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {result.mutated
              ? "Berhasil dieksekusi & UI aplikasi sudah diperbarui."
              : "Query berhasil dieksekusi."}
          </span>
          {result.durationMs !== undefined && (
            <span className="font-mono text-[11px] tabular-nums shrink-0">
              {result.durationMs} ms
            </span>
          )}
        </div>

        {(result.statements ?? []).map((st, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="px-3 py-1.5 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono">
              <span className="font-semibold text-[var(--ink-primary)]">{st.command}</span>
              <span className="text-[var(--ink-muted)] tabular-nums">
                {st.rows.length > 0
                  ? `${st.rows.length} baris hasil`
                  : st.rowCount !== null
                  ? `${st.rowCount} baris terpengaruh`
                  : "OK"}
              </span>
            </div>

            {st.rows.length > 0 && st.fields.length > 0 && (
              <div className="max-h-60 overflow-auto">
                <table className="w-full text-left border-collapse text-[11px] font-mono">
                  <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                    <tr>
                      {st.fields.map((col) => (
                        <th
                          key={col}
                          className="px-2.5 py-1.5 font-semibold border-b border-[var(--border-default)] whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {st.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b border-[var(--border-subtle)] last:border-none hover:bg-[var(--bg-canvas)]"
                      >
                        {st.fields.map((col) => (
                          <td
                            key={col}
                            className="px-2.5 py-1.5 text-[var(--ink-primary)] whitespace-nowrap max-w-[220px] truncate"
                            title={formatCellValue(row[col])}
                          >
                            {formatCellValue(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
        expectError
          ? "bg-[var(--status-positive-bg)] border-[var(--status-positive-border)] text-[var(--status-positive)]"
          : "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]"
      }`}
    >
      <div className="flex items-start gap-2 font-semibold">
        {expectError ? (
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span>
          {expectError
            ? `PASS (Constraint Bekerja): ${result.error || "Data ilegal ditolak PostgreSQL."}`
            : result.error || "Query ditolak PostgreSQL."}
        </span>
      </div>
      {(result.code || result.constraint) && (
        <div className="font-mono text-[11px] opacity-90">
          {result.code ? `SQLSTATE: ${result.code}` : ""}
          {result.code && result.constraint ? " · " : ""}
          {result.constraint ? `Constraint: ${result.constraint}` : ""}
        </div>
      )}
      {result.rawError && (
        <pre className="font-mono text-[11px] whitespace-pre-wrap break-all bg-[var(--bg-surface)]/80 text-[var(--ink-primary)] p-2 rounded-lg border border-[var(--border-subtle)]">
          {result.rawError}
        </pre>
      )}
      {result.detail && (
        <div className="font-mono text-[11px] opacity-90">DETAIL: {result.detail}</div>
      )}
    </div>
  );
}

export function SqlInspector({
  open,
  logs,
  workspace,
  onClose,
  onRefresh,
  onClear,
  onDatabaseMutated,
}: SqlInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("flow");
  const [filter, setFilter] = useState<LogFilter>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Guided Simulation Flow state
  const [selectedStepId, setSelectedStepId] = useState<string>(FLOW_STEPS[0].id);
  const [stepResults, setStepResults] = useState<Record<string, ConsoleResultState>>({});
  const [runningStepId, setRunningStepId] = useState<string | null>(null);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [flowNotice, setFlowNotice] = useState<string | null>(null);
  const autoAbortRef = useRef(false);

  // Interactive Freeform SQL Console state
  const [sqlInput, setSqlInput] = useState(
    `SELECT * FROM v_cashflow_workspace ORDER BY workspace_id;`
  );
  const [running, setRunning] = useState(false);
  const [consoleResult, setConsoleResult] = useState<ConsoleResultState | null>(null);

  useEffect(() => {
    if (!open) {
      autoAbortRef.current = true;
      setAutoPlaying(false);
    }
  }, [open]);

  const presets = useMemo(() => {
    const wsId = workspace?.workspace_id ?? 1;
    const wsLabel = workspace?.nama ?? "Workspace Aktif";
    return [
      {
        label: "Cek View Cashflow",
        sql: `SELECT * FROM v_cashflow_workspace ORDER BY workspace_id;`,
      },
      {
        label: "Inject Transaksi (+UI)",
        sql: `-- Tambah pengeluaran ke "${wsLabel}" & lihat UI langsung berubah\nINSERT INTO transactions (\n  category_id, detail_id, tipe, amount, tanggal, keterangan,\n  status, created_by, approved_by, approved_at\n)\nSELECT\n  c.category_id,\n  NULL,\n  'EXPENSE',\n  35000.00,\n  CURRENT_DATE,\n  'Simulasi Inject SQL Dosen',\n  'APPROVED',\n  wm.user_id,\n  wm.user_id,\n  NOW()\nFROM categories c\nJOIN workspace_members wm ON wm.workspace_id = c.workspace_id\nWHERE c.workspace_id = ${wsId}\n  AND c.tipe = 'EXPENSE'\n  AND c.perilaku = 'PENGELUARAN'\n  AND c.aktif = TRUE\nORDER BY c.category_id\nLIMIT 1\nRETURNING transaction_id, category_id, tipe, amount, tanggal, keterangan, status;`,
      },
      {
        label: "Geser Limit (ACID)",
        sql: `BEGIN;\n  UPDATE budgets b\n  SET limit_amount = limit_amount - 50000\n  FROM categories c\n  JOIN workspaces w ON w.workspace_id = c.workspace_id\n  WHERE b.category_id = c.category_id\n    AND w.nama = 'Keuangan Pribadi Jesen'\n    AND c.nama = 'Transportasi';\n\n  UPDATE budgets b\n  SET limit_amount = limit_amount + 50000\n  FROM categories c\n  JOIN workspaces w ON w.workspace_id = c.workspace_id\n  WHERE b.category_id = c.category_id\n    AND w.nama = 'Keuangan Pribadi Jesen'\n    AND c.nama = 'Hiburan & Nongkrong';\nCOMMIT;\n\nSELECT nama_kategori, limit_amount, realisasi, sisa_limit, status_anggaran\nFROM v_status_budget\nWHERE nama_workspace = 'Keuangan Pribadi Jesen'\nORDER BY budget_id;`,
      },
      {
        label: "Uji ROLLBACK",
        sql: `BEGIN;\n  INSERT INTO transactions (\n    category_id, detail_id, tipe, amount, tanggal, keterangan,\n    status, created_by, approved_by, approved_at\n  )\n  SELECT c.category_id, NULL, 'EXPENSE', 99000.00, CURRENT_DATE,\n         'Uji ROLLBACK (tidak boleh tersimpan)', 'APPROVED', wm.user_id, wm.user_id, NOW()\n  FROM categories c\n  JOIN workspace_members wm ON wm.workspace_id = c.workspace_id\n  WHERE c.workspace_id = ${wsId} AND c.tipe = 'EXPENSE'\n  LIMIT 1;\nROLLBACK;\n\nSELECT COUNT(*) AS jumlah_transaksi_rollback\nFROM transactions\nWHERE keterangan = 'Uji ROLLBACK (tidak boleh tersimpan)';`,
      },
      {
        label: "Error: Nominal <= 0",
        sql: `-- Negative Test: wajib ditolak chk_transactions_amount_pos\nINSERT INTO transactions (\n  category_id, detail_id, tipe, amount, tanggal, keterangan,\n  status, created_by, approved_by, approved_at\n)\nSELECT c.category_id, NULL, 'EXPENSE', -50000.00, CURRENT_DATE,\n       'Nominal negatif harus ditolak', 'APPROVED', wm.user_id, wm.user_id, NOW()\nFROM categories c\nJOIN workspace_members wm ON wm.workspace_id = c.workspace_id\nWHERE c.workspace_id = ${wsId} AND c.tipe = 'EXPENSE'\nLIMIT 1;`,
      },
      {
        label: "Error: ON DELETE RESTRICT",
        sql: `-- Negative Test: hapus kategori terpakai wajib ditolak FK\nDELETE FROM categories\nWHERE workspace_id = ${wsId}\n  AND EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = categories.category_id)\nLIMIT 1;`,
      },
    ];
  }, [workspace]);

  const filteredLogs = logs.filter((item) => {
    if (filter === "tx") return item.label.startsWith("[TX");
    if (filter === "error") return item.status === "ERROR";
    return true;
  });

  const activeStep = FLOW_STEPS.find((s) => s.id === selectedStepId) ?? FLOW_STEPS[0];
  const completedCount = FLOW_STEPS.filter((s) => {
    const res = stepResults[s.id];
    if (!res) return false;
    return s.expectError ? !res.ok : res.ok;
  }).length;

  async function handleCopy(item: SqlLogItem) {
    const text =
      item.params.length > 0
        ? `${item.sql}\n-- params: ${JSON.stringify(item.params)}`
        : item.sql;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  async function executeStep(step: FlowStepDef): Promise<boolean> {
    setSelectedStepId(step.id);
    setRunningStepId(step.id);
    setFlowNotice(null);
    try {
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sql: step.sql,
          label: `[FLOW ${step.stepNumber}/8] ${step.title}`,
        }),
      });
      const data = (await res.json()) as ConsoleResultState;
      setStepResults((prev) => ({ ...prev, [step.id]: data }));
      onRefresh();
      if (data.ok && data.mutated && onDatabaseMutated) {
        await onDatabaseMutated();
      }
      return step.expectError ? !data.ok : data.ok;
    } catch (err) {
      setStepResults((prev) => ({
        ...prev,
        [step.id]: {
          ok: false,
          error: err instanceof Error ? err.message : "Gagal mengeksekusi langkah.",
        },
      }));
      return false;
    } finally {
      setRunningStepId(null);
    }
  }

  async function handleAutoPlayFlow() {
    if (autoPlaying) {
      autoAbortRef.current = true;
      setAutoPlaying(false);
      return;
    }

    autoAbortRef.current = false;
    setAutoPlaying(true);
    setFlowNotice(null);

    const startIdx = Math.max(
      0,
      FLOW_STEPS.findIndex((s) => s.id === selectedStepId)
    );
    const startFrom =
      startIdx === FLOW_STEPS.length - 1 && stepResults[FLOW_STEPS[startIdx].id] ? 0 : startIdx;

    for (let i = startFrom; i < FLOW_STEPS.length; i++) {
      if (autoAbortRef.current) break;
      const step = FLOW_STEPS[i];
      await executeStep(step);
      if (autoAbortRef.current) break;

      if (i < FLOW_STEPS.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 1300));
      }
    }

    if (!autoAbortRef.current) {
      setFlowNotice(
        "Seluruh alur SQL (Login -> Transaksi -> ACID -> Organisasi -> Iuran -> Constraint) selesai dijalankan."
      );
    }
    setAutoPlaying(false);
  }

  async function handleResetDemo() {
    if (resettingDemo || autoPlaying) return;
    setResettingDemo(true);
    setFlowNotice(null);
    try {
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-demo" }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFlowNotice(data.error || "Gagal mereset data demo.");
        return;
      }
      setStepResults({});
      setConsoleResult(null);
      setSelectedStepId(FLOW_STEPS[0].id);
      onRefresh();
      if (onDatabaseMutated) {
        await onDatabaseMutated();
      }
      setFlowNotice("Database dikembalikan ke kondisi awal seed (siap simulasi ulang).");
    } catch {
      setFlowNotice("Gagal mereset data demo.");
    } finally {
      setResettingDemo(false);
    }
  }

  async function handleRunSql() {
    if (!sqlInput.trim() || running) return;
    setRunning(true);
    setConsoleResult(null);
    try {
      const res = await fetch("/api/sql-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: sqlInput }),
      });
      const data = (await res.json()) as ConsoleResultState;
      setConsoleResult(data);
      onRefresh();
      if (data.ok && data.mutated && onDatabaseMutated) {
        await onDatabaseMutated();
      }
    } catch (err) {
      setConsoleResult({
        ok: false,
        error: err instanceof Error ? err.message : "Gagal mengeksekusi SQL.",
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <SlideOverSheet
      open={open}
      onClose={onClose}
      maxWidth="xl"
      title="SQL Inspector & Simulasi"
      subtitle="Simulasi alur SQL end-to-end, konsol injeksi SQL, dan log query PostgreSQL"
    >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="grid grid-cols-3 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("flow")}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "flow"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Simulasi Alur</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("console")}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "console"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Terminal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Konsol SQL</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === "logs"
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Log ({logs.length})</span>
          </button>
        </div>

        {/* TAB 1: GUIDED FLOW SIMULATOR */}
        {activeTab === "flow" && (
          <div className="space-y-4">
            {/* Control Strip */}
            <div className="p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    Alur SQL End-to-End (Demo Dosen)
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                    Progres: {completedCount}/{FLOW_STEPS.length} langkah selesai
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={resettingDemo}
                    onClick={() => void handleResetDemo()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--ink-secondary)] transition cursor-pointer disabled:opacity-50"
                  >
                    {resettingDemo ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3 h-3" />
                    )}
                    Reset Seed
                  </button>

                  <button
                    type="button"
                    disabled={resettingDemo}
                    onClick={() => void handleAutoPlayFlow()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white transition cursor-pointer disabled:opacity-50 ${
                      autoPlaying
                        ? "bg-[var(--status-danger)]"
                        : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                    }`}
                  >
                    {autoPlaying ? (
                      <>
                        <Pause className="w-3 h-3" />
                        Hentikan Auto
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        Jalankan Otomatis
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${(completedCount / FLOW_STEPS.length) * 100}%` }}
                />
              </div>

              {/* Step Pills Navigator */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {FLOW_STEPS.map((s) => {
                  const res = stepResults[s.id];
                  const isCurrent = selectedStepId === s.id;
                  const isRunning = runningStepId === s.id;
                  const passed = res ? (s.expectError ? !res.ok : res.ok) : false;
                  const failed = res ? (s.expectError ? res.ok : !res.ok) : false;

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedStepId(s.id)}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        isCurrent
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : passed
                          ? "border-[var(--status-positive-border)] bg-[var(--status-positive-bg)]/50"
                          : failed
                          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/50"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className="font-mono text-[10px] font-bold text-[var(--ink-muted)]">
                          #{s.stepNumber}
                        </span>
                        {isRunning ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                        ) : passed ? (
                          <CheckCircle2 className="w-3 h-3 text-[var(--status-positive)]" />
                        ) : failed ? (
                          <AlertTriangle className="w-3 h-3 text-[var(--status-danger)]" />
                        ) : null}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--ink-primary)] truncate">
                        {s.phase}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {flowNotice && (
              <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-xs font-medium">
                {flowNotice}
              </div>
            )}

            {/* Active Step Detail Card */}
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-mono text-[10px] font-semibold">
                    Langkah {activeStep.stepNumber}/8 · {activeStep.phase}
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                    {activeStep.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSqlInput(activeStep.sql);
                      setConsoleResult(stepResults[activeStep.id] ?? null);
                      setActiveTab("console");
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--ink-secondary)] cursor-pointer"
                  >
                    Edit di Konsol
                  </button>
                  <button
                    type="button"
                    disabled={autoPlaying || runningStepId !== null}
                    onClick={async () => {
                      await executeStep(activeStep);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {runningStepId === activeStep.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Jalankan Langkah Ini
                  </button>
                </div>
              </div>

              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {activeStep.explanation}
              </p>

              <pre className="font-mono text-[11px] text-[var(--ink-primary)] whitespace-pre-wrap break-all leading-relaxed bg-[var(--bg-canvas)] p-3 rounded-xl border border-[var(--border-subtle)] max-h-56 overflow-auto">
                {activeStep.sql}
              </pre>

              {stepResults[activeStep.id] && (
                <SqlResultView
                  result={stepResults[activeStep.id]}
                  expectError={activeStep.expectError}
                />
              )}

              {/* Prev / Next step controls */}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                <button
                  type="button"
                  disabled={activeStep.stepNumber === 1}
                  onClick={() => {
                    const idx = FLOW_STEPS.findIndex((s) => s.id === activeStep.id);
                    if (idx > 0) setSelectedStepId(FLOW_STEPS[idx - 1].id);
                  }}
                  className="px-3 py-1 rounded-lg border border-[var(--border-default)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  ← Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={activeStep.stepNumber === FLOW_STEPS.length}
                  onClick={() => {
                    const idx = FLOW_STEPS.findIndex((s) => s.id === activeStep.id);
                    if (idx < FLOW_STEPS.length - 1) setSelectedStepId(FLOW_STEPS[idx + 1].id);
                  }}
                  className="px-3 py-1 rounded-lg border border-[var(--border-default)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  Berikutnya →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: KONSOL SQL BEBAS */}
        {activeTab === "console" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                Template simulasi cepat (dapat diedit bebas):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setSqlInput(p.sql);
                      setConsoleResult(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                      p.label.startsWith("Error:")
                        ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/50 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <textarea
                rows={7}
                spellCheck={false}
                value={sqlInput}
                onChange={(e) => setSqlInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleRunSql();
                  }
                }}
                placeholder="Tulis query SQL PostgreSQL di sini (SELECT, INSERT, UPDATE, DELETE, atau BEGIN...COMMIT/ROLLBACK)..."
                className="w-full p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-xs text-[var(--ink-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--ink-muted)]">
                  Tekan{" "}
                  <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] font-mono text-[10px]">
                    Ctrl + Enter
                  </kbd>{" "}
                  untuk eksekusi. Perubahan data otomatis menyegarkan UI.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSqlInput("");
                      setConsoleResult(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Kosongkan
                  </button>
                  <button
                    type="button"
                    disabled={running || !sqlInput.trim()}
                    onClick={() => void handleRunSql()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {running ? "Menjalankan..." : "Jalankan SQL"}
                  </button>
                </div>
              </div>
            </div>

            {consoleResult && <SqlResultView result={consoleResult} />}
          </div>
        )}

        {/* TAB 3: LOG QUERY */}
        {activeTab === "logs" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { key: "all", label: `Semua (${logs.length})` },
                    {
                      key: "tx",
                      label: `Transaksi TX (${logs.filter((l) => l.label.startsWith("[TX")).length})`,
                    },
                    {
                      key: "error",
                      label: `Error (${logs.filter((l) => l.status === "ERROR").length})`,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      filter === opt.key
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Muat ulang log SQL"
                  className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="Bersihkan log SQL"
                  className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center rounded-xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-default)] text-xs text-[var(--ink-muted)]">
                Tidak ada query yang sesuai filter saat ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLogs.map((item) => {
                  const isTx = item.label.startsWith("[TX");
                  const isFlowOrConsole =
                    item.label.startsWith("[CONSOLE]") ||
                    item.label.startsWith("[FLOW") ||
                    item.label.startsWith("[RESET]");
                  const isCopied = copiedId === item.id;
                  const stmt = item.sql.trim().toUpperCase();
                  const txKind = stmt.startsWith("COMMIT")
                    ? "COMMIT"
                    : stmt.startsWith("ROLLBACK")
                    ? "ROLLBACK"
                    : stmt.startsWith("BEGIN")
                    ? "BEGIN"
                    : null;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border text-xs space-y-2 ${
                        item.status === "ERROR"
                          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40"
                          : isTx || isFlowOrConsole
                          ? "border-[var(--status-info-border)] bg-[var(--status-info-bg)]/40"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0 ${
                              item.status === "ERROR"
                                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : isTx || isFlowOrConsole
                                ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                                : "bg-[var(--status-positive-bg)] text-[var(--status-positive)]"
                            }`}
                          >
                            {item.status}
                          </span>
                          {txKind && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold tracking-wide shrink-0 ${
                                txKind === "COMMIT"
                                  ? "bg-[var(--status-positive)] text-white"
                                  : txKind === "ROLLBACK"
                                  ? "bg-[var(--status-danger)] text-white"
                                  : "border border-[var(--status-info-border)] text-[var(--status-info)]"
                              }`}
                            >
                              {txKind}
                            </span>
                          )}
                          <span className="font-medium text-[var(--ink-primary)] truncate">
                            {item.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                            {item.rowCount !== null ? `${item.rowCount} brs · ` : ""}
                            {item.durationMs} ms
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(item)}
                            aria-label="Salin SQL"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] text-[var(--ink-secondary)] transition cursor-pointer"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-[var(--status-positive)]" />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <pre className="font-mono text-[11px] text-[var(--ink-primary)] whitespace-pre-wrap break-all leading-relaxed bg-[var(--bg-canvas)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                        {item.sql}
                      </pre>

                      {item.params.length > 0 && (
                        <div className="font-mono text-[11px] text-[var(--ink-secondary)] break-all">
                          params: {JSON.stringify(item.params)}
                        </div>
                      )}

                      {item.error && (
                        <div className="font-mono text-[11px] text-[var(--status-danger)]">
                          {item.error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </SlideOverSheet>
  );
}
