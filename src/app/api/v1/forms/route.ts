import { formsCaller } from "@/lib/hooks/v1";
import { logged } from "@/lib/api/log";

/** The workspace's forms, newest first: for an app's form picker. */
async function get(request: Request) {
  const c = await formsCaller(request);
  if ("denied" in c) return c.denied;
  const { data, error } = await c.sb.from("forms").select("id, name, status, created_at").eq("workspace_id", c.workspaceId).order("created_at", { ascending: false }).limit(500);
  if (error) return Response.json({ error: "The forms couldn't be loaded. Try again." }, { status: 500 });
  return Response.json({ forms: data ?? [] });
}

export const GET = logged("/api/v1/forms", get);
