"use client";

// Identity (docs/visitors-plan.md; called Visitors before): the setup steps, then the visits the tag on the team's site sends (227,
// /api/visits/<key>), as two tabs, Visitors and Accounts. The page reads the workspace's visits when it opens and on Refresh;
// nothing moves until a click.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Visit } from "@/lib/visitors/feed";
import { funnyFace, funnyName } from "@/lib/visitors/names";
import {
  cameFrom,
  countryName,
  gap,
  relatedVisits,
  sittingsOf,
} from "@/lib/visitors/story";
import {
  foldPages,
  inShow,
  sourceKey,
  sum,
  tallyOf,
  topCounts,
  upTo,
  visitsByDay,
  type Show,
  type Tally,
} from "@/lib/visitors/summary";
import {
  PLATFORMS,
  ROUTES,
  doneText,
  routesFor,
  tagFor,
  type Platform,
  type Route,
} from "@/lib/visitors/install";
import {
  buildAccounts,
  criteriaOf,
  type Account,
  type Rule,
  type Milestone,
  type Stage,
  type Touch,
} from "@/lib/visitors/accounts";
import { identityPage, type IdentityTab } from "@/lib/nav";
import { useSiteHint } from "../BrandLook";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Building,
  CalendarIcon,
  Check,
  ChevronRight,
  Clock,
  Code,
  Cursor,
  Dollar,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  FormIcon,
  Globe,
  Gauge,
  Grid,
  History,
  HomeIcon,
  Layers,
  ListIcon,
  Mail,
  MailOpen,
  MapPin,
  Megaphone,
  Play,
  Pencil,
  Plus,
  Refresh,
  Radar,
  Search,
  Share,
  Link as LinkIcon,
  Sparkle,
  Signpost,
  Swap,
  Target,
  User,
  Users,
  X,
} from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { Mark } from "../../Logo";
import { NetworkLogo } from "../NetworkLogo";
import * as installApi from "./installApi";
import { FilterSelect, VisitsSummary } from "./VisitsSummary";
import { Meter } from "../Chart";
import { CopyButton } from "../CopyButton";
import { CountryFlag } from "../CountryFlag";
import { Drawing } from "../Drawing";
import { Sheet } from "../Sheet";
import { Choice, WizardFrame, WizardScreen } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { typedHost } from "@/lib/pages/siteWords";
import { ListBar, PickedBar, SearchBox } from "../emails/ListBar";
import { PageLookProvider } from "../Hue";
import { MoreMenu } from "../StatCards";
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Empty,
  IconButton,
  Page,
  Spinner,
  Tabs,
  Td,
  Th,
  ErrorNote,
  errorText,
  timeAgo,
  type ViewProps,
} from "../ui";

/** Repositories listed before a search. */
const REPOS_SHOWN = 8;

/** How long the tech stack check shows, at least, before the builder appears. */
const CHECK_MS = 1200;

type Saved = { site: string; key: string; tagged: boolean };
type StageShow = "all" | Stage;

const keyOf = (ws: string) => `claritia:visitors-setup:${ws}`;
const cleanDomain = (raw: string) =>
  raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0] ?? "";
/** Where a visitor is: "Austin, United States", or just "United States" when the city isn't known. */
const placeOf = (x: { city: string; country: string }) =>
  [x.city, x.country ? countryName(x.country) : ""].filter(Boolean).join(", ");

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
/** Their name once they fill a form, else their company, else two silly words that stay with the visit. */
const nameOf = (v: Visit) =>
  v.contact?.name ?? v.company?.name ?? funnyName(v.id);
/** Where a visit came from, as a label: "Google search", "ChatGPT", "Direct". */
const sourceWords = (v: Visit) => {
  const w = v.source === "Direct" ? "" : cameFrom(v).replace(/^an? /, "");
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "Direct";
};
const firstPage = (v: Visit) =>
  [...v.pages].sort((a, b) => a.at - b.at)[0]?.path ?? "/";

/** A person's initials, a company's logo, and an unknown visitor's face: the emoji of their silly name. */
function VisitorMark({ v, size }: { v: Visit; size: number }) {
  if (v.contact) return <Avatar label={v.contact.name} size={size} />;
  if (!v.company)
    return (
      <span
        aria-hidden="true"
        className="flex shrink-0 items-center justify-center rounded-full bg-paper-deep leading-none select-none"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.66) }}
      >
        {funnyFace(v.id)}
      </span>
    );
  return (
    <CompanyLogo domain={v.company.domain} name={v.company.name} size={size} />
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

/** What kind of page it is, by the first part of its address, so a row of pages reads at a glance. */
const PAGE_ICONS: [RegExp, (p: { size?: number }) => React.ReactNode][] = [
  [/^\/?$/, HomeIcon],
  [/^\/(blog|articles?|news|guides?|resources)(\/|$)/, BookOpen],
  [/^\/(contact|email|newsletter)/, Mail],
  [/^\/(templates?|examples?|gallery)(\/|$)/, Grid],
  [/^\/(platform|product|features?|solutions?|integrations?)(\/|$)/, Layers],
];
const pageIcon = (path: string) =>
  PAGE_ICONS.find(([re]) => re.test(path))?.[1] ?? FileText;

/** A site's own icon, or `children` while it has none. */
function SiteLogo({
  domain,
  size,
  children,
}: {
  domain: string;
  size: number;
  children: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return children;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-[3px]"
      style={{ width: size, height: size }}
    />
  );
}

/** Where a visit came from, as an icon: the network's or the site's own logo where there is one. */
function SourceIcon({
  v,
  size = 14,
}: {
  v: Pick<Visit, "source" | "referrer">;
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
    Social: Share,
    Referral: LinkIcon,
  }[v.source];
  const icon = (
    <Icon
      size={size}
      className={v.source === "AI" ? "text-violet" : "text-muted"}
    />
  );
  const from = v.referrer.replace(/^www\./, "");
  return okDomain(from) ? (
    <SiteLogo key={from} domain={from} size={size}>
      {icon}
    </SiteLogo>
  ) : (
    icon
  );
}

const EMPTY: Saved = { site: "", key: "", tagged: false };
const KEY = /^[0-9a-f]{32}$/;

/** Where the setup got to, kept on this computer so a sign-in elsewhere comes back to the same step. */
function useSaved(wsId: string) {
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      const v = JSON.parse(
        localStorage.getItem(keyOf(wsId)) ?? "{}",
      ) as Partial<Saved>;
      return typeof v.site === "string" &&
        typeof v.key === "string" &&
        KEY.test(v.key)
        ? { site: v.site, key: v.key, tagged: v.tagged === true }
        : EMPTY;
    } catch {
      return EMPTY;
    }
  });
  const save = (next: Saved) => {
    setSaved(next);
    try {
      localStorage.setItem(keyOf(wsId), JSON.stringify(next));
    } catch {
      // Private windows can refuse storage; the setup still works for this visit.
    }
  };
  return [saved, save] as const;
}

/** The page's hue and icon beside its title. */
const LOOK = { hue: "rose" as const, icon: <Radar size={14} /> };

/** A platform name inside a sentence: "your own code", not "Your own code". */
const inText = (p: Platform) =>
  p === "html" ? "custom code" : PLATFORMS[p].label;

export function VisitorsView({ ws, session, navigate, id }: ViewProps) {
  const [saved, save] = useSaved(ws.id);
  const [data, setData] = useState<{
    sites: installApi.Site[];
    visits: Visit[];
    counts: Tally[];
  } | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [adding, setAdding] = useState(false);
  // The tag was found: the visits page opens, even before the first visit lands.
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      setData(await installApi.feed(session, ws.id));
      setLoadErr("");
    } catch (e) {
      setLoadErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }, [session, ws.id]);
  useEffect(() => {
    let gone = false;
    installApi.feed(session, ws.id).then(
      (d) => !gone && setData(d),
      (e) => !gone && setLoadErr(errorText(e)),
    );
    return () => {
      gone = true;
    };
  }, [session, ws.id]);
  const live =
    watching || !!data?.sites.some((x) => x.seen) || !!data?.visits.length;

  if (!data)
    return (
      <PageLookProvider look={LOOK}>
        <Page title="Identity">
          {loadErr ? (
            <div className="flex flex-col items-center gap-3 py-24">
              <p role="alert" className="text-[13px] text-danger">
                {loadErr}
              </p>
              <Button
                icon={<Refresh size={14} />}
                busy={busy}
                onClick={() => void load()}
              >
                Retry
              </Button>
            </div>
          ) : (
            <div className="flex justify-center py-24">
              <Spinner />
            </div>
          )}
        </Page>
      </PageLookProvider>
    );
  return (
    <PageLookProvider look={LOOK}>
      {live && !adding ? (
        <Feed
          view={identityPage(id).tab}
          // A Refresh starts the list again from its newest visits.
          newest={data.visits}
          counts={data.counts}
          loadOlder={(f) => installApi.older(session, ws.id, f)}
          sites={data.sites}
          busy={busy}
          navigate={navigate}
          onRefresh={() => void load()}
          onAddSite={() => {
            save(EMPTY);
            setAdding(true);
          }}
        />
      ) : (
        <Setup
          saved={saved}
          save={save}
          session={session}
          wsId={ws.id}
          navigate={navigate}
          onLeave={adding ? () => setAdding(false) : undefined}
          onLive={() => {
            setWatching(true);
            setAdding(false);
            void load();
          }}
        />
      )}
    </PageLookProvider>
  );
}

// The first screen ------------------------------------------------------------------------------------------------

// The first screen: a wizard, one step per screen (docs/visitors-plan.md Part 3b). Your site, then how the tag goes
// in (Tia adds it, Send to developer, or Copy), then Go live, which opens the visits once the tag is found. Nothing
// moves until a click.

type Screen =
  | "site"
  | "built"
  | "how"
  | "connect"
  | "review"
  | "working"
  | "developer"
  | "copy"
  | "live";
type Method = "tia" | "developer" | "copy";

const WORK_STEP_MS = 700;
const okEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
// The step each screen is, and where the back arrow goes.
const STEPS = 6;
const STEP: Record<Screen, number> = {
  site: 1,
  built: 2,
  how: 3,
  connect: 4,
  developer: 4,
  copy: 4,
  review: 5,
  working: STEPS,
  live: STEPS,
};
const BACK: Record<Screen, Screen | null> = {
  site: null,
  built: "site",
  how: "built",
  connect: "how",
  developer: "how",
  copy: "how",
  review: "connect",
  working: null,
  live: "how",
};

function Setup({
  saved,
  save,
  session,
  wsId,
  navigate,
  onLeave,
  onLive,
}: {
  saved: Saved;
  save: (s: Saved) => void;
  session: ViewProps["session"];
  wsId: string;
  navigate: ViewProps["navigate"];
  /** Back to the visits, while adding another site. */
  onLeave?: () => void;
  onLive: () => void;
}) {
  const hint = useSiteHint();
  // Back from a sign-in on Composio (/api/visitors/install/back): straight to Tia's change.
  const [back] = useState(() => {
    if (typeof window === "undefined") return { route: null, error: "" };
    const q = new URLSearchParams(window.location.search);
    const r =
      (Object.keys(ROUTES) as Route[]).find((k) => k === q.get("connected")) ??
      null;
    const error = q.get("error") ?? "";
    return { route: r, error };
  });
  // The sign-in's ?connected= leaves the address once read, after the first render (never while rendering).
  useEffect(() => {
    if (back.route || back.error)
      window.history.replaceState(null, "", window.location.pathname);
  }, [back]);
  const [screen, setScreen] = useState<Screen>(
    saved.tagged
      ? "live"
      : back.route && saved.site
        ? "review"
        : saved.site
          ? "built"
          : "site",
  );
  const [domain, setDomain] = useState(saved.site);
  const typed = cleanDomain(domain);
  const site = saved.site || typed;
  const [look, setLook] = useState<installApi.Look | null>(null);
  // The site read as it's typed: its icon, name and builder show before Continue.
  const [peek, setPeek] = useState<{
    domain: string;
    look: installApi.Look | null;
    note: string;
  } | null>(null);
  const shown = peek && peek.domain === typed ? peek : null;
  const peeking = screen === "site" && okDomain(typed) && !shown;
  useEffect(() => {
    if (!peeking) return;
    let gone = false;
    const t = setTimeout(() => {
      installApi.look(session, wsId, typed).then(
        (l) => !gone && setPeek({ domain: typed, look: l, note: "" }),
        (e) =>
          !gone && setPeek({ domain: typed, look: null, note: errorText(e) }),
      );
    }, 450);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [peeking, typed, session, wsId]);
  // Picking the site: its logo and name go into the field, then the tech stack check, then the builder.
  const [chosen, setChosen] = useState(false);
  const [checked, setChecked] = useState(false);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (checkTimer.current) clearTimeout(checkTimer.current);
    },
    [],
  );
  const pick = () => {
    if (!okDomain(typed)) return;
    setChosen(true);
    setChecked(false);
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => setChecked(true), CHECK_MS);
  };
  const unpick = () => {
    if (checkTimer.current) clearTimeout(checkTimer.current);
    setChosen(false);
    setChecked(false);
  };
  const checking = chosen && (!checked || !shown);
  const [platform, setPlatform] = useState<Platform | null>(null);
  const built = platform ?? look?.platform ?? "html";
  const gtm = look?.gtm ?? null;
  const routes = routesFor(built, gtm);
  const [method, setMethod] = useState<Method | null>(null);
  const picked: Method = method ?? (routes.length ? "tia" : "developer");
  const [routePick, setRoutePick] = useState<Route | null>(back.route);
  const route: Route | null =
    routePick && routes.includes(routePick) ? routePick : (routes[0] ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(back.error);
  const [plan, setPlan] = useState<installApi.Plan | null>(null);
  const [repo, setRepo] = useState<string | null>(null);
  const [repoQuery, setRepoQuery] = useState("");
  const [result, setResult] = useState<installApi.Done | null>(null);
  const [done, setDone] = useState(0);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [checkNote, setCheckNote] = useState("");
  const label = route ? ROUTES[route].label : "";
  const planSteps =
    plan?.kind === "change"
      ? [`Connected to ${label}`, ...plan.steps.map(doneText)]
      : route
        ? ROUTES[route].steps
        : [];
  const steps = route
    ? [
        ...planSteps,
        ...(route === "github" || route === "gtm"
          ? []
          : [`Found the tag on ${site}`]),
      ]
    : [];
  const finished = screen === "working" && done >= steps.length;
  const connected = !!route && !!look?.connected[route];
  const viaApps = route === "shopify" || route === "wordpress";

  const attempt = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setErr("");
    try {
      return await fn();
    } catch (e) {
      setErr(errorText(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const readSite = async (d: string) => {
    setBusy(true);
    try {
      const l = await installApi.look(session, wsId, d);
      setLook(l);
      return l;
    } catch {
      setLook(null);
      return null;
    } finally {
      setBusy(false);
    }
  };

  // Tia looks before she changes anything: the plan, each time the review opens or the repository changes.
  const loadPlan = (r: Route, pick: string | null) => {
    setPlan(null);
    void attempt(() => installApi.plan(session, wsId, r, site, pick)).then(
      (p) => p && setPlan(p),
    );
  };
  const openReview = (pick: string | null = repo) => {
    setErr("");
    setScreen("review");
    if (route) loadPlan(route, pick);
  };

  // After a sign-in the page has reloaded: read the site again, then Tia's plan.
  const readBack = useRef(false);
  useEffect(() => {
    if (readBack.current || !back.route || !saved.site) return;
    readBack.current = true;
    const r = back.route;
    void readSite(saved.site).then((l) => {
      if (l) loadPlan(r, null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tia's steps tick off one by one after Add it; the last waits for the server when the change is real.
  useEffect(() => {
    if (screen !== "working" || done >= steps.length) return;
    if (!result && done >= steps.length - 1) return;
    const t = setTimeout(() => setDone((d) => d + 1), WORK_STEP_MS);
    return () => clearTimeout(t);
  }, [screen, done, steps.length, result]);

  const goLive = () => {
    save({ ...saved, tagged: true });
    setCheckNote("");
    setScreen("live");
  };

  const startRun = () => {
    setDone(0);
    setResult(null);
    setErr("");
    setScreen("working");
    if (!route) return;
    void installApi
      .run(session, wsId, route, site, repo)
      .then(setResult)
      .catch((e) => {
        setErr(errorText(e));
        setScreen("review");
      });
  };

  const connectNow = async () => {
    if (!route) return;
    if (connected) {
      openReview();
      return;
    }
    if (viaApps) {
      navigate("apps");
      return;
    }
    const url = await attempt(() => installApi.connect(session, wsId, route));
    if (url) window.location.assign(url);
  };

  const errLine = err ? (
    <p role="alert" className="mt-4 text-[13px] text-danger">
      {err}
    </p>
  ) : null;

  let body: React.ReactNode;
  if (screen === "site")
    body = (
      <WizardScreen
        title="Enter your website"
        sub="View visits in real time and identify the companies behind them."
        foot={
          <>
            <Button
              type="submit"
              form="visitors-site"
              icon={<ArrowRight size={14} />}
              busy={busy}
              disabled={!chosen || checking}
            >
              Continue
            </Button>
          </>
        }
      >
        <form
          id="visitors-site"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!chosen) {
              pick();
              return;
            }
            if (checking || busy) return;
            const k = await attempt(() =>
              installApi.siteKey(session, wsId, typed),
            );
            if (!k) return;
            save({ site: typed, key: k, tagged: false });
            setPlatform(null);
            setMethod(null);
            const l = shown?.look ?? null;
            setLook(l);
            if (l?.found) onLive();
            else setScreen("built");
          }}
          className="flex h-12 items-center gap-3 rounded-lg bg-card px-3.5 shadow-input focus-within:shadow-input-hover"
        >
          {chosen ? (
            <>
              <SiteIcon
                key={shown?.look?.icon ?? ""}
                src={shown?.look?.icon ?? ""}
                size={28}
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span className="text-[14px] font-medium break-words text-ink">
                  {shown?.look?.name || typed}
                </span>
                {shown?.look?.name ? (
                  <span className="text-[13px] [overflow-wrap:anywhere] text-muted">
                    {typed}
                  </span>
                ) : null}
              </span>
              <IconButton label="Change website" onClick={unpick}>
                <X size={14} />
              </IconButton>
            </>
          ) : (
            <>
              <Globe size={16} className="shrink-0 text-faint" />
              <input
                autoFocus
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder={hint("acme.com")}
                aria-label="Site address"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
              />
            </>
          )}
        </form>
        {!chosen && okDomain(typed) ? (
          <button
            type="button"
            onClick={pick}
            className="anim-rise-sm mt-3 flex w-full items-center gap-3 rounded-xl bg-card px-3.5 py-3 text-left shadow-rest hover:bg-paper focus-visible:shadow-focus"
          >
            <SiteIcon
              key={shown?.look?.icon ?? ""}
              src={shown?.look?.icon ?? ""}
              size={36}
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[14px] font-medium break-words text-ink">
                {shown?.look?.name || typed}
              </span>
              {shown?.look?.name ? (
                <span className="text-[13px] [overflow-wrap:anywhere] text-muted">
                  {typed}
                </span>
              ) : null}
            </span>
            {peeking ? (
              <Spinner size={16} className="text-faint" />
            ) : (
              <ArrowRight size={15} className="shrink-0 text-faint" />
            )}
          </button>
        ) : null}
        {chosen ? (
          <div
            aria-live="polite"
            className="anim-rise-sm mt-3 flex min-h-12 items-center gap-3 rounded-xl bg-paper px-4 py-3 text-[14px]"
          >
            {checking ? (
              <>
                <Spinner size={16} className="text-faint" />
                <span className="text-muted">Checking tech stack…</span>
              </>
            ) : shown?.look ? (
              <>
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-card shadow-chip">
                  <BuilderLogo p={shown.look.platform} size={14} />
                </span>
                <span className="text-ink">
                  Built with{" "}
                  <span className="font-semibold">
                    {PLATFORMS[shown.look.platform].label}
                  </span>
                </span>
                <Check size={15} className="ml-auto shrink-0 text-ink" />
              </>
            ) : (
              <span className="text-muted">
                {shown?.note || "You'll select the platform in the next step."}
              </span>
            )}
          </div>
        ) : null}
      </WizardScreen>
    );
  else if (screen === "built")
    body = (
      <WizardScreen
        title={`Choose the platform for ${site}`}
        sub={look ? "Detected from your tech stack." : undefined}
        foot={
          <Button
            icon={<ArrowRight size={14} />}
            onClick={() => setScreen("how")}
          >
            Continue
          </Button>
        }
      >
        <div
          role="radiogroup"
          aria-label="Built with"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          {(Object.keys(PLATFORMS) as Platform[]).map((p) => (
            <Tile
              key={p}
              on={built === p}
              onPick={() => {
                setPlatform(p);
                setMethod(null);
                setRoutePick(null);
              }}
              icon={<BuilderLogo p={p} size={22} />}
              title={PLATFORMS[p].label}
              tag={look && p === look.platform ? "Detected" : undefined}
            />
          ))}
        </div>
      </WizardScreen>
    );
  else if (screen === "how")
    body = (
      <WizardScreen
        title="Choose an installation method"
        foot={
          <Button
            icon={<ArrowRight size={14} />}
            onClick={() => {
              setErr("");
              setScreen(
                picked === "tia"
                  ? "connect"
                  : picked === "developer"
                    ? "developer"
                    : "copy",
              );
            }}
          >
            Continue
          </Button>
        }
      >
        <div
          role="radiogroup"
          aria-label="Operator"
          className="flex flex-col gap-2.5"
        >
          <Choice
            on={picked === "tia"}
            disabled={!route}
            onPick={() => setMethod("tia")}
            icon={<AiMark size={18} />}
            title="Install with Tia"
            tag={route ? "Recommended" : undefined}
            sub={
              route
                ? `Via ${ROUTES[route].label}. You review the change first.`
                : `Not available for ${built === "html" ? "these" : PLATFORMS[built].label} sites yet.`
            }
            end={
              route ? <NetworkLogo id={ROUTES[route].logo} size={22} /> : null
            }
          />
          <Choice
            on={picked === "developer"}
            onPick={() => setMethod("developer")}
            icon={<Mail size={18} />}
            title="Send to a developer"
            sub="An email with the tag and installation instructions."
          />
          <Choice
            on={picked === "copy"}
            onPick={() => setMethod("copy")}
            icon={<Code size={18} />}
            title="Install manually"
            sub="Copy one line of code into your site's head section."
          />
        </div>
      </WizardScreen>
    );
  else if (screen === "connect" && route)
    body = (
      <WizardScreen
        art={
          <span className="flex items-center gap-3">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-card shadow-rest">
              <Mark size={30} />
            </span>
            <span className="flex items-center gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={`size-1 rounded-full ${connected ? "bg-ink" : "bg-line-strong"}`}
                />
              ))}
            </span>
            <span className="flex size-14 items-center justify-center rounded-2xl bg-card shadow-rest">
              <NetworkLogo id={ROUTES[route].logo} size={30} />
            </span>
          </span>
        }
        title={connected ? `${label} is connected` : `Connect ${label}`}
        sub={
          viaApps && !connected
            ? `Connect ${label} in Apps, then return here.`
            : ROUTES[route].promise
        }
        foot={
          <Button
            busy={busy}
            icon={
              viaApps && !connected ? (
                <ArrowUpRight size={14} />
              ) : connected ? (
                <ArrowRight size={14} />
              ) : (
                <NetworkLogo id={ROUTES[route].logo} size={16} />
              )
            }
            onClick={() => void connectNow()}
          >
            {viaApps && !connected
              ? "Open Apps"
              : connected
                ? "Continue"
                : `Connect ${label}`}
          </Button>
        }
      >
        {routes.length > 1 ? (
          <div className="flex justify-center">
            {routes
              .filter((r) => r !== route)
              .map((r) => (
                <Button
                  key={r}
                  size="sm"
                  variant="plain"
                  icon={<NetworkLogo id={ROUTES[r].logo} size={14} />}
                  onClick={() => setRoutePick(r)}
                >
                  Use {ROUTES[r].label} instead
                </Button>
              ))}
          </div>
        ) : null}
        {errLine}
      </WizardScreen>
    );
  else if (screen === "review" && route) {
    const waiting = !plan;
    const shown = plan;
    body = (
      <WizardScreen
        art={<AiAvatar size={48} working={waiting && !err} />}
        title={
          waiting
            ? "Tia is reviewing your site"
            : shown?.kind === "pick"
              ? "Choose your site's repository"
              : shown?.kind === "already"
                ? "Tag already installed"
                : shown?.kind === "missing"
                  ? "Tia couldn't install the tag"
                  : "Proposed change"
        }
        sub={
          waiting
            ? `In ${label}.`
            : shown?.kind === "change" || shown?.kind === "already"
              ? shown.target
              : shown?.kind === "missing"
                ? shown.message
                : shown?.kind === "pick"
                  ? "Tia adds the tag in a pull request there."
                  : site
        }
        foot={
          shown?.kind === "already" ? (
            <Button icon={<ArrowRight size={14} />} onClick={goLive}>
              Continue
            </Button>
          ) : shown?.kind === "missing" ? (
            <Button
              icon={<Mail size={14} />}
              onClick={() => setScreen("developer")}
            >
              Send to developer
            </Button>
          ) : waiting || shown?.kind === "pick" ? null : (
            <Button icon={<AiMark size={14} />} onClick={startRun}>
              Install tag
            </Button>
          )
        }
      >
        {shown?.kind === "pick" ? (
          <div
            role="radiogroup"
            aria-label="Repository"
            className="flex flex-col gap-2"
          >
            {shown.repos.length === 0 ? (
              <p className="text-center text-[13px] text-muted">
                No accessible repositories in this GitHub account.
              </p>
            ) : (
              <>
                {shown.repos.length > REPOS_SHOWN ? (
                  <label className="mb-1 flex h-10 items-center gap-2.5 rounded-lg bg-card px-3.5 shadow-input">
                    <Search size={15} className="shrink-0 text-faint" />
                    <input
                      value={repoQuery}
                      onChange={(e) => setRepoQuery(e.target.value)}
                      placeholder={`Search ${shown.repos.length} repositories`}
                      aria-label="Search repositories"
                      className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
                    />
                  </label>
                ) : null}
                {(() => {
                  const q = repoQuery.trim().toLowerCase();
                  const list = q
                    ? shown.repos.filter((r) => r.toLowerCase().includes(q))
                    : shown.repos.slice(0, REPOS_SHOWN);
                  if (!list.length)
                    return (
                      <p className="py-3 text-center text-[13px] text-muted">
                        No repository named {repoQuery.trim()}
                      </p>
                    );
                  return list.slice(0, 50).map((r) => (
                    <Choice
                      key={r}
                      on={repo === r}
                      onPick={() => {
                        setRepo(r);
                        loadPlan(route, r);
                      }}
                      icon={<NetworkLogo id="github" size={18} />}
                      title={r}
                      tag={
                        shown.matched.includes(r)
                          ? `Matches ${site}`
                          : undefined
                      }
                      sub="GitHub"
                    />
                  ));
                })()}
              </>
            )}
          </div>
        ) : shown?.kind === "already" ||
          shown?.kind === "missing" ||
          waiting ? null : (
          <div className="overflow-hidden rounded-xl bg-card shadow-rest">
            <ol className="flex flex-col">
              {(shown?.kind === "change"
                ? shown.steps
                : ROUTES[route].plan
              ).map((p, n) => (
                <li
                  key={p}
                  className="flex items-center gap-3 border-b border-line-light px-4 py-3 last:border-b-0"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-chip text-[12px] font-medium text-body">
                    {n + 1}
                  </span>
                  <span className="text-[14px] text-text">{p}</span>
                </li>
              ))}
            </ol>
            {route === "github" ? (
              <div className="border-t border-line-light bg-paper">
                <div className="flex items-center gap-2 px-4 pt-3 text-[12px] text-muted">
                  <FileText size={13} />
                  {shown?.kind === "change" && shown.file
                    ? shown.file.path
                    : "app/layout.tsx"}
                  <span className="ml-auto text-[12px] text-faint">+1</span>
                </div>
                <pre className="px-4 pt-2 pb-3 font-sans text-[13px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  <span className="text-faint">{"<head>\n"}</span>
                  <span className="block rounded-sm bg-chip px-1.5 text-ink">
                    {`+ ${tagFor(saved.key)}`}
                  </span>
                  <span className="text-faint">{"</head>"}</span>
                </pre>
              </div>
            ) : null}
          </div>
        )}
        {errLine}
      </WizardScreen>
    );
  } else if (screen === "working" && route)
    body = (
      <WizardScreen
        art={
          finished ? (
            <span className="anim-pop flex size-12 items-center justify-center rounded-full bg-ink text-on-brand">
              <Check size={22} />
            </span>
          ) : (
            <AiAvatar size={48} working />
          )
        }
        title={
          !finished
            ? "Tia is installing the tag"
            : route === "github"
              ? "Your pull request is ready"
              : route === "gtm"
                ? "Published in Tag Manager"
                : "The tag is installed"
        }
        sub={
          !finished
            ? "This may take a few seconds."
            : route === "github"
              ? `${result?.label ?? site}. Merge it to activate the tag.`
              : route === "gtm"
                ? "The first recorded visit confirms the installation."
                : `Found on ${site}.`
        }
        foot={
          finished ? (
            <>
              <Button
                icon={
                  route === "github" ? (
                    <Check size={14} />
                  ) : (
                    <ArrowRight size={14} />
                  )
                }
                onClick={goLive}
              >
                {route === "github" ? "Pull request merged" : "Continue"}
              </Button>
              {result?.link ? (
                <a
                  href={result.link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline hover:bg-paper"
                >
                  <ExternalLink size={14} />
                  Open pull request
                </a>
              ) : null}
            </>
          ) : null
        }
      >
        <ol
          className="overflow-hidden rounded-xl bg-card shadow-rest"
          aria-live="polite"
        >
          {steps.map((s, n) => (
            <li
              key={s}
              className={`flex items-center gap-3 border-b border-line-light px-4 py-3 text-[14px] last:border-b-0 ${n < done ? "text-text" : n === done ? "text-ink" : "text-faint"}`}
            >
              <span className="flex size-5 shrink-0 items-center justify-center">
                {n < done ? (
                  <span className="anim-pop flex size-5 items-center justify-center rounded-full bg-ink text-on-brand">
                    <Check size={12} />
                  </span>
                ) : n === done ? (
                  <AiMark size={16} working />
                ) : (
                  <span className="size-4 rounded-full shadow-outline" />
                )}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </WizardScreen>
    );
  else if (screen === "developer")
    body = (
      <WizardScreen
        art={
          <WizardIcon>
            <Mail size={22} />
          </WizardIcon>
        }
        title={sentTo ? "Sent" : "Send to a developer"}
        sub={
          sentTo
            ? `${sentTo} has the tag and the steps for ${inText(built)}.`
            : `They receive the tag and installation instructions for ${inText(built)}.`
        }
        foot={
          sentTo ? (
            <Button icon={<ArrowRight size={14} />} onClick={goLive}>
              Continue
            </Button>
          ) : (
            <Button
              type="submit"
              form="visitors-dev"
              busy={busy}
              disabled={!okEmail(email)}
            >
              Send
            </Button>
          )
        }
      >
        {sentTo ? null : (
          <form
            id="visitors-dev"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!okEmail(email) || busy) return;
              const to = email.trim();
              const r = await attempt(() =>
                installApi.toDeveloper(session, wsId, site, to, built),
              );
              if (r) setSentTo(to);
            }}
            className="flex h-11 items-center gap-2.5 rounded-lg bg-card px-3.5 shadow-input focus-within:shadow-input-hover"
          >
            <User size={16} className="shrink-0 text-faint" />
            <input
              autoFocus
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={hint("dev@acme.com")}
              aria-label="Developer's email"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
            />
          </form>
        )}
        {errLine}
      </WizardScreen>
    );
  else if (screen === "copy")
    body = (
      <WizardScreen
        art={
          <WizardIcon>
            <BuilderLogo p={built} size={26} />
          </WizardIcon>
        }
        title="Install the tag"
        sub={PLATFORMS[built].where}
        foot={
          <Button icon={<Check size={14} />} onClick={goLive}>
            Tag installed
          </Button>
        }
      >
        <div className="overflow-hidden rounded-xl bg-card shadow-rest">
          <div className="flex items-center gap-2 border-b border-line-light px-4 py-2">
            <Code size={13} className="text-faint" />
            <span className="text-[12px] text-muted">Tag</span>
            <span className="ml-auto">
              <CopyButton text={tagFor(saved.key)} label="Copy" />
            </span>
          </div>
          <pre className="px-4 py-3 font-sans text-[13px] leading-6 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
            {tagFor(saved.key)}
          </pre>
        </div>
      </WizardScreen>
    );
  else
    body = (
      <div className="anim-rise-sm grid items-center gap-8 overflow-hidden rounded-2xl bg-paper px-8 py-10 shadow-rest sm:grid-cols-[1fr_auto] sm:px-12 sm:py-14">
        <div className="flex min-w-0 flex-col items-start">
          <span className="flex items-center gap-2 rounded-sm bg-card px-2.5 py-1 text-[13px] font-medium text-ink shadow-chip">
            <Beacon live={!!look?.found} />
            {site}
          </span>
          <h2 className="mt-5 text-[28px] leading-9 font-semibold tracking-[-0.025em] text-ink">
            {look?.found ? "Tracking is active" : "Setup in progress"}
          </h2>
          <p className="mt-2 max-w-sm text-[14px] leading-6 text-muted">
            {checkNote ||
              (look?.found
                ? "The tag is installed. Visits appear here in real time."
                : `Open ${site} to record the first visit.`)}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            {!look?.found ? (
              <Button
                busy={busy}
                icon={<Search size={14} />}
                onClick={async () => {
                  const found = await attempt(() =>
                    installApi.check(session, wsId, site),
                  );
                  if (found) onLive();
                  else if (found === false)
                    setCheckNote(`The tag isn't installed on ${site} yet.`);
                }}
              >
                Check now
              </Button>
            ) : null}
            <a
              href={`https://${site}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline hover:bg-hover"
            >
              <ExternalLink size={14} />
              Open {site}
            </a>
            <Button
              variant="ghost"
              icon={<Pencil size={14} />}
              onClick={() => {
                save({ ...saved, tagged: false });
                setDomain(site);
                setChosen(false);
                setCheckNote("");
                setErr("");
                setScreen("site");
              }}
            >
              Change website
            </Button>
          </div>
          {errLine}
        </div>
        <div className="hidden justify-center sm:flex">
          <Drawing kind="visitors" />
        </div>
      </div>
    );

  const backTo = BACK[screen];
  const goBack = () => {
    setErr("");
    setCheckNote("");
    if (screen === "live") {
      save({ ...saved, tagged: false });
      if (!look) void readSite(site);
    }
    if (backTo) setScreen(backTo);
  };
  if (screen === "live")
    return (
      <section className="flex h-full flex-col items-center overflow-y-auto px-6 pt-6 pb-16">
        <div className="w-full max-w-[760px]">
          <div className="h-8">
            <button type="button" aria-label="Back" onClick={goBack} className="flex size-8 items-center justify-center rounded-full text-body transition-colors duration-[var(--duration-quick)] hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
              <ArrowLeft size={16} />
            </button>
          </div>
          <div className="mt-2 w-full">{body}</div>
        </div>
      </section>
    );
  const address = screen === "site" ? typedHost(domain) : site;
  return (
    <WizardFrame
      name="Set up Identity"
      about={screen === "site" ? undefined : look?.name || site}
      step={STEP[screen]}
      of={STEPS}
      onBack={backTo ? goBack : onLeave}
      stepKey={screen}
      stage={<BrowserPicture url={address || "yoursite.com"} blank={!address} icon={look?.icon ? <SiteIcon key={look.icon} src={look.icon} size={20} /> : undefined} title={look?.name} />}
    >
      {body}
    </WizardFrame>
  );
}

function WizardIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-14 items-center justify-center rounded-2xl bg-card text-ink shadow-rest">
      {children}
    </span>
  );
}

function BuilderLogo({ p, size }: { p: Platform; size: number }) {
  return PLATFORMS[p].logo ? (
    <NetworkLogo id={PLATFORMS[p].logo} size={size} />
  ) : (
    <Code size={Math.round(size * 0.8)} />
  );
}

/** The site's own icon, from its home page; a globe when it has none or it won't load. */
function SiteIcon({ src, size }: { src: string; size: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card text-faint shadow-chip"
      style={{ width: size, height: size }}
    >
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={Math.round(size * 0.66)}
          height={Math.round(size * 0.66)}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="object-contain"
        />
      ) : (
        <Globe size={Math.round(size * 0.45)} />
      )}
    </span>
  );
}

/** A builder in the grid: its logo, its name, a check when picked. */
function Tile({
  on,
  onPick,
  icon,
  title,
  tag,
}: {
  on: boolean;
  onPick: () => void;
  icon: React.ReactNode;
  title: string;
  tag?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-[box-shadow,background-color] duration-[var(--duration-quick)] ${on ? "bg-paper shadow-focus" : "bg-card shadow-rest hover:shadow-hover"}`}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-card text-ink shadow-chip">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[14px] font-medium text-ink">{title}</span>
        {tag ? <Badge>{tag}</Badge> : null}
      </span>
      <span
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-full ${on ? "bg-ink text-on-brand" : "shadow-outline"}`}
        aria-hidden="true"
      >
        {on ? <Check size={11} /> : null}
      </span>
    </button>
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

// The feed --------------------------------------------------------------------------------------------------------

function Feed({
  view,
  newest,
  counts,
  loadOlder,
  sites,
  busy,
  navigate,
  onRefresh,
  onAddSite,
}: {
  view: IdentityTab;
  newest: Visit[];
  counts: Tally[];
  loadOlder: (f: { before: number; show: Show; country: string; source: string }) => Promise<Visit[]>;
  sites: installApi.Site[];
  busy: boolean;
  navigate: ViewProps["navigate"];
  onRefresh: () => void;
  onAddSite: () => void;
}) {
  const [show, setShow] = useState<Show>("all");
  const [stage, setStage] = useState<StageShow>("all");
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [source, setSource] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [openDomain, setOpenDomain] = useState<string | null>(null);
  // Older visits Show more brought, and how far back each filter is loaded (0: all of it).
  const [older, setOlder] = useState<{ from: Visit[]; visits: Visit[]; edges: Record<string, number> }>({ from: newest, visits: [], edges: {} });
  if (older.from !== newest) setOlder({ from: newest, visits: [], edges: {} });
  const visits = useMemo(() => {
    const have = new Set(newest.map((v) => v.id));
    return [...newest, ...older.visits.filter((v) => !have.has(v.id))].sort((a, b) => b.last - a.last);
  }, [newest, older.visits]);
  const [limit, setLimit] = useState(ROWS);
  const [loading, setLoading] = useState(false);
  const [moreErr, setMoreErr] = useState("");
  // Visits on screen when the page opened don't slide in; ones a Refresh brings do.
  const [firstKeys] = useState<Set<string>>(() => new Set(newest.map(rowKey)));
  // Today, for the days chart: when the page opened, or the newest visit when that's later (a page left open overnight).
  const [opened] = useState(() => Date.now());
  const openedAt = visits.reduce((m, v) => Math.max(m, v.at), opened);
  const live = sites.some((x) => x.seen);
  const site = sites.map((x) => x.domain).join(", ");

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
  const inCountry = (t: Tally) => !country || t.country === country;
  const inSource = (t: Tally) => !source || t.source === source;
  const picks = (t: Tally) => inShow(show, t) && inCountry(t) && inSource(t);
  const searched = visits.filter(
    (v) =>
      fits(
        nameOf(v),
        v.company?.domain,
        v.contact?.email,
        v.city,
        v.country ? countryName(v.country) : "",
        v.referrer,
        v.source,
        ...v.pages.map((p) => pageName(p.path)),
      ),
  );
  // Every number counts all the visits; a search counts what it found in the loaded ones.
  const all = term ? searched.map(tallyOf) : counts;
  const found = all.filter((t) => inShow(show, t));
  const filter = `${show}|${country}|${source}`;
  const edge = older.edges[filter] ?? newest[installApi.NEWEST - 1]?.last ?? 0;
  const part = upTo(
    visits.filter((v) => picks(tallyOf(v))),
    sum(counts.filter(picks)),
    edge,
  );
  const matches = term ? searched.filter((v) => picks(tallyOf(v))) : part.rows;
  const visitRows = matches.slice(0, limit);
  const showMore = async () => {
    setLimit(limit + ROWS);
    if (matches.length > limit || !part.older) return;
    setLoading(true);
    setMoreErr("");
    try {
      const got = await loadOlder({ before: edge, show, country, source });
      setOlder((o) =>
        o.from !== newest
          ? o
          : {
              ...o,
              visits: [...o.visits, ...got],
              edges: { ...o.edges, [filter]: got.length < installApi.PAGE ? 0 : got.at(-1)!.last },
            },
      );
    } catch (e) {
      setMoreErr(errorText(e));
    } finally {
      setLoading(false);
    }
  };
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
  // The tab is in the address, so Back and a shared link open the same one. A new tab starts with nothing picked.
  const [was, setWas] = useState(view);
  if (was !== view) {
    setWas(view);
    setPicked(new Set());
    setQ("");
    setOpenId(null);
    setOpenDomain(null);
  }
  const clear = () => {
    setQ("");
    setShow("all");
    setStage("all");
    setCountry("");
    setSource("");
  };
  const toWorkflow = () => navigate("emails", "automations");
  const toAudiences = () => navigate("emails", "audiences");

  const head = {
    title: "Identity",
    actions: (
      <>
        <IconButton label="Add a domain" onClick={onAddSite}>
          <Plus size={14} />
        </IconButton>
        <IconButton label="Refresh" onClick={onRefresh} disabled={busy}>
          <Refresh size={14} />
        </IconButton>
      </>
    ),
  };
  if (!visits.length)
    return (
      <Page {...head}>
        <Listening site={site} />
      </Page>
    );

  const shown = view === "accounts" ? accountRows.length : visitRows.length;

  return (
    <Page {...head} flush>
      <div className="flex min-h-full flex-col">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 border-b border-line pr-4 pl-1.5 md:pl-3.5">
          <Tabs<IdentityTab>
            bare
            value={view}
            onChange={(t) =>
              navigate("identity", t === "accounts" ? "accounts" : "")
            }
            tabs={[
              { value: "visitors", label: "Visitors", count: sum(counts) },
              { value: "accounts", label: "Accounts", count: accounts.length },
            ]}
          />
          <span className="ml-auto hidden min-w-0 items-center gap-2 text-[13px] text-muted sm:flex">
            <Beacon live={live} />
            <span className="min-w-0 break-words">{site}</span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          {picked.size ? (
            <PickedBar count={picked.size} onClear={() => setPicked(new Set())}>
              <Button size="sm" variant="ghost" onClick={toWorkflow}>
                Add to workflow
              </Button>
            </PickedBar>
          ) : (
            <ListBar>
              {view === "accounts" ? (
                <FilterSelect<StageShow>
                  label="Stage"
                  all={{
                    value: "all",
                    label: "All accounts",
                    count: accounts.length,
                  }}
                  value={stage}
                  onChange={(x) => (setStage(x), setPicked(new Set()))}
                  rows={STAGES.map((x) => ({
                    value: x,
                    label: x,
                    count: countStage(x),
                  }))}
                />
              ) : (
                <>
                  <FilterSelect<Show>
                    label="Visitors"
                    all={{
                      value: "all",
                      label: "All visitors",
                      count: sum(counts),
                    }}
                    value={show}
                    onChange={(x) => (setShow(x), setPicked(new Set()))}
                    rows={SHOWS.map(([value, label]) => ({
                      value,
                      label,
                      count: sum(counts.filter((t) => inShow(value, t))),
                    }))}
                  />
                  <FilterSelect
                    label="Country"
                    all={{ value: "", label: "All countries" }}
                    value={country}
                    onChange={(x) => (setCountry(x), setPicked(new Set()))}
                    rows={topCounts(
                      found.filter(inSource).map((t) => ({ key: t.country, n: t.n })),
                      country,
                      Infinity,
                    ).map((c) => ({
                      value: c.key,
                      label: countryName(c.key),
                      count: c.n,
                      icon: <CountryFlag code={c.key} />,
                    }))}
                  />
                  <FilterSelect
                    label="Source"
                    all={{ value: "", label: "All sources" }}
                    value={source}
                    onChange={(x) => (setSource(x), setPicked(new Set()))}
                    rows={topCounts(
                      found.filter(inCountry).map((t) => ({ key: t.source, n: t.n })),
                      source,
                      Infinity,
                    ).map((c) => {
                      const v = visits.find((x) => sourceKey(x) === c.key);
                      return {
                        value: c.key,
                        label: c.key,
                        count: c.n,
                        icon: v ? <SourceIcon v={v} /> : null,
                      };
                    })}
                  />
                </>
              )}
              {(view === "accounts" ? stage !== "all" : show !== "all" || country || source) ? (
                <Button size="sm" variant="plain" className="-my-px" onClick={clear}>
                  Clear filters
                </Button>
              ) : null}
              <span className="flex-1" />
              <SearchBox
                value={q}
                onChange={setQ}
                placeholder={
                  view === "accounts" ? "Search accounts" : "Search visitors"
                }
              />
            </ListBar>
          )}
          {view === "visitors" ? (
            <VisitsSummary days={visitsByDay(all.filter(picks), openedAt)} />
          ) : null}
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
              {term ? `No results for “${q.trim()}”.` : "No items yet."}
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
          {view === "visitors" && (matches.length > limit || part.older) ? (
            <div className="flex flex-col items-center gap-2 p-4">
              <ErrorNote message={moreErr} />
              <Button variant="ghost" busy={loading} onClick={() => void showMore()}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {open ? (
        <VisitSheet
          key={rowKey(open)}
          v={open}
          visits={visits}
          onOpen={setOpenId}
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

/** Rows the visits table adds at a time. */
const ROWS = 200;
const STAGES: Stage[] = ["High intent", "Engaged", "Aware"];
const SHOWS: [Show, string][] = [
  ["forms", "Submitted a form"],
  ["companies", "With a company"],
  ["ai", "From AI"],
  ["unknown", "Unknown"],
];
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
  visits: Visit[];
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
      <table className="w-full min-w-[860px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox
                on={allPicked}
                label="Select all rows"
                onChange={onPickAll}
              />
            </Th>
            <Th>Visitor</Th>
            <Th>Pages</Th>
            <Th className="text-right">Active</Th>
            <Th>Source</Th>
            <Th className="text-right">Date</Th>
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
                label={`Select ${nameOf(v)}`}
                onChange={() => onPick(v.id)}
              />
              <Td className="py-2 whitespace-normal">
                <span className="flex min-w-[200px] items-center gap-2.5">
                  <VisitorMark v={v} size={24} />
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      className={`font-medium break-words ${v.company ? "text-ink" : "text-muted"}`}
                    >
                      {nameOf(v)}
                    </span>
                    <CountryFlag code={v.country} place={placeOf(v)} />
                    {v.contact ? (
                      <span className="text-[13px] text-faint">
                        {[v.contact.title, v.company?.name]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    ) : null}
                    {v.contact ? <FormTag /> : null}
                  </span>
                </span>
              </Td>
              <Td className="max-w-[360px] py-2 whitespace-normal">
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

/**
 * Pages as names with their icon and arrows between; the ones that show buying get a target and full ink. The same page
 * again reads "×3", and a long visit ends in how many more there are, with every page on hover and in the visit's panel.
 */
function PagePath({ paths, size = 12.5 }: { paths: string[]; size?: number }) {
  const { shown, more } = foldPages(paths, isIntent);
  return (
    <span
      className="flex flex-wrap items-center gap-x-1 gap-y-1"
      style={{ fontSize: size }}
      title={paths.map(pageName).join(", ")}
    >
      {shown.map((p, i) => {
        const buying = isIntent(p.path);
        const Icon = buying ? Target : pageIcon(p.path);
        return (
          <span key={`${p.path}${i}`} className="inline-flex items-center gap-1">
            {i ? (
              <ChevronRight size={12} className="shrink-0 text-faint" />
            ) : null}
            <span
              className={`inline-flex items-center gap-1.5 ${buying ? "font-medium text-ink" : "text-muted"}`}
            >
              <span
                aria-hidden="true"
                className={`flex shrink-0 ${buying ? "" : "text-faint"}`}
              >
                <Icon size={13} />
              </span>
              {pageName(p.path)}
              {p.times > 1 ? (
                <span className="text-faint tabular-nums">{`×${p.times}`}</span>
              ) : null}
            </span>
          </span>
        );
      })}
      {more ? (
        <span className="ml-1 rounded-sm bg-chip px-1.5 text-[12px] text-body tabular-nums">{`+${more}`}</span>
      ) : null}
    </span>
  );
}

/** Pages that say a visitor is weighing a purchase: the ones a follow-up should start from. */
const INTENT = /^\/(pricing|demo|compare)(\/|$)/;
const isIntent = (path: string) => INTENT.test(path);

const rowKey = (v: Visit) => `${v.id}-${v.contact ? "named" : "anon"}`;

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
      <p className="flex items-center gap-2 text-[13px] text-muted">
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
          <span className="text-[13px] break-words text-muted">{sub}</span>
        ) : null}
      </div>
    </div>
  );
}

function VisitSheet({
  v,
  visits,
  account,
  onOpen,
  onAccount,
  onClose,
  onWorkflow,
  onAudiences,
}: {
  v: Visit;
  visits: Visit[];
  account?: Account;
  onOpen: (id: string) => void;
  onAccount: (domain: string) => void;
  onClose: () => void;
  onWorkflow: () => void;
  onAudiences: () => void;
}) {
  const related = relatedVisits(v, visits);
  const now = visits.reduce((m, x) => Math.max(m, x.last), v.last);
  const sittings = sittingsOf(v.pages);
  return (
    <Sheet
      title={nameOf(v)}
      width={680}
      onClose={onClose}
      head={
        <SheetHead
          mark={<VisitorMark v={v} size={32} />}
          name={nameOf(v)}
          sub={
            v.contact
              ? v.contact.title || undefined
              : [v.company?.domain, placeOf(v)].filter(Boolean).join(", ") ||
                undefined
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
      <div className="flex flex-col gap-10 px-8 pt-7 pb-14">
        {account ? (
          <LeadScore
            a={account}
            place={placeOf(v) || undefined}
            onOpen={() => onAccount(account.domain)}
          />
        ) : null}

        <section aria-labelledby="visit-about">
          <SectionTitle id="visit-about">About</SectionTitle>
          <dl className="flex flex-col gap-0.5">
            <Prop icon={<User size={15} />} label="Status">
              {v.contact ? (
                <Badge tone="green" dot>
                  Filled {v.contact.form}
                </Badge>
              ) : (
                <Badge>Anonymous</Badge>
              )}
            </Prop>
            {v.contact ? (
              <Prop icon={<Mail size={15} />} label="Email">
                <span className="[overflow-wrap:anywhere]">
                  {v.contact.email}
                </span>
              </Prop>
            ) : null}
            <Prop icon={<Building size={15} />} label="Company">
              {v.company ? (
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <CompanyLogo
                    domain={v.company.domain}
                    name={v.company.name}
                    size={18}
                  />
                  <span>{v.company.name}</span>
                  <a
                    href={`https://${v.company.domain}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 rounded-sm text-muted [overflow-wrap:anywhere] hover:text-ink focus-visible:shadow-focus"
                  >
                    {v.company.domain}
                    <ArrowUpRight size={12} />
                  </a>
                </span>
              ) : (
                <span className="text-faint">Unknown</span>
              )}
            </Prop>
            <Prop icon={<MapPin size={15} />} label="Location">
              {v.country ? (
                <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2">
                  <CountryFlag code={v.country} />
                  <span>{placeOf(v)}</span>
                  {/* DB-IP's free database names the country (src/lib/visitors/geo.ts); its license asks for this link. */}
                  <a
                    href="https://db-ip.com"
                    target="_blank"
                    rel="noreferrer"
                    title="IP Geolocation by DB-IP"
                    className="text-[12px] text-faint hover:text-muted"
                  >
                    DB-IP
                  </a>
                </span>
              ) : (
                <span className="text-faint">Unknown</span>
              )}
            </Prop>
            <Prop icon={<Signpost size={15} />} label="Source">
              <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <SourceIcon v={v} size={14} />
                <span>{sourceWords(v)}</span>
                {v.referrer &&
                sourceWords(v) !== v.referrer.replace(/^www\./, "") ? (
                  <span className="text-muted [overflow-wrap:anywhere]">
                    {v.referrer}
                  </span>
                ) : null}
              </span>
            </Prop>
            <Prop icon={<Flag size={15} />} label="Landing page">
              {pageName(firstPage(v))}
            </Prop>
            <Prop icon={<Globe size={15} />} label="Site">
              {v.site}
            </Prop>
            <Prop icon={<Clock size={15} />} label="First seen">
              {`${dayLabel(v.at, now)}, ${clock(v.at)}`}
            </Prop>
            <Prop icon={<History size={15} />} label="Last seen">
              {`${dayLabel(v.last, now)}, ${clock(v.last)}`}
            </Prop>
            <Prop icon={<Gauge size={15} />} label="Time on site">
              {v.active ? (
                activeTime(v.active)
              ) : (
                <span className="text-faint">Less than a second</span>
              )}
            </Prop>
            <Prop icon={<Eye size={15} />} label="Pages viewed">
              {v.pages.length}
            </Prop>
            {sittings.length > 1 ? (
              <Prop icon={<Refresh size={15} />} label="Return visits">
                {sittings.length - 1 === 1
                  ? "Once"
                  : `${sittings.length - 1} times`}
              </Prop>
            ) : null}
          </dl>
        </section>

        <section aria-labelledby="visit-pages">
          <SectionTitle id="visit-pages" count={v.pages.length}>
            Pages
          </SectionTitle>
          <PageTrail v={v} />
        </section>

        {related.length ? (
          <section aria-labelledby="visit-earlier">
            <SectionTitle id="visit-earlier" count={related.length}>
              {v.company
                ? `Other visits from ${v.company.name}`
                : "Other visits"}
            </SectionTitle>
            <ul className="flex flex-col">
              {related.map((x) => (
                <li
                  key={x.id}
                  className="border-b border-line-light last:border-0"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(x.id)}
                    className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-4 rounded-sm py-3 text-left hover:bg-paper focus-visible:shadow-focus"
                  >
                    <SourceIcon v={x} size={15} />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-[13px] break-words text-ink">
                        {nameOf(x)}
                        <span className="ml-1.5 text-muted">
                          {cameFrom(x) && x.source !== "Direct"
                            ? `from ${cameFrom(x)}`
                            : "visited directly"}
                        </span>
                      </span>
                      <PagePath
                        paths={x.pages.slice(0, 4).map((p) => p.path)}
                      />
                    </span>
                    <span className="flex flex-col items-end gap-1 text-[13px] text-muted tabular-nums">
                      <span>{dayLabel(x.at, now)}</span>
                      <span className="text-faint">{activeTime(x.active)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </Sheet>
  );
}

function SectionTitle({
  id,
  count,
  children,
}: {
  id: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <h3
      id={id}
      className="mb-4 flex flex-wrap items-center gap-2 text-[13px] font-medium text-muted"
    >
      {children}
      {count !== undefined ? (
        <span className="text-faint tabular-nums">{count}</span>
      ) : null}
    </h3>
  );
}

/** A company's own icon, from its domain; its first letter when there's none. */
function CompanyLogo({
  domain,
  name,
  size,
}: {
  domain: string;
  name: string;
  size: number;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <AccountMark size={size} name={name} />;
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-card shadow-chip"
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`}
        alt=""
        width={Math.round(size * 0.6)}
        height={Math.round(size * 0.6)}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

type Step =
  | { kind: "page"; path: string; at: number; stay: number | null }
  | { kind: "form"; name: string; at: number };

/**
 * The visit in order: each page with the time until the next one, and the form fill where it happened. A gap of more
 * than 30 minutes is a new sitting, marked "Came back 1h 41m later", so a tab left open never reads as reading.
 */
function PageTrail({ v }: { v: Visit }) {
  const steps: (Step | { kind: "back"; after: number; at: number })[] = [];
  for (const sit of sittingsOf(v.pages)) {
    if (sit.after !== null)
      steps.push({ kind: "back", after: sit.after, at: sit.pages[0]!.at });
    for (const p of sit.pages) steps.push({ kind: "page", ...p });
  }
  if (v.contact) {
    const form: Step = { kind: "form", name: v.contact.form, at: v.contact.at };
    const at = steps.findIndex((x) => x.at > form.at);
    steps.splice(at < 0 ? steps.length : at, 0, form);
  }
  return (
    <ol className="relative flex flex-col">
      {steps.map((x, i) => {
        const last = i === steps.length - 1;
        if (x.kind === "back")
          return (
            <li
              key={`back${x.at}`}
              className="relative grid grid-cols-[24px_minmax(0,1fr)] items-center gap-x-4 pb-6"
            >
              <span
                aria-hidden="true"
                className="absolute top-6 bottom-0 left-[11.5px] w-px bg-line"
              />
              <span
                aria-hidden="true"
                className="relative z-[1] flex size-6 items-center justify-center rounded-full bg-paper-deep text-muted"
              >
                <Refresh size={12} />
              </span>
              <span className="text-[13px] text-muted">
                Return visits {gap(x.after)} later
              </span>
            </li>
          );
        return (
          <li
            key={`${x.kind}${x.at}${i}`}
            className="relative grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-x-4 pb-6 last:pb-0"
          >
            {last ? null : (
              <span
                aria-hidden="true"
                className="absolute top-6 bottom-0 left-[11.5px] w-px bg-line"
              />
            )}
            <span
              aria-hidden="true"
              className={`relative z-[1] flex size-6 items-center justify-center rounded-full ${
                x.kind === "form"
                  ? "bg-brand text-on-brand"
                  : x.kind === "page" && isIntent(x.path)
                    ? "bg-card text-ink shadow-chip"
                    : "bg-card text-faint shadow-chip"
              }`}
            >
              {x.kind === "form" ? (
                <FormIcon size={12} />
              ) : isIntent(x.path) ? (
                <Target size={12} />
              ) : (
                <FileText size={12} />
              )}
            </span>
            <div className="flex min-w-0 flex-col gap-1 pt-0.5">
              {x.kind === "form" ? (
                <>
                  <span className="text-[14px] font-medium break-words text-ink">
                    {x.name}
                  </span>
                </>
              ) : (
                <>
                  <span
                    className={`text-[14px] break-words ${isIntent(x.path) ? "font-medium text-ink" : "text-ink"}`}
                  >
                    {pageName(x.path)}
                  </span>
                  {x.path === "/" ? null : (
                    <span className="text-[13px] [overflow-wrap:anywhere] text-faint">
                      {x.path}
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-col items-end gap-1 pt-0.5 text-[13px] tabular-nums">
              <span className="text-muted">{clock(x.at)}</span>
              {x.kind === "page" && x.stay !== null ? (
                <span className="text-faint">{activeTime(x.stay)}</span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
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
    <div className="grid min-h-10 grid-cols-[148px_minmax(0,1fr)] items-center gap-4 rounded-sm px-2.5 -mx-2.5 py-1 hover:bg-paper">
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
  "High intent": "bg-ink",
  Engaged: "bg-muted",
  Aware: "bg-line-strong",
};

/** A stage in one color, the brand's: the dot gets darker as the account gets closer to buying. */
function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span
      className={`inline-flex h-5 w-fit items-center gap-1.5 rounded-sm bg-chip px-2 text-[12px] whitespace-nowrap ${stage === "High intent" ? "font-medium text-ink" : "text-muted"}`}
    >
      <span className={`size-1.5 rounded-full ${STAGE_DOT[stage]}`} />
      {stage}
    </span>
  );
}


const RULE_ICON: Record<Rule, (p: { size?: number }) => React.ReactNode> = {
  demoForm: CalendarIcon,
  form: FormIcon,
  demo: Play,
  pricing: Dollar,
  people: Users,
  compare: Swap,
  return: History,
  click: Cursor,
  ai: Sparkle,
  read: FileText,
};

/** A score out of 100 as a ring, with the number inside when there's room. */
function ScoreDonut({
  score,
  size = 112,
  stroke = 9,
}: {
  score: number;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const big = size >= 64;
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role={big ? "img" : undefined}
      aria-label={big ? `Score ${score} out of 100` : undefined}
      aria-hidden={big ? undefined : true}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-data-soft"
        />
        {score > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(Math.min(100, score) / 100) * c} ${c}`}
            className="stroke-data"
          />
        ) : null}
      </svg>
      {big ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[34px] leading-none font-bold tracking-[-0.04em] text-ink tabular-nums">
            {score}
          </span>
          <span className="mt-1 text-[12px] text-faint tabular-nums">
            /100
          </span>
        </span>
      ) : null}
    </span>
  );
}

/** Lead scoring: the score as a ring on top, then every rule with what it gave, so the number explains itself. */
function LeadScore({
  a,
  onOpen,
  place,
  named = true,
}: {
  a: Account;
  onOpen?: () => void;
  place?: string;
  named?: boolean;
}) {
  const rows = criteriaOf(a.reasons);
  return (
    <section aria-labelledby={`score-${a.domain}`}>
      <SectionTitle id={`score-${a.domain}`}>Lead scoring</SectionTitle>
      <div className="rounded-xl shadow-rest">
        <div className="flex flex-wrap items-center gap-x-7 gap-y-4 px-6 py-6">
          <ScoreDonut score={a.score} />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
            {named ? (
              <span className="flex min-w-0 items-center gap-3">
                <CompanyLogo domain={a.domain} name={a.name} size={32} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[16px] font-semibold tracking-[-0.01em] break-words text-ink">
                    {a.name}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted">
                    <a
                      href={`https://${a.domain}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-sm [overflow-wrap:anywhere] hover:text-ink focus-visible:shadow-focus"
                    >
                      {a.domain}
                      <ArrowUpRight size={12} />
                    </a>
                    {place ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} />
                        {place}
                      </span>
                    ) : null}
                  </span>
                </span>
              </span>
            ) : null}
            <span className="flex flex-wrap items-center gap-2.5">
              <StageBadge stage={a.stage} />
              {a.scoreWeekAgo ? <Trend a={a} /> : null}
            </span>
            {onOpen ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<ChevronRight size={13} />}
                onClick={onOpen}
              >
                Open account
              </Button>
            ) : null}
          </div>
        </div>
        <ul className="flex flex-col border-t border-line-light px-6 py-2">
          {rows.map((r) => {
            const Icon = RULE_ICON[r.rule];
            const on = r.points > 0;
            return (
              <li
                key={r.rule}
                className="grid min-h-11 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3.5 border-b border-line-light last:border-0"
              >
                <span
                  aria-hidden="true"
                  className={`flex size-7 items-center justify-center rounded-md ${on ? "bg-chip text-ink" : "text-faint"}`}
                >
                  <Icon size={14} />
                </span>
                <span
                  className={`min-w-0 text-[13px] break-words ${on ? "text-ink" : "text-faint"}`}
                >
                  {r.label}
                  {r.count > 1 ? (
                    <span className="ml-2 text-muted tabular-nums">{`${r.count} times`}</span>
                  ) : null}
                </span>
                <span
                  className={`text-[13px] tabular-nums ${on ? "font-semibold text-ink" : "text-faint"}`}
                >
                  {on ? `+${r.points}` : "0"}
                </span>
              </li>
            );
          })}
          {a.capped ? (
            <li className="py-2.5 text-[13px] text-muted">Capped at 100</li>
          ) : null}
        </ul>
      </div>
    </section>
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
  if (t.kind === "form") return `Submitted the ${t.title} form`;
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
      Submitted a form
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
    return <span className="text-[13px] text-muted">No names yet</span>;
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
      <span className="ml-2 text-[13px] text-text">
        {a.people.length === 1
          ? a.people[0]!.name
          : `${a.people.length} contacts`}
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
      <table className="w-full min-w-[860px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox
                on={allPicked}
                label="Select all rows"
                onChange={onPickAll}
              />
            </Th>
            <Th>Account</Th>
            <Th>Score</Th>
            <Th>Stage</Th>
            <Th>Contacts</Th>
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
                label={`Select ${a.name}`}
                onChange={() => onPick(a.domain)}
              />
              <Td className="py-2 whitespace-normal">
                <span className="flex min-w-[200px] items-center gap-2.5">
                  <CompanyLogo domain={a.domain} size={24} name={a.name} />
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                    <span className="font-medium break-words text-ink">
                      {a.name}
                    </span>
                    <CountryFlag code={a.country} place={placeOf(a)} />
                    <span className="text-[13px] text-faint">{a.domain}</span>
                  </span>
                </span>
              </Td>
              <Td>
                <span className="flex items-center gap-2.5">
                  <span className="w-6 text-right font-medium text-ink tabular-nums">
                    {a.score}
                  </span>
                  <Meter value={a.score} max={100} size="sm" className="w-14 shrink-0" />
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
  if (!t) return <span className="text-muted">Not a lead</span>;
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
          mark={<CompanyLogo domain={a.domain} size={28} name={a.name} />}
          name={a.name}
          badge={<StageBadge stage={a.stage} />}
          sub={[a.domain, placeOf(a)].filter(Boolean).join(", ")}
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
            label: "Contacts",
            icon: <Users size={13} />,
            count: a.people.length,
          },
        ]}
      />
      {tab === "overview" ? (
        <dl className="flex flex-col p-4">
          <Prop icon={<Gauge size={15} />} label="Score">
            <span className="flex flex-wrap items-center gap-2.5">
              <ScoreDonut score={a.score} size={20} stroke={3} />
              <span className="font-medium tabular-nums">{a.score}</span>
              <Trend a={a} />
            </span>
          </Prop>
          <Prop icon={<Users size={15} />} label="Contacts">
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
        <div className="p-6">
          <LeadScore a={a} named={false} />
        </div>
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
          <Th>Date</Th>
          <Th>Touch</Th>
          <Th>Visitor</Th>
          <Th>Pages</Th>
        </>
      }
    >
      {rows.map((r) =>
        r.kind === "milestone" ? (
          <tr key={`m-${r.m.label}`} className="bg-paper">
            <Td className="text-[13px] whitespace-nowrap text-muted">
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
            <Td className="text-[13px] whitespace-nowrap text-muted tabular-nums">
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
              className={`text-[13px] ${r.t.who ? "text-text" : "text-muted"}`}
            >
              {r.t.who ?? "Unnamed"}
            </Td>
            <Td className="text-[13px]">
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
            <Td className="text-[13px] text-text">{p.email}</Td>
            <Td className="text-right text-text tabular-nums">
              {theirs.length}
            </Td>
            <Td className="text-right text-[13px] whitespace-nowrap text-muted">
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
