// The form check (docs/studio-v2-plan.md 6.3, 6.5 and Part 16): no broken form goes live. It reads a studio page the
// way the form script will run it and lists what's wrong in words for the owner, each with the spot to fix it (`go`):
// only what the owner decides (a question, a translation), since layout, contrast, fonts and taps are made
// right by code (src/lib/studio/guard.ts, readable.ts). Errors stop Publish; warnings don't. The Studio runs it as the
// form changes and the server runs it again on Publish. The Studio adds its layout measure (studio.ts, layoutIssues).
// Runs in the browser and on the server: no DOM.

import { languageName } from "./industries.ts";
import { cleanPage, type PageAfter, type PageQuestion } from "./page.ts";
import { AGE_IF, clausesOf } from "./showIf.ts";

/**
 * Where the owner fixes it: On submission ("after"), Languages ("langs"), the Add list ("add"), a page ("page:2",
 * "page:cover", "page:thanks") or a question by name ("q:email").
 */
export type IssueGo = "after" | "langs" | "add" | `page:${string}` | `q:${string}`;
export type Issue = { level: "error" | "warning"; code: string; text: string; go?: IssueGo };

type Node = { tag: string; attrs: Record<string, string>; kids: Node[]; text: string; parent: Node | null };
const VOID = new Set(["input", "img", "br", "hr"]);
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** A small tree of cleaned page HTML (cleanPage's output is always well formed). */
export function pageTree(html: string): Node {
  const root: Node = { tag: "#root", attrs: {}, kids: [], text: "", parent: null };
  let at = root;
  const re = /<(\/?)([a-z][a-z0-9-]*)([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      const t = unesc(m[4]);
      at.kids.push({ tag: "#text", attrs: {}, kids: [], text: t, parent: at });
      continue;
    }
    const name = m[2]!.toLowerCase();
    if (m[1]) {
      for (let n: Node | null = at; n && n !== root; n = n.parent)
        if (n.tag === name) {
          at = n.parent ?? root;
          break;
        }
      continue;
    }
    const attrs: Record<string, string> = {};
    const ar = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)(?:="([^"]*)")?/g;
    let a: RegExpExecArray | null;
    while ((a = ar.exec(m[3]!))) attrs[a[1]!.toLowerCase()] = unesc(a[2] ?? "");
    const node: Node = { tag: name, attrs, kids: [], text: "", parent: at };
    at.kids.push(node);
    if (!VOID.has(name)) at = node;
  }
  return root;
}

const all = (n: Node, test: (x: Node) => boolean, out: Node[] = []): Node[] => {
  for (const k of n.kids) {
    if (test(k)) out.push(k);
    all(k, test, out);
  }
  return out;
};
const textOf = (n: Node): string => (n.tag === "#text" ? n.text : n.kids.map(textOf).join(" ")).replace(/\s+/g, " ").trim();
const inside = (n: Node, test: (x: Node) => boolean) => {
  for (let p = n.parent; p; p = p.parent) if (test(p)) return true;
  return false;
};
const isSubmit = (n: Node) => (n.tag === "button" || n.tag === "input") && n.attrs.type === "submit";

/** The names a show-if reads, and the values it compares them with. */
export function showIfRefs(expr: string): { name: string; values: string[] }[] {
  const out: { name: string; values: string[] }[] = [];
  for (const c of clausesOf(expr)) {
    let m = /^([\w-]+)\s+(?:filled|empty|within\s+\d{1,4}\s+days)$/i.exec(c) ?? AGE_IF.exec(c);
    if (m) {
      out.push({ name: m[1]!, values: [] });
      continue;
    }
    m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c);
    if (m) {
      out.push({ name: m[1]!, values: [...m[2]!.matchAll(/'([^']*)'|"([^"]*)"|([^,\s]+)/g)].map((y) => y[1] ?? y[2] ?? y[3] ?? "") });
      continue;
    }
    m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(\S+))$/.exec(c);
    if (m) out.push({ name: m[1]!, values: m[2] === "==" || m[2] === "!=" ? [m[3] ?? m[4] ?? m[5] ?? ""] : [] });
  }
  return out;
}

// What a form must never ask for in a box, and what it asks only with care (docs/studio-v2-plan.md 6.3).
const SENSITIVE: { code: string; test: RegExp; text: (l: string) => string }[] = [
  { code: "password", test: /\b(pass(word|code|phrase)|pin code|\bpin\b)/i, text: (l) => `"${l}" asks for a password. Forms never ask for logins.` },
  { code: "card", test: /(card number|(?:credit|debit) card(?!s\b)(?!\s+(?:balance|debt|limit|minimum|payment|bill)s?\b)|\bcvv\b|\bcvc\b|card security code|card expir)/i, text: (l) => `"${l}" asks for card details. Take payments with the payment block.` },
  { code: "bank", test: /(account number|routing number|\biban\b|sort code|\bswift\b|\bbic\b|bank details)/i, text: (l) => `"${l}" asks for bank details. Forms never collect them in a box.` },
  { code: "id", test: /(\bssn\b|social security|national insurance|passport number|driver'?s? licen[cs]e number|tax (id|number)|\btin\b|\bsin number|national id)/i, text: (l) => `"${l}" asks for an ID number. Forms never collect ID numbers.` },
  { code: "health", test: /(diagnos|medication|current medicines|prescri|medical (history|record|condition)|health (record|history|condition))/i, text: (l) => `"${l}" asks about health records. Turn on health data for this workspace first, or ask for the reason for the visit in plain words.` },
  // An allergy is an everyday question at a dinner, a party or a camp, and a health record at a clinic (below).
  { code: "allergy", test: /allerg/i, text: (l) => `"${l}" asks about allergies. That's fine for food; a clinic turns on health data for this workspace first.` },
  { code: "protected", test: /(\bage\b|date of birth|\breligio|\bethnic|\brace\b|disabilit|pregnan|marital status|sexual orientation)/i, text: (l) => `"${l}" asks about something hiring and lending laws protect. Leave it out unless the law asks for it.` },
];

export function sensitiveIssues(questions: PageQuestion[], html: string): Issue[] {
  const out: Issue[] = [];
  const seen = new Set<string>();
  if (/<input[^>]*type\s*=\s*["']?password/i.test(html)) out.push({ level: "error", code: "password", text: "The form has a password box. Forms never ask for logins.", go: `q:${/<input[^>]*type\s*=\s*["']?password[^>]*name\s*=\s*["']?([\w-]+)/i.exec(html)?.[1] ?? /<input[^>]*name\s*=\s*["']?([\w-]+)[^>]*type\s*=\s*["']?password/i.exec(html)?.[1] ?? ""}` });
  for (const q of questions) {
    const words = `${q.label} ${q.name.replace(/[_-]+/g, " ")}`;
    for (const s of SENSITIVE) {
      if (!s.test.test(words) || seen.has(`${s.code}:${q.name}`)) continue;
      seen.add(`${s.code}:${q.name}`);
      // Age as a range or "under 18" check is fine on events and education; it's flagged where it's a free answer.
      if (s.code === "protected" && /\bage\b/i.test(words) && q.options.length) continue;
      // A quiz about passwords gives its own answers to pick: nobody types theirs.
      if (s.code === "password" && q.options.length) continue;
      if (s.code === "allergy" && seen.has(`health:${q.name}`)) continue;
      out.push({ level: s.code === "protected" || s.code === "allergy" ? "warning" : "error", code: s.code, text: s.text(q.label), go: `q:${q.name}` });
    }
  }
  return out;
}

/**
 * Everything the page needs to work and to be allowed: questions with labels and their own names, a way through every
 * step, a send button, conditions that point at real questions and answers, a thank-you, and nothing the form must
 * never ask for.
 */
export function checkStudioPage(p: { html: string; after: PageAfter; industry?: string | null; langs?: Record<string, string> }): Issue[] {
  const { html, questions } = cleanPage(p.html);
  const tree = pageTree(html);
  const out: Issue[] = [];
  const add = (level: Issue["level"], code: string, text: string, go?: IssueGo) => out.push({ level, code, text, ...(go ? { go } : {}) });
  const byName = new Map(questions.map((q) => [q.name, q]));

  if (!questions.length) add("error", "no-questions", "The form has no questions to send.", "add");
  for (const q of questions) {
    if (q.twice) add("error", "same-name", `Two questions are both named "${q.name}", so one answer would be lost.`, `q:${q.name}`);
    // A hidden value has no words to show: its name is only the team's.
    if (["radio", "multi", "checkbox", "hidden"].includes(q.type) || q.block?.type === "hidden") continue;
    if (q.labelFrom === "name") add("error", "no-label", `The question "${q.name}" has no label people can see.`, `q:${q.name}`);
    else if (q.labelFrom === "placeholder") add("warning", "placeholder-label", `"${q.label}" uses its placeholder as its label, which disappears as people type.`, `q:${q.name}`);
  }

  // A way through: steps move on, the last step sends, and there's one send button.
  const thanks = all(tree, (n) => "data-cl-thanks" in n.attrs);
  const inThanks = (n: Node) => inside(n, (x) => "data-cl-thanks" in x.attrs);
  const sends = all(tree, (n) => isSubmit(n) && !inThanks(n));
  const steps = all(tree, (n) => "data-cl-step" in n.attrs && !("data-cl-field" in n.attrs) && !inThanks(n));
  if (!sends.length) add("error", "no-send", "The form has no send button.", `page:${Math.max(0, steps.length - 1)}`);
  steps.forEach((s, i) => {
    const last = i === steps.length - 1;
    const next = all(s, (n) => "data-cl-next" in n.attrs).length;
    const send = all(s, isSubmit).length;
    if (!last && !next && !send) add("error", "step-stuck", `Step ${i + 1} has no way forward.`, `page:${i}`);
    if (last && !send && sends.length) add("warning", "send-outside", "The send button isn't on the last step.", `page:${i}`);
  });
  if (!thanks.length) add("warning", "no-thanks", "There's no thank-you message after the send.", "after");

  // A button on the thank-you goes somewhere: with no link the live form leaves it out.
  for (const n of all(tree, (x) => "data-cl-cta" in x.attrs)) if (inThanks(n) && !n.attrs.href) add("warning", "thanks-button", `The "${textOf(n).trim() || "thank-you"}" button has no link, so people won't see it. Add one, or clear the button's words.`, "after");

  // Conditions point at real questions and real answers.
  const pageAt = (n: Node): IssueGo => { const i = steps.findIndex((st) => st === n || inside(n, (x) => x === st)); return inThanks(n) ? "after" : `page:${Math.max(0, i)}`; };
  for (const n of all(tree, (x) => "data-cl-show-if" in x.attrs)) {
    for (const r of showIfRefs(n.attrs["data-cl-show-if"]!)) {
      const q = byName.get(r.name);
      if (!q) {
        add("error", "show-if-gone", `A "Show if" reads "${r.name}", which isn't a question on the form.`, pageAt(n));
        continue;
      }
      if (q.options.length) for (const v of r.values) if (!q.options.some((o) => o.value === v)) add("warning", "show-if-value", `A "Show if" waits for "${v}" on "${q.label}", which isn't one of its answers.`, pageAt(n));
    }
  }

  // Pages: a page or part shown by an answer reads a question on an earlier page, never one that comes after it.
  const pageOf = new Map<string, number>();
  steps.forEach((st, i) => {
    for (const n of all(st, (x) => !!(x.attrs.name || x.attrs["data-cl-name"]))) {
      const name = n.attrs.name || n.attrs["data-cl-name"]!;
      if (!pageOf.has(name)) pageOf.set(name, i);
    }
  });
  steps.forEach((st, i) => {
    const readers = [...("data-cl-show-if" in st.attrs ? [{ n: st, self: true }] : []), ...all(st, (x) => "data-cl-show-if" in x.attrs).map((n) => ({ n, self: false }))];
    for (const { n, self } of readers)
      for (const r of showIfRefs(n.attrs["data-cl-show-if"]!)) {
        const at = pageOf.get(r.name);
        if (at === undefined || (self ? at < i : at <= i)) continue;
        const q = byName.get(r.name);
        add("error", "show-if-later", self ? `Page ${i + 1} shows by "${q?.label ?? r.name}", which is asked on page ${at + 1}, so it never shows.` : `A part of page ${i + 1} shows by "${q?.label ?? r.name}", which is asked on a later page, so it never shows.`, `page:${i}`);
      }
  });

  // After the send: a page needs a full address.
  const a = p.after;
  if (a.kind === "page" && !/^https:\/\/[^\s]+\.[^\s]+/.test(a.url ?? "")) add("error", "page-url", "On submission opens a page, but its address isn't a full https link.", "after");
  if (a.always?.email && !a.always.to?.length) add("error", "always-email", "Notification emails the team, but has no emails yet. Add them in On submission.", "after");

  // Without an email, answers can't become contacts.
  if (!questions.some((q) => q.type === "email" || q.save === "email")) add("warning", "no-email", "There's no email question, so answers won't become contacts.", "add");

  // The logo has words for screen readers.
  for (const n of all(tree, (x) => x.tag === "img" && "data-cl-logo" in x.attrs)) if (!(n.attrs.alt ?? "").trim()) add("warning", "logo-alt", "The logo has no words for screen readers.", "page:0");

  // A file box of the page's own can't upload: uploads are the file block.
  if (/<input[^>]*type\s*=\s*["']?file/i.test(p.html)) add("error", "file-input", "A file box on the page can't upload files. Use the file upload block.", `q:${/<input[^>]*type\s*=\s*["']?file[^>]*name\s*=\s*["']?([\w-]+)/i.exec(p.html)?.[1] ?? ""}`);
  // The page as written: the cleaner turns a password box into a text box, so it's read before cleaning.
  const sens = sensitiveIssues(questions, p.html);
  // Hiring, lending and housing laws: protected questions are stopped there, not just noted.
  if (p.industry === "recruiting" || p.industry === "finance" || p.industry === "realestate") for (const i of sens) if (i.code === "protected") i.level = "error";
  // An allergy beside other health questions, or on a clinic's form, is part of a health record.
  if (p.industry === "health" || sens.some((i) => i.code === "health")) for (const i of sens) if (i.code === "allergy") i.level = "error";
  out.push(...sens);
  const words = textOf(tree).toLowerCase();
  if (p.industry === "legal" && !/(doesn'?t|does not|won'?t|will not) (make|create|form)|not legal advice|attorney.client|no lawyer.client/.test(words))
    add("warning", "legal-notice", "Law firms usually say that sending the form doesn't make someone a client.", `page:${Math.max(0, steps.length - 1)}`);
  if (p.industry === "education" && questions.some((q) => /\b(age|grade|year|date of birth)\b/i.test(q.label)) && !/(parent|guardian)/.test(words))
    add("warning", "parent", "Students may be under 13: ask for a parent or guardian's details.", "add");
  // Each language is the same form in other words: the same questions, names and answers.
  for (const [code, other] of Object.entries(p.langs ?? {})) {
    const name = languageName(code);
    const qs = cleanPage(other).questions;
    const sig = (list: PageQuestion[]) => list.map((q) => `${q.name}:${q.type}:${q.options.map((o) => o.value).join("|")}`).sort().join(",");
    if (sig(qs) !== sig(questions)) add("error", "lang-differs", `The ${name} version doesn't have the same questions and answers. Translate it again.`, "langs");
    else if (qs.some((q) => q.labelFrom === "name" && !["radio", "multi", "checkbox"].includes(q.type))) add("error", "lang-label", `A question in the ${name} version has no label.`, "langs");
  }

  // One line per problem.
  const seen = new Set<string>();
  return out.filter((i) => (seen.has(i.text) ? false : (seen.add(i.text), true)));
}

export const errorsIn = (issues: Issue[]) => issues.filter((i) => i.level === "error");
export { textOf };
