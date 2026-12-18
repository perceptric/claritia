"use client";

// The two-way Salesforce sync on Salesforce's sheet in Apps (docs/salesforce-sync-plan.md, 220): Sync on or off,
// which way people move, activity on the records, Sync now, and how the last runs went.

import { useState } from "react";
import { Badge, Button, ErrorNote, errorText, must, Segmented, Td, Th, timeAgo, Toggle, useQuery, type ViewProps } from "../ui";

type Sb = ViewProps["sb"];
type Direction = "both" | "in" | "out";
type Settings = Record<string, unknown> & { sync?: boolean; direction?: Direction; activity?: boolean; objects?: Record<string, string> };
type Run = { object: string; direction: "in" | "out"; started_at: string; written: number; errors: number; error: string | null };
type State = { status: string; settings: Settings; last_run_at: string | null; last_error: string | null; allowed: boolean; linked: number; runs: Run[] };

const EVERY_MIN = 5;
const DIRECTIONS: { value: Direction; label: string }[] = [
  { value: "both", label: "Both ways" },
  { value: "in", label: "Into Claritia" },
  { value: "out", label: "Into Salesforce" },
];
const WHAT: Record<string, string> = { "contacts:in": "People in", "contacts:out": "People out", "companies:in": "Accounts in", "activity:out": "Activity out" };

/** Settings for the sync: people both ways unless the direction is Into Claritia, accounts in, no deals. */
function withSync(s: Settings, on: boolean, direction: Direction, activity: boolean): Settings {
  return {
    ...s,
    sync: on,
    direction,
    activity,
    push_new: "all",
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

export function SalesforceSync({ sb, sourceId, name, owner }: { sb: Sb; sourceId: string; name: string; owner: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery(`sf_sync:${sourceId}`, async () => must(await sb.rpc("source_sync_state", { p_id: sourceId })) as State);
  const st = q.data;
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

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-4 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">Sync</h3>
        {on ? <Badge tone={st.last_error ? "red" : "green"} dot>{st.last_error ? "Error" : "On"}</Badge> : <Badge>Off</Badge>}
      </div>
      <Row label="Sync people">
        <Toggle label="Sync people" on={on} disabled={!owner || busy || !st.allowed} onChange={(v) => void save(withSync(s, v, direction, activity))} />
      </Row>
      {on ? (
        <>
          <Row label="Direction">
            <Segmented<Direction> label="Direction" size="sm" value={direction} options={DIRECTIONS.map((d) => ({ ...d, disabled: !owner || busy }))} onChange={(v) => void save(withSync(s, true, v, activity))} />
          </Row>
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
                    <Th>When</Th>
                    <Th>What</Th>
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
      <ErrorNote message={error} />
    </section>
  );
}
