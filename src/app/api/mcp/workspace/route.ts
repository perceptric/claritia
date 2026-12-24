import { mcpSignIn } from "@/lib/oauth/meta";
import { POST as signedIn } from "../route";

export { DELETE, GET, OPTIONS } from "../route";

// Up to 45 seconds waiting for runs, plus the time to start them.
export const maxDuration = 60;

/**
 * The MCP server for someone who has a workspace (docs/mcp.md): the address Forms and Apps give out. It always asks for
 * sign-in, so ChatGPT and Claude show Connect at once and a form they design lands in the person's own workspace. At
 * /api/mcp an app that hasn't signed in is a guest, whose forms live outside any workspace until they're claimed.
 */
export async function POST(request: Request) {
  return request.headers.get("authorization") ? signedIn(request) : mcpSignIn(true);
}
