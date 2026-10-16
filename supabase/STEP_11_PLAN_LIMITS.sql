-- Vorthink STEP 11: Free / Premium limits enforced by Supabase
-- Free: 3 whiteboards total, 1 slide per whiteboard, no sharing.
-- Premium/Admin: unlimited boards/slides and sharing.

create or replace function public.can_create_board()
returns boolean
language sql
security definer
set search_path = public
as $$
  select
    case
      when p.plan in ('premium', 'admin')
        and (p.premium_until is null or p.premium_until > now()) then true
      else (
        select count(distinct coalesce(b.deck_id, b.id))
        from public.boards b
        where b.owner_id = auth.uid()
      ) < 3
    end
  from public.profiles p
  where p.id = auth.uid();
$$;

grant execute on function public.can_create_board() to authenticated;

-- Server-side protection for creating a new board/slide.
create or replace function public.can_insert_board_row(
  p_owner_id uuid,
  p_board_id text,
  p_deck_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_value text;
  premium_until_value timestamptz;
  deck_exists boolean;
  slide_count integer;
  deck_count integer;
begin
  if auth.uid() is null or auth.uid() <> p_owner_id then
    return false;
  end if;

  select plan, premium_until
    into plan_value, premium_until_value
  from public.profiles
  where id = p_owner_id;

  if plan_value in ('premium', 'admin')
     and (premium_until_value is null or premium_until_value > now()) then
    return true;
  end if;

  select exists(
    select 1 from public.boards
    where owner_id = p_owner_id
      and coalesce(deck_id, id) = coalesce(p_deck_id, p_board_id)
  ) into deck_exists;

  if deck_exists then
    select count(*) into slide_count
    from public.boards
    where owner_id = p_owner_id
      and coalesce(deck_id, id) = coalesce(p_deck_id, p_board_id);
    return slide_count < 1;
  end if;

  select count(distinct coalesce(deck_id, id)) into deck_count
  from public.boards
  where owner_id = p_owner_id;

  return deck_count < 3;
end;
$$;

grant execute on function public.can_insert_board_row(uuid, text, text) to authenticated;

drop policy if exists "Users can insert their own boards" on public.boards;
create policy "Users can insert their own boards"
on public.boards
for insert
to authenticated
with check (
  auth.uid() = owner_id
  and public.can_insert_board_row(owner_id, id, deck_id)
);

-- Premium-only sharing access.
create or replace function public.has_premium_access()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.plan in ('premium', 'admin')
      and (p.premium_until is null or p.premium_until > now())
  );
$$;

grant execute on function public.has_premium_access() to authenticated;

-- board_shares: only Premium/Admin owners can create/change sharing.
drop policy if exists "Owners can manage board shares" on public.board_shares;
create policy "Owners can manage board shares"
on public.board_shares
for all
to authenticated
using (auth.uid() = owner_id and public.has_premium_access())
with check (auth.uid() = owner_id and public.has_premium_access());

-- board_share_members: recipients may read their own membership; Premium/Admin owners manage members.
drop policy if exists "Users can view their memberships" on public.board_share_members;
create policy "Users can view their memberships"
on public.board_share_members
for select
to authenticated
using (auth.uid() = user_id and public.has_premium_access());

drop policy if exists "Premium owners can manage share members" on public.board_share_members;
create policy "Premium owners can manage share members"
on public.board_share_members
for all
to authenticated
using (
  public.has_premium_access()
  and exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
)
with check (
  public.has_premium_access()
  and exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
);

-- shared_slides: Premium/Admin owners can manage; Premium/Admin members can view.
drop policy if exists "Owners can manage shared slides" on public.shared_slides;
create policy "Owners can manage shared slides"
on public.shared_slides
for all
to authenticated
using (auth.uid() = owner_id and public.has_premium_access())
with check (auth.uid() = owner_id and public.has_premium_access());

drop policy if exists "Premium members can view shared slides" on public.shared_slides;
create policy "Premium members can view shared slides"
on public.shared_slides
for select
to authenticated
using (
  public.has_premium_access()
  and exists (
    select 1 from public.board_share_members m
    where m.deck_id = shared_slides.deck_id
      and m.user_id = auth.uid()
  )
);
