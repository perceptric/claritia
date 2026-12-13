import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { esc, notePage, PAGE_HEADERS } from "@/lib/newsletters/archive";
import { confirmPath, homePath } from "@/lib/newsletters/paths";
import { makeJoined, newReaderToken, readerCookie } from "@/lib/newsletters/reader";
import { seeOther } from "@/lib/newsletters/readerRoutes";

// Double opt-in's confirm link (docs/newsletter-plan.md N3). Opening it changes nothing, because mail filters open
// every link: the page has a Confirm button, and only its POST subscribes the person.

// A token: 40 lowercase hex characters, "3f2a…" (40 long), never "../x".
const TOKEN = /^[0-9a-f]{40}$/;
const headers = { ...PAGE_HEADERS, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const gone = () => new Response(notePage("This link isn't valid", "Sign up again to get a new link."), { status: 404, headers });
type Pending = { slug: string; name: string; logo_url: string | null; archive_on: boolean; confirmed: boolean; expired: boolean; ok?: boolean; contact_id?: string; topic_id?: string };
const who = (p: Pending) => ({ name: p.name, logo_url: p.logo_url, home: p.archive_on ? `${linkBase()}${homePath(p.slug)}` : null });

const done = (p: Pending) => {
  const more = p.archive_on ? `<a class="btn" href="${esc(`${linkBase()}${homePath(p.slug)}`)}">Read past issues</a>` : "";
  return new Response(notePage("You're subscribed", `You'll get ${p.name} by email.`, more, who(p)), { headers });
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  if (!TOKEN.test(token) || !db) return gone();
  const { data } = await db.rpc("newsletter_pending_read", { p_token: token });
  const p = data as Pending | null;
  if (!p || p.expired) return gone();
  if (p.confirmed) return done(p);
  const form = `<form method="post" action="${esc(confirmPath(token))}"><button type="submit">Confirm</button></form>`;
  return new Response(notePage("Confirm your subscription", `Get ${p.name} by email.`, form, who(p)), { headers });
}

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  if (!TOKEN.test(token) || !db) return gone();
  const { data, error } = await db.rpc("newsletter_confirm", { p_token: token });
  const p = data as Pending | null;
  if (error) return new Response(notePage("Something went wrong", "Try again in a minute."), { status: 500, headers });
  if (!p?.ok) return gone();
  // The link came to their inbox, so it proves the address: they're signed in to the newsletter's pages, and the page
  // after signup offers what it recommends.
  if (!p.contact_id || !p.topic_id) return done(p);
  const session = newReaderToken();
  const started = await db.rpc("reader_session_start", { p_topic: p.topic_id, p_contact: p.contact_id, p_token: session });
  const j = makeJoined({ topic: p.topic_id, contact: p.contact_id, pending: false });
  return seeOther(`${linkBase()}/n/${p.slug}/joined?j=${j}`, started.error ? [] : [readerCookie(p.slug, session)]);
}
