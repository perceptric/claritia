"use client";

// Connect your app (docs/connect-your-app.md), /emails/automations/connect: the emails an app sends, ticked and made as
// drafts in the team's brand; those emails with the blanks the app fills in; the prompt for an AI coding tool, or the
// code for a developer, and the key; then each event as it first arrives, and Publish. Coming back opens on the events.

import { useMemo, useState } from "react";
import { cleanBody } from "@/lib/workflows/check";
import type { EmailDoc } from "@/lib/design/email/doc";
import { SNIPPET_LANGS, eventSnippet, type SnippetLang } from "@/lib/api/snippets";
import { expectedEvents, eventOf, NO_CONTACT, progressOf, strayEvents, type AppFlow, type EventState, type Expected, type Progress, type Seen } from "@/lib/workflows/connect/events";
import { appBody, appUrl } from "@/lib/workflows/connect/make";
import { connectPrompt, developerPack, eventCall, fixPrompt, momentOf, renamePrompt, sampleFor } from "@/lib/workflows/connect/prompt";
import { APP_EMAILS, APP_KINDS, FIRST_PICKS, ownEmail, SETUP_DONE, whenOf, type AppEmail, type AppIcon, type AppKind } from "@/lib/workflows/connect/sets";
import { fillData } from "@/lib/workflows/merge";
import { sampleData } from "@/lib/workflows/sampleData";
import { isTx } from "@/lib/workflows/tx";
import { walk } from "@/lib/workflows/tree";
import type { Body, EmailBody } from "@/lib/workflows/types";
import { ArrowDown, ArrowRight, Ban, Bell, Box, CalendarIcon, Card, Chat, Check, Clock, Code, Copy, Key, Lock, Mail, Pencil, Plug, Plus, Refresh, Send, Undo, User, Users, Warn } from "../../Icons";
import { BrandTile, useBrandLook } from "../BrandLook";
import { CopyButton } from "../CopyButton";
import { askConfirm } from "../Dialogs";
import { FieldName } from "../fieldIcons";
import { brandHtml, useTemplateBrand, type TemplateBrand } from "../emails/templates/brand";
import { useSendingDomains } from "../emails/tx/shared";
import { shownParts } from "../emails/canvas/preview";
import { ScaledMail } from "../ScaledMail";
import { CodeBox, useCopied } from "../SharePieces";
import { toast } from "../Toaster";
import { Badge, Button, Checkbox, ErrorNote, errorText, Field, Input, invalidate, Loading, must, postJson, Segmented, timeAgo, usePoll, useQuery, type Tone, type ViewProps } from "../ui";
import { Wizard } from "../Wizard";
import { EventsPicture } from "../WizardPictures";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;
const ICONS: Record<AppIcon, IconT> = { user: User, lock: Lock, users: Users, card: Card, warn: Warn, clock: Clock, bell: Bell, box: Box, send: Send, undo: Undo, calendar: CalendarIcon, refresh: Refresh, ban: Ban, mail: Mail };
const STEPS = 4;
const POLL = { every: 4000, backoff: 1.15, max: 30_000 };
const NAME_MAX = 60;
const LIST = "m-0 flex list-none flex-col divide-y divide-line rounded-xl bg-card p-0 shadow-rest";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The workflow already made for a ready-made email: its event, sent the same way (at once, or over days). */
const madeFlow = (e: AppEmail, flows: AppFlow[]) => flows.find((f) => eventOf(f.body) === e.event && isTx(f.body) === !e.series);
const emailsIn = (b: Body): EmailBody[] => {
  const out: EmailBody[] = [];
  walk(b.steps, (s) => s.kind === "email" && out.push(s.email));
  return out;
};
const ready = Object.values(APP_EMAILS).flat();
const iconOf = (f: AppFlow): IconT => ICONS[ready.find((e) => madeFlow(e, [f]))?.icon ?? "mail"];
/** An email's details as samples, for the previews. */
const samplesOf = (f: AppFlow) => sampleData(f.body, (key) => sampleFor(eventOf(f.body), key));

async function load(sb: ViewProps["sb"], ws: string): Promise<{ flows: AppFlow[]; seen: Seen[] }> {
  const [flows, seen] = await Promise.all([
    sb.from("workflows").select("id, name, status, draft").eq("workspace_id", ws).eq("draft->trigger->>kind", "event").order("created_at"),
    sb.rpc("app_events_list", { p_ws: ws }),
  ]);
  const rows = (must(flows) ?? []) as { id: string; name: string; status: AppFlow["status"]; draft: unknown }[];
  return { flows: rows.map((r) => ({ id: r.id, name: r.name, status: r.status, body: cleanBody(r.draft) })).filter((f) => eventOf(f.body)), seen: (must(seen) ?? []) as Seen[] };
}

type Props = Pick<ViewProps, "sb" | "ws" | "session" | "role" | "navigate"> & { onClose: () => void };

export function ConnectApp(p: Props) {
  const key = `connect_app:${p.ws.id}`;
  const q = useQuery(key, () => load(p.sb, p.ws.id), { staleMs: 0 });
  if (!q.data)
    return (
      <Wizard name="Connect your app" title="Emails your app sends" onClose={p.onClose} routed>
        {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : <Loading />}
      </Wizard>
    );
  return <Steps {...p} flows={q.data.flows} seen={q.data.seen} reload={q.reload} />;
}

function Steps({ flows, seen, reload, ...p }: Props & { flows: AppFlow[]; seen: Seen[]; reload: () => void | Promise<unknown> }) {
  const [first] = useState(flows.length ? STEPS : 1);
  const [step, setStep] = useState(first);
  // Kept across the steps: it's shown once.
  const [apiKey, setApiKey] = useState("");
  const brand = useTemplateBrand(p.sb, p.ws.id, p.ws.name);
  const events = useMemo(() => expectedEvents(flows), [flows]);
  const same = { name: "Connect your app", step, of: STEPS, onClose: p.onClose, routed: true, ...(step > 1 && !(step === STEPS && first === STEPS) ? { onBack: () => setStep(step - 1) } : {}) };
  if (step === 1) return <PickStep {...p} same={same} flows={flows} onDone={() => (void reload(), setStep(2))} onFail={() => void reload()} />;
  if (step === 2) return <MailStep {...p} same={same} flows={flows} brand={brand} onNext={() => setStep(3)} />;
  if (step === 3) return <CodeStep {...p} same={same} flows={flows} events={events} apiKey={apiKey} onKey={setApiKey} onNext={() => setStep(STEPS)} />;
  return <EventStep {...p} same={same} flows={flows} seen={seen} events={events} reload={reload} onGo={setStep} />;
}
type Same = { name: string; step: number; of: number; onClose: () => void; routed: boolean; onBack?: () => void };

// 1. The emails

/** What customers will find in their inbox: every email picked. */
function InboxStage({ emails }: { emails: AppEmail[] }) {
  const look = useBrandLook();
  return (
    <div className="m-auto flex w-[min(400px,86%)] flex-col gap-2">
      {emails.length ? null : <span className="block h-16 rounded-xl bg-card opacity-60 shadow-rest" />}
      {emails.map((e) => (
        <div key={e.id} className="anim-rise-sm flex min-w-0 items-start gap-3 rounded-xl bg-card px-4 py-3 shadow-rest">
          <BrandTile look={look} size={32} round />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] [overflow-wrap:anywhere] text-muted">{look.name}</span>
            <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{fillData(e.mail.subject, Object.fromEntries(e.details.map((d) => [d.key, d.sample])))}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function PickStep({ sb, ws, same, flows, onDone, onFail }: Props & { same: Same; flows: AppFlow[]; onDone: () => void; onFail: () => void }) {
  const look = useBrandLook();
  const [kind, setKind] = useState<AppKind>("Software");
  const [picks, setPicks] = useState<Record<AppKind, string[]>>(FIRST_PICKS);
  const [own, setOwn] = useState<AppEmail[]>([]);
  const [typed, setTyped] = useState("");
  const [typedUrl, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = [...APP_EMAILS[kind], ...own];
  const picked = list.filter((e) => (own.includes(e) || picks[kind].includes(e.id)) && !madeFlow(e, flows));
  const needsUrl = picked.some((e) => !e.link);
  const url = typedUrl ?? look.site;
  const groups = [...new Set(list.map((e) => e.group))];
  const flip = (e: AppEmail) => (own.includes(e) ? setOwn(own.filter((x) => x !== e)) : setPicks({ ...picks, [kind]: picks[kind].includes(e.id) ? picks[kind].filter((x) => x !== e.id) : [...picks[kind], e.id] }));

  const add = () => {
    const e = ownEmail(typed);
    if (!e) return setError("Enter a name with letters or numbers.");
    if (list.some((x) => x.event === e.event) || flows.some((f) => eventOf(f.body) === e.event)) return setError("That email is already in the list.");
    setError("");
    setOwn([...own, e]);
    setTyped("");
  };
  const create = async () => {
    const address = needsUrl ? appUrl(url) : "";
    if (needsUrl && !address) return setError("Enter your app's https:// address. The buttons in these emails open it.");
    setBusy(true);
    setError("");
    try {
      // The setup tips stop once this field says yes.
      if (picked.some((e) => e.stop) && !must(await sb.from("fields").select("key").eq("workspace_id", ws.id).eq("object", "contact").eq("key", SETUP_DONE).maybeSingle()))
        must(await sb.rpc("audience_field_save", { p_ws: ws.id, p_key: null, p_label: "Setup finished", p_type: "text", p_options: [] }));
      for (const e of picked) must(await sb.rpc("workflow_save", { p_ws: ws.id, p_id: null, p_name: e.name, p_draft: appBody(e, { name: look.name || ws.name, url: address ?? "" }), p_revision: null }));
      invalidate(`workflows_home:${ws.id}`);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
      // Some may be made: they show as made, and the rest can be tried again.
      onFail();
    }
  };

  return (
    <Wizard
      {...same}
      title="Emails your app sends"
      size="lg"
      stage={<InboxStage emails={picked.slice(0, 6)} />}
      footer={
        <>
          <Button busy={busy} disabled={!picked.length} icon={<ArrowRight size={14} />} onClick={() => void create()}>
            {picked.length ? `Create ${plural(picked.length, "draft", "drafts")}` : "Create drafts"}
          </Button>
          {flows.length ? (
            <Button variant="ghost" onClick={onDone}>
              Skip
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div>
          <Segmented<AppKind> label="Kind of app" value={kind} onChange={setKind} options={APP_KINDS.map((k) => ({ value: k, label: k }))} />
        </div>
        {groups.map((g) => (
          <div key={g} role="group" aria-label={g} className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">{g}</span>
            <ul className={LIST}>
              {list
                .filter((e) => e.group === g)
                .map((e) => {
                  const made = madeFlow(e, flows);
                  const Icon = ICONS[e.icon];
                  return (
                    <li key={e.id} className="flex">
                      <Checkbox on={!!made || own.includes(e) || picks[kind].includes(e.id)} disabled={!!made || busy} onChange={() => flip(e)} className="flex-1 items-center! px-4 py-3">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
                          <Icon size={16} className="shrink-0 text-muted" />
                          <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{e.name}</span>
                          {e.series ? <span className="text-[13px] text-muted">{`${e.series.length} emails over 2 weeks`}</span> : null}
                          {made ? <Badge>Added</Badge> : null}
                        </span>
                      </Checkbox>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <Input aria-label="Another email" data-later="" value={typed} maxLength={NAME_MAX} placeholder="Another email, such as Export ready" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          </div>
          <Button variant="ghost" className="h-9" disabled={!typed.trim()} onClick={add}>
            Add
          </Button>
        </div>
        {needsUrl ? (
          <Field label="App address">
            <Input value={url} placeholder="https://app.yourcompany.com" autoCapitalize="none" spellCheck={false} onChange={(e) => setUrl(e.target.value)} />
          </Field>
        ) : null}
      </div>
      <ErrorNote message={error} onClose={() => setError("")} className="mt-4" />
    </Wizard>
  );
}

// 2. The drafts

type Shown = "blanks" | "sample";
/** The blanks marked in the words, never inside a link or a style. */
const marked = (html: string) =>
  html.replace(/>([^<]*)</g, (_all, words: string) => `>${words.replace(/\{\{\s*event\.([A-Za-z0-9_]+)\s*(?:\|[^}]*)?\}\}/g, (_m, k: string) => `<mark style="background:color-mix(in srgb,currentColor 13%,transparent);color:inherit;border-radius:4px;padding:0 4px">${k}</mark>`)}<`);

function AppToMail({ flow, brand }: { flow: AppFlow; brand: TemplateBrand | null }) {
  const look = useBrandLook();
  const [shown, setShown] = useState<Shown>("sample");
  const [at, setAt] = useState(0);
  const mails = emailsIn(flow.body);
  const mail = mails[at] ?? mails[0];
  const samples = samplesOf(flow);
  const fill = (s: string) => (shown === "sample" ? fillData(s, samples) : s);
  const html = brand && mail?.doc ? brandHtml(mail.doc as EmailDoc, brand) : "";
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col items-center gap-3 overflow-y-auto p-4 [scrollbar-width:thin]">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Segmented<Shown> size="sm" label="Preview" value={shown} onChange={setShown} options={[{ value: "sample", label: "Sample" }, { value: "blanks", label: "Blanks" }]} />
        {mails.length > 1 ? <Segmented<string> size="sm" label="Email" value={String(at)} onChange={(v) => setAt(Number(v))} options={mails.map((_, i) => ({ value: String(i), label: `Email ${i + 1}` }))} /> : null}
      </div>
      <div className="flex w-full max-w-[420px] min-w-0 flex-col gap-2.5 rounded-xl bg-card p-4 shadow-rest">
        <span className="flex min-w-0 items-center gap-2.5 text-[13px] font-medium text-ink">
          <BrandTile look={look} size={24} />
          Sent by your app
        </span>
        <code className="font-mono text-[13px] [overflow-wrap:anywhere] text-ink">{eventOf(flow.body)}</code>
        {Object.entries(samples).map(([k, v]) => (
          <span key={k} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 text-[13px]">
            <code className="font-mono text-muted">{k}</code>
            <span className="min-w-0 [overflow-wrap:anywhere] text-ink">{v}</span>
          </span>
        ))}
      </div>
      <ArrowDown size={18} className="shrink-0 text-muted" />
      <div className="keep-light w-full max-w-[560px] shrink-0 overflow-hidden rounded-xl bg-white shadow-rest">
        <p className="m-0 border-b border-line px-4 py-3 text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{mail ? (shown === "sample" ? fill(mail.subject) : mail.subject.replace(/\{\{\s*event\.([A-Za-z0-9_]+)[^}]*\}\}/g, "[$1]")) : ""}</p>
        {html ? <ScaledMail key={`${flow.id}${at}${shown}`} title={mail?.subject ?? flow.name} html={shown === "sample" ? shownParts(fill(html), samples) : marked(html)} /> : null}
      </div>
    </div>
  );
}

const FLOW_TAG: Record<AppFlow["status"], [string, Tone]> = { draft: ["Draft", "gray"], live: ["Live", "green"], paused: ["Paused", "amber"] };

function MailStep({ navigate, same, flows, brand, onNext }: Props & { same: Same; flows: AppFlow[]; brand: TemplateBrand | null; onNext: () => void }) {
  const [sel, setSel] = useState("");
  const flow = flows.find((f) => f.id === sel) ?? flows.find((f) => f.status === "draft") ?? flows[0];
  const drafts = flows.filter((f) => f.status === "draft").length;
  return (
    <Wizard
      {...same}
      title={drafts ? `${plural(drafts, "draft", "drafts")}, in your brand` : "Your app's emails"}
      stageLive
      stage={flow ? <AppToMail key={flow.id} flow={flow} brand={brand} /> : undefined}
      footer={
        <>
          <Button icon={<ArrowRight size={14} />} onClick={onNext} disabled={!flows.length}>
            Continue
          </Button>
          {flow ? (
            <Button variant="ghost" icon={<Pencil size={14} />} onClick={() => navigate("workflows", flow.id)}>
              Edit email
            </Button>
          ) : null}
        </>
      }
    >
      {flows.length ? (
        <ul role="radiogroup" aria-label="Emails" className={`${LIST} overflow-hidden`}>
          {flows.map((f) => {
            const Icon = iconOf(f);
            const on = f === flow;
            const [word, tone] = FLOW_TAG[f.status];
            return (
              <li key={f.id}>
                <button type="button" role="radio" aria-checked={on} onClick={() => setSel(f.id)} className={`flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left focus-visible:shadow-focus ${on ? "bg-hover" : "hover:bg-paper"}`}>
                  <Icon size={16} className="shrink-0 text-muted" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{f.name}</span>
                    <code className="font-mono text-[12px] [overflow-wrap:anywhere] text-muted">{eventOf(f.body)}</code>
                  </span>
                  <Badge tone={tone}>{word}</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Loading />
      )}
    </Wizard>
  );
}

// 3. The connection

const TOOLS = ["Claude Code", "Cursor", "Lovable", "Replit", "v0"];
type Way = "prompt" | "code";
const FILES_SHOWN = 4;

/** The prompt at work: the tool lists where each event goes, and waits. */
function ChatStage({ events }: { events: Expected[] }) {
  const top = events.slice(0, FILES_SHOWN);
  const bubble = "max-w-[86%] self-end rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-[14px] text-on-brand";
  return (
    <div className="m-auto flex w-[min(420px,88%)] flex-col gap-3 rounded-2xl bg-card p-5 shadow-hover">
      <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <Chat size={14} /> Your AI tool
      </span>
      <span className={bubble}>Connect this app to Claritia, which sends its emails.</span>
      <div className="flex flex-col gap-2 rounded-2xl rounded-bl-sm bg-paper-deep px-4 py-3 text-[14px] text-ink">
        {top.map((e, i) => (
          <span key={e.event} className="anim-rise-sm flex min-w-0 flex-col" style={{ animationDelay: `${i * 90}ms` }}>
            <code className="font-mono text-[13px] [overflow-wrap:anywhere]">{e.event}</code>
            <code className="font-mono text-[12px] [overflow-wrap:anywhere] text-muted">{`src/${e.event.replace(/[^A-Za-z0-9]+/g, "-")}.ts`}</code>
          </span>
        ))}
        {events.length > top.length ? <span className="text-[13px] text-muted">{`and ${events.length - top.length} more`}</span> : null}
        <span className="pt-1">Nothing is changed yet. Reply OK to add them.</span>
      </div>
      <span className={bubble}>OK</span>
    </div>
  );
}

function CallStage({ e }: { e: Expected }) {
  const look = useBrandLook();
  const f = e.flows[0];
  const mail = f && !e.stops ? emailsIn(f.body)[0] : undefined;
  return (
    <div className="m-auto flex w-[min(420px,88%)] flex-col items-center gap-3">
      <pre className="m-0 w-full overflow-hidden rounded-xl bg-card p-4 font-mono text-[12px] leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap text-ink shadow-rest">{JSON.stringify(eventCall(e), null, 2)}</pre>
      <ArrowDown size={18} className="text-muted" />
      <div className="flex w-full min-w-0 items-start gap-3 rounded-xl bg-card px-4 py-3.5 shadow-rest">
        <BrandTile look={look} size={36} round />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[13px] [overflow-wrap:anywhere] text-muted">{look.name}</span>
          <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{f && mail ? fillData(mail.subject, samplesOf(f)) : "Setup emails end"}</span>
        </span>
      </div>
    </div>
  );
}

function KeyRow({ session, ws, role, apiKey, onKey }: Pick<Props, "session" | "ws" | "role"> & { apiKey: string; onKey: (k: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const make = async () => {
    setBusy(true);
    setError("");
    try {
      onKey((await postJson<{ key: string }>(session, "/api/keys", { workspaceId: ws.id, name: "App emails", expires: "never", scopes: ["events:write"], test: false })).key);
      invalidate(`api_keys:${ws.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-card px-4 py-3.5 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Key size={16} className="shrink-0 text-muted" />
        <span className="flex min-w-[140px] flex-1 flex-col">
          <span className="text-[14px] font-medium text-ink">API key</span>
          <span className="text-[13px] text-muted">{apiKey ? "Shown once. Save it as CLARITIA_KEY on your server." : role === "owner" ? "Can only send events" : "A workspace owner creates it."}</span>
        </span>
        {!apiKey && role === "owner" ? (
          <Button size="sm" variant="ghost" busy={busy} icon={<Key size={13} />} onClick={() => void make()}>
            Create key
          </Button>
        ) : null}
      </div>
      {apiKey ? (
        <div className="flex min-w-0 items-center gap-2 rounded-lg bg-paper py-2 pr-2 pl-3">
          <code className="min-w-0 flex-1 font-mono text-[12px] break-all">{apiKey}</code>
          <CopyButton text={apiKey} label="Copy key" />
        </div>
      ) : null}
      <ErrorNote message={error} />
    </div>
  );
}

function CodeStep({ session, ws, role, same, events, apiKey, onKey, onNext }: Props & { same: Same; flows: AppFlow[]; events: Expected[]; apiKey: string; onKey: (k: string) => void; onNext: () => void }) {
  const [way, setWay] = useState<Way>("prompt");
  const [at, setAt] = useState("");
  const [lang, setLang] = useState<SnippetLang>("node");
  const { done, copy } = useCopied();
  const [base] = useState(() => (typeof window === "undefined" ? "" : window.location.origin));
  const e = events.find((x) => x.event === at) ?? events[0];
  if (!e) return <Wizard {...same} title="Connection to your app"><Loading /></Wizard>;
  return (
    <Wizard
      {...same}
      title="Connection to your app"
      size="lg"
      stage={way === "prompt" ? <ChatStage events={events} /> : <CallStage e={e} />}
      footer={
        <Button icon={<ArrowRight size={14} />} onClick={onNext}>
          Continue
        </Button>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <Segmented<Way> label="Connection" value={way} onChange={setWay} options={[{ value: "prompt", label: "Prompt", icon: <Chat size={14} /> }, { value: "code", label: "Code", icon: <Code size={14} /> }]} />
        </div>
        {way === "prompt" ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              {TOOLS.map((t) => (
                <Badge key={t}>{t}</Badge>
              ))}
            </div>
            <CodeBox prose tall what="prompt" code={connectPrompt(events, base)} bar={<span className="text-[13px] font-medium text-ink">Prompt for your AI tool</span>} />
          </>
        ) : (
          <>
            <div role="radiogroup" aria-label="Event" className="flex min-w-0 flex-wrap gap-1.5">
              {events.map((x) => (
                <button key={x.event} type="button" role="radio" aria-checked={x === e} onClick={() => setAt(x.event)} className={`press inline-flex min-h-8 items-center rounded-sm px-2.5 py-1 font-mono text-[12px] [overflow-wrap:anywhere] ${x === e ? "bg-tile text-ink shadow-picked" : "bg-card text-body shadow-outline hover:bg-paper hover:text-ink"}`}>
                  {x.event}
                </button>
              ))}
            </div>
            <span className="text-[14px] text-body">{momentOf(e)}</span>
            <CodeBox tall code={eventSnippet(lang, base, eventCall(e))} bar={<Segmented<SnippetLang> size="sm" label="Language" value={lang} onChange={setLang} options={SNIPPET_LANGS.map((l) => ({ value: l.id, label: l.label }))} />} />
            <div>
              <Button size="sm" variant="ghost" icon={done === "all" ? <Check size={13} /> : <Copy size={13} />} onClick={() => void copy("all", developerPack(events, base, lang))}>
                {done === "all" ? "Copied" : "Copy all for a developer"}
              </Button>
            </div>
          </>
        )}
        <KeyRow session={session} ws={ws} role={role} apiKey={apiKey} onKey={onKey} />
      </div>
    </Wizard>
  );
}

// 4. The events

const STATE: Record<EventState, [string, Tone]> = { none: ["Not added", "gray"], added: ["Code added", "sky"], missing: ["Detail missing", "red"], working: ["Working", "green"] };

/** What went wrong and the words that fix it, for the AI tool or a developer. */
function Fix({ children, prompt }: { children: React.ReactNode; prompt: string }) {
  const { done, copy } = useCopied();
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-wash px-3 py-2 text-[13px] text-ink">
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      <Button size="sm" variant="ghost" icon={done ? <Check size={13} /> : <Copy size={13} />} onClick={() => void copy("fix", prompt)}>
        {done ? "Copied" : "Copy fix prompt"}
      </Button>
    </div>
  );
}

function EventRow({ r }: { r: Progress }) {
  const [word, tone] = r.quiet && r.state === "working" ? (["Stopped", "amber"] as const) : STATE[r.state];
  const gone = r.missing.filter((k) => k !== NO_CONTACT);
  return (
    <li className="flex min-w-0 flex-col px-4 py-3" data-event={r.event} data-state={r.state}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex min-w-0 flex-col">
          <code className="font-mono text-[13px] [overflow-wrap:anywhere] text-ink">{r.event}</code>
          <span className="text-[13px] [overflow-wrap:anywhere] text-muted">
            {r.seen?.last_at ? `Last received ${timeAgo(r.seen.last_at)}` : r.seen?.code_file ? r.seen.code_file : (whenOf(r.event) ?? momentOf(r))}
          </span>
        </span>
        <Badge tone={tone} dot>
          {word}
        </Badge>
      </div>
      {gone.length ? (
        <Fix prompt={fixPrompt(r.event, r.missing)}>
          Arrived without <code className="font-mono">{gone.join(", ")}</code>. No email was sent.
        </Fix>
      ) : r.missing.length ? (
        <Fix prompt={fixPrompt(r.event, r.missing)}>
          Arrived without <code className="font-mono">{NO_CONTACT}</code>. Follow-up emails can&apos;t start.
        </Fix>
      ) : null}
    </li>
  );
}

type Problem = { id: string; name: string; text: string };

function EventStep({ sb, session, ws, navigate, onClose, same, flows, seen, events, reload, onGo }: Props & { same: Same; flows: AppFlow[]; seen: Seen[]; events: Expected[]; reload: () => void | Promise<unknown>; onGo: (step: number) => void }) {
  const look = useBrandLook();
  const domains = useSendingDomains(sb, ws.id);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  usePoll(() => (setNow(Date.now()), void reload()), !busy, POLL);
  const rows = progressOf(events, seen, now);
  const strays = strayEvents(rows, seen, now).flatMap((s) => (s.meant ? [{ name: s.name, meant: s.meant }] : []));
  const working = rows.filter((r) => r.state === "working");
  const drafts = flows.filter((f) => f.status === "draft");
  const noDomain = !!domains.data && !domains.data.domains.some((d) => d.tx_ready);

  const publish = async () => {
    if (!(await askConfirm(`Publish ${plural(drafts.length, "workflow", "workflows")}`, { body: `${drafts.map((f) => f.name).join(", ")}. Your app's next events send real emails.`, ok: "Publish" }))) return;
    setBusy(true);
    const failed: Problem[] = [];
    for (const f of drafts)
      try {
        await postJson(session, "/api/workflows/publish", { workflowId: f.id });
      } catch (e) {
        failed.push({ id: f.id, name: f.name, text: errorText(e) });
      }
    setProblems(failed);
    setBusy(false);
    if (failed.length < drafts.length) toast({ text: `${plural(drafts.length - failed.length, "workflow", "workflows")} published` });
    invalidate(`workflows_home:${ws.id}`);
    void reload();
  };

  return (
    <Wizard
      {...same}
      title="First events"
      sub={
        <span role="status" className="tabular-nums">
          {`${working.length} of ${rows.length} received`}
        </span>
      }
      size="lg"
      stage={<EventsPicture events={working.map((r) => ({ label: r.event, group: r.seen?.last_at ? timeAgo(r.seen.last_at) : "" }))} name={look.name} host={look.site} />}
      footer={
        <>
          {drafts.length ? (
            <Button busy={busy} icon={<Send size={14} />} onClick={() => void publish()}>
              {`Publish ${plural(drafts.length, "workflow", "workflows")}`}
            </Button>
          ) : (
            <Button icon={<Check size={14} />} onClick={onClose}>
              Done
            </Button>
          )}
          <Button variant="ghost" icon={<Plug size={14} />} onClick={() => onGo(3)}>
            Prompt and code
          </Button>
          <Button variant="ghost" icon={<Plus size={14} />} onClick={() => onGo(1)}>
            Add emails
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {rows.length ? (
          <ul className={LIST}>
            {rows.map((r) => (
              <EventRow key={r.event} r={r} />
            ))}
          </ul>
        ) : (
          <Loading />
        )}
        {strays.length ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldName>Unknown events</FieldName>
            {strays.map((s) => (
              <Fix key={s.name} prompt={renamePrompt(s.name, s.meant)}>
                <code className="font-mono">{s.name}</code> arrived. The right name is <code className="font-mono">{s.meant}</code>.
              </Fix>
            ))}
          </div>
        ) : null}
        {problems.map((x) => (
          <div key={x.id} role="alert" className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-wash px-3 py-2 text-[13px] text-ink">
            <span className="min-w-0 [overflow-wrap:anywhere]">{`${x.name}: ${x.text}`}</span>
            <Button size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={() => navigate("workflows", x.id)}>
              Edit email
            </Button>
          </div>
        ))}
        {noDomain ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-butter-wash px-3 py-2 text-[13px] text-ink">
            <span className="min-w-0">No sending domain is ready yet.</span>
            <Button size="sm" variant="ghost" onClick={() => navigate("emails", "domains")}>
              Open domains
            </Button>
          </div>
        ) : null}
      </div>
    </Wizard>
  );
}
