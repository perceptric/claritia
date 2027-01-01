// Payments on forms (docs/form-kinds-plan.md step 3). After a fill is saved, a form with a payment block opens Stripe
// Checkout on the workspace's own connected account (Connect Standard, the same account paid meetings use): the
// visitor pays the team directly and Claritia never holds money. The amount is worked out on the server from the
// checked answers (payAmount), never taken from the browser. The submission keeps the payment's state; the Connect
// webhook moves it to paid, expired or failed. Events can come twice or out of order: a paid payment stays paid.
// Stripe is passed in (the route uses the real client, the tests a fake), so this runs anywhere.

import type { Rpc } from "../jobs.ts";
import { allFields, payAmount, withCalcs, type Form } from "./schema.ts";
import { cleanPage, type PageQuestion } from "../studio/page.ts";
import { holds, type Vals } from "../studio/runtime.ts";
import { isUuid } from "../uuid.ts";
import { dbError } from "../errors.ts";

export type FormPayStripe = {
  checkout(account: string, p: { submissionId: string; workspaceId: string; formId: string; name: string; amount: number; currency: string; email: string | null; successUrl: string; cancelUrl: string; coupons?: boolean }): Promise<{ id: string; url: string }>;
};

/** Where Stripe sends the visitor back: their page (or the hosted one) with a note the form reads. */
export function returnUrl(page: string | undefined, hosted: string, paid: boolean): string {
  let u: URL;
  try {
    u = new URL(page && /^https?:\/\//.test(page) ? page : hosted);
  } catch {
    u = new URL(hosted);
  }
  u.searchParams.set("clr_pay", paid ? "done" : "back");
  return u.href;
}

/**
 * What a saved fill owes, from its checked answers. On a Studio form the page's own show-ifs say whether the payment
 * showed, so they're read here as the browser reads them: a visitor who picked "Invoice" owes nothing now.
 */
export function amountDue(form: Form, answers: Record<string, unknown>): ReturnType<typeof payAmount> {
  const block = allFields(form).find((f) => f.type === "payment");
  if (block && form.page) {
    const qs = cleanPage(form.page.html).questions;
    const pay = qs.find((q) => form.page!.ids[q.name] === block.id);
    if (pay?.ifs) {
      const all = withCalcs(form, answers);
      const showing = (q: PageQuestion, v: Vals) => (q.ifs ?? []).every((x) => holds(x, v));
      // Twice, as on the page: an answer a show-if hides counts for nothing, so what followed it hides too.
      let v = pageVals(form, qs, all);
      for (let pass = 0; pass < 2; pass++) v = pageVals(form, qs.filter((q) => showing(q, v)), all);
      if (!showing(pay, v)) return null;
    }
  }
  return payAmount(form, answers);
}

/** Checked answers as a page's show-ifs read them: by name, as text. Of the blocks, they see a calc and a date alone. */
function pageVals(form: Form, qs: PageQuestion[], answers: Record<string, unknown>): Vals {
  const types = new Map(allFields(form).map((f) => [f.id, f.type]));
  const out: Vals = {};
  for (const q of qs) {
    const id = form.page!.ids[q.name]!;
    const a = answers[id];
    if (q.block && types.get(id) !== "calc" && types.get(id) !== "date") continue;
    const box = q.options[0]?.value;
    out[q.name] = Array.isArray(a) ? a.map(String) : q.type === "checkbox" ? (a === true ? [!box || box === "on" ? "yes" : box] : []) : a === undefined || a === null ? "" : String(a);
  }
  return out;
}

/**
 * Open Checkout for a saved fill. Returns the page to send the visitor to, or null when there's nothing to charge. Throws
 * when the workspace can't take payments right now. A fill sent again (same key) gets the same open checkout.
 */
export async function startFormCheckout(
  rpc: Rpc,
  stripe: FormPayStripe | null,
  o: { form: Form; formId: string; formName: string; workspaceId: string; submissionId: string; answers: Record<string, unknown>; email: string | null; page?: string; hosted: string; account: string | null; existing?: { url?: string; status?: string } | null },
): Promise<{ url: string } | null> {
  if (o.existing?.status === "paid") return null;
  if (o.existing?.url && o.existing.status === "open") return { url: o.existing.url };
  const due = amountDue(o.form, o.answers);
  if (!due) return null;
  if (!stripe || !o.account) throw new Error("Stripe isn't connected.");
  const s = await stripe.checkout(o.account, {
    submissionId: o.submissionId,
    workspaceId: o.workspaceId,
    formId: o.formId,
    name: o.formName,
    amount: due.amount,
    currency: due.currency,
    email: o.email,
    successUrl: returnUrl(o.page, o.hosted, true),
    cancelUrl: returnUrl(o.page, o.hosted, false),
    // A payment block that takes coupon codes: they're typed on Stripe's page (the account's own promotion codes).
    coupons: allFields(o.form).some((f) => f.type === "payment" && f.pay?.coupons),
  });
  const { error } = await rpc("submission_payment", { p_sid: o.submissionId, p_patch: { session: s.id, url: s.url, account: o.account, amount: due.amount, currency: due.currency, status: "open" } });
  if (error) throw dbError(error);
  return { url: s.url };
}

type Obj = { id: string; metadata?: Record<string, string> | null; payment_intent?: string | { id: string } | null; payment_status?: string; amount_total?: number | null };

/**
 * A checkout event for a form's submission, already fetched back from Stripe on `account` (so it's real). It counts only
 * for the submission whose own checkout session was opened on that account, and never when the workspace has since
 * connected another account (a payment made as the team disconnected Stripe counts).
 */
export async function handleFormPayEvent(rpc: Rpc, e: { type: string; account?: string | null; data: { object: Obj } }, accountOf: (ws: string) => Promise<string | null>): Promise<"paid" | "closed" | "skipped"> {
  const obj = e.data.object;
  const sid = obj.metadata?.submission_id;
  const ws = obj.metadata?.workspace_id;
  if (!sid || !ws || !isUuid(sid) || !isUuid(ws)) return "skipped";
  if (!e.account) return "skipped";
  const current = await accountOf(ws);
  if (current && current !== e.account) return "skipped";
  // The metadata is the account owner's to write, so it proves nothing about whose submission this is. Only the checkout
  // we opened for this submission, on the account we opened it on, counts.
  const { data, error: unread } = await rpc("submission_payment", { p_sid: sid, p_patch: {} });
  if (unread) throw dbError(unread);
  const stored = data as { account?: string; session?: string; status?: string } | null;
  if (stored?.account !== e.account || stored.session !== obj.id) return "skipped";
  // A coupon for the whole price asks for no payment: it's settled, at 0.
  const paid = (e.type === "checkout.session.completed" && (obj.payment_status === "paid" || obj.payment_status === "no_payment_required")) || e.type === "checkout.session.async_payment_succeeded";
  const intent = typeof obj.payment_intent === "string" ? obj.payment_intent : (obj.payment_intent?.id ?? null);
  if (paid) {
    const { error } = await rpc("submission_payment", { p_sid: sid, p_patch: { session: obj.id, status: "paid", paid_at: new Date().toISOString(), ...(intent ? { intent } : {}), ...(typeof obj.amount_total === "number" ? { amount: obj.amount_total } : {}) } });
    if (error) throw dbError(error);
    return "paid";
  }
  if (e.type === "checkout.session.expired" || e.type === "checkout.session.async_payment_failed") {
    // A payment that went through is never marked unpaid by a late event.
    if (stored.status === "paid") return "skipped";
    const { error } = await rpc("submission_payment", { p_sid: sid, p_patch: { status: e.type === "checkout.session.expired" ? "expired" : "failed" } });
    if (error) throw dbError(error);
    return "closed";
  }
  return "skipped";
}
