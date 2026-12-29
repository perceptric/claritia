// Checkout on PayPal or Square for a form's fill (docs/integrations-plan.md, Next step 12), beside Stripe
// (src/lib/forms/pay.ts), with the same rules: the amount is the server's, and a payment counts only once the server has read it back from the provider. The
// guest comes back through a signed return address (/api/pay/return), so the page never says what was paid; the
// webhook does the same check when the guest never comes back. Runs anywhere: the client is passed in.

import { createHmac } from "node:crypto";
import { same } from "../sign.ts";
import type { Rpc } from "../jobs.ts";
import { amountDue } from "../forms/pay.ts";
import type { Form } from "../forms/schema.ts";
import { PROVIDER_NAME, type PayClient, type PayProvider, type PayRef, type PayState } from "./providers.ts";
import { dbError } from "../errors.ts";

async function call<T>(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw dbError(error);
  return data as T;
}

// The signed return address -----------------------------------------------------------------------------------------

export type Back = { ref: PayRef; provider: PayProvider; ws: string; to: string; paid: boolean };

const key = (secret?: string) => {
  const k = (secret ?? process.env.SECRETS_KEY ?? "").trim();
  if (k.length < 32) throw new Error("Add SECRETS_KEY (32 or more random characters).");
  return createHmac("sha256", "pay-return").update(k).digest();
};

/** Where the provider sends the guest: our own address, carrying where to go next, signed so it can't be changed. */
export function returnUrl(base: string, b: Back, secret?: string): string {
  const body = Buffer.from(JSON.stringify(b)).toString("base64url");
  return `${base}/api/pay/return?s=${body}.${createHmac("sha256", key(secret)).update(body).digest("base64url")}`;
}

export function readReturn(raw: string | null, secret?: string): Back | null {
  const [body, sig] = (raw ?? "").split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(createHmac("sha256", key(secret)).update(body).digest("base64url"));
  const got = Buffer.from(sig);
  if (!same(want, got)) return null;
  try {
    const b = JSON.parse(Buffer.from(body, "base64url").toString()) as Back;
    return b && typeof b.to === "string" && /^https?:\/\//.test(b.to) && (b.provider === "paypal" || b.provider === "square") ? b : null;
  } catch {
    return null;
  }
}

/** Does what the provider holds match what the server asked for? The same reference, the same amount and currency. */
export function matches(s: PayState, ref: PayRef, amount: number | undefined, currency: string | undefined): boolean {
  return s.paid && !!s.ref && s.ref.kind === ref.kind && s.ref.id === ref.id && s.amount === amount && s.currency === (currency ?? "").toLowerCase();
}

// Forms -------------------------------------------------------------------------------------------------------------

/** Where the form's page goes after: its own page (or the hosted one) with the note the form reads. */
export function formBack(page: string | undefined, hosted: string, paid: boolean): string {
  let u: URL;
  try {
    u = new URL(page && /^https?:\/\//.test(page) ? page : hosted);
  } catch {
    u = new URL(hosted);
  }
  u.searchParams.set("clr_pay", paid ? "done" : "back");
  return u.href;
}

/** Open the provider's checkout for a saved fill. Null with nothing to charge; throws when the provider isn't connected. A fill sent again reuses an open one. */
export async function startFormPay(
  rpc: Rpc,
  client: PayClient | null,
  o: { form: Form; formName: string; workspaceId: string; submissionId: string; answers: Record<string, unknown>; email: string | null; page?: string; hosted: string; base: string; existing?: { url?: string; status?: string } | null; secret?: string },
): Promise<{ url: string } | null> {
  if (o.existing?.status === "paid") return null;
  if (o.existing?.url && o.existing.status === "open") return { url: o.existing.url };
  const due = amountDue(o.form, o.answers);
  if (!due) return null;
  if (!client) throw new Error("The payment provider isn't connected.");
  const ref: PayRef = { kind: "form", id: o.submissionId };
  const back = (paid: boolean) => returnUrl(o.base, { ref, provider: client.provider, ws: o.workspaceId, to: formBack(o.page, o.hosted, paid), paid }, o.secret);
  const c = await client.create({ ref, name: o.formName, amount: due.amount, currency: due.currency, email: o.email, successUrl: back(true), cancelUrl: back(false) });
  await call(rpc, "submission_payment", { p_sid: o.submissionId, p_patch: { provider: client.provider, session: c.id, url: c.url, amount: due.amount, currency: due.currency, status: "open" } });
  return { url: c.url };
}

/** Read the fill's payment back from the provider and keep it paid when it is. A paid one stays paid. */
export async function settleForm(rpc: Rpc, client: PayClient, submissionId: string): Promise<"paid" | "open" | "mismatch" | "none"> {
  const cur = await call<{ provider?: string; session?: string; amount?: number; currency?: string; status?: string } | null>(rpc, "submission_payment", { p_sid: submissionId, p_patch: {} });
  if (!cur?.session || cur.provider !== client.provider) return "none";
  if (cur.status === "paid") return "paid";
  const s = await client.settle(cur.session);
  if (!s.paid) return "open";
  if (!matches(s, { kind: "form", id: submissionId }, cur.amount, cur.currency)) {
    await call(rpc, "submission_payment", { p_sid: submissionId, p_patch: { status: "failed", error: `${PROVIDER_NAME[client.provider]} holds a different amount or order.` } });
    return "mismatch";
  }
  await call(rpc, "submission_payment", { p_sid: submissionId, p_patch: { status: "paid", capture: s.capture, paid_at: new Date().toISOString() } });
  return "paid";
}
