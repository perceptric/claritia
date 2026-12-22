"use client";

// Audiences' columns (docs/redesign-plan.md R2, docs/audiences-clean-plan.md): Person (the name over their email)
// always shows; Status, Engagement, Activity, Tags and Added show to start with; Source, Email check, Lists, Phone,
// Title, Country, Last email and each custom field can be shown too (kept on this computer). The Columns menu ends with Manage fields (Settings › Fields). A
// click on a phone, title or country edits it in place (Enter saves, Escape leaves); the person's sheet edits them
// all, and adds one person by hand.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { Columns, Search, Settings } from "../../Icons";
import { Popover } from "../FilterBar";
import { Wizard } from "../Wizard";
import { PersonPicture } from "../WizardPictures";
import {
  Button,
  Checkbox,
  ErrorNote,
  errorText,
  IconButton,
  Input,
  must,
  postJson,
} from "../ui";

type BuiltIn =
  | "status"
  | "engagement"
  | "activity"
  | "tags"
  | "source"
  | "added"
  | "check"
  | "lists"
  | "phone"
  | "title"
  | "country"
  | "last_email";
/** A built-in column, or a custom field's (`f:` and its key). */
export type ColKey = BuiltIn | `f:${string}`;
export const OPTIONAL: { key: BuiltIn; label: string }[] = [
  { key: "status", label: "Status" },
  { key: "engagement", label: "Engagement" },
  { key: "activity", label: "Activity" },
  { key: "tags", label: "Tags" },
  { key: "source", label: "Source" },
  { key: "added", label: "Added" },
  { key: "check", label: "Email check" },
  { key: "lists", label: "Lists" },
  { key: "phone", label: "Phone" },
  { key: "title", label: "Title" },
  { key: "country", label: "Country" },
  { key: "last_email", label: "Last email" },
];
const DEFAULT: ColKey[] = ["status", "engagement", "activity", "tags", "added"];
/** Columns added after people had picked theirs: shown once, then theirs to hide. */
const ADDED_LATER: ColKey[] = ["engagement", "activity"];
const KEY = "claritia:audience-columns-2";
const OLD_KEY = "claritia:audience-columns";
const isCol = (k: unknown): k is ColKey =>
  typeof k === "string" &&
  (k.startsWith("f:") || OPTIONAL.some((o) => o.key === k));

/** The optional columns shown, kept on this computer. */
export function useColumns(): [Set<ColKey>, (k: ColKey) => void] {
  const [on, setOn] = useState<Set<ColKey>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
      if (Array.isArray(raw)) return new Set(raw.filter(isCol));
      const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null") as unknown;
      if (Array.isArray(old)) return new Set([...old.filter(isCol), ...ADDED_LATER]);
    } catch {}
    return new Set(DEFAULT);
  });
  const toggle = (k: ColKey) =>
    setOn((s) => {
      const next = new Set(s);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      try {
        localStorage.setItem(KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  return [on, toggle];
}

/** The search box over a table: a magnifier, then the words. */
export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex h-8 min-w-0 flex-[0_1_240px] items-center gap-2 rounded-md bg-card px-2.5 text-muted shadow-input">
      <Search size={14} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  );
}

/** The Columns button and its menu: built-in columns, then custom fields, then Manage fields. */
export function ColumnsMenu({
  on,
  toggle,
  fields,
  onManage,
}: {
  on: Set<ColKey>;
  toggle: (k: ColKey) => void;
  fields: { key: string; label: string }[];
  onManage: () => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const all: { key: ColKey; label: string }[] = [
    ...OPTIONAL,
    ...fields.map((f) => ({ key: `f:${f.key}` as const, label: f.label })),
  ];
  return (
    <>
      <IconButton
        label="Columns"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        className="rounded-sm"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Columns size={16} />
      </IconButton>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={232}>
          <div role="menu" aria-label="Columns" className="flex flex-col p-1">
            <span className="px-2 py-1.5 text-[12px] font-medium text-muted">
              Columns
            </span>
            {all.map((o) => (
              <Checkbox
                key={o.key}
                on={on.has(o.key)}
                onChange={() => toggle(o.key)}
                className="min-h-8 w-full rounded-md px-2 py-1.5 hover:bg-hover"
              >
                {o.label}
              </Checkbox>
            ))}
            <hr className="mx-1 my-1 border-0 border-t border-line" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAnchor(null);
                onManage();
              }}
              className="flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-ink hover:bg-hover"
            >
              <Settings size={14} /> Manage fields
            </button>
          </div>
        </Popover>
      ) : null}
    </>
  );
}

export type EditField =
  | "first_name"
  | "last_name"
  | "phone"
  | "title"
  | "country";
/** The longest each field may be, in characters. */
const NAME_MAX = 100;
const PHONE_MAX = 50;
const TITLE_MAX = 120;
const COUNTRY_MAX = 2;
const EMAIL_MAX = 254;
const MAX: Record<EditField, number> = {
  first_name: NAME_MAX,
  last_name: NAME_MAX,
  phone: PHONE_MAX,
  title: TITLE_MAX,
  country: COUNTRY_MAX,
};
// A two-letter country code. Matches "US"; rejects "USA" and "u1".
// https://regex101.com/?regex=%5E%5BA-Z%5D%7B2%7D%24&testString=US
const COUNTRY = /^[A-Z]{2}$/;
// Something that looks like an email: text, an @, text, a dot, text, no spaces. Matches "ana@x.io"; rejects "ana@x"
// and "a b@x.io". https://regex101.com/?regex=%5E%5CS%2B%40%5CS%2B%5C.%5CS%2B%24&testString=ana%40x.io
const EMAIL = /^\S+@\S+\.\S+$/;
/** What adding someone by hand says: held for an owner, added, or already here. */
function addedWord(r: { added: number; held: number }): string {
  if (r.held) return "Waiting for an owner to add them";
  return r.added ? "Person added" : "Already here";
}

/** A cell that turns into a box on click. Saving an unchanged value does nothing. */
export function EditCell({
  value,
  field,
  label,
  onSave,
}: {
  value: string | null;
  field: EditField;
  label: string;
  onSave: (v: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) box.current?.select();
  }, [editing]);
  const save = async () => {
    const v = field === "country" ? text.trim().toUpperCase() : text.trim();
    if (v === (value ?? "")) return setEditing(false);
    setBusy(true);
    try {
      await onSave(v);
      setEditing(false);
    } catch {
      // The page shows the error; the box stays open with what was typed.
    } finally {
      setBusy(false);
    }
  };
  if (editing)
    return (
      <input
        ref={box}
        value={text}
        size={1}
        maxLength={MAX[field]}
        disabled={busy}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void save();
          if (e.key === "Escape") {
            setText(value ?? "");
            setEditing(false);
          }
        }}
        className="-mx-2 h-8 w-[calc(100%+16px)] min-w-24 bg-transparent px-2 text-[13px] text-ink outline-none"
      />
    );
  return (
    <button
      type="button"
      data-edit-cell={field}
      onClick={() => {
        setText(value ?? "");
        setEditing(true);
      }}
      aria-label={`${label}: ${value || "empty"}. Edit`}
      className="group -mx-2 flex min-h-8 w-[calc(100%+16px)] cursor-text items-center px-2 text-left text-[13px] break-words text-ink"
    >
      {value || <span className="text-faint opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-visible:opacity-100">Add</span>}
    </button>
  );
}

export type PersonRow = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  title: string | null;
  country: string | null;
};

/** The sheet's title: the person's name or email, or Add a person (to the list shown). */
function sheetTitle(person: PersonRow | null, list: { name: string } | null): string {
  if (person) return [person.first_name, person.last_name].filter(Boolean).join(" ") || person.email;
  return list ? `Add a person to ${list.name}` : "Add a person";
}

/**
 * One person's details: edit everything but the email, or add a new person (on the list shown, if any). A new
 * person goes through the import route, so consent, throwaway addresses and owners' review work as for an import.
 */
export function PersonSheet({
  sb,
  session,
  ws,
  person,
  list,
  onClose,
  onSaved,
}: {
  sb: SupabaseClient;
  session: Session;
  ws: string;
  person: PersonRow | null;
  list: { id: string; name: string } | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState({
    first_name: person?.first_name ?? "",
    last_name: person?.last_name ?? "",
    email: person?.email ?? "",
    phone: person?.phone ?? "",
    title: person?.title ?? "",
    country: person?.country ?? "",
  });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const go = async () => {
    setError("");
    const country = f.country.trim().toUpperCase();
    if (country && !COUNTRY.test(country))
      return setError("Use a two-letter country code, like US.");
    if (!person && !EMAIL.test(f.email.trim()))
      return setError("Add a valid email.");
    setBusy(true);
    try {
      if (person) {
        must(
          await sb.rpc("audience_person_update", {
            p_ws: ws,
            p_id: person.id,
            p_patch: {
              first_name: f.first_name,
              last_name: f.last_name,
              phone: f.phone,
              title: f.title,
              country,
            },
          }),
        );
        onSaved("Saved");
      } else {
        const r = await postJson<{
          added: number;
          held: number;
          created?: number;
        }>(session, "/api/emails/import", {
          workspaceId: ws,
          listId: list?.id ?? null,
          consent,
          rows: [
            {
              email: f.email.trim(),
              first_name: f.first_name.trim(),
              last_name: f.last_name.trim(),
              phone: f.phone.trim(),
              title: f.title.trim(),
              country,
            },
          ],
        });
        onSaved(addedWord(r));
      }
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const row = (
    k: keyof typeof f,
    label: string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12px] font-medium text-muted">{label}</span>
      <Input value={f[k]} onChange={set(k)} {...extra} />
    </label>
  );
  return (
    <Wizard
      title={sheetTitle(person, list)}
      stage={
        <PersonPicture
          name={`${f.first_name} ${f.last_name}`.trim()}
          lines={[
            { label: "Email", value: person?.email ?? f.email },
            { label: "Phone", value: f.phone },
            { label: "Title", value: f.title },
            { label: "Country", value: f.country },
          ]}
        />
      }
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void go()} busy={busy}>
            {person ? "Save" : "Add person"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {row("first_name", "First name", { maxLength: NAME_MAX, autoFocus: true })}
          {row("last_name", "Last name", { maxLength: NAME_MAX })}
        </div>
        {person ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted">Email</span>
            <span className="text-[13.5px] wrap-anywhere text-ink">
              {person.email}
            </span>
          </div>
        ) : (
          row("email", "Email", {
            type: "email",
            inputMode: "email",
            maxLength: EMAIL_MAX,
          })
        )}
        {row("phone", "Phone", { inputMode: "tel", maxLength: PHONE_MAX })}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
          {row("title", "Title", { maxLength: TITLE_MAX })}
          {row("country", "Country", { maxLength: COUNTRY_MAX, placeholder: "US" })}
        </div>
        {person ? null : (
          <Checkbox on={consent} onChange={setConsent}>
            They agreed to get email from us
          </Checkbox>
        )}
        <ErrorNote message={error} />
      </div>
    </Wizard>
  );
}
