-- =====================================================================================
-- 0013  Contact requests (inbox), blog CMS and analytics
--
-- * Anyone can send a message through submit_contact(); it is rate limited and has a honeypot. Only administrators read the inbox.
--   DAIRA cannot send email from the database: staff reply from their own mail and record it here.
-- * Blog posts are public only when published. Coordinators may write drafts; only an administrator can publish.
--   Post text is stored as plain text (blank line = paragraph, "## " = heading, "- " = bullet) and is never rendered as HTML.
-- * admin_analytics() reports only real rows in the database. Nothing is estimated.
-- =====================================================================================
create type public.contact_status as enum ('new','open','replied','closed','spam');
create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  topic text not null check (topic in ('general','students','mentors','partnership','assistance','press','technical','safeguarding')),
  message text not null check (char_length(btrim(message)) between 10 and 4000),
  status public.contact_status not null default 'new',
  assigned_to uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index contact_status_idx on public.contact_requests(status, created_at desc);
create table public.contact_notes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.contact_requests(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);
create table public.contact_limits (       -- rate-limit ledger; holds a one-way hash, never the address itself
  id bigint generated always as identity primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
create index contact_limits_idx on public.contact_limits(key_hash, created_at);

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  excerpt text check (char_length(excerpt) <= 300),
  body text not null default '' check (char_length(body) <= 60000),
  cover_url text check (cover_url is null or cover_url ~ '^https://'),
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  seo_title text check (char_length(seo_title) <= 120),
  seo_description text check (char_length(seo_description) <= 320),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blog_pub_idx on public.blog_posts(status, published_at desc);
create trigger blog_updated before update on public.blog_posts for each row execute function public.set_updated_at();

create or replace function public.guard_blog_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := coalesce(new.author_id, auth.uid());
    if auth.uid() is not null and not public.is_admin() then new.author_id := auth.uid(); end if;
    select full_name into new.author_name from public.profiles where id = new.author_id;
    new.author_name := coalesce(new.author_name, '');
    if auth.uid() is not null and not public.is_admin() then new.status := 'draft'; new.published_at := null; end if;
  else
    new.author_id := old.author_id; new.author_name := old.author_name;
    if auth.uid() is not null and not public.is_admin() and (new.status is distinct from old.status or new.published_at is distinct from old.published_at) then
      raise exception 'Only an administrator can publish or archive a post.';
    end if;
    if auth.uid() is not null and not public.is_admin() and old.status = 'published' then raise exception 'A published post can be edited only by an administrator.'; end if;
  end if;
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  if new.status = 'draft' then new.published_at := null; end if;
  return new;
end $$;
create trigger guard_blog before insert or update on public.blog_posts for each row execute function public.guard_blog_post();

alter table public.contact_requests enable row level security;
alter table public.contact_notes enable row level security;
alter table public.contact_limits enable row level security;
alter table public.blog_posts enable row level security;
create policy cr_admin on public.contact_requests for select to authenticated using (public.is_admin());
create policy cr_admin_upd on public.contact_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cn_admin on public.contact_notes for all to authenticated using (public.is_admin()) with check (public.is_admin() and author_id = auth.uid());
create policy blog_read_public on public.blog_posts for select to anon using (status = 'published');
create policy blog_read on public.blog_posts for select to authenticated using (status = 'published' or public.is_admin() or (author_id = auth.uid() and public.is_staff()));
create policy blog_ins on public.blog_posts for insert to authenticated with check (public.is_staff());
create policy blog_upd on public.blog_posts for update to authenticated using (public.is_admin() or (author_id = auth.uid() and public.is_staff() and status <> 'published')) with check (public.is_admin() or (author_id = auth.uid() and public.is_staff()));
create policy blog_del on public.blog_posts for delete to authenticated using (public.is_admin() or (author_id = auth.uid() and public.is_staff() and status = 'draft'));
grant select on public.contact_requests, public.contact_notes to authenticated;
grant update (status, assigned_to, replied_at) on public.contact_requests to authenticated;
grant insert on public.contact_notes to authenticated;
grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;

create or replace function public.submit_contact(p_name text, p_email text, p_topic text, p_message text, p_website text default null) returns text
language plpgsql security definer set search_path = public as $$
declare ref text; h text; recent int; total int; uid uuid := auth.uid();
begin
  if coalesce(p_website, '') <> '' then return 'DC-RECEIVED'; end if;          -- honeypot: bots fill hidden fields; pretend success
  h := md5(lower(btrim(coalesce(p_email, ''))));
  select count(*) into recent from public.contact_limits where key_hash = h and created_at > now() - interval '1 hour';
  select count(*) into total from public.contact_limits where created_at > now() - interval '1 hour';
  if recent >= 3 then raise exception 'You have sent several messages recently. Please wait a while before sending another.'; end if;
  if total >= 200 then raise exception 'We are receiving a lot of messages right now. Please try again later.'; end if;
  ref := 'DC-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  begin
    insert into public.contact_requests(reference, user_id, name, email, topic, message) values (ref, uid, p_name, btrim(p_email), p_topic, p_message);
  exception when check_violation then raise exception 'Please check your name, email address and message (at least 10 characters).';
  end;
  insert into public.contact_limits(key_hash) values (h);
  delete from public.contact_limits where created_at < now() - interval '2 days';
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'New contact request', ref, '/app/manage');
  return ref;
end $$;

create or replace function public.admin_analytics() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cur text;
begin
  if not public.is_admin() then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'generated_at', now(),
    'members', jsonb_build_object('total', (select count(*) from public.profiles), 'students', (select count(*) from public.profiles where role = 'student'),
      'by_role', coalesce((select jsonb_object_agg(role, n) from (select role, count(*) n from public.profiles group by role) z), '{}')),
    'signups_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'n', n) order by m) from (select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) n from public.profiles where created_at > now() - interval '12 months' group by 1) z), '[]'),
    'plan_distribution', coalesce((select jsonb_agg(jsonb_build_object('plan', name, 'active', n) order by rank) from (select p.name, p.rank, count(m.id) filter (where m.status = 'active' and (m.expires_at is null or m.expires_at > now())) n from public.plans p left join public.memberships m on m.plan_id = p.id group by p.id) z), '[]'),
    'memberships_by_source', coalesce((select jsonb_object_agg(source, n) from (select source, count(*) n from public.memberships where status = 'active' group by source) z), '{}'),
    'revenue_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'currency', c, 'received', r, 'payments', n) order by m, c) from (select to_char(date_trunc('month', verified_at), 'YYYY-MM') m, currency c, sum(received_amount) r, count(*) n from public.payments where status = 'verified' and verified_at > now() - interval '12 months' group by 1, 2) z), '[]'),
    'payments_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.payments group by status) z), '{}'),
    'assistance', jsonb_build_object('by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.dfap_applications group by status) z), '{}'),
      'by_decision_percent', coalesce((select jsonb_object_agg(approved_percent::text, n) from (select approved_percent, count(*) n from public.dfap_applications where decision in ('approved','partially_approved') group by 1) z), '{}'),
      'pools', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'currency', p.currency, 'total', p.total_amount, 'spent', coalesce(a.s, 0), 'memberships', coalesce(a.n, 0))) from public.dfap_pools p left join (select pool_id, sum(expenditure) s, count(*) n from public.dfap_allocations group by pool_id) a on a.pool_id = p.id), '[]')),
    'mentoring', jsonb_build_object('by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.mentorship_bookings group by status) z), '{}'),
      'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'n', n) order by m) from (select to_char(date_trunc('month', starts_at), 'YYYY-MM') m, count(*) n from public.mentorship_bookings where status in ('confirmed','completed') and starts_at > now() - interval '12 months' group by 1) z), '[]')),
    'learning', jsonb_build_object('enrolments', (select count(*) from public.course_enrollments), 'completed', (select count(*) from public.course_enrollments where completed_at is not null), 'published_courses', (select count(*) from public.courses where status = 'published')),
    'feature_usage', coalesce((select jsonb_agg(jsonb_build_object('feature', coalesce(f.name, z.feature_key), 'uses', z.n) order by z.n desc) from (select feature_key, sum(units) n from public.usage_events where created_at > now() - interval '30 days' group by 1) z left join public.features f on f.key = z.feature_key), '[]'),
    'contact', jsonb_build_object('open', (select count(*) from public.contact_requests where status in ('new','open')), 'total', (select count(*) from public.contact_requests)));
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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
  end if;
end $$;
