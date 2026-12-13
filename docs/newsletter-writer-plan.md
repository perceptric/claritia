# Newsletters v3: a writer, and the newsletter as one place

## What's wrong today (13 December 2026, from the live app and `scripts/newsletters-check.ts`)

1. **New issue leaves the newsletter.** It opens the email design canvas: the header says "Workflows / Field Notes",
   the sidebar lights Workflows, and the issue is a blank box with only "Unsubscribe" in it. The right panel shows
   Fill, Stroke, Corners, Padding and Margin. A person who wants to write gets a design tool.
2. **Add welcome email leaves the newsletter too.** It opens the workflow builder, with a grid of seven triggers and
   Publish. The person never asked for a workflow.
3. **The newsletter page has no issues on it.** A new newsletter shows "0 subscribers" in large type and three steps.
   There's no place for drafts, so a draft made by New issue is hard to find again.
4. **Sending can't work yet, and nothing says so.** With no verified sending domain, every issue is blocked at send
   time. Get started doesn't list the domain.

## R1. The newsletter page is about issues

```
Newsletters / Test                                        [View archive] [Settings] (New issue)
--------------------------------------------------------------------------------------------
 0 subscribers · 0 joined in 90 days                       (one small line, the chart once there's data)

 Set up  (folds away when all 4 are done)
  1 Add your sending domain                                          [Add domain]
  2 Share your signup form                                  [Copy link] [Copy code]
  3 Welcome email                                                       [Write it]

 Drafts                                                                       (2)
  Issue 2   edited 5 min ago                                                [Edit]
 Sent                                                                         (4)
  Spring at the farm   Dec 12   1,240 sent   52% opened   8% clicked     [Report]
```

- Drafts and Sent are always on the page; empty, each is one line with New issue.
- The subscriber number shrinks to one line until there's a chart to show.
- "Add your sending domain" is step 1 when no domain is verified, and opens Settings › Domains.

## R2. The issue writer

A new page at `/emails/newsletters/<id>/issues/<email id>/edit`. The sidebar stays on Newsletters and the header
reads "Newsletters / Test / Issue 2".

```
Newsletters / Test / Issue 2                        Saved   [Preview] [Send test] (Send)
--------------------------------------------------------------------------------------------
                 [newsletter logo]
                 Subject line, typed big like a title
                 Preview text (shows in the inbox)
                 ------------------------------------------------
                 Type here like a document. "/" adds: heading, picture,
                 button, divider, quote, list, columns.
                 ------------------------------------------------
                 footer: address and unsubscribe (fixed, added for you)
```

- One column of words at reading width, the newsletter's brand fonts and colors already on. No style panel.
- Typing uses the canvas's typing (`useTyping.ts`): bold, italic, links, merge values. "/" opens the block menu;
  pictures upload by drop or paste.
- Saves as you type into the same email document the canvas uses, so "Open in designer" (in the ⋯ menu) still opens
  the canvas for people who want it.
- Preview shows desktop and phone, light and dark. Send opens the current Send panel (link check, up to 5 test
  addresses, now or later). With no verified domain, Send says so and links to Settings › Domains.

## R3. Welcome email in the newsletter

"Welcome email" opens the same writer for the welcome email, with one switch: On / Off. The workflow is made and
published behind it. The workflow still shows under Workflows for people who want to add steps.

## R4. Small fixes

- Opening a newsletter issue on the canvas lights Newsletters, and its header says "Newsletters / Test".
- New issue names the draft "Issue N" and opens the writer.

## Tests

- `scripts/newsletters-check.ts`: New issue opens the writer under Newsletters; typing saves; "/" adds a picture and a
  button; Send with no domain shows the domain step; Welcome on publishes the workflow, off pauses it; the draft shows
  under Drafts; nothing spills at 375 to 1440 wide, light and dark.
- pg test: the welcome switch publishes and pauses its workflow, and never makes a second one.

## Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Servers | $0 (same web app) | $0 |
| Claude tokens | $0 (no new AI calls) | $0 |
| Sending | No change | No change |
| **Total added** | **$0** | **$0** |
