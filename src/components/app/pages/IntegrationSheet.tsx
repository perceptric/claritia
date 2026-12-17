"use client";

// Publishing › Website integration (docs/landing-sites-plan.md section 9): "Select your website platform" as a grid
// of six logos, and Continue with <platform>. WordPress and Shopify connect with their keys (site_connections, through
// /api/pages/sites) or show their connection with Remove; Webflow, Framer, Wix and Squarespace show the embed code with
// where to paste it. Other platform, and Send instructions to your developer, email the setup steps to a developer.

import { useState } from "react";
import { Mail } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { NetworkLogo } from "../NetworkLogo";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, Field, Input, type ViewProps } from "../ui";
import { appOrigin, type PageRow } from "./data";
import { DeveloperSheet } from "./DeveloperSheet";
import { CodeBlock, ICON } from "./SiteParts";
import { connectSite, removeSite, type ConnectBody, type SiteConnection } from "./sitesApi";
import { BUILDER_NAME, embedSnippet, type Builder, type EmbedPlatform, type IntegrationStep } from "@/lib/pages/siteWords";

const TITLE = "Website integration";
const TILE_LOGO = 36;
const ROW_LOGO = 24;
const SELECT = "h-9 w-full min-w-0 rounded-md bg-card px-3 text-[13.5px] text-ink shadow-input";

type Platform = Builder | EmbedPlatform;
const PLATFORMS: { id: Platform; name: string }[] = [
  { id: "wordpress", name: "WordPress" },
  { id: "shopify", name: "Shopify" },
  { id: "webflow", name: "Webflow" },
  { id: "framer", name: "Framer" },
  { id: "wix", name: "Wix" },
  { id: "squarespace", name: "Squarespace" },
];
const nameOf = (p: Platform) => PLATFORMS.find((x) => x.id === p)?.name ?? "";

/** Where each site builder takes the embed code. */
const PASTE_WHERE: Record<EmbedPlatform, string> = {
  webflow: "In Webflow, add an Embed element to the page and paste the code.",
  framer: "In Framer, add an Embed to the page, choose HTML and paste the code.",
  wix: "In Wix, add Embed Code › Embed HTML to the page and paste the code.",
  squarespace: "In Squarespace, add a Code block to the page and paste the code.",
};

type Props = Pick<ViewProps, "session" | "ws"> & {
  pages: PageRow[];
  sites: SiteConnection[];
  /** The Shopify store connected in Apps, which can be used for pages too. */
  shopifyApp: { account: string } | null;
  /** The page the code is for (?page=). */
  pageId: string;
  start: IntegrationStep;
  onSites: () => void;
  onClose: () => void;
};

/** "Select your website platform": the six tiles, the picked one ringed in black. */
function PlatformGrid({ picked, connected, onPick, onOther }: { picked: Platform | null; connected: Builder[]; onPick: (p: Platform) => void; onOther: () => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 p-5">
      <span id="platform-label" className="text-[13px] font-medium text-ink">
        Select your website platform
      </span>
      <div role="radiogroup" aria-labelledby="platform-label" className="grid min-w-0 grid-cols-3 gap-2.5">
        {PLATFORMS.map((p) => {
          const on = picked === p.id;
          const linked = connected.some((b) => b === p.id);
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(p.id)}
              className={`press flex min-w-0 flex-col items-center gap-2 rounded-xl px-2 py-4 text-center transition-shadow duration-[150ms] focus-visible:shadow-focus focus-visible:outline-none ${on ? "shadow-[0_0_0_2px_var(--color-brand)]" : "shadow-rest hover:shadow-hover"}`}
            >
              <NetworkLogo id={p.id} name={p.name} size={TILE_LOGO} />
              <span className="min-w-0 text-[13px] font-medium break-words text-ink">{p.name}</span>
              {linked ? (
                <Badge tone="green" dot>
                  Connected
                </Badge>
              ) : null}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={onOther} className="self-start rounded-sm text-[13px] font-medium text-ink underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none">
        Other platform
      </button>
    </div>
  );
}

/** WordPress or Shopify: the keys to connect with, or the connection with Remove. */
function BuilderStep({ kind, site, shopifyApp, busy, error, fields }: { kind: Builder; site: SiteConnection | null; shopifyApp: { account: string } | null; busy: "" | "keys" | "app"; error: string; fields: BuilderFields }) {
  const wp = kind === "wordpress";
  if (site)
    return (
      <div className="flex min-w-0 flex-col gap-4 p-5">
        <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl px-4 py-3 shadow-rest">
          <NetworkLogo id={kind} name={BUILDER_NAME[kind]} size={ROW_LOGO} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium break-words text-ink">{BUILDER_NAME[kind]}</span>
            <span className="min-w-0 truncate text-[12.5px] text-muted" title={site.site}>
              {site.site}
            </span>
          </span>
          <Badge tone="green" dot>
            Connected
          </Badge>
        </div>
        {error ? <ErrorNote message={error} /> : null}
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-4 p-5">
      {!wp && shopifyApp ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-paper px-3 py-2.5">
          <NetworkLogo id="shopify" name="Shopify" size={ICON} />
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={shopifyApp.account}>
            {shopifyApp.account || "Shopify"}
          </span>
          <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === "app"} onClick={fields.useApp}>
            Use my Shopify app
          </Button>
        </div>
      ) : null}
      <Field label={wp ? "Site address" : "Store address"}>
        <Input value={fields.site} onChange={(e) => fields.setSite(e.target.value)} placeholder={wp ? "acme.com" : "acme.myshopify.com"} autoComplete="off" autoFocus />
      </Field>
      {wp ? (
        <Field label="Username">
          <Input value={fields.username} onChange={(e) => fields.setUsername(e.target.value)} autoComplete="off" />
        </Field>
      ) : null}
      <Field label={wp ? "Application Password" : "Admin API token"}>
        <Input type="password" value={fields.secret} onChange={(e) => fields.setSecret(e.target.value)} autoComplete="new-password" className="font-mono" />
      </Field>
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}

type BuilderFields = { site: string; setSite: (v: string) => void; username: string; setUsername: (v: string) => void; secret: string; setSecret: (v: string) => void; useApp: () => void };

/** Webflow, Framer, Wix or Squarespace: the embed code for a page, and where it goes. */
function EmbedStep({ platform, pages, pageId, onPage, onDeveloper }: { platform: EmbedPlatform; pages: PageRow[]; pageId: string; onPage: (id: string) => void; onDeveloper: () => void }) {
  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  if (!page) return <p className="p-5 text-[13px] text-muted">No pages yet.</p>;
  return (
    <div className="flex min-w-0 flex-col gap-4 p-5">
      {pages.length > 1 ? (
        <Field label="Page">
          <Select<string> value={page.id} options={pages.map((p) => ({ value: p.id, label: p.name }))} onChange={onPage} ariaLabel="Page" className={SELECT} />
        </Field>
      ) : null}
      <p className="text-[13px] break-words text-body">{PASTE_WHERE[platform]}</p>
      <CodeBlock code={embedSnippet(appOrigin(), page.slug)} label="Embed code" />
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button variant="ghost" size="sm" onClick={onDeveloper}>
          <Mail size={ICON} /> Send instructions to your developer
        </Button>
      </div>
    </div>
  );
}

/** The page an embed opens on: the one asked for, else one embedded already, else the newest. */
const firstPage = (pages: PageRow[], asked: string) => (pages.find((p) => p.id === asked) ?? pages.find((p) => p.target === "embed") ?? pages[0])?.id ?? "";

export function IntegrationSheet({ session, ws, pages, sites, shopifyApp, pageId: askedPage, start, onSites, onClose }: Props) {
  const [step, setStep] = useState<IntegrationStep>(start);
  const [picked, setPicked] = useState<Platform | null>(start === "pick" || start === "developer" ? null : start);
  const [pageId, setPageId] = useState(() => firstPage(pages, askedPage));
  const [site, setSite] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<"" | "keys" | "app" | "remove">("");
  const [error, setError] = useState("");
  /** Where Back goes from the developer step. */
  const [before, setBefore] = useState<IntegrationStep>("pick");

  const go = (next: IntegrationStep) => {
    setError("");
    setStep(next);
  };
  const toDeveloper = () => {
    setBefore(step === "developer" ? "pick" : step);
    go("developer");
  };
  const connected = sites.map((s) => s.kind);

  const connect = async (body: ConnectBody, how: "keys" | "app") => {
    setBusy(how);
    setError("");
    try {
      await connectSite(session, ws.id, body);
      onSites();
      toast(`${BUILDER_NAME[body.kind]} connected`);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const remove = async (kind: Builder) => {
    const ok = await askConfirm(`Remove ${BUILDER_NAME[kind]}?`, { body: "Pages already there stay. Publishing to it stops until you connect it again.", ok: "Remove", danger: true });
    if (!ok) return;
    setBusy("remove");
    try {
      await removeSite(session, ws.id, kind);
      onSites();
      go("pick");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  if (step === "developer") {
    const platform = picked ?? undefined;
    return <DeveloperSheet session={session} ws={ws} title={TITLE} ask={{ topic: "site", platform, ...(pageId ? { pageId } : {}) }} onBack={() => go(before)} onClose={onClose} />;
  }

  const back = (
    <Button variant="plain" onClick={() => go("pick")}>
      Back
    </Button>
  );

  if (step === "wordpress" || step === "shopify") {
    const kind = step;
    const mine = sites.find((s) => s.kind === kind) ?? null;
    const wp = kind === "wordpress";
    const ready = !!site.trim() && !!secret.trim() && (!wp || !!username.trim());
    const keys = (): ConnectBody => (wp ? { kind: "wordpress", site: site.trim(), username: username.trim(), secret: secret.trim() } : { kind: "shopify", site: site.trim(), secret: secret.trim() });
    const fields: BuilderFields = { site, setSite, username, setUsername, secret, setSecret, useApp: () => void connect({ kind: "shopify", useApp: true }, "app") };
    const footer = mine ? (
      <>
        {back}
        <Button variant="ghost" disabled={!!busy} busy={busy === "remove"} onClick={() => void remove(kind)}>
          Remove
        </Button>
        <Button onClick={onClose}>Done</Button>
      </>
    ) : (
      <>
        {back}
        <Button type="submit" form="connect-site" disabled={!ready || !!busy} busy={busy === "keys"}>
          Connect {BUILDER_NAME[kind]}
        </Button>
      </>
    );
    return (
      <Sheet title={`Connect ${BUILDER_NAME[kind]}`} onClose={onClose} footer={footer}>
        <form
          id="connect-site"
          className="min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !mine) void connect(keys(), "keys");
          }}
        >
          <BuilderStep kind={kind} site={mine} shopifyApp={shopifyApp} busy={busy === "remove" ? "" : busy} error={error} fields={fields} />
        </form>
      </Sheet>
    );
  }

  if (step !== "pick")
    return (
      <Sheet
        title={`Add to ${nameOf(step)}`}
        onClose={onClose}
        footer={
          <>
            {back}
            <Button onClick={onClose}>Done</Button>
          </>
        }
      >
        <EmbedStep platform={step} pages={pages} pageId={pageId} onPage={setPageId} onDeveloper={toDeveloper} />
      </Sheet>
    );

  return (
    <Sheet
      title={TITLE}
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!picked} onClick={() => picked && go(picked)}>
            {picked ? `Continue with ${nameOf(picked)}` : "Continue"}
          </Button>
        </>
      }
    >
      <PlatformGrid
        picked={picked}
        connected={connected}
        onPick={setPicked}
        onOther={() => {
          setPicked(null);
          toDeveloper();
        }}
      />
    </Sheet>
  );
}
