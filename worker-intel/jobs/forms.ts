// What a form sends (docs/forms-plan.md Part 6, docs/forms-guided.md, src/lib/forms/notify.ts):
//   form_notify  after a submission (or one let out of Spam). It starts the form's own workflow for that answer (234,
//                form_flow_start) and moves it: its emails, and whatever comes after them, are the workflow's steps. The
//                form itself only posts in the Routing Slack channel. "Email my results" goes from here too. Spam, tests and
//                removed submissions send nothing. It waits up to 2 minutes for a route job that hasn't finished, so
//                the emails name the rep: the job goes back in line (the wait uses no try) and the route's commit wakes
//                it (087_job_lanes.sql). The Slack post is left to Routing when the router is live.
//   formMail     the two emails, for the job and for the workflow's Thank-you email and Email your team steps
//                (worker-intel/jobs/workflows.ts).
// Each part is claimed in form_notify_sent before it goes (and given back if the provider says not now), so two
// workers holding the same job never both send it, and an email the form sent before 234 is never sent again by its
// workflow. The teammates' alerts go in one Resend batch when the worker has the API (they carry no attachment); one by
// one over the mailer otherwise. A database without 234 has no workflow for the form: its emails go as they did.

import { slackNote } from "../../src/lib/delivery/send.ts";
import { fromHeader, outcomeOf, SendError, type Outgoing } from "../../src/lib/email/provider.ts";
import type { Resend } from "../../src/lib/email/resend.ts";
import { calcText } from "../../src/lib/forms/formula.ts";
import { allFields, type Form } from "../../src/lib/forms/schema.ts";
import { answerText } from "../../src/lib/forms/results.ts";
import { alertEmail, replyEmail, resultsEmail, resumeEmail } from "../../src/lib/forms/mails.ts";
import { replyGoes, type MailParts, type MergeValues, type Notify, type Reply } from "../../src/lib/forms/notify.ts";
import { mailLook } from "../../src/lib/mail/brand.ts";
import { call, enqueueJob, JobError, type Handler, type Rpc } from "../../src/lib/jobs.ts";
import { mime, validAddress } from "../../src/lib/email/mime.ts";
import type { Mailer } from "./mailer.ts";
import { isUuid } from "../../src/lib/uuid.ts";


export type NotifyInfo = {
  submission: { id: string; workspace_id: string; form_id: string | null; values: Record<string, unknown>; spam: boolean; test: boolean; contact_id: string | null; created_at?: string };
  form: string | null;
  body: Form | null;
  contact: { id: string; email: string | null; email_class: string | null; first_name: string | null; last_name: string | null; company: string | null; owner: string | null } | null;
  owner: { id: string; name: string; email: string } | null;
  handle: string | null;
  workspace: string | null;
  sealed: string | null;
  sending: { from_name: string | null; from_email: string | null; reply_to: string | null; paused: boolean };
  sent: string[];
  routing?: "none" | "pending" | "done";
};

/** How long the alerts and auto-reply wait for a route job, and how often they look. */
export const ROUTE_WAIT_S = 120;
export const ROUTE_LOOK_S = 30;

export type FormJobOpts = { mailer: Mailer | null; base: string; from: string; fetcher?: typeof fetch; batcher?: Pick<Resend, "batch"> | null };
/** Moves one run of a form's workflow (workflows.ts, moveRun). */
export type MoveRun = (ws: string, run: string) => Promise<void>;

const show = (v: unknown): string => (Array.isArray(v) ? v.map(String).join(", ") : v === true ? "Yes" : v === false ? "No" : v === null || v === undefined ? "" : String(v)).slice(0, 2000);

/** The answers in the form's order, with their labels; content blocks and hidden fields left out. */
export function answersOf(body: Form, values: Record<string, unknown>): { label: string; value: string }[] {
  return allFields(body)
    .filter((f) => !["heading", "paragraph", "divider", "image", "hidden"].includes(f.type))
    .map((f) => ({ label: f.label || f.key, value: (["ranking", "address", "grid", "daterange", "group", "signature"].includes(f.type) ? answerText({ key: f.key, label: f.label, field: f }, values[f.key]) : show(values[f.key])).slice(0, 2000) }))
    .filter((a) => a.value);
}

/** How an email went: later is the provider saying not now, and nothing was sent. */
export type Went = "sent" | "later" | "skipped";

/** One submission's emails: who wrote, from which address, and each part claimed before it goes. */
export function formMail(rpc: Rpc, o: FormJobOpts, info: NotifyInfo) {
  const sid = info.submission.id;
  const sent = new Set(info.sent);
  const c = info.contact;
  const name = [c?.first_name, c?.last_name].filter(Boolean).join(" ") || null;
  const lead: MergeValues = { first_name: c?.first_name ?? null, name, email: c?.email ?? null, company: c?.company ?? null };
  const form = info.form ?? "A form";
  const base = o.base.replace(/\/$/, "");
  const link = info.submission.form_id ? `${base}/forms/${info.submission.form_id}?tab=results` : `${base}/forms`;
  const fromEmail = info.sending.from_email ?? o.from;
  // Claimed parts are this job's to send; a part another worker claimed first is skipped.
  const claim = async (parts: string[]) => (parts.length ? new Set(await call<string[]>(rpc, "form_notify_claim", { p_sid: sid, p_parts: parts })) : new Set<string>());
  const giveBack = (parts: string[]) => (parts.length ? call(rpc, "form_notify_unclaim", { p_sid: sid, p_parts: parts }) : Promise.resolve());

  // One email, claimed before it goes. "Not now" and a retryable error give the claim back for the retry; a send
  // that may have gone (or that the provider refused for good) keeps it, so nobody gets it twice.
  const send = async (part: string, to: string, parts: MailParts, fromName: string, replyTo?: string | null): Promise<Went> => {
    if (sent.has(part) || !o.mailer) return "skipped";
    if (!(await claim([part])).has(part)) return "skipped";
    try {
      const raw = mime({ from: { name: fromName, email: fromEmail }, to, replyTo: replyTo && validAddress(replyTo) ? replyTo : null, subject: parts.subject, html: parts.html, text: parts.text });
      await o.mailer.send({ from: fromEmail, to, raw, tags: { form_notify: sid, part: part.split(":")[0]! } });
    } catch (e) {
      const out = outcomeOf(e);
      if (out === "later" || out === "retry") {
        await giveBack([part]);
        return "later";
      }
    }
    return "sent";
  };

  /** The teammates' alerts: one batch call when the worker has Resend's API, else one by one. */
  const alerts = async (list: string[], partOf: (to: string) => string, parts: MailParts, replyTo: string | null): Promise<Went> => {
    const want = list.filter((to) => !sent.has(partOf(to)));
    if (!want.length || !o.mailer) return "skipped";
    const each = async (to: string[]) => {
      const all: Went[] = [];
      for (const x of to) all.push(await send(partOf(x), x, parts, "Claritia", replyTo));
      return all.includes("later") ? "later" : all.includes("sent") ? "sent" : "skipped";
    };
    if (!o.batcher || want.length < 2) return each(want);
    const mine = await claim(want.map(partOf));
    const go = want.filter((to) => mine.has(partOf(to)));
    if (!go.length) return "skipped";
    const out = (to: string): Outgoing => ({
      from: fromHeader("Claritia", fromEmail),
      to,
      replyTo: replyTo && validAddress(replyTo) ? replyTo : null,
      subject: parts.subject,
      html: parts.html,
      text: parts.text,
      headers: [],
      tags: { form_notify: sid, part: "alert" },
    });
    try {
      await o.batcher.batch(go.map((to) => ({ out: out(to), key: `form_notify:${sid}:${partOf(to)}` })));
    } catch (e) {
      const se = e instanceof SendError ? e : null;
      if (se?.invalid) {
        // Resend refused the batch for something in it and sent none: each on its own, over the mailer.
        await giveBack(go.map(partOf));
        return each(go);
      }
      const res = outcomeOf(e);
      if (res === "later" || res === "retry") {
        await giveBack(go.map(partOf));
        return "later";
      }
    }
    return "sent";
  };

  return {
    lead,
    form,
    link,
    claim,
    giveBack,
    send,
    /** The answers to the team. `step`: which step sends it; a second Email your team in one workflow goes on its own. */
    team: (n: Pick<Notify, "to" | "subject" | "answers">, step = TEAM_STEP): Promise<Went> => {
      const parts = alertEmail({ form, lead, answers: info.body ? answersOf(info.body, info.submission.values) : [], showAnswers: n.answers, subject: n.subject, link, owner: info.owner?.name ?? null });
      return alerts(n.to.filter((a) => validAddress(a)).slice(0, 10), (to) => (step === TEAM_STEP ? `alert:${to}` : `alert:${step}/${to}`), parts, c?.email ?? null);
    },
    /** The thank-you to the person, when they left an address it may go to. */
    reply: async (r: Omit<Reply, "on">, step = REPLY_STEP): Promise<Went> => {
      if (!replyGoes({ ...r, on: true }, c?.email, c?.email_class) || info.sending.paused) return "skipped";
      const fromRep = r.from === "owner" && info.owner;
      const sender = fromRep ? info.owner!.name : info.sending.from_name || info.workspace || "The team";
      return send(step === REPLY_STEP ? "reply" : `reply:${step}`, c!.email!.trim().toLowerCase(), replyEmail({ reply: { ...r, on: true }, lead, form, sender, look: await mailLook(rpc, info.submission.workspace_id, info.submission.form_id) }), sender, fromRep ? info.owner!.email : info.sending.reply_to);
    },
  };
}

/** The steps every form's workflow is made with (form_flow_body, 234). */
export const REPLY_STEP = "reply";
export const TEAM_STEP = "team";

/** Everything one submission's emails need; null when there's nothing to send (gone, spam or a test). */
export async function mailInfo(rpc: Rpc, sid: string): Promise<NotifyInfo | null> {
  const info = await call<NotifyInfo | null>(rpc, "form_notify_info", { p_sid: sid });
  return !info || info.submission.spam || info.submission.test || !info.body ? null : info;
}

/** The form's workflow for this answer, started. A database without 234 has none. */
async function startFlow(rpc: Rpc, sid: string): Promise<{ own: boolean; run?: string | null }> {
  try {
    return (await call<{ own: boolean; run?: string | null } | null>(rpc, "form_flow_start", { p_sid: sid })) ?? { own: false };
  } catch (e) {
    if (/form_flow_start/.test((e as Error).message) && /does not exist|could not find|schema cache/i.test((e as Error).message)) return { own: false };
    throw e;
  }
}

export const formNotify =
  (rpc: Rpc, o: FormJobOpts & { move?: MoveRun }): Handler =>
  async (job) => {
    const sid = String(job.payload.submission ?? "");
    if (!isUuid(sid)) throw new JobError("form_notify needs a submission", { retry: false });
    const info = await mailInfo(rpc, sid);
    if (!info) return;
    const only = job.payload.only === "alerts" || job.payload.only === "reply" || job.payload.only === "results" ? job.payload.only : null;
    // Routing took longer than the form waited: its job routes the lead a moment later, so wait for the rep's name,
    // back in line without using a try. The route's commit pulls the wait short.
    const age = (Date.now() - Date.parse(info.submission.created_at ?? "")) / 1000;
    if (info.routing === "pending" && age < ROUTE_WAIT_S && only !== "results") {
      await enqueueJob(rpc, { workspaceId: job.workspace_id, kind: "form_notify", key: job.key, payload: { ...job.payload, waiting_route: true }, delayS: ROUTE_LOOK_S, maxAttempts: job.max_attempts });
      return;
    }
    const body = info.body!;
    const m = formMail(rpc, o, info);
    const c = info.contact;
    let later = false;
    const did = (w: Went) => void (later ||= w === "later");

    // "Email my results": the saved result to the contact's own address, from the team (docs/interactive-forms-plan.md).
    if (only === "results") {
      const res = await call<{ outcome_title: string | null; values: Record<string, number | null> } | null>(rpc, "submission_result_get", { p_sid: sid });
      if (!res || !c?.email || info.sending.paused) return;
      const outcome = body.results?.outcomes.find((x) => x.title === res.outcome_title);
      const lines = allFields(body)
        .filter((x) => x.type === "calc" && x.calc?.show !== false && x.key in res.values)
        .map((x) => ({ label: x.label, value: calcText(x.calc, res.values[x.key]) }));
      const sender = info.sending.from_name || info.workspace || "The team";
      did(await m.send("results", c.email.trim().toLowerCase(), resultsEmail({ form: m.form, sender, outcome: res.outcome_title ? { title: res.outcome_title, ...(outcome?.text ? { text: outcome.text } : {}) } : null, lines, look: await mailLook(rpc, info.submission.workspace_id, info.submission.form_id) }), sender, info.sending.reply_to));
      if (later) throw new JobError("The email provider said not now; trying again", { retryAfterS: 120 });
      return;
    }

    // The emails: the form's workflow sends them, when it has one. It starts once per answer, whichever job asks.
    const flow = await startFlow(rpc, sid);
    if (flow.run && job.workspace_id) await o.move?.(job.workspace_id, flow.run);

    const n = body.notify;
    if (n?.on && only !== "reply") {
      if (!flow.own) did(await m.team(n));
      // Routing tells the Slack channel about every lead it routes; the form only posts when Routing isn't live.
      if (n.slack && info.sealed && !info.sent.includes("slack") && (info.routing ?? "none") === "none" && (await m.claim(["slack"])).has("slack")) {
        const who = m.lead.name || c?.email || "Someone";
        const rows = [...(n.answers ? answersOf(body, info.submission.values).slice(0, 8) : []), ...(info.owner ? [{ label: "Routed to", value: info.owner.name }] : []), { label: "Open", value: `<${m.link}|Open in Claritia>` }];
        const res = await slackNote(info.sealed, `${who} submitted ${m.form}`, rows, o.fetcher);
        if (res.status === "retry") {
          later = true;
          await m.giveBack(["slack"]);
        }
      }
    }
    if (!flow.own && body.reply?.on && only !== "alerts") did(await m.reply(body.reply));

    if (later) throw new JobError("The email provider or Slack said not now; trying again", { retryAfterS: Math.round(Math.min(1800, 60 * 2 ** Math.max(0, (job.attempts ?? 1) - 1)) * (0.8 + 0.4 * Math.random())) });
  };

/**
 * "Save and finish later" (docs/form-kinds-plan.md step 3): one email with the link that opens the saved fill. The
 * job's key is the draft's, so it's sent once; a "not now" from the provider tries again.
 */
export const formResume =
  (rpc: Rpc, o: Pick<FormJobOpts, "mailer" | "base" | "from">): Handler =>
  async (job) => {
    const id = String(job.payload.draft ?? "");
    if (!isUuid(id)) throw new JobError("form_resume needs a draft", { retry: false });
    const d = await call<{ form: string; form_id: string; workspace_id: string; email: string; token: string; page: string | null; workspace: string | null; sending: { from_email?: string | null; from_name?: string | null; reply_to?: string | null; paused?: boolean } } | null>(rpc, "form_draft_info", { p_id: id });
    if (!d || !o.mailer || d.sending?.paused || !validAddress(d.email)) return;
    let link: string;
    try {
      const u = new URL(d.page && /^https?:\/\//.test(d.page) ? d.page : `${o.base.replace(/\/$/, "")}/f/${d.form_id}`);
      u.searchParams.set("clr_resume", d.token);
      link = u.href;
    } catch {
      return;
    }
    const fromEmail = d.sending?.from_email ?? o.from;
    const sender = d.sending?.from_name || d.workspace || "The team";
    const parts = resumeEmail({ form: d.form, sender, link, look: await mailLook(rpc, d.workspace_id, d.form_id) });
    try {
      const raw = mime({ from: { name: sender, email: fromEmail }, to: d.email, replyTo: d.sending?.reply_to && validAddress(d.sending.reply_to) ? d.sending.reply_to : null, subject: parts.subject, html: parts.html, text: parts.text });
      await o.mailer.send({ from: fromEmail, to: d.email, raw, tags: { form_resume: id } });
    } catch (e) {
      const out = outcomeOf(e);
      if (out === "later" || out === "retry") throw new JobError("The email provider said not now; trying again", { retryAfterS: 120 });
    }
  };
