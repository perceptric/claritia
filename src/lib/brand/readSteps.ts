// The brand reader's steps (docs/brand-reader.md), shown live on the brand card and in sign-up. The runner saves each
// step's state on the kit (`brand_kits.read_steps`) as it goes; the screen polls it.

export const READ_STEPS = [
  { id: "site", label: "Importing your website" },
  { id: "colors", label: "Matching your colors and fonts" },
  { id: "parts", label: "Detecting components" },
  { id: "assets", label: "Saving your logo and images" },
  { id: "voice", label: "Analyzing your voice" },
] as const;

export type ReadStepId = (typeof READ_STEPS)[number]["id"];
export type ReadStepState = "waiting" | "running" | "done" | "failed";
export type ReadSteps = Partial<Record<ReadStepId, { state: ReadStepState; at: string; note?: string }>>;

const STEP_IDS: readonly string[] = READ_STEPS.map((s) => s.id);
const STATES: readonly string[] = ["waiting", "running", "done", "failed"];
const NOTE_MAX = 200;

export const isStepId = (v: unknown): v is ReadStepId => typeof v === "string" && STEP_IDS.includes(v);

/** The steps as saved, with anything odd left out, so a bad row never breaks the card. */
export function cleanSteps(raw: unknown): ReadSteps {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).flatMap(([id, v]) => {
      const s = v as { state?: unknown; at?: unknown; note?: unknown } | null;
      if (!isStepId(id) || !s || typeof s.state !== "string" || !STATES.includes(s.state)) return [];
      return [[id, { state: s.state as ReadStepState, at: String(s.at ?? ""), ...(typeof s.note === "string" && s.note ? { note: s.note.slice(0, NOTE_MAX) } : {}) }]];
    }),
  );
}

/** Each step in order with its state; a step not reached yet is waiting. */
export const stepList = (steps: ReadSteps) => READ_STEPS.map((s) => ({ ...s, state: steps[s.id]?.state ?? ("waiting" as ReadStepState), note: steps[s.id]?.note }));

/** The read is still going while any step runs, or some have finished and others haven't started. */
export function stillReading(steps: ReadSteps): boolean {
  const list = stepList(steps);
  if (list.some((s) => s.state === "running")) return true;
  const started = list.some((s) => s.state !== "waiting");
  return started && list.some((s) => s.state === "waiting");
}
