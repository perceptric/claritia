// A post's web page, past the post itself (docs/newsletter-v3-plan.md, Public pages): Like, Share and the comment
// count; the cut and an upgrade card on a paid post for anyone not paying; the subscribe card for anyone not
// subscribed; the comments with replies and a box to write one; and three more posts. Plus the sign-in page and the
// page after a signup. Server-made HTML: the pages run no scripts, so every action is a form.

import { readEmailDoc } from "../design/email/doc.ts";
import { dateWords, esc, issueUrl, notePage, subscribeBox, type PublicIssue, type PublicPub } from "./archive.ts";
import { homePath } from "./paths.ts";

export type PublicComment = { id: string; who: string; team: boolean; body: string; at: string; replies?: PublicComment[] };
export type Reader = { contact_id: string; first_name: string; subscribed: boolean; paid: boolean } | null;
export type PostIssue = PublicIssue & { web_read: "everyone" | "subscribers" | "paid"; comments_mode: "everyone" | "paid" | "off"; likes: number; comments: PublicComment[] };
export type MorePost = { id: string; subject: string; preheader: string; at: string };
export type PostContext = { reader: Reader; liked: boolean; key: string; locked: boolean; more: MorePost[]; ref: string; note?: string; paidOn: boolean };

const TEASER_PARTS = 3;
const TEASER_CHARS = 900;
// Any tag in a text block's HTML: "<b>" and "</p>" match; "a < b" doesn't. https://regex101.com/?regex=%3C%5B%5E%3E%5D%2B%3E&testString=%3Cb%3Ea%3C%2Fb%3E
const TAG = /<[^>]+>/g;
// The end of a paragraph or a line break: "</p>" and "<br>" match. https://regex101.com/?regex=%3C%5C%2Fp%3E%7C%3Cbr%5C%2F%3F%3E&testString=a%3C%2Fp%3E
const BREAK = /<\/p>|<br\/?>/gi;
const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
// An entity the cleaner writes: "&amp;" matches; "&copy;" doesn't. https://regex101.com/?regex=%26(amp%7Clt%7Cgt%7Cquot%7C%2339%7Cnbsp)%3B&testString=a%20%26amp%3B%20b
const ENTITIES = /&(amp|lt|gt|quot|#39|nbsp);/g;
const plain = (html: string) => html.replace(BREAK, "\n").replace(TAG, "").replace(ENTITIES, (m) => ENTITY[m] ?? m);

/** The opening of a paid post for people who don't pay: its first headings and paragraphs as plain words. */
export function teaserOf(rawDoc: unknown): string[] {
  const doc = readEmailDoc(rawDoc ?? {});
  const parts = doc.sections
    .flatMap((s) => s.columns.flatMap((c) => c.blocks))
    .flatMap((b) => {
      if (b.type === "heading") return [b.text];
      if (b.type === "text") return plain(b.html).split("\n");
      if (b.type === "quote") return [b.text];
      return [];
    })
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, TEASER_PARTS);
  return parts.reduce<string[]>((out, p) => {
    const used = out.join("").length;
    return used >= TEASER_CHARS ? out : [...out, p.slice(0, TEASER_CHARS - used)];
  }, []);
}

/** The page a paid post shows people who don't pay: its opening, then the cut (the title is in postHead). */
export function lockedHtml(teaser: string[]): string {
  const paras = teaser.map((t) => `<p>${esc(t)}</p>`).join("");
  return `<!doctype html><html lang="en"><head></head><body><article class="clr-locked"><div class="clr-teaser">${paras}</div></article></body></html>`;
}

/** Above the post: its title, subtitle, and the byline with the date, likes and comments. */
export function postHead(pub: PublicPub & { byline?: string | null }, issue: PostIssue): string {
  const by = (pub.byline || pub.name).trim();
  const who = by.toLowerCase().startsWith("by ") ? by : `By ${by}`;
  const comments = issue.comments.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);
  const talk = issue.comments_mode === "off" ? "" : `<a href="#comments" aria-label="${comments} comments">${BUBBLE}<span>${comments}</span></a>`;
  return `<header class="clr-head"><h1>${esc(issue.subject)}</h1>${issue.preheader ? `<p class="clr-sub">${esc(issue.preheader)}</p>` : ""}<div class="clr-by"><span class="clr-byname">${esc(who)}</span><time datetime="${esc(issue.at)}">${esc(dateWords(issue.at))}</time><a href="#like" aria-label="${issue.likes} likes">${HEART}<span>${issue.likes}</span></a>${talk}</div></header>`;
}

const HEART = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.5-1.5 3-3.3 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/></svg>`;
const HEART_ON = HEART.replace('fill="none"', 'fill="currentColor"');
const BUBBLE = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;

const signinHref = (base: string, slug: string, next: string) => `${base}/n/${slug}/signin?next=${encodeURIComponent(next)}`;
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${esc(value)}">`;

function shareLinks(url: string, title: string): string {
  const links = [
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`],
    ["X", `https://x.com/intent/post?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`],
    ["Email", `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`],
  ];
  return `<details class="clr-share"><summary class="clr-btn">Share</summary><div class="clr-menu">${links.map(([l, h]) => `<a href="${esc(h!)}" target="_blank" rel="noopener">${l}</a>`).join("")}</div></details>`;
}

function commentHtml(c: PublicComment, o: { base: string; path: string; canWrite: boolean; key: string; reply: boolean }): string {
  const head = `<p class="clr-who">${esc(c.who)}${c.team ? ` <span class="clr-tag">Author</span>` : ""} <time datetime="${esc(c.at)}">${esc(dateWords(c.at))}</time></p>`;
  const body = `<p class="clr-body">${esc(c.body)}</p>`;
  const replies = (c.replies ?? []).map((r) => `<li class="clr-c">${commentHtml(r, { ...o, reply: false })}</li>`).join("");
  const form =
    o.reply && o.canWrite
      ? `<details class="clr-reply"><summary>Reply</summary><form method="post" action="${esc(`${o.path}/comment`)}">${hidden("k", o.key)}${hidden("parent", c.id)}<textarea name="body" required maxlength="4000" rows="3" aria-label="Your reply"></textarea><button type="submit">Reply</button></form></details>`
      : "";
  return `${head}${body}${form}${replies ? `<ul class="clr-replies">${replies}</ul>` : ""}`;
}

/** Everything under the post: actions, the cut, subscribe, comments and more posts. */
export function postFoot(base: string, pub: PublicPub, issue: PostIssue, ctx: PostContext): string {
  const url = issueUrl(base, pub.slug, issue.subject, issue.id);
  const path = new URL(url).pathname;
  const { reader } = ctx;
  const mode = issue.comments_mode;
  const canComment = !!reader && mode !== "off" && (mode === "everyone" || reader.paid);
  const like = reader
    ? `<form method="post" action="${esc(`${path}/like`)}" class="clr-inline">${hidden("k", ctx.key)}${hidden("on", ctx.liked ? "0" : "1")}<button type="submit" class="clr-btn${ctx.liked ? " on" : ""}" aria-pressed="${ctx.liked}">${ctx.liked ? HEART_ON : HEART}<span>${issue.likes}</span></button></form>`
    : `<a class="clr-btn" href="${esc(signinHref(base, pub.slug, `${path}#like`))}" aria-label="Sign in to like">${HEART}<span>${issue.likes}</span></a>`;
  const commentsCount = issue.comments.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);
  const talk = mode === "off" ? "" : `<a class="clr-btn" href="#comments">${BUBBLE}<span>${commentsCount}</span></a>`;
  const actions = `<div class="clr-actions" id="like">${like}${talk}${shareLinks(url, issue.subject)}</div>`;
  const note = ctx.note ? `<p class="clr-note" role="status">${esc(ctx.note)}</p>` : "";
  // Subscribers only (v4 K12): the opening, then the subscribe box and a sign-in link for readers who already are.
  const forSubscribers = ctx.locked && issue.web_read === "subscribers"
    ? `<div class="clr-card clr-cut"><h2>Subscribe to keep reading</h2><p>This post is for subscribers of ${esc(pub.name)}.</p>${subscribeBox(base, pub, { post: issue.id, ref: ctx.ref })}${reader ? "" : `<p class="clr-muted"><a href="${esc(signinHref(base, pub.slug, path))}">Sign in</a> if you're subscribed.</p>`}</div>`
    : "";
  const upgrade = forSubscribers ? forSubscribers : ctx.locked
    ? `<div class="clr-card clr-cut"><h2>This post is for paid subscribers</h2><p>Subscribe to ${esc(pub.name)} to read the rest and support the writing.</p><div class="clr-row">${ctx.paidOn ? `<a class="clr-primary" href="${esc(`${base}/n/${pub.slug}/upgrade?next=${encodeURIComponent(path)}`)}">Upgrade</a>` : ""}${reader ? "" : `<a class="clr-btn" href="${esc(signinHref(base, pub.slug, path))}">Sign in</a>`}</div></div>`
    : "";
  const subscribe = reader?.subscribed || forSubscribers
    ? ""
    : `<div class="clr-card"><h2>Get the next post</h2><p>${esc(pub.description || `New posts of ${pub.name} by email.`)}</p>${subscribeBox(base, pub, { post: issue.id, ref: ctx.ref })}</div>`;
  const list = issue.comments.map((c) => `<li class="clr-c">${commentHtml(c, { base, path, canWrite: canComment, key: ctx.key, reply: true })}</li>`).join("");
  const box = canComment
    ? `<form method="post" action="${esc(`${path}/comment`)}" class="clr-write">${hidden("k", ctx.key)}<textarea name="body" required maxlength="4000" rows="4" placeholder="Write a comment" aria-label="Your comment"></textarea><button type="submit">Post</button></form>`
    : "";
  const ask = !reader && mode !== "off" ? `<p class="clr-muted"><a href="${esc(signinHref(base, pub.slug, `${path}#comments`))}">Sign in</a> to comment.</p>` : "";
  const paidOnly = reader && mode === "paid" && !reader.paid ? `<p class="clr-muted">Comments are for paid subscribers.</p>` : "";
  const comments =
    mode === "off"
      ? ""
      : `<section class="clr-comments" id="comments"><h2>Comments</h2>${box}${ask}${paidOnly}${list ? `<ul class="clr-list">${list}</ul>` : `<p class="clr-muted">No comments yet.</p>`}</section>`;
  const more = ctx.more.length
    ? `<section class="clr-moreposts"><h2>More from ${esc(pub.name)}</h2><ul>${ctx.more.map((m) => `<li><a href="${esc(issueUrl(base, pub.slug, m.subject, m.id))}"><span class="t">${esc(m.subject)}</span>${m.preheader ? `<span class="p">${esc(m.preheader)}</span>` : ""}</a></li>`).join("")}</ul></section>`
    : "";
  const who = reader
    ? `<form method="post" action="${esc(`${base}/n/${pub.slug}/signout`)}" class="clr-signed">${hidden("k", ctx.key)}${hidden("next", path)}<span>Signed in as ${esc(reader.first_name)}</span><button type="submit" class="clr-link">Sign out</button></form>`
    : "";
  return `<div class="clr-end">${note}${actions}${upgrade}${subscribe}${comments}${more}<a class="clr-more" href="${esc(`${base}${homePath(pub.slug)}`)}">All posts</a>${who}</div>`;
}

/** The sign-in page: an email box that sends a one-time link. */
export function signinPage(base: string, pub: PublicPub, next: string, note = ""): string {
  const form = `<form method="post" action="${esc(`${base}/n/${pub.slug}/signin`)}" class="sub-form">${hidden("next", next)}<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="trap"><input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" autocomplete="email"><button type="submit">Email me a link</button></form>`;
  return notePage(note ? "Check your inbox" : "Sign in", note || `Sign in to ${pub.name} with the address you subscribed with.`, note ? "" : form, { name: pub.name, logo_url: pub.logo_url, home: `${base}${homePath(pub.slug)}` });
}

export type Recommended = { topic_id: string; slug: string; name: string; description: string | null; logo_url: string | null; readers: number };

/** After a signup: the newsletters this one recommends, each with a box ticked, and its one question. */
export function joinedPage(base: string, pub: PublicPub & { signup_question?: { q: string; options: string[] } | null }, o: { token: string; pending: boolean; recs: Recommended[]; answered: boolean; download?: string }): string {
  const title = o.pending ? "Check your inbox" : "You're subscribed";
  const words = o.pending ? `Click the link we sent to confirm your subscription to ${pub.name}.` : `You'll get ${pub.name} by email.`;
  const recs = o.recs.length
    ? `<form method="post" action="${esc(`${base}/n/${pub.slug}/joined`)}" class="recs">${hidden("j", o.token)}<p class="label">${esc(pub.name)} recommends</p><ul>${o.recs
        .map(
          (r) =>
            `<li><label><input type="checkbox" name="rec" value="${esc(r.topic_id)}" checked><span class="box" aria-hidden="true"></span><span class="rt"><span class="t">${esc(r.name)}</span>${r.description ? `<span class="p">${esc(r.description)}</span>` : ""}</span></label></li>`,
        )
        .join("")}</ul><div class="row"><button type="submit">Subscribe</button><a class="btn ghost" href="${esc(`${base}/n/${pub.slug}/joined?j=${encodeURIComponent(o.token)}&r=1`)}">Not now</a></div></form>`
    : "";
  const q = pub.signup_question && !o.answered && !o.recs.length
    ? `<form method="post" action="${esc(`${base}/n/${pub.slug}/joined`)}" class="ask">${hidden("j", o.token)}<p class="label">${esc(pub.signup_question.q)}</p><div class="row">${pub.signup_question.options.map((a) => `<button type="submit" name="answer" value="${esc(a)}" class="ghost">${esc(a)}</button>`).join("")}</div></form>`
    : "";
  const home = `<p class="feed"><a href="${esc(`${base}${homePath(pub.slug)}`)}">Read past posts</a></p>`;
  const download = o.download ? `<p class="row"><a class="btn" href="${esc(o.download)}">Download</a></p>` : "";
  return notePage(title, words, `<style>${JOINED_STYLE}</style>${download}${recs}${q}${home}`, { name: pub.name, logo_url: pub.logo_url, home: `${base}${homePath(pub.slug)}` });
}

const JOINED_STYLE = `
.recs ul{list-style:none;margin:8px 0 16px;padding:0;display:flex;flex-direction:column;gap:8px}
.recs label{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:10px;box-shadow:0 0 0 1px var(--line);cursor:pointer}
.recs input{position:absolute;opacity:0;width:1px;height:1px}
.recs .box{flex:none;width:18px;height:18px;margin-top:2px;border-radius:5px;box-shadow:inset 0 0 0 1.5px var(--ring);display:grid;place-items:center}
.recs input:checked+.box{background:var(--focus);box-shadow:none}
.recs input:checked+.box::after{content:"";width:5px;height:9px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg) translate(-1px,-1px)}
.recs input:focus-visible+.box{outline:2px solid var(--focus);outline-offset:2px}
.recs .rt{display:flex;flex-direction:column;min-width:0}
.recs .t{font-weight:500;overflow-wrap:anywhere}.recs .p{color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.label{font-size:13px;font-weight:500;color:var(--muted);margin:16px 0 4px}
.ask .row{margin-top:8px}`;

/** The post page's own styles, added to the issue's. Light colors, like the issue they sit under. */
export const POST_STYLE = `<style>
.clr-locked{max-width:600px;margin:40px auto 0;padding:0 16px;font:17px/1.7 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0a0a0a}
.clr-head{max-width:600px;margin:40px auto 24px;padding:0 16px;font:16px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0a0a0a}
.clr-head h1{font-size:34px;line-height:1.15;letter-spacing:-.025em;font-weight:700;margin:0 0 8px;overflow-wrap:anywhere}
.clr-head .clr-sub{font-size:19px;line-height:1.4;color:#5f5f5c;margin:0 0 20px;overflow-wrap:anywhere}
.clr-by{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;padding:12px 0;border-top:1px solid #ececea;border-bottom:1px solid #ececea;font-size:14px;color:#5f5f5c}
.clr-by .clr-byname{color:#0a0a0a;font-weight:500;overflow-wrap:anywhere}
.clr-by a{display:inline-flex;align-items:center;gap:5px;color:#5f5f5c;text-decoration:none}
.clr-by a:hover{color:#0a0a0a}
.clr-by a:focus-visible{outline:2px solid #1f8a5b;outline-offset:2px;border-radius:4px}
.clr-teaser{max-height:320px;overflow:hidden;color:#3b3b39}
.clr-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 24px}
.clr-inline{display:inline;margin:0}
.clr-end .clr-btn,.clr-end .clr-actions button{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border:0;border-radius:999px;background:#fff;color:#0a0a0a;box-shadow:0 0 0 1px rgb(10 10 10/.14);font:500 14px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer;list-style:none}
.clr-end .clr-btn.on{color:#c2410c}
.clr-share{position:relative}
.clr-share summary::-webkit-details-marker{display:none}
.clr-menu{position:absolute;z-index:2;top:42px;left:0;display:flex;flex-direction:column;min-width:160px;padding:6px;background:#fff;border-radius:12px;box-shadow:0 0 0 1px rgb(10 10 10/.08),0 8px 24px rgb(10 10 10/.12)}
.clr-menu a{padding:8px 10px;border-radius:8px;color:#0a0a0a;text-decoration:none;font-size:14px}
.clr-menu a:hover{background:rgb(10 10 10/.04)}
.clr-card+.clr-card,.clr-cut{margin-top:16px}
.clr-cut{margin-bottom:16px}
.clr-row{display:flex;flex-wrap:wrap;gap:8px}
.clr-primary{display:inline-flex;align-items:center;height:40px;padding:0 18px;border-radius:999px;background:#0a0a0a;color:#fff;text-decoration:none;font-weight:500;font-size:14px}
.clr-note{margin:0 0 16px;padding:10px 14px;border-radius:10px;background:#f0f7f3;color:#0a0a0a;font-size:14px}
.clr-comments{margin-top:40px}
.clr-comments h2,.clr-moreposts h2{font-size:16px;font-weight:600;margin:0 0 12px}
.clr-write,.clr-reply form{display:flex;flex-direction:column;align-items:flex-start;gap:8px;margin:0 0 20px}
.clr-end textarea{width:100%;min-width:0;padding:10px 12px;border:0;border-radius:8px;box-shadow:0 0 0 1px rgb(10 10 10/.14);font:15px/1.5 Inter,system-ui,sans-serif;color:#0a0a0a;background:#fff;resize:vertical;outline:none}
.clr-list,.clr-replies{list-style:none;margin:0;padding:0}
.clr-c{padding:14px 0;border-top:1px solid #ececea}
.clr-replies{margin:8px 0 0 20px}
.clr-replies .clr-c{border-top:0;padding:8px 0 0}
.clr-who{margin:0;font-size:13px;font-weight:600}
.clr-who time{font-weight:400;color:#5f5f5c;margin-left:6px}
.clr-tag{display:inline-block;padding:0 6px;border-radius:6px;background:#f0f0ed;color:#5f5f5c;font-size:11px;font-weight:500}
.clr-body{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}
.clr-reply summary{cursor:pointer;color:#5f5f5c;font-size:13px;margin-top:6px}
.clr-muted{color:#5f5f5c;font-size:14px;margin:0 0 16px}
.clr-moreposts{margin-top:40px}
.clr-moreposts ul{list-style:none;margin:0;padding:0}
.clr-moreposts a{display:flex;flex-direction:column;padding:12px 0;border-top:1px solid #ececea;color:#0a0a0a;text-decoration:none}
.clr-moreposts .t{font-weight:500;overflow-wrap:anywhere}.clr-moreposts .p{color:#5f5f5c;font-size:14px;overflow-wrap:anywhere}
.clr-signed{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:24px;color:#5f5f5c;font-size:13px}
.clr-end .clr-link{height:auto;padding:0;background:none;color:#5f5f5c;text-decoration:underline;font:13px Inter,system-ui,sans-serif;border-radius:0}
.clr-end a:focus-visible,.clr-end button:focus-visible,.clr-end summary:focus-visible,.clr-end textarea:focus-visible{outline:2px solid #1f8a5b;outline-offset:2px}
</style>`;

export type UpgradePlan = { plan: string; label: string; price: string; every: string; perks?: string[] };

/**
 * The upgrade page: one form, a button per plan (the base plan, then each tier) that opens Stripe Checkout; an email
 * box for someone not signed in. `trial` and `code` show as one line each under the title (204's trials and codes).
 */
export function upgradePage(base: string, pub: PublicPub, o: { plans: UpgradePlan[]; key: string; next: string; askEmail: boolean; trial?: string; code?: { code: string; words: string } | null }): string {
  const rows = o.plans
    .map(
      (p) =>
        `<div class="plan"><span class="pt"><span class="t">${esc(p.label)}</span><span class="p">${esc(p.price)} a ${esc(p.every)}</span>${
          p.perks?.length ? `<ul class="perks">${p.perks.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""
        }</span><button type="submit" name="plan" value="${esc(p.plan)}">${o.trial ? "Start trial" : "Subscribe"}</button></div>`,
    )
    .join("");
  const email = o.askEmail
    ? `<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="trap"><input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" autocomplete="email" class="mail">`
    : "";
  const lines = [o.trial ? `<p class="deal">${esc(o.trial)}</p>` : "", o.code ? `<p class="deal">${esc(o.code.code)}: ${esc(o.code.words)}</p>` : ""].join("");
  const style = `<style>.plans{display:flex;flex-direction:column;gap:8px;margin:16px 0}.plans .mail{width:100%}.plan{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:14px 16px;border-radius:12px;box-shadow:0 0 0 1px var(--line)}.plan .pt{display:flex;flex-direction:column;flex:1;min-width:0}.plan .t{font-weight:600;overflow-wrap:anywhere}.plan .p{color:var(--muted);font-size:14px}.perks{margin:6px 0 0;padding-left:18px;font-size:14px;color:var(--muted)}.perks li{overflow-wrap:anywhere}.deal{margin:0 0 6px;font-size:14px;font-weight:500;color:var(--focus);overflow-wrap:anywhere}</style>`;
  const form = `<form method="post" action="${esc(`${base}/n/${pub.slug}/upgrade`)}" class="plans">${hidden("k", o.key)}${hidden("next", o.next)}${o.code ? hidden("code", o.code.code) : ""}${email}${rows}</form>`;
  return notePage(`Support ${pub.name}`, "Get every post and keep the writing going.", `${style}${lines}${form}`, { name: pub.name, logo_url: pub.logo_url, home: `${base}${homePath(pub.slug)}` });
}

/** For a reader who pays already: a link to manage or cancel their plan. */
export function paidAlreadyPage(base: string, pub: PublicPub, o: { key: string; next: string; canManage: boolean }): string {
  const manage = o.canManage
    ? `<form method="post" action="${esc(`${base}/n/${pub.slug}/upgrade`)}">${hidden("k", o.key)}${hidden("next", o.next)}${hidden("manage", "1")}<button type="submit" class="ghost">Manage your plan</button></form>`
    : "";
  return notePage("You're a paid subscriber", `Thanks for supporting ${pub.name}.`, `<div class="row">${manage}<a class="btn" href="${esc(`${base}${o.next}`)}">Back to reading</a></div>`, { name: pub.name, logo_url: pub.logo_url, home: `${base}${homePath(pub.slug)}` });
}
