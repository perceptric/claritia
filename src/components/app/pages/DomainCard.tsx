"use client";

// Publishing › Connect custom domain (docs/landing-sites-plan.md section 9): the workspace's link domain, the same
// one Settings › Link domain manages (/api/link-domain: owners add and remove it, on paid plans). The Domain field
// looks up who the domain is registered with (/api/pages/registrar) and shows the one DNS record to add, with Open
// <registrar> when we know its DNS page and Send instructions to your developer. Once saved it shows whether the
// record is found, the three steps, Check now and Remove. Nothing here is set up for the team: they add the record.

import { useEffect, useState } from "react";
import { FieldName } from "../fieldIcons";
import { useSiteHint } from "../BrandLook";
import { Check, ExternalLink, Mail } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { NetworkLogo } from "../NetworkLogo";
import { Wizard } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, type Role, type ViewProps } from "../ui";
import { DeveloperSheet } from "./DeveloperSheet";
import { DnsRecord, ICON } from "./SiteParts";
import { DnsTip } from "../views/DnsRecords";
import { fetchRegistrar, linkDomainAct, linkDomainKey, type LinkDomainState } from "./sitesApi";
import { apexOf, domainSteps, domainWords, HOST_NAME, typedHost, type Registrar } from "@/lib/pages/siteWords";

const TITLE = "Connect custom domain";
/** The registrar is looked up once typing stops for this long. */
const LOOKUP_PAUSE_MS = 500;
const LOGO = 20;
const FORM_ID = "custom-domain";

/** The certificate service's own words aren't for people: they read as this plain line. */
const lastErrorWords = (e: string) => (e.startsWith("Certificate:") ? "The SSL certificate isn't ready yet. Check again in a few minutes." : e);

type Domain = NonNullable<LinkDomainState["domain"]>;

/** Who `host` is registered with, once typing stops; null while looking or when it can't be told. */
export function useRegistrar(session: ViewProps["session"], ws: string, host: string): Registrar | null {
  const [found, setFound] = useState<{ host: string; registrar: Registrar | null } | null>(null);
  useEffect(() => {
    if (!host) return;
    let current = true;
    const look = async () => {
      const registrar = await fetchRegistrar(session, ws, host);
      if (current) setFound({ host, registrar });
    };
    const timer = setTimeout(() => void look(), LOOKUP_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [session, ws, host]);
  return found && found.host === host ? found.registrar : null;
}

/** "Registered with GoDaddy", with its logo, on a gray row. */
export function RegistrarRow({ registrar }: { registrar: Registrar }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-paper px-3 py-2.5">
      <NetworkLogo id={registrar.key} name={registrar.name} size={LOGO} />
      <span className="min-w-0 text-[13px] break-words text-body">
        Registered with <b className="font-medium text-ink">{registrar.name}</b>
      </span>
    </div>
  );
}

/** The record to add, where to add it, and the two ways to get it added. */
function AddRecord({ hostname, target, registrar, found, onDeveloper }: { hostname: string; target: string; registrar: Registrar | null; found?: boolean; onDeveloper: () => void }) {
  const dnsName = registrar?.dnsKey ? HOST_NAME[registrar.dnsKey] : "";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <FieldName>{dnsName ? `Add this record in ${dnsName}` : `Add this record where you manage ${apexOf(hostname)}`}</FieldName>
      <DnsRecord hostname={hostname} target={target} found={found} />
      <DnsTip records={[{ type: "CNAME", status: found ? "verified" : "waiting" }]} dns={registrar} />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {registrar?.dnsUrl && dnsName ? (
          <a href={registrar.dnsUrl} target="_blank" rel="noopener noreferrer" className="press inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-[13px] font-medium text-ink shadow-chip transition-colors duration-[150ms] hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
            Open {dnsName}
            <ExternalLink size={ICON} className="text-muted" />
          </a>
        ) : null}
        <Button variant="ghost" size="sm" onClick={onDeveloper}>
          <Mail size={ICON} /> Send instructions to your developer
        </Button>
      </div>
    </div>
  );
}

function Steps({ d }: { d: Domain }) {
  return (
    <ol className="flex flex-col">
      {domainSteps(d).map((s) => (
        <li key={s.label} className="flex min-w-0 items-center gap-2.5 py-1.5">
          <span aria-hidden="true" className={`flex size-[22px] shrink-0 items-center justify-center rounded-full ${s.done ? "bg-sage-wash text-sage" : "bg-paper-deep text-faint"}`}>
            <Check size={12} />
          </span>
          <span className={`min-w-0 flex-1 break-words ${s.done ? "text-ink" : "text-muted"}`}>{s.label}</span>
          <span className="sr-only">{s.done ? "Done" : "Pending"}</span>
        </li>
      ))}
    </ol>
  );
}

/** Why the domain can't be added from here, or "". */
const blockedWords = (paid: boolean, owner: boolean) => {
  if (!paid) return "Custom domains are on the Scale plan.";
  if (!owner) return "Only a workspace owner can connect a domain.";
  return "";
};

type Props = Pick<ViewProps, "session" | "ws"> & {
  role: Role;
  state: LinkDomainState | null;
  onState: (next: LinkDomainState) => void;
  onClose: () => void;
};

export function DomainSheet({ session, ws, role, state, onState, onClose }: Props) {
  const hint = useSiteHint();
  const d = state?.domain ?? null;
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"" | "add" | "check" | "remove">("");
  const [error, setError] = useState("");
  const [developer, setDeveloper] = useState(false);
  const owner = role === "owner";
  const host = d ? d.hostname : typedHost(typed);
  const registrar = useRegistrar(session, ws.id, host);
  const target = state?.target ?? "";

  const act = async (action: "add" | "check" | "remove", hostname?: string) => {
    setBusy(action);
    setError("");
    try {
      onState(await linkDomainAct(session, ws.id, action, hostname));
      invalidate(linkDomainKey(ws.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const remove = async (hostname: string) => {
    const ok = await askConfirm(`Remove ${hostname}`, { body: "Pages and links on this domain will stop working. Their Claritia links aren't affected.", ok: "Remove", danger: true });
    if (ok) void act("remove");
  };

  if (developer) return <DeveloperSheet session={session} ws={ws} title={TITLE} ask={{ topic: "domain", hostname: host }} onBack={() => setDeveloper(false)} onClose={onClose} />;

  const blocked = blockedWords(state?.paid ?? true, owner);
  const active = d?.status === "active";
  const footer = d ? (
    <>
      {active ? <Button onClick={onClose}>Done</Button> : null}
      <Button variant={active ? "ghost" : "primary"} disabled={!!busy} busy={busy === "check"} onClick={() => void act("check")}>
        Check now
      </Button>
      {owner ? (
        <Button variant="plain" disabled={!!busy} busy={busy === "remove"} onClick={() => void remove(d.hostname)}>
          Remove
        </Button>
      ) : null}
    </>
  ) : (
    <Button type="submit" form={FORM_ID} disabled={!host || !!blocked || !state} busy={busy === "add"}>
      Connect domain
    </Button>
  );

  return (
    <Wizard name={TITLE} step={active ? 3 : d ? 2 : 1} of={3} title={active ? `${d.hostname} is ready` : d ? `Waiting for ${d.hostname}` : "Enter your domain"} label={TITLE} onClose={onClose} footer={footer} stage={<BrowserPicture url={d?.hostname ?? (host || "go.yourcompany.com")} blank={!d && !host} live={active} />}>
      <form
        id={FORM_ID}
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!d && host && !blocked) void act("add", host);
        }}
      >
        {d ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="min-w-0 text-[16px] font-medium break-all text-ink">{d.hostname}</span>
            <Badge tone={active ? "green" : domainWords(d.status).tone} dot>
              {active ? "Active" : domainWords(d.status).label}
            </Badge>
          </div>
        ) : (
          <Field label="Domain">
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={hint("go.acme.com")} autoComplete="off" autoFocus />
          </Field>
        )}
        {registrar ? <RegistrarRow registrar={registrar} /> : null}
        {blocked && !d ? <p className="text-[13px] break-words text-muted">{blocked}</p> : null}
        {host && target ? <AddRecord hostname={host} target={target} registrar={registrar} found={d ? d.dns_ok : undefined} onDeveloper={() => setDeveloper(true)} /> : null}
        {d ? <Steps d={d} /> : null}
        {d?.last_error && !active ? <p className="text-[13px] break-words text-muted">{lastErrorWords(d.last_error)}</p> : null}
        {error ? <ErrorNote message={error} onClose={() => setError("")} /> : null}
      </form>
    </Wizard>
  );
}
