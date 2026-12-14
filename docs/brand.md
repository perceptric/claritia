# Claritia brand

**Version 4, 14 December 2026.** Claritia's look is taken from baseten.co's CSS and is shared with the website
(`BRAND.md` in `perceptric/claritia-site`). It replaces the Omniscient lab-notebook base. The tokens live in
`src/app/globals.css` (`@theme`); the helpers (`label-mono`, `card-head`, `section-head`, `marker`, `paper`, `frame`,
`lift`) live under it.

## The look

- White paper, black ink, grays with a faint green cast, square corners on everything, no shadows, no gradients.
- Gray-green fills (`canvas` #f1f5f0) mark table heads and card heads; `hover` is a step darker and the active nav item uses `line`. Hairlines are
  `line` #e3eae1. Working pages sit on `paper`: white with a fine dot texture.
- Geist for words (an open stand-in for Baseten's licensed Beausite), Geist Mono for labels and numbers. Headings
  at weight 400 with tight tracking. Controls at 400. No 600 or 700.
- Labels are Geist Mono capitals at 11px with +0.04em (`label-mono`). Card and section heads start with the "::"
  marker (four small squares).

## Color

| Token | Value | Use |
|---|---|---|
| `ink` | #000000 | Headings, primary buttons, active states, focus outline |
| `body`, `muted`, `faint` | #323432, #575d56, #a2ae9d | Text, labels, faint marks (faint is never for text people must read) |
| `panel`, `canvas`, `hover` | #ffffff, #f1f5f0, #e9efe7 | Surfaces, fills, hover (a step darker so it shows on fills too) |
| `line`, `line-strong` | #e3eae1, #c7d4c4 | Hairlines, strong lines and input hover |
| `brand` | #19e76e | The accent fill. Text on it is black, never white |
| `brand-ink` | #00782c | Green text on white |
| `brand-soft`, `brand-pale`, `brand-black` | #d7face, #ecf6ea, #213026 | Selected fills, washes, text on green |
| `fire` | #d5700b | The one thing that needs you now |
| status `-soft` / text | see `globals.css` | Light fill with a near-black text of the same family |

## Shape

- Square everything: containers, buttons, inputs, tags, menus, dialogs, avatars. Dots are small squares.
- No shadows. A floating menu or dialog gets a 1px 10% black edge.
- The primary button is black and lifts up and right on hover with two shaded sides (`lift`). Ghost buttons are white
  with a 10% black edge.
- The one box a screen is about gets an ink edge (`frame`).

## States

| State | Tag |
|---|---|
| Passed | green: `brand-soft` fill, `brand-black` text |
| Failed | red: `danger-soft` fill, deep red text |
| Healed | violet: `violet-soft` fill, near-black violet text |
| Cached, Skipped | gray: `line` fill, black text |
| Running | `brand` fill, black text |
| Flaky, Needs approval | gold: `warning-soft` fill, near-black gold text |

- **Failure verdicts**: `APP BUG` red, `FLAKY` gold, `SETUP` gray. Each comes with a one-line reason and a link to the
  step and video time.
- **Code**: YAML and terminal blocks sit in a black code window: keys in #3da6ff, strings in #19e76e, numbers in
  #ffbe4d.

## Logo

The mark in a green tile with black strokes (text on green is black): a check mark inside a viewfinder (four corner marks), for "see it pass".

## Words

Plain words, short sentences, sentence case, speak to the user as "you". No emoji.
