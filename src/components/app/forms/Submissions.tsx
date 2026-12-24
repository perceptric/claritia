"use client";

// Results (docs/forms-guided.md): how the form is doing in a sentence, where people leave and where answers come from
// (ResultsTop), then the answers: Sent, Left partway and Spam. Sent and Spam are pages of 50 with search, a date range,
// the columns the team picked, check boxes and a black bulk bar; a row opens its 400 px panel with the answers, the
// lead, where it synced (with Try again), where it came from, and Mark as spam or Delete. Left partway is visits that
// started the form and didn't send it, with the question they were on, never their answers. Before the first answer it
// shows the ways to get one.

import { useEffect, useMemo, useState } from "react";
import { channelLabel, type Channel } from "@/lib/share/channels";
import { answerText, cleanFilters, csvHead, csvRow, fillColumns, fromFor, RANGES, type Column } from "@/lib/forms/results";
import { allFields, type Form } from "@/lib/forms/schema";
import { entryOf } from "@/lib/sources/catalog";
import { Popover } from "../FilterBar";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { usePeople } from "../people";
import { Badge, ErrorNote, errorText, Loading, must, postJson, Spinner, Td as Cell, Th, useLoad, type ViewProps } from "../ui";
import { toast } from "../Toaster";
import { Lock } from "../../Icons";
import { PlanPeek, planHas, usePlan } from "../PlanLock";
import { maskFill } from "@/lib/planHidden";
import { Eyebrow, PanelFooter, PanelSection } from "../panel";
import { ago } from "./formModel";
import { Ic } from "./ic";
import { NONE } from "./Numbers";
import { CARD, copyText, GHOST, GHOST_SM, GHOST_SM_RED, IB, LINK, Seg, SegN, useNote, Tg } from "./parts";
import { HueTile } from "../Hue";
import { ResultsTop, sourceLook } from "./ResultsTop";
import { Tip } from "./tips";
import type { Summary } from "@/lib/forms/overviewWords";
import type { Hue } from "@/lib/nav";
import type { Destination, SourceRow } from "./shared";
import { UserError } from "@/lib/errors";

type Fill = {
  id: string;
  created_at: string;
  values: Record<string, unknown>;
  hidden: Record<string, string>;
  spam: boolean;
  spam_reason: string | null;
  form_version: number;
  contact_id: string | null;
  contacts: { email: string | null; first_name: string | null; last_name: string | null; owner_user_id: string | null; score: number | null } | null;
  deliveries: { id: string; status: string; error: string | null; external_url: string | null; destination_id: string; updated_at: string }[];
  over_cap?: boolean;
  /** Past Free's monthly cap: answers hidden until an upgrade (src/lib/planHidden.ts). */
  locked?: boolean;
};
type Left = { started_at: string; left_field: string | null; step: number };
type View = "leads" | "partial" | "spam";
/** The first answer's three ways, as Share names them. */
export type ShareWay = "link" | "site" | "qr";

const SELECT = "id, created_at, values, hidden, spam, spam_reason, form_version, contact_id, over_cap, contacts(email, first_name, last_name, owner_user_id, score), deliveries(id, status, error, external_url, destination_id, updated_at)";
const PAGE = 50;
export const SPAM_WORDS: Record<string, string> = {
  trap: "Filled the hidden box",
  too_fast: "Faster than a person can type",
  marked: "Marked by you",
  turnstile: "Failed the bot check",
  site: "Not on your site list",
  rate: "Over the hourly limit",
  throwaway: "Throwaway email",
  routing: "Failed the spam check",
};
const SPAM_WHY: Record<string, string> = {
  trap: "It filled a box people never see.",
  too_fast: "It was sent faster than a person can type.",
  marked: "Someone on the team marked it.",
  turnstile: "It didn't pass the bot check.",
  site: "It came from a site that isn't on the form's list.",
  rate: "The form took more answers than its hourly limit.",
  throwaway: "The email is a throwaway inbox.",
  routing: "It failed the spam check before routing.",
};

/** The days the numbers on top cover: the range picked, or the last 12 months for Any time. */
const YEAR_DAYS = 365;
const rangeDays = (range: string) => RANGES.find((r) => r.value === range)?.days || YEAR_DAYS;

export function Submissions(props: ViewProps & { form: Form; formId: string; name?: string; dests: Destination[]; sources: SourceRow[]; onFix: (fieldId: string) => void; start?: View; /** Every answer it ever took. */ total?: number; /** Published, so its link can be copied. */ live?: boolean; /** To Share, on one of its ways. */ onShare?: (way: ShareWay) => void; /** To Settings, Keep junk out. */ onJunk?: () => void; /** Open a page in Build. */ onOpenPage?: (page: number) => void }) {
  const { sb, session, ws, form, formId, dests, sources } = props;
  const plan = usePlan(sb, ws.id);
  // Left partway (partial fills) is on Pro and up (docs/pricing.md): on a lower plan its tab opens on what it does.
  const partial = planHas(plan.data, "partial");
  const [view, setView] = useState<View>(props.start ?? "leads");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [range, setRange] = useState("30");
  const [channel, setChannel] = useState<Channel | null>(null);
  const [rows, setRows] = useState<Fill[] | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  // The list didn't load: shown with Try again, apart from an action's error.
  const [loadErr, setLoadErr] = useState("");
  const [moreBusy, setMoreBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [rangeAt, setRangeAt] = useState<HTMLElement | null>(null);
  const [colsAt, setColsAt] = useState<HTMLElement | null>(null);
  const note = useNote();
  const people = usePeople(sb, ws.id);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const from = useMemo(() => fromFor(range), [range]);
  const filters = useMemo(() => cleanFilters({ kind: view === "spam" ? "spam" : "leads", q, from, channel }), [view, q, from, channel]);
  const fkey = JSON.stringify(filters);

  const counts = useLoad(async () => {
    const [leads, spam, left] = await Promise.all([
      sb.rpc("form_fill_count", { p_form: formId, p_filters: cleanFilters({ kind: "leads", from }) }),
      sb.rpc("form_fill_count", { p_form: formId, p_filters: cleanFilters({ kind: "spam", from }) }),
      sb.rpc("form_left_early", { p_form: formId, p_from: from ? from.slice(0, 10) : null, p_limit: 100 }),
    ]);
    return { leads: Number(must(leads) ?? 0), spam: Number(must(spam) ?? 0), left: (left.data ?? { count: 0, rows: [] }) as { count: number; rows: Left[] } };
  }, `${formId}:${from}:${tick}`);
  const summary = useLoad(async () => must(await sb.rpc("form_results_summary", { p_form: formId, p_days: rangeDays(range) })) as Summary, `${formId}:${range}:${tick}:summary`);
  const meta = useLoad(async () => {
    // The columns come from the last 50 versions' questions (not every body ever published).
    const [vers, f] = await Promise.all([sb.from("form_versions").select("version, body").eq("form_id", formId).order("version", { ascending: false }).limit(50), sb.from("forms").select("results_columns").eq("id", formId).maybeSingle()]);
    return { cols: fillColumns((vers.data ?? []) as { version: number; body: Form }[]), picked: (f.data as { results_columns: string[] | null } | null)?.results_columns ?? null };
  }, `${formId}:${tick}`);

  // A page of fills; Show more adds the next one.
  const loadPage = async (after: Fill | null) => {
    const ids = must(await sb.rpc("form_fill_ids", { p_form: formId, p_filters: filters, p_after_at: after?.created_at ?? null, p_after_id: after?.id ?? null, p_limit: PAGE })) as string[];
    if (!ids.length) return [] as Fill[];
    const got = (must(await sb.from("submissions").select(SELECT).in("id", ids)) ?? []) as unknown as Fill[];
    const by = new Map(got.map((r) => [r.id, maskFill(r)]));
    return ids.map((id) => by.get(id)).filter((r): r is Fill => !!r);
  };
  useEffect(() => {
    if (view === "partial") return;
    let live = true;
    loadPage(null)
      .then((r) => {
        if (!live) return;
        setLoadErr("");
        setRows(r);
        setMore(r.length === PAGE);
      })
      .catch((e) => live && setLoadErr(errorText(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fkey, tick, view]);

  const fields = allFields(form);
  const allCols = meta.data?.cols ?? fields.filter((f) => f.type !== "heading" && f.type !== "paragraph").map((f): Column => ({ key: f.key, label: f.label || f.key, field: f }));
  const hasCompany = allCols.some((c) => c.key === "company");
  const answerCols = allCols.filter((c) => !["email", "name", "first_name", "last_name", "company"].includes(c.key) && c.field?.type !== "hidden");
  const pickedKeys = meta.data?.picked ?? answerCols.filter((c) => c.field && (c.field.type === "choice" || c.field.type === "dropdown")).slice(0, 1).map((c) => c.key);
  const shownCols = pickedKeys.map((k) => answerCols.find((c) => c.key === k)).filter((c): c is Column => !!c);
  const destName = (id: string) => dests.find((d) => d.id === id)?.name ?? "Removed destination";
  const destLogo = (id: string) => {
    const d = dests.find((x) => x.id === id);
    const kind = d?.kind === "source" ? sources.find((s) => s.id === d.source_id)?.kind : d?.kind === "slack" ? "slack" : "";
    const domain = kind === "slack" ? "slack.com" : (entryOf(kind ?? "")?.domain ?? "");
    return domain ? <BrandLogo domain={domain} name={d?.name ?? ""} size={18} /> : <span className="inline-flex size-[18px] items-center justify-center rounded-[5px] bg-paper-deep text-body"><Ic n="code" s={11} /></span>;
  };
  const nameOf = (s: Fill) => [s.contacts?.first_name, s.contacts?.last_name].filter(Boolean).join(" ") || String(s.values.name ?? [s.values.first_name, s.values.last_name].filter(Boolean).join(" ") ?? "");
  const emailOf = (s: Fill) => s.contacts?.email ?? String(s.values.email ?? "");
  const rep = (s: Fill) => (s.contacts?.owner_user_id ? (people.data?.byId.get(s.contacts.owner_user_id)?.name ?? "Former teammate") : s.contact_id ? "Not routed" : "");
  const syncCell = (s: Fill) => {
    const failed = s.deliveries.find((d) => d.status === "failed");
    if (failed) return <Badge tone="red">Not synced</Badge>;
    const done = s.deliveries.find((d) => d.status === "done");
    if (done)
      return (
        <Badge tone="green" dot>
          {destName(done.destination_id)}
        </Badge>
      );
    if (s.deliveries.length) return <Badge>Sending</Badge>;
    return NONE;
  };

  const run = async (fn: () => Promise<unknown>, words?: string) => {
    setError("");
    try {
      await fn();
      if (words) note.show(words);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const reload = () => {
    setLoadErr("");
    setTick((t) => t + 1);
  };
  /** Rows leave the list at once; the counts are read again; a failure reads the list again. */
  const drop = async (ids: string[], fn: () => Promise<void>) => {
    const was = rows;
    setRows((r) => (r ? r.filter((x) => !ids.includes(x.id)) : r));
    setOpen(null);
    setSel(new Set());
    try {
      await fn();
    } catch (e) {
      setRows(was);
      throw e;
    }
    counts.reload();
    setTick((t) => t + 1);
  };
  const picked = (rows ?? []).filter((r) => sel.has(r.id));
  const replay = (list: Fill[]) =>
    run(async () => {
      const ids = list.flatMap((s) => s.deliveries.filter((d) => d.status === "failed").map((d) => d.id));
      if (!ids.length) return;
      must(await sb.rpc("deliveries_replay", { p_ids: ids }));
      reload();
    }, "Sent again");
  const markSpam = (list: Fill[], spam: boolean) =>
    run(
      () =>
        drop(
          list.map((r) => r.id),
          async () => {
            if (spam) must(await sb.rpc("submissions_mark_spam", { p_ids: list.map((r) => r.id), p_spam: true }));
            else {
              // A lead from before (marked by hand) only leaves Spam. A fill with no lead yet, or one the routing spam
              // check caught, goes through the server: it becomes a lead and is routed.
              const server = (r: Fill) => !r.contact_id || r.spam_reason === "routing";
              const marked = list.filter((r) => !server(r)).map((r) => r.id);
              if (marked.length) must(await sb.rpc("submissions_mark_spam", { p_ids: marked, p_spam: false }));
              const rest = list.filter(server).map((r) => r.id);
              if (rest.length) {
                const r = await postJson<{ released: number; errors: Record<string, string> }>(session, "/api/forms/release", { workspaceId: ws.id, ids: rest });
                const first = Object.values(r.errors)[0];
                if (first) throw new UserError(first);
              }
            }
          },
        ),
      spam ? "Moved to Spam. The contact's alerts and emails stop." : "Let in. Routing, alerts and the auto-reply run now.",
    );
  const remove = async (list: Fill[]) => {
    const n = list.length;
    if (!(await askConfirm(`Delete ${n === 1 ? "this answer" : `${n} answers`}`, { body: "The answers go. The contacts stay. HubSpot keeps what it already has.", ok: "Delete", danger: true }))) return;
    await run(() => drop(list.map((r) => r.id), async () => void must(await sb.rpc("submissions_delete", { p_ids: list.map((r) => r.id) }))), n === 1 ? "Answer deleted" : `${n} answers deleted`);
  };
  const exportAll = () =>
    run(async () => {
      const res = await fetch(`/api/forms/${formId}/export?filters=${encodeURIComponent(fkey)}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!res.ok) throw new UserError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "The download didn't finish. Try again.");
      download(await res.blob(), /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "answers.csv");
    }, "Your spreadsheet downloads in a moment.");
  const exportPicked = () => {
    const cols = allCols;
    const lines = [...csvHead(cols), ...picked.map((s) => csvRow(cols, s))].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","));
    download(new Blob([lines.join("\n")], { type: "text/csv" }), "answers.csv");
    note.show("Downloaded");
  };
  // The columns change at once; they go back if the save fails.
  const saveCols = (keys: string[]) =>
    run(async () => {
      const was = meta.data;
      if (was) meta.set({ ...was, picked: keys });
      try {
        must(await sb.rpc("form_results_columns", { p_form: formId, p_cols: keys }));
      } catch (e) {
        if (was) meta.set(was);
        throw e;
      }
    });

  const openRow = rows?.find((r) => r.id === open) ?? null;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? "Any time";
  // Nothing sent, started or caught in this range: the ways to get an answer in place of tabs, a search and an empty table.
  const unused = view === "leads" && !!counts.data && !counts.data.leads && !counts.data.spam && !counts.data.left.count && !text && !channel;
  const all = rows ?? [];
  const head: [string, string][] =
    view === "spam"
      ? [["user", "Person"], ["shield", "Why"], ["globe", "Page"], ["clock", "Sent"]]
      : [["user", "Person"], ...(hasCompany ? [["bldg", "Company"] as [string, string]] : []), ...shownCols.map((c): [string, string] => [FIELD_ICONS[c.field?.type ?? ""] ?? "para", c.label]), ["pin", "Came from"], ["branch", "Owner"], ["sync", "Your tools"], ["clock", "Sent"]];
  const leftLabel = (id: string | null) => (id ? (fields.find((x) => x.id === id)?.label || "A question that's gone") : "Before the first question");

  const rangePick = (
    <button type="button" className={GHOST} aria-label={`Dates, ${rangeLabel}`} aria-haspopup="listbox" onClick={(e) => setRangeAt(e.currentTarget)}>
      <Ic n="cal" />
      {rangeLabel}
      <Ic n="chev" s={12} />
    </button>
  );

  return (
    <>
      <div className={`relative grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] ${openRow ? "grid-cols-[minmax(0,1fr)_400px] max-[860px]:grid-cols-1" : "grid-cols-[minmax(0,1fr)]"}`}>
        <div data-results-scroll="" className="flex min-h-0 min-w-0 flex-col overflow-auto">
          {summary.error ? (
            <div className="px-4 pt-3">
              <ErrorNote message={summary.error} onRetry={summary.reload} />
            </div>
          ) : null}
          {summary.data && (summary.data.views || !unused) ? (
            <ResultsTop
              sum={summary.data}
              name={props.name ?? "this"}
              html={props.form.page?.html ?? ""}
              channel={channel}
              onChannel={(c) => {
                setChannel(c);
                setView("leads");
                setOpen(null);
                setRows(null);
                setSel(new Set());
              }}
              onOpenPage={props.onOpenPage}
              range={rangePick}
            />
          ) : null}
          {sel.size && view !== "partial" ? (
            <div className="anim-rise-sm flex shrink-0 items-center gap-[8px] bg-ink px-[16px] py-[8px] text-card">
              <b className="font-semibold">{`${sel.size} selected`}</b>
              <span className="flex-1" />
              <BulkBtn onClick={exportPicked}>Download</BulkBtn>
              {view === "spam" ? <BulkBtn onClick={() => void markSpam(picked, false)}>Not spam</BulkBtn> : <BulkBtn onClick={() => void replay(picked)}>{`Send to ${dests.find((d) => d.kind === "source")?.name ?? "CRM"} again`}</BulkBtn>}
              <BulkBtn onClick={() => void remove(picked)}>Delete</BulkBtn>
              <BulkBtn onClick={() => setSel(new Set())} label="Clear">
                <Ic n="x" />
              </BulkBtn>
            </div>
          ) : unused ? null : (
            <div className="flex shrink-0 flex-wrap items-center gap-[8px] border-b border-line px-4 py-[10px] sm:px-6">
              <Seg
                label="Answers"
                value={view}
                onChange={(v) => (setView(v), setOpen(null), setSel(new Set()), setRows(null))}
                options={[
                  { value: "leads", label: <><Ic n="inbox" />Sent <SegN n={counts.data?.leads ?? "–"} /></> },
                  { value: "partial", label: partial ? <><Ic n="exit" />Left partway <SegN n={counts.data?.left.count ?? "–"} /></> : <span className="inline-flex items-center gap-[6px]"><Ic n="exit" />Left partway <Lock size={12} /></span> },
                  { value: "spam", label: <><Ic n="shield" />Spam <SegN n={counts.data?.spam ?? "–"} /></> },
                ]}
              />
              {view !== "partial" ? (
                <label className={`flex h-[32px] max-w-full items-center gap-[8px] rounded-sm border border-line bg-card px-[10px] text-muted ${openRow ? "w-[170px]" : "w-[240px]"}`}>
                  <Ic n="search" />
                  <input value={text} onChange={(e) => (setText(e.target.value), setSel(new Set()))} placeholder="Search answers" aria-label="Search answers" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted" />
                </label>
              ) : null}
              {view === "leads" && channel ? (
                <button type="button" data-source-chip="" aria-label={`Clear the filter ${channelLabel(channel)}`} className={GHOST} onClick={() => (setChannel(null), setRows(null), setSel(new Set()))}>
                  <Ic n={sourceLook(channel)[0]} />
                  {channelLabel(channel)}
                  <Ic n="x" s={12} />
                </button>
              ) : null}
              <span className="flex-1" />
              {openRow || view === "partial" || !answerCols.length ? null : (
                <button type="button" className={GHOST} aria-haspopup="menu" onClick={(e) => setColsAt(e.currentTarget)}>
                  <Ic n="columns" />
                  Columns
                </button>
              )}
              {view !== "partial" ? (
                <button type="button" className={openRow ? IB : GHOST} onClick={() => void exportAll()} title="Download as a spreadsheet" aria-label="Download as a spreadsheet">
                  <Ic n="down" />
                  {openRow ? null : "Download as a spreadsheet"}
                </button>
              ) : null}
            </div>
          )}
          <ErrorNote message={error} onClose={() => setError("")} />
          <ErrorNote message={loadErr || counts.error} onRetry={reload} />
          <div className="flex-1">
            {view === "partial" ? (
              !partial ? (
                <div className="mx-auto max-w-[640px] py-[40px]">
                  <PlanPeek feature="partial" owner={props.role === "owner"} onUpgrade={() => props.navigate("settings", "billing")} />
                </div>
              ) : !counts.data ? (
                <Loading />
              ) : counts.data.left.rows.length ? (
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr>
                      {LEFT_HEAD.map((h) => (
                        <Th key={h[1]}>
                          <Head icon={h[0]}>{h[1]}</Head>
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {counts.data.left.rows.map((r, i) => (
                      <tr key={`${r.started_at}${i}`}>
                        <Td>{leftLabel(r.left_field)}</Td>
                        <Td>{(summary.data?.steps.length ?? form.steps.length) > 1 ? `Page ${r.step + 1}` : "One page"}</Td>
                        <Td>{ago(r.started_at)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <EmptyLine icon="exit" title="Nobody left partway" tip="Everyone who started the form sent it." />
              )
            ) : unused ? (
              <FirstAnswer
                live={!!props.live}
                ever={!!from && !!props.total}
                rangeLabel={rangeLabel}
                range={summary.data?.views || !props.total ? null : rangePick}
                onCopy={() => void copyText(`${window.location.origin}/f/${formId}`).then((ok) => note.show(ok ? "Link copied" : "Couldn't copy the link"))}
                onShare={props.onShare}
              />
            ) : !rows ? (
              <Loading />
            ) : !rows.length ? (
              q || channel ? (
                <EmptyLine icon="search" title="No answers match" tip="Try fewer words, or clear the filter." />
              ) : view === "spam" ? (
                <EmptyLine icon="shield" title="No spam caught" tip="Answers that look fake land here, away from your real ones. You choose how strict to be under Keep junk out.">
                  {props.onJunk ? (
                    <button type="button" className={GHOST} onClick={props.onJunk}>
                      <Ic n="shield" />
                      Keep junk out
                    </button>
                  ) : null}
                </EmptyLine>
              ) : (
                <EmptyLine icon="inbox" title="No answers in these days" tip="Pick a longer stretch of days to see older ones." />
              )
            ) : (
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr>
                    <Th className="w-[36px]">
                      <Check on={sel.size > 0 && sel.size === all.length} label="Select all" onClick={() => setSel(sel.size === all.length ? new Set() : new Set(all.map((r) => r.id)))} />
                    </Th>
                    {head.map(([icon, label]) => (
                      <Th key={label}>
                        <Head icon={icon}>{label}</Head>
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const who = s.locked ? (
                      <Badge tone="violet">Upgrade to see</Badge>
                    ) : (
                      <div className="flex flex-col leading-[1.3]">
                        <b className="font-medium whitespace-normal text-ink [overflow-wrap:anywhere]">{nameOf(s) || emailOf(s)}</b>
                        {nameOf(s) ? <span className="text-[12px] whitespace-normal text-muted [overflow-wrap:anywhere]">{emailOf(s)}</span> : null}
                      </div>
                    );
                    const cells: React.ReactNode[] =
                      view === "spam"
                        ? [who, <Badge key="w" tone="amber">{SPAM_WORDS[s.spam_reason ?? ""] ?? "Spam"}</Badge>, (s.hidden.page ?? "").replace(/^https?:\/\//, "") || "Its own link", ago(s.created_at)]
                        : [
                            who,
                            ...(hasCompany ? [String(s.values.company ?? "") || NONE] : []),
                            ...shownCols.map((c) => answerText(c, s.values[c.key]) || NONE),
                            channelLabel(s.hidden.channel) || NONE,
                            rep(s) || NONE,
                            syncCell(s),
                            ago(s.created_at),
                          ];
                    return (
                      <tr key={s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className={`group cursor-pointer ${open === s.id ? "[&>td]:bg-paper-deep" : "hover:[&>td]:bg-paper"}`}>
                        <Td className="w-[36px]">
                          <Check
                            on={sel.has(s.id)}
                            label={`Select ${nameOf(s) || emailOf(s)}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const n = new Set(sel);
                              if (n.has(s.id)) n.delete(s.id);
                              else n.add(s.id);
                              setSel(n);
                            }}
                          />
                        </Td>
                        {cells.map((c, i) => (
                          <Td key={i}>{c}</Td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {rows && more && view !== "partial" ? (
              <div className="flex justify-center py-[12px]">
                <button
                  type="button"
                  className={GHOST_SM}
                  disabled={moreBusy}
                  onClick={() =>
                    void run(async () => {
                      setMoreBusy(true);
                      try {
                        const r = await loadPage(rows[rows.length - 1] ?? null);
                        setRows([...rows, ...r]);
                        setMore(r.length === PAGE);
                      } finally {
                        setMoreBusy(false);
                      }
                    })
                  }
                >
                  {moreBusy ? <Spinner size={12} /> : null}
                  Show more
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {openRow ? (
          <RowPanel
            onOpenFile={(uid) =>
              void fetch(`/api/forms/uploads/${uid}`, { headers: { Authorization: `Bearer ${session.access_token}` } })
                .then((r) => r.json() as Promise<{ url?: string }>)
                .then((j) => {
                  if (!j.url) throw new UserError("Couldn't open the file. Try again.");
                  window.open(j.url, "_blank", "noopener");
                })
                .catch((e) => toast({ text: errorText(e), tone: "error" }))
            }
            onPdf={() =>
              void run(async () => {
                const res = await fetch(`/api/forms/submissions/${openRow.id}/pdf`, { headers: { Authorization: `Bearer ${session.access_token}` } });
                if (!res.ok) throw new UserError("The PDF didn't download. Try again.");
                download(await res.blob(), `fill-${openRow.id.slice(0, 8)}.pdf`);
              }, "PDF downloaded")
            }
            loadPay={async () => {
              // Before 110 there's no payment column: nothing shows.
              const r = await sb.from("submissions").select("payment").eq("id", openRow.id).maybeSingle();
              return r.error ? null : ((r.data as { payment?: Pay | null } | null)?.payment ?? null);
            }}
            key={`${openRow.id}:${openRow.spam}`}
            s={openRow}
            form={form}
            name={nameOf(openRow) || emailOf(openRow)}
            rep={rep(openRow)}
            dests={dests}
            destName={destName}
            destLogo={destLogo}
            onClose={() => setOpen(null)}
            onReplay={() => void replay([openRow])}
            onSpam={(v) => void markSpam([openRow], v)}
            onDelete={() => void remove([openRow])}
            onFix={props.onFix}
          />
        ) : null}
      </div>
      {rangeAt ? (
        <Popover anchor={rangeAt} onClose={() => setRangeAt(null)} width={200}>
          <div role="listbox" className="flex flex-col p-[4px]">
            {RANGES.map((r) => (
              <button key={r.value} type="button" role="option" aria-selected={range === r.value} onClick={() => (setRange(r.value), setRangeAt(null), setSel(new Set()))} className={`flex h-[32px] items-center justify-between rounded-md px-[10px] text-left hover:bg-hover ${range === r.value ? "font-medium" : ""}`}>
                {r.label}
                {range === r.value ? <Ic n="check" /> : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
      {colsAt ? (
        <Popover anchor={colsAt} onClose={() => setColsAt(null)} width={260}>
          <div className="flex max-h-[320px] flex-col overflow-y-auto p-[8px]">
            {answerCols.length ? (
              answerCols.map((c) => (
                <div key={c.key} className="flex h-[32px] items-center justify-between gap-[8px] rounded-md px-[6px] hover:bg-hover">
                  <span className="truncate">{c.label}</span>
                  <Tg label={c.label} on={pickedKeys.includes(c.key)} onChange={(v) => void saveCols(v ? [...pickedKeys, c.key] : pickedKeys.filter((k) => k !== c.key))} />
                </div>
              ))
            ) : (
              <p className="px-[6px] py-[8px] text-muted">No other answers</p>
            )}
          </div>
        </Popover>
      ) : null}
      {note.node}
    </>
  );
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** The app's table cells, cut short at 220px: answers can be long. */
const Td = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <Cell className={`max-w-[220px] truncate ${className}`}>{children}</Cell>;
/** A column's heading: its icon and its words. */
const Head = ({ icon, children }: { icon: string; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-[7px]">
    <Ic n={icon} />
    {children}
  </span>
);
const LEFT_HEAD: [string, string][] = [["msg", "The question they were on"], ["form", "Page"], ["clock", "Started"]];
/** A question type's icon over its column; the rest wear lines of text. */
const FIELD_ICONS: Record<string, string> = { choice: "radio", dropdown: "drop", checkboxes: "box", checkbox: "box", date: "cal", number: "hash", phone: "call", email: "mail", url: "link", file: "folder", rating: "chart" };

/** Nothing to list: what this place is for, and where to go. */
const EmptyLine = ({ icon, title, tip, children }: { icon: string; title: string; tip: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-[6px] px-[16px] py-[56px] text-center">
    <HueTile hue="gray" size={36}>
      <Ic n={icon} />
    </HueTile>
    <b className="mt-[4px] text-[16px] font-bold tracking-[-0.018em] text-ink">{title}</b>
    <Tip className="max-w-[420px]">{tip}</Tip>
    {children ? <span className="mt-[8px]">{children}</span> : null}
  </div>
);

const WAYS: { way: ShareWay; icon: string; hue: Hue; title: string; tip: string; act: string }[] = [
  { way: "link", icon: "link", hue: "lilac", title: "Send the link", tip: "Quickest. Paste it in an email, a chat or your Instagram bio.", act: "Copy link" },
  { way: "site", icon: "globe", hue: "sky", title: "Put it on your website", tip: "People fill it in without leaving your page.", act: "Show me how" },
  { way: "qr", icon: "qr", hue: "orange", title: "Print a QR code", tip: "For a front desk, a flyer or a table card.", act: "Get the code" },
];
const WILL_SEE: { icon: string; title: string; tip: string }[] = [
  { icon: "user", title: "Every answer", tip: "One row per person, with a search and a spreadsheet to download" },
  { icon: "chart", title: "Where people leave", tip: "The page that loses the most people, so you know what to fix" },
  { icon: "pin", title: "Where answers come from", tip: "Your website, a link or a QR code" },
];

/** Before the first answer: three ways to get one, and what this page will show. */
function FirstAnswer({ live, ever, rangeLabel, range, onCopy, onShare }: { live: boolean; /** The range leaves older answers out. */ ever: boolean; rangeLabel: string; range: React.ReactNode; onCopy: () => void; onShare?: (way: ShareWay) => void }) {
  return (
    <div data-results-empty="" className="mx-auto flex max-w-[680px] flex-col gap-[20px] px-4 py-[40px] sm:px-6">
      <div className="flex flex-wrap items-start gap-[12px]">
        <div className="min-w-0 flex-[1_1_300px]">
          <h2 className="m-0 text-[22px] leading-[1.25] font-bold tracking-[-0.025em] text-ink">{ever ? `No answers in the ${rangeLabel.toLowerCase()}` : "No answers yet"}</h2>
          <Tip className="mt-[4px]">{live ? `Your form is ready, and people need a way to find it. Pick one of these to get your ${ever ? "next" : "first"} answer.` : "Publish the form first. Then pick one of these to get your first answer."}</Tip>
        </div>
        {range}
      </div>
      <div className={CARD}>
        {WAYS.map((w) => (
          <div key={w.way} className="flex flex-wrap items-center gap-x-[14px] gap-y-[10px] border-t border-line px-[16px] py-[14px] first:border-t-0">
            <HueTile hue={w.hue} size={36}>
              <Ic n={w.icon} />
            </HueTile>
            <span className="min-w-0 flex-[1_1_200px]">
              <b className="block font-medium text-ink">{w.title}</b>
              <Tip>{w.tip}</Tip>
            </span>
            <button type="button" className={GHOST} disabled={!live && w.way === "link"} onClick={() => (w.way === "link" ? onCopy() : onShare?.(w.way))}>
              <Ic n={w.way === "link" ? "copy" : w.icon} />
              {w.act}
            </button>
          </div>
        ))}
      </div>
      <div className={`${CARD} px-[16px] py-[14px]`}>
        <h3 className="m-0 text-[16px] font-bold tracking-[-0.018em] text-ink">What you&apos;ll see here</h3>
        {WILL_SEE.map((x) => (
          <div key={x.title} className="mt-[12px] flex items-start gap-[12px]">
            <HueTile hue="gray" size={24}>
              <Ic n={x.icon} />
            </HueTile>
            <span className="min-w-0">
              <span className="block font-medium text-ink">{x.title}</span>
              <Tip>{x.tip}</Tip>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Check({ on, label, onClick }: { on: boolean; label: string; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className={`inline-flex size-[16px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px] align-middle text-card ${on ? "border-ink bg-ink" : "border-line-strong"}`}>
      {on ? <Ic n="check" s={10} /> : null}
    </button>
  );
}

function BulkBtn({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="press h-[28px] rounded-sm border border-card/20 px-[12px] text-[13px] text-card hover:bg-card/10">
      {children}
    </button>
  );
}

/** One fill: its answers, the lead, where it went, where it came from. */
type Pay = { status?: string; amount?: number; currency?: string };
const PAY_WORDS: Record<string, [string, "green" | "amber" | "gray" | "red"]> = { paid: ["Paid", "green"], open: ["Not paid yet", "amber"], expired: ["Payment not finished", "gray"], failed: ["Payment failed", "red"], refunded: ["Refunded", "gray"] };

function RowPanel({ s, form, name, rep, dests, destName, destLogo, onClose, onReplay, onSpam, onDelete, onFix, onOpenFile, onPdf, loadPay }: {
  s: Fill;
  onPdf: () => void;
  loadPay: () => Promise<Pay | null>;
  /** Open a file the visitor uploaded, by its upload id. */
  onOpenFile: (uploadId: string) => void;
  form: Form;
  name: string;
  rep: string;
  dests: Destination[];
  destName: (id: string) => string;
  destLogo: (id: string) => React.ReactNode;
  onClose: () => void;
  onReplay: () => void;
  onSpam: (spam: boolean) => void;
  onDelete: () => void;
  onFix: (fieldId: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(s.spam ? "why" : "answers");
  const [pay, setPay] = useState<Pay | null>(null);
  useEffect(() => {
    if (!form.steps.some((st) => st.fields.some((f) => f.type === "payment"))) return;
    let on = true;
    void loadPay().then((p) => on && setPay(p)).catch(() => undefined);
    return () => {
      on = false;
    };
    // Once for this fill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id]);
  const toggle = (k: string) => setOpen(open === k ? null : k);
  const fields = allFields(form);
  const asked = fields.filter((f) => f.type !== "heading" && f.type !== "paragraph" && f.type !== "hidden");
  const answers = asked
    .flatMap((f, i): (readonly [string, string])[] => {
      // A first and last name side by side read as one name.
      if (f.key === "last_name" && asked[i - 1]?.key === "first_name") return [];
      if (f.key === "first_name" && asked[i + 1]?.key === "last_name") return [["Full name", [s.values.first_name, s.values.last_name].filter(Boolean).join(" ")] as const];
      return [[f.label || f.key, answerText({ key: f.key, label: f.label, field: f }, s.values[f.key])] as const];
    })
    .filter(([, v]) => v);
  // Uploaded files by question, so their answers open the file.
  const fileOf = new Map(fields.filter((f) => (f.type === "file" || f.type === "signature") && typeof s.values[f.key] === "string").map((f) => [f.label || f.key, String(s.values[f.key]).slice(3, 39)]));
  const failed = s.deliveries.filter((d) => d.status === "failed");
  const fix = failed.map((d) => fields.find((f) => f.crm && d.error && (d.error.includes(f.crm.label ?? "\u0000") || d.error.includes(f.crm.property)))).find(Boolean);
  const crmName = dests.find((d) => d.kind === "source")?.name ?? "the CRM";
  const page = (s.hidden.page ?? "").replace(/^https?:\/\//, "");
  return (
    <aside aria-label="One answer" className="flex min-h-0 flex-col border-l border-line bg-card max-[860px]:absolute max-[860px]:inset-x-0 max-[860px]:bottom-0 max-[860px]:z-20 max-[860px]:h-[70%] max-[860px]:rounded-t-2xl max-[860px]:border-t max-[860px]:border-l-0 max-[860px]:shadow-[0_-12px_32px_rgb(0_0_0/0.12)]">
      <div className="flex items-start gap-[4px] border-b border-line pt-[14px] pr-[10px] pb-[12px] pl-[20px]">
        <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
          <Eyebrow>{ago(s.created_at)}</Eyebrow>
          <b className="truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">{name}</b>
          <div className="mt-[4px] flex flex-wrap gap-[6px]">
            {s.locked ? <Badge tone="violet">Upgrade to see</Badge> : null}
            {s.spam ? <Badge tone="amber">{SPAM_WORDS[s.spam_reason ?? ""] ?? "Spam"}</Badge> : s.contacts?.score != null ? <Badge>{`Score ${s.contacts.score}`}</Badge> : null}
            {pay?.status && PAY_WORDS[pay.status] ? <Badge tone={PAY_WORDS[pay.status]![1]}>{`${PAY_WORDS[pay.status]![0]}${pay.amount && pay.currency ? ` ${new Intl.NumberFormat("en-US", { style: "currency", currency: pay.currency.toUpperCase() }).format(pay.amount / (pay.currency === "jpy" ? 1 : 100))}` : ""}`}</Badge> : null}
          </div>
        </div>
        <button type="button" className={IB} onClick={onPdf} aria-label="Download PDF" title="Download PDF">
          <Ic n="down" />
        </button>
        <button type="button" className={IB} onClick={onClose} aria-label="Close" title="Close">
          <Ic n="x" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelSection icon={<Ic n="msg" />} title="Answers" summary={`${answers.length} answered`} open={open === "answers"} onToggle={() => toggle("answers")}>
          {answers.map(([q, a]) => (
            <div key={q} className="flex flex-col gap-[2px]">
              <span className="text-[12px] text-muted">{q}</span>
              {fileOf.has(q) ? (
                <button type="button" className={`${GHOST_SM} self-start`} onClick={() => onOpenFile(fileOf.get(q)!)}>
                  <Ic n="ext" />
                  {a}
                </button>
              ) : (
                <p className="m-0 break-words whitespace-pre-wrap text-ink">{a}</p>
              )}
            </div>
          ))}
        </PanelSection>
        {s.spam ? (
          <PanelSection icon={<Ic n="shield" />} title="Why it's spam" summary={SPAM_WORDS[s.spam_reason ?? ""] ?? "Spam"} open={open === "why"} onToggle={() => toggle("why")}>
            <p className="m-0 text-muted">{SPAM_WHY[s.spam_reason ?? ""] ?? "It looked like spam."}</p>
            <button type="button" className={`${GHOST_SM} self-start`} onClick={() => onSpam(false)}>
              Not spam, let it in
            </button>
          </PanelSection>
        ) : (
          <PanelSection icon={<Ic n="user" />} title="Lead" summary={rep && rep !== "Not routed" ? `Routed to ${rep}` : "Not routed"} open={open === "lead"} onToggle={() => toggle("lead")}>
            <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-[10px] gap-y-[6px] text-[13px]">
              <span className="text-muted">Person</span>
              <span>{name || "None"}</span>
              <span className="text-muted">Routed to</span>
              <span>{rep || "Not yet"}</span>
              <span className="text-muted">Score</span>
              <span>{s.contacts?.score ?? "None"}</span>
            </div>
          </PanelSection>
        )}
        {s.spam ? null : (
          <PanelSection
            icon={<Ic n="sync" />}
            title="Sync"
            summary={failed.length ? `Didn't reach ${destName(failed[0]!.destination_id)}` : s.deliveries.length ? `Claritia and ${destName(s.deliveries[0]!.destination_id)}` : "Claritia"}
            tone={failed.length ? "bad" : undefined}
            open={open === "sync"}
            onToggle={() => toggle("sync")}
          >
            <div className="flex items-center gap-[10px] text-[13px]">
              <BrandLogo domain="tryclaritia.com" name="Claritia" size={18} />
              <span className="min-w-0 flex-1">
                <b className="block font-medium text-ink">Claritia contact</b>
                <span className="text-[12px] text-muted">{`Made ${ago(s.created_at).toLowerCase()}`}</span>
              </span>
              {s.contact_id ? (
                <Badge tone="green" dot>
                  Saved
                </Badge>
              ) : (
                <Badge>Waiting</Badge>
              )}
            </div>
            {s.deliveries.map((d) => (
              <div key={d.id} className="flex items-center gap-[10px] text-[13px]">
                {destLogo(d.destination_id)}
                <span className="min-w-0 flex-1">
                  <b className="block font-medium text-ink">{destName(d.destination_id)}</b>
                  <span className="block text-[12px] whitespace-normal text-muted">{d.status === "failed" ? d.error || "It didn't go" : d.status === "done" ? "Contact updated" : "Sends when they finish the form"}</span>
                </span>
                {d.status === "failed" ? (
                  <button type="button" className={GHOST_SM} onClick={onReplay}>
                    Try again
                  </button>
                ) : d.status === "done" ? (
                  <Badge tone="green" dot>
                    Sent
                  </Badge>
                ) : (
                  <Badge>Waiting</Badge>
                )}
              </div>
            ))}
            {fix ? (
              <button type="button" className={LINK} onClick={() => onFix(fix.id)}>
                {`Fix how ${fix.label} maps to ${crmName}`}
              </button>
            ) : null}
          </PanelSection>
        )}
        <PanelSection icon={<Ic n="globe" />} title="Where it came from" summary={page || "Hosted page"} open={open === "src"} onToggle={() => toggle("src")}>
          <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-[10px] gap-y-[6px] text-[13px]">
            <span className="text-muted">Page</span>
            <span className="truncate font-mono text-[12px]">{page || "Hosted page"}</span>
            <span className="text-muted">Campaign</span>
            <span>{s.hidden.utm_campaign || s.hidden.utm_source || "None"}</span>
            <span className="text-muted">Came by</span>
            <span>{channelLabel(s.hidden.channel) || "Not recorded"}{s.hidden.personal === "yes" && s.hidden.channel !== "personal" ? ", personal link" : ""}</span>
            <span className="text-muted">Came from</span>
            <span className="truncate">{(s.hidden.referrer ?? "").replace(/^https?:\/\//, "") || "Typed in or a bookmark"}</span>
          </div>
        </PanelSection>
      </div>
      <PanelFooter>
        {s.spam ? (
          <button type="button" className={GHOST_SM} onClick={() => onSpam(false)}>
            <Ic n="check" />
            Not spam
          </button>
        ) : (
          <button type="button" className={GHOST_SM} onClick={() => onSpam(true)}>
            <Ic n="shield" />
            Mark as spam
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className={GHOST_SM_RED} onClick={onDelete}>
          <Ic n="trash" />
          Delete
        </button>
      </PanelFooter>
    </aside>
  );
}
