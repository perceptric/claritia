// The reader-facing pages of stage K-E (docs/v4-ke.md): the referral hub, tip, gift, claim, shop and download pages,
// the sponsor's report and the Join page of a Recommendations block. Plain HTML in the reader's light or dark, built
// on archive.ts notePage like every other public newsletter page. Every value is escaped; no page caches.

import { esc, notePage } from "./archive.ts";
import { homePath } from "./paths.ts";
import { GIFT_MONTHS, shareLinks, TIP_CENTS } from "./growth.ts";

type Who = { name: string; logo_url: string | null; slug: string };
const whoOf = (base: string, p: Who) => ({ name: p.name, logo_url: p.logo_url, home: `${base}${homePath(p.slug)}` });
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
const TRAP = `<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="trap">`;
const emailBox = (name = "email", label = "Your email") =>
  `<label class="fld"><span class="label">${esc(label)}</span><input type="email" name="${name}" required placeholder="you@example.com" autocomplete="${name === "email" ? "email" : "off"}"></label>`;

const STYLE = `<style>
.trap{position:absolute;left:-9999px}
.fld{display:flex;flex-direction:column;gap:4px;margin:0 0 12px;min-width:0}
.fld input,.fld textarea{width:100%;min-width:0;padding:10px 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px var(--ring);background:var(--card);color:var(--ink);font:inherit;outline:none}
.fld textarea{min-height:72px;resize:vertical}
.picks{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.picks label{position:relative;min-width:0}
.picks input{position:absolute;opacity:0;width:1px;height:1px}
.picks span{display:inline-block;padding:8px 14px;border-radius:6px;box-shadow:0 0 0 1px var(--ring);cursor:pointer;font-weight:500;overflow-wrap:anywhere}
.picks input:checked+span{box-shadow:0 0 0 2px var(--focus)}
.picks input:focus-visible+span{outline:2px solid var(--focus);outline-offset:2px}
.big{font-size:32px;font-weight:600;letter-spacing:-.03em;margin:4px 0 0;font-variant-numeric:tabular-nums}
.steps{list-style:none;margin:8px 0 16px;padding:0;display:flex;flex-direction:column;gap:8px}
.steps li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;padding:12px;border-radius:10px;box-shadow:0 0 0 1px var(--line)}
.steps .r{font-weight:500;overflow-wrap:anywhere;min-width:0}.steps .s{color:var(--muted);font-size:14px}
.link{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}
.link input{flex:1 1 220px;min-width:0;padding:10px 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px var(--ring);background:var(--card);color:var(--ink);font:13px ui-monospace,monospace}
.share{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
table.nums{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0 0}
table.nums th{text-align:left;font-weight:500;color:var(--muted);padding:8px 8px 8px 0;border-bottom:1px solid var(--line)}
table.nums td{padding:10px 8px 10px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.muted{color:var(--muted);font-size:14px;margin:0 0 12px;overflow-wrap:anywhere}
</style>`;

// Referral hub -----------------------------------------------------------------------------------------------------------

export type Hub = { on: boolean; code: string; count: number; waiting: number; first_name: string | null; steps: { n: number; reward: string; left: number; earned: boolean }[] };

/** The signed-in reader's referral page: their link, friends so far, and each reward with what's left. */
export function referHubPage(base: string, pub: Who, hub: Hub): string {
  const url = `${base}/n/${pub.slug}/r/${hub.code}`;
  const share = shareLinks(url, `I read ${pub.name}. You might like it too.`)
    .map((s) => `<a class="btn ghost" href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)}</a>`)
    .join("");
  const steps = hub.steps.length
    ? `<ul class="steps">${hub.steps
        .map((s) => `<li><span class="r">${esc(s.reward)}</span><span class="s">${s.earned ? "Earned" : `${s.n} friends, ${s.left} to go`}</span></li>`)
        .join("")}</ul>`
    : "";
  const waiting = hub.waiting ? `<p class="muted">${hub.waiting} more count after 7 days.</p>` : "";
  const body = `${STYLE}<p class="label">Friends so far</p><p class="big">${hub.count}</p>${waiting}<p class="label">Your link</p><div class="link"><input readonly value="${esc(url)}" aria-label="Your link" onclick="this.select()"></div><div class="share">${share}</div>${steps}`;
  return notePage("Share and get rewards", `Invite friends to ${pub.name}.`, body, whoOf(base, pub));
}

/** The hub for someone not signed in: one button to sign in and come back. */
export const referSignInPage = (base: string, pub: Who) =>
  notePage("Share and get rewards", "Sign in to see your link.", `<div class="row"><a class="btn" href="${esc(`${base}/n/${pub.slug}/signin?next=${encodeURIComponent(`/n/${pub.slug}/refer`)}`)}">Sign in</a></div>`, whoOf(base, pub));

// Tips -----------------------------------------------------------------------------------------------------------------

/** A tip of a set amount or any amount, then Stripe Checkout. */
export function tipPage(base: string, pub: Who, o: { money: (cents: number) => string; error?: string }): string {
  const picks = TIP_CENTS.map((c, i) => `<label><input type="radio" name="cents" value="${c}"${i === 1 ? " checked" : ""}><span>${esc(o.money(c))}</span></label>`).join("");
  const form = `<form method="post" action="${esc(`${base}/n/${pub.slug}/tip`)}">${TRAP}<div class="picks" role="radiogroup" aria-label="Amount">${picks}</div><label class="fld"><span class="label">Other amount</span><input type="text" name="other" inputmode="decimal" placeholder="${esc(o.money(TIP_CENTS[TIP_CENTS.length - 1]))}"></label>${emailBox()}<div class="row"><button type="submit">Leave a tip</button></div></form>`;
  return notePage(`Tip ${pub.name}`, "A one-time thank you.", `${STYLE}${o.error ? `<p class="muted" role="alert">${esc(o.error)}</p>` : ""}${form}`, whoOf(base, pub));
}

// Gifts ----------------------------------------------------------------------------------------------------------------

/** Pay for months of the newsletter for someone else. */
export function giftPage(base: string, pub: Who, o: { price: (months: number) => string; error?: string }): string {
  const picks = GIFT_MONTHS.map((m, i) => `<label><input type="radio" name="months" value="${m}"${i === 0 ? " checked" : ""}><span>${m === 1 ? "1 month" : `${m} months`}, ${esc(o.price(m))}</span></label>`).join("");
  const form = `<form method="post" action="${esc(`${base}/n/${pub.slug}/gift`)}">${TRAP}<div class="picks" role="radiogroup" aria-label="How long">${picks}</div>${emailBox("to", "Their email")}${emailBox("email", "Your email")}<label class="fld"><span class="label">Note</span><textarea name="note" maxlength="500"></textarea></label><div class="row"><button type="submit">Buy gift</button></div></form>`;
  return notePage(`Give ${pub.name}`, "They get every paid post.", `${STYLE}${o.error ? `<p class="muted" role="alert">${esc(o.error)}</p>` : ""}${form}`, whoOf(base, pub));
}

export type GiftView = { months: number; claimed: boolean; slug: string; name: string; logo_url: string | null; from: string; note: string };

/** The gift's page from its email: one Claim button (a press, so mail scanners can't claim it). */
export function claimPage(base: string, g: GiftView, token: string): string {
  const pub = { name: g.name, logo_url: g.logo_url, slug: g.slug };
  if (g.claimed) return notePage("Already claimed", "This gift is in use.", `<div class="row"><a class="btn" href="${esc(`${base}${homePath(g.slug)}`)}">Read posts</a></div>`, whoOf(base, pub));
  const note = g.note ? `<p class="muted">"${esc(g.note)}"</p>` : "";
  const form = `<form method="post" action="${esc(`${base}/n/${g.slug}/claim/${token}`)}"><div class="row"><button type="submit">Claim gift</button></div></form>`;
  return notePage("A gift for you", `${g.months === 1 ? "1 month" : `${g.months} months`} of ${g.name}, from ${g.from}.`, `${STYLE}${note}${form}`, whoOf(base, pub));
}

// Products -------------------------------------------------------------------------------------------------------------

export type ShopProduct = { slug: string; name: string; description: string; currency: string; price_cents: number; pwyw: boolean; min_cents: number };

/** A digital product's page: the price (or pay what you want), an email for the download link, then Checkout. */
export function shopPage(base: string, pub: Who, p: ShopProduct, o: { money: (cents: number) => string; error?: string }): string {
  const price = p.pwyw
    ? `<label class="fld"><span class="label">Pay what you want${p.min_cents ? `, at least ${esc(o.money(p.min_cents))}` : ""}</span><input type="text" name="amount" inputmode="decimal" required placeholder="${esc(o.money(Math.max(p.min_cents, p.price_cents) || TIP_CENTS[0]))}"></label>`
    : `<p class="big">${esc(o.money(p.price_cents))}</p>`;
  const form = `<form method="post" action="${esc(`${base}/n/${pub.slug}/shop/${p.slug}`)}">${TRAP}${price}${emailBox()}<div class="row"><button type="submit">Buy</button></div></form>`;
  return notePage(p.name, p.description || `From ${pub.name}.`, `${STYLE}${o.error ? `<p class="muted" role="alert">${esc(o.error)}</p>` : ""}${form}`, whoOf(base, pub));
}

/** The download link's page: one Download button, so a mail scanner opening the link doesn't use it up. */
export const downloadPage = (base: string, slug: string, token: string, name: string) =>
  notePage(name, "Your download is ready.", `<form method="post" action="${esc(`${base}/n/${slug}/download/${token}`)}"><div class="row"><button type="submit">Download</button></div></form>`);

export const downloadGonePage = () => notePage("Link used up", "This link is past 7 days or 5 downloads. Reply to the email for a new one.");

// Sponsor report ---------------------------------------------------------------------------------------------------------

export type SponsorReport = { name: string; logo_url: string | null; url: string; newsletter: string; newsletter_logo: string | null; posts: { subject: string; at: string; sent: number; opened: number; clicks: number }[] };

const PERCENT = 100;
const rate = (n: number, of: number) => (of ? `${Math.round((n / of) * PERCENT)}%` : "0%");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** The read-only report a team shares with a sponsor: each post with its sends, opens and clicks. No reader data. */
export function sponsorReportPage(r: SponsorReport): string {
  const rows = r.posts.length
    ? `<table class="nums"><thead><tr><th>Post</th><th>Sent</th><th>Opened</th><th>Clicks</th></tr></thead><tbody>${r.posts
        .map((p) => `<tr><td>${esc(p.subject)}<br><span class="muted">${esc(day(p.at))}</span></td><td>${p.sent}</td><td>${rate(p.opened, p.sent)}</td><td>${p.clicks}</td></tr>`)
        .join("")}</tbody></table>`
    : `<p class="muted">No posts yet.</p>`;
  return notePage(`${r.name} in ${r.newsletter}`, "Sends, opens and clicks per post.", `${STYLE}${rows}`, { name: r.newsletter, logo_url: r.newsletter_logo });
}

// Join from a Recommendations block ----------------------------------------------------------------------------------------

export type JoinTo = { name: string; slug: string; logo_url: string | null; description: string | null };

/** One Join press confirms it (mail scanners open every link, so the link alone joins nobody). */
export const recJoinPage = (base: string, to: JoinTo, action: string) =>
  notePage(`Join ${to.name}`, to.description || "Get new posts by email.", `<form method="post" action="${esc(action)}">${hidden("go", "1")}<div class="row"><button type="submit">Join</button></div></form>`, whoOf(base, to));
