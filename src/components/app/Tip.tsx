"use client";

// A small label over something shown as a picture (a flag, a bar in a chart) while the pointer is on it. It's drawn on
// the page's body, so a table that scrolls never cuts it off. Screen readers get the words from the thing itself.

import { useState } from "react";
import { createPortal } from "react-dom";

/** Room kept from the window's sides, about half the widest label. */
const EDGE = 80;
const GAP = 6;

export function Tip({ text, children, className = "" }: { text: string; children: React.ReactNode; className?: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const show = (e: React.PointerEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ x: Math.min(Math.max(r.left + r.width / 2, EDGE), window.innerWidth - EDGE), y: r.top - GAP });
  };
  return (
    <span className={className} onPointerEnter={show} onPointerLeave={() => setAt(null)}>
      {children}
      {at
        ? createPortal(
            <span aria-hidden="true" className="pointer-events-none fixed z-50 w-max max-w-[200px] -translate-x-1/2 -translate-y-full rounded-sm bg-ink px-2 py-1 text-center text-[12px] leading-4 font-medium break-words text-card" style={{ left: at.x, top: at.y }}>
              {text}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
