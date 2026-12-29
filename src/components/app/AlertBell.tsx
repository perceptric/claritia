"use client";

// Alerts for one person (219 user_alerts, docs/campaigns-notion-plan.md N5): someone mentioned you, gave you a task,
// asked you to approve a piece, Tia handed a task back, or a task is late. A bell at the foot of the sidebar with a
// dot while any are unread; a click on one opens it and marks it read.

import { useCallback, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { alertsKey, loadAlerts, loadTeam, readAlerts, teamKey } from "@/lib/campaigns/client";
import type { Alert } from "@/lib/campaigns/shape";
import type { Route } from "@/lib/nav";
import { AtSign, Bell, Check, CheckCircle, Clock, User } from "../Icons";
import { AiMark } from "./Ai";
import { Popover } from "./FilterBar";
import { invalidate, timeAgo, usePoll, useQuery } from "./ui";

const POLL_MS = 60_000;
const WIDTH = 320;
const KIND_WORDS: Record<Alert["kind"], string> = { mention: "mentioned you", assigned: "assigned you a task", approve: "requested your approval", review: "Tia finished", late: "Overdue" };
const ICON_SIZE = 14;
const KIND_ICON: Record<Alert["kind"], React.ReactNode> = {
  mention: <AtSign size={ICON_SIZE} />,
  assigned: <User size={ICON_SIZE} />,
  approve: <CheckCircle size={ICON_SIZE} />,
  review: <AiMark size={ICON_SIZE} />,
  late: <Clock size={ICON_SIZE} />,
};

/** "/campaigns/<id>/task/<task>" → navigate("campaigns", "<id>/task/<task>"), and "/forms/<id>" its form. */
const target = (href: string): { route: Route; id: string } | null => {
  const [, route = "", ...rest] = href.split("/");
  return route === "campaigns" || route === "forms" ? { route, id: rest.join("/") } : null;
};

export function AlertBell({ sb, ws, navigate }: { sb: SupabaseClient; ws: string; navigate: (r: Route, id?: string) => void }) {
  const q = useQuery(alertsKey(ws), () => loadAlerts(sb, ws));
  const team = useQuery(teamKey(ws), () => loadTeam(sb, ws));
  const emails = Object.fromEntries((team.data ?? []).map((m) => [m.user_id, m.email]));
  usePoll(q.reload, true, { every: POLL_MS });
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setAnchor(null), []);
  const unread = q.data?.unread ?? 0;
  const list = q.data?.alerts ?? [];
  const markRead = async (ids?: string[]) => {
    await readAlerts(sb, ws, ids).catch(() => null);
    invalidate(alertsKey(ws));
  };
  const open = (a: Alert) => {
    close();
    if (!a.read) void markRead([a.id]);
    const t = target(a.href);
    if (t) navigate(t.route, t.id);
  };
  const who = (a: Alert) => (a.kind === "review" || a.kind === "late" || !a.actor ? "" : (emails[a.actor] ?? "A team member"));
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications"
        onClick={() => setAnchor(anchor ? null : btn.current)}
        className="press relative rounded-full p-2 text-muted hover:bg-hover hover:text-ink"
      >
        <Bell size={15} />
        {unread ? <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-2 rounded-full bg-danger ring-2 ring-shell" /> : null}
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} width={WIDTH}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
            <span className="flex-1 font-medium text-ink">Notifications</span>
            {unread ? (
              <button type="button" onClick={() => void markRead()} className="press inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[12px] text-muted hover:bg-hover hover:text-ink">
                <Check size={12} />
                Mark all as read
              </button>
            ) : null}
          </div>
          {list.length ? (
            <ul className="py-1">
              {list.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => open(a)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-hover">
                    <span className="mt-0.5 text-muted">{KIND_ICON[a.kind]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body [overflow-wrap:anywhere]">
                        {who(a) ? <span className="font-medium text-ink">{who(a)} </span> : null}
                        {KIND_WORDS[a.kind]}
                        {a.kind === "late" || a.kind === "review" ? ": " : " "}
                        <span className="text-ink">{a.title}</span>
                      </span>
                      <span className="text-[12px] text-faint">{timeAgo(a.at)}</span>
                    </span>
                    {a.read ? null : <span aria-label="Unread" className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-4 text-muted">No notifications yet.</p>
          )}
        </Popover>
      ) : null}
    </>
  );
}
