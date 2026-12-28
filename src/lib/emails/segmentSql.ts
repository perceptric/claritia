// Segment rules (docs/transactional-newsletter-v4-plan.md K9, supabase/migrations/202_fields_tags_segments.sql): groups
// of conditions, all of or any of inside a group, groups joined by any of, and a group marked exclude leaves its people
// out. The database turns a rule into SQL (audience_rule_where) from the same whitelist this file checks against, and
// reads every value from the rule passed as a parameter. This file checks and cleans a rule in the app first, so the
// builder only ever sends what the database takes, and gives the words the builder shows.

export type ReaderStatus = "subscribed" | "cold" | "pending" | "unsubscribed" | "bounced" | "complained" | "blocked";
export type CondKind = "tag" | "field" | "status" | "stars" | "joined" | "came_from" | "post" | "recent" | "paid" | "country" | "list" | "segment" | "form" | "meeting" | "workflow" | "event" | "added";

export type Cond =
  | { kind: "tag"; op: "is" | "is_not"; tag: string }
  | { kind: "field"; op: FieldOp; key: string; value?: string }
  | { kind: "status"; op: "is" | "is_not"; topic: string; value: ReaderStatus }
  | { kind: "stars"; op: "at_least" | "at_most"; topic: string; value: string }
  | { kind: "joined"; op: "before" | "after"; topic: string; value: string }
  | { kind: "came_from"; op: "is"; topic: string; value: string }
  | { kind: "post"; op: ActivityOp; email: string }
  | { kind: "recent"; op: ActivityOp; days: number; topic?: string }
  | { kind: "paid"; op: "is" | "is_not"; topic: string }
  | { kind: "country"; op: "is" | "is_not"; value: string }
  | { kind: "list"; op: "is" | "is_not"; list: string }
  // A campaign's rule (211): in a saved segment (a segment's own rule can't), filled a form (any, or one), booked a
  // meeting, in a workflow, did an API event, and the day they were added. days: within that many days, or ever.
  | { kind: "segment"; op: "is" | "is_not"; segment: string }
  | { kind: "form"; op: DidOp; form?: string; days?: number }
  | { kind: "meeting"; op: DidOp; days?: number }
  | { kind: "workflow"; op: "is" | "is_not"; workflow: string }
  | { kind: "event"; op: DidOp; value: string; days?: number }
  | { kind: "added"; op: "before" | "after"; value: string };

export type FieldOp = "is" | "is_not" | "contains" | "empty" | "not_empty" | "before" | "after" | "more" | "less";
export type ActivityOp = "opened" | "clicked" | "not_opened" | "not_clicked";
export type DidOp = "did" | "did_not";
export type Group = { match: "all" | "any"; exclude: boolean; conds: Cond[] };
export type Rule = { groups: Group[] };

export const MAX_GROUPS = 10;
export const MAX_CONDS = 50;
const VALUE_MAX = 200;
const DAYS_MAX = 365;

// A lowercase uuid. Matches "0f8e2c1a-1b2c-4d3e-8f90-123456789abc"; rejects "not-a-uuid".
// https://regex101.com/?flavor=javascript&regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&testString=0f8e2c1a-1b2c-4d3e-8f90-123456789abc
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// A field key: a lowercase letter, then up to 39 letters, digits or underscores. Matches "plan_2"; rejects "2plan", "a'b".
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z%5D%5Ba-z0-9_%5D%7B0%2C39%7D%24&testString=plan_2%0A2plan%0Aa%27b
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/;
// A day, or a day and time. Matches "2026-03-31" and "2026-03-31 09:30"; rejects "31/03/2026".
// https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D(%20%5Cd%7B2%7D%3A%5Cd%7B2%7D)%3F%24&testString=2026-03-31%0A2026-03-31%2009%3A30%0A31%2F03%2F2026
const DATE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;
// A day only. Matches "2026-03-31"; rejects "2026-03-31 09:30".
// https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-03-31%0A2026-03-31%2009%3A30
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A source name: lowercase letters and underscores. Matches "referral"; rejects "x'; drop".
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z_%5D%7B1%2C40%7D%24&testString=referral%0Ax%27%3B%20drop
const SOURCE = /^[a-z_]{1,40}$/;
// A two-letter country. Matches "US"; rejects "USA".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z%5D%7B2%7D%24&testString=US%0AUSA
const COUNTRY = /^[A-Za-z]{2}$/;
// One to five stars. Matches "3"; rejects "6" and "0".
// https://regex101.com/?flavor=javascript&regex=%5E%5B1-5%5D%24&testString=3%0A6%0A0
const STAR = /^[1-5]$/;

export const STATUSES: { value: ReaderStatus; label: string }[] = [
  { value: "subscribed", label: "Subscribed" },
  { value: "cold", label: "Cold" },
  { value: "pending", label: "Pending confirmation" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "bounced", label: "Bounced" },
  { value: "complained", label: "Complained" },
  { value: "blocked", label: "Blocked" },
];
const STATUS_SET = new Set<string>(STATUSES.map((s) => s.value));

/** The condition kinds the builder offers, in its menu's order. */
export const KINDS: { kind: CondKind; label: string }[] = [
  { kind: "tag", label: "Tag" },
  { kind: "field", label: "Field" },
  { kind: "status", label: "Topic status" },
  { kind: "stars", label: "Engagement rating" },
  { kind: "joined", label: "Joined" },
  { kind: "came_from", label: "Source" },
  { kind: "post", label: "A campaign" },
  { kind: "recent", label: "Any campaign" },
  { kind: "country", label: "Country" },
  { kind: "list", label: "List" },
];

/** The conditions a campaign's rule offers (211), in the Add a condition panel's groups and order. */
export const CAMPAIGN_KINDS: { group: string; kinds: { kind: CondKind; label: string }[] }[] = [
  { group: "Contact", kinds: [{ kind: "field", label: "Field" }, { kind: "tag", label: "Tag" }, { kind: "country", label: "Country" }, { kind: "added", label: "Added" }] },
  { group: "Company", kinds: [{ kind: "list", label: "List" }, { kind: "segment", label: "Segment" }, { kind: "workflow", label: "Workflow" }] },
  {
    group: "Performed an action",
    kinds: [
      { kind: "recent", label: "Any email" },
      { kind: "post", label: "One email" },
      { kind: "form", label: "Form fill" },
      { kind: "event", label: "API event" },
    ],
  },
];

const DID = [
  { value: "did", label: "did" },
  { value: "did_not", label: "didn't" },
];

/** Each kind's operators, with their words. */
export const OPS: Record<CondKind, { value: string; label: string }[]> = {
  tag: [
    { value: "is", label: "has" },
    { value: "is_not", label: "doesn't have" },
  ],
  field: [
    { value: "is", label: "is" },
    { value: "is_not", label: "isn't" },
    { value: "contains", label: "contains" },
    { value: "empty", label: "is empty" },
    { value: "not_empty", label: "isn't empty" },
    { value: "before", label: "is before" },
    { value: "after", label: "is after" },
    { value: "more", label: "is more than" },
    { value: "less", label: "is less than" },
  ],
  status: [
    { value: "is", label: "is" },
    { value: "is_not", label: "isn't" },
  ],
  stars: [
    { value: "at_least", label: "at least" },
    { value: "at_most", label: "at most" },
  ],
  joined: [
    { value: "before", label: "before" },
    { value: "after", label: "after" },
  ],
  came_from: [{ value: "is", label: "is" }],
  post: [
    { value: "opened", label: "opened" },
    { value: "clicked", label: "clicked" },
    { value: "not_opened", label: "didn't open or receive" },
    { value: "not_clicked", label: "didn't click or receive" },
  ],
  recent: [
    { value: "opened", label: "opened" },
    { value: "clicked", label: "clicked" },
    { value: "not_opened", label: "didn't open or receive" },
    { value: "not_clicked", label: "didn't click or receive" },
  ],
  paid: [
    { value: "is", label: "is on" },
    { value: "is_not", label: "isn't on" },
  ],
  country: [
    { value: "is", label: "is" },
    { value: "is_not", label: "isn't" },
  ],
  list: [
    { value: "is", label: "is in" },
    { value: "is_not", label: "isn't in" },
  ],
  segment: [
    { value: "is", label: "is in" },
    { value: "is_not", label: "isn't in" },
  ],
  form: DID,
  meeting: DID,
  workflow: [
    { value: "is", label: "entered" },
    { value: "is_not", label: "didn't enter" },
  ],
  event: DID,
  added: [
    { value: "before", label: "before" },
    { value: "after", label: "after" },
  ],
};

/** Field operators that take no value. */
export const NO_VALUE = new Set<string>(["empty", "not_empty"]);
// "paid" (a paid newsletter plan) left the menu with Newsletters; a segment that already has one still reads.
const KIND_SET = new Set<string>([...KINDS.map((k) => k.kind), "paid", ...CAMPAIGN_KINDS.flatMap((g) => g.kinds.map((k) => k.kind))]);
const TOPIC_KINDS = new Set<string>(["status", "stars", "joined", "came_from", "paid"]);

const str = (v: unknown) => {
  if (typeof v === "string") return v.trim();
  return typeof v === "number" ? String(v) : "";
};
const opOk = (kind: CondKind, op: string) => OPS[kind].some((o) => o.value === op);
type Bad = { error: string };
type Raw = Record<string, unknown>;
type Ctx = { c: Raw; op: string; value: string; topic: string };
const bad = (error: string): Bad => ({ error });
const DATE_WORDS = "Enter a date, such as 2026-03-31.";

/** Field checks: which operators need which kind of value. */
const FIELD_VALUE: Record<string, (v: string) => string | null> = {
  before: (v) => (DATE.test(v) ? null : DATE_WORDS),
  after: (v) => (DATE.test(v) ? null : DATE_WORDS),
  more: (v) => (v !== "" && Number.isFinite(Number(v)) ? null : "Enter a number."),
  less: (v) => (v !== "" && Number.isFinite(Number(v)) ? null : "Enter a number."),
  is: (v) => (v ? null : "Enter a value."),
  is_not: (v) => (v ? null : "Enter a value."),
  contains: (v) => (v ? null : "Enter a value."),
};

/** Each kind's own check, given the parts every kind shares. */
const CHECK: Record<CondKind, (x: Ctx) => Cond | Bad> = {
  tag: ({ c, op }) => {
    const tag = str(c.tag);
    return UUID.test(tag) ? { kind: "tag", op: op as "is" | "is_not", tag } : bad("Select a tag.");
  },
  field: ({ c, op, value }) => {
    const key = str(c.key);
    if (!FIELD_KEY.test(key)) return bad("Select a field.");
    const problem = FIELD_VALUE[op]?.(value);
    if (problem) return bad(problem);
    return NO_VALUE.has(op) ? { kind: "field", op: op as FieldOp, key } : { kind: "field", op: op as FieldOp, key, value };
  },
  status: ({ op, topic, value }) => (STATUS_SET.has(value) ? { kind: "status", op: op as "is" | "is_not", topic, value: value as ReaderStatus } : bad("Select a status.")),
  stars: ({ op, topic, value }) => (STAR.test(value) ? { kind: "stars", op: op as "at_least" | "at_most", topic, value } : bad("Select 1 to 5 stars.")),
  joined: ({ op, topic, value }) => (DAY.test(value) ? { kind: "joined", op: op as "before" | "after", topic, value } : bad(DATE_WORDS)),
  came_from: ({ topic, value }) => (SOURCE.test(value) ? { kind: "came_from", op: "is", topic, value } : bad("Select a source.")),
  post: ({ c, op }) => {
    const email = str(c.email);
    return UUID.test(email) ? { kind: "post", op: op as ActivityOp, email } : bad("Select a post.");
  },
  recent: ({ c, op, topic }) => {
    const days = Number(c.days);
    if (!Number.isInteger(days) || days < 1 || days > DAYS_MAX) return bad("Select 1 to 365 days.");
    if (topic && !UUID.test(topic)) return bad("Select a topic.");
    return topic ? { kind: "recent", op: op as ActivityOp, days, topic } : { kind: "recent", op: op as ActivityOp, days };
  },
  paid: ({ op, topic }) => ({ kind: "paid", op: op as "is" | "is_not", topic }),
  country: ({ op, value }) => (COUNTRY.test(value) ? { kind: "country", op: op as "is" | "is_not", value: value.toUpperCase() } : bad("Select a country.")),
  list: ({ c, op }) => {
    const list = str(c.list);
    return UUID.test(list) ? { kind: "list", op: op as "is" | "is_not", list } : bad("Select a list.");
  },
  segment: ({ c, op }) => {
    const segment = str(c.segment);
    return UUID.test(segment) ? { kind: "segment", op: op as "is" | "is_not", segment } : bad("Select a segment.");
  },
  form: ({ c, op }) => {
    const form = str(c.form);
    if (form && !UUID.test(form)) return bad("Select a form.");
    return withDays({ kind: "form", op: op as DidOp, ...(form ? { form } : {}) }, c.days);
  },
  meeting: ({ c, op }) => withDays({ kind: "meeting", op: op as DidOp }, c.days),
  workflow: ({ c, op }) => {
    const workflow = str(c.workflow);
    return UUID.test(workflow) ? { kind: "workflow", op: op as "is" | "is_not", workflow } : bad("Select a workflow.");
  },
  event: ({ c, op, value }) => (value ? withDays({ kind: "event", op: op as DidOp, value }, c.days) : bad("Select an event.")),
  added: ({ op, value }) => (DAY.test(value) ? { kind: "added", op: op as "before" | "after", value } : bad(DATE_WORDS)),
};

/** A condition with "within so many days" when given (1 to 365), or ever. */
function withDays<T extends Cond>(c: T, raw: unknown): T | Bad {
  if (raw === undefined || raw === null || raw === "") return c;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > DAYS_MAX) return bad("Select 1 to 365 days.");
  return { ...c, days };
}

/** One condition checked against the whitelist and cleaned, or the words that say what's wrong. */
export function checkCond(raw: unknown): Cond | Bad {
  if (!raw || typeof raw !== "object") return bad("Check the conditions.");
  const c = raw as Raw;
  const kind = str(c.kind);
  if (!KIND_SET.has(kind)) return bad("Check the conditions.");
  const k = kind as CondKind;
  const op = str(c.op) || OPS[k][0]!.value;
  if (!opOk(k, op)) return bad("Check the conditions.");
  const value = str(c.value);
  if (value.length > VALUE_MAX) return bad("Values must be under 200 characters.");
  const topic = str(c.topic);
  if (TOPIC_KINDS.has(k) && !UUID.test(topic)) return bad("Select a topic.");
  return CHECK[k]({ c, op, value, topic });
}

const groupConds = (g: unknown): unknown[] | null => {
  const conds = g && typeof g === "object" ? (g as { conds?: unknown }).conds : null;
  return Array.isArray(conds) && conds.length ? conds : null;
};

/** A whole rule checked and cleaned, or the first problem in words. */
export function checkRule(raw: unknown): { rule: Rule } | Bad {
  const groups = raw && typeof raw === "object" ? (raw as { groups?: unknown }).groups : null;
  if (!Array.isArray(groups) || !groups.length) return bad("Add a condition.");
  if (groups.length > MAX_GROUPS) return bad("Use up to 10 groups.");
  if (groups.some((g) => !groupConds(g))) return bad("Add a condition to each group.");
  const all = groups.flatMap((g) => groupConds(g)!);
  if (all.length > MAX_CONDS) return bad("Use up to 50 conditions.");
  const firstBad = all.map(checkCond).find((r): r is Bad => "error" in r);
  if (firstBad) return firstBad;
  const out: Group[] = groups.map((g) => ({
    match: (g as { match?: unknown }).match === "any" ? "any" : "all",
    exclude: (g as { exclude?: unknown }).exclude === true,
    conds: groupConds(g)!.map((c) => checkCond(c) as Cond),
  }));
  return { rule: { groups: out } };
}

const RECENT_DAYS = 30;
type Ids = { topic?: string; tag?: string; list?: string; field?: string; email?: string; segment?: string; workflow?: string; event?: string };

/** A new condition of each kind, with the first choices filled in. */
const NEW: Record<CondKind, (ids: Ids) => Cond> = {
  tag: (ids) => ({ kind: "tag", op: "is", tag: ids.tag ?? "" }),
  field: (ids) => ({ kind: "field", op: "is", key: ids.field ?? "", value: "" }),
  status: (ids) => ({ kind: "status", op: "is", topic: ids.topic ?? "", value: "subscribed" }),
  stars: (ids) => ({ kind: "stars", op: "at_least", topic: ids.topic ?? "", value: "4" }),
  joined: (ids) => ({ kind: "joined", op: "after", topic: ids.topic ?? "", value: "" }),
  came_from: (ids) => ({ kind: "came_from", op: "is", topic: ids.topic ?? "", value: "embed" }),
  post: (ids) => ({ kind: "post", op: "opened", email: ids.email ?? "" }),
  recent: () => ({ kind: "recent", op: "opened", days: RECENT_DAYS }),
  paid: (ids) => ({ kind: "paid", op: "is", topic: ids.topic ?? "" }),
  country: () => ({ kind: "country", op: "is", value: "" }),
  list: (ids) => ({ kind: "list", op: "is", list: ids.list ?? "" }),
  segment: (ids) => ({ kind: "segment", op: "is", segment: ids.segment ?? "" }),
  form: () => ({ kind: "form", op: "did", days: RECENT_DAYS }),
  meeting: () => ({ kind: "meeting", op: "did", days: RECENT_DAYS }),
  workflow: (ids) => ({ kind: "workflow", op: "is", workflow: ids.workflow ?? "" }),
  event: (ids) => ({ kind: "event", op: "did", value: ids.event ?? "", days: RECENT_DAYS }),
  added: () => ({ kind: "added", op: "after", value: "" }),
};

export const newCond = (kind: CondKind, ids: Ids): Cond => NEW[kind](ids);

export const emptyRule = (): Rule => ({ groups: [{ match: "all", exclude: false, conds: [] }] });
