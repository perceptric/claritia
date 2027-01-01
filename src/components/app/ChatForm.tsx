"use client";

// A form in Tia's chat (docs/tia-data-plan.md Part 4): what she needs, drawn with the app's own controls under her reply, as
// the Confirm card is. The chat keeps it, so it's still there after a reload; what's typed stays here until it's sent.

import { useEffect, useRef, useState } from "react";
import { readAnswers, type FormField, type FormSpec, type FormValue, type FormValues } from "@/lib/agent/chatForm";
import { optionsOf } from "@/lib/records/fields";
import { X } from "../Icons";
import { DatePick, dayWords } from "./DatePick";
import { FieldName } from "./fieldIcons";
import { Select } from "./Select";
import { Button, Checkbox, ErrorNote, Field, IconButton, Input } from "./ui";

const AREA = "w-full min-w-0 resize-y rounded-md bg-card px-3 py-2 text-[14px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint";
const INPUT_TYPE: Partial<Record<FormField["type"], string>> = { email: "email", phone: "tel" };
const PICK = "h-[36px] w-full";

function Control({ f, value, onChange }: { f: FormField; value: FormValue; onChange: (v: FormValue) => void }) {
  const one = typeof value === "string" ? value : "";
  if (f.type === "checkbox")
    return (
      <Checkbox on={one === "yes"} onChange={(on) => onChange(on ? "yes" : "no")}>
        {f.label}
      </Checkbox>
    );
  if (f.type === "select" || f.type === "multi_select") {
    const many = f.type === "multi_select";
    const options = optionsOf(f).map((o) => ({ value: o.value, label: o.label }));
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldName>{f.label}</FieldName>
        <Select
          ariaLabel={f.label}
          value={one}
          options={many || f.required ? options : [{ value: "", label: "None" }, ...options]}
          onChange={onChange}
          className={PICK}
          {...(many ? { many: { values: Array.isArray(value) ? value : [], onChange } } : {})}
        />
      </div>
    );
  }
  if (f.type === "date")
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldName>{f.label}</FieldName>
        <span className="flex min-w-0 items-center gap-1">
          <DatePick label={f.label} value={one} placeholder={one ? dayWords(one, { year: "numeric", month: "short", day: "numeric" }) : "Select a date"} onChange={onChange} className="h-[36px] min-w-0 flex-1" />
          {one ? (
            <IconButton label={`Clear ${f.label.toLowerCase()}`} onClick={() => onChange("")}>
              <X size={14} />
            </IconButton>
          ) : null}
        </span>
      </div>
    );
  return (
    <Field label={f.label}>
      {f.type === "long_text" ? (
        <textarea rows={3} value={one} onChange={(e) => onChange(e.target.value)} className={AREA} />
      ) : (
        <Input type={INPUT_TYPE[f.type] ?? "text"} inputMode={f.type === "number" ? "decimal" : undefined} value={one} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** The share of the window a form can take and still show whole beside the header and the box. */
const TALL = 0.7;
const WIDE = new Set<FormField["type"]>(["long_text", "checkbox", "multi_select"]);
const empty = (f: FormField): FormValue => (f.type === "multi_select" ? [] : "");

export function ChatForm({ form, big, busy, disabled, error, onError, onSend, onCancel }: { form: FormSpec; big: boolean; busy: boolean; disabled: boolean; /** Why it wasn't saved. */ error: string; onError: (e: string) => void; onSend: (values: FormValues) => void; onCancel: () => void }) {
  const [values, setValues] = useState<FormValues>(() => Object.fromEntries(form.fields.map((f) => [f.key, f.value ?? empty(f)])));
  const box = useRef<HTMLFormElement>(null);
  // A form taller than the chat opens at its first field; one that fits shows whole.
  useEffect(() => {
    const el = box.current!;
    const tall = el.offsetHeight > window.innerHeight * TALL;
    el.scrollIntoView({ block: tall ? "start" : "end" });
  }, []);
  return (
    <form
      ref={box}
      aria-label={form.title}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled) return;
        const read = readAnswers(form, values);
        if ("error" in read) onError(read.error);
        else onSend(read.values);
      }}
      className={`@container mt-4 flex scroll-mt-14 scroll-mb-48 min-w-0 flex-col rounded-xl bg-card shadow-rest ${big ? "ml-9" : ""}`}
    >
      <h3 className="px-4 pt-3.5 text-[16px] font-bold break-words text-ink">{form.title}</h3>
      <div className="grid min-w-0 grid-cols-1 gap-3.5 px-4 py-3.5 @lg:grid-cols-2">
        {form.fields.map((f) => (
          <div key={f.key} className={`min-w-0 ${WIDE.has(f.type) ? "@lg:col-span-2" : ""}`}>
            <Control f={f} value={values[f.key] ?? empty(f)} onChange={(v) => (setValues((was) => ({ ...was, [f.key]: v })), error && onError(""))} />
          </div>
        ))}
      </div>
      <ErrorNote message={error} onClose={() => onError("")} className="mx-4 mb-3.5" />
      <div className="flex min-w-0 flex-wrap gap-2 rounded-b-xl border-t border-line bg-paper px-4 py-2.5">
        <Button type="submit" size={big ? "md" : "sm"} busy={busy} disabled={disabled}>
          {form.ok}
        </Button>
        <Button type="button" size={big ? "md" : "sm"} variant={big ? "plain" : "ghost"} onClick={onCancel} disabled={disabled}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
