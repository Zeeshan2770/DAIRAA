-- =====================================================================================
-- 0032  Staff security: sign-in log and alerts, one-time recovery codes.
--  * staff_signins: one row per staff session (admin, coordinator). A NEW device or network raises an in-app notification
--    for the account owner and for every active admin, and an audit-log entry is written for every sign-in.
--    record_staff_signin() is called by the app once per session. security-alert (edge function) can also email.
--  * staff_recovery_codes: 10 single-use codes per staff member, stored only as SHA-256 hashes. A code lets a staff member
--    who lost their authenticator remove their old second factor (via the mfa-recovery edge function) and enrol a new one.
--    It can NOT sign anyone in on its own: the password is still required. Five wrong guesses per hour are refused.
--  * Neither table is readable by the browser directly, nor by the read-only database workspace (hashes).
-- =====================================================================================

create table public.staff_signins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id text not null,
  ip text check (char_length(ip) <= 80),
  user_agent text check (char_length(user_agent) <= 300),
  device_key text not null,
  is_new_device boolean not null default false,
  alert_emailed boolean not null default false,
  at timestamptz not null default now(),
  unique (user_id, session_id)
);
create index staff_signins_user_at on public.staff_signins(user_id, at desc);
alter table public.staff_signins enable row level security;
create policy staff_signins_read on public.staff_signins for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select on public.staff_signins to authenticated;

create table public.staff_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  unique (user_id, code_hash)
);
create table public.staff_recovery_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now(),
  ok boolean not null
);
create index staff_recovery_attempts_user_at on public.staff_recovery_attempts(user_id, at desc);
alter table public.staff_recovery_codes enable row level security;
alter table public.staff_recovery_attempts enable row level security;
revoke all on public.staff_recovery_codes, public.staff_recovery_attempts from anon, authenticated;

create function public._is_staff_user(u uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','coordinator') and status = 'active' from public.profiles where id = u), false)
$$;

create function public._hash_recovery(p_code text) returns text language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(lower(regexp_replace(coalesce(p_code,''), '[^0-9a-zA-Z]', '', 'g')), 'utf8')), 'hex')
$$;

-- Creates a fresh set of 10 codes (replacing any unused ones). Needs a session that passed the second factor.
create function public.generate_recovery_codes() returns text[] language plpgsql security definer set search_path = public as $$
declare codes text[] := '{}'; c text; i int;
begin
  if auth.uid() is null or not public._is_staff_user(auth.uid()) then raise exception 'Only staff can create recovery codes.'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'Sign in with your authenticator code first.'; end if;
  delete from public.staff_recovery_codes where user_id = auth.uid() and used_at is null;
  for i in 1..10 loop
    c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    c := substr(c,1,4) || '-' || substr(c,5,4) || '-' || substr(c,9,4) || '-' || substr(c,13,4);
    insert into public.staff_recovery_codes(user_id, code_hash) values (auth.uid(), public._hash_recovery(c));
    codes := codes || c;
  end loop;
  perform public._admin_log('security.recovery_codes_created', auth.uid()::text, '{}');
  return codes;
end $$;

create function public.recovery_codes_remaining() returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.staff_recovery_codes where user_id = auth.uid() and used_at is null
$$;

-- Used by the mfa-recovery edge function with the caller's own session. Returns true once and burns the code.
create function public.consume_recovery_code(p_code text) returns boolean language plpgsql security definer set search_path = public as $$
declare matched boolean := false; hit uuid; admins uuid[];
begin
  if auth.uid() is null or not public._is_staff_user(auth.uid()) then return false; end if;
  if (select count(*) from public.staff_recovery_attempts a where a.user_id = auth.uid() and not a.ok and a.at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many attempts. Please wait an hour and try again, or ask another administrator for help.';
  end if;
  select id into hit from public.staff_recovery_codes where user_id = auth.uid() and used_at is null and code_hash = public._hash_recovery(p_code) for update;
  if hit is not null then
    update public.staff_recovery_codes set used_at = now() where id = hit; matched := true;
  end if;
  insert into public.staff_recovery_attempts(user_id, ok) values (auth.uid(), matched);
  if matched then
    perform public._admin_log('security.mfa_reset_with_recovery_code', auth.uid()::text, '{}');
    select coalesce(array_agg(id), '{}') into admins from public.profiles where role = 'admin' and status = 'active';
    perform public.notify_users(admins || auth.uid(), 'administration', 'A recovery code was used', 'A staff member used a one-time recovery code to remove their authenticator. If this was not expected, contact them and review the audit log.', '/app/admin/audit');
  end if;
  return matched;
end $$;

-- Called once per staff session by the app (after the second factor). Idempotent per session.
create function public.record_staff_signin() returns jsonb language plpgsql security definer set search_path = public as $$
declare sid text := coalesce(auth.jwt() ->> 'session_id', auth.jwt() ->> 'iat', 'unknown'); hdr jsonb; v_ip text; v_ua text; dk text; fresh boolean; rid uuid; admins uuid[]; who text;
begin
  if auth.uid() is null or not public._is_staff_user(auth.uid()) then return jsonb_build_object('recorded', false); end if;
  begin hdr := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb; exception when others then hdr := '{}'; end;
  v_ip := nullif(btrim(split_part(coalesce(hdr ->> 'x-forwarded-for', hdr ->> 'cf-connecting-ip', ''), ',', 1)), '');
  v_ua := left(nullif(hdr ->> 'user-agent', ''), 300);
  dk := md5(coalesce(v_ip, '') || '|' || coalesce(v_ua, ''));
  if exists (select 1 from public.staff_signins where user_id = auth.uid() and session_id = sid) then return jsonb_build_object('recorded', false); end if;
  fresh := not exists (select 1 from public.staff_signins where user_id = auth.uid() and device_key = dk and at > now() - interval '90 days');
  insert into public.staff_signins(user_id, session_id, ip, user_agent, device_key, is_new_device) values (auth.uid(), sid, v_ip, v_ua, dk, fresh) returning id into rid;
  perform public._admin_log('security.staff_signin', auth.uid()::text, jsonb_build_object('new_device', fresh, 'ip', v_ip, 'user_agent', v_ua));
  -- The very first sign-in has no history to compare with, so it is recorded but does not alert anyone.
  if fresh and exists (select 1 from public.staff_signins where user_id = auth.uid() and id <> rid) then
    select full_name into who from public.profiles where id = auth.uid();
    select coalesce(array_agg(id), '{}') into admins from public.profiles where role = 'admin' and status = 'active';
    perform public.notify_users(admins || auth.uid(), 'administration', 'New sign-in to a staff account',
      coalesce(who, 'A staff member') || ' signed in from a device or network not seen in the last 90 days' || case when v_ip is not null then ' (' || v_ip || ')' else '' end || '. If this was not them, reset their access.', '/app/admin/audit');
  end if;
  return jsonb_build_object('recorded', true, 'new_device', fresh, 'signin_id', rid);
end $$;

-- Own recent sign-ins for the Sign-in security page.
create function public.my_recent_signins() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', at, 'ip', ip, 'user_agent', user_agent, 'new_device', is_new_device) order by at desc), '[]'::jsonb)
    from (select * from public.staff_signins where user_id = auth.uid() order by at desc limit 10) s
$$;

-- Keep recovery hashes out of the read-only database workspace.
create or replace function public._dbw_grant_all() returns int language plpgsql security definer set search_path = public as $$
declare t record; n int := 0;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','p') loop
    if t.relname = 'vault_items' then
      execute 'revoke all on public.vault_items from daira_readonly';
      execute 'grant select (id, folder_id, title, url, category, description, rotation_days, last_rotated_at, expires_at, created_by, created_at, updated_at) on public.vault_items to daira_readonly';
    elsif t.relname in ('staff_recovery_codes', 'staff_recovery_attempts') then
      execute format('revoke all on public.%I from daira_readonly', t.relname);
    else
      execute format('grant select on public.%I to daira_readonly', t.relname);
    end if;
    if t.relname not in ('staff_recovery_codes', 'staff_recovery_attempts') and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'dbw_read') then
      execute format('create policy dbw_read on public.%I for select to daira_readonly using (true)', t.relname);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
select public._dbw_grant_all();

-- Per-function privileges. New functions are executable by everyone by default, so close each one explicitly.
-- (Earlier migrations ended with a blanket reset; this one deliberately does not, so later grants stay as they are.)
revoke execute on function public.generate_recovery_codes() from public, anon;
revoke execute on function public.recovery_codes_remaining() from public, anon;
revoke execute on function public.consume_recovery_code(text) from public, anon;
revoke execute on function public.record_staff_signin() from public, anon;
revoke execute on function public.my_recent_signins() from public, anon;
grant execute on function public.generate_recovery_codes() to authenticated;
grant execute on function public.recovery_codes_remaining() to authenticated;
grant execute on function public.consume_recovery_code(text) to authenticated;
grant execute on function public.record_staff_signin() to authenticated;
grant execute on function public.my_recent_signins() to authenticated;
revoke execute on function public._is_staff_user(uuid) from public, anon, authenticated;
revoke execute on function public._hash_recovery(text) from public, anon, authenticated;
