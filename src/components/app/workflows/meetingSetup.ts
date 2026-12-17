"use client";

// Each workspace's meeting emails and meeting workflows (docs/workflows-plan.md, Part A): the System emails (164), then
// the meeting workflows (165), with the reminder times the workspace's first meeting type has today. Since 218 each
// meeting type has its own six, and Pick a time stays one per workspace: a type that has none yet gets them here.
// Called when Workflows or Emails opens. A call that fails (before 164 or 165) leaves everything as it was: the meeting
// worker then sends as it always did.

import type { SupabaseClient } from "@supabase/supabase-js";
import { SYSTEM_KEYS, systemEnsurePayload } from "@/lib/meetings/systemEmails";
import { hourly, MEETING_FLOW_KINDS, meetingFlowsPayload, RETIRED_STARTING, TYPE_FLOW_KINDS } from "@/lib/workflows/meetingFlows";

/** How many meeting workflows a workspace has once set up: each type's six and Pick a time, or the seven shared ones. */
const expectedFlows = (types: number) => (types ? types * TYPE_FLOW_KINDS.length + 1 : MEETING_FLOW_KINDS.length);


export async function ensureMeetingSetup(sb: SupabaseClient, ws: string): Promise<void> {
  try {
    const [sys, flows, t] = await Promise.all([
      sb.from("emails").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind", "system"),
      sb.from("workflows").select("id", { count: "exact", head: true }).eq("workspace_id", ws).not("meeting_kind", "is", null),
      sb.from("meeting_types").select("settings").eq("workspace_id", ws).order("created_at"),
    ]);
    if (!sys.error && (sys.count ?? 0) < SYSTEM_KEYS.length) await sb.rpc("system_email_ensure", { p_ws: ws, p_rows: systemEnsurePayload() });
    if (flows.error || (flows.count ?? 0) >= expectedFlows((t.data ?? []).length)) return;
    const rem = ((t.data ?? [])[0] as { settings?: { reminders?: unknown[] } } | undefined)?.settings?.reminders;
    const times = Array.isArray(rem) ? hourly(rem) : undefined;
    await sb.rpc("meeting_flows_ensure", { p_ws: ws, p_items: meetingFlowsPayload(times?.length ? times : undefined), p_retire: RETIRED_STARTING });
  } catch {
    /* the next open tries again */
  }
}
