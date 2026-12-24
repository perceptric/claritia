"use client";

// The database kit's board: a column for each option of the group column (status, select or person), cards dragged
// within and between columns, a + at each column's foot, and columns that fold to a narrow strip.

import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { ChevronRight } from "../../Icons";
import { IconButton } from "../ui";
import type { Group } from "@/lib/db/viewQuery";
import { GroupLabel, ValueView } from "./cells/chips";
import { AddLine, RowMenu } from "./parts";
import type { Column, DbProps } from "./types";

const DRAG_PX = 4;
const ICON = 13;
const NO_GROUP = "∅";
const COLUMN = "col:";
const SPLIT = "::";

const groupId = (key: string | null) => key ?? NO_GROUP;
const cardId = (key: string | null, rowId: string) => `${groupId(key)}${SPLIT}${rowId}`;
const isEmpty = (v: unknown) => v === null || v === "" || v === false || (Array.isArray(v) && !v.length);

type CardProps<R extends { id: string }> = { row: R; fields: Column<R>[]; title: Column<R> | undefined; onOpen: (row: R) => void; rowMenu?: DbProps<R>["rowMenu"] };

function CardBody<R extends { id: string }>({ row, fields, title, onOpen, rowMenu }: CardProps<R>) {
  const text = title ? String(title.get(row) ?? "") : row.id;
  const shown = fields.filter((c) => c.render || !isEmpty(c.get(row)));
  return (
    <div className="group/card flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-start gap-1">
        <button type="button" onClick={() => onOpen(row)} className="min-w-0 flex-1 text-left text-[13px] font-medium break-words text-ink hover:underline hover:decoration-line-strong hover:underline-offset-2">
          {title?.render ? title.render(row) : text}
        </button>
        <span className="-my-1 -mr-1 shrink-0 opacity-0 group-hover/card:opacity-100 focus-within:opacity-100">
          <RowMenu label={text} onOpen={() => onOpen(row)} items={rowMenu?.(row) ?? []} />
        </span>
      </div>
      {shown.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-body">
          {shown.map((c) => (
            <span key={c.key} className="inline-flex min-w-0 max-w-full">
              <ValueView col={c} row={row} />
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SortableCard<R extends { id: string }>({ id, movable, ...card }: CardProps<R> & { id: string; movable: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !movable });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded-[10px] bg-card p-2.5 shadow-rest outline-none motion-reduce:transition-none! focus-visible:shadow-focus ${movable ? "cursor-grab touch-none" : ""} ${isDragging ? "opacity-40" : ""}`}
    >
      <CardBody {...card} />
    </div>
  );
}

function BoardColumn<R extends { id: string }>({
  group,
  groupCol,
  folded,
  onFold,
  children,
  ids,
  onAdd,
}: {
  group: Group<R>;
  groupCol: Column<R> | undefined;
  folded: boolean;
  onFold: () => void;
  children: React.ReactNode;
  ids: string[];
  onAdd?: (title: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN}${groupId(group.key)}` });
  const head = (
    <>
      <IconButton label={folded ? "Expand" : "Collapse"} aria-expanded={!folded} onClick={onFold} className="size-6 rounded-sm">
        <ChevronRight size={ICON} className={`transition-transform duration-[150ms] motion-reduce:transition-none ${folded ? "" : "rotate-90"}`} />
      </IconButton>
      <GroupLabel col={groupCol} groupKey={group.key} label={group.label} />
      <span className="text-[12px] text-muted tabular-nums">{group.rows.length}</span>
    </>
  );
  if (folded)
    return (
      <div ref={setNodeRef} className={`flex w-11 shrink-0 flex-col items-center gap-2 rounded-xl py-2 [writing-mode:vertical-lr] ${isOver ? "bg-hover" : "bg-paper"}`}>
        {head}
      </div>
    );
  return (
    <div ref={setNodeRef} className={`flex w-[272px] shrink-0 flex-col gap-2 rounded-xl p-2 transition-colors duration-[150ms] motion-reduce:transition-none ${isOver ? "bg-hover" : "bg-paper"}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-0.5">{head}</div>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-2 flex-col gap-2">{children}</div>
      </SortableContext>
      {onAdd ? <AddLine onAdd={onAdd} /> : null}
    </div>
  );
}

export type DbBoardProps<R extends { id: string }> = {
  groups: Group<R>[];
  groupCol: Column<R> | undefined;
  columns: Column<R>[];
  hidden: string[];
  onOpen: (row: R) => void;
  onMove?: DbProps<R>["onMove"];
  onAdd?: DbProps<R>["onAdd"];
  rowMenu?: DbProps<R>["rowMenu"];
};

export function DbBoard<R extends { id: string }>({ groups, groupCol, columns, hidden, onOpen, onMove, onAdd, rowMenu }: DbBoardProps<R>) {
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [dragging, setDragging] = useState<R | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_PX } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const title = columns.find((c) => c.kind === "title");
  const fields = columns.filter((c) => c.kind !== "title" && c.key !== groupCol?.key && !hidden.includes(c.key));
  const cards = groups.flatMap((g) => g.rows.map((row, i) => ({ id: cardId(g.key, row.id), row, group: g.key, i })));
  const find = (id: unknown) => cards.find((c) => c.id === id);

  const onStart = ({ active }: DragStartEvent) => setDragging(find(active.id)?.row ?? null);
  const onEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const moved = find(active.id);
    if (!onMove || !moved || !over || active.id === over.id) return;
    const overId = String(over.id);
    if (overId.startsWith(COLUMN)) {
      const key = overId.slice(COLUMN.length);
      const group = groups.find((g) => groupId(g.key) === key);
      if (group) onMove(moved.row, { before: null, group: group.key });
      return;
    }
    const target = find(overId);
    if (!target) return;
    // Down within a column lands after the card it's over; anything else lands before it.
    const after = target.group === moved.group && target.i > moved.i;
    const column = cards.filter((c) => c.group === target.group && c.row.id !== moved.row.id);
    const next = after ? column[column.findIndex((c) => c.id === target.id) + 1] : target;
    onMove(moved.row, { before: next ? next.row.id : null, group: target.group });
  };

  const fold = (key: string | null) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(groupId(key))) next.delete(groupId(key));
      else next.add(groupId(key));
      return next;
    });

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex min-h-0 min-w-0 flex-1 items-start gap-3 overflow-x-auto pb-3">
        {groups.map((g) => (
          <BoardColumn key={groupId(g.key)} group={g} groupCol={groupCol} folded={folded.has(groupId(g.key))} onFold={() => fold(g.key)} ids={g.rows.map((r) => cardId(g.key, r.id))} onAdd={onAdd ? (t) => onAdd(t, g.key) : undefined}>
            {g.rows.map((row) => (
              <SortableCard key={row.id} id={cardId(g.key, row.id)} movable={!!onMove} row={row} fields={fields} title={title} onOpen={onOpen} rowMenu={rowMenu} />
            ))}
          </BoardColumn>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging ? (
          <div className="w-[256px] cursor-grabbing rounded-[10px] bg-card p-2.5 shadow-float">
            <CardBody row={dragging} fields={fields} title={title} onOpen={onOpen} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
