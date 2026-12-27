"use client";

// Sync (docs/form-builder.md Part 7): where each lead goes. On the left: each connected tool with its state, webhooks,
// then every tool to connect in its group, with a search. A CRM
// this form sends to shows the leads that didn't reach it with Send again, what a lead is made as, what happens when
// the email is already there, the owner and consent, then every question and the field it goes to with Fix or Check
// choices. A CRM that's connected but not used here, or not connected at all, has one
// button that starts it. Tools are on an open trial and on Growth and up, and Salesforce on Scale (docs/pricing.md): on a lower plan a
// tool's pane shows the line and Upgrade instead; webhooks stay on every plan. A form with a page has the same thing as
// a part of its Settings (SyncGroup, docs/forms-guided.md): a row per tool, opened in place.

import { createContext, Fragment, useContext, useState } from "react";
import { DUPLICATE, listOf, NEW_RULES, rulesOf, targetOf, type SyncRules } from "@/lib/delivery/rules";
import { allFields, type Form } from "@/lib/forms/schema";
import { CATALOG, entryOf, GROUPS } from "@/lib/sources/catalog";
import { detailsOf } from "@/lib/sources/details";
import { ToolAbout } from "../ToolSheet";
import { toolFeature } from "@/lib/plans";
import { PlanPeek, planHas, usePlan, usePlanOpen } from "../PlanLock";
import { BrandLogo } from "../BrandLogo";
import { campaignLink, setCampaign, sfCampaigns } from "../crmCampaign";
import { askConfirm, askText, tell } from "../Dialogs";
import { attempt, Badge, ErrorNote, errorText, must, Panel, postJson, Spinner, useQuery, type ViewProps } from "../ui";
import { daysAgo, issuesOf } from "./formModel";
import { Ic } from "./ic";
import { BTN, CARD, CROW, GHOST, GHOST_SM, GHOST_SM_RED, GROUP, RowText, Seg, useNote, Tg } from "./parts";
import { LeftItem } from "./Share";
import { Select } from "../Select";
import type { Destination, SourceRow } from "./shared";
import type { useCrm } from "./useCrm";
import { UserError } from "@/lib/errors";

const PUSHES = new Set(CATALOG.filter((e) => e.twoWay || e.pushes).map((e) => e.kind));
/** Every tool a form can send to, offered to connect when it isn't yet, in Settings › Integrations' group order. */
const OFFER = GROUPS.flatMap((g) => CATALOG.filter((e) => PUSHES.has(e.kind) && e.group === g.id));
const groupLabel = (kind: string) => GROUPS.find((g) => g.id === entryOf(kind)?.group)?.label ?? "";
/** What a destination made before sync rules does: answers overwrite, the owner is written, consent is not sent. */
const BEFORE: SyncRules = { exists: "always", match: "email", owner: "route", assign: "claritia", consent: false, create: "Lead" };

type Props = ViewProps & {
  form: Form;
  formId: string;
  dests: Destination[];
  sources: SourceRow[];
  crm: ReturnType<typeof useCrm>;
  failed: Record<string, number>;
  reload: () => void;
  /** Change the destinations on screen before the server answers. */
  patchDests?: (fn: (d: Destination[]) => Destination[]) => void;
  onFix: (fieldId: string) => void;
  issueCtx: Parameters<typeof issuesOf>[1];
};

/** The tools connected to the workspace, where this form sends now, and every tool it could send to. */
function useTargets({ sb, ws, dests, sources, failed, formId }: Props) {
  const tools = sources.filter((s) => s.status !== "disconnected" && PUSHES.has(s.kind));
  const crmDests = dests.filter((d) => d.kind === "source");
  const hooks = dests.filter((d) => d.kind === "webhook");
  // Sent this month per CRM, counted by the database.
  const sent = useQuery(`form:${formId}:sent:${crmDests.map((d) => d.id).join()}`, async () =>
    crmDests.length ? ((must(await sb.rpc("form_deliveries_by_dest", { p_form: formId, p_status: "done", p_since: daysAgo(30) })) ?? {}) as Record<string, number>) : ({} as Record<string, number>),
  );
  const plan = usePlan(sb, ws.id);
  const planOpen = usePlanOpen(sb, ws.id);
  const items: { key: string; kind: string | null; logo: React.ReactNode; title: string; sub?: string; bad?: boolean; on?: boolean }[] = [
    ...tools.map((s) => {
      const d = crmDests.find((x) => x.source_id === s.id);
      const n = d ? (failed[d.id] ?? 0) : 0;
      return {
        key: s.id,
        kind: s.kind,
        logo: <BrandLogo domain={entryOf(s.kind)?.domain ?? ""} name={s.name} size={28} />,
        title: s.name,
        sub: !d ? "Lead sync off" : d.paused ? "Paused" : n ? `${n} failed to sync this week` : `Synced ${(sent.data?.[d.id] ?? 0).toLocaleString("en-US")} this month`,
        bad: !!n,
        on: !!d && !d.paused,
      };
    }),
    { key: "webhook", kind: null, logo: <span className="inline-flex size-[28px] items-center justify-center rounded-lg bg-paper-deep text-body"><Ic n="code" /></span>, title: "Webhook", sub: hooks.length ? `${hooks.filter((h) => !h.paused).length} on` : "Off", on: hooks.some((h) => !h.paused) },
  ];
  // Every tool not connected yet.
  const offers = OFFER.filter((e) => !tools.some((s) => s.kind === e.kind)).map((e) => ({ key: `connect:${e.kind}`, kind: e.kind, logo: <BrandLogo domain={e.domain} name={e.label} size={28} />, small: <BrandLogo domain={e.domain} name={e.label} size={18} />, title: e.label, group: groupLabel(e.kind) }));
  return { tools, hooks, items, offers, first: crmDests[0]?.source_id ?? items[0]!.key, plan: plan.data, planOpen };
}
type Targets = ReturnType<typeof useTargets>;
type ToolPick = Pick<Targets["items"][number], "key" | "kind" | "logo" | "title">;

const matching = <T extends { title: string; group: string }>(offers: T[], find: string) => {
  const word = find.trim().toLowerCase();
  return word ? offers.filter((o) => o.title.toLowerCase().includes(word) || o.group.toLowerCase().includes(word)) : offers;
};

/** Everything about sending to one tool: its settings when it's connected, how to start when it isn't. */
function TargetPane({ at, to, ...props }: Props & { at: ToolPick; to: Targets }) {
  if (at.key === "webhook") return <WebhookPane {...props} hooks={to.hooks} />;
  const locked = at.kind && !planHas(to.plan, toolFeature(at.kind), to.planOpen) ? toolFeature(at.kind) : null;
  if (locked)
    return (
      <>
        <div className="flex items-center gap-[10px]">
          {at.logo}
          <H3>{at.title}</H3>
        </div>
        <Panel>
          <PlanPeek feature={locked} owner={props.role === "owner"} onUpgrade={() => props.navigate("settings", "billing")} />
        </Panel>
        <About kind={at.kind} />
      </>
    );
  const source = to.tools.find((s) => s.id === at.key);
  if (!source) return <Start logo={at.logo} name={at.title} kind={at.kind} button={`Connect ${at.title}`} onClick={() => props.navigate("settings", "sources", `connect=${at.kind}`)} />;
  const e = entryOf(source.kind);
  const Pane = e?.lists ? ListPane : e?.docs ? DocPane : e?.files ? FilesPane : e?.analytics ? EventPane : e?.chat ? AlertPane : e?.rows ? RowsPane : CrmPane;
  return <Pane {...props} source={source} logo={at.logo} />;
}

export function Sync(props: Props) {
  const to = useTargets(props);
  const { items, offers } = to;
  const [find, setFind] = useState("");
  const shown = matching(offers, find);
  const [pick, setPick] = useState<string>(to.first);
  const cur = [...items, ...offers].find((i) => i.key === pick) ?? items[0]!;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[260px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-[860px]:grid-cols-1 max-[860px]:grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex flex-col gap-[2px] overflow-y-auto border-r border-line px-[8px] py-[12px] max-[860px]:flex-row max-[860px]:overflow-x-auto max-[860px]:border-r-0 max-[860px]:border-b max-[860px]:p-[8px]">
        {items.map((i) => (
          <LeftItem
            key={i.key}
            on={cur.key === i.key}
            onClick={() => setPick(i.key)}
            icon={i.logo}
            title={i.title}
            sub={i.sub}
            subTone={i.bad ? "bad" : undefined}
            right={i.on ? <span className="max-[860px]:hidden"><Badge tone="green" dot>On</Badge></span> : null}
          />
        ))}
        {offers.length ? (
          <label className="mx-[2px] mt-[12px] flex h-[34px] shrink-0 items-center gap-[8px] rounded-md bg-card px-[10px] shadow-input max-[860px]:mx-0 max-[860px]:mt-0 max-[860px]:w-[160px]">
            <Ic n="search" className="shrink-0 text-muted" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search tools" aria-label="Search tools" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
          </label>
        ) : null}
        {shown.map((o, n) => (
          <Fragment key={o.key}>
            {o.group !== shown[n - 1]?.group ? <span className={GROUP}>{o.group}</span> : null}
            <button
              type="button"
              aria-current={cur.key === o.key ? "true" : undefined}
              onClick={() => setPick(o.key)}
              className={`flex min-h-[34px] w-full shrink-0 items-center gap-[10px] rounded-lg px-[10px] py-[5px] text-left transition-colors duration-[120ms] max-[860px]:w-auto max-[860px]:whitespace-nowrap ${cur.key === o.key ? "bg-paper-deep font-medium text-ink" : "text-body hover:bg-paper"}`}
            >
              {o.small}
              {o.title}
            </button>
          </Fragment>
        ))}
        {find.trim() && !shown.length ? <span className="px-[10px] py-[10px] text-[13px] text-muted">No matches</span> : null}
      </div>
      <div className="min-w-0 overflow-y-auto px-[16px] pt-[20px] pb-[32px] sm:px-[clamp(16px,3vw,32px)]">
        <div className="flex max-w-[760px] flex-col gap-[16px]">
          <TargetPane key={cur.key} {...props} at={cur} to={to} />
        </div>
      </div>
    </div>
  );
}

/** The tools offered first, when nothing is typed in the search. */
const POPULAR = ["hubspot", "salesforce", "google_sheets", "mailchimp", "slack", "notion"];

/** Settings › Send answers to your tools: one row per tool, and its settings open under it. */
export function SyncGroup(props: Props) {
  const to = useTargets(props);
  const { items, offers } = to;
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState("");
  const found = matching(offers, find);
  const shown = find.trim() || all ? found : POPULAR.flatMap((k) => offers.filter((o) => o.kind === k));
  const row = (t: ToolPick & { sub?: string; bad?: boolean; on?: boolean }) => {
    const on = open === t.key;
    return (
      <div key={t.key} className="border-t border-line first:border-t-0">
        <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px] px-[16px] py-[12px]">
          {t.logo}
          <span className="flex min-w-[180px] flex-1 flex-col">
            <span className="flex flex-wrap items-center gap-[8px] font-medium text-ink">
              {t.title}
              {t.on ? <Badge tone="green" dot>On</Badge> : null}
            </span>
            {t.on || t.bad ? <span className={`text-[13px] ${t.bad ? "text-rose" : "text-muted"}`}>{t.sub}</span> : null}
          </span>
          <button type="button" className={GHOST_SM} aria-expanded={on} aria-label={`${on ? "Close" : t.on ? "Change" : "Set up"} ${t.title}`} onClick={() => setOpen(on ? "" : t.key)}>
            <Ic n={on ? "x" : t.on ? "gear" : "plus"} s={12} />
            {on ? "Close" : t.on ? "Change" : "Set up"}
          </button>
        </div>
        {on ? (
          <div className="anim-rise-sm flex min-w-0 flex-col gap-[16px] overflow-x-auto border-t border-line bg-paper px-[16px] py-[16px]">
            <InRow.Provider value>
              <TargetPane {...props} at={{ ...t, logo: null }} to={to} />
            </InRow.Provider>
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <div className={CARD}>{items.map(row)}</div>
      {offers.length ? (
        <div className={CARD}>
          <div className="flex flex-wrap items-center gap-[10px] border-b border-line px-[16px] py-[12px]">
            <span className="flex-1 font-medium text-ink">Add integration</span>
            <label className="flex h-[34px] w-[220px] max-w-full items-center gap-[8px] rounded-md bg-card px-[10px] shadow-input">
              <Ic n="search" className="shrink-0 text-muted" />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search tools" aria-label="Search tools" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
            </label>
          </div>
          {shown.map(row)}
          {find.trim() && !shown.length ? <p className="px-[16px] py-[14px] text-[13px] text-muted">No matches</p> : null}
          {!find.trim() && !all && shown.length < offers.length ? (
            <div className="border-t border-line px-[16px] py-[10px]">
              <button type="button" className={GHOST_SM} onClick={() => setAll(true)}>
                <Ic n="chev" s={12} />
                {`Show all ${offers.length} integrations`}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** True for a tool's settings opened under its row, which already has the tool's logo and name. */
const InRow = createContext(false);
function H3({ children }: { children: React.ReactNode }) {
  return useContext(InRow) ? null : <h3 className="m-0 flex-1 text-[16px] font-bold tracking-[-0.018em] text-ink">{children}</h3>;
}

/** A tool's main button. In a row of Settings it's white: black belongs to the header's button. */
function GoButton(props: React.ComponentProps<"button">) {
  return <button type="button" {...props} className={`${useContext(InRow) ? GHOST : BTN} self-start`} />;
}

/** What a tool that isn't sending this form's leads yet is, and what people do with it (src/lib/sources/details.ts). */
function About({ kind }: { kind: string | null }) {
  const detail = kind ? detailsOf(kind) : null;
  return detail ? (
    <div className="mt-[8px] flex min-w-0 flex-col gap-[20px]">
      <ToolAbout detail={detail} />
    </div>
  ) : null;
}

function Start({ logo, name, kind = null, button, onClick, busy = false }: { logo: React.ReactNode; name: string; kind?: string | null; button: string; onClick: () => void; busy?: boolean }) {
  const inRow = useContext(InRow);
  return (
    <>
      <div className="flex items-center gap-[10px]">
        {logo}
        <H3>{name}</H3>
      </div>
      {inRow ? (
        <ol className="flex list-decimal flex-col gap-[4px] pl-[18px] text-[13px] leading-[1.5] text-body">
          <li>{button.startsWith("Connect") ? `Sign in to ${name} and authorize Claritia.` : `${name} is already connected. Select the button to continue.`}</li>
          <li>Choose a destination for each field.</li>
          <li>Submit a test response and confirm that it arrives.</li>
        </ol>
      ) : null}
      <GoButton onClick={onClick} disabled={busy}>
        {busy ? <Spinner size={12} /> : inRow ? <Ic n="link" /> : null}
        {button}
      </GoButton>
      <About kind={kind} />
    </>
  );
}

function CrmPane({ sb, session, ws, form, formId, dests, failed, reload, patchDests, onFix, issueCtx, source, logo, crm }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const note = useNote();
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  /** Pause and resume show at once and go back, with the error, if the save fails. */
  const quick = async (change: (ds: Destination[]) => Destination[], fn: () => Promise<unknown>, words?: string) => {
    if (!patchDests) return run(fn, words);
    setError("");
    setBusy(true);
    patchDests(change);
    try {
      await fn();
      if (words) note.show(words);
    } catch (e) {
      patchDests(() => dests);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (body: object) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, ...body });
  const fails = useQuery(`form:${formId}:fails:${d?.id ?? ""}:${failed[d?.id ?? ""] ?? 0}`, async () => (d ? ((must(await sb.from("deliveries").select("id, error").eq("destination_id", d.id).eq("status", "failed").order("created_at", { ascending: false }).limit(200)) ?? []) as { id: string; error: string | null }[]) : []));
  if (!d) return <Start logo={logo} name={source.name} kind={source.kind} button={`Send leads to ${source.name}`} busy={busy} onClick={() => void run(() => save({ kind: "source", sourceId: source.id, name: source.name }), `Lead sync to ${source.name} is on`)} />;
  const r: SyncRules = rulesOf(d.config) ?? BEFORE;
  const set = (patch: Partial<SyncRules>) => void run(() => save({ id: d.id, kind: "source", sourceId: d.source_id, name: d.name, rules: { ...r, ...patch } }));
  const list = fails.data ?? [];
  const dupes = list.filter((x) => x.error?.startsWith(DUPLICATE));
  const week = failed[d.id] ?? 0;
  const fields = allFields(form).filter((f) => f.type !== "heading" && f.type !== "paragraph" && f.type !== "hidden");
  const crmProps = crm.ctx.get(source.id)?.props ?? null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d.paused ? <Badge tone="amber">Paused</Badge> : <Badge tone="green" dot>{d.config.host ? `Connected to ${d.config.host}` : "Connected"}</Badge>}
      </div>
      {list.length ? (
        <div className="flex w-full flex-wrap items-center gap-[10px] rounded-lg bg-warning-soft px-[12px] py-[10px] text-[13px]">
          <span className="min-w-0 flex-1 text-body [overflow-wrap:anywhere]">
            <b className="font-semibold text-ink">{`${week || list.length} ${(week || list.length) === 1 ? "lead failed to sync" : "leads failed to sync"} reach ${source.name}${week ? " this week" : ""}.`}</b> {list[0]!.error ?? ""}
          </span>
          <button type="button" className={GHOST_SM} disabled={busy} onClick={() => void run(async () => must(await sb.rpc("deliveries_replay", { p_ids: list.filter((x) => !x.error?.startsWith(DUPLICATE)).map((x) => x.id) })), "Resent")}>
            Resend
          </button>
          {dupes.length ? (
            <button type="button" className={GHOST_SM} disabled={busy} onClick={() => void run(async () => must(await sb.rpc("deliveries_create_anyway", { p_ids: dupes.map((x) => x.id) })), "Created")}>
              Create anyway
            </button>
          ) : null}
        </div>
      ) : null}
      <ErrorNote message={error || fails.error} onRetry={!error && fails.error ? fails.reload : undefined} />
      <div className={CARD}>
        {source.kind === "salesforce" ? (
          <div className={CROW}>
            <RowText title="Create as" />
            <Seg label="Create as" value={r.create} onChange={(v) => set({ create: v })} options={[{ value: "Contact", label: "Contacts" }, { value: "Lead", label: "Leads" }]} />
          </div>
        ) : null}
        <div className={CROW}>
          <RowText title={`When the email is already in ${source.name}`} sub={r.match === "email_name" ? "Matched by email, then by name and company domain" : "Matched by email"} />
          <Seg
            label={`When the email is already in ${source.name}`}
            value={r.exists === "never" ? "skip" : "update"}
            onChange={(v) => set({ exists: v === "skip" ? "never" : r.exists === "never" ? "if_empty" : r.exists })}
            options={[{ value: "update", label: "Update the record" }, { value: "new", label: "Create a new record", disabled: true, title: `${source.name} stores one contact per email address` }, { value: "skip", label: "Skip" }]}
          />
        </div>
        <div className={CROW}>
          <RowText title="Owner" sub={r.assign === "claritia" ? `Assigned by Routing. Records already owned in ${source.name} keep their owner.` : `Assigned by ${source.name}'s assignment rules`} />
          <Seg label="Owner" value={r.assign} onChange={(v) => set({ assign: v, owner: v === "claritia" ? "keep" : r.owner })} options={[{ value: "claritia", label: "Assigned by Routing" }, { value: "crm", label: `Assigned by ${source.name}` }]} />
        </div>
        <div className={CROW}>
          <RowText title="Send email consent" sub={`As ${source.name} subscription status`} />
          <Tg label="Send email consent" on={r.consent} onChange={(v) => set({ consent: v })} />
        </div>
        {source.kind === "salesforce" ? <CampaignRow sb={sb} session={session} ws={ws} formId={formId} source={source.id} /> : null}
      </div>
      <div className={CARD}>
        <div className={`${CROW} min-h-[44px]`}>
          <RowText title="Fields" />
          <span className="text-[12px] text-muted">Edit field mapping on each question in Build</span>
        </div>
        <table className="w-full border-collapse border-t border-line text-[13px]">
          <thead>
            <tr>
              <th className="border-b border-line bg-paper px-[12px] py-[9px] text-left text-[12px] font-medium text-muted">Question</th>
              <th className="border-b border-line bg-paper px-[12px] py-[9px] text-left text-[12px] font-medium text-muted">{`${source.name} field`}</th>
              <th className="border-b border-line bg-paper px-[12px] py-[9px]" />
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const link = f.crm?.source === source.id ? f.crm : null;
              const p = link ? crmProps?.find((x) => x.name === link.property) : undefined;
              const issue = link ? issuesOf(f, issueCtx).find((i) => i.where === "save") : undefined;
              return (
                <tr key={f.id} className="[&:last-child>td]:border-b-0">
                  <td className="border-b border-line px-[12px] py-[9px]">{f.label || "Untitled question"}</td>
                  <td className="border-b border-line px-[12px] py-[9px]">{link ? (p?.label ?? link.label ?? link.property) : <span className="text-faint">Not sent</span>}</td>
                  <td className="border-b border-line px-[12px] py-[9px] text-right">
                    {issue ? (
                      <button type="button" onClick={() => onFix(f.id)} className={`inline-flex h-[22px] items-center rounded-sm px-[10px] text-[12px] font-medium ${issue.lvl === "bad" ? "bg-rose-wash text-rose" : "bg-butter-wash text-butter"}`}>
                        {issue.lvl === "bad" ? "Fix" : "Check choices"}
                      </button>
                    ) : link ? (
                      <Badge tone="green" dot>
                        OK
                      </Badge>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={CARD}>
        <div className={CROW}>
          <RowText title={d.paused ? `Resend to ${source.name}` : `Stop sending to ${source.name}`} sub="Claritia keeps receiving leads" />
          <button
            type="button"
            className={d.paused ? GHOST_SM : GHOST_SM_RED}
            disabled={busy}
            onClick={async () => {
              if (!d.paused && !(await askConfirm(`Stop sending leads to ${source.name}`, { body: "Claritia keeps receiving leads. You can turn sync back on at any time.", ok: "Turn off", danger: true }))) return;
              await quick(
                (ds) => ds.map((x) => (x.id === d.id ? { ...x, paused: !d.paused } : x)),
                async () => must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !d.paused })),
                d.paused ? `Lead sync to ${source.name} resumed` : `Stopped sending to ${source.name}`,
              );
            }}
          >
            {d.paused ? "Turn on" : "Turn off"}
          </button>
        </div>
      </div>
      {note.node}
    </>
  );
}

/** The Salesforce Campaign each answer joins (222), when this Salesforce is the one that syncs Campaigns. */
const NO_CAMPAIGN = "none";
function CampaignRow({ sb, session, ws, formId, source }: Pick<Props, "sb" | "session" | "ws" | "formId"> & { source: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const cur = useQuery(`form:${formId}:campaign`, () => campaignLink(sb, "form", formId));
  const here = cur.data?.source_id === source;
  const list = useQuery(here ? `sf_campaigns:${source}` : null, () => sfCampaigns(session, ws.id, source));
  if (!here) return null;
  const link = cur.data?.link ?? null;
  // The Campaign picked before still shows when Salesforce no longer lists it.
  const all = [...(link && !list.data?.some((c) => c.id === link.campaign_id) ? [{ id: link.campaign_id, name: link.campaign_name }] : []), ...(list.data ?? [])];
  const pick = async (id: string) => {
    const c = all.find((x) => x.id === id) ?? null;
    await attempt(async () => {
      if (await setCampaign(session, ws.id, source, "form", formId, c)) cur.reload();
    }, { setError, setBusy });
  };
  return (
    <>
      <div className={CROW}>
        <RowText title="Add to a Campaign" />
        <Select value={link?.campaign_id ?? NO_CAMPAIGN} ariaLabel="Campaign" align="right" disabled={busy || !list.data} className="h-[32px] min-w-[180px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input" options={[{ value: NO_CAMPAIGN, label: "No Campaign" }, ...all.map((c) => ({ value: c.id, label: c.name }))]} onChange={(id) => void pick(id)} />
      </div>
      {error || list.error ? (
        <div className="px-[16px] pb-[12px]">
          <ErrorNote message={error || list.error} />
        </div>
      ) : null}
    </>
  );
}

/** What each email tool calls the thing a person joins. */
const LIST_WORD: Record<string, string> = { mailchimp: "Audience", kit: "Form", mailerlite: "Group" };

/**
 * An email tool (docs/integrations-plan.md step 1): each lead joins one of its lists, with tags where the tool keeps
 * them. Subscribe: only people who ticked the consent box, or everyone.
 */
function ListPane({ sb, session, ws, formId, dests, failed, reload, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const entry = entryOf(source.kind);
  const word = LIST_WORD[source.kind] ?? "List";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pickNew, setPickNew] = useState<{ id: string; name: string } | null>(null);
  const [tag, setTag] = useState("");
  const note = useNote();
  const lists = useQuery(`tool_lists:${source.id}`, async () => {
    const res = await fetch(`/api/forms/tool-lists?workspaceId=${encodeURIComponent(ws.id)}&sourceId=${encodeURIComponent(source.id)}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
    const j = (await res.json().catch(() => ({}))) as { lists?: { id: string; name: string }[]; error?: string };
    if (!j.lists) throw new UserError(j.error ?? "The lists couldn't be loaded.");
    return j.lists;
  });
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const save = (body: object) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name, ...body });
  const fails = useQuery(`form:${formId}:fails:${d?.id ?? ""}:${failed[d?.id ?? ""] ?? 0}`, async () => (d ? ((must(await sb.from("deliveries").select("id, error").eq("destination_id", d.id).eq("status", "failed").order("created_at", { ascending: false }).limit(200)) ?? []) as { id: string; error: string | null }[]) : []));
  const options = (lists.data ?? []).map((l) => ({ value: l.id, label: l.name }));
  const listPicker = (value: string, onPick: (l: { id: string; name: string }) => void) => (
    <Select
      value={value}
      options={options}
      ariaLabel={word}
      placeholder={lists.data ? `Select a ${word.toLowerCase()}` : "Reading…"}
      disabled={!lists.data || busy}
      className="h-[32px] min-w-[200px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input"
      onChange={(id) => onPick({ id, name: lists.data?.find((l) => l.id === id)?.name ?? id })}
    />
  );

  if (!d)
    return (
      <>
        <div className="flex flex-wrap items-center gap-[10px]">
          {logo}
          <H3>{source.name}</H3>
        </div>
        <div className={CARD}>
          <div className={CROW}>
            <RowText title={word} />
            {listPicker(pickNew?.id ?? "", setPickNew)}
          </div>
        </div>
        <ErrorNote message={error || lists.error} onRetry={!error && lists.error ? lists.reload : undefined} />
        <GoButton disabled={!pickNew || busy} onClick={() => void run(() => save({ list: pickNew }), `Leads are now added to ${pickNew?.name ?? source.name}`)}>
          {busy ? <Spinner size={12} /> : null}
          {`Add leads to ${source.name}`}
        </GoButton>
      </>
    );

  const r: SyncRules = rulesOf(d.config) ?? { ...NEW_RULES, consent: false };
  const pick = listOf(d.config);
  const list = fails.data ?? [];
  const week = failed[d.id] ?? 0;
  const setTags = (tags: string[]) => void run(() => save({ id: d.id, tags }));
  const addTag = () => {
    const t = tag.trim();
    if (!t || pick.tags.some((x) => x.toLowerCase() === t.toLowerCase())) return setTag("");
    setTag("");
    setTags([...pick.tags, t]);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d.paused ? <Badge tone="amber">Paused</Badge> : <Badge tone="green" dot>Connected</Badge>}
      </div>
      {list.length ? (
        <div className="flex w-full flex-wrap items-center gap-[10px] rounded-lg bg-warning-soft px-[12px] py-[10px] text-[13px]">
          <span className="min-w-0 flex-1 text-body [overflow-wrap:anywhere]">
            <b className="font-semibold text-ink">{`${week || list.length} ${(week || list.length) === 1 ? "lead failed to sync" : "leads failed to sync"} reach ${source.name}${week ? " this week" : ""}.`}</b> {list[0]!.error ?? ""}
          </span>
          <button type="button" className={GHOST_SM} disabled={busy || !pick.list} onClick={() => void run(async () => must(await sb.rpc("deliveries_replay", { p_ids: list.map((x) => x.id) })), "Resent")}>
            Resend
          </button>
        </div>
      ) : null}
      <ErrorNote message={error || lists.error} onRetry={!error && lists.error ? lists.reload : undefined} />
      <div className={CARD}>
        <div className={CROW}>
          <RowText title={word} />
          {listPicker(pick.list?.id ?? "", (l) => void run(() => save({ id: d.id, list: l }), `Leads are now added to ${l.name}`))}
        </div>
        {entry?.tags ? (
          <div className={CROW}>
            <RowText title="Tags" />
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-[6px]">
              {pick.tags.map((t) => (
                <span key={t} className="inline-flex h-[26px] items-center gap-[4px] rounded-sm bg-paper-deep pr-[4px] pl-[10px] text-[12px] text-ink">
                  <span className="[overflow-wrap:anywhere]">{t}</span>
                  <button type="button" aria-label={`Remove ${t}`} title={`Remove ${t}`} disabled={busy} onClick={() => setTags(pick.tags.filter((x) => x !== t))} className="inline-flex size-[18px] items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink">
                    <Ic n="x" />
                  </button>
                </span>
              ))}
              {pick.tags.length < 10 ? (
                <input
                  value={tag}
                  maxLength={100}
                  aria-label="Add a tag"
                  placeholder="Add a tag"
                  onChange={(e) => setTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  onBlur={addTag}
                  className="h-[28px] w-[140px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input outline-none placeholder:text-faint"
                />
              ) : null}
            </div>
          </div>
        ) : null}
        <div className={CROW}>
          <RowText title="Subscribe" />
          <Seg label="Subscribe" value={r.consent ? "consent" : "all"} onChange={(v) => void run(() => save({ id: d.id, rules: { ...r, consent: v === "consent" } }))} options={[{ value: "consent", label: "With consent only" }, { value: "all", label: "Everyone" }]} />
        </div>
      </div>
      <div className={CARD}>
        <div className={CROW}>
          <RowText title={d.paused ? `Resend to ${source.name}` : `Stop sending to ${source.name}`} />
          <button
            type="button"
            className={d.paused ? GHOST_SM : GHOST_SM_RED}
            disabled={busy}
            onClick={async () => {
              if (!d.paused && !(await askConfirm(`Stop adding leads to ${source.name}`, { body: "Claritia keeps receiving leads. You can turn sync back on at any time.", ok: "Turn off", danger: true }))) return;
              await run(async () => must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !d.paused })), d.paused ? `Lead sync to ${source.name} resumed` : `Stopped sending to ${source.name}`);
            }}
          >
            {d.paused ? "Turn on" : "Turn off"}
          </button>
        </div>
      </div>
      {note.node}
    </>
  );
}

/** What a row tool calls the place rows go. */
/** Google Docs, DocuSign and PandaDoc (docs/integrations-plan.md, Next step 11): a document per fill from a template. */
function DocPane({ sb, session, ws, formId, dests, failed, reload, patchDests, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const byLink = !!entryOf(source.kind)?.link;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const note = useNote();
  const headers = { Authorization: `Bearer ${session.access_token}` };
  const templates = useQuery(byLink ? null : `tool_targets:${source.id}`, async () => {
    const res = await fetch(`/api/forms/tool-targets?workspaceId=${encodeURIComponent(ws.id)}&sourceId=${encodeURIComponent(source.id)}`, { headers });
    const j = (await res.json().catch(() => ({}))) as { targets?: Target[]; error?: string };
    if (!j.targets) throw new UserError(j.error ?? "The templates couldn't be loaded.");
    return j.targets;
  });
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const save = (target: Target) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name, ...(d ? { id: d.id } : {}), target });
  const target = d ? targetOf(d.config) : null;
  const week = d ? (failed[d.id] ?? 0) : 0;
  const takeLink = () => {
    const l = link.trim();
    if (!l) return;
    void run(async () => {
      const t = (await postJson<{ target: Target }>(session, "/api/forms/tool-targets", { workspaceId: ws.id, sourceId: source.id, action: "link", link: l })).target;
      await save(t);
      setLink("");
    }, "A document is now created for each submission");
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d ? <Badge tone={d.paused ? "gray" : "green"} dot>{d.paused ? "Paused" : "On"}</Badge> : null}
      </div>
      <ErrorNote message={error || templates.error} onRetry={!error && templates.error ? templates.reload : undefined} />
      <div className={CARD}>
        {byLink ? (
          <div className={CROW}>
            <RowText title={target ? `Template: ${target.name}` : "Template doc"} />
            <div className="flex min-w-0 flex-1 items-center justify-end gap-[6px] max-[860px]:basis-full">
              <input
                value={link}
                maxLength={1000}
                aria-label="Template doc link"
                placeholder="Paste the template doc's link"
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    takeLink();
                  }
                }}
                className="h-[32px] min-w-0 flex-1 rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input outline-none placeholder:text-faint"
              />
              <button type="button" className={GHOST_SM} disabled={busy || !link.trim()} onClick={takeLink}>
                Use
              </button>
            </div>
          </div>
        ) : (
          <div className={CROW}>
            <RowText title="Template" />
            <Select
              value={target?.id ?? ""}
              options={[...(templates.data ?? []), ...(target && !templates.data?.some((t) => t.id === target.id) ? [target] : [])].map((t) => ({ value: t.id, label: t.name }))}
              ariaLabel="Template"
              placeholder={templates.data ? "Choose a template" : "Reading…"}
              disabled={!templates.data || busy}
              className="h-[32px] min-w-[200px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input"
              onChange={(id) => {
                const t = templates.data?.find((x) => x.id === id);
                if (t) void run(() => save(t), `${t.name} is now created for each submission`);
              }}
            />
          </div>
        )}
        {d ? (
          <div className={CROW}>
            <RowText title="Document per submission" sub={week ? `${week} failed this week` : undefined} tone={week ? "bad" : undefined} />
            <Tg
              label="Document per submission"
              on={!d.paused}
              onChange={(on) => {
                patchDests?.((ds) => ds.map((x) => (x.id === d.id ? { ...x, paused: !on } : x)));
                void run(async () => {
                  try {
                    must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !on }));
                  } catch (e) {
                    // The switch goes back with the error.
                    patchDests?.(() => dests);
                    throw e;
                  }
                });
              }}
            />
          </div>
        ) : null}
      </div>
      {d ? (
        <button
          type="button"
          className={`${GHOST_SM_RED} self-start`}
          disabled={busy}
          onClick={async () => {
            if (!(await askConfirm(`Stop creating documents in ${source.name}`, { ok: "Remove", danger: true }))) return;
            await run(async () => must(await sb.rpc("form_destination_delete", { p_id: d.id })));
          }}
        >
          <Ic n="trash" />
          Remove
        </button>
      ) : null}
      {note.node}
    </>
  );
}

/** Teams and Discord (docs/integrations-plan.md, Next step 5): an alert in a channel for each fill, beside Slack. */
/**
 * Google Drive, OneDrive, Dropbox, Box and Amazon S3 (docs/integrations-plan.md, Next step 9): each fill's uploads
 * copied into a folder named after the fill. Pick the folder (Drive: a new one Claritia makes; S3: the bucket the
 * connection names), then on or off.
 */
function FilesPane({ sb, session, ws, form, formId, dests, failed, reload, patchDests, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const s3 = source.kind === "s3";
  const listable = source.kind === "onedrive" || source.kind === "dropbox" || source.kind === "box";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const note = useNote();
  const headers = { Authorization: `Bearer ${session.access_token}` };
  const folders = useQuery(listable ? `tool_targets:${source.id}` : null, async () => {
    const res = await fetch(`/api/forms/tool-targets?workspaceId=${encodeURIComponent(ws.id)}&sourceId=${encodeURIComponent(source.id)}`, { headers });
    const j = (await res.json().catch(() => ({}))) as { targets?: Target[]; error?: string };
    if (!j.targets) throw new UserError(j.error ?? "The folders couldn't be loaded.");
    return j.targets;
  });
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const save = (target?: Target) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name, ...(d ? { id: d.id } : {}), ...(target ? { target } : {}) });
  const makeNew = () =>
    void run(async () => {
      const r = await postJson<{ target: Target }>(session, "/api/forms/tool-targets", { workspaceId: ws.id, sourceId: source.id, action: "folder", name: `${form.title?.trim() || "Form"} uploads` });
      await save(r.target);
    }, "Files are now saved to the new folder");
  const target = d ? targetOf(d.config) : null;
  const week = d ? (failed[d.id] ?? 0) : 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d && (target || s3) ? <Badge tone={d.paused ? "gray" : "green"} dot>{d.paused ? "Paused" : "On"}</Badge> : null}
      </div>
      <ErrorNote message={error || folders.error} onRetry={!error && folders.error ? folders.reload : undefined} />
      <div className={CARD}>
        {!s3 ? (
          <div className={CROW}>
            <RowText title="Folder" sub={target?.name} />
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-[8px]">
              {listable ? (
                <Select
                  value={target?.id ?? ""}
                  options={[...(folders.data ?? []), ...(target && !folders.data?.some((t) => t.id === target.id) ? [target] : [])].map((t) => ({ value: t.id, label: t.name }))}
                  ariaLabel="Folder"
                  placeholder={folders.data ? "Select a folder" : "Reading…"}
                  disabled={!folders.data || busy}
                  className="h-[32px] min-w-[200px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input"
                  onChange={(id) => {
                    const t = folders.data?.find((x) => x.id === id);
                    if (t) void run(() => save(t), `Files are now saved to ${t.name}`);
                  }}
                />
              ) : null}
              <button type="button" className={GHOST_SM} disabled={busy} onClick={makeNew}>
                New folder
              </button>
            </div>
          </div>
        ) : null}
        {d && (target || s3) ? (
          <div className={CROW}>
            <RowText title="Copy uploaded files" sub={week ? `${week} failed to copy this week` : undefined} tone={week ? "bad" : undefined} />
            <Tg
              label="Copy uploaded files"
              on={!d.paused}
              onChange={(on) => {
                patchDests?.((ds) => ds.map((x) => (x.id === d.id ? { ...x, paused: !on } : x)));
                void run(async () => {
                  try {
                    must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !on }));
                  } catch (e) {
                    // The switch goes back with the error.
                    patchDests?.(() => dests);
                    throw e;
                  }
                });
              }}
            />
          </div>
        ) : null}
      </div>
      {s3 && !d ? (
        <GoButton disabled={busy} onClick={() => void run(() => save(), `Files are now saved to ${source.name}`)}>
          {busy ? <Spinner size={12} /> : null}
          {`Copy files to ${source.name}`}
        </GoButton>
      ) : null}
      {d ? (
        <button
          type="button"
          className={`${GHOST_SM_RED} self-start`}
          disabled={busy}
          onClick={async () => {
            if (!(await askConfirm(`Stop copying files to ${source.name}`, { ok: "Remove", danger: true }))) return;
            await run(async () => must(await sb.rpc("form_destination_delete", { p_id: d.id })));
          }}
        >
          <Ic n="trash" />
          Remove
        </button>
      ) : null}
      {note.node}
    </>
  );
}

/** Segment, PostHog, Mixpanel and Amplitude (docs/integrations-plan.md, Next step 8): a Form Submitted event for each fill. */
function EventPane({ sb, session, ws, formId, dests, failed, reload, patchDests, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const note = useNote();
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const week = d ? (failed[d.id] ?? 0) : 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d ? <Badge tone={d.paused ? "gray" : "green"} dot>{d.paused ? "Paused" : "On"}</Badge> : null}
      </div>
      <ErrorNote message={error} />
      {d ? (
        <div className={CARD}>
          <div className={CROW}>
            <RowText title="Form Submitted event per submission" sub={week ? `${week} failed this week` : undefined} tone={week ? "bad" : undefined} />
            <Tg
              label="Form Submitted event per submission"
              on={!d.paused}
              onChange={(on) => {
                patchDests?.((ds) => ds.map((x) => (x.id === d.id ? { ...x, paused: !on } : x)));
                void run(async () => {
                  try {
                    must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !on }));
                  } catch (e) {
                    // The switch goes back with the error.
                    patchDests?.(() => dests);
                    throw e;
                  }
                });
              }}
            />
          </div>
        </div>
      ) : (
        <GoButton
          disabled={busy}
          onClick={() => void run(() => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name }), `Submissions are now sent to ${source.name}`)}
        >
          {busy ? <Spinner size={12} /> : null}
          {`Send submissions to ${source.name}`}
        </GoButton>
      )}
      {d ? (
        <button
          type="button"
          className={`${GHOST_SM_RED} self-start`}
          disabled={busy}
          onClick={async () => {
            if (!(await askConfirm(`Stop sending submissions to ${source.name}`, { ok: "Remove", danger: true }))) return;
            await run(async () => must(await sb.rpc("form_destination_delete", { p_id: d.id })));
          }}
        >
          <Ic n="trash" />
          Remove
        </button>
      ) : null}
      {note.node}
    </>
  );
}

function AlertPane({ sb, session, ws, formId, dests, failed, reload, patchDests, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const pick = !!entryOf(source.kind)?.channels;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const note = useNote();
  const channels = useQuery(pick ? `tool_targets:${source.id}` : null, async () => {
    const res = await fetch(`/api/forms/tool-targets?workspaceId=${encodeURIComponent(ws.id)}&sourceId=${encodeURIComponent(source.id)}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
    const j = (await res.json().catch(() => ({}))) as { targets?: Target[]; error?: string };
    if (!j.targets) throw new UserError(j.error ?? "The channels couldn't be loaded.");
    return j.targets;
  });
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const save = (target?: Target) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name, ...(d ? { id: d.id } : {}), ...(target ? { target } : {}) });
  const target = d ? targetOf(d.config) : null;
  const week = d ? (failed[d.id] ?? 0) : 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d ? <Badge tone={d.paused ? "gray" : "green"} dot>{d.paused ? "Paused" : "On"}</Badge> : null}
      </div>
      <ErrorNote message={error || channels.error} onRetry={!error && channels.error ? channels.reload : undefined} />
      <div className={CARD}>
        {pick ? (
          <div className={CROW}>
            <RowText title="Channel" />
            <Select
              value={target?.id ?? ""}
              options={[...(channels.data ?? []), ...(target && !channels.data?.some((t) => t.id === target.id) ? [target] : [])].map((t) => ({ value: t.id, label: t.name }))}
              ariaLabel="Channel"
              placeholder={channels.data ? "Select a channel" : "Reading…"}
              disabled={!channels.data || busy}
              className="h-[32px] min-w-[200px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input"
              onChange={(id) => {
                const t = channels.data?.find((x) => x.id === id);
                if (t) void run(() => save(t), `Notifications are now sent to ${t.name}`);
              }}
            />
          </div>
        ) : null}
        {d ? (
          <div className={CROW}>
            <RowText title="Notification per submission" sub={week ? `${week} failed this week` : undefined} tone={week ? "bad" : undefined} />
            <Tg
              label="Notification per submission"
              on={!d.paused}
              onChange={(on) => {
                patchDests?.((ds) => ds.map((x) => (x.id === d.id ? { ...x, paused: !on } : x)));
                void run(async () => {
                  try {
                    must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !on }));
                  } catch (e) {
                    // The switch goes back with the error.
                    patchDests?.(() => dests);
                    throw e;
                  }
                });
              }}
            />
          </div>
        ) : null}
      </div>
      {!d && !pick ? (
        <GoButton disabled={busy} onClick={() => void run(() => save(), `Notifications are now sent to ${source.name}`)}>
          {busy ? <Spinner size={12} /> : null}
          {`Notify ${source.name} on each submission`}
        </GoButton>
      ) : null}
      {d ? (
        <button
          type="button"
          className={`${GHOST_SM_RED} self-start`}
          disabled={busy}
          onClick={async () => {
            if (!(await askConfirm(`Stop notifications in ${source.name}`, { ok: "Remove", danger: true }))) return;
            await run(async () => must(await sb.rpc("form_destination_delete", { p_id: d.id })));
          }}
        >
          <Ic n="trash" />
          Remove
        </button>
      ) : null}
      {note.node}
    </>
  );
}

const TARGET_WORD: Record<string, string> = {
  google_sheets: "Sheet",
  airtable: "Table",
  notion: "Database",
  postgres: "Table",
  mysql: "Table",
  excel: "Workbook",
  // Work tools (docs/integrations-plan.md, Next step 10): where each fill's item goes.
  linear: "Team",
  trello: "List",
  clickup: "List",
  monday_work: "Board",
  smartsuite: "Table",
  zendesk: "Group",
  freshdesk: "Group",
  intercom: "Inbox",
};
type Target = { id: string; name: string; url?: string; sheet?: string };

// Google Sheets, Airtable, Notion, Excel Online, PostgreSQL and MySQL (docs/integrations-plan.md step 2): a row per
// fill in the sheet, table or database picked here. Google Sheets makes a new sheet or takes one's link; Airtable and
// Notion pick from their own list; Excel picks a workbook or takes one's link; PostgreSQL and MySQL take a table name
// and make the table if it isn't there.
function RowsPane({ sb, session, ws, form, formId, dests, failed, reload, source, logo }: Props & { source: SourceRow; logo: React.ReactNode }) {
  const d = dests.find((x) => x.kind === "source" && x.source_id === source.id);
  const google = source.kind === "google_sheets";
  const xl = source.kind === "excel";
  // Where a pasted link goes: a sheet or a workbook.
  const thing = xl ? "workbook" : "sheet";
  const sql = source.kind === "postgres" || source.kind === "mysql";
  const word = TARGET_WORD[source.kind] ?? "Table";
  // A work tool makes an item per fill; the sheets and databases a row.
  const goes = entryOf(source.kind)?.work ? "Destination" : "Destination";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  // A table name from the form's: "Book a demo" → book_a_demo_fills.
  const [table, setTable] = useState(() => {
    const n = (form.title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50);
    return `${n && /^[a-z]/.test(n) ? n : `form_${n}`.replace(/_+$/, "")}_fills`;
  });
  const note = useNote();
  const headers = { Authorization: `Bearer ${session.access_token}` };
  const targets = useQuery(google || sql ? null : `tool_targets:${source.id}`, async () => {
    const res = await fetch(`/api/forms/tool-targets?workspaceId=${encodeURIComponent(ws.id)}&sourceId=${encodeURIComponent(source.id)}`, { headers });
    const j = (await res.json().catch(() => ({}))) as { targets?: Target[]; error?: string };
    if (!j.targets) throw new UserError(j.error ?? `The ${word.toLowerCase()}s couldn't be loaded.`);
    return j.targets;
  });
  const run = async (fn: () => Promise<unknown>, words?: string) => {
    await attempt(async () => {
      await fn();
      if (words) note.show(words);
      reload();
    }, { setError, setBusy });
  };
  const save = (target: Target) => postJson(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "source", sourceId: source.id, name: source.name, ...(d ? { id: d.id } : {}), target });
  const sheet = async (body: object) => (await postJson<{ target: Target }>(session, "/api/forms/tool-targets", { workspaceId: ws.id, sourceId: source.id, ...body })).target;
  const makeNew = () => void run(async () => save(await sheet({ action: "create", name: form.title?.trim() || "Form submissions" })), "Rows are now added to the new sheet");
  const takeLink = () => {
    const l = link.trim();
    if (!l) return;
    void run(async () => {
      await save(await sheet({ action: "link", link: l }));
      setLink("");
    }, `Rows are now added to that ${thing}`);
  };
  const takeTable = () => {
    const t = table.trim();
    if (t) void run(() => sheet({ action: "table", name: t }).then(save), `Rows are now added to ${t}`);
  };
  const fails = useQuery(`form:${formId}:fails:${d?.id ?? ""}:${failed[d?.id ?? ""] ?? 0}`, async () => (d ? ((must(await sb.from("deliveries").select("id, error").eq("destination_id", d.id).eq("status", "failed").order("created_at", { ascending: false }).limit(200)) ?? []) as { id: string; error: string | null }[]) : []));
  const target = d ? targetOf(d.config) : null;
  const picker = (
    <Select
      value={target?.id ?? ""}
      options={[...(targets.data ?? []), ...(target && !targets.data?.some((t) => t.id === target.id) ? [target] : [])].map((t) => ({ value: t.id, label: t.name }))}
      ariaLabel={word}
      placeholder={targets.data ? `Select a ${word.toLowerCase()}` : "Reading…"}
      disabled={!targets.data || busy}
      className="h-[32px] min-w-[200px] rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input"
      onChange={(id) => {
        const t = targets.data?.find((x) => x.id === id);
        if (t) void run(() => save(t), `${goes} to ${t.name} now`);
      }}
    />
  );
  const linkRow = (
    <div className={CROW}>
      <RowText title={target ? `Use another ${thing}` : xl ? "Paste a link" : "Use an existing sheet"} />
      <div className="flex min-w-0 flex-1 items-center justify-end gap-[6px] max-[860px]:basis-full">
        <input
          value={link}
          maxLength={1000}
          aria-label={xl ? "Workbook link" : "Sheet link"}
          placeholder={`Paste the ${thing}'s link`}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              takeLink();
            }
          }}
          className="h-[32px] min-w-0 flex-1 rounded-[8px] bg-card px-[10px] text-[13px] text-ink shadow-input outline-none placeholder:text-faint"
        />
        <button type="button" className={GHOST_SM} disabled={busy || !link.trim()} onClick={takeLink}>
          Use
        </button>
      </div>
    </div>
  );
  const tableBox = (
    <input
      value={table}
      maxLength={127}
      aria-label="Table name"
      spellCheck={false}
      onChange={(e) => setTable(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          takeTable();
        }
      }}
      className="h-[32px] min-w-0 flex-1 rounded-[8px] bg-card px-[10px] font-mono text-[13px] text-ink shadow-input outline-none placeholder:text-faint"
    />
  );

  if (!d || !target)
    return (
      <>
        <div className="flex flex-wrap items-center gap-[10px]">
          {logo}
          <H3>{source.name}</H3>
        </div>
        <ErrorNote message={error || targets.error} onRetry={!error && targets.error ? targets.reload : undefined} />
        {sql ? (
          <>
            <div className={CARD}>
              <div className={CROW}>
                <RowText title="Table" />
                <div className="flex min-w-0 flex-1 items-center justify-end max-[860px]:basis-full">{tableBox}</div>
              </div>
            </div>
            <GoButton disabled={busy || !table.trim()} onClick={takeTable}>
              {busy ? <Spinner size={12} /> : null}
              {`Send rows to ${source.name}`}
            </GoButton>
          </>
        ) : google ? (
          <>
            <GoButton disabled={busy} onClick={makeNew}>
              {busy ? <Spinner size={12} /> : null}
              Send rows to a new sheet
            </GoButton>
            <div className={CARD}>{linkRow}</div>
          </>
        ) : (
          <div className={CARD}>
            <div className={CROW}>
              <RowText title={word} />
              {picker}
            </div>
            {xl ? linkRow : null}
          </div>
        )}
        {note.node}
      </>
    );

  const list = fails.data ?? [];
  const week = failed[d.id] ?? 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-[10px]">
        {logo}
        <H3>{source.name}</H3>
        {d.paused ? <Badge tone="amber">Paused</Badge> : <Badge tone="green" dot>Connected</Badge>}
      </div>
      {list.length ? (
        <div className="flex w-full flex-wrap items-center gap-[10px] rounded-lg bg-warning-soft px-[12px] py-[10px] text-[13px]">
          <span className="min-w-0 flex-1 text-body [overflow-wrap:anywhere]">
            <b className="font-semibold text-ink">{`${week || list.length} ${(week || list.length) === 1 ? "submission failed to sync" : "submissions failed to sync"} reach ${source.name}${week ? " this week" : ""}.`}</b> {list[0]!.error ?? ""}
          </span>
          <button type="button" className={GHOST_SM} disabled={busy} onClick={() => void run(async () => must(await sb.rpc("deliveries_replay", { p_ids: list.map((x) => x.id) })), "Resent")}>
            Resend
          </button>
        </div>
      ) : null}
      <ErrorNote message={error || targets.error} onRetry={!error && targets.error ? targets.reload : undefined} />
      <div className={CARD}>
        <div className={CROW}>
          <RowText title={word} />
          {sql ? (
            <span className="min-w-0 font-mono text-[13px] text-ink [overflow-wrap:anywhere]">{target.name}</span>
          ) : google ? (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-[6px]">
              <span className="min-w-0 text-[13px] text-ink [overflow-wrap:anywhere]">{target.name}</span>
              {target.url ? (
                <a href={target.url} target="_blank" rel="noreferrer" className={GHOST_SM}>
                  Open
                </a>
              ) : null}
            </div>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-[6px]">
              {picker}
              {target.url ? (
                <a href={target.url} target="_blank" rel="noreferrer" className={GHOST_SM}>
                  Open
                </a>
              ) : null}
            </div>
          )}
        </div>
        {sql ? (
          <div className={CROW}>
            <RowText title="Use another table" />
            <div className="flex min-w-0 flex-1 items-center justify-end gap-[6px] max-[860px]:basis-full">
              {tableBox}
              <button type="button" className={GHOST_SM} disabled={busy || !table.trim() || table.trim() === target.id} onClick={takeTable}>
                Use
              </button>
            </div>
          </div>
        ) : null}
        {xl ? linkRow : null}
        {google ? (
          <>
            {linkRow}
            <div className={CROW}>
              <RowText title="Create a new sheet" />
              <button type="button" className={GHOST_SM} disabled={busy} onClick={makeNew}>
                New sheet
              </button>
            </div>
          </>
        ) : null}
      </div>
      <div className={CARD}>
        <div className={CROW}>
          <RowText title={d.paused ? `Resend to ${source.name}` : `Stop sending to ${source.name}`} />
          <button
            type="button"
            className={d.paused ? GHOST_SM : GHOST_SM_RED}
            disabled={busy}
            onClick={async () => {
              if (!d.paused && !(await askConfirm(`Stop sending submissions to ${source.name}`, { body: "Submissions stay in Claritia. You can turn this back on at any time.", ok: "Turn off", danger: true }))) return;
              await run(async () => must(await sb.rpc("form_destination_pause", { p_id: d.id, p_paused: !d.paused })), d.paused ? `${goes} to ${source.name} again` : `Stopped sending to ${source.name}`);
            }}
          >
            {d.paused ? "Turn on" : "Turn off"}
          </button>
        </div>
      </div>
      {note.node}
    </>
  );
}

function WebhookPane({ sb, session, ws, formId, reload, patchDests, dests, hooks }: Props & { hooks: Destination[] }) {
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  /** Pause and remove show at once and go back, with the error, if the save fails. */
  const quick = async (change: (ds: Destination[]) => Destination[], fn: () => Promise<unknown>) => {
    if (!patchDests) return run(fn);
    setError("");
    patchDests(change);
    try {
      await fn();
    } catch (e) {
      patchDests(() => dests);
      setError(errorText(e));
    }
  };
  const add = async () => {
    const url = await askText("Webhook address", { picture: "address", placeholder: "https://", ok: "Add" });
    if (!url) return;
    await run(async () => {
      let name = "Webhook";
      try {
        name = new URL(url).hostname || name;
      } catch {}
      const r = await postJson<{ secret?: string }>(session, "/api/forms/destination", { workspaceId: ws.id, formId, kind: "webhook", name, url });
      if (r.secret) await tell("Signing secret", `Shown once. Used to sign the x-claritia-signature header. ${r.secret}`);
    });
  };
  return (
    <>
      <H3>Webhook</H3>
      <ErrorNote message={error} />
      <div className={CARD}>
        {hooks.map((h) => (
          <div key={h.id} className={CROW}>
            <RowText title={h.name} sub={h.paused ? "Paused" : "Signed, with automatic retries and a consistent payload"} />
            <button type="button" className={GHOST_SM} onClick={() => void quick((ds) => ds.map((x) => (x.id === h.id ? { ...x, paused: !h.paused } : x)), async () => must(await sb.rpc("form_destination_pause", { p_id: h.id, p_paused: !h.paused })))}>
              {h.paused ? "Turn on" : "Pause"}
            </button>
            <button
              type="button"
              className={GHOST_SM_RED}
              onClick={async () => {
                if (!(await askConfirm(`Stop sending leads to ${h.name}`, { ok: "Remove", danger: true }))) return;
                await quick((ds) => ds.filter((x) => x.id !== h.id), async () => must(await sb.rpc("form_destination_delete", { p_id: h.id })));
              }}
            >
              <Ic n="trash" />
              Remove
            </button>
          </div>
        ))}
        <div className={CROW}>
          <RowText title="Add a webhook" sub="Signed, with automatic retries and a consistent payload" />
          <button type="button" className={GHOST_SM} onClick={() => void add()}>
            Add
          </button>
        </div>
      </div>
    </>
  );
}
