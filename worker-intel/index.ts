// claritia-intel: runs the jobs that need no browser: emails and sending, forms (alerts, replies, deliveries to the
// tools a form sends to), routing and workflows. Several claim loops share one pool. SIGTERM lets
// running jobs finish (Fly gives 30 seconds).
//   DATABASE_URL=… SECRETS_KEY=… node worker-intel/index.ts
// Deliveries need SECRETS_KEY (credentials are sealed with it) and each tool's <PREFIX>_CLIENT_ID and _CLIENT_SECRET to
// refresh sign-ins. Sending needs RESEND_API_KEY (the API for emails and domains, SMTP for raw system mail),
// RESEND_REGION for new domains (default us-east-1), SECRETS_KEY (link tokens) and APP_URL when the app isn't at
// https://app.tryclaritia.com. A form's Describe your need needs ANTHROPIC_API_KEY. The router's alerts use the raw mailer and a Slack webhook sealed with SECRETS_KEY.

import { createServer } from "node:http";
import { hostname } from "node:os";
import Anthropic from "@anthropic-ai/sdk";
import pg from "pg";
import { startLoops, Wake } from "../src/lib/jobs.ts";
import { linkBase } from "../src/lib/email/render.ts";
import { routedMailer, sendersFromEnv, sesMoveOn } from "../src/lib/email/senders.ts";
import { domainCheck, domainRemove, send } from "./jobs/email.ts";
import { mailerFromEnv, systemFrom } from "./jobs/mailer.ts";
import { moveRun, workflowNow, workflowRun } from "./jobs/workflows.ts";
import { routeJob, routerAlert, routerSla } from "./jobs/router.ts";
import { formNotify, formResume } from "./jobs/forms.ts";
import { formSort, sortModel } from "./jobs/formSort.ts";
import { deliver, deliverHeld } from "./jobs/deliver.ts";
import { meetingWebhook, webhookDeliver, webhookOff } from "./jobs/webhooks.ts";
import { trackSend } from "./jobs/track.ts";
import { textSend } from "./jobs/texts.ts";
import { inviteSend, welcomeSend } from "./jobs/team.ts";
import { sendingNote } from "./jobs/sendingNote.ts";
import { ctxFor } from "./jobs/ctx.ts";
import { appBackfill, appCheckout, movePage, sourceHook } from "./jobs/sources.ts";
import { crmSync } from "./jobs/crmSync.ts";
import { recheckDomains } from "./jobs/linkDomains.ts";
import { recheckTracking } from "./jobs/trackingDomains.ts";
import { domainMoves } from "./jobs/domainMoves.ts";
import { pgRpc } from "./rpc.ts";
import { runTips, tipsCover } from "../src/lib/tips/send.ts";
import { abPick } from "./jobs/abPick.ts";
import { listCheck } from "./jobs/listCheck.ts";
import { adsAudienceSync, adsSync } from "./jobs/ads.ts";
import { systemLookup } from "../src/lib/email/check.ts";
import { contactsImport, storageFromEnv } from "../src/lib/emails/fileImport.ts";
import { exportStorageFromEnv, readerExport } from "../src/lib/emails/readerExport.ts";
import { opsAlerts, opsEmails } from "./jobs/opsAlerts.ts";
import { alertsEmailAlone, campaignDailyAlone, campaignTaskTia } from "./jobs/campaigns.ts";

const log = (msg: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), msg, ...extra }));
const port = Number(process.env.PORT || 8080);
const health = (body: object) => createServer((_req, res) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body))).listen(port, "0.0.0.0");

if (!process.env.DATABASE_URL) {
  log("not configured", { missing: ["DATABASE_URL"] });
  health({ ok: false, missing: ["DATABASE_URL"] });
  await new Promise(() => {});
}

const loops = Math.max(1, Number(process.env.CONCURRENCY || 4));
// Two connections a loop (a job can hold one while it calls the database through another), plus the timers.
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: loops * 2 + 2, statement_timeout: 30_000, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 60_000 });
pool.on("error", (e) => log("pool error", { error: e.message }));
const rpc = pgRpc(pool);
// Resend for most mail, Amazon SES for the From domains in EMAIL_SES_DOMAINS (docs/ses-plan.md).
const { resend, ses, onSes, sender, batcher } = sendersFromEnv();
// System mail: raw sends over Resend's SMTP, or SES's raw send for the domains on SES, from SYSTEM_FROM (or MEETINGS_FROM, its old
// name) when a workspace has no verified domain.
const mail = { mailer: routedMailer({ smtp: mailerFromEnv(), ses, onSes }), base: linkBase(), from: systemFrom() };
// What a workflow's steps need. A form's emails go from its workflow the way they always did (234).
const flow = { secret: process.env.SECRETS_KEY, base: linkBase(), mail: { mailer: mail.mailer, base: mail.base, from: mail.from, batcher } };
// Haiku, for a form's Describe your need (269).
const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
const anthropic = anthropicKey ? new Anthropic({ apiKey: anthropicKey, maxRetries: 1, timeout: 45_000 }) : null;
const handlers = {
  workflow_run: workflowRun(rpc, flow),
  // What a transactional workflow does after its first emails, one run a job (233).
  workflow_now: workflowNow(rpc, flow),
  source_hook: sourceHook(pool, rpc),
  // Ecommerce tools: the first pull of existing customers, and the abandoned checkout check (G3).
  app_backfill: appBackfill(pool, rpc),
  app_checkout: appCheckout(rpc),
  // Move from another tool: Mailchimp, Kit and beehiiv, a page a job (G7).
  move_page: movePage(pool, rpc),
  // Two-way Salesforce sync (docs/salesforce-sync-plan.md, 220): read, write and activity, each its own kind.
  crm_sync_in: crmSync("crm_sync_in", pool, rpc),
  crm_sync_out: crmSync("crm_sync_out", pool, rpc),
  crm_sync_activity: crmSync("crm_sync_activity", pool, rpc),
  deliver: deliver(pool, rpc),
  deliver_held: deliverHeld(pool, rpc),
  send: send(rpc, { sender, base: linkBase() }),
  // Check list in Audiences (docs/optimize-plan.md O2): DNS only, a short timeout per lookup.
  list_check: listCheck(rpc, { dns: systemLookup() }),
  // Big contact files in Audiences (docs/conversion-layout-plan.md Part 3): read from storage in parts, saved in batches.
  contacts_import: contactsImport(rpc, { storage: storageFromEnv(), dns: systemLookup(), fieldTypes: async (ws) => (await ctxFor(pool, ws)).custom }),
  // Big exports of a segment by email (docs/transactional-newsletter-v4-plan.md K10).
  reader_export: readerExport(rpc, { storage: exportStorageFromEnv(), mailer: mail.mailer, from: mail.from }),
  // Ads (docs/conversion-layout-plan.md Part 6): each ad account's numbers daily, and linked lists sent up as audiences.
  ads_sync: adsSync(rpc),
  ads_audience_sync: adsAudienceSync(rpc),
  ab_pick: abPick(rpc),
  // Customer domains on SES (on unless EMAIL_SES_MOVE=off): new sending domains are made on SES, and Emails › Domains offers the move (docs/ses-plan.md).
  domain_check: domainCheck(rpc, resend, undefined, { ses, sesNew: sesMoveOn() }),
  domain_remove: domainRemove(pool, resend, { ses }),
  // A domain's records went missing or it was turned off, transactional emails paused or used up (231, 232).
  sending_note: sendingNote(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from }),
  form_notify: formNotify(rpc, { ...flow.mail, move: moveRun(rpc, flow) }),
  form_resume: formResume(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from }),
  // Describe your need: contact fields filled from a long answer (269).
  form_sort: formSort(rpc, sortModel(anthropic)),
  route: routeJob(rpc),
  router_alert: routerAlert(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from, batcher }),
  router_sla: routerSla(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from }),
  // Fill and routing webhooks (the old name stays on the queue).
  meeting_webhook: meetingWebhook(rpc, { base: mail.base }),
  // Events to the team's endpoints (206, T4), and the email when one turns off.
  webhook_deliver: webhookDeliver(rpc, { base: mail.base }),
  webhook_off_email: webhookOff(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from }),
  track_send: trackSend(rpc, { clean: (ws) => ctxFor(pool, ws) }),
  text_send: textSend(rpc, { base: mail.base, mailer: mail.mailer, from: mail.from }),
  invite_email: inviteSend(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from }),
  welcome_email: welcomeSend(rpc, { mailer: mail.mailer, base: mail.base, from: mail.from, covered: (ws) => tipsCover(pool, ws) }),
  // Campaigns as projects (docs/campaigns-notion-plan.md N5): a task given to Tia, run by the app.
  campaign_task_tia: campaignTaskTia(pool, { base: linkBase() }),
};
const stop = new AbortController();
const worker = `intel-${hostname()}-${process.pid}`;
// Bulk kinds that run long: one at a time per worker, so two of them never take both of the shared loops.
// Tia's task runs wait on the app for minutes: two at a time per worker.
const kindMax = { deliver_held: 1, contacts_import: 1, reader_export: 1, campaign_task_tia: 2, crm_sync_in: 2 };
const reserved = Math.max(0, Math.min(Number(process.env.URGENT_LOOPS ?? 2), loops - 1));

health({ ok: true, worker, kinds: Object.keys(handlers), loops, reserved });
log("intel started", { worker, loops, reserved, secrets: !!process.env.SECRETS_KEY, ai: !!anthropic, resend: !!resend, ses: !!ses });

// enqueue_job NOTIFYs claritia_jobs when a job is ready now; idle loops wake at once. Without it (a pooler that drops
// LISTEN, or while reconnecting) they look every second.
const wake = new Wake();
let listening = false;
let listenFailures = 0;
const listen = async (): Promise<void> => {
  if (stop.signal.aborted) return;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000 });
  let over = false;
  const again = (e: Error) => {
    if (over) return;
    over = true;
    listening = false;
    log("job wake listener stopped", { error: e.message });
    c.end().catch(() => {});
    listenFailures++;
    if (!stop.signal.aborted) setTimeout(() => void listen(), Math.min(30_000, 1000 * 2 ** Math.min(listenFailures, 5))).unref();
  };
  c.on("error", again);
  c.on("end", () => again(new Error("The connection ended")));
  c.on("notification", (n) => wake.ring(Number(n.payload ?? "")));
  try {
    await c.connect();
    await c.query("listen claritia_jobs");
    listening = true;
    listenFailures = 0;
    // Anything queued while the listener was down.
    wake.ring();
    stop.signal.addEventListener("abort", () => {
      over = true;
      void c.end().catch(() => {});
    }, { once: true });
  } catch (e) {
    again(e as Error);
  }
};
void listen();
// Idle loops wait 5 seconds when the listener is up, 1 second when it isn't.
const running = startLoops({ rpc, worker, handlers, loops, reserved, kindMax, leaseS: 120, idleMs: () => (listening ? 5000 : 1000), wake, signal: stop.signal, log: (m) => log(m) });

// Timers: each runs alone in this process (a slow one is skipped, not stacked) and on one worker at a time.
const every = (name: string, ms: number, fn: () => Promise<void>) => {
  let busy = false;
  const tick = async () => {
    if (busy || stop.signal.aborted) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      log(`${name} failed`, { error: String((e as Error).message ?? e) });
    } finally {
      busy = false;
    }
  };
  setTimeout(() => void tick(), 1000).unref();
  return setInterval(() => void tick(), ms);
};

// Leases that ran out go back in line (recover_jobs takes its own lock, so one worker does it).
const recover = every("job recovery", 30_000, async () => {
  const { data, error } = await rpc("recover_jobs", {});
  if (error) throw new Error(error.message);
  if (Number(data)) log("jobs recovered", { jobs: Number(data) });
});

// Sending domains moving to SES: the move started, then the owners' email and reminders (on unless EMAIL_SES_MOVE=off).
const moves = every("domain moves", 60 * 60_000, async () => {
  const r = await domainMoves(rpc, { on: sesMoveOn() && !!ses, sender, base: linkBase() });
  if (r.started || r.sent || r.skipped) log("domain moves", r);
});

// Custom link domains: their DNS checked again every 30 minutes, so one pointed elsewhere stops serving.
const domains = every("link domains", 30 * 60_000, async () => {
  const n = await recheckDomains(pool);
  if (n) log("link domains checked", { domains: n });
});

// Custom tracking domains (K20): checked again every 30 minutes, like link domains.
const tracking = every("tracking domains", 30 * 60_000, async () => {
  const n = await recheckTracking(pool);
  if (n) log("tracking domains checked", { domains: n });
});

// Getting-started emails (src/lib/tips/send.ts, docs/getting-started-emails.md): every 15 minutes, one worker at a
// time (an advisory lock); tips_log stops a second send. TIPS_OFF=1 stops them.
const tips = every("getting-started emails", 15 * 60_000, async () => {
  const r = await runTips(pool, { mailer: mail.mailer, base: mail.base, log });
  if (r && (r.sent || r.failed)) log("getting-started emails", r);
});

// Campaign alerts by email (docs/campaigns-notion-plan.md N5): every 15 minutes, one email per person.
const alertMail = every("alerts_email", 15 * 60_000, async () => {
  const r = await alertsEmailAlone(pool, rpc, { mailer: mail.mailer, base: mail.base, from: mail.from, log });
  if (r && (r.sent || r.failed)) log("alerts_email", r);
});

// What failed, to OPS_EMAIL (252_steps_alone.sql): one email for everything new, each kind at most once an hour.
const ops = every("failure emails", 5 * 60_000, () => opsAlerts(rpc, { mailer: mail.mailer, from: mail.from, to: opsEmails(), log }));

// Tia's daily check on running campaigns (N6): looks every hour, runs at 7:40 in each workspace's time zone.
const daily = every("campaign_daily", 60 * 60_000, async () => {
  const r = await campaignDailyAlone(pool, rpc);
  if (r && (r.alerts || r.comments)) log("campaign_daily", r);
});

// Transactional emails: a send's data goes after 30 days (232). The database's own daily job runs it too, where it has one.
const txDaily = every("transactional_daily", 6 * 60 * 60_000, async () => {
  const { error } = await rpc("transactional_daily", {});
  if (error) throw new Error(error.message);
});

const shutdown = async (sig: string) => {
  log("stopping", { sig });
  stop.abort();
  clearInterval(recover);
  clearInterval(domains);
  clearInterval(moves);
  clearInterval(tips);
  clearInterval(tracking);
  clearInterval(alertMail);
  clearInterval(ops);
  clearInterval(daily);
  clearInterval(txDaily);
  await Promise.race([Promise.all(running), new Promise((r) => setTimeout(r, 25_000))]);
  await pool.end().catch(() => {});
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
