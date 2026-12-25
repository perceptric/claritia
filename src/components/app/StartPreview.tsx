"use client";

// The picture beside Your brand (Welcome.tsx): the template someone picked on the website, in the brand that was just
// read from their site. A workflow shows its first email. Loaded only for this screen, since it reads the templates.

import { useMemo } from "react";
import type { BrandStart } from "@/lib/brandStart";
import { emailTemplateBySlug } from "@/lib/design/email/gallery/catalog";
import { templateDoc } from "@/lib/design/email/gallery/kit";
import type { EmailDoc } from "@/lib/design/email/doc";
import type { Tokens } from "@/lib/forms/brand";
import { templateBySlug } from "@/lib/forms/gallery/catalog";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { kitCss } from "@/lib/studio/kitCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { recipeByKey } from "@/lib/workflows/recipes";
import { recipeEmail } from "@/lib/workflows/recipes/make";
import { withFooter } from "@/lib/workflows/stepEmails";
import { brandHtml } from "./emails/templates/brand";
import { FormPreview } from "./forms/shared";
import { ScaledMail } from "./ScaledMail";

type Props = { start: BrandStart; name: string; tokens: Partial<Tokens>; logo: string | null; /** Drawn instead when the address names no template. */ children: React.ReactNode };

type Made = { kind: "form"; form: FormTemplate } | { kind: "mail"; doc: EmailDoc; title: string };

/** The template the address opens: an email, or a form. */
function madeFrom(start: BrandStart): Made | null {
  const url = new URL(start.path, "https://app.tryclaritia.com");
  const slug = url.pathname.split("/")[3] ?? "";
  if (start.kind === "form") {
    const form = templateBySlug(slug);
    return form ? { kind: "form", form } : null;
  }
  if (start.kind === "email") {
    const t = emailTemplateBySlug(slug);
    return t ? { kind: "mail", doc: templateDoc(t), title: t.name } : null;
  }
  const r = recipeByKey(url.searchParams.get("use"));
  return r ? { kind: "mail", doc: withFooter(recipeEmail(r.emails[0]!, null, { calendar: "" }).doc), title: r.emails[0]!.subject } : null;
}

export function StartPreview({ start, name, tokens, logo, children }: Props) {
  const made = useMemo(() => madeFrom(start), [start]);
  const html = useMemo(() => (made?.kind === "mail" ? brandHtml(made.doc, { kit: { id: "", tokens, logo_url: logo, design: null }, name, industry: "general" }) : ""), [made, tokens, logo, name]);
  const form = useMemo(() => (made?.kind === "form" ? templateDraft(made.form, kitCss({ tokens })) : null), [made, tokens]);
  if (!made) return children;
  return (
    <div className="flex h-full min-w-0 flex-1 p-6 pb-0">
      <div className="anim-rise-sm keep-light mx-auto min-h-0 w-full max-w-[640px] flex-1 overflow-hidden rounded-t-[12px] bg-white shadow-rest">
        {form ? <FormPreview form={form} logo={logo} /> : <ScaledMail title={made.kind === "mail" ? made.title : ""} html={html} />}
      </div>
    </div>
  );
}
