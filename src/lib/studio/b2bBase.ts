// What the looks for companies that sell to companies are built from (b2bLooks.ts, b2bLooksNew.ts): one tidy base and a few
// pieces several of them use. Browser and server.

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
export const BRIGHT = `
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
export const TWO = "@container (min-width:520px){.page .choices{grid-template-columns:repeat(2,minmax(0,1fr))}}";
/** Choices side by side, each as wide as its words. */
export const CHIPS = ".page .choices{display:flex;flex-flow:row wrap;gap:8px}\n    .choice{width:auto}";
/** The mark after the words, at the far edge. */
export const END = ".choice{justify-content:space-between}\n    .choice input{order:1}";
