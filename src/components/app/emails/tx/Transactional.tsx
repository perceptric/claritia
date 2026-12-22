"use client";

// Emails › Transactional (docs/transactional-build.md): the emails an app sends through the API, like receipts and
// sign-in codes. The list with the picked email beside it, Logs, and one email's editor (Editor.tsx).

import { useRef, useState } from "react";
import { newBlock, newSection, readEmailDoc } from "@/lib/design/email/doc";
import { asWords, num, pct } from "@/lib/emails/txWords";
import { fillData } from "@/lib/workflows/merge";
import { askConfirm, askText } from "../../Dialogs";
import { MoreMenu } from "../../StatCards";
import { ToolIntro } from "../../ToolIntro";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, Page, Segmented, Td, Th, type ViewProps } from "../../ui";
import { ApiSheet } from "./ApiSheet";
import { Editor } from "./Editor";
import { LimitsSheet } from "./LimitsSheet";
import { Logs } from "./Logs";
import { TestSheet } from "./TestSheet";
import { Mail, Notice, senderOf, UsageTag, useCampaignPause, useKits, useTxEmails, useTxRow, useTxUsage, type TxEmail } from "./shared";

type Look = "emails" | "logs";
/** The list keeps its email beside it from this width, and its numbers too from 1000 (the classes below). */
const BESIDE = 700;
const NUMBERS = "@max-[560px]:hidden @min-[700px]:hidden @min-[1000px]:table-cell";

/** A new email: a heading and a text to write over. */
const starter = () => ({ ...readEmailDoc({}), sections: [newSection([newBlock("heading"), newBlock("text")])] });

export function Transactional(props: ViewProps & { open?: string; logs?: boolean; send?: string }) {
  return props.open ? <Editor key={props.open} {...props} open={props.open} /> : <Home {...props} />;
}

function Home(props: ViewProps & { logs?: boolean; send?: string }) {
  const { sb, session, ws, role, navigate, logs, send } = props;
  const emails = useTxEmails(sb, ws.id);
  const usage = useTxUsage(sb, ws.id);
  const campaigns = useCampaignPause(sb, ws.id);
  const kits = useKits(sb, ws.id);
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"limits" | "api" | "test" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = emails.data ?? [];
  const e = list.find((x) => x.id === picked) ?? list[0] ?? null;
  const row = useTxRow(sb, ws.id, logs ? null : (e?.id ?? null));
  const u = usage.data;

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    }
  };
  const changed = () => {
    invalidate(`tx_emails:${ws.id}`);
    invalidate(`sending_domains:${ws.id}`);
  };
  const add = () =>
    run(async () => {
      const name = (await askText("Name the email", { picture: "email", placeholder: "Order receipt", ok: "Create" }))?.trim();
      if (!name) return;
      setBusy(true);
      try {
        const made = must(await sb.rpc("transactional_new", { p_ws: ws.id, p_name: name, p_doc: starter() })) as { id: string };
        changed();
        navigate("emails", `transactional/${made.id}`);
      } finally {
        setBusy(false);
      }
    });
  const update = (x: TxEmail, v: { name?: string; slug?: string; archive?: boolean }) => sb.rpc("transactional_update", { p_ws: ws.id, p_id: x.id, p_name: v.name ?? x.name, p_slug: v.slug ?? null, p_archive: v.archive ?? false }).then(must).then(changed);
  const rename = (x: TxEmail) =>
    run(async () => {
      const name = (await askText("Rename the email", { picture: "email", initial: x.name, ok: "Save" }))?.trim();
      if (name && name !== x.name) await update(x, { name });
    });
  const changeId = (x: TxEmail) =>
    run(async () => {
      const slug = (await askText("Change the ID", { initial: x.slug, ok: "Save", body: "Calls with the old ID stop working." }))?.trim();
      if (slug && slug !== x.slug) await update(x, { slug });
    });
  const remove = (x: TxEmail) =>
    run(async () => {
      if (await askConfirm(`Remove ${x.name}?`, { body: "Calls that send it stop working. Its logs stay.", ok: "Remove", danger: true })) await update(x, { archive: true });
    });

  const newEmail = (
    <Button busy={busy} onClick={() => void add()}>
      New email
    </Button>
  );
  const notices = (
    <>
      {u?.paused ? (
        <Notice action={<Button size="sm" variant="ghost" onClick={() => setSheet("limits")}>See why</Button>}>
          <b className="font-medium">Transactional emails are paused.</b> New sends wait.
        </Notice>
      ) : campaigns.data?.paused ? (
        <Notice action={<Button size="sm" variant="ghost" onClick={() => setSheet("limits")}>See why</Button>}>
          <b className="font-medium">Campaigns are paused.</b> Transactional emails keep sending.
        </Notice>
      ) : null}
    </>
  );
  const problem = error || emails.error || usage.error;
  const empty = !!emails.data && !list.length && !logs;
  // One click shows it here, a click on the shown one opens it; narrow windows have no room beside, so it opens.
  const pick = (x: TxEmail) => (x.id === e?.id || (box.current?.offsetWidth ?? 0) < BESIDE ? navigate("emails", `transactional/${x.id}`) : setPicked(x.id));
  const from = e ? senderOf(e, u) : null;

  return (
    <Page
      title="Transactional"
      flush
      actions={
        empty ? undefined : (
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {u ? <UsageTag usage={u} onClick={() => setSheet("limits")} /> : null}
            <Segmented<Look>
              size="sm"
              label="View"
              value={logs ? "logs" : "emails"}
              onChange={(v) => navigate("emails", v === "logs" ? "transactional/logs" : "transactional")}
              options={[
                { value: "emails", label: "Emails" },
                { value: "logs", label: "Logs" },
              ]}
            />
            {newEmail}
          </span>
        )
      }
    >
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        {notices}
        <ErrorNote message={problem} onRetry={error ? undefined : () => (emails.reload(), usage.reload())} onClose={error ? () => setError("") : undefined} className="m-4" />
        {!emails.data ? (
          emails.error ? null : (
            <Loading />
          )
        ) : logs ? (
          <Logs sb={sb} session={session} ws={ws} navigate={navigate} emails={list} open={send} />
        ) : empty ? (
          <ToolIntro drawing="campaigns" mini="chat" title="Send emails from your app" lead="Receipts, sign-in codes and shipping updates. Design them here, then send them with one API call." action={newEmail} />
        ) : (
          <div ref={box} className="@container flex min-h-0 min-w-0 flex-1">
            <div className="min-h-0 min-w-0 flex-1 overflow-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <Th>Email</Th>
                    <Th className="text-right @min-[700px]:hidden @min-[1000px]:table-cell">Sent, 30 days</Th>
                    <Th className={`text-right ${NUMBERS}`}>Opened</Th>
                    <Th className={`text-right ${NUMBERS}`}>Clicked</Th>
                    <Th className={`text-right ${NUMBERS}`}>Not delivered</Th>
                    <Th className="w-12">
                      <span className="sr-only">More</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id} onClick={() => pick(x)} aria-selected={x.id === e?.id} className={`cursor-pointer hover:bg-hover ${x.id === e?.id ? "@min-[700px]:bg-hover" : ""}`}>
                      <Td className="py-2.5 whitespace-normal">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <button type="button" className="min-w-0 text-left font-medium text-ink [overflow-wrap:anywhere]">
                            {x.name}
                          </button>
                          {x.marketing ? <Badge tone="violet">Marketing</Badge> : null}
                          {x.sender_state === "no_domain" ? <Badge tone="amber">Domain not ready</Badge> : x.sender_state === "no_sender" ? <Badge tone="amber">No sender</Badge> : null}
                        </span>
                        <code className="block font-mono text-[12px] text-muted [overflow-wrap:anywhere]">{x.slug}</code>
                      </Td>
                      <Td className="text-right tabular-nums @min-[700px]:hidden @min-[1000px]:table-cell">{num(x.sends)}</Td>
                      <Td className={`text-right tabular-nums ${NUMBERS}`}>{pct(x.opened, x.delivered)}</Td>
                      <Td className={`text-right tabular-nums ${NUMBERS}`}>{pct(x.clicked, x.delivered)}</Td>
                      <Td className={`text-right tabular-nums ${NUMBERS}`}>{x.failed ? num(x.failed) : ""}</Td>
                      <Td>
                        <MoreMenu
                          label={`More for ${x.name}`}
                          items={[
                            { label: "Edit", run: () => navigate("emails", `transactional/${x.id}`) },
                            { label: "Rename", run: () => void rename(x) },
                            { label: "Change ID", run: () => void changeId(x) },
                            { label: "Remove", danger: true, run: () => void remove(x) },
                          ]}
                        />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {e ? (
              <aside aria-label={e.name} className="hidden w-[min(440px,56%)] shrink-0 flex-col border-l border-line @min-[700px]:flex">
                <div className="flex min-w-0 flex-col gap-0.5 border-b border-line px-5 py-3">
                  <span className="text-[13px] font-medium text-ink [overflow-wrap:anywhere]">{fillData(e.subject, asWords(row.data?.sample_data)) || "No subject"}</span>
                  <span className="text-[12.5px] text-muted [overflow-wrap:anywhere]">{from?.email ? `${from.name} <${from.email}>` : "No sender yet"}</span>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto bg-paper p-5">{row.data && row.data.id === e.id && kits.data ? <Mail row={row.data} kits={kits.data} data={row.data.sample_data} title={e.name} /> : <Loading />}</div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
                  <Button onClick={() => navigate("emails", `transactional/${e.id}`)}>Edit</Button>
                  <Button variant="ghost" onClick={() => setSheet("api")}>
                    API
                  </Button>
                  <Button variant="ghost" onClick={() => setSheet("test")}>
                    Test
                  </Button>
                </div>
              </aside>
            ) : null}
          </div>
        )}
      </div>
      {sheet === "limits" && u ? <LimitsSheet sb={sb} ws={ws} role={role} usage={u} navigate={navigate} onClose={() => setSheet(null)} /> : null}
      {sheet === "api" && e ? <ApiSheet key={e.id} session={session} ws={ws} role={role} email={e} sample={row.data?.sample_data ?? null} onClose={() => setSheet(null)} /> : null}
      {sheet === "test" && e ? <TestSheet key={e.id} sb={sb} session={session} ws={ws} navigate={navigate} email={e} sample={row.data?.sample_data ?? null} onClose={() => setSheet(null)} /> : null}
    </Page>
  );
}
