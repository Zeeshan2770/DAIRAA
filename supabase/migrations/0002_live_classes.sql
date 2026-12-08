-- Live classes. Meeting links live in a separate staff-only table and are released only by
-- public.get_session_join_url(), which re-checks identity, access, and host-controlled status.

create type public.meeting_provider as enum ('teams','zoom','google_meet');
create type public.session_status as enum ('draft','scheduled','live','completed','cancelled');
create type public.session_visibility as enum ('programme','invited','public_members');

create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  description text,
  instructor_id uuid references public.profiles(id) on delete set null,
  instructor_name text,
  programme_id uuid references public.programmes(id) on delete cascade,
  cohort text,
  provider public.meeting_provider not null,
  scheduled_at timestamptz not null,
  duration_minutes int not null default 60 check (duration_minutes between 5 and 600),
  capacity int check (capacity is null or capacity > 0),
  requires_registration boolean not null default true,
  visibility public.session_visibility not null default 'programme',
  instructions text,
  status public.session_status not null default 'draft',
  started_at timestamptz,
  ended_at timestamptz,
  recording_url text,
  recording_published boolean not null default false,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ls_updated before update on public.live_sessions for each row execute function public.set_updated_at();
create index ls_sched_idx on public.live_sessions(scheduled_at);
create index ls_programme_idx on public.live_sessions(programme_id);

-- Staff-only secret link. Never selectable by students.
create table public.live_session_links (
  session_id uuid primary key references public.live_sessions(id) on delete cascade,
  meeting_url text not null check (meeting_url ~* '^https://'),
  updated_at timestamptz not null default now()
);
create trigger lsl_updated before update on public.live_session_links for each row execute function public.set_updated_at();

create table public.live_session_participants (
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  registered_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index lsp_user_idx on public.live_session_participants(user_id);

create type public.attendance_source as enum ('registered','join_click','provider_report','host_confirmed');
create table public.live_session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  source public.attendance_source not null,
  -- Only host_confirmed and provider_report count as verified. A join click never does.
  verified boolean generated always as (source in ('host_confirmed','provider_report')) stored,
  duration_minutes int,
  note text,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, user_id, source)
);
create trigger lsa_updated before update on public.live_session_attendance for each row execute function public.set_updated_at();

create table public.live_session_attendance_audit (
  id bigint generated always as identity primary key,
  attendance_id uuid,
  session_id uuid not null,
  user_id uuid not null,
  action text not null,
  old_row jsonb,
  new_row jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create or replace function public.audit_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.live_session_attendance_audit(attendance_id, session_id, user_id, action, old_row, new_row, changed_by)
  values (coalesce(new.id, old.id), coalesce(new.session_id, old.session_id), coalesce(new.user_id, old.user_id), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end, auth.uid());
  return coalesce(new, old);
end $$;
create trigger lsa_audit after insert or update or delete on public.live_session_attendance for each row execute function public.audit_attendance();

create table public.live_session_materials (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  title text not null,
  url text not null check (url ~* '^https?://'),
  created_at timestamptz not null default now()
);
create table public.live_session_announcements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  body text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Provider configuration flags only. Access tokens/secrets belong in Edge Function secrets, never here.
create table public.live_session_provider_settings (
  provider public.meeting_provider primary key,
  link_enabled boolean not null default true,
  embed_approved boolean not null default false,
  notes text,
  updated_at timestamptz not null default now()
);
insert into public.live_session_provider_settings(provider) values ('teams'),('zoom'),('google_meet');

create table public.live_session_host_log (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------- access helpers ----------
create or replace function public.can_manage_session(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.live_sessions ls
    where ls.id = s and (ls.created_by = auth.uid() or (ls.programme_id is not null and public.is_programme_manager(ls.programme_id)))
      and public.is_staff())
$$;

create or replace function public.can_view_session(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_manage_session(s) or exists (
    select 1 from public.live_sessions ls
    where ls.id = s and ls.status <> 'draft' and (
      (ls.visibility = 'public_members' and public.current_role_name() is not null)
      or (ls.visibility = 'programme' and ls.programme_id is not null and public.is_programme_member(ls.programme_id))
      or exists (select 1 from public.live_session_participants p where p.session_id = ls.id and p.user_id = auth.uid())))
$$;

-- ---------- RLS ----------
alter table public.live_sessions enable row level security;
alter table public.live_session_links enable row level security;
alter table public.live_session_participants enable row level security;
alter table public.live_session_attendance enable row level security;
alter table public.live_session_attendance_audit enable row level security;
alter table public.live_session_materials enable row level security;
alter table public.live_session_announcements enable row level security;
alter table public.live_session_provider_settings enable row level security;
alter table public.live_session_host_log enable row level security;

create policy ls_select on public.live_sessions for select to authenticated using (public.can_view_session(id));
create policy ls_insert on public.live_sessions for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid() and (programme_id is null and public.is_admin() or programme_id is not null and public.is_programme_manager(programme_id)));
create policy ls_update on public.live_sessions for update to authenticated using (public.can_manage_session(id)) with check (public.can_manage_session(id));
create policy ls_delete on public.live_sessions for delete to authenticated using (public.is_admin());

create policy lsl_manage on public.live_session_links for all to authenticated using (public.can_manage_session(session_id)) with check (public.can_manage_session(session_id));

create policy lsp_select on public.live_session_participants for select to authenticated using (user_id = auth.uid() or public.can_manage_session(session_id));
create policy lsp_manage on public.live_session_participants for delete to authenticated using (user_id = auth.uid() or public.can_manage_session(session_id));
-- Registration goes through register_for_session() so capacity and access are checked.

create policy lsa_select on public.live_session_attendance for select to authenticated using (user_id = auth.uid() or public.can_manage_session(session_id));
create policy lsa_manage on public.live_session_attendance for all to authenticated using (public.can_manage_session(session_id)) with check (public.can_manage_session(session_id));
create policy lsaa_select on public.live_session_attendance_audit for select to authenticated using (public.can_manage_session(session_id));

create policy lsm_select on public.live_session_materials for select to authenticated using (public.can_view_session(session_id));
create policy lsm_manage on public.live_session_materials for all to authenticated using (public.can_manage_session(session_id)) with check (public.can_manage_session(session_id));
create policy lsn_select on public.live_session_announcements for select to authenticated using (public.can_view_session(session_id));
create policy lsn_manage on public.live_session_announcements for all to authenticated using (public.can_manage_session(session_id)) with check (public.can_manage_session(session_id));

create policy lsps_select on public.live_session_provider_settings for select to authenticated using (public.is_staff());
create policy lsps_admin on public.live_session_provider_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy lshl_select on public.live_session_host_log for select to authenticated using (public.can_manage_session(session_id));

-- ---------- RPCs ----------
create or replace function public.register_for_session(s uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ls public.live_sessions; taken int;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.can_view_session(s) then raise exception 'No access to this session' using errcode = '42501'; end if;
  select * into ls from public.live_sessions where id = s;
  if ls.status not in ('scheduled','live') then raise exception 'Session is not open for registration'; end if;
  if ls.capacity is not null then
    select count(*) into taken from public.live_session_participants where session_id = s;
    if taken >= ls.capacity then raise exception 'This session is full'; end if;
  end if;
  insert into public.live_session_participants(session_id, user_id) values (s, auth.uid()) on conflict do nothing;
  insert into public.live_session_attendance(session_id, user_id, source, recorded_by)
    values (s, auth.uid(), 'registered', auth.uid()) on conflict do nothing;
end $$;

-- Returns the meeting URL only to authorised, authenticated users for an available session.
create or replace function public.get_session_join_url(s uuid) returns text
language plpgsql security definer set search_path = public as $$
declare ls public.live_sessions; url text; enabled boolean;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.can_view_session(s) then raise exception 'No access to this session' using errcode = '42501'; end if;
  select * into ls from public.live_sessions where id = s;
  if ls.status = 'cancelled' then raise exception 'This session was cancelled'; end if;
  if ls.status = 'completed' then raise exception 'This session has ended'; end if;
  if not public.can_manage_session(s) then
    if ls.requires_registration and not exists (select 1 from public.live_session_participants where session_id = s and user_id = auth.uid()) then
      raise exception 'Register for this session first' using errcode = '42501';
    end if;
    -- Participants may join only once the host has marked it live, or in the 15 minutes before start.
    if ls.status <> 'live' and now() < ls.scheduled_at - interval '15 minutes' then
      raise exception 'The session is not open yet';
    end if;
  end if;
  select link_enabled into enabled from public.live_session_provider_settings where provider = ls.provider;
  if not coalesce(enabled, false) then raise exception 'This meeting provider is currently disabled'; end if;
  select meeting_url into url from public.live_session_links where session_id = s;
  if url is null then raise exception 'No meeting link has been set'; end if;
  -- A click is recorded as an unverified join, never as confirmed attendance.
  insert into public.live_session_attendance(session_id, user_id, source, recorded_by)
    values (s, auth.uid(), 'join_click', auth.uid()) on conflict do nothing;
  return url;
end $$;

create or replace function public.set_session_status(s uuid, new_status public.session_status, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare ls public.live_sessions; uids uuid[]; ttl text; cat public.notification_category := 'live_classes';
begin
  if not public.can_manage_session(s) then raise exception 'Not permitted' using errcode = '42501'; end if;
  select * into ls from public.live_sessions where id = s for update;
  if ls.status in ('completed','cancelled') then raise exception 'This session is already closed'; end if;
  if new_status = 'live' and not exists (select 1 from public.live_session_links where session_id = s) then
    raise exception 'Add a meeting link before going live';
  end if;
  update public.live_sessions set status = new_status,
    started_at = case when new_status = 'live' then now() else started_at end,
    ended_at = case when new_status in ('completed','cancelled') then now() else ended_at end
  where id = s;
  insert into public.live_session_host_log(session_id, actor_id, action, detail)
    values (s, auth.uid(), 'status:' || new_status, jsonb_build_object('from', ls.status, 'reason', reason));
  if new_status = 'scheduled' and ls.status = 'draft' and ls.programme_id is not null then
    -- Publishing: nobody has registered yet, so notify the programme's members.
    select array_agg(user_id) into uids from public.programme_members where programme_id = ls.programme_id;
  else
    select array_agg(user_id) into uids from public.live_session_participants where session_id = s;
  end if;
  ttl := case new_status when 'scheduled' then 'New live session: ' when 'live' then 'Live now: ' when 'cancelled' then 'Cancelled: ' else null end || ls.title;
  if uids is not null and ttl is not null and new_status <> 'completed' then
    perform public.notify_users(uids, cat, ttl, reason, '/app/live/' || s);
  end if;
end $$;

create or replace function public.reschedule_session(s uuid, new_time timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare uids uuid[]; t text;
begin
  if not public.can_manage_session(s) then raise exception 'Not permitted' using errcode = '42501'; end if;
  update public.live_sessions set scheduled_at = new_time where id = s and status in ('draft','scheduled') returning title into t;
  if t is null then raise exception 'Only draft or scheduled sessions can be rescheduled'; end if;
  insert into public.live_session_host_log(session_id, actor_id, action, detail)
    values (s, auth.uid(), 'reschedule', jsonb_build_object('to', new_time));
  select array_agg(user_id) into uids from public.live_session_participants where session_id = s;
  if uids is not null then perform public.notify_users(uids, 'live_classes', 'Rescheduled: ' || t, 'New start: ' || to_char(new_time at time zone 'UTC', 'YYYY-MM-DD HH24:MI "UTC"'), '/app/live/' || s); end if;
end $$;

-- Reminder sweep: call from pg_cron or a scheduled Edge Function every few minutes.
create or replace function public.send_session_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; uids uuid[];
begin
  for r in select id, title from public.live_sessions
           where status = 'scheduled' and reminder_sent_at is null and scheduled_at between now() and now() + interval '30 minutes' loop
    select array_agg(user_id) into uids from public.live_session_participants where session_id = r.id;
    if uids is not null then perform public.notify_users(uids, 'live_classes', 'Starting soon: ' || r.title, null, '/app/live/' || r.id); end if;
    update public.live_sessions set reminder_sent_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
alter table public.live_sessions add column reminder_sent_at timestamptz;
revoke all on function public.send_session_reminders() from public, anon, authenticated;

grant execute on function public.register_for_session(uuid) to authenticated;
grant execute on function public.get_session_join_url(uuid) to authenticated;
grant execute on function public.set_session_status(uuid, public.session_status, text) to authenticated;
grant execute on function public.reschedule_session(uuid, timestamptz) to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
