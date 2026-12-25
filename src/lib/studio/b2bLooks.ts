// The looks of the 24 styles for companies that sell to companies (docs/b2b-forms.md, Styles), written as looks.ts
// says. They share one base (TIDY) and each adds its own type, shapes, way of showing what's picked and one small detail
// that's only its. Browser and server.

/** What they all start from: small even type, thin lines, tidy controls. The website and the cards hold it once. */
export const TIDY = `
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

/** For a style whose button is bright: marks, sliders and stars take its dark color (--brand-2), so they read on white. */
const BRIGHT = `
    .field:focus{border-color:var(--brand-2);box-shadow:0 0 0 1px var(--brand-2)}
    .choice:has(input:checked){border-color:var(--brand-2)}
    :is(.choice,.check,.gd) input:checked{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:#fff}
    .rs .on span{color:var(--brand-2)}
    .page .bar i{background:var(--brand-2)}
    .range{color:var(--brand-2)}
    .range::-webkit-slider-runnable-track{background:linear-gradient(var(--brand-2),var(--brand-2)) 0/var(--p,50%) 100% no-repeat,var(--brand-line)}
    .range::-moz-range-progress{background:var(--brand-2)}
    .range::-webkit-slider-thumb{background:var(--brand-2);box-shadow:0 0 0 1.5px var(--brand-2)}
    .range::-moz-range-thumb{background:var(--brand-2);box-shadow:0 0 0 1.5px var(--brand-2)}
    .page .xg::after{background:var(--brand-2)}
    .page .xg input::-webkit-slider-thumb{background:var(--brand-2);box-shadow:0 0 0 1.5px var(--brand-2)}
    .page .xg input::-moz-range-thumb{background:var(--brand-2);box-shadow:0 0 0 1.5px var(--brand-2)}`;

/** Choices in two even columns where there's room. */
const TWO = "@container (min-width:520px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}";
/** Choices side by side, each as wide as its words. */
const CHIPS = ".page .choices{display:flex;flex-flow:row wrap;gap:8px}\n    .choice{width:auto}";
/** The mark after the words, at the far edge. */
const END = ".choice{justify-content:space-between}\n    .choice input{order:1}";

export const B2B_LOOKS: Record<string, string> = {
  // Even boxes in two columns, navy on white.
  corporate: `${TIDY}
    @container (min-width:520px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:500}`,

  // Questions on the left, answers on the right, a hairline between rows, and choices with no boxes.
  graphite: `${TIDY}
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
  advisory: `${TIDY}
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
  slate: `${TIDY}
    .field{border-color:var(--brand-soft)}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{border-color:var(--brand-primary);background:#fff}
    .page .choices{display:flex;flex-flow:row wrap;gap:8px}
    .choice{width:auto;padding:8px 14px;border-color:var(--brand-line);background:#fff}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft);font-weight:600}`,

  // Fine lines with a cool blue on what's picked, and a blue line beside each page's name.
  signal: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.1}
    [data-cl-step]>h2.heading{padding:1px 0 1px 13px;border-bottom:0;box-shadow:inset 2px 0 0 var(--brand-2);font-size:17px}
    .field{box-shadow:0 1px 2px rgba(28,29,31,.05)}
    .field:focus{border-color:var(--brand-2);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-2) 18%,transparent)}
    ${TWO}
    .choice{box-shadow:0 1px 2px rgba(28,29,31,.05);font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-2);box-shadow:inset 0 0 0 1px var(--brand-2)}
    :is(.choice,.check) input:checked{border-color:var(--brand-2);background:var(--brand-2)}
    .page .bar i{background:var(--brand-2)}
    .btn{box-shadow:0 1px 2px rgba(28,29,31,.2),inset 0 1px 0 rgba(255,255,255,.16)}`,

  // Compact, with layered shadows in place of lines and round tabs for the pages.
  orbit: `${TIDY}
    h1.heading{letter-spacing:-.024em;line-height:1.12}
    [data-cl-step]>h2.heading{align-items:center;padding:7px 14px;border-bottom:0;border-radius:99px;background:var(--brand-soft);font-size:14px}
    .label{font-size:13.5px;color:var(--brand-muted)}
    .field{border-color:transparent;box-shadow:0 0 0 1px var(--brand-line),0 1px 1px rgba(20,22,40,.05),0 3px 4px -1px rgba(20,22,40,.05)}
    .field:hover{border-color:transparent;box-shadow:0 0 0 1px var(--brand-hover),0 1px 1px rgba(20,22,40,.05),0 3px 4px -1px rgba(20,22,40,.05)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary),0 0 0 4px var(--brand-soft)}
    ${CHIPS}
    .choice{padding:8px 16px 8px 12px;border-color:transparent;border-radius:99px;font-size:14px;font-weight:500;box-shadow:0 0 0 1px var(--brand-line),0 1px 1px rgba(20,22,40,.05),0 3px 4px -1px rgba(20,22,40,.05)}
    .choice:hover{border-color:transparent}
    .choice:has(input:checked){border-color:transparent;box-shadow:0 0 0 1.5px var(--brand-primary)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .btn{box-shadow:0 1px 1px rgba(20,22,40,.12),0 4px 8px -2px rgba(20,22,40,.18)}`,

  // A light title, one stacked list of answers, and a color blend that fills as the form does.
  prism: `${TIDY}
    h1.heading{letter-spacing:-.028em;line-height:1.1}
    [data-cl-step]>h2.heading{padding-bottom:12px;border-bottom:1px solid;border-image:linear-gradient(90deg,var(--brand-primary),var(--brand-3) 45%,var(--brand-2) 75%,transparent) 1;font-size:18px;font-weight:500;letter-spacing:-.012em}
    .field{box-shadow:0 1px 1px rgba(13,37,61,.03),0 3px 6px rgba(13,37,61,.05)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-primary) 18%,transparent),0 1px 1px rgba(13,37,61,.08)}
    .page .choices{gap:0;padding-bottom:1px}
    .choice{min-height:48px;margin-bottom:-1px;border-radius:0}
    .choice:first-child{border-start-start-radius:var(--brand-radius);border-start-end-radius:var(--brand-radius)}
    .choice:last-child{border-end-start-radius:var(--brand-radius);border-end-end-radius:var(--brand-radius)}
    .choice:has(input:checked){z-index:1;border-color:var(--brand-line);color:var(--brand-primary);font-weight:600}
    .page .form-card.k-tap .choice{margin:0;border-radius:var(--brand-radius);box-shadow:0 1px 1px rgba(13,37,61,.03),0 3px 6px rgba(13,37,61,.05)}
    .page .form-card.k-tap .choice:has(input:checked){border-color:var(--brand-primary)}
    .page .bar i{background:linear-gradient(90deg,var(--brand-primary),var(--brand-3) 60%,var(--brand-2))}
    .btn{box-shadow:0 1px 2px rgba(13,37,61,.12),0 6px 14px -4px color-mix(in srgb,var(--brand-primary) 45%,transparent)}`,

  // Large tight type and a ruled grid of answers, black on white.
  vector: `${TIDY}
    h1.heading{letter-spacing:-.052em;line-height:1.02}
    [data-cl-step]>h2.heading{border-bottom:1px dashed var(--brand-hover);font-weight:500}
    .field{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 2px #fff,0 0 0 4px var(--brand-2)}
    .page .choices{gap:0;padding:0 1px 1px 0}
    .choice{min-height:50px;margin:0 -1px -1px 0;border-radius:0}
    ${TWO}
    .choice:has(input:checked){z-index:1;border-color:var(--brand-primary);background:#fff;box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:500}
    .page .form-card.k-tap .choice{margin:0;border-radius:var(--brand-radius)}
    .btn,.btn-secondary{padding:0 22px;font-weight:500}`,

  // A tall serif title, soft wells to type in, and picks that turn black with an amber mark.
  nocturne: `${TIDY}
    h1.heading{letter-spacing:-.022em;line-height:1}
    header .text{font-size:16px}
    [data-cl-step]>h2.heading{align-items:baseline;padding-bottom:0;border-bottom:0;font-family:var(--brand-head);font-size:27px;font-weight:400;letter-spacing:-.012em}
    .field{border-color:var(--brand-field);box-shadow:inset 0 1px 2px rgba(12,13,15,.05)}
    .field:focus{border-color:var(--brand-primary);background:#fff;box-shadow:0 0 0 4px var(--brand-soft)}
    ${TWO}
    .choice{border-color:var(--brand-line);background:#fff}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary);font-weight:500}
    .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-primary)}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-primary)}
    .btn,.btn-secondary{min-height:48px;padding:0 24px}
    .btn{background:linear-gradient(180deg,rgba(255,255,255,.17),rgba(255,255,255,0) 62%),var(--brand-primary);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 6px 14px -6px rgba(12,13,15,.5)}`,

  // Answers sit in a gray tray, and the one picked lifts out of it.
  tandem: `${TIDY}
    h1.heading{letter-spacing:-.036em;line-height:1.06}
    [data-cl-step]>h2.heading{align-items:center;padding:12px 16px;border-bottom:0;border-radius:var(--brand-radius);background:var(--brand-soft);font-family:var(--brand-head);font-weight:700}
    .label{font-weight:600}
    .field{min-height:46px;box-shadow:0 1px 2px rgba(36,36,36,.06)}
    .page .choices{gap:4px;padding:5px;border-radius:calc(var(--brand-radius) + 4px);background:var(--brand-soft)}
    .choice{border-color:transparent;background:transparent;font-weight:500}
    ${TWO}
    .choice:hover{border-color:transparent;background:rgba(255,255,255,.65)}
    .choice:has(input:checked){border-color:transparent;background:#fff;box-shadow:0 0 0 1px rgba(36,36,36,.08),0 1px 2px rgba(36,36,36,.08),0 4px 8px -2px rgba(36,36,36,.1);font-weight:600}
    .btn,.btn-secondary{min-height:50px;padding:0 26px;font-size:15.5px}
    .btn{box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 1px 2px rgba(36,36,36,.2),0 8px 16px -6px rgba(36,36,36,.35)}
    .btn-secondary{background:#fff}`,

  // Everything round and centered, in a calm periwinkle.
  dusk: `${TIDY}
    header{text-align:center}
    header .text{margin-inline:auto}
    h1.heading{letter-spacing:-.022em;line-height:1.06}
    [data-cl-step]>h2.heading{font-size:17px;font-weight:500}
    .field{min-height:48px;padding:0 20px;border-color:var(--brand-field)}
    textarea.field{padding:14px 20px}
    .field:focus{border-color:var(--brand-primary);background:#fff;box-shadow:0 0 0 4px var(--brand-soft)}
    ${TWO}
    .choice{min-height:48px;padding:8px 16px 8px 20px;background:#fff}
    ${END}
    .choice:has(input:checked){box-shadow:inset 0 0 0 1px var(--brand-primary);font-weight:500}
    .choice input[type=checkbox]{border-radius:50%}
    .page .nav{justify-content:center}
    .btn,.btn-secondary{min-height:48px;padding:0 28px;font-weight:500}`,

  // Warm gray fields, capital headings and one bright lime button.
  citron: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.032em;line-height:1.05}
    [data-cl-step]>h2.heading{padding:0 0 9px;border-bottom-color:var(--brand-text);font-size:12.5px;font-weight:500;letter-spacing:.07em;text-transform:uppercase}
    .field{min-height:48px;border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-hover)}
    .field:focus{background:#fff}
    ${TWO}
    .choice{min-height:48px;border-color:var(--brand-line);background:#fff}
    .choice:has(input:checked){background:var(--brand-soft);font-weight:500}
    .choice input:checked{color:var(--brand-primary)}
    .btn,.btn-secondary{min-height:48px;font-weight:500}`,

  // Gray cards that turn white with an orange line when picked.
  ember: `${TIDY}
    h1.heading{letter-spacing:-.034em;line-height:1.05}
    [data-cl-step]>h2.heading{font-family:var(--brand-head);font-size:19px;font-weight:600;letter-spacing:-.02em}
    .label{font-weight:600}
    .field{min-height:50px;padding-inline:15px;box-shadow:0 1px 3px rgba(21,25,30,.05)}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:54px;padding-inline:15px;border-color:var(--brand-2);background:var(--brand-2);font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-primary);background:#fff;box-shadow:0 4px 12px -4px rgba(21,25,30,.16)}
    .btn,.btn-secondary{min-height:50px;padding:0 26px}`,

  // Deep teal with an aqua to lavender blend on picks and around the button.
  lagoon: `${TIDY}
    h1.heading{letter-spacing:-.036em;line-height:1.06}
    [data-cl-step]>h2.heading{border-bottom:2px solid;border-image:linear-gradient(90deg,var(--brand-2),var(--brand-3),var(--brand-4)) 1;font-size:17px}
    .field{min-height:48px;padding-inline:16px}
    .field:focus{border-color:var(--brand-3);background:#fff;box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-2) 35%,transparent)}
    ${TWO}
    .choice{min-height:50px;padding-inline:16px;background:#fff}
    .choice:has(input:checked){background:linear-gradient(100deg,color-mix(in srgb,var(--brand-2) 24%,#fff),color-mix(in srgb,var(--brand-3) 18%,#fff) 55%,color-mix(in srgb,var(--brand-4) 28%,#fff));font-weight:600}
    .page .bar i{background:linear-gradient(90deg,var(--brand-2),var(--brand-3) 55%,var(--brand-4))}
    .page .bar{height:5px}
    .btn,.btn-secondary{min-height:50px;padding:0 28px}
    .btn{border:2px solid transparent;background:linear-gradient(var(--brand-primary),var(--brand-primary)) padding-box,linear-gradient(95deg,var(--brand-2),var(--brand-3) 50%,var(--brand-4)) border-box var(--brand-primary)}`,

  // A page of notes: a heavy title, plain rows, and answers as soft colored tags.
  folio: `${TIDY}
    h1.heading{letter-spacing:-.036em;line-height:1.05}
    [data-cl-step]>h2.heading{padding-bottom:0;border-bottom:0;font-size:21px;font-weight:700;letter-spacing:-.02em}
    .label{color:var(--brand-muted)}
    .field{border-color:var(--brand-field)}
    .field:hover{border-color:var(--brand-line)}
    .field:focus{border-color:var(--brand-5);background:#fff;box-shadow:0 0 0 3px var(--brand-2)}
    ${CHIPS}
    .choice{padding:8px 14px 8px 12px;border-color:transparent;background:var(--brand-2);font-weight:500}
    .choice:nth-child(4n+2){background:var(--brand-3)}
    .choice:nth-child(4n+3){background:var(--brand-4)}
    .choice:nth-child(4n){background:var(--brand-soft)}
    .page .form-card.k-quiz .choice{background:var(--brand-field)}
    .choice:hover{border-color:var(--brand-line)}
    .choice:has(input:checked){border-color:var(--brand-primary);box-shadow:inset 0 0 0 1px var(--brand-primary)}
    .page .form-card.k-quiz .choice:has(input:checked){background:var(--brand-2)}
    .choice input{border-color:color-mix(in srgb,var(--brand-text) 55%,transparent)}`,

  // Cream fields, a deep green, and three small stones before each page's name.
  meadow: `${TIDY}
    h1.heading{letter-spacing:-.044em;line-height:1.04}
    [data-cl-step]>h2.heading{padding:2px 0 2px 46px;border-bottom:0;background:radial-gradient(circle at 7px 50%,var(--brand-2) 0 5.5px,transparent 6px),radial-gradient(circle at 20px 50%,var(--brand-3) 0 5.5px,transparent 6px),radial-gradient(circle at 33px 50%,var(--brand-4) 0 5.5px,transparent 6px);font-family:var(--brand-head);font-size:19px;letter-spacing:-.02em}
    .label{font-weight:600}
    .field{min-height:48px;padding-inline:16px}
    .field:focus{background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    .choice{min-height:50px;padding-inline:16px;background:#fff;box-shadow:0 2px 0 var(--brand-line);font-weight:500}
    .choice:has(input:checked){box-shadow:0 2px 0 var(--brand-primary)}
    .page .bar{height:6px}
    .btn,.btn-secondary{min-height:50px;padding:0 26px}`,

  // A light sans title over serif text, square corners, and small blue marks at the ends of each rule.
  atrium: `${TIDY}
    h1.heading{letter-spacing:-.045em;line-height:1.02}
    header .text{font-size:17px}
    [data-cl-step]>h2.heading{padding:0 0 13px;border-bottom:0;background:linear-gradient(var(--brand-2),var(--brand-2)) 0 100%/5px 5px no-repeat,linear-gradient(var(--brand-2),var(--brand-2)) 100% 100%/5px 5px no-repeat,linear-gradient(var(--brand-line),var(--brand-line)) 0 calc(100% - 2px)/100% 1px no-repeat;font-family:var(--brand-head);font-weight:400;font-size:19px;letter-spacing:-.02em}
    .label,.field,.choice,.check,.val,.pl,.bt,.xq,.rk,.btn,.btn-secondary{font-family:var(--brand-head)}
    .field:focus{border-color:var(--brand-text);background:#fff;box-shadow:inset 0 -2px 0 var(--brand-2)}
    .page .choices{gap:0;padding:0 1px 1px 0}
    .choice{min-height:50px;margin:0 -1px -1px 0}
    ${TWO}
    .choice:has(input:checked){z-index:1;border-color:var(--brand-line);background:#fff;box-shadow:inset 0 2px 0 var(--brand-2);font-weight:500}
    .choice input:checked{border-color:var(--brand-2);background:var(--brand-2)}
    .page .form-card.k-tap .choice{margin:0}
    .btn,.btn-secondary{font-weight:400}`,

  // Lavender pills that fill with deep violet, marked in lime.
  orchid: `${TIDY}
    h1.heading{letter-spacing:-.026em;line-height:1.1}
    [data-cl-step]>h2.heading{padding-bottom:0;border-bottom:0;font-size:18px;font-weight:600;letter-spacing:-.012em}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    ${CHIPS}
    .choice{padding:8px 18px 8px 13px;border-color:var(--brand-soft);border-radius:99px;background:var(--brand-soft);font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}
    .choice input{border-color:var(--brand-muted)}
    .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-text)}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-text)}
    .page .form-card.k-tap .choice,.page .form-card.k-quiz .choice{border-radius:var(--brand-radius)}
    .page .bar{height:5px}
    .btn,.btn-secondary{min-height:48px;padding:0 26px}`,

  // A friendly serif title, teal, and a coral dot before each page's name.
  terrace: `${TIDY}
    h1.heading{letter-spacing:-.022em;line-height:1.1}
    [data-cl-step]>h2.heading{padding:0 0 0 20px;border-bottom:0;background:radial-gradient(circle at 5px 52%,var(--brand-2) 0 4.5px,transparent 5px);font-family:var(--brand-head);font-size:21px;font-weight:600;letter-spacing:-.012em}
    .label{font-weight:600}
    .field{min-height:46px}
    .field:focus{box-shadow:0 0 0 3px var(--brand-soft)}
    ${TWO}
    ${END}
    .choice{min-height:50px;padding-inline:16px}
    .choice:has(input:checked){box-shadow:inset 0 0 0 .5px var(--brand-primary);font-weight:600}
    .page .bar{height:5px}
    .btn,.btn-secondary{min-height:48px;padding:0 26px}`,

  // Plum type, warm stone answers and a gold button.
  saffron: `${TIDY}${BRIGHT}
    h1.heading{color:var(--brand-2);letter-spacing:-.026em;line-height:1.1}
    [data-cl-step]>h2.heading{padding-bottom:11px;border-bottom:0;background:linear-gradient(var(--brand-primary),var(--brand-primary)) 0 100%/40px 3px no-repeat;color:var(--brand-2);font-size:18px}
    .label{font-weight:600}
    .field:focus{box-shadow:0 0 0 1px var(--brand-2),0 0 0 4px var(--brand-soft)}
    ${TWO}
    .choice{border-color:var(--brand-soft);background:var(--brand-soft)}
    .choice:hover{border-color:var(--brand-line)}
    .choice:has(input:checked){background:#fff;box-shadow:inset 4px 0 0 var(--brand-2);font-weight:600}
    .btn,.btn-secondary{min-height:46px}`,

  // Thin type on pale sage, with plain rows and a line at the start of each page's name.
  workbench: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1.08}
    [data-cl-step]>h2.heading{padding-bottom:0;border-bottom:0;justify-content:flex-start;font-size:19px;font-weight:400;letter-spacing:-.012em}
    [data-cl-step]>h2.heading::before{content:"_";margin-inline-end:-4px}
    [data-cl-step]>h2.heading::after{margin-inline-start:auto}
    .field{min-height:46px}
    .field:focus{background:#fff;box-shadow:0 0 0 3px var(--brand-soft)}
    .page .choices{gap:0}
    .choice{min-height:46px;padding:10px 2px;border:0;border-bottom:1px solid var(--brand-line);border-radius:0;background:transparent}
    ${END}
    .choice:has(input:checked){border-color:var(--brand-primary);background:transparent;font-weight:500}
    .page .form-card.k-tap .choice{border:1px solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field)}
    .page .form-card.k-tap .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft)}
    .page .form-card.k-quiz .choices{gap:0}
    .btn,.btn-secondary{min-height:46px;padding:0 24px;font-weight:400}`,

  // Raised edges on the button and answers, and a marker line under each page's name.
  fieldnotes: `${TIDY}${BRIGHT}
    h1.heading{letter-spacing:-.034em;line-height:1.06}
    [data-cl-step]>h2.heading{padding-bottom:0;border-bottom:0;font-family:var(--brand-head);font-size:19px;font-weight:700;letter-spacing:-.018em;text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--brand-primary) 55%,transparent);text-decoration-thickness:7px;text-decoration-skip-ink:none;text-underline-offset:-3px}
    [data-cl-step]>h2.heading{position:relative;padding-inline-end:56px}
    [data-cl-step]>h2.heading::after{position:absolute;inset-inline-end:0;bottom:2px}
    .label{font-weight:600}
    .field{box-shadow:inset 0 1px 2px rgba(35,37,29,.06)}
    ${CHIPS}
    .choice{padding:8px 15px 8px 12px;background:#fff;box-shadow:0 2.5px 0 var(--brand-line);font-weight:500}
    .choice:has(input:checked){transform:translateY(1.5px);background:var(--brand-soft);box-shadow:0 1px 0 var(--brand-2)}
    .btn,.btn-secondary{min-height:46px;font-weight:700}
    .btn{border-color:var(--brand-3);box-shadow:0 4px 0 var(--brand-3)}
    .btn-secondary{border-color:var(--brand-line);background:#fff;box-shadow:0 4px 0 var(--brand-line)}
    .btn:active,.btn-secondary:active{transform:translateY(3px);box-shadow:0 1px 0 var(--brand-3)}`,

  // Big type, crisp corners, and tiles that fill blue; a focused field shows corner handles.
  cobalt: `${TIDY}
    h1.heading{letter-spacing:-.03em;line-height:1}
    [data-cl-step]>h2.heading{border-bottom:2px solid var(--brand-text);font-size:17px;font-weight:700}
    .label{font-weight:600}
    .field{min-height:48px}
    .field:focus{border-color:var(--brand-primary);background:conic-gradient(var(--brand-primary) 0 0) 0 0/6px 6px no-repeat,conic-gradient(var(--brand-primary) 0 0) 100% 0/6px 6px no-repeat,conic-gradient(var(--brand-primary) 0 0) 0 100%/6px 6px no-repeat,conic-gradient(var(--brand-primary) 0 0) 100% 100%/6px 6px no-repeat,#fff;box-shadow:0 0 0 1px var(--brand-primary)}
    ${TWO}
    .page .choices{gap:6px}
    .choice{min-height:50px;border-color:#f2f2f2;background:#f2f2f2;font-weight:500}
    .choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}
    .choice input:checked{border-color:var(--brand-on-primary);background:var(--brand-on-primary);color:var(--brand-primary)}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-on-primary);background:var(--brand-on-primary);color:var(--brand-primary)}
    .btn,.btn-secondary{min-height:50px;padding:0 28px}`,

  // A very large title, violet, a soft halo around every field and green ticks.
  ultraviolet: `${TIDY}
    h1.heading{color:var(--brand-primary);letter-spacing:-.05em;line-height:.98}
    [data-cl-step]>h2.heading{padding-bottom:0;border-bottom:0;font-family:var(--brand-head);font-size:20px;font-weight:700;letter-spacing:-.02em}
    .page .fields{gap:24px 18px}
    .label{font-weight:600}
    .field{min-height:46px;box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-soft) 60%,transparent)}
    .field:focus{box-shadow:0 0 0 5px var(--brand-soft)}
    ${TWO}
    .choice{min-height:50px;font-weight:500}
    .choice:has(input:checked){box-shadow:0 0 0 3px var(--brand-soft);font-weight:600}
    .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-text)}
    .page .form-card.k-quiz .ask .choice input:checked{border-color:var(--brand-2);background:var(--brand-2);color:var(--brand-text)}
    .page .bar{height:6px}
    .btn,.btn-secondary{min-height:50px;padding:0 28px;font-weight:700}`,
};

/** Their ids, for sheets that hold every style and write the base once. */
export const TIDY_STYLES = Object.keys(B2B_LOOKS);
