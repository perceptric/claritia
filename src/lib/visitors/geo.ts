// A visitor's country from their address, on this server: DB-IP's free IP to Country Lite database (CC BY 4.0,
// credited where it shows, on Visitors), shipped as `@ip-location-db/dbip-country-mmdb`. Read once, on the first
// visit that needs it; no address leaves the server and nothing is paid. A CDN's own country header, where there is
// one, wins (edgeCountry in src/lib/forms/server.ts).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Reader, type Response } from "mmdb-lib";

/** ip-location-db's rows: just the two letters (not MaxMind's shape, which the reader's types describe). */
type Row = { country_code?: string };

export const GEO_DB = join(
  process.cwd(),
  "node_modules",
  "@ip-location-db",
  "dbip-country-mmdb",
  "dbip-country.mmdb",
);

let reader: Reader<Response> | null | undefined;

/** The database, read once; null when it can't be read, so visits are kept without a country. */
function db(file = GEO_DB): Reader<Response> | null {
  if (reader !== undefined) return reader;
  try {
    reader = new Reader<Response>(readFileSync(file));
  } catch (e) {
    console.error(
      "[visits] no country database:",
      e instanceof Error ? e.message : e,
    );
    reader = null;
  }
  return reader;
}

/** Two capital letters for a real country; DB-IP's ZZ (unknown) and anything else is null. */
export function countryCode(row: Row | null | undefined): string | null {
  const c = String(row?.country_code ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "ZZ" && c !== "XX" ? c : null;
}

/** The country an address is in, as two letters ("VN"), or null for a private, broken or unknown address. */
export function countryOfIp(
  ip: string | null | undefined,
  file?: string,
): string | null {
  if (!ip) return null;
  const r = db(file);
  if (!r) return null;
  try {
    return countryCode(r.get(ip.trim()) as Row | null);
  } catch {
    return null;
  }
}
