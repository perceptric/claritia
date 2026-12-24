"use client";

// The one header every form has (docs/form-ui-plan.md step 1, docs/redesign-plan.md R2): Forms › the name (typed in
// place) with its state, the tabs beside it, each with its icon (Build, Logic, Results, Settings; Sync too on a form
// that reads the site's own form), then Saved, the Studio's tools (Undo, Redo, Preview), Share, the one black button
// that says what to do next (Go live, Publish changes or Share) and, last on the right, the more menu
// (docs/forms-guided.md). Form Studio sits under it. The button opens the form check when it found problems, else the
// list of what goes live.

import { useEffect, useRef, useState } from "react";
import type { Change } from "@/lib/forms/changes";
import type { StudioIssue } from "./studio/studio";
import { Popover } from "../FilterBar";
import { Badge, Spinner, Tabs, type ViewProps } from "../ui";
import { Ic } from "./ic";
import { BTN, EYEBROW, GHOST, GHOST_SM } from "./parts";
import { Tip } from "./tips";

export type FormTab = "build" | "logic" | "submissions" | "share" | "sync" | "settings";
export type HeaderState = "draft" | "live" | "changed" | "offline";
export type HeaderAction = { label: string; onClick: () => void; disabled?: boolean; problems?: number; /** Working: a spinner before the label. */ busy?: boolean };

export function StatePill({ state }: { state: HeaderState }) {
  if (state === "live")
    return (
      <Badge tone="green" dot>
        Live
      </Badge>
    );
  if (state === "changed")
    return (
      <Badge tone="amber" dot>
        Changes not live
      </Badge>
    );
  return (
    <Badge tone={state === "offline" ? "amber" : "gray"} dot>
      {state === "offline" ? "Paused" : "Draft"}
    </Badge>
  );
}

export function FormHeader({
  navigate,
  name,
  onRename,
  state,
  saving,
  tab,
  onTab,
  tabs = true,
  build = true,
  logic = true,
  subs = 0,
  syncDot,
  tools,
  more,
  action,
  actionRef,
}: Pick<ViewProps, "navigate"> & {
  name: string;
  onRename?: (n: string) => void;
  state: HeaderState;
  /** Whether the draft is saving now; left out, no Saved shows (a form that doesn't exist yet). */
  saving?: boolean;
  tab: FormTab;
  onTab: (t: FormTab) => void;
  /** False until the form exists (a new chat in Form Studio): only Build and Logic. */
  tabs?: boolean;
  /** False for a form that reads the site's own form: it has no page to build, and Share is its first tab. */
  build?: boolean;
  /** False while there's no form to show the flow of. */
  logic?: boolean;
  subs?: number;
  syncDot?: string;
  tools?: React.ReactNode;
  more?: React.ReactNode;
  /** Left out on Share once the form is live: that page has its own black button. */
  action?: HeaderAction;
  actionRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const list: { value: FormTab; label: string; count?: number; dot?: string; icon: React.ReactNode }[] = [
    ...(build ? [{ value: "build" as const, label: "Build", icon: <Ic n="build" /> }] : []),
    ...(build && logic ? [{ value: "logic" as const, label: "Logic", icon: <Ic n="branch" /> }] : []),
    ...(tabs
      ? [
          ...(build ? [] : [{ value: "share" as const, label: "Share", icon: <Ic n="share" /> }]),
          { value: "submissions" as const, label: "Results", count: subs, icon: <Ic n="chart" /> },
          // Sending answers to your tools is a part of Settings; a form that reads the site's own form keeps its page.
          ...(build ? [] : [{ value: "sync" as const, label: "Sync", dot: syncDot, icon: <Ic n="sync" /> }]),
          { value: "settings" as const, label: "Settings", dot: build ? syncDot : undefined, icon: <Ic n="gear" /> },
        ]
      : []),
  ];
  // Share sits with the actions on a form with a page; the button says Share once the form is live and unchanged.
  const shareIcon = build && tabs && action?.label !== "Share";
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-line bg-card px-3 py-2">
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1">
        <button type="button" onClick={() => navigate("forms")} className="rounded-sm px-1 py-0.5 text-[13px] text-muted transition-colors duration-[120ms] hover:bg-hover hover:text-ink">
          Forms
        </button>
        <Ic n="chev" className="-rotate-90 text-faint" />
        {onRename ? (
          <NameInput value={name} onChange={onRename} />
        ) : (
          <h1 aria-current="page" className="px-1 text-[16px] leading-normal font-bold tracking-[-0.018em] break-words text-ink">
            {name}
          </h1>
        )}
        {/* The form's state sits by its name, apart from the tabs. */}
        <span data-form-state="" className="ml-1 flex shrink-0 items-center">
          <StatePill state={state} />
        </span>
      </nav>
      {list.length > 1 ? (
        <nav aria-label="Form" className="ml-2 min-w-0 max-[640px]:order-last max-[640px]:ml-0 max-[640px]:w-full">
          <Tabs<FormTab> inline value={tab} onChange={onTab} tabs={list} />
        </nav>
      ) : null}
      <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1">
        {saving !== undefined ? (
          <span className="inline-flex items-center gap-1.5 px-1.5 text-[13px] whitespace-nowrap text-muted max-[1400px]:hidden">
            {saving ? null : <Ic n="check" />}
            {saving ? "Saving" : "Saved"}
          </span>
        ) : null}
        {tools}
        {shareIcon ? (
          <button ref={action ? undefined : actionRef} type="button" data-form-share="" aria-label="Share" title="Share" aria-pressed={tab === "share"} className={`${GHOST} h-[32px] text-[13px] max-[1400px]:w-[32px] max-[1400px]:justify-center max-[1400px]:px-0 ${tab === "share" ? "bg-hover text-ink" : ""}`} onClick={() => onTab("share")}>
            <Ic n="share" />
            <span className="max-[1400px]:hidden">Share</span>
          </button>
        ) : null}
        {action ? (
          <button ref={actionRef} type="button" data-form-action className={`${BTN} ml-1`} disabled={action.disabled} onClick={action.onClick} aria-label={action.problems ? `${action.label}, ${action.problems} ${action.problems === 1 ? "problem" : "problems"} to fix` : undefined}>
            {action.busy ? <Spinner size={12} /> : null}
            {action.label}
            {action.problems ? <span className="-mr-[4px] inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose px-[5px] text-[11px] font-semibold text-card">{action.problems}</span> : null}
          </button>
        ) : null}
        {more}
      </div>
    </header>
  );
}

/**
 * The form check under the button: only what the owner decides (a question, a link, a translation), each with Open
 * to the spot where it's fixed. Layout, contrast, fonts and taps are made right by code, so nothing here asks Tia.
 */
export function FormCheck({ anchor, issues, onGo, onClose }: { anchor: HTMLElement | null; issues: StudioIssue[]; onGo: (where: string) => void; onClose: () => void }) {
  const rows = [...issues].sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
  return (
    <Popover anchor={anchor} onClose={onClose} width={380}>
      <div role="dialog" aria-label="Form check" className="flex flex-col p-[6px]">
        <div className="flex min-h-[34px] items-center gap-[8px] px-[8px]">
          <span className={EYEBROW}>Form check</span>
        </div>
        {rows.length ? (
          rows.map((i, n) => (
            <div key={`${i.text}${n}`} className="grid grid-cols-[8px_minmax(0,1fr)_auto] items-start gap-[10px] border-t border-line px-[8px] py-[9px] text-[13px] leading-[1.45] text-ink">
              <span className={`mt-[5px] size-[8px] rounded-full ${i.level === "error" ? "bg-rose" : "bg-faint"}`} />
              <span>{i.text}</span>
              {i.go ? (
                <button type="button" className={GHOST_SM} onClick={() => (onClose(), onGo(i.go!))}>
                  Open
                </button>
              ) : (
                <span />
              )}
            </div>
          ))
        ) : (
          <div className="border-t border-line px-[8px] py-[10px] text-[13px] text-muted">Nothing to fix</div>
        )}
      </div>
    </Popover>
  );
}

/** What goes live, under the button: each change in words, what to look at first, then the one button that does it. */
export function PublishList({ anchor, live, changes, notes, onGo, onPublish, onClose }: { anchor: HTMLElement | null; live: boolean; changes: Change[]; notes: StudioIssue[]; onGo: (where: string) => void; onPublish: () => void; onClose: () => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} width={340}>
      <div role="dialog" aria-label={live ? "Ready to publish" : "Ready to go live"} data-publish-list="" className="flex flex-col gap-[10px] p-[14px]">
        <div className="flex flex-col gap-[2px]">
          <b className="text-[14px] font-semibold text-ink">{live ? "Ready to publish" : "Ready to go live"}</b>
          <Tip>{live ? "These changes reach everywhere your form is within a minute." : "Once it's live, anyone with the link can fill it in. You can pause it whenever you like."}</Tip>
        </div>
        <ul className="flex flex-col gap-[8px]">
          {changes.map((c) => (
            <li key={c.text} className="flex min-w-0 items-start gap-[8px] text-[13px] leading-[1.45] text-ink">
              <Ic n={c.icon} className="mt-[3px] text-muted" />
              <span className="min-w-0 break-words">{c.text}</span>
            </li>
          ))}
        </ul>
        {notes.length ? (
          <div className="flex flex-col gap-[6px] border-t border-line pt-[10px]">
            <span className={EYEBROW}>Worth a look</span>
            {notes.map((n) => (
              <div key={n.text} className="flex items-start gap-[8px] text-[13px] leading-[1.45] text-body">
                <Ic n="warn" className="mt-[3px] text-butter" />
                <span className="min-w-0 flex-1 break-words">{n.text}</span>
                {n.go ? (
                  <button type="button" className={GHOST_SM} onClick={() => (onClose(), onGo(n.go!))}>
                    Open
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        <button type="button" data-publish-now="" className={`${BTN} w-full justify-center`} onClick={() => (onClose(), onPublish())}>
          <Ic n="up" />
          {live ? "Publish now" : "Go live now"}
        </button>
      </div>
    </Popover>
  );
}

/** The form's name, typed in place in the header. */
function NameInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const box = useRef<HTMLInputElement>(null);
  // A new name from elsewhere (Form Studio's publish) shows unless it's being typed.
  useEffect(() => {
    if (document.activeElement !== box.current) setText(value);
  }, [value]);
  return (
    <input
      ref={box}
      aria-label="Form name"
      value={text}
      maxLength={120}
      size={Math.max(8, text.length)}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim()) onChange(e.target.value.trim());
      }}
      onBlur={() => !text.trim() && setText(value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="h-7 max-w-[40vw] min-w-[60px] rounded-sm bg-transparent px-1 text-[16px] font-semibold tracking-[-0.01em] text-ink outline-none [field-sizing:content] hover:bg-hover focus:bg-hover max-[860px]:max-w-[60vw]"
    />
  );
}
