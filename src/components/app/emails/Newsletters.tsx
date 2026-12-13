"use client";

// Email › Newsletters (docs/newsletter-plan.md, docs/newsletter-v2-plan.md). Each newsletter is a topic with a web
// address, a logo and a description (178). Its page answers, in order: how many people get it and is that going up
// (one number, the chart, where they came from), how did the issues do (the table, each row opening its report), what
// next (New issue), and is signup working (Grow your list, waiting to confirm, the Welcome email). Before the first
// issue goes out, one Get started card stands in for the numbers. Settings hold the archive and signup choices.

import { useMemo, useRef, useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { confirmEmail, confirmSubjectDefault, confirmTextDefault } from "@/lib/newsletters/confirm";
import { embedSnippet, homePath, rssPath, subscribePath } from "@/lib/newsletters/paths";
import { welcomeBody } from "@/lib/newsletters/welcome";
import { UserError } from "@/lib/errors";
import { Check, Copy, ExternalLink, Gear, Plus, Upload } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Sheet } from "../Sheet";
import { squareJpeg } from "../squareJpeg";
import { ToolIntro } from "../ToolIntro";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Field, IconButton, Input, invalidate, Loading, must, Page, postJson, Segmented, Td, Th, Toggle, useQuery, type ViewProps } from "../ui";
import { useNow } from "../meetings/parts";
import { SubscriberChart } from "./NewsletterChart";
import { Card, copyText, Logo, n, origin, overviewKey, pct, rate, shortDay, type Pub } from "./newsletterParts";
import { IssueReport } from "./NewsletterReport";
import { NewsletterScreen } from "./newsletter/Screen";
import type { NewsletterTab } from "@/lib/nav";

type Issue = { id: string; subject: string; at: string; hidden: boolean; resend_of: string | null; sent: number; opened: number; clicked: number; unsubscribed: number; gained: number; lost: number };
type Growth = { subscribers: number; gained: number; lost: number; first_event: string | null; series: { d: string; n: number }[]; sources: { source: string; n: number }[]; issues: Issue[] };
type Welcome = { id: string; status: string; subject: string | null; sent: number; opened: number } | null;
type Period = "90" | "365";

const MIN_DAYS = 7;
const DAY_MS = 86_400_000;
const LOGO_PX = 256;
const PERIOD_WORDS: Record<Period, string> = { "90": "the last 90 days", "365": "the last 12 months" };
const SOURCE: Record<string, string> = { archive: "Archive page", embed: "Signup form", api: "API", form: "Forms", import: "Import", manual: "Added by hand", earlier: "Before tracking", preferences: "Preference page" };
const WELCOME_TONE: Record<string, "green" | "gray" | "amber"> = { live: "green", draft: "gray", paused: "amber" };
const WELCOME_WORD: Record<string, string> = { live: "Live", draft: "Draft", paused: "Paused" };
const blankDoc = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });
const hostOf = (u: string) => u.replace(/^https?:\/\//, "");

export function Newsletters(props: ViewProps & { pub?: string; issue?: string; tab?: NewsletterTab; post?: string }) {
  const { sb, ws } = props;
  const list = useQuery(overviewKey(ws.id), async () => (must(await sb.rpc("publications_overview", { p_ws: ws.id })) ?? []) as Pub[]);
  if (!list.loaded) return <Loading />;
  if (list.error) return <ErrorNote message={list.error} onRetry={list.reload} />;
  const pubs = list.data ?? [];
  const open = props.pub ? pubs.find((p) => p.topic_id === props.pub) : null;
  if (open && props.issue) return <IssueReport {...props} pub={open} issue={props.issue} />;
  if (open) return <NewsletterScreen {...props} pub={open} tab={props.tab ?? "home"} post={props.post} reload={list.reload} />;
  return <Home {...props} pubs={pubs} />;
}

function useCreate({ sb, ws, role, navigate }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const name = (await askText("Name the newsletter", { placeholder: "Field Notes", ok: "Create" }))?.trim();
    if (!name) return;
    setBusy(true);
    try {
      const id = must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: null, p_values: { name } })) as string;
      invalidate(overviewKey(ws.id));
      navigate("emails", `newsletters/${id}`);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return { create, busy, can: role === "owner" };
}

// The list ------------------------------------------------------------------------------------------------------------

function Home(props: ViewProps & { pubs: Pub[] }) {
  const { create, busy, can } = useCreate(props);
  const [prefs, setPrefs] = useState(false);
  const action = can ? (
    <Button onClick={create} busy={busy}>
      <Plus size={14} /> New newsletter
    </Button>
  ) : null;
  if (!props.pubs.length)
    return (
      <Page title="Newsletters">
        <ToolIntro title={"Send a newsletter.\nPeople sign up, every issue gets its own page."} lead="Write issues on the canvas, publish them to a public archive, and watch who joins." action={action} sketch="cards" />
      </Page>
    );
  return (
    <Page
      title="Newsletters"
      actions={
        <>
          {can ? (
            <IconButton label="Preference page" onClick={() => setPrefs(true)}>
              <Gear size={15} />
            </IconButton>
          ) : null}
          {action}
        </>
      }
    >
      <div className="mx-auto w-full max-w-5xl min-w-0 overflow-hidden rounded-xl bg-card shadow-rest">
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-line px-5 py-2.5 text-[12.5px] text-muted sm:grid-cols-[minmax(0,1fr)_120px_140px]">
          <span>Name</span>
          <span className="text-right">Subscribers</span>
          <span className="hidden text-right sm:block">Last issue</span>
        </div>
        <ul aria-label="Newsletters" className="divide-y divide-line">
          {props.pubs.map((p) => (
            <li key={p.topic_id}>
              <button
                type="button"
                onClick={() => props.navigate("emails", `newsletters/${p.topic_id}`)}
                className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-left transition-colors duration-[120ms] hover:bg-hover focus-visible:shadow-focus sm:grid-cols-[minmax(0,1fr)_120px_140px]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Logo pub={p} size={32} />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[14px] font-medium break-words text-ink">{p.name}</span>
                    {p.description ? <span className="text-[12.5px] break-words text-muted">{p.description}</span> : null}
                  </span>
                </span>
                <span className="text-right text-[13.5px] text-ink tabular-nums">{n(p.subscribers)}</span>
                <span className="hidden text-right text-[13px] text-muted tabular-nums sm:block">{p.last_issue_at ? shortDay(p.last_issue_at) : "–"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {prefs ? <PreferenceSettings {...props} onClose={() => setPrefs(false)} /> : null}
    </Page>
  );
}

// One newsletter -------------------------------------------------------------------------------------------------------

export function Newsletter(props: ViewProps & { pub: Pub; reload: () => void }) {
  const { sb, ws, pub, navigate, role, session } = props;
  const [period, setPeriod] = useState<Period>("90");
  const growth = useQuery(`publication_growth:${pub.topic_id}:${period}`, async () => must(await sb.rpc("publication_growth", { p_topic: pub.topic_id, p_days: Number(period) })) as Growth);
  const welcome = useQuery(`publication_welcome:${pub.topic_id}:${pub.welcome_workflow ?? ""}`, async () => must(await sb.rpc("publication_welcome", { p_topic: pub.topic_id })) as Welcome);
  const [settings, setSettings] = useState(false);
  const now = useNow();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const settingsButton = useRef<HTMLSpanElement>(null);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const refresh = () => {
    invalidate(overviewKey(ws.id));
    props.reload();
    welcome.reload();
  };
  const newIssue = () =>
    run("issue", async () => {
      const id = must(await sb.rpc("publication_issue_new", { p_topic: pub.topic_id, p_doc: blankDoc() })) as string;
      const row = must(await sb.from("emails").select("group_id").eq("id", id).single()) as { group_id: string };
      invalidate(overviewKey(ws.id));
      navigate("emails", `campaigns/group/${row.group_id}`, `pick=${id}`);
    });
  const addWelcome = () =>
    run("welcome", async () => {
      if (!pub.list_id) throw new UserError("This newsletter has no subscriber list.");
      const body = welcomeBody(pub.list_id, pub.name, pub.archive_on ? `${origin()}${homePath(pub.slug)}` : null);
      const saved = must(await sb.rpc("workflow_save", { p_ws: ws.id, p_id: null, p_name: `Welcome to ${pub.name}`, p_draft: body, p_revision: null })) as { id: string };
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { welcome_workflow: saved.id } }));
      invalidate(overviewKey(ws.id));
      navigate("emails", `automations/${saved.id}`);
    });
  const turnOn = () =>
    run("turn-on", async () => {
      if (!pub.welcome_workflow) return;
      await postJson(session, "/api/workflows/publish", { workflowId: pub.welcome_workflow, note: "Turned on from Newsletters" });
      toast("The welcome email is live");
      refresh();
    });
  const resend = () =>
    run("resend", async () => {
      const r = await postJson<{ sent: number }>(session, "/api/newsletters/resend", { topicId: pub.topic_id });
      toast(r.sent ? `Sent again to ${n(r.sent)}` : "Nobody to send to yet");
      refresh();
    });
  const g = growth.data;
  const firstUse = pub.issues === 0;
  const archive = `${origin()}${homePath(pub.slug)}`;
  const daysOfData = g?.first_event ? (now - new Date(g.first_event).getTime()) / DAY_MS : 0;
  const owner = role === "owner";
  return (
    <Page
      title={pub.name}
      back={{ label: "Newsletters", onClick: () => navigate("emails", "newsletters") }}
      actions={
        <>
          {pub.archive_on ? (
            <Button variant="ghost" onClick={() => window.open(archive, "_blank", "noopener")}>
              View archive <ExternalLink size={13} />
            </Button>
          ) : null}
          {owner ? (
            <span ref={settingsButton} className="contents">
              <Button variant="ghost" onClick={() => setSettings(true)}>
                Settings
              </Button>
            </span>
          ) : null}
          <Button onClick={newIssue} busy={busy === "issue"}>
            <Plus size={14} /> New issue
          </Button>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
        <ErrorNote message={error} onClose={() => setError("")} />
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
              {n(g?.subscribers ?? pub.subscribers)} <span className="text-[15px] font-normal tracking-normal text-muted">{(g?.subscribers ?? pub.subscribers) === 1 ? "subscriber" : "subscribers"}</span>
            </p>
            {g ? (
              <p className="text-[13.5px] text-muted tabular-nums">
                {n(g.gained)} joined and {n(g.lost)} left in {PERIOD_WORDS[period]}
              </p>
            ) : null}
            {pub.unconfirmed ? (
              <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted tabular-nums">
                {n(pub.unconfirmed)} waiting to confirm
                {pub.can_resend ? (
                  <Button variant="ghost" size="sm" onClick={resend} busy={busy === "resend"}>
                    Resend to {n(pub.can_resend)}
                  </Button>
                ) : null}
              </p>
            ) : null}
          </div>
          {!firstUse ? <Segmented label="Period" size="sm" value={period} onChange={setPeriod} options={[{ value: "90", label: "90 days" }, { value: "365", label: "12 months" }]} /> : null}
        </section>
        {growth.error ? <ErrorNote message={growth.error} onRetry={growth.reload} /> : null}
        {firstUse ? (
          <GetStarted {...props} archive={archive} welcomeLive={pub.welcome_status === "live"} busy={busy} onWelcome={pub.welcome_workflow ? () => navigate("emails", `automations/${pub.welcome_workflow}`) : addWelcome} onIssue={newIssue} />
        ) : g ? (
          <>
            {daysOfData >= MIN_DAYS || g.sources.length ? (
              <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
                {daysOfData >= MIN_DAYS ? (
                  <Card title="Subscribers">
                    <SubscriberChart series={g.series} period={PERIOD_WORDS[period]} />
                  </Card>
                ) : null}
                <Card title="Where they came from">
                  <Sources sources={g.sources} period={PERIOD_WORDS[period]} />
                </Card>
              </div>
            ) : null}
            <Issues {...props} issues={g.issues} reload={growth.reload} />
          </>
        ) : null}
        {pub.drafts ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-5 py-3.5 shadow-rest">
            <span className="text-[13.5px] text-ink">
              {n(pub.drafts)} {pub.drafts === 1 ? "draft" : "drafts"} not sent yet
            </span>
            {pub.group_id ? (
              <Button variant="ghost" size="sm" onClick={() => navigate("emails", `campaigns/group/${pub.group_id}`)}>
                Open on the canvas
              </Button>
            ) : null}
          </div>
        ) : null}
        {!firstUse ? (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <GrowCard pub={pub} />
            <WelcomeCard welcome={welcome.data ?? null} loaded={welcome.loaded} busy={busy} onAdd={addWelcome} onOpen={() => navigate("emails", `automations/${pub.welcome_workflow}`)} onTurnOn={turnOn} />
          </div>
        ) : null}
      </div>
      {settings ? (
        <Settings
          {...props}
          onClose={() => {
            setSettings(false);
            settingsButton.current?.querySelector("button")?.focus();
          }}
          onSaved={refresh}
        />
      ) : null}
    </Page>
  );
}

function GetStarted({ pub, archive, welcomeLive, busy, onWelcome, onIssue }: ViewProps & { pub: Pub; archive: string; welcomeLive: boolean; busy: string; onWelcome: () => void; onIssue: () => void }) {
  const snippet = embedSnippet(origin(), pub.slug, pub.name);
  const steps: { title: string; done: boolean; actions: React.ReactNode }[] = [
    {
      title: "Share your signup form",
      done: pub.subscribers > 0,
      actions: (
        <>
          {pub.archive_on ? (
            <Button variant="ghost" size="sm" onClick={() => void copyText(archive)}>
              <Copy size={13} /> Copy link
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => void copyText(snippet)}>
            <Copy size={13} /> Copy code
          </Button>
        </>
      ),
    },
    {
      title: "Send a welcome email",
      done: welcomeLive,
      actions: (
        <Button variant="ghost" size="sm" onClick={onWelcome} busy={busy === "welcome"}>
          {pub.welcome_workflow ? "Open" : "Add"}
        </Button>
      ),
    },
    {
      title: "Write your first issue",
      done: false,
      actions: (
        <Button size="sm" onClick={onIssue} busy={busy === "issue"}>
          New issue
        </Button>
      ),
    },
  ];
  return (
    <Card title="Get started">
      <ol className="flex flex-col">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
            <span className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-medium tabular-nums ${s.done ? "bg-signal text-white" : "bg-paper-deep text-muted"}`}>
                {s.done ? <Check size={13} /> : i + 1}
              </span>
              <span className={`text-[13.5px] ${s.done ? "text-muted line-through decoration-line-strong" : "text-ink"}`}>
                {s.title}
                {s.done ? <span className="sr-only"> (done)</span> : null}
              </span>
            </span>
            <span className="flex flex-wrap gap-2">{s.actions}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Sources({ sources, period }: { sources: { source: string; n: number }[]; period: string }) {
  if (!sources.length) return <p className="text-[13px] text-muted">Nobody joined in {period}</p>;
  const max = Math.max(...sources.map((s) => s.n));
  return (
    <ul className="flex flex-col gap-2.5">
      {sources.map((s) => (
        <li key={s.source} className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap justify-between gap-2 text-[13px]">
            <span className="text-ink">{SOURCE[s.source] ?? s.source}</span>
            <span className="text-muted tabular-nums">{n(s.n)}</span>
          </span>
          <span aria-hidden="true" className="h-1.5 rounded-full bg-paper-deep">
            <span className="block h-full rounded-full bg-ink/70" style={{ width: `${(s.n / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Issues({ sb, pub, issues, reload, navigate }: ViewProps & { pub: Pub; issues: Issue[]; reload: () => void }) {
  const [sort, setSort] = useState<"best" | "newest">("best");
  const [error, setError] = useState("");
  const rows = useMemo(
    () => (sort === "newest" ? issues : [...issues].sort((a, b) => rate(b.opened, b.sent) - rate(a.opened, a.sent) || rate(b.clicked, b.sent) - rate(a.clicked, a.sent))),
    [issues, sort],
  );
  const hide = async (i: Issue) => {
    setError("");
    try {
      must(await sb.rpc("newsletter_issue_hide", { p_email: i.id, p_hidden: !i.hidden }));
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const report = (i: Issue) => navigate("emails", `newsletters/${pub.topic_id}/issues/${i.id}`);
  const num = "text-right tabular-nums";
  const sticky = "sticky left-0 z-[1] bg-card";
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[13.5px] font-medium text-ink">
          Issues <span className="ml-1 text-muted tabular-nums">{n(issues.length)}</span>
        </h3>
        <Segmented label="Sort issues" size="sm" value={sort} onChange={setSort} options={[{ value: "best", label: "Best" }, { value: "newest", label: "Newest" }]} />
      </div>
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
        <table className="w-full min-w-[760px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th className={`${sticky} pl-5`}>Issue</Th>
              <Th className="text-right">Sent</Th>
              <Th className="text-right">Opened</Th>
              <Th className="text-right">Clicked</Th>
              <Th className="text-right">Joined</Th>
              <Th className="text-right">Left</Th>
              <Th className="pr-5">On archive</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className="group hover:bg-paper/60">
                <Td className={`${sticky} max-w-[340px] pl-5 whitespace-normal group-hover:bg-paper`}>
                  <button type="button" onClick={() => report(i)} className="flex min-w-0 flex-col items-start text-left focus-visible:shadow-focus rounded-sm">
                    <span className="break-words text-ink group-hover:underline">{i.subject}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                      {shortDay(i.at)}
                      {i.resend_of ? <Badge tone="gray">Resend</Badge> : null}
                    </span>
                  </button>
                </Td>
                <Td className={num}>{n(i.sent)}</Td>
                <Td className={num}>{pct(i.opened, i.sent)}</Td>
                <Td className={num}>{pct(i.clicked, i.sent)}</Td>
                <Td className={`${num} ${i.gained ? "text-sage" : "text-muted"}`}>{i.gained ? `+${n(i.gained)}` : "0"}</Td>
                <Td className={`${num} text-muted`}>{i.lost ? `−${n(i.lost)}` : "0"}</Td>
                <Td className="pr-5">
                  {i.resend_of ? (
                    <span className="text-[12.5px] text-muted">Hidden</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Toggle on={!i.hidden} onChange={() => void hide(i)} label={i.hidden ? `Show ${i.subject} on the archive` : `Hide ${i.subject} from the archive`} />
                      <span className="w-12 text-[12.5px] text-muted">{i.hidden ? "Hidden" : "Shown"}</span>
                    </span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CopyRow({ label, value, copy, mono = false }: { label: string; value?: string; copy: string; mono?: boolean }) {
  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line py-2.5 first:border-t-0 first:pt-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] text-ink">{label}</span>
        {value ? (
          <span title={value} className={`truncate text-[12px] text-muted ${mono ? "font-mono" : ""}`}>
            {value}
          </span>
        ) : null}
      </span>
      <Button variant="ghost" size="sm" onClick={() => void copyText(copy)} aria-label={`Copy ${label.toLowerCase()}`}>
        <Copy size={13} /> Copy
      </Button>
    </li>
  );
}

export function GrowCard({ pub }: { pub: Pub }) {
  const [code, setCode] = useState(false);
  const base = origin();
  const snippet = embedSnippet(base, pub.slug, pub.name);
  const archive = `${base}${homePath(pub.slug)}`;
  const api = `${base}${subscribePath(pub.slug)}`;
  return (
    <Card title="Grow your list">
      <ul className="flex flex-col">
        {pub.archive_on ? <CopyRow label="Archive" value={hostOf(archive)} copy={archive} /> : null}
        <CopyRow label="Signup form for your site" copy={snippet} />
        <CopyRow label="API address" value={hostOf(api)} copy={api} mono />
        {pub.archive_on && pub.rss_on ? <CopyRow label="RSS feed" value={hostOf(`${base}${rssPath(pub.slug)}`)} copy={`${base}${rssPath(pub.slug)}`} /> : null}
      </ul>
      <button type="button" aria-expanded={code} onClick={() => setCode((v) => !v)} className="self-start rounded-sm text-[12.5px] font-medium text-muted underline decoration-line-strong underline-offset-[3px] hover:text-ink focus-visible:shadow-focus">
        {code ? "Hide code" : "Show code"}
      </button>
      {code ? <pre className="max-h-48 overflow-auto rounded-md bg-paper p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all text-body">{snippet}</pre> : null}
    </Card>
  );
}

function WelcomeCard({ welcome, loaded, busy, onAdd, onOpen, onTurnOn }: { welcome: Welcome; loaded: boolean; busy: string; onAdd: () => void; onOpen: () => void; onTurnOn: () => void }) {
  if (!loaded) return <Card title="Welcome email"><span className="h-8" /></Card>;
  if (!welcome)
    return (
      <Card title="Welcome email">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 text-[13px] text-muted">Send a welcome email to each new subscriber</span>
          <Button variant="ghost" size="sm" onClick={onAdd} busy={busy === "welcome"}>
            Add
          </Button>
        </div>
      </Card>
    );
  return (
    <Card title="Welcome email">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
          <Badge tone={WELCOME_TONE[welcome.status] ?? "gray"} dot>
            {WELCOME_WORD[welcome.status] ?? "Draft"}
          </Badge>
          <span className="min-w-0 break-words text-[13.5px] text-ink">{welcome.subject || "No subject yet"}</span>
          {welcome.sent ? <span className="text-[12.5px] text-muted tabular-nums">{pct(welcome.opened, welcome.sent)} opened</span> : null}
        </span>
        <span className="flex flex-wrap gap-2">
          {welcome.status !== "live" ? (
            <Button variant="ghost" size="sm" onClick={onTurnOn} busy={busy === "turn-on"}>
              Turn on
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onOpen}>
            Open
          </Button>
        </span>
      </div>
    </Card>
  );
}

// Settings -------------------------------------------------------------------------------------------------------------

export function LogoUpload({ session, ws, value, name, onChange, onError }: { session: ViewProps["session"]; ws: string; value: string; name: string; onChange: (url: string) => void; onError: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) return onError("Use a PNG, JPEG, GIF or WebP image.");
    setBusy(true);
    onError("");
    try {
      const small = await squareJpeg(file, LOGO_PX);
      const body = new FormData();
      body.append("workspaceId", ws);
      body.append("file", small, "logo.jpg");
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !out.url) throw new UserError(out.error ?? "The logo didn't upload. Try again.");
      onChange(out.url);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Logo pub={{ name: name || "N", logo_url: value || null }} size={48} />
      <Button variant="ghost" size="sm" busy={busy} onClick={() => input.current?.click()}>
        <Upload size={13} /> {value ? "Change logo" : "Upload logo"}
      </Button>
      {value ? (
        <Button variant="plain" size="sm" onClick={() => onChange("")}>
          Remove
        </Button>
      ) : null}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-[13px] font-medium text-ink">{title}</h3>
      {children}
    </section>
  );
}

export function SwitchRow({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink">
      <span>{label}</span>
      <Toggle on={on} onChange={onChange} label={label} />
    </div>
  );
}

export const TEXTAREA = "min-h-24 w-full resize-y rounded-md bg-card px-3 py-2 text-[13.5px] text-ink shadow-input outline-none placeholder:text-faint";

function Settings({ sb, ws, pub, session, navigate, onClose, onSaved }: ViewProps & { pub: Pub; onClose: () => void; onSaved: () => void }) {
  const after = pub.after_signup ?? { kind: "message" };
  const [v, setV] = useState({
    name: pub.name,
    slug: pub.slug,
    description: pub.description ?? "",
    logo_url: pub.logo_url ?? "",
    archive_on: pub.archive_on,
    noindex: pub.noindex,
    rss_on: pub.rss_on,
    double_opt_in: pub.double_opt_in,
    confirm_subject: pub.confirm_subject ?? "",
    confirm_text: pub.confirm_text ?? "",
    on_preferences: pub.on_preferences,
    after_kind: after.kind,
    after_text: after.kind === "message" ? (after.text ?? "") : "",
    after_url: after.kind === "redirect" ? after.url : "",
  });
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const { after_kind, after_text, after_url, ...rest } = v;
      must(
        await sb.rpc("publication_save", {
          p_ws: ws.id,
          p_topic: pub.topic_id,
          p_values: { ...rest, description: v.description.trim(), logo_url: v.logo_url.trim() || null, after_signup: after_kind === "redirect" ? { kind: "redirect", url: after_url.trim() } : { kind: "message", text: after_text.trim() } },
        }),
      );
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await askConfirm(`Remove ${pub.name} as a newsletter?`, { body: "Its archive goes offline. Subscribers and sent issues stay.", ok: "Remove newsletter", cancel: "Keep it", danger: true }))) return;
    try {
      must(await sb.rpc("publication_delete", { p_topic: pub.topic_id }));
      invalidate(overviewKey(ws.id));
      onClose();
      navigate("emails", "newsletters");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const mail = confirmEmail(v.name || pub.name, "#", { subject: v.confirm_subject, text: v.confirm_text, logo_url: v.logo_url || null });
  return (
    <Sheet
      title="Newsletter settings"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="plain" onClick={() => void remove()}>
            Remove newsletter
          </Button>
          <Button onClick={() => void save()} busy={busy}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6 p-5">
        <ErrorNote message={error} onClose={() => setError("")} />
        <Group title="Basics">
          <Field label="Name">
            <Input value={v.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <Field label="Web address">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 text-[13px] text-muted">/n/</span>
                <Input value={v.slug} maxLength={50} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
              </div>
            </Field>
            <span className="text-[12.5px] break-all text-muted">{hostOf(`${origin()}${homePath(v.slug || pub.slug)}`)}</span>
          </div>
          <Field label="Description">
            <textarea value={v.description} maxLength={500} rows={2} onChange={(e) => set("description", e.target.value)} className={TEXTAREA} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-body">Logo</span>
            <LogoUpload session={session} ws={ws.id} value={v.logo_url} name={v.name} onChange={(u) => set("logo_url", u)} onError={setError} />
          </div>
        </Group>
        <Group title="Archive">
          <SwitchRow label="Public archive" on={v.archive_on} onChange={(x) => set("archive_on", x)} />
          {v.archive_on ? (
            <>
              <SwitchRow label="Hide from search engines" on={v.noindex} onChange={(x) => set("noindex", x)} />
              <SwitchRow label="RSS feed" on={v.rss_on} onChange={(x) => set("rss_on", x)} />
            </>
          ) : null}
        </Group>
        <Group title="Signup">
          <div className="flex flex-col gap-2">
            <span className="text-[12.5px] font-medium text-body">After signup</span>
            <Segmented label="After signup" size="sm" value={v.after_kind} onChange={(x) => set("after_kind", x)} options={[{ value: "message", label: "Show a message" }, { value: "redirect", label: "Go to a page" }]} />
            {v.after_kind === "message" ? (
              <Input value={v.after_text} maxLength={300} placeholder={`You'll get ${v.name || pub.name} by email.`} aria-label="Message after signup" onChange={(e) => set("after_text", e.target.value)} />
            ) : (
              <Input value={v.after_url} maxLength={1000} placeholder="https://" aria-label="Page after signup" onChange={(e) => set("after_url", e.target.value)} />
            )}
          </div>
          <SwitchRow label="Double opt-in" on={v.double_opt_in} onChange={(x) => set("double_opt_in", x)} />
          {v.double_opt_in ? (
            <div className="flex flex-col gap-3 rounded-lg bg-paper p-3.5">
              <Field label="Confirm email subject">
                <Input value={v.confirm_subject} maxLength={200} placeholder={confirmSubjectDefault(v.name || pub.name)} onChange={(e) => set("confirm_subject", e.target.value)} />
              </Field>
              <Field label="Confirm email text">
                <textarea value={v.confirm_text} maxLength={1000} rows={4} placeholder={confirmTextDefault(v.name || pub.name)} onChange={(e) => set("confirm_text", e.target.value)} className={TEXTAREA} />
              </Field>
              <Button variant="ghost" size="sm" className="self-start" aria-expanded={preview} onClick={() => setPreview((x) => !x)}>
                {preview ? "Hide preview" : "Preview"}
              </Button>
              {preview ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] text-muted">{mail.subject}</span>
                  <iframe title="Confirm email preview" sandbox="" srcDoc={mail.html} className="h-80 w-full rounded-md bg-card shadow-rest" />
                </div>
              ) : null}
            </div>
          ) : null}
          <SwitchRow label="List on the preference page" on={v.on_preferences} onChange={(x) => set("on_preferences", x)} />
        </Group>
      </div>
    </Sheet>
  );
}

type PrefSettings = { headline: string | null; intro: string | null; logo_url: string | null } | null;

function PreferenceSettings({ sb, ws, session, onClose }: ViewProps & { onClose: () => void }) {
  const row = useQuery(`preference_settings:${ws.id}`, async () => must(await sb.from("preference_settings").select("headline, intro, logo_url").eq("workspace_id", ws.id).maybeSingle()) as PrefSettings);
  const [v, setV] = useState<{ headline: string; intro: string; logo_url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = v ?? { headline: row.data?.headline ?? "", intro: row.data?.intro ?? "", logo_url: row.data?.logo_url ?? "" };
  const set = (k: keyof typeof shown, x: string) => setV({ ...shown, [k]: x });
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("preference_settings_save", { p_ws: ws.id, p_values: shown }));
      invalidate(`preference_settings:${ws.id}`);
      toast("Saved");
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Preference page"
      onClose={onClose}
      footer={
        <Button onClick={() => void save()} busy={busy} disabled={!row.loaded}>
          Save
        </Button>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <ErrorNote message={error || row.error || ""} onClose={() => setError("")} />
        <Field label="Headline">
          <Input value={shown.headline} maxLength={120} placeholder="Choose what you get" onChange={(e) => set("headline", e.target.value)} />
        </Field>
        <Field label="Intro">
          <textarea value={shown.intro} maxLength={500} rows={3} onChange={(e) => set("intro", e.target.value)} className={TEXTAREA} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-body">Logo</span>
          <LogoUpload session={session} ws={ws.id} value={shown.logo_url} name={ws.name} onChange={(u) => set("logo_url", u)} onError={setError} />
        </div>
      </div>
    </Sheet>
  );
}

