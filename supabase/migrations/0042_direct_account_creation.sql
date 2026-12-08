-- =====================================================================================
-- 0042  Direct account creation (no invitations)
--
-- The Account creator now creates each account immediately: the `account-creator` edge function calls the Auth admin API with
-- email_confirm = true and a password chosen by the administrator, so nobody has to accept an invitation or click an e-mailed
-- link before signing in. This migration lets the batch bookkeeping record that outcome ('created') and registers such accounts
-- as "Created by an administrator" with no invitation. The old 'invited' status is still accepted so earlier batches and
-- earlier callers keep working. Safe to run on an existing project (it only replaces one constraint and one function).
-- =====================================================================================

alter table public.account_batch_items drop constraint if exists account_batch_items_status_check;
alter table public.account_batch_items add constraint account_batch_items_status_check check (status in ('pending','created','invited','exists','failed'));

create or replace function public.account_item_done(p_item uuid, p_status text, p_user uuid, p_error text) returns void
language plpgsql security definer set search_path = public as $$
declare it public.account_batch_items; prog uuid; actor uuid;
begin
  if p_status not in ('created','invited','exists','failed') then raise exception 'Bad status.'; end if;
  select * into it from public.account_batch_items where id = p_item for update;
  if it.id is null then raise exception 'Item not found.'; end if;
  if it.status <> 'pending' then return; end if;  -- idempotent: a finished row is never changed again
  select created_by, programme_id into actor, prog from public.account_batches where id = it.batch_id;
  if p_status in ('created','invited') then
    if p_user is null or not exists (select 1 from public.profiles where id = p_user) then raise exception 'The new profile does not exist yet.'; end if;
    -- only a freshly created, untouched student-default profile may be set up; this never edits a pre-existing account
    update public.profiles set role = it.role, full_name = it.full_name, is_minor = false where id = p_user and created_at > now() - interval '1 hour';
    if not found then raise exception 'That profile is not newly created, so it was left unchanged.'; end if;
    if prog is not null then insert into public.programme_members(programme_id, user_id) values (prog, p_user) on conflict do nothing; end if;
    if p_status = 'created' then
      -- no invitation involved: the account is active as soon as it exists
      insert into public.account_registry(user_id, creation_method, invitation_status, invite_count, created_by)
      values (p_user, 'admin_created', 'none', 0, actor)
      on conflict (user_id) do update set creation_method = 'admin_created', invitation_status = 'none', invited_at = null, invited_by = null, invite_count = 0, created_by = excluded.created_by;
    else
      insert into public.account_registry(user_id, creation_method, invitation_status, invited_at, invited_by, invite_count, created_by)
      values (p_user, 'admin_created', 'sent', now(), actor, 1, actor)
      on conflict (user_id) do update set creation_method = 'admin_created', invitation_status = 'sent', invited_at = now(), invited_by = excluded.invited_by, invite_count = 1, created_by = excluded.created_by;
      insert into public.account_events(user_id, actor, event, detail) values (p_user, actor, 'invited', jsonb_build_object('role', it.role, 'batch', it.batch_id));
    end if;
  end if;
  update public.account_batch_items set status = p_status, user_id = case when p_status in ('created','invited') then p_user end, error = left(p_error, 300), updated_at = now() where id = p_item;
  if not exists (select 1 from public.account_batch_items where batch_id = it.batch_id and status = 'pending') then
    update public.account_batches set status = 'done' where id = it.batch_id;
  end if;
end $$;

-- the team-card link message no longer talks about invitations
create or replace function public.link_team_member_account(p_member uuid, p_email text) returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid; em text := lower(btrim(coalesce(p_email, '')));
begin
  if not public.has_account_perm('link_accounts') then raise exception 'You do not have permission to link accounts.'; end if;
  if not exists (select 1 from public.team_members where id = p_member) then raise exception 'Team card not found.'; end if;
  if em = '' then
    update public.team_members set user_id = null where id = p_member;
    perform public._admin_log('account.team_unlinked', p_member::text, '{}');
    return null;
  end if;
  select id into uid from auth.users where lower(email) = em;
  if uid is null or not exists (select 1 from public.profiles where id = uid) then raise exception 'No account uses that e-mail address. Create the account first from Account creator.'; end if;
  if exists (select 1 from public.team_members where user_id = uid and id <> p_member) then raise exception 'That account is already linked to another team card.'; end if;
  update public.team_members set user_id = uid where id = p_member;
  insert into public.account_events(user_id, actor, event, detail) values (uid, auth.uid(), 'linked', jsonb_build_object('team_member', p_member));
  perform public._admin_log('account.team_linked', p_member::text, jsonb_build_object('user', uid));
  return public.team_member_account(p_member);
end $$;
