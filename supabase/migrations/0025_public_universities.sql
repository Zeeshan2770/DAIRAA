-- =====================================================================================
-- 0025  Public university pages: every published university gets its own indexable page.
--  * public_universities(): directory with filters (province, sector, category, search).
--  * public_university_facets(): filter options with counts.
--  * public_university(): richer profile (replaces the 0024 version): contact, campuses, official links,
--    entry test, deadlines, scholarships, published fees, recognition status, verification level.
--    Internal research notes are NOT exposed. Offerings are still shown only when is_public (official source rule);
--    the number of offerings still under review is reported honestly.
--  * public_sitemap_entries(): now lists /universities and EVERY published university (not only those with public offerings).
--  * public_search(): university hits no longer require a public offering.
-- Visitors read only through these whitelisted functions; the tables stay closed.
-- =====================================================================================

create function public.public_universities(p_q text default null, p_province text default null, p_sector text default null, p_category text default null,
                                           p_limit int default 24, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = public as $$
  with base as (
    select u.id, u.slug, u.name, u.city, u.province, u.sector, u.category, u.website, u.verification,
           (select count(*) from public.university_programs p where p.university_id = u.id and p.is_public) as programs_public,
           (select count(*) from public.university_scholarships s where s.university_id = u.id) as scholarships,
           (select d.status from public.university_deadlines d where d.university_id = u.id order by d.checked_on desc nulls last, d.updated_at desc limit 1) as deadline_status
    from public.universities u
    where u.is_published
      and (nullif(btrim(p_province), '') is null or u.province = p_province)
      and (nullif(btrim(p_sector), '') is null or u.sector = p_sector)
      and (nullif(btrim(p_category), '') is null or u.category = p_category)
      and (nullif(btrim(p_q), '') is null or u.name ilike public._like(left(btrim(p_q), 80)) or u.city ilike public._like(left(btrim(p_q), 80)))
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'items', coalesce((select jsonb_agg(to_jsonb(b) - 'id' order by b.name) from (select * from base order by name limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)) b), '[]'::jsonb))
$$;

create function public.public_university_facets() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'provinces', coalesce((select jsonb_object_agg(province, n) from (select province, count(*) n from public.universities where is_published and province is not null group by province) x), '{}'::jsonb),
    'sectors', coalesce((select jsonb_object_agg(sector, n) from (select sector, count(*) n from public.universities where is_published group by sector) x), '{}'::jsonb),
    'categories', coalesce((select jsonb_object_agg(category, n) from (select category, count(*) n from public.universities where is_published and category is not null group by category) x), '{}'::jsonb))
$$;

create or replace function public.public_university(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', u.slug, 'name', u.name, 'city', u.city, 'province', u.province, 'sector', u.sector, 'category', u.category, 'established_year', u.established_year,
      'website', u.website, 'admissions_url', u.admissions_url, 'programs_url', u.programs_url, 'fees_url', u.fees_url, 'scholarships_url', u.scholarships_url,
      'entry_test', u.entry_test, 'hec_status', u.hec_status, 'verification', u.verification, 'data_as_of', u.data_as_of, 'updated_at', u.updated_at,
      'contact', u.contact, 'campuses', u.campuses,
      'programs_total', (select count(*) from public.university_programs p where p.university_id = u.id),
      'programs', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'degree', p.degree, 'level', p.level, 'duration', p.duration, 'campus', p.campus, 'availability', p.availability,
            'source_url', p.source_url, 'source_type', p.source_type, 'last_verified_on', p.last_verified_on, 'family_slug', f.slug, 'family_name', f.name) order by p.name, p.campus nulls first)
        from public.university_programs p left join public.program_families f on f.id = p.program_family_id and f.is_published where p.university_id = u.id and p.is_public), '[]'::jsonb),
      'deadlines', coalesce((select jsonb_agg(jsonb_build_object('status', d.status, 'intake', d.intake, 'key_dates', d.key_dates, 'source_url', d.source_url, 'source_type', d.source_type, 'checked_on', d.checked_on) order by d.checked_on desc nulls last)
        from public.university_deadlines d where d.university_id = u.id), '[]'::jsonb),
      'scholarships', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'kind', s.kind, 'detail', s.detail, 'eligibility', s.eligibility, 'amount_text', s.amount_text, 'deadline_text', s.deadline_text,
            'open_status', s.open_status, 'source_url', s.source_url, 'source_type', s.source_type) order by s.name) from public.university_scholarships s where s.university_id = u.id), '[]'::jsonb),
      'fees', coalesce((select jsonb_agg(jsonb_build_object('cycle', fe.cycle, 'category', fe.category, 'amount', fe.amount, 'currency', fe.currency, 'basis', fe.basis, 'note', fe.note, 'source_url', fe.source_url, 'source_type', fe.source_type) order by fe.cycle, fe.category)
        from public.university_fees fe where fe.university_id = u.id), '[]'::jsonb))
  from public.universities u where u.slug = p_slug and u.is_published
$$;

create or replace function public.public_sitemap_entries() returns table(path text, lastmod timestamptz) language sql stable security definer set search_path = public as $$
  select '/programs', coalesce(max(updated_at), now()) from public.program_families where is_published
  union all select '/programs/' || slug, updated_at from public.program_families where is_published
  union all select '/resources', coalesce(max(updated_at), now()) from public.library_resources where is_published
  union all select '/resources/' || slug, updated_at from public.library_resources where is_published
  union all select '/universities', coalesce(max(updated_at), now()) from public.universities where is_published
  union all select '/universities/' || u.slug, u.updated_at from public.universities u where u.is_published
  union all select '/universities/' || u.slug || '/programs/' || f.slug, greatest(max(p.updated_at), f.updated_at)
            from public.university_programs p join public.universities u on u.id = p.university_id and u.is_published join public.program_families f on f.id = p.program_family_id and f.is_published
            where p.is_public group by u.slug, f.slug, f.updated_at
$$;

-- search: a university is findable whether or not it has reviewed offerings yet
create or replace function public.public_search(p_q text, p_limit int default 20) returns jsonb language sql stable security definer set search_path = public as $$
  with q as (select btrim(left(coalesce(p_q, ''), 80)) as s),
  hits as (
    select 'program'::text as kind, f.name as title, '/programs/' || f.slug as path, f.short_description as snippet,
           case when lower(f.name) = lower(q.s) then 3 when f.name ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end as score
    from public.program_families f, q where f.is_published and char_length(q.s) >= 2
      and (f.name ilike public._like(q.s) or f.short_description ilike public._like(q.s) or exists (select 1 from unnest(f.career_paths || f.relevant_subjects) c where c ilike public._like(q.s))
           or exists (select 1 from public.program_family_aliases a where a.family_id = f.id and a.alias ilike public._like(q.s)))
    union all
    select 'university', u.name, '/universities/' || u.slug, concat_ws(', ', u.city, u.province), case when u.name ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end
    from public.universities u, q where u.is_published and char_length(q.s) >= 2 and (u.name ilike public._like(q.s) or u.city ilike public._like(q.s))
    union all
    select 'offering', un.name || ': ' || p.name, '/universities/' || un.slug || '/programs/' || f.slug, concat_ws(', ', p.campus, p.duration), 1
    from public.university_programs p join public.universities un on un.id = p.university_id and un.is_published
      join public.program_families f on f.id = p.program_family_id and f.is_published, q
    where p.is_public and char_length(q.s) >= 2 and p.name ilike public._like(q.s)
    union all
    select 'resource', r.title, '/resources/' || r.slug, r.short_description, case when r.title ilike replace(public._like(q.s), '%', '') || '%' then 2 else 1 end
    from public.library_resources r, q where r.is_published and char_length(q.s) >= 2
      and (r.title ilike public._like(q.s) or r.subject ilike public._like(q.s) or r.admission_test ilike public._like(q.s) or r.provider ilike public._like(q.s))
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'path', path, 'snippet', snippet) order by score desc, kind, title), '[]'::jsonb)
  from (select distinct on (path) * from hits order by path, score desc) h
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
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
