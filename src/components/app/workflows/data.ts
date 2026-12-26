"use client";

// What the Workflows screens read: the workflow with its live version, the names its cards show, and the 7-day
// counts. All through the person's own client, so a workflow outside their workspace reads as not found.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBody } from "@/lib/workflows/check";
import type { Names as WordNames } from "@/lib/workflows/explain";
import type { Seen } from "@/lib/workflows/connect/events";
import type { Body } from "@/lib/workflows/types";
import { cached, must } from "../ui";
import { workspacePeople } from "../shared";
import { byId, type Names } from "./model";
import { UserError } from "@/lib/errors";

export type Workflow = { id: string; name: string; status: "draft" | "live" | "paused"; draft: unknown; draft_revision: number; live_version: number | null; updated_at: string; /** The form it belongs to (234). */ form_id?: string | null; /** A meeting workflow (165): not shown since Scheduling was removed. */ meeting_kind?: string | null };
export type Version = { version: number; note: string | null; published_at: string; published_by: string | null; body: unknown };
export type Stats = { entered: number; active: number; steps: Record<string, number> };

export type Loaded = { wf: Workflow; draft: Body; live: Body | null; versions: Version[]; names: Names; words: WordNames; stats: Stats; /** The form whose own workflow this is (234). */ form: { id: string; name: string; status: string } | null };

/** The names workflows show, shared by the list and every open workflow (`workflow_names:<workspace>`). */
export const loadNames = (sb: SupabaseClient, ws: string): Promise<Names> => cached(`workflow_names:${ws}`, () => readNames(sb, ws));

async function readNames(sb: SupabaseClient, ws: string): Promise<Names> {
  const [forms, people, profiles, chats, events, lists, apiEvents, fields, appEvents] = await Promise.all([
    sb.from("forms").select("id, name").eq("workspace_id", ws).order("name"),
    workspacePeople(sb, ws),
    sb.from("booking_profiles").select("user_id, name").eq("workspace_id", ws),
    sb.from("sources").select("id, name, kind, account").eq("workspace_id", ws).in("kind", ["teams", "discord"]).neq("status", "disconnected").order("created_at"),
    sb.from("sources").select("id, name, kind").eq("workspace_id", ws).in("kind", ["segment", "posthog", "mixpanel", "amplitude"]).neq("status", "disconnected").order("created_at"),
    // Before 151 there are no lists: none to pick.
    sb.from("lists").select("id, name").eq("workspace_id", ws).order("name"),
    // Before 206 there are none.
    sb.rpc("api_event_names", { p_ws: ws }),
    sb.from("fields").select("key, label, type").eq("workspace_id", ws).eq("object", "contact").order("position"),
    // Before 250 there are none.
    sb.rpc("app_events_list", { p_ws: ws }),
  ]);
  const named = new Map(((profiles.data ?? []) as { user_id: string; name: string }[]).map((p) => [p.user_id, p.name]));
  return {
    forms: (must(forms) ?? []) as Names["forms"],
    members: people.map((p) => ({ id: p.id, email: p.email, name: named.get(p.id) || p.email.replace(/@.*/, "") })),
    events: ((events.data ?? []) as { id: string; name: string; kind: string }[]).map((c) => ({ id: c.id, kind: c.kind, name: c.name })),
    chats: ((chats.data ?? []) as { id: string; name: string; kind: string; account: string | null }[]).map((c) => ({ id: c.id, kind: c.kind, name: c.name })),
    lists: (lists.data ?? []) as { id: string; name: string }[],
    apiEvents: ((apiEvents.data ?? []) as { name: string; properties: Record<string, unknown> | null }[]).map((e) => ({ name: e.name, properties: e.properties })),
    appEvents: (appEvents.data ?? []) as Seen[],
    fields: ((fields.data ?? []) as { key: string; label: string; type: string }[]).map((f) => ({ key: `contact.f.${f.key}`, label: f.label, group: "Contact" as const, type: f.type === "number" ? ("number" as const) : ("text" as const) })),
  };
}

export const wordsOf = (n: Names): WordNames => ({ lists: byId(n.lists ?? []), forms: byId(n.forms), people: { owner: "the contact owner", ...byId(n.members) }, chats: byId(n.chats ?? []), events: byId(n.events ?? []) });

/** A workflow with its versions, names and counts, all asked for at once. */
export async function loadWorkflow(sb: SupabaseClient, ws: string, id: string): Promise<Loaded> {
  const [row, versions, names, stats] = await Promise.all([
    sb.from("workflows").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle(),
    sb.from("workflow_versions").select("version, note, published_at, published_by, body").eq("workflow_id", id).order("version", { ascending: false }).limit(50),
    loadNames(sb, ws),
    sb.rpc("workflow_stats", { p_id: id }),
  ]);
  const wf = must(row) as Workflow | null;
  if (!wf) throw new UserError("Workflow not found.");
  const form = wf.form_id ? (must(await sb.from("forms").select("id, name, status").eq("id", wf.form_id).maybeSingle()) as Loaded["form"]) : null;
  const vs = (must(versions) ?? []) as Version[];
  const liveRow = wf.live_version ? vs.find((v) => v.version === wf.live_version) : null;
  return {
    wf,
    draft: cleanBody(wf.draft),
    live: liveRow ? cleanBody(liveRow.body) : null,
    versions: vs,
    names,
    words: wordsOf(names),
    form,
    stats: (stats.data as Stats | null) ?? { entered: 0, active: 0, steps: {} },
  };
}
