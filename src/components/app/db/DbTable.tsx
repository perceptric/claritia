"use client";

// The database kit's table: Th and Td, a sticky header, columns that resize from their right edge, group rows that
// fold, cells edited in place, a "+ New" line, rows dragged by their grip to reorder (and into another group), and only
// the rows on screen drawn, so thousands stay smooth.

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Grip, Pencil } from "../../Icons";
import { IconButton, Td, Th } from "../ui";
import { fitWidths } from "@/lib/db/fitWidths";
import type { Group } from "@/lib/db/viewQuery";
import type { ViewConfig } from "@/lib/campaigns/shape";
import { Cell, TextEdit } from "./cells/Cell";
import { GroupLabel } from "./cells/chips";
import { AddLine, RowMenu } from "./parts";
import type { Column, ColumnKind, DbProps } from "./types";

const ROW_H = 52;
const GROUP_H = 44;
const ADD_H = 44;
const OVERSCAN = 12;
const GRIP_W = 32;
const MENU_W = 44;
const MIN_W = 80;
const DRAG_PX = 4;
const ICON = 13;
const TITLE_W = 320;
const TEXT_W = 220;
const CHIP_W = 140;
const MULTI_W = 200;
const PERSON_W = 170;
const SPAN_W = 230;
const NUMBER_W = 120;
const CHECK_W = 90;
const CUSTOM_W = 160;
/** The grip and ⋯ columns either side of the data. */
const EDGE_COLS = 2;
const WIDTH: Record<ColumnKind, number> = { title: TITLE_W, text: TEXT_W, status: CHIP_W, select: CHIP_W, multi: MULTI_W, person: PERSON_W, date: CHIP_W, dates: SPAN_W, number: NUMBER_W, checkbox: CHECK_W, link: TEXT_W, custom: CUSTOM_W };
/** The table scrolls inside itself, so only the rows on screen are drawn even on a page that grows. */
const MAX_HEIGHT = "calc(100dvh - 180px)";
const NO_GROUP = "∅";

type Item<R> = { type: "group"; id: string; key: string | null; label: string; count: number } | { type: "row"; id: string; row: R; group: string | null } | { type: "add"; id: string; group: string | null };
const sizeOf = (t: Item<unknown>["type"]) => ({ group: GROUP_H, row: ROW_H, add: ADD_H })[t];
const groupId = (key: string | null) => key ?? NO_GROUP;

function TitleCell<R extends { id: string }>({ col, row, onOpen }: { col: Column<R>; row: R; onOpen: (row: R) => void }) {
  const [editing, setEditing] = useState(false);
  const v = col.get(row);
  const text = v === null ? "" : String(v);
  if (editing && col.set)
    return (
      <TextEdit
        label={col.label}
        value={text}
        onCancel={() => setEditing(false)}
        onSave={(t) => {
          setEditing(false);
          if (t.trim()) col.set!(row, t.trim());
        }}
      />
    );
  return (
    <span className="group/title flex min-w-0 items-center gap-1">
      {col.lead?.(row)}
      <button type="button" onClick={() => onOpen(row)} title={text} className="min-w-0 truncate text-left font-medium text-ink hover:underline hover:decoration-line-strong hover:underline-offset-2">
        {col.render ? col.render(row) : text}
      </button>
      {col.set ? (
        <IconButton label="Rename" onClick={() => setEditing(true)} className="size-6 rounded-sm opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100">
          <Pencil size={12} />
        </IconButton>
      ) : null}
    </span>
  );
}

function RowCells<R extends { id: string }>({ row, columns, onOpen }: { row: R; columns: Column<R>[]; onOpen: (row: R) => void }) {
  return (
    <>
      {columns.map((c) => (
        <Td key={c.key} className="overflow-hidden px-2!">
          {c.kind === "title" ? <TitleCell col={c} row={row} onOpen={onOpen} /> : <Cell col={c} row={row} />}
        </Td>
      ))}
    </>
  );
}

function SortableRow<R extends { id: string }>({ id, row, columns, onOpen, rowMenu, movable, label }: { id: string; row: R; columns: Column<R>[]; onOpen: (row: R) => void; rowMenu?: DbProps<R>["rowMenu"]; movable: boolean; label: string }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !movable });
  return (
    <tr ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`group/row bg-card hover:bg-paper motion-reduce:transition-none! ${isDragging ? "relative z-[2] shadow-rest" : ""}`}>
      <Td className="w-8 px-0! pl-1!">
        {movable ? (
          <button ref={setActivatorNodeRef} type="button" aria-label={`Move ${label}`} {...attributes} {...listeners} className="flex size-6 cursor-grab touch-none items-center justify-center rounded-sm text-faint opacity-0 group-hover/row:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100">
            <Grip size={ICON} />
          </button>
        ) : null}
      </Td>
      <RowCells row={row} columns={columns} onOpen={onOpen} />
      <Td className="px-1!">
        <RowMenu label={label} onOpen={() => onOpen(row)} items={rowMenu?.(row) ?? []} />
      </Td>
    </tr>
  );
}

/** A column heading that resizes from its right edge; the new width goes into the view on release. */
function HeadCell<R>({ col, width, onWidth }: { col: Column<R>; width: number; onWidth: (w: number, done: boolean) => void }) {
  return (
    <Th className="relative px-2!">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {col.icon}
        {col.label}
      </span>
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${col.label}`}
        onPointerDown={(e) => {
          e.preventDefault();
          const from = e.clientX;
          const size = (x: number) => Math.max(MIN_W, Math.round(width + x - from));
          const move = (ev: PointerEvent) => onWidth(size(ev.clientX), false);
          const up = (ev: PointerEvent) => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            onWidth(size(ev.clientX), true);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
        className="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-line-strong"
      />
    </Th>
  );
}

export type DbTableProps<R extends { id: string }> = {
  groups: Group<R>[];
  columns: Column<R>[];
  config: ViewConfig;
  onConfig: (next: ViewConfig) => void;
  onOpen: (row: R) => void;
  onMove?: DbProps<R>["onMove"];
  onAdd?: DbProps<R>["onAdd"];
  rowMenu?: DbProps<R>["rowMenu"];
};

export function DbTable<R extends { id: string }>({ groups, columns, config, onConfig, onOpen, onMove, onAdd, rowMenu }: DbTableProps<R>) {
  const scroller = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [live, setLive] = useState<{ key: string; width: number } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_PX } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const grouped = !!config.group;
  const groupCol = columns.find((c) => c.key === config.group);
  const titleCol = columns.find((c) => c.kind === "title");
  const shown = columns.filter((c) => !(config.hidden ?? []).includes(c.key));
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setRoom(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  const widths = fitWidths(
    shown.map((c) => ({ key: c.key, width: c.width ?? WIDTH[c.kind] })),
    { ...config.widths, ...(live ? { [live.key]: live.width } : {}) },
    room - GRIP_W - MENU_W,
  );
  const widthOf = (c: Column<R>) => widths[c.key]!;
  const total = GRIP_W + MENU_W + shown.reduce((n, c) => n + widthOf(c), 0);

  const items = useMemo<Item<R>[]>(() => {
    const parts = groups
      .filter((g) => !grouped || g.rows.length)
      .flatMap((g): Item<R>[] => {
        const head: Item<R>[] = grouped ? [{ type: "group", id: `g:${groupId(g.key)}`, key: g.key, label: g.label, count: g.rows.length }] : [];
        if (folded.has(groupId(g.key))) return head;
        const rows: Item<R>[] = g.rows.map((row) => ({ type: "row", id: `${groupId(g.key)}::${row.id}`, row, group: g.key }));
        const add: Item<R>[] = onAdd && grouped ? [{ type: "add", id: `a:${groupId(g.key)}`, group: g.key }] : [];
        return [...head, ...rows, ...add];
      });
    const end: Item<R>[] = onAdd && !grouped ? [{ type: "add", id: "a:end", group: null }] : [];
    return [...parts, ...end];
  }, [groups, grouped, folded, onAdd]);
  const rowItems = items.filter((i): i is Extract<Item<R>, { type: "row" }> => i.type === "row");

  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer's functions change each render by design; nothing here is memoized on them.
  const virtual = useVirtualizer({ count: items.length, getScrollElement: () => scroller.current, estimateSize: (i) => sizeOf(items[i]!.type), overscan: OVERSCAN, getItemKey: (i) => items[i]!.id });
  const drawn = virtual.getVirtualItems();
  const top = drawn[0]?.start ?? 0;
  const bottom = virtual.getTotalSize() - (drawn.at(-1)?.end ?? 0);

  const onEnd = ({ active, over }: DragEndEvent) => {
    if (!onMove || !over || active.id === over.id) return;
    const from = rowItems.findIndex((i) => i.id === active.id);
    const to = rowItems.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    const moved = rowItems[from]!;
    const target = rowItems[to]!;
    const sameGroup = moved.group === target.group;
    // Down within a group lands after the row it's over; anything else lands before it.
    const after = sameGroup && to > from;
    const next = after ? rowItems.slice(to + 1).find((i) => i.group === target.group && i.row.id !== moved.row.id) : target;
    onMove(moved.row, { before: next ? next.row.id : null, group: target.group });
  };

  const fold = (key: string | null) =>
    setFolded((f) => {
      const next = new Set(f);
      const id = groupId(key);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto overflow-x-auto" style={{ maxHeight: MAX_HEIGHT }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
        <table className="table-fixed border-separate border-spacing-0" style={{ width: total, minWidth: "100%" }}>
          <colgroup>
            <col style={{ width: GRIP_W }} />
            {shown.map((c) => (
              <col key={c.key} style={{ width: widthOf(c) }} />
            ))}
            <col style={{ width: MENU_W }} />
          </colgroup>
          <thead>
            <tr>
              <Th className="px-0!">
                <span className="sr-only">Move</span>
              </Th>
              {shown.map((c) => (
                <HeadCell
                  key={c.key}
                  col={c}
                  width={widthOf(c)}
                  onWidth={(width, done) => {
                    if (!done) return setLive({ key: c.key, width });
                    setLive(null);
                    onConfig({ ...config, widths: { ...config.widths, [c.key]: width } });
                  }}
                />
              ))}
              <Th className="px-0!">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <SortableContext items={rowItems.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <tbody>
              {top > 0 ? <tr aria-hidden="true" style={{ height: top }} /> : null}
              {drawn.map((v) => {
                const it = items[v.index]!;
                if (it.type === "group")
                  return (
                    <tr key={it.id}>
                      <td colSpan={shown.length + EDGE_COLS} className="h-10 border-b border-line-light bg-card px-2">
                        <button type="button" aria-expanded={!folded.has(groupId(it.key))} onClick={() => fold(it.key)} className="press inline-flex min-w-0 items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-hover">
                          <ChevronRight size={ICON} className={`shrink-0 text-muted transition-transform duration-[150ms] motion-reduce:transition-none ${folded.has(groupId(it.key)) ? "" : "rotate-90"}`} />
                          <GroupLabel col={groupCol} groupKey={it.key} label={it.label} />
                          <span className="text-[12px] text-muted tabular-nums">{it.count}</span>
                        </button>
                      </td>
                    </tr>
                  );
                if (it.type === "add")
                  return (
                    <tr key={it.id}>
                      <td colSpan={shown.length + EDGE_COLS} className="h-10 border-b border-line-light px-2">
                        <AddLine onAdd={(title) => onAdd?.(title, it.group)} className="max-w-sm" />
                      </td>
                    </tr>
                  );
                const label = titleCol ? String(titleCol.get(it.row) ?? "") : it.row.id;
                return <SortableRow key={it.id} id={it.id} row={it.row} columns={shown} onOpen={onOpen} rowMenu={rowMenu} movable={!!onMove} label={label} />;
              })}
              {bottom > 0 ? <tr aria-hidden="true" style={{ height: bottom }} /> : null}
            </tbody>
          </SortableContext>
        </table>
      </DndContext>
    </div>
  );
}
