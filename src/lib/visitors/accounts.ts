// Accounts, journeys and scores for the Visitors demo (docs/visitors-plan.md, "Accounts, score and journey"): every
// company's touches put in one line, the way Dreamdata reads a B2B buyer as an account rather than one person. All
// of it is worked out in the browser from the demo's visits plus a seeded history, so it's pure and tested
// (tests/visitorsAccounts.test.ts). Nothing here guesses a name: people come only from their own form fills.

import { DEMO_COMPANIES, seeded, type DemoVisit } from "./demo.ts";

const DAY = 86_400_000;

export type Touch = {
  id: string;
  at: number;
  /** A visit to the site, a form fill, or a reply to one of the team's emails. */
  kind: "visit" | "form" | "email";
  /** The person, when they gave their name; null for an unnamed visitor. */
  who: string | null;
  /** For a visit: where it came from. */
  source?: DemoVisit["source"];
  referrer?: string;
  pages?: string[];
  /** For a form: its name. For an email: its subject. */
  title?: string;
  /** For an email: opened, or clicked a link. */
  action?: "opened" | "clicked";
  /** The live visit this touch came from, so its row can open. */
  visitId?: string;
};

export type Reason = {
  rule: Rule;
  label: string;
  count: number;
  points: number;
};
export type Stage = "Ready to buy" | "Engaged" | "Aware";
export type Milestone = {
  at: number;
  label: "First visit" | "Became known" | "Engaged" | "Ready to buy";
};

export type Account = {
  name: string;
  domain: string;
  city: string;
  country: string;
  touches: Touch[];
  people: { name: string; title: string; email: string }[];
  /** Visits by someone who hasn't given a name. */
  unnamed: number;
  visits: number;
  score: number;
  /** The score seven days ago, to show which way it's going. */
  scoreWeekAgo: number;
  reasons: Reason[];
  capped: boolean;
  stage: Stage;
  milestones: Milestone[];
  firstTouch: Touch | null;
  /** The last visit before the first form fill: the touch that turned the account into a lead. */
  leadFrom: Touch | null;
  lastSeen: number;
};

// The score ----------------------------------------------------------------------------------------------------------

type Rule =
  | "demo"
  | "pricing"
  | "compare"
  | "form"
  | "demoForm"
  | "people"
  | "return"
  | "click"
  | "ai"
  | "read";

/** Points for each thing an account does. A touch counts in full on its day and half as much every 14 days after. */
export const POINTS: Record<Rule, { points: number; label: string }> = {
  demoForm: { points: 30, label: "Asked for a demo" },
  form: { points: 20, label: "Filled a form" },
  demo: { points: 15, label: "Saw the demo page" },
  pricing: { points: 12, label: "Saw pricing" },
  people: { points: 10, label: "Another person from the team" },
  compare: { points: 8, label: "Compared you with another tool" },
  return: { points: 6, label: "Came back on another day" },
  click: { points: 4, label: "Clicked an email" },
  ai: { points: 3, label: "Found you through AI" },
  read: { points: 1, label: "Read other pages" },
};
export const HALF_LIFE_DAYS = 14;
export const READY = 60;
export const ENGAGED = 30;
/** Other pages count for at most this many points, so a long read doesn't look like buying. */
const READ_CAP = 10;

const decay = (at: number, now: number) =>
  Math.pow(0.5, Math.max(0, now - at) / DAY / HALF_LIFE_DAYS);
const page = (re: RegExp) => (t: Touch) =>
  (t.pages ?? []).some((p) => re.test(p));
const sawPricing = page(/^\/pricing(\/|$)/);
const sawDemo = page(/^\/demo(\/|$)/);
const sawCompare = page(/^\/compare(\/|$)/);
const intent = /^\/(pricing|demo|compare)(\/|$)/;

/** The score at `now` from the touches up to then, with each rule's share. Reasons add up to the score unless capped. */
export function scoreOf(touches: Touch[], now: number) {
  const seen = touches.filter((t) => t.at <= now).sort((a, b) => a.at - b.at);
  const raw = new Map<Rule, { count: number; points: number }>();
  const add = (rule: Rule, at: number, times = 1) => {
    const r = raw.get(rule) ?? { count: 0, points: 0 };
    r.count += times;
    r.points += POINTS[rule].points * times * decay(at, now);
    raw.set(rule, r);
  };
  const days = new Set<number>();
  const named = new Set<string>();
  let read = 0;
  for (const t of seen) {
    if (t.kind === "visit") {
      const day = Math.floor(t.at / DAY);
      if (days.size && !days.has(day)) add("return", t.at);
      days.add(day);
      if (sawDemo(t)) add("demo", t.at);
      if (sawPricing(t)) add("pricing", t.at);
      if (sawCompare(t)) add("compare", t.at);
      if (t.source === "AI") add("ai", t.at);
      const other = (t.pages ?? []).filter((p) => !intent.test(p)).length;
      const room = Math.min(other, READ_CAP - read);
      if (room > 0) {
        add("read", t.at, room);
        read += room;
      }
    } else if (t.kind === "form") {
      add(/demo/i.test(t.title ?? "") ? "demoForm" : "form", t.at);
    } else if (t.kind === "email" && t.action === "clicked") {
      add("click", t.at);
    }
    if (t.who && !named.has(t.who)) {
      if (named.size) add("people", t.at);
      named.add(t.who);
    }
  }
  const reasons: Reason[] = [...raw]
    .map(([rule, r]) => ({
      rule,
      label: POINTS[rule].label,
      count: r.count,
      points: Math.round(r.points),
    }))
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points);
  const total = reasons.reduce((s, r) => s + r.points, 0);
  return { score: Math.min(100, total), reasons, capped: total > 100 };
}

export const stageOf = (score: number): Stage =>
  score >= READY ? "Ready to buy" : score >= ENGAGED ? "Engaged" : "Aware";

/** Where the account crossed each line, worked out at the moment of each touch. */
export function milestonesOf(touches: Touch[]): Milestone[] {
  const out: Milestone[] = [];
  const sorted = [...touches].sort((a, b) => a.at - b.at);
  if (sorted[0]) out.push({ at: sorted[0].at, label: "First visit" });
  const known = sorted.find((t) => t.kind === "form");
  if (known) out.push({ at: known.at, label: "Became known" });
  let engaged = false;
  let ready = false;
  for (const t of sorted) {
    const s = scoreOf(sorted, t.at).score;
    if (!engaged && s >= ENGAGED) {
      engaged = true;
      out.push({ at: t.at, label: "Engaged" });
    }
    if (!ready && s >= READY) {
      ready = true;
      out.push({ at: t.at, label: "Ready to buy" });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// The history --------------------------------------------------------------------------------------------------------

const PAST_PATHS = [
  ["/", "/features"],
  ["/blog/ai-search"],
  ["/pricing"],
  ["/customers", "/pricing"],
  ["/integrations"],
  ["/compare/hubspot"],
  ["/", "/pricing", "/demo"],
];
const PAST_SOURCES: { source: DemoVisit["source"]; referrer: string }[] = [
  { source: "LinkedIn", referrer: "linkedin.com" },
  { source: "Search", referrer: "google.com" },
  { source: "AI", referrer: "chatgpt.com" },
  { source: "Ads", referrer: "Google Ads" },
  { source: "Direct", referrer: "" },
];
const SUBJECTS = [
  "Welcome, here's where to start",
  "How Northwind doubled sign-ups",
  "Your pricing questions, answered",
];

const pick = <T>(r: () => number, list: T[]): T =>
  list[Math.floor(r() * list.length)]!;
const first = (name: string) => name.split(" ")[0]!.toLowerCase();

/**
 * What an account did before today, seeded by the company so it's the same every run: a few visits over the last
 * month and, for some, an earlier form fill and the follow-up emails that went to that person.
 */
export function demoHistory(domain: string, now: number): Touch[] {
  const index = DEMO_COMPANIES.findIndex((c) => c.domain === domain);
  const company = DEMO_COMPANIES[index];
  if (!company) return [];
  const r = seeded(index * 6151 + 29);
  const today = Math.floor(now / DAY) * DAY;
  const count = 2 + Math.floor(r() * 4);
  const days = Array.from(
    { length: count },
    () => 1 + Math.floor(r() * 28),
  ).sort((a, b) => b - a);
  const out: Touch[] = days.map((d, i) => {
    const from = pick(r, PAST_SOURCES);
    return {
      id: `${domain}-h${i}`,
      at: today - d * DAY + Math.floor((9 + r() * 8) * 3_600_000),
      kind: "visit",
      who: null,
      source: from.source,
      referrer: from.referrer,
      pages: pick(r, PAST_PATHS),
    };
  });
  // About half the accounts already gave a name on an earlier visit, then got the welcome emails.
  if (r() < 0.5 && out.length > 1) {
    const at = out[1]!.at + 60_000;
    const person = company.people[0]!;
    out.push({
      id: `${domain}-f`,
      at,
      kind: "form",
      who: person.name,
      title: "Newsletter",
    });
    const after = (out.length - 1) % SUBJECTS.length;
    out.push({
      id: `${domain}-e1`,
      at: at + 3_600_000,
      kind: "email",
      who: person.name,
      title: SUBJECTS[0],
      action: "opened",
    });
    if (r() < 0.7)
      out.push({
        id: `${domain}-e2`,
        at: at + 3 * DAY,
        kind: "email",
        who: person.name,
        title: SUBJECTS[1 + (after % 2)],
        action: "clicked",
      });
  }
  return out.filter((t) => t.at < today).sort((a, b) => a.at - b.at);
}

/** One live visit as touches: the visit, then the form fill if the visitor filled one. */
export function touchesOf(v: DemoVisit): Touch[] {
  const visit: Touch = {
    id: v.id,
    at: v.at,
    kind: "visit",
    who: v.contact?.name ?? null,
    source: v.source,
    referrer: v.referrer,
    pages: v.pages.map((p) => p.path),
    visitId: v.id,
  };
  if (!v.contact) return [visit];
  return [
    visit,
    {
      id: `${v.id}-form`,
      at: v.contact.at,
      kind: "form",
      who: v.contact.name,
      title: v.contact.form,
      visitId: v.id,
    },
  ];
}

// Accounts ---------------------------------------------------------------------------------------------------------

/** Every demo company as an account, its history and today's visits in one line, highest score first. */
export function buildAccounts(visits: DemoVisit[], now: number): Account[] {
  return DEMO_COMPANIES.map((c) => {
    const today = visits.filter((v) => v.company?.domain === c.domain);
    const touches = [
      ...demoHistory(c.domain, now),
      ...today.flatMap(touchesOf),
    ].sort((a, b) => a.at - b.at);
    const { score, reasons, capped } = scoreOf(touches, now);
    const people = new Map<
      string,
      { name: string; title: string; email: string }
    >();
    for (const t of touches) {
      if (!t.who || people.has(t.who)) continue;
      const p = c.people.find((x) => x.name === t.who);
      people.set(t.who, {
        name: t.who,
        title: p?.title ?? "",
        email: `${first(t.who)}@${c.domain}`,
      });
    }
    const firstForm = touches.find((t) => t.kind === "form");
    const before = firstForm
      ? touches.filter((t) => t.kind === "visit" && t.at <= firstForm.at)
      : [];
    return {
      name: c.name,
      domain: c.domain,
      city: c.city,
      country: c.country,
      touches,
      people: [...people.values()],
      unnamed: touches.filter((t) => t.kind === "visit" && !t.who).length,
      visits: touches.filter((t) => t.kind === "visit").length,
      score,
      scoreWeekAgo: scoreOf(touches, now - 7 * DAY).score,
      reasons,
      capped,
      stage: stageOf(score),
      milestones: milestonesOf(touches),
      firstTouch: touches.find((t) => t.kind === "visit") ?? null,
      leadFrom: before.at(-1) ?? null,
      lastSeen: touches.at(-1)?.at ?? 0,
    };
  })
    .filter((a) => a.touches.length)
    .sort((a, b) => b.score - a.score || b.lastSeen - a.lastSeen);
}
