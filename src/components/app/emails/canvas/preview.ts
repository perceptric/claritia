// An email as it would arrive, for the canvas and the group cards (docs/email-canvas-b1.md section 4): a draft built
// from its blocks in its brand with the draft styles (the same build the Email Studio and a send use), or what a sent
// email sent. Merge tags show their fallback. Browser-safe; no server calls.

import { applyConditions, compileEmail } from "@/lib/design/email/compile";
import { readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { designFonts, fontUrl } from "@/lib/design/fonts";
import { readSystem, type DesignSystem } from "@/lib/design/model";
import type { Client } from "@/lib/design/props";
import type { Tokens } from "@/lib/forms/brand";
import { emailTokens } from "@/lib/design/email/look";
import { escapeAttr } from "@/lib/design/email/html";
import { asWords } from "@/lib/emails/txWords";
import { fillData } from "@/lib/workflows/merge";

export type CanvasKit = { id: string; tokens: Partial<Tokens> | null; logo_url: string | null; design: unknown; /** Shown where there's no logo, as in the email that goes out. */ brand_name?: string | null };
export type CanvasRow = { id: string; name: string; subject: string; preheader: string | null; status: string; doc: unknown; html: string; group_id: string | null; group_position: number; updated_at: string; /** An automation's email (163): its step. */ step_id?: string | null; /** The draft's revision (177). */ draft_rev?: number; /** A transactional email's sample data. */ sample_data?: Record<string, unknown> | null };

const tagWords = (k: string) => `${k[0]!.toUpperCase()}${k.slice(1).replace(/_/g, " ")}`;
/** Merge tags as a reader sees them: the fallback (or the tag's name, "First name", where there's none), a sample address, a dead unsubscribe link. */
export const filled = (html: string) => html.replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/g, (_m, k: string, f?: string) => (k === "company_address" ? "" : k === "unsubscribe_url" ? "#" : (f ?? tagWords(k))));

/** A transactional email as its sample data fills it: {{order}} and {{event.order}} take the sample, the rest their fallback. */
export function sampleFilled(html: string, sample: Record<string, unknown> | null): string {
  const vars = Object.fromEntries(Object.entries(asWords(sample)).map(([k, v]) => [k, escapeAttr(v)]));
  return fillData(html, { ...vars, unsubscribe_url: "#" });
}

/** The parts of a built email these details show, as a send picks them. With no details, every part. */
export const shownParts = (html: string, data: Record<string, unknown> | null | undefined): string => {
  const words = asWords(data);
  return Object.keys(words).length ? applyConditions(html, words) : html;
};

export const docOf = (row: Pick<CanvasRow, "doc">): EmailDoc => readEmailDoc(row.doc ?? {}, { allowHtml: true });

/** The email's own width: the builder's setting, or 600 for an email with no blocks. */
export const widthOf = (row: Pick<CanvasRow, "doc">): number => (row.doc ? docOf(row).settings.width : 600);

/** A document built in its brand: the draft styles (or the given live ones), with the canvas's marks when `marks`. */
export function buildDoc(doc: EmailDoc, kits: CanvasKit[], o: { system?: DesignSystem; tokens?: Partial<Tokens>; marks?: boolean; dark?: boolean; client?: Client } = {}): string {
  const kit = kits.find((k) => k.id === doc.kitId) ?? kits[0];
  const tokens = o.tokens ?? emailTokens(kit?.tokens);
  const system = o.system ?? readSystem(kit?.design ?? {}, tokens);
  return compileEmail(system, doc, { tokens, logo: kit?.logo_url ?? null, brandName: kit?.brand_name ?? null, fontUrl: fontUrl(designFonts(system, doc.styles ?? null)), ...(o.marks ? { preview: true } : {}), ...(o.dark ? { forceDark: true } : {}), ...(o.client ? { client: o.client } : {}) }).html;
}

/** The HTML that goes out (no editing marks), for the code view. */
export function sourceHtml(row: Pick<CanvasRow, "doc" | "status" | "html">, kits: CanvasKit[]): string {
  if (row.status !== "draft" && row.html) return row.html;
  return buildDoc(docOf(row), kits);
}

/**
 * What the canvas shows: a sent email as sent; a draft built with the canvas's marks (so a click finds its parts),
 * from its live document and styles while it's being edited. Merge tags show their fallback.
 */
export function previewHtml(row: Pick<CanvasRow, "doc" | "status" | "html" | "sample_data">, kits: CanvasKit[], live?: { doc: EmailDoc; system: DesignSystem; tokens: Partial<Tokens>; dark?: boolean; client?: Client }): string {
  // A transactional email shows its sample data's values.
  const fill = row.sample_data !== undefined ? (h: string) => sampleFilled(h, row.sample_data ?? null) : filled;
  try {
    if (row.status !== "draft" && row.html) return fill(row.html);
    return fill(live ? buildDoc(live.doc, kits, { system: live.system, tokens: live.tokens, marks: true, dark: live.dark, client: live.client }) : buildDoc(docOf(row), kits, { marks: true }));
  } catch {
    return "";
  }
}
