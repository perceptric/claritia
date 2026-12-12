// Pictures people upload for an avatar or a logo (booking page, newsletters).
import { UserError } from "@/lib/errors";

/** An image cropped to its middle square and drawn at `size` px, as a JPEG (a photo stays well under 100 KB). */
export async function squareJpeg(file: File, size: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UserError("This browser can't read the image.");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new UserError("This browser can't read the image."))), "image/jpeg", 0.85));
}
