"use client";

// The database kit's toolbar: Filter (column, rule, value; every filter has to pass), Sort (several), Group, Properties
// (show and hide columns) and a search. All in the app's own popovers and Select; the row wraps on a narrow screen.

import { useState } from "react";
import { ArrowDown, Columns, Funnel, Layers, Plus, Search, X } from "../../Icons";
import { MonthPick } from "../DatePick";
import { Popover } from "../FilterBar";
import { Select, type Option as SelectOption } from "../Select";
import { Button, Checkbox, IconButton, NumberField } from "../ui";
import { groupable, ME, opsFor, WITHIN } from "@/lib/db/viewQuery";
import type { Filter, Sort, ViewConfig, ViewKind } from "@/lib/campaigns/shape";
import type { Column } from "./types";
import { PersonFace } from "./cells/chips";

type AnyColumn = Column<never>;
const FILTER_WIDTH = 460;
const SORT_WIDTH = 340;
const PROPS_WIDTH = 240;
const ICON = 13;
const FACE = 18;
const NUMBER_MAX = 999_999;

/** "is not empty" is the empty rule with the value "false" (viewQuery). */
const FILLED = "filled";
type OpKey = Filter["op"] | typeof FILLED;
const OP_LABEL: Record<OpKey, string> = { is: "is", not: "is not", contains: "contains", empty: "is empty", [FILLED]: "is not empty", within: "is within", before: "is before", after: "is after" };
const NUMBER_OP_LABEL: Partial<Record<OpKey, string>> = { before: "is less than", after: "is more than" };
const WITHIN_LABEL: Record<(typeof WITHIN)[number], string> = { week: "This week", month: "This month", overdue: "Overdue" };
const opKeyOf = (f: Filter): OpKey => (f.op === "empty" && f.value === "false" ? FILLED : f.op);
const filterOf = (field: string, key: OpKey, value?: string): Filter => (key === FILLED ? { field, op: "empty", value: "false" } : { field, op: key, value });

const canFilter = (c: AnyColumn) => c.filterable !== false && c.kind !== "custom";

/** A filter's starting value for a column and rule. */
function firstValue(col: AnyColumn, op: Filter["op"]): string | undefined {
  if (op === "empty") return undefined;
  if (op === "within") return WITHIN[0];
  if (col.kind === "checkbox") return "true";
  if (col.kind === "person") return ME;
  if (col.options?.length) return col.options[0]!.value;
  return "";
}

function ValuePick({ col, filter, onChange }: { col: AnyColumn; filter: Filter; onChange: (v: string) => void }) {
  const value = filter.value ?? "";
  const pick = "h-8 min-w-0 flex-1 rounded-md bg-card px-2.5 shadow-input";
  if (filter.op === "empty") return null;
  if (filter.op === "within") return <Select ariaLabel="When" value={value} options={WITHIN.map((w) => ({ value: w, label: WITHIN_LABEL[w] }))} onChange={onChange} className={pick} />;
  // The month sits in the filter's own popover: a second popover (DatePick's) would close this one on its first click.
  if ((col.kind === "date" || col.kind === "dates") && (filter.op === "before" || filter.op === "after"))
    return (
      <div className="basis-full rounded-lg shadow-input">
        <MonthPick value={value === "today" ? "" : value} onPick={onChange} />
      </div>
    );
  if (col.kind === "number") return <NumberField label="Value" value={Number(value) || 0} max={NUMBER_MAX} onChange={(n) => onChange(String(n))} className="h-8 w-32" />;
  if (col.kind === "checkbox")
    return (
      <Select
        ariaLabel="Value"
        value={value}
        options={[
          { value: "true", label: "Checked" },
          { value: "false", label: "Not checked" },
        ]}
        onChange={onChange}
        className={pick}
      />
    );
  if (col.kind === "person") {
    const people: SelectOption<string>[] = [{ value: ME, label: "Me" }, ...(col.people ?? []).map((p) => ({ value: p.id, label: p.label, icon: <PersonFace person={p} size={FACE} /> }))];
    return <Select ariaLabel="Person" value={value} options={people} onChange={onChange} className={pick} />;
  }
  if (col.options) return <Select ariaLabel="Value" value={value} options={col.options.map((o) => ({ value: o.value, label: o.label, icon: o.icon }))} onChange={onChange} className={pick} />;
  return <input aria-label="Value" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input outline-none" />;
}

function FilterRow({ filter, columns, onChange, onRemove }: { filter: Filter; columns: AnyColumn[]; onChange: (f: Filter) => void; onRemove: () => void }) {
  const col = columns.find((c) => c.key === filter.field);
  if (!col) return null;
  const ops: OpKey[] = opsFor(col.kind).flatMap((op) => (op === "empty" ? ["empty", FILLED] : [op]));
  const labelOf = (op: OpKey) => (col.kind === "number" ? (NUMBER_OP_LABEL[op] ?? OP_LABEL[op]) : OP_LABEL[op]);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Select
        ariaLabel="Property"
        value={filter.field}
        options={columns.map((c) => ({ value: c.key, label: c.label, icon: c.icon }))}
        onChange={(field) => {
          const next = columns.find((c) => c.key === field)!;
          const op = opsFor(next.kind)[0]!;
          onChange(filterOf(field, op, firstValue(next, op)));
        }}
        className="h-8 min-w-0 rounded-md bg-card px-2.5 shadow-input"
      />
      <Select
        ariaLabel="Rule"
        value={opKeyOf(filter)}
        options={ops.map((op) => ({ value: op, label: labelOf(op) }))}
        onChange={(key) => {
          const op = key === FILLED ? "empty" : key;
          const keep = op === filter.op || (op !== "within" && filter.op !== "within" && op !== "empty" && filter.op !== "empty");
          onChange(filterOf(filter.field, key, keep ? filter.value : firstValue(col, op)));
        }}
        className="h-8 min-w-0 rounded-md bg-card px-2.5 shadow-input"
      />
      <ValuePick col={col} filter={filter} onChange={(value) => onChange({ ...filter, value })} />
      <IconButton label="Remove filter" onClick={onRemove} className="size-7 rounded-sm">
        <X size={ICON} />
      </IconButton>
    </div>
  );
}

function SortRow({ sort, columns, onChange, onRemove }: { sort: Sort; columns: AnyColumn[]; onChange: (s: Sort) => void; onRemove: () => void }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Select ariaLabel="Property" value={sort.field} options={columns.map((c) => ({ value: c.key, label: c.label, icon: c.icon }))} onChange={(field) => onChange({ ...sort, field })} className="h-8 min-w-0 flex-1 rounded-md bg-card px-2.5 shadow-input" />
      <Select
        ariaLabel="Direction"
        value={sort.dir}
        options={[
          { value: "asc", label: "Ascending" },
          { value: "desc", label: "Descending" },
        ]}
        onChange={(dir) => onChange({ ...sort, dir })}
        className="h-8 min-w-0 rounded-md bg-card px-2.5 shadow-input"
      />
      <IconButton label="Remove sort" onClick={onRemove} className="size-7 rounded-sm">
        <X size={ICON} />
      </IconButton>
    </div>
  );
}

type Open = { what: "filter" | "sort" | "props"; anchor: HTMLElement } | null;

export function DbToolbar<R>({
  columns,
  config,
  onConfig,
  kind,
  search,
  onSearch,
  actions,
}: {
  columns: Column<R>[];
  config: ViewConfig;
  onConfig: (next: ViewConfig) => void;
  kind: ViewKind;
  search: string;
  onSearch: (s: string) => void;
  actions?: React.ReactNode;
}) {
  const [open, setOpen] = useState<Open>(null);
  const cols = columns as unknown as AnyColumn[];
  const filterCols = cols.filter(canFilter);
  const filters = config.filters ?? [];
  const sorts = config.sort ?? [];
  const hidden = new Set(config.hidden ?? []);
  const toggle = (what: "filter" | "sort" | "props") => (e: React.MouseEvent<HTMLElement>) => setOpen(open?.what === what ? null : { what, anchor: e.currentTarget });
  const groupCols = cols.filter((c) => groupable(c.kind) && (kind !== "board" || c.kind === "status" || c.kind === "select" || c.kind === "person"));
  const groupOptions: SelectOption<string>[] = [...(kind === "board" ? [] : [{ value: "", label: "None" }]), ...groupCols.map((c) => ({ value: c.key, label: c.label, icon: c.icon }))];
  const groupCol = cols.find((c) => c.key === config.group);
  const count = (n: number) => (n ? <span className="text-ink tabular-nums">{n}</span> : null);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Button variant="plain" size="sm" icon={<Funnel size={ICON} />} aria-haspopup="dialog" aria-expanded={open?.what === "filter"} onClick={toggle("filter")}>
        Filter
        {count(filters.length)}
      </Button>
      <Button variant="plain" size="sm" icon={<ArrowDown size={ICON} />} aria-haspopup="dialog" aria-expanded={open?.what === "sort"} onClick={toggle("sort")}>
        Sort
        {count(sorts.length)}
      </Button>
      {kind === "calendar" ? null : (
        <Select
          ariaLabel="Group"
          value={config.group ?? ""}
          options={groupOptions}
          onChange={(group) => onConfig({ ...config, group: group || undefined })}
          shown={
            <span className="inline-flex items-center gap-1.5">
              <Layers size={ICON} />
              {groupCol ? `Group: ${groupCol.label}` : "Group"}
            </span>
          }
          down
          className="press h-7 rounded-sm px-3 text-[12.5px] font-medium text-body hover:bg-hover hover:text-ink"
        />
      )}
      <Button variant="plain" size="sm" icon={<Columns size={ICON} />} aria-haspopup="dialog" aria-expanded={open?.what === "props"} onClick={toggle("props")}>
        Properties
        {count(hidden.size)}
      </Button>
      <label className="flex h-7 min-w-0 flex-1 basis-40 items-center gap-1.5 rounded-sm px-2 text-muted focus-within:text-ink">
        <Search size={ICON} className="shrink-0" />
        <input aria-label="Search" placeholder="Search" value={search} onChange={(e) => onSearch(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
        {search ? (
          <IconButton label="Clear search" onClick={() => onSearch("")} className="size-6 rounded-sm">
            <X size={12} />
          </IconButton>
        ) : null}
      </label>
      {actions ? <span className="flex min-w-0 flex-wrap items-center gap-1.5">{actions}</span> : null}

      {open?.what === "filter" ? (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)} width={FILTER_WIDTH}>
          <div role="dialog" aria-label="Filter" className="flex flex-col gap-2 p-3">
            {filters.map((f, i) => (
              <FilterRow
                key={`${i}-${f.field}`}
                filter={f}
                columns={filterCols}
                onChange={(next) => onConfig({ ...config, filters: filters.map((x, j) => (j === i ? next : x)) })}
                onRemove={() => onConfig({ ...config, filters: filters.filter((_, j) => j !== i) })}
              />
            ))}
            {filterCols.length ? (
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Button
                  variant="plain"
                  size="sm"
                  icon={<Plus size={ICON} />}
                  onClick={() => {
                    const col = filterCols[0]!;
                    const op = opsFor(col.kind)[0]!;
                    onConfig({ ...config, filters: [...filters, filterOf(col.key, op, firstValue(col, op))] });
                  }}
                >
                  Add filter
                </Button>
                {filters.length ? (
                  <Button variant="plain" size="sm" onClick={() => onConfig({ ...config, filters: [] })}>
                    Clear
                  </Button>
                ) : null}
              </span>
            ) : null}
          </div>
        </Popover>
      ) : null}

      {open?.what === "sort" ? (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)} width={SORT_WIDTH}>
          <div role="dialog" aria-label="Sort" className="flex flex-col gap-2 p-3">
            {sorts.map((s, i) => (
              <SortRow key={`${i}-${s.field}`} sort={s} columns={filterCols} onChange={(next) => onConfig({ ...config, sort: sorts.map((x, j) => (j === i ? next : x)) })} onRemove={() => onConfig({ ...config, sort: sorts.filter((_, j) => j !== i) })} />
            ))}
            {filterCols.length ? (
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Button
                  variant="plain"
                  size="sm"
                  icon={<Plus size={ICON} />}
                  onClick={() => {
                    const used = new Set(sorts.map((s) => s.field));
                    const col = filterCols.find((c) => !used.has(c.key)) ?? filterCols[0]!;
                    onConfig({ ...config, sort: [...sorts, { field: col.key, dir: "asc" }] });
                  }}
                >
                  Add sort
                </Button>
              </span>
            ) : null}
          </div>
        </Popover>
      ) : null}

      {open?.what === "props" ? (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)} width={PROPS_WIDTH}>
          <div role="dialog" aria-label="Properties" className="flex flex-col gap-0.5 p-2">
            {cols.map((c) => (
              <Checkbox
                key={c.key}
                on={!hidden.has(c.key)}
                disabled={c.kind === "title"}
                onChange={(on) => onConfig({ ...config, hidden: on ? [...hidden].filter((k) => k !== c.key) : [...hidden, c.key] })}
                className="w-full rounded-md px-2 py-1.5 hover:bg-hover"
              >
                <span className="inline-flex items-center gap-1.5">
                  {c.icon}
                  {c.label}
                </span>
              </Checkbox>
            ))}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
