-- Vorthink: public, read-only board sharing.
-- Run the entire script in Supabase SQL Editor (do not run an empty selection).
BEGIN;

CREATE TABLE IF NOT EXISTS public.public_board_shares (
  token text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  deck_id text NOT NULL,
  deck_name text NOT NULL DEFAULT 'Vorthink',
  slides jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_board_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage public board links" ON public.public_board_shares;
CREATE POLICY "Owners manage public board links"
  ON public.public_board_shares
  FOR ALL TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_board_shares TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_board_share(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT jsonb_build_object('slides', s.slides, 'deck_name', s.deck_name)
  FROM public.public_board_shares AS s
  WHERE s.token = p_token
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_public_board_share(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_board_share(text) TO anon, authenticated;

-- Refresh PostgREST's schema cache so the new table is immediately available via REST.
NOTIFY pgrst, 'reload schema';

COMMIT;
