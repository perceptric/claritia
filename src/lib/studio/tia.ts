// Tia in Form Studio (docs/brand.md): Bubble, the same green chat bubble with a face as in the rest of the app
// (src/components/app/Tia.tsx), as one SVG string for the studio's plain DOM. At studio sizes she's an icon: no
// cheeks, no spark. `working` makes her blink and look up. Like the logo, her colors are the brand's own.

const GREEN = "#0C8C5E";
const INK = "#0B2A1E";

export const TIA_STYLE = `.tia{flex:none;overflow:visible}
.tia.working .tia-s-eyes{transform-box:fill-box;transform-origin:center;animation:tia-s-blink 2.4s ease infinite}
.tia.working .tia-s-pupils{transform:translate(2.5px,-3px)}
@keyframes tia-s-blink{0%,42%,50%,100%{transform:scaleY(1)}46%{transform:scaleY(.1)}}
@media (prefers-reduced-motion:reduce){.tia.working .tia-s-eyes{animation:none}}`;

export function tiaSvg(size = 20, working = false): string {
  return `<svg class="tia${working ? " working" : ""}" width="${size}" height="${size}" viewBox="8 12 104 104" aria-hidden="true"><path d="M34 28H86Q104 28 104 46V82Q104 100 86 100H52L36 114 38 100H34Q16 100 16 82V46Q16 28 34 28Z" fill="${GREEN}"/><g class="tia-s-eyes"><ellipse cx="49" cy="62" rx="8.5" ry="9.5" fill="#fff"/><ellipse cx="71" cy="62" rx="8.5" ry="9.5" fill="#fff"/><g class="tia-s-pupils"><circle cx="49" cy="63" r="4.6" fill="${INK}"/><circle cx="71" cy="63" r="4.6" fill="${INK}"/></g></g><path d="M54.5 74Q60 79 65.5 74" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/></svg>`;
}
