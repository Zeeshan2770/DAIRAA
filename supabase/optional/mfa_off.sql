-- Turns two-step sign-in OFF in the database. Run once in the Supabase SQL Editor.
-- Without this, staff who already enrolled an authenticator would lose admin rights on sessions that skipped the code.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$ select true $$;
