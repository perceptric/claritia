import { APP_URL } from "../site.ts";

// What MCP apps (ChatGPT, Claude) read before signing in (docs/mcp.md): the MCP server names its sign-in server
// (RFC 9728), and the sign-in server lists its addresses (RFC 8414). Both answer on any origin.

export const MCP_URL = `${APP_URL}/api/mcp`;
/** The same server for someone with a workspace: it asks for sign-in first, so what an app makes lands there. */
export const WORKSPACE_MCP_URL = `${MCP_URL}/workspace`;
const META_PATH = "/.well-known/oauth-protected-resource";
export const RESOURCE_META_URL = `${APP_URL}${META_PATH}`;

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version",
  "Access-Control-Max-Age": "86400",
};

/** `path` is what the app asked about: each of the two addresses names itself, as RFC 9728 has it. */
export const resourceMeta = (path = "") => ({
  resource: path.replace(/\/$/, "").endsWith("/api/mcp/workspace") ? WORKSPACE_MCP_URL : MCP_URL,
  authorization_servers: [APP_URL],
  scopes_supported: ["forms"],
  bearer_methods_supported: ["header"],
  resource_name: "Claritia",
});

export const serverMeta = () => ({
  issuer: APP_URL,
  authorization_endpoint: `${APP_URL}/oauth/authorize`,
  token_endpoint: `${APP_URL}/api/oauth/token`,
  registration_endpoint: `${APP_URL}/api/oauth/register`,
  scopes_supported: ["forms"],
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code"],
  code_challenge_methods_supported: ["S256"],
  // Only what registration accepts: Claude picks from this list, and asking for a secret is refused (clients.ts). Zapier
  // and Make send one, but they are set up by hand and never read this.
  token_endpoint_auth_methods_supported: ["none"],
});

/** The 401 an MCP app reads to find the sign-in, for the address it called. */
export const mcpSignIn = (workspace = false) =>
  Response.json(
    { error: "Sign in to Claritia, or send an API key as 'Authorization: Bearer clr_...'." },
    { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${RESOURCE_META_URL}${workspace ? "/api/mcp/workspace" : ""}", scope="forms"`, ...CORS } },
  );
