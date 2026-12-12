"use client";

// Email › Newsletters (docs/newsletter-plan.md): each newsletter is a topic with a name, a web address, a logo and a
// description (178). Its page starts a new issue on the canvas (already set to go to its subscribers), shows its
// growth (181), its issues with their numbers (best first), the signup form to paste anywhere, and its Welcome
// workflow. Settings hold the archive and double opt-in.

import { useMemo, useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { embedSnippet, homePath, issuePath, subscribePath } from "@/lib/newsletters/paths";
import { welcomeBody } from "@/lib/newsletters/welcome";
import { Plus } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Sheet } from "../Sheet";
import { StatCards } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, Loading, must, Page, Segmented, Td, Th, Toggle, useQuery, type ViewProps } from "../ui";

type Pub = {
  topic_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  archive_on: boolean;
  double_opt_in: boolean;
  group_id: string | null;
  list_id: string | null;
  welcome_workflow: string | null;
  welcome_status: string | null;
  subscribers: number;
  issues: number;
  drafts: number;
  last_issue_at: string | null;
};
type Issue = { id: string; subject: string; at: string; hidden: boolean; sent: number; opened: number; clicked: number; unsubscribed: number; gained: number; lost: number };
type Growth = { subscribers: number; gained: number; lost: number; series: { d: string; n: number }[]; sources: { source: string; n: number }[]; issues: Issue[] };

const DAYS = 90;
const n = (x: number) => x.toLocaleString("en-US");
const rate = (part: number, whole: number) => (whole ? part / whole : 0);
const pct = (part: number, whole: number) => (whole ? `${Math.round(rate(part, whole) * 1000) / 10}%` : "");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const SOURCE: Record<string, string> = { archive: "Archive page", embed: "Signup form", api: "API", form: "Forms", import: "Import", manual: "Added by hand", earlier: "Before tracking", unsubscribed: "Unsubscribed" };
const WELCOME_TONE: Record<string, "green" | "gray" | "amber"> = { live: "green", draft: "gray", paused: "amber" };
const blankDoc = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });
const origin = () => (typeof window === "undefined" ? "https://app.tryclaritia.com" : window.location.origin);
const overviewKey = (ws: string) => `publications:${ws}`;

export function Newsletters(props: ViewProps & { pub?: string }) {
  const { sb, ws } = props;
  const list = useQuery(overviewKey(ws.id), async () => (must(await sb.rpc("publications_overview", { p_ws: ws.id })) ?? []) as Pub[]);
  if (!list.loaded) return <Loading />;
  if (list.error) return <ErrorNote message={list.error} onRetry={list.reload} />;
  const pubs = list.data ?? [];
  const open = props.pub ? pubs.find((p) => p.topic_id === props.pub) : null;
  if (props.pub && open) return <Newsletter {...props} pub={open} reload={list.reload} />;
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
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { create, busy, can: role === "owner" };
}

function Home(props: ViewProps & { pubs: Pub[] }) {
  const { create, busy, can } = useCreate(props);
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
    <Page title="Newsletters" actions={action}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {props.pubs.map((p) => (
          <button key={p.topic_id} type="button" onClick={() => props.navigate("emails", `newsletters/${p.topic_id}`)} className="press flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 text-left shadow-rest hover:shadow-outline">
            <span className="flex min-w-0 items-center gap-3">
              <Logo pub={p} />
              <span className="min-w-0 text-[15px] font-medium break-words text-ink">{p.name}</span>
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
              <span>{n(p.subscribers)} subscribers</span>
              <span>{n(p.issues)} issues</span>
              {p.last_issue_at ? <span>Last {day(p.last_issue_at)}</span> : null}
            </span>
          </button>
        ))}
      </div>
    </Page>
  );
}

function Logo({ pub, size = 32 }: { pub: Pub; size?: number }) {
  // A logo from any address the owner gave: next/image would need each host listed.
  // eslint-disable-next-line @next/next/no-img-element
  if (pub.logo_url) return <img src={pub.logo_url} alt="" width={size} height={size} className="shrink-0 rounded-lg object-cover shadow-chip" style={{ width: size, height: size }} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-lg bg-paper-deep text-[13px] font-medium text-muted shadow-chip" style={{ width: size, height: size }}>
      {pub.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Newsletter(props: ViewProps & { pub: Pub; reload: () => void }) {
  const { sb, ws, pub, navigate, role } = props;
  const growth = useQuery(`publication_growth:${pub.topic_id}`, async () => must(await sb.rpc("publication_growth", { p_topic: pub.topic_id, p_days: DAYS })) as Growth);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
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
  const newIssue = () =>
    run("issue", async () => {
      const id = must(await sb.rpc("publication_issue_new", { p_topic: pub.topic_id, p_doc: blankDoc() })) as string;
      const row = must(await sb.from("emails").select("group_id").eq("id", id).single()) as { group_id: string };
      invalidate(overviewKey(ws.id));
      navigate("emails", `campaigns/group/${row.group_id}`, `pick=${id}`);
    });
  const addWelcome = () =>
    run("welcome", async () => {
      if (!pub.list_id) throw new Error("This newsletter has no subscriber list.");
      const body = welcomeBody(pub.list_id, pub.name, pub.archive_on ? `${origin()}${homePath(pub.slug)}` : null);
      const saved = must(await sb.rpc("workflow_save", { p_ws: ws.id, p_id: null, p_name: `Welcome to ${pub.name}`, p_draft: body, p_revision: null })) as { id: string };
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { welcome_workflow: saved.id } }));
      invalidate(overviewKey(ws.id));
      navigate("emails", `automations/${saved.id}`);
    });
  const g = growth.data;
  return (
    <Page
      title={pub.name}
      back={{ label: "Newsletters", onClick: () => navigate("emails", "newsletters") }}
      actions={
        <>
          {pub.archive_on ? (
            <a href={homePath(pub.slug)} target="_blank" rel="noreferrer" className="press inline-flex h-8 items-center rounded-full bg-card px-3.5 text-[13px] text-ink shadow-outline hover:bg-paper">
              View archive
            </a>
          ) : null}
          {role === "owner" ? (
            <Button variant="ghost" onClick={() => setSettings(true)}>
              Settings
            </Button>
          ) : null}
          <Button onClick={newIssue} busy={busy === "issue"}>
            <Plus size={14} /> New issue
          </Button>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-4">
        <ErrorNote message={error} onClose={() => setError("")} />
        <StatCards
          cards={[
            { label: "Subscribers", value: g ? g.subscribers : null },
            { label: `Joined, last ${DAYS} days`, value: g ? g.gained : null },
            { label: `Left, last ${DAYS} days`, value: g ? g.lost : null },
            { label: "Issues sent", value: g ? g.issues.length : null },
          ]}
        />
        {growth.error ? <ErrorNote message={growth.error} onRetry={growth.reload} /> : null}
        {g ? (
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <Card title="Subscribers">
              <Chart series={g.series} />
            </Card>
            <Card title="Where they came from">
              <Sources sources={g.sources} />
            </Card>
          </div>
        ) : null}
        {g ? <Issues {...props} issues={g.issues} reload={growth.reload} /> : null}
        {pub.drafts ? (
          <Card title="Drafts">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[13px] text-muted">{n(pub.drafts)} not sent yet</span>
              {pub.group_id ? (
                <Button variant="ghost" size="sm" onClick={() => navigate("emails", `campaigns/group/${pub.group_id}`)}>
                  Open on the canvas
                </Button>
              ) : null}
            </div>
          </Card>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Welcome workflow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {pub.welcome_workflow ? (
                <>
                  <Badge tone={WELCOME_TONE[pub.welcome_status ?? ""] ?? "gray"} dot>
                    {pub.welcome_status === "live" ? "Live" : pub.welcome_status === "paused" ? "Paused" : "Draft"}
                  </Badge>
                  <Button variant="ghost" size="sm" onClick={() => navigate("emails", `automations/${pub.welcome_workflow}`)}>
                    Open
                  </Button>
                </>
              ) : (
                <>
                  <span className="min-w-0 text-[13px] text-muted">A welcome email for each new subscriber</span>
                  <Button variant="ghost" size="sm" onClick={addWelcome} busy={busy === "welcome"}>
                    Add
                  </Button>
                </>
              )}
            </div>
          </Card>
          <Signup pub={pub} />
        </div>
      </div>
      {settings ? (
        <Settings
          {...props}
          onClose={() => setSettings(false)}
          onSaved={() => {
            invalidate(overviewKey(ws.id));
            props.reload();
          }}
        />
      ) : null}
    </Page>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <h3 className="text-[13.5px] font-medium text-ink">{title}</h3>
      {children}
    </section>
  );
}

const CHART_W = 600;
const CHART_H = 140;

function Chart({ series }: { series: { d: string; n: number }[] }) {
  const max = Math.max(1, ...series.map((p) => p.n));
  const step = series.length > 1 ? CHART_W / (series.length - 1) : CHART_W;
  const points = series.map((p, i) => `${(i * step).toFixed(1)},${(CHART_H - (p.n / max) * (CHART_H - 8) - 4).toFixed(1)}`).join(" ");
  const first = series[0];
  const last = series.at(-1);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" className="h-36 w-full text-signal" role="img" aria-label={`Subscribers: ${last ? n(last.n) : 0} today`}>
        <line x1="0" x2={CHART_W} y1={CHART_H - 4} y2={CHART_H - 4} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex flex-wrap justify-between gap-2 text-[12px] text-faint">
        <span>{first ? day(first.d) : ""}</span>
        <span>{last ? `${n(last.n)} today` : ""}</span>
      </div>
    </div>
  );
}

function Sources({ sources }: { sources: { source: string; n: number }[] }) {
  if (!sources.length) return <p className="text-[13px] text-muted">Nobody joined in the last {DAYS} days</p>;
  const max = Math.max(...sources.map((s) => s.n));
  return (
    <ul className="flex flex-col gap-2.5">
      {sources.map((s) => (
        <li key={s.source} className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap justify-between gap-2 text-[13px]">
            <span className="text-ink">{SOURCE[s.source] ?? s.source}</span>
            <span className="text-muted tabular-nums">{n(s.n)}</span>
          </span>
          <span className="h-1.5 rounded-full bg-paper-deep">
            <span className="block h-full rounded-full bg-ink/70" style={{ width: `${(s.n / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Issues({ sb, pub, issues, reload }: ViewProps & { pub: Pub; issues: Issue[]; reload: () => void }) {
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
  if (!issues.length) return <Card title="Issues"><p className="text-[13px] text-muted">No issues sent yet</p></Card>;
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[13.5px] font-medium text-ink">Issues</h3>
        <Segmented label="Sort issues" size="sm" value={sort} onChange={setSort} options={[{ value: "best", label: "Best" }, { value: "newest", label: "Newest" }]} />
      </div>
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
        <table className="w-full min-w-[820px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th className="pl-5">Issue</Th>
              <Th>Sent</Th>
              <Th>Opened</Th>
              <Th>Clicked</Th>
              <Th>Joined</Th>
              <Th>Left</Th>
              <Th>Archive</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <Td className="max-w-[320px] pl-5 whitespace-normal">
                  <span className="flex min-w-0 flex-col">
                    {pub.archive_on && !i.hidden ? (
                      <a href={issuePath(pub.slug, i.subject, i.id)} target="_blank" rel="noreferrer" className="break-words text-ink hover:underline">
                        {i.subject}
                      </a>
                    ) : (
                      <span className="break-words text-ink">{i.subject}</span>
                    )}
                    <span className="text-[12px] text-faint">{day(i.at)}</span>
                  </span>
                </Td>
                <Td className="tabular-nums">{n(i.sent)}</Td>
                <Td className="tabular-nums">{pct(i.opened, i.sent)}</Td>
                <Td className="tabular-nums">{pct(i.clicked, i.sent)}</Td>
                <Td className="tabular-nums">{n(i.gained)}</Td>
                <Td className="tabular-nums">{n(i.lost)}</Td>
                <Td>
                  <Toggle on={!i.hidden} onChange={() => void hide(i)} label={i.hidden ? `Show ${i.subject} in the archive` : `Hide ${i.subject} from the archive`} />
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Signup({ pub }: { pub: Pub }) {
  const base = origin();
  const snippet = embedSnippet(base, pub.slug, pub.name);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      toast("Couldn't copy");
    }
  };
  return (
    <Card title="Signup form">
      <pre className="max-h-40 overflow-auto rounded-md bg-paper p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all text-body">{snippet}</pre>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={() => void copy(snippet)}>
          Copy form
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void copy(`${base}${subscribePath(pub.slug)}`)}>
          Copy POST address
        </Button>
      </div>
    </Card>
  );
}

function Settings({ sb, ws, pub, navigate, onClose, onSaved }: ViewProps & { pub: Pub; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ name: pub.name, slug: pub.slug, description: pub.description ?? "", logo_url: pub.logo_url ?? "", archive_on: pub.archive_on, double_opt_in: pub.double_opt_in });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { ...v, description: v.description.trim() || null, logo_url: v.logo_url.trim() || null } }));
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await askConfirm(`Stop ${pub.name} being a newsletter?`, { body: "Its archive goes offline. The topic, its subscribers and sent issues stay.", ok: "Remove", danger: true }))) return;
    try {
      must(await sb.rpc("publication_delete", { p_topic: pub.topic_id }));
      invalidate(overviewKey(ws.id));
      onClose();
      navigate("emails", "newsletters");
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Newsletter settings"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="plain" onClick={() => void remove()}>
            Remove newsletter
          </Button>
          <Button onClick={() => void save()} busy={busy}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote message={error} onClose={() => setError("")} />
        <Field label="Name">
          <Input value={v.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Web address">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 text-[13px] text-muted">/n/</span>
            <Input value={v.slug} maxLength={50} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
          </div>
        </Field>
        <Field label="Description">
          <Input value={v.description} maxLength={500} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Logo address">
          <Input value={v.logo_url} maxLength={1000} placeholder="https://" onChange={(e) => set("logo_url", e.target.value)} />
        </Field>
        <label className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink">
          Public archive
          <Toggle on={v.archive_on} onChange={(x) => set("archive_on", x)} label="Public archive" />
        </label>
        <label className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink">
          Double opt-in
          <Toggle on={v.double_opt_in} onChange={(x) => set("double_opt_in", x)} label="Double opt-in" />
        </label>
      </div>
    </Sheet>
  );
}
