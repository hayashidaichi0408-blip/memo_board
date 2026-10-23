-- Public, read-only share links and free-plan view-only sharing.
-- Run this in Supabase SQL Editor after reviewing the policies already installed in your project.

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
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('slides', s.slides, 'deck_name', s.deck_name)
  from public.public_board_shares s
  where s.token = p_token
  limit 1;
$$;
revoke all on function public.get_public_board_share(text) from public;
grant execute on function public.get_public_board_share(text) to anon, authenticated;

-- Free plan owners may share by email with view permission only. Premium owners retain edit/invite permissions.
-- These policies replace the previous premium-only owner policy for board_shares and memberships.
drop policy if exists "Premium owners can manage board shares" on public.board_shares;
drop policy if exists "Owners can create board shares" on public.board_shares;
drop policy if exists "Owners can delete board shares" on public.board_shares;
drop policy if exists "Owners can update board shares" on public.board_shares;
drop policy if exists "Owners can view board shares" on public.board_shares;
create policy "Owners can view board shares" on public.board_shares for select to authenticated
  using (auth.uid() = owner_id or exists (select 1 from public.board_share_members m where m.deck_id = board_shares.deck_id and m.user_id = auth.uid()));
create policy "Owners can create board shares" on public.board_shares for insert to authenticated
  with check (auth.uid() = owner_id);
create policy "Owners can update board shares" on public.board_shares for update to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "Owners can delete board shares" on public.board_shares for delete to authenticated
  using (auth.uid() = owner_id);

-- A free owner can only add/update view members. A premium owner can grant view/edit/invite.
drop policy if exists "Premium owners can manage share members" on public.board_share_members;
drop policy if exists "Owners can insert memberships" on public.board_share_members;
drop policy if exists "Owners can update memberships" on public.board_share_members;
drop policy if exists "Owners can delete memberships" on public.board_share_members;
create policy "Owners can insert memberships" on public.board_share_members for insert to authenticated
  with check (
    exists (
      select 1 from public.board_shares s
      where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid()
    )
    and (
      permission = 'view'
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and (
          p.plan = 'admin' or (p.plan = 'premium' and (p.premium_until is null or p.premium_until > now()))
        )
      )
    )
  );
create policy "Owners can update memberships" on public.board_share_members for update to authenticated
  using (exists (select 1 from public.board_shares s where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.board_shares s where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid())
    and (
      permission = 'view'
      or exists (select 1 from public.profiles p where p.id = auth.uid() and (p.plan = 'admin' or (p.plan = 'premium' and (p.premium_until is null or p.premium_until > now()))))
    )
  );
create policy "Owners can delete memberships" on public.board_share_members for delete to authenticated
  using (exists (select 1 from public.board_shares s where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid()));

-- Shared content can be viewed by active members regardless of the owner's plan; edits remain Premium-only.
create or replace function public.can_access_active_premium_share(p_deck_id text, p_owner_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.board_shares s
    where s.deck_id = p_deck_id
      and (p_owner_id is null or s.owner_id = p_owner_id)
      and (
        s.owner_id = auth.uid()
        or exists (select 1 from public.board_share_members m where m.deck_id = s.deck_id and m.user_id = auth.uid())
      )
  );
$$;
revoke all on function public.can_access_active_premium_share(text, uuid) from public;
grant execute on function public.can_access_active_premium_share(text, uuid) to authenticated;

-- Public link table deliberately has no anon SELECT policy. Anonymous access is only through the token-filtered RPC.

-- Replace legacy shared-slide policies so Free-plan recipients cannot edit shared copies.
drop policy if exists "Owners and editors can update shared slides" on public.shared_slides;
drop policy if exists "Owners can create shared slides" on public.shared_slides;
drop policy if exists "Owners can delete shared slides" on public.shared_slides;
drop policy if exists "Owners can manage shared slides" on public.shared_slides;
drop policy if exists "Recipients can view shared slides" on public.shared_slides;
drop policy if exists "Premium owners can manage shared slides" on public.shared_slides;
create policy "Owners and members can view shared slides" on public.shared_slides for select to authenticated
  using (
    exists (select 1 from public.board_shares s where s.deck_id = shared_slides.deck_id and s.owner_id = auth.uid())
    or exists (select 1 from public.board_share_members m join public.board_shares s on s.deck_id = m.deck_id where m.deck_id = shared_slides.deck_id and m.user_id = auth.uid())
  );
create policy "Owners can create shared slides" on public.shared_slides for insert to authenticated
  with check (exists (select 1 from public.board_shares s where s.deck_id = shared_slides.deck_id and s.owner_id = auth.uid()));
create policy "Premium owners and editors can update shared slides" on public.shared_slides for update to authenticated
  using (
    exists (select 1 from public.board_shares s where s.deck_id = shared_slides.deck_id and s.owner_id = auth.uid())
    or exists (select 1 from public.board_share_members m join public.board_shares s on s.deck_id = m.deck_id join public.profiles p on p.id = s.owner_id join public.profiles rp on rp.id = m.user_id where m.deck_id = shared_slides.deck_id and m.user_id = auth.uid() and m.permission in ('edit','invite') and (p.plan = 'admin' or (p.plan = 'premium' and (p.premium_until is null or p.premium_until > now()))) and (rp.plan = 'admin' or (rp.plan = 'premium' and (rp.premium_until is null or rp.premium_until > now()))))
  )
  with check (
    exists (select 1 from public.board_shares s where s.deck_id = shared_slides.deck_id and s.owner_id = auth.uid())
    or exists (select 1 from public.board_share_members m join public.board_shares s on s.deck_id = m.deck_id join public.profiles p on p.id = s.owner_id join public.profiles rp on rp.id = m.user_id where m.deck_id = shared_slides.deck_id and m.user_id = auth.uid() and m.permission in ('edit','invite') and (p.plan = 'admin' or (p.plan = 'premium' and (p.premium_until is null or p.premium_until > now()))) and (rp.plan = 'admin' or (rp.plan = 'premium' and (rp.premium_until is null or rp.premium_until > now()))))
  );
create policy "Premium owners can delete shared slides" on public.shared_slides for delete to authenticated
  using (exists (select 1 from public.board_shares s where s.deck_id = shared_slides.deck_id and s.owner_id = auth.uid()));

-- Keep public read-only links synchronized whenever their owner's board data changes.
create or replace function public.refresh_public_board_share_snapshots()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  update public.public_board_shares p
  set slides = coalesce((
        select jsonb_agg(b.data || jsonb_build_object('readOnly', true, 'permission', 'view') order by coalesce(b.slide_order, 1))
        from public.boards b
        where b.owner_id = v_owner_id and coalesce(b.deck_id, b.id) = v_deck_id
      ), '[]'::jsonb),
      deck_name = coalesce((
        select max(coalesce(b.deck_name, b.name))
        from public.boards b
        where b.owner_id = v_owner_id and coalesce(b.deck_id, b.id) = v_deck_id
      ), 'Vorthink'),
      updated_at = now()
  where p.owner_id = v_owner_id and p.deck_id = v_deck_id;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists refresh_public_board_share_snapshots on public.boards;
create trigger refresh_public_board_share_snapshots
after insert or update or delete on public.boards
for each row execute function public.refresh_public_board_share_snapshots();
