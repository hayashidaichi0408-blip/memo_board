-- Run this complete file in Supabase SQL Editor. Do not run an empty selection.
BEGIN;

-- Vorthink: public read-only links + Free-plan view-only sharing.
-- Run the ENTIRE file in Supabase SQL Editor (Cmd+A, then Run).
-- This script uses SECURITY DEFINER helper functions to avoid recursive RLS policies.

create table if not exists public.public_board_shares (
  token text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  deck_id text not null,
  deck_name text not null default 'Vorthink',
  slides jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.public_board_shares enable row level security;
drop policy if exists "Owners manage public board links" on public.public_board_shares;
create policy "Owners manage public board links"
  on public.public_board_shares for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create or replace function public.get_public_board_share(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select jsonb_build_object('slides', s.slides, 'deck_name', s.deck_name)
  from public.public_board_shares as s
  where s.token = p_token
  limit 1;
$function$;
revoke all on function public.get_public_board_share(text) from public;
grant execute on function public.get_public_board_share(text) to anon, authenticated;

-- RLS-safe helpers: these are intentionally SECURITY DEFINER to prevent policies
-- on board_shares and board_share_members from querying each other recursively.
create or replace function public.is_board_share_owner(p_deck_id text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $function$
  select exists (select 1 from public.board_shares s where s.deck_id = p_deck_id and s.owner_id = auth.uid());
$function$;
revoke all on function public.is_board_share_owner(text) from public;
grant execute on function public.is_board_share_owner(text) to authenticated;

create or replace function public.is_board_share_member(p_deck_id text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $function$
  select exists (select 1 from public.board_share_members m where m.deck_id = p_deck_id and m.user_id = auth.uid());
$function$;
revoke all on function public.is_board_share_member(text) from public;
grant execute on function public.is_board_share_member(text) to authenticated;

create or replace function public.owner_has_active_premium_share(p_deck_id text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
    from public.board_shares s
    join public.profiles p on p.id = s.owner_id
    where s.deck_id = p_deck_id
      and (p.plan = 'admin' or (p.plan = 'premium' and (p.premium_until is null or p.premium_until > now())))
  );
$function$;
revoke all on function public.owner_has_active_premium_share(text) from public;
grant execute on function public.owner_has_active_premium_share(text) to authenticated;

-- A Free owner can create view-only shares. Edit/invite permissions require Premium.
drop policy if exists "Premium owners can manage board shares" on public.board_shares;
drop policy if exists "Owners can create board shares" on public.board_shares;
drop policy if exists "Owners can delete board shares" on public.board_shares;
drop policy if exists "Owners can update board shares" on public.board_shares;
drop policy if exists "Owners can view board shares" on public.board_shares;
drop policy if exists "Owners can manage board shares" on public.board_shares;
create policy "Owners can view board shares" on public.board_shares for select to authenticated
  using (auth.uid() = owner_id or public.is_board_share_member(deck_id));
create policy "Owners can create board shares" on public.board_shares for insert to authenticated
  with check (auth.uid() = owner_id);
create policy "Owners can update board shares" on public.board_shares for update to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "Owners can delete board shares" on public.board_shares for delete to authenticated
  using (auth.uid() = owner_id);

-- Membership management: view permission is allowed on Free; edit/invite are Premium-only.
drop policy if exists "Premium owners can manage share members" on public.board_share_members;
drop policy if exists "Owners can insert memberships" on public.board_share_members;
drop policy if exists "Owners can update memberships" on public.board_share_members;
drop policy if exists "Owners can delete memberships" on public.board_share_members;
drop policy if exists "Recipients can view own memberships" on public.board_share_members;
create policy "Owners can insert memberships" on public.board_share_members for insert to authenticated
  with check (
    public.is_board_share_owner(deck_id)
    and (
      permission = 'view'
      or public.owner_has_active_premium_share(deck_id)
    )
  );
create policy "Owners can update memberships" on public.board_share_members for update to authenticated
  using (public.is_board_share_owner(deck_id))
  with check (public.is_board_share_owner(deck_id) and (permission = 'view' or public.owner_has_active_premium_share(deck_id)));
create policy "Owners can delete memberships" on public.board_share_members for delete to authenticated
  using (public.is_board_share_owner(deck_id));
create policy "Members and owners can view memberships" on public.board_share_members for select to authenticated
  using (auth.uid() = user_id or public.is_board_share_owner(deck_id));

-- Shared copies are viewable by the owner and members. Only Premium owners and
-- Premium recipients with edit/invite permission can edit shared copies.
drop policy if exists "Owners and editors can update shared slides" on public.shared_slides;
drop policy if exists "Owners can create shared slides" on public.shared_slides;
drop policy if exists "Owners can delete shared slides" on public.shared_slides;
drop policy if exists "Owners can manage shared slides" on public.shared_slides;
drop policy if exists "Recipients can view shared slides" on public.shared_slides;
drop policy if exists "Premium owners can manage shared slides" on public.shared_slides;
drop policy if exists "Owners and members can view shared slides" on public.shared_slides;
drop policy if exists "Premium owners and editors can update shared slides" on public.shared_slides;
drop policy if exists "Premium owners can delete shared slides" on public.shared_slides;
create policy "Owners and members can view shared slides" on public.shared_slides for select to authenticated
  using (public.is_board_share_owner(deck_id) or public.is_board_share_member(deck_id));
create policy "Owners can create shared slides" on public.shared_slides for insert to authenticated
  with check (public.is_board_share_owner(deck_id));
create policy "Premium owners and editors can update shared slides" on public.shared_slides for update to authenticated
  using (
    (public.is_board_share_owner(deck_id) and public.owner_has_active_premium_share(deck_id))
    or exists (
      select 1
      from public.board_share_members m
      join public.board_shares s on s.deck_id = m.deck_id
      join public.profiles owner_profile on owner_profile.id = s.owner_id
      join public.profiles recipient_profile on recipient_profile.id = m.user_id
      where m.deck_id = shared_slides.deck_id
        and m.user_id = auth.uid()
        and m.permission in ('edit', 'invite')
        and (owner_profile.plan = 'admin' or (owner_profile.plan = 'premium' and (owner_profile.premium_until is null or owner_profile.premium_until > now())))
        and (recipient_profile.plan = 'admin' or (recipient_profile.plan = 'premium' and (recipient_profile.premium_until is null or recipient_profile.premium_until > now())))
    )
  )
  with check (
    (public.is_board_share_owner(deck_id) and public.owner_has_active_premium_share(deck_id))
    or exists (
      select 1
      from public.board_share_members m
      join public.board_shares s on s.deck_id = m.deck_id
      join public.profiles owner_profile on owner_profile.id = s.owner_id
      join public.profiles recipient_profile on recipient_profile.id = m.user_id
      where m.deck_id = shared_slides.deck_id
        and m.user_id = auth.uid()
        and m.permission in ('edit', 'invite')
        and (owner_profile.plan = 'admin' or (owner_profile.plan = 'premium' and (owner_profile.premium_until is null or owner_profile.premium_until > now())))
        and (recipient_profile.plan = 'admin' or (recipient_profile.plan = 'premium' and (recipient_profile.premium_until is null or recipient_profile.premium_until > now())))
    )
  );
create policy "Premium owners can delete shared slides" on public.shared_slides for delete to authenticated
  using (public.is_board_share_owner(deck_id) and public.owner_has_active_premium_share(deck_id));

-- Keep public, read-only snapshots synchronized with the source board.
create or replace function public.refresh_public_board_share_snapshots()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_owner_id uuid;
  v_deck_id text;
begin
  if tg_op = 'DELETE' then
    v_owner_id := old.owner_id;
    v_deck_id := coalesce(old.deck_id, old.id);
  else
    v_owner_id := new.owner_id;
    v_deck_id := coalesce(new.deck_id, new.id);
  end if;

  update public.public_board_shares as p
  set slides = coalesce((
        select jsonb_agg(b.data || jsonb_build_object('readOnly', true, 'permission', 'view') order by coalesce(b.slide_order, 1))
        from public.boards as b
        where b.owner_id = v_owner_id and coalesce(b.deck_id, b.id) = v_deck_id
      ), '[]'::jsonb),
      deck_name = coalesce((
        select max(coalesce(b.deck_name, b.name))
        from public.boards as b
        where b.owner_id = v_owner_id and coalesce(b.deck_id, b.id) = v_deck_id
      ), 'Vorthink'),
      updated_at = now()
  where p.owner_id = v_owner_id and p.deck_id = v_deck_id;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

drop trigger if exists refresh_public_board_share_snapshots on public.boards;
create trigger refresh_public_board_share_snapshots
after insert or update or delete on public.boards
for each row execute function public.refresh_public_board_share_snapshots();

select 'Vorthink public read-only sharing policies installed.' as status;

COMMIT;
