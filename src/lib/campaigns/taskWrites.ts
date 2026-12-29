// Every write to a task, one after another: each saves with the rev the one before it left, so someone's own quick
// changes are never taken for another person's. No React, so the tests load it.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache, type QueryCache } from "../queryCache.ts";
import { saveTask, type TaskPatch } from "./client.ts";
import type { TaskRow } from "./shape.ts";

/** Every list of a team's tasks on this device. */
export const taskLists = (ws: string) => `campaign_tasks:${ws}`;

const turns = new Map<string, Promise<unknown>>();
export function inTurn<T>(id: string, f: () => Promise<T>): Promise<T> {
  const p = (turns.get(id) ?? Promise.resolve()).then(f, f);
  turns.set(id, p);
  const done = () => void (turns.get(id) === p && turns.delete(id));
  p.then(done, done);
  return p;
}

/** Save a task when its turn comes, at the rev `rev` gives then. The lists that showed that rev get the new one. */
export function writeTask(sb: SupabaseClient, ws: string, id: string, patch: TaskPatch, rev: () => number, c: QueryCache = cache) {
  return inTurn(id, async () => {
    const from = rev();
    const r = await saveTask(sb, id, patch, from);
    const has = (t: TaskRow) => t.id === id && t.rev === from;
    if (!r.conflict)
      for (const key of c.keys(taskLists(ws))) {
        const rows = c.get<TaskRow[]>(key).data;
        if (rows?.some(has)) c.set<TaskRow[]>(key, rows.map((t) => (has(t) ? { ...t, rev: r.rev } : t)));
      }
    return r;
  });
}
