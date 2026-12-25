import { logged } from "@/lib/api/log";
import { apiError, jsonBody, keyed } from "@/lib/api/v1";
import { validAddress } from "@/lib/email/mime";

/**
 * Stops a contact's workflows (docs/b2b-workflows.md), with events:write: { email, reason? }. For a calendar that can't
 * tell Claritia about a booking, a CRM stage, or the team's own app. "booked" ends the workflows that stop on a booking;
 * "stopped" (the default) ends every one but transactional ones. Answers { stopped }. Sending it twice changes nothing.
 */
async function post(request: Request) {
  const c = await keyed(request, "events:write");
  if ("denied" in c) return c.denied;
  const b = await jsonBody(request);
  if (!b) return apiError(c.rid, 400, "invalid_json", "Send a JSON object.");
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!validAddress(email)) return apiError(c.rid, 422, "invalid_fields", "Check the email.", { errors: [{ field: "email", message: "Check this address." }] });
  const reason = b.reason ?? "stopped";
  if (reason !== "booked" && reason !== "stopped") return apiError(c.rid, 422, "invalid_fields", "Check the reason.", { errors: [{ field: "reason", message: "Use booked or stopped." }] });
  // A test key changes nothing about real people.
  if (c.test) return Response.json({ stopped: 0 });
  const { data, error } = await c.sb.rpc("followup_stop_email", { p_ws: c.workspaceId, p_email: email, p_why: reason });
  if (error) return apiError(c.rid, 500, "server_error", "Couldn't stop the workflows. Try again.");
  if (data === null) return apiError(c.rid, 404, "person_not_found", "No contact has this email.");
  return Response.json({ stopped: data as number });
}

export const POST = logged("/api/v1/workflows/stop", post);
