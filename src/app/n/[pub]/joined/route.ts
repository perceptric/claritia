import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { joinedPage, type Recommended } from "@/lib/newsletters/postPage";
import { readJoined, type Joined } from "@/lib/newsletters/reader";
import { makeDownload } from "@/lib/newsletters/formSign";
import { notice, readForm, seeOther, sendConfirm, NO_STORE, NOT_FOUND, type SignupInfo, type SubscribeAnswer } from "@/lib/newsletters/readerRoutes";

// The page right after a signup (docs/newsletter-v3-plan.md): the newsletters this one recommends, each ticked, and
// then its one question. The address carries a signed token good for an hour, so nobody is signed in: typing an
// address proves nothing. A recommended newsletter with double opt-in sends its own confirm email.

const MAX_RECS = 10;
type Pub = { topic_id: string; slug: string; description: string | null; logo_url: string | null; signup_question: { q: string; options: string[] } | null; topics: { name: string } | null };
type Contact = { email: string; email_clean: string; email_class: string | null; first_name: string | null };

async function load(slug: string, token: string | null) {
  const db = serviceClient();
  const j = readJoined(token ?? "");
  if (!db || !j) return null;
  const { data } = await db.from("publications").select("topic_id, slug, description, logo_url, signup_question, topics(name)").eq("slug", slug).maybeSingle();
  const p = data as Pub | null;
  if (!p || p.topic_id !== j.topic) return null;
  const c = (await db.from("contacts").select("email, email_clean, email_class, first_name").eq("id", j.contact).maybeSingle()).data as Contact | null;
  return c ? { db, j, p, c } : null;
}

const recommended = async (db: SupabaseClient, slug: string, c: Contact) => ((await db.rpc("newsletter_recommended", { p_slug: slug, p_email_clean: c.email_clean })).data as Recommended[] | null) ?? [];

async function answered(db: SupabaseClient, j: Joined): Promise<boolean> {
  const { data } = await db.from("newsletter_answers").select("answer").eq("topic_id", j.topic).eq("contact_id", j.contact).maybeSingle();
  return !!data;
}

const gone = () => notice(NOT_FOUND, "This page has expired", "You're all set.");

// The download from the form they joined through (v4 K11), once they're subscribed (confirmed).
async function downloadLink(db: SupabaseClient, base: string, slug: string, j: Joined): Promise<string | undefined> {
  if (j.pending) return undefined;
  const { data } = await db.rpc("newsletter_form_download", { p_topic: j.topic, p_contact: j.contact });
  const f = data as { form_id: string } | null;
  return f ? `${base}/n/${slug}/download?t=${encodeURIComponent(makeDownload({ form: f.form_id, topic: j.topic, contact: j.contact }))}` : undefined;
}

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const q = new URL(request.url).searchParams;
  const found = await load(pub, q.get("j"));
  if (!found) return gone();
  const { db, j, p, c } = found;
  const recs = q.get("r") === "1" ? [] : await recommended(db, p.slug, c);
  const page = joinedPage(linkBase(), { slug: p.slug, name: p.topics?.name ?? "", description: p.description, logo_url: p.logo_url, signup_question: p.signup_question }, {
    token: q.get("j")!,
    pending: j.pending,
    recs: recs.slice(0, MAX_RECS),
    answered: await answered(db, j),
    download: await downloadLink(db, linkBase(), p.slug, j),
  });
  return new Response(page, { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const form = await readForm(request);
  const token = form.get("j");
  const found = await load(pub, token);
  if (!found) return gone();
  const { db, j, p, c } = found;
  const base = linkBase();
  const back = `${base}/n/${p.slug}/joined?j=${encodeURIComponent(token!)}&r=1`;

  const answer = (form.get("answer") ?? "").trim();
  if (answer) {
    if (p.signup_question?.options.includes(answer)) {
      const { data: ws } = await db.from("topics").select("workspace_id").eq("id", j.topic).maybeSingle();
      const workspace = (ws as { workspace_id: string } | null)?.workspace_id;
      if (workspace) await db.from("newsletter_answers").upsert({ topic_id: j.topic, contact_id: j.contact, workspace_id: workspace, answer, at: new Date().toISOString() });
    }
    return seeOther(back);
  }

  // Only newsletters this one recommends now, as the page offered them.
  const picked = new Set(form.getAll("rec"));
  const recs = (await recommended(db, p.slug, c)).filter((r) => picked.has(r.topic_id)).slice(0, MAX_RECS);
  await Promise.all(
    recs.map(async (r) => {
      const { data, error } = await db.rpc("newsletter_subscribe", {
        p_slug: r.slug,
        p_email: { email: c.email, email_clean: c.email_clean, email_class: c.email_class, first_name: c.first_name },
        p_source: "recommendation",
        p_from: { via_topic: j.topic },
      });
      if (error || !data) return;
      const info = (await db.rpc("newsletter_signup_info", { p_slug: r.slug })).data as (SignupInfo & { confirm_subject: string | null }) | null;
      if (info) await sendConfirm(db, base, data as SubscribeAnswer, info);
    }),
  );
  return seeOther(back);
}
