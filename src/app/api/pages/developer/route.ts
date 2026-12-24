import { alertsFrom } from "@/lib/alertSender";
import { appBase } from "@/lib/billing";
import { linkTarget } from "@/lib/domains/check";
import { systemSend } from "@/lib/email/senders";
import { dbError } from "@/lib/errors";
import { allowed } from "@/lib/forms/server";
import { fail } from "@/lib/http";
import { devAddress, developerEmail, PLACEHOLDER_SLUG, readPlatform, readTopic } from "@/lib/pages/developerEmail";
import { typedHost } from "@/lib/pages/registrar";
import { bodyOf, workspaceContext } from "@/lib/pages/siteServer";
import { isUuid } from "@/lib/uuid";

// Landing pages › Publishing › Send instructions to your developer (docs/landing-sites-plan.md section 9). Any member.
//   POST { workspaceId, email, topic: "site" | "domain", platform?, pageId?, hostname? }  → { ok: true }
// "site" sends the path code for Cloudflare, Vercel, Netlify and Next.js and the embed code, for the page asked for
// (else the newest live page, else the newest page); "domain" sends the one DNS record for `hostname`. The email goes
// through the app's own sender (systemSend), and the request is kept in audit_log ('pages.developer_instructions').
// Errors are { error } with a 4xx, or 503 when the email didn't go.

/** Emails one member may send in a minute. */
const SENDS_A_MINUTE = 3;
const TOO_MANY = 429;
const BAD = 400;
const NOT_SENT = 503;
const AUDIT_ACTION = "pages.developer_instructions";

type Db = Extract<Awaited<ReturnType<typeof workspaceContext>>, { db: unknown }>["db"];

/** The page the code is for: the one asked for, else the newest live one, else the newest. */
async function pageSlug(db: Db, ws: string, pageId: unknown): Promise<string> {
  const base = () => db.from("landing_pages").select("slug").eq("workspace_id", ws);
  const asked = typeof pageId === "string" && isUuid(pageId) ? await base().eq("id", pageId).maybeSingle() : null;
  if (asked?.error) throw dbError(asked.error);
  if (asked?.data) return (asked.data as { slug: string }).slug;
  const live = await base().eq("status", "live").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (live.error) throw dbError(live.error);
  if (live.data) return (live.data as { slug: string }).slug;
  const any = await base().order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (any.error) throw dbError(any.error);
  return (any.data as { slug: string } | null)?.slug ?? PLACEHOLDER_SLUG;
}

export async function POST(request: Request) {
  const b = await bodyOf<{ workspaceId: unknown; email: unknown; topic: unknown; platform: unknown; pageId: unknown; hostname: unknown }>(request);
  try {
    const c = await workspaceContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    const to = devAddress(b.email);
    if (!to) return Response.json({ error: "Enter a valid email." }, { status: BAD });
    const topic = readTopic(b.topic);
    const hostname = typedHost(typeof b.hostname === "string" ? b.hostname : "");
    if (topic === "domain" && !hostname) return Response.json({ error: "Enter a domain, such as go.acme.com." }, { status: BAD });
    if (!allowed(`pages-developer:${c.auth.user.id}`, SENDS_A_MINUTE)) return Response.json({ error: "Too many attempts. Wait a minute." }, { status: TOO_MANY });

    const ws = await c.db.from("workspaces").select("name").eq("id", c.ws).maybeSingle();
    if (ws.error) throw dbError(ws.error);
    const team = (ws.data as { name: string | null } | null)?.name?.trim() || "Your team";
    const from = c.auth.user.email ?? "A team member";
    const platform = readPlatform(b.platform);
    const slug = topic === "site" ? await pageSlug(c.db, c.ws, b.pageId) : PLACEHOLDER_SLUG;
    const mail = developerEmail({ topic, team, from, origin: appBase(), slug, platform, ...(topic === "domain" ? { domain: { hostname, target: linkTarget() } } : {}) });

    const err = await systemSend({ from: alertsFrom(), to: [to], subject: mail.subject, html: mail.html, text: mail.text });
    if (err) {
      console.error("[pages/developer] email not sent:", err);
      return Response.json({ error: "The email couldn't be sent. Try again in a moment." }, { status: NOT_SENT });
    }
    // Kept so the team can be told when it's live; a failure here doesn't undo the email.
    const saved = await c.db.from("audit_log").insert({ workspace_id: c.ws, actor: c.auth.user.id, action: AUDIT_ACTION, target: to, data: { topic, platform, slug, hostname: hostname || null, asked_by: c.auth.user.email ?? null } });
    if (saved.error) console.error("[pages/developer] not recorded:", saved.error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
