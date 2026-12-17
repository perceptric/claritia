"use client";

// A meeting type's workflows (docs/email-workflows-plan.md): its own six meeting workflows (218), each with its switch
// (the three that carry the calendar invite stay on), and any other workflow that starts when this type is booked.
// Edit opens one in Workflows; Add workflow makes a workflow for this type; Open in Workflows shows them all there.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isRequiredFlow, meetingFlowsPayload } from "@/lib/workflows/meetingFlows";
import { cleanBody } from "@/lib/workflows/check";
import { Lock, Plus } from "../../Icons";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, invalidate, Loading, must, Toggle, useQuery, type ViewProps } from "../ui";
import { createStart } from "../workflows/NewWorkflow";
import { TextLink } from "./panel";

type Flow = { id: string; name: string; status: string; kind: string | null };

/** The type's own meeting workflows, made now when it has none, then the other workflows booked for it. */
export async function typeFlows(sb: SupabaseClient, ws: string, type: string): Promise<Flow[]> {
  const own = must(await sb.rpc("meeting_type_flows", { p_ws: ws, p_type: type, p_items: meetingFlowsPayload() })) as Flow[] | null;
  const more = await sb.from("workflows").select("id, name, status, draft").eq("workspace_id", ws).eq("trigger_kind", "meeting").is("meeting_kind", null);
  const booked = ((more.data ?? []) as { id: string; name: string; status: string; draft: unknown }[]).filter((w) => {
    const t = cleanBody(w.draft).trigger;
    return t.kind === "meeting" && t.types.includes(type);
  });
  return [...(own ?? []), ...booked.map((w) => ({ id: w.id, name: w.name, status: w.status, kind: null }))];
}

export function TypeWorkflows({ sb, ws, type, navigate }: { sb: SupabaseClient; ws: string; type: string; navigate: ViewProps["navigate"] }) {
  const flows = useQuery(`type_flows:${ws}:${type}`, () => typeFlows(sb, ws, type), { staleMs: 0 });
  const setOn = async (f: Flow, on: boolean) => {
    try {
      await flows.mutate(
        (list) => list.map((x) => (x.id === f.id ? { ...x, status: on ? "live" : "paused" } : x)),
        async () => void must(await sb.rpc("workflow_set_status", { p_id: f.id, p_status: on ? "live" : "paused" })),
      );
      invalidate(`workflows_home:${ws}`);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const add = async () => {
    try {
      const made = await createStart(sb, ws, "meeting", null, [type]);
      navigate(made.route, made.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  if (flows.error) return <ErrorNote message={flows.error} onRetry={flows.reload} />;
  if (!flows.data) return <Loading />;
  return (
    <div className="flex flex-col gap-1">
      {flows.data.map((f) => {
        const required = isRequiredFlow(f.kind);
        return (
          <span key={f.id} data-type-flow={f.kind ?? f.id} className="flex min-h-8 items-center gap-2.5 text-[12.5px] text-ink">
            <span className="min-w-0 flex-1 break-words">{f.name}</span>
            {required ? <Lock size={12} className="shrink-0 text-faint" aria-label="Sends the calendar invite" /> : null}
            <Button size="sm" variant="plain" onClick={() => navigate("workflows", f.id)}>
              Edit
            </Button>
            {f.status === "draft" ? <span className="w-9 text-[12px] text-faint">Draft</span> : <Toggle label={`${f.name} on`} on={f.status === "live"} disabled={required} onChange={(on) => void setOn(f, on)} />}
          </span>
        );
      })}
      <span className="flex flex-wrap items-center gap-3 pt-1">
        <Button size="sm" variant="ghost" onClick={() => void add()}>
          <Plus size={13} /> Add workflow
        </Button>
        <TextLink onClick={() => navigate("workflows")}>Open in Workflows</TextLink>
      </span>
    </div>
  );
}
