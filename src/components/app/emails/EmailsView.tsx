"use client";

// Emails (docs/email-studio-plan.md Part 1): Campaigns (one-off emails and what happened to them), Automations (the
// workflows that send email, opened in Workflows), Audiences (the people emails go to, with their email status),
// Templates (saved emails that workflows and campaigns reuse) and Brand (the look emails take, and where they send
// from). New email opens the Email Studio (Part 3): the email builder on Tia's tab, saved as a campaign draft.
// Sending campaigns and results by meetings and forms come in later parts.

import { useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { emailsPage, EMAILS_TABS } from "@/lib/nav";
import { Branch, Plus, Trash } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { toast } from "../Toaster";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { StatCards } from "../StatCards";
import { AiMark } from "../Ai";
import { ToolIntro } from "../ToolIntro";
import { AudiencesPage } from "./AudiencesView";
import { EmailCanvasPage, UNGROUPED } from "./canvas/EmailCanvasPage";
import { GroupCards, type GroupShow } from "./canvas/GroupCards";
import { WorkflowsView } from "../workflows/WorkflowsView";
import { AnalyticsPage } from "./Analytics";
import { Badge, Button, Checkbox, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Section, Segmented, Td, Th, timeAgo, useQuery, type Tone, type ViewProps } from "../ui";
import { dbError } from "@/lib/errors";

export function EmailsView(props: ViewProps) {
  const p = emailsPage(props.id);
  // Each page is its own sidebar item (docs/email-canvas-plan.md Part A): its title is the page's name, no tab row.
  const title = EMAILS_TABS.find((t) => t.value === p.page)?.label ?? "Emails";
  const nav = { title, tabs: [], current: p.page, onPick: (t: string) => props.navigate("emails", t) };
  return (
    <Section nav={nav}>
      {p.page === "automations" ? (
        <Automations {...props} wf={p.wf && p.wf !== "" ? p.wf : ""} />
      ) : p.page === "audiences" ? (
        <AudiencesPage {...props} />
      ) : p.page === "analytics" ? (
        <AnalyticsPage {...props} />
      ) : p.group ? (
        <EmailCanvasPage key={p.group} {...props} groupId={p.group} pick={typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("pick")} />
      ) : p.open ? (
        <CampaignStudio key={p.open} {...props} emailId={p.open} />
      ) : (
        <Campaigns {...props} />
      )}
    </Section>
  );
}

const n = (x: number) => x.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : "");

// Campaigns ---------------------------------------------------------------------------------------------------------

type Campaign = { id: string; name: string; subject: string; status: string; updated_at: string; first_sent: string | null; recipients: number; sent: number; delivered: number; clicked: number; unsubscribed: number; bounced: number; complained: number; send_at: string | null; waiting: number; opened: number; meetings: number; forms: number; ab?: { pick_at?: string; winner?: string; by?: string } | null };
const CAMPAIGN_TONE: Record<string, Tone> = { sent: "green", sending: "amber", testing: "amber", scheduled: "sky", paused: "amber", draft: "gray" };
const CAMPAIGN_LABEL: Record<string, string> = { sent: "Sent", sending: "Sending", testing: "Testing", scheduled: "Scheduled", paused: "Paused", draft: "Draft" };
const whenWords = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A new email: only the footer, so Tia can start it from any template without asking first. */
const blankDoc = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });

const VIEW_KEY = "claritia:campaigns-view";

function Campaigns({ sb, session, ws, navigate }: ViewProps) {
  const list = useQuery(`email_campaigns:${ws.id}`, async () => (must(await sb.rpc("email_campaigns", { p_ws: ws.id })) ?? []) as Campaign[]);
  // Groups (cards) or List (every campaign), remembered on this computer (docs/email-canvas-b5.md section 6.1).
  const [view, setViewRaw] = useState<"groups" | "list">(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "groups";
    } catch {
      return "groups";
    }
  });
  const setView = (v: "groups" | "list") => {
    setViewRaw(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private window: just not remembered */
    }
  };
  // Each campaign's group, for the List's Group column.
  const placed = useQuery(view === "list" ? `email_group_of:${ws.id}` : null, async () => {
    const [es, gs] = await Promise.all([
      sb.from("emails").select("id, group_id").eq("workspace_id", ws.id).eq("kind", "broadcast").not("group_id", "is", null),
      sb.from("email_groups").select("id, name").eq("workspace_id", ws.id),
    ]);
    const names = new Map(((must(gs) ?? []) as { id: string; name: string }[]).map((g) => [g.id, g.name]));
    return Object.fromEntries(((must(es) ?? []) as { id: string; group_id: string }[]).map((e) => [e.id, names.get(e.group_id) ?? ""]));
  });
  // Campaigns, Automations or All (docs/email-unify-plan.md, E3). The page is Email › Campaigns, so it opens on
  // campaigns; workflow emails have their own item (docs/conversion-layout-plan.md Part 4).
  const [show, setShow] = useState<GroupShow>("campaigns");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const id = must(await sb.rpc("email_draft_save", { p_ws: ws.id, p_id: null, p_name: "Untitled email", p_subject: "", p_preheader: "", p_doc: blankDoc() })) as string;
      invalidate(`email_campaigns:${ws.id}`);
      navigate("emails", `campaigns/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const remove = async (c: Campaign) => {
    if (!(await askConfirm(`Delete ${c.name}?`, { ok: "Delete", danger: true }))) return;
    try {
      await list.mutate((l) => l.filter((x) => x.id !== c.id), async () => {
        must(await sb.rpc("email_draft_delete", { p_ws: ws.id, p_id: c.id }));
      });
    } catch (e) {
      setError(errorText(e));
    }
  };
  // Pause, Resume and Cancel act at once; the list reads again after.
  const act = async (fn: "pause" | "resume" | "cancel", c: Campaign) => {
    if (fn === "cancel" && !(await askConfirm(`Cancel ${c.name}?`, { body: "It goes back to a draft and nobody gets it.", ok: "Cancel sending", danger: true }))) return;
    setError("");
    try {
      const r = fn === "cancel" ? await sb.rpc("email_campaign_cancel", { p_ws: ws.id, p_email: c.id }) : await sb.rpc("email_campaign_pause", { p_ws: ws.id, p_email: c.id, p_pause: fn === "pause" });
      if (r.error) setError(errorText(dbError(r.error)));
    } catch (e) {
      setError(errorText(e));
    }
    void list.reload();
  };
  const newGroup = async () => {
    setError("");
    try {
      const name = (await askText("Name the group", { placeholder: "Welcome series", ok: "Create" }))?.trim();
      if (!name) return;
      const id = must(await sb.rpc("email_group_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
      invalidate(`email_groups:${ws.id}`);
      navigate("emails", `campaigns/group/${id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const add = (
    <span className="flex flex-wrap items-center gap-2">
      {list.data?.length ? (
        <Segmented<"groups" | "list">
          value={view}
          onChange={setView}
          label="View"
          size="sm"
          options={[
            { value: "groups", label: "Groups" },
            { value: "list", label: "List" },
          ]}
        />
      ) : null}
      <Button variant="ghost" onClick={() => void newGroup()}>
        New group
      </Button>
      <Button onClick={() => void create()} busy={busy}>
        {busy ? null : <Plus size={14} />} New email
      </Button>
    </span>
  );
  if (list.error) return <ErrorNote message={list.error} onRetry={list.reload} />;
  if (!list.data) return <Loading />;
  // No first screen: every workspace has its System emails and its automations' emails, so the groups always show
  // (docs/system-emails.md).
  return (
    <Page title="Emails" actions={add}>
      <ErrorNote message={error} />
      {view === "groups" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented<GroupShow>
              value={show}
              onChange={setShow}
              label="Show"
              size="sm"
              options={[
                { value: "campaigns", label: "Campaigns" },
                { value: "automations", label: "Automations" },
                { value: "all", label: "All" },
              ]}
            />
          </div>
          <GroupCards sb={sb} ws={ws.id} me={session.user?.id ?? ""} show={show} onOpen={(id) => navigate("emails", `campaigns/group/${id}`)} />
        </>
      ) : null}
      <div className={`overflow-x-auto rounded-lg bg-card shadow-rest ${list.data.length && view === "list" ? "" : "hidden"}`}>
        <table className="w-full min-w-[900px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th className="pl-5">Email</Th>
              <Th>Group</Th>
              <Th>Status</Th>
              <Th>Sent</Th>
              <Th>Opened</Th>
              <Th>Clicked</Th>
              <Th>Meetings</Th>
              <Th>Forms</Th>
              <Th>Unsubscribed</Th>
              <Th className="w-40">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((c) => (
              <tr key={c.id} className="cursor-pointer hover:[&>td]:bg-hover" onClick={() => navigate("emails", `campaigns/${c.id}`)}>
                <Td className="pl-5">
                  <span className="flex min-w-0 flex-col py-1">
                    <a
                      href={`/emails/campaigns/${c.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate("emails", `campaigns/${c.id}`);
                      }}
                      className="font-medium break-words text-ink"
                    >
                      {c.name}
                    </a>
                    {c.subject ? <span className="text-[12px] break-words text-muted">{c.subject}</span> : null}
                  </span>
                </Td>
                <Td className="text-muted">{placed.data?.[c.id] || (placed.data ? "Ungrouped" : "")}</Td>
                <Td>
                  <span className="flex flex-col gap-0.5">
                    <Badge tone={CAMPAIGN_TONE[c.status] ?? "gray"} dot>
                      {CAMPAIGN_LABEL[c.status] ?? c.status}
                    </Badge>
                    <span className="text-[12px] text-muted">{c.status === "scheduled" && c.send_at ? whenWords(c.send_at) : c.status === "testing" && c.ab?.pick_at ? `Winner ${whenWords(c.ab.pick_at)}` : c.status === "sending" || c.status === "paused" ? `${n(c.waiting)} to go` : timeAgo(c.first_sent ?? c.updated_at)}</span>
                  </span>
                </Td>
                <Td className="tabular-nums">{c.sent ? n(c.sent) : "—"}</Td>
                <Td className="tabular-nums">{c.sent ? pct(c.opened, c.delivered || c.sent) : "—"}</Td>
                <Td className="tabular-nums">{c.sent ? pct(c.clicked, c.delivered || c.sent) : "—"}</Td>
                <Td className={`tabular-nums ${c.meetings ? "font-medium text-signal-text" : ""}`}>{c.sent ? n(c.meetings) : "—"}</Td>
                <Td className="tabular-nums">{c.sent ? n(c.forms) : "—"}</Td>
                <Td className="tabular-nums">{c.sent ? n(c.unsubscribed) : "—"}</Td>
                <Td className="pr-3">
                  {c.status === "draft" ? (
                    <span onClick={(e) => e.stopPropagation()}>
                      <IconButton label={`Delete ${c.name}`} onClick={() => void remove(c)}>
                        <Trash size={13} />
                      </IconButton>
                    </span>
                  ) : c.status === "scheduled" || c.status === "sending" || c.status === "testing" || c.status === "paused" ? (
                    <span className="flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => void act(c.status === "paused" ? "resume" : "pause", c)}>
                        {c.status === "paused" ? "Resume" : "Pause"}
                      </Button>
                      {c.sent === 0 ? (
                        <Button size="sm" variant="ghost" onClick={() => void act("cancel", c)}>
                          Cancel
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

// The Email Studio (Part 3): one draft in the email builder, opening on Tia's tab. Changes save 800 ms after the last
// one; leaving saves what's left. The draft's name follows its subject until it has one of its own.

type Draft = { id: string; name: string; subject: string; preheader: string | null; doc: unknown; status: string; group_id: string | null };

function CampaignStudio(props: ViewProps & { emailId: string }) {
  const { sb, ws, navigate, emailId } = props;
  const row = useQuery(`email_draft:${emailId}`, async () => must(await sb.from("emails").select("id, name, subject, preheader, doc, status, group_id").eq("id", emailId).eq("workspace_id", ws.id).maybeSingle()) as Draft | null, { staleMs: 0 });
  if (row.error) return <ErrorNote message={row.error} onRetry={row.reload} />;
  if (!row.loaded) return <Loading />;
  const d = row.data;
  if (d && d.status !== "draft") return <Results {...props} />;
  // A campaign draft opens on its group's canvas (or Ungrouped), picked (docs/email-canvas-b5.md section 6.2).
  if (d) return <EmailCanvasPage key={emailId} {...props} groupId={d.group_id ?? UNGROUPED} pick={emailId} />;
  if (!d)
    return (
      <Page title="Emails" back={{ label: "Emails", onClick: () => navigate("emails") }}>
        <ErrorNote message="This email is gone." />
      </Page>
    );
  return null;
}

// Results (Part 7): the counts, who booked or filled a form after clicking, and people per link. An A/B test (176)
// shows each version in the test, its rates and the winner.

function Versions({ versions, by }: { versions: ResultVersion[]; by: "clicks" | "opens" }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
      <div className="border-b border-line px-4 py-3">
        <span className="text-[14px] font-medium text-ink">A/B test</span>
      </div>
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr>
            <Th className="pl-4">Version</Th>
            <Th>Subject</Th>
            <Th>Sent</Th>
            <Th>Opened</Th>
            <Th>Clicked</Th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.key} className="border-t border-line">
              <Td className="pl-4">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{v.key}</span>
                  {v.winner ? (
                    <Badge tone="green" dot>
                      Winner
                    </Badge>
                  ) : null}
                </span>
              </Td>
              <Td className="break-words text-ink">{v.subject}</Td>
              <Td className="tabular-nums">{n(v.sent)}</Td>
              <Td className={`tabular-nums ${by === "opens" ? "font-medium text-ink" : ""}`}>{pct(v.opened, v.sent)}</Td>
              <Td className={`tabular-nums ${by === "clicks" ? "font-medium text-ink" : ""}`}>{pct(v.clicked, v.sent)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type ResultPerson = { contact: string; name: string; email: string; what: string; at: string };
type ResultVersion = { key: string; subject: string; people: number; sent: number; opened: number; clicked: number; winner: boolean };
type ResultData = { counts: Campaign | null; booked: ResultPerson[]; filled: ResultPerson[]; links: { url: string; people: number; clicks?: number }[]; versions?: ResultVersion[] | null } | null;

function Results({ sb, ws, navigate, emailId }: ViewProps & { emailId: string }) {
  const r = useQuery(`email_results:${emailId}`, async () => must(await sb.rpc("email_campaign_results", { p_ws: ws.id, p_email: emailId })) as ResultData, { staleMs: 30_000 });
  const back = { label: "Emails", onClick: () => navigate("emails") };
  if (r.error) return <ErrorNote message={r.error} onRetry={r.reload} />;
  if (!r.loaded) return <Loading />;
  const d = r.data;
  const c = d?.counts;
  if (!d || !c)
    return (
      <Page title="Emails" back={back}>
        <ErrorNote message="This email is gone." />
      </Page>
    );
  const base = c.delivered || c.sent;
  const top = Math.max(1, ...d.links.map((l) => l.people));
  const people = (title: string, list: ResultPerson[]) => (
    <div className="flex min-w-0 flex-1 basis-[320px] flex-col rounded-lg bg-card shadow-rest">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-[14px] font-medium text-ink">{title}</span>
        <span className="text-[12.5px] text-muted tabular-nums">{n(list.length)}</span>
      </div>
      {list.length ? (
        list.map((p, i) => (
          <div key={`${p.contact}-${i}`} className="flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13.5px] break-words text-ink">{p.name || p.email}</span>
              <span className="text-[12px] break-words text-muted">{p.what}</span>
            </span>
            <span className="shrink-0 text-[12px] text-muted">{timeAgo(p.at)}</span>
          </div>
        ))
      ) : (
        <p className="px-4 py-4 text-[13px] text-muted">None yet</p>
      )}
    </div>
  );
  return (
    <Page
      title={c.name}
      back={back}
      badge={
        <Badge tone={CAMPAIGN_TONE[c.status] ?? "gray"} dot>
          {CAMPAIGN_LABEL[c.status] ?? c.status}
        </Badge>
      }
    >
      <div className="flex flex-col gap-4">
        <StatCards
          cards={[
            { label: "Delivered", value: c.delivered, note: `of ${n(c.sent)} sent` },
            { label: "Opened", value: c.opened, note: pct(c.opened, base) },
            { label: "Clicked", value: c.clicked, note: pct(c.clicked, base) },
            { label: "Meetings booked", value: c.meetings, tone: c.meetings ? "sage" : undefined },
            { label: "Forms filled", value: c.forms },
            { label: "Unsubscribed", value: c.unsubscribed, note: pct(c.unsubscribed, base) },
            { label: "Bounced or marked as spam", value: c.bounced + c.complained },
            ...(c.waiting ? [{ label: "Still to send", value: c.waiting }] : []),
          ]}
        />
        {d.versions?.length ? <Versions versions={d.versions} by={c.ab?.by === "opens" ? "opens" : "clicks"} /> : null}
        <div className="flex flex-wrap gap-4">
          {people("Booked a meeting", d.booked)}
          {people("Filled a form", d.filled)}
        </div>
        {d.links.length ? (
          <div className="rounded-lg bg-card px-4 py-3 shadow-rest">
            <span className="text-[14px] font-medium text-ink">Clicks by link</span>
            <div className="mt-3 flex flex-col gap-3">
              {d.links.map((l, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate text-text" title={l.url}>
                      {l.url.replace(/^https?:\/\//, "")}
                    </span>
                    <span className="shrink-0 text-muted tabular-nums">
                      {n(l.people)} {l.people === 1 ? "person" : "people"}
                      {l.clicks !== undefined ? ` · ${n(l.clicks)} ${l.clicks === 1 ? "click" : "clicks"}` : ""}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-signal-pale">
                    <div className="h-1.5 rounded-full bg-signal" style={{ width: `${Math.round((l.people / top) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Page>
  );
}

// Automations -------------------------------------------------------------------------------------------------------
// Every workflow, in folders, with one open beside them (src/components/app/workflows): emails, meeting reminders,
// texts and alerts. Workflows has no sidebar item of its own; its old addresses open here.

function Automations(props: ViewProps & { wf: string }) {
  const { sb, session, ws, navigate, wf } = props;
  return <WorkflowsView {...props} id={wf} describe={(done) => <Describe sb={sb} session={session} ws={ws.id} navigate={navigate} onDone={done} />} />;
}

/** Describe an automation: Tia builds a draft workflow from the words, which opens beside the others. */
function Describe({ sb, session, ws, navigate, onDone }: Pick<ViewProps, "sb" | "session" | "navigate"> & { ws: string; onDone?: () => void }) {
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const build = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ name: string; body: unknown }>(session, "/api/emails/automation", { workspaceId: ws, words });
      const saved = must(await sb.rpc("workflow_save", { p_ws: ws, p_id: null, p_name: r.name, p_draft: r.body, p_revision: null })) as { id: string };
      invalidate(`email_automations:${ws}`);
      onDone?.();
      navigate("workflows", saved.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-card p-3 shadow-rest">
      <label htmlFor="describe-automation" className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
        <AiMark size={13} />
        Describe a workflow
      </label>
      <textarea
        id="describe-automation"
        value={words}
        onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && words.trim().length >= 8 && !busy) void build();
        }}
        rows={3}
        placeholder="When someone signs up for the workshop, send what to bring two days before. Stop if they book a private class."
        className="w-full resize-none rounded-md bg-card px-3 py-2 text-[13.5px] text-ink shadow-input outline-none"
      />
      <ErrorNote message={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={() => void build()} busy={busy} disabled={words.trim().length < 8}>
          {busy ? "Building…" : "Build it"}
        </Button>
      </div>
    </div>
  );
}
