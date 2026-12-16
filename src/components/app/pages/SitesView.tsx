"use client";

// Landing pages › Where pages live (/pages/sites, docs/landing-sites-plan.md section 4): three cards on a gray well.
// Your domain (DomainCard.tsx), A path on your site (a page, the address on the team's site, and the code for
// Cloudflare, Vercel, Netlify or Next.js), and Web builders (WordPress and Shopify connect in a sheet; Webflow and
// Framer get the embed code). ?card= scrolls to a card, ?connect= opens a builder's sheet, ?page= picks the page.

import { useEffect, useMemo, useState } from "react";
import { Code, Grid, Link } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Sheet } from "../Sheet";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Field, Input, Loading, Page, Segmented, useQuery, type ViewProps } from "../ui";
import { appOrigin, fetchPages, listKey, type PageRow } from "./data";
import { CardHeader, DomainCard } from "./DomainCard";
import type { SitesCard } from "./PagesStart";
import { BuilderLogo, CodeBlock, ICON } from "./SiteParts";
import { connectSite, fetchShopifyApp, fetchSites, removeSite, shopifyAppKey, sitesKey, type ConnectBody, type SiteConnection } from "./sitesApi";
import { BUILDER_NAME, BUILDERS, cleanAddress, embedSnippet, htmlSource, PATH_HOSTS, pathSnippet, type Builder, type PathHost } from "@/lib/pages/siteWords";

const SELECT = "h-9 w-full min-w-0 rounded-md bg-card px-3 text-[13.5px] text-ink shadow-input";
const LOGO = 24;
const CARDS: SitesCard[] = ["domain", "path", "builders"];
const cardId = (c: SitesCard) => `sites-${c}`;

/** The address's query, read once when the screen opens. */
function useAsked() {
  const [asked] = useState(() => {
    const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    const card = CARDS.find((c) => c === q.get("card")) ?? null;
    const connect = BUILDERS.find((b) => b === q.get("connect")) ?? null;
    return { card, connect, page: q.get("page") ?? "" };
  });
  return asked;
}

/** A page picker. */
function PagePick({ pages, value, onChange }: { pages: PageRow[]; value: string; onChange: (id: string) => void }) {
  const options = pages.map((p) => ({ value: p.id, label: p.name }));
  return <Select<string> value={value} options={options} onChange={onChange} ariaLabel="Page" placeholder="Pick a page" className={SELECT} />;
}

/** The page a card opens on: the one asked for, else one already there, else the newest. */
const firstPick = (pages: PageRow[], asked: string, prefer: (p: PageRow) => boolean) => (pages.find((p) => p.id === asked) ?? pages.find(prefer) ?? pages[0])?.id ?? "";

function PathCard({ pages, asked }: { pages: PageRow[]; asked: string }) {
  const [pageId, setPageId] = useState(() => firstPick(pages, asked, (p) => p.target === "path"));
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const saved = page?.target === "path" ? (page.target_url ?? "") : "";
  const [typed, setTyped] = useState<{ id: string; text: string } | null>(null);
  const address = typed && typed.id === page?.id ? typed.text : saved;
  const [host, setHost] = useState<PathHost>("cloudflare");
  const slug = page?.slug ?? "";
  const source = htmlSource(appOrigin(), slug);
  const clean = cleanAddress(address) || `yoursite.com/${slug}`;
  return (
    <section id={cardId("path")} aria-label="A path on your site" className="min-w-0 scroll-mt-4 overflow-hidden rounded-xl bg-card shadow-rest">
      <CardHeader icon={<Link size={ICON} />} title="A path on your site">
        {page ? (
          <span className="ml-auto flex max-w-full min-w-0">
            <Segmented<PathHost> size="sm" value={host} onChange={setHost} options={PATH_HOSTS} label="Where your site runs" />
          </span>
        ) : null}
      </CardHeader>
      {page ? (
        <div className="flex min-w-0 flex-col gap-3 p-4">
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            <PagePick pages={pages} value={page.id} onChange={setPageId} />
            <Input value={address} onChange={(e) => setTyped({ id: page.id, text: e.target.value })} placeholder={`acme.com/${slug}`} aria-label="Address on your site" autoComplete="off" />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span className="text-muted">Opens</span>
            <span className="min-w-0 truncate font-mono text-[12px] text-ink" title={source}>
              {source.replace("https://", "")}
            </span>
          </div>
          <CodeBlock code={pathSnippet(host, clean, source)} label={`Code for ${PATH_HOSTS.find((h) => h.value === host)?.label ?? ""}`} />
        </div>
      ) : (
        <p className="p-4 text-[13px] text-muted">No pages yet.</p>
      )}
    </section>
  );
}

function ConnectSheet({ kind, hasApp, onClose, onConnect }: { kind: Builder; hasApp: { account: string } | null; onClose: () => void; onConnect: (body: ConnectBody) => Promise<string> }) {
  const [site, setSite] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<"" | "keys" | "app">("");
  const [error, setError] = useState("");
  const wp = kind === "wordpress";
  const ready = !!site.trim() && !!secret.trim() && (!wp || !!username.trim());
  const send = async (body: ConnectBody, how: "keys" | "app") => {
    setBusy(how);
    setError("");
    const failed = await onConnect(body);
    setBusy("");
    if (failed) setError(failed);
    else onClose();
  };
  const keys = (): ConnectBody => (wp ? { kind: "wordpress", site: site.trim(), username: username.trim(), secret: secret.trim() } : { kind: "shopify", site: site.trim(), secret: secret.trim() });
  return (
    <Sheet
      title={`Connect ${BUILDER_NAME[kind]}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="connect-site" disabled={!ready || !!busy} busy={busy === "keys"}>
            Connect
          </Button>
        </>
      }
    >
      <form
        id="connect-site"
        className="flex min-w-0 flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void send(keys(), "keys");
        }}
      >
        {!wp && hasApp ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-paper px-3 py-2.5">
            <BuilderLogo kind="shopify" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={hasApp.account}>
              {hasApp.account || "Shopify"}
            </span>
            <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "app"} onClick={() => void send({ kind: "shopify", useApp: true }, "app")}>
              Use my Shopify app
            </Button>
          </div>
        ) : null}
        <Field label={wp ? "Site address" : "Store address"}>
          <Input value={site} onChange={(e) => setSite(e.target.value)} placeholder={wp ? "acme.com" : "acme.myshopify.com"} autoComplete="off" autoFocus />
        </Field>
        {wp ? (
          <Field label="Username">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          </Field>
        ) : null}
        <Field label={wp ? "Application Password" : "Admin API token"}>
          <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" className="font-mono" />
        </Field>
        {error ? <ErrorNote message={error} /> : null}
      </form>
    </Sheet>
  );
}

function EmbedSheet({ pages, asked, onClose }: { pages: PageRow[]; asked: string; onClose: () => void }) {
  const [pageId, setPageId] = useState(() => firstPick(pages, asked, (p) => p.target === "embed"));
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  return (
    <Sheet title="Get embed" onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        {page ? (
          <>
            <Field label="Page">
              <PagePick pages={pages} value={page.id} onChange={setPageId} />
            </Field>
            <CodeBlock code={embedSnippet(appOrigin(), page.slug)} label="Embed code" />
            {page.status === "live" ? null : <p className="text-[12.5px] text-muted">It shows once the page is published.</p>}
          </>
        ) : (
          <p className="text-[13px] text-muted">No pages yet.</p>
        )}
      </div>
    </Sheet>
  );
}

function Row({ logo, name, line, children }: { logo: React.ReactNode; name: string; line: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-2.5 first:border-t-0">
      {logo}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium break-words text-ink">{name}</span>
        <span className="min-w-0 truncate text-[12.5px] text-muted" title={line}>
          {line}
        </span>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-1">{children}</span>
    </div>
  );
}

const pagesWord = (n: number) => (n === 1 ? "1 page" : `${n} pages`);

function BuildersCard({ sb, session, ws, pages, asked }: Pick<ViewProps, "sb" | "session" | "ws"> & { pages: PageRow[]; asked: { connect: Builder | null; page: string } }) {
  const q = useQuery(sitesKey(ws.id), () => fetchSites(session, ws.id));
  const app = useQuery(shopifyAppKey(ws.id), () => fetchShopifyApp(sb, ws.id));
  const [sheet, setSheet] = useState<Builder | "embed" | null>(asked.connect);
  const sites = q.data ?? [];
  const byKind = (k: Builder) => sites.find((s) => s.kind === k) ?? null;

  const connect = async (body: ConnectBody): Promise<string> => {
    try {
      await connectSite(session, ws.id, body);
      q.reload();
      toast(`${BUILDER_NAME[body.kind]} connected`);
      return "";
    } catch (e) {
      return errorText(e);
    }
  };
  const remove = async (c: SiteConnection) => {
    const ok = await askConfirm(`Remove ${BUILDER_NAME[c.kind]}?`, { body: "Pages already there stay. Publishing to it stops until you connect it again.", ok: "Remove", danger: true });
    if (!ok) return;
    try {
      await q.mutate((list) => list.filter((s) => s.kind !== c.kind), () => removeSite(session, ws.id, c.kind));
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };

  const builderRow = (k: Builder) => {
    const c = byKind(k);
    const live = pages.filter((p) => p.target === k && p.status === "live").length;
    const line = c ? [c.site, live ? pagesWord(live) : ""].filter(Boolean).join(", ") : "Not connected";
    return (
      <Row key={k} logo={<BuilderLogo kind={k} size={LOGO} />} name={BUILDER_NAME[k]} line={q.loaded ? line : ""}>
        {c ? (
          <>
            <Badge tone="green" dot>
              Connected
            </Badge>
            <MoreMenu label={`More for ${BUILDER_NAME[k]}`} items={[{ label: "Remove", danger: true, run: () => void remove(c) }]} />
          </>
        ) : (
          <Button variant="ghost" size="sm" disabled={!q.loaded} onClick={() => setSheet(k)}>
            Connect
          </Button>
        )}
      </Row>
    );
  };
  const embedRow = (domain: string, name: string) => (
    <Row key={name} logo={<BrandLogo domain={domain} name={name} size={LOGO} />} name={name} line="Use a path or embed">
      <Button variant="ghost" size="sm" onClick={() => setSheet("embed")}>
        <Code size={ICON} /> Get embed
      </Button>
    </Row>
  );

  return (
    <section id={cardId("builders")} aria-label="Web builders" className="min-w-0 scroll-mt-4 overflow-hidden rounded-xl bg-card shadow-rest">
      <CardHeader icon={<Grid size={ICON} />} title="Web builders" />
      {q.error && !q.data ? (
        <div className="p-4 pb-0">
          <ErrorNote message={q.error} onRetry={q.reload} />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col">
        {BUILDERS.map(builderRow)}
        {embedRow("webflow.com", "Webflow")}
        {embedRow("framer.com", "Framer")}
      </div>
      {sheet === "embed" ? <EmbedSheet pages={pages} asked={asked.page} onClose={() => setSheet(null)} /> : null}
      {sheet && sheet !== "embed" ? <ConnectSheet kind={sheet} hasApp={app.data ?? null} onClose={() => setSheet(null)} onConnect={connect} /> : null}
    </section>
  );
}

export function SitesView(props: ViewProps) {
  const { sb, session, ws, role, navigate } = props;
  const asked = useAsked();
  const q = useQuery(listKey(ws.id), () => fetchPages(sb, ws.id));
  const pages = useMemo(() => q.data ?? [], [q.data]);
  const ready = q.loaded || !!q.data;

  useEffect(() => {
    if (!asked.card || !ready) return;
    document.getElementById(cardId(asked.card))?.scrollIntoView({ block: "start" });
  }, [asked.card, ready]);

  return (
    <Page title="Where pages live" back={{ label: "Landing pages", onClick: () => navigate("pages") }} well>
      {q.error && !q.data ? <ErrorNote message={q.error} onRetry={q.reload} className="mb-4" /> : null}
      {ready ? (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <div id={cardId("domain")} className="min-w-0 scroll-mt-4">
              <DomainCard session={session} ws={ws} role={role} />
            </div>
            <BuildersCard sb={sb} session={session} ws={ws} pages={pages} asked={asked} />
          </div>
          <PathCard pages={pages} asked={asked.page} />
        </div>
      ) : (
        <Loading />
      )}
    </Page>
  );
}
