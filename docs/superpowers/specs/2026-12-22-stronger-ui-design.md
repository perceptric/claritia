# A stronger look for the app: design

Approved 22 December 2026 from before and after pictures of Campaigns, Performance and Forms.

## Why
The app's text and boxes read as weak. Measured on the running app with sample data:
- 24 text sizes, most of them within 1px of each other (13px 443 times, 12.5px 300 times, 12px 287 times), and page titles at 15px, so nothing leads.
- The lightest gray is 2.5:1 on white, below the 4.5:1 minimum, in 258 places.
- Shell, page and cards are all pure white, held apart by a ring at 6% black.
- 2 to 4 solid black blocks a screen (open link, open tab, picked segment, Create, main button), so the main button doesn't stand out.
- Every hyphen is 40% wider than it should be, because all text is set in tabular numbers.

## Goals
- The page's title, its numbers and its one main button lead on every screen, in light and dark.
- Every word meets 4.5:1.
- First screens and "no matches" screens feel made, with Hairline's drawings answering the pointer.

## Not in this
- No new features, no changed flows, no moved buttons, no database or worker changes.
- Not the website, public forms, published landing pages, emails, or anything a customer's own visitors see.

## Approaches
1. **Shared parts first, then each screen (picked).** Tokens, then `ui.tsx`, the sidebar and tables, then what's left on each screen. Most screens change through about ten files.
2. An overlay stylesheet on top of today's classes. Quick (it made the pictures), but it fights every later change.
3. A new component library. Months of work for the same look.

## The look (brand guide version 6)
| Part | Now | New |
|---|---|---|
| Page title | 15px semibold | 22px, weight 650, in a 64px header |
| Card title | 14px | 16px, weight 650 |
| Text sizes | 24 | 12, 13, 14, 16, 18, 22, 34 (tiny marks inside pictures aside) |
| Key number | 28px | 34px |
| Table row | 44px, 13px | 52px, 14px, names in semibold |
| Shell, page | white, white | soft gray, white |
| Lightest text | 2.5:1 | 4.7:1 |
| Card ring | 6% | 11% |
| Open sidebar link | black | white tile with a ring, semibold |
| Open tab | black | ink with a 2px underline |
| Picked segment | black | white thumb |
| Create | black | white with a ring |
| Made by AI | lilac tag with "AI" | the sparkle alone, named for screen readers |

Black stays for the one main button, switches, checkboxes and focus.

## Hairline
`lucasmarkes/hairline` (MIT). Its engine is already in `src/lib/hairline` for Tia's skills, and the port matches the current release. Hairline also has figures drawn for empty states. Seven of them come in, with the notice kept, and take the static tile drawing's place together with seven of Claritia's own skill figures.

| Screen | Figure | From |
|---|---|---|
| No matches | A loupe over a blank sheet | Hairline `loupe` |
| No numbers yet | A chart with flat tabs where the bars would stand | Hairline `plot` |
| No accounts, no apps | A plug on the floor by its socket | Hairline `plug` |
| Inbox, records | A cabinet with an empty drawer out | Hairline `drawer` |
| Keys, Blocked | A padlock | Hairline `padlock` |
| Domains, Ads | A dish that follows the pointer | Hairline `dish` |
| Emails from your app | Crates on a belt through a gate | Hairline `slow` |
| Forms, Emails, Workflows, Calendar, Posts, Audiences, Blog | The matching skill's figure | Claritia |

The lit part takes the section's hue. Lines are heavier than on the skill cards. A figure rests until the pointer arrives and stays still under reduced motion. A part that's empty on a screen with other content still gets one short line and no drawing.

## Loose ends
Cut-off columns (Campaigns, Workflows), sidebar icons out of line, Tia's box over the last rows, and thin pages in Settings.

## Running cost
$0 a month at Beta (50 teams) and $0 a month at Growth (500 teams). Everything is styling and drawings in the browser. No service, no Claude calls, no server work.
