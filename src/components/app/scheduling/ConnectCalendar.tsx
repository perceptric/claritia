"use client";

// Calendars in Scheduling: a calendar that needs signing in again gets one slim 52 px line across the top of the work
// area with Reconnect; with none connected, Meeting types opens on Connect a calendar (ConnectCalendarButton), a black
// button with a menu of Google Calendar and Outlook. There is no setup line.

import { useState } from "react";
import { CalendarIcon } from "../../Icons";
import { Popover } from "../FilterBar";
import { NetworkLogo } from "../NetworkLogo";
import { Button, ErrorNote, errorText, postJson, type ViewProps } from "../ui";
import { PROVIDERS, useMyCalendars } from "../meetings/MyCalendar";

const CALENDARS = PROVIDERS.filter((p) => p.id !== "zoom");
/** The short names the banner uses. */
const SHORT: Record<string, string> = { google: "Google Calendar", microsoft: "Outlook" };

/** Your calendar accounts in this workspace, or null while they load. */
export function useCalendarAccounts(p: Pick<ViewProps, "sb" | "session" | "ws">) {
  const q = useMyCalendars(p);
  return { ...q, data: q.data?.accounts ?? null };
}

/** Starts a provider's sign-in; it comes back to Availability, Calendars. */
export async function connectCalendar(session: ViewProps["session"], ws: string, provider: string) {
  const r = await postJson<{ url?: string }>(session, "/api/calendar/connect", { workspaceId: ws, provider });
  if (r.url) window.location.assign(r.url);
}

/** The Reconnect line: shown only while a calendar needs signing in again. */
export function ConnectCalendar(props: Pick<ViewProps, "sb" | "session" | "ws">) {
  const accounts = useCalendarAccounts(props);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const cals = (accounts.data ?? []).filter((a) => a.provider !== "zoom");
  const stale = cals.find((a) => a.status === "reconnect");
  if (!stale) return null;
  const go = async (provider: string) => {
    setBusy(provider);
    setError("");
    try {
      await connectCalendar(props.session, props.ws.id, provider);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const shown = CALENDARS.filter((p) => p.id === stale.provider);
  return (
    <div role="region" aria-label="Reconnect your calendar" className="anim-fade flex h-[52px] shrink-0 items-center gap-2.5 border-b border-line bg-paper pr-3 pl-4">
      <span className="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-butter-wash text-butter">
        <CalendarIcon size={14} />
      </span>
      <span className="min-w-0 shrink-0 truncate text-[13px] font-semibold text-ink">{`Reconnect ${SHORT[stale.provider] ?? "your calendar"}`}</span>
      {error ? (
        <span role="alert" title={error} className="min-w-0 truncate text-[13px] text-warning">
          {error}
        </span>
      ) : (
        <span className="hidden min-w-0 truncate text-[13px] text-body sm:inline">{stale.account_email}</span>
      )}
      <span className="flex-1" />
      {shown.map((p) => (
        <Button key={p.id} variant="ghost" size="sm" className="h-[30px] shrink-0 !border-line px-2 sm:px-3" busy={busy === p.id} disabled={!!busy} onClick={() => void go(p.id)} aria-label={`Reconnect ${p.name}`}>
          <NetworkLogo name={p.name} size={16} />
          <span className="hidden sm:inline">{busy === p.id ? "Opening" : "Reconnect"}</span>
        </Button>
      ))}
    </div>
  );
}

/** Connect a calendar: the one black button on an empty Meeting types, with Google Calendar and Outlook in its menu. */
export function ConnectCalendarButton({ session, ws }: { session: ViewProps["session"]; ws: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const go = async (provider: string) => {
    setAnchor(null);
    setBusy(provider);
    setError("");
    try {
      await connectCalendar(session, ws, provider);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  return (
    <div className="flex min-w-0 flex-col items-center gap-3">
      <Button busy={!!busy} aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <CalendarIcon size={14} />
        Connect a calendar
      </Button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div role="menu" className="flex flex-col p-1">
            {CALENDARS.map((p) => (
              <button key={p.id} type="button" role="menuitem" onClick={() => void go(p.id)} className="flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1 text-left text-[13px] text-ink hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
                <NetworkLogo name={p.name} size={20} />
                <span className="min-w-0">{SHORT[p.id] ?? p.name}</span>
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
      <ErrorNote message={error} />
    </div>
  );
}

/** An error from the times; "Connect your calendar first" and "Reconnect" come with the buttons that fix them. */
export function TimesError({ message, session, ws, onRetry }: { message: string; session: ViewProps["session"]; ws: string; onRetry?: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const needs = /connect your calendar first/i.test(message);
  if (!needs) return <ErrorNote message={message} onRetry={onRetry} />;
  const go = (provider: string) => {
    setError("");
    setBusy(provider);
    void connectCalendar(session, ws, provider).catch((e) => (setError(errorText(e)), setBusy("")));
  };
  return (
    <div className="flex flex-col items-center gap-3 rounded-[10px] shadow-rest px-4 py-6 text-center">
      <p className="text-[13.5px] font-medium text-ink">{/^reconnect/i.test(message) ? "Reconnect your calendar" : "Connect your calendar"}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {CALENDARS.map((p) => (
          <Button key={p.id} variant="ghost" busy={busy === p.id} disabled={!!busy} onClick={() => go(p.id)}>
            <NetworkLogo name={p.name} size={16} />
            {p.name}
          </Button>
        ))}
      </div>
      <ErrorNote message={error} />
    </div>
  );
}
