// Workflows' one list (docs/email-workflows-plan.md): every workflow and every one-time send, in folders. A one-time
// send is an email that sends once (emails kind broadcast); the rest are workflows. The meeting workflows (165, 218)
// went with Scheduling: they stay in the database, left out of the list, and never run. An email an app sends by its ID
// (docs/transactional-build.md) is a row too, beside the transactional workflows (docs/transactional-workflows.md).

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBody, removedTrigger } from "@/lib/workflows/check";
import { triggerTitle } from "@/lib/workflows/explain";
import { startingItems } from "@/lib/workflows/templates";
import { isTx } from "@/lib/workflows/tx";
import type { Step, Trigger } from "@/lib/workflows/types";
import { must } from "../ui";
import { dayWords } from "../emails/ListBar";
import type { TxEmail } from "../emails/tx/shared";
import { isQuiet, type Seen } from "@/lib/workflows/connect/events";

export type FlowStatus = "draft" | "live" | "paused";
export type FlowRow = { id: string; name: string; status: FlowStatus; folder_id: string | null; meeting_kind: string | null; draft: unknown; updated_at: string; live_version?: number | null; /** The form it belongs to (234), and that form's state. */ form_id?: string | null; forms?: { status: string } | null };
export type SendRow = { id: string; name: string; subject: string; status: string; updated_at: string; first_sent: string | null; send_at: string | null; sent: number; opened: number; clicked: number };
export type FolderRow = { id: string; name: string; position: number };
export type TxRowItem = TxEmail & { folder_id?: string | null };
export type ListData = { flows: FlowRow[]; sends: SendRow[]; sendFolders: Record<string, string | null>; folders: FolderRow[]; tx: TxRowItem[]; /** Regular events that stopped coming (250). */ quiet?: string[] };
export type Stat = { active: number; sent: number; opened: number; clicked: number };
export type Stats = Record<string, Stat>;

/** One row of the list: a workflow, a one-time send, or an email an app sends by its ID. */
export type Item = {
  key: string;
  kind: "workflow" | "send" | "email";
  id: string;
  name: string;
  status: string;
  folder: string | null;
  trigger: Trigger | null;
  emails: number;
  changed: string;
  send: SendRow | null;
  /** The email an app sends by its ID. */
  tx?: TxRowItem;
  /** Sends transactional emails: that email, or a workflow marked Transactional. */
  transactional: boolean;
  /** The app used to send its event, and stopped. */
  quiet?: boolean;
  /** A form's own workflow (234): its form, whether that form was never published, and whether this ever ran. */
  form?: { id: string; draft: boolean; ran: boolean };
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

const FLOW_COLS = "id, name, status, folder_id, meeting_kind, draft, updated_at, live_version, form_id, forms(status)";

/** Every step, the ones inside branches, splits and waits included. */
const allSteps = (steps: Step[]): Step[] =>
  steps.flatMap((s) => {
    if (s.kind === "branch" || s.kind === "wait_until") return [s, ...allSteps(s.yes), ...allSteps(s.no)];
    if (s.kind === "split") return [s, ...allSteps(s.a), ...allSteps(s.b)];
    return [s];
  });

/** How many emails a workflow sends. */
export const emailCount = (draft: unknown) => allSteps(cleanBody(draft).steps).filter((s) => s.kind === "email" || s.kind === "reply" || s.kind === "team").length;

export async function loadList(sb: SupabaseClient, ws: string): Promise<ListData> {
  // Folders from the old groups the first time (100) and the two starting form drafts (119). Each call that fails
  // leaves what's there.
  const started = await sb.rpc("workflow_folders_start", { p_ws: ws });
  if (!started.error) await sb.rpc("workflow_defaults", { p_ws: ws, p_items: startingItems() });
  const [flows, sends, sendFolders, folders, tx, seen] = await Promise.all([
    sb.from("workflows").select(FLOW_COLS).eq("workspace_id", ws).order("created_at"),
    sb.rpc("email_campaigns", { p_ws: ws }),
    sb.from("emails").select("id, folder_id").eq("workspace_id", ws).eq("kind", "broadcast"),
    sb.from("workflow_folders").select("id, name, position").eq("workspace_id", ws).order("position"),
    sb.rpc("transactional_overview", { p_ws: ws }),
    sb.rpc("app_events_list", { p_ws: ws }),
  ]);
  const placed = (sendFolders.data ?? []) as { id: string; folder_id: string | null }[];
  return withoutMeetings({
    flows: (must(flows) ?? []) as unknown as FlowRow[],
    sends: (sends.data ?? []) as SendRow[],
    sendFolders: Object.fromEntries(placed.map((r) => [r.id, r.folder_id])),
    folders: (folders.data ?? []) as FolderRow[],
    tx: (tx.data ?? []) as TxRowItem[],
    quiet: ((seen.data ?? []) as Seen[]).filter((s) => isQuiet(s, Date.now())).map((s) => s.name),
  });
}

/** A meeting workflow (165, 218), or one that starts on a meeting: Scheduling was removed, so it's left out. */
export const isMeetingFlow = (f: Pick<FlowRow, "meeting_kind" | "draft">) => !!f.meeting_kind || removedTrigger(f.draft);

/**
 * The list without the meeting workflows, and without a folder that held only them (the Meetings folder); a folder
 * that also holds anything else stays.
 */
export function withoutMeetings(d: ListData): ListData {
  const flows = d.flows.filter((f) => !isMeetingFlow(f));
  const kept = new Set([...flows.map((f) => f.folder_id), ...Object.values(d.sendFolders), ...d.tx.map((e) => e.folder_id ?? null)]);
  const emptied = new Set(d.flows.filter(isMeetingFlow).map((f) => f.folder_id).filter((id): id is string => !!id && !kept.has(id)));
  return { ...d, flows, folders: d.folders.filter((f) => !emptied.has(f.id)) };
}

/** The workflows, one-time sends and transactional emails as one list, the latest change first. */
export function itemsOf(d: ListData): Item[] {
  const flows = d.flows.map((f): Item => {
    const body = cleanBody(f.draft);
    return { key: `w:${f.id}`, kind: "workflow", id: f.id, name: f.name, status: f.status, folder: f.folder_id, trigger: body.trigger, emails: emailCount(f.draft), changed: f.updated_at, send: null, transactional: isTx(body), ...(body.trigger.kind === "event" && d.quiet?.includes(body.trigger.name) ? { quiet: true } : {}), ...(f.form_id ? { form: { id: f.form_id, draft: f.forms?.status === "draft", ran: !!f.live_version } } : {}) };
  });
  const sends = d.sends.map(
    (s): Item => ({ key: `s:${s.id}`, kind: "send", id: s.id, name: s.name, status: s.status, folder: d.sendFolders[s.id] ?? null, trigger: null, emails: 1, changed: s.updated_at, send: s, transactional: false }),
  );
  const tx = d.tx.map(
    (e): Item => ({ key: `t:${e.id}`, kind: "email", id: e.id, name: e.name, status: "live", folder: e.folder_id ?? null, trigger: null, emails: 1, changed: e.updated_at, send: null, tx: e, transactional: true }),
  );
  return [...flows, ...sends, ...tx].sort((a, b) => (b.changed ?? "").localeCompare(a.changed ?? ""));
}

/** What starts it: the trigger, or when a one-time send goes. */
export function startsWords(it: Item): string {
  if (it.trigger) return triggerTitle(it.trigger);
  if (it.tx) return "API call";
  const s = it.send;
  if (s?.first_sent && s.status === "sent") return `Sent once, ${dayWords(s.first_sent)}`;
  if (s?.send_at && s.status === "scheduled") return `Sends once, ${dayWords(s.send_at, true)}`;
  return "Sends once";
}

/**
 * The people in each workflow now (workflows_overview), and how many of its emails went, were opened and were
 * clicked: the emails a published version sends (workflow_emails).
 * Opens and clicks from bots don't count. A number that can't be read shows as none; it never stops the list.
 */
export async function loadStats(sb: SupabaseClient, ws: string, flows: { id: string }[], tx: { id: string }[] = []): Promise<Stats> {
  const [overview, sent] = await Promise.all([
    sb.rpc("workflows_overview", { p_ws: ws }),
    flows.length ? sb.from("workflow_emails").select("workflow_id, email_id").in("workflow_id", flows.map((r) => r.id)) : { data: [] },
  ]);
  const active = (overview.data ?? {}) as Record<string, { active?: number }>;
  // An email an app sends by its ID counts its own sends.
  const links = [...((sent.data ?? []) as { workflow_id: string; email_id: string }[]), ...tx.map((e) => ({ workflow_id: e.id, email_id: e.id }))];
  const messages = (ids: string[]) => sb.from("email_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("test", false).in("email_id", ids).not("sent_at", "is", null);
  const counted = (r: { error: unknown; count: number | null }) => (r.error ? 0 : (r.count ?? 0));
  const each = await Promise.all(
    [...flows, ...tx].map(async (r) => {
      const ids = [...new Set(links.filter((l) => l.workflow_id === r.id).map((l) => l.email_id))];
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
