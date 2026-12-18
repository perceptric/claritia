"use client";

// The layer the editor's `/` and `@` menus draw in: Tiptap's suggestion plugin tells React where the menu goes and
// what was typed, and React draws it beside the caret, above the page, with arrows, Enter and a click to pick.

import type { Range } from "@tiptap/core";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** What an open suggestion holds: the words after its key, where they sit, and the caret's box. */
export type SuggestOpen = {
  query: string;
  range: Range;
  rect: DOMRect | null;
  /** Mentions insert through the plugin's own command; the `/` menu runs its own. */
  command: (attrs: Record<string, unknown>) => void;
};
export type KeyHandler = (e: KeyboardEvent) => boolean;
/** How the plugin reaches React: `set` opens, moves or shuts the menu; `key` gets arrows, Enter and Tab, which go
 * to whatever the open menu gave `listen`. */
export type Bridge = { set: (s: SuggestOpen | null) => void; key: KeyHandler; listen: (fn: KeyHandler | null) => void };

/** A bridge whose keys go to the last handler a menu gave it. */
export function makeBridge(set: (s: SuggestOpen | null) => void): Bridge {
  const held: { fn: KeyHandler | null } = { fn: null };
  return {
    set,
    key: (e) => held.fn?.(e) ?? false,
    listen: (fn) => {
      held.fn = fn;
    },
  };
}

/** The plugin's render hooks, all passed through the bridge (a ref, so the editor is made once). */
export function suggestRender(bridge: Bridge) {
  const snap = (p: SuggestionProps): SuggestOpen => ({ query: p.query, range: p.range, rect: p.clientRect?.() ?? null, command: p.command });
  return () => ({
    onStart: (p: SuggestionProps) => bridge.set(snap(p)),
    onUpdate: (p: SuggestionProps) => bridge.set(snap(p)),
    onExit: () => bridge.set(null),
    onKeyDown: ({ event }: SuggestionKeyDownProps) => bridge.key(event),
  });
}

export const MENU_WIDTH = 280;
const MENU_MAX = 340;
const GAP = 6;
const EDGE = 8;

/** Arrow keys move through `count` rows and wrap; Enter and Tab pick. Returns the key handler and the row in focus. */
export function useMenuKeys(bridge: Bridge, count: number, pick: (i: number) => void, resetOn: unknown) {
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState(resetOn);
  // A new query or list starts again at the top.
  if (seen !== resetOn) {
    setSeen(resetOn);
    setActive(0);
  }
  const at = count ? Math.min(active, count - 1) : 0;
  useLayoutEffect(() => {
    bridge.listen((e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!count) return true;
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((at + step + count) % count);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        if (!count) return false;
        pick(at);
        return true;
      }
      return false;
    });
    return () => bridge.listen(null);
  });
  return [at, setActive] as const;
}

/** The menu's box: under the caret, or above it when there's more room there; it scrolls inside the screen. */
export function FloatMenu({ rect, label, children }: { rect: DOMRect | null; label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  if (!rect || typeof document === "undefined") return null;
  const below = window.innerHeight - rect.bottom - GAP - EDGE;
  const above = rect.top - GAP - EDGE;
  const up = below < MENU_MAX && above > below;
  const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - MENU_WIDTH - EDGE));
  const place: React.CSSProperties = up ? { bottom: window.innerHeight - rect.top + GAP, maxHeight: Math.min(MENU_MAX, above) } : { top: rect.bottom + GAP, maxHeight: Math.min(MENU_MAX, below) };
  return createPortal(
    <div
      ref={box}
      role="listbox"
      aria-label={label}
      // Clicks pick a row without taking the caret out of the page.
      onMouseDown={(e) => e.preventDefault()}
      style={{ position: "fixed", left, width: MENU_WIDTH, ...place }}
      className="anim-rise-sm z-[95] overflow-y-auto rounded-xl bg-card p-1 text-[13px] shadow-rest"
    >
      {children}
    </div>,
    document.body,
  );
}

/** One row: its icon, its label and an optional line under it. The row in focus scrolls into view. */
export function MenuRow({ icon, label, sub, active, onPick, onHover, trail, tile = true }: { icon: React.ReactNode; label: string; sub?: string; active: boolean; onPick: () => void; onHover: () => void; trail?: React.ReactNode; tile?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <button ref={ref} type="button" role="option" aria-selected={active} onClick={onPick} onMouseMove={onHover} className={`flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-ink ${active ? "bg-hover" : ""}`}>
      <span className={`flex size-7 shrink-0 items-center justify-center ${tile ? "rounded-sm bg-card text-body shadow-chip" : ""}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words">{label}</span>
        {sub ? <span className="block text-[12px] break-words text-muted">{sub}</span> : null}
      </span>
      {trail}
    </button>
  );
}

/** A small gray heading over a group of rows, under a hairline when it isn't the first. */
export function MenuHead({ children, first = false }: { children: React.ReactNode; first?: boolean }) {
  return <div className={`px-2 pt-2 pb-1 text-[12px] font-medium text-muted ${first ? "" : "mt-1 border-t border-line"}`}>{children}</div>;
}

/** A glyph for blocks that have no drawing (H1, H2, 1.). */
export function Glyph({ children }: { children: string }) {
  return <span className="text-[11px] leading-none font-semibold">{children}</span>;
}

/** Words match when every word typed starts a word of the label or its keywords. */
export function matches(query: string, ...texts: string[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = texts.join(" ").toLowerCase();
  return q.split(" ").filter(Boolean).every((w) => hay.includes(w));
}
