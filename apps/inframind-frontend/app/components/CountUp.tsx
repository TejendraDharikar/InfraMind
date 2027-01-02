"use client";

import { useLayoutEffect, useRef, useState } from "react";

const DURATION_MS = 700;

/** A number that runs from its last value to the new one. Text around it, such as "%", stays. */
export default function CountUp({ value }: { value: string | number }) {
  const text = String(value);
  const [shown, setShown] = useState(text);
  const last = useRef(0);

  // Before the browser paints, so the final number doesn't flash up first.
  useLayoutEffect(() => {
    const match = text.match(/^(-?\d+(?:\.(\d+))?)(.*)$/);
    const from = last.current;
    const to = match ? Number(match[1]) : 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, Math.max(0, now - start) / DURATION_MS);
      if (!match || still || from === to || progress === 1) {
        last.current = to;
        setShown(text);
        return;
      }
      // Fast at first, then easing into the final value.
      last.current = from + (to - from) * (1 - (1 - progress) ** 3);
      setShown(last.current.toFixed(match[2]?.length ?? 0) + match[3]);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [text]);

  return <>{shown}</>;
}
