// The live forms on the website's template pages wear the very rules a form made from the template wears: its page
// draws the same parts (claritia-site tools/templates.py, `field`), with these names. Written there by
// scripts/export-templates.ts.
import { lastRules } from "../../studio/styleCss.ts";
import { templateDraft } from "../../studio/templatePage.ts";
import { TEMPLATES } from "./catalog.ts";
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
/** How a page is laid out, the same for every form (src/lib/studio/fromForm.ts pageCss), then the styles. */
export const siteCss = (): string => [wearRules(templateDraft(TEMPLATES[0]!, "").page!.css, SITE), wearCss(SITE), wearRules(lastRules, SITE)].join("\n");
