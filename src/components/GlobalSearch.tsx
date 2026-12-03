"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Search, Tag, User, Receipt, CornerDownLeft } from "lucide-react";
import type { CategoryItem, MemberItem, TransactionItem } from "@/types/itsewu";
import { formatDateID, formatRupiah } from "@/lib/format";
import { triggerHaptic } from "@/lib/haptics";

export interface GlobalSearchTab {
  key: string;
  label: string;
}

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
  tabs: GlobalSearchTab[];
  transactions: TransactionItem[];
  categories: CategoryItem[];
  members: MemberItem[];
  privacyMode: boolean;
  onGoToTab: (tab: string) => void;
  onPickTransaction: (query: string) => void;
  onPickCategory: (categoryId: number) => void;
}

interface ResultItem {
  id: string;
  group: "Halaman" | "Transaksi" | "Kategori" | "Anggota";
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  run: () => void;
}

export function GlobalSearch({
  open,
  onClose,
  tabs,
  transactions,
  categories,
  members,
  privacyMode,
  onGoToTab,
  onPickTransaction,
  onPickCategory,
}: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setCursor(0);
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [open]);

  const results = useMemo<ResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const items: ResultItem[] = [];

    const matchedTabs = tabs.filter((t) => !q || t.label.toLowerCase().includes(q));
    for (const t of matchedTabs.slice(0, q ? 3 : 6)) {
      items.push({
        id: `tab-${t.key}`,
        group: "Halaman",
        icon: <ArrowRight className="w-4 h-4" />,
        title: t.label,
        subtitle: "Buka halaman",
        run: () => onGoToTab(t.key),
      });
    }

    if (!q) return items;

    const trx = transactions
      .filter((t) =>
        [t.keterangan, t.nama_kategori, t.nama_detail, t.dicatat_oleh]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      )
      .slice(0, 6);
    for (const t of trx) {
      items.push({
        id: `trx-${t.transaction_id}`,
        group: "Transaksi",
        icon: <Receipt className="w-4 h-4" />,
        title: `${t.nama_kategori}${t.nama_detail ? ` · ${t.nama_detail}` : ""}`,
        subtitle: `${formatDateID(t.tanggal)} · ${
          privacyMode ? "Rp ••••" : formatRupiah(t.amount)
        } · ${t.keterangan || "Tanpa catatan"}`,
        run: () => onPickTransaction(t.keterangan || t.nama_kategori),
      });
    }

    const cats = categories.filter((c) => c.nama.toLowerCase().includes(q)).slice(0, 4);
    for (const c of cats) {
      items.push({
        id: `cat-${c.category_id}`,
        group: "Kategori",
        icon: <Tag className="w-4 h-4" />,
        title: c.nama,
        subtitle: "Lihat transaksi kategori ini",
        run: () => onPickCategory(c.category_id),
      });
    }

    const mems = members
      .filter((m) => m.nama.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
      .slice(0, 4);
    for (const m of mems) {
      items.push({
        id: `mem-${m.user_id}`,
        group: "Anggota",
        icon: <User className="w-4 h-4" />,
        title: m.nama,
        subtitle: `${m.role === "ADMIN" ? "Admin" : "Anggota"} · ${m.email}`,
        run: () => onGoToTab("master"),
      });
    }

    return items;
  }, [query, tabs, transactions, categories, members, privacyMode, onGoToTab, onPickTransaction, onPickCategory]);

  function choose(item: ResultItem) {
    triggerHaptic(8);
    onClose();
    item.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      const item = results[cursor];
      if (item) {
        e.preventDefault();
        choose(item);
      }
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  let lastGroup = "";

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="gs-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-[#111827]/35 backdrop-blur-[2px]"
          />
          <motion.div
            key="gs-card"
            role="dialog"
            aria-modal="true"
            aria-label="Pencarian global"
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="fixed inset-x-3 top-16 sm:max-w-lg sm:mx-auto z-50 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[0_20px_50px_-12px_rgba(17,24,39,0.28)] overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCursor(0);
                }}
                onKeyDown={onKeyDown}
                placeholder="Cari transaksi, kategori, anggota, atau halaman"
                aria-label="Kata kunci pencarian"
                className="flex-1 min-w-0 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <kbd className="hidden sm:inline-flex px-1.5 py-0.5 rounded-md border border-[var(--border-default)] text-[10px] font-mono text-[var(--ink-muted)]">
                Esc
              </kbd>
            </div>

            <div className="max-h-[60dvh] overflow-y-auto p-2">
              {results.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-[var(--ink-muted)]">
                  Tidak ada hasil untuk &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <ul role="listbox" className="space-y-0.5">
                  {results.map((item, idx) => {
                    const showGroup = item.group !== lastGroup;
                    lastGroup = item.group;
                    const active = idx === cursor;
                    return (
                      <li key={item.id} role="presentation">
                        {showGroup && (
                          <div className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                            {item.group}
                          </div>
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={active}
                          onMouseEnter={() => setCursor(idx)}
                          onClick={() => choose(item)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${
                            active ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              active
                                ? "bg-[var(--accent)] text-white"
                                : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-[var(--ink-primary)] truncate">
                              {item.title}
                            </span>
                            {item.subtitle && (
                              <span className="block text-[11px] text-[var(--ink-muted)] truncate">
                                {item.subtitle}
                              </span>
                            )}
                          </span>
                          {active && (
                            <CornerDownLeft className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
