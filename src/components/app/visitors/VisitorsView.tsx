"use client";

// Visitors, as a demo (docs/visitors-plan.md): the setup steps, then a live feed of sample visits made in the browser
// (src/lib/visitors/demo.ts). Nothing is tracked, saved or sent yet; the page says Demo. It opens at /visitors and
// stays out of the sidebar, like Ads, until the tracking in the plan is built.

import { useEffect, useMemo, useRef, useState } from "react";
import { demoStart, demoTick, type DemoVisit } from "@/lib/visitors/demo";
import {
  buildAccounts,
  type Account,
  type Milestone,
  type Stage,
  type Touch,
} from "@/lib/visitors/accounts";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Building,
  Check,
  ChevronRight,
  Clock,
  Cursor,
  ExternalLink,
  FileText,
  Flag,
  FormIcon,
  Gauge,
  Hourglass,
  Mail,
  MailOpen,
  MapPin,
  Megaphone,
  Pause,
  Play,
  Radar,
  Search,
  Sparkle,
  Signpost,
  Target,
  User,
  Users,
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
  Segmented,
  Tabs,
  Td,
  Th,
  timeAgo,
  type ViewProps,
} from "../ui";

type Saved = { site: string; tagged: boolean; live: boolean };
type Show = "all" | "forms" | "companies" | "ai" | "unknown";
type View = "accounts" | "visits";
type StageShow = "all" | Stage;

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
    .map((x) =>
      (x.charAt(0).toUpperCase() + x.slice(1).replace(/-/g, " ")).replace(
        /\bAi\b/g,
        "AI",
      ),
    )
    .join(" / ");
}

/** Where a visit came from, as an icon: a network's own logo where there is one. */
function SourceIcon({
  v,
  size = 14,
}: {
  v: Pick<DemoVisit, "source" | "referrer">;
  size?: number;
}) {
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
  const [view, setView] = useState<View>("accounts");
  const [stage, setStage] = useState<StageShow>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [openDomain, setOpenDomain] = useState<string | null>(null);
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
  // Scores are worked out at the newest moment on screen, so they move only when a visit or a form fill lands.
  const accounts = useMemo(() => {
    const now = visits.reduce(
      (m, v) => Math.max(m, v.at, v.contact?.at ?? 0),
      0,
    );
    return now ? buildAccounts(visits, now) : [];
  }, [visits]);
  const shownAccounts = accounts.filter(
    (a) => stage === "all" || a.stage === stage,
  );
  const openAccount = accounts.find((a) => a.domain === openDomain) ?? null;
  const countStage = (s: Stage) => accounts.filter((a) => a.stage === s).length;

  if (!firstKeys) return <Listening site={site} />;
  return (
    <div className="flex flex-col">
      <ListBar>
        <Segmented<View>
          size="sm"
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: "accounts", label: "Accounts" },
            { value: "visits", label: "Visits" },
          ]}
        />
        {view === "accounts" ? (
          <Tabs<StageShow>
            inline
            value={stage}
            onChange={setStage}
            tabs={[
              { value: "all", label: "All accounts", count: accounts.length },
              {
                value: "Ready to buy",
                label: "Ready to buy",
                count: countStage("Ready to buy"),
              },
              {
                value: "Engaged",
                label: "Engaged",
                count: countStage("Engaged"),
              },
              { value: "Aware", label: "Aware", count: countStage("Aware") },
            ]}
          />
        ) : (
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
        )}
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
        {view === "accounts" ? (
          !shownAccounts.length ? (
            <Empty
              drawing="nomatch"
              title="No matches"
              action={
                <Button
                  variant="ghost"
                  icon={false}
                  onClick={() => setStage("all")}
                >
                  Show all accounts
                </Button>
              }
            />
          ) : (
            <AccountsTable accounts={shownAccounts} onOpen={setOpenDomain} />
          )
        ) : !rows.length ? (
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
          account={accounts.find((a) => a.domain === open.company?.domain)}
          onAccount={(d) => {
            setOpenId(null);
            setOpenDomain(d);
          }}
          onClose={() => setOpenId(null)}
          navigate={navigate}
        />
      ) : null}
      {openAccount ? (
        <AccountSheet
          key={openAccount.domain}
          a={openAccount}
          onClose={() => setOpenDomain(null)}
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
  account,
  onAccount,
  onClose,
  navigate,
}: {
  v: DemoVisit;
  account?: Account;
  onAccount: (domain: string) => void;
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
          {account ? (
            <Prop icon={<Gauge size={15} />} label="Account score">
              <button
                type="button"
                onClick={() => onAccount(account.domain)}
                className="inline-flex flex-wrap items-center gap-2 rounded-sm text-left hover:underline focus-visible:shadow-focus focus-visible:outline-none"
              >
                <span className="font-medium tabular-nums">
                  {account.score}
                </span>
                <StageBadge stage={account.stage} />
                <span className="inline-flex items-center gap-1 text-muted">
                  Open account
                  <ChevronRight size={13} />
                </span>
              </button>
            </Prop>
          ) : null}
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

// Accounts ---------------------------------------------------------------------------------------------------------

const STAGE_TONE = {
  "Ready to buy": "red",
  Engaged: "amber",
  Aware: "gray",
} as const;

function StageBadge({ stage }: { stage: Stage }) {
  return (
    <Badge tone={STAGE_TONE[stage]} dot>
      {stage}
    </Badge>
  );
}

/** A score as a number over a thin bar: the bar is there to compare rows, the number to read. */
function Meter({ score, width = 56 }: { score: number; width?: number }) {
  return (
    <span
      className="inline-block h-1 shrink-0 overflow-hidden rounded-full bg-chip align-middle"
      style={{ width }}
      aria-hidden="true"
    >
      <span
        className="block h-full rounded-full bg-ink"
        style={{ width: `${score}%` }}
      />
    </span>
  );
}

/** Which way the score went over the last seven days. */
function Trend({ a }: { a: Account }) {
  const d = a.score - a.scoreWeekAgo;
  if (!d) return null;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[12px] text-muted tabular-nums"
      title={`${a.scoreWeekAgo} a week ago`}
    >
      <Icon size={11} />
      {Math.abs(d)}
    </span>
  );
}

/** One touch as an icon: where a visit came from, a form, or an email opened or clicked. */
function TouchIcon({ t, size = 14 }: { t: Touch; size?: number }) {
  if (t.kind === "form") return <FormIcon size={size} className="text-ink" />;
  if (t.kind === "email")
    return t.action === "clicked" ? (
      <Cursor size={size} className="text-muted" />
    ) : (
      <MailOpen size={size} className="text-muted" />
    );
  return (
    <SourceIcon
      v={{ source: t.source ?? "Direct", referrer: t.referrer ?? "" }}
      size={size}
    />
  );
}

const sourceLabel = (t: Touch) =>
  t.referrer && t.referrer !== t.source
    ? t.referrer
    : t.source === "Direct"
      ? "Direct"
      : (t.source ?? "Direct");

function touchText(t: Touch) {
  if (t.kind === "form") return `Filled the ${t.title} form`;
  if (t.kind === "email")
    return `${t.action === "clicked" ? "Clicked" : "Opened"} ${t.title}`;
  return t.source === "Direct" && !t.referrer
    ? "Visited directly"
    : `Visited from ${sourceLabel(t)}`;
}

function AccountMark({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-md bg-chip text-muted"
      style={{ width: size, height: size }}
    >
      <Building size={Math.round(size * 0.5)} />
    </span>
  );
}

function People({ a }: { a: Account }) {
  if (!a.people.length)
    return <span className="text-[12.5px] text-muted">No names yet</span>;
  return (
    <span
      className="flex items-center"
      title={a.people.map((p) => p.name).join(", ")}
    >
      <span className="flex -space-x-1.5">
        {a.people.map((p) => (
          <Avatar key={p.name} label={p.name} size={22} />
        ))}
      </span>
      <span className="ml-2 text-[12.5px] text-text">
        {a.people.length === 1
          ? a.people[0]!.name
          : `${a.people.length} people`}
      </span>
    </span>
  );
}

function AccountsTable({
  accounts,
  onOpen,
}: {
  accounts: Account[];
  onOpen: (domain: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <Th>Account</Th>
            <Th>Score</Th>
            <Th>Stage</Th>
            <Th>People</Th>
            <Th>Journey</Th>
            <Th className="text-right">Last seen</Th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr
              key={a.domain}
              onClick={() => onOpen(a.domain)}
              className="cursor-pointer transition-colors duration-[var(--duration-quick)] hover:bg-paper"
            >
              <Td>
                <span className="flex items-center gap-2.5">
                  <AccountMark size={26} />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium text-ink">{a.name}</span>
                    <span className="text-[12px] text-muted">{a.domain}</span>
                  </span>
                </span>
              </Td>
              <Td>
                <span className="flex items-center gap-2.5">
                  <span className="w-6 text-right font-medium text-ink tabular-nums">
                    {a.score}
                  </span>
                  <Meter score={a.score} />
                  <Trend a={a} />
                </span>
              </Td>
              <Td>
                <StageBadge stage={a.stage} />
              </Td>
              <Td>
                <People a={a} />
              </Td>
              <Td>
                <span
                  className="flex flex-wrap items-center gap-1.5"
                  title={`${a.touches.length} touches`}
                >
                  {a.touches.slice(-8).map((t) => (
                    <span
                      key={t.id}
                      className="flex size-6 items-center justify-center rounded-full bg-paper"
                      title={touchText(t)}
                    >
                      <TouchIcon t={t} size={13} />
                    </span>
                  ))}
                  {a.touches.length > 8 ? (
                    <span className="text-[12px] text-muted tabular-nums">
                      +{a.touches.length - 8}
                    </span>
                  ) : null}
                </span>
              </Td>
              <Td className="text-right text-[12.5px] whitespace-nowrap text-muted">
                {timeAgo(new Date(a.lastSeen).toISOString())}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DAY_MS = 86_400_000;
function dayLabel(ms: number, now: number) {
  const days = Math.floor(now / DAY_MS) - Math.floor(ms / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(ms).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function TouchSource({ t, now }: { t: Touch | null; now: number }) {
  if (!t) return <span className="text-muted">Not a lead yet</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <TouchIcon t={t} size={14} />
      {sourceLabel(t)}
      <span className="text-muted">{dayLabel(t.at, now)}</span>
    </span>
  );
}

function AccountSheet({
  a,
  onClose,
  navigate,
}: {
  a: Account;
  onClose: () => void;
  navigate: ViewProps["navigate"];
}) {
  const now = a.lastSeen;
  const [tab, setTab] = useState<AccountTab>("overview");
  const channels = [
    ...new Map(
      a.touches
        .filter((t) => t.kind === "visit")
        .map((t) => [sourceLabel(t), t] as const),
    ).values(),
  ];
  return (
    <Sheet
      title={a.name}
      wide
      onClose={onClose}
      head={
        <span className="flex min-w-0 items-center gap-3">
          <AccountMark size={36} />
          <span className="flex min-w-0 flex-col">
            <span className="text-[14px] font-medium text-ink">{a.name}</span>
            <span className="flex flex-wrap gap-x-3 text-[12.5px] text-muted">
              <span>{a.domain}</span>
              <span>{`${a.city}, ${a.country}`}</span>
            </span>
          </span>
        </span>
      }
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {a.people.length ? (
            <Button
              variant="ghost"
              icon={<Users size={14} />}
              onClick={() => navigate("emails", "audiences")}
            >
              Open in Audiences
            </Button>
          ) : null}
          <Button onClick={() => navigate("emails", "automations")}>
            Add to workflow
          </Button>
        </div>
      }
    >
      <div className="sticky top-0 z-10 bg-card">
        <Tabs<AccountTab>
          dense
          value={tab}
          onChange={setTab}
          tabs={[
            {
              value: "overview",
              label: "Overview",
              icon: <Building size={13} />,
            },
            { value: "score", label: "Score", icon: <Gauge size={13} /> },
            {
              value: "journey",
              label: "Journey",
              icon: <Signpost size={13} />,
              count: a.touches.length,
            },
            {
              value: "people",
              label: "People",
              icon: <Users size={13} />,
              count: a.people.length,
            },
          ]}
        />
      </div>
      <div className="px-5 py-5">
        {tab === "overview" ? (
          <dl className="flex flex-col">
            <Prop icon={<Gauge size={15} />} label="Score">
              <span className="flex flex-wrap items-center gap-2.5">
                <span className="font-medium tabular-nums">{a.score}</span>
                <Meter score={a.score} width={96} />
                <Trend a={a} />
              </span>
            </Prop>
            <Prop icon={<Flag size={15} />} label="Stage">
              <StageBadge stage={a.stage} />
            </Prop>
            <Prop icon={<Users size={15} />} label="People">
              {a.people.length ? (
                <span className="flex flex-col gap-1.5 py-1.5">
                  {a.people.map((p) => (
                    <span key={p.name} className="flex items-center gap-2">
                      <Avatar label={p.name} size={20} />
                      <span>{p.name}</span>
                      {p.title ? (
                        <span className="text-muted">{p.title}</span>
                      ) : null}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-muted">No names yet</span>
              )}
            </Prop>
            <Prop icon={<FileText size={15} />} label="Visits">
              {a.visits}
              {a.unnamed ? (
                <span className="text-muted">
                  {a.unnamed === a.visits
                    ? ", all unnamed"
                    : `, ${a.unnamed} unnamed`}
                </span>
              ) : null}
            </Prop>
            <Prop icon={<Signpost size={15} />} label="First touch">
              <TouchSource t={a.firstTouch} now={now} />
            </Prop>
            <Prop icon={<FormIcon size={15} />} label="Lead from">
              <TouchSource t={a.leadFrom} now={now} />
            </Prop>
            <Prop icon={<ArrowUpRight size={15} />} label="Channels">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {channels.map((t) => (
                  <span key={t.id} className="inline-flex items-center gap-1.5">
                    <TouchIcon t={t} size={13} />
                    {sourceLabel(t)}
                  </span>
                ))}
              </span>
            </Prop>
            <Prop icon={<Clock size={15} />} label="Last seen">
              {timeAgo(new Date(a.lastSeen).toISOString())}
            </Prop>
          </dl>
        ) : tab === "score" ? (
          <Why a={a} />
        ) : tab === "journey" ? (
          <Journey a={a} />
        ) : (
          <PeopleTable a={a} />
        )}
      </div>
    </Sheet>
  );
}

type AccountTab = "overview" | "score" | "journey" | "people";

/** A table inside a sheet: the app's Th and Td on a raised card. */
function SheetTable({
  head,
  children,
}: {
  head: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
      <table className="w-full border-collapse">
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** The score, taken apart: each rule's points, so nobody has to trust a number they can't check. */
function Why({ a }: { a: Account }) {
  const top = a.reasons[0]?.points ?? 1;
  if (!a.reasons.length)
    return <p className="text-[13px] text-muted">Nothing counts yet</p>;
  return (
    <SheetTable
      head={
        <>
          <Th>Reason</Th>
          <Th className="text-right">Times</Th>
          <Th>Share</Th>
          <Th className="text-right">Points</Th>
        </>
      }
    >
      {a.reasons.map((r) => (
        <tr key={r.rule}>
          <Td className="text-ink">{r.label}</Td>
          <Td className="text-right text-muted tabular-nums">{r.count}</Td>
          <Td>
            <Meter score={(r.points / top) * 100} width={96} />
          </Td>
          <Td className="text-right font-medium text-ink tabular-nums">
            +{r.points}
          </Td>
        </tr>
      ))}
      <tr>
        <Td className="font-medium text-ink">
          {a.capped ? "Score, capped at 100" : "Score"}
        </Td>
        <Td> </Td>
        <Td> </Td>
        <Td className="text-right font-medium text-ink tabular-nums">
          {a.score}
        </Td>
      </tr>
    </SheetTable>
  );
}

type Row = { kind: "touch"; t: Touch } | { kind: "milestone"; m: Milestone };

/** Every touch in order, one row each, with a row where the account crossed a line. */
function Journey({ a }: { a: Account }) {
  const now = a.lastSeen;
  const rows: Row[] = [
    ...a.touches.map((t) => ({ kind: "touch" as const, t })),
    ...a.milestones
      .filter((m) => m.label !== "First visit")
      .map((m) => ({ kind: "milestone" as const, m })),
  ].sort((x, y) => {
    const ax = x.kind === "touch" ? x.t.at : x.m.at;
    const ay = y.kind === "touch" ? y.t.at : y.m.at;
    // A milestone comes right after the touch that made it.
    return ax - ay || (x.kind === "milestone" ? 1 : -1);
  });
  return (
    <SheetTable
      head={
        <>
          <Th>When</Th>
          <Th>Touch</Th>
          <Th>Who</Th>
          <Th>Pages</Th>
        </>
      }
    >
      {rows.map((r) =>
        r.kind === "milestone" ? (
          <tr key={`m-${r.m.label}`} className="bg-paper">
            <Td className="text-[12.5px] whitespace-nowrap text-muted">
              {dayLabel(r.m.at, now)}
            </Td>
            <Td className="text-ink">
              <span className="inline-flex items-center gap-2 font-medium">
                <Flag size={13} />
                {r.m.label}
              </span>
            </Td>
            <Td> </Td>
            <Td> </Td>
          </tr>
        ) : (
          <tr key={r.t.id}>
            <Td className="text-[12.5px] whitespace-nowrap text-muted tabular-nums">
              <span className="flex flex-col">
                <span>{dayLabel(r.t.at, now)}</span>
                <span>{clock(r.t.at)}</span>
              </span>
            </Td>
            <Td>
              <span className="inline-flex items-center gap-2 text-ink">
                <TouchIcon t={r.t} size={13} />
                {touchText(r.t)}
              </span>
            </Td>
            <Td
              className={`text-[12.5px] ${r.t.who ? "text-text" : "text-muted"}`}
            >
              {r.t.who ?? "Unnamed"}
            </Td>
            <Td className="text-[12.5px]">
              {r.t.pages?.length ? (
                <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  {r.t.pages.map((p, i) => (
                    <span
                      key={`${p}${i}`}
                      className={`inline-flex items-center gap-1 ${isIntent(p) ? "font-medium text-ink" : "text-muted"}`}
                    >
                      {i ? (
                        <ChevronRight size={11} className="text-faint" />
                      ) : null}
                      {isIntent(p) ? <Target size={11} /> : null}
                      {pageName(p)}
                    </span>
                  ))}
                </span>
              ) : null}
            </Td>
          </tr>
        ),
      )}
    </SheetTable>
  );
}

/** The people at the account who gave their name, and what each did. */
function PeopleTable({ a }: { a: Account }) {
  if (!a.people.length)
    return <p className="text-[13px] text-muted">No names yet</p>;
  return (
    <SheetTable
      head={
        <>
          <Th>Name</Th>
          <Th>Email</Th>
          <Th className="text-right">Touches</Th>
          <Th className="text-right">Last seen</Th>
        </>
      }
    >
      {a.people.map((p) => {
        const theirs = a.touches.filter((t) => t.who === p.name);
        return (
          <tr key={p.name}>
            <Td>
              <span className="flex items-center gap-2.5">
                <Avatar label={p.name} size={24} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium text-ink">{p.name}</span>
                  {p.title ? (
                    <span className="text-[12px] text-muted">{p.title}</span>
                  ) : null}
                </span>
              </span>
            </Td>
            <Td className="text-[12.5px] text-text">{p.email}</Td>
            <Td className="text-right text-text tabular-nums">
              {theirs.length}
            </Td>
            <Td className="text-right text-[12.5px] whitespace-nowrap text-muted">
              {theirs.length
                ? timeAgo(new Date(theirs.at(-1)!.at).toISOString())
                : ""}
            </Td>
          </tr>
        );
      })}
    </SheetTable>
  );
}
