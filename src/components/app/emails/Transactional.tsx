"use client";

// Email › Transactional (docs/audienceful-gaps-plan.md G6): the one-off emails an app sends through the API or Claude
// (a receipt, a reset link, a welcome). Emails: each with its ID for the API and its last 7 days; Edit opens them on
// their own canvas, API shows the call to make. Logs: every send, newest first, with what happened to it.

import { useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { Code, Plus } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { ToolIntro } from "../ToolIntro";
import { Button, ErrorNote, errorText, invalidate, Loading, must, Page, Segmented, Td, Th, timeAgo, useQuery, type ViewProps } from "../ui";
import { n, pct } from "./newsletterParts";
import { ApiSheet } from "./TxApiSheet";
import { Approve } from "./TxApprove";
import { Logs } from "./TxLogs";
import { Requests } from "./TxRequests";

type TxEmail = { id: string; name: string; slug: string; subject: string; updated_at: string; sends: number; opened: number; clicked: number; failed: number };
type Tab = "emails" | "logs" | "requests";
const TABS: { value: Tab; label: string; route: string }[] = [
  { value: "emails", label: "Emails", route: "transactional" },
  { value: "logs", label: "Logs", route: "transactional/logs" },
  { value: "requests", label: "API requests", route: "transactional/requests" },
];

const starter = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("heading"), newBlock("text")])] });
const overviewKey = (ws: string) => `tx_overview:${ws}`;

export function Transactional({ sb, ws, session, navigate, tx, open }: ViewProps & { tx?: string; open?: string }) {
  const list = useQuery(overviewKey(ws.id), async () => (must(await sb.rpc("transactional_overview", { p_ws: ws.id })) ?? []) as TxEmail[]);
  const [error, setError] = useState("");
  const tab: Tab = tx === "logs" || tx === "requests" ? tx : "emails";
  const showing = tx && !["logs", "requests", "approve"].includes(tx) ? list.data?.find((e) => e.id === tx) : undefined;
  const approve = tx === "approve" && open ? <Approve session={session} wsId={ws.id} token={open} onClose={() => navigate("emails", "transactional/logs")} /> : null;
  const add = async () => {
    const name = await askText("New transactional email", { placeholder: "Order receipt", ok: "Create" });
    if (!name) return;
    setError("");
    try {
      must(await sb.rpc("transactional_new", { p_ws: ws.id, p_name: name, p_doc: starter() }));
      invalidate(overviewKey(ws.id));
      navigate("emails", "campaigns/group/transactional");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const update = async (e: TxEmail, patch: { name?: string; slug?: string; archive?: boolean }) => {
    setError("");
    try {
      must(await sb.rpc("transactional_update", { p_ws: ws.id, p_id: e.id, p_name: patch.name ?? null, p_slug: patch.slug ?? null, p_archive: !!patch.archive }));
      list.reload();
    } catch (err) {
      setError(errorText(err));
    }
  };
  const newButton = (
    <Button onClick={() => void add()}>
      <Plus size={14} />
      New email
    </Button>
  );
  if (!list.data) return <Loading />;
  if (!list.data.length && tab === "emails")
    return (
      <Page title="Transactional">
        <ErrorNote message={error} />
        <ToolIntro title={"Send emails from your app.\nReceipts, reset links, welcomes."} lead="Write each email on the canvas, then send it with one API call or from Claude." action={newButton} sketch="envelopes" />
        {approve}
      </Page>
    );
  return (
    <Page
      title="Transactional"
      actions={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Segmented value={tab} options={TABS.map((t) => ({ value: t.value, label: t.label }))} onChange={(v) => navigate("emails", TABS.find((t) => t.value === v)?.route ?? "transactional")} />
          {newButton}
        </div>
      }
    >
      <ErrorNote message={error} />
      {tab === "logs" ? <Logs sb={sb} session={session} wsId={ws.id} emails={list.data} open={open} navigate={navigate} /> : null}
      {tab === "requests" ? <Requests sb={sb} wsId={ws.id} /> : null}
      {tab === "emails" ? (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[720px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="pl-5">Email</Th>
                <Th>ID</Th>
                <Th className="text-right">Sent, 7 days</Th>
                <Th className="text-right">Opened</Th>
                <Th className="text-right">Clicked</Th>
                <Th className="text-right">Not delivered</Th>
                <Th className="pr-5 text-right">{""}</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <Td className="pl-5">
                    <div className="min-w-0 font-medium text-ink wrap-break-word">{e.name}</div>
                    <div className="text-[12px] text-muted">Edited {timeAgo(e.updated_at)}</div>
                  </Td>
                  <Td>
                    <code className="font-mono text-[12px] text-body">{e.slug}</code>
                  </Td>
                  <Td className="text-right tabular-nums">{n(e.sends)}</Td>
                  <Td className="text-right tabular-nums">{pct(e.opened, e.sends)}</Td>
                  <Td className="text-right tabular-nums">{pct(e.clicked, e.sends)}</Td>
                  <Td className="text-right tabular-nums">{e.failed ? n(e.failed) : ""}</Td>
                  <Td className="pr-5">
                    <div className="flex min-w-0 flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => navigate("emails", "campaigns/group/transactional")}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => navigate("emails", `transactional/${e.id}`)}>
                        <Code size={13} />
                        API
                      </Button>
                      <EmailMenu email={e} onUpdate={(p) => void update(e, p)} />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {showing ? <ApiSheet sb={sb} wsId={ws.id} emailId={showing.id} onClose={() => navigate("emails", "transactional")} /> : null}
      {approve}
    </Page>
  );
}

function EmailMenu({ email, onUpdate }: { email: TxEmail; onUpdate: (p: { name?: string; slug?: string; archive?: boolean }) => void }) {
  return (
    <Select<string>
      value=""
      ariaLabel="More"
      plainPlaceholder
      placeholder="More"
      align="right"
      className="h-7 rounded-sm px-3 text-[12.5px] shadow-outline"
      options={[
        { value: "rename", label: "Rename" },
        { value: "slug", label: "Change ID", hint: "Calls with the old ID stop working" },
        { value: "remove", label: "Remove" },
      ]}
      onChange={(v) =>
        void (async () => {
          if (v === "rename") {
            const name = await askText("Rename", { initial: email.name, ok: "Save" });
            if (name) onUpdate({ name });
          } else if (v === "slug") {
            const slug = await askText("Change ID", { initial: email.slug, ok: "Save" });
            if (slug) onUpdate({ slug });
          } else if (v === "remove" && (await askConfirm(`Remove ${email.name}?`, { body: "Calls that send it stop working. Its sends stay in Logs.", ok: "Remove", danger: true }))) onUpdate({ archive: true });
        })()
      }
    />
  );
}
