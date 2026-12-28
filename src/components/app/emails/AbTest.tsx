"use client";

// The A/B test on a campaign's Overview (docs/optimize-plan.md O3, supabase/migrations/176_ab_tests.sql): versions B to D,
// each with its own subject and preview text, and as content this email or another one from its group on the canvas;
// the share of the audience in the test, what picks the winner, and the wait. The rest get the winner after the wait.

import type { SupabaseClient } from "@supabase/supabase-js";
import { FieldName } from "../fieldIcons";
import { Plus, X } from "../../Icons";
import { Select } from "../Select";
import { Button, IconButton, must, Segmented, Toggle, useQuery } from "../ui";

export type AbVersion = { subject: string; preheader: string; source: string };
export type AbState = {
  on: boolean;
  versions: AbVersion[];
  share: number;
  wait: number;
  by: "clicks" | "opens";
};

/** The fewest people a version may have in the test. */
export const AB_MIN_PER_VERSION = 25;
const MAX_EXTRA_VERSIONS = 3;
const PERCENT = 100;
const SHARE_STEP = 10;
const SHARE_STEPS = 5;
/** 10% to 50% of the audience, by tens. */
const SHARES = Array.from(
  { length: SHARE_STEPS },
  (_, i) => (i + 1) * SHARE_STEP,
);
/** The waits email_campaign_send takes (176), in hours. */
const WAITS = "1 2 4 8 12 24 48".split(" ").map(Number);
const DEFAULT_SHARE = 20;
const DEFAULT_WAIT = 4;
const HOUR_MS = 3_600_000;
const KEYS = ["B", "C", "D"];
const BY: { value: AbState["by"]; label: string }[] = [
  { value: "clicks", label: "Clicks" },
  { value: "opens", label: "Opens" },
];
const inputCls =
  "h-9 w-full min-w-0 rounded-md bg-card px-3 text-[13px] text-ink shadow-input outline-none";
const n = (x: number) => x.toLocaleString("en-US");

export const abStart = (): AbState => ({
  on: false,
  versions: [{ subject: "", preheader: "", source: "" }],
  share: DEFAULT_SHARE,
  wait: DEFAULT_WAIT,
  by: "clicks",
});

/** The test saved on the draft, with anything missing or unknown at its default. */
export function readAb(raw: unknown): AbState {
  const start = abStart();
  if (!raw || typeof raw !== "object") return start;
  const r = raw as Partial<Record<keyof AbState, unknown>>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const versions = (Array.isArray(r.versions) ? r.versions : [])
    .slice(0, MAX_EXTRA_VERSIONS)
    .map((v: Partial<AbVersion> | null) => ({ subject: text(v?.subject), preheader: text(v?.preheader), source: text(v?.source) }));
  return {
    on: r.on === true,
    versions: versions.length ? versions : start.versions,
    share: SHARES.includes(r.share as number) ? (r.share as number) : start.share,
    wait: WAITS.includes(r.wait as number) ? (r.wait as number) : start.wait,
    by: r.by === "opens" ? "opens" : "clicks",
  };
}

/** How many people each version gets in the test. */
export const perVersion = (ab: AbState, ready: number) =>
  Math.floor((ready * ab.share) / PERCENT / (ab.versions.length + 1));

/** How many people are in the test. */
export const abInTest = (ab: AbState, ready: number) =>
  perVersion(ab, ready) * (ab.versions.length + 1);

/** What stops the send, or "". */
export function abProblem(ab: AbState, ready: number): string {
  if (!ab.on) return "";
  if (ab.versions.some((v) => !v.subject.trim()))
    return "Add a subject to each version.";
  return perVersion(ab, ready) < AB_MIN_PER_VERSION
    ? `Each version requires at least ${AB_MIN_PER_VERSION} contacts in the test.`
    : "";
}

/** The test as /api/emails/send takes it, or null. */
export const abBody = (ab: AbState) =>
  ab.on
    ? {
        share: ab.share,
        waitHours: ab.wait,
        by: ab.by,
        versions: ab.versions.map((v) => ({
          subject: v.subject.trim(),
          preheader: v.preheader.trim(),
          sourceEmailId: v.source || null,
        })),
      }
    : null;

export function AbTest({
  sb,
  ws,
  emailId,
  ab,
  onChange,
  ready,
  startAt,
}: {
  sb: SupabaseClient;
  ws: string;
  emailId: string;
  ab: AbState;
  onChange: (ab: AbState) => void;
  ready: number | null;
  startAt: number;
}) {
  // The other emails in this email's group on the canvas, any of which can be a version's content.
  const group = useQuery(`ab_group:${ws}:${emailId}`, async () => {
    const me = must(
      await sb
        .from("emails")
        .select("group_id")
        .eq("id", emailId)
        .maybeSingle(),
    ) as { group_id: string | null } | null;
    if (!me?.group_id) return [];
    return (must(
      await sb
        .from("emails")
        .select("id, name")
        .eq("workspace_id", ws)
        .eq("group_id", me.group_id)
        .eq("kind", "broadcast")
        .neq("id", emailId)
        .order("group_position"),
    ) ?? []) as { id: string; name: string }[];
  });
  const others = group.data ?? [];
  const set = (patch: Partial<AbState>) => onChange({ ...ab, ...patch });
  const setVersion = (i: number, patch: Partial<AbVersion>) =>
    set({
      versions: ab.versions.map((v, j) => (j === i ? { ...v, ...patch } : v)),
    });
  const each = ready === null ? null : perVersion(ab, ready);
  const inTest = ready === null ? null : abInTest(ab, ready);
  const pickAt = new Date(startAt + ab.wait * HOUR_MS);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <Toggle on={ab.on} onChange={(on) => set({ on })} label="A/B test" />
        <span className="font-medium text-ink">A/B test</span>
      </div>
      {ab.on ? (
        <div className="flex flex-col gap-3 rounded-[10px] bg-card px-3.5 py-3 shadow-rest">
          {ab.versions.map((v, i) => (
            <div key={KEYS[i]} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-paper-deep text-[12px] font-semibold text-ink">
                  {KEYS[i]}
                </span>
                <span className="min-w-0 flex-1 text-[13px] font-medium text-muted">
                  Version {KEYS[i]}
                </span>
                {ab.versions.length > 1 ? (
                  <IconButton
                    label={`Remove version ${KEYS[i]}`}
                    onClick={() =>
                      set({ versions: ab.versions.filter((_, j) => j !== i) })
                    }
                  >
                    <X size={13} />
                  </IconButton>
                ) : null}
              </div>
              <input
                aria-label={`Version ${KEYS[i]} subject`}
                placeholder="Subject"
                value={v.subject}
                maxLength={200}
                onChange={(e) => setVersion(i, { subject: e.target.value })}
                className={inputCls}
              />
              <input
                aria-label={`Version ${KEYS[i]} preview text`}
                placeholder="Preview text"
                value={v.preheader}
                maxLength={200}
                onChange={(e) => setVersion(i, { preheader: e.target.value })}
                className={inputCls}
              />
              {others.length ? (
                <Select<string>
                  ariaLabel={`Version ${KEYS[i]} content`}
                  value={v.source}
                  onChange={(source) => setVersion(i, { source })}
                  options={[
                    { value: "", label: "Same content as A" },
                    ...others.map((o) => ({
                      value: o.id,
                      label: o.name,
                      group: "From this group",
                    })),
                  ]}
                  className="h-9 w-full rounded-md bg-card px-3 text-[13px] text-ink shadow-input"
                />
              ) : null}
            </div>
          ))}
          {ab.versions.length < MAX_EXTRA_VERSIONS ? (
            <div className="flex flex-wrap">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  set({
                    versions: [
                      ...ab.versions,
                      { subject: "", preheader: "", source: "" },
                    ],
                  })
                }
              >
                <Plus size={13} /> Add version
              </Button>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <FieldName>Test with</FieldName>
              <Select<number>
                ariaLabel="Test with"
                value={ab.share}
                onChange={(share) => set({ share })}
                options={SHARES.map((s) => ({
                  value: s,
                  label: `${s}% of contacts`,
                }))}
                className="h-9 w-full rounded-md bg-card px-3 text-[13px] text-ink shadow-input"
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <FieldName>Wait</FieldName>
              <Select<number>
                ariaLabel="Wait"
                value={ab.wait}
                onChange={(wait) => set({ wait })}
                options={WAITS.map((h) => ({
                  value: h,
                  label: `${h} ${h === 1 ? "hour" : "hours"}`,
                }))}
                className="h-9 w-full rounded-md bg-card px-3 text-[13px] text-ink shadow-input"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FieldName>Winning metric</FieldName>
            <Segmented
              value={ab.by}
              options={BY}
              onChange={(by) => set({ by })}
              label="Winning metric"
              size="sm"
            />
          </div>
          {each !== null && inTest !== null && ready !== null ? (
            <span className="text-[13px] break-words text-muted">
              {n(inTest)} in the test group, {n(each)} each. The winning version is sent to{" "}
              {n(ready - inTest)} more at{" "}
              {pickAt.toLocaleString("en-US", {
                weekday: "short",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
