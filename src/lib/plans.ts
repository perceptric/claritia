// The plans, in one place (docs/pricing.md): Stripe checkout, Settings › Billing, pricing.md and the database limits
// (plan_caps, plan_sends and plan_socials in supabase/migrations/225_package_pricing.sql) all follow this list. Change both together. The website
// (claritia-site, tools/pricing.py) shows the same numbers.

export type PlanId = "trial" | "growth" | "pro" | "scale";
export type Interval = "month" | "year";

export type Plan = {
  id: PlanId;
  name: string;
  /** Dollars a month, billed monthly. One flat price for the workspace: every teammate is free. */
  monthly: number;
  /** Dollars a month when billed yearly (20% off); the year is 12 times this. */
  yearly: number;
  /** Null means no limit. On the trial, limits cover the whole of it (plan_carry in 225). */
  submissions: number | null;
  aiCredits: number;
  /** Workflow and campaign emails a month (plan_sends in 225), before email packs. Past it they wait, never dropped. */
  sends: number;
  /** Social accounts the plan may connect (plan_socials in 225). */
  socials: number;
  /** The testing product's limits, for workspaces that still run tests (005, 016). */
  testing: { projects: number | null; minutes: number | null; credits: number | null };
};

/**
 * The free trial's length for a new workspace. Workspaces made before supabase/migrations/254_trial_14_days.sql keep 30
 * days, so a screen about one workspace reads its own end (plan_trial_end), never this. When it ends, sending waits, Tia
 * stops and new posts stop until a plan is picked.
 */
export const TRIAL_DAYS = 14;

/** Stripe takes a free period's end only when it's at least 48 hours away. The hour on top is for getting there. */
const MIN_FREE_MS = 49 * 60 * 60 * 1000;

/** Whether the workspace ever had a subscription, from its last one's status. One whose first payment never went through doesn't count. */
export const hadPlan = (status: string | null | undefined): boolean => !!status && !status.startsWith("incomplete");

/**
 * When the first payment is due if a plan is picked now: the trial's end, or 49 hours from now when it's nearer. Null
 * is right away: the trial is over, or the workspace had a plan before, so canceling and buying again is never free.
 */
export function freeUntil(trialEnd: string | null | undefined, status: string | null | undefined, now = Date.now()): Date | null {
  const end = trialEnd ? new Date(trialEnd).getTime() : 0;
  return end > now && !hadPlan(status) ? new Date(Math.max(end, now + MIN_FREE_MS)) : null;
}

export const PLANS: Plan[] = [
  { id: "trial", name: "Free trial", monthly: 0, yearly: 0, submissions: 250, aiCredits: 100, sends: 1000, socials: 3, testing: { projects: 1, minutes: 300, credits: 200 } },
  { id: "growth", name: "Growth", monthly: 49, yearly: 39, submissions: 2000, aiCredits: 1000, sends: 10000, socials: 5, testing: { projects: 3, minutes: 2000, credits: 2000 } },
  { id: "pro", name: "Pro", monthly: 149, yearly: 119, submissions: 10000, aiCredits: 5000, sends: 50000, socials: 15, testing: { projects: null, minutes: 10000, credits: 10000 } },
  { id: "scale", name: "Scale", monthly: 399, yearly: 319, submissions: null, aiCredits: 15000, sends: 200000, socials: 50, testing: { projects: null, minutes: null, credits: null } },
];

export const PAID: PlanId[] = ["growth", "pro", "scale"];
const ORDER: PlanId[] = ["trial", "growth", "pro", "scale"];

/** Old plan ids still in Stripe metadata or saved links map to their new plan (plan_norm in 225). */
const OLD: Record<string, PlanId> = { free: "trial", starter: "growth", team: "pro", business: "scale" };
export const normPlan = (id: string | null | undefined): PlanId => (ORDER as string[]).includes(id ?? "") ? (id as PlanId) : (OLD[id ?? ""] ?? "trial");

/** A plan by id; old ids map to their new plan. */
export const planById = (id: string | null | undefined): Plan => PLANS.find((p) => p.id === normPlan(id))!;
export const isPaidPlan = (plan: unknown): plan is "growth" | "pro" | "scale" => PAID.includes(plan as PlanId);
export const isInterval = (v: unknown): v is Interval => v === "month" || v === "year";

/** Extra emails a month on top of a paid plan. Billed at the plan's interval (a year is 12 months, no discount). */
export type PackId = "10k" | "50k" | "100k";
export type Pack = { id: PackId; sends: number; monthly: number };
export const PACKS: Pack[] = [
  { id: "10k", sends: 10000, monthly: 10 },
  { id: "50k", sends: 50000, monthly: 40 },
  { id: "100k", sends: 100000, monthly: 70 },
];
export const isPack = (v: unknown): v is PackId => PACKS.some((p) => p.id === v);
export const packById = (id: PackId): Pack => PACKS.find((p) => p.id === id)!;
/** How many of each pack, from untrusted input: whole numbers from 0 to 20. */
export function cleanPacks(v: unknown): Partial<Record<PackId, number>> {
  const out: Partial<Record<PackId, number>> = {};
  if (!v || typeof v !== "object") return out;
  for (const p of PACKS) {
    const n = Math.floor(Number((v as Record<string, unknown>)[p.id]));
    if (Number.isFinite(n) && n > 0) out[p.id] = Math.min(20, n);
  }
  return out;
}
/** Extra emails a month from a set of packs. */
export const packSends = (packs: Partial<Record<PackId, number>>): number => PACKS.reduce((t, p) => t + (packs[p.id] ?? 0) * p.sends, 0);
/** What a set of packs costs a month. */
export const packMonthly = (packs: Partial<Record<PackId, number>>): number => PACKS.reduce((t, p) => t + (packs[p.id] ?? 0) * p.monthly, 0);

/** What's held back to a plan and up. Everything else is on every plan. */
export const FEATURES = {
  // Forms and sharing
  signatures: "growth",
  form_payments: "growth",
  no_badge: "growth",
  partial: "pro",
  link_domain: "scale",
  // Routing: route by any answer and by past answers (a form's conditions, the router's rules)
  routing: "pro",
  // Integrations: the tools leads go to and come from (Settings › Integrations, form › Sync), Slack included
  integrations: "growth",
  salesforce: "scale",
  // Sending (docs/transactional-newsletter-v4-plan.md K20, K21; plan_feature_rank in 205). The newsletter-only
  // locks went with Newsletters; 205 still ranks them in the database.
  tracking_domain: "pro",
  inbox_health: "pro",
} as const satisfies Record<string, PlanId>;
export type Feature = keyof typeof FEATURES;

/**
 * What an open free trial has although its plan is a paid one (docs/pricing.md, The trial): people try Claritia with
 * the tools they already use, and the tools stop with the trial. Kept in step with plan_allows in
 * supabase/migrations/251_trial_integrations.sql.
 */
export const TRIAL_FEATURES: readonly Feature[] = ["integrations"];

/** What each lock is called in the one line that says where it is (lockLine). `many` takes "are". */
const LOCK_WORDS: Record<Feature, { name: string; many?: boolean }> = {
  signatures: { name: "Signatures", many: true },
  form_payments: { name: "Payments on forms", many: true },
  no_badge: { name: "Badge removal" },
  partial: { name: "Partial submissions", many: true },
  link_domain: { name: "Custom domain" },
  routing: { name: "Conditional routing" },
  integrations: { name: "Integrations", many: true },
  salesforce: { name: "Salesforce" },
  tracking_domain: { name: "A custom tracking domain" },
  inbox_health: { name: "Deliverability" },
};

/** The one line for a locked feature: "Signatures are on Growth and up.", "Salesforce is on Scale." */
export function lockLine(f: Feature): string {
  const w = LOCK_WORDS[f];
  const p = planFor(f);
  return `${w.name} ${w.many ? "are" : "is"} on ${p.name}${p.id === "scale" ? "" : " and up"}.`;
}

/**
 * Tools on every plan (docs/pricing.md Part 4, Free): the webhook, and Google Forms import. Everything else in
 * Apps is on the free trial while it lasts and on Growth and up, and Salesforce on Scale. Kept in step with plan_tool in
 * supabase/migrations/171_plan_locks.sql.
 */
export const FREE_TOOLS: readonly string[] = ["api", "google_forms", "capybaroar", "arrowsterr"];

/** The feature connecting or sending to a tool needs, or null when it's on every plan. */
export function toolFeature(kind: string | null | undefined): Feature | null {
  if (!kind || FREE_TOOLS.includes(kind)) return null;
  return kind === "salesforce" ? "salesforce" : "integrations";
}

/** The feature a form destination needs: a webhook is on every plan; a tool or Slack is an integration. */
export function destinationFeature(kind: string, sourceKind?: string | null): Feature | null {
  if (kind === "webhook") return null;
  if (kind === "slack") return "integrations";
  return sourceKind ? toolFeature(sourceKind) : "integrations";
}

/** Whether a plan has a feature. `open`: false once the free trial has ended (plan_open in 225). */
export const allows = (plan: string | null | undefined, f: Feature, open = true): boolean =>
  ORDER.indexOf(planById(plan).id) >= ORDER.indexOf(FEATURES[f]) || (open && normPlan(plan) === "trial" && TRIAL_FEATURES.includes(f));

/** The Claritia badge on live forms (docs/pricing.md Part 3): on the trial, none on a paid plan. */
export const formBadge = (plan: string | null | undefined): "full" | "small" | "none" => (allows(plan, "no_badge") ? "none" : "full");

/** The lowest plan with a feature, for the upgrade line. */
export const planFor = (f: Feature): Plan => planById(FEATURES[f]);

/** What a plan costs a month, in dollars (a yearly plan's month), before email packs. */
export const monthlyTotal = (plan: Plan, interval: Interval): number => (interval === "year" ? plan.yearly : plan.monthly);

/** Stripe's amount in cents for the plan for one billing period. */
export const cents = (plan: Plan, interval: Interval): number => (interval === "year" ? plan.yearly * 12 : plan.monthly) * 100;

/** Stripe's amount in cents for one pack for one billing period. */
export const packCents = (pack: Pack, interval: Interval): number => (interval === "year" ? pack.monthly * 12 : pack.monthly) * 100;

/**
 * AI credits for one uncached Tia step a person asked for, by kind (src/lib/ai/cache.ts). A small change is 1; building
 * a whole new form is about 10 (brief 1, plan 1, build 8). A step replayed from the cache is free, and so is work no
 * one asked for in the moment (reading a brand, matching templates while someone types).
 */
const CREDIT_COST: Record<string, number> = {
  form_new_brief: 1,
  form_new_plan: 1,
  form_new_build: 8,
  form_new_edit: 1,
  studio_chat: 1,
  studio_translate: 1,
  email_chat: 1,
  email_template: 1,
  email_rule: 1,
  automation_build: 2,
  router_chat: 1,
  agent_chat: 1,
  page_write: 2,
  page_change: 1,
  blog_write: 2,
  blog_edit: 1,
};
export const creditCost = (kind: string): number => CREDIT_COST[kind] ?? 0;

/** "2,000" or "Unlimited". */
export const amount = (n: number | null) => (n === null ? "Unlimited" : n.toLocaleString("en-US"));
