"use client";

// Ads (docs/conversion-layout-plan.md Part 6): every ad account in one place. A card for each platform (connect, its
// last sync, what its sign-in lacks), the totals and each campaign's spend, clicks, conversions and cost per lead over
// 7, 30 or 90 days, and lists sent up as ad audiences. Leads are the team's own form fills whose utm_campaign is the
// campaign's name or id. The ads_sync and ads_audience_sync jobs (worker-intel/jobs/ads.ts) fill the tables in
// supabase/migrations/198_ads.sql; Google Ads and LinkedIn sign in through /api/sources/connect, Meta takes a token.

import { useState } from "react";
import { AD_PLATFORMS, NEEDS, type AdPlatform } from "@/lib/ads/types";
import { Plus, Warn } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { StatCards, type StatCard } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, CardHead, Checkbox, ErrorNote, Field, Input, Loading, must, Page, Panel, postJson, Segmented, Td, Th, errorText, getJson, timeAgo, useQuery, usePoll, type Tone, type ViewProps } from "../ui";

type Days = "7" | "30" | "90";
type Source = { id: string; kind: AdPlatform; name: string; account: string | null; status: string };
type Sync = { source_id: string; synced_at: string | null; started_at: string | null; error: string | null; missing: string[] };
type Account = { source_id: string; platform: AdPlatform; account_id: string; name: string; currency: string | null };
type Audience = { id: string; list_id: string; source_id: string; platform: AdPlatform; account_id: string; status: "pending" | "syncing" | "ready" | "error"; sent: number; synced_at: string | null; error: string | null };
type List = { id: string; name: string };
type AdsData = { sources: Source[]; syncs: Sync[]; accounts: Account[]; audiences: Audience[]; lists: List[] };
type Campaign = {
  platform: AdPlatform;
  account_id: string;
  account_name: string | null;
  campaign_id: string;
  name: string | null;
  currency: string | null;
  spend_micros: number;
  impressions: number;
  clicks: number;
  conversions: number;
  leads: number;
};
type Report = { days: number; leads: number; campaigns: Campaign[] };

const PERIODS: { value: Days; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];

const PLATFORM: Record<AdPlatform, { name: string; domain: string; signIn: boolean }> = {
  google_ads: { name: "Google Ads", domain: "ads.google.com", signIn: true },
  meta_ads: { name: "Meta Ads", domain: "meta.com", signIn: false },
  linkedin_ads: { name: "LinkedIn Ads", domain: "linkedin.com", signIn: true },
};

/** What each permission a sign-in lacks means for the team. */
const LACKS: Record<string, string> = {
  adwords: "Reconnect to read reports.",
  datamanager: "Reconnect to send audiences.",
  ads_read: "Add ads_read to the token to read reports.",
  ads_management: "Add ads_management to the token to send audiences.",
  r_ads: "Reconnect to read reports.",
  r_ads_reporting: "Reconnect to read reports.",
  rw_dmp_segments: "Reconnect to send audiences.",
};

const STATUS: Record<Audience["status"], { label: string; tone: Tone }> = {
  pending: { label: "Waiting", tone: "gray" },
  syncing: { label: "Sending", tone: "sky" },
  ready: { label: "Ready", tone: "green" },
  error: { label: "Error", tone: "amber" },
};

const MICROS = 1_000_000;
const CENTS = 2;
/** Check again while a sync or an audience is running: every 10 s, slower over time, for up to 10 minutes. */
const POLL_EVERY_MS = 10_000;
const POLL_BACKOFF = 1.5;
const POLL_MAX_MS = 60_000;
const POLL_STOP_MS = 600_000;
const POLL = { every: POLL_EVERY_MS, backoff: POLL_BACKOFF, max: POLL_MAX_MS, stopAfter: POLL_STOP_MS };
const CUSTOMER_MATCH_POLICY = "https://support.google.com/adspolicy/answer/6299717";

const count = (n: number) => Math.round(n).toLocaleString("en-US");

function money(micros: number, currency: string | null): string {
  const amount = micros / MICROS;
  const plain = amount.toLocaleString("en-US", { maximumFractionDigits: CENTS });
  if (!currency) return plain;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: CENTS }).format(amount);
  } catch {
    return `${currency} ${plain}`;
  }
}

const sum = (rows: Campaign[], pick: (c: Campaign) => number) => rows.reduce((n, c) => n + pick(c), 0);

/** The currency every campaign shares, or undefined when they differ (a total in one currency can't be shown). */
function oneCurrency(rows: Campaign[]): string | null | undefined {
  const all = [...new Set(rows.map((c) => c.currency))];
  return all.length === 1 ? all[0] : undefined;
}

/** Spend per currency, the biggest first ("$1,200 + €300"). */
function spendWords(rows: Campaign[]): string {
  const by = rows.reduce((m, c) => new Map(m).set(c.currency ?? "", (m.get(c.currency ?? "") ?? 0) + c.spend_micros), new Map<string, number>());
  const parts = [...by].sort((a, b) => b[1] - a[1]).map(([cur, micros]) => money(micros, cur || null));
  return parts.length ? parts.join(" + ") : money(0, null);
}

function totals(r: Report | null): StatCard[] {
  if (!r) return ["Spend", "Clicks", "Conversions", "Leads", "Cost per lead"].map((label) => ({ label, value: null }));
  const currency = oneCurrency(r.campaigns);
  const spend = sum(r.campaigns, (c) => c.spend_micros);
  return [
    { label: "Spend", value: spendWords(r.campaigns) },
    { label: "Clicks", value: sum(r.campaigns, (c) => c.clicks) },
    { label: "Conversions", value: Math.round(sum(r.campaigns, (c) => c.conversions)) },
    { label: "Leads", value: r.leads },
    { label: "Cost per lead", value: currency !== undefined && r.leads ? money(spend / r.leads, currency) : "–" },
  ];
}

const isSyncing = (y: Sync | undefined) => !y || (!y.error && (!y.synced_at || (!!y.started_at && y.started_at > y.synced_at)));

/** What a connection's sign-in lacks, in words, each once. */
const lackLines = (y: Sync | undefined) => [...new Set((y?.missing ?? []).map((m) => LACKS[m]).filter(Boolean))];

/** Why a connection can't send audiences now, or "". */
function audienceLack(d: AdsData, a: Account): string {
  const y = d.syncs.find((s) => s.source_id === a.source_id);
  const lacking = (y?.missing ?? []).filter((m) => NEEDS[a.platform].audience.includes(m));
  return lacking.length ? (LACKS[lacking[0]!] ?? "") : "";
}

async function loadAds(sb: ViewProps["sb"], ws: string): Promise<AdsData> {
  const [sources, syncs, accounts, audiences, lists] = await Promise.all([
    sb.from("sources").select("id, kind, name, account, status").eq("workspace_id", ws).in("kind", [...AD_PLATFORMS]).neq("status", "disconnected").order("created_at"),
    sb.from("ad_syncs").select("source_id, synced_at, started_at, error, missing").eq("workspace_id", ws),
    sb.from("ad_accounts").select("source_id, platform, account_id, name, currency").eq("workspace_id", ws).order("name"),
    sb.from("ad_audiences").select("id, list_id, source_id, platform, account_id, status, sent, synced_at, error").eq("workspace_id", ws).order("created_at"),
    sb.from("lists").select("id, name").eq("workspace_id", ws).order("name"),
  ]);
  return { sources: must(sources) as Source[], syncs: must(syncs) as Sync[], accounts: must(accounts) as Account[], audiences: must(audiences) as Audience[], lists: must(lists) as List[] };
}

export function AdsView({ sb, session, ws, role }: ViewProps) {
  const owner = role === "owner";
  const [days, setDays] = useState<Days>("30");
  const [metaOpen, setMetaOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  // A sign-in that came back with an error lands here with it in the address.
  const [note, setNote] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("error") ?? "")));
  const setup = useQuery("ads_setup", () => getJson<Record<AdPlatform, boolean>>(session, "/api/ads/setup"), { staleMs: Infinity });
  const data = useQuery(`ads:${ws.id}`, () => loadAds(sb, ws.id));
  const report = useQuery(`ads_report:${ws.id}:${days}`, async () => must(await sb.rpc("ads_report", { p_ws: ws.id, p_days: Number(days) })) as Report);
  const d = data.data;
  const running = !!d && (d.sources.some((s) => isSyncing(d.syncs.find((y) => y.source_id === s.id))) || d.audiences.some((a) => a.status === "pending" || a.status === "syncing"));
  usePoll(
    () => {
      data.reload();
      report.reload();
    },
    running,
    POLL,
  );

  const reload = () => {
    data.reload();
    report.reload();
  };

  const connect = async (kind: AdPlatform) => {
    if (!PLATFORM[kind].signIn) {
      setMetaOpen(true);
      return;
    }
    try {
      const r = await postJson<{ url?: string }>(session, "/api/sources/connect", { workspaceId: ws.id, kind });
      if (r.url) window.location.assign(r.url);
    } catch (e) {
      setNote(errorText(e));
    }
  };

  const unlink = async (a: Audience) => {
    const ok = await askConfirm("Unlink this list?", { body: `Sending stops. The audience stays in ${PLATFORM[a.platform].name}.`, ok: "Unlink", danger: true });
    if (!ok) return;
    try {
      must(await sb.rpc("ads_audience_unlink", { p_id: a.id }));
      data.reload();
    } catch (e) {
      setNote(errorText(e));
    }
  };

  const empty = !!d && !d.sources.length && !report.data?.campaigns.length;

  return (
    <Page title="Ads" actions={d && !empty ? <Segmented label="Period" size="sm" value={days} onChange={setDays} options={PERIODS} /> : null}>
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4">
        <ErrorNote message={note} onClose={() => setNote("")} />
        <ErrorNote message={data.error || report.error} onRetry={reload} />
        <Body d={d} empty={empty} owner={owner} ready={setup.data} report={report.data} onConnect={connect} onLink={() => setLinking(true)} onUnlink={unlink} />
      </div>
      {metaOpen ? (
        <MetaSheet
          session={session}
          ws={ws.id}
          onClose={() => setMetaOpen(false)}
          onDone={() => {
            setMetaOpen(false);
            reload();
          }}
        />
      ) : null}
      {linking && d ? (
        <LinkSheet
          sb={sb}
          ws={ws.id}
          d={d}
          onClose={() => setLinking(false)}
          onDone={() => {
            setLinking(false);
            data.reload();
          }}
        />
      ) : null}
    </Page>
  );
}

type BodyProps = {
  d: AdsData | null;
  empty: boolean;
  owner: boolean;
  ready: Record<AdPlatform, boolean> | null;
  report: Report | null;
  onConnect: (p: AdPlatform) => void;
  onLink: () => void;
  onUnlink: (a: Audience) => void;
};

function Body({ d, empty, owner, ready, report, onConnect, onLink, onUnlink }: BodyProps) {
  if (!d) return <Loading />;
  if (empty) {
    return (
      <ToolIntro
        title={"See what your ads bring in.\nSpend, leads and cost per lead from Google, Meta and LinkedIn on one page."}
        sketch="megaphone"
        action={owner ? AD_PLATFORMS.map((p) => <ConnectButton key={p} platform={p} ready={ready?.[p] ?? true} onConnect={onConnect} />) : null}
      />
    );
  }
  const campaigns = report?.campaigns ?? [];
  return (
    <>
      <section aria-label="Ad accounts" className="grid min-w-0 gap-3 md:grid-cols-3">
        {AD_PLATFORMS.map((p) => (
          <PlatformCard key={p} platform={p} d={d} owner={owner} ready={ready?.[p] ?? true} onConnect={onConnect} />
        ))}
      </section>
      <StatCards cards={totals(report)} />
      <Panel className="min-w-0 overflow-hidden">
        <CardHead label="Campaigns" count={campaigns.length || undefined} />
        <Campaigns rows={campaigns} loaded={!!report} />
      </Panel>
      <Panel className="min-w-0 overflow-hidden">
        <CardHead label="Audiences" count={d.audiences.length || undefined}>
          {owner && d.accounts.length && d.lists.length ? (
            <Button variant="ghost" size="sm" onClick={onLink}>
              <Plus size={13} />
              Link a list
            </Button>
          ) : null}
        </CardHead>
        <Audiences d={d} owner={owner} onUnlink={onUnlink} />
      </Panel>
    </>
  );
}

function ConnectButton({ platform, ready, onConnect }: { platform: AdPlatform; ready: boolean; onConnect: (p: AdPlatform) => void }) {
  const p = PLATFORM[platform];
  if (!ready) {
    return (
      <span className="inline-flex h-[34px] max-w-full min-w-0 items-center gap-2 rounded-full px-4 text-[13px] text-faint shadow-outline">
        <BrandLogo domain={p.domain} name={p.name} size={16} />
        <span className="min-w-0">{p.name} isn&apos;t set up yet</span>
      </span>
    );
  }
  return (
    <Button variant="ghost" onClick={() => onConnect(platform)}>
      <BrandLogo domain={p.domain} name={p.name} size={16} />
      Connect {p.name}
    </Button>
  );
}

function PlatformCard({ platform, d, owner, ready, onConnect }: { platform: AdPlatform; d: AdsData; owner: boolean; ready: boolean; onConnect: (p: AdPlatform) => void }) {
  const p = PLATFORM[platform];
  const source = d.sources.find((s) => s.kind === platform) ?? null;
  return (
    <Panel className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <BrandLogo domain={p.domain} name={p.name} size={20} />
        <h2 className="min-w-0 text-[14px] font-semibold tracking-[-0.01em] break-words text-ink">{p.name}</h2>
      </div>
      {source ? <Connected platform={platform} source={source} d={d} owner={owner} onConnect={onConnect} /> : <NotConnected platform={platform} owner={owner} ready={ready} onConnect={onConnect} />}
    </Panel>
  );
}

function NotConnected({ platform, owner, ready, onConnect }: { platform: AdPlatform; owner: boolean; ready: boolean; onConnect: (p: AdPlatform) => void }) {
  if (!ready) return <p className="text-[13px] text-muted">Not set up yet.</p>;
  if (!owner) return <p className="text-[13px] text-muted">Not connected</p>;
  return (
    <div>
      <Button variant="ghost" size="sm" onClick={() => onConnect(platform)}>
        Connect
      </Button>
    </div>
  );
}

function Connected({ platform, source, d, owner, onConnect }: { platform: AdPlatform; source: Source; d: AdsData; owner: boolean; onConnect: (p: AdPlatform) => void }) {
  const y = d.syncs.find((s) => s.source_id === source.id);
  const accounts = d.accounts.filter((a) => a.source_id === source.id).length;
  const lines = lackLines(y);
  const fix = owner && (lines.length > 0 || !!y?.error);
  return (
    <div className="flex min-w-0 flex-col gap-2 text-[13px]">
      <p className="min-w-0 break-words text-body">{source.name}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
        <span>{accounts === 1 ? "1 ad account" : `${count(accounts)} ad accounts`}</span>
        <SyncState y={y} />
      </div>
      {[y?.error ?? "", ...lines].filter(Boolean).map((line) => (
        <p key={line} className="flex min-w-0 items-start gap-1.5 text-[12.5px] leading-snug text-body">
          <Warn size={13} className="mt-0.5 text-butter" />
          <span className="min-w-0 break-words">{line}</span>
        </p>
      ))}
      {fix ? (
        <div>
          <Button variant="ghost" size="sm" onClick={() => onConnect(platform)}>
            {PLATFORM[platform].signIn ? "Reconnect" : "New token"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function SyncState({ y }: { y: Sync | undefined }) {
  if (isSyncing(y)) return <Badge tone="sky" dot>Syncing</Badge>;
  if (!y?.synced_at) return null;
  return <span>Synced {timeAgo(y.synced_at)}</span>;
}

function Campaigns({ rows, loaded }: { rows: Campaign[]; loaded: boolean }) {
  if (!loaded) return <Loading />;
  if (!rows.length) return <p className="px-5 py-6 text-[13px] text-muted">No ad spend in this period.</p>;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <Th>Campaign</Th>
            <Th className="text-right">Spend</Th>
            <Th className="text-right">Clicks</Th>
            <Th className="text-right">Conversions</Th>
            <Th className="text-right">Leads</Th>
            <Th className="text-right">Cost per lead</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const p = PLATFORM[r.platform];
            const name = r.name || r.campaign_id;
            return (
              <tr key={`${r.platform}:${r.account_id}:${r.campaign_id}`}>
                <Td>
                  <span className="flex min-w-0 items-center gap-2">
                    <BrandLogo domain={p.domain} name={p.name} size={14} />
                    <span className="max-w-[360px] truncate" title={`${name}, ${r.account_name || r.account_id}`}>
                      {name}
                    </span>
                  </span>
                </Td>
                <Td className="text-right tabular-nums">{money(r.spend_micros, r.currency)}</Td>
                <Td className="text-right tabular-nums">{count(r.clicks)}</Td>
                <Td className="text-right tabular-nums">{count(r.conversions)}</Td>
                <Td className="text-right tabular-nums">{count(r.leads)}</Td>
                <Td className="text-right tabular-nums">{r.leads ? money(r.spend_micros / r.leads, r.currency) : "–"}</Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Audiences({ d, owner, onUnlink }: { d: AdsData; owner: boolean; onUnlink: (a: Audience) => void }) {
  if (!d.audiences.length) return <p className="px-5 py-6 text-[13px] text-muted">No lists linked yet.</p>;
  return (
    <ul className="flex min-w-0 flex-col divide-y divide-line">
      {d.audiences.map((a) => {
        const p = PLATFORM[a.platform];
        const account = d.accounts.find((x) => x.source_id === a.source_id && x.account_id === a.account_id);
        const s = STATUS[a.status];
        return (
          <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
            <BrandLogo domain={p.domain} name={p.name} size={18} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="min-w-0 text-[13.5px] font-medium break-words text-ink">{d.lists.find((l) => l.id === a.list_id)?.name ?? "List"}</span>
              <span className="min-w-0 text-[12.5px] break-words text-muted">{account?.name || a.account_id}</span>
              {a.error ? <span className="min-w-0 text-[12.5px] break-words text-body">{a.error}</span> : null}
            </div>
            <Badge tone={s.tone} dot>
              {s.label}
            </Badge>
            <span className="text-[12.5px] text-muted tabular-nums">{count(a.sent)} sent</span>
            {owner ? (
              <Button variant="plain" size="sm" onClick={() => onUnlink(a)}>
                Unlink
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function MetaSheet({ session, ws, onClose, onDone }: { session: ViewProps["session"]; ws: string; onClose: () => void; onDone: () => void }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson(session, "/api/sources/connect", { workspaceId: ws, kind: "meta_ads", keys: { access_token: token.trim() } });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Connect Meta Ads"
      onClose={onClose}
      footer={
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!token.trim()} onClick={() => void save()}>
            Connect
          </Button>
        </div>
      }
    >
      <form
        className="flex min-w-0 flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) void save();
        }}
      >
        <ErrorNote message={error} />
        <Field label="System user token">
          <Input value={token} onChange={(e) => setToken(e.target.value)} type="password" autoComplete="off" autoFocus placeholder="With ads_read and ads_management" />
        </Field>
      </form>
    </Sheet>
  );
}

function LinkSheet({ sb, ws, d, onClose, onDone }: { sb: ViewProps["sb"]; ws: string; d: AdsData; onClose: () => void; onDone: () => void }) {
  const keyOf = (a: Account) => `${a.source_id}:${a.account_id}`;
  const options = d.accounts.map((a) => ({ value: keyOf(a), label: a.name || a.account_id, group: PLATFORM[a.platform].name }));
  const [list, setList] = useState(d.lists[0]?.id ?? "");
  const [pick, setPick] = useState(options[0]?.value ?? "");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = d.accounts.find((a) => keyOf(a) === pick) ?? null;
  const lack = chosen ? audienceLack(d, chosen) : "";
  const google = chosen?.platform === "google_ads";
  const save = async () => {
    if (!chosen) return;
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("ads_audience_link", { p_ws: ws, p_list: list, p_source: chosen.source_id, p_account: chosen.account_id, p_terms: google && terms }));
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Link a list"
      onClose={onClose}
      footer={
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!list || !chosen || !!lack || (google && !terms)} onClick={() => void save()}>
            Link list
          </Button>
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-4 p-5">
        <ErrorNote message={error || lack} />
        <Field label="List">
          <Select ariaLabel="List" value={list} onChange={setList} options={d.lists.map((l) => ({ value: l.id, label: l.name }))} />
        </Field>
        <Field label="Ad account">
          <Select ariaLabel="Ad account" value={pick} onChange={setPick} options={options} />
        </Field>
        {google ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Checkbox on={terms} onChange={setTerms}>
              I accept Google&apos;s Customer Match policy
            </Checkbox>
            <a href={CUSTOMER_MATCH_POLICY} target="_blank" rel="noreferrer" className="rounded-sm text-[12.5px] text-muted underline-offset-2 hover:underline focus-visible:shadow-focus">
              Read it
            </a>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
