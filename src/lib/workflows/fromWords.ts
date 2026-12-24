// Automations from a sentence (docs/email-studio-plan.md Part 6): a person types what should happen ("when someone
// signs up for the workshop, send what to bring two days later") and Tia answers with one tool call that describes a
// draft workflow: its trigger and a column of emails and delays. One their app starts can be transactional
// (docs/transactional-workflows.md): a code, a receipt, with the details the app has to send as {{event.code}}.
// The answer is turned into a workflow body here and checked by cleanBody, so only real triggers and steps survive.
// Forms and lists are named by id from the workspace's own lists; a button goes to one of the workspace's forms by id
// (its address comes from the server), or to an address the person typed. Every
// email starts unapproved and marked as made by AI, so nothing sends until a person reads it. Server only; tests pass a
// scripted model.

import type Anthropic from "@anthropic-ai/sdk";
import { usageOf, type Usage } from "../ai/cache.ts";
import type { Model } from "../ai/chatModel.ts";
import { EMAIL_SERIES, EMAIL_WRITING } from "../design/email/skillText.ts";
import { cleanBody } from "./check.ts";
import type { Body } from "./types.ts";

export type Target = { id: string; name: string; url?: string };
export type FromWordsCtx = {
  forms: Target[];
  lists: Target[];
  /** The brand's name and written brief: the emails' voice. */
  brand?: { name: string; brief?: string } | null;
  /** The person picked a transactional email. */
  tx?: boolean;
};
export type FromWords = { name: string; body: Body } | { error: string };

export const AUTOMATION_SYSTEM = `You are Tia. You turn one person's description of an automation into a draft workflow for Claritia, a tool for forms, workflows and email. You answer only by calling make_automation once.

- The trigger is one of: form (someone sends a form), list (someone joins a list), clicked (someone clicks an email), event (their own app or website tells us something happened: a sign-in, an order, a trial ending). Name forms and lists only by the ids listed; leave the ids empty to mean any. Name an event in event_name, short and in snake_case, like order_placed.
- Set transactional to true when the email answers something the person just did in the app and they need it: a sign-in code, a password reset, a receipt, a shipping update, an invite. Its trigger is event, its first step is the email with no wait before it, and it sells nothing.
- What the app knows and you don't (a code, an order number, a total, a link) is a detail: write {{event.code}}, with a short snake_case name. In a transactional email a detail has no fallback. In any other email started by an event it does: {{event.days_left|a few}}. Use details only with an event trigger, and only the ones the email needs. A button that opens a link from the app has link_kind detail and link_id set to the detail's name, like reset_link.
- Steps run top to bottom: email, or wait (days and hours). Put a wait between emails. Keep it to what was asked, at most 8 steps.
- Each email has one job the others don't: a short subject, preview text that adds a fact, 1 to 4 short paragraphs and, when it helps, one button. Write in the brand's voice and language from its brief, plainly, with no hype and no exclamation marks. Open with the reason for writing. Greet with {{first_name|there}}. Never invent prices, dates, names or facts; write a clear placeholder like [your date] instead.
- A button leads to one of the listed forms by link_kind and link_id, or to a web address only when the person typed that address.
- Leave a day or more between emails unless they said otherwise, and make sure the timing in the words matches the waits.
- Name the workflow in a few words.

<skill name="email-writing">
${EMAIL_WRITING}
</skill>

<skill name="email-series">
${EMAIL_SERIES}
</skill>`;

const STEP = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["email", "wait"] },
    days: { type: "integer", minimum: 0, maximum: 60 },
    hours: { type: "integer", minimum: 0, maximum: 23 },
    subject: { type: "string" },
    preview: { type: "string" },
    paragraphs: { type: "array", items: { type: "string" }, maxItems: 4 },
    button_label: { type: "string" },
    link_kind: { type: "string", enum: ["form", "url", "detail"] },
    link_id: { type: "string" },
    url: { type: "string" },
  },
  required: ["type"],
} as const;

export const AUTOMATION_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "make_automation",
    description: "The draft workflow: its name, trigger and steps.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        trigger: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["form", "list", "clicked", "event"] },
            ids: { type: "array", items: { type: "string" } },
            event_name: { type: "string" },
          },
          required: ["kind"],
        },
        transactional: { type: "boolean" },
        steps: { type: "array", items: STEP, minItems: 1, maxItems: 8 },
      },
      required: ["name", "trigger", "steps"],
    },
  },
];

/** What the model reads besides the person's words: the ids it may use. */
export function automationContext(ctx: FromWordsCtx): string {
  const list = (title: string, xs: Target[]) => (xs.length ? `${title}:\n${xs.map((x) => `${x.id}: ${x.name}`).join("\n")}` : `${title}: none`);
  return [
    ctx.brand ? `Brand: ${ctx.brand.name}${ctx.brand.brief ? `\nBrief: ${ctx.brand.brief.slice(0, 3000)}` : ""}` : "",
    list("Forms", ctx.forms),
    list("Lists", ctx.lists),
    ctx.tx ? "They picked a transactional email: the trigger is event, transactional is true, and the email goes right away." : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const NO_START = "Specify a trigger: a form, a list, a click or an app event.";
const NAME_MAX = 60;
/** An event's or a detail's name: order_placed. */
const snake = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase().replace(/^\{+\s*event\.|\s*\}+$/g, "").replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, NAME_MAX) : "");
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
let n = 0;
const stepId = () => `s${Date.now().toString(36)}${(n++).toString(36)}`;

/** The tool call turned into a checked workflow body, or why it can't be used. `typed` is the person's words. */
export function bodyFromTool(input: Record<string, unknown>, ctx: FromWordsCtx, typed: string): FromWords {
  const t = (input.trigger && typeof input.trigger === "object" ? input.trigger : {}) as Record<string, unknown>;
  const pick = (xs: Target[]) => (Array.isArray(t.ids) ? t.ids : []).filter((id): id is string => typeof id === "string" && xs.some((x) => x.id === id));
  const trigger =
    ({ form: { kind: "form", forms: pick(ctx.forms) }, list: { kind: "list", lists: pick(ctx.lists).slice(0, 1) }, clicked: { kind: "clicked", emails: [] }, event: { kind: "event", name: snake(t.event_name) } } as Record<string, unknown>)[String(t.kind)] ?? null;
  if (!trigger) return { error: NO_START };
  const event = t.kind === "event";
  const steps: unknown[] = [];
  for (const raw of (Array.isArray(input.steps) ? input.steps : []).slice(0, 8)) {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (s.type === "wait") {
      const days = Math.max(0, Math.min(60, Math.round(Number(s.days) || 0)));
      const hours = Math.max(0, Math.min(23, Math.round(Number(s.hours) || 0)));
      if (days || hours) steps.push({ id: stepId(), kind: "wait", days, hours });
      continue;
    }
    if (s.type !== "email") continue;
    const subject = str(s.subject, 200);
    const paragraphs = (Array.isArray(s.paragraphs) ? s.paragraphs : []).map((p) => str(p, 2000)).filter(Boolean).slice(0, 4);
    if (!subject || !paragraphs.length) continue;
    // A button's address: a listed form by id, or an address the person typed themselves.
    const target = s.link_kind === "form" ? ctx.forms.find((f) => f.id === s.link_id) : null;
    const typedUrl = s.link_kind === "url" && typeof s.url === "string" && /^https:\/\/\S+$/.test(s.url.trim()) && typed.includes(s.url.trim().replace(/^https:\/\//, "")) ? s.url.trim() : "";
    // Or a link the app sends with the event.
    const detail = event && s.link_kind === "detail" ? snake(s.link_id).replace(/^event_/, "") : "";
    const url = target?.url ?? (detail ? `{{event.${detail}}}` : typedUrl);
    const label = url ? str(s.button_label, 60) || (target?.name ?? "Open") : "";
    steps.push({ id: stepId(), kind: "email", email: { subject, preheader: str(s.preview, 200), paragraphs, cta_label: label, cta_url: url }, from: "team", approved: false, ai: true });
  }
  if (!steps.some((s) => (s as { kind: string }).kind === "email")) return { error: "Tia couldn't write an email from this description. Describe the topic of the emails." };
  // A delay at the end does nothing; drop it.
  while ((steps.at(-1) as { kind: string } | undefined)?.kind === "wait") steps.pop();
  const body = cleanBody({ trigger, steps, goals: [], entry: event ? { mode: "repeat", gapDays: 1 } : { mode: "once", gapDays: 30 }, ...(event && (input.transactional === true || ctx.tx) ? { tx: { hide: true } } : {}) });
  if (!body.trigger) return { error: NO_START };
  return { name: str(input.name, 120) || "New automation", body };
}

/** One call to the model, then the answer checked. */
export async function automationFromWords(model: Model, words: string, ctx: FromWordsCtx): Promise<FromWords & { usage: Usage }> {
  const msg = await model({
    system: [{ type: "text", text: AUTOMATION_SYSTEM, cache_control: { type: "ephemeral" } }],
    tools: AUTOMATION_TOOLS,
    messages: [{ role: "user", content: `${automationContext(ctx)}\n\nWhat the person wants:\n${words}` }],
  });
  const usage = usageOf(msg.usage);
  const call = msg.content.find((c): c is Anthropic.Beta.BetaToolUseBlock => c.type === "tool_use" && c.name === "make_automation");
  if (!call) return { error: "Tia couldn't create the workflow. Try rephrasing the description.", usage };
  return { ...bodyFromTool(call.input as Record<string, unknown>, ctx, words), usage };
}
