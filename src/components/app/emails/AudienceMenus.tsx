"use client";

// Audiences' menus: the … beside an open list or segment, + Filter (Tag is), and the rows they hold.

import { useState } from "react";
import { Hash, MoreHorizontal, Plus } from "../../Icons";
import { Popover } from "../FilterBar";
import { IconButton } from "../ui";
import type { TagRow } from "./AudienceSetup";

const n = (x: number) => x.toLocaleString("en-US");

export function MenuRow({ children, onClick, danger = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] break-words hover:bg-hover ${danger ? "text-rose" : "text-ink"}`}>
      {children}
    </button>
  );
}

/** The … button beside an open list or segment. */
export function MoreMenu({ label, items }: { label: string; items: { label: string; run: () => void; danger?: boolean }[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton label={label} aria-haspopup="menu" aria-expanded={!!anchor} className="rounded-sm" onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <MoreHorizontal size={16} />
      </IconButton>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={200}>
          <div role="menu" aria-label={label} className="flex flex-col p-1">
            {items.map((it) => (
              <MenuRow key={it.label} danger={it.danger} onClick={() => (setAnchor(null), it.run())}>
                {it.label}
              </MenuRow>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** + Filter: pick a tag for "Tag is"; Manage tags opens Settings › Tags. */
export function FilterMenu({ tags, onPick, onManage }: { tags: TagRow[]; onPick: (id: string) => void; onManage: () => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="press inline-flex h-7 items-center gap-1.5 rounded-sm border border-dashed border-line-strong px-2.5 text-[12.5px] font-medium text-body transition-colors duration-[120ms] hover:bg-hover hover:text-ink"
      >
        <Plus size={13} /> Filter
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div role="menu" aria-label="Filter" className="flex flex-col p-1">
            <span className="px-2 py-1.5 text-[12px] font-medium text-muted">Tag is</span>
            {tags.map((t) => (
              <MenuRow key={t.id} onClick={() => (setAnchor(null), onPick(t.id))}>
                <Hash size={13} />
                <span className="min-w-0 flex-1 break-words">{t.name}</span>
                <span className="text-[12px] text-faint tabular-nums">{n(t.count)}</span>
              </MenuRow>
            ))}
            {!tags.length ? <span className="px-2 py-1.5 text-[13px] text-muted">No tags yet</span> : null}
            <hr className="mx-1 my-1 border-0 border-t border-line" />
            <MenuRow onClick={() => (setAnchor(null), onManage())}>Manage tags</MenuRow>
          </div>
        </Popover>
      ) : null}
    </>
  );
}
