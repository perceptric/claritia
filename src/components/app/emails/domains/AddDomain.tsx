"use client";

// Add domain (docs/transactional-build.md), a setup in three steps: the domain, its DNS records with a way to where its
// DNS is managed, then whether they check out. Each step has an address (domains/new, domains/new/<id>), so a reload or
// coming back later opens where it was left.

import { useEffect, useState } from "react";
import { checkError, domainNote, domainTags, missing, missingLine, recordsText, sendingHost, WWW, type DomainView } from "@/lib/email/domainWords";
import { recordsFor } from "@/lib/email/dnsTips";
import { HOST_NAME } from "@/lib/pages/siteWords";
import { BoxIcon } from "../../fieldIcons";
import { useSiteHint } from "../../BrandLook";
import { ArrowRight, Copy, ExternalLink } from "../../../Icons";
import { copyText } from "../../CopyButton";
import { RegistrarRow, useRegistrar } from "../../pages/DomainCard";
import { toast } from "../../Toaster";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, must, usePoll, type ViewProps } from "../../ui";
import { DnsTip, RecordList } from "../../views/DnsRecords";
import { Wizard } from "../../Wizard";
import { MailPicture } from "../../WizardPictures";
import { CARD, Line } from "../tx/shared";

const NAME = "Add domain";
const STEPS = 3;
const FORM = "add-domain";
/** How long a check gets before the last step says what it knows. */
const CHECK_MS = 20_000;
/** How long a domain just added gets to show up in the list. */
const ARRIVE_MS = 5000;

type Props = Pick<ViewProps, "sb" | "session" | "ws" | "navigate"> & { d: DomainView | null; gone: boolean; reload: () => void };

export function AddDomain(props: Props) {
  if (props.gone) return <Gone onClose={() => props.navigate("emails", "domains")} />;
  return props.d ? <SetUp {...props} d={props.d} /> : <Which {...props} />;
}

/** The list doesn't have it: just added and still on its way, or removed. */
function Gone({ onClose }: { onClose: () => void }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), ARRIVE_MS);
    return () => clearTimeout(t);
  }, []);
  if (!late)
    return (
      <Wizard routed name={NAME} label={NAME} step={2} of={STEPS} size="lg" stage={<MailPicture from={null} />} title="Add these records to your DNS" onClose={onClose}>
        <Loading />
      </Wizard>
    );
  return <Wizard routed name={NAME} title="This domain no longer exists" onClose={onClose} footer={<Button onClick={onClose}>Back to Domains</Button>} />;
}

/** Step 1: the domain. */
function Which({ sb, session, ws, navigate }: Props) {
  const hint = useSiteHint();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const host = sendingHost(typed);
  const bare = WWW.test(host) ? sendingHost(host.replace(WWW, "")) : "";
  const registrar = useRegistrar(session, ws.id, host);
  const add = async () => {
    if (!host) return setError("Enter a domain, such as yourcompany.com.");
    setBusy(true);
    setError("");
    try {
      const made = must(await sb.rpc("sending_domain_add", { p_ws: ws.id, p_domain: host })) as { id: string };
      invalidate(`sending_domains:${ws.id}`);
      navigate("emails", `domains/new/${made.id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      routed
      name={NAME}
      label={NAME}
      step={1}
      of={STEPS}
      title="Enter your sending domain"
      stage={<MailPicture name={ws.name} from={`hello@${host || "yourcompany.com"}`} blank={!host} />}
      onClose={() => navigate("emails", "domains")}
      footer={
        <Button type="submit" form={FORM} busy={busy} disabled={!typed.trim()} icon={<ArrowRight size={14} />}>
          Continue
        </Button>
      }
    >
      <form
        id={FORM}
        className="flex min-w-0 flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim() && !busy) void add();
        }}
      >
        <BoxIcon label="Domain">
          <input
            autoFocus
            value={typed}
            onChange={(e) => (setTyped(e.target.value), setError(""))}
            placeholder={hint("mail.yourcompany.com")}
            aria-label="Domain"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="h-12 w-full min-w-0 rounded-lg bg-card pr-3.5 pl-10 text-[14px] text-ink shadow-input outline-none placeholder:text-faint focus:shadow-input-hover"
          />
        </BoxIcon>
        {bare ? (
          <div>
            <Button size="sm" variant="ghost" onClick={() => setTyped(bare)}>
              Use {bare}
            </Button>
          </div>
        ) : null}
        {registrar ? <RegistrarRow registrar={registrar} /> : null}
        <ErrorNote message={error} />
      </form>
    </Wizard>
  );
}

/** Steps 2 and 3: the records, then the answer. */
function SetUp({ sb, session, ws, navigate, d, reload }: Props & { d: DomainView }) {
  const [checked, setChecked] = useState(false);
  const [asked, setAsked] = useState<{ was: string | null } | null>(null);
  const [error, setError] = useState("");
  const registrar = useRegistrar(session, ws.id, d.domain);
  const checking = !!asked && asked.was === d.checked_at;
  const failed = checkError(d);
  usePoll(reload, checking, { every: 1500, stopAfter: CHECK_MS });
  // Amazon SES makes the records a few seconds after the domain is added.
  usePoll(reload, !checking && !d.records?.length && !failed, { every: 2000, stopAfter: 60_000 });
  const leave = () => navigate("emails", `domains/${d.id}`);
  const records = recordsFor(d.records ?? [], registrar);
  // A GoDaddy domain on Cloudflare's name servers has its records at Cloudflare.
  const dnsName = registrar?.dnsKey ? HOST_NAME[registrar.dnsKey] : "";
  const ready = d.status === "verified";
  const tags = domainTags(d);

  const check = async () => {
    setError("");
    setChecked(true);
    setAsked({ was: d.checked_at });
    setTimeout(() => setAsked(null), CHECK_MS);
    try {
      must(await sb.rpc("sending_domain_check_now", { p_id: d.id }));
      reload();
    } catch (e) {
      setAsked(null);
      setError(errorText(e));
    }
  };

  if (checked || ready)
    return (
      <Wizard
        routed
        name={NAME}
        label={NAME}
        about={d.domain}
        step={3}
        of={STEPS}
        stage={<MailPicture name={ws.name} from={`hello@${d.domain}`} state={ready ? "ready" : "waiting"} />}
        title={ready ? `${d.domain} is ready` : checking ? "Verifying your records" : "Waiting for DNS"}
        sub={ready ? undefined : checking ? "This may take a few seconds." : `${missingLine(d)} DNS changes can take a few hours. Verification continues automatically.`}
        onBack={ready ? undefined : () => setChecked(false)}
        onClose={leave}
        footer={
          <>
            <Button onClick={leave}>Done</Button>
            {ready ? null : (
              <Button variant="ghost" busy={checking} onClick={() => void check()}>
                Check again
              </Button>
            )}
          </>
        }
      >
        {checking && !ready ? null : (
          <div className={CARD}>
            <Line label="Transactional">
              <Badge tone={tags.tx.tone}>{tags.tx.label}</Badge>
            </Line>
            <Line label="Campaigns and workflows">
              <Badge tone={tags.campaigns.tone}>{tags.campaigns.label}</Badge>
            </Line>
          </div>
        )}
        <ErrorNote message={error} className="mt-3" />
      </Wizard>
    );

  return (
    <Wizard
      routed
      name={NAME}
      label={NAME}
      about={d.domain}
      step={2}
      of={STEPS}
      size="lg"
      stage={<MailPicture name={ws.name} from={`hello@${d.domain}`} state="waiting" />}
      title={dnsName ? `Add these records in ${dnsName}` : "Add these records to your DNS"}
      onClose={leave}
      footer={
        <>
          <Button disabled={!records.length} onClick={() => void check()} icon={<ArrowRight size={14} />}>
            Records added
          </Button>
          <Button variant="ghost" onClick={leave}>
            Finish later
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-3">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {registrar?.dnsUrl ? (
            <Button variant="ghost" icon={<ExternalLink size={14} />} onClick={() => window.open(registrar.dnsUrl!, "_blank", "noopener")}>
              Open {dnsName}
            </Button>
          ) : null}
          {records.length ? (
            <Button variant="ghost" icon={<Copy size={14} />} onClick={async () => ((await copyText(recordsText(records))) ? toast("Records copied") : setError("Couldn't copy. Copy each value below."))}>
              Copy all
            </Button>
          ) : null}
        </span>
        <ErrorNote message={error || (missing(d).length || !records.length ? domainNote(failed) : "")} />
        <DnsTip records={records} dns={registrar} />
        {records.length ? <RecordList records={records} campaignsOnly="dmarc" checked={!!d.checked_at} /> : failed ? null : <Loading />}
      </div>
    </Wizard>
  );
}
