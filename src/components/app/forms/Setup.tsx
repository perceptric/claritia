"use client";

// Settings (docs/forms-guided.md): six parts, each its own screen, picked from the row of icons on top: Availability,
// Integrations (Sync.tsx's SyncGroup and Slack), Spam protection, Consent, Ads, Data. Emails, after the divider, opens
// the form's own workflow. A row is a name and its control, and its options open under it once it's on. Every change is an
// op on the draft, so it saves, undoes and publishes like the rest of the form.

import { useId, useState } from "react";
import { DEFAULT_NOTIFY } from "@/lib/forms/notify";
import type { Op } from "@/lib/forms/ops";
import { allFields, cleanTrack, DEFAULT_CONSENT, type Form, type Track } from "@/lib/forms/schema";
import type { Hue } from "@/lib/nav";
import type { RouterBody } from "@/lib/router/types";
import { FieldName } from "../fieldIcons";
import { BrandLogo } from "../BrandLogo";
import { HueTile } from "../Hue";
import { CLOSED } from "@/lib/forms/access";
import { DatePick } from "../DatePick";
import { askText } from "../Dialogs";
import { Badge, ErrorNote, errorText, must, postJson, Spinner, useLoad, type ViewProps } from "../ui";
import { Select } from "../Select";
import { Ic } from "./ic";
import { AREA, Box, CARD, GHOST_SM, GHOST_SM_RED, IN, IN_FIT, Seg, useNote, Tg } from "./parts";
import { UserError } from "@/lib/errors";

export type SetupSub = "open" | "tools" | "junk" | "consent" | "ads" | "answers";

type Props = ViewProps & {
  form: Form;
  apply: (ops: Op | Op[], words?: string) => boolean;
  /** The part on screen, and picking another. */
  sub: SetupSub;
  onSub: (s: SetupSub) => void;
  /** Opens the form's own workflow, where its emails live. */
  onEmails?: () => void;
  formId: string;
  routing: RouterBody | null;
  onReview: () => void;
  subs: number;
  name: string;
  /** Pause the form: whether it's paused, and the switch (it asks first). Null before it's published. */
  paused?: boolean | null;
  onStatus?: (s: "live" | "paused") => void;
  /** Sending to your tools, for a form with a page; left out, that part doesn't show (Sync is its own tab). */
  tools?: React.ReactNode;
};

type Part = { key: SetupSub; icon: string; hue: Hue; short: string; title: string };
const PARTS: Part[] = [
  { key: "open", icon: "clock", hue: "amber", short: "Availability", title: "Availability" },
  { key: "tools", icon: "sync", hue: "teal", short: "Integrations", title: "Integrations" },
  { key: "junk", icon: "shield", hue: "sky", short: "Spam protection", title: "Spam protection" },
  { key: "consent", icon: "box", hue: "sage", short: "Consent", title: "Email consent" },
  { key: "ads", icon: "chart", hue: "rose", short: "Ads", title: "Conversion tracking" },
  { key: "answers", icon: "data", hue: "gray", short: "Data", title: "Data management" },
];
const TAB = "press inline-flex h-[32px] shrink-0 items-center gap-[7px] rounded-sm px-[8px] text-[13px] whitespace-nowrap transition-colors duration-[150ms]";

export function Setup(p: Props) {
  const at = PARTS.find((x) => x.key === p.sub) ?? PARTS[0]!;
  const Body = { open: OpenPart, tools: ToolsPart, junk: JunkPart, consent: ConsentPart, ads: AdsPart, answers: AnswersPart }[at.key];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <nav aria-label="Settings sections" className="shrink-0 border-b border-line bg-card px-[16px]">
        <div className="mx-auto flex max-w-[760px] items-center gap-[2px] overflow-x-auto py-[8px] [scrollbar-width:none]">
          {PARTS.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-current={at === x ? "page" : undefined}
              onClick={() => p.onSub(x.key)}
              className={`${TAB} ${at === x ? "bg-paper-deep font-medium text-ink" : "text-muted hover:bg-paper hover:text-ink"}`}
            >
              <HueTile hue={x.hue} size={20}>
                <Ic n={x.icon} />
              </HueTile>
              {x.short}
            </button>
          ))}
          {p.onEmails ? (
            <>
              <span aria-hidden className="mx-[6px] h-[18px] w-px shrink-0 bg-line" />
              <button type="button" title="Opens this form's workflow" onClick={p.onEmails} className={`${TAB} text-muted hover:bg-paper hover:text-ink`}>
                <HueTile hue="amber" size={20}>
                  <Ic n="mail" />
                </HueTile>
                Emails
                <Ic n="ext" s={12} className="text-faint" />
              </button>
            </>
          ) : null}
        </div>
      </nav>
      <div key={at.key} className="min-h-0 flex-1 overflow-y-auto">
        <section data-part={at.key} aria-label={at.title} className="mx-auto flex max-w-[792px] min-w-0 flex-col gap-[14px] px-[16px] pt-[24px] pb-[64px]">
          <h2 className="m-0 text-[18px] font-bold tracking-[-0.018em] text-ink">{at.title}</h2>
          <Body {...p} />
        </section>
      </div>
    </div>
  );
}

/** One setting: its icon, its name and its control; its options open under it. */
function Row({ icon, hue, logo, title, note, control, children, tag }: { icon?: string; hue?: Hue; logo?: React.ReactNode; title: string; /** One short line, only where a wrong guess would cost something. */ note?: React.ReactNode; control?: React.ReactNode; children?: React.ReactNode; tag?: React.ReactNode }) {
  return (
    <div className="border-t border-line px-[16px] py-[14px] first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[10px]">
        {logo ? <span className="inline-flex size-[28px] shrink-0 items-center justify-center">{logo}</span> : <HueTile hue={hue ?? "gray"} size={28}><Ic n={icon ?? "gear"} /></HueTile>}
        <span className="flex min-w-[200px] flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-[8px] font-medium text-ink">
            {title}
            {tag}
          </span>
          {note ? <span className="text-[13px] text-muted">{note}</span> : null}
        </span>
        {control ? <span className="flex max-w-full min-w-0 flex-wrap items-center gap-[8px]">{control}</span> : null}
      </div>
      {children ? <div className="anim-rise-sm mt-[14px] flex min-w-0 flex-col gap-[14px] pl-[42px] max-[640px]:pl-0">{children}</div> : null}
    </div>
  );
}

/** A labelled field under a row. */
function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[6px]">
      <FieldName>{name}</FieldName>
      {children}
    </div>
  );
}

/** A switch under a row that's on. */
function Sub({ title, note, control }: { title: string; note?: string; control: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[8px]">
      <span className="flex min-w-[180px] flex-1 flex-col">
        <span className="font-medium text-ink">{title}</span>
        {note ? <span className="text-[13px] text-muted">{note}</span> : null}
      </span>
      {control}
    </div>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** An ISO time as this computer's day and time, for the pickers. */
const localParts = (iso?: string) => {
  if (!iso) return { day: "", time: "09:00" };
  const d = new Date(iso);
  return { day: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
};
const toIso = (day: string, time: string) => new Date(`${day}T${/^\d{2}:\d{2}$/.test(time) ? time : "09:00"}:00`).toISOString();
const DAY_MS = 86_400_000;

/** Pause, when it opens and closes, the most answers it takes and what it says while it's closed. */
function OpenPart({ form, apply, paused, onStatus }: Props) {
  const a = form.access ?? {};
  const [now] = useState(() => Date.now());
  const shut = paused || (a.opens && now < Date.parse(a.opens)) || (a.closes && now >= Date.parse(a.closes));
  const canClose = !!(paused || a.opens || a.closes || a.limit || a.message);
  const when = (k: "opens" | "closes", title: string) => {
    const v = a[k];
    const parts = localParts(v);
    const start = k === "closes" && a.opens ? new Date(Date.parse(a.opens) + 7 * DAY_MS) : new Date(now + DAY_MS);
    return (
      <Row icon="cal" hue="amber" title={title} control={<Tg label={title} on={!!v} onChange={(on) => apply({ op: "set_access", access: { [k]: on ? toIso(localParts(start.toISOString()).day, "09:00") : null } })} />}>
        {v ? (
          <div className="flex flex-wrap items-center gap-[8px]">
            <DatePick label={`${title}, day`} value={parts.day} onChange={(d) => apply({ op: "set_access", access: { [k]: toIso(d, parts.time) } })} />
            <input type="time" aria-label={`${title}, time`} value={parts.time} onChange={(e) => e.target.value && apply({ op: "set_access", access: { [k]: toIso(parts.day, e.target.value) } })} className={`${IN_FIT} w-[110px] tabular-nums`} />
          </div>
        ) : null}
      </Row>
    );
  };
  return (
    <div className={CARD}>
      <Row
        icon="hide"
        hue="amber"
        title="Pause form"
        tag={shut ? <Badge tone="amber">Currently closed</Badge> : null}
        note={paused == null ? "Available after publishing" : undefined}
        control={<Tg label="Pause form" on={!!paused} disabled={paused == null || !onStatus} onChange={(on) => onStatus?.(on ? "paused" : "live")} />}
      />
      {when("opens", "Opening date")}
      {when("closes", "Closing date")}
      <Row icon="user" hue="amber" title="Submission limit" control={<Tg label="Submission limit" on={!!a.limit} onChange={(on) => apply({ op: "set_access", access: { limit: on ? 100 : null } })} />}>
        {a.limit ? (
          <label className="flex flex-wrap items-center gap-[8px] text-[13px] text-body">
            Close after
            <input
              className={`${IN_FIT} w-[90px] tabular-nums`}
              inputMode="numeric"
              aria-label="Maximum submissions"
              value={a.limit}
              onChange={(e) => {
                const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
                if (Number.isFinite(n) && n > 0) apply({ op: "set_access", access: { limit: Math.min(n, 1_000_000) } });
              }}
            />
            answers
          </label>
        ) : null}
      </Row>
      {canClose ? (
        <Row icon="msg" hue="amber" title="Closed message">
          <textarea className={AREA} rows={2} maxLength={500} aria-label="Closed message" placeholder={CLOSED} value={a.message ?? ""} onChange={(e) => apply({ op: "set_access", access: { message: e.target.value || null } })} />
        </Row>
      ) : null}
    </div>
  );
}

/** The tools answers go to (Sync.tsx), and Slack. */
function ToolsPart(p: Props) {
  return (
    <>
      {p.tools}
      <div className={CARD}>
        <SlackRow {...p} />
      </div>
    </>
  );
}

function SlackRow({ form, apply, routing }: Props) {
  const n = { ...DEFAULT_NOTIFY, ...form.notify };
  return (
    <Row
      logo={<BrandLogo domain="slack.com" name="Slack" size={22} />}
      title="Slack notifications"
      control={routing ? <Badge>Routing notifications are sent here</Badge> : <Tg label="Slack notifications" on={n.on && n.slack} onChange={(v) => apply({ op: "set_notify", notify: { on: v, slack: v } })} />}
    />
  );
}

function ConsentPart({ form, apply }: Props) {
  const c = form.consent;
  const show = c.mode === "always" ? "always" : c.mode === "by_region" ? "by_region" : "off";
  const off = show === "off";
  return (
    <>
      <div className={CARD}>
        <Row
          icon="box"
          hue="sage"
          title="Consent checkbox"
          control={<Seg label="Consent checkbox" value={show} onChange={(v) => apply({ op: "set_consent", mode: v })} options={[{ value: "by_region", label: "EU and UK" }, { value: "always", label: "Everyone" }, { value: "off", label: "Off" }]} />}
        >
          {off ? null : (
            <>
              <Line name="Checkbox text">
                <textarea className={AREA} rows={2} aria-label="Checkbox text" value={c.label} onChange={(e) => apply({ op: "set_consent", label: e.target.value })} onBlur={(e) => !e.target.value.trim() && apply({ op: "set_consent", label: DEFAULT_CONSENT })} />
              </Line>
              <Sub title="Required to submit" control={<Tg label="Required to submit" on={!!c.required} onChange={(v) => apply({ op: "set_consent", required: v })} />} />
            </>
          )}
        </Row>
        <Row icon="mail" hue="sage" title="Double opt-in" note="Contacts confirm their address by email" control={<Tg label="Double opt-in" on={!!c.confirm} disabled={off} onChange={(v) => apply({ op: "set_consent", confirm: v })} />} />
      </div>
      {off ? (
        <Box tone="warn" title="Consent isn't requested">
          <span className="text-body">Leads receive sales emails, but not marketing emails</span>
        </Box>
      ) : null}
    </>
  );
}

function JunkPart({ sb, form, apply, formId, onReview }: Props) {
  const s = form.spam;
  const [site, setSite] = useState("");
  const [bad, setBad] = useState("");
  const sites = s.sites ?? [];
  const held = useLoad(async () => Number(must(await sb.rpc("form_fill_count", { p_form: formId, p_filters: { kind: "spam", from: new Date(Date.now() - 30 * DAY_MS).toISOString() } })) ?? 0), formId);
  const speed = s.minSeconds <= 0 ? "0" : s.minSeconds <= 3 ? "3" : "5";
  const bot = !s.turnstile ? "off" : s.bot === "always" ? "always" : "auto";
  return (
    <div className={CARD}>
      <Row icon="shield" hue="sky" title="Bot detection" control={<Seg label="Bot detection" value={bot} onChange={(v) => apply({ op: "set_spam", turnstile: v !== "off", bot: v === "always" ? "always" : "auto" })} options={[{ value: "off", label: "Off" }, { value: "auto", label: "When suspicious" }, { value: "always", label: "Always" }]} />} />
      <Row icon="mail" hue="sky" title="Disposable email addresses" note="Addresses from temporary inbox providers" control={<Seg label="Disposable email addresses" value={s.throwaway === "hold" ? "hold" : "refuse"} onChange={(v) => apply({ op: "set_spam", throwaway: v })} options={[{ value: "refuse", label: "Block" }, { value: "hold", label: "Send to Spam" }]} />} />
      <Row icon="user" hue="sky" title="Free email providers" control={<Seg label="Free email providers" value={s.blockFree ? "refuse" : "allow"} onChange={(v) => apply({ op: "set_spam", blockFree: v === "refuse" })} options={[{ value: "allow", label: "Allow" }, { value: "refuse", label: "Block" }]} />} />
      <Row icon="clock" hue="sky" title="Minimum completion time" note="Faster submissions go to Spam" control={<Seg label="Minimum completion time" value={speed} onChange={(v) => apply({ op: "set_spam", minSeconds: Number(v) })} options={[{ value: "0", label: "Off" }, { value: "3", label: "Under 3 s" }, { value: "5", label: "Under 5 s" }]} />} />
      <Row
        icon="warn"
        hue="sky"
        title="Hourly submission limit"
        note="Additional submissions go to Spam"
        control={
          <input
            className={`${IN_FIT} w-[84px]`}
            inputMode="numeric"
            aria-label="Hourly submission limit"
            placeholder="Any"
            value={s.perHour ?? ""}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
              apply({ op: "set_spam", perHour: Number.isFinite(n) && n > 0 ? Math.min(n, 10000) : null });
            }}
          />
        }
      />
      <Row icon="globe" hue="sky" title="Allowed domains" note={sites.length ? "Submissions from other domains go to Spam" : undefined}>
        <div className="flex flex-wrap items-center gap-[6px]">
          {sites.map((x) => (
            <span key={x} className="inline-flex min-h-[26px] max-w-full items-center gap-[4px] rounded-sm bg-paper-deep pr-[4px] pl-[10px] font-mono text-[12px] [overflow-wrap:anywhere]">
              {x}
              <button type="button" aria-label={`Remove ${x}`} onClick={() => apply({ op: "set_spam", sites: sites.filter((y) => y !== x) })} className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-muted hover:bg-card hover:text-ink">
                <Ic n="x" s={11} />
              </button>
            </span>
          ))}
          <input
            className={`${IN_FIT} w-[180px] font-mono text-[12px]`}
            placeholder="acme.com"
            aria-label="Add a domain"
            value={site}
            onChange={(e) => (setSite(e.target.value), setBad(""))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const v = site.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
              if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v)) return setBad("Enter a domain, such as acme.com");
              if (!sites.includes(v)) apply({ op: "set_spam", sites: [...sites, v].slice(0, 20) });
              setSite("");
            }}
          />
        </div>
        {bad ? <span className="text-[12px] text-warning">{bad}</span> : null}
      </Row>
      <Row
        icon="inbox"
        hue="sky"
        title="Spam this month"
        control={
          <>
            {held.data != null ? <Badge tone={held.data ? "amber" : "gray"}>{held.data}</Badge> : null}
            <button type="button" className={GHOST_SM} onClick={onReview}>
              <Ic n="inbox" s={12} />
              View spam
            </button>
          </>
        }
      />
    </div>
  );
}

const KEEP = [
  { value: "30", label: "30 days" },
  { value: "365", label: "1 year" },
  { value: "1095", label: "3 years" },
  { value: "forever", label: "Indefinitely" },
];

function AnswersPart({ sb, session, form, apply, formId, subs, name }: Props) {
  const days = form.keep?.days ?? null;
  // Moved here from Share (docs/form-ui-plan.md step 3): ?email= and the rest fill those questions.
  const fill = allFields(form).filter((f) => f.type !== "hidden" && f.type !== "heading" && f.type !== "paragraph");
  const prefillOn = fill.length > 0 && fill.every((f) => f.prefill);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"export" | "clear" | null>(null);
  const note = useNote();
  const download = async () => {
    setError("");
    setBusy("export");
    try {
      const res = await fetch(`/api/forms/${formId}/export?filters=${encodeURIComponent("{}")}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!res.ok) throw new UserError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "The export couldn't be completed.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "answers.csv";
      a.click();
      note.show("Export started. Your download will begin shortly.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const clear = async () => {
    const typed = await askText(`Delete all ${subs.toLocaleString("en-US")} ${subs === 1 ? "submission" : "submissions"}`, { body: "This can't be undone. Enter the form name to confirm.", placeholder: name, ok: "Delete all", danger: true });
    if (!typed) return;
    if (typed.trim() !== name.trim()) return setError("The name doesn't match. Nothing was deleted.");
    setError("");
    setBusy("clear");
    try {
      must(await sb.rpc("form_submissions_clear", { p_form: formId }));
      note.show("All submissions deleted");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <ErrorNote message={error} />
      <div className={CARD}>
        <Row icon="link" title="Prefill from URL parameters" control={<Tg label="Prefill from URL parameters" on={prefillOn} onChange={(v) => apply(fill.map((f): Op => ({ op: "update_field", id: f.id, patch: { prefill: v || undefined } })), v ? "Fields are prefilled from the URL" : "Fields start empty")} />}>
          {prefillOn ? (
            <p className="m-0 text-[13px] text-body">
              Add <code className="rounded-sm bg-paper-deep px-[5px] py-[2px] font-mono text-[12px] [overflow-wrap:anywhere]">?email=maya@example.com</code> to the URL
            </p>
          ) : null}
        </Row>
        <Row icon="mail" title="Save and continue later" note="Respondents to multi-page forms can receive a link by email, valid for 30 days" control={<Tg label="Save and continue later" on={!!form.resume} onChange={(v) => apply({ op: "set_kind", resume: v })} />} />
        <Row icon="clock" title="Data retention" note="Older submissions are deleted automatically" control={<Seg label="Data retention" value={String(days ?? "forever")} onChange={(v) => apply({ op: "set_keep", keep: { days: v === "forever" ? null : Number(v) } })} options={KEEP} />} />
        <Row
          icon="down"
          title="Export all submissions"
          control={
            <button type="button" className={GHOST_SM} disabled={busy === "export"} onClick={() => void download()}>
              {busy === "export" ? <Spinner size={12} /> : <Ic n="down" />}
              Download
            </button>
          }
        />
        <Row
          icon="trash"
          hue="rose"
          title="Delete all submissions"
          note="This action can't be undone"
          control={
            <button type="button" className={GHOST_SM_RED} disabled={busy === "clear" || !subs} onClick={() => void clear()}>
              {busy === "clear" ? <Spinner size={12} /> : <Ic n="trash" />}
              Delete all
            </button>
          }
        />
      </div>
      {note.node}
    </>
  );
}

// Measure your ads ---------------------------------------------------------------------------------------------------

/** An id typed in full before it's kept: kept when it's right (or emptied), with one short line when it isn't. */
function IdInput({ label, value, placeholder, ok, onSave, width = "w-[190px]" }: { label: string; value: string; placeholder: string; ok: (v: string) => boolean; onSave: (v: string) => void; width?: string }) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const v = text.trim();
  const wrong = !!v && !ok(v);
  const save = () => {
    if (!wrong && v !== value) onSave(v);
  };
  return (
    <div className="flex min-w-0 flex-col items-start gap-[4px]">
      <input
        className={`${IN_FIT} ${width} max-w-full font-mono text-[13px]`}
        aria-label={label}
        aria-invalid={wrong || undefined}
        spellCheck={false}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
      />
      {wrong ? <span className="text-[12px] text-warning">Like {placeholder}</span> : null}
    </div>
  );
}

const GA4 = /^G-[A-Z0-9]{4,16}$/;
const PIXEL = /^\d{6,20}$/;
const AW = /^AW-\d{6,14}$/;
const LABEL = /^[A-Za-z0-9_-]{4,40}$/;

type AdsAccount = { customer: string; login: string; name: string };

/** The Google Ads tag's ID and label: kept once both are right, taken off once both are empty. */
function AdsTag({ value, onSave }: { value: Track["ads"]; onSave: (v: Track["ads"]) => void }) {
  const [id, setId] = useState(value?.id ?? "");
  const [label, setLabel] = useState(value?.label ?? "");
  const keep = (i: string, l: string) => {
    setId(i);
    setLabel(l);
    if (AW.test(i) && LABEL.test(l)) onSave({ id: i, label: l });
    else if (!i && !l && value) onSave(undefined);
  };
  return (
    <div className="flex min-w-0 flex-wrap gap-[8px]">
      <IdInput label="Google Ads conversion ID" value={id} placeholder="AW-123456789" width="w-[150px]" ok={(v) => AW.test(v)} onSave={(v) => keep(v, label)} />
      <IdInput label="Google Ads conversion label" value={label} placeholder="AbC-D_efG" width="w-[150px]" ok={(v) => LABEL.test(v)} onSave={(v) => keep(id, v)} />
    </div>
  );
}

/** The team's own tags get the form's views, starts and answers, after consent. */
function AdsPart({ sb, session, ws, form, apply, navigate }: Props) {
  const t: Track = form.track ?? {};
  const set = (patch: Partial<Record<keyof Track, unknown>>) => {
    const next: Record<string, unknown> = { ...t };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === "" || v === false) delete next[k];
      else next[k] = v;
    }
    apply({ op: "set_track", track: cleanTrack(next) ?? {} });
  };
  const tools = useLoad(async () => must(await sb.from("sources").select("kind").eq("workspace_id", ws.id).in("kind", ["meta_ads", "google_ads"]).neq("status", "disconnected")) as { kind: string }[], ws.id);
  const has = (k: string) => (tools.data ?? []).some((x) => x.kind === k);
  const connect = (k: string) => navigate("settings", "sources", `connect=${k}`);
  const [accounts, setAccounts] = useState<AdsAccount[] | null>(null);
  const [actions, setActions] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loadAccounts = async () => {
    setError("");
    setLoading(true);
    try {
      setAccounts((await postJson<{ accounts: AdsAccount[] }>(session, "/api/forms/ads-actions", { workspaceId: ws.id })).accounts);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  const loadActions = async (a: AdsAccount) => {
    setError("");
    setActions(null);
    try {
      setActions((await postJson<{ actions: { id: string; name: string }[] }>(session, "/api/forms/ads-actions", { workspaceId: ws.id, customer: a.customer, login: a.login })).actions);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const up = t.upload;
  const [account, setAccount] = useState<AdsAccount | null>(null);
  const picked = account ?? (up ? { customer: up.customer, login: up.login ?? up.customer, name: up.customer } : null);
  const hasAny = !!(t.ga4 || t.pixel || t.ads || up);
  const [codes, setCodes] = useState(hasAny);
  const codesId = useId();
  return (
    <>
      <ErrorNote message={error} />
      <ErrorNote message={tools.error} onRetry={tools.reload} />
      <div className={CARD}>
        <Row
          icon="chart"
          hue="rose"
          title="Tracking codes"
          control={
            <button type="button" className={GHOST_SM} aria-expanded={codes} aria-controls={codesId} onClick={() => setCodes(!codes)}>
              <Ic n={codes ? "x" : "plus"} s={12} />
              {codes ? "Close" : hasAny ? "Edit codes" : "Add codes"}
            </button>
          }
        >
          {codes ? (
            <div id={codesId} className="flex min-w-0 flex-col gap-[18px]">
              <Code logo={<BrandLogo domain="analytics.google.com" name="Google Analytics" size={18} />} title="Google Analytics" where="Admin, then Data streams">
                <IdInput label="Google Analytics 4 measurement ID" value={t.ga4 ?? ""} placeholder="G-ABC123DEF4" ok={(v) => GA4.test(v)} onSave={(v) => set({ ga4: v })} />
              </Code>
              <Code logo={<BrandLogo domain="meta.com" name="Meta" size={18} />} title="Meta Pixel" where="Events Manager, then Data sources">
                <IdInput label="Meta Pixel ID" value={t.pixel ?? ""} placeholder="123456789012345" ok={(v) => PIXEL.test(v)} onSave={(v) => set({ pixel: v, ...(v ? {} : { meta: undefined }) })} />
              </Code>
              {t.pixel ? (
                <Sub
                  title="Server-side tracking"
                  note="Conversions API"
                  control={
                    has("meta_ads") ? (
                      <Tg label="Conversions API" on={!!t.meta} onChange={(on) => set({ meta: on || undefined })} />
                    ) : (
                      <button type="button" className={GHOST_SM} onClick={() => connect("meta_ads")}>
                        <BrandLogo domain="meta.com" name="Meta" size={14} />
                        Connect
                      </button>
                    )
                  }
                />
              ) : null}
              <Code logo={<BrandLogo domain="ads.google.com" name="Google Ads" size={18} />} title="Google Ads" where="Goals, then Conversions">
                <AdsTag value={t.ads} onSave={(ads) => set({ ads })} />
              </Code>
              <Sub
                title="Google Ads offline conversions"
                note="Offline conversions"
                control={
                  has("google_ads") ? (
                    <span className="inline-flex shrink-0 items-center gap-[8px]">
                      {loading ? <Spinner size={12} className="text-muted" /> : null}
                      <Tg
                        label="Offline conversions"
                        on={!!up}
                        disabled={loading}
                        onChange={(on) => {
                          if (!on) {
                            set({ upload: undefined });
                            setAccount(null);
                            setActions(null);
                          } else void loadAccounts();
                        }}
                      />
                    </span>
                  ) : (
                    <button type="button" className={GHOST_SM} onClick={() => connect("google_ads")}>
                      <BrandLogo domain="ads.google.com" name="Google Ads" size={14} />
                      Connect
                    </button>
                  )
                }
              />
              {has("google_ads") && (accounts || up) ? (
                <Line name="Account and action">
                  <div className="flex min-w-0 flex-wrap gap-[8px]">
                    <Select
                      ariaLabel="Google Ads account"
                      placeholder="Account"
                      value={picked?.customer ?? ""}
                      options={(accounts ?? (picked ? [picked] : [])).map((a) => ({ value: a.customer, label: a.name }))}
                      onChange={(c) => {
                        const a = (accounts ?? []).find((x) => x.customer === c);
                        if (!a) return;
                        setAccount(a);
                        void loadActions(a);
                      }}
                    />
                    <Select
                      ariaLabel="Conversion action"
                      placeholder="Conversion action"
                      value={up && picked?.customer === up.customer ? up.action : ""}
                      options={(actions ?? (up ? [{ id: up.action, name: up.name ?? up.action }] : [])).map((a) => ({ value: a.id, label: a.name }))}
                      onChange={(id) => {
                        const act = (actions ?? []).find((x) => x.id === id);
                        if (picked && act) set({ upload: { customer: picked.customer, login: picked.login, action: act.id, name: act.name } });
                      }}
                    />
                  </div>
                </Line>
              ) : null}
            </div>
          ) : null}
        </Row>
        <Row icon="code" hue="rose" title="Google Tag Manager" control={<Tg label="Google Tag Manager" on={!!t.gtm} onChange={(on) => set({ gtm: on || undefined })} />} />
      </div>
    </>
  );
}

/** One tool's code: where to find it, and the box for it. */
function Code({ logo, title, where, children }: { logo: React.ReactNode; title: string; where: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-[6px]">
      <span className="inline-flex items-center gap-[8px] font-medium text-ink">
        {logo}
        {title}
      </span>
      {children}
      <span className="text-[13px] text-muted">{where}</span>
    </div>
  );
}
