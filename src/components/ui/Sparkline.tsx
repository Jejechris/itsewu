"use client";

import { useId } from "react";

interface SparklineProps {
  values: number[];
  className?: string;
  label?: string;
}

/** Tiny dependency-free SVG trend line. Hidden when there is no movement to show. */
export function Sparkline({ values, className = "", label = "Tren" }: SparklineProps) {
  const gradId = useId();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return null;

  const w = 96;
  const h = 28;
  const pad = 3;
  const stepX = (w - pad * 2) / (values.length - 1);
  const scaleY = (v: number) => pad + (1 - (v - min) / (max - min)) * (h - pad * 2);
  const pts = values.map((v, i) => [pad + i * stepX, scaleY(v)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad},${h - pad} ${line} ${(w - pad).toFixed(1)},${h - pad}`;
  const [lx, ly] = pts[pts.length - 1];

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      preserveAspectRatio="none"
    >
      <title>{label}</title>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradId})`} />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={lx} cy={ly} r="2.2" fill="currentColor" />
    </svg>
  );
}
