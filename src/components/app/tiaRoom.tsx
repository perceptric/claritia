"use client";

// Room for Tia (docs/tia-everywhere.md, Room for Tia), so she never covers what's on the page. Folded, her box has a
// foot of its own under the page, always as tall as the box is. Open, her chat is a column beside the page while the
// page keeps enough width, and takes the page's place when it can't. Used by the box on every page (AgentBar) and by
// Campaigns' and Social's own (TiaPanel).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { besidePage } from "./sheetDock";

/** The folded box at the foot. The page ends where it starts (`--tia-foot` in globals.css), as it grows and shrinks. */
export function TiaFoot({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const page = el?.closest("main");
    if (!el || !page) return;
    const fit = () => page.style.setProperty("--tia-foot", `${el.offsetHeight}px`);
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={ref} data-tia-foot="" data-foot="" className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-3 md:px-4 md:pb-4">
      <div className="anim-rise-sm pointer-events-auto w-full max-w-[600px]">{children}</div>
    </div>
  );
}

/**
 * Her open chat: a column on the right, or the whole page area where the page has no room beside it. When a sheet
 * opened after her takes that room, she folds, so the page stays in view beside the sheet; her chat is kept.
 */
export function TiaSide({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [beside, setBeside] = useState(true);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    const page = ref.current?.closest("main");
    if (!page) return;
    let had = false;
    const fit = () => {
      const room = besidePage(page.offsetWidth);
      if (had && !room && document.documentElement.hasAttribute("data-sheet-docked")) return close.current();
      had = room;
      setBeside(room);
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(page);
    return () => seen.disconnect();
  }, []);
  return (
    <aside ref={ref} aria-label={label} data-tia-side={beside ? "beside" : "over"} onKeyDown={(e) => e.key === "Escape" && onClose()} className="anim-rise-sm absolute inset-y-0 right-0 z-40 flex min-w-0 flex-col bg-card">
      {children}
    </aside>
  );
}

/** ⌘K's Ask Tia, and any page's: an event, with words to put in the box when there are some. */
export const ASK_TIA_EVENT = "claritia:ask-tia";
type Ask = (words?: string) => void;
/** The page's own Tia (Campaigns, Social), who answers in place of the one every other page shares: never two at once. */
let pageTia: Ask | null = null;

export function usePageTia(ask: Ask) {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    const mine: Ask = (words) => latest.current(words);
    pageTia = mine;
    return () => {
      if (pageTia === mine) pageTia = null;
    };
  }, []);
}

export function useAskTia(ask: Ask) {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    const on = (e: Event) => (pageTia ?? latest.current)((e as CustomEvent<{ text?: string } | null>).detail?.text);
    window.addEventListener(ASK_TIA_EVENT, on);
    return () => window.removeEventListener(ASK_TIA_EVENT, on);
  }, []);
}
