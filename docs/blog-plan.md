# Blog, in place of Landing pages

Landing pages leaves Claritia, and Blog takes its sidebar place. A team writes posts with Tia in the brand's voice and publishes them to its own CMS, the way Arrowsterr does (`perceptric/arrowsterr`: `src/lib/cms.ts`, `wpSync.ts`, `writerPolish.ts`). Claritia doesn't host the blog.

## Stage 1: the demo (this branch)

`src/components/app/blog/BlogView.tsx` runs on sample data (`demo.ts`) at `/zz-blog-harness`. Nothing is saved yet.

- **Blog** is a database of posts like Notion's. It has tabs for All, Drafts, Scheduled and Published, and a table with Title, Status, Authors, Tags, Publish date, Published to (the CMS logo and site) and Words.
- **A post is a page.** It has an icon, a big title and a description that is also the meta description. Under them are property rows: Authors, Slug, Tags (colored by name) and Publish date, plus Published to once the post is out. Below the properties are the word count and read time, then the body in the Notion-like editor from Campaigns (`/` blocks).
- **Tia sits on the right**, with the same chat box as everywhere else (Attach, model picker, mic, Send).
  - Paste notes and she reads the brand's voice, writes the post, and fills in its description, slug and tags.
  - "Tighten the intro" or "Fit the meta description" comes back as a card with the old words struck through. Nothing changes until Apply, which is the pattern of Arrowsterr's `revise_draft`.
- **Publish** opens a sheet with three parts:
  - Where to publish: each connected CMS with the post's future address. Unconnected CMSes (HubSpot, Shopify, Ghost, Framer) show as chips to connect.
  - Live now, or Draft in the CMS.
  - A Ready list: title, slug, description length (out of 160), words and tags.
- `src/lib/blog/post.ts` holds the pure parts (words, read time, slug, meta fit, status, address), tested in `tests/blogPost.test.ts`.

## Stage 2: real

1. Migration `blog_posts`: workspace, title, description, slug (unique per workspace), tags, authors, date, body jsonb, `rev`, and published (cms, remote id, url, status).
2. `cms_connections`: WordPress and Shopify move over from `site_connections`. Webflow, HubSpot, Ghost and Framer are ported from Arrowsterr's `CMS_API`, with secrets sealed (`src/lib/seal.ts`).
3. Tia through the step cache:
   - `blog_write`: notes plus the voice from Settings › Brand go in, and the post comes out as structured JSON.
   - `blog_edit`: returns find/replace edits, checked the way Arrowsterr's `applyEdits` checks them.
4. Publish turns the editor JSON into HTML (Arrowsterr's `docToHtml`) and pushes it to the CMS, creating the post or updating the one it already made.

## Stage 3: remove Landing pages

Before removing anything, count `landing_pages` rows on the server. If there are none, remove:

- the screens (`src/components/app/pages`) and `src/lib/pages`
- the `/api/pages/*` routes, `/l`, `/lp` and `/pages/*`
- the nav item, and the sign-up trigger's landing-page rules

The old `/pages` address opens Blog. The tables stay unused, like Newsletters'.

## Running cost

There are no new servers or services. CMS APIs are free with the team's own plan. Tia runs on Sonnet 5.5 at $2 / $10 per million tokens ("check"):

- One post from notes is about 8,000 tokens in and 3,000 out, so about $0.05.
- One suggested change is about $0.01.

At 20 posts and 60 changes a team each month, that's about $1.60 a team.

| Stage | Teams | Claude a month |
|---|---|---|
| Beta | 50 | about $80 |
| Growth | 500 | about $800 |

Replays from the step cache cost nothing. Removing Landing pages takes out its Tia calls, so the real change is a little lower.
