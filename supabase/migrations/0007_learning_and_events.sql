-- 0007: Learning Hub (resources + per-student progress) and Events (with capacity-checked registration).
-- Content is either open to every signed-in member (programme_id is null, admin-managed) or scoped to a programme.

-- ---------- helpers ----------
create or replace function public.can_manage_content(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p is not null and public.is_programme_manager(p))
$$;

-- ---------- Learning resources ----------
create type public.resource_kind as enum ('article','video','document','course','tool');

create table public.learning_resources (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid references public.programmes(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text,
  kind public.resource_kind not null default 'article',
  url text not null check (url ~* '^https://'),
  is_published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger lr_updated before update on public.learning_resources for each row execute function public.set_updated_at();
create index lr_programme_idx on public.learning_resources(programme_id);

create table public.learning_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  resource_id uuid not null references public.learning_resources(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, resource_id)
);
create index lp_user_idx on public.learning_progress(user_id, completed_at desc);

-- ---------- Events ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid references public.programmes(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text,
  location text,
  event_url text check (event_url is null or event_url ~* '^https://'),
  starts_at timestamptz not null,
  ends_at timestamptz,
  capacity int check (capacity is null or capacity > 0),
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create trigger ev_updated before update on public.events for each row execute function public.set_updated_at();
create index ev_start_idx on public.events(starts_at) where is_published;

create table public.event_registrations (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  registered_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index er_user_idx on public.event_registrations(user_id);

create or replace function public.can_view_event(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events ev where ev.id = e and (
      public.can_manage_content(ev.programme_id)
      or (ev.is_published and public.current_role_name() is not null
          and (ev.programme_id is null or public.is_programme_member(ev.programme_id)))))
$$;

-- ---------- RLS ----------
alter table public.learning_resources enable row level security;
alter table public.learning_progress enable row level security;
alter table public.events enable row level security;
alter table public.event_registrations enable row level security;

create policy lr_select on public.learning_resources for select to authenticated using (
  public.can_manage_content(programme_id)
  or (is_published and public.current_role_name() is not null and (programme_id is null or public.is_programme_member(programme_id))));
create policy lr_insert on public.learning_resources for insert to authenticated
  with check (created_by = auth.uid() and public.can_manage_content(programme_id));
create policy lr_update on public.learning_resources for update to authenticated
  using (public.can_manage_content(programme_id)) with check (public.can_manage_content(programme_id));
create policy lr_delete on public.learning_resources for delete to authenticated using (public.can_manage_content(programme_id));

-- Progress: own rows only, and only for resources the user can actually see.
create policy lp_select on public.learning_progress for select to authenticated using (user_id = auth.uid());
create policy lp_insert on public.learning_progress for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.learning_resources r where r.id = resource_id));
create policy lp_delete on public.learning_progress for delete to authenticated using (user_id = auth.uid());

create policy ev_select on public.events for select to authenticated using (public.can_view_event(id));
create policy ev_insert on public.events for insert to authenticated with check (created_by = auth.uid() and public.can_manage_content(programme_id));
create policy ev_update on public.events for update to authenticated using (public.can_manage_content(programme_id)) with check (public.can_manage_content(programme_id));
create policy ev_delete on public.events for delete to authenticated using (public.can_manage_content(programme_id));

create policy er_select on public.event_registrations for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.events ev where ev.id = event_id and public.can_manage_content(ev.programme_id)));
create policy er_delete on public.event_registrations for delete to authenticated using (user_id = auth.uid());
-- Registration goes through register_for_event() so access and capacity are checked.

-- ---------- RPCs ----------
create or replace function public.register_for_event(e uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ev public.events; taken int;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.can_view_event(e) then raise exception 'No access to this event' using errcode = '42501'; end if;
  select * into ev from public.events where id = e for update;
  if not ev.is_published then raise exception 'This event is not open for registration'; end if;
  if coalesce(ev.ends_at, ev.starts_at + interval '3 hours') < now() then raise exception 'This event has already taken place'; end if;
  if ev.capacity is not null then
    select count(*) into taken from public.event_registrations where event_id = e;
    if taken >= ev.capacity and not exists (select 1 from public.event_registrations where event_id = e and user_id = auth.uid()) then
      raise exception 'This event is full';
    end if;
  end if;
  insert into public.event_registrations(event_id, user_id) values (e, auth.uid()) on conflict do nothing;
end $$;
grant execute on function public.register_for_event(uuid) to authenticated;

-- Notify programme members when an event is published (open events stay quiet: no mass notifications).
create or replace function public.notify_event_published() returns trigger
language plpgsql security definer set search_path = public as $$
declare uids uuid[];
begin
  if new.is_published and (tg_op = 'INSERT' or not old.is_published) and new.programme_id is not null then
    select array_agg(user_id) into uids from public.programme_members where programme_id = new.programme_id;
    if uids is not null then
      perform public.notify_users(uids, 'events', 'New event: ' || new.title, to_char(new.starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI "UTC"'), '/app/events');
    end if;
  end if;
  return new;
end $$;
create trigger events_notify after insert or update of is_published on public.events for each row execute function public.notify_event_published();

-- Counts only: how many people are registered (so students can see "12 / 30" without seeing who).
create or replace function public.event_registration_count(e uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when public.can_view_event(e) then (select count(*)::int from public.event_registrations where event_id = e) end
$$;
grant execute on function public.event_registration_count(uuid) to authenticated;

-- Per-student learning summary for the dashboard (own data only).
create or replace function public.my_learning_summary() returns table(available bigint, completed bigint)
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.learning_resources r where r.is_published and (r.programme_id is null or public.is_programme_member(r.programme_id))),
         (select count(*) from public.learning_progress p join public.learning_resources r on r.id = p.resource_id
           where p.user_id = auth.uid() and r.is_published and (r.programme_id is null or public.is_programme_member(r.programme_id)))
$$;
grant execute on function public.my_learning_summary() to authenticated;

grant select, insert, update, delete on public.learning_resources, public.learning_progress, public.events, public.event_registrations to authenticated;
revoke execute on function public.notify_event_published() from public, anon, authenticated;

-- ---------- Function lockdown (repeat of 0006; required after adding functions, see note there) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.notify_users(uuid[], public.notification_category, text, text, text) from authenticated;
revoke execute on function public.send_session_reminders() from authenticated;
revoke execute on function public.notify_event_published() from authenticated;
grant execute on function public.is_admin() to anon;
