import type { SupabaseClient } from "@supabase/supabase-js";
import { appBase } from "../billing.ts";
import type { Form } from "./schema.ts";
import { siteAllowed } from "./notify.ts";

// Where the "Save and finish later" email's link goes. The page comes from the visitor's browser and the email goes to
// whatever address was typed, so an address we don't know would put anyone's link in the team's own email. Only a page
// on one of the team's own sites is kept; for any other, the link opens the form's own page, with the same answers.

const MAX_PAGE = 1000;

/** The team's own sites: the form's list, else where it sends from, its links, its Identity sites and its brands. */
async function sitesOf(db: SupabaseClient, ws: string, form: Form): Promise<string[]> {
  if (form.spam.sites?.length) return form.spam.sites;
  const [sending, links, visits, kits, stores] = await Promise.all([
    db.from("sending_domains").select("domain").eq("workspace_id", ws).not("verified_at", "is", null),
    db.from("link_domains").select("hostname").eq("workspace_id", ws).eq("status", "active"),
    db.from("visitor_sites").select("domain").eq("workspace_id", ws),
    db.from("brand_kits").select("source_url").eq("workspace_id", ws),
    db.from("site_connections").select("site").eq("workspace_id", ws),
  ]);
  const host = (v: unknown) => {
    try {
      const s = String(v ?? "");
      return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  };
  const all = [...(sending.data ?? []).map((r) => r.domain), ...(links.data ?? []).map((r) => r.hostname), ...(visits.data ?? []).map((r) => r.domain), ...(kits.data ?? []).map((r) => r.source_url), ...(stores.data ?? []).map((r) => r.site)];
  return [...new Set(all.map(host).filter((h) => h.includes(".")))];
}

/** The page to come back to, or null for the form's own. */
export async function resumePage(db: SupabaseClient, f: { workspace_id: string; body: Form }, raw: unknown): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(typeof raw === "string" ? raw : "");
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.href.length > MAX_PAGE) return null;
  u.searchParams.delete("clr_resume");
  if (u.origin === new URL(appBase()).origin) return u.href;
  const sites = await sitesOf(db, f.workspace_id, f.body);
  return sites.length && siteAllowed(sites, u.href) ? u.href : null;
}
