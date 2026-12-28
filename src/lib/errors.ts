// What a person may see when something fails. Two kinds of errors:
//   - ours, written for people: a UserError thrown in our code, or a message our database functions raise
//     (every `raise exception` in supabase/migrations, which Postgres tags with code P0001);
//   - everything else (a constraint, a timeout, a vendor's 500, a bug). Those are never shown as they are: the
//     database's common ones get a plain sentence, and the rest get GENERIC while the details go to the server log.
// Used by the API routes (src/lib/http.ts fail) and the screens (src/lib/attempt.ts errorText). Runs in both.

import { dbWords } from "./dbWords.ts";

/** An error whose message was written for the person who will read it. */
export class UserError extends Error {}

export const GENERIC = "Something went wrong. Try again in a moment.";

// "(Ref 7KQ2M)" at the end of a message: the code that finds this error in the logs. Older server answers said
// "(Reference 1a2b3c4d)"; both read the same.
const REF = /\s*\((?:Ref|Reference) ([A-Za-z0-9]{4,12})\)\s*$/;

/** A short code to find an error in the logs: "7KQ2M". */
export function newRef() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 5; i++) out += abc[Math.floor(Math.random() * abc.length)];
  return out;
}

/** Split "words (Ref 7KQ2M)" into the words and the ref, for the error box. */
export function splitRef(text: string): { words: string; ref: string | null } {
  const m = REF.exec(text);
  return m ? { words: text.replace(REF, ""), ref: m[1]! } : { words: text, ref: null };
}

/** Said when the database hasn't had the migration a screen needs yet. */
export const NOT_SET_UP = "This feature isn't available yet: a database update is pending.";

// Postgres and PostgREST codes that have a plain meaning a person can act on.
const PLAIN: Record<string, string> = {
  "23505": "This item already exists.",
  "23503": "A required item no longer exists. Reload the page and try again.",
  "23502": "A required value is missing.",
  "23514": "One of the values isn't allowed.",
  "22001": "One of the values is too long.",
  "22P02": "One of the values isn't valid.",
  "42501": "You don't have permission to do this.",
  "57014": "The request timed out. Try again.",
  PGRST116: "This item couldn't be found. It may have been deleted.",
  PGRST301: "Please sign in again.",
  // A table or column a newer migration adds, before the server's database has had it (deploy.sh runs migrations;
  // the autodeploy container doesn't).
  "42P01": NOT_SET_UP,
  "42703": NOT_SET_UP,
  PGRST204: NOT_SET_UP,
  PGRST205: NOT_SET_UP,
};

/** The message a person may see for this error, or null when it isn't safe to show and GENERIC should be used. */
export function userMessage(e: unknown): string | null {
  if (e instanceof UserError) return e.message;
  if (e && typeof e === "object") {
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (code === "P0001" && typeof message === "string" && message.trim()) return dbWords(message);
    if (typeof code === "string" && PLAIN[code]) return PLAIN[code]!;
  }
  // The browser couldn't reach the server at all.
  if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) return "Unable to connect to Claritia. Check your connection and try again.";
  return null;
}

// Codes that say the data itself was refused, so the same call can never work: a bad value (class 22), a missing one, or
// one a rule forbids. Everything else (a timeout, a lost connection, a migration still to come) may work later.
const REFUSED = /^(22...|23502|23514|PGRST102)$/;

/** Whether the database refused the data itself. Never try such a call again, and never tell someone it's saved. */
export const isRefused = (e: { code?: string } | null | undefined) => REFUSED.test(e?.code ?? "");

/** A database error as an Error that keeps its code, so userMessage can read it. */
export function dbError(e: { message: string; code?: string }): Error {
  return Object.assign(new Error(e.message), { code: e.code });
}
