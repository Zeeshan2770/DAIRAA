-- =====================================================================================
-- 0017  Public platform statistics
-- One anon-callable function returning only aggregate counts of PUBLISHED records, so the public homepage can show
-- real numbers (and hide any that are zero). No personal data, no per-user counts.
-- =====================================================================================
create or replace function public.public_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'universities', (select count(*) from public.universities where is_published),
    'scholarships', (select count(*) from public.university_scholarships s left join public.universities u on u.id = s.university_id where u.id is null or u.is_published),
    'courses', (select count(*) from public.courses where status = 'published'),
    'programmes', (select count(*) from public.programmes where is_active),
    'opportunities', (select count(*) from public.opportunities where is_published));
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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
  end if;
end $$;
