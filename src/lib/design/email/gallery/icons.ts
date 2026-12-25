// The small icons emails show beside a line, as pictures the app serves (Gmail and Outlook show no SVG). Drawn on a
// 24 by 24 grid here; scripts/email-icons.mjs turns them into public/email/icons/<name>.png.

export const ICON_PATHS = {
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="#1f2733"/>',
  shield: '<path d="M12 3.5l7 2.5v5.500c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2.2 2.200L15.2 10"/>',
  coins: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  chat: '<path d="M4 6.500A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.500v7a2.5 2.5 0 0 1-2.5 2.500H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.500z"/>',
  chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
  users: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.5-3.5 2.5-5 5.5-5s5 1.5 5.5 5M15.5 6a2.7 2.7 0 0 1 0 5M17 14.500c2 .5 3 2 3.5 4.5"/>',
  flag: '<path d="M6 21V4M6 5c4-2.5 7 2 12 0v8.500c-5 2-8-2.5-12 0"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.500V12l3 2"/>',
  key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.500L19.5 4M16 7.500l2.5 2.5"/>',
  swap: '<path d="M4 8.500h14l-3.5-4M20 15.500H6l3.5 4"/>',
  list: '<path d="M9 6.500h11M9 12h11M9 17.500h11"/><path d="M4 6.500h.5M4 12h.5M4 17.500h.5" stroke-width="2.6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  page: '<path d="M7 3.500h7l4.5 4.500v11a1.5 1.5 0 0 1-1.5 1.500H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.500z"/><path d="M14 3.500V8h4.500M9 12.500h6M9 16h4"/>',
} as const;
export type IconName = keyof typeof ICON_PATHS;

/** The same address in every email, also ones made on a computer or a test server: it's what readers' mail apps open. */
const ICON_BASE = "https://app.tryclaritia.com/email/icons/";
export const iconUrl = (name: IconName) => `${ICON_BASE}${name}.png`;
