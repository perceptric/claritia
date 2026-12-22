// Writes the form template catalog as JSON for the website (dev-arrowsterr/claritia-site, tools/templates.json),
// which turns it into /templates. Run: node scripts/export-templates.ts > ../claritia-site/tools/templates.json
import { industryLabel, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { fontsUrl, THEMES } from "../src/lib/forms/gallery/themes.ts";
import { siteCss } from "../src/lib/forms/gallery/siteLook.ts";
import { facets } from "../src/lib/forms/gallery/filter.ts";
import { KITS } from "../src/lib/forms/gallery/kits.ts";
import { CARD_FONTS, cardCss, cardHtml, cardPages } from "../src/lib/forms/gallery/card.ts";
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
  // The live forms' stylesheet, on what names a style with `data-s`: the same rules their forms wear in the app.
  formCss: siteCss(),
  fonts: fontsUrl(CARD_FONTS),
  themes: THEMES.map((th) => ({ id: th.id, name: th.name, mood: th.mood, swatch: [th.soft, th.card, th.accent], fonts: fontsUrl([...new Set([th.font, th.head])]) })),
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
