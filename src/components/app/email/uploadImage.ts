"use client";

// Sends a picture to the workspace's library (/api/assets, which checks its bytes), for the image field and for pictures
// dropped or pasted on the canvas. A photo over the limit is made smaller first, so one straight from a phone works.

import type { Session } from "@supabase/supabase-js";
import { UserError } from "@/lib/errors";

export type Uploaded = { url: string; width: number; height: number };
export const IMAGE_TYPES = "image/png,image/jpeg,image/gif,image/webp";
/** The narrowest an image can be set to. */
export const MIN_IMAGE = 20;
const MAX_BYTES = 5 * 1024 * 1024;
/** Twice the widest email, for sharp screens. */
const MAX_SIDE = 1400;
const QUALITY = 0.86;

export const isImageFile = (f: File) => IMAGE_TYPES.split(",").includes(f.type);
/** The picture files in a drop or a paste. */
export const imageFiles = (dt: DataTransfer | null) => [...(dt?.files ?? [])].filter(isImageFile);

/** A big photo, drawn smaller. An animated GIF would lose its movement, so it stays as it is. */
async function smaller(f: File): Promise<File> {
  if (f.size <= MAX_BYTES || f.type === "image/gif") return f;
  const pic = await createImageBitmap(f).catch(() => null);
  if (!pic) return f;
  const k = Math.min(1, MAX_SIDE / pic.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(pic.width * k));
  canvas.height = Math.max(1, Math.round(pic.height * k));
  canvas.getContext("2d")?.drawImage(pic, 0, 0, canvas.width, canvas.height);
  pic.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, f.type, QUALITY));
  return blob && blob.size < f.size ? new File([blob], f.name, { type: blob.type }) : f;
}

export async function uploadImage(session: Session, workspaceId: string, file: File): Promise<Uploaded> {
  if (!isImageFile(file)) throw new UserError("Use a PNG, JPEG, GIF or WebP image.");
  const f = await smaller(file);
  if (f.size > MAX_BYTES) throw new UserError("Images can be up to 5 MB.");
  const body = new FormData();
  body.set("workspaceId", workspaceId);
  body.set("file", f);
  const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
  const data = (await res.json().catch(() => ({}))) as Partial<Uploaded> & { error?: string };
  if (!res.ok || !data.url) throw data.error ? new UserError(data.error) : new Error(`assets upload ${res.status}`);
  return { url: data.url, width: data.width ?? 0, height: data.height ?? 0 };
}
