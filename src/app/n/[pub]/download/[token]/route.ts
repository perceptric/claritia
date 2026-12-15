import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { downloadGonePage, downloadPage } from "@/lib/newsletters/growPages";
import { seeOther, NO_STORE, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// A download link from a sale's email (docs/v4-ke.md, K15): 5 downloads within 7 days. The page has one Download
// button, so a mail scanner opening the link uses nothing; the press uses one and hands out a 60-second file link.

const TOKEN_MIN = 32;
const SIGNED_SECONDS = 60;
type Use = { file_path: string | null; file_name: string | null; url: string | null; name: string } | null;
const gone = () => new Response(downloadGonePage(), { status: NOT_FOUND, headers: NO_STORE });

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string; token: string }> }) {
  const { pub, token } = await params;
  const db = serviceClient();
  if (!db || token.length < TOKEN_MIN) return gone();
  const { data } = await db.from("download_links").select("uses_left, expires_at").eq("token", token).maybeSingle();
  const link = data as { uses_left: number; expires_at: string } | null;
  if (!link || link.uses_left <= 0 || Date.parse(link.expires_at) <= Date.now()) return gone();
  return new Response(downloadPage(linkBase(), pub, token, "Your download"), { headers: NO_STORE });
}

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  if (!db || token.length < TOKEN_MIN) return gone();
  const use = (await db.rpc("download_use", { p_token: token })).data as Use;
  if (!use) return gone();
  if (use.url) return seeOther(use.url);
  if (!use.file_path) return gone();
  const signed = await db.storage.from("products").createSignedUrl(use.file_path, SIGNED_SECONDS, { download: use.file_name ?? true });
  return signed.data?.signedUrl ? seeOther(signed.data.signedUrl) : gone();
}
