"use client";

// One cell of the table, edited in place by its column's kind: text and links type in place, status, select and multi
// pick from chips, person from the team (Tia with the sparkle), dates from the app's date picker, numbers with − and +,
// and checkboxes. A column without `set` only reads.

import { useState } from "react";
import { Pencil, X } from "../../../Icons";
import { DatePick } from "../../DatePick";
import { Select, type Option as SelectOption } from "../../Select";
import { Checkbox, IconButton, NumberField } from "../../ui";
import type { Column, ColumnKind } from "../types";
import { OptionChip, PersonChip, PersonFace, ValueView } from "./chips";

type CellProps<R> = { col: Column<R>; row: R };
const NUMBER_MAX = 999_999;
const FACE = 18;

const PICKER = "h-7 w-full min-w-0 rounded-sm px-1.5 hover:bg-hover";
const DATE = "h-7! min-w-0 border-transparent! bg-transparent! px-1.5! text-[13px]! font-normal! text-text! hover:bg-hover!";

/** Text that types in place: a click starts, Enter or leaving keeps it, Escape drops it. */
export function TextEdit({ value, onSave, onCancel, label }: { value: string; onSave: (v: string) => void; onCancel: () => void; label: string }) {
  const [text, setText] = useState(value);
  return (
    <input
      autoFocus
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => (text !== value ? onSave(text) : onCancel())}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className="h-7 w-full min-w-0 rounded-md bg-card px-1.5 text-[13px] text-ink shadow-input outline-none"
    />
  );
}

function TextCell<R>({ col, row }: CellProps<R>) {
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
          col.set!(row, t.trim() || null);
        }}
      />
    );
  const shown = col.kind === "link" && text ? (
    <a href={text} target="_blank" rel="noreferrer" title={text} className="block min-w-0 truncate text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
      {text}
    </a>
  ) : (
    <ValueView col={col} row={row} />
  );
  if (!col.set) return shown;
  if (col.kind === "link")
    return (
      <span className="group/cell flex min-w-0 items-center gap-1">
        <span className="min-w-0 flex-1">{shown}</span>
        <IconButton label={`Change ${col.label.toLowerCase()}`} onClick={() => setEditing(true)} className="size-6 rounded-sm opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100">
          <Pencil size={12} />
        </IconButton>
      </span>
    );
  return (
    <button type="button" aria-label={col.label} onClick={() => setEditing(true)} className="flex h-7 w-full min-w-0 items-center rounded-sm px-1.5 text-left hover:bg-hover">
      {shown}
    </button>
  );
}

function OptionCell<R>({ col, row }: CellProps<R>) {
  const opts = col.options ?? [];
  const v = col.get(row);
  const values = Array.isArray(v) ? v : [];
  const menu: SelectOption<string>[] = opts.map((o) => ({ value: o.value, label: o.label, icon: o.icon }));
  if (!col.set) return <ValueView col={col} row={row} />;
  if (col.kind === "multi")
    return <Select ariaLabel={col.label} value="" options={menu} onChange={() => undefined} many={{ values, onChange: (next) => col.set!(row, next) }} shown={values.length ? <ValueView col={col} row={row} /> : " "} down className={PICKER} />;
  const picked = opts.find((o) => o.value === v);
  const clear: SelectOption<string>[] = col.kind === "select" ? [{ value: "", label: "None" }] : [];
  return <Select ariaLabel={col.label} value={typeof v === "string" ? v : ""} options={[...menu, ...clear]} onChange={(next) => col.set!(row, next || null)} shown={picked ? <OptionChip option={picked} /> : " "} down className={PICKER} />;
}

function PersonCell<R>({ col, row }: CellProps<R>) {
  const v = col.get(row);
  const people = col.people ?? [];
  const picked = people.find((p) => p.id === v);
  if (!col.set) return <ValueView col={col} row={row} />;
  const menu: SelectOption<string>[] = [...people.map((p) => ({ value: p.id, label: p.label, icon: <PersonFace person={p} size={FACE} /> })), { value: "", label: "Unassigned" }];
  return <Select ariaLabel={col.label} value={typeof v === "string" ? v : ""} options={menu} onChange={(next) => col.set!(row, next || null)} shown={picked ? <PersonChip person={picked} /> : " "} down className={PICKER} />;
}

function DateCell<R>({ col, row }: CellProps<R>) {
  const v = col.get(row);
  const start = typeof v === "string" ? v.slice(0, "yyyy-mm-dd".length) : "";
  const end = col.getEnd?.(row) ?? "";
  if (!col.set) return <ValueView col={col} row={row} />;
  const span = col.kind === "dates" && col.setEnd;
  return (
    <span className="group/cell flex min-w-0 flex-wrap items-center gap-0.5">
      <DatePick label={span ? `${col.label} start` : col.label} value={start} max={span && end ? end : undefined} placeholder={start ? undefined : ""} onChange={(d) => col.set!(row, d)} className={DATE} />
      {span ? (
        <>
          <span className="text-faint">→</span>
          <DatePick label={`${col.label} end`} value={end} min={start || undefined} placeholder={end ? undefined : ""} onChange={(d) => col.setEnd!(row, d)} className={DATE} />
        </>
      ) : null}
      {start || end ? (
        <IconButton
          label={`Clear ${col.label.toLowerCase()}`}
          onClick={() => {
            col.set!(row, null);
            col.setEnd?.(row, null);
          }}
          className="size-6 rounded-sm opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100"
        >
          <X size={12} />
        </IconButton>
      ) : null}
    </span>
  );
}

function NumberCell<R>({ col, row }: CellProps<R>) {
  const v = col.get(row);
  if (!col.set) return <ValueView col={col} row={row} />;
  return <NumberField label={col.label} value={typeof v === "number" ? v : 0} max={NUMBER_MAX} onChange={(n) => col.set!(row, n)} className="h-7 w-28" />;
}

function CheckboxCell<R>({ col, row }: CellProps<R>) {
  if (!col.set) return <ValueView col={col} row={row} />;
  return <Checkbox label={col.label} on={!!col.get(row)} onChange={(on) => col.set!(row, on)} />;
}

function CustomCell<R>({ col, row }: CellProps<R>) {
  return <ValueView col={col} row={row} />;
}

const EDITORS: Record<ColumnKind, (p: CellProps<never>) => React.ReactNode> = {
  title: TextCell,
  text: TextCell,
  link: TextCell,
  status: OptionCell,
  select: OptionCell,
  multi: OptionCell,
  person: PersonCell,
  date: DateCell,
  dates: DateCell,
  number: NumberCell,
  checkbox: CheckboxCell,
  custom: CustomCell,
};

/** A cell, edited in place when its column can be changed. */
export function Cell<R>({ col, row }: CellProps<R>) {
  const Editor = EDITORS[col.kind] as unknown as (p: CellProps<R>) => React.ReactNode;
  return <Editor col={col} row={row} />;
}
