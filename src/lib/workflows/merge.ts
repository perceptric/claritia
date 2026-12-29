// Merge fields in an email: {{first_name|there}}. Unknown keys and blanks take the fallback. Kept apart from the
// engine (which needs node:crypto) so the browser can use it.

export const MERGE_KEYS = ["first_name", "last_name", "company", "title"] as const;
export const MERGE = /\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/g;

/** A workflow's event values (T10): {{event.days_left|soon}}, read from vars["event.days_left"]. */
export const EVENT_MERGE = /\{\{\s*event\.([A-Za-z0-9_]+)\s*(?:\|([^}]*))?\}\}/g;

export function fillMerge(text: string, vars: Record<string, string | null | undefined>): string {
  return text
    .replace(MERGE, (_, k: string, fallback?: string) => {
      const v = (MERGE_KEYS as readonly string[]).includes(k) ? vars[k] : undefined;
      return v && v.trim() ? v.trim() : unquote((fallback ?? "").trim());
    })
    .replace(EVENT_MERGE, (_, k: string, fallback?: string) => {
      const v = vars[`event.${k}`];
      return v && v.trim() ? v.trim() : unquote((fallback ?? "").trim());
    });
}

/** An event's properties as merge values: event.<key>, scalars only, each up to 500 characters. */
export function eventVars(props: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (!/^[A-Za-z0-9_]{1,60}$/.test(k) || v === null || typeof v === "object") continue;
    out[`event.${k}`] = String(v).slice(0, 500);
  }
  return out;
}

/** Merge fields that have no fallback, which would leave a gap for a contact missing that value. */
export function mergeGaps(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(MERGE)) if (m[2] === undefined || !(MERGE_KEYS as readonly string[]).includes(m[1]!)) out.push(m[0]);
  // An event's value (T10) may be missing from the call too.
  for (const m of text.matchAll(EVENT_MERGE)) if (m[2] === undefined) out.push(m[0]);
  return out;
}

// Anything in double braces, its inside in group 1: "{{contact.first_name}}" matches; "{first_name}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7B(%5B%5E%7B%7D%5D*)%5C%7D%5C%7D&testString=%7B%7Bcontact.first_name%7D%7D
const BRACES = /\{\{([^{}]*)\}\}/g;
const SNIPPET = "snippet:";

/** What an email to a contact holds in {{…}} that the send doesn't fill: a mistyped field readers would see as typed. */
export function unknownFields(text: string): string[] {
  const left = text.replace(MERGE, (all, k: string) => ((MERGE_KEYS as readonly string[]).includes(k) || BUILT_IN.has(k) ? "" : all)).replace(EVENT_MERGE, "");
  return [...new Set([...left.matchAll(BRACES)].filter((m) => !m[1]!.startsWith(SNIPPET)).map((m) => m[0]))];
}

/** Built-in fields the sender fills (src/lib/email/render.ts), never asked of the API. */
const BUILT_IN = new Set(["unsubscribe_url", "company_address", "preferences_url"]);

/**
 * One {{…}} of a transactional email (T5): its key (`order`, or `event.order`, which reads the same data) and its
 * fallback after a bar. A fallback may be quoted, "there" or &quot;there&quot; (as the email's HTML holds it), with
 * \" inside; a quote that never closes, or a missing }}, leaves the text as it is.
 */
export type DataToken = { start: number; end: number; key: string; fallback?: string };

const KEY_AT = /^(?:event\.)?[A-Za-z_][A-Za-z0-9_]*/;
const QUOTE_HTML = "&quot;";

/** Drop the quotes around a fallback ("there" or &quot;there&quot;), and its \" escapes. */
export function unquote(f: string): string {
  if (f.length >= 2 && f.startsWith('"') && f.endsWith('"')) return f.slice(1, -1).replace(/\\(["\\])/g, "$1");
  if (f.length >= 2 * QUOTE_HTML.length && f.startsWith(QUOTE_HTML) && f.endsWith(QUOTE_HTML)) return f.slice(QUOTE_HTML.length, -QUOTE_HTML.length);
  return f;
}

/** Where a fallback that starts at i ends (the index after it), or -1 when its quote never closes. */
function fallbackEnd(text: string, i: number): number {
  if (text[i] === '"') {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === "\\") j++;
      else if (text[j] === '"') return j + 1;
    }
    return -1;
  }
  if (text.startsWith(QUOTE_HTML, i)) {
    const j = text.indexOf(QUOTE_HTML, i + QUOTE_HTML.length);
    return j < 0 ? -1 : j + QUOTE_HTML.length;
  }
  const j = text.indexOf("}}", i);
  return j < 0 ? -1 : j;
}

/** Every {{key}} and {{key | "fallback"}} in a text, in order. */
export function dataTokens(text: string): DataToken[] {
  const out: DataToken[] = [];
  let at = text.indexOf("{{");
  while (at >= 0) {
    let i = at + 2;
    while (text[i] === " ") i++;
    const key = KEY_AT.exec(text.slice(i, i + 200))?.[0];
    let token: DataToken | null = null;
    if (key) {
      i += key.length;
      while (text[i] === " ") i++;
      let fallback: string | undefined;
      if (text[i] === "|") {
        i++;
        while (text[i] === " ") i++;
        const end = fallbackEnd(text, i);
        if (end >= 0) {
          fallback = text.slice(i, end).trim();
          i = end;
          while (text[i] === " ") i++;
        } else i = -1;
      }
      if (i >= 0 && text.startsWith("}}", i)) token = { start: at, end: i + 2, key, ...(fallback !== undefined ? { fallback } : {}) };
    }
    if (token) out.push(token);
    at = text.indexOf("{{", token ? token.end : at + 2);
  }
  return out;
}

/** The data a key reads: {{event.order}} and {{order}} both read data.order. */
export const dataKey = (k: string) => (k.startsWith("event.") ? k.slice("event.".length) : k);

/** Transactional emails (docs/audienceful-gaps-plan.md G6, T5): any {{key}} takes the send's data, else its fallback. */
export function fillData(text: string, vars: Record<string, string | null | undefined>): string {
  let out = "";
  let from = 0;
  for (const t of dataTokens(text)) {
    const v = vars[dataKey(t.key)] ?? vars[t.key];
    out += text.slice(from, t.start) + (v && String(v).trim() ? String(v).trim() : unquote(t.fallback ?? ""));
    from = t.end;
  }
  return out + text.slice(from);
}

/** The data fields an email needs: {{key}} with no fallback, each once, in order, as data keys (event. dropped). */
export function neededData(...texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const m of dataTokens(t)) if (m.fallback === undefined && !BUILT_IN.has(m.key)) out.add(dataKey(m.key));
  return [...out];
}

/** Every data key an email uses, with or without a fallback (the sample event's warning chips). */
export function usedData(...texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const m of dataTokens(t)) if (!BUILT_IN.has(m.key)) out.add(dataKey(m.key));
  return [...out];
}
