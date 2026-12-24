"use client";

// Settings (docs/forms-guided.md): one page that scrolls, in the order people think about it, with a row of icons at
// the top that jumps to each part. Open and close, After someone sends, Send answers to your tools (Sync.tsx's
// SyncGroup, for a form with a page), Keep junk out, Permission to email, Measure your ads, Your answers. Each row says
// what it's for, and its options open under it once it's on. Every change is an op on the draft, so it saves, undoes
// and publishes like the rest of the form.

import { useEffect, useId, useRef, useState } from "react";
import { DEFAULT_NOTIFY, DEFAULT_REPLY, merge } from "@/lib/forms/notify";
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
import { Tip } from "./tips";
import { UserError } from "@/lib/errors";

export type SetupSub = "open" | "after" | "tools" | "junk" | "consent" | "ads" | "answers";

type Props = ViewProps & {
  form: Form;
  apply: (ops: Op | Op[], words?: string) => boolean;
  /** The part to open on. */
  sub: SetupSub;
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

type Part = { key: SetupSub; icon: string; hue: Hue; short: string; title: string; tip: string };
const PARTS: Part[] = [
  { key: "open", icon: "clock", hue: "amber", short: "Open and close", title: "Open and close", tip: "Decide when the form takes answers. Leave it all off to keep the form open." },
  { key: "after", icon: "mail", hue: "pink", short: "After sending", title: "After someone sends", tip: "What happens the moment an answer comes in." },
  { key: "tools", icon: "sync", hue: "teal", short: "Your tools", title: "Send answers to your tools", tip: "Each answer can also go to the tools where you already work. This was the Sync tab." },
  { key: "junk", icon: "shield", hue: "sky", short: "Junk", title: "Keep junk out", tip: "The usual choices are on already. Come back here if fake answers get through." },
  { key: "consent", icon: "box", hue: "sage", short: "Permission", title: "Permission to email", tip: "Some countries need a clear yes before you send news or offers. Replying to a question doesn't need one." },
  { key: "ads", icon: "chart", hue: "rose", short: "Ads", title: "Measure your ads", tip: "Tells your ad tool when an ad leads to an answer. You can skip this part if you don't run ads." },
  { key: "answers", icon: "data", hue: "gray", short: "Answers", title: "Your answers", tip: "Keep them, download them or clear them out." },
];

/** How far under the top of the page a part counts as the one being read. */
const READING_LINE = 120;
/** How long a press takes to scroll to its part, in ms. */
const SCROLL_MS = 700;
const clock = () => Date.now();
const later = () => clock() + SCROLL_MS;

export function Setup(p: Props) {
  const parts = PARTS.filter((x) => x.key !== "tools" || p.tools);
  const [at, setAt] = useState<SetupSub>(p.sub);
  const box = useRef<HTMLDivElement>(null);
  // While a press is scrolling to its part, the parts it passes don't light up.
  const going = useRef(0);
  const jump = (key: SetupSub, smooth: boolean) => {
    setAt(key);
    going.current = later();
    const part = box.current?.querySelector(`[data-part="${key}"]`);
    part?.scrollIntoView({ block: "start", behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  };
  const first = useRef(p.sub);
  useEffect(() => {
    if (first.current === "open") return;
    box.current?.querySelector(`[data-part="${first.current}"]`)?.scrollIntoView({ block: "start" });
    going.current = later();
  }, []);
  const follow = () => {
    const el = box.current;
    if (!el || clock() < going.current) return;
    const top = el.getBoundingClientRect().top + READING_LINE;
    const seen = [...el.querySelectorAll<HTMLElement>("[data-part]")].filter((x) => x.getBoundingClientRect().top <= top).at(-1);
    const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    setAt(end ? parts.at(-1)!.key : ((seen?.dataset.part as SetupSub | undefined) ?? parts[0]!.key));
  };
  const bodies: Record<SetupSub, React.ReactNode> = {
    open: <OpenPart {...p} />,
    after: <AfterPart {...p} />,
    tools: p.tools,
    junk: <JunkPart {...p} />,
    consent: <ConsentPart {...p} />,
    ads: <AdsPart {...p} />,
    answers: <AnswersPart {...p} />,
  };
  return (
    <div ref={box} onScroll={follow} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <nav aria-label="Parts of Settings" className="sticky top-0 z-10 border-b border-line bg-card px-[16px]">
        <div className="mx-auto flex max-w-[760px] gap-[2px] overflow-x-auto py-[8px] [scrollbar-width:none]">
          {parts.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-current={at === x.key ? "true" : undefined}
              onClick={(e) => jump(x.key, e.detail > 0)}
              className={`press inline-flex h-[32px] shrink-0 items-center gap-[7px] rounded-sm px-[8px] text-[13px] whitespace-nowrap transition-colors duration-[150ms] ${at === x.key ? "bg-paper-deep font-medium text-ink" : "text-muted hover:bg-paper hover:text-ink"}`}
            >
              <HueTile hue={x.hue} size={20}>
                <Ic n={x.icon} />
              </HueTile>
              {x.short}
            </button>
          ))}
        </div>
      </nav>
      <div className="mx-auto flex max-w-[792px] flex-col gap-[40px] px-[16px] pt-[24px] pb-[64px]">
        {parts.map((x) => (
          <section key={x.key} data-part={x.key} aria-label={x.title} className="flex min-w-0 scroll-mt-[64px] flex-col gap-[14px]">
            <div>
              <h2 className="m-0 text-[18px] font-bold tracking-[-0.018em] text-ink">{x.title}</h2>
              <Tip className="mt-[2px]">{x.tip}</Tip>
            </div>
            {bodies[x.key]}
          </section>
        ))}
      </div>
    </div>
  );
}

/** One setting: its icon, what it's called, what it's for and its control; its options open under it. */
function Row({ icon, hue, logo, title, tip, state, control, children, tag }: { icon?: string; hue?: Hue; logo?: React.ReactNode; title: string; tip: string; /** What's true now, kept even with the explanations hidden. */ state?: React.ReactNode; control?: React.ReactNode; children?: React.ReactNode; tag?: React.ReactNode }) {
  return (
    <div className="border-t border-line px-[16px] py-[14px] first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[10px]">
        {logo ? <span className="inline-flex size-[28px] shrink-0 items-center justify-center">{logo}</span> : <HueTile hue={hue ?? "gray"} size={28}><Ic n={icon ?? "gear"} /></HueTile>}
        <span className="flex min-w-[200px] flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-[8px] font-medium text-ink">
            {title}
            {tag}
          </span>
          <Tip>{tip}</Tip>
          {state ? <span className="text-[13px] text-muted">{state}</span> : null}
        </span>
        {control ? <span className="flex max-w-full min-w-0 flex-wrap items-center gap-[8px]">{control}</span> : null}
      </div>
      {children ? <div className="anim-rise-sm mt-[14px] flex min-w-0 flex-col gap-[14px] pl-[42px] max-[640px]:pl-0">{children}</div> : null}
    </div>
  );
}

/** A labelled field under a row, with a line about what to put in it. */
function Line({ name, tip, children }: { name: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[6px]">
      <FieldName>{name}</FieldName>
      {children}
      {tip ? <Tip>{tip}</Tip> : null}
    </div>
  );
}

/** A switch under a row that's on. */
function Sub({ title, tip, control }: { title: string; tip: string; control: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[8px]">
      <span className="flex min-w-[180px] flex-1 flex-col">
        <span className="font-medium text-ink">{title}</span>
        <Tip>{tip}</Tip>
      </span>
      {control}
    </div>
  );
}

const EMAIL = /^[^\s@<>()",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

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
  const when = (k: "opens" | "closes", title: string, tip: string) => {
    const v = a[k];
    const parts = localParts(v);
    const start = k === "closes" && a.opens ? new Date(Date.parse(a.opens) + 7 * DAY_MS) : new Date(now + DAY_MS);
    return (
      <Row icon="cal" hue="amber" title={title} tip={tip} control={<Tg label={title} on={!!v} onChange={(on) => apply({ op: "set_access", access: { [k]: on ? toIso(localParts(start.toISOString()).day, "09:00") : null } })} />}>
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
        title="Pause the form"
        tip="Stops new answers for now. Your link keeps working and shows the closed message."
        tag={shut ? <Badge tone="amber">Closed now</Badge> : null}
        state={paused == null ? "You can pause it once it's live" : undefined}
        control={<Tg label="Pause the form" on={!!paused} disabled={paused == null || !onStatus} onChange={(on) => onStatus?.(on ? "paused" : "live")} />}
      />
      {when("opens", "Open on a date", "Share the link early. The form starts taking answers at the time you pick.")}
      {when("closes", "Close on a date", "For sign-ups with a deadline. The form closes itself.")}
      <Row icon="user" hue="amber" title="Close after a number of answers" tip="For limited places, like a dinner with 40 seats." control={<Tg label="Close after a number of answers" on={!!a.limit} onChange={(on) => apply({ op: "set_access", access: { limit: on ? 100 : null } })} />}>
        {a.limit ? (
          <label className="flex flex-wrap items-center gap-[8px] text-[13px] text-body">
            Close after
            <input
              className={`${IN_FIT} w-[90px] tabular-nums`}
              inputMode="numeric"
              aria-label="Number of answers"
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
        <Row icon="msg" hue="amber" title="Closed message" tip="What visitors read while the form is closed.">
          <textarea className={AREA} rows={2} maxLength={500} aria-label="Closed message" placeholder={CLOSED} value={a.message ?? ""} onChange={(e) => apply({ op: "set_access", access: { message: e.target.value || null } })} />
        </Row>
      ) : null}
    </div>
  );
}

function AfterPart(p: Props) {
  return (
    <div className={CARD}>
      <TeamRow {...p} />
      <ReplyRow {...p} />
      <SlackRow {...p} />
    </div>
  );
}

function TeamRow({ form, apply }: Props) {
  const n = { ...DEFAULT_NOTIFY, ...form.notify };
  const [add, setAdd] = useState("");
  const [bad, setBad] = useState("");
  const set = (x: Partial<typeof n>, words?: string) => apply({ op: "set_notify", notify: x }, words);
  const take = () => {
    const v = add.trim().toLowerCase();
    if (!v) return;
    if (!EMAIL.test(v)) return setBad("That isn't an email address");
    if (!n.to.includes(v)) set({ to: [...n.to, v].slice(0, 10) });
    setAdd("");
  };
  return (
    <Row
      icon="bell"
      hue="pink"
      title="Email your team"
      tip="Sends each answer to the people who should reply, so nobody has to keep checking here."
      tag={n.on ? null : <Badge tone="green">Good first step</Badge>}
      control={<Tg label="Email your team" on={n.on} onChange={(v) => set({ on: v })} />}
    >
      {n.on ? (
        <>
          <Line name="Send to" tip="Type an address and press Enter. You can add up to ten.">
            <div className="flex flex-wrap items-center gap-[6px]">
              {n.to.map((e) => (
                <span key={e} className="inline-flex min-h-[26px] max-w-full items-center gap-[4px] rounded-sm bg-paper-deep pr-[4px] pl-[10px] text-[13px] [overflow-wrap:anywhere]">
                  {e}
                  <button type="button" aria-label={`Remove ${e}`} onClick={() => set({ to: n.to.filter((x) => x !== e) })} className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-muted hover:bg-card hover:text-ink">
                    <Ic n="x" s={11} />
                  </button>
                </span>
              ))}
              <input className={`${IN_FIT} w-[220px]`} placeholder="Add an email" aria-label="Add an email" value={add} onChange={(e) => (setAdd(e.target.value), setBad(""))} onBlur={take} onKeyDown={(e) => e.key === "Enter" && take()} />
            </div>
            {bad ? <span className="text-[12px] text-warning">{bad}</span> : null}
          </Line>
          <Line name="Subject">
            <input className={IN} aria-label="Subject" value={n.subject} onChange={(e) => set({ subject: e.target.value })} />
            <Tags tags={["form", "name", "email", "company"]} onTag={(t) => set({ subject: `${n.subject} {{${t}}}`.trim() })} />
          </Line>
          <Sub title="Include every answer" tip="Turn it off to send only who it's from, which is safer for private details." control={<Tg label="Include every answer" on={n.answers} onChange={(v) => set({ answers: v })} />} />
        </>
      ) : null}
    </Row>
  );
}

function SlackRow({ form, apply, routing }: Props) {
  const n = { ...DEFAULT_NOTIFY, ...form.notify };
  return (
    <Row
      logo={<BrandLogo domain="slack.com" name="Slack" size={22} />}
      title="Post in Slack"
      tip={routing ? "Routing posts new leads in its channel already, with who took them." : "Puts each answer in your Routing channel, so the first person free can take it."}
      control={routing ? <Badge>Routing posts here</Badge> : <Tg label="Post in Slack" on={n.slack} onChange={(v) => apply({ op: "set_notify", notify: { slack: v } })} />}
    />
  );
}

function Tags({ tags, onTag }: { tags: string[]; onTag: (t: string) => void }) {
  return (
    <div className="flex flex-wrap gap-[4px]">
      {tags.map((t) => (
        <button key={t} type="button" onClick={() => onTag(t)} className="h-[22px] rounded-sm border border-line px-[8px] font-mono text-[12px] text-body hover:border-line-strong">
          {t.split("|")[0]}
        </button>
      ))}
    </div>
  );
}

const SAMPLE = { first_name: "Maya", name: "Maya Chen", email: "maya@company.com", company: "Linear", form: "" };

function ReplyRow({ form, apply, ws }: Props) {
  const r = { ...DEFAULT_REPLY, ...form.reply };
  const set = (x: Partial<typeof r>) => apply({ op: "set_reply", reply: x });
  return (
    <Row
      icon="reply"
      hue="pink"
      title="Thank-you email"
      tip="A short email to the person who filled in the form. It tells them it worked and when to expect you."
      control={<Tg label="Thank-you email" on={r.on} onChange={(v) => set({ on: v, ...(v && !form.reply?.body ? { body: r.body } : {}) })} />}
    >
      {r.on ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-[16px] max-[860px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-[14px]">
            <Line name="From" tip="Their owner is the teammate Routing picked for them.">
              <div className="flex">
                <Seg label="From" value={r.from} onChange={(v) => set({ from: v })} options={[{ value: "owner", label: "Their owner" }, { value: "team", label: ws.name }]} />
              </div>
            </Line>
            <Line name="Subject">
              <input className={IN} aria-label="Subject" value={r.subject} onChange={(e) => set({ subject: e.target.value })} />
            </Line>
            <Line name="Message" tip="Words in {{braces}} turn into that person's own details. The word after the line is used when it's missing.">
              <textarea className={AREA} rows={7} aria-label="Message" value={r.body} onChange={(e) => set({ body: e.target.value })} />
              <Tags tags={["first_name|there", "company|your team"]} onTag={(t) => set({ body: `${r.body} {{${t}}}` })} />
            </Line>
            <Sub title="Only to work emails" tip="Skips people who left a Gmail or other free address." control={<Tg label="Only to work emails" on={r.workOnly} onChange={(v) => set({ workOnly: v })} />} />
          </div>
          <ReplyPreview from={r.from === "owner" ? "their owner" : ws.name} subject={merge(r.subject, SAMPLE)} body={merge(r.body, SAMPLE)} team={ws.name} />
        </div>
      ) : null}
    </Row>
  );
}

/** The email as the sample person gets it. */
function ReplyPreview({ from, subject, body, team }: { from: string; subject: string; body: string; team: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-[6px]">
      <span className="inline-flex items-center gap-[6px] text-[13px] font-medium text-ink">
        <Ic n="eye" className="text-muted" />
        What Maya gets
      </span>
      <div aria-label="Email preview" className="keep-light rounded-[10px] bg-paper-deep p-[14px] text-ink shadow-rest">
        <div className="mb-[10px] text-[12px] text-muted [overflow-wrap:anywhere]">
          {`From ${from}`}
          <br />
          {subject}
        </div>
        <div className="rounded-[10px] bg-card px-[20px] py-[18px] text-[14px] leading-[1.55] [overflow-wrap:anywhere]">
          <div className="mb-[14px] flex items-center gap-[8px] border-b border-line pb-[12px] font-bold">
            <i className="size-[14px] rounded-full bg-ink" />
            {team}
          </div>
          {body
            .split(/\n{2,}/)
            .filter((x) => x.trim())
            .map((para, i) => (
              <p key={i} className="mt-0 mb-[10px] whitespace-pre-line">
                {para}
              </p>
            ))}
        </div>
      </div>
    </div>
  );
}

const ASKED = {
  by_region: "Only visitors in the EU and the UK see it, where the rules are strictest.",
  always: "Every visitor sees it. The safest choice.",
  off: "Nobody sees it. These people get your replies, and stay off your newsletter.",
};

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
          title="Show a checkbox"
          tip={ASKED[show]}
          control={<Seg label="Show a checkbox" value={show} onChange={(v) => apply({ op: "set_consent", mode: v })} options={[{ value: "by_region", label: "EU and UK" }, { value: "always", label: "Everyone" }, { value: "off", label: "Off" }]} />}
        >
          {off ? null : (
            <>
              <Line name="Checkbox text" tip="Say what you'll send. People tick more often when they know.">
                <textarea className={AREA} rows={2} aria-label="Checkbox text" value={c.label} onChange={(e) => apply({ op: "set_consent", label: e.target.value })} onBlur={(e) => !e.target.value.trim() && apply({ op: "set_consent", label: DEFAULT_CONSENT })} />
              </Line>
              <Sub title="Required to send the form" tip="Best left off, so people who only have a question can still reach you." control={<Tg label="Required to send the form" on={!!c.required} onChange={(v) => apply({ op: "set_consent", required: v })} />} />
            </>
          )}
        </Row>
        <Row icon="mail" hue="sage" title="Confirm by email" tip="They click a link in an email before you can send news. It keeps mistyped addresses off your list." control={<Tg label="Confirm by email" on={!!c.confirm} disabled={off} onChange={(v) => apply({ op: "set_consent", confirm: v })} />} />
      </div>
      {off ? (
        <Box tone="warn" title="No one is asked">
          <span className="text-body">Leads get your sales emails but not marketing emails</span>
        </Box>
      ) : null}
    </>
  );
}

const BOT = {
  off: "Nobody is checked. Fine for a private link.",
  auto: "Only people who look like a bot are asked to prove they aren't. Most visitors never see it.",
  always: "Everyone does a quick check first. Use it during a spam attack.",
};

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
      <Row icon="shield" hue="sky" title="Bot check" tip={BOT[bot]} control={<Seg label="Bot check" value={bot} onChange={(v) => apply({ op: "set_spam", turnstile: v !== "off", bot: v === "always" ? "always" : "auto" })} options={[{ value: "off", label: "Off" }, { value: "auto", label: "When unsure" }, { value: "always", label: "Always" }]} />} />
      <Row icon="mail" hue="sky" title="Temporary addresses" tip="Inboxes that vanish after ten minutes. Refuse asks the person for one they'll keep." control={<Seg label="Temporary addresses" value={s.throwaway === "hold" ? "hold" : "refuse"} onChange={(v) => apply({ op: "set_spam", throwaway: v })} options={[{ value: "refuse", label: "Refuse" }, { value: "hold", label: "Send to Spam" }]} />} />
      <Row icon="user" hue="sky" title="Gmail and other free addresses" tip="Ask for a work email only when you sell to companies. Private guests mostly use these." control={<Seg label="Gmail and other free addresses" value={s.blockFree ? "refuse" : "allow"} onChange={(v) => apply({ op: "set_spam", blockFree: v === "refuse" })} options={[{ value: "allow", label: "Allow" }, { value: "refuse", label: "Ask for a work email" }]} />} />
      <Row icon="clock" hue="sky" title="Filled in too fast" tip="Answers finished faster than a person can type go to Spam." control={<Seg label="Filled in too fast" value={speed} onChange={(v) => apply({ op: "set_spam", minSeconds: Number(v) })} options={[{ value: "0", label: "Off" }, { value: "3", label: "Under 3 s" }, { value: "5", label: "Under 5 s" }]} />} />
      <Row
        icon="warn"
        hue="sky"
        title="Most answers in an hour"
        tip="A ceiling that stops a flood. Leave it empty for no limit."
        control={
          <input
            className={`${IN_FIT} w-[84px]`}
            inputMode="numeric"
            aria-label="Most answers in an hour"
            placeholder="Any"
            value={s.perHour ?? ""}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
              apply({ op: "set_spam", perHour: Number.isFinite(n) && n > 0 ? Math.min(n, 10000) : null });
            }}
          />
        }
      />
      <Row icon="globe" hue="sky" title="Only from these sites" tip="Stops someone else from putting your form on their site. Leave it empty to allow any site." state={sites.length ? "The link page always works. Answers from other sites go to Spam." : undefined}>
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
            aria-label="Add a site"
            value={site}
            onChange={(e) => (setSite(e.target.value), setBad(""))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const v = site.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
              if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v)) return setBad("Type a site like acme.com");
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
        tip="Look through it now and then. A real answer can be moved back."
        control={
          <>
            {held.data != null ? <Badge tone={held.data ? "amber" : "gray"}>{held.data}</Badge> : null}
            <button type="button" className={GHOST_SM} onClick={onReview}>
              <Ic n="inbox" s={12} />
              Open Spam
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
  { value: "forever", label: "Forever" },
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
      if (!res.ok) throw new UserError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "The export didn't finish.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "answers.csv";
      a.click();
      note.show("Export started. It downloads in a moment.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const clear = async () => {
    const typed = await askText(`Delete every answer. All ${subs.toLocaleString("en-US")} go for good. Type the form's name to go ahead.`, { placeholder: name, ok: "Delete all" });
    if (!typed) return;
    if (typed.trim() !== name.trim()) return setError("The name didn't match, so nothing was deleted.");
    setError("");
    setBusy("clear");
    try {
      must(await sb.rpc("form_submissions_clear", { p_form: formId }));
      note.show("Every answer deleted");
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
        <Row icon="link" title="Fill in answers from the link" tip="Add what you already know to the link, so people skip typing it." control={<Tg label="Fill in answers from the link" on={prefillOn} onChange={(v) => apply(fill.map((f): Op => ({ op: "update_field", id: f.id, patch: { prefill: v || undefined } })), v ? "Questions fill in from the link" : "Questions start empty")} />}>
          {prefillOn ? (
            <p className="m-0 text-[13px] text-body">
              Ending a link in <code className="rounded-sm bg-paper-deep px-[5px] py-[2px] font-mono text-[12px] [overflow-wrap:anywhere]">?email=maya@example.com</code> fills in Email for her.
            </p>
          ) : null}
        </Row>
        <Row icon="mail" title="Save and finish later" tip="On a form with two pages or more, people can email themselves a link and come back where they stopped. The link works for 30 days." control={<Tg label="Save and finish later" on={!!form.resume} onChange={(v) => apply({ op: "set_kind", resume: v }, v ? "People can finish later" : "People finish in one go")} />} />
        <Row icon="clock" title="How long to keep answers" tip="After this, old answers are deleted for good. Pick a limit if your privacy page promises one." control={<Seg label="How long to keep answers" value={String(days ?? "forever")} onChange={(v) => apply({ op: "set_keep", keep: { days: v === "forever" ? null : Number(v) } })} options={KEEP} />} />
        <Row
          icon="down"
          title="Download everything"
          tip="A spreadsheet with every answer."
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
          title="Delete every answer"
          tip="Clears the form's answers and keeps the form. This can't be undone."
          state={`${subs.toLocaleString("en-US")} ${subs === 1 ? "answer" : "answers"}`}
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
          title="Ad and visitor codes"
          tip="Paste the code from each tool you use. Each one says where to find it."
          control={
            <button type="button" className={GHOST_SM} aria-expanded={codes} aria-controls={codesId} onClick={() => setCodes(!codes)}>
              <Ic n={codes ? "x" : "plus"} s={12} />
              {codes ? "Close" : hasAny ? "Change codes" : "Add codes"}
            </button>
          }
        >
          {codes ? (
            <div id={codesId} className="flex min-w-0 flex-col gap-[18px]">
              <Code logo={<BrandLogo domain="analytics.google.com" name="Google Analytics" size={18} />} title="Google Analytics" where="In Google Analytics, open Admin, then Data streams, then your website.">
                <IdInput label="Google Analytics 4 measurement ID" value={t.ga4 ?? ""} placeholder="G-ABC123DEF4" ok={(v) => GA4.test(v)} onSave={(v) => set({ ga4: v })} />
              </Code>
              <Code logo={<BrandLogo domain="meta.com" name="Meta" size={18} />} title="Meta Pixel, for Facebook and Instagram ads" where="In Meta Events Manager, open Data sources, then your pixel.">
                <IdInput label="Meta Pixel ID" value={t.pixel ?? ""} placeholder="123456789012345" ok={(v) => PIXEL.test(v)} onSave={(v) => set({ pixel: v, ...(v ? {} : { meta: undefined }) })} />
              </Code>
              {t.pixel ? (
                <Sub
                  title="Also send from our server"
                  tip={has("meta_ads") ? "Meta calls this the Conversions API. It counts answers that ad blockers hide." : "Meta calls this the Conversions API. Connect Meta first."}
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
              <Code logo={<BrandLogo domain="ads.google.com" name="Google Ads" size={18} />} title="Google Ads" where="In Google Ads, open Goals, then Conversions, then your conversion's tag. It has an ID and a label.">
                <AdsTag value={t.ads} onSave={(ads) => set({ ads })} />
              </Code>
              <Sub
                title="Send answers back to Google Ads"
                tip={has("google_ads") ? "Google calls these offline conversions. It learns which clicks turned into answers." : "Google calls these offline conversions. Connect Google Ads first."}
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
                <Line name="Account and action" tip="Pick the ad account, then the conversion each answer counts as.">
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
        <Row icon="code" hue="rose" title="Google Tag Manager" tip="For a site that has it already. Turn this on and it hears about each answer." control={<Tg label="Google Tag Manager" on={!!t.gtm} onChange={(on) => set({ gtm: on || undefined })} />} />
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
      <Tip>{where}</Tip>
    </div>
  );
}
