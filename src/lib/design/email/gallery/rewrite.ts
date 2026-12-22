// Tia puts a gallery email in a business's own words (docs/email-templates-plan.md, "In the app"): the design stays, the
// words change. One call, and one more when something doesn't fit; what still isn't known is left as a blank to fill in
// (words.ts), never made up. Server only for the model call; the rest is pure.

import type Anthropic from "@anthropic-ai/sdk";
import { addUsage, usageOf, type Usage } from "../../../ai/cache.ts";
import type { LinkTarget, Model } from "../chat.ts";
import type { EmailDoc } from "../doc.ts";
import { EMAIL_WRITING } from "../skillText.ts";
import { templateDoc } from "./kit.ts";
import type { EmailTemplate } from "./types.ts";
import { factsFrom, slotsOf, trueLine, withWords, wordProblems, type NewWord } from "./words.ts";

export type RewriteAsk = { brand: { name: string; brief?: string } | null; /** What the person added: dates, prices, names. */ about: string; forms: LinkTarget[] };
export type Rewritten = { doc: EmailDoc; subject: string; preheader: string };

export const REWRITE_SYSTEM = `You are Tia. You put a ready-made email in a business's own words. The design is finished: you only write the words that go in each slot.

You get the business, what the person wants to say, and the sample email's slots. The sample is about a made-up business: use it for the shape and the friendly tone, never for facts.

Rules:
- Write every slot, with write_words, in one call. Keep each slot's job: a title stays a title, a price stays a price.
- Use only facts from the business or the person. Any number, price, date, time, place, name, offer or promise they didn't give is a blank in square brackets that says what goes there, like [date], [price] or [your address]. In a very short slot use [X].
- Never write a customer quote or a person's name yourself; use the blanks [What a customer told you], [Their name] and [Your name].
- Stay within each slot's max characters. Shorter is good.
- A text slot is HTML with the same number of <p> paragraphs and the same number of <a> links as the sample; b, strong, i, br and s are fine. Other slots are plain words.
- Merge tags look like {{first_name|there}}; keep the sample's.
- If a button should open one of the forms listed, give that form's id. Otherwise leave form out.
- Write like a friendly person in plain, everyday words. Use the brand's voice when the brief gives one, and its language. No hype and no emoji.

The skill below is for how it reads. The rules above win over it.

<skill name="email-writing">
${EMAIL_WRITING}
</skill>`;

export const REWRITE_TOOL: Anthropic.Beta.BetaTool = {
  name: "write_words",
  description: "The email's subject, preview text and the words for every slot.",
  input_schema: {
    type: "object",
    properties: {
      subject: { type: "string", description: "Under 60 characters." },
      preheader: { type: "string", description: "The line after the subject in the inbox, under 110 characters." },
      slots: { type: "array", items: { type: "object", properties: { id: { type: "string" }, words: { type: "string" }, form: { type: "string", description: "For a button: the id of the form it opens." } }, required: ["id", "words"] } },
    },
    required: ["subject", "preheader", "slots"],
  },
};

type Answer = { subject: string; preheader: string; slots: NewWord[] };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
function readAnswer(input: unknown, forms: LinkTarget[]): Answer {
  const o = (input ?? {}) as Record<string, unknown>;
  const slots = (Array.isArray(o.slots) ? o.slots : []).flatMap((x: unknown) => {
    const s = (x ?? {}) as Record<string, unknown>;
    const url = forms.find((f) => f.id === s.form)?.url;
    return str(s.id) && str(s.words) ? [{ id: str(s.id), words: str(s.words), ...(url ? { url } : {}) }] : [];
  });
  return { subject: str(o.subject), preheader: str(o.preheader), slots };
}

export function rewritePrompt(t: EmailTemplate, ask: RewriteAsk): string {
  const slots = slotsOf(templateDoc(t)).map((s) => JSON.stringify({ id: s.id, kind: s.quote ? "customer quote" : s.credit ? "quote credit" : s.kind, max: s.max, sample: s.now }));
  return [
    `Business: ${ask.brand?.name || "(not given)"}${ask.brand?.brief ? `\n${ask.brand.brief.slice(0, 3000)}` : ""}`,
    `What the person wants to say: ${ask.about || "(nothing added)"}`,
    `The email: ${t.name}. ${t.blurb}\nWhen it goes out: ${t.when}`,
    ask.forms.length ? `Forms a button can open:\n${ask.forms.map((f) => `${f.id}: ${f.name}`).join("\n")}` : "",
    `Sample subject: ${t.subject}\nSample preview text: ${t.preheader}`,
    `Slots:\n${slots.join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

/** Under this share of the slots written, the answer isn't an email. */
const ENOUGH = 0.8;

export async function rewriteTemplate(model: Model, t: EmailTemplate, ask: RewriteAsk): Promise<Rewritten & { usage: Usage }> {
  const doc = templateDoc(t);
  const slots = slotsOf(doc);
  const facts = factsFrom([ask.brand?.name, ask.brand?.brief, ask.about, ...ask.forms.map((f) => f.name)].filter(Boolean).join("\n"), doc);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: rewritePrompt(t, ask) }];
  let usage: Usage = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  const best: Answer = { subject: "", preheader: "", slots: [] };
  for (let round = 0; round < 2; round++) {
    const res = await model({ system: [{ type: "text", text: REWRITE_SYSTEM, cache_control: { type: "ephemeral" } }], tools: [REWRITE_TOOL], messages });
    usage = addUsage(usage, usageOf(res.usage));
    const call = res.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === REWRITE_TOOL.name);
    if (!call) break;
    const got = readAnswer(call.input, ask.forms);
    best.subject = got.subject || best.subject;
    best.preheader = got.preheader || best.preheader;
    best.slots = [...best.slots.filter((s) => !got.slots.some((g) => g.id === s.id)), ...got.slots];
    const wrong = slots.flatMap((s) => {
      const w = best.slots.find((x) => x.id === s.id);
      const p = w ? wordProblems(s, w.words, facts) : ["It has no words."];
      return p.length ? [`${s.id}: ${p.join(" ")}`] : [];
    });
    if (!wrong.length || round) break;
    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: call.id, is_error: true, content: `These don't fit. Call write_words again with the subject, the preview text and only these slots:\n${wrong.join("\n")}` }] });
  }
  // Words that break the slot's shape (its paragraphs or links) aren't used; long ones and blanks are fine to fix by hand.
  const fits = best.slots.filter((w) => {
    const s = slots.find((x) => x.id === w.id);
    return !!s && !wordProblems(s, w.words, facts).some((p) => /^Keep|empty|Plain/.test(p));
  });
  if (!best.subject || fits.length < slots.length * ENOUGH) throw new Error("The words didn't come back whole.");
  const preheader = trueLine(best.preheader, facts);
  const next = withWords(doc, fits, facts);
  return { doc: { ...next, settings: { ...next.settings, preheader } }, subject: trueLine(best.subject, facts), preheader, usage };
}
