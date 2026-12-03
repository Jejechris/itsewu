"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

interface SlideOverSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl";
}

const WIDTH_MAP: Record<NonNullable<SlideOverSheetProps["maxWidth"]>, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
};

export function SlideOverSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "md",
}: SlideOverSheetProps) {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end"
        >
          {/* Animated Backdrop */}
          <motion.div
            key="sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#111827]/35 backdrop-blur-[1.5px]"
          />

          {/* Spring-Animated Sheet Container */}
          <motion.div
            key="sheet-panel"
            initial={isDesktop ? { x: "100%", opacity: 0.9 } : { y: "100%", opacity: 0.95 }}
            animate={isDesktop ? { x: 0, opacity: 1 } : { y: 0, opacity: 1 }}
            exit={isDesktop ? { x: "100%", opacity: 0.85 } : { y: "100%", opacity: 0.9 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className={`relative z-10 w-full ${WIDTH_MAP[maxWidth]} bg-[var(--bg-surface)] rounded-t-2xl sm:rounded-none sm:border-l border-[var(--border-default)] flex flex-col max-h-[92dvh] sm:max-h-full sm:h-full shadow-2xl`}
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-[var(--border-default)]" />
            </div>

            {/* Header */}
            <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)] truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Tutup ${title}`}
                className="p-1.5 -mr-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">{children}</div>

            {/* Sticky Footer */}
            {footer && (
              <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
