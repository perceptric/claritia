// Accounts, journeys and scores on the Visitors page (docs/visitors-plan.md, "Accounts, score and journey"): every
// company's touches put in one line, the way Dreamdata reads a B2B buyer as an account rather than one person. All
// of it is worked out in the browser from the workspace's visits (src/lib/visitors/feed.ts), so it's pure and tested
// (tests/visitorsAccounts.test.ts). Nothing here guesses a name: people come only from their own form fills.

import type { Visit } from "./feed.ts";

const DAY = 86_400_000;

export type Touch = {
  id: string;
  at: number;
  /** A visit to the site, a form fill, or a reply to one of the team's emails. */
  kind: "visit" | "form" | "email";
  /** The person, when they gave their name; null for an unnamed visitor. */
  who: string | null;
  /** For a visit: where it came from. */
  source?: Visit["source"];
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
export type Stage = "High intent" | "Engaged" | "Aware";
export type Milestone = {
  at: number;
  label: "First visit" | "Identified" | "Engaged" | "High intent";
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

export type Rule =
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
  demoForm: { points: 30, label: "Requested a demo" },
  form: { points: 20, label: "Submitted a form" },
  demo: { points: 15, label: "Viewed the demo page" },
  pricing: { points: 12, label: "Viewed pricing" },
  people: { points: 10, label: "Additional visitor from the company" },
  compare: { points: 8, label: "Viewed a comparison page" },
  return: { points: 6, label: "Returned on another day" },
  click: { points: 4, label: "Clicked an email" },
  ai: { points: 3, label: "Arrived from an AI assistant" },
  read: { points: 1, label: "Viewed other pages" },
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

/** Every rule, the ones that scored first (most points first), then the rest in the order of what they're worth. */
export function criteriaOf(reasons: Reason[]): (Reason & { worth: number })[] {
  const met = new Map(reasons.map((r) => [r.rule, r]));
  const rules = Object.keys(POINTS) as Rule[];
  const scored = reasons
    .filter((r) => r.points > 0)
    .map((r) => ({ ...r, worth: POINTS[r.rule].points }));
  const rest = rules
    .filter((rule) => !(met.get(rule)?.points ?? 0))
    .map((rule) => ({
      rule,
      label: POINTS[rule].label,
      count: 0,
      points: 0,
      worth: POINTS[rule].points,
    }))
    .sort((a, b) => b.worth - a.worth);
  return [...scored.sort((a, b) => b.points - a.points), ...rest];
}

export const stageOf = (score: number): Stage =>
  score >= READY ? "High intent" : score >= ENGAGED ? "Engaged" : "Aware";

/** Where the account crossed each line, worked out at the moment of each touch. */
export function milestonesOf(touches: Touch[]): Milestone[] {
  const out: Milestone[] = [];
  const sorted = [...touches].sort((a, b) => a.at - b.at);
  if (sorted[0]) out.push({ at: sorted[0].at, label: "First visit" });
  const known = sorted.find((t) => t.kind === "form");
  if (known) out.push({ at: known.at, label: "Identified" });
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
      out.push({ at: t.at, label: "High intent" });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** One live visit as touches: the visit, then the form fill if the visitor filled one. */
export function touchesOf(v: Visit): Touch[] {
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

/** Every company that visited as an account, its visits and form fills in one line, highest score first. */
export function buildAccounts(visits: Visit[], now: number): Account[] {
  const by = new Map<string, Visit[]>();
  for (const v of visits) {
    if (!v.company) continue;
    const list = by.get(v.company.domain) ?? [];
    list.push(v);
    by.set(v.company.domain, list);
  }
  return [...by.entries()]
    .map(([domain, list]) => {
      const latest = list.reduce((x, y) => (y.last > x.last ? y : x));
      const touches = list.flatMap(touchesOf).sort((a, b) => a.at - b.at);
      const { score, reasons, capped } = scoreOf(touches, now);
      const people = new Map<string, { name: string; title: string; email: string }>();
      for (const v of list)
        if (v.contact && !people.has(v.contact.email || v.contact.name))
          people.set(v.contact.email || v.contact.name, {
            name: v.contact.name,
            title: v.contact.title,
            email: v.contact.email,
          });
      const firstForm = touches.find((t) => t.kind === "form");
      const before = firstForm
        ? touches.filter((t) => t.kind === "visit" && t.at <= firstForm.at)
        : [];
      return {
        name: latest.company?.name ?? domain,
        domain,
        city: latest.city,
        country: latest.country,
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
        lastSeen: Math.max(...list.map((v) => v.last)),
      };
    })
    .sort((a, b) => b.score - a.score || b.lastSeen - a.lastSeen);
}
