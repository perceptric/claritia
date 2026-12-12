import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { cleanEmail } from "@/lib/email/address";
import { checkDomain, systemLookup } from "@/lib/email/check";
import { allowed, clientIp, cors, json } from "@/lib/forms/server";
import { confirmEmail, notePage, PAGE_HEADERS, esc } from "@/lib/newsletters/archive";
import { confirmPath, homePath } from "@/lib/newsletters/paths";

// Signing up to a newsletter (docs/newsletter-plan.md N3), from the archive's box, the embed on any site, or as an
// API (POST JSON { email, first_name? }). A plain form gets a page back; JSON gets JSON.
//   Spam: 5 signups a minute from one address and 300 to one newsletter, a hidden field only bots fill (they're told
//   it worked and nothing happens), throwaway addresses refused, and a domain that can't take mail refused.
//   Double opt-in: the confirm email goes once a day per address at most (180).

const PER_IP = 5;
const PER_NEWSLETTER = 300;
const MAX_NAME = 100;
type Answer = { status: "subscribed" | "already" | "pending"; token?: string; send?: boolean; name: string; slug: string };

async function readBody(request: Request): Promise<{ fields: Record<string, string>; asJson: boolean }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return { fields: Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string") as [string, string][]), asJson: true };
  }
  const form = new URLSearchParams(await request.text().catch(() => ""));
  return { fields: Object.fromEntries(form.entries()), asJson: false };
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const { fields, asJson } = await readBody(request);
  const base = linkBase();
  const home = `${base}${homePath(pub)}`;
  const back = `<p><a href="${esc(home)}">Back</a></p>`;
  const reply = (status: number, title: string, words: string, ok: boolean) =>
    asJson ? json(ok ? { ok: true, status: title } : { error: words }, status) : new Response(notePage(title, words, ok ? "" : back), { status, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });

  const ip = clientIp(request);
  if (!allowed(`nl:${ip}`, PER_IP) || !allowed(`nl-pub:${pub}`, PER_NEWSLETTER)) return reply(429, "Try again in a minute", "Too many signups at once. Try again in a minute.", false);
  // Bots fill the hidden field: they're told it worked.
  if (fields.website) return reply(200, "Check your inbox", "Thanks for signing up.", true);

  const email = cleanEmail(fields.email ?? "");
  if ("rejected" in email) return reply(400, "Check the address", email.rejected === "disposable" ? "Use an address you keep." : "Enter a valid email address.", false);
  const domain = email.domain ? await checkDomain(email.domain, systemLookup()) : "unknown";
  if (domain !== "ok" && domain !== "unknown") return reply(400, "Check the address", "That address can't get email.", false);

  const db = serviceClient();
  if (!db) return reply(500, "Something went wrong", "Try again in a minute.", false);
  const source = asJson ? "api" : fields.source === "archive" ? "archive" : "embed";
  const { data, error } = await db.rpc("newsletter_subscribe", {
    p_slug: pub,
    p_email: { email: email.raw, email_clean: email.clean, email_class: email.class, first_name: (fields.first_name ?? "").trim().slice(0, MAX_NAME) || null },
    p_source: source,
  });
  if (error) return error.message.includes("not found") ? reply(404, "Not found", "This newsletter isn't here.", false) : reply(500, "Something went wrong", "Try again in a minute.", false);
  const r = data as Answer;
  if (r.status === "pending") {
    if (r.send && r.token) {
      const mail = confirmEmail(r.name, `${base}${confirmPath(r.token)}`);
      const sent = await db.rpc("newsletter_confirm_send", { p_token: r.token, p_subject: mail.subject, p_html: mail.html, p_text: mail.text });
      if (sent.error) return reply(500, "Something went wrong", "Try again in a minute.", false);
    }
    return reply(200, "Check your inbox", `Click the link we sent to confirm your subscription to ${r.name}.`, true);
  }
  return reply(200, r.status === "already" ? "You're already subscribed" : "You're subscribed", `You'll get ${r.name} by email.`, true);
}
