"use client";

// Email › Transactional (docs/audienceful-gaps-plan.md G6): the one-off emails an app sends through the API or Claude
// (a receipt, a reset link, a welcome). Emails: each with its ID for the API and its last 7 days; Edit opens them on
// their own canvas, API shows the call to make. Logs: every send, newest first, with what happened to it.
// v2 (docs/transactional-newsletter-v4-plan.md T6, T8, T9): this month's sends against the plan, Send test (up to 5
// addresses, not counted) and the Marketing switch on each email.

import { useEffect, useState } from "react";
import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { Code, Gauge, Megaphone, Plus, Send } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, Loading, must, Page, postJson, Segmented, Td, Th, timeAgo, useQuery, type Tone, type ViewProps } from "../ui";
import { n, pct } from "./newsletterParts";
import { ApiSheet } from "./TxApiSheet";
import { Approve } from "./TxApprove";
import { Logs } from "./TxLogs";
import { Requests } from "./TxRequests";

type TxEmail = { id: string; name: string; slug: string; subject: string; updated_at: string; sends: number; opened: number; clicked: number; failed: number; marketing?: boolean };
type Usage = { sends: number; cap: number; stops: boolean };
type Patch = { name?: string; slug?: string; archive?: boolean };
const TEST_MAX = 5;
const NEAR = 0.8;
type Tab = "emails" | "logs" | "requests";
const TABS: { value: Tab; label: string; route: string }[] = [
  { value: "emails", label: "Emails", route: "transactional" },
  { value: "logs", label: "Logs", route: "transactional/logs" },
  { value: "requests", label: "API requests", route: "transactional/requests" },
];

const starter = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("heading"), newBlock("text")])] });
const overviewKey = (ws: string) => `tx_overview:${ws}`;

export function Transactional({ sb, session, ws, navigate, tx, open }: ViewProps & { tx?: string; open?: string }) {
  const list = useQuery(overviewKey(ws.id), async () => (must(await sb.rpc("transactional_overview", { p_ws: ws.id })) ?? []) as TxEmail[]);
  // This month's sends against the plan (199): hidden until that migration has run.
  const usage = useQuery(`tx_usage:${ws.id}`, async () => {
    const r = await sb.rpc("transactional_usage", { p_ws: ws.id });
    return r.error ? null : (r.data as Usage);
  });
  const [error, setError] = useState("");
  const [testing, setTesting] = useState<TxEmail | null>(null);
  const marketing = async (e: TxEmail, on: boolean) => {
    setError("");
    try {
      must(await sb.rpc("transactional_marketing", { p_ws: ws.id, p_id: e.id, p_on: on }));
      list.reload();
    } catch (err) {
      setError(errorText(err));
    }
  };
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
  const update = async (e: TxEmail, patch: Patch) => {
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
          {usage.data ? <UsageTag u={usage.data} /> : null}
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
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 font-medium text-ink wrap-break-word">{e.name}</span>
                      {e.marketing ? (
                        <Badge tone="violet">
                          <Megaphone size={11} />
                          Marketing
                        </Badge>
                      ) : null}
                    </div>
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
                      <Button size="sm" variant="ghost" onClick={() => setTesting(e)}>
                        <Send size={13} />
                        Test
                      </Button>
                      <EmailMenu email={e} onUpdate={(p) => void update(e, p)} onMarketing={(on) => void marketing(e, on)} />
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
      {testing ? <TestSheet sb={sb} email={testing} session={session} wsId={ws.id} onClose={() => setTesting(null)} /> : null}
    </Page>
  );
}

function EmailMenu({ email, onUpdate, onMarketing }: { email: TxEmail; onUpdate: (p: Patch) => void; onMarketing: (on: boolean) => void }) {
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
        email.marketing ? { value: "marketing_off", label: "Turn off marketing rules" } : { value: "marketing_on", label: "Use marketing rules", hint: "Skips unsubscribed people, adds the footer" },
        { value: "remove", label: "Remove" },
      ]}
      onChange={(v) =>
        void (async () => {
          if (v === "marketing_on" || v === "marketing_off") onMarketing(v === "marketing_on");
          else if (v === "rename") {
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

/** This month's transactional sends against the plan. Amber from 80%; red when Free has none left. */
function UsageTag({ u }: { u: Usage }) {
  const share = u.cap ? u.sends / u.cap : 0;
  const tone: Tone = share >= 1 && u.stops ? "red" : share >= NEAR ? "amber" : "gray";
  return (
    <span title="Transactional sends this month">
      <Badge tone={tone}>
        <Gauge size={11} />
        {`${n(u.sends)} / ${n(u.cap)}`}
      </Badge>
    </span>
  );
}

/** Send test (T6): up to 5 addresses, yours first, and the data to fill in. Not counted, sent again each time. */
function TestSheet({ sb, email, session, wsId, onClose }: { sb: ViewProps["sb"]; email: TxEmail; session: ViewProps["session"]; wsId: string; onClose: () => void }) {
  const [to, setTo] = useState<string[]>([session.user.email ?? ""]);
  const [data, setData] = useState("{\n  \n}");
  // The sample event (T5) fills the data once it loads.
  useEffect(() => {
    void (async () => {
      const r = await sb.from("emails").select("sample_data").eq("workspace_id", wsId).eq("id", email.id).maybeSingle();
      const sample = (r.data as { sample_data: Record<string, unknown> | null } | null)?.sample_data;
      if (sample && Object.keys(sample).length) setData((d) => (d.trim() === "{\n  \n}".trim() || d.replace(/\s/g, "") === "{}" ? JSON.stringify(sample, null, 2) : d));
    })();
  }, [sb, wsId, email.id]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ to: string; status: string }[] | null>(null);
  const send = async () => {
    setError("");
    setDone(null);
    let parsed: unknown = {};
    try {
      parsed = data.trim() ? JSON.parse(data) : {};
    } catch {
      return setError("Data must be JSON, like { \"order\": \"1042\" }.");
    }
    setBusy(true);
    try {
      const r = await postJson<{ sent: { to: string; status: string }[] }>(session, "/api/emails/transactional/test", { workspaceId: wsId, emailId: email.id, to: to.map((x) => x.trim()).filter(Boolean), data: parsed });
      setDone(r.sent);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={`Test ${email.name}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="plain" onClick={onClose}>
            Close
          </Button>
          <Button busy={busy} onClick={() => void send()}>
            <Send size={13} />
            Send test
          </Button>
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-medium text-body">To</span>
          {to.map((v, i) => (
            <Input key={i} type="email" value={v} placeholder="ana@example.com" aria-label={`Address ${i + 1}`} onChange={(e) => setTo((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          {to.length < TEST_MAX ? (
            <div>
              <Button size="sm" variant="plain" onClick={() => setTo((l) => [...l, ""])}>
                <Plus size={13} />
                Add address
              </Button>
            </div>
          ) : null}
        </div>
        <Field label="Data">
          <textarea value={data} onChange={(e) => setData(e.target.value)} rows={6} spellCheck={false} className="w-full rounded-md bg-card px-3 py-2 font-mono text-[12.5px] text-ink shadow-input outline-none" />
        </Field>
        <ErrorNote message={error} />
        {done ? (
          <ul className="anim-rise-sm m-0 flex list-none flex-col gap-1.5 p-0">
            {done.map((d) => (
              <li key={d.to} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
                <span className="min-w-0 break-all text-ink">{d.to}</span>
                <Badge tone={d.status === "suppressed" ? "amber" : "green"}>{d.status === "suppressed" ? "Blocked" : "Sent"}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Sheet>
  );
}
