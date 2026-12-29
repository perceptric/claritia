"use client";

// The Test tab for a transactional email (docs/transactional-workflows.md): the email filled with the details typed
// here, and Send test, which sends it for real through the transactional sender. Tests are marked and count toward no
// limit. Nothing here is saved.

import { useMemo, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { sendState } from "@/lib/emails/txWords";
import { fillData } from "@/lib/workflows/merge";
import { designOf, type EmailStep } from "@/lib/workflows/stepEmails";
import { sampleData, testDetails } from "@/lib/workflows/sampleData";
import type { Body } from "@/lib/workflows/types";
import type { CanvasKit } from "../emails/canvas/preview";
import { CARD, Mail } from "../emails/tx/shared";
import { FieldName } from "../fieldIcons";
import { useNow } from "../people";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, must, postJson, usePoll, useQuery, type ViewProps } from "../ui";

type Sent = { to: string; id: string; status: string };
const LANDED = new Set(["delivered", "bounced", "complained", "rejected", "failed", "skipped"]);

export function TxTest({ sb, session, ws, workflowId, body, step, kits, navigate }: { sb: SupabaseClient; session: Session; ws: string; workflowId: string; body: Body; step: EmailStep; kits: CanvasKit[]; navigate: ViewProps["navigate"] }) {
  const now = useNow();
  const [to, setTo] = useState(session.user?.email ?? "");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<Sent[]>([]);
  // This email's own details, not the whole workflow's.
  const own = useMemo(() => ({ trigger: body.trigger, tx: body.tx, steps: [{ ...step, tx: true }] }), [body.trigger, body.tx, step]);
  const details = useMemo(() => testDetails(own), [own]);
  const samples = useMemo(() => sampleData(own), [own]);
  const data = { ...samples, ...typed };
  const doc = useMemo(() => designOf(step.email), [step.email]);
  const ids = sent.map((s) => s.id);
  const live = useQuery(ids.length ? `tx_test:${ids.join()}` : null, async () => (must(await sb.from("email_messages").select("id, status, skip_reason, error, send_after").eq("workspace_id", ws).in("id", ids)) ?? []) as { id: string; status: string; skip_reason: string | null; error: string | null; send_after: string | null }[]);
  usePoll(live.reload, !!ids.length && !(live.data ?? []).every((m) => LANDED.has(m.status)), { every: 2500, backoff: 1.3, max: 15_000, stopAfter: 3 * 60_000 });

  const send = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await postJson<{ sent: Sent[] }>(session, "/api/workflows/test", {
        workflowId,
        subject: step.email.subject,
        preheader: step.email.preheader,
        doc,
        hide: body.tx?.hide ?? true,
        to: to.split(/[\s,;]+/).filter(Boolean),
        data,
      });
      setSent(r.sent);
      invalidate(`tx_logs:${ws}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-5" data-tx-test="">
      <Field label="To">
        <Input value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void send()} autoCapitalize="none" spellCheck={false} />
      </Field>
      {details.length ? (
        <div className="flex min-w-0 flex-col gap-2">
          <FieldName>Details</FieldName>
          {details.map((d) => (
            <label key={d.key} className="flex min-w-0 flex-col gap-1">
              <code className="min-w-0 font-mono text-[13px] [overflow-wrap:anywhere] text-body">{d.key}</code>
              <Input value={data[d.key]} onChange={(e) => setTyped({ ...typed, [d.key]: e.target.value })} aria-label={d.key} />
            </label>
          ))}
        </div>
      ) : null}
      <div>
        <Button busy={busy} disabled={!to.trim()} onClick={() => void send()}>
          Send test
        </Button>
      </div>
      <ErrorNote message={error} />
      {/domain|sender|From address/i.test(error) ? (
        <div>
          <Button size="sm" variant="ghost" onClick={() => navigate("emails", "domains")}>
            Open Domains
          </Button>
        </div>
      ) : null}
      {sent.length ? (
        <ul aria-live="polite" className={`${CARD} m-0 list-none p-0`}>
          {sent.map((s) => {
            const m = live.data?.find((x) => x.id === s.id);
            const st = m ? sendState(m, now) : s.status === "skipped" ? { label: "Blocked", tone: "amber" as const } : { label: "Queued", tone: "gray" as const };
            return (
              <li key={s.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.to}</span>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </span>
                <Button size="sm" variant="plain" onClick={() => navigate("emails", `transactional/logs/${s.id}`)}>
                  Open in Logs
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-[14px] font-medium [overflow-wrap:anywhere] text-ink">{fillData(step.email.subject, data) || "No subject"}</span>
        <Mail row={{ doc, status: "draft", html: "" }} kits={kits} data={data} title="The email" />
      </div>
    </div>
  );
}
