-- ReelWright migration 0012: seed the owner's chosen subscription plans.
--
-- Prices chosen by Khaleed on 2026-12-29:
--   Free    $0/month   3 open story plans, 20 Ask Reel questions/day,
--                      3 linked accounts
--   Starter $19/month 10 open story plans, 100 Ask Reel questions/day,
--                      6 linked accounts
--   Pro     $39/month unlimited open story plans (null limit),
--                      300 Ask Reel questions/day, 12 linked accounts
--
-- Users always pay for their own RunPod or use their own PC, so these
-- prices never include GPU time. No payment provider is connected yet:
-- provider fields stay null and checkout remains setup-needed in code.
--
-- Idempotent: safe to run more than once. Existing rows with the same
-- code are updated to the chosen name, description, price and limits.
-- Provider ids already stored on a row are deliberately left untouched,
-- so re-running this file after a provider is connected cannot wipe
-- the provider product/price links.
--
-- Run order in reelwright-test: 0009, 0010, 0011, then this file,
-- then supabase/verify.sql. Never run in the live project without the
-- owner's clear say-so.

insert into public.subscription_plans (
  code,
  name,
  description,
  billing_interval,
  price_cents,
  currency,
  trial_days,
  story_plan_limit,
  ai_helper_daily_limit,
  connected_account_limit,
  provider,
  provider_product_id,
  provider_price_id,
  is_active,
  sort_order
)
values
  (
    'free',
    'Free',
    'Start your first linked story. You use your own RunPod or PC for videos.',
    'month',
    0,
    'USD',
    0,
    3,
    20,
    3,
    null,
    null,
    null,
    true,
    10
  ),
  (
    'starter',
    'Starter',
    'For a steady story every week. You use your own RunPod or PC for videos.',
    'month',
    1900,
    'USD',
    0,
    10,
    100,
    6,
    null,
    null,
    null,
    true,
    20
  ),
  (
    'pro',
    'Pro',
    'For daily stories across accounts. You use your own RunPod or PC for videos.',
    'month',
    3900,
    'USD',
    0,
    null,
    300,
    12,
    null,
    null,
    null,
    true,
    30
  )
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  billing_interval = excluded.billing_interval,
  price_cents = excluded.price_cents,
  currency = excluded.currency,
  trial_days = excluded.trial_days,
  story_plan_limit = excluded.story_plan_limit,
  ai_helper_daily_limit = excluded.ai_helper_daily_limit,
  connected_account_limit = excluded.connected_account_limit,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;
