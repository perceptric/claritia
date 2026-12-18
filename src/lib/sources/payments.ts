// Payments on the team's own accounts (docs/integrations-plan.md, Next step 12): PayPal (a REST app's client id and
// secret) and Square (an access token and a location) for payment blocks. Neither pulls or takes contacts: the
// payment routes use them (src/lib/pay).

import { paypalClient } from "../pay/providers.ts";
import type { Connector } from "./types.ts";
import { UserError } from "../errors.ts";

export const paypal: Connector = {
  kind: "paypal",
  objects: [],
  async account(ctx) {
    const c = paypalClient({ client_id: ctx.secret("client_id"), client_secret: ctx.secret("client_secret"), mode: ctx.secret("mode") });
    // An order read for an id that can't exist: PayPal answers 404 to a working app, 401 to wrong keys.
    await c.status("CLARITIA-CHECK").catch((e: { status?: number }) => {
      if (e?.status !== 404) throw e;
    });
    return { id: ctx.secret("client_id").slice(0, 40), label: ctx.secret("mode") === "sandbox" ? "PayPal (sandbox)" : "PayPal" };
  },
  defaults: { contact: {} },
};

export const square: Connector = {
  kind: "square",
  objects: [],
  async account(ctx) {
    const base = ctx.secret("env") === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
    const loc = ctx.secret("location_id");
    const d = await ctx.api<{ location?: { id: string; name?: string; business_name?: string } }>(`${base}/v2/locations/${encodeURIComponent(loc)}`, {
      auth: false,
      headers: { authorization: `Bearer ${ctx.secret("access_token")}`, "Square-Version": "2024-10-17" },
    });
    if (!d.location?.id) throw new UserError("Square has no such location.");
    return { id: d.location.id, label: d.location.business_name ?? d.location.name ?? "Square" };
  },
  defaults: { contact: {} },
};

export const PAYMENTS = [paypal, square];
