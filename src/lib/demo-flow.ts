import type { TourLog, TourPayload } from "./sql-tour";
export const PERSONAL_DEMO = "Keuangan Siswa Demo";
export const ORG_DEMO = "Panitia Demo ITSEWU";
export interface DemoStep {
  id: string; title: string; explanation: string; action?: string; payload?: TourPayload;
  authScreen?: boolean; workspaceName?: string;
  tab?: "overview" | "transactions" | "budgets" | "special" | "master" | "reports";
  expectError?: boolean; sql?: string;
}
export function createDemoSteps(): DemoStep[] {
  const runId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const DEMO_OWNER = { email: `siswa.demo.${runId}@itsewu.test`, password: "Demo12345!", name: "Siswa Demo" };
  const DEMO_MEMBER = { email: `anggota.demo.${runId}@itsewu.test`, password: "Demo12345!", name: "Anggota Demo" };
  return [
  { id: "register-owner", title: "Daftar akun siswa", explanation: "Daftarkan akun siswa baru. Isi form Daftar; hanya akun yang dibuat, belum ada workspace. Tidak perlu mengosongkan database untuk memulai.", action: "register", payload: DEMO_OWNER, authScreen: true },
  { id: "choose-owner", title: "Pilih workspace pribadi", explanation: "Pilih tujuan Pribadi / siswa pada onboarding asli.", action: "choose-workspace", payload: { kind: "PERSONAL" } },
  { id: "configure-owner", title: "Siapkan workspace siswa", explanation: "Atur nama dan kategori awal. Tidak ada saldo atau transaksi buatan.", action: "configure-workspace", payload: { workspaceName: PERSONAL_DEMO } },
  { id: "confirm-owner", title: "Konfirmasi workspace", explanation: "Tinjau pilihan lalu buat workspace, keanggotaan admin, kategori, dan rincian secara atomik.", action: "confirm-workspace" },
  { id: "zero-balance", title: "Lihat saldo awal Rp0", explanation: "Dashboard asli sekarang kosong. Saldo dihitung oleh VIEW, bukan kolom saldo yang disalin.", workspaceName: PERSONAL_DEMO, tab: "overview" },
  { id: "income", title: "Catat pemasukan pertama", explanation: "Catat uang saku Rp1.000.000 melalui form asli. Saldo mulai bertambah setelah INSERT berhasil.", workspaceName: PERSONAL_DEMO, tab: "transactions", action: "insert-tx", payload: { category: "Pemasukan", type: "INCOME", amount: 1000000, note: "[Simulasi] Uang saku pertama" } },
  { id: "budget-food", title: "Buat pocket Makan", explanation: "Buat anggaran Makan Rp200.000 untuk bulan berjalan, lewat form Buat Anggaran.", workspaceName: PERSONAL_DEMO, tab: "budgets", action: "budget-create", payload: { category: "Makan", amount: 200000 } },
  { id: "budget-transport", title: "Buat pocket Transportasi", explanation: "Tambahkan pocket Transportasi Rp150.000; kini tersedia dua pocket untuk alur ACID.", workspaceName: PERSONAL_DEMO, tab: "budgets", action: "budget-create", payload: { category: "Transportasi", amount: 150000 } },
  { id: "expense", title: "Catat pengeluaran pertama", explanation: "Catat makan Rp25.000 beserta rincian. Composite FK menjaga rincian sesuai kategori, dan saldo serta realisasi diperbarui.", workspaceName: PERSONAL_DEMO, tab: "transactions", action: "insert-tx", payload: { category: "Makan", amount: 25000, note: "[Simulasi] Makan di kantin" } },
  { id: "transfer", title: "Geser limit secara ACID", explanation: "Pindahkan Rp50.000 dari Transportasi ke Makan. BEGIN dan dua UPDATE diakhiri COMMIT atau ROLLBACK bersama.", workspaceName: PERSONAL_DEMO, tab: "budgets", action: "shift-limit", payload: { destination: "Makan" } },
  { id: "goal", title: "Buat target tabungan", explanation: "Buat target Laptop Belajar Rp1.000.000 melalui form target asli.", workspaceName: PERSONAL_DEMO, tab: "special", action: "goal-create" },
  { id: "save-goal", title: "Setor tabungan pertama", explanation: "Catat setoran Rp100.000 pada target dan periksa progres yang diperbarui.", workspaceName: PERSONAL_DEMO, tab: "special", action: "goal-contribute" },
  { id: "personal-report", title: "Tinjau laporan pribadi", explanation: "Laporan menggabungkan pemasukan, pengeluaran, dan tabungan yang baru saja dicatat.", workspaceName: PERSONAL_DEMO, tab: "reports" },
  { id: "organization", title: "Buat organisasi", explanation: "Buka form organisasi, aktifkan mode AJUKAN dan iuran, serta siapkan kategori awal.", workspaceName: PERSONAL_DEMO, tab: "overview", action: "create-org", payload: { workspaceName: ORG_DEMO } },
  { id: "register-member", title: "Daftarkan akun anggota", explanation: "Keluar dari akun pemilik dan daftarkan akun kedua lewat form Daftar yang sama.", action: "register", payload: DEMO_MEMBER, authScreen: true },
  { id: "choose-member", title: "Pilih workspace anggota", explanation: "Anggota baru juga mengikuti onboarding, bukan langsung diberi workspace otomatis.", action: "choose-workspace", payload: { kind: "PERSONAL" } },
  { id: "configure-member", title: "Atur workspace anggota", explanation: "Siapkan workspace pribadi anggota dari data kosong.", action: "configure-workspace", payload: { workspaceName: "Keuangan Anggota Demo" } },
  { id: "confirm-member", title: "Konfirmasi workspace anggota", explanation: "Simpan workspace pilihan anggota dan buka dashboard kosongnya.", action: "confirm-workspace" },
  { id: "owner-login", title: "Masuk kembali sebagai pemilik", explanation: "Gunakan form login asli untuk mengelola keanggotaan organisasi.", action: "login", payload: DEMO_OWNER, authScreen: true },
  { id: "invite", title: "Tambahkan anggota organisasi", explanation: "Cari email akun anggota yang baru didaftarkan dan tambahkan sebagai MEMBER lewat menu anggota.", workspaceName: ORG_DEMO, tab: "master", action: "add-member", payload: { email: DEMO_MEMBER.email } },
  { id: "member-login", title: "Masuk sebagai anggota", explanation: "Login akun anggota untuk membuktikan hak aksesnya berbeda dari admin.", action: "login", payload: DEMO_MEMBER, authScreen: true },
  { id: "request", title: "Ajukan transaksi PENDING", explanation: "Anggota mengajukan konsumsi Rp75.000 melalui form. Saldo kas tidak berubah sampai admin menyetujuinya.", workspaceName: ORG_DEMO, tab: "transactions", action: "insert-tx", payload: { category: "Konsumsi", amount: 75000, note: "[Simulasi] Pengajuan konsumsi rapat" } },
  { id: "approve-login", title: "Masuk sebagai admin", explanation: "Kembali ke akun pemilik melalui autentikasi asli untuk memproses pengajuan.", action: "login", payload: DEMO_OWNER, authScreen: true },
  { id: "approval", title: "Setujui transaksi anggota", explanation: "Buka pengajuan yang tadi dibuat dan tekan Setujui. Audit pencatat serta pemberi persetujuan tersimpan.", workspaceName: ORG_DEMO, tab: "transactions", action: "org-approval" },
  { id: "dues", title: "Buat tagihan iuran", explanation: "Buat iuran Rp50.000 untuk anggota yang baru ditambahkan; tidak memakai peserta seed.", workspaceName: ORG_DEMO, tab: "special", action: "iuran-create", payload: { memberEmail: DEMO_MEMBER.email } },
  { id: "pay-dues", title: "Lunasi iuran secara atomik", explanation: "Konfirmasikan pelunasan di dialog asli. INSERT pemasukan dan UPDATE tagihan bertaut 1:1 dalam satu transaksi.", workspaceName: ORG_DEMO, tab: "special", action: "iuran-lunas" },
  { id: "reports", title: "Periksa laporan organisasi", explanation: "Lihat hasil seluruh alur organisasi yang dibangun sejak nol, termasuk transaksi disetujui dan iuran lunas.", workspaceName: ORG_DEMO, tab: "reports" },
  { id: "negative-test", title: "Buktikan CHECK nominal", explanation: "Uji khusus di luar form: database harus menolak nominal negatif dengan SQLSTATE 23514 dan constraint yang tepat.", workspaceName: PERSONAL_DEMO, tab: "overview", expectError: true,
    sql: `INSERT INTO transactions (category_id, tipe, amount, tanggal, keterangan, status, created_by, approved_by, approved_at)
SELECT c.category_id, 'EXPENSE', -50000, CURRENT_DATE, '[Simulasi] Uji nominal negatif', 'APPROVED', u.user_id, u.user_id, NOW()
FROM categories c JOIN workspaces w ON w.workspace_id = c.workspace_id JOIN users u ON u.user_id = w.created_by
WHERE w.nama = 'Keuangan Siswa Demo' AND c.nama = 'Makan' AND u.email = '${DEMO_OWNER.email}';` },
  { id: "restore", title: "Selesai: muat seed kembali", explanation: "Setelah demo selesai, pulihkan data seed dan kembali ke halaman masuk. Akun serta data simulasi diganti oleh seed awal.", action: "restore-seed" },
];
}

const explanations: Record<string, string> = {
  users: "INSERT menyimpan akun baru. Nilai pendaftaran disamarkan agar data pribadi dan hash kata sandi tidak terlihat.",
  workspaces: "INSERT membuat ruang keuangan baru. Kolom created_by menyimpan ID pembuatnya.",
  workspace_members: "Satu baris menghubungkan pengguna dengan organisasi. Peran MEMBER memberi akses sebagai anggota.",
  transactions: "INSERT mencatat nominal, kategori, dan tanggal. Transaksi berstatus APPROVED langsung masuk perhitungan saldo.",
  budgets: "Anggaran disimpan untuk satu kategori dan periode. limit_amount menentukan batas pengeluaran.",
  financial_goals: "Target tabungan baru dimulai dengan status ACTIVE. target_amount menyimpan jumlah yang ingin dicapai.",
  goal_contributions: "Setoran dihubungkan ke target melalui goal_id. Jumlah semua setoran menentukan progresnya.",
  iuran: "INSERT membuat tagihan bersama dan menentukan nominal yang harus dibayar tiap anggota.",
  iuran_shares: "Setiap peserta mendapat satu tagihan. Status awal BELUM berarti pembayaran masih ditunggu.",
};

export type TourQuery = { log: TourLog; explanation: string };

/** Keep the original trace rows, including bind values, for the two central operations. */
export function selectTourQueries(step: DemoStep, logs: TourLog[]) {
  const cards: TourQuery[] = [];
  for (const log of logs) {
    const sql = log.sql.trim().replace(/\s+/g, " ");
    const write = sql.match(/^(INSERT INTO|UPDATE) (\w+)/i);
    let explanation = "";
    if (write) {
      const table = write[2].toLowerCase();
      explanation = explanations[table];
      if (step.expectError) explanation = "CHECK mengharuskan nominal lebih dari nol. PostgreSQL menolak nilai negatif sehingga saldo tetap sama.";
      else if (step.action === "shift-limit") explanation = sql.includes(" - ")
        ? "UPDATE mengurangi batas Transportasi sebesar Rp50.000. WHERE memilih anggaran asal."
        : "Rp50.000 ditambahkan ke batas Makan. Kedua perubahan disimpan bersama supaya total anggaran tetap sama.";
      else if (step.action === "org-approval") explanation = "UPDATE mengubah pengajuan menjadi APPROVED. Transaksi sekarang ikut dihitung dalam saldo kas.";
      else if (step.action === "iuran-lunas") explanation = table === "transactions"
        ? "Pembayaran iuran dicatat sebagai pemasukan kas organisasi."
        : "UPDATE menandai tagihan sebagai LUNAS. transaction_id menghubungkannya dengan catatan pemasukan tadi.";
      else if (step.id === "request") explanation = "Pengajuan disimpan dengan status PENDING. Saldo kas baru berubah setelah admin menyetujui.";
      else if (table === "workspace_members" && step.action !== "add-member") explanation = "Pembuat workspace mendapat peran ADMIN agar bisa mengatur ruang keuangan ini.";
    } else if (step.action === "login") {
      if (/FROM users WHERE LOWER\(email\)/i.test(sql)) explanation = "SELECT mencari akun lewat email. LOWER membuat huruf besar dan kecil dianggap sama. Aplikasi lalu memeriksa kata sandi.";
      if (/FROM workspace_members wm JOIN workspaces/i.test(sql)) explanation = "JOIN mencocokkan data keanggotaan dengan workspace. Hasilnya menentukan ruang dan peran yang tersedia setelah login.";
    } else if (!step.action && !step.expectError && /FROM v_cashflow_workspace\b/i.test(sql)) {
      explanation = "SELECT membaca pemasukan, pengeluaran, dan saldo dari view. WHERE membatasi hasil ke workspace yang sedang dibuka.";
    }
    if (!explanation || cards.some(card => card.explanation === explanation)) continue;
    cards.push({ log, explanation });
    if (cards.length === 2) break;
  }
  return cards;
}
