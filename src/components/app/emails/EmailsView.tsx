"use client";

// Emails (docs/email-studio-plan.md Part 1, docs/redesign-plan.md): routes Campaigns (Campaigns.tsx), Performance
// (Analytics.tsx), Workflows (../workflows), Audiences (AudiencesView.tsx), the campaign canvas and a campaign's
// results page.

import { useState } from "react";
import { emailsPage, EMAILS_TABS } from "@/lib/nav";
import { StatCards } from "../StatCards";
import { AiMark } from "../Ai";
import { AudiencesPage } from "./AudiencesView";
import { EmailCanvasPage, UNGROUPED } from "./canvas/EmailCanvasPage";
import { Campaigns, CAMPAIGN_LABEL, CAMPAIGN_TONE, type Campaign } from "./Campaigns";
import { WorkflowsView } from "../workflows/WorkflowsView";
import { CampaignPage } from "./campaign/CampaignPage";
import { AnalyticsPage } from "./Analytics";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, Page, postJson, Section, Td, Th, timeAgo, useQuery, type ViewProps } from "../ui";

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
        <CampaignPage key={p.open} {...props} emailId={p.open} tab={p.tab} />
      ) : (
        <Campaigns {...props} />
      )}
    </Section>
  );
}

const n = (x: number) => x.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : "");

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
      <Page title="Campaign" back={{ label: "Campaigns", onClick: () => navigate("emails", "campaigns") }}>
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
  const back = { label: "Campaigns", onClick: () => navigate("emails", "campaigns") };
  if (r.error) return <ErrorNote message={r.error} onRetry={r.reload} />;
  if (!r.loaded) return <Loading />;
  const d = r.data;
  const c = d?.counts;
  if (!d || !c)
    return (
      <Page title="Campaign" back={back}>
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
      well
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
                      {l.clicks !== undefined ? `, ${n(l.clicks)} ${l.clicks === 1 ? "click" : "clicks"}` : ""}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-paper-deep">
                    <div className="h-1.5 rounded-full bg-ink" style={{ width: `${Math.round((l.people / top) * 100)}%` }} />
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
