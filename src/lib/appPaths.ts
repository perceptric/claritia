// App addresses that a route file would catch first. /forms/<file> is the form script's route (v1.js and its hashed
// copies, src/app/forms/[file]), so a form's own page, /forms/<id> and below, would answer "Not found" on reload.
// The proxy rewrites those to the app's catch-all page; the address in the browser stays the same, and the app reads
// it from there (src/components/app/ClientApp.tsx).

export const APP_SHELL = "/app-shell";

/** Where the proxy sends an app address that a route would catch, or null to leave it alone. */
export function appShellPath(pathname: string): string | null {
  // Landing pages' screens (/pages/sites, /pages/<id>) sit beside the files a published page loads from /pages
  // (site.css, embed.js, inter.woff2, src/app/pages): an address whose last part has no file ending is the app's.
  // Matches "/pages/sites" and "/pages/1b2c/x"; not "/pages/site.css" or "/pages".
  // https://regex101.com/?regex=%5E%5C%2Fpages%5C%2F(%3F%3A%5B%5E%2F%5D%2B%5C%2F)*%5B%5E%2F.%5D%2B%5C%2F%3F%24
  if (/^\/pages\/(?:[^/]+\/)*[^/.]+\/?$/.test(pathname)) return `${APP_SHELL}${pathname}`;
  const m = pathname.match(/^\/forms\/([^/]+)(\/.*)?$/);
  if (!m) return null;
  // The script itself: v1.js and v1.<hash>.js.
  if (!m[2] && /\.js$/.test(m[1]!)) return null;
  return `${APP_SHELL}${pathname}`;
}
