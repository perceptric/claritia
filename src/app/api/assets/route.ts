import { isMember } from "@/lib/contacts/server";
import { MAX_ASSET_BYTES, sniffImage, stripImageMeta } from "@/lib/design/assets";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";
import { dbError } from "@/lib/errors";
import { pictureFile } from "@/lib/studio/site";

// Images for emails (docs/design-system.md Part 6). POST multipart { workspaceId, file } → { id, url,
// width, height }: the file is checked by its bytes (PNG, JPEG, GIF or WebP, up to 5 MB), photo metadata is taken
// out, and it's stored in the public "assets" bucket. In place of `file`, `url` (https) fetches a picture from the web first, for pictures
// pasted into the writer from Google Docs, Notion or Word (docs/transactional-newsletter-v4-plan.md K1). DELETE ?id= removes one from the list and its file (and the WebP copies photos on forms
// had until docs/diverse-forms-plan.md).

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_ASSET_BYTES + 100_000) return bad("Images can be up to 5 MB.", 413);
  const form = await request.formData().catch(() => null);
  const ws = form?.get("workspaceId");
  // Before anything is fetched for it.
  if (!(await isMember(auth, ws))) return bad("Workspace not found.", 404);
  const from = form?.get("url");
  const fetched = typeof from === "string" && from.startsWith("https://") && !form?.get("file") ? await pictureFile(from) : null;
  const file = fetched ? new Blob([new Uint8Array(fetched.bytes)], { type: fetched.type }) : form?.get("file");
  if (!(file instanceof Blob) || !file.size) return bad("Select an image.");
  if (file.size > MAX_ASSET_BYTES) return bad("Images can be up to 5 MB.", 413);
  const raw = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(raw);
  if (!kind) return bad("Use a PNG, JPEG, GIF or WebP image.");
  const bytes = stripImageMeta(raw);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const id = crypto.randomUUID();
  const path = `${ws}/${id}.${kind.ext}`;
  const up = await db.storage.from("assets").upload(path, bytes, { contentType: kind.type, cacheControl: "31536000", upsert: false });
  if (up.error) return bad("Try again in a moment.", 503);
  const url = db.storage.from("assets").getPublicUrl(path).data.publicUrl;
  const name = (file instanceof File ? file.name : "").replace(/[^\w .-]/g, "").slice(0, 200);
  const { data, error } = await db.rpc("design_asset_add", { p_ws: ws, p_user: auth.user.id, p_path: path, p_url: url, p_name: name, p_type: kind.type, p_width: kind.width, p_height: kind.height, p_bytes: bytes.length });
  if (error) {
    await db.storage.from("assets").remove([path]);
    // Our own limit ("Up to …") reads as it is; anything else is the plain line with a ref.
    return fail(dbError(error));
  }
  return Response.json({ id: data, url, width: kind.width, height: kind.height });
}

export async function DELETE(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return bad("Image not found.", 404);
  // Through the person's own client: the function checks membership.
  const { data: path, error } = await auth.sb.rpc("design_asset_delete", { p_id: id });
  if (error) return bad("Image not found.", 404);
  const db = serviceClient();
  if (db && typeof path === "string") await db.storage.from("assets").remove([path, ...[640, 1280, 1920].map((w) => path.replace(/\.[a-z]+$/, `-${w}.webp`))]);
  return Response.json({ ok: true });
}
