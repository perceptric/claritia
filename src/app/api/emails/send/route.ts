import { bodyOf } from "@/lib/body";
import { readEmailDoc } from "@/lib/design/email/doc";
import { buildForSend } from "@/lib/emails/server";
import { notReady, sendReady } from "@/lib/email/ready";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";
import { knownSendError } from "@/lib/emails/sendErrors";

// Send or schedule a campaign draft (docs/email-studio-plan.md Part 5): POST { workspaceId, emailId, lists, everyone,
// topicId, sendAt, fromName, fromEmail, replyTo, spreadHours, smart }. The From address must be on one of the workspace's
// verified domains (156); spreadHours is Gradual Send and smart is Intelligent Send (159). The draft's blocks are made into HTML here (the same draft styles the builder showed), sending is
// checked ready, and email_campaign_send (151) freezes the audience and queues it in one transaction. A repeat of the
// same send answers what the first queued. ab is an A/B test (176, docs/optimize-plan.md O3): { share, waitHours, by,
// versions: [{ subject, preheader, sourceEmailId }] }, versions B to D; a version with sourceEmailId uses that email from
// the same group as its content, the others use this email's. setup: true (the campaign page, 211) takes who gets it,
// the topic, Important email and the team's copies from the draft's saved settings (emails.setup) in place of lists,
// everyone and topicId.

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; emailId?: unknown; lists?: unknown; everyone?: unknown; topicId?: unknown; sendAt?: unknown; fromName?: unknown; fromEmail?: unknown; replyTo?: unknown; spreadHours?: unknown; smart?: unknown; ab?: unknown; setup?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  const id = typeof b.emailId === "string" && isUuid(b.emailId) ? b.emailId : null;
  if (!ws || !id) return bad("Email not found.", 404);
  const role = await roleIn(auth, ws);
  if (!role) return bad("Workspace not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const lists = (Array.isArray(b.lists) ? b.lists : []).filter((x): x is string => typeof x === "string" && isUuid(x)).slice(0, 50);
  const everyone = b.everyone === true;
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  const at = typeof b.sendAt === "string" && !Number.isNaN(Date.parse(b.sendAt)) ? new Date(b.sendAt).toISOString() : null;
  if (at && Date.parse(at) < Date.now() - 60_000) return bad("Select a future time.");
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const spread = typeof b.spreadHours === "number" && Number.isInteger(b.spreadHours) && b.spreadHours >= 1 && b.spreadHours <= 72 ? b.spreadHours : null;
  const sender = { from_name: text(b.fromName, 80), from_email: text(b.fromEmail, 254), reply_to: text(b.replyTo, 254), spread_hours: spread, smart: b.smart === true };

  const [row, ready] = await Promise.all([db.from("emails").select("id, subject, doc, status, group_id, setup").eq("id", id).eq("workspace_id", ws).eq("kind", "broadcast").maybeSingle(), sendReady(db, ws, sender.from_email)]);
  if (row.error) return fail(row.error, 500);
  if (!row.data) return bad("Email not found.", 404);
  const no = notReady(ready);
  if (no) return no;
  const doc = readEmailDoc(row.data.doc ?? {}, { allowHtml: true });
  const mail = await buildForSend(db, ws, doc, { subject: row.data.subject ?? "" });
  if ("error" in mail) return bad(mail.error);
  const test = await abVersions(db, ws, row.data.group_id ?? null, b.ab, mail);
  if ("error" in test) return bad(test.error);
  const who = b.setup === true ? fromSetup(row.data.setup) : { lists, everyone, topic_id: topic };
  const { data, error } = await db.rpc("email_campaign_send", {
    p_ws: ws,
    p_user: auth.user.id,
    p_email: id,
    p_values: { subject: row.data.subject, preheader: mail.preheader, html: mail.html, text: mail.text, links: mail.links, ...who, send_at: at, ...sender, ab: test.ab },
  });
  if (error) {
    const known = knownSendError(error.message);
    return known ? bad(known) : fail(error, 500);
  }
  return Response.json(data);
}

/** Who gets it, from the draft's saved settings: the rule (null is everyone), the topic, Important email, the copies. */
function fromSetup(raw: unknown) {
  const s = (raw && typeof raw === "object" ? raw : {}) as { rule?: unknown; topic_id?: unknown; important?: unknown; cc?: unknown };
  const rule = s.rule && typeof s.rule === "object" ? s.rule : null;
  const topic = typeof s.topic_id === "string" && isUuid(s.topic_id) ? s.topic_id : null;
  const cc = (Array.isArray(s.cc) ? s.cc : []).filter((x): x is string => typeof x === "string" && isUuid(x));
  return { rule, topic_id: topic, important: s.important === true, cc };
}

type Built = { html: string; text: string; links: string[]; preheader: string };
type Db = NonNullable<ReturnType<typeof serviceClient>>;
const AB_WAITS = [1, 2, 4, 8, 12, 24, 48];
const AB_MAX_VERSIONS = 3;
const SUBJECT_MAX = 300;
const SHARE_MIN = 10;
const SHARE_MAX = 50;

/** The test as email_campaign_send takes it, each version built; null when there's no test. */
async function abVersions(db: Db, ws: string, group: string | null, raw: unknown, built: Built): Promise<{ ab: object | null } | { error: string }> {
  if (!raw || typeof raw !== "object") return { ab: null };
  const r = raw as { share?: unknown; waitHours?: unknown; by?: unknown; versions?: unknown };
  const given = (Array.isArray(r.versions) ? r.versions : []).slice(0, AB_MAX_VERSIONS + 1) as { subject?: unknown; preheader?: unknown; sourceEmailId?: unknown }[];
  const versions = await Promise.all(
    given.map(async (v) => {
      const subject = typeof v.subject === "string" ? v.subject.trim().slice(0, SUBJECT_MAX) : "";
      const own = typeof v.preheader === "string" ? v.preheader.trim().slice(0, SUBJECT_MAX) : "";
      const source = typeof v.sourceEmailId === "string" && isUuid(v.sourceEmailId) ? v.sourceEmailId : null;
      if (!source) return { subject, preheader: own || built.preheader, html: built.html, text: built.text, links: built.links };
      // Another email from the same group on the canvas, built the way this one was.
      const other = await db.from("emails").select("id, doc, group_id").eq("id", source).eq("workspace_id", ws).eq("kind", "broadcast").maybeSingle();
      if (other.error || !other.data || (group && other.data.group_id !== group)) return { error: "Email not found." };
      const made = await buildForSend(db, ws, readEmailDoc(other.data.doc ?? {}, { allowHtml: true }), { subject });
      if ("error" in made) return { error: made.error };
      return { subject, preheader: own || made.preheader, html: made.html, text: made.text, links: made.links, source_email: source };
    }),
  );
  const failed = versions.find((v): v is { error: string } => "error" in v);
  if (failed) return failed;
  const share = typeof r.share === "number" && Number.isInteger(r.share) && r.share >= SHARE_MIN && r.share <= SHARE_MAX ? r.share : null;
  const wait = typeof r.waitHours === "number" && AB_WAITS.includes(r.waitHours) ? r.waitHours : null;
  const by = r.by === "opens" ? "opens" : "clicks";
  return { ab: { share, wait_hours: wait, by, versions } };
}
