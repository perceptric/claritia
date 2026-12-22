// Every gallery email in one list (docs/email-templates-plan.md), and how the app and the website look them up. Runs in
// the browser and on the server.

import type { Industry } from "../../../forms/gallery/types.ts";
import { AGENCY } from "./templates/agency.ts";
import { CARE } from "./templates/care.ts";
import { CONSTRUCTION } from "./templates/construction.ts";
import { CONSULTING } from "./templates/consulting.ts";
import { ECOMMERCE } from "./templates/ecommerce.ts";
import { EDUCATION } from "./templates/education.ts";
import { FITNESS } from "./templates/fitness.ts";
import { FOOD } from "./templates/food.ts";
import { HEALTHCARE } from "./templates/healthcare.ts";
import { LEGAL } from "./templates/legal.ts";
import { NEWS } from "./templates/news.ts";
import { NONPROFIT } from "./templates/nonprofit.ts";
import { REAL_ESTATE } from "./templates/realestate.ts";
import { SAAS } from "./templates/saas.ts";
import { SELL } from "./templates/sell.ts";
import { START } from "./templates/start.ts";
import type { EmailTemplate, UseCaseId } from "./types.ts";

export const EMAIL_TEMPLATES: EmailTemplate[] = [...NEWS, ...START, ...SELL, ...CARE, ...SAAS, ...ECOMMERCE, ...AGENCY, ...CONSULTING, ...HEALTHCARE, ...REAL_ESTATE, ...EDUCATION, ...LEGAL, ...FITNESS, ...NONPROFIT, ...FOOD, ...CONSTRUCTION];

const BY_SLUG = new Map(EMAIL_TEMPLATES.map((t) => [t.slug, t]));
export const emailTemplateBySlug = (slug: string): EmailTemplate | undefined => BY_SLUG.get(slug);

export const templatesIn = (f: { useCase?: UseCaseId; industry?: Industry }): EmailTemplate[] => EMAIL_TEMPLATES.filter((t) => (!f.useCase || t.useCase === f.useCase) && (!f.industry || t.industry === f.industry));
