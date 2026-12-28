// Why an email wasn't sent, in plain words: Settings › Sender's recent sends and Emails › Workflows › Logs.
export const SKIP_WORDS: Record<string, string> = {
  suppressed: "Suppressed",
  erased: "Erased",
  no_basis: "No consent",
  withdrawn: "Consent withdrawn",
  not_subscribed: "Not subscribed",
  invalid_address: "Invalid address",
  cap: "Frequency cap",
  no_domain: "Domain not verified",
  no_address: "No address",
  not_member: "Not a member",
  no_contact: "No contact",
  email_changed: "Email changed",
  canceled: "Canceled",
  paused: "Paused",
  no_settings: "Not set up",
};
