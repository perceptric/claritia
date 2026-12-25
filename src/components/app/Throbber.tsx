"use client";

// Loading: the six slots of Claritia's mark as blocks that lift in a wave (src/lib/hairline/wave.ts), each lid lit in
// the open page's section hue as it rises. `.throbber` in globals.css runs it; under reduced motion it stands still.

import { WAVE, WAVE_BOX } from "@/lib/hairline/wave";
import { hueVars } from "./Drawing";
import { usePageLook } from "./Hue";

const DEFAULT_SIZE = 112;
/** One round of the wave, as in globals.css. */
const ROUND_MS = 1700;
/** A page's code loads, then its data: the second picture takes over from the first within this. */
const HANDOVER_MS = 300;

let left = -Infinity;

/** Every wave keeps the same time, so one that takes over from another carries on, with no jump and no second fade. */
function join(el: HTMLElement | null) {
  if (!el) return;
  const now = performance.now();
  el.style.setProperty("--at", `${-(now % ROUND_MS)}ms`);
  if (now - left < HANDOVER_MS) el.style.animation = "none";
  return () => {
    left = performance.now();
  };
}

export function Throbber({
  size = DEFAULT_SIZE,
  label = "Loading",
}: {
  size?: number;
  label?: string;
}) {
  const hue = usePageLook()?.hue;
  return (
    <span
      ref={join}
      role="status"
      aria-label={label}
      className="drawing throbber"
      style={hueVars(hue)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${WAVE_BOX} ${WAVE_BOX}`}
        aria-hidden="true"
      >
        {WAVE.map((b, i) => (
          <g key={i} style={{ "--wave": b.wave } as React.CSSProperties}>
            <path d={b.sil} />
            <path className="throbber-lip" d={b.lip} />
          </g>
        ))}
      </svg>
    </span>
  );
}
