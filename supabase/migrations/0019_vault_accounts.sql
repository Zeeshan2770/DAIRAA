-- =====================================================================================
-- 0019  Account Creator and Credential Vault
--
-- ACCOUNT CREATOR: an administrator invites adults (students 18+, mentors, volunteers, coordinators) by email, singly or in
-- bulk. The database validates and records the batch; the `account-creator` edge function (service role) sends the Supabase
-- invitations and then calls account_item_done(), which assigns the role and programme. Admin accounts cannot be created this
-- way, minors are never created this way (the person self-registers with the existing guardian safeguards), mentors are NOT
-- auto-approved, and existing accounts are never changed.
--
-- CREDENTIAL VAULT: shared logins (for example a class Zoom account). The secret is encrypted by the `vault` edge function with
-- AES-256-GCM using a key held only as an edge-function secret, so the database never holds plaintext or the key: a database
-- dump alone reveals nothing. The database decides WHO may reveal, rate-limits it, and writes an append-only audit trail.
-- Revealing also needs the person's password (checked by the edge function).
-- =====================================================================================

-- ---------- Account Creator ----------
create table public.account_batches (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id),
  note text check (char_length(note) <= 300),
  programme_id uuid references public.programmes(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','done')),
  created_at timestamptz not null default now()
);
create table public.account_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.account_batches(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  role public.app_role not null check (role <> 'admin'),
  status text not null default 'pending' check (status in ('pending','invited','exists','failed')),
  error text check (char_length(error) <= 300),
  user_id uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (batch_id, email)
);
create index account_items_batch_idx on public.account_batch_items(batch_id, status);
alter table public.account_batches enable row level security;
alter table public.account_batch_items enable row level security;
create policy acct_batches_admin on public.account_batches for select to authenticated using (public.is_admin());
create policy acct_items_admin on public.account_batch_items for select to authenticated using (public.is_admin());
grant select on public.account_batches, public.account_batch_items to authenticated;

-- internal: validate a JSON array of {email, full_name, role}. Returns one object per row.
create or replace function public._check_account_rows(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; i int := 0; out jsonb := '[]'::jsonb; em text; nm text; ro text; prob text; seen text[] := '{}';
begin
  if jsonb_typeof(p) <> 'array' then raise exception 'Rows must be a list.'; end if;
  if jsonb_array_length(p) = 0 then raise exception 'Add at least one person.'; end if;
  if jsonb_array_length(p) > 200 then raise exception 'Up to 200 people per batch.'; end if;
  for r in select * from jsonb_array_elements(p) loop
    i := i + 1; prob := null;
    em := lower(btrim(coalesce(r ->> 'email', ''))); nm := btrim(coalesce(r ->> 'full_name', '')); ro := lower(btrim(coalesce(r ->> 'role', '')));
    if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(em) > 254 then prob := 'Not a valid email address';
    elsif char_length(nm) < 2 or char_length(nm) > 120 then prob := 'Name must be 2 to 120 characters';
    elsif ro not in ('student','mentor','volunteer','coordinator') then prob := 'Role must be student, mentor, volunteer or coordinator';
    elsif em = any(seen) then prob := 'Listed twice';
    elsif exists (select 1 from auth.users u where lower(u.email) = em) then prob := 'exists';
    end if;
    seen := seen || em;
    out := out || jsonb_build_array(jsonb_build_object('row', i, 'email', em, 'full_name', nm, 'role', ro, 'ok', prob is null, 'problem', prob));
  end loop;
  return out;
end $$;

create or replace function public.preview_account_rows(p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can create accounts.'; end if;
  return public._check_account_rows(p_rows);
end $$;

create or replace function public.create_account_batch(p_rows jsonb, p_note text, p_programme uuid, p_adult_confirmed boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare chk jsonb; r jsonb; bid uuid; n_ok int := 0; n_exists int := 0;
begin
  if not public.is_admin() then raise exception 'Only administrators can create accounts.'; end if;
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

-- called by the account-creator edge function (service role) after it sends an invitation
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
  update public.account_batch_items set status = p_status, user_id = case when p_status = 'invited' then p_user end, error = left(p_error, 300), updated_at = now() where id = p_item;
  if not exists (select 1 from public.account_batch_items where batch_id = it.batch_id and status = 'pending') then
    update public.account_batches set status = 'done' where id = it.batch_id;
  end if;
end $$;

-- ---------- Credential Vault ----------
create table public.vault_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.vault_items (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.vault_folders(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  url text check (url is null or (url ~* '^https://[^[:space:]]+$' and char_length(url) between 12 and 300)),
  category text check (category in ('meeting','email','social','software','hosting','other')),
  description text check (char_length(description) <= 500),  -- not secret: the UI warns never to put secrets here
  payload_enc text not null check (payload_enc ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' and char_length(payload_enc) between 30 and 8000),
  rotation_days int check (rotation_days between 7 and 730),
  last_rotated_at timestamptz not null default now(),
  expires_at date,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vault_items_folder_idx on public.vault_items(folder_id);
create trigger vault_items_updated before update on public.vault_items for each row execute function public.set_updated_at();
create table public.vault_grants (
  item_id uuid not null references public.vault_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create table public.vault_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  item_id uuid,
  item_title text,
  action text not null check (action in ('create','update','rotate','reveal','reveal_denied','reveal_limited','grant','revoke','delete')),
  detail jsonb not null default '{}'::jsonb
);
create index vault_audit_item_idx on public.vault_audit(item_id, at desc);
create index vault_audit_user_idx on public.vault_audit(user_id, at desc);

create or replace function public.vault_audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'The vault audit trail cannot be changed.'; end $$;
create trigger vault_audit_no_update before update or delete on public.vault_audit for each row execute function public.vault_audit_immutable();

create or replace function public._vault_can_see(p_item uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.vault_grants g where g.item_id = p_item and g.user_id = auth.uid() and (g.expires_at is null or g.expires_at > now()))
$$;
create or replace function public._vault_folder_visible(p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.vault_items i join public.vault_grants g on g.item_id = i.id where i.folder_id = p_folder and g.user_id = auth.uid() and (g.expires_at is null or g.expires_at > now()))
$$;
create or replace function public._vault_log(p_item uuid, p_title text, p_action text, p_detail jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.vault_audit(user_id, item_id, item_title, action, detail) values (auth.uid(), p_item, p_title, p_action, coalesce(p_detail, '{}'::jsonb))
$$;

alter table public.vault_folders enable row level security;
alter table public.vault_items enable row level security;
alter table public.vault_grants enable row level security;
alter table public.vault_audit enable row level security;
create policy vfolder_read on public.vault_folders for select to authenticated using (public._vault_folder_visible(id));
create policy vfolder_admin on public.vault_folders for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy vitem_read on public.vault_items for select to authenticated using (public._vault_can_see(id));
create policy vgrant_read on public.vault_grants for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy vaudit_read on public.vault_audit for select to authenticated using (public.is_admin());

-- the ciphertext column is never selectable, even by administrators: it only leaves through vault_authorize_reveal()
grant select on public.vault_folders to authenticated;
grant insert, update, delete on public.vault_folders to authenticated;
grant select (id, folder_id, title, url, category, description, rotation_days, last_rotated_at, expires_at, created_by, created_at, updated_at) on public.vault_items to authenticated;
grant select on public.vault_grants, public.vault_audit to authenticated;

create or replace function public.vault_save_item(p_id uuid, p_folder uuid, p_title text, p_url text, p_category text, p_description text, p_rotation_days int, p_expires date, p_payload text) returns uuid
language plpgsql security definer set search_path = public as $$
declare existing public.vault_items; nid uuid;
begin
  if not public.is_admin() then raise exception 'Only administrators can change the vault.'; end if;
  if p_id is null then raise exception 'An item id is required.'; end if;
  select * into existing from public.vault_items where id = p_id;
  if existing.id is null then
    if p_payload is null then raise exception 'A secret is required for a new item.'; end if;
    insert into public.vault_items(id, folder_id, title, url, category, description, payload_enc, rotation_days, expires_at, created_by)
      values (p_id, p_folder, btrim(p_title), nullif(btrim(p_url), ''), p_category, p_description, p_payload, p_rotation_days, p_expires, auth.uid()) returning id into nid;
    perform public._vault_log(nid, btrim(p_title), 'create', jsonb_build_object('folder', p_folder));
  else
    update public.vault_items set folder_id = p_folder, title = btrim(p_title), url = nullif(btrim(p_url), ''), category = p_category, description = p_description,
      rotation_days = p_rotation_days, expires_at = p_expires,
      payload_enc = coalesce(p_payload, payload_enc), last_rotated_at = case when p_payload is not null then now() else last_rotated_at end where id = p_id;
    perform public._vault_log(p_id, btrim(p_title), case when p_payload is not null then 'rotate' else 'update' end, '{}'::jsonb);
    nid := p_id;
  end if;
  return nid;
end $$;

-- Returns the ciphertext if (and only if) the caller may reveal this item. Denials and rate limits return NULL and are logged
-- (raising would roll the log back). The edge function turns NULL into 403 and decrypts a returned value.
create or replace function public.vault_authorize_reveal(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare it public.vault_items; recent int;
begin
  if auth.uid() is null then return null; end if;
  select * into it from public.vault_items where id = p_id;
  if it.id is null then return null; end if;
  if not public._vault_can_see(p_id) then perform public._vault_log(p_id, it.title, 'reveal_denied', '{}'::jsonb); return null; end if;
  select count(*) into recent from public.vault_audit where user_id = auth.uid() and action = 'reveal' and at > now() - interval '10 minutes';
  if recent >= 10 then perform public._vault_log(p_id, it.title, 'reveal_limited', '{}'::jsonb); return null; end if;
  perform public._vault_log(p_id, it.title, 'reveal', '{}'::jsonb);
  return it.payload_enc;
end $$;

create or replace function public.vault_grant(p_item uuid, p_user uuid, p_expires timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare t text; pr public.profiles;
begin
  if not public.is_admin() then raise exception 'Only administrators can share credentials.'; end if;
  select title into t from public.vault_items where id = p_item;
  if t is null then raise exception 'Item not found.'; end if;
  select * into pr from public.profiles where id = p_user;
  if pr.id is null then raise exception 'Person not found.'; end if;
  if pr.role = 'student' or pr.is_minor or pr.status <> 'active' then raise exception 'Credentials can only be shared with active adult staff, mentors, volunteers or coordinators.'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'The expiry must be in the future.'; end if;
  insert into public.vault_grants(item_id, user_id, granted_by, expires_at) values (p_item, p_user, auth.uid(), p_expires)
    on conflict (item_id, user_id) do update set expires_at = excluded.expires_at, granted_by = auth.uid();
  perform public._vault_log(p_item, t, 'grant', jsonb_build_object('user', p_user, 'expires_at', p_expires));
end $$;

create or replace function public.vault_revoke(p_item uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.is_admin() then raise exception 'Only administrators can change sharing.'; end if;
  select title into t from public.vault_items where id = p_item;
  delete from public.vault_grants where item_id = p_item and user_id = p_user;
  perform public._vault_log(p_item, t, 'revoke', jsonb_build_object('user', p_user));
end $$;

create or replace function public.vault_delete_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.is_admin() then raise exception 'Only administrators can delete vault items.'; end if;
  select title into t from public.vault_items where id = p_id;
  if t is null then raise exception 'Item not found.'; end if;
  delete from public.vault_items where id = p_id;
  perform public._vault_log(p_id, t, 'delete', '{}'::jsonb);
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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
grant execute on function public.public_stats() to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
    grant execute on function public.account_item_done(uuid, text, uuid, text) to service_role;
  end if;
end $$;
