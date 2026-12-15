"use client";

// The format bar above a block being typed in (docs/email-canvas-b3.md section 3): Bold, Italic, Underline, Strike,
// Link, Merge value and Clear for text; Merge value alone for headings, buttons, lists and quotes. Its buttons never
// take focus, so the caret stays in the email. A transactional email's bar has Data in place of Merge value
// (docs/transactional-newsletter-v4-plan.md T5): person fields and the sample event's values, opened also by typing {
// or %.

import { useEffect, useRef, useState } from "react";
import type { TypeMode } from "@/lib/design/email/typing";
import { Bolt, Link, User } from "../../../Icons";
import { Popover } from "../../FilterBar";
import type { Marks } from "./useTyping";

const MERGE: { tag: string; label: string }[] = [
  { tag: "first_name", label: "First name" },
  { tag: "last_name", label: "Last name" },
  { tag: "company", label: "Company" },
  { tag: "title", label: "Job title" },
];
const keep = (e: React.MouseEvent | React.PointerEvent) => e.preventDefault();

export function FormatBar({
  box,
  below,
  mode,
  marks,
  onExec,
  onLink,
  onInsert,
  fields = MERGE,
  dataFields,
  menu = null,
  onMenuDone,
}: {
  box: { left: number; top: number; width: number; height: number };
  below: boolean;
  mode: TypeMode;
  marks: Marks;
  onExec: (cmd: "bold" | "italic" | "underline" | "strikeThrough" | "removeFormat") => void;
  onLink: () => void;
  onInsert: (text: string, back?: number) => void;
  /** The merge values Insert offers: a contact's, or a System email's meeting fields. */
  fields?: { tag: string; label: string }[];
  /** A transactional email's event values ({{event.order}}): the bar shows Data with both groups. */
  dataFields?: { tag: string; label: string }[];
  /** The menu opened by typing { (person) or %: one group, and the letter typed goes with the pick. */
  menu?: "person" | "event" | null;
  onMenuDone?: () => void;
}) {
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const mergeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (menu && mergeBtn.current) setOpen(mergeBtn.current);
  }, [menu]);
  const close = () => {
    setOpen(null);
    onMenuDone?.();
  };
  const groups = [
    { id: "person" as const, label: "Person", items: fields },
    ...(dataFields ? [{ id: "event" as const, label: "Event", items: dataFields }] : []),
  ].filter((g) => !menu || g.id === menu);
  const titled = groups.length > 1;
  const btn = (label: string, keys: string, on: boolean, run: () => void, face: React.ReactNode) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={keys ? `${label} (${keys})` : label}
      onMouseDown={keep}
      onClick={run}
      className={`flex size-7 items-center justify-center rounded-full text-[13px] transition-colors duration-[140ms] ${on ? "bg-signal-pale text-signal-text" : "text-body hover:bg-hover hover:text-ink"}`}
    >
      {face}
    </button>
  );
  const rich = mode === "rich";
  return (
    <div
      data-canvas-ui=""
      data-typing-keep=""
      role="toolbar"
      aria-label="Text format"
      className="anim-rise-sm pointer-events-auto absolute flex items-center gap-0.5 rounded-full bg-card p-0.5 shadow-float"
      style={{ left: box.left, top: below ? box.top + box.height + 6 : box.top - 36 }}
    >
      {rich ? (
        <>
          {btn("Bold", "⌘B", marks.bold, () => onExec("bold"), <b>B</b>)}
          {btn("Italic", "⌘I", marks.italic, () => onExec("italic"), <i>I</i>)}
          {btn("Underline", "⌘U", marks.underline, () => onExec("underline"), <u>U</u>)}
          {btn("Strikethrough", "⇧⌘X", marks.strike, () => onExec("strikeThrough"), <s>S</s>)}
          {btn(marks.link ? "Change the link" : "Link", "⌘K", marks.link, onLink, <Link size={13} />)}
          <span className="mx-0.5 h-4 w-px bg-line" />
        </>
      ) : null}
      <button ref={mergeBtn} type="button" aria-label={dataFields ? "Data" : "Merge value"} title={dataFields ? "Data" : "Merge value"} aria-haspopup="menu" onMouseDown={keep} onClick={(e) => (open ? close() : setOpen(e.currentTarget))} className="flex h-7 items-center gap-1 rounded-sm px-2 text-[12.5px] font-medium text-body hover:bg-hover hover:text-ink">
        {dataFields ? <Bolt size={13} /> : <User size={13} />}
        {dataFields ? "Data" : "Merge value"}
      </button>
      {rich ? (
        <>
          <span className="mx-0.5 h-4 w-px bg-line" />
          {btn("Clear formatting", "", false, () => onExec("removeFormat"), (
            <span className="text-[12px]">
              T<sub className="text-[9px]">x</sub>
            </span>
          ))}
        </>
      ) : null}
      {open ? (
        <Popover anchor={open} onClose={close} width={200}>
          <div role="menu" data-typing-keep="" data-canvas-ui="" className="flex max-h-[320px] flex-col overflow-y-auto p-1">
            {groups.map((g) => (
              <div key={g.id} role="group" aria-label={g.label} className="flex flex-col">
                {titled ? <span className="px-2.5 pt-1.5 pb-1 text-[11.5px] font-medium text-muted">{g.label}</span> : null}
                {g.items.length ? null : <span className="px-2.5 py-1.5 text-[12.5px] text-muted">Add values to the sample event</span>}
                {g.items.map((m) => (
                  <button
                    key={m.tag}
                    type="button"
                    role="menuitem"
                    onMouseDown={keep}
                    onClick={() => {
                      const back = menu ? 1 : 0;
                      close();
                      onInsert(`{{${m.tag}}}`, back);
                    }}
                    className="flex min-h-8 min-w-0 items-center rounded-md px-2.5 text-left text-[13px] text-ink [overflow-wrap:anywhere] hover:bg-hover"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
