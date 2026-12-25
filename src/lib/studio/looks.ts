// The 58 form styles' looks (docs/form-templates.md, Styles): how each one draws the title, labels, fields, choices and
// button, on top of the rules every style shares (styleCss.ts) and in its own colors and fonts
// (src/lib/forms/gallery/themes.ts). Plain CSS in the form's own classes, so a look is written once: the form wears it
// as it is, and the template cards and the website's template pages wear the same rules under their own class names
// (src/lib/forms/gallery/wear.ts). Browser and server.
//
// Writing one:
// - Colors, fonts, corners and widths come from --brand-*, so the Studio's Design tab keeps working on it.
// - A question is .q (a block's is .fl): its .label, then its .field, .choices or parts. Start with .page where the
//   form's own layout sets the same thing (.q, .fields, .choices, .nav, .bar).
// - Nothing goes behind the form (.page, .form-card), and there are no pictures.
// - A field in a look with its own box-shadow says what focus does. A choice whose mark is hidden shows its pick with
//   more than a color (a fill, a thick line, a mark).

/**
 * What the four styles for companies that sell to companies share (docs/b2b-forms.md): small even type, hairlines, one
 * dark color kept for the button and what's picked, and nothing drawn for decoration.
 */
const QUIET = `
    h1.heading{letter-spacing:-.022em;line-height:1.18}
    .page .form-card{gap:24px}
    header .text{font-size:15px}
    [data-cl-step]>h2.heading{padding-bottom:10px;border-bottom:1px solid var(--brand-line);font-size:16px;letter-spacing:-.005em;text-transform:none;color:var(--brand-text)}
    [data-cl-step]>h2.heading::after{font-family:var(--brand-font);font-size:12.5px;color:var(--brand-muted)}
    [data-cl-thanks] h2.heading{font-size:24px}
    .page .fields{gap:20px 16px}
    .label{font-size:14px}
    .q>legend.label{float:left;width:100%;margin:0 0 8px}
    .q>legend.label~*{clear:both}
    .page .help{font-size:13px}
    .field{font-size:14.5px}
    .field:focus{box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-primary) 14%,transparent)}
    .choice{font-size:14.5px}
    .choice input,.check input{width:16px;height:16px;border-color:var(--brand-faint)}
    .choice input::before{width:6px;height:6px}
    .choice input[type=checkbox]::before,.check input::before{width:10px;height:10px}
    .val{font-size:16px}
    .range::-webkit-slider-runnable-track{height:4px}
    .range::-moz-range-track{height:4px}
    .range::-moz-range-progress{height:4px}
    .range::-webkit-slider-thumb{width:20px;height:20px;margin-top:-8px;border-width:2px;border-radius:50%}
    .range::-moz-range-thumb{width:20px;height:20px;border-width:2px;border-radius:50%}
    .page .xg::before,.page .xg::after{top:20px;height:4px}
    .page .xg input::-webkit-slider-thumb{width:20px;height:20px;border-width:2px;border-radius:50%}
    .page .xg input::-moz-range-thumb{width:20px;height:20px;border-width:2px;border-radius:50%}
    .slide-ends{font-size:12.5px}
    .btn,.btn-secondary{min-height:44px;padding:0 20px;font-size:14.5px}
    .page .bar{height:3px}
    .page .form-card .price{border-color:var(--brand-line);background:var(--brand-soft)}
    .page .form-card .price output.field{font-size:24px;letter-spacing:-.02em}
    .page .form-card .say{font-size:18px;line-height:1.5}
    .page .form-card .say.say .field{border-bottom:1px solid var(--brand-muted);font-weight:500}
    .page .form-card.k-tap .choice{min-height:52px;flex-direction:row;align-items:center;justify-content:flex-start;padding:10px 14px;font-size:14.5px;font-weight:500}
    .page .form-card.k-tap .choice input:not([style]){margin-block:0}
    .page .xq{font-size:14.5px;font-weight:400}
    .page .xq+.xm{font-size:13.5px;font-weight:500;color:var(--brand-muted)}
    .page .form-card.k-quiz .ask>.label{font-size:15px}
    .page .form-card.k-quiz .ask>.label::before{background:var(--brand-soft);color:var(--brand-muted)}
    .page .form-card.k-quiz .ask .choice input{width:24px;height:24px;border:1px solid var(--brand-line);color:var(--brand-muted)}
    .page .form-card.k-quiz .ask .choice input::before{font-size:12px}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}`;

/** One style's look. */
export const LOOKS: Record<string, string> = {
  paper: ``,

  // Labels beside the answers, a rule over each row, and a red bar to send.
  swiss: `
    h1.heading{font-size:clamp(39px,8cqi,var(--brand-h1));letter-spacing:-.045em;line-height:.92}
    .page .fields{gap:0;border-bottom:var(--brand-bw) solid var(--brand-line)}
    .page .fields>*{border-top:var(--brand-bw) solid var(--brand-line);padding:8px 0;grid-column:1/-1}
    .label{font-weight:700}
    .q>legend.label{float:left;width:100%;margin:0}
    .page .mn .field{border-bottom:1px solid #d9d9d9}
    .field{border:0;padding-inline:0;background:transparent}
    .page :is(.xq>.in,.xg+* .in){border:1px solid var(--brand-line);padding-inline:8px}
    .field:focus{box-shadow:0 2px 0 var(--brand-primary)}
    .page .choices{gap:0}
    .choice{border:0;padding:4px 0;background:transparent}
    .choice:has(input:checked){background:transparent;font-weight:700}
    .choice input,.check input{border-radius:0;border-color:var(--brand-text)}
    .page .nav{gap:0}
    .page .nav .btn{flex:1;justify-content:space-between;min-height:56px;font-size:17px;font-weight:700}
    .btn::after{content:"\\2192"}
    @container (min-width:480px){
      :is(.q,.fl):has(>.label){display:grid;grid-template-columns:minmax(0,32%) minmax(0,1fr);column-gap:18px;align-items:start}
      :is(.q,.fl)>.label.label{grid-column:1;width:auto;padding-top:10px}
      :is(.q,.fl)>:not(.label){grid-column:2}
    }
    textarea.field{padding-inline:0}`,

  // Thick black lines, hard shadows and a highlighter over the title.
  neubrutalist: `
    h1.heading{line-height:1.2;letter-spacing:-.01em;text-decoration:underline var(--brand-primary) .92em;text-decoration-skip-ink:none;text-underline-offset:-.78em}
    .label{font-weight:700}
    .field{box-shadow:5px 5px 0 var(--brand-line);min-height:48px}
    .field:focus{border-color:var(--brand-line);background:#fffbd1;box-shadow:2px 2px 0 var(--brand-line)}
    .page .choices{display:flex;flex-flow:row wrap;gap:12px}
    .choice{width:auto;padding:8px 14px;font-weight:700}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){border-color:var(--brand-line);background:var(--brand-2);box-shadow:4px 4px 0 var(--brand-line)}
    .check input{border:3px solid var(--brand-line);border-radius:0}
    .check input:checked{background:var(--brand-line);color:#fff}
    .btn{border-color:var(--brand-line);box-shadow:5px 5px 0 var(--brand-line);font-family:var(--brand-head);font-weight:400;font-size:16px;min-height:50px;padding:0 26px}
    .btn:active{box-shadow:1px 1px 0 var(--brand-line)}
    .btn-secondary{border-color:var(--brand-line)}
    .rs span{-webkit-text-stroke:1.5px #000;color:#fff}`,

  // Gold rules and everything centred, like an invitation.
  deco: `
    header{text-align:center}
    h1.heading{border-top:5px double var(--brand-line);padding-top:18px;letter-spacing:0;line-height:1.1}
    [data-cl-step]>h2.heading{letter-spacing:.16em}
    .label{text-align:center;width:100%;font-size:12.5px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--brand-muted)}
    .page .help,.page .fields>.text,.page .fields>.heading{text-align:center}
    .field{border-width:var(--brand-bw) 0;text-align:center;font-size:18px;background:transparent}
    .field:focus{box-shadow:0 1px 0 var(--brand-primary),0 -1px 0 var(--brand-primary)}
    textarea.field{border-width:var(--brand-bw);text-align:start}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:10px}
    .choice{justify-content:center;text-align:center;padding:12px 12px 9px}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);border-color:var(--brand-primary);color:var(--brand-on-primary)}
    .page .nav{justify-content:center}
    .btn,.btn-secondary{padding:3px 34px 0;letter-spacing:.14em;text-transform:uppercase;font-size:13px}
    .btn{min-height:50px;border:0;clip-path:polygon(10px 0,calc(100% - 10px) 0,calc(100% - 10px) 7px,100% 7px,100% calc(100% - 7px),calc(100% - 10px) calc(100% - 7px),calc(100% - 10px) 100%,10px 100%,10px calc(100% - 7px),0 calc(100% - 7px),0 7px,10px 7px)}
    .btn:focus-visible{outline:2px solid var(--brand-on-primary);outline-offset:-7px}
    .page .rt,.page output.field{justify-content:center}
    .page .mn .field+.field{border-top-width:0}
    .page .cl-pick>span:first-child{flex:1;text-align:center}`,

  // Every answer in its own soft color, and a button you want to press.
  pastel: `
    h1.heading{letter-spacing:0}
    .label{font-weight:500;font-size:15.5px}
    .field{border-color:transparent;min-height:48px;padding:0 16px;background:var(--c,var(--brand-field))}
    .field:hover{border-color:transparent}
    .field:focus{border-color:var(--brand-primary);box-shadow:none}
    .page .fields>:nth-child(4n+1){--c:var(--brand-2)}
    .page .fields>:nth-child(4n+2){--c:var(--brand-3)}
    .page .fields>:nth-child(4n+3){--c:var(--brand-4)}
    .page .choices{display:flex;flex-flow:row wrap;gap:9px}
    .choice{width:auto;border-radius:999px;border-color:transparent;padding:8px 17px;font-weight:500;background:#e2dbff}
    .choice:nth-child(4n+2){background:#ffdce6}
    .choice:nth-child(4n+3){background:#d6f3dc}
    .choice:nth-child(4n){background:#ffe9b8}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){border-color:var(--brand-primary);background:#fff}
    .btn{border:0;font-size:17px;padding:0 30px;min-height:50px;box-shadow:0 5px 0 #4b3596}
    .btn:active{transform:translateY(4px);box-shadow:0 1px 0 #4b3596}
    .page .bar{height:8px;border-radius:0}`,

  // The label lives inside the box.
  midnight: `
    h1.heading{letter-spacing:-.03em}
    :is(.page .q,.fl):has(>.label~.field){align-self:start;gap:0;padding:9px 15px 0;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);transition:border-color .15s,box-shadow .15s}
    :is(.page .q,.fl):has(>.label~.field):hover{border-color:var(--brand-hover)}
    :is(.page .q,.fl):has(>.label~.field):focus-within{border-color:var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary)}
    .label:has(~.field){font-size:12px;font-weight:600;color:var(--brand-muted)}
    .label~.field{min-height:36px;padding:0 0 6px;border:0;border-radius:0;background:transparent}
    .label~.field:focus{border-color:var(--brand-primary);box-shadow:none}
    .label{font-weight:600}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice:has(input:checked){background:var(--brand-text);border-color:var(--brand-text);color:#fff}
    .choice:has(input:checked) input{background:#fff;border-color:#fff;color:var(--brand-text)}
    .btn{min-height:48px;padding:0 26px}`,

  // Peach fields, round chips and a wide button.
  coral: `
    h1.heading{letter-spacing:-.035em;line-height:1.02}
    .label{font-weight:600}
    .field{border-color:transparent;min-height:50px;padding:0 16px}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{border-color:var(--brand-primary);background:#fff;box-shadow:none}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;border-color:transparent;border-radius:999px;padding:8px 18px;font-weight:600}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);border-color:var(--brand-primary);color:var(--brand-on-primary)}
    .page .nav .btn{flex:1}
    .btn{min-height:54px;font-size:17px;font-weight:800}
    .page .bar{height:6px}`,

  // Thin lines, quiet choices, serif answers.
  japandi: `
    h1.heading{letter-spacing:-.01em;line-height:1.05}
    .page .fields{gap:28px 24px}
    .label{font-size:13.5px;font-weight:400;color:var(--brand-muted)}
    .field{border-width:0 0 var(--brand-bw);padding-inline:0;background:transparent;font-family:var(--brand-head);font-weight:500;font-size:21px}
    .field:focus{box-shadow:0 1px 0 var(--brand-primary)}
    textarea.field{font-size:20px}
    .page .choices{gap:0}
    .choice{border:0;background:transparent;padding:6px 0;font-family:var(--brand-head);font-weight:500;font-size:20px}
    .choice:has(input:checked){background:transparent;font-weight:600}
    .choice input{width:15px;height:15px;border-width:1px;border-color:var(--brand-primary)}
    .btn{padding:0 38px;font-weight:400;font-size:15px;min-height:48px}
    .page .bar{height:2px}
    textarea.field{padding-inline:0}`,

  // Numbered questions between thin lines, and a red link to send.
  editorial: `
    h1.heading{line-height:1.05;letter-spacing:-.01em}
    .page .fields{counter-reset:q;gap:26px 30px}
    .page .fields>*{position:relative;padding-inline-start:38px}
    .page .fields>.half{padding-inline-start:38px}
    :is(.q,.fl)>.label{font-family:var(--brand-head);font-size:20px;line-height:1.3;color:var(--brand-text)}
    :is(.q,.fl)>.label::before{counter-increment:q;content:counter(q);position:absolute;inset-inline-start:0;top:-3px;font-size:26px;line-height:1.3;color:var(--brand-primary)}
    .field{border-width:0 0 var(--brand-bw);padding-inline:0;background:transparent;font-size:17px}
    .field:focus{box-shadow:0 1px 0 var(--brand-primary)}
    .page .choices{gap:0}
    .choice{border:0;background:transparent;padding:4px 0;font-size:16.5px}
    .choice:has(input:checked){background:transparent;color:var(--brand-primary);font-weight:600}
    .btn{border-width:0 0 2px;border-radius:0;background:transparent;color:var(--brand-primary);padding:0;font-size:18px}
    .btn-secondary{border:0;padding:0;margin-inline-end:18px;font-size:16px;font-weight:400}
    .page .bar{height:2px}
    textarea.field{padding-inline:0}`,

  // The three shapes, primary colors and one very thick line.
  bauhaus: `
    h1.heading{text-transform:lowercase;letter-spacing:-.03em;line-height:1}
    .label{font-size:16px}
    .field{border-width:0 0 var(--brand-bw);padding-inline:0;background:transparent;font-size:19px;font-weight:500}
    .field:focus{box-shadow:none}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:16px 12px}
    .choice{flex-direction:column;justify-content:flex-start;gap:9px;padding:6px 2px;border:0;background:transparent;text-align:center;font-weight:500;line-height:1.25}
    .choice input{width:54px;height:54px;border:0;background:var(--brand-2);color:#fff}
    .choice:nth-child(3n+2) input{background:var(--brand-primary);border-radius:0}
    .choice:nth-child(3n) input{background:var(--brand-3);border-radius:0;clip-path:polygon(50% 0,100% 100%,0 100%);color:#111}
    .choice input::before{width:22px;height:22px}
    .choice:nth-child(3n) input::before{transform:translateY(9px)}
    .choice:has(input:checked){background:transparent;font-weight:800;text-decoration:underline 3px;text-underline-offset:4px}
    .check input{border-radius:0;border:2px solid var(--brand-text)}
    .btn{border:0;font-weight:800;font-size:20px;text-transform:lowercase;min-height:58px;padding:0 34px}
    .btn-secondary{border-width:3px;font-weight:800;text-transform:lowercase;min-height:58px;font-size:18px}
    .page .bar{height:8px}
    textarea.field{padding-inline:0}`,

  // A prompt before each question, and boxes made of brackets.
  terminal: `
    h1.heading{letter-spacing:-.01em}
    .label{font-weight:500}
    :is(.q,.fl)>.label::before{content:"> ";color:var(--brand-primary);font-weight:600}
    .page .field{margin-inline-start:2ch;width:calc(100% - 2ch)}
    .page :is(.help,.hp,.rt,.gw){margin-inline-start:2ch}
    .field{border-width:0 0 var(--brand-bw);border-style:dashed;padding-inline:0;background:transparent;caret-color:var(--brand-primary);caret-shape:block}
    .field:focus{border-style:solid;box-shadow:0 1px 0 var(--brand-primary)}
    .page .choices{gap:0;margin-inline-start:2ch}
    .choice{border:0;background:transparent;padding:2px 0;gap:1ch;min-height:44px}
    .choice input,.check input{width:3ch;height:auto;border:0;background:transparent;color:var(--brand-text);font:inherit;margin:0}
    .choice input::before,.check input::before{content:"[ ]";display:block;width:auto;height:auto;background:none;clip-path:none;transform:none;opacity:1;white-space:pre}
    .choice input:checked::before,.check input:checked::before{content:"[x]"}
    .choice input:checked,.check input:checked{background:transparent;color:var(--brand-primary)}
    .choice:has(input:checked){background:transparent;color:var(--brand-primary);font-weight:600}
    .btn{border:1.5px dashed var(--brand-primary);background:transparent;color:var(--brand-primary);padding:0 18px}
    .btn::before{content:"["}
    .btn::after{content:"]"}
    .btn:hover{background:var(--brand-soft);opacity:1}
    .btn-secondary{border:0;padding-inline:0 14px}
    textarea.field{padding-inline:0}`,

  // Three rings around every answer.
  seventies: `
    h1.heading{color:var(--brand-primary);letter-spacing:0;line-height:1.02}
    .label{font-weight:700;font-size:14px;margin-inline-start:8px}
    .label:has(~:is(.gw,.xs,.xr,.xf,.rt)),.slide-top .label{margin-inline-start:0}
    .page .fields{gap:24px 16px}
    .page .help{margin-inline-start:8px}
    .page .field{width:calc(100% - 26px);margin:11px 13px}
    .field{min-height:44px;padding:0 18px;border:0;box-shadow:0 0 0 3px var(--brand-primary),0 0 0 5px #fff,0 0 0 8px var(--brand-2),0 0 0 10px #fff,0 0 0 13px var(--brand-3)}
    .field:focus{background:var(--brand-soft);box-shadow:0 0 0 5px var(--brand-primary),0 0 0 8px var(--brand-2),0 0 0 13px var(--brand-3)}
    textarea.field{border-radius:22px;padding:14px 18px}
    .page .choices{display:flex;flex-flow:row wrap;gap:9px}
    .choice{width:auto;border-radius:999px;background:var(--brand-soft);padding:9px 17px}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-2);box-shadow:0 0 0 2px #fff,0 0 0 4px var(--brand-3)}
    .btn{border:0;font-family:var(--brand-head);font-weight:400;font-size:20px;padding:0 32px;min-height:52px}
    .btn-secondary{border-width:2px;border-color:var(--brand-3)}
    .page .bar{height:8px}`,

  // Drawn with a pen: nothing quite straight.
  handdrawn: `
    h1.heading{letter-spacing:0;line-height:1;text-decoration:underline var(--brand-2) .38em;text-decoration-skip-ink:none;text-underline-offset:-.2em}
    .label{font-size:20px;font-weight:400}
    .text{font-size:18.5px}
    .page .fields{font-size:18px}
    .page .help{font-size:16.5px}
    .field{border-radius:255px 18px 225px 18px/18px 225px 18px 255px;min-height:48px;padding:0 17px;font-size:19px}
    textarea.field{border-radius:255px 18px 225px 18px/18px 225px 18px 255px;padding:12px 17px}
    .field:focus{box-shadow:none;background:#fffbe9}
    .page .choices{gap:2px}
    .choice{border:0;background:transparent;padding:4px 0;font-size:19px;min-height:44px}
    .choice:has(input:checked){background:transparent}
    .choice input,.check input{width:22px;height:22px;border:2px solid var(--brand-line);border-radius:7px 4px 8px 3px/4px 8px 3px 7px;overflow:visible}
    .choice input:checked,.check input:checked{background:transparent;border-color:var(--brand-line);color:var(--brand-primary)}
    .choice input::before,.check input::before{width:27px;height:27px;border-radius:0;background:currentColor;clip-path:polygon(4% 52%,17% 41%,37% 66%,86% 2%,100% 11%,40% 94%);transform:translate(4px,-5px)}
    .check{font-size:18px}
    .btn,.btn-secondary{border-radius:225px 20px 255px 18px/18px 255px 20px 225px;font-weight:400;font-size:22px;padding:0 30px;min-height:50px}
    .btn-secondary{border:2px solid var(--brand-line)}
    .page .bar{height:7px;border-radius:0}`,

  // Pale fields on a blue baseline, and choices in one list.
  tide: `
    .label{font-weight:500}
    .field{border:0;border-bottom:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius) var(--brand-radius) 0 0;min-height:50px;padding:0 15px}
    .field:focus{background:var(--brand-soft);box-shadow:0 1px 0 var(--brand-primary)}
    textarea.field{border-radius:var(--brand-radius) var(--brand-radius) 0 0}
    .page .choices{gap:0;border:1.5px solid #b8d5f3;border-radius:var(--brand-radius);overflow:hidden}
    .choice{border:0;border-radius:0;background:#fff;padding:10px 15px;min-height:48px}
    .choice+.choice{border-top:1px solid #d3e4f5}
    .choice input{order:2;margin-inline-start:auto}
    .choice:has(input:checked){background:var(--brand-field);font-weight:500}
    .btn{min-height:50px;padding:0 28px}`,

  // Navy and pink that don't quite line up.
  risograph: `
    h1.heading{font-size:clamp(23px,8cqi,var(--brand-h1));letter-spacing:-.03em;line-height:1;text-shadow:3px 3px 0 var(--brand-2)}
    .label{font-weight:700}
    .field{box-shadow:4px 4px 0 var(--brand-2);min-height:46px}
    .field:focus{border-color:var(--brand-primary);box-shadow:-4px 4px 0 var(--brand-2)}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:11px}
    .choice{font-weight:500}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);color:var(--brand-on-primary);box-shadow:4px 4px 0 var(--brand-2)}
    .check input{border-radius:0;border:2px solid var(--brand-line)}
    .btn{font-family:var(--brand-head);font-weight:800;font-size:18px;min-height:52px;padding:0 28px;box-shadow:5px 5px 0 var(--brand-2)}
    .btn-secondary{border-color:var(--brand-line)}
    .page .bar{height:8px;background:var(--brand-2)}`,

  // Questions as the cells of a painting.
  destijl: `
    h1.heading{text-transform:uppercase;letter-spacing:0;line-height:.92}
    h2.heading{text-transform:uppercase;letter-spacing:.01em;font-size:26px}
    .page .fields{gap:var(--brand-bw);margin:var(--brand-bw)}
    .page .fields>*{padding:13px 16px;background:#fff;box-shadow:0 0 0 var(--brand-bw) var(--brand-line)}
    .page .fields>:nth-child(5n+2){background:var(--brand-2)}
    .page .fields>.heading{margin:0}
    .error{color:#8c1d10}
    .label{font-size:13.5px;color:var(--brand-text)}
    .q>legend.label{float:left;margin:0}
    .page .mn .field{border-bottom:3px solid var(--brand-line)}
    .field{border:0;padding:0;min-height:44px;background:transparent;font-family:var(--brand-head);font-size:28px;letter-spacing:.02em}
    .field:focus{box-shadow:0 3px 0 var(--brand-3)}
    .page :is(.xq>.in,.xg+* .in){border:3px solid var(--brand-line);padding:0 8px;font-size:22px}
    textarea.field{padding:4px 0;min-height:96px;line-height:1.15}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;border-width:3px;background:#fff;padding:4px 14px;font-weight:600}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-3);border-color:var(--brand-line);color:#fff}
    .check input{border:3px solid var(--brand-line);border-radius:0}
    .page .nav{margin:var(--brand-bw)}
    .page .nav .btn{flex:1;justify-content:space-between}
    .btn{border:0;box-shadow:0 0 0 var(--brand-bw) var(--brand-line);font-family:var(--brand-head);font-weight:400;font-size:32px;text-transform:uppercase;min-height:76px;padding:4px 18px 0}
    .btn::after{content:"\\2192"}
    .btn-secondary{border-width:0;box-shadow:0 0 0 var(--brand-bw) var(--brand-line);font-family:var(--brand-head);font-size:26px;text-transform:uppercase;min-height:76px;font-weight:400;padding-top:4px;margin-inline-end:var(--brand-bw)}
    .page .bar{height:12px;border-radius:0;background:var(--brand-2)}`,

  // A soft glow around everything.
  lilac: `
    .label{font-weight:700}
    .field{min-height:48px;padding:0 15px;font-weight:500;box-shadow:0 0 0 4px #f3effe}
    .field:focus{box-shadow:0 0 0 5px #d9ccff}
    .choice{min-height:48px;padding:10px 15px;font-weight:500;box-shadow:0 0 0 4px #f3effe}
    .page .choices{gap:14px}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice:has(input:checked){background:#fff;box-shadow:0 0 0 5px #d9ccff}
    .btn{min-height:50px;padding:0 28px;font-weight:700;box-shadow:0 0 0 5px #d9ccff;border:0}
    .btn-secondary{min-height:50px;font-weight:700;margin-inline-end:8px}`,

  // Yellow slabs and very big words.
  poster: `
    h1.heading{text-transform:uppercase;letter-spacing:-.01em;line-height:1}
    h2.heading{text-transform:uppercase}
    .label{font-family:var(--brand-head);font-weight:400;font-size:17px;letter-spacing:.02em;text-transform:uppercase}
    .field{min-height:54px;padding:0 15px;font-size:18px;font-weight:700}
    .field:focus{border-color:#000;box-shadow:none}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:6px}
    .choice{min-height:54px;padding:8px 15px;font-weight:700}
    .choice input{border-color:#000;border-radius:0;border-width:2px;background:transparent}
    .choice:has(input:checked){background:#000;border-color:#000;color:var(--brand-on-primary)}
    .choice:has(input:checked) input{background:var(--brand-on-primary);border-color:var(--brand-on-primary);color:#000}
    .page .nav .btn{flex:1}
    .btn{font-family:var(--brand-head);font-weight:400;font-size:28px;text-transform:uppercase;min-height:72px}
    .btn-secondary{border:3px solid #000;font-family:var(--brand-head);font-weight:400;font-size:20px;text-transform:uppercase;min-height:72px}
    .page .bar{height:10px;border-radius:0}`,

  // Every question a figure in a field guide, with a leaf to tick.
  botanical: `
    h1.heading{letter-spacing:-.01em;line-height:1.05;color:var(--brand-primary)}
    .page .fields{counter-reset:q;gap:26px 24px}
    :is(.q,.fl)>.label{font-size:19px;font-weight:500}
    :is(.q,.fl)>.label::before{counter-increment:q;content:"Fig. " counter(q) "\\2002";font-style:italic;color:var(--brand-primary)}
    .text{font-size:18px}
    .page .fields{font-size:17px}
    .page .help{font-size:15.5px}
    .field{border-width:0 0 2px;border-style:dotted;padding-inline:0;background:transparent;font-size:19px}
    .field:focus{border-style:solid;box-shadow:none}
    .page .choices{gap:0}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:20px}}
    .choice{border:0;background:transparent;padding:6px 0;font-size:18px}
    .choice input,.check input{width:19px;height:19px;border-color:var(--brand-primary);border-radius:0 100% 0 100%}
    .choice input::before,.check input::before{content:none}
    .choice:has(input:checked){background:transparent;font-style:italic}
    .check{font-size:17px}
    .btn,.btn-secondary{font-size:18px;font-weight:500;font-variant:small-caps;letter-spacing:.05em;padding:0 30px;min-height:48px}
    .page .bar{height:2px}
    textarea.field{padding-inline:0}`,

  // Candy stripes around the answers.
  memphis: `
    h1.heading{letter-spacing:-.01em;line-height:1.08;text-shadow:3px 3px 0 var(--brand-3)}
    .label{font-weight:700}
    .field{border:7px solid var(--brand-line);border-image:repeating-linear-gradient(-45deg,var(--brand-primary) 0 7px,#fff 7px 14px) 7;min-height:54px;padding:0 11px}
    .field:focus{border-image:repeating-linear-gradient(-45deg,var(--brand-text) 0 7px,var(--brand-3) 7px 14px) 7;border-color:var(--brand-text);box-shadow:none}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px}
    .choice{border-color:var(--brand-line);padding:9px 13px;font-weight:500}
    .choice input{width:20px;height:20px;border:0;border-radius:50%;background:var(--brand-2);color:#17121f}
    .choice:nth-child(3n+2) input{background:var(--brand-primary);border-radius:0;transform:rotate(45deg) scale(.84)}
    .choice:nth-child(3n+2) input::before{transform:rotate(-45deg)}
    .choice:nth-child(3n) input{background:var(--brand-3);border-radius:0}
    .choice:has(input:checked){background:var(--brand-soft);border-color:var(--brand-line);font-weight:700}
    .check input{border:3px solid var(--brand-line);border-radius:0}
    .btn{border-color:var(--brand-line);box-shadow:6px 6px 0 var(--brand-2);font-weight:700;font-size:17px;min-height:52px;padding:0 28px}
    .btn-secondary{border-color:var(--brand-line);font-weight:700;min-height:52px}
    .page .bar{height:10px;border-radius:0}`,

  // Fields shaped like bowls, choices like arches.
  clay: `
    h1.heading{line-height:1.1}
    .label{font-weight:600;font-size:15.5px}
    .field{border-width:var(--brand-bw) 0 0;border-radius:3px 3px var(--brand-radius) var(--brand-radius);min-height:50px;padding:0 18px}
    .field:focus{background:var(--brand-soft);box-shadow:none}
    textarea.field{border-radius:3px 3px 26px 26px;padding:12px 18px}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:10px}
    .choice{flex-direction:column;justify-content:center;gap:7px;text-align:center;border-width:0 0 var(--brand-bw);border-radius:50% 50% 3px 3px/44px 44px 3px 3px;min-height:92px;padding:22px 18px 12px}
    .choice:has(input:checked){background:var(--brand-primary);color:var(--brand-on-primary)}
    .choice:has(input:checked) input{background:#fff;border-color:#fff;color:var(--brand-primary)}
    .btn{border:0;border-radius:3px 3px var(--brand-btn-radius) var(--brand-btn-radius);font-size:16.5px;min-height:52px;padding:0 34px}
    .btn-secondary{border-width:1px;border-radius:3px 3px var(--brand-btn-radius) var(--brand-btn-radius);min-height:52px}
    .page .bar{height:6px}`,

  // A masthead, and answers lettered A, B, C.
  magazine: `
    h1.heading{border-top:14px solid var(--brand-text);padding-top:14px;letter-spacing:-.02em;line-height:.98}
    .label{font-weight:600;font-size:12.5px;letter-spacing:.09em;text-transform:uppercase}
    .field{border-width:0 0 var(--brand-bw);min-height:48px;padding:0 14px;font-size:16.5px}
    .field:focus{border-color:var(--brand-2);background:#fff;box-shadow:0 1px 0 var(--brand-2)}
    .page .choices{gap:0;counter-reset:opt}
    .choice{border:0;border-bottom:1px solid #d9d4cc;background:transparent;padding:8px 0;font-size:16px;gap:14px}
    .choice::before{counter-increment:opt;content:counter(opt,upper-alpha);font-family:var(--brand-head);font-size:22px;line-height:1;width:22px;flex:none;color:var(--brand-text)}
    .choice input{order:2;margin-inline-start:auto;border-radius:0}
    .choice:has(input:checked){background:transparent;font-weight:600}
    .choice:has(input:checked)::before{color:var(--brand-2)}
    .choice input:checked{background:var(--brand-2);border-color:var(--brand-2)}
    .btn{font-size:13px;letter-spacing:.12em;text-transform:uppercase;min-height:54px;padding:0 36px}
    .btn-secondary{font-size:13px;letter-spacing:.12em;text-transform:uppercase;min-height:54px}
    .page .bar{height:6px;border-radius:0}
    .page .bar i{background:var(--brand-2)}`,

  // Two corners rounded, like a leaf.
  grove: `
    .label{font-family:var(--brand-head);font-weight:600;font-size:16px}
    .field{border-radius:2px var(--brand-radius) 2px var(--brand-radius);min-height:46px;padding:0 15px}
    textarea.field{border-radius:2px 22px 2px 22px}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice{border-radius:2px var(--brand-radius) 2px var(--brand-radius);min-height:46px;padding:9px 15px}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .btn,.btn-secondary{border-radius:2px var(--brand-btn-radius) 2px var(--brand-btn-radius);min-height:48px;padding:0 28px}`,

  // Pixel corners, made of four shadows.
  retro: `
    h1.heading{letter-spacing:0;line-height:1.05}
    .text{font-size:19.5px;line-height:1.35}
    .page .fields{font-size:19px}
    .page .help{font-size:18px}
    .label{font-family:var(--brand-head);font-size:16.5px;font-weight:600}
    .page .field{width:calc(100% - 6px);margin:3px}
    .field{border:0;min-height:46px;font-size:20px;box-shadow:0 -3px 0 var(--brand-line),0 3px 0 var(--brand-line),-3px 0 0 var(--brand-line),3px 0 0 var(--brand-line)}
    .field:focus{background:#fff6df;box-shadow:0 -3px 0 var(--brand-primary),0 3px 0 var(--brand-primary),-3px 0 0 var(--brand-primary),3px 0 0 var(--brand-primary)}
    .page .choices{gap:12px;margin:3px}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice{border:0;font-size:19.5px;line-height:1.15;box-shadow:0 -3px 0 var(--brand-line),0 3px 0 var(--brand-line),-3px 0 0 var(--brand-line),3px 0 0 var(--brand-line)}
    .choice input,.check input{border:3px solid var(--brand-line);border-radius:0;width:20px;height:20px}
    .choice input::before,.check input::before{width:8px;height:8px;clip-path:none;border-radius:0}
    .choice input:checked,.check input:checked{background:#fff;border-color:var(--brand-line);color:var(--brand-primary)}
    .check{font-size:18.5px;line-height:1.2}
    .btn,.btn-secondary{border:0;margin:3px;font-family:var(--brand-head);font-size:18px;min-height:46px;padding:0 26px;box-shadow:0 -3px 0 var(--brand-line),0 3px 0 var(--brand-line),-3px 0 0 var(--brand-line),3px 0 0 var(--brand-line)}
    .btn{box-shadow:inset 0 -5px 0 var(--brand-2),0 -3px 0 var(--brand-line),0 3px 0 var(--brand-line),-3px 0 0 var(--brand-line),3px 0 0 var(--brand-line)}
    .page .nav{gap:14px}
    .page .bar{height:12px;border-radius:0}`,

  // Dark fields to type in, with a dollar sign before each question.
  commandline: `
    h1.heading{letter-spacing:-.02em}
    h1.heading::before{content:"~/ ";color:var(--brand-2)}
    :is(.q,.fl)>.label{font-weight:600}
    :is(.q,.fl)>.label::before{content:"$ ";color:var(--brand-2)}
    .field{color-scheme:dark;background:#14161a;color:#b8f397;min-height:46px;padding:0 14px;caret-color:#b8f397}
    .field::placeholder,.page .field[type=file]{color:#8f9a92;opacity:1}
    .field:hover{border-color:#14161a;box-shadow:0 0 0 1px #5f8f1c}
    .field:focus{border-color:#b8f397;box-shadow:0 0 0 2px #5f8f1c}
    .page .choices{gap:6px}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice{border-color:#c9cdd4;border-style:dashed}
    .choice input,.check input{border-radius:3px;border-color:#14161a}
    .choice:has(input:checked){background:#14161a;border-color:#14161a;border-style:solid;color:#b8f397}
    .choice:has(input:checked) input{background:#b8f397;border-color:#b8f397;color:#14161a}
    .btn{min-height:46px}
    .btn::after{content:"\\21B5";opacity:.8}`,

  // Double gold frames with the label set into the line.
  gilded: `
    h1.heading{letter-spacing:.01em;line-height:1.15}
    .text{font-size:17.5px}
    .page .fields{gap:24px 18px;font-size:17px}
    .page .help{font-size:15.5px}
    .label{font-family:var(--brand-head);font-size:13px;font-weight:700;letter-spacing:.05em;color:var(--brand-muted)}
    :is(.page .q,.fl):has(>.label~.field){gap:0}
    :is(.page .q,.fl):has(>.label~.field)>.help{order:1;margin-block-start:8px}
    .label:has(~.field){position:relative;z-index:1;width:fit-content;max-width:calc(100% - 28px);margin:0 0 -10px 14px;padding:0 8px;background:#fff}
    .field{border-style:double;min-height:56px;padding:4px 18px 0;font-size:18px}
    .field:focus{border-style:solid;box-shadow:none}
    textarea.field{padding:18px 18px 10px}
    .page .choices{gap:0}
    .choice{border:0;border-bottom:1px solid #e7d9ae;background:transparent;padding:9px 4px;font-size:18px}
    .choice input,.check input{width:15px;height:15px;border-radius:0;border-color:#8a6f22;transform:rotate(45deg)}
    .choice input::before,.check input::before{width:7px;height:7px;clip-path:none;border-radius:0;color:#8a6f22}
    .choice input:checked,.check input:checked{background:#fff;border-color:#8a6f22}
    .check{font-size:16.5px}
    .btn,.btn-secondary{font-family:var(--brand-head);font-size:14.5px;font-weight:700;letter-spacing:.08em;min-height:54px;padding:0 34px}
    .btn{border-color:var(--brand-primary);box-shadow:inset 0 0 0 1px #fff7dc}
    .btn-secondary{border:1px solid var(--brand-line)}
    .rs span{color:#ddd2ae}
    .rs .on span{color:#8a6f22}
    .page .bar{height:3px}`,

  // Pills, all the way down.
  mint: `
    .label{font-weight:500;margin-inline-start:18px}
    .label:has(~:is(.gw,.xs,.xr,.xf,.rt)),.slide-top .label{margin-inline-start:0}
    .page .help{margin-inline-start:18px}
    .field{min-height:50px;padding:0 20px}
    textarea.field{border-radius:26px;padding:14px 20px}
    .field:focus{background:#fff;box-shadow:0 0 0 1px var(--brand-primary)}
    .choice{min-height:48px;padding:8px 9px 8px 20px;justify-content:space-between}
    .choice input{order:2;width:28px;height:28px;border-color:var(--brand-line);background:#fff}
    .choice input::before{width:14px;height:14px}
    .choice:has(input:checked){font-weight:500}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .btn,.btn-secondary{min-height:52px;padding:0 32px;font-size:16px}
    .page .bar{height:8px}`,

  // A colored tab on every folder.
  midcentury: `
    h1.heading{letter-spacing:-.01em;line-height:1.08;color:var(--brand-2)}
    .page .fields>*{--c:var(--brand-2);--ci:#fff}
    .page .fields>:nth-child(3n+2){--c:var(--brand-3);--ci:#2c2c2c}
    .page .fields>:nth-child(3n){--c:var(--brand-primary);--ci:#fff}
    :is(.page .q,.fl):has(>.label~:is(.field,.choices)){gap:0}
    :is(.page .q,.fl):has(>.label~:is(.field,.choices))>.help{order:1;margin-block-start:8px}
    .label{font-weight:500}
    .label:has(~:is(.field,.choices)){width:fit-content;margin:0;padding:6px 14px 5px;border-radius:var(--brand-radius) var(--brand-radius) 0 0;background:var(--c);color:var(--ci);--brand-faint:var(--ci);font-size:13.5px}
    .field{border-color:var(--c,var(--brand-line));min-height:48px;padding:0 14px}
    .label~.field{border-start-start-radius:0}
    .field:focus{border-color:var(--c,var(--brand-line));box-shadow:0 0 0 2px var(--c,var(--brand-line))}
    .page .label~.choices{display:flex;flex-flow:row wrap;gap:8px 20px;padding:10px 14px;border:var(--brand-bw) solid var(--c);border-radius:0 var(--brand-radius) var(--brand-radius)}
    .choice{width:auto;border:0;background:transparent;padding:4px 0}
    .choice input{border-width:2px;border-color:var(--c,var(--brand-line))}
    .choice:has(input:checked){background:transparent;font-weight:500}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-size:16px;font-weight:700}
    .page .bar{height:8px}`,

  // Square brackets, like a camera's viewfinder.
  studio: `
    h1.heading{letter-spacing:-.04em;line-height:1.05}
    .label{font-size:12.5px;font-weight:500;letter-spacing:.04em;text-transform:uppercase;color:var(--brand-muted)}
    .field{border-image:linear-gradient(90deg,var(--brand-line) 12px,transparent 12px calc(100% - 12px),var(--brand-line) 0) 2;min-height:50px;padding:0 18px;font-size:16.5px;font-weight:500;background:transparent}
    .field:hover{border-image:linear-gradient(90deg,var(--brand-line) 20px,transparent 20px calc(100% - 20px),var(--brand-line) 0) 2}
    .field:focus{border-image:none;border-color:var(--brand-primary);box-shadow:none}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:8px}
    .choice{border:2px solid transparent;background:#f6f6f6;padding:9px 16px;font-weight:500}
    .choice input{width:10px;height:10px;border-radius:0;border-color:var(--brand-text)}
    .choice input::before{content:none}
    .choice:has(input:checked){background:#fff;border-image:linear-gradient(90deg,var(--brand-primary) 12px,transparent 12px calc(100% - 12px),var(--brand-primary) 0) 2}
    .btn{min-height:52px;padding:0 30px;font-weight:700;letter-spacing:.02em}
    .btn-secondary{min-height:52px;border-color:transparent;border-image:linear-gradient(90deg,var(--brand-line) 12px,transparent 12px calc(100% - 12px),var(--brand-line) 0) 2}
    .page .bar{height:3px;border-radius:0}`,

  // Thick pink outlines and a button in a bubble.
  bubblegum: `
    h1.heading{color:var(--brand-primary);letter-spacing:-.02em}
    .label{font-weight:800}
    .field{min-height:52px;padding:0 18px;font-weight:600}
    .field:focus{border-color:var(--brand-primary);box-shadow:none}
    textarea.field{border-radius:var(--brand-radius);padding:12px 18px}
    .page .choices{display:flex;flex-flow:row wrap;gap:9px}
    .choice{width:auto;border-radius:999px;padding:8px 18px;font-weight:800;color:var(--brand-primary)}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);border-color:var(--brand-primary);color:#fff}
    .btn{border:0;margin:6px;min-height:54px;padding:0 34px;font-size:18px;font-weight:800;box-shadow:0 0 0 6px var(--brand-2)}
    .btn-secondary{min-height:54px;font-weight:800;border-color:var(--brand-line)}
    .page .bar{height:10px}`,

  // Ruled like a ballot, with a box to cross.
  oldprint: `
    header{text-align:center}
    h1.heading{border-block:6px double var(--brand-line);padding:12px 0 14px;letter-spacing:0;line-height:1.08}
    .text{font-size:17px}
    .page .fields{font-size:16.5px}
    .label{font-size:17px;font-weight:700}
    .page .help{font-size:15px;font-style:italic}
    .field{border-width:var(--brand-bw) var(--brand-bw) 4px;min-height:48px;font-size:17px;background:transparent}
    .field:focus{border-color:var(--brand-hover);box-shadow:none}
    .page .choices{gap:0;border:var(--brand-bw) solid var(--brand-line);border-bottom-width:4px}
    .choice{border:0;background:transparent;padding:8px 14px;font-size:17px}
    .choice+.choice{border-top:var(--brand-bw) solid var(--brand-line)}
    .choice input{order:2;margin-inline-start:auto}
    .choice input,.check input{width:22px;height:22px;border:1.5px solid var(--brand-line);border-radius:0}
    .choice input:checked,.check input:checked{background:transparent;border-color:var(--brand-line);color:var(--brand-hover)}
    .choice input::before,.check input::before{width:18px;height:18px;border-radius:0;background:currentColor;clip-path:polygon(12% 0,50% 38%,88% 0,100% 12%,62% 50%,100% 88%,88% 100%,50% 62%,12% 100%,0 88%,38% 50%,0 12%)}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:700}
    .check{font-size:16px}
    .btn{min-height:56px;padding:0 36px;font-size:17px;font-weight:700;box-shadow:inset 0 0 0 3px var(--brand-primary),inset 0 0 0 4px var(--brand-on-primary)}
    .btn-secondary{min-height:56px;font-size:17px}
    .page .nav{justify-content:center}
    .page .bar{height:4px;border-radius:0}`,

  // Tops that curve like a window from 1900.
  nouveau: `
    header{text-align:center}
    h1.heading{letter-spacing:0;line-height:1.1;color:var(--brand-line)}
    .label{width:100%;text-align:center;font-weight:700;font-size:15.5px}
    .page .help,.page .fields>.text,.page .fields>.heading{text-align:center}
    .field{border-radius:50% 50% var(--brand-radius) var(--brand-radius)/20px 20px var(--brand-radius) var(--brand-radius);min-height:54px;padding:9px 26px 3px;text-align:center;font-size:17px}
    textarea.field{border-radius:50% 50% var(--brand-radius) var(--brand-radius)/26px 26px var(--brand-radius) var(--brand-radius);padding:22px 20px 10px;text-align:start}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:10px}
    .choice{justify-content:center;text-align:center;border-radius:50% 50% var(--brand-radius) var(--brand-radius)/16px 16px var(--brand-radius) var(--brand-radius);padding:14px 16px 9px}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);border-color:var(--brand-primary);color:var(--brand-on-primary)}
    .btn,.btn-secondary{border-radius:50% 50% var(--brand-btn-radius) var(--brand-btn-radius)/18px 18px var(--brand-btn-radius) var(--brand-btn-radius);min-height:56px;padding:8px 40px 2px;font-size:17px;font-weight:700}
    .page .nav{justify-content:center}
    .page .rt,.page output.field{justify-content:center}
    .page .cl-pick>span:first-child{flex:1;text-align:center}
    .page .bar{height:4px}`,

  // A blue spine down the side of every answer.
  harbor: `
    .label{font-weight:600}
    .field{border-inline-start:4px solid var(--brand-primary);min-height:46px;padding:0 14px}
    .field:focus{background:#fff;box-shadow:0 0 0 1px var(--brand-primary)}
    .page .choices{gap:6px}
    .choice{border-inline-start:4px solid var(--brand-line);min-height:46px;padding:9px 14px}
    .choice:has(input:checked){border-color:var(--brand-primary);font-weight:600}
    .btn,.btn-secondary{min-height:48px;padding:0 24px}
    .btn::after{content:"\\2192"}
    .page .bar{border-radius:0}`,

  // Tickets with a bite out of each end.
  matinee: `
    header{text-align:center}
    h1.heading{border:2px solid var(--brand-line);padding:16px 18px;color:var(--brand-primary);letter-spacing:.07em;text-transform:uppercase;line-height:1.15}
    .label{width:100%;text-align:center;font-size:16px;font-weight:500}
    .page .help,.page .fields>.text,.page .fields>.heading{text-align:center}
    .page .fields>:nth-child(3n+2){--c:var(--brand-2)}
    .page .fields>:nth-child(3n){--c:var(--brand-3)}
    .field{border:0;background:var(--c,var(--brand-field));min-height:56px;padding:0 26px;text-align:center;font-size:18px;font-weight:500;-webkit-mask:radial-gradient(circle 9px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat;mask:radial-gradient(circle 9px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat}
    .field:focus{border-color:var(--brand-primary);box-shadow:inset 0 0 0 2px var(--brand-primary)}
    textarea.field{padding:14px 26px;text-align:start}
    .page .choices{display:flex;flex-flow:row wrap;justify-content:center;gap:9px}
    .choice{width:auto;border:1.5px solid var(--brand-line);background:#fff;padding:8px 18px;font-size:16.5px;font-weight:500}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);border-color:var(--brand-primary);color:#fff}
    .btn{border:0;min-height:58px;padding:0 44px;font-size:17px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;-webkit-mask:radial-gradient(circle 9px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat;mask:radial-gradient(circle 9px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat}
    .btn:focus-visible{outline:2px solid #fff;outline-offset:-7px}
    .btn-secondary{min-height:58px;font-size:16.5px}
    .page .nav{justify-content:center}
    .page .rt,.page output.field{justify-content:center}
    .page .cl-pick>span:first-child{flex:1;text-align:center}
    .page .bar{height:6px;border-radius:0}`,

  // Serif questions, tall boxes, and choices joined in one strip.
  noir: `
    h1.heading{letter-spacing:-.025em;line-height:1}
    .page .fields{gap:26px 14px}
    .label{font-family:var(--brand-head);font-weight:400;font-size:22px;line-height:1.2}
    .field{min-height:58px;padding:0 18px;font-size:16px}
    textarea.field{padding:16px 18px}
    .field:focus{box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:0;padding:0 1px 1px 0}
    .choice{justify-content:center;text-align:center;min-height:58px;margin:0 -1px -1px 0;background:#fff}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);color:var(--brand-on-primary)}
    .page .nav .btn{flex:1}
    .btn,.btn-secondary{min-height:60px;font-size:12.5px;font-weight:500;letter-spacing:.2em;text-transform:uppercase}
    .page .bar{height:2px}`,

  // Chunky keys with a thick edge underneath.
  sunrise: `
    h1.heading{letter-spacing:-.02em}
    .label{font-weight:800}
    .field{border-bottom-width:5px;min-height:52px;padding:0 16px;font-weight:600}
    .field:focus{border-color:var(--brand-2);box-shadow:none}
    .choice{border-bottom-width:5px;min-height:52px;padding:9px 16px;font-weight:600}
    @container (min-width:480px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice input:checked{background:var(--brand-2);border-color:var(--brand-2);color:#232323}
    .choice:has(input:checked){border-color:var(--brand-2);font-weight:800}
    .btn{border-color:var(--brand-2);border-width:0 0 5px;min-height:56px;padding:0 32px;font-size:17px;font-weight:800}
    .btn:active{border-bottom-width:2px;transform:translateY(3px)}
    .btn-secondary{border-bottom-width:5px;min-height:56px;font-weight:800}
    .rs .on span{color:var(--brand-2)}
    .page .bar{height:10px}`,

  // A drafting sheet: a title between two dimension lines, tick marks at each field's corners and a measured bar.
  blueprint: `
    h1.heading{padding:14px 0 13px;border-block:1px solid var(--brand-line);letter-spacing:-.02em;line-height:1.14;text-transform:uppercase;background:linear-gradient(var(--brand-line),var(--brand-line)) 0 0/1px 100% no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 100% 0/1px 100% no-repeat;padding-inline:16px}
    .label{font-size:14.5px;font-weight:600}
    .label:has(~:is(.field,.choices))::before{content:"";display:inline-block;width:11px;height:11px;margin-inline-end:9px;background:linear-gradient(var(--brand-line),var(--brand-line)) 50%/11px 1px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 50%/1px 11px no-repeat}
    .page .k-quiz .ask.ask>.label::before{width:auto;height:auto;margin:0}
    .field{min-height:48px;border-color:color-mix(in srgb,var(--brand-line) 45%,#fff);background:linear-gradient(var(--brand-line),var(--brand-line)) 0 0/14px 2px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 0 0/2px 14px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 100% 100%/14px 2px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 100% 100%/2px 14px no-repeat,var(--brand-field)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{gap:0;border:1px solid var(--brand-line)}
    .choice{border:0;background:transparent;min-height:46px}
    .choice+.choice{border-top:1px dashed var(--brand-line)}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:600}
    .choice input,.check input{border-radius:0;border-color:var(--brand-line)}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-family:var(--brand-head);font-size:16.5px;font-weight:400;text-transform:uppercase;letter-spacing:.03em}
    .btn{box-shadow:inset 0 0 0 3px var(--brand-primary),inset 0 0 0 4px #fff}
    .page .bar{height:10px;border:1px solid var(--brand-line);border-radius:0;background:repeating-linear-gradient(90deg,transparent 0 9px,var(--brand-line) 9px 10px)}
    .page .bar i{border-radius:0}`,

  // A job sheet: every question a ruled box with its name across the top, and safety stripes on the send button.
  workorder: `
    h1.heading{padding-bottom:12px;border-bottom:8px solid var(--brand-text);text-transform:uppercase;letter-spacing:-.005em;line-height:.98}
    .page .fields{gap:12px}
    :is(.page .q,.fl):has(>.label~:is(.field,.choices)){gap:0;border:var(--brand-bw) solid var(--brand-line)}
    :is(.page .q,.fl):has(>.label~:is(.field,.choices)):focus-within{border-color:var(--brand-hover)}
    :is(.page .q,.fl):has(>.label~:is(.field,.choices))>.help{order:1;padding:0 12px 9px}
    .label{font-weight:600}
    .label:has(~:is(.field,.choices)){float:left;width:100%;box-sizing:border-box;margin:0;padding:6px 12px 5px;background:var(--brand-text);color:#fff;--brand-faint:#ffb27a;font-size:14px;font-weight:600}
    .label~.field{border:0;min-height:46px;padding:0 12px;font-size:16.5px;font-weight:500;background:transparent}
    textarea.field.field{padding-block:10px}
    .label~.field:focus{background:var(--brand-soft);box-shadow:inset 0 -3px 0 var(--brand-primary)}
    .page .label~.choices{clear:both;gap:0}
    .label~.choices .choice{border:0;background:transparent;font-weight:500}
    .label~.choices .choice+.choice{border-top:1px solid #c9ccd0}
    .choice input,.check input{width:20px;height:20px;border:2px solid var(--brand-text);border-radius:0}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:600}
    .btn{position:relative;min-height:56px;padding:0 30px 0 46px;border-color:var(--brand-text);background:repeating-linear-gradient(-45deg,var(--brand-text) 0 7px,var(--brand-primary) 7px 14px) 0 0/30px 100% no-repeat,var(--brand-primary);font-family:var(--brand-head);font-size:21px;font-weight:700;text-transform:uppercase;letter-spacing:.02em}
    .btn-secondary{min-height:56px;font-family:var(--brand-head);font-size:19px;font-weight:600;text-transform:uppercase}
    .page .bar{height:10px;border-radius:0}`,

  // One chart: questions in joined rows with their names in a tinted column.
  chart: `
    h1.heading{letter-spacing:-.025em}
    .page .fields{gap:0;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);overflow:hidden}
    .page .fields>*{grid-column:1/-1;padding:14px 16px;box-sizing:border-box}
    .page .fields>*+*{border-top:1px solid var(--brand-line)}
    .label{font-size:15px;font-weight:600}
    .q>legend.label{float:left;width:100%;margin:0 0 9px}
    .q>legend.label~*{clear:both}
    .field{min-height:46px;border-color:var(--brand-line);border-radius:8px;font-size:16px}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;border-radius:8px;padding:8px 14px}
    .choice:has(input:checked){font-weight:600;box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-size:16px}
    @container (min-width:560px){
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices)){display:grid;grid-template-columns:minmax(0,34%) minmax(0,1fr);column-gap:18px;align-items:start;background:linear-gradient(var(--brand-soft),var(--brand-soft)) 0 0/calc(34% + 14px) 100% no-repeat}
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices))>.label.label{grid-column:1;float:left;width:auto;margin:0;padding:11px 6px 0 0}
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices))>:not(.label){grid-column:2}
    }`,

  // Glazed and polished: soft inner light on fields, choices as smooth tiles.
  porcelain: `
    h1.heading{letter-spacing:-.035em;line-height:1.12}
    .page .fields{gap:24px 14px}
    .label{font-weight:600;font-size:14.5px}
    .field{min-height:54px;padding:0 18px;border-color:var(--brand-line);box-shadow:inset 0 2px 5px rgba(43,106,148,.13),0 1px 0 #fff;font-size:16px}
    textarea.field{padding:14px 18px;border-radius:18px}
    .field:focus{background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px}
    .choice{min-height:56px;padding:10px 16px;border-color:var(--brand-line);background:linear-gradient(#fff,#f1f6fa);box-shadow:0 1px 2px rgba(28,43,58,.1);font-weight:500}
    .choice input{order:2;margin-inline-start:auto}
    .choice:has(input:checked){background:var(--brand-soft);box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .btn,.btn-secondary{min-height:54px;padding:0 34px;font-size:16px}
    .btn{box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 6px 14px -6px rgba(43,106,148,.6)}`,

  // A yellow pad: a double red margin down the questions, and blue lines to write on.
  legalpad: `
    h1.heading{letter-spacing:-.015em;line-height:1.1}
    .page .fields{gap:26px 14px;padding-inline-start:26px;border-inline-start:4px double var(--brand-2)}
    .label{font-size:17px;font-weight:600}
    .text{font-size:17px}
    .field{border:0;border-bottom:1px solid var(--brand-line);min-height:48px;font-size:18px}
    textarea.field{min-height:136px;padding-block:0;line-height:34px;background:repeating-linear-gradient(var(--brand-field) 0 33px,var(--brand-line) 33px 34px) local}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 2px 0 var(--brand-primary)}
    .page .choices{gap:0}
    .choice{border:0;border-bottom:1px solid var(--brand-line);background:var(--brand-field);font-size:17px}
    .choice input,.check input{border-radius:0;border-color:var(--brand-text)}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:600}
    .btn,.btn-secondary{min-height:50px;padding:0 30px;font-size:17.5px}
    .page .bar{height:4px;border-radius:0}
    @container (max-width:479px){.page .fields{padding-inline-start:14px}}`,

  // An account book: green and white rows in turn, a double rule under the title and over the total.
  ledger: `
    h1.heading{padding-bottom:14px;border-bottom:4px double var(--brand-text);letter-spacing:-.025em}
    .page .fields{gap:0;border-bottom:4px double var(--brand-text)}
    .page .fields>*{grid-column:1/-1;padding:13px 14px;box-sizing:border-box;border-bottom:1px solid var(--brand-line)}
    .page .fields>:last-child{border-bottom:0}
    .page .fields>:nth-child(odd){background:var(--brand-soft)}
    .label{font-weight:600}
    .q>legend.label{float:left;width:100%;margin:0 0 9px}
    .q>legend.label~*{clear:both}
    .field{min-height:44px;font-size:16px;font-variant-numeric:tabular-nums}
    .field:focus{box-shadow:0 0 0 1px var(--brand-primary)}
    .page .choices{gap:0;border:1px solid var(--brand-line);background:var(--brand-field)}
    .choice{border:0;background:transparent}
    .choice+.choice{border-top:1px solid var(--brand-line)}
    .choice input,.check input{border-radius:2px}
    .choice:has(input:checked){background:transparent;font-weight:700}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-size:16px;font-weight:700}
    .page .bar{height:4px;border-radius:0}
    @container (min-width:560px){
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices)){display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);column-gap:18px;align-items:start}
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices))>.label.label{grid-column:1;float:left;width:auto;margin:0;padding-top:10px}
      .page .fields>:is(.q,.fl):has(>.label~:is(.field,.choices))>:not(.label){grid-column:2}
    }`,

  // A boarding pass: small names over big answers, a tear line before the send button, and a stub to send with.
  boarding: `
    h1.heading{padding:14px 20px 13px;border-radius:var(--brand-radius);background:var(--brand-primary);color:#fff;text-transform:uppercase;letter-spacing:.005em;line-height:1.02}
    .label{font-size:13.5px;font-weight:600;color:var(--brand-muted)}
    .field{border-width:0 0 2px;border-radius:0;min-height:46px;padding:0 2px;background:transparent;font-size:20px;font-weight:600}
    textarea.field{padding:8px 2px;font-size:17px;border-radius:0}
    .field:hover{border-color:var(--brand-2)}
    .field:focus{border-color:var(--brand-2);box-shadow:0 2px 0 var(--brand-2)}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;padding:8px 18px;font-weight:600}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:#fff}
    .page .nav{padding-top:24px;border-top:3px dashed var(--brand-2)}
    .btn{min-height:58px;padding:0 34px;font-family:var(--brand-head);font-size:21px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;-webkit-mask:radial-gradient(circle 8px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 8px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat;mask:radial-gradient(circle 8px at 0 50%,transparent 97%,#000) 0 0/51% 100% no-repeat,radial-gradient(circle 8px at 100% 50%,transparent 97%,#000) 100% 0/51% 100% no-repeat}
    .btn:focus-visible{outline:2px solid #fff;outline-offset:-6px}
    .btn-secondary{min-height:58px;font-family:var(--brand-head);font-size:19px}
    .page .bar{height:4px;border-radius:0}`,

  // Fields are little green boards in wooden frames, written on in chalk.
  chalkboard: `
    h1.heading{line-height:1.34;letter-spacing:-.01em;text-decoration:underline wavy var(--brand-line) 3px;text-underline-offset:9px;padding-bottom:12px}
    .label{font-size:18px;font-weight:700}
    .text,.page .help{font-size:16.5px}
    .field{min-height:54px;padding:3px 14px 0;font-size:18px;background:var(--brand-primary);color:#fff}
    .field::placeholder{color:#c6d8cd}
    .field::-webkit-calendar-picker-indicator{filter:invert(1)}
    .field[type=file],output.field{color:#fff}
    textarea.field{padding-top:10px}
    select.field option{background:#fff;color:var(--brand-text)}
    .field:focus{border-color:var(--brand-hover);box-shadow:0 0 0 3px var(--brand-2)}
    .page .choices{display:flex;flex-flow:row wrap;gap:6px 22px}
    .choice{width:auto;border:0;background:transparent;padding:4px 0;font-size:18px}
    .choice input,.check input{width:22px;height:22px;border:2.5px solid var(--brand-primary);border-radius:4px}
    .choice:has(input:checked){background:transparent;font-weight:700;text-decoration:underline 3px var(--brand-2);text-underline-offset:4px}
    .check{font-size:16.5px}
    .btn,.btn-secondary{min-height:56px;padding:3px 30px 0;font-size:19px;font-weight:700}
    .btn{border-color:var(--brand-line)}
    .btn-secondary{border:2.5px solid var(--brand-text)}`,

  // A team jersey: block letters, a double stripe across the bottom of every field.
  varsity: `
    h1.heading{line-height:1.12;letter-spacing:0;color:var(--brand-primary);padding-bottom:18px;background:linear-gradient(var(--brand-text) 0 6px,transparent 6px 9px,var(--brand-2) 9px) 0 100%/100% 14px no-repeat}
    .label{font-size:15px;font-weight:700}
    .field{min-height:52px;padding:0 14px 8px;font-size:17px;font-weight:600;background:linear-gradient(var(--brand-primary) 0 3px,#fff 3px 5px,var(--brand-2) 5px) 0 100%/100% 8px no-repeat,var(--brand-field)}
    textarea.field{padding-bottom:16px}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 2px var(--brand-2)}
    .page .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px}
    .choice{justify-content:center;text-align:center;min-height:52px;font-weight:700}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){border-color:var(--brand-text);background:var(--brand-text);color:#fff;box-shadow:inset 0 -5px 0 var(--brand-2)}
    .btn,.btn-secondary{min-height:56px;padding:0 32px;font-family:var(--brand-head);font-size:18px;font-weight:400}
    .btn{border-color:var(--brand-text);box-shadow:inset 0 0 0 2px #fff}
    .page .bar{height:9px;border-radius:0}`,

  // A diner's guest check: names and answers on one ruled row, and a torn edge on the button.
  receipt: `
    header{text-align:center}
    h1.heading{line-height:1.12;letter-spacing:-.03em;padding-block:14px;border-block:2px dashed var(--brand-line)}
    .page .fields{gap:18px 14px}
    .label{font-size:16px;font-weight:700}
    .field{border-width:0 0 2px;border-bottom-style:dotted;min-height:44px;padding:4px 2px 0;font-size:18px;background:transparent}
    textarea.field{padding:6px 2px;border-radius:0}
    .field:focus{border-bottom-style:solid;border-color:var(--brand-primary);box-shadow:none;background:var(--brand-soft)}
    .page .choices{gap:0;border-block:1px solid var(--brand-2)}
    .choice{border:0;background:transparent;font-size:16.5px;padding:10px 2px 6px}
    .choice+.choice{border-top:1px solid var(--brand-2)}
    .choice input{order:2;margin-inline-start:auto}
    .choice input,.check input{border-radius:0;border-color:var(--brand-text)}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:700}
    .page .nav{justify-content:center;padding-top:22px;border-top:2px dashed var(--brand-line)}
    .btn{border:0;min-height:60px;padding:2px 40px 8px;font-size:18px;font-weight:700;-webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50% 100%/14px 100%;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50% 100%/14px 100%}
    .btn:focus-visible{outline:2px solid #fff;outline-offset:-8px}
    .btn-secondary{min-height:52px;font-size:17px;font-weight:700;border-style:dashed}
    .page .bar{height:4px;border-radius:0}`,

  // A market crate: stenciled words, and fields made of slats with a nail at each end.
  crate: `
    h1.heading{color:var(--brand-2);text-transform:uppercase;line-height:1;letter-spacing:.01em}
    .label{font-size:15.5px;font-weight:700}
    .field{min-height:54px;padding:0 26px;font-size:17px;font-weight:500;background:radial-gradient(circle at 12px 50%,var(--brand-2) 0 2.5px,transparent 3px),radial-gradient(circle at calc(100% - 12px) 50%,var(--brand-2) 0 2.5px,transparent 3px),linear-gradient(rgba(138,90,36,.2) 0 1px,transparent 1px) 0 6px/100% 100% no-repeat,linear-gradient(transparent calc(100% - 1px),rgba(138,90,36,.2) 0) 0 -6px/100% 100% no-repeat,var(--brand-field)}
    select.field{padding-inline-end:34px}
    textarea.field{padding-block:14px;background:var(--brand-field)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 2px var(--brand-primary)}
    .page .choices{gap:5px}
    .choice{min-height:50px;font-weight:600;font-size:16px}
    .choice input,.check input{border-radius:2px;border-color:var(--brand-text)}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft);box-shadow:inset 6px 0 0 var(--brand-primary)}
    .btn{min-height:56px;padding:0 34px;font-family:var(--brand-head);font-size:20px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
    .btn-secondary{min-height:56px;font-size:16.5px}
    .page .bar{border-radius:0;height:8px}`,

  // A printed invitation: a script title, everything centered, hairlines to write on.
  letterpress: `
    header{text-align:center}
    h1.heading{line-height:1.08;letter-spacing:0;color:var(--brand-primary)}
    .text{font-size:19px}
    header .text{margin-inline:auto}
    .page .fields{gap:28px 18px;padding-top:26px;border-top:3px double var(--brand-line)}
    .label{width:100%;text-align:center;font-size:19px;font-weight:600}
    .page .help,.page .fields>.text{text-align:center;font-size:16.5px}
    .page .fields>.heading{text-align:center;color:var(--brand-primary)}
    .page .fields>.heading,.page .doc.doc>.heading{font-size:33px;line-height:1.2}
    .field{border-width:0 0 1px;min-height:46px;text-align:center;font-size:21px;font-weight:500;background:transparent}
    textarea.field{border-width:1px;text-align:start;font-size:19px}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 1px 0 var(--brand-primary)}
    .page .choices{display:flex;flex-flow:row wrap;justify-content:center;gap:8px 12px}
    .page .fields .choices .choice{width:auto;min-height:48px;align-items:center;justify-content:center;padding:8px 20px;font-size:18.5px;font-weight:600;text-align:center}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-soft);box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px var(--brand-primary)}
    .check{font-size:18px}
    .btn,.btn-secondary{min-height:54px;padding:0 40px;font-size:19px;font-weight:600}
    .btn{box-shadow:inset 0 0 0 3px var(--brand-primary),inset 0 0 0 4px var(--brand-on-primary)}
    .page .nav{justify-content:center}
    .page .rt,.page output.field{justify-content:center}
    .page .cl-pick>span:first-child{flex:1;text-align:center}
    .page .bar{height:2px;border-radius:0}`,

  // A shipping label: heavy boxes that share their lines, bars over the title and a yellow button.
  waybill: `
    h1.heading{padding-top:34px;letter-spacing:-.045em;line-height:.98;background:repeating-linear-gradient(90deg,#000 0 3px,#fff 3px 5px,#000 5px 6px,#fff 6px 10px,#000 10px 14px,#fff 14px 16px,#000 16px 18px,#fff 18px 23px) 0 0/100% 22px no-repeat}
    .page .fields{gap:0;border:4px solid #000}
    .page .fields>*{grid-column:1/-1;padding:10px 14px 12px;box-sizing:border-box}
    .page .fields>*+*{border-top:2px solid #000}
    .label{font-size:14px;font-weight:700}
    .q>legend.label{float:left;width:100%;margin:0 0 9px}
    .q>legend.label~*{clear:both}
    .field{border:0;min-height:44px;padding:0;font-size:19px;font-weight:700;background:transparent}
    .page :is(.xq>.in,.xg+* .in){border:2px solid #000;padding-inline:8px}
    textarea.field{padding:6px 0;font-size:16.5px;font-weight:600}
    .field:focus{box-shadow:0 3px 0 var(--brand-primary)}
    .page .choices{gap:6px}
    .choice{border-color:#000;font-weight:600}
    .choice input,.check input{border:2px solid #000;border-radius:0}
    .choice:has(input:checked){border-color:#000;background:var(--brand-primary);font-weight:700}
    .choice input:checked,.check input:checked{border-color:#000;background:#000;color:#fff}
    .btn,.btn-secondary{min-height:58px;padding:0 30px;border-width:4px;border-color:#000;font-size:18px;font-weight:800;letter-spacing:-.01em}
    .btn::after{content:"\\2192"}
    .page .bar{height:12px;border:2px solid #000;border-radius:0;background:#fff}
    .page .bar i{border-radius:0}`,

  // An app's settings: rounded groups of rows, the question on the left and its answer on the right.
  panel: `
    h1.heading{letter-spacing:-.025em}
    .page .fields{gap:10px}
    .page .fields>.q:has(.label){grid-column:1/-1;box-sizing:border-box;padding:12px 14px 12px 18px;border:1px solid var(--brand-line);border-radius:var(--brand-radius);box-shadow:0 1px 2px rgba(24,24,27,.05)}
    .page .fields>.q:has(.label):focus-within{border-color:var(--brand-primary)}
    .label{font-weight:600;font-size:15px}
    .q>legend.label{float:left;width:100%;margin:0 0 9px}
    .q>legend.label~*{clear:both}
    .field{border-radius:9px;background:var(--brand-soft);border-color:transparent}
    .field:focus{background:#fff;box-shadow:0 0 0 1px var(--brand-primary)}
    .page .choices{display:flex;flex-flow:row wrap;gap:4px;padding:4px;border-radius:10px;background:var(--brand-soft)}
    .choice{flex:1 1 auto;width:auto;justify-content:center;border:0;border-radius:8px;background:transparent;padding:8px 14px;font-weight:500;font-size:14.5px;text-align:center}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-primary);color:#fff;font-weight:600}
    .btn,.btn-secondary{min-height:46px;padding:0 22px}
    .page .bar{height:4px}
    @container (min-width:560px){
      .page .fields>:is(.q,.fl):has(>.label~input.field){display:grid;grid-template-columns:minmax(0,42%) minmax(0,1fr);column-gap:16px;align-items:center}
      .page .fields>:is(.q,.fl):has(>.label~input.field)>.label.label{grid-column:1;width:auto;margin:0}
      .page .fields>:is(.q,.fl):has(>.label~input.field)>:not(.label){grid-column:2}
    }`,

  // A public service page: large bold questions, big round buttons and a yellow focus anyone can find.
  civic: `
    h1.heading{letter-spacing:-.025em;line-height:1.08}
    .page .fields{gap:32px 14px}
    .label{font-size:20px;font-weight:700;letter-spacing:-.01em}
    .text{font-size:18px;color:var(--brand-text)}
    .page .help{font-size:16.5px}
    .field{min-height:50px;padding:0 10px;font-size:18px}
    .field:hover{box-shadow:none}
    .field:focus{border-color:#000;box-shadow:inset 0 0 0 2px #000,0 0 0 4px var(--brand-2)}
    .page .choices{gap:10px}
    .choice{border:0;background:transparent;min-height:44px;padding:0;font-size:18px;gap:14px}
    .choice input,.check input{width:38px;height:38px;border:2px solid #000}
    .check input{margin-top:0}
    .choice input[type=checkbox],.check input{border-radius:0}
    .choice input:checked,.check input:checked{border-color:#000;background:#fff;color:#000}
    .choice input::before{width:20px;height:20px}
    .choice input[type=checkbox]::before,.check input::before{width:20px;height:20px}
    .choice:has(input:checked){background:transparent;font-weight:700}
    .choice:has(input:focus-visible) input{box-shadow:0 0 0 4px var(--brand-2)}
    .check{align-items:center;font-size:17px;gap:14px}
    .btn,.btn-secondary{min-height:52px;padding:0 24px;font-size:19px;font-weight:700}
    .btn{border:0;box-shadow:0 4px 0 #04361f}
    .btn:active{box-shadow:none;transform:translateY(3px)}
    .btn-secondary{border:0;background:var(--brand-soft);box-shadow:0 4px 0 #8f999e}
    .page .bar{height:8px;border-radius:0}`,

  // A photographer's contact sheet: fields as frames on a strip of film, the pick circled in yellow.
  film: `
    h1.heading{text-transform:uppercase;letter-spacing:-.005em;line-height:1.08}
    .page .fields{counter-reset:f}
    .label{font-weight:600;font-size:15px}
    .label:has(~:is(.field,.choices))::before{counter-increment:f;content:counter(f) "A";margin-inline-end:9px;padding:1px 6px;border-radius:2px;background:var(--brand-text);color:var(--brand-2);font-size:12.5px;font-weight:600}
    .field{min-height:66px;border:0;padding:0 16px;font-size:17px;font-weight:500;background:linear-gradient(#fff,#fff) 50% 50%/calc(100% - 12px) calc(100% - 24px) no-repeat,repeating-linear-gradient(90deg,transparent 0 5px,#fff 5px 12px,transparent 12px 17px) 0 3px/100% 6px no-repeat,repeating-linear-gradient(90deg,transparent 0 5px,#fff 5px 12px,transparent 12px 17px) 0 calc(100% - 3px)/100% 6px no-repeat,linear-gradient(#141414,#141414),#fff}
    textarea.field{padding:20px 18px}
    .field:focus{box-shadow:0 0 0 3px var(--brand-2)}
    .page .choices{display:flex;flex-flow:row wrap;gap:4px;padding:4px;background:var(--brand-text);border-radius:var(--brand-radius)}
    .choice{flex:1 1 130px;width:auto;justify-content:center;text-align:center;border:0;border-radius:1px;background:#fff;min-height:54px;font-weight:500}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){background:var(--brand-soft);box-shadow:inset 0 0 0 4px var(--brand-2);font-weight:700}
    .btn,.btn-secondary{min-height:54px;padding:0 32px;font-family:var(--brand-head);font-size:18px;font-weight:500;text-transform:uppercase;letter-spacing:.03em}
    .page .bar{height:8px;border-radius:0}
    .page .bar i{background:var(--brand-text)}`,

  // License plates: rounded, embossed, with a bolt at each side.
  plate: `
    h1.heading{line-height:.98;letter-spacing:-.01em;text-transform:uppercase}
    .label{font-weight:700;font-size:15px}
    .field{min-height:60px;padding:0 32px;font-family:var(--brand-head);font-size:23px;font-weight:600;letter-spacing:.03em;background:radial-gradient(circle at 15px 50%,var(--brand-line) 0 3.5px,transparent 4px),radial-gradient(circle at calc(100% - 15px) 50%,var(--brand-line) 0 3.5px,transparent 4px),var(--brand-field);box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #b9c4d6}
    textarea.field{padding:14px 18px;font-family:var(--brand-font);font-size:17px;font-weight:500;letter-spacing:0;background:var(--brand-field)}
    .field[type=file],select.field{font-family:var(--brand-font);font-size:17px;letter-spacing:0}
    .field:focus{border-color:var(--brand-2);box-shadow:0 0 0 2px var(--brand-2)}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;padding:8px 20px;border-width:2px;font-family:var(--brand-head);font-size:18.5px;font-weight:600}
    .choice input{position:absolute;opacity:0;width:1px;height:1px}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:#fff;box-shadow:inset 0 0 0 2px #fff,inset 0 0 0 3px var(--brand-primary)}
    .btn,.btn-secondary{min-height:58px;padding:0 34px;font-family:var(--brand-head);font-size:21px;font-weight:700}
    .btn{box-shadow:inset 0 0 0 2px #fff}
    .btn-secondary{border-width:3px}`,

  // Collar tags: round, with a ring at the front of every answer.
  pettag: `
    h1.heading{line-height:1.04;letter-spacing:-.02em}
    .label{font-size:16.5px;font-weight:700}
    .field{min-height:54px;padding:0 20px 0 50px;font-size:17px;font-weight:500;background:radial-gradient(circle at 26px 50%,#fff 0 5px,var(--brand-2) 5.5px 10px,transparent 10.5px),var(--brand-field)}
    textarea.field{padding:15px 18px 15px 50px;border-radius:27px;background:radial-gradient(circle at 26px 26px,#fff 0 5px,var(--brand-2) 5.5px 10px,transparent 10.5px),var(--brand-field)}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{display:flex;flex-flow:row wrap;gap:9px}
    .page .fields .choices .choice{width:auto;flex-direction:row;align-items:center;justify-content:flex-start;gap:11px;min-height:50px;padding:8px 20px 8px 14px;font-size:16.5px;font-weight:500}
    .page .fields .choices .choice input:not([style]){margin-block-end:0}
    .choice input{width:20px;height:20px;border:5px solid var(--brand-2)}
    .choice input::before{content:none}
    .choice input:checked{border-color:var(--brand-primary);background:#fff}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:700}
    .btn,.btn-secondary{min-height:56px;padding:0 36px;font-size:18px;font-weight:700}
    .page .bar{height:10px}`,

  // Even boxes in two columns, navy on white.
  corporate: `${QUIET}
    @container (min-width:520px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:500}`,

  // Questions on the left, answers on the right, a hairline between rows, and choices with no boxes.
  graphite: `${QUIET}
    .page .fields{gap:0 16px}
    .page .fields>*{padding:14px 0;box-sizing:border-box;border-bottom:1px solid var(--brand-soft)}
    .page .fields>:first-child{padding-top:0}
    .page .fields>:last-child{border-bottom:0}
    .page .choices{gap:0 16px;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr))}
    .choice{align-items:flex-start;padding:11px 0;border:0;background:transparent}
    .choice input{margin-top:2px}
    .choice:has(input:checked){background:transparent;font-weight:600}
    .page .form-card.k-tap .choice{border:1px solid var(--brand-line)}
    .page .form-card.k-tap .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft)}
    .page .form-card.k-quiz .choices{gap:0}
    .page .form-card:not(.k-ratings) .fields>*{grid-column:1/-1}
    @container (min-width:620px){
      .page .form-card:not(.k-tap,.k-quiz) .fields :is(.q,.fl):has(>.label~:is(.field,.choices,.cl-pick)){display:grid;grid-template-columns:minmax(0,34%) minmax(0,1fr);column-gap:24px;align-items:start}
      .page .form-card:not(.k-tap,.k-quiz) .fields :is(.q,.fl):has(>.label~:is(.field,.choices,.cl-pick))>.label.label{grid-column:1;float:left;width:auto;margin:0;padding-top:11px}
      .page .form-card:not(.k-tap,.k-quiz) .fields :is(.q,.fl):has(>.label~:is(.field,.choices,.cl-pick))>:not(.label){grid-column:2}
    }`,

  // A serif title over a rule, and answers listed in one ruled box.
  advisory: `${QUIET}
    h1.heading{letter-spacing:-.015em;line-height:1.14}
    [data-cl-step]>h2.heading{font-family:var(--brand-head);font-size:20px;font-weight:500}
    .label{font-size:15px;font-weight:600}
    .field,.choice{font-size:15.5px}
    .page .choices{gap:0;padding:0 1px 1px 0}
    .choice{margin:0 -1px -1px 0;border-radius:0}
    .choice:has(input:checked){border-color:var(--brand-line);box-shadow:inset 3px 0 0 var(--brand-primary);font-weight:600}
    @container (min-width:520px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .btn,.btn-secondary{font-size:15.5px}`,

  // Gray fields with no lines, and choices that sit side by side.
  slate: `${QUIET}
    .field{border-color:var(--brand-soft)}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{border-color:var(--brand-primary);background:#fff}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;padding:8px 14px;border-color:var(--brand-line);background:#fff}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft);font-weight:600}`,
};

/** A look as its rules, one line each, the spaces gone. */
export const lookCss = (id: string): string => (LOOKS[id] ?? "").replace(/\s*\n\s*/g, "\n").trim();
