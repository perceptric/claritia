// Failure emails for the people who run Claritia (252_steps_alone.sql). ops_failures counts what failed by kind and
// name: a form submission that wasn't saved, a job that gave up, a scheduled step. Every five minutes what's new goes
// to OPS_EMAIL in one email, each kind and name at most once an hour. It holds counts and codes, never customer data.
// Without OPS_EMAIL they go to the log only.
import type { Rpc } from "../../src/lib/jobs.ts";
import { mime } from "../../src/lib/email/mime.ts";
import { rows as lines, systemMail } from "../../src/lib/mail/kit.ts";
import type { Mailer } from "./mailer.ts";

export type OpsRow = { kind: string; name: string; code: string; fresh: number; n: number; last_at: string };
export type OpsDeps = { mailer: Mailer | null; from: string; to: string[]; log: (m: string, x?: Record<string, unknown>) => void };

const KIND: Record<string, string> = { submission: "Form submission not saved", job: "Job failed", step: "Scheduled step failed", row: "Scheduled step skipped a row", sending: "Emails are waiting" };

export const opsEmails = (env: NodeJS.ProcessEnv = process.env) => (env.OPS_EMAIL ?? "").split(",").map((x) => x.trim()).filter((x) => x.includes("@"));

export async function opsAlerts(rpc: Rpc, d: OpsDeps): Promise<void> {
  const { data, error } = await rpc("ops_due", {});
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as OpsRow[]).map((r) => ({ ...r, fresh: Number(r.fresh), n: Number(r.n) }));
  if (!rows.length) return;
  for (const r of rows) d.log("failures", { kind: r.kind, name: r.name, code: r.code, count: r.fresh });
  if (d.mailer && d.to.length) {
    const total = rows.reduce((a, r) => a + r.fresh, 0);
    const title = `${total} ${total === 1 ? "failure" : "failures"}`;
    const line = (r: OpsRow) => `${KIND[r.kind] ?? r.kind}: ${r.name}${r.code ? ` (${r.code})` : ""}`;
    const m = systemMail({
      subject: `Claritia: ${title}`,
      preheader: line(rows[0]!),
      kicker: "Operations",
      title: `${title} since the last email`,
      visual: "",
      body: lines(rows.map((r) => ({ main: line(r), side: String(r.fresh) }))),
      text: rows.map((r) => `${line(r)}, ${r.fresh}`),
      foot: "Sent to OPS_EMAIL. Details are in the server logs.",
    });
    for (const to of d.to) {
      const raw = mime({ from: { name: "Claritia", email: d.from }, to, replyTo: null, subject: m.subject, html: m.html, text: m.text });
      await d.mailer.send({ from: d.from, to, raw, tags: { ops: "failures" } });
    }
  }
  // Only now: an email that failed to send is tried again in an hour.
  const told = await rpc("ops_told", { p_rows: rows.map(({ kind, name, n }) => ({ kind, name, n })) });
  if (told.error) throw new Error(told.error.message);
}
