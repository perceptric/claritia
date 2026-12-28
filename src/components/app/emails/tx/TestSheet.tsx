"use client";

// Test (docs/transactional-build.md): the email, filled with data typed here, to up to five addresses. Tests are
// marked, and count toward no limit. Each address shows how it went.

import { useState } from "react";
import { readSample, sendState } from "@/lib/emails/txWords";
import { useSiteHint } from "../../BrandLook";
import { useNow } from "../../people";
import { Sheet } from "../../Sheet";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, must, postJson, usePoll, useQuery, type ViewProps } from "../../ui";
import { CARD } from "./shared";

type Sent = { to: string; id: string; status: string };
const JSON_INDENT = 2;
const ROWS = 8;
const LANDED = new Set(["delivered", "bounced", "complained", "rejected", "failed", "skipped"]);

export function TestSheet({ sb, session, ws, navigate, email, sample, before, onClose }: Pick<ViewProps, "sb" | "session" | "ws" | "navigate"> & { email: { id: string; name: string }; sample: Record<string, unknown> | null; /** Saves what's being typed first. */ before?: () => Promise<unknown>; onClose: () => void }) {
  const hint = useSiteHint();
  const now = useNow();
  const [to, setTo] = useState(session.user?.email ?? "");
  const [text, setText] = useState(() => JSON.stringify(sample ?? {}, null, JSON_INDENT));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<Sent[]>([]);
  const ids = sent.map((s) => s.id);
  const live = useQuery(ids.length ? `tx_test:${ids.join()}` : null, async () => (must(await sb.from("email_messages").select("id, status, skip_reason, error, send_after").eq("workspace_id", ws.id).in("id", ids)) ?? []) as { id: string; status: string; skip_reason: string | null; error: string | null; send_after: string | null }[], { staleMs: 0 });
  usePoll(live.reload, !!ids.length && !(live.data ?? []).every((m) => LANDED.has(m.status)), { every: 2500, backoff: 1.3, max: 15_000, stopAfter: 3 * 60_000 });
  const domainError = /domain/i.test(error);

  const send = async () => {
    if (busy) return;
    setError("");
    const data = readSample(text);
    if ("error" in data) return setError(data.error);
    setBusy(true);
    try {
      await before?.();
      const r = await postJson<{ sent: Sent[] }>(session, "/api/emails/transactional/test", { workspaceId: ws.id, emailId: email.id, to: to.split(/[\s,;]+/).filter(Boolean), data: data.data });
      setSent(r.sent);
      invalidate(`tx_logs:${ws.id}`);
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
          <Button busy={busy} disabled={!to.trim()} onClick={() => void send()}>
            Send test
          </Button>
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <Field label="To">
          <Input value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void send()} placeholder={hint("you@yourcompany.com")} autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field label="Data">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={ROWS} spellCheck={false} className="w-full resize-y rounded-md bg-card px-3 py-2 font-mono text-[13px] leading-[1.6] text-ink shadow-input outline-none" />
        </Field>
        <ErrorNote message={error} />
        {domainError ? (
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
              const st = m ? sendState(m, now) : s.status === "suppressed" ? { label: "Blocked", tone: "amber" as const } : { label: "Queued", tone: "gray" as const };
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
      </div>
    </Sheet>
  );
}
