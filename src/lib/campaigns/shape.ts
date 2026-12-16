// Campaigns that Tia plans (docs/tia-campaigns-plan.md, 216): the shapes and the cleaning of what comes in, shared
// by Tia's tools, the screens and the tests. Data only, so the browser can load it.

import { isUuid } from "../uuid.ts";

export const PLAN_STATUSES = ["planning", "running", "done"] as const;
export const ITEM_KINDS = ["email", "social", "blog", "form", "page", "workflow", "meeting", "other"] as const;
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
};
export type Task = { id: string; plan_id: string; text: string; done: boolean; who: string; due: string | null; position: number };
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
