import "server-only";
// One draft for each piece of a campaign (docs/tia-works-plan.md): the email, form or post Tia writes is the piece on
// the calendar, so a piece she wrote never still says Write. The piece takes its draft's id before the draft is
// saved, and a second try, or a second run at the same time, finds that id and goes on with the same draft.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiCaller } from "../apiAuth.ts";
import { dbError, UserError } from "../errors.ts";
import { isUuid } from "../uuid.ts";
import { byDate, unwritten } from "./pieces.ts";
import { findItem, itemsOf } from "./server.ts";
import { KIND_LABEL, type Item, type ItemKind } from "./shape.ts";

const NEW = "new";
export const PIECE_ARG = { type: "string", description: `Inside a campaign: the id of the piece this is, from get_campaign, so the plan shows it as written. "${NEW}" for one that isn't on the plan.` };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The piece a tool is writing: the one it named, or the only unwritten one with that name in the campaign it works
 * on. In a campaign with unwritten pieces of this kind and no piece named, it's refused with the list, before anything
 * is written. Null when it isn't for a piece.
 */
export async function pieceOf(ctx: ApiCaller, kind: ItemKind, piece: unknown, name: string): Promise<Item | null> {
  const asked = typeof piece === "string" ? piece.trim() : "";
  if (asked && asked !== NEW) {
    const i = await findItem(ctx.sb, ctx.workspaceId, asked);
    if (i.kind !== kind) throw new UserError(`${i.title} on the plan is ${KIND_LABEL[i.kind]}, not ${KIND_LABEL[kind]}.`);
    return i;
  }
  if (!ctx.campaignId || asked === NEW) return null;
  const open = (await itemsOf(ctx.sb, ctx.workspaceId, ctx.campaignId)).filter((i) => i.kind === kind && unwritten(i));
  if (!open.length) return null;
  const named = open.filter((i) => same(i.title, name));
  if (named.length === 1) return named[0]!;
  throw new UserError(`This campaign has ${KIND_LABEL[kind]} pieces nobody has written:\n${open.map((i) => `- ${i.title} ${i.id}`).join("\n")}\nCall again with piece: the id of the one you're writing, or "${NEW}" when it's none of them.`);
}

/** The id the piece's draft has or will have. The first caller sets it; everyone after gets the same one. */
export async function draftIdFor(db: SupabaseClient, ws: string, item: Item): Promise<string> {
  if (isUuid(item.ref)) return item.ref;
  const id = randomUUID();
  const { data, error } = await db.from("campaign_items").update({ ref: id }).eq("id", item.id).eq("workspace_id", ws).eq("ref", item.ref).select("id");
  if (error) throw dbError(error);
  return (data ?? []).length ? id : draftIdFor(db, ws, await findItem(db, ws, item.id));
}

/** The draft couldn't be saved, so the piece doesn't point at it. */
export async function dropDraftId(db: SupabaseClient, ws: string, item: Item, id: string): Promise<void> {
  await db.from("campaign_items").update({ ref: "" }).eq("id", item.id).eq("workspace_id", ws).eq("ref", id);
}

/** A draft was written: its piece, if it has one, goes from planned to a draft to review. */
export async function pieceWritten(db: SupabaseClient, ws: string, ref: string): Promise<void> {
  const { error } = await db.from("campaign_items").update({ status: "draft" }).eq("workspace_id", ws).eq("ref", ref).eq("status", "idea");
  if (error) throw dbError(error);
}

/** What the email writer hears about the campaign around this email, and how to open it so neighbors differ. */
export async function emailAround(db: SupabaseClient, ws: string, item: Item): Promise<{ titles: string[]; at: number }> {
  const mails = (await itemsOf(db, ws, item.plan_id)).filter((i) => i.kind === "email").sort(byDate);
  return { titles: mails.map((i) => i.title), at: mails.findIndex((i) => i.id === item.id) };
}
