# Claritia brand

**Version 5, 15 December 2026.** Omniscient's black and white (`docs/redesign-plan.md`). Replaces version 4 (the calm
style after zite.com: gray shell, dark gray button, green tabs and focus). The full guide, with every token, component preview and logo file, is the Claritia design
system: https://claude.ai/artifact/2ZKbX3ATfS3Fr7LnEVTUkA. tryclaritia.com follows the same guide (`claritia-site`,
its `BRAND.md`).

In short: Inter for every word at 13px, a white shell with the page as one white panel, soft ring shadows in place of
borders, and black as the one accent: the primary button, the open sidebar link, picked tabs and segments, switches and
checkboxes that are on, and focus. Claritia green stays for the mark and live states only.

The mark is the **Slot**: a green tile of six time slots with one booked. The corner bracket stays Claritia's motif (the
Catch in `src/components/app/Catch.tsx`).

---

## 1. Tokens

All tokens live in `src/app/globals.css` under `@theme`, with dark values under `[data-theme="dark"]`. Screens use
tokens only, never a hex. Old names still work and point at the new values.

### Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `shell` | #ffffff | #161614 | The shell under the sidebar and the page panel |
| `paper-deep` | #f5f5f5 | #161614 | Hover fills, quiet tracks |
| `paper` | #fafafa | #1a1a18 | Report wells (`Page well`), row hover |
| `card` | #ffffff | #1f1f1d | The page, cards, inputs, menus |
| `chip` | #ededed | #2c2c29 | Gray tags |
| `ink` | #0f0f0f | #f5f5f0 | Headings and titles |
| `text` | #171717 | #e8e8e3 | Body text and table cells |
| `body` | #333333 | #d9d9d4 | Nav items, secondary text on buttons |
| `muted` | #737373 | #9a9a95 | Labels, counts, second lines |
| `faint` | #a3a3a3 | #6b6b67 | Hints and placeholders, never words in a sidebar or a list to pick from |
| `line`, `line-strong` | #ebebeb, #d4d4d4 | #2c2c29, #3d3d39 | Dividers inside cards and tables |
| `brand`, `on-brand` | #0a0a0a, #ffffff | #f5f5f0, #171717 | The primary button, the open sidebar link, picked tabs and segments, switches and checkboxes that are on |
| `signal` | #0c8c5e | #0c8c5e | The mark and live lines |
| `signal-strong` | #0a7a52 | #0a7a52 | Green fills that carry white text (#0c8c5e on white is 4.3:1) |
| `signal-text`, `signal-soft` | #086444, #e3f4ec | #5fc79a, #12301f | Green text and its fill: Live tags |

Status pairs keep their names (a soft fill and a deep text): `sage` green for live and booked, `butter` orange for
waiting and paused, `rose` red for errors, `sky` blue for kinds and information, `lilac` purple for AI and tests.

Black is the one accent. Green only marks the logo and live states. Other hues only mean status. No gradients.

**Color by section.** Each sidebar item has its own hue (`hueOf` in `src/lib/nav.ts`, tokens `--color-<hue>` and `--color-<hue>-wash`): Chat lilac, Campaigns pink, Social sky, Audiences teal, Email amber, Workflows indigo, Forms sage, Scheduling rose, Landing pages orange, Ads cyan, Apps and Settings gray. The hue shows only on icons: the item's tile in the sidebar (items inside a section show their icon in the section's hue), the tile beside the page title, the icon boxes on its start screens (`HueBox`) and its drawings, whose plate takes the wash and whose signs take the hue (`src/components/app/Hue.tsx`). Hues never fill buttons, rows or text.

**Logos.** Networks and tools show their real logos (`NetworkLogo` in `src/components/app/NetworkLogo.tsx`, from Simple Icons): the mark in white on a tile in the brand's own color, or on an ink tile for a black mark. Brand colors are the one place a hex is allowed. Other tools fall back to `BrandLogo`.

**Motion.** Pages fade in at the calm speed, the page tile pops in, and cards with `lift` rise 1px on hover.

### Type

Inter for every word. Mono only for code, keys and ids; numbers use Inter with tabular figures (`.num`).

| Role | Size and tracking | Weight |
| --- | --- | --- |
| Page title (header bar) | 15px, -0.01em | 500 |
| Greeting and card titles | 16 to 18px, -0.01em | 500 |
| First-screen title | 38px, -0.035em | 500 |
| Stat | 22px, -0.02em | 500, tabular |
| Body, cells and UI | 13 to 14px | 400 to 450 |
| Label | 12 to 13px, sentence case | 400 to 500, muted |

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
| `shadow-chip` | Tabs, the open sidebar item, search, small chips |
| `shadow-outline` | Secondary buttons |
| `shadow-input`, `shadow-input-hover` | Inputs and pickers |
| `shadow-primary` | The primary button |
| `shadow-focus` | Focus on buttons, links and other controls: a 1px black ring in a soft gray halo. Fill-in fields don't use it. |
| `shadow-menu`, `shadow-modal` | Menus, popovers and dialogs |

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
| `Button` | 6px corners, 32px (28px small), 13px text. Primary: black `brand` fill with `shadow-primary`. Ghost and danger: `card` with `shadow-outline`. |
| `IconButton` | 32px circle with a tooltip. |
| `Badge` | 6px tag, 20px tall, soft fill and deep text, optional dot. |
| `Input` | 36px, 8px corners, `shadow-input`; it keeps that look while typing, with no focus ring or outline (text fields, text areas and number fields across the app). |
| `Panel` | `card`, 12px corners, `shadow-rest`. |
| `Tabs` | Small 6px chips; the picked one is black with white text, the rest muted with a gray hover. |
| `Segmented` | Gray 6px track with a black 6px thumb and white text. |
| `Toggle`, `Checkbox` | Black (`brand`) when on. |
| `Th`, `Td` | 36px gray 12px headers over a strong underline; 44px rows on hairlines, no column lines. |
| `Page` | The white page with a 48px header (title in full, actions on the right). `well` puts a report on `paper`. |
| `Empty`, `ToolIntro` | With `drawing`, the tile drawing (`Drawing.tsx`): `ToolIntro` on a tool's first screen, `Empty drawing="nomatch"` when a search or filter finds nothing. |

### Setup pages (`src/components/app/Wizard.tsx`)

Everything the app asks is a page of its own (CLAUDE.md, Rule: no pop-ups), always laid out the same way:

- **On top:** Back, the section's icon, what's being set up, then one short bar a step on the right.
- **On the left:** one title at 34px (28px on phones), weight 500, -0.03em, up to 480px wide. Inputs and pickers are
  44px (`SELECT`), buttons 40px, the next step first.
- **The title** is an action or a noun ("Enter your domain", "Choose recipients"), never a question. Confirms too:
  "Delete Order receipt", with Delete under it.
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
- **Confirms** (a delete, a message to read) sit in the middle of the page under the section's icon, with no stage.
- **First-run setup** (`Welcome.tsx`) and an app asking for access (`OAuthApprove.tsx`) are the same page without the
  sidebar.

This is the one place a wash fills more than an icon tile.

## 3. Shell

The white shell (`shell`) holds the sidebar and the page, one white raised panel. Each page has a 48px header: the
title, actions on the right; the work area under it is white too, and reports sit on a `paper` well. The sidebar
follows `src/lib/nav.ts`: Chat, then Audiences, Email, Workflows, Forms, Scheduling, Landing pages and Ads, with Apps
and Settings at the bottom. The open link is black with white text; section children are indented with no guide
line.

## 4. Mark and pictures

- **Mark:** the Slot, a green tile (`#0C8C5E`, 13px corners at 48px) holding six white time slots with one booked
  in solid white (`Mark` and `Logo` in `src/components/Logo.tsx`, `markSvg` for plain HTML). Under 20px it draws four
  bigger slots. Where there's no room for the name, like the folded sidebar, show the mark alone. Never recolor it,
  move the booked slot or redraw it. Every kit file (small, ink and white marks, lockups, app icon, avatar, favicon,
  link image) is in `claritia-site/assets/brand` and listed in its `BRAND.md`.
- **The Catch:** `src/components/app/Catch.tsx`, on the sign-in screen.
- **Drawings:** `src/components/app/Drawing.tsx`, Omniscient's line tiles: a tile with the tool's icon and an
  optional small second tile (`mini`). They go on a tool's first screen (`ToolIntro drawing=`) and on a search or
  filter with no results (`Empty drawing="nomatch"`). A part that's empty on a screen with other content gets one short
  line and its button, never a drawing. The older 3D drawings in `src/components/sketches` stay only where a screen
  has not moved to `Drawing` yet.
- **AI:** the sparkle beside AI controls, and Tia herself where AI speaks (`src/components/app/Ai.tsx`, `Tia.tsx`).

## 5. Outside the app

tryclaritia.com uses the same tokens and adds the website parts: the off-white page (#fafaf5) with framed rails, the
floating pill nav, the blinking green tile field, the prompt with its green ring, and the dark bands. Forms, booking
pages and emails a customer builds use the customer's design system instead.

## 6. Rules

- Use the tokens in `src/app/globals.css`, never a hex.
- Inter for every word.
- Buttons, chips and segmented controls have 6px corners, like status tags. Round icon buttons, on/off switches and avatars stay round. Status tags 6px, inputs 8px, cards 10 to 12px, dialogs 16px.
- Raised things use ring shadows; dividers inside them stay hairlines.
- Black is the one accent: one black primary button per view. Green marks the logo and live states only. No gradients. No emoji.
- Each section's hue colors only its icons (sidebar tile, page tile, start-screen icons, drawings). Real logos for networks and tools.
- **Field icons:** each field's heading starts with a gray 14px icon that fits its words (a globe for Domain, a key for API key). When the page's title names the field, the icon sits inside the box at 16px.
- The sparkle marks AI. Tia (a green chat bubble with a face) is who speaks. Anything AI made gets the "AI" tag.
- Nothing spills out of its box at any width: rows of buttons wrap, long words truncate (`tests/overflow.test.ts`).
- Kept: no `<select>` or browser pop-ups, minimal copy, the `ToolIntro` pattern, running cost on every build.

## 7. Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Fonts (Inter, OFL, Google Fonts) | $0 | $0 |
| Shadows, tokens and drawings (CSS and SVG in the repo) | $0 | $0 |
| Claude tokens | $0 | $0 |
| **Added per month** | **$0** | **$0** |
