-- 0008: Mentorship (applications, verification, services, availability, booking, sponsorship, reviews, goals,
-- safeguarding reports), programme applications and the volunteer portal.
--
-- Design rules enforced here, in the database:
--  * Nobody inserts or updates bookings directly: every change goes through a function that checks the rules.
--  * A mentor can never be double booked: an exclusion constraint is the final backstop even under races.
--  * Meeting links are released only to the two parties of a confirmed booking, in a time window.
--  * A mentor's verification badge, "featured" flag and credential "verified" flag can only be set by an admin.
--  * Only a participant of a COMPLETED booking can review, one review per booking; reviews are moderated.
--  * Nothing here takes money. Paid sessions are recorded as "awaiting payment" and an admin verifies the payment
--    reference by hand. There is no card processing and no automatic refund.
--  * Under-18 accounts cannot book mentors directly (supervised programme channels only).
--  * Services that look like counselling or therapy are rejected by a CHECK constraint.

create extension if not exists btree_gist;

create type public.mentor_app_status as enum ('submitted','under_review','info_required','approved','rejected','suspended','archived');
create type public.booking_status as enum ('pending','awaiting_payment','payment_verification','confirmed','cancelled','completed','no_show','refunded');
create type public.goal_status as enum ('not_started','in_progress','needs_attention','completed');
create type public.review_status as enum ('pending','published','rejected');
create type public.request_status as enum ('submitted','under_review','accepted','rejected','waitlisted','withdrawn');

-- ---------- helpers ----------
create or replace function public.is_approved_mentor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select mentor_approved and status = 'active' and not is_minor from public.profiles where id = auth.uid()), false)
$$;

-- ---------- mentor applications ----------
create table public.mentor_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.mentor_app_status not null default 'submitted',
  headline text not null check (char_length(headline) between 5 and 140),
  bio text not null check (char_length(bio) between 50 and 3000),
  expertise text[] not null default '{}',
  categories text[] not null default '{}',
  languages text[] not null default '{}',
  experience text check (char_length(experience) <= 3000),
  credentials_text text check (char_length(credentials_text) <= 2000),
  audience text check (char_length(audience) <= 500),
  formats text[] not null default '{}',
  timezone text not null default 'UTC',
  accepted_conduct boolean not null check (accepted_conduct),
  info_request text,           -- message to the applicant (visible to them)
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz
);
create unique index mentor_app_one_open on public.mentor_applications(user_id) where status in ('submitted','under_review','info_required');
create table public.mentor_application_notes (   -- internal verification notes: staff only, never shown to the applicant
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.mentor_applications(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  note text not null check (char_length(note) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- ---------- mentor profile, credentials, services, availability ----------
create table public.mentor_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  headline text not null default '',
  bio text not null default '',
  expertise text[] not null default '{}',
  categories text[] not null default '{}',
  languages text[] not null default '{}',
  formats text[] not null default '{}',
  approach text check (char_length(approach) <= 2000),
  timezone text not null default 'UTC',
  min_notice_hours int not null default 24 check (min_notice_hours between 0 and 720),
  max_days_ahead int not null default 60 check (max_days_ahead between 1 and 365),
  buffer_minutes int not null default 10 check (buffer_minutes between 0 and 120),
  cancel_hours int not null default 24 check (cancel_hours between 0 and 336),
  max_per_day int not null default 6 check (max_per_day between 1 and 20),
  is_visible boolean not null default true,
  featured boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger mentor_profiles_updated before update on public.mentor_profiles for each row execute function public.set_updated_at();

create or replace function public.mentor_is_listed(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join public.mentor_profiles m on m.user_id = p.id
                 where p.id = uid and p.mentor_approved and p.status = 'active' and not p.is_minor and m.is_visible)
$$;

create or replace function public.guard_mentor_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.user_id := old.user_id;
    new.featured := old.featured;
    if not exists (select 1 from pg_timezone_names where name = new.timezone) then raise exception 'Unknown time zone: %', new.timezone; end if;
  end if;
  return new;
end $$;
create trigger mentor_profiles_guard before update on public.mentor_profiles for each row execute function public.guard_mentor_profile();

create table public.mentor_credentials (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  issuer text check (char_length(issuer) <= 160),
  evidence_url text check (evidence_url ~* '^https://'),
  verified boolean not null default false,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create or replace function public.guard_credential() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then new.verified := false; new.verified_by := null; new.verified_at := null;
    else
      new.verified_by := old.verified_by; new.verified_at := old.verified_at;
      -- editing what is being claimed withdraws the verification
      new.verified := old.verified and new.title = old.title and new.issuer is not distinct from old.issuer;
      new.mentor_id := old.mentor_id;
    end if;
  elsif new.verified and new.verified_at is null then
    new.verified_by := auth.uid(); new.verified_at := now();
  end if;
  return new;
end $$;
create trigger credential_guard before insert or update on public.mentor_credentials for each row execute function public.guard_credential();

create table public.mentor_services (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 140 and title !~* '(counsell|therap|clinical|diagnos)'),
  category text not null check (char_length(category) between 2 and 60 and category !~* '(counsell|therap|clinical|diagnos)'),
  description text check (char_length(description) <= 2000),
  limitations text not null check (char_length(limitations) >= 10),   -- what this service is NOT (shown to participants)
  duration_min int not null check (duration_min between 15 and 240),
  format text not null default 'video' check (format in ('video','audio','chat','in_person')),
  price_cents int not null default 0 check (price_cents >= 0),
  currency text not null default 'PKR' check (currency ~ '^[A-Z]{3}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index mentor_services_mentor_idx on public.mentor_services(mentor_id);

create table public.mentor_availability (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),   -- 0 = Sunday, in the mentor's own time zone
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index mentor_availability_idx on public.mentor_availability(mentor_id, weekday);
create table public.mentor_unavailable (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  on_date date not null,
  reason text check (char_length(reason) <= 200),
  unique (mentor_id, on_date)
);

-- ---------- sponsorship ----------
create table public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 140),
  source text not null check (char_length(source) between 2 and 200),
  category text,                                  -- null = any service category
  sessions_total int not null check (sessions_total > 0),
  sessions_used int not null default 0 check (sessions_used >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (sessions_used <= sessions_total)
);
create table public.sponsorship_participants (
  sponsorship_id uuid not null references public.sponsorships(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (sponsorship_id, user_id)
);

-- ---------- bookings ----------
create table public.mentorship_bookings (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete restrict,
  participant_id uuid not null references public.profiles(id) on delete restrict,
  service_id uuid not null references public.mentor_services(id) on delete restrict,
  service_title text not null,
  mentor_name text not null default '',
  participant_name text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.booking_status not null default 'pending',
  price_cents int not null default 0 check (price_cents >= 0),
  currency text not null default 'PKR',
  sponsorship_id uuid references public.sponsorships(id) on delete set null,
  payment_reference text check (char_length(payment_reference) between 3 and 120),
  payment_verified_by uuid references public.profiles(id) on delete set null,
  payment_verified_at timestamptz,
  payment_note text,
  refund_due boolean not null default false,
  goal text check (char_length(goal) <= 1000),
  questions text check (char_length(questions) <= 2000),
  cancel_reason text check (char_length(cancel_reason) <= 500),
  cancelled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (mentor_id <> participant_id),
  -- THE double-booking guarantee: no two active bookings of one mentor (or one participant) may overlap.
  constraint no_mentor_overlap exclude using gist (mentor_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status in ('pending','awaiting_payment','payment_verification','confirmed')),
  constraint no_participant_overlap exclude using gist (participant_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status in ('pending','awaiting_payment','payment_verification','confirmed'))
);
create index bookings_mentor_idx on public.mentorship_bookings(mentor_id, starts_at);
create index bookings_participant_idx on public.mentorship_bookings(participant_id, starts_at);
create table public.booking_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.mentorship_bookings(id) on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  actor_id uuid references public.profiles(id) on delete set null,
  note text,
  at timestamptz not null default now()
);
create table public.booking_links (
  booking_id uuid primary key references public.mentorship_bookings(id) on delete cascade,
  meeting_url text not null check (meeting_url ~* '^https://' and char_length(meeting_url) <= 500)
);

-- One row of admin-written payment instructions (bank / mobile-wallet details) shown to people who book a paid session.
create table public.payment_settings (
  id boolean primary key default true check (id),
  instructions text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.payment_settings(id) values (true);

-- ---------- reviews, goals, reports ----------
create table public.mentorship_reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.mentorship_bookings(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  usefulness smallint check (usefulness between 1 and 5),
  communication smallint check (communication between 1 and 5),
  punctuality smallint check (punctuality between 1 and 5),
  comment text check (char_length(comment) <= 1500),
  status public.review_status not null default 'pending',
  moderated_by uuid references public.profiles(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);
create index reviews_mentor_idx on public.mentorship_reviews(mentor_id) where status = 'published';
create table public.review_private_feedback (   -- goes to DAIRA only; never to the mentor or the public
  review_id uuid primary key references public.mentorship_reviews(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000)
);

create table public.mentorship_goals (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 1500),
  target_date date,
  status public.goal_status not null default 'not_started',
  milestones jsonb not null default '[]' check (jsonb_typeof(milestones) = 'array' and jsonb_array_length(milestones) <= 30),
  mentor_feedback text check (char_length(mentor_feedback) <= 1500),
  feedback_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger goals_updated before update on public.mentorship_goals for each row execute function public.set_updated_at();
create or replace function public.guard_goal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- feedback is written only by give_goal_feedback(), which sets this flag
  if coalesce(current_setting('daira.goal_rpc', true), '') <> '1' then
    if tg_op = 'INSERT' then new.mentor_feedback := null; new.feedback_by := null;
    else new.mentor_feedback := old.mentor_feedback; new.feedback_by := old.feedback_by; new.participant_id := old.participant_id; end if;
  end if;
  return new;
end $$;
create trigger goals_guard before insert or update on public.mentorship_goals for each row execute function public.guard_goal();

create or replace function public.mentor_has_booking_with(mentor uuid, participant uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mentorship_bookings b where b.mentor_id = mentor and b.participant_id = participant
                 and b.status in ('confirmed','completed','no_show'))
$$;

create table public.mentor_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  booking_id uuid references public.mentorship_bookings(id) on delete set null,
  reason text not null check (char_length(reason) between 10 and 2000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  resolution_note text,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- programmes: richer definition + applications ----------
alter table public.programmes
  add column category text,
  add column objectives text,
  add column eligibility text,
  add column application_deadline timestamptz,
  add column starts_on date,
  add column ends_on date,
  add column max_participants int check (max_participants is null or max_participants > 0),
  add column is_open_for_applications boolean not null default false;

create table public.programme_applications (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  motivation text not null check (char_length(motivation) between 20 and 2000),
  status public.request_status not null default 'submitted',
  decision_note text check (char_length(decision_note) <= 1000),   -- shown to the applicant
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (programme_id, user_id)
);

-- ---------- volunteers ----------
create table public.volunteer_roles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  description text check (char_length(description) <= 2000),
  skills text[] not null default '{}',
  is_open boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.volunteer_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid references public.volunteer_roles(id) on delete set null,
  motivation text not null check (char_length(motivation) between 20 and 2000),
  skills text[] not null default '{}',
  availability text check (char_length(availability) <= 500),
  status public.request_status not null default 'submitted',
  decision_note text check (char_length(decision_note) <= 1000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index volunteer_one_open on public.volunteer_applications(user_id) where status in ('submitted','under_review','accepted');

create or replace function public.is_approved_volunteer(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.volunteer_applications a join public.profiles p on p.id = a.user_id
                 where a.user_id = uid and a.status = 'accepted' and p.status = 'active')
$$;
create table public.volunteer_tasks (
  id uuid primary key default gen_random_uuid(),
  role_id uuid references public.volunteer_roles(id) on delete set null,
  assignee_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 1500),
  due_date date,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger vtasks_updated before update on public.volunteer_tasks for each row execute function public.set_updated_at();
create table public.volunteer_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid references public.volunteer_tasks(id) on delete set null,
  hours numeric(5,2) not null check (hours > 0 and hours <= 24),
  note text check (char_length(note) <= 500),
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- Row level security
-- =====================================================================================
alter table public.mentor_applications enable row level security;
alter table public.mentor_application_notes enable row level security;
alter table public.mentor_profiles enable row level security;
alter table public.mentor_credentials enable row level security;
alter table public.mentor_services enable row level security;
alter table public.mentor_availability enable row level security;
alter table public.mentor_unavailable enable row level security;
alter table public.sponsorships enable row level security;
alter table public.sponsorship_participants enable row level security;
alter table public.mentorship_bookings enable row level security;
alter table public.booking_history enable row level security;
alter table public.booking_links enable row level security;
alter table public.mentorship_reviews enable row level security;
alter table public.review_private_feedback enable row level security;
alter table public.mentorship_goals enable row level security;
alter table public.mentor_reports enable row level security;
alter table public.payment_settings enable row level security;
alter table public.programme_applications enable row level security;
alter table public.volunteer_roles enable row level security;
alter table public.volunteer_applications enable row level security;
alter table public.volunteer_tasks enable row level security;
alter table public.volunteer_contributions enable row level security;

-- applications: applicant reads their own; admin reads all. All writes go through functions.
create policy ma_select on public.mentor_applications for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy man_admin on public.mentor_application_notes for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy mp_select on public.mentor_profiles for select to authenticated using (user_id = auth.uid() or public.is_admin() or public.mentor_is_listed(user_id));
create policy mp_update on public.mentor_profiles for update to authenticated using ((user_id = auth.uid() and public.is_approved_mentor()) or public.is_admin())
  with check ((user_id = auth.uid() and public.is_approved_mentor()) or public.is_admin());

create policy mc_select on public.mentor_credentials for select to authenticated
  using (mentor_id = auth.uid() or public.is_admin() or (verified and public.mentor_is_listed(mentor_id)));
create policy mc_insert on public.mentor_credentials for insert to authenticated with check ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin());
create policy mc_update on public.mentor_credentials for update to authenticated using (mentor_id = auth.uid() or public.is_admin()) with check (mentor_id = auth.uid() or public.is_admin());
create policy mc_delete on public.mentor_credentials for delete to authenticated using (mentor_id = auth.uid() or public.is_admin());

create policy ms_select on public.mentor_services for select to authenticated
  using (mentor_id = auth.uid() or public.is_admin() or (is_active and public.mentor_is_listed(mentor_id)));
create policy ms_write on public.mentor_services for all to authenticated
  using ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin())
  with check ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin());

create policy mav_own on public.mentor_availability for all to authenticated
  using ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin())
  with check ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin());
create policy mun_own on public.mentor_unavailable for all to authenticated
  using ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin())
  with check ((mentor_id = auth.uid() and public.is_approved_mentor()) or public.is_admin());

create policy spn_admin on public.sponsorships for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy spn_member on public.sponsorships for select to authenticated
  using (exists (select 1 from public.sponsorship_participants sp where sp.sponsorship_id = id and sp.user_id = auth.uid()));
create policy spp_admin on public.sponsorship_participants for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy spp_own on public.sponsorship_participants for select to authenticated using (user_id = auth.uid());

create policy bk_select on public.mentorship_bookings for select to authenticated using (participant_id = auth.uid() or mentor_id = auth.uid() or public.is_admin());
create policy bh_select on public.booking_history for select to authenticated using (exists (select 1 from public.mentorship_bookings b where b.id = booking_id));
create policy bl_select on public.booking_links for select to authenticated
  using (exists (select 1 from public.mentorship_bookings b where b.id = booking_id and (b.mentor_id = auth.uid() or public.is_admin())));

create policy rv_select on public.mentorship_reviews for select to authenticated
  using (reviewer_id = auth.uid() or public.is_admin() or (status = 'published' and (mentor_id = auth.uid() or public.mentor_is_listed(mentor_id))));
create policy rpf_admin on public.review_private_feedback for select to authenticated using (public.is_admin());

create policy goals_select on public.mentorship_goals for select to authenticated using (participant_id = auth.uid() or public.mentor_has_booking_with(auth.uid(), participant_id));
create policy goals_insert on public.mentorship_goals for insert to authenticated with check (participant_id = auth.uid());
create policy goals_update on public.mentorship_goals for update to authenticated using (participant_id = auth.uid()) with check (participant_id = auth.uid());
create policy goals_delete on public.mentorship_goals for delete to authenticated using (participant_id = auth.uid());

create policy ps_select on public.payment_settings for select to authenticated using (true);
create policy ps_admin on public.payment_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy mr_select on public.mentor_reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin());

-- programmes: authenticated users can see programmes that are open for applications (so they can apply)
create policy programmes_open_select on public.programmes for select to authenticated using (is_active and is_open_for_applications);
create policy pa_select on public.programme_applications for select to authenticated using (user_id = auth.uid() or public.is_programme_manager(programme_id));

create policy vr_select on public.volunteer_roles for select to authenticated using (is_open or public.is_staff());
create policy vr_staff on public.volunteer_roles for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy va_select on public.volunteer_applications for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy vt_select on public.volunteer_tasks for select to authenticated using (assignee_id = auth.uid() or public.is_staff());
create policy vt_staff_ins on public.volunteer_tasks for insert to authenticated with check (public.is_staff() and created_by = auth.uid() and public.is_approved_volunteer(assignee_id));
create policy vt_staff_upd on public.volunteer_tasks for update to authenticated using (public.is_staff()) with check (public.is_staff() and public.is_approved_volunteer(assignee_id));
create policy vt_staff_del on public.volunteer_tasks for delete to authenticated using (public.is_staff());
create policy vc_select on public.volunteer_contributions for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- =====================================================================================
-- Public mentor listing (name, photo and profile only; verified credentials and genuine review counts)
-- =====================================================================================
create or replace view public.mentor_public as
  select mp.user_id as id, p.full_name, p.avatar_url, p.country, mp.headline, mp.bio, mp.expertise, mp.categories,
         mp.languages, mp.formats, mp.approach, mp.timezone, mp.featured,
         (select count(*) from public.mentorship_bookings b where b.mentor_id = mp.user_id and b.status = 'completed')::int as completed_sessions,
         (select count(*) from public.mentorship_reviews r where r.mentor_id = mp.user_id and r.status = 'published')::int as review_count,
         -- a rating is only shown once there are at least 3 genuine, moderated reviews
         (select case when count(*) >= 3 then round(avg(r.rating)::numeric, 1) end from public.mentorship_reviews r where r.mentor_id = mp.user_id and r.status = 'published') as rating
  from public.mentor_profiles mp join public.profiles p on p.id = mp.user_id
  where p.mentor_approved and p.status = 'active' and not p.is_minor and mp.is_visible;
revoke all on public.mentor_public from public, anon;
grant select on public.mentor_public to authenticated;

-- =====================================================================================
-- Functions
-- =====================================================================================
create or replace function public._book_set(b uuid, to_s public.booking_status, note text) returns void
language plpgsql security definer set search_path = public as $$
declare cur public.booking_status;
begin
  select status into cur from public.mentorship_bookings where id = b for update;
  update public.mentorship_bookings set status = to_s, updated_at = now() where id = b;
  insert into public.booking_history(booking_id, from_status, to_status, actor_id, note) values (b, cur, to_s, auth.uid(), note);
end $$;

-- Returns NULL when the slot is bookable, otherwise a human-readable reason. Single source of truth for
-- request_booking, reschedule_booking and mentor_open_slots.
create or replace function public._slot_ok(m uuid, dur int, st timestamptz, ignore_booking uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare mp public.mentor_profiles; loc timestamp; ld date; lstart int; lend int; en timestamp; n int;
begin
  select * into mp from public.mentor_profiles where user_id = m;
  if not found or not public.mentor_is_listed(m) then return 'This mentor is not taking bookings.'; end if;
  if st < now() + make_interval(hours => mp.min_notice_hours) then return format('Bookings need at least %s hours notice.', mp.min_notice_hours); end if;
  if st > now() + make_interval(days => mp.max_days_ahead) then return format('Bookings open up to %s days ahead.', mp.max_days_ahead); end if;
  loc := st at time zone mp.timezone;
  en := loc + make_interval(mins => dur);
  ld := loc::date;
  if en::date <> ld then return 'That time is outside the mentor''s working hours.'; end if;
  lstart := extract(hour from loc)::int * 60 + extract(minute from loc)::int;
  lend := lstart + dur;
  if not exists (select 1 from public.mentor_availability a where a.mentor_id = m and a.weekday = extract(dow from ld)::int
                 and lstart >= extract(hour from a.start_time)::int * 60 + extract(minute from a.start_time)::int
                 and lend <= extract(hour from a.end_time)::int * 60 + extract(minute from a.end_time)::int) then
    return 'That time is outside the mentor''s working hours.';
  end if;
  if exists (select 1 from public.mentor_unavailable u where u.mentor_id = m and u.on_date = ld) then return 'The mentor is unavailable that day.'; end if;
  select count(*) into n from public.mentorship_bookings b
   where b.mentor_id = m and b.id is distinct from ignore_booking and (b.starts_at at time zone mp.timezone)::date = ld
     and b.status in ('pending','awaiting_payment','payment_verification','confirmed');
  if n >= mp.max_per_day then return 'The mentor has reached their daily limit.'; end if;
  if exists (select 1 from public.mentorship_bookings b where b.mentor_id = m and b.id is distinct from ignore_booking
             and b.status in ('pending','awaiting_payment','payment_verification','confirmed')
             and tstzrange(b.starts_at - make_interval(mins => mp.buffer_minutes), b.ends_at + make_interval(mins => mp.buffer_minutes))
                 && tstzrange(st, st + make_interval(mins => dur))) then
    return 'That time is already taken.';
  end if;
  return null;
end $$;

-- Open slots, computed by the server in 30-minute steps. The browser never decides availability.
create or replace function public.mentor_open_slots(m uuid, svc uuid, d1 date, d2 date) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare s public.mentor_services; tz text; d date; a record; tm int; cand timestamptz;
begin
  if auth.uid() is null then return; end if;
  select * into s from public.mentor_services where id = svc and mentor_id = m and is_active;
  if not found or not public.mentor_is_listed(m) then return; end if;
  select timezone into tz from public.mentor_profiles where user_id = m;
  if d2 > d1 + 14 then d2 := d1 + 14; end if;
  for d in select g::date from generate_series(d1, d2, interval '1 day') g loop
    for a in select extract(hour from start_time)::int * 60 + extract(minute from start_time)::int as sm,
                    extract(hour from end_time)::int * 60 + extract(minute from end_time)::int as em
             from public.mentor_availability where mentor_id = m and weekday = extract(dow from d)::int order by 1 loop
      tm := a.sm;
      while tm + s.duration_min <= a.em loop
        cand := (d + make_interval(mins => tm)) at time zone tz;
        if public._slot_ok(m, s.duration_min, cand, null) is null then return next cand; end if;
        tm := tm + 30;
      end loop;
    end loop;
  end loop;
end $$;

-- ---- mentor application & verification ----
create or replace function public.submit_mentor_application(
  p_headline text, p_bio text, p_expertise text[], p_categories text[], p_languages text[],
  p_experience text, p_credentials text, p_audience text, p_formats text[], p_timezone text, p_accepted boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); pr public.profiles; open_app public.mentor_applications; new_id uuid;
begin
  select * into pr from public.profiles where id = uid and status = 'active';
  if not found then raise exception 'Sign in to apply.'; end if;
  if pr.is_minor then raise exception 'Mentor applications are open to adults only.'; end if;
  if pr.mentor_approved then raise exception 'You are already an approved mentor.'; end if;
  if not coalesce(p_accepted, false) then raise exception 'You must accept the mentor code of conduct and safeguarding rules.'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then raise exception 'Unknown time zone.'; end if;
  select * into open_app from public.mentor_applications where user_id = uid and status in ('submitted','under_review','info_required');
  if found and open_app.status <> 'info_required' then raise exception 'You already have an application under review.'; end if;
  if found then
    update public.mentor_applications set status = 'submitted', headline = p_headline, bio = p_bio, expertise = coalesce(p_expertise,'{}'),
      categories = coalesce(p_categories,'{}'), languages = coalesce(p_languages,'{}'), experience = p_experience, credentials_text = p_credentials,
      audience = p_audience, formats = coalesce(p_formats,'{}'), timezone = p_timezone, accepted_conduct = true, submitted_at = now()
     where id = open_app.id returning id into new_id;
  else
    insert into public.mentor_applications(user_id, headline, bio, expertise, categories, languages, experience, credentials_text, audience, formats, timezone, accepted_conduct)
    values (uid, p_headline, p_bio, coalesce(p_expertise,'{}'), coalesce(p_categories,'{}'), coalesce(p_languages,'{}'), p_experience, p_credentials, p_audience, coalesce(p_formats,'{}'), p_timezone, true)
    returning id into new_id;
  end if;
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration',
    'New mentor application', pr.full_name || ' applied to become a mentor.', '/app/manage');
  return new_id;
end $$;

create or replace function public.review_mentor_application(app uuid, decision text, message text default null, internal_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.mentor_applications; st public.mentor_app_status;
begin
  if not public.is_admin() then raise exception 'Only administrators can review mentor applications.'; end if;
  select * into a from public.mentor_applications where id = app for update;
  if not found then raise exception 'Application not found.'; end if;
  if decision not in ('under_review','info_required','approved','rejected','suspended','archived') then raise exception 'Unknown decision.'; end if;
  st := decision::public.mentor_app_status;
  if decision = 'info_required' and coalesce(btrim(message),'') = '' then raise exception 'Tell the applicant what information is needed.'; end if;
  update public.mentor_applications set status = st, info_request = case when decision = 'info_required' then message else info_request end,
     reviewed_by = auth.uid(), reviewed_at = now() where id = app;
  if internal_note is not null and btrim(internal_note) <> '' then
    insert into public.mentor_application_notes(application_id, author_id, note) values (app, auth.uid(), left(internal_note, 2000));
  end if;
  if decision = 'approved' then
    update public.profiles set mentor_approved = true, role = case when role in ('student','volunteer') then 'mentor' else role end where id = a.user_id;
    insert into public.mentor_profiles(user_id, headline, bio, expertise, categories, languages, formats, timezone)
    values (a.user_id, a.headline, a.bio, a.expertise, a.categories, a.languages, a.formats, a.timezone)
    on conflict (user_id) do update set is_visible = true;
  elsif decision = 'suspended' then
    update public.profiles set mentor_approved = false where id = a.user_id;
    update public.mentor_profiles set is_visible = false where user_id = a.user_id;
    perform public._book_set(b.id, 'cancelled', 'Mentor account suspended') from public.mentorship_bookings b
      where b.mentor_id = a.user_id and b.status in ('pending','awaiting_payment','payment_verification','confirmed') and b.starts_at > now();
  end if;
  perform public.notify_users(array[a.user_id], 'mentorship',
    case decision when 'approved' then 'Your mentor application was approved' when 'rejected' then 'Your mentor application was not approved'
                  when 'info_required' then 'More information needed for your mentor application' when 'suspended' then 'Your mentor access was suspended'
                  else 'Your mentor application is being reviewed' end,
    message, '/app/mentoring');
end $$;

create or replace function public.set_credential_verified(cred uuid, ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can verify credentials.'; end if;
  update public.mentor_credentials set verified = ok, verified_by = case when ok then auth.uid() end, verified_at = case when ok then now() end where id = cred;
end $$;

-- ---- booking ----
create or replace function public.request_booking(p_service uuid, p_start timestamptz, p_goal text default null, p_questions text default null, p_sponsorship uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles; s public.mentor_services; err text; price int; st public.booking_status; sp public.sponsorships; new_id uuid; mname text;
begin
  select * into me from public.profiles where id = uid and status = 'active';
  if not found then raise exception 'Sign in to book a session.'; end if;
  if me.is_minor then raise exception 'Booking a mentor directly is not available for under-18 accounts. Ask your programme coordinator to arrange a supervised session.'; end if;
  select * into s from public.mentor_services where id = p_service and is_active;
  if not found or not public.mentor_is_listed(s.mentor_id) then raise exception 'This service is not available.'; end if;
  if s.mentor_id = uid then raise exception 'You cannot book your own session.'; end if;
  err := public._slot_ok(s.mentor_id, s.duration_min, p_start, null);
  if err is not null then raise exception '%', err; end if;
  select full_name into mname from public.profiles where id = s.mentor_id;
  price := s.price_cents;
  if p_sponsorship is not null then
    select * into sp from public.sponsorships where id = p_sponsorship for update;
    if not found or not sp.is_active or not exists (select 1 from public.sponsorship_participants x where x.sponsorship_id = sp.id and x.user_id = uid) then
      raise exception 'You are not approved for that sponsorship.'; end if;
    if sp.sessions_used >= sp.sessions_total then raise exception 'That sponsorship has no sessions left.'; end if;
    if sp.category is not null and lower(sp.category) <> lower(s.category) then raise exception 'That sponsorship does not cover this kind of session.'; end if;
    update public.sponsorships set sessions_used = sessions_used + 1 where id = sp.id;
    price := 0;                       -- a sponsored session is never charged to the participant
  end if;
  st := case when price = 0 then 'pending' else 'awaiting_payment' end;
  begin
    insert into public.mentorship_bookings(mentor_id, participant_id, service_id, service_title, mentor_name, participant_name, starts_at, ends_at, status, price_cents, currency, sponsorship_id, goal, questions)
    values (s.mentor_id, uid, s.id, s.title, coalesce(mname,''), me.full_name, p_start, p_start + make_interval(mins => s.duration_min), st, price, s.currency, p_sponsorship, left(p_goal, 1000), left(p_questions, 2000))
    returning id into new_id;
  exception when exclusion_violation then
    raise exception 'That time was just taken. Please pick another slot.';
  end;
  insert into public.booking_history(booking_id, from_status, to_status, actor_id, note) values (new_id, null, st, uid, 'Booking requested');
  perform public.notify_users(array[s.mentor_id], 'mentorship', 'New booking request', me.full_name || ' requested "' || s.title || '".', '/app/bookings');
  return new_id;
end $$;

create or replace function public.mentor_respond_booking(b uuid, accept boolean, reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or bk.mentor_id <> auth.uid() then raise exception 'Not allowed.'; end if;
  if bk.status <> 'pending' then raise exception 'This request has already been answered.'; end if;
  if accept then
    perform public._book_set(b, 'confirmed', 'Accepted by mentor');
  else
    if bk.sponsorship_id is not null then update public.sponsorships set sessions_used = greatest(sessions_used - 1, 0) where id = bk.sponsorship_id; end if;
    update public.mentorship_bookings set cancel_reason = left(reason, 500), cancelled_by = auth.uid() where id = b;
    perform public._book_set(b, 'cancelled', coalesce(reason, 'Declined by mentor'));
  end if;
  perform public.notify_users(array[bk.participant_id], 'mentorship', case when accept then 'Your session is confirmed' else 'Your booking request was declined' end,
    bk.service_title, '/app/bookings');
end $$;

create or replace function public.cancel_booking(b uuid, reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings; ch int; other uuid; uid uuid := auth.uid();
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or not (bk.participant_id = uid or bk.mentor_id = uid or public.is_admin()) then raise exception 'Not allowed.'; end if;
  if bk.status not in ('pending','awaiting_payment','payment_verification','confirmed') then raise exception 'This booking can no longer be cancelled.'; end if;
  if bk.participant_id = uid and bk.mentor_id <> uid and bk.status = 'confirmed' then
    select cancel_hours into ch from public.mentor_profiles where user_id = bk.mentor_id;
    if bk.starts_at - make_interval(hours => coalesce(ch, 24)) < now() then
      raise exception 'It is too late to cancel online (this mentor requires % hours notice). Please contact the mentor.', coalesce(ch, 24); end if;
  end if;
  if bk.sponsorship_id is not null then update public.sponsorships set sessions_used = greatest(sessions_used - 1, 0) where id = bk.sponsorship_id; end if;
  update public.mentorship_bookings set cancel_reason = left(reason, 500), cancelled_by = uid,
    refund_due = (payment_verified_at is not null and price_cents > 0) where id = b;
  perform public._book_set(b, 'cancelled', coalesce(reason, 'Cancelled'));
  other := case when uid = bk.participant_id then bk.mentor_id else bk.participant_id end;
  perform public.notify_users(array[other], 'mentorship', 'A booking was cancelled', bk.service_title, '/app/bookings');
end $$;

create or replace function public.reschedule_booking(b uuid, new_start timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings; s public.mentor_services; err text; uid uuid := auth.uid(); ch int;
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or not (bk.participant_id = uid or bk.mentor_id = uid) then raise exception 'Not allowed.'; end if;
  if bk.status not in ('pending','confirmed','awaiting_payment') then raise exception 'This booking cannot be rescheduled.'; end if;
  if bk.participant_id = uid then
    select cancel_hours into ch from public.mentor_profiles where user_id = bk.mentor_id;
    if bk.status = 'confirmed' and bk.starts_at - make_interval(hours => coalesce(ch, 24)) < now() then raise exception 'It is too late to reschedule online. Please contact the mentor.'; end if;
  end if;
  select * into s from public.mentor_services where id = bk.service_id;
  err := public._slot_ok(bk.mentor_id, s.duration_min, new_start, b);
  if err is not null then raise exception '%', err; end if;
  begin
    update public.mentorship_bookings set starts_at = new_start, ends_at = new_start + make_interval(mins => s.duration_min), updated_at = now() where id = b;
  exception when exclusion_violation then raise exception 'That time was just taken. Please pick another slot.';
  end;
  insert into public.booking_history(booking_id, from_status, to_status, actor_id, note) values (b, bk.status, bk.status, uid, 'Rescheduled to ' || new_start::text);
  perform public.notify_users(array[case when uid = bk.participant_id then bk.mentor_id else bk.participant_id end], 'mentorship', 'A session was rescheduled', bk.service_title, '/app/bookings');
end $$;

create or replace function public.submit_payment_reference(b uuid, ref text) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or bk.participant_id <> auth.uid() then raise exception 'Not allowed.'; end if;
  if bk.status <> 'awaiting_payment' then raise exception 'This booking is not waiting for payment.'; end if;
  if char_length(btrim(coalesce(ref,''))) < 3 then raise exception 'Enter the transaction reference from your payment.'; end if;
  update public.mentorship_bookings set payment_reference = left(btrim(ref), 120) where id = b;
  perform public._book_set(b, 'payment_verification', 'Payment reference submitted');
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Payment to verify', bk.service_title, '/app/manage');
end $$;

create or replace function public.verify_booking_payment(b uuid, ok boolean, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  if not public.is_admin() then raise exception 'Only administrators can verify payments.'; end if;
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or bk.status <> 'payment_verification' then raise exception 'No payment is waiting for verification on this booking.'; end if;
  update public.mentorship_bookings set payment_note = left(note, 500), payment_verified_by = case when ok then auth.uid() end, payment_verified_at = case when ok then now() end where id = b;
  perform public._book_set(b, case when ok then 'confirmed' else 'awaiting_payment' end::public.booking_status, coalesce(note, case when ok then 'Payment verified' else 'Payment not verified' end));
  perform public.notify_users(array[bk.participant_id, bk.mentor_id], 'mentorship', case when ok then 'Payment verified, session confirmed' else 'Payment could not be verified' end, coalesce(note, bk.service_title), '/app/bookings');
end $$;

create or replace function public.refund_booking(b uuid, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  if not public.is_admin() then raise exception 'Only administrators can record refunds.'; end if;
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or bk.status <> 'cancelled' or not bk.refund_due then raise exception 'This booking has no refund due.'; end if;
  update public.mentorship_bookings set refund_due = false where id = b;
  perform public._book_set(b, 'refunded', coalesce(note, 'Refund recorded (paid outside DAIRA)'));
  perform public.notify_users(array[bk.participant_id], 'mentorship', 'Your refund was recorded', bk.service_title, '/app/bookings');
end $$;

create or replace function public.complete_booking(b uuid, outcome text default 'completed') returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or not (bk.mentor_id = auth.uid() or public.is_admin()) then raise exception 'Not allowed.'; end if;
  if outcome not in ('completed','no_show') then raise exception 'Unknown outcome.'; end if;
  if bk.status <> 'confirmed' then raise exception 'Only confirmed sessions can be marked.'; end if;
  if bk.starts_at > now() then raise exception 'This session has not started yet.'; end if;
  perform public._book_set(b, outcome::public.booking_status, null);
  if outcome = 'completed' then
    perform public.notify_users(array[bk.participant_id], 'mentorship', 'How was your session?', 'Leave a review for "' || bk.service_title || '".', '/app/bookings');
  end if;
end $$;

create or replace function public.set_booking_link(b uuid, url text) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  select * into bk from public.mentorship_bookings where id = b;
  if not found or not (bk.mentor_id = auth.uid() or public.is_admin()) then raise exception 'Not allowed.'; end if;
  if bk.status not in ('pending','confirmed','awaiting_payment','payment_verification') then raise exception 'This booking is closed.'; end if;
  insert into public.booking_links(booking_id, meeting_url) values (b, btrim(url))
  on conflict (booking_id) do update set meeting_url = excluded.meeting_url;
end $$;

-- The link is released only to the two parties, for a confirmed booking, from 15 minutes before the start until an hour after the end.
create or replace function public.get_booking_join_url(b uuid) returns text
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings; url text;
begin
  select * into bk from public.mentorship_bookings where id = b;
  if not found or not (bk.participant_id = auth.uid() or bk.mentor_id = auth.uid()) then raise exception 'Not allowed.'; end if;
  if bk.status <> 'confirmed' then raise exception 'This session is not confirmed.'; end if;
  if now() < bk.starts_at - interval '15 minutes' then raise exception 'The join link opens 15 minutes before the session.'; end if;
  if now() > bk.ends_at + interval '1 hour' then raise exception 'This session has ended.'; end if;
  select meeting_url into url from public.booking_links where booking_id = b;
  if url is null then raise exception 'Your mentor has not added the meeting link yet.'; end if;
  return url;
end $$;

create or replace function public.expire_unpaid_bookings() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id, participant_id, service_title from public.mentorship_bookings where status = 'awaiting_payment' and created_at < now() - interval '48 hours' loop
    perform public._book_set(r.id, 'cancelled', 'Not paid within 48 hours');
    perform public.notify_users(array[r.participant_id], 'mentorship', 'Booking released', 'No payment was received within 48 hours for "' || r.service_title || '".', '/app/bookings');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---- reviews, goals, reports ----
create or replace function public.submit_review(b uuid, p_rating int, p_usefulness int default null, p_communication int default null,
                                                p_punctuality int default null, p_comment text default null, p_private text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings; rid uuid;
begin
  select * into bk from public.mentorship_bookings where id = b;
  if not found or bk.participant_id <> auth.uid() then raise exception 'Not allowed.'; end if;
  if bk.status <> 'completed' then raise exception 'You can review a session once it has been completed.'; end if;
  if exists (select 1 from public.mentorship_reviews where booking_id = b) then raise exception 'You have already reviewed this session.'; end if;
  insert into public.mentorship_reviews(booking_id, mentor_id, reviewer_id, rating, usefulness, communication, punctuality, comment)
  values (b, bk.mentor_id, bk.participant_id, p_rating, p_usefulness, p_communication, p_punctuality, nullif(btrim(p_comment), '')) returning id into rid;
  if p_private is not null and btrim(p_private) <> '' then insert into public.review_private_feedback(review_id, body) values (rid, left(btrim(p_private), 2000)); end if;
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Review to moderate', bk.service_title, '/app/manage');
  return rid;
end $$;

create or replace function public.moderate_review(r uuid, publish boolean) returns void
language plpgsql security definer set search_path = public as $$
declare rv public.mentorship_reviews;
begin
  if not public.is_admin() then raise exception 'Only administrators can moderate reviews.'; end if;
  update public.mentorship_reviews set status = case when publish then 'published' else 'rejected' end::public.review_status, moderated_by = auth.uid(), moderated_at = now() where id = r returning * into rv;
  if not found then raise exception 'Review not found.'; end if;
  if publish then perform public.notify_users(array[rv.mentor_id], 'mentorship', 'You received a new review', null, '/app/mentoring'); end if;
end $$;

create or replace function public.give_goal_feedback(g uuid, feedback text, new_status public.goal_status default null) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select participant_id into pid from public.mentorship_goals where id = g;
  if pid is null or not public.mentor_has_booking_with(auth.uid(), pid) then raise exception 'You can only comment on goals of participants you mentor.'; end if;
  perform set_config('daira.goal_rpc', '1', true);
  update public.mentorship_goals set mentor_feedback = left(feedback, 1500), feedback_by = auth.uid(), status = coalesce(new_status, status) where id = g;
  perform set_config('daira.goal_rpc', '', true);
  perform public.notify_users(array[pid], 'mentorship', 'Your mentor commented on a goal', null, '/app/bookings');
end $$;

create or replace function public.report_mentor(m uuid, bk uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not exists (select 1 from public.mentorship_bookings b where b.mentor_id = m and b.participant_id = auth.uid()) then
    raise exception 'You can report a mentor you have booked.'; end if;
  insert into public.mentor_reports(reporter_id, mentor_id, booking_id, reason) values (auth.uid(), m, bk, p_reason) returning id into rid;
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Mentor report', 'A participant reported a mentor.', '/app/manage');
  return rid;
end $$;

create or replace function public.resolve_mentor_report(r uuid, new_status text, note text default null, suspend boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if not public.is_admin() then raise exception 'Only administrators can resolve reports.'; end if;
  if new_status not in ('reviewing','resolved','dismissed') then raise exception 'Unknown status.'; end if;
  update public.mentor_reports set status = new_status, resolution_note = left(note, 1000), resolved_by = auth.uid() where id = r returning mentor_id into mid;
  if not found then raise exception 'Report not found.'; end if;
  if suspend then
    update public.profiles set mentor_approved = false where id = mid;
    update public.mentor_profiles set is_visible = false where user_id = mid;
  end if;
end $$;

create or replace function public.add_sponsored_participant(sp uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Only administrators can manage sponsorships.'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(p_email));
  if uid is null then raise exception 'No account with that exact email.'; end if;
  insert into public.sponsorship_participants(sponsorship_id, user_id, added_by) values (sp, uid, auth.uid()) on conflict do nothing;
  perform public.notify_users(array[uid], 'mentorship', 'You were approved for sponsored mentoring', 'Choose "Use sponsorship" when you book a session.', '/app/mentors');
end $$;

-- ---- programme applications ----
create or replace function public.apply_to_programme(p uuid, p_motivation text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pr public.programmes; uid uuid := auth.uid(); aid uuid;
begin
  select * into pr from public.programmes where id = p and is_active;
  if not found or not pr.is_open_for_applications then raise exception 'This programme is not open for applications.'; end if;
  if pr.application_deadline is not null and pr.application_deadline < now() then raise exception 'The application deadline has passed.'; end if;
  if exists (select 1 from public.programme_members where programme_id = p and user_id = uid) then raise exception 'You are already a member of this programme.'; end if;
  insert into public.programme_applications(programme_id, user_id, motivation) values (p, uid, p_motivation)
  on conflict (programme_id, user_id) do update set motivation = excluded.motivation, status = 'submitted', decision_note = null
    where public.programme_applications.status in ('withdrawn','rejected') returning id into aid;
  if aid is null then raise exception 'You have already applied to this programme.'; end if;
  perform public.notify_users(array(select user_id from public.programme_members where programme_id = p and member_role = 'coordinator'), 'programmes', 'New programme application', pr.name, '/app/manage');
  return aid;
end $$;

create or replace function public.review_programme_application(app uuid, decision text, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.programme_applications; pr public.programmes; n int;
begin
  select * into a from public.programme_applications where id = app for update;
  if not found or not public.is_programme_manager(a.programme_id) then raise exception 'Not allowed.'; end if;
  if decision not in ('under_review','accepted','rejected','waitlisted') then raise exception 'Unknown decision.'; end if;
  select * into pr from public.programmes where id = a.programme_id for update;
  if decision = 'accepted' then
    select count(*) into n from public.programme_members where programme_id = a.programme_id and member_role = 'participant';
    if pr.max_participants is not null and n >= pr.max_participants then raise exception 'The programme is full (% places).', pr.max_participants; end if;
    insert into public.programme_members(programme_id, user_id, member_role) values (a.programme_id, a.user_id, 'participant') on conflict do nothing;
  end if;
  update public.programme_applications set status = decision::public.request_status, decision_note = left(note, 1000), reviewed_by = auth.uid(), reviewed_at = now() where id = app;
  perform public.notify_users(array[a.user_id], 'programmes', 'Programme application: ' || decision, pr.name, '/app/programmes');
end $$;

create or replace function public.withdraw_programme_application(app uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.programme_applications set status = 'withdrawn' where id = app and user_id = auth.uid() and status in ('submitted','under_review','waitlisted');
  if not found then raise exception 'Nothing to withdraw.'; end if;
end $$;

-- ---- volunteers ----
create or replace function public.apply_volunteer(p_role uuid, p_motivation text, p_skills text[], p_availability text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); aid uuid;
begin
  if not exists (select 1 from public.profiles where id = uid and status = 'active') then raise exception 'Sign in to apply.'; end if;
  if p_role is not null and not exists (select 1 from public.volunteer_roles where id = p_role and is_open) then raise exception 'That role is not open.'; end if;
  begin
    insert into public.volunteer_applications(user_id, role_id, motivation, skills, availability) values (uid, p_role, p_motivation, coalesce(p_skills,'{}'), p_availability) returning id into aid;
  exception when unique_violation then raise exception 'You already have an open or approved volunteer application.';
  end;
  perform public.notify_users(array(select id from public.profiles where role in ('admin','coordinator') and status = 'active'), 'administration', 'New volunteer application', null, '/app/manage');
  return aid;
end $$;

create or replace function public.review_volunteer_application(app uuid, decision text, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.volunteer_applications;
begin
  if not public.is_staff() then raise exception 'Not allowed.'; end if;
  if decision not in ('under_review','accepted','rejected','waitlisted') then raise exception 'Unknown decision.'; end if;
  update public.volunteer_applications set status = decision::public.request_status, decision_note = left(note, 1000), reviewed_by = auth.uid(), reviewed_at = now() where id = app returning * into a;
  if not found then raise exception 'Application not found.'; end if;
  perform public.notify_users(array[a.user_id], 'programmes', 'Volunteer application: ' || decision, note, '/app/volunteering');
end $$;

create or replace function public.withdraw_volunteer_application() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.volunteer_applications set status = 'withdrawn' where user_id = auth.uid() and status in ('submitted','under_review','accepted');
  if not found then raise exception 'Nothing to withdraw.'; end if;
end $$;

create or replace function public.update_my_task(t uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if new_status not in ('todo','in_progress','done') then raise exception 'Unknown status.'; end if;
  update public.volunteer_tasks set status = new_status where id = t and assignee_id = auth.uid();
  if not found then raise exception 'Task not found.'; end if;
end $$;

create or replace function public.log_contribution(t uuid, p_hours numeric, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_approved_volunteer(auth.uid()) then raise exception 'Only approved volunteers can log hours.'; end if;
  if t is not null and not exists (select 1 from public.volunteer_tasks where id = t and assignee_id = auth.uid()) then raise exception 'That is not your task.'; end if;
  insert into public.volunteer_contributions(user_id, task_id, hours, note) values (auth.uid(), t, p_hours, left(p_note, 500)) returning id into cid;
  return cid;
end $$;

create or replace function public.confirm_contribution(c uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_staff() then raise exception 'Not allowed.'; end if;
  update public.volunteer_contributions set confirmed_by = auth.uid(), confirmed_at = now() where id = c and confirmed_at is null returning user_id into uid;
  if not found then raise exception 'Nothing to confirm.'; end if;
  perform public.notify_users(array[uid], 'programmes', 'Your volunteer hours were confirmed', null, '/app/volunteering');
end $$;

-- ---------- grants ----------
grant select on public.mentor_applications, public.mentor_profiles, public.mentor_credentials, public.mentor_services, public.mentor_availability,
  public.mentor_unavailable, public.sponsorships, public.sponsorship_participants, public.mentorship_bookings, public.booking_history, public.booking_links,
  public.mentorship_reviews, public.review_private_feedback, public.mentorship_goals, public.mentor_reports, public.programme_applications,
  public.volunteer_roles, public.volunteer_applications, public.volunteer_tasks, public.volunteer_contributions, public.mentor_application_notes, public.payment_settings to authenticated;
grant update on public.payment_settings to authenticated;
grant insert, update, delete on public.mentor_credentials, public.mentor_services, public.mentor_availability, public.mentor_unavailable, public.mentorship_goals to authenticated;
grant update on public.mentor_profiles to authenticated;
grant insert, update, delete on public.sponsorships, public.sponsorship_participants, public.volunteer_roles, public.volunteer_tasks, public.mentor_application_notes to authenticated;

-- ---------- reminders / expiry schedule (pg_cron, if available) ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('daira-expire-unpaid-bookings', '17 * * * *', 'select public.expire_unpaid_bookings()');
  else
    raise notice 'pg_cron is not available: run  select cron.schedule(''daira-expire-unpaid-bookings'', ''17 * * * *'', ''select public.expire_unpaid_bookings()'');  once it is enabled.';
  end if;
exception when others then
  raise notice 'Could not schedule expiry automatically (%). Run public.expire_unpaid_bookings() hourly yourself.', sqlerrm;
end $$;

-- ---------- Function lockdown (same block as 0006/0007; mandatory after adding functions) ----------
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
grant execute on function public.is_admin() to anon;
