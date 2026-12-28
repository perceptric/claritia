// A campaign's page (docs/campaign-page-plan.md): what the shell (CampaignPage.tsx) hands each tab. The shell owns the
// draft (subject, preview text, blocks, saved with email_draft_save after a pause) and its settings (emails.setup,
// saved with email_setup_save after a pause), so every tab sees the same email and a send takes what's on screen.

import type { EmailDoc } from "@/lib/design/email/doc";
import type { Rule } from "@/lib/emails/segmentSql";
import type { AbState } from "../AbTest";
import type { ViewProps } from "../../ui";

export type When = "now" | "later" | "smart" | "gradual";

/** The Overview's settings, saved on the draft (211). A missing key takes the workspace's default. */
export type Setup = {
  when?: When;
  /** The day and time picked for "later", in the browser's time zone: "2027-01-05" and "09:00". */
  day?: string;
  time?: string;
  /** Gradual Send's hours. */
  hours?: number;
  /** Who gets it: a rule, or null (or missing) for everyone. */
  rule?: Rule | null;
  topic_id?: string | null;
  from_name?: string;
  from_local?: string;
  from_domain?: string;
  /** "" is the same as from. */
  reply_to?: string;
  /** Not marketing: no topic, consent or sending limits; still never to unsubscribed, bounced or blocked addresses. */
  important?: boolean;
  /** Skips the frequency cap and quiet hours. */
  skip_limits?: boolean;
  /** The email's own link tags; null or missing keeps the workspace's. */
  utm?: { on?: boolean; source?: string; medium?: string; campaign?: string } | null;
  /** Members of the team who get a copy when it sends. */
  cc?: string[];
  /** The A/B test; null or missing is none. */
  ab?: AbState | null;
};

export type CampaignRow = {
  id: string;
  name: string;
  subject: string;
  preheader: string | null;
  doc: unknown;
  status: string;
  group_id: string | null;
  setup: Setup | null;
  draft_rev: number;
  send_at: string | null;
  from_name: string | null;
  from_email: string | null;
  reply_to: string | null;
  audience: { rule?: Rule | null; lists?: string[]; everyone?: boolean } | null;
};

export type Domain = { domain: string; since: string; left_today: number | null };
/** The workspace's sender from Settings › Sender, and its verified domains (email_sender_options). */
export type Sender = { from_name: string | null; from_email: string | null; reply_to: string | null; /** The physical address, "" when there's none; missing until it's read. */ address?: string; domains: Domain[] };

/** email_campaign_preview: how many match, how many get it, and why the rest don't. */
export type Preview = { total: number; ready: number; suppressed: number; no_consent: number; not_subscribed: number; invalid: number; /** At the workspace's limit of marketing emails right now. */ capped?: number; room: number | null };

export type CampaignProps = ViewProps & {
  row: CampaignRow;
  /** Still a draft: everything can change. */
  draft: boolean;
  subject: string;
  preheader: string;
  doc: EmailDoc;
  /** Changes the draft; it saves after a pause. */
  edit: (patch: { subject?: string; preheader?: string; doc?: EmailDoc }) => void;
  setup: Setup;
  /** Changes some settings; they save after a pause. */
  saveSetup: (patch: Setup) => void;
  /** The sender as it will go: the draft's own choices over the workspace's. */
  from: { name: string; local: string; domain: string; email: string; reply: string };
  sender: Sender | null;
  /** Who gets it right now, by the rule, topic and Important email on screen. */
  preview: { data: Preview | null; error: string; reload: () => void };
  ab: AbState;
  setAb: (ab: AbState) => void;
  /** Opens a tab. */
  openTab: (tab: "overview" | "design" | "performance" | "recipients") => void;
};
