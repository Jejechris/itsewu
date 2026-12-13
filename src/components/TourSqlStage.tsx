"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type { TourQuery } from "@/lib/demo-flow";
import { displaySql, sqlFragments } from "@/lib/sql-presentation";

type Props = {
  title: string;
  queries: TourQuery[];
  automatic: boolean;
  onFinish: () => void;
  onStop: () => void;
};

export function TourSqlStage({ title, queries, automatic, onFinish, onStop }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(!automatic);
  const reduced = useReducedMotion();
  const { log, explanation } = queries[index];
  const sql = displaySql(log);
  const last = index === queries.length - 1;
  const duration = Math.min(11500, 5200 + sql.length * 14);
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => {
      if (last) finish.current();
      else setIndex(index + 1);
    }, duration);
    return () => clearTimeout(timer);
  }, [index, duration, paused, last]);

  return (
    <dialog ref={dialog} aria-labelledby="sql-stage-title"
      onCancel={event => { event.preventDefault(); onStop(); }}
      className="m-auto w-[min(94vw,840px)] max-w-none max-h-[92dvh] rounded-3xl p-0 bg-transparent text-white shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm">
      <motion.section initial={reduced ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }} className="flex flex-col max-h-[92dvh] overflow-hidden rounded-3xl border border-white/15 bg-[#102b29]">
        <header className="flex items-start justify-between gap-3 px-5 py-4 sm:px-7">
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase text-emerald-300">SQL · Kueri {index + 1} dari {queries.length}</p>
            <h2 id="sql-stage-title" className="mt-1 text-lg sm:text-2xl font-semibold leading-tight">{title}</h2>
          </div>
          <button type="button" onClick={onStop} aria-label={automatic ? "Tutup dan hentikan Auto-Play" : "Tutup SQL"}
            className="p-2 rounded-full hover:bg-white/10"><X size={20} /></button>
        </header>
        <div key={index} className="overflow-y-auto min-h-0" aria-live="polite">
          <pre className="bg-[#081b1d] text-[13px] sm:text-[17px] leading-relaxed font-mono whitespace-pre-wrap [overflow-wrap:anywhere] px-5 sm:px-7 py-5 select-text">
            {sql.split("\n").map((line, i) => (
              <motion.span key={i} className="block" initial={reduced ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.09, duration: 0.2 }}>
                {sqlFragments(line).map(({ text, color }, j) => <span key={j} style={{ color }}>{text}</span>)}
              </motion.span>
            ))}
          </pre>
          <motion.p initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
            className="px-5 sm:px-7 py-4 text-[15px] sm:text-lg leading-relaxed text-emerald-50">{explanation}</motion.p>
        </div>
        <div className="h-1 shrink-0 bg-white/10">
          {!paused && !reduced && <motion.div key={index} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
            transition={{ duration: duration / 1000, ease: "linear" }} className="h-full bg-emerald-300 origin-left" />}
        </div>
        <footer className="flex items-center gap-2 p-3 sm:px-7 sm:py-4 text-sm font-semibold">
          <button type="button" disabled={!index} onClick={() => { setPaused(true); setIndex(index - 1); }}
            className="inline-flex items-center py-2 px-1 sm:px-3 disabled:opacity-35 rounded-xl hover:bg-white/10">
            <ChevronLeft size={16} /> Kembali
          </button>
          {automatic && <button type="button" onClick={() => setPaused(!paused)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2.5 hover:bg-white/20">
            {paused ? <Play size={15} /> : <Pause size={15} />}{paused ? "Putar" : "Jeda"}
          </button>}
          <button type="button" onClick={() => last ? onFinish() : setIndex(index + 1)}
            className="ml-auto inline-flex items-center gap-1 rounded-xl bg-emerald-300 text-[#062c26] hover:bg-emerald-200 px-3 py-2.5">
            {last && !automatic ? "Selesai" : "Lanjut"} <ChevronRight size={16} />
          </button>
        </footer>
      </motion.section>
    </dialog>
  );
}
