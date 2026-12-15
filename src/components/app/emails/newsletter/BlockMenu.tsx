"use client";

// The writer's block menu (docs/transactional-newsletter-v4-plan.md K1): opened by `/` at the start of an empty line or
// by a + button. The app's own menu: a search box, icons, arrow keys and Enter. The list and its search live in
// src/lib/newsletters/blockMenu.ts.

import { useEffect, useMemo, useRef, useState } from "react";
import { menuItems, menuSearch, type MenuItem } from "@/lib/newsletters/blockMenu";
import * as Icons from "../../../Icons";

type IconProps = { size?: number };
const ICON_SIZE = 15;
const MENU_WIDTH = 288;
const MENU_HEIGHT = 360;
const EDGE = 8;
const GAP_ABOVE = 16;
const SEARCH_ICON = 14;

export function menuIcon(name: string, size = ICON_SIZE) {
  const all = Icons as unknown as Record<string, ((p: IconProps) => React.ReactNode) | undefined>;
  const Icon = all[name] ?? all.Box;
  return Icon ? <Icon size={size} /> : null;
}

/** Where the menu opens: under the point, kept inside the window. */
function place(at: { x: number; y: number }) {
  const w = typeof window === "undefined" ? MENU_WIDTH : window.innerWidth;
  const h = typeof window === "undefined" ? MENU_HEIGHT : window.innerHeight;
  const left = Math.max(EDGE, Math.min(at.x, w - MENU_WIDTH - EDGE));
  const top = at.y + MENU_HEIGHT + EDGE > h ? Math.max(EDGE, at.y - MENU_HEIGHT - GAP_ABOVE) : at.y + EDGE;
  return { left, top };
}

export function BlockMenu({ at, owner, onPick, onClose }: { at: { x: number; y: number }; owner: boolean; onPick: (item: MenuItem) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const all = useMemo(() => menuItems(), []);
  const found = useMemo(() => menuSearch(all, query, owner), [all, query, owner]);
  const list = useRef<HTMLDivElement>(null);
  const pos = place(at);

  useEffect(() => {
    list.current?.querySelector(`[data-at="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const keys: Record<string, () => void> = {
    ArrowDown: () => setActive((a) => (found.length ? (a + 1) % found.length : 0)),
    ArrowUp: () => setActive((a) => (found.length ? (a - 1 + found.length) % found.length : 0)),
    Enter: () => {
      const item = found[active];
      if (item) onPick(item);
    },
    Escape: onClose,
    Tab: () => setActive((a) => (found.length ? (a + 1) % found.length : 0)),
  };

  const groups = found.reduce<{ name: string; items: { item: MenuItem; at: number }[] }[]>((out, item, at) => {
    const last = out[out.length - 1];
    if (last && last.name === item.group && !query) return [...out.slice(0, -1), { ...last, items: [...last.items, { item, at }] }];
    return [...out, { name: query ? "" : item.group, items: [{ item, at }] }];
  }, []);

  return (
    <div className="fixed inset-0 z-[80]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Add a block"
        style={{ left: pos.left, top: pos.top, width: MENU_WIDTH }}
        className="anim-rise-sm fixed flex max-h-[360px] flex-col overflow-hidden rounded-xl bg-card shadow-float"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 pt-3 pb-2">
          <span className="text-faint">{menuIcon("Search", SEARCH_ICON)}</span>
          <input
            autoFocus
            value={query}
            placeholder="Search blocks"
            aria-label="Search blocks"
            role="combobox"
            aria-expanded="true"
            aria-controls="block-menu-list"
            aria-activedescendant={found[active] ? `block-${found[active]!.id}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              const run = keys[e.key];
              if (!run) return;
              e.preventDefault();
              run();
            }}
            className="h-8 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint"
          />
        </div>
        <div ref={list} id="block-menu-list" role="listbox" aria-label="Blocks" className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
          {found.length ? null : <p className="px-2.5 py-3 text-[13px] text-muted">No block by that name.</p>}
          {groups.map((g, gi) => (
            <div key={`${g.name}-${gi}`} role="group" aria-label={g.name || "Results"}>
              {g.name ? <p className="px-2.5 pt-2 pb-1 text-[11.5px] font-medium text-faint">{g.name}</p> : null}
              {g.items.map(({ item, at: i }) => (
                <button
                  key={item.id}
                  id={`block-${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  data-at={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => onPick(item)}
                  className={`flex w-full min-w-0 items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-[13.5px] ${i === active ? "bg-hover text-ink" : "text-body"}`}
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-paper-deep text-body">{menuIcon(item.icon)}</span>
                  <span className="min-w-0 break-words">{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
