import { inTime } from "../src/lib/inTime.ts";

// A test's own /pattern/ runs here, on the runner every team shares. One written badly (or to be slow) can take hours on
// a short text and nothing else would run, so each match has a moment, far more than a real one needs.

const MATCH_MS = 250;

/** A pattern that ran out of time: the step fails at once, trying again would only take as long. */
export class SlowPattern extends Error {}

export function matches(re: RegExp, text: string): boolean {
  const hit = inTime(() => re.test(text), MATCH_MS);
  if (hit === null) throw new SlowPattern(`The pattern ${re} takes too long. Use a simpler one.`);
  return hit;
}
