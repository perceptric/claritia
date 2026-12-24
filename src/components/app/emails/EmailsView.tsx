"use client";

// Emails (docs/email-studio-plan.md Part 1, docs/redesign-plan.md): routes Campaigns (Campaigns.tsx), Performance
// (Analytics.tsx), Workflows (../workflows), Audiences (AudiencesView.tsx), transactional emails' editor and Logs (tx), Domains (domains), the campaign canvas and a campaign's own
// page (campaign/CampaignPage.tsx).

import { useState } from "react";
import { emailsPage, EMAILS_TABS } from "@/lib/nav";
import { AudiencesPage } from "./AudiencesView";
import { EmailCanvasPage } from "./canvas/EmailCanvasPage";
import { Campaigns } from "./Campaigns";
import { BoxIcon } from "../fieldIcons";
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
        <Transactional {...props} open={p.open} send={p.send} />
      ) : p.page === "domains" ? (
        <Domains {...props} open={p.open} adding={p.adding} />
      ) : p.group ? (
        <EmailCanvasPage key={p.group} {...props} groupId={p.group} pick={typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("pick")} />
      ) : p.open && p.tab === "design" ? (
        // A campaign's Design tab is the full-window editor on its one email.
        <EmailCanvasPage key={`em:${p.open}`} {...props} groupId={`em:${p.open}`} />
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
  return <WorkflowsView {...props} id={wf} describe={(done, tx) => <Describe sb={sb} session={session} ws={ws.id} navigate={navigate} onDone={done} tx={tx} />} />;
}

/** Describe an automation, or a transactional email (`tx`): Tia builds a draft workflow from the words, which opens beside the others. */
function Describe({ sb, session, ws, navigate, onDone, tx = false }: Pick<ViewProps, "sb" | "session" | "navigate"> & { ws: string; onDone?: () => void; tx?: boolean }) {
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const build = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ name: string; body: unknown }>(session, "/api/emails/automation", { workspaceId: ws, words, tx });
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
    <div className="flex flex-col gap-3">
      <BoxIcon label="Trigger" tall>
        <textarea
          aria-label="Describe a workflow"
          autoFocus
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && words.trim().length >= 8 && !busy) void build();
          }}
          rows={5}
          placeholder={tx ? "When a user requests to sign in, send a code that expires after 10 minutes." : "When a contact registers for the workshop, send a preparation guide two days before. Stop if they book a private class."}
          className="w-full resize-none rounded-lg bg-card pr-3.5 pl-10 py-3 text-[14px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint focus:shadow-input-hover"
        />
      </BoxIcon>
      <ErrorNote message={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => void build()} busy={busy} disabled={words.trim().length < 8}>
          {busy ? "Building…" : "Create"}
        </Button>
      </div>
    </div>
  );
}
