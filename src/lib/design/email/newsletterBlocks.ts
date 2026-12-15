// A newsletter's own blocks (docs/transactional-newsletter-v4-plan.md K13 to K16, docs/v4-ke.md): one block type,
// "newsletter", with a kind:
//   sponsor   the sponsor's logo, a line, a button and a "Sponsored" label (204's sponsors; clicks counted per sponsor);
//   paywall   the Paywall line: what's above it is free; below it only paying readers see (the `paid` merge value);
//   referral  the reader's referral link and the next reward ({{referral_link}}, {{referral_count}});
//   recs      the pinned recommendations as cards, each with a one-click Join link ({{join.<topic hex>}}).
// The Product block (the existing "product" type) and the Tip button (a "button" to /n/<slug>/tip) need nothing new.
// Kept in this one file so K-B's block registry can take it whole (docs/v4-ke.md, "Block registry").

import type { EmailCond } from "./doc.ts";

export const NL_KINDS = ["sponsor", "paywall", "referral", "recs"] as const;
export type NlKind = (typeof NL_KINDS)[number];
export type NlItem = { topic: string; name: string; text?: string };
export type NlFields = {
  kind: NlKind;
  title?: string;
  text?: string;
  url?: string;
  button?: string;
  image?: string;
  sponsor?: string;
  items?: NlItem[];
};

export const NL_LABEL: Record<NlKind, string> = { sponsor: "Sponsor", paywall: "Paywall line", referral: "Referral", recs: "Recommendations" };
export const SPONSORED = "Sponsored";
export const MAX_REC_ITEMS = 5;

/** Below a Paywall line: shown to paying readers only. The line's own card: to everyone else. */
export const PAID_ON: EmailCond = { field: "paid", op: "is_set" };
export const PAID_OFF: EmailCond = { field: "paid", op: "is_not_set" };

/** Words to start from, by kind. */
export const NL_START: Record<NlKind, Omit<NlFields, "kind">> = {
  sponsor: { title: "Sponsor name", text: "One line about the sponsor.", url: "https://", button: "Learn more" },
  paywall: { title: "Keep reading with a paid plan", text: "Get every post in full.", url: "https://", button: "Upgrade" },
  referral: { title: "Share and get rewards", text: "Invite friends with your link.", button: "Share" },
  recs: { title: "Newsletters I read", items: [], button: "Join" },
};

// A uuid, written with hyphens: "1a2b3c4d-0000-4000-8000-000000000001" matches, "1a2b" doesn't.
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&testString=1a2b3c4d-0000-4000-8000-000000000001
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TITLE_MAX = 120;
const TEXT_MAX = 400;
const BUTTON_MAX = 40;

type Readers = {
  obj: (v: unknown) => Record<string, unknown> | null;
  line: (v: unknown, max: number) => string;
  href: (v: unknown) => string;
  img: (v: unknown) => string;
};

/** A newsletter block, made safe (doc.ts readBlock calls this). */
export function readNl(r: Record<string, unknown>, h: Readers): NlFields {
  const kind = (NL_KINDS as readonly string[]).includes(r.kind as string) ? (r.kind as NlKind) : "paywall";
  const items = (Array.isArray(r.items) ? r.items : [])
    .map((x) => h.obj(x))
    .filter((x): x is Record<string, unknown> => !!x && UUID.test(String(x.topic ?? "")))
    .slice(0, MAX_REC_ITEMS)
    .map((x) => ({ topic: String(x.topic), name: h.line(x.name, TITLE_MAX), ...(h.line(x.text, TEXT_MAX) ? { text: h.line(x.text, TEXT_MAX) } : {}) }));
  const sponsor = UUID.test(String(r.sponsor ?? "")) ? String(r.sponsor) : "";
  const fields: Omit<NlFields, "kind"> = {
    title: h.line(r.title, TITLE_MAX),
    text: h.line(r.text, TEXT_MAX),
    url: h.href(r.url),
    button: h.line(r.button, BUTTON_MAX),
    image: h.img(r.image),
    ...(sponsor ? { sponsor } : {}),
    ...(kind === "recs" ? { items } : {}),
  };
  const kept = Object.fromEntries(Object.entries(fields).filter(([, v]) => (Array.isArray(v) ? true : !!v)));
  return { kind, ...kept };
}

/** What compile.ts lends: its button, words, card and picture, so the block matches the brand. */
export type Paint = {
  button: (label: string, url: string) => string;
  title: (s: string) => string;
  text: (s: string) => string;
  muted: (s: string) => string;
  card: (inner: string) => string;
  image: (src: string, alt: string, url: string, width: number) => string;
  gap: string;
};

const LOGO_WIDTH = 120;
const hexOf = (id: string) => id.replaceAll("-", "").toLowerCase();

const HTML: Record<NlKind, (b: NlFields, p: Paint) => string> = {
  sponsor: (b, p) =>
    p.card(
      [
        p.muted(SPONSORED),
        b.image ? p.gap + p.image(b.image, b.title ?? "", b.url ?? "", LOGO_WIDTH) : "",
        b.title ? p.gap + p.title(b.title) : "",
        b.text ? p.text(b.text) : "",
        b.button && b.url ? p.gap + p.button(b.button, b.url) : "",
      ].join(""),
    ),
  paywall: (b, p) => p.card([b.title ? p.title(b.title) : "", b.text ? p.text(b.text) : "", b.button && b.url ? p.gap + p.button(b.button, b.url) : ""].join("")),
  referral: (b, p) =>
    p.card(
      [
        b.title ? p.title(b.title) : "",
        b.text ? p.text(b.text) : "",
        p.muted("Friends so far: {{referral_count|0}}"),
        p.gap + p.button(b.button || "Share", "{{referral_link}}"),
      ].join(""),
    ),
  recs: (b, p) =>
    [
      b.title ? p.title(b.title) : "",
      ...(b.items ?? []).map((i) => p.card([p.title(i.name), i.text ? p.text(i.text) : "", p.gap + p.button(b.button || "Join", `{{join.${hexOf(i.topic)}}}`)].join(""))),
    ].join(p.gap),
};

/** The block's HTML. A Paywall line's card shows only to readers who don't pay (compile.ts wraps it). */
export const nlHtml = (b: NlFields, p: Paint): string => HTML[b.kind](b, p);

const TEXT: Record<NlKind, (b: NlFields) => string> = {
  sponsor: (b) => [SPONSORED, b.title, b.text, b.url && b.button ? `${b.button}: ${b.url}` : ""].filter(Boolean).join("\n"),
  paywall: (b) => [b.title, b.text, b.url && b.button ? `${b.button}: ${b.url}` : ""].filter(Boolean).join("\n"),
  referral: (b) => [b.title, b.text, "Your link: {{referral_link}}"].filter(Boolean).join("\n"),
  recs: (b) => [b.title, ...(b.items ?? []).map((i) => `${i.name}: {{join.${hexOf(i.topic)}}}`)].filter(Boolean).join("\n"),
};
export const nlText = (b: NlFields): string => TEXT[b.kind](b);

type Gated = { id: string; type: string; kind?: string };
type GateDoc = { sections: { columns: { blocks: Gated[] }[] }[] };
/** Blocks every reader sees even below a Paywall line. */
const ALWAYS_SHOWN = new Set(["footer", "logo", "social"]);

/**
 * Who sees each block around the first Paywall line: the line itself shows to readers who don't pay, and every
 * block after it (in reading order) to paying readers only. compile.ts wraps each block in this condition.
 */
export function paywallGate(doc: GateDoc): Map<string, EmailCond> {
  const blocks = doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
  const at = blocks.findIndex((b) => b.type === "newsletter" && b.kind === "paywall");
  if (at < 0) return new Map();
  const after = blocks.slice(at + 1).filter((b) => !ALWAYS_SHOWN.has(b.type) && !(b.type === "newsletter" && b.kind === "paywall"));
  return new Map<string, EmailCond>([[blocks[at]!.id, PAID_OFF], ...after.map((b): [string, EmailCond] => [b.id, PAID_ON])]);
}
