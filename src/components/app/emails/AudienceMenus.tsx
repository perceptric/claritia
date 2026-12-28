"use client";

// Audiences' menus: the … beside an open list or segment, Filter (Tag is), a button that opens a menu (New and Add
// people), and the rows they hold.

import { MenuIcon } from "../actionIcons";
import { useState } from "react";
import { ChevronDown, Funnel, Hash, MoreHorizontal, Plus } from "../../Icons";
import { Popover } from "../FilterBar";
import { Button, IconButton } from "../ui";
import type { TagRow } from "./AudienceSetup";

const n = (x: number) => x.toLocaleString("en-US");

export function MenuRow({ children, onClick, danger = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] break-words hover:bg-hover ${danger ? "text-rose" : "text-ink"}`}>
      {children}
    </button>
  );
}

export type MenuItem = { label: string; icon?: React.ReactNode; run: () => void; danger?: boolean };
/** The menu's width, in px. */
const MENU_WIDTH = 220;

/** A button with a ▾ that opens its menu: New on the table, Add people on a list. */
export function ButtonMenu({ label, icon, items, variant = "primary" }: { label: string; icon?: React.ReactNode; items: (MenuItem | null)[]; variant?: "primary" | "ghost" | "plain" }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const rows = items.filter((i): i is MenuItem => !!i);
  return (
    <>
      <Button variant={variant} aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        {icon}
        {label}
        <ChevronDown size={14} />
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={MENU_WIDTH}>
          <div role="menu" aria-label={label} className="flex flex-col p-1">
            {rows.map((it) => (
              <MenuRow key={it.label} danger={it.danger} onClick={() => (setAnchor(null), it.run())}>
                {it.icon ? <span className="flex shrink-0 text-muted">{it.icon}</span> : <MenuIcon label={it.label} danger={it.danger} />}
                {it.label}
              </MenuRow>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** The … button beside an open list or segment. */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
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
                {it.icon ? <span className="flex shrink-0 text-muted">{it.icon}</span> : <MenuIcon label={it.label} danger={it.danger} />}
                {it.label}
              </MenuRow>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** Import to: a list, or a new one, from a menu under the button. */
export function ImportMenu<L extends { id: string; name: string }>({ anchor, lists, onClose, onPick }: { anchor: HTMLElement; lists: L[]; onClose: () => void; onPick: (l: L | null) => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} width={240}>
      <div role="menu" aria-label="Import to" className="flex flex-col p-1">
        <span className="px-2 py-1.5 text-[12px] font-medium text-muted">Import to</span>
        {lists.map((l) => (
          <MenuRow key={l.id} onClick={() => (onClose(), onPick(l))}>
            {l.name}
          </MenuRow>
        ))}
        <hr className="mx-1 my-1 border-0 border-t border-line" />
        <MenuRow onClick={() => (onClose(), onPick(null))}>
          <Plus size={14} /> New list
        </MenuRow>
      </div>
    </Popover>
  );
}

/** Filter: pick a tag for "Tag is"; Manage tags opens Settings › Tags. */
export function FilterMenu({ tags, onPick, onManage }: { tags: TagRow[]; onPick: (id: string) => void; onManage: () => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="press inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium text-body hover:bg-hover hover:text-ink aria-expanded:bg-hover aria-expanded:text-ink"
      >
        <Funnel size={14} /> Filter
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
