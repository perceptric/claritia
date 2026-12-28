"use client";

// The edit fields of a widget (src/lib/design/email/widgets.ts), from its field list: the writer's edit box and the
// canvas's Element panel both show these, so a new widget needs no screen of its own.

import { useState } from "react";
import { lacksValue, type EmailCond } from "@/lib/design/email/doc";
import { widgetDef, type FieldSpec } from "@/lib/design/email/widgets";
import { Plus, Trash } from "../../Icons";
import { Select } from "../Select";
import { Field, Input, Segmented } from "../ui";

type Props = Record<string, unknown>;
type Cell = { image?: string; alt?: string; url?: string; html?: string };
export type SnippetChoice = { id: string; name: string; kind: "block" | "inline" };
type FieldProps = { spec: FieldSpec; value: unknown; onChange: (v: unknown) => void; snippets?: SnippetChoice[] };

const AREA_ROWS = 4;
const CELL_ROWS = 3;
const DATE_LENGTH = 16;
const MINUTE_MS = 60_000;
const BOX = "w-full resize-y rounded-md bg-card px-3 py-2 text-[14px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint";

// Paragraph breaks in typed words: "a\n\nb" matches; "a\nb" doesn't. https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=a%0A%0Ab
const PARAGRAPHS = /\n\s*\n/;
// One paragraph's tags: "<p>" and "</p>" match; "<b>" doesn't. https://regex101.com/?regex=%3C%5C%2F%3Fp%3E&testString=%3Cp%3Ea%3C%2Fp%3E
const P_TAG = /<\/?p>/g;
// The line breaks the cleaner writes: "<br>" matches; "<b>" doesn't. https://regex101.com/?regex=%3Cbr%3E&testString=a%3Cbr%3Eb
const BR = /<br>/g;
// A paragraph's end, between two of them: "</p><p>" matches; "</p>" alone doesn't. https://regex101.com/?regex=%3C%5C%2Fp%3E%5Cs*%3Cp%3E&testString=%3C%2Fp%3E%3Cp%3E
const BETWEEN = /<\/p>\s*<p>/g;
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
// The characters text must escape in HTML: "<" matches; "a" doesn't. https://regex101.com/?regex=%5B%26%3C%3E%5D&testString=a%20%3C%20b
const UNSAFE = /[&<>]/g;
const toHtml = (text: string) =>
  text
    .split(PARAGRAPHS)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.replace(UNSAFE, (c) => ESCAPES[c]!).split("\n").join("<br>")}</p>`)
    .join("");
const UNESCAPES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };
// The three entities toHtml writes: "&lt;" matches; "&nbsp;" doesn't. https://regex101.com/?regex=%26(amp%7Clt%7Cgt)%3B&testString=a%20%26lt%3B%20b
const ESCAPED = /&(amp|lt|gt);/g;
const toText = (html: string) => html.replace(BETWEEN, "\n\n").replace(BR, "\n").replace(P_TAG, "").replace(ESCAPED, (m) => UNESCAPES[m]!);

/** "2026-12-31T18:00:00.000Z" as the local "2026-12-31 18:00" people type, and back. */
const localWords = (iso: string) => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t - new Date(t).getTimezoneOffset() * MINUTE_MS);
  return d.toISOString().slice(0, DATE_LENGTH).replace("T", " ");
};
const fromLocalWords = (typed: string) => {
  const t = Date.parse(typed.trim().replace(" ", "T"));
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
};

const TextField = ({ spec, value, onChange }: FieldProps) => (
  <Field label={spec.label}>
    <Input value={typeof value === "string" ? value : ""} placeholder={"placeholder" in spec ? spec.placeholder : undefined} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

const AreaField = ({ spec, value, onChange }: FieldProps) => (
  <Field label={spec.label}>
    <textarea rows={AREA_ROWS} className={BOX} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

function DateField({ spec, value, onChange }: FieldProps) {
  const shown = localWords(typeof value === "string" ? value : "");
  return (
    <Field label={spec.label}>
      <Input defaultValue={shown} key={shown} placeholder="2026-12-31 18:00" onBlur={(e) => onChange(fromLocalWords(e.target.value) || value)} />
    </Field>
  );
}

const ChoiceField = ({ spec, value, onChange }: FieldProps) =>
  spec.kind === "choice" ? (
    <Field label={spec.label}>
      <Select<string> value={typeof value === "string" ? value : ""} options={spec.options} onChange={onChange} ariaLabel={spec.label} />
    </Field>
  ) : null;

const LinesField = ({ spec, value, onChange }: FieldProps) => (
  <Field label={spec.label}>
    <textarea
      rows={AREA_ROWS}
      className={BOX}
      placeholder={"placeholder" in spec ? spec.placeholder : undefined}
      value={(Array.isArray(value) ? (value as string[]) : []).join("\n")}
      onChange={(e) => onChange(e.target.value.split("\n"))}
    />
  </Field>
);

const SNIPPET_NONE = "";
const SnippetField = ({ spec, value, onChange, snippets }: FieldProps) => (
  <Field label={spec.label}>
    <Select<string>
      value={typeof value === "string" ? value : SNIPPET_NONE}
      options={(snippets ?? []).filter((x) => x.kind === "block").map((x) => ({ value: x.id, label: x.name }))}
      onChange={onChange}
      ariaLabel={spec.label}
      placeholder="Select a snippet"
    />
  </Field>
);

type CondKind = "plan" | "tags" | "email" | "first_name" | "last_name" | "company" | "title" | "custom";
const COND_KINDS: { value: CondKind; label: string }[] = [
  { value: "plan", label: "Plan" },
  { value: "tags", label: "Tag" },
  { value: "email", label: "Email" },
  { value: "first_name", label: "First name" },
  { value: "last_name", label: "Last name" },
  { value: "company", label: "Company" },
  { value: "title", label: "Job title" },
  { value: "custom", label: "Custom field" },
];
const VALUE_OPS: { value: EmailCond["op"]; label: string }[] = [
  { value: "is", label: "is" },
  { value: "is_not", label: "isn't" },
  { value: "contains", label: "has" },
  { value: "is_set", label: "has a value" },
  { value: "is_not_set", label: "has no value" },
];
const TAG_OPS: { value: EmailCond["op"]; label: string }[] = [
  { value: "contains", label: "has" },
  { value: "not_contains", label: "doesn't have" },
];
const NO_VALUE: EmailCond["op"][] = ["is_set", "is_not_set"];
const FIELD_PREFIX = "field.";
const kindOf = (c: EmailCond): CondKind => (c.field.startsWith(FIELD_PREFIX) ? "custom" : (COND_KINDS.find((k) => k.value === c.field)?.value ?? "plan"));
const FIRST_FIELD: Record<CondKind, EmailCond> = {
  plan: { field: "plan", op: "is", value: "paid" },
  tags: { field: "tags", op: "contains", value: "" },
  email: { field: "email", op: "contains", value: "" },
  first_name: { field: "first_name", op: "is_set" },
  last_name: { field: "last_name", op: "is_set" },
  company: { field: "company", op: "is", value: "" },
  title: { field: "title", op: "is", value: "" },
  custom: { field: "field.", op: "is", value: "" },
};

function CondField({ spec, value, onChange }: FieldProps) {
  const c = (value ?? FIRST_FIELD.plan) as EmailCond;
  const kind = kindOf(c);
  const ops = kind === "tags" ? TAG_OPS : VALUE_OPS;
  const plan = (
    <Segmented<string>
      label="Plan"
      value={c.value === "free" ? "free" : "paid"}
      options={[
        { value: "paid", label: "Paid" },
        { value: "free", label: "Free" },
      ]}
      onChange={(v) => onChange({ field: "plan", op: "is", value: v })}
    />
  );
  const rest = (
    <div className="flex flex-wrap items-center gap-2">
      {kind === "custom" ? <Input aria-label="Field key" className="min-w-0 flex-1" placeholder="favorite_color" value={c.field.slice(FIELD_PREFIX.length)} onChange={(e) => onChange({ ...c, field: `${FIELD_PREFIX}${e.target.value.trim().toLowerCase()}` })} /> : null}
      <Select<string> value={c.op} options={ops} onChange={(op) => onChange({ ...c, op })} ariaLabel="Test" className="w-[132px]" />
      {NO_VALUE.includes(c.op) ? null : <Input aria-label="Value" className="min-w-0 flex-1" value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })} />}
    </div>
  );
  return (
    <Field label={spec.label}>
      <div className="flex flex-col gap-2">
        <Select<CondKind> value={kind} options={COND_KINDS} onChange={(k) => onChange(FIRST_FIELD[k])} ariaLabel="Field" />
        {kind === "plan" ? plan : rest}
        {kind !== "plan" && lacksValue(c) ? <p className="text-[12px] text-warning">Enter a value to send this email.</p> : null}
      </div>
    </Field>
  );
}

/** A column's words as typed; the paragraphs made from them would lose a space or line break being typed. */
function WordsArea({ html, onChange }: { html: string; onChange: (html: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <textarea
      aria-label="Text"
      rows={CELL_ROWS}
      className={BOX}
      value={typed ?? toText(html)}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(toHtml(e.target.value));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function CellsField({ spec, value, onChange }: FieldProps) {
  if (spec.kind !== "cells") return null;
  const cells = (Array.isArray(value) ? value : []) as Cell[];
  const set = (i: number, patch: Cell) => onChange(cells.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <div className="flex flex-col gap-3">
      {cells.map((c, i) => (
        <fieldset key={i} className="flex min-w-0 flex-col gap-2 rounded-lg p-3 shadow-outline">
          <div className="flex items-center justify-between gap-2">
            <legend className="text-[13px] font-medium text-body">Column {i + 1}</legend>
            {cells.length > spec.min ? (
              <button type="button" aria-label={`Remove column ${i + 1}`} onClick={() => onChange(cells.filter((_, j) => j !== i))} className="press flex size-6 items-center justify-center rounded-full text-muted hover:bg-rose-wash hover:text-rose">
                <Trash size={11} />
              </button>
            ) : null}
          </div>
          <Input aria-label="Image URL" placeholder="Image URL (https://)" value={c.image ?? ""} onChange={(e) => set(i, { image: e.target.value.trim() })} />
          <Input aria-label="Link" placeholder="Link (https://)" value={c.url ?? ""} onChange={(e) => set(i, { url: e.target.value.trim() })} />
          <WordsArea html={c.html ?? ""} onChange={(html) => set(i, { html })} />
        </fieldset>
      ))}
      {cells.length < spec.max ? (
        <button type="button" onClick={() => onChange([...cells, { html: "" }])} className="press inline-flex h-7 items-center gap-1 self-start rounded-sm px-2.5 text-[12px] text-ink shadow-chip hover:bg-hover">
          <Plus size={11} /> Column
        </button>
      ) : null}
    </div>
  );
}

const EDITORS: Record<FieldSpec["kind"], (p: FieldProps) => React.ReactNode> = {
  text: TextField,
  url: TextField,
  image: TextField,
  area: AreaField,
  datetime: DateField,
  choice: ChoiceField,
  lines: LinesField,
  cond: CondField,
  cells: CellsField,
  snippet: SnippetField,
};

/** A widget's fields; each change hands back the whole props, read through the widget's own rules on save. */
export function WidgetFields({ kind, value, onChange, snippets }: { kind: string; value: Props; onChange: (props: Props) => void; snippets?: SnippetChoice[] }) {
  const def = widgetDef(kind);
  if (!def) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {def.fields.map((spec) => {
        const Editor = EDITORS[spec.kind];
        const change = (v: unknown) => {
          const named = spec.kind === "snippet" ? { name: snippets?.find((x) => x.id === v)?.name ?? "" } : {};
          onChange({ ...value, [spec.key]: v, ...named });
        };
        return <Editor key={spec.key} spec={spec} value={value[spec.key]} onChange={change} snippets={snippets} />;
      })}
    </div>
  );
}
