"use client";

// A feature on a higher plan (docs/pricing.md, Locked features; src/lib/planPeeks.ts), in three places: PlanPeek on the
// locked screen itself, PlanShelf on Settings › Billing with everything the plan doesn't have yet, and PlanNudge, a
// small card in the sidebar with what the next plan adds. Each feature has a Hairline drawing that answers the
// pointer. Upgrade opens Settings › Billing (only owners change the plan there). usePlan reads the workspace's plan, shared by every screen and kept a minute. The server holds every lock too, with the same line.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { lockedPeeks, peekOf, peekWords } from "@/lib/planPeeks";
import { allows, lockLine, monthlyTotal, planById, planFor, type Feature, type Interval, type PlanId } from "@/lib/plans";
import { Lock, X } from "../Icons";
import { Drawing } from "./Drawing";
import { Button, must, Panel, useQuery, type ViewProps } from "./ui";

/**
 * The workspace's plan id; "trial" when there's no billing row. A failed read stays unread (null), so nothing shows as
 * locked by mistake; the server holds every lock anyway.
 */
export function usePlan(sb: SupabaseClient, ws: string) {
  return useQuery(`workspace_plan:${ws}`, async () => (must(await sb.from("workspace_billing").select("plan").eq("workspace_id", ws).maybeSingle()) as { plan?: string } | null)?.plan ?? "trial", { staleMs: 60_000 });
}

/** Whether the workspace is on a paid plan or a trial that hasn't ended. Until it's read, or when it can't be, it is: the server holds every lock anyway. */
export function usePlanOpen(sb: SupabaseClient, ws: string): boolean {
  return useQuery(`plan_open:${ws}`, async () => (must(await sb.rpc("plan_status", { p_ws: ws })) as { open?: boolean } | null)?.open !== false, { staleMs: 60_000 }).data !== false;
}

/** Whether the plan has the feature. Until the plan is read it does: nothing locks by mistake while it loads. `open`: usePlanOpen. */
export const planHas = (plan: string | null | undefined, f: Feature | null, open = true): boolean => !f || plan === null || plan === undefined || allows(plan, f, open);

/** Settings › Billing, from a place that can't open it in the app (a dialog): the whole page loads there. */
const toBilling = () => window.location.assign(new URL("/settings/billing", window.location.origin).href);

const PEEK_DRAWING = 190;
const SHELF_DRAWING = 180;
const NUDGE_DRAWING = 48;
/** Columns on a wide page, by how many features the plan adds: always full rows. */
const SHELF_COLS: Record<number, string> = { 3: "xl:grid-cols-3", 4: "xl:grid-cols-4" };

/** The plan a feature is on, behind a small lock. */
export function PlanChip({ plan }: { plan: PlanId }) {
  return (
    <span className="inline-flex h-[22px] w-fit items-center gap-1 rounded-sm bg-paper-deep px-2 text-[12px] font-medium whitespace-nowrap text-body">
      <Lock size={11} />
      {planById(plan).name}
    </span>
  );
}

/**
 * A locked feature where it would be: its drawing, what it does, and Upgrade. `quiet` keeps the button white, for a
 * page that already has its one black button.
 */
export function PlanPeek({ feature, owner = true, onUpgrade, quiet = false }: { feature: Feature; owner?: boolean; onUpgrade?: () => void; quiet?: boolean }) {
  const peek = peekOf(feature);
  const plan = planFor(feature);
  return (
    <div data-plan-peek={feature} className="flex w-full min-w-0 flex-wrap items-center gap-x-6 gap-y-3 px-5 py-5">
      {peek ? <Drawing kind={peek.drawing} size={PEEK_DRAWING} hue={peek.hue} /> : null}
      <div className="flex min-w-0 flex-1 basis-56 flex-col items-start gap-2">
        <PlanChip plan={plan.id} />
        <h3 className="text-[16px] font-bold tracking-[-0.018em] break-words text-ink">{peek?.title ?? lockLine(feature)}</h3>
        {peek ? <p className="max-w-[44ch] text-[14px] leading-[1.5] text-pretty break-words text-body">{peek.line}</p> : null}
        {owner ? (
          <Button className="mt-2" variant={quiet ? "ghost" : "primary"} onClick={onUpgrade ?? toBilling}>
            Upgrade to {plan.name}
          </Button>
        ) : (
          <p className="mt-1 text-[13px] text-muted">A workspace owner can upgrade to {plan.name}.</p>
        )}
      </div>
    </div>
  );
}

/** Everything the plan doesn't have yet, a panel for each plan that adds some. Nothing on Scale. */
export function PlanShelf({ plan, open, interval, owner, busy, onPick }: { plan: PlanId; open: boolean; interval: Interval; owner: boolean; busy: string; onPick: (plan: PlanId) => void }) {
  return lockedPeeks(plan, open).map((g) => {
    const p = planById(g.plan);
    return (
      <Panel key={g.plan} className="overflow-hidden">
        <div data-plan-shelf={g.plan} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3">
          <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Included in {p.name}</h2>
          <span className="text-[13px] text-muted tabular-nums">${monthlyTotal(p, interval)}/month</span>
          {owner ? (
            <Button className="ml-auto" variant="ghost" size="sm" disabled={!!busy} busy={busy === g.plan} onClick={() => onPick(g.plan)}>
              Upgrade to {p.name}
            </Button>
          ) : null}
        </div>
        {/* Hairlines between the cells: a 1px gap over the line color. */}
        <ul className={`grid grid-cols-1 gap-px bg-line sm:grid-cols-2 ${SHELF_COLS[g.peeks.length] ?? ""}`}>
          {g.peeks.map((k) => (
            <li key={k.feature} data-plan-feature={k.feature} className="relative flex min-w-0 flex-col items-center bg-card px-5 pt-6 pb-6 text-center">
              <span className="absolute top-3 right-3 flex size-6 items-center justify-center rounded-sm bg-paper-deep text-body" title={`On ${p.name}`}>
                <Lock size={12} />
              </span>
              <Drawing kind={k.drawing} size={SHELF_DRAWING} hue={k.hue} play={false} />
              <h3 className="mt-3 text-[14px] font-semibold break-words text-ink">{k.title}</h3>
              <p className="mt-1 max-w-[36ch] text-[13px] leading-[1.5] text-pretty break-words text-body">{k.line}</p>
            </li>
          ))}
        </ul>
      </Panel>
    );
  });
}

const NUDGE_KEY = "claritia:plan-nudge-hidden";
const nudgeHidden = () => {
  try {
    return typeof window === "undefined" ? "" : (localStorage.getItem(NUDGE_KEY) ?? "");
  } catch {
    return "";
  }
};

/**
 * The sidebar's card: what the next plan adds, opening it on Settings › Billing. Closing it is kept on this computer
 * for that plan and workspace, so after an upgrade it comes back with the plan after. Only owners see it: no one else can
 * change the plan.
 */
export function PlanNudge({ sb, ws, role, navigate }: Pick<ViewProps, "sb" | "ws" | "role" | "navigate">) {
  const plan = usePlan(sb, ws.id).data;
  const open = usePlanOpen(sb, ws.id);
  const [hidden, setHidden] = useState(nudgeHidden);
  const next = plan ? lockedPeeks(plan, open)[0] : undefined;
  if (role !== "owner" || !next) return null;
  const key = `${ws.id}:${next.plan}`;
  if (hidden === key) return null;
  const name = planById(next.plan).name;
  const close = () => {
    setHidden(key);
    try {
      localStorage.setItem(NUDGE_KEY, key);
    } catch {}
  };
  return (
    <section aria-label={`Included in ${name}`} data-plan-nudge={next.plan} className="relative hidden rounded-xl bg-card shadow-rest xl:block">
      <button type="button" onClick={() => navigate("settings", "billing", "more=1")} className="press flex w-full items-center gap-2 rounded-xl py-2.5 pr-2 pl-2 text-left hover:bg-paper focus-visible:shadow-focus focus-visible:outline-none">
        <Drawing kind="keys" size={NUDGE_DRAWING} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="pr-6 text-[13px] leading-[1.3] font-semibold tracking-[-0.01em] text-ink">Included in {name}</span>
          <span className="text-[12px] leading-[1.4] break-words text-muted">{peekWords(next.peeks)}</span>
        </span>
      </button>
      <button type="button" aria-label="Close" onClick={close} className="press absolute top-1.5 right-1.5 rounded-full p-1 text-muted hover:bg-hover hover:text-ink">
        <X size={13} />
      </button>
    </section>
  );
}
