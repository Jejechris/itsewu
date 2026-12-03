export interface UserInfo {
  user_id: number;
  nama: string;
  email: string;
}

export interface WorkspaceInfo {
  workspace_id: number;
  nama: string;
  tipe: "PERSONAL" | "ORGANISASI";
  mode_anggota: "LIHAT" | "AJUKAN" | null;
  iuran_aktif: boolean;
  role: "ADMIN" | "MEMBER";
}

export interface DetailItem {
  detail_id: number;
  category_id: number;
  nama: string;
  aktif: boolean;
}

export interface CategoryItem {
  category_id: number;
  workspace_id: number;
  nama: string;
  tipe: "INCOME" | "EXPENSE";
  perilaku: "PENGELUARAN" | "SIMPANAN";
  jenis: string | null;
  aktif: boolean;
  trx_count: number;
  details: DetailItem[];
}

export interface BudgetStatusItem {
  budget_id: number;
  workspace_id: number;
  nama_workspace: string;
  tipe_workspace: "PERSONAL" | "ORGANISASI";
  category_id: number;
  nama_kategori: string;
  perilaku: "PENGELUARAN" | "SIMPANAN";
  jenis: string | null;
  nama_anggaran: string | null;
  tgl_mulai: string;
  tgl_selesai: string;
  limit_amount: number;
  realisasi: number;
  sisa_limit: number;
  persen_terpakai: number;
  status_anggaran: "Aman" | "Waspada" | "Over" | "Berjalan" | "Tercapai";
}

export interface TransactionItem {
  transaction_id: number;
  category_id: number;
  nama_kategori: string;
  perilaku: "PENGELUARAN" | "SIMPANAN";
  detail_id: number | null;
  nama_detail: string | null;
  tipe: "INCOME" | "EXPENSE" | "SETORAN";
  amount: number;
  tanggal: string;
  keterangan: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "VOID";
  created_by: number;
  dicatat_oleh: string;
  created_at: string;
  approved_by: number | null;
  disetujui_oleh: string | null;
  approved_at: string | null;
  voided_by: number | null;
  dibatalkan_oleh: string | null;
  voided_at: string | null;
  linked_to_iuran: boolean;
}

export interface GoalContribution {
  contribution_id: number;
  goal_id: number;
  amount: number;
  tanggal: string;
  keterangan: string | null;
}

export interface GoalItem {
  goal_id: number;
  nama: string;
  target_amount: number;
  target_date: string | null;
  status: "ACTIVE" | "COMPLETED";
  total_terkumpul: number;
  jumlah_setoran: number;
  persen_progres: number;
  contributions: GoalContribution[];
}

export interface IuranShareItem {
  iuran_id: number;
  user_id: number;
  nama_peserta: string;
  email_peserta: string;
  status: "BELUM" | "LUNAS";
  transaction_id: number | null;
  tanggal_lunas: string | null;
  ditandai_oleh: string | null;
}

export interface IuranItem {
  iuran_id: number;
  category_id: number;
  nama_kategori: string;
  nama: string;
  amount_per_member: number;
  tenggat: string;
  status: "OPEN" | "SETTLED" | "CANCELLED";
  total_peserta: number;
  peserta_lunas: number;
  peserta_belum: number;
  dana_terkumpul: number;
  total_piutang: number;
  shares: IuranShareItem[];
}

export interface MemberItem {
  workspace_id: number;
  user_id: number;
  nama: string;
  email: string;
  role: "ADMIN" | "MEMBER";
  joined_at: string;
}

export interface ReportData {
  cashflow: {
    workspace_id: number;
    nama_workspace?: string;
    tipe_workspace?: string;
    total_income: number;
    total_expense: number;
    total_setoran: number;
    saldo_bersih: number;
    jumlah_transaksi_approved: number;
  };
  monthly: Array<{
    bulan: string;
    total_transaksi: number;
    total_pemasukan: number;
    total_pengeluaran: number;
    total_setoran: number;
  }>;
  statusBreakdown: Array<{
    status: string;
    jumlah_transaksi: number;
    total_nominal: number;
  }>;
  aboveAvgExpenses: Array<{
    transaction_id: number;
    nama_kategori: string;
    tanggal: string;
    amount: number;
    keterangan: string | null;
  }>;
  unusedCategories: Array<{
    category_id: number;
    nama_kategori: string;
    tipe: string;
    perilaku: string;
  }>;
  pendingCount: number;
  overdueIuran: Array<{
    nama_organisasi: string;
    nama_iuran: string;
    nama_peserta: string;
    email_peserta: string;
    nominal_tagihan: number;
    tenggat: string;
    status_tagihan: string;
  }>;
  totalGoalContrib: number;
}

export interface SqlLogItem {
  id: number;
  timestamp: string;
  label: string;
  sql: string;
  params: unknown[];
  durationMs: number;
  rowCount: number | null;
  status: "OK" | "ERROR";
  error?: string;
}
