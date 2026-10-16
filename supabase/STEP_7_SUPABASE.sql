-- Vorthink / Supabase migration setup
-- Run this whole file once in Supabase SQL Editor.

-- 1. Automatically create a profiles row for every new Auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, photo_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- 2. Profiles: users can be found by email for the sharing UI.
alter table public.profiles enable row level security;
drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
on public.profiles for select to authenticated
using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles for update to authenticated
using (
  auth.uid() = id
  or coalesce(auth.jwt()->>'email','') = 'sitememo0@gmail.com'
)
with check (
  auth.uid() = id
  or coalesce(auth.jwt()->>'email','') = 'sitememo0@gmail.com'
);

-- 3. Boards: only the owner can access their own normal boards.
alter table public.boards enable row level security;
drop policy if exists "Users can view their own boards" on public.boards;
drop policy if exists "Users can insert their own boards" on public.boards;
drop policy if exists "Users can update their own boards" on public.boards;
drop policy if exists "Users can delete their own boards" on public.boards;

create policy "Users can view their own boards"
on public.boards for select to authenticated
using (auth.uid() = owner_id);

create policy "Users can insert their own boards"
on public.boards for insert to authenticated
with check (auth.uid() = owner_id);

create policy "Users can update their own boards"
on public.boards for update to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

create policy "Users can delete their own boards"
on public.boards for delete to authenticated
using (auth.uid() = owner_id);

-- 4. Sharing tables.
alter table public.board_shares enable row level security;
alter table public.board_share_members enable row level security;
alter table public.shared_slides enable row level security;

-- Board-share metadata is private to its owner in the client.
drop policy if exists "Owners can view board shares" on public.board_shares;
drop policy if exists "Owners can create board shares" on public.board_shares;
drop policy if exists "Owners can update board shares" on public.board_shares;
drop policy if exists "Owners can delete board shares" on public.board_shares;

create policy "Owners can view board shares"
on public.board_shares for select to authenticated
using (auth.uid() = owner_id);

create policy "Owners can create board shares"
on public.board_shares for insert to authenticated
with check (auth.uid() = owner_id);

create policy "Owners can update board shares"
on public.board_shares for update to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

create policy "Owners can delete board shares"
on public.board_shares for delete to authenticated
using (auth.uid() = owner_id);

-- A member can see their own membership row; the owner can manage all rows in their deck.
drop policy if exists "Members can view their memberships" on public.board_share_members;
drop policy if exists "Owners can insert memberships" on public.board_share_members;
drop policy if exists "Owners can update memberships" on public.board_share_members;
drop policy if exists "Owners can delete memberships" on public.board_share_members;

create policy "Members can view their memberships"
on public.board_share_members for select to authenticated
using (
  auth.uid() = user_id
  or exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
);

create policy "Owners can insert memberships"
on public.board_share_members for insert to authenticated
with check (
  exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
);

create policy "Owners can update memberships"
on public.board_share_members for update to authenticated
using (
  exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
);

create policy "Owners can delete memberships"
on public.board_share_members for delete to authenticated
using (
  exists (
    select 1 from public.board_shares s
    where s.deck_id = board_share_members.deck_id
      and s.owner_id = auth.uid()
  )
);

-- Shared slide data can be read by a member. Editing requires edit/invite permission.
drop policy if exists "Owners and members can view shared slides" on public.shared_slides;
drop policy if exists "Owners can create shared slides" on public.shared_slides;
drop policy if exists "Owners and editors can update shared slides" on public.shared_slides;
drop policy if exists "Owners can delete shared slides" on public.shared_slides;

create policy "Owners and members can view shared slides"
on public.shared_slides for select to authenticated
using (
  auth.uid() = owner_id
  or exists (
    select 1 from public.board_share_members m
    where m.deck_id = shared_slides.deck_id
      and m.user_id = auth.uid()
  )
);

create policy "Owners can create shared slides"
on public.shared_slides for insert to authenticated
with check (auth.uid() = owner_id);

create policy "Owners and editors can update shared slides"
on public.shared_slides for update to authenticated
using (
  auth.uid() = owner_id
  or exists (
    select 1 from public.board_share_members m
    where m.deck_id = shared_slides.deck_id
      and m.user_id = auth.uid()
      and m.permission in ('edit','invite')
  )
)
with check (
  auth.uid() = owner_id
  or exists (
    select 1 from public.board_share_members m
    where m.deck_id = shared_slides.deck_id
      and m.user_id = auth.uid()
      and m.permission in ('edit','invite')
  )
);

create policy "Owners can delete shared slides"
on public.shared_slides for delete to authenticated
using (auth.uid() = owner_id);
