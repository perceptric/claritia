"use client";

// Grow, stage K-E (docs/v4-ke.md): Discover with filters, a recommendation's report, settings and blocked list;
// referral reward kinds, held referrers and free months on Stripe; tiers, perks and trials; discounts; gifts and tips;
// digital products; sponsors. GrowTab.tsx places these; each card reads its own data.

import { useRef, useState } from "react";
import { BarChart, Copy, Plus, Trash, Upload, X } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { Sheet } from "../../Sheet";
import { Select } from "../../Select";
import { toast } from "../../Toaster";
import { Badge, Button, Checkbox, ErrorNote, errorText, Field, Input, invalidate, Loading, must, NumberField, postJson, Toggle, useQuery } from "../../ui";
import { Card, copyText, Logo, n, origin } from "../newsletterParts";
import { CATEGORIES, COUNTRIES, couponWords, keptWords, LANGUAGES, MAX_PINNED, MAX_RECS, MAX_TIERS, REWARD_KINDS, SIZE_BANDS, sponsorReportPath, TRIAL_DAYS, type RewardKind, type Sent } from "@/lib/newsletters/growth";
import { money } from "./data";
import type { ShellProps } from "./Shell";

const CENTS = 100;
const MAX_MONTHLY = 1000;
const MAX_YEARLY = 10000;
const MAX_PERKS = 8;
const MAX_USES = 100000;
const MAX_MONTHS = 12;
const MAX_PRICE = 10000;
const MAX_FILE_BYTES = 524_288_000;
const START_PERCENT = 20;
const START_MONTHS = "3";
const MIN_CODE = 3;
const START_PRICE = 10;
// Anything a stored file name shouldn't carry: "my file (1).pdf" becomes "my-file-1-.pdf"; "a_b-c.pdf" stays.
// https://regex101.com/?regex=%5B%5E%5Cw.-%5D%2B&testString=my%20file%20(1).pdf
const FILE_NAME_UNSAFE = /[^\w.-]+/g;
const fail = (e: unknown) => toast({ text: errorText(e), tone: "error" });
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, MAX_PERKS);
const cents = (v: number) => (v > 0 ? Math.round(v * CENTS) : null);

// Recommendations ---------------------------------------------------------------------------------------------------------

export type RecMine = { topic_id: string; name: string; logo_url: string | null; pinned?: boolean; report?: { sent_you: Sent; you_sent: Sent } };
type Blocked = { topic_id: string; name: string; logo_url: string | null };
export type RecsMore = { smart_recs: boolean; category: string | null; language: string; country: string | null; blocked: Blocked[]; mine: RecMine[] };
type Found = { topic_id: string; slug: string; name: string; description: string | null; logo_url: string | null; category: string | null; language: string; readers: number; added: boolean; recommends_you: boolean };

const CATEGORY_OPTIONS = [{ value: "", label: "Any topic" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))];
const LANGUAGE_OPTIONS = [{ value: "", label: "Any language" }, ...LANGUAGES];

/** Pin, report and block for one of the newsletter's own recommendations. */
export function RecActions({ sb, pub, rec, pinnedCount, onChanged }: Pick<ShellProps, "sb" | "pub"> & { rec: RecMine; pinnedCount: number; onChanged: () => void }) {
  const [report, setReport] = useState(false);
  const pin = async () => {
    try {
      must(await sb.rpc("publication_recommend_pin", { p_topic: pub.topic_id, p_to: rec.topic_id, p_pinned: !rec.pinned }));
      onChanged();
    } catch (e) {
      fail(e);
    }
  };
  const block = async () => {
    if (!(await askConfirm(`Block ${rec.name}?`, { body: "Neither newsletter can recommend the other.", ok: "Block", danger: true }))) return;
    try {
      must(await sb.rpc("publication_block", { p_topic: pub.topic_id, p_other: rec.topic_id, p_on: true }));
      onChanged();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <>
      <Button size="sm" variant={rec.pinned ? "ghost" : "plain"} onClick={() => void pin()} disabled={!rec.pinned && pinnedCount >= MAX_PINNED}>
        {rec.pinned ? "Pinned" : "Pin"}
      </Button>
      <Button size="sm" variant="plain" aria-label={`Report for ${rec.name}`} onClick={() => setReport(true)}>
        <BarChart size={14} />
      </Button>
      <Button size="sm" variant="plain" onClick={() => void block()}>
        Block
      </Button>
      {report ? (
        <Sheet title={rec.name} onClose={() => setReport(false)}>
          <div className="flex flex-col gap-3 p-5 text-[13.5px]">
            <p className="flex flex-wrap justify-between gap-2">
              <span className="text-muted">You sent them</span>
              <span className="text-ink tabular-nums">{rec.report ? keptWords(rec.report.you_sent) : "None yet"}</span>
            </p>
            <p className="flex flex-wrap justify-between gap-2">
              <span className="text-muted">They sent you</span>
              <span className="text-ink tabular-nums">{rec.report ? keptWords(rec.report.sent_you) : "None yet"}</span>
            </p>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

/** Smart slots, this newsletter's own topic, language and country, and the blocked list. */
export function RecSettings({ sb, pub, d, onChanged }: Pick<ShellProps, "sb" | "pub"> & { d: RecsMore; onChanged: () => void }) {
  const save = async (values: Record<string, unknown>) => {
    try {
      must(await sb.rpc("publication_recs_settings", { p_topic: pub.topic_id, p_values: values }));
      onChanged();
    } catch (e) {
      fail(e);
    }
  };
  const unblock = async (id: string) => {
    try {
      must(await sb.rpc("publication_block", { p_topic: pub.topic_id, p_other: id, p_on: false }));
      onChanged();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <label className="flex min-w-0 items-center gap-3">
        <span className="min-w-0 flex-1 text-[13px] text-ink">Fill open spots with the best matches</span>
        <Toggle on={d.smart_recs} onChange={(v) => void save({ smart_recs: v })} label="Smart spots" />
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        <Field label="Topic">
          <Select<string> value={d.category ?? ""} options={CATEGORY_OPTIONS} onChange={(v) => void save({ category: v })} ariaLabel="Topic" />
        </Field>
        <Field label="Language">
          <Select<string> value={d.language} options={[...LANGUAGES]} onChange={(v) => void save({ language: v })} ariaLabel="Language" />
        </Field>
        <Field label="Country">
          <Select<string> value={d.country ?? ""} options={[...COUNTRIES]} onChange={(v) => void save({ country: v })} ariaLabel="Country" />
        </Field>
      </div>
      {d.blocked.length ? (
        <div className="flex flex-col gap-1">
          <p className="text-[12.5px] font-medium text-muted">Blocked</p>
          {d.blocked.map((b) => (
            <div key={b.topic_id} className="flex min-w-0 flex-wrap items-center gap-3 py-1">
              <Logo pub={b} size={22} />
              <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{b.name}</span>
              <Button size="sm" variant="plain" onClick={() => void unblock(b.topic_id)}>
                Unblock
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Discover: search with topic, language, country and size filters, then Recommend. */
export function Discover({ sb, pub, count, onPick, onClose }: Pick<ShellProps, "sb" | "pub"> & { count: number; onPick: (id: string) => void; onClose: () => void }) {
  const [f, setF] = useState({ q: "", category: "", language: "", country: "", size: "" });
  const key = JSON.stringify({ ...f, q: f.q.trim() });
  const list = useQuery(`publication_discover:${pub.topic_id}:${key}`, async () => must(await sb.rpc("publication_discover", { p_topic: pub.topic_id, p_filters: { ...f, q: f.q.trim() } })) as Found[]);
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const full = count >= MAX_RECS;
  return (
    <Sheet title="Discover" onClose={onClose}>
      <div className="flex flex-col gap-3 p-5">
        <Input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search newsletters" aria-label="Search newsletters" autoFocus />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
          <Select<string> value={f.category} options={CATEGORY_OPTIONS} onChange={(v) => set({ category: v })} ariaLabel="Topic" />
          <Select<string> value={f.language} options={LANGUAGE_OPTIONS} onChange={(v) => set({ language: v })} ariaLabel="Language" />
          <Select<string> value={f.country} options={[...COUNTRIES]} onChange={(v) => set({ country: v })} ariaLabel="Country" />
          <Select<string> value={f.size} options={[...SIZE_BANDS]} onChange={(v) => set({ size: v })} ariaLabel="Size" />
        </div>
        {full ? <p className="text-[13px] text-muted">You recommend {MAX_RECS}, the most.</p> : null}
        {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
        {!list.loaded ? <Loading /> : null}
        {list.loaded && !list.data?.length ? <p className="text-[13px] text-muted">No newsletters match.</p> : null}
        <ul className="flex flex-col">
          {(list.data ?? []).map((x) => (
            <li key={x.topic_id} className="flex min-w-0 flex-wrap items-center gap-3 border-t border-line py-2.5 first:border-t-0">
              <Logo pub={x} size={28} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13.5px] font-medium break-words text-ink">{x.name}</span>
                <span className="text-[12.5px] break-words text-muted">{[x.category, `${n(x.readers)} readers`, x.recommends_you ? "Recommends you" : ""].filter(Boolean).join(", ")}</span>
              </span>
              {x.added ? (
                <span className="text-[12.5px] text-muted">Added</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => onPick(x.topic_id)} disabled={full}>
                  Recommend
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

// Referrals -----------------------------------------------------------------------------------------------------------------

export type RefStep = { n: number; reward: string; kind?: RewardKind; value?: string };
type Held = { contact_id: string; email: string; held_at: string; joins: number };
export type RefMore = { counted?: number; waiting?: number; held?: Held[]; rewards: { contact_id: string; step: number; needs?: string | null; given_at: string | null }[] };

/** One reward step's kind and what it gives: a code, months or a product. */
export function RewardKindFields({ step, onChange, disabled, products }: { step: RefStep; onChange: (p: Partial<RefStep>) => void; disabled: boolean; products: { id: string; name: string }[] }) {
  const kind = step.kind ?? "manual";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 pl-[104px] max-sm:pl-0">
      <Select<string> value={kind} options={REWARD_KINDS} onChange={(v) => onChange({ kind: v as RewardKind, value: "" })} ariaLabel="Reward kind" disabled={disabled} className="w-[150px]" />
      {kind === "months" ? <NumberField value={Number(step.value) || 1} onChange={(v) => onChange({ value: String(v) })} min={1} max={MAX_MONTHS} label="Free months" disabled={disabled} className="w-28" /> : null}
      {kind === "coupon" ? <Input value={step.value ?? ""} onChange={(e) => onChange({ value: e.target.value.toUpperCase() })} placeholder="Discount code" aria-label="Discount code" disabled={disabled} className="h-9 w-[150px]" /> : null}
      {kind === "download" ? (
        <Select<string> value={step.value ?? ""} options={products.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => onChange({ value: v })} ariaLabel="Product" placeholder="Pick a product" disabled={disabled} className="w-[180px]" />
      ) : null}
    </div>
  );
}

/** Held referrers (over 50 joins in a day), counts waiting their 7 days, and Give for free months on Stripe. */
export function ReferralMore({ sb, pub, session, d, onChanged }: Pick<ShellProps, "sb" | "pub" | "session"> & { d: RefMore; onChanged: () => void }) {
  const [busy, setBusy] = useState("");
  const decide = async (c: string, ok: boolean) => {
    try {
      must(await sb.rpc("referral_hold_decide", { p_topic: pub.topic_id, p_contact: c, p_ok: ok }));
      onChanged();
    } catch (e) {
      fail(e);
    }
  };
  const give = async (c: string, step: number) => {
    setBusy(`${c}${step}`);
    try {
      await postJson(session, "/api/newsletters/rewards", { topicId: pub.topic_id, contactId: c, step });
      onChanged();
      toast("Given");
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };
  const stripe = d.rewards.filter((r) => r.needs === "stripe" && !r.given_at);
  return (
    <>
      {d.waiting ? <p className="text-[13px] text-muted">{n(d.waiting)} more count after 7 days.</p> : null}
      {d.held?.length ? (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <p className="text-[12.5px] font-medium text-muted">Held for a look</p>
          {d.held.map((h) => (
            <div key={h.contact_id} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-ink" title={h.email}>
                {h.email}
              </span>
              <span className="text-muted tabular-nums">{n(h.joins)} joins</span>
              <Button size="sm" variant="ghost" onClick={() => void decide(h.contact_id, true)}>
                Count them
              </Button>
              <Button size="sm" variant="plain" onClick={() => void decide(h.contact_id, false)}>
                Block
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {stripe.length ? (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <p className="text-[12.5px] font-medium text-muted">Free months to give on Stripe</p>
          {stripe.map((r) => (
            <div key={`${r.contact_id}${r.step}`} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 text-ink">{r.step} friends</span>
              <Button size="sm" onClick={() => void give(r.contact_id, r.step)} busy={busy === `${r.contact_id}${r.step}`}>
                Give
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

// Paid: tiers, perks and trials --------------------------------------------------------------------------------------------

export type TierRow = { id?: string; name: string; monthly: number; yearly: number; perks: string; paid?: number };
type PaidMore = { plans: { tier?: string; perks?: string[]; trial_days?: number; currency: string } | null; tiers: { id: string; name: string; monthly_cents: number | null; yearly_cents: number | null; perks: string[]; paid: number }[]; trialing?: number; failed?: number };
export type TierDraft = { tier: string; perks: string; trial: number; tiers: TierRow[] };

export const tierDraftOf = (d: PaidMore): TierDraft => ({
  tier: d.plans?.tier ?? "Paid",
  perks: (d.plans?.perks ?? []).join("\n"),
  trial: d.plans?.trial_days ?? 0,
  tiers: d.tiers.map((t) => ({ id: t.id, name: t.name, monthly: (t.monthly_cents ?? 0) / CENTS, yearly: (t.yearly_cents ?? 0) / CENTS, perks: t.perks.join("\n"), paid: t.paid })),
});

/** What the paid API takes for the base tier's name, perks and trial, and the tiers above it. */
export const tierValues = (t: TierDraft) => ({
  values: { tier: t.tier.trim() || "Paid", perks: lines(t.perks), trial_days: t.trial },
  tiers: t.tiers.map((x) => ({ ...(x.id ? { id: x.id } : {}), name: x.name.trim(), monthly_cents: cents(x.monthly), yearly_cents: cents(x.yearly), perks: lines(x.perks) })),
});

const TRIAL_OPTIONS = TRIAL_DAYS.map((d) => ({ value: String(d), label: d ? `${d} days` : "No trial" }));

/** The base tier's name and perks, the trial, and up to 3 tiers above. */
export function TiersFields({ t, set, disabled }: { t: TierDraft; set: (p: Partial<TierDraft>) => void; disabled: boolean }) {
  const edit = (i: number, p: Partial<TierRow>) => set({ tiers: t.tiers.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
        <Field label="Tier name">
          <Input value={t.tier} onChange={(e) => set({ tier: e.target.value })} disabled={disabled} maxLength={40} />
        </Field>
        <Field label="Free trial">
          <Select<string> value={String(t.trial)} options={TRIAL_OPTIONS} onChange={(v) => set({ trial: Number(v) })} ariaLabel="Free trial" disabled={disabled} />
        </Field>
      </div>
      <Field label="Perks, one a line">
        <textarea value={t.perks} onChange={(e) => set({ perks: e.target.value })} disabled={disabled} rows={3} className="w-full rounded-md bg-card px-3 py-2 text-[13.5px] text-ink shadow-input outline-none" />
      </Field>
      {t.tiers.map((x, i) => (
        <div key={x.id ?? i} className="flex flex-col gap-2 rounded-lg bg-paper-deep p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input value={x.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder="Tier name" aria-label="Tier name" disabled={disabled} maxLength={40} className="h-9 min-w-0 flex-1 basis-[160px]" />
            {x.paid ? <Badge>{n(x.paid)} paid</Badge> : null}
            {!disabled ? (
              <Button size="sm" variant="plain" aria-label="Remove tier" onClick={() => set({ tiers: t.tiers.filter((_, j) => j !== i) })}>
                <X size={14} />
              </Button>
            ) : null}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2">
            <Field label="Monthly">
              <NumberField value={x.monthly} onChange={(v) => edit(i, { monthly: v })} min={0} max={MAX_MONTHLY} label="Monthly price" disabled={disabled} />
            </Field>
            <Field label="Yearly">
              <NumberField value={x.yearly} onChange={(v) => edit(i, { yearly: v })} min={0} max={MAX_YEARLY} label="Yearly price" disabled={disabled} />
            </Field>
          </div>
          <textarea value={x.perks} onChange={(e) => edit(i, { perks: e.target.value })} placeholder="Perks, one a line" aria-label="Perks" disabled={disabled} rows={2} className="w-full rounded-md bg-card px-3 py-2 text-[13.5px] text-ink shadow-input outline-none" />
        </div>
      ))}
      {!disabled && t.tiers.length < MAX_TIERS ? (
        <Button size="sm" variant="ghost" onClick={() => set({ tiers: [...t.tiers, { name: "", monthly: 0, yearly: 0, perks: "" }] })}>
          <Plus size={14} /> Add tier
        </Button>
      ) : null}
    </div>
  );
}

// Discounts -----------------------------------------------------------------------------------------------------------------

type CouponRow = { id: string; code: string; kind: "percent" | "amount"; amount: number; months: number | null; ends_at: string | null; max_uses: number | null; uses: number; active: boolean };
type GiftsTips = {
  gifts: { id: string; months: number; to_email: string; buyer_email: string; amount_cents: number; currency: string; claimed_at: string | null }[];
  tips: { email: string | null; amount_cents: number; currency: string; at: string }[];
  tips_cents: number;
  coupons: CouponRow[];
};
const giftsKey = (t: string) => `publication_gifts_tips:${t}`;
const MONTH_OPTIONS = [{ value: "", label: "Forever" }, ...Array.from({ length: MAX_MONTHS }, (_, i) => ({ value: String(i + 1), label: i ? `${i + 1} months` : "1 month" }))];

export function DiscountsCard({ sb, pub, session, role }: ShellProps) {
  const r = useQuery(giftsKey(pub.topic_id), async () => must(await sb.rpc("publication_gifts_tips", { p_topic: pub.topic_id })) as GiftsTips);
  const [form, setForm] = useState<{ code: string; kind: "percent" | "amount"; amount: number; months: string; uses: number } | null>(null);
  const [busy, setBusy] = useState("");
  const owner = role === "owner";
  const currency = r.data?.gifts[0]?.currency ?? "usd";
  const save = async () => {
    if (!form) return;
    setBusy("save");
    try {
      await postJson(session, "/api/newsletters/coupons", {
        topicId: pub.topic_id,
        values: { code: form.code, kind: form.kind, amount: form.kind === "percent" ? form.amount : form.amount * CENTS, months: form.months || null, max_uses: form.uses || null },
      });
      setForm(null);
      invalidate(giftsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };
  const off = async (id: string) => {
    setBusy(id);
    try {
      await postJson(session, "/api/newsletters/coupons", { off: id });
      invalidate(giftsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };
  const link = (code: string) => `${origin()}/n/${pub.slug}/upgrade?code=${code}`;
  return (
    <Card
      title="Discounts"
      aside={
        owner && !form ? (
          <Button size="sm" variant="ghost" onClick={() => setForm({ code: "", kind: "percent", amount: START_PERCENT, months: START_MONTHS, uses: 0 })}>
            <Plus size={14} /> New code
          </Button>
        ) : null
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!r.data ? <Loading /> : null}
      {form ? (
        <div className="flex flex-col gap-3 rounded-lg bg-paper-deep p-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
            <Field label="Code">
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="SPRING" maxLength={20} />
            </Field>
            <Field label="Off">
              <Select<string>
                value={form.kind}
                options={[
                  { value: "percent", label: "Percent" },
                  { value: "amount", label: "Amount" },
                ]}
                onChange={(v) => setForm({ ...form, kind: v as "percent" | "amount" })}
                ariaLabel="Off"
              />
            </Field>
            <Field label={form.kind === "percent" ? "Percent" : "Amount"}>
              <NumberField value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} min={1} max={form.kind === "percent" ? CENTS : MAX_MONTHLY} label="Amount off" />
            </Field>
            <Field label="For">
              <Select<string> value={form.months} options={MONTH_OPTIONS} onChange={(v) => setForm({ ...form, months: v })} ariaLabel="For" />
            </Field>
            <Field label="Most uses">
              <NumberField value={form.uses} onChange={(v) => setForm({ ...form, uses: v })} min={0} max={MAX_USES} label="Most uses" />
            </Field>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} busy={busy === "save"} disabled={form.code.trim().length < MIN_CODE}>
              Save
            </Button>
          </div>
        </div>
      ) : null}
      {r.data && !r.data.coupons.length && !form ? <p className="text-[13px] text-muted">No codes yet.</p> : null}
      {r.data?.coupons.map((c) => (
        <div key={c.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2.5 text-[13px] first:border-t-0">
          <span className="font-mono text-ink">{c.code}</span>
          <span className="min-w-0 flex-1 text-muted">
            {couponWords(c, (x) => money(x, currency))}, used {n(c.uses)}
            {c.max_uses ? ` of ${n(c.max_uses)}` : ""}
          </span>
          {c.active ? (
            <>
              <Button size="sm" variant="plain" aria-label={`Copy link for ${c.code}`} onClick={() => void copyText(link(c.code))}>
                <Copy size={14} />
              </Button>
              {owner ? (
                <Button size="sm" variant="plain" onClick={() => void off(c.id)} busy={busy === c.id}>
                  Turn off
                </Button>
              ) : null}
            </>
          ) : (
            <Badge>Off</Badge>
          )}
        </div>
      ))}
    </Card>
  );
}

/** Gifts bought and tips left, with the links to share. */
export function GiftsTipsCard({ sb, pub }: ShellProps) {
  const r = useQuery(giftsKey(pub.topic_id), async () => must(await sb.rpc("publication_gifts_tips", { p_topic: pub.topic_id })) as GiftsTips);
  const d = r.data;
  const currency = d?.tips[0]?.currency ?? d?.gifts[0]?.currency ?? "usd";
  return (
    <Card title="Gifts and tips" aside={d ? <span className="text-[13px] text-muted tabular-nums">{money(d.tips_cents, currency)} in tips</span> : null}>
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!d ? <Loading /> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={() => void copyText(`${origin()}/n/${pub.slug}/gift`)}>
          <Copy size={14} /> Gift link
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void copyText(`${origin()}/n/${pub.slug}/tip`)}>
          <Copy size={14} /> Tip link
        </Button>
      </div>
      {d?.gifts.map((g) => (
        <p key={g.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-ink" title={g.to_email}>
            {g.to_email}
          </span>
          <span className="text-muted">{g.months} mo</span>
          <Badge tone={g.claimed_at ? "green" : "gray"}>{g.claimed_at ? "Claimed" : "Sent"}</Badge>
        </p>
      ))}
      {d?.tips.slice(0, MAX_PERKS).map((t, i) => (
        <p key={`${t.at}${i}`} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-ink" title={t.email ?? ""}>
            {t.email ?? "Someone"}
          </span>
          <span className="text-muted tabular-nums">{money(t.amount_cents, t.currency)}</span>
        </p>
      ))}
    </Card>
  );
}

// Products ------------------------------------------------------------------------------------------------------------------

export type Product = { id: string; slug: string; name: string; description: string; currency: string; price_cents: number; pwyw: boolean; min_cents: number; file_name: string | null; url: string | null; active: boolean; sales: number; revenue_cents: number };
export const productsKey = (t: string) => `publication_products:${t}`;
type ProductForm = { id?: string; name: string; description: string; price: number; pwyw: boolean; min: number; url: string; file: File | null; file_name: string | null };

export function ProductsCard({ sb, pub, ws }: ShellProps) {
  const r = useQuery(productsKey(pub.topic_id), async () => must(await sb.rpc("publication_products", { p_topic: pub.topic_id })) as Product[]);
  const [form, setForm] = useState<ProductForm | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      const upload = form.file
        ? await (async (f: File) => {
            if (f.size > MAX_FILE_BYTES) throw new Error("Files go up to 500 MB.");
            const path = `${ws.id}/${crypto.randomUUID()}/${f.name.replace(FILE_NAME_UNSAFE, "-")}`;
            must(await sb.storage.from("products").upload(path, f, { upsert: false }));
            return { file_path: path, file_name: f.name, file_size: f.size };
          })(form.file)
        : {};
      must(
        await sb.rpc("product_save", {
          p_topic: pub.topic_id,
          p_id: form.id ?? null,
          p_values: { name: form.name, description: form.description, price_cents: form.pwyw ? 0 : Math.round(form.price * CENTS), pwyw: form.pwyw, min_cents: Math.round(form.min * CENTS), url: form.url.trim(), ...upload },
        }),
      );
      setForm(null);
      invalidate(productsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (p: Product) => {
    try {
      must(await sb.rpc("product_save", { p_topic: pub.topic_id, p_id: p.id, p_values: { active: !p.active } }));
      invalidate(productsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Card
      title="Products"
      aside={
        !form ? (
          <Button size="sm" variant="ghost" onClick={() => setForm({ name: "", description: "", price: START_PRICE, pwyw: false, min: 0, url: "", file: null, file_name: null })}>
            <Plus size={14} /> New product
          </Button>
        ) : null
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!r.data ? <Loading /> : null}
      {form ? (
        <div className="flex flex-col gap-3 rounded-lg bg-paper-deep p-3">
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} />
          </Field>
          <Field label="About">
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} maxLength={2000} className="w-full rounded-md bg-card px-3 py-2 text-[13.5px] text-ink shadow-input outline-none" />
          </Field>
          <Checkbox on={form.pwyw} onChange={(v) => setForm({ ...form, pwyw: v })}>
            Pay what you want
          </Checkbox>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2">
            {form.pwyw ? (
              <Field label="Lowest">
                <NumberField value={form.min} onChange={(v) => setForm({ ...form, min: v })} min={0} max={MAX_PRICE} label="Lowest price" />
              </Field>
            ) : (
              <Field label="Price">
                <NumberField value={form.price} onChange={(v) => setForm({ ...form, price: v })} min={1} max={MAX_PRICE} label="Price" />
              </Field>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
              <Upload size={14} /> {form.file?.name ?? form.file_name ?? "Upload file"}
            </Button>
            <span className="text-[13px] text-muted">or</span>
            <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" aria-label="Link" className="h-9 min-w-0 flex-1 basis-[200px]" />
          </div>
          <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} busy={busy} disabled={!form.name.trim()}>
              Save
            </Button>
          </div>
        </div>
      ) : null}
      {r.data && !r.data.length && !form ? <p className="text-[13px] text-muted">No products yet.</p> : null}
      {r.data?.map((p) => (
        <div key={p.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2.5 text-[13px] first:border-t-0">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium break-words text-ink">{p.name}</span>
            <span className="text-muted">
              {p.pwyw ? "Pay what you want" : money(p.price_cents, p.currency)}, {n(p.sales)} sold, {money(p.revenue_cents, p.currency)}
            </span>
          </span>
          <Button size="sm" variant="plain" aria-label={`Copy link for ${p.name}`} onClick={() => void copyText(`${origin()}/n/${pub.slug}/shop/${p.slug}`)}>
            <Copy size={14} />
          </Button>
          <Button size="sm" variant="plain" onClick={() => setForm({ id: p.id, name: p.name, description: p.description, price: p.price_cents / CENTS, pwyw: p.pwyw, min: p.min_cents / CENTS, url: p.url ?? "", file: null, file_name: p.file_name })}>
            Edit
          </Button>
          <Toggle on={p.active} onChange={() => void toggle(p)} label={`${p.name} on sale`} />
        </div>
      ))}
    </Card>
  );
}

// Sponsors ------------------------------------------------------------------------------------------------------------------

type SponsorPost = { email_id: string; subject: string; sent: number; opened: number; clicks: number };
type Sponsor = { id: string; name: string; logo_url: string | null; url: string; line: string; button: string; report_token: string; posts: SponsorPost[] };
const sponsorsKey = (t: string) => `publication_sponsors:${t}`;
type SponsorForm = { id?: string; name: string; logo_url: string; url: string; line: string; button: string };

export function SponsorsCard({ sb, pub }: ShellProps) {
  const r = useQuery(sponsorsKey(pub.topic_id), async () => must(await sb.rpc("publication_sponsors", { p_topic: pub.topic_id })) as Sponsor[]);
  const [form, setForm] = useState<SponsorForm | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      must(await sb.rpc("sponsor_save", { p_topic: pub.topic_id, p_id: form.id ?? null, p_values: { name: form.name, logo_url: form.logo_url.trim(), url: form.url.trim(), line: form.line, button: form.button } }));
      setForm(null);
      invalidate(sponsorsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (s: Sponsor) => {
    if (!(await askConfirm(`Remove ${s.name}?`, { ok: "Remove", danger: true }))) return;
    try {
      must(await sb.rpc("sponsor_remove", { p_id: s.id }));
      invalidate(sponsorsKey(pub.topic_id));
    } catch (e) {
      fail(e);
    }
  };
  const total = (s: Sponsor, k: "clicks" | "sent") => s.posts.reduce((a, p) => a + p[k], 0);
  return (
    <Card
      title="Sponsors"
      aside={
        !form ? (
          <Button size="sm" variant="ghost" onClick={() => setForm({ name: "", logo_url: "", url: "https://", line: "", button: "Learn more" })}>
            <Plus size={14} /> New sponsor
          </Button>
        ) : null
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!r.data ? <Loading /> : null}
      {form ? (
        <div className="flex flex-col gap-3 rounded-lg bg-paper-deep p-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} />
            </Field>
            <Field label="Link">
              <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" />
            </Field>
            <Field label="Logo link">
              <Input value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} placeholder="https://" />
            </Field>
            <Field label="Button">
              <Input value={form.button} onChange={(e) => setForm({ ...form, button: e.target.value })} maxLength={40} />
            </Field>
          </div>
          <Field label="Line">
            <Input value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} maxLength={300} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} busy={busy} disabled={!form.name.trim()}>
              Save
            </Button>
          </div>
        </div>
      ) : null}
      {r.data && !r.data.length && !form ? <p className="text-[13px] text-muted">No sponsors yet.</p> : null}
      {r.data?.map((s) => (
        <div key={s.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-2.5 text-[13px] first:border-t-0">
          <Logo pub={s} size={24} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium break-words text-ink">{s.name}</span>
            <span className="text-muted tabular-nums">
              {n(s.posts.length)} posts, {n(total(s, "sent"))} sent, {n(total(s, "clicks"))} clicks
            </span>
          </span>
          <Button size="sm" variant="plain" aria-label={`Copy report link for ${s.name}`} onClick={() => void copyText(`${origin()}${sponsorReportPath(s.report_token)}`)}>
            <Copy size={14} />
          </Button>
          <Button size="sm" variant="plain" onClick={() => setForm({ id: s.id, name: s.name, logo_url: s.logo_url ?? "", url: s.url, line: s.line, button: s.button })}>
            Edit
          </Button>
          <Button size="sm" variant="plain" aria-label={`Remove ${s.name}`} onClick={() => void remove(s)}>
            <Trash size={14} />
          </Button>
        </div>
      ))}
    </Card>
  );
}
