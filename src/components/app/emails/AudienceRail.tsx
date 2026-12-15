"use client";

// Audiences' column of views (docs/audiences-clean-plan.md): Everyone; Lists and Segments as small gray labels with a
// + each; the four ready-made views first under Segments (built in, so no menu), then the saved segments; Imports
// and Blocked addresses pinned at the bottom over a hairline. Every row has its icon and, but for the bottom two, its
// count.

import type { AudienceView } from "@/lib/nav";
import { READY_LABEL, READY_VIEWS, type ReadyKey } from "@/lib/emails/audienceWords";
import { Ban, CalendarIcon, EyeOff, FileText, Funnel, ListIcon, MailOpen, Plus, Upload, Users } from "../../Icons";
import { IconButton } from "../ui";

/** A row's icon, in px. */
const ICON = 15;
const READY_ICON: Record<ReadyKey, React.ReactNode> = {
  opened_30: <MailOpen size={ICON} />,
  never_opened: <EyeOff size={ICON} />,
  booked: <CalendarIcon size={ICON} />,
  filled: <FileText size={ICON} />,
};
const count = (x: number) => x.toLocaleString("en-US");

export function AudienceRail({
  view,
  onPick,
  everyone,
  lists,
  segments,
  ready,
  onNewList,
  onNewSegment,
}: {
  view: AudienceView;
  onPick: (v: AudienceView) => void;
  everyone: number | null;
  lists: { id: string; name: string; members: number }[];
  segments: { id: string; name: string; count: number }[];
  ready: Partial<Record<ReadyKey, number>> | null;
  onNewList: () => void;
  onNewSegment: () => void;
}) {
  const row = (v: AudienceView, label: string, icon: React.ReactNode, n: number | null) => (
    <button
      key={v}
      type="button"
      aria-current={view === v ? "page" : undefined}
      onClick={() => onPick(v)}
      className={`flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors duration-[120ms] ${view === v ? "bg-hover font-semibold text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
    >
      <span className="flex shrink-0 text-muted">{icon}</span>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {n != null ? <span className="shrink-0 text-[12.5px] font-normal text-faint tabular-nums">{count(n)}</span> : null}
    </button>
  );
  const group = (label: string, add: string, onAdd: () => void) => (
    <div className="flex items-center px-2 pt-3.5 pb-1">
      <span className="flex-1 text-[12px] font-medium text-muted">{label}</span>
      <IconButton label={add} onClick={onAdd} className="size-6 rounded-sm">
        <Plus size={14} />
      </IconButton>
    </div>
  );
  return (
    <nav aria-label="Views" className="flex shrink-0 flex-col gap-px border-b border-line p-2 md:w-[232px] md:overflow-y-auto md:border-r md:border-b-0">
      {row("everyone", "Everyone", <Users size={ICON} />, everyone)}
      {group("Lists", "New list", onNewList)}
      {lists.map((l) => row(`list:${l.id}`, l.name, <ListIcon size={ICON} />, l.members))}
      {group("Segments", "New segment", onNewSegment)}
      {READY_VIEWS.map((k) => row(`ready:${k}`, READY_LABEL[k], READY_ICON[k], ready?.[k] ?? null))}
      {segments.map((s) => row(`seg:${s.id}`, s.name, <Funnel size={ICON} />, s.count))}
      <div className="mt-4 flex flex-col gap-px border-t border-line-light pt-1.5 md:mt-auto">
        {row("imports", "Imports", <Upload size={ICON} />, null)}
        {row("blocked", "Blocked addresses", <Ban size={ICON} />, null)}
      </div>
    </nav>
  );
}
