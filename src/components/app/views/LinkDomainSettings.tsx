"use client";

// Settings › Link domain (docs/sharing-plan.md step 4): the workspace's own address for its forms and booking pages.
// Its subdomain (acme.tryclaritia.com) when those are on, and one custom domain on Scale: the CNAME to add, the
// state (Waiting, Live, Not pointing), Check now and Remove.

import { useState } from "react";
import { CopyButton } from "../CopyButton";
import { askConfirm } from "../Dialogs";
import { ago } from "../forms/formModel";
import { DomainSheet } from "../pages/DomainCard";
import { PlanPeek } from "../PlanLock";
import { Badge, Button, CardHead, ErrorNote, errorText, getJson, Loading, Panel, postJson, useQuery, type Role, type Tone, type ViewProps } from "../ui";

export type LinkDomainState = {
  subdomain: string | null;
  domain: { hostname: string; status: "pending" | "active" | "failed"; dns_ok: boolean; cert_ok: boolean; last_error: string | null; checked_at: string | null } | null;
  target: string;
  paid: boolean;
};

export async function getLinkDomain(session: ViewProps["session"], ws: string): Promise<LinkDomainState> {
  return getJson<LinkDomainState>(session, `/api/link-domain?workspaceId=${ws}`);
}

/** The address the workspace's links start with: its live custom domain, else its subdomain, else none. */
export function useLinkBase(session: ViewProps["session"], ws: string): string | null {
  const q = useQuery(`link_domain:${ws}`, () => getLinkDomain(session, ws), { staleMs: 60_000 });
  const d = q.data;
  return d?.domain?.status === "active" ? `https://${d.domain.hostname}` : (d?.subdomain ?? null);
}

/** "Checked just now", "checked 5 min ago", "checked Nov 2". */
const checkedWords = (iso: string) => {
  const w = ago(iso);
  return /^(Yesterday|Just now)$/.test(w) ? w.toLowerCase() : w;
};

/** The check's note, with the certificate service's own words (not for people) swapped for a plain line. */
const lastErrorWords = (e: string) => (e.startsWith("Certificate:") ? "The certificate isn't ready yet. Check again in a few minutes." : e);

const STATE: Record<string, [string, Tone]> = { pending: ["Waiting", "amber"], active: ["Live", "green"], failed: ["Not configured", "red"] };

export function LinkDomainSettings({ session, ws, role, onBilling }: Pick<ViewProps, "session" | "ws"> & { role: Role; onBilling?: () => void }) {
  const q = useQuery(`link_domain:${ws.id}`, () => getLinkDomain(session, ws.id), { staleMs: 0 });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const act = async (action: "check" | "remove") => {
    setBusy(action);
    setError("");
    try {
      const r = await postJson<LinkDomainState>(session, "/api/link-domain", { workspaceId: ws.id, action });
      q.set(r);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  if (!q.data) return q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : <Loading />;
  const { subdomain, domain, target, paid } = q.data;
  const [label, tone] = domain ? (STATE[domain.status] ?? STATE.pending!) : ["", "gray" as Tone];
  const name = domain?.hostname.split(".")[0] ?? "forms";

  return (
    <div className="flex flex-col gap-5">
      <ErrorNote message={error} />
      {adding ? <DomainSheet session={session} ws={ws} role={role} state={q.data} onState={q.set} onClose={() => setAdding(false)} /> : null}
      {subdomain ? (
        <Panel>
          <CardHead label="Your subdomain" />
          <div className="flex items-center gap-2 px-5 py-4">
            <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{subdomain}</code>
            <CopyButton text={subdomain} label="Copy" />
          </div>
        </Panel>
      ) : null}
      <Panel>
        <CardHead label="Custom domain">
          {domain ? (
            <span className="flex items-center gap-2">
              {domain.checked_at && domain.status !== "active" ? <span className="text-[12px] text-muted">Checked {checkedWords(domain.checked_at)}</span> : null}
              <Badge tone={tone} dot>
                {label}
              </Badge>
            </span>
          ) : null}
        </CardHead>
        {domain ? (
          <div className="flex flex-col gap-4 px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">https://{domain.hostname}</code>
              {domain.status === "active" ? <CopyButton text={`https://${domain.hostname}`} label="Copy" /> : null}
              <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "check"} onClick={() => void act("check")}>
                {busy === "check" ? "Checking" : "Check now"}
              </Button>
              {owner ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!busy}
                  busy={busy === "remove"}
                  onClick={async () => {
                    if (await askConfirm(`Remove ${domain.hostname}`, { body: "Links on this domain will stop working. Links on Claritia's domain aren't affected.", ok: "Remove", danger: true })) void act("remove");
                  }}
                >
                  Remove
                </Button>
              ) : null}
            </div>
            {domain.status !== "active" ? (
              <div className="overflow-x-auto rounded-[10px] shadow-rest">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line bg-paper text-muted">
                      <th className="px-4 py-2 font-medium">Type</th>
                      <th className="px-4 py-2 font-medium">Name</th>
                      <th className="px-4 py-2 font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-4 py-2.5 font-mono text-[13px]">CNAME</td>
                      <td className="px-4 py-2.5 font-mono text-[13px]">
                        <span className="inline-flex items-center gap-1">
                          {name}
                          <CopyButton text={name} label="Copy name" size={13} />
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[13px]">
                        <span className="inline-flex items-center gap-1">
                          {target}
                          <CopyButton text={target} label="Copy value" size={13} />
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : null}
            {domain.last_error && domain.status !== "active" ? <p className="text-[13px] text-muted">{lastErrorWords(domain.last_error)}</p> : null}
          </div>
        ) : !paid ? (
          <PlanPeek feature="link_domain" owner={owner} onUpgrade={onBilling} />
        ) : owner ? (
          <div className="flex flex-wrap items-center gap-3 px-5 py-4">
            <span className="min-w-0 flex-1 basis-56 text-[13px] text-muted">Host your forms and pages on your own domain.</span>
            <Button onClick={() => setAdding(true)}>Add domain</Button>
          </div>
        ) : (
          <p className="px-5 py-4 text-[13px] text-muted">A workspace owner must add the domain.</p>
        )}
      </Panel>
    </div>
  );
}
