"use client";

// The parts a side panel is made of: closed sections with an icon tile, a title and one gray line saying what's set,
// one open at a time; a footer pinned to the panel's bottom; and the mono eyebrow over a panel's title. They came
// from Scheduling's panels, which went with Scheduling.

import { useEffect, useRef } from "react";
import { ChevronDown, Lock } from "../Icons";

/** The summary line's color: fine, needs a look (amber) or wrong (red). */
const SUMMARY_TONE = { fine: "text-muted", warn: "text-butter", bad: "text-rose" } as const;

/** A panel section: a 58 px row with its icon, title and summary; the body shows when it's the open one. */
export function PanelSection({
  icon,
  title,
  summary,
  open,
  onToggle,
  locked = false,
  tone,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  summary: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  locked?: boolean;
  /** The summary says something needs a look (amber) or is wrong (red). */
  tone?: "warn" | "bad";
  children: React.ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  // The section that opens comes into view, so its body is never below the fold.
  // Only a section opened by a click: one open when the panel first shows stays where it is.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (!open) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [open]);
  return (
    <section ref={box} className="scroll-my-2 border-b border-line">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[58px] w-full items-center gap-[12px] px-[16px] py-[9px] text-left transition-colors duration-[120ms] hover:bg-paper">
        <span className={`flex size-[30px] shrink-0 items-center justify-center rounded-lg transition-colors duration-[120ms] [&_svg]:size-[14px] ${open ? "bg-tile text-ink shadow-tile" : "bg-paper-deep text-body"}`}>{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-[6px] text-[13px] font-medium text-ink">
            {title}
            {locked ? <Lock size={11} className="text-faint" /> : null}
          </span>
          <span className={`flex min-w-0 items-center gap-1.5 truncate text-[12px] ${SUMMARY_TONE[tone ?? "fine"]}`}>{summary}</span>
        </span>
        <ChevronDown size={14} className={`text-faint transition-transform duration-[200ms] ease-out ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? <div className={`anim-rise-sm flex flex-col gap-[14px] pt-[2px] pr-[20px] pb-[18px] pl-[58px] ${locked ? "pointer-events-none opacity-60" : ""}`}>{children}</div> : null}
    </section>
  );
}

/** The footer pinned to a panel's bottom. */
export function PanelFooter({ children }: { children: React.ReactNode }) {
  return <div className="flex shrink-0 items-center gap-[8px] border-t border-line bg-card px-[16px] py-[12px]">{children}</div>;
}

/** The mono eyebrow over a panel's title. */
export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[11px] tracking-[0.06em] text-muted uppercase">{children}</span>;
}
