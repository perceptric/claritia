"use client";

// Transactional emails (docs/transactional-build.md, docs/transactional-workflows.md) are rows in Emails › Workflows.
// What opens from there: one email's editor (Editor.tsx), and Logs, every transactional email that went, from a
// workflow or by its ID, with the month's use and why sending is paused.

import { useState } from "react";
import { Button, ErrorNote, Page, type ViewProps } from "../../ui";
import { Editor } from "./Editor";
import { LimitsSheet } from "./LimitsSheet";
import { Logs } from "./Logs";
import { Notice, UsageTag, useCampaignPause, useTxEmails, useTxUsage } from "./shared";

export function Transactional(props: ViewProps & { open?: string; send?: string }) {
  return props.open ? <Editor key={props.open} {...props} open={props.open} /> : <LogsPage {...props} />;
}

function LogsPage({ sb, session, ws, role, navigate, send }: ViewProps & { send?: string }) {
  const emails = useTxEmails(sb, ws.id);
  const usage = useTxUsage(sb, ws.id);
  const campaigns = useCampaignPause(sb, ws.id);
  const [limits, setLimits] = useState(false);
  const u = usage.data;
  const why = (
    <Button size="sm" variant="ghost" onClick={() => setLimits(true)}>
      View details
    </Button>
  );
  return (
    <Page title="Logs" back={{ label: "Workflows", onClick: () => navigate("workflows") }} flush actions={u ? <UsageTag usage={u} onClick={() => setLimits(true)} /> : undefined}>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        {u?.paused ? (
          <Notice action={why}>
            <b className="font-medium">Transactional emails are paused.</b> New emails are held.
          </Notice>
        ) : campaigns.data?.paused ? (
          <Notice action={why}>
            <b className="font-medium">Campaigns are paused.</b> Transactional emails aren&apos;t affected.
          </Notice>
        ) : null}
        <ErrorNote message={emails.error || usage.error} onRetry={() => (emails.reload(), usage.reload())} className="m-4" />
        <Logs sb={sb} session={session} ws={ws} navigate={navigate} emails={emails.data ?? []} open={send} />
      </div>
      {limits && u ? <LimitsSheet sb={sb} ws={ws} role={role} usage={u} navigate={navigate} onClose={() => setLimits(false)} /> : null}
    </Page>
  );
}
