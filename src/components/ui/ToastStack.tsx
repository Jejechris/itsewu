"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastStackProps {
  toast: { msg: string; isError: boolean; action?: ToastAction } | null;
  onDismiss: () => void;
}

export function ToastStack({ toast, onDismiss }: ToastStackProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:w-96 z-[60] animate-toast-in"
    >
      <div
        className={`rounded-xl border px-4 py-3 flex items-start gap-3 shadow-[0_10px_28px_rgba(17,24,39,0.12)] ${
          toast.isError
            ? "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]"
            : "bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-primary)]"
        }`}
      >
        {toast.isError ? (
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--status-danger)]" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[var(--status-positive)]" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-xs sm:text-[13px] font-medium leading-relaxed">{toast.msg}</p>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick();
                onDismiss();
              }}
              className="mt-1 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              {toast.action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="tap-target p-0.5 rounded text-current opacity-60 hover:opacity-100 transition cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
