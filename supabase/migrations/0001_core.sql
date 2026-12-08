-- DAIRA core: profiles, roles, programmes, opportunities, notifications, preferences, activity log.
-- Role and status are only ever changed by administrators (enforced by trigger, not by the client).

create extension if not exists pgcrypto;

create type public.app_role as enum ('student','mentor','volunteer','coordinator','admin');
create type public.account_status as enum ('active','suspended','pending');

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  avatar_url text,
  role public.app_role not null default 'student',
  status public.account_status not null default 'active',
  country text,
  education_level text,
  institution text,
  academic_interests text[] not null default '{}',
  areas_of_interest text[] not null default '{}',
  opportunity_preferences text[] not null default '{}',
  preferred_language text not null default 'en',
  is_minor boolean not null default false,
  messaging_restricted boolean not null default false,
  show_online_status boolean not null default true,
  mentor_approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create index profiles_role_idx on public.profiles(role);

-- Security-definer helpers (bypass RLS to avoid recursive policy evaluation).
create or replace function public.current_role_name() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and status = 'active'
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid() and status = 'active'), false)
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','coordinator') from public.profiles where id = auth.uid() and status = 'active'), false)
$$;

-- New users always start as active students. Role metadata sent by the client is ignored.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, country, education_level, institution, academic_interests,
                               areas_of_interest, opportunity_preferences, preferred_language)
  values (new.id,
          left(coalesce(new.raw_user_meta_data->>'full_name',''), 120),
          left(new.raw_user_meta_data->>'country', 80),
          left(new.raw_user_meta_data->>'education_level', 80),
          left(new.raw_user_meta_data->>'institution', 160),
          coalesce(array(select jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'academic_interests','[]'::jsonb))), '{}'),
          coalesce(array(select jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'areas_of_interest','[]'::jsonb))), '{}'),
          coalesce(array(select jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'opportunity_preferences','[]'::jsonb))), '{}'),
          coalesce(nullif(left(new.raw_user_meta_data->>'preferred_language', 10), ''), 'en'));
  insert into public.notification_preferences(user_id) values (new.id) on conflict do nothing;
  insert into public.dashboard_preferences(user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- Block self-service changes to privileged columns.
create or replace function public.guard_profile_privileged() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    new.role := old.role;
    new.status := old.status;
    new.messaging_restricted := old.messaging_restricted;
    new.mentor_approved := old.mentor_approved;
    new.is_minor := old.is_minor;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_privileged();

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  opportunities boolean not null default true,
  applications boolean not null default true,
  programmes boolean not null default true,
  live_classes boolean not null default true,
  mentorship boolean not null default true,
  community boolean not null default true,
  events boolean not null default true,
  administration boolean not null default true,
  email_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger np_updated before update on public.notification_preferences for each row execute function public.set_updated_at();

create table public.dashboard_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'light' check (theme in ('light','dark','system')),
  widget_order text[] not null default '{}',
  hidden_widgets text[] not null default '{}',
  sidebar_collapsed boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger dp_updated before update on public.dashboard_preferences for each row execute function public.set_updated_at();

create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger programmes_updated before update on public.programmes for each row execute function public.set_updated_at();

create type public.enrolment_role as enum ('participant','moderator','instructor','coordinator');
create table public.programme_members (
  programme_id uuid not null references public.programmes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role public.enrolment_role not null default 'participant',
  cohort text,
  joined_at timestamptz not null default now(),
  primary key (programme_id, user_id)
);
create index programme_members_user_idx on public.programme_members(user_id);

create or replace function public.is_programme_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.programme_members where programme_id = p and user_id = auth.uid())
$$;
create or replace function public.is_programme_manager(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.programme_members m join public.profiles pr on pr.id = m.user_id
    where m.programme_id = p and m.user_id = auth.uid() and m.member_role in ('coordinator','instructor') and pr.role = 'coordinator' and pr.status = 'active')
$$;

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'scholarship' check (kind in ('scholarship','fellowship','internship','competition','programme','other')),
  summary text,
  url text,
  deadline date,
  is_published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger opp_updated before update on public.opportunities for each row execute function public.set_updated_at();
create index opp_deadline_idx on public.opportunities(deadline) where is_published;

create table public.saved_opportunities (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','submitted','under_review','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, opportunity_id)
);
create trigger apps_updated before update on public.applications for each row execute function public.set_updated_at();

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid references public.programmes(id) on delete cascade,
  title text not null,
  body text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create type public.notification_category as enum
  ('opportunities','applications','programmes','live_classes','mentorship','community','events','administration');
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category public.notification_category not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_unread_idx on public.notifications(user_id) where read_at is null;

-- Generic notification fan-out; respects each user's category preference.
create or replace function public.notify_users(uids uuid[], cat public.notification_category, t text, b text, l text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, category, title, body, link)
  select u, cat, t, b, l from unnest(uids) as u
  where coalesce((select case cat
      when 'opportunities' then opportunities when 'applications' then applications when 'programmes' then programmes
      when 'live_classes' then live_classes when 'mentorship' then mentorship when 'community' then community
      when 'events' then events when 'administration' then administration end
    from public.notification_preferences where user_id = u), true);
end $$;
revoke all on function public.notify_users(uuid[], public.notification_category, text, text, text) from public, anon, authenticated;

create table public.user_activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_user_idx on public.user_activity_logs(user_id, created_at desc);

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.dashboard_preferences enable row level security;
alter table public.programmes enable row level security;
alter table public.programme_members enable row level security;
alter table public.opportunities enable row level security;
alter table public.saved_opportunities enable row level security;
alter table public.applications enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.user_activity_logs enable row level security;

-- Profiles: only the owner and staff can read full rows. Peers see a narrow view (public.member_directory,
-- defined in 0003) so education, interests and the minor flag are never exposed to other members.
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());

create or replace function public.shares_programme_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.programme_members a join public.programme_members b on a.programme_id = b.programme_id
                 where a.user_id = auth.uid() and b.user_id = other)
$$;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_update on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy np_own on public.notification_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dp_own on public.dashboard_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy programmes_select on public.programmes for select to authenticated using (is_active and (public.is_programme_member(id) or public.is_staff()));
create policy programmes_admin on public.programmes for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy pm_select on public.programme_members for select to authenticated using (user_id = auth.uid() or public.is_programme_manager(programme_id));
create policy pm_manage on public.programme_members for all to authenticated using (public.is_programme_manager(programme_id)) with check (public.is_programme_manager(programme_id));

create policy opp_select on public.opportunities for select to authenticated using (is_published or public.is_staff());
create policy opp_staff on public.opportunities for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy saved_own on public.saved_opportunities for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy apps_own on public.applications for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy apps_staff_read on public.applications for select to authenticated using (public.is_staff());

create policy ann_select on public.announcements for select to authenticated using (programme_id is null or public.is_programme_member(programme_id) or public.is_staff());
create policy ann_manage on public.announcements for all to authenticated
  using (public.is_staff() or (programme_id is not null and public.is_programme_manager(programme_id)))
  with check (public.is_staff() or (programme_id is not null and public.is_programme_manager(programme_id)));

create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy activity_own_read on public.user_activity_logs for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy activity_own_insert on public.user_activity_logs for insert to authenticated with check (user_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
