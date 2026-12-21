import { appBase } from "@/lib/billing";
import { ROUTES, type Route } from "@/lib/visitors/install";

// Back from Composio's sign-in page (src/app/api/visitors/install): to the wizard, which asks the server again which
// sign-ins the workspace has. Nothing is read from here: the sign-in is found by the workspace, never by this address.
export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const route = (Object.keys(ROUTES) as Route[]).find(
    (r) => r === q.get("route"),
  );
  const failed = q.get("status") === "failed";
  const next = new URLSearchParams(
    route && !failed
      ? { connected: route }
      : { error: "Access was not allowed." },
  );
  return Response.redirect(`${appBase()}/visitors?${next}`, 302);
}
