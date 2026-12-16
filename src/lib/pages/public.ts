import "server-only";
import { cache } from "react";
import { dbError } from "../errors.ts";
import { serviceClient } from "../serviceClient.ts";
import { readDoc, type PageDoc } from "./blocks.ts";

// A Live landing page as the public sees it (landing_page_public, 197 and 213), for /l/<slug>, its plain copy and the
// workspace's link domain. Null for a missing or draft page; a database error throws (the error page shows a plain
// line, the server log keeps the database's words).

export type PublicPage = {
  id: string;
  name: string;
  slug: string;
  team: string;
  doc: PageDoc;
  forms: string[];
  booking: string | null;
  meetings: Record<string, string>;
  target: string;
  target_url: string | null;
};

export const loadPublicPage = cache(async (slug: string): Promise<PublicPage | null> => {
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.rpc("landing_page_public", { p_slug: slug.toLowerCase() });
  if (error) throw dbError(error);
  if (!data) return null;
  const p = data as Omit<PublicPage, "doc"> & { doc: unknown };
  return { ...p, doc: readDoc(p.doc), forms: (p.forms ?? []).map(String), meetings: p.meetings ?? {}, target: p.target ?? "claritia", target_url: p.target_url ?? null };
});
