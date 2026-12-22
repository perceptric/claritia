"use client";

// The one place the app asks something (CLAUDE.md, Rule: no pop-ups): a page of its own in the page panel, beside the
// sidebar, laid out like Visitors' setup: what's being set up and how far along on top, Back, one question in large
// type, its answer, then the next step bottom left. Set-up with several questions asks one a step. Back, Escape and a
// click in the sidebar leave it. The page underneath stays as it was, so leaving brings it back unchanged.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "../Icons";
import { enter, isTop, NAVIGATE_EVENT } from "./wizardStack";
import { Badge } from "./ui";

type Box = { left: number; top: number; right: number; bottom: number; full: boolean };
const EDGE = 8;
const WIDE_FROM = 768;

/** The page panel's place in the window; the whole window over a full-screen editor, or where there's no panel. */
function pageBox(): Box {
  const main = document.querySelector("main[data-page]");
  if (!main || document.querySelector("[data-full]")) return { left: 0, top: 0, right: 0, bottom: 0, full: true };
  const r = main.getBoundingClientRect();
  const edge = window.innerWidth >= WIDE_FROM ? EDGE : 0;
  return { left: r.left, top: r.top, right: edge, bottom: edge, full: false };
}

/** The bar across the top: how far through set-up. */
export function Progress({ value }: { value: number }) {
  return (
    <div role="progressbar" aria-label="Set-up progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="mt-3 h-1 w-full overflow-hidden rounded-full bg-chip">
      <div className="h-full rounded-full bg-ink transition-[width] duration-[var(--duration-calm)] ease-out motion-reduce:transition-none" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** One step: one question in large type, one line under it, what to answer, then the next step bottom left. */
export function WizardScreen({ art, title, sub, foot, children }: { art?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; foot?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      {art ? <div className="mb-5">{art}</div> : null}
      <h2 className="text-[26px] leading-8 font-semibold tracking-[-0.025em] [overflow-wrap:anywhere] text-ink">{title}</h2>
      {sub ? <div className="mt-2 text-[14px] leading-6 whitespace-pre-line [overflow-wrap:anywhere] text-muted">{sub}</div> : null}
      {children ? <div className="mt-7 min-w-0">{children}</div> : null}
      {foot ? <div className="mt-8 flex min-w-0 flex-wrap items-center gap-2">{foot}</div> : null}
    </div>
  );
}

/** A choice card: picked has the black ring, like a picked tab. */
export function Choice({
  on,
  disabled = false,
  onPick,
  icon,
  title,
  tag,
  sub,
  end,
}: {
  on: boolean;
  disabled?: boolean;
  onPick: () => void;
  icon: React.ReactNode;
  title: string;
  tag?: string;
  sub?: React.ReactNode;
  end?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onPick}
      className={`flex min-h-16 w-full items-center gap-3.5 rounded-xl px-4 py-3.5 text-left transition-[box-shadow,background-color] duration-[var(--duration-quick)] disabled:cursor-not-allowed disabled:opacity-55 ${on ? "bg-paper shadow-focus" : "bg-card shadow-rest hover:shadow-hover"}`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${on ? "bg-card text-ink shadow-chip" : "bg-chip text-body"}`}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[13.5px] font-medium text-ink">{title}</span>
          {tag ? <Badge>{tag}</Badge> : null}
        </span>
        {sub ? <span className="text-[12.5px] text-muted">{sub}</span> : null}
      </span>
      {end}
      <span
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-full ${on ? "bg-ink" : "shadow-outline"}`}
        aria-hidden="true"
      >
        {on ? <span className="size-1.5 rounded-full bg-card" /> : null}
      </span>
    </button>
  );
}

const WIDTH = { md: "max-w-[520px]", wide: "max-w-[760px]", full: "max-w-[1040px]" };

export type WizardProps = {
  /** The question, in large type. */
  title: string;
  /** Its name for screen readers, when the question alone doesn't say what this is. */
  label?: string;
  sub?: React.ReactNode;
  art?: React.ReactNode;
  /** What's being set up, top left ("Add domain"). */
  name?: string;
  /** Top right: the domain or list this is about. */
  about?: React.ReactNode;
  /** The step this is, from 1, of how many: draws the bar across the top. */
  step?: number;
  of?: number;
  /** Leaves the wizard. */
  onClose: () => void;
  /** To the step before; without it Back leaves. */
  onBack?: () => void;
  /** The buttons, the next step first. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  size?: keyof typeof WIDTH;
  /** Has an address of its own, so moving to another address isn't its business. */
  routed?: boolean;
  /** Over any other wizard: a question asked from inside one. */
  over?: boolean;
};

export function Wizard({ title, label, sub, art, name, about, step, of, onClose, onBack, footer, children, size = "md", routed = false, over = false }: WizardProps) {
  const ref = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const me = useId();
  const close = useRef(onClose);
  const back = useRef(onBack);
  useEffect(() => {
    close.current = onClose;
    back.current = onBack;
  });

  useLayoutEffect(() => {
    const fit = () => setBox(pageBox());
    fit();
    const main = document.querySelector("main[data-page]");
    const watch = new ResizeObserver(fit);
    if (main) watch.observe(main);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  // The page underneath can't be tabbed into; what had the cursor gets it back after.
  useLayoutEffect(() => enter(me), [me]);
  // Each step starts at its top, with the cursor in it.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    ref.current?.scrollTo({ top: 0 });
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[autofocus], input:not([type=hidden]):not(:disabled), textarea") ?? ref.current)?.focus({ preventScroll: true });
  }, [title, step, box === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !isTop(me) || document.querySelector('[role="listbox"], [role="menu"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      (back.current ?? close.current)();
    };
    // Before anything else hears it, so a side sheet or an editor below doesn't close too.
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [me]);
  useEffect(() => {
    if (routed) return;
    const left = () => close.current();
    window.addEventListener(NAVIGATE_EVENT, left);
    window.addEventListener("popstate", left);
    return () => {
      window.removeEventListener(NAVIGATE_EVENT, left);
      window.removeEventListener("popstate", left);
    };
  }, [routed]);

  if (!box) return null;
  const head = name || about || of;
  return createPortal(
    <section
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label ?? title}
      tabIndex={-1}
      data-wizard=""
      style={{ left: box.left, top: box.top, right: box.right, bottom: box.bottom, zIndex: over ? 97 : 90 }}
      // A click inside is the wizard's own, not the page's that React has around it.
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`fixed overflow-x-hidden overflow-y-auto bg-card outline-none ${box.full ? "" : "md:rounded-xl md:shadow-rest"}`}
    >
      <div className="flex flex-col items-center px-5 pt-6 pb-16 sm:px-6">
        <div className={`w-full ${size === "full" ? WIDTH.full : WIDTH.wide}`}>
          {head ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-[13px] font-medium break-words text-ink">{name}</span>
              {about ? <span className="min-w-0 text-[12.5px] [overflow-wrap:anywhere] text-muted">{about}</span> : null}
            </div>
          ) : null}
          {step && of ? <Progress value={step / of} /> : null}
          <div className={head ? "mt-4 h-8" : "h-8"}>
            <button
              type="button"
              aria-label="Back"
              onClick={onBack ?? onClose}
              className="flex size-8 items-center justify-center rounded-full text-body transition-colors duration-[var(--duration-quick)] hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none"
            >
              <ArrowLeft size={16} />
            </button>
          </div>
          <div ref={body} key={`${step ?? ""}${title}`} className={`anim-rise-sm mx-auto mt-2 w-full ${WIDTH[size]}`}>
            <WizardScreen art={art} title={title} sub={sub} foot={footer}>
              {children}
            </WizardScreen>
          </div>
        </div>
      </div>
    </section>,
    document.body,
  );
}
