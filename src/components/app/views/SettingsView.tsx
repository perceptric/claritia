"use client";

import { BillingSettings } from "./BillingSettings";
import { BrandSettings, BrandVoice } from "./BrandSettings";
import { LinkDomainSettings } from "./LinkDomainSettings";
import { useEffect, useState, type ComponentType } from "react";
import { Building, Card, Columns, Hash, Key, Link, LogOut, Mail, Palette, Send, User, Users, Webhook } from "../../Icons";
import { FieldsPage, TagsPage } from "../emails/AudienceSetup";
import { askText } from "../Dialogs";
import { SendingSettings } from "./SendingSettings";
import {
  SETTINGS_GROUPS,
  settingsTab,
  type SettingsTab,
} from "@/lib/settingsTabs";
import { TeamPanel } from "./TeamSettings";
import { TeamPeople } from "../scheduling/TeamPeople";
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

/** Each page's icon in the list. */
const ICONS: Record<SettingsTab, ComponentType<{ size?: number }>> = {
  workspace: Building,
  team: Users,
  fields: Columns,
  tags: Hash,
  sending: Send,
  sender: Mail,
  brand: Palette,
  link_domain: Link,
  billing: Card,
  keys: Key,
  webhooks: Webhook,
  profile: User,
  sources: Building,
  calendars: Users,
  calendar: User,
  payments: Card,
};

/**
 * Settings (docs/redesign-plan.md R2): the list of pages on the left, grouped as the demo has them, and the picked
 * page on the right: its title, one short line, its one button when it has one, then its content.
 */
export function SettingsView(props: ViewProps) {
  const { sb, session, ws, role, id, onWorkspace } = props;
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

  const pages: Partial<Record<SettingsTab, React.ReactNode>> = {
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
    team: (
      <div className="flex flex-col gap-4">
        <TeamPanel sb={sb} ws={ws} role={role} session={session} />
        <TeamPeople {...props} onFix={() => props.navigate("scheduling", "availability")} />
      </div>
    ),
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
  const head = (action?: React.ReactNode) => (
    <header className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
        <h2 className="text-[15px] leading-6 font-semibold tracking-[-0.01em] break-words text-ink">{current.label}</h2>
        <p className="text-[13px] break-words text-muted">{current.line}</p>
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
  // Fields and Tags put their one button in the title row; every other page has none there.
  const withHead: Partial<Record<SettingsTab, React.ReactNode>> = {
    fields: <FieldsPage sb={sb} ws={ws.id} head={head} />,
    tags: <TagsPage sb={sb} ws={ws.id} head={head} />,
  };

  return (
    <Page title="Settings" flush>
      <div className="flex min-h-full flex-col md:flex-row">
        <nav aria-label="Settings" className="flex shrink-0 flex-col gap-2 border-b border-line p-2 md:w-[220px] md:border-r md:border-b-0">
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="flex flex-col gap-px">
              {g.tabs.map((t) => {
                const Icon = ICONS[t.id];
                const on = current.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => pick(t.id)}
                    className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors duration-[120ms] ${on ? "bg-hover font-semibold text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
                  >
                    <span className={`flex shrink-0 ${on ? "text-ink" : "text-muted"}`}>
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0 break-words">{t.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="min-w-0 flex-1 p-4 md:p-6">
          <div className="flex w-full max-w-[960px] flex-col gap-4">
            {withHead[current.id] ? null : head()}
            <ErrorNote message={error} />
            {withHead[current.id] ?? pages[current.id]}
          </div>
        </div>
      </div>
    </Page>
  );
}
