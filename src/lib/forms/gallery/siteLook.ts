// The live forms on the website's template pages wear the very rules a form made from the template wears: its page
// draws the same parts (claritia-site tools/templates.py, `field`), with these names. Written there by
// scripts/export-templates.ts.
import { QUESTION_CSS } from "../faces.ts";
import { allKindCss } from "../../studio/kinds.ts";
import { lastRules } from "../../studio/styleCss.ts";
import { formToPage } from "../../studio/fromForm.ts";
import { emptyForm } from "../schema.ts";
import { wearCss, wearRules, type Wearer } from "./wear.ts";

/** A form's classes as the website's: the same words after "cf-", so they never meet the site's own .btn or .card. */
const SITE: Wearer = {
  prefix: "cf-",
  drop: /legend|\[data-cl-step\][^,]*::after|\.(hp|fl|link|card|logo)\b/,
  wide: true,
  names: [
    [/\bh([12])\.heading/g, ".heading.h$1"],
    [/(^|[\s>])header\b/g, "$1.header"],
    [/\.(?=[a-z])/g, ".cf-"],
  ],
};
/**
 * How a page is laid out, the same for every form (src/lib/studio/fromForm.ts pageCss), then the styles, then each
 * kind of form's own layout, in the order a form made in the app has them.
 */
export const siteCss = (): string => [wearRules(QUESTION_CSS, SITE), wearRules(formToPage(emptyForm(), { kind: "table" }).css, SITE), wearCss(SITE), wearRules(allKindCss(), SITE), wearRules(lastRules, SITE)].join("\n");
