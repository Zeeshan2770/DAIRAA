-- =====================================================================================
-- 0036  Account registry, vault permissions and account audit  (Feature 9)
-- One place that lists every sign-in on the platform, how it was created, whether the person has activated it, and what
-- administrators have done to it. It stores NO passwords, tokens or hashes: Supabase Auth keeps credentials, and this
-- migration only reads a yes/no "has a password been set" from it inside a function (the value is never returned).
--   * account_registry     one row per account (1:1 with profiles, which use the Auth user id as their key).
--   * account_events       append-only history for each account (invited, resent, reset requested, role changed, suspended...).
--   * account_permissions  who may do what in the vault. While NOTHING has been granted, every administrator keeps full
--                          access so nobody is locked out; once a grant exists, only people holding a permission may use it.
--   * list_accounts / account_detail / set_account_role / set_account_status / set_account_permissions: the audited actions.
-- Existing Account creator functions are kept and now check the "create_accounts" permission and register what they create.
-- Invitation e-mails, resends and password-reset e-mails are sent by the `account-admin` edge function (service role).
-- =====================================================================================
create table public.account_registry (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  creation_method text not null default 'self_registered' check (creation_method in ('self_registered','admin_created','invitation','mentor_application','linked')),
  category text check (category is null or category in ('super_admin','admin','co_founder','mentor','student','faculty','volunteer','coordinator','other')),
  invitation_status text not null default 'none' check (invitation_status in ('none','sent','resent')),
  invited_at timestamptz,
  invited_by uuid references public.profiles(id) on delete set null,
  invite_count int not null default 0,
  last_reset_requested_at timestamptz,
  reset_count int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  note text check (char_length(note) <= 300),
  registered_at timestamptz not null default now()
);
create index account_registry_method_idx on public.account_registry(creation_method);

create table public.account_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor uuid references public.profiles(id) on delete set null,
  event text not null check (event in ('registered','invited','invite_resent','reset_requested','role_changed','category_changed','suspended','reactivated','permissions_changed','linked')),
  detail jsonb not null default '{}' check (pg_column_size(detail) < 4000)
);
create index account_events_user_idx on public.account_events(user_id, at desc);
create function public.account_events_immutable() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'Account history cannot be changed.'; end $$;
create trigger account_events_no_update before update on public.account_events for each row execute function public.account_events_immutable();

create table public.account_permissions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null check (permission in ('view_accounts','create_accounts','link_accounts','manage_roles','send_invites','resend_invites','reset_passwords','suspend_accounts','reactivate_accounts','view_audit')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, permission)
);
alter table public.account_registry enable row level security;
alter table public.account_events enable row level security;
alter table public.account_permissions enable row level security;
-- No direct table access for anyone: every read and write goes through the permission-checked functions below.

create function public.has_account_perm(p text) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and (
    not exists (select 1 from public.account_permissions)
    or exists (select 1 from public.account_permissions where user_id = auth.uid() and permission = p));
$$;
create function public.my_account_perms() returns text[] language sql stable security definer set search_path = public as $$
  select case when not public.is_admin() then '{}'::text[]
    when not exists (select 1 from public.account_permissions) then array['view_accounts','create_accounts','link_accounts','manage_roles','send_invites','resend_invites','reset_passwords','suspend_accounts','reactivate_accounts','view_audit']
    else coalesce((select array_agg(permission order by permission) from public.account_permissions where user_id = auth.uid()), '{}') end;
$$;

-- every new profile is registered; people who applied to mentor are marked as such
create function public.register_account() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.account_registry(user_id, category) values (new.id, new.role::text) on conflict do nothing;
  insert into public.account_events(user_id, actor, event, detail) values (new.id, null, 'registered', jsonb_build_object('role', new.role));
  return new;
end $$;
create trigger profiles_register after insert on public.profiles for each row execute function public.register_account();
create function public.registry_mentor_application() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.account_registry set creation_method = 'mentor_application' where user_id = new.user_id and creation_method = 'self_registered';
  return new;
end $$;
create trigger mentor_app_registry after insert on public.mentor_applications for each row execute function public.registry_mentor_application();

-- history for role and status changes made by ANY route (including the older Users page). Our own functions log with a reason and skip this.
create function public.profiles_account_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('daira.acct_rpc', true), '') = '1' or auth.uid() is null then return new; end if;
  if new.role is distinct from old.role then insert into public.account_events(user_id, actor, event, detail) values (new.id, auth.uid(), 'role_changed', jsonb_build_object('from', old.role, 'to', new.role)); end if;
  if new.status is distinct from old.status then insert into public.account_events(user_id, actor, event, detail) values (new.id, auth.uid(), case when new.status = 'active' then 'reactivated' else 'suspended' end, jsonb_build_object('from', old.status, 'to', new.status)); end if;
  return new;
end $$;
create trigger profiles_account_audit after update of role, status on public.profiles for each row execute function public.profiles_account_audit();

-- back-fill existing accounts
insert into public.account_registry(user_id, category, creation_method, registered_at, invitation_status, invited_at, invited_by, invite_count, created_by)
select p.id, p.role::text,
  case when i.user_id is not null then 'admin_created' when exists (select 1 from public.mentor_applications m where m.user_id = p.id) then 'mentor_application' else 'self_registered' end,
  p.created_at, case when i.user_id is not null then 'sent' else 'none' end, i.updated_at, b.created_by, case when i.user_id is not null then 1 else 0 end, b.created_by
from public.profiles p
left join public.account_batch_items i on i.user_id = p.id and i.status = 'invited'
left join public.account_batches b on b.id = i.batch_id
on conflict do nothing;

-- ---------- reading ----------
create function public.list_accounts(p_search text default null, p_category text default null, p_method text default null, p_state text default null,
                                      p_sort text default 'registered_at', p_desc boolean default true, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(btrim(coalesce(p_search, '')), ''); total int; rows jsonb; lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  if not public.has_account_perm('view_accounts') then raise exception 'You do not have permission to view account records.'; end if;
  if p_sort not in ('registered_at','full_name','last_sign_in_at','role','last_activity_at') then p_sort := 'registered_at'; end if;
  with base as (
    select p.id as user_id, p.full_name, u.email, p.role::text as role, coalesce(r.category, p.role::text) as category, p.status::text as status,
           coalesce(r.creation_method, 'self_registered') as method, coalesce(r.registered_at, p.created_at) as registered_at, u.last_sign_in_at,
           case when coalesce(r.invitation_status, 'none') = 'none' then 'none' when u.email_confirmed_at is not null then 'accepted' else r.invitation_status end as invitation_status,
           r.invited_at, coalesce(r.invite_count, 0) as invite_count, r.last_reset_requested_at,
           (u.email_confirmed_at is not null) as email_confirmed,
           (coalesce(nullif(u.encrypted_password, ''), '') <> '') as password_set,
           (select max(e.at) from public.account_events e where e.user_id = p.id) as last_activity_at
    from public.profiles p left join public.account_registry r on r.user_id = p.id left join auth.users u on u.id = p.id
  ), f as (
    select * from base b where
      (q is null or b.full_name ilike '%' || replace(replace(q, '%', ''), '_', '') || '%' or b.email ilike '%' || replace(replace(q, '%', ''), '_', '') || '%' or b.user_id::text = q)
      and (p_category is null or b.category = p_category or b.role = p_category)
      and (p_method is null or b.method = p_method)
      and (p_state is null or (p_state = 'suspended' and b.status = 'suspended') or (p_state = 'active' and b.status = 'active')
           or (p_state = 'awaiting_activation' and not b.email_confirmed) or (p_state = 'no_password' and not b.password_set) or (p_state = 'never_signed_in' and b.last_sign_in_at is null))
  )
  select (select count(*) from f), coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into total, rows from (
    select * from f order by
      case when p_sort = 'full_name' then lower(full_name) end asc nulls last,
      case when p_sort = 'role' then role end asc nulls last,
      case when p_sort in ('registered_at') and p_desc then registered_at end desc,
      case when p_sort in ('registered_at') and not p_desc then registered_at end asc,
      case when p_sort = 'last_sign_in_at' and p_desc then last_sign_in_at end desc nulls last,
      case when p_sort = 'last_sign_in_at' and not p_desc then last_sign_in_at end asc nulls last,
      case when p_sort = 'last_activity_at' and p_desc then last_activity_at end desc nulls last,
      case when p_sort = 'last_activity_at' and not p_desc then last_activity_at end asc nulls last,
      user_id
    limit lim offset greatest(coalesce(p_offset, 0), 0)) x;
  return jsonb_build_object('total', total, 'rows', rows);
end $$;

create function public.account_detail(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d jsonb; ev jsonb;
begin
  if not public.has_account_perm('view_accounts') then raise exception 'You do not have permission to view account records.'; end if;
  select jsonb_build_object('user_id', p.id, 'full_name', p.full_name, 'email', u.email, 'role', p.role, 'status', p.status, 'category', coalesce(r.category, p.role::text),
      'method', coalesce(r.creation_method, 'self_registered'), 'registered_at', coalesce(r.registered_at, p.created_at), 'last_sign_in_at', u.last_sign_in_at,
      'email_confirmed', u.email_confirmed_at is not null, 'password_set', coalesce(nullif(u.encrypted_password, ''), '') <> '',
      'invitation_status', case when coalesce(r.invitation_status, 'none') = 'none' then 'none' when u.email_confirmed_at is not null then 'accepted' else r.invitation_status end,
      'invited_at', r.invited_at, 'invite_count', coalesce(r.invite_count, 0), 'last_reset_requested_at', r.last_reset_requested_at, 'reset_count', coalesce(r.reset_count, 0),
      'invited_by_name', (select full_name from public.profiles where id = r.invited_by), 'mentor_approved', p.mentor_approved, 'is_minor', p.is_minor)
    into d from public.profiles p left join public.account_registry r on r.user_id = p.id left join auth.users u on u.id = p.id where p.id = p_user;
  if d is null then raise exception 'Account not found.'; end if;
  if public.has_account_perm('view_audit') then
    select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'event', e.event, 'detail', e.detail, 'actor', (select full_name from public.profiles where id = e.actor)) order by e.at desc), '[]'::jsonb)
      into ev from (select * from public.account_events where user_id = p_user order by at desc limit 50) e;
  else ev := null; end if;
  return d || jsonb_build_object('events', ev);
end $$;

-- ---------- actions ----------
create function public._last_active_admin(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where role = 'admin' and status = 'active' and id <> p_user);
$$;

create function public.set_account_role(p_user uuid, p_role public.app_role, p_category text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare old public.profiles;
begin
  if not public.has_account_perm('manage_roles') then raise exception 'You do not have permission to change roles.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a short reason.'; end if;
  if p_category is not null and p_category not in ('super_admin','admin','co_founder','mentor','student','faculty','volunteer','coordinator','other') then raise exception 'Unknown category.'; end if;
  select * into old from public.profiles where id = p_user for update;
  if old.id is null then raise exception 'Account not found.'; end if;
  if old.role = 'admin' and p_role <> 'admin' and public._last_active_admin(p_user) then raise exception 'This is the last active administrator.'; end if;
  perform set_config('daira.acct_rpc', '1', true);
  if old.role <> p_role then
    update public.profiles set role = p_role where id = p_user;
    insert into public.account_events(user_id, actor, event, detail) values (p_user, auth.uid(), 'role_changed', jsonb_build_object('from', old.role, 'to', p_role, 'reason', left(btrim(p_reason), 200)));
    perform public._admin_log('account.role_changed', p_user::text, jsonb_build_object('from', old.role, 'to', p_role));
  end if;
  insert into public.account_registry(user_id, category) values (p_user, coalesce(p_category, p_role::text))
    on conflict (user_id) do update set category = coalesce(p_category, case when old.role <> p_role then p_role::text else public.account_registry.category end);
  if p_category is not null then
    insert into public.account_events(user_id, actor, event, detail) values (p_user, auth.uid(), 'category_changed', jsonb_build_object('category', p_category, 'reason', left(btrim(p_reason), 200)));
  end if;
end $$;

create function public.set_account_status(p_user uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare old public.profiles;
begin
  if p_status not in ('active','suspended') then raise exception 'Status must be active or suspended.'; end if;
  if not public.has_account_perm(case when p_status = 'suspended' then 'suspend_accounts' else 'reactivate_accounts' end) then raise exception 'You do not have permission to do that.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own status.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a short reason.'; end if;
  select * into old from public.profiles where id = p_user for update;
  if old.id is null then raise exception 'Account not found.'; end if;
  if p_status = 'suspended' and old.role = 'admin' and public._last_active_admin(p_user) then raise exception 'This is the last active administrator.'; end if;
  if old.status::text = p_status then return; end if;
  perform set_config('daira.acct_rpc', '1', true);
  update public.profiles set status = p_status::public.account_status where id = p_user;
  insert into public.account_events(user_id, actor, event, detail) values (p_user, auth.uid(), case when p_status = 'suspended' then 'suspended' else 'reactivated' end, jsonb_build_object('reason', left(btrim(p_reason), 200)));
  perform public._admin_log('account.' || case when p_status = 'suspended' then 'suspended' else 'reactivated' end, p_user::text, jsonb_build_object('reason', left(btrim(p_reason), 200)));
end $$;

create function public.account_permissions_of(p_user uuid) returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_account_perm('manage_roles') then raise exception 'You do not have permission to manage vault permissions.'; end if;
  return coalesce((select array_agg(permission order by permission) from public.account_permissions where user_id = p_user), '{}');
end $$;
create function public.set_account_permissions(p_user uuid, p_perms text[]) returns void
language plpgsql security definer set search_path = public as $$
declare x text;
begin
  if not public.has_account_perm('manage_roles') then raise exception 'You do not have permission to manage vault permissions.'; end if;
  if not exists (select 1 from public.profiles where id = p_user and role = 'admin' and status = 'active') then raise exception 'Vault permissions can only be given to active administrators.'; end if;
  foreach x in array coalesce(p_perms, '{}') loop
    if x not in ('view_accounts','create_accounts','link_accounts','manage_roles','send_invites','resend_invites','reset_passwords','suspend_accounts','reactivate_accounts','view_audit') then raise exception 'Unknown permission.'; end if;
  end loop;
  -- the first grant switches the vault from "every administrator" to "only people holding a permission": keep the caller's own access
  if not exists (select 1 from public.account_permissions) then
    insert into public.account_permissions(user_id, permission, granted_by) select auth.uid(), p, auth.uid() from unnest(array['view_accounts','create_accounts','link_accounts','manage_roles','send_invites','resend_invites','reset_passwords','suspend_accounts','reactivate_accounts','view_audit']) p on conflict do nothing;
  end if;
  delete from public.account_permissions where user_id = p_user;
  insert into public.account_permissions(user_id, permission, granted_by) select p_user, p, auth.uid() from unnest(coalesce(p_perms, '{}')) p on conflict do nothing;
  if not exists (select 1 from public.account_permissions where permission = 'manage_roles') then raise exception 'At least one administrator must keep the "manage roles" permission.'; end if;
  insert into public.account_events(user_id, actor, event, detail) values (p_user, auth.uid(), 'permissions_changed', jsonb_build_object('permissions', to_jsonb(coalesce(p_perms, '{}'))));
  perform public._admin_log('account.permissions_changed', p_user::text, jsonb_build_object('permissions', to_jsonb(coalesce(p_perms, '{}'))));
end $$;

-- called only by the account-admin edge function (service role) after it has sent an e-mail
create function public.account_mark_sent(p_user uuid, p_actor uuid, p_kind text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('invite_resent','reset_requested') then raise exception 'Bad kind.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Account not found.'; end if;
  insert into public.account_registry(user_id) values (p_user) on conflict do nothing;
  if p_kind = 'invite_resent' then
    update public.account_registry set invitation_status = 'resent', invited_at = now(), invite_count = invite_count + 1, invited_by = p_actor where user_id = p_user;
  else
    update public.account_registry set last_reset_requested_at = now(), reset_count = reset_count + 1 where user_id = p_user;
  end if;
  insert into public.account_events(user_id, actor, event, detail) values (p_user, p_actor, p_kind, '{}');
  perform public._admin_log('account.' || p_kind, p_user::text, '{}');
end $$;

-- the Account creator now needs the "create_accounts" permission and registers what it creates
create or replace function public.preview_account_rows(p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_account_perm('create_accounts') then raise exception 'You do not have permission to create accounts.'; end if;
  return public._check_account_rows(p_rows);
end $$;

create or replace function public.create_account_batch(p_rows jsonb, p_note text, p_programme uuid, p_adult_confirmed boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare chk jsonb; r jsonb; bid uuid; n_ok int := 0; n_exists int := 0;
begin
  if not public.has_account_perm('create_accounts') then raise exception 'You do not have permission to create accounts.'; end if;
  if p_adult_confirmed is not true then raise exception 'Confirm that everyone on this list is 18 or older. Under-18 students must register themselves.'; end if;
  if p_programme is not null and not exists (select 1 from public.programmes where id = p_programme) then raise exception 'Programme not found.'; end if;
  chk := public._check_account_rows(p_rows);
  if exists (select 1 from jsonb_array_elements(chk) x where not (x ->> 'ok')::boolean and x ->> 'problem' <> 'exists') then
    raise exception 'Some rows have problems. Fix them and try again.';
  end if;
  insert into public.account_batches(created_by, note, programme_id) values (auth.uid(), left(p_note, 300), p_programme) returning id into bid;
  for r in select * from jsonb_array_elements(chk) loop
    insert into public.account_batch_items(batch_id, email, full_name, role, status, error)
    values (bid, r ->> 'email', r ->> 'full_name', (r ->> 'role')::public.app_role, case when (r ->> 'ok')::boolean then 'pending' else 'exists' end,
            case when (r ->> 'ok')::boolean then null else 'An account with this email already exists. Nothing was changed.' end);
    if (r ->> 'ok')::boolean then n_ok := n_ok + 1; else n_exists := n_exists + 1; end if;
  end loop;
  if n_ok = 0 then update public.account_batches set status = 'done' where id = bid; end if;
  return jsonb_build_object('batch_id', bid, 'pending', n_ok, 'already_exist', n_exists);
end $$;

create or replace function public.account_item_done(p_item uuid, p_status text, p_user uuid, p_error text) returns void
language plpgsql security definer set search_path = public as $$
declare it public.account_batch_items; prog uuid;
begin
  if p_status not in ('invited','exists','failed') then raise exception 'Bad status.'; end if;
  select * into it from public.account_batch_items where id = p_item for update;
  if it.id is null then raise exception 'Item not found.'; end if;
  if it.status <> 'pending' then return; end if;  -- idempotent: a finished row is never changed again
  if p_status = 'invited' then
    if p_user is null or not exists (select 1 from public.profiles where id = p_user) then raise exception 'The new profile does not exist yet.'; end if;
    -- only a freshly created, untouched student-default profile may be set up; this never edits a pre-existing account
    update public.profiles set role = it.role, full_name = it.full_name, is_minor = false where id = p_user and created_at > now() - interval '1 hour';
    if not found then raise exception 'That profile is not newly created, so it was left unchanged.'; end if;
    select programme_id into prog from public.account_batches where id = it.batch_id;
    if prog is not null then insert into public.programme_members(programme_id, user_id) values (prog, p_user) on conflict do nothing; end if;
  end if;
  if p_status = 'invited' then
    insert into public.account_registry(user_id, creation_method, invitation_status, invited_at, invited_by, invite_count, created_by)
    values (p_user, 'admin_created', 'sent', now(), (select created_by from public.account_batches where id = it.batch_id), 1, (select created_by from public.account_batches where id = it.batch_id))
    on conflict (user_id) do update set creation_method = 'admin_created', invitation_status = 'sent', invited_at = now(), invited_by = excluded.invited_by, invite_count = 1, created_by = excluded.created_by;
    insert into public.account_events(user_id, actor, event, detail) values (p_user, (select created_by from public.account_batches where id = it.batch_id), 'invited', jsonb_build_object('role', it.role, 'batch', it.batch_id));
  end if;
  update public.account_batch_items set status = p_status, user_id = case when p_status = 'invited' then p_user end, error = left(p_error, 300), updated_at = now() where id = p_item;
  if not exists (select 1 from public.account_batch_items where batch_id = it.batch_id and status = 'pending') then
    update public.account_batches set status = 'done' where id = it.batch_id;
  end if;
end $$;

select public._dbw_grant_all();

revoke execute on function public.account_events_immutable() from public, anon, authenticated;
revoke execute on function public.register_account() from public, anon, authenticated;
revoke execute on function public.registry_mentor_application() from public, anon, authenticated;
revoke execute on function public.profiles_account_audit() from public, anon, authenticated;
revoke execute on function public._last_active_admin(uuid) from public, anon, authenticated;
revoke execute on function public.has_account_perm(text) from public, anon;
revoke execute on function public.my_account_perms() from public, anon;
revoke execute on function public.list_accounts(text, text, text, text, text, boolean, int, int) from public, anon;
revoke execute on function public.account_detail(uuid) from public, anon;
revoke execute on function public.set_account_role(uuid, public.app_role, text, text) from public, anon;
revoke execute on function public.set_account_status(uuid, text, text) from public, anon;
revoke execute on function public.account_permissions_of(uuid) from public, anon;
revoke execute on function public.set_account_permissions(uuid, text[]) from public, anon;
revoke execute on function public.account_mark_sent(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.preview_account_rows(jsonb) from public, anon;
revoke execute on function public.create_account_batch(jsonb, text, uuid, boolean) from public, anon;
revoke execute on function public.account_item_done(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.has_account_perm(text), public.my_account_perms(), public.list_accounts(text, text, text, text, text, boolean, int, int), public.account_detail(uuid),
  public.set_account_role(uuid, public.app_role, text, text), public.set_account_status(uuid, text, text), public.account_permissions_of(uuid), public.set_account_permissions(uuid, text[]),
  public.preview_account_rows(jsonb), public.create_account_batch(jsonb, text, uuid, boolean) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.account_mark_sent(uuid, uuid, text), public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
