"use client";

// Settings › Billing's plans, laid out like the website's pricing page (claritia-site, tools/pricing.py): a card for each
// paid plan with its limits and what it adds, Free and Enterprise under them, and every plan side by side. Limits,
// prices and locks are read from src/lib/plans.ts, so a card never says something the app doesn't hold.

import { allows, amount, isPaidPlan, monthlyTotal, PACKS, PAID, planById, type Feature, type Interval, type PaidId, type Plan, type PlanId } from "@/lib/plans";
import type { Hue } from "@/lib/nav";
import { BarChart, Bolt, CalendarIcon, Chat, Check, FormIcon, Globe, Grid, Layers, Link, ListIcon, Lock, Mail, Pencil, Plus, Refresh, Search, Send, Share, Star, Users, Branch } from "../../Icons";
import { AiMark } from "../Ai";
import { BrandLogo } from "../BrandLogo";
import { HUE_TILE } from "../Hue";
import { Badge, Button, CardHead, Panel, Segmented } from "../ui";

export const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const DEMO = "mailto:hello@tryclaritia.com?subject=Claritia%20Enterprise";
const PICK: PaidId = "pro";

type Look = { icon: React.ReactNode; hue: Hue };
const ICON = 15;
export const USE = {
  emails: { icon: <Mail size={ICON} />, hue: "orange" },
  credits: { icon: <AiMark size={ICON} />, hue: "sage" },
  submissions: { icon: <FormIcon size={ICON} />, hue: "lilac" },
  socials: { icon: <Share size={ICON} />, hue: "sky" },
  transactional: { icon: <Send size={ICON} />, hue: "teal" },
} satisfies Record<string, Look>;

export function IconTile({ icon, hue }: Look) {
  return <span className={`flex size-7 shrink-0 items-center justify-center rounded-sm ${HUE_TILE[hue]}`}>{icon}</span>;
}

/** The mark's time slots, more of them booked on each bigger plan. */
const BOOKED: Record<PlanId | "enterprise", number> = { free: 1, growth: 4, trial: 8, pro: 8, scale: 12, enterprise: 12 };
export function PlanSlots({ plan }: { plan: PlanId | "enterprise" }) {
  return (
    <span aria-hidden="true" className="grid w-fit shrink-0 grid-cols-4 gap-1">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={`h-2 w-3.5 rounded-[3px] ${i < BOOKED[plan] ? "bg-signal" : "bg-data-soft"}`} />
      ))}
    </span>
  );
}

const short = (n: number | null) => (n === null ? "Unlimited" : n >= 1000 ? `${n / 1000}k` : String(n));

const ABOUT: Record<PaidId, { line: string; after: string; adds: (Look & { text: string })[] }> = {
  growth: {
    line: "For a small team that sends every week",
    after: "Free",
    adds: [
      { icon: <Users size={ICON} />, hue: "gray", text: "Unlimited team members" },
      { icon: <Refresh size={ICON} />, hue: "teal", text: "Leads synced to your CRM" },
      { icon: <Star size={ICON} />, hue: "amber", text: "No Claritia badge on forms" },
      { icon: <Pencil size={ICON} />, hue: "lilac", text: "Payments and signatures on forms" },
    ],
  },
  pro: {
    line: "For a team running campaigns every week",
    after: "Growth",
    adds: [
      { icon: <Link size={ICON} />, hue: "gray", text: "Your own domain on tracked links" },
      { icon: <BarChart size={ICON} />, hue: "sage", text: "Deliverability by mailbox provider" },
      { icon: <Plus size={ICON} />, hue: "orange", text: "Lower price for extra emails" },
      { icon: <Chat size={ICON} />, hue: "sky", text: "Priority email help" },
    ],
  },
  scale: {
    line: "For big lists and a sales team",
    after: "Pro",
    adds: [
      { icon: <Refresh size={ICON} />, hue: "sky", text: "Salesforce, synced both ways" },
      { icon: <Globe size={ICON} />, hue: "gray", text: "Forms on your own domain" },
      { icon: <FormIcon size={ICON} />, hue: "lilac", text: "Unlimited form submissions" },
      { icon: <Chat size={ICON} />, hue: "sky", text: "Chat with our team" },
    ],
  },
};

type PickProps = {
  plan: PlanId;
  /** The plan and interval it pays for now. */
  paysBy: Interval;
  /** What it pays a month for its plan, when that isn't today's price. */
  pays: string | null;
  interval: Interval;
  owner: boolean;
  busy: string;
  onPick: (id: PaidId) => void;
};

function PlanCard({ p, ...o }: PickProps & { p: Plan & { id: PaidId } }) {
  const mine = p.id === o.plan;
  const on = mine && o.interval === o.paysBy;
  const best = p.id === PICK;
  // One black button: Pro, or the plan after the one it has.
  const main = isPaidPlan(o.plan) && o.plan !== "growth" ? p.id === "scale" && o.plan === "pro" : best;
  const uses = [
    { ...USE.emails, label: "Emails", n: p.sends, per: "/mo" },
    { ...USE.credits, label: "AI credits", n: p.aiCredits, per: "/mo" },
    { ...USE.submissions, label: "Submissions", n: p.submissions, per: "/mo" },
    { ...USE.socials, label: "Social accounts", n: p.socials, per: "" },
  ];
  return (
    <section aria-label={p.name} data-plan={p.id} className={`flex min-w-0 flex-col rounded-xl bg-card p-5 ${best ? "ring-2 ring-signal" : "shadow-rest"}`}>
      <div className="flex min-h-[32px] flex-wrap items-start justify-between gap-2">
        <PlanSlots plan={p.id} />
        {mine ? <Badge tone="green">Current plan</Badge> : best ? <Badge tone="green">Best for most teams</Badge> : null}
      </div>
      <h3 className="mt-3 text-[18px] font-bold tracking-[-0.02em] text-ink">{p.name}</h3>
      <p className="mt-0.5 text-[13px] text-pretty text-muted">{ABOUT[p.id].line}</p>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[34px] leading-none font-bold tracking-[-0.035em] text-ink tabular-nums">{on && o.pays ? o.pays : money(monthlyTotal(p, o.interval))}</span>
        <span className="text-[13px] text-muted">/month{o.interval === "year" ? ", billed yearly" : ""}</span>
      </p>
      {o.owner ? (
        <Button icon={false} className="mt-4 w-full" variant={main && !on ? "primary" : "ghost"} disabled={on || !!o.busy} busy={o.busy === p.id} onClick={() => o.onPick(p.id)}>
          {on ? "Current plan" : o.busy === p.id ? "Opening" : mine ? `Switch to ${o.interval === "year" ? "yearly" : "monthly"}` : isPaidPlan(o.plan) ? `Move to ${p.name}` : `Choose ${p.name}`}
        </Button>
      ) : null}
      <ul className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line shadow-rest">
        {uses.map((u) => (
          <li key={u.label} className={`flex min-w-0 flex-col gap-2 p-3 ${best ? "bg-signal-pale" : "bg-card"}`}>
            <IconTile icon={u.icon} hue={u.hue} />
            <span className="min-w-0">
              <span className="block text-[12px] text-muted">{u.label}</span>
              <span className="text-[16px] font-bold tracking-[-0.018em] text-ink tabular-nums">{short(u.n)}</span>
              {u.n !== null && u.per ? <span className="text-[12px] text-muted">{u.per}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[13px] text-muted">Everything in {ABOUT[p.id].after}, plus</p>
      <ul className="mt-3 flex flex-col gap-2.5">
        {ABOUT[p.id].adds.map((a) => (
          <li key={a.text} className="flex min-w-0 items-center gap-2.5 text-[13px] text-ink">
            <IconTile icon={a.icon} hue={a.hue} />
            <span className="min-w-0">{a.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SidePlan({ plan, name, price, line, children }: { plan: "free" | "enterprise"; name: string; price: string; line: string; children?: React.ReactNode }) {
  return (
    <section aria-label={name} data-plan={plan} className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3 rounded-xl bg-card p-5 shadow-rest">
      <PlanSlots plan={plan} />
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="text-[16px] font-bold tracking-[-0.018em] text-ink">
          {name} <span className="ml-1 text-[13px] font-normal tracking-normal text-muted">{price}</span>
        </h3>
        <p className="mt-1 text-[13px] leading-[1.5] text-pretty text-body">{line}</p>
      </div>
      {children}
    </section>
  );
}

export function PlanCards({ onInterval, note, ...o }: PickProps & { onInterval: (i: Interval) => void; note: string | null }) {
  const free = planById("free");
  return (
    <div className="@container flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-3 pb-1">
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="text-[18px] font-bold tracking-[-0.02em] text-ink">Plans</h2>
          {note ? <p className="text-[13px] text-body">{note}</p> : null}
        </div>
        <Segmented
          size="sm"
          label="Billing period"
          value={o.interval}
          onChange={onInterval}
          options={[
            { value: "month", label: "Monthly" },
            { value: "year", label: "Yearly, save 20%" },
          ]}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 @[760px]:grid-cols-3">
        {PAID.map((id) => (
          <PlanCard key={id} p={{ ...planById(id), id }} {...o} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 @[760px]:grid-cols-2">
        <SidePlan plan="free" name="Free" price="$0" line={`${amount(free.sends)} emails, ${amount(free.aiCredits)} AI credits and ${amount(free.submissions)} submissions a month, for one person.`}>
          {o.plan === "free" ? <Badge tone="green">Current plan</Badge> : null}
        </SidePlan>
        <SidePlan plan="enterprise" name="Enterprise" price="Custom" line="Everything in Scale, with limits set to your team and a named account manager.">
          <a href={DEMO} className="press inline-flex h-9 items-center justify-center gap-1.5 rounded-sm px-3.5 text-[13px] font-medium text-ink shadow-outline hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
            <Mail size={14} />
            Book a demo
          </a>
        </SidePlan>
      </div>
    </div>
  );
}

// Every plan side by side ---------------------------------------------------------------------------------------------

const COLS: PlanId[] = ["free", ...PAID];
type Row = { icon?: React.ReactNode; hue?: Hue; logos?: [string, string][]; label: string; of: (p: Plan) => string | boolean };
const locked = (f: Feature) => (p: Plan) => allows(p.id, f);
const every = () => true;
const pack = (at: number) => (p: Plan) => {
  if (!isPaidPlan(p.id)) return false;
  const k = PACKS[at]!;
  return `${money(k.monthly[p.id])}${at === 0 && p.id !== "scale" ? `, up to ${k.max[p.id]}` : ""}`;
};

const GROUPS: { name: string; rows: Row[] }[] = [
  {
    name: "Included each month",
    rows: [
      { ...USE.emails, label: "Emails", of: (p) => amount(p.sends) },
      { ...USE.credits, label: "AI credits", of: (p) => amount(p.aiCredits) },
      { ...USE.submissions, label: "Form submissions", of: (p) => amount(p.submissions) },
      { icon: <Plus size={ICON} />, hue: "orange", label: "10,000 more emails", of: pack(0) },
      { icon: <Bolt size={ICON} />, hue: "sage", label: "1,000 more AI credits", of: pack(1) },
    ],
  },
  {
    name: "Workspace",
    rows: [
      { icon: <Users size={ICON} />, hue: "gray", label: "Team members", of: (p) => (isPaidPlan(p.id) ? "Unlimited" : "1") },
      { icon: <ListIcon size={ICON} />, hue: "teal", label: "Contacts", of: () => "Unlimited" },
      { ...USE.socials, label: "Social accounts", of: (p) => String(p.socials) },
      { icon: <CalendarIcon size={ICON} />, hue: "sky", label: "Social calendar, inbox and analytics", of: every },
      { icon: <Branch size={ICON} />, hue: "indigo", label: "Email campaigns and workflows", of: every },
    ],
  },
  {
    name: "Forms",
    rows: [
      { icon: <FormIcon size={ICON} />, hue: "lilac", label: "Unlimited forms", of: every },
      { icon: <Grid size={ICON} />, hue: "cyan", label: "Every template and style", of: every },
      { icon: <Layers size={ICON} />, hue: "indigo", label: "Pages, logic and file uploads", of: every },
      { icon: <Star size={ICON} />, hue: "amber", label: "No Claritia badge", of: locked("no_badge") },
      { icon: <Pencil size={ICON} />, hue: "lilac", label: "Signatures", of: locked("signatures") },
      { logos: [["Stripe", "stripe.com"]], label: "Payments", of: locked("form_payments") },
      { icon: <Globe size={ICON} />, hue: "gray", label: "Forms on your own domain", of: locked("link_domain") },
    ],
  },
  {
    name: "Email",
    rows: [
      { icon: <Send size={ICON} />, hue: "orange", label: "Follow-up after each submission", of: every },
      { icon: <Link size={ICON} />, hue: "gray", label: "Custom tracking domain", of: locked("tracking_domain") },
      { icon: <BarChart size={ICON} />, hue: "sage", label: "Deliverability", of: locked("inbox_health") },
    ],
  },
  {
    name: "Apps",
    rows: [
      { logos: [["Slack", "slack.com"], ["Google Sheets", "sheets.google.com"], ["Notion", "notion.so"]], label: "Slack, Google Sheets, Notion and more", of: every },
      { logos: [["HubSpot", "hubspot.com"], ["Pipedrive", "pipedrive.com"], ["Attio", "attio.com"]], label: "CRM sync", of: locked("crm") },
      { logos: [["Salesforce", "salesforce.com"]], label: "Salesforce, both ways", of: locked("salesforce") },
    ],
  },
  {
    name: "Help",
    rows: [
      { icon: <Search size={ICON} />, hue: "gray", label: "Help center", of: every },
      { icon: <Mail size={ICON} />, hue: "orange", label: "Email help", of: (p) => (p.id === "free" ? true : p.id === "growth" ? "1 business day" : "Priority") },
      { icon: <Chat size={ICON} />, hue: "sky", label: "Chat help", of: (p) => p.id === "scale" },
    ],
  },
];

function Cell({ v }: { v: string | boolean }) {
  if (typeof v === "string") return <span className="text-[13px] text-ink tabular-nums">{v}</span>;
  return v ? (
    <span className="inline-flex size-5 items-center justify-center rounded-sm bg-signal-soft text-signal-text">
      <Check size={12} />
      <span className="sr-only">Included</span>
    </span>
  ) : (
    <span className="inline-flex size-5 items-center justify-center text-faint">
      <Lock size={12} />
      <span className="sr-only">Not included</span>
    </span>
  );
}

/** `now`: the plan it has, its column tinted. The first column stays in view on a phone. */
export function PlanTable({ now, interval }: { now: PlanId; interval: Interval }) {
  const tint = (id: PlanId) => (id === now ? "bg-signal-pale" : "");
  return (
    <Panel className="overflow-hidden">
      <CardHead label="Compare plans" />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line-strong">
              <th scope="col" className="sticky left-0 z-[1] w-[34%] bg-card max-sm:w-[170px]">
                <span className="sr-only">Feature</span>
              </th>
              {COLS.map((id) => (
                <th key={id} scope="col" className={`px-4 py-3 align-bottom ${tint(id)}`}>
                  <span className="block text-[14px] font-semibold text-ink">{planById(id).name}</span>
                  <span className="block text-[12px] font-normal text-muted tabular-nums">{money(monthlyTotal(planById(id), interval))}/mo</span>
                </th>
              ))}
            </tr>
          </thead>
          {GROUPS.map((g) => (
            <tbody key={g.name}>
              <tr>
                <th scope="colgroup" className="sticky left-0 z-[1] bg-card px-5 pt-6 pb-2 text-[13px] font-medium text-muted">
                  {g.name}
                </th>
                {COLS.map((id) => (
                  <td key={id} className={tint(id)} />
                ))}
              </tr>
              {g.rows.map((r) => (
                <tr key={r.label} className="border-t border-line-light">
                  <th scope="row" className="sticky left-0 z-[1] bg-card py-2 pr-3 pl-5 font-normal">
                    <span className="flex min-w-0 items-center gap-2.5 text-[13px] text-ink">
                      {r.logos ? (
                        <span className="flex shrink-0 items-center gap-1 max-sm:hidden">
                          {r.logos.map(([name, domain]) => (
                            <BrandLogo key={name} name={name} domain={domain} size={18} />
                          ))}
                        </span>
                      ) : (
                        <span className="max-sm:hidden">
                          <IconTile icon={r.icon} hue={r.hue ?? "gray"} />
                        </span>
                      )}
                      <span className="min-w-0">{r.label}</span>
                    </span>
                  </th>
                  {COLS.map((id) => (
                    <td key={id} className={`h-11 px-4 ${tint(id)}`}>
                      <Cell v={r.of(planById(id))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Panel>
  );
}
