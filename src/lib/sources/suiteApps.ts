// Capybaroar and Arrowsterr in Apps (docs/tia-campaigns-plan.md Part 3): a key the person pastes, checked by one
// read on the app's MCP server. Nothing is pulled; Tia uses the key when a campaign needs a social or blog post.

import { suiteCall, SUITE_LABEL, type SuiteApp } from "../agent/suite.ts";
import type { Connector, Ctx } from "./types.ts";
import { UserError } from "../errors.ts";

/** The call that proves the key works: the channels for Capybaroar, the brands for Arrowsterr. */
const CHECK: Record<SuiteApp, string> = { capybaroar: "list_channels", arrowsterr: "list_brands" };

const suiteConnector = (app: SuiteApp): Connector => ({
  kind: app,
  objects: [],
  defaults: { contact: {} },
  async account(ctx: Ctx) {
    const r = await suiteCall(app, ctx.secret("api_key"), CHECK[app], {});
    if (r.isError) throw new UserError(`${SUITE_LABEL[app]}: ${r.text || "the key was rejected."}`);
    return { id: "", label: SUITE_LABEL[app] };
  },
});

export const SUITE_CONNECTORS: Connector[] = [suiteConnector("capybaroar"), suiteConnector("arrowsterr")];
