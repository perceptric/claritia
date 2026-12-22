"use client";

// Emails (docs/email-studio-plan.md Part 1, docs/redesign-plan.md): routes Campaigns (Campaigns.tsx), Performance
// (Analytics.tsx), Workflows (../workflows), Audiences (AudiencesView.tsx), Transactional (tx), Domains (domains), the campaign canvas and a campaign's own
// page (campaign/CampaignPage.tsx).

import { useState } from "react";
import { emailsPage, EMAILS_TABS } from "@/lib/nav";
import { AiMark } from "../Ai";
import { AudiencesPage } from "./AudiencesView";
import { EmailCanvasPage } from "./canvas/EmailCanvasPage";
import { Campaigns } from "./Campaigns";
import { WorkflowsView } from "../workflows/WorkflowsView";
import { CampaignPage } from "./campaign/CampaignPage";
import { AnalyticsPage } from "./Analytics";
import { Domains } from "./domains/Domains";
import { Transactional } from "./tx/Transactional";
import { Button, ErrorNote, errorText, invalidate, must, postJson, Section, type ViewProps } from "../ui";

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
      ) : p.page === "transactional" ? (
        <Transactional {...props} open={p.open} logs={p.logs} send={p.send} />
      ) : p.page === "domains" ? (
        <Domains {...props} open={p.open} />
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

// Automations -------------------------------------------------------------------------------------------------------
// Every workflow, in folders, with one open beside them (src/components/app/workflows): emails,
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
