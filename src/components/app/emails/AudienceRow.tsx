"use client";

// The parts Audiences' two tables share (docs/audiences-calm-ui.md): a row's picture that turns into its checkbox, a
// header that sorts, the class that keeps a row's menu out of sight until the row is pointed at, and the one line of
// facts over a table.

import { Checkbox } from "../ui";

/** A row whose menu and checkbox show when it's pointed at. */
export const ROW = "group/row";
/** A row's … menu: out of sight until the row is pointed at, the menu is reached by keyboard or open. Always there on touch. */
export const ROW_MENU = "inline-flex opacity-0 group-hover/row:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100";

/**
 * A row's icon or avatar, with its checkbox in the same spot: pointing at the row, or picking any row, shows the
 * checkbox instead, so nothing moves. On touch a tap on the picture picks the row.
 */
export function PickSlot({ on, any, label, size, onChange, children }: { on: boolean; /** Some row is picked, so every checkbox shows. */ any: boolean; label: string; size: number; onChange: () => void; children: React.ReactNode }) {
  const show = on || any;
  return (
    <span className="group/slot relative grid shrink-0 place-items-center" style={{ width: size, height: size }} onClick={(e) => e.stopPropagation()}>
      <span aria-hidden="true" className={`flex ${show ? "opacity-0" : "group-hover/row:opacity-0 group-has-[:focus-visible]/slot:opacity-0"}`}>
        {children}
      </span>
      <span className={`absolute inset-0 flex ${show ? "" : "opacity-0 group-hover/row:opacity-100 has-[:focus-visible]:opacity-100"}`}>
        <Checkbox on={on} label={label} onChange={onChange} className="size-full items-center! justify-center" />
      </span>
    </span>
  );
}

/** A header that sorts. Its arrow keeps its place, so the words don't move when the sort does; over numbers it goes before them. */
export function SortHead({ label, on, desc, right = false, onSort }: { label: string; on: boolean; desc: boolean; right?: boolean; onSort: () => void }) {
  const way = desc ? "descending" : "ascending";
  return (
    <button type="button" onClick={onSort} aria-label={on ? `${label}, sorted ${way}` : `Sort by ${label}`} className={`group/sort inline-flex items-center gap-1 rounded-sm whitespace-nowrap hover:text-ink ${right ? "flex-row-reverse" : ""} ${on ? "text-ink" : ""}`}>
      {label}
      <span aria-hidden="true" className={`w-3 text-center text-faint ${on ? "" : "opacity-0 group-hover/sort:opacity-100"}`}>
        {desc ? "↓" : "↑"}
      </span>
    </button>
  );
}

/** The one line over an audience's table: Everyone's numbers, a list's forms and check, or a segment's rules. */
export function InfoBar({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="flex min-h-[48px] min-w-0 shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-2 md:px-6">
      {children}
    </section>
  );
}
