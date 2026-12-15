"use client";

// A newsletter's Grow (docs/newsletter-v3-plan.md, Screens): recommendations both ways, reader referrals with reward
// steps, paid plans on the team's own Stripe account, the signup form for any site, and Move from another tool.
// Stage K-E (docs/v4-ke.md) adds Discover, pins, reports and blocks, reward kinds and holds, tiers and trials,
// discounts, gifts and tips, products and sponsors (GrowMore.tsx).

import { useState } from "react";
import { Plus, X } from "../../../Icons";
import { Select } from "../../Select";
import { toast } from "../../Toaster";
import { Button, Checkbox, ErrorNote, errorText, Field, Input, invalidate, Loading, must, NumberField, postJson, Toggle, useQuery } from "../../ui";
import { GrowCard } from "../Newsletters";
import { Card, Logo, n } from "../newsletterParts";
import { homeKey, money } from "./data";
import { RssCard } from "./RssCard";
import { DiscountsCard, Discover, GiftsTipsCard, ProductsCard, productsKey, RecActions, RecSettings, ReferralMore, RewardKindFields, SponsorsCard, tierDraftOf, TiersFields, tierValues, type Product, type RecMine, type RecsMore, type RefMore, type RefStep, type TierDraft } from "./GrowMore";
import type { ShellProps } from "./Shell";
import { SignupForms } from "./SignupForms";

type Rec = { topic_id: string; slug: string; name: string; description?: string | null; logo_url: string | null; on?: boolean; sent_you: number; you_sent?: number; recommends_you?: boolean; you_recommend?: boolean; pinned?: boolean };
type Recs = Omit<RecsMore, "mine"> & { recommendable: boolean; mine: (Rec & RecMine)[]; theirs: Rec[] };
type Step = RefStep;
type Referrals = Omit<RefMore, "rewards"> & { on: boolean; steps: Step[]; referrers: number; joined: number; top: { contact_id: string; n: number; email: string; name: string | null }[]; rewards: { contact_id: string; step: number; reward: string; earned_at: string; given_at: string | null; email: string; name: string | null; needs?: string | null }[] };
type PaidRead = {
  stripe: { connected: boolean; ready: boolean } | null;
  plans: { paid_on: boolean; currency: string; monthly_cents: number | null; yearly_cents: number | null; founding_cents: number | null; stripe_monthly: string | null; tier?: string; perks?: string[]; trial_days?: number } | null;
  tiers: { id: string; name: string; monthly_cents: number | null; yearly_cents: number | null; perks: string[]; paid: number }[];
  trialing?: number;
  paid: number;
  monthly_cents: number;
  subscribers: number;
};

const recsKey = (t: string) => `publication_recommendations:${t}`;
const refKey = (t: string) => `publication_referrals:${t}`;
const paidKey = (t: string) => `publication_paid:${t}`;
const MAX_STEPS = 5;
const CENTS = 100;
const MAX_MONTHLY = 1000;
const MAX_YEARLY = 10000;
const CURRENCIES = ["usd", "eur", "gbp", "cad", "aud"].map((c) => ({ value: c, label: c.toUpperCase() }));

export function GrowTab(props: ShellProps) {
  return (
    <>
      <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Grow</h2>
      <Recommendations {...props} />
      <ReferralsCard {...props} />
      <PaidCard {...props} />
      <RssCard {...props} />
      <DiscountsCard {...props} />
      <GiftsTipsCard {...props} />
      <ProductsCard {...props} />
      <SponsorsCard {...props} />
      <GrowCard pub={props.pub} />
      <SignupForms {...props} />
      <Card title="Move from another tool">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-muted">Mailchimp, Kit and beehiiv.</p>
          <Button variant="ghost" size="sm" onClick={() => props.navigate("apps", "move")}>
            Open
          </Button>
        </div>
      </Card>
    </>
  );
}

function Recommendations({ sb, pub }: ShellProps) {
  const r = useQuery(recsKey(pub.topic_id), async () => must(await sb.rpc("publication_recommendations_read", { p_topic: pub.topic_id })) as Recs);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState("");
  const reload = () => (invalidate(recsKey(pub.topic_id)), invalidate(homeKey(pub.topic_id)));
  const recommend = async (to: string, on: boolean) => {
    setBusy(to);
    try {
      must(await sb.rpc("publication_recommend", { p_topic: pub.topic_id, p_to: to, p_on: on }));
      reload();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  const allow = async (v: boolean) => {
    try {
      must(await sb.rpc("publication_more_save", { p_topic: pub.topic_id, p_values: { recommendable: v } }));
      reload();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const d = r.data;
  return (
    <Card
      title="Recommendations"
      aside={
        <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
          <Plus size={14} /> Recommend
        </Button>
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!d ? <Loading /> : null}
      {d ? (
        <>
          {d.mine.length ? (
            <ul className="flex flex-col">
              {d.mine.map((x) => (
                <li key={x.topic_id} className="flex min-w-0 flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                  <Logo pub={x} size={28} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13.5px] font-medium break-words text-ink">{x.name}</span>
                    <span className="text-[12.5px] text-muted">
                      You sent {n(x.you_sent ?? 0)}, they sent you {n(x.sent_you)}
                      {x.recommends_you ? ", recommends you" : ""}
                    </span>
                  </span>
                  <RecActions sb={sb} pub={pub} rec={x} pinnedCount={d.mine.filter((m) => m.pinned).length} onChanged={reload} />
                  <Button size="sm" variant="plain" aria-label={`Stop recommending ${x.name}`} onClick={() => void recommend(x.topic_id, false)} busy={busy === x.topic_id}>
                    <X size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">No recommendations yet.</p>
          )}
          {d.theirs.length ? (
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <p className="text-[12.5px] font-medium text-muted">Recommending you</p>
              <ul className="flex flex-col">
                {d.theirs.map((x) => (
                  <li key={x.topic_id} className="flex min-w-0 flex-wrap items-center gap-3 py-1.5">
                    <Logo pub={x} size={24} />
                    <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{x.name}</span>
                    <span className="text-[12.5px] text-muted tabular-nums">{n(x.sent_you)} sent</span>
                    {!x.you_recommend ? (
                      <Button size="sm" variant="ghost" onClick={() => void recommend(x.topic_id, true)} busy={busy === x.topic_id}>
                        Recommend back
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <label className="flex min-w-0 items-center gap-3 border-t border-line pt-3">
            <span className="min-w-0 flex-1 text-[13px] text-ink">Let other newsletters recommend {pub.name}</span>
            <Toggle on={d.recommendable} onChange={(v) => void allow(v)} label="Let other newsletters recommend this one" />
          </label>
          <RecSettings sb={sb} pub={pub} d={d} onChanged={reload} />
        </>
      ) : null}
      {picking ? <Discover sb={sb} pub={pub} count={d?.mine.length ?? 0} onPick={(id) => void recommend(id, true)} onClose={() => setPicking(false)} /> : null}
    </Card>
  );
}

function ReferralsCard({ sb, pub, role, session }: ShellProps) {
  const r = useQuery(refKey(pub.topic_id), async () => must(await sb.rpc("publication_referrals_read", { p_topic: pub.topic_id })) as Referrals);
  const products = useQuery(productsKey(pub.topic_id), async () => must(await sb.rpc("publication_products", { p_topic: pub.topic_id })) as Product[]);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [busy, setBusy] = useState(false);
  const d = r.data;
  const shown = steps ?? d?.steps ?? [];
  const owner = role === "owner";
  const save = async (on: boolean | null, next: Step[] | null) => {
    setBusy(true);
    try {
      must(await sb.rpc("publication_referrals_save", { p_topic: pub.topic_id, p_on: on, p_steps: next }));
      invalidate(refKey(pub.topic_id));
      setSteps(null);
      if (next) toast("Saved");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const given = async (c: string, step: number, v: boolean) => {
    try {
      must(await sb.rpc("referral_reward_given", { p_topic: pub.topic_id, p_contact: c, p_step: step, p_given: v }));
      invalidate(refKey(pub.topic_id));
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const edit = (i: number, patch: Partial<Step>) => setSteps(shown.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <Card title="Referrals" aside={d ? <Toggle on={d.on} onChange={(v) => void save(v, null)} label="Referrals on" disabled={!owner || busy} /> : null}>
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!d ? <Loading /> : null}
      {d ? (
        <>
          <p className="text-[13px] text-muted">
            {n(d.joined)} joined through {n(d.referrers)} {d.referrers === 1 ? "reader" : "readers"}.
          </p>
          <ReferralMore sb={sb} pub={pub} session={session} d={d} onChanged={() => invalidate(refKey(pub.topic_id))} />
          {d.on ? (
            <div className="flex flex-col gap-2">
              <p className="text-[12.5px] font-medium text-muted">Rewards</p>
              {shown.map((s, i) => (
                <div key={i} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <NumberField value={s.n} onChange={(v) => edit(i, { n: v })} min={1} max={MAX_YEARLY} label="Friends" disabled={!owner} className="w-24" />
                  <span className="text-[13px] text-muted">friends:</span>
                  <Input value={s.reward} onChange={(e) => edit(i, { reward: e.target.value })} placeholder="A free month" aria-label="Reward" disabled={!owner} className="h-9 min-w-0 flex-1 basis-[180px]" />
                  {owner ? (
                    <Button size="sm" variant="plain" aria-label="Remove reward" onClick={() => setSteps(shown.filter((_, j) => j !== i))}>
                      <X size={14} />
                    </Button>
                  ) : null}
                </div>
                <RewardKindFields step={s} onChange={(patch) => edit(i, patch)} disabled={!owner} products={(products.data ?? []).map((p) => ({ id: p.id, name: p.name }))} />
                </div>
              ))}
              {owner ? (
                <div className="flex flex-wrap items-center gap-2">
                  {shown.length < MAX_STEPS ? (
                    <Button size="sm" variant="ghost" onClick={() => setSteps([...shown, { n: (shown.at(-1)?.n ?? 0) + 1, reward: "" }])}>
                      <Plus size={14} /> Add reward
                    </Button>
                  ) : null}
                  {steps ? (
                    <Button size="sm" onClick={() => void save(null, steps)} busy={busy}>
                      Save
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {d.top.length ? (
            <div className="flex flex-col gap-1 border-t border-line pt-3">
              <p className="text-[12.5px] font-medium text-muted">Top referrers</p>
              {d.top.map((t) => (
                <p key={t.contact_id} className="flex min-w-0 items-center gap-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate text-ink" title={t.email}>{t.name || t.email}</span>
                  <span className="text-muted tabular-nums">{n(t.n)}</span>
                </p>
              ))}
            </div>
          ) : null}
          {d.rewards.length ? (
            <div className="flex flex-col gap-1.5 border-t border-line pt-3">
              <p className="text-[12.5px] font-medium text-muted">Rewards earned</p>
              {d.rewards.map((w) => (
                <Checkbox key={`${w.contact_id}${w.step}`} on={!!w.given_at} onChange={(v) => void given(w.contact_id, w.step, v)}>
                  <span className="break-words">
                    {w.name || w.email}: {w.reward}
                  </span>
                </Checkbox>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function PaidCard({ sb, pub, session, ws, role }: ShellProps) {
  const r = useQuery(paidKey(pub.topic_id), async () => must(await sb.rpc("publication_paid_read", { p_topic: pub.topic_id })) as PaidRead);
  const [draft, setDraft] = useState<{ on: boolean; currency: string; monthly: number; yearly: number; founding: number; t: TierDraft } | null>(null);
  const [busy, setBusy] = useState("");
  const d = r.data;
  const owner = role === "owner";
  const p = d?.plans;
  const shown = draft ?? { on: !!p?.paid_on, currency: p?.currency ?? "usd", monthly: (p?.monthly_cents ?? 0) / CENTS, yearly: (p?.yearly_cents ?? 0) / CENTS, founding: (p?.founding_cents ?? 0) / CENTS, t: tierDraftOf({ plans: p ?? null, tiers: d?.tiers ?? [] }) };
  const set = (patch: Partial<typeof shown>) => setDraft({ ...shown, ...patch });
  const connect = async () => {
    setBusy("connect");
    try {
      const { url } = await postJson<{ url: string }>(session, "/api/book/pay", { workspaceId: ws.id, action: "connect" });
      window.location.assign(url);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      setBusy("");
    }
  };
  const save = async () => {
    setBusy("save");
    const cents = (v: number) => (v > 0 ? Math.round(v * CENTS) : null);
    try {
      const more = tierValues(shown.t);
      await postJson(session, "/api/newsletters/paid", {
        topicId: pub.topic_id,
        values: { paid_on: shown.on, currency: shown.currency, monthly_cents: cents(shown.monthly), yearly_cents: cents(shown.yearly), founding_cents: cents(shown.founding), ...more.values },
        tiers: more.tiers,
      });
      setDraft(null);
      invalidate(paidKey(pub.topic_id));
      invalidate(homeKey(pub.topic_id));
      toast("Saved");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  return (
    <Card title="Paid subscriptions" aside={d?.plans?.paid_on ? <span className="text-[13px] text-muted tabular-nums">
            {n(d.paid)} paid{d.trialing ? `, ${n(d.trialing)} on trial` : ""}, {money(d.monthly_cents, d.plans.currency)}/mo
          </span> : null}>
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!d ? <Loading /> : null}
      {d && !d.stripe?.ready ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-muted">{d.stripe ? "Finish connecting Stripe to take payments." : "Readers pay you on your own Stripe account."}</p>
          {owner ? (
            <Button size="sm" onClick={() => void connect()} busy={busy === "connect"}>
              {d.stripe ? "Finish in Stripe" : "Connect Stripe"}
            </Button>
          ) : null}
        </div>
      ) : null}
      {d?.stripe?.ready ? (
        <div className="flex flex-col gap-3">
          <label className="flex min-w-0 items-center gap-3">
            <span className="min-w-0 flex-1 text-[13px] text-ink">Take paid subscriptions</span>
            <Toggle on={shown.on} onChange={(v) => set({ on: v })} label="Take paid subscriptions" disabled={!owner} />
          </label>
          {shown.on ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
              <Field label="Currency">
                <Select<string> value={shown.currency} options={CURRENCIES} onChange={(v) => set({ currency: v })} ariaLabel="Currency" disabled={!owner} />
              </Field>
              <Field label="Monthly">
                <NumberField value={shown.monthly} onChange={(v) => set({ monthly: v })} min={0} max={MAX_MONTHLY} label="Monthly price" disabled={!owner} />
              </Field>
              <Field label="Yearly">
                <NumberField value={shown.yearly} onChange={(v) => set({ yearly: v })} min={0} max={MAX_YEARLY} label="Yearly price" disabled={!owner} />
              </Field>
              <Field label="Founding (yearly)">
                <NumberField value={shown.founding} onChange={(v) => set({ founding: v })} min={0} max={MAX_YEARLY} label="Founding price" disabled={!owner} />
              </Field>
            </div>
          ) : null}
          {shown.on ? <TiersFields t={shown.t} set={(patch) => set({ t: { ...shown.t, ...patch } })} disabled={!owner} /> : null}
          {owner && draft ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void save()} busy={busy === "save"}>
                Save
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
