// Workflows' one list (docs/email-workflows-plan.md): every workflow and every one-time send, in folders. A one-time
// send is an email that sends once (emails kind broadcast); the rest are workflows. Meeting workflows made for one
// meeting type (218) sit under that type's row.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBody } from "@/lib/workflows/check";
import { triggerTitle } from "@/lib/workflows/explain";
import { flowKeys } from "@/lib/workflows/meetingFlows";
import { startingItems } from "@/lib/workflows/templates";
import type { Step, Trigger } from "@/lib/workflows/types";
import { must } from "../ui";
import { dayWords } from "../emails/ListBar";
import { ensureMeetingSetup } from "./meetingSetup";

export type FlowStatus = "draft" | "live" | "paused";
export type FlowRow = { id: string; name: string; status: FlowStatus; folder_id: string | null; meeting_kind: string | null; meeting_type_id?: string | null; draft: unknown; updated_at: string };
export type SendRow = { id: string; name: string; subject: string; status: string; updated_at: string; first_sent: string | null; send_at: string | null; sent: number; opened: number; clicked: number };
export type FolderRow = { id: string; name: string; position: number };
export type MeetingType = { id: string; name: string };
export type ListData = { flows: FlowRow[]; sends: SendRow[]; sendFolders: Record<string, string | null>; folders: FolderRow[]; types: MeetingType[] };
export type Stat = { active: number; sent: number; opened: number; clicked: number };
export type Stats = Record<string, Stat>;

/** One row of the list: a workflow, or a one-time send. */
export type Item = {
  key: string;
  kind: "workflow" | "send";
  id: string;
  name: string;
  status: string;
  folder: string | null;
  trigger: Trigger | null;
  emails: number;
  changed: string;
  meetingKind: string | null;
  typeId: string | null;
  send: SendRow | null;
};

export type ListTab = "all" | "live" | "scheduled" | "paused" | "draft";
export const LIST_TABS: ListTab[] = ["all", "live", "scheduled", "paused", "draft"];
export const TAB_LABEL: Record<ListTab, string> = { all: "All", live: "Live", scheduled: "Scheduled", paused: "Paused", draft: "Drafts" };
/** A one-time send that's going out counts as Live; one that went shows under All only. */
const IN_TAB: Record<ListTab, (s: string) => boolean> = {
  all: () => true,
  live: (s) => s === "live" || s === "sending" || s === "testing",
  scheduled: (s) => s === "scheduled",
  paused: (s) => s === "paused",
  draft: (s) => s === "draft",
};
export const inTab = (tab: ListTab, status: string) => IN_TAB[tab](status);

const FLOW_COLS = "id, name, status, folder_id, meeting_kind, draft, updated_at";

/** Every step, the ones inside branches, splits and waits included. */
const allSteps = (steps: Step[]): Step[] =>
  steps.flatMap((s) => {
    if (s.kind === "branch" || s.kind === "wait_until") return [s, ...allSteps(s.yes), ...allSteps(s.no)];
    if (s.kind === "split") return [s, ...allSteps(s.a), ...allSteps(s.b)];
    return [s];
  });

/** How many emails a workflow sends. */
export const emailCount = (draft: unknown) => allSteps(cleanBody(draft).steps).filter((s) => s.kind === "email" || s.kind === "meeting_email").length;

export async function loadList(sb: SupabaseClient, ws: string): Promise<ListData> {
  // Folders from the old groups the first time (100), the two starting form drafts (119), and the meeting workflows
  // with their emails, each meeting type's own included (164, 165, 218). Each call that fails leaves what's there.
  const started = await sb.rpc("workflow_folders_start", { p_ws: ws });
  if (!started.error) await sb.rpc("workflow_defaults", { p_ws: ws, p_items: startingItems() });
  await ensureMeetingSetup(sb, ws);
  const flowsQuery = (cols: string) => sb.from("workflows").select(cols).eq("workspace_id", ws).order("created_at");
  const [withType, sends, sendFolders, folders, types] = await Promise.all([
    flowsQuery(`${FLOW_COLS}, meeting_type_id`),
    sb.rpc("email_campaigns", { p_ws: ws }),
    sb.from("emails").select("id, folder_id").eq("workspace_id", ws).eq("kind", "broadcast"),
    sb.from("workflow_folders").select("id, name, position").eq("workspace_id", ws).order("position"),
    sb.from("meeting_types").select("id, name").eq("workspace_id", ws).order("created_at"),
  ]);
  // Before 218 there's no meeting_type_id, and one-time sends have no folder: the list reads without them.
  const flows = withType.error ? await flowsQuery(FLOW_COLS) : withType;
  const placed = (sendFolders.data ?? []) as { id: string; folder_id: string | null }[];
  return {
    flows: (must(flows) ?? []) as unknown as FlowRow[],
    sends: (sends.data ?? []) as SendRow[],
    sendFolders: Object.fromEntries(placed.map((r) => [r.id, r.folder_id])),
    folders: (folders.data ?? []) as FolderRow[],
    types: (types.data ?? []) as MeetingType[],
  };
}

/** The workflows and one-time sends as one list, the latest change first. */
export function itemsOf(d: ListData): Item[] {
  const flows = d.flows.map(
    (f): Item => ({
      key: `w:${f.id}`,
      kind: "workflow",
      id: f.id,
      name: f.name,
      status: f.status,
      folder: f.folder_id,
      trigger: cleanBody(f.draft).trigger,
      emails: emailCount(f.draft),
      changed: f.updated_at,
      meetingKind: f.meeting_kind,
      typeId: f.meeting_type_id ?? null,
      send: null,
    }),
  );
  const sends = d.sends.map(
    (s): Item => ({ key: `s:${s.id}`, kind: "send", id: s.id, name: s.name, status: s.status, folder: d.sendFolders[s.id] ?? null, trigger: null, emails: 1, changed: s.updated_at, meetingKind: null, typeId: null, send: s }),
  );
  return [...flows, ...sends].sort((a, b) => (b.changed ?? "").localeCompare(a.changed ?? ""));
}

/** What starts it: the trigger, or when a one-time send goes. */
export function startsWords(it: Item): string {
  if (it.trigger) return triggerTitle(it.trigger);
  const s = it.send;
  if (s?.first_sent && s.status === "sent") return `Sent once, ${dayWords(s.first_sent)}`;
  if (s?.send_at && s.status === "scheduled") return `Sends once, ${dayWords(s.send_at, true)}`;
  return "Sends once";
}

/**
 * The people in each workflow now (workflows_overview), and how many of its emails went, were opened and were
 * clicked: the emails a published version sends (workflow_emails), or the System emails a meeting workflow sends.
 * Opens and clicks from bots don't count. A number that can't be read shows as none; it never stops the list.
 */
export async function loadStats(sb: SupabaseClient, ws: string, flows: FlowRow[]): Promise<Stats> {
  const [overview, sent, system] = await Promise.all([
    sb.rpc("workflows_overview", { p_ws: ws }),
    sb.from("workflow_emails").select("workflow_id, email_id").in("workflow_id", flows.map((r) => r.id)),
    sb.from("emails").select("id, system_key").eq("workspace_id", ws).eq("kind", "system"),
  ]);
  const active = (overview.data ?? {}) as Record<string, { active?: number }>;
  const links = (sent.data ?? []) as { workflow_id: string; email_id: string }[];
  const sys = (system.data ?? []) as { id: string; system_key: string }[];
  const messages = (ids: string[]) => sb.from("email_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("test", false).in("email_id", ids).not("sent_at", "is", null);
  const counted = (r: { error: unknown; count: number | null }) => (r.error ? 0 : (r.count ?? 0));
  const each = await Promise.all(
    flows.map(async (r) => {
      const keys: string[] = r.meeting_kind ? flowKeys(cleanBody(r.draft)) : [];
      const ids = [...new Set([...links.filter((l) => l.workflow_id === r.id).map((l) => l.email_id), ...sys.filter((m) => keys.includes(m.system_key)).map((m) => m.id)])];
      const none = [0, 0, 0];
      const [s = 0, o = 0, c = 0] = ids.length
        ? (await Promise.all([messages(ids), messages(ids).not("first_open_at", "is", null).eq("bot_open", false), messages(ids).not("first_click_at", "is", null)])).map(counted)
        : none;
      return [r.id, { active: active[r.id]?.active ?? 0, sent: s, opened: o, clicked: c }] as const;
    }),
  );
  return Object.fromEntries(each);
}

/** An item's numbers: a one-time send's own, a workflow's from the stats. */
export function numbersOf(it: Item, stats: Stats | undefined): Stat | undefined {
  if (it.send) return { active: 0, sent: it.send.sent, opened: it.send.opened, clicked: it.send.clicked };
  return stats?.[it.id];
}

/** One row, or one meeting type with its workflows under it, in the order the list shows them. */
export type Line = { item: Item } | { type: MeetingType; items: Item[] };

/** The items in order, each meeting type's workflows gathered under the type where the first of them was. */
export function linesOf(items: Item[], types: MeetingType[]): Line[] {
  const known = new Map(types.map((t) => [t.id, t]));
  const typed = (it: Item) => (it.typeId ? known.get(it.typeId) : undefined);
  return items.reduce<{ lines: Line[]; seen: Set<string> }>(
    (acc, it) => {
      const t = typed(it);
      if (!t) return { ...acc, lines: [...acc.lines, { item: it }] };
      if (acc.seen.has(t.id)) return acc;
      acc.seen.add(t.id);
      return { ...acc, lines: [...acc.lines, { type: t, items: items.filter((x) => x.typeId === t.id) }] };
    },
    { lines: [], seen: new Set() },
  ).lines;
}
