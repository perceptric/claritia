"use client";

import { BillingSettings } from "./BillingSettings";
import { BrandSettings, BrandVoice } from "./BrandSettings";
import { LinkDomainSettings } from "./LinkDomainSettings";
import { useEffect, useState } from "react";
import { LogOut, Settings } from "../../Icons";
import { askText } from "../Dialogs";
import { SendingSettings } from "./SendingSettings";
import {
  SETTINGS_GROUPS,
  settingsTab,
  type SettingsTab,
} from "@/lib/settingsTabs";
import { TeamPanel } from "./TeamSettings";
import { MyCalendar } from "../meetings/MyCalendar";
import { Payments } from "../meetings/Payments";
import { TeamCalendars } from "../meetings/TeamCalendars";
import { SourcesSettings } from "./SourcesSettings";
import { KeysPanel } from "./ApiKeys";
import { WebhooksPage } from "../scheduling/WebhooksPage";
import {
  Avatar,
  Badge,
  Button,
  CardHead,
  ErrorNote,
  errorText,
  must,
  Page,
  Panel,
  Toggle,
  useQuery,
  type ViewProps,
} from "../ui";

/**
 * Getting-started emails (170_getting_started.sql, src/lib/tips/send.ts): your own switch for this workspace. Hidden
 * until that migration has run. The switch answers at once and goes back if the save fails.
 */
function TipsPanel({ sb, ws }: Pick<ViewProps, "sb" | "ws">) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    sb.rpc("tips_get", { p_ws: ws.id }).then(
      ({ data, error: e }) =>
        live && setOn(e || typeof data !== "boolean" ? null : data),
      () => live && setOn(null),
    );
    return () => {
      live = false;
    };
  }, [sb, ws.id]);
  if (on === null) return null;
  const flip = async (next: boolean) => {
    setOn(next);
    setBusy(true);
    setError("");
    try {
      // A hiccup is tried again before the switch goes back.
      for (let attempt = 0; ; attempt++) {
        const { error: e } = await sb.rpc("tips_set", {
          p_ws: ws.id,
          p_on: next,
        });
        if (!e) break;
        if (attempt >= 2) throw e;
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
      }
    } catch (e) {
      setOn(!next);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel>
      <CardHead label="Emails" />
      <div className="flex items-center gap-3 px-5 py-4">
        <span className="min-w-0 flex-1 text-[13.5px] font-medium">
          Getting-started tips
        </span>
        <Toggle
          on={on}
          label="Getting-started tips"
          disabled={busy}
          onChange={(v) => void flip(v)}
        />
      </div>
      {error ? (
        <div className="px-5 pb-4">
          <ErrorNote message={error} />
        </div>
      ) : null}
    </Panel>
  );
}

export function SettingsView({
  sb,
  session,
  ws,
  role,
  id,
  onWorkspace,
}: ViewProps) {
  const [error, setError] = useState("");
  const [tab, setTab] = useState<SettingsTab>(() =>
    settingsTab(
      id ||
        (typeof window === "undefined" ? "" : window.location.hash.slice(1)),
    ),
  );
  const members = useQuery(
    `workspace_members:${ws.id}`,
    async () =>
      must(
        await sb
          .from("workspace_members")
          .select("user_id, role, created_at")
          .eq("workspace_id", ws.id)
          .order("created_at"),
      ) as { user_id: string; role: string }[],
  );

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const pick = (t: SettingsTab) => {
    setTab(t);
    try {
      history.replaceState(null, "", `/settings/${t}`);
    } catch {
      // The address bar is a convenience; the tab already changed.
    }
  };

  const pages: Record<SettingsTab, React.ReactNode> = {
    sources: (
      <SourcesSettings
        sb={sb}
        session={session}
        ws={ws}
        role={role}
        onBilling={() => pick("billing")}
      />
    ),
    webhooks: <WebhooksPage session={session} ws={ws} />,
    sending: <SendingSettings sb={sb} session={session} ws={ws} role={role} />,
    sender: (
      <SendingSettings
        sb={sb}
        session={session}
        ws={ws}
        role={role}
        part="sender"
      />
    ),
    team: <TeamPanel sb={sb} ws={ws} role={role} session={session} />,
    calendars: <TeamCalendars sb={sb} ws={ws} role={role} session={session} />,
    calendar: <MyCalendar sb={sb} ws={ws} session={session} />,
    payments: <Payments sb={sb} ws={ws} role={role} session={session} />,
    workspace: (
      <Panel>
        <CardHead
          label="Workspace"
          count={
            members.data
              ? `${members.data.length} ${members.data.length === 1 ? "member" : "members"}`
              : undefined
          }
        >
          {role === "owner" ? (
            <Button
              variant="plain"
              className="h-7 px-2"
              onClick={() =>
                act(async () => {
                  const name = await askText("Workspace name", {
                    initial: ws.name,
                  });
                  if (!name || name === ws.name) return;
                  // The new name shows at once (sidebar and here); it goes back if the save fails.
                  const was = ws.name;
                  onWorkspace?.({ name });
                  try {
                    must(
                      await sb
                        .from("workspaces")
                        .update({ name })
                        .eq("id", ws.id),
                    );
                  } catch (e) {
                    onWorkspace?.({ name: was });
                    throw e;
                  }
                  if (!onWorkspace) window.location.reload();
                })
              }
            >
              Rename
            </Button>
          ) : null}
        </CardHead>
        <div className="flex items-center gap-2 px-5 py-4">
          <span className="text-[15px] font-medium">{ws.name}</span>
          <Badge>{role}</Badge>
        </div>
      </Panel>
    ),
    keys: <KeysPanel sb={sb} session={session} ws={ws} />,
    brand: (
      <div className="flex flex-col gap-5">
        <BrandSettings sb={sb} session={session} ws={ws} />
        <BrandVoice sb={sb} ws={ws} />
      </div>
    ),
    link_domain: <LinkDomainSettings session={session} ws={ws} role={role} />,
    billing: <BillingSettings sb={sb} session={session} ws={ws} role={role} />,
    profile: (
      <>
        <Panel>
          <CardHead label="Account" />
          <div className="flex items-center gap-3 px-5 py-4">
            <Avatar label={session.user.email ?? "?"} size={28} />
            <span className="min-w-0 flex-1 truncate text-[13.5px]">
              {session.user.email}
            </span>
            <Button
              variant="ghost"
              onClick={() =>
                act(async () => {
                  const { error: e } = await sb.auth.signOut();
                  if (e) throw e;
                })
              }
            >
              <LogOut size={13} />
              Sign out
            </Button>
          </div>
        </Panel>
        <TipsPanel sb={sb} ws={ws} />
      </>
    ),
  };
  const groups = SETTINGS_GROUPS;
  const tabs = groups.flatMap((g) => g.tabs);
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];

  return (
    <Page icon={<Settings size={14} />} title="Settings" flush>
      <div className="flex min-h-full flex-col bg-paper md:flex-row">
        <aside className="shrink-0 border-b border-line md:w-56 md:self-stretch md:border-r md:border-b-0">
          <nav
            className="flex flex-col gap-5 px-4 py-5 md:sticky md:top-0 md:py-6"
            aria-label="Settings"
          >
            {groups.map((g) => (
              <div key={g.label} className="flex flex-col gap-0.5">
                <span className="px-2.5 pb-1.5 text-[12px] font-medium text-faint">
                  {g.label}
                </span>
                {g.tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-current={current.id === t.id ? "page" : undefined}
                    onClick={() => pick(t.id)}
                    className={`flex h-8 items-center rounded-md px-2.5 text-left text-[13.5px] transition-[background-color,color,box-shadow] duration-[150ms] ${current.id === t.id ? "bg-card font-medium text-ink shadow-chip" : "text-body hover:bg-hover hover:text-ink"}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1 px-5 py-6 md:px-10 md:py-8">
          <div className="flex w-full max-w-[860px] flex-col gap-5">
            <header className="flex flex-col gap-1">
              <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {current.label}
              </h2>
              <p className="text-[13px] text-muted">{current.line}</p>
            </header>
            <ErrorNote message={error} />
            {pages[current.id]}
          </div>
        </div>
      </div>
    </Page>
  );
}
