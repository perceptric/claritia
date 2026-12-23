"use client";

// Where the picked part sits, at the foot of the canvas (docs/email-editor-framer.md): Email, Section, Column, block.
// Each step picks that part.

import type { EmailDoc } from "@/lib/design/email/doc";
import { KIND_LABEL, kindOf, parentOf } from "@/lib/design/email/tree";
import { ChevronDown } from "../../../Icons";

export function Breadcrumb({ doc, id, count, onPick, onHover }: { doc: EmailDoc; id: string | null; count: number; onPick: (id: string | null) => void; onHover: (id: string | null) => void }) {
  const path: string[] = [];
  for (let at = id; at && at !== "email"; at = parentOf(doc, at)) path.unshift(at);
  const words = (x: string) => {
    const k = kindOf(doc, x);
    return k && k !== "email" ? KIND_LABEL[k] : "Email";
  };
  const step = (key: string, label: string, on: boolean, run: () => void, over: string | null) => (
    <button key={key} type="button" aria-current={on ? "true" : undefined} onClick={run} onPointerEnter={() => onHover(over)} onPointerLeave={() => onHover(null)} className={`h-6 rounded-sm px-1.5 text-[12px] font-medium hover:bg-hover ${on ? "text-ink" : "text-muted hover:text-ink"}`}>
      {label}
    </button>
  );
  return (
    <nav data-canvas-ui="" aria-label="Where it sits" className="absolute bottom-3 left-3 z-[4] flex max-w-[calc(100%-24px)] min-w-0 flex-wrap items-center rounded-sm bg-card p-0.5 shadow-float">
      {step("email", "Email", !path.length, () => onPick(null), null)}
      {path.map((x, i) => (
        <span key={x} className="flex items-center">
          <ChevronDown size={10} className="-rotate-90 text-faint" />
          {step(x, i === path.length - 1 && count > 1 ? `${count} parts` : words(x), i === path.length - 1, () => onPick(x), x)}
        </span>
      ))}
    </nav>
  );
}
