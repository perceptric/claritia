// What the writer's Add menu puts on a post (docs/v4-ke.md, Writer blocks): a Paywall line, a Referral card, the
// pinned Recommendations, a Tip button, one card per sponsor and one per product. Each is an email block; the
// writer carries it as a card (writerDoc.ts `carried`). Read when the menu opens, so new sponsors show at once.

import { newBlock, type Block } from "@/lib/design/email/doc";
import { NL_START, MAX_REC_ITEMS, type NlKind } from "@/lib/design/email/newsletterBlocks";
import { homePath } from "@/lib/newsletters/paths";
import { shopPath, tipPath } from "@/lib/newsletters/growth";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "../../ui";
import { origin } from "../newsletterParts";
import { money } from "./data";

const CARD_TEXT_MAX = 200;

export type WriterAdd = { value: string; label: string; make: () => Block | null };
type Sponsor = { id: string; name: string; logo_url: string | null; url: string; line: string; button: string };
type Product = { slug: string; name: string; description: string; price_cents: number; currency: string; pwyw: boolean; active: boolean };
type Pinned = { topic_id: string; name: string; description: string | null };

const nl = (kind: NlKind, extra: Record<string, unknown> = {}): Block => ({ ...newBlock("newsletter"), ...NL_START[kind], kind, ...extra }) as Block;

/** The Add menu for one newsletter's posts. */
export async function writerAdds(sb: SupabaseClient, topic: string, slug: string): Promise<WriterAdd[]> {
  const [sponsors, products, pinned] = await Promise.all([
    sb.rpc("publication_sponsors", { p_topic: topic }).then((r) => (must(r) ?? []) as Sponsor[]),
    sb.rpc("publication_products", { p_topic: topic }).then((r) => (must(r) ?? []) as Product[]),
    sb.rpc("publication_pinned", { p_topic: topic }).then((r) => (must(r) ?? []) as Pinned[]),
  ]);
  const base = origin();
  return [
    { value: "paywall", label: "Paywall line", make: () => nl("paywall", { url: `${base}${homePath(slug)}/upgrade` }) },
    { value: "referral", label: "Referral", make: () => nl("referral") },
    ...(pinned.length
      ? [{ value: "recs", label: "Recommendations", make: () => nl("recs", { items: pinned.slice(0, MAX_REC_ITEMS).map((p) => ({ topic: p.topic_id, name: p.name, ...(p.description ? { text: p.description } : {}) })) }) }]
      : []),
    { value: "tip", label: "Tip button", make: () => ({ ...newBlock("button"), label: "Leave a tip", url: `${base}${tipPath(slug)}` }) as Block },
    ...sponsors.map((s) => ({
      value: `sponsor:${s.id}`,
      label: `Sponsor: ${s.name}`,
      make: () => nl("sponsor", { sponsor: s.id, title: s.name, text: s.line, url: s.url, button: s.button, ...(s.logo_url ? { image: s.logo_url } : { image: "" }) }),
    })),
    ...products
      .filter((p) => p.active)
      .map((p) => ({
        value: `product:${p.slug}`,
        label: `Product: ${p.name}`,
        make: () =>
          ({
            ...newBlock("product"),
            title: p.name,
            text: p.description.slice(0, CARD_TEXT_MAX),
            ...(p.pwyw ? {} : { price: money(p.price_cents, p.currency) }),
            url: `${base}${shopPath(slug, p.slug)}`,
            button: "Get it",
          }) as Block,
      })),
  ];
}
