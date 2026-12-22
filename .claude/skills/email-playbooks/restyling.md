---
description: "Changing how an email looks: \"make it pop\", colors, spacing, more or less designed."
---

# Restyling

Looks carry meaning, so change the few things that move the eye. Two or three changes usually do it.

**Read the ask**
- "Make it pop" or "too plain": give the biggest thing more size or the brand's color, and put one detail in a soft panel. Leave the rest quiet so it stands out.
- "Too busy": take away before you add. One accent, more space, fewer boxes.
- "More modern": bigger title, more room, shorter lines. "More elegant": more space, lighter lines, less color.
- "Match our brand": use the brand's variables and take out raw colors.
- "Bigger button" or "bigger text": do that, on that part, and check it on phones.

**How**
- Use variables: $button-bg with $button-text on it for a strong panel, $accent for small touches, $muted for small print, $radius for corners, the heading and body fonts as they are.
- Set a background and its text color together, and give both for dark with state "dark".
- A soft panel is a section with margin-left and margin-right 40px, padding 28px, corners at $radius and a light background; on phones 24px and 20px.
- Titles run 32 to 56px on a computer, body text 15 to 18px and never under 14px on a phone. Space above a heading is larger than below it.
- Change one element with on "this". Use "all_emails" only when they say every email.

**When the layout itself is the problem,** say so and offer to lay it out again with their words kept: ask first, then compose_email.
