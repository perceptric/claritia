"use client";

// The Apps page's layout (docs/apps-page.md): one list down the left (all apps, the short ways in, nine shelves, then
// Migrate), and the picked part beside it under its name and a search that always looks through every app. An app shows
// once: one that's connected, or picked in setup, is on top and not on its shelf again below. Switching parts and
// searching happen many times a visit, so nothing here moves in; a card only answers the press.

import { useMemo, type ComponentType } from "react";
import { APP_LINES, findApps, RECOMMENDED, SHELVES, shelfOrder, type AppsPick, type Shelf } from "@/lib/sources/shelves";
import { Bolt, CheckCircle, CheckSquare, BarChart, Columns, Dollar, FileText, FormIcon, Grid, Mail, Search, Star, Upload, Users } from "../../Icons";
import { Select } from "../Select";
import { Button, Empty, Input } from "../ui";
import { AppGroup, ConnectedList, type ConnectedRow } from "./AppPieces";

/** One app: its card, and what sorts and finds it. `on`: connected. */
export type AppItem = { key: string; name: string; shelf: Shelf; on: boolean; card: React.ReactNode };

type Row = { value: AppsPick; label: string; icon: ComponentType<{ size?: number }>; count?: number };
const SHELF_ICONS: Record<Shelf, ComponentType<{ size?: number }>> = { crm: Users, email: Mail, forms: FormIcon, commerce: Dollar, data: Columns, tasks: CheckSquare, files: FileText, analytics: BarChart, ai: Bolt };
const ICON = 15;
const MIGRATE = "Migrate from another platform";
/** Shimmering cards while the connections are read, about a screen of them. */
const WAITING = 12;

export function AppsDirectory({
  items,
  connected,
  finish,
  pick,
  onPick,
  q,
  onSearch,
  onRequest,
  ready,
  error,
  notice,
  migrate,
}: {
  items: AppItem[];
  connected: ConnectedRow[];
  /** Picked in setup and not connected yet. */
  finish: string[];
  pick: AppsPick;
  onPick: (p: AppsPick) => void;
  q: string;
  onSearch: (q: string) => void;
  onRequest: () => void;
  /** What's connected and the plan are read, so nothing jumps once the apps show. */
  ready: boolean;
  /** What failed to load, or null: then nothing says that no app is connected. */
  error: React.ReactNode;
  /** One line over the apps: the plan most of them need. */
  notice: React.ReactNode;
  migrate: React.ReactNode;
}) {
  const words = q.trim();
  const sorted = useMemo(() => shelfOrder(items), [items]);
  const groups: Row[][] = [
    [
      { value: "all", label: "All apps", icon: Grid, count: items.length },
      { value: "recommended", label: "Recommended", icon: Star, count: items.filter((a) => RECOMMENDED.has(a.key)).length },
      { value: "connected", label: "Connected", icon: CheckCircle, count: ready ? connected.length : undefined },
    ],
    SHELVES.map((s) => ({ value: s.id, label: s.label, icon: SHELF_ICONS[s.id], count: items.filter((a) => a.shelf === s.id).length })),
    [{ value: "migrate", label: "Migrate", icon: Upload }],
  ];
  const rows = groups.flat();
  const row = rows.find((r) => r.value === pick)!;
  const go = (p: AppsPick) => {
    onSearch("");
    onPick(p);
  };

  const cards = (list: AppItem[]) => list.map((a) => a.card);
  const found = words ? findApps(sorted, words) : [];
  const waiting = finish.filter((k) => items.some((a) => a.key === k && !a.on));
  const rest = sorted.filter((a) => !a.on && !waiting.includes(a.key));
  const title = words ? "Results" : pick === "migrate" ? MIGRATE : row.label;
  const count = words ? found.length : row.count;

  const body = () => {
    if (!words && pick === "migrate") return migrate;
    if (!ready) return <Waiting />;
    if (words)
      return (
        <>
          {found.length ? <AppGroup label="Results" bare>{cards(found)}</AppGroup> : null}
          <NotListed none={!found.length} onRequest={onRequest} onClear={() => onSearch("")} />
        </>
      );
    if (pick === "connected")
      return connected.length ? (
        <ConnectedList rows={connected} bare />
      ) : error ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <p className="text-[14px] text-muted">No connected apps</p>
          <Button variant="ghost" size="sm" onClick={() => go("all")}>
            Browse apps
          </Button>
        </div>
      );
    if (pick !== "all") return <AppGroup label={row.label} bare>{cards(sorted.filter((a) => (pick === "recommended" ? RECOMMENDED.has(a.key) : a.shelf === pick)))}</AppGroup>;
    return (
      <>
        <ConnectedList rows={connected} />
        {waiting.length ? <AppGroup label="Finish connecting">{cards(items.filter((a) => waiting.includes(a.key)))}</AppGroup> : null}
        {SHELVES.map((s) => {
          const on = rest.filter((a) => a.shelf === s.id);
          return on.length ? <AppGroup key={s.id} label={s.label}>{cards(on)}</AppGroup> : null;
        })}
      </>
    );
  };

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <nav aria-label="Apps" className="hidden shrink-0 border-r border-line p-2 md:block md:w-[220px]">
        <div className="sticky top-2 flex flex-col gap-3">
          {groups.map((g) => (
            <div key={g[0]!.value} className="flex flex-col gap-px">
              {g.map((r) => {
                const on = !words && pick === r.value;
                return (
                  <button
                    key={r.value}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => go(r.value)}
                    className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] focus-visible:shadow-focus ${on ? "bg-hover font-semibold text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
                  >
                    <span className={`flex shrink-0 ${on ? "text-ink" : "text-muted"}`}>
                      <r.icon size={ICON} />
                    </span>
                    <span className="min-w-0 flex-1 break-words">{r.label}</span>
                    {r.count ? <span className="shrink-0 font-normal text-muted tabular-nums">{r.count}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="hidden min-w-0 flex-1 items-baseline gap-2 text-[16px] font-bold tracking-[-0.018em] break-words text-ink md:flex" aria-live="polite">
            {title}
            {count && ready ? <span className="text-[13px] font-medium tracking-normal text-muted tabular-nums">{count}</span> : null}
          </h2>
          {/* On a phone the list is a menu. */}
          <Select<AppsPick>
            value={pick}
            onChange={go}
            ariaLabel="Category"
            className="h-9 w-full rounded-md bg-card px-3 text-[14px] text-ink shadow-input md:hidden"
            options={rows.map((r) => ({ value: r.value, label: r.count ? `${r.label} ${r.count}` : r.label }))}
          />
          <label className="relative flex w-full items-center md:w-64">
            <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
            <Input type="search" value={q} onChange={(e) => onSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onSearch("")} placeholder="Search apps" aria-label="Search apps" className="pl-8 [&::-webkit-search-cancel-button]:hidden" />
          </label>
        </div>
        {error}
        {ready && (words ? found.length : pick !== "connected" && pick !== "migrate") ? notice : null}
        {body()}
      </div>
    </div>
  );
}

/** Under a search: the way to ask for an app that isn't here. */
function NotListed({ none, onRequest, onClear }: { none: boolean; onRequest: () => void; onClear: () => void }) {
  if (none)
    return (
      <Empty
        drawing="nomatch"
        title="No matches"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="ghost" onClick={onClear}>
              Clear search
            </Button>
            <Button variant="ghost" onClick={onRequest}>
              Request app
            </Button>
          </div>
        }
      />
    );
  return (
    <p className="text-[13px] text-muted">
      Not listed{" "}
      <button type="button" onClick={onRequest} className="rounded-sm font-medium text-ink underline-offset-2 hover:underline focus-visible:shadow-focus">
        Request it
      </button>
    </p>
  );
}

function Waiting() {
  return (
    <div aria-busy="true" aria-label="Loading apps" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-x-4 gap-y-1">
      {Array.from({ length: WAITING }, (_, i) => (
        <div key={i} className="flex h-14 items-center gap-3">
          <span className="anim-shimmer size-9 shrink-0 rounded-lg bg-paper-deep" />
          <span className="anim-shimmer h-3 w-28 rounded-full bg-paper-deep" />
        </div>
      ))}
    </div>
  );
}

export const lineOf = (key: string): string | undefined => APP_LINES[key];
