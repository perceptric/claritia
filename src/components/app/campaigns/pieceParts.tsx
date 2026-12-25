"use client";

// How a campaign's piece looks wherever it shows (the campaign's own tabs, the Campaigns list and Social's calendar):
// its network's logo or its kind's icon, its status, and moving its date with Undo.

import type { SupabaseClient } from "@supabase/supabase-js";
import { homeKey, planKey, setGoesOut } from "@/lib/campaigns/client";
import { networkOf, pieceKind } from "@/lib/campaigns/pieces";
import { STATUS_LABEL, type Item, type ItemKind, type ItemStatus } from "@/lib/campaigns/shape";
import { isoAhead } from "@/lib/social/shape";
import { Branch, CalendarIcon, FileText, FormIcon, ListIcon, Mail, Message } from "../../Icons";
import { NetworkLogo } from "../NetworkLogo";
import { clock, dayName, isPostsKey } from "../social/parts";
import { toast } from "../Toaster";
import { Badge, errorText, invalidate, type Tone } from "../ui";

export const KIND_ICON: Record<ItemKind, React.ReactNode> = {
  email: <Mail size={14} />,
  social: <Message size={14} />,
  blog: <FileText size={14} />,
  form: <FormIcon size={14} />,
  page: <FileText size={14} />,
  workflow: <Branch size={14} />,
  meeting: <CalendarIcon size={14} />,
  other: <ListIcon size={14} />,
};
const ITEM_TONE: Record<ItemStatus, Tone> = { idea: "gray", draft: "gray", ready: "violet", scheduled: "sky", live: "green", done: "green", failed: "red" };
export const PieceTag = ({ status }: { status: ItemStatus }) => <Badge tone={ITEM_TONE[status]}>{STATUS_LABEL[status]}</Badge>;

/** A piece's network logo, or the icon of what it is, named on hover. */
export function PieceMark({ piece, size = 14 }: { piece: Pick<Item, "kind" | "title" | "channel">; size?: number }) {
  const network = networkOf(piece);
  if (network) return <NetworkLogo id={network} size={size} />;
  return (
    <span role="img" aria-label={pieceKind(piece)} title={pieceKind(piece)} className="grid shrink-0 place-content-center text-muted" style={{ width: size, height: size }}>
      {KIND_ICON[piece.kind]}
    </span>
  );
}

type Dated = Pick<Item, "id" | "plan_id" | "goes_out">;
/** Moves a piece's planned date, here and on Social's calendar, said in a toast with Undo. Who made it stays, so Tia can still write it. */
export async function movePiece(sb: SupabaseClient, ws: string, piece: Dated, at: string | null): Promise<boolean> {
  if (at && !isoAhead(at)) {
    toast({ text: "Select a time that hasn't passed.", tone: "error" });
    return false;
  }
  const save = async (to: string | null) => {
    await setGoesOut(sb, piece.id, to);
    invalidate(planKey(piece.plan_id));
    invalidate(homeKey(ws));
    invalidate(isPostsKey(ws));
  };
  const fail = (e: unknown) => toast({ text: errorText(e), tone: "error" });
  try {
    await save(at);
  } catch (e) {
    fail(e);
    return false;
  }
  toast({ text: at ? `Moved to ${dayName(new Date(at))}, ${clock(at)}` : "Date removed", action: { label: "Undo", run: () => void save(piece.goes_out).catch(fail) } });
  return true;
}
