// How an email goes up to an ad platform: SHA-256 of the trimmed, lower-case address, as 64 hex characters. Google
// Customer Match, Meta Custom Audiences and LinkedIn's matched audiences all take it in this form.

import { createHash } from "node:crypto";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const hashEmail = (email: string) => createHash("sha256").update(normalizeEmail(email), "utf8").digest("hex");

/** Each address hashed once, in order; blanks left out. */
export function hashEmails(emails: readonly string[]): string[] {
  return [...new Set(emails.map(normalizeEmail).filter(Boolean))].map(hashEmail);
}
