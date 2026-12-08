-- =====================================================================================
-- 0027  Sign-in hardening (server side).
--  * custom_access_token_hook(): Supabase "Custom Access Token" auth hook. It refuses to issue a session to
--      - an account whose email address has not been confirmed, and
--      - a suspended account.
--    This is what makes "Confirm email" impossible to bypass: even if the dashboard setting is switched off, or a
--    wrong/mistyped address was used to sign up, no token is issued until the address is confirmed.
--    ENABLE IT: Dashboard > Authentication > Hooks > Custom Access Token > Postgres function > public.custom_access_token_hook
--    (see SETUP.md before enabling: test with a throwaway account first).
--  * mfa_ok(): staff (admin, coordinator) who have enrolled an authenticator app only get staff privileges from a
--    session that passed the second factor (aal2). Staff who have not enrolled are not locked out at the database
--    (the app forces enrolment); this keeps existing admins from being locked out during roll-out.
--  * current_role_name(), is_admin(), is_staff() now apply mfa_ok() to staff roles.
-- =====================================================================================

create function public.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := nullif(event ->> 'user_id', '')::uuid; confirmed boolean; st public.account_status;
begin
  select (u.email_confirmed_at is not null) into confirmed from auth.users u where u.id = uid;
  if not coalesce(confirmed, false) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Please confirm your email address before signing in. Check your inbox for the link we sent.'));
  end if;
  select p.status into st from public.profiles p where p.id = uid;
  if st = 'suspended' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This account is suspended. Please contact DAIRA support.'));
  end if;
  return event;
end $$;

create function public.mfa_ok() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare has_factor boolean := false;
begin
  if to_regclass('auth.mfa_factors') is not null then
    execute 'select exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = ''verified'')' into has_factor;
  end if;
  return (not has_factor) or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
end $$;

create or replace function public.current_role_name() returns public.app_role
language sql stable security definer set search_path = public as $$
  select case when role in ('admin','coordinator') and not public.mfa_ok() then null else role end
    from public.profiles where id = auth.uid() and status = 'active'
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and public.mfa_ok() from public.profiles where id = auth.uid() and status = 'active'), false)
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','coordinator') and public.mfa_ok() from public.profiles where id = auth.uid() and status = 'active'), false)
$$;

-- ---------- Function lockdown (mandatory; repeats every earlier internal-function revoke) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.notify_users(uuid[], public.notification_category, text, text, text) from authenticated;
revoke execute on function public.send_session_reminders() from authenticated;
revoke execute on function public.notify_event_published() from authenticated;
revoke execute on function public._book_set(uuid, public.booking_status, text) from authenticated;
revoke execute on function public._slot_ok(uuid, int, timestamptz, uuid) from authenticated;
revoke execute on function public.expire_unpaid_bookings() from authenticated;
revoke execute on function public.guard_mentor_profile() from authenticated;
revoke execute on function public.guard_credential() from authenticated;
revoke execute on function public.guard_goal() from authenticated;
revoke execute on function public._mark_lesson(uuid, uuid) from authenticated;
revoke execute on function public.guard_course() from authenticated;
revoke execute on function public.course_creator_is_instructor() from authenticated;
revoke execute on function public.log_lesson_revision() from authenticated;
revoke execute on function public.guard_discussion() from authenticated;
revoke execute on function public.guard_price_change() from authenticated;
revoke execute on function public._current_membership(uuid) from authenticated;
revoke execute on function public._plan_snapshot(uuid, uuid, numeric, numeric, numeric, text) from authenticated;
revoke execute on function public._quote(uuid, uuid) from authenticated;
revoke execute on function public._feature_state(uuid, text) from authenticated;
revoke execute on function public._activate(uuid, uuid, uuid, public.membership_source, uuid, uuid, text, jsonb) from authenticated;
revoke execute on function public._settle_payment(uuid, numeric, uuid) from authenticated;
revoke execute on function public.apply_verified_payment(text, text, text, numeric) from authenticated;
revoke execute on function public.expire_memberships() from authenticated;
revoke execute on function public.send_renewal_reminders() from authenticated;
revoke execute on function public._dfap_audit(text, text, text, jsonb) from authenticated;
revoke execute on function public._dfap_log(uuid, text, public.dfap_status, public.dfap_status, text, boolean) from authenticated;
revoke execute on function public.dfap_audit_change() from authenticated;
revoke execute on function public.dfap_decisions_immutable() from authenticated;
revoke execute on function public._jn(jsonb, text) from authenticated;
revoke execute on function public._clamp01(numeric) from authenticated;
revoke execute on function public._dfap_score(uuid) from authenticated;
revoke execute on function public._dfap_assess(uuid) from authenticated;
revoke execute on function public._dfap_apply(uuid, text, uuid, int, uuid, text, text, uuid) from authenticated;
revoke execute on function public.expire_dfap() from authenticated;
revoke execute on function public.guard_blog_post() from authenticated;
revoke execute on function public._check_account_rows(jsonb) from authenticated;
revoke execute on function public.account_item_done(uuid, text, uuid, text) from authenticated;
revoke execute on function public.vault_audit_immutable() from authenticated;
revoke execute on function public._vault_log(uuid, text, text, jsonb) from authenticated;
revoke execute on function public.admin_audit_immutable() from authenticated;
revoke execute on function public._admin_log(text, text, jsonb) from authenticated;
revoke execute on function public._brand_check_slots(jsonb) from authenticated;
revoke execute on function public._dbw_grant_all() from authenticated;
revoke execute on function public.guard_last_admin() from authenticated;
revoke execute on function public.audit_profile_change() from authenticated;
revoke execute on function public._like(text) from authenticated;
revoke execute on function public._slugify(text) from authenticated;
revoke execute on function public._redirect(text, text) from authenticated;
revoke execute on function public._slug_redirects() from authenticated;
revoke execute on function public._audit_publish() from authenticated;
revoke execute on function public._auto_link_offerings() from authenticated;
revoke execute on function public._publish_official_offerings() from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
grant execute on function public.brand_current() to anon;
grant execute on function public.public_programs(text, text, int, int) to anon;
grant execute on function public.public_program(text) to anon;
grant execute on function public.public_university(text) to anon;
grant execute on function public.public_university_program(text, text) to anon;
grant execute on function public.public_resources(text, text, text, text, text, text, boolean, int, int) to anon;
grant execute on function public.public_resource_facets() to anon;
grant execute on function public.public_resource(text) to anon;
grant execute on function public.public_collections() to anon;
grant execute on function public.public_search(text, int) to anon;
grant execute on function public.public_sitemap_entries() to anon;
grant execute on function public.public_scholarships(text, text, int, int) to anon;
grant execute on function public.public_home_spotlight() to anon;
grant execute on function public.public_universities(text, text, text, text, int, int) to anon;
grant execute on function public.public_university_facets() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated;
revoke execute on function public.mfa_ok() from anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
  end if;
end $$;
