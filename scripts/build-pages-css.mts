// Builds the plain copy's stylesheet (docs/landing-sites-plan.md section 2), served at /pages/site.css
// (src/app/pages/site.css/route.ts): Tailwind 4 compiles only the classes the page blocks use
// (src/components/app/pages/render.tsx) with the app's tokens (the @theme block of src/app/globals.css), light only.
// Then every rule is scoped under .claritia-page (weighed as an id) and taken out of its cascade layer, so it neither touches nor loses
// to the WordPress or Shopify theme around it (a theme's unlayered rules would beat any layered rule), and rem sizes
// become px at the app's 14px, so a site whose own root size differs draws the page the same as /l/<slug>.
// Runs after next build into .next/static/pages; `--dev` writes .forms/site.css instead, for next dev.
import tailwind from "@tailwindcss/postcss";
import postcss, { type AtRule, type Root, type Rule } from "postcss";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.argv.includes("--dev") ? join(root, ".forms") : join(root, ".next", "static", "pages");
/**
 * The plain copy's root element (src/lib/pages/plain.ts PAGE_CLASS), weighed as an id: :is() takes its heaviest
 * part, and the id never matches anything. So a theme's own `.entry-content p { margin: 1.5em }` (a class and a tag)
 * loses to the page's reset, while the page's utilities still beat its reset as they do on /l/<slug>.
 */
const SCOPE = ":is(.claritia-page,#claritia-page-scope)";
/** The app's root size (html in src/app/globals.css): 1rem on /l/<slug>. */
const ROOT_PX = 14;
/** Fails over this, gzipped: the page's whole look should stay small. */
const LIMIT = 16 * 1024;
const DECIMALS = 3;

// The token block in globals.css: "@theme {\n  --font-sans: …;\n}" matches (it holds no braces inside).
// https://regex101.com/?regex=%40theme%20%5C%7B%5B%5E%7D%5D*%5C%7D&testString=%40theme%20%7B%20--a%3A%201px%3B%20%7D
const THEME = /@theme \{[^}]*\}/;
// A rem length in a value: "1.125rem" and ".5rem" match (1.125, .5); "12px" and "2em" don't.
// https://regex101.com/?regex=(-%3F%5Cd*%5C.%3F%5Cd%2B)rem%5Cb&testString=calc(1.125rem%20*%20.5rem)
const REM = /(-?\d*\.?\d+)rem\b/g;
// The document's own roots, which become the page's root: ":root", ":host", "html" and "body" match; "a" doesn't.
// https://regex101.com/?regex=%5E(%3Aroot%7C%3Ahost%7Chtml%7Cbody)%24&testString=%3Aroot
const DOC_ROOT = /^(:root|:host|html|body)$/;

// Keyframe at-rules, whose steps aren't selectors: "keyframes" and "-webkit-keyframes" match; "media" doesn't.
// https://regex101.com/?regex=keyframes%24&testString=-webkit-keyframes
const KEYFRAMES = /keyframes$/i;

/** The @theme block of globals.css, with the page's own copy of Inter first. */
export function themeBlock(globals: string): string {
  const m = THEME.exec(globals);
  if (!m) throw new Error("No @theme block in src/app/globals.css");
  return m[0].replace('--font-sans: "Inter",', '--font-sans: "Claritia Inter", "Inter",');
}

/** The page's own look (src/app/page-look.css), light only, as the root's tokens: they win over the app's below. */
export function pageLook(css: string): string {
  const at = css.indexOf(".page-look {");
  if (at < 0) throw new Error("No .page-look block in src/app/page-look.css");
  return `:root ${css.slice(css.indexOf("{", at), css.indexOf("}", at) + 1)}`;
}

/** Tailwind's input: the blocks' classes, the plain copy's own wrapper classes, the tokens and the app's base. */
export function input(globals: string, look: string): string {
  return [
    '@import "tailwindcss" source(none);',
    `@source "${join(root, "src", "components", "app", "pages", "render.tsx")}";`,
    '@source inline("min-h-screen bg-card text-text font-sans antialiased");',
    themeBlock(globals),
    `@layer base { ${pageLook(look)} }`,
    "@layer base { h1, h2, h3 { font-weight: 500; letter-spacing: -0.025em; } }",
    // A theme's own sizes for text (`.entry-content p { font-size: 1.8rem }`) don't reach the page: text inherits,
    // as it does on /l/<slug>, until a utility says otherwise.
    "@layer base { p, span, a, blockquote, figcaption, li { font-size: inherit; line-height: inherit; font-family: inherit; letter-spacing: inherit; } }",
  ].join("\n");
}

const px = (rem: string) => `${Number((Number(rem) * ROOT_PX).toFixed(DECIMALS))}px`;

/** A selector under the page's root: ":root" is the root itself, "a:hover" becomes "<root> a:hover". */
export function scoped(selector: string): string {
  const s = selector.trim();
  if (DOC_ROOT.test(s)) return SCOPE;
  return `${SCOPE} ${s}`;
}

/** Scope every rule, unwrap every cascade layer and turn rem into px (outside media queries). */
export function scopeCss(css: Root): Root {
  css.walkAtRules("layer", (at: AtRule) => {
    if (at.nodes && at.nodes.length > 0) at.replaceWith(at.nodes);
    else at.remove();
  });
  css.walkRules((rule: Rule) => {
    const parent = rule.parent;
    if (parent?.type === "atrule" && KEYFRAMES.test((parent as AtRule).name)) return;
    rule.selectors = [...new Set(rule.selectors.map(scoped))];
  });
  css.walkDecls((d) => {
    d.value = d.value.replace(REM, (_m, n: string) => px(n));
  });
  return css;
}

/** The font and the root's own look (src/app/globals.css html and body), after the scoped rules. */
const ROOT_CSS = `@font-face{font-family:"Claritia Inter";src:url("/pages/inter.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
${SCOPE}{font-size:${ROOT_PX}px;letter-spacing:-0.006em;font-feature-settings:"cv11","ss01";font-variant-numeric:tabular-nums;color:var(--color-text);-webkit-font-smoothing:antialiased}`;

export async function buildSiteCss(): Promise<string> {
  const globals = readFileSync(join(root, "src", "app", "globals.css"), "utf8");
  const look = readFileSync(join(root, "src", "app", "page-look.css"), "utf8");
  const built = await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(input(globals, look), { from: join(root, "src", "app", "pages-site.css") });
  const css = scopeCss(postcss.parse(built.css)).toString();
  return `${css}\n${ROOT_CSS}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const css = await buildSiteCss();
  const gz = gzipSync(css, { level: 9 }).length;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "site.css"), css);
  console.log(`pages site.css ${css.length} bytes, ${gz} gzipped (limit ${LIMIT})`);
  if (gz > LIMIT) {
    console.error(`pages site.css is ${gz - LIMIT} bytes over the ${LIMIT} byte limit.`);
    process.exit(1);
  }
}
