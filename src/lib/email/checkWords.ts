// The list check's kinds and their words (docs/optimize-plan.md O2), apart from check.ts so screens can use them
// without its DNS code.

/** A domain's answer, as kept in `email_domain_checks`: it takes mail, it has no mail server, it says it takes no mail
 * (a null MX, RFC 7505), or it doesn't exist. */
export type DomainStatus = "ok" | "no_mail" | "null_mx" | "no_domain";
/** "unknown" is never stored: the next check asks again. */
export type DomainAnswer = DomainStatus | "unknown";
export type Check = "valid" | "risky" | "invalid";
export type CheckReason = "ok" | "shared_inbox" | "syntax" | "disposable" | "typo" | Exclude<DomainStatus, "ok">;

/** Words for each reason, for the person sheet. */
export const REASON_TEXT: Readonly<Record<CheckReason, string>> = {
  ok: "The domain accepts email",
  shared_inbox: "Role-based address, read by a team",
  syntax: "Not an email address",
  disposable: "Disposable address",
  typo: "A misspelled domain",
  no_mail: "The domain has no mail server",
  null_mx: "The domain doesn't accept email",
  no_domain: "The domain doesn't exist",
};

export const CHECK_LABEL: Readonly<Record<Check, string>> = { valid: "Valid", risky: "Risky", invalid: "Invalid" };
