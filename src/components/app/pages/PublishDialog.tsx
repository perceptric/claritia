"use client";

// Publish (docs/landing-sites-plan.md sections 3 and 4): the editor's Publish opens this dialog. Four choices as radio
// cards, each with its own field: the page's ending under the workspace's domain (or Claritia's link while there's
// no domain), the address on the team's own site, WordPress or Shopify, and the address of the page it's embedded on.
// A choice that isn't set up shows Connect, which opens Where pages live at its card. It opens on the page's saved
// place. Once published it shows the link, and for a path or an embed the code to copy, from the API's answer.

import { useState } from "react";
import { Code, ExternalLink, Globe, Link } from "../../Icons";
import { CopyButton } from "../CopyButton";
import { Modal } from "../meetings/parts";
import { Badge, Button, errorText, Input, Segmented, useQuery, type ViewProps } from "../ui";
import { appHost, appOrigin } from "./data";
import type { SitesCard } from "./PagesStart";
import { BuilderLogo, CodeBlock, ICON } from "./SiteParts";
import { fetchLinkDomain, fetchSites, linkDomainKey, publishTo, sitesKey, type Published } from "./sitesApi";
import { cleanSlug, slugProblem } from "@/lib/pages/blocks";
import {
  BUILDER_NAME,
  BUILDERS,
  bareAddress,
  cleanAddress,
  domainWords,
  embedSnippet,
  htmlSource,
  isBuilder,
  PATH_HOSTS,
  pathProblem,
  pathSnippet,
  wayOf,
  type Builder,
  type PathHost,
  type Target,
  type Way,
} from "@/lib/pages/siteWords";

export type PublishPage = { id: string; name: string; slug: string; target: Target; target_url: string | null };

type Props = Pick<ViewProps, "session" | "ws"> & {
  page: PublishPage;
  /** Save the page first (the editor's own save). False when that failed. */
  save: () => Promise<boolean>;
  /** Change the page's ending; answers the error, or "". */
  onSlug: (next: string) => Promise<string>;
  onPublished: (r: Published) => void;
  /** Open Where pages live at a card (and a builder's sheet). */
  openSites: (card: SitesCard, connect?: Builder) => void;
  onClose: () => void;
};

/** The left edge of a choice's field, under its title: radio, gap, icon tile, gap. */
const FIELD_INDENT = "pl-[60px]";

function Choice({ on, pick, icon, title, line, connect, children }: { on: boolean; pick: () => void; icon: React.ReactNode; title: string; line: React.ReactNode; connect?: () => void; children?: React.ReactNode }) {
  return (
    <div className={`min-w-0 rounded-xl p-3 transition-shadow duration-[150ms] ${on ? "shadow-[0_0_0_1.5px_var(--color-brand)]" : "shadow-rest"}`}>
      <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2">
        <button type="button" role="radio" aria-checked={on} onClick={pick} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus-visible:shadow-focus focus-visible:outline-none">
          <span aria-hidden="true" className={`mt-2 grid size-4 shrink-0 place-items-center rounded-full ${on ? "shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "shadow-[inset_0_0_0_1.5px_var(--color-faint)]"}`}>
            {on ? <span className="size-2 rounded-full bg-brand" /> : null}
          </span>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink">{icon}</span>
          <span className="flex min-w-0 flex-col">
            <span className="font-medium break-words text-ink">{title}</span>
            <span className="min-w-0 text-[12.5px] break-words text-muted">{line}</span>
          </span>
        </button>
        {connect ? (
          <Button variant="ghost" size="sm" onClick={connect}>
            Connect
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

function BuilderPick({ value, connected, onPick }: { value: Builder | null; connected: Builder[]; onPick: (b: Builder) => void }) {
  return (
    <div role="radiogroup" aria-label="Web builder" className="flex min-w-0 flex-wrap gap-1.5">
      {connected.map((b) => (
        <button
          key={b}
          type="button"
          role="radio"
          aria-checked={value === b}
          onClick={() => onPick(b)}
          className={`press inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-[12.5px] font-medium text-ink transition-shadow duration-[150ms] focus-visible:shadow-focus focus-visible:outline-none ${value === b ? "shadow-[0_0_0_1.5px_var(--color-brand)]" : "shadow-chip hover:bg-hover"}`}
        >
          <BuilderLogo kind={b} />
          {BUILDER_NAME[b]}
        </button>
      ))}
    </div>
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
            <Segmented<PathHost> size="sm" value={host} onChange={setHost} options={PATH_HOSTS} label="Where your site runs" />
          </span>
          <CodeBlock code={pathCode} />
        </div>
      ) : null}
      {result.target === "embed" ? <CodeBlock code={result.snippet || embedSnippet(origin, slug)} label="Embed code" /> : null}
    </div>
  );
}

export function PublishDialog({ session, ws, page, save, onSlug, onPublished, openSites, onClose }: Props) {
  const domainQ = useQuery(linkDomainKey(ws.id), () => fetchLinkDomain(session, ws.id), { staleMs: 0 });
  const sitesQ = useQuery(sitesKey(ws.id), () => fetchSites(session, ws.id));
  const saved = page.target;
  const savedUrl = page.target_url ?? "";
  const [way, setWay] = useState<Way>(wayOf(saved));
  const [ending, setEnding] = useState(page.slug);
  const [pathUrl, setPathUrl] = useState(saved === "path" ? savedUrl : "");
  const [embedUrl, setEmbedUrl] = useState(saved === "embed" ? savedUrl : "");
  const [picked, setPicked] = useState<Builder | null>(isBuilder(saved) ? saved : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Published | null>(null);

  const domain = domainQ.data?.domain ?? null;
  const domainReady = domain?.status === "active";
  const connected = BUILDERS.filter((b) => (sitesQ.data ?? []).some((s) => s.kind === b));
  const builder = picked && connected.includes(picked) ? picked : (connected[0] ?? null);
  const pick = (w: Way) => {
    setWay(w);
    setError("");
  };

  /** The target and address to send, or the reason it can't go yet. */
  const plan = (): { target: Target; url: string } | { problem: string } => {
    if (way === "domain") return { target: domainReady ? "domain" : "claritia", url: "" };
    if (way === "path") {
      const problem = pathProblem(pathUrl);
      return problem ? { problem } : { target: "path", url: cleanAddress(pathUrl) };
    }
    if (way === "builder") return builder ? { target: builder, url: "" } : { problem: "Connect WordPress or Shopify first." };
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
      const wrong = way === "domain" && next !== page.slug ? slugProblem(next) || (await onSlug(next)) : "";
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
    appHost()
  );
  const footer = result ? (
    <Button onClick={onClose}>Done</Button>
  ) : (
    <>
      <Button variant="plain" onClick={onClose}>
        Cancel
      </Button>
      <Button onClick={() => void publish()} busy={busy}>
        Publish
      </Button>
    </>
  );

  return (
    <Modal title={result ? `${page.name} is live` : `Publish ${page.name}`} onClose={onClose} footer={footer} wide>
      {result ? (
        <Done result={result} slug={page.slug} />
      ) : (
        <div className="flex min-w-0 flex-col gap-2.5">
          <div role="radiogroup" aria-label="Where it goes" className="flex min-w-0 flex-col gap-2.5">
            <Choice on={way === "domain"} pick={() => pick("domain")} icon={<Globe size={ICON} />} title="Your domain" line={domainLine} connect={domainReady ? undefined : () => openSites("domain")}>
              <Prefixed prefix={domainReady ? `${domain.hostname}/` : `${appHost()}/l/`} value={ending} onChange={setEnding} label="Page ending" />
            </Choice>
            <Choice on={way === "path"} pick={() => pick("path")} icon={<Link size={ICON} />} title="A path on your site" line="acme.com/spring, through Cloudflare, Vercel, Netlify or Next.js">
              <Input value={pathUrl} onChange={(e) => setPathUrl(e.target.value)} placeholder={`acme.com/${page.slug}`} aria-label="Address on your site" autoComplete="off" />
            </Choice>
            <Choice
              on={way === "builder"}
              pick={() => pick("builder")}
              icon={
                <span className="flex gap-0.5">
                  <BuilderLogo kind="wordpress" />
                  <BuilderLogo kind="shopify" />
                </span>
              }
              title="Your web builder"
              line="A real page in your site's pages"
              connect={connected.length < BUILDERS.length && sitesQ.loaded ? () => openSites("builders", BUILDERS.find((b) => !connected.includes(b))) : undefined}
            >
              {connected.length ? <BuilderPick value={builder} connected={connected} onPick={setPicked} /> : null}
            </Choice>
            <Choice on={way === "embed"} pick={() => pick("embed")} icon={<Code size={ICON} />} title="Embed" line="One snippet for Webflow, Framer, Wix, Squarespace or any site">
              <Input value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} placeholder="acme.com/pricing" aria-label="Address of the page it's on" autoComplete="off" />
            </Choice>
          </div>
          {error ? (
            <p role="alert" className="text-[12.5px] break-words text-rose">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
