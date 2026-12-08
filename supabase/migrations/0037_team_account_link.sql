-- =====================================================================================
-- 0037  Link a Team & leadership card to a person's sign-in
-- Optional and one-to-one: a sign-in can be attached to at most one team card. It changes nothing about what the public team page
-- shows (the public page never reveals the link) and nothing about the person's profile. Needs the "link_accounts" vault permission.
-- =====================================================================================
alter table public.team_members add column user_id uuid unique references public.profiles(id) on delete set null;

-- Which sign-in a card is linked to (name and e-mail), for administrators only.
create function public.team_member_account(p_member uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_account_perm('view_accounts') then raise exception 'You do not have permission to view account records.'; end if;
  return (select jsonb_build_object('user_id', p.id, 'full_name', p.full_name, 'email', u.email, 'role', p.role)
          from public.team_members m join public.profiles p on p.id = m.user_id left join auth.users u on u.id = p.id where m.id = p_member);
end $$;

-- Link by e-mail address (the person must already have an account), or pass null to remove the link.
create function public.link_team_member_account(p_member uuid, p_email text) returns jsonb language plpgsql security definer set search_path = public as $$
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
  if uid is null or not exists (select 1 from public.profiles where id = uid) then raise exception 'No account uses that e-mail address. Invite the person first from Account creator.'; end if;
  if exists (select 1 from public.team_members where user_id = uid and id <> p_member) then raise exception 'That account is already linked to another team card.'; end if;
  update public.team_members set user_id = uid where id = p_member;
  insert into public.account_events(user_id, actor, event, detail) values (uid, auth.uid(), 'linked', jsonb_build_object('team_member', p_member));
  perform public._admin_log('account.team_linked', p_member::text, jsonb_build_object('user', uid));
  return public.team_member_account(p_member);
end $$;

select public._dbw_grant_all();
revoke execute on function public.team_member_account(uuid) from public, anon;
revoke execute on function public.link_team_member_account(uuid, text) from public, anon;
grant execute on function public.team_member_account(uuid), public.link_team_member_account(uuid, text) to authenticated;
