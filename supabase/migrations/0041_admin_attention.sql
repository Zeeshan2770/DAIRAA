-- =====================================================================================
-- 0041  "Needs attention" counts for the administrator Control centre
-- One read-only function returning plain counts of things that are waiting for a person to act. It reads only; it invents nothing.
-- =====================================================================================
create function public.admin_attention() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can see this.'; end if;
  return jsonb_build_object(
    'mentor_applications', (select count(*) from public.mentor_applications where status::text in ('submitted','under_review')),
    'volunteer_applications', (select count(*) from public.volunteer_applications where status::text in ('submitted','under_review')),
    'programme_applications', (select count(*) from public.programme_applications where status::text = 'submitted'),
    'donations_to_verify', (select count(*) from public.donations where status::text = 'awaiting_verification'),
    'contact_messages', (select count(*) from public.contact_requests where status::text = 'new'),
    'open_reports', (select count(*) from public.message_reports where status::text = 'open'),
    'university_reports', (select count(*) from public.university_reports where status = 'open'),
    'invited_not_activated', (select count(*) from public.account_registry r join auth.users u on u.id = r.user_id
                              where r.invitation_status in ('sent','resent') and u.email_confirmed_at is null),
    'team_unpublished', (select (s.published_at is null and exists (select 1 from public.team_members where is_visible))
                                or (s.published_at is not null and s.draft_updated_at > s.published_at) from public.team_page_settings s where s.id));
end $$;
revoke execute on function public.admin_attention() from public, anon;
grant execute on function public.admin_attention() to authenticated;
select public._dbw_grant_all();
