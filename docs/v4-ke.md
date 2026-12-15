# Newsletters v4, stage K-E (K13 to K17)

What this stage built from `docs/transactional-newsletter-v4-plan.md` sections K13 to K17, on migration 204. Every Stripe call runs on the team's own Connect account (`{ stripeAccount }`), as v3 does. Tests never call Stripe: Stripe's objects are plain values and the database is a fake rpc (unit tests) or a real Postgres (pg tests).

## Migration

`supabase/migrations/204_newsletter_growth_paid.sql`. It runs twice without errors. It has RLS on every new table, members can read and no one writes directly, and every function is `security definer set search_path = public` with `is_member` or `is_owner` checks. Grants are at the end: members' functions go to `authenticated`, and server-only functions go to `service_role`.

## K13 Recommendations

- Up to 20 active (`publication_recommend`) and up to 5 pinned (`publication_recommend_pin`). Pinned ones always show. The other slots, up to 5 in all, are smart slots when `smart_recs` is on (`newsletter_recommended`).
- **Block:** blocks another newsletter (`publication_blocks`) and ends recommendations both ways. Blocked newsletters never show in Discover, in smart slots or in joins.
- **Report:** each recommendation has a report sheet that shows who it sent and how many stayed 30 days, both ways.
- **Discover** (`publication_discover`) filters by topic, language, country and size. Each newsletter sets its own topic, language and country in Grow › Recommendations settings. **Recommend back** is one button.
- **Writer block "Recommendations":** each newsletter gets a Join button. In email, the button is `/j/<signed share token>/<hex>`. It opens a page with one Join button (POST), so mail scanners can't subscribe anyone. The join goes through `newsletter_recjoin`, with source `recommendation` and `via_topic`. On the web copy, the button is `/j/web/<hex>`, which opens that newsletter's page.

## K14 Referrals

- `/n/<slug>/refer` is the reader's hub. It shows their link, share buttons (email, X, LinkedIn, WhatsApp), friends so far and each step with what's left. A reader who isn't signed in is asked to sign in by email link.
- **Merge fields:** `{{referral_link}}` (filled at send from the `referral_path` value), `{{referral_count}}` and `{{referred_by}}`. They are worked out per message only when the email uses them (`emails.nl_vars` and the `email_messages_nl_vars` trigger).
- **Reward kinds:**
  - Sent by hand. The team gets an email.
  - Download. The reader gets a download link.
  - Discount. The reader gets a Stripe promo code made through the team's account.
  - Free months. A free reader gets paid days at once. A reader who pays on Stripe shows a Give button in Grow, and the API puts a 100% off coupon for those months on their subscription, on the team's account (`giveFreeMonths`).
- **Fraud checks:**
  - A friend counts only 7 days after joining, when the `referral_settle` job runs (hourly, at minute 41).
  - A friend never counts at a throwaway address (`src/lib/email/lists/disposable.txt`) or after leaving.
  - A referrer with more than 50 referred joins in a day is held until the team picks Count them or Block.
  - Each step is earned once.
- Grow › Referrals shows waiting, counted and held friends, and the rewards that still need giving.

## K15 Paid

- **Tiers:** up to 3 tiers above the base plan, each with a name, prices and perks (`publication_tiers`). Stripe prices are made per tier. A post can be for a tier and up (Publish, `posts.min_tier`). Readers below that tier get it up to the Paywall line, and Publish warns when there's no line. Moving up a tier is counted (`paid_changes`).
- **Trials:** 0, 7, 14 or 30 days on the base plan. A trialing reader reads paid posts. Three days before a trial ends, Stripe's `trial_will_end` event sends the reader an email.
- **Discounts:** codes with percent or amount off, for N months or forever, with an end date and a use limit (`publication_coupons`). Each code is a Stripe coupon plus a promo code. `/n/<slug>/upgrade?code=X` shows the deal. A code's use counts once per subscription.
- **Gifts:** at `/n/<slug>/gift`, a buyer pays for 1, 3, 6 or 12 months. The person who gets the gift receives a claim email. `/n/<slug>/claim/<token>` claims it once and gives the months as paid.
- **Tip jar:** at `/n/<slug>/tip`, a reader pays a one-time amount (one of the set amounts, or a typed amount).
- **Digital products:**
  - Products are a file in the private `products` bucket (up to 500 MB) or an https link, at a fixed price or pay what you want.
  - Each product is sold at `/n/<slug>/shop/<product>`. The buyer is tagged `bought:<product>` and gets a download link that lasts 7 days and works 5 times (`download_links`).
  - The download page uses a button (POST), so scanners don't use up the 5 uses. A file is served through a signed URL that lasts 60 seconds.
- **Failed payments:** `invoice.payment_failed` marks the reader. Subscribers shows a red "Payment failed" tag. Smart Retries is a setting in the team's Stripe dashboard.
- **Revenue in Stats** (`RevenueCard`, `publication_revenue`): monthly revenue now, paying readers, the free-to-paid rate, and each month's payments, new paid readers, upgrades, cancels, tips and product sales.
- **Webhook:** one-time Checkout sessions (gift, tip, product) come in on the Connect webhook as `checkout.session.completed` (`sessionValues`) and are recorded once by Stripe's id.

## K16 Sponsors

- **Grow › Sponsors:** sponsors with a name, logo, link, line and button. Each sponsor has a private report page at `/sponsor/<token>`, which shows each post's sends, opens and clicks on the sponsor's link. The report has no reader data.
- **Writer block "Sponsor":** a card with the label "Sponsored".

## K17 Welcome series

- The welcome email screen now shows the series as a list (`WelcomeSeries.tsx`). It is still one workflow under Workflows.
- Each email has:
  - its delay in days (after joining, or after the email before)
  - the weekdays it may go out on
  - a time
  - Skip if: a tag, paid, joined from a form, or joined from a recommendation
  - its sent, opened, clicked and left numbers (`publication_welcome_stats`)
- You can add an email (up to 10), remove one, or click one to edit it in the writer below.
- The list writes the workflow's steps (`seriesOf` and `seriesSteps` in `src/lib/newsletters/growth.ts`). Steps it didn't make are kept. Skip if reads facts that 204 keeps on the contact (`contact.f.nl_paid`, `contact.f.nl_source`).

## Writer blocks, and what to move into K-B's registry at merge

There is one new block type, `newsletter`, with kinds `sponsor`, `paywall`, `referral` and `recs`. All its rules live in `src/lib/design/email/newsletterBlocks.ts` (`readNl`, `nlHtml`, `nlText`, `paywallGate`, `NL_LABEL`, `NL_START`). Product reuses the existing `product` block, linked to the shop page. Tip is a button block to `/n/<slug>/tip`. The writer's **Add** menu (`writerAdds.ts`) offers Paywall line, Referral, Recommendations (when any are pinned), Tip button, one Sponsor per sponsor and one Product per active product.

Move these into the registry, then delete them from where they are:

| Place | What |
| --- | --- |
| `src/lib/design/email/doc.ts` | The `{ type: "newsletter" } & NlFields` union member, the `readBlock` case `"newsletter"`, the `newBlock` entry, and `NEWSLETTER_COND_FIELDS` (`paid`, `referral_count`, `referred_by`) in `CondField` and `ALL_COND_FIELDS` |
| `src/lib/design/email/parts.ts` | `"newsletter"` in `BLOCK_TYPES`; the `case "newsletter"` card parts in `emailPartsOf` |
| `src/lib/design/email/compile.ts` | The `blockHtml` case (with the `paint()` helper) and the `blockText` case; `ctx.gate` and the gate wrap in `blockRow` and `emailText` stay in compile.ts |
| `src/components/app/email/BlockSettings.tsx` | The `newsletter` settings case and the `TITLE` entry |
| `src/lib/design/email/tree.ts` | `KIND_LABEL.newsletter` and the `blockWords` case |
| `src/components/app/email/EmailBuilder.tsx` | The `newsletter` entry in `BLOCK_LABEL`; the + panel leaves it out |
| `src/lib/design/email/chat.ts` | Leaving `newsletter` out of the `add_block` list |
| `src/lib/newsletters/writerDoc.ts` | The `BLOCK_HTML` entries for `newsletter` and `product` (both `carried`), and the `kind === "block"` branch in `pageToBlocks` |
| `src/components/app/emails/newsletter/PostEditor.tsx` | The Add tool and its menu (`adds` prop, `addBlock`), `data-block` in `KEEP_ATTRS`, and the `[data-kind=block]` card style |

## Other files

- **Public pages:** `src/app/n/[pub]/{refer,tip,gift,claim/[token],shop/[product],download/[token]}/route.ts`, `src/app/j/[token]/[to]/route.ts` and `src/app/sponsor/[token]/route.ts`. The pages themselves are in `src/lib/newsletters/growPages.ts`. Shared helpers are in `oneTime.ts` and `stripeAccount.ts`.
- **API:**
  - `src/app/api/newsletters/coupons/route.ts`
  - `src/app/api/newsletters/rewards/route.ts`
  - `src/app/api/newsletters/paid/route.ts` (tiers)
  - `src/app/n/[pub]/upgrade/route.ts` (tiers, trials, codes)
  - `src/app/n/[pub]/[issue]/route.ts` (paid per tier)
- **Stripe:**
  - `src/lib/newsletters/paid.ts`: `failedValues`, `sessionValues`, trial and failed handlers
  - `src/lib/newsletters/paidServer.ts`: tier prices, trial and promo at checkout, `oneTimeCheckout`, `makeCoupon`, `stopCoupon`, `giveFreeMonths`
- **Sending:**
  - `src/lib/email/render.ts`: `{{referral_link}}` and the Join links
  - `src/lib/newsletters/archive.ts`: the web copy with paid parts, Join and the referral link
  - `src/lib/newsletters/notices.ts`: reward, gift, download and trial emails
- **Jobs:** `worker-intel/jobs/newsletters.ts` adds `newsletter_notice` and `referral_settle`, registered in `worker-intel/index.ts`.
- **App screens:**
  - `GrowTab.tsx`, `GrowMore.tsx` (cards for Discounts, Gifts and tips, Products, Sponsors, Discover, recommendation settings, referral extras, tiers)
  - `RevenueCard.tsx` in Stats
  - `SubscribersTab.tsx` (Payment failed)
  - `Publish.tsx` (tier)
  - `WriterScreen.tsx` and `WelcomeSeries.tsx`
- **Address checks:** `src/lib/email/address.ts` (`isDisposable`).

## Tests

- `tests/pg/newslettersGrowth.pg.ts` covers:
  - the limit of 20 recommendations, and blocking both ways
  - a recommendation join, which happens once and only to a newsletter that is still recommended
  - referral counting: 7 days, throwaway addresses, leaving, each step once, held and blocked referrers
  - free months for free readers and for Stripe payers
  - trials and tier ranks, `reader_paid_for` and reordering tiers
  - the `nl_vars` values (`paid`, `referral_path`, `referral_count`) and the filled referral link at send
  - claiming a gift once
  - download links running out after 5 uses or 7 days
  - a discount code counting once per subscription
  - the sponsor report
- `tests/newslettersGrowth.test.ts` covers:
  - the growth helpers
  - the welcome series reading back as it was written
  - the paywall gate in email and on the web
  - the Recommendations and Referral links
  - Stripe event routing (with a fake rpc)
  - referral settling in batches
  - every notice email
- `tests/newsletterWriter.test.ts` adds a test for writer blocks: each one opens as a card and saves back whole.
- `tests/pg/posts.pg.ts` was changed for the new rules. A referred friend now counts when the join is judged (after 7 days), and the recommendation test turns smart slots off so other test newsletters don't fill them.

## Left out or changed, and why

- **Recommendation join** uses a confirm page with one button. The plan had the link subscribe at once. Mail scanners open every link, so a one-click join would subscribe readers who never clicked.
- **Download links** open a page with a Download button for the same reason. Each use is spent only on the click.
- **Free months for a reader paying on Stripe** are given from Grow with the Give button. They aren't given right away, because they change a live subscription on the team's account and the team should see that first. Free readers get theirs at once.
- **Smart Retries** for failed payments is a setting in the team's Stripe dashboard. Claritia shows the failure and sends nothing of its own.
- **Moving up a tier as a paying reader** goes through Stripe's customer portal (the existing "you already pay" page). This stage counts the move but doesn't build its own upgrade flow.
- **Welcome series limits by plan** belong to K-F (K21, plan limits). This stage has a flat limit of 10 emails.
- **Tags** for Skip if and `bought:<product>` live in `contacts.fields.tags`, the same as K-A's tags today. If K-A moves tags elsewhere, `product_sold` and `skipConds` need to follow.
- **`publication_tiers`** checks its unique (newsletter, rank) at commit, so tiers can be reordered in one save.
