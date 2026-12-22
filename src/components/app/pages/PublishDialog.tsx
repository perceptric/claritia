"use client";

// Publish (docs/landing-sites-plan.md section 9): the editor's Publish opens this dialog. Three choices as radio
// cards, named as on Publishing: Claritia domain (the page's ending under Claritia's link), Custom domain (the ending
// under the workspace's domain) and Website integration (a connected WordPress or Shopify, the embed code, or Other
// platform: the address on the team's own site, served by their developer's code). A choice that isn't set up shows
// Connect or Set up, which opens Publishing at its sheet. It opens on the page's saved place. Once published it shows
// the link, and for an embed or another platform the code to copy, from the API's answer.

import { useState } from "react";
import { BoxIcon } from "../fieldIcons";
import { useSiteHint } from "../BrandLook";
import { Code, ExternalLink, FileText, Globe, Link, Monitor } from "../../Icons";
import { CopyButton } from "../CopyButton";
import { HueTile } from "../Hue";
import { Wizard } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { NetworkLogo } from "../NetworkLogo";
import { Select } from "../Select";
import { Badge, Button, errorText, Input, useQuery, type ViewProps } from "../ui";
import { appHost, appOrigin } from "./data";
import { CodeBlock, ICON } from "./SiteParts";
import { fetchLinkDomain, fetchSites, linkDomainKey, publishTo, sitesKey, type Published } from "./sitesApi";
import { cleanSlug, slugProblem } from "@/lib/pages/blocks";
import type { Hue } from "@/lib/nav";
import {
  BUILDER_NAME,
  BUILDERS,
  bareAddress,
  choiceOf,
  cleanAddress,
  domainWords,
  embedSnippet,
  htmlSource,
  isBuilder,
  PATH_HOSTS,
  pathProblem,
  pathSnippet,
  type Builder,
  type Choice,
  type PathHost,
  type SitesCard,
  type SiteWay,
  type Target,
} from "@/lib/pages/siteWords";

export type PublishPage = { id: string; name: string; slug: string; target: Target; target_url: string | null };

type Props = Pick<ViewProps, "session" | "ws"> & {
  page: PublishPage;
  /** Save the page first (the editor's own save). False when that failed. */
  save: () => Promise<boolean>;
  /** Change the page's ending; answers the error, or "". */
  onSlug: (next: string) => Promise<string>;
  onPublished: (r: Published) => void;
  /** Open Publishing at a sheet (and a builder's step). */
  openSites: (card: SitesCard, connect?: Builder) => void;
  onClose: () => void;
};

/** The left edge of a choice's field, under its title: radio, gap, icon tile, gap. */
const FIELD_INDENT = "pl-[60px]";

/** The icon tile's size in px, as on Publishing. */
const TILE = 32;
const LOGO = 14;

function Choice({ on, pick, hue, icon, title, line, connect, connectLabel = "Connect", children }: { on: boolean; pick: () => void; hue: Hue; icon: React.ReactNode; title: string; line: React.ReactNode; connect?: () => void; connectLabel?: string; children?: React.ReactNode }) {
  return (
    <div className={`min-w-0 rounded-xl p-3 transition-shadow duration-[150ms] ${on ? "shadow-[0_0_0_1.5px_var(--color-brand)]" : "shadow-rest"}`}>
      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2">
        <button type="button" role="radio" aria-checked={on} onClick={pick} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus-visible:shadow-focus focus-visible:outline-none">
          <span aria-hidden="true" className={`mt-2 grid size-4 shrink-0 place-items-center rounded-full ${on ? "shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "shadow-[inset_0_0_0_1.5px_var(--color-faint)]"}`}>
            {on ? <span className="size-2 rounded-full bg-brand" /> : null}
          </span>
          <HueTile hue={hue} size={TILE}>
            {icon}
          </HueTile>
          <span className="flex min-w-0 flex-col">
            <span className="font-medium break-words text-ink">{title}</span>
            <span className="min-w-0 text-[12.5px] break-words text-muted">{line}</span>
          </span>
        </button>
        {connect ? (
          <Button variant="ghost" size="sm" onClick={connect}>
            {connectLabel}
          </Button>
        ) : null}
      </div>
      {on && children ? <div className={`mt-2.5 min-w-0 ${FIELD_INDENT}`}>{children}</div> : null}
    </div>
  );
}

/** An input with fixed words before it: "go.acme.com/" then the ending. */
function Prefixed({ prefix, value, onChange, label }: { prefix: string; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex h-9 min-w-0 items-center overflow-hidden rounded-md bg-card shadow-input">
      <span className="max-w-[60%] shrink-0 truncate pl-3 text-[13.5px] text-muted" title={prefix}>
        {prefix}
      </span>
      <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} autoComplete="off" className="h-full min-w-0 flex-1 bg-transparent pr-3 text-[13.5px] text-ink outline-none" />
    </label>
  );
}

/** Website integration's ways: each connected builder, the embed code, and another platform. */
function SitePick({ value, connected, onPick }: { value: SiteWay; connected: Builder[]; onPick: (w: SiteWay) => void }) {
  const ways: { id: SiteWay; label: string; icon: React.ReactNode }[] = [
    ...connected.map((b) => ({ id: b, label: BUILDER_NAME[b], icon: <NetworkLogo id={b} name={BUILDER_NAME[b]} size={LOGO} /> })),
    { id: "embed", label: "Embed code", icon: <Code size={ICON} /> },
    { id: "path", label: "Other platform", icon: <Link size={ICON} /> },
  ];
  return (
    <Select<SiteWay> ariaLabel="Website" className="w-full h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" value={value} onChange={onPick} options={ways.map((w) => ({ value: w.id, label: w.label, icon: w.icon }))} />
  );
}

/** What publishing showed: the link, and the code for a path or an embed. */
function Done({ result, slug }: { result: Published; slug: string }) {
  const [host, setHost] = useState<PathHost>("cloudflare");
  const origin = appOrigin();
  const link = result.link || `${origin}/l/${slug}`;
  const pathCode = result.snippets[host] || pathSnippet(host, result.targetUrl, htmlSource(origin, slug));
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex h-9 min-w-0 items-center gap-0.5 rounded-md bg-paper-deep pr-0.5 pl-3">
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={link}>
          {bareAddress(link)}
        </span>
        <CopyButton text={link} label="Copy link" />
        <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Open the page" title="Open the page" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
          <ExternalLink size={ICON} />
        </a>
      </div>
      {result.target === "path" ? (
        <div className="flex min-w-0 flex-col gap-2.5">
          <span className="flex max-w-full min-w-0">
            <Select<PathHost> ariaLabel="Where your site runs" className="h-8 rounded-sm bg-card px-3 text-[13px] text-ink shadow-input" value={host} onChange={setHost} options={PATH_HOSTS} />
          </span>
          <CodeBlock code={pathCode} />
        </div>
      ) : null}
      {result.target === "embed" ? <CodeBlock code={result.snippet || embedSnippet(origin, slug)} label="Embed code" /> : null}
    </div>
  );
}

export function PublishDialog({ session, ws, page, save, onSlug, onPublished, openSites, onClose }: Props) {
  const hint = useSiteHint();
  const domainQ = useQuery(linkDomainKey(ws.id), () => fetchLinkDomain(session, ws.id), { staleMs: 0 });
  const sitesQ = useQuery(sitesKey(ws.id), () => fetchSites(session, ws.id));
  const saved = page.target;
  const savedUrl = page.target_url ?? "";
  const [choice, setChoice] = useState<Choice>(choiceOf(saved));
  const [ending, setEnding] = useState(page.slug);
  const [siteWay, setSiteWay] = useState<SiteWay | null>(saved === "path" || saved === "embed" || isBuilder(saved) ? saved : null);
  const [pathUrl, setPathUrl] = useState(saved === "path" ? savedUrl : "");
  const [embedUrl, setEmbedUrl] = useState(saved === "embed" ? savedUrl : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Published | null>(null);

  const domain = domainQ.data?.domain ?? null;
  const domainReady = domain?.status === "active";
  const connected = BUILDERS.filter((b) => (sitesQ.data ?? []).some((s) => s.kind === b));
  /** The picked way, else the first connected builder, else the embed code. A builder that's gone falls back too. */
  const way: SiteWay = siteWay && (!isBuilder(siteWay) || connected.includes(siteWay)) ? siteWay : (connected[0] ?? "embed");
  const pick = (c: Choice) => {
    setChoice(c);
    setError("");
  };

  /** The target and address to send, or the reason it can't go yet. */
  const plan = (): { target: Target; url: string } | { problem: string } => {
    if (choice === "claritia") return { target: "claritia", url: "" };
    if (choice === "domain") return domainReady ? { target: "domain", url: "" } : { problem: "Connect your custom domain first." };
    if (isBuilder(way)) return { target: way, url: "" };
    if (way === "path") {
      const problem = pathProblem(pathUrl);
      return problem ? { problem } : { target: "path", url: cleanAddress(pathUrl) };
    }
    const url = cleanAddress(embedUrl);
    if (embedUrl.trim() && !url) return { problem: "Type an address like acme.com/pricing." };
    return { target: "embed", url };
  };

  const publish = async () => {
    const p = plan();
    if ("problem" in p) return setError(p.problem);
    setBusy(true);
    setError("");
    try {
      const next = cleanSlug(ending);
      const wrong = choice !== "site" && next !== page.slug ? slugProblem(next) || (await onSlug(next)) : "";
      if (wrong) return setError(wrong);
      if (!(await save())) return setError("The page couldn't be saved. Try again.");
      const r = await publishTo(session, ws.id, page.id, p.target, p.url);
      setResult(r);
      onPublished(r);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const domainLine = domain ? (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      {domain.hostname}
      {domainReady ? null : <Badge tone={domainWords(domain.status).tone}>{domainWords(domain.status).label}</Badge>}
    </span>
  ) : (
    "Publish on a domain you own, such as go.acme.com"
  );
  const footer = result ? (
    <Button onClick={onClose}>Done</Button>
  ) : (
    <Button onClick={() => void publish()} busy={busy}>
      Publish
    </Button>
  );
  const address = choice === "domain" && domain ? `${domain.hostname}/${ending}` : choice === "site" ? (way === "embed" ? embedUrl : way === "path" ? pathUrl : "") || "yoursite.com" : `${appHost()}/l/${ending}`;
  const siteField: Record<"embed" | "path", React.ReactNode> = {
    embed: (
      <BoxIcon label="Address">
        <Input value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} placeholder={hint("acme.com/pricing")} aria-label="Address of the page it's on" autoComplete="off" className="pl-10" />
      </BoxIcon>
    ),
    path: (
      <BoxIcon label="Address">
        <Input value={pathUrl} onChange={(e) => setPathUrl(e.target.value)} placeholder={hint(`acme.com/${page.slug}`)} aria-label="Address on your site" autoComplete="off" className="pl-10" />
      </BoxIcon>
    ),
  };

  return (
    <Wizard name="Publish" about={page.name} step={result ? 2 : 1} of={2} title={result ? `${page.name} is live` : "Choose where to publish"} label={result ? undefined : `Publish ${page.name}`} onClose={onClose} footer={footer} stage={<BrowserPicture title={page.name} url={address} live={!!result} />}>
      {result ? (
        <Done result={result} slug={page.slug} />
      ) : (
        <div className="flex min-w-0 flex-col gap-2.5">
          <div role="radiogroup" aria-label="Where it goes" className="flex min-w-0 flex-col gap-2.5">
            <Choice on={choice === "claritia"} pick={() => pick("claritia")} hue="orange" icon={<FileText size={ICON} />} title="Claritia domain" line="Default. Hosted and secured by Claritia.">
              <Prefixed prefix={`${appHost()}/l/`} value={ending} onChange={setEnding} label="Page ending" />
            </Choice>
            <Choice on={choice === "domain"} pick={() => pick("domain")} hue="sky" icon={<Globe size={ICON} />} title="Custom domain" line={domainLine} connect={domainReady || !domainQ.data ? undefined : () => openSites("domain")}>
              {domainReady ? <Prefixed prefix={`${domain.hostname}/`} value={ending} onChange={setEnding} label="Page ending" /> : null}
            </Choice>
            <Choice
              on={choice === "site"}
              pick={() => pick("site")}
              hue="teal"
              icon={<Monitor size={ICON} />}
              title="Website integration"
              line="Publish pages directly to your existing website"
              connect={sitesQ.loaded && connected.length < BUILDERS.length ? () => openSites("integration", BUILDERS.find((b) => !connected.includes(b))) : undefined}
              connectLabel="Set up"
            >
              <div className="flex min-w-0 flex-col gap-2">
                <SitePick value={way} connected={connected} onPick={setSiteWay} />
                {isBuilder(way) ? null : siteField[way]}
              </div>
            </Choice>
          </div>
          {error ? (
            <p role="alert" className="text-[12.5px] break-words text-rose">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Wizard>
  );
}
