"use client";

// The row over a list (docs/redesign-plan.md R2, Campaigns and Workflows): tabs with counts on the left, a search box
// on the right, on one hairline. While rows are picked it shows how many and what can be done to them instead.

import { Search, X } from "../../Icons";
import { Button } from "../ui";

export function ListBar({ children, label, className = "" }: { children: React.ReactNode; label?: string; className?: string }) {
  return (
    <div role={label ? "toolbar" : undefined} aria-label={label} className={`flex min-h-[50px] shrink-0 flex-wrap items-center gap-2 border-b border-line py-2 pr-3 pl-4 ${className}`}>
      {children}
    </div>
  );
}

/** A search box for a list: the glass, the words, and a clear button once there's text. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-8 w-full max-w-60 min-w-0 flex-[0_1_240px] items-center gap-2 rounded-md bg-card px-2.5 text-muted shadow-input">
      <Search size={15} className="shrink-0" />
      <input value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onChange("")} placeholder={placeholder} aria-label={placeholder} className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
      {value ? (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-hover hover:text-ink">
          <X size={12} />
        </button>
      ) : null}
    </label>
  );
}

/** The bar while rows are picked: the count, the actions for them, and Clear. */
export function PickedBar({ count, onClear, children, className }: { count: number; onClear: () => void; children?: React.ReactNode; className?: string }) {
  return (
    <ListBar label="Selected" className={className}>
      <span className="text-[13px] font-medium text-ink tabular-nums">{count.toLocaleString("en-US")} selected</span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">{children}</span>
      <Button size="sm" variant="plain" onClick={onClear} className="-mr-1 ml-auto max-sm:px-1.5">
        Clear
      </Button>
    </ListBar>
  );
}

/** "Today", "Dec 18" or "Dec 18, 2025", with the time when asked. */
export function dayWords(iso: string, withTime = false) {
  const d = new Date(iso);
  const now = new Date();
  const today = d.toDateString() === now.toDateString();
  const time = withTime ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  const day = today ? "Today" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  return time ? `${day}, ${time}` : day;
}
