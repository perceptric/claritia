// What the browser is told about the app's own pages: no other site may show them in a frame (where a person could be
// led to press Allow or Delete without seeing it), and the page's address stays out of what other sites are told.
// A team's public pages are shown inside its own site, so they go without: forms (/f), landing pages (/l, /lp) and
// the calendar of a follow-up (/m).

const PUBLIC = /^\/(?:f|l|lp|m)(?:\/|$)/;
const YEAR_S = 31_536_000;

const APP = {
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

/** `secure`: the app's own domain, which is always on https. A local copy isn't told to be. */
export function pageHeaders(pathname: string, secure: boolean): Record<string, string> {
  if (PUBLIC.test(pathname)) return {};
  return secure ? { ...APP, "Strict-Transport-Security": `max-age=${YEAR_S}` } : APP;
}
