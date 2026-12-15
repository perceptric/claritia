// A post's blocks on its web page (docs/transactional-newsletter-v4-plan.md K1, docs/v4-kb.md). The page shows the
// email's built HTML; blocks that differ on the web (a video plays, a poll takes votes in place, a countdown shows the
// time left now) are marked in that HTML (compile.ts, WEB_OPEN) and swapped here for their web version, made from the
// post's blocks. Show to and inline snippets show by the same rules as the email, for the signed-in reader's tags,
// plan and fields, and the free version for anyone else.

import { applyConditions, WEB_CLOSE } from "../design/email/compile.ts";
import { readEmailDoc, type Block, type EmailDoc } from "../design/email/doc.ts";
import { escapeAttr, escapeText } from "../design/email/html.ts";
import { widgetDef, youtubeId, type PollCounts, type WebCtx } from "../design/email/widgets.ts";
import { fillValues } from "../emails/snippets.ts";

// One block's web mark and what it wraps, the block's id in group 1: "<!--clr-w:ab12-->…<!--/clr-w-->" matches.
// https://regex101.com/?regex=%3C!--clr-w%3A(%5Ba-z0-9%5D%7B1%2C24%7D)--%3E(%5B%5Cs%5CS%5D*%3F)%3C!--%5C%2Fclr-w--%3E&testString=%3C!--clr-w%3Aab12--%3Ex%3C!--%2Fclr-w--%3E
const WEB_BLOCK = /<!--clr-w:([a-z0-9]{1,24})-->([\s\S]*?)<!--\/clr-w-->/g;
// A Vimeo video's number in group 1: "https://vimeo.com/76979871" matches; "https://vimeo.com/channels" doesn't.
// https://regex101.com/?regex=vimeo%5C.com%5C%2F(%3F%3Avideo%5C%2F)%3F(%5Cd%7B4%2C12%7D)&testString=https%3A%2F%2Fvimeo.com%2F76979871
const VIMEO = /vimeo\.com\/(?:video\/)?(\d{4,12})/;
// A Loom video's id in group 1: "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184" matches; "https://loom.com" doesn't.
// https://regex101.com/?regex=loom%5C.com%5C%2F(%3F%3Ashare%7Cembed)%5C%2F(%5Ba-f0-9%5D%7B16%2C40%7D)&testString=https%3A%2F%2Fwww.loom.com%2Fshare%2F0281766fa2d04bb788eaf19e65135184
const LOOM = /loom\.com\/(?:share|embed)\/([a-f0-9]{16,40})/;

/** The player for a video address on YouTube, Vimeo or Loom, or "" for any other. */
export function videoPlayer(url: string): string {
  const yt = youtubeId(url);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt}`;
  const vimeo = VIMEO.exec(url)?.[1];
  if (vimeo) return `https://player.vimeo.com/video/${vimeo}`;
  const loom = LOOM.exec(url)?.[1];
  return loom ? `https://www.loom.com/embed/${loom}` : "";
}

/** The page's headers when it plays a video: the players may run in their own frames; the page itself runs nothing. */
export const VIDEO_CSP =
  "sandbox allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-scripts allow-same-origin; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com";

const PERCENT = 100;
const blocksOf = (doc: EmailDoc) => doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));

function videoWeb(b: Extract<Block, { type: "video" }>): string | null {
  const player = videoPlayer(b.url);
  return player ? `<div class="clr-video"><iframe src="${escapeAttr(player)}" title="${escapeAttr(b.alt || "Video")}" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe></div>` : null;
}

/** One block's web version, or null to keep the email's. */
export function webBlock(b: Block, ctx: WebCtx): string | null {
  if (b.type === "video") return videoWeb(b);
  if (b.type !== "widget") return null;
  const def = widgetDef(b.kind);
  return def?.web ? `<div class="clr-wb" id="b-${b.id}">${def.web(def.read(b.props), b.id, ctx)}</div>` : null;
}

/** The email's HTML with each marked block as its web version. */
export function webBlocksHtml(html: string, doc: EmailDoc, ctx: WebCtx): string {
  if (!html.includes(WEB_CLOSE)) return html;
  const byId = new Map(blocksOf(doc).map((b) => [b.id, b]));
  return html.replace(WEB_BLOCK, (all, id: string, inner: string) => {
    const b = byId.get(id);
    const web = b ? webBlock(b, ctx) : null;
    return web ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td>${web}</td></tr></table>` : inner || all;
  });
}

/** Whether the page will play a video. */
export const playsVideo = (html: string) => html.includes('class="clr-video"');

/** The ids of the polls in a doc. */
export const pollIds = (doc: EmailDoc) => blocksOf(doc).filter((b) => b.type === "widget" && b.kind === "poll").map((b) => b.id);

/** Whether a post's HTML needs its blocks or a reader's values to show on the web. */
export const needsWebPass = (html: string) => html.includes(WEB_CLOSE) || html.includes("<!--clr-v:") || html.includes("<!--clr-if:");

/** The post's HTML for one reader on the web: their conditions and values, then the web blocks. */
export function postWebHtml(html: string, doc: unknown, vars: Record<string, string>, ctx: WebCtx): string {
  const read = readEmailDoc(doc ?? {}, { allowHtml: true });
  return webBlocksHtml(fillValues(applyConditions(html, vars), vars, true), read, ctx);
}

/** The styles of the web blocks, added to the post's page. */
export const WEB_STYLE = `<style>
.clr-wb{font:16px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0a0a0a;margin:8px 0}
.clr-video{position:relative;padding-top:56.25%;border-radius:10px;overflow:hidden;background:#000}
.clr-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.clr-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:16px}
.clr-cols img{display:block;width:100%;height:auto;border-radius:8px;margin:0 0 8px}
.clr-cols p{margin:0 0 8px}
@media (max-width:600px){.clr-cols{grid-template-columns:1fr}}
.clr-poll{margin:0;padding:18px;border-radius:12px;background:#f5f5f3}
.clr-poll-q{font-weight:600;font-size:17px;margin:0 0 12px;overflow-wrap:anywhere}
.clr-poll-row{position:relative;display:flex;align-items:center;gap:12px;width:100%;min-height:42px;margin:0 0 8px;padding:8px 12px;border:0;border-radius:6px;background:#fff;box-shadow:0 0 0 1px rgb(10 10 10/.1);font:inherit;color:inherit;text-align:left;overflow:hidden}
button.clr-poll-row{cursor:pointer}
button.clr-poll-row:hover{box-shadow:0 0 0 1px rgb(10 10 10/.3)}
button.clr-poll-row:focus-visible{outline:none;box-shadow:0 0 0 3px rgb(31 138 91/.45)}
.clr-poll-row.mine{box-shadow:0 0 0 2px #1f8a5b}
.clr-poll-bar{position:absolute;inset:0 auto 0 0;background:rgb(31 138 91/.12)}
.clr-poll-a{position:relative;flex:1;min-width:0;overflow-wrap:anywhere}
.clr-poll-n{position:relative;font-variant-numeric:tabular-nums;color:#5f5f5c}
.clr-poll-t{margin:4px 0 0;font-size:13px;color:#5f5f5c}
.clr-poll-t a{color:inherit}
.clr-count{text-align:center}
.clr-count p{margin:0 0 8px;color:#5f5f5c;font-size:14px}
.clr-count div{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.clr-count span{display:flex;flex-direction:column;align-items:center;min-width:68px;padding:10px 8px;border-radius:10px;background:#0a0a0a;color:#fff}
.clr-count b{font-size:28px;font-variant-numeric:tabular-nums;line-height:1.1}
.clr-count small{font-size:12px;opacity:.75}
@media (prefers-color-scheme:dark){.clr-wb{color:#f5f5f3}.clr-poll{background:#1c1c1a}.clr-poll-row{background:#121211;box-shadow:0 0 0 1px rgb(242 241 237/.14)}.clr-poll-n,.clr-poll-t,.clr-count p{color:#a8a8a3}.clr-count span{background:#f5f5f3;color:#0a0a0a}}
</style>`;

/** A poll's results as a page section: the question, each answer's share, and the reader's own answer marked. */
export function pollResultsHtml(question: string, r: PollCounts & { answers: string[] }): string {
  const rows = r.answers
    .map((a, i) => {
      const n = r.counts[i] ?? 0;
      const pct = r.total ? Math.round((n / r.total) * PERCENT) : 0;
      return `<div class="clr-poll-row${r.mine === i ? " mine" : ""}"><span class="clr-poll-bar" style="width:${pct}%"></span><span class="clr-poll-a">${escapeText(a)}</span><span class="clr-poll-n">${pct}%</span></div>`;
    })
    .join("");
  return `${WEB_STYLE}<div class="clr-wb"><div class="clr-poll">${question ? `<p class="clr-poll-q">${escapeText(question)}</p>` : ""}${rows}<p class="clr-poll-t">${r.total} ${r.total === 1 ? "vote" : "votes"}</p></div></div>`;
}
