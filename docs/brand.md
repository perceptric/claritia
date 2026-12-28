# Claritia brand

**Version 6, 22 December 2026.** Version 5's black and white, made stronger: bigger titles and numbers, darker grays,
clear edges, and black kept for one button a page (`docs/superpowers/specs/2026-12-22-stronger-ui-design.md`). Replaces
version 5 (`docs/redesign-plan.md`). The Claritia design system, with component previews and logo files, still shows
version 5 where the two differ: https://claude.ai/artifact/2ZKbX3ATfS3Fr7LnEVTUkA. tryclaritia.com follows its own
`BRAND.md` (`claritia-site`).

In short: Aptos for text and Corbel for headings, 14px text under 22px bold titles, a soft gray shell with the page as one white panel,
ring shadows with a clear edge in place of borders, and black for the one main button, switches and checkboxes that are
on, and focus. What's open or picked is a white tile or an underline. Claritia green stays for the mark and live states.

The mark is the **Slot**: a green tile of six time slots with one booked. The corner bracket stays Claritia's motif (the
Catch in `src/components/app/Catch.tsx`).

---

## 1. Tokens

All tokens live in `src/app/globals.css` under `@theme`, with dark values under `[data-theme="dark"]`. Screens use
tokens only, never a hex. Old names still work and point at the new values.

### Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `shell` | #f1f1ef | #121210 | The shell under the sidebar and the page panel |
| `paper-deep` | #efefec | #141412 | Tracks, quiet fills |
| `paper` | #f7f7f5 | #171715 | Report wells (`Page well`), row hover |
| `card` | #ffffff | #1f1f1d | The page, cards, inputs, menus |
| `tile` | #ffffff | #33332f | What's open or picked: the sidebar link, a segment, a chip |
| `chip` | #e8e8e5 | #33332f | Gray tags |
| `ink` | #0a0a0a | #fafaf5 | Headings, names and numbers |
| `text` | #1a1a1a | #ecece7 | Body text and table cells |
| `body` | #2b2b2b | #dededa | Nav items, secondary text on buttons |
| `muted` | #595959 | #b0b0aa | Labels, counts, second lines |
| `faint` | #6b6b6b | #9e9e98 | Hints and placeholders, never words in a sidebar or a list to pick from |
| `line`, `line-strong` | #e3e3e0, #c9c9c5 | #32322f, #50504a | Dividers inside cards and tables |
| `brand`, `on-brand` | #0a0a0a, #ffffff | #f5f5f0, #171717 | The one main button, switches and checkboxes that are on |
| `signal` | #0c8c5e | #0c8c5e | The mark and live lines |
| `data`, `data-soft` | #0c8c5e, #dcefe6 | #2ea678, #1c3a2c | Bars and lines in charts, and a bar's track |
| `signal-strong` | #0a7a52 | #0a7a52 | Green fills that carry white text (#0c8c5e on white is 4.3:1) |
| `signal-text`, `signal-soft` | #086444, #e3f4ec | #5fc79a, #12301f | Green text and its fill: Live tags |

Every text color reads at 4.5:1 or better on every surface, in both themes (`tests/contrast.test.ts`). Customers'
published landing pages keep the colors they were published with (`src/app/page-look.css`).

Status pairs keep their names (a soft fill and a deep text): `sage` green for live and booked, `butter` orange for
waiting and paused, `rose` red for errors, `sky` blue for kinds and information, `lilac` purple for AI and tests.

Black is the one accent. Green only marks the logo and live states. Other hues only mean status. No gradients.

**Color by section.** Each sidebar item has its own hue (`hueOf` in `src/lib/nav.ts`, tokens `--color-<hue>` and `--color-<hue>-wash`): Chat lilac, Campaigns pink, Social sky, Audiences teal, Email amber, Workflows indigo, Forms sage, Scheduling rose, Landing pages orange, Ads cyan, Apps and Settings gray. The hue shows only on icons: the item's tile in the sidebar (items inside a section show their icon in the section's hue), the tile beside the page title, the icon boxes on its start screens (`HueBox`) and its drawings, whose lit part takes the hue on its wash (`src/components/app/Hue.tsx`). Hues never fill buttons, rows or text.

**Logos.** Networks and tools show their real logos (`NetworkLogo` in `src/components/app/NetworkLogo.tsx`, from Simple Icons): the mark in white on a tile in the brand's own color, or on an ink tile for a black mark. Brand colors are the one place a hex is allowed. Other tools fall back to `BrandLogo`.

**Motion.** Pages fade in at the calm speed, the page tile pops in, and cards with `lift` rise 1px on hover.

### Type

Aptos for text and Corbel for headings (`h1` to `h3`, `--font-head`), the same as the website. Both are Microsoft's and not ours to serve, so readers without them get free stand-ins from `src/app/fonts`: Hanken Grotesk for Aptos and Mukta for Corbel. Mono only for code, keys and ids; numbers use the text font with tabular figures (`.num`). The logo stays in Inter, and so do published landing pages (`src/app/page-look.css`).

| Role | Size and tracking | Weight |
| --- | --- | --- |
| Key numbers, setup titles | 34px, -0.04em (28px over a table, and on phones) | 700 |
| Page title, first-screen title | 22px, -0.028em | 700 |
| Settings page title | 18px, -0.02em | 700 |
| Card and section titles | 16px, -0.018em | 700 |
| Names in tables, picked labels | 14px | 600 |
| Body, cells, buttons and inputs | 14px | 400 to 500 |
| Labels, table headers, notes | 13px, sentence case | 400 to 500, `muted` |
| Tags, small print | 12px (11px in round counters and code tags) | 500 |

Nothing in the app sits between these sizes (`tests/textSizes.test.ts`). The app's root is 14px, so a rem class like
`h-9` is smaller than it looks: give heights and text in px.

### Shape

| Token | Value | Use |
| --- | --- | --- |
| `rounded-full` | 9999px | Avatars, dots, on/off switches, round icon buttons |
| `rounded-sm` | 6px | Buttons, chips, segmented controls, status tags (`Badge`) |
| `rounded-md` | 8px | Inputs, tabs, small controls |
| `rounded-lg`, `rounded-xl` | 10px, 12px | Cards, tables, menus |
| `rounded-2xl` | 16px | Setup pictures and first-screen frames |

### Depth

Raised things sit on a ring shadow in place of a border:

| Token | Use |
| --- | --- |
| `shadow-rest` | Cards, tables, the page panel |
| `shadow-hover` | A card under the pointer, the one frame a screen is about |
| `shadow-chip` | Search, small chips |
| `shadow-tile` | The open sidebar link, a picked segment |
| `shadow-picked` | A picked chip or card: a 1.5px black ring |
| `shadow-outline` | Secondary buttons |
| `shadow-input`, `shadow-input-hover` | Inputs and pickers |
| `shadow-primary` | The primary button |
| `shadow-focus` | Focus on buttons, links and other controls: a 1px black ring in a soft gray halo. Fill-in fields don't use it. |
| `shadow-menu`, `shadow-modal` | Menus, popovers and dialogs |

Each shadow points at a `--lift-*` variable with its own dark value: Tailwind writes a plain shadow into every class, so
a dark value set on `--shadow-*` itself never shows.

Dividers inside a card (table rows, a card's header) stay as `line` hairlines.

### Motion

| Token | Value |
| --- | --- |
| `quick` | 150ms, hover and color |
| `calm` | 280ms, things arriving |
| `slow` | 380ms |
| `ease-calm` | cubic-bezier(.4,0,.2,1) |
| `ease-out` | cubic-bezier(.22,1,.36,1) |

Things arrive with a short rise (opacity and 6px). Everything stops under `prefers-reduced-motion`.

---

## 2. Base parts (`src/components/app/ui.tsx`)

| Part | Look |
| --- | --- |
| `Button` | 6px corners, 34px with 14px text (30px and 13px small). Primary: black `brand` fill with `shadow-primary`. Ghost and danger: `card` with `shadow-outline`. |
| `IconButton` | 32px circle with a tooltip. |
| `Badge` | 6px tag, 22px tall, soft fill and deep text, optional dot. |
| `Input` | 36px, 8px corners, `shadow-input`; it keeps that look while typing, with no focus ring or outline (text fields, text areas and number fields across the app). |
| `Panel` | `card`, 12px corners, `shadow-rest`. |
| `Tabs` | 14px words; the picked one is bold with a 2px black underline, the rest muted. |
| `Segmented` | Gray 6px track; the picked one is a white tile. |
| `Select` | Given only its size, it gets the input's box, so a picker never shows as loose text. |
| `Toggle`, `Checkbox` | Black (`brand`) when on. |
| `Th`, `Td` | 40px gray 13px headers over a strong underline; 52px rows of 14px text on hairlines, the name in semibold, no column lines. |
| `Page` | The white page with a 64px header (title in full, actions on the right). `well` puts a report on `paper`. |
| `Loading` | A page, panel or list that loads: the mark's six slots as Hairline blocks, lifting in a wave in the middle, each lid lit in the section's hue as it rises (`Throbber.tsx`, `src/lib/hairline/wave.ts`). No gray bars. It fades in after 120ms, so a quick load shows nothing, and it carries on in step when a page's code is in and its data loads. The app opens on it too, larger. Inside a button or a row, `Spinner`. |
| `Empty`, `ToolIntro` | With `drawing`, a Hairline drawing (`Drawing.tsx`): `ToolIntro` on a tool's first screen, `Empty drawing="nomatch"` when a search or filter finds nothing. |

### Setup pages (`src/components/app/Wizard.tsx`)

Every setup is a page of its own (CLAUDE.md, Rule: pop-ups for small asks), always laid out the same way:

- **On top:** Back, the section's icon, what's being set up, then one short bar a step on the right.
- **On the left:** one title at 34px (28px on phones), bold, -0.035em, up to 480px wide. Inputs and pickers are
  44px (`SELECT`), buttons 40px, the next step first.
- **The title** is an action or a noun ("Enter your domain", "Choose recipients"), never a question.
- **On the right, the stage:** always there. A panel in the section's own wash (`--stage-tint`: 52% light, 100% dark;
  gray outside a section) holding a picture of what's being made. It shows from 880px of room (1040px beside wide
  work, at 36% of the page) and is hidden from screen readers, unless it holds a live preview (`stageLive`).
- **The pictures** (`WizardPictures.tsx`) are drawn from the answers so far, so a typed domain lands in an email's From
  line. Parts still to come are gray bars. Never put made-up names or numbers in one. A window (`MailPicture`,
  `InboxPicture`, `BrowserPicture`, `PeoplePicture`, `HtmlPicture`) runs off the right and bottom edges; an object
  (`KeyPicture`, `PersonPicture`, `EventsPicture`, `FlowPicture`, `ConnectPicture`) sits in the middle. A page that
  passes no picture gets `NamePicture`, their logo and company name.
- **Their logo and name** (`BrandLook.tsx`) go wherever a picture shows whose thing it is, never a made-up company or
  Claritia's own. The logo is their brand's (Settings, Brand). It sits on a white tile in both themes, or a black one
  when the logo itself is white. A logo that's a word stands alone, with no name beside it. Without a logo it's the
  first letter of their name. The company goes on a picture once.
- **Wide work** (a table to match, code to copy, a filter) keeps the stage, narrower. A real preview goes on it.
- **First-run setup** (`Welcome.tsx`) and an app asking for access (`OAuthApprove.tsx`) are the same page without the
  sidebar.

A setup's stage and a pop-up's strip are the only places a wash fills more than an icon tile.

### Pop-ups (`src/components/app/Popup.tsx`)

One answer, a confirm or a message (`Dialogs.tsx`): a 400px card (480px for several lines) in the middle of the window,
16px corners, `shadow-modal`, over `scrim`.

- **The strip on top** (132px) wears the section's wash and shows what it's about: a setup page's picture, small, which
  fills in as the answer is typed, or the action's icon on a white tile. A delete's is the rose wash.
- **Under it:** the title at 18px bold (an action or a noun: "Delete Order receipt"), one 14px line, the box when there's
  something to type, then Cancel and the action side by side, the same width. Where they don't fit they
  stack, the action on top.
- **It leaves** on Escape, Cancel, the X and a click outside; once something is typed, a click outside does nothing.
- **Motion:** in over 220ms from 96% of its size on `--ease-out`, its icon just after; out in 140ms. Still under reduced
  motion.

## 3. Shell

The soft gray shell (`shell`) holds the sidebar and the page, one white raised panel. Each page has a 64px header: the
title, actions on the right; the work area under it is white too, and reports sit on a `paper` well. Ask Tia's
box has a foot of its own under the page, so it never covers a row. The sidebar
follows `src/lib/nav.ts`: Chats, the Marketing pages, then Apps, Settings and the account at the bottom. On Chat and
Skills a second one, the same width behind a hairline, holds New chat, Skills and the chats in groups. Neither ever
opens over the page. The email, the theme and Sign out are in the account's menu, never loose icons. A row with pages
of its own shows them beside it on hover and under it on a click. The open link is a white tile with bold text; section
children are indented with no guide line, and only the chats hang from their group on one.

## 4. Mark and pictures

- **Mark:** the Slot, a green tile (`#0C8C5E`, 13px corners at 48px) holding six white time slots with one booked
  in solid white (`Mark` and `Logo` in `src/components/Logo.tsx`, `markSvg` for plain HTML). Under 20px it draws four
  bigger slots. Where there's no room for the name, like the folded sidebar, show the mark alone. Never recolor it,
  move the booked slot or redraw it. Every kit file (small, ink and white marks, lockups, app icon, avatar, favicon,
  link image) is in `claritia-site/assets/brand` and listed in its `BRAND.md`.
- **The Catch:** `src/components/app/Catch.tsx`, on the sign-in screen.
- **Drawings:** Hairline's line figures (github.com/lucasmarkes/hairline, MIT; the engine and eleven figures are in
  `src/lib/hairline`, with its notice). `src/components/app/drawings.ts` names the one for each screen: a dish for
  Domains, a belt for Transactional, a cabinet for the Inbox, a padlock for API keys, a plug for no account, a chart
  for no numbers, a magnifier for no matches, and Claritia's own skill figures for the rest. They move on their own until
  a pointer arrives, then answer it (`play={false}` where several stand together, like the plan shelf), rest off screen
  and stand still under reduced motion; the lit part wears the section's hue. They go on a tool's first screen (`ToolIntro drawing=`) and on a
  search or filter with no results (`Empty drawing="nomatch"`). A part that's empty on a screen with other content gets
  one short line and its button, never a drawing. A feature on a higher plan also gets one (`PlanLock.tsx`), in the
  hue of the part of the app it belongs to. The 3D pictures in `src/components/sketches` are no longer used.
- **AI:** Tia herself, always, never a sparkle: her face beside AI controls and where AI speaks (`src/components/app/Ai.tsx`, `Tia.tsx`).

## 5. Outside the app

tryclaritia.com uses the same tokens and adds the website parts: the off-white page (#fafaf5) with framed rails, the
floating pill nav, the blinking green tile field, the prompt with its green ring, and the dark bands. Forms, booking
pages and emails a customer builds use the customer's design system instead.

## 6. Charts

Every bar and line is drawn by `src/components/app/Chart.tsx` in one color, `data`: Claritia green, a step brighter in
dark. `tests/charts.test.ts` fails on a bar built by hand.

- **A bar earns its place** by showing how far along something is: toward a limit, a goal, the end of an import, or down
  a form's pages. A list of counts (countries, sources) has the numbers alone.
- **`Meter`:** fully round, in a track of the same color, pale (`data-soft`). 4px in tables, 6px beside words, 12px for
  Where people stop. Amber once a plan's limit is reached, red once a sync has to stop.
- **`LinePlot`:** a smooth 2px line that never overshoots a point (`src/lib/curve.ts`), a 10% fill, hairline guides and a
  dot on the latest point. The period before is a thin gray line.
- **Days as bars:** up to 22px wide with 4px tops and a 2px gap; a day with nothing keeps a small pale foot. Pointing at
  one fades the rest.
- Words and numbers beside a chart stay ink or gray, never green.
- **Cost:** $0 a month at Beta and at Growth.

## 7. Rules

- Use the tokens in `src/app/globals.css`, never a hex.
- Aptos for text, Corbel for headings, Inter for the logo.
- Buttons, chips and segmented controls have 6px corners, like status tags. Round icon buttons, on/off switches and avatars stay round. Status tags 6px, inputs 8px, cards 10 to 12px, dialogs 16px.
- Raised things use ring shadows; dividers inside them stay hairlines.
- Black is the one accent: one black primary button per view. Nothing open or picked is black (`tests/oneBlack.test.ts`). Green marks the logo, live states and charts only. No gradients. No emoji.
- Each section's hue colors only its icons (sidebar tile, page tile, start-screen icons, drawings). Real logos for networks and tools.
- **Field icons:** each field's heading starts with a gray 14px icon that fits its words (a globe for Domain, a key for API key). When the page's title names the field, the icon sits inside the box at 16px.
- Tia (a green chat bubble with a face) marks AI, always, never a sparkle: beside AI controls, where AI speaks, and small beside the name of anything she made (`AiTag`). `tests/tiaMark.test.ts` checks it.
- Nothing spills out of its box at any width: rows of buttons wrap, long words truncate (`tests/overflow.test.ts`).
- Kept: no `<select>` or browser pop-ups, minimal copy, the `ToolIntro` pattern, running cost on every build.

## 8. Product language

Claritia speaks in standard, professional product language on every screen, in emails, errors and the API docs.

- **Settings and sections are nouns:** "Availability", "Integrations", "Recipients", "Spam protection". Never a phrase ("Open and close") or a question ("Who gets it").
- **Buttons are verbs with an object:** "Select list", "Publish form", "Add recipient".
- **Errors say what happened, then what to do:** "This table no longer exists in Airtable. Select another."
- **No slang, idioms or chat:** no "pick", "gone", "stuff", "throwaway", "goes to", "hears about".
- `tests/productWords.test.ts` fails on the words below; `tests/noQuestions.test.ts` on a question mark. Messages raised in the database are worded in `src/lib/dbWords.ts`.

| Use | Not |
|---|---|
| Availability | Open and close |
| Integrations | Your tools |
| Spam protection | Junk |
| Consent | Permission |
| Conversion tracking | Measure your ads |
| Data management | Your answers |
| Submissions | Answers, fills |
| Contacts | People |
| Team member | Teammate, someone |
| Select, Single choice, Multiple choice | Pick, Pick one, Pick several |
| Publish | Go live, Make live |
| Create | Make |
| Image | Picture |
| Appearance, Design | Look |
| Recipients | Who gets it |
| Display condition | Who sees it |
| Assigned to, Destination | Goes to |
| Exclude | Leave out |
| Overdue | Late |
| Blocked by | Waits on |
| Disposable, invalid | Throwaway, made-up |
| No longer exists | Is gone |
| Unassigned, No one | Nobody |

### Forms' own words

What a visitor reads on a form is written like an established company wrote it: every template, default question, button
and thank-you (`tests/formVoice.test.ts`).

| Write | Not |
| --- | --- |
| How would you like to meet? | Meet how? |
| Which of these applied to you this year? | This year you had |
| Preferred appointment times | Pick a time |
| Contact information, Signature, Additional comments (page names) | You, Sign here, One last thing |
| Request appointment, Submit application (buttons) | Count me in, Send it |
| Your request has been received. We will contact you within one business day. | Got it! Talk soon |

A question is a whole question or a standard field name. Options are parallel nouns or short sentences. No exclamation
marks, slang, jokes or clipped questions.

## 9. Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Fonts (Hanken Grotesk, Mukta and Inter, OFL, served by the app) | $0 | $0 |
| Shadows, tokens and drawings (CSS and SVG in the repo) | $0 | $0 |
| Claude tokens | $0 | $0 |
| **Added per month** | **$0** | **$0** |
