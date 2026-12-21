// What /api/version says about the database (README, Deploy): the newest migration the image carries and the newest
// one the database has recorded (230_deploy_ledger.sql). The deploy fails when they differ.

import { readdirSync } from "node:fs";
import { join } from "node:path";

const FILE = /^(\d+)_[a-z0-9_]+\.sql$/;

/** The newest migration file name by its number, or null when there's none. */
export function newestMigration(names: readonly string[]): string | null {
  let best: { n: number; name: string } | null = null;
  for (const name of names) {
    const m = FILE.exec(name);
    if (!m) continue;
    const n = Number(m[1]);
    if (!best || n > best.n) best = { n, name };
  }
  return best?.name ?? null;
}

let shipped: string | null | undefined;

/** The newest migration this server's code ships with (supabase/migrations beside the app; read once). */
export function shippedMigration(dir = join(process.cwd(), "supabase", "migrations")): string | null {
  if (shipped !== undefined) return shipped;
  try {
    shipped = newestMigration(readdirSync(dir));
  } catch {
    shipped = null;
  }
  return shipped;
}

type Rpc = (fn: string) => PromiseLike<{ data: unknown; error: unknown }>;

/** The newest migration the database has recorded, or null when it can't say (no key, no 230 yet, or down). */
export async function appliedMigration(rpc: Rpc | null, ms = 3000): Promise<string | null> {
  if (!rpc) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  const read = Promise.resolve(rpc("deploy_migration_latest")).then(
    ({ data, error }) => (!error && typeof data === "string" && FILE.test(data) ? data : null),
    () => null,
  );
  try {
    return await Promise.race([read, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
