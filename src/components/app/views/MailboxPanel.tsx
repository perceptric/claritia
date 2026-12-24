"use client";

// Email from your own mailbox (docs/integrations-plan.md, Next step 6), in Settings › Profile: workflow emails from you
// go from your own Gmail or Outlook when it's connected. Google and Microsoft send the person back to this page with
// ?mailbox=<provider> (src/app/api/mailbox/callback/route.ts).

import { useEffect, useState } from "react";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Badge, Button, CardHead, ErrorNote, errorText, Loading, must, Panel, postJson, useQuery, type ViewProps } from "../ui";

type Mailbox = { id: string; provider: "gmail" | "outlook"; email: string; status: "ok" | "reconnect" };
const MAILBOXES = [
  { id: "gmail", name: "Gmail", domain: "gmail.com" },
  { id: "outlook", name: "Outlook", domain: "outlook.com" },
] as const;
const LOGO = 20;
const LOGO_SM = 15;
/** What the database says before migration 130, when there's no mailboxes table: nothing connected yet. */
const NO_TABLE = ["mailboxes", "schema cache", "does not exist"];

export function MailboxPanel({ sb, session, ws }: Pick<ViewProps, "sb" | "session"> & { ws: string }) {
  const me = session.user.id;
  const [back] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("mailbox")));
  const [error, setError] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("error") ?? "")));
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("mailbox") || q.has("error")) history.replaceState(null, "", window.location.pathname);
  }, []);
  const box = useQuery(`mailbox:${ws}:${me}`, async () => {
    const r = await sb.from("mailboxes").select("id, provider, email, status").eq("workspace_id", ws).eq("user_id", me).maybeSingle();
    if (r.error && NO_TABLE.some((w) => r.error!.message.includes(w))) return null;
    return must(r) as Mailbox | null;
  });
  const connect = async (provider: string) => {
    setError("");
    setBusy(provider);
    try {
      const r = await postJson<{ url: string }>(session, "/api/mailbox/connect", { workspaceId: ws, provider });
      window.location.assign(r.url);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const disconnect = async (b: Mailbox) => {
    if (!(await askConfirm(`Stop sending from ${b.email}`, { body: "Your emails will be sent from your team's address.", ok: "Disconnect", danger: true }))) return;
    setError("");
    setBusy("disconnect");
    try {
      await postJson(session, "/api/mailbox/disconnect", { workspaceId: ws });
      box.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const b = box.data;
  const p = b ? MAILBOXES.find((x) => x.id === b.provider)! : null;
  const body = () => {
    if (b && p)
      return (
        <div className="flex min-w-0 flex-wrap items-center gap-3 px-5 py-4">
          <BrandLogo domain={p.domain} name={p.name} size={LOGO} />
          <span className="min-w-0 flex-1 text-[14px] text-ink wrap-anywhere">{b.email}</span>
          {b.status === "reconnect" ? <Badge tone="amber">Reconnect</Badge> : <Badge tone="green" dot>Sending</Badge>}
          <div className="flex flex-wrap gap-2">
            {b.status === "reconnect" ? (
              <Button variant="ghost" size="sm" busy={busy === b.provider} disabled={!!busy} onClick={() => void connect(b.provider)}>
                Reconnect
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" busy={busy === "disconnect"} disabled={!!busy} onClick={() => void disconnect(b)}>
              Disconnect
            </Button>
          </div>
        </div>
      );
    if (box.data !== null) return <Loading />;
    return (
      <div className="flex flex-wrap gap-2 px-5 py-4">
        {MAILBOXES.map((m) => (
          <Button key={m.id} variant="ghost" busy={busy === m.id} disabled={!!busy} onClick={() => void connect(m.id)}>
            <BrandLogo domain={m.domain} name={m.name} size={LOGO_SM} />
            {`Connect ${m.name}`}
          </Button>
        ))}
      </div>
    );
  };
  return (
    <Panel className="overflow-hidden">
      <CardHead label="Personal sending address">
        {back && b?.status === "ok" ? (
          <Badge tone="green" dot>
            {`${p?.name ?? "Mailbox"} connected`}
          </Badge>
        ) : null}
      </CardHead>
      <ErrorNote message={error || box.error} onRetry={!error && box.error ? box.reload : undefined} className="mx-5 mt-4" />
      {body()}
    </Panel>
  );
}
