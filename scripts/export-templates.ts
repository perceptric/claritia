// Writes the form template catalog as JSON for the website (dev-arrowsterr/claritia-site, tools/templates.json),
// which turns it into /templates. Run: node scripts/export-templates.ts > ../claritia-site/tools/templates.json
import { face, FACE_NAMES, THUMB } from "../src/lib/forms/faces.ts";
import { industryLabel, templateSlug, templateTheme, TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { asksNews } from "../src/lib/forms/gallery/convert.ts";
import { fontsUrl, THEMES } from "../src/lib/forms/gallery/themes.ts";
import { siteCss } from "../src/lib/forms/gallery/siteLook.ts";
import { facets } from "../src/lib/forms/gallery/filter.ts";
import { KITS } from "../src/lib/forms/gallery/kits.ts";
import { CARD_FONTS, cardCss, cardHtml, cardPages } from "../src/lib/forms/gallery/card.ts";
import { pageEach, pagesOf, withPages } from "../src/lib/forms/gallery/pages.ts";
import { CATEGORIES, DOES, FAMILIES, FEATURES, LENGTHS, MIN_SHOWN, SUBS, TEAMS, seconds } from "../src/lib/forms/gallery/taxonomy.ts";
import { nextStep } from "../src/lib/forms/gallery/nextStep.ts";
import { publishRefusals } from "../src/lib/studio/publishCheck.ts";
import { templateDraft } from "../src/lib/studio/templatePage.ts";
import { filterTemplates } from "../src/lib/forms/gallery/filter.ts";
import { kindOf, TEMPLATE_KINDS } from "../src/lib/forms/gallery/kinds.ts";
import { INDUSTRIES, KIND_LABEL, USE_CASES } from "../src/lib/forms/gallery/types.ts";

// A patient's form can't be saved for later in the app (templatePage.ts), so the website doesn't offer it either.
const shown = <S extends { resume?: boolean }>(s: S, phi?: boolean): S => (phi && s.resume ? { ...s, resume: undefined } : s);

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
  // The twelve kinds of form, for the Kind menu; each template's is in `kind`.
  formKinds: TEMPLATE_KINDS,
  // The order the app's gallery shows them in, so neighbors differ on the website too.
  order: filterTemplates({}).map((t) => t.id),
  // The smileys and the thumb, as a live form draws them.
  icons: { faces: FACE_NAMES.map((_, i) => face(i)), names: FACE_NAMES, thumb: THUMB },
  // The cards' stylesheet; each template's picture is in `card` (card.ts).
  cardCss: cardCss(),
  // The live forms' stylesheet, on what names a style with `data-s`: the same rules their forms wear in the app.
  formCss: siteCss(),
  fonts: fontsUrl(CARD_FONTS),
  // `b2b` puts a style in the menu's "B2B styles" section.
  themes: THEMES.map((th) => ({ id: th.id, name: th.name, mood: th.mood, swatch: [th.soft, th.card, th.accent], fonts: fontsUrl([...new Set([th.font, th.head])]), ...(th.b2b ? { b2b: true } : {}) })),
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
    // Asks what the app doesn't publish yet (publishCheck.ts), so its page says to take those questions out first.
    held: publishRefusals(templateDraft(t, "")).length > 0,
    // The button its thank-you takes once the team adds a link (nextStep.ts).
    next: nextStep(t),
    // Whether it offers news by email, under the button (convert.ts).
    news: asksNews(t),
    ...facets(t),
    seconds: seconds(t),
    added: t.added ?? "",
    // The website has no one-question-at-a-time screen: those come as pages of one question each.
    schema: shown(pageEach(t).schema, t.phi),
    // One page or multi-page: how it comes, the form the other way (pages.ts), and how many pages multi-page has.
    pages: pagesOf(t),
    alt: shown(pageEach(withPages(t, pagesOf(t) === "one" ? "multi" : "one")).schema, t.phi),
    count: cardPages(t),
    kind: kindOf(t),
    card: cardHtml(t),
  })),
};
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
