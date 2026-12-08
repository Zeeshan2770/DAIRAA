-- =====================================================================================
-- 0045  Every adult member can ask to be listed on the team page, and say which role they are applying for
--
-- Until now only coordinators could send a team-page request (0043). From this migration any active account aged 18 or over
-- (student, mentor, volunteer, coordinator; extra roles included) can fill in their own team profile, and choose from the same
-- catalogue the administrator uses in Team & leadership: up to 3 titles, one group and up to 3 departments, plus a short note
-- for the administrator. Nothing is public until an administrator accepts.
--
-- On accepting a NEW card the chosen group, departments and titles are applied as a starting point; the administrator edits them
-- afterwards in Team & leadership like any other card. Executive and directorate titles are only applied when the administrator
-- asks for it at acceptance (p_leadership), so a request alone can never make someone a Founder or Director. When the person
-- already has a card, only their own details (name, bio, what they do, links, photo) are updated; the administrator's titles,
-- group and departments stay as they are.
--
-- Safeguards kept from 0033/0040/0043: an under-18 account can never be listed; names on the page are unique; photos only into the
-- person's own folder; the public snapshot never holds an e-mail address, account id or consent flag.
-- =====================================================================================

alter table public.team_profile_requests
  add column designation_ids uuid[] not null default '{}' check (cardinality(designation_ids) <= 3),
  add column group_id uuid references public.team_groups(id) on delete set null,
  add column department_ids uuid[] not null default '{}' check (cardinality(department_ids) <= 3),
  add column message text check (message is null or char_length(message) <= 300);
update public.team_profile_requests set designation_ids = array[designation_id] where designation_id is not null and cardinality(designation_ids) = 0;

-- who may ask: an active adult account that is not an administrator (administrators edit the team page directly)
create function public._can_request_team_profile(u uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.status::text = 'active' and not p.is_minor and p.role::text <> 'admin' from public.profiles p where p.id = u), false)
$$;

-- the catalogue a person chooses from (the same one the administrator manages)
drop function if exists public.team_designation_options();
create function public.team_request_options() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public._can_request_team_profile(auth.uid()) then raise exception 'Only active members aged 18 or over can use this.'; end if;
  return jsonb_build_object(
    'designations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'category', d.category, 'description', d.description) order by d.sort_order, d.name)
                              from public.team_designations d where d.is_active), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description) order by g.sort_order, g.name)
                        from public.team_groups g where g.is_active), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'description', x.description) order by x.sort_order, x.name)
                             from public.team_departments x where x.is_active), '[]'::jsonb));
end $$;

-- the caller's latest request, their current card, and their own DAIRA profile (to pre-fill the form)
create or replace function public.my_team_profile() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.team_profile_requests; m public.team_members; p public.profiles;
begin
  if not public._can_request_team_profile(auth.uid()) then raise exception 'Only active members aged 18 or over can use this.'; end if;
  select * into r from public.team_profile_requests where user_id = auth.uid() order by (status = 'pending') desc, created_at desc limit 1;
  select * into m from public.team_members where user_id = auth.uid();
  select * into p from public.profiles where id = auth.uid();
  return jsonb_build_object(
    'request', case when r.id is null then null else to_jsonb(r) - 'reviewed_by' - 'user_id' end,
    'card', case when m.id is null then null else jsonb_build_object('full_name', m.full_name, 'bio', m.bio, 'responsibilities', m.responsibilities, 'links', m.links, 'photo_path', m.photo_path, 'photo_alt', m.photo_alt, 'is_visible', m.is_visible) end,
    'default_name', p.full_name,
    'role', p.role,
    'profile', jsonb_build_object(
      'full_name', p.full_name, 'headline', left(coalesce(p.headline, ''), 300), 'bio', left(coalesce(p.bio, ''), 800),
      'links', coalesce((select jsonb_agg(jsonb_build_object(
                   'label', case l.platform when 'linkedin' then 'LinkedIn' when 'github' then 'GitHub' when 'x' then 'X' when 'instagram' then 'Instagram' when 'facebook' then 'Facebook'
                                            when 'youtube' then 'YouTube' when 'tiktok' then 'TikTok' when 'behance' then 'Behance' when 'medium' then 'Medium' else 'Website' end,
                   'url', l.url) order by l.display_order)
                 from (select * from public.profile_links where user_id = auth.uid() and char_length(url) <= 255 order by display_order limit 4) l), '[]'::jsonb)));
end $$;

-- send (or update the pending) request
create or replace function public.submit_team_profile(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text; v_bio text; v_resp text; lk jsonb; l jsonb; photo text; alt text; rid uuid;
        des_ids uuid[]; dep_ids uuid[]; grp uuid; msg text; raw jsonb;
begin
  if not public._can_request_team_profile(uid) then raise exception 'Only active members aged 18 or over can ask to be listed on the team page.'; end if;
  nm := btrim(coalesce(p ->> 'full_name', '')); v_bio := btrim(coalesce(p ->> 'bio', '')); v_resp := btrim(coalesce(p ->> 'responsibilities', ''));
  msg := nullif(btrim(coalesce(p ->> 'message', '')), '');
  if char_length(nm) not between 2 and 120 then raise exception 'Enter your name (2 to 120 characters).'; end if;
  if char_length(v_bio) > 800 then raise exception 'The bio can be up to 800 characters.'; end if;
  if char_length(v_resp) > 300 then raise exception 'What you do can be up to 300 characters.'; end if;
  if char_length(coalesce(msg, '')) > 300 then raise exception 'The note can be up to 300 characters.'; end if;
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

  -- titles (in the order chosen; the first is the main one), group, departments
  raw := coalesce(p -> 'designation_ids', case when nullif(p ->> 'designation_id', '') is not null then jsonb_build_array(p ->> 'designation_id') else '[]'::jsonb end);
  if jsonb_typeof(raw) <> 'array' then raise exception 'Choose your titles from the list.'; end if;
  select coalesce(array_agg(v order by o), '{}') into des_ids
    from (select distinct on (v) v, o from (select x::uuid as v, o from jsonb_array_elements_text(raw) with ordinality t(x, o)) a order by v, o) b;
  if cardinality(des_ids) > 3 then raise exception 'Choose up to 3 titles.'; end if;
  if exists (select 1 from unnest(des_ids) x where not exists (select 1 from public.team_designations d where d.id = x and d.is_active)) then raise exception 'Choose your titles from the list.'; end if;

  raw := coalesce(p -> 'department_ids', '[]'::jsonb);
  if jsonb_typeof(raw) <> 'array' then raise exception 'Choose your departments from the list.'; end if;
  select coalesce(array_agg(v order by o), '{}') into dep_ids
    from (select distinct on (v) v, o from (select x::uuid as v, o from jsonb_array_elements_text(raw) with ordinality t(x, o)) a order by v, o) b;
  if cardinality(dep_ids) > 3 then raise exception 'Choose up to 3 departments.'; end if;
  if exists (select 1 from unnest(dep_ids) x where not exists (select 1 from public.team_departments d where d.id = x and d.is_active)) then raise exception 'Choose your departments from the list.'; end if;

  grp := nullif(p ->> 'group_id', '')::uuid;
  if grp is not null and not exists (select 1 from public.team_groups g where g.id = grp and g.is_active) then raise exception 'Choose a group from the list.'; end if;

  if exists (select 1 from public.team_members m where lower(btrim(m.full_name)) = lower(nm) and m.user_id is distinct from uid) then
    raise exception 'Someone with that name is already on the team page. Add a middle name or initial to tell you apart.';
  end if;
  update public.team_profile_requests set full_name = nm, designation_id = des_ids[1], designation_ids = des_ids, group_id = grp, department_ids = dep_ids, message = msg,
         responsibilities = v_resp, bio = v_bio, links = lk, photo_path = photo, photo_alt = alt, consent_confirmed = true, adult_confirmed = true, updated_at = now()
   where user_id = uid and status = 'pending' returning id into rid;
  if rid is null then
    insert into public.team_profile_requests(user_id, full_name, designation_id, designation_ids, group_id, department_ids, message, responsibilities, bio, links, photo_path, photo_alt, consent_confirmed, adult_confirmed)
    values (uid, nm, des_ids[1], des_ids, grp, dep_ids, msg, v_resp, v_bio, lk, photo, alt, true, true) returning id into rid;
  end if;
  return rid;
end $$;

-- administrator: accept or decline. p_leadership: also give the executive / directorate titles that were asked for (off by default).
drop function if exists public.review_team_profile(uuid, text, text);
create function public.review_team_profile(p_id uuid, p_decision text, p_note text, p_leadership boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.team_profile_requests; m public.team_members; mid uuid; ids uuid[]; skipped text[]; del text;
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
    insert into public.team_members(full_name, bio, responsibilities, links, photo_path, photo_alt, group_id, is_visible, consent_confirmed, adult_confirmed, user_id, created_by)
    values (r.full_name, r.bio, r.responsibilities, r.links, r.photo_path, r.photo_alt,
            (select g.id from public.team_groups g where g.id = r.group_id and g.is_active), true, true, true, r.user_id, r.user_id) returning id into mid;
    -- titles: everyday titles always; executive / directorate ones only when the administrator says so
    select coalesce(array_agg(d.id order by q.o), '{}') into ids
      from unnest(r.designation_ids) with ordinality q(id, o) join public.team_designations d on d.id = q.id
     where d.is_active and (p_leadership or d.category in ('team', 'other'));
    select coalesce(array_agg(d.name order by q.o), '{}') into skipped
      from unnest(r.designation_ids) with ordinality q(id, o) join public.team_designations d on d.id = q.id
     where d.is_active and not p_leadership and d.category in ('executive', 'directorate');
    if cardinality(ids) = 0 then ids := array(select d.id from public.team_designations d where d.slug = 'team-member' and d.is_active limit 1); end if;
    if cardinality(ids) > 0 then perform public.team_set_designations(mid, ids, ids[1]); end if;
    if cardinality(r.department_ids) > 0 then
      perform public.team_set_departments(mid, array(select x.id from unnest(r.department_ids) with ordinality q(id, o) join public.team_departments x on x.id = q.id where x.is_active order by q.o));
    end if;
  end if;
  update public.team_profile_requests set status = 'approved', review_note = left(nullif(btrim(p_note), ''), 300), reviewed_by = auth.uid(), reviewed_at = now(), team_member_id = mid, updated_at = now() where id = r.id;
  perform public._admin_log('team.profile_approved', mid::text, jsonb_build_object('user', r.user_id));
  return jsonb_build_object('member_id', mid, 'skipped_leadership', coalesce(to_jsonb(skipped), '[]'::jsonb));
end $$;

-- members may add or replace photos only inside their own folder (their account id) of the team-photos bucket
drop policy if exists team_photo_coordinator_write on storage.objects;
create policy team_photo_requester_write on storage.objects for all to authenticated
  using (bucket_id = 'team-photos' and split_part(name, '/', 1) = auth.uid()::text
         and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status::text = 'active' and not p.is_minor and p.role::text <> 'admin'))
  with check (bucket_id = 'team-photos' and split_part(name, '/', 1) = auth.uid()::text
         and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status::text = 'active' and not p.is_minor and p.role::text <> 'admin'));

select public._dbw_grant_all();

revoke execute on function public._can_request_team_profile(uuid) from public, anon, authenticated;
revoke execute on function public.team_request_options() from public, anon;
revoke execute on function public.my_team_profile() from public, anon;
revoke execute on function public.submit_team_profile(jsonb) from public, anon;
revoke execute on function public.review_team_profile(uuid, text, text, boolean) from public, anon;
grant execute on function public.team_request_options(), public.my_team_profile(), public.submit_team_profile(jsonb), public.review_team_profile(uuid, text, text, boolean) to authenticated;
