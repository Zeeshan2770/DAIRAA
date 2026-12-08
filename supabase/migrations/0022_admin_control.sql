-- =====================================================================================
-- 0022  Admin control centre: safe user administration, audited
--
-- * Every change to role, status, minor flag, mentor approval or messaging restriction is written to admin_audit.
-- * The last active administrator cannot be demoted or suspended (by anyone, including the SQL editor).
-- * admin_set_user_access(): the one supported way to change role/status; needs a written reason and a second admin
--   (nobody can change their own role or status).
-- * admin_list_users(): server-side search, filter and pagination (max 100 rows per call), includes email.
-- * admin_log_export(): records that an administrator exported data.
-- =====================================================================================

create function public.guard_last_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.status = 'active' and (new.role <> 'admin' or new.status <> 'active')
     and not exists (select 1 from public.profiles p where p.id <> old.id and p.role = 'admin' and p.status = 'active') then
    raise exception 'This is the last active administrator. Make another administrator first.';
  end if;
  return new;
end $$;
create trigger profiles_last_admin before update of role, status on public.profiles for each row execute function public.guard_last_admin();

create function public.audit_profile_change() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb := '{}'; reason text := nullif(current_setting('daira.audit_reason', true), '');
begin
  if new.role is distinct from old.role then d := d || jsonb_build_object('role', jsonb_build_object('from', old.role, 'to', new.role)); end if;
  if new.status is distinct from old.status then d := d || jsonb_build_object('status', jsonb_build_object('from', old.status, 'to', new.status)); end if;
  if new.is_minor is distinct from old.is_minor then d := d || jsonb_build_object('is_minor', jsonb_build_object('from', old.is_minor, 'to', new.is_minor)); end if;
  if new.mentor_approved is distinct from old.mentor_approved then d := d || jsonb_build_object('mentor_approved', jsonb_build_object('from', old.mentor_approved, 'to', new.mentor_approved)); end if;
  if new.messaging_restricted is distinct from old.messaging_restricted then d := d || jsonb_build_object('messaging_restricted', jsonb_build_object('from', old.messaging_restricted, 'to', new.messaging_restricted)); end if;
  if d <> '{}' then
    if reason is not null then d := d || jsonb_build_object('reason', reason); end if;
    perform public._admin_log('user.change', new.id::text, d);
  end if;
  return new;
end $$;
create trigger profiles_audit_change after update of role, status, is_minor, mentor_approved, messaging_restricted on public.profiles for each row execute function public.audit_profile_change();

create function public.admin_set_user_access(p_user uuid, p_role text, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role or status. Ask another administrator.'; end if;
  if p_role not in ('student','mentor','volunteer','coordinator','admin') then raise exception 'Unknown role.'; end if;
  if p_status not in ('active','suspended','pending') then raise exception 'Unknown status.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 or char_length(p_reason) > 300 then raise exception 'Give a reason of 5 to 300 characters.'; end if;
  perform set_config('daira.audit_reason', btrim(p_reason), true);
  update public.profiles set role = p_role::public.app_role, status = p_status::public.account_status where id = p_user;
  if not found then raise exception 'That account was not found.'; end if;
end $$;

create function public.admin_list_users(p_search text default null, p_role text default null, p_status text default null, p_limit int default 25, p_offset int default 0)
returns table(id uuid, full_name text, email text, role text, status text, is_minor boolean, mentor_approved boolean, messaging_restricted boolean, created_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = public as $$
declare s text := lower(btrim(coalesce(p_search, '')));
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return query
    select p.id, p.full_name, u.email::text, p.role::text, p.status::text, p.is_minor, p.mentor_approved, p.messaging_restricted, p.created_at, count(*) over ()
    from public.profiles p left join auth.users u on u.id = p.id
    where (p_role is null or p.role::text = p_role) and (p_status is null or p.status::text = p_status)
      and (s = '' or strpos(lower(coalesce(p.full_name, '')), s) > 0 or strpos(lower(coalesce(u.email::text, '')), s) > 0)
    order by p.created_at desc, p.id
    limit greatest(1, least(coalesce(p_limit, 25), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;

create function public.admin_log_export(p_what text, p_rows int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  perform public._admin_log('export.' || left(regexp_replace(coalesce(p_what, 'data'), '[^a-z_]', '', 'g'), 40), null, jsonb_build_object('rows', p_rows));
end $$;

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
revoke execute on function public.guard_last_admin() from authenticated;
revoke execute on function public.audit_profile_change() from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
grant execute on function public.brand_current() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
