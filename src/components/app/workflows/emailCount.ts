import { cleanBody } from "../../../lib/workflows/check.ts";
import type { Step } from "../../../lib/workflows/types.ts";

/** Every step, the ones inside branches, splits and waits included. */
const allSteps = (steps: Step[]): Step[] =>
  steps.flatMap((s) => {
    if (s.kind === "branch" || s.kind === "wait_until") return [s, ...allSteps(s.yes), ...allSteps(s.no)];
    if (s.kind === "split") return [s, ...allSteps(s.a), ...allSteps(s.b)];
    return [s];
  });

/** How many emails a workflow sends. */
export const emailCount = (draft: unknown) => allSteps(cleanBody(draft).steps).filter((s) => s.kind === "email" || s.kind === "reply" || s.kind === "team").length;
