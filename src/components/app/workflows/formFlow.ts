// A form's own workflow on the screens (234, docs/forms-guided.md): the word for its state, and turning it on or off.
// It has no Draft or Pause of its own: it's On, Off, or waiting for its form to be published.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { dbError } from "@/lib/errors";
import { postJson, type Tone } from "../ui";

export type FlowState = { status: "draft" | "live" | "paused"; /** Whether its form was never published. */ formDraft: boolean };

export function flowWord(f: FlowState): [string, Tone] {
  if (f.status === "live") return ["On", "green"];
  if (f.status === "paused") return ["Off", "gray"];
  return f.formDraft ? ["Starts on publish", "amber"] : ["Not started", "amber"];
}

/** On for the switch: sending, or about to with the form. */
export const flowOn = (f: FlowState) => f.status === "live" || (f.status === "draft" && f.formDraft);

/**
 * Turns it on or off. On publishes what's saved when it never ran or changed since; with the form still a draft it
 * waits for the form instead. Throws with words a person can read.
 */
export async function setFlow(o: { sb: SupabaseClient; session: Session; id: string; on: boolean; formDraft: boolean; /** It has edits the live version doesn't, or never ran. */ stale: boolean }): Promise<FlowState["status"]> {
  if (o.on && !o.formDraft && o.stale) {
    await postJson<{ version: number }>(o.session, "/api/workflows/publish", { workflowId: o.id });
    return "live";
  }
  const { error } = await o.sb.rpc("workflow_set_status", { p_id: o.id, p_status: o.on ? "live" : "paused" });
  if (error) throw dbError(error);
  return !o.on ? "paused" : o.formDraft ? "draft" : "live";
}
