import "server-only";
import { PageBody, type RenderCtx } from "@/components/app/pages/render";
import { appBase } from "../billing.ts";
import { formsScriptPath } from "../forms/script.ts";
import { renderMarkup } from "./markup.ts";
import { pageTitle, plainBody, plainDocument, type PlainParts } from "./plain.ts";
import { loadPublicPage, type PublicPage } from "./public.ts";
import { siteCssPath } from "./siteCss.ts";

// The plain copy on the server (src/lib/pages/plain.ts): the page's blocks drawn by the same render.tsx as /l/<slug>,
// with every address absolute on the app's host.

/** The places whose address is the page itself, so the plain copy names it as the page's own address. */
const OWN_ADDRESS = new Set(["domain", "path", "wordpress", "shopify"]);
/** The forms script's plain address: a page kept in WordPress or Shopify keeps working after a deploy. */
const STABLE_SCRIPT = "/forms/v1.js";

function blocksHtml(p: PublicPage, base: string): string {
  const forms = new Set(p.forms);
  const ctx: RenderCtx = {
    mode: "live",
    team: p.team,
    year: new Date().getFullYear(),
    // The id is a uuid (readDoc keeps only those) and one of the page's own forms, so it's safe in the attribute.
    form: (b) => (forms.has(b.formId) ? <div dangerouslySetInnerHTML={{ __html: `<claritia-form form-id="${b.formId}"></claritia-form>` }} /> : null),
    bookingHref: (b) => {
      const type = p.meetings[b.meetingTypeId];
      return p.booking && type ? `${base}/book/${encodeURIComponent(p.booking)}/${encodeURIComponent(type)}` : "";
    },
  };
  return renderMarkup(<PageBody doc={p.doc} ctx={ctx} />);
}

async function parts(p: PublicPage, stable: boolean): Promise<PlainParts> {
  const base = appBase();
  const hasForm = p.doc.blocks.some((b) => b.type === "form" && p.forms.includes(b.formId));
  const script = stable ? STABLE_SCRIPT : await formsScriptPath();
  return { base, id: p.id, slug: p.slug, blocks: blocksHtml(p, base), css: await siteCssPath(), script: hasForm ? script : null };
}

/** The whole document for a live page, or null. */
export async function plainDocumentFor(slug: string): Promise<string | null> {
  const p = await loadPublicPage(slug);
  if (!p) return null;
  const { title, description } = pageTitle(p.doc, p.name, p.team);
  const canonical = p.target_url && OWN_ADDRESS.has(p.target) ? `https://${p.target_url}` : null;
  return plainDocument({ ...(await parts(p, false)), title, description, canonical });
}

/** The part that goes inside a WordPress or Shopify page, or null. */
export async function plainBodyFor(slug: string): Promise<string | null> {
  const p = await loadPublicPage(slug);
  if (!p) return null;
  return plainBody(await parts(p, true));
}
