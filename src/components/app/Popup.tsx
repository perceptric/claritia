"use client";

// The one pop-up (CLAUDE.md, Rule: pop-ups for small asks): a card in the middle of the window for a single answer or a
// confirm, opened with askText, askLines, askConfirm and tell (Dialogs.tsx). A strip on top shows what it's about: a
// small picture of what's being made, or the action's icon. Escape, Cancel, the X and a click outside leave it. Set-up
// with steps is a page (Wizard.tsx).

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "../Icons";
import { HUE_TEXT, stageTint, usePageLook } from "./Hue";
import { enter, isTop, NAVIGATE_EVENT } from "./wizardStack";

const LEAVE_MS = 140;
const CAN_FOCUS = "button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]";
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** The card fades as a copy, so the page and its cursor are back at once. */
function fadeCopy(el: HTMLElement) {
  if (still() || typeof el.animate !== "function") return;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-popup");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.style.pointerEvents = "none";
  for (const x of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    for (const a of ["id", "role", "aria-modal", "data-wizard"]) x.removeAttribute(a);
    x.style.animation = "none";
  }
  document.body.append(copy);
  copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: "ease-out", fill: "forwards" }).onfinish = () => copy.remove();
}

export function Popup({ title, body, art, danger = false, wide = false, keep = false, onClose, footer, children }: { title: string; body?: string; /** What the strip on top holds. */ art: React.ReactNode; danger?: boolean; wide?: boolean; /** Something is typed: a click outside doesn't lose it. */ keep?: boolean; onClose: () => void; footer: React.ReactNode; children?: React.ReactNode }) {
  const me = useId();
  const all = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const look = usePageLook();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // The page underneath can't be used; what had the cursor gets it back after.
  const [was] = useState(() => document.activeElement);
  useLayoutEffect(() => enter(me, was), [me, was]);
  useLayoutEffect(() => {
    const el = all.current;
    return () => {
      if (el) fadeCopy(el);
    };
  }, []);
  useEffect(() => {
    const el = card.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    // A name to change is picked whole, so typing replaces it.
    el?.querySelector("input")?.select();
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!isTop(me)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close.current();
      }
      if (e.key !== "Tab" || !card.current) return;
      // Tab goes round the card.
      const stops = [...card.current.querySelectorAll<HTMLElement>(CAN_FOCUS)];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const end = e.shiftKey ? at <= 0 : at === stops.length - 1 || at < 0;
      if (!end || !stops.length) return;
      e.preventDefault();
      stops[e.shiftKey ? stops.length - 1 : 0]!.focus();
    };
    const leave = () => close.current();
    window.addEventListener("keydown", key, true);
    window.addEventListener(NAVIGATE_EVENT, leave);
    window.addEventListener("popstate", leave);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener(NAVIGATE_EVENT, leave);
      window.removeEventListener("popstate", leave);
    };
  }, [me]);

  const inside = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div ref={all} data-popup="" className="fixed inset-0 z-[97] flex items-center justify-center overflow-y-auto p-4" onClick={inside} onMouseDown={inside} onKeyDown={inside}>
      <div aria-hidden="true" className="popup-scrim fixed inset-0 bg-scrim" onMouseDown={(e) => e.preventDefault()} onClick={() => !keep && onClose()} />
      <section ref={card} data-wizard={me} role="dialog" aria-modal="true" aria-label={title} aria-describedby={body ? `${me}b` : undefined} tabIndex={-1} className={`popup-card relative my-auto w-full overflow-hidden rounded-2xl bg-card shadow-modal outline-none ${wide ? "max-w-[480px]" : "max-w-[400px]"}`}>
        <div aria-hidden="true" inert className="relative flex h-[132px] overflow-hidden" style={{ background: danger ? "var(--color-rose-wash)" : stageTint(look) }}>
          {art}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="press absolute top-2.5 right-2.5 flex size-8 items-center justify-center rounded-full bg-card text-body shadow-chip transition-colors duration-[var(--duration-quick)] hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
          <X size={14} />
        </button>
        <div className="flex min-w-0 flex-col p-5">
          <h2 className="text-[18px] leading-6 font-bold tracking-[-0.02em] text-balance [overflow-wrap:anywhere] text-ink">{title}</h2>
          {body ? (
            <p id={`${me}b`} className="mt-1.5 text-[14px] leading-[21px] whitespace-pre-line [overflow-wrap:anywhere] text-muted">
              {body}
            </p>
          ) : null}
          {children ? <div className="mt-4 min-w-0">{children}</div> : null}
          <div className="mt-5 flex min-w-0 flex-wrap-reverse gap-2 [&>button]:h-auto [&>button]:min-h-10 [&>button]:min-w-fit [&>button]:flex-1 [&>button]:py-1.5 [&>button]:whitespace-normal">{footer}</div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/** A picture from a setup page (WizardPictures.tsx), small enough for the strip. */
export function StripPicture({ children }: { children: React.ReactNode }) {
  return <div className="flex h-[240px] w-[182%] shrink-0 origin-top-left scale-55">{children}</div>;
}

/** The action's icon on a white tile. */
export function StripIcon({ danger = false, children }: { danger?: boolean; children: React.ReactNode }) {
  const hue = usePageLook()?.hue;
  return <span className={`popup-icon m-auto flex size-14 items-center justify-center rounded-2xl bg-card shadow-hover ${danger ? "text-rose" : HUE_TEXT[hue ?? "gray"]}`}>{children}</span>;
}
