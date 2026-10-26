-- Run once in Supabase SQL Editor.
-- Tracks whether a Stripe subscription is scheduled to cancel at period end.
alter table public.profiles
  add column if not exists cancel_at_period_end boolean not null default false;
