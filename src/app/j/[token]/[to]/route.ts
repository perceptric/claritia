import { serviceClient } from "@/lib/serviceClient";
import { linkBase, SHARE_JOIN } from "@/lib/email/render";
import { messageFor } from "@/lib/newsletters/emailLinks";
import { hexTopic } from "@/lib/newsletters/growth";
import { recJoinPage, type JoinTo } from "@/lib/newsletters/growPages";
import { notice, seeOther, sendConfirm, NO_STORE, NOT_FOUND, type SignupInfo, type SubscribeAnswer } from "@/lib/newsletters/readerRoutes";

// Join from a Recommendations block (docs/v4-ke.md, K13). In an email the link is signed with the message, so the
// page knows who joins: it shows one Join button, and the press subscribes them (mail scanners open every link, so
// the link alone joins nobody). On the web copy of a post (/j/web/<newsletter>) it opens that newsletter's page.

const WEB = "web";
const OK = 200;
const missing = () => notice(NOT_FOUND, "Not found", "This newsletter isn't here.");

async function target(to: string) {
  const db = serviceClient();
  const topic = hexTopic(to);
  if (!db || !topic) return null;
  const { data } = await db.from("publications").select("slug, logo_url, description, archive_on, recommendable, topics(name)").eq("topic_id", topic).maybeSingle();
  const p = data as { slug: string; logo_url: string | null; description: string | null; archive_on: boolean; recommendable: boolean; topics: { name: string } | null } | null;
  return p?.archive_on && p.recommendable ? { db, topic, to: { slug: p.slug, logo_url: p.logo_url, description: p.description, name: p.topics?.name ?? p.slug } satisfies JoinTo } : null;
}

const signed = (token: string) => {
  const t = messageFor(token, "share");
  return t && t.link === SHARE_JOIN ? t : null;
};

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; to: string }> }) {
  const { token, to } = await params;
  const found = await target(to);
  if (!found) return missing();
  const base = linkBase();
  if (token === WEB || !signed(token)) return seeOther(`${base}/n/${found.to.slug}`);
  return new Response(recJoinPage(base, found.to, `${base}/j/${token}/${to}`), { headers: NO_STORE });
}

export async function POST(_request: Request, { params }: { params: Promise<{ token: string; to: string }> }) {
  const { token, to } = await params;
  const t = signed(token);
  const found = await target(to);
  if (!t || !found) return missing();
  const { db, topic } = found;
  const base = linkBase();
  const r = (await db.rpc("newsletter_recjoin", { p_message: t.message, p_to: topic })).data as (SubscribeAnswer & { to_slug: string; to_name: string; logo_url: string | null }) | null;
  if (!r) return seeOther(`${base}/n/${found.to.slug}`);
  const words = (await db.rpc("newsletter_signup_info", { p_slug: r.to_slug })).data as SignupInfo | null;
  if (words) await sendConfirm(db, base, r, words);
  const who = { name: r.to_name, logo_url: r.logo_url, home: `${base}/n/${r.to_slug}` };
  return r.status === "pending" ? notice(OK, "Check your inbox", `Click the link we sent to confirm ${r.to_name}.`, "", who) : notice(OK, "You're subscribed", `You'll get ${r.to_name} by email.`, "", who);
}
