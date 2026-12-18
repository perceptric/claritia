"use client";

// Parts of the meeting type editor shared with its one panel (TypePanel.tsx): the draft, places, currencies and the
// booking questions. The second full-page editor was removed (docs/scheduling-simplify-plan.md Part B).

import { useState } from "react";
import { DEFAULT_SETTINGS, type Kind, type Location, type MeetingType, type TypeSettings } from "@/lib/meetings/types";
import { Grip, Trash } from "../../Icons";
import { INPUT, Pick, TagInput } from "../forms/controls";
import { IconButton, Toggle } from "../ui";
import { moveItem } from "./model";
import { type TypeRow } from "./TypesList";
import { hasOptions, QUESTION_TYPES } from "@/lib/meetings/questions";

export type Draft = Pick<MeetingType, "name" | "slug" | "kind" | "hosts" | "settings" | "secret" | "active" | "locked" | "owner_user_id">;

export const POOL_KINDS: Kind[] = ["round_robin", "owner_first", "double"];
export const CURRENCIES = ["usd", "eur", "gbp", "cad", "aud", "chf", "sek", "nok", "dkk", "nzd", "sgd", "jpy", "inr"];
export const PLACES: { value: Location["kind"]; label: string }[] = [
  { value: "google_meet", label: "Google Meet" },
  { value: "teams", label: "Microsoft Teams" },
  { value: "zoom", label: "Zoom" },
  { value: "webex", label: "Webex" },
  { value: "whereby", label: "Whereby" },
  { value: "phone_guest", label: "Phone, guest's number" },
  { value: "phone_host", label: "Phone, your number" },
  { value: "in_person", label: "In person" },
  { value: "link", label: "Custom link" },
];
// What an owner can lock on a managed type, and its section.

export const fresh = (me: string): Draft => ({ name: "", slug: "", kind: "one", hosts: [{ user_id: me }], settings: { ...DEFAULT_SETTINGS }, secret: false, active: true, locked: [], owner_user_id: null });
export const draftOf = (t: TypeRow): Draft => ({ name: t.name, slug: t.slug, kind: t.kind, hosts: t.hosts, settings: { ...DEFAULT_SETTINGS, ...t.settings }, secret: t.secret, active: t.active, locked: t.locked ?? [], owner_user_id: t.owner_user_id });

const Q_TYPES = QUESTION_TYPES.map(({ value, label }) => ({ value, label }));

export function Questions({ value, disabled, onChange }: { value: TypeSettings["questions"]; disabled: boolean; onChange: (v: TypeSettings["questions"]) => void }) {
  const put = (i: number, patch: Partial<TypeSettings["questions"][number]>) => onChange(value.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (from: number, to: number) => onChange(moveItem(value, from, to));
  if (!value.length) return null;
  const canMove = !disabled && value.length > 1;
  return (
    <ul className="flex flex-col gap-2">
      {value.map((q, i) => (
        <li
          key={q.id}
          onDragOver={(e) => {
            if (dragging === null) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging !== null) move(dragging, i);
            setDragging(null);
            setOver(null);
          }}
          className={`anim-rise-sm flex flex-col gap-2 rounded-lg p-2.5 transition-[box-shadow,opacity] duration-[120ms] ${over === i && dragging !== null && dragging !== i ? "shadow-focus" : "shadow-rest"} ${dragging === i ? "opacity-50" : ""}`}
        >
          <span className="flex items-center gap-1.5">
            {canMove ? (
              <span
                role="button"
                tabIndex={0}
                draggable
                aria-label={`Move ${q.label || "question"}. Use the up and down arrow keys.`}
                title="Drag to move"
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", q.id);
                  const card = e.currentTarget.closest("li");
                  if (card) e.dataTransfer.setDragImage(card, 16, 16);
                  setDragging(i);
                }}
                onDragEnd={() => (setDragging(null), setOver(null))}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  const to = e.key === "ArrowUp" ? i - 1 : i + 1;
                  if (to < 0 || to >= value.length) return;
                  move(i, to);
                  const el = e.currentTarget;
                  requestAnimationFrame(() => (el.closest("ul")?.querySelectorAll<HTMLElement>("[draggable]")[to])?.focus());
                }}
                className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-faint outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus active:cursor-grabbing"
              >
                <Grip size={13} />
              </span>
            ) : null}
            <input aria-label="Question" value={q.label} disabled={disabled} placeholder="Question" onChange={(e) => put(i, { label: e.target.value })} className={`${INPUT} flex-1`} />
            {!disabled ? (
              <IconButton label="Remove question" className="size-7" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <Trash size={13} />
              </IconButton>
            ) : null}
          </span>
          <span className="flex items-center gap-2">
            <span className="w-[150px]">
              <Pick label="Answer" value={q.type} options={Q_TYPES} onChange={(type) => !disabled && put(i, { type, ...(hasOptions(type) ? { options: q.options ?? [] } : {}) })} />
            </span>
            <span className="ml-auto flex items-center gap-2 text-[12px] text-muted">
              Required
              <Toggle label="Required" on={q.required} disabled={disabled} onChange={(required) => put(i, { required })} />
            </span>
          </span>
          {hasOptions(q.type) ? <TagInput label="Choices" values={q.options ?? []} placeholder="Add choices" onChange={(options) => !disabled && put(i, { options })} clean={(x) => x.trim().slice(0, 100) || null} /> : null}
        </li>
      ))}
    </ul>
  );
}
