# Vorthink Supabase migration

This version removes Firebase from the application code and uses Supabase Auth + Database.

## 1. Supabase SQL
Run `supabase/STEP_7_SUPABASE.sql` once in the Supabase SQL Editor.

This sets up:
- automatic `profiles` creation for new Auth users
- RLS for `profiles`
- RLS for `boards`
- RLS for sharing tables
- edit permissions for shared slides

## 2. Local setup
Run:

```bash
npm install
npm run dev
```

Make sure `.env.local` contains:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

## 3. Important
The first time an account logs in, if Supabase has no boards for that account, the app uploads the existing browser-local Vorthink boards to Supabase.

Firebase is no longer used by the application code.
