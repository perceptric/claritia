"use client";

// Forms (docs/forms-guided.md): tabs All, Live, Paused and Drafts with counts and a search, then one table of forms: its
// state, its answers, its own workflow (which sends its emails) and when it changed, with Share and the more menu on
// each row. Rows can be picked to pause or delete them together. Two calls side by side fill the page: forms_overview
// (214) and form_flows (234). With no forms yet the page is the tool's first screen. Four ways
// make a form, always in the same order (WAYS): your own AI (OwnAi.tsx), Tia, your existing forms, a template.

import { HueBox, HueTile } from "../Hue";
import { useEffect, useState } from "react";
import type { Form } from "@/lib/forms/schema";
import { DEFAULT_DAYS, type Overview, type OverviewForm } from "@/lib/forms/overviewWords";
import { Plug } from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { BrandLogo } from "../BrandLogo";
import { askConfirm, askLines, tell } from "../Dialogs";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Spinner, Tabs, Td, Th, useKept, useQuery, type ViewProps } from "../ui";
import { Ic } from "./ic";
import { copyText, NONE, useNote } from "./parts";
import { Menu } from "./Menu";
import { OwnAi } from "./OwnAi";
import { ASSISTANTS } from "../views/Assistants";
import { confirmPause } from "./pause";
import { flowWord } from "../workflows/formFlow";
import { formLink } from "@/lib/forms/linkImport";
import { UserError } from "@/lib/errors";

export type ListRow = OverviewForm;
/** A form's own workflow (form_flows, 234), with all the form's answers so far. */
type Flow = { id: string; form_id: string; status: "draft" | "live" | "paused"; live: boolean; emails: number; answers: number };
/** Where a Google Form's link waits while its first import signs in to Google. */
const GIMPORT = "clr-gimport-link";
type Filter = "all" | "live" | "paused" | "draft";
type Bulk = "pause" | "resume" | "delete";
/** The longest error kept from Google's sign-in, and the longest name a copy gets. */
const ERROR_MAX = 200;
const NAME_MAX = 120;
/** The tools a form can be brought over from, as logos on the first screen. */
const FROM_TOOLS = [
  { domain: "typeform.com", name: "Typeform" },
  { domain: "tally.so", name: "Tally" },
  { domain: "forms.google.com", name: "Google Forms" },
];
const LOGO_SIZE = 14;
type Way = "ai" | "tia" | "import" | "template";
/** The ways to make a form, in the order they're offered everywhere: on the first screen and under New form. */
const WAYS: { id: Way; label: string; icon: React.ReactNode; logos?: { domain: string; name: string }[] }[] = [
  { id: "ai", label: "Design from your own AI", icon: <Plug size={14} />, logos: ASSISTANTS.filter((a) => a.id === "claude" || a.id === "chatgpt" || a.id === "cursor") },
  { id: "tia", label: "Create with Tia", icon: <AiMark size={15} /> },
  { id: "import", label: "Import your existing forms", icon: <Ic n="down" />, logos: FROM_TOOLS },
  { id: "template", label: "Choose a template", icon: <Ic n="layout" /> },
];
/** Changed steps aside on a narrow screen, so Share and ⋯ stay in view. */
const NARROW_HIDE = "max-[1199px]:hidden";

const inFilter = (r: OverviewForm, f: Filter) => f === "all" || r.status === f;

export function FormHome(props: ViewProps) {
  const { sb, session, ws, navigate } = props;
  const list = useQuery(`forms:${ws.id}:home`, async () => {
    const [overview, flows] = await Promise.all([sb.rpc("forms_overview", { p_ws: ws.id, p_days: DEFAULT_DAYS }), sb.rpc("form_flows", { p_ws: ws.id })]);
    return { overview: must(overview) as Overview, flows: must(flows) as Flow[] };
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
      if (!f) throw new UserError("This form no longer exists.");
      const copy = must(await sb.rpc("form_create", { p_ws: ws.id, p_name: `${r.name} (copy)`.slice(0, NAME_MAX), p_draft: f.draft, p_brand_kit: f.brand_kit_id, p_kind: r.kind })) as string;
      // Its workflow comes too, with the emails as they are.
      must(await sb.rpc("form_flow_copy", { p_from: r.id, p_to: copy }));
      invalidate(`workflows:${ws.id}`);
      reloadAll();
      note.show("Form duplicated as a draft");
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
      const body = r.status === "draft" ? "This draft has never been published." : `The form is removed from every page where it's embedded. Submission data stays on your contacts.`;
      if (!(await askConfirm(`Delete ${r.name}`, { body, ok: "Delete", danger: true }))) return;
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
    if (what === "delete" && !(await askConfirm(`Delete ${n} ${word}`, { body: "Drafts are deleted, and published forms are removed from every page where they're embedded. Submission data stays on your contacts.", ok: "Delete", danger: true }))) return;
    if (what === "pause" && !(await askConfirm(`Pause ${n} ${word}`, { body: "These forms stop accepting submissions until you resume them.", ok: "Pause" }))) return;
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
  const savePasted = async (text: string) => {
    setImporting(true);
    setError("");
    try {
      const { importPasted } = await import("@/lib/forms/pasteImport");
      await saveImported(importPasted(text));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setImporting(false);
    }
  };
  const importForm = async (resume?: string) => {
    const typed = resume ?? (await askLines("Import your existing form", { picture: "form", placeholder: "Paste a Google Forms, Typeform or Tally link, or paste the questions", ok: "Import" }));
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
  const [ownAi, setOwnAi] = useState(false);
  const [newAt, setNewAt] = useState<HTMLElement | null>(null);
  const run: Record<Way, () => void> = {
    ai: () => setOwnAi(true),
    tia: () => navigate("forms", "new"),
    import: () => void importForm(),
    template: () => navigate("templates", "forms"),
  };
  const newForm = (
    <>
      <Button aria-haspopup="menu" aria-expanded={!!newAt} busy={importing} onClick={(e) => setNewAt(newAt ? null : e.currentTarget)}>
        <Ic n="plus" />
        New form
      </Button>
      {newAt ? <Menu anchor={newAt} width={228} onClose={() => setNewAt(null)} items={WAYS.map((w) => ({ icon: w.icon, label: w.label, run: run[w.id] }))} /> : null}
      {ownAi ? <OwnAi onClose={() => setOwnAi(false)} /> : null}
    </>
  );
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
        actions={newForm}
        flush
      >
        {errorBox}
        <ToolIntro drawing="forms" title="Create your first form" lead="Capture leads and follow up automatically by email." action={<FirstWays importing={importing} run={run} />} />
      </Page>
    );

  const allOn = shown.length > 0 && chosen.length === shown.length;
  const open = menu ? rows.find((r) => r.id === menu.id) : null;
  const flowOf = new Map(list.data.flows.map((w) => [w.form_id, w]));
  return (
    <Page
      title="Forms"
      count={rows.length}
      flush
      actions={newForm}
    >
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
                <Th className="text-right">Submissions</Th>
                <Th>Workflow</Th>
                <Th className={NARROW_HIDE}>Changed</Th>
                <Th className="w-[76px]">
                  <span className="sr-only">More actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <FormRowView
                  key={r.id}
                  r={r}
                  flow={flowOf.get(r.id)}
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
                  onFlow={(id) => navigate("workflows", id, "from=forms")}
                  onShare={() => navigate("forms", r.id, "tab=share")}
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
          No forms match your search.
        </Empty>
      )}
      {open && menu ? (
        <Menu
          anchor={menu.at}
          onClose={() => setMenu(null)}
          items={[
            { icon: "build", label: "Open", run: () => navigate("forms", open.id) },
            { icon: "inbox", label: "Submissions", run: () => navigate("forms", open.id, "tab=submissions") },
            { icon: "dup", label: "Duplicate", run: () => void duplicate(open) },
            { icon: "link", label: "Copy link", disabled: !open.version, run: () => void copyLink(open) },
            open.status === "paused"
              ? { icon: "eye", label: "Resume form", run: () => void offline(open, true) }
              : { icon: "eye", label: "Pause form", disabled: open.status === "draft", run: () => void offline(open, false) },
            "hr",
            { icon: "trash", label: "Delete", danger: true, run: () => void remove(open) },
          ]}
        />
      ) : null}
      {note.node}
    </Page>
  );
}

/** One way to make the first form: its picture, its name, and what else it shows. */
function WayCard({ icon, title, onClick, busy = false, children }: { icon: React.ReactNode; title: string; onClick: () => void; busy?: boolean; children?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="press flex min-w-0 items-center gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover disabled:opacity-60">
      {busy ? (
        <HueBox>
          <Spinner size={12} />
        </HueBox>
      ) : (
        icon
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="text-[13px] font-medium break-words text-ink">{title}</b>
        {children}
      </span>
    </button>
  );
}

/** A tool's logos in small tiles, under a way's name. */
function Logos({ of }: { of: { domain: string; name: string }[] }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {of.map((t) => (
        <span key={t.name} title={t.name} className="inline-flex size-[22px] items-center justify-center overflow-hidden rounded-sm bg-card shadow-chip">
          <BrandLogo domain={t.domain} name={t.name} size={LOGO_SIZE} />
        </span>
      ))}
    </span>
  );
}

/** The first screen's four ways, in the order they're always offered (WAYS): your own AI, Tia, your existing forms, a template. */
function FirstWays({ importing, run }: { importing: boolean; run: Record<Way, () => void> }) {
  return (
    <div data-first-ways="" className="mt-1 grid w-[620px] max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
      {WAYS.map((w) => (
        <WayCard key={w.id} icon={w.id === "tia" ? <AiAvatar size={28} /> : <HueBox>{w.icon}</HueBox>} title={w.label} onClick={run[w.id]} busy={w.id === "import" && importing}>
          {w.logos ? <Logos of={w.logos} /> : null}
        </WayCard>
      ))}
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
      <span title="Published, with unpublished changes">
        <Badge tone="amber" dot>
          Live, unpublished changes
        </Badge>
      </span>
    );
  return (
    <Badge tone="green" dot>
      Live
    </Badge>
  );
}

/** One form in the table: the whole row opens it; the box picks it, its workflow opens from its own cell, Share opens its Share page, and ⋯ its menu. */
function FormRowView({ r, flow, on, onPick, menuOpen, onOpen, onFlow, onShare, onMenu }: { r: ListRow; flow: Flow | undefined; on: boolean; onPick: (on: boolean) => void; menuOpen: boolean; onOpen: () => void; onFlow: (id: string) => void; onShare: () => void; onMenu: (at: HTMLElement) => void }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const word = flow ? flowWord({ status: flow.status, formDraft: r.status === "draft" })[0] : "";
  return (
    <tr data-form-row={r.name} onClick={onOpen} className={`cursor-pointer transition-colors duration-[120ms] hover:bg-paper ${on || menuOpen ? "bg-paper" : ""}`}>
      <Td className="w-9">
        <span onClick={stop} className="inline-flex">
          <Checkbox on={on} label={`Select ${r.name}`} onChange={onPick} />
        </span>
      </Td>
      <Td className="min-w-[150px] py-2 whitespace-normal">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={(e) => (stop(e), onOpen())} className="text-left font-medium break-words text-ink hover:underline">
            {r.name}
          </button>
          {r.failed ? (
            <span title={`${r.failed} ${r.failed === 1 ? "lead failed to sync" : "leads failed to sync"} to their CRM`}>
              <Badge tone="red">{`${r.failed} not synced`}</Badge>
            </span>
          ) : null}
          {r.check === "failed" ? <Badge tone="red">Check failed</Badge> : null}
        </span>
      </Td>
      <Td>
        <StateTag r={r} />
      </Td>
      <Td className="text-right tabular-nums">{flow?.answers ? flow.answers.toLocaleString("en-US") : NONE}</Td>
      <Td>
        {flow ? (
          <button type="button" data-form-flow={flow.status} aria-label={`Open the workflow of ${r.name}`} onClick={(e) => (stop(e), onFlow(flow.id))} className="press -ml-[4px] inline-flex items-center gap-[10px] rounded-md py-[4px] pr-[10px] pl-[4px] text-left hover:bg-hover">
            <HueTile hue="amber" size={28}>
              <Ic n="branch" />
            </HueTile>
            <span className="flex flex-col leading-[1.35]">
              <b className="text-[13px] font-medium text-ink">{word}</b>
              <span className="text-[12px] text-muted">{`${flow.emails} ${flow.emails === 1 ? "email" : "emails"}`}</span>
            </span>
          </button>
        ) : (
          NONE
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
