-- 0006: provider attendance import, approved-mentor directory, reminder schedule, function lockdown.

-- 1. Import a provider's participant report (Teams / Zoom / Meet all export one as CSV).
--    The host pastes rows of email + minutes. Only emails of people REGISTERED for the session are
--    matched; the result reports counts only, so the function cannot be used to probe which emails exist.
--    Imported rows use source 'provider_report', which counts as verified attendance.
create or replace function public.import_provider_attendance(s uuid, rows jsonb)
returns table(matched int, unmatched int)
language plpgsql security definer set search_path = public, auth as $$
declare r jsonb; uid uuid; m int := 0; u int := 0; mins int;
begin
  if not public.can_manage_session(s) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if jsonb_typeof(rows) <> 'array' then raise exception 'rows must be a JSON array'; end if;
  if jsonb_array_length(rows) > 2000 then raise exception 'Too many rows (max 2000)'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    select p.user_id into uid
    from public.live_session_participants p join auth.users au on au.id = p.user_id
    where p.session_id = s and lower(au.email) = lower(trim(coalesce(r->>'email', '')));
    if uid is null then u := u + 1; continue; end if;
    mins := case when (r->>'minutes') ~ '^\d{1,4}$' then (r->>'minutes')::int else null end;
    insert into public.live_session_attendance(session_id, user_id, source, duration_minutes, recorded_by)
      values (s, uid, 'provider_report', mins, auth.uid())
      on conflict (session_id, user_id, source) do update set duration_minutes = excluded.duration_minutes, recorded_by = auth.uid();
    m := m + 1;
  end loop;
  insert into public.live_session_host_log(session_id, actor_id, action, detail) values (s, auth.uid(), 'import_provider_attendance', jsonb_build_object('matched', m, 'unmatched', u));
  return query select m, u;
end $$;

-- 2. Approved mentors only (adults, active, approved by an admin). Exposes no sensitive columns.
create or replace view public.mentor_directory as
  select p.id, p.full_name, p.avatar_url, p.country, p.academic_interests as expertise
  from public.profiles p
  where p.role = 'mentor' and p.mentor_approved and p.status = 'active' and not p.is_minor;
revoke all on public.mentor_directory from public, anon;
grant select on public.mentor_directory to authenticated;

-- 3. Reminder schedule. Runs only where pg_cron is available (Supabase: Database -> Extensions -> pg_cron).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('daira-session-reminders', '*/5 * * * *', 'select public.send_session_reminders()');
  else
    raise notice 'pg_cron is not available: enable it and run  select cron.schedule(''daira-session-reminders'', ''*/5 * * * *'', ''select public.send_session_reminders()'');';
  end if;
exception when others then
  raise notice 'Could not schedule reminders automatically (%). Schedule send_session_reminders() every 5 minutes yourself.', sqlerrm;
end $$;

-- 4. Function lockdown. PostgreSQL grants EXECUTE on new functions to everyone by default, which would let
--    signed-out visitors call RPCs. Lock everything, then open only what each role needs.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- Internal-only helpers: called by other SECURITY DEFINER functions or by the scheduler, never by clients.
revoke execute on function public.notify_users(uuid[], public.notification_category, text, text, text) from authenticated;
revoke execute on function public.send_session_reminders() from authenticated;
-- The public credit box is readable when signed out, and its RLS policy calls is_admin(); that is the one
-- function signed-out visitors need. It only returns false for them.
grant execute on function public.is_admin() to anon;
-- NOTE: PostgreSQL gives EXECUTE to PUBLIC on every NEW function, and a schema-level `alter default privileges`
-- cannot remove that. So this lockdown block must be repeated at the END OF EVERY LATER MIGRATION that adds functions
-- (0007 does). supabase/tests/rls_test.sql fails if any function other than is_admin() is callable signed-out.
