"use client";

// Forms (docs/forms.md, docs/redesign-plan.md R2): a quiet table of forms with All, Live and Drafts, a search box, and
// per form its state, views, fills, rate, the meeting it books and when it changed. Rows can be picked to pause or
// delete them together; each row's more menu opens, copies, pauses and deletes. With no forms yet the page is the
// tool's first screen, and New form opens Form Studio (docs/forms-chat-plan.md). Import and the template gallery
// sit beside New form.

import { useEffect, useState } from "react";
import type { Form } from "@/lib/forms/schema";
import { SCHEDULERS } from "@/lib/forms/schedule";
import { askConfirm, askLines, tell } from "../Dialogs";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Spinner, Tabs, Td, Th, useKept, useQuery, type ViewProps } from "../ui";
import { meetingTypes } from "../meetings/TypesList";
import { whereWords } from "./formModel";
import { Ic } from "./ic";
import { copyText, useNote } from "./parts";
import { Menu } from "./Menu";
import { confirmPause } from "./pause";
import { formLink } from "@/lib/forms/linkImport";
import { UserError } from "@/lib/errors";

export type ListRow = {
  id: string;
  name: string;
  status: "draft" | "live" | "paused";
  kind: "built" | "captured";
  version: number;
  fills: number;
  last_fill: string | null;
  updated_at: string;
  failed: number;
  check: string | null;
  week?: number;
  spark?: number[];
  views?: number;
  pages?: number;
  page?: string | null;
  hosted?: boolean;
  edited?: boolean;
  brand_kit_id?: string | null;
};
/** Where a Google Form's link waits while its first import signs in to Google. */
const GIMPORT = "clr-gimport-link";
type Filter = "all" | "live" | "draft";
/** What a form books after its submit: a meeting type, an outside scheduler, or nothing. */
type Books = { tool?: string; meetingTypeId?: string } | null;
/** The longest error kept from Google's sign-in, and the longest name a copy gets. */
const ERROR_MAX = 200;
const NAME_MAX = 120;

/** The meeting type's name for Claritia's calendar, the scheduler's name for an outside one, else "". */
function bookedName(s: Books, names: Map<string, string>): string {
  if (!s?.tool) return "";
  if (s.tool === "claritia") return (s.meetingTypeId && names.get(s.meetingTypeId)) || "";
  return SCHEDULERS.find((x) => x.value === s.tool)?.label ?? "";
}

export function FormHome(props: ViewProps) {
  const { sb, session, ws, navigate } = props;
  const list = useQuery(`forms:${ws.id}:home`, async () => {
    const [rows, books, types] = await Promise.all([
      sb.rpc("forms_list", { p_ws: ws.id }),
      // The meeting each form books, read from its draft's ending (only that part of the draft comes back).
      sb.from("forms").select("id, books:draft->after->schedule").eq("workspace_id", ws.id),
      meetingTypes(sb, ws.id).catch(() => []),
    ]);
    const names = new Map((types as { id: string; name: string }[]).map((t) => [t.id, t.name]));
    const booked = ((books.data ?? []) as { id: string; books: Books }[]).map((b) => [b.id, bookedName(b.books, names)] as const).filter(([, name]) => name);
    return { rows: (must(rows) ?? []) as ListRow[], booked: Object.fromEntries(booked) as Record<string, string> };
  });
  // Back from a Google sign-in that didn't work: its words.
  const [error, setError] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("gimport_error") ?? "").slice(0, ERROR_MAX)));
  const [filter, setFilter] = useKept<Filter>(`forms:${ws.id}:filter`, "all");
  const [q, setQ] = useKept(`forms:${ws.id}:q`, "");
  const [menu, setMenu] = useState<{ id: string; at: HTMLElement } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const note = useNote();

  const rows = list.data?.rows;
  const live = (rows ?? []).filter((r) => r.status !== "draft").length;
  const shown = (rows ?? []).filter((r) => (filter === "all" || (filter === "live" ? r.status !== "draft" : r.status === "draft")) && (!q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase())));
  const chosen = shown.filter((r) => picked.has(r.id));
  const origin = typeof window === "undefined" ? "" : window.location.origin;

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
      list.reload();
      note.show("Duplicated as a draft");
    });
  const offline = (r: ListRow, on: boolean) =>
    act(async () => {
      if (!on && !(await confirmPause(r.name))) return;
      // The status changes on click; it goes back, with the error, if the save fails.
      await list.mutate((d) => ({ ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, status: on ? "live" : "paused" } : x)) }), async () => must(await sb.rpc("form_set_status", { p_id: r.id, p_status: on ? "live" : "paused" })));
      invalidate("app_counts");
      note.show(on ? "Resumed" : "Paused");
    });
  const remove = (r: ListRow) =>
    act(async () => {
      const where = whereWords({ ...r, pages: r.pages ?? 0, page: r.page ?? null, hosted: !!r.hosted });
      const body = r.status === "draft" ? "It's a draft, so nothing else changes." : `It comes off ${where.charAt(0).toLowerCase()}${where.slice(1)}. Its ${r.fills.toLocaleString("en-US")} submissions stay on your contacts.`;
      if (!(await askConfirm(`Delete ${r.name}?`, { body, ok: "Delete", danger: true }))) return;
      await list.mutate((d) => ({ ...d, rows: d.rows.filter((x) => x.id !== r.id) }), async () => must(await sb.rpc("form_delete", { p_id: r.id })));
      invalidate(`form_names:${ws.id}`);
      invalidate("app_counts");
      note.show(`${r.name} deleted`);
    });

  // The picked rows, together: pause the live ones, resume the paused ones, or delete them all.
  const takes: Record<"pause" | "resume" | "delete", (r: ListRow) => boolean> = { pause: (r) => r.status === "live", resume: (r) => r.status === "paused", delete: () => true };
  const done: Record<"pause" | "resume" | "delete", string> = { pause: "Paused", resume: "Resumed", delete: "deleted" };
  const bulk = async (what: "pause" | "resume" | "delete") => {
    const ids = chosen.filter(takes[what]).map((r) => r.id);
    if (!ids.length) return;
    const n = ids.length;
    const word = n === 1 ? "form" : "forms";
    if (what === "delete" && !(await askConfirm(`Delete ${n} ${word}?`, { body: "Drafts go away; live forms come off every page they're on. Their submissions stay on your contacts.", ok: "Delete", danger: true }))) return;
    if (what === "pause" && !(await askConfirm(`Pause ${n} ${word}?`, { body: "They stop taking submissions until you resume them.", ok: "Pause" }))) return;
    setBusy(true);
    setError("");
    // One at a time, so a long list never floods the database.
    const failed = await ids.reduce<Promise<string[]>>(async (prev, id) => {
      const errs = await prev;
      const r = await (what === "delete" ? sb.rpc("form_delete", { p_id: id }) : sb.rpc("form_set_status", { p_id: id, p_status: what === "pause" ? "paused" : "live" }));
      return r.error ? [...errs, r.error.message] : errs;
    }, Promise.resolve([]));
    setBusy(false);
    setPicked(new Set());
    list.reload();
    invalidate(`form_names:${ws.id}`);
    invalidate("app_counts");
    if (failed.length) setError(failed[0]!);
    else note.show(what === "delete" ? `${n} ${word} ${done.delete}` : done[what]);
  };

  // Import a form from Google Forms, Typeform or Tally (docs/integrations-plan.md, Next step 13 and "Import from
  // Typeform and Tally"): the form read from its link, saved the way a new form is saved, opened as a draft. A first
  // Google import signs in to Google, then picks up here with the same link; Typeform and Tally need no sign-in.
  // Anything that isn't a link is a form pasted from ChatGPT or a doc (src/lib/forms/pasteImport.ts), read here.
  const [importing, setImporting] = useState(false);
  const saveImported = async (r: { name?: string; html?: string; css?: string; brand?: string; notes?: string[]; questions?: number }) => {
    const saved = await postJson<{ formId: string }>(session, "/api/studio", { workspaceId: ws.id, mode: "save", name: r.name, html: r.html, css: r.css ?? "", brand: r.brand ?? "", after: { kind: "thanks" } });
    invalidate(`forms:${ws.id}:home`);
    if (r.notes?.length) await tell(`Imported ${r.questions ?? 0} ${r.questions === 1 ? "question" : "questions"}`, r.notes.join("\n"));
    navigate("forms", saved.formId);
  };
  const importGoogle = async (resume?: string) => {
    const typed = resume ?? (await askLines("Import a form", { placeholder: "Paste a Google Forms, Typeform or Tally link, or paste the questions", ok: "Import" }));
    const link = typed?.trim() ?? "";
    if (!link) return;
    // Any space: pasted questions, not a link ("Name? Email?" matches, "https://tally.so/r/abc" doesn't).
    const tool = /\s/.test(link) ? undefined : formLink(link)?.tool;
    if (!tool) {
      // A web address with no spaces: "https://example.com/form" matches, "Name? Email?" doesn't.
      if (/^https?:\/\/\S+$/i.test(link)) return setError("Paste a Google Forms, Typeform or Tally link.");
      setImporting(true);
      setError("");
      try {
        const { importPasted } = await import("@/lib/forms/pasteImport");
        await saveImported(importPasted(link));
      } catch (e) {
        setError(errorText(e));
      } finally {
        setImporting(false);
      }
      return;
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
    if (!p.get("gimport_error") && link) queueMicrotask(() => void importGoogle(link));
    // Once, on the way back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyLink = async (r: ListRow) => note.show((await copyText(`${origin}/f/${r.id}`)) ? "Link copied" : "Couldn't copy the link");
  const startNew = () => navigate("forms", "new");
  const actions = (
    <>
      <IconButton label={importing ? "Importing" : "Import a form"} disabled={importing} onClick={() => void importGoogle()}>
        {importing ? <Spinner size={12} /> : <Ic n="down" />}
      </IconButton>
      <IconButton label="Form templates" onClick={() => navigate("forms", "templates")}>
        <Ic n="form" />
      </IconButton>
      {rows?.length ? (
        <Button onClick={startNew}>
          <Ic n="plus" />
          New form
        </Button>
      ) : null}
    </>
  );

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

  // No forms yet: the tool's first screen, and New form opens Form Studio.
  if (!rows?.length)
    return (
      <Page title="Forms" actions={actions} flush>
        {error ? (
          <div className="px-4 pt-4">
            <ErrorNote message={error} onClose={() => setError("")} />
          </div>
        ) : null}
        <ToolIntro
          drawing="forms"
          title="Make your first form"
          lead="Collect sign-ups and book meetings in one step."
          action={
            <Button onClick={startNew}>
              <Ic n="plus" />
              New form
            </Button>
          }
        />
      </Page>
    );

  const allOn = shown.length > 0 && chosen.length === shown.length;
  const booked = list.data.booked;
  const open = menu ? rows.find((r) => r.id === menu.id) : null;
  return (
    <Page title="Forms" count={rows.length} actions={actions} flush>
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
              { value: "live", label: "Live", count: live },
              { value: "draft", label: "Drafts", count: rows.length - live },
            ]}
          />
        )}
        <span className="flex-1" />
        <label className="flex h-8 w-[240px] max-w-full items-center gap-2 rounded-md bg-card px-2.5 text-muted shadow-input">
          <Ic n="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search forms" aria-label="Search forms" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
        </label>
      </div>
      {error ? (
        <div className="px-4 pt-3">
          <ErrorNote message={error} onClose={() => setError("")} />
        </div>
      ) : null}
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
                <Th className="text-right">Views</Th>
                <Th className="text-right">Fills</Th>
                <Th className="text-right">Rate</Th>
                <Th>Books</Th>
                <Th>Changed</Th>
                <Th className="w-10">
                  <span className="sr-only">More</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <FormRowView
                  key={r.id}
                  r={r}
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

const PERCENT = 100;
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
  if (r.status === "draft")
    return (
      <Badge dot>
        Draft
      </Badge>
    );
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

/** One form in the table: the whole row opens it; the box picks it and the more button opens its menu. */
function FormRowView({ r, books, on, onPick, menuOpen, onOpen, onMenu }: { r: ListRow; books: string; on: boolean; onPick: (on: boolean) => void; menuOpen: boolean; onOpen: () => void; onMenu: (at: HTMLElement) => void }) {
  const views = r.views ?? 0;
  const rate = views ? `${((Math.min(r.fills, views) / views) * PERCENT).toFixed(1)}%` : "";
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <tr onClick={onOpen} className={`cursor-pointer transition-colors duration-[120ms] hover:bg-paper ${on || menuOpen ? "bg-paper" : ""}`}>
      <Td className="w-9">
        <span onClick={stop} className="inline-flex">
          <Checkbox on={on} label={`Select ${r.name}`} onChange={onPick} />
        </span>
      </Td>
      <Td className="min-w-[200px] py-2 whitespace-normal">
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
      <Td className="text-right tabular-nums">{views ? views.toLocaleString("en-US") : <span className="text-faint">None yet</span>}</Td>
      <Td className="text-right tabular-nums">{views || r.fills ? r.fills.toLocaleString("en-US") : null}</Td>
      <Td className="text-right tabular-nums">{rate}</Td>
      <Td>
        {books ? (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <Ic n="cal" />
            {books}
          </span>
        ) : (
          <span className="text-faint">None</span>
        )}
      </Td>
      <Td className="text-muted">{changedOn(r.updated_at)}</Td>
      <Td className="w-10 pr-2 text-right">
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
      </Td>
    </tr>
  );
}
