import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import type { Tool } from "../mcpProtocol.ts";
import { formTools } from "../forms/mcp.ts";
import { routerTools } from "../router/mcp.ts";
import { emailTools } from "../emails/mcp.ts";
import { businessTools } from "./businessTools.ts";
import { workflowTools } from "../workflows/tiaTools.ts";
import { CAMPAIGN_TOOLS, SUITE_TOOLS } from "./campaignTools.ts";
import type { SuiteApp } from "./suite.ts";

/**
 * Ask Tia's tools: the MCP server's forms, routing and email tools (src/lib/mcpTools.ts), without the testing ones,
 * then workflows, campaigns, memory and skills (docs/tia-campaigns-plan.md) and the business map (docs/tia-business-map-plan.md).
 */
export const AGENT_TOOLS: Tool<ApiCaller>[] = [...formTools, ...routerTools, ...emailTools, ...workflowTools, ...CAMPAIGN_TOOLS, ...businessTools];

/** Tia's tools for a workspace: the social and blog tools only when Capybaroar or Arrowsterr is connected. */
export const agentTools = (connected: SuiteApp[]): Tool<ApiCaller>[] => [...AGENT_TOOLS, ...connected.filter((app) => app !== "arrowsterr").flatMap((app) => SUITE_TOOLS[app])];
