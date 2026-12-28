"use client";

// The editor's settings, on the right (docs/email-editor-framer.md): what's picked and where it sits, Apply to (this
// element, one of its saved styles or every one on the brand), Hover for buttons and links, then groups that open and
// close. The screen and dark mode follow the board and the top bar, and a tag says when they're Phone or Dark. Numbers drag, colors open a picker with the brand's own, fills can be a color, a gradient or a
// picture, and spacing sits on a drawing of the box. Several picked parts take a setting together. What some mail apps
// leave out says so, with what people see instead. Every group writes through src/lib/design/email/edit.ts.

import { useRef, useState } from "react";
import { literal } from "@/lib/design/cascade";
import type { Level } from "@/lib/design/edit";
import type { EmailDoc } from "@/lib/design/email/doc";
import type { EmailEdit } from "@/lib/design/email/edit";
import { sharedKind } from "@/lib/design/email/many";
import { findEl } from "@/lib/design/email/ops";
import { emailPartDef, emailPartsOf, type EmailPartKey } from "@/lib/design/email/parts";
import type { EmailState } from "@/lib/design/email/style";
import { putTextStyle, saveTextStyle, TEXT_PARTS, textStyleOn, textStyles, updateTextStyle } from "@/lib/design/email/styleClip";
import { KIND_LABEL, kindOf, type LayerKind } from "@/lib/design/email/tree";
import { parseColor } from "@/lib/design/color";
import { gradientFrom, parseGradient, writeGradient } from "@/lib/design/gradient";
import { parseShadows, writeShadows } from "@/lib/design/shadow";
import type { Prop } from "@/lib/design/props";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Check, Plus, Refresh, X } from "../../../Icons";
import { Select } from "../../Select";
import { Badge } from "../../ui";
import { BlockSettings } from "../../email/BlockSettings";
import { EmailStylePanel, emailStyleCtx } from "../../email/EmailStyle";
import { ImagePicker, type AssetCtx } from "../../email/ImagePicker";
import { GradientEditor, ShadowEditor, Track } from "../../email/StyleControls";
import { BoxModel, ColorValue, Ignored, PropRow, Scrub, TextValue, type StyleCtx } from "../../email/StyleSections";
import { INPUT, PICK, Popover, Seg } from "../../forms/controls";
import { ChevronDown } from "../../forms/icons";
import type { EmailDraft } from "./useCanvasEditor";

type Kind = Exclude<LayerKind, "body" | "container"> | "email";
type GroupId = "content" | "text" | "size" | "fill" | "stroke" | "corners" | "effects" | "spacing" | "all";
const SIDES = ["top", "right", "bottom", "left"] as const;
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;
const TEXT_KINDS: Kind[] = ["heading", "text", "list", "quote", "button", "meeting", "footer", "social"];
const BOX_KINDS: Kind[] = ["button", "meeting", "section", "column", "email"];
const STROKE_KINDS: Kind[] = [...BOX_KINDS, "image", "logo", "divider"];
const CORNER_KINDS: Kind[] = [...BOX_KINDS, "image", "logo"];
const SIZE_KINDS: Kind[] = ["image", "logo", "video", "button", "meeting", "divider"];
const ROUND = "999px";

const nameOf = (k: Kind) => (k === "email" ? "Email" : KIND_LABEL[k]);
/** Labels whose plural isn't the label and an s. */
const PLURAL: Partial<Record<Kind, string>> = { text: "text", social: "social links", html: "HTML" };
const allOf = (k: Kind) => `All ${PLURAL[k] ?? `${nameOf(k).toLowerCase()}s`}`;
/** Parts a pointer can hover. */
const HOVER_PARTS: EmailPartKey[] = ["button", "link"];

type PanelProps = {
  draft: EmailDraft;
  kits: { id: string; name: string }[];
  pick: { id: string; part: EmailPartKey | null };
  /** Every picked part of this email, the last one picked first in `pick`. */
  ids: string[];
  onPick: (id: string, part?: EmailPartKey | null) => void;
  phone: boolean;
  /** Hover or dark, whichever the editor is in. */
  look: EmailState | undefined;
  onState: (s: EmailState | undefined) => void;
  assets?: AssetCtx;
  /** Why the email can't be edited now, when it isn't sent or being written by Tia. */
  heldWhy?: string;
};

export function Inspector({ onClose, draft, ...rest }: Omit<PanelProps, "draft"> & { draft: EmailDraft | null; onClose: () => void }) {
  return (
    <aside
      data-canvas-ui=""
      aria-label="Settings"
      className="z-[6] flex min-h-0 shrink-0 flex-col bg-card max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[55%] max-lg:rounded-t-xl max-lg:shadow-float lg:w-[320px] lg:shadow-[-1px_0_0_var(--color-line)]"
    >
      <button type="button" aria-label="Close the panel" title="Close" onClick={onClose} className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink lg:hidden">
        <X size={14} />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {draft?.doc ? <Settings draft={draft} doc={draft.doc} {...rest} /> : <p className="px-4 py-10 text-center text-[13px] text-muted">Select an email or an element</p>}
      </div>
    </aside>
  );
}

function Settings({ draft, doc, kits, pick, ids: picked, onPick, phone, look, onState, assets, heldWhy }: PanelProps & { doc: EmailDoc }) {
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const id = pick.id === "email" || findEl(doc, pick.id) ? pick.id : "email";
  const ids = picked.filter((x) => findEl(doc, x));
  const f = id === "email" ? null : findEl(doc, id);
  const several = ids.length > 1;
  const kind = (kindOf(doc, id) ?? "email") as Kind;
  const kindsOn = several ? ids.map((x) => kindOf(doc, x) as Kind) : [kind];
  const all = (list: Kind[]) => kindsOn.every((k) => list.includes(k));
  const parts = emailPartsOf(kind);
  const pickedPart = pick.part && parts.includes(pick.part) ? pick.part : (parts[0] ?? null);
  // The whole email is its white box here; the page around it is Fill's Page color, and All styles has the rest.
  const part = kind === "email" ? "content" : pickedPart;
  // A link is worth picking only where there is one.
  const linked = !!f?.block && (f.block.type === "footer" || JSON.stringify(f.block).includes("<a "));
  const pieces = kind === "email" ? [] : parts.filter((p) => p !== "link" || p === part || linked);
  const hovers = !!part && HOVER_PARTS.includes(part);
  const state = look === "hover" && !hovers ? undefined : look;
  const system = draft.system;
  const hasKit = !!draft.kit;
  const on = doc.classes?.[id] ?? [];
  const classes = system.email?.classes ?? [];
  let level = levels[id] ?? { kind: "element" };
  const spreads = hasKit && !several && kind !== "email";
  if (!spreads || (level.kind === "class" && !on.includes(level.id))) level = { kind: "element" };
  const bp = phone ? "phone" : "base";
  const edit = (e: EmailEdit, merge?: string) => draft.apply(e, merge);
  const ctxFor = (p: EmailPartKey) => emailStyleCtx({ system, doc, tokens: draft.tokens, level, id, ...(several ? { ids } : {}), part: p, bp, state, onEdit: edit });
  const ctx = part ? ctxFor(part) : null;
  const where = !several && f && (f.block || f.column) ? { id: f.section.id, label: `Section ${f.si + 1}` } : null;
  const same = several ? (sharedKind(doc, ids) as Kind | null) : null;
  const title = several ? `${ids.length} ${same ? `${nameOf(same).toLowerCase()}s` : "parts"}` : kind === "section" && f ? `Section ${f.si + 1}` : nameOf(kind);
  const isOpen = (g: GroupId, dflt: boolean) => open[`${kind}:${g}`] ?? dflt;
  const setOpenG = (g: GroupId, v: boolean) => setOpen((o) => ({ ...o, [`${kind}:${g}`]: v }));
  const g = (gid: GroupId, label: string, props: Prop[], body: React.ReactNode, dflt = false) => (
    <Group key={gid} label={label} ctx={ctx} props={props} open={isOpen(gid, dflt || (!!ctx && ctx.setsAny(props)))} onOpen={(v) => setOpenG(gid, v)}>
      {body}
    </Group>
  );
  const modes = [...(phone ? ["Phone"] : []), ...(state === "dark" ? ["Dark"] : [])];

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2.5 px-3 pt-3 pb-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 max-lg:pr-8">
          <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
          {where ? (
            <span className="text-[13px] text-muted">
              in{" "}
              <button type="button" onClick={() => onPick(where.id)} className="text-body underline decoration-line-strong underline-offset-2 hover:text-ink">
                {where.label}
              </button>
            </span>
          ) : null}
          {modes.map((m) => (
            <Badge key={m}>{m}</Badge>
          ))}
        </div>
        {draft.readOnly ? <p className="rounded-md bg-paper-deep px-2.5 py-2 text-[13px] text-body">{heldWhy ?? (draft.locked ? "Tia is editing this email" : "Sent emails can't be edited. Duplicate the email to make changes.")}</p> : null}
        {ctx && !draft.readOnly ? (
          <>
            {spreads ? (
              <Labeled label="Apply to">
                <Select<string>
                  value={level.kind === "class" ? `c:${level.id}` : level.kind}
                  options={[
                    { value: "element", label: `This ${nameOf(kind).toLowerCase()}` },
                    ...on.flatMap((cid) => {
                      const c = classes.find((x) => x.id === cid);
                      return c ? [{ value: `c:${cid}`, label: c.name }] : [];
                    }),
                    { value: "global", label: allOf(kind) },
                  ]}
                  onChange={(v) => setLevels((m) => ({ ...m, [id]: v === "global" ? { kind: "global" } : v.startsWith("c:") ? { kind: "class", id: v.slice(2) } : { kind: "element" } }))}
                  ariaLabel="Apply to"
                  className={PICK}
                />
              </Labeled>
            ) : null}
            {level.kind !== "element" ? <p className="text-[12px] text-signal-text">Applies to every email that uses it.</p> : null}
            {pieces.length > 1 && !several ? (
              <Labeled label="Part">
                <Select<EmailPartKey> value={part!} options={pieces.map((x) => ({ value: x, label: emailPartDef(x).label }))} onChange={(p) => onPick(id, p)} ariaLabel="Part" className={PICK} />
              </Labeled>
            ) : null}
            {hovers ? (
              <Labeled label="State">
                <Seg
                  label="State"
                  value={state === "hover" ? "hover" : "default"}
                  options={[
                    { value: "default", label: "Default" },
                    { value: "hover", label: "Hover" },
                  ]}
                  onChange={(v) => (v === "hover" ? onState("hover") : state === "hover" ? onState(undefined) : undefined)}
                />
              </Labeled>
            ) : null}
            {state === "hover" ? <p className="text-[12px] text-warning">Hover styles are supported by Apple Mail only. Other clients display the default style.</p> : null}
          </>
        ) : null}
      </div>
      <fieldset disabled={draft.readOnly} className="m-0 min-w-0 border-0 p-0 disabled:opacity-70">
        {several ? null : (
          <Group label="Content" ctx={null} props={[]} open={isOpen("content", true)} onOpen={(v) => setOpenG("content", v)}>
            <div className="-mx-3 -my-3">
              {kind === "email" ? (
                <div className="flex flex-col gap-1.5 px-3 pt-3">
                  <label className="text-[12px] text-muted" htmlFor="canvas-subject">
                    Subject
                  </label>
                  <input id="canvas-subject" value={draft.subject} onChange={(e) => draft.apply({ subject: e.target.value }, "subject")} className={INPUT} />
                </div>
              ) : null}
              <BlockSettings doc={doc} system={system} selected={id === "email" ? null : id} onChange={(d, merge) => draft.apply({ doc: d }, merge)} onEdit={(e) => draft.apply(e)} kits={kits} kitId={doc.kitId ?? null} assets={assets} />
            </div>
          </Group>
        )}
        {ctx && part ? (
          <>
            {all(TEXT_KINDS)
              ? g(
                  "text",
                  "Text",
                  ["text-align", "font-family", "font-weight", "font-size", "line-height", "letter-spacing", "font-style", "text-decoration-line", "text-transform", "color"],
                  <>
                    {hasKit && !several && level.kind === "element" && TEXT_PARTS.includes(part) ? <TextStyleRow draft={draft} doc={doc} id={id} part={part} /> : null}
                    <TextGroup ctx={ctx} />
                  </>,
                  true,
                )
              : null}
            {all(SIZE_KINDS) ? g("size", "Size", ["width", "height", "object-fit"], <SizeGroup ctx={ctx} kind={kind} phone={phone} />, true) : null}
            {!kindsOn.includes("spacer") ? g("spacing", "Spacing", SIDES.flatMap((s) => [`padding-${s}`, `margin-${s}`] as Prop[]), <BoxModel ctx={ctx} margins={kind !== "email"} />, true) : null}
            {all(BOX_KINDS)
              ? g(
                  "fill",
                  "Fill",
                  ["background-color", "background-image", "background-size", "background-position", "background-repeat"],
                  <>
                    <FillGroup key={`${id}:${part}:${bp}:${state ?? ""}`} ctx={ctx} assets={assets} />
                    {kind === "email" ? <PropRow ctx={ctxFor("body")} prop="background-color" label="Page" /> : null}
                  </>,
                  kind === "section" || kind === "email",
                )
              : null}
            {all(STROKE_KINDS) ? g("stroke", "Stroke", SIDES.flatMap((s) => [`border-${s}-width`, `border-${s}-style`, `border-${s}-color`] as Prop[]), <StrokeGroup ctx={ctx} only={kind === "divider" ? "top" : undefined} />) : null}
            {all(CORNER_KINDS) ? g("corners", "Corners", CORNERS.map((c) => `border-${c}-radius` as Prop), <CornersGroup ctx={ctx} />) : null}
            {!kindsOn.includes("spacer") && kind !== "email" ? g("effects", "Effects", ["box-shadow", "opacity"], <EffectsGroup ctx={ctx} />) : null}
            {several ? null : (
              <Group label="All styles" ctx={null} props={[]} open={isOpen("all", false)} onOpen={(v) => setOpenG("all", v)}>
                <div className="-mx-3 -my-3">
                  <EmailStylePanel system={system} doc={doc} tokens={draft.tokens} bp={bp} hasKit={hasKit} selected={id === "email" ? null : id} part={pickedPart} onPart={(p) => onPick(id, p)} state={look} onState={onState} onEdit={edit} />
                </div>
              </Group>
            )}
          </>
        ) : null}
      </fieldset>
    </div>
  );
}

/** A group that opens and closes, with a dot when this level sets something in it and a reset for those. */
function Group({ label, ctx, props, open, onOpen, children }: { label: string; ctx: StyleCtx | null; props: Prop[]; open: boolean; onOpen: (v: boolean) => void; children: React.ReactNode }) {
  const set = !!ctx && props.length > 0 && ctx.setsAny(props);
  return (
    <section className="border-t border-line">
      <div className="flex min-h-10 items-center gap-1.5 px-3">
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className="flex flex-1 items-center gap-1.5 py-2 text-left">
          <ChevronDown size={12} className={`text-muted transition-transform duration-[140ms] motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} />
          <h3 className="text-[13px] font-semibold text-ink">{label}</h3>
          {set ? <span aria-label="Has styles" className="size-1.5 rounded-full bg-signal" /> : null}
        </button>
        {set && ctx ? (
          <button type="button" aria-label={`Reset ${label}`} title="Reset" onClick={() => ctx.write(props.filter((p) => ctx.own(p) !== undefined), "")} className="flex size-6 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink">
            <Refresh size={11} />
          </button>
        ) : null}
      </div>
      {open ? <div className="flex flex-col gap-2 px-3 pb-3">{children}</div> : null}
    </section>
  );
}

const shown = (ctx: StyleCtx, p: Prop) => {
  const v = ctx.resolved[p]?.value;
  return v ? literal(v, new Map(ctx.vars.map((x) => [x.id, x]))) : "";
};

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-2" style={{ gridTemplateColumns: "72px minmax(0,1fr)" }}>
      <span className="text-[12px] text-muted">{label}</span>
      <div className="flex min-w-0 items-center gap-1">{children}</div>
    </div>
  );
}

/** A number with its letter in front: drag the letter to change it. Two fit side by side. */
function Num({ ctx, prop, props, label, glyph }: { ctx: StyleCtx; prop: Prop; props?: Prop[]; label: string; glyph: React.ReactNode }) {
  const all = props ?? [prop];
  return (
    <span className="group relative flex min-w-0 flex-1 items-center gap-1">
      <Scrub ctx={ctx} prop={prop} props={all} enabled>
        <span title={ctx.source(prop) ? `${label}: ${ctx.source(prop)}` : label} className={`flex h-7 min-w-4 items-center justify-center text-[12px] hover:text-ink ${ctx.own(prop) !== undefined ? "font-medium text-ink" : "text-muted"}`}>
          {glyph}
        </span>
      </Scrub>
      <TextValue ctx={ctx} prop={prop} props={all} label={label} />
      {ctx.own(prop) !== undefined ? (
        <button type="button" aria-label={`Reset ${label}`} title="Reset" onClick={() => ctx.write(all, "")} className="absolute -top-1.5 -right-1.5 z-10 hidden size-4 items-center justify-center rounded-full bg-card text-muted shadow-float group-hover:flex hover:text-ink">
          <X size={8} />
        </button>
      ) : null}
    </span>
  );
}

/** The saved text style this text wears: pick another, save this look as one, or change the one it wears. */
function TextStyleRow({ draft, doc, id, part }: { draft: EmailDraft; doc: EmailDoc; id: string; part: EmailPartKey }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const e: EmailEdit = { system: draft.system, doc };
  const now = textStyleOn(e, id, part);
  const list = textStyles(draft.system);
  const vars = new Map(emailStyleCtx({ system: draft.system, doc, tokens: draft.tokens, level: { kind: "element" }, id, part, bp: "base", onEdit: () => {} }).vars.map((v) => [v.id, v]));
  const save = () => {
    const r = saveTextStyle(e, id, part, name);
    if ("error" in r) return setError(r.error);
    draft.apply(r);
    setName("");
    setError("");
    setOpen(false);
  };
  return (
    <Labeled label="Text style">
      <button ref={btn} type="button" aria-label="Text style" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${PICK} flex items-center gap-1 text-left`}>
        <span className={`min-w-0 flex-1 ${now ? "font-medium" : "text-muted"}`}>{now ? now.style.name : "None"}</span>
        {now?.changed ? <span className="text-[12px] text-muted">Changed</span> : null}
        <ChevronDown size={12} className="shrink-0 text-muted" />
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} label="Text styles" width={248}>
        <div className="flex flex-col gap-2">
          {list.length ? (
            <ul className="flex max-h-[260px] flex-col overflow-y-auto">
              <li>
                <button type="button" onClick={() => (draft.apply(putTextStyle(e, id, part, null)), setOpen(false))} className="flex min-h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-[13px] text-body hover:bg-hover">
                  <span className="flex-1">None</span>
                  {now ? null : <Check size={12} />}
                </button>
              </li>
              {list.map((c) => {
                const look = c.styles.text?.base ?? {};
                const lit = (p: Prop) => (look[p] ? literal(look[p]!, vars) : undefined);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => (draft.apply(putTextStyle(e, id, part, c.id)), setOpen(false))} className="flex min-h-9 w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-ink hover:bg-hover">
                      <span className="min-w-0 flex-1 text-[16px] leading-snug" style={{ fontFamily: lit("font-family"), fontWeight: lit("font-weight"), fontStyle: lit("font-style"), letterSpacing: lit("letter-spacing"), textTransform: lit("text-transform") as never }}>
                        {c.name}
                      </span>
                      <span className="shrink-0 text-[12px] text-muted tabular-nums">{lit("font-size")?.replace(/px$/, "")}</span>
                      {now?.style.id === c.id ? <Check size={12} className="shrink-0" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {now?.changed ? (
            <button type="button" onClick={() => (draft.apply(updateTextStyle(e, id, part, now.style.id)), setOpen(false))} className="flex min-h-8 items-center gap-2 rounded-sm px-2 text-left text-[13px] font-medium text-ink hover:bg-hover">
              <Refresh size={12} />
              Update {now.style.name}
            </button>
          ) : null}
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              save();
            }}
            className={`flex items-center gap-1.5 ${list.length ? "border-t border-line pt-2" : ""}`}
          >
            <input value={name} onChange={(ev) => (setName(ev.target.value), setError(""))} aria-label="Style name" placeholder="Save as text style" className={INPUT} />
            <button type="submit" disabled={!name.trim()} className="flex h-7 shrink-0 items-center gap-1 rounded-sm px-2 text-[13px] font-medium text-ink shadow-chip hover:bg-hover disabled:opacity-50">
              <Plus size={12} />
              Save
            </button>
          </form>
          {error ? <p className="text-[12px] text-warning">{error}</p> : null}
        </div>
      </Popover>
    </Labeled>
  );
}

function TextGroup({ ctx }: { ctx: StyleCtx }) {
  const weight = Number.parseInt(shown(ctx, "font-weight"), 10) || 400;
  const italic = shown(ctx, "font-style") === "italic";
  const deco = shown(ctx, "text-decoration-line");
  const toggle = (on: boolean, label: React.ReactNode, title: string, run: () => void) => (
    <button key={title} type="button" aria-pressed={on} aria-label={title} title={title} onClick={run} className={`flex h-6 min-w-0 flex-1 items-center justify-center rounded-sm text-[13px] transition-colors duration-[140ms] ${on ? "bg-tile text-ink shadow-tile" : "text-muted hover:text-ink"}`}>
      {label}
    </button>
  );
  return (
    <>
      <PropRow ctx={ctx} prop="font-family" label="Font" />
      <PropRow ctx={ctx} prop="font-weight" label="Weight" />
      <div className="flex gap-3">
        <Num ctx={ctx} prop="font-size" label="Size" glyph="Aa" />
        <Num ctx={ctx} prop="line-height" label="Line height" glyph="↕" />
        <Num ctx={ctx} prop="letter-spacing" label="Letter spacing" glyph="↔" />
      </div>
      <PropRow ctx={ctx} prop="color" label="Color" />
      <Labeled label="Align">
        <Seg<string>
          label="Align"
          value={shown(ctx, "text-align") || "left"}
          options={[
            { value: "left", label: <AlignLeft size={13} />, title: "Left" },
            { value: "center", label: <AlignCenter size={13} />, title: "Center" },
            { value: "right", label: <AlignRight size={13} />, title: "Right" },
            { value: "justify", label: <AlignJustify size={13} />, title: "Justify" },
          ]}
          onChange={(v) => ctx.write(["text-align"], v)}
        />
      </Labeled>
      <Labeled label="Format">
        <div role="group" aria-label="Format" className="flex h-7 flex-1 items-center gap-0.5 rounded-sm bg-paper-deep p-0.5">
          {toggle(weight >= 600, <b>B</b>, "Bold", () => ctx.write(["font-weight"], weight >= 600 ? "400" : "700"))}
          {toggle(italic, <i>I</i>, "Italic", () => ctx.write(["font-style"], italic ? "normal" : "italic"))}
          {toggle(deco === "underline", <u>U</u>, "Underline", () => ctx.write(["text-decoration-line"], deco === "underline" ? "none" : "underline"))}
          {toggle(deco === "line-through", <s>S</s>, "Strikethrough", () => ctx.write(["text-decoration-line"], deco === "line-through" ? "none" : "line-through"))}
        </div>
      </Labeled>
      <Labeled label="Case">
        <Seg<string>
          label="Case"
          value={shown(ctx, "text-transform") || "none"}
          options={[
            { value: "none", label: "Aa", title: "Default" },
            { value: "uppercase", label: "AA", title: "Uppercase" },
            { value: "lowercase", label: "aa", title: "Lowercase" },
            { value: "capitalize", label: "Ab", title: "Title Case" },
          ]}
          onChange={(v) => ctx.write(["text-transform"], v)}
        />
      </Labeled>
    </>
  );
}

function SizeGroup({ ctx, kind, phone }: { ctx: StyleCtx; kind: Kind; phone: boolean }) {
  const h = shown(ctx, "height");
  // An image's and a logo's width is in Content; here only what a phone changes, or a style that beats it.
  const wide = (kind !== "image" && kind !== "logo") || phone || !!shown(ctx, "width");
  const picture = kind === "image" || kind === "logo" || kind === "video";
  return (
    <>
      <div className="flex gap-3">
        {wide ? <Num ctx={ctx} prop="width" label="Width" glyph="W" /> : null}
        {kind !== "divider" ? <Num ctx={ctx} prop="height" label="Height" glyph="H" /> : null}
      </div>
      {picture && h && h !== "auto" ? (
        <>
          <Labeled label="Fit">
            <Seg<string>
              label="Fit"
              value={shown(ctx, "object-fit")}
              options={[
                { value: "cover", label: "Cover" },
                { value: "contain", label: "Contain" },
                { value: "fill", label: "Fill" },
              ]}
              onChange={(v) => ctx.write(["object-fit"], v)}
            />
          </Labeled>
          {ctx.own("object-fit") && shown(ctx, "object-fit") !== "fill" ? <Ignored props={["object-fit"]} words="stretch the image to this size." /> : null}
        </>
      ) : null}
    </>
  );
}

type FillKind = "none" | "color" | "gradient" | "picture";

/** What's behind a part: nothing, a color, a gradient or a picture, with the plain color Outlook shows under the last two. */
function FillGroup({ ctx, assets }: { ctx: StyleCtx; assets?: AssetCtx }) {
  const color = shown(ctx, "background-color");
  const image = shown(ctx, "background-image");
  const url = /^url\("(.+)"\)$/.exec(image)?.[1] ?? "";
  const gradient = parseGradient(image);
  const solid = (parseColor(color)?.a ?? 0) > 0;
  const real: FillKind = url ? "picture" : gradient ? "gradient" : solid ? "color" : "none";
  const [asked, setAsked] = useState<FillKind | null>(null);
  const now = asked ?? real;
  const go = (k: FillKind) => {
    setAsked(k === "picture" ? k : null);
    if (k === "none") ctx.writeAll({ "background-color": "transparent", "background-image": "none" });
    if (k === "color") ctx.writeAll({ "background-image": image && image !== "none" ? "none" : "", ...(solid ? {} : { "background-color": "#f3f3f1" }) });
    if (k === "gradient" && !gradient) {
      const start = solid ? color : (ctx.vars.find((v) => v.id === "accent")?.value ?? "#1f7a4d");
      ctx.writeAll({ "background-image": writeGradient(gradientFrom(start)), ...(solid ? {} : { "background-color": start }) });
    }
  };
  return (
    <>
      <div className="flex h-7">
        <Seg<FillKind>
          label="Fill"
          value={now}
          options={[
            { value: "none", label: "None" },
            { value: "color", label: "Color" },
            { value: "gradient", label: "Gradient" },
            { value: "picture", label: "Image" },
          ]}
          onChange={go}
        />
      </div>
      {now === "color" ? <PropRow ctx={ctx} prop="background-color" label="Color" /> : null}
      {now === "gradient" && gradient ? <GradientEditor value={gradient} vars={ctx.vars} used={ctx.used ?? []} onChange={(g, merge) => ctx.write(["background-image"], writeGradient(g), merge)} /> : null}
      {now === "picture" ? (
        <>
          <ImagePicker
            label="Image"
            value={url}
            onChange={(u) => {
              if (!u) return void ctx.write(["background-image"], "");
              ctx.writeAll({ "background-image": `url("${u}")`, ...(shown(ctx, "background-size") ? {} : { "background-size": "cover", "background-position": "center", "background-repeat": "no-repeat" }) }, true);
            }}
            {...(assets ? { ctx: { session: assets.session, sb: assets.sb, workspaceId: assets.workspaceId } } : {})}
          />
          {url ? (
            <>
              <PropRow ctx={ctx} prop="background-size" label="Size" />
              <PropRow ctx={ctx} prop="background-position" label="Position" />
              <PropRow ctx={ctx} prop="background-repeat" label="Repeat" />
            </>
          ) : null}
        </>
      ) : null}
      {(now === "gradient" && gradient) || url ? (
        <div className="flex flex-col gap-1.5 rounded-md bg-paper-deep p-2">
          <Ignored props={["background-image"]} words="displays this color instead." />
          <div className="flex">
            <ColorValue ctx={ctx} prop="background-color" props={["background-color"]} label="Outlook" />
          </div>
        </div>
      ) : null}
    </>
  );
}

function EffectsGroup({ ctx }: { ctx: StyleCtx }) {
  const list = parseShadows(shown(ctx, "box-shadow"));
  const raw = shown(ctx, "opacity");
  const solid = raw === "" ? 100 : Math.round(Number(raw) * 100);
  return (
    <>
      <span className="text-[12px] text-muted">Shadow</span>
      <ShadowEditor value={list} vars={ctx.vars} used={ctx.used ?? []} onChange={(s, merge) => ctx.write(["box-shadow"], s.length ? writeShadows(s) : "none", merge)} />
      {list.length ? <Ignored props={["box-shadow"]} words="omit the shadow." /> : null}
      <Labeled label="Opacity">
        <Track label="Opacity" value={solid} max={100} text={`${solid}%`} onChange={(v) => ctx.write(["opacity"], String(v / 100), true)} />
        <span className="w-10 shrink-0 text-right text-[12px] text-ink tabular-nums">{solid}%</span>
      </Labeled>
      {solid < 100 ? <Ignored props={["opacity"]} words="displays it as solid." /> : null}
    </>
  );
}

function StrokeGroup({ ctx, only }: { ctx: StyleCtx; only?: "top" }) {
  const sides = only ? ([only] as const) : SIDES;
  const [each, setEach] = useState(() => !only && new Set(SIDES.map((s) => shown(ctx, `border-${s}-width`))).size > 1);
  const all = (k: "width" | "style" | "color") => sides.map((s) => `border-${s}-${k}` as Prop);
  const style = shown(ctx, `border-${sides[0]}-style`);
  return (
    <>
      {each ? (
        sides.map((s) => <PropRow key={s} ctx={ctx} prop={`border-${s}-width`} label={`${s[0]!.toUpperCase()}${s.slice(1)}`} />)
      ) : (
        <PropRow ctx={ctx} prop={`border-${sides[0]}-width`} linked={all("width")} label="Width" />
      )}
      <PropRow ctx={ctx} prop={`border-${sides[0]}-color`} linked={all("color")} label="Color" />
      <Labeled label="Style">
        <Seg<string>
          label="Stroke style"
          value={style && style !== "none" ? style : ""}
          options={[
            { value: "solid", label: "Solid" },
            { value: "dashed", label: "Dashed" },
            { value: "dotted", label: "Dotted" },
          ]}
          onChange={(v) => ctx.write(all("style"), v)}
        />
      </Labeled>
      {!only ? <EachToggle on={each} label="Each side" onChange={setEach} /> : null}
    </>
  );
}

function CornersGroup({ ctx }: { ctx: StyleCtx }) {
  const all = CORNERS.map((c) => `border-${c}-radius` as Prop);
  const [each, setEach] = useState(() => new Set(all.map((p) => shown(ctx, p))).size > 1);
  const radius = ctx.vars.find((v) => v.id === "radius") ?? ctx.vars.find((v) => v.kind === "length" && /radius/.test(v.id));
  const own = ctx.own("border-top-left-radius");
  const now = own === "0px" || own === "0" ? "none" : own === ROUND ? "round" : radius && own === `$${radius.id}` ? "rounded" : null;
  return (
    <>
      <div className="flex h-7">
      <Seg<string>
        label="Corners"
        value={now ?? ""}
        options={[{ value: "none", label: "None" }, ...(radius ? [{ value: "rounded", label: "Rounded" }] : []), { value: "round", label: "Radial" }]}
        onChange={(v) => ctx.write(all, v === "none" ? "0px" : v === "round" ? ROUND : `$${radius!.id}`)}
      />
      </div>
      {each ? all.map((p, i) => <PropRow key={p} ctx={ctx} prop={p} label={["Top left", "Top right", "Bottom right", "Bottom left"][i]} />) : <PropRow ctx={ctx} prop="border-top-left-radius" linked={all} label="Radius" />}
      <EachToggle on={each} label="Each corner" onChange={setEach} />
    </>
  );
}

function EachToggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={`self-start rounded-sm px-2.5 py-1 text-[12px] font-medium transition-colors duration-[140ms] ${on ? "bg-signal-pale text-signal-text" : "text-muted hover:bg-hover hover:text-ink"}`}>
      {label}
    </button>
  );
}
