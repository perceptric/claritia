"use client";

// Settings › Billing (docs/pricing.md): the plan (Free, or the trial and its days left), this month's emails, AI
// credits and submissions, the three paid plans, and extra emails and credits. A first plan goes through Stripe's checkout; paid to
// paid and packs change the subscription in place, prorated; cards, invoices and cancelling are on Stripe's billing
// page. Only the owner changes anything.

import { Mail } from "../../Icons";
import { useEffect, useRef, useState } from "react";
import { amount, fitPacks, freeUntil, isPaidPlan, monthlyTotal, PACKS, packAdds, packMonthly, PAID, planById, type Interval, type Packs, type PaidId, type PlanId } from "@/lib/plans";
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
  packs?: Partial<Record<string, number>>;
  extra_sends?: number;
  extra_credits?: number;
  /** What the workspace pays a month, in cents: a team that joined at an older price keeps it. Null until Stripe says. */
  plan_cents?: number | null;
  extras_cents?: number | null;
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
const dollars = (c: number) => money(c / 100);

export function BillingSettings({ sb, session, ws, role }: Pick<ViewProps, "sb" | "session" | "ws"> & { role: Role }) {
  const now = useNow();
  const q = useQuery(planStatusKey(ws.id), async () => must(await sb.rpc("plan_status", { p_ws: ws.id })) as PlanStatus, { staleMs: 0 });
  // The same read as Emails › Workflows › Logs (232).
  const tx = useQuery(`tx_usage:${ws.id}`, async () => must(await sb.rpc("transactional_usage", { p_ws: ws.id })) as { sends: number; cap: number }).data;
  const [picked, setPeriod] = useState<Interval | null>(null);
  const [draft, setDraft] = useState<Packs | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const s = q.data;
  const paid = isPaidPlan(s?.plan);
  // A paying workspace opens on the period it pays by.
  const interval: Interval = picked ?? (s && paid ? s.interval : "month");

  // What it has now, email packs of any size counted in 10,000s.
  const had: Packs = { "10k": Math.round((s?.extra_sends ?? 0) / 10000), credits: Math.round((s?.extra_credits ?? 0) / 1000) };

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
  const pick = (id: PaidId) =>
    go(id, async () => {
      if (!s) return;
      if (!paid || !s.subscription) return openUrl("/api/billing/checkout", { workspaceId: ws.id, plan: id, interval });
      const next = planById(id);
      const kept = fitPacks(id, had);
      const extras = PACKS.filter((p) => kept[p.id]).map((p) => `${packAdds(p.id, kept).toLocaleString("en-US")} extra ${p.what}`);
      const ok = await askConfirm(`Move to ${next.name}`, {
        body: `${money(monthlyTotal(next, interval) + packMonthly(id, kept))}/month${extras.length ? ` with ${extras.join(" and ")}` : ""}${interval === "year" ? ", billed yearly" : ""}. ${s.status === "trialing" && s.period_end ? `You won't be charged until ${DATE.format(new Date(s.period_end))}.` : "The difference is prorated."}`,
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
  const packs = draft ?? had;
  const packsChanged = PACKS.some((p) => (packs[p.id] ?? 0) !== (had[p.id] ?? 0));
  const savePacks = () =>
    go("packs", async () => {
      const lines = PACKS.filter((p) => (packs[p.id] ?? 0) !== (had[p.id] ?? 0)).map((p) => {
        const adds = packAdds(p.id, packs);
        return adds ? `${adds.toLocaleString("en-US")} extra ${p.what} for ${money(packMonthly(s.plan as PaidId, { [p.id]: packs[p.id] }))}/month.` : `No extra ${p.what}.`;
      });
      if (!(await askConfirm("Change extra emails and AI credits", { body: `${lines.join(" ")} The difference is prorated.`, ok: "Save" }))) return;
      await postJson(session, "/api/billing/change", { workspaceId: ws.id, plan: s.plan, interval: s.interval, packs });
      setDraft(null);
      invalidate(planStatusKey(ws.id));
      toast("Extras saved");
    });
  const daysLeft = s.trial_end ? Math.max(0, Math.ceil((new Date(s.trial_end).getTime() - now) / DAY)) : null;
  const free = !paid ? freeUntil(s.trial_end, s.status, now) : null;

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
          {paid ? <Badge>{s.interval === "year" ? "Yearly" : "Monthly"}</Badge> : null}
          {s.status === "past_due" ? <Badge tone="red">Payment due</Badge> : null}
          {!paid ? (
            daysLeft !== null ? <span className="text-[13px] text-muted">{daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}, then Free</span> : null
          ) : (
            <span className="text-[13px] text-muted">
              {dollars((s.plan_cents ?? monthlyTotal(current, s.interval) * 100) + (s.extras_cents ?? packMonthly(s.plan as PaidId, had) * 100))}/month
              {s.period_end ? `, ${s.status === "trialing" ? "first payment" : "renews"} ${DATE.format(new Date(s.period_end))}` : ""}
            </span>
          )}
        </div>
      </Panel>

      <Panel>
        <CardHead label={s.plan === "trial" ? "Free trial" : "This month"} />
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
          {PAID.map(planById).map((p) => {
            const on = p.id === s.plan && interval === s.interval;
            return (
              <div key={p.id} className={`flex min-w-0 flex-col gap-3 rounded-lg p-4 ${on ? "shadow-focus" : "shadow-rest"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-medium text-ink">{p.name}</span>
                  {on ? <Badge tone="green">Current</Badge> : null}
                </div>
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="text-[28px] leading-none font-bold tracking-[-0.035em] text-ink">{on && s.plan_cents ? dollars(s.plan_cents) : money(monthlyTotal(p, interval))}</span>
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
                  <Button className="mt-auto w-full" variant={on ? "ghost" : "primary"} disabled={on || !!busy} busy={busy === p.id} onClick={() => pick(p.id as PaidId)}>
                    {on ? "Current plan" : busy === p.id ? "Opening" : !paid ? `Choose ${p.name}` : `Move to ${p.name}`}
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
        <PlanShelf plan={s.plan} interval={interval} owner={owner} busy={busy} onPick={(id) => void pick(id as PaidId)} />
      </div>

      {paid && s.packs !== undefined ? (
        <Panel>
          <CardHead label="Extra emails and AI credits">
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
                  <span className="text-[13px] text-ink">+{p.adds.toLocaleString("en-US")} {p.what}/month</span>
                  <span className="text-[13px] text-muted">{money(p.monthly[s.plan as PaidId] * (s.interval === "year" ? 12 : 1))}/{s.interval === "year" ? "year" : "month"} each</span>
                </div>
                <NumberField label={`${p.adds.toLocaleString("en-US")} more ${p.what}`} value={packs[p.id] ?? 0} min={0} max={Math.max(p.max[s.plan as PaidId], had[p.id] ?? 0)} disabled={!owner || !!busy} onChange={(n) => setDraft({ ...packs, [p.id]: n })} />
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
