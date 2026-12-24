# Styles drawn from each trade's own paper

Status: built in the app, and worn by the 444 specific forms (`docs/specific-forms.md`). The website has them after its
next export.

The first 36 form styles are mostly art movements and moods (Bauhaus, Art Deco, Lilac). These 18 come from what a trade
already works with: a blueprint, a job sheet, a legal pad. They are for templates made for one very specific job. Each
follows the same rules as the rest (`docs/form-templates.md`, Styles): plain white behind the form, no pictures, colors
from `--brand-*`, 44px to tap, 4.5 to 1 contrast.

| Style | What it looks like | Suits first |
|---|---|---|
| Blueprint | Drafting lines and title block | saas, real estate, construction, solar, manufacturing, it, architecture |
| Work order | Job sheet with ruled boxes | construction, manufacturing, automotive, hr |
| Clinic chart | Calm rows on one chart | healthcare, wellness, pets |
| Porcelain | Smooth, bright and polished | healthcare, wellness, beauty |
| Legal pad | Yellow lines, red margin | legal |
| Ledger | Green rows, tidy figures | consulting, accounting, finance, insurance, government, agriculture |
| Boarding pass | Ticket stub and tear line | hospitality, events |
| Chalkboard | White chalk on green board | education, coaching, faith, sports |
| Varsity | Jersey stripes, block letters | fitness, education, sports |
| Guest check | Ticket rows and dotted lines | accounting, ecommerce, food, retail |
| Market crate | Stenciled wood slats | nonprofit, food, agriculture |
| Letterpress | Script title, fine lines | legal, real estate, beauty, hospitality, events, creative, faith, personal |
| Waybill | Shipping label with bars | ecommerce, logistics, retail |
| Panel | Settings rows, like an app | saas, consulting, finance, fitness, hr, it, coaching |
| Civic | Plain, large and easy to read | insurance, nonprofit, government |
| Contact sheet | Film strips and frame numbers | agency, creative, media, architecture |
| License plate | Embossed plates with bolts | logistics, automotive, security |
| Pet tag | Round tags, playful and warm | pets, personal |

`TRADE_STYLES` in `src/lib/forms/gallery/themes.ts` holds two styles for every industry, the best one first. A few
industries lead with an older style that already fits (Sunrise for solar, Old print for media). The first
1,000 templates keep the style they have. A template marked `job` takes one of its industry's two styles two times in
three and one of its older styles otherwise, never the same as the one before it (`defaultThemes`); `theme` names one.

**Checks:** `node scripts/styles-check.ts` (every question kind and every form kind, on a phone and a wide page), and
`tests/studioStyle.test.ts`, `tests/studioGuard.test.ts`, `tests/formGallery.test.ts`.

**Running cost:** $0 at Beta and at Growth (static CSS and free Google Fonts, no AI call).
