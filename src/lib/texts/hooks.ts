import "server-only";
import { unseal } from "../seal.ts";
import { serviceClient } from "../serviceClient.ts";
import type { Creds } from "../sources/types.ts";
import { APP_URL } from "../site.ts";
import { sendersOf } from "./senders.ts";
import { signatureOk, twilioFromKeys } from "./twilio.ts";

// Twilio's webhooks (docs/integrations-plan.md, Next step 3): the form fields, checked against the signature with the
// auth token of the account they came from, Claritia's own or a team's connected Twilio.

/** The addresses Twilio may have signed: the app's own, and the one the request came in on. */
function urlsOf(request: Request): string[] {
  const u = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? u.host;
  const proto = request.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return [...new Set([`${APP_URL}${u.pathname}${u.search}`, `${proto}://${host}${u.pathname}${u.search}`])];
}

/** `senders`: the ones a team's own Twilio sends from here, which are all it may speak for; null for Claritia's account. */
type FromTwilio = { params: Record<string, string>; db: NonNullable<ReturnType<typeof serviceClient>>; senders: string[] | null };

export async function twilioRequest(request: Request): Promise<FromTwilio | null> {
  const params = Object.fromEntries(new URLSearchParams(await request.text().catch(() => "")));
  const db = serviceClient();
  if (!db) return null;
  const account = params.AccountSid ?? "";
  let token: string | null = null;
  let senders: string[] | null = null;
  if (account && account === process.env.TWILIO_ACCOUNT_SID?.trim()) token = process.env.TWILIO_AUTH_TOKEN?.trim() || null;
  else if (/^AC[0-9a-f]{32}$/.test(account)) {
    const { data } = await db.rpc("text_source_for", { p_account: account });
    const sealed = (data as { sealed?: string } | null)?.sealed;
    if (sealed) {
      try {
        const c = JSON.parse(unseal(sealed)) as Creds;
        const own = c.type === "key" ? twilioFromKeys((k) => c.values[k] ?? "") : null;
        token = own?.token ?? null;
        senders = sendersOf(own);
      } catch {
        token = null;
      }
    }
  }
  if (!token) return null;
  const sig = request.headers.get("x-twilio-signature");
  return urlsOf(request).some((url) => signatureOk(token!, url, params, sig)) ? { params, db, senders } : null;
}

/**
 * Save what a webhook said, tried three times. False when it couldn't be saved: the route then answers 503, and Twilio
 * sends it again when the webhook's address ends with #rc=3&rp=all (docs/forms-setup.md).
 */
export async function kept(what: string, save: () => PromiseLike<{ error: { message: string } | null }>, waitMs = 300): Promise<boolean> {
  for (let i = 1; ; i++) {
    const { error } = await save();
    if (!error) return true;
    if (i === 3) {
      console.error(`${what} wasn't saved:`, error.message);
      return false;
    }
    await new Promise((r) => setTimeout(r, waitMs * i));
  }
}

export const twiml = (message?: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${message ? `<Message>${message.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</Message>` : ""}</Response>`, {
    headers: { "content-type": "text/xml" },
  });
