"use client";

// The two-way Salesforce sync on Salesforce's sheet in Apps (docs/salesforce-sync-plan.md, 220, and
// docs/salesforce-hygiene-plan.md, 221 to 223), in four tabs:
//   Sync    on or off, which way people move, activity on the records, the API meter, the daily cap, Sync now, runs
//   Fields  which side wins for each field
//   Log     every change in words, with Retry for failed rows
//   Health  duplicates, failures, people with no company, people kept out

import { useState } from "react";
import { Meter } from "../Chart";
import { askConfirm } from "../Dialogs";
import { Select } from "../Select";
import { Bolt, Gauge, History, ListIcon } from "../../Icons";
import { Badge, Button, ErrorNote, errorText, must, Segmented, Tabs, Td, Th, timeAgo, Toggle, useQuery, type ViewProps } from "../ui";
import { SalesforceFields } from "./SalesforceFields";
import { SalesforceHealth } from "./SalesforceHealth";
import { SalesforceLog } from "./SalesforceLog";

type Sb = ViewProps["sb"];
type Direction = "both" | "in" | "out";
type NewLeads = "new" | "list" | "all";
type Settings = Record<string, unknown> & { push_new?: string; push_list?: string; sync?: boolean; direction?: Direction; activity?: boolean; objects?: Record<string, string>; daily_cap?: number; api?: { used: number; max: number; at?: string } };
type Tab = "sync" | "fields" | "log" | "health";
type Run = { object: string; direction: "in" | "out"; started_at: string; written: number; errors: number; error: string | null };
type State = { status: string; settings: Settings; last_run_at: string | null; last_error: string | null; allowed: boolean; linked: number; runs: Run[] };

const EVERY_MIN = 5;
const PERCENT = 100;
const CAP_DEFAULT = 80;
const CAP_STEP = 10;
const CAP_MIN = 10;
const CAP_MAX = 90;
const CAPS = Array.from({ length: (CAP_MAX - CAP_MIN) / CAP_STEP + 1 }, (_, i) => CAP_MIN + i * CAP_STEP);
const TABS: Tab[] = ["sync", "fields", "log", "health"];
const isTab = (v: string | null | undefined): v is Tab => TABS.includes(v as Tab);
const DIRECTIONS: { value: Direction; label: string }[] = [
  { value: "both", label: "Two-way" },
  { value: "in", label: "To Claritia" },
  { value: "out", label: "To Salesforce" },
];
const NEW_LEADS: { value: NewLeads; label: string }[] = [
  { value: "new", label: "New people" },
  { value: "list", label: "One list" },
  { value: "all", label: "Everyone" },
];
const newLeadsOf = (s: Settings): NewLeads => NEW_LEADS.find((x) => x.value === s.push_new)?.value ?? "new";
const WHAT: Record<string, string> = { "contacts:in": "Contacts imported", "contacts:out": "Contacts exported", "companies:in": "Accounts imported", "activity:out": "Activity exported" };

/** Settings for the sync: people both ways unless the direction is Into Claritia, accounts in, no deals. Only new people become Leads until the owner picks a list or everyone (237). */
function withSync(s: Settings, on: boolean, direction: Direction, activity: boolean): Settings {
  return {
    ...s,
    sync: on,
    direction,
    activity,
    push_new: newLeadsOf(s),
    every_min: EVERY_MIN,
    objects: { ...(s.objects ?? {}), contacts: direction === "in" ? "in" : "both", companies: direction === "out" ? "off" : "in", opportunities: "off" },
  };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <span className="text-[13px] text-ink">{label}</span>
      {children}
    </div>
  );
}

/** How much of Salesforce's daily API allowance is used, with the line where the sync stops for the day. */
function ApiMeter({ used, max, cap }: { used: number; max: number; cap: number }) {
  const share = Math.min(PERCENT, Math.round((used / max) * PERCENT));
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
        <span>API calls today</span>
        <span className="tabular-nums">
          {used.toLocaleString()} of {max.toLocaleString()}
        </span>
      </div>
      <Meter label="API calls today" value={share} max={PERCENT} tone={share >= cap ? "danger" : "data"} stop={cap} />
    </div>
  );
}

export function SalesforceSync({ sb, wsId, sourceId, name, owner, start, onAudience }: { sb: Sb; wsId: string; sourceId: string; name: string; owner: boolean; start?: string | null; onAudience?: (view: string) => void }) {
  const [tab, setTab] = useState<Tab>(isTab(start) ? start : "sync");
  const [logStart, setLogStart] = useState<"all" | "failed">("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // One list was chosen and the list itself not yet.
  const [listing, setListing] = useState(false);
  const q = useQuery(`sf_sync:${sourceId}`, async () => must(await sb.rpc("source_sync_state", { p_id: sourceId })) as State);
  const st = q.data;
  const showLists = listing || st?.settings.push_new === "list";
  const lists = useQuery(showLists ? `sf_lists:${sourceId}` : null, async () => must(await sb.from("lists").select("id, name").eq("workspace_id", wsId).order("name")) as { id: string; name: string }[]);
  if (!st) return <ErrorNote message={q.error ?? ""} onRetry={q.error ? q.reload : undefined} />;
  const s = st.settings;
  const on = s.sync === true;
  const direction: Direction = s.direction ?? "both";
  const activity = s.activity !== false;

  const save = async (next: Settings) => {
    setError("");
    setBusy(true);
    try {
      must(await sb.rpc("source_settings_save", { p_id: sourceId, p_name: name, p_settings: next }));
      // On screen before the controls unlock, so a quick second change builds on this one.
      q.set((prev) => ({ ...prev, settings: next }));
      q.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const syncNow = async () => {
    setError("");
    setBusy(true);
    try {
      must(await sb.rpc("source_sync_now", { p_id: sourceId }));
      q.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** Who becomes a Lead. A list or everyone sends people right away, so the number comes first. */
  const sendNew = async (mode: NewLeads, list?: string) => {
    if (mode === "list" && !list) return setListing(true);
    setError("");
    if (mode !== "new") {
      try {
        const n = must(await sb.rpc("push_new_count", { p_id: sourceId, p_mode: mode, p_list: list ?? null })) as number;
        if (n && !(await askConfirm(`Send ${n.toLocaleString()} ${n === 1 ? "person" : "people"} to Salesforce`, { body: "They're added as Leads, unless Salesforce already has their email.", ok: "Send" }))) return;
      } catch (e) {
        return setError(errorText(e));
      }
    }
    setListing(false);
    await save({ ...s, push_new: mode, push_list: list });
  };

  const cap = s.daily_cap ?? CAP_DEFAULT;
  const api = s.api && s.api.max > 0 ? s.api : null;
  const syncTab = (
    <>
      <Row label="Sync contacts">
        <Toggle label="Sync contacts" on={on} disabled={!owner || busy || !st.allowed} onChange={(v) => void save(withSync(s, v, direction, activity))} />
      </Row>
      {on ? (
        <>
          <Row label="Direction">
            <Segmented<Direction> label="Direction" size="sm" value={direction} options={DIRECTIONS.map((d) => ({ ...d, disabled: !owner || busy }))} onChange={(v) => void save(withSync(s, true, v, activity))} />
          </Row>
          {direction !== "in" ? (
            <Row label="New Leads">
              <Select<NewLeads> ariaLabel="New Leads" value={listing ? "list" : newLeadsOf(s)} disabled={!owner || busy} options={NEW_LEADS} onChange={(v) => void sendNew(v)} />
            </Row>
          ) : null}
          {direction !== "in" && showLists ? (
            <Row label="List">
              <Select<string>
                ariaLabel="List"
                placeholder="Select a list"
                value={listing ? "" : (s.push_list ?? "")}
                disabled={!owner || busy || !lists.data?.length}
                options={(lists.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
                onChange={(v) => void sendNew("list", v)}
              />
            </Row>
          ) : null}
          {direction !== "in" ? (
            <Row label="Activity in Salesforce">
              <Toggle label="Activity in Salesforce" on={activity} disabled={!owner || busy} onChange={(v) => void save(withSync(s, true, direction, v))} />
            </Row>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
            <span className="flex min-w-0 flex-wrap gap-3">
              <span>{st.linked.toLocaleString()} linked</span>
              <span>Last sync {timeAgo(st.last_run_at)}</span>
            </span>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void syncNow()}>
              Sync now
            </Button>
          </div>
          {st.last_error ? <p className="text-[12px] text-danger wrap-break-word">{st.last_error}</p> : null}
          {st.runs.length ? (
            <div className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-0 text-[12px]">
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Record</Th>
                    <Th className="text-right">Saved</Th>
                    <Th className="text-right">Errors</Th>
                  </tr>
                </thead>
                <tbody>
                  {st.runs.map((r) => (
                    <tr key={`${r.started_at}:${r.object}:${r.direction}`} title={r.error ?? undefined}>
                      <Td>{timeAgo(r.started_at)}</Td>
                      <Td>{WHAT[`${r.object}:${r.direction}`] ?? r.object}</Td>
                      <Td className="text-right tabular-nums">{r.written.toLocaleString()}</Td>
                      <Td className={`text-right tabular-nums ${r.errors || r.error ? "text-danger" : ""}`}>{(r.errors || (r.error ? 1 : 0)).toLocaleString()}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}
      {on && api ? <ApiMeter used={api.used} max={api.max} cap={cap} /> : null}
      {on ? (
        <Row label="Daily limit">
          <Select<number>
            ariaLabel="Daily limit"
            value={cap}
            disabled={!owner || busy}
            options={CAPS.map((c) => ({ value: c, label: `${c}% of the API limit` }))}
            onChange={(c) => void save({ ...s, daily_cap: c })}
          />
        </Row>
      ) : null}
    </>
  );
  const panes: Record<Tab, React.ReactNode> = {
    sync: syncTab,
    fields: <SalesforceFields sb={sb} sourceId={sourceId} name={name} owner={owner} settings={s} firstRun={!st.last_run_at} onSaved={q.reload} />,
    log: <SalesforceLog key={logStart} sb={sb} sourceId={sourceId} owner={owner} start={logStart} />,
    health: (
      <SalesforceHealth
        sb={sb}
        sourceId={sourceId}
        onDuplicates={() => onAudience?.("duplicates")}
        onFailures={() => {
          setLogStart("failed");
          setTab("log");
        }}
      />
    ),
  };

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-4 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">Sync</h3>
        {on ? <Badge tone={st.last_error ? "red" : "green"} dot>{st.last_error ? "Error" : "On"}</Badge> : <Badge>Off</Badge>}
      </div>
      <Tabs<Tab>
        inline
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "sync", label: "Sync", icon: <Bolt /> },
          { value: "fields", label: "Fields", icon: <ListIcon /> },
          { value: "log", label: "Log", icon: <History /> },
          { value: "health", label: "Health", icon: <Gauge /> },
        ]}
      />
      {panes[tab]}
      <ErrorNote message={error} />
    </section>
  );
}
