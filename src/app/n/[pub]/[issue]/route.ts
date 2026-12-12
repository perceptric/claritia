import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { issuePage, issueUrl, notePage, PAGE_HEADERS, type PublicIssue, type PublicPub } from "@/lib/newsletters/archive";
import { issueKey } from "@/lib/newsletters/paths";

// One sent issue as a web page (docs/newsletter-plan.md N2). A draft, a hidden issue or a newsletter with its archive
// off is a 404. An old address (the subject changed) moves to the current one.

const CACHE = "public, max-age=0, must-revalidate";
const notFound = () => new Response(notePage("Not found", "This issue isn't here."), { status: 404, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ pub: string; issue: string }> }) {
  const { pub, issue } = await params;
  const key = issueKey(issue);
  const db = serviceClient();
  if (!key || !db) return notFound();
  const { data } = await db.rpc("newsletter_issue_public", { p_slug: pub, p_issue: key });
  const found = data as { publication: PublicPub; issue: PublicIssue } | null;
  if (!found) return notFound();
  const base = linkBase();
  const url = issueUrl(base, found.publication.slug, found.issue.subject, found.issue.id);
  if (new URL(url).pathname !== new URL(request.url).pathname) return Response.redirect(url, 301);
  const robots: Record<string, string> = found.publication.noindex ? { "X-Robots-Tag": "noindex" } : {};
  return new Response(issuePage(base, found.publication, found.issue), { headers: { ...PAGE_HEADERS, ...robots, "Cache-Control": CACHE } });
}
