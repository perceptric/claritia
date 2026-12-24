"use client";

// Stripe (Apps): the workspace's own Stripe account for payment blocks on forms, connected through Stripe's page.
// Payers pay the team directly; Claritia never holds the money. Drawn as one card in the Apps grid, like the other
// tools; the same state and buttons show in its detail sheet (useStripe holds them once, for both). Disconnect
// (owners, confirmed) forgets the account (POST /api/pay/stripe action disconnect). A hiccup is tried again on its
// own with growing waits; what's left after that is one short line with Retry.

import { ToolCard } from "../ToolCard";
import { useEffect, useState } from "react";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { Badge, Button, ErrorNote, errorText, must, postJson, useLoad, type Role, type ViewProps } from "../ui";

type Account = { stripe_account: string; ready: boolean };

const STRIPE_API = "/api/pay/stripe";
/** The waits before each retry of a call that hiccuped: half a second, then a second and a half. */
const FIRST_WAIT_MS = 500;
const SECOND_WAIT_MS = 1500;
const RETRY_WAITS_MS = [FIRST_WAIT_MS, SECOND_WAIT_MS];
const LOGO_SIZE = 40;

/**
 * A failure worth trying again from the browser: the network, a timeout, or the server saying to try again.
 * The words match "Try again in a moment" and "timed out", not "Only owners can connect payments"
 * (https://regex101.com/?regex=try%20again%7Ctimed%3F%20%3Fout%7Cnetwork%7Cfetch%7Cbusy&flags=i).
 */
const HICCUP_WORDS = /try again|timed? ?out|network|fetch|busy/i;
const hiccup = (e: unknown) => e instanceof TypeError || HICCUP_WORDS.test(errorText(e));
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `fn`, tried again after each wait when it hiccups. */
export async function withRetry<T>(fn: () => Promise<T>, waits: number[] = RETRY_WAITS_MS): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const [next, ...rest] = waits;
    if (next === undefined || !hiccup(e)) throw e;
    await pause(next);
    return withRetry(fn, rest);
  }
}

type Props = Pick<ViewProps, "sb" | "session" | "ws"> & { role: Role };

/** The workspace's Stripe account, and Connect. */
export function useStripe({ sb, session, ws, role }: Props) {
  const acct = useLoad(async () => ({ a: must(await sb.from("payment_accounts").select("stripe_account, ready").eq("workspace_id", ws.id).maybeSingle()) as Account | null }), ws.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Back from Stripe: read the account again so the state is current.
  const [back] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("stripe")));
  useEffect(() => {
    if (!back || role !== "owner") return;
    window.history.replaceState(null, "", window.location.pathname);
    const refresh = async () => {
      try {
        await postJson(session, STRIPE_API, { workspaceId: ws.id, action: "refresh" });
        acct.reload();
      } catch (e) {
        setError(errorText(e));
      }
    };
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);

  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      const { url } = await postJson<{ url: string }>(session, STRIPE_API, { workspaceId: ws.id, action: "connect" });
      window.location.href = url;
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  // Disconnect: confirmed, tried again on a hiccup; a failure leaves one line with Retry.
  const [failed, setFailed] = useState(false);
  const [dropping, setDropping] = useState(false);
  const disconnect = async (asked = false) => {
    if (!asked && !(await askConfirm("Disconnect Stripe", { body: "Payment fields on forms will stop accepting payments.", ok: "Disconnect", danger: true }))) return;
    setDropping(true);
    setError("");
    setFailed(false);
    try {
      await withRetry(() => postJson(session, STRIPE_API, { workspaceId: ws.id, action: "disconnect" }));
      acct.reload();
    } catch {
      setFailed(true);
      setError("Couldn't disconnect Stripe.");
    } finally {
      setDropping(false);
    }
  };
  return { loaded: !!acct.data, a: acct.data?.a ?? null, busy, dropping, error: acct.error || error, reload: acct.error ? acct.reload : undefined, failed, connect, disconnect, owner: role === "owner" };
}

export type StripeState = ReturnType<typeof useStripe>;

/** Stripe's state as a badge, or nothing when it isn't connected. */
export function StripeStatus({ pay }: { pay: StripeState }) {
  if (!pay.loaded || !pay.a) return null;
  return (
    <Badge tone={pay.a.ready ? "green" : "amber"} dot>
      {pay.a.ready ? "Connected" : "Complete setup on Stripe"}
    </Badge>
  );
}

/** The words on the connect button. */
function connectLabel(pay: StripeState): string {
  if (pay.busy) return "Opening Stripe…";
  return pay.a ? "Continue on Stripe" : "Connect";
}

/** The words on the disconnect button. */
function disconnectLabel(pay: StripeState): string {
  if (pay.dropping) return "Disconnecting…";
  return pay.failed ? "Retry" : "Disconnect";
}

/** Connect, or Continue on Stripe while Stripe still needs details; Disconnect once there's an account; Retry after a failed disconnect. */
export function StripeButtons({ pay }: { pay: StripeState }) {
  if (!pay.loaded || !pay.owner) return null;
  return (
    <>
      {!pay.a?.ready ? (
        <Button variant="ghost" size="sm" onClick={() => void pay.connect()} busy={pay.busy} disabled={pay.dropping}>
          {connectLabel(pay)}
        </Button>
      ) : null}
      {pay.a ? (
        <Button variant="ghost" size="sm" onClick={() => void pay.disconnect(pay.failed)} busy={pay.dropping} disabled={pay.busy}>
          {disconnectLabel(pay)}
        </Button>
      ) : null}
    </>
  );
}

export const STRIPE_BLURB = "Stripe is the payments platform for taking cards online.";

/** Stripe's card; `onOpen` opens its detail sheet. */
export function StripeCard({ pay, onOpen }: { pay: StripeState; onOpen?: () => void }) {
  return (
    <ToolCard logo={<BrandLogo domain="stripe.com" name="Stripe" size={LOGO_SIZE} />} name="Stripe" blurb={STRIPE_BLURB} account={pay.a?.stripe_account ?? null} status={<StripeStatus pay={pay} />} onOpen={onOpen}>
      <StripeButtons pay={pay} />
      <ErrorNote message={pay.error} onRetry={pay.reload} />
    </ToolCard>
  );
}
