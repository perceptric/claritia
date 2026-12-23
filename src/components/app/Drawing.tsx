"use client";

// The drawing on a first screen or a search that finds nothing (docs/brand.md, Drawings): a Hairline line figure that
// answers the pointer (drawings.ts says which). Its lit part takes the open page's section hue (.drawing in
// globals.css). The words beside it say everything, so screen readers skip it.

import { DRAWINGS, type DrawingKind } from "./drawings";
import { HairlineFigure } from "./Figure";
import type { Hue } from "@/lib/nav";
import { usePageLook } from "./Hue";

export type { DrawingKind };

const DEFAULT_SIZE = 260;

export function Drawing({
  kind,
  size = DEFAULT_SIZE,
  hue: own,
}: {
  kind: DrawingKind;
  /** Its width in px; it is four fifths as tall. */
  size?: number;
  /** Its own hue, for a feature shown away from its section; the open page's when left out. */
  hue?: Hue;
}) {
  const page = usePageLook()?.hue;
  const hue = own ?? page;
  const tint =
    hue && hue !== "gray"
      ? {
          "--drawing-hue": `var(--color-${hue})`,
          "--drawing-wash": `var(--color-${hue}-wash)`,
        }
      : {};
  return (
    <div
      data-drawing={kind}
      aria-hidden="true"
      className="drawing max-w-full shrink-0"
      style={{ width: size, ...tint } as React.CSSProperties}
    >
      <HairlineFigure id={kind} load={DRAWINGS[kind]} />
    </div>
  );
}
