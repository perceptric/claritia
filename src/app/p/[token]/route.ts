import { readToken } from "@/lib/email/track";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { notePage, PAGE_HEADERS } from "@/lib/newsletters/archive";
import { preferencesPage, preferencesSaved, type Preferences } from "@/lib/newsletters/preferences";
import { preferencesPath } from "@/lib/newsletters/paths";

// The preference page (docs/newsletter-v2-plan.md W2.3, 184), from "Manage what you get" under a newsletter issue
// and from the unsubscribe page. The token is the message's signed unsubscribe token.
//   GET shows the page and changes nothing: mail filters open every link.
//   POST saves: the switches that are on, or "all" to unsubscribe from everything.

const headers = { ...PAGE_HEADERS, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const MAX_TOPICS = 60;
const gone = () => new Response(notePage("This link isn't valid", "Use the link in the most recent email."), { status: 404, headers });

function messageOf(token: string): string | null {
  try {
    const t = readToken(token);
    return t?.kind === "unsub" ? t.message : null;
  } catch {
    return null;
  }
}

async function load(token: string) {
  const message = messageOf(token);
  const db = serviceClient();
  if (!message || !db) return null;
  const { data } = await db.rpc("preferences_read", { p_message: message });
  return data ? { db, message, prefs: data as Preferences } : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await load(token);
  if (!found) return gone();
  return new Response(preferencesPage(found.prefs, preferencesPath(token)), { headers });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await load(token);
  if (!found) return gone();
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const all = form.get("all") === "1";
  const listed = new Set(found.prefs.newsletters.map((n) => n.id));
  const on = form
    .getAll("on")
    .filter((id) => isUuid(id) && listed.has(id))
    .slice(0, MAX_TOPICS);
  const { error } = await found.db.rpc("preferences_save", { p_message: found.message, p_on: on, p_all: all });
  if (error) return new Response(notePage("Something went wrong", "Try again in a minute."), { status: 500, headers });
  const after = await load(token);
  return new Response(preferencesSaved(after?.prefs ?? found.prefs, all, preferencesPath(token)), { headers });
}
