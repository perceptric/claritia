"use client";

// Emails › Audiences (docs/redesign-plan.md R2, the demo's Main board): a column of views on the left (Everyone, then
// Lists and Segments with their counts and a + to make one, then Imports and Blocked addresses), and the people of the
// view on the right: a search, "Tag is" filters, Save as segment, the Columns menu and the table. The header has
// Import and Export as icon buttons and one black Add person. An open list keeps its parts: the forms it fills from,
// Check list, Import, Rename and Delete. With no one yet, the first screen asks to import or add someone.

import { useState } from "react";
import { emptyRule, type Rule } from "@/lib/emails/segmentSql";
import { isRoleAddress } from "@/lib/emails/role";
import { Download, Hash, History, Lock, MoreHorizontal, Plus, Upload, Users, X } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Popover } from "../FilterBar";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { FileRuns, FillsFrom, ImportHistory } from "./AudienceParts";
import { deleteSegment, exportPeople, fieldsKey, SegmentEditor, segmentsKey, tagsKey, type FieldRow, type SegmentRow, type TagRow } from "./AudienceSetup";
import { ColumnsMenu, EditCell, OPTIONAL, PersonSheet, SearchBox, useColumns, type ColKey, type EditField, type PersonRow } from "./AudienceTable";
import { Blocked } from "./Blocked";
import { ImportSheet } from "./ImportSheet";
import { CheckTag, ListCheckBar } from "./ListCheck";
import { Avatar, Badge, Button, Checkbox, Empty, ErrorNote, errorText, IconButton, invalidate, Loading, must, Page, postJson, Td, Th, timeAgo, useQuery, type Tone, type ViewProps } from "../ui";

type Person = PersonRow & { lists: string[]; source: string; created_at: string; status: string; last_sent: string | null; email_check?: string | null; email_check_reason?: string | null; tags?: string[]; fields?: Record<string, unknown> };
type SortKey = "first" | "status" | "check" | "from" | "phone" | "title" | "country" | "added" | "last_email";
type ListRow = { id: string; name: string; members: number };
type HeldImport = { id: string; list_id: string; people: { email: string }[]; created_at: string };
/** Everyone, a list (`list:<id>`), a segment (`seg:<id>`), Imports or Blocked addresses. */
type View = "everyone" | "imports" | "blocked" | `list:${string}` | `seg:${string}`;

const STATUS_TONE: Record<string, Tone> = { subscribed: "green", unsubscribed: "gray", bounced: "amber", complained: "red", "no consent": "gray" };
const STATUS_LABEL: Record<string, string> = { subscribed: "Subscribed", unsubscribed: "Unsubscribed", bounced: "Bounced", complained: "Marked as spam", "no consent": "No consent" };
const SOURCE_LABEL: Record<string, string> = { form: "Form", import: "Import", manual: "Added by hand", api: "API", hubspot: "HubSpot", salesforce: "Salesforce", omniscient: "Omniscient" };
/** Which columns sort, and by what. */
const SORTS: Partial<Record<ColKey, SortKey>> = { status: "status", check: "check", source: "from", phone: "phone", title: "title", country: "country", added: "added", last_email: "last_email" };
const PAGE = 50;
const MOST = 200;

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
const FIELD = "f:";
/** The words for the arrow on a sorted header. */
const ariaSort = (on: boolean, desc: boolean) => {
  if (!on) return undefined;
  return desc ? "descending" : "ascending";
};
const VIEW_NAME: Record<string, string> = { everyone: "Everyone", imports: "Imports", blocked: "Blocked addresses" };

export function AudiencesPage({ sb, session, ws, role, navigate }: ViewProps) {
  const [view, setView] = useState<View>("everyone");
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
  const [editing, setEditing] = useState<{ id: string | null; name: string; rule: Rule } | null>(null);
  const term = q.trim();
  const listId = view.startsWith("list:") ? view.slice("list:".length) : null;
  const segId = view.startsWith("seg:") ? view.slice("seg:".length) : null;
  const total = useQuery(`audience_count:${ws.id}`, async () => must(await sb.rpc("audience_count", { p_ws: ws.id })) as number);
  const lists = useQuery(`lists:${ws.id}`, async () => (must(await sb.rpc("lists_overview", { p_ws: ws.id })) ?? []) as ListRow[]);
  const segments = useQuery(segmentsKey(ws.id), async () => must(await sb.rpc("audience_segments", { p_ws: ws.id })) as SegmentRow[]);
  const tags = useQuery(tagsKey(ws.id), async () => must(await sb.rpc("audience_tags", { p_ws: ws.id })) as TagRow[]);
  const fields = useQuery(fieldsKey(ws.id), async () => must(await sb.rpc("audience_fields", { p_ws: ws.id })) as FieldRow[]);
  const people = useQuery(`audience_people:${ws.id}:${view}:${term}:${tagIds.join(",")}:${limit}:${sort.key}:${sort.desc}`, async () =>
    view === "imports" || view === "blocked"
      ? []
      : ((must(await sb.rpc("audience_people", { p_ws: ws.id, p_q: term || null, p_limit: limit, p_list: listId, p_sort: sort.key, p_desc: sort.desc, p_segment: segId, p_tags: tagIds.length ? tagIds : null })) ?? []) as Person[]),
  );
  const held = useQuery(`contact_imports:${ws.id}`, async () => (must(await sb.from("contact_imports").select("id, list_id, people, created_at").eq("workspace_id", ws.id).order("created_at")) ?? []) as HeldImport[]);
  const list = (lists.data ?? []).find((l) => l.id === listId) ?? null;
  const segment = (segments.data ?? []).find((s) => s.id === segId) ?? null;
  const tagName = (id: string) => (tags.data ?? []).find((t) => t.id === id)?.name ?? "";

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const refresh = () => {
    invalidate(`lists:${ws.id}`);
    invalidate(`audience_count:${ws.id}`);
    invalidate(segmentsKey(ws.id));
    invalidate(tagsKey(ws.id));
    void people.reload();
    void lists.reload();
  };
  const pick = (v: View) => {
    setView(v);
    setPicked(new Set());
    setLimit(PAGE);
    setTagIds([]);
    setQ("");
  };
  /** Click a header: sort by it (words A to Z first, dates newest first); click again to turn it around. */
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "added" || key === "last_email" }));
  const saveField = async (p: Person, field: EditField, v: string) => {
    setError("");
    try {
      must(await sb.rpc("audience_person_update", { p_ws: ws.id, p_id: p.id, p_patch: { [field]: v } }));
      void people.reload();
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
    const id = must(await sb.rpc("list_save", { p_ws: ws.id, p_id: null, p_name: name })) as string;
    refresh();
    return { id, name, members: 0 };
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
  const addTo = (id: string) =>
    run(async () => {
      must(await sb.rpc("list_add", { p_ws: ws.id, p_list: id, p_contacts: [...picked] }));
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
      const rule: Rule = { groups: [{ match: "all", exclude: false, conds: [...(listId ? [{ kind: "list" as const, op: "is" as const, list: listId }] : []), ...tagIds.map((tag) => ({ kind: "tag" as const, op: "is" as const, tag }))] }] };
      const id = must(await sb.rpc("audience_segment_save", { p_ws: ws.id, p_id: null, p_name: name, p_rule: rule })) as string;
      invalidate(segmentsKey(ws.id));
      await segments.reload();
      toast("Segment saved");
      pick(`seg:${id}`);
    });

  const sheets = (
    <>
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
          onDone={() => (setImporting(null), refresh(), invalidate(`contact_import_log:${ws.id}`), invalidate(`contact_files:${ws.id}`), void held.reload())}
        />
      ) : null}
      {editing ? <SegmentEditor sb={sb} ws={ws.id} start={editing} onClose={() => setEditing(null)} onSaved={(id) => pick(`seg:${id}`)} /> : null}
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

  // The first screen: no one yet and no lists.
  if (!total.data && !lists.data.length)
    return (
      <Page title="Audiences">
        <ErrorNote message={error} />
        <ToolIntro
          drawing="audience"
          mini="target"
          title="Add your first people"
          lead="Import a list, or add someone by hand."
          action={
            <>
              <Button onClick={() => void importInto(null)}>
                <Upload size={14} /> Import people
              </Button>
              <Button variant="ghost" onClick={() => setSheet({ person: null })}>
                <Plus size={14} /> Add person
              </Button>
            </>
          }
        />
        {sheets}
      </Page>
    );

  const listed = lists.data;
  const segs = segments.data ?? [];
  const viewName = list?.name ?? segment?.name ?? VIEW_NAME[view] ?? "";
  const viewCount = list?.members ?? segment?.count ?? (view === "everyone" ? total.data : null);
  const filtered = !!term || tagIds.length > 0;
  const rows = people.data;
  const all = rows.length > 0 && rows.every((p) => picked.has(p.id));
  const fieldCols = (fields.data ?? []).filter((f) => cols.has(`f:${f.key}`));
  const shown: { key: ColKey; label: string }[] = [
    ...OPTIONAL.filter((o) => cols.has(o.key)),
    ...fieldCols.map((f) => ({ key: `f:${f.key}` as ColKey, label: f.label })),
  ];
  const badges = (items: string[] | undefined) =>
    items?.length ? (
      <span className="flex flex-wrap gap-1">
        {items.map((t) => (
          <Badge key={t}>{t}</Badge>
        ))}
      </span>
    ) : (
      none("None")
    );
  const edit = (p: Person, field: "phone" | "title" | "country", label: string) => <EditCell value={p[field]} field={field} label={label} onSave={(v) => saveField(p, field, v)} />;
  const CELLS: Record<string, (p: Person) => React.ReactNode> = {
    status: (p) => (
      <Badge tone={STATUS_TONE[p.status] ?? "gray"} dot>
        {STATUS_LABEL[p.status] ?? p.status}
      </Badge>
    ),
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
  const toggle = (id: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });
  const head = (key: SortKey | null, label: string) =>
    key ? (
      <button type="button" onClick={() => sortBy(key)} aria-sort={ariaSort(sort.key === key, sort.desc)} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-ink">
        {label}
        {sort.key === key ? (
          <span aria-hidden="true" className="text-faint">
            {sort.desc ? "↓" : "↑"}
          </span>
        ) : null}
      </button>
    ) : (
      <span className="whitespace-nowrap">{label}</span>
    );

  const railRow = (v: View, label: string, count: number | null, icon?: React.ReactNode) => (
    <button
      key={v}
      type="button"
      aria-current={view === v ? "page" : undefined}
      onClick={() => pick(v)}
      className={`flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors duration-[120ms] ${view === v ? "bg-hover font-semibold text-ink" : "text-body hover:bg-hover hover:text-ink"}`}
    >
      {icon ? <span className="flex shrink-0 text-muted">{icon}</span> : null}
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {count != null ? <span className="shrink-0 text-[12.5px] font-normal text-faint tabular-nums">{n(count)}</span> : null}
    </button>
  );
  const railGroup = (label: string, add: () => void) => (
    <div className="flex items-center px-2 pt-3 pb-1">
      <span className="flex-1 text-[12px] font-medium text-muted">{label}</span>
      <IconButton label={`New ${label === "Lists" ? "list" : "segment"}`} onClick={add} className="size-6 rounded-sm">
        <Plus size={14} />
      </IconButton>
    </div>
  );

  const more =
    list || segment ? (
      <MoreMenu
        label={`More for ${viewName}`}
        items={
          list
            ? [
                { label: "Import people", run: () => setImporting(list) },
                { label: "Rename", run: () => void rename(list) },
                { label: "Delete list", run: () => void removeList(list), danger: true },
              ]
            : [
                { label: "Edit segment", run: () => setEditing({ id: segment!.id, name: segment!.name, rule: segment!.rule }) },
                { label: "Export", run: () => void exportPeople(sb, ws.id, segment) },
                { label: "Delete segment", run: () => void dropSegment(segment!), danger: true },
              ]
        }
      />
    ) : null;

  const unpickedTags = (tags.data ?? []).filter((t) => !tagIds.includes(t.id));
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-line py-2 pr-3 pl-4">
      <SearchBox value={q} onChange={(v) => (setQ(v), setLimit(PAGE))} label="Search people" />
      {tagIds.map((id) => (
        <span key={id} className="inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-sm pr-1 pl-2.5 text-[12.5px] font-medium text-ink shadow-[0_0_0_1px_var(--color-brand)]">
          <Hash size={13} />
          <span className="min-w-0 break-words">Tag is {tagName(id)}</span>
          <IconButton label={`Remove Tag is ${tagName(id)}`} onClick={() => setTagIds((t) => t.filter((x) => x !== id))} className="size-5 rounded-sm">
            <X size={11} />
          </IconButton>
        </span>
      ))}
      <FilterMenu tags={unpickedTags} onPick={(id) => (setTagIds((t) => [...t, id]), setLimit(PAGE))} onManage={() => navigate("settings", "tags")} />
      <span className="flex-1" />
      {tagIds.length && !segId ? (
        <Button variant="plain" onClick={() => void saveAsSegment()}>
          Save as segment
        </Button>
      ) : null}
      <ColumnsMenu on={cols} toggle={toggleCol} fields={fields.data ?? []} onManage={() => navigate("settings", "fields")} />
    </div>
  );

  const pickedBar = picked.size ? (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-4 py-2">
      <span className="text-[13px] font-medium text-ink tabular-nums">{n(picked.size)} picked</span>
      {listed.filter((l) => l.id !== listId).length ? (
        <Select<string>
          ariaLabel="Add to a list"
          value=""
          placeholder="Add to a list"
          plainPlaceholder
          onChange={(id) => void addTo(id)}
          options={listed.filter((l) => l.id !== listId).map((l) => ({ value: l.id, label: l.name }))}
          menuWidth={220}
          className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
        />
      ) : null}
      {tags.data?.length ? (
        <Select<string>
          ariaLabel="Add a tag"
          value=""
          placeholder="Add a tag"
          plainPlaceholder
          onChange={(id) => void tagPicked(id)}
          options={tags.data.map((t) => ({ value: t.id, label: t.name }))}
          menuWidth={220}
          className="h-7 rounded-sm bg-card px-3 text-[12.5px] font-medium text-ink shadow-chip"
        />
      ) : null}
      {listId ? (
        <Button size="sm" variant="ghost" onClick={() => void takeOut()}>
          Remove from list
        </Button>
      ) : null}
      <span className="flex-1" />
      <Button size="sm" variant="plain" onClick={() => setPicked(new Set())}>
        Clear
      </Button>
    </div>
  ) : null;

  const emptyLine = (segment && "No one fits this segment yet.") || (list && "No one on this list yet.") || "No people yet.";
  const nobody = filtered ? (
    <div className="flex flex-1 flex-col justify-center pb-16">
      <Empty
      drawing="nomatch"
      title="No matches"
      action={
        <Button variant="ghost" onClick={() => (setQ(""), setTagIds([]))}>
          <X size={14} /> Clear filters
        </Button>
      }
    >
        No one in {viewName} fits these filters.
      </Empty>
    </div>
  ) : (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="text-[13px] text-muted">{emptyLine}</p>
      {segment ? null : (
        <Button size="sm" variant="ghost" onClick={() => void importInto(list)}>
          <Upload size={13} /> Import people
        </Button>
      )}
    </div>
  );

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={all} label="Pick everyone shown" onChange={() => setPicked(all ? new Set() : new Set(rows.map((p) => p.id)))} />
            </Th>
            <Th>{head("first", "Name")}</Th>
            {shown.map((c) => (
              <Th key={c.key}>{head(SORTS[c.key] ?? null, c.label)}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const name = fullName(p);
            return (
              <tr key={p.id} data-person={p.email} className="transition-colors duration-[120ms] hover:bg-paper">
                <Td>
                  <Checkbox on={picked.has(p.id)} label={`Pick ${name || p.email}`} onChange={() => toggle(p.id)} />
                </Td>
                <Td className="py-2 whitespace-normal">
                  <span className="flex min-w-[200px] items-center gap-2.5">
                    <Avatar label={name || p.email} size={24} />
                    <span className="flex min-w-0 flex-col items-start">
                      <button type="button" onClick={() => setSheet({ person: p })} className="rounded-sm text-left font-medium break-words text-ink hover:underline">
                        {name || p.email}
                      </button>
                      {name ? <span className="text-[12.5px] wrap-anywhere text-muted">{p.email}</span> : null}
                    </span>
                    {isRoleAddress(p.email) ? <Badge>Shared inbox</Badge> : null}
                  </span>
                </Td>
                {shown.map((c) => (
                  <Td key={c.key} className={c.key === "added" || c.key === "last_email" || c.key === "source" ? "text-muted" : ""}>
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
    <Page
      title="Audiences"
      count={n(total.data)}
      flush
      actions={
        <>
          <IconButton label="Import" aria-haspopup={list ? undefined : "menu"} className="rounded-sm" onClick={(e) => (list ? setImporting(list) : setImportMenu(importMenu ? null : e.currentTarget))}>
            <Upload size={16} />
          </IconButton>
          <IconButton label={segment ? `Export ${segment.name}` : "Export everyone"} className="rounded-sm" onClick={() => void exportPeople(sb, ws.id, segment)}>
            <Download size={16} />
          </IconButton>
          <Button onClick={() => setSheet({ person: null })}>
            <Plus size={14} /> Add person
          </Button>
        </>
      }
    >
      <div className="flex min-h-full flex-col md:flex-row">
        <nav aria-label="Views" className="flex shrink-0 flex-col gap-px border-b border-line p-2 md:w-[232px] md:border-r md:border-b-0">
          {railRow("everyone", "Everyone", total.data, <Users size={15} />)}
          {railGroup("Lists", () => void newList())}
          {listed.map((l) => railRow(`list:${l.id}`, l.name, l.members))}
          {railGroup("Segments", () => setEditing({ id: null, name: "", rule: emptyRule() }))}
          {segs.map((s) => railRow(`seg:${s.id}`, s.name, s.count))}
          <hr className="mx-2 my-2 border-0 border-t border-line" />
          {railRow("imports", "Imports", null, <History size={15} />)}
          {railRow("blocked", "Blocked addresses", null, <Lock size={15} />)}
        </nav>
        <section aria-label={viewName} className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 px-4 pt-2">
            <h2 className="text-[13px] font-semibold break-words text-ink">{viewName}</h2>
            {viewCount != null ? <span className="text-[13px] text-faint tabular-nums">{peopleWord(viewCount)}</span> : null}
            <span className="flex-1" />
            {more}
          </div>
          {error ? <ErrorNote message={error} className="mx-4 mb-2" /> : null}
          {view === "blocked" ? <Blocked sb={sb} ws={ws} /> : null}
          {view === "imports" ? <ImportHistory sb={sb} ws={ws.id} /> : null}
          {view === "blocked" || view === "imports" ? null : (
            <>
              {role === "owner" && held.data?.length ? (
                <ul aria-label="Imports waiting for an owner" className="flex flex-col gap-2 px-4 pb-2">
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
              ) : null}
              {list ? (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pb-2">
                  <FillsFrom key={list.id} sb={sb} ws={ws.id} list={list} />
                  <ListCheckBar key={`check:${list.id}`} sb={sb} ws={ws.id} list={list} owner={role === "owner"} onChanged={() => void people.reload()} />
                </div>
              ) : null}
              <FileRuns sb={sb} ws={ws.id} />
              {toolbar}
              {pickedBar}
              {rows.length ? table : nobody}
              {rows.length >= limit && limit < MOST ? (
                <div className="flex justify-center py-3">
                  <Button variant="ghost" size="sm" onClick={() => setLimit((l) => Math.min(l + PAGE, MOST))}>
                    Show more
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>
      {importMenu ? (
        <Popover anchor={importMenu} onClose={() => setImportMenu(null)} width={240}>
          <div role="menu" aria-label="Import to" className="flex flex-col p-1">
            <span className="px-2 py-1.5 text-[12px] font-medium text-muted">Import to</span>
            {listed.map((l) => (
              <MenuRow key={l.id} onClick={() => (setImportMenu(null), setImporting(l))}>
                {l.name}
              </MenuRow>
            ))}
            {listed.length ? <hr className="mx-1 my-1 border-0 border-t border-line" /> : null}
            <MenuRow onClick={() => (setImportMenu(null), void importInto(null))}>
              <Plus size={14} /> New list
            </MenuRow>
          </div>
        </Popover>
      ) : null}
      {sheets}
    </Page>
  );
}

function MenuRow({ children, onClick, danger = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] break-words hover:bg-hover ${danger ? "text-rose" : "text-ink"}`}>
      {children}
    </button>
  );
}

/** The … button beside an open list or segment. */
function MoreMenu({ label, items }: { label: string; items: { label: string; run: () => void; danger?: boolean }[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton label={label} aria-haspopup="menu" aria-expanded={!!anchor} className="rounded-sm" onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <MoreHorizontal size={16} />
      </IconButton>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={200}>
          <div role="menu" aria-label={label} className="flex flex-col p-1">
            {items.map((it) => (
              <MenuRow key={it.label} danger={it.danger} onClick={() => (setAnchor(null), it.run())}>
                {it.label}
              </MenuRow>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/** + Filter: pick a tag for "Tag is"; Manage tags opens Settings › Tags. */
function FilterMenu({ tags, onPick, onManage }: { tags: TagRow[]; onPick: (id: string) => void; onManage: () => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="press inline-flex h-7 items-center gap-1.5 rounded-sm border border-dashed border-line-strong px-2.5 text-[12.5px] font-medium text-body transition-colors duration-[120ms] hover:bg-hover hover:text-ink"
      >
        <Plus size={13} /> Filter
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={240}>
          <div role="menu" aria-label="Filter" className="flex flex-col p-1">
            <span className="px-2 py-1.5 text-[12px] font-medium text-muted">Tag is</span>
            {tags.map((t) => (
              <MenuRow key={t.id} onClick={() => (setAnchor(null), onPick(t.id))}>
                <Hash size={13} />
                <span className="min-w-0 flex-1 break-words">{t.name}</span>
                <span className="text-[12px] text-faint tabular-nums">{n(t.count)}</span>
              </MenuRow>
            ))}
            {!tags.length ? <span className="px-2 py-1.5 text-[13px] text-muted">No tags yet</span> : null}
            <hr className="mx-1 my-1 border-0 border-t border-line" />
            <MenuRow onClick={() => (setAnchor(null), onManage())}>Manage tags</MenuRow>
          </div>
        </Popover>
      ) : null}
    </>
  );
}
