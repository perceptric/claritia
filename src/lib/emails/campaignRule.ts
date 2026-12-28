// A campaign's rule in words and from words (docs/campaign-page-plan.md 1 and 2). The Overview shows each condition as
// a short line (a kind, its operator and the names picked); the filter dialog drops empty groups before it saves, and
// a rule with no conditions left means everyone. Tia's box (/api/emails/rule) asks Claude for a rule as JSON with the
// workspace's real names and ids listed, and readRuleAnswer keeps only an answer the whitelist takes and whose every
// id is one of those listed. Pure.

import { CAMPAIGN_KINDS, checkRule, KINDS, OPS, type Cond, type CondKind, type Group, type Rule } from "./segmentSql.ts";

export type Opt = { value: string; label: string };
/** What the names in a rule can be: ids (or field keys, or event names) with their labels. */
export type RuleChoices = { tags: Opt[]; fields: Opt[]; lists: Opt[]; segments: Opt[]; forms: Opt[]; workflows: Opt[]; posts: Opt[]; events: Opt[]; topics: Opt[] };
export type CondWords = { kind: CondKind; head: string; op: string; value: string };
export type GroupWords = { match: Group["match"]; exclude: boolean; conds: CondWords[] };

/** The most of each kind of choice the route lists for Claude. */
export const RULE_CHOICES_MAX = 200;
const NAME_MAX = 80;
const NO_ANSWER = "Tia couldn't create a filter from this description. Try rephrasing it.";
const MADE_UP = "The filter refers to an item that isn't in this workspace. Try rephrasing it.";
const ERROR_MAX = 200;

const KIND_LABEL = new Map<string, string>([...KINDS.map((k) => [k.kind, k.label] as const), ...CAMPAIGN_KINDS.flatMap((g) => g.kinds.map((k) => [k.kind, k.label] as const))]);
const opWords = (kind: CondKind, op: string) => OPS[kind].find((o) => o.value === op)?.label ?? op;
const nameIn = (list: Opt[] | undefined, id: string | undefined, fallback: string) => list?.find((o) => o.value === id)?.label || fallback;
const within = (days: number | undefined) => (days ? `in the last ${days} ${days === 1 ? "day" : "days"}` : "ever");
type Raw = Record<string, unknown>;
const s = (c: Raw, k: string) => (typeof c[k] === "string" ? (c[k] as string) : "");
const d = (c: Raw) => (typeof c.days === "number" ? c.days : undefined);

/** Each kind's value words, given the names it can pick from. */
const VALUE: Partial<Record<CondKind, (c: Raw, ch: Partial<RuleChoices>) => string>> = {
  tag: (c, ch) => nameIn(ch.tags, s(c, "tag"), "a tag"),
  list: (c, ch) => nameIn(ch.lists, s(c, "list"), "a list"),
  segment: (c, ch) => nameIn(ch.segments, s(c, "segment"), "a segment"),
  workflow: (c, ch) => nameIn(ch.workflows, s(c, "workflow"), "a workflow"),
  post: (c, ch) => nameIn(ch.posts, s(c, "email"), "an email"),
  recent: (c) => within(d(c)),
  form: (c, ch) => `${s(c, "form") ? nameIn(ch.forms, s(c, "form"), "a form") : "any form"} ${within(d(c))}`,
  meeting: (c) => within(d(c)),
  event: (c) => `${s(c, "value")} ${within(d(c))}`,
  field: (c) => s(c, "value"),
};

/** One condition as words: its kind (a field's own name for a field), the operator, and what it names. */
export function condWords(cond: Cond, names: Partial<RuleChoices> = {}): CondWords {
  const c = cond as unknown as Raw;
  const head = cond.kind === "field" ? nameIn(names.fields, cond.key, "Field") : (KIND_LABEL.get(cond.kind) ?? cond.kind);
  const value = VALUE[cond.kind]?.(c, names) ?? s(c, "value");
  return { kind: cond.kind, head, op: opWords(cond.kind, cond.op), value: value.trim() };
}

/** A rule as groups of lines, or null for everyone. */
export function ruleWords(rule: Rule | null | undefined, names: Partial<RuleChoices> = {}): GroupWords[] | null {
  const kept = rule ? cleanRule(rule) : null;
  if (!kept) return null;
  return kept.groups.map((g) => ({ match: g.match, exclude: g.exclude, conds: g.conds.map((c) => condWords(c, names)) }));
}

/** The rule without its empty groups, or null when no condition is left (everyone). */
export function cleanRule(rule: Rule): Rule | null {
  const groups = rule.groups.filter((g) => g.conds.length > 0);
  return groups.length ? { groups } : null;
}

/** The count without those the send skips for being at the workspace's limit of marketing emails. Later, that may have
 *  passed, so a scheduled send keeps them; so does one that skips the limits. */
export function withCap<P extends { ready: number; capped?: number }>(p: P, setup: { when?: string; skip_limits?: boolean; important?: boolean }): P {
  const capped = setup.when === "later" || setup.skip_limits || setup.important ? 0 : (p.capped ?? 0);
  return { ...p, ready: p.ready - capped, capped };
}

/** Why the rest don't get it, from email_campaign_preview's counts; empty when everyone does. */
export function leftOutWords(p: { suppressed: number; no_consent: number; not_subscribed: number; invalid: number; capped?: number }): string[] {
  const n = (x: number) => x.toLocaleString("en-US");
  const parts: [number, string][] = [
    [p.suppressed, "unsubscribed or bounced"],
    [p.no_consent, "without consent"],
    [p.not_subscribed, "not on this topic"],
    [p.invalid, "invalid"],
    [p.capped ?? 0, "at the sending limit"],
  ];
  return parts.filter(([x]) => x > 0).map(([x, w]) => `${n(x)} ${w}`);
}

// Tia's box -----------------------------------------------------------------------------------------------------------

/** The instructions for Claude: the rule's shape and its conditions. The workspace's names go in the message. */
export const RULE_SYSTEM = `You turn one sentence into a filter for who gets an email. Answer with JSON only, no other words.
Shape: {"groups":[{"match":"all","exclude":false,"conds":[...]}]}. "match" is "all" or "any" of the group's conditions. A person gets it when they match any group that isn't "exclude" and no group that is. Use one group unless the sentence needs more; put people to leave out in a group with "exclude":true. {"groups":[]} is everyone. If the sentence can't be said with these conditions, answer {"error":"one short sentence why"}.
Conditions:
{"kind":"field","op":"is|is_not|contains|empty|not_empty|before|after|more|less","key":"<field key>","value":"..."} (dates like 2026-03-31; no value for empty and not_empty)
{"kind":"tag","op":"is|is_not","tag":"<tag id>"}
{"kind":"country","op":"is|is_not","value":"US"}
{"kind":"added","op":"before|after","value":"2026-03-31"}
{"kind":"list","op":"is|is_not","list":"<list id>"}
{"kind":"segment","op":"is|is_not","segment":"<segment id>"}
{"kind":"workflow","op":"is|is_not","workflow":"<workflow id>"}
{"kind":"recent","op":"opened|clicked|not_opened|not_clicked","days":30} (any email, within 1 to 365 days)
{"kind":"post","op":"opened|clicked|not_opened|not_clicked","email":"<email id>"}
{"kind":"form","op":"did|did_not","form":"<form id, or leave out for any form>","days":30}
{"kind":"event","op":"did|did_not","value":"<event name>","days":30}
"days" is 1 to 365; leave it out for ever. Use only the ids, keys and names listed in the message; never make one up.`;

// Runs of white space, new lines included, so a name stays on its line. Matches "  \n\t"; doesn't match "a".
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Spring%20%20%0A%09sale
const SPACES = /\s+/g;
const clip = (t: string) => t.replace(SPACES, " ").trim().slice(0, NAME_MAX);
const lines = (title: string, list: Opt[]) => (list.length ? `${title}:\n${list.slice(0, RULE_CHOICES_MAX).map((o) => `- ${o.value} ${clip(o.label)}`).join("\n")}` : `${title}: none`);

/** The message for Claude: today, the workspace's names and ids, the rule so far and the sentence. */
export function ruleMessage(o: { text: string; rule: Rule | null; choices: RuleChoices; today: string }): string {
  const c = o.choices;
  return [
    `Today is ${o.today}.`,
    lines("Fields (key, label)", c.fields),
    lines("Tags (id, name)", c.tags),
    lines("Lists (id, name)", c.lists),
    lines("Segments (id, name)", c.segments),
    lines("Workflows (id, name)", c.workflows),
    lines("Forms (id, name)", c.forms),
    lines("Sent emails (id, subject)", c.posts),
    lines("API events (name)", c.events.map((e) => ({ value: e.value, label: "" }))),
    o.rule ? `The filter so far (change it as the sentence asks): ${JSON.stringify(o.rule)}` : "There is no filter yet.",
    `Sentence: ${o.text}`,
  ].join("\n\n");
}

const has = (list: Opt[], v: string | undefined) => !!v && list.some((o) => o.value === v);

/** Whether each name a condition picks is one of the workspace's. Kinds the dialog doesn't offer are refused. */
const KNOWN: Partial<Record<CondKind, (c: Raw, ch: RuleChoices) => boolean>> = {
  field: (c, ch) => has(ch.fields, s(c, "key")),
  tag: (c, ch) => has(ch.tags, s(c, "tag")),
  country: () => true,
  added: () => true,
  list: (c, ch) => has(ch.lists, s(c, "list")),
  segment: (c, ch) => has(ch.segments, s(c, "segment")),
  workflow: (c, ch) => has(ch.workflows, s(c, "workflow")),
  recent: (c, ch) => !s(c, "topic") || has(ch.topics, s(c, "topic")),
  post: (c, ch) => has(ch.posts, s(c, "email")),
  form: (c, ch) => !s(c, "form") || has(ch.forms, s(c, "form")),
  meeting: () => true,
  event: (c, ch) => has(ch.events, s(c, "value")),
};

/** Claude's answer as a rule (null for everyone), or the words that say why it can't be used. */
export function readRuleAnswer(text: string, choices: RuleChoices): { rule: Rule | null } | { error: string } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { error: NO_ANSWER };
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { error: NO_ANSWER };
  }
  const o = (raw && typeof raw === "object" ? raw : {}) as { groups?: unknown; error?: unknown };
  if (typeof o.error === "string" && o.error.trim()) return { error: o.error.trim().slice(0, ERROR_MAX) };
  if (!Array.isArray(o.groups)) return { error: NO_ANSWER };
  const groups = o.groups.filter((g) => Array.isArray((g as { conds?: unknown } | null)?.conds) && (g as { conds: unknown[] }).conds.length > 0);
  if (!groups.length) return { rule: null };
  const checked = checkRule({ groups });
  if ("error" in checked) return checked;
  const conds = checked.rule.groups.flatMap((g) => g.conds);
  if (conds.some((c) => !KNOWN[c.kind]?.(c as unknown as Raw, choices))) return { error: MADE_UP };
  return { rule: checked.rule };
}
