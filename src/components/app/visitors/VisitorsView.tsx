"use client";

// Visitors, as a demo (docs/visitors-plan.md): the setup steps, then a live feed of sample visits made in the browser
// (src/lib/visitors/demo.ts). Nothing is tracked, saved or sent yet; the page says Demo. It opens at /visitors and
// stays out of the sidebar, like Ads, until the tracking in the plan is built.

import { useEffect, useMemo, useState } from "react";
import { demoStart, demoTick, type DemoVisit } from "@/lib/visitors/demo";
import { Check, ExternalLink, Radar, User } from "../../Icons";
import { CopyButton } from "../CopyButton";
import { Drawing } from "../Drawing";
import { Sheet } from "../Sheet";
import { StatCards } from "../StatCards";
import { Avatar, Badge, Button, Empty, Input, Page, Segmented, Td, Th, timeAgo, type ViewProps } from "../ui";

type Saved = { site: string; tagged: boolean; live: boolean };
type Show = "all" | "forms" | "companies" | "unknown";

const STREAM_MS = 3500;
const FIRST_VISIT_MS = 2600;
const keyOf = (ws: string) => `claritia:visitors-demo:${ws}`;
const cleanDomain = (raw: string) => raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0] ?? "";
const okDomain = (d: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d);
const tagFor = (site: string) => `<script defer src="https://app.tryclaritia.com/f/embed.js" data-site="${site}"></script>`;
const activeTime = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const nameOf = (v: DemoVisit) => v.contact?.name ?? v.company?.name ?? "Unknown";

/** A named visitor's initials; an unnamed one is a plain person, never made-up initials. */
function VisitorMark({ v, size }: { v: DemoVisit; size: number }) {
  if (v.contact) return <Avatar label={v.contact.name} size={size} />;
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full bg-chip text-muted" style={{ width: size, height: size }}>
      <User size={Math.round(size * 0.5)} />
    </span>
  );
}

function useSaved(wsId: string) {
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      return { site: "", tagged: false, live: false, ...(JSON.parse(localStorage.getItem(keyOf(wsId)) ?? "{}") as Partial<Saved>) };
    } catch {
      return { site: "", tagged: false, live: false };
    }
  });
  const save = (next: Saved) => {
    setSaved(next);
    try {
      localStorage.setItem(keyOf(wsId), JSON.stringify(next));
    } catch {
      // Private windows can refuse storage; the demo still runs for this visit.
    }
  };
  return [saved, save] as const;
}

export function VisitorsView({ ws }: ViewProps) {
  const [saved, save] = useSaved(ws.id);
  const reset = () => save({ site: "", tagged: false, live: false });
  return (
    <Page
      title="Visitors"
      badge={<Badge tone="amber">Demo</Badge>}
      actions={saved.site ? (
        <Button variant="ghost" size="sm" onClick={reset}>
          Reset demo
        </Button>
      ) : null}
    >
      {saved.live ? <Feed site={saved.site || "acme.com"} /> : <Setup saved={saved} save={save} />}
    </Page>
  );
}

// The first screen ------------------------------------------------------------------------------------------------

function Setup({ saved, save }: { saved: Saved; save: (s: Saved) => void }) {
  const [domain, setDomain] = useState("");
  const typed = cleanDomain(domain);
  const step = !saved.site ? 1 : !saved.tagged ? 2 : 3;

  // Step 3: in the demo, the first visit lands a moment after the tag is in.
  useEffect(() => {
    if (step !== 3) return;
    const t = setTimeout(() => save({ ...saved, live: true }), FIRST_VISIT_MS);
    return () => clearTimeout(t);
  }, [step, saved, save]);

  return (
    <section className="anim-rise mx-auto flex max-w-5xl flex-col items-center gap-8 px-6 py-10">
      <div className="flex flex-col items-center text-center">
        <Drawing kind="target" mini="people" size={180} />
        <h2 className="mt-5 text-[16px] leading-6 font-medium tracking-[-0.01em] text-ink">See who visits your site</h2>
        <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">Each visit as it happens, with the company behind it. When someone fills in one of your forms, you&apos;ll see their name.</p>
      </div>
      <div className="grid w-full items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <ol className="flex flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          <Step n={1} title="Add your site" state={step > 1 ? "done" : "now"} done={saved.site}>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (okDomain(typed)) save({ ...saved, site: typed });
              }}
            >
              <Input autoFocus value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="acme.com" aria-label="Site address" className="max-w-xs min-w-0 flex-1" />
              <Button type="submit" icon={false} disabled={!okDomain(typed)}>
                Add site
              </Button>
              <Button type="button" variant="ghost" icon={false} onClick={() => save({ site: "acme.com", tagged: true, live: true })}>
                Watch the demo
              </Button>
            </form>
          </Step>
          <Step n={2} title="Paste the tag in your site's head" state={step > 2 ? "done" : step === 2 ? "now" : "next"}>
            <div className="flex flex-col gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <pre className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-paper px-3 py-2 font-mono text-[12px] leading-5 text-text shadow-input">{tagFor(saved.site)}</pre>
                <CopyButton text={tagFor(saved.site)} label="Copy tag" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button icon={<Check size={14} />} onClick={() => save({ ...saved, tagged: true })}>
                  I&apos;ve added it
                </Button>
              </div>
            </div>
          </Step>
          <Step n={3} title="See your first visitor" state={step === 3 ? "now" : "next"}>
            <div className="flex flex-wrap items-center gap-3" role="status">
              <Beacon />
              <span className="text-[13px] text-text">Waiting for the first visit to {saved.site}</span>
              <a href={`https://${saved.site}`} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1.5 rounded-sm bg-card px-2.5 text-[12.5px] font-medium text-ink shadow-outline hover:bg-paper">
                <ExternalLink size={13} />
                Open {saved.site}
              </a>
            </div>
          </Step>
        </ol>
        <Preview />
      </div>
    </section>
  );
}

function Step({ n, title, state, done, children }: { n: number; title: string; state: "done" | "now" | "next"; done?: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3.5 border-b border-line-light px-5 py-4 last:border-b-0" aria-current={state === "now" ? "step" : undefined}>
      <span
        className={`mt-px flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium transition-colors duration-[var(--duration-calm)] ${
          state === "done" ? "anim-pop bg-brand text-on-brand" : state === "now" ? "bg-card text-ink shadow-outline" : "bg-chip text-muted"
        }`}
      >
        {state === "done" ? <Check size={13} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <h3 className={`text-[13.5px] font-medium ${state === "next" ? "text-muted" : "text-ink"}`}>{title}</h3>
          {state === "done" && done ? <Badge>{done}</Badge> : null}
        </div>
        {state === "now" ? <div className="anim-rise-sm">{children}</div> : null}
      </div>
    </li>
  );
}

/** A green live dot with a ring that grows and fades. */
function Beacon() {
  return (
    <span className="relative flex size-3 items-center justify-center" aria-hidden="true">
      <span className="visitors-ping absolute inset-0 rounded-full bg-signal" />
      <span className="relative size-2 rounded-full bg-signal" />
    </span>
  );
}

/** Beside the steps: sample visits arriving one by one, the way the feed shows them. */
function Preview() {
  const [visits, setVisits] = useState(() => demoStart(Date.now(), 5));
  useEffect(() => {
    let tick = 0;
    const t = setInterval(() => {
      tick += 1;
      const at = tick;
      setVisits((v) => demoTick(v, at, Date.now()).slice(0, 5));
    }, 2400);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="overflow-hidden rounded-xl bg-card shadow-rest" aria-hidden="true">
      <div className="flex items-center gap-2 border-b border-line-light px-4 py-2.5">
        <Beacon />
        <span className="text-[12.5px] font-medium text-ink">Live</span>
        <span className="ml-auto text-[12px] text-muted">Preview</span>
      </div>
      <ul className="flex flex-col">
        {visits.map((v) => (
          <li key={`${v.id}-${v.contact ? 1 : 0}`} className="visitors-arrive flex items-center gap-3 border-b border-line-light px-4 py-2.5 last:border-b-0">
            <VisitorMark v={v} size={26} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`text-[13px] font-medium ${v.company ? "text-ink" : "text-muted"}`}>{nameOf(v)}</span>
              <span className="truncate text-[12px] text-muted">{v.contact ? `${v.contact.title}, ${v.company!.name}` : `${v.city}, ${v.country}`}</span>
            </span>
            {v.contact ? <Badge tone="green">Filled a form</Badge> : <span className="font-mono text-[11.5px] text-muted">{v.pages.at(-1)!.path}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The feed --------------------------------------------------------------------------------------------------------

function Feed({ site }: { site: string }) {
  const [visits, setVisits] = useState<DemoVisit[]>([]);
  const [show, setShow] = useState<Show>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  // Visits on screen at the start don't slide in; every later one, and every new name, does.
  const [firstKeys, setFirstKeys] = useState<Set<string> | null>(null);

  useEffect(() => {
    const first = setTimeout(() => {
      const start = demoStart(Date.now());
      setVisits(start);
      setFirstKeys(new Set(start.map(rowKey)));
    }, 900);
    let tick = 0;
    const t = setInterval(() => {
      tick += 1;
      const at = tick;
      setVisits((v) => (v.length ? demoTick(v, at, Date.now()) : v));
    }, STREAM_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  const rows = useMemo(
    () => visits.filter((v) => (show === "forms" ? !!v.contact : show === "companies" ? !!v.company : show === "unknown" ? !v.company : true)),
    [visits, show],
  );
  const open = visits.find((v) => v.id === openId) ?? null;

  if (!firstKeys) return <Listening site={site} />;
  return (
    <div className="flex flex-col gap-4 px-6 py-5">
      <StatCards
        cards={[
          { label: "Visits today", value: visits.length },
          { label: "Companies", value: new Set(visits.map((v) => v.company?.domain).filter(Boolean)).size },
          { label: "Filled a form", value: visits.filter((v) => v.contact).length, tone: "sage" },
          { label: "From AI", value: visits.filter((v) => v.source === "AI").length },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: "All visits" },
            { value: "forms", label: "Filled a form" },
            { value: "companies", label: "With a company" },
            { value: "unknown", label: "Unknown" },
          ]}
        />
        <span className="ml-auto flex items-center gap-2 text-[12.5px] text-muted">
          <Beacon />
          {site}
        </span>
      </div>
      {!rows.length ? (
        <Empty drawing="nomatch" title="No matches" action={<Button variant="ghost" icon={false} onClick={() => setShow("all")}>Show all visits</Button>} />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Visitor</Th>
                <Th>Company</Th>
                <Th>Pages</Th>
                <Th className="text-right">Active</Th>
                <Th>Source</Th>
                <Th>When</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr
                  key={rowKey(v)}
                  onClick={() => setOpenId(v.id)}
                  className={`cursor-pointer transition-colors duration-[var(--duration-quick)] hover:bg-paper ${firstKeys.has(rowKey(v)) ? "" : "visitors-arrive visitors-flash"}`}
                >
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <VisitorMark v={v} size={26} />
                      <span className="flex min-w-0 flex-col">
                        <span className={`font-medium ${v.contact ? "text-ink" : "text-muted"}`}>{v.contact?.name ?? "Anonymous"}</span>
                        {v.contact ? <span className="text-[12px] text-muted">{v.contact.title}</span> : null}
                      </span>
                      {v.contact ? <Badge tone="green">Filled a form</Badge> : null}
                    </span>
                  </Td>
                  <Td>{v.company ? <span className="text-ink">{v.company.name}</span> : <span className="text-muted">{`${v.city}, ${v.country}`}</span>}</Td>
                  <Td className="max-w-[280px] truncate font-mono text-[12px]">{v.pages.map((p) => p.path).join("  ")}</Td>
                  <Td className="text-right font-mono text-[12px] tabular-nums">{activeTime(v.active)}</Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <Badge tone={v.source === "AI" ? "violet" : "gray"}>{v.source}</Badge>
                      {v.referrer ? <span className="text-[12px] text-muted">{v.referrer}</span> : null}
                    </span>
                  </Td>
                  <Td className="text-[12.5px] text-muted">{timeAgo(new Date(v.at).toISOString())}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open ? <VisitSheet v={open} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

const rowKey = (v: DemoVisit) => `${v.id}-${v.contact ? "named" : "anon"}`;

/** Before the first visit lands: a scanner over an empty feed, so it's clear the page is live. */
function Listening({ site }: { site: string }) {
  return (
    <div className="anim-rise flex min-h-[calc(100dvh-180px)] flex-col items-center justify-center gap-3 px-6 text-center" role="status">
      <span className="relative flex size-16 flex-col justify-center gap-2 overflow-hidden rounded-xl bg-card px-3 shadow-rest" aria-hidden="true">
        <span className="h-1 w-full rounded-full bg-chip" />
        <span className="h-1 w-3/4 rounded-full bg-chip" />
        <span className="h-1 w-5/6 rounded-full bg-chip" />
        <span className="visitors-scan absolute inset-x-0 top-0 h-px bg-signal" />
      </span>
      <p className="text-[14px] font-medium text-ink">Listening for visits</p>
      <p className="flex items-center gap-2 text-[12.5px] text-muted">
        <Radar size={13} />
        {site}
      </p>
    </div>
  );
}

function VisitSheet({ v, onClose }: { v: DemoVisit; onClose: () => void }) {
  return (
    <Sheet
      title={nameOf(v)}
      onClose={onClose}
      head={
        <span className="flex min-w-0 items-center gap-3">
          <VisitorMark v={v} size={36} />
          <span className="flex min-w-0 flex-col">
            <span className="text-[14px] font-medium text-ink">{v.contact?.name ?? v.company?.name ?? "Unknown"}</span>
            <span className="flex flex-wrap gap-x-3 text-[12.5px] text-muted">
              {v.contact ? <span>{`${v.contact.title}, ${v.company!.name}`}</span> : null}
              <span>{`${v.city}, ${v.country}`}</span>
            </span>
          </span>
        </span>
      }
    >
      <div className="flex flex-col gap-5 px-5 py-5">
        {v.contact ? (
          <section className="flex flex-col gap-1.5 rounded-xl bg-card p-4 shadow-rest">
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="green">Filled a form</Badge>
              <span className="text-[13px] text-ink">{v.contact.form}</span>
              <span className="text-[12.5px] text-muted">{clock(v.contact.at)}</span>
            </span>
            <span className="font-mono text-[12px] text-muted">{v.contact.email}</span>
          </section>
        ) : null}
        <section className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line shadow-rest">
          {[
            ["Pages", String(v.pages.length)],
            ["Active", activeTime(v.active)],
            ["Source", v.referrer || v.source],
          ].map(([label, value]) => (
            <span key={label} className="flex flex-col gap-1 bg-card px-4 py-3">
              <span className="text-[12px] text-muted">{label}</span>
              <span className="text-[14px] font-medium text-ink">{value}</span>
            </span>
          ))}
        </section>
        <ol className="flex flex-col">
          {v.pages.map((p, i) => (
            <li key={`${p.path}${i}`} className="flex items-center gap-3 border-b border-line-light py-2.5 last:border-b-0">
              <span className="w-16 shrink-0 text-[12px] text-muted tabular-nums">{clock(p.at)}</span>
              <span className="font-mono text-[12.5px] text-ink">{p.path}</span>
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
