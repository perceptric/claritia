"use client";

// The side panel (docs/enrich-workflows-reports.md 2.4): the trigger with who can enter and the goals, or the picked
// step's settings. Labels and controls only; the card's own line says what the step does.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { docFromBody, newBlock, newSection } from "@/lib/design/email/doc";
import { FieldName } from "../fieldIcons";
import { EmailBuilder } from "../email/EmailBuilder";
import { useTemplateBrand } from "../emails/templates/brand";
import { TemplateGallery } from "../emails/templates/lazy";
import type { MadeEmail } from "../emails/templates/TemplateGallery";
import { useEffect, useState } from "react";
import { BASE_FIELDS, isPast, needsValue, opsFor, type FieldDef } from "@/lib/router/conditions";
import { OPS, type Cond } from "@/lib/router/types";
import { stepProblems } from "@/lib/workflows/check";
import { MERGE_KEYS } from "@/lib/workflows/merge";
import { withoutFooter } from "@/lib/workflows/stepEmails";
import { missingIn, type Seen } from "@/lib/workflows/connect/events";
import { renamePrompt } from "@/lib/workflows/connect/prompt";
import { fillData } from "@/lib/workflows/merge";
import { sampleData } from "@/lib/workflows/sampleData";
import { detailsOf, isTx, sampleOf, txEmails } from "@/lib/workflows/tx";
import { segments, STOP_LINE } from "@/lib/texts/words";
import { APP_EVENTS, STEP_KINDS, STEP_LINE, TRIGGERS, type AppEvent, type Body, type EmailBody, type Step, type Trigger, type TriggerKind } from "@/lib/workflows/types";
import { Bolt, CalendarIcon, Clock, Copy, Fit, FormIcon, ListIcon, Mail, Plug, Plus, Signpost, Trash, Warn, X } from "../../Icons";
import { Popover } from "../FilterBar";
import { AiMark } from "../Ai";
import { askLines, askText } from "../Dialogs";
import { DatePick, isoDay } from "../DatePick";
import { Select } from "../Select";
import { Badge, Button, ErrorNote, errorText, IconButton, Input, NumberField, postJson, Segmented, Toggle } from "../ui";
import { MORNING, timeOptions, uses12h } from "@/lib/workflows/times";
import type { Names } from "./model";
import { ReplyStep, TeamStep } from "./FormSteps";
import { EmailInPanel } from "./EmailInPanel";
import type { CanvasKit } from "../emails/canvas/preview";
import { useCopied } from "../SharePieces";
import { toast } from "../Toaster";

const area = "min-h-24 w-full rounded-md bg-card shadow-input px-3 py-2 text-[14px] leading-relaxed text-ink outline-none";

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <FieldName>{name}</FieldName>
      {children}
    </label>
  );
}

/** A row for a control that holds several buttons (a <label> would press the first one when its words are clicked). */
function Group({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldName>{name}</FieldName>
      {children}
    </div>
  );
}

/** What a message can put in from the person (src/lib/workflows/merge.ts MERGE_KEYS). */
const DATA: { group: string; keys: [string, string][] }[] = [
  { group: "Contact", keys: [["first_name", "First name"], ["last_name", "Last name"], ["company", "Company"], ["title", "Job title"]] },
];

/** Insert data: a merge field at the end of a message, with an empty fallback so a blank never leaves a gap. */
/** Insert data as a small pill beside a field's label: the contact's fields, or a given list (an event's). */
export function InsertData({ onInsert, disabled, fields, newField }: { onInsert: (tag: string) => void; disabled?: boolean; fields?: { tag: string; label: string }[]; /** Asks for a new detail the app sends, and answers its tag. */ newField?: () => Promise<string | null> }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const groups = fields ? [{ group: "", keys: fields.map((f) => [f.tag, f.label] as [string, string]) }] : DATA;
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="press inline-flex h-7 shrink-0 items-center gap-1 rounded-sm px-2.5 text-[13px] font-medium text-muted hover:bg-hover hover:text-ink disabled:opacity-45"
      >
        <Plus size={12} /> Insert data
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={220}>
          <div role="menu" aria-label="Insert data" className="flex flex-col p-1.5">
            {groups.map((g) => (
              <div key={g.group || "fields"} className="flex flex-col">
                {g.group ? <span className="px-2.5 pt-2 pb-1 text-[12px] font-medium text-faint">{g.group}</span> : null}
                {g.keys.map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAnchor(null);
                      onInsert(fields ? `{{${k}}}` : `{{${k}|}}`);
                    }}
                    className="flex h-8 items-center justify-between gap-3 rounded-md px-2.5 text-left text-[13px] text-ink hover:bg-hover"
                  >
                    {label}
                    <span className="font-mono text-[11px] text-faint">{k.replace(/\|$/, "")}</span>
                  </button>
                ))}
              </div>
            ))}
            {newField ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAnchor(null);
                  void newField().then((tag) => tag && onInsert(tag));
                }}
                className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-left text-[13px] font-medium text-ink hover:bg-hover"
              >
                <Plus size={12} /> New property
              </button>
            ) : null}
          </div>
        </Popover>
      ) : null}
    </>
  );
}
const withTag = (text: string, tag: string) => `${text}${text && !/\s$/.test(text) ? " " : ""}${tag}`;

/** A set of pill toggles; none picked means any. */
function Pills({ options, value, onChange, disabled }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
            className={`press inline-flex h-7 items-center rounded-sm px-2.5 text-[12px] font-medium transition-[box-shadow,color] duration-[140ms] disabled:opacity-60 ${on ? "bg-tile text-ink shadow-picked" : "bg-card text-body shadow-chip hover:text-ink"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Trigger ----------------------------------------------------------------------------------------------------------

const TRIGGER_ICON: Partial<Record<TriggerKind, (p: { size?: number }) => React.ReactNode>> = { form: FormIcon, routed: Signpost, clicked: Mail, list: ListIcon, product: Plug, event: Bolt };

function blankTrigger(kind: TriggerKind): Trigger {
  switch (kind) {
    case "form":
      return { kind, forms: [] };
    case "routed":
      return { kind, result: "routed" };
    case "list":
      return { kind, lists: [] };
    case "product":
      return { kind, events: ["shopify.order"] };
    case "event":
      return { kind, name: "" };
    default:
      return { kind: "clicked", emails: [] };
  }
}

export function TriggerPanel({ body, names, onChange, readOnly, problems = [], onApi }: { body: Body; names: Names; onChange: (b: Body, key?: string) => void; readOnly: boolean; problems?: string[]; /** Opens the call that starts it. */ onApi?: () => void }) {
  const t = body.trigger;
  const set = (patch: Partial<Trigger>) => onChange({ ...body, trigger: { ...t, ...patch } as Trigger });
  return (
    <div className="flex flex-col gap-5">
      {problems.length ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-butter-wash px-3 py-2.5 text-[13px] text-butter">
          <Warn size={14} className="mt-px shrink-0" />
          <span className="min-w-0">{problems[0]}</span>
        </p>
      ) : null}
      <Group name="Trigger">
        <Select<TriggerKind>
          ariaLabel="Trigger"
          className="w-full h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input"
          value={t.kind}
          disabled={readOnly}
          options={TRIGGERS.map((x) => {
            const Icon = TRIGGER_ICON[x.kind] ?? Clock;
            return { value: x.kind, label: x.label, icon: <Icon size={14} /> };
          })}
          onChange={(k) => k !== t.kind && onChange({ ...body, trigger: blankTrigger(k) })}
        />
      </Group>
      {t.kind === "form" ? (
        <Group name="Forms">
          <div className="flex flex-wrap gap-1.5">
            {/* A deleted form stays visible until it's removed, so the trigger never quietly points at nothing. */}
            {t.forms
              .filter((id) => !names.forms.some((f) => f.id === id))
              .map((id) => (
                <span key={id} className="inline-flex h-7 items-center gap-1 rounded-sm bg-butter-wash pr-1 pl-2.5 text-[12px] font-medium text-butter">
                  Deleted form
                  <button type="button" aria-label="Remove deleted form" disabled={readOnly} onClick={() => set({ forms: t.forms.filter((x) => x !== id) })} className="flex size-5 items-center justify-center rounded-full hover:bg-hover">
                    <X size={11} />
                  </button>
                </span>
              ))}
          </div>
          {names.forms.length ? (
            <Pills options={names.forms.map((f) => ({ value: f.id, label: f.name }))} value={t.forms.filter((id) => names.forms.some((f) => f.id === id))} onChange={(forms) => set({ forms })} disabled={readOnly} />
          ) : (
            <span className="text-[13px] text-muted">No forms yet</span>
          )}
        </Group>
      ) : null}
      {t.kind === "list" ? (
        <Row name="List">
          <Select
            value={t.lists[0] ?? ""}
            options={[{ value: "", label: "Any list" }, ...(names.lists ?? []).map((l) => ({ value: l.id, label: l.name }))]}
            onChange={(id) => set({ lists: id ? [id] : [] })}
            ariaLabel="List"
            className="h-9 w-full"
            disabled={readOnly}
          />
        </Row>
      ) : null}
      {t.kind === "product" ? (
        <Group name="Events">
          <Pills options={APP_EVENTS.map((e) => ({ value: e.id, label: e.label }))} value={t.events} onChange={(events) => set({ events: events as AppEvent[] })} disabled={readOnly} />
        </Group>
      ) : null}
      {t.kind === "event" ? <EventTrigger t={t} known={names.apiEvents ?? []} sent={names.appEvents ?? []} set={(patch) => set(patch)} readOnly={readOnly} /> : null}
      {t.kind === "event" ? <TxSettings body={body} sent={(names.appEvents ?? []).find((e) => e.name === t.name && e.last_at) ?? null} onChange={onChange} readOnly={readOnly} onApi={onApi} /> : null}
      {t.kind === "routed" ? (
        <Group name="Result">
          <Segmented value={t.result} options={[{ value: "routed", label: "Assigned" }, { value: "unassigned", label: "Unassigned" }, { value: "any", label: "Either" }]} onChange={(result) => set({ result })} />
        </Group>
      ) : null}

      {/* A transactional workflow answers every call, so there's no limit on coming back. */}
      {isTx(body) ? null : (
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <FieldName>Enrollment</FieldName>
        <Segmented
          value={body.entry.mode}
          options={[
            { value: "once", label: "Once" },
            { value: "repeat", label: "Every time" },
          ]}
          onChange={(mode) => onChange({ ...body, entry: { ...body.entry, mode } })}
        />
        {body.entry.mode === "repeat" ? (
          <Group name="Days between">
            <NumberField label="Days" value={body.entry.gapDays} min={1} max={365} onChange={(gapDays) => onChange({ ...body, entry: { ...body.entry, gapDays } }, "gap")} className="w-36" disabled={readOnly} />
          </Group>
        ) : null}
      </div>
      )}
    </div>
  );
}

/** A setting that's on or off: its words, then the switch. */
function Switch({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 text-[13px] text-ink">
      <span>{label}</span>
      <Toggle label={label} on={on} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/** An event trigger's sending (docs/transactional-workflows.md): Transactional, hiding what was sent, and the details the call must carry. */
function TxSettings({ body, sent, onChange, readOnly, onApi }: { body: Body; /** The event as the app sent it last. */ sent: Seen | null; onChange: (b: Body, key?: string) => void; readOnly: boolean; onApi?: () => void }) {
  const on = isTx(body);
  const details = detailsOf(body);
  const samples = sampleData(body);
  const missing = sent ? missingIn({ details, marketing: false }, sent) : [];
  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      <Switch label="Transactional" on={on} onChange={(v) => onChange({ ...body, tx: v ? { hide: true } : undefined })} disabled={readOnly} />
      {on ? <Switch label="Hide data after sending" on={body.tx!.hide} onChange={(hide) => onChange({ ...body, tx: { hide } })} disabled={readOnly} /> : null}
      {details.length ? (
        <Group name="Details your app sends">
          <ul className="m-0 flex list-none flex-col divide-y divide-line rounded-xl bg-card p-0 shadow-rest" data-details="">
            {details.map((d) => (
              <li key={d.key} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2">
                <code className="min-w-0 flex-1 font-mono text-[13px] [overflow-wrap:anywhere] text-ink">{d.key}</code>
                <span className="min-w-0 text-[13px] [overflow-wrap:anywhere] text-muted">{samples[d.key] || sampleOf(d.key)}</span>
                {missing.includes(d.key) ? <Badge tone="amber">Not sent yet</Badge> : d.required ? null : <Badge>Optional</Badge>}
              </li>
            ))}
          </ul>
        </Group>
      ) : null}
      {onApi ? (
        <div>
          <Button size="sm" variant="ghost" onClick={onApi}>
            API
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Insert data for a workflow an API event starts: the person's fields, then the details the app sends, the ones in the
 * emails already and the ones in its last call. A transactional email's detail has no fallback: a call without it is refused.
 */
function eventFields(body: Body, names: Names, tx: boolean): { tag: string; label: string }[] | undefined {
  const t = body.trigger;
  if (t.kind !== "event") return undefined;
  const person = DATA.flatMap((g) => g.keys).map(([k, label]) => ({ tag: `${k}|`, label }));
  const own = new Set(person.map((f) => f.tag));
  const keys = [...new Set([...detailsOf(body).map((d) => d.key), ...Object.keys(names.apiEvents?.find((e) => e.name === t.name)?.properties ?? {})])].filter((k) => !own.has(`${k}|`));
  return [...person, ...keys.map((k) => ({ tag: `event.${k}${tx ? "" : "|"}`, label: `Event: ${k}` }))];
}

/** Asks what the app calls a new detail, and answers its tag. */
const newDetail = async (tx: boolean): Promise<string | null> => {
  const name = (await askText("Property name", { placeholder: "order_id", ok: "Add" }))?.trim().replace(/[^A-Za-z0-9_]+/g, "_").slice(0, 60);
  return name ? `{{event.${name}${tx ? "" : "|"}}}` : null;
};

/** The API event trigger (T10): the event's name, typed or picked from the last 30 days, and tests on its properties. */
function EventTrigger({ t, known, sent, set, readOnly }: { t: Extract<Trigger, { kind: "event" }>; known: { name: string; properties: Record<string, unknown> | null }[]; sent: Seen[]; set: (p: Partial<Trigger>) => void; readOnly: boolean }) {
  const where = t.where ?? [];
  const props = Object.keys(known.find((e) => e.name === t.name)?.properties ?? {});
  const setWhere = (w: Cond[]) => set({ where: w.length ? w : undefined } as Partial<Trigger>);
  // A name the app already sends is locked: changing it here alone would stop the emails.
  const [locked, setLocked] = useState(() => (sent.some((e) => e.name === t.name && e.last_at) ? t.name : ""));
  const [was, setWas] = useState("");
  const { done, copy } = useCopied();
  const rename = async () => {
    const typed = await askText("Rename event", { initial: t.name, ok: "Rename", body: `Your app already sends ${t.name}. Once this is published, emails stop until it sends the new name.` });
    const name = (typed ?? "").trim().replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 100);
    if (!name || name === t.name) return;
    setWas(t.name);
    setLocked("");
    set({ name } as Partial<Trigger>);
  };
  return (
    <>
      <Group name="Event">
        <Input value={t.name} maxLength={100} placeholder="trial_ending" onChange={(e) => set({ name: e.target.value.replace(/[^A-Za-z0-9_.:-]/g, "") } as Partial<Trigger>)} disabled={readOnly || !!locked} className="font-mono" aria-label="Event name" />
        {locked && !readOnly ? (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => void rename()}>
            Rename
          </Button>
        ) : null}
        {was && was !== t.name && t.name ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-butter-wash px-3 py-2 text-[13px] text-ink">
            <span className="min-w-0 [overflow-wrap:anywhere]">{`Your app still sends ${was}.`}</span>
            <Button size="sm" variant="ghost" onClick={() => void copy("rename", renamePrompt(was, t.name))}>
              {done ? "Copied" : "Copy prompt"}
            </Button>
          </div>
        ) : null}
        {known.length && !locked ? <Pills options={known.slice(0, 12).map((e) => ({ value: e.name, label: e.name }))} value={t.name ? [t.name] : []} onChange={(v) => set({ name: v.find((x) => x !== t.name) ?? t.name } as Partial<Trigger>)} disabled={readOnly} /> : null}
      </Group>
      <Group name="Only when">
        {where.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            {props.length ? (
              <Select value={c.field} options={[...new Set([...props, c.field].filter(Boolean))].map((k) => ({ value: k, label: k }))} onChange={(field) => setWhere(where.map((x, j) => (j === i ? { ...x, field } : x)))} ariaLabel="Property" className="h-8 min-w-0 flex-1" disabled={readOnly} />
            ) : (
              <Input value={c.field} placeholder="days_left" onChange={(e) => setWhere(where.map((x, j) => (j === i ? { ...x, field: e.target.value.replace(/[^A-Za-z0-9_]/g, "") } : x)))} className="h-8 min-w-0 flex-1 font-mono" aria-label="Property" disabled={readOnly} />
            )}
            <Select value={c.op} options={OPS.filter((o) => o.value !== "between")} onChange={(op) => setWhere(where.map((x, j) => (j === i ? { ...x, op } : x)))} ariaLabel="Test" className="h-8 w-32" disabled={readOnly} />
            {needsValue(c.op) ? (
              <Input value={Array.isArray(c.value) ? c.value.join(", ") : String(c.value ?? "")} onChange={(e) => setWhere(where.map((x, j) => (j === i ? { ...x, value: c.op === "one_of" || c.op === "not_one_of" ? e.target.value.split(",").map((v) => v.trim()) : e.target.value } : x)))} className="h-8 w-28" aria-label="Value" disabled={readOnly} />
            ) : null}
            <IconButton label="Remove test" onClick={() => setWhere(where.filter((_, j) => j !== i))} disabled={readOnly}>
              <X size={12} />
            </IconButton>
          </div>
        ))}
        {where.length < 10 ? (
          <Button variant="plain" size="sm" className="self-start" disabled={readOnly} onClick={() => setWhere([...where, { field: props[0] ?? "", op: "is", value: "" }])}>
            <Plus size={12} /> Add test
          </Button>
        ) : null}
      </Group>
    </>
  );
}

// Conditions -------------------------------------------------------------------------------------------------------

// Past fills are read only when a lead is routed, so a workflow branch can't test them.
const FIELDS = BASE_FIELDS.filter((f) => f.key !== "lead.form" && f.key !== "company.type" && !isPast(f.key));

export function Conditions({ conds, custom = [], onChange, readOnly }: { conds: Cond[]; /** The workspace's own contact fields. */ custom?: FieldDef[]; onChange: (c: Cond[]) => void; readOnly: boolean }) {
  // One that was deleted keeps its own name here, so it never reads as another field.
  const gone = conds.filter((c) => ![...FIELDS, ...custom].some((f) => f.key === c.field)).map((c): FieldDef => ({ key: c.field, label: c.field.split(".").pop()!.replace(/_/g, " "), group: "Contact", type: "text" }));
  const fields = [...FIELDS, ...custom, ...gone];
  return (
    <div className="flex flex-col gap-2">
      {conds.map((c, i) => {
        const def = fields.find((f) => f.key === c.field)!;
        const ops = opsFor(def.type).map((o) => ({ value: o, label: OPS.find((x) => x.value === o)?.label ?? o }));
        const set = (patch: Partial<Cond>) => onChange(conds.map((x, j) => (j === i ? { ...x, ...patch } : x)));
        const list = c.op === "one_of" || c.op === "not_one_of";
        return (
          <div key={i} className="flex flex-col gap-1.5 rounded-lg shadow-rest p-2">
            <div className="flex items-center gap-1.5">
              <Select value={def.key} options={fields.map((f) => ({ value: f.key, label: f.label }))} onChange={(field) => set({ field, op: opsFor(fields.find((f) => f.key === field)!.type)[0]!, value: "" })} ariaLabel="Field" className="h-8 flex-1" disabled={readOnly} />
              {!readOnly ? (
                <IconButton label="Remove" onClick={() => onChange(conds.filter((_, j) => j !== i))}>
                  <Trash size={13} />
                </IconButton>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              <Select value={c.op} options={ops} onChange={(op) => set({ op })} ariaLabel="Test" className="h-8 w-36" disabled={readOnly} />
              {needsValue(c.op) ? (
                def.options && list ? (
                  <Pills options={def.options.map((o) => ({ value: o, label: o }))} value={Array.isArray(c.value) ? c.value.map(String) : []} onChange={(value) => set({ value })} disabled={readOnly} />
                ) : (
                  <Input
                    aria-label="Value"
                    value={Array.isArray(c.value) ? c.value.join(", ") : String(c.value ?? "")}
                    onChange={(e) => set({ value: list ? e.target.value.split(",").map((x) => x.trim()).filter(Boolean) : e.target.value })}
                    className="h-8 flex-1"
                    disabled={readOnly}
                  />
                )
              ) : null}
            </div>
          </div>
        );
      })}
      {!readOnly ? (
        <button type="button" onClick={() => onChange([...conds, { field: "contact.title", op: "contains", value: "" }])} className="press inline-flex h-8 w-fit items-center gap-1 rounded-sm border border-dashed border-line-strong px-3 text-[13px] font-medium text-body hover:text-ink">
          <Plus size={13} /> Condition
        </button>
      ) : null}
    </div>
  );
}

// Email --------------------------------------------------------------------------------------------------------------

/** Where the email builder opens from: who is signed in and the workspace. */
export type BuilderCtx = { session: Session; sb: SupabaseClient; ws: string; /** Where the AI's versions are kept. */ ref?: string };

export function EmailForm({ email, onChange, readOnly, builder, noSubject = false }: { email: EmailBody; onChange: (e: EmailBody, key?: string) => void; readOnly: boolean; builder?: BuilderCtx; /** The subject is shown elsewhere (the email step's panel). */ noSubject?: boolean }) {
  const [open, setOpen] = useState(false);
  const subject = noSubject ? null : (
    <Group name="Subject">
      <div className="flex min-w-0 items-center gap-2">
        <Input aria-label="Subject" value={email.subject} onChange={(e) => onChange({ ...email, subject: e.target.value }, "subject")} className="h-9 min-w-0 flex-1" disabled={readOnly} />
        <InsertData disabled={readOnly} onInsert={(t) => onChange({ ...email, subject: withTag(email.subject, t) })} />
      </div>
    </Group>
  );
  const built = open && builder && email.doc ? (
    <EmailBuilder
      session={builder.session}
      sb={builder.sb}
      workspaceId={builder.ws}
      subject={email.subject}
      doc={email.doc}
      versionRef={builder.ref}
      onChange={(doc, subject) => onChange({ ...email, doc, ...(subject ? { subject } : {}) }, "doc")}
      onClose={() => setOpen(false)}
    />
  ) : null;
  // Built with blocks: the subject here, the rest in the builder.
  if (email.doc)
    return (
      <div className="flex flex-col gap-4">
        {subject}
        <div className="flex items-center gap-2">
          <Button variant="ghost" disabled={readOnly || !builder} onClick={() => setOpen(true)}>
            Open in the classic editor
          </Button>
          <span className="text-[13px] text-muted">{email.doc.sections.reduce((n, s) => n + s.columns.reduce((m, c) => m + c.blocks.length, 0), 0)} blocks</span>
        </div>
        {built}
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      {subject}
      <Row name="Preview text">
        <Input value={email.preheader} onChange={(e) => onChange({ ...email, preheader: e.target.value }, "preheader")} className="h-9" disabled={readOnly} />
      </Row>
      <Row name="Email">
        <textarea
          value={email.paragraphs.join("\n\n")}
          onChange={(e) => onChange({ ...email, paragraphs: e.target.value.split(/\n{2,}/) }, "body")}
          className={`${area} min-h-48`}
          disabled={readOnly}
        />
      </Row>
      <div className="flex flex-wrap gap-1.5">
        {MERGE_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            disabled={readOnly}
            onClick={() => {
              const last = email.paragraphs.length - 1;
              onChange({ ...email, paragraphs: email.paragraphs.map((p, i) => (i === last ? `${p}{{${k}|}}` : p)) }, "body");
            }}
            className="press inline-flex h-7 items-center rounded-sm bg-card shadow-outline px-2.5 font-mono text-[12px] text-body hover:text-ink disabled:opacity-60"
          >
            {`{{${k}}}`}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <Row name="Button">
          <Input value={email.cta_label} onChange={(e) => onChange({ ...email, cta_label: e.target.value }, "cta")} className="h-9" disabled={readOnly} />
        </Row>
        <Row name="Button link">
          <Input value={email.cta_url} onChange={(e) => onChange({ ...email, cta_url: e.target.value }, "url")} placeholder="https://" className="h-9" disabled={readOnly} />
        </Row>
      </div>
      {builder && !readOnly ? (
        <Button
          variant="ghost"
          className="self-start"
          onClick={() => {
            // The words so far become blocks, with the footer marketing email needs.
            const doc = docFromBody(email);
            doc.sections.push(newSection([newBlock("footer")]));
            onChange({ ...email, doc });
            setOpen(true);
          }}
        >
          Design with blocks
        </Button>
      ) : null}
    </div>
  );
}

// Steps --------------------------------------------------------------------------------------------------------------

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => ({ value: String(i), label: d }));
const EVENTS = [
  { value: "email.clicked", label: "Email clicked" },
  { value: "form.submitted", label: "Form submitted" },
];

/** A Teams or Discord post: the connection, Teams' channel (read from Teams when it's picked) and the words. */
function ChatStep(p: { step: Extract<Step, { kind: "chat" }>; names: Names; session: Session; ws: string; readOnly: boolean; onPatch: (patch: Partial<Step>, key?: string) => void }) {
  const s = p.step;
  const chats = p.names.chats ?? [];
  const tool = chats.find((c) => c.id === s.source);
  const [read, setRead] = useState<{ for: string; channels: { id: string; name: string }[] | null; error: string }>({ for: "", channels: null, error: "" });
  const teamsId = tool?.kind === "teams" ? tool.id : "";
  const token = p.session.access_token;
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!teamsId) return;
    let live = true;
    fetch(`/api/forms/tool-targets?workspaceId=${encodeURIComponent(p.ws)}&sourceId=${encodeURIComponent(teamsId)}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((j: { targets?: { id: string; name: string }[]; error?: string }) => live && setRead({ for: teamsId, channels: j.targets ?? null, error: j.targets ? "" : (j.error ?? "The channels couldn't be loaded.") }))
      .catch(() => live && setRead({ for: teamsId, channels: null, error: "The channels couldn't be loaded." }));
    return () => {
      live = false;
    };
  }, [teamsId, p.ws, token, tries]);
  const channels = read.for === teamsId ? read.channels : null;
  const error = read.for === teamsId ? read.error : "";
  return (
    <>
      <Row name="Post in">
        <Select
          value={s.source}
          options={chats.map((c) => ({ value: c.id, label: c.name }))}
          placeholder={chats.length ? "Teams or Discord" : "Connect Teams or Discord first"}
          onChange={(source) => p.onPatch({ source, target: undefined } as Partial<Step>)}
          ariaLabel="Post in"
          className="h-9 w-full"
          disabled={p.readOnly || !chats.length}
        />
      </Row>
      {tool?.kind === "teams" ? (
        <Row name="Channel">
          <Select
            value={s.target?.id ?? ""}
            options={[...(channels ?? []), ...(s.target && !channels?.some((c) => c.id === s.target!.id) ? [s.target] : [])].map((c) => ({ value: c.id, label: c.name }))}
            placeholder={channels ? "Select a channel" : "Reading…"}
            onChange={(id) => {
              const c = channels?.find((x) => x.id === id);
              if (c) p.onPatch({ target: { id: c.id, name: c.name } } as Partial<Step>);
            }}
            ariaLabel="Channel"
            className="h-9 w-full"
            disabled={p.readOnly || !channels}
          />
        </Row>
      ) : null}
      <Group name="Message">
        <textarea aria-label="Message" value={s.text} onChange={(e) => p.onPatch({ text: e.target.value } as Partial<Step>, "text")} className={area} disabled={p.readOnly} />
        <div className="flex flex-wrap justify-end">
          <InsertData disabled={p.readOnly} onInsert={(t) => p.onPatch({ text: withTag(s.text, t) } as Partial<Step>)} />
        </div>
      </Group>
      <ErrorNote message={error} onRetry={() => (setRead({ for: "", channels: null, error: "" }), setTries((n) => n + 1))} />
    </>
  );
}

/** The email template gallery, for the step's email (docs/email-templates-plan.md). */
function StepTemplates({ sb, session, ws, onMade, onClose }: { sb: SupabaseClient; session: Session; ws: string; onMade: (e: MadeEmail) => void; onClose: () => void }) {
  const brand = useTemplateBrand(sb, ws, "");
  return <TemplateGallery session={session} ws={ws} brand={brand} onMade={onMade} onClose={onClose} />;
}

export function StepPanel(p: {
  /** Made-up values for the details its emails use (sampleData.ts). */
  samples?: Record<string, string>;
  step: Step;
  names: Names;
  onPatch: (patch: Partial<Step>, key?: string) => void;
  readOnly: boolean;
  session: Session;
  ws: string;
  /** For the email builder. */
  sb?: SupabaseClient;
  workflowId: string | null;
  onRemove: () => void;
  /** Open the email on the Emails canvas (docs/email-unify-plan.md, E3); left out until its copy is linked. */
  onEditEmail?: () => void;
  /** The email's words differ from the live version's. */
  changedSinceLive?: boolean;
  /** The workspace's brand kits, to show the email as it will look. */
  kits?: CanvasKit[];
  /** The whole workflow: an API event's details join Insert data, and a transactional one changes how its emails send. */
  body: Body;
  /** The form this workflow belongs to (234). */
  form?: { name: string } | null;
}) {
  const s = p.step;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState(false);
  const onEvent = p.body.trigger.kind === "event";
  const tx = txEmails(p.body).has(s.id);
  const probs = stepProblems(s, tx);
  const fields = eventFields(p.body, p.names, tx);
  // A transactional email reads as it arrives, with sample details; Blanks shows the {{…}} where they go.
  const samples = tx && p.samples && Object.keys(p.samples).length ? p.samples : null;
  const [shown, setShown] = useState<"sample" | "blanks">("sample");
  const subject = samples && s.kind === "email" && shown === "sample" && s.email.subject.includes("{{") ? fillData(s.email.subject, samples) : "";
  const newField = onEvent ? () => newDetail(tx) : undefined;
  const people = [{ value: "owner", label: "Contact owner" }, ...p.names.members.map((m) => ({ value: m.id, label: m.name || m.email }))];

  const draft = async () => {
    if (s.kind !== "email") return;
    const brief = await askLines("Describe this email", { picture: "email", placeholder: tx ? "A sign-in code that expires after 10 minutes." : "Audience, offer and key facts", ok: "Write" });
    if (!brief) return;
    setBusy(true);
    setError("");
    try {
      if (tx) {
        // A transactional email is written with the details the app sends, the ones in use kept by name.
        const used = detailsOf({ ...p.body, steps: [{ ...s, tx: true }] }).map((d) => `{{event.${d.key}}}`);
        const r = await postJson<{ body: Body }>(p.session, "/api/emails/automation", { workspaceId: p.ws, words: `One email. ${brief}${used.length ? `
Properties already sent by your app: ${used.join(", ")}` : ""}`, tx: true });
        const made = r.body.steps.find((x) => x.kind === "email");
        if (made) p.onPatch({ email: made.email, ai: true } as Partial<Step>);
        return;
      }
      const r = await postJson<{ steps: { subject: string; preheader: string; paragraphs: string[]; cta_label: string; cta_url: string; review_notes: string[] }[] }>(p.session, "/api/workflows/draft", { workspaceId: p.ws, brief, count: 1 });
      const d = r.steps[0];
      if (d) p.onPatch({ email: { subject: d.subject, preheader: d.preheader, paragraphs: d.paragraphs, cta_label: d.cta_label, cta_url: d.cta_url }, ai: true, notes: d.review_notes } as Partial<Step>);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const [copying, setCopying] = useState(false);
  const secret = async () => {
    if (!p.workflowId) return;
    setError("");
    setCopying(true);
    try {
      const r = await postJson<{ secret: string }>(p.session, "/api/workflows/secret", { workflowId: p.workflowId });
      await navigator.clipboard.writeText(r.secret);
      toast("Signing secret copied");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">{p.form && s.kind === "email" ? "Follow-up email" : STEP_KINDS.find((k) => k.kind === s.kind)?.label}</span>
        {s.kind === "email" && s.ai ? <AiMark size={14} /> : null}
        {!p.readOnly ? (
          <IconButton label="Delete" onClick={p.onRemove} className="ml-auto">
            <Trash size={13} />
          </IconButton>
        ) : null}
      </div>
      {p.form ? null : <p className="-mt-3 text-[13px] text-muted">{STEP_LINE[s.kind]}</p>}
      {probs.length ? (
        <ul className="flex flex-col gap-1">
          {probs.map((x) => (
            <li key={x} className="text-[13px] text-butter">
              {x}
            </li>
          ))}
        </ul>
      ) : null}

      {s.kind === "email" ? (
        <>
          {/* One email (docs/workflows.md): the words here, the full design on the Emails canvas. */}
          {isTx(p.body) ? <Switch label="Transactional" on={tx} onChange={(v) => p.onPatch({ tx: v } as Partial<Step>)} disabled={p.readOnly} /> : null}
          {tx ? null : (
          <Group name="From">
            <Select
              value={s.from}
              options={[
                { value: "team", label: "Your team" },
                { value: "owner", label: "Contact owner" },
              ]}
              onChange={(from) => p.onPatch({ from } as Partial<Step>)}
              ariaLabel="From"
              disabled={p.readOnly}
              className="h-9 w-full"
            />
          </Group>
          )}
          <div className="flex flex-col gap-1.5">
            <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
              <FieldName>Subject</FieldName>
              <InsertData disabled={p.readOnly} fields={fields} newField={newField} onInsert={(t) => p.onPatch({ email: { ...s.email, subject: withTag(s.email.subject, t) } } as Partial<Step>)} />
            </div>
            <Input aria-label="Subject" value={s.email.subject} onChange={(e) => p.onPatch({ email: { ...s.email, subject: e.target.value } } as Partial<Step>, "subject")} className="h-9" disabled={p.readOnly} />
            {subject ? <span className="text-[13px] [overflow-wrap:anywhere] text-muted">{subject}</span> : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex min-h-7 flex-wrap items-center gap-2">
              <FieldName className="flex-1">The email</FieldName>
              {samples && s.email.doc ? <Segmented<"sample" | "blanks"> size="sm" label="Show details as" value={shown} onChange={setShown} options={[{ value: "sample", label: "Sample" }, { value: "blanks", label: "Blanks" }]} /> : null}
              {p.changedSinceLive ? <Badge tone="violet">Changed since publish</Badge> : null}
              {p.onEditEmail ? (
                <IconButton label="Open full editor" onClick={p.onEditEmail} className="size-7">
                  <Fit size={14} />
                </IconButton>
              ) : null}
            </div>
            {s.email.doc ? (
              p.kits ? <EmailInPanel doc={s.email.doc} kits={p.kits} onChange={(doc) => p.onPatch({ email: { ...s.email, doc } } as Partial<Step>, "doc")} readOnly={p.readOnly} fields={fields} newField={newField} footer={!tx} sample={samples && shown === "sample" ? samples : undefined} /> : <div className="h-40 rounded-[10px] bg-paper-deep" />
            ) : (
              <EmailForm email={s.email} onChange={(email, key) => p.onPatch({ email } as Partial<Step>, key)} readOnly={p.readOnly} noSubject />
            )}
          </div>
          {!p.readOnly ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => void draft()} busy={busy}>
                <AiMark size={13} /> Rewrite with Tia
              </Button>
              {p.sb ? (
                <Button variant="ghost" onClick={() => setTemplates(true)} disabled={busy}>
                  Templates
                </Button>
              ) : null}
              {templates && p.sb ? (
                <StepTemplates
                  sb={p.sb}
                  session={p.session}
                  ws={p.ws}
                  onMade={(e) => {
                    p.onPatch({ email: { ...s.email, subject: e.subject, preheader: e.preheader, doc: tx ? withoutFooter(e.doc) : e.doc } } as Partial<Step>);
                    setTemplates(false);
                  }}
                  onClose={() => setTemplates(false)}
                />
              ) : null}
            </div>
          ) : null}
          {s.notes?.length ? (
            <div className="flex flex-col gap-1 rounded-lg bg-butter-wash px-3 py-2.5">
              <FieldName>{"Notes for Tia"}</FieldName>
              {s.notes.map((n) => (
                <span key={n} className="text-[13px] text-body">
                  {n}
                </span>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {s.kind === "reply" ? <ReplyStep step={s} onPatch={p.onPatch} readOnly={p.readOnly} form={p.form?.name ?? ""} /> : null}
      {s.kind === "team" ? <TeamStep step={s} onPatch={p.onPatch} readOnly={p.readOnly} names={p.names} /> : null}

      {s.kind === "wait" ? (
        <Segmented
          value={s.date === undefined ? "after" : "before"}
          options={[{ value: "after", label: "Duration" }, { value: "before", label: "Before a date" }]}
          onChange={(v) => p.onPatch((v === "before" ? { date: "", days: 1, hours: 0, at: s.at ?? MORNING, weekday: undefined } : { date: undefined, late: undefined }) as Partial<Step>)}
        />
      ) : null}
      {s.kind === "wait" && s.date !== undefined ? (
        <>
          <Group name="Event date">
            <span className="flex">
              <DatePick label="Event date" value={s.date} min={isoDay(new Date())} onChange={(date) => p.onPatch({ date } as Partial<Step>)} disabled={p.readOnly} />
            </span>
          </Group>
          <Group name="Days before">
            <NumberField label="Days before" value={s.days} min={0} max={365} onChange={(days) => p.onPatch({ days } as Partial<Step>, "days")} className="w-36" disabled={p.readOnly} />
          </Group>
          <Group name="At">
            <Select value={s.at ?? MORNING} options={timeOptions(uses12h(), s.at)} onChange={(at) => p.onPatch({ at } as Partial<Step>)} ariaLabel="At" className="h-9 w-40" disabled={p.readOnly} />
          </Group>
          <Group name="Late contacts">
            <Select value={s.late ?? "end"} options={[{ value: "end", label: "End the workflow" }, { value: "skip", label: "Skip the next email" }]} onChange={(v) => p.onPatch({ late: v === "skip" ? "skip" : undefined } as Partial<Step>)} ariaLabel="Late contacts" className="h-9 w-full" disabled={p.readOnly} />
          </Group>
        </>
      ) : null}
      {s.kind === "wait" && s.date === undefined ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Group name="Days">
              <NumberField label="Days" value={s.days} min={0} max={365} onChange={(days) => p.onPatch({ days } as Partial<Step>, "days")} disabled={p.readOnly} />
            </Group>
            <Group name="Hours">
              <NumberField label="Hours" value={s.hours} min={0} max={23} onChange={(hours) => p.onPatch({ hours } as Partial<Step>, "hours")} disabled={p.readOnly} />
            </Group>
          </div>
          <Group name="Then on">
            <Pills options={WEEK} value={(s.weekday ?? []).map(String)} onChange={(v) => p.onPatch({ weekday: v.length ? v.map(Number).sort() : undefined } as Partial<Step>)} disabled={p.readOnly} />
          </Group>
          <Group name="At">
            <Select
              value={s.at ?? ""}
              options={[{ value: "", label: "Any time" }, ...timeOptions(uses12h(), s.at)]}
              onChange={(at) => p.onPatch({ at: at || undefined } as Partial<Step>)}
              ariaLabel="At"
              className="h-9 w-40"
              disabled={p.readOnly}
            />
          </Group>
        </>
      ) : null}

      {s.kind === "wait_until" ? (
        <>
          <Row name="Until">
            <Select value={s.event} options={EVENTS} onChange={(event) => p.onPatch({ event } as Partial<Step>)} ariaLabel="Until" className="h-9 w-full" disabled={p.readOnly} />
          </Row>
          <Group name="At most, days">
            <NumberField label="Days" value={s.days} min={1} max={365} onChange={(days) => p.onPatch({ days } as Partial<Step>, "days")} className="w-36" disabled={p.readOnly} />
          </Group>
        </>
      ) : null}

      {s.kind === "branch" ? (
        <>
          <Segmented value={s.match} options={[{ value: "all", label: "All of these" }, { value: "any", label: "Any of these" }]} onChange={(match) => p.onPatch({ match } as Partial<Step>)} />
          <Conditions conds={s.conds} custom={p.names.fields} onChange={(conds) => p.onPatch({ conds } as Partial<Step>)} readOnly={p.readOnly} />
        </>
      ) : null}

      {s.kind === "split" ? (
        <Group name="Share on A, %">
          <NumberField label="Percent" value={s.percent} min={1} max={99} onChange={(percent) => p.onPatch({ percent } as Partial<Step>, "pct")} className="w-36" disabled={p.readOnly} />
        </Group>
      ) : null}

      {s.kind === "slack" ? (
        <>
          <Row name="To">
            <Select value={s.to} options={people} onChange={(to) => p.onPatch({ to } as Partial<Step>)} ariaLabel="To" className="h-9 w-full" disabled={p.readOnly} />
          </Row>
          <Group name="Message">
            <textarea aria-label="Message" value={s.text} onChange={(e) => p.onPatch({ text: e.target.value } as Partial<Step>, "text")} className={area} disabled={p.readOnly} />
            <div className="flex flex-wrap justify-end">
              <InsertData disabled={p.readOnly} onInsert={(t) => p.onPatch({ text: withTag(s.text, t) } as Partial<Step>)} />
            </div>
          </Group>
        </>
      ) : null}

      {s.kind === "sms" ? (
        <>
          <Group name="Text">
            <textarea aria-label="Text" value={s.text} onChange={(e) => p.onPatch({ text: e.target.value } as Partial<Step>, "text")} className={area} disabled={p.readOnly} />
            <div className="flex flex-wrap justify-end">
              <InsertData disabled={p.readOnly} onInsert={(t) => p.onPatch({ text: withTag(s.text, t) } as Partial<Step>)} />
            </div>
          </Group>
          <p className="m-0 text-[12px] text-muted">
            {((n) => `${n.count} ${n.count === 1 ? "message" : "messages"}`)(segments(/\bSTOP\b/.test(s.text) ? s.text : `${s.text}\n${STOP_LINE}`))}
          </p>
          <div className="flex min-w-0 items-center justify-between gap-3">
            <span className="text-[13px] text-ink">{"Send an email if the text message fails"}</span>
            <Toggle label="Send an email if the text message fails" on={!!s.fallback} onChange={(v) => p.onPatch({ fallback: v ? { subject: "A message from our team" } : undefined } as Partial<Step>)} disabled={p.readOnly} />
          </div>
          {s.fallback ? (
            <Row name="Email subject">
              <Input value={s.fallback.subject} onChange={(e) => p.onPatch({ fallback: { subject: e.target.value } } as Partial<Step>, "subject")} className="h-9" disabled={p.readOnly} />
            </Row>
          ) : null}
        </>
      ) : null}

      {s.kind === "event" ? (
        <>
          <Row name="Send to">
            <Select
              value={s.source}
              options={(p.names.events ?? []).map((c) => ({ value: c.id, label: c.name }))}
              placeholder={(p.names.events ?? []).length ? "Select a tool" : "Connect Segment, PostHog, Mixpanel or Amplitude first"}
              onChange={(source) => p.onPatch({ source } as Partial<Step>)}
              ariaLabel="Send to"
              className="h-9 w-full"
              disabled={p.readOnly || !(p.names.events ?? []).length}
            />
          </Row>
          <Row name="Event name">
            <Input value={s.name} onChange={(e) => p.onPatch({ name: e.target.value } as Partial<Step>, "name")} placeholder="Form Submitted" className="h-9" disabled={p.readOnly} />
          </Row>
        </>
      ) : null}

      {s.kind === "chat" ? <ChatStep step={s} names={p.names} session={p.session} ws={p.ws} readOnly={p.readOnly} onPatch={p.onPatch} /> : null}

      {s.kind === "whatsapp" ? (
        <>
          <Row name="Template Content SID">
            <Input value={s.template} onChange={(e) => p.onPatch({ template: e.target.value.trim() } as Partial<Step>, "template")} placeholder="HXxxxxxxxx" className="h-9 font-mono text-[13px]" disabled={p.readOnly} />
          </Row>
          {s.vars.map((v, i) => (
            <Row key={i} name={`Variable ${i + 1}`}>
              <div className="flex min-w-0 items-center gap-2">
                <Input value={v} onChange={(e) => p.onPatch({ vars: s.vars.map((x, j) => (j === i ? e.target.value : x)) } as Partial<Step>, `var${i}`)} placeholder="{{first_name|there}}" className="h-9 min-w-0 flex-1" disabled={p.readOnly} />
                <IconButton label={`Remove variable ${i + 1}`} onClick={() => p.onPatch({ vars: s.vars.filter((_, j) => j !== i) } as Partial<Step>)} disabled={p.readOnly}>
                  <Trash size={13} />
                </IconButton>
              </div>
            </Row>
          ))}
          {s.vars.length < 10 ? (
            <Button variant="ghost" size="sm" onClick={() => p.onPatch({ vars: [...s.vars, ""] } as Partial<Step>)} disabled={p.readOnly}>
              <Plus size={13} /> Variable
            </Button>
          ) : null}
        </>
      ) : null}

      {s.kind === "webhook" ? (
        <>
          <Row name="Address">
            <Input value={s.url} onChange={(e) => p.onPatch({ url: e.target.value } as Partial<Step>, "url")} placeholder="https://" className="h-9" disabled={p.readOnly} />
          </Row>
          {p.workflowId ? (
            <Button variant="ghost" busy={copying} onClick={() => void secret()}>
              {copying ? null : <Copy size={13} />} Copy signing secret
            </Button>
          ) : null}
        </>
      ) : null}

      <ErrorNote message={error} />
    </div>
  );
}
