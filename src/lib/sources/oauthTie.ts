// A sign-in at another tool comes back to the browser that started it. The link's signed state names the workspace, so
// without this, someone could send their own link to another person, and that person's account would join the sender's
// workspace. Starting sets a cookie; the state carries its hash; the way back checks one against the other.

import { createHash, randomBytes } from "node:crypto";
import { same } from "../sign.ts";
import { readState, type State } from "./oauth.ts";

const COOKIE = "claritia_signin";
const BYTES = 24;
/** As long as the state itself (signState in oauth.ts, and GitHub's 30 minutes). */
const MAX_AGE_S = 1800;
// The cookie's value. "a=1; claritia_signin=Ab_1-; b=2" gives "Ab_1-"; "claritia_signin2=x" gives nothing.
// https://regex101.com/?flavor=javascript&regex=(%3F%3A%5E%7C%3B%5Cs*)claritia_signin%3D(%5B%5Cw-%5D%2B)&testString=a%3D1%3B%20claritia_signin%3DAb_1-
const VALUE = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`);
const cookieOf = (request: Request) => VALUE.exec(request.headers.get("cookie") ?? "")?.[1] ?? null;
const hashOf = (v: string) => createHash("sha256").update(v).digest("base64url");

/** For the state of a sign-in link, and the headers of the answer that gives it. Two tabs share one cookie. */
export function tieTo(request: Request): { tied: string; headers: { "set-cookie": string } } {
  const v = cookieOf(request) ?? randomBytes(BYTES).toString("base64url");
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return { tied: hashOf(v), headers: { "set-cookie": `${COOKIE}=${v}; Path=/api; Max-Age=${MAX_AGE_S}; HttpOnly; SameSite=Lax${secure}` } };
}

/** Whether this browser started the sign-in. */
export function tiedHere(request: Request, tied: string | undefined): boolean {
  const v = cookieOf(request);
  return !!v && typeof tied === "string" && same(tied, hashOf(v));
}

/** The state a tool sent back, when this browser started it. */
export function stateHere(request: Request): State | null {
  const s = readState(new URL(request.url).searchParams.get("state"));
  return s && tiedHere(request, s.tied) ? s : null;
}
