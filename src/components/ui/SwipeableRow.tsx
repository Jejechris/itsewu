"use client";

import { useRef, useState, type ReactNode } from "react";
import { motion, useAnimationControls, type PanInfo } from "framer-motion";
import { triggerHaptic } from "@/lib/haptics";

export interface SwipeAction {
  label: string;
  tone: "positive" | "danger" | "neutral";
  onClick: () => void;
}

interface SwipeableRowProps {
  children: ReactNode;
  /** Revealed by swiping left. */
  actions?: SwipeAction[];
  /** Fired by swiping right, then the row snaps back. */
  onSwipeRight?: () => void;
  /** When true, omits outer rounded corners so rows sit flush inside a grouped card. */
  flush?: boolean;
}

const ACTION_WIDTH = 78;

const toneClass: Record<SwipeAction["tone"], string> = {
  positive: "bg-[var(--status-positive)] text-white",
  danger: "bg-[var(--status-danger)] text-white",
  neutral: "bg-[var(--ink-secondary)] text-white",
};

export function SwipeableRow({
  children,
  actions = [],
  onSwipeRight,
  flush = false,
}: SwipeableRowProps) {
  const controls = useAnimationControls();
  const [open, setOpen] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const justDragged = useRef(false);

  const revealWidth = actions.length * ACTION_WIDTH;

  if (revealWidth === 0 && !onSwipeRight) {
    return <>{children}</>;
  }

  async function snapTo(x: number) {
    await controls.start({
      x,
      transition: { type: "spring", stiffness: 460, damping: 38 },
    });
    if (x === 0) setRevealing(false);
  }

  function handleDragEnd(_: unknown, info: PanInfo) {
    window.setTimeout(() => {
      justDragged.current = false;
    }, 60);

    const dx = info.offset.x;
    if (open) {
      if (dx > 36) {
        setOpen(false);
        void snapTo(0);
      } else {
        void snapTo(-revealWidth);
      }
      return;
    }
    if (dx < -48 && revealWidth > 0) {
      triggerHaptic(8);
      setOpen(true);
      void snapTo(-revealWidth);
    } else if (dx > 72 && onSwipeRight) {
      triggerHaptic(8);
      onSwipeRight();
      void snapTo(0);
    } else {
      void snapTo(0);
    }
  }

  return (
    <div className={`relative overflow-hidden ${flush ? "" : "rounded-2xl"}`}>
      {revealWidth > 0 && (
        <div
          className="absolute inset-y-0 right-0 flex"
          style={{ width: revealWidth, visibility: revealing ? "visible" : "hidden" }}
          aria-hidden={!open}
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                triggerHaptic(10);
                setOpen(false);
                void snapTo(0);
                a.onClick();
              }}
              className={`h-full text-xs font-semibold cursor-pointer ${toneClass[a.tone]}`}
              style={{ width: ACTION_WIDTH }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      <motion.div
        drag="x"
        dragDirectionLock
        dragElastic={0.12}
        dragConstraints={{ left: -revealWidth, right: onSwipeRight ? 90 : 0 }}
        animate={controls}
        onDragStart={() => {
          justDragged.current = true;
          setRevealing(true);
        }}
        onDragEnd={handleDragEnd}
        onClickCapture={(e) => {
          if (justDragged.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        className="relative bg-[var(--bg-surface)]"
      >
        {children}
      </motion.div>
    </div>
  );
}
