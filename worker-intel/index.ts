// claritia-intel: runs the jobs that need no browser: emails and sending, forms (alerts, replies, deliveries to the
// tools a form sends to), routing, meetings, calendars and workflows. Several claim loops share one pool. SIGTERM lets
// running jobs finish (Fly gives 30 seconds).
//   DATABASE_URL=… SECRETS_KEY=… node worker-intel/index.ts
// Deliveries need SECRETS_KEY (credentials are sealed with it) and each tool's <PREFIX>_CLIENT_ID and _CLIENT_SECRET to
// refresh sign-ins. Sending needs RESEND_API_KEY (the API for emails and domains, SMTP for meeting emails),
// RESEND_REGION for new domains (default us-east-1), SECRETS_KEY (link tokens) and APP_URL when the app isn't at
// https://app.tryclaritia.com. The router's alerts use the meeting mailer and a Slack webhook sealed with SECRETS_KEY.
// Calendars need SECRETS_KEY, GOOGLE_, MICROSOFT_ and ZOOM_CLIENT_ID and _CLIENT_SECRET, and APP_URL for push channels.

import { createServer } from "node:http";
import { hostname } from "node:os";
import pg from "pg";
import { startLoops, Wake } from "../src/lib/jobs.ts";
import { linkBase } from "../src/lib/email/render.ts";
import { routedMailer, sendersFromEnv, sesMoveOn } from "../src/lib/email/senders.ts";
import { domainCheck, domainRemove, send } from "./jobs/email.ts";
import { calendarRefresh, calendarWatch, meetingSync } from "./jobs/calendars.ts";
import { calendarReconnect, formNotBooked, mailerFromEnv, meetingAfter, meetingBookLater, meetingNotify, meetingRemind, systemFrom } from "./jobs/meetings.ts";
import { workflowRun } from "./jobs/workflows.ts";
import { meetingTeamRun, routeJob, routerAlert, routerSla, routingAbandon } from "./jobs/router.ts";
import { formNotify, formResume } from "./jobs/forms.ts";
import { deliver, deliverHeld } from "./jobs/deliver.ts";
import { meetingWebhook, webhookDeliver, webhookOff } from "./jobs/webhooks.ts";
import { trackSend } from "./jobs/track.ts";
import { textSend } from "./jobs/texts.ts";
import { inviteSend, welcomeSend } from "./jobs/team.ts";
import { txLimitNote } from "./jobs/txLimit.ts";
import { ctxFor } from "./jobs/ctx.ts";
import { appBackfill, appCheckout, movePage, sourceHook } from "./jobs/sources.ts";
import { recheckDomains } from "./jobs/linkDomains.ts";
import { recheckTracking } from "./jobs/trackingDomains.ts";
import { queueRssChecks, rssCheck } from "./jobs/rss.ts";
import { checkNewsletterDomains } from "./jobs/newsletterDomains.ts";
import { domainMoves } from "./jobs/domainMoves.ts";
import { pgRpc } from "./rpc.ts";
import { runTips, tipsCover } from "../src/lib/tips/send.ts";
import { abPick } from "./jobs/abPick.ts";
import { postResend, sendSlot } from "./jobs/postSend.ts";
import { newsletterNotice, referralSettle } from "./jobs/newsletters.ts";
import { listCheck } from "./jobs/listCheck.ts";
import { adsAudienceSync, adsSync } from "./jobs/ads.ts";
import { systemLookup } from "../src/lib/email/check.ts";
import { contactsImport, storageFromEnv } from "../src/lib/emails/fileImport.ts";
import { exportStorageFromEnv, readerExport } from "../src/lib/emails/readerExport.ts";
import { newsletterCold, newsletterColdDue } from "./jobs/newsletterReaders.ts";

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
// Meeting emails: raw sends over Resend's SMTP (the invite is a MIME part), or SES's raw send for the domains on SES,
// from MEETINGS_FROM when a workspace has no verified domain.
const meetings = { mailer: routedMailer({ smtp: mailerFromEnv(), ses, onSes }), base: linkBase(), from: systemFrom() };
const handlers = {
  workflow_run: workflowRun(rpc, { secret: process.env.SECRETS_KEY, base: linkBase() }),
  source_hook: sourceHook(pool, rpc),
  // Ecommerce tools: the first pull of existing customers, and the abandoned checkout check (G3).
  app_backfill: appBackfill(pool, rpc),
  app_checkout: appCheckout(rpc),
  // Move from another tool: Mailchimp, Kit and beehiiv, a page a job (G7).
  move_page: movePage(pool, rpc),
  deliver: deliver(pool, rpc),
  deliver_held: deliverHeld(pool, rpc),
  send: send(rpc, { sender, base: linkBase() }),
  // Check list in Audiences (docs/optimize-plan.md O2): DNS only, a short timeout per lookup.
  list_check: listCheck(rpc, { dns: systemLookup() }),
  // Big contact files in Audiences (docs/conversion-layout-plan.md Part 3): read from storage in parts, saved in batches.
  contacts_import: contactsImport(rpc, { storage: storageFromEnv(), dns: systemLookup() }),
  // Newsletter readers (docs/transactional-newsletter-v4-plan.md K7, K10): the daily cold check and big exports by email.
  newsletter_cold: newsletterCold(rpc),
  reader_export: readerExport(rpc, { storage: exportStorageFromEnv(), mailer: meetings.mailer, from: meetings.from }),
  // Ads (docs/conversion-layout-plan.md Part 6): each ad account's numbers daily, and linked lists sent up as audiences.
  ads_sync: adsSync(rpc),
  ads_audience_sync: adsAudienceSync(rpc),
  ab_pick: abPick(rpc),
  send_slot: sendSlot(rpc),
  post_resend: postResend(rpc),
  // RSS to email (docs/transactional-newsletter-v4-plan.md K18): one feed read, its new items kept, due posts made.
  rss_check: rssCheck(rpc, { mailer: meetings.mailer, from: meetings.from, base: linkBase(), log }),
  // Newsletters v4 (204): reward, gift, download and trial emails, and referral checks 7 days after each join.
  newsletter_notice: newsletterNotice(rpc, { base: linkBase() }),
  referral_settle: referralSettle(rpc),
  // Customer domains on SES (on unless EMAIL_SES_MOVE=off): new sending domains are made on SES, and Settings › Sending offers the move (docs/ses-plan.md).
  domain_check: domainCheck(rpc, resend, undefined, { ses, sesNew: sesMoveOn() }),
  domain_remove: domainRemove(pool, resend, { ses }),
  meeting_notify: meetingNotify(rpc, meetings),
  meeting_remind: meetingRemind(rpc, meetings),
  meeting_after: meetingAfter(rpc, meetings),
  meeting_book_later: meetingBookLater(rpc, meetings),
  form_not_booked: formNotBooked(rpc),
  form_notify: formNotify(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from, batcher }),
  form_resume: formResume(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from }),
  route: routeJob(rpc),
  meeting_team_run: meetingTeamRun(rpc),
  routing_abandon: routingAbandon(rpc),
  router_alert: routerAlert(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from, batcher }),
  router_sla: routerSla(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from }),
  calendar_refresh: calendarRefresh(rpc),
  calendar_watch: calendarWatch(rpc),
  calendar_reconnect: calendarReconnect(rpc, meetings),
  meeting_sync: meetingSync(rpc, { base: meetings.base }),
  meeting_webhook: meetingWebhook(rpc, { base: meetings.base }),
  // Email, person and newsletter events to the team's endpoints (206, T4), and the email when one turns off.
  webhook_deliver: webhookDeliver(rpc, { base: meetings.base }),
  webhook_off_email: webhookOff(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from }),
  track_send: trackSend(rpc, { clean: (ws) => ctxFor(pool, ws) }),
  text_send: textSend(rpc, { base: meetings.base, mailer: meetings.mailer, from: meetings.from }),
  invite_email: inviteSend(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from }),
  // Transactional sends at 80% and 100% of the month (199, T9): one email to the owners.
  tx_limit_note: txLimitNote(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from }),
  welcome_email: welcomeSend(rpc, { mailer: meetings.mailer, base: meetings.base, from: meetings.from, covered: (ws) => tipsCover(pool, ws) }),
};
const stop = new AbortController();
const worker = `intel-${hostname()}-${process.pid}`;
// Bulk kinds that run long: one at a time per worker, so two of them never take both of the shared loops.
const kindMax = { deliver_held: 1, contacts_import: 1, reader_export: 1 };
const reserved = Math.max(0, Math.min(Number(process.env.URGENT_LOOPS ?? 2), loops - 1));

health({ ok: true, worker, kinds: Object.keys(handlers), loops, reserved });
log("intel started", { worker, loops, reserved, secrets: !!process.env.SECRETS_KEY, resend: !!resend, ses: !!ses });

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

// RSS feeds (K18): every 15 minutes, an rss_check for each feed that's due.
const rss = every("rss feeds", 15 * 60_000, async () => {
  const n = await queueRssChecks(rpc);
  if (n) log("rss feeds queued", { feeds: n });
});

// Newsletter custom domains (docs/v4-kd.md): pending ones checked every 10 minutes for 48 hours.
const newsletterDomains = every("newsletter domains", 10 * 60_000, async () => {
  const r = await checkNewsletterDomains(pool);
  if (r.checked) log("newsletter domains checked", r);
});

// Getting-started emails (src/lib/tips/send.ts, docs/getting-started-emails.md): every 15 minutes, one worker at a
// time (an advisory lock); tips_log stops a second send. TIPS_OFF=1 stops them.
const tips = every("getting-started emails", 15 * 60_000, async () => {
  const r = await runTips(pool, { mailer: meetings.mailer, base: meetings.base, log });
  if (r && (r.sent || r.failed)) log("getting-started emails", r);
});

// Newsletter cold checks (K7): queues each newsletter's daily check; pg_cron does the same where it runs.
const cold = every("newsletter cold", 60 * 60_000, async () => {
  const n = await newsletterColdDue(rpc);
  if (n) log("newsletter cold checks queued", { newsletters: n });
});

const shutdown = async (sig: string) => {
  log("stopping", { sig });
  stop.abort();
  clearInterval(recover);
  clearInterval(domains);
  clearInterval(newsletterDomains);
  clearInterval(moves);
  clearInterval(tips);
  clearInterval(tracking);
  clearInterval(rss);
  clearInterval(cold);
  await Promise.race([Promise.all(running), new Promise((r) => setTimeout(r, 25_000))]);
  await pool.end().catch(() => {});
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
