-- Turns two-step sign-in back ON (restores the original function from migration 0027). Also set MFA_REQUIRED = true in src/App.tsx.
create or replace function public.mfa_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare has_factor boolean := false;
begin
  if to_regclass('auth.mfa_factors') is not null then
    execute 'select exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = ''verified'')' into has_factor;
  end if;
  return (not has_factor) or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
end $$;
