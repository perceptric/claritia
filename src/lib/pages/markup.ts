// A landing page's blocks as an HTML string, for the plain copy (docs/landing-sites-plan.md section 2). Route handlers
// run as React Server Components, where react-dom/server isn't allowed, so this draws the elements itself. It knows
// what src/components/app/pages/render.tsx makes: function components without hooks, fragments, arrays, text, plain
// tags with attributes, and dangerouslySetInnerHTML. Anything else (a hook, a context, a lazy or async component)
// throws, so a change to the blocks that this can't draw fails loudly instead of drawing the page wrong.

const ELEMENT = Symbol.for("react.transitional.element");
const OLD_ELEMENT = Symbol.for("react.element");
const FRAGMENT = Symbol.for("react.fragment");
/** Tags with no closing tag. */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** React's prop names that differ from the attribute. */
const ATTR: Record<string, string> = { className: "class", htmlFor: "for", tabIndex: "tabindex", readOnly: "readonly", autoComplete: "autocomplete", crossOrigin: "crossorigin", referrerPolicy: "referrerpolicy", srcSet: "srcset", fetchPriority: "fetchpriority" };
/** Props that are React's, not attributes. */
const SKIP = new Set(["children", "key", "ref", "dangerouslySetInnerHTML", "suppressHydrationWarning", "suppressContentEditableWarning"]);

// A tag name: "div" and "claritia-form" match; "Div" and "a b" don't.
// https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9-%5D*%24&testString=claritia-form
const TAG = /^[a-z][a-z0-9-]*$/;
// An attribute name: "href", "data-id" and "aria-label" match; "on click" and "x\"y" don't.
// https://regex101.com/?regex=%5E%5Ba-zA-Z%5D%5Ba-zA-Z0-9%3A-%5D*%24&testString=aria-label
const NAME = /^[a-zA-Z][a-zA-Z0-9:-]*$/;
// A capital letter inside a style name: "C" in "backgroundColor" matches; "color" has none.
// https://regex101.com/?regex=%5BA-Z%5D&testString=backgroundColor
const CAPITAL = /[A-Z]/g;

type El = { $$typeof?: symbol; type?: unknown; props?: Record<string, unknown> };

/** Text safe between tags: & < > escaped. */
export const escapeText = (s: string) => s.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");
/** Text safe inside a double-quoted attribute. */
export const escapeAttr = (s: string) => escapeText(s).split('"').join("&quot;");

function styleText(v: unknown): string {
  if (!v || typeof v !== "object") return "";
  return Object.entries(v as Record<string, unknown>)
    .filter(([, x]) => x !== null && x !== undefined && x !== "")
    .map(([k, x]) => `${k.startsWith("--") ? k : k.replace(CAPITAL, (c) => `-${c.toLowerCase()}`)}:${String(x)}`)
    .join(";");
}

function attrs(props: Record<string, unknown>): string {
  return Object.entries(props)
    .map(([k, v]) => {
      if (SKIP.has(k) || v === null || v === undefined || v === false || typeof v === "function" || typeof v === "symbol") return "";
      const name = ATTR[k] ?? k;
      if (!NAME.test(name)) return "";
      if (v === true) return ` ${name}=""`;
      const value = name === "style" ? styleText(v) : String(v);
      return ` ${name}="${escapeAttr(value)}"`;
    })
    .join("");
}

/** A React tree as HTML. */
export function renderMarkup(node: unknown): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string") return escapeText(node);
  if (typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(renderMarkup).join("");
  const el = node as El;
  if (typeof node !== "object" || (el.$$typeof !== ELEMENT && el.$$typeof !== OLD_ELEMENT)) throw new Error("renderMarkup: not a React element");
  const props = el.props ?? {};
  if (el.type === FRAGMENT) return renderMarkup(props.children);
  if (typeof el.type === "function") return renderMarkup((el.type as (p: Record<string, unknown>) => unknown)(props));
  if (typeof el.type !== "string" || !TAG.test(el.type)) throw new Error(`renderMarkup: can't draw ${String(el.type)}`);
  const tag = el.type;
  const open = `<${tag}${attrs(props)}>`;
  if (VOID.has(tag)) return open;
  const inner = props.dangerouslySetInnerHTML as { __html?: unknown } | undefined;
  const body = inner && typeof inner.__html === "string" ? inner.__html : renderMarkup(props.children);
  return `${open}${body}</${tag}>`;
}
