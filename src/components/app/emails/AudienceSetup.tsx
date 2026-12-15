"use client";

// Audiences › Fields, Tags and Segments (docs/transactional-newsletter-v4-plan.md K9, supabase/migrations/202). Fields:
// add, rename and delete custom fields (a field people have needs a second confirm with the count). Tags: rename,
// merge and delete. Segments: groups of conditions (all or any inside a group, Leave these out for a group), checked
// with src/lib/emails/segmentSql.ts, a live count as it's built, save, and export.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { checkRule, emptyRule, KINDS, newCond, NO_VALUE, OPS, STATUSES, type Cond, type CondKind, type Group, type Rule } from "@/lib/emails/segmentSql";
import { EXPORT_NOW_MAX, exportCsv, type ExportField, type ExportRow } from "@/lib/emails/exportCsv";
import { Download, Funnel, Hash, Pencil, Plus, Trash, X } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Button, Checkbox, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, NumberField, Segmented, useQuery } from "../ui";

type Sb = SupabaseClient;
type FieldRow = { key: string; label: string; type: string; options: string[] | null; used: number };
type TagRow = { id: string; name: string; count: number };
type SegmentRow = { id: string; name: string; rule: Rule; count: number };
type Pick = "fields" | "tags" | "segments";

const fieldsKey = (ws: string) => `audience_fields:${ws}`;
const tagsKey = (ws: string) => `audience_tags:${ws}`;
const segmentsKey = (ws: string) => `audience_segments:${ws}`;
const n = (x: number) => x.toLocaleString("en-US");
const people = (x: number) => `${n(x)} ${x === 1 ? "person" : "people"}`;
const TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "checkbox", label: "Yes or no" },
  { value: "select", label: "Pick one" },
];
const PREVIEW_ROWS = 5;
const DAYS_MAX = 365;
const POSTS_SHOWN = 100;

/** The list with item i swapped for x, or taken out when x is null. */
const replaceAt = <T,>(list: T[], i: number, x: T | null): T[] => [...list.slice(0, i), ...(x ? [x] : []), ...list.slice(i + 1)];
const STAR_VALUES = ["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: `${v} stars` }));
const SOURCES = ["embed", "archive", "import", "api", "manual", "referral", "recommendation", "post"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }));

/** Runs one change and reports it. */
async function run(what: () => Promise<unknown>, done: string, keys: string[]) {
  try {
    await what();
    keys.forEach((k) => invalidate(k));
    if (done) toast(done);
  } catch (e) {
    toast({ text: errorText(e), tone: "error" });
  }
}

const download = (csv: string, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

/** The three buttons in the Audiences header and their sheets. */
export function AudienceSetup({ sb, ws }: { sb: Sb; ws: string }) {
  const [open, setOpen] = useState<Pick | null>(null);
  const SHEETS: Record<Pick, React.ReactNode> = {
    fields: <FieldsSheet sb={sb} ws={ws} onClose={() => setOpen(null)} />,
    tags: <TagsSheet sb={sb} ws={ws} onClose={() => setOpen(null)} />,
    segments: <SegmentsSheet sb={sb} ws={ws} onClose={() => setOpen(null)} />,
  };
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen("fields")}>
        <Pencil size={14} /> Fields
      </Button>
      <Button variant="ghost" onClick={() => setOpen("tags")}>
        <Hash size={14} /> Tags
      </Button>
      <Button variant="ghost" onClick={() => setOpen("segments")}>
        <Funnel size={14} /> Segments
      </Button>
      {open ? SHEETS[open] : null}
    </>
  );
}

function FieldsSheet({ sb, ws, onClose }: { sb: Sb; ws: string; onClose: () => void }) {
  const list = useQuery(fieldsKey(ws), async () => must(await sb.rpc("audience_fields", { p_ws: ws })) as FieldRow[]);
  const [label, setLabel] = useState("");
  const [type, setType] = useState("text");
  const [options, setOptions] = useState("");
  const keys = [fieldsKey(ws)];
  const opts = (text: string) => text.split(",").map((o) => o.trim()).filter(Boolean);
  const add = () =>
    run(async () => (must(await sb.rpc("audience_field_save", { p_ws: ws, p_key: null, p_label: label, p_type: type, p_options: type === "select" ? opts(options) : null })), setLabel(""), setOptions("")), "Field added", keys);
  const rename = async (f: FieldRow) => {
    const name = await askText("Rename field", { initial: f.label, ok: "Save" });
    if (name) await run(async () => must(await sb.rpc("audience_field_save", { p_ws: ws, p_key: f.key, p_label: name, p_type: f.type, p_options: f.options })), "Saved", keys);
  };
  const remove = async (f: FieldRow) => {
    const body = f.used ? `${people(f.used)} have it. Their values go too.` : undefined;
    if (!(await askConfirm(`Delete ${f.label}?`, { body, ok: "Delete", danger: true }))) return;
    await run(async () => must(await sb.rpc("audience_field_delete", { p_ws: ws, p_key: f.key, p_count: f.used })), "Deleted", keys);
  };
  return (
    <Sheet title="Fields" onClose={onClose}>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Field name" aria-label="Field name" className="min-w-0 flex-1 basis-[160px]" />
          <Select<string> value={type} options={TYPES} onChange={setType} ariaLabel="Type" className="w-[130px]" />
          <Button size="sm" onClick={() => void add()} disabled={!label.trim()}>
            <Plus size={14} /> Add
          </Button>
        </div>
        {type === "select" ? <Input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Choices, with commas between" aria-label="Choices" /> : null}
        {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
        {!list.loaded ? <Loading /> : null}
        <ul className="flex flex-col">
          {(list.data ?? []).map((f) => (
            <li key={f.key} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line py-2.5 first:border-t-0">
              <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{f.label}</span>
              <span className="text-[12.5px] text-muted">{TYPES.find((t) => t.value === f.type)?.label ?? f.type}</span>
              <span className="text-[12.5px] text-muted tabular-nums">{people(f.used)}</span>
              <IconButton label={`Rename ${f.label}`} onClick={() => void rename(f)}>
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Delete ${f.label}`} onClick={() => void remove(f)}>
                <Trash size={14} />
              </IconButton>
            </li>
          ))}
        </ul>
        {list.loaded && !list.data?.length ? <p className="text-[13px] text-muted">No fields yet.</p> : null}
      </div>
    </Sheet>
  );
}

function TagsSheet({ sb, ws, onClose }: { sb: Sb; ws: string; onClose: () => void }) {
  const list = useQuery(tagsKey(ws), async () => must(await sb.rpc("audience_tags", { p_ws: ws })) as TagRow[]);
  const keys = [tagsKey(ws), segmentsKey(ws)];
  const add = async () => {
    const name = await askText("New tag", { placeholder: "Tag name", ok: "Add" });
    if (name) await run(async () => must(await sb.rpc("audience_tag_save", { p_ws: ws, p_id: null, p_name: name })), "Tag added", keys);
  };
  const rename = async (t: TagRow) => {
    const name = await askText("Rename tag", { initial: t.name, ok: "Save" });
    if (name) await run(async () => must(await sb.rpc("audience_tag_save", { p_ws: ws, p_id: t.id, p_name: name })), "Saved", keys);
  };
  const merge = async (t: TagRow, into: string) => {
    const other = list.data?.find((x) => x.id === into);
    if (!other || !(await askConfirm(`Merge ${t.name} into ${other.name}?`, { body: `${people(t.count)} get ${other.name}, and ${t.name} is deleted.`, ok: "Merge" }))) return;
    await run(async () => must(await sb.rpc("audience_tag_merge", { p_ws: ws, p_from: t.id, p_into: into })), "Merged", keys);
  };
  const remove = async (t: TagRow) => {
    if (!(await askConfirm(`Delete ${t.name}?`, { body: t.count ? `${people(t.count)} lose it.` : undefined, ok: "Delete", danger: true }))) return;
    await run(async () => must(await sb.rpc("audience_tag_delete", { p_ws: ws, p_id: t.id })), "Deleted", keys);
  };
  const tags = list.data ?? [];
  return (
    <Sheet
      title="Tags"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => void add()}>
            <Plus size={14} /> New tag
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-5">
        {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
        {!list.loaded ? <Loading /> : null}
        <ul className="flex flex-col">
          {tags.map((t) => (
            <li key={t.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line py-2.5 first:border-t-0">
              <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{t.name}</span>
              <span className="text-[12.5px] text-muted tabular-nums">{people(t.count)}</span>
              {tags.length > 1 ? (
                <Select<string> value="" options={tags.filter((x) => x.id !== t.id).map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => void merge(t, v)} placeholder="Merge into" plainPlaceholder ariaLabel={`Merge ${t.name} into`} className="w-[130px]" />
              ) : null}
              <IconButton label={`Rename ${t.name}`} onClick={() => void rename(t)}>
                <Pencil size={14} />
              </IconButton>
              <IconButton label={`Delete ${t.name}`} onClick={() => void remove(t)}>
                <Trash size={14} />
              </IconButton>
            </li>
          ))}
        </ul>
        {list.loaded && !tags.length ? <p className="text-[13px] text-muted">No tags yet.</p> : null}
      </div>
    </Sheet>
  );
}

function SegmentsSheet({ sb, ws, onClose }: { sb: Sb; ws: string; onClose: () => void }) {
  const list = useQuery(segmentsKey(ws), async () => must(await sb.rpc("audience_segments", { p_ws: ws })) as SegmentRow[]);
  const [editing, setEditing] = useState<{ id: string | null; name: string; rule: Rule } | null>(null);
  const keys = [segmentsKey(ws)];
  const remove = async (s: SegmentRow) => {
    if (!(await askConfirm(`Delete ${s.name}?`, { body: "Posts already sent to it stay as they are.", ok: "Delete", danger: true }))) return;
    await run(async () => must(await sb.rpc("audience_segment_delete", { p_ws: ws, p_id: s.id })), "Deleted", keys);
  };
  const exportOne = (s: SegmentRow) =>
    run(
      async () => {
        const out = must(await sb.rpc("reader_export_rows", { p_ws: ws, p_topic: null, p_segment: s.id, p_status: "all", p_limit: EXPORT_NOW_MAX + 1 })) as { rows: ExportRow[]; fields: ExportField[] };
        if (out.rows.length <= EXPORT_NOW_MAX) return download(exportCsv(out.rows, out.fields), `${s.name}.csv`);
        must(await sb.rpc("reader_export_start", { p_ws: ws, p_topic: null, p_segment: s.id, p_status: "all" }));
        toast("Export started. We'll email you the link.");
      },
      "",
      [],
    );
  if (editing) return <SegmentEditor sb={sb} ws={ws} start={editing} onClose={() => setEditing(null)} />;
  const segs = list.data ?? [];
  return (
    <Sheet
      title="Segments"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => setEditing({ id: null, name: "", rule: emptyRule() })}>
            <Plus size={14} /> New segment
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-5">
        {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
        {!list.loaded ? <Loading /> : null}
        <ul className="flex flex-col">
          {segs.map((s) => (
            <li key={s.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line py-2.5 first:border-t-0">
              <button type="button" onClick={() => setEditing({ id: s.id, name: s.name, rule: s.rule })} className="min-w-0 flex-1 rounded-sm text-left text-[13.5px] break-words text-ink hover:underline">
                {s.name}
              </button>
              <span className="text-[12.5px] text-muted tabular-nums">{people(s.count)}</span>
              <IconButton label={`Export ${s.name}`} onClick={() => void exportOne(s)}>
                <Download size={14} />
              </IconButton>
              <IconButton label={`Delete ${s.name}`} onClick={() => void remove(s)}>
                <Trash size={14} />
              </IconButton>
            </li>
          ))}
        </ul>
        {list.loaded && !segs.length ? <p className="text-[13px] text-muted">No segments yet.</p> : null}
      </div>
    </Sheet>
  );
}

type Choices = { tags: { value: string; label: string }[]; fields: { value: string; label: string }[]; topics: { value: string; label: string }[]; lists: { value: string; label: string }[]; posts: { value: string; label: string }[] };

function useChoices(sb: Sb, ws: string): Choices {
  const tags = useQuery(tagsKey(ws), async () => must(await sb.rpc("audience_tags", { p_ws: ws })) as TagRow[]);
  const fields = useQuery(fieldsKey(ws), async () => must(await sb.rpc("audience_fields", { p_ws: ws })) as FieldRow[]);
  const topics = useQuery(`segment_topics:${ws}`, async () => must(await sb.from("topics").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const lists = useQuery(`segment_lists:${ws}`, async () => must(await sb.from("lists").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const posts = useQuery(`segment_posts:${ws}`, async () =>
    must(await sb.from("emails").select("id, subject").eq("workspace_id", ws).eq("kind", "broadcast").neq("status", "draft").order("updated_at", { ascending: false }).limit(POSTS_SHOWN)) as { id: string; subject: string }[],
  );
  return {
    tags: (tags.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    fields: (fields.data ?? []).map((f) => ({ value: f.key, label: f.label })),
    topics: (topics.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    lists: (lists.data ?? []).map((l) => ({ value: l.id, label: l.name })),
    posts: (posts.data ?? []).map((p) => ({ value: p.id, label: p.subject || "Untitled" })),
  };
}

function SegmentEditor({ sb, ws, start, onClose }: { sb: Sb; ws: string; start: { id: string | null; name: string; rule: Rule }; onClose: () => void }) {
  const [name, setName] = useState(start.name);
  const [rule, setRule] = useState<Rule>(start.rule);
  const [busy, setBusy] = useState(false);
  const choices = useChoices(sb, ws);
  const checked = checkRule(rule);
  const preview = useQuery(`audience_rule_preview:${ws}:${JSON.stringify(rule)}`, async () =>
    "rule" in checked ? (must(await sb.rpc("audience_rule_preview", { p_ws: ws, p_rule: checked.rule, p_limit: PREVIEW_ROWS })) as { count: number; rows: { id: string; email: string; name: string | null }[] }) : null,
  );
  const ids = { tag: choices.tags[0]?.value, field: choices.fields[0]?.value, topic: choices.topics[0]?.value, list: choices.lists[0]?.value, email: choices.posts[0]?.value };
  const setGroup = (gi: number, g: Group | null) => setRule({ groups: replaceAt(rule.groups, gi, g) });
  const save = async () => {
    if (!("rule" in checked)) return;
    setBusy(true);
    await run(async () => (must(await sb.rpc("audience_segment_save", { p_ws: ws, p_id: start.id, p_name: name, p_rule: checked.rule })), onClose()), "Saved", [segmentsKey(ws)]);
    setBusy(false);
  };
  const problem = "error" in checked ? checked.error : "";
  return (
    <Sheet
      title={start.id ? "Edit segment" : "New segment"}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 text-[13px] text-ink tabular-nums">{preview.data ? people(preview.data.count) : problem}</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} busy={busy} disabled={!name.trim() || !!problem}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Segment name" aria-label="Segment name" />
        {rule.groups.map((g, gi) => (
          <section key={gi} className="flex min-w-0 flex-col gap-2.5 rounded-xl bg-card p-4 shadow-rest">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Segmented<"all" | "any"> value={g.match} options={[{ value: "all", label: "All of" }, { value: "any", label: "Any of" }]} onChange={(m) => setGroup(gi, { ...g, match: m })} label="Match" size="sm" />
              <span className="flex-1" />
              <Checkbox on={g.exclude} onChange={(x) => setGroup(gi, { ...g, exclude: x })}>
                Leave these out
              </Checkbox>
              {rule.groups.length > 1 ? (
                <IconButton label="Remove group" onClick={() => setGroup(gi, null)}>
                  <X size={14} />
                </IconButton>
              ) : null}
            </div>
            {g.conds.map((c, ci) => (
              <CondRow
                key={ci}
                cond={c}
                choices={choices}
                onChange={(nc) => setGroup(gi, { ...g, conds: replaceAt(g.conds, ci, nc) })}
              />
            ))}
            <Select<CondKind> value={"" as CondKind} options={KINDS.map((k) => ({ value: k.kind, label: k.label }))} onChange={(k) => setGroup(gi, { ...g, conds: [...g.conds, newCond(k, ids)] })} placeholder="Add condition" plainPlaceholder ariaLabel="Add condition" className="w-[170px]" />
          </section>
        ))}
        <Button variant="plain" size="sm" className="self-start" onClick={() => setRule({ groups: [...rule.groups, { match: "all", exclude: false, conds: [] }] })}>
          <Plus size={14} /> Add group
        </Button>
        {preview.data?.rows.length ? (
          <ul className="flex flex-col gap-1 text-[12.5px] text-muted">
            {preview.data.rows.map((r) => (
              <li key={r.id} className="break-all">
                {r.name ? `${r.name}, ${r.email}` : r.email}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Sheet>
  );
}

type Raw = Record<string, unknown>;
type Part = (c: Raw, set: (p: Raw) => void, ch: Choices) => React.ReactNode;

const pick = (options: { value: string; label: string }[], value: unknown, onChange: (v: string) => void, label: string) => (
  <Select<string> value={String(value ?? "")} options={options} onChange={onChange} placeholder={label} ariaLabel={label} className="min-w-0 basis-[150px]" />
);
const text = (value: unknown, onChange: (v: string) => void, label: string) => <Input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="h-9 min-w-0 flex-1 basis-[140px]" />;
const topic: Part = (c, set, ch) => pick(ch.topics, c.topic, (v) => set({ topic: v }), "Topic");

/** Each kind's value parts. */
const PARTS: Record<CondKind, Part> = {
  tag: (c, set, ch) => pick(ch.tags, c.tag, (v) => set({ tag: v }), "Tag"),
  field: (c, set, ch) => (
    <>
      {pick(ch.fields, c.key, (v) => set({ key: v }), "Field")}
      {NO_VALUE.has(String(c.op)) ? null : text(c.value, (v) => set({ value: v }), "Value")}
    </>
  ),
  status: (c, set, ch) => (
    <>
      {topic(c, set, ch)}
      {pick(STATUSES, c.value, (v) => set({ value: v }), "Status")}
    </>
  ),
  stars: (c, set, ch) => (
    <>
      {topic(c, set, ch)}
      {pick(STAR_VALUES, c.value, (v) => set({ value: v }), "Stars")}
    </>
  ),
  joined: (c, set, ch) => (
    <>
      {topic(c, set, ch)}
      {text(c.value, (v) => set({ value: v }), "2026-03-31")}
    </>
  ),
  came_from: (c, set, ch) => (
    <>
      {topic(c, set, ch)}
      {pick(SOURCES, c.value, (v) => set({ value: v }), "Source")}
    </>
  ),
  post: (c, set, ch) => pick(ch.posts, c.email, (v) => set({ email: v }), "Campaign"),
  recent: (c, set) => (
    <span className="flex items-center gap-2 text-[13px] text-body">
      in the last <NumberField value={Number(c.days) || 1} onChange={(v) => set({ days: v })} min={1} max={DAYS_MAX} label="Days" className="w-[100px]" /> days
    </span>
  ),
  paid: topic,
  country: (c, set) => text(c.value, (v) => set({ value: v.toUpperCase() }), "Country, like US"),
  list: (c, set, ch) => pick(ch.lists, c.list, (v) => set({ list: v }), "List"),
};

function CondRow({ cond, choices, onChange }: { cond: Cond; choices: Choices; onChange: (c: Cond | null) => void }) {
  const raw = cond as unknown as Raw;
  const set = (p: Raw) => onChange({ ...raw, ...p } as unknown as Cond);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="w-[120px] shrink-0 text-[13px] font-medium text-ink">{KINDS.find((k) => k.kind === cond.kind)?.label ?? "Paid plan"}</span>
      <Select<string> value={cond.op} options={OPS[cond.kind]} onChange={(v) => set({ op: v })} ariaLabel="How" className="w-[140px]" />
      {PARTS[cond.kind](raw, set, choices)}
      <IconButton label="Remove condition" onClick={() => onChange(null)}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
