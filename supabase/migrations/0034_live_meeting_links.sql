-- =====================================================================================
-- 0034  Live classes: any number of meeting links per class
-- Until now a class had one link (live_session_links). This adds a related table so a class can offer Zoom,
-- Google Meet, Teams, YouTube Live or any custom platform side by side, with one marked primary.
--   * Meeting links stay SECRET, exactly like before. Students can never read the table. They see the list of
--     platforms (no addresses) through get_session_join_options(), and each address is released one at a time by
--     get_session_join_link(), which re-checks sign-in, access, registration and the 15-minute join window.
--   * Existing classes are kept: every existing link is copied in as that class's primary link.
--   * The old table is kept in step with the primary link by a trigger, so set_session_status(), reminders and any
--     other older code keep working unchanged. get_session_join_url() still works and returns the primary link.
--   * No maximum number of links per class.
--   * Whoever could manage a class before (can_manage_session) manages its links, no one else.
-- =====================================================================================
create table public.live_session_meeting_links (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  platform_kind text not null default 'other' check (platform_kind in ('zoom','google_meet','teams','youtube','other')),
  platform_name text not null check (char_length(btrim(platform_name)) between 2 and 60),
  meeting_url text not null check (char_length(meeting_url) <= 1000 and meeting_url ~ '^https://[^\s/?#@]+([/?#][^\s]*)?$'),
  display_label text check (display_label is null or char_length(display_label) <= 80),
  access_instructions text check (access_instructions is null or char_length(access_instructions) <= 600),
  is_primary boolean not null default false,
  display_order int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lsml_session_idx on public.live_session_meeting_links (session_id, display_order);
create unique index lsml_one_primary_uq on public.live_session_meeting_links (session_id) where is_primary;
create trigger lsml_updated before update on public.live_session_meeting_links for each row execute function public.set_updated_at();

-- Known platforms must use their real address; "other" accepts any https address.
create function public.lsml_check() returns trigger language plpgsql set search_path = public as $$
declare host text;
begin
  host := lower(substring(new.meeting_url from '^https://([^/?#:@]+)'));
  if host is null then raise exception 'That is not a valid https meeting address.'; end if;
  if new.platform_kind = 'zoom' and host !~ '^([a-z0-9-]+\.)*(zoom\.us|zoomgov\.com)$' then raise exception 'That is not a Zoom address.'; end if;
  if new.platform_kind = 'google_meet' and host <> 'meet.google.com' then raise exception 'That is not a Google Meet address.'; end if;
  if new.platform_kind = 'teams' and host not in ('teams.microsoft.com','teams.live.com','teams.microsoft.us') then raise exception 'That is not a Microsoft Teams address.'; end if;
  if new.platform_kind = 'youtube' and host !~ '^(www\.|m\.)?(youtube\.com|youtu\.be)$' then raise exception 'That is not a YouTube address.'; end if;
  new.platform_name := btrim(new.platform_name);
  return new;
end $$;
create trigger lsml_check before insert or update on public.live_session_meeting_links for each row execute function public.lsml_check();

-- Keep the old single-link table equal to the primary link, so older code keeps working.
create function public.lsml_sync_legacy() returns trigger language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(new.session_id, old.session_id); u text;
begin
  select meeting_url into u from public.live_session_meeting_links where session_id = sid order by is_primary desc, display_order, created_at limit 1;
  if u is null then delete from public.live_session_links where session_id = sid;
  else insert into public.live_session_links (session_id, meeting_url) values (sid, u) on conflict (session_id) do update set meeting_url = excluded.meeting_url; end if;
  return null;
end $$;
create trigger lsml_sync after insert or update or delete on public.live_session_meeting_links for each row execute function public.lsml_sync_legacy();

-- Copy every existing link in as that class's primary link. If an old link does not look like its provider's real
-- address, it is still kept, as a custom ("other") platform, so nothing is lost and this migration cannot fail.
insert into public.live_session_meeting_links (session_id, platform_kind, platform_name, meeting_url, is_primary, display_order)
select x.session_id,
       case when x.ok then x.provider::text else 'other' end,
       case x.provider::text when 'zoom' then 'Zoom' when 'google_meet' then 'Google Meet' else 'Microsoft Teams' end,
       x.meeting_url, true, 1
  from (select l.session_id, s.provider, l.meeting_url,
               (case s.provider::text
                  when 'zoom' then lower(substring(l.meeting_url from '^https://([^/?#:@]+)')) ~ '^([a-z0-9-]+\.)*(zoom\.us|zoomgov\.com)$'
                  when 'google_meet' then lower(substring(l.meeting_url from '^https://([^/?#:@]+)')) = 'meet.google.com'
                  else lower(substring(l.meeting_url from '^https://([^/?#:@]+)')) in ('teams.microsoft.com','teams.live.com','teams.microsoft.us') end) as ok
          from public.live_session_links l join public.live_sessions s on s.id = l.session_id
         where l.meeting_url ~ '^https://[^\s/?#@]+([/?#][^\s]*)?$' and char_length(l.meeting_url) <= 1000) x
on conflict do nothing;

-- ---------- RLS: people who manage the class only. Students never read this table. ----------
alter table public.live_session_meeting_links enable row level security;
create policy lsml_manage on public.live_session_meeting_links for all to authenticated
  using (public.can_manage_session(session_id)) with check (public.can_manage_session(session_id));
grant select, insert, update, delete on public.live_session_meeting_links to authenticated;

-- ---------- Save the whole list atomically (keeps ids, so links are updated, not recreated) ----------
create function public.set_session_meeting_links(s uuid, links jsonb) returns int language plpgsql security definer set search_path = public as $$
declare it jsonb; ord int := 0; keep uuid[] := '{}'; lid uuid; n int; prim int;
begin
  if not public.can_manage_session(s) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if links is null or jsonb_typeof(links) <> 'array' then raise exception 'Links must be a list.'; end if;
  n := jsonb_array_length(links);
  -- exactly one primary: the first one marked, otherwise the first in the list
  select coalesce((select min(i - 1) from jsonb_array_elements(links) with ordinality e(v, i) where coalesce((v->>'is_primary')::boolean, false)), 0) into prim;
  -- clear the old primary first so the one-primary index is never violated mid-save
  update public.live_session_meeting_links set is_primary = false where session_id = s and is_primary;
  for it in select * from jsonb_array_elements(links) loop
    ord := ord + 1;
    lid := nullif(it->>'id', '')::uuid;
    if lid is not null and exists (select 1 from public.live_session_meeting_links where id = lid and session_id = s) then
      update public.live_session_meeting_links set platform_kind = coalesce(it->>'platform_kind', 'other'), platform_name = it->>'platform_name', meeting_url = btrim(it->>'meeting_url'),
             display_label = nullif(btrim(coalesce(it->>'display_label', '')), ''), access_instructions = nullif(btrim(coalesce(it->>'access_instructions', '')), ''),
             display_order = ord, is_primary = (ord - 1 = prim) where id = lid;
    else
      insert into public.live_session_meeting_links (session_id, platform_kind, platform_name, meeting_url, display_label, access_instructions, display_order, is_primary)
      values (s, coalesce(it->>'platform_kind', 'other'), it->>'platform_name', btrim(it->>'meeting_url'), nullif(btrim(coalesce(it->>'display_label', '')), ''), nullif(btrim(coalesce(it->>'access_instructions', '')), ''), ord, ord - 1 = prim)
      returning id into lid;
    end if;
    keep := keep || lid;
  end loop;
  delete from public.live_session_meeting_links where session_id = s and not (id = any(keep));
  return n;
end $$;

-- ---------- What a student may see before the join window: platform names only, never addresses ----------
create function public.get_session_join_options(s uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare st public.session_status;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.can_view_session(s) then raise exception 'No access to this session' using errcode = '42501'; end if;
  select status into st from public.live_sessions where id = s;
  if st in ('cancelled', 'completed', 'draft') and not public.can_manage_session(s) then return '[]'::jsonb; end if;
  if not exists (select 1 from public.live_session_meeting_links where session_id = s)
     and exists (select 1 from public.live_session_links where session_id = s) then
    return jsonb_build_array(jsonb_build_object('id', null, 'platform_kind', (select provider::text from public.live_sessions where id = s),
      'platform_name', (select case provider::text when 'zoom' then 'Zoom' when 'google_meet' then 'Google Meet' else 'Microsoft Teams' end from public.live_sessions where id = s),
      'label', null, 'is_primary', true, 'has_instructions', false));
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'platform_kind', l.platform_kind, 'platform_name', l.platform_name, 'label', l.display_label, 'is_primary', l.is_primary,
            'has_instructions', l.access_instructions is not null) order by l.is_primary desc, l.display_order)
          from public.live_session_meeting_links l
         where l.session_id = s
           and (l.platform_kind not in ('zoom','google_meet','teams') or coalesce((select link_enabled from public.live_session_provider_settings where provider::text = l.platform_kind), true))), '[]'::jsonb);
end $$;

-- ---------- One address, released only to someone allowed to join right now ----------
create function public.get_session_join_link(s uuid, p_link uuid default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare ls public.live_sessions; l public.live_session_meeting_links; enabled boolean;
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
    if ls.status <> 'live' and now() < ls.scheduled_at - interval '15 minutes' then raise exception 'The session is not open yet'; end if;
  end if;
  if p_link is null then
    select * into l from public.live_session_meeting_links where session_id = s order by is_primary desc, display_order limit 1;
  else
    select * into l from public.live_session_meeting_links where session_id = s and id = p_link;
  end if;
  if l.id is null and p_link is null then
    -- A class whose link was saved by older code (single-link table only) still works.
    select meeting_url into l.meeting_url from public.live_session_links where session_id = s;
    l.platform_kind := ls.provider::text;
    l.platform_name := case ls.provider::text when 'zoom' then 'Zoom' when 'google_meet' then 'Google Meet' else 'Microsoft Teams' end;
    if l.meeting_url is not null then l.id := s; end if;
  end if;
  if l.id is null then raise exception 'No meeting link has been set'; end if;
  if l.platform_kind in ('zoom','google_meet','teams') then
    select link_enabled into enabled from public.live_session_provider_settings where provider::text = l.platform_kind;
    if not coalesce(enabled, true) then raise exception 'This meeting platform is currently disabled'; end if;
  end if;
  insert into public.live_session_attendance (session_id, user_id, source, recorded_by) values (s, auth.uid(), 'join_click', auth.uid()) on conflict do nothing;
  return jsonb_build_object('url', l.meeting_url, 'platform_kind', l.platform_kind, 'platform_name', l.platform_name, 'label', l.display_label, 'access_instructions', l.access_instructions);
end $$;

-- The older single-link function now returns the primary link, with the same checks.
create or replace function public.get_session_join_url(s uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  return public.get_session_join_link(s, null)->>'url';
end $$;

-- Meeting addresses can hold passcodes: keep them out of the read-only database workspace.
create or replace function public._dbw_grant_all() returns int language plpgsql security definer set search_path = public as $$
declare t record; n int := 0;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','p') loop
    if t.relname = 'vault_items' then
      execute 'revoke all on public.vault_items from daira_readonly';
      execute 'grant select (id, folder_id, title, url, category, description, rotation_days, last_rotated_at, expires_at, created_by, created_at, updated_at) on public.vault_items to daira_readonly';
    elsif t.relname in ('staff_recovery_codes', 'staff_recovery_attempts', 'live_session_links', 'live_session_meeting_links') then
      execute format('revoke all on public.%I from daira_readonly', t.relname);
    else
      execute format('grant select on public.%I to daira_readonly', t.relname);
    end if;
    if t.relname not in ('staff_recovery_codes', 'staff_recovery_attempts', 'live_session_links', 'live_session_meeting_links') and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'dbw_read') then
      execute format('create policy dbw_read on public.%I for select to daira_readonly using (true)', t.relname);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
select public._dbw_grant_all();

-- Per-function privileges.
revoke execute on function public.lsml_check() from public, anon, authenticated;
revoke execute on function public.lsml_sync_legacy() from public, anon, authenticated;
revoke execute on function public.set_session_meeting_links(uuid, jsonb) from public, anon;
revoke execute on function public.get_session_join_options(uuid) from public, anon;
revoke execute on function public.get_session_join_link(uuid, uuid) from public, anon;
grant execute on function public.set_session_meeting_links(uuid, jsonb) to authenticated;
grant execute on function public.get_session_join_options(uuid) to authenticated;
grant execute on function public.get_session_join_link(uuid, uuid) to authenticated;
