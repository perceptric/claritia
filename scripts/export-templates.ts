// Writes the form template catalog as JSON for the website (dev-arrowsterr/claritia-site, tools/templates.json),
// which turns it into /templates. Run: node scripts/export-templates.ts > ../claritia-site/tools/templates.json
import { industryLabel, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { FONTS, fontsUrl, themeArt, themeVars, THEMES, type FontKey } from "../src/lib/forms/gallery/themes.ts";
import { facets } from "../src/lib/forms/gallery/filter.ts";
import { KITS } from "../src/lib/forms/gallery/kits.ts";
import { cardCss, cardHtml, cardPages } from "../src/lib/forms/gallery/card.ts";
import { pageEach, pagesOf, withPages } from "../src/lib/forms/gallery/pages.ts";
import { CATEGORIES, DOES, FAMILIES, FEATURES, LENGTHS, MIN_SHOWN, SUBS, TEAMS, seconds } from "../src/lib/forms/gallery/taxonomy.ts";
import { INDUSTRIES, KIND_LABEL, USE_CASES } from "../src/lib/forms/gallery/types.ts";

const out = {
  industries: INDUSTRIES,
  useCases: USE_CASES,
  minShown: MIN_SHOWN,
  families: FAMILIES,
  categories: CATEGORIES,
  teams: TEAMS,
  subs: SUBS,
  features: FEATURES,
  lengths: LENGTHS,
  does: DOES,
  kits: KITS,
  kinds: KIND_LABEL,
  // The cards' stylesheet; each template's picture is in `card` (card.ts).
  cardCss: cardCss(),
  fonts: fontsUrl(Object.keys(FONTS) as FontKey[]),
  themes: THEMES.map((th) => ({ id: th.id, name: th.name, mood: th.mood, layout: th.layout, dark: !!th.dark, pattern: th.pattern, input: th.input, shadow: th.shadow, swatch: [th.soft, th.card, th.accent], vars: themeVars(th), art: themeArt(th) })),
  templates: TEMPLATES.map((t) => ({
    id: t.id,
    slug: templateSlug(t),
    industry: t.industry,
    industryLabel: industryLabel(t.industry),
    tags: t.tags,
    name: t.name,
    blurb: t.blurb,
    featured: !!t.featured,
    theme: templateTheme(t),
    phi: !!t.phi,
    internal: !!t.internal,
    ...facets(t),
    seconds: seconds(t),
    added: t.added ?? "",
    // The website has no one-question-at-a-time screen: those come as pages of one question each.
    schema: pageEach(t).schema,
    // One page or multi-page: how it comes, the form the other way (pages.ts), and how many pages multi-page has.
    pages: pagesOf(t),
    alt: pageEach(withPages(t, pagesOf(t) === "one" ? "multi" : "one")).schema,
    count: cardPages(t),
    card: cardHtml(t),
  })),
};
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
