// Writes the email template gallery for the website (claritia-site), which turns it into /email-templates: the words in
// tools/emails.json and each email's HTML in assets/email-templates, in its made-up brand (gallery/brands.ts).
//   node scripts/export-emails.ts ../claritia-site
// The HTML keeps its merge tags, with {{company_name}} and {{company_address}} where the brand's own were, so the page
// can fill them for the preview and leave clear blanks in the copy people take to another tool.
import { mkdirSync, writeFileSync } from "node:fs";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { sampleBrand } from "../src/lib/design/email/gallery/brands.ts";
import { EMAIL_TEMPLATES } from "../src/lib/design/email/gallery/catalog.ts";
import { industryLabel } from "../src/lib/design/email/gallery/filter.ts";
import { templateDoc } from "../src/lib/design/email/gallery/kit.ts";
import { USE_CASES } from "../src/lib/design/email/gallery/types.ts";
import { emailTokens } from "../src/lib/design/email/look.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { INDUSTRIES } from "../src/lib/forms/gallery/types.ts";

const site = process.argv[2];
if (!site) throw new Error("Say where the website is: node scripts/export-emails.ts ../claritia-site");
const dir = `${site}/assets/email-templates`;
mkdirSync(dir, { recursive: true });

const used = new Set(EMAIL_TEMPLATES.map((t) => t.industry));
const templates = EMAIL_TEMPLATES.map((t) => {
  const brand = sampleBrand(t);
  const tokens = emailTokens(brand.tokens);
  const { html } = compileEmail(readSystem({}, tokens), templateDoc(t), { tokens, brandName: brand.name, fontUrl: tokens.fontUrl });
  writeFileSync(`${dir}/${t.slug}.html`, html.replaceAll(brand.name, "{{company_name}}").replaceAll(brand.address, "{{company_address}}"));
  return { slug: t.slug, name: t.name, useCase: t.useCase, industry: t.industry, industryLabel: industryLabel(t.industry), subject: t.subject, alts: t.alts, preheader: t.preheader, blurb: t.blurb, when: t.when, tip: t.tip, sends: t.sends, brand: { name: brand.name, address: brand.address, color: tokens.accent } };
});
writeFileSync(`${site}/tools/emails.json`, `${JSON.stringify({ useCases: USE_CASES, industries: INDUSTRIES.filter((i) => used.has(i.value)), templates }, null, 1)}\n`);
console.log(`wrote ${templates.length} emails`);
