"use client";

import type { ImportState } from "@/lib/business/importState";
import { AiAvatar } from "../Ai";
import { StepMark } from "../brand/BrandCard";

const ROWS = 4;
const FADE = 0.2;
const STAGGER_S = 0.1;

/** An import while it runs: Tia at work, its two steps, and `rows` that shimmer where the first suggestions will be. */
export function ImportProgress({ site, phase, rows }: { site: string; phase: ImportState["phase"]; rows: boolean }) {
  const finding = phase === "finding";
  const steps = [
    { label: "Opening your website", state: finding ? "done" : "running" },
    { label: "Finding offers, audiences and proof", state: finding ? "running" : "waiting" },
  ];
  return (
    <section aria-label="Import progress" aria-busy="true" className="anim-rise-sm flex min-w-0 flex-col gap-4 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex min-w-0 items-start gap-3">
        <AiAvatar size={36} working />
        <div className="flex min-w-0 flex-col gap-2.5">
          <h3 className="text-[16px] font-bold tracking-[-0.018em] break-words text-ink">Importing {site}</h3>
          <ol aria-live="polite" className="flex flex-col gap-2">
            {steps.map((s) => (
              <li key={s.label} className={`flex min-w-0 items-center gap-2 text-[13px] ${s.state === "waiting" ? "text-muted" : "text-ink"}`}>
                <StepMark state={s.state} />
                <span className="min-w-0 break-words">{s.label}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {rows ? (
        <div aria-hidden="true" className="flex flex-col gap-2.5">
          {Array.from({ length: ROWS }, (_, i) => (
            <div key={i} className="anim-shimmer h-10 rounded-md bg-paper-deep" style={{ opacity: 1 - i * FADE, animationDelay: `${i * STAGGER_S}s` }} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
