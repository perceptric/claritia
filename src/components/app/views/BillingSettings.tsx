"use client";

// Settings › Billing (docs/pricing.md): the plan (Free, or the trial and its days left), this month's emails, AI
// credits and submissions, extra emails and credits, and every plan
// (PlanCards.tsx). A first plan goes through Stripe's checkout; paid to
// paid and packs change the subscription in place, prorated; cards, invoices and cancelling are on Stripe's billing
// page. Only the owner changes anything.

import { useEffect, useRef, useState } from "react";
import { amount, fitPacks, freeUntil, isPaidPlan, monthlyTotal, PACKS, packAdds, packMonthly, planById, type Interval, type Packs, type PaidId, type PlanId } from "@/lib/plans";
import { Meter } from "../Chart";
import { askConfirm } from "../Dialogs";
import { useNow } from "../people";
import { toast } from "../Toaster";
import { Badge, Button, CardHead, ErrorNote, errorText, invalidate, Loading, must, NumberField, Panel, postJson, useQuery, type Role, type ViewProps } from "../ui";
import { IconTile, money, PlanCards, PlanSlots, PlanTable, USE } from "./PlanCards";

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

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

function Used({ look, label, used, cap }: { look: keyof typeof USE; label: string; used: number; cap: number | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 bg-card p-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <IconTile {...USE[look]} />
        <span className="min-w-0 text-[13px] text-body">{label}</span>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[22px] leading-none font-bold tracking-[-0.025em] text-ink tabular-nums">{used.toLocaleString("en-US")}</span>
        <span className="text-[13px] text-muted tabular-nums">of {amount(cap)}</span>
      </p>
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

  // From the sidebar's card (?more=1): open on the plans, once the page has them.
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
      <Panel className="@container overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-5">
          <PlanSlots plan={s.plan} />
          <div className="min-w-0 flex-1 basis-52">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-bold tracking-[-0.02em] text-ink">{current.name}</h2>
              {paid ? <Badge>{s.interval === "year" ? "Yearly" : "Monthly"}</Badge> : null}
              {s.status === "past_due" ? <Badge tone="red">Payment due</Badge> : null}
            </div>
            <p className="mt-0.5 text-[13px] text-muted">
              {!paid
                ? daysLeft !== null
                  ? `${daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}, then Free`
                  : "$0/month"
                : `${dollars((s.plan_cents ?? monthlyTotal(current, s.interval) * 100) + (s.extras_cents ?? packMonthly(s.plan as PaidId, had) * 100))}/month${s.period_end ? `, ${s.status === "trialing" ? "first payment" : "renews"} ${DATE.format(new Date(s.period_end))}` : ""}`}
            </p>
          </div>
          {owner && s.customer ? (
            <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "portal"} onClick={() => go("portal", () => openUrl("/api/billing/portal", { workspaceId: ws.id }))}>
              Manage billing
            </Button>
          ) : null}
        </div>
        {/* Hairlines between the cells: a 1px gap over the line color. */}
        <section aria-label={s.plan === "trial" ? "Used in the trial" : "Used this month"} className="grid grid-cols-1 gap-px border-t border-line bg-line @[440px]:grid-cols-2 @[820px]:grid-cols-4">
          {s.sends_cap !== undefined ? <Used look="emails" label="Emails" used={s.sends ?? 0} cap={s.sends_cap} /> : null}
          {tx ? <Used look="transactional" label="Transactional emails" used={tx.sends} cap={tx.cap} /> : null}
          <Used look="credits" label="AI credits" used={s.ai_credits} cap={s.ai_credits_cap} />
          <Used look="submissions" label="Submissions" used={s.submissions} cap={s.submissions_cap} />
        </section>
      </Panel>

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
                <IconTile {...USE[p.id === "10k" ? "emails" : "credits"]} />
                <div className="flex min-w-0 flex-1 basis-40 flex-col">
                  <span className="text-[14px] font-semibold text-ink">+{p.adds.toLocaleString("en-US")} {p.what}/month</span>
                  <span className="text-[13px] text-muted">{money(p.monthly[s.plan as PaidId] * (s.interval === "year" ? 12 : 1))}/{s.interval === "year" ? "year" : "month"} each</span>
                </div>
                <NumberField label={`${p.adds.toLocaleString("en-US")} more ${p.what}`} value={packs[p.id] ?? 0} min={0} max={Math.max(p.max[s.plan as PaidId], had[p.id] ?? 0)} disabled={!owner || !!busy} onChange={(n) => setDraft({ ...packs, [p.id]: n })} />
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      <div ref={more} className="scroll-mt-5">
        <PlanCards
          plan={s.plan}
          paysBy={s.interval}
          pays={s.plan_cents ? dollars(s.plan_cents) : null}
          interval={interval}
          onInterval={setPeriod}
          note={owner && free ? `You won't be charged until ${DATE.format(free)}.` : null}
          owner={owner}
          busy={busy}
          onPick={(id) => void pick(id)}
        />
      </div>

      <PlanTable now={s.plan} interval={interval} />
    </div>
  );
}
