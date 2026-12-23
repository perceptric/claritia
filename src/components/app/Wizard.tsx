"use client";

// The one place the app asks something (CLAUDE.md, Rule: no pop-ups): a page of its own in the page panel, beside the
// sidebar, laid out like Visitors' setup: Back, what's being set up and how far along on top, then one question in
// large type, its answer and the next step bottom left. Beside it, a stage in the section's own tint always holds a
// picture of what's being made, in the team's own logo and name, which fills in as the answers come
// (WizardPictures.tsx, BrandLook.tsx). Set-up with several questions asks one a step. Back, Escape and a click in the
// sidebar leave it. The page underneath stays as it was.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "../Icons";
import { enter, isTop, NAVIGATE_EVENT, panelBox, type PanelBox } from "./wizardStack";
import { HueTile, usePageLook } from "./Hue";
import { NamePicture } from "./WizardPictures";
import { Badge } from "./ui";

/** How far through set-up: a bar a step, filled up to this one. */
function Steps({ step, of }: { step: number; of: number }) {
  return (
    <div role="progressbar" aria-label="Set-up progress" aria-valuemin={0} aria-valuemax={of} aria-valuenow={step} aria-valuetext={`Step ${step} of ${of}`} className="flex shrink-0 items-center gap-1.5">
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className="h-1 w-7 overflow-hidden rounded-full bg-data-soft">
          <span className={`block h-full origin-left rounded-full bg-data transition-transform duration-[var(--duration-slow)] ease-out motion-reduce:transition-none ${i < step ? "" : "scale-x-0"}`} />
        </span>
      ))}
    </div>
  );
}

/** One step: one question in large type, one line under it, what to answer, then the next step bottom left. */
export function WizardScreen({ art, title, sub, foot, children }: { art?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; foot?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      {art ? <div className="mb-6">{art}</div> : null}
      <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.035em] text-balance [overflow-wrap:anywhere] text-ink @[520px]:text-[34px] @[520px]:leading-[40px]">{title}</h2>
      {sub ? <div className="mt-3 text-[16px] leading-6 whitespace-pre-line [overflow-wrap:anywhere] text-muted">{sub}</div> : null}
      {children ? <div className="mt-8 min-w-0 [&_label>input]:h-11 [&_label>input]:px-3.5 [&_label>input]:text-[14px]">{children}</div> : null}
      {foot ? <div className="mt-9 flex min-w-0 flex-wrap items-center gap-2.5 [&>a]:h-10 [&>a]:rounded-md [&>a]:px-4.5 [&>a]:text-[14px] [&>button]:h-10 [&>button]:rounded-md [&>button]:px-4.5 [&>button]:text-[14px]">{foot}</div> : null}
    </div>
  );
}

/**
 * The page around a step: the bar on top (Back, what this is, how far along), the question, and the stage beside it
 * from 880px of room; narrower, the question has the page to itself.
 * `quiet` is a small question on its own, in the middle of the page under its section's icon.
 */
export function WizardFrame({ name, about, step, of, onBack, stage, size = "md", quiet = false, stageLive = false, mark, end, stepKey, bodyRef, children }: { name?: React.ReactNode; about?: React.ReactNode; step?: number; of?: number; onBack?: () => void; stage?: React.ReactNode; size?: keyof typeof WIDTH; quiet?: boolean; stageLive?: boolean; /** In place of the section's icon and name, on pages outside the app. */ mark?: React.ReactNode; end?: React.ReactNode; stepKey: string; bodyRef?: React.Ref<HTMLDivElement>; children: React.ReactNode }) {
  const look = usePageLook();
  const tint = look && look.hue !== "gray" ? `color-mix(in oklab, var(--color-${look.hue}-wash) var(--stage-tint), var(--color-card))` : "var(--color-paper-deep)";
  const what = name ?? look?.name;
  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <div className="flex min-h-14 min-w-0 shrink-0 items-center gap-3 px-3 py-2">
        {onBack ? (
          <button type="button" aria-label="Back" onClick={onBack} className="flex size-9 shrink-0 items-center justify-center rounded-full text-body transition-colors duration-[var(--duration-quick)] hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5 ${onBack ? "" : "pl-2"}`}>
          {mark ?? (
            <>
              {look && !quiet ? <HueTile hue={look.hue} size={22}>{look.icon}</HueTile> : null}
              <span className="text-[14px] font-medium break-words text-ink">{what}</span>
            </>
          )}
          {about ? <span className="min-w-0 text-[13px] [overflow-wrap:anywhere] text-muted">{about}</span> : null}
        </div>
        {step && of && of > 1 ? <span className="pr-2"><Steps step={step} of={of} /></span> : null}
        {end}
      </div>
      <div className={`flex min-h-0 flex-1 ${stage ? "gap-2 @[880px]:pr-3 @[880px]:pb-3" : ""}`}>
        <div className={`flex min-h-0 min-w-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-5 @[520px]:px-10 ${quiet ? "pb-28" : "pt-8 pb-16 @[520px]:pt-[clamp(32px,9vh,104px)]"}`}>
          <div ref={bodyRef} key={stepKey} className={`anim-rise-sm w-full ${WIDTH[quiet ? "sm" : size]} ${quiet ? "my-auto" : ""}`}>
            {quiet && look ? <HueTile hue={look.hue} size={48} className="mb-6">{look.icon}</HueTile> : null}
            {children}
          </div>
        </div>
        {stage ? (
          <div aria-hidden={!stageLive || undefined} inert={!stageLive} data-stage="" className={`hidden min-w-0 overflow-hidden rounded-lg ${size === "wide" || size === "full" ? "w-[36%] shrink-0 @[1040px]:flex" : "flex-1 @[880px]:flex"}`} style={{ background: tint }}>
            {stage}
          </div>
        ) : null}
      </div>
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
          <span className="text-[14px] font-medium text-ink">{title}</span>
          {tag ? <Badge>{tag}</Badge> : null}
        </span>
        {sub ? <span className="text-[13px] text-muted">{sub}</span> : null}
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

/** A Select on a setup page: the height and look of the inputs beside it. */
export const SELECT = "h-11 w-full rounded-md bg-card px-3.5 text-[14px] text-ink shadow-input";

const WIDTH = { sm: "max-w-[440px]", md: "max-w-[480px]", lg: "max-w-[600px]", wide: "max-w-[760px]", full: "max-w-[1040px]" };

/** The room a page needs to have its picture beside the words (the frame's own 880px). */
const STAGE_FROM = 880;

export type WizardProps = {
  /** The question, in large type. */
  title: string;
  /** Its name for screen readers, when the question alone doesn't say what this is. */
  label?: string;
  sub?: React.ReactNode;
  art?: React.ReactNode;
  /** A picture of what's being made, beside the question (WizardPictures.tsx). Every setup has one: without it, their logo and name. `false` on a page that is pictures already (a gallery). */
  stage?: React.ReactNode;
  /** The picture is a real preview that can be clicked. Where there's no room beside the words it goes under them. */
  stageLive?: boolean;
  /** What's being set up, top left ("Add domain"); the section's name without it. */
  name?: string;
  /** Beside the name: the domain or list this is about. */
  about?: React.ReactNode;
  /** The step this is, from 1, of how many: draws a bar a step, top right. */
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

export function Wizard({ title, label, sub, art, stage, stageLive = false, name, about, step, of, onClose, onBack, footer, children, size = "md", routed = false, over = false }: WizardProps) {
  const ref = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<PanelBox | null>(null);
  const me = useId();
  const close = useRef(onClose);
  const back = useRef(onBack);
  useEffect(() => {
    close.current = onClose;
    back.current = onBack;
  });

  useLayoutEffect(() => {
    const fit = () => setBox(panelBox());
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
    el.parentElement?.scrollTo({ top: 0 });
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
  const picture = stage ?? (over ? undefined : <NamePicture />);
  const under = stageLive && window.innerWidth - box.left - box.right < STAGE_FROM;
  return createPortal(
    <section
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label ?? title}
      tabIndex={-1}
      data-wizard={me}
      style={{ left: box.left, top: box.top, right: box.right, bottom: box.bottom, zIndex: over ? 97 : 90 }}
      // A click inside is the wizard's own, not the page's that React has around it.
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`fixed overflow-hidden bg-card outline-none ${box.full ? "" : "md:rounded-xl md:shadow-rest"}`}
    >
      <WizardFrame name={name} about={about} step={step} of={of} onBack={onBack ?? onClose} stage={under ? undefined : picture} stageLive={stageLive} size={size} quiet={over && !stage} stepKey={`${step ?? ""}${title}`} bodyRef={body}>
        <WizardScreen art={art} title={title} sub={sub} foot={footer}>
          {children}
        </WizardScreen>
        {under ? <div className="mt-8 flex h-[560px] overflow-hidden rounded-lg bg-paper-deep">{picture}</div> : null}
      </WizardFrame>
    </section>,
    document.body,
  );
}
