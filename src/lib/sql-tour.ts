"use client";

import { useEffect, useRef } from "react";

export type TourPayload = Record<string, string | number | boolean>;
type Action = { prepare: (payload: TourPayload) => void; submit: () => void };
const actions = new Map<string, Action>();
let pending: { name: string; resolve: () => void; reject: (e: Error) => void } | null = null;

// The tour uses the same forms and handlers as a normal user.
export function useTourAction(name: string, prepare: (payload: TourPayload) => void, submit: () => void) {
  const latest = useRef({ prepare, submit });
  latest.current = { prepare, submit };
  useEffect(() => {
    const action = { prepare: (payload: TourPayload) => latest.current.prepare(payload), submit: () => latest.current.submit() };
    actions.set(name, action);
    return () => { if (actions.get(name) === action) actions.delete(name); };
  }, [name]);
}
export function finishTourAction(name: string, error?: unknown) {
  if (pending?.name !== name) return;
  if (error) pending.reject(error instanceof Error ? error : new Error(String(error)));
  else pending.resolve();
}
class FormNotReady extends Error {}

export function submitTourForm(id: string) {
  const form = document.getElementById(id) as HTMLFormElement | null;
  if (!form) throw new FormNotReady("Form simulasi belum tersedia.");
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
    ?? document.querySelector<HTMLButtonElement>(`button[form="${id}"][type="submit"]`);
  if (submit?.disabled) throw new FormNotReady("Form belum siap dikirim. Periksa isian lalu lanjutkan.");
  if (!form.reportValidity()) throw new Error("Periksa isian form simulasi.");
  form.requestSubmit();
}
export async function runTourAction(name: string, automatic: boolean, signal: AbortSignal, payload: TourPayload = {}) {
  const deadline = Date.now() + 15000;
  while (!actions.has(name)) {
    if (signal.aborted) throw new Error("Simulasi dihentikan.");
    if (Date.now() > deadline) throw new Error("Halaman belum siap. Coba ulangi langkah ini.");
    await new Promise(r => setTimeout(r, 100));
  }
  await new Promise<void>((resolve, reject) => {
    let autoTimer: ReturnType<typeof setTimeout>;
    let focusTimer: ReturnType<typeof setTimeout>;
    const selectors: Record<string, string> = {
      register: "#auth-form", login: "#auth-form",
      "choose-workspace": "#workspace-onboarding-form", "configure-workspace": "#workspace-onboarding-form", "confirm-workspace": "#workspace-onboarding-form",
      "budget-create": "#budget-create-form", "goal-create": "#goal-create-form", "goal-contribute": "#goal-contrib-form",
      "create-org": "#new-org-form", "add-member": "#member-add-form", "iuran-create": "#iuran-create-form", "insert-tx": "#quick-trx-form", "shift-limit": "#budget-transfer-form",
      "org-approval": "[data-tour-approval]", "iuran-lunas": '[role="alertdialog"]',
    };
    let focused: HTMLElement | null = null;
    let submitted = false;
    const trackSubmit = (event: Event) => {
      if (event.target instanceof HTMLFormElement && event.target.matches(selectors[name] ?? "form")) submitted = true;
    };
    if (automatic) document.addEventListener?.("submit", trackSubmit, true);
    const cleanup = () => {
      document.removeEventListener?.("submit", trackSubmit, true);
      clearTimeout(focusTimer);
      focused?.removeAttribute("data-tour-active");
      clearTimeout(autoTimer);
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      pending = null;
    };
    const fail = (e: Error) => { cleanup(); reject(e); };
    const cancel = () => fail(new Error("Simulasi dihentikan."));
    const timeout = setTimeout(() => fail(new Error("Waktu menunggu habis. Jalankan lagi untuk melanjutkan.")), 180000);
    pending = { name, resolve: () => { cleanup(); resolve(); }, reject: fail };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (signal.aborted) { cancel(); return; }
      actions.get(name)!.prepare(payload);
      focusTimer = setTimeout(() => {
        focused = document.querySelector<HTMLElement>(selectors[name] ?? "form");
        focused?.setAttribute("data-tour-active", "true");
        focused?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 350);
      if (automatic) {
        // Retry readiness only. A submitted form must never be sent twice, even on a slow network.
        const prepared = actions.get(name);
        const submitWhenReady = (retries: number) => {
          if (signal.aborted || submitted) return;
          try {
            if (!prepared || actions.get(name) !== prepared) throw new Error("Halaman berubah. Jalankan langkah ini lagi.");
            prepared.submit();
          } catch (e) {
            if (e instanceof FormNotReady && retries > 0) {
              autoTimer = setTimeout(() => submitWhenReady(retries - 1), 250);
            } else fail(e as Error);
          }
        };
        autoTimer = setTimeout(() => submitWhenReady(20), 2400);
      }
    } catch (e) { fail(e as Error); }
  });
}

export type TourLog = { sql: string; params: unknown[]; label: string; status: string; durationMs: number; error?: string };
let captured: TourLog[] | null = null;
export function beginTourTrace() { captured = []; }
export function endTourTrace() { const logs = captured ?? []; captured = null; return logs; }
export async function tourFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!captured) return fetch(input, init);
  const trace = captured;
  const headers = new Headers(init?.headers);
  headers.set("x-itsewu-tour", "1");
  const response = await fetch(input, { ...init, headers });
  const data = await response.clone().json().catch(() => null);
  if (captured === trace && Array.isArray(data?.__sqlTrace)) captured.push(...data.__sqlTrace);
  return response;
}
