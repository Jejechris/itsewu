"use client";

import { useEffect, useState } from "react";
import { useMotionValue, useSpring } from "framer-motion";

interface AnimatedNumberProps {
  value: number;
  className?: string;
  showSign?: boolean;
}

const formatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function AnimatedNumber({
  value,
  className = "",
  showSign = false,
}: AnimatedNumberProps) {
  const motionVal = useMotionValue(value);
  const springVal = useSpring(motionVal, {
    stiffness: 180,
    damping: 28,
    mass: 0.7,
  });
  const [display, setDisplay] = useState<number>(Math.round(value));

  useEffect(() => {
    motionVal.set(value);
  }, [value, motionVal]);

  useEffect(() => {
    const unsub = springVal.on("change", (latest) => {
      setDisplay(Math.round(latest));
    });
    return () => unsub();
  }, [springVal]);

  const absFormatted = formatter.format(Math.abs(display));
  const prefix = showSign ? (display < 0 ? "-" : display > 0 ? "+" : "") : "";

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {absFormatted}
    </span>
  );
}
