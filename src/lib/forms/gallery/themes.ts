// The 78 form styles (docs/form-templates.md, Styles): each one's name, fonts and colors. How it draws a form (its
// heading, labels, fields, choices and button) is its look, in src/lib/studio/looks.ts; src/lib/studio/styleCss.ts puts
// the two together. A form is only the form: every style sits on plain white, and a team that wants a color behind its
// form picks one in the Studio (Design › Background). The app's forms, the cards and the website's template pages all
// read these, so a style picked anywhere is the style the form goes live with. Browser and server.
//
// Ideas for the named aesthetics come from the written guides in github.com/chrislemke/website_designs (MIT license,
// Copyright (c) 2026 Chris Lemke, kept in docs/licenses/website_designs.txt); the styles are our own.

const G = (family: string, axes = "") => ({ family, google: `${family.replace(/ /g, "+")}${axes ? `:${axes}` : ""}` });
const sans = (family: string, axes?: string) => ({ ...G(family, axes), css: `"${family}", ui-sans-serif, system-ui, sans-serif` });
const serif = (family: string, axes?: string) => ({ ...G(family, axes), css: `"${family}", ui-serif, Georgia, serif` });
const mono = (family: string, axes?: string) => ({ ...G(family, axes), css: `"${family}", ui-monospace, Menlo, monospace` });
const round = (family: string, axes?: string) => ({ ...G(family, axes), css: `"${family}", ui-rounded, system-ui, sans-serif` });

/** Every font a style uses, all from Google Fonts (open licenses). A form loads only its own one or two. */
export const FONTS = {
  inter: sans("Inter", "wght@400;500;600;700"),
  dm: sans("DM Sans", "wght@400;500;700"),
  bricolage: sans("Bricolage Grotesque", "wght@400;600;800"),
  fraunces: serif("Fraunces", "wght@400;600"),
  instrument: serif("Instrument Serif", "ital@0;1"),
  mono: mono("JetBrains Mono", "wght@400;600"),
  nunito: round("Nunito", "wght@400;600;800"),
  outfit: sans("Outfit", "wght@400;500;700"),
  space: sans("Space Grotesk", "wght@400;500;700"),
  playfair: serif("Playfair Display", "wght@400;600"),
  lora: serif("Lora", "wght@400;600"),
  sora: sans("Sora", "wght@400;600;700"),
  source: sans("Source Sans 3", "wght@400;600"),
  playfairItalic: serif("Playfair Display", "ital,wght@0,500;1,500"),
  plexMono: mono("IBM Plex Mono", "wght@400;500;600"),
  anton: sans("Anton"),
  archivo: sans("Archivo", "wght@400;500;700;800"),
  archivoBlack: sans("Archivo Black"),
  cinzel: serif("Cinzel", "wght@500;700"),
  garamond: serif("EB Garamond", "ital,wght@0,400;0,500;1,500"),
  quicksand: round("Quicksand", "wght@500;700"),
  plex: sans("IBM Plex Sans", "wght@400;500;600"),
  pixelify: mono("Pixelify Sans", "wght@400;600"),
  vt: mono("VT323"),
  limelight: serif("Limelight"),
  josefin: sans("Josefin Sans", "wght@400;600"),
  jost: sans("Jost", "wght@400;500;800"),
  abril: serif("Abril Fatface"),
  work: sans("Work Sans", "wght@400;500;600"),
  cormorant: serif("Cormorant Garamond", "wght@500;600"),
  caprasimo: serif("Caprasimo"),
  baskerville: serif("Libre Baskerville", "wght@400;700"),
  syne: sans("Syne", "wght@700;800"),
  bebas: sans("Bebas Neue"),
  fredoka: round("Fredoka", "wght@400;500;600"),
  caveat: round("Caveat", "wght@700"),
  patrick: round("Patrick Hand"),
  paytone: sans("Paytone One"),
  rubik: sans("Rubik", "wght@400;500;700"),
  elsie: serif("Elsie Swash Caps", "wght@400;900"),
  quattrocento: serif("Quattrocento", "wght@400;700"),
  bowlby: sans("Bowlby One"),
  oldStandard: serif("Old Standard TT", "ital,wght@0,400;0,700;1,400"),
  zilla: serif("Zilla Slab", "wght@400;500;700"),
  // The styles drawn from each trade's own paper.
  shareMono: mono("Share Tech Mono"),
  barlow: sans("Barlow", "wght@400;500;600;700"),
  barlowCondensed: sans("Barlow Condensed", "wght@500;600;700"),
  figtree: sans("Figtree", "wght@400;500;600;700"),
  jakarta: sans("Plus Jakarta Sans", "wght@400;500;600;700"),
  spectral: serif("Spectral", "wght@400;500;600"),
  publicSans: sans("Public Sans", "wght@400;600;700;800"),
  graduate: serif("Graduate"),
  courierPrime: mono("Courier Prime", "wght@400;700"),
  stencil: serif("Stardos Stencil", "wght@700"),
  pinyon: serif("Pinyon Script"),
  cormorantInfant: serif("Cormorant Infant", "wght@500;600;700"),
  gabarito: round("Gabarito", "wght@400;500;700"),
  oswald: sans("Oswald", "wght@400;500;600"),
  sairaCondensed: sans("Saira Condensed", "wght@500;600;700"),
  kalam: round("Kalam", "wght@400;700"),
  // The styles for companies that sell to companies.
  geist: sans("Geist", "wght@400;500;600"),
  hanken: sans("Hanken Grotesk", "wght@300;400;500;600"),
  schibsted: sans("Schibsted Grotesk", "wght@400;500;600"),
  onest: sans("Onest", "wght@400;500;600"),
  albert: sans("Albert Sans", "wght@400;500;600;700"),
  host: sans("Host Grotesk", "wght@300;400;500"),
  instrumentSans: sans("Instrument Sans", "wght@400;500;600"),
  newsreader: serif("Newsreader", "wght@400;500"),
  redHat: sans("Red Hat Display", "wght@400;500;700;800"),
} as const satisfies Record<string, { family: string; css: string; google: string }>;

export type FontKey = keyof typeof FONTS;

/** A Google Fonts address for these fonts. */
export const fontsUrl = (keys: FontKey[]) => `https://fonts.googleapis.com/css2?${[...new Set(keys)].map((k) => `family=${FONTS[k].google}`).join("&")}&display=swap`;

export type Theme = {
  id: string;
  name: string;
  /** A few words for the style menu. */
  mood: string;
  /** Words and fields. */
  font: FontKey;
  /** The title and section headings. */
  head: FontKey;
  headWeight: number;
  headItalic?: boolean;
  /** The title's size in px on a wide form. */
  h1: number;
  /** Behind the form: white, in every style. */
  card: "#ffffff";
  text: string;
  muted: string;
  /** Placeholders and stars not picked. */
  faint: string;
  border: string;
  /** A field's border on hover. */
  hover: string;
  field: string;
  /** Picked options and totals. */
  soft: string;
  accent: string;
  accentInk: string;
  /** More colors its look draws with, as --brand-2, --brand-3 and --brand-4. */
  more?: string[];
  radius: number;
  btnRadius: number;
  /** Border width of fields and choices. */
  bw: number;
  /** Made for companies that sell to companies: listed together in the style menus. */
  b2b?: true;
};

const t = (x: Omit<Theme, "card">): Theme => ({ ...x, card: "#ffffff" });

export const THEMES: Theme[] = [
  t({ id: "paper", name: "Paper", mood: "Clean and minimal", font: "inter", head: "inter", headWeight: 600, h1: 30, text: "#0a0a0a", muted: "#5f5f5b", faint: "#a3a3a0", border: "#d4d4d0", hover: "#8f8f8b", field: "#ffffff", soft: "#f4f4f2", accent: "#0a0a0a", accentInk: "#ffffff", radius: 8, btnRadius: 8, bw: 1 }),
  t({ id: "swiss", name: "Swiss", mood: "Strict grid, big type", font: "archivo", head: "archivo", headWeight: 800, h1: 58, text: "#111111", muted: "#5a5a5a", faint: "#9a9a9a", border: "#111111", hover: "#111111", field: "#ffffff", soft: "#f6f6f6", accent: "#d9000f", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "neubrutalist", name: "Neubrutalist", mood: "Thick borders, bright yellow", font: "space", head: "archivoBlack", headWeight: 400, h1: 36, text: "#000000", muted: "#333333", faint: "#767676", border: "#000000", hover: "#000000", field: "#ffffff", soft: "#ff9fbd", accent: "#ffe600", accentInk: "#000000", more: ["#ff9fbd"], radius: 0, btnRadius: 0, bw: 3 }),
  t({ id: "deco", name: "Art Deco", mood: "Gold lines, 1920s style", font: "josefin", head: "limelight", headWeight: 400, h1: 40, text: "#1d1a14", muted: "#6d5412", faint: "#a3997f", border: "#b08d2e", hover: "#7a5f17", field: "#ffffff", soft: "#fbf5e3", accent: "#1d1a14", accentInk: "#ecd68c", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "pastel", name: "Soft pastel", mood: "Soft and rounded", font: "fredoka", head: "fredoka", headWeight: 600, h1: 36, text: "#3b3350", muted: "#665d80", faint: "#8b83a1", border: "#e3dcf7", hover: "#6b4fc8", field: "#f4f0ff", soft: "#e2dbff", accent: "#6b4fc8", accentInk: "#ffffff", more: ["#ffe9b8", "#d9efff", "#ffdce6"], radius: 16, btnRadius: 18, bw: 2 }),
  t({ id: "midnight", name: "Midnight", mood: "Navy with inset labels", font: "sora", head: "sora", headWeight: 700, h1: 32, text: "#0d1433", muted: "#535d83", faint: "#8f98b8", border: "#c3cbe6", hover: "#7f8ec4", field: "#ffffff", soft: "#edf1ff", accent: "#2447d8", accentInk: "#ffffff", radius: 12, btnRadius: 12, bw: 1 }),
  t({ id: "coral", name: "Coral", mood: "Warm and bold", font: "bricolage", head: "bricolage", headWeight: 800, h1: 40, text: "#2b1610", muted: "#7a4f42", faint: "#a4796c", border: "#ffe6dd", hover: "#e2a693", field: "#ffeae2", soft: "#ffd9cc", accent: "#d63a14", accentInk: "#ffffff", radius: 14, btnRadius: 999, bw: 2 }),
  t({ id: "japandi", name: "Japandi", mood: "Calm, thin lines", font: "work", head: "cormorant", headWeight: 500, h1: 44, text: "#3a372f", muted: "#6b6555", faint: "#a29a86", border: "#b9b09d", hover: "#5d5a3c", field: "#ffffff", soft: "#f4f2ea", accent: "#5d5a3c", accentInk: "#ffffff", radius: 0, btnRadius: 2, bw: 1 }),
  t({ id: "editorial", name: "Editorial", mood: "Numbered questions", font: "source", head: "playfairItalic", headWeight: 500, headItalic: true, h1: 46, text: "#141210", muted: "#615c54", faint: "#9a948a", border: "#cfcac0", hover: "#141210", field: "#ffffff", soft: "#faf1f1", accent: "#a8202b", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "bauhaus", name: "Bauhaus", mood: "Geometric shapes", font: "jost", head: "jost", headWeight: 800, h1: 48, text: "#111111", muted: "#4d4d4d", faint: "#8f8f8f", border: "#111111", hover: "#111111", field: "#ffffff", soft: "#fff3c4", accent: "#d6000b", accentInk: "#ffffff", more: ["#003da5", "#ffd100"], radius: 0, btnRadius: 0, bw: 5 }),
  t({ id: "terminal", name: "Terminal", mood: "Monospaced prompts", font: "plexMono", head: "plexMono", headWeight: 600, h1: 26, text: "#111111", muted: "#5b5b5b", faint: "#8a8a8a", border: "#0b7a33", hover: "#0b7a33", field: "#ffffff", soft: "#e9f7ee", accent: "#0b7a33", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "seventies", name: "70s", mood: "Rainbow accents", font: "baskerville", head: "caprasimo", headWeight: 400, h1: 44, text: "#3e2723", muted: "#76564b", faint: "#a98a7d", border: "#b7410e", hover: "#b7410e", field: "#ffffff", soft: "#fbeccb", accent: "#b7410e", accentInk: "#ffffff", more: ["#e4a010", "#5c3a21"], radius: 999, btnRadius: 999, bw: 0 }),
  t({ id: "handdrawn", name: "Hand drawn", mood: "Hand-drawn borders", font: "patrick", head: "caveat", headWeight: 700, h1: 52, text: "#26323f", muted: "#566371", faint: "#8b96a2", border: "#26323f", hover: "#26323f", field: "#ffffff", soft: "#fff3cc", accent: "#c93a26", accentInk: "#ffffff", more: ["#ffe38a"], radius: 12, btnRadius: 20, bw: 2 }),
  t({ id: "tide", name: "Tide", mood: "Fresh and light", font: "outfit", head: "outfit", headWeight: 700, h1: 34, text: "#0b2540", muted: "#46627e", faint: "#7f97ae", border: "#0a66d6", hover: "#0b2540", field: "#eaf4ff", soft: "#d6e9ff", accent: "#0a66d6", accentInk: "#ffffff", radius: 12, btnRadius: 12, bw: 2 }),
  t({ id: "risograph", name: "Risograph", mood: "Two-color print style", font: "space", head: "syne", headWeight: 800, h1: 42, text: "#1f2a7a", muted: "#4a5396", faint: "#8b91bd", border: "#1f2a7a", hover: "#1f2a7a", field: "#ffffff", soft: "#ffe3e6", accent: "#1f2a7a", accentInk: "#ffffff", more: ["#ff7f8a"], radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "destijl", name: "De Stijl", mood: "Black grid, bold blocks", font: "work", head: "bebas", headWeight: 400, h1: 58, text: "#0a0a0a", muted: "#444444", faint: "#8a8a8a", border: "#000000", hover: "#000000", field: "#ffffff", soft: "#e8f0ff", accent: "#d40000", accentInk: "#ffffff", more: ["#ffd200", "#0047ab"], radius: 0, btnRadius: 0, bw: 6 }),
  t({ id: "lilac", name: "Lilac", mood: "Soft glow, friendly", font: "quicksand", head: "quicksand", headWeight: 700, h1: 34, text: "#251c3d", muted: "#62587f", faint: "#978db4", border: "#c9bdf5", hover: "#7c5cff", field: "#ffffff", soft: "#efe9ff", accent: "#6a48f0", accentInk: "#ffffff", radius: 14, btnRadius: 14, bw: 1.5 }),
  t({ id: "poster", name: "Poster", mood: "Bold and graphic", font: "archivo", head: "anton", headWeight: 400, h1: 60, text: "#000000", muted: "#333333", faint: "#6b6011", border: "#ffe14d", hover: "#000000", field: "#ffe14d", soft: "#fff3a8", accent: "#000000", accentInk: "#ffe14d", radius: 0, btnRadius: 0, bw: 3 }),
  t({ id: "botanical", name: "Botanical", mood: "Botanical illustration", font: "garamond", head: "garamond", headWeight: 500, headItalic: true, h1: 44, text: "#28331f", muted: "#5a6650", faint: "#93a085", border: "#7f916f", hover: "#3f5434", field: "#ffffff", soft: "#eef3e8", accent: "#47603a", accentInk: "#ffffff", radius: 0, btnRadius: 2, bw: 1.5 }),
  t({ id: "memphis", name: "Memphis", mood: "1980s patterns and shapes", font: "rubik", head: "bowlby", headWeight: 400, h1: 38, text: "#17121f", muted: "#4e465c", faint: "#8d8699", border: "#17121f", hover: "#17121f", field: "#ffffff", soft: "#ffe066", accent: "#f7259f", accentInk: "#17121f", more: ["#0cb2c0", "#fad141", "#ffb3dc"], radius: 0, btnRadius: 0, bw: 3 }),
  t({ id: "clay", name: "Clay", mood: "Earthy, rounded shapes", font: "lora", head: "lora", headWeight: 600, h1: 36, text: "#3b2719", muted: "#755c4a", faint: "#a48c78", border: "#b9532b", hover: "#3b2719", field: "#f8eee2", soft: "#f0dcc6", accent: "#b24a22", accentInk: "#ffffff", radius: 20, btnRadius: 24, bw: 2 }),
  t({ id: "magazine", name: "Magazine", mood: "Magazine masthead", font: "work", head: "abril", headWeight: 400, h1: 52, text: "#111111", muted: "#57534e", faint: "#918b83", border: "#111111", hover: "#c8102e", field: "#f4f2ee", soft: "#fdebee", accent: "#111111", accentInk: "#ffffff", more: ["#c8102e"], radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "grove", name: "Grove", mood: "Natural, leaf corners", font: "inter", head: "fraunces", headWeight: 600, h1: 36, text: "#1c2a21", muted: "#55645a", faint: "#8a988d", border: "#bcccbd", hover: "#2f6b4f", field: "#f6faf6", soft: "#e2efe5", accent: "#2f6b4f", accentInk: "#ffffff", radius: 16, btnRadius: 18, bw: 1 }),
  t({ id: "retro", name: "Retro", mood: "Pixel type, orange accents", font: "vt", head: "pixelify", headWeight: 600, h1: 38, text: "#2d1b0e", muted: "#6d5442", faint: "#9c8471", border: "#2d1b0e", hover: "#2d1b0e", field: "#ffffff", soft: "#ffd98a", accent: "#e4572e", accentInk: "#ffffff", more: ["#a83a17"], radius: 0, btnRadius: 0, bw: 3 }),
  t({ id: "commandline", name: "Command line", mood: "Dark fields, lime text", font: "mono", head: "mono", headWeight: 600, h1: 28, text: "#14161a", muted: "#555b66", faint: "#8d949f", border: "#14161a", hover: "#5f8f1c", field: "#ffffff", soft: "#eef7dd", accent: "#14161a", accentInk: "#b8f397", more: ["#9a5b00"], radius: 6, btnRadius: 6, bw: 1 }),
  t({ id: "gilded", name: "Gilded", mood: "Classic, framed in gold", font: "garamond", head: "cinzel", headWeight: 700, h1: 34, text: "#1f1a10", muted: "#6a5626", faint: "#a3976f", border: "#c6a03c", hover: "#8a6f22", field: "#ffffff", soft: "#faf4e1", accent: "#d0a63a", accentInk: "#1f1a10", radius: 0, btnRadius: 0, bw: 4 }),
  t({ id: "mint", name: "Mint", mood: "Bright, pill-shaped fields", font: "outfit", head: "outfit", headWeight: 700, h1: 34, text: "#0b3326", muted: "#436457", faint: "#7fa294", border: "#a9dfc6", hover: "#0b7d53", field: "#f1fbf6", soft: "#d3f3e3", accent: "#0b7d53", accentInk: "#ffffff", radius: 999, btnRadius: 999, bw: 1.5 }),
  t({ id: "midcentury", name: "Mid-century", mood: "Folder tabs, 1950s palette", font: "rubik", head: "paytone", headWeight: 400, h1: 38, text: "#2c2c2c", muted: "#5d5e58", faint: "#93948d", border: "#00776c", hover: "#2c2c2c", field: "#ffffff", soft: "#fdf1d5", accent: "#c2470f", accentInk: "#ffffff", more: ["#00776c", "#e8ab18"], radius: 10, btnRadius: 10, bw: 2 }),
  t({ id: "studio", name: "Studio", mood: "Camera-style frames", font: "space", head: "space", headWeight: 700, h1: 34, text: "#111111", muted: "#555555", faint: "#8d8d8d", border: "#111111", hover: "#d23c00", field: "#ffffff", soft: "#fff0e8", accent: "#d23c00", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "bubblegum", name: "Bubblegum", mood: "Pink, bold and rounded", font: "nunito", head: "nunito", headWeight: 800, h1: 38, text: "#3a0b45", muted: "#7a4a86", faint: "#a47fae", border: "#ff9ad5", hover: "#c01f8f", field: "#ffffff", soft: "#ffe0f3", accent: "#c01f8f", accentInk: "#ffffff", more: ["#ffc9e8"], radius: 22, btnRadius: 999, bw: 3 }),
  t({ id: "oldprint", name: "Old print", mood: "1890s print style", font: "oldStandard", head: "oldStandard", headWeight: 700, h1: 38, text: "#1c1a17", muted: "#5a554c", faint: "#918b7f", border: "#1c1a17", hover: "#6b1d2a", field: "#ffffff", soft: "#f3f0e9", accent: "#1c1a17", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "nouveau", name: "Art Nouveau", mood: "Curved tops, olive and plum", font: "quattrocento", head: "elsie", headWeight: 900, h1: 42, text: "#33381f", muted: "#646a45", faint: "#979c7c", border: "#6b7b3a", hover: "#6a3d7c", field: "#fbfaf3", soft: "#efe6f4", accent: "#6a3d7c", accentInk: "#ffffff", radius: 10, btnRadius: 10, bw: 1.5 }),
  t({ id: "harbor", name: "Harbor", mood: "Trusted and clear", font: "plex", head: "plex", headWeight: 600, h1: 32, text: "#0f1f3d", muted: "#4f5f7c", faint: "#8592ab", border: "#ced7e8", hover: "#1a48c4", field: "#f7f9fd", soft: "#e6edfc", accent: "#1a48c4", accentInk: "#ffffff", radius: 3, btnRadius: 3, bw: 1 }),
  t({ id: "matinee", name: "Matinee", mood: "Pastel tickets, centered", font: "zilla", head: "zilla", headWeight: 700, h1: 32, text: "#4a3728", muted: "#7a5d49", faint: "#8d7461", border: "#c45c4c", hover: "#a8432f", field: "#f9dcd6", soft: "#f4e3b8", accent: "#a8432f", accentInk: "#ffffff", more: ["#f4e3b8", "#d4e5ee"], radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "noir", name: "Noir", mood: "Black and elegant", font: "inter", head: "instrument", headWeight: 400, h1: 54, text: "#0e0e0e", muted: "#5a5a5a", faint: "#9a9a9a", border: "#0e0e0e", hover: "#0e0e0e", field: "#ffffff", soft: "#f1f1f1", accent: "#0e0e0e", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "sunrise", name: "Sunrise", mood: "Golden, raised buttons", font: "nunito", head: "nunito", headWeight: 800, h1: 36, text: "#3a2700", muted: "#75592a", faint: "#a98f5a", border: "#e9c46a", hover: "#c77700", field: "#ffffff", soft: "#fff0c2", accent: "#ffb627", accentInk: "#3a2700", more: ["#c77700"], radius: 14, btnRadius: 14, bw: 2 }),
  // Eighteen drawn from the paper and tools each trade already uses (docs/trade-styles.md).
  t({ id: "blueprint", name: "Blueprint", mood: "Drafting lines and title block", font: "barlow", head: "shareMono", headWeight: 400, h1: 34, text: "#0f2f5f", muted: "#41608d", faint: "#7e97ba", border: "#2b62ad", hover: "#0f2f5f", field: "#ffffff", soft: "#e6effb", accent: "#1c4f9c", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "workorder", name: "Work order", mood: "Job sheet with ruled boxes", font: "barlow", head: "barlowCondensed", headWeight: 700, h1: 48, text: "#16181b", muted: "#50555c", faint: "#878d95", border: "#16181b", hover: "#c14600", field: "#ffffff", soft: "#ffe9d6", accent: "#ff7a1a", accentInk: "#16181b", radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "chart", name: "Clinic chart", mood: "Calm rows on one chart", font: "figtree", head: "figtree", headWeight: 700, h1: 32, text: "#12333a", muted: "#47656c", faint: "#7f989e", border: "#9cc4ca", hover: "#0d6e7c", field: "#ffffff", soft: "#e4f4f5", accent: "#0d6e7c", accentInk: "#ffffff", radius: 12, btnRadius: 10, bw: 1.5 }),
  t({ id: "porcelain", name: "Porcelain", mood: "Smooth, bright and polished", font: "jakarta", head: "jakarta", headWeight: 600, h1: 34, text: "#1c2b3a", muted: "#566778", faint: "#8b9aa9", border: "#dbe5ee", hover: "#5a8fb5", field: "#f7fafc", soft: "#e3eff7", accent: "#2b6a94", accentInk: "#ffffff", radius: 18, btnRadius: 999, bw: 1 }),
  t({ id: "legalpad", name: "Legal pad", mood: "Yellow lines, red margin", font: "spectral", head: "spectral", headWeight: 600, h1: 38, text: "#1c2333", muted: "#565b69", faint: "#8a8d96", border: "#8fb0d6", hover: "#2f5c96", field: "#fff9d6", soft: "#fff3b0", accent: "#1f3a68", accentInk: "#ffffff", more: ["#d0433f"], radius: 0, btnRadius: 2, bw: 1 }),
  t({ id: "ledger", name: "Ledger", mood: "Green rows, tidy figures", font: "publicSans", head: "publicSans", headWeight: 700, h1: 32, text: "#14291f", muted: "#48604f", faint: "#80948a", border: "#8db59b", hover: "#1f6b43", field: "#ffffff", soft: "#e9f4ec", accent: "#1f6b43", accentInk: "#ffffff", radius: 0, btnRadius: 4, bw: 1 }),
  t({ id: "boarding", name: "Boarding pass", mood: "Ticket stub and tear line", font: "barlow", head: "barlowCondensed", headWeight: 700, h1: 44, text: "#0c2340", muted: "#4b6079", faint: "#8496aa", border: "#0c2340", hover: "#00759a", field: "#ffffff", soft: "#dff3fa", accent: "#0c2340", accentInk: "#ffffff", more: ["#00a3d3"], radius: 10, btnRadius: 10, bw: 2 }),
  t({ id: "chalkboard", name: "Chalkboard", mood: "White chalk on green board", font: "kalam", head: "kalam", headWeight: 700, h1: 42, text: "#20352b", muted: "#4d6358", faint: "#81958a", border: "#b98a52", hover: "#8a5f2c", field: "#ffffff", soft: "#e6efe9", accent: "#2f5a47", accentInk: "#ffffff", more: ["#f6e27f"], radius: 6, btnRadius: 6, bw: 5 }),
  t({ id: "varsity", name: "Varsity", mood: "Jersey stripes, block letters", font: "barlow", head: "graduate", headWeight: 400, h1: 40, text: "#131b36", muted: "#4d5573", faint: "#868daa", border: "#131b36", hover: "#b3182b", field: "#ffffff", soft: "#fdf0d0", accent: "#b3182b", accentInk: "#ffffff", more: ["#f2b632"], radius: 6, btnRadius: 6, bw: 2 }),
  t({ id: "receipt", name: "Guest check", mood: "Ticket rows and dotted lines", font: "courierPrime", head: "courierPrime", headWeight: 700, h1: 34, text: "#1d2a24", muted: "#4f5f57", faint: "#87958e", border: "#1d2a24", hover: "#a9372c", field: "#ffffff", soft: "#eaf5ec", accent: "#a9372c", accentInk: "#ffffff", more: ["#5c9b75"], radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "crate", name: "Market crate", mood: "Stenciled wood slats", font: "barlow", head: "stencil", headWeight: 700, h1: 46, text: "#3a2a17", muted: "#6c5638", faint: "#a08a6a", border: "#a67c45", hover: "#6d4a1e", field: "#f7ecd9", soft: "#ecd9b8", accent: "#3f6b2b", accentInk: "#ffffff", more: ["#8a5a24"], radius: 2, btnRadius: 2, bw: 2 }),
  t({ id: "letterpress", name: "Letterpress", mood: "Script title, fine lines", font: "cormorantInfant", head: "pinyon", headWeight: 400, h1: 60, text: "#3a3135", muted: "#6d5c63", faint: "#a3929a", border: "#c7a9ad", hover: "#8d5a66", field: "#ffffff", soft: "#f8eceb", accent: "#7d4a56", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1 }),
  t({ id: "waybill", name: "Waybill", mood: "Shipping label with bars", font: "publicSans", head: "publicSans", headWeight: 800, h1: 44, text: "#000000", muted: "#454545", faint: "#858585", border: "#000000", hover: "#000000", field: "#ffffff", soft: "#ffe9a8", accent: "#ffbf1f", accentInk: "#000000", radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "panel", name: "Panel", mood: "Settings rows, like an app", font: "figtree", head: "figtree", headWeight: 600, h1: 28, text: "#18181b", muted: "#5b5b64", faint: "#8f8f99", border: "#d9d9e0", hover: "#8b8b96", field: "#ffffff", soft: "#f1f1f5", accent: "#4338ca", accentInk: "#ffffff", radius: 14, btnRadius: 10, bw: 1 }),
  t({ id: "civic", name: "Civic", mood: "Plain, large and easy to read", font: "publicSans", head: "publicSans", headWeight: 700, h1: 40, text: "#0b0c0c", muted: "#474e52", faint: "#74797c", border: "#0b0c0c", hover: "#0b0c0c", field: "#ffffff", soft: "#eef1f2", accent: "#0a6b43", accentInk: "#ffffff", more: ["#ffd43b"], radius: 0, btnRadius: 0, bw: 2 }),
  t({ id: "film", name: "Contact sheet", mood: "Film strips and frame numbers", font: "barlow", head: "oswald", headWeight: 500, h1: 40, text: "#141414", muted: "#555555", faint: "#8c8c8c", border: "#141414", hover: "#141414", field: "#ffffff", soft: "#ffecc2", accent: "#141414", accentInk: "#ffc247", more: ["#ffc247"], radius: 4, btnRadius: 4, bw: 1 }),
  t({ id: "plate", name: "License plate", mood: "Embossed plates with bolts", font: "barlow", head: "sairaCondensed", headWeight: 700, h1: 46, text: "#12284b", muted: "#4a5c7a", faint: "#8391a8", border: "#12284b", hover: "#c22f2f", field: "#f6f8fb", soft: "#dfe8f5", accent: "#12284b", accentInk: "#ffffff", more: ["#c22f2f"], radius: 12, btnRadius: 12, bw: 3 }),
  t({ id: "pettag", name: "Pet tag", mood: "Round tags, playful and warm", font: "gabarito", head: "gabarito", headWeight: 700, h1: 42, text: "#2c2340", muted: "#625878", faint: "#978dac", border: "#2f8f9d", hover: "#1f6f7b", field: "#ffffff", soft: "#ffe8cf", accent: "#17707d", accentInk: "#ffffff", more: ["#ff9b54"], radius: 999, btnRadius: 999, bw: 2 }),
  // Four for companies that sell to companies (docs/b2b-forms.md): one quiet design, each with one dark color.
  t({ id: "signal", name: "Signal", mood: "Fine lines, cool blue picks", font: "inter", head: "inter", headWeight: 600, h1: 38, text: "#1c1d1f", muted: "#505967", faint: "#929aa6", border: "#d5dae1", hover: "#a4adba", field: "#ffffff", soft: "#f1f6ff", accent: "#202124", accentInk: "#ffffff", more: ["#266df0"], radius: 10, btnRadius: 10, bw: 1, b2b: true }),
  t({ id: "orbit", name: "Orbit", mood: "Compact, soft shadows, indigo", font: "inter", head: "inter", headWeight: 600, h1: 32, text: "#16171a", muted: "#5c5f6b", faint: "#8f93a1", border: "#dfe1e8", hover: "#b9bdcb", field: "#ffffff", soft: "#f0f1fc", accent: "#5e6ad2", accentInk: "#ffffff", radius: 8, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "prism", name: "Prism", mood: "Light title, color blend", font: "hanken", head: "hanken", headWeight: 300, h1: 44, text: "#0d253d", muted: "#50617a", faint: "#8595ab", border: "#d4dee9", hover: "#a3b4c8", field: "#ffffff", soft: "#f3f1ff", accent: "#533afd", accentInk: "#ffffff", more: ["#ff8a3d", "#f65bc4"], radius: 5, btnRadius: 5, bw: 1, b2b: true }),
  t({ id: "vector", name: "Vector", mood: "Big tight type, ruled grid", font: "geist", head: "geist", headWeight: 500, h1: 50, text: "#171717", muted: "#5c5c5c", faint: "#8f8f8f", border: "#e2e2e2", hover: "#a8a8a8", field: "#ffffff", soft: "#f5f5f5", accent: "#171717", accentInk: "#ffffff", more: ["#0068d6"], radius: 6, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "nocturne", name: "Nocturne", mood: "Tall serif title, black picks", font: "inter", head: "instrument", headWeight: 400, h1: 58, text: "#0c0d0f", muted: "#5b5e66", faint: "#8e929b", border: "#dcdee3", hover: "#a9adb6", field: "#f6f6f8", soft: "#f0f0f3", accent: "#0c0d0f", accentInk: "#ffffff", more: ["#ffb454"], radius: 14, btnRadius: 14, bw: 1, b2b: true }),
  t({ id: "tandem", name: "Tandem", mood: "Answers in a tray, chunky button", font: "inter", head: "jakarta", headWeight: 700, h1: 42, text: "#242424", muted: "#5f6470", faint: "#9196a1", border: "#e1e4e9", hover: "#b4b9c3", field: "#ffffff", soft: "#f3f4f6", accent: "#242424", accentInk: "#ffffff", radius: 12, btnRadius: 12, bw: 1, b2b: true }),
  t({ id: "dusk", name: "Dusk", mood: "Round, centered, periwinkle", font: "instrumentSans", head: "instrumentSans", headWeight: 500, h1: 46, text: "#1e1e2a", muted: "#5d5e78", faint: "#8f90a8", border: "#dcdde9", hover: "#aeb0cc", field: "#f3f3f9", soft: "#eceefd", accent: "#5266eb", accentInk: "#ffffff", radius: 24, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "citron", name: "Citron", mood: "Warm gray fields, lime button", font: "host", head: "host", headWeight: 400, h1: 48, text: "#1a1917", muted: "#62605a", faint: "#939088", border: "#dcd9d3", hover: "#b5b1a8", field: "#f4f2ef", soft: "#f8fbcf", accent: "#e4f222", accentInk: "#1a1917", more: ["#1a1917"], radius: 6, btnRadius: 6, bw: 1, b2b: true }),
  t({ id: "ember", name: "Ember", mood: "Gray cards, bright orange", font: "schibsted", head: "schibsted", headWeight: 600, h1: 48, text: "#15191e", muted: "#5b606a", faint: "#8d929d", border: "#dfe2ea", hover: "#b1b6c3", field: "#ffffff", soft: "#fff1ec", accent: "#e03a00", accentInk: "#ffffff", more: ["#f3f3f7"], radius: 10, btnRadius: 10, bw: 1, b2b: true }),
  t({ id: "lagoon", name: "Lagoon", mood: "Deep teal, aqua blend", font: "albert", head: "albert", headWeight: 600, h1: 44, text: "#01202e", muted: "#47626e", faint: "#7f97a1", border: "#cfe3ea", hover: "#8fb8c6", field: "#f5fbfd", soft: "#e0f8fb", accent: "#012e37", accentInk: "#ffffff", more: ["#42e8cb", "#37b6f6", "#b9a5f7"], radius: 16, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "folio", name: "Folio", mood: "Heavy title, colored tags", font: "inter", head: "inter", headWeight: 700, h1: 46, text: "#191918", muted: "#615d59", faint: "#97938e", border: "#dedbd7", hover: "#c4c0bb", field: "#f7f6f5", soft: "#f1efed", accent: "#191918", accentInk: "#ffffff", more: ["#e6f1fb", "#f2eafa", "#fdeede", "#2783de"], radius: 7, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "meadow", name: "Meadow", mood: "Cream fields, deep green", font: "onest", head: "onest", headWeight: 600, h1: 48, text: "#1b1a18", muted: "#625f58", faint: "#949088", border: "#e1ded4", hover: "#b8b4a6", field: "#f8f7f3", soft: "#e4f3ea", accent: "#035d44", accentInk: "#ffffff", more: ["#c9d63c", "#7cc7f5", "#ff9f7a"], radius: 14, btnRadius: 14, bw: 1, b2b: true }),
  t({ id: "atrium", name: "Atrium", mood: "Light sans over serif text", font: "newsreader", head: "host", headWeight: 400, h1: 52, text: "#111111", muted: "#626260", faint: "#95928c", border: "#d3cec6", hover: "#a5a097", field: "#faf9f6", soft: "#f3f1ed", accent: "#111111", accentInk: "#ffffff", more: ["#1b1fe0"], radius: 0, btnRadius: 4, bw: 1, b2b: true }),
  t({ id: "orchid", name: "Orchid", mood: "Lavender pills, deep violet", font: "hanken", head: "hanken", headWeight: 600, h1: 42, text: "#2a0b39", muted: "#6a5778", faint: "#9a8aa6", border: "#dfd5e8", hover: "#b9a5c9", field: "#ffffff", soft: "#f3ebfa", accent: "#5b1f76", accentInk: "#ffffff", more: ["#dee948"], radius: 12, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "terrace", name: "Terrace", mood: "Friendly serif title, teal", font: "figtree", head: "fraunces", headWeight: 600, h1: 44, text: "#1c2b2b", muted: "#55666a", faint: "#879598", border: "#cbd7d7", hover: "#96abab", field: "#ffffff", soft: "#e6f3f1", accent: "#0a7070", accentInk: "#ffffff", more: ["#f45d48"], radius: 8, btnRadius: 8, bw: 1.5, b2b: true }),
  t({ id: "saffron", name: "Saffron", mood: "Plum type, gold button", font: "albert", head: "albert", headWeight: 600, h1: 42, text: "#2c0a22", muted: "#6a5560", faint: "#9a8790", border: "#cec1b8", hover: "#a7958a", field: "#ffffff", soft: "#f4f0ed", accent: "#ffa81d", accentInk: "#1a0614", more: ["#4a0039"], radius: 4, btnRadius: 4, bw: 1, b2b: true }),
  t({ id: "workbench", name: "Workbench", mood: "Thin type, pale sage, plain rows", font: "host", head: "host", headWeight: 300, h1: 48, text: "#151515", muted: "#5d5c55", faint: "#8f8e85", border: "#d3d5c6", hover: "#a5a797", field: "#f4f5ed", soft: "#e9ebdf", accent: "#151515", accentInk: "#f4f5ed", radius: 12, btnRadius: 999, bw: 1, b2b: true }),
  t({ id: "fieldnotes", name: "Field notes", mood: "Raised buttons, marker lines", font: "publicSans", head: "publicSans", headWeight: 800, h1: 40, text: "#23251d", muted: "#5c5e52", faint: "#8f9185", border: "#bfc1b7", hover: "#8f9185", field: "#fdfdf8", soft: "#fdf1d3", accent: "#f0a52f", accentInk: "#17180f", more: ["#23251d", "#b17816"], radius: 6, btnRadius: 6, bw: 1.5, b2b: true }),
  t({ id: "cobalt", name: "Cobalt", mood: "Big type, blue tiles", font: "albert", head: "albert", headWeight: 700, h1: 54, text: "#080808", muted: "#5a5a5a", faint: "#8d8d8d", border: "#cfcfcf", hover: "#8d8d8d", field: "#ffffff", soft: "#eaf2ff", accent: "#146ef5", accentInk: "#ffffff", radius: 3, btnRadius: 3, bw: 1, b2b: true }),
  t({ id: "ultraviolet", name: "Ultraviolet", mood: "Very large title, violet halos", font: "figtree", head: "redHat", headWeight: 800, h1: 58, text: "#280f62", muted: "#62518c", faint: "#9385b6", border: "#d5c8fa", hover: "#a48af0", field: "#ffffff", soft: "#ece5fe", accent: "#5318eb", accentInk: "#ffffff", more: ["#b6e86c"], radius: 8, btnRadius: 8, bw: 1, b2b: true }),
  t({ id: "corporate", name: "Corporate", mood: "Clear, navy and precise", font: "inter", head: "inter", headWeight: 600, h1: 30, text: "#101828", muted: "#52607a", faint: "#8791a5", border: "#d3d9e3", hover: "#98a4b8", field: "#ffffff", soft: "#f3f6fa", accent: "#1f3f6e", accentInk: "#ffffff", radius: 6, btnRadius: 6, bw: 1, b2b: true }),
  t({ id: "graphite", name: "Graphite", mood: "Questions left, answers right", font: "plex", head: "plex", headWeight: 600, h1: 30, text: "#17191c", muted: "#5a5f66", faint: "#8d9299", border: "#d6d8db", hover: "#8d9299", field: "#ffffff", soft: "#f5f5f6", accent: "#26292e", accentInk: "#ffffff", radius: 4, btnRadius: 4, bw: 1, b2b: true }),
  t({ id: "advisory", name: "Advisory", mood: "Serif title, ruled answers", font: "source", head: "spectral", headWeight: 500, h1: 36, text: "#1b2430", muted: "#566170", faint: "#8a94a1", border: "#d2d6dc", hover: "#8a94a1", field: "#ffffff", soft: "#f5f6f7", accent: "#2c3a4b", accentInk: "#ffffff", radius: 2, btnRadius: 2, bw: 1, b2b: true }),
  t({ id: "slate", name: "Slate", mood: "Soft gray fields, compact", font: "figtree", head: "figtree", headWeight: 600, h1: 30, text: "#16202c", muted: "#546273", faint: "#8592a1", border: "#dde2e8", hover: "#a5b0bd", field: "#f6f7f9", soft: "#eef1f4", accent: "#34506b", accentInk: "#ffffff", radius: 8, btnRadius: 8, bw: 1, b2b: true }),
];

/** The styles for companies that sell to companies, and the rest. */
export const B2B_THEMES = THEMES.filter((x) => x.b2b);
export const OTHER_THEMES = THEMES.filter((x) => !x.b2b);

export const DEFAULT_THEME = "paper";
const BY_ID = new Map(THEMES.map((x) => [x.id, x]));
export const themeById = (id: string | undefined | null): Theme => BY_ID.get(id ?? "") ?? BY_ID.get(DEFAULT_THEME)!;
export const isTheme = (id: unknown): id is string => typeof id === "string" && BY_ID.has(id);

/** Calm styles for forms that ask about someone's health; the playful ones stay a click away in Look. */
const CLINIC = ["harbor", "paper", "tide", "midnight"];

/**
 * The styles for forms made for one job in each industry (`job` on the template), the best one first: mostly the ones
 * drawn from the trade's own paper (docs/trade-styles.md). The first 1,000 templates keep the style they have.
 */
export const TRADE_STYLES: Record<string, string[]> = {
  saas: ["panel", "blueprint"],
  agency: ["risograph", "film"],
  consulting: ["panel", "ledger"],
  legal: ["legalpad", "letterpress"],
  accounting: ["ledger", "receipt"],
  finance: ["ledger", "panel"],
  insurance: ["ledger", "civic"],
  real_estate: ["blueprint", "letterpress"],
  construction: ["workorder", "blueprint"],
  solar: ["sunrise", "blueprint"],
  healthcare: ["chart", "porcelain"],
  wellness: ["porcelain", "chart"],
  fitness: ["varsity", "panel"],
  beauty: ["porcelain", "letterpress"],
  education: ["chalkboard", "varsity"],
  ecommerce: ["waybill", "receipt"],
  manufacturing: ["blueprint", "workorder"],
  logistics: ["waybill", "plate"],
  automotive: ["plate", "workorder"],
  hospitality: ["boarding", "letterpress"],
  events: ["letterpress", "boarding"],
  nonprofit: ["civic", "crate"],
  hr: ["panel", "workorder"],
  it: ["panel", "blueprint"],
  food: ["receipt", "crate"],
  creative: ["film", "letterpress"],
  coaching: ["chalkboard", "panel"],
  pets: ["pettag", "chart"],
  faith: ["letterpress", "chalkboard"],
  sports: ["varsity", "chalkboard"],
  government: ["civic", "ledger"],
  media: ["oldprint", "film"],
  retail: ["receipt", "waybill"],
  architecture: ["blueprint", "film"],
  security: ["midnight", "plate"],
  agriculture: ["crate", "ledger"],
  personal: ["letterpress", "pettag"],
};

/** Styles that suit each industry, in turn, so a gallery of one industry still looks varied. */
const BY_INDUSTRY: Record<string, string[]> = {
  general: ["coral", "swiss", "pastel", "japandi", "neubrutalist", "tide", "seventies", "editorial", "paper", "handdrawn", "midnight", "deco", "bauhaus", "mint", "risograph", "harbor"],
  saas: ["midnight", "swiss", "terminal", "lilac", "neubrutalist", "tide", "studio", "commandline", "harbor", "destijl"],
  agency: ["neubrutalist", "studio", "editorial", "bauhaus", "poster", "risograph", "noir", "swiss"],
  consulting: ["editorial", "harbor", "swiss", "japandi", "noir", "midnight"],
  legal: ["gilded", "oldprint", "harbor", "editorial", "deco", "noir"],
  accounting: ["harbor", "mint", "swiss", "oldprint", "paper", "midnight"],
  finance: ["deco", "midnight", "gilded", "harbor", "swiss", "editorial"],
  insurance: ["harbor", "tide", "midnight", "mint", "paper", "lilac"],
  real_estate: ["midcentury", "japandi", "destijl", "gilded", "clay", "editorial", "studio", "deco"],
  construction: ["poster", "studio", "destijl", "retro", "harbor", "bauhaus", "clay"],
  solar: ["sunrise", "mint", "midcentury", "grove", "swiss"],
  healthcare: ["tide", "mint", "lilac", "paper", "midnight", "pastel"],
  wellness: ["japandi", "botanical", "lilac", "clay", "nouveau", "grove"],
  fitness: ["poster", "neubrutalist", "midnight", "sunrise", "bubblegum", "swiss"],
  education: ["handdrawn", "sunrise", "bauhaus", "retro", "pastel", "tide", "midcentury"],
  ecommerce: ["coral", "risograph", "bubblegum", "magazine", "studio", "memphis", "mint"],
  manufacturing: ["studio", "harbor", "commandline", "destijl", "swiss", "poster"],
  logistics: ["harbor", "midnight", "poster", "swiss", "terminal", "tide"],
  automotive: ["noir", "poster", "midcentury", "studio", "midnight", "seventies"],
  hospitality: ["matinee", "deco", "clay", "midcentury", "gilded", "nouveau", "japandi"],
  events: ["deco", "memphis", "matinee", "risograph", "noir", "seventies", "neubrutalist", "bubblegum"],
  nonprofit: ["grove", "handdrawn", "sunrise", "coral", "botanical", "editorial", "tide"],
  hr: ["lilac", "mint", "swiss", "pastel", "paper", "midcentury", "tide"],
  it: ["terminal", "commandline", "midnight", "retro", "harbor", "studio"],
  beauty: ["nouveau", "bubblegum", "noir", "lilac", "magazine", "coral", "clay"],
  food: ["matinee", "clay", "seventies", "coral", "oldprint", "midcentury", "sunrise", "handdrawn"],
  creative: ["risograph", "bauhaus", "magazine", "memphis", "editorial", "studio", "noir", "poster"],
  coaching: ["sunrise", "editorial", "lilac", "japandi", "grove", "coral"],
  pets: ["pastel", "handdrawn", "mint", "sunrise", "bubblegum", "grove"],
  faith: ["botanical", "oldprint", "grove", "paper", "japandi", "gilded", "tide"],
  sports: ["poster", "neubrutalist", "midnight", "seventies", "retro", "coral"],
  government: ["harbor", "swiss", "oldprint", "paper", "tide"],
  media: ["magazine", "editorial", "noir", "risograph", "oldprint", "studio", "poster"],
  retail: ["memphis", "coral", "seventies", "bubblegum", "studio", "neubrutalist", "mint"],
  architecture: ["destijl", "swiss", "studio", "japandi", "bauhaus", "midcentury", "noir"],
  security: ["commandline", "midnight", "terminal", "harbor", "noir"],
  agriculture: ["botanical", "grove", "clay", "oldprint", "sunrise", "mint"],
  personal: ["handdrawn", "pastel", "matinee", "nouveau", "bubblegum", "lilac", "seventies", "coral", "deco"],
};

/** Trade styles calm enough for a form about someone's health. */
const CLINIC_TRADE = ["chart", "porcelain", "harbor", "chart", "porcelain", "tide"];

/** What a form made for one job wears: its trade's two styles most of the time, and two of its industry's others between them. */
const jobStyles = (industry: string): string[] => {
  const [a, b] = TRADE_STYLES[industry] ?? [];
  const [c, d] = (BY_INDUSTRY[industry] ?? []).filter((x) => x !== a && x !== b);
  return a && b && c && d ? [a, b, c, a, b, d] : (BY_INDUSTRY[industry] ?? [DEFAULT_THEME]);
};

/** Each template's own style: the industry's styles in turn, in the order its templates appear. */
export function defaultThemes(all: { id: string; industry: string; phi?: boolean; job?: true; theme?: string }[]): Record<string, string> {
  const jobs: Record<string, string> = {};
  const at: Record<string, number> = {};
  const before: Record<string, string> = {};
  for (const x of all.filter((t) => t.job)) {
    if (x.theme) {
      jobs[x.id] = before[x.industry] = x.theme;
      continue;
    }
    const list = x.phi ? CLINIC_TRADE : jobStyles(x.industry);
    let n = at[x.industry] ?? 0;
    while (list[n % list.length] === before[x.industry]) n++;
    at[x.industry] = n + 1;
    jobs[x.id] = before[x.industry] = list[n % list.length]!;
  }
  const templates = all.filter((t) => !t.job);
  const seen: Record<string, number> = {};
  const last: Record<string, string> = {};
  const out: Record<string, string> = {};
  let calm = 0;
  for (const x of templates) {
    const list = BY_INDUSTRY[x.industry] ?? [DEFAULT_THEME];
    const n = seen[x.industry] ?? 0;
    seen[x.industry] = n + 1;
    let pick = list[n % list.length]!;
    if (x.phi) {
      // Never the same as the one before it in its industry, nor the one the next would wear.
      do pick = CLINIC[calm++ % CLINIC.length]!;
      while (pick === last[x.industry] || pick === list[(n + 1) % list.length]);
    }
    out[x.id] = last[x.industry] = pick;
  }
  return { ...out, ...jobs };
}
