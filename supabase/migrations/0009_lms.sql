-- 0009: Learning Management System.
-- Courses -> modules -> lessons, enrolment, progress, quizzes (auto-graded on the server), assignments (instructor
-- graded), announcements, discussions, learning paths, certificates with public verification, instructor analytics.
--
-- Rules enforced in the database:
--  * Lesson content is visible only to enrolled learners and the course's teachers (plus lessons flagged as previews).
--  * Quiz answer keys live in a separate table that learners cannot read; grading happens in submit_attempt().
--  * A lesson is never completed by merely opening it. Completion rules per lesson kind:
--      text/video/audio/pdf/presentation/link : the learner marks it complete
--      discussion : the learner has posted in the course discussion
--      live       : the host has verified the learner's attendance
--      quiz       : the learner passed the quiz        assignment : the submission was graded at or above the pass mark
--  * A certificate is issued only by claim_certificate() after every mandatory lesson is complete.
--  * Only an administrator (or the coordinator of the course's programme) can publish a course. Teachers can draft and
--    submit for review.
--  * Certificate verification is public but returns only name, course title, issue date and validity.

create type public.course_status as enum ('draft','in_review','published','scheduled','archived','suspended');
create type public.course_type as enum ('self_paced','instructor_led','cohort','mentor_led','live_workshop','blended','institutional');
create type public.lesson_kind as enum ('text','video','audio','pdf','presentation','link','quiz','assignment','live','discussion');
create type public.enrol_status as enum ('pending','enrolled','completed','withdrawn','suspended');
create type public.question_kind as enum ('single','multiple','true_false','short_answer');

-- ---------- courses ----------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  short_description text check (char_length(short_description) <= 300),
  description text check (char_length(description) <= 10000),
  category text,
  level text not null default 'beginner' check (level in ('beginner','intermediate','advanced')),
  objectives text[] not null default '{}',
  prerequisites text check (char_length(prerequisites) <= 1000),
  duration_hours numeric(6,1) check (duration_hours is null or duration_hours >= 0),
  language text not null default 'en',
  course_type public.course_type not null default 'self_paced',
  enrolment_mode text not null default 'open' check (enrolment_mode in ('open','request')),
  visibility text not null default 'members' check (visibility in ('members','programme')),
  programme_id uuid references public.programmes(id) on delete set null,
  starts_on date,
  ends_on date,
  certificate_enabled boolean not null default true,
  thumbnail_url text check (thumbnail_url is null or thumbnail_url ~* '^https://'),
  status public.course_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (visibility <> 'programme' or programme_id is not null)
);
create trigger courses_updated before update on public.courses for each row execute function public.set_updated_at();
create index courses_status_idx on public.courses(status);

create table public.course_instructors (
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'instructor' check (role in ('instructor','assistant')),
  primary key (course_id, user_id)
);

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  position int not null default 0
);
create index course_modules_idx on public.course_modules(course_id, position);

create table public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  module_id uuid not null references public.course_modules(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  kind public.lesson_kind not null default 'text',
  content text check (char_length(content) <= 50000),
  url text check (url is null or url ~* '^https://'),
  transcript text check (char_length(transcript) <= 50000),
  live_session_id uuid references public.live_sessions(id) on delete set null,
  duration_min int check (duration_min is null or duration_min >= 0),
  position int not null default 0,
  is_mandatory boolean not null default true,
  is_published boolean not null default true,
  is_preview boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger lessons_updated before update on public.course_lessons for each row execute function public.set_updated_at();
create index course_lessons_idx on public.course_lessons(module_id, position);
create index course_lessons_course_idx on public.course_lessons(course_id);

create table public.lesson_resources (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  url text not null check (url ~* '^https://')
);
create table public.lesson_revisions (
  id bigint generated always as identity primary key,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  title text, content text, changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

-- ---------- enrolment and progress ----------
create table public.course_enrollments (
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.enrol_status not null default 'enrolled',
  enrolled_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (course_id, user_id)
);
create index enrol_user_idx on public.course_enrollments(user_id);
create table public.lesson_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create table public.lesson_notes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 5000),
  bookmarked boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- ---------- assessments ----------
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.course_lessons(id) on delete cascade,
  pass_mark int not null default 60 check (pass_mark between 0 and 100),
  max_attempts int check (max_attempts is null or max_attempts > 0),
  time_limit_min int check (time_limit_min is null or time_limit_min > 0),
  shuffle boolean not null default false
);
create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  kind public.question_kind not null default 'single',
  prompt text not null check (char_length(prompt) between 1 and 2000),
  points int not null default 1 check (points > 0),
  explanation text check (char_length(explanation) <= 1000),
  position int not null default 0
);
create table public.assessment_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  position int not null default 0
);
create table public.question_keys (   -- the answers. Teachers only; never readable by learners.
  question_id uuid primary key references public.assessment_questions(id) on delete cascade,
  correct_option_ids uuid[] not null default '{}',
  accepted_answers text[] not null default '{}'
);
create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_no int not null,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score_pct numeric(5,2),
  passed boolean,
  result jsonb,
  unique (assessment_id, user_id, attempt_no)
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references public.course_lessons(id) on delete cascade,
  instructions text not null check (char_length(instructions) between 1 and 10000),
  due_at timestamptz,
  max_points int not null default 100 check (max_points > 0),
  pass_points int not null default 50 check (pass_points >= 0),
  rubric text check (char_length(rubric) <= 5000),
  check (pass_points <= max_points)
);
create table public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text check (char_length(body) <= 20000),
  link_url text check (link_url is null or link_url ~* '^https://'),
  status text not null default 'submitted' check (status in ('submitted','needs_revision','graded')),
  points int,
  feedback text check (char_length(feedback) <= 5000),
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  submitted_at timestamptz not null default now(),
  version int not null default 1,
  unique (assignment_id, user_id),
  check (body is not null or link_url is not null)
);

-- ---------- community ----------
create table public.course_announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 5000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.course_discussions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.course_discussions(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index discussions_idx on public.course_discussions(course_id, created_at);
create table public.course_feedback (
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1500),
  created_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

-- ---------- learning paths and certificates ----------
create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 3000),
  objectives text[] not null default '{}',
  is_published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.learning_path_courses (
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  position int not null default 0,
  primary key (path_id, course_id)
);
create table public.learning_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_no text not null unique,
  course_id uuid not null references public.courses(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  learner_name text not null,
  course_title text not null,
  issuer text not null default 'DAIRA',
  issued_at timestamptz not null default now(),
  revoked boolean not null default false,
  unique (course_id, user_id)
);

-- =====================================================================================
-- Helpers (security definer so policies do not recurse)
-- =====================================================================================
create or replace function public.can_publish_course(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.courses x where x.id = c and x.programme_id is not null and public.is_programme_manager(x.programme_id))
$$;
create or replace function public.can_teach(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_publish_course(c) or exists (select 1 from public.course_instructors i where i.course_id = c and i.user_id = auth.uid())
$$;
create or replace function public.is_enrolled(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.course_enrollments e where e.course_id = c and e.user_id = auth.uid() and e.status in ('enrolled','completed'))
$$;
create or replace function public.can_view_course(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_teach(c) or exists (
    select 1 from public.courses x where x.id = c and x.status = 'published'
      and (x.visibility = 'members' or public.is_programme_member(x.programme_id)))
$$;
create or replace function public.lesson_course(l uuid) returns uuid language sql stable security definer set search_path = public as $$ select course_id from public.course_lessons where id = l $$;
create or replace function public.assessment_course(a uuid) returns uuid language sql stable security definer set search_path = public as $$
  select l.course_id from public.assessments s join public.course_lessons l on l.id = s.lesson_id where s.id = a $$;
create or replace function public.question_course(q uuid) returns uuid language sql stable security definer set search_path = public as $$
  select l.course_id from public.assessment_questions qq join public.assessments s on s.id = qq.assessment_id join public.course_lessons l on l.id = s.lesson_id where qq.id = q $$;
create or replace function public.assignment_course(a uuid) returns uuid language sql stable security definer set search_path = public as $$
  select l.course_id from public.assignments s join public.course_lessons l on l.id = s.lesson_id where s.id = a $$;

-- ---------- triggers ----------
create or replace function public.guard_course() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    if auth.uid() is not null and not public.is_admin() then
      if new.programme_id is null or not public.is_programme_manager(new.programme_id) then new.status := 'draft'; end if;
    end if;
    return new;
  end if;
  if new.status <> old.status and auth.uid() is not null and not public.can_publish_course(old.id) and new.status not in ('draft','in_review') then
    raise exception 'Only an administrator or the programme coordinator can publish, schedule, archive or suspend a course. Submit it for review instead.';
  end if;
  if auth.uid() is not null and not public.can_publish_course(old.id) and old.status in ('published','scheduled','suspended') and new.status = old.status then
    -- teachers can keep editing a live course's details but cannot change who can see it
    new.visibility := old.visibility; new.programme_id := old.programme_id;
  end if;
  if new.status = 'published' and old.status <> 'published' then new.published_at := now(); end if;
  new.created_by := old.created_by;
  return new;
end $$;
create trigger courses_guard before insert or update on public.courses for each row execute function public.guard_course();

create or replace function public.course_creator_is_instructor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null then insert into public.course_instructors(course_id, user_id) values (new.id, new.created_by) on conflict do nothing; end if;
  return new;
end $$;
create trigger courses_creator after insert on public.courses for each row execute function public.course_creator_is_instructor();

create or replace function public.log_lesson_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.content is distinct from new.content or old.title is distinct from new.title then
    insert into public.lesson_revisions(lesson_id, title, content, changed_by) values (old.id, old.title, old.content, auth.uid());
  end if;
  return new;
end $$;
create trigger lessons_revision before update on public.course_lessons for each row execute function public.log_lesson_revision();

create or replace function public.guard_discussion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid(); new.is_hidden := false;
    if (select count(*) from public.course_discussions where user_id = new.user_id and created_at > now() - interval '1 minute') >= 10 then
      raise exception 'You are posting too quickly. Please wait a moment.'; end if;
    if new.parent_id is not null and not exists (select 1 from public.course_discussions p where p.id = new.parent_id and p.course_id = new.course_id) then
      raise exception 'That thread is in a different course.'; end if;
  else
    new.body := old.body; new.user_id := old.user_id; new.course_id := old.course_id; new.parent_id := old.parent_id; new.created_at := old.created_at;
  end if;
  return new;
end $$;
create trigger discussions_guard before insert or update on public.course_discussions for each row execute function public.guard_discussion();

-- =====================================================================================
-- Row level security
-- =====================================================================================
do $$ declare t text; begin
  foreach t in array array['courses','course_instructors','course_modules','course_lessons','lesson_resources','lesson_revisions','course_enrollments','lesson_progress','lesson_notes',
    'assessments','assessment_questions','assessment_options','question_keys','assessment_attempts','assignments','assignment_submissions','course_announcements','course_discussions',
    'course_feedback','learning_paths','learning_path_courses','learning_certificates'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

create policy courses_select on public.courses for select to authenticated using (public.can_view_course(id));
create policy courses_insert on public.courses for insert to authenticated with check (created_by = auth.uid() and (public.is_staff() or public.is_approved_mentor()));
create policy courses_update on public.courses for update to authenticated using (public.can_teach(id)) with check (public.can_teach(id));
create policy courses_delete on public.courses for delete to authenticated using (public.can_publish_course(id) and status = 'draft');

create policy ci_select on public.course_instructors for select to authenticated using (public.can_view_course(course_id));
create policy ci_manage on public.course_instructors for all to authenticated using (public.can_publish_course(course_id) or exists (select 1 from public.courses c where c.id = course_id and c.created_by = auth.uid()))
  with check (public.can_publish_course(course_id) or exists (select 1 from public.courses c where c.id = course_id and c.created_by = auth.uid()));

create policy cm_select on public.course_modules for select to authenticated using (public.can_view_course(course_id));
create policy cm_write on public.course_modules for all to authenticated using (public.can_teach(course_id)) with check (public.can_teach(course_id));

create policy cl_select on public.course_lessons for select to authenticated
  using (public.can_teach(course_id) or (is_published and public.can_view_course(course_id) and (is_preview or public.is_enrolled(course_id))));
create policy cl_write on public.course_lessons for all to authenticated using (public.can_teach(course_id)) with check (public.can_teach(course_id) and public.can_teach((select m.course_id from public.course_modules m where m.id = module_id)));
create policy lres_select on public.lesson_resources for select to authenticated using (exists (select 1 from public.course_lessons l where l.id = lesson_id));
create policy lres_write on public.lesson_resources for all to authenticated using (public.can_teach(public.lesson_course(lesson_id))) with check (public.can_teach(public.lesson_course(lesson_id)));
create policy lrev_select on public.lesson_revisions for select to authenticated using (public.can_teach(public.lesson_course(lesson_id)));

create policy enr_select on public.course_enrollments for select to authenticated using (user_id = auth.uid() or public.can_teach(course_id));
create policy lp_select on public.lesson_progress for select to authenticated using (user_id = auth.uid() or public.can_teach(course_id));
create policy ln_own on public.lesson_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from public.course_lessons l where l.id = lesson_id));

create policy as_select on public.assessments for select to authenticated using (exists (select 1 from public.course_lessons l where l.id = lesson_id));
create policy as_write on public.assessments for all to authenticated using (public.can_teach(public.lesson_course(lesson_id))) with check (public.can_teach(public.lesson_course(lesson_id)));
create policy aq_select on public.assessment_questions for select to authenticated using (exists (select 1 from public.assessments a where a.id = assessment_id));
create policy aq_write on public.assessment_questions for all to authenticated using (public.can_teach(public.assessment_course(assessment_id))) with check (public.can_teach(public.assessment_course(assessment_id)));
create policy ao_select on public.assessment_options for select to authenticated using (exists (select 1 from public.assessment_questions q where q.id = question_id));
create policy ao_write on public.assessment_options for all to authenticated using (public.can_teach(public.question_course(question_id))) with check (public.can_teach(public.question_course(question_id)));
create policy qk_teach on public.question_keys for all to authenticated using (public.can_teach(public.question_course(question_id))) with check (public.can_teach(public.question_course(question_id)));
create policy att_select on public.assessment_attempts for select to authenticated using (user_id = auth.uid() or public.can_teach(public.assessment_course(assessment_id)));

create policy asg_select on public.assignments for select to authenticated using (exists (select 1 from public.course_lessons l where l.id = lesson_id));
create policy asg_write on public.assignments for all to authenticated using (public.can_teach(public.lesson_course(lesson_id))) with check (public.can_teach(public.lesson_course(lesson_id)));
create policy sub_select on public.assignment_submissions for select to authenticated using (user_id = auth.uid() or public.can_teach(public.assignment_course(assignment_id)));

create policy ann_select on public.course_announcements for select to authenticated using (public.is_enrolled(course_id) or public.can_teach(course_id));
create policy ann_write on public.course_announcements for all to authenticated using (public.can_teach(course_id)) with check (public.can_teach(course_id) and created_by = auth.uid());
create policy disc_select on public.course_discussions for select to authenticated using ((public.is_enrolled(course_id) and (not is_hidden or user_id = auth.uid())) or public.can_teach(course_id));
create policy disc_insert on public.course_discussions for insert to authenticated with check (public.is_enrolled(course_id) or public.can_teach(course_id));
create policy disc_update on public.course_discussions for update to authenticated using (public.can_teach(course_id)) with check (public.can_teach(course_id));
create policy disc_delete on public.course_discussions for delete to authenticated using (user_id = auth.uid() or public.can_teach(course_id));
create policy fb_select on public.course_feedback for select to authenticated using (user_id = auth.uid() or public.can_teach(course_id));
create policy fb_insert on public.course_feedback for insert to authenticated with check (user_id = auth.uid() and public.is_enrolled(course_id));
create policy fb_update on public.course_feedback for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_enrolled(course_id));

create policy lpath_select on public.learning_paths for select to authenticated using (is_published or public.is_staff());
create policy lpath_admin on public.learning_paths for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy lpc_select on public.learning_path_courses for select to authenticated using (exists (select 1 from public.learning_paths p where p.id = path_id));
create policy lpc_admin on public.learning_path_courses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cert_select on public.learning_certificates for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- =====================================================================================
-- Functions
-- =====================================================================================
create or replace function public.course_outline(c uuid)
returns table(module_id uuid, module_title text, module_pos int, lesson_id uuid, title text, kind public.lesson_kind, duration_min int, lesson_pos int, is_mandatory boolean, is_preview boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_course(c) then return; end if;
  return query
    select m.id, m.title, m.position, l.id, l.title, l.kind, l.duration_min, l.position, l.is_mandatory, l.is_preview
    from public.course_modules m left join public.course_lessons l on l.module_id = m.id and (l.is_published or public.can_teach(c))
    where m.course_id = c order by m.position, l.position;
end $$;

create or replace function public.enrol_in_course(c uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); co public.courses; st public.enrol_status; cur public.enrol_status;
begin
  if not exists (select 1 from public.profiles where id = uid and status = 'active') then raise exception 'Sign in to enrol.'; end if;
  select * into co from public.courses where id = c;
  if not found or co.status <> 'published' or not public.can_view_course(c) then raise exception 'This course is not open for enrolment.'; end if;
  if co.ends_on is not null and co.ends_on < current_date then raise exception 'This course has ended.'; end if;
  select status into cur from public.course_enrollments where course_id = c and user_id = uid;
  if cur in ('enrolled','completed') then return cur::text; end if;
  if cur = 'suspended' then raise exception 'Your enrolment is suspended. Contact the instructor.'; end if;
  st := case when co.enrolment_mode = 'request' then 'pending' else 'enrolled' end;
  insert into public.course_enrollments(course_id, user_id, status) values (c, uid, st)
  on conflict (course_id, user_id) do update set status = excluded.status, enrolled_at = now() where public.course_enrollments.status in ('withdrawn','pending');
  if st = 'pending' then
    perform public.notify_users(array(select user_id from public.course_instructors where course_id = c), 'programmes', 'Enrolment request', co.title, '/app/teach');
  end if;
  return st::text;
end $$;

create or replace function public.review_enrolment(c uuid, u uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare co public.courses;
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  select * into co from public.courses where id = c;
  update public.course_enrollments set status = case when approve then 'enrolled' else 'withdrawn' end::public.enrol_status, enrolled_at = now() where course_id = c and user_id = u and status = 'pending';
  if not found then raise exception 'No pending request for that learner.'; end if;
  perform public.notify_users(array[u], 'programmes', case when approve then 'You are enrolled' else 'Enrolment request declined' end, co.title, '/app/courses/' || c);
end $$;

create or replace function public.set_enrolment_status(c uuid, u uuid, new_status public.enrol_status) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  if new_status not in ('enrolled','suspended','withdrawn') then raise exception 'Unsupported status.'; end if;
  update public.course_enrollments set status = new_status where course_id = c and user_id = u;
end $$;

create or replace function public.withdraw_from_course(c uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.course_enrollments set status = 'withdrawn' where course_id = c and user_id = auth.uid() and status in ('pending','enrolled');
  if not found then raise exception 'You are not enrolled in a way that can be withdrawn.'; end if;
end $$;

-- Marks a lesson complete if (and only if) its completion rule is met. Internal.
create or replace function public._mark_lesson(l uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare lc public.course_lessons; total int; done int; co public.courses;
begin
  select * into lc from public.course_lessons where id = l;
  insert into public.lesson_progress(user_id, lesson_id, course_id) values (u, l, lc.course_id) on conflict do nothing;
  select count(*) into total from public.course_lessons where course_id = lc.course_id and is_published and is_mandatory;
  select count(*) into done from public.course_lessons x join public.lesson_progress p on p.lesson_id = x.id and p.user_id = u
    where x.course_id = lc.course_id and x.is_published and x.is_mandatory;
  if total > 0 and done >= total then
    update public.course_enrollments set status = 'completed', completed_at = coalesce(completed_at, now()) where course_id = lc.course_id and user_id = u and status = 'enrolled';
    if found then
      select * into co from public.courses where id = lc.course_id;
      perform public.notify_users(array[u], 'programmes', 'Course completed', case when co.certificate_enabled then co.title || ': you can now claim your certificate.' else co.title end, '/app/courses/' || co.id);
    end if;
  end if;
end $$;

create or replace function public.complete_lesson(l uuid) returns void
language plpgsql security definer set search_path = public as $$
declare lc public.course_lessons; uid uuid := auth.uid();
begin
  select * into lc from public.course_lessons where id = l and is_published;
  if not found or not public.is_enrolled(lc.course_id) then raise exception 'You are not enrolled in this course.'; end if;
  if lc.kind = 'quiz' then raise exception 'Pass the quiz to complete this lesson.'; end if;
  if lc.kind = 'assignment' then raise exception 'This lesson is completed when your assignment is graded as passed.'; end if;
  if lc.kind = 'live' and not exists (select 1 from public.live_session_attendance a where a.session_id = lc.live_session_id and a.user_id = uid and a.verified) then
    raise exception 'This lesson is completed once the host has confirmed your attendance.'; end if;
  if lc.kind = 'discussion' and not exists (select 1 from public.course_discussions d where d.course_id = lc.course_id and d.user_id = uid) then
    raise exception 'Post in the course discussion to complete this lesson.'; end if;
  perform public._mark_lesson(l, uid);
end $$;

create or replace function public.uncomplete_lesson(l uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.lesson_progress p using public.course_lessons x where p.lesson_id = l and p.user_id = auth.uid() and x.id = l and x.kind not in ('quiz','assignment','live');
end $$;

-- ---- quizzes ----
create or replace function public.start_attempt(a uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.assessments; open_att public.assessment_attempts; n int; new_id uuid;
begin
  select * into s from public.assessments where id = a;
  if not found or not public.is_enrolled(public.assessment_course(a)) then raise exception 'You are not enrolled in this course.'; end if;
  select * into open_att from public.assessment_attempts where assessment_id = a and user_id = uid and submitted_at is null order by started_at desc limit 1;
  if found and (s.time_limit_min is null or open_att.started_at + make_interval(mins => s.time_limit_min) + interval '30 seconds' > now()) then return open_att.id; end if;
  if found then update public.assessment_attempts set submitted_at = now(), score_pct = 0, passed = false, result = '{"expired":true}' where id = open_att.id; end if;
  select count(*) into n from public.assessment_attempts where assessment_id = a and user_id = uid;
  if s.max_attempts is not null and n >= s.max_attempts then raise exception 'You have used all % attempts.', s.max_attempts; end if;
  if not exists (select 1 from public.assessment_questions where assessment_id = a) then raise exception 'This quiz has no questions yet.'; end if;
  insert into public.assessment_attempts(assessment_id, user_id, attempt_no) values (a, uid, n + 1) returning id into new_id;
  return new_id;
end $$;

-- answers: { "<question uuid>": ["<option uuid>", ...] }  or  { "<question uuid>": "free text" }
create or replace function public.submit_attempt(att uuid, answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare at public.assessment_attempts; s public.assessments; q record; k public.question_keys; given jsonb; ok boolean; earned int := 0; total int := 0; res jsonb := '[]'; pct numeric; pass boolean; lid uuid;
begin
  select * into at from public.assessment_attempts where id = att for update;
  if not found or at.user_id <> auth.uid() then raise exception 'Not allowed.'; end if;
  if at.submitted_at is not null then raise exception 'This attempt was already submitted.'; end if;
  select * into s from public.assessments where id = at.assessment_id;
  if s.time_limit_min is not null and now() > at.started_at + make_interval(mins => s.time_limit_min) + interval '30 seconds' then raise exception 'Time is up for this attempt.'; end if;
  for q in select * from public.assessment_questions where assessment_id = at.assessment_id order by position loop
    select * into k from public.question_keys where question_id = q.id;
    given := answers -> q.id::text; ok := false; total := total + q.points;
    if q.kind = 'short_answer' then
      ok := jsonb_typeof(given) = 'string' and exists (select 1 from unnest(coalesce(k.accepted_answers,'{}')) x where lower(btrim(x)) = lower(btrim(given #>> '{}')));
    elsif jsonb_typeof(given) = 'array' then
      ok := coalesce(k.correct_option_ids, '{}') <> '{}' and (select coalesce(array_agg(v::uuid order by v::uuid), '{}') from jsonb_array_elements_text(given) v) = (select array_agg(x order by x) from unnest(k.correct_option_ids) x);
    end if;
    if ok then earned := earned + q.points; end if;
    res := res || jsonb_build_object('question_id', q.id, 'correct', ok, 'explanation', q.explanation);
  end loop;
  pct := case when total = 0 then 0 else round(earned * 100.0 / total, 2) end;
  pass := pct >= s.pass_mark;
  update public.assessment_attempts set submitted_at = now(), score_pct = pct, passed = pass, result = jsonb_build_object('questions', res, 'earned', earned, 'total', total) where id = att;
  if pass then select lesson_id into lid from public.assessments where id = at.assessment_id; perform public._mark_lesson(lid, at.user_id); end if;
  return jsonb_build_object('score_pct', pct, 'passed', pass, 'pass_mark', s.pass_mark, 'questions', res);
end $$;

-- ---- assignments ----
create or replace function public.submit_assignment(a uuid, p_body text, p_link text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); asg public.assignments; ex public.assignment_submissions; sid uuid;
begin
  select * into asg from public.assignments where id = a;
  if not found or not public.is_enrolled(public.assignment_course(a)) then raise exception 'You are not enrolled in this course.'; end if;
  if asg.due_at is not null and asg.due_at < now() then raise exception 'The deadline for this assignment has passed.'; end if;
  if coalesce(btrim(p_body),'') = '' and coalesce(btrim(p_link),'') = '' then raise exception 'Write your answer or add a link.'; end if;
  select * into ex from public.assignment_submissions where assignment_id = a and user_id = uid;
  if found and ex.status = 'graded' then raise exception 'This assignment has been graded. Ask your instructor to request a revision if you need to resubmit.'; end if;
  insert into public.assignment_submissions(assignment_id, user_id, body, link_url) values (a, uid, nullif(btrim(p_body),''), nullif(btrim(p_link),''))
  on conflict (assignment_id, user_id) do update set body = excluded.body, link_url = excluded.link_url, status = 'submitted', submitted_at = now(), version = public.assignment_submissions.version + 1
  returning id into sid;
  perform public.notify_users(array(select user_id from public.course_instructors where course_id = public.assignment_course(a)), 'programmes', 'New assignment submission', null, '/app/teach');
  return sid;
end $$;

create or replace function public.grade_assignment(sub uuid, p_points int, p_feedback text, revision boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare s public.assignment_submissions; asg public.assignments; lid uuid;
begin
  select * into s from public.assignment_submissions where id = sub for update;
  if not found then raise exception 'Submission not found.'; end if;
  select * into asg from public.assignments where id = s.assignment_id;
  if not public.can_teach(public.assignment_course(s.assignment_id)) then raise exception 'Not allowed.'; end if;
  if revision then
    update public.assignment_submissions set status = 'needs_revision', feedback = left(p_feedback, 5000), graded_by = auth.uid(), graded_at = now() where id = sub;
  else
    if p_points is null or p_points < 0 or p_points > asg.max_points then raise exception 'Points must be between 0 and %.', asg.max_points; end if;
    update public.assignment_submissions set status = 'graded', points = p_points, feedback = left(p_feedback, 5000), graded_by = auth.uid(), graded_at = now() where id = sub;
    if p_points >= asg.pass_points then perform public._mark_lesson(asg.lesson_id, s.user_id); end if;
  end if;
  perform public.notify_users(array[s.user_id], 'programmes', case when revision then 'Revision requested' else 'Your assignment was graded' end, left(p_feedback, 120), '/app/courses');
end $$;

-- ---- announcements, certificates, stats ----
create or replace function public.post_course_announcement(c uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare co public.courses;
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  select * into co from public.courses where id = c;
  insert into public.course_announcements(course_id, title, body, created_by) values (c, p_title, p_body, auth.uid());
  perform public.notify_users(array(select user_id from public.course_enrollments where course_id = c and status in ('enrolled','completed')), 'programmes', co.title || ': ' || p_title, left(p_body, 140), '/app/courses/' || c);
end $$;

create or replace function public.claim_certificate(c uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); co public.courses; no text; nm text; total int; done int;
begin
  select * into co from public.courses where id = c;
  if not found or not co.certificate_enabled then raise exception 'This course does not issue certificates.'; end if;
  select certificate_no into no from public.learning_certificates where course_id = c and user_id = uid and not revoked;
  if no is not null then return no; end if;
  if not exists (select 1 from public.course_enrollments where course_id = c and user_id = uid and status in ('enrolled','completed')) then raise exception 'You are not enrolled in this course.'; end if;
  select count(*) into total from public.course_lessons where course_id = c and is_published and is_mandatory;
  select count(*) into done from public.course_lessons x join public.lesson_progress p on p.lesson_id = x.id and p.user_id = uid where x.course_id = c and x.is_published and x.is_mandatory;
  if total = 0 or done < total then raise exception 'Complete every mandatory lesson first (% of % done).', done, total; end if;
  select full_name into nm from public.profiles where id = uid;
  no := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.learning_certificates(certificate_no, course_id, user_id, learner_name, course_title) values (no, c, uid, coalesce(nullif(nm,''),'Learner'), co.title);
  return no;
end $$;

-- Public. Exposes only the minimum needed to confirm a certificate is genuine.
create or replace function public.verify_certificate(code text)
returns table(valid boolean, learner_name text, course_title text, issued_on date, issuer text)
language sql stable security definer set search_path = public as $$
  select not c.revoked, c.learner_name, c.course_title, c.issued_at::date, c.issuer from public.learning_certificates c where c.certificate_no = upper(btrim(code))
$$;

create or replace function public.revoke_certificate(code text, do_revoke boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can revoke certificates.'; end if;
  update public.learning_certificates set revoked = do_revoke where certificate_no = upper(btrim(code));
  if not found then raise exception 'Certificate not found.'; end if;
end $$;

create or replace function public.my_courses()
returns table(course_id uuid, title text, enrol_status public.enrol_status, done int, total int, completed_at timestamptz, certificate_no text)
language sql stable security definer set search_path = public as $$
  select e.course_id, c.title, e.status,
    (select count(*)::int from public.lesson_progress p join public.course_lessons l on l.id = p.lesson_id where p.user_id = e.user_id and l.course_id = e.course_id and l.is_published),
    (select count(*)::int from public.course_lessons l where l.course_id = e.course_id and l.is_published),
    e.completed_at,
    (select cc.certificate_no from public.learning_certificates cc where cc.course_id = e.course_id and cc.user_id = e.user_id and not cc.revoked)
  from public.course_enrollments e join public.courses c on c.id = e.course_id where e.user_id = auth.uid() and e.status <> 'withdrawn' order by e.enrolled_at desc
$$;

-- Aggregate analytics for the course's teachers. No individual learner is exposed here.
create or replace function public.course_stats(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare enrolled int; completed int; pending int; res jsonb;
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  select count(*) filter (where status in ('enrolled','completed')), count(*) filter (where status = 'completed'), count(*) filter (where status = 'pending') into enrolled, completed, pending from public.course_enrollments where course_id = c;
  res := jsonb_build_object('enrolled', enrolled, 'completed', completed, 'pending', pending,
    'completion_rate', case when enrolled = 0 then null else round(completed * 100.0 / enrolled, 1) end,
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'completed', (select count(*) from public.lesson_progress p where p.lesson_id = l.id)) order by m.position, l.position)
                         from public.course_lessons l join public.course_modules m on m.id = l.module_id where l.course_id = c and l.is_published), '[]'),
    'avg_quiz_pct', (select round(avg(a.score_pct), 1) from public.assessment_attempts a join public.assessments s on s.id = a.assessment_id join public.course_lessons l on l.id = s.lesson_id where l.course_id = c and a.submitted_at is not null),
    'submissions', (select count(*) from public.assignment_submissions s join public.assignments g on g.id = s.assignment_id join public.course_lessons l on l.id = g.lesson_id where l.course_id = c),
    'graded', (select count(*) from public.assignment_submissions s join public.assignments g on g.id = s.assignment_id join public.course_lessons l on l.id = g.lesson_id where l.course_id = c and s.status = 'graded'),
    'avg_rating', (select round(avg(rating), 1) from public.course_feedback where course_id = c),
    'ratings', (select count(*) from public.course_feedback where course_id = c));
  return res;
end $$;

-- Teacher roster. Names come from here because profiles are not directly readable by other members.
create or replace function public.course_learners(c uuid)
returns table(user_id uuid, full_name text, status public.enrol_status, enrolled_at timestamptz, done int, total int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  return query
    select e.user_id, coalesce(nullif(p.full_name,''),'Learner'), e.status, e.enrolled_at,
      (select count(*)::int from public.lesson_progress lp join public.course_lessons l on l.id = lp.lesson_id where lp.user_id = e.user_id and l.course_id = c and l.is_published),
      (select count(*)::int from public.course_lessons l where l.course_id = c and l.is_published)
    from public.course_enrollments e join public.profiles p on p.id = e.user_id where e.course_id = c order by e.enrolled_at desc;
end $$;

create or replace function public.course_submissions(c uuid)
returns table(id uuid, learner_name text, lesson_title text, body text, link_url text, status text, points int, max_points int, feedback text, version int, submitted_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_teach(c) then raise exception 'Not allowed.'; end if;
  return query
    select s.id, coalesce(nullif(p.full_name,''),'Learner'), l.title, s.body, s.link_url, s.status, s.points, g.max_points, s.feedback, s.version, s.submitted_at
    from public.assignment_submissions s join public.assignments g on g.id = s.assignment_id join public.course_lessons l on l.id = g.lesson_id join public.profiles p on p.id = s.user_id
    where l.course_id = c order by (s.status = 'submitted') desc, s.submitted_at desc;
end $$;

-- ---------- grants ----------
grant select on public.courses, public.course_instructors, public.course_modules, public.course_lessons, public.lesson_resources, public.lesson_revisions, public.course_enrollments,
  public.lesson_progress, public.lesson_notes, public.assessments, public.assessment_questions, public.assessment_options, public.question_keys, public.assessment_attempts, public.assignments,
  public.assignment_submissions, public.course_announcements, public.course_discussions, public.course_feedback, public.learning_paths, public.learning_path_courses, public.learning_certificates to authenticated;
grant insert, update, delete on public.courses, public.course_instructors, public.course_modules, public.course_lessons, public.lesson_resources, public.lesson_notes, public.assessments,
  public.assessment_questions, public.assessment_options, public.question_keys, public.assignments, public.course_announcements, public.course_discussions, public.course_feedback,
  public.learning_paths, public.learning_path_courses to authenticated;

-- ---------- Function lockdown (mandatory after adding functions; see 0006) ----------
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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;     -- the only public endpoint: confirms a certificate number
