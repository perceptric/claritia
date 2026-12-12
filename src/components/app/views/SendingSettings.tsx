"use client";

// Settings › Sending (docs/conversion-weeks.md week 9): sending domains with their DNS records, the sender and
// physical address, frequency cap and quiet hours, topics, recent sends, and a test email to yourself.

import { useState } from "react";
import { Plus, Refresh, Trash } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { SampleTags, ToolIntro } from "../ToolIntro";
import { Badge, Button, CardHead, ErrorNote, errorText, Field, IconButton, Input, Loading, must, Panel, postJson, Segmented, Spinner, Td, Th, timeAgo, Toggle, type Tone, useLoad, usePoll, type ViewProps } from "../ui";
import { CopyButton } from "../CopyButton";
import { toast } from "../Toaster";

type DnsRecord = { key: string; type: string; name: string; value: string; status: "verified" | "waiting" | "wrong"; seen?: string };
type Domain = {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  records: DnsRecord[];
  error: string | null;
  checked_at: string | null;
  /** Amazon SES (145_ses_domains.sql, docs/ses-plan.md); absent before it. */
  provider_id?: string | null;
  provider?: "resend" | "ses";
  ses_status?: "pending" | "verified" | "failed" | null;
  ses_records?: DnsRecord[];
  ses_error?: string | null;
};
type Settings = {
  from_name: string | null;
  from_email: string | null;
  reply_to: string | null;
  address: string | null;
  cap_count: number;
  cap_days: number;
  quiet_start: number;
  quiet_end: number;
  timezone: string;
  paused: boolean;
  paused_reason: string | null;
  /** Link tracking (174_link_tracking.sql, docs/optimize-plan.md O1); absent before it. */
  utm_on?: boolean;
  utm_source?: string;
  utm_medium?: string;
  utm_scope?: UtmScope;
};
type UtmScope = "all" | "own";
const UTM_SCOPES: { value: UtmScope; label: string }[] = [
  { value: "all", label: "All links" },
  { value: "own", label: "Only my domains" },
];
type Topic = { id: string; name: string; default_on: boolean };
type Sent = { id: string; to_email: string; status: string; skip_reason: string | null; error: string | null; created_at: string; sent_at: string | null; emails: { subject: string; kind: string } | null };

const RECORD: Record<DnsRecord["status"], [string, Tone]> = { verified: ["Verified", "green"], waiting: ["Waiting", "amber"], wrong: ["Wrong", "red"] };
const DOMAIN: Record<Domain["status"], [string, Tone]> = { verified: ["Verified", "green"], pending: ["Waiting", "amber"], failed: ["Failed", "red"] };
const MESSAGE: Record<string, [string, Tone]> = {
  queued: ["Queued", "gray"],
  sending: ["Sending", "brand"],
  sent: ["Sent", "brand"],
  delivered: ["Delivered", "green"],
  bounced: ["Bounced", "red"],
  complained: ["Complained", "red"],
  rejected: ["Rejected", "red"],
  skipped: ["Skipped", "gray"],
  failed: ["Failed", "red"],
  unknown: ["Unknown", "amber"],
};
const SKIP: Record<string, string> = {
  suppressed: "Suppressed",
  erased: "Erased",
  no_basis: "No consent",
  withdrawn: "Consent withdrawn",
  not_subscribed: "Not subscribed",
  invalid_address: "Invalid address",
  cap: "Frequency cap",
  no_domain: "Domain not verified",
  no_address: "No address",
  not_member: "Not a member",
  no_contact: "No contact",
  email_changed: "Email changed",
  paused: "Paused",
  no_settings: "Not set up",
};
/**
 * The worker's note on a domain (worker-intel/jobs/email.ts) in plain words: its own sentences name the email
 * service and the rest is the service's raw answer, so each becomes one calm line.
 */
const domainNote = (e: string | null | undefined) => {
  if (!e) return "";
  if (/belongs to Claritia/i.test(e)) return e;
  if (/couldn't find the (dkim )?records/i.test(e)) return "The records aren't showing yet. Check them, then check again.";
  if (/couldn't reach your DNS/i.test(e)) return "Your DNS couldn't be reached just now. It will look again.";
  return "This domain couldn't be checked just now. It will look again.";
};
/** A send's state in plain words: the email service's raw answer isn't for people. */
const SEND_NOTE: Record<string, string> = { failed: "Not sent", unknown: "May have gone out" };
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, "0")}:00` }));

export function SendingSettings({ sb, session, ws, role , part = "domains" }: Pick<ViewProps, "sb" | "session" | "ws" | "role"> & { part?: "domains" | "sender" }) {
  const owner = role === "owner";
  const domains = useLoad(async () => must(await sb.from("sending_domains").select("*").eq("workspace_id", ws.id).order("created_at")) as Domain[], `${ws.id}:domains`);
  // Whether the server offers the move to Amazon SES (on with SES set up, unless EMAIL_SES_MOVE=off). A failed read
  // only hides the move.
  const sesMove = useLoad(async () => ((await fetch("/api/email/ses-move").then((r) => r.json()).catch(() => null)) as { on?: boolean } | null)?.on === true, "ses-move");
  const settings = useLoad(
    async () => must(await sb.from("send_settings").select("*").eq("workspace_id", ws.id).maybeSingle()) as Settings | null,
    `${ws.id}:send_settings`,
  );
  const [error, setError] = useState("");
  const waiting = domains.data?.some((d) => d.status !== "verified" || d.ses_status === "pending") ?? false;
  const reloadDomains = domains.reload;

  // A domain waiting on DNS: check every 10 seconds, then less often, and stop after 15 minutes (Verify checks again).
  usePoll(reloadDomains, waiting, { every: 10_000, backoff: 1.5, max: 60_000, stopAfter: 15 * 60_000 });

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setError("");
    try {
      await fn();
      after?.();
    } catch (e) {
      setError(errorText(e));
    }
  };

  if (!domains.data) return domains.error ? <ErrorNote message={domains.error} onRetry={reloadDomains} /> : <Loading />;
  const s = settings.data;

  return (
    <div className="flex flex-col gap-5">
      <ErrorNote message={error || settings.error} onRetry={!error && settings.error ? settings.reload : undefined} />
      {s?.paused ? (
        <Panel>
          <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <Badge tone="red" dot>Paused</Badge>
            <span className="text-[13px]">{s.paused_reason}</span>
            {owner ? (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() =>
                  run(async () => {
                    if (!(await askConfirm("Resume sending?", { ok: "Resume" }))) return;
                    must(await sb.rpc("send_resume", { p_ws: ws.id }));
                  }, settings.reload)
                }
              >
                Resume
              </Button>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {part === "sender" ? (
        <>
          <SenderForm key={JSON.stringify(s)} sb={sb} ws={ws} owner={owner} saved={s} onSaved={settings.reload} />
          <LinkTracking key={`utm:${JSON.stringify(s)}`} sb={sb} ws={ws} owner={owner} saved={s} onSaved={settings.reload} />
          <Topics sb={sb} ws={ws} owner={owner} onError={setError} />
        </>
      ) : !domains.data.length ? (
        <ToolIntro
          sketch="domain"
          title={"Send from\nyour own domain"}
          lead="Add the domain, then the DNS records it shows. Sending opens once DKIM, SPF and DMARC check out."
          action={owner ? <AddDomain sb={sb} ws={ws} onAdded={domains.reload} onError={setError} /> : undefined}
          features={[
            { title: "Records checked for you", text: "Each DNS record shows Verified, Waiting or Wrong, checked every few minutes until it's right.", visual: <SampleTags rows={[["DKIM", "Verified"], ["SPF", "Waiting"], ["DMARC", "Wrong"]]} /> },
            { title: "Every guard on", text: "Consent by region, unsubscribes, bounces, a frequency cap and quiet hours in each contact's time zone, checked the moment each email leaves." },
            { title: "Complaints watched", text: "Bounces and spam complaints suppress the address at once. Sending pauses if complaints pass 0.2%." },
          ]}
        />
      ) : (
        <Panel className="overflow-hidden">
          <CardHead label="Domains" count={domains.data.length} />
          <div className="divide-y divide-line">
            {domains.data.map((d) => (
              <DomainCard key={d.id} d={d} owner={owner} canMove={sesMove.data === true} sb={sb} onChange={domains.reload} onError={setError} />
            ))}
          </div>
          {owner ? (
            <div className="border-t border-line px-5 py-3.5">
              <AddDomain sb={sb} ws={ws} onAdded={domains.reload} onError={setError} />
            </div>
          ) : null}
        </Panel>
      )}

      {part === "domains" ? <Recent sb={sb} session={session} ws={ws} canTest={!!s?.from_email && domains.data.some((d) => d.status === "verified")} /> : null}
    </div>
  );
}

function AddDomain({ sb, ws, onAdded, onError }: Pick<ViewProps, "sb" | "ws"> & { onAdded: () => void; onError: (m: string) => void }) {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!domain.trim()) return;
    setBusy(true);
    onError("");
    try {
      must(await sb.rpc("sending_domain_add", { p_ws: ws.id, p_domain: domain.trim() }));
      setDomain("");
      onAdded();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <div className="w-64">
        <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="mail.yourcompany.com" aria-label="Sending domain" />
      </div>
      <Button type="submit" disabled={busy || !domain.trim()} busy={busy}>
        {busy ? null : <Plus size={14} />} {busy ? "Adding…" : "Add domain"}
      </Button>
    </form>
  );
}

function DomainCard({ d, owner, canMove, sb, onChange, onError }: { d: Domain; owner: boolean; canMove: boolean; sb: ViewProps["sb"]; onChange: () => void; onError: (m: string) => void }) {
  const [label, tone] = DOMAIN[d.status];
  // On Resend and moving to SES: the new records beside the current ones, until SES verifies them.
  const moving = !!d.provider_id && d.provider !== "ses" && !!d.ses_status;
  const onSes = d.provider === "ses" && d.ses_status === "verified";
  const [checking, setChecking] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    onError("");
    try {
      await fn();
      onChange();
    } catch (e) {
      onError(errorText(e));
    }
  };
  return (
    <div className="flex flex-col gap-3 px-5 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[13px] font-medium">{d.domain}</span>
        <Badge tone={tone}>{label}</Badge>
        {onSes && d.provider_id ? <Badge tone="brand">New sending</Badge> : null}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {d.checked_at ? <span className="text-[12px] text-faint">{timeAgo(d.checked_at)}</span> : null}
          <IconButton
            label="Check now"
            disabled={checking}
            onClick={() => {
              setChecking(true);
              void act(async () => must(await sb.rpc("sending_domain_check_now", { p_id: d.id }))).finally(() => setChecking(false));
            }}
          >
            {checking ? <Spinner size={13} /> : <Refresh size={14} />}
          </IconButton>
          {owner && canMove && d.status === "verified" && d.provider_id && d.provider !== "ses" && !d.ses_status ? (
            <Button
              size="sm"
              variant="plain"
              onClick={() =>
                act(async () => {
                  if (!(await askConfirm(`Move ${d.domain} to the new sending?`, { body: "Add the five records it shows. Emails keep going as now until they check out.", ok: "Move" }))) return;
                  must(await sb.rpc("sending_domain_move", { p_id: d.id }));
                })
              }
            >
              Move to new sending
            </Button>
          ) : null}
          {owner ? (
            <IconButton
              label="Remove domain"
              onClick={() =>
                act(async () => {
                  if (!(await askConfirm(`Remove ${d.domain}?`, { body: "Emails from this domain stop at once.", ok: "Remove", danger: true }))) return;
                  must(await sb.rpc("sending_domain_remove", { p_id: d.id }));
                })
              }
            >
              <Trash size={14} />
            </IconButton>
          ) : null}
        </span>
      </div>
      <ErrorNote message={domainNote(d.error)} />
      {moving ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium">New sending</span>
            <Badge tone={DOMAIN[d.ses_status!][1]}>{DOMAIN[d.ses_status!][0]}</Badge>
          </div>
          <ErrorNote message={domainNote(d.ses_error)} />
          {d.ses_records?.length ? <Records records={d.ses_records} /> : d.ses_error ? null : <Loading />}
        </div>
      ) : null}
      {d.records.length ? (
        <Records records={d.records} />
      ) : d.error ? null : (
        <Loading />
      )}
    </div>
  );
}

/** A domain's DNS records with their state, each name and value ready to copy. */
function Records({ records }: { records: DnsRecord[] }) {
  return (
        <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
          <table className="w-full text-[12.5px] [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th>Type</Th>
                <Th>Name</Th>
                <Th>Value</Th>
                <Th className="w-24">State</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {records.map((r) => (
                <tr key={r.key} className="align-top">
                  <Td className="font-mono">{r.type}</Td>
                  <Td>
                    <CopyText text={r.name} />
                  </Td>
                  <Td>
                    <CopyText text={r.value} />
                    {r.status === "wrong" && r.seen ? <p className="mt-1 font-mono text-[11px] text-rose">{r.seen}</p> : null}
                  </Td>
                  <Td>
                    <Badge tone={RECORD[r.status][1]} dot>{RECORD[r.status][0]}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
  );
}

/** A DNS value to copy: the value, and the shared copy button. */
function CopyText({ text }: { text: string }) {
  return (
    <span className="flex max-w-full items-center gap-1">
      <span className="min-w-0 font-mono break-all">{text}</span>
      <CopyButton text={text} label="Copy" size={13} />
    </span>
  );
}

function SenderForm({ sb, ws, owner, saved, onSaved }: Pick<ViewProps, "sb" | "ws"> & { owner: boolean; saved: Settings | null; onSaved: () => void }) {
  const [v, setV] = useState({
    from_name: saved?.from_name ?? "",
    from_email: saved?.from_email ?? "",
    reply_to: saved?.reply_to ?? "",
    address: saved?.address ?? "",
    cap_count: String(saved?.cap_count ?? 3),
    cap_days: String(saved?.cap_days ?? 7),
    quiet_start: saved?.quiet_start ?? 21,
    quiet_end: saved?.quiet_end ?? 8,
    timezone: saved?.timezone ?? "UTC",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("send_settings_save", { p_ws: ws.id, p_values: { ...v, cap_count: Number(v.cap_count) || 3, cap_days: Number(v.cap_days) || 7 } }));
      toast("Saved");
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel>
      <CardHead label="Sender" />
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label="From name">
          <Input value={v.from_name} onChange={set("from_name")} placeholder="Acme" disabled={!owner} />
        </Field>
        <Field label="From address">
          <Input value={v.from_email} onChange={set("from_email")} placeholder="news@mail.yourcompany.com" disabled={!owner} />
        </Field>
        <Field label="Reply-to">
          <Input value={v.reply_to} onChange={set("reply_to")} placeholder="team@yourcompany.com" disabled={!owner} />
        </Field>
        <Field label="Physical address">
          <Input value={v.address} onChange={set("address")} placeholder="1 Main St, City, Country" disabled={!owner} />
        </Field>
        <Field label="Marketing emails per contact">
          <div className="flex items-center gap-2">
            <Input className="w-20" type="number" min={1} max={50} value={v.cap_count} onChange={set("cap_count")} disabled={!owner} aria-label="Emails" />
            <span className="text-[13px] text-muted">per</span>
            <Input className="w-20" type="number" min={1} max={60} value={v.cap_days} onChange={set("cap_days")} disabled={!owner} aria-label="Days" />
            <span className="text-[13px] text-muted">days</span>
          </div>
        </Field>
        <Field label="Quiet hours">
          <div className="flex items-center gap-2">
            <Select value={v.quiet_start} options={HOURS} onChange={(h) => setV({ ...v, quiet_start: h })} ariaLabel="Quiet from" className="w-24" disabled={!owner} />
            <span className="text-[13px] text-muted">to</span>
            <Select value={v.quiet_end} options={HOURS} onChange={(h) => setV({ ...v, quiet_end: h })} ariaLabel="Quiet until" className="w-24" disabled={!owner} />
          </div>
        </Field>
        <Field label="Default time zone">
          <Input value={v.timezone} onChange={set("timezone")} placeholder="UTC" disabled={!owner} />
        </Field>
      </div>
      {owner ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          <Button onClick={save} disabled={busy} busy={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <ErrorNote message={error} className="min-w-0 flex-1" />
        </div>
      ) : null}
    </Panel>
  );
}

/** UTM tags added to tracked links when a reader clicks (docs/optimize-plan.md O1). */
function LinkTracking({ sb, ws, owner, saved, onSaved }: Pick<ViewProps, "sb" | "ws"> & { owner: boolean; saved: Settings | null; onSaved: () => void }) {
  const [on, setOn] = useState(saved?.utm_on ?? true);
  const [source, setSource] = useState(saved?.utm_source ?? "claritia");
  const [medium, setMedium] = useState(saved?.utm_medium ?? "email");
  const [scope, setScope] = useState<UtmScope>(saved?.utm_scope ?? "all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      // The save takes every sender field too, so the saved sender goes along as it is.
      const sender = { from_name: saved?.from_name ?? "", from_email: saved?.from_email ?? "", reply_to: saved?.reply_to ?? "", address: saved?.address ?? "", timezone: saved?.timezone ?? "UTC" };
      must(await sb.rpc("send_settings_save", { p_ws: ws.id, p_values: { ...sender, utm_on: on, utm_source: source, utm_medium: medium, utm_scope: scope } }));
      toast("Saved");
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel>
      <CardHead label="Link tracking" />
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Toggle on={on} onChange={setOn} label="Add UTM tags" disabled={!owner} />
          <span className="text-[13px] font-medium">Add UTM tags</span>
        </div>
        {on ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Source">
              <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="claritia" maxLength={80} disabled={!owner} />
            </Field>
            <Field label="Medium">
              <Input value={medium} onChange={(e) => setMedium(e.target.value)} placeholder="email" maxLength={80} disabled={!owner} />
            </Field>
            <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
              <span className="text-[12.5px] font-medium text-body">Which links</span>
              <div className="flex flex-wrap">{owner ? <Segmented value={scope} options={UTM_SCOPES} onChange={setScope} label="Which links" /> : <span className="text-[13px]">{UTM_SCOPES.find((o) => o.value === scope)?.label}</span>}</div>
            </div>
          </div>
        ) : null}
      </div>
      {owner ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          <Button onClick={save} disabled={busy} busy={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
          <ErrorNote message={error} className="min-w-0 flex-1" />
        </div>
      ) : null}
    </Panel>
  );
}

function Topics({ sb, ws, owner, onError }: Pick<ViewProps, "sb" | "ws"> & { owner: boolean; onError: (m: string) => void }) {
  const list = useLoad(async () => must(await sb.from("topics").select("id, name, default_on").eq("workspace_id", ws.id).order("name")) as Topic[], `${ws.id}:topics`);
  const save = async (t: Topic | null, name: string | null, defaultOn?: boolean) => {
    onError("");
    const write = async () => must(await sb.rpc("topic_save", { p_ws: ws.id, p_id: t?.id ?? null, p_name: name ?? t?.name, p_default_on: defaultOn ?? t?.default_on ?? true }));
    try {
      // A change to a topic shows at once and goes back if the save fails; a new one is read back.
      if (t) await list.mutate((l) => l.map((x) => (x.id === t.id ? { ...x, name: name ?? x.name, default_on: defaultOn ?? x.default_on } : x)), write);
      else {
        await write();
        list.reload();
      }
    } catch (e) {
      onError(errorText(e));
    }
  };
  return (
    <Panel className="overflow-hidden">
      <CardHead label="Topics" count={list.data?.length}>
        {owner ? (
          <Button
            variant="plain"
            size="sm"
            onClick={async () => {
              const name = await askText("New topic", { placeholder: "Product news" });
              if (name?.trim()) await save(null, name.trim(), true);
            }}
          >
            <Plus size={14} /> Topic
          </Button>
        ) : null}
      </CardHead>
      {!list.data ? (
        list.error ? (
          <div className="p-4">
            <ErrorNote message={list.error} onRetry={list.reload} />
          </div>
        ) : (
          <Loading />
        )
      ) : (
        <ul className="divide-y divide-line">
          {list.data.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
              <span className="font-medium">{t.name}</span>
              <Badge tone={t.default_on ? "green" : "gray"}>{t.default_on ? "On by default" : "Opt-in"}</Badge>
              {owner ? (
                <span className="ml-auto flex items-center gap-1">
                  <Button variant="plain" size="sm" onClick={() => save(t, null, !t.default_on)}>
                    {t.default_on ? "Make opt-in" : "Make on by default"}
                  </Button>
                  <Button
                    variant="plain"
                    size="sm"
                    onClick={async () => {
                      const name = await askText("Rename topic", { initial: t.name });
                      if (name?.trim() && name.trim() !== t.name) await save(t, name.trim());
                    }}
                  >
                    Rename
                  </Button>
                  <IconButton
                    label={`Delete ${t.name}`}
                    title="Delete"
                    onClick={async () => {
                      if (!(await askConfirm(`Delete ${t.name}?`, { ok: "Delete", danger: true }))) return;
                      onError("");
                      try {
                        await list.mutate((l) => l.filter((x) => x.id !== t.id), async () => must(await sb.rpc("topic_delete", { p_id: t.id })));
                      } catch (e) {
                        onError(errorText(e));
                      }
                    }}
                  >
                    <Trash size={14} />
                  </IconButton>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Recent({ sb, session, ws, canTest }: Pick<ViewProps, "sb" | "session" | "ws"> & { canTest: boolean }) {
  const list = useLoad(
    async () => must(await sb.from("email_messages").select("id, to_email, status, skip_reason, error, created_at, sent_at, emails(subject, kind)").eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(25)) as unknown as Sent[],
    `${ws.id}:recent_sends`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Only mail still on its way keeps the list polling ("sent" has left; its delivery news comes slowly).
  const moving = list.data?.some((m) => m.status === "queued" || m.status === "sending") ?? false;
  const reload = list.reload;
  usePoll(reload, moving, { every: 5000, backoff: 1.3, max: 30_000, stopAfter: 10 * 60_000 });

  const test = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson(session, "/api/email/test", { workspaceId: ws.id });
      toast("Test email sent");
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="overflow-hidden">
      <CardHead label="Recent sends" count={list.data?.length}>
        <Button variant="ghost" size="sm" onClick={test} disabled={busy || !canTest} busy={busy}>
          {busy ? "Sending…" : "Send test"}
        </Button>
      </CardHead>
      {error || list.error ? (
        <div className="px-5 pt-4">
          <ErrorNote message={error || list.error} onRetry={!error && list.error ? reload : undefined} />
        </div>
      ) : null}
      {!list.data ? (
        <Loading />
      ) : list.data.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th>To</Th>
                <Th>Subject</Th>
                <Th className="w-56">State</Th>
                <Th className="w-28">When</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.data.map((m) => {
                const [label, tone] = MESSAGE[m.status] ?? [m.status, "gray" as Tone];
                return (
                  <tr key={m.id}>
                    <Td className="max-w-[220px] truncate font-mono text-[12px]">{m.to_email}</Td>
                    <Td className="max-w-[260px] truncate">{m.emails?.subject ?? "—"}</Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        <Badge tone={tone}>{label}</Badge>
                        {m.skip_reason ? <span className="text-[12px] text-muted">{SKIP[m.skip_reason] ?? m.skip_reason}</span> : null}
                        {m.error && SEND_NOTE[m.status] ? <span className="text-[12px] text-muted">{SEND_NOTE[m.status]}</span> : null}
                      </span>
                    </Td>
                    <Td className="text-faint">{timeAgo(m.sent_at ?? m.created_at)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}
