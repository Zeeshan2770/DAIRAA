-- =====================================================================================
-- 0023  Database workspace for administrators: schema explorer and a READ-ONLY query tool
--
-- Safety design (read this before changing anything here):
--  1. There is no function that runs arbitrary SQL for the public. db_run() requires an administrator.
--  2. The query itself runs inside dbw.exec(), a function OWNED BY a role (daira_readonly) that can only SELECT
--     from an explicit list of tables. It cannot write, create, call DAIRA's functions, or touch auth/storage.
--  3. dbw.exec() also switches the transaction to read-only and finishes by deliberately aborting its own
--     sub-transaction, so even a trick that slips past 1 and 2 is rolled back.
--     RUNTIME LIMIT: Postgres cannot start a new timer inside a running function, so the time cap is the
--     database role's statement_timeout (Supabase default for signed-in users is 8 s). Lower it if you want
--     a stricter limit:  alter role authenticated set statement_timeout = '5s';
--  4. Single statements only (SELECT / WITH / VALUES / TABLE), max 4000 characters, 500 rows, ~2 MB.
--  5. Every run (including failures) is written to the audit log. The credential-vault ciphertext column is not readable.
--  Tables added in later migrations are NOT readable until an administrator presses "Refresh access"
--  (db_refresh_access) or the migration ends with: select public._dbw_grant_all();
-- =====================================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'daira_readonly') then create role daira_readonly nologin; end if;
end $$;
grant daira_readonly to current_user;
alter role daira_readonly set search_path = public;

create schema if not exists dbw;
revoke all on schema dbw from public;
grant usage, create on schema dbw to daira_readonly;
grant usage on schema public to daira_readonly;

-- Grants: select on every public table, and a permissive read policy for this role only (RLS stays on for everyone else).
create function public._dbw_grant_all() returns int language plpgsql security definer set search_path = public as $$
declare t record; n int := 0;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','p') loop
    if t.relname = 'vault_items' then
      execute 'revoke all on public.vault_items from daira_readonly';
      execute 'grant select (id, folder_id, title, url, category, description, rotation_days, last_rotated_at, expires_at, created_by, created_at, updated_at) on public.vault_items to daira_readonly';
    else
      execute format('grant select on public.%I to daira_readonly', t.relname);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'dbw_read') then
      execute format('create policy dbw_read on public.%I for select to daira_readonly using (true)', t.relname);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The executor. Owned by daira_readonly, so every statement inside runs with that role's (tiny) privileges.
create function dbw.exec(p_sql text) returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare r jsonb := null; v_rows jsonb; v_trunc boolean;
begin
  begin
    set local transaction_read_only = on;
    set local lock_timeout = '1s';
    execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb) from (select * from (%s
) x limit 501) q', p_sql) into v_rows;
    v_trunc := jsonb_array_length(v_rows) > 500;
    if v_trunc then v_rows := v_rows - 500; end if;
    r := jsonb_build_object('rows', v_rows, 'truncated', v_trunc,
         'columns', coalesce((select jsonb_agg(k) from jsonb_object_keys(v_rows -> 0) k), '[]'::jsonb));
    raise exception 'dbw_done' using errcode = 'DBW01'; -- always abort this sub-transaction: nothing can persist, every SET LOCAL is undone
  exception when sqlstate 'DBW01' then null;
  end;
  return r;
end $$;
revoke all on function dbw.exec(text) from public;
grant execute on function dbw.exec(text) to current_user;
alter function dbw.exec(text) owner to daira_readonly;
revoke create on schema dbw from daira_readonly;
select public._dbw_grant_all();

create table public.db_saved_queries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  sql text not null check (char_length(sql) between 1 and 4000),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.db_saved_queries enable row level security;
create policy dbq_admin_read on public.db_saved_queries for select to authenticated using (public.is_admin());
create policy dbq_admin_add on public.db_saved_queries for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
create policy dbq_admin_del on public.db_saved_queries for delete to authenticated using (public.is_admin());
grant select, insert, delete on public.db_saved_queries to authenticated;

create function public.db_run(p_sql text) returns jsonb language plpgsql security definer set search_path = public as $$
declare s text := btrim(coalesce(p_sql, '')); t0 timestamptz := clock_timestamp(); res jsonb; ms int; first_word text;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  s := regexp_replace(s, ';\s*$', '');
  first_word := lower(substring(s from '^[A-Za-z]+'));
  if s = '' then return jsonb_build_object('error', 'Type a query first.'); end if;
  if char_length(s) > 4000 then return jsonb_build_object('error', 'Queries are limited to 4000 characters.'); end if;
  if position(';' in s) > 0 then return jsonb_build_object('error', 'Only one statement at a time. Remove the semicolon in the middle.'); end if;
  if first_word is null or first_word not in ('select','with','values','table') then
    perform public._admin_log('db.query', null, jsonb_build_object('sql', left(s, 500), 'status', 'refused'));
    return jsonb_build_object('error', 'This workspace is read-only. Only SELECT, WITH, VALUES and TABLE queries are allowed. Changes must go through a migration.');
  end if;
  begin
    res := dbw.exec(s);
    if length(res::text) > 2000000 then
      perform public._admin_log('db.query', null, jsonb_build_object('sql', left(s, 500), 'status', 'too_large'));
      return jsonb_build_object('error', 'The result is too large. Select fewer columns or add a LIMIT.');
    end if;
  exception when others or query_canceled then
    perform public._admin_log('db.query', null, jsonb_build_object('sql', left(s, 500), 'status', 'error', 'message', left(sqlerrm, 200)));
    return jsonb_build_object('error', case when sqlstate = '57014' then 'The query took too long and was stopped by the database time limit.'
                                            when sqlstate = '42501' then 'That table or column is not available in the read-only workspace. (' || sqlerrm || ')'
                                            else sqlerrm end);
  end;
  ms := (extract(epoch from clock_timestamp() - t0) * 1000)::int;
  perform public._admin_log('db.query', null, jsonb_build_object('sql', left(s, 500), 'status', 'ok', 'rows', jsonb_array_length(res -> 'rows'), 'ms', ms));
  return res || jsonb_build_object('ms', ms);
end $$;

create function public.db_refresh_access() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  n := public._dbw_grant_all();
  perform public._admin_log('db.refresh_access', null, jsonb_build_object('tables', n));
  return n;
end $$;

-- ---------- Explorer (catalog reads only) ----------
create function public.db_schema() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return coalesce((select jsonb_agg(t order by t ->> 'name') from (
    select jsonb_build_object('name', c.relname, 'rls', c.relrowsecurity, 'rows_estimate', greatest(c.reltuples, 0)::bigint,
      'policies', (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname),
      'indexes', (select count(*) from pg_index i where i.indrelid = c.oid),
      'columns', (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'nullable', not a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
                  from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)) t
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p')) x), '[]'::jsonb);
end $$;

create function public.db_functions() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', p.proname, 'args', pg_get_function_identity_arguments(p.oid), 'definer', p.prosecdef,
      'search_path_set', exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%'),
      'anon', has_function_privilege('anon', p.oid, 'execute'), 'authenticated', has_function_privilege('authenticated', p.oid, 'execute')) order by p.proname)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'), '[]'::jsonb);
end $$;

create function public.db_policies() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('table', tablename, 'name', policyname, 'cmd', cmd, 'roles', roles, 'using', qual, 'check', with_check) order by tablename, policyname)
    from pg_policies where schemaname = 'public' and policyname <> 'dbw_read'), '[]'::jsonb);
end $$;

-- Applied migrations, when the project was set up with the Supabase CLI (otherwise there is no history to read).
create function public.db_migrations() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'Administrators only.'; end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then return jsonb_build_object('available', false, 'versions', '[]'::jsonb); end if;
  execute 'select coalesce(jsonb_agg(version order by version), ''[]''::jsonb) from supabase_migrations.schema_migrations' into r;
  return jsonb_build_object('available', true, 'versions', r);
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
revoke execute on function public._check_account_rows(jsonb) from authenticated;
revoke execute on function public.account_item_done(uuid, text, uuid, text) from authenticated;
revoke execute on function public.vault_audit_immutable() from authenticated;
revoke execute on function public._vault_log(uuid, text, text, jsonb) from authenticated;
revoke execute on function public.admin_audit_immutable() from authenticated;
revoke execute on function public._admin_log(text, text, jsonb) from authenticated;
revoke execute on function public._brand_check_slots(jsonb) from authenticated;
revoke execute on function public._dbw_grant_all() from authenticated;
revoke execute on function public.guard_last_admin() from authenticated;
revoke execute on function public.audit_profile_change() from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
grant execute on function public.brand_current() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
