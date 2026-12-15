"use client";

// Emails › Audiences (docs/audiences-clean-plan.md, 212): one title, a column of views on the left (AudienceRail.tsx:
// Everyone, Lists, Segments with the four ready-made views first, and Imports and Blocked addresses at the bottom), and
// the view on the right: its numbers (audience_stats), a search, "Tag is" filters, Save as segment, the Columns menu
// and the table, with Engagement (stars) and Activity. A click on a person opens their panel (PersonPanel.tsx), whose
// Edit opens their sheet. The header has Import and Export with their names and one black Add person. An open list
// keeps its parts: the forms it fills from, Check list, Import, Rename and Delete. With no one yet, even with lists,
// the start screen (AudienceStart.tsx) shows four ways to add people. Each view has its own address
// (audiences/list/<id>, audiences/segment/<id>, audiences/ready/<key>, audiences/imports, audiences/blocked).

import { useState } from "react";
import { audienceViewId, emailsPage, type AudienceView } from "@/lib/nav";
import { READY_LABEL, isReady, type AudienceStats, type ReadyKey } from "@/lib/emails/audienceWords";
import { emptyRule, type Rule } from "@/lib/emails/segmentSql";
import { isRoleAddress } from "@/lib/emails/role";
import { Download, Hash, Plus, Upload, X } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Popover } from "../FilterBar";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { FileRuns, FillsFrom, ImportHistory } from "./AudienceParts";
import { FilterMenu, MenuRow, MoreMenu } from "./AudienceMenus";
import { AudienceRail } from "./AudienceRail";
import { deleteSegment, exportPeople, fieldsKey, SegmentEditor, segmentsKey, tagsKey, type FieldRow, type SegmentRow, type TagRow } from "./AudienceSetup";
import { AudienceStart } from "./AudienceStart";
import { ActivityCounts, NumbersStrip, Stars, STATUS_LABEL, STATUS_TONE } from "./AudienceStats";
import { ColumnsMenu, EditCell, OPTIONAL, PersonSheet, SearchBox, useColumns, type ColKey, type EditField, type PersonRow } from "./AudienceTable";
import { Blocked } from "./Blocked";
import { ImportSheet } from "./ImportSheet";
import { CheckTag, ListCheckBar } from "./ListCheck";
import { PersonPanel, personKey } from "./PersonPanel";
import { Avatar, Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Td, Th, timeAgo, useQuery, type ViewProps } from "../ui";

type Person = PersonRow & {
  lists: string[];
  source: string;
  created_at: string;
  status: string;
  last_sent: string | null;
  email_check?: string | null;
  email_check_reason?: string | null;
  tags?: string[];
  fields?: Record<string, unknown>;
  received: number;
  opened: number;
  clicked: number;
  forms: number;
  meetings: number;
  stars: number | null;
};
type SortKey = "first" | "status" | "check" | "from" | "phone" | "title" | "country" | "added" | "last_email" | "stars";
type ListRow = { id: string; name: string; members: number };
type HeldImport = { id: string; list_id: string; people: { email: string }[]; created_at: string };

const SOURCE_LABEL: Record<string, string> = { form: "Form", import: "Import", manual: "Added by hand", api: "API", hubspot: "HubSpot", salesforce: "Salesforce", omniscient: "Omniscient" };
/** Which columns sort, and by what. */
const SORTS: Partial<Record<ColKey, SortKey>> = { status: "status", engagement: "stars", check: "check", source: "from", phone: "phone", title: "title", country: "country", added: "added", last_email: "last_email" };
/** Sorts that start with the most or newest first. */
const DESC_FIRST = new Set<SortKey>(["added", "last_email", "stars"]);
/** Columns in gray. */
const QUIET = new Set<ColKey>(["added", "last_email", "source"]);
const PAGE = 50;
const MOST = 200;
const ICON = 14;
const FIELD = "f:";
/** The views that hold people (not Imports or Blocked addresses). */
const NOT_PEOPLE = new Set<AudienceView>(["imports", "blocked"]);

const n = (x: number) => x.toLocaleString("en-US");
const peopleWord = (x: number) => `${n(x)} ${x === 1 ? "person" : "people"}`;
const fullName = (p: Person) => [p.first_name, p.last_name].filter(Boolean).join(" ");
const none = (label: string) => (
  <span className="text-faint" aria-label={label}>
    –
  </span>
);
/** A custom field's value as words. */
function fieldText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(String).join(", ");
  return String(v);
}
/** The words for the arrow on a sorted header. */
const ariaSort = (on: boolean, desc: boolean) => {
  if (!on) return undefined;
  return desc ? "descending" : "ascending";
};
/** The part of a view after its prefix (`list:<id>` gives the id), or null for another kind of view. */
const partOf = (view: AudienceView, prefix: string) => (view.startsWith(prefix) ? view.slice(prefix.length) : null);
/** A click on a person's row opens them, unless it was on a control inside it. */
const onControl = (t: EventTarget) => t instanceof Element && !!t.closest("button, input, a, label, [role='menu']");

export function AudiencesPage({ sb, session, ws, role, navigate, id }: ViewProps) {
  const view: AudienceView = emailsPage(id).view ?? "everyone";
  const [seen, setSeen] = useState<AudienceView>(view);
  const [q, setQ] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState<ListRow | null>(null);
  const [importMenu, setImportMenu] = useState<HTMLElement | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "added", desc: true });
  const [cols, toggleCol] = useColumns();
  const [sheet, setSheet] = useState<{ person: Person | null } | null>(null);
  const [open, setOpen] = useState<Person | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; name: string; rule: Rule } | null>(null);
  // Another view (a click in the column, or Back): start it fresh.
  if (view !== seen) {
    setSeen(view);
    setPicked(new Set());
    setLimit(PAGE);
    setTagIds([]);
    setQ("");
  }
  const term = q.trim();
  const listId = partOf(view, "list:");
  const segId = partOf(view, "seg:");
  const readyPart = partOf(view, "ready:");
  const ready: ReadyKey | null = readyPart && isReady(readyPart) ? readyPart : null;
  const peopleView = !NOT_PEOPLE.has(view);
  const tagKey = tagIds.join(",");
  const total = useQuery(`audience_count:${ws.id}`, async () => must(await sb.rpc("audience_count", { p_ws: ws.id })) as number);
  const lists = useQuery(`lists:${ws.id}`, async () => (must(await sb.rpc("lists_overview", { p_ws: ws.id })) ?? []) as ListRow[]);
  const segments = useQuery(segmentsKey(ws.id), async () => must(await sb.rpc("audience_segments", { p_ws: ws.id })) as SegmentRow[]);
  const tags = useQuery(tagsKey(ws.id), async () => must(await sb.rpc("audience_tags", { p_ws: ws.id })) as TagRow[]);
  const fields = useQuery(fieldsKey(ws.id), async () => must(await sb.rpc("audience_fields", { p_ws: ws.id })) as FieldRow[]);
  const readyCounts = useQuery(`audience_ready:${ws.id}`, async () => must(await sb.rpc("audience_ready_counts", { p_ws: ws.id })) as Record<ReadyKey, number>);
  const stats = useQuery(peopleView ? `audience_stats:${ws.id}:${view}:${tagKey}` : null, async () =>
    must(await sb.rpc("audience_stats", { p_ws: ws.id, p_list: listId, p_segment: segId, p_ready: ready, p_tags: tagIds.length ? tagIds : null })) as AudienceStats,
  );
  const people = useQuery(`audience_people:${ws.id}:${view}:${term}:${tagKey}:${limit}:${sort.key}:${sort.desc}`, async () => {
    if (!peopleView) return [];
    const args = { p_ws: ws.id, p_q: term || null, p_limit: limit, p_list: listId, p_sort: sort.key, p_desc: sort.desc, p_segment: segId, p_tags: tagIds.length ? tagIds : null, p_ready: ready };
    return (must(await sb.rpc("audience_people", args)) ?? []) as Person[];
  });
  const held = useQuery(`contact_imports:${ws.id}`, async () => (must(await sb.from("contact_imports").select("id, list_id, people, created_at").eq("workspace_id", ws.id).order("created_at")) ?? []) as HeldImport[]);
  const list = (lists.data ?? []).find((l) => l.id === listId) ?? null;
  const segment = (segments.data ?? []).find((s) => s.id === segId) ?? null;
  const tagName = (tid: string) => (tags.data ?? []).find((t) => t.id === tid)?.name ?? "";

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  /** People came, went, joined a list or got a tag: every count on the page is read again. */
  const refresh = () => {
    invalidate(`lists:${ws.id}`);
    invalidate(`audience_count:${ws.id}`);
    invalidate(`audience_ready:${ws.id}`);
    invalidate((k) => k.startsWith(`audience_stats:${ws.id}:`) || k.startsWith(`audience_people:${ws.id}:`) || k.startsWith(`audience_person:${ws.id}:`));
    invalidate(segmentsKey(ws.id));
    invalidate(tagsKey(ws.id));
    void people.reload();
    void lists.reload();
  };
  const pick = (v: AudienceView) => navigate("emails", audienceViewId(v));
  /** Click a header: sort by it (words A to Z first, dates and stars most first); click again to turn it around. */
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: DESC_FIRST.has(key) }));
  const saveField = async (p: Person, field: EditField, v: string) => {
    setError("");
    try {
      must(await sb.rpc("audience_person_update", { p_ws: ws.id, p_id: p.id, p_patch: { [field]: v } }));
      void people.reload();
      invalidate(personKey(ws.id, p.id));
    } catch (e) {
      setError(errorText(e));
      throw e;
    }
  };
  const answer = (h: HeldImport, action: "add" | "discard") =>
    run(async () => {
      await postJson(session, "/api/emails/import", { workspaceId: ws.id, importId: h.id, action });
      void held.reload();
      invalidate(`contact_import_log:${ws.id}`);
      refresh();
    });
  /** Makes a list and returns it, or null when the name was left empty. */
  const makeList = async (): Promise<ListRow | null> => {
    const name = (await askText("Name the list", { placeholder: "Workshop waitlist", ok: "Create" }))?.trim();
    if (!name) return null;
    const lid = must(await sb.rpc("list_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
    refresh();
    return { id: lid, name, members: 0 };
  };
  const newList = () =>
    run(async () => {
      const l = await makeList();
      if (l) pick(`list:${l.id}`);
    });
  const importInto = (l: ListRow | null) =>
    run(async () => {
      const to = l ?? (await makeList());
      if (to) setImporting(to);
    });
  /** Import: into the open list, or pick a list (or make one) from a menu under the button. */
  const startImport = (el: HTMLElement) => {
    if (list) return setImporting(list);
    if (!lists.data?.length) return void importInto(null);
    setImportMenu(importMenu ? null : el);
  };
  const rename = (l: ListRow) =>
    run(async () => {
      const name = await askText("Rename the list", { initial: l.name, ok: "Save" });
      if (!name?.trim() || name.trim() === l.name) return;
      must(await sb.rpc("list_save", { p_ws: ws.id, p_id: l.id, p_name: name.trim() }));
      refresh();
    });
  const removeList = (l: ListRow) =>
    run(async () => {
      if (!(await askConfirm(`Delete ${l.name}?`, { body: "The people stay; only the list goes.", ok: "Delete", danger: true }))) return;
      must(await sb.rpc("list_delete", { p_ws: ws.id, p_id: l.id }));
      pick("everyone");
      refresh();
    });
  const addTo = (lid: string) =>
    run(async () => {
      must(await sb.rpc("list_add", { p_ws: ws.id, p_list: lid, p_contacts: [...picked] }));
      setPicked(new Set());
      refresh();
    });
  const tagPicked = (tag: string) =>
    run(async () => {
      must(await sb.rpc("contacts_tag", { p_ws: ws.id, p_contacts: [...picked], p_tag: tag, p_on: true }));
      toast(`Tagged ${peopleWord(picked.size)}`);
      setPicked(new Set());
      refresh();
    });
  const takeOut = () =>
    run(async () => {
      if (!listId) return;
      must(await sb.rpc("list_remove", { p_ws: ws.id, p_list: listId, p_contacts: [...picked] }));
      setPicked(new Set());
      refresh();
    });
  const dropSegment = async (sg: SegmentRow) => {
    if (await deleteSegment(sb, ws.id, sg)) pick("everyone");
  };
  /** The list (if one is open) and the tags picked, saved as a segment that opens at once. */
  const saveAsSegment = () =>
    run(async () => {
      const name = (await askText("Name the segment", { placeholder: "Customers tagged vip", ok: "Save" }))?.trim();
      if (!name) return;
      const listCond = listId ? [{ kind: "list" as const, op: "is" as const, list: listId }] : [];
      const rule: Rule = { groups: [{ match: "all", exclude: false, conds: [...listCond, ...tagIds.map((tag) => ({ kind: "tag" as const, op: "is" as const, tag }))] }] };
      const sid = must(await sb.rpc("audience_segment_save", { p_ws: ws.id, p_id: null, p_name: name, p_rule: rule })) as string;
      invalidate(segmentsKey(ws.id));
      await segments.reload();
      toast("Segment saved");
      pick(`seg:${sid}`);
    });

  const sheets = (
    <>
      {open ? (
        <PersonPanel
          sb={sb}
          ws={ws.id}
          id={open.id}
          name={fullName(open) || open.email}
          onEdit={() => setSheet({ person: open })}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {sheet ? (
        <PersonSheet
          sb={sb}
          session={session}
          ws={ws.id}
          person={sheet.person}
          list={sheet.person ? null : list}
          onClose={() => setSheet(null)}
          onSaved={(msg) => {
            setSheet(null);
            toast(msg);
            refresh();
            void held.reload();
          }}
        />
      ) : null}
      {importing ? (
        <ImportSheet
          session={session}
          sb={sb}
          ws={ws.id}
          list={importing}
          onClose={() => setImporting(null)}
          onDone={() => {
            setImporting(null);
            refresh();
            invalidate(`contact_import_log:${ws.id}`);
            invalidate(`contact_files:${ws.id}`);
            void held.reload();
          }}
        />
      ) : null}
      {editing ? <SegmentEditor sb={sb} ws={ws.id} start={editing} onClose={() => setEditing(null)} onSaved={(sid) => pick(`seg:${sid}`)} /> : null}
      {importMenu ? (
        <Popover anchor={importMenu} onClose={() => setImportMenu(null)} width={240}>
          <div role="menu" aria-label="Import to" className="flex flex-col p-1">
            <span className="px-2 py-1.5 text-[12px] font-medium text-muted">Import to</span>
            {(lists.data ?? []).map((l) => (
              <MenuRow key={l.id} onClick={() => (setImportMenu(null), setImporting(l))}>
                {l.name}
              </MenuRow>
            ))}
            <hr className="mx-1 my-1 border-0 border-t border-line" />
            <MenuRow onClick={() => (setImportMenu(null), void importInto(null))}>
              <Plus size={ICON} /> New list
            </MenuRow>
          </div>
        </Popover>
      ) : null}
    </>
  );

  if (total.error || people.error || lists.error)
    return (
      <ErrorNote
        message={total.error || people.error || lists.error}
        onRetry={() => {
          total.reload();
          people.reload();
          lists.reload();
        }}
      />
    );
  if (total.data === null || !people.data || !lists.data) return <Loading />;

  const listed = lists.data;
  const starting = total.data === 0 && peopleView;
  const viewName = list?.name ?? segment?.name ?? (ready ? READY_LABEL[ready] : "Everyone");
  const addPerson = (
    <Button onClick={() => setSheet({ person: null })}>
      <Plus size={ICON} /> Add person
    </Button>
  );
  const actions = starting ? (
    addPerson
  ) : (
    <>
      <Button variant="ghost" aria-haspopup={list ? undefined : "menu"} onClick={(e) => startImport(e.currentTarget)}>
        <Upload size={ICON} /> Import
      </Button>
      <Button variant="ghost" title={segment ? `Export ${segment.name}` : "Export everyone"} onClick={() => void exportPeople(sb, ws.id, segment)}>
        <Download size={ICON} /> Export
      </Button>
      {addPerson}
    </>
  );

  const heldList =
    role === "owner" && held.data?.length ? (
      <ul aria-label="Imports waiting for an owner" className="flex flex-col gap-2 px-4 pt-3 pb-1">
        {held.data.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-card px-4 py-2.5 shadow-rest">
            <span className="min-w-0 flex-1 text-[13px] break-words text-ink">
              {peopleWord(h.people.length)} for {listed.find((l) => l.id === h.list_id)?.name ?? "a list"}, imported without consent
            </span>
            <span className="flex flex-wrap items-center gap-1">
              <Button size="sm" variant="plain" onClick={() => void answer(h, "discard")}>
                Discard
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void answer(h, "add")}>
                Add them
              </Button>
            </span>
          </li>
        ))}
      </ul>
    ) : null;

  const rail = (
    <AudienceRail
      view={view}
      onPick={pick}
      everyone={total.data}
      lists={listed}
      segments={segments.data ?? []}
      ready={readyCounts.data}
      onNewList={() => void newList()}
      onNewSegment={() => setEditing({ id: null, name: "", rule: emptyRule() })}
    />
  );

  return (
    <Page title="Audiences" flush actions={actions}>
      <div className="flex min-h-full flex-col md:h-full md:flex-row">
        {rail}
        <section aria-label={viewName} className="flex min-w-0 flex-1 flex-col md:min-h-0 md:overflow-y-auto">
          {error ? <ErrorNote message={error} className="mx-4 mt-3" /> : null}
          {view === "blocked" ? <Blocked sb={sb} ws={ws} /> : null}
          {view === "imports" ? <ImportHistory sb={sb} ws={ws.id} /> : null}
          {starting ? (
            <>
              {heldList}
              <FileRuns sb={sb} ws={ws.id} />
              <AudienceStart
                onImport={(el) => startImport(el)}
                onForms={() => navigate("forms")}
                onApps={() => navigate("apps")}
                onAdd={() => setSheet({ person: null })}
              />
            </>
          ) : null}
          {peopleView && !starting ? (
            <PeopleArea
              ws={ws.id}
              sb={sb}
              role={role}
              navigate={navigate}
              list={list}
              segment={segment}
              ready={ready}
              viewName={viewName}
              listed={listed}
              stats={stats.data}
              people={people.data}
              heldList={heldList}
              tags={tags.data ?? []}
              fields={fields.data ?? []}
              tagIds={tagIds}
              setTagIds={(fn) => (setTagIds(fn), setLimit(PAGE))}
              tagName={tagName}
              q={q}
              setQ={(v) => (setQ(v), setLimit(PAGE))}
              cols={cols}
              toggleCol={toggleCol}
              sort={sort}
              sortBy={sortBy}
              picked={picked}
              setPicked={setPicked}
              limit={limit}
              more={() => setLimit((l) => Math.min(l + PAGE, MOST))}
              onOpen={setOpen}
              onImport={() => void importInto(list)}
              onEdit={(sg) => setEditing({ id: sg.id, name: sg.name, rule: sg.rule })}
              onExport={(sg) => void exportPeople(sb, ws.id, sg)}
              onDropSegment={(sg) => void dropSegment(sg)}
              onImportList={(l) => setImporting(l)}
              onRename={(l) => void rename(l)}
              onRemoveList={(l) => void removeList(l)}
              onAddTo={(lid) => void addTo(lid)}
              onTag={(t) => void tagPicked(t)}
              onTakeOut={() => void takeOut()}
              onSaveSegment={() => void saveAsSegment()}
              saveField={saveField}
              onChecked={() => void people.reload()}
            />
          ) : null}
        </section>
      </div>
      {sheets}
    </Page>
  );
}

type AreaProps = {
  ws: string;
  sb: ViewProps["sb"];
  role: ViewProps["role"];
  navigate: ViewProps["navigate"];
  list: ListRow | null;
  segment: SegmentRow | null;
  ready: ReadyKey | null;
  viewName: string;
  listed: ListRow[];
  stats: AudienceStats | null;
  people: Person[];
  heldList: React.ReactNode;
  tags: TagRow[];
  fields: FieldRow[];
  tagIds: string[];
  setTagIds: (fn: (t: string[]) => string[]) => void;
  tagName: (id: string) => string;
  q: string;
  setQ: (v: string) => void;
  cols: Set<ColKey>;
  toggleCol: (k: ColKey) => void;
  sort: { key: SortKey; desc: boolean };
  sortBy: (k: SortKey) => void;
  picked: Set<string>;
  setPicked: React.Dispatch<React.SetStateAction<Set<string>>>;
  limit: number;
  more: () => void;
  onOpen: (p: Person) => void;
  onImport: () => void;
  onEdit: (sg: SegmentRow) => void;
  onExport: (sg: SegmentRow) => void;
  onDropSegment: (sg: SegmentRow) => void;
  onImportList: (l: ListRow) => void;
  onRename: (l: ListRow) => void;
  onRemoveList: (l: ListRow) => void;
  onAddTo: (listId: string) => void;
  onTag: (tagId: string) => void;
  onTakeOut: () => void;
  onSaveSegment: () => void;
  saveField: (p: Person, field: EditField, v: string) => Promise<void>;
  onChecked: () => void;
};

/** The people of a view: its name and menu (a list or segment), its numbers, the toolbar and the table. */
function PeopleArea(a: AreaProps) {
  const { list, segment, people: rows, picked, tagIds, sort } = a;
  const filtered = !!a.q.trim() || tagIds.length > 0;
  const all = rows.length > 0 && rows.every((p) => picked.has(p.id));
  const fieldCols = a.fields.filter((f) => a.cols.has(`${FIELD}${f.key}`));
  const shown: { key: ColKey; label: string }[] = [...OPTIONAL.filter((o) => a.cols.has(o.key)), ...fieldCols.map((f) => ({ key: `${FIELD}${f.key}` as ColKey, label: f.label }))];
  const otherLists = a.listed.filter((l) => l.id !== list?.id);

  const badges = (items: string[] | undefined) => {
    if (!items?.length) return none("None");
    return (
      <span className="flex flex-wrap gap-1">
        {items.map((t) => (
          <Badge key={t}>{t}</Badge>
        ))}
      </span>
    );
  };
  const edit = (p: Person, field: "phone" | "title" | "country", label: string) => <EditCell value={p[field]} field={field} label={label} onSave={(v) => a.saveField(p, field, v)} />;
  const CELLS: Record<string, (p: Person) => React.ReactNode> = {
    status: (p) => (
      <Badge tone={STATUS_TONE[p.status] ?? "gray"} dot>
        {STATUS_LABEL[p.status] ?? p.status}
      </Badge>
    ),
    engagement: (p) => <Stars stars={p.stars} />,
    activity: (p) => <ActivityCounts opened={p.opened ?? 0} forms={p.forms ?? 0} meetings={p.meetings ?? 0} />,
    tags: (p) => badges(p.tags),
    source: (p) => SOURCE_LABEL[p.source] ?? p.source,
    added: (p) => timeAgo(p.created_at),
    check: (p) => <CheckTag check={p.email_check ?? null} reason={p.email_check_reason ?? null} />,
    lists: (p) => badges(p.lists),
    phone: (p) => edit(p, "phone", "Phone"),
    title: (p) => edit(p, "title", "Title"),
    country: (p) => edit(p, "country", "Country"),
    last_email: (p) => (p.last_sent ? timeAgo(p.last_sent) : none("None yet")),
  };
  const fieldCell = (p: Person, key: string) => {
    const text = fieldText(p.fields?.[key]);
    if (!text) return none("Empty");
    return (
      <span title={text} className="block max-w-[240px] truncate">
        {text}
      </span>
    );
  };
  const cell = (p: Person, key: ColKey) => (key.startsWith(FIELD) ? fieldCell(p, key.slice(FIELD.length)) : CELLS[key]?.(p));
  const toggle = (pid: string) =>
    a.setPicked((s) => {
      const x = new Set(s);
      if (x.has(pid)) x.delete(pid);
      else x.add(pid);
      return x;
    });
  const head = (key: SortKey | null, label: string) => {
    if (!key) return <span className="whitespace-nowrap">{label}</span>;
    const on = sort.key === key;
    return (
      <button type="button" onClick={() => a.sortBy(key)} aria-sort={ariaSort(on, sort.desc)} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-ink">
        {label}
        {on ? (
          <span aria-hidden="true" className="text-faint">
            {sort.desc ? "↓" : "↑"}
          </span>
        ) : null}
      </button>
    );
  };

  const listMenu = list
    ? [
        { label: "Import people", run: () => a.onImportList(list) },
        { label: "Rename", run: () => a.onRename(list) },
        { label: "Delete list", run: () => a.onRemoveList(list), danger: true },
      ]
    : [];
  const segMenu = segment
    ? [
        { label: "Edit segment", run: () => a.onEdit(segment) },
        { label: "Export", run: () => a.onExport(segment) },
        { label: "Delete segment", run: () => a.onDropSegment(segment), danger: true },
      ]
    : [];
  const nameLine =
    list || segment ? (
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-1.5">
        <h2 className="min-w-0 text-[13px] font-semibold break-words text-ink">{a.viewName}</h2>
        <span className="flex-1" />
        <MoreMenu label={`More for ${a.viewName}`} items={list ? listMenu : segMenu} />
      </div>
    ) : null;

  const unpickedTags = a.tags.filter((t) => !tagIds.includes(t.id));
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-line py-2 pr-3 pl-4">
      <SearchBox value={a.q} onChange={a.setQ} label="Search people" />
      {tagIds.map((tid) => (
        <span key={tid} className="inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-sm pr-1 pl-2.5 text-[12.5px] font-medium text-ink shadow-[0_0_0_1px_var(--color-brand)]">
          <Hash size={13} />
          <span className="min-w-0 break-words">Tag is {a.tagName(tid)}</span>
          <IconButton label={`Remove Tag is ${a.tagName(tid)}`} onClick={() => a.setTagIds((t) => t.filter((x) => x !== tid))} className="size-5 rounded-sm">
            <X size={11} />
          </IconButton>
        </span>
      ))}
      <FilterMenu tags={unpickedTags} onPick={(tid) => a.setTagIds((t) => [...t, tid])} onManage={() => a.navigate("settings", "tags")} />
      <span className="flex-1" />
      {tagIds.length && !segment ? (
        <Button variant="plain" onClick={a.onSaveSegment}>
          Save as segment
        </Button>
      ) : null}
      <ColumnsMenu on={a.cols} toggle={a.toggleCol} fields={a.fields} onManage={() => a.navigate("settings", "fields")} />
    </div>
  );

  const pickedBar = picked.size ? (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-4 py-2">
      <span className="text-[13px] font-medium text-ink tabular-nums">{n(picked.size)} picked</span>
      {otherLists.length ? (
        <Select<string>
          ariaLabel="Add to a list"
          value=""
          placeholder="Add to a list"
          plainPlaceholder
          onChange={a.onAddTo}
          options={otherLists.map((l) => ({ value: l.id, label: l.name }))}
          menuWidth={220}
          className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
        />
      ) : null}
      {a.tags.length ? (
        <Select<string>
          ariaLabel="Add a tag"
          value=""
          placeholder="Add a tag"
          plainPlaceholder
          onChange={a.onTag}
          options={a.tags.map((t) => ({ value: t.id, label: t.name }))}
          menuWidth={220}
          className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
        />
      ) : null}
      {list ? (
        <Button size="sm" variant="ghost" onClick={a.onTakeOut}>
          Remove from list
        </Button>
      ) : null}
      <span className="flex-1" />
      <Button size="sm" variant="plain" onClick={() => a.setPicked(new Set())}>
        Clear
      </Button>
    </div>
  ) : null;

  const emptyLine = (segment && "No one fits this segment yet.") || (list && "No one on this list yet.") || "No one here yet.";
  const canImport = !segment && !a.ready;
  const nobody = filtered ? (
    <div className="flex flex-1 flex-col justify-center pb-16">
      <Empty
        drawing="nomatch"
        title="No matches"
        action={
          <Button variant="ghost" onClick={() => (a.setQ(""), a.setTagIds(() => []))}>
            <X size={ICON} /> Clear filters
          </Button>
        }
      >
        No one in {a.viewName} fits these filters.
      </Empty>
    </div>
  ) : (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="text-[13px] text-muted">{emptyLine}</p>
      {canImport ? (
        <Button size="sm" variant="ghost" onClick={a.onImport}>
          <Upload size={13} /> Import people
        </Button>
      ) : null}
    </div>
  );

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={all} label="Pick everyone shown" onChange={() => a.setPicked(all ? new Set() : new Set(rows.map((p) => p.id)))} />
            </Th>
            <Th>{head("first", "Person")}</Th>
            {shown.map((c) => (
              <Th key={c.key}>{head(SORTS[c.key] ?? null, c.label)}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const name = fullName(p);
            return (
              <tr key={p.id} data-person={p.email} onClick={(e) => (onControl(e.target) ? undefined : a.onOpen(p))} className="cursor-pointer transition-colors duration-[120ms] hover:bg-paper">
                <Td>
                  <Checkbox on={picked.has(p.id)} label={`Pick ${name || p.email}`} onChange={() => toggle(p.id)} />
                </Td>
                <Td className="py-2 whitespace-normal">
                  <span className="flex min-w-[200px] items-center gap-2.5">
                    <Avatar label={name || p.email} size={24} />
                    <span className="flex min-w-0 flex-col items-start">
                      <button type="button" onClick={() => a.onOpen(p)} className="rounded-sm text-left font-medium break-words text-ink hover:underline">
                        {name || p.email}
                      </button>
                      {name ? <span className="text-[12.5px] wrap-anywhere text-muted">{p.email}</span> : null}
                    </span>
                    {isRoleAddress(p.email) ? <Badge>Shared inbox</Badge> : null}
                  </span>
                </Td>
                {shown.map((c) => (
                  <Td key={c.key} className={QUIET.has(c.key) ? "text-muted" : ""}>
                    {cell(p, c.key)}
                  </Td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {nameLine}
      <NumbersStrip stats={a.stats} />
      {a.heldList}
      {list ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pt-3 pb-1">
          <FillsFrom key={list.id} sb={a.sb} ws={a.ws} list={list} />
          <ListCheckBar key={`check:${list.id}`} sb={a.sb} ws={a.ws} list={list} owner={a.role === "owner"} onChanged={a.onChecked} />
        </div>
      ) : null}
      <FileRuns sb={a.sb} ws={a.ws} />
      {toolbar}
      {pickedBar}
      {rows.length ? table : nobody}
      {rows.length >= a.limit && a.limit < MOST ? (
        <div className="flex justify-center py-3">
          <Button variant="ghost" size="sm" onClick={a.more}>
            Show more
          </Button>
        </div>
      ) : null}
    </>
  );
}
