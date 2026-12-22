// The smileys and the thumb, for a live form (extras.ts) and a template's card (gallery/card.ts), and the base rules of
// the questions extras.ts draws, which the website's forms take too (gallery/siteLook.ts). Browser and server.

const MOUTHS = ["M8 16.5c1-1.6 2.4-2.4 4-2.4s3 .8 4 2.4", "M8.5 16c1-.9 2.2-1.3 3.5-1.3s2.5.4 3.5 1.3", "M8 15h8", "M8 14c1 1.4 2.4 2 4 2s3-.6 4-2", "M7.5 13.5c1.2 2 2.7 3 4.5 3s3.3-1 4.5-3"];
export const FACE_NAMES = ["Very unhappy", "Unhappy", "Neutral", "Happy", "Very happy"];
export const face = (i: number) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><circle cx="9" cy="10" r=".9" fill="currentColor"/><circle cx="15" cy="10" r=".9" fill="currentColor"/><path d="${MOUTHS[i]}"/></svg>`;
export const THUMB = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M7 11v9H4v-9zM7 11l4-7c1.4 0 2.2 1 2 2.4L12.5 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/></svg>`;

/** Smileys, tables, time grids, items with how many, points and ranges, before a style dresses them. */
export const QUESTION_CSS = `.xr{display:flex;flex-direction:column;gap:8px}.xw{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.xw>.in{flex:1 1 120px;min-width:0}
.xf{display:flex;flex-wrap:wrap;gap:6px}.xf button{border:0;background:none;padding:4px;cursor:pointer;border-radius:999px;color:inherit;opacity:.55;line-height:0}.xf button[aria-checked=true]{opacity:1;box-shadow:0 0 0 2px currentColor}.xf svg{width:40px;height:40px}
.xt{width:100%;border-collapse:collapse}.xt th,.xt td{padding:6px;text-align:center;font-weight:inherit}.xt th:first-child,.xt td:first-child{text-align:start}.xt .in{width:100%;min-width:80px}.xs{overflow-x:auto}
.xq{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px 12px;align-items:center}.xq .in{width:76px;text-align:center}.xm{font-variant-numeric:tabular-nums;opacity:.75}
.xb{display:flex;gap:4px;flex-wrap:wrap}.xb button{min-width:32px}.xpop{border:1px solid currentColor;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px;max-height:280px;overflow:auto}`;
