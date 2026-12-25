// The photos on the complete workflows, from the ones the website already serves (src/lib/design/email/photos.ts).

import { EMAIL_PHOTOS, emailPhotoUrl } from "../../design/email/photos.ts";
import { GALLERY_PHOTOS, galleryPhotoUrl } from "../../design/email/gallery/photos.ts";
import type { Pic } from "../../design/email/gallery/kit.ts";

/** One of Tia's photos, by its id there. */
export function sitePhoto(id: string): Pic {
  const p = EMAIL_PHOTOS[id];
  if (!p) throw new Error(`No photo ${id}`);
  return { src: emailPhotoUrl(p), alt: p.alt };
}

/** Its address, wide. */
export const photoSrc = (p: Pic): string => (typeof p === "string" ? galleryPhotoUrl(p, "wide") : p.src);
export const photoAlt = (p: Pic): string => (typeof p === "string" ? GALLERY_PHOTOS[p].alt : p.alt);

/** The same photo cut tall, to stand beside words. These are served by the app (public/email/photos). */
const TALL_BASE = "https://app.tryclaritia.com/email/photos/";
export function tallPhoto(id: string): Pic {
  const p = EMAIL_PHOTOS[id];
  if (!p) throw new Error(`No photo ${id}`);
  return { src: `${TALL_BASE}${id}.jpg`, alt: p.alt };
}
