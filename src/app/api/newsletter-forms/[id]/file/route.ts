import { sniffFile, cleanName } from "@/lib/forms/files";
import { FILE_MAX_BYTES } from "@/lib/newsletters/forms";
import { bad, fail } from "@/lib/http";
import { dbError } from "@/lib/errors";
import { roleIn, requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// The file a newsletter form hands out after joining (docs/v4-kd.md, Kit's incentive email). POST multipart { file }
// by a member: a PDF, a Word file or a picture, read from its bytes, up to 25 MB, kept in the private
// newsletter-files bucket. DELETE takes it off the form. Readers get it only through a signed 7-day address.

const SLACK_BYTES = 100_000;
const TOO_BIG = 413;
const NOT_FOUND = 404;
const SERVER = 500;
const BUSY = 503;
const KINDS = new Set(["pdf", "image", "office"]);

async function own(request: Request, id: string) {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", SERVER) };
  const { data } = await db.from("newsletter_forms").select("id, workspace_id, file_path").eq("id", id).is("archived_at", null).maybeSingle();
  const f = data as { id: string; workspace_id: string; file_path: string | null } | null;
  if (!f || !(await roleIn(auth, f.workspace_id))) return { denied: bad("Form not found.", NOT_FOUND) };
  return { db, f };
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return bad("Form not found.", NOT_FOUND);
  if (Number(request.headers.get("content-length") ?? 0) > FILE_MAX_BYTES + SLACK_BYTES) return bad("Files can be up to 25 MB.", TOO_BIG);
  const o = await own(request, id);
  if ("denied" in o) return o.denied;
  const body = await request.formData().catch(() => null);
  const file = body?.get("file");
  if (!(file instanceof Blob) || !file.size) return bad("Pick a file.");
  if (file.size > FILE_MAX_BYTES) return bad("Files can be up to 25 MB.", TOO_BIG);
  const name = cleanName(file instanceof File ? file.name : "file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffFile(bytes, name);
  if (!kind || !KINDS.has(kind.kind)) return bad("Use a PDF, a Word file or a picture.");
  const path = `${o.f.workspace_id}/${id}/${crypto.randomUUID()}-${name.split(" ").join("-")}`;
  const up = await o.db.storage.from("newsletter-files").upload(path, bytes, { contentType: kind.type, upsert: false });
  if (up.error) return bad("Try again in a moment.", BUSY);
  const { error } = await o.db.rpc("newsletter_form_file_set", { p_ws: o.f.workspace_id, p_id: id, p_path: path, p_name: name, p_size: bytes.length });
  if (error) {
    await o.db.storage.from("newsletter-files").remove([path]);
    return fail(dbError(error));
  }
  if (o.f.file_path) await o.db.storage.from("newsletter-files").remove([o.f.file_path]);
  return Response.json({ name, size: bytes.length });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return bad("Form not found.", NOT_FOUND);
  const o = await own(request, id);
  if ("denied" in o) return o.denied;
  const { error } = await o.db.rpc("newsletter_form_file_set", { p_ws: o.f.workspace_id, p_id: id, p_path: null, p_name: null, p_size: null });
  if (error) return fail(dbError(error));
  if (o.f.file_path) await o.db.storage.from("newsletter-files").remove([o.f.file_path]);
  return Response.json({ ok: true });
}
