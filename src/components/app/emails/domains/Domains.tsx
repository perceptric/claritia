"use client";

// Emails › Domains (docs/transactional-build.md): the domains every email sends from, campaigns, workflows and
// transactional alike. The list says what each can send and what uses it; a domain's page has its DNS records to copy,
// where its DNS is, and what sends from it. A ready domain that loses a record keeps sending for 72 hours (231).

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { domainNote, domainTags, missing, missingLine, recordsText, removeLine, usedBy, type DomainView, type Tag } from "@/lib/email/domainWords";
import { HOST_NAME, type Registrar } from "@/lib/pages/siteWords";
import { ExternalLink } from "../../../Icons";
import { copyText } from "../../CopyButton";
import { askConfirm, askText } from "../../Dialogs";
import { fetchRegistrar } from "../../pages/sitesApi";
import { MoreMenu } from "../../StatCards";
import { toast } from "../../Toaster";
import { ToolIntro } from "../../ToolIntro";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, Page, Td, Th, timeAgo, usePoll, useQuery, type ViewProps } from "../../ui";
import { Records } from "../../views/DnsRecords";
import { CARD, Group, Line, useSendingDomains } from "../tx/shared";

const HOUR_MS = 3_600_000;
const CHECK_MS = 20_000;
const TagOf = ({ tag }: { tag: Tag }) => <Badge tone={tag.tone}>{tag.label}</Badge>;

/** Where a domain's DNS is managed, when it can be told. */
const useDns = (session: Session, ws: string, domain: string) => useQuery<{ registrar: Registrar | null }>(`dns_host:${ws}:${domain}`, async () => ({ registrar: await fetchRegistrar(session, ws, domain).catch(() => null) }), { staleMs: HOUR_MS });
const dnsName = (r: Registrar | null | undefined) => (r?.dnsKey ? HOST_NAME[r.dnsKey] : "");

function DnsCell({ session, ws, domain }: { session: Session; ws: string; domain: string }) {
  const r = useDns(session, ws, domain).data?.registrar;
  return <>{dnsName(r) || r?.name || ""}</>;
}

export function Domains(props: ViewProps & { open?: string }) {
  const { sb, session, ws, role, navigate, open } = props;
  const all = useSendingDomains(sb, ws.id);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = all.data?.domains ?? [];
  const owner = role === "owner";
  // Waiting on DNS: look again every 10 seconds, then less often; Check records looks at once.
  usePoll(all.reload, list.some((d) => d.status !== "verified" || d.ses_status === "pending"), { every: 10_000, backoff: 1.5, max: 60_000, stopAfter: 15 * 60_000 });

  const add = async () => {
    const domain = (await askText("Add a domain", { placeholder: "mail.yourcompany.com", ok: "Add domain" }))?.trim();
    if (!domain) return;
    setBusy(true);
    setError("");
    try {
      const made = must(await sb.rpc("sending_domain_add", { p_ws: ws.id, p_domain: domain })) as { id: string };
      invalidate(`sending_domains:${ws.id}`);
      navigate("emails", `domains/${made.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const addButton = owner ? (
    <Button busy={busy} onClick={() => void add()}>
      Add domain
    </Button>
  ) : undefined;

  if (!all.data)
    return (
      <Page title="Domains">
        <ErrorNote message={all.error} onRetry={all.reload} />
        {all.error ? null : <Loading />}
      </Page>
    );
  if (open) return <DomainPage key={open} {...props} d={list.find((d) => d.id === open) ?? null} reload={all.reload} />;
  const tester = all.data.test_sender;
  return (
    <Page title="Domains" flush actions={list.length ? addButton : undefined}>
      <ErrorNote message={error} onClose={() => setError("")} className="m-4" />
      {list.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse">
            <thead>
              <tr>
                <Th>Domain</Th>
                <Th>Transactional</Th>
                <Th>Campaigns</Th>
                <Th>Used by</Th>
                <Th>DNS</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((d) => {
                const tags = domainTags(d);
                return (
                  <tr key={d.id} onClick={() => navigate("emails", `domains/${d.id}`)} className="cursor-pointer hover:bg-hover">
                    <Td className="whitespace-normal">
                      <button type="button" className="text-left font-medium text-ink [overflow-wrap:anywhere]">
                        {d.domain}
                      </button>
                    </Td>
                    <Td>
                      <TagOf tag={tags.tx} />
                    </Td>
                    <Td>
                      <TagOf tag={tags.campaigns} />
                    </Td>
                    <Td>{usedBy(d)}</Td>
                    <Td className="text-muted">
                      <DnsCell session={session} ws={ws.id} domain={d.domain} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ToolIntro drawing="links" title="Send from your own domain" lead="Add your domain, then copy its records into your DNS. Campaigns, workflows and transactional emails can all use it." action={addButton} />
      )}
      {tester ? (
        <div className="p-4">
          <div className={`${CARD} max-w-xl`}>
            <Line label="Test sender" sub={tester}>
              <span className="text-muted">Only reaches your team</span>
            </Line>
          </div>
        </div>
      ) : null}
    </Page>
  );
}

const until = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });

function DomainPage({ sb, session, ws, role, navigate, d, reload }: ViewProps & { d: DomainView | null; reload: () => void }) {
  const owner = role === "owner";
  const dns = useDns(session, ws.id, d?.domain ?? "").data?.registrar;
  // Whether the server offers the move to Amazon SES (docs/ses-plan.md); a failed read only hides it.
  const move = useQuery("ses_move", async () => ((await fetch("/api/email/ses-move").then((r) => r.json()).catch(() => null)) as { on?: boolean } | null)?.on === true, { staleMs: HOUR_MS });
  const [error, setError] = useState("");
  // Checking: from the press until the check's time moves on, or 20 seconds.
  const [asked, setAsked] = useState<{ was: string | null } | null>(null);
  const checking = !!asked && asked.was === (d?.checked_at ?? null);
  usePoll(reload, checking, { every: 1500, stopAfter: CHECK_MS });
  const back = { label: "Domains", onClick: () => navigate("emails", "domains") };

  if (!d)
    return (
      <Page title="Domain" back={back}>
        <ErrorNote message="This domain is gone." />
      </Page>
    );
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      invalidate(`sending_domains:${ws.id}`);
      invalidate(`tx_emails:${ws.id}`);
    } catch (e) {
      setAsked(null);
      setError(errorText(e));
    }
  };
  const check = () => {
    setAsked({ was: d.checked_at });
    setTimeout(() => setAsked(null), CHECK_MS);
    void act(async () => must(await sb.rpc("sending_domain_check_now", { p_id: d.id })));
  };
  const remove = () =>
    act(async () => {
      if (!(await askConfirm(`Remove ${d.domain}?`, { body: removeLine(d), ok: "Remove", danger: true }))) return;
      must(await sb.rpc("sending_domain_remove", { p_id: d.id }));
      navigate("emails", "domains");
    });
  const toSes = () =>
    act(async () => {
      if (!(await askConfirm(`Move ${d.domain} to the new sending?`, { body: "Add the records it shows. Emails keep going as now until they check out.", ok: "Move" }))) return;
      must(await sb.rpc("sending_domain_move", { p_id: d.id }));
    });
  const copyAll = async (rs: NonNullable<DomainView["records"]>) => ((await copyText(recordsText(rs))) ? toast("Records copied") : setError("Couldn't copy. Copy each value below."));

  const tags = domainTags(d);
  const records = d.records ?? [];
  const left = missing(d);
  // On the old sending and moving to the new one: its new records beside the current ones, until they check out.
  const moving = !!d.provider_id && d.provider !== "ses" && !!d.ses_status;
  const canMove = owner && move.data === true && d.status === "verified" && !!d.provider_id && d.provider !== "ses" && !d.ses_status;
  const host = dnsName(dns);
  return (
    <Page
      title={d.domain}
      back={back}
      actions={
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Button variant="ghost" busy={checking} onClick={check}>
            {checking ? "Checking" : "Check records"}
          </Button>
          {owner ? <MoreMenu label={`More for ${d.domain}`} items={[canMove ? { label: "Move to new sending", run: () => void toSes() } : null, { label: "Remove", danger: true, run: () => void remove() }]} /> : null}
        </span>
      }
    >
      <div className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-6">
        <ErrorNote message={error} onClose={() => setError("")} />
        {d.until ? (
          <p role="status" className="m-0 rounded-xl bg-butter-wash px-4 py-3 text-[13px] text-ink">
            <b className="font-medium">{missingLine(d)}</b> Emails keep sending until {until(d.until)}.
          </p>
        ) : (
          <ErrorNote message={domainNote(d.error)} />
        )}
        <div className={CARD}>
          <Line label="Transactional">
            <TagOf tag={tags.tx} />
          </Line>
          <Line label="Campaigns and workflows">
            <TagOf tag={tags.campaigns} />
          </Line>
        </div>
        {left.length && host && dns?.dnsUrl ? (
          <div className={CARD}>
            <Line label={host} sub="Your DNS is managed here">
              <Button onClick={() => window.open(dns.dnsUrl!, "_blank", "noopener")} icon={<ExternalLink size={14} />}>
                Open {host}
              </Button>
            </Line>
          </div>
        ) : null}
        {moving ? (
          <Group
            title="New sending"
            side={
              d.ses_records?.length ? (
                <Button size="sm" variant="plain" onClick={() => void copyAll(d.ses_records!)}>
                  Copy all
                </Button>
              ) : undefined
            }
          >
            <ErrorNote message={domainNote(d.ses_error)} />
            {d.ses_records?.length ? <Records records={d.ses_records} /> : d.ses_error ? null : <Loading />}
          </Group>
        ) : null}
        <Group
          title="Records"
          side={
            records.length ? (
              <span className="flex flex-wrap items-center gap-2">
                {d.checked_at ? <span className="text-[12px] text-muted">Checked {timeAgo(d.checked_at)}</span> : null}
                <Button size="sm" variant="plain" onClick={() => void copyAll(records)}>
                  Copy all
                </Button>
              </span>
            ) : undefined
          }
        >
          {records.length ? <Records records={records} campaignsOnly="dmarc" /> : d.error ? null : <Loading />}
        </Group>
        {d.emails.length || d.campaigns ? (
          <Group title="Sends">
            <div className={CARD}>
              {d.emails.map((e) => (
                <Line key={e.id} label={e.name}>
                  <Button size="sm" variant="ghost" onClick={() => navigate("emails", `transactional/${e.id}`)}>
                    Open
                  </Button>
                </Line>
              ))}
              {d.campaigns ? (
                <Line label="Campaigns and workflows">
                  <Button size="sm" variant="ghost" onClick={() => navigate("settings", "sender")}>
                    Open Sender
                  </Button>
                </Line>
              ) : null}
            </div>
          </Group>
        ) : null}
      </div>
    </Page>
  );
}
