// Workflows on claritia-intel (docs/enrich-workflows-reports.md 2.3).
//   workflow_run  one workspace at a time: claims due runs and moves each forward until it waits or ends. Each step
//                 writes its ledger row before acting (workflow_step_begin) and its result after (workflow_step_done),
//                 so a run picked up again after a crash never repeats a finished step. Every outside action carries
//                 a key made from the run and step: the email's dedupe, the route key, the task's key, the webhook's
//                 delivery id. A step found half-done after a crash is done again only when its target honors that
//                 key; a webhook or a Slack message is marked unknown instead and the run goes on.
//   workflow_now  one run, right after the call that started it (233): what a transactional workflow does after its
//                 first emails. The minute timer takes the run if this job is lost.
// A form's own workflow (234) runs once for every answer, started and moved by the form_notify job (forms.ts), also for
// an answer with no contact.

import { safeFetch } from "../../src/lib/safeFetch.ts";
import { signature } from "../../src/lib/delivery/send.ts";
import { call, DbError, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { mime, validAddress } from "../../src/lib/email/mime.ts";
import { outcomeOf } from "../../src/lib/email/provider.ts";
import { contactAlert } from "../../src/lib/forms/mails.ts";
import { replyGoes } from "../../src/lib/forms/notify.ts";
import { hostIsPrivate } from "../../src/lib/privateNet.ts";
import { isMissingFunction } from "../../src/lib/rpcCompat.ts";
import { route } from "../../src/lib/router/server.ts";
import { buttons, esc, section, slackDm, tokenOf } from "../../src/lib/slack/app.ts";
import { cleanBody, removedTrigger } from "../../src/lib/workflows/check.ts";
import { branchYes, dateMissed, mayEnter, splitSide, waitUntil } from "../../src/lib/workflows/engine.ts";
import { afterMissed, enterPath, find, nextAfter, type PathName } from "../../src/lib/workflows/tree.ts";
import { txEmails } from "../../src/lib/workflows/tx.ts";
import type { Body, Step } from "../../src/lib/workflows/types.ts";
import { valuesOf, webhookSecret, type Facts } from "../../src/lib/workflows/facts.ts";
import { fillText, withStop } from "../../src/lib/texts/words.ts";
import { eventVars } from "../../src/lib/workflows/merge.ts";
import { deps as sourceDeps } from "../../src/lib/sources/run.ts";
import { isRefusal } from "../../src/lib/sources/chat.ts";
import { AuthError, RateLimited } from "../../src/lib/sources/types.ts";
import { formMail, mailInfo, type FormJobOpts, type MoveRun } from "./forms.ts";

type Claimed = { id: string; workflow_id: string; workflow_name: string; version: number; contact_id: string | null; at_step: string | null; wait: { step: string; event?: string; since?: string; until?: string } | null; started_at: string; next_at: string; body: unknown };

export type WorkflowDeps = {
  /** The app's address. */
  base?: string;
  /** SECRETS_KEY: signs webhooks per workflow. */
  secret?: string;
  fetcher?: typeof fetch;
  resolve?: Parameters<typeof hostIsPrivate>[1];
  now?: () => number;
  roundMs?: number;
  /** Stand-ins for tests. */
  route?: typeof route;
  slack?: typeof slackDm;
  /** Sends the two emails of a form's own workflow (234): the thank-you and the team's. */
  mail?: FormJobOpts;
};

/**
 * A database call that can work in a while: a timeout, a dropped connection, a restart. Bad data, a broken rule or a
 * missing table (22, 23, 42) stays wrong, and so does a refusal in words (UserError).
 */
const passing = (e: unknown) => e instanceof DbError && !/^(22|23|42)/.test(e.code ?? "");
/** A tool that can't be loaded isn't connected, unless the database just didn't answer. */
const noTool = (e: unknown) => {
  if (passing(e)) throw e;
  return null;
};

type Outcome = { status: "done" | "skipped" | "failed" | "unknown"; result?: Record<string, unknown>; path?: PathName; end?: string; /** Nothing went, and the same step can go in a while. */ later?: boolean };

/** How long a step nothing went out of (the provider or the database says not now) is tried again, and how often. */
const LATER_FOR_MS = 86_400_000;
const LATER_MS = 5 * 60_000;

/** Steps that do something with a contact in Audiences. */
const NEEDS_CONTACT = new Set(["route", "sms", "whatsapp"]);

/**
 * Where a run asks whether it has to stop (238): before anything reaches the contact, and at every wait. Routing and
 * the team's notes still go to someone who booked right away.
 */
const STOPS_AT = new Set(["email", "sms", "whatsapp", "wait", "wait_until"]);
export const STOP_WORDS: Record<string, string> = { booked: "meeting booked", paid: "payment received", stopped: "follow-ups stopped" };

/**
 * Why the run has to end now, or null. The apps can restart before a migration is run (README, Deploy): a database
 * without 238 has no stops to ask about, and a run must go on as before instead of being marked failed.
 */
async function stopped(rpc: Rpc, run: string): Promise<string | null> {
  try {
    return await call<string | null>(rpc, "workflow_stopped", { p_run: run });
  } catch (e) {
    if (isMissingFunction((e as Error).message, "workflow_stopped")) return null;
    throw e;
  }
}

async function runStep(rpc: Rpc, ws: string, run: Claimed, step: Step, f: Facts, d: WorkflowDeps, redo: boolean): Promise<Outcome> {
  const now = d.now?.() ?? Date.now();
  const c = f.contact;
  // A transactional run for someone who isn't in Audiences has an address and nothing else (233).
  if (!c.id && (NEEDS_CONTACT.has(step.kind) || (step.kind === "email" && !txEmails(cleanBody(run.body)).has(step.id)))) return { status: "skipped", result: { why: "not in Audiences" } };
  switch (step.kind) {
    case "branch":
      return { status: "done", path: branchYes(step, valuesOf(f)) ? "yes" : "no" };
    case "split":
      return { status: "done", path: splitSide(step, run.id) };
    case "email": {
      if (txEmails(cleanBody(run.body)).has(step.id)) {
        const r = await call<{ id: string; status: string }>(rpc, "workflow_email_tx", { p_run: run.id, p_step: step.id });
        return r.status === "skipped" ? { status: "skipped", result: { message: r.id, why: "the address is suppressed" } } : { status: "done", result: { message: r.id } };
      }
      if (c.suppressed) return { status: "skipped", result: { why: "the address is suppressed" } };
      if (!c.email) return { status: "skipped", result: { why: "no email" } };
      // A run an API event started (T10, 206): the event's properties as {{event.x}}.
      const event = cleanBody(run.body).trigger.kind === "event" ? await call<Record<string, unknown> | null>(rpc, "workflow_run_event", { p_run: run.id }) : null;
      const vars = { first_name: c.first_name, last_name: c.last_name, company: (f.company?.name as string | undefined) ?? null, title: c.title, ...eventVars(event) };
      const owner = step.from === "owner" ? f.owner : null;
      // With 130, the owner too, so the send can go from their own mailbox; before it, the email goes as it did.
      const args = { p_run: run.id, p_step: step.id, p_vars: vars, p_from_name: owner?.name ?? null, p_reply_to: owner?.email ?? null };
      const id = owner?.id
        ? await call<string | null>(rpc, "workflow_email", { ...args, p_from_user: owner.id }).catch((e: Error) => {
            if (/workflow_email|function|p_from_user/i.test(e.message) && /does not exist|could not find|schema cache/i.test(e.message)) return call<string | null>(rpc, "workflow_email", args);
            throw e;
          })
        : await call<string | null>(rpc, "workflow_email", args);
      return { status: "done", result: id ? { message: id } : { message: null, why: "queued before" } };
    }
    case "reply":
    case "team": {
      // Each address is claimed before its email goes (form_notify_sent), so a step run again sends only what's left.
      if (!f.submission) return { status: "skipped", result: { why: "not from a form" } };
      if (!d.mail?.mailer) return { status: "failed", result: { error: "Email isn't set up on the worker" } };
      const info = await mailInfo(rpc, f.submission);
      if (!info) return { status: "skipped", result: { why: "the answer no longer exists" } };
      const m = formMail(rpc, d.mail, info);
      if (step.kind === "reply") {
        if (!info.contact?.email) return { status: "skipped", result: { why: "no email" } };
        if (info.sending.paused) return { status: "skipped", result: { why: "sending is paused" } };
        if (!replyGoes({ ...step, on: true }, info.contact.email, info.contact.email_class)) return { status: "skipped", result: { why: step.workOnly ? "not a work email" : "not a valid address" } };
      }
      const went = step.kind === "team" ? await m.team(step, step.id) : await m.reply(step, step.id);
      if (went === "later") return { status: "failed", later: true, result: { error: "The email provider said not now" } };
      return went === "sent" ? { status: "done" } : { status: "skipped", result: { why: "already sent" } };
    }
    case "sms":
    case "whatsapp": {
      // Queued once per run and step (129_texts.sql), so a step run again after a crash queues nothing new. The job
      // checks consent and STOP again when it sends.
      const vars = { first_name: c.first_name, last_name: c.last_name, company: (f.company?.name as string | undefined) ?? null, title: c.title };
      const sms = step.kind === "sms";
      const text = sms ? fillText(step.text, vars).trim() : null;
      const r = await call<{ id?: string; skip?: string }>(rpc, "workflow_text", {
        p_run: run.id,
        p_step: step.id,
        p_channel: step.kind,
        p_body: text ? withStop(text) : null,
        p_template: sms ? null : step.template,
        p_vars: sms ? {} : Object.fromEntries(step.vars.map((v, i) => [String(i + 1), fillText(v, vars).slice(0, 300)])),
        p_meeting: null,
        p_meeting_start: null,
        p_fallback: sms && step.fallback && text ? { subject: fillText(step.fallback.subject, vars).slice(0, 200), text } : null,
      });
      return r.skip ? { status: "skipped", result: { why: r.skip } } : { status: "done", result: { text: r.id ?? null } };
    }
    case "event": {
      // The run and step are the event's dedupe id, so a step run again after a crash counts once.
      const dep = await sourceDeps({ rpc, clean: async () => ({ custom: [] }) as never, fetcher: d.fetcher }, step.source).catch(noTool);
      if (!dep?.connector.event) return { status: "skipped", result: { why: "The analytics tool isn't connected" } };
      const traits = Object.fromEntries(Object.entries({ first_name: c.first_name, last_name: c.last_name, title: c.title, company: f.company?.name as string | undefined }).filter(([, v]) => !!v)) as Record<string, string>;
      try {
        await dep.connector.event(dep.ctx, {
          id: `${run.id}:${step.id}`,
          name: step.name,
          userId: c.email ?? null,
          at: new Date(now).toISOString(),
          props: { workflow_id: run.workflow_id, workflow_name: run.workflow_name },
          ...(Object.keys(traits).length ? { traits } : {}),
        });
        return { status: "done" };
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        if (e instanceof AuthError || status === 401 || status === 403) return { status: "failed", result: { error: "Check the tool's key in Settings › Integrations" } };
        return { status: "failed", result: { error: String((e as Error).message).slice(0, 200) } };
      }
    }
    case "chat": {
      // A chat post has no key the tools honor: one found half-sent after a crash isn't sent again.
      if (redo) return { status: "unknown", result: { why: "the worker stopped mid-send" } };
      const dep = await sourceDeps({ rpc, clean: async () => ({ custom: [] }) as never, fetcher: d.fetcher }, step.source).catch(noTool);
      if (!dep?.connector.alert) return { status: "skipped", result: { why: "Teams or Discord isn't connected" } };
      const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || "A lead";
      const rows = [
        { label: "Name", value: name },
        ...(c.email ? [{ label: "Email", value: c.email }] : []),
        ...(f.company?.name ? [{ label: "Company", value: String(f.company.name) }] : []),
        ...(f.owner?.name ? [{ label: "Owner", value: f.owner.name }] : []),
      ];
      try {
        await dep.connector.alert(dep.ctx, step.target ?? null, { title: step.text, rows });
        return { status: "done" };
      } catch (e) {
        // Refused, signed out or rate limited: it didn't go, and a retry by hand can send it.
        if (isRefusal(e) || e instanceof AuthError || e instanceof RateLimited) return { status: "failed", result: { error: String((e as Error).message).slice(0, 200) } };
        return { status: "unknown", result: { why: "no response from the channel" } };
      }
    }
    case "route": {
      // No second routing (docs/scheduling-plan.md Part 13.5): a lead Routing just routed keeps that rep.
      if (await call<boolean>(rpc, "router_recent", { p_ws: ws, p_contact: c.id, p_minutes: 10 })) return { status: "skipped", result: { why: "Already routed" } };
      const r = await (d.route ?? route)(rpc, { ws, contact: c.id!, key: `wf:${run.id}:${step.id}`, reason: "api" });
      return { status: "done", result: { routed: r.status, owner: "result" in r && r.result.kind === "owner" ? r.result.user : null } };
    }
    case "slack": {
      const who = step.to === "owner" ? (f.owner?.id ?? null) : step.to;
      if (!who) return { status: "skipped", result: { why: "no rep" } };
      const t = await call<{ sealed: string | null; email: string | null; submission?: string | null }>(rpc, "workflow_slack", { p_run: run.id, p_user: who });
      const token = tokenOf(t.sealed);
      // The lead alert of a workflow that ends on a booking always reaches its person: by email when there's no Slack,
      // with the answers. It claims the address like the form's own notification, so someone who gets that one gets no second.
      if (!token && t.email && t.submission && cleanBody(run.body).stopOn && d.mail?.mailer) {
        const info = await mailInfo(rpc, t.submission);
        if (info) {
          const went = await formMail(rpc, d.mail, info).team({ to: [t.email], subject: step.text.trim().slice(0, 150) || "New lead", answers: true });
          if (went === "later") return { status: "failed", later: true, result: { error: "The email provider said not now" } };
          return went === "sent" ? { status: "done", result: { by: "email" } } : { status: "skipped", result: { why: "already sent" } };
        }
      }
      const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || "A lead";
      // The same for one no form started (a list, the team's own system): who it is, with a link to them. One found
      // half-sent after a crash goes again, since a second note to a teammate is better than none.
      if (!token && t.email && !t.submission && cleanBody(run.body).stopOn && d.mail?.mailer) {
        const parts = contactAlert({ title: step.text.trim() || run.workflow_name, workflow: run.workflow_name, name, email: c.email ?? null, company: f.company?.name ? String(f.company.name) : null, link: c.id ? `${(d.base ?? d.mail.base).replace(/\/$/, "")}/contacts/${c.id}` : null });
        try {
          const raw = mime({ from: { name: "Claritia", email: d.mail.from }, to: t.email, replyTo: c.email && validAddress(c.email) ? c.email : null, subject: parts.subject, html: parts.html, text: parts.text });
          await d.mail.mailer.send({ from: d.mail.from, to: t.email, raw, tags: { workflow_alert: run.id } });
          return { status: "done", result: { by: "email" } };
        } catch (e) {
          const out = outcomeOf(e);
          if (out === "later" || out === "retry") return { status: "failed", later: true, result: { error: "The email provider said not now" } };
          return out === "unknown" ? { status: "unknown", result: { why: "no response from the email provider" } } : { status: "failed", result: { error: String((e as Error).message).slice(0, 200) } };
        }
      }
      // A Slack message has no key Slack honors: one found half-sent after a crash isn't sent again.
      if (redo) return { status: "unknown", result: { why: "the worker stopped mid-send" } };
      if (!token || !t.email) return { status: "skipped", result: { why: token ? "not a team member" : "Slack isn't connected" } };
      const text = `${step.text}\n${name}${f.company?.name ? ` at ${String(f.company.name)}` : ""}`;
      try {
        // A workflow that stops on a booking can also be stopped from the message.
        const blocks =
          cleanBody(run.body).stopOn && c.id && d.base
            ? [section(esc(text)), buttons([{ text: "Open lead", url: `${d.base.replace(/\/$/, "")}/contacts/${c.id}` }, { text: "Stop follow-ups", action: "followups_stop", value: run.id }])]
            : [];
        const r = await (d.slack ?? slackDm)(token, t.email, text, blocks, d.fetcher);
        return r.status === "done" ? { status: "done" } : { status: "failed", result: { error: r.error.slice(0, 200) } };
      } catch {
        return { status: "unknown", result: { why: "no response from Slack" } };
      }
    }
    case "webhook": {
      if (redo) return { status: "unknown", result: { why: "the worker stopped mid-send" } };
      let u: URL;
      try {
        u = new URL(step.url);
      } catch {
        return { status: "failed", result: { error: "Not an address" } };
      }
      if (u.protocol !== "https:" || u.username || u.password) return { status: "failed", result: { error: "Webhooks need an https:// address" } };
      if (await hostIsPrivate(u.hostname, d.resolve)) return { status: "failed", result: { error: "That address is on a private network" } };
      const body = JSON.stringify({
        event: "workflow.step",
        delivery_id: `${run.id}:${step.id}`,
        workflow: { id: run.workflow_id, name: run.workflow_name, version: run.version },
        contact: { id: c.id, email: c.email, first_name: c.first_name, last_name: c.last_name, title: c.title, country: c.country, lifecycle: c.lifecycle },
        company: f.company,
      });
      const headers = { "content-type": "application/json", "x-claritia-delivery": `${run.id}:${step.id}`, "x-claritia-event": "workflow.step", "x-claritia-signature": signature(webhookSecret(run.workflow_id, d.secret), body) };
      try {
        const res = await (d.fetcher ?? safeFetch)(u.href, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(10_000) });
        return res.ok ? { status: "done", result: { status: res.status } } : { status: "failed", result: { error: `It answered ${res.status}` } };
      } catch {
        // Sent, maybe: receivers dedupe on x-claritia-delivery, and it isn't sent again from here.
        return { status: "unknown", result: { why: "no answer" } };
      }
    }
    case "exit":
      return { status: "done", end: "exit step" };
    default:
      return { status: "skipped" };
  }
}

/**
 * Move one run forward until it waits or ends. Returns what it did, for tests.
 */
export async function advance(rpc: Rpc, ws: string, run: Claimed, d: WorkflowDeps): Promise<"waiting" | "done" | "exited" | "failed" | "active"> {
  const now = () => d.now?.() ?? Date.now();
  const done = (step: string | null, status: string, result: Record<string, unknown> | null, next: string | null, nextAt: number | null, wait: unknown, runStatus: string, exit?: string) =>
    call<boolean>(rpc, "workflow_step_done", { p_run: run.id, p_step: step, p_visit: 1, p_status: status, p_result: result ?? {}, p_next: next, p_next_at: nextAt ? new Date(nextAt).toISOString() : null, p_wait: wait ?? null, p_run_status: runStatus, p_exit: exit ?? null });
  // Reached a Wait before a date after its day: the run ends and nothing after the wait goes (null), or with
  // `late: "skip"` it goes on past the email worded for that day (the step it goes on at).
  const tooLate = async (s: Extract<Step, { kind: "wait" }>, steps: Step[]): Promise<string | null> => {
    const next = s.late === "skip" && s.date ? afterMissed(steps, s.id) : null;
    const end = s.late === "skip" && s.date ? undefined : "too late for the event date";
    const live = await done(s.id, "skipped", { why: "the event date was too close" }, next, null, null, next ? "active" : end ? "exited" : "done", end);
    return live ? next : null;
  };
  const begin = (s: Step) => call<string>(rpc, "workflow_step_begin", { p_run: run.id, p_step: s.id, p_visit: 1 });
  const over = (was: string) => was !== "new" && was !== "running";
  // A step done before (Try again on an earlier one): the run goes on the way it went then, whatever the contact looks
  // like now, and waits for nothing twice.
  const again = async (s: Step, was: string): Promise<string | null> => {
    if (s.kind === "wait" && was === "skipped") return s.late === "skip" ? afterMissed(body.steps, s.id) : null;
    const path = "yes" in s || "a" in s ? await call<PathName | null>(rpc, "workflow_step_path", { p_run: run.id, p_step: s.id }) : null;
    return path ? enterPath(body.steps, s, path) : nextAfter(body.steps, s.id);
  };
  // A meeting workflow (Scheduling was removed): it never runs; a run already started ends here.
  if (removedTrigger(run.body)) {
    await done(null, "done", null, null, null, null, "exited", "scheduling removed");
    return "exited";
  }
  const body: Body = cleanBody(run.body);

  let f = await call<Facts | null>(rpc, "workflow_facts", { p_run: run.id });
  if (!f) {
    await done(null, "done", null, null, null, null, "exited", "contact deleted");
    return "exited";
  }
  if (f.contact.deleted) {
    if (f.contact.merged_into) {
      // Follows the contact it was merged into, or ends when that contact is already in this workflow.
      if (!(await call<boolean>(rpc, "workflow_follow", { p_run: run.id, p_contact: f.contact.merged_into }))) return "exited";
      f = await call<Facts | null>(rpc, "workflow_facts", { p_run: run.id });
    }
    if (!f || f.contact.deleted) {
      await done(null, "done", null, null, null, null, "exited", "contact deleted");
      return "exited";
    }
  }

  let at = run.at_step;
  let wait = run.wait;
  // A new run (no step yet, not waiting): the "only if" check, then the first step.
  if (!at && !wait) {
    if (!mayEnter(body, valuesOf(f))) {
      await done(null, "done", null, null, null, null, "exited", "didn't match");
      return "exited";
    }
    at = body.steps[0]?.id ?? null;
  }

  for (let guard = 0; guard < 80; guard++) {
    if (!at) {
      await done(null, "done", null, null, null, null, "done");
      return "done";
    }
    const w = find(body.steps, at);
    if (!w) {
      await done(null, "done", null, null, null, null, "done");
      return "done";
    }
    const step = w.step;

    // They booked, or someone on the team stopped it: the run ends here and nothing more reaches them.
    if (STOPS_AT.has(step.kind)) {
      const why = await stopped(rpc, run.id);
      if (why) {
        const words = STOP_WORDS[why] ?? why;
        // An email begun before a crash may have gone, so its row says unknown; a wait is just over.
        await done(step.id, step.kind === "wait" || step.kind === "wait_until" ? "skipped" : "unknown", { why: words }, null, null, null, "exited", words);
        return "exited";
      }
    }

    // Waits park the run; the ledger row stays 'running' until the time comes.
    if (step.kind === "wait") {
      if (wait?.step === step.id) {
        if (Date.parse(run.next_at) > now()) return "waiting";
        // Paused past its day: a reminder that says "tomorrow" would be wrong now.
        if (dateMissed(step, now(), f.tz)) {
          const next = await tooLate(step, body.steps);
          if (!next) return "exited";
          wait = null;
          at = next;
          continue;
        }
        const next = nextAfter(body.steps, step.id);
        const live = await done(step.id, "done", null, next, null, null, next ? "active" : "done");
        if (!next) return "done";
        if (!live) return "active";
        wait = null;
        at = next;
        continue;
      }
      const was = await begin(step);
      if (over(was)) {
        at = await again(step, was);
        continue;
      }
      if (dateMissed(step, now(), f.tz)) {
        const next = await tooLate(step, body.steps);
        if (!next) return "exited";
        wait = null;
        at = next;
        continue;
      }
      const until = waitUntil(step, now(), f.tz);
      await done(null, "running", null, step.id, until, { step: step.id }, "waiting");
      return "waiting";
    }
    if (step.kind === "wait_until") {
      if (wait?.step === step.id && wait.since && wait.until) {
        const happened = await call<boolean>(rpc, "workflow_event_since", { p_run: run.id, p_kind: step.event, p_since: wait.since });
        const over = now() >= Date.parse(wait.until);
        if (!happened && !over) {
          await done(null, "running", null, step.id, Math.min(Date.parse(wait.until), now() + 5 * 60_000), wait, "waiting");
          return "waiting";
        }
        // The event wins when both are true at once: it happened in time.
        const path: PathName = happened ? "yes" : "no";
        const next = enterPath(body.steps, step, path);
        const live = await done(step.id, "done", { path }, next, null, null, next ? "active" : "done");
        if (!next) return "done";
        if (!live) return "active";
        wait = null;
        at = next;
        continue;
      }
      const was = await begin(step);
      if (over(was)) {
        at = await again(step, was);
        continue;
      }
      const since = new Date(now()).toISOString();
      const until = new Date(now() + step.days * 86_400_000).toISOString();
      const w2 = { step: step.id, event: step.event, since, until };
      await done(null, "running", null, step.id, Math.min(Date.parse(until), now() + 5 * 60_000), w2, "waiting");
      return "waiting";
    }

    const begun = await begin(step);
    if (over(begun)) {
      if (step.kind === "exit") {
        await done(null, "done", null, null, null, null, "exited", "exit step");
        return "exited";
      }
      at = await again(step, begun);
      continue;
    }
    let o: Outcome;
    try {
      o = await runStep(rpc, ws, run, step, f, d, begun === "running");
    } catch (e) {
      o = { status: "failed", later: passing(e), result: { error: (e as Error).message.slice(0, 200) } };
    }
    // The provider or the database said not now: the run waits at this step and tries it again, for a day from its first try.
    const since = wait?.step === step.id && wait.since ? wait.since : new Date(now()).toISOString();
    if (o.later && now() - Date.parse(since) < LATER_FOR_MS) {
      await done(step.id, "later", null, step.id, now() + LATER_MS, { step: step.id, since }, "active");
      return "waiting";
    }
    // A transactional email that couldn't go stops the run here, so Try again sends it.
    if (o.status === "failed" && step.kind === "email" && txEmails(body).has(step.id)) {
      await done(step.id, "failed", o.result ?? {}, step.id, null, null, "failed", "email not sent");
      return "failed";
    }
    const next = o.end ? null : o.path ? enterPath(body.steps, step, o.path) : nextAfter(body.steps, step.id);
    const ended = o.end || !next;
    const live = await done(step.id, o.status, { ...(o.result ?? {}), ...(o.path ? { path: o.path } : {}) }, next, null, null, ended ? (o.end ? "exited" : "done") : "active", o.end);
    if (ended) return o.end ? "exited" : "done";
    // Paused mid-run: stop after this step; the run waits at the next one.
    if (!live) return "active";
    at = next;
    // Steps that change the contact (enrich, qualify, update, route) can change what later branches read.
    if (["enrich", "qualify", "update", "route"].includes(step.kind)) f = (await call<Facts | null>(rpc, "workflow_facts", { p_run: run.id })) ?? f;
  }
  return "active";
}

/** Move a claimed run. One the database didn't answer for is tried again where it was; any other is marked failed. */
async function move(rpc: Rpc, ws: string, r: Claimed, d: WorkflowDeps): Promise<void> {
  try {
    await advance(rpc, ws, r, d);
  } catch (e) {
    // When this call fails too, the claim runs out in 2 minutes and the run is taken again.
    await call(rpc, "workflow_run_stuck", { p_run: r.id, p_error: (e as Error).message, p_retry: passing(e) }).catch(() => undefined);
  }
}

/** Runs claimed at a time: few enough that a slow step can't keep the rest past their claim. */
const CLAIM = 25;

export const workflowRun =
  (rpc: Rpc, d: WorkflowDeps = {}): Handler =>
  async (job, signal) => {
    const ws = job.workspace_id;
    if (!ws) throw new JobError("workflow_run needs a workspace", { retry: false });
    const until = Date.now() + (d.roundMs ?? 50_000);
    const more = () => call(rpc, "enqueue_job", { p_workspace: ws, p_kind: "workflow_run", p_key: ws, p_payload: { lane: "bulk" }, p_delay_s: 1, p_max_attempts: 3 });
    while (!signal.aborted) {
      const runs = await call<Claimed[]>(rpc, "workflow_claim", { p_ws: ws, p_limit: CLAIM });
      if (!runs?.length) return;
      for (const [i, r] of runs.entries()) {
        // Out of time (or stopping) between runs: the rest go back unclaimed, and the next round takes them.
        if (signal.aborted || Date.now() >= until) {
          await call(rpc, "workflow_unclaim", { p_runs: runs.slice(i).map((x) => x.id) }).catch(() => undefined);
          if (!signal.aborted) await more();
          return;
        }
        await move(rpc, ws, r, d);
      }
      if (Date.now() >= until) {
        await more();
        return;
      }
    }
  };

/** Claims one run and moves it; one another worker holds, or that isn't due, is left alone. */
export const moveRun =
  (rpc: Rpc, d: WorkflowDeps = {}): MoveRun =>
  async (ws, run) => {
    const r = await call<Claimed | null>(rpc, "workflow_claim_run", { p_run: run });
    if (r) await move(rpc, ws, r, d);
  };

/** One run on its own (233), so a workspace's other runs never hold it up. */
export const workflowNow =
  (rpc: Rpc, d: WorkflowDeps = {}): Handler =>
  async (job) => {
    if (!job.workspace_id || !job.key) throw new JobError("workflow_now needs a workspace and a run", { retry: false });
    await moveRun(rpc, d)(job.workspace_id, job.key);
  };
