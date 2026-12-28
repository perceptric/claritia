import { bodyOf } from "@/lib/body";
import { isScope, makeKey } from "@/lib/apiKeys";
import { requireUser } from "@/lib/serverAuth";
import { fail } from "@/lib/http";

const NAME_MAX = 60;
const DAY_MS = 86_400_000;
/** Expiry choices in days; "never" is no expiry, and a date (YYYY-MM-DD) is also taken. */
const EXPIRES: Record<string, number | null> = { never: null, "30": 30, "90": 90, "365": 365 };

/**
 * Make an API key for a workspace (docs/transactional-newsletter-v4-plan.md T2, T6): { workspaceId, name, expires,
 * scopes, test, domain }. domain keeps a key with only emails:send to one sending domain. scopes left out or empty is full access. The key comes back once; only its hash is kept.
 */
export async function POST(request: Request) {
  // Making an API key is an owner-level action: Supabase Auth confirms the session is still live.
  const auth = await requireUser(request, { fresh: true });
  if ("denied" in auth) return auth.denied;
  const body = (await bodyOf(request)) as { workspaceId?: unknown; name?: unknown; expires?: unknown; scopes?: unknown; test?: unknown; domain?: unknown };
  if (typeof body.workspaceId !== "string") return Response.json({ error: "Missing workspace." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > NAME_MAX) return Response.json({ error: "Name the key (up to 60 characters)." }, { status: 400 });
  const scopes = Array.isArray(body.scopes) ? body.scopes : [];
  if (!scopes.every(isScope)) return Response.json({ error: "Unknown scope." }, { status: 400 });
  const exp = typeof body.expires === "string" ? body.expires : "never";
  const days = exp in EXPIRES ? EXPIRES[exp] : undefined;
  const at = days === undefined ? Date.parse(exp) : null;
  if (days === undefined && (at === null || Number.isNaN(at) || at <= Date.now())) return Response.json({ error: "Select an expiry date in the future." }, { status: 400 });
  const expiresAt = days ? new Date(Date.now() + days * DAY_MS).toISOString() : at ? new Date(at).toISOString() : null;
  const test = body.test === true;

  const { key, hash, prefix } = makeKey({ test });
  const { data: id, error } = await auth.sb.rpc("create_api_key_v2", {
    p_workspace: body.workspaceId,
    p_name: name,
    p_prefix: prefix,
    p_hash: hash,
    p_scopes: scopes.length ? scopes : null,
    p_expires: expiresAt,
    p_test: test,
    p_domain: typeof body.domain === "string" && body.domain ? body.domain : null,
  });
  if (error) return fail(error, 400);
  return Response.json({ id, key });
}
