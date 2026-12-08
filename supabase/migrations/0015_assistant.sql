-- =====================================================================================
-- 0015  DAIRA assistant (settings, knowledge, usage limits)
--
-- The assistant itself runs in the Supabase Edge Function `assistant` (supabase/functions/assistant), which holds the AI provider key
-- as a server-side secret. The database decides whether a request is allowed (enabled? daily limit? monthly budget?) and what
-- facts the assistant may use. It is OFF until an administrator enables it. It is not a counsellor and does not invent facts.
-- =====================================================================================
create table public.assistant_settings (
  id boolean primary key default true check (id),
  is_enabled boolean not null default false,
  model text not null default 'claude-haiku-5-5' check (char_length(model) between 3 and 80),
  daily_limit_per_user int not null default 20 check (daily_limit_per_user between 1 and 500),
  monthly_message_budget int not null default 5000 check (monthly_message_budget between 1 and 10000000),
  max_output_tokens int not null default 600 check (max_output_tokens between 100 and 4000),
  disclaimer text not null default 'I am an AI assistant, so I can make mistakes. Please check important details with the DAIRA team. I cannot give medical, legal or mental-health advice.' check (char_length(disclaimer) <= 500),
  extra_instructions text not null default '' check (char_length(extra_instructions) <= 3000),
  updated_at timestamptz not null default now()
);
insert into public.assistant_settings(id) values (true);
create trigger assistant_settings_updated before update on public.assistant_settings for each row execute function public.set_updated_at();

create table public.assistant_knowledge (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 10 and 4000),
  is_enabled boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);
create trigger assistant_knowledge_updated before update on public.assistant_knowledge for each row execute function public.set_updated_at();

create table public.assistant_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'started' check (status in ('started','answered','failed','crisis_redirect','blocked')),
  input_chars int not null default 0,
  output_chars int not null default 0,
  created_at timestamptz not null default now()
);
create index assistant_usage_user_idx on public.assistant_usage(user_id, created_at desc);
create index assistant_usage_time_idx on public.assistant_usage(created_at);

alter table public.assistant_settings enable row level security;
alter table public.assistant_knowledge enable row level security;
alter table public.assistant_usage enable row level security;
create policy aset_admin on public.assistant_settings for select to authenticated using (public.is_admin());
create policy aset_upd on public.assistant_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy aknow_all on public.assistant_knowledge for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ause_sel on public.assistant_usage for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select on public.assistant_settings, public.assistant_knowledge, public.assistant_usage to authenticated;
grant update on public.assistant_settings to authenticated;
grant insert, update, delete on public.assistant_knowledge to authenticated;

-- what the chat page needs to know (no secrets)
create or replace function public.assistant_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.assistant_settings; used int;
begin
  select * into s from public.assistant_settings;
  select count(*) into used from public.assistant_usage where user_id = auth.uid() and created_at > now() - interval '24 hours' and status <> 'blocked';
  return jsonb_build_object('enabled', s.is_enabled, 'disclaimer', s.disclaimer, 'daily_limit', s.daily_limit_per_user, 'remaining_today', greatest(s.daily_limit_per_user - used, 0));
end $$;

-- called by the edge function with the member's own token, once per question
create or replace function public.assistant_begin() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.assistant_settings; pr public.profiles; used int; month_used int; uid2 uuid;
begin
  select * into pr from public.profiles where id = uid and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'reason', 'Please sign in.'); end if;
  select * into s from public.assistant_settings;
  if not s.is_enabled then return jsonb_build_object('ok', false, 'reason', 'The assistant is not available yet.'); end if;
  select count(*) into used from public.assistant_usage where user_id = uid and created_at > now() - interval '24 hours' and status <> 'blocked';
  if used >= s.daily_limit_per_user then
    insert into public.assistant_usage(user_id, status) values (uid, 'blocked');
    return jsonb_build_object('ok', false, 'reason', 'You have reached today''s limit of ' || s.daily_limit_per_user || ' questions. Please come back tomorrow.');
  end if;
  select count(*) into month_used from public.assistant_usage where created_at > date_trunc('month', now()) and status <> 'blocked';
  if month_used >= s.monthly_message_budget then return jsonb_build_object('ok', false, 'reason', 'The assistant has reached its monthly limit. Please try again next month or contact the team.'); end if;
  insert into public.assistant_usage(user_id) values (uid) returning id into uid2;
  return jsonb_build_object('ok', true, 'usage_id', uid2, 'model', s.model, 'max_tokens', s.max_output_tokens, 'extra', s.extra_instructions, 'is_minor', pr.is_minor, 'role', pr.role,
    'knowledge', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'body', body) order by sort_order, title) from public.assistant_knowledge where is_enabled), '[]'));
end $$;

create or replace function public.assistant_finish(u uuid, p_status text, p_in int, p_out int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('answered','failed','crisis_redirect') then raise exception 'Unknown status.'; end if;
  update public.assistant_usage set status = p_status, input_chars = least(greatest(coalesce(p_in, 0), 0), 100000), output_chars = least(greatest(coalesce(p_out, 0), 0), 100000)
   where id = u and user_id = auth.uid() and status = 'started';
end $$;

create or replace function public.assistant_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'today', (select count(*) from public.assistant_usage where created_at > now() - interval '24 hours' and status <> 'blocked'),
    'this_month', (select count(*) from public.assistant_usage where created_at > date_trunc('month', now()) and status <> 'blocked'),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.assistant_usage where created_at > date_trunc('month', now()) group by 1) z), '{}'),
    'users_this_month', (select count(distinct user_id) from public.assistant_usage where created_at > date_trunc('month', now())));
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
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
  end if;
end $$;
