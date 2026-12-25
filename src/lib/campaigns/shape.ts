// Campaigns that Tia plans (docs/tia-campaigns-plan.md, 216): the shapes and the cleaning of what comes in, shared
// by Tia's tools, the screens and the tests. Data only, so the browser can load it.

import { isUuid } from "../uuid.ts";

export const PLAN_STATUSES = ["planning", "running", "done"] as const;
export const ITEM_KINDS = ["email", "social", "blog", "form", "page", "workflow", "meeting", "other"] as const;
/** The kinds a new piece can be: "meeting" stays only on pieces saved before Scheduling was removed. */
export const NEW_ITEM_KINDS = ITEM_KINDS.filter((k) => k !== "meeting");
export const ITEM_APPS = ["claritia", "capybaroar", "arrowsterr"] as const;
export const ITEM_STATUSES = ["idea", "draft", "ready", "scheduled", "live", "done", "failed"] as const;
export const NOTE_KINDS = ["goal", "audience", "lesson", "fact"] as const;

export type PlanStatus = (typeof PLAN_STATUSES)[number];
export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemApp = (typeof ITEM_APPS)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type NoteKind = (typeof NOTE_KINDS)[number];
export type MadeBy = "tia" | "person";

export type Plan = {
  id: string;
  workspace_id: string;
  name: string;
  status: PlanStatus;
  starts_on: string | null;
  ends_on: string | null;
  owner_id: string | null;
  goal: string;
  goal_count: number | null;
  brief: string;
  tag: string;
  audience: string[];
  channels: string[];
  made_by: MadeBy;
  created_at: string;
  updated_at: string;
};
export type Item = {
  id: string;
  plan_id: string;
  kind: ItemKind;
  app: ItemApp;
  title: string;
  channel: string;
  goes_out: string | null;
  status: ItemStatus;
  ref: string;
  note: string;
  made_by: MadeBy;
  position: number;
  updated_at: string;
  /** 219: who must approve it before it goes out, and when they did. */
  approver?: string | null;
  approved_at?: string | null;
};
export type Task = { id: string; plan_id: string; text: string; done: boolean; who: string; due: string | null; position: number };

// Campaigns as projects (219, docs/campaigns-notion-plan.md).
export const TASK_STATUSES = ["todo", "doing", "review", "blocked", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: "To do", doing: "Doing", review: "In review", blocked: "Blocked", done: "Done" };
export const PRIORITIES = ["", "low", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { "": "None", low: "Low", high: "High", urgent: "Urgent" };
/** A teammate's user id, "tia", or "" for nobody. */
export type Assignee = string;
/** Editor JSON (Tiptap's doc). */
export type DocJson = { type: "doc"; content?: unknown[] };
/** One task as campaign_tasks_list returns it. */
export type TaskRow = {
  id: string;
  plan_id: string;
  plan_name: string;
  text: string;
  status: TaskStatus;
  assignee: Assignee;
  starts_on: string | null;
  due: string | null;
  priority: Priority;
  labels: string[];
  item_id: string | null;
  item_title: string | null;
  item_kind: ItemKind | null;
  parent_id: string | null;
  waits_on: string[];
  rank: string;
  rev: number;
  made_by: MadeBy;
  done_at: string | null;
  updated_at: string;
  tia_note: string;
  /** What Tia made on it, for its card (tia_made, 245). */
  tia_made?: { kind: string; name: string; href: string }[];
  subtasks: number;
  subtasks_done: number;
  comments: number;
};
/** One campaign as campaigns_home returns it. */
export type HomeRow = Pick<Plan, "id" | "name" | "status" | "starts_on" | "ends_on" | "owner_id" | "goal" | "goal_count" | "tag" | "channels" | "made_by" | "updated_at"> & {
  icon: string;
  props: Record<string, unknown>;
  starred: boolean;
  items: number;
  open_tasks: number;
  late_tasks: number;
  next: { title: string; kind: ItemKind; at: string } | null;
  signups: number;
};
export type ProjectPlan = Plan & { icon: string; cover: string; doc: DocJson | null; props: Record<string, unknown>; is_template: boolean; rev: number; starred: boolean };
/** campaign_page: the campaign, its tab counts and what needs someone. */
export type PageData = {
  plan: ProjectPlan;
  counts: { tasks: number; open_tasks: number; items: number; docs: number; comments: number };
  needs: {
    review: { id: string; text: string; assignee: Assignee; item_id: string | null; tia_note: string }[];
    approve: { id: string; title: string; kind: ItemKind; goes_out: string | null; approver: string }[];
    late: { id: string; text: string; assignee: Assignee; due: string }[];
  };
};
export type CampaignDoc = { id: string; plan_id: string; title: string; icon: string; doc: DocJson | null; body: string; position: string; made_by: MadeBy; rev: number; updated_at: string };
export const COMMENT_TARGETS = ["plan", "task", "item", "doc"] as const;
export type CommentTarget = (typeof COMMENT_TARGETS)[number];
export type Comment = { id: string; plan_id: string; target: CommentTarget; target_id: string; block_id: string; parent_id: string | null; author: string | null; text: string; mentions: string[]; mentions_tia: boolean; resolved_at: string | null; created_at: string };
export type Activity = { id: number; actor: string | null; what: string; detail: Record<string, unknown>; task_id: string | null; item_id: string | null; at: string };
export const VIEW_KINDS = ["table", "board", "timeline", "calendar"] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];
export type ViewScope = "home" | "tasks" | "plan_tasks" | "plan_items";
export type Filter = { field: string; op: "is" | "not" | "within" | "contains" | "empty" | "before" | "after"; value?: string };
export type Sort = { field: string; dir: "asc" | "desc" };
export type ViewConfig = { filters?: Filter[]; sort?: Sort[]; group?: string; hidden?: string[]; widths?: Record<string, number> };
export type SavedView = { id: string; scope: ViewScope; plan_id: string | null; name: string; kind: ViewKind; config: ViewConfig; position: string; ready: string };
export const PROP_KINDS = ["text", "number", "select", "multi", "person", "date", "checkbox", "link"] as const;
export type PropKind = (typeof PROP_KINDS)[number];
export type CampaignProp = { id: string; name: string; kind: PropKind; options: { value: string; color?: string }[]; position: string };
export type Alert = { id: string; kind: "mention" | "assigned" | "approve" | "review" | "late"; title: string; href: string; actor: string | null; read: boolean; at: string };
/** A teammate, from team(p_ws). */
export type Teammate = { user_id: string; email: string; photo?: string | null };
export type Note = { id: string; kind: NoteKind; text: string; made_by: MadeBy; created_at: string };
/** One row of the Campaigns table (campaign_plans_overview). */
export type PlanRow = Pick<Plan, "id" | "name" | "status" | "starts_on" | "ends_on" | "owner_id" | "goal" | "goal_count" | "tag" | "channels" | "made_by" | "updated_at"> & {
  items: number;
  next: string | null;
  signups: number;
};
export type Signups = { total: number; by_source: { source: string; content: string; n: number }[]; by_day: { day: string; n: number }[] };

export const KIND_LABEL: Record<ItemKind, string> = {
  email: "Email",
  social: "Social post",
  blog: "Blog post",
  form: "Form",
  page: "Landing page",
  workflow: "Workflow",
  meeting: "Meeting",
  other: "Other",
};
export const STATUS_LABEL: Record<ItemStatus, string> = { idea: "Idea", draft: "Draft", ready: "Ready", scheduled: "Scheduled", live: "Live", done: "Done", failed: "Failed" };
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = { planning: "Planning", running: "Running", done: "Done" };
/** The app each kind lives in when nothing else is said. */
export const APP_OF: Record<ItemKind, ItemApp> = { email: "claritia", social: "capybaroar", blog: "arrowsterr", form: "claritia", page: "claritia", workflow: "claritia", meeting: "claritia", other: "claritia" };

const NAME_MAX = 120;
const TITLE_MAX = 200;
const GOAL_MAX = 300;
const BRIEF_MAX = 20_000;
const TAG_MAX = 80;
const NOTE_MAX = 4000;
const NOTE_TEXT_MAX = 500;
const TASK_MAX = 300;
const CHANNEL_MAX = 40;
const WHO_MAX = 60;
const REF_MAX = 200;
const LIST_MAX = 20;
const GOAL_COUNT_MAX = 100_000_000;
const DAY_CHARS = 10;

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const isDay = (s: string) => s.length === DAY_CHARS && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && s[4] === "-" && s[7] === "-";
/** A date as YYYY-MM-DD, null to clear, undefined when it isn't one. */
export function dayOf(v: unknown): string | null | undefined {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const d = v.trim().slice(0, DAY_CHARS);
  return isDay(d) ? d : undefined;
}
/** A time as ISO, null to clear, undefined when it isn't one. */
export function timeOf(v: unknown): string | null | undefined {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const t = Date.parse(v.trim());
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}
const listOf = (v: unknown, max: number): string[] | undefined =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === "string" && x.trim() !== "")
        .map((x) => x.trim().slice(0, max))
        .slice(0, LIST_MAX)
    : undefined;

/** The link tag for a campaign's name: "November webinar" → "november-webinar". */
export function tagOf(name: string): string {
  const out = [...name.toLowerCase()].reduce<{ s: string; dash: boolean }>(
    (acc, ch) => {
      const keep = (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9");
      if (keep) return { s: acc.s + ch, dash: false };
      return acc.dash || !acc.s ? acc : { s: `${acc.s}-`, dash: true };
    },
    { s: "", dash: false },
  ).s;
  return (out.endsWith("-") ? out.slice(0, -1) : out).slice(0, TAG_MAX);
}

const drop = <T extends Record<string, unknown>>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** A campaign's fields from a tool or a screen: only what's given and valid. */
export function cleanPlan(b: Record<string, unknown>): Partial<Plan> {
  const name = str(b.name, NAME_MAX);
  const given = typeof b.goal_count === "number" && Number.isFinite(b.goal_count);
  const cleared = b.goal_count === null ? null : undefined;
  const count = given ? Math.max(0, Math.min(GOAL_COUNT_MAX, Math.round(b.goal_count as number))) : cleared;
  const tag = str(b.tag, TAG_MAX);
  return drop({
    name: name || undefined,
    status: oneOf(PLAN_STATUSES, b.status),
    starts_on: dayOf(b.starts_on),
    ends_on: dayOf(b.ends_on),
    goal: str(b.goal, GOAL_MAX),
    goal_count: count,
    brief: str(b.brief, BRIEF_MAX),
    tag: tag === undefined ? undefined : tagOf(tag),
    audience: listOf(b.audience, NAME_MAX),
    channels: listOf(b.channels, CHANNEL_MAX),
  });
}

/** A piece's fields from a tool or a screen. */
export function cleanItem(b: Record<string, unknown>): Partial<Item> {
  const title = str(b.title, TITLE_MAX);
  return drop({
    kind: oneOf(ITEM_KINDS, b.kind),
    app: oneOf(ITEM_APPS, b.app),
    title: title || undefined,
    channel: str(b.channel, CHANNEL_MAX),
    goes_out: timeOf(b.goes_out),
    status: oneOf(ITEM_STATUSES, b.status),
    ref: str(b.ref, REF_MAX),
    note: str(b.note, NOTE_MAX),
  });
}

export function cleanTask(b: Record<string, unknown>): Partial<Task> {
  const text = str(b.text, TASK_MAX);
  return drop({ text: text || undefined, done: typeof b.done === "boolean" ? b.done : undefined, who: str(b.who, WHO_MAX), due: dayOf(b.due) });
}

export const cleanNoteText = (v: unknown) => str(v, NOTE_TEXT_MAX) ?? "";

/** The campaign's link for a piece: the page with its tags, so a fill counts toward the campaign. */
export function taggedLink(url: string, tag: string, source: string, content?: string): string {
  if (!tag) return url;
  try {
    const u = new URL(url);
    u.searchParams.set("utm_campaign", tag);
    u.searchParams.set("utm_source", source);
    if (content) u.searchParams.set("utm_content", content);
    return u.toString();
  } catch {
    return url;
  }
}

const CAMPAIGN_HREF = "/campaigns/";
/** The campaign a turn made, from its "Made Campaign" link ("/campaigns/<id>"), or null. */
export function madePlanOf(made: { verb: string; kind: string; href: string }[]): string | null {
  const m = made.find((x) => x.verb === "Made" && x.kind === "Campaign" && x.href.startsWith(CAMPAIGN_HREF));
  const id = m ? m.href.slice(CAMPAIGN_HREF.length) : "";
  return isUuid(id) ? id : null;
}
