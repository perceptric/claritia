// Copy styles and paste styles in the email editor (docs/email-editor-framer.md): what an element sets itself and its
// styles by name, put on another element. Parts both have match by name; the main part goes to the main part.
// Saved text styles are email classes that hold the same type settings for every kind of text, so one style works on a
// heading and on a paragraph.

import { newClassId, readEmailStyles, allVariables, varKinds, LIMITS, type DesignSystem, type EmailClass, type EmailStyles, type StyleRule } from "../model.ts";
import { propDef, type Prop } from "../props.ts";
import type { Tokens } from "../../forms/brand.ts";
import { emailStylesAt, type EmailEdit } from "./edit.ts";
import { emailPartsOf, type EmailPartKey } from "./parts.ts";
import { resolveEmail } from "./style.ts";
import { kindOf } from "./tree.ts";

export type StyleClip = { main: EmailPartKey; styles: EmailStyles; classes: string[]; look: Partial<Record<Prop, string>> };

const partsOf = (e: EmailEdit, id: string): EmailPartKey[] => {
  const k = kindOf(e.doc, id);
  return !k || k === "body" || k === "container" ? [] : emailPartsOf(k);
};

/** Type settings: what a text style saves, and what carries over between two kinds of text. */
export const TYPE_PROPS: Prop[] = ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-transform", "text-decoration-line", "font-style", "color"];
export const TEXT_PARTS: EmailPartKey[] = ["heading", "text", "list", "quote", "card-title", "muted", "footer", "social"];

export function copyStyles(e: EmailEdit, id: string, part?: EmailPartKey | null): StyleClip | null {
  const parts = partsOf(e, id);
  const main = part && parts.includes(part) ? part : parts[0];
  if (!main) return null;
  const look: StyleClip["look"] = {};
  for (const [p, v] of Object.entries(resolveEmail(e.system, e.doc, { id, part: main }, "base"))) if (v) look[p as Prop] = v.value;
  return { main, styles: structuredClone(emailStylesAt(e, { kind: "element" }, id)), classes: [...(e.doc.classes?.[id] ?? [])], look };
}

/** Puts copied styles on an element. The same kind takes everything; another kind of text takes the type look as it showed. */
export function pasteStyles(e: EmailEdit, tokens: Partial<Tokens>, id: string, clip: StyleClip): EmailEdit {
  const parts = partsOf(e, id);
  const main = parts[0];
  if (!main) return e;
  const vars = varKinds(allVariables(e.system, tokens));
  const known = new Set((e.system.email?.classes ?? []).map((c) => c.id));
  const same = main === clip.main;
  const next: EmailStyles = {};
  if (same) {
    for (const p of parts) if (clip.styles[p]) next[p] = structuredClone(clip.styles[p])!;
  } else {
    const rule: StyleRule = structuredClone(clip.styles[clip.main] ?? {});
    if (TEXT_PARTS.includes(main) && TEXT_PARTS.includes(clip.main)) {
      rule.base = { ...Object.fromEntries(TYPE_PROPS.flatMap((p) => (clip.look[p] ? [[p, clip.look[p]!]] : []))), ...(rule.base ?? {}) };
    }
    if (Object.keys(rule).length) next[main] = rule;
  }
  const styles = { ...(e.doc.styles ?? {}) };
  const clean = readEmailStyles(next, vars);
  if (Object.keys(clean).length) styles[id] = clean;
  else delete styles[id];
  const classes = { ...(e.doc.classes ?? {}) };
  const on = clip.classes.filter((c) => known.has(c));
  if (on.length) classes[id] = on;
  else delete classes[id];
  const { styles: _s, classes: _c, ...rest } = e.doc;
  void _s;
  void _c;
  return { ...e, doc: { ...rest, ...(Object.keys(styles).length ? { styles } : {}), ...(Object.keys(classes).length ? { classes } : {}) } };
}

const typeRule = (e: EmailEdit, id: string, part: EmailPartKey): StyleRule => {
  const base: Record<string, string> = {};
  const now = resolveEmail(e.system, e.doc, { id, part }, "base");
  for (const p of TYPE_PROPS) if (now[p]) base[p] = now[p]!.value;
  const phone: Record<string, string> = {};
  const small = resolveEmail(e.system, e.doc, { id, part }, "phone");
  for (const p of TYPE_PROPS) if (small[p] && small[p]!.value !== base[p]) phone[p] = small[p]!.value;
  return { base, ...(Object.keys(phone).length ? { phone } : {}) } as StyleRule;
};
const everyText = (rule: StyleRule): EmailStyles => Object.fromEntries(TEXT_PARTS.map((p) => [p, structuredClone(rule)])) as EmailStyles;

/** The saved text styles of a design system: classes that set a size for headings and for text alike. */
export const textStyles = (s: DesignSystem): EmailClass[] => (s.email?.classes ?? []).filter((c) => !c.with?.length && !!c.styles.heading?.base?.["font-size"] && !!c.styles.text?.base?.["font-size"]);

/** The text style an element wears, and whether it changes any of it itself. */
export function textStyleOn(e: EmailEdit, id: string, part: EmailPartKey): { style: EmailClass; changed: boolean } | null {
  const on = e.doc.classes?.[id] ?? [];
  const style = textStyles(e.system).find((c) => on.includes(c.id));
  if (!style) return null;
  const own = e.doc.styles?.[id]?.[part];
  return { style, changed: !!own && Object.values(own).some((d) => !!d && TYPE_PROPS.some((p) => (d as Record<string, string>)[p] !== undefined)) };
}

function withoutOwnType(e: EmailEdit, id: string, part: EmailPartKey): EmailEdit {
  const own = e.doc.styles?.[id];
  if (!own?.[part]) return e;
  const rule: StyleRule = {};
  for (const [k, d] of Object.entries(own[part]!)) {
    const left = Object.fromEntries(Object.entries(d ?? {}).filter(([p]) => !TYPE_PROPS.includes(p as Prop)));
    if (Object.keys(left).length) rule[k as keyof StyleRule] = left;
  }
  const mine = { ...own };
  if (Object.keys(rule).length) mine[part] = rule;
  else delete mine[part];
  const styles = { ...e.doc.styles };
  if (Object.keys(mine).length) styles[id] = mine;
  else delete styles[id];
  const { styles: _s, ...rest } = e.doc;
  void _s;
  return { ...e, doc: Object.keys(styles).length ? { ...rest, styles } : rest };
}

/** Puts a text style on an element (or takes it off with null); its own type settings go, so the style shows. */
export function putTextStyle(e: EmailEdit, id: string, part: EmailPartKey, styleId: string | null): EmailEdit {
  const text = new Set(textStyles(e.system).map((c) => c.id));
  const on = (e.doc.classes?.[id] ?? []).filter((c) => !text.has(c));
  if (styleId) on.push(styleId);
  const classes = { ...(e.doc.classes ?? {}) };
  if (on.length) classes[id] = on;
  else delete classes[id];
  const { classes: _c, ...rest } = e.doc;
  void _c;
  const next = { ...e, doc: Object.keys(classes).length ? { ...rest, classes } : rest };
  return styleId ? withoutOwnType(next, id, part) : next;
}

/** Saves how an element's text looks as a new text style, and puts it on the element. */
export function saveTextStyle(e: EmailEdit, id: string, part: EmailPartKey, name: string): EmailEdit | { error: string } {
  const clean = name.trim().slice(0, LIMITS.nameLen);
  if (!clean) return { error: "Enter a style name." };
  const em = e.system.email ?? { globals: {}, classes: [] };
  if (em.classes.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return { error: `A style named ${clean} already exists.` };
  if (em.classes.length >= LIMITS.classes) return { error: "This design system has too many styles." };
  const ids = { ...e.system, classes: [...e.system.classes, ...em.classes.map((c) => ({ ...c, styles: {} }))] };
  const cls: EmailClass = { id: newClassId(ids), name: clean, styles: everyText(typeRule(e, id, part)) };
  return putTextStyle({ ...e, system: { ...e.system, email: { ...em, classes: [...em.classes, cls] } } }, id, part, cls.id);
}

/** Changes a text style to how this element looks now, everywhere it's used. */
export function updateTextStyle(e: EmailEdit, id: string, part: EmailPartKey, styleId: string): EmailEdit {
  const em = e.system.email;
  if (!em) return e;
  const styles = everyText(typeRule(e, id, part));
  return withoutOwnType({ ...e, system: { ...e.system, email: { ...em, classes: em.classes.map((c) => (c.id === styleId ? { ...c, styles } : c)) } } }, id, part);
}

/** Which mail apps leave a setting out, for its mark in the panel. */
export const ignoredBy = (p: Prop) => {
  const e = propDef(p).email;
  return Array.isArray(e) ? e : [];
};

/** The colors an email's own styles use, the most used first, for the color picker. */
export function colorsIn(doc: { styles?: unknown }): string[] {
  const count = new Map<string, number>();
  for (const m of JSON.stringify(doc.styles ?? {}).matchAll(/#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^)"]+\)/gi)) {
    const c = m[0].toLowerCase();
    count.set(c, (count.get(c) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
