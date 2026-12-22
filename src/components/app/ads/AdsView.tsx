"use client";

// Ads (docs/conversion-layout-plan.md Part 6, docs/redesign-plan.md R2): every ad account in one place. The totals in
// one strip, each campaign's spend, clicks, conversions, sign-ups and cost per sign-up over 7, 30 or 90 days (one ad
// account or all), lists sent up as ad audiences, and each connection (its last sync, what its sign-in lacks). Add
// account connects another platform; with none connected, the first screen offers each. Every platform signs in
// through /api/sources/connect (Meta with Continue with Facebook); back from it, Select ad accounts picks the accounts
// Claritia reads (ads_accounts_pick, 217_ad_account_picks.sql), and Choose accounts on a connection opens it again.
// Sign-ups (leads) are the team's own form fills whose utm_campaign is the campaign's name or id. The ads_sync and
// ads_audience_sync jobs (worker-intel/jobs/ads.ts) fill the tables in supabase/migrations/198_ads.sql.

import { useState } from "react";
import { AD_PLATFORMS, NEEDS, type AdPlatform } from "@/lib/ads/types";
import { Plus, Warn } from "../../Icons";
import { NetworkLogo } from "../NetworkLogo";
import { askConfirm } from "../Dialogs";
import { Popover } from "../FilterBar";
import { Select } from "../Select";
import { SELECT, Wizard } from "../Wizard";
import { ConnectPicture } from "../WizardPictures";
import { StatCards, type StatCard } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, CardHead, Checkbox, ErrorNote, Field, Loading, must, Page, Panel, postJson, Segmented, Td, Th, errorText, getJson, timeAgo, useQuery, usePoll, type Tone, type ViewProps } from "../ui";

type Days = "7" | "30" | "90";
type Source = { id: string; kind: AdPlatform; name: string; account: string | null; status: string };
type Sync = { source_id: string; synced_at: string | null; started_at: string | null; error: string | null; missing: string[] };
export type Account = { source_id: string; platform: AdPlatform; account_id: string; name: string; currency: string | null; off: boolean };
export type Audience = { id: string; list_id: string; source_id: string; platform: AdPlatform; account_id: string; status: "pending" | "syncing" | "ready" | "error"; sent: number; synced_at: string | null; error: string | null };
type List = { id: string; name: string };
/** `accounts`: the ones Claritia reads; `everyAccount` adds the ones the team left out, for Select ad accounts. */
export type AdsData = { sources: Source[]; syncs: Sync[]; accounts: Account[]; everyAccount: Account[]; audiences: Audience[]; lists: List[] };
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

export const PLATFORM: Record<AdPlatform, { name: string; short: string; domain: string }> = {
  google_ads: { name: "Google Ads", short: "Google Ads", domain: "ads.google.com" },
  meta_ads: { name: "Meta Ads", short: "Meta", domain: "meta.com" },
  linkedin_ads: { name: "LinkedIn Ads", short: "LinkedIn", domain: "linkedin.com" },
};

/** The order the page offers them in. */
export const AD_ORDER: AdPlatform[] = ["meta_ads", "google_ads", "linkedin_ads"];

/** What each permission a sign-in lacks means for the team. */
const LACKS: Record<string, string> = {
  adwords: "Reconnect to read reports.",
  datamanager: "Reconnect to send audiences.",
  ads_read: "Reconnect to read reports.",
  ads_management: "Reconnect to send audiences.",
  r_ads: "Reconnect to read reports.",
  r_ads_reporting: "Reconnect to read reports.",
  rw_dmp_segments: "Reconnect to send audiences.",
};

export const AD_STATUS: Record<Audience["status"], { label: string; tone: Tone }> = {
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
  if (!r) return ["Spent", "Clicks", "Conversions", "Sign-ups", "Cost per sign-up"].map((label) => ({ label, value: null }));
  const currency = oneCurrency(r.campaigns);
  const spend = sum(r.campaigns, (c) => c.spend_micros);
  return [
    { label: "Spent", value: spendWords(r.campaigns) },
    { label: "Clicks", value: sum(r.campaigns, (c) => c.clicks) },
    { label: "Conversions", value: Math.round(sum(r.campaigns, (c) => c.conversions)) },
    { label: "Sign-ups", value: r.leads },
    { label: "Cost per sign-up", value: currency !== undefined && r.leads ? money(spend / r.leads, currency) : "–" },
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

export async function loadAds(sb: ViewProps["sb"], ws: string): Promise<AdsData> {
  const [sources, syncs, accounts, audiences, lists] = await Promise.all([
    sb.from("sources").select("id, kind, name, account, status").eq("workspace_id", ws).in("kind", [...AD_PLATFORMS]).neq("status", "disconnected").order("created_at"),
    sb.from("ad_syncs").select("source_id, synced_at, started_at, error, missing").eq("workspace_id", ws),
    sb.from("ad_accounts").select("source_id, platform, account_id, name, currency, off").eq("workspace_id", ws).order("name"),
    sb.from("ad_audiences").select("id, list_id, source_id, platform, account_id, status, sent, synced_at, error").eq("workspace_id", ws).order("created_at"),
    sb.from("lists").select("id, name").eq("workspace_id", ws).order("name"),
  ]);
  const every = must(accounts) as Account[];
  return { sources: must(sources) as Source[], syncs: must(syncs) as Sync[], accounts: every.filter((a) => !a.off), everyAccount: every, audiences: must(audiences) as Audience[], lists: must(lists) as List[] };
}

export function AdsView({ sb, session, ws, role }: ViewProps) {
  const owner = role === "owner";
  const [days, setDays] = useState<Days>("30");
  const [linking, setLinking] = useState(false);
  // Back from a sign-in, the connection it made: Select ad accounts opens for it.
  const [picking, setPicking] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("connected") ?? "")));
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
  const unconnected = d ? AD_ORDER.filter((p) => !d.sources.some((x) => x.kind === p)) : [];
  const actions =
    d && !empty ? (
      <>
        <Segmented label="Period" size="sm" value={days} onChange={setDays} options={PERIODS} />
        {owner && unconnected.length ? <AddAccount platforms={unconnected} ready={setup.data} onConnect={connect} /> : null}
      </>
    ) : null;

  return (
    <Page title="Ads" well={!!d && !empty} actions={actions}>
      <div className="flex w-full min-w-0 flex-col gap-4">
        <ErrorNote message={note} onClose={() => setNote("")} />
        <ErrorNote message={data.error || report.error} onRetry={reload} />
        <Body d={d} empty={empty} owner={owner} ready={setup.data} report={report.data} onConnect={connect} onPick={setPicking} onLink={() => setLinking(true)} onUnlink={unlink} />
      </div>
      {owner && picking && d?.sources.some((s) => s.id === picking) ? (
        <PickSheet
          sb={sb}
          d={d}
          source={picking}
          onClose={() => {
            setPicking("");
            forgetConnected();
          }}
          onDone={() => {
            setPicking("");
            forgetConnected();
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

/** Add account: a menu of the platforms not connected yet. */
function AddAccount({ platforms, ready, onConnect }: { platforms: AdPlatform[]; ready: Record<AdPlatform, boolean> | null; onConnect: (p: AdPlatform) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button variant="ghost" aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <Plus size={14} />
        Add account
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div role="menu" className="flex flex-col p-1">
            {platforms.map((k) => {
              const p = PLATFORM[k];
              const on = ready?.[k] ?? true;
              return (
                <button
                  key={k}
                  type="button"
                  role="menuitem"
                  disabled={!on}
                  onClick={() => {
                    setAnchor(null);
                    onConnect(k);
                  }}
                  className="flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1 text-left text-[13px] text-ink hover:bg-hover disabled:text-faint disabled:hover:bg-transparent"
                >
                  <NetworkLogo id={p.short} name={p.name} size={16} />
                  <span className="min-w-0">{on ? p.name : `${p.name} isn't set up yet`}</span>
                </button>
              );
            })}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

type BodyProps = {
  d: AdsData | null;
  empty: boolean;
  owner: boolean;
  ready: Record<AdPlatform, boolean> | null;
  report: Report | null;
  onConnect: (p: AdPlatform) => void;
  onPick: (source: string) => void;
  onLink: () => void;
  onUnlink: (a: Audience) => void;
};

function Body({ d, empty, owner, ready, report, onConnect, onPick, onLink, onUnlink }: BodyProps) {
  if (!d) return <Loading />;
  if (empty) {
    return (
      <ToolIntro
        drawing="ads"
        mini="target"
        title="Connect an ad account"
        lead="Track spend, leads and cost per lead for every campaign."
        action={owner ? AD_ORDER.map((p) => <ConnectButton key={p} platform={p} ready={ready?.[p] ?? true} onConnect={onConnect} />) : null}
      />
    );
  }
  return (
    <>
      <StatCards cards={totals(report)} />
      <CampaignsCard report={report} />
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
      {d.sources.length ? (
        <Panel className="min-w-0 overflow-hidden">
          <CardHead label="Accounts" count={d.sources.length} />
          <ul className="flex min-w-0 flex-col divide-y divide-line">
            {d.sources.map((source) => (
              <AccountRow key={source.id} source={source} d={d} owner={owner} onConnect={onConnect} onPick={onPick} />
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}

function ConnectButton({ platform, ready, onConnect }: { platform: AdPlatform; ready: boolean; onConnect: (p: AdPlatform) => void }) {
  const p = PLATFORM[platform];
  if (!ready) {
    return (
      <span className="inline-flex h-8 max-w-full min-w-0 items-center gap-2 rounded-sm px-3.5 text-[13px] text-faint shadow-outline">
        <NetworkLogo id={p.short} name={p.name} size={16} />
        <span className="min-w-0">{p.short} isn&apos;t set up yet</span>
      </span>
    );
  }
  return (
    <Button variant="ghost" onClick={() => onConnect(platform)}>
      <NetworkLogo id={p.short} name={p.name} size={16} />
      Connect {p.short}
    </Button>
  );
}

/** A connected platform: its name, how many ad accounts it reaches, its last sync, what its sign-in lacks. */
function AccountRow({ source, d, owner, onConnect, onPick }: { source: Source; d: AdsData; owner: boolean; onConnect: (p: AdPlatform) => void; onPick: (source: string) => void }) {
  const platform = source.kind;
  const p = PLATFORM[platform];
  const y = d.syncs.find((s) => s.source_id === source.id);
  const accounts = d.accounts.filter((a) => a.source_id === source.id).length;
  const reachable = d.everyAccount.filter((a) => a.source_id === source.id).length;
  const lines = [y?.error ?? "", ...lackLines(y)].filter(Boolean);
  const fix = owner && lines.length > 0;
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
      <NetworkLogo id={p.short} name={p.name} size={20} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="min-w-0 text-[13px] font-medium break-words text-ink">{p.name}</span>
        <span className="min-w-0 text-[13px] break-words text-muted">
          {source.name !== p.name ? `${source.name}, ` : ""}
          {accounts === 1 ? "1 ad account" : `${count(accounts)} ad accounts`}
        </span>
        {lines.map((line) => (
          <span key={line} className="flex min-w-0 items-start gap-1.5 text-[12.5px] leading-snug text-body">
            <Warn size={13} className="mt-0.5 shrink-0 text-butter" />
            <span className="min-w-0 break-words">{line}</span>
          </span>
        ))}
      </div>
      <SyncState y={y} />
      {owner && reachable > 1 ? (
        <Button variant="ghost" size="sm" onClick={() => onPick(source.id)}>
          Choose accounts
        </Button>
      ) : null}
      {fix ? (
        <Button variant="ghost" size="sm" onClick={() => onConnect(platform)}>
          Reconnect
        </Button>
      ) : null}
    </li>
  );
}

function SyncState({ y }: { y: Sync | undefined }) {
  if (isSyncing(y)) return <Badge tone="sky" dot>Syncing</Badge>;
  if (!y?.synced_at) return null;
  return <span className="text-[12.5px] text-muted">Synced {timeAgo(y.synced_at)}</span>;
}

const ALL = "";
const accountKey = (c: Pick<Campaign, "platform" | "account_id">) => `${c.platform}:${c.account_id}`;

/** The campaigns, with a pick of one ad account when there's more than one. */
function CampaignsCard({ report }: { report: Report | null }) {
  const [pick, setAccount] = useState(ALL);
  const all = report?.campaigns ?? [];
  const accounts = [...new Map(all.map((c) => [accountKey(c), c])).values()];
  // An account with no spend in a new period drops out of the pick: show them all.
  const chosen = accounts.find((c) => accountKey(c) === pick);
  const account = chosen ? pick : ALL;
  const rows = account === ALL ? all : all.filter((c) => accountKey(c) === account);
  const platforms = [...new Set(accounts.map((c) => c.platform))];
  return (
    <Panel className="min-w-0 overflow-hidden">
      <CardHead label="Campaigns" count={rows.length || undefined}>
        {accounts.length > 1 ? (
          <Select<string>
            value={account}
            onChange={setAccount}
            ariaLabel="Ad account"
            align="right"
            menuWidth={220}
            className="h-8 rounded-sm bg-card px-3 text-[13px] text-ink shadow-outline"
            shown={
              <span className="flex min-w-0 items-center gap-1.5">
                {account === ALL ? platforms.map((k) => <NetworkLogo key={k} id={PLATFORM[k].short} name={PLATFORM[k].name} size={14} />) : null}
                <span className="min-w-0">{chosen ? accountName(chosen) : "All accounts"}</span>
              </span>
            }
            options={[{ value: ALL, label: "All accounts" }, ...accounts.map((c) => ({ value: accountKey(c), label: accountName(c), group: PLATFORM[c.platform].name }))]}
          />
        ) : null}
      </CardHead>
      <Campaigns rows={rows} loaded={!!report} />
    </Panel>
  );
}

const accountName = (c: Pick<Campaign, "account_name" | "account_id">) => c.account_name || c.account_id;

function Campaigns({ rows, loaded }: { rows: Campaign[]; loaded: boolean }) {
  if (!loaded) return <Loading />;
  if (!rows.length) return <p className="px-5 py-6 text-[13px] text-muted">No ad spend in this period.</p>;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-0">
        <thead>
          <tr>
            <Th>Campaign</Th>
            <Th className="text-right">Spent</Th>
            <Th className="text-right">Clicks</Th>
            <Th className="text-right">Conversions</Th>
            <Th className="text-right">Sign-ups</Th>
            <Th className="text-right">Per sign-up</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const p = PLATFORM[r.platform];
            const name = r.name || r.campaign_id;
            return (
              <tr key={`${r.platform}:${r.account_id}:${r.campaign_id}`} className="hover:bg-hover">
                <Td className="whitespace-normal">
                  <span className="flex min-w-0 items-center gap-2.5 py-1.5">
                    <NetworkLogo id={p.short} name={p.name} size={20} />
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium break-words text-ink">{name}</span>
                      <span className="break-words text-muted">
                        {p.short}, {accountName(r)}
                      </span>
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
        const s = AD_STATUS[a.status];
        return (
          <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
            <NetworkLogo id={p.short} name={p.name} size={18} />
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

/** Drops ?connected= from the address, so a reload doesn't open Select ad accounts again. */
function forgetConnected() {
  const u = new URL(window.location.href);
  if (!u.searchParams.has("connected")) return;
  u.searchParams.delete("connected");
  window.history.replaceState(window.history.state, "", u.pathname + (u.search ? u.search : "") + u.hash);
}

/** How many picked accounts the picture names. */
const SHOWN_ACCOUNTS = 4;
/** Select ad accounts: after a sign-in (and from Choose accounts), the accounts it reaches, the ones Claritia reads
 * checked. Until the first sync has found them, it waits. */
function PickSheet({ sb, d, source, onClose, onDone }: { sb: ViewProps["sb"]; d: AdsData; source: string; onClose: () => void; onDone: () => void }) {
  const s = d.sources.find((x) => x.id === source)!;
  const p = PLATFORM[s.kind];
  const all = d.everyAccount.filter((a) => a.source_id === source);
  const y = d.syncs.find((x) => x.source_id === source);
  const [on, setOn] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picked = on ?? new Set(all.filter((a) => !a.off).map((a) => a.account_id));
  const toggle = (id: string, yes: boolean) => {
    const next = new Set(picked);
    if (yes) next.add(id);
    else next.delete(id);
    setOn(next);
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("ads_accounts_pick", { p_source: source, p_on: [...picked] }));
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  // The account column holds who signed in (a name or an email); a bare number is an id, not worth showing.
  const who = s.account && !/^[0-9]+$/.test(s.account) ? s.account : "";
  const waiting = !all.length && isSyncing(y);
  const n = picked.size;
  return (
    <Wizard
      title="Select ad accounts"
      stage={<ConnectPicture apps={[{ key: s.kind, logo: <NetworkLogo id={p.short} name={p.name} size={48} />, name: p.name, line: who || undefined }]} lines={all.filter((a) => picked.has(a.account_id)).slice(0, SHOWN_ACCOUNTS).map((a) => a.name || a.account_id)} />}
      onClose={onClose}
      footer={
        <>
          <Button busy={busy} disabled={!n} onClick={() => void save()}>
            {n === 1 ? "Connect 1 account" : `Connect ${count(n)} accounts`}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 items-center gap-2.5 rounded-[10px] px-3 py-2.5 shadow-rest">
          <NetworkLogo id={p.short} name={p.name} size={20} />
          <span className="min-w-0 text-[13px] break-words text-body">
            {who ? (
              <>
                Connected to {p.short} as <span className="font-medium text-ink">{who}</span>
              </>
            ) : (
              <>Connected to {p.short}</>
            )}
          </span>
        </div>
        <ErrorNote message={error || (!all.length && !waiting ? (y?.error ?? "No ad accounts found.") : "")} />
        {waiting ? (
          <Loading />
        ) : (
          <ul className="flex min-w-0 flex-col divide-y divide-line rounded-[10px] shadow-rest">
            {all.map((a) => (
              <li key={a.account_id} className="flex min-w-0 items-center px-3 py-2.5">
                <Checkbox on={picked.has(a.account_id)} onChange={(yes) => toggle(a.account_id, yes)}>
                  <span className="flex min-w-0 flex-col">
                    <span className="min-w-0 text-[13px] font-medium break-words text-ink">{a.name || a.account_id}</span>
                    <span className="min-w-0 text-[12.5px] text-muted tabular-nums">ID {a.account_id}</span>
                  </span>
                </Checkbox>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Wizard>
  );
}

/** Link a list to an ad account; with `list`, that list is the one, and only the account is picked. */
export function LinkSheet({ sb, ws, d, list: fixed, onClose, onDone }: { sb: ViewProps["sb"]; ws: string; d: AdsData; list?: string; onClose: () => void; onDone: () => void }) {
  const keyOf = (a: Account) => `${a.source_id}:${a.account_id}`;
  const options = d.accounts.map((a) => ({ value: keyOf(a), label: a.name || a.account_id, group: PLATFORM[a.platform].name }));
  const [list, setList] = useState(fixed ?? d.lists[0]?.id ?? "");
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
    <Wizard
      title={fixed ? "Send to an ad account" : "Link a list"}
      stage={<ConnectPicture apps={chosen ? [{ key: chosen.platform, logo: <NetworkLogo id={PLATFORM[chosen.platform].short} name={PLATFORM[chosen.platform].name} size={48} />, name: PLATFORM[chosen.platform].name, line: chosen.name || chosen.account_id }] : []} lines={[d.lists.find((l) => l.id === list)?.name ?? ""].filter(Boolean)} />}
      onClose={onClose}
      footer={
        <>
          <Button busy={busy} disabled={!list || !chosen || !!lack || (google && !terms)} onClick={() => void save()}>
            Link list
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ErrorNote message={error || lack} />
        {fixed ? null : (
          <Field label="List">
            <Select ariaLabel="List" className={SELECT} value={list} onChange={setList} options={d.lists.map((l) => ({ value: l.id, label: l.name }))} />
          </Field>
        )}
        <Field label="Ad account">
          <Select ariaLabel="Ad account" className={SELECT} value={pick} onChange={setPick} options={options} />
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
    </Wizard>
  );
}
