"use client";

// Small pieces the database kit's views share: the ⋯ row menu, menu rows, the "+ New" line that types a title in place.

import { useState } from "react";
import { MoreHorizontal, Plus } from "../../Icons";
import { MenuIcon } from "../actionIcons";
import { Popover } from "../FilterBar";
import { IconButton } from "../ui";
import type { DbProps } from "./types";

const MENU_WIDTH = 200;

export function MenuRow({ children, onClick, danger = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] break-words hover:bg-hover ${danger ? "text-rose" : "text-ink"}`}>
      {children}
    </button>
  );
}

type RowAction = ReturnType<NonNullable<DbProps<{ id: string }>["rowMenu"]>>[number];

/** The ⋯ beside a row or card: Open, then the screen's own actions. */
export function RowMenu({ label, onOpen, items }: { label: string; onOpen: () => void; items: RowAction[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const all: RowAction[] = [{ label: "Open", onClick: onOpen }, ...items];
  return (
    <>
      <IconButton
        label={`More for ${label}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        className="size-7 rounded-sm"
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(anchor ? null : e.currentTarget);
        }}
      >
        <MoreHorizontal size={15} />
      </IconButton>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={MENU_WIDTH}>
          <div role="menu" aria-label={label} className="flex flex-col p-1">
            {all.map((it) => (
              <MenuRow
                key={it.label}
                danger={it.danger}
                onClick={() => {
                  setAnchor(null);
                  it.onClick();
                }}
              >
                <MenuIcon label={it.label} danger={it.danger} />
                {it.label}
              </MenuRow>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** "+ New" that turns into a title field: Enter adds and stays open for the next, Escape or an empty blur closes. */
export function AddLine({ onAdd, className = "" }: { onAdd: (title: string) => void; className?: string }) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const done = () => {
    setTyping(false);
    setText("");
  };
  if (!typing)
    return (
      <button type="button" onClick={() => setTyping(true)} className={`press inline-flex min-h-8 w-full items-center gap-1.5 rounded-sm px-2 text-left text-[13px] text-muted hover:bg-hover hover:text-ink ${className}`}>
        <Plus size={13} />
        New
      </button>
    );
  return (
    <input
      autoFocus
      aria-label="Title"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => (text.trim() ? (onAdd(text.trim()), done()) : done())}
      onKeyDown={(e) => {
        if (e.key === "Escape") done();
        if (e.key === "Enter" && text.trim()) {
          onAdd(text.trim());
          setText("");
        }
      }}
      className={`h-8 w-full min-w-0 rounded-md bg-card px-2 text-[13px] text-ink shadow-input outline-none placeholder:text-faint ${className}`}
      placeholder="Title"
    />
  );
}
