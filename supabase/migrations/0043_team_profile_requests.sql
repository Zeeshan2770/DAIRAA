-- =====================================================================================
-- 0043  Coordinators ask to be listed on the team page; an administrator reviews and accepts
--
-- A coordinator fills in their own team profile (name, title, what they do, short bio, links, photo) and confirms they agree to be
-- listed and are 18 or older. Nothing is shown publicly until an administrator approves the request. Approving creates (or updates)
-- the person's Team & leadership card, linked to their account, with consent and adult confirmation recorded from the request. The
-- card then goes live the next time the team page is published, exactly like any other edit. Rejecting costs nothing and the
-- coordinator can fix the request and send it again.
--
-- Safeguards kept from 0033/0040: the person must be an active adult; an under-18 account can never be listed; a team page name is
-- unique; the public snapshot still contains no e-mail, account id or consent flags.
-- =====================================================================================

create table public.team_profile_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  designation_id uuid references public.team_designations(id) on delete set null,
  responsibilities text not null default '' check (char_length(responsibilities) <= 300),
  bio text not null default '' check (char_length(bio) <= 800),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 4),
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9]{6,16}\.(png|jpg|webp)$'),
  photo_alt text check (photo_alt is null or char_length(photo_alt) <= 200),
  consent_confirmed boolean not null check (consent_confirmed),
  adult_confirmed boolean not null check (adult_confirmed),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  review_note text check (review_note is null or char_length(review_note) <= 300),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  team_member_id uuid references public.team_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index team_profile_requests_one_pending on public.team_profile_requests (user_id) where status = 'pending';
create index team_profile_requests_status_idx on public.team_profile_requests (status, created_at);
alter table public.team_profile_requests enable row level security;
create policy tpr_read on public.team_profile_requests for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select on public.team_profile_requests to authenticated;   -- every change goes through the functions below

-- an active adult coordinator (main role or extra role)
create function public._is_coordinator(u uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.status::text = 'active' and not p.is_minor
                          and (p.role::text = 'coordinator' or exists (select 1 from public.account_extra_roles x where x.user_id = p.id and x.role::text = 'coordinator'))
                   from public.profiles p where p.id = u), false)
$$;

-- designations a coordinator may ask for (everyday team titles only; an administrator can change it on approval)
create function public.team_designation_options() returns table(id uuid, name text) language plpgsql stable security definer set search_path = public as $$
begin
  if not public._is_coordinator(auth.uid()) then raise exception 'Only coordinators can use this.'; end if;
  return query select d.id, d.name from public.team_designations d where d.is_active and d.category in ('team','other') order by d.sort_order, d.name;
end $$;

-- the caller's latest request, and what their current team card says (to pre-fill the form)
create function public.my_team_profile() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.team_profile_requests; m public.team_members;
begin
  if not public._is_coordinator(auth.uid()) then raise exception 'Only coordinators can use this.'; end if;
  select * into r from public.team_profile_requests where user_id = auth.uid() order by (status = 'pending') desc, created_at desc limit 1;
  select * into m from public.team_members where user_id = auth.uid();
  return jsonb_build_object(
    'request', case when r.id is null then null else to_jsonb(r) - 'reviewed_by' - 'user_id' end,
    'card', case when m.id is null then null else jsonb_build_object('full_name', m.full_name, 'bio', m.bio, 'responsibilities', m.responsibilities, 'links', m.links, 'photo_path', m.photo_path, 'photo_alt', m.photo_alt, 'is_visible', m.is_visible) end,
    'default_name', (select full_name from public.profiles where id = auth.uid()));
end $$;

-- send (or update the pending) request
create function public.submit_team_profile(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text; v_bio text; v_resp text; lk jsonb; l jsonb; photo text; alt text; des uuid; rid uuid;
begin
  if not public._is_coordinator(uid) then raise exception 'Only active adult coordinators can ask to be listed on the team page.'; end if;
  nm := btrim(coalesce(p ->> 'full_name', '')); v_bio := btrim(coalesce(p ->> 'bio', '')); v_resp := btrim(coalesce(p ->> 'responsibilities', ''));
  if char_length(nm) not between 2 and 120 then raise exception 'Enter your name (2 to 120 characters).'; end if;
  if char_length(v_bio) > 800 then raise exception 'The bio can be up to 800 characters.'; end if;
  if char_length(v_resp) > 300 then raise exception 'What you do can be up to 300 characters.'; end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true then raise exception 'Confirm that you agree to be listed publicly.'; end if;
  if coalesce((p ->> 'adult')::boolean, false) is not true then raise exception 'Confirm that you are 18 or older.'; end if;
  lk := coalesce(p -> 'links', '[]'::jsonb);
  if jsonb_typeof(lk) <> 'array' or jsonb_array_length(lk) > 4 then raise exception 'Add up to 4 links.'; end if;
  for l in select * from jsonb_array_elements(lk) loop
    if jsonb_typeof(l) <> 'object' or coalesce(l ->> 'url', '') !~ '^https://[^\s<>"'']{4,255}$' or char_length(coalesce(l ->> 'label', '')) not between 1 and 30 then
      raise exception 'Each link needs a label (up to 30 characters) and a full https:// address.';
    end if;
  end loop;
  photo := nullif(p ->> 'photo_path', ''); alt := nullif(btrim(coalesce(p ->> 'photo_alt', '')), '');
  if photo is not null and photo !~ ('^' || uid::text || '/[0-9]{6,16}\.(png|jpg|webp)$') then raise exception 'That photo was not uploaded by you.'; end if;
  if photo is not null and char_length(coalesce(alt, '')) < 5 then raise exception 'Describe the photo for people using screen readers (a few words).'; end if;
  des := nullif(p ->> 'designation_id', '')::uuid;
  if des is not null and not exists (select 1 from public.team_designations d where d.id = des and d.is_active and d.category in ('team','other')) then raise exception 'Choose a title from the list.'; end if;
  if exists (select 1 from public.team_members m where lower(btrim(m.full_name)) = lower(nm) and m.user_id is distinct from uid) then
    raise exception 'Someone with that name is already on the team page. Add a middle name or initial to tell you apart.';
  end if;
  update public.team_profile_requests set full_name = nm, designation_id = des, responsibilities = v_resp, bio = v_bio, links = lk, photo_path = photo, photo_alt = alt,
         consent_confirmed = true, adult_confirmed = true, updated_at = now()
   where user_id = uid and status = 'pending' returning id into rid;
  if rid is null then
    insert into public.team_profile_requests(user_id, full_name, designation_id, responsibilities, bio, links, photo_path, photo_alt, consent_confirmed, adult_confirmed)
    values (uid, nm, des, v_resp, v_bio, lk, photo, alt, true, true) returning id into rid;
  end if;
  return rid;
end $$;

-- take a pending request back; returns a stored photo that nothing else uses so the browser can delete it
create function public.withdraw_team_profile(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.team_profile_requests;
begin
  select * into r from public.team_profile_requests where id = p_id and user_id = auth.uid() and status = 'pending' for update;
  if r.id is null then raise exception 'There is no pending request to withdraw.'; end if;
  update public.team_profile_requests set status = 'withdrawn', updated_at = now() where id = r.id;
  return jsonb_build_object('delete_path', case when r.photo_path is not null and not exists (select 1 from public.team_members m where m.photo_path = r.photo_path) then r.photo_path end);
end $$;

-- administrator: accept or reject
create function public.review_team_profile(p_id uuid, p_decision text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.team_profile_requests; m public.team_members; mid uuid; des uuid; del text;
begin
  if not public.is_admin() then raise exception 'Only an administrator can review team profiles.'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject.'; end if;
  select * into r from public.team_profile_requests where id = p_id for update;
  if r.id is null then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;
  if p_decision = 'reject' then
    update public.team_profile_requests set status = 'rejected', review_note = left(nullif(btrim(p_note), ''), 300), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = r.id;
    return jsonb_build_object('delete_path', case when r.photo_path is not null and not exists (select 1 from public.team_members x where x.photo_path = r.photo_path) then r.photo_path end);
  end if;
  if exists (select 1 from public.profiles where id = r.user_id and is_minor) then raise exception 'This account is marked as under 18, so it cannot be listed publicly.'; end if;
  select * into m from public.team_members where user_id = r.user_id;
  if m.id is not null then
    update public.team_members set full_name = r.full_name, bio = r.bio, responsibilities = r.responsibilities, links = r.links,
           photo_path = coalesce(r.photo_path, m.photo_path), photo_alt = case when r.photo_path is not null then r.photo_alt else m.photo_alt end,
           is_visible = true, consent_confirmed = true, adult_confirmed = true where id = m.id;
    mid := m.id;
    if r.photo_path is not null and m.photo_path is not null and m.photo_path <> r.photo_path then perform public.team_queue_photo_delete(m.photo_path); end if;
  else
    if exists (select 1 from public.team_members x where lower(btrim(x.full_name)) = lower(btrim(r.full_name))) then
      raise exception 'A team card named "%" already exists. Open Team & leadership, link that card to this person''s account, then approve again.', r.full_name;
    end if;
    insert into public.team_members(full_name, bio, responsibilities, links, photo_path, photo_alt, is_visible, consent_confirmed, adult_confirmed, user_id, created_by)
    values (r.full_name, r.bio, r.responsibilities, r.links, r.photo_path, r.photo_alt, true, true, true, r.user_id, r.user_id) returning id into mid;
    des := coalesce(r.designation_id, (select d.id from public.team_designations d where d.slug = 'team-member' and d.is_active limit 1));
    if des is not null then perform public.team_set_designations(mid, array[des], des); end if;
  end if;
  update public.team_profile_requests set status = 'approved', review_note = left(nullif(btrim(p_note), ''), 300), reviewed_by = auth.uid(), reviewed_at = now(), team_member_id = mid, updated_at = now() where id = r.id;
  perform public._admin_log('team.profile_approved', mid::text, jsonb_build_object('user', r.user_id));
  return jsonb_build_object('member_id', mid);
end $$;

-- coordinators may add or replace photos only inside their own folder (their account id) of the team-photos bucket
create policy team_photo_coordinator_write on storage.objects for all to authenticated
  using (bucket_id = 'team-photos' and split_part(name, '/', 1) = auth.uid()::text and public.is_staff())
  with check (bucket_id = 'team-photos' and split_part(name, '/', 1) = auth.uid()::text and public.is_staff());

-- the Control centre counts requests waiting for a decision
create or replace function public.admin_attention() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can see this.'; end if;
  return jsonb_build_object(
    'mentor_applications', (select count(*) from public.mentor_applications where status::text in ('submitted','under_review')),
    'volunteer_applications', (select count(*) from public.volunteer_applications where status::text in ('submitted','under_review')),
    'programme_applications', (select count(*) from public.programme_applications where status::text = 'submitted'),
    'donations_to_verify', (select count(*) from public.donations where status::text = 'awaiting_verification'),
    'contact_messages', (select count(*) from public.contact_requests where status::text = 'new'),
    'open_reports', (select count(*) from public.message_reports where status::text = 'open'),
    'university_reports', (select count(*) from public.university_reports where status = 'open'),
    'invited_not_activated', (select count(*) from public.account_registry r join auth.users u on u.id = r.user_id
                              where r.invitation_status in ('sent','resent') and u.email_confirmed_at is null),
    'team_profile_requests', (select count(*) from public.team_profile_requests where status = 'pending'),
    'team_unpublished', (select (s.published_at is null and exists (select 1 from public.team_members where is_visible))
                                or (s.published_at is not null and s.draft_updated_at > s.published_at) from public.team_page_settings s where s.id));
end $$;

select public._dbw_grant_all();

revoke execute on function public._is_coordinator(uuid) from public, anon, authenticated;
revoke execute on function public.team_designation_options() from public, anon;
revoke execute on function public.my_team_profile() from public, anon;
revoke execute on function public.submit_team_profile(jsonb) from public, anon;
revoke execute on function public.withdraw_team_profile(uuid) from public, anon;
revoke execute on function public.review_team_profile(uuid, text, text) from public, anon;
grant execute on function public.team_designation_options(), public.my_team_profile(), public.submit_team_profile(jsonb), public.withdraw_team_profile(uuid), public.review_team_profile(uuid, text, text) to authenticated;
