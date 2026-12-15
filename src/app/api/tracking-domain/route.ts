import { allows } from "@/lib/plans";
import { nextState, pointsAt } from "@/lib/domains/check";
import { cleanHostname, hostnameProblem } from "@/lib/domains/hostname";
import { addCert, certReady, checkCert, flyFromEnv, linkTarget, removeCert, type Fly } from "@/lib/domains/fly";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { SITE_HOST } from "@/lib/site";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Settings › Sending › Tracking domain (docs/transactional-newsletter-v4-plan.md K20, Pro): the links and open pixel in
// the workspace's emails use t.acme.com once its CNAME points at Claritia and its certificate is ready. Claritia
// counts opens and clicks itself (/o and /c), so the CNAME goes to Claritia, the same target as link domains.
//   GET ?workspaceId=                               the domain, its state and the CNAME target
//   POST { workspaceId, action: "add", hostname }   owners, on Pro: checked at once
//   POST { workspaceId, action: "check" }           check the DNS and the certificate again
//   POST { workspaceId, action: "remove" }          owners: links go back to Claritia's address

const COLS = "workspace_id, hostname, status, dns_ok, cert_ok, last_error, checked_at";
const NOT_FOUND = 404;
const SERVER = 500;
const FORBIDDEN = 403;
const PAYMENT = 402;
const CONFLICT = 409;
const UNAVAILABLE = 503;
const ERROR_CHARS = 300;

type Row = { workspace_id: string; hostname: string; status: "pending" | "active" | "failed"; dns_ok: boolean; cert_ok: boolean; last_error: string | null; checked_at: string | null };
type Db = NonNullable<ReturnType<typeof serviceClient>>;

async function context(request: Request, ws: unknown) {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  if (typeof ws !== "string" || !isUuid(ws)) return { denied: bad("Workspace not found.", NOT_FOUND) };
  const role = await roleIn(auth, ws);
  if (!role) return { denied: bad("Workspace not found.", NOT_FOUND) };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", SERVER) };
  return { role, db, ws };
}

async function state(db: Db, ws: string) {
  const [d, b] = await Promise.all([db.from("tracking_domains").select(COLS).eq("workspace_id", ws).maybeSingle(), db.from("workspace_billing").select("plan").eq("workspace_id", ws).maybeSingle()]);
  return { domain: d.error ? null : ((d.data as Row | null) ?? null), missing: !!d.error, target: linkTarget(), paid: allows((b.data as { plan?: string } | null)?.plan ?? "free", "tracking_domain") };
}

/** Check the DNS (and the certificate, when Fly is set up here) and save the new state. */
async function check(db: Db, row: Row, fly: Fly | null): Promise<Row> {
  const target = linkTarget();
  const dnsOk = await pointsAt(row.hostname, target);
  const cert = fly ? await checkCert(fly, row.hostname).then(certReady, () => null) : null;
  const next = nextState({ status: row.status, certOk: row.cert_ok }, dnsOk, cert);
  const error = !dnsOk ? `The CNAME for ${row.hostname} doesn't point at ${target} yet.` : !next.certOk ? "The certificate isn't ready yet." : null;
  const patch = { status: next.status, dns_ok: dnsOk, cert_ok: next.certOk, last_error: next.status === "active" ? null : error?.slice(0, ERROR_CHARS) ?? null, checked_at: new Date().toISOString() };
  const { error: e } = await db.from("tracking_domains").update(patch).eq("workspace_id", row.workspace_id);
  if (e) throw new Error(e.message);
  return { ...row, ...patch };
}

export async function GET(request: Request) {
  const c = await context(request, new URL(request.url).searchParams.get("workspaceId"));
  if ("denied" in c) return c.denied;
  return Response.json(await state(c.db, c.ws));
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; action?: unknown; hostname?: unknown };
  const c = await context(request, b.workspaceId);
  if ("denied" in c) return c.denied;
  const { db, ws, role } = c;
  const fly = flyFromEnv();
  const cur = await state(db, ws);
  if (cur.missing) return bad("Tracking domains aren't set up on the server yet.", UNAVAILABLE);

  if (b.action === "add") {
    if (role !== "owner") return bad("Only owners add a domain.", FORBIDDEN);
    if (!cur.paid) return bad("A custom tracking domain is on Pro and up.", PAYMENT);
    if (cur.domain) return bad("Remove the domain you have first.", CONFLICT);
    const raw = typeof b.hostname === "string" ? b.hostname : "";
    const problem = hostnameProblem(raw, SITE_HOST);
    if (problem) return bad(problem);
    const hostname = cleanHostname(raw);
    const ins = await db.from("tracking_domains").insert({ workspace_id: ws, hostname }).select(COLS).single();
    if (ins.error) return ins.error.code === "23505" ? bad("That domain is already in use.", CONFLICT) : fail(ins.error, SERVER);
    if (fly) await addCert(fly, hostname).catch(() => null);
    try {
      return Response.json({ ...cur, domain: await check(db, ins.data as Row, fly) });
    } catch (e) {
      return fail(e, SERVER);
    }
  }

  if (b.action === "check") {
    if (!cur.domain) return bad("Add a domain first.", NOT_FOUND);
    try {
      return Response.json({ ...cur, domain: await check(db, cur.domain, fly) });
    } catch (e) {
      return fail(e, SERVER);
    }
  }

  if (b.action === "remove") {
    if (role !== "owner") return bad("Only owners remove the domain.", FORBIDDEN);
    if (!cur.domain) return Response.json({ ...cur, domain: null });
    const del = await db.from("tracking_domains").delete().eq("workspace_id", ws);
    if (del.error) return fail(del.error, SERVER);
    if (fly) await removeCert(fly, cur.domain.hostname).catch(() => undefined);
    return Response.json({ ...cur, domain: null });
  }

  return bad("Unknown action.");
}
