-- Forms and billing fixes from the December 2026 audit. Safe to run twice, and while the old code still runs.

-- A workspace's billing row is written from what Stripe says, and two writers can read Stripe at once. Each write names
-- the rev it read the row at and moves it on, so one that read Stripe before another wrote reads again
-- (syncSubscription and startCheckout in src/lib/billing.ts).
alter table workspace_billing add column if not exists rev integer not null default 0;
