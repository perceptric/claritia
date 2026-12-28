// The refusals of email_campaign_send (151, 156, 176) that people can act on, in the app's words (dbWords.ts). Anything
// else is logged and shown as a general error.

import { dbWords } from "../dbWords.ts";

// One of the known refusals: "Add a subject" matches; "relation does not exist" doesn't.
// https://regex101.com/?regex=Add%20a%20subject%7CPick%20who%20gets%20it&testString=Add%20a%20subject
const KNOWN = /Add a subject|The email is empty|Pick who gets it|Pick a time|Topic not found|List not found|Nobody is in that audience|Pick a verified domain|Keep the From name under 80 characters|Check the reply-to address|Spread it over 1 to 72 hours|Pick Intelligent Send or Gradual Send|Add a version B|Test up to 4 versions|Intelligent Send and Gradual Send don't work with an A\/B test|Test with 10% to 50%|Pick a wait of 1 to 48 hours|Pick the winner by clicks or opens|Add a subject to each version|Add a physical address in Settings › Sender|The filter uses a deleted [a-z]+\. Edit the filter|Email not found|Each version needs at least 25 people in the test; this gives each \d+/;

/** The refusal's words with a full stop, or null when it isn't one people can act on. */
export function knownSendError(message: string): string | null {
  const m = KNOWN.exec(message);
  return m ? `${dbWords(m[0]).replace(/\.$/, "")}.` : null;
}
