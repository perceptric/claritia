"use client";

// The database kit (docs/campaigns-notion-plan.md N2): one set of rows as a table, a board, a timeline or a calendar,
// under one toolbar. The screen gives rows, columns and the view's config; the kit gives back config changes, moves,
// adds and opens. Saved view tabs live on the screen.

import { useMemo, useState } from "react";
import { applyView } from "@/lib/db/viewQuery";
import type { ViewConfig } from "@/lib/campaigns/shape";
import { Button, Empty } from "../ui";
import { DbBoard } from "./DbBoard";
import { DbCalendar } from "./DbCalendar";
import { DbTable } from "./DbTable";
import { DbTimeline } from "./DbTimeline";
import { DbToolbar } from "./DbToolbar";
import type { Column, DbProps } from "./types";

const BOARD_KINDS: Column<never>["kind"][] = ["status", "select", "person"];

/** The column a board's lanes come from: the view's group when it can make lanes, else the first status, select or person. */
export function boardGroup<R>(columns: Column<R>[], group: string | undefined): Column<R> | undefined {
  const picked = columns.find((c) => c.key === group && BOARD_KINDS.includes(c.kind));
  return picked ?? BOARD_KINDS.map((k) => columns.find((c) => c.kind === k)).find(Boolean);
}

/** The column the timeline and calendar read dates from. */
export const dateColumn = <R,>(columns: Column<R>[], dateKey: string | undefined) => columns.find((c) => c.key === dateKey) ?? columns.find((c) => c.kind === "dates" || c.kind === "date");

export function DbView<R extends { id: string }>({ rows, columns, kind, config, onConfig, onOpen, onMove, onAdd, dateKey, rowMenu, empty, me, actions }: DbProps<R>) {
  const [search, setSearch] = useState("");
  const laneCol = kind === "board" ? boardGroup(columns, config.group) : undefined;
  const dateCol = dateColumn(columns, dateKey);
  const titleCol = columns.find((c) => c.kind === "title");
  const shape = useMemo<ViewConfig>(() => {
    if (kind === "board") return { ...config, group: laneCol?.key };
    if (kind === "calendar") return { ...config, group: undefined };
    return config;
  }, [kind, config, laneCol]);
  const { groups } = useMemo(() => applyView(rows, columns, shape, me, { search }), [rows, columns, shape, me, search]);
  const count = new Set(groups.flatMap((g) => g.rows.map((r) => r.id))).size;
  const narrowed = !!search.trim() || !!config.filters?.length;
  const groupCol = columns.find((c) => c.key === shape.group);

  const body = () => {
    if (!count && narrowed)
      return (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setSearch("");
                onConfig({ ...config, filters: [] });
              }}
            >
              Clear filters
            </Button>
          }
        />
      );
    if (!count && !(onAdd && (kind === "table" || kind === "board"))) return <p className="px-1 py-6 text-[13px] text-muted">{empty ?? "Nothing here yet."}</p>;
    if (kind === "board") return <DbBoard groups={groups} groupCol={laneCol} columns={columns} hidden={config.hidden ?? []} onOpen={onOpen} onMove={onMove} onAdd={onAdd} rowMenu={rowMenu} />;
    if ((kind === "timeline" || kind === "calendar") && !dateCol) return <p className="px-1 py-6 text-[13px] text-muted">No date property.</p>;
    if (kind === "timeline") return <DbTimeline groups={groups} grouped={!!shape.group} groupCol={groupCol} dateCol={dateCol!} titleCol={titleCol} onOpen={onOpen} />;
    if (kind === "calendar") return <DbCalendar rows={groups.flatMap((g) => g.rows)} dateCol={dateCol!} titleCol={titleCol} onOpen={onOpen} />;
    return (
      <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
        <DbTable groups={groups} columns={columns} config={config} onConfig={onConfig} onOpen={onOpen} onMove={onMove} onAdd={onAdd} rowMenu={rowMenu} />
      </div>
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <DbToolbar columns={columns} config={kind === "board" ? shape : config} onConfig={onConfig} kind={kind} search={search} onSearch={setSearch} actions={actions} />
      {body()}
    </div>
  );
}
