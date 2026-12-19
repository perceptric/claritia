# The brand reader

Status: built, 19 December 2026. Part 1 of `docs/ai-build-plan.md`.

One reader for forms, emails and posts. It runs in the runner's `brand_scan` job, so every place that starts a brand
scan (sign-up, Settings › Brand, Form Studio) gets it. The quick read (`/api/forms/scan`) still fills the kit within
seconds while it runs.

## Steps

Each step's state is saved on the kit (`brand_kits.read_steps`) as it goes, and the brand card shows it live.

| Step | Where | What it does |
|---|---|---|
| Reading your site | `scanSite(…, { read: true })` in `src/lib/brand/scan.ts` | The home page, then pricing, contact or about from the nav. A screenshot of each (JPEG, up to 4,000px tall) and the page's facts (`READ_FACTS` in `src/lib/brand/readFacts.ts`). |
| Matching your colors and fonts | `src/lib/brand/roles.ts` | Colors scored from computed styles: background area twice, text and borders once, buttons, links and brand classes three times. `theme-color` wins primary when it isn't gray. Near-grays, near-black and near-white never become brand colors. Close colors merge, but a gray never merges into a tint. Roles: primary, accent, ink, muted, surface, hairline. Fonts by heading, body and mono, from the text each draws, with web-safe fallbacks. |
| Reading your parts | `READ_FACTS` | Computed styles of the real main button, a field, a heading and body text. |
| Saving your logo and images | `worker/brandAssets.ts` | The header logo (light) and a footer logo on a dark band (dark), plus up to 10 site photos, checked by their bytes and saved to Assets. Inline SVG logos stay in the facts. Up to 4 animations are listed in the facts. |
| Learning your voice | `src/lib/brand/guides.ts`, `worker/brandRead.ts` | Opus gets the screenshots, the facts as fixed and the page text fenced as data, and writes the design guide (up to 18,000 characters), the image style guide (up to 4,000) and a voice line. Through the step cache, so the same site replays without a model call. |

A step that fails is marked Skipped with a short reason, and the read goes on with what it has. A reader failure never
fails the scan: the kit's look is saved before step 2.

## Guides and edits

The guides live on `brand_kits` as text (`design_guide`, `image_guide`, `voice_line`). The measured facts stay as
data in `read_facts`, so code checks can use them later.

A person's edit wins. `brand_guide_save` records which parts were edited (`guides_edited`), and `brand_read_guides`
leaves those alone on the next read. Start over (`brand_read_reset(kit, true)`) clears that list first.

## The brand card

`src/components/app/brand/BrandCard.tsx`, on Settings › Brand (`BrandReaderPanel`). It shows the steps while a read
runs, then the logo, colors by role, fonts, 3 photos and the voice line beside a sample form and a sample email in
that brand. Edit works on the voice line and both guides. "Looks right" saves `card_ok_at`. Read again keeps edits;
Start over asks first, then replaces them.

## Not in this step yet

- Edit for colors, fonts and the logo on the card. Today those change in the design editor as before.
- Uploads winning over the site (a brand PDF, logo files, past emails). `guideMessage` already takes `uploads`; the
  upload screen comes with sign-up (Part 2).
- Saving animations as GIFs. They're listed in the facts only.
- Builds reading the guides. That's the pipeline (Part 3).

## Tests

- `tests/brandRoles.test.ts`: roles, theme-color, merging, fonts.
- `tests/brandReader.test.ts`: a real browser reads a local site's home and pricing pages, with screenshots; page
  text reaches the writer fenced as data; guides are cut to their limits.
- `tests/brandCard.test.ts`: the card keeps only safe colors, lengths and https pictures.
- `tests/pg/brandReader.pg.ts`: steps, facts, photos and guides saved; a second read replays from the cache and keeps
  an edit; Start over writes fresh; a failed writer marks the step and keeps the scan; only members edit.

## Running cost

Prices from the table in `src/lib/ai/cache.ts` (Opus $4 in, $20 out per million tokens). Check against Anthropic's
price page.

| Item | Per unit | Beta (50 teams) | Growth (500 teams) |
|---|---|---|---|
| Guide writing (Opus, about 10K in with 2 screenshots, 6K out, twice a month per team; re-reads of an unchanged site are cached) | about $0.16 (check) | $16 | $160 |
| Runner time (about 10 more seconds a read, on the runner already paid for) | $0 | $0 | $0 |
| Photo storage (up to 12 pictures a read, about 4 MB a team, on the OVH server) | under $0.01 | under $1 | about $2 |
| **Added per month** | | **about $17** | **about $162** |

This is less than the plan's $30 and $300 for brand reads, because the screenshots are cut to 4,000px and the page
text to 12,000 characters.
