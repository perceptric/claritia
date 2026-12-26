import { logged } from "@/lib/api/log";
import { apiError, jsonBody, keyed } from "@/lib/api/v1";
import { noteAdded, readAdded } from "@/lib/workflows/connect/arrive";

/**
 * Where each event is in the app's code (docs/connect-your-app.md), with events:write: { events: [{ event, file }] }. A
 * developer or their AI tool calls it once the code is in, and the setup shows Code added until the first real event
 * proves it. Answers { noted, unknown }; an unknown name comes with the closest one a workflow uses.
 */
async function post(request: Request) {
  const c = await keyed(request, "events:write");
  if ("denied" in c) return c.denied;
  const items = readAdded((await jsonBody(request))?.events);
  if (!items) return apiError(c.rid, 400, "invalid_events", "Send events as a list of 1 to 100 items, each with event and file.", { errors: [{ field: "events", message: "A list of { event, file }." }] });
  try {
    return Response.json(await noteAdded(c.sb, c.workspaceId, items));
  } catch (e) {
    console.error("[app events]", e);
    return apiError(c.rid, 500, "server_error", "Couldn't save the events. Try again.");
  }
}

export const POST = logged("/api/v1/events/added", post);
