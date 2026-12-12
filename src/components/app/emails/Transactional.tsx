"use client";

// Email › Transactional (docs/audienceful-gaps-plan.md G6): the one-off emails an app sends through the API or Claude
// (a receipt, a reset link, a welcome). Emails: each with its ID for the API and its last 7 days; Edit opens them on
// their own canvas, API shows the call to make. Logs: every send, newest first, with what happened to it.

import { useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { Code, Plus } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { CodeBox } from "../SharePieces";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, Page, Segmented, Td, Th, timeAgo, useQuery, type Tone, type ViewProps } from "../ui";
import { n, origin, pct } from "./newsletterParts";

type TxEmail = { id: string; name: string; slug: string; subject: string; updated_at: string; sends: number; opened: number; clicked: number; failed: number };
type Log = { id: string; to_email: string; status: string; skip_reason: string | null; error: string | null; created_at: string; sent_at: string | null; first_open_at: string | null; first_click_at: string | null; email_id: string };

const STATUS_TONE: Record<string, Tone> = { delivered: "green", sent: "green", queued: "gray", sending: "amber", bounced: "red", complained: "red", rejected: "red", failed: "red", skipped: "amber", unknown: "amber" };
const STATUS_LABEL: Record<string, string> = { delivered: "Delivered", sent: "Sent", queued: "Queued", sending: "Sending", bounced: "Bounced", complained: "Spam", rejected: "Rejected", failed: "Failed", skipped: "Not sent", unknown: "Unknown" };
const LOG_LIMIT = 200;
const ALL = "";

const starter = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("heading"), newBlock("text")])] });
const overviewKey = (ws: string) => `tx_overview:${ws}`;

export function Transactional({ sb, ws, navigate, tx }: ViewProps & { tx?: string }) {
  const list = useQuery(overviewKey(ws.id), async () => (must(await sb.rpc("transactional_overview", { p_ws: ws.id })) ?? []) as TxEmail[]);
  const [error, setError] = useState("");
  const tab = tx === "logs" ? "logs" : "emails";
  const showing = tx && tx !== "logs" ? list.data?.find((e) => e.id === tx) : undefined;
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
      </Page>
    );
  return (
    <Page
      title="Transactional"
      actions={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Segmented value={tab} options={[{ value: "emails", label: "Emails" }, { value: "logs", label: "Logs" }]} onChange={(v) => navigate("emails", v === "logs" ? "transactional/logs" : "transactional")} />
          {newButton}
        </div>
      }
    >
      <ErrorNote message={error} />
      {tab === "logs" ? (
        <Logs sb={sb} wsId={ws.id} emails={list.data} />
      ) : (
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
      )}
      {showing ? <ApiSheet email={showing} onClose={() => navigate("emails", "transactional")} /> : null}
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
      className="h-7 rounded-full px-3 text-[12.5px] shadow-outline"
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

/** The call to send one email, with its data fields filled in as examples. */
function ApiSheet({ email, onClose }: { email: TxEmail; onClose: () => void }) {
  const body = JSON.stringify({ email: email.slug, to: "ana@example.com", data: {}, idempotency_key: "order-1042" }, null, 2);
  const curl = `curl ${origin()}/api/v1/emails/send \\\n  -H "Authorization: Bearer $CLARITIA_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
  return (
    <Sheet title={`Send ${email.name}`} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        <CodeBox code={curl} label="curl" />
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[13px] leading-[1.5] text-body">
          <li>Make an API key in Settings, API keys.</li>
          <li>data fills the email&apos;s {"{{fields}}"}. A field with no fallback must be sent.</li>
          <li>The same idempotency_key sends once, however often it&apos;s called.</li>
          <li>From Claude: ask it to send {email.slug} to someone.</li>
        </ul>
      </div>
    </Sheet>
  );
}

function Logs({ sb, wsId, emails }: { sb: ViewProps["sb"]; wsId: string; emails: TxEmail[] }) {
  const [only, setOnly] = useState(ALL);
  const ids = only ? [only] : emails.map((e) => e.id);
  const logs = useQuery(`tx_logs:${wsId}:${only}`, async () =>
    ids.length
      ? ((must(
          await sb
            .from("email_messages")
            .select("id, to_email, status, skip_reason, error, created_at, sent_at, first_open_at, first_click_at, email_id")
            .eq("workspace_id", wsId)
            .in("email_id", ids)
            .order("created_at", { ascending: false })
            .limit(LOG_LIMIT),
        ) ?? []) as Log[])
      : [],
  );
  const nameOf = new Map(emails.map((e) => [e.id, e.name]));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select<string> value={only} ariaLabel="Email" className="h-9 rounded-full px-3 shadow-outline" options={[{ value: ALL, label: "Every email" }, ...emails.map((e) => ({ value: e.id, label: e.name }))]} onChange={setOnly} />
      </div>
      {!logs.data ? (
        <Loading />
      ) : !logs.data.length ? (
        <p className="text-[13px] text-muted">No sends yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[760px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th className="pl-5">To</Th>
                <Th>Email</Th>
                <Th>Status</Th>
                <Th>Sent</Th>
                <Th>Opened</Th>
                <Th className="pr-5">Clicked</Th>
              </tr>
            </thead>
            <tbody>
              {logs.data.map((m) => (
                <tr key={m.id}>
                  <Td className="max-w-[260px] truncate pl-5">
                    <span title={m.to_email}>{m.to_email}</span>
                  </Td>
                  <Td className="wrap-break-word">{nameOf.get(m.email_id) ?? ""}</Td>
                  <Td>
                    <span title={m.skip_reason ?? m.error ?? undefined}>
                      <Badge tone={STATUS_TONE[m.status] ?? "gray"}>{STATUS_LABEL[m.status] ?? m.status}</Badge>
                    </span>
                  </Td>
                  <Td className="text-muted">{timeAgo(m.sent_at ?? m.created_at)}</Td>
                  <Td className="text-muted">{m.first_open_at ? timeAgo(m.first_open_at) : ""}</Td>
                  <Td className="pr-5 text-muted">{m.first_click_at ? timeAgo(m.first_click_at) : ""}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
