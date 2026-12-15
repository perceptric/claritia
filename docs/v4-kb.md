# Newsletters v4, stage K-B: writer blocks, snippets, post templates

What was built for K1, K2 and K3 of `docs/transactional-newsletter-v4-plan.md`. Migration:
`supabase/migrations/200_newsletter_writer.sql`.

## Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Tia title ideas: Claude Haiku 5.5, about 1,500 tokens in and 200 out a call, 20 calls a team a month, cached by the step cache (price: check) | about $3 | about $25 |
| Countdown GIFs: made on `claritia-web` on each open, cached 30 seconds, about 59 KB each | $0 (fits the server) | $0 (fits the server) |
| Social post cards: one page fetch when the block is added | $0 | $0 |
| **Total added each month** | **about $3** | **about $25** |

## K1. The writer's blocks

- **The `/` and `+` menu** (`src/components/app/emails/newsletter/BlockMenu.tsx`, `src/lib/newsletters/blockMenu.ts`):
  - Type `/` on an empty line, or press **Add a block** (+) in the toolbar or the gutter.
  - The menu has a search box, groups (Write, Media, Newsletter), icons, arrow keys, Tab, Enter and Esc.
  - Search ranks label start, then word start, then label match, then keywords.
  - HTML is offered to owners only.
- **One block registry.** Every new block is a `widget` block (`{ type: "widget", kind, props }`) with one entry in
  `WIDGETS` in `src/lib/design/email/widgets.ts`. That entry gives the email, the plain text, the web page, the
  writer's card, the fields in its dialog, the layer tree words and the menu's icon and keywords.
- **Blocks:**
  - **Columns:** two or three columns of text and pictures.
  - **Caption:** a picture with a caption.
  - **HTML:** the email's HTML block, now in the writer (owners only).
  - **Poll:** up to 5 answers. Each answer is a link (`{{poll_url:<block>:<n>}}`), which the send turns into a
    reader link `/r/<token>?b=<block>`. A click records the vote (`post_poll_vote`), tags the reader
    `poll:<first 8 of the post id>:<answer>` and opens the results page (`/n/<pub>/<post>/poll/<block>`). A signed-in
    reader can vote on the post's page too (`post_poll_vote_reader`).
  - **Countdown:** a GIF at `/api/countdown/<unix time>-<color>.gif` (`src/lib/emails/countdownGif.ts`), 60 frames,
    one frame once the time has passed.
  - **Video:** the email's video block, with a play mark on the thumbnail.
  - **Social post:** paste a link; `/api/newsletters/social` reads the page's share tags (`src/lib/newsletters/socialCard.ts`)
    and fills author, text and picture.
  - **Show to:** text only some readers see: paid, free, a tag or a field.
  - **Snippet:** a block snippet (see K2).
- **Each block both ways.** The writer reads blocks as cards (`blockToPage`) and writes them back (`pageToBlocks`)
  in `src/lib/newsletters/writerDoc.ts`. Text in a card's `data-slot` is typed in place. Other fields open the
  block's dialog (`CardDialog.tsx`). The web page uses the registry's `web`, wrapped as `<!--clr-w:id-->` in the
  compiled email (`src/lib/newsletters/webBlocks.ts`, `postWeb.ts`).
- **Focus mode:** ⌘⇧F (Ctrl+Shift+F) hides everything but the page; Esc leaves.
- **Word count:** bottom right; a click shows characters, words and paragraphs.
- **Paste cleanup** (`src/lib/newsletters/paste.ts`): Google Docs wrappers, Word headings and lists, Notion markup and
  styles are cleaned. Pictures from other sites are uploaded to the workspace's files (`/api/assets` now takes a
  `url` field).
- **Tia title ideas** (`src/lib/newsletters/subjects.ts`, `/api/newsletters/subjects`): the sparkle beside the title
  gives 5 titles through the step cache. Pick one to use it, or tick 2 to 5 and press **Make A/B test**, which saves
  the post and opens K-C's test row through `abTestLink(topic, post, titles)` from `src/lib/newsletters/postTest.ts`.

### How to add a block (for K-E and K-F)

1. Add one `WidgetDef` to `src/lib/design/email/widgets.ts` and put it in `WIDGETS`:
   - `kind`, `label`, `icon` (a name from `src/components/Icons.tsx`), `keywords`;
   - `defaults()` and `read(raw)` (make every prop safe);
   - `email(props, kit)` using the kit's helpers (`card`, `text`, `button`, `gap`, `when`), and `text(props, id)`;
   - `web(props, id, ctx)` when the web page differs from the email;
   - `writer(props)` for the card, with `data-slot="<key>"` on any prop typed in place and that key in `slots`;
   - `fields` for its dialog, and `words(props)` for the layer tree;
   - `ownerOnly` for raw HTML, `hidden` to keep it out of the `/` menu.
2. That's all. The `/` menu, the + panel, the dialog, the email, the web page and the writer pick it up.
3. Add a round trip to `tests/newslettersV4kb.test.ts` (writer → doc → writer, email, web).

## K2. Snippets

- **Email › Brand › Snippets** (`src/components/app/emails/Snippets.tsx`, `/emails/brand/snippets`): Active and
  Archived, Name, Kind, Used in (unsent emails), Last changed, Duplicate, Archive and Restore.
- **Kinds:**
  - **Block:** blocks typed in a small writer. In an email it's a Snippet block.
  - **Inline:** one line with fields and rules, like `Hi {{first_name | "there"}}` and
    `{% if plan == "paid" %}…{% endif %}`. The editor checks it as you type and shows it for 2 sample readers.
- **The parser** (`src/lib/emails/snippets.ts`): `{{field}}`, `{{field | "fallback"}}`, `if`, `unless`, `else`,
  `==`, `!=`, `contains`. Each mistake has its own plain error.
- **In the writer:** `/snippet` opens the picker. A block snippet adds a Snippet card; an inline one adds a chip
  (`{{snippet:<id>}}`).
- **At send:** `buildForSend` puts block snippets in, turns inline ones into markers, and marks the email
  (`<!--clr-vars-->`) when it needs reader values. The `email_messages` trigger then loads each reader's email, name,
  title, tags, plan and fields (`reader_vars`), and the render fills the markers.

## K3. Post templates

- **Save as template** in the writer's ⋯ menu: a name; keep **Words and layout** or **Layout only**; use in
  **This newsletter** or **Every newsletter** (`post_template_save`, `emails.kind = 'template'`).
- **New post** and **Start writing** open the picker (`src/components/app/emails/newsletter/Templates.tsx`): Blank,
  the team's templates (with delete) and 12 starters (`src/lib/newsletters/templates.ts`), each with a preview.
  A post from a template copies its title, preview text and blocks (`publication_issue_from`).

## Migration 200

- Templates: `post_template_save`, `post_template_delete`, `publication_issue_from`; `emails.kind` takes `template`.
- Snippets: the `snippets` table and `snippet_save`, `snippet_archive`, `snippet_duplicate`, `snippet_list`,
  `snippets_for` (server only).
- Tags: `reader_tag_names`, `reader_tag_set` (in `contacts.fields->'tags'`).
- Polls: `post_poll_votes`, `post_poll_answers`, `post_poll_tag`, `post_poll_vote`, `post_poll_vote_reader`,
  `post_poll_results`.
- Reader values: `emails.vars_needed` and its trigger, `reader_vars`, and the `email_messages_reader_vars` trigger.

## Files

- Blocks: `src/lib/design/email/widgets.ts`, `doc.ts`, `compile.ts`, `parts.ts`, `tree.ts`, `chat.ts`;
  `src/components/app/email/WidgetFields.tsx`, `BlockSettings.tsx`, `EmailBuilder.tsx`; `canvas/AddPanel.tsx`.
- Writer: `src/components/app/emails/newsletter/PostEditor.tsx`, `BlockMenu.tsx`, `CardDialog.tsx`, `WriterExtras.tsx`,
  `WriterScreen.tsx`, `Templates.tsx`, `Shell.tsx`, `HomeTab.tsx`; `src/lib/newsletters/writerDoc.ts`, `blockMenu.ts`,
  `paste.ts`, `subjects.ts`, `templates.ts`, `socialCard.ts`, `webBlocks.ts`, `postWeb.ts`.
- Snippets: `src/lib/emails/snippets.ts`, `src/lib/emails/server.ts`, `src/lib/email/render.ts`,
  `src/components/app/emails/Snippets.tsx`, `EmailsView.tsx`, `src/lib/nav.ts`.
- Routes: `/api/countdown/[id]`, `/api/newsletters/social`, `/api/newsletters/subjects`, `/api/assets` (url),
  `/r/[token]` (poll votes), `/n/[pub]/[issue]/poll/[block]`.
- Tests: `tests/newslettersV4kb.test.ts`, `tests/pg/newslettersV4kb.pg.ts`.

## Changed from the plan, and why

- **The Snippet block is a widget** (`kind: "snippet"`) where the plan said `{ type: "snippet" }`, so all new blocks
  share one registry.
- **Scheduled and sent posts keep the snippet as built.** A post is built when it's scheduled; only drafts take a
  snippet's later changes. Used in counts drafts only.
- **`/snippet` is in the writer only.** The canvas's + panel adds the other widgets.
- **Tags live in `contacts.fields.tags`.** K-A may redefine `reader_tag_names` and `reader_tag_set` on its own
  tag table; poll tags and Show to then follow.
- **The poll's mail filter rule:** two different answers from one reader within 10 seconds count as a filter
  opening every link, so the vote and the tag are dropped.
- **The countdown has no stored row.** Its address holds the time and color, so nothing is saved.
- **Starters' titles** show in the picker as names only; a post from a starter starts with an empty title.
- **Deleting a template** removes it for good. Posts made from it stay.
- **`pageWords`** now counts words across list items and line breaks (it used to join them).

## Left out

- **Snippets in the confirm email:** the confirm email isn't built through `buildForSend`, so a snippet there is
  never filled.
- **Product and Sponsor blocks** are left to K-E, as the directive says.
