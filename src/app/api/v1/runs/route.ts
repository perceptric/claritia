import { bodyOf } from "@/lib/body";
import { requireFullKey } from "@/lib/apiAuth";
import { isUuid } from "@/lib/uuid";
import { startRuns, type StartInput } from "@/lib/apiRuns";
import { loadOutcomes } from "@/lib/runOutcomes";
import { fail } from "@/lib/http";
import { logged } from "@/lib/api/log";

/**
 * Start runs: POST /api/v1/runs { project, environment?, tests?: [id or name], use_case?, base_url? }.
 * With no tests and no use case, runs every test in the project that has steps. base_url runs them on another
 * address, such as a preview deploy, with the environment's secrets.
 */
async function post(request: Request) {
  const caller = await requireFullKey(request);
  if ("denied" in caller) return caller.denied;
  const body = (await bodyOf(request)) as StartInput;
  const result = await startRuns(caller, body, "api");
  if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result, { status: 201 });
}

/** Where runs stand: GET /api/v1/runs?ids=<id>,<id>. A flaky failure's outcome is its re-run's. */
async function get(request: Request) {
  const caller = await requireFullKey(request);
  if ("denied" in caller) return caller.denied;
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!ids.length) return Response.json({ error: "Pass the run ids: ?ids=<id>,<id>." }, { status: 400 });
  if (ids.length > 100 || !ids.every(isUuid)) return Response.json({ error: "Pass up to 100 run ids." }, { status: 400 });
  let runs;
  try {
    runs = await loadOutcomes(caller.sb, caller.workspaceId, ids);
  } catch (e) {
    return fail(e, 500);
  }
  const missing = ids.find((id) => !runs.some((r) => r.id === id));
  if (missing) return Response.json({ error: `Run ${missing} not found.` }, { status: 404 });
  return Response.json({ done: runs.every((r) => r.done), runs });
}

export const POST = logged("/api/v1/runs", post);
export const GET = logged("/api/v1/runs", get);
