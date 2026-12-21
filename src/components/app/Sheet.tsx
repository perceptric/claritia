"use client";

// The one side sheet (docs/unify-plan.md 2.2): a record's details, a form or wizard, history, versions or a test, in a
// panel on the right with round corners, a title and an X, a body that scrolls, and an optional footer. Where the
// window has room it docks beside the page, which moves over to make room, so nothing of the page is covered and a
// click on the page (another row, say) still works. On narrower windows it slides in over the page with a scrim, and a
// click outside closes it. Escape closes it either way, unless a dialog is open on top of it.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "../Icons";
import { IconButton } from "./ui";
import { docks } from "./sheetDock";

// Open docked sheets and their widths: the page moves over by the widest.
const open = new Map<symbol, number>();
function sync() {
  const root = document.documentElement;
  if (!open.size) {
    root.removeAttribute("data-sheet-docked");
    root.style.removeProperty("--sheet-w");
    return;
  }
  root.setAttribute("data-sheet-docked", "");
  root.style.setProperty("--sheet-w", `${Math.max(...open.values())}px`);
}

const reduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function Sheet({
  title,
  onClose,
  children,
  footer,
  head,
  actions,
  wide = false,
  width,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Shown instead of the plain title (an avatar and two lines, say); `title` stays the dialog's name. */
  head?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  /** Its own width in px (Routing's drawers are 620), instead of the two standard ones. */
  width?: number;
}) {
  const ref = useRef<HTMLElement>(null);
  const w = width ?? (wide ? 760 : 480);
  const [docked, setDocked] = useState(false);
  useLayoutEffect(() => {
    const fit = () => setDocked(docks(w, window.innerWidth));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [w]);
  useLayoutEffect(() => {
    if (!docked) return;
    const me = Symbol("sheet");
    open.set(me, w);
    sync();
    return () => {
      open.delete(me);
      sync();
    };
  }, [docked, w]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced() || typeof el.animate !== "function") return;
    el.animate(
      [
        { transform: "translateX(24px)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="listbox"]'))
        return;
      // Only the top one closes: a dialog over a docked sheet takes Escape first.
      const modal = [...document.querySelectorAll('[aria-modal="true"]')];
      if (modal.some((d) => d !== ref.current && !d.hasAttribute("data-sheet")))
        return;
      const sheets = [...document.querySelectorAll("[data-sheet]")];
      if (sheets[sheets.length - 1] !== ref.current) return;
      onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <>
      {docked ? null : (
        <div
          className="anim-fade fixed inset-0 z-[80] bg-scrim"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        ref={ref}
        data-sheet=""
        role="dialog"
        aria-modal={docked ? undefined : "true"}
        aria-label={title}
        style={width ? { maxWidth: width } : undefined}
        className={`fixed inset-y-2 right-2 z-[81] flex w-[calc(100%-1rem)] flex-col overflow-hidden rounded-2xl bg-card ${docked ? "shadow-rest" : "shadow-rest shadow-float"} ${width ? "" : wide ? "max-w-[760px]" : "max-w-[480px]"}`}
      >
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-5 py-2">
          <div className="min-w-0 flex-1">
            {head ?? (
              <h2 className="truncate text-[16px] font-semibold tracking-[-0.02em] text-ink">
                {title}
              </h2>
            )}
          </div>
          {actions}
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={15} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-paper px-5 py-3">
            {footer}
          </div>
        ) : null}
      </aside>
    </>
  );
}
