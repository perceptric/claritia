import { serviceClient } from "@/lib/serviceClient";
import { readDownload } from "@/lib/newsletters/formSign";
import { notice, NOT_FOUND, SEE_OTHER } from "@/lib/newsletters/readerRoutes";

// A form's download (docs/v4-kd.md, Kit's incentive email): /n/<slug>/download?t=<token>. The token names the reader
// and the form and lasts 7 days; the reader must still be subscribed. It sends them on to a storage link that works
// for 5 minutes, so the file itself never has a lasting public address.

const LINK_SECONDS = 300;

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const gone = () => notice(NOT_FOUND, "This link has expired", "Join again to get a new one.");
  const d = readDownload(new URL(request.url).searchParams.get("t"));
  const db = serviceClient();
  if (!d || !db) return gone();
  const { data: p } = await db.from("publications").select("topic_id").eq("slug", pub).maybeSingle();
  if (!p || (p as { topic_id: string }).topic_id !== d.topic) return gone();
  const { data } = await db.rpc("newsletter_form_download", { p_topic: d.topic, p_contact: d.contact, p_form: d.form });
  const file = data as { file_path: string; file_name: string } | null;
  if (!file) return gone();
  const signed = await db.storage.from("newsletter-files").createSignedUrl(file.file_path, LINK_SECONDS, { download: file.file_name });
  if (signed.error || !signed.data?.signedUrl) return notice(NOT_FOUND, "Try again in a minute", "The file couldn't be reached.");
  return new Response(null, { status: SEE_OTHER, headers: { Location: signed.data.signedUrl, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
