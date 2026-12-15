"use client";

// The right-hand panel of the landing page editor: the picked block's words and choices. Each field changes the page
// as you type (one undo step a field); links, forms and meetings are picked from menus.

import { useRef, useState } from "react";
import { Upload } from "../../Icons";
import { Select } from "../Select";
import { Button, Field, Input, errorText, type ViewProps } from "../ui";
import { UserError } from "@/lib/errors";
import {
  BODY_MAX,
  LINE_MAX,
  LINK_BOOKING,
  LINK_FORM,
  SHORT_MAX,
  blockLabel,
  cleanLink,
  cleanUrl,
  type Block,
  type BlockOf,
  type Link,
  type Point,
} from "@/lib/pages/blocks";
import type { Pickable } from "./data";

export type Patch = (change: Partial<Block>, field: string) => void;
type Common = Pick<ViewProps, "session" | "ws" | "navigate"> & { forms: Pickable[]; meetings: Pickable[]; signups?: Pickable[] };

const AREA = "w-full resize-y rounded-md bg-card px-3 py-2 text-[13.5px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint";

function Text({ label, value, onChange, max, placeholder, rows = 0 }: { label: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string; rows?: number }) {
  return (
    <Field label={label}>
      {rows > 0 ? (
        <textarea value={value} maxLength={max} rows={rows} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={AREA} />
      ) : (
        <Input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

type LinkMode = "none" | "form" | "booking" | "web";
const modeOf = (link: Link): LinkMode => {
  if (link === LINK_FORM) return "form";
  if (link === LINK_BOOKING) return "booking";
  return link ? "web" : "none";
};
const LINK_OPTIONS: { value: LinkMode; label: string }[] = [
  { value: "form", label: "The form on this page" },
  { value: "booking", label: "The booking block on this page" },
  { value: "web", label: "A web address" },
  { value: "none", label: "Nowhere yet" },
];

/** Where a button goes: the page's form, its booking block, or a web address typed in. */
function LinkField({ link, onChange }: { link: Link; onChange: (v: Link) => void }) {
  const [mode, setMode] = useState<LinkMode>(modeOf(link));
  const [text, setText] = useState(modeOf(link) === "web" ? link : "");
  const [error, setError] = useState("");
  const pick = (m: LinkMode) => {
    setMode(m);
    setError("");
    if (m === "form") onChange(LINK_FORM);
    if (m === "booking") onChange(LINK_BOOKING);
    if (m === "none") onChange("");
    if (m === "web") onChange(cleanUrl(text));
  };
  const commit = () => {
    const url = cleanLink(text);
    setError(text.trim() && !url ? "Enter a web address, like example.com." : "");
    onChange(url);
  };
  return (
    <Field label="Goes to">
      <div className="flex min-w-0 flex-col gap-2">
        <Select value={mode} options={LINK_OPTIONS} onChange={pick} ariaLabel="Where the button goes" />
        {mode === "web" ? (
          <Input value={text} placeholder="https://example.com" maxLength={2000} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} aria-label="Web address" />
        ) : null}
        {error ? <p className="text-[12.5px] text-rose">{error}</p> : null}
      </div>
    </Field>
  );
}

/** A menu of the team's forms or meetings, or a line and a button to make the first one. */
function Picker({ label, value, items, empty, make, onChange, offHint }: { label: string; value: string; items: Pickable[]; empty: string; make: { label: string; run: () => void }; onChange: (id: string) => void; offHint: string }) {
  if (items.length === 0)
    return (
      <Field label={label}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">{empty}</span>
          <Button size="sm" variant="ghost" onClick={make.run}>
            {make.label}
          </Button>
        </div>
      </Field>
    );
  return (
    <Field label={label}>
      <Select value={value} options={items.map((i) => ({ value: i.id, label: i.name, hint: i.live ? undefined : offHint }))} onChange={onChange} ariaLabel={label} placeholder={`Pick a ${label.toLowerCase()}`} />
    </Field>
  );
}

function PictureFields({ b, patch, session, ws }: { b: BlockOf<"picture">; patch: Patch } & Common) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState(b.url);
  const upload = async (f: File) => {
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("workspaceId", ws.id);
      body.append("file", f, f.name);
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !out.url) throw new UserError(out.error ?? "The picture didn't upload. Try again.");
      setUrl(out.url);
      patch({ url: out.url }, "url");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  const commit = () => {
    const clean = cleanUrl(url);
    setError(url.trim() && !clean ? "Enter a web address, like https://example.com/photo.jpg." : "");
    patch({ url: clean }, "url");
  };
  return (
    <>
      <Field label="Picture">
        <div className="flex min-w-0 flex-col gap-2">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <Button variant="ghost" size="sm" busy={busy} onClick={() => file.current?.click()} className="self-start">
            <Upload size={14} /> Upload
          </Button>
          <Input value={url} placeholder="Or paste its web address" maxLength={2000} onChange={(e) => setUrl(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} aria-label="Picture's web address" />
          {error ? <p className="text-[12.5px] text-rose">{error}</p> : null}
        </div>
      </Field>
      <Text label="What it shows" value={b.alt} max={LINE_MAX} onChange={(v) => patch({ alt: v }, "alt")} placeholder="For people who can't see it" />
      <Text label="Caption" value={b.caption} max={LINE_MAX} onChange={(v) => patch({ caption: v }, "caption")} />
    </>
  );
}

function PointsFields({ b, patch }: { b: BlockOf<"points">; patch: Patch }) {
  const setPoint = (i: number, change: Partial<Point>, field: string) => patch({ points: b.points.map((p, j) => (j === i ? { ...p, ...change } : p)) }, `${field}${i}`);
  return (
    <>
      <Text label="Heading" value={b.heading} max={SHORT_MAX} onChange={(v) => patch({ heading: v }, "heading")} />
      {b.points.map((p, i) => (
        <div key={i} className="flex min-w-0 flex-col gap-3 rounded-lg bg-paper p-3">
          <Text label={`Point ${i + 1}`} value={p.title} max={SHORT_MAX} onChange={(v) => setPoint(i, { title: v }, "title")} />
          <Text label="Line" value={p.body} max={LINE_MAX} rows={2} onChange={(v) => setPoint(i, { body: v }, "body")} />
        </div>
      ))}
    </>
  );
}

function Fields({ block: b, patch, ...c }: { block: Block; patch: Patch } & Common) {
  const heading = (stand?: string) => <Text label="Heading" value={"heading" in b ? b.heading : ""} max={SHORT_MAX} placeholder={stand} onChange={(v) => patch({ heading: v }, "heading")} />;
  const line = <Text label="Line" value={"line" in b ? b.line : ""} max={LINE_MAX} rows={2} onChange={(v) => patch({ line: v }, "line")} />;
  if (b.type === "hero")
    return (
      <>
        {heading()}
        {line}
        <Text label="Button" value={b.button} max={SHORT_MAX} onChange={(v) => patch({ button: v }, "button")} />
        <LinkField link={b.link} onChange={(v) => patch({ link: v }, "link")} />
      </>
    );
  if (b.type === "text")
    return (
      <>
        {heading("Optional")}
        <Text label="Words" value={b.body} max={BODY_MAX} rows={8} onChange={(v) => patch({ body: v }, "body")} />
      </>
    );
  if (b.type === "picture") return <PictureFields b={b} patch={patch} {...c} />;
  if (b.type === "points") return <PointsFields b={b} patch={patch} />;
  if (b.type === "quote")
    return (
      <>
        <Text label="Quote" value={b.quote} max={BODY_MAX} rows={4} onChange={(v) => patch({ quote: v }, "quote")} />
        <Text label="Name" value={b.name} max={SHORT_MAX} onChange={(v) => patch({ name: v }, "name")} />
        <Text label="Role" value={b.role} max={SHORT_MAX} onChange={(v) => patch({ role: v }, "role")} />
      </>
    );
  if (b.type === "form")
    return (
      <>
        <Picker label="Form" value={b.formId} items={c.forms} empty="No forms yet." offHint="Not published" make={{ label: "Open Forms", run: () => c.navigate("forms") }} onChange={(id) => patch({ formId: id }, "formId")} />
        {heading()}
        {line}
      </>
    );
  if (b.type === "booking")
    return (
      <>
        <Picker label="Meeting" value={b.meetingTypeId} items={c.meetings} empty="No meetings yet." offHint="Turned off" make={{ label: "Open Meeting types", run: () => c.navigate("scheduling", "types") }} onChange={(id) => patch({ meetingTypeId: id }, "meetingTypeId")} />
        {heading()}
        {line}
        <Text label="Button" value={b.button} max={SHORT_MAX} onChange={(v) => patch({ button: v }, "button")} />
      </>
    );
  if (b.type === "newsletter")
    return (
      <>
        <Picker label="Signup form" value={b.formId} items={c.signups ?? []} empty="No signup forms yet." offHint="" make={{ label: "Open Newsletters", run: () => c.navigate("emails", "newsletters") }} onChange={(id) => patch({ formId: id }, "formId")} />
        {heading()}
        {line}
      </>
    );
  if (b.type === "button")
    return (
      <>
        <Text label="Words" value={b.label} max={SHORT_MAX} onChange={(v) => patch({ label: v }, "label")} />
        <LinkField link={b.link} onChange={(v) => patch({ link: v }, "link")} />
      </>
    );
  return <Text label="Words" value={b.text} max={LINE_MAX} placeholder={`© ${new Date().getFullYear()} ${c.ws.name}`} onChange={(v) => patch({ text: v }, "text")} />;
}

/** The picked block's settings. Keyed by the block's id where it's used, so each block starts fresh. */
export function BlockSettings(props: { block: Block; patch: Patch } & Common) {
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4">
      <h2 className="text-[13.5px] font-medium text-ink">{blockLabel(props.block.type)}</h2>
      <Fields {...props} />
    </div>
  );
}
