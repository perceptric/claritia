// The styles on things that aren't a live form: the template cards (card.ts) and the website's template pages
// (scripts/export-templates.ts). A style is written once, in a form's own classes (src/lib/studio/styleCss.ts and
// looks.ts); this gives the same rules another drawing's class names, so what's shown always matches the form it
// opens. A rule about a part the drawing doesn't have is left out. Server and browser.

import { TIDY } from "../../studio/b2bBase.ts";
import { TIDY_STYLES } from "../../studio/b2bLooks.ts";
import { LOOKS } from "../../studio/looks.ts";
import { sharedRules, styleVars } from "../../studio/styleCss.ts";
import { THEMES } from "./themes.ts";

export type Wearer = {
  /** A form's classes as this drawing's, applied in order to a whole selector. */
  names: [RegExp, string][];
  /** Selectors about parts or states this drawing doesn't have. */
  drop: RegExp;
  /** What every class of this drawing starts with; a selector left with any other class is dropped. */
  prefix: string;
  /** Keep rules for wide forms and people's settings (@container, @media). */
  wide?: boolean;
};

type Rule = { sel: string; body: string } | { at: string; rules: Rule[] };

/** CSS as rules. Enough for the sheets we write ourselves: no comments, no braces in strings. */
function parse(css: string): Rule[] {
  const out: Rule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    let end = open + 1;
    for (let depth = 1; end < css.length && depth; end++) depth += css[end] === "{" ? 1 : css[end] === "}" ? -1 : 0;
    const sel = css.slice(i, open).trim();
    const body = css.slice(open + 1, end - 1).trim();
    out.push(sel.startsWith("@") ? { at: sel, rules: parse(body) } : { sel, body });
    i = end;
  }
  return out;
}

/** A selector list's parts: split at the commas outside brackets. */
function split(list: string): string[] {
  const out = [""];
  let depth = 0;
  for (const c of list) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "," && !depth) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}

/** One selector in the drawing's classes, or null when it's about something the drawing doesn't have. */
function rename(sel: string, w: Wearer): string | null {
  // The options of :is() one by one, so one unknown part doesn't take the others with it.
  let ok = true;
  const lists: string[] = [];
  let s = sel.replace(/:is\(((?:[^()]|\([^()]*\))*)\)/g, (_, inner: string) => {
    const kept = split(inner).map((x) => rename(x, w)).filter((x): x is string => !!x);
    if (!kept.length) ok = false;
    lists.push(kept.length === 1 && !/[\s>+~]/.test(kept[0]!) ? kept[0]! : `:is(${kept.join(",")})`);
    return `\u0000${lists.length - 1}\u0000`;
  });
  if (!ok || w.drop.test(s)) return null;
  for (const [re, to] of w.names) s = s.replace(re, to);
  if ((s.match(/\.[a-z][\w-]*/gi) ?? []).some((c) => !c.startsWith(`.${w.prefix}`) && !/^\.(on|is-)/.test(c))) return null;
  return s.replace(/\u0000(\d+)\u0000/g, (_, n: string) => lists[+n]!);
}

function write(rules: Rule[], w: Wearer, scope: string): string {
  return rules
    .map((r) => {
      if ("at" in r) {
        const inner = w.wide ? write(r.rules, w, scope) : "";
        return inner ? `${r.at}{${inner}}` : "";
      }
      const sels = split(r.sel).map((x) => rename(x, w)).filter((x): x is string => !!x);
      return sels.length ? `${sels.map((x) => scope + x).join(",")}{${r.body}}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

/** Every style's variables, on whatever names the style: `data-s`. */
export const styleVarsCss = () => THEMES.map((t) => `[data-s="${t.id}"]{${Object.entries(styleVars(t)).map(([k, v]) => `${k}:${v}`).join(";")}}`).join("\n");

/** Any form's rules in a drawing's own classes. */
export const wearRules = (css: string, w: Wearer): string => write(parse(css), w, "");

/** The rules all styles share, then each style's look, in a drawing's own classes. */
export function wearCss(w: Wearer): string {
  const shared = wearRules(sharedRules, w);
  // What the B2B styles share is written once for all of them, before what each adds.
  const tidy = write(parse(TIDY), w, `:where(${TIDY_STYLES.map((id) => `[data-s="${id}"]`).join(",")}) `);
  const looks = THEMES.map((t) => write(parse((LOOKS[t.id] ?? "").replace(TIDY, "")), w, `:where([data-s="${t.id}"]) `));
  return [shared, tidy, ...looks].filter(Boolean).join("\n");
}
