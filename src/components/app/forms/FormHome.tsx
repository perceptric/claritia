"use client";

// Forms (docs/forms-redesign-plan.md Part A): a strip of four numbers for the range in view (Views, Fills, Rate,
// Meetings booked, each against the range before), tabs All, Live, Paused and Drafts with counts, a search and the
// range, then one table of forms: its state, where it lives, a small line of fills a day (gray when falling), views,
// fills, rate, the meeting it books and when it changed, with Share and the more menu on each row. Rows can be picked
// to pause or delete them together. One call (forms_overview, 214) fills the page. With no forms yet the page is the
// tool's first screen: four ways to make the first form.

import { useEffect, useState } from "react";
import type { Form } from "@/lib/forms/schema";
import { SCHEDULERS } from "@/lib/forms/schedule";
import { DEFAULT_DAYS, LIST_RANGES, rateText, stripLines, type Overview, type OverviewForm } from "@/lib/forms/overviewWords";
import { AiMark } from "../Ai";
import { BrandLogo } from "../BrandLogo";
import { askConfirm, askLines, tell } from "../Dialogs";
import { Select } from "../Select";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Spinner, Tabs, Td, Th, useKept, useQuery, type ViewProps } from "../ui";
import { meetingTypes } from "../meetings/TypesList";
import { Ic } from "./ic";
import { copyText, useNote } from "./parts";
import { Menu } from "./Menu";
import { LivesOn, NumbersStrip, Spark } from "./Numbers";
import { confirmPause } from "./pause";
import { formLink } from "@/lib/forms/linkImport";
import { UserError } from "@/lib/errors";

export type ListRow = OverviewForm;
/** Where a Google Form's link waits while its first import signs in to Google. */
const GIMPORT = "clr-gimport-link";
type Filter = "all" | "live" | "paused" | "draft";
type Bulk = "pause" | "resume" | "delete";
/** What a form books after its submit: a meeting type, an outside scheduler, or nothing. */
type Books = { tool?: string; meetingTypeId?: string } | null;
/** The longest error kept from Google's sign-in, and the longest name a copy gets. */
const ERROR_MAX = 200;
const NAME_MAX = 120;
const STRIP_LABELS = ["Views", "Fills", "Rate", "Meetings booked"];
/** The tools a form can be brought over from, as logos on the first screen. */
const FROM_TOOLS = [
  { domain: "typeform.com", name: "Typeform" },
  { domain: "tally.so", name: "Tally" },
  { domain: "forms.google.com", name: "Google Forms" },
];
const LOGO_SIZE = 14;
/** Books and Changed step aside on a narrow screen, so Share and ⋯ stay in view. */
const NARROW_HIDE = "max-[1199px]:hidden";

/** The meeting type's name for Claritia's calendar, the scheduler's name for an outside one, else "". */
function bookedName(s: Books, names: Map<string, string>): string {
  if (!s?.tool) return "";
  if (s.tool === "claritia") return (s.meetingTypeId && names.get(s.meetingTypeId)) || "";
  return SCHEDULERS.find((x) => x.value === s.tool)?.label ?? "";
}

const inFilter = (r: OverviewForm, f: Filter) => f === "all" || r.status === f;

export function FormHome(props: ViewProps) {
  const { sb, session, ws, navigate } = props;
  const [days, setDays] = useKept<number>(`forms:${ws.id}:days`, DEFAULT_DAYS);
  const list = useQuery(`forms:${ws.id}:home:${days}`, async () => {
    const [overview, books, types] = await Promise.all([
      sb.rpc("forms_overview", { p_ws: ws.id, p_days: days }),
      // The meeting each form books, read from its draft's ending (only that part of the draft comes back).
      sb.from("forms").select("id, books:draft->after->schedule").eq("workspace_id", ws.id),
      meetingTypes(sb, ws.id).catch(() => []),
    ]);
    const names = new Map((types as { id: string; name: string }[]).map((t) => [t.id, t.name]));
    const booked = ((books.data ?? []) as { id: string; books: Books }[]).map((b) => [b.id, bookedName(b.books, names)] as const).filter(([, name]) => name);
    return { overview: must(overview) as Overview, booked: Object.fromEntries(booked) as Record<string, string> };
  });
  // Back from a Google sign-in that didn't work: its words.
  const [error, setError] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("gimport_error") ?? "").slice(0, ERROR_MAX)));
  const [filter, setFilter] = useKept<Filter>(`forms:${ws.id}:filter`, "all");
  const [q, setQ] = useKept(`forms:${ws.id}:q`, "");
  const [menu, setMenu] = useState<{ id: string; at: HTMLElement } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const note = useNote();

  const rows = list.data?.overview.forms;
  const countOf = (f: Filter) => (rows ?? []).filter((r) => inFilter(r, f)).length;
  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => inFilter(r, filter) && (!needle || r.name.toLowerCase().includes(needle)));
  const chosen = shown.filter((r) => picked.has(r.id));
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const reloadAll = () => invalidate(`forms:${ws.id}:home`);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const duplicate = (r: ListRow) =>
    act(async () => {
      const f = must(await sb.from("forms").select("draft, brand_kit_id").eq("id", r.id).maybeSingle()) as { draft: Form; brand_kit_id: string | null } | null;
      if (!f) throw new UserError("That form is gone.");
      must(await sb.rpc("form_create", { p_ws: ws.id, p_name: `${r.name} (copy)`.slice(0, NAME_MAX), p_draft: f.draft, p_brand_kit: f.brand_kit_id, p_kind: r.kind }));
      reloadAll();
      note.show("Duplicated as a draft");
    });
  const offline = (r: ListRow, on: boolean) =>
    act(async () => {
      if (!on && !(await confirmPause(r.name))) return;
      const status = on ? "live" : "paused";
      // The status changes on click; it goes back, with the error, if the save fails.
      await list.mutate((d) => ({ ...d, overview: { ...d.overview, forms: d.overview.forms.map((x) => (x.id === r.id ? { ...x, status } : x)) } }), async () => must(await sb.rpc("form_set_status", { p_id: r.id, p_status: status })));
      invalidate("app_counts");
      note.show(on ? "Resumed" : "Paused");
    });
  const remove = (r: ListRow) =>
    act(async () => {
      const body = r.status === "draft" ? "It's a draft, so nothing else changes." : `It comes off every page it's on. Its ${r.fills.toLocaleString("en-US")} fills stay on your contacts.`;
      if (!(await askConfirm(`Delete ${r.name}?`, { body, ok: "Delete", danger: true }))) return;
      await list.mutate((d) => ({ ...d, overview: { ...d.overview, forms: d.overview.forms.filter((x) => x.id !== r.id) } }), async () => must(await sb.rpc("form_delete", { p_id: r.id })));
      invalidate(`form_names:${ws.id}`);
      invalidate("app_counts");
      note.show(`${r.name} deleted`);
    });

  // The picked rows, together: pause the live ones, resume the paused ones, or delete them all.
  const takes: Record<Bulk, (r: ListRow) => boolean> = { pause: (r) => r.status === "live", resume: (r) => r.status === "paused", delete: () => true };
  const done: Record<Bulk, string> = { pause: "Paused", resume: "Resumed", delete: "deleted" };
  const statusFor: Record<"pause" | "resume", string> = { pause: "paused", resume: "live" };
  const runOne = (what: Bulk, id: string) => (what === "delete" ? sb.rpc("form_delete", { p_id: id }) : sb.rpc("form_set_status", { p_id: id, p_status: statusFor[what] }));
  const bulk = async (what: Bulk) => {
    const ids = chosen.filter(takes[what]).map((r) => r.id);
    if (!ids.length) return;
    const n = ids.length;
    const word = n === 1 ? "form" : "forms";
    if (what === "delete" && !(await askConfirm(`Delete ${n} ${word}?`, { body: "Drafts go away; live forms come off every page they're on. Their fills stay on your contacts.", ok: "Delete", danger: true }))) return;
    if (what === "pause" && !(await askConfirm(`Pause ${n} ${word}?`, { body: "They stop taking fills until you resume them.", ok: "Pause" }))) return;
    setBusy(true);
    setError("");
    // One at a time, so a long list never floods the database.
    const failed = await ids.reduce<Promise<string[]>>(async (prev, id) => {
      const errs = await prev;
      const r = await runOne(what, id);
      return r.error ? [...errs, r.error.message] : errs;
    }, Promise.resolve([]));
    setBusy(false);
    setPicked(new Set());
    reloadAll();
    invalidate(`form_names:${ws.id}`);
    invalidate("app_counts");
    if (failed.length) setError(failed[0]!);
    else note.show(what === "delete" ? `${n} ${word} ${done.delete}` : done[what]);
  };

  // Bring a form over from Google Forms, Typeform or Tally (docs/integrations-plan.md, Next step 13): the form read
  // from its link, saved the way a new form is saved, opened as a draft. A first Google import signs in to Google, then
  // picks up here with the same link; Typeform and Tally need no sign-in. Anything that isn't a link is a form pasted
  // from ChatGPT or a doc (src/lib/forms/pasteImport.ts), read here.
  const [importing, setImporting] = useState(false);
  const saveImported = async (r: { name?: string; html?: string; css?: string; brand?: string; notes?: string[]; questions?: number }) => {
    const saved = await postJson<{ formId: string }>(session, "/api/studio", { workspaceId: ws.id, mode: "save", name: r.name, html: r.html, css: r.css ?? "", brand: r.brand ?? "", after: { kind: "thanks" } });
    reloadAll();
    if (r.notes?.length) await tell(`Imported ${r.questions ?? 0} ${r.questions === 1 ? "question" : "questions"}`, r.notes.join("\n"));
    navigate("forms", saved.formId);
  };
  /** Reads pasted questions in the browser and saves them as a new form. */
  const savePasted = async (text: string, name?: string) => {
    setImporting(true);
    setError("");
    try {
      const { importPasted } = await import("@/lib/forms/pasteImport");
      await saveImported({ ...importPasted(text), ...(name ? { name, notes: [] } : {}) });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setImporting(false);
    }
  };
  const importForm = async (resume?: string) => {
    const typed = resume ?? (await askLines("Bring a form over", { placeholder: "Paste a Google Forms, Typeform or Tally link, or paste the questions", ok: "Import" }));
    const link = typed?.trim() ?? "";
    if (!link) return;
    // Any whitespace means pasted questions, not a link. Matches "Name? Email?", rejects "https://tally.so/r/abc".
    // https://regex101.com/?regex=%5Cs&testString=Name%3F%20Email%3F
    const tool = /\s/.test(link) ? undefined : formLink(link)?.tool;
    if (!tool) {
      // A web address with no spaces. Matches "https://example.com/form", rejects "Name? Email?".
      // https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F%5CS%2B%24&flags=i&testString=https%3A%2F%2Fexample.com%2Fform
      if (/^https?:\/\/\S+$/i.test(link)) return setError("Paste a Google Forms, Typeform or Tally link.");
      return savePasted(link);
    }
    setImporting(true);
    setError("");
    try {
      const r = await postJson<{ signIn?: string; name?: string; html?: string; css?: string; brand?: string; notes?: string[]; questions?: number }>(session, tool === "google" ? "/api/forms/google-import" : "/api/forms/link-import", { workspaceId: ws.id, link });
      if (r.signIn) {
        try {
          sessionStorage.setItem(GIMPORT, link);
        } catch {}
        window.location.assign(r.signIn);
        return;
      }
      await saveImported(r);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setImporting(false);
    }
  };
  // Back from Google's sign-in: the import goes on with the link kept before it.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (!p.has("gimport") && !p.has("gimport_error")) return;
    history.replaceState(null, "", window.location.pathname);
    let link = "";
    try {
      link = sessionStorage.getItem(GIMPORT) ?? "";
      sessionStorage.removeItem(GIMPORT);
    } catch {}
    // A sign-in that failed shows its words (the error's first value reads them); one that worked goes on.
    if (!p.get("gimport_error") && link) queueMicrotask(() => void importForm(link));
    // Once, on the way back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyLink = async (r: ListRow) => note.show((await copyText(`${origin}/f/${r.id}`)) ? "Link copied" : "Couldn't copy the link");
  const startNew = () => navigate("forms", "new");
  const errorBox = error ? (
    <div className="px-4 pt-3">
      <ErrorNote message={error} onClose={() => setError("")} />
    </div>
  ) : null;

  if (!list.data)
    return (
      <Page title="Forms" flush>
        {list.error ? (
          <div className="p-4">
            <ErrorNote message={list.error} onRetry={list.reload} />
          </div>
        ) : (
          <Loading />
        )}
      </Page>
    );

  // No forms yet: the tool's first screen, with four ways to make the first form.
  if (!rows?.length)
    return (
      <Page
        title="Forms"
        actions={
          <Button onClick={startNew}>
            <Ic n="plus" />
            New form
          </Button>
        }
        flush
      >
        {errorBox}
        <ToolIntro drawing="forms" title="Make your first form" lead="Collect leads and book a meeting in the same step." action={<FirstWays importing={importing} onTia={startNew} onTemplates={() => navigate("forms", "templates")} onImport={() => void importForm()} onBlank={() => void savePasted("Email", "Untitled form")} />} />
      </Page>
    );

  const allOn = shown.length > 0 && chosen.length === shown.length;
  const booked = list.data.booked;
  const open = menu ? rows.find((r) => r.id === menu.id) : null;
  const shownDays = list.data.overview.days;
  return (
    <Page
      title="Forms"
      count={rows.length}
      flush
      actions={
        <>
          <IconButton label={importing ? "Importing" : "Bring a form over"} disabled={importing} onClick={() => void importForm()}>
            {importing ? <Spinner size={12} /> : <Ic n="down" />}
          </IconButton>
          <Button variant="ghost" onClick={() => navigate("forms", "templates")}>
            <Ic n="layout" />
            Templates
          </Button>
          <Button onClick={startNew}>
            <Ic n="plus" />
            New form
          </Button>
        </>
      }
    >
      <NumbersStrip lines={list.data ? stripLines(list.data.overview.strip, shownDays) : null} labels={STRIP_LABELS} />
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-line py-2 pr-3 pl-4">
        {chosen.length ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-ink tabular-nums">{chosen.length} selected</span>
            {chosen.some((r) => r.status === "live") ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void bulk("pause")}>
                Pause
              </Button>
            ) : null}
            {chosen.some((r) => r.status === "paused") ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void bulk("resume")}>
                Resume
              </Button>
            ) : null}
            <Button variant="danger" size="sm" busy={busy} onClick={() => void bulk("delete")}>
              Delete
            </Button>
            <IconButton label="Clear selection" onClick={() => setPicked(new Set())}>
              <Ic n="x" />
            </IconButton>
          </div>
        ) : (
          <Tabs<Filter>
            inline
            value={filter}
            onChange={(v) => (setFilter(v), setPicked(new Set()))}
            tabs={[
              { value: "all", label: "All", count: rows.length },
              { value: "live", label: "Live", count: countOf("live") },
              { value: "paused", label: "Paused", count: countOf("paused") },
              { value: "draft", label: "Drafts", count: countOf("draft") },
            ]}
          />
        )}
        <span className="flex-1" />
        <label className="flex h-8 w-[240px] max-w-full min-w-0 items-center gap-2 rounded-md bg-card px-2.5 text-muted shadow-input">
          <Ic n="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search forms" aria-label="Search forms" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
        </label>
        <Select<number>
          value={days}
          ariaLabel="Range"
          down
          align="right"
          onChange={(d) => (setDays(d), setPicked(new Set()))}
          options={LIST_RANGES.map((d) => ({ value: d, label: `Last ${d} days` }))}
          className="h-8 rounded-sm px-2.5 text-[13px] font-medium text-ink shadow-outline hover:bg-paper"
          shown={
            <span className="inline-flex items-center gap-1.5">
              <Ic n="cal" className="text-muted" />
              {`Last ${days} days`}
            </span>
          }
        />
      </div>
      {errorBox}
      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th className="w-9">
                  <Checkbox on={allOn} label={allOn ? "Clear selection" : "Select all"} onChange={(on) => setPicked(new Set(on ? shown.map((r) => r.id) : []))} />
                </Th>
                <Th>Form</Th>
                <Th>Status</Th>
                <Th>Lives on</Th>
                <Th>{`${shownDays} days`}</Th>
                <Th className="text-right">Views</Th>
                <Th className="text-right">Fills</Th>
                <Th className="text-right">Rate</Th>
                <Th className={NARROW_HIDE}>Books</Th>
                <Th className={NARROW_HIDE}>Changed</Th>
                <Th className="w-[76px]">
                  <span className="sr-only">Share and more</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <FormRowView
                  key={r.id}
                  r={r}
                  days={shownDays}
                  books={booked[r.id] ?? ""}
                  on={picked.has(r.id)}
                  onPick={(on) =>
                    setPicked((s) => {
                      const n = new Set(s);
                      if (on) n.add(r.id);
                      else n.delete(r.id);
                      return n;
                    })
                  }
                  menuOpen={menu?.id === r.id}
                  onOpen={() => navigate("forms", r.id)}
                  onShare={() => navigate("forms", r.id, "share=1")}
                  onMenu={(at) => setMenu(menu?.id === r.id ? null : { id: r.id, at })}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          drawing="nomatch"
          title="No matches"
          action={
            <Button variant="ghost" onClick={() => (setQ(""), setFilter("all"))}>
              <Ic n="x" />
              Clear filters
            </Button>
          }
        >
          No form fits this search.
        </Empty>
      )}
      {open && menu ? (
        <Menu
          anchor={menu.at}
          onClose={() => setMenu(null)}
          items={[
            { icon: "build", label: "Open", run: () => navigate("forms", open.id) },
            { icon: "chart", label: "Results", run: () => navigate("forms", open.id, "tab=submissions") },
            { icon: "dup", label: "Duplicate", run: () => void duplicate(open) },
            { icon: "link", label: "Copy link", disabled: !open.version, run: () => void copyLink(open) },
            open.status === "paused"
              ? { icon: "eye", label: "Resume the form", run: () => void offline(open, true) }
              : { icon: "eye", label: "Pause the form", disabled: open.status === "draft", run: () => void offline(open, false) },
            "hr",
            { icon: "trash", label: "Delete", danger: true, run: () => void remove(open) },
          ]}
        />
      ) : null}
      {note.node}
    </Page>
  );
}

/** One way to make the first form: an icon tile, a title, one line, and what else it shows. */
function Way({ icon, title, line, onClick, busy = false, children }: { icon: React.ReactNode; title: string; line: string; onClick: () => void; busy?: boolean; children?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="press flex min-w-0 items-start gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover disabled:opacity-60">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink">{busy ? <Spinner size={12} /> : icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="text-[13px] font-medium break-words text-ink">{title}</b>
        <span className="text-[13px] break-words text-muted">{line}</span>
        {children}
      </span>
    </button>
  );
}

/** The first screen's four ways: Describe it to Tia, Pick a template, Bring a form over and Start blank. */
function FirstWays({ importing, onTia, onTemplates, onImport, onBlank }: { importing: boolean; onTia: () => void; onTemplates: () => void; onImport: () => void; onBlank: () => void }) {
  return (
    <div data-first-ways="" className="mt-1 grid w-[620px] max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
      <Way icon={<AiMark size={15} />} title="Describe it to Tia" line="Say who it's for and Tia builds it" onClick={onTia} />
      <Way icon={<Ic n="layout" />} title="Pick a template" line="840 forms for every kind of team" onClick={onTemplates} />
      <Way icon={<Ic n="down" />} title="Bring a form over" line="Paste a link from another tool" onClick={onImport} busy={importing}>
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {FROM_TOOLS.map((t) => (
            <span key={t.domain} title={t.name} className="inline-flex size-[22px] items-center justify-center overflow-hidden rounded-sm bg-card shadow-chip">
              <BrandLogo domain={t.domain} name={t.name} size={LOGO_SIZE} />
            </span>
          ))}
        </span>
      </Way>
      <Way icon={<Ic n="plus" />} title="Start blank" line="An empty form with a thank-you step" onClick={onBlank} busy={importing} />
    </div>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const DAY_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
/** "Dec 10", with the year when it isn't this one. */
function changedOn(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return (d.getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR).format(d);
}

/** A form's state, in one tag. */
function StateTag({ r }: { r: ListRow }) {
  if (r.status === "draft") return <Badge dot>Draft</Badge>;
  if (r.status === "paused")
    return (
      <Badge tone="amber" dot>
        Paused
      </Badge>
    );
  if (r.edited)
    return (
      <span title="Live, with changes not published yet">
        <Badge tone="amber" dot>
          Live, edited
        </Badge>
      </span>
    );
  return (
    <Badge tone="green" dot>
      Live
    </Badge>
  );
}

/** One form in the table: the whole row opens it; the box picks it, Share opens its Share dialog, and ⋯ its menu. */
function FormRowView({ r, days, books, on, onPick, menuOpen, onOpen, onShare, onMenu }: { r: ListRow; days: number; books: string; on: boolean; onPick: (on: boolean) => void; menuOpen: boolean; onOpen: () => void; onShare: () => void; onMenu: (at: HTMLElement) => void }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const draft = r.status === "draft";
  return (
    <tr data-form-row={r.name} onClick={onOpen} className={`cursor-pointer transition-colors duration-[120ms] hover:bg-paper ${on || menuOpen ? "bg-paper" : ""}`}>
      <Td className="w-9">
        <span onClick={stop} className="inline-flex">
          <Checkbox on={on} label={`Select ${r.name}`} onChange={onPick} />
        </span>
      </Td>
      <Td className="min-w-[180px] py-2 whitespace-normal">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={(e) => (stop(e), onOpen())} className="text-left font-medium break-words text-ink hover:underline">
            {r.name}
          </button>
          {r.failed ? (
            <span title={`${r.failed} ${r.failed === 1 ? "lead didn't" : "leads didn't"} reach their CRM`}>
              <Badge tone="red">{`${r.failed} not synced`}</Badge>
            </span>
          ) : null}
          {r.check === "failed" ? <Badge tone="red">Check failed</Badge> : null}
        </span>
      </Td>
      <Td>
        <StateTag r={r} />
      </Td>
      <Td>
        <LivesOn lives={r.lives} />
      </Td>
      <Td>{draft && !r.fills ? <span className="text-faint">None yet</span> : <Spark perDay={r.per_day} label={`Fills a day, last ${days} days`} />}</Td>
      <Td className="text-right tabular-nums">{r.views ? r.views.toLocaleString("en-US") : <span className="text-faint">None yet</span>}</Td>
      <Td className="text-right tabular-nums">{r.views || r.fills ? r.fills.toLocaleString("en-US") : null}</Td>
      <Td className="text-right tabular-nums">{rateText(r.fills, r.views)}</Td>
      <Td className={NARROW_HIDE}>
        {books ? (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <Ic n="cal" />
            {books}
          </span>
        ) : (
          <span className="text-faint">None</span>
        )}
      </Td>
      <Td className={`text-muted ${NARROW_HIDE}`}>{changedOn(r.updated_at)}</Td>
      <Td className="w-[76px] pr-2 text-right">
        <span className="inline-flex items-center">
          <IconButton
            label={`Share ${r.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onShare();
            }}
          >
            <Ic n="share" />
          </IconButton>
          <IconButton
            label={`More for ${r.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              onMenu(e.currentTarget);
            }}
          >
            <Ic n="more" />
          </IconButton>
        </span>
      </Td>
    </tr>
  );
}
