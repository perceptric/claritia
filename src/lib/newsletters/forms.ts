// A newsletter's signup forms (docs/transactional-newsletter-v4-plan.md K11, docs/v4-kd.md): four shapes, their
// words and fields, when a modal or slide-in shows, what returning subscribers see, and what happens after joining.
// The app cleans settings with cleanFormSettings before it saves; newsletter_form_settings_ok (203) checks the rules
// that matter for safety, and the public script shows every word as text. No DOM and no server code here.

export type FormShape = "inline" | "modal" | "slidein" | "sticky";
export const SHAPES: { id: FormShape; label: string }[] = [
  { id: "inline", label: "Inline" },
  { id: "modal", label: "Modal" },
  { id: "slidein", label: "Slide-in" },
  { id: "sticky", label: "Sticky bar" },
];
export const isShape = (v: unknown): v is FormShape => SHAPES.some((s) => s.id === v);

export type FormField = { key: string; label: string; required: boolean };
export type Returning = "show" | "hide" | "message";
export type AfterJoin = { kind: "message"; text: string } | { kind: "redirect"; url: string; pass: boolean } | { kind: "download"; text: string };
export type FormSettings = {
  heading: string;
  line: string;
  button: string;
  placeholder: string;
  /** Fields past the email: first_name and any custom field key. */
  fields: FormField[];
  consent: { on: boolean; text: string };
  /** A hidden tag for every reader who joins through this form. */
  tag: string;
  /** Modal and slide-in: when to show. Null means not by that rule. */
  trigger: { seconds: number | null; scroll: number | null; exit: boolean };
  /** Sticky bar: top or bottom. Slide-in: left or right corner. */
  position: "top" | "bottom";
  side: "left" | "right";
  returning: Returning;
  returningText: string;
  after: AfterJoin;
  turnstile: boolean;
};

export const FIELDS_MAX = 6;
export const TEXT_MAX = 200;
export const LINE_MAX = 300;
export const LABEL_MAX = 40;
export const TAG_MAX = 60;
export const URL_MAX = 2000;
export const SECONDS_MAX = 600;
export const SCROLL_MAX = 100;
const MB = 1_048_576;
const FILE_MAX_MB = 25;
/** Files a form hands out: 25 MB at most. */
export const FILE_MAX_BYTES = FILE_MAX_MB * MB;
/** The signed download address lasts this many days. */
export const DOWNLOAD_DAYS = 7;
/** A form filled in faster than this is refused as a bot. */
export const MIN_FILL_MS = 2000;
const DEFAULT_SECONDS = 8;
const DEFAULT_SCROLL = 50;

export const RETURNING: { id: Returning; label: string }[] = [
  { id: "show", label: "Show the form" },
  { id: "hide", label: "Hide it" },
  { id: "message", label: "Show a message" },
];

export const AFTER: { id: AfterJoin["kind"]; label: string }[] = [
  { id: "message", label: "Message" },
  { id: "redirect", label: "Go to a page" },
  { id: "download", label: "Download" },
];

/** A new form's settings, by shape. */
export function defaultSettings(shape: FormShape, name: string): FormSettings {
  return {
    heading: shape === "sticky" ? `Get ${name} by email` : `Subscribe to ${name}`,
    line: shape === "sticky" ? "" : "New posts in your inbox. No spam.",
    button: "Subscribe",
    placeholder: "you@example.com",
    fields: [],
    consent: { on: false, text: "I agree to get emails." },
    tag: "",
    trigger: { seconds: shape === "modal" || shape === "slidein" ? DEFAULT_SECONDS : null, scroll: shape === "slidein" ? DEFAULT_SCROLL : null, exit: shape === "modal" },
    position: "bottom",
    side: "right",
    returning: "hide",
    returningText: "You're already in.",
    after: { kind: "message", text: "Thanks for joining." },
    turnstile: false,
  };
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown, max: number, or = "") => (typeof v === "string" ? v.trim().slice(0, max) : or);
const bool = (v: unknown) => v === true;
const num = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : null);

// A field key: "first_name" and "company" match; "First Name" and "1st" don't.
// https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9_%5D%7B0%2C39%7D%24&testString=first_name
export const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/;
// A web address to go to after joining: "https://acme.com/thanks" matches; "acme.com" and "javascript:x" don't.
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F%5B%5E%5Cs%3C%3E%22%5D%2B%24&testString=https%3A%2F%2Facme.com%2Fthanks
const WEB = /^https?:\/\/[^\s<>"]+$/;

function cleanFields(v: unknown): FormField[] {
  const list = (Array.isArray(v) ? v : []).map(rec).filter((f) => typeof f.key === "string" && FIELD_KEY.test(f.key));
  const once = list.filter((f, i) => list.findIndex((g) => g.key === f.key) === i);
  return once.slice(0, FIELDS_MAX).map((f) => ({ key: f.key as string, label: str(f.label, LABEL_MAX) || (f.key as string), required: bool(f.required) }));
}

function cleanAfter(v: unknown, d: AfterJoin): AfterJoin {
  const a = rec(v);
  if (a.kind === "redirect") {
    const url = str(a.url, URL_MAX);
    return WEB.test(url) ? { kind: "redirect", url, pass: bool(a.pass) } : d;
  }
  if (a.kind === "download") return { kind: "download", text: str(a.text, LINE_MAX) || "Your download is ready." };
  return { kind: "message", text: str(a.text, LINE_MAX) || (d.kind === "message" ? d.text : "") };
}

/** Any settings, cleaned: unknown keys dropped, words cut to size, numbers kept in range, bad addresses refused. */
export function cleanFormSettings(raw: unknown, shape: FormShape, name: string): FormSettings {
  const r = rec(raw);
  const d = defaultSettings(shape, name);
  const t = rec(r.trigger);
  const c = rec(r.consent);
  return {
    heading: str(r.heading, TEXT_MAX, d.heading),
    line: str(r.line, LINE_MAX, d.line),
    button: str(r.button, LABEL_MAX) || d.button,
    placeholder: str(r.placeholder, LABEL_MAX) || d.placeholder,
    fields: cleanFields(r.fields),
    consent: { on: bool(c.on), text: str(c.text, LINE_MAX) || d.consent.text },
    tag: str(r.tag, TAG_MAX),
    trigger: "trigger" in r ? { seconds: num(t.seconds, SECONDS_MAX), scroll: num(t.scroll, SCROLL_MAX), exit: bool(t.exit) } : d.trigger,
    position: r.position === "top" ? "top" : "bottom",
    side: r.side === "left" ? "left" : "right",
    returning: RETURNING.some((x) => x.id === r.returning) ? (r.returning as Returning) : d.returning,
    returningText: str(r.returningText, LINE_MAX) || d.returningText,
    after: cleanAfter(r.after, d.after),
    turnstile: bool(r.turnstile),
  };
}

/** The address to go to after joining, with the reader's email and name added when the form passes them. */
export function redirectTo(after: AfterJoin, who: { email: string; first_name: string }): string | null {
  if (after.kind !== "redirect") return null;
  if (!after.pass) return after.url;
  const u = new URL(after.url);
  u.searchParams.set("email", who.email);
  if (who.first_name) u.searchParams.set("first_name", who.first_name);
  return u.toString();
}

/** The snippet people paste: the newsletter forms script and the element for one form. */
export function formSnippet(base: string, id: string): string {
  return `<script src="${base}/api/newsletter-forms/script" async></script>\n<claritia-newsletter form="${id}"></claritia-newsletter>`;
}
