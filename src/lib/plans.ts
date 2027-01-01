// The plans, in one place (docs/pricing.md): Stripe checkout, Settings › Billing, pricing.md and the database limits
// (plan_caps, plan_sends and plan_socials in supabase/migrations/259_free_plan.sql) all follow this list. Change both together. The website
// (claritia-site, tools/pricing.py) shows the same numbers.

export type PlanId = "free" | "trial" | "growth" | "pro" | "scale";
export type PaidId = "growth" | "pro" | "scale";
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
  /** Workflow and campaign emails a month (plan_sends in 259), before extra emails. Past it they wait, never dropped. */
  sends: number;
  /** Social accounts the plan may connect (plan_socials in 259). */
  socials: number;
  /** The testing product's limits, for workspaces that still run tests (005, 016). */
  testing: { projects: number | null; minutes: number | null; credits: number | null };
};

/**
 * The free trial's length for a new workspace. Workspaces made before supabase/migrations/254_trial_14_days.sql keep 30
 * days, so a screen about one workspace reads its own end (plan_trial_end), never this. When it ends the workspace is on
 * Free: nothing is saved, workspace_plan (259) answers "free" from then on.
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
  { id: "free", name: "Free", monthly: 0, yearly: 0, submissions: 100, aiCredits: 100, sends: 500, socials: 1, testing: { projects: 1, minutes: 300, credits: 200 } },
  { id: "trial", name: "Free trial", monthly: 0, yearly: 0, submissions: 250, aiCredits: 100, sends: 1000, socials: 3, testing: { projects: 1, minutes: 300, credits: 200 } },
  { id: "growth", name: "Growth", monthly: 59, yearly: 47, submissions: 2500, aiCredits: 2000, sends: 10000, socials: 5, testing: { projects: 3, minutes: 2000, credits: 2000 } },
  { id: "pro", name: "Pro", monthly: 199, yearly: 159, submissions: 10000, aiCredits: 7500, sends: 50000, socials: 15, testing: { projects: null, minutes: 10000, credits: 10000 } },
  { id: "scale", name: "Scale", monthly: 499, yearly: 399, submissions: null, aiCredits: 20000, sends: 200000, socials: 50, testing: { projects: null, minutes: null, credits: null } },
];

export const PAID: PaidId[] = ["growth", "pro", "scale"];
/** What each plan has, as a number (plan_rank in 259): the trial has what Pro has. */
const RANK: Record<PlanId, number> = { free: 0, growth: 1, trial: 2, pro: 2, scale: 3 };

/** Old plan ids still in Stripe metadata or saved links map to their new plan (plan_norm in 259). */
const OLD: Record<string, PlanId> = { starter: "growth", team: "pro", business: "scale" };
export const normPlan = (id: string | null | undefined): PlanId => Object.hasOwn(RANK, id ?? "") ? (id as PlanId) : (OLD[id ?? ""] ?? "trial");

/** A plan by id; old ids map to their new plan. */
export const planById = (id: string | null | undefined): Plan => PLANS.find((p) => p.id === normPlan(id))!;
export const isPaidPlan = (plan: unknown): plan is PaidId => PAID.includes(plan as PaidId);
export const isInterval = (v: unknown): v is Interval => v === "month" || v === "year";

/** What can be bought on top of a paid plan, each month: 10,000 more emails, or 1,000 more AI credits. Billed at the plan's interval (a year is 12 months, no discount). */
export type PackId = "10k" | "credits";
export type Packs = Partial<Record<PackId, number>>;
export type Pack = { id: PackId; adds: number; what: string; monthly: Record<PaidId, number>; max: Record<PaidId, number> };
/** The most of one pack where the plan has no limit of its own. */
const NO_LIMIT = 500;
export const PACKS: Pack[] = [
  { id: "10k", adds: 10000, what: "emails", monthly: { growth: 15, pro: 10, scale: 7 }, max: { growth: 3, pro: 5, scale: NO_LIMIT } },
  { id: "credits", adds: 1000, what: "AI credits", monthly: { growth: 25, pro: 22, scale: 18 }, max: { growth: NO_LIMIT, pro: NO_LIMIT, scale: NO_LIMIT } },
];
/** How many of each pack, from untrusted input: whole numbers, no more than any plan takes. */
export function cleanPacks(v: unknown): Packs {
  const out: Packs = {};
  if (!v || typeof v !== "object") return out;
  for (const p of PACKS) {
    const n = Math.floor(Number((v as Record<string, unknown>)[p.id]));
    if (Number.isFinite(n) && n > 0) out[p.id] = Math.min(NO_LIMIT, n);
  }
  return out;
}
/** The packs a plan takes, of those asked for. */
export function fitPacks(plan: PaidId, packs: Packs): Packs {
  const out: Packs = {};
  for (const p of PACKS) if (packs[p.id]) out[p.id] = Math.min(p.max[plan], packs[p.id]!);
  return out;
}
/** What a set of packs adds a month: "10k" in emails, "credits" in AI credits. */
export const packAdds = (id: PackId, packs: Packs): number => (packs[id] ?? 0) * PACKS.find((p) => p.id === id)!.adds;
/** What a set of packs costs a month on a plan. */
export const packMonthly = (plan: PaidId, packs: Packs): number => PACKS.reduce((t, p) => t + (packs[p.id] ?? 0) * p.monthly[plan], 0);

/** What's held back to a plan and up. Everything else is on every plan. */
export const FEATURES = {
  // Forms and sharing
  signatures: "growth",
  form_payments: "growth",
  no_badge: "growth",
  link_domain: "scale",
  // Routing: route by any answer and by past answers (a form's conditions, the router's rules)
  routing: "pro",
  // Integrations: leads synced to a CRM (Apps, form › Sync). Every other tool, Slack included, is on every plan
  crm: "growth",
  salesforce: "scale",
  // Sending (docs/transactional-newsletter-v4-plan.md K20, K21; plan_feature_rank in 205). The newsletter-only
  // locks went with Newsletters; 205 still ranks them in the database.
  tracking_domain: "pro",
  inbox_health: "pro",
} as const satisfies Record<string, PlanId>;
export type Feature = keyof typeof FEATURES;

/** What each lock is called in the one line that says where it is (lockLine). `many` takes "are". */
const LOCK_WORDS: Record<Feature, { name: string; many?: boolean }> = {
  signatures: { name: "Signatures", many: true },
  form_payments: { name: "Payments on forms", many: true },
  no_badge: { name: "Badge removal" },
  link_domain: { name: "Custom domain" },
  routing: { name: "Conditional routing" },
  crm: { name: "CRM sync" },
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

/** The CRMs, on Growth and up with Salesforce on Scale. Kept in step with plan_tool in supabase/migrations/259_free_plan.sql. */
export const CRM_TOOLS: readonly string[] = ["hubspot", "omniscient", "pipedrive", "attio", "close", "zoho", "dynamics", "gohighlevel", "freshsales", "copper", "keap", "monday"];

/** The feature connecting or sending to a tool needs, or null when it's on every plan. */
export function toolFeature(kind: string | null | undefined): Feature | null {
  if (kind === "salesforce") return "salesforce";
  return kind && CRM_TOOLS.includes(kind) ? "crm" : null;
}

/** Whether a plan has a feature. */
export const allows = (plan: string | null | undefined, f: Feature): boolean => RANK[normPlan(plan)] >= RANK[FEATURES[f]];

/** The Claritia badge on live forms (docs/pricing.md Part 3): on Free, none on the trial or a paid plan. */
export const formBadge = (plan: string | null | undefined): "full" | "small" | "none" => (allows(plan, "no_badge") ? "none" : "full");

/** The lowest plan with a feature, for the upgrade line. */
export const planFor = (f: Feature): Plan => planById(FEATURES[f]);

/** What a plan costs a month, in dollars (a yearly plan's month), before extras. */
export const monthlyTotal = (plan: Plan, interval: Interval): number => (interval === "year" ? plan.yearly : plan.monthly);

/** Stripe's amount in cents for the plan for one billing period. */
export const cents = (plan: Plan, interval: Interval): number => (interval === "year" ? plan.yearly * 12 : plan.monthly) * 100;

/** Stripe's amount in cents for one pack on a plan for one billing period. */
export const packCents = (pack: Pack, plan: PaidId, interval: Interval): number => pack.monthly[plan] * (interval === "year" ? 12 : 1) * 100;

/**
 * AI credits for one uncached Tia step a person asked for, by kind (src/lib/ai/cache.ts). In the chat and the Blog, where
 * the person picks the model, Sonnet uses twice these and Opus four times (src/lib/ai/chatModel.ts). A small change is 1; building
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
