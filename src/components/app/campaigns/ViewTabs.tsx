"use client";

// The saved views over one list (219 campaign_views): a tab for each, + to add a table, board, timeline or
// calendar, and the open view's menu to rename or delete it. Views are the team's: everyone sees the same ones.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rankBetween } from "@/lib/rank";
import { addView, removeView, saveView, viewsKey } from "@/lib/campaigns/client";
import type { SavedView, ViewConfig, ViewKind, ViewScope } from "@/lib/campaigns/shape";
import { CalendarIcon, Columns, Grid, ListIcon, Plus } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { ButtonMenu, MoreMenu } from "../emails/AudienceMenus";
import { errorText, invalidate } from "../ui";

const ICON = 14;
export const VIEW_ICON: Record<ViewKind, React.ReactNode> = {
  table: <ListIcon size={ICON} />,
  board: <Columns size={ICON} />,
  timeline: <Grid size={ICON} />,
  calendar: <CalendarIcon size={ICON} />,
};
const KIND_NAME: Record<ViewKind, string> = { table: "Table", board: "Board", timeline: "Timeline", calendar: "Calendar" };

export function ViewTabs({ sb, ws, scope, plan, views, current, onPick, kinds = ["table", "board", "timeline", "calendar"] }: { sb: SupabaseClient; ws: string; scope: ViewScope; plan?: string; views: SavedView[]; current: string; onPick: (id: string) => void; kinds?: ViewKind[] }) {
  const key = viewsKey(ws, scope, plan ?? "");
  const [error, setError] = useState("");
  const open = views.find((v) => v.id === current) ?? views[0];
  const run = async (f: () => Promise<unknown>) => {
    setError("");
    try {
      await f();
    } catch (e) {
      setError(errorText(e));
    }
    invalidate(key);
  };
  const add = (kind: ViewKind) =>
    void run(async () => {
      const position = rankBetween(views.at(-1)?.position ?? null, null);
      const made = await addView(sb, ws, scope, plan ?? null, { name: KIND_NAME[kind], kind, config: open?.config ?? {}, position });
      onPick(made.id);
    });
  const rename = async (v: SavedView) => {
    const name = (await askText("Rename view", { initial: v.name, ok: "Rename" }))?.trim();
    if (name) await run(() => saveView(sb, v.id, { name }));
  };
  const remove = async (v: SavedView) => {
    if (await askConfirm(`Delete the view ${v.name}?`, { ok: "Delete", danger: true })) await run(() => removeView(sb, v.id));
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1 border-b border-line">
      <div role="tablist" aria-label="Views" className="flex min-w-0 flex-wrap items-center gap-1">
        {views.map((v) => {
          const on = v.id === open?.id;
          return (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onPick(v.id)}
              className={`-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 px-2 text-[13px] whitespace-nowrap transition-colors duration-[150ms] ${on ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {VIEW_ICON[v.kind]}
              {v.name}
            </button>
          );
        })}
      </div>
      <ButtonMenu label="Add view" icon={<Plus size={ICON} />} variant="ghost" items={kinds.map((k) => ({ label: KIND_NAME[k], icon: VIEW_ICON[k], run: () => add(k) }))} />
      <span className="flex-1" />
      {error ? <span className="text-[12px] text-danger">{error}</span> : null}
      {open ? (
        <MoreMenu
          label="View options"
          items={[
            { label: "Rename", run: () => void rename(open) },
            ...kinds.filter((k) => k !== open.kind).map((k) => ({ label: `Show as ${KIND_NAME[k].toLowerCase()}`, icon: VIEW_ICON[k], run: () => void run(() => saveView(sb, open.id, { kind: k })) })),
            ...(views.length > 1 ? [{ label: "Delete", danger: true, run: () => void remove(open) }] : []),
          ]}
        />
      ) : null}
    </div>
  );
}

/** Saves a view's filters, sorts and group as they change, a moment after the last change. */
export function useViewConfig(sb: SupabaseClient, view: SavedView | undefined) {
  const [local, setLocal] = useState<Record<string, ViewConfig>>({});
  const [timer, setTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const SAVE_MS = 600;
  const config = view ? (local[view.id] ?? view.config) : {};
  const set = (next: ViewConfig) => {
    if (!view) return;
    setLocal((m) => ({ ...m, [view.id]: next }));
    if (timer) clearTimeout(timer);
    const save = async () => {
      try {
        await saveView(sb, view.id, { config: next });
      } catch {
        // The view keeps working from what's on screen; the next change saves again.
      }
    };
    setTimer(setTimeout(() => void save(), SAVE_MS));
  };
  return [config, set] as const;
}
