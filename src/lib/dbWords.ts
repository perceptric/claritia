// The database's own messages (every `raise exception` in supabase/migrations) in the app's product language. The
// words live in migrations that already ran, so they're worded here, once, where every message is read
// (src/lib/errors.ts userMessage). Glossary: docs/brand.md, "Product language".

const EXACT: Record<string, string> = {
  "Nobody is in that audience": "This audience has no contacts",
  "Nobody matches who you picked": "No contacts match your selection",
  "Pick again.": "Select another.",
  "That doesn't look right": "This value isn't valid",
  "That email doesn't look right": "Enter a valid email address",
  "That ending is taken": "This URL slug is already in use",
  "Some of it already went; pause it instead": "Sending has already started. Pause it instead",
  "Only the workspace owner can leave people out": "Only the workspace owner can exclude contacts",
  "Only the workspace owner can move people in": "Only the workspace owner can import contacts",
  "Only owners set other people's links": "Only workspace owners can set links for other members",
  "Only people on your team get a copy": "Copies can only be sent to team members",
  "Tick that they agreed to get email before adding them to a newsletter.": "Confirm that these contacts consented to email before adding them to a newsletter.",
  "Someone else changed this workflow. Reload to see their changes.": "Another user updated this workflow. Reload to view the latest version.",
  "This workflow starts when someone sends its form": "This workflow is triggered by form submissions",
  "This email was never made live": "This email hasn't been published",
  "A web-only post has no email to resend": "A web-only post has no email to resend",
  "A plan for this project is already being made": "A plan for this project is already being created",
  "Use an https picture": "Use an https image URL",
  "Pick when it goes": "Select a send time",
  "Pick who gets it": "Select recipients",
  "Pick who joins": "Select the contacts to enroll",
  "Pick where they came from": "Select a source",
  "Pick what it links to": "Select a destination",
  "Pick the winner by clicks or opens": "Select clicks or opens as the winning metric",
  "There's a tag with that name. Merge into it instead.": "A tag with this name already exists. Merge into it instead.",
  "Routing by answer is on Pro and up.": "Conditional routing is on Pro and up.",
  "Inbox health is on Pro and up.": "Deliverability is on Pro and up.",
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const RULES: [RegExp, string | ((...m: string[]) => string)][] = [
  [/^Pick /, "Select "],
  [/\bpick\b/g, "select"],
  [/\bPick\b/g, "Select"],
  [/^Name the ([a-z ]+)/, (_m, x) => `Enter a name for the ${x}`],
  [/^Keep (the|each|a) ([A-Za-z ]+?) under ([\d,]+) (characters)/, (_m, w, x, n, c) => `${w === "the" ? cap(x!) : `${cap(w!)} ${x}`} must be under ${n} ${c}`],
  [/^Keep ([a-z]+) under ([\d,]+) characters/, (_m, x, n) => `${cap(x!)} must be under ${n} characters`],
  [/^Keep it to (\d+)/, "Use up to $1"],
  [/^That ([a-z ]+) is gone\b/, "This $1 no longer exists"],
  [/^That ([a-z ]+) is taken\b/, "This $1 is already in use"],
  [/^That ([a-z ]+?) (isn't|is|can't|doesn't)\b/, "This $1 $2"],
  [/^That isn't\b/, "This isn't"],
  [/^Another ([a-z]+) (?:has|uses|already lives at) that ([A-Za-z ]+)/, "Another $1 already uses this $2"],
  [/^Make (?:it|the workflow) live first/, "Publish it first"],
  [/^Only owners\b/, "Only workspace owners"],
  [/\bup to ([\d,]+) people\b/g, "up to $1 contacts"],
  [/\bpeople in the test\b/g, "contacts in the test"],
  [/\bteammate\b/g, "team member"],
  [/\bsomeone on the team\b/g, "a team member"],
  [/\bused up\b/g, "used"],
  [/\bhasn't gone out yet\b/g, "hasn't been sent yet"],
  [/^Person not found/, "Contact not found"],
];

/** A database message as the app words it. Unknown ones come back as they are. */
export function dbWords(message: string): string {
  if (EXACT[message]) return EXACT[message]!;
  return RULES.reduce((t, [a, b]) => t.replace(a, b as string), message);
}
