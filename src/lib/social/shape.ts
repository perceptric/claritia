// Social accounts (docs/tia-campaigns-plan.md Part 6): the shapes Capybaroar's partner API answers, and what the
// network's return to Campaigns › Accounts says. Data only, so the browser can load it.

export type Network = { id: string; name: string; kind: "profile" | "page" };
export type Channel = { id: string; network: string; name: string; status: "active" | "reconnect" };
export type PickOption = { id: string; name: string; picture?: string };
export type SocialView = { on: boolean; networks: Network[]; channels: Channel[] };

/** Where the network sends the person back: Campaigns › Accounts, which finishes a pick. */
export const returnUrl = (appUrl: string) => `${appUrl}/campaigns/accounts`;

/** What the network's return says: connected, a pick to make, or an error with Capybaroar's short reason. */
export function returnOf(q: URLSearchParams): { status: "connected" | "pick" | "error" | "none"; network: string; pick: string; reason: string } {
  const s = q.get("cb_status") ?? "";
  const status = s === "connected" || s === "pick" || s === "error" ? s : "none";
  return { status, network: q.get("network") ?? "", pick: q.get("pick") ?? "", reason: q.get("reason") ?? "" };
}

/** Capybaroar's reason codes, in words. */
export const REASON_TEXT: Record<string, string> = {
  cancelled: "The sign-in was canceled.",
  failed: "The network didn't finish the sign-in. Try again.",
  expired: "The sign-in took too long. Try again.",
  used: "That sign-in was already used. Try again.",
  no_accounts: "The network shared no accounts to connect.",
  taken: "That account is already connected to another workspace.",
  plan_limit: "There's no room for more accounts on this plan.",
};
