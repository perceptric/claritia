import { readState } from "@/lib/github";
import { getInstallation, userCanReach, userToken } from "@/lib/githubApp";
import { serviceClient } from "@/lib/serviceClient";
import { APP_URL } from "@/lib/site";
import { publicMessage } from "@/lib/http";
import { tiedHere } from "@/lib/sources/oauthTie";

/**
 * Where GitHub sends people back after installing the app. The installation joins the workspace in the state,
 * once GitHub confirms (through the person's own sign-in) that the person who installed it can reach it.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const back = (error?: string) => Response.redirect(`${APP_URL}/settings${error ? `?github_error=${encodeURIComponent(error)}` : ""}`, 303);
  const installationId = Number(q.get("installation_id"));
  // Changing which repositories the app can reach comes back here with no state. Nothing to save.
  if (q.get("setup_action") === "update" && !q.get("state")) return back();
  const state = readState(q.get("state"), process.env.SECRETS_KEY?.trim() ?? "");
  if (!state || !tiedHere(request, state.tied)) return back("The GitHub link has expired. Connect again from Settings.");
  const code = q.get("code");
  if (!installationId || !code) return back("The GitHub installation wasn't completed. Connect again from Settings.");
  const sb = serviceClient();
  if (!sb) return back("GitHub isn't configured on the server.");

  try {
    const token = await userToken(code);
    if (!(await userCanReach(token, installationId))) return back("Your GitHub account can't reach that installation.");
    // The member check, the installation's current workspace and its details, read together.
    const [{ data: member, error: memberErr }, { data: existing, error: existingErr }, inst] = await Promise.all([
      sb.from("workspace_members").select("user_id").eq("workspace_id", state.workspaceId).eq("user_id", state.userId).maybeSingle(),
      sb.from("github_installations").select("workspace_id").eq("id", installationId).maybeSingle<{ workspace_id: string }>(),
      getInstallation(installationId).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e)))),
    ]);
    if (memberErr) return back(publicMessage(memberErr));
    if (!member) return back("Workspace not found.");
    if (existingErr) return back(publicMessage(existingErr));
    if (existing && existing.workspace_id !== state.workspaceId) return back("That GitHub account is connected to another Claritia workspace.");
    if (inst instanceof Error) throw inst;
    const { error } = await sb.from("github_installations").upsert({ id: installationId, workspace_id: state.workspaceId, account_login: inst.account.login, account_type: inst.account.type, created_by: state.userId });
    if (error) return back(publicMessage(error));
    return back();
  } catch (e) {
    return back(publicMessage(e));
  }
}
