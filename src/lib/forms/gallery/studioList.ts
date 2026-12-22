// The templates the Form Studio shows on an empty canvas (docs/form-templates.md): every template, most used first,
// with its families, question and page counts, the words search looks in, and its card (card.ts). Browser.

import { industryLabel, questionCount, templateTheme } from "./catalog.ts";
import { cardCss, cardHtml, cardPages, CARD_FONTS } from "./card.ts";
import { filterTemplates, valuesIn } from "./filter.ts";
import { kindOf, TEMPLATE_KINDS, templateKindLabel } from "./kinds.ts";
import type { PagesMode } from "./pages.ts";
import { categoryLabel, FAMILIES } from "./taxonomy.ts";
import { fontsUrl } from "./themes.ts";
import type { FormTemplate } from "./types.ts";
import { UserError } from "../../errors.ts";

export type StudioTemplate = {
  id: string;
  name: string;
  blurb: string;
  fams: string[];
  /** What kind of form it is (kinds.ts). */
  kind: string;
  n: number;
  /** How many pages it has when it's multi-page. */
  pages: number;
  words: string;
  /** The card's picture, both versions in one (card.ts). */
  card: string;
};
export type StudioTemplates = { list: StudioTemplate[]; families: { id: string; label: string }[]; kinds: { id: string; label: string }[]; css: string; fonts: string };

/** The words search looks in: the template's name, line, industry, categories and kind. */
export const templateWords = (t: FormTemplate): string => [t.name, t.blurb, industryLabel(t.industry), ...(t.categories ?? []).map(categoryLabel), templateKindLabel(kindOf(t))].join(" ").toLowerCase();

export function studioTemplate(t: FormTemplate): StudioTemplate {
  return {
    id: t.id,
    name: t.name,
    blurb: t.blurb,
    fams: valuesIn(t, "family"),
    kind: kindOf(t),
    n: questionCount(t),
    pages: cardPages(t),
    words: templateWords(t),
    card: cardHtml(t),
  };
}

export function studioTemplates(): StudioTemplates {
  return { list: filterTemplates({}, "", "popular").map(studioTemplate), families: FAMILIES.map((f) => ({ id: f.id, label: f.label })), kinds: TEMPLATE_KINDS.map((k) => ({ id: k.id, label: k.label })), css: cardCss(), fonts: fontsUrl(CARD_FONTS) };
}

/**
 * A template as it will look once used, for the Studio's preview before it's made: its page, on one page or in pages,
 * and its look (`css`, the chat's brand or style; else the template's own style).
 */
export async function templatePreview(id: string, css?: string, pages?: PagesMode): Promise<{ html: string; css: string; brand: string }> {
  const [{ templateById }, { templateParts }, { checkForm }, { formToPage }, { styleCssById }, { withPages }] = await Promise.all([
    import("./catalog.ts"),
    import("./convert.ts"),
    import("../schema.ts"),
    import("../../studio/fromForm.ts"),
    import("../../studio/styleCss.ts"),
    import("./pages.ts"),
  ]);
  const t = templateById(id);
  if (!t) throw new UserError("Template not found.");
  const { form, shape } = templateParts(withPages(t, pages));
  const checked = checkForm(form);
  if ("errors" in checked) throw new UserError("This template can't be shown right now.");
  const page = formToPage(checked.form, shape);
  return { html: page.html, css: page.css, brand: css || styleCssById(templateTheme(t)) };
}
