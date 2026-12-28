"use client";

// Settings › Billing (docs/pricing.md): the plan (or the free trial and its days left), this month's emails, AI
// credits and submissions, the three paid plans, and email packs. Trial to paid goes through Stripe's checkout; paid to
// paid and packs change the subscription in place, prorated; cards, invoices and cancelling are on Stripe's billing
// page. Only the owner changes anything.

import { Mail } from "../../Icons";
import { useEffect, useRef, useState } from "react";
import { amount, freeUntil, monthlyTotal, PACKS, packMonthly, PLANS, planById, type Interval, type PackId, type PlanId } from "@/lib/plans";
import { Meter } from "../Chart";
import { askConfirm } from "../Dialogs";
import { PlanShelf } from "../PlanLock";
import { useNow } from "../people";
import { toast } from "../Toaster";
import { Badge, Button, CardHead, ErrorNote, errorText, invalidate, Loading, must, NumberField, Panel, postJson, Segmented, useQuery, type Role, type ViewProps } from "../ui";

export type PlanStatus = {
  plan: PlanId;
  interval: Interval;
  status: string | null;
  period_end: string | null;
  customer: boolean;
  subscription: boolean;
  /** Before 225_package_pricing.sql the database sends none of these. */
  trial_end?: string | null;
  open?: boolean;
  packs?: Partial<Record<PackId, number>>;
  extra_sends?: number;
  socials_cap?: number;
  submissions: number;
  submissions_cap: number | null;
  ai_credits: number;
  ai_credits_cap: number;
  /** Before 144_send_limits.sql the database sends neither. */
  sends?: number;
  sends_cap?: number;
};

export const planStatusKey = (ws: string) => `plan_status:${ws}`;

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

function Used({ label, used, cap }: { label: string; used: number; cap: number | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-5 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-[13px] text-body">{label}</span>
        <span className="text-[13px] text-ink tabular-nums">
          {used.toLocaleString("en-US")} <span className="text-muted">of {amount(cap)}</span>
        </span>
      </div>
      {cap !== null ? <Meter label={label} value={used} max={cap} tone={used >= cap ? "warning" : "data"} /> : null}
    </div>
  );
}

const DAY = 86_400_000;
const PAID_PLANS = PLANS.filter((p) => p.id !== "trial");

export function BillingSettings({ sb, session, ws, role }: Pick<ViewProps, "sb" | "session" | "ws"> & { role: Role }) {
  const now = useNow();
  const q = useQuery(planStatusKey(ws.id), async () => must(await sb.rpc("plan_status", { p_ws: ws.id })) as PlanStatus, { staleMs: 0 });
  // The same read as Emails › Workflows › Logs (232).
  const tx = useQuery(`tx_usage:${ws.id}`, async () => must(await sb.rpc("transactional_usage", { p_ws: ws.id })) as { sends: number; cap: number }).data;
  const [picked, setPeriod] = useState<Interval | null>(null);
  const [draft, setDraft] = useState<Partial<Record<PackId, number>> | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const s = q.data;
  const trial = !s || s.plan === "trial";
  // A paying workspace opens on the period it pays by.
  const interval: Interval = picked ?? (s && !trial ? s.interval : "month");

  // Back from Stripe's checkout: the webhook may land a moment after the page, so read again shortly.
  useEffect(() => {
    if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("billing")) return;
    const t = setTimeout(() => invalidate(planStatusKey(ws.id)), 2500);
    return () => clearTimeout(t);
  }, [ws.id]);

  // From the sidebar's card (?more=1): open on what the next plan adds, once the page has it.
  const more = useRef<HTMLDivElement>(null);
  const loaded = !!s;
  useEffect(() => {
    if (!loaded || !new URLSearchParams(window.location.search).has("more")) return;
    more.current?.scrollIntoView({ block: "start" });
  }, [loaded]);

  const go = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const openUrl = async (path: string, body: object) => {
    const { url } = await postJson<{ url: string }>(session, path, body);
    window.location.assign(url);
  };
  const pick = (id: PlanId) =>
    go(id, async () => {
      if (!s) return;
      if (trial || !s.subscription) return openUrl("/api/billing/checkout", { workspaceId: ws.id, plan: id, interval });
      const next = planById(id);
      const ok = await askConfirm(`Move to ${next.name}`, {
        body: `${money(monthlyTotal(next, interval))}/month${interval === "year" ? ", billed yearly" : ""}. ${s.status === "trialing" && s.period_end ? `You won't be charged until ${DATE.format(new Date(s.period_end))}.` : "The difference is prorated."}`,
        ok: `Move to ${next.name}`,
      });
      if (!ok) return;
      await postJson(session, "/api/billing/change", { workspaceId: ws.id, plan: id, interval });
      invalidate(planStatusKey(ws.id));
      toast(`Moved to ${next.name}`);
    });

  if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
  if (!s) return <Loading />;
  const current = planById(s.plan);
  const packs = draft ?? s.packs ?? {};
  const packsChanged = draft !== null && PACKS.some((p) => (draft[p.id] ?? 0) !== (s.packs?.[p.id] ?? 0));
  const savePacks = () =>
    go("packs", async () => {
      await postJson(session, "/api/billing/change", { workspaceId: ws.id, plan: s.plan, interval: s.interval, packs });
      setDraft(null);
      invalidate(planStatusKey(ws.id));
      toast("Email packs saved");
    });
  const daysLeft = s.trial_end ? Math.max(0, Math.ceil((new Date(s.trial_end).getTime() - now) / DAY)) : null;
  const ended = s.open === false;
  const free = trial ? freeUntil(s.trial_end, s.status, now) : null;

  return (
    <div className="flex flex-col gap-5">
      <ErrorNote message={error} />
      <Panel>
        <CardHead label="Plan">
          {owner && s.customer ? (
            <Button variant="plain" className="h-7 px-2" disabled={!!busy} busy={busy === "portal"} onClick={() => go("portal", () => openUrl("/api/billing/portal", { workspaceId: ws.id }))}>
              Manage billing
            </Button>
          ) : null}
        </CardHead>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-4">
          <span className="text-[16px] font-medium text-ink">{current.name}</span>
          {!trial ? <Badge>{s.interval === "year" ? "Yearly" : "Monthly"}</Badge> : null}
          {s.status === "past_due" ? <Badge tone="red">Payment due</Badge> : null}
          {trial ? (
            ended ? (
              <Badge tone="red">Ended</Badge>
            ) : daysLeft !== null ? (
              <span className="text-[13px] text-muted">{daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}</span>
            ) : null
          ) : (
            <span className="text-[13px] text-muted">
              {money(monthlyTotal(current, s.interval) + packMonthly(s.packs ?? {}))}/month
              {s.period_end ? `, ${s.status === "trialing" ? "first payment" : "renews"} ${DATE.format(new Date(s.period_end))}` : ""}
            </span>
          )}
        </div>
        {trial && ended ? <p className="px-5 pb-4 text-[13px] text-body">Sending, Tia and new posts are paused. Choose a plan to resume.</p> : null}
      </Panel>

      <Panel>
        <CardHead label={trial ? "Free trial" : "This month"} />
        <div className="flex flex-col divide-y divide-line">
          {s.sends_cap !== undefined ? <Used label="Emails" used={s.sends ?? 0} cap={s.sends_cap} /> : null}
          {tx ? <Used label="Transactional emails" used={tx.sends} cap={tx.cap} /> : null}
          <Used label="AI credits" used={s.ai_credits} cap={s.ai_credits_cap} />
          <Used label="Submissions" used={s.submissions} cap={s.submissions_cap} />
        </div>
      </Panel>

      <Panel>
        <CardHead label="Plans">
          <Segmented
            size="sm"
            label="Billing period"
            value={interval}
            onChange={setPeriod}
            options={[
              { value: "month", label: "Monthly" },
              { value: "year", label: "Yearly, save 20%" },
            ]}
          />
        </CardHead>
        {owner && free ? <p className="px-5 pt-4 text-[13px] text-body">You won&apos;t be charged until {DATE.format(free)}.</p> : null}
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {PAID_PLANS.map((p) => {
            const on = p.id === s.plan && interval === s.interval;
            return (
              <div key={p.id} className={`flex min-w-0 flex-col gap-3 rounded-lg p-4 ${on ? "shadow-focus" : "shadow-rest"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-medium text-ink">{p.name}</span>
                  {on ? <Badge tone="green">Current</Badge> : null}
                </div>
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="text-[28px] leading-none font-bold tracking-[-0.035em] text-ink">{money(monthlyTotal(p, interval))}</span>
                  <span className="text-[13px] text-muted">/month</span>
                </div>
                <div className="flex flex-col gap-1 text-[13px] text-body">
                  <span>{amount(p.sends)} emails/month</span>
                  <span>{amount(p.aiCredits)} AI credits/month</span>
                  <span>{amount(p.submissions)} submissions/month</span>
                  <span>{p.socials} social accounts</span>
                  <span>Unlimited team members</span>
                </div>
                {owner ? (
                  <Button className="mt-auto w-full" variant={on ? "ghost" : "primary"} disabled={on || !!busy} busy={busy === p.id} onClick={() => pick(p.id)}>
                    {on ? "Current plan" : busy === p.id ? "Opening" : trial ? `Choose ${p.name}` : `Move to ${p.name}`}
                  </Button>
                ) : null}
              </div>
            );
          })}
          <div className="flex min-w-0 flex-col gap-3 rounded-lg p-4 shadow-rest">
            <span className="text-[14px] font-medium text-ink">Enterprise</span>
            <span className="text-[28px] leading-none font-bold tracking-[-0.035em] text-ink">Custom</span>
            <div className="flex flex-col gap-1 text-[13px] text-body">
              <span>Custom email volume</span>
              <span>Custom social accounts</span>
              <span>A named account manager</span>
            </div>
            <a href="mailto:hello@tryclaritia.com?subject=Claritia%20Enterprise" className="mt-auto inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-sm text-[13px] font-medium text-ink shadow-outline hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
              <Mail size={14} />
              Book a demo
            </a>
          </div>
        </div>
      </Panel>

      <div ref={more} className="flex scroll-mt-5 flex-col gap-5 empty:hidden">
        <PlanShelf plan={s.plan} open={s.open !== false} interval={interval} owner={owner} busy={busy} onPick={(id) => void pick(id)} />
      </div>

      {!trial && s.packs !== undefined ? (
        <Panel>
          <CardHead label="Email packs">
            {owner && packsChanged ? (
              <Button variant="primary" className="h-7 px-2.5" disabled={!!busy} busy={busy === "packs"} onClick={savePacks}>
                Save
              </Button>
            ) : null}
          </CardHead>
          <div className="flex flex-col divide-y divide-line">
            {PACKS.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 flex-col">
                  <span className="text-[13px] text-ink">+{p.sends.toLocaleString("en-US")} emails/month</span>
                  <span className="text-[13px] text-muted">{money(s.interval === "year" ? p.monthly * 12 : p.monthly)}/{s.interval === "year" ? "year" : "month"} each</span>
                </div>
                <NumberField label={`${p.sends.toLocaleString("en-US")} email packs`} value={packs[p.id] ?? 0} min={0} max={20} disabled={!owner || !!busy} onChange={(n) => setDraft({ ...packs, [p.id]: n })} />
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
