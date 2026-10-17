-- Run this in Supabase SQL Editor.
-- Allows authenticated Premium/Admin users to resolve a recipient by email
-- without granting broad direct SELECT access to profiles.
create or replace function public.find_profile_for_board_share(target_email text)
returns table (id uuid, email text, display_name text, photo_url text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  caller_plan text;
  caller_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select p.plan into caller_plan
  from public.profiles p
  where p.id = auth.uid();

  caller_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if coalesce(caller_plan, 'free') not in ('premium', 'admin')
     and caller_email <> 'sitememo0@gmail.com'
     and caller_email <> 'hayashi.daichi.0408@gmial.com' then
    raise exception 'Premium plan required to look up sharing recipients';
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
