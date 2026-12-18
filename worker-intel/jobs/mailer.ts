// The worker's raw mailer: Resend's SMTP relay (raw MIME messages), and the Claritia address mail goes from when a
// workspace has no verified domain. Alerts, team emails, exports and texts' email copies send through it.

import { smtpFromEnv, smtpSend, smtpSession, type SmtpOpts } from "../../src/lib/email/smtp.ts";
import { validAddress } from "../../src/lib/email/mime.ts";

export type Mail = { from: string; to: string; raw: string; tags: Record<string, string> };
/**
 * Sends one raw message; returns the provider's id ("" when it gave none). Throws SendError: retry (not now) or
 * unknown (may have gone). `session` sends several over one connection; close it when done.
 */
export type Mailer = { send(m: Mail): Promise<string>; session?(): { send(m: Mail): Promise<string>; close(): void } };

/** Raw sends through Resend's SMTP relay. */
export function smtpMailer(o: SmtpOpts): Mailer {
  return { send: (m) => smtpSend(o, m), session: () => smtpSession(o) };
}

export function mailerFromEnv(env: NodeJS.ProcessEnv = process.env): Mailer | null {
  const o = smtpFromEnv(env);
  return o ? smtpMailer(o) : null;
}

/**
 * The Claritia address system mail uses when the workspace has no verified domain: SYSTEM_FROM, or MEETINGS_FROM (its
 * old name) while the server still sets that.
 */
export const systemFrom = (env: NodeJS.ProcessEnv = process.env) => {
  const v = (env.SYSTEM_FROM ?? env.MEETINGS_FROM)?.trim().toLowerCase();
  return v && validAddress(v) ? v : "hello@mail.tryclaritia.com";
};
