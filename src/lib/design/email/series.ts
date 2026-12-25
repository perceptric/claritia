// Many new emails from one prompt (docs/email-canvas-b5.md section 3): Tia plans a short series (each email's name,
// subject and one line on what it says, at most 10, in order), the person says Write them, and each email is then
// written through the existing chat (runEmailChat) with compose_email, in the brand's styles. Server only for the
// model calls; the plan's reading and the messages are pure and tested with a scripted model.

import type Anthropic from "@anthropic-ai/sdk";
import { addUsage, usageOf, type Usage } from "../../ai/cache.ts";
import { readEmailDoc, type EmailDoc } from "./doc.ts";
import type { Model } from "./chat.ts";
import { EMAIL_SERIES } from "./skillText.ts";

export const SERIES_MODEL = "claude-sonnet-5-5";
export const MAX_SERIES = 10;
export type PlanItem = { name: string; subject: string; brief: string };

export const SERIES_SYSTEM = `You are Tia, who plans emails in Claritia with someone who runs or markets a small business and isn't technical. When they ask for new emails, call plan_emails once with the emails in the order they go out.

For each email give:
- name: what the team calls it, in two to four words.
- subject: 25 to 50 characters, in the reader's words, true when read alone.
- brief: one or two plain sentences with its one job, the real details it uses and the one step. Another writer works from this alone, so put the details in.

How to plan:
- Keep to what they asked for: the number they named, or the fewest that do the job. At most ${MAX_SERIES} emails.
- Use only facts they or their brand gave. A date, price, name or result you weren't told is a blank like [date].
- The brand's voice shapes the subjects too, in its language.
- If you can't tell who it's for or what it's about, ask one short question in words instead of calling the tool. Go ahead with anything smaller.
- Never write the emails here.

<skill name="email-series">
${EMAIL_SERIES}
</skill>`;

export const PLAN_TOOL: Anthropic.Beta.BetaTool = {
  name: "plan_emails",
  description: "The plan: the new emails in order, each with a short name, its subject and a brief of one or two sentences.",
  input_schema: {
    type: "object",
    properties: {
      emails: {
        type: "array",
        minItems: 1,
        maxItems: MAX_SERIES,
        items: { type: "object", properties: { name: { type: "string" }, subject: { type: "string" }, brief: { type: "string" } }, required: ["name", "subject", "brief"] },
      },
    },
    required: ["emails"],
  },
};

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A plan read safely: named emails only, trimmed, at most 10. */
export function readPlan(raw: unknown): PlanItem[] {
  const list = Array.isArray((raw as { emails?: unknown })?.emails) ? ((raw as { emails: unknown[] }).emails) : [];
  return list
    .map((e) => ({ name: line((e as PlanItem)?.name, 120), subject: line((e as PlanItem)?.subject, 200), brief: line((e as PlanItem)?.brief, 400) }))
    .filter((e) => e.name)
    .slice(0, MAX_SERIES);
}

/** One planning call: the plan, or a question in words when the ask isn't clear. */
export async function planSeries(model: Model, message: string, ctx: { group: string; brand?: { name: string; brief?: string } | null; history: { role: "user" | "assistant"; text: string }[] }): Promise<{ plan: PlanItem[]; reply: string; usage: Usage }> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...ctx.history.slice(-10).map((h) => ({ role: h.role, content: h.text.slice(0, 2000) }) as Anthropic.Beta.BetaMessageParam),
    { role: "user", content: `${ctx.brand ? `Brand: ${ctx.brand.name}${ctx.brand.brief ? `\nBrief: ${ctx.brand.brief.slice(0, 2000)}` : ""}\n\n` : ""}Group: ${ctx.group}\n\nThe person says:\n${message.slice(0, 4000)}` },
  ];
  while (messages.length && messages[0]!.role !== "user") messages.shift();
  const res = await model({ system: [{ type: "text", text: SERIES_SYSTEM, cache_control: { type: "ephemeral" } }], tools: [PLAN_TOOL], messages });
  const usage = addUsage({ input: 0, output: 0, cache_read: 0, cache_write: 0 }, usageOf(res.usage));
  const call = res.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === "plan_emails");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  return { plan: call ? readPlan(call.input) : [], reply: call ? "" : text, usage };
}

/** The emails of a series are written side by side, so each is told how to open: neighbors never look the same. */
const OPENINGS = ["cover", "duo", "beside", "center", "plain"];

/** One email's place among its neighbors: its own job, and an opening none of them has. */
export const placeInSeries = (index: number) => `Do only this email's job: leave what the others cover to them, and don't repeat their openings. It should feel like the same sender as the rest. Open it with the ${OPENINGS[index % OPENINGS.length]} look, unless what it says clearly asks for another or it's a personal letter.`;

/** What the chat is asked for one email of a plan. */
export function buildMessage(items: PlanItem[], index: number, asked: string): string {
  const it = items[index]!;
  const others = items.map((x, i) => `${i + 1}. ${x.name}: ${x.subject}`).join("\n");
  return `Write email ${index + 1} of ${items.length} in a new series. The person asked: "${asked.slice(0, 1000)}".\nThis email: ${it.name}. Subject: ${it.subject}. It says: ${it.brief}\nThe whole series:\n${others}\nWrite this one with compose_email, with this subject and a preview line that adds to it. ${placeInSeries(index)}`;
}

/** The document a series email starts from: a footer only, with fixed ids so the same request replays from cache. */
export function seriesStartDoc(index: number, kitId?: string): EmailDoc {
  return readEmailDoc({ ...(kitId ? { kitId } : {}), sections: [{ id: `ss${index}a`, columns: [{ id: `sc${index}a`, blocks: [{ id: `sf${index}a`, type: "footer" }] }] }] });
}
