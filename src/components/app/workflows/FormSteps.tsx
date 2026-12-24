"use client";

// The panel of a form's own workflow (234): what gets sent, and the settings of its two emails, the thank-you to the
// person and the one to the team. Labels and controls, with the thank-you shown as the person gets it.

import { useState } from "react";
import { merge, cleanTo } from "@/lib/forms/notify";
import { STEP_TITLE, stepDetail, type Names as WordNames } from "@/lib/workflows/explain";
import type { Body, Step } from "@/lib/workflows/types";
import { ChevronRight } from "../../Icons";
import { FieldName } from "../fieldIcons";
import { Select } from "../Select";
import { Input, Toggle } from "../ui";
import { StepIcon } from "./Flow";
import { InsertData } from "./Inspector";
import type { Names } from "./model";

type Reply = Extract<Step, { kind: "reply" }>;
type Team = Extract<Step, { kind: "team" }>;
type P<S> = { step: S; onPatch: (patch: Partial<Step>, key?: string) => void; readOnly: boolean };

const area = "min-h-44 w-full rounded-md bg-card shadow-input px-3 py-2 text-[14px] leading-relaxed text-ink outline-none";
const PERSON = [
  { tag: "first_name|there", label: "First name" },
  { tag: "company", label: "Company" },
  { tag: "form", label: "Form name" },
];
const TEAM = [
  { tag: "name", label: "Name" },
  { tag: "email", label: "Email" },
  { tag: "company", label: "Company" },
  { tag: "form", label: "Form name" },
];
const SAMPLE = { first_name: "Maya", name: "Maya Chen", email: "maya@example.com", company: "Acme" };
const add = (text: string, tag: string) => `${text}${text && !/\s$/.test(text) ? " " : ""}${tag}`;

function SwitchRow({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 text-[13px] text-ink">
      <span>{label}</span>
      <Toggle label={label} on={on} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export function ReplyStep({ step: s, onPatch, readOnly, form }: P<Reply> & { form: string }) {
  const lead = { ...SAMPLE, form };
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <FieldName>Subject</FieldName>
          <InsertData disabled={readOnly} fields={PERSON} onInsert={(t) => onPatch({ subject: add(s.subject, t) } as Partial<Step>)} />
        </div>
        <Input aria-label="Subject" value={s.subject} onChange={(e) => onPatch({ subject: e.target.value } as Partial<Step>, "subject")} className="h-9" disabled={readOnly} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <FieldName>Message</FieldName>
          <InsertData disabled={readOnly} fields={PERSON} onInsert={(t) => onPatch({ body: add(s.body, t) } as Partial<Step>)} />
        </div>
        <textarea aria-label="Message" value={s.body} onChange={(e) => onPatch({ body: e.target.value } as Partial<Step>, "body")} className={area} disabled={readOnly} />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldName>From</FieldName>
        <Select
          value={s.from}
          options={[
            { value: "team", label: "Your team" },
            { value: "owner", label: "Contact owner" },
          ]}
          onChange={(from) => onPatch({ from } as Partial<Step>)}
          ariaLabel="From"
          disabled={readOnly}
          className="h-9 w-full"
        />
      </div>
      <SwitchRow label="Business emails only" on={s.workOnly} onChange={(workOnly) => onPatch({ workOnly } as Partial<Step>)} disabled={readOnly} />
      <div className="flex flex-col gap-1.5">
        <FieldName>Preview</FieldName>
        <div className="flex flex-col gap-3 rounded-[10px] bg-paper p-4 text-[14px] leading-relaxed text-body shadow-rest" data-reply-preview="">
          <span className="border-b border-line pb-3 font-semibold break-words text-ink">{merge(s.subject, lead) || "No subject"}</span>
          {merge(s.body, lead)
            .split(/\n{2,}/)
            .filter((x) => x.trim())
            .map((x, i) => (
              <p key={i} className="m-0 break-words whitespace-pre-line">
                {x}
              </p>
            ))}
        </div>
      </div>
    </>
  );
}

export function TeamStep({ step: s, onPatch, readOnly, names }: P<Team> & { names: Names }) {
  const mates = names.members.filter((m) => m.email);
  const isMate = (to: string) => mates.some((m) => m.email.toLowerCase() === to);
  const others = s.to.filter((x) => !isMate(x));
  const [typed, setTyped] = useState(others.join(", "));
  const wrong = typed.split(/[\s,;]+/).filter((x) => x && !cleanTo([x]).length)[0];
  const set = (to: string[]) => onPatch({ to: cleanTo(to) } as Partial<Step>, "to");
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <FieldName>Send to</FieldName>
        <div className="flex flex-wrap gap-1.5">
          {mates.map((m) => {
            const mail = m.email.toLowerCase();
            const on = s.to.includes(mail);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                title={m.email}
                disabled={readOnly}
                onClick={() => set(on ? s.to.filter((x) => x !== mail) : [...s.to, mail])}
                className={`press inline-flex min-h-7 items-center rounded-sm px-2.5 text-[13px] font-medium disabled:opacity-60 ${on ? "bg-tile text-ink shadow-picked" : "bg-card text-body shadow-chip hover:text-ink"}`}
              >
                {m.name || m.email}
              </button>
            );
          })}
        </div>
        <Input
          aria-label="Additional recipients"
          placeholder="Additional recipients"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            set([...s.to.filter(isMate), ...e.target.value.split(/[\s,;]+/)]);
          }}
          className="h-9"
          disabled={readOnly}
        />
        {wrong ? <span className="text-[13px] break-words text-butter">Complete this address: {wrong}</span> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <FieldName>Subject</FieldName>
          <InsertData disabled={readOnly} fields={TEAM} onInsert={(t) => onPatch({ subject: add(s.subject, t) } as Partial<Step>)} />
        </div>
        <Input aria-label="Subject" value={s.subject} onChange={(e) => onPatch({ subject: e.target.value } as Partial<Step>, "subject")} className="h-9" disabled={readOnly} />
      </div>
      <SwitchRow label="Include all submission data" on={s.answers} onChange={(answers) => onPatch({ answers } as Partial<Step>)} disabled={readOnly} />
    </>
  );
}

/** With no step picked: every step in order, each a button to its settings. */
export function FormFlowPanel({ body, words, waiting, onSelect }: { body: Body; words: WordNames; /** The form was never published. */ waiting: boolean; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-3" data-form-flow="">
      <h2 className="m-0 text-[16px] font-semibold tracking-[-0.02em] text-ink">Emails</h2>
      {waiting ? <p className="m-0 -mt-2 text-[13px] text-muted">Activates when the form is published</p> : null}
      {body.steps.length ? (
        <div className="flex flex-col gap-2">
          {body.steps.map((s) => (
            <button key={s.id} type="button" onClick={() => onSelect(s.id)} className="press flex min-h-14 items-center gap-3 rounded-xl bg-card px-3.5 py-2.5 text-left shadow-rest hover:shadow-hover">
              <StepIcon kind={s.kind} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[14px] font-medium text-ink">{s.kind === "email" ? "Follow-up email" : STEP_TITLE[s.kind]}</span>
                <span className="text-[13px] [overflow-wrap:anywhere] text-muted">{stepDetail(s, words)}</span>
              </span>
              <ChevronRight size={14} className="shrink-0 text-faint" />
            </button>
          ))}
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">Select + to add a step</p>
      )}
    </div>
  );
}
