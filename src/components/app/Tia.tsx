"use client";

// Tia, drawn as Bubble (docs/tia-mascot/index.html, version 3): a green chat bubble with a face, in the style of
// Arrowsterr's Zippie. Her eyes follow the pointer a little and come back to the middle when it rests; she blinks now
// and then. While she works she looks up and to the right, her spark turns and she bobs; when she's done she smiles
// wide for a moment. Nothing else moves, and nothing moves under reduced motion. Like the logo, her colors are the
// brand's own and stay the same in light and dark.

import { useEffect, useId, useRef, useState } from "react";
import { lookAt } from "@/lib/tiaLook";

export type TiaMood = "idle" | "thinking" | "happy";

const GREEN = "#0C8C5E";
const INK = "#0B2A1E";
const PINK = "#FF8FA3";
const GOLD = "#FFC53D";

/** After the pointer rests this long, Tia looks back at the person. */
const REST_MS = 2400;
/** Below this size she's an icon: no cheeks, no spark, no following. */
const SMALL = 22;

type Watcher = (at: { x: number; y: number } | null) => void;
const watchers = new Set<Watcher>();
let rest: ReturnType<typeof setTimeout> | undefined;
const onMove = (e: PointerEvent) => {
  watchers.forEach((w) => w({ x: e.clientX, y: e.clientY }));
  clearTimeout(rest);
  rest = setTimeout(() => watchers.forEach((w) => w(null)), REST_MS);
};
/** One pointer listener for every Tia on the page. */
function watchPointer(w: Watcher) {
  if (!watchers.size)
    window.addEventListener("pointermove", onMove, { passive: true });
  watchers.add(w);
  return () => {
    watchers.delete(w);
    if (!watchers.size) window.removeEventListener("pointermove", onMove);
  };
}
export function Tia({
  size = 28,
  mood = "idle",
  className = "",
  mark = false,
}: {
  size?: number;
  mood?: TiaMood;
  className?: string;
  /** Beside words that already name her: screen readers skip it. */
  mark?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const pupils = useRef<SVGGElement>(null);
  const small = size < SMALL;

  useEffect(() => {
    if (
      small ||
      mood === "thinking" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    return watchPointer((at) => {
      const el = pupils.current;
      const box = svg.current?.getBoundingClientRect();
      if (!el || !box) return;
      if (!at) {
        el.style.transform = "";
        return;
      }
      const { dx, dy } = lookAt(at, box);
      el.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`;
    });
  }, [mood, small]);

  return (
    <svg
      ref={svg}
      viewBox="8 12 104 104"
      width={size}
      height={size}
      {...(mark ? { "aria-hidden": true } : { role: "img", "aria-label": "Tia" })}
      className={`tiab tiab--${mood} shrink-0 ${small ? "tiab--small" : ""} ${className}`}
    >
      <clipPath id={`${id}c`}>
        <rect x="8" y="12" width="104" height="104" />
      </clipPath>
      <g clipPath={`url(#${id}c)`}>
        <g className="tiab__body">
          {/* The bubble, its foot at the bottom left */}
          <path
            d="M34 28 H86 Q104 28 104 46 V82 Q104 100 86 100 H52 L36 114 L38 100 H34 Q16 100 16 82 V46 Q16 28 34 28 Z"
            fill={GREEN}
          />
          {/* Soft shine on the left edge */}
          <path
            d="M26 46 L26 76"
            stroke="#fff"
            strokeOpacity="0.25"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <g className="tiab__eyes">
            <ellipse cx="49" cy="62" rx="8.5" ry="9.5" fill="#fff" />
            <ellipse cx="71" cy="62" rx="8.5" ry="9.5" fill="#fff" />
            <g
              ref={pupils}
              className="tiab__pupils"
              style={
                mood === "thinking"
                  ? { transform: "translate(2.5px, -3px)" }
                  : undefined
              }
            >
              <circle cx="49" cy="63" r="4.6" fill={INK} />
              <circle cx="71" cy="63" r="4.6" fill={INK} />
              <circle cx="50.6" cy="61.2" r="1.6" fill="#fff" />
              <circle cx="72.6" cy="61.2" r="1.6" fill="#fff" />
            </g>
          </g>
          {small ? null : (
            <>
              <ellipse
                cx="39.5"
                cy="75"
                rx="4.5"
                ry="2.6"
                fill={PINK}
                opacity="0.6"
              />
              <ellipse
                cx="80.5"
                cy="75"
                rx="4.5"
                ry="2.6"
                fill={PINK}
                opacity="0.6"
              />
            </>
          )}
          {mood === "happy" ? (
            <path
              d="M53 73 Q60 82 67 73 Z"
              fill={INK}
              stroke={INK}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          ) : mood === "thinking" ? (
            <ellipse cx="61" cy="76" rx="2.6" ry="2.2" fill={INK} />
          ) : (
            <path
              d="M54.5 74 Q60 79 65.5 74"
              fill="none"
              stroke={INK}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
        </g>
        {small ? null : (
          <g className="tiab__spark">
            <path
              d="M98 14c1.3 4.8 2.6 6.1 7.4 7.4-4.8 1.3-6.1 2.6-7.4 7.4-1.3-4.8-2.6-6.1-7.4-7.4 4.8-1.3 6.1-2.6 7.4-7.4z"
              fill={GOLD}
            />
          </g>
        )}
      </g>
    </svg>
  );
}

/** How long Tia smiles wide after she finishes. */
const HAPPY_MS = 1400;

/** Tia where she speaks: thinking while `working`, then a wide smile for a moment when she's done. */
export function TiaAvatar({
  size = 28,
  working = false,
}: {
  size?: number;
  working?: boolean;
}) {
  const [happy, setHappy] = useState(false);
  const was = useRef(working);
  useEffect(() => {
    if (was.current && !working) {
      setHappy(true);
      const t = setTimeout(() => setHappy(false), HAPPY_MS);
      was.current = working;
      return () => clearTimeout(t);
    }
    was.current = working;
  }, [working]);
  return (
    <Tia size={size} mood={working ? "thinking" : happy ? "happy" : "idle"} />
  );
}
