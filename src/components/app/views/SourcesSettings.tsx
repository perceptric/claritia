"use client";

// Settings › Integrations: the tools a form sends its leads to (Form › Sync and Form Studio's Send to), the form tools
// whose webhooks come in (fills from Typeform, Tally and Webflow), and Stripe for payments on forms.
//   Connect connects: a tool that signs in (on Composio, with Claritia's own app, or Omniscient) goes straight to its
// sign-in; a webhook tool with no signing secret gets its address at once. Only a tool that can't connect without
// typing something (a pasted key, a signing secret, database details) opens its sheet at the connect form.
//   A click anywhere else on a card opens the tool's detail sheet (src/components/app/ToolSheet.tsx,
// src/lib/sources/details.ts): what it is, what Claritia does with it, the access it gives, how it connects and where
// it's used, with the same buttons as the card.
// Most tools sign in on Composio once the server has its key (src/lib/sources/composio.ts): Connect opens Composio's
// page, and a card still signed in the old way offers Reconnect, which moves it there.
// Zapier and Make connect from their own side (src/lib/oauth/apps.ts); signing in there makes an API key
// with the app's name, and Disconnect here revokes it, which also removes the app's hooks.
// Tools are on an open trial and on Growth and up, Salesforce on Scale (docs/pricing.md): on a lower plan a tool that isn't connected
// shows its plan and Upgrade in place of Connect; one already connected keeps Disconnect.

import { useEffect, useRef, useState } from "react";
import { entryOf, type Entry } from "@/lib/sources/catalog";
import { CATS, catOf, type Cat } from "@/lib/sources/appGroups";
import { shelfOf, type AppsPick } from "@/lib/sources/shelves";
import { AppListPick, AppTile, PlanTag, SiteGuide, type ConnectedRow } from "./AppPieces";
import { AppsDirectory, lineOf, type AppItem } from "./AppsDirectory";
import { SalesforceSync } from "./SalesforceSync";
import { ConnectApp, PasteAddress } from "../ConnectApp";
export { CATS };
import { detailsOf, PAGE_TOOLS } from "@/lib/sources/details";
import { AUTOMATION_APPS } from "@/lib/oauth/apps";
import { CopyButton } from "../CopyButton";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Badge, Button, ErrorNote, errorText, Field, getJson, Input, must, Panel, postJson, timeAgo, useLoad, type ViewProps } from "../ui";
import { Select } from "../Select";
import { ExternalLink, Lock, Search } from "../../Icons";
import { StripeButtons, StripeCard, StripeStatus, useStripe } from "./Stripe";
import { ToolCard } from "../ToolCard";
import { ToolSheet } from "../ToolSheet";
import { PlanPeek, planHas, usePlan, usePlanOpen } from "../PlanLock";
import { planFor, toolFeature, type Feature } from "@/lib/plans";

type Source = { id: string; kind: string; name: string; account: string | null; status: string; settings?: { sync?: boolean } | null; last_run_at?: string | null };

/** The tools a form can send to, then the form tools whose webhooks come in. */
const SENDS = PAGE_TOOLS;

/** The kinds that connect on Composio on this server, and this workspace's rows of them still on the old sign-in. */
async function composioOf(session: ViewProps["session"], ws: string): Promise<{ composio: string[]; reconnect: string[] }> {
  const res = await fetch(`/api/sources/connect?workspaceId=${encodeURIComponent(ws)}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
  const data = await res.json().catch(() => ({}));
  return { composio: Array.isArray(data.composio) ? data.composio : [], reconnect: Array.isArray(data.reconnect) ? data.reconnect : [] };
}

async function hookUrlOf(session: ViewProps["session"], id: string): Promise<string> {
  return (await getJson<{ url: string }>(session, `/api/sources/hook-url?id=${id}`)).url;
}

/**
 * An account name worth showing: a tool's raw record id (a Salesforce org id) says nothing to people, so it's left out.
 * Matches "00D000000000001" and "00D5g000004abcdEAA"; not "Acme Inc." or "ana@acme.io".
 */
const RAW_ID = /^[0-9A-Za-z]{15,18}$/;
const readable = (account: string | null | undefined, name: string) => (account && account !== name && !(RAW_ID.test(account) && /\d/.test(account)) ? account : null);

/** What the tool is: its own line, else its kind of tool. */
function blurbOf(e: Entry): string {
  return lineOf(e.kind) ?? "Connects to your forms";
}

/**
 * The note a sign-in page sent back (?error=, src/app/api/sources/callback): our own sentences read as they are; a
 * tool's raw answer ("invalid_grant", "AADSTS65004: …") or anything else in the address becomes one plain line.
 */
function backError(raw: string | null): string {
  const t = (raw ?? "").trim();
  if (!t) return "";
  return t.length <= 200 && /^[A-Z][^{}<>[\]_=:;|\\]*[.!)]$/.test(t) ? t : "Couldn't connect. Try again.";
}

/** Read, or failed to: either way there's nothing to wait for. */
const read = (l: { data?: unknown; error?: string | null }) => (l.data !== undefined && l.data !== null) || !!l.error;

const search = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

/**
 * The sheet that's open: a tool's kind (Zapier and Make by their ids, and "stripe"); `form` when it opened from Connect
 * (a tool that needs typing shows its connect form first); `key` for a tool that signs in, to paste a key instead.
 */
type Open = { kind: string; form: boolean; key?: boolean; /** Just connected: its webhook address comes next. */ fresh?: boolean };

/**
 * On the Apps page: what's picked in its list, its search, the tools picked in setup, the apps the page adds itself (AI
 * assistants and the API), and Migrate. The layout is AppsDirectory's.
 */
export type AppsMode = { pick: AppsPick; onPick: (p: AppsPick) => void; q: string; onSearch: (q: string) => void; onRequest: () => void; picked: string[]; pickedReady: boolean; more: AppItem[]; migrate: React.ReactNode };

export function SourcesSettings({
  sb,
  session,
  ws,
  role,
  onBilling,
  onAudience,
  apps,
}: Pick<ViewProps, "sb" | "session" | "ws" | "role"> & { onBilling?: () => void; onAudience?: (view: string) => void; apps?: AppsMode }) {
  const sources = useLoad(async () => must(await sb.from("sources").select("id, kind, name, account, status, settings, last_run_at").eq("workspace_id", ws.id).neq("status", "disconnected").order("created_at")) as Source[], ws.id);
  // Omniscient's own Connect button sends people to /settings/suite?connect=omniscient; Form › Tracking to ?connect=meta_ads.
  const [open, setOpen] = useState<Open | null>(() => {
    const k = search().get("connect") ?? "";
    if (entryOf(k) && SENDS.some((e) => e.kind === k)) return { kind: k, form: true };
    // Tia's alerts open a tool's sheet: /apps?app=salesforce&tab=log.
    const app = search().get("app") ?? "";
    return entryOf(app) ? { kind: app, form: false } : null;
  });
  const [error, setError] = useState(() => backError(search().get("error")));
  // A sign-in that isn't set up on this server sends its tool to the key form, with why.
  const [formNote, setFormNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Back from a sign-in page with the browser's Back button: the page comes back as it was left, busy included.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(null);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const appKeys = useLoad(async () => must(await sb.from("api_keys").select("id, name").eq("workspace_id", ws.id).is("revoked_at", null)) as { id: string; name: string }[], ws.id);
  const owner = role === "owner";
  const plan = usePlan(sb, ws.id);
  const planOpen = usePlanOpen(sb, ws.id);
  const lockOf = (kind: string): Feature | null => {
    const f = toolFeature(kind);
    return f && !planHas(plan.data, f, planOpen) ? f : null;
  };
  const toBilling = () => onBilling?.();
  const pay = useStripe({ sb, session, ws, role });
  const via = useLoad(() => composioOf(session, ws.id), ws.id);
  // Until the server says which tools are on Composio, Connect waits: a key tool on Composio signs in there.
  const viaKnown = !!via.data || !!via.error;
  const onComposio = new Set(via.data?.composio ?? []);
  const reconnectable = new Set(via.data?.reconnect ?? []);
  const signsIn = (e: Entry) => onComposio.has(e.kind) || !!e.oauth || e.kind === "omniscient";
  /** A tool that can't connect without typing something: a pasted key, a signing secret, database details. */
  const needsTyping = (e: Entry) => !signsIn(e) && !(e.hook && !e.hookSecret);

  const [hooks, setHooks] = useState<Record<string, string>>({});
  const showHook = async (s: Pick<Source, "id">) => {
    setError("");
    try {
      const url = await hookUrlOf(session, s.id);
      setHooks((h) => ({ ...h, [s.id]: url }));
    } catch (e) {
      setError(errorText(e));
    }
  };

  /** Connect, as the card's button does it: straight to the sign-in, the webhook address at once, or the form. */
  const connectNow = async (e: Entry) => {
    if (needsTyping(e)) {
      setFormNote("");
      setOpen({ kind: e.kind, form: true });
      return;
    }
    setError("");
    setBusy(e.kind);
    try {
      const r = await postJson<{ url?: string; id?: string }>(session, "/api/sources/connect", { workspaceId: ws.id, kind: e.kind });
      if (r.url) {
        window.location.assign(r.url);
        return;
      }
      setBusy(null);
      if (r.id) {
        sources.reload();
        // A webhook tool: its address to paste into the tool, at once (on the Apps page, in its sheet).
        if (e.hook) {
          void showHook({ id: r.id });
          setOpen({ kind: e.kind, form: false, fresh: true });
        }
      }
    } catch (err) {
      setBusy(null);
      const msg = errorText(err);
      if (e.keys?.length && /use an API key instead/i.test(msg)) {
        setFormNote(msg);
        setOpen({ kind: e.kind, form: true, key: true });
      } else setError(msg);
    }
  };
  const reconnect = async (s: Source) => {
    setError("");
    setBusy(s.kind);
    try {
      const r = await postJson<{ url?: string }>(session, "/api/sources/connect", { workspaceId: ws.id, kind: s.kind });
      if (r.url) window.location.assign(r.url);
      else setBusy(null);
    } catch (e) {
      setBusy(null);
      setError(errorText(e));
    }
  };
  const disconnectApp = async (name: string) => {
    setError("");
    try {
      if (!(await askConfirm(`Disconnect ${name}`, { body: `${name} will stop receiving events from Claritia.`, ok: "Disconnect", danger: true }))) return;
      for (const k of (appKeys.data ?? []).filter((x) => x.name === name)) must(await sb.rpc("revoke_api_key", { p_key: k.id }));
      appKeys.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const disconnect = async (s: Source) => {
    setError("");
    try {
      if (!(await askConfirm(`Disconnect ${s.name}`, { body: "Forms will stop sending leads to this integration.", ok: "Disconnect", danger: true }))) return;
      must(await sb.rpc("source_disconnect", { p_id: s.id }));
      sources.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const connected = new Map((sources.data ?? []).map((s) => [s.kind, s]));
  const [qOwn, setQ] = useState("");
  const [catOwn, setCat] = useState<string>("all");
  const q = qOwn;
  const cat = catOwn;
  const words = q.trim().toLowerCase();
  const fits = (label: string, c: Cat, on: boolean) => (cat === "all" || cat === c || (cat === "connected" && on)) && (!words || label.toLowerCase().includes(words));
  const count = (c: Cat) => SENDS.filter((e) => catOf(e) === c).length + (c === "automation" ? AUTOMATION_APPS.length : 0) + (c === "pay" ? 1 : 0);
  const shownSends = SENDS.filter((e) => fits(e.label, catOf(e), connected.has(e.kind))).sort((a, b) => Number(connected.has(b.kind)) - Number(connected.has(a.kind)));
  const shownApps = AUTOMATION_APPS.filter((a) => fits(a.name, "automation", (appKeys.data ?? []).some((k) => k.name === a.name)));
  const showStripe = fits("Stripe", "pay", connected.has("stripe"));
  const nothing = !shownSends.length && !shownApps.length && !showStripe;

  const statusOf = (on: Source | undefined) => (on ? <Badge tone={on.status === "error" ? "red" : "green"} dot>{on.status === "error" ? "Error" : "Connected"}</Badge> : null);

  /** A tool's buttons: the same on its card and in its sheet. */
  const buttonsOf = (e: Entry) => {
    const on = connected.get(e.kind);
    const lock = on ? null : lockOf(e.kind);
    if (lock)
      return (
        <>
          <Badge tone="violet">{planFor(lock).name}</Badge>
          {owner ? (
            <Button variant="ghost" size="sm" onClick={toBilling}>
              Upgrade
            </Button>
          ) : null}
        </>
      );
    const intake = !!(e.shop || e.auth || e.site);
    if (e.guide)
      return (
        <Button variant="ghost" size="sm" onClick={() => setOpen({ kind: e.kind, form: false })}>
          Add a form
        </Button>
      );
    if (!owner) return on && hooks[on.id] ? <HookUrl url={hooks[on.id]!} /> : on && intake ? <AppListPick sb={sb} wsId={ws.id} sourceId={on.id} owner={false} /> : null;
    return (
      <>
        {on && intake ? <AppListPick sb={sb} wsId={ws.id} sourceId={on.id} owner /> : null}
        {!on ? (
          <Button variant="ghost" size="sm" disabled={!viaKnown || !!busy} busy={busy === e.kind} onClick={() => void connectNow(e)}>
            {busy === e.kind ? (e.hook ? "Connecting…" : "Opening…") : "Connect"}
          </Button>
        ) : null}
        {on && reconnectable.has(on.id) ? (
          <Button variant="ghost" size="sm" disabled={!!busy} busy={busy === e.kind} onClick={() => void reconnect(on)}>
            {busy === e.kind ? "Opening…" : "Reconnect"}
          </Button>
        ) : null}
        {on && e.hook && !hooks[on.id] ? (
          <Button variant="ghost" size="sm" onClick={() => void showHook(on)}>
            Webhook URL
          </Button>
        ) : null}
        {on ? (
          <Button variant="ghost" size="sm" onClick={() => void disconnect(on)}>
            Disconnect
          </Button>
        ) : null}
        {on && hooks[on.id] ? <HookUrl url={hooks[on.id]!} /> : null}
      </>
    );
  };
  const appOn = (name: string) => (appKeys.data ?? []).some((k) => k.name === name);
  const appButtons = (a: (typeof AUTOMATION_APPS)[number]) =>
    appOn(a.name) ? (
      owner ? (
        <Button variant="ghost" size="sm" onClick={() => void disconnectApp(a.name)}>
          Disconnect
        </Button>
      ) : null
    ) : (
      <a href={a.url} target="_blank" rel="noopener noreferrer" className="press inline-flex h-7 shrink-0 items-center rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-outline hover:bg-paper">
        Connect
      </a>
    );

  const sendCard = (e: Entry) => {
    const on = connected.get(e.kind);
    return (
      <ToolCard
        key={e.kind}
        logo={<BrandLogo domain={e.domain} name={e.label} size={40} />}
        name={e.label}
        blurb={blurbOf(e)}
        account={on?.account && on.account !== e.label ? on.account : null}
        status={statusOf(on)}
        onOpen={() => {
          setFormNote("");
          setOpen({ kind: e.kind, form: false });
        }}
      >
        {buttonsOf(e)}
      </ToolCard>
    );
  };
  // Apps page (docs/apps-page.md).
  const installed = SENDS.filter((e) => connected.has(e.kind));
  // The Apps page's cards: a logo, the name, and Connect or Connected; the rest of a tool's buttons are in its sheet.
  const openSheet = (kind: string) => {
    setFormNote("");
    setOpen({ kind, form: false });
  };
  // The plan most apps need is said once, over them; a card is tagged only when it needs another one.
  const most = lockOf("hubspot");
  const sendTile = (e: Entry) => {
    const on = connected.get(e.kind);
    const lock = on ? null : lockOf(e.kind);
    return (
      <AppTile
        key={e.kind}
        logo={<BrandLogo domain={e.domain} name={e.label} size={36} />}
        name={e.label}
        line={blurbOf(e)}
        account={readable(on?.account, e.label)}
        on={!!on && on.status !== "error"}
        tag={lock && lock !== most ? <PlanTag plan={planFor(lock).name} /> : on?.status === "error" ? <Badge tone="red">Error</Badge> : null}
        onOpen={() => openSheet(e.kind)}
      >
        {on || lock ? null : buttonsOf(e)}
      </AppTile>
    );
  };
  const items: AppItem[] = apps
    ? [
        ...SENDS.map((e) => ({ key: e.kind, name: e.label, shelf: shelfOf(catOf(e)), on: connected.has(e.kind), card: sendTile(e) })),
        {
          key: "stripe_pay",
          name: "Stripe",
          shelf: "commerce",
          on: !!pay.a,
          card: (
            <AppTile key="stripe_pay" logo={<BrandLogo domain="stripe.com" name="Stripe" size={36} />} name="Stripe" line={lineOf("stripe_pay")} account={pay.a?.stripe_account ?? null} on={!!pay.a} onOpen={() => openSheet("stripe")}>
              {pay.a ? null : <StripeButtons pay={pay} />}
            </AppTile>
          ),
        },
        ...AUTOMATION_APPS.map((a) => ({
          key: a.id,
          name: a.name,
          shelf: "ai" as const,
          on: appOn(a.name),
          card: (
            <AppTile key={a.id} logo={<BrandLogo domain={a.domain} name={a.name} size={36} />} name={a.name} line={lineOf(a.id)} on={appOn(a.name)} onOpen={() => openSheet(a.id)}>
              {appOn(a.name) ? null : appButtons(a)}
            </AppTile>
          ),
        })),
        ...apps.more,
      ]
    : [];
  // What's connected: its status, when it last ran, and Manage (Fix when it needs you).
  const connectedRows: ConnectedRow[] = apps
    ? [
        ...installed.map((e) => {
          const s = connected.get(e.kind)!;
          const bad = s.status === "error";
          const syncing = !bad && !!s.settings?.sync;
          return {
            key: e.kind,
            logo: <BrandLogo domain={e.domain} name={e.label} size={28} />,
            name: e.label,
            line: readable(s.account, e.label) ?? blurbOf(e),
            status: bad ? "Error" : syncing ? "Syncing" : "Connected",
            tone: bad ? ("red" as const) : ("green" as const),
            when: s.last_run_at ? `Synced ${timeAgo(s.last_run_at)}` : undefined,
            action: bad ? "Fix" : "Manage",
            onOpen: () => openSheet(e.kind),
          };
        }),
        ...(pay.a ? [{ key: "stripe_pay", logo: <BrandLogo domain="stripe.com" name="Stripe" size={28} />, name: "Stripe", line: pay.a.stripe_account ?? "Payments on your forms", status: "Connected", tone: "green" as const, action: "Manage", onOpen: () => openSheet("stripe") }] : []),
        ...AUTOMATION_APPS.filter((a) => appOn(a.name)).map((a) => ({ key: a.id, logo: <BrandLogo domain={a.domain} name={a.name} size={28} />, name: a.name, line: lineOf(a.id) ?? a.name, status: "Connected", tone: "green" as const, action: "Manage", onOpen: () => openSheet(a.id) })),
      ]
    : [];

  // The open sheet ----------------------------------------------------------------------------------------------
  const notOn = <Badge>Not connected</Badge>;
  const sheet = (() => {
    if (!open) return null;
    const close = () => {
      setOpen(null);
      setFormNote("");
    };
    const app = AUTOMATION_APPS.find((a) => a.id === open.kind);
    if (app) {
      const d = detailsOf(app.id)!;
      if (!appOn(app.name))
        return (
          <ConnectApp
            name={app.name}
            domain={app.domain}
            detail={d}
            error={error}
            onClose={close}
            footer={
              <a href={app.url} target="_blank" rel="noopener noreferrer" className="press inline-flex items-center gap-1.5 bg-brand font-medium text-on-brand shadow-primary hover:bg-brand-hover">
                <ExternalLink size={14} />
                Open {app.name}
              </a>
            }
          />
        );
      return <ToolSheet name={app.name} logo={<BrandLogo domain={app.domain} name={app.name} size={28} />} status={appOn(app.name) ? <Badge tone="green" dot>Connected</Badge> : notOn} buttons={appButtons(app)} error={error} detail={d} onClose={close} />;
    }
    if (open.kind === "stripe") {
      if (pay.loaded && pay.owner && !pay.a)
        return (
          <ConnectApp
            name="Stripe"
            domain="stripe.com"
            detail={detailsOf("stripe_pay")!}
            error={pay.error}
            onClose={close}
            footer={
              <Button onClick={() => void pay.connect()} busy={pay.busy}>
                {pay.busy ? "Opening Stripe…" : "Connect"}
              </Button>
            }
          />
        );
      return (
        <ToolSheet
          name="Stripe"
          logo={<BrandLogo domain="stripe.com" name="Stripe" size={28} />}
          status={pay.a ? <StripeStatus pay={pay} /> : notOn}
          account={pay.a?.stripe_account ?? null}
          buttons={<StripeButtons pay={pay} />}
          error={pay.error}
          detail={detailsOf("stripe_pay")!}
          onClose={close}
        />
      );
    }
    const e = entryOf(open.kind);
    if (e?.guide && (e.kind === "wordpress" || e.kind === "squarespace")) return <SiteGuide sb={sb} wsId={ws.id} kind={e.kind} label={e.label} onClose={close} />;
    const d = e && detailsOf(e.kind);
    if (!e || !d) return null;
    const on = connected.get(e.kind);
    const lock = on ? null : lockOf(e.kind);
    const typing = !lock && !on && owner && viaKnown && open.form && (needsTyping(e) || !!open.key);
    // A tool that signs in, and takes a key when the sign-in isn't set up here.
    const keyToo = !on && owner && !typing && !!e.keys?.length && !onComposio.has(e.kind) && e.kind !== "omniscient";
    const connectForm = (
      <ConnectForm
        key={e.kind}
        session={session}
        wsId={ws.id}
        entry={e}
        note={formNote}
        signIn={signsIn(e) ? () => setOpen({ kind: e.kind, form: false }) : null}
        onDone={(id) => {
          setFormNote("");
          setOpen({ kind: e.kind, form: false, fresh: !!e.hook });
          sources.reload();
          if (e.hook) void showHook({ id });
        }}
      />
    );
    if (on && open.fresh && hooks[on.id]) return <PasteAddress name={e.label} domain={e.domain} address={<HookUrl url={hooks[on.id]!} />} onClose={close} />;
    // Not connected yet: connecting is a page of its own. The side sheet is for an app that's on, or on a higher plan.
    if (!on && !lock && owner && !e.guide)
      return (
        <ConnectApp
          name={e.label}
          domain={e.domain}
          detail={d}
          error={error}
          onClose={close}
          form={typing ? connectForm : null}
          footer={
            typing ? null : (
              <>
                <Button disabled={!viaKnown || !!busy} busy={busy === e.kind} onClick={() => void connectNow(e)}>
                  {busy === e.kind ? (e.hook ? "Connecting…" : "Opening…") : "Connect"}
                </Button>
                {keyToo ? (
                  <Button variant="plain" icon={false} onClick={() => setOpen({ kind: e.kind, form: true, key: true })}>
                    Use an API key instead
                  </Button>
                ) : null}
              </>
            )
          }
        />
      );
    return (
      <ToolSheet
        name={e.label}
        logo={<BrandLogo domain={e.domain} name={e.label} size={28} />}
        status={statusOf(on) ?? notOn}
        account={on?.account && on.account !== e.label ? on.account : null}
        buttons={
          lock ? (
            <Panel className="w-full">
              <PlanPeek feature={lock} owner={owner} onUpgrade={toBilling} />
            </Panel>
          ) : (
            buttonsOf(e)
          )
        }
        form={
          on && !lock && e.kind === "salesforce" ? (
            <SalesforceSync sb={sb} wsId={ws.id} sourceId={on.id} name={on.name} owner={owner} start={search().get("tab")} onAudience={onAudience} />
          ) : null
        }
        error={error}
        detail={d}
        onClose={close}
      />
    );
  })();

  // A failed read of what's connected would show every tool as not connected: say so instead.
  const problem = (
    <ErrorNote
      message={error || sources.error || appKeys.error}
      onRetry={
        !error && (sources.error || appKeys.error)
          ? () => {
              sources.reload();
              appKeys.reload();
            }
          : undefined
      }
    />
  );

  // Coming back from Migrate, which connects tools of its own.
  const pick = apps?.pick;
  const wasOn = useRef(pick);
  const reload = sources.reload;
  useEffect(() => {
    if (wasOn.current === "migrate" && pick !== "migrate") reload();
    wasOn.current = pick;
  }, [pick, reload]);

  if (apps)
    return (
      <>
        <AppsDirectory
          items={items}
          connected={connectedRows}
          finish={apps.picked}
          pick={apps.pick}
          onPick={apps.onPick}
          q={apps.q}
          onSearch={apps.onSearch}
          onRequest={apps.onRequest}
          ready={read(sources) && read(appKeys) && read(plan) && (pay.loaded || !!pay.error) && apps.pickedReady}
          error={!open && (error || sources.error || appKeys.error) ? problem : null}
          notice={
            most ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-paper px-3.5 py-2.5 text-[13px] text-body">
                <span className="flex min-w-0 flex-1 basis-56 items-center gap-2">
                  <Lock size={13} className="shrink-0 text-muted" />
                  Most apps are included in {planFor(most).name}
                </span>
                {owner ? (
                  <Button variant="ghost" size="sm" onClick={toBilling}>
                    Upgrade
                  </Button>
                ) : null}
              </div>
            ) : null
          }
          migrate={apps.migrate}
        />
        {sheet}
      </>
    );

  return (
    <div className="flex flex-col gap-5">
      {problem}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label className="relative flex min-w-0 flex-1 basis-56 items-center">
          <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${SENDS.length + AUTOMATION_APPS.length + 1} integrations`} aria-label="Search integrations" className="pl-8" />
        </label>
        <Select
          value={cat}
          onChange={setCat}
          ariaLabel="Category"
          className="h-9 w-56 shrink-0 rounded-md bg-card px-3 text-[14px] text-ink shadow-input"
          options={[
            { value: "all", label: "All integrations" },
            { value: "connected", label: `Connected ${connected.size + (appKeys.data?.length ? 1 : 0) || ""}`.trim() },
            ...CATS.filter((c) => count(c.id)).map((c) => ({ value: c.id, label: `${c.label} ${count(c.id)}` })),
          ]}
        />
      </div>
          {nothing ? <p className="text-[13px] text-muted">No integrations match.</p> : null}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
            {showStripe ? <StripeCard pay={pay} onOpen={() => setOpen({ kind: "stripe", form: false })} /> : null}
            {shownSends.map(sendCard)}
            {shownApps.map((a) => (
              <ToolCard
                key={a.id}
                logo={<BrandLogo domain={a.domain} name={a.name} size={40} />}
                name={a.name}
                blurb={lineOf(a.id)!}
                status={appOn(a.name) ? <Badge tone="green" dot>Connected</Badge> : null}
                onOpen={() => setOpen({ kind: a.id, form: false })}
              >
                {appButtons(a)}
              </ToolCard>
            ))}
          </div>
      {sheet}
    </div>
  );
}

/** A webhook tool's address, to paste into the tool. */
function HookUrl({ url }: { url: string }) {
  return (
    <div className="flex w-full min-w-0 items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-sm border border-line bg-paper px-2.5 py-1.5 font-mono text-[12px]" title={url}>
        {url}
      </code>
      <CopyButton text={url} label="Copy" />
    </div>
  );
}

// Connecting by typing -------------------------------------------------------------------------------------------

/**
 * The connect form for a tool that needs something typed: a webhook tool's signing secret, a pasted key, or a
 * database's details (with the read-only user to make). `signIn`: the tool also signs in (Sign in instead).
 */
export function ConnectForm({ session, wsId, entry, note, signIn, onDone }: { session: ViewProps["session"]; wsId: string; entry: Entry; note: string; signIn: (() => void) | null; onDone: (id: string) => void; }) {
  const box = "flex min-w-0 flex-col gap-5";
  const button = "h-10 rounded-md px-4.5 text-[14px]";
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(note);
  const run = async (body: object) => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ url?: string; id?: string }>(session, "/api/sources/connect", { workspaceId: wsId, kind: entry.kind, ...body });
      if (r.url) window.location.href = r.url;
      else if (r.id) onDone(r.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (entry.hook)
    return (
      <form
        className={box}
        onSubmit={(e) => {
          e.preventDefault();
          void run({ hookSecret: secret });
        }}
      >
        <ErrorNote message={error} />
        {entry.hookSecret ? (
          <Field label={entry.secretLabel ?? "Signing secret"}>
            <Input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" autoFocus />
          </Field>
        ) : null}
        <div>
          <Button type="submit" disabled={busy} busy={busy} className={button}>
            {busy ? "Connecting…" : "Get webhook URL"}
          </Button>
        </div>
      </form>
    );
  return (
    <form
      className={box}
      onSubmit={(e) => {
        e.preventDefault();
        void run(entry.hookSecret ? { keys, hookSecret: secret } : { keys });
      }}
    >
      <ErrorNote message={error} />
      {(entry.keys ?? []).map((k, i) => (
        <Field key={k.key} label={k.label}>
          {k.multiline ? (
            <textarea
              value={keys[k.key] ?? ""}
              onChange={(e) => setKeys({ ...keys, [k.key]: e.target.value })}
              rows={5}
              spellCheck={false}
              autoComplete="off"
              autoFocus={i === 0}
              className="w-full rounded-md bg-card px-3 py-2 font-mono text-[12px] shadow-input outline-none"
            />
          ) : (
            <Input value={keys[k.key] ?? ""} onChange={(e) => setKeys({ ...keys, [k.key]: e.target.value })} type={k.secret ? "password" : "text"} placeholder={k.placeholder} autoComplete="off" autoFocus={i === 0} />
          )}
        </Field>
      ))}
      {entry.hookSecret ? (
        <Field label={entry.secretLabel ?? "Signing secret"}>
          <Input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" />
        </Field>
      ) : null}
      {entry.grant ? (
        <Field label="Read-only user">
          <pre className="overflow-x-auto rounded-sm border border-line bg-card px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre text-body">{entry.grant}</pre>
        </Field>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || (entry.keys ?? []).some((k) => !k.optional && !keys[k.key]?.trim())} busy={busy} className={button}>
          {busy ? "Checking…" : "Connect"}
        </Button>
        {signIn ? (
          <button type="button" className="text-[12px] text-muted underline-offset-2 hover:underline" onClick={signIn}>
            Sign in instead
          </button>
        ) : null}
      </div>
    </form>
  );
}
