-- =====================================================================================
-- 0033  Leadership & Our Team
-- Admin-managed people, designations, departments and groups for the public /our-team page.
--   * Nothing here is public by itself. The public page reads ONE function, public_team_page(), which returns a
--     snapshot that an administrator published on purpose. Editing never changes the live page; Publish does.
--   * One person can hold many designations (one primary, the rest ordered). Designations, departments and groups
--     are ordinary rows an administrator can create, rename, reorder and deactivate; none is hard-coded.
--   * Top "leadership section" membership is explicit (team_members.leadership_rank), never guessed from a title.
--   * A member can only be made visible after the administrator confirms the person agreed to a public listing.
--   * No email, phone or account link is stored on a team profile.
--   * Photos go to a public bucket that only administrators can write to.
-- No existing table is changed. No people are seeded: the page shows an empty state until an administrator adds them.
-- =====================================================================================
create table public.team_designations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index team_designations_name_uq on public.team_designations (lower(btrim(name)));

create table public.team_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index team_groups_name_uq on public.team_groups (lower(btrim(name)));

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,90}$'),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  bio text not null default '' check (char_length(bio) <= 800),
  responsibilities text not null default '' check (char_length(responsibilities) <= 300),
  photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}/[0-9]{6,16}\.(png|jpg|webp)$'),
  photo_alt text check (photo_alt is null or char_length(photo_alt) <= 200),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 4),
  group_id uuid references public.team_groups(id) on delete set null,
  leadership_rank int check (leadership_rank is null or leadership_rank between 1 and 99),
  sort_order int not null default 100,
  is_featured boolean not null default false,
  is_visible boolean not null default false,
  consent_confirmed boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint team_visible_needs_consent check (not is_visible or consent_confirmed)
);
create unique index team_members_name_uq on public.team_members (lower(btrim(full_name)));
create index team_members_group_idx on public.team_members (group_id);

create table public.team_departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  head_member_id uuid references public.team_members(id) on delete set null,
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index team_departments_name_uq on public.team_departments (lower(btrim(name)));

create table public.team_member_designations (
  member_id uuid not null references public.team_members(id) on delete cascade,
  designation_id uuid not null references public.team_designations(id) on delete cascade,
  position int not null default 1 check (position between 1 and 20),
  is_primary boolean not null default false,
  primary key (member_id, designation_id)
);
create unique index team_one_primary_uq on public.team_member_designations (member_id) where is_primary;
create index team_md_designation_idx on public.team_member_designations (designation_id);

create table public.team_member_departments (
  member_id uuid not null references public.team_members(id) on delete cascade,
  department_id uuid not null references public.team_departments(id) on delete cascade,
  primary key (member_id, department_id)
);
create index team_mdep_department_idx on public.team_member_departments (department_id);

-- One row. The published snapshot is what visitors see.
create table public.team_page_settings (
  id boolean primary key default true check (id),
  headline text not null default 'The People Behind DAIRA' check (char_length(btrim(headline)) between 2 and 120),
  intro text not null default 'Every opportunity begins with people who believe in creating possibilities. Meet the individuals working together to make DAIRA''s vision a reality.' check (char_length(intro) <= 400),
  published_snapshot jsonb,
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  draft_updated_at timestamptz not null default now(),
  pending_photo_deletes text[] not null default '{}'
);
insert into public.team_page_settings (id) values (true);

create trigger team_designations_updated before update on public.team_designations for each row execute function public.set_updated_at();
create trigger team_groups_updated before update on public.team_groups for each row execute function public.set_updated_at();
create trigger team_members_updated before update on public.team_members for each row execute function public.set_updated_at();
create trigger team_departments_updated before update on public.team_departments for each row execute function public.set_updated_at();

-- Fill the slug, and check the links are plain https links.
create function public.team_member_guard() returns trigger language plpgsql set search_path = public as $$
declare l jsonb;
begin
  if new.slug is null or new.slug = '' then
    new.slug := left(coalesce(nullif(regexp_replace(lower(new.full_name), '[^a-z0-9]+', '-', 'g'), ''), 'member'), 80) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 5);
    new.slug := regexp_replace(new.slug, '^-+', '');
  end if;
  for l in select * from jsonb_array_elements(new.links) loop
    if jsonb_typeof(l) <> 'object' or coalesce(l->>'url', '') !~ '^https://[^\s<>"'']{4,255}$' or char_length(coalesce(l->>'label', '')) not between 1 and 30 then
      raise exception 'Each link needs a label (up to 30 characters) and a full https:// address.';
    end if;
  end loop;
  return new;
end $$;
create trigger team_members_guard before insert or update on public.team_members for each row execute function public.team_member_guard();

-- A department head is always a member of that department.
create function public.team_head_membership() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.head_member_id is not null then
    insert into public.team_member_departments (member_id, department_id) values (new.head_member_id, new.id) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger team_departments_head after insert or update of head_member_id on public.team_departments for each row execute function public.team_head_membership();

-- Any edit marks the draft as changed. Publishing clears that.
create function public.team_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.team_page_settings set draft_updated_at = clock_timestamp() where id;
  return null;
end $$;
create trigger team_t1 after insert or update or delete on public.team_members for each statement execute function public.team_touch();
create trigger team_t2 after insert or update or delete on public.team_designations for each statement execute function public.team_touch();
create trigger team_t3 after insert or update or delete on public.team_departments for each statement execute function public.team_touch();
create trigger team_t4 after insert or update or delete on public.team_groups for each statement execute function public.team_touch();
create trigger team_t5 after insert or update or delete on public.team_member_designations for each statement execute function public.team_touch();
create trigger team_t6 after insert or update or delete on public.team_member_departments for each statement execute function public.team_touch();

create function public.team_member_deleted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._admin_log('team.member_delete', old.id::text, jsonb_build_object('name', old.full_name));
  if old.photo_path is not null then
    update public.team_page_settings set pending_photo_deletes = array_append(pending_photo_deletes, old.photo_path) where id and not (old.photo_path = any(pending_photo_deletes));
  end if;
  return old;
end $$;
create trigger team_members_deleted before delete on public.team_members for each row execute function public.team_member_deleted();

-- ---------- RLS: administrators only. Visitors never read these tables. ----------
alter table public.team_designations enable row level security;
alter table public.team_groups enable row level security;
alter table public.team_members enable row level security;
alter table public.team_departments enable row level security;
alter table public.team_member_designations enable row level security;
alter table public.team_member_departments enable row level security;
alter table public.team_page_settings enable row level security;
create policy team_designations_admin on public.team_designations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_groups_admin on public.team_groups for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_members_admin on public.team_members for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_departments_admin on public.team_departments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_md_admin on public.team_member_designations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_mdep_admin on public.team_member_departments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy team_settings_read on public.team_page_settings for select to authenticated using (public.is_admin());
grant select, insert, update, delete on public.team_designations, public.team_groups, public.team_members, public.team_departments, public.team_member_designations, public.team_member_departments to authenticated;
-- Settings are changed only through the functions below.
grant select (id, headline, intro, published_at, draft_updated_at, pending_photo_deletes) on public.team_page_settings to authenticated;

-- ---------- Snapshot ----------
create function public._team_member_json(p_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id, 'slug', m.slug, 'name', m.full_name, 'bio', m.bio, 'responsibilities', m.responsibilities,
    'photo_path', m.photo_path, 'photo_alt', m.photo_alt, 'links', m.links, 'featured', m.is_featured,
    'designations', coalesce((select jsonb_agg(d.name order by x.is_primary desc, x.position, d.name)
        from public.team_member_designations x join public.team_designations d on d.id = x.designation_id
       where x.member_id = m.id and d.is_active), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', dp.id, 'name', dp.name, 'head', dp.head_member_id = m.id) order by dp.sort_order, dp.name)
        from public.team_member_departments y join public.team_departments dp on dp.id = y.department_id
       where y.member_id = m.id and dp.is_active), '[]'::jsonb))
  from public.team_members m where m.id = p_id
$$;

create function public._team_build_snapshot() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select headline, intro into s from public.team_page_settings where id;
  return jsonb_build_object(
    'headline', s.headline, 'intro', s.intro, 'generated_at', now(),
    'leaders', coalesce((select jsonb_agg(public._team_member_json(m.id) order by m.leadership_rank, m.sort_order, m.full_name)
        from public.team_members m where m.is_visible and m.leadership_rank is not null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'members', mm.arr) order by g.sort_order, g.name)
        from public.team_groups g
        cross join lateral (select jsonb_agg(public._team_member_json(m.id) order by m.is_featured desc, m.sort_order, m.full_name) as arr
            from public.team_members m where m.is_visible and m.leadership_rank is null and m.group_id = g.id) mm
       where g.is_active and mm.arr is not null), '[]'::jsonb),
    'ungrouped', coalesce((select jsonb_agg(public._team_member_json(m.id) order by m.is_featured desc, m.sort_order, m.full_name)
        from public.team_members m where m.is_visible and m.leadership_rank is null
         and (m.group_id is null or not exists (select 1 from public.team_groups g where g.id = m.group_id and g.is_active))), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.sort_order, d.name)
        from public.team_departments d where d.is_active and exists (
          select 1 from public.team_member_departments x join public.team_members m on m.id = x.member_id
           where x.department_id = d.id and m.is_visible and m.leadership_rank is null)), '[]'::jsonb));
end $$;

-- Visitors: the last published snapshot, or null when nothing has been published.
create function public.public_team_page() returns jsonb language sql stable security definer set search_path = public as $$
  select published_snapshot from public.team_page_settings where id
$$;

-- Administrators: what Publish would put live, built from the current draft.
create function public.team_preview() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can preview the team page.'; end if;
  return public._team_build_snapshot();
end $$;

create function public.team_save_settings(p_headline text, p_intro text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can change the team page.'; end if;
  update public.team_page_settings set headline = btrim(p_headline), intro = btrim(coalesce(p_intro, '')), draft_updated_at = clock_timestamp() where id;
end $$;

create function public.publish_team_page() returns jsonb language plpgsql security definer set search_path = public as $$
declare snap jsonb; n int; del text[]; at timestamptz := clock_timestamp();
begin
  if not public.is_admin() then raise exception 'Only an administrator can publish the team page.'; end if;
  snap := public._team_build_snapshot();
  select count(*) into n from public.team_members where is_visible;
  if n = 0 then raise exception 'Nothing to publish yet: make at least one member visible first.'; end if;
  select coalesce(array_agg(p), '{}') into del from unnest((select pending_photo_deletes from public.team_page_settings where id)) p
   where position(p in snap::text) = 0 and not exists (select 1 from public.team_members where photo_path = p);
  update public.team_page_settings set published_snapshot = snap, published_at = at, published_by = auth.uid(), draft_updated_at = at,
         pending_photo_deletes = array(select x from unnest(pending_photo_deletes) x where not (x = any(del)))
   where id;
  perform public._admin_log('team.publish', null, jsonb_build_object('members', n));
  return jsonb_build_object('published_at', at, 'members', n, 'delete_paths', to_jsonb(del));
end $$;

create function public.unpublish_team_page() returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can unpublish the team page.'; end if;
  update public.team_page_settings set published_snapshot = null, published_at = null, published_by = null, draft_updated_at = clock_timestamp() where id;
  perform public._admin_log('team.unpublish', null, '{}'::jsonb);
end $$;

-- Remember a replaced photo; it is removed from storage only once no published page uses it.
create function public.team_queue_photo_delete(p_path text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can do that.'; end if;
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9]{6,16}\.(png|jpg|webp)$' then return; end if;
  update public.team_page_settings set pending_photo_deletes = array_append(pending_photo_deletes, p_path) where id and not (p_path = any(pending_photo_deletes));
end $$;

-- ---------- Atomic assignment helpers ----------
create function public.team_set_designations(p_member uuid, p_ids uuid[], p_primary uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare n int; prim uuid;
begin
  if not public.is_admin() then raise exception 'Only an administrator can assign designations.'; end if;
  if not exists (select 1 from public.team_members where id = p_member) then raise exception 'That member does not exist.'; end if;
  p_ids := coalesce(p_ids, '{}');
  n := coalesce(array_length(p_ids, 1), 0);
  if n > 8 then raise exception 'A person can hold at most 8 designations.'; end if;
  if n <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'The same designation is listed twice.'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from public.team_designations d where d.id = x)) then raise exception 'One of the designations does not exist.'; end if;
  prim := coalesce(p_primary, p_ids[1]);
  if n > 0 and not (prim = any(p_ids)) then raise exception 'The primary designation must be one of the selected designations.'; end if;
  delete from public.team_member_designations where member_id = p_member;
  insert into public.team_member_designations (member_id, designation_id, position, is_primary)
    select p_member, x.id, x.ord, x.id = prim from unnest(p_ids) with ordinality as x(id, ord);
end $$;

create function public.team_set_departments(p_member uuid, p_ids uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can assign departments.'; end if;
  if not exists (select 1 from public.team_members where id = p_member) then raise exception 'That member does not exist.'; end if;
  p_ids := coalesce(p_ids, '{}');
  if coalesce(array_length(p_ids, 1), 0) <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'The same department is listed twice.'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from public.team_departments d where d.id = x)) then raise exception 'One of the departments does not exist.'; end if;
  delete from public.team_member_departments where member_id = p_member;
  insert into public.team_member_departments (member_id, department_id) select p_member, x from unnest(p_ids) x;
  update public.team_departments set head_member_id = null where head_member_id = p_member and not (id = any(p_ids));
end $$;

create function public.team_reorder(p_kind text, p_ids uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an administrator can reorder the team.'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'The order list has a repeated item.'; end if;
  if p_kind = 'members' then update public.team_members m set sort_order = o.ord * 10 from unnest(p_ids) with ordinality o(id, ord) where m.id = o.id;
  elsif p_kind = 'leaders' then update public.team_members m set leadership_rank = o.ord from unnest(p_ids) with ordinality o(id, ord) where m.id = o.id and m.leadership_rank is not null;
  elsif p_kind = 'groups' then update public.team_groups m set sort_order = o.ord * 10 from unnest(p_ids) with ordinality o(id, ord) where m.id = o.id;
  elsif p_kind = 'departments' then update public.team_departments m set sort_order = o.ord * 10 from unnest(p_ids) with ordinality o(id, ord) where m.id = o.id;
  elsif p_kind = 'designations' then update public.team_designations m set sort_order = o.ord * 10 from unnest(p_ids) with ordinality o(id, ord) where m.id = o.id;
  else raise exception 'Unknown list to reorder.';
  end if;
end $$;

-- ---------- Photos: public bucket, administrators write ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-photos', 'team-photos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy team_photo_admin_write on storage.objects for all to authenticated
  using (bucket_id = 'team-photos' and public.is_admin()) with check (bucket_id = 'team-photos' and public.is_admin());

-- Show the new tables in the read-only database workspace.
select public._dbw_grant_all();

-- Per-function privileges (no blanket reset, so grants from earlier migrations are untouched).
revoke execute on function public.team_member_guard() from public, anon, authenticated;
revoke execute on function public.team_head_membership() from public, anon, authenticated;
revoke execute on function public.team_touch() from public, anon, authenticated;
revoke execute on function public.team_member_deleted() from public, anon, authenticated;
revoke execute on function public._team_member_json(uuid) from public, anon, authenticated;
revoke execute on function public._team_build_snapshot() from public, anon, authenticated;
revoke execute on function public.team_preview() from public, anon;
grant execute on function public.team_preview() to authenticated;
revoke execute on function public.team_save_settings(text, text) from public, anon;
grant execute on function public.team_save_settings(text, text) to authenticated;
revoke execute on function public.publish_team_page() from public, anon;
grant execute on function public.publish_team_page() to authenticated;
revoke execute on function public.unpublish_team_page() from public, anon;
grant execute on function public.unpublish_team_page() to authenticated;
revoke execute on function public.team_queue_photo_delete(text) from public, anon;
grant execute on function public.team_queue_photo_delete(text) to authenticated;
revoke execute on function public.team_set_designations(uuid, uuid[], uuid) from public, anon;
grant execute on function public.team_set_designations(uuid, uuid[], uuid) to authenticated;
revoke execute on function public.team_set_departments(uuid, uuid[]) from public, anon;
grant execute on function public.team_set_departments(uuid, uuid[]) to authenticated;
revoke execute on function public.team_reorder(text, uuid[]) from public, anon;
grant execute on function public.team_reorder(text, uuid[]) to authenticated;
revoke execute on function public.public_team_page() from public;
grant execute on function public.public_team_page() to anon, authenticated;
