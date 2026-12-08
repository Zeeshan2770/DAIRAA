-- =====================================================================================
-- 0026  Public scholarships list and the homepage spotlight.
--  * public_scholarships(): every scholarship record of a published university, with the source and the honest status
--    ("open" only when the record says so; otherwise "not confirmed" or "unknown"). Visitors never see the tables.
--  * public_home_spotlight(): a small live selection for the homepage (universities, scholarships). Nothing is hard-coded:
--    if the tables are empty the lists are empty and the page shows a plain empty state.
--  * public_sitemap_entries(): also lists /scholarships.
-- =====================================================================================

create function public.public_scholarships(p_q text default null, p_status text default null, p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select s.id, s.name, s.kind, left(s.detail, 400) as detail, left(s.eligibility, 400) as eligibility, s.amount_text, s.deadline_text, s.open_status, s.source_url, s.source_type, s.updated_at,
           u.slug as university_slug, u.name as university_name, u.city as university_city
    from public.university_scholarships s join public.universities u on u.id = s.university_id and u.is_published
    where (nullif(btrim(p_status), '') is null or s.open_status = p_status)
      and (nullif(btrim(p_q), '') is null or s.name ilike public._like(left(btrim(p_q), 80)) or u.name ilike public._like(left(btrim(p_q), 80)))
  )
  select jsonb_build_object('total', (select count(*) from base),
    'items', coalesce((select jsonb_agg(to_jsonb(b) - 'id' order by (b.open_status = 'open') desc, (b.source_type = 'official') desc, b.name)
                       from (select * from base order by (open_status = 'open') desc, (source_type = 'official') desc, name limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)) b), '[]'::jsonb))
$$;

create function public.public_home_spotlight() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'universities', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('slug', u.slug, 'name', u.name, 'city', u.city, 'province', u.province, 'sector', u.sector,
               'programs_public', (select count(*) from public.university_programs p where p.university_id = u.id and p.is_public),
               'deadline_status', (select d.status from public.university_deadlines d where d.university_id = u.id order by d.checked_on desc nulls last limit 1)) as x
        from public.universities u where u.is_published
        order by (select count(*) from public.university_programs p where p.university_id = u.id and p.is_public) desc,
                 (exists (select 1 from public.university_deadlines d where d.university_id = u.id and d.status in ('open_now','announced_upcoming'))) desc, u.name
        limit 6) q), '[]'::jsonb),
    'scholarships', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('name', s.name, 'kind', s.kind, 'eligibility', left(s.eligibility, 200), 'amount_text', s.amount_text, 'deadline_text', s.deadline_text, 'open_status', s.open_status,
               'source_type', s.source_type, 'university_slug', u.slug, 'university_name', u.name) as x
        from public.university_scholarships s join public.universities u on u.id = s.university_id and u.is_published
        order by (s.open_status = 'open') desc, (s.source_type = 'official') desc, s.updated_at desc, s.name
        limit 6) q), '[]'::jsonb))
$$;

create or replace function public.public_sitemap_entries() returns table(path text, lastmod timestamptz) language sql stable security definer set search_path = public as $$
  select '/programs', coalesce(max(updated_at), now()) from public.program_families where is_published
  union all select '/programs/' || slug, updated_at from public.program_families where is_published
  union all select '/resources', coalesce(max(updated_at), now()) from public.library_resources where is_published
  union all select '/resources/' || slug, updated_at from public.library_resources where is_published
  union all select '/scholarships', coalesce(max(updated_at), now()) from public.university_scholarships
  union all select '/universities', coalesce(max(updated_at), now()) from public.universities where is_published
  union all select '/universities/' || u.slug, u.updated_at from public.universities u where u.is_published
  union all select '/universities/' || u.slug || '/programs/' || f.slug, greatest(max(p.updated_at), f.updated_at)
            from public.university_programs p join public.universities u on u.id = p.university_id and u.is_published join public.program_families f on f.id = p.program_family_id and f.is_published
            where p.is_public group by u.slug, f.slug, f.updated_at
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
