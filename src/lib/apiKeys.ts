// API keys for the REST API and the CLI. A key is "clr_" and 40 random characters; a test key is "clr_test_" and 35
// (docs/transactional-newsletter-v4-plan.md T6). Only its SHA-256 is stored.

import { createHash, randomBytes } from "node:crypto";

export const KEY_PATTERN = /^clr_[A-Za-z0-9_-]{40}$/;

/** Random bytes in a live key (40 characters) and a test key (35 characters after "test_"). */
const LIVE_BYTES = 30;
const TEST_BYTES = 26;
/** How much of a key Settings shows: "clr_ab12" or "clr_test_ab1". */
const LIVE_PREFIX = 8;
const TEST_PREFIX = 12;

/** A new key, its hash and the prefix shown in Settings. */
export function makeKey(o: { test?: boolean } = {}) {
  const key = o.test ? `clr_test_${randomBytes(TEST_BYTES).toString("base64url")}` : `clr_${randomBytes(LIVE_BYTES).toString("base64url")}`;
  return { key, hash: hashKey(key), prefix: key.slice(0, o.test ? TEST_PREFIX : LIVE_PREFIX) };
}

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** The key in an Authorization header ("Bearer clr_..."), or null. */
export function keyFromHeader(header: string | null): string | null {
  const key = header?.replace(/^Bearer\s+/i, "").trim() ?? "";
  return KEY_PATTERN.test(key) ? key : null;
}

export { isScope, SCOPE_GROUPS, SCOPES, type Scope } from "./apiScopes.ts";
