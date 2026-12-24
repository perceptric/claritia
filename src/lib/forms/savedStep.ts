// The page a saved fill stopped on ("Save and finish later"), as it's kept with the draft (form_drafts.step, 0 to 100).

import type { Form } from "./schema.ts";

const MOST = 100;

/**
 * The page number to keep. An older form counts its steps. A Studio form has one step, and its pages are in its HTML
 * (or one a question), so its number is only held to what the table takes; the form opens the nearest page it has.
 */
export function savedStep(step: unknown, body: Pick<Form, "steps" | "page">): number {
  const n = Math.round(Number(step));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, body.page ? MOST : Math.max(body.steps.length - 1, 0));
}
