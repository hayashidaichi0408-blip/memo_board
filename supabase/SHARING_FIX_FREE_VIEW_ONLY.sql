-- Vorthink: allow exact-email recipient lookup for authenticated users.
-- The UI must not autocomplete or list other users' emails. This RPC returns
-- at most one profile matching the complete email typed by the current user.
create or replace function public.find_profile_for_board_share(target_email text)
returns table (id uuid, email text, display_name text, photo_url text)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if target_email is null or length(trim(target_email)) < 5 or position('@' in target_email) < 2 then
    return;
  end if;
  return query
    select p.id, p.email, p.display_name, p.photo_url
    from public.profiles p
    where lower(trim(p.email)) = lower(trim(target_email))
    limit 1;
end;
$$;
revoke all on function public.find_profile_for_board_share(text) from public;
grant execute on function public.find_profile_for_board_share(text) to authenticated;

-- Permit owners to create/update the share record for their own board.
-- The member policy below still limits Free users to view permission only.
drop policy if exists "Owners can manage board shares" on public.board_shares;
drop policy if exists "Owners can create board shares" on public.board_shares;
drop policy if exists "Owners can update board shares" on public.board_shares;
drop policy if exists "Owners can delete board shares" on public.board_shares;
create policy "Owners can manage board shares"
on public.board_shares for all to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

-- Keep access to member rows tied to a board share owned by the caller.
-- Premium/Admin can grant view/edit/invite. Free can insert/update only view.
drop policy if exists "Premium owners can manage share members" on public.board_share_members;
create policy "Owners can manage share members by plan"
on public.board_share_members for all to authenticated
using (
  exists (select 1 from public.board_shares s
          where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid())
)
with check (
  exists (select 1 from public.board_shares s
          where s.deck_id = board_share_members.deck_id and s.owner_id = auth.uid())
  and (
    public.has_premium_access()
    or permission = 'view'
  )
);
