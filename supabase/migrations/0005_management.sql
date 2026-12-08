-- Management + safeguarding hardening.

-- 1. Moderator scope: previously ANY coordinator counted as moderator of EVERY conversation.
--    Now only admins and members explicitly holding moderator/owner role in that conversation.
create or replace function public.is_conversation_moderator(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.conversation_members
    where conversation_id = c and user_id = auth.uid() and member_role in ('moderator','owner'))
$$;

-- 2. Safeguarding review: admins can read ONLY messages that have been reported (not whole chats).
-- (Lookup runs in a SECURITY DEFINER function: querying message_reports directly from a messages policy
--  would recurse, because the reports policies themselves read messages.)
create or replace function public.message_is_reported(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.message_reports where message_id = m)
$$;
create policy msg_select_reported on public.messages for select to authenticated
  using (public.is_admin() and public.message_is_reported(id));

-- 3. Moderators may only change title / archived / pinned message on a conversation.
create or replace function public.guard_conversation_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (new.kind is distinct from old.kind or new.programme_id is distinct from old.programme_id
      or new.session_id is distinct from old.session_id or new.created_by is distinct from old.created_by) then
    raise exception 'Only title, archive state and pinned message can be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger conversations_guard_update before update on public.conversations for each row execute function public.guard_conversation_update();

-- 4. Assign / remove moderator inside a conversation.
create or replace function public.set_conversation_member_role(c uuid, u uuid, r public.member_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_conversation_moderator(c) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if r = 'owner' then raise exception 'The owner role cannot be assigned' using errcode = '42501'; end if;
  update public.conversation_members set member_role = r where conversation_id = c and user_id = u and member_role <> 'owner';
  if not found then raise exception 'Member not found or is the owner'; end if;
end $$;
grant execute on function public.set_conversation_member_role(uuid, uuid, public.member_role) to authenticated;

-- 5. Resolve a report: dismiss it, or hide the message (logged).
create or replace function public.resolve_report(r uuid, dismiss boolean, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid; mid uuid; snd uuid;
begin
  select m.conversation_id, m.id, m.sender_id into cid, mid, snd from public.message_reports rp join public.messages m on m.id = rp.message_id where rp.id = r;
  if cid is null or not public.is_conversation_moderator(cid) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if dismiss then
    update public.message_reports set status = 'dismissed', reviewed_by = auth.uid() where id = r;
    insert into public.message_moderation_actions(message_id, conversation_id, target_user_id, actor_id, action, reason) values (mid, cid, snd, auth.uid(), 'dismiss_report', note);
  else
    perform public.moderate_message(mid, 'hide_message', note);
  end if;
end $$;
grant execute on function public.resolve_report(uuid, boolean, text) to authenticated;

-- 6. Staff-only lookup by exact email (profiles hold no email). Returns at most one row; no browsing.
create or replace function public.find_user_by_email(e text) returns table(id uuid, full_name text, role public.app_role)
language sql stable security definer set search_path = public, auth as $$
  select p.id, p.full_name, p.role from auth.users u join public.profiles p on p.id = u.id
  where public.is_staff() and lower(u.email) = lower(trim(e)) limit 1
$$;
revoke all on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;

-- 7. Dashboard aggregates computed server-side (own rows only).
create or replace function public.my_activity_by_day(days int default 14) returns table(day date, n bigint)
language sql stable security definer set search_path = public as $$
  select d::date, count(l.id) from generate_series(current_date - (greatest(days,1) - 1), current_date, '1 day') d
  left join public.user_activity_logs l on l.user_id = auth.uid() and l.created_at::date = d::date group by d order by d
$$;
grant execute on function public.my_activity_by_day(int) to authenticated;

create or replace function public.my_participation() returns table(programme text, registered bigint, attended bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(pr.name, 'No programme'), count(distinct p.session_id),
         count(distinct a.session_id) filter (where a.verified)
  from public.live_session_participants p
  join public.live_sessions s on s.id = p.session_id
  left join public.programmes pr on pr.id = s.programme_id
  left join public.live_session_attendance a on a.session_id = p.session_id and a.user_id = p.user_id
  where p.user_id = auth.uid() group by 1 order by 1
$$;
grant execute on function public.my_participation() to authenticated;

-- 8. Staff overview counts (real numbers for coordinator/admin dashboards).
create or replace function public.staff_overview() returns table(upcoming_sessions bigint, live_sessions bigint, open_reports bigint, members bigint)
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.live_sessions where status = 'scheduled' and public.can_manage_session(id)),
         (select count(*) from public.live_sessions where status = 'live' and public.can_manage_session(id)),
         (select count(*) from public.message_reports r join public.messages m on m.id = r.message_id where r.status = 'open' and public.is_conversation_moderator(m.conversation_id)),
         case when public.is_admin() then (select count(*) from public.profiles) else 0 end
  where public.is_staff()
$$;
grant execute on function public.staff_overview() to authenticated;

-- 9. Session announcements notify registered participants (notify_users is internal-only).
create or replace function public.post_session_announcement(s uuid, b text) returns void
language plpgsql security definer set search_path = public as $$
declare uids uuid[]; t text;
begin
  if not public.can_manage_session(s) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if char_length(trim(coalesce(b,''))) not between 1 and 1000 then raise exception 'Announcement must be 1-1000 characters'; end if;
  select title into t from public.live_sessions where id = s;
  insert into public.live_session_announcements(session_id, body, created_by) values (s, trim(b), auth.uid());
  select array_agg(user_id) into uids from public.live_session_participants where session_id = s;
  if uids is not null then perform public.notify_users(uids, 'live_classes', 'Announcement: ' || t, left(trim(b), 140), '/app/live/' || s); end if;
end $$;
grant execute on function public.post_session_announcement(uuid, text) to authenticated;
