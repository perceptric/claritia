import { sesDomains } from "../../../lib/email/senders.ts";
import { appliedMigration, shippedMigration } from "../../../lib/deployInfo.ts";
import { serviceClient } from "../../../lib/serviceClient.ts";

// GET /api/version: which commit this server runs (GIT_COMMIT, set when the image is built). The deploy job in
// .github/workflows/build-images.yml waits for it to show the commit it just shipped. Public: a commit id is not secret.
// `ses`: whether this server has SES keys and sends Claritia's own mail (tryclaritia.com) through SES, as yes or no
// only, so a check from outside can tell the switch took (docs/ses-plan.md Step 2).
// `migrations`: the newest migration file this code ships with (`shipped`) and the newest the database has recorded
// (`applied`, 230_deploy_ledger.sql; null when it can't say). The deploy fails when they differ (README, Deploy).
// Migration names are in the public repo, so they're not secret either.

export const dynamic = "force-dynamic";

export async function GET() {
  const keys = !!(process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim());
  const ses = { keys, own: keys && sesDomains()("alerts@tryclaritia.com") };
  const db = serviceClient();
  const migrations = { shipped: shippedMigration(), applied: await appliedMigration(db ? (fn) => db.rpc(fn) : null) };
  return Response.json({ commit: process.env.GIT_COMMIT || null, ses, migrations }, { headers: { "Cache-Control": "no-store" } });
}
