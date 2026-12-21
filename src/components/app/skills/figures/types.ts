// A skill's figure (docs/tia-skills-plan.md Part 5.4): an isometric line drawing on Hairline's engine (src/lib/hairline)
// that answers the pointer. Each skill has its own, drawn for it; none of Hairline's own figures is used.

import type { Tour } from "../../../../lib/hairline/stage.ts";
import type { FigureMount } from "../../../../lib/hairline/stage.ts";

export type SkillFigure = {
  /** What the drawing is, for screen readers: one plain sentence. */
  label: string;
  /** The one number intensity sets, at 0, 0.5 and 1. */
  range: readonly [number, number, number];
  /** Where the unseen pointer stops when the figure plays: viewBox points (400 × 320), null to leave. */
  tour: readonly ([number, number] | null)[];
  mount: FigureMount;
};

export type { Tour };
