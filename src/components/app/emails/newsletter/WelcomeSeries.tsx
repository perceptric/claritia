"use client";

// Newsletters v4 K17 (docs/transactional-newsletter-v4-plan.md): the welcome series as a list of emails, each with
// its delay, days and time, and the readers it skips. Still one workflow under Workflows: the list reads and writes
// that workflow's steps (src/lib/newsletters/growth.ts seriesOf and seriesSteps).

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Plus, Trash } from "../../../Icons";
import { cleanBody } from "@/lib/workflows/check";
import { ensurePayload } from "@/lib/workflows/stepEmails";
import { timeOptions, uses12h } from "@/lib/workflows/times";
import { MAX_SERIES, WEEK, newSeriesEmail, seriesOf, seriesSteps, type SeriesEmail, type Skip, type Weekday } from "@/lib/newsletters/growth";
import type { Body } from "@/lib/workflows/types";
import { Select } from "../../Select";
import { Button, Checkbox, ErrorNote, errorText, Input, Loading, must, NumberField, useQuery } from "../../ui";

type Wf = { id: string; name: string; draft: unknown; draft_revision: number };
type Stat = { sent: number; opened: number; clicked: number; unsubscribed: number };
type Mail = { id: string; step_id: string; subject: string };

const MAX_DAYS = 365;
const DAY_LABEL: Record<Weekday, string> = { mon: "M", tue: "T", wed: "W", thu: "T", fri: "F", sat: "S", sun: "S" };
const DAY_NAME: Record<Weekday, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const PERCENT = 100;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * PERCENT)}%` : "–");

export const seriesKey = (wf: string) => `welcome_series:${wf}`;

/** The series list. `picked` is the step whose email the writer below edits; `onSaved` runs after each save. */
export function WelcomeSeries({ sb, ws, topic, wfId, picked, onPick, onSaved }: { sb: SupabaseClient; ws: string; topic: string; wfId: string; picked: string | null; onPick: (step: string) => void; onSaved: () => void }) {
  const wf = useQuery(seriesKey(wfId), async () => must(await sb.from("workflows").select("id, name, draft, draft_revision").eq("id", wfId).single()) as Wf, { staleMs: 0 });
  const stats = useQuery(`welcome_stats:${topic}`, async () => (must(await sb.rpc("publication_welcome_stats", { p_topic: topic })) ?? {}) as Record<string, Stat>);
  const mails = useQuery(`welcome_mails:${wfId}`, async () => must(await sb.from("emails").select("id, step_id, subject").eq("workflow_id", wfId)) as Mail[], { staleMs: 0 });
  const [edits, setList] = useState<SeriesEmail[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const body: Body | null = wf.data ? cleanBody(wf.data.draft) : null;
  const saved = body ? seriesOf(body, topic) : null;
  const list = edits ?? saved ?? [];
  const dirty = edits !== null;
  const first = saved?.[0]?.step ?? null;

  useEffect(() => {
    if (!picked && first) onPick(first);
  }, [picked, first, onPick]);

  if (!wf.loaded) return <Loading />;
  if (wf.error) return <ErrorNote message={wf.error} onRetry={wf.reload} />;

  const change = (i: number, patch: Partial<SeriesEmail>) => {
    setList(list.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  };
  const skip = (i: number, patch: Partial<Skip>) => change(i, { skip: { ...list[i]!.skip, ...patch } });
  const from = (i: number, f: "form" | "recommendation", on: boolean) => {
    const now = list[i]!.skip.from ?? [];
    skip(i, { from: on ? [...now.filter((x) => x !== f), f] : now.filter((x) => x !== f) });
  };
  const add = () => {
    setList([...list, newSeriesEmail(list.length === 0)]);
  };
  const remove = (i: number) => {
    setList(list.filter((_, j) => j !== i));
  };
  const save = async () => {
    if (!body || !wf.data) return;
    setBusy(true);
    setError("");
    try {
      const next: Body = { ...body, steps: seriesSteps(body, topic, list, (i) => `Welcome email ${i + 1}`) };
      must(await sb.rpc("workflow_save", { p_ws: ws, p_id: wf.data.id, p_name: wf.data.name, p_draft: next, p_revision: wf.data.draft_revision }));
      must(await sb.rpc("workflow_email_ensure", { p_ws: ws, p_wf: wf.data.id, p_steps: ensurePayload(next) }));
      setList(null);
      wf.reload();
      mails.reload();
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const subject = (step: string, i: number) => mails.data?.find((m) => m.step_id === step)?.subject || `Email ${i + 1}`;
  const hour12 = uses12h();

  return (
    <section className="flex flex-col gap-2 rounded-xl bg-card p-4 shadow-rest">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-ink">Series</h2>
        <div className="flex flex-wrap items-center gap-2">
          {list.length < MAX_SERIES ? (
            <Button variant="ghost" onClick={add} disabled={busy}>
              <Plus size={14} /> Add email
            </Button>
          ) : null}
          {dirty ? (
            <Button onClick={() => void save()} busy={busy}>
              Save series
            </Button>
          ) : null}
        </div>
      </div>
      <ErrorNote message={error} onClose={() => setError("")} />
      <ol className="flex flex-col divide-y divide-line">
        {list.map((e, i) => {
          const s = stats.data?.[e.step];
          const on = picked === e.step;
          return (
            <li key={e.step} className={`flex flex-col gap-2 py-3 ${on ? "" : "opacity-90"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onPick(e.step)} disabled={dirty} className={`min-w-0 flex-1 rounded-sm px-2 py-1 text-left text-[13.5px] ${on ? "bg-hover font-medium text-ink" : "text-body hover:bg-hover"} disabled:opacity-60`}>
                  <span className="text-muted">{i + 1}.</span> {subject(e.step, i)}
                </button>
                {s && s.sent ? (
                  <span className="text-[12.5px] tabular-nums text-muted">
                    {s.sent} sent · {pct(s.opened, s.sent)} opened · {pct(s.clicked, s.sent)} clicked · {s.unsubscribed} left
                  </span>
                ) : null}
                <button type="button" aria-label={`Remove email ${i + 1}`} onClick={() => remove(i)} disabled={busy || list.length === 1} className="rounded-sm p-1.5 text-muted hover:bg-hover hover:text-ink disabled:opacity-40">
                  <Trash size={14} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-2">
                <NumberField label={i ? "Days after the last" : "Days after joining"} value={e.days} min={0} max={MAX_DAYS} onChange={(v) => change(i, { days: v })} className="w-[110px]" />
                <span className="text-[12.5px] text-muted">{i ? "days after the last" : "days after joining"}</span>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Days it may go">
                  {WEEK.map((d) => {
                    const has = e.weekdays.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-label={DAY_NAME[d]}
                        aria-pressed={has}
                        onClick={() => change(i, { weekdays: has ? e.weekdays.filter((x) => x !== d) : [...e.weekdays, d] })}
                        className={`size-7 rounded-sm text-[12px] ${has ? "bg-brand text-on-brand" : "bg-card text-body shadow-chip hover:bg-hover"}`}
                      >
                        {DAY_LABEL[d]}
                      </button>
                    );
                  })}
                </div>
                <Select<string> value={e.at} options={[{ value: "", label: "Any time" }, ...timeOptions(hour12, e.at)]} onChange={(v) => change(i, { at: v })} ariaLabel="Time" className="w-[120px]" />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-2">
                <span className="text-[12.5px] font-medium text-body">Skip if</span>
                <Input value={e.skip.tag ?? ""} onChange={(ev) => skip(i, { tag: ev.target.value })} placeholder="Tag" aria-label="Skip readers with this tag" className="w-[140px]" />
                <Checkbox on={!!e.skip.paid} onChange={(v) => skip(i, { paid: v })}>
                  Paid
                </Checkbox>
                <Checkbox on={!!e.skip.from?.includes("form")} onChange={(v) => from(i, "form", v)}>
                  Joined from a form
                </Checkbox>
                <Checkbox on={!!e.skip.from?.includes("recommendation")} onChange={(v) => from(i, "recommendation", v)}>
                  Joined from a recommendation
                </Checkbox>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
