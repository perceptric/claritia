import { parseReply } from "@/lib/email/replies";
import { checkSns, SUBSCRIBE_HOST, type SnsMessage } from "@/lib/email/sns";
import { serviceClient } from "@/lib/serviceClient";
import { dbError } from "@/lib/errors";
import { publicMessage } from "@/lib/http";

const MAX = 1_000_000;

// Replies to transactional emails, from Amazon SES through SNS (docs/transactional-build.md, "Replies"). Checked like
// SES's other events (/api/email/ses), against its own topic. Each reply goes once to the workspace's email.replied
// webhooks (tx_reply, 253); the SNS message id tells a repeat from a new one.
export async function POST(request: Request) {
  const topic = process.env.SES_REPLY_TOPIC_ARN?.trim();
  const domain = process.env.REPLY_DOMAIN?.trim();
  const db = serviceClient();
  if (!topic || !domain || !db) return Response.json({ error: "Not set up." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > MAX) return Response.json({ error: "Too large." }, { status: 413 });
  let m: SnsMessage;
  try {
    m = JSON.parse(raw) as SnsMessage;
  } catch {
    return Response.json({ error: "Not JSON." }, { status: 400 });
  }
  const bad = await checkSns(m, topic).catch((e: Error) => `Couldn't check the signature: ${e.message}`);
  if (bad) return Response.json({ error: bad }, { status: 403 });
  if (m.Type === "SubscriptionConfirmation") {
    if (!m.SubscribeURL || !SUBSCRIBE_HOST.test(m.SubscribeURL)) return Response.json({ error: "Bad subscribe address." }, { status: 400 });
    const res = await fetch(m.SubscribeURL, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    return res?.ok ? Response.json({ ok: true }) : Response.json({ error: "Couldn't confirm." }, { status: 502 });
  }
  if (m.Type !== "Notification") return Response.json({ ok: true });
  const r = await parseReply(m, domain);
  if (!r) return Response.json({ ok: true, ignored: true });
  const done = await Promise.all(r.sends.map((id) => db.rpc("tx_reply", { p_message: id, p_ref: m.MessageId, p_reply: r.reply })));
  const failed = done.find((d) => d.error);
  // A 500, so SNS sends it again.
  if (failed?.error) return Response.json({ error: publicMessage(dbError(failed.error)) }, { status: 500 });
  return Response.json({ ok: true, told: done.reduce((n, d) => n + Number(d.data ?? 0), 0) });
}
