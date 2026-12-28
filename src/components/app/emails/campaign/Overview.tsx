"use client";

// A campaign's Overview tab (docs/campaign-page-plan.md 1): every setting of the draft in one column of labeled rows
// (Schedule, Recipients, Subject with the A/B test, Preview text, From, Reply to; then Delivery, Link tags and Copy
// your team), with the Ready to send card on the right (under the column on a narrow screen). Settings save on the
// draft through the shell (saveSetup, email_setup_save); the subject and preview text save with the blocks (edit).
// Once the email leaves the drafts everything shows as it went, and nothing changes. Edit filter opens FilterDialog.

import { useRef, useState } from "react";
import type { Rule } from "@/lib/emails/segmentSql";
import { warmDays } from "@/lib/emails/warm";
import { leftOutWords, ruleWords, type CondWords, type GroupWords } from "@/lib/emails/campaignRule";
import { FieldName } from "../../fieldIcons";
import { Check, Clock, Funnel, Pencil, Users, X } from "../../../Icons";
import { DatePick, isoDay } from "../../DatePick";
import { PersonAvatar, useNow, usePeople } from "../../people";
import { Select } from "../../Select";
import { Button, ErrorNote, Input, must, Segmented, Toggle, useQuery } from "../../ui";
import { AbTest } from "../AbTest";
import { useChoices } from "../AudienceSetup";
import { FilterDialog, KIND_ICON } from "./FilterDialog";
import { DEFAULT_TIME, readiness, sendAtOf, tomorrow, type Check as ReadyCheck } from "./ready";
import type { CampaignProps, Domain, Setup, When } from "./types";

const PAD = 2;
const MINUTES_IN_HOUR = 60;
const TIME_STEP = 15;
const HOURS_IN_DAY = 24;
const STEPS_IN_DAY = (HOURS_IN_DAY * MINUTES_IN_HOUR) / TIME_STEP;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** The hours Gradual Send takes (email_setup_save checks the same). */
const HOURS = "2 4 6 12 24 48 72".split(" ").map(Number);
const DEFAULT_HOURS = 6;
const CC_MAX = 10;
const NAME_MAX = 80;
const LOCAL_MAX = 64;
const TEXT_MAX = 200;
const TAG_MAX = 80;
const ICON = 14;
const n = (x: number) => x.toLocaleString("en-US");
const pad = (x: number) => String(x).padStart(PAD, "0");
/** Every quarter hour of the day, as "09:15". */
const TIMES = Array.from({ length: STEPS_IN_DAY }, (_, i) => `${pad(Math.floor((i * TIME_STEP) / MINUTES_IN_HOUR))}:${pad((i * TIME_STEP) % MINUTES_IN_HOUR)}`);
const TIME_OPTIONS = TIMES.map((t) => ({ value: t, label: new Date(`2000-01-01T${t}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) }));
const HOUR_OPTIONS = HOURS.map((h) => ({ value: h, label: `${h} hours` }));
const dayTime = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
/** The merge values a campaign fills from each person (156), with the fallback each gets when it's blank. */
const VARS: { key: string; label: string; tag: string }[] = [
  { key: "first_name", label: "First name", tag: "{{first_name|there}}" },
  { key: "last_name", label: "Last name", tag: "{{last_name}}" },
  { key: "company", label: "Company", tag: "{{company|your team}}" },
  { key: "title", label: "Job title", tag: "{{title}}" },
];
// What an address's local part can't hold. Matches "!" in "hi!"; doesn't match "hello.team".
// https://regex101.com/?flavor=javascript&regex=%5B%5Ea-z0-9._%2B-%5D&flags=g&testString=hi!%0Ahello.team
const NOT_LOCAL = /[^a-z0-9._+-]/g;

export function Overview(props: CampaignProps) {
  const { sb, ws, row, draft, setup, saveSetup, edit, from, sender, preview, ab, setAb, openTab, navigate } = props;
  const now = useNow();
  const [filter, setFilter] = useState(false);
  const ready = readiness({ subject: props.subject, doc: props.doc, sender, from, setup, preview: preview.data, previewError: preview.error, ab, now });
  const startAt = sendAtOf(setup, now)?.getTime() ?? now;

  const changeAb = (x: typeof ab) => {
    setAb(x);
    const when = setup.when ?? "now";
    if (x.on && (when === "smart" || when === "gradual")) saveSetup({ when: "now" });
  };

  return (
    <div className="min-h-full bg-paper">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 py-5 sm:px-6 min-[1100px]:flex-row min-[1100px]:items-start">
        <fieldset disabled={!draft} aria-label="Settings" className="m-0 flex min-w-0 flex-1 flex-col gap-3 border-0 p-0 min-[1100px]:max-w-[820px]">
          <Card>
            <Schedule setup={setup} saveSetup={saveSetup} abOn={ab.on} ready={preview.data?.ready ?? null} now={now} domain={sender?.domains.find((d) => d.domain === from.domain)} />
            {draft ? <Recipients {...props} onEdit={() => setFilter(true)} /> : <SentTo {...props} />}
            <Row title="Subject">
              <MergeField value={props.subject} onChange={(subject) => edit({ subject })} what="Subject" />
              <AbTest sb={sb} ws={ws.id} emailId={row.id} ab={ab} onChange={changeAb} ready={preview.data?.ready ?? null} startAt={startAt} />
            </Row>
            <Row title="Preview text" note="Displayed after the subject line">
              <MergeField value={props.preheader} onChange={(preheader) => edit({ preheader })} what="Preview text" counter />
            </Row>
            <FromRow from={from} sender={sender} saveSetup={saveSetup} onSettings={() => navigate("emails", "domains")} />
            <ReplyRow from={from} saveSetup={saveSetup} />
          </Card>
          <Card>
            <Delivery {...props} />
            <LinkTags {...props} />
            <CopyTeam {...props} />
          </Card>
        </fieldset>
        {draft ? <ReadyCard checks={ready.checks} problem={ready.checks.every((c) => c.ok) ? ready.problem : ""} subject={props.subject} preheader={props.preheader} fromName={from.name} onDesign={() => openTab("design")} /> : null}
      </div>
      {filter ? <FilterDialog {...props} onClose={() => setFilter(false)} /> : null}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="min-w-0 divide-y divide-line rounded-xl bg-card shadow-rest">{children}</section>;
}

/** One labeled row: the label on the left (on top on a phone), its controls on the right. */
function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-2 p-4 sm:grid-cols-[180px_minmax(0,1fr)]">
      <div className="min-w-0">
        <h3 className="text-[13px] leading-5 font-semibold text-ink">{title}</h3>
        {note ? <p className="mt-0.5 text-[12px] leading-[18px] text-muted">{note}</p> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

// Schedule ------------------------------------------------------------------------------------------------------------

function Schedule({ setup, saveSetup, abOn, ready, now, domain }: { setup: Setup; saveSetup: (p: Setup) => void; abOn: boolean; ready: number | null; now: number; domain?: Domain }) {
  const when = setup.when ?? "now";
  const hours = setup.hours ?? DEFAULT_HOURS;
  const warm = ready && domain && domain.left_today !== null ? warmDays(ready, { since: domain.since, left_today: domain.left_today }, sendAtOf(setup, now)?.getTime() ?? now) : null;
  const options: { value: When; label: string; disabled?: boolean }[] = [
    { value: "now", label: "Send now" },
    { value: "later", label: "Scheduled" },
    { value: "smart", label: "Intelligent Send", disabled: abOn },
    { value: "gradual", label: "Gradual Send", disabled: abOn },
  ];
  // Picking a choice keeps its defaults on the draft, so the send goes when the screen says.
  const pick: Record<When, () => Setup> = {
    now: () => ({ when: "now" }),
    later: () => ({ when: "later", day: setup.day ?? tomorrow(now), time: setup.time ?? DEFAULT_TIME }),
    smart: () => ({ when: "smart" }),
    gradual: () => ({ when: "gradual", hours }),
  };
  const BODY: Record<When, React.ReactNode> = {
    now: null,
    later: (
      <div className="flex flex-wrap items-center gap-2">
        <DatePick label="Day" value={setup.day ?? tomorrow(now)} min={isoDay(new Date(now))} onChange={(day) => saveSetup({ day })} />
        <Select<string> ariaLabel="Time" value={setup.time ?? DEFAULT_TIME} onChange={(time) => saveSetup({ time })} options={TIME_OPTIONS} menuWidth={140} className="h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" />
      </div>
    ),
    smart: (
      <span className="text-[13px] break-words text-muted">
        Between {dayTime(now)} and {dayTime(now + DAY_MS)}
      </span>
    ),
    gradual: (
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <span>Over</span>
        <Select<number> ariaLabel="Hours" value={hours} onChange={(h) => saveSetup({ hours: h })} options={HOUR_OPTIONS} menuWidth={140} className="h-9 rounded-sm bg-card px-3 text-[13px] text-ink shadow-input" />
        {ready ? (
          <span className="break-words">
            About {n(Math.ceil(ready / hours))} an hour, done by {dayTime(now + hours * HOUR_MS)}
          </span>
        ) : null}
      </div>
    ),
  };
  return (
    <Row title="Schedule">
      <div className="-m-px max-w-full overflow-x-auto p-px">
        <Segmented<When> value={when} options={options} onChange={(w) => saveSetup(pick[w]())} label="Send time" size="sm" />
      </div>
      {BODY[when]}
      {warm && warm.days > 1 && domain ? (
        <span className="text-[13px] break-words text-muted">
          Sends over {warm.days} days, until {warm.last.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, while {domain.domain} warms up
        </span>
      ) : null}
    </Row>
  );
}

// Recipients ----------------------------------------------------------------------------------------------------------

function Recipients(props: CampaignProps & { onEdit: () => void }) {
  const { sb, ws, setup, saveSetup, preview, onEdit } = props;
  const choices = useChoices(sb, ws.id);
  const p = preview.data;
  const left = p ? leftOutWords(p) : [];
  const over = !!p && p.room !== null && p.ready > p.room;
  return (
    <Row title="Recipients" note="Set when you send or schedule">
      <RuleLines rule={setup.rule} choices={choices} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="ghost" onClick={onEdit}>
          <Funnel size={ICON} /> Edit filter
        </Button>
        {setup.rule ? (
          <Button variant="plain" onClick={() => saveSetup({ rule: null })}>
            Use all contacts
          </Button>
        ) : null}
        <span className="flex-1" />
        {p ? (
          <span className="text-[13px] text-muted tabular-nums">
            <b className="font-semibold text-ink">{n(p.ready)}</b> {p.ready === 1 ? "contact" : "contacts"} currently
          </span>
        ) : null}
        {!p && !preview.error ? <span className="text-[13px] text-muted">Calculating…</span> : null}
      </div>
      {left.length ? <span className="text-[13px] break-words text-muted">Excluded: {left.join(", ")}</span> : null}
      {over && p ? <span className="text-[13px] text-muted">{n(p.ready - (p.room ?? 0))} deferred to next month</span> : null}
      <ErrorNote message={preview.error} onRetry={preview.reload} />
    </Row>
  );
}

/** Who a sent campaign went to, as it was sent. */
function SentTo({ sb, ws, row }: CampaignProps) {
  const choices = useChoices(sb, ws.id);
  const lists = row.audience?.lists ?? [];
  return (
    <Row title="Recipients">
      {lists.length ? (
        lists.map((id) => <Line key={id} icon={KIND_ICON.list} head="List" value={choices.lists.find((l) => l.value === id)?.label ?? "Deleted list"} />)
      ) : (
        <RuleLines rule={row.audience?.rule} choices={choices} />
      )}
    </Row>
  );
}

/** A filter's groups, then the ones it leaves out; no filter is everyone. */
function RuleLines({ rule, choices }: { rule: Rule | null | undefined; choices: ReturnType<typeof useChoices> }) {
  const groups = ruleWords(rule, choices);
  if (!groups) return <Line icon={<Users size={ICON} />} head="Everyone" />;
  const leave = groups.filter((g) => g.exclude);
  return (
    <>
      {groups
        .filter((g) => !g.exclude)
        .map((g, i) => (
          <div key={`k${i}`} className="flex min-w-0 flex-col gap-1.5">
            {i ? <Word>or</Word> : null}
            <GroupLines group={g} />
          </div>
        ))}
      {leave.length ? <Word>Exclude</Word> : null}
      {leave.map((g, i) => (
        <GroupLines key={`l${i}`} group={g} />
      ))}
    </>
  );
}

function Word({ children }: { children: React.ReactNode }) {
  return <span className="px-1 text-[12px] font-medium text-muted">{children}</span>;
}

function GroupLines({ group }: { group: GroupWords }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {group.match === "any" && group.conds.length > 1 ? <Word>Any of these</Word> : null}
      {group.conds.map((c, i) => (
        <CondLine key={i} c={c} />
      ))}
    </div>
  );
}

const CondLine = ({ c }: { c: CondWords }) => <Line icon={KIND_ICON[c.kind]} head={c.head} op={c.op} value={c.value} />;

function Line({ icon, head, op, value }: { icon: React.ReactNode; head: string; op?: string; value?: string }) {
  return (
    <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-1.5 rounded-md bg-card px-2 py-1.5 shadow-input">
      <span className="inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-sm bg-paper-deep px-2 text-[13px] font-medium text-ink">
        <span className="text-muted">{icon}</span>
        {head}
      </span>
      {op ? <span className="text-[13px] text-muted">{op}</span> : null}
      {value ? <span className="min-w-0 text-[13px] font-medium break-words text-ink">{value}</span> : null}
    </div>
  );
}

// Subject and preview text --------------------------------------------------------------------------------------------

/** A text field with the merge values menu at its end; a value goes in where the cursor is. */
function MergeField({ value, onChange, what, counter = false }: { value: string; onChange: (v: string) => void; what: string; counter?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const insert = (tag: string) => {
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    onChange(value.slice(0, at) + tag + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + tag.length, at + tag.length);
    });
  };
  return (
    <span className="flex h-9 min-w-0 items-center gap-1 rounded-md bg-card pr-1 shadow-input">
      <input ref={ref} aria-label={what} value={value} maxLength={TEXT_MAX} onChange={(e) => onChange(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent px-3 text-[14px] text-ink outline-none disabled:text-muted" />
      {counter ? <span className="shrink-0 text-[12px] text-faint tabular-nums">{value.length}/{TEXT_MAX}</span> : null}
      <Select<string>
        ariaLabel={`Add a merge value to the ${what.toLowerCase()}`}
        value=""
        placeholder="{{ }}"
        plainPlaceholder
        down
        align="right"
        menuWidth={200}
        onChange={(k) => insert(VARS.find((v) => v.key === k)?.tag ?? "")}
        options={VARS.map((v) => ({ value: v.key, label: v.label, hint: v.tag }))}
        className="h-7 shrink-0 rounded-md px-2 font-mono text-[12px] text-muted hover:bg-hover hover:text-ink"
      />
    </span>
  );
}

// From and reply to ---------------------------------------------------------------------------------------------------

type From = CampaignProps["from"];

function FromRow({ from, sender, saveSetup, onSettings }: { from: From; sender: CampaignProps["sender"]; saveSetup: (p: Setup) => void; onSettings: () => void }) {
  const domains = sender?.domains ?? [];
  const noDomain = !!sender && !domains.length;
  return (
    <Row title="From">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1.5">
          <FieldName>Name</FieldName>
          <Input value={from.name} maxLength={NAME_MAX} onChange={(e) => saveSetup({ from_name: e.target.value })} />
        </label>
        {noDomain ? null : (
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldName>Address</FieldName>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Input aria-label="Address" value={from.local} maxLength={LOCAL_MAX} onChange={(e) => saveSetup({ from_local: e.target.value.toLowerCase().replace(NOT_LOCAL, "") })} className="min-w-0 flex-1 basis-[110px]" />
              <span className="text-[13px] text-muted">@</span>
              <Select<string>
                ariaLabel="Domain"
                value={from.domain}
                placeholder={sender ? "Domain" : "Loading"}
                onChange={(d) => saveSetup({ from_domain: d })}
                options={domains.map((d) => ({ value: d.domain, label: d.domain, hint: d.left_today !== null ? `Warming up, ${n(d.left_today)} remaining today` : undefined }))}
                className="h-9 min-w-0 flex-1 basis-[140px] rounded-md bg-card px-3 text-[13px] text-ink shadow-input"
              />
            </div>
          </div>
        )}
      </div>
      {noDomain ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">No verified domain</span>
          <Button variant="ghost" size="sm" onClick={onSettings}>
            Open Domains
          </Button>
        </div>
      ) : null}
    </Row>
  );
}

const REPLY: { value: "same" | "other"; label: string }[] = [
  { value: "same", label: "Same as from" },
  { value: "other", label: "Add address" },
];

function ReplyRow({ from, saveSetup }: { from: From; saveSetup: (p: Setup) => void }) {
  const [picked, setPicked] = useState<"same" | "other" | null>(null);
  const mode = picked ?? (from.reply ? "other" : "same");
  const choose = (m: "same" | "other") => {
    setPicked(m);
    if (m === "same") saveSetup({ reply_to: "" });
  };
  return (
    <Row title="Reply to">
      <div>
        <Segmented value={mode} options={REPLY} onChange={choose} label="Reply to" size="sm" />
      </div>
      {mode === "other" ? <Input type="email" aria-label="Reply-to address" value={from.reply} placeholder={from.email} maxLength={254} onChange={(e) => saveSetup({ reply_to: e.target.value.trim() })} /> : null}
    </Row>
  );
}

// Delivery, link tags and copies --------------------------------------------------------------------------------------

function ToggleRow({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        {note ? <div className="text-[12px] break-words text-muted">{note}</div> : null}
      </div>
      <Toggle on={on} onChange={onChange} label={title} />
    </div>
  );
}

function Delivery({ sb, ws, setup, saveSetup }: CampaignProps) {
  const topics = useQuery(`topics:${ws.id}`, async () => (must(await sb.from("topics").select("id, name").eq("workspace_id", ws.id).order("name")) ?? []) as { id: string; name: string }[]);
  return (
    <Row title="Delivery">
      <ToggleRow title="Service email" note="Skips marketing consent and topics. Unsubscribed contacts are still excluded. Use for billing or account notices only" on={setup.important === true} onChange={(important) => saveSetup({ important })} />
      <ToggleRow title="Skip sending limits" on={setup.skip_limits === true} onChange={(skip_limits) => saveSetup({ skip_limits })} />
      {setup.important ? null : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <FieldName>Topic</FieldName>
          <Select<string>
            ariaLabel="Topic"
            value={setup.topic_id ?? ""}
            onChange={(v) => saveSetup({ topic_id: v || null })}
            options={[{ value: "", label: "No topic" }, ...(topics.data ?? []).map((t) => ({ value: t.id, label: t.name }))]}
            className="h-9 w-full rounded-md bg-card px-3 text-[13px] text-ink shadow-input"
          />
          <ErrorNote message={topics.error} onRetry={topics.reload} />
        </div>
      )}
    </Row>
  );
}

type WsTags = { utm_on: boolean | null; utm_source: string | null; utm_medium: string | null } | null;

function LinkTags({ sb, ws, row, setup, saveSetup }: CampaignProps) {
  const saved = useQuery(`campaign_utm:${ws.id}`, async () => must(await sb.from("send_settings").select("utm_on, utm_source, utm_medium").eq("workspace_id", ws.id).maybeSingle()) as WsTags);
  const def = saved.data;
  const utm = { on: setup.utm?.on ?? def?.utm_on ?? true, source: setup.utm?.source ?? "", medium: setup.utm?.medium ?? "", campaign: setup.utm?.campaign ?? "" };
  const set = (p: Partial<typeof utm>) => saveSetup({ utm: { ...utm, ...p } });
  const fields: { key: "source" | "medium" | "campaign"; label: string; placeholder: string }[] = [
    { key: "source", label: "Source", placeholder: def?.utm_source || "claritia" },
    { key: "medium", label: "Medium", placeholder: def?.utm_medium || "email" },
    { key: "campaign", label: "Campaign", placeholder: row.name || "email" },
  ];
  return (
    <Row title="Link tags" note="Added to every link">
      <ToggleRow title="Tag links" on={utm.on} onChange={(on) => set({ on })} />
      {utm.on ? (
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          {fields.map((f) => (
            <label key={f.key} className="flex min-w-0 flex-col gap-1.5">
              <FieldName>{f.label}</FieldName>
              <Input value={utm[f.key]} placeholder={f.placeholder} maxLength={TAG_MAX} onChange={(e) => set({ [f.key]: e.target.value })} />
            </label>
          ))}
        </div>
      ) : null}
    </Row>
  );
}

function CopyTeam({ sb, ws, setup, saveSetup }: CampaignProps) {
  const people = usePeople(sb, ws.id);
  const cc = setup.cc ?? [];
  const all = people.data?.list ?? [];
  const rest = all.filter((p) => !cc.includes(p.id));
  return (
    <Row title="Copy team members">
      {cc.length ? (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {cc.map((id) => {
            const p = people.data?.byId.get(id);
            const name = p?.name ?? "Former team member";
            return (
              <span key={id} title={p?.email} className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-card py-1 pr-1 pl-1 text-[13px] font-medium text-ink shadow-chip">
                <PersonAvatar photo={p?.photo} label={name} size={20} />
                <span className="min-w-0 break-words">{name}</span>
                <button type="button" aria-label={`Remove ${name}`} onClick={() => saveSetup({ cc: cc.filter((x) => x !== id) })} className="press grid size-5 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink disabled:opacity-45">
                  <X size={12} />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
      {rest.length ? (
        <div className="flex flex-wrap">
          <Select<string>
            ariaLabel="Add team member"
            value=""
            placeholder="Add team member"
            plainPlaceholder
            down
            disabled={cc.length >= CC_MAX}
            onChange={(id) => saveSetup({ cc: [...cc, id] })}
            options={rest.map((p) => ({ value: p.id, label: p.name, hint: p.email }))}
            className="h-8 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline"
          />
        </div>
      ) : null}
      <ErrorNote message={people.error} onRetry={people.reload} />
    </Row>
  );
}

// Ready to send -------------------------------------------------------------------------------------------------------

function ReadyCard({ checks, problem, subject, preheader, fromName, onDesign }: { checks: ReadyCheck[]; problem: string; subject: string; preheader: string; fromName: string; onDesign: () => void }) {
  return (
    <aside aria-label="Ready to send" className="w-full shrink-0 min-[1100px]:sticky min-[1100px]:top-5 min-[1100px]:w-[300px]">
      <section className="rounded-xl bg-card px-4 py-3 shadow-rest">
        <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">Ready to send</h2>
        <div aria-hidden="true" className="mt-3 flex justify-center rounded-lg bg-paper-deep p-3">
          <div className="flex w-[170px] max-w-full flex-col gap-1 rounded-[4px] bg-card p-2.5 shadow-rest">
            <span className="text-[10px] break-words text-muted">{fromName}</span>
            <span className="text-[12px] leading-tight font-semibold break-words text-ink">{subject || "No subject"}</span>
            {preheader ? <span className="text-[10.5px] leading-tight break-words text-muted">{preheader}</span> : null}
            <span className="mt-1.5 h-7 rounded-[3px] bg-paper-deep" />
            <span className="h-1 rounded-full bg-line" />
            <span className="h-1 rounded-full bg-line" />
            <span className="h-1 w-3/4 rounded-full bg-line" />
            <span className="mt-1.5 h-2.5 w-12 rounded-[3px] bg-ink" />
          </div>
        </div>
        <ul className="mt-2 flex flex-col">
          {checks.map((c) => (
            <li key={c.key} className="flex items-start gap-2 py-1.5">
              <span className={`mt-0.5 shrink-0 ${c.ok ? "text-sage" : "text-faint"}`} aria-label={c.ok ? "Done" : "Incomplete"}>
                {c.ok ? <Check size={ICON} /> : <Clock size={ICON} />}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-ink">{c.label}</div>
                {c.note ? <div className="text-[12px] break-words text-muted">{c.note}</div> : null}
              </div>
            </li>
          ))}
        </ul>
        {problem ? <p className="mt-1 text-[12px] break-words text-muted">{problem}</p> : null}
        <Button variant="ghost" className="mt-2 w-full" onClick={onDesign}>
          <Pencil size={ICON} /> Edit design
        </Button>
      </section>
    </aside>
  );
}
