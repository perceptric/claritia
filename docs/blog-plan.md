# Blog, in place of Landing pages

Landing pages leaves Claritia, and Blog takes its sidebar place. A team writes posts with Tia in the brand's voice and publishes them to its own CMS, the way Arrowsterr does (`perceptric/arrowsterr`: `src/lib/cms.ts`, `wpSync.ts`, `writerPolish.ts`). Claritia doesn't host the blog.

## What's built (stages 1 and 2)

Blog is the sidebar item where Landing pages was (route `blog`, `/blog` and `/blog/<post id>`). Landing pages still open at `/pages` until stage 3, and light Blog.

- **Blog** is a database of posts like Notion's: tabs for All, Drafts, Scheduled and Published, and a table with Title, Status, Authors, Tags, Publish date, Published to (the CMS logo and the post's address) and Words. With no posts it opens on the tool intro and New post.
- **A post is a page**: an icon, a big title and a description that is also the meta description, then property rows (Authors from the team, Slug, Tags colored by name, Publish date, and Published to once it's out), the word count and read time, and the body in the Notion-like editor from Campaigns (`/` blocks, `@` people). The slug follows the title until the post is published or someone types their own.
- **Saving** (`useSaving` in `BlogView.tsx`): each change shows at once and the server's copy follows, one save at a time, 700ms after typing stops (the editor's own wait for the body). Every save names the `rev` it started from; when someone saved first the server answers 409, the post loads again with their changes and a note says so.
- **Tia sits on the right**, with the same chat box as everywhere (Attach, model picker, mic, Send).
  - On an empty post, what's pasted is notes: `blog_write` reads the brand's voice (Settings › Brand) and writes the post, its description, slug (only if it has none) and tags, saved on the post.
  - On a post with words, what's asked is a change: `blog_edit` answers find/replace edits, each a card with the old words struck through. Nothing changes until Apply, and an edit whose words aren't in the post exactly once any more is marked as no longer fitting (`applyEdit`, `src/lib/blog/edits.ts`).
  - Both go through the step cache (2 and 1 AI credits), with one system prompt: the rules, the voice and every writing skill from PR 217 (`src/lib/writing`), marked for Claude's prompt cache. Opus and Sonnet fall back when busy; Haiku has no fallback.
- **Publish** opens a sheet: the connected CMSes (each can be disconnected), chips to connect the others, Live or Draft in the CMS, and a Ready list (title, slug, description length out of 160, words, tags). The first publish makes the post there; after that it updates the same one, and makes it again if it was deleted there. A post moved to another CMS is made there afresh.
- **Connecting a CMS** asks for what that CMS needs, checks the keys with it, and keeps them sealed in `site_connections` (members never read the secret):

| CMS       | Asks for                                                        | Checked with                                      |
| --------- | --------------------------------------------------------------- | ------------------------------------------------- |
| WordPress | site, username, Application password                            | `users/me`, needs `publish_posts`                 |
| Webflow   | site, API token, blog collection ID                             | the collection's fields (post-body, post-summary) |
| Shopify   | store (`*.myshopify.com`), Admin API token with `write_content` | the first blog and the store's domain             |
| HubSpot   | private app token                                               | the first blog (`blog-settings`, "check")         |
| Ghost     | site, Admin API key (`id:secret`)                               | the site endpoint, with a 5-minute signed token   |

Every CMS call follows no redirects, waits at most 10 seconds and fails with a plain line. The HTML sent is built from the editor's JSON (`src/lib/blog/html.ts`): escaped text, http(s) and mailto links only, https pictures only.

Files: `supabase/migrations/228_blog.sql` (`blog_posts`, and `site_connections` widened to the five CMSes with a `config` column), `src/lib/blog` (`post.ts`, `html.ts`, `tia.ts`, `edits.ts`, `cms.ts`, `server.ts`), `/api/blog`, `/api/blog/[id]`, `/api/blog/[id]/publish`, `/api/blog/sites`, `/api/blog/tia`, `src/components/app/blog`. Tests: `tests/blogPost.test.ts`, `tests/blogServer.test.ts` (HTML, Tia's answers, edits, input checks and each CMS against a fake fetch).

Migration 228 runs with the deploy (`deploy/deploy.sh`); where a server skips migrations, it's run by hand like 227.

## Stage 3: remove Landing pages

Before removing anything, count `landing_pages` rows on the server. If there are none, remove:

- the screens (`src/components/app/pages`) and `src/lib/pages`
- the `/api/pages/*` routes, `/l`, `/lp` and `/pages/*`
- the nav item, and the sign-up trigger's landing-page rules

The old `/pages` address opens Blog. The tables stay unused, like Newsletters'.

## Running cost

There are no new servers or services. CMS APIs are free with the team's own plan. Tia runs on Sonnet 5.5 at $2 / $10 per million tokens ("check"), with cache reads at a tenth of that and cache writes at 1.25 times ("check").

The system prompt is about 46,000 tokens, most of it the writing skills.

- **One post from notes:** about 48,000 tokens in and 3,000 out. That's about $0.12 when the prompt cache is cold and $0.04 when it's warm.
- **One suggested change:** about $0.10 cold and $0.02 warm. Changes usually come a few minutes apart, so most are warm.

Call it $0.10 a post and $0.04 a change. At 20 posts and 60 changes a team each month, that's about $4.40 a team.

| Stage  | Teams | Claude a month |
| ------ | ----- | -------------- |
| Beta   | 50    | about $220     |
| Growth | 500   | about $2,200   |

Each step also takes AI credits from the team's plan (2 a post, 1 a change), and replays from the step cache cost nothing. If the bill runs high, the polish pass's skills can go off by default (`OFF_BY_DEFAULT` in `src/lib/writing/passes.ts`), which halves the prompt. Removing Landing pages takes out its Tia calls.
