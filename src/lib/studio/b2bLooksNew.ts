// Thirty more looks for companies that sell to companies (docs/b2b-forms.md, Styles): the same base as the first 24
// (b2bBase.ts), each with its own fields, its own way of showing a pick and one small detail that's only its. Browser
// and server.

import { BRIGHT, CHIPS, END, TIDY, TWO } from "./b2bBase.ts";

/** Picked answers filled with `bg`: words in `ink`, the mark turned around so it still shows. */
const fill = (bg: string, ink: string, line = bg, mark = ink) => `.choice:has(input:checked){border-color:${line};background:${bg};color:${ink}}
    :is(.choice) input:checked,.page .form-card.k-quiz .ask .choice input:checked{border-color:${mark};background:${mark};color:${bg}}`;
/** A page's name with nothing under it. */
const BARE = "padding-bottom:0;border-bottom:0";

export const NEW_B2B_LOOKS: Record<string, string> = {
  // All in one typewriter face, dark ruled boxes, an orange bar beside the title.
  datasheet: `${TIDY}
    h1.heading{padding-inline-start:14px;border-inline-start:4px solid var(--brand-2);letter-spacing:-.03em;line-height:1.25}
    [data-cl-step]>h2.heading{justify-content:flex-start;padding:7px 10px;border:1px solid var(--brand-text);background:var(--brand-text);color:#fff;font-size:13px}
    [data-cl-step]>h2.heading::after{margin-inline-start:auto;color:#fff}
    .label{font-size:13.5px;font-weight:600}
    .field,.choice{font-size:13.5px}
    .field:focus{border-color:var(--brand-primary);box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .page .choices{gap:0;padding:0 1px 1px 0}
    .choice{margin:0 -1px -1px 0}
    ${TWO}
    ${fill("var(--brand-text)", "#ffffff")}
    .page .form-card.k-tap .choice{margin:0}
    .page .bar{height:8px;border:1px solid var(--brand-text);border-radius:0;background:#fff}
    .btn,.btn-secondary{font-size:14px}`,

  // An evening sky: a short band of night to rose under the title, and picks in the same blend.
  aurora: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.08}
    h1.heading::after{content:"";display:block;width:88px;height:5px;margin-top:16px;border-radius:99px;background:linear-gradient(90deg,#141a45,var(--brand-2) 38%,var(--brand-3) 72%,var(--brand-4))}
    [data-cl-step]>h2.heading{${BARE};font-size:19px;font-weight:500;letter-spacing:-.015em}
    .field{min-height:48px;padding-inline:16px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-2);background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    ${CHIPS}
    .choice{padding:8px 18px 8px 13px;border-radius:99px;background:#fff;font-weight:500}
    ${fill("#2b2660", "#ffffff", "transparent", "#ffffff")}
    .choice:has(input:checked){background:linear-gradient(100deg,#1b1f52,#55307f) border-box #2b2660}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .page .bar{height:5px}
    .page .bar i{background:linear-gradient(90deg,#141a45,var(--brand-2) 45%,var(--brand-3) 80%,var(--brand-4))}
    .btn,.btn-secondary{min-height:48px;padding:0 26px;font-weight:500}`,

  // Every field and group of answers set in a double gray frame, like glass in a bezel.
  keystone: `${TIDY}
    h1.heading{letter-spacing:-.04em;line-height:1.04}
    [data-cl-step]>h2.heading{${BARE};font-size:18px;font-weight:700;letter-spacing:-.02em}
    .page .fields{gap:24px 18px}
    .field{width:calc(100% - 10px);margin:5px;border-color:transparent;box-shadow:0 0 0 1px var(--brand-line),0 1px 2px rgba(19,19,22,.08),0 0 0 5px var(--brand-soft),0 0 0 6px var(--brand-line)}
    .field:hover{border-color:transparent}
    .field:focus{border-color:transparent;box-shadow:0 0 0 1.5px var(--brand-2),0 0 0 5px color-mix(in srgb,var(--brand-2) 16%,#fff),0 0 0 6px color-mix(in srgb,var(--brand-2) 45%,#fff)}
    .page .choices{gap:5px;padding:5px;border:1px solid var(--brand-line);border-radius:calc(var(--brand-radius) + 5px);background:var(--brand-soft)}
    ${TWO}
    .choice{border-color:transparent;background:#fff;box-shadow:0 0 0 1px rgba(19,19,22,.07),0 1px 2px rgba(19,19,22,.08);font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-2);background:#fff;box-shadow:0 0 0 1px var(--brand-2),0 2px 6px rgba(19,19,22,.1);font-weight:600}
    :is(.choice,.check) input:checked,.page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .btn{background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0)),var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary),inset 0 1px 0 rgba(255,255,255,.2),0 2px 4px rgba(19,19,22,.3)}`,

  // A huge tight title, answers in a soft grid of pale cells, and the pick floats up on indigo shadows.
  halo: `${TIDY}
    h1.heading{letter-spacing:-.062em;line-height:.98}
    header .text{font-size:16.5px}
    [data-cl-step]>h2.heading{${BARE};font-size:20px;letter-spacing:-.03em}
    .field{min-height:48px;padding-inline:16px}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 10px 20px -8px rgba(60,50,190,.28),0 0 0 1px var(--brand-primary)}
    .page .choices{gap:2px}
    ${TWO}
    .choice{min-height:54px;padding-inline:16px;border-color:transparent;border-radius:3px;background:var(--brand-2);font-weight:500}
    .choice:hover{border-color:transparent;background:var(--brand-soft)}
    .choice:has(input:checked){z-index:1;border-color:transparent;border-radius:var(--brand-radius);background:#fff;color:var(--brand-primary);box-shadow:0 0 0 1px rgba(60,50,190,.1),0 2px 4px rgba(60,50,190,.1),0 14px 26px -8px rgba(60,50,190,.32);font-weight:600}
    .page .bar{height:4px}
    .btn,.btn-secondary{min-height:50px;padding:0 28px}
    .btn{box-shadow:0 24px 22px rgba(23,6,100,.04),0 8px 8px rgba(23,6,100,.09),0 2px 3px rgba(23,6,100,.2)}`,

  // Printer's marks: small typewriter labels, light corner squares on the button and on what's picked.
  cropmark: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.05em;line-height:1}
    header .text,.field,.choice,.check,.val,.pl,.bt,.xq,.rk{font-family:var(--brand-head)}
    .label{font-size:12px;letter-spacing:.03em;text-transform:uppercase}
    [data-cl-step]>h2.heading{padding:10px 0;border:solid var(--brand-line);border-width:1px 0;font-size:12.5px;font-weight:500;letter-spacing:.04em;text-transform:uppercase}
    .field{min-height:48px;font-size:15.5px}
    .field:focus{box-shadow:inset 0 0 0 1px var(--brand-2)}
    ${TWO}
    .choice{min-height:50px;font-size:15px}
    .choice:has(input:checked){border-color:var(--brand-2);background:conic-gradient(var(--brand-primary) 0 0) 0 0/7px 7px no-repeat,conic-gradient(var(--brand-primary) 0 0) 100% 0/7px 7px no-repeat,conic-gradient(var(--brand-primary) 0 0) 0 100%/7px 7px no-repeat,conic-gradient(var(--brand-primary) 0 0) 100% 100%/7px 7px no-repeat,#fff}
    .btn,.btn-secondary{min-height:52px;padding:0 34px;font-family:var(--brand-head);font-size:16px;font-weight:500}
    .btn{border-color:transparent;background:conic-gradient(rgba(255,255,255,.62) 0 0) 0 0/8px 8px no-repeat border-box,conic-gradient(rgba(255,255,255,.62) 0 0) 100% 0/8px 8px no-repeat border-box,conic-gradient(rgba(255,255,255,.62) 0 0) 0 100%/8px 8px no-repeat border-box,conic-gradient(rgba(255,255,255,.62) 0 0) 100% 100%/8px 8px no-repeat border-box,var(--brand-primary) border-box}`,

  // Warm and quick: round answers with a coral ring, and a dotted line under each page's name.
  kiln: `${TIDY}
    h1.heading{letter-spacing:-.036em;line-height:1.04}
    [data-cl-step]>h2.heading{padding-bottom:12px;border-bottom:0;background:radial-gradient(circle,var(--brand-hover) 0 1px,transparent 1.4px) 0 100%/7px 5px repeat-x;font-family:var(--brand-head);font-size:19px;font-weight:500;letter-spacing:-.018em}
    .field{border-color:var(--brand-line);box-shadow:0 1px 0 var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 3px var(--brand-soft)}
    ${CHIPS}
    .choice{padding:8px 17px 8px 12px;border-radius:99px;background:#fff;font-size:14px}
    .choice:has(input:checked){background:var(--brand-soft);box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:600}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .btn,.btn-secondary{padding:0 18px;font-weight:500}
    .btn{box-shadow:inset 0 0 0 1px rgba(0,0,0,.08),inset 0 1px 0 1px rgba(255,255,255,.22)}`,

  // A book serif and four stripes of sunset: under each page's name, on the bar, beside a pick.
  sundown: `${TIDY}
    h1.heading{letter-spacing:-.024em;line-height:1.08}
    [data-cl-step]>h2.heading{padding-bottom:15px;border-bottom:0;background:linear-gradient(180deg,var(--brand-2) 0 25%,var(--brand-3) 0 50%,var(--brand-4) 0 75%,var(--brand-5) 0) 0 100%/64px 8px no-repeat;font-family:var(--brand-head);font-size:23px;font-weight:500;letter-spacing:-.012em}
    .field{min-height:46px;box-shadow:0 1px 2px rgba(28,25,23,.05)}
    .field:focus{border-color:var(--brand-4);box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:50px;box-shadow:0 2px 6px rgba(28,25,23,.05)}
    .choice:has(input:checked){overflow:hidden;border-color:var(--brand-text);background:linear-gradient(90deg,var(--brand-2) 0 25%,var(--brand-3) 0 50%,var(--brand-4) 0 75%,var(--brand-5) 0) 100% 0/16px 100% no-repeat,#fff;font-weight:600}
    .page .form-card.k-quiz .ask .choice:has(input:checked){background:var(--brand-soft)}
    .page .bar{height:6px}
    .page .bar i{background:linear-gradient(90deg,var(--brand-2) 0 25%,var(--brand-3) 0 50%,var(--brand-4) 0 75%,var(--brand-5) 0)}
    .btn,.btn-secondary{min-height:46px}`,

  // Loud capitals in a wide black face, pink page names, and picks on midnight.
  headliner: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.02;text-transform:uppercase}
    [data-cl-step]>h2.heading{${BARE};font-family:var(--brand-head);font-size:16px;font-weight:400;letter-spacing:0;text-transform:uppercase;color:var(--brand-2)}
    .label{font-weight:600}
    .field{min-height:48px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:52px;padding-inline:16px;font-weight:600}
    ${fill("#0d0b28", "#ffffff", "#0d0b28", "var(--brand-3)")}
    .page .bar{height:8px}
    .page .bar i{background:linear-gradient(90deg,var(--brand-primary),var(--brand-2))}
    .btn,.btn-secondary{min-height:50px;padding:0 26px;font-weight:800}`,

  // Deep green outlines, round answers, and a mint ring around the button and every pick.
  canopy: `${TIDY}
    h1.heading{letter-spacing:-.02em;line-height:1.02}
    [data-cl-step]>h2.heading{padding:0 0 0 24px;border-bottom:0;background:linear-gradient(var(--brand-3),var(--brand-3)) 0 50%/14px 9px no-repeat;font-family:var(--brand-head);font-size:20px;font-weight:500;letter-spacing:-.01em}
    .field{min-height:48px;padding-inline:16px}
    .field:focus{box-shadow:0 0 0 3px var(--brand-2)}
    .page .choices{display:flex;flex-flow:row wrap;gap:12px}
    .choice{width:auto;padding:8px 20px 8px 14px;border-width:1.5px;border-color:var(--brand-text);border-radius:99px;background:#fff;font-weight:500}
    ${fill("var(--brand-primary)", "#ffffff", "var(--brand-primary)", "var(--brand-2)")}
    .choice:has(input:checked){box-shadow:0 0 0 3px var(--brand-2)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-width:1px;border-radius:var(--brand-radius)}
    .btn,.btn-secondary{min-height:48px;padding:0 26px;border-width:2px}
    .btn{box-shadow:0 0 0 3px var(--brand-2)}
    .btn-secondary{border-color:var(--brand-text)}`,

  // Fine and square, warm paper cards, and each answer's mark in a mint tile.
  vault: `${TIDY}
    h1.heading{letter-spacing:-.045em;line-height:1.02}
    [data-cl-step]>h2.heading{padding:14px;border:1px solid var(--brand-line);background:linear-gradient(90deg,var(--brand-field) 45%,transparent),repeating-linear-gradient(90deg,var(--brand-line) 0 1px,transparent 1px 14px),repeating-linear-gradient(0deg,var(--brand-line) 0 1px,transparent 1px 14px);font-family:var(--brand-head);font-size:18px;font-weight:500;letter-spacing:-.02em}
    [data-cl-step]>h2.heading::after{padding:0 6px;background:#fff}
    .field{min-height:48px}
    .field:focus{border-color:var(--brand-text);box-shadow:inset 0 -2px 0 var(--brand-3)}
    ${TWO}
    .choice{min-height:52px;padding-inline:12px;border-color:var(--brand-field);background:var(--brand-field)}
    .choice input,.page .form-card.k-quiz .ask .choice input{width:26px;height:26px;border:0;border-radius:2px;background:var(--brand-2);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--brand-3) 30%,transparent)}
    .choice input[type=radio]{border-radius:50%}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{background:var(--brand-3);color:#fff}
    .choice:has(input:checked){border-color:var(--brand-text);background:#fff;font-weight:600}
    .btn,.btn-secondary{min-height:48px}
    .btn-secondary{border-color:var(--brand-text)}`,

  // Tall capitals in forest green and one bright green for the button and every pick.
  sprint: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.008em;line-height:.96;text-transform:uppercase;color:var(--brand-2)}
    [data-cl-step]>h2.heading{${BARE};font-family:var(--brand-head);font-size:22px;font-weight:400;letter-spacing:0;text-transform:uppercase;color:var(--brand-2)}
    .label{font-weight:600}
    .field{min-height:52px;padding-inline:16px;font-size:16px;font-weight:500}
    ${CHIPS}
    .choice{padding:9px 20px 9px 14px;border-color:var(--brand-field);border-radius:99px;background:#eff0e9;font-weight:600}
    .choice:hover{border-color:var(--brand-line)}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-2)}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{color:var(--brand-primary)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .page .bar{height:7px}
    .btn,.btn-secondary{min-height:52px;padding:0 30px;font-size:16px}`,

  // Pale water fields with no lines and one bubblegum pink, for the button and the pick.
  blossom: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.028em;line-height:1.04}
    [data-cl-step]>h2.heading{align-items:center;justify-content:flex-start;padding:0;border-bottom:0;font-size:14px;font-weight:500}
    [data-cl-step]>h2.heading::before{content:"";order:1;flex:1;height:1px;margin-inline:4px;background:var(--brand-line)}
    [data-cl-step]>h2.heading::after{order:2}
    .field{min-height:50px;padding-inline:18px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-hover)}
    .page .choices{gap:0;padding:6px;border-radius:26px;background:var(--brand-field)}
    ${TWO}
    .choice{padding-inline:16px;border-color:transparent;border-radius:99px;background:transparent}
    .choice:hover{border-color:var(--brand-line)}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);font-weight:500}
    .choice input:checked{color:var(--brand-primary)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:18px}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-weight:500}`,

  // Drafted letters, stone cards with big corners, and picks in deep forest.
  lichen: `${TIDY}
    h1.heading{letter-spacing:-.045em;line-height:1}
    [data-cl-step]>h2.heading{${BARE};font-family:var(--brand-head);font-size:24px;font-weight:400;letter-spacing:-.03em}
    .field{min-height:50px;padding-inline:18px;border-color:var(--brand-line);background:#fff}
    .field:focus{box-shadow:0 0 0 1px var(--brand-primary)}
    .page .choices{gap:6px}
    ${TWO}
    .choice{min-height:58px;padding-inline:18px;border-color:var(--brand-field);border-radius:20px}
    ${END}
    ${fill("var(--brand-2)", "#ffffff", "var(--brand-2)", "#d8f0b8")}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-weight:500}`,

  // Small squares of yellow, orange and red step down beside the title; everything else is a ruled page.
  mosaic: `${TIDY}
    h1.heading{box-sizing:border-box;min-height:60px;padding-inline-end:76px;background:linear-gradient(var(--brand-2),var(--brand-2)) 100% 0/20px 20px no-repeat,linear-gradient(var(--brand-3),var(--brand-3)) calc(100% - 20px) 0/20px 20px no-repeat,linear-gradient(var(--brand-4),var(--brand-4)) calc(100% - 40px) 0/20px 20px no-repeat,linear-gradient(var(--brand-3),var(--brand-3)) 100% 20px/20px 20px no-repeat,linear-gradient(var(--brand-4),var(--brand-4)) calc(100% - 20px) 20px/20px 20px no-repeat,linear-gradient(var(--brand-4),var(--brand-4)) 100% 40px/20px 20px no-repeat}
    h1.heading{letter-spacing:-.036em;line-height:1.04}
    [data-cl-step]>h2.heading{padding:12px 0;border:solid var(--brand-line);border-width:1px 0;font-size:16px;font-weight:500}
    .field:focus{border-color:var(--brand-4);box-shadow:inset 0 0 0 1px var(--brand-4)}
    .page .choices{gap:0;padding:0 1px 1px 0}
    ${TWO}
    .choice{min-height:50px;margin:0 -1px -1px 0;background:#fff}
    .choice input{border-radius:0}
    .choice input[type=radio]{transform:rotate(45deg) scale(.86)}
    .page .form-card.k-quiz .choice input[type=radio]{transform:none}
    .choice input[type=radio]::before{width:7px;height:7px;border-radius:0}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-line)}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-4);background:var(--brand-4);color:#fff}
    .page .form-card.k-tap .choice{margin:0}
    .page .bar{height:8px;border-radius:0}
    .page .bar i{background:linear-gradient(90deg,var(--brand-4) 0 33.3%,var(--brand-3) 0 66.6%,var(--brand-2) 0)}
    .btn,.btn-secondary{min-height:48px;font-weight:500}`,

  // Very light and quiet, hairline shadows, and a small glowing orb on the title and on each pick.
  timbre: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.08}
    h1.heading::before{content:"";display:block;width:38px;height:38px;margin-bottom:16px;border-radius:50%;background:radial-gradient(circle at 32% 28%,#ffe2c4 0,var(--brand-2) 26%,var(--brand-3) 58%,#5a1020 100%)}
    [data-cl-step]>h2.heading{${BARE};font-family:var(--brand-head);font-size:21px;font-weight:400;letter-spacing:-.018em}
    .field{border-color:transparent}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:transparent;background:#fff;box-shadow:0 0 0 1px var(--brand-primary)}
    ${CHIPS}
    .choice{padding:8px 18px 8px 12px;border-color:transparent;border-radius:99px;background:#fff;box-shadow:0 0 0 .75px rgba(0,0,0,.2),0 1px 1px rgba(0,0,0,.04),0 2px 5px rgba(0,0,0,.05)}
    .choice:hover{border-color:transparent}
    .choice:has(input:checked){border-color:transparent;background:#fff;box-shadow:0 0 0 1.25px var(--brand-primary),0 4px 10px -2px rgba(0,0,0,.14)}
    .choice input{width:20px;height:20px}
    .choice input:checked{border-color:transparent;background:radial-gradient(circle at 32% 28%,#ffe2c4 0,var(--brand-2) 28%,var(--brand-3) 62%,#5a1020 100%) border-box;color:transparent}
    .page .form-card.k-quiz .ask .choice input:checked{color:#fff;background:var(--brand-primary)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .page .bar{height:2px}
    .btn,.btn-secondary{padding:0 22px;font-weight:500}`,

  // Small type on parchment, one sheet of answers with hairlines, nothing louder than the words.
  linen: `${TIDY}
    h1.heading{letter-spacing:-.022em;line-height:1.2}
    [data-cl-step]>h2.heading{${BARE};font-size:15px;font-weight:500;color:var(--brand-muted)}
    .page .fields{gap:18px 14px}
    .label{font-size:13.5px}
    .field{border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-hover);box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{gap:0;border-radius:var(--brand-radius);background:var(--brand-field)}
    .choice{padding-inline:14px;border-color:transparent;background:transparent;font-size:14px}
    .choice+.choice{box-shadow:0 -1px 0 var(--brand-soft)}
    ${END}
    .choice:hover{border-color:transparent}
    .choice:has(input:checked){border-color:transparent;background:var(--brand-soft);font-weight:500}
    .page .form-card.k-tap .choices{gap:8px;background:transparent}
    .page .form-card.k-tap .choice{background:var(--brand-field);box-shadow:none}
    .page .form-card.k-tap .choice:has(input:checked){background:var(--brand-soft);border-color:var(--brand-hover)}
    .page .bar{height:2px}
    .btn,.btn-secondary{padding:0 18px;font-size:14px;font-weight:500}`,

  // A bold serif in wine, blush fields, and picks as deep as the glass.
  burgundy: `${TIDY}
    h1.heading{letter-spacing:-.012em;line-height:1.06}
    [data-cl-step]>h2.heading{${BARE};font-size:12.5px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--brand-primary)}
    .label{font-weight:600}
    .field{min-height:48px;padding-inline:16px}
    .field:focus{border-color:var(--brand-2);background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:50px;padding-inline:16px;border-color:var(--brand-line);background:#fff}
    ${fill("var(--brand-2)", "#fff4f8", "var(--brand-2)", "#ffc2d4")}
    .page .bar{height:5px}
    .btn,.btn-secondary{min-height:50px;padding:0 26px}
    .btn{box-shadow:0 2px 4px rgba(57,10,26,.16)}`,

  // Answers as outlined cards standing on a dotted board.
  gridpoint: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.08}
    [data-cl-step]>h2.heading{${BARE};font-size:13px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--brand-2)}
    .field{min-height:46px;box-shadow:0 2px 0 var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 2px 0 var(--brand-primary)}
    .page .choices{gap:10px;padding:14px;border:1px solid var(--brand-line);border-radius:16px;background:radial-gradient(circle,#d5d1cc 0 .9px,transparent 1.3px) 0 0/11px 11px,var(--brand-soft)}
    ${TWO}
    .choice{border-color:var(--brand-primary);background:#fff;box-shadow:0 2px 0 var(--brand-hover);font-weight:500}
    .choice:hover{border-color:var(--brand-primary)}
    .choice:has(input:checked){background:#fff;box-shadow:inset 0 0 0 1px var(--brand-2),0 2px 0 var(--brand-2);border-color:var(--brand-2);font-weight:600}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .btn,.btn-secondary{padding:0 22px}
    .btn-secondary{border-color:var(--brand-primary);background:#fff;box-shadow:0 2px 0 var(--brand-hover)}`,

  // Thick black outlines, hard shadows, hot pink and violet: the loud one.
  voltage: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.02em;line-height:1.08}
    [data-cl-step]>h2.heading{align-self:flex-start;padding:7px 14px;border:2px solid var(--brand-text);border-radius:99px;background:var(--brand-3);font-size:14px;font-weight:700;color:var(--brand-text)}
    [data-cl-step]>h2.heading::after{padding-inline-start:10px;color:var(--brand-text)}
    .label{font-weight:500}
    .field{min-height:50px;border-color:var(--brand-text)}
    .field:hover{border-color:var(--brand-text)}
    .field:focus{border-color:var(--brand-text);box-shadow:4px 4px 0 var(--brand-2)}
    ${TWO}
    .page .choices{gap:10px}
    .choice{min-height:52px;border-color:var(--brand-text);background:#fff;font-weight:500}
    .choice:hover{border-color:var(--brand-text);background:var(--brand-soft)}
    ${fill("var(--brand-2)", "#ffffff", "var(--brand-text)", "var(--brand-3)")}
    .choice:has(input:checked){box-shadow:4px 4px 0 var(--brand-text)}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{color:var(--brand-text)}
    .page .bar{height:12px;border:2px solid var(--brand-text);background:#fff}
    .btn,.btn-secondary{min-height:52px;padding:0 28px;border-color:var(--brand-text);font-weight:700}
    .btn{box-shadow:4px 4px 0 var(--brand-text)}
    .btn:active{transform:translate(3px,3px);box-shadow:1px 1px 0 var(--brand-text)}`,

  // Numbered like a chart: a letter key at the end of each answer, blue where it counts.
  axis: `${TIDY}
    h1.heading{letter-spacing:-.034em;line-height:1.04}
    [data-cl-step]>h2.heading{padding:0 0 10px;border-bottom:0;background:linear-gradient(var(--brand-2),var(--brand-2)) 0 100%/88px 2px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 0 100%/100% 1px no-repeat;font-weight:600}
    .field{min-height:46px}
    .field:focus{border-color:var(--brand-2);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-2) 16%,transparent)}
    .page .choices{gap:6px;counter-reset:key}
    .choice{min-height:48px;border-color:var(--brand-soft);background:var(--brand-soft);counter-increment:key}
    .choice::after{content:counter(key,upper-alpha);margin-inline-start:auto;min-width:24px;box-sizing:border-box;padding:2px 6px;border:1px solid var(--brand-line);border-radius:5px;background:#fff;font-size:12px;line-height:18px;font-weight:600;text-align:center;color:var(--brand-muted)}
    .choice:has(input:checked){border-color:var(--brand-text);background:#fff;font-weight:600}
    .choice:has(input:checked)::after{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .choice input:checked{border-color:var(--brand-2);background:var(--brand-2)}
    .page .form-card.k-tap .choice::after,.page .form-card.k-quiz .choice::after{content:none}
    .page .bar i{background:var(--brand-2)}
    .btn,.btn-secondary{padding:0 22px}`,

  // A thin round title that runs from pine to violet, mint fields, and picks in lilac.
  heather: `${TIDY}
    h1.heading{background:linear-gradient(96deg,#0e3c3c 10%,var(--brand-2) 90%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;letter-spacing:-.034em;line-height:1.14}
    [data-cl-step]>h2.heading{padding-bottom:11px;border-bottom:1px solid;border-image:linear-gradient(90deg,var(--brand-primary),var(--brand-2)) 1;font-size:17px;font-weight:500}
    .field{min-height:48px;padding-inline:15px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{background:#fff;box-shadow:0 0 0 3px var(--brand-field)}
    ${TWO}
    .choice{min-height:50px;padding-inline:15px;border-color:var(--brand-line);background:#fff}
    .choice:has(input:checked){border-color:var(--brand-2);background:var(--brand-soft);font-weight:500}
    .choice input:checked,.page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .page .bar{height:5px}
    .page .bar i{background:linear-gradient(90deg,var(--brand-primary),var(--brand-2))}
    .btn,.btn-secondary{min-height:50px;padding:0 24px;font-size:13.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}`,

  // Wide letters, big soft corners, and a violet rim of light on the button and on each pick.
  amethyst: `${TIDY}
    h1.heading{letter-spacing:-.035em;line-height:1.08;font-stretch:125%}
    [data-cl-step]>h2.heading{padding:0 0 0 16px;border-bottom:0;background:linear-gradient(180deg,#c79bff,var(--brand-primary)) 0 50%/5px 20px no-repeat;font-family:var(--brand-head);font-size:16px;font-weight:600;font-stretch:125%;letter-spacing:-.02em}
    .field{min-height:50px;padding-inline:16px}
    .field:focus{background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:56px;padding-inline:16px;border-radius:14px;background:#fff;font-weight:500}
    .choice:has(input:checked){border:2px solid transparent;padding:7px 15px;background:linear-gradient(#faf6ff,#faf6ff) padding-box,linear-gradient(135deg,#cfa8ff,var(--brand-primary) 55%,#5a12b0) border-box #faf6ff;box-shadow:0 8px 18px -8px color-mix(in srgb,var(--brand-primary) 45%,transparent)}
    .page .bar{height:5px}
    .page .bar i{background:linear-gradient(90deg,#c79bff,var(--brand-primary))}
    .btn,.btn-secondary{min-height:52px;padding:0 28px}
    .btn{border:0;background:radial-gradient(120% 140% at 50% 0,rgba(255,255,255,.2),transparent 60%),var(--brand-primary);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28),0 0 0 1px var(--brand-primary),0 8px 18px -8px color-mix(in srgb,var(--brand-primary) 70%,transparent)}`,

  // Light and centered: outlined pills, black buttons, and one soft pink for the pick.
  daylight: `${TIDY}
    header{text-align:center}
    header .text{margin-inline:auto}
    h1.heading{letter-spacing:-.034em;line-height:1.08}
    [data-cl-step]>h2.heading{align-items:center;${BARE};font-family:var(--brand-head);font-size:22px;font-weight:300;letter-spacing:-.022em}
    .field{min-height:50px}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:48px;padding-inline:20px;border-color:var(--brand-hover);border-radius:99px}
    .choice:hover{border-color:var(--brand-text)}
    .choice:has(input:checked){border-color:var(--brand-text);background:var(--brand-soft);font-weight:500}
    .choice input{border-width:1px}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:16px}
    .page .nav{justify-content:center}
    .btn,.btn-secondary{min-height:48px;padding:0 28px;font-weight:500}
    .btn-secondary{border-color:var(--brand-hover)}`,

  // Sheets of paper: fields and answers lie on the page with real shadows, and a pick is marked in yellow.
  paperstack: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.06}
    [data-cl-step]>h2.heading{padding-bottom:9px;border-bottom:3px solid var(--brand-primary);font-size:18px;font-weight:800;letter-spacing:-.02em}
    .label{font-weight:600}
    .page .fields{gap:24px 18px}
    .field{min-height:48px;border-color:transparent;box-shadow:0 0 0 1px rgba(20,40,60,.09),0 1px 4px rgba(20,40,60,.1),0 7px 14px -7px rgba(20,40,60,.3)}
    .field:hover{border-color:transparent}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary),0 10px 18px -8px rgba(20,40,60,.4)}
    ${TWO}
    .page .choices{gap:12px}
    .choice{min-height:50px;border-color:transparent;background:#fff;box-shadow:0 0 0 1px rgba(20,40,60,.09),0 3px 0 -1px #fff,0 3px 0 0 rgba(20,40,60,.13),0 8px 12px -7px rgba(20,40,60,.28)}
    .choice:hover{border-color:transparent}
    .choice:has(input:checked){border-color:transparent;background:var(--brand-2);font-weight:600;transform:rotate(-.5deg)}
    .page .form-card.k-quiz .choice:has(input:checked){transform:none}
    .btn,.btn-secondary{min-height:48px;padding:0 24px}
    .btn-secondary{border-color:transparent;background:var(--brand-soft)}`,

  // Big light letters, soft sage wells, and a green glow that rises in the corner of what's picked.
  fern: `${TIDY}
    h1.heading{letter-spacing:-.04em;line-height:1}
    [data-cl-step]>h2.heading{${BARE};font-family:var(--brand-head);font-size:25px;font-weight:300;letter-spacing:-.03em}
    .field{min-height:52px;padding-inline:18px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);background:#fff}
    ${TWO}
    .choice{min-height:62px;padding-inline:18px;border-color:var(--brand-line);background:#fff}
    ${END}
    .choice:has(input:checked){background:radial-gradient(130% 190% at 100% 100%,color-mix(in srgb,var(--brand-2) 75%,#fff),transparent 58%),#f7fbf8;font-weight:500}
    .page .bar{height:4px}
    .page .bar i{background:linear-gradient(90deg,var(--brand-primary),var(--brand-2))}
    .btn,.btn-secondary{min-height:52px;padding:0 30px;border-width:2px;font-weight:600}
    .btn-secondary{border-color:var(--brand-text)}`,

  // Hair-thin title, lines in place of boxes, and a square blue button in capitals.
  meridian: `${TIDY}
    h1.heading{letter-spacing:-.045em;line-height:1.04}
    [data-cl-step]>h2.heading{padding:14px 0 0;border:0;border-top:1px solid var(--brand-text);font-size:12.5px;font-weight:500;letter-spacing:.08em;text-transform:uppercase}
    .page .fields{gap:26px 22px}
    .label{font-size:13.5px;color:var(--brand-muted)}
    input.field,select.field,output.field{padding-inline:0;border-width:0 0 1px;background-color:transparent;font-size:17px}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 1px 0 var(--brand-primary)}
    ${TWO}
    .page .choices{gap:0 22px}
    .choice{min-height:50px;padding:10px 0;border-width:0 0 1px;background:transparent;font-size:15.5px}
    .choice:has(input:checked){background:transparent;color:var(--brand-primary);box-shadow:0 1px 0 var(--brand-primary);font-weight:500}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{padding-inline:14px;border-width:1px}
    .page .form-card.k-tap .choices,.page .form-card.k-quiz .choices{gap:8px}
    .page .bar{border-radius:0}
    .btn,.btn-secondary{min-height:50px;padding:0 26px;font-size:13px;font-weight:500;letter-spacing:.07em;text-transform:uppercase}
    .page .xq>.xb .in.in,.page .xt .in.in{font-size:15px}`,

  // Violet running into ice blue behind each page's name, and shapes with one sharp corner.
  glacier: `${TIDY}
    h1.heading{letter-spacing:-.035em;line-height:1.05}
    [data-cl-step]>h2.heading{align-items:center;padding:13px 16px;border-bottom:0;border-radius:14px 14px 14px 2px;background:linear-gradient(96deg,var(--brand-2),var(--brand-3)) var(--brand-3);font-family:var(--brand-head);font-size:17px;font-weight:800;letter-spacing:-.015em}
    [data-cl-step]>h2.heading::after{color:var(--brand-text)}
    .label{font-weight:600}
    .field,.choice{border-radius:var(--brand-radius) var(--brand-radius) var(--brand-radius) 2px}
    textarea.field{border-radius:var(--brand-radius) var(--brand-radius) var(--brand-radius) 2px}
    .field{min-height:48px;padding-inline:15px}
    .field:focus{border-color:var(--brand-4);box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:52px;padding-inline:15px;font-weight:500}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:600}
    .page .bar{height:6px}
    .page .bar i{background:linear-gradient(90deg,var(--brand-4),#49c8e8)}
    .btn,.btn-secondary{min-height:50px;padding:0 26px;border-radius:12px 12px 12px 2px}`,

  // Pressed-in fields and a lit violet button, small and exact like a good app.
  iris: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.1}
    [data-cl-step]>h2.heading{align-items:center;justify-content:flex-start;gap:10px;padding:0;border-bottom:0;font-size:16px}
    [data-cl-step]>h2.heading::before{content:"";flex:none;align-self:center;width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,#9a8bf5,var(--brand-primary));box-shadow:inset 0 0 0 1px rgba(20,20,33,.14),inset 0 1px 0 rgba(255,255,255,.35)}
    [data-cl-step]>h2.heading::after{margin-inline-start:auto}
    .label{font-size:13.5px}
    .field{box-shadow:inset 0 1px 3px rgba(20,20,33,.13)}
    .field:focus{border-color:var(--brand-primary);box-shadow:inset 0 1px 2px rgba(20,20,33,.08),0 0 0 3px var(--brand-soft)}
    .page .choices{gap:6px}
    ${TWO}
    .choice{background:linear-gradient(180deg,#fff,#f6f5f9);box-shadow:0 1px 1px rgba(20,20,33,.05);font-size:14px;font-weight:500}
    .choice:has(input:checked){background:var(--brand-soft);box-shadow:inset 0 1px 3px rgba(60,45,160,.22);color:var(--brand-primary);font-weight:600}
    .btn{border-color:transparent;background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(255,255,255,0)) border-box,var(--brand-primary) border-box;box-shadow:inset 0 0 0 1px rgba(20,20,33,.18),inset 0 1.5px 1px rgba(255,255,255,.3),0 1px 3px rgba(60,45,160,.35)}`,

  // Layers in four colors: a stepped strip over the title, and a different one on each pick.
  strata: `${TIDY}
    h1.heading::before{content:"";display:block;width:180px;max-width:100%;height:22px;margin-bottom:18px;background:linear-gradient(var(--brand-primary),var(--brand-primary)) 0 100%/36px 10px no-repeat,linear-gradient(var(--brand-3),var(--brand-3)) 36px 100%/36px 16px no-repeat,linear-gradient(var(--brand-2),var(--brand-2)) 72px 100%/36px 22px no-repeat,linear-gradient(var(--brand-text),var(--brand-text)) 108px 100%/72px 16px no-repeat}
    h1.heading{letter-spacing:-.04em;line-height:1.04}
    [data-cl-step]>h2.heading{padding:0 0 10px;font-size:17px;font-weight:500}
    .field{min-height:48px;border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 14px 26px -12px color-mix(in srgb,var(--brand-primary) 50%,transparent)}
    .page .choices{gap:3px}
    ${TWO}
    .choice{--c:var(--brand-primary);min-height:50px;border-color:var(--brand-soft);background:var(--brand-soft)}
    .choice:nth-child(4n+2){--c:var(--brand-2)}
    .choice:nth-child(4n+3){--c:var(--brand-3)}
    .choice:nth-child(4n){--c:var(--brand-text)}
    .choice:has(input:checked){border-color:var(--c);background:linear-gradient(var(--c),var(--c)) 0 0/10px 100% no-repeat,#fff;padding-inline-start:23px;font-weight:600}
    .choice input:checked{border-color:var(--c);background:var(--c)}
    .page .bar{height:6px;border-radius:0}
    .btn,.btn-secondary{min-height:48px}`,

  // Navy and orange over a dotted map: the dots fade out beside each page's name.
  compass: `${TIDY}
    h1.heading{letter-spacing:-.036em;line-height:1.06}
    [data-cl-step]>h2.heading{padding:12px 0;border-bottom:0;background:linear-gradient(90deg,#fff 30%,transparent 62%,transparent 80%,#fff),radial-gradient(circle,var(--brand-3) 0 1.5px,transparent 1.9px) 0 0/7px 7px;font-size:18px}
    [data-cl-step]>h2.heading::after{padding:0 7px;border-radius:5px;background:#fff}
    .field{border-color:transparent;box-shadow:0 0 0 1px rgba(17,26,74,.16),0 1px 1px rgba(17,26,74,.06)}
    .field:hover{border-color:transparent;box-shadow:0 0 0 1px rgba(17,26,74,.34)}
    .field:focus{border-color:transparent;box-shadow:0 0 0 1.5px var(--brand-primary),0 5px 12px -3px rgba(17,26,74,.22)}
    ${TWO}
    .choice{min-height:48px;border-color:transparent;box-shadow:0 0 0 1px rgba(17,26,74,.13),0 1px 2px rgba(17,26,74,.07);font-weight:500}
    .choice:hover{border-color:transparent}
    ${fill("var(--brand-2)", "var(--brand-text)", "transparent", "var(--brand-text)")}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px rgba(0,0,0,.06),inset 0 -1px 0 rgba(0,0,0,.14),0 5px 12px -4px rgba(190,80,30,.5);font-weight:600}
    .page .bar i{background:var(--brand-2)}
    .btn{box-shadow:0 0 0 1px var(--brand-primary),0 2px 4px rgba(0,0,0,.25),inset 0 1px 0 rgba(255,255,255,.2)}`,
};
