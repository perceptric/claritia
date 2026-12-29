// Getting-started emails (src/lib/tips/send.ts): the words, and the picture each one opens on. Pure, so
// tests/tips.test.ts and scripts/mail-previews.ts run it. The look is src/lib/mail/kit.ts's. The pictures are the
// reader's own form, answers and numbers wherever there are some. Which one goes out when: src/lib/tips/plan.ts.

import { emailTokens } from "../design/email/look.ts";
import type { MailParts } from "../forms/notify.ts";
import { bigNumber, bubble, card, compare, drawForm, esc, first, flow, FONT, iconTile, INK, join, label, layout, LINE, linkCard, MUTED, n, note, para, personCard, photoCard, plural, progress, prompt, quietLink, row, rows, sheets, stats, steps, table, type Parts, type Tone } from "../mail/kit.ts";
import type { MailLook } from "../mail/brand.ts";
import { planById } from "../plans.ts";

export type Mail = MailParts;
export type Foot = { unsubscribe: string; settings: string };
export type Sign = { name: string; role?: string };
/** One submission, as the emails show it. `who` is the person's name or email, when the form asked for one. */
export type Latest = { form: string; when: string; who?: string | null; company?: string | null };

const lead = (x: Latest) => x.who || "Someone new";
const from = (x: Latest) => [x.who ? x.company : null, x.form].filter(Boolean).join(", ");
const people = (list: Latest[]) => label("Latest") + table(list.slice(0, 3).map((x) => row({ tile: iconTile("chat"), name: lead(x), line: from(x), tag: { text: x.when, tone: "gray" } })).join(""));
/** The team's own form as a picture, or "" when it has no questions or couldn't be read. */
const formPicture = (look: MailLook | null | undefined, name: string) => (look?.form ? drawForm(look.form.body, name, emailTokens(look.tokens)).draw : "");
const says = (words: string) => bubble(esc(words), "#ffffff");
const gap = `<div style="height:12px;font-size:0;line-height:0">&nbsp;</div>`;

function mail(o: Parts & { subject: string; text: string[] }, f: Foot): Mail {
  return {
    subject: o.subject,
    html: layout(o, `You're receiving these emails because you created a Claritia workspace. <a href="${esc(f.unsubscribe)}" style="color:${MUTED};text-decoration:underline">Turn them off</a>&nbsp;&nbsp;<a href="${esc(f.settings)}" style="color:${MUTED};text-decoration:underline">Settings</a>`),
    text: [o.title, ...(o.sub ? [o.sub] : []), "", ...o.text, "", `${o.button!.label}: ${o.button!.url}`, "", "--", "You're receiving these emails because you created a Claritia workspace.", `Turn them off: ${f.unsubscribe}`].join("\n"),
  };
}

// ─────────────── the emails ───────────────

export type Step = { title: string; line?: string; done: boolean };

export function welcomeMail(w: { name: string | null; workspace: string; steps: Step[]; url: string; form?: MailLook | null }, f: Foot): Mail {
  const done = w.steps.filter((s) => s.done).length;
  const hi = first(w.name);
  const drawn = formPicture(w.form, w.form?.form?.name ?? "");
  return mail(
    {
      subject: hi ? `${hi}, your first lead starts here` : "Your first lead starts here",
      preheader: `${w.workspace} is ready. A few small steps, and people have a way to reach you.`,
      kicker: "Welcome to Claritia",
      title: hi ? `Welcome, ${hi}. Your first lead starts here.` : "Welcome. Your first lead starts here.",
      sub: `Right now, someone is looking for what ${w.workspace} does. Give them one good place to say so, and a reply that's already on its way.`,
      panel: "mint",
      visual: drawn || says("I'm Tia. Tell me what you'd like to know about the people who visit you, and I'll build the form.") + gap + progress(done, w.steps.length, "Getting started", `${done} of ${w.steps.length} completed`),
      body: label(`Your path to it, ${done} of ${w.steps.length} completed`) + steps(w.steps),
      button: { label: "Take the next step", url: w.url },
      text: w.steps.map((s, i) => `${s.done ? "[x]" : `${i + 1}.`} ${s.title}`),
    },
    f,
  );
}

/** What Tia makes from the sentence in the picture. */
const SAMPLE = { title: "Request a demo", steps: [{ fields: [{ type: "select", label: "Team size" }, { type: "textarea", label: "What you'd like to solve" }] }], submit: { label: "Request a demo" } };

export function formMail(m: { templates: number | null; url: string; templatesUrl: string }, f: Foot): Mail {
  return mail(
    {
      subject: "One sentence in, a finished form out",
      preheader: "Say what you'd ask on a first call. Tia builds the form from it.",
      kicker: "Your first form",
      title: "Say it once. Tia builds it.",
      sub: "Write the way you'd brief a colleague. A minute later you have the questions, in your colors, ready to change or publish.",
      panel: "mint",
      visual: prompt("A demo request form that asks team size and what they'd like to solve") + join + drawForm(SAMPLE, "Request a demo", emailTokens({})).draw,
      body: label("Sentences to try") + rows(["A quote form for office fit-outs, with a budget range", "A webinar sign-up that asks for one question in advance", "A partner application with company size and region"].map((main) => ({ main }))),
      button: { label: "Write your sentence", url: m.url },
      after: note(`${m.templates ? `Or start from one of ${n(m.templates)} templates` : "Or start from a template"} in ${quietLink("Templates", m.templatesUrl)}.`),
      text: ["Describe the form you want in one sentence and Tia builds it.", `Templates: ${m.templatesUrl}`],
    },
    f,
  );
}

export function shareMail(s: { form: string; live: boolean; link: string; url: string; look?: MailLook | null }, f: Foot): Mail {
  const drawn = formPicture(s.look, s.form);
  return mail(
    {
      subject: s.live ? `${s.form} is live. Now let people find it.` : `${s.form} is one click from live`,
      preheader: s.live ? "Three places that bring the first submission." : "It looks ready. Publish it and send the link to one person today.",
      kicker: s.live ? "Live and waiting" : "Ready to publish",
      title: s.live ? "It's live. Now let people find it." : "You're one click from live",
      sub: s.live ? `${s.form} is open to everyone with the link. The first submission usually comes from someone who already knows you.` : `${s.form} is still a draft, so nobody can see it yet. Publish it, then send the link to one person today.`,
      panel: "sky",
      visual: (drawn ? drawn + gap : "") + linkCard(s.link),
      body: label("Good first places") + steps([
        { title: "Your email signature", line: "Every reply you send this week carries it", done: false },
        { title: "The page people visit most", line: "One line of code, and the form sits right there", done: false },
        { title: "A post in your own words", line: "Say who it's for and what happens after they send it", done: false },
      ]),
      button: { label: s.live ? "Share your form" : "Publish your form", url: s.url },
      text: [s.live ? `${s.form} is live: ${s.link}` : `${s.form} is still a draft.`, "Good first places: your email signature, the page people visit most, a post in your own words."],
    },
    f,
  );
}

export function responsesMail(r: { responses: number; live: number; latest: Latest[]; url: string }, f: Foot): Mail {
  const one = r.responses === 1;
  const newest = r.latest[0];
  return mail(
    {
      subject: one ? "Your first submission is here" : `${plural(r.responses, "submission")} and counting`,
      preheader: one ? "Someone found your form and took the time to fill it in." : "People are finding your form and taking the time to fill it in.",
      kicker: one ? "A first for your team" : "It's working",
      title: one ? "Your first submission is here" : `${plural(r.responses, "submission")} and counting`,
      sub: one ? "Someone found your form and took the time to fill it in. A reply today, while they still have you in mind, is the best next step." : "Someone took the time to write every one of these. Reply while they still have you in mind, or let a workflow do it for you.",
      panel: "mint",
      visual: newest ? personCard({ name: lead(newest), line: from(newest), tag: { text: newest.when, tone: "green" } }) + sheets(r.responses - 1) : stats([{ n: n(r.responses), label: one ? "Submission" : "Submissions" }, { n: n(r.live), label: r.live === 1 ? "Form live" : "Forms live" }]),
      body: r.latest.length > 1 ? people(r.latest) : "",
      button: { label: one ? "Read what they wrote" : "Read every answer", url: r.url },
      text: [`${plural(r.responses, "submission")}, ${plural(r.live, "form")} live.`, ...r.latest.slice(0, 3).map((x) => `- ${[lead(x), from(x), x.when].join(", ")}`)],
    },
    f,
  );
}

export function followupMail(w: { ready: string[]; url: string }, f: Foot): Mail {
  const ideas = w.ready.length ? w.ready.slice(0, 3).map((r) => ({ main: r, tag: { text: "Ready", tone: "green" as Tone } })) : ["A thank-you with what happens next", "The guide or price list they asked for", "A second note a week later"].map((r) => ({ main: r }));
  return mail(
    {
      subject: "A reply that never keeps anyone waiting",
      preheader: "Set it up once. Every person who writes to you hears back in a minute.",
      kicker: "Automatic follow-up",
      title: "Reply in a minute, even at midnight",
      sub: "People often write to several companies at once, and the first one to answer is easy to remember. Set up your reply once, and it goes out every time, day or night.",
      panel: "sky",
      visual: flow([
        { label: "Someone sends your form", kind: "11:52 PM" },
        { label: "Your thank-you arrives", kind: "11:53 PM" },
        { label: "Your follow-up arrives", kind: "Next day" },
      ]),
      body: label(w.ready.length ? "Written and ready to turn on" : "Good replies to start with") + rows(ideas),
      button: { label: "Set up your reply", url: w.url },
      text: ["Set up your reply once, and it goes out for every submission.", ...ideas.map((i) => `- ${i.main}`)],
    },
    f,
  );
}

export function teamMail(t: { workspace: string; perks: { main: string; plan: string }[]; url: string }, f: Foot): Mail {
  return mail(
    {
      subject: `${t.workspace} is better with your team in it`,
      preheader: "Bring in the people who answer your leads. Every teammate is free on a paid plan.",
      kicker: "Your team",
      title: "Bring in the people you work with",
      sub: "The one who writes well, the one who knows the customers, the one who always replies first. Put them in the same place, and nothing waits on you.",
      panel: "paper",
      visual: photoCard("teammates.jpg", t.workspace, "Every teammate is free on a paid plan"),
      body: rows(t.perks.map((p) => ({ main: p.main, tag: { text: p.plan, tone: p.plan === "Every plan" ? ("green" as Tone) : ("gray" as Tone) } }))),
      button: { label: "Invite your team", url: t.url },
      text: ["Every teammate is free on a paid plan.", ...t.perks.map((p) => `- ${p.main} (${p.plan})`)],
    },
    f,
  );
}

export function limitMail(l: { used: number; cap: number; ends: string; cols: string[]; rows: { label: string; values: string[] }[]; pick: number; price: number; url: string; yearlyOff: number }, f: Foot): Mail {
  return mail(
    {
      subject: `${n(l.used)} of ${n(l.cap)} trial responses used, and room to grow`,
      preheader: `Your trial holds ${n(l.cap)} responses. Every one past that is saved for you too.`,
      kicker: "Growing past your trial",
      title: `${n(l.used)} submissions in your trial`,
      sub: `Each one is someone who chose to talk to you. Your trial shows ${n(l.cap)} responses. Past that, every one is still saved, and you'll see them once you select a plan. Your trial ends on ${l.ends}.`,
      panel: "butter",
      visual: progress(l.used, l.cap, "Responses in your trial", `${n(l.used)} of ${n(l.cap)}`, "butter"),
      body: label("Room to grow") + compare(l.cols, l.rows, l.pick),
      button: { label: `Upgrade to ${l.cols[l.pick]}, $${n(l.price)}/month`, url: l.url },
      after: note(`Pay yearly and save ${l.yearlyOff}%.`),
      text: [`${n(l.used)} of ${n(l.cap)} responses used in your free trial. Every response is saved; past ${n(l.cap)} they stay hidden until you select a plan. Your trial ends on ${l.ends}.`, l.cols.join(" | "), ...l.rows.map((r) => `${r.label}: ${r.values.join(" | ")}`)],
    },
    f,
  );
}

const FREE = planById("free");
const TRIAL_AFTER = [`You can send ${n(FREE.sends)} emails and use ${n(FREE.aiCredits)} AI credits a month`, `Your forms save every answer and show ${n(FREE.submissions!)} a month`, "Leads stop syncing to your CRM, and your forms show the Claritia badge"];

/** Three days before the free trial ends. */
export function trialEndingMail(t: { workspace: string; ends: string; url: string }, f: Foot): Mail {
  const title = `Your free trial ends on ${t.ends}`;
  return mail(
    {
      subject: `Your Claritia trial ends on ${t.ends}`,
      preheader: "Choose a plan now and you still keep the free days you have left.",
      kicker: "Your free trial",
      title,
      sub: `Choose a plan before then and ${t.workspace} keeps running without a break. You also keep the free days you have left, so you won't be charged today.`,
      panel: "butter",
      visual: bigNumber({ value: t.ends, label: "The last day of your trial" }),
      body: label("Without a plan, you move to Free") + rows(TRIAL_AFTER.map((main) => ({ main }))),
      button: { label: "Choose a plan", url: t.url },
      text: ["Without a plan, you move to Free:", ...TRIAL_AFTER.map((x) => `- ${x}`)],
    },
    f,
  );
}

/** The free trial is over, and the workspace is on Free. */
export function trialEndedMail(t: { workspace: string; url: string }, f: Foot): Mail {
  const state = [
    { main: "Your forms", now: "Still collecting", tone: "green" as Tone },
    { main: "Emails", now: `${n(FREE.sends)} a month`, tone: "green" as Tone },
    { main: "AI credits", now: `${n(FREE.aiCredits)} a month`, tone: "green" as Tone },
    { main: "CRM sync", now: "Stopped", tone: "butter" as Tone },
  ];
  return mail(
    {
      subject: "Your Claritia trial has ended",
      preheader: "You're on the Free plan now. Your forms still collect answers.",
      kicker: "Your free trial",
      title: "Your free trial has ended",
      sub: `${t.workspace} is on the Free plan now. Your forms still collect answers, and you can keep sending within its limits.`,
      panel: "butter",
      visual: card(rows(state.map((x) => ({ main: x.main, tag: { text: x.now, tone: x.tone } }))), "4px 18px"),
      body: para("Everything you built is still here. What you used this month counts toward Free, and its limits start again on the 1st. Choose a plan to get the rest back. If you have a question first, reply to this email and a person on our team will answer."),
      button: { label: "Choose a plan", url: t.url },
      text: [...state.map((x) => `- ${x.main}: ${x.now.toLowerCase()}`), "", "Everything you built is still here. What you used this month counts toward Free, and its limits start again on the 1st. Choose a plan to get the rest back. If you have a question first, reply to this email."],
    },
    f,
  );
}

export function helpMail(h: { url: string; sign?: Sign | null }, f: Foot): Mail {
  const line = (k: string, v: string) => `<tr><td width="64" style="padding:10px 0;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${k}</td><td style="padding:10px 0;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:${INK}">${esc(v)}</td></tr>`;
  const start = "We help companies with ____, and we'd like to hear from people who ____.";
  return mail(
    {
      subject: "Two sentences from you, and we'll help build it",
      preheader: "Reply with what you do and who you'd like to hear from.",
      kicker: "A hand with your setup",
      title: "Stuck is fine. Send us two sentences.",
      sub: "Reply to this email with what you do and who you'd like to hear from. A person on our team reads it and helps you set up your first form and its follow-up.",
      panel: "sky",
      visual: card(`${table(line("To", h.sign ? [h.sign.name, h.sign.role].filter(Boolean).join(", ") : "The Claritia team") + line("Subject", "Our first form"))}<div style="padding-top:14px;font-family:${FONT};font-size:15px;line-height:24px;color:${INK}">${esc(start)}</div>`, "8px 18px 20px"),
      body: para("If you'd rather explore on your own first, everything is where you left it."),
      button: { label: "Open Claritia", url: h.url },
      text: ["Reply with what you do and who you'd like to hear from. For example:", start],
    },
    f,
  );
}

export function awayMail(a: { responses: number; live: number; since: string; latest: Latest[]; url: string }, f: Foot): Mail {
  const title = `${plural(a.responses, "new submission")} while you were away`;
  const newest = a.latest[0];
  return mail(
    {
      subject: title,
      preheader: `Your ${a.live === 1 ? "form" : "forms"} kept working since ${a.since}. Their answers are waiting.`,
      kicker: `Since ${a.since}`,
      title,
      sub: `Your ${a.live === 1 ? "form" : "forms"} kept working. Their answers are here, and a short, kind reply still goes a long way.`,
      panel: "mint",
      visual: newest ? personCard({ name: lead(newest), line: from(newest), tag: { text: newest.when, tone: "green" } }) + sheets(a.responses - 1) : stats([{ n: n(a.responses), label: a.responses === 1 ? "New submission" : "New submissions" }, { n: n(a.live), label: a.live === 1 ? "Form live" : "Forms live" }]),
      body: a.latest.length > 1 ? people(a.latest) : "",
      button: { label: "Read their answers", url: a.url },
      text: [`Since ${a.since}: ${plural(a.responses, "new submission")}.`, ...a.latest.slice(0, 3).map((x) => `- ${[lead(x), from(x), x.when].join(", ")}`)],
    },
    f,
  );
}
