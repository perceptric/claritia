"use client";

// The editor's one top bar (docs/email-editor-framer.md): Back and the name, undo and redo, the pointer tools and zoom
// (put here by canvas/Surface.tsx through `onTools`), Desktop, Both or Phone, light or dark, the mail app it's shown as,
// then who's here, saving, Search and the email's own actions. It wraps on a narrow window.

import { useState } from "react";
import type { Client } from "@/lib/design/props";
import { Check, ChevronDown, ChevronLeft, Devices, Eye, Monitor, Moon, Phone, Redo, Search, Sun, Undo } from "../../../Icons";
import { Popover } from "../../FilterBar";
import type { ViewMode } from "./boards";

export const MAIL_APPS: { id: Client | null; label: string }[] = [
  { id: null, label: "Original" },
  { id: "gmail", label: "Gmail" },
  { id: "apple", label: "Apple Mail" },
  { id: "outlook", label: "Outlook for Windows" },
  { id: "outlookcom", label: "Outlook.com" },
  { id: "yahoo", label: "Yahoo Mail" },
];
const VIEWS = [
  { id: "desktop", label: "Desktop", Icon: Monitor },
  { id: "both", label: "Desktop and mobile", Icon: Devices },
  { id: "phone", label: "Phone", Icon: Phone },
] as const;

type Step = { can: boolean; label: string | null; run: () => void };

export function TopBar({
  back,
  name,
  onRename,
  undo,
  redo,
  onTools,
  mode,
  onMode,
  dark,
  onDark,
  client,
  onClient,
  onSearch,
  state,
  children,
}: {
  back: { label: string; onClick: () => void };
  name: string;
  onRename?: (name: string) => void;
  undo: Step;
  redo: Step;
  onTools: (el: HTMLElement | null) => void;
  mode: ViewMode;
  onMode: (m: ViewMode) => void;
  dark: boolean;
  /** Left out when no email is picked to show dark. */
  onDark?: () => void;
  client: Client | null;
  onClient: (c: Client | null) => void;
  onSearch: () => void;
  /** Who's here, saving, and what couldn't be saved. */
  state: React.ReactNode;
  children: React.ReactNode;
}) {
  const [naming, setNaming] = useState<string | null>(null);
  const [apps, setApps] = useState<HTMLElement | null>(null);
  const icon = "flex size-8 shrink-0 items-center justify-center rounded-full text-body hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-35";
  const keep = () => {
    const n = naming?.trim();
    setNaming(null);
    if (n && n !== name) onRename?.(n.slice(0, 120));
  };
  const rule = <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-line md:block" />;
  return (
    <header data-canvas-top="" className="relative z-[7] flex min-h-[52px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-card px-3 py-1.5 shadow-[0_1px_0_var(--color-line)]">
      <div className="flex min-w-0 basis-full flex-wrap items-center gap-1 md:flex-1">
        <button type="button" aria-label={`Back to ${back.label}`} title={back.label} onClick={back.onClick} className={icon}>
          <ChevronLeft size={16} />
        </button>
        {naming !== null ? (
          <input
            autoFocus
            aria-label="Name"
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onBlur={keep}
            onKeyDown={(e) => {
              if (e.key === "Enter") keep();
              else if (e.key === "Escape") setNaming(null);
            }}
            className="h-8 w-[240px] min-w-0 rounded-md bg-input px-2 text-[14px] font-semibold text-ink shadow-input outline-none"
          />
        ) : onRename ? (
          <h1 className="min-w-0">
            <button type="button" title="Rename" onClick={() => setNaming(name)} className="min-w-0 rounded-sm px-1.5 py-1 text-left text-[14px] font-semibold break-words text-ink hover:bg-hover">
              {name}
            </button>
          </h1>
        ) : (
          <h1 className="min-w-0 px-1.5 text-[14px] font-semibold break-words text-ink">{name}</h1>
        )}
        {rule}
        <button type="button" aria-label="Undo" title={undo.label ? `Undo ${undo.label} (⌘Z)` : "Undo (⌘Z)"} disabled={!undo.can} onClick={undo.run} className={icon}>
          <Undo size={15} />
        </button>
        <button type="button" aria-label="Redo" title={redo.label ? `Redo ${redo.label} (⇧⌘Z)` : "Redo (⇧⌘Z)"} disabled={!redo.can} onClick={redo.run} className={icon}>
          <Redo size={15} />
        </button>
      </div>
      <div role="group" aria-label="View" className="flex min-w-0 flex-wrap items-center gap-1">
        <span ref={onTools} className="flex min-w-0 flex-wrap items-center" />
        {rule}
        <div role="radiogroup" aria-label="Size" className="flex items-center gap-0.5 rounded-sm bg-paper-deep p-0.5">
          {VIEWS.map(({ id, label, Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} aria-label={label} title={label} onClick={() => onMode(id)} className={`flex h-7 w-8 items-center justify-center rounded-sm transition-colors duration-[140ms] ${mode === id ? "bg-tile text-ink shadow-tile" : "text-muted hover:text-ink"}`}>
              <Icon size={15} />
            </button>
          ))}
        </div>
        <button type="button" aria-label={dark ? "Light" : "Dark"} aria-pressed={dark} title={dark ? "Show light" : "Show dark"} disabled={!onDark} onClick={onDark} className={icon}>
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button type="button" aria-haspopup="menu" aria-label="Preview as" title="Preview in an email client" onClick={(e) => setApps(apps ? null : e.currentTarget)} className={`flex h-8 items-center gap-1.5 rounded-sm px-2 text-[13px] font-medium hover:bg-hover ${client ? "text-ink shadow-picked" : "text-body hover:text-ink"}`}>
          <Eye size={14} />
          {client ? MAIL_APPS.find((a) => a.id === client)!.label : null}
          <ChevronDown size={11} className="text-muted" />
        </button>
      </div>
      <div className="flex min-w-0 basis-full flex-wrap items-center gap-1.5 md:flex-1 md:justify-end">
        {state}
        <button type="button" aria-label="Search, ⌘K" title="Search (⌘K)" onClick={onSearch} className={icon}>
          <Search size={15} />
        </button>
        {children}
      </div>
      {apps ? (
        <Popover anchor={apps} onClose={() => setApps(null)} width={220}>
          <div role="menu" aria-label="Preview as" className="flex flex-col p-1" data-canvas-ui="">
            {MAIL_APPS.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitemradio"
                aria-checked={client === a.id}
                onClick={() => {
                  setApps(null);
                  onClient(a.id);
                }}
                className="flex min-h-8 items-center justify-between gap-3 rounded-md px-2.5 py-1 text-left text-[13px] text-ink hover:bg-hover"
              >
                {a.label}
                {client === a.id ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </header>
  );
}
