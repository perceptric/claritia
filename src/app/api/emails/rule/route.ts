import { bodyOf } from "@/lib/body";
import { OutOfCredits } from "@/lib/ai/cache";
import { isMember } from "@/lib/contacts/server";
import { ruleFromWords } from "@/lib/emails/ruleFromWords";
import { checkRule, type Rule } from "@/lib/emails/segmentSql";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";

// Tia's box in a campaign's filter (docs/campaign-page-plan.md 2): POST { workspaceId, text, rule? } answers { rule }
// (null for everyone) or { error }. The workspace's names and ids (fields, tags, lists, segments, workflows, forms,
// sent emails, API events and topics, up to 200 of each) go to Claude with the sentence and the filter so far, through
// the step cache, so the same request replays without calling the model; the month's AI credits stop it as they stop
// the email chat. The answer is kept only when the whitelist takes it and every id in it is one of those listed.
// About $0.006 a sentence (docs/campaign-page-plan.md 6).

const TEXT_MAX = 500;
const DAY_CHARS = 10;
const NOT_FOUND = 404;
const SERVER = 500;
const NO_AI = 503;
const NO_CREDITS = 402;
const AI_FAILED = 502;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; text?: unknown; rule?: unknown; today?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", NOT_FOUND);
  const ws = b.workspaceId as string;
  const text = typeof b.text === "string" ? b.text.trim().slice(0, TEXT_MAX) : "";
  if (!text) return bad("Describe the recipients.");
  const checked = b.rule ? checkRule(b.rule) : null;
  const rule: Rule | null = checked && "rule" in checked ? checked.rule : null;
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", SERVER);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return bad("The AI isn't configured on the server (ANTHROPIC_API_KEY).", NO_AI);

  try {
    // The person's own day, so "this month" counts from their date; the server's when it's missing.
    const today = typeof b.today === "string" && b.today.length === DAY_CHARS ? b.today : new Date().toISOString().slice(0, DAY_CHARS);
    return Response.json(await ruleFromWords(db, ws, apiKey, { text, rule, today }));
  } catch (e) {
    if (e instanceof OutOfCredits) return bad(e.message, NO_CREDITS);
    return bad(publicMessage(e), AI_FAILED);
  }
}
