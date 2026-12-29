import { bodyOf } from "@/lib/body";
import { appBase } from "@/lib/billing";
import { isMember } from "@/lib/contacts/server";
import { isProvider, mailboxUrl } from "@/lib/mailbox/server";
import { tieTo } from "@/lib/sources/oauthTie";
import { requireUser } from "@/lib/serverAuth";

// Connect your own Gmail or Outlook to send from it (docs/integrations-plan.md, Next step 6): { workspaceId, provider }
// answers the sign-in link.

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; provider?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return Response.json({ error: "Workspace not found." }, { status: 404 });
  if (!isProvider(b.provider)) return Response.json({ error: "Select Gmail or Outlook." }, { status: 400 });
  const { tied, headers } = tieTo(request);
  const url = mailboxUrl(b.provider, `${appBase()}/api/mailbox/callback`, { ws: b.workspaceId as string, user: auth.user.id, tied });
  if (!url) return Response.json({ error: `${b.provider === "gmail" ? "Gmail" : "Outlook"} sign-in isn't available yet.` }, { status: 400 });
  return Response.json({ url }, { headers });
}
