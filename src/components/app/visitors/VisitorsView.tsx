"use client";

// Visitors, as a demo (docs/visitors-plan.md): the setup steps, then a live feed of sample visits made in the browser
// (src/lib/visitors/demo.ts). Nothing is tracked, saved or sent yet; the page says Demo. It opens at /visitors and
// stays out of the sidebar, like Ads, until the tracking in the plan is built.

import { useEffect, useMemo, useRef, useState } from "react";
import { demoStart, demoTick, type DemoVisit } from "@/lib/visitors/demo";
import {
  ArrowUpRight,
  Building,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  FormIcon,
  Hourglass,
  Mail,
  MapPin,
  Megaphone,
  Pause,
  Play,
  Radar,
  Search,
  Sparkle,
  Target,
  User,
} from "../../Icons";
import { NetworkLogo } from "../NetworkLogo";
import { CopyButton } from "../CopyButton";
import { Drawing } from "../Drawing";
import { Sheet } from "../Sheet";
import { ListBar } from "../emails/ListBar";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Input,
  Page,
  Tabs,
  Td,
  Th,
  timeAgo,
  type ViewProps,
} from "../ui";

type Saved = { site: string; tagged: boolean; live: boolean };
type Show = "all" | "forms" | "companies" | "ai" | "unknown";

const STREAM_MS = 3500;
const FIRST_VISIT_MS = 2600;
const keyOf = (ws: string) => `claritia:visitors-demo:${ws}`;
const cleanDomain = (raw: string) =>
  raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0] ?? "";
const okDomain = (d: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d);
const tagFor = (site: string) =>
  `<script defer src="https://app.tryclaritia.com/f/embed.js" data-site="${site}"></script>`;
const activeTime = (s: number) =>
  s < 60
    ? `${s}s`
    : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const nameOf = (v: DemoVisit) =>
  v.contact?.name ?? v.company?.name ?? "Unknown";

/** A named visitor's initials; an unnamed one is a plain person, never made-up initials. */
function VisitorMark({ v, size }: { v: DemoVisit; size: number }) {
  if (v.contact) return <Avatar label={v.contact.name} size={size} />;
  const Icon = v.company ? Building : MapPin;
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-chip text-muted"
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}

/** A page's address as words: "/" is Home, "/docs/getting-started" is "Docs / Getting started". */
function pageName(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return "Home";
  return parts
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1).replace(/-/g, " "))
    .join(" / ");
}

/** Where a visit came from, as an icon: a network's own logo where there is one. */
function SourceIcon({ v, size = 14 }: { v: DemoVisit; size?: number }) {
  if (v.source === "LinkedIn") return <NetworkLogo id="linkedin" size={size} />;
  if (v.source === "Ads" && /google/i.test(v.referrer))
    return <NetworkLogo id="googleads" size={size} />;
  const Icon = {
    Search,
    AI: Sparkle,
    Email: Mail,
    Ads: Megaphone,
    Direct: ArrowUpRight,
    LinkedIn: ArrowUpRight,
  }[v.source];
  return (
    <Icon
      size={size}
      className={v.source === "AI" ? "text-violet" : "text-muted"}
    />
  );
}

function useSaved(wsId: string) {
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      return {
        site: "",
        tagged: false,
        live: false,
        ...(JSON.parse(
          localStorage.getItem(keyOf(wsId)) ?? "{}",
        ) as Partial<Saved>),
      };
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

export function VisitorsView({ ws, navigate }: ViewProps) {
  const [saved, save] = useSaved(ws.id);
  const reset = () => save({ site: "", tagged: false, live: false });
  return (
    <Page
      title="Visitors"
      badge={<Badge tone="amber">Demo</Badge>}
      actions={
        saved.site ? (
          <Button variant="ghost" size="sm" onClick={reset}>
            Reset demo
          </Button>
        ) : null
      }
    >
      {saved.live ? (
        <Feed site={saved.site || "acme.com"} navigate={navigate} />
      ) : (
        <Setup saved={saved} save={save} />
      )}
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
        <h2 className="mt-5 text-[16px] leading-6 font-medium tracking-[-0.01em] text-ink">
          See who visits your site
        </h2>
        <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">
          Each visit as it happens, with the company behind it. When someone
          fills in one of your forms, you&apos;ll see their name.
        </p>
      </div>
      <div className="grid w-full items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <ol className="flex flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          <Step
            n={1}
            title="Add your site"
            state={step > 1 ? "done" : "now"}
            done={saved.site}
          >
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (okDomain(typed)) save({ ...saved, site: typed });
              }}
            >
              <Input
                autoFocus
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="acme.com"
                aria-label="Site address"
                className="max-w-xs min-w-0 flex-1"
              />
              <Button type="submit" icon={false} disabled={!okDomain(typed)}>
                Add site
              </Button>
              <Button
                type="button"
                variant="ghost"
                icon={false}
                onClick={() =>
                  save({ site: "acme.com", tagged: true, live: true })
                }
              >
                Watch the demo
              </Button>
            </form>
          </Step>
          <Step
            n={2}
            title="Paste the tag in your site's head"
            state={step > 2 ? "done" : step === 2 ? "now" : "next"}
          >
            <div className="flex flex-col gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <pre className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-paper px-3 py-2 text-[12.5px] leading-5 text-text shadow-input">
                  {tagFor(saved.site)}
                </pre>
                <CopyButton text={tagFor(saved.site)} label="Copy tag" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  icon={<Check size={14} />}
                  onClick={() => save({ ...saved, tagged: true })}
                >
                  I&apos;ve added it
                </Button>
              </div>
            </div>
          </Step>
          <Step
            n={3}
            title="See your first visitor"
            state={step === 3 ? "now" : "next"}
          >
            <div className="flex flex-wrap items-center gap-3" role="status">
              <Beacon />
              <span className="text-[13px] text-text">
                Waiting for the first visit to {saved.site}
              </span>
              <a
                href={`https://${saved.site}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1.5 rounded-sm bg-card px-2.5 text-[12.5px] font-medium text-ink shadow-outline hover:bg-paper"
              >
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

function Step({
  n,
  title,
  state,
  done,
  children,
}: {
  n: number;
  title: string;
  state: "done" | "now" | "next";
  done?: string;
  children: React.ReactNode;
}) {
  return (
    <li
      className="flex gap-3.5 border-b border-line-light px-5 py-4 last:border-b-0"
      aria-current={state === "now" ? "step" : undefined}
    >
      <span
        className={`mt-px flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium transition-colors duration-[var(--duration-calm)] ${
          state === "done"
            ? "anim-pop bg-brand text-on-brand"
            : state === "now"
              ? "bg-card text-ink shadow-outline"
              : "bg-chip text-muted"
        }`}
      >
        {state === "done" ? <Check size={13} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <h3
            className={`text-[13.5px] font-medium ${state === "next" ? "text-muted" : "text-ink"}`}
          >
            {title}
          </h3>
          {state === "done" && done ? <Badge>{done}</Badge> : null}
        </div>
        {state === "now" ? (
          <div className="anim-rise-sm">{children}</div>
        ) : null}
      </div>
    </li>
  );
}

/** A green dot. Its ring grows and fades only while something is live. */
function Beacon({ live = true }: { live?: boolean }) {
  return (
    <span
      className="relative flex size-3 items-center justify-center"
      aria-hidden="true"
    >
      {live ? (
        <span className="visitors-ping absolute inset-0 rounded-full bg-signal" />
      ) : null}
      <span
        className={`relative size-2 rounded-full ${live ? "bg-signal" : "bg-faint"}`}
      />
    </span>
  );
}

/** Beside the steps: a still sample of the feed. Nothing moves until someone clicks. */
function Preview() {
  const [visits] = useState(() => demoStart(Date.now(), 5));
  return (
    <div
      className="overflow-hidden rounded-xl bg-card shadow-rest"
      aria-hidden="true"
    >
      <div className="flex items-center gap-2 border-b border-line-light px-4 py-2.5">
        <span className="text-[12.5px] font-medium text-ink">
          Sample visits
        </span>
        <span className="ml-auto text-[12px] text-muted">Preview</span>
      </div>
      <ul className="flex flex-col">
        {visits.map((v) => (
          <li
            key={`${v.id}-${v.contact ? 1 : 0}`}
            className="flex items-center gap-3 border-b border-line-light px-4 py-2.5 last:border-b-0"
          >
            <VisitorMark v={v} size={26} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={`text-[13px] font-medium ${v.company ? "text-ink" : "text-muted"}`}
              >
                {nameOf(v)}
              </span>
              <span className="truncate text-[12px] text-muted">
                {v.contact
                  ? `${v.contact.title}, ${v.company!.name}`
                  : `${v.city}, ${v.country}`}
              </span>
            </span>
            {v.contact ? (
              <Badge tone="green">Filled a form</Badge>
            ) : (
              <span className="text-[12px] text-muted">
                {pageName(v.pages.at(-1)!.path)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The feed --------------------------------------------------------------------------------------------------------

function Feed({
  site,
  navigate,
}: {
  site: string;
  navigate: ViewProps["navigate"];
}) {
  const [visits, setVisits] = useState<DemoVisit[]>([]);
  const [show, setShow] = useState<Show>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  // Visits on screen at the start don't slide in; every later one, and every new name, does.
  const [firstKeys, setFirstKeys] = useState<Set<string> | null>(null);

  // New visits arrive only after Play live is clicked, and stop on Pause.
  const [live, setLive] = useState(false);
  const tick = useRef(0);

  useEffect(() => {
    const first = setTimeout(() => {
      const start = demoStart(Date.now());
      setVisits(start);
      setFirstKeys(new Set(start.map(rowKey)));
    }, 900);
    return () => clearTimeout(first);
  }, []);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      tick.current += 1;
      const at = tick.current;
      setVisits((v) => (v.length ? demoTick(v, at, Date.now()) : v));
    }, STREAM_MS);
    return () => clearInterval(t);
  }, [live]);

  const rows = useMemo(
    () =>
      visits.filter((v) =>
        show === "forms"
          ? !!v.contact
          : show === "companies"
            ? !!v.company
            : show === "ai"
              ? v.source === "AI"
              : show === "unknown"
                ? !v.company
                : true,
      ),
    [visits, show],
  );
  const open = visits.find((v) => v.id === openId) ?? null;

  if (!firstKeys) return <Listening site={site} />;
  return (
    <div className="flex flex-col">
      <ListBar>
        <Tabs<Show>
          inline
          value={show}
          onChange={setShow}
          tabs={[
            { value: "all", label: "All visits", count: visits.length },
            {
              value: "forms",
              label: "Filled a form",
              count: visits.filter((v) => v.contact).length,
            },
            {
              value: "companies",
              label: "With a company",
              count: visits.filter((v) => v.company).length,
            },
            {
              value: "ai",
              label: "From AI",
              count: visits.filter((v) => v.source === "AI").length,
            },
            {
              value: "unknown",
              label: "Unknown",
              count: visits.filter((v) => !v.company).length,
            },
          ]}
        />
        <span className="flex-1" />
        <span className="flex items-center gap-2 text-[12.5px] text-muted">
          <Beacon live={live} />
          {site}
        </span>
        <Button
          variant={live ? "ghost" : "primary"}
          size="sm"
          icon={live ? <Pause size={13} /> : <Play size={13} />}
          onClick={() => setLive((l) => !l)}
        >
          {live ? "Pause" : "Play live"}
        </Button>
      </ListBar>
      <div className="px-6 py-5">
        {!rows.length ? (
          <Empty
            drawing="nomatch"
            title="No matches"
            action={
              <Button
                variant="ghost"
                icon={false}
                onClick={() => setShow("all")}
              >
                Show all visits
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>Visitor</Th>
                  <Th>Pages</Th>
                  <Th className="text-right">Active</Th>
                  <Th>Source</Th>
                  <Th className="text-right">When</Th>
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
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`font-medium ${v.company ? "text-ink" : "text-muted"}`}
                            >
                              {nameOf(v)}
                            </span>
                            {v.contact ? (
                              <Badge tone="green">Filled a form</Badge>
                            ) : null}
                          </span>
                          <span className="text-[12px] text-muted">
                            {v.contact
                              ? `${v.contact.title}, ${v.company!.name}`
                              : `${v.city}, ${v.country}`}
                          </span>
                        </span>
                      </span>
                    </Td>
                    <Td className="max-w-[340px]">
                      <span
                        className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[12.5px]"
                        title={v.pages.map((p) => pageName(p.path)).join(", ")}
                      >
                        {v.pages.map((p, i) => (
                          <span
                            key={`${p.path}${i}`}
                            className="inline-flex items-center gap-1"
                          >
                            {i ? (
                              <ChevronRight size={12} className="text-faint" />
                            ) : null}
                            {isIntent(p.path) ? (
                              <span className="inline-flex items-center gap-1 font-medium text-ink">
                                <Target size={12} />
                                {pageName(p.path)}
                              </span>
                            ) : (
                              <span className="text-muted">
                                {pageName(p.path)}
                              </span>
                            )}
                          </span>
                        ))}
                      </span>
                    </Td>
                    <Td className="text-right text-[12.5px] text-text tabular-nums">
                      {activeTime(v.active)}
                    </Td>
                    <Td className="text-[12.5px]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <SourceIcon v={v} />
                        <span className="text-text">
                          {v.referrer || v.source}
                        </span>
                      </span>
                    </Td>
                    <Td className="text-right text-[12.5px] whitespace-nowrap text-muted">
                      {timeAgo(new Date(v.at).toISOString())}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {open ? (
        <VisitSheet
          v={open}
          onClose={() => setOpenId(null)}
          navigate={navigate}
        />
      ) : null}
    </div>
  );
}

/** Pages that say a visitor is weighing a purchase: the ones a follow-up should start from. */
const INTENT = /^\/(pricing|demo|compare)(\/|$)/;
const isIntent = (path: string) => INTENT.test(path);

const rowKey = (v: DemoVisit) => `${v.id}-${v.contact ? "named" : "anon"}`;

/** Before the first visit lands: a scanner over an empty feed, so it's clear the page is live. */
function Listening({ site }: { site: string }) {
  return (
    <div
      className="anim-rise flex min-h-[calc(100dvh-180px)] flex-col items-center justify-center gap-3 px-6 text-center"
      role="status"
    >
      <span
        className="relative flex size-16 flex-col justify-center gap-2 overflow-hidden rounded-xl bg-card px-3 shadow-rest"
        aria-hidden="true"
      >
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

function VisitSheet({
  v,
  onClose,
  navigate,
}: {
  v: DemoVisit;
  onClose: () => void;
  navigate: ViewProps["navigate"];
}) {
  return (
    <Sheet
      title={nameOf(v)}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {v.contact ? (
            <Button
              variant="ghost"
              icon={<User size={14} />}
              onClick={() => navigate("emails", "audiences")}
            >
              Open contact
            </Button>
          ) : null}
          <Button onClick={() => navigate("emails", "automations")}>
            Add to workflow
          </Button>
        </div>
      }
      head={
        <span className="flex min-w-0 items-center gap-3">
          <VisitorMark v={v} size={36} />
          <span className="flex min-w-0 flex-col">
            <span className="text-[14px] font-medium text-ink">
              {v.contact?.name ?? v.company?.name ?? "Unknown"}
            </span>
            <span className="flex flex-wrap gap-x-3 text-[12.5px] text-muted">
              {v.contact ? (
                <span>{`${v.contact.title}, ${v.company!.name}`}</span>
              ) : null}
              <span>{`${v.city}, ${v.country}`}</span>
            </span>
          </span>
        </span>
      }
    >
      <div className="flex flex-col gap-6 px-5 py-5">
        <dl className="flex flex-col">
          {v.contact ? (
            <>
              <Prop icon={<Building size={15} />} label="Company">
                {v.company!.name}
              </Prop>
              <Prop icon={<User size={15} />} label="Title">
                {v.contact.title}
              </Prop>
              <Prop icon={<Mail size={15} />} label="Email">
                {v.contact.email}
              </Prop>
              <Prop icon={<FormIcon size={15} />} label="Form">
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="green">Filled a form</Badge>
                  {v.contact.form}
                  <span className="text-muted">{clock(v.contact.at)}</span>
                </span>
              </Prop>
            </>
          ) : (
            <Prop icon={<Building size={15} />} label="Company">
              {v.company?.name ?? <span className="text-muted">Unknown</span>}
            </Prop>
          )}
          <Prop
            icon={<MapPin size={15} />}
            label="Location"
          >{`${v.city}, ${v.country}`}</Prop>
          <Prop icon={<SourceIcon v={v} size={15} />} label="Source">
            {v.referrer && v.referrer !== v.source
              ? `${v.source}, ${v.referrer}`
              : v.source}
          </Prop>
          <Prop icon={<Clock size={15} />} label="Visited">
            {clock(v.at)}
          </Prop>
          <Prop icon={<Hourglass size={15} />} label="Active time">
            {activeTime(v.active)}
          </Prop>
          <Prop icon={<FileText size={15} />} label="Pages">
            {v.pages.length}
          </Prop>
        </dl>
        <section className="flex flex-col gap-1">
          <h3 className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <FileText size={14} className="text-muted" />
            Pages visited
          </h3>
          <ol className="relative ml-[7px] flex flex-col border-l border-line pl-5">
            {v.pages.map((p, i) => (
              <li
                key={`${p.path}${i}`}
                className="relative flex items-center gap-3 py-2"
              >
                <span
                  className={`absolute -left-[25px] size-[9px] rounded-full ring-2 ring-card ${isIntent(p.path) ? "bg-ink" : "bg-line-strong"}`}
                  aria-hidden="true"
                />
                <span
                  className={`flex min-w-0 flex-1 items-center gap-1.5 text-[13px] ${isIntent(p.path) ? "font-medium text-ink" : "text-text"}`}
                >
                  {isIntent(p.path) ? <Target size={13} /> : null}
                  {pageName(p.path)}
                </span>
                <span className="shrink-0 text-[12px] text-muted tabular-nums">
                  {clock(p.at)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Sheet>
  );
}

/** One property of a lead, laid out like a Notion page: an icon and a grey label, then the value. */
function Prop({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-9 grid-cols-[132px_minmax(0,1fr)] items-center gap-3 rounded-sm px-2 -mx-2 hover:bg-paper">
      <dt className="flex items-center gap-2 text-[13px] text-muted">
        <span className="flex size-4 shrink-0 items-center justify-center">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="m-0 min-w-0 text-[13px] break-words text-ink">
        {children}
      </dd>
    </div>
  );
}
