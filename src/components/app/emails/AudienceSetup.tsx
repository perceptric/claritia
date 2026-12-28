"use client";

// Fields, Tags and Segments (docs/transactional-newsletter-v4-plan.md K9, supabase/migrations/202; placed as in
// docs/redesign-plan.md R2). Fields and Tags are pages in Settings: add, rename and delete custom fields (a field
// people have needs a second confirm with the count); rename, merge and delete tags. Segments sit in Audiences' list
// of views: groups of conditions (all or any inside a group, Leave these out for a group), checked with
// src/lib/emails/segmentSql.ts, a live count as it's built, save, and export.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { checkRule, KINDS, newCond, NO_VALUE, OPS, STATUSES, type Cond, type CondKind, type Group, type Rule } from "@/lib/emails/segmentSql";
import { EXPORT_NOW_MAX, exportCsv, type ExportField, type ExportRow } from "@/lib/emails/exportCsv";
import { FieldName } from "../fieldIcons";
import { Pencil, Plus, Trash, X } from "../../Icons";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { SELECT, Wizard } from "../Wizard";
import { PeoplePicture, PersonPicture } from "../WizardPictures";
import { toast } from "../Toaster";
import { Badge, Button, Checkbox, ErrorNote, errorText, IconButton, Input, invalidate, Loading, must, NumberField, Segmented, Td, Th, useQuery } from "../ui";

type Sb = SupabaseClient;
export type FieldRow = { key: string; label: string; type: string; options: string[] | null; used: number };
export type TagRow = { id: string; name: string; count: number };
export type SegmentRow = { id: string; name: string; rule: Rule; count: number };

export const fieldsKey = (ws: string) => `audience_fields:${ws}`;
export const tagsKey = (ws: string) => `audience_tags:${ws}`;
export const segmentsKey = (ws: string) => `audience_segments:${ws}`;
const n = (x: number) => x.toLocaleString("en-US");
const people = (x: number) => `${n(x)} ${x === 1 ? "contact" : "contacts"}`;
const TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "checkbox", label: "Yes or no" },
  { value: "select", label: "Single select" },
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

/** Downloads a segment's people, or everyone's when `segment` is null; a big one is built by a job and emailed. */
/** Export CSV: a segment's people, a list's (215), or everyone, that fit the search and tags on screen. Small ones
 *  download at once; big ones are emailed. */
export const exportPeople = (sb: Sb, ws: string, segment: { id: string; name: string } | null, list: { id: string; name: string } | null = null, filter: { q: string; tags: string[] } = { q: "", tags: [] }) =>
  run(
    async () => {
      const which = { p_ws: ws, p_topic: null, p_segment: segment?.id ?? null, p_status: "all", p_list: list?.id ?? null, p_q: filter.q || null, p_tags: filter.tags.length ? filter.tags : null };
      const out = must(await sb.rpc("reader_export_rows", { ...which, p_limit: EXPORT_NOW_MAX + 1 })) as { rows: ExportRow[]; fields: ExportField[] };
      if (out.rows.length <= EXPORT_NOW_MAX) return download(exportCsv(out.rows, out.fields), `${segment?.name ?? list?.name ?? "All contacts"}.csv`);
      must(await sb.rpc("reader_export_start", which));
      toast("Export started. We'll email you the link.");
    },
    "",
    [],
  );

/** Asks, then deletes a segment. True when it went. */
export async function deleteSegment(sb: Sb, ws: string, s: { id: string; name: string }) {
  if (!(await askConfirm(`Delete ${s.name}`, { body: "Emails already sent to it stay as they are.", ok: "Delete", danger: true }))) return false;
  let gone = false;
  await run(async () => (must(await sb.rpc("audience_segment_delete", { p_ws: ws, p_id: s.id })), (gone = true)), "Deleted", [segmentsKey(ws)]);
  return gone;
}

/** A settings page's title row: the title and its line, with room for its one button. */
export type Head = (action: React.ReactNode) => React.ReactNode;

/** Settings › Fields: the details kept on each person. */
export function FieldsPage({ sb, ws, head }: { sb: Sb; ws: string; head: Head }) {
  const list = useQuery(fieldsKey(ws), async () => must(await sb.rpc("audience_fields", { p_ws: ws })) as FieldRow[]);
  const [adding, setAdding] = useState(false);
  const keys = [fieldsKey(ws)];
  const rename = async (f: FieldRow) => {
    const name = await askText("Rename field", { initial: f.label, ok: "Save" });
    if (name) await run(async () => must(await sb.rpc("audience_field_save", { p_ws: ws, p_key: f.key, p_label: name, p_type: f.type, p_options: f.options })), "Saved", keys);
  };
  const remove = async (f: FieldRow) => {
    const body = f.used ? `${people(f.used)} have a value. These values are also deleted.` : undefined;
    if (!(await askConfirm(`Delete ${f.label}`, { body, ok: "Delete", danger: true }))) return;
    await run(async () => must(await sb.rpc("audience_field_delete", { p_ws: ws, p_key: f.key, p_count: f.used })), "Deleted", keys);
  };
  const fields = list.data ?? [];
  return (
    <>
      {head(
        <Button onClick={() => setAdding(true)}>
          <Plus size={14} /> New field
        </Button>,
      )}
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
      {!list.loaded ? (
        <Loading />
      ) : fields.length ? (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[560px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th>Field</Th>
                <Th>Type</Th>
                <Th>Contacts</Th>
                <Th>Key</Th>
                <Th className="w-24 pr-4">{""}</Th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.key}>
                  <Td className="whitespace-normal">
                    <span className="font-medium break-words text-ink">{f.label}</span>
                  </Td>
                  <Td>
                    <Badge>{TYPES.find((t) => t.value === f.type)?.label ?? f.type}</Badge>
                  </Td>
                  <Td className="text-muted tabular-nums">{n(f.used)}</Td>
                  <Td>
                    <code className="font-mono text-[12px] text-muted">{f.key}</code>
                  </Td>
                  <Td className="pr-4">
                    <span className="flex justify-end gap-0.5">
                      <IconButton label={`Rename ${f.label}`} onClick={() => void rename(f)}>
                        <Pencil size={14} />
                      </IconButton>
                      <IconButton label={`Delete ${f.label}`} onClick={() => void remove(f)}>
                        <Trash size={14} />
                      </IconButton>
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-muted">No fields yet.</p>
      )}
      {adding ? <NewField sb={sb} ws={ws} onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function NewField({ sb, ws, onClose }: { sb: Sb; ws: string; onClose: () => void }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("text");
  const [options, setOptions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const opts = (text: string) => text.split(",").map((o) => o.trim()).filter(Boolean);
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("audience_field_save", { p_ws: ws, p_key: null, p_label: label, p_type: type, p_options: type === "select" ? opts(options) : null }));
      invalidate(fieldsKey(ws));
      toast("Field added");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      title="New field"
      stage={<PersonPicture name="" lines={[{ label: "Email", value: "" }, { label: label.trim(), value: type === "select" ? (opts(options)[0] ?? "") : "", strong: true }, { label: "", value: "" }]} />}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void add()} busy={busy} disabled={!label.trim()}>
            Add field
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex min-w-0 flex-col gap-1.5">
          <FieldName>Name</FieldName>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Plan" maxLength={60} autoFocus />
        </label>
        <div className="flex min-w-0 flex-col gap-1.5">
          <FieldName>Type</FieldName>
          <Select<string> value={type} options={TYPES} onChange={setType} ariaLabel="Type" className={SELECT} />
        </div>
        {type === "select" ? (
          <label className="flex min-w-0 flex-col gap-1.5">
            <FieldName>Choices</FieldName>
            <Input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Free, Pro, Team" />
          </label>
        ) : null}
        <ErrorNote message={error} />
      </div>
    </Wizard>
  );
}

/** Settings › Tags: the labels put on people. */
export function TagsPage({ sb, ws, head }: { sb: Sb; ws: string; head: Head }) {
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
    if (!other || !(await askConfirm(`Merge ${t.name} into ${other.name}`, { body: `${people(t.count)} will be tagged ${other.name}, and ${t.name} will be deleted.`, ok: "Merge" }))) return;
    await run(async () => must(await sb.rpc("audience_tag_merge", { p_ws: ws, p_from: t.id, p_into: into })), "Merged", keys);
  };
  const remove = async (t: TagRow) => {
    if (!(await askConfirm(`Delete ${t.name}`, { body: t.count ? `${people(t.count)} lose it.` : undefined, ok: "Delete", danger: true }))) return;
    await run(async () => must(await sb.rpc("audience_tag_delete", { p_ws: ws, p_id: t.id })), "Deleted", keys);
  };
  const tags = list.data ?? [];
  return (
    <>
      {head(
        <Button onClick={() => void add()}>
          <Plus size={14} /> New tag
        </Button>,
      )}
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
      {!list.loaded ? (
        <Loading />
      ) : tags.length ? (
        <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
          <table className="w-full min-w-[520px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th>Tag</Th>
                <Th>Contacts</Th>
                <Th className="pr-4">{""}</Th>
              </tr>
            </thead>
            <tbody>
              {tags.map((t) => (
                <tr key={t.id}>
                  <Td className="whitespace-normal">
                    <span className="font-medium break-words text-ink">{t.name}</span>
                  </Td>
                  <Td className="text-muted tabular-nums">{n(t.count)}</Td>
                  <Td className="pr-4">
                    <span className="flex flex-wrap items-center justify-end gap-1">
                      {tags.length > 1 ? (
                        <Select<string> value="" options={tags.filter((x) => x.id !== t.id).map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => void merge(t, v)} placeholder="Merge into" plainPlaceholder ariaLabel={`Merge ${t.name} into`} className="w-[130px]" />
                      ) : null}
                      <IconButton label={`Rename ${t.name}`} onClick={() => void rename(t)}>
                        <Pencil size={14} />
                      </IconButton>
                      <IconButton label={`Delete ${t.name}`} onClick={() => void remove(t)}>
                        <Trash size={14} />
                      </IconButton>
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-muted">No tags yet.</p>
      )}
    </>
  );
}

type Opt = { value: string; label: string };
/** What each condition can pick from. Segments, forms, workflows and API events are for a campaign's rule (211). */
export type Choices = { tags: Opt[]; fields: Opt[]; topics: Opt[]; lists: Opt[]; posts: Opt[]; segments: Opt[]; forms: Opt[]; workflows: Opt[]; events: Opt[] };

export function useChoices(sb: Sb, ws: string): Choices {
  const tags = useQuery(tagsKey(ws), async () => must(await sb.rpc("audience_tags", { p_ws: ws })) as TagRow[]);
  const fields = useQuery(fieldsKey(ws), async () => must(await sb.rpc("audience_fields", { p_ws: ws })) as FieldRow[]);
  const topics = useQuery(`segment_topics:${ws}`, async () => must(await sb.from("topics").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const lists = useQuery(`segment_lists:${ws}`, async () => must(await sb.from("lists").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const posts = useQuery(`segment_posts:${ws}`, async () =>
    must(await sb.from("emails").select("id, subject").eq("workspace_id", ws).eq("kind", "broadcast").neq("status", "draft").order("updated_at", { ascending: false }).limit(POSTS_SHOWN)) as { id: string; subject: string }[],
  );
  const segments = useQuery(segmentsKey(ws), async () => must(await sb.rpc("audience_segments", { p_ws: ws })) as SegmentRow[]);
  const forms = useQuery(`segment_forms:${ws}`, async () => must(await sb.from("forms").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const workflows = useQuery(`segment_workflows:${ws}`, async () => must(await sb.from("workflows").select("id, name").eq("workspace_id", ws).order("name")) as { id: string; name: string }[]);
  const events = useQuery(`segment_events:${ws}`, async () => must(await sb.rpc("api_event_names", { p_ws: ws })) as { name: string }[]);
  return {
    segments: (segments.data ?? []).map((x) => ({ value: x.id, label: x.name })),
    forms: (forms.data ?? []).map((x) => ({ value: x.id, label: x.name })),
    workflows: (workflows.data ?? []).map((x) => ({ value: x.id, label: x.name })),
    events: (events.data ?? []).map((x) => ({ value: x.name, label: x.name })),
    tags: (tags.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    fields: (fields.data ?? []).map((f) => ({ value: f.key, label: f.label })),
    topics: (topics.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    lists: (lists.data ?? []).map((l) => ({ value: l.id, label: l.name })),
    posts: (posts.data ?? []).map((p) => ({ value: p.id, label: p.subject || "Untitled" })),
  };
}

/** Makes or edits a segment. `onSaved` gets its id. */
export function SegmentEditor({ sb, ws, start, onClose, onSaved }: { sb: Sb; ws: string; start: { id: string | null; name: string; rule: Rule }; onClose: () => void; onSaved?: (id: string) => void }) {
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
    await run(async () => {
      const id = must(await sb.rpc("audience_segment_save", { p_ws: ws, p_id: start.id, p_name: name, p_rule: checked.rule })) as string;
      onSaved?.(id);
      onClose();
    }, "Saved", [segmentsKey(ws)]);
    setBusy(false);
  };
  const problem = "error" in checked ? checked.error : "";
  return (
    <Wizard
      title={start.id ? "Edit segment" : "New segment"}
      onClose={onClose}
      size="lg"
      stage={<PeoplePicture title={name} count={preview.data ? people(preview.data.count) : undefined} rows={(preview.data?.rows ?? []).map((r) => ({ name: r.name ?? "", line: r.email }))} />}
      footer={
        <>
          <Button onClick={() => void save()} busy={busy} disabled={!name.trim() || !!problem}>
            Save
          </Button>
          <span className="min-w-0 pl-1 text-[13px] break-words text-ink tabular-nums">{preview.data ? people(preview.data.count) : problem}</span>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Segment name" aria-label="Segment name" className="h-11 px-3.5 text-[14px]" />
        {rule.groups.map((g, gi) => (
          <section key={gi} className="flex min-w-0 flex-col gap-2.5 rounded-xl bg-card p-4 shadow-rest">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Segmented<"all" | "any"> value={g.match} options={[{ value: "all", label: "All of" }, { value: "any", label: "Any of" }]} onChange={(m) => setGroup(gi, { ...g, match: m })} label="Match" size="sm" />
              <span className="flex-1" />
              <Checkbox on={g.exclude} onChange={(x) => setGroup(gi, { ...g, exclude: x })}>
                Exclude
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
          <ul className="flex flex-col gap-1 text-[13px] text-muted @[880px]:hidden">
            {preview.data.rows.map((r) => (
              <li key={r.id} className="break-all">
                {r.name ? `${r.name}, ${r.email}` : r.email}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Wizard>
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
      {pick(STAR_VALUES, c.value, (v) => set({ value: v }), "Engagement rating")}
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
  country: (c, set) => text(c.value, (v) => set({ value: v.toUpperCase() }), "Country code, such as US"),
  list: (c, set, ch) => pick(ch.lists, c.list, (v) => set({ list: v }), "List"),
  segment: (c, set, ch) => pick(ch.segments, c.segment, (v) => set({ segment: v }), "Segment"),
  form: (c, set, ch) => (
    <>
      {pick([{ value: "", label: "Any form" }, ...ch.forms], c.form ?? "", (v) => set({ form: v || undefined }), "Form")}
      {within(c, set)}
    </>
  ),
  meeting: (c, set) => within(c, set),
  workflow: (c, set, ch) => pick(ch.workflows, c.workflow, (v) => set({ workflow: v }), "Workflow"),
  event: (c, set, ch) => (
    <>
      {ch.events.length ? pick(ch.events, c.value, (v) => set({ value: v }), "Event") : text(c.value, (v) => set({ value: v }), "Event name")}
      {within(c, set)}
    </>
  ),
  added: (c, set) => text(c.value, (v) => set({ value: v }), "2026-03-31"),
};

const DEFAULT_DAYS = 30;
/** "in the last N days", or ever when the days are cleared. */
const EVER = [
  { value: "days", label: "in the last" },
  { value: "ever", label: "ever" },
];
function within(c: Raw, set: (p: Raw) => void) {
  const ever = c.days === undefined || c.days === null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-[13px] text-body">
      <Select<string> value={ever ? "ever" : "days"} options={EVER} onChange={(v) => set({ days: v === "ever" ? undefined : DEFAULT_DAYS })} ariaLabel="Time period" className="w-[120px]" />
      {ever ? null : (
        <>
          <NumberField value={Number(c.days) || 1} onChange={(v) => set({ days: v })} min={1} max={DAYS_MAX} label="Days" className="w-[100px]" /> days
        </>
      )}
    </span>
  );
}

/** One condition's parts (no name or remove button): what, how and its values, for a campaign's rule. */
export function CondParts({ cond, choices, onChange }: { cond: Cond; choices: Choices; onChange: (c: Cond) => void }) {
  const raw = cond as unknown as Raw;
  const set = (p: Raw) => onChange({ ...raw, ...p } as unknown as Cond);
  return (
    <>
      <Select<string> value={cond.op} options={OPS[cond.kind]} onChange={(v) => set({ op: v })} ariaLabel="Operator" className="w-[190px]" />
      {PARTS[cond.kind](raw, set, choices)}
    </>
  );
}

function CondRow({ cond, choices, onChange }: { cond: Cond; choices: Choices; onChange: (c: Cond | null) => void }) {
  const raw = cond as unknown as Raw;
  const set = (p: Raw) => onChange({ ...raw, ...p } as unknown as Cond);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="w-[120px] shrink-0 text-[13px] font-medium text-ink">{KINDS.find((k) => k.kind === cond.kind)?.label ?? "Paid plan"}</span>
      <Select<string> value={cond.op} options={OPS[cond.kind]} onChange={(v) => set({ op: v })} ariaLabel="Operator" className="w-[190px]" />
      {PARTS[cond.kind](raw, set, choices)}
      <IconButton label="Remove condition" onClick={() => onChange(null)}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
