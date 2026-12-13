"use client";
import { announceSimulationReset } from "@/lib/simulation-state";
import { useTourAction, finishTourAction, submitTourForm, tourFetch } from "@/lib/sql-tour";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  Target,
  Receipt,
  FolderKanban,
  BarChart3,
  LogOut,
  Plus,
  Building2,
  User,
  Eye,
  EyeOff,
  Database,
  MoreHorizontal,
  ChevronDown,
  ChevronsUpDown,
  Check,
  Mic,
  Search,
  Moon,
  Play,
  Sun,
  Wallet,
} from "lucide-react";
import type {
  BudgetStatusItem,
  CategoryItem,
  GoalItem,
  IuranItem,
  MemberItem,
  ReportData,
  SqlLogItem,
  TransactionItem,
  UserInfo,
  WorkspaceInfo,
} from "@/types/itsewu";
import type { ParsedFinancialIntent } from "@/lib/smart-parser";
import { triggerHaptic } from "@/lib/haptics";
import { GettingStartedTutorial } from "./GettingStartedTutorial";
import { WorkspaceOnboarding } from "./WorkspaceOnboarding";
import { AuthGate } from "./AuthGate";
import { OverviewTab } from "./OverviewTab";
import { TransactionsTab } from "./TransactionsTab";
import { MasterDataTab } from "./MasterDataTab";
import { BudgetsTab } from "./BudgetsTab";
import { GoalsIuranTab } from "./GoalsIuranTab";
import { ReportsTab } from "./ReportsTab";
import { MoreMenuTab } from "./MoreMenuTab";
import { SqlInspector } from "./SqlInspector";
import { SqlTourOverlay, type TourTabKey } from "./SqlTourOverlay";
import { QuickTransactionDrawer } from "./QuickTransactionDrawer";
import { VoiceQuickAddSheet } from "./VoiceQuickAddSheet";
import { WorkspaceSwitcherModal } from "./WorkspaceSwitcherModal";
import { GlobalSearch } from "./GlobalSearch";
import { useTheme } from "./ui/useTheme";
import { SlideOverSheet } from "./ui/SlideOverSheet";
import { ToastStack, type ToastAction } from "./ui/ToastStack";
import { DashboardSkeleton, ListSkeleton } from "./ui/Skeleton";

type TabKey =
  | "overview"
  | "transactions"
  | "budgets"
  | "special"
  | "master"
  | "reports"
  | "more";

function getInitials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

export function ItsewuApp() {
  const { pref: themePref, setTheme, toggle: toggleTheme } = useTheme();
  const sessionVersion = useRef(0);
  const logoutVersion = useRef(0);
  const logVersion = useRef(0);
  const dataVersion = useRef(0);
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [demoUsers, setDemoUsers] = useState<UserInfo[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
  const [activeWsId, setActiveWsId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  // UI chrome states
  const [privacyMode, setPrivacyMode] = useState(false);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const tourOpenRef = useRef(tourOpen);
  tourOpenRef.current = tourOpen;
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [prefillTrx, setPrefillTrx] = useState<Partial<ParsedFinancialIntent> | null>(null);
  const [mobileWsSheetOpen, setMobileWsSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountPopoverOpen, setAccountPopoverOpen] = useState(false);
  const accountPopoverRef = useRef<HTMLDivElement>(null);

  // Workspace data
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetStatusItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [iuran, setIuran] = useState<IuranItem[]>([]);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [sqlLogs, setSqlLogs] = useState<SqlLogItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [filters, setFilters] = useState({
    q: "",
    categoryId: "",
    tipe: "",
    status: "",
    from: "",
    to: "",
  });

  // New organization sheet
  const [showNewOrg, setShowNewOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgMode, setNewOrgMode] = useState<"LIHAT" | "AJUKAN">("AJUKAN");
  const [newOrgIuran, setNewOrgIuran] = useState(true);
  const [newOrgStarters, setNewOrgStarters] = useState(false);
  const [creatingOrg, setCreatingOrg] = useState(false);

  const [toast, setToast] = useState<{
    msg: string;
    isError: boolean;
    action?: ToastAction;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const notify = useCallback((msg: string, isError = false, action?: ToastAction) => {
    setToast({ msg, isError, action });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, action ? 7000 : 4800);
  }, []);

  useEffect(() => {
    function handleShortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!accountPopoverOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        accountPopoverRef.current &&
        !accountPopoverRef.current.contains(e.target as Node)
      ) {
        setAccountPopoverOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setAccountPopoverOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [accountPopoverOpen]);

  const fetchSqlLogs = useCallback(async () => {
    const version = ++logVersion.current;
    try {
      const res = await tourFetch("/api/sql-logs");
      if (res.ok) {
        const data = await res.json();
        if (version === logVersion.current) setSqlLogs(data.logs || []);
      }
    } catch {
      // ignore
    }
  }, []);

  // Toast shortcut: jump straight to the SQL that just ran
  const sqlAction: ToastAction = {
    label: "Lihat query SQL",
    onClick: () => {
      void fetchSqlLogs();
      setSqlOpen(true);
    },
  };

  const loadSession = useCallback(async () => {
    const version = ++sessionVersion.current;
    try {
      const res = await tourFetch("/api/auth/session");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat sesi.");
      if (version !== sessionVersion.current) return;
      setUser(data.user ?? null);
      setDemoUsers(data.demoUsers ?? []);
      const wsList: WorkspaceInfo[] = data.workspaces ?? [];
      setWorkspaces(wsList);
      setActiveWsId((prev) => {
        if (prev && wsList.some((w) => w.workspace_id === prev)) return prev;
        return wsList[0]?.workspace_id ?? null;
      });
    } finally {
      if (version === sessionVersion.current) setBooting(false);
      if (!tourOpenRef.current) await fetchSqlLogs();
    }
  }, [fetchSqlLogs]);

  const activeWorkspace =
    workspaces.find((w) => w.workspace_id === activeWsId) ?? workspaces[0] ?? null;

  const loadWorkspaceData = useCallback(async () => {
    if (!activeWorkspace) return;
    const version = ++dataVersion.current;
    setLoadingData(true);
    setLoadError(null);
    try {
      const wsId = activeWorkspace.workspace_id;
      const qs = new URLSearchParams({ workspaceId: String(wsId) });
      if (filters.q) qs.set("q", filters.q);
      if (filters.categoryId) qs.set("categoryId", filters.categoryId);
      if (filters.tipe) qs.set("tipe", filters.tipe);
      if (filters.status) qs.set("status", filters.status);
      if (filters.from) qs.set("from", filters.from);
      if (filters.to) qs.set("to", filters.to);

      const [catRes, budRes, trxRes, repRes, memRes, specRes] = await Promise.all([
        tourFetch(`/api/categories?workspaceId=${wsId}`),
        tourFetch(`/api/budgets?workspaceId=${wsId}`),
        tourFetch(`/api/transactions?${qs.toString()}`),
        tourFetch(`/api/reports?workspaceId=${wsId}`),
        tourFetch(`/api/workspaces/${wsId}/members`),
        activeWorkspace.tipe === "PERSONAL"
          ? tourFetch(`/api/goals?workspaceId=${wsId}`)
          : tourFetch(`/api/iuran?workspaceId=${wsId}`),
      ]);

      const failedResponse = [catRes, budRes, trxRes, repRes, memRes, specRes].find(res => !res.ok);
      if (failedResponse) {
        const error = await failedResponse.json().catch(() => ({}));
        throw new Error(error.error || `Gagal memuat data (${failedResponse.status}).`);
      }
      const [catData, budData, trxData, repData, memData, specData] = await Promise.all([
        catRes.json(),
        budRes.json(),
        trxRes.json(),
        repRes.json(),
        memRes.json(),
        specRes.json(),
      ]);

      if (version !== dataVersion.current) return;
      setCategories(catData.categories ?? []);
      setBudgets(budData.budgets ?? []);
      setTransactions(trxData.transactions ?? []);
      setReport(repData ?? null);
      setMembers(memData.members ?? []);

      if (activeWorkspace.tipe === "PERSONAL") {
        setGoals(specData.goals ?? []);
        setIuran([]);
      } else {
        setIuran(specData.iuran ?? []);
        setGoals([]);
      }
    } catch (err) {
      if (version !== dataVersion.current) return;
      const message = err instanceof Error ? err.message : "Gagal memuat data.";
      setLoadError(message);
      notify(message, true);
    } finally {
      if (version === dataVersion.current) setLoadingData(false);
      if (!tourOpenRef.current) await fetchSqlLogs();
    }
  }, [activeWorkspace, filters, fetchSqlLogs, notify]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (user && activeWorkspace) {
      loadWorkspaceData();
    }
  }, [user, activeWorkspace, loadWorkspaceData]);

  async function handleDemoSwitch(userId: number) {
    await tourFetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demoUserId: userId }),
    });
    setFilters({ q: "", categoryId: "", tipe: "", status: "", from: "", to: "" });
    setAccountPopoverOpen(false);
    setMobileWsSheetOpen(false);
    await loadSession();
    notify("Akun aktif diperbarui.");
  }

  async function handleLogout() {
    ++logoutVersion.current; ++sessionVersion.current; ++dataVersion.current; ++logVersion.current;
    try {
      const response = await tourFetch("/api/auth/session", { method: "DELETE" });
      if (!response.ok) throw new Error("Gagal mengakhiri sesi. Coba lagi.");
    } finally {
      setUser(null);
      setTutorialOpen(false);
      setQuickAddOpen(false); setVoiceOpen(false); setSqlOpen(false);
      setSearchOpen(false); setShowNewOrg(false); setMobileWsSheetOpen(false);
      setCategories([]); setBudgets([]); setTransactions([]); setGoals([]); setIuran([]); setMembers([]);
      setReport(null); setLoadError(null); setLoadingData(false); setSqlLogs([]);
      setActiveTab("overview");
      setFilters({ q: "", categoryId: "", tipe: "", status: "", from: "", to: "" });
      setWorkspaces([]);
      setActiveWsId(null);
      setAccountPopoverOpen(false);
    }
  }

  async function handleDemoReset() {
    announceSimulationReset();
    await handleLogout();
    setDemoUsers([]);
    await loadSession();
    setToast(null);
    setTourOpen(true);
  }

  useTourAction("create-org", payload => {
    setNewOrgName(String(payload.workspaceName || "Panitia Demo ITSEWU"));
    setNewOrgMode("AJUKAN"); setNewOrgIuran(true); setNewOrgStarters(true); setShowNewOrg(true);
  }, () => submitTourForm("new-org-form"));

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    setCreatingOrg(true);
    try {
      const res = await tourFetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: newOrgName,
          mode_anggota: newOrgMode,
          iuran_aktif: newOrgIuran,
          starter_categories: newOrgStarters,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setShowNewOrg(false);
      setMobileWsSheetOpen(false);
      setNewOrgName("");
      await loadSession();
      setActiveWsId(data.workspace.workspace_id);
      finishTourAction("create-org");
      notify(`Ruang kerja organisasi "${data.workspace.nama}" dibuat.`);
    } catch (err) {
      finishTourAction("create-org", err);
      notify(err instanceof Error ? err.message : "Gagal membuat organisasi.", true);
    } finally {
      setCreatingOrg(false);
    }
  }

  async function handleQuickApprove(id: number, action: "APPROVE" | "REJECT") {
    try {
      const res = await tourFetch(`/api/transactions/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      notify(
        action === "APPROVE"
          ? `Transaksi #${id} disetujui.`
          : `Transaksi #${id} ditolak.`,
        false,
        sqlAction
      );
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Gagal memproses transaksi.", true);
    }
  }

  function selectWorkspace(wsId: number) {
    triggerHaptic(10);
    setActiveWsId(wsId);
    setFilters({ q: "", categoryId: "", tipe: "", status: "", from: "", to: "" });
    setMobileWsSheetOpen(false);
  }

  const tourReady = useRef({ workspaceName: activeWorkspace?.nama, tab: activeTab, loading: loadingData, error: loadError });
  tourReady.current = { workspaceName: activeWorkspace?.nama, tab: activeTab, loading: loadingData, error: loadError };

  async function handleTourNavigate(target: {
    workspaceName?: string;
    tab?: TourTabKey;
  }) {
    if (target.workspaceName) {
      let wsMatch = workspaces.find((w) => w.nama === target.workspaceName);
      if (!wsMatch) {
        const res = await tourFetch("/api/auth/session");
        const data = await res.json();
        const freshList: WorkspaceInfo[] = data.workspaces ?? [];
        wsMatch = freshList.find((w) => w.nama === target.workspaceName);
      }
      if (!wsMatch) throw new Error(`Workspace ${target.workspaceName} tidak ditemukan pada akun ini.`);
      if (wsMatch) {
        setActiveWsId(wsMatch.workspace_id);
        // Preserve the reference when filters are already clear. Changing it reloads six endpoints.
        setFilters(prev => loadError || Object.values(prev).some(Boolean)
          ? { q: "", categoryId: "", tipe: "", status: "", from: "", to: "" }
          : prev);
      }
    }
    if (target.tab) setActiveTab(target.tab);
    const deadline = Date.now() + 45000;
    await new Promise(r => setTimeout(r, 300));
    while (tourReady.current.loading || (target.workspaceName && tourReady.current.workspaceName !== target.workspaceName) || (target.tab && tourReady.current.tab !== target.tab)) {
      if (Date.now() > deadline) throw new Error("Gagal memuat workspace simulasi.");
      await new Promise(r => setTimeout(r, 100));
    }
    if (tourReady.current.error) throw new Error(tourReady.current.error);
    await new Promise(r => setTimeout(r, 200));
  }

  const tourOverlayNode = (
    <SqlTourOverlay
      key="sql-tour"
      open={tourOpen}
      isAuthenticated={Boolean(user && activeWorkspace)}
      workspaces={workspaces}
      onClose={() => setTourOpen(false)}
      onShowLogin={handleLogout}
      onOpenTransaction={() => { setPrefillTrx(null); setQuickAddOpen(true); }}
      onDemoReset={handleDemoReset}
      onNavigateUi={handleTourNavigate}
      onDatabaseMutated={async () => {
        // Read-only tour steps only need the report, not another session and full dashboard.
        if (!activeWorkspace) throw new Error("Workspace belum tersedia.");
        const version = dataVersion.current;
        const response = await tourFetch(`/api/reports?workspaceId=${activeWorkspace.workspace_id}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Laporan gagal dimuat.");
        if (version === dataVersion.current) setReport(data);
      }}
    />
  );

  useEffect(() => {
    if (!user || !activeWorkspace || tourOpen) return;
    try { if (localStorage.getItem(`itsewu:tutorial:pending:${user.email}`) === "1") setTutorialOpen(true); } catch {}
  }, [user?.email, activeWorkspace?.workspace_id, tourOpen]);

  function finishTutorial() {
    setTutorialOpen(false);
    if (user) try {
      localStorage.removeItem(`itsewu:tutorial:pending:${user.email}`);
      localStorage.setItem(`itsewu:tutorial:seen:${user.email}`, "1");
    } catch {}
    setActiveTab("overview");
  }

  if (booting) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-7 w-28 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-36 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] animate-pulse" />
          <div className="h-24 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthGate
          key="auth"
          demoUsers={demoUsers}
          onAuthenticated={loadSession}
          onOpenSimulation={() => setTourOpen(true)}
        />
        {tourOverlayNode}
      </MotionConfig>
    );
  }

  if (!activeWorkspace) {
    return (
      <MotionConfig reducedMotion="user">
        <WorkspaceOnboarding key={`setup-${user.user_id}`} user={user} onLogout={handleLogout}
          onCreated={async (id) => {
            try { localStorage.setItem(`itsewu:tutorial:pending:${user.email}`, "1"); } catch {}
            await loadSession(); setActiveWsId(id); setActiveTab("overview");
            if (!tourOpen) setTutorialOpen(true);
          }} />
        {tourOverlayNode}
      </MotionConfig>
    );
  }

  const canCreateTrx =
    activeWorkspace.role === "ADMIN" ||
    (activeWorkspace.tipe === "ORGANISASI" && activeWorkspace.mode_anggota === "AJUKAN");

  const pendingBadge =
    activeWorkspace.tipe === "ORGANISASI" && (report?.pendingCount ?? 0) > 0
      ? report!.pendingCount
      : 0;
  const overdueBadge =
    activeWorkspace.tipe === "ORGANISASI" && (report?.overdueIuran.length ?? 0) > 0
      ? report!.overdueIuran.length
      : 0;

  const desktopNavItems: Array<{
    key: Exclude<TabKey, "more">;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      key: "overview",
      label: "Ringkasan",
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      key: "transactions",
      label: "Transaksi",
      icon: <ArrowLeftRight className="w-4 h-4" />,
      badge: pendingBadge,
    },
    {
      key: "budgets",
      label: activeWorkspace.tipe === "PERSONAL" ? "Limit pocket" : "Anggaran RAB",
      icon: <PieChart className="w-4 h-4" />,
    },
    {
      key: "special",
      label: activeWorkspace.tipe === "PERSONAL" ? "Target tabungan" : "Iuran kas",
      icon:
        activeWorkspace.tipe === "PERSONAL" ? (
          <Target className="w-4 h-4" />
        ) : (
          <Receipt className="w-4 h-4" />
        ),
      badge: overdueBadge,
    },
    {
      key: "master",
      label: activeWorkspace.tipe === "PERSONAL" ? "Master pocket" : "Pos kas & anggota",
      icon: <FolderKanban className="w-4 h-4" />,
    },
    {
      key: "reports",
      label: "Laporan",
      icon: <BarChart3 className="w-4 h-4" />,
    },
  ];

  const tabTitleMap: Record<TabKey, string> = {
    overview: "Ringkasan",
    transactions: "Transaksi",
    budgets: activeWorkspace.tipe === "PERSONAL" ? "Limit pocket" : "Anggaran RAB",
    special: activeWorkspace.tipe === "PERSONAL" ? "Target tabungan" : "Iuran kas",
    master: activeWorkspace.tipe === "PERSONAL" ? "Master pocket" : "Pos kas & anggota",
    reports: "Laporan",
    more: "Lainnya",
  };

  const modeLabel =
    activeWorkspace.tipe === "PERSONAL"
      ? "Pribadi"
      : `Organisasi · ${activeWorkspace.role === "ADMIN" ? "Admin" : "Anggota"}`;

  const isMoreSectionActive =
    activeTab === "more" ||
    activeTab === "special" ||
    activeTab === "master" ||
    (activeTab === "reports" && canCreateTrx);

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-workspace-mode={activeWorkspace.tipe}
        className="min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex"
      >
        {/* Desktop Fixed Sidebar (264px, Stitch Editorial Ledger shell) */}
        <aside className="hidden lg:flex flex-col justify-between w-[264px] shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border-default)] p-5 sticky top-0 h-[100dvh]">
          <div className="space-y-6 overflow-y-auto pr-0.5">
            {/* Brand */}
            <div className="flex items-center gap-2.5 px-1">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0 transition-colors">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <span className="text-base font-semibold tracking-tight text-[var(--ink-primary)] block leading-tight">
                  ITSEWU
                </span>
                <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                  Editorial Ledger
                </span>
              </div>
            </div>

            {/* Workspace Switcher */}
            <div className="space-y-2">
              <div className="space-y-1.5">
                {workspaces.map((ws) => {
                  const isActive = ws.workspace_id === activeWorkspace.workspace_id;
                  const isWsPersonal = ws.tipe === "PERSONAL";
                  const swatchCls = isWsPersonal
                    ? "bg-gradient-to-br from-[#0F5132] to-[#082E1C]"
                    : "bg-gradient-to-br from-[#1E3A5F] to-[#0F2138]";
                  return (
                    <motion.button
                      key={ws.workspace_id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => selectWorkspace(ws.workspace_id)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center gap-2.5 cursor-pointer ${
                        isActive
                          ? "bg-[var(--bg-surface)] border-[var(--accent-border)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(17,24,39,0.04)]"
                          : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white ${swatchCls} ${
                          isActive ? "opacity-100" : "opacity-80"
                        }`}
                      >
                        {isWsPersonal ? (
                          <User className="w-3.5 h-3.5" />
                        ) : (
                          <Building2 className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-xs truncate ${
                            isActive ? "font-semibold text-[var(--ink-primary)]" : "font-medium"
                          }`}
                        >
                          {ws.nama}
                        </div>
                        <div className="text-[10px] text-[var(--ink-muted)] truncate">
                          {isWsPersonal
                            ? "Ruang Pribadi"
                            : `Organisasi · ${ws.role === "ADMIN" ? "Admin" : "Anggota"}`}
                        </div>
                      </div>
                      {isActive && (
                        <span className="w-4 h-4 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowNewOrg(true)}
                className="w-full px-3 py-2 rounded-xl border border-dashed border-[var(--border-default)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Organisasi</span>
              </button>
            </div>

            {/* Primary Navigation with Sliding layoutId Pill */}
            <nav aria-label="Menu utama" className="space-y-0.5">
              <div className="text-[11px] font-medium text-[var(--ink-muted)] px-1 mb-1.5">Menu</div>
              {desktopNavItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition cursor-pointer ${
                      active
                        ? "text-[var(--accent)] font-semibold"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] font-medium"
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="sidebar-active-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-xl bg-[var(--accent-soft)] -z-10"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0 ${
                          item.key === "transactions"
                            ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                            : "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Profile Card + Account Popover */}
          <div
            ref={accountPopoverRef}
            className="relative pt-4 border-t border-[var(--border-default)]"
          >
            {accountPopoverOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[0_12px_32px_rgba(17,24,39,0.12)] p-2 space-y-2 z-40 animate-toast-in">
                <div className="px-2 pt-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1.5">
                    Ganti akun uji
                  </div>
                  <div className="space-y-0.5 max-h-44 overflow-y-auto">
                    {demoUsers.map((du) => {
                      const isCurrent = du.user_id === user.user_id;
                      return (
                        <button
                          key={du.user_id}
                          type="button"
                          onClick={() => handleDemoSwitch(du.user_id)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition cursor-pointer ${
                            isCurrent
                              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                              : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <span className="truncate">{du.nama}</span>
                          {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountPopoverOpen(false);
                      fetchSqlLogs();
                      setTourOpen(false);
                    setSqlOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-[var(--accent)]" />
                    Buka SQL Inspector
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] transition cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar akun
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAccountPopoverOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-[var(--bg-subtle)] transition text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center text-xs font-semibold shrink-0">
                  {getInitials(user.nama)}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {user.nama}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                    {user.email}
                  </div>
                </div>
              </div>
              <ChevronsUpDown className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            </button>
          </div>
        </aside>

        {/* Right Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Sticky Top Header */}
          <header className="safe-top sticky top-0 z-30 bg-[var(--bg-canvas)]/95 backdrop-blur border-b border-[var(--border-default)]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
              {/* Desktop Left */}
              <div className="hidden lg:flex items-center gap-3 min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)] truncate">
                  {tabTitleMap[activeTab]}
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-semibold shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  {modeLabel}
                </span>
              </div>

              {/* Mobile Left: Borderless Ghost Workspace Trigger */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  triggerHaptic(8);
                  setMobileWsSheetOpen((v) => !v);
                }}
                aria-expanded={mobileWsSheetOpen}
                aria-label="Pilih ruang kerja"
                className="lg:hidden flex items-center gap-2.5 min-w-0 -ml-1.5 px-1.5 py-1 rounded-xl hover:bg-[var(--bg-subtle)]/70 active:bg-[var(--bg-subtle)] transition text-left cursor-pointer"
              >
                <span
                  className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0 shadow-[0_4px_10px_-4px_rgba(17,24,39,0.4)] transition-colors duration-300 ${
                    activeWorkspace.tipe === "PERSONAL"
                      ? "bg-gradient-to-br from-[#0F5132] to-[#082E1C]"
                      : "bg-gradient-to-br from-[#1E3A5F] to-[#0F2138]"
                  }`}
                >
                  {activeWorkspace.tipe === "PERSONAL" ? (
                    <User className="w-4 h-4" />
                  ) : (
                    <Building2 className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-sm font-semibold text-[var(--ink-primary)] truncate max-w-[180px] leading-tight">
                      {activeWorkspace.nama}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0 transition-transform duration-200 ${
                        mobileWsSheetOpen ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                  <span className="block text-[11px] text-[var(--ink-muted)] leading-tight truncate mt-0.5">
                    {activeWorkspace.tipe === "PERSONAL"
                      ? "Ruang Pribadi"
                      : `Organisasi · ${activeWorkspace.role === "ADMIN" ? "Admin" : "Anggota"}`}
                  </span>
                </div>
              </motion.button>

              {/* Mobile Right: Simulasi + SQL Buttons */}
              <div className="lg:hidden flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => { setTourOpen(false); setSqlOpen(false); setTutorialOpen(true); }}
                  className="px-2 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)] border border-[var(--accent-border)]">Panduan</button>
                <button
                  type="button"
                  onClick={() => { setSqlOpen(false); setTourOpen((v) => !v); }}
                  aria-label="Mode Simulasi UI dan SQL"
                  title="Mode Simulasi UI + SQL"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold transition cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Simulasi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    fetchSqlLogs();
                    setTourOpen(false);
                    setSqlOpen(true);
                  }}
                  aria-label="Buka SQL Inspector"
                  title="Buka Log Query PostgreSQL"
                  className="tap-target relative p-2 rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] active:bg-[var(--bg-subtle)] transition cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  {sqlLogs.length > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              </div>

              {/* Desktop Right Controls (Proportionate & Clean) */}
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Cari (Ctrl+K)"
                  title="Cari (Ctrl+K)"
                  className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-[var(--bg-subtle)]/70 hover:bg-[var(--bg-subtle)] text-xs text-[var(--ink-muted)] transition cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Cari</span>
                  <kbd className="px-1.5 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[10px] font-mono">
                    Ctrl K
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Ganti tema terang atau gelap"
                  title="Ganti tema"
                  className="p-2 rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition cursor-pointer"
                >
                  <Moon className="w-4 h-4 [[data-theme=dark]_&]:hidden" />
                  <Sun className="w-4 h-4 hidden [[data-theme=dark]_&]:block" />
                </button>

                <button
                  type="button"
                  onClick={() => setPrivacyMode((v) => !v)}
                  aria-label={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
                  title={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
                  className="p-2 rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition cursor-pointer"
                >
                  {privacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>

                <button type="button" onClick={() => { setTourOpen(false); setSqlOpen(false); setTutorialOpen(true); }}
                  className="px-2 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)] border border-[var(--accent-border)]">Panduan</button>
                <button
                  type="button"
                  onClick={() => { setSqlOpen(false); setTourOpen((v) => !v); }}
                  aria-label="Mode Simulasi UI dan SQL"
                  title="Tur Simulasi Live UI + SQL (Demo Dosen)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 text-xs font-semibold transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Simulasi</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    fetchSqlLogs();
                    setTourOpen(false);
                    setSqlOpen(true);
                  }}
                  aria-label="Buka SQL Inspector"
                  title="Buka Log Query PostgreSQL"
                  className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)]/70 hover:bg-[var(--bg-subtle)] text-xs font-mono font-medium text-[var(--ink-secondary)] transition cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>SQL</span>
                  {sqlLogs.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>

                {canCreateTrx && (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setVoiceOpen(true);
                    }}
                    aria-label="Catat via Suara atau Tempel Teks"
                    title="Catat cepat via Suara / Tempel Teks"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 text-xs font-semibold transition cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Suara</span>
                  </motion.button>
                )}

                {canCreateTrx && (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      setPrefillTrx(null);
                      setQuickAddOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Catat transaksi
                  </motion.button>
                )}
              </div>
            </div>
          </header>

          {/* Main Content Canvas with Smooth Tab Transitions */}
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-28 lg:pb-12 space-y-5">
            {/* Mobile Tab Heading (hidden on overview so Hero Card sits cleanly below header) */}
            {activeTab !== "overview" && (
              <div className="lg:hidden">
                <h1 className="text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
                  {tabTitleMap[activeTab]}
                </h1>
              </div>
            )}

            {loadError && !report ? (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-center space-y-3"
              >
                <p className="text-sm font-semibold text-[var(--status-danger)]">
                  Data belum bisa dimuat
                </p>
                <p className="text-xs text-[var(--ink-secondary)] max-w-sm mx-auto">
                  {loadError}. Periksa koneksi database lalu coba lagi.
                </p>
                <button
                  type="button"
                  onClick={() => loadWorkspaceData()}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition active:scale-[0.98] cursor-pointer"
                >
                  Coba lagi
                </button>
              </div>
            ) : loadingData && !report ? (
              activeTab === "overview" ? <DashboardSkeleton /> : <ListSkeleton rows={6} />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeTab}-${activeWorkspace.workspace_id}`}
                  data-tutorial={activeTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === "overview" && (
                    <OverviewTab
                      workspace={activeWorkspace}
                      report={report}
                      budgets={budgets}
                      transactions={transactions}
                      goals={goals}
                      iuran={iuran}
                      privacyMode={privacyMode}
                      onTogglePrivacy={() => setPrivacyMode((v) => !v)}
                      canCreateTrx={canCreateTrx}
                      onNavigate={(t) => setActiveTab(t as TabKey)}
                      onOpenQuickAdd={() => {
                        setPrefillTrx(null);
                        setQuickAddOpen(true);
                      }}
                      onOpenVoice={() => setVoiceOpen(true)}
                      onQuickApprove={handleQuickApprove}
                    />
                  )}

                  {activeTab === "transactions" && (
                    <TransactionsTab
                      workspace={activeWorkspace}
                      categories={categories}
                      transactions={transactions}
                      privacyMode={privacyMode}
                      filters={filters}
                      onFiltersChange={setFilters}
                      onRefresh={loadWorkspaceData}
                      onNotify={notify}
                    />
                  )}

                  {activeTab === "budgets" && (
                    <BudgetsTab
                      workspace={activeWorkspace}
                      categories={categories}
                      budgets={budgets}
                      privacyMode={privacyMode}
                      onRefresh={loadWorkspaceData}
                      onNotify={notify}
                    />
                  )}

                  {activeTab === "master" && (
                    <MasterDataTab
                      workspace={activeWorkspace}
                      categories={categories}
                      members={members}
                      onRefresh={loadWorkspaceData}
                      onRefreshSession={loadSession}
                      onNotify={notify}
                    />
                  )}

                  {activeTab === "special" && (
                    <GoalsIuranTab
                      workspace={activeWorkspace}
                      categories={categories}
                      members={members}
                      goals={goals}
                      iuran={iuran}
                      privacyMode={privacyMode}
                      onRefresh={loadWorkspaceData}
                      onNotify={notify}
                    />
                  )}

                  {activeTab === "reports" && (
                    <ReportsTab
                      workspace={activeWorkspace}
                      report={report}
                      transactions={transactions}
                      privacyMode={privacyMode}
                    />
                  )}

                  {activeTab === "more" && (
                    <MoreMenuTab
                      user={user}
                      demoUsers={demoUsers}
                      workspaces={workspaces}
                      activeWorkspace={activeWorkspace}
                      overdueIuranCount={overdueBadge}
                      sqlLogCount={sqlLogs.length}
                      privacyMode={privacyMode}
                      themePref={themePref}
                      onThemeChange={setTheme}
                      onOpenSearch={() => setSearchOpen(true)}
                      onTogglePrivacy={() => setPrivacyMode((v) => !v)}
                      onSelectTab={(tab) => setActiveTab(tab)}
                      onSelectWorkspace={(wsId) => {
                        selectWorkspace(wsId);
                        setActiveTab("overview");
                      }}
                      onOpenNewOrg={() => setShowNewOrg(true)}
                      onOpenSqlInspector={() => {
                        fetchSqlLogs();
                        setTourOpen(false);
                    setSqlOpen(true);
                      }}
                      onDemoSwitch={handleDemoSwitch}
                      onLogout={handleLogout}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        {/* Mobile Bottom Navigation (5 Slots + Sliding layoutId Indicator + Full-Page "Lainnya") */}
        <nav
          aria-label="Navigasi seluler"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-t border-[var(--border-default)] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-5 items-end gap-1 max-w-md mx-auto">
            {/* 1. Beranda */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setActiveTab("overview")}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                activeTab === "overview"
                  ? "text-[var(--accent)] font-semibold"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {activeTab === "overview" && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-[var(--accent)]"
                />
              )}
              <LayoutDashboard className="w-4 h-4" />
              <span>Beranda</span>
            </motion.button>

            {/* 2. Transaksi */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setActiveTab("transactions")}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                activeTab === "transactions"
                  ? "text-[var(--accent)] font-semibold"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {activeTab === "transactions" && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-[var(--accent)]"
                />
              )}
              <span className="relative">
                <ArrowLeftRight className="w-4 h-4" />
                {pendingBadge > 0 && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[var(--status-warning)]" />
                )}
              </span>
              <span>Transaksi</span>
            </motion.button>

            {/* 3. Center Elevated "+" (or Laporan if read-only member) */}
            {canCreateTrx ? (
              <div className="flex flex-col items-center justify-center -mt-4">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  onClick={() => {
                    triggerHaptic(12);
                    setPrefillTrx(null);
                    setQuickAddOpen(true);
                  }}
                  aria-label="Catat transaksi baru"
                  className="w-12 h-12 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(17,24,39,0.22)] transition cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </motion.button>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => setActiveTab("reports")}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                  activeTab === "reports"
                    ? "text-[var(--accent)] font-semibold"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                {activeTab === "reports" && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={{ type: "spring", stiffness: 450, damping: 34 }}
                    className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-[var(--accent)]"
                  />
                )}
                <BarChart3 className="w-4 h-4" />
                <span>Laporan</span>
              </motion.button>
            )}

            {/* 4. Limit / RAB */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setActiveTab("budgets")}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                activeTab === "budgets"
                  ? "text-[var(--accent)] font-semibold"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {activeTab === "budgets" && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-[var(--accent)]"
                />
              )}
              <PieChart className="w-4 h-4" />
              <span>{activeWorkspace.tipe === "PERSONAL" ? "Limit" : "RAB"}</span>
            </motion.button>

            {/* 5. Lainnya -> Full-Page MoreMenuTab! */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setActiveTab("more")}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${
                isMoreSectionActive
                  ? "text-[var(--accent)] font-semibold"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {isMoreSectionActive && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-[var(--accent)]"
                />
              )}
              <span className="relative">
                <MoreHorizontal className="w-4 h-4" />
                {overdueBadge > 0 && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[var(--status-danger)]" />
                )}
              </span>
              <span>Lainnya</span>
            </motion.button>
          </div>
        </nav>

        {/* Global Search (Ctrl+K) */}
        <GlobalSearch
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          tabs={[
            ...desktopNavItems.map((i) => ({ key: i.key as string, label: i.label })),
            { key: "more", label: "Lainnya" },
          ]}
          transactions={transactions}
          categories={categories}
          members={members}
          privacyMode={privacyMode}
          onGoToTab={(tab) => setActiveTab(tab as TabKey)}
          onPickTransaction={(q) => {
            setFilters({ q, categoryId: "", tipe: "", status: "", from: "", to: "" });
            setActiveTab("transactions");
          }}
          onPickCategory={(id) => {
            setFilters({
              q: "",
              categoryId: String(id),
              tipe: "",
              status: "",
              from: "",
              to: "",
            });
            setActiveTab("transactions");
          }}
        />

        {/* Floating Fintech Workspace Switcher */}
        <WorkspaceSwitcherModal
          open={mobileWsSheetOpen}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspace.workspace_id}
          onSelect={(wsId) => selectWorkspace(wsId)}
          onCreateOrg={() => setShowNewOrg(true)}
          onClose={() => setMobileWsSheetOpen(false)}
        />

        {/* Voice Auto-Detect & Smart Paste Sheet */}
        <VoiceQuickAddSheet
          open={voiceOpen}
          workspace={activeWorkspace}
          categories={categories}
          goals={goals}
          onClose={() => setVoiceOpen(false)}
          onSaved={async (msg) => {
            notify(msg, false, sqlAction);
            await loadWorkspaceData();
          }}
          onEditInFullForm={(intent) => {
            setPrefillTrx(intent);
            setQuickAddOpen(true);
          }}
        />

        {/* Global Quick-Add Transaction Sheet */}
        <QuickTransactionDrawer
          open={quickAddOpen}
          workspace={activeWorkspace}
          categories={categories}
          initialData={prefillTrx}
          onSwitchToVoice={() => setVoiceOpen(true)}
          onClose={() => {
            setQuickAddOpen(false);
            setPrefillTrx(null);
          }}
          onSuccess={async (msg) => {
            notify(msg, false, sqlAction);
            await loadWorkspaceData();
          }}
        />

        {/* New Organization SlideOverSheet */}
        <SlideOverSheet
          open={showNewOrg}
          onClose={() => setShowNewOrg(false)}
          title="Buat ruang kerja organisasi"
          subtitle="Anda otomatis terdaftar sebagai Admin pada organisasi baru ini"
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowNewOrg(false)}
                className="flex-1 py-2.5 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                form="new-org-form"
                disabled={creatingOrg}
                className="flex-1 py-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {creatingOrg ? "Membuat..." : "Buat organisasi"}
              </button>
            </div>
          }
        >
          <form id="new-org-form" onSubmit={handleCreateOrg} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Nama organisasi atau kepanitiaan
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="Mis. Panitia Dies Natalis ITS"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Mode anggota
              </label>
              <select
                value={newOrgMode}
                onChange={(e) => setNewOrgMode(e.target.value as "LIHAT" | "AJUKAN")}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="AJUKAN">AJUKAN — anggota dapat mengajukan transaksi</option>
                <option value="LIHAT">LIHAT — anggota hanya membaca laporan</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newOrgStarters} onChange={e => setNewOrgStarters(e.target.checked)} /> Siapkan kategori awal organisasi</label>
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--ink-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={newOrgIuran}
                onChange={(e) => setNewOrgIuran(e.target.checked)}
              />
              Aktifkan fitur iuran kas anggota
            </label>
          </form>
        </SlideOverSheet>

        {/* Slide-Over SQL Inspector */}
        <SqlInspector
          open={sqlOpen}
          logs={sqlLogs}
          workspace={activeWorkspace}
          onClose={() => setSqlOpen(false)}
          onRefresh={fetchSqlLogs}
          onClear={async () => {
            await tourFetch("/api/sql-logs", { method: "DELETE" });
            setSqlLogs([]);
          }}
          onDatabaseMutated={async () => {
            const version = logoutVersion.current;
            await loadSession();
            if (version === logoutVersion.current) await loadWorkspaceData();
          }}
          onStartTour={() => { setSqlOpen(false); setTourOpen(true); }}
          onDemoReset={handleDemoReset}
        />

        {/* Floating ToastStack */}
        <ToastStack toast={toast} onDismiss={() => setToast(null)} />
      </div>
      <GettingStartedTutorial open={tutorialOpen && !tourOpen} workspace={activeWorkspace}
        onNavigate={setActiveTab} onDone={finishTutorial} />
      {tourOverlayNode}
    </MotionConfig>
  );
}
