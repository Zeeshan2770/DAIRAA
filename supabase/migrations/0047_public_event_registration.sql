-- =====================================================================================
-- 0047  Public event registration (guests, members, both, restricted)
--
-- Extends the EXISTING events / event_registrations tables (0007); it does not add a second event system.
--
--   * events gain: slug, is_public, registration_mode (guest | member | both | restricted), registration_open, registration_deadline,
--     start_time_tbd, timezone, form_key (which registration form), event_type, public_details (page copy).
--   * event_registrations now holds member AND guest rows: user_id is optional, there is a reference, a status, the participant's
--     details, consent, and a hashed access token. Guests never get an auth account or a profile.
--   * Guests register ONLY through register_guest_for_event(): validated on the server, rate limited, capacity-checked, duplicate-proof
--     (unique index on event + e-mail). No guest has any SELECT/INSERT/UPDATE/DELETE on the tables.
--   * A guest comes back to their confirmation with reference + secret token (stored only as a SHA-256 hash). Joining details are
--     returned only to someone holding a valid token (or the signed-in member) and only once the organiser has released them.
--   * Anonymous questions live in their own table with no link to the registration, and only a date (no time) so they cannot be
--     matched to a person by timing.
--   * Organisers (admins and the managers of the event's programme) get functions for lists, statistics, status changes, questions
--     and an audited export.
--
-- Safe to run on an existing project: existing member registrations are kept and given references.
-- =====================================================================================

-- ---------- 1. events: registration settings and public-page copy ----------
alter table public.events
  add column slug text,
  add column event_type text not null default 'event' check (event_type in ('event','webinar','workshop','live_session','mentorship_session')),
  add column is_public boolean not null default false,
  add column registration_mode text not null default 'both' check (registration_mode in ('guest','member','both','restricted')),
  add column registration_open boolean not null default true,
  add column registration_deadline timestamptz,
  add column start_time_tbd boolean not null default false,
  add column timezone text not null default 'Asia/Karachi' check (timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$'),
  add column form_key text not null default 'basic' check (form_key in ('basic','student_guidance')),
  add column public_details jsonb not null default '{}'::jsonb check (jsonb_typeof(public_details) = 'object' and pg_column_size(public_details) <= 12000);
alter table public.events add constraint events_slug_format check (slug is null or (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80));
alter table public.events add constraint events_public_needs_slug check (not is_public or slug is not null);
alter table public.events add constraint events_restricted_needs_programme check (registration_mode <> 'restricted' or programme_id is not null);
create unique index events_slug_key on public.events (slug) where slug is not null;

-- private joining details, readable by organisers only; participants receive them through get_event_registration()
create table public.event_access (
  event_id uuid primary key references public.events(id) on delete cascade,
  join_url text check (join_url is null or join_url ~* '^https://[^\s]{4,500}$'),
  instructions text check (instructions is null or char_length(instructions) <= 2000),
  released boolean not null default false,
  release_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.event_access enable row level security;
create policy ea_manage on public.event_access for all to authenticated
  using (exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)))
  with check (exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)));
grant select, insert, update, delete on public.event_access to authenticated;

-- public events are visible to every signed-in member (programme events stay programme-only)
create or replace function public.can_view_event(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events ev where ev.id = e and (
      public.can_manage_content(ev.programme_id)
      or (ev.is_published and public.current_role_name() is not null
          and (ev.is_public or ev.programme_id is null or public.is_programme_member(ev.programme_id)))))
$$;

-- ---------- 2. event_registrations: members and guests ----------
alter table public.event_registrations drop constraint event_registrations_pkey;
alter table public.event_registrations
  add column id uuid not null default gen_random_uuid(),
  add column reference text,
  add column registration_type text not null default 'member' check (registration_type in ('guest','member')),
  add column status text not null default 'registered' check (status in ('registered','confirmed','cancelled','removed','attended','no_show')),
  add column full_name text check (full_name is null or char_length(full_name) between 2 and 120),
  add column email text check (email is null or char_length(email) <= 254),
  add column email_normalized text check (email_normalized is null or char_length(email_normalized) <= 254),
  add column phone text check (phone is null or char_length(phone) <= 20),
  add column city text check (city is null or char_length(city) <= 80),
  add column details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8000),
  add column consent boolean not null default false,
  add column consent_at timestamptz,
  add column token_hash text,
  add column email_sent_count int not null default 0,
  add column email_last_sent_at timestamptz,
  add column status_note text check (status_note is null or char_length(status_note) <= 300),
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references public.profiles(id) on delete set null,
  add column updated_at timestamptz not null default now();
alter table public.event_registrations add primary key (id);
alter table public.event_registrations alter column user_id drop not null;

create function public._new_event_ref() returns text language plpgsql volatile set search_path = public as $$
declare alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
        idx int[] := array[0,1,2,3,4,5,7,9,10,11]; r text := ''; i int;
begin
  -- skips bytes 6 and 8 of the UUID (they carry fixed version bits); every other byte is random
  for i in 1..10 loop r := r || substr(alphabet, (get_byte(b, idx[i]) % 32) + 1, 1); end loop;
  return 'DR-' || substr(r, 1, 5) || '-' || substr(r, 6, 5);
end $$;
create function public._new_token() returns text language sql volatile as $$ select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') $$;
create function public._sha(t text) returns text language sql immutable as $$ select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

-- existing member registrations: keep them, give them a reference and the member's details
update public.event_registrations r
   set reference = public._new_event_ref(), registration_type = 'member', status = 'registered', consent = true, consent_at = r.registered_at,
       full_name = case when char_length(coalesce(p.full_name, '')) between 2 and 120 then p.full_name else 'Member' end, email = u.email, email_normalized = lower(btrim(u.email))
  from public.profiles p left join auth.users u on u.id = p.id
 where p.id = r.user_id;
alter table public.event_registrations alter column reference set not null;
alter table public.event_registrations add constraint er_kind_ok check (
  (registration_type = 'member' and user_id is not null) or
  (registration_type = 'guest' and user_id is null and full_name is not null and email_normalized is not null and consent));
create unique index er_reference_key on public.event_registrations (reference);
create unique index er_event_user_key on public.event_registrations (event_id, user_id) where user_id is not null;
create unique index er_event_email_key on public.event_registrations (event_id, email_normalized) where email_normalized is not null;
create index er_event_status_idx on public.event_registrations (event_id, status, registered_at desc);
create index er_event_type_idx on public.event_registrations (event_id, registration_type);
create trigger er_updated before update on public.event_registrations for each row execute function public.set_updated_at();

-- A member may withdraw their own row, unless an organiser removed them (so removal cannot be undone by deleting and re-registering).
drop policy if exists er_delete on public.event_registrations;
create policy er_delete on public.event_registrations for delete to authenticated using (user_id = auth.uid() and status <> 'removed');
-- Nobody writes to the table directly; every change goes through the functions below. Reads never include the token hash.
revoke select, insert, update, delete on public.event_registrations from authenticated;
grant delete on public.event_registrations to authenticated;
grant select (id, event_id, user_id, registered_at, reference, registration_type, status, full_name, email, phone, city, details, consent, consent_at,
              status_note, status_changed_at, updated_at) on public.event_registrations to authenticated;

-- ---------- 3. anonymous questions (deliberately NOT linked to a registration) ----------
create table public.event_questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 3 and 1000),
  created_on date not null default current_date,   -- a date only: no time of day, so it cannot be matched to a registration
  status text not null default 'new' check (status in ('new','selected','answered','hidden'))
);
create index event_questions_event_idx on public.event_questions (event_id, status);
alter table public.event_questions enable row level security;
create policy eq_manage_select on public.event_questions for select to authenticated using (exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)));
create policy eq_manage_update on public.event_questions for update to authenticated
  using (exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)))
  with check (exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)));
grant select on public.event_questions to authenticated;
grant update (status) on public.event_questions to authenticated;

-- ---------- 4. abuse protection ----------
create table public.event_rate_limits (bucket text not null, at timestamptz not null default now());
create index event_rate_limits_idx on public.event_rate_limits (bucket, at desc);
alter table public.event_rate_limits enable row level security;   -- no policies: reached only by the functions below

create function public._rate_hit(p_bucket text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if random() < 0.02 then delete from public.event_rate_limits where at < now() - interval '1 day'; end if;
  select count(*) into n from public.event_rate_limits where bucket = p_bucket and at > now() - p_window;
  insert into public.event_rate_limits(bucket) values (p_bucket);   -- refused attempts count too
  return n < p_max;
end $$;

-- the caller's address as seen by Supabase's gateway (null outside the API, e.g. in tests)
create function public._client_ip() returns text language plpgsql stable set search_path = public as $$
declare h text := nullif(current_setting('request.headers', true), ''); j json;
begin
  if h is null then return null; end if;
  j := h::json;
  return nullif(btrim(split_part(coalesce(j ->> 'cf-connecting-ip', j ->> 'x-real-ip', j ->> 'x-forwarded-for', ''), ',', 1)), '');
exception when others then return null;
end $$;

-- ---------- 5. validation helpers (raise 'field|message' with errcode EV001; the registration function turns that into a result) ----------
create function public._ev_clean(p jsonb, k text, label text, minlen int, maxlen int, multiline boolean) returns text
language plpgsql immutable set search_path = public as $$
declare v text := btrim(coalesce(p ->> k, ''));
begin
  if multiline then v := btrim(replace(replace(v, E'\r', ''), E'\t', ' '));
  else v := btrim(regexp_replace(v, '\s+', ' ', 'g')); end if;
  if char_length(v) = 0 then
    if minlen > 0 then raise exception '%|%', k, label || ' is required.' using errcode = 'EV001'; end if;
    return null;
  end if;
  if replace(v, E'\n', '') ~ '[[:cntrl:]]' then raise exception '%|%', k, label || ' contains characters that are not allowed.' using errcode = 'EV001'; end if;
  if char_length(v) < minlen then raise exception '%|%', k, label || ' is too short.' using errcode = 'EV001'; end if;
  if char_length(v) > maxlen then raise exception '%|%', k, label || ' must be at most ' || maxlen || ' characters.' using errcode = 'EV001'; end if;
  return v;
end $$;

create function public._ev_choice(p jsonb, k text, label text, allowed text[], required boolean) returns text
language plpgsql immutable set search_path = public as $$
declare v text := btrim(coalesce(p ->> k, ''));
begin
  if v = '' then
    if required then raise exception '%|%', k, label || ' is required.' using errcode = 'EV001'; end if;
    return null;
  end if;
  if not (v = any (allowed)) then raise exception '%|%', k, 'Please choose one of the options for ' || lower(label) || '.' using errcode = 'EV001'; end if;
  return v;
end $$;

create function public._ev_multi(p jsonb, k text, label text, allowed text[], minn int) returns jsonb
language plpgsql immutable set search_path = public as $$
declare picked text[] := '{}'; clean text[];
begin
  if jsonb_typeof(p -> k) = 'array' then select coalesce(array_agg(e), '{}') into picked from jsonb_array_elements_text(p -> k) as e; end if;
  select coalesce(array_agg(a order by array_position(allowed, a)), '{}') into clean from (select distinct a from unnest(allowed) as a where a = any (picked)) s;
  if cardinality(clean) <> (select count(distinct e) from unnest(picked) as e) then raise exception '%|%', k, 'Please choose from the options shown.' using errcode = 'EV001'; end if;
  if cardinality(clean) < minn then raise exception '%|%', k, 'Choose at least ' || minn || ' option' || case when minn = 1 then '' else 's' end || ' for ' || lower(label) || '.' using errcode = 'EV001'; end if;
  return to_jsonb(clean);
end $$;

-- ---------- 6. event state, public JSON and eligibility ----------
create function public._event_is_past(ev public.events) returns boolean language sql stable as $$
  select coalesce(ev.ends_at, ev.starts_at + case when ev.start_time_tbd then interval '1 day' else interval '3 hours' end) < now()
$$;

create function public._event_reg_state(ev public.events) returns text
language plpgsql stable security definer set search_path = public as $$
declare taken int;
begin
  if not ev.is_published then return 'unavailable'; end if;
  if public._event_is_past(ev) then return 'ended'; end if;
  if not ev.registration_open then return 'closed'; end if;
  if ev.registration_deadline is not null and now() > ev.registration_deadline then return 'deadline_passed'; end if;
  if ev.capacity is not null then
    select count(*) into taken from public.event_registrations where event_id = ev.id and status in ('registered','confirmed','attended');
    if taken >= ev.capacity then return 'full'; end if;
  end if;
  return 'open';
end $$;

create function public._event_public_json(ev public.events) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare taken int;
begin
  select count(*) into taken from public.event_registrations where event_id = ev.id and status in ('registered','confirmed','attended');
  return jsonb_build_object(
    'id', ev.id, 'slug', ev.slug, 'title', ev.title, 'description', ev.description, 'event_type', ev.event_type,
    'starts_at', ev.starts_at, 'ends_at', ev.ends_at, 'start_time_tbd', ev.start_time_tbd, 'timezone', ev.timezone, 'location', ev.location,
    'capacity', ev.capacity, 'spots_left', case when ev.capacity is null then null else greatest(ev.capacity - taken, 0) end,
    'registration_mode', ev.registration_mode, 'registration_state', public._event_reg_state(ev), 'registration_deadline', ev.registration_deadline,
    'guest_registration', (ev.is_public and ev.registration_mode in ('guest','both')),
    'member_registration', ev.registration_mode in ('member','both','restricted'),
    'form_key', ev.form_key, 'details', ev.public_details);
end $$;

create function public._member_can_register(ev public.events) returns boolean
language sql stable security definer set search_path = public as $$
  select ev.is_published and public.current_role_name() is not null and case
    when ev.registration_mode = 'guest' then false
    when ev.registration_mode = 'restricted' then (public.can_manage_content(ev.programme_id) or (ev.programme_id is not null and public.is_programme_member(ev.programme_id)))
    else (ev.is_public or public.can_view_event(ev.id)) end
$$;

create function public._can_manage_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events ev where ev.id = p_event and public.can_manage_content(ev.programme_id))
$$;

-- what a participant sees about their registration (never other people's data)
create function public._registration_json(r public.event_registrations, ev public.events) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare acc public.event_access; join_json jsonb := jsonb_build_object('released', false);
begin
  select * into acc from public.event_access where event_id = ev.id;
  if acc.event_id is not null and r.status in ('registered','confirmed','attended')
     and (acc.released or (acc.release_at is not null and now() >= acc.release_at)) then
    join_json := jsonb_build_object('released', true, 'join_url', acc.join_url, 'instructions', acc.instructions);
  end if;
  return jsonb_build_object('ok', true,
    'registration', jsonb_build_object('reference', r.reference, 'status', r.status, 'registration_type', r.registration_type,
      'first_name', split_part(coalesce(r.full_name, ''), ' ', 1), 'registered_at', r.registered_at,
      'email_hint', case when r.email is null then null else left(split_part(r.email, '@', 1), 2) || '***@' || split_part(r.email, '@', 2) end),
    'event', public._event_public_json(ev), 'joining', join_json);
end $$;

-- ---------- 7. the one registration routine (guests and members) ----------
create function public._event_register(p_event uuid, p_user uuid, p jsonb, p_type text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ev public.events; ip text; st text; existing public.event_registrations;
  v_name text; v_email text; v_em text; v_phone text; v_city text; v_details jsonb := '{}'::jsonb; v_anon text;
  ref text; tok text; rid uuid;
begin
  if coalesce(p ->> 'website', '') <> '' then   -- honeypot field that real people never see
    return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'We could not process this request. Please try again.');
  end if;
  ip := public._client_ip();
  if (ip is not null and not public._rate_hit('reg:ip:' || public._sha(ip), 20, interval '10 minutes'))
     or not public._rate_hit('reg:ev:' || p_event::text, 300, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Too many attempts. Please wait a few minutes and try again.');
  end if;

  select * into ev from public.events where id = p_event for update;   -- serialises registrations so capacity cannot be overshot
  if ev.id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'This event could not be found.'); end if;
  if p_type = 'guest' then
    if not (ev.is_public and ev.is_published and ev.registration_mode in ('guest','both')) then
      return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'Guest registration is not open for this event.');
    end if;
  elsif not public._member_can_register(ev) then
    return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'You do not have access to register for this event.');
  end if;
  st := public._event_reg_state(ev);
  if st in ('unavailable','ended','closed','deadline_passed') then
    return jsonb_build_object('ok', false, 'code', st, 'message', case st
      when 'ended' then 'This event has already taken place.' when 'closed' then 'Registration for this event is closed.'
      when 'deadline_passed' then 'The registration deadline has passed.' else 'This event is not open for registration.' end);
  end if;

  if p_type = 'member' then   -- a member registers with their own account details
    select email into v_email from auth.users where id = p_user;
    p := p || jsonb_build_object('email', coalesce(v_email, ''), 'full_name',
           coalesce(nullif(btrim(coalesce(p ->> 'full_name', '')), ''), (select full_name from public.profiles where id = p_user), ''));
  end if;

  begin
    v_name := public._ev_clean(p, 'full_name', 'Your name', 2, 120, false);
    v_email := lower(public._ev_clean(p, 'email', 'Your email address', 5, 254, false));
    if p_type = 'guest' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'email|Enter a valid email address.' using errcode = 'EV001'; end if;   -- members: Supabase Auth already validated it
    v_em := v_email;
    v_phone := public._ev_clean(p, 'phone', 'Your contact number', 0, 20, false);
    if v_phone is not null and v_phone !~ '^[0-9+()\s-]{7,20}$' then raise exception 'phone|Enter a valid contact number, or leave it empty.' using errcode = 'EV001'; end if;
    v_city := public._ev_clean(p, 'city', 'Your city', case when ev.form_key = 'student_guidance' then 2 else 0 end, 80, false);
    if ev.form_key = 'student_guidance' then
      v_details := jsonb_strip_nulls(jsonb_build_object(
        'institution', public._ev_clean(p, 'institution', 'Your school or college', 2, 160, false),
        'education_level', public._ev_choice(p, 'education_level', 'Education level', array['Matric','Intermediate Part I','Intermediate Part II','A-Level','Other'], true),
        'academic_year', public._ev_clean(p, 'academic_year', 'Academic year', 0, 40, false),
        'study_group', public._ev_choice(p, 'study_group', 'Study group', array['Pre-Medical','Pre-Engineering','ICS','General Science','Arts/Humanities','Other'], false),
        'interests', public._ev_multi(p, 'interests', 'what interests you', array['LUMS NOP SCS','Undergraduate admissions','Scholarships and financial assistance','Personal statements','Extracurricular profiles','University selection','Other'], 1),
        'considering_nop', public._ev_choice(p, 'considering_nop', 'This question', array['Yes','Not sure yet','I want to learn more'], true),
        'university_interests', public._ev_clean(p, 'university_interests', 'Universities or programmes', 0, 300, false),
        'questions_for_speakers', public._ev_clean(p, 'questions_for_speakers', 'Your questions', 0, 1000, true)));
      v_anon := public._ev_clean(p, 'anonymous_question', 'Your anonymous question', 0, 1000, true);
    end if;
    if not coalesce(p -> 'consent' = 'true'::jsonb, false) then raise exception 'consent|Please confirm that you agree to register.' using errcode = 'EV001'; end if;
  exception when sqlstate 'EV001' then
    return jsonb_build_object('ok', false, 'code', 'validation', 'field', split_part(sqlerrm, '|', 1), 'message', substr(sqlerrm, strpos(sqlerrm, '|') + 1));
  end;

  select * into existing from public.event_registrations er
   where er.event_id = p_event and ((p_user is not null and er.user_id = p_user) or er.email_normalized = v_em)
   order by (er.user_id = p_user) desc nulls last limit 1;
  if existing.id is not null then
    if existing.status in ('registered','confirmed','attended','no_show') then
      return jsonb_build_object('ok', false, 'code', 'duplicate', 'message',
        'This email address is already registered for this event. If that was you, use “Find my registration” with your reference.');
    elsif existing.status = 'removed' then
      return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'This registration was closed by the organisers. Please contact them if you think this is a mistake.');
    end if;   -- 'cancelled' falls through and is re-opened below
  end if;
  if st = 'full' then return jsonb_build_object('ok', false, 'code', 'full', 'message', 'This event is full.'); end if;

  tok := public._new_token();
  begin
    if existing.id is not null then
      update public.event_registrations
         set status = 'registered', registration_type = p_type, user_id = p_user, full_name = v_name, email = v_email, email_normalized = v_em, phone = v_phone,
             city = v_city, details = v_details, consent = true, consent_at = now(), token_hash = public._sha(tok), registered_at = now(),
             status_changed_at = now(), status_changed_by = null, status_note = null
       where id = existing.id returning id, reference into rid, ref;
    else
      ref := public._new_event_ref();
      insert into public.event_registrations(event_id, user_id, registration_type, reference, full_name, email, email_normalized, phone, city, details, consent, consent_at, token_hash)
      values (p_event, p_user, p_type, ref, v_name, v_email, v_em, v_phone, v_city, v_details, true, now(), public._sha(tok)) returning id into rid;
    end if;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate', 'message', 'This email address is already registered for this event.');
  end;
  if v_anon is not null then insert into public.event_questions(event_id, question) values (p_event, v_anon); end if;

  return jsonb_build_object('ok', true, 'reference', ref, 'access_token', tok, 'status', 'registered', 'registration_type', p_type,
    'first_name', split_part(v_name, ' ', 1), 'event', public._event_public_json(ev));
end $$;

-- ---------- 8. public functions ----------
create function public.public_events() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.s), '[]'::jsonb)
    from (select public._event_public_json(e) as j, e.starts_at as s from public.events e
           where e.is_public and e.is_published and e.slug is not null and e.starts_at > now() - interval '45 days'
           order by e.starts_at limit 60) x
$$;

create function public.public_event(p_slug text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare ev public.events;
begin
  select * into ev from public.events where slug = lower(btrim(coalesce(p_slug, ''))) and is_public and is_published;
  if ev.id is null then return null; end if;
  return public._event_public_json(ev);
end $$;

create function public.register_guest_for_event(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare ev_id uuid;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'We could not process this request. Please try again.'); end if;
  select id into ev_id from public.events where slug = lower(btrim(coalesce(p ->> 'event_slug', ''))) and is_public and is_published;
  if ev_id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'This event could not be found.'); end if;
  return public._event_register(ev_id, null, p, 'guest');
end $$;

create function public.register_member_for_event(p_event uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'Please sign in to register as a member.'); end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'code', 'invalid', 'message', 'We could not process this request. Please try again.'); end if;
  return public._event_register(p_event, auth.uid(), p, 'member');
end $$;

-- the original one-click member registration keeps working for events that need no extra questions
create or replace function public.register_for_event(e uuid) returns void language plpgsql security definer set search_path = public as $$
declare r jsonb; fk text;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select form_key into fk from public.events where id = e;
  if fk is not null and fk <> 'basic' then raise exception 'Please register from the event page: it asks a few more questions.'; end if;
  r := public._event_register(e, auth.uid(), jsonb_build_object('consent', true), 'member');
  if not coalesce((r ->> 'ok')::boolean, false) and r ->> 'code' <> 'duplicate' then raise exception '%', r ->> 'message'; end if;
end $$;

create or replace function public.event_registration_count(e uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when public.can_view_event(e) then (select count(*)::int from public.event_registrations where event_id = e and status in ('registered','confirmed','attended')) end
$$;

-- confirmation page: reference + secret token
create function public.get_event_registration(p_reference text, p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; ev public.events; ip text; ref text := upper(btrim(coalesce(p_reference, '')));
begin
  ip := public._client_ip();
  if (ip is not null and not public._rate_hit('get:ip:' || public._sha(ip), 60, interval '10 minutes')) or not public._rate_hit('get:ref:' || ref, 30, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Too many attempts. Please wait a few minutes and try again.');
  end if;
  select * into r from public.event_registrations where reference = ref and token_hash = public._sha(p_token) and coalesce(p_token, '') <> '';
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'We could not open this registration. The link may be incomplete or out of date.'); end if;
  select * into ev from public.events where id = r.event_id;
  return public._registration_json(r, ev);
end $$;

create function public.get_my_event_registration(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.event_registrations; ev public.events;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into r from public.event_registrations where event_id = p_event and user_id = auth.uid();
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into ev from public.events where id = p_event;
  return public._registration_json(r, ev);
end $$;

-- "I lost my link": reference + the e-mail used. Issues a fresh secret token (older links stop working).
create function public.find_event_registration(p_slug text, p_reference text, p_email text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; ip text; tok text; ref text := upper(btrim(coalesce(p_reference, '')));
begin
  ip := public._client_ip();
  if (ip is not null and not public._rate_hit('find:ip:' || public._sha(ip), 15, interval '10 minutes')) or not public._rate_hit('find:ref:' || ref, 6, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Too many attempts. Please wait a while and try again.');
  end if;
  select er.* into r from public.event_registrations er join public.events e on e.id = er.event_id
   where e.slug = lower(btrim(coalesce(p_slug, ''))) and er.reference = ref and er.email_normalized = lower(btrim(coalesce(p_email, ''))) and er.registration_type = 'guest';
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'No registration matches that reference and email address.'); end if;
  tok := public._new_token();
  update public.event_registrations set token_hash = public._sha(tok) where id = r.id;
  return jsonb_build_object('ok', true, 'reference', r.reference, 'access_token', tok);
end $$;

create function public.cancel_event_registration(p_reference text, p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; ref text := upper(btrim(coalesce(p_reference, '')));
begin
  if not public._rate_hit('cancel:ref:' || ref, 10, interval '1 hour') then return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Too many attempts. Please wait a while and try again.'); end if;
  select * into r from public.event_registrations where reference = ref and token_hash = public._sha(p_token) and coalesce(p_token, '') <> '';
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'We could not find that registration.'); end if;
  if r.status not in ('registered','confirmed') then return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'This registration can no longer be cancelled here.'); end if;
  update public.event_registrations set status = 'cancelled', status_changed_at = now(), status_changed_by = null where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

create function public.cancel_my_event_registration(p_event uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations;
begin
  select * into r from public.event_registrations where event_id = p_event and user_id = auth.uid();
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'You are not registered for this event.'); end if;
  if r.status not in ('registered','confirmed') then return jsonb_build_object('ok', false, 'code', 'not_allowed', 'message', 'This registration can no longer be cancelled here.'); end if;
  update public.event_registrations set status = 'cancelled', status_changed_at = now(), status_changed_by = auth.uid() where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- used by the optional confirmation-email function: hands the address back only to someone holding the secret token, at most 3 times
create function public.claim_event_confirmation_email(p_reference text, p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; ev public.events; ref text := upper(btrim(coalesce(p_reference, '')));
begin
  if not public._rate_hit('mail:ref:' || ref, 12, interval '1 hour') then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;
  select * into r from public.event_registrations where reference = ref and token_hash = public._sha(p_token) and coalesce(p_token, '') <> '';
  if r.id is null or r.email is null or r.status not in ('registered','confirmed') then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if r.email_sent_count >= 3 or (r.email_last_sent_at is not null and r.email_last_sent_at > now() - interval '1 minute') then
    return jsonb_build_object('ok', false, 'code', 'already_sent');
  end if;
  update public.event_registrations set email_sent_count = email_sent_count + 1, email_last_sent_at = now() where id = r.id;
  select * into ev from public.events where id = r.event_id;
  return jsonb_build_object('ok', true, 'to', r.email, 'first_name', split_part(coalesce(r.full_name, ''), ' ', 1), 'reference', r.reference, 'event', public._event_public_json(ev));
end $$;

-- ---------- 9. organiser functions ----------
create function public._like_escape(s text) returns text language sql immutable as $$ select replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_') $$;

create function public.admin_event_registrations(p_event uuid, p_search text default null, p_type text default null, p_status text default null,
                                                 p_limit int default 500, p_offset int default 0, p_export boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s text := nullif(btrim(coalesce(p_search, '')), ''); pat text; total int; rows jsonb; lim int := least(greatest(coalesce(p_limit, 500), 1), 10000);
begin
  if not public._can_manage_event(p_event) then raise exception 'You do not have permission to view these registrations.' using errcode = '42501'; end if;
  pat := case when s is null then null else '%' || public._like_escape(s) || '%' end;
  select count(*) into total from public.event_registrations r
   where r.event_id = p_event and (p_type is null or r.registration_type = p_type) and (p_status is null or r.status = p_status)
     and (pat is null or r.full_name ilike pat or r.email ilike pat or r.city ilike pat or r.reference ilike pat or r.details::text ilike pat);
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'reference', x.reference, 'registration_type', x.registration_type, 'status', x.status, 'full_name', x.full_name,
           'email', x.email, 'phone', x.phone, 'city', x.city, 'details', x.details, 'registered_at', x.registered_at, 'status_note', x.status_note) order by x.registered_at desc), '[]'::jsonb)
    into rows
    from (select r.* from public.event_registrations r
           where r.event_id = p_event and (p_type is null or r.registration_type = p_type) and (p_status is null or r.status = p_status)
             and (pat is null or r.full_name ilike pat or r.email ilike pat or r.city ilike pat or r.reference ilike pat or r.details::text ilike pat)
           order by r.registered_at desc limit lim offset greatest(coalesce(p_offset, 0), 0)) x;
  if p_export then perform public._admin_log('event.registrations_exported', p_event::text, jsonb_build_object('rows', total, 'type', p_type, 'status', p_status)); end if;
  return jsonb_build_object('total', total, 'rows', rows);
end $$;

create function public.admin_event_stats(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare ev public.events; active int; res jsonb;
begin
  if not public._can_manage_event(p_event) then raise exception 'You do not have permission to view these registrations.' using errcode = '42501'; end if;
  select * into ev from public.events where id = p_event;
  select count(*) into active from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended');
  res := jsonb_build_object(
    'active', active, 'capacity', ev.capacity, 'spots_left', case when ev.capacity is null then null else greatest(ev.capacity - active, 0) end,
    'guests', (select count(*) from public.event_registrations where event_id = p_event and registration_type = 'guest' and status in ('registered','confirmed','attended')),
    'members', (select count(*) from public.event_registrations where event_id = p_event and registration_type = 'member' and status in ('registered','confirmed','attended')),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.event_registrations where event_id = p_event group by status) s), '{}'::jsonb),
    'nop_interested', (select count(*) from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended') and details ->> 'considering_nop' in ('Yes','I want to learn more')),
    'named_questions', (select count(*) from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended') and coalesce(details ->> 'questions_for_speakers', '') <> ''),
    'anonymous_questions', (select count(*) from public.event_questions where event_id = p_event and status <> 'hidden'),
    'by_education_level', coalesce((select jsonb_agg(jsonb_build_object('label', k, 'count', n) order by n desc, k) from (select details ->> 'education_level' k, count(*) n from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended') and details ? 'education_level' group by 1) s), '[]'::jsonb),
    'by_institution', coalesce((select jsonb_agg(jsonb_build_object('label', k, 'count', n) order by n desc, k) from (select details ->> 'institution' k, count(*) n from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended') and details ? 'institution' group by 1 order by 2 desc, 1 limit 20) s), '[]'::jsonb),
    'by_city', coalesce((select jsonb_agg(jsonb_build_object('label', k, 'count', n) order by n desc, k) from (select city k, count(*) n from public.event_registrations where event_id = p_event and status in ('registered','confirmed','attended') and city is not null group by 1 order by 2 desc, 1 limit 20) s), '[]'::jsonb));
  return res;
end $$;

create function public.admin_set_registration_status(p_id uuid, p_status text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare r public.event_registrations; ev public.events; taken int;
begin
  if p_status not in ('registered','confirmed','cancelled','removed','attended','no_show') then raise exception 'Unknown status.'; end if;
  select * into r from public.event_registrations where id = p_id for update;
  if r.id is null then raise exception 'Registration not found.'; end if;
  if not public._can_manage_event(r.event_id) then raise exception 'You do not have permission to change this registration.' using errcode = '42501'; end if;
  if p_status in ('registered','confirmed','attended') and r.status in ('cancelled','removed') then
    select * into ev from public.events where id = r.event_id for update;
    if ev.capacity is not null then
      select count(*) into taken from public.event_registrations where event_id = r.event_id and status in ('registered','confirmed','attended');
      if taken >= ev.capacity then raise exception 'The event is full. Raise the capacity first.'; end if;
    end if;
  end if;
  update public.event_registrations set status = p_status, status_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300), status_changed_at = now(), status_changed_by = auth.uid() where id = p_id;
  perform public._admin_log('event.registration_status', p_id::text, jsonb_build_object('event', r.event_id, 'from', r.status, 'to', p_status));
end $$;

create function public.admin_delete_event_registration(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.event_registrations;
begin
  select * into r from public.event_registrations where id = p_id;
  if r.id is null then raise exception 'Registration not found.'; end if;
  if not public._can_manage_event(r.event_id) then raise exception 'You do not have permission to delete this registration.' using errcode = '42501'; end if;
  delete from public.event_registrations where id = p_id;
  perform public._admin_log('event.registration_deleted', p_id::text, jsonb_build_object('event', r.event_id, 'type', r.registration_type));
end $$;

-- questions: named ones show who asked (the person chose to attach their name); anonymous ones carry no identity at all
create function public.admin_event_questions(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public._can_manage_event(p_event) then raise exception 'You do not have permission to view these questions.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'named', coalesce((select jsonb_agg(jsonb_build_object('name', r.full_name, 'reference', r.reference, 'question', r.details ->> 'questions_for_speakers') order by r.registered_at)
                         from public.event_registrations r where r.event_id = p_event and r.status in ('registered','confirmed','attended') and coalesce(r.details ->> 'questions_for_speakers', '') <> ''), '[]'::jsonb),
    'anonymous', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'status', q.status, 'on', q.created_on) order by q.id)
                             from public.event_questions q where q.event_id = p_event), '[]'::jsonb));
end $$;

create function public.admin_set_question_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare ev uuid;
begin
  if p_status not in ('new','selected','answered','hidden') then raise exception 'Unknown status.'; end if;
  select event_id into ev from public.event_questions where id = p_id;
  if ev is null then raise exception 'Question not found.'; end if;
  if not public._can_manage_event(ev) then raise exception 'You do not have permission to change this question.' using errcode = '42501'; end if;
  update public.event_questions set status = p_status where id = p_id;
end $$;

-- ---------- 10. privileges ----------
revoke execute on function public._new_event_ref(), public._new_token(), public._sha(text), public._rate_hit(text, int, interval), public._client_ip(),
  public._ev_clean(jsonb, text, text, int, int, boolean), public._ev_choice(jsonb, text, text, text[], boolean), public._ev_multi(jsonb, text, text, text[], int),
  public._event_is_past(public.events), public._event_reg_state(public.events), public._event_public_json(public.events), public._member_can_register(public.events),
  public._can_manage_event(uuid), public._registration_json(public.event_registrations, public.events), public._like_escape(text),
  public._event_register(uuid, uuid, jsonb, text) from public, anon, authenticated;

revoke execute on function public.public_events(), public.public_event(text), public.register_guest_for_event(jsonb), public.get_event_registration(text, text),
  public.find_event_registration(text, text, text), public.cancel_event_registration(text, text), public.claim_event_confirmation_email(text, text) from public;
grant execute on function public.public_events(), public.public_event(text), public.register_guest_for_event(jsonb), public.get_event_registration(text, text),
  public.find_event_registration(text, text, text), public.cancel_event_registration(text, text), public.claim_event_confirmation_email(text, text) to anon, authenticated;

revoke execute on function public.register_member_for_event(uuid, jsonb), public.get_my_event_registration(uuid), public.cancel_my_event_registration(uuid),
  public.admin_event_registrations(uuid, text, text, text, int, int, boolean), public.admin_event_stats(uuid), public.admin_set_registration_status(uuid, text, text),
  public.admin_delete_event_registration(uuid), public.admin_event_questions(uuid), public.admin_set_question_status(uuid, text) from public, anon;
grant execute on function public.register_member_for_event(uuid, jsonb), public.get_my_event_registration(uuid), public.cancel_my_event_registration(uuid),
  public.admin_event_registrations(uuid, text, text, text, int, int, boolean), public.admin_event_stats(uuid), public.admin_set_registration_status(uuid, text, text),
  public.admin_delete_event_registration(uuid), public.admin_event_questions(uuid), public.admin_set_question_status(uuid, text) to authenticated;

select public._dbw_grant_all();
