"use client";

// Settings › Sender (docs/transactional-newsletter-v4-plan.md K20, Pro): a custom tracking domain for the links and
// open pixel in every email (/api/tracking-domain), and Inbox health: the last 30 days of sends, bounces and spam
// complaints by inbox provider, with a warning past 0.1% and the 0.3% line inbox providers hold senders to.

import { useState } from "react";
import { typedHost } from "@/lib/pages/siteWords";
import { useSiteHint } from "../BrandLook";
import { PlanPeek } from "../PlanLock";
import { CopyButton } from "../CopyButton";
import { askConfirm } from "../Dialogs";
import { Wizard } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { useRegistrar } from "../pages/DomainCard";
import { DnsTip, RecordList } from "./DnsRecords";
import { Badge, Button, CardHead, ErrorNote, errorText, Field, getJson, Input, Loading, must, Panel, postJson, Td, Th, timeAgo, useQuery, type Role, type Tone, type ViewProps } from "../ui";

type TrackingState = {
  domain: { hostname: string; status: "pending" | "active" | "failed"; dns_ok: boolean; cert_ok: boolean; last_error: string | null; checked_at: string | null } | null;
  target: string;
  paid: boolean;
};
type Provider = { name: string; sent: number; bounced: number; complained: number };
type Health = { allowed: false; lock: string } | { allowed: true; limit: number; warn: number; sent: number; bounced: number; complained: number; warning: boolean; providers: Provider[] };

const STATE: Record<string, [string, Tone]> = { pending: ["Waiting", "amber"], active: ["Live", "green"], failed: ["Not configured", "red"] };
const TRACKING_FORM = "tracking-domain";
const PERCENT = 100;
const PCT_DIGITS = 2;
const pct = (part: number, of: number) => (of ? `${((part / of) * PERCENT).toFixed(PCT_DIGITS)}%` : "0%");
const num = (x: number) => x.toLocaleString();

export function TrackingDomain({ session, ws, role, onUpgrade }: Pick<ViewProps, "session" | "ws"> & { role: Role; onUpgrade?: () => void }) {
  const hint = useSiteHint();
  const key = `tracking_domain:${ws.id}`;
  const q = useQuery(key, () => getJson<TrackingState>(session, `/api/tracking-domain?workspaceId=${ws.id}`), { staleMs: 0 });
  const [adding, setAdding] = useState(false);
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const act = async (action: "add" | "check" | "remove", hostname?: string) => {
    setBusy(action);
    setError("");
    try {
      q.set(await postJson<TrackingState>(session, "/api/tracking-domain", { workspaceId: ws.id, action, ...(hostname ? { hostname } : {}) }));
      if (action === "add") setHost("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const d = q.data;
  const domain = d?.domain ?? null;
  const [label, tone] = domain ? (STATE[domain.status] ?? STATE.pending!) : ["", "gray" as Tone];
  const name = domain?.hostname.split(".")[0] ?? "";
  const registrar = useRegistrar(session, ws.id, adding ? (domain?.hostname ?? "") : "");
  const typed = typedHost(host);
  const active = domain?.status === "active";
  const checkNow = (
    <Button variant={active ? "ghost" : "primary"} disabled={!!busy} busy={busy === "check"} onClick={() => void act("check")}>
      Check now
    </Button>
  );
  const setup =
    adding && d ? (
      <Wizard
        name="Tracking domain"
        step={active ? 3 : domain ? 2 : 1}
        of={3}
        title={active ? `${domain.hostname} is ready` : domain ? "Add this record to your DNS" : "Enter a domain for your links"}
        about={domain && !active ? domain.hostname : undefined}
        label="Tracking domain"
        onClose={() => (setAdding(false), setHost(""), setError(""))}
        stage={<BrowserPicture url={domain?.hostname ?? (typed || "links.yourcompany.com")} blank={!domain && !typed} live={active} />}
        footer={
          active ? (
            <Button onClick={() => setAdding(false)}>Done</Button>
          ) : domain ? (
            checkNow
          ) : (
            <Button type="submit" form={TRACKING_FORM} disabled={!typed} busy={busy === "add"}>
              Add domain
            </Button>
          )
        }
      >
        {domain ? (
          active ? null : (
            <div className="flex min-w-0 flex-col gap-3">
              <DnsTip records={[{ type: "CNAME", status: domain.dns_ok ? "verified" : "waiting" }]} dns={registrar} />
              <RecordList checked={!!domain.checked_at} records={[{ key: "cname", type: "CNAME", name, value: d.target, status: domain.dns_ok ? "verified" : "waiting" }]} />
            </div>
          )
        ) : (
          <form
            id={TRACKING_FORM}
            onSubmit={(e) => {
              e.preventDefault();
              if (typed) void act("add", typed);
            }}
          >
            <Field label="Domain">
              <Input value={host} onChange={(e) => setHost(e.target.value)} placeholder={hint("links.yourcompany.com")} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus />
            </Field>
          </form>
        )}
        {domain?.last_error && !active ? <p className="mt-4 text-[13px] break-words text-muted">{domain.last_error}</p> : null}
        <ErrorNote message={error} className="mt-4" />
      </Wizard>
    ) : null;

  return (
    <Panel>
      {setup}
      <CardHead label="Tracking domain">
        {domain ? (
          <Badge tone={tone} dot>
            {label}
          </Badge>
        ) : null}
      </CardHead>
      <div className="flex flex-col gap-4 px-5 py-4">
        <ErrorNote message={(adding ? "" : error) || q.error || ""} onRetry={q.error ? q.reload : undefined} />
        {!d && !q.error ? <Loading /> : null}
        {d && domain ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{domain.hostname}</code>
              <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "check"} onClick={() => void act("check")}>
                Check now
              </Button>
              {owner ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!busy}
                  busy={busy === "remove"}
                  onClick={async () => {
                    if (await askConfirm(`Remove ${domain.hostname}`, { body: "New emails use Claritia's domain for links.", ok: "Remove", danger: true })) void act("remove");
                  }}
                >
                  Remove
                </Button>
              ) : null}
            </div>
            {domain.status !== "active" ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] text-ink">
                <span>CNAME</span>
                <span className="inline-flex items-center gap-1">
                  {name}
                  <CopyButton text={name} label="Copy name" size={13} />
                </span>
                <span className="inline-flex min-w-0 items-center gap-1 break-all">
                  {d.target}
                  <CopyButton text={d.target} label="Copy value" size={13} />
                </span>
              </div>
            ) : null}
            {domain.last_error && domain.status !== "active" ? <p className="text-[13px] break-words text-muted">{domain.last_error}</p> : null}
            {domain.checked_at ? <p className="text-[12px] text-faint">Checked {timeAgo(domain.checked_at)}</p> : null}
          </>
        ) : null}
        {d && !domain && !d.paid ? (
          <div className="-mx-5 -my-4">
            <PlanPeek feature="tracking_domain" owner={owner} onUpgrade={onUpgrade} quiet />
          </div>
        ) : null}
        {d && !domain && d.paid && !owner ? <p className="text-[13px] text-muted">A workspace owner must add the domain.</p> : null}
        {d && !domain && d.paid && owner ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1 basis-56 text-[13px] text-muted">Use your own domain for links in your emails.</span>
            <Button onClick={() => setAdding(true)}>Add domain</Button>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export function InboxHealth({ sb, ws, role, onUpgrade }: Pick<ViewProps, "sb" | "ws"> & { role: Role; onUpgrade?: () => void }) {
  const q = useQuery(`inbox_health:${ws.id}`, async () => must(await sb.rpc("inbox_health", { p_ws: ws.id })) as Health);
  const h = q.data;
  return (
    <Panel>
      <CardHead label="Deliverability">{h?.allowed ? <span className="text-[12px] text-muted">Last 30 days</span> : null}</CardHead>
      <div className="flex flex-col gap-3 px-5 py-4">
        {q.error ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
        {!h && !q.error ? <Loading /> : null}
        {h && !h.allowed ? (
          <div className="-mx-5 -my-4">
            <PlanPeek feature="inbox_health" owner={role === "owner"} onUpgrade={onUpgrade} quiet />
          </div>
        ) : null}
        {h?.allowed ? (
          <>
            {h.warning ? (
              <p className="rounded-md bg-danger-soft px-3 py-2 text-[13px] break-words text-danger">
                Spam complaints are over {pct(h.warn, 1)}. Keep the rate below {pct(h.limit, 1)}.
              </p>
            ) : null}
            {h.providers.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line">
                      <Th>Inbox</Th>
                      <Th className="text-right">Sent</Th>
                      <Th className="text-right">Bounced</Th>
                      <Th className="text-right">Spam</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {h.providers.map((p) => (
                      <tr key={p.name} className="border-b border-line last:border-b-0">
                        <Td>{p.name}</Td>
                        <Td className="text-right tabular-nums">{num(p.sent)}</Td>
                        <Td className="text-right tabular-nums">{pct(p.bounced, p.sent)}</Td>
                        <Td className={`text-right tabular-nums ${p.sent && p.complained / p.sent > h.warn ? "text-danger" : ""}`}>{pct(p.complained, p.sent)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[13px] text-muted">No emails sent in the last 30 days.</p>
            )}
          </>
        ) : null}
      </div>
    </Panel>
  );
}
