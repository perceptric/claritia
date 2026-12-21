// Ported from Hairline (github.com/lucasmarkes/hairline, MIT © Lucas Marques; the notice is in ./LICENSE), cut down:
// a figure brings its own engine, its accessible name and its own range for the one number intensity sets, instead
// of Hairline's table of its own figures. Everything else is as in the original's create().

import { inject } from "./styles.ts";
import {
  LAP,
  tour,
  type FigureHandle,
  type FigureMount,
  type Readout,
  type Tour,
  type TourHandle,
} from "./stage.ts";

export type HairlineOptions = {
  /** How strongly the figure answers the pointer, from 0 (subtle) to 1 (strong). Default 0.5. */
  intensity?: number;
  /** "auto" follows the page (`data-theme="dark"` on an ancestor). */
  theme?: "auto" | "light" | "dark";
  label?: string;
  onRead?: (text: string) => void;
  /** Walks the figure's tour on its own until a pointer arrives. Off unless true; rests under reduced motion. */
  play?: boolean;
};

export type Figure = {
  update(options: HairlineOptions): void;
  destroy(): void;
};

/** A figure: its engine, what it's called, and its number at intensity 0, 0.5 and 1. */
export type Spec = {
  id: string;
  label: string;
  /** The read-out at rest. */
  rest?: string;
  engine: FigureMount;
  range: readonly [number, number, number];
  /** Where play stops, in viewBox units; null leaves the stage. */
  tour?: Tour;
};

/** The figure's own number for an intensity: two straight lines meeting at 0.5. */
export function parameter(range: Spec["range"], value: unknown): number {
  const n =
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(1, Math.max(0, value))
      : 0.5;
  const [lo, mid, hi] = range;
  const v =
    n <= 0.5
      ? lo + (n / 0.5) * (mid - lo)
      : mid + ((n - 0.5) / 0.5) * (hi - mid);
  return Math.round(v * 1000) / 1000;
}

const NS = "http://www.w3.org/2000/svg";

export function create(
  spec: Spec,
  el: HTMLElement,
  options?: HairlineOptions,
): Figure {
  const opts: HairlineOptions = { ...options };
  const doc = el.ownerDocument;
  const root = el.getRootNode();
  inject(
    root.nodeType === 9 || "host" in root
      ? (root as Document | ShadowRoot)
      : doc,
  );
  el.setAttribute("data-hairline", spec.id);
  el.setAttribute("role", "img");
  const dress = () => {
    if (opts.theme === "light" || opts.theme === "dark")
      el.setAttribute("data-hairline-theme", opts.theme);
    else el.removeAttribute("data-hairline-theme");
    el.setAttribute("aria-label", opts.label ?? spec.label);
  };
  dress();

  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 400 320");
  svg.setAttribute("aria-hidden", "true");
  el.appendChild(svg);

  let text: string | null = null;
  const read: Readout = {
    get textContent() {
      return text;
    },
    set textContent(value) {
      const next = value ?? "";
      if (next === text) return;
      text = next;
      try {
        opts.onRead?.(next);
      } catch (err) {
        setTimeout(() => {
          throw err;
        });
      }
    },
  };

  let value = parameter(spec.range, opts.intensity);
  let playing: TourHandle | null =
    opts.play === true ? tour(el, spec.tour ?? LAP) : null;
  let engine: FigureHandle;
  try {
    engine = spec.engine({ stage: el, svg, read }, value);
  } catch (err) {
    playing?.stop();
    throw err;
  }
  if (text === null) read.textContent = spec.rest ?? "rest";

  let dead = false;
  return {
    update(next) {
      if (dead) return;
      Object.assign(opts, next);
      const v = parameter(spec.range, opts.intensity);
      if (v !== value) {
        value = v;
        engine.set(v);
      }
      if ((opts.play === true) !== !!playing) {
        playing?.stop();
        playing = opts.play === true ? tour(el, spec.tour ?? LAP) : null;
      }
      dress();
    },
    destroy() {
      if (dead) return;
      dead = true;
      playing?.stop();
      playing = null;
      engine.destroy();
      svg.remove();
      for (const a of [
        "data-hairline",
        "data-hairline-theme",
        "role",
        "aria-label",
      ])
        el.removeAttribute(a);
    },
  };
}
