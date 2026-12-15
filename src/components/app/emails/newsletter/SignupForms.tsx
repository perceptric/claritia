"use client";

// Grow › Signup forms (docs/transactional-newsletter-v4-plan.md K11, docs/v4-kd.md): a gallery of a newsletter's
// forms in four shapes (Inline, Modal, Slide-in, Sticky bar), each with its words, fields, when it shows, what
// returning subscribers see, what happens after joining (a message, a page or a file to download), spam checks, the
// code to paste and a 90-day report.

import { useRef, useState } from "react";
import { AFTER, defaultSettings, FIELD_KEY, FIELDS_MAX, FILE_MAX_BYTES, formSnippet, RETURNING, SCROLL_MAX, SECONDS_MAX, SHAPES, cleanFormSettings, type AfterJoin, type FormSettings, type FormShape } from "@/lib/newsletters/forms";
import { UserError } from "@/lib/errors";
import { BarChart, Code, Copy, FileText, Pencil, Plus, Trash, Upload, X } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { Sheet } from "../../Sheet";
import { toast } from "../../Toaster";
import { Badge, Button, Checkbox, Empty, ErrorNote, errorText, Field, Input, invalidate, Loading, must, NumberField, Segmented, Stat, Toggle, useQuery } from "../../ui";
import { TEXTAREA } from "../Newsletters";
import { Card, copyText, origin } from "../newsletterParts";
import type { ShellProps } from "./Shell";

type FormRow = { id: string; name: string; shape: FormShape; settings: unknown; file_name: string | null; file_size: number | null; views: number; joins: number };
type Day = { day: string; views: number; joins: number };

const listKey = (t: string) => `newsletter_forms:${t}`;
const PERCENT = 100;
const KB = 1024;
const NAME_MAX = 80;
const NEW_SECONDS = 8;
const NEW_SCROLL = 50;

const rate = (joins: number, views: number) => (views ? `${((joins / views) * PERCENT).toFixed(1)}%` : "–");
const SHAPE_LABEL = Object.fromEntries(SHAPES.map((s) => [s.id, s.label])) as Record<FormShape, string>;

export function SignupForms(props: ShellProps) {
  const { sb, pub } = props;
  const list = useQuery(listKey(pub.topic_id), async () => must(await sb.rpc("newsletter_forms_list", { p_topic: pub.topic_id })) as FormRow[]);
  const [editing, setEditing] = useState<FormRow | null>(null);
  const [report, setReport] = useState<FormRow | null>(null);
  const [busy, setBusy] = useState<FormShape | null>(null);
  const create = async (shape: FormShape) => {
    setBusy(shape);
    try {
      const name = `${SHAPE_LABEL[shape]} form`;
      const settings = defaultSettings(shape, pub.name);
      const id = must(await sb.rpc("newsletter_form_save", { p_topic: pub.topic_id, p_id: null, p_values: { name, shape, settings } })) as string;
      invalidate(listKey(pub.topic_id));
      list.reload();
      setEditing({ id, name, shape, settings, file_name: null, file_size: null, views: 0, joins: 0 });
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(null);
    }
  };
  const archive = async (f: FormRow) => {
    if (!(await askConfirm(`Archive ${f.name}?`, { body: "Sites with its code stop showing it.", ok: "Archive", danger: true }))) return;
    try {
      must(await sb.rpc("newsletter_form_archive", { p_id: f.id }));
      invalidate(listKey(pub.topic_id));
      list.reload();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  return (
    <Card title="Signup forms">
      <div className="flex flex-wrap gap-2">
        {SHAPES.map((s) => (
          <Button key={s.id} variant="ghost" size="sm" busy={busy === s.id} onClick={() => void create(s.id)}>
            <Plus size={13} /> {s.label}
          </Button>
        ))}
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : null}
      {!list.data && !list.error ? <Loading /> : null}
      {list.data?.length === 0 ? <p className="text-[13px] text-muted">No forms yet.</p> : null}
      {list.data?.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.data.map((f) => (
            <FormTile key={f.id} f={f} onEdit={() => setEditing(f)} onReport={() => setReport(f)} onArchive={() => void archive(f)} />
          ))}
        </div>
      ) : null}
      {editing ? (
        <FormSheet
          {...props}
          form={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            invalidate(listKey(pub.topic_id));
            list.reload();
          }}
        />
      ) : null}
      {report ? <ReportSheet {...props} form={report} onClose={() => setReport(null)} /> : null}
    </Card>
  );
}

function FormTile({ f, onEdit, onReport, onArchive }: { f: FormRow; onEdit: () => void; onReport: () => void; onArchive: () => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-paper p-4 shadow-chip">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-[13.5px] font-medium break-words text-ink">{f.name}</span>
        <Badge>{SHAPE_LABEL[f.shape]}</Badge>
      </div>
      <ShapeSketch shape={f.shape} />
      <div className="flex flex-wrap gap-4 text-[12.5px] text-muted">
        <span>
          <b className="font-medium text-ink tabular-nums">{f.views}</b> views
        </span>
        <span>
          <b className="font-medium text-ink tabular-nums">{f.joins}</b> joins
        </span>
        <span>
          <b className="font-medium text-ink tabular-nums">{rate(f.joins, f.views)}</b> rate
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil size={13} /> Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void copyText(formSnippet(origin(), f.id))}>
          <Code size={13} /> Copy code
        </Button>
        <Button variant="ghost" size="sm" onClick={onReport}>
          <BarChart size={13} /> Report
        </Button>
        <Button variant="plain" size="sm" aria-label={`Archive ${f.name}`} onClick={onArchive}>
          <Trash size={13} />
        </Button>
      </div>
    </div>
  );
}

const SPOT: Record<FormShape, string> = {
  inline: "left-[18%] right-[18%] top-[38%] h-[24%]",
  modal: "left-[28%] right-[28%] top-[22%] bottom-[22%]",
  slidein: "right-[6%] bottom-[8%] w-[34%] h-[34%]",
  sticky: "left-0 right-0 bottom-0 h-[16%]",
};

/** A small drawing of where the shape sits on a page, made of token-colored boxes. */
function ShapeSketch({ shape }: { shape: FormShape }) {
  const box = "absolute rounded-sm bg-signal/70";
  const spot = SPOT[shape];
  return (
    <div aria-hidden="true" className="relative h-20 overflow-hidden rounded-md bg-card shadow-chip">
      <div className="absolute top-[12%] left-[10%] h-1.5 w-[40%] rounded-full bg-line" />
      <div className="absolute top-[24%] left-[10%] h-1.5 w-[70%] rounded-full bg-line" />
      {shape === "modal" ? <div className="absolute inset-0 bg-scrim" /> : null}
      <div className={`${box} ${spot}`} />
    </div>
  );
}

function FormSheet(props: ShellProps & { form: FormRow; onClose: () => void; onSaved: () => void }) {
  const { sb, session, pub, form } = props;
  const [name, setName] = useState(form.name);
  const [s, setS] = useState<FormSettings>(() => cleanFormSettings(form.settings, form.shape, pub.name));
  const [file, setFile] = useState<{ name: string; size: number } | null>(form.file_name ? { name: form.file_name, size: form.file_size ?? 0 } : null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const set = <K extends keyof FormSettings>(k: K, v: FormSettings[K]) => setS((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const clean = cleanFormSettings(s, form.shape, pub.name);
      if (clean.after.kind === "download" && !file) throw new UserError("Add the file to download.");
      must(await sb.rpc("newsletter_form_save", { p_topic: pub.topic_id, p_id: form.id, p_values: { name: name.trim(), settings: clean } }));
      props.onSaved();
      toast("Saved");
      props.onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > FILE_MAX_BYTES) return setError("Files can be up to 25 MB.");
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", f, f.name);
      const res = await fetch(`/api/newsletter-forms/${form.id}/file`, { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { name?: string; size?: number; error?: string };
      if (!res.ok || !out.name) throw new UserError(out.error ?? "The file didn't upload. Try again.");
      setFile({ name: out.name, size: out.size ?? f.size });
      props.onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };
  const removeFile = async () => {
    setError("");
    const res = await fetch(`/api/newsletter-forms/${form.id}/file`, { method: "DELETE", headers: { Authorization: `Bearer ${session.access_token}` } });
    if (!res.ok) return setError("The file wasn't removed. Try again.");
    setFile(null);
    props.onSaved();
  };
  const timed = form.shape === "modal" || form.shape === "slidein";
  return (
    <Sheet
      title={name || "Signup form"}
      wide
      onClose={props.onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={props.onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!name.trim()} onClick={() => void save()}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <ErrorNote message={error} onClose={() => setError("")} />
        <Preview shape={form.shape} s={s} />
        <Field label="Name">
          <Input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Group title="Words">
          <Field label="Heading">
            <Input value={s.heading} onChange={(e) => set("heading", e.target.value)} />
          </Field>
          <Field label="Line">
            <Input value={s.line} onChange={(e) => set("line", e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Button">
              <Input value={s.button} onChange={(e) => set("button", e.target.value)} />
            </Field>
            <Field label="Email box">
              <Input value={s.placeholder} onChange={(e) => set("placeholder", e.target.value)} />
            </Field>
          </div>
        </Group>
        <Fields value={s.fields} onChange={(v) => set("fields", v)} />
        <Group title="Consent" aside={<Toggle on={s.consent.on} onChange={(on) => set("consent", { ...s.consent, on })} label="Ask for consent" />}>
          {s.consent.on ? <Input value={s.consent.text} aria-label="Consent words" onChange={(e) => set("consent", { ...s.consent, text: e.target.value })} /> : null}
        </Group>
        {timed ? (
          <Group title="When it shows">
            <TriggerRow label="After seconds" value={s.trigger.seconds} fallback={NEW_SECONDS} max={SECONDS_MAX} onChange={(seconds) => set("trigger", { ...s.trigger, seconds })} />
            <TriggerRow label="After scroll (%)" value={s.trigger.scroll} fallback={NEW_SCROLL} max={SCROLL_MAX} onChange={(scroll) => set("trigger", { ...s.trigger, scroll })} />
            <Checkbox on={s.trigger.exit} onChange={(exit) => set("trigger", { ...s.trigger, exit })} label="When leaving the page" />
          </Group>
        ) : null}
        {form.shape === "sticky" ? (
          <Group title="Place">
            <Segmented value={s.position} options={[{ value: "top", label: "Top" }, { value: "bottom", label: "Bottom" }]} onChange={(v) => set("position", v)} label="Place" />
          </Group>
        ) : null}
        {form.shape === "slidein" ? (
          <Group title="Corner">
            <Segmented value={s.side} options={[{ value: "left", label: "Left" }, { value: "right", label: "Right" }]} onChange={(v) => set("side", v)} label="Corner" />
          </Group>
        ) : null}
        <Group title="Returning subscribers">
          <Segmented value={s.returning} options={RETURNING.map((r) => ({ value: r.id, label: r.label }))} onChange={(v) => set("returning", v)} label="Returning subscribers" />
          {s.returning === "message" ? <Input value={s.returningText} aria-label="Message for returning subscribers" onChange={(e) => set("returningText", e.target.value)} /> : null}
        </Group>
        <After value={s.after} onChange={(v) => set("after", v)} file={file} uploading={uploading} onPick={() => input.current?.click()} onRemove={() => void removeFile()} />
        <input ref={input} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*" onChange={(e) => void upload(e.target.files?.[0])} />
        <Group title="Spam checks">
          <Field label="Tag">
            <Input value={s.tag} placeholder="From the blog" onChange={(e) => set("tag", e.target.value)} />
          </Field>
          <Checkbox on={s.turnstile} onChange={(v) => set("turnstile", v)} label="Cloudflare Turnstile check" />
        </Group>
        <Group title="Code" aside={<Button variant="ghost" size="sm" onClick={() => void copyText(formSnippet(origin(), form.id))}><Copy size={13} /> Copy</Button>}>
          <pre className="overflow-x-auto rounded-md bg-paper p-3 font-mono text-[12px] whitespace-pre-wrap break-all text-body shadow-chip">{formSnippet(origin(), form.id)}</pre>
        </Group>
      </div>
    </Sheet>
  );
}

function Group({ title, aside, children }: { title: string; aside?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-medium text-body">{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

function TriggerRow({ label, value, fallback, max, onChange }: { label: string; value: number | null; fallback: number; max: number; onChange: (v: number | null) => void }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <Checkbox on={value !== null} onChange={(on) => onChange(on ? fallback : null)} label={label} />
      {value !== null ? <NumberField value={value} min={0} max={max} onChange={onChange} label={label} /> : null}
    </div>
  );
}

function Fields({ value, onChange }: { value: FormSettings["fields"]; onChange: (v: FormSettings["fields"]) => void }) {
  const [key, setKey] = useState("");
  const setAt = (i: number, patch: Partial<FormSettings["fields"][number]>) => onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const clean = key.trim().toLowerCase().split(" ").join("_");
  const can = FIELD_KEY.test(clean) && !value.some((f) => f.key === clean) && value.length < FIELDS_MAX;
  const add = (k: string, label: string) => {
    onChange([...value, { key: k, label, required: false }]);
    setKey("");
  };
  return (
    <Group title="Fields">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span className="min-w-0 flex-1">Email</span>
        <Badge>Required</Badge>
      </div>
      {value.map((f, i) => (
        <div key={f.key} className="flex min-w-0 flex-wrap items-center gap-2">
          <Input value={f.label} aria-label={`${f.key} label`} className="min-w-0 flex-1" onChange={(e) => setAt(i, { label: e.target.value })} />
          <span className="font-mono text-[12px] text-muted">{f.key}</span>
          <Checkbox on={f.required} onChange={(required) => setAt(i, { required })} label="Required" />
          <Button variant="plain" size="sm" aria-label={`Remove ${f.label}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <X size={13} />
          </Button>
        </div>
      ))}
      {value.length < FIELDS_MAX ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {value.some((f) => f.key === "first_name") ? null : (
            <Button variant="ghost" size="sm" onClick={() => add("first_name", "First name")}>
              <Plus size={13} /> First name
            </Button>
          )}
          <Input value={key} placeholder="company" aria-label="New field key" className="w-40 font-mono" onChange={(e) => setKey(e.target.value)} />
          <Button variant="ghost" size="sm" disabled={!can} onClick={() => add(clean, clean.split("_").join(" "))}>
            <Plus size={13} /> Field
          </Button>
        </div>
      ) : null}
    </Group>
  );
}

const AFTER_START: Record<AfterJoin["kind"], AfterJoin> = {
  message: { kind: "message", text: "Thanks for joining." },
  redirect: { kind: "redirect", url: "", pass: false },
  download: { kind: "download", text: "Your download is ready." },
};

function After({ value, onChange, file, uploading, onPick, onRemove }: { value: AfterJoin; onChange: (v: AfterJoin) => void; file: { name: string; size: number } | null; uploading: boolean; onPick: () => void; onRemove: () => void }) {
  const pick = (kind: AfterJoin["kind"]) => onChange(AFTER_START[kind]);
  return (
    <Group title="After joining">
      <Segmented value={value.kind} options={AFTER.map((a) => ({ value: a.id, label: a.label }))} onChange={pick} label="After joining" />
      {value.kind === "redirect" ? (
        <>
          <Input value={value.url} placeholder="https://acme.com/thanks" aria-label="Page address" onChange={(e) => onChange({ ...value, url: e.target.value })} />
          <Checkbox on={value.pass} onChange={(pass) => onChange({ ...value, pass })} label="Add email and name to the address" />
        </>
      ) : (
        <Input value={value.text} aria-label="Message" onChange={(e) => onChange({ ...value, text: e.target.value })} />
      )}
      {value.kind === "download" ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {file ? (
            <>
              <FileText size={14} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={file.name}>
                {file.name}
              </span>
              <span className="text-[12px] text-muted tabular-nums">{Math.max(1, Math.round(file.size / KB))} KB</span>
              <Button variant="plain" size="sm" aria-label="Remove the file" onClick={onRemove}>
                <X size={13} />
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" busy={uploading} onClick={onPick}>
              <Upload size={13} /> Add file
            </Button>
          )}
        </div>
      ) : null}
    </Group>
  );
}

/** What the form looks like, drawn with the app's tokens (the site's own look comes from the reader's page). */
function Preview({ shape, s }: { shape: FormShape; s: FormSettings }) {
  const bar = shape === "sticky";
  return (
    <div className="rounded-lg bg-paper p-4 shadow-chip">
      <div className={`mx-auto flex min-w-0 flex-col gap-2 rounded-lg bg-card p-4 shadow-rest ${bar ? "w-full sm:flex-row sm:items-center" : "max-w-[360px]"}`}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[14px] font-semibold break-words text-ink">{s.heading}</span>
          {s.line && !bar ? <span className="text-[12.5px] break-words text-muted">{s.line}</span> : null}
        </div>
        {bar ? null : s.fields.map((f) => <div key={f.key} className="h-8 rounded-md bg-paper px-2.5 text-[12.5px] leading-8 text-faint shadow-input">{f.label}</div>)}
        <div className="flex min-w-0 flex-wrap gap-2">
          <div className="h-8 min-w-0 flex-1 rounded-md bg-paper px-2.5 text-[12.5px] leading-8 text-faint shadow-input">{s.placeholder}</div>
          <span className="inline-flex h-8 items-center rounded-sm bg-brand px-3 text-[12.5px] font-medium text-on-brand">{s.button}</span>
        </div>
        {s.consent.on && !bar ? <span className="flex items-start gap-2 text-[12px] break-words text-muted"><span className="mt-0.5 size-3 shrink-0 rounded-[3px] shadow-input" />{s.consent.text}</span> : null}
      </div>
    </div>
  );
}

function ReportSheet(props: ShellProps & { form: FormRow; onClose: () => void }) {
  const { sb, form } = props;
  const days = useQuery(`newsletter_form_report:${form.id}`, async () => must(await sb.rpc("newsletter_form_report", { p_id: form.id })) as Day[]);
  const views = days.data?.reduce((a, d) => a + d.views, 0) ?? 0;
  const joins = days.data?.reduce((a, d) => a + d.joins, 0) ?? 0;
  const top = Math.max(1, ...(days.data ?? []).map((d) => d.views));
  return (
    <Sheet title={form.name} onClose={props.onClose}>
      {days.error ? <ErrorNote message={days.error} onRetry={days.reload} /> : null}
      {!days.data && !days.error ? <Loading /> : null}
      {days.data ? (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-3">
            <Stat value={views} label="Views" />
            <Stat value={joins} label="Joins" />
            <Stat value={rate(joins, views)} label="Rate" />
          </div>
          {views ? (
            <div className="flex h-28 items-end gap-px" aria-label="Views and joins a day, last 90 days">
              {days.data.map((d) => (
                <div key={d.day} title={`${d.day}: ${d.views} views, ${d.joins} joins`} className="relative flex-1 rounded-t-[2px] bg-line" style={{ height: `${(d.views / top) * PERCENT}%` }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-[2px] bg-signal" style={{ height: d.views ? `${(d.joins / d.views) * PERCENT}%` : 0 }} />
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No views yet" />
          )}
        </div>
      ) : null}
    </Sheet>
  );
}
