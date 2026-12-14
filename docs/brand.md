# Claritia brand

**Version 5, 14 December 2026.** Taken from baseten.co. Replaces version 4 (the calm zite.com look: Inter, pills,
soft ring shadows). tryclaritia.com follows the same system (`claritia-site`, its `BRAND.md` version 4.0).

In short: white panels on a gray-green shell, black ink, square corners, flat 1px edges and no soft shadows, Geist and
Geist Mono, a black primary button that lifts in 3D on hover, and one loud green (#19E76E) as the signal.

The mark is the **Slot**: a green tile of six time slots with one booked. The corner bracket stays Claritia's motif (the
Catch in `src/components/app/Catch.tsx`).

---

## 1. Tokens

All tokens live in `src/app/globals.css` under `@theme`, with dark values under `[data-theme="dark"]`. Screens use
tokens only, never a hex. Token names are the same as version 4; their values changed.

### Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `paper-deep`, `paper` | #f1f5f0 | #000000 | The shell, quiet wells, secondary buttons |
| `card` | #ffffff | #161716 | The page panel, cards, inputs, menus |
| `chip` | #e3eae1 | #323432 | Gray tags, the open sidebar item, secondary hover |
| `ink`, `text` | #000000 | #ffffff | Headings, titles and body text |
| `body` | #323432 | #e3eae1 | Paragraphs, nav items |
| `muted` | #575d56 | #a2ae9d | Labels, counts, second lines |
| `faint` | #a2ae9d | #575d56 | Hints and placeholders |
| `line`, `line-strong` | #e3eae1, #c7d4c4 | #323432, #575d56 | Edges and dividers |
| `brand`, `on-brand` | #000000, #ffffff | #ffffff, #000000 | The primary button |
| `signal`, `mint` | #19e76e | #19e76e | Green fills: the mark, live dots, toggles, the picked slot. Black text on it. |
| `signal-strong` | #009735 | #19e76e | Deeper green fills and lines |
| `signal-text` | #00782c | #19e76e | Green text on white |
| `signal-soft`, `signal-pale` | #d7face, #ecf6ea | dark greens | Selected rows, the open tab, Live tags |

The grays carry a faint green cast. Status pairs keep their names (a light fill and a deep text): `sage` green for
live and booked, `butter` gold for waiting and paused, `rose` red for errors, `sky` blue for kinds and information,
`lilac` purple for AI and tests. About 5% of a view is green. No gradients.

### Type

Geist for every word, Geist Mono for labels, code, keys and ids. Inter stays loaded only for the customer looks of
forms and booking pages.

| Role | Size and tracking | Weight |
| --- | --- | --- |
| Page title | 15 to 16px, -0.02em | 400 |
| Card titles | 16 to 18px, -0.02em | 400 |
| First-screen title | 40 to 48px, -0.03em | 400 |
| Stat | 24 to 28px, -0.02em | 400, tabular |
| Body, cells and UI | 13 to 14px, +0.01em | 400 |
| Label, table head, kicker | Geist Mono 11px capitals, +0.04em (`label-mono`) | 400, muted |

### Shape

Every corner is square: all `--radius-*` tokens are 0. Buttons, chips, tags, inputs, cards, menus, dialogs, avatars
and dots are squares or rectangles. Only a ring spinner stays round.

### Depth

No soft shadows. The shadow tokens draw a flat 1px edge:

| Token | Use |
| --- | --- |
| `shadow-rest`, `shadow-chip`, `shadow-input` | Cards, tables, the page panel, tabs, inputs (a `line` edge) |
| `shadow-outline`, `shadow-menu`, `shadow-modal` | Outline buttons, menus, popovers, dialogs (10% black edge) |
| `shadow-heavy` | The one frame a screen is about (an ink edge, `.frame`) |
| `shadow-focus` | Focus on buttons, links and controls: a 2px ink ring. Fill-in fields don't use it. |

Flat gray-green fills (`paper`, `chip`) do the work shadows used to do. `.wash` and `.dot-grid` lay the fine dot
texture (1px dots on a 5px grid) on empty canvases and first screens.

### Motion

| Token | Value |
| --- | --- |
| `quick` | 200ms, hover and color |
| `calm` | 280ms, things arriving |
| `slow` | 400ms, the button lift |
| `ease-lift` | cubic-bezier(.75,0,.1,.99) |
| `ease-calm`, `ease-out` | cubic-bezier(.4,0,.2,1), cubic-bezier(.22,1,.36,1) |

Everything stops under `prefers-reduced-motion`.

---

## 2. Base parts (`src/components/app/ui.tsx`)

| Part | Look |
| --- | --- |
| `Button` | Square, 36px (28px small), weight 400. Primary: black with `.key`, a 3D lift up and to the right on hover with shaded sides, and a small solid triangle in place of an arrow. Secondary: `paper` fill. Ghost: white with `shadow-outline`. |
| `IconButton` | 32px square with a tooltip. |
| `Badge` | Square tag, Geist Mono 10 to 11px capitals, light fill and deep text. |
| `Input` | 36px, square, white with a flat edge; no focus ring while typing. |
| `Panel` | `card`, square, `shadow-rest`. `.card-head` gives a gray-green mono heading with the "::" marker. |
| `Tabs` | Square chips; the open one is black with white text or `signal-soft`. |
| `Toggle`, `Checkbox` | Square; green fill when on, black mark on green. |
| `Th`, `Td` | 13px cells, mono capital headers, hairlines between rows. |

## 3. Shell

The gray-green shell (`paper-deep`) holds the side rail and the white page panel. Each page has a white header bar:
the title, its tabs, actions on the right. The rail shows section labels in mono capitals; the open item is a `chip`
fill with ink text.

## 4. Mark and pictures

- **Mark:** the Slot (`Mark` and `Logo` in `src/components/Logo.tsx`, `markSvg` for plain HTML), unchanged from
  version 4. Never recolor it, move the booked slot or redraw it. Kit files are in `claritia-site/assets/brand`.
- **The Catch:** `src/components/app/Catch.tsx`, on the sign-in screen.
- **Drawings:** `src/components/sketches/Sketch.tsx`, only on a screen with nothing else on it.
- **AI:** the sparkle (`src/components/app/Ai.tsx`).

## 5. Outside the app

tryclaritia.com uses the same tokens (`assets/site.css`). Forms, booking pages and emails a customer builds use the
customer's design system instead.

## 6. Rules

- Use the tokens in `src/app/globals.css`, never a hex.
- Geist for every word, Geist Mono for labels and code.
- Square corners everywhere. Flat edges, no soft shadows, no gradients, no emoji.
- The black button with the 3D lift is the one primary action. Green is the signal, about 5% of a view, with black
  text on it; green text on white uses `signal-text`.
- The sparkle marks AI. Anything AI made gets the "AI" tag.
- Nothing spills out of its box at any width: rows of buttons wrap, long words truncate (`tests/overflow.test.ts`).
- Kept: no `<select>` or browser pop-ups, minimal copy, the `ToolIntro` pattern, running cost on every build.

## 7. Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Fonts (Geist, Geist Mono and Inter, OFL, served by next/font) | $0 | $0 |
| Shadows, tokens and drawings (CSS and SVG in the repo) | $0 | $0 |
| Claude tokens | $0 | $0 |
| **Added per month** | **$0** | **$0** |
