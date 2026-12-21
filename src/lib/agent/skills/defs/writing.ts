// Blog and writing: posts from notes, and edits that make any text sound like the team. The long guides come from the
// writing skills in src/lib/writing (each with its own license), as files Tia reads only when a step names them.

import { SKILL_TEXT } from "../../../writing/skillText.ts";
import type { Def } from "./shared.ts";

export const WRITING: Def[] = [
  {
    slug: "write-a-post-from-notes",
    title: "Write a post from notes",
    group: "writing",
    speed: "deep",
    result: "Blog post draft",
    ready: false,
    tools: ["blog_write"],
    description:
      'Turns rough notes, a call transcript or bullet points into a blog post in the brand\'s voice: title, description, slug, tags and body. Use it when someone says "write a blog post", "turn these notes into a post", "article about" or "draft a post". Do not use it to change words in a post that exists (use Edit in our voice).',
    starter: "Turn these notes into a post: ",
    body: `One post that makes one point, from the team's own notes. Until Tia can write into the Blog from chat, use the Blog's own Tia (Blog, open a post, Write).

## When to use
- The team has notes or a transcript and wants a post.

## When not to use
- Changing a post that exists: use Edit in our voice.

## What you have
- blog_write: the Blog's writer, which saves a draft post.

## Steps
1. Pick the one point the post makes.
2. Draft with blog_write. Title under 60 characters, description under 160.
3. Run humanizer.md and plain.md over the draft before showing it.

## Hard calls
- Notes with no clear point: ask which of two or three points they mean.

## Output
The post as a link and two lines on what to check.`,
    always: ["DRAFTS", "VOICE"],
    files: {
      "humanizer.md": SKILL_TEXT.humanizer,
      "plain.md": SKILL_TEXT.plain,
    },
  },
  {
    slug: "edit-in-our-voice",
    title: "Edit in our voice",
    group: "writing",
    speed: "quick",
    result: "Edits",
    ready: true,
    tools: ["change_email", "social_change"],
    description:
      'Rewrites text so it sounds like the team and not like AI: cuts hype, stock phrases and padding, keeps every fact. Use it when someone says "make it sound like us", "less AI", "humanize", "tighten this", "edit this", "too salesy" or "too long". Do not use it to check facts (use Check the claims) or for typos only (use Proofread).',
    starter: "Make this sound like us: ",
    body: `Text that reads like a person on the team wrote it, with nothing added that the draft didn't say. Read enforcer.md for the patterns, and humanizer.md when the draft is long.

## When to use
- A draft sounds generic, salesy, stiff or like AI.
- The person pastes text, or points at an email or a social draft.

## When not to use
- Checking whether claims are true: use Check the claims.
- Typos and slips only: use Proofread.

## What you have
- change_email and social_change: apply the edits to an email or a post, when the person says so.
- enforcer.md: the patterns that make text read as AI, and how to fix each.
- humanizer.md: a fuller guide for longer drafts.
- orwell.md: six rules for plain, honest writing.

## Steps
1. Read enforcer.md (use_skill, file enforcer.md).
2. Find the text: pasted, or read from the email or post they name.
3. Mark what reads as AI or as hype: stock openers, "not just X but Y", forced lists of three, empty intensifiers, dashes everywhere, a closing moral.
4. Give at most eight edits, each as the old words and the new.
5. Apply them only when the person says so (change_email or social_change). Pasted text: give the whole new version after the edits.

## Hard calls
- A sentence that's a claim (a number, "the best"): keep its meaning and flag it for Check the claims.
- Text that already reads well: say so and change nothing.

## Output
The edits as a short list (old, new), then the full text when it was pasted. One line on the biggest change.

## Rules
- Never add a fact, number, name or promise that wasn't in the draft.`,
    always: ["VOICE"],
    files: {
      "enforcer.md": SKILL_TEXT.enforcer,
      "humanizer.md": SKILL_TEXT.humanizer,
      "orwell.md": SKILL_TEXT.orwell,
    },
  },
  {
    slug: "check-the-claims",
    title: "Check the claims",
    group: "writing",
    speed: "quick",
    result: "Claims list",
    ready: true,
    tools: [],
    description:
      'Finds every claim in a draft (numbers, firsts, bests, customer results, promises) and marks each as backed by what the team gave, or not, with an honest rewrite for the ones that aren\'t. Use it when someone says "fact-check", "is this true", "can we say", "check claims" or "too bold?". Do not use it to change the voice (use Edit in our voice).',
    starter: "Check the claims in: ",
    body: `A short list of every claim, whether it's backed, and a version that says only what's true. Read claims.md first.

## When to use
- Before publishing anything with numbers, comparisons or promises.

## When not to use
- The voice is the problem, not the facts: use Edit in our voice.

## What you have
- The draft, and whatever evidence the person gives (notes, numbers, links).
- Your notes about the team.
- claims.md: how to sort claims and rewrite the ones that go too far.

## Steps
1. Read claims.md (use_skill, file claims.md).
2. List each claim: a number, a first or best, a result for a customer, a promise, a comparison.
3. Mark each: Backed (say by what), Not backed, or Opinion (fine as long as it reads as one).
4. For each Not backed, write a version that says only what's known.

## Hard calls
- No evidence given at all: mark every factual claim Not backed and ask for the source.
- "Trusted by thousands": backed only by a real count.

## Output
A list: claim, mark, and the rewrite where needed.`,
    files: { "claims.md": SKILL_TEXT.claims },
  },
  {
    slug: "proofread",
    title: "Proofread",
    group: "writing",
    speed: "quick",
    result: "Fixes",
    ready: true,
    tools: [],
    description:
      'The last check on finished text: typos, repeated words, wrong names and dates, counts that don\'t add up, leftover notes. Fixes slips only and never rewords. Use it when someone says "proofread", "typos", "spell check", "final check" or "errors only". Do not use it to improve the writing (use Edit in our voice).',
    starter: "Proofread this: ",
    body: `Finds real slips and nothing else, then says Ship or Hold. Read proofread.md first.

## When to use
- Text the person considers finished.

## When not to use
- The writing needs improving: use Edit in our voice.

## What you have
- The text.
- proofread.md: what to check and how to report it.

## Steps
1. Read proofread.md (use_skill, file proofread.md).
2. Check spelling, repeated and missing words, names, dates against their weekdays, counts against the items listed, and leftover markers like TODO or [link].
3. List each slip with its fix.

## Hard calls
- A sentence that reads oddly but isn't wrong: leave it.

## Output
The fixes as a list, then Ship (no slips) or Hold (slips to fix).`,
    files: { "proofread.md": SKILL_TEXT.proofread },
  },
];
