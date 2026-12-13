// The Like, Comment and Share links in a sent post (docs/newsletter-v3-plan.md): each carries the message's signed
// token, which names the reader and the post.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readToken, type LinkToken } from "../email/track.ts";
import { ISSUE_KEY_LENGTH } from "./paths.ts";

export type FromMessage = { slug: string; code: string; topic_id: string; contact_id: string; email_id: string };

/** The message a token of this kind names, or null. */
export function messageFor(token: string, kind: LinkToken["kind"]): LinkToken | null {
  try {
    const t = readToken(token);
    return t?.kind === kind ? t : null;
  } catch {
    return null;
  }
}

/** Who the message went to and which post it was, with the reader's referral code. */
export async function fromMessage(db: SupabaseClient, message: string): Promise<FromMessage | null> {
  const { data, error } = await db.rpc("referral_code_for_message", { p_message: message });
  return error ? null : (data as FromMessage | null);
}

/** The post's page by its short address; the page moves it to the full one. */
export const postPath = (slug: string, emailId: string) => `/n/${slug}/${emailId.slice(0, ISSUE_KEY_LENGTH)}`;
