import { formsCaller } from "@/lib/hooks/v1";
import { logged } from "@/lib/api/log";

/** The workspace's live workflows: for an app's "Add contact to workflow" picker. */
async function get(request: Request) {
  const c = await formsCaller(request);
  if ("denied" in c) return c.denied;
  const { data, error } = await c.sb.from("workflows").select("id, name").eq("workspace_id", c.workspaceId).eq("status", "live").is("form_id", null).order("name").limit(500);
  if (error) return Response.json({ error: "The workflows couldn't be loaded. Try again." }, { status: 500 });
  return Response.json({ workflows: data ?? [] });
}

export const GET = logged("/api/v1/workflows", get);
