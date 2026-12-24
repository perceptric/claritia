"use client";

// Landing pages › Publishing (/pages/sites, docs/landing-sites-plan.md section 9): one column on a white page. The
// green bar says where pages are live; one card holds the three ways: Claritia domain (the default), Custom domain
// (DomainCard.tsx's sheet) and Website integration (IntegrationSheet.tsx). The technical parts (the DNS record, the
// code) live in the sheets. ?card= opens a sheet, ?connect= a builder's step, ?page= picks the page for the code.

import { useMemo, useState } from "react";
import { Check, FileText, Globe, Monitor } from "../../Icons";
import { HueTile } from "../Hue";
import { Badge, Button, ErrorNote, Loading, Page, useQuery, type ViewProps } from "../ui";
import { appHost, fetchPages, listKey } from "./data";
import { DomainSheet } from "./DomainCard";
import { IntegrationSheet } from "./IntegrationSheet";
import { fetchLinkDomain, fetchShopifyApp, fetchSites, linkDomainKey, shopifyAppKey, sitesKey } from "./sitesApi";
import { domainWords, liveAt, openingOf, type IntegrationStep } from "@/lib/pages/siteWords";
import type { Hue } from "@/lib/nav";

const TILE = 32;
const ICON = 16;

type Open = { kind: "domain" | "integration"; step: IntegrationStep } | null;

/** The address's query, read once when the screen opens. */
function useAsked() {
  const [asked] = useState(() => {
    const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    return { ...openingOf(q.get("card"), q.get("connect")), page: q.get("page") ?? "" };
  });
  return asked;
}

function Way({ hue, icon, title, line, children }: { hue: Hue; icon: React.ReactNode; title: string; line: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-3.5 first:border-t-0">
      <HueTile hue={hue} size={TILE}>
        {icon}
      </HueTile>
      <div className="flex min-w-[180px] flex-1 flex-col">
        <h2 className="text-[14px] font-medium break-words text-ink">{title}</h2>
        <p className="text-[13px] break-words text-muted">{line}</p>
      </div>
      {children ? <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

function LiveBar({ address }: { address: string }) {
  return (
    <div role="status" className="flex min-w-0 items-center gap-2.5 rounded-lg bg-sage-wash px-3.5 py-2.5 text-[13px] text-sage">
      <Check size={ICON} className="shrink-0" />
      <span className="min-w-0 break-words">
        Pages are published at <b className="font-semibold break-all">{address}</b>
      </span>
    </div>
  );
}

const Active = () => (
  <Badge tone="green" dot>
    Active
  </Badge>
);

/** The custom domain row's right side: Connect, or its state with Manage. */
function DomainSide({ status, loaded, onOpen }: { status: string | null; loaded: boolean; onOpen: () => void }) {
  if (!status)
    return (
      <Button variant="ghost" size="sm" disabled={!loaded} onClick={onOpen}>
        Connect
      </Button>
    );
  const w = domainWords(status);
  return (
    <>
      {status === "active" ? (
        <Active />
      ) : (
        <Badge tone={w.tone} dot>
          {w.label}
        </Badge>
      )}
      <Button variant="ghost" size="sm" onClick={onOpen}>
        Manage
      </Button>
    </>
  );
}

/** The website integration row's right side: Set up, or Active with Manage. */
function SiteSide({ connected, loaded, onOpen }: { connected: boolean; loaded: boolean; onOpen: () => void }) {
  if (!connected)
    return (
      <Button variant="ghost" size="sm" disabled={!loaded} onClick={onOpen}>
        Set up
      </Button>
    );
  return (
    <>
      <Active />
      <Button variant="ghost" size="sm" onClick={onOpen}>
        Manage
      </Button>
    </>
  );
}

export function SitesView(props: ViewProps) {
  const { sb, session, ws, role, navigate } = props;
  const asked = useAsked();
  const pagesQ = useQuery(listKey(ws.id), () => fetchPages(sb, ws.id));
  const domainQ = useQuery(linkDomainKey(ws.id), () => fetchLinkDomain(session, ws.id), { staleMs: 0 });
  const sitesQ = useQuery(sitesKey(ws.id), () => fetchSites(session, ws.id));
  const appQ = useQuery(shopifyAppKey(ws.id), () => fetchShopifyApp(sb, ws.id));
  const [sheet, setSheet] = useState<Open>(() => (asked.sheet ? { kind: asked.sheet, step: asked.step } : null));

  const pages = useMemo(() => pagesQ.data ?? [], [pagesQ.data]);
  const domain = domainQ.data?.domain ?? null;
  const domainActive = domain?.status === "active";
  const address = liveAt(pages, appHost(), domainActive ? domain.hostname : null);
  const sites = sitesQ.data ?? [];
  const sitesReady = sitesQ.loaded || !!sitesQ.data;
  const ready = (pagesQ.loaded || !!pagesQ.data) && (domainQ.loaded || !!domainQ.data);
  const failed = [pagesQ, domainQ, sitesQ].find((q) => q.error && !q.data);
  const close = () => setSheet(null);
  const openDomain = () => setSheet({ kind: "domain", step: "pick" });
  const openSite = () => setSheet({ kind: "integration", step: "pick" });

  return (
    <Page title="Publishing" back={{ label: "Landing pages", onClick: () => navigate("pages") }}>
      <div className="mx-auto flex w-full max-w-[640px] min-w-0 flex-col gap-4 py-2">
        <h1 className="text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">Publishing</h1>
        {failed ? <ErrorNote message={failed.error ?? ""} onRetry={failed.reload} /> : null}
        {ready ? null : <Loading />}
        {ready && address ? <LiveBar address={address} /> : null}
        {ready ? (
          <section aria-label="Publishing options" className="min-w-0 overflow-hidden rounded-xl bg-card shadow-rest">
            <Way hue="orange" icon={<FileText size={ICON} />} title="Claritia domain" line="Default. Hosted and secured by Claritia.">
              {domainActive ? null : <Active />}
            </Way>
            <Way hue="sky" icon={<Globe size={ICON} />} title="Custom domain" line="Publish on a domain you own, such as go.acme.com">
              <DomainSide status={domain?.status ?? null} loaded={!!domainQ.data} onOpen={openDomain} />
            </Way>
            <Way hue="teal" icon={<Monitor size={ICON} />} title="Website integration" line="Publish pages directly to your existing website">
              <SiteSide connected={sites.length > 0} loaded={sitesReady} onOpen={openSite} />
            </Way>
          </section>
        ) : null}
      </div>
      {ready && sheet?.kind === "domain" ? <DomainSheet session={session} ws={ws} role={role} state={domainQ.data ?? null} onState={domainQ.set} onClose={close} /> : null}
      {ready && sitesReady && sheet?.kind === "integration" ? (
        <IntegrationSheet session={session} ws={ws} pages={pages} sites={sites} shopifyApp={appQ.data ?? null} pageId={asked.page} start={sheet.step} onSites={sitesQ.reload} onClose={close} />
      ) : null}
    </Page>
  );
}
