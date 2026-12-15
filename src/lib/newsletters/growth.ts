// Newsletters v4, stage K-E (docs/transactional-newsletter-v4-plan.md K13 to K17, 204): the shared words and rules for
// recommendations, referrals, paid extras, sponsors and the welcome series. Pure, so the browser, the server and the
// tests read the same values.

import { emptyEmail, newStepId, type Body, type Step } from "../workflows/types.ts";
import type { Cond } from "../router/types.ts";

// Addresses ----------------------------------------------------------------------------------------------------------

export const referPath = (slug: string) => `/n/${slug}/refer`;
export const tipPath = (slug: string) => `/n/${slug}/tip`;
export const giftPath = (slug: string) => `/n/${slug}/gift`;
export const claimPath = (slug: string, token: string) => `/n/${slug}/claim/${token}`;
export const shopPath = (slug: string, product: string) => `/n/${slug}/shop/${product}`;
export const downloadPath = (slug: string, token: string) => `/n/${slug}/download/${token}`;
export const sponsorReportPath = (token: string) => `/sponsor/${token}`;
/** The join link in a Recommendations block: the message's share token and the newsletter to join; "web" on the archive. */
export const recJoinPath = (token: string, hex: string) => `/j/${token}/${hex}`;
export const referralUrl = (base: string, slug: string, code: string) => `${base}/n/${slug}/r/${code}`;

// Every hyphen of a uuid: "1a2b-3c" becomes "1a2b3c"; "1a2b3c" has none to match.
// https://regex101.com/?regex=-&testString=1a2b-3c
const HYPHENS = /-/g;
/** A uuid as the 32 hex characters a merge name can hold, and back. */
export const topicHex = (id: string) => id.replace(HYPHENS, "").toLowerCase();
// 32 lowercase hex characters split into a uuid's five groups: "0123456789abcdef0123456789abcdef" matches, "0123-x" doesn't.
// https://regex101.com/?regex=%5E%28%5B0-9a-f%5D%7B8%7D%29%28%5B0-9a-f%5D%7B4%7D%29%28%5B0-9a-f%5D%7B4%7D%29%28%5B0-9a-f%5D%7B4%7D%29%28%5B0-9a-f%5D%7B12%7D%29%24&testString=0123456789abcdef0123456789abcdef
const HEX_UUID = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/;
export function hexTopic(hex: string): string | null {
  const m = HEX_UUID.exec(hex);
  return m ? m.slice(1).join("-") : null;
}

// K13 Recommendations ------------------------------------------------------------------------------------------------

export const MAX_RECS = 20;
export const MAX_PINNED = 5;
export const SIZE_BANDS = [
  { value: "", label: "Any size" },
  { value: "small", label: "Under 1,000" },
  { value: "mid", label: "1,000 to 10,000" },
  { value: "big", label: "Over 10,000" },
] as const;
export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
  { value: "it", label: "Italian" },
  { value: "nl", label: "Dutch" },
  { value: "pl", label: "Polish" },
  { value: "ja", label: "Japanese" },
] as const;
export const COUNTRIES = [
  { value: "", label: "Any country" },
  { value: "US", label: "United States" },
  { value: "GB", label: "United Kingdom" },
  { value: "CA", label: "Canada" },
  { value: "AU", label: "Australia" },
  { value: "DE", label: "Germany" },
  { value: "FR", label: "France" },
  { value: "ES", label: "Spain" },
  { value: "BR", label: "Brazil" },
  { value: "IN", label: "India" },
  { value: "NL", label: "Netherlands" },
  { value: "PL", label: "Poland" },
] as const;
export const CATEGORIES = ["Business", "Tech", "Finance", "Marketing", "Design", "Health", "Science", "Culture", "Food", "Travel", "Sports", "Local", "Other"] as const;

/** A report line: of the readers sent, how many stayed 30 days (only readers who joined 30 or more days ago count). */
export type Sent = { n: number; kept: number; old: number };
const PERCENT = 100;
export function keptWords(s: Sent): string {
  if (!s.n) return "None yet";
  return s.old ? `${s.n}, ${Math.round((s.kept / s.old) * PERCENT)}% still in after 30 days` : `${s.n}`;
}

// K14 Referrals ------------------------------------------------------------------------------------------------------

export type RewardKind = "manual" | "download" | "coupon" | "months";
export const REWARD_KINDS: { value: RewardKind; label: string }[] = [
  { value: "manual", label: "Sent by hand" },
  { value: "download", label: "Download" },
  { value: "coupon", label: "Discount" },
  { value: "months", label: "Free months" },
];
export type RewardStep = { n: number; reward: string; kind?: RewardKind; value?: string };

/** Share links for the hub: email, X, LinkedIn and WhatsApp. */
export function shareLinks(url: string, text: string): { key: string; label: string; href: string }[] {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { key: "email", label: "Email", href: `mailto:?subject=${t}&body=${encodeURIComponent(`${text}\n\n${url}`)}` },
    { key: "x", label: "X", href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { key: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { key: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
  ];
}

/** Referred joins the worker judges: each marked when its address is at a throwaway domain. */
export type DueJoin = { topic_id: string; contact_id: string; referrer: string; email: string | null };
export const judged = (rows: DueJoin[], disposable: (email: string) => boolean) =>
  rows.map((r) => ({ topic_id: r.topic_id, contact_id: r.contact_id, referrer: r.referrer, disposable: !!r.email && disposable(r.email) }));

// K15 Paid -----------------------------------------------------------------------------------------------------------

const WEEK_DAYS = 7;
const TWO_WEEKS = 14;
const MONTH_DAYS = 30;
const QUARTER = 3;
const HALF_YEAR = 6;
const YEAR_MONTHS = 12;
const FIVE = 500;
const TEN = 1000;
const TWENTY_FIVE = 2500;
export const MAX_TIERS = 3;
export const TRIAL_DAYS = [0, WEEK_DAYS, TWO_WEEKS, MONTH_DAYS] as const;
export const GIFT_MONTHS = [1, QUARTER, HALF_YEAR, YEAR_MONTHS] as const;
export const TIP_CENTS = [FIVE, TEN, TWENTY_FIVE] as const;
export const MIN_TIP_CENTS = 100;
export const MAX_TIP_CENTS = 100_000;
const CENTS = 100;
const CENT_DIGITS = 2;

// A typed amount: "12", "12.5", "12,50" or "$12". "12.345" and "twelve" don't match.
// https://regex101.com/?regex=%5E%5Cs*%5C%24%3F%5Cs*%28%5Cd%7B1%2C6%7D%29%28%3F%3A%5B.%2C%5D%28%5Cd%7B1%2C2%7D%29%29%3F%5Cs*%24&testString=%2412.50
const AMOUNT = /^\s*\$?\s*(\d{1,6})(?:[.,](\d{1,2}))?\s*$/;
/** A typed amount in cents, or null. */
export function centsFrom(raw: string | null | undefined): number | null {
  const m = AMOUNT.exec(raw ?? "");
  if (!m) return null;
  return Number(m[1]) * CENTS + Number((m[2] ?? "0").padEnd(CENT_DIGITS, "0"));
}

/** What a reader pays for a product: its price, or for pay what you want what they typed, at least the lowest. */
export function productCents(p: { pwyw: boolean; price_cents: number; min_cents: number }, typed: string | null | undefined): number | null {
  if (!p.pwyw) return p.price_cents;
  const c = centsFrom(typed);
  return c !== null && c >= Math.max(p.min_cents, 1) && c <= MAX_TIP_CENTS * CENTS ? c : null;
}

export type Coupon = { code: string; kind: "percent" | "amount"; amount: number; months: number | null };
const monthsWords = (m: number | null) => {
  if (m === null) return "forever";
  return m === 1 ? "for 1 month" : `for ${m} months`;
};
/** "20% off for 3 months", "$5 off forever". */
export function couponWords(c: Coupon, money: (cents: number) => string): string {
  const off = c.kind === "percent" ? `${c.amount}% off` : `${money(c.amount)} off`;
  return `${off} ${monthsWords(c.months)}`;
}
const MAX_CODE = 20;
// Anything but capital letters and digits, removed from a typed code: "spring-25" becomes "SPRING25".
// https://regex101.com/?regex=%5B%5EA-Z0-9%5D&testString=SPRING-25
const NOT_CODE = /[^A-Z0-9]/g;
export const cleanCode = (s: string) => s.trim().toUpperCase().replace(NOT_CODE, "").slice(0, MAX_CODE);

/** A plan button's value on the upgrade page: monthly, yearly or founding, or a tier and its period. */
export type PlanPick = { plan: "monthly" | "yearly" | "founding"; tier: string | null };
// A tier's button: "t:<uuid>:monthly" or "t:<uuid>:yearly". "t:abc:monthly" and "t:<uuid>:weekly" don't match.
// https://regex101.com/?regex=%5Et%3A%28%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%29%3A%28monthly%7Cyearly%29%24&testString=t%3A1a2b3c4d-0000-4000-8000-000000000001%3Amonthly
const TIER_PICK = /^t:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(monthly|yearly)$/;
const BASE_PLANS = new Set(["monthly", "yearly", "founding"]);
export function readPlanPick(v: string | null): PlanPick | null {
  if (v && BASE_PLANS.has(v)) return { plan: v as PlanPick["plan"], tier: null };
  const m = TIER_PICK.exec(v ?? "");
  return m ? { plan: m[2] as "monthly" | "yearly", tier: m[1]! } : null;
}
export const tierPick = (tier: string, every: "monthly" | "yearly") => `t:${tier}:${every}`;

/** The price gift_start charges: 12 months at the yearly price when there is one, else the monthly price times the months. */
export function giftCents(p: { monthly_cents: number | null; yearly_cents: number | null }, months: number): number | null {
  if (months === YEAR_MONTHS && p.yearly_cents) return p.yearly_cents;
  if (p.monthly_cents) return p.monthly_cents * months;
  return p.yearly_cents ? Math.round((p.yearly_cents * months) / YEAR_MONTHS) : null;
}

// K17 Welcome series -------------------------------------------------------------------------------------------------

export const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEK)[number];
/** The engine's weekday numbers (src/lib/workflows/engine.ts: 0 is Sunday). */
const DAY_NUM: Record<Weekday, number> = Object.fromEntries(["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d, i) => [d, i])) as Record<Weekday, number>;
const NUM_DAY = Object.fromEntries(Object.entries(DAY_NUM).map(([k, v]) => [v, k])) as Record<number, Weekday>;

export type Skip = { tag?: string; paid?: boolean; from?: ("form" | "recommendation")[] };
/** One email of the series: its step, its delay after the one before (after joining for the first), when it may go. */
export type SeriesEmail = { step: string; days: number; weekdays: Weekday[]; at: string; skip: Skip };

export const MAX_SERIES = 10;
const MAX_DELAY_DAYS = 365;
const isSkipBranch = (s: Step) => s.kind === "branch" && s.id.startsWith("skip-");

/** The conditions that skip an email, read against the contact's facts (204: contact.f.nl_paid and nl_source). */
export function skipConds(topic: string, k: Skip): Cond[] {
  const tag: Cond[] = k.tag?.trim() ? [{ field: "contact.f.tags", op: "is", value: k.tag.trim() }] : [];
  const paid: Cond[] = k.paid ? [{ field: "contact.f.nl_paid", op: "is", value: topic }] : [];
  const from: Cond[] = (k.from ?? []).map((f) => ({ field: "contact.f.nl_source", op: "is", value: `${topic}:${f}` }));
  return [...tag, ...paid, ...from];
}

const SOURCES = new Set(["form", "recommendation"]);
function readSkip(topic: string, conds: Cond[]): Skip {
  const val = (c: Cond) => String(c.value ?? "");
  const tag = conds.find((c) => c.field === "contact.f.tags");
  const paid = conds.some((c) => c.field === "contact.f.nl_paid" && val(c) === topic);
  const from = conds
    .filter((c) => c.field === "contact.f.nl_source" && val(c).startsWith(`${topic}:`))
    .map((c) => val(c).slice(topic.length + 1))
    .filter((f): f is "form" | "recommendation" => SOURCES.has(f));
  return { ...(tag ? { tag: val(tag) } : {}), ...(paid ? { paid } : {}), ...(from.length ? { from } : {}) };
}

type Timing = { days: number; weekdays: Weekday[]; at: string };
const NO_WAIT: Timing = { days: 0, weekdays: [], at: "" };
const timingOf = (s: Extract<Step, { kind: "wait" }>): Timing => ({
  days: s.days,
  weekdays: (s.weekday ?? []).map((n) => NUM_DAY[n]).filter((d): d is Weekday => !!d),
  at: s.at ?? "",
});

/**
 * The series inside a welcome workflow's steps: a Delay (when there is one), then the email, or a Skip if branch
 * whose No path holds the email, in a row. Steps this list didn't make are kept as they are and not shown.
 */
export function seriesOf(body: Body, topic: string): SeriesEmail[] {
  const start = { out: [] as SeriesEmail[], wait: null as Timing | null };
  return body.steps.reduce((acc, s) => {
    if (s.kind === "wait") return { ...acc, wait: timingOf(s) };
    const timing = acc.wait ?? NO_WAIT;
    if (s.kind === "email") return { out: [...acc.out, { step: s.id, ...timing, skip: {} }], wait: null };
    const mail = s.kind === "branch" && isSkipBranch(s) ? s.no.find((x) => x.kind === "email") : undefined;
    const skip = s.kind === "branch" ? readSkip(topic, s.conds) : {};
    return { out: mail ? [...acc.out, { step: mail.id, ...timing, skip }] : acc.out, wait: null };
  }, start).out;
}

const emailsIn = (steps: Step[]): Step[] =>
  steps.flatMap((s) => {
    if (s.kind === "branch") return [...emailsIn(s.yes), ...emailsIn(s.no)];
    return s.kind === "email" ? [s] : [];
  });

/** Build the workflow's steps from the list, keeping each email step (and its email) by id. */
export function seriesSteps(body: Body, topic: string, list: SeriesEmail[], subjectFor: (i: number) => string): Step[] {
  const emails = new Map(emailsIn(body.steps).map((s) => [s.id, s]));
  return list.slice(0, MAX_SERIES).flatMap((e, i): Step[] => {
    const mail: Step = emails.get(e.step) ?? { id: e.step, kind: "email", from: "team", approved: false, email: { ...emptyEmail(), subject: subjectFor(i) } };
    const days = Math.max(0, Math.min(Math.round(e.days), MAX_DELAY_DAYS));
    const timed = days > 0 || e.weekdays.length > 0 || !!e.at;
    const wait: Step[] = timed ? [{ id: `wait-${e.step}`, kind: "wait", days, hours: 0, ...(e.weekdays.length ? { weekday: e.weekdays.map((d) => DAY_NUM[d]) } : {}), ...(e.at ? { at: e.at } : {}) }] : [];
    const conds = skipConds(topic, e.skip);
    return [...wait, conds.length ? { id: `skip-${e.step}`, kind: "branch", match: "any", conds, yes: [], no: [mail] } : mail];
  });
}

const LATER_DAYS = 2;
export const newSeriesEmail = (first: boolean): SeriesEmail => ({ step: newStepId(), days: first ? 0 : LATER_DAYS, weekdays: [], at: "", skip: {} });
