"use client";

// Email › Transactional › Approve (docs/transactional-newsletter-v4-plan.md T12): what an agent asked to send, from
// the link in its answer. An owner sends it once, within 15 minutes.

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Loading, postJson, useQuery } from "../ui";

type Preview = { email?: string; name?: string; to?: string[]; subject?: string; preheader?: string; text?: string; missing?: string[] };
type Approval = { tool: string; preview: Preview; expires_at: string; used_at: string | null; expired: boolean; key_name: string | null };

export function Approve({ session, wsId, token, onClose }: { session: Session; wsId: string; token: string; onClose: () => void }) {
  const q = useQuery(`tx_approve:${token}`, () => postJson<Approval>(session, "/api/emails/transactional", { workspaceId: wsId, action: "approval", token }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const a = q.data;
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson(session, "/api/emails/transactional", { workspaceId: wsId, action: "approve", token });
      setDone(true);
      toast("Sent");
      q.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const title = a?.tool === "send_test_email" ? "Approve test send" : "Approve send";
  const states = [
    { on: done || !!a?.used_at, tone: "green" as const, label: "Sent" },
    { on: !!a?.expired, tone: "gray" as const, label: "Ran out" },
  ];
  const state = states.find((s) => s.on) ?? null;
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        {q.error ? <ErrorNote message={q.error} /> : null}
        {!a && !q.error ? <Loading /> : null}
        {a ? (
          <>
            <dl className="m-0 grid min-w-0 grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted">Email</dt>
              <dd className="m-0 min-w-0 wrap-break-word text-ink">{a.preview.name ?? a.preview.email}</dd>
              <dt className="text-muted">To</dt>
              <dd className="m-0 min-w-0 wrap-break-word text-ink">{(a.preview.to ?? []).join(", ")}</dd>
              <dt className="text-muted">Subject</dt>
              <dd className="m-0 min-w-0 wrap-break-word text-ink">{a.preview.subject}</dd>
              {a.key_name ? (
                <>
                  <dt className="text-muted">Asked by</dt>
                  <dd className="m-0 min-w-0 wrap-break-word text-ink">{a.key_name}</dd>
                </>
              ) : null}
              <dt className="text-muted">Link</dt>
              <dd className="m-0 text-ink">{state ? <Badge tone={state.tone}>{state.label}</Badge> : `Works until ${new Date(a.expires_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}</dd>
            </dl>
            {a.preview.missing?.length ? (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="text-[12.5px] text-muted">Missing data:</span>
                {a.preview.missing.map((k) => (
                  <Badge key={k} tone="amber">
                    {k}
                  </Badge>
                ))}
              </div>
            ) : null}
            <pre className="m-0 max-h-[360px] overflow-auto rounded-[10px] bg-paper px-4 py-3.5 text-[13px] leading-[1.6] whitespace-pre-wrap text-body shadow-rest">{a.preview.text}</pre>
            <ErrorNote message={error} />
            <div className="flex min-w-0 flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button busy={busy} disabled={!!state} onClick={() => void send()}>
                Send
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
