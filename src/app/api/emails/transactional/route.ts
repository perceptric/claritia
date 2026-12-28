import { bodyOf } from "@/lib/body";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";
import { sendAgain, TxError } from "@/lib/emails/transactional";

// Transactional emails, from the app (docs/transactional-build.md). POST { workspaceId, action: "resend", id }: the
// send again, to the same address with the same data; answers { id, status }.

type Body = { workspaceId?: unknown; action?: unknown; id?: unknown };

const NOT_FOUND = 404;
const FAILED = 500;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as Body;
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws || !(await roleIn(auth, ws))) return bad("Workspace not found.", NOT_FOUND);
  if (b.action !== "resend") return bad("Unknown action.");
  const id = typeof b.id === "string" && isUuid(b.id) ? b.id : null;
  if (!id) return bad("Send not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", FAILED);
  try {
    const r = await sendAgain(db, ws, id);
    return Response.json({ id: r.id, status: r.status });
  } catch (e) {
    return fail(e, e instanceof TxError ? e.status : FAILED);
  }
}
