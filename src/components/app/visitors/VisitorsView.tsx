"use client";

// Visitors, as a demo (docs/visitors-plan.md): the setup steps, then a live feed of sample visits made in the browser
// (src/lib/visitors/demo.ts). Nothing is tracked, saved or sent yet; the page says Demo. It opens at /visitors and
// stays out of the sidebar, like Ads, until the tracking in the plan is built.

import { useEffect, useMemo, useRef, useState } from "react";
import { demoStart, demoTick, type DemoVisit } from "@/lib/visitors/demo";
import {
  demoGuess,
  PLATFORMS,
  ROUTES,
  routesFor,
  tagFor,
  type Platform,
  type Route,
} from "@/lib/visitors/install";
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
  Code,
  Copy,
  Cursor,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  FormIcon,
  Gauge,
  Hourglass,
  ListIcon,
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
import { AiMark } from "../Ai";
import { NetworkLogo } from "../NetworkLogo";
import { CopyButton } from "../CopyButton";
import { Drawing } from "../Drawing";
import { Sheet } from "../Sheet";
import { ListBar, PickedBar, SearchBox } from "../emails/ListBar";
import { PageLookProvider } from "../Hue";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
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

/** Visitors isn't in the sidebar, so it sets its own hue and icon beside the title. */
const LOOK = { hue: "rose" as const, icon: <Radar size={14} /> };

export function VisitorsView({ ws, navigate }: ViewProps) {
  const [saved, save] = useSaved(ws.id);
  const reset = () => save({ site: "", tagged: false, live: false });
  return (
    <PageLookProvider look={LOOK}>
      {saved.live ? (
        <Feed
          key={saved.site}
          site={saved.site || "acme.com"}
          navigate={navigate}
          onReset={reset}
        />
      ) : (
        <Page
          title="Visitors"
          badge={<Badge tone="amber">Demo</Badge>}
          actions={
            saved.site ? (
              <Button variant="ghost" onClick={reset}>
                Reset demo
              </Button>
            ) : null
          }
        >
          <Setup saved={saved} save={save} />
        </Page>
      )}
    </PageLookProvider>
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
            title="Add the tag to your site"
            state={step > 2 ? "done" : step === 2 ? "now" : "next"}
          >
            <AddTag
              key={saved.site}
              site={saved.site}
              onTagged={() => save({ ...saved, tagged: true })}
            />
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

// Step 2: Tia adds the tag through the site's own tool, or the team sends it to their developer or copies it.
// In the demo the builder is guessed from the domain and every sign-in is skipped; nothing moves until a click.

type Method = "tia" | "developer" | "copy";
type Run = { route: Route; phase: "review" | "working" | "done"; done: number };

const WORK_STEP_MS = 650;
const okEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

function AddTag({ site, onTagged }: { site: string; onTagged: () => void }) {
  const guess = useMemo(() => demoGuess(site), [site]);
  const [platform, setPlatform] = useState<Platform>(guess.platform);
  const routes = routesFor(platform, guess.gtm);
  const [method, setMethod] = useState<Method>("tia");
  const [run, setRun] = useState<Run | null>(null);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const repo = `${site.split(".")[0]}/website`;
  const steps = run
    ? [
        ...ROUTES[run.route].steps,
        ...(run.route === "github" ? [] : [`Found the tag on ${site}`]),
      ]
    : [];

  // Tia's steps tick off one by one, only after Add it is clicked.
  useEffect(() => {
    if (run?.phase !== "working") return;
    const t = setTimeout(
      () =>
        setRun((r) =>
          !r
            ? r
            : r.done + 1 >= steps.length
              ? { ...r, done: steps.length, phase: "done" }
              : { ...r, done: r.done + 1 },
        ),
      WORK_STEP_MS,
    );
    return () => clearTimeout(t);
  }, [run, steps.length]);

  const platformPick = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] text-muted">Built with</span>
      <Select<Platform>
        ariaLabel="Built with"
        value={platform}
        onChange={(p) => {
          setPlatform(p);
          setRun(null);
        }}
        options={(Object.keys(PLATFORMS) as Platform[]).map((p) => ({
          value: p,
          label: PLATFORMS[p].label,
          icon: PLATFORMS[p].logo ? (
            <NetworkLogo id={PLATFORMS[p].logo} size={16} />
          ) : (
            <Code size={14} />
          ),
        }))}
        menuWidth={220}
        className="h-7 rounded-sm bg-card px-2.5 text-[12.5px] font-medium text-ink shadow-chip"
      />
      {guess.gtm ? (
        <span className="inline-flex h-7 items-center gap-1.5 rounded-sm bg-chip px-2 text-[12.5px] text-body">
          <NetworkLogo id="googletagmanager" size={14} />
          {guess.gtm}
        </span>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {platformPick}
      <Tabs<Method>
        inline
        value={method}
        onChange={setMethod}
        tabs={[
          { value: "tia", label: "Tia adds it", icon: <AiMark size={14} /> },
          {
            value: "developer",
            label: "Send to developer",
            icon: <Mail size={14} />,
          },
          { value: "copy", label: "Copy the tag", icon: <Copy size={14} /> },
        ]}
      />
      {method === "tia" ? (
        routes.length === 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-body">
            <span>
              Tia can&apos;t reach {PLATFORMS[platform].label} sites yet.
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMethod("developer")}
            >
              Send to developer
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-line-light overflow-hidden rounded-lg shadow-outline">
            {routes.map((r, i) => {
              const mine = run?.route === r ? run : null;
              return (
                <li key={r} className="flex flex-col gap-3 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <NetworkLogo id={ROUTES[r].logo} size={24} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[13px] font-medium text-ink">
                        {ROUTES[r].label}
                      </span>
                      <span className="text-[12px] text-muted">
                        {ROUTES[r].short}
                      </span>
                    </span>
                    {mine ? (
                      mine.phase === "done" ? (
                        <Badge tone="green">Done</Badge>
                      ) : (
                        <Badge>Connected</Badge>
                      )
                    ) : (
                      <Button
                        size="sm"
                        variant={i === 0 && !run ? "primary" : "ghost"}
                        disabled={run?.phase === "working"}
                        onClick={() =>
                          setRun({ route: r, phase: "review", done: 0 })
                        }
                      >
                        Connect
                      </Button>
                    )}
                  </div>
                  {mine?.phase === "review" ? (
                    <TiaPlan
                      route={r}
                      site={site}
                      repo={repo}
                      onGo={() => setRun({ ...mine, phase: "working" })}
                      onCancel={() => setRun(null)}
                    />
                  ) : null}
                  {mine && mine.phase !== "review" ? (
                    <ol
                      className="flex flex-col gap-1.5 pl-9"
                      aria-live="polite"
                    >
                      {steps.map((label, n) => (
                        <li
                          key={label}
                          className={`flex items-center gap-2 text-[12.5px] ${n < mine.done ? "text-text" : n === mine.done ? "text-muted" : "text-faint"}`}
                        >
                          {n < mine.done ? (
                            <Check size={13} className="anim-pop text-ink" />
                          ) : n === mine.done && mine.phase === "working" ? (
                            <AiMark size={13} working />
                          ) : (
                            <span className="size-[13px] rounded-full shadow-outline" />
                          )}
                          {label}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {mine?.phase === "done" ? (
                    <div className="flex flex-wrap items-center gap-2 pl-9">
                      {r === "github" ? (
                        <>
                          <Badge>{repo}#42</Badge>
                          <Button
                            size="sm"
                            icon={<Check size={13} />}
                            onClick={onTagged}
                          >
                            I&apos;ve merged it
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          icon={<ArrowUpRight size={13} />}
                          onClick={onTagged}
                        >
                          Next
                        </Button>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : method === "developer" ? (
        <div className="flex flex-col gap-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (okEmail(email)) setSentTo(email.trim());
            }}
          >
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dev@acme.com"
              aria-label="Developer's email"
              className="max-w-xs min-w-0 flex-1"
            />
            <Button type="submit" disabled={!okEmail(email)}>
              Send
            </Button>
          </form>
          {sentTo ? (
            <div className="anim-rise-sm flex flex-wrap items-center gap-2 text-[13px] text-text">
              <Check size={14} className="text-ink" />
              Sent to {sentTo}
              <Button
                variant="ghost"
                size="sm"
                icon={<Check size={13} />}
                onClick={onTagged}
              >
                It&apos;s added
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <span className="text-[12.5px] text-muted">
            {PLATFORMS[platform].where}
          </span>
          <div className="flex min-w-0 items-start gap-2">
            <pre className="min-w-0 flex-1 rounded-lg bg-paper px-3 py-2 font-sans whitespace-pre-wrap break-all text-[12.5px] leading-5 text-text shadow-input">
              {tagFor(site)}
            </pre>
            <CopyButton text={tagFor(site)} label="Copy tag" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Check size={14} />} onClick={onTagged}>
              I&apos;ve added it
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What Tia will change, shown before she changes it (the Confirm card's rule: nothing goes live unseen). */
function TiaPlan({
  route,
  site,
  repo,
  onGo,
  onCancel,
}: {
  route: Route;
  site: string;
  repo: string;
  onGo: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="anim-rise-sm flex flex-col gap-3 pl-9">
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
        <AiMark size={14} />
        Tia will
      </div>
      <ol className="flex flex-col gap-1.5">
        {ROUTES[route].plan.map((p, n) => (
          <li
            key={p}
            className="flex items-baseline gap-2 text-[13px] text-text"
          >
            <span className="w-3 shrink-0 text-[12px] text-faint">{n + 1}</span>
            {p}
          </li>
        ))}
      </ol>
      {route === "github" ? (
        <div className="overflow-hidden rounded-lg shadow-outline">
          <div className="flex items-center gap-2 border-b border-line-light bg-paper px-3 py-1.5 text-[12px] text-muted">
            <FileText size={13} />
            {repo} · app/layout.tsx
          </div>
          <pre className="px-3 py-2 font-sans whitespace-pre-wrap break-all text-[12.5px] leading-5 text-text">
            <span className="text-faint">{"  <head>\n"}</span>
            <span className="text-ink">{`+   ${tagFor(site)}\n`}</span>
            <span className="text-faint">{"  </head>"}</span>
          </pre>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<AiMark size={13} />} onClick={onGo}>
          Add it
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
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
              <FormTag />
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
  onReset,
}: {
  site: string;
  navigate: ViewProps["navigate"];
  onReset: () => void;
}) {
  const [visits, setVisits] = useState<DemoVisit[]>([]);
  const [view, setView] = useState<View>("accounts");
  const [show, setShow] = useState<Show>("all");
  const [stage, setStage] = useState<StageShow>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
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

  // Scores are worked out at the newest moment on screen, so they move only when a visit or a form fill lands.
  const accounts = useMemo(() => {
    const now = visits.reduce(
      (m, v) => Math.max(m, v.at, v.contact?.at ?? 0),
      0,
    );
    return now ? buildAccounts(visits, now) : [];
  }, [visits]);

  const term = q.trim().toLowerCase();
  const fits = (...parts: (string | null | undefined)[]) =>
    !term || parts.filter(Boolean).join(" ").toLowerCase().includes(term);
  const visitRows = visits.filter(
    (v) =>
      inShow(show, v) &&
      fits(
        nameOf(v),
        v.company?.domain,
        v.contact?.email,
        v.city,
        v.referrer,
        v.source,
        ...v.pages.map((p) => pageName(p.path)),
      ),
  );
  const accountRows = accounts.filter(
    (a) =>
      (stage === "all" || a.stage === stage) &&
      fits(a.name, a.domain, a.city, ...a.people.map((p) => p.name)),
  );
  const open = visits.find((v) => v.id === openId) ?? null;
  const openAccount = accounts.find((a) => a.domain === openDomain) ?? null;
  const countStage = (s: Stage) => accounts.filter((a) => a.stage === s).length;

  const keys =
    view === "accounts"
      ? accountRows.map((a) => a.domain)
      : visitRows.map((v) => v.id);
  const allPicked = keys.length > 0 && keys.every((k) => picked.has(k));
  const toggle = (k: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(k)) x.delete(k);
      else x.add(k);
      return x;
    });
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(keys));
  const switchView = (v: View) => {
    setView(v);
    setPicked(new Set());
    setQ("");
  };
  const clear = () => {
    setQ("");
    setShow("all");
    setStage("all");
  };
  const toWorkflow = () => navigate("emails", "automations");
  const toAudiences = () => navigate("emails", "audiences");

  const head = {
    title: "Visitors",
    badge: <Badge tone="amber">Demo</Badge>,
    actions: (
      <>
        <Button variant="ghost" onClick={onReset}>
          Reset demo
        </Button>
        <Button
          variant={live ? "ghost" : "primary"}
          icon={live ? <Pause size={13} /> : <Play size={13} />}
          onClick={() => setLive((l) => !l)}
        >
          {live ? "Pause" : "Play live"}
        </Button>
      </>
    ),
  };
  if (!firstKeys)
    return (
      <Page {...head}>
        <Listening site={site} />
      </Page>
    );

  const railButton = (
    key: View,
    name: string,
    count: number,
    icon: React.ReactNode,
  ) => {
    const on = view === key;
    return (
      <button
        key={key}
        type="button"
        aria-current={on ? "page" : undefined}
        onClick={() => switchView(key)}
        className={`flex min-h-8 items-center gap-2 rounded-sm py-1.5 pr-3 pl-2.5 text-left text-[13px] focus-visible:shadow-focus ${on ? "bg-hover font-medium text-ink" : "text-muted hover:bg-hover hover:text-ink"}`}
      >
        {icon}
        <span className="min-w-0 flex-1 break-words">{name}</span>
        <span className="text-[12px] text-faint tabular-nums">{count}</span>
      </button>
    );
  };
  const shown = view === "accounts" ? accountRows.length : visitRows.length;

  return (
    <Page
      {...head}
      count={view === "accounts" ? accounts.length : visits.length}
      flush
    >
      <div className="flex min-h-full flex-col md:flex-row">
        <nav
          aria-label="Views"
          className="hidden w-56 shrink-0 flex-col gap-0.5 border-r border-line px-2 py-3 md:flex"
        >
          {railButton(
            "accounts",
            "Accounts",
            accounts.length,
            <Building size={14} className="shrink-0 text-faint" />,
          )}
          {railButton(
            "visits",
            "Visits",
            visits.length,
            <Eye size={14} className="shrink-0 text-faint" />,
          )}
          <span className="mt-auto flex items-center gap-2 px-2.5 pt-3 text-[12.5px] text-muted">
            <Beacon live={live} />
            <span className="min-w-0 break-words">{site}</span>
          </span>
        </nav>
        <div className="min-w-0 flex-1">
          {picked.size ? (
            <PickedBar count={picked.size} onClear={() => setPicked(new Set())}>
              <Button size="sm" variant="ghost" onClick={toWorkflow}>
                Add to workflow
              </Button>
            </PickedBar>
          ) : (
            <ListBar>
              <span className="md:hidden">
                <Select<View>
                  ariaLabel="View"
                  value={view}
                  onChange={switchView}
                  options={[
                    { value: "accounts", label: "Accounts" },
                    { value: "visits", label: "Visits" },
                  ]}
                  menuWidth={200}
                  className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
                />
              </span>
              {view === "accounts" ? (
                <Tabs<StageShow>
                  inline
                  value={stage}
                  onChange={(s) => (setStage(s), setPicked(new Set()))}
                  tabs={[
                    { value: "all", label: "All", count: accounts.length },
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
                    {
                      value: "Aware",
                      label: "Aware",
                      count: countStage("Aware"),
                    },
                  ]}
                />
              ) : (
                <Tabs<Show>
                  inline
                  value={show}
                  onChange={(s) => (setShow(s), setPicked(new Set()))}
                  tabs={SHOWS.map(([value, label]) => ({
                    value,
                    label,
                    count: visits.filter((v) => inShow(value, v)).length,
                  }))}
                />
              )}
              <span className="flex-1" />
              <SearchBox
                value={q}
                onChange={setQ}
                placeholder={
                  view === "accounts" ? "Search accounts" : "Search visits"
                }
              />
            </ListBar>
          )}
          {!shown ? (
            <Empty
              drawing="nomatch"
              title="No matches"
              action={
                <Button variant="ghost" onClick={clear}>
                  Clear filters
                </Button>
              }
            >
              {term ? `Nothing fits “${q.trim()}”.` : "None here yet."}
            </Empty>
          ) : view === "accounts" ? (
            <AccountsTable
              accounts={accountRows}
              picked={picked}
              allPicked={allPicked}
              onPick={toggle}
              onPickAll={pickAll}
              onOpen={setOpenDomain}
              onWorkflow={toWorkflow}
              onAudiences={toAudiences}
            />
          ) : (
            <VisitsTable
              visits={visitRows}
              firstKeys={firstKeys}
              picked={picked}
              allPicked={allPicked}
              onPick={toggle}
              onPickAll={pickAll}
              onOpen={setOpenId}
              onAccount={setOpenDomain}
              onWorkflow={toWorkflow}
            />
          )}
        </div>
      </div>
      {open ? (
        <VisitSheet
          key={rowKey(open)}
          v={open}
          account={accounts.find((a) => a.domain === open.company?.domain)}
          onAccount={(d) => {
            setOpenId(null);
            setOpenDomain(d);
          }}
          onClose={() => setOpenId(null)}
          onWorkflow={toWorkflow}
          onAudiences={toAudiences}
        />
      ) : null}
      {openAccount ? (
        <AccountSheet
          key={openAccount.domain}
          a={openAccount}
          onClose={() => setOpenDomain(null)}
          onWorkflow={toWorkflow}
          onAudiences={toAudiences}
        />
      ) : null}
    </Page>
  );
}

const SHOWS: [Show, string][] = [
  ["all", "All"],
  ["forms", "Filled a form"],
  ["companies", "With a company"],
  ["ai", "From AI"],
  ["unknown", "Unknown"],
];
const inShow = (s: Show, v: DemoVisit) =>
  s === "forms"
    ? !!v.contact
    : s === "companies"
      ? !!v.company
      : s === "ai"
        ? v.source === "AI"
        : s === "unknown"
          ? !v.company
          : true;

/** A row's pick box: a click on it doesn't open the row. */
function PickCell({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <Td>
      <span onClick={(e) => e.stopPropagation()} className="flex">
        <Checkbox on={on} label={label} onChange={onChange} />
      </span>
    </Td>
  );
}

function MenuCell({
  label,
  items,
}: {
  label: string;
  items: ({ label: string; run: () => void } | null)[];
}) {
  return (
    <Td className="pr-3 text-right">
      <span onClick={(e) => e.stopPropagation()} className="inline-flex">
        <MoreMenu small label={label} items={items} />
      </span>
    </Td>
  );
}

function VisitsTable({
  visits,
  firstKeys,
  picked,
  allPicked,
  onPick,
  onPickAll,
  onOpen,
  onAccount,
  onWorkflow,
}: {
  visits: DemoVisit[];
  firstKeys: Set<string>;
  picked: Set<string>;
  allPicked: boolean;
  onPick: (id: string) => void;
  onPickAll: () => void;
  onOpen: (id: string) => void;
  onAccount: (domain: string) => void;
  onWorkflow: () => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox
                on={allPicked}
                label="Pick every row shown"
                onChange={onPickAll}
              />
            </Th>
            <Th>Visitor</Th>
            <Th>Pages</Th>
            <Th className="text-right">Active</Th>
            <Th>Source</Th>
            <Th className="text-right">When</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {visits.map((v) => (
            <tr
              key={rowKey(v)}
              onClick={() => onOpen(v.id)}
              className={`cursor-pointer hover:[&>td]:bg-paper ${firstKeys.has(rowKey(v)) ? "" : "visitors-arrive visitors-flash"}`}
            >
              <PickCell
                on={picked.has(v.id)}
                label={`Pick ${nameOf(v)}`}
                onChange={() => onPick(v.id)}
              />
              <Td className="py-2 whitespace-normal">
                <span className="flex min-w-[200px] items-center gap-2.5">
                  <VisitorMark v={v} size={20} />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={`font-medium break-words ${v.company ? "text-ink" : "text-muted"}`}
                    >
                      {nameOf(v)}
                    </span>
                    <span className="text-[12.5px] text-faint">
                      {v.contact
                        ? `${v.contact.title}, ${v.company!.name}`
                        : `${v.city}, ${v.country}`}
                    </span>
                    {v.contact ? <FormTag /> : null}
                  </span>
                </span>
              </Td>
              <Td className="max-w-[360px] whitespace-normal">
                <PagePath paths={v.pages.map((p) => p.path)} />
              </Td>
              <Td className="text-right text-muted tabular-nums">
                {activeTime(v.active)}
              </Td>
              <Td className="text-muted">
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <SourceIcon v={v} />
                  {v.referrer || v.source}
                </span>
              </Td>
              <Td className="text-right whitespace-nowrap text-muted">
                {timeAgo(new Date(v.at).toISOString())}
              </Td>
              <MenuCell
                label={`${nameOf(v)} options`}
                items={[
                  { label: "Open", run: () => onOpen(v.id) },
                  v.company
                    ? {
                        label: "Open account",
                        run: () => onAccount(v.company!.domain),
                      }
                    : null,
                  { label: "Add to workflow", run: onWorkflow },
                ]}
              />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Pages as names with arrows between; the ones that show buying get a target and full ink. */
function PagePath({ paths, size = 12.5 }: { paths: string[]; size?: number }) {
  return (
    <span
      className="flex flex-wrap items-center gap-x-1 gap-y-0.5"
      style={{ fontSize: size }}
      title={paths.map(pageName).join(", ")}
    >
      {paths.map((p, i) => (
        <span key={`${p}${i}`} className="inline-flex items-center gap-1">
          {i ? <ChevronRight size={12} className="text-faint" /> : null}
          {isIntent(p) ? (
            <span className="inline-flex items-center gap-1 font-medium text-ink">
              <Target size={12} />
              {pageName(p)}
            </span>
          ) : (
            <span className="text-muted">{pageName(p)}</span>
          )}
        </span>
      ))}
    </span>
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

/** A panel's head, the way Audiences opens a person: the mark, the name, a state. */
function SheetHead({
  mark,
  name,
  badge,
  sub,
}: {
  mark: React.ReactNode;
  name: string;
  badge?: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {mark}
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="min-w-0 text-[14px] font-semibold tracking-[-0.01em] break-words text-ink">
            {name}
          </h2>
          {badge}
        </div>
        {sub ? (
          <span className="text-[12.5px] break-words text-muted">{sub}</span>
        ) : null}
      </div>
    </div>
  );
}

type VisitTab = "details" | "pages";

function VisitSheet({
  v,
  account,
  onAccount,
  onClose,
  onWorkflow,
  onAudiences,
}: {
  v: DemoVisit;
  account?: Account;
  onAccount: (domain: string) => void;
  onClose: () => void;
  onWorkflow: () => void;
  onAudiences: () => void;
}) {
  const [tab, setTab] = useState<VisitTab>("details");
  return (
    <Sheet
      title={nameOf(v)}
      width={580}
      onClose={onClose}
      head={
        <SheetHead
          mark={<VisitorMark v={v} size={28} />}
          name={nameOf(v)}
          badge={v.contact ? <FormTag /> : null}
          sub={
            v.contact
              ? `${v.contact.title}, ${v.company!.name}`
              : `${v.city}, ${v.country}`
          }
        />
      }
      actions={
        <>
          {v.contact ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<User size={13} />}
              onClick={onAudiences}
            >
              Open contact
            </Button>
          ) : null}
          <Button size="sm" onClick={onWorkflow}>
            Add to workflow
          </Button>
        </>
      }
    >
      <Tabs<VisitTab>
        dense
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "details", label: "Details", icon: <ListIcon size={13} /> },
          {
            value: "pages",
            label: "Pages",
            icon: <FileText size={13} />,
            count: v.pages.length,
          },
        ]}
      />
      {tab === "details" ? (
        <dl className="flex flex-col p-4">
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
                className="inline-flex flex-wrap items-center gap-2 rounded-sm text-left focus-visible:shadow-focus"
              >
                <span className="font-medium tabular-nums">
                  {account.score}
                </span>
                <StageBadge stage={account.stage} />
                <span className="inline-flex items-center gap-0.5 text-muted hover:text-ink">
                  Open account
                  <ChevronRight size={13} />
                </span>
              </button>
            </Prop>
          ) : null}
          <Prop icon={<MapPin size={15} />} label="Location">
            {`${v.city}, ${v.country}`}
          </Prop>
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
        </dl>
      ) : (
        <FlushTable
          head={
            <>
              <Th>Page</Th>
              <Th className="text-right">Time</Th>
            </>
          }
        >
          {v.pages.map((p, i) => (
            <tr key={`${p.path}${i}`}>
              <Td className="whitespace-normal">
                <PagePath paths={[p.path]} size={13} />
              </Td>
              <Td className="text-right whitespace-nowrap text-muted tabular-nums">
                {clock(p.at)}
              </Td>
            </tr>
          ))}
        </FlushTable>
      )}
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

const STAGE_DOT: Record<Stage, string> = {
  "Ready to buy": "bg-ink",
  Engaged: "bg-muted",
  Aware: "bg-line-strong",
};

/** A stage in one color, the brand's: the dot gets darker as the account gets closer to buying. */
function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span
      className={`inline-flex h-5 w-fit items-center gap-1.5 rounded-sm bg-chip px-2 text-[12px] whitespace-nowrap ${stage === "Ready to buy" ? "font-medium text-ink" : "text-muted"}`}
    >
      <span className={`size-1.5 rounded-full ${STAGE_DOT[stage]}`} />
      {stage}
    </span>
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
      className="inline-flex items-center gap-0.5 text-[12px] text-faint tabular-nums"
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

/** A visitor who gave their name through a form: a quiet tag, since green is kept for live. */
function FormTag() {
  return (
    <span className="inline-flex h-5 w-fit items-center gap-1 rounded-sm bg-chip px-1.5 text-[12px] whitespace-nowrap text-body">
      <FormIcon size={12} />
      Filled a form
    </span>
  );
}

/** A company's first letter on a quiet square: each row tells apart at a glance, with no colors added. */
function AccountMark({ size, name }: { size: number; name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-[5px] bg-chip font-semibold text-body"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.48) }}
    >
      {name.charAt(0)}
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
  picked,
  allPicked,
  onPick,
  onPickAll,
  onOpen,
  onWorkflow,
  onAudiences,
}: {
  accounts: Account[];
  picked: Set<string>;
  allPicked: boolean;
  onPick: (domain: string) => void;
  onPickAll: () => void;
  onOpen: (domain: string) => void;
  onWorkflow: () => void;
  onAudiences: () => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox
                on={allPicked}
                label="Pick every row shown"
                onChange={onPickAll}
              />
            </Th>
            <Th>Account</Th>
            <Th>Score</Th>
            <Th>Stage</Th>
            <Th>People</Th>
            <Th>Journey</Th>
            <Th className="text-right">Last seen</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr
              key={a.domain}
              onClick={() => onOpen(a.domain)}
              className="cursor-pointer hover:[&>td]:bg-paper"
            >
              <PickCell
                on={picked.has(a.domain)}
                label={`Pick ${a.name}`}
                onChange={() => onPick(a.domain)}
              />
              <Td className="py-2 whitespace-normal">
                <span className="flex min-w-[200px] items-center gap-2.5">
                  <AccountMark size={20} name={a.name} />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="font-medium break-words text-ink">
                      {a.name}
                    </span>
                    <span className="text-[12.5px] text-faint">{a.domain}</span>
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
              <Td className="whitespace-normal">
                <People a={a} />
              </Td>
              <Td>
                <span
                  className="flex flex-wrap items-center gap-1"
                  title={`${a.touches.length} touches`}
                >
                  {a.touches.slice(-8).map((t) => (
                    <span
                      key={t.id}
                      className={`flex size-5 items-center justify-center ${t.kind === "form" ? "text-ink" : "text-faint opacity-70 grayscale"}`}
                      title={touchText(t)}
                    >
                      <TouchIcon t={t} size={13} />
                    </span>
                  ))}
                  {a.touches.length > 8 ? (
                    <span className="pl-0.5 text-[12px] text-faint tabular-nums">
                      +{a.touches.length - 8}
                    </span>
                  ) : null}
                </span>
              </Td>
              <Td className="text-right whitespace-nowrap text-muted">
                {timeAgo(new Date(a.lastSeen).toISOString())}
              </Td>
              <MenuCell
                label={`${a.name} options`}
                items={[
                  { label: "Open", run: () => onOpen(a.domain) },
                  { label: "Add to workflow", run: onWorkflow },
                  a.people.length
                    ? { label: "Open in Audiences", run: onAudiences }
                    : null,
                ]}
              />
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
  onWorkflow,
  onAudiences,
}: {
  a: Account;
  onClose: () => void;
  onWorkflow: () => void;
  onAudiences: () => void;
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
      width={680}
      onClose={onClose}
      head={
        <SheetHead
          mark={<AccountMark size={28} name={a.name} />}
          name={a.name}
          badge={<StageBadge stage={a.stage} />}
          sub={`${a.domain} · ${a.city}, ${a.country}`}
        />
      }
      actions={
        <>
          {a.people.length ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Users size={13} />}
              onClick={onAudiences}
            >
              Open in Audiences
            </Button>
          ) : null}
          <Button size="sm" onClick={onWorkflow}>
            Add to workflow
          </Button>
        </>
      }
    >
      <Tabs<AccountTab>
        dense
        value={tab}
        onChange={setTab}
        tabs={[
          {
            value: "overview",
            label: "Overview",
            icon: <ListIcon size={13} />,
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
      {tab === "overview" ? (
        <dl className="flex flex-col p-4">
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
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1">
                {a.people.map((p) => (
                  <span key={p.name} className="inline-flex items-center gap-2">
                    <Avatar label={p.name} size={20} />
                    {p.name}
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-faint">No names yet</span>
            )}
          </Prop>
          <Prop icon={<Eye size={15} />} label="Visits">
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
    </Sheet>
  );
}

type AccountTab = "overview" | "score" | "journey" | "people";

/** A table flush with the panel's edges, the way the app's lists sit on their page. */
function FlushTable({
  head,
  children,
}: {
  head: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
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
    return <p className="p-4 text-[13px] text-faint">Nothing counts yet</p>;
  return (
    <FlushTable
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
    </FlushTable>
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
    <FlushTable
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
    </FlushTable>
  );
}

/** The people at the account who gave their name, and what each did. */
function PeopleTable({ a }: { a: Account }) {
  if (!a.people.length)
    return <p className="p-4 text-[13px] text-faint">No names yet</p>;
  return (
    <FlushTable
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
    </FlushTable>
  );
}
