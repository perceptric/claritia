"use client";

// Visitors before the first event (docs/m1-website-intelligence.md 8.1, 8.4): add the site, paste the tag, wait for
// the first visit. The tool's one explaining screen, with a preview of the live feed beside the steps. The screen
// polls site health, so it moves on to the feed by itself once the first event lands.

import { useEffect, useState } from "react";
import { Check, Eye } from "../../Icons";
import { Badge, Button, ErrorNote, errorText, Input, must, Page, type ViewProps } from "../ui";
import { cleanDomain, Install } from "./SitesPanel";
import { VisitorAvatar, type SiteHealth } from "./VisitorsView";

type StepState = "done" | "now" | "next";

export function VisitorsSetup({ sb, ws, role, sites, onChange }: Pick<ViewProps, "sb" | "ws" | "role"> & { sites: SiteHealth[]; onChange: () => void }) {
  const site = sites[0] ?? null;
  return (
    <Page icon={<Eye size={14} />} title="Visitors">
      <section className="mx-auto flex max-w-6xl flex-col gap-7 py-4">
        <div className="flex flex-col gap-4">
          <p className="fig">{"// fig. 00 — start here"}</p>
          <h2 className="max-w-3xl text-[32px] leading-[1.1] font-medium tracking-[-0.03em]">See who visits your site</h2>
          <p className="max-w-2xl text-[15px] leading-relaxed text-body">
            Add one tag to your site and you&apos;ll see each visit as it happens: the company behind it and the pages it read. When someone fills in one of your forms, books a meeting or signs in, the visit gets their name, so you know who to follow up with.
          </p>
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <ol className="frame flex flex-col border border-line bg-panel">
            <Step n={1} title="Add your site" state={site ? "done" : "now"} aside={site ? <Badge>{site.domain}</Badge> : null}>
              <AddSite sb={sb} ws={ws} role={role} onAdded={onChange} />
            </Step>
            <Step n={2} title="Paste the tag on every page" state={site ? "now" : "next"}>
              {site ? <Install site={site} /> : null}
            </Step>
            <Step n={3} title="See your first visitor" state={site ? "now" : "next"}>
              {site ? <Waiting site={site} onPoll={onChange} /> : null}
            </Step>
          </ol>
          <FeedPreview />
        </div>
      </section>
    </Page>
  );
}

function Step({ n, title, state, aside, children }: { n: number; title: string; state: StepState; aside?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex gap-4 border-b border-line px-5 py-4 last:border-b-0" aria-current={state === "now" ? "step" : undefined}>
      <span
        className={`flex size-6 shrink-0 items-center justify-center border font-mono text-[11px] transition-colors ${
          state === "done" ? "border-ink bg-ink text-white" : state === "now" ? "border-ink text-ink" : "border-line text-faint"
        }`}
      >
        {state === "done" ? <Check size={12} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <h3 className={`text-[14px] font-medium ${state === "next" ? "text-faint" : "text-ink"}`}>{title}</h3>
          {aside}
        </div>
        {state === "now" ? <div className="clr-arrive">{children}</div> : null}
      </div>
    </li>
  );
}

function AddSite({ sb, ws, role, onAdded }: Pick<ViewProps, "sb" | "ws" | "role"> & { onAdded: () => void }) {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (role !== "owner") return <p className="text-[13px] text-muted">Only workspace owners can add a site</p>;
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = cleanDomain(domain);
    if (!d) return;
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("add_site", { p_workspace: ws.id, p_domain: d }));
      onAdded();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={add} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Input autoFocus value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="acme.com" aria-label="Site address" className="max-w-xs" />
        <Button type="submit" disabled={busy || !cleanDomain(domain)}>
          {busy ? "Adding…" : "Add site"}
        </Button>
      </div>
      <ErrorNote message={error} />
    </form>
  );
}

/** Step 3: a beacon while no event has arrived, checking every 4 seconds. */
function Waiting({ site, onPoll }: { site: SiteHealth; onPoll: () => void }) {
  useEffect(() => {
    const t = setInterval(onPoll, 4000);
    return () => clearInterval(t);
  }, [onPoll]);
  return (
    <div className="flex flex-wrap items-center gap-3" role="status">
      <span className="relative flex size-3 items-center justify-center" aria-hidden="true">
        <span className="clr-ping absolute inset-0 bg-brand" />
        <span className="relative size-2 bg-brand" />
      </span>
      <span className="text-[13px] text-body">Waiting for the first visit to {site.domain}</span>
      <a
        href={`https://${site.domain}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-7 items-center rounded-md border border-line bg-panel px-2.5 text-[13px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-canvas"
      >
        Open {site.domain}
      </a>
    </div>
  );
}

// The preview: sample visits arriving one by one, the way the feed shows real ones. Still when motion is off.
type Sample = { name: string; sub: string; page: string; tag?: string; hot?: boolean };
const SAMPLES: Sample[] = [
  { name: "Jane Doe", sub: "VP Marketing, Acme", page: "/pricing", tag: "Form", hot: true },
  { name: "Globex", sub: "4 pages", page: "/case-studies" },
  { name: "Unknown", sub: "Berlin, DE", page: "/blog/ai-search" },
  { name: "Raj Patel", sub: "Head of Growth, Initech", page: "/demo", tag: "Booking", hot: true },
  { name: "Umbrella", sub: "2 pages", page: "/security" },
  { name: "Sam Lee", sub: "Founder, Hooli", page: "/pricing", tag: "Sign-in" },
];
const SHOWN = 5;

function FeedPreview() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setTick((n) => n + 1), 2200);
    return () => clearInterval(t);
  }, []);
  const rows = Array.from({ length: SHOWN }, (_, i) => {
    const k = tick + SHOWN - 1 - i;
    return { key: k, ...SAMPLES[k % SAMPLES.length]! };
  });
  return (
    <div className="frame flex flex-col border border-line bg-panel" aria-hidden="true">
      <div className="flex items-center gap-2 border-b border-line bg-canvas px-4 py-2.5">
        <span className="clr-blink size-1.5 bg-success" />
        <p className="fig">{"// fig. 01 — live visitors"}</p>
      </div>
      <ul className="flex flex-col overflow-hidden">
        {rows.map((r, i) => (
          <li key={r.key} className={`flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0 ${i === 0 && tick ? "clr-arrive clr-flash" : ""}`}>
            <VisitorAvatar code={r.name} label={r.name === "Unknown" ? null : r.name} size={28} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`truncate text-[13px] font-medium ${r.name === "Unknown" ? "text-muted" : "text-ink"}`}>{r.name}</span>
              <span className="truncate text-[11.5px] text-muted">
                {r.sub} <span className="font-mono text-faint">{r.page}</span>
              </span>
            </span>
            {r.tag ? <Badge tone={r.hot ? "green" : "gray"}>{r.tag}</Badge> : null}
            <span className="w-8 shrink-0 text-right font-mono text-[11px] text-faint">{i === 0 ? "now" : `${i * 2}m`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
