// A post's email doc (docs/newsletter-v3-plan.md, The writer). A post is one section of blocks ending in the Footer.

import { newBlock, newSection, readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";

export const blankPost = (): EmailDoc => ({ ...readEmailDoc({}), sections: [newSection([newBlock("footer")])] });
