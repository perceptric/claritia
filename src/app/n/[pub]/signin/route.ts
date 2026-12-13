import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { cleanEmail } from "@/lib/email/address";
import { allowed, clientIp } from "@/lib/forms/server";
import { esc } from "@/lib/newsletters/archive";
import { signinEmail } from "@/lib/newsletters/confirm";
import { signinPage } from "@/lib/newsletters/postPage";
import { newReaderToken, readerCookie, safeNext } from "@/lib/newsletters/reader";
import { notice, pageWho, readForm, seeOther, withNote, NO_STORE, NOT_FOUND, TOO_MANY, type SignupInfo } from "@/lib/newsletters/readerRoutes";

// Signing in to a newsletter's pages (docs/newsletter-v3-plan.md, Public pages): the reader types their address and
// gets a one-time link. The page says "Check your inbox" whoever typed what, so it never tells who subscribes.
// Opening the link changes nothing (mail filters open every link): its page has a Sign in button, and only the POST
// uses the link and starts the session.

const PER_IP = 5;
// A link token as newReaderToken makes it: 43 base64url characters. https://regex101.com/?regex=%5E%5BA-Za-z0-9_-%5D%7B43%7D%24&testString=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ
const LINK = /^[A-Za-z0-9_-]{43}$/;

async function info(slug: string) {
  const db = serviceClient();
  const i = db ? ((await db.rpc("newsletter_signup_info", { p_slug: slug })).data as SignupInfo | null) : null;
  return db && i ? { db, i } : null;
}

const asPub = (i: SignupInfo) => ({ slug: i.slug, name: i.name, description: null, logo_url: i.logo_url });

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await info(pub);
  if (!found) return notice(NOT_FOUND, "Not found", "This newsletter isn't here.");
  const base = linkBase();
  const q = new URL(request.url).searchParams;
  const next = safeNext(found.i.slug, q.get("next"));
  const t = q.get("t") ?? "";
  if (LINK.test(t)) {
    const form = `<form method="post" action="${esc(`${base}/n/${found.i.slug}/signin`)}"><input type="hidden" name="t" value="${esc(t)}"><button type="submit">Sign in</button></form>`;
    return notice(200, `Sign in to ${found.i.name}`, "Click below to sign in.", form, pageWho(base, found.i));
  }
  return new Response(signinPage(base, asPub(found.i), next), { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await info(pub);
  if (!found) return notice(NOT_FOUND, "Not found", "This newsletter isn't here.");
  const { db, i } = found;
  const base = linkBase();
  const form = await readForm(request);

  const t = form.get("t") ?? "";
  if (t) {
    const session = newReaderToken();
    const { data } = LINK.test(t) ? await db.rpc("reader_link_use", { p_token: t, p_session: session }) : { data: null };
    const used = data as { slug: string; next: string | null } | null;
    if (!used || used.slug !== i.slug) return notice(NOT_FOUND, "This link isn't valid", "Ask for a new one.", `<a class="btn" href="${esc(`${base}/n/${i.slug}/signin`)}">Sign in</a>`, pageWho(base, i));
    return seeOther(`${base}${withNote(safeNext(i.slug, used.next), "in")}`, [readerCookie(i.slug, session)]);
  }

  const inbox = () => new Response(signinPage(base, asPub(i), "", "Check your inbox. If that address gets this newsletter, a sign-in link is on its way."), { headers: NO_STORE });
  if (!allowed(`nl-in:${clientIp(request)}`, PER_IP)) return notice(TOO_MANY, "Try again in a minute", "Too many tries at once.", "", pageWho(base, i));
  if (form.get("website")) return inbox();
  const email = cleanEmail((form.get("email") ?? "").trim().toLowerCase());
  if ("rejected" in email) return inbox();
  const token = newReaderToken();
  const { data } = await db.rpc("reader_link_make", { p_slug: i.slug, p_email_clean: email.clean, p_token: token, p_next: safeNext(i.slug, form.get("next")) });
  const made = data as { contact_id: string; workspace_id: string; name: string } | null;
  if (made) {
    const mail = signinEmail(made.name, `${base}/n/${i.slug}/signin?t=${token}`, i.logo_url);
    const eid = await db.rpc("email_create", { p_ws: made.workspace_id, p_user: null, p_values: { kind: "one_to_one", name: `Sign in: ${made.name}`.slice(0, 200), subject: mail.subject, preheader: "", html: mail.html, text: mail.text, links: [], marketing: false } });
    if (!eid.error && eid.data) await db.rpc("email_queue", { p_email: eid.data, p_contacts: [made.contact_id] });
  }
  return inbox();
}
