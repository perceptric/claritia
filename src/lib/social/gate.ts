import "server-only";

// Who may use Social's routes (docs/social-plan.md): a signed-in member of the workspace. Shared by /api/social/*.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isMember } from "../contacts/server.ts";
import { bad } from "../http.ts";
import { requireUser } from "../serverAuth.ts";
import { serviceClient } from "../serviceClient.ts";
import { isUuid } from "../uuid.ts";

const NOT_FOUND = 404;
const SERVER_ERROR = 500;
export const NO_STORE = { "cache-control": "no-store" };

type Auth = Exclude<Awaited<ReturnType<typeof requireUser>>, { denied: Response }>;
export type Gate = { denied: Response } | { auth: Auth; ws: string; role: string; db: SupabaseClient };

export async function gate(request: Request, wsRaw: unknown): Promise<Gate> {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  const ws = typeof wsRaw === "string" && isUuid(wsRaw) ? wsRaw : "";
  const role = ws ? await isMember(auth, ws) : null;
  if (!role) return { denied: bad("Workspace not found.", NOT_FOUND) };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", SERVER_ERROR) };
  return { auth, ws, role, db };
}
