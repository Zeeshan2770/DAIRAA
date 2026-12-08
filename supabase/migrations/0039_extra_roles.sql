-- =====================================================================================
-- 0039  Additional roles: one person, more than one role
-- A person keeps ONE primary role (profiles.role, unchanged) and may hold extra roles on top: student, mentor, volunteer or coordinator.
--   * "admin" can never be an extra role (it stays the primary role, set through the audited role change).
--   * An extra "coordinator" gives staff powers (is_staff), still behind two-step verification, and only for active adults.
--   * An extra "mentor" or "volunteer" is a label for dashboards; real mentor/volunteer powers still require DAIRA's own approval
--     (mentor_approved / an accepted volunteer application), exactly as before.
--   * Only administrators holding the "manage roles" vault permission can change extra roles; every change is in the account history.
-- Team page titles (Co-Founder + CTO + Mentor ...) are separate and already support several per person (designations).
-- =====================================================================================
create table public.account_extra_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null check (role in ('student','mentor','volunteer','coordinator')),
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.account_extra_roles enable row level security;
create policy aer_own on public.account_extra_roles for select to authenticated using (user_id = auth.uid());
grant select on public.account_extra_roles to authenticated;

-- staff = admin, coordinator (primary), or anyone holding the extra coordinator role; all behind MFA, active accounts only
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (p.role in ('admin','coordinator') or (not p.is_minor and exists (select 1 from public.account_extra_roles x where x.user_id = p.id and x.role = 'coordinator')))
                          and public.mfa_ok()
                   from public.profiles p where p.id = auth.uid() and p.status = 'active'), false)
$$;

create function public.my_roles() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce((select array[p.role::text] || coalesce((select array_agg(x.role::text order by x.role::text) from public.account_extra_roles x where x.user_id = p.id and x.role <> p.role and (x.role <> 'coordinator' or not p.is_minor)), '{}')
                   from public.profiles p where p.id = auth.uid() and p.status = 'active'), '{}'::text[])
$$;

create function public.account_extra_roles_of(p_user uuid) returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_account_perm('view_accounts') then raise exception 'You do not have permission to view account records.'; end if;
  return coalesce((select array_agg(role::text order by role::text) from public.account_extra_roles where user_id = p_user), '{}');
end $$;

create function public.set_account_extra_roles(p_user uuid, p_roles text[], p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare x text; pr public.profiles; wanted text[]; before text[];
begin
  if not public.has_account_perm('manage_roles') then raise exception 'You do not have permission to change roles.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own roles.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a short reason.'; end if;
  select * into pr from public.profiles where id = p_user;
  if pr.id is null then raise exception 'Account not found.'; end if;
  wanted := coalesce((select array_agg(distinct r order by r) from unnest(coalesce(p_roles, '{}')) r), '{}');
  foreach x in array wanted loop
    if x not in ('student','mentor','volunteer','coordinator') then raise exception 'Extra roles can be student, mentor, volunteer or coordinator. Administrator is a primary role only.'; end if;
  end loop;
  wanted := array(select r from unnest(wanted) r where r <> pr.role::text);   -- the primary role is not repeated
  if 'coordinator' = any(wanted) and pr.is_minor then raise exception 'Someone under 18 cannot hold a coordinator role.'; end if;
  select coalesce(array_agg(role::text order by role::text), '{}') into before from public.account_extra_roles where user_id = p_user;
  if before = wanted then return; end if;
  delete from public.account_extra_roles where user_id = p_user;
  insert into public.account_extra_roles(user_id, role, granted_by) select p_user, r::public.app_role, auth.uid() from unnest(wanted) r;
  insert into public.account_events(user_id, actor, event, detail) values (p_user, auth.uid(), 'role_changed', jsonb_build_object('extra_roles_from', to_jsonb(before), 'extra_roles_to', to_jsonb(wanted), 'reason', left(btrim(p_reason), 200)));
  perform public._admin_log('account.extra_roles_changed', p_user::text, jsonb_build_object('from', to_jsonb(before), 'to', to_jsonb(wanted)));
end $$;

select public._dbw_grant_all();
revoke execute on function public.my_roles() from public, anon;
revoke execute on function public.account_extra_roles_of(uuid) from public, anon;
revoke execute on function public.set_account_extra_roles(uuid, text[], text) from public, anon;
grant execute on function public.my_roles(), public.account_extra_roles_of(uuid), public.set_account_extra_roles(uuid, text[], text) to authenticated;
