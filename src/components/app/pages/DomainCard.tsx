"use client";

// Where pages live › Your domain (docs/landing-sites-plan.md section 4): the workspace's link domain, the same one
// Settings › Link domain manages (/api/link-domain: owners add and remove it, on paid plans). The address, the CNAME
// to add with copy buttons, the three steps with check marks, Check now and a menu with Remove. Without a domain: the
// box to add one, or the plain line about the plan.

import { useState } from "react";
import { Check, Globe, Refresh } from "../../Icons";
import { CopyButton } from "../CopyButton";
import { askConfirm } from "../Dialogs";
import { ago } from "../forms/formModel";
import { MoreMenu } from "../StatCards";
import { Badge, Button, ErrorNote, errorText, Input, invalidate, Loading, Td, Th, useQuery, type Role, type ViewProps } from "../ui";
import { ICON } from "./SiteParts";
import { fetchLinkDomain, linkDomainAct, linkDomainKey, type LinkDomainState } from "./sitesApi";
import { apexOf, dnsName, domainSteps, domainWords } from "@/lib/pages/siteWords";

/** "Checked just now", "checked 5 min ago", "checked Nov 2". */
const checkedWords = (iso: string) => {
  const w = ago(iso);
  return ["Just now", "Yesterday"].includes(w) ? w.toLowerCase() : w;
};

/** The certificate service's own words aren't for people: they read as this plain line. */
const lastErrorWords = (e: string) => (e.startsWith("Certificate:") ? "The certificate isn't ready yet. Check again in a few minutes." : e);

type Domain = NonNullable<LinkDomainState["domain"]>;

export function CardHeader({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-4 py-2">
      <span className="flex shrink-0 items-center text-ink">{icon}</span>
      <h2 className="text-[14px] font-medium tracking-[-0.01em] break-words text-ink">{title}</h2>
      {children}
    </div>
  );
}

function DnsRecord({ d, target }: { d: Domain; target: string }) {
  const name = dnsName(d.hostname);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] text-muted">Add this record where you manage {apexOf(d.hostname)}</span>
      <div className="min-w-0 overflow-x-auto">
        <table aria-label="DNS record" className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <Th>Type</Th>
              <Th>Name</Th>
              <Th>Value</Th>
              <Th className="text-right">
                <span className="sr-only">State</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td className="font-mono text-[12px]">CNAME</Td>
              <Td>
                <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                  {name}
                  <CopyButton text={name} label="Copy name" size={13} />
                </span>
              </Td>
              <Td>
                <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                  {target}
                  <CopyButton text={target} label="Copy value" size={13} />
                </span>
              </Td>
              <Td className="text-right">
                <Badge tone={d.dns_ok ? "green" : "amber"} dot>
                  {d.dns_ok ? "Found" : "Not found yet"}
                </Badge>
              </Td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Steps({ d }: { d: Domain }) {
  return (
    <ol className="flex flex-col">
      {domainSteps(d).map((s) => (
        <li key={s.label} className="flex min-w-0 items-center gap-2.5 py-2">
          <span aria-hidden="true" className={`flex size-[22px] shrink-0 items-center justify-center rounded-full ${s.done ? "bg-sage-wash text-sage" : "bg-paper-deep text-faint"}`}>
            <Check size={12} />
          </span>
          <span className={`min-w-0 flex-1 break-words ${s.done ? "text-ink" : "text-muted"}`}>{s.label}</span>
          <span className="sr-only">{s.done ? "Done" : "Not yet"}</span>
        </li>
      ))}
    </ol>
  );
}

function AddDomain({ busy, onAdd }: { busy: boolean; onAdd: (host: string) => void }) {
  const [host, setHost] = useState("");
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(host.trim());
      }}
    >
      <div className="min-w-[200px] flex-1">
        <Input value={host} onChange={(e) => setHost(e.target.value)} placeholder="go.acme.com" aria-label="Domain" autoComplete="off" />
      </div>
      <Button type="submit" disabled={!host.trim()} busy={busy}>
        Add domain
      </Button>
    </form>
  );
}

/** What the card holds when there's no domain yet: the plan's line, the box to add one, or who adds it. */
function NoDomain({ paid, owner, busy, onAdd }: { paid: boolean; owner: boolean; busy: boolean; onAdd: (host: string) => void }) {
  if (!paid) return <p className="text-[13px] text-muted">Your own domain is on Business.</p>;
  if (!owner) return <p className="text-[13px] text-muted">An owner adds the domain.</p>;
  return <AddDomain busy={busy} onAdd={onAdd} />;
}

export function DomainCard({ session, ws, role }: Pick<ViewProps, "session" | "ws"> & { role: Role }) {
  const q = useQuery(linkDomainKey(ws.id), () => fetchLinkDomain(session, ws.id), { staleMs: 0 });
  const [busy, setBusy] = useState<"" | "add" | "check" | "remove">("");
  const [error, setError] = useState("");
  const owner = role === "owner";

  const act = async (action: "add" | "check" | "remove", hostname?: string) => {
    setBusy(action);
    setError("");
    try {
      q.set(await linkDomainAct(session, ws.id, action, hostname));
      invalidate(linkDomainKey(ws.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const remove = async (hostname: string) => {
    const ok = await askConfirm(`Remove ${hostname}?`, { body: "Pages and links on it stop working. Their Claritia links keep working.", ok: "Remove", danger: true });
    if (ok) void act("remove");
  };

  const d = q.data?.domain ?? null;
  const words = domainWords(d?.status ?? "");
  return (
    <section aria-label="Your domain" className="min-w-0 overflow-hidden rounded-xl bg-card shadow-rest">
      <CardHeader icon={<Globe size={ICON} />} title="Your domain">
        {d ? (
          <Badge tone={words.tone} dot>
            {words.label}
          </Badge>
        ) : null}
        {d ? (
          <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
            {d.checked_at ? <span className="text-[12px] text-faint">Checked {checkedWords(d.checked_at)}</span> : null}
            <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "check"} onClick={() => void act("check")}>
              <Refresh size={ICON} /> Check now
            </Button>
            {owner ? <MoreMenu items={[{ label: "Remove", danger: true, run: () => void remove(d.hostname) }]} /> : null}
          </span>
        ) : null}
      </CardHeader>
      <div className="flex min-w-0 flex-col gap-4 p-4">
        {error ? <ErrorNote message={error} onClose={() => setError("")} /> : null}
        {q.error && !q.data ? <ErrorNote message={q.error} onRetry={q.reload} /> : null}
        {!q.data && !q.error ? <Loading /> : null}
        {q.data && !d ? <NoDomain paid={q.data.paid} owner={owner} busy={busy === "add"} onAdd={(h) => void act("add", h)} /> : null}
        {d ? (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="flex h-9 max-w-full min-w-0 items-center rounded-md bg-card px-3 font-mono text-[12.5px] text-ink shadow-input">
                <span className="min-w-0 truncate" title={d.hostname}>
                  {d.hostname}
                </span>
              </span>
              <span className="min-w-0 text-[13px] break-words text-muted">
                Your pages: {d.hostname}/&lt;page&gt;
              </span>
            </div>
            <DnsRecord d={d} target={q.data?.target ?? ""} />
            <Steps d={d} />
            {d.last_error && d.status !== "active" ? <p className="text-[12.5px] break-words text-muted">{lastErrorWords(d.last_error)}</p> : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
