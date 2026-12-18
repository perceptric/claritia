// meeting_webhook and webhook_deliver on claritia-intel (docs/scheduling-plan.md 5.3, docs/transactional-newsletter-v4-plan.md
// T4): one try of one webhook send. A try that can work later goes back to the jobs queue after 30 s, then 1, 2, 4,
// 8, 16, 32 and 64 minutes (each ±15%), or after the endpoint's Retry-After; after the last one, or on an answer that
// won't change, the send is marked failed with the reason and the first 2 KB of the answer, and shows in Webhooks.
// meeting_webhook (the old name stays on the queue) carries fill and routing sends; webhook_deliver the email, person
// and newsletter events of 206 (bulk lane). Meeting events went with Scheduling: one still queued goes as it was saved. A 410 Gone turns a person's endpoint off (206's webhook_done), and 20 failed sends in a row do too;
// either way the team gets an email (webhook_off_email). The hooks Zapier, Make and Activepieces made
// (127_api_hooks.sql) are removed on a 410, as REST hooks ask. One endpoint gets 10 sends a second at most.

import { outcomeOf } from "../../src/lib/email/provider.ts";
import { call, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { openEndpoint, retryDelayS, sendWebhook, type SendDeps, type Taken } from "../../src/lib/webhooks/endpoints.ts";
import { mime, validAddress } from "../../src/lib/email/mime.ts";
import { fillHeld, fillHookBody, type HookFill } from "../../src/lib/hooks/api.ts";
import { webhookOffEmail, type OffInfo } from "../../src/lib/webhooks/offEmail.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import type { Mailer } from "./mailer.ts";

export type WebhookDeps = SendDeps & { base: string; secret?: string; sleep?: (ms: number) => Promise<void>; rand?: () => number };

/** Sends per endpoint in the last second, so one endpoint gets 10 a second at most from this worker. */
const RATE = 10;
const WINDOW_MS = 1000;
const MIN_WAIT_MS = 5;
const KEPT_ENDPOINTS = 5000;
const GONE = 410;
const PROVIDER_WAIT_S = 120;
const recent = new Map<string, number[]>();

/** Wait until the endpoint has room for one more send this second. */
export async function endpointTurn(id: string, d: Pick<WebhookDeps, "now" | "sleep">): Promise<void> {
  const now = d.now ?? Date.now;
  const sleep = d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const t = now();
  const list = (recent.get(id) ?? []).filter((x) => x > t - WINDOW_MS);
  if (list.length < RATE) {
    recent.set(id, [...list, t]);
    if (recent.size > KEPT_ENDPOINTS) recent.delete(recent.keys().next().value!);
    return;
  }
  await sleep(Math.max(list[0]! + WINDOW_MS - t, MIN_WAIT_MS));
  return endpointTurn(id, d);
}

/** One try. Returns a retry when the jobs queue should try again. */
export async function webhookOnce(rpc: Rpc, d: WebhookDeps, id: string, last: boolean): Promise<{ retry?: { error: string; retryAfterS?: number } }> {
  const t = await call<Taken | null>(rpc, "webhook_take", { p_id: id });
  if (!t) return {};
  const finish = (status: "done" | "retrying" | "failed", code: number | null, error: string | null, head: string | null = null, nextS: number | null = null) =>
    call(rpc, "webhook_done", { p_id: id, p_status: status, p_code: code, p_error: error, p_head: head, p_next_s: nextS });
  if (!t.active) {
    await finish("failed", null, "The endpoint is off.");
    return {};
  }
  let endpoint: { url: string; secret: string };
  try {
    endpoint = openEndpoint(t.sealed, d.secret);
  } catch {
    await finish("failed", null, "Add this endpoint's address again.");
    return {};
  }
  let body = t.body;
  if (!t.frozen && t.submission_id) {
    const fill = await call<HookFill | null>(rpc, "hook_fill", { p_sub: t.submission_id });
    const held = fillHeld(fill);
    if (held) {
      await finish("failed", null, held);
      return {};
    }
    // A fill hook carries data.fill; the send reads only its bytes.
    body = fillHookBody(fill!, t.body.workspace_id) as unknown as typeof body;
    await call(rpc, "webhook_freeze", { p_id: id, p_body: body });
  } else if (!t.frozen) {
    body = t.body;
    await call(rpc, "webhook_freeze", { p_id: id, p_body: body });
  }
  if (t.endpoint_id) await endpointTurn(t.endpoint_id, d);
  const r = await sendWebhook({ url: endpoint.url, secret: endpoint.secret, delivery: id, body }, d);
  const head = r.head ?? null;
  if (r.code === GONE && t.via && t.via !== "app" && t.endpoint_id) {
    await finish("failed", GONE, "The app removed this hook.", head);
    await call(rpc, "api_hook_remove", { p_ws: t.body.workspace_id, p_id: t.endpoint_id });
    return {};
  }
  if (r.code === GONE) {
    await finish("failed", GONE, "It answered 410 Gone, so the endpoint was turned off.", head);
    return {};
  }
  if (r.status === "done") await finish("done", r.code, null, head);
  else if (r.status === "failed" || last) await finish("failed", r.code, r.error, head);
  else {
    const wait = r.retryAfterS ?? retryDelayS(t.attempts, d.rand);
    await finish("retrying", r.code, r.error, head, wait);
    return { retry: { error: r.error, retryAfterS: wait } };
  }
  return {};
}

/** The job: meeting_webhook and webhook_deliver run the same try. */
export const meetingWebhook =
  (rpc: Rpc, d: WebhookDeps): Handler =>
  async (job) => {
    const id = String(job.payload.delivery_id ?? "");
    if (!isUuid(id)) throw new JobError(`${job.kind} needs a delivery`, { retry: false });
    const r = await webhookOnce(rpc, d, id, job.attempts >= job.max_attempts);
    if (r.retry) throw new JobError(r.retry.error, { retryAfterS: r.retry.retryAfterS });
  };
export const webhookDeliver = meetingWebhook;

/**
 * webhook_off_email: tell the workspace's owners an endpoint was turned off, and why. Nothing goes when it was turned
 * back on since. A "not now" from the provider goes back to the queue; a send with no clear answer isn't tried again.
 */
export const webhookOff =
  (rpc: Rpc, o: { mailer: Mailer | null; base: string; from: string }): Handler =>
  async (job) => {
    const id = String(job.payload.endpoint_id ?? "");
    if (!isUuid(id)) throw new JobError("webhook_off_email needs an endpoint", { retry: false });
    const info = await call<OffInfo | null>(rpc, "webhook_off_info", { p_endpoint: id });
    if (!info || info.active) return;
    const to = info.to.filter(validAddress);
    if (!to.length) return;
    if (!o.mailer) throw new JobError("Resend isn't set up on the worker (RESEND_API_KEY).", { retry: false });
    const parts = webhookOffEmail(info, o.base);
    const mailer = o.mailer;
    const sendTo = async (addr: string) => {
      try {
        const raw = mime({ from: { name: "Claritia", email: o.from }, to: addr, replyTo: null, subject: parts.subject, html: parts.html, text: parts.text });
        await mailer.send({ from: o.from, to: addr, raw, tags: { webhook_off: id } });
      } catch (e) {
        const out = outcomeOf(e);
        if (out === "later" || out === "retry") throw new JobError("The email provider said not now; trying again", { retryAfterS: PROVIDER_WAIT_S });
        if (out === "unknown") return;
        throw new JobError(e instanceof Error ? e.message : "The email failed", { retry: false });
      }
    };
    // One owner after another, so a "not now" stops before the rest.
    await to.reduce((p, addr) => p.then(() => sendTo(addr)), Promise.resolve());
  };
