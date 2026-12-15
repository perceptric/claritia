"use client";

// The post report's K4 to K6 parts (docs/transactional-newsletter-v4-plan.md, docs/v4-kc.md): the A/B test's versions
// with the winner and Stop test, the time zone slots, and the resend to people who didn't open with both sends added
// up. Data: post_report_extras (207).

import { useState } from "react";
import { Check, Send } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { DatePick, isoDay } from "../../DatePick";
import { Select } from "../../Select";
import { Badge, Button, ErrorNote, errorText, Input, Loading, must, Segmented, useQuery, type ViewProps } from "../../ui";
import { Card, n, pct } from "../newsletterParts";

type Numbers = { sent: number; opened: number; clicked: number };
type Version = { key: string; subject: string; sent: number; opened: number; clicked: number };
type Test = { kind?: "subject" | "content"; by: "opens" | "clicks"; pick_at: string; winner?: string; stopped?: boolean; waiting: number; versions_list: Version[] };
type Slot = { offset: number; at: string; people: number; status: "waiting" | "sent" | "canceled" };
type Extras = {
  web_only: boolean;
  test: Test | null;
  local_time: string | null;
  slots: Slot[];
  resend: { id: string; status: string; subject: string; at: string | null } | null;
  nonopeners: number | null;
  sends: { post: Numbers; resend: Numbers | null; total: Numbers };
};

const MINUTES_PER_HOUR = 60;
const DIGITS = 2;
const RESEND_DAYS = 14;
const DAY_MS = 86_400_000;
const QUARTERS = 96;
const QUARTER_MIN = 15;
const two = (x: number) => String(x).padStart(DIGITS, "0");
const TIMES = Array.from({ length: QUARTERS }, (_, i) => `${two(Math.floor((i * QUARTER_MIN) / MINUTES_PER_HOUR))}:${two((i * QUARTER_MIN) % MINUTES_PER_HOUR)}`);
const timeWords = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const SLOT_WORDS: Record<Slot["status"], { label: string; tone: "gray" | "green" | "amber" }> = {
  waiting: { label: "Waiting", tone: "gray" },
  sent: { label: "Sent", tone: "green" },
  canceled: { label: "Canceled", tone: "amber" },
};

/** "UTC+5:30", "UTC−8", "UTC". */
export function offsetWords(min: number): string {
  if (!min) return "UTC";
  const a = Math.abs(min);
  const m = a % MINUTES_PER_HOUR;
  return `UTC${min < 0 ? "−" : "+"}${Math.floor(a / MINUTES_PER_HOUR)}${m ? `:${two(m)}` : ""}`;
}

export const extrasKey = (issue: string) => `post_report_extras:${issue}`;

export function PostExtras(props: ViewProps & { issue: string; subject: string; isResend: boolean }) {
  const { sb, issue } = props;
  const q = useQuery(extrasKey(issue), async () => must(await sb.rpc("post_report_extras", { p_email: issue })) as Extras, { staleMs: 0 });
  if (!q.loaded) return <Loading />;
  if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
  const x = q.data;
  if (!x) return null;
  return (
    <>
      {x.test ? <TestCard {...props} test={x.test} reload={q.reload} /> : null}
      {x.slots.length ? <SlotsCard slots={x.slots} /> : null}
      {!x.web_only && !props.isResend ? <ResendCard {...props} x={x} reload={q.reload} /> : null}
    </>
  );
}

function TestCard({ sb, issue, test, reload }: ViewProps & { issue: string; test: Test; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stop = async () => {
    if (!(await askConfirm("Stop the test?", { body: `The leading version goes to the other ${n(test.waiting)} readers now.`, ok: "Stop test", cancel: "Keep testing" }))) return;
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("post_ab_stop", { p_email: issue }));
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const rate = (v: Version) => (test.by === "opens" ? pct(v.opened, v.sent) : pct(v.clicked, v.sent));
  const aside = test.winner ? <Badge tone="green">Winner: {test.winner}</Badge> : <Badge tone="amber">Testing</Badge>;
  return (
    <Card title="A/B test" aside={aside}>
      <ul className="flex flex-col">
        {test.versions_list.map((v) => (
          <li key={v.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5 first:border-t-0">
            <span className="w-4 shrink-0 text-[13px] font-medium text-muted">{v.key}</span>
            <span className="min-w-0 flex-1 basis-48 text-[13px] break-words text-ink">{test.kind === "content" ? `Version ${v.key}` : v.subject}</span>
            <span className="shrink-0 text-[12.5px] text-muted tabular-nums">{n(v.sent)} sent</span>
            <span className="shrink-0 text-[13px] font-medium text-ink tabular-nums">
              {rate(v)} {test.by === "opens" ? "opened" : "clicked"}
            </span>
            {test.winner === v.key ? (
              <span className="flex shrink-0 items-center text-signal">
                <Check size={14} />
                <span className="sr-only">Winner</span>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <ErrorNote message={error} onClose={() => setError("")} />
      {test.winner && test.stopped ? <p className="text-[12.5px] text-muted">Stopped early</p> : null}
      {test.winner ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 basis-40 text-[12.5px] text-muted">Winner picked {when(test.pick_at)}</span>
          <Button variant="ghost" size="sm" onClick={() => void stop()} busy={busy}>
            Stop test
          </Button>
        </div>
      )}
    </Card>
  );
}

function SlotsCard({ slots }: { slots: Slot[] }) {
  return (
    <Card title="Each reader's time zone">
      <ul className="flex flex-col">
        {slots.map((s) => (
          <li key={s.offset} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 first:border-t-0">
            <span className="w-20 shrink-0 text-[13px] text-ink tabular-nums">{offsetWords(s.offset)}</span>
            <span className="min-w-0 flex-1 basis-32 text-[12.5px] text-muted">{when(s.at)}</span>
            <span className="shrink-0 text-[12.5px] text-muted tabular-nums">
              {n(s.people)} {s.people === 1 ? "reader" : "readers"}
            </span>
            <Badge tone={SLOT_WORDS[s.status].tone}>{SLOT_WORDS[s.status].label}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Numbers({ label, v, of }: { label: string; v: Numbers; of: number }) {
  return (
    <div className="flex min-w-0 flex-[1_1_140px] flex-col gap-1">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="text-[13px] text-ink tabular-nums">{n(v.sent)} sent</span>
      <span className="text-[13px] text-ink tabular-nums">
        {pct(v.opened, of)} opened · {pct(v.clicked, of)} clicked
      </span>
    </div>
  );
}

function ResendCard({ sb, issue, subject, x, reload }: ViewProps & { issue: string; subject: string; x: Extras; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(`Resending: ${subject}`);
  const [later, setLater] = useState<"now" | "later">("now");
  const [day, setDay] = useState(() => isoDay(new Date(Date.now() + DAY_MS)));
  const [lastDay] = useState(() => isoDay(new Date(Date.now() + RESEND_DAYS * DAY_MS)));
  const [time, setTime] = useState("09:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const r = x.resend;
  if (r && r.status !== "draft") {
    const cancel = () =>
      run(async () => {
        if (!(await askConfirm("Cancel the resend?", { ok: "Cancel resend", cancel: "Keep it" }))) return;
        must(await sb.rpc("post_resend_cancel", { p_email: issue }));
      });
    return (
      <Card title="Resend" aside={r.status === "scheduled" ? <Badge tone="gray">Scheduled</Badge> : <Badge tone="green">Sent</Badge>}>
        <p className="text-[13px] break-words text-ink">{r.subject}</p>
        {r.status === "scheduled" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-40 text-[12.5px] text-muted">{r.at ? when(r.at) : ""}</span>
            <Button variant="ghost" size="sm" onClick={() => void cancel()} busy={busy}>
              Cancel resend
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            <Numbers label="Both sends" v={x.sends.total} of={x.sends.total.sent} />
            <Numbers label="Post" v={x.sends.post} of={x.sends.post.sent} />
            {x.sends.resend ? <Numbers label="Resend" v={x.sends.resend} of={x.sends.resend.sent} /> : null}
          </div>
        )}
        <ErrorNote message={error} onClose={() => setError("")} />
      </Card>
    );
  }
  if (!x.nonopeners) return null;
  const at = later === "later" ? new Date(`${day}T${time}:00`) : null;
  const schedule = () =>
    run(async () => {
      must(await sb.rpc("post_resend_schedule", { p_email: issue, p_subject: title.trim(), p_at: at ? at.toISOString() : null }));
      setOpen(false);
    });
  if (!open)
    return (
      <div className="flex flex-wrap">
        <Button variant="ghost" onClick={() => setOpen(true)}>
          <Send size={13} /> Resend to people who didn&apos;t open ({n(x.nonopeners)})
        </Button>
      </div>
    );
  return (
    <Card title={`Resend to ${n(x.nonopeners)} people who didn't open`}>
      <Input aria-label="Subject" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
      <Segmented label="When" size="sm" value={later} onChange={setLater} options={[{ value: "now", label: "Now" }, { value: "later", label: "Later" }]} />
      {later === "later" ? (
        <div className="flex flex-wrap items-center gap-2">
          <DatePick label="Day" value={day} onChange={setDay} min={isoDay(new Date())} max={lastDay} />
          <Select<string> ariaLabel="Time" value={time} onChange={setTime} options={TIMES.map((t) => ({ value: t, label: timeWords(t) }))} menuWidth={140} className="h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" />
        </div>
      ) : null}
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void schedule()} busy={busy} disabled={!title.trim()}>
          {at ? "Schedule resend" : "Resend now"}
        </Button>
        <Button variant="plain" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}
