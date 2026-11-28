-- Vorthink: security hardening (run the ENTIRE file once in Supabase SQL Editor)
-- Safe to run more than once. Does not change any feature: it only closes holes.
--
--  A1. Users could upgrade themselves to Premium for free (profiles.plan was writable by the user).
--  A2. Users could change their own profiles.email to someone else's address and receive boards shared with that address.
--  A3. Shared slides: id / deck_id / owner_id could be rewritten by an editor.
--  A4. Public read-only links leaked collaborator e-mails / owner identity (clean existing rows + future snapshots).
--  A5. Public link tokens must be long (unguessable).

begin;

-- ---------------------------------------------------------------------------
-- A1 + A2. Only the server (Edge Functions with the service role / SQL editor) and the admin
-- may change plan, billing and identity columns of a profile.
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  caller_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  -- Service role, Edge Functions and the SQL editor have no end-user uid: allowed.
  if auth.uid() is null then
    return new;
  end if;
  -- The admin "grant premium" screen.
  if caller_email = 'sitememo0@gmail.com' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.plan, 'free') <> 'free'
       or new.premium_until is not null
       or new.stripe_customer_id is not null
       or new.stripe_subscription_id is not null then
      raise exception 'Plan and billing fields can only be set by the server' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.plan is distinct from old.plan
     or new.premium_until is distinct from old.premium_until
     or new.stripe_customer_id is distinct from old.stripe_customer_id
     or new.stripe_subscription_id is distinct from old.stripe_subscription_id
     or new.cancel_at_period_end is distinct from old.cancel_at_period_end then
    raise exception 'Plan, billing and e-mail fields can only be changed by the server' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_privileged_columns on public.profiles;
create trigger protect_profile_privileged_columns
before insert or update on public.profiles
for each row execute function public.protect_profile_privileged_columns();

-- ---------------------------------------------------------------------------
-- A3. Keys of shared slides are immutable.
-- ---------------------------------------------------------------------------
create or replace function public.protect_shared_slide_keys()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.id is distinct from old.id
     or new.deck_id is distinct from old.deck_id
     or new.owner_id is distinct from old.owner_id then
    raise exception 'id, deck_id and owner_id of a shared slide cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_shared_slide_keys on public.shared_slides;
create trigger protect_shared_slide_keys
before update on public.shared_slides
for each row execute function public.protect_shared_slide_keys();

-- ---------------------------------------------------------------------------
-- A4. Public read-only snapshots must not contain private sharing data.
-- ---------------------------------------------------------------------------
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
        select jsonb_agg(
                 (b.data - 'sharedMembers' - 'sharedWith' - 'sharedOwner' - 'ownerUid' - 'ownerPlanFree')
                 || jsonb_build_object('readOnly', true, 'permission', 'view')
                 order by coalesce(b.slide_order, 1))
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

-- Clean snapshots that were already published with private fields.
update public.public_board_shares as p
set slides = coalesce((
      select jsonb_agg(e.elem - 'sharedMembers' - 'sharedWith' - 'sharedOwner' - 'ownerUid' - 'ownerPlanFree' order by e.ord)
      from jsonb_array_elements(p.slides) with ordinality as e(elem, ord)
    ), '[]'::jsonb)
where jsonb_typeof(p.slides) = 'array';

-- ---------------------------------------------------------------------------
-- A5. Public link tokens must be long enough to be unguessable (the app uses 32 hex chars).
-- NOT VALID = applies to new rows only, existing links keep working.
-- ---------------------------------------------------------------------------
do $$
begin
  alter table public.public_board_shares
    add constraint public_board_shares_token_len check (char_length(token) >= 32) not valid;
exception when duplicate_object then
  null;
end;
$$;

commit;

select 'Vorthink security hardening applied.' as status;
