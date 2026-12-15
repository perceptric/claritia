import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { claimPage, type GiftView } from "@/lib/newsletters/growPages";
import { notice, seeOther, NO_STORE, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// A gift's claim link (docs/v4-ke.md, K15): the page shows the gift and one Claim button; the press claims it, once.

const TOKEN_MIN = 32;
const missing = () => notice(NOT_FOUND, "Not found", "This gift isn't here.");

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string; token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  const gift = db && token.length >= TOKEN_MIN ? ((await db.rpc("gift_read", { p_token: token })).data as GiftView | null) : null;
  if (!gift) return missing();
  return new Response(claimPage(linkBase(), gift, token), { headers: NO_STORE });
}

export async function POST(_request: Request, { params }: { params: Promise<{ pub: string; token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  if (!db || token.length < TOKEN_MIN) return missing();
  const r = (await db.rpc("gift_claim", { p_token: token })).data as { status: "ok" | "claimed" | "missing"; slug?: string } | null;
  if (!r || r.status === "missing" || !r.slug) return missing();
  return seeOther(`${linkBase()}/n/${r.slug}`);
}
