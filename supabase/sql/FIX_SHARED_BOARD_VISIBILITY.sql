-- Fix: allow a recipient on Free or Premium to see the shared-board listing.
-- Free users still cannot open shared boards in the app; this only permits
-- reading the membership metadata and shared slide data needed to show a locked tile.
-- Sharing creation/updates remain governed by the existing Premium owner policies.

alter table public.board_share_members enable row level security;
alter table public.shared_slides enable row level security;

-- A signed-in recipient may read only their own membership row, regardless of plan.
drop policy if exists "Users can view their memberships" on public.board_share_members;
drop policy if exists "Members can view their memberships" on public.board_share_members;
drop policy if exists "Recipients can view own share memberships" on public.board_share_members;
create policy "Recipients can view own share memberships"
on public.board_share_members
for select
to authenticated
using (auth.uid() = user_id);

-- Owners can see their own shared slides; recipients can read slides only when
-- a matching membership row exists. No plan check here: the app enforces the
-- Free-plan lock when a recipient attempts to open a shared board.
drop policy if exists "Premium members can view shared slides" on public.shared_slides;
drop policy if exists "Owners and members can view shared slides" on public.shared_slides;
drop policy if exists "Recipients can view shared slides" on public.shared_slides;
create policy "Recipients can view shared slides"
on public.shared_slides
for select
to authenticated
using (
  auth.uid() = owner_id
  or exists (
    select 1
    from public.board_share_members m
    where m.deck_id = shared_slides.deck_id
      and m.user_id = auth.uid()
  )
);
