"use client";

import type { PointerEvent, ReactNode } from "react";

/**
 * Turns its content a little towards the mouse. The angles are passed on as
 * --rx and --ry; `.tilt` in motion.css applies them. Touch does nothing.
 */
export default function Tilt({
  children,
  className = "",
  degrees = 8,
}: {
  children: ReactNode;
  className?: string;
  degrees?: number;
}) {
  const turn = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const frame = event.currentTarget;
    const { left, top, width, height } = frame.getBoundingClientRect();
    const x = (event.clientX - left) / width - 0.5;
    const y = (event.clientY - top) / height - 0.5;
    frame.style.setProperty("--ry", `${(x * degrees).toFixed(2)}deg`);
    frame.style.setProperty("--rx", `${(-y * degrees).toFixed(2)}deg`);
  };
  const rest = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.removeProperty("--ry");
    event.currentTarget.style.removeProperty("--rx");
  };

  return (
    <div onPointerMove={turn} onPointerLeave={rest} className={`tilt-frame ${className}`}>
      <div className="tilt">{children}</div>
    </div>
  );
}
