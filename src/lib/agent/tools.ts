import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import type { Tool } from "../mcpProtocol.ts";
import { formTools } from "../forms/mcp.ts";
import { routerTools } from "../router/mcp.ts";
import { emailTools } from "../emails/mcp.ts";

/** Ask Tia's tools: the MCP server's forms, routing and email tools (src/lib/mcpTools.ts), without the testing ones. */
export const AGENT_TOOLS: Tool<ApiCaller>[] = [...formTools, ...routerTools, ...emailTools];
